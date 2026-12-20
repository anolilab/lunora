import { decodeWire, encodeWire } from "@lunora/wire";

import { digestStorageKey, isSealedEnvelope, openText, resolveEncryptionKey, sealText } from "./record-cipher";
import type { LunoraClientOptions, PersistenceEncryption, QueryCacheAdapter, StoredQuery } from "./types";

/**
 * Wrap a {@link QueryCacheAdapter} so every row it stores is sealed.
 *
 * What stays readable beside the envelope: `ts` (the adapters' LRU index orders by it) and `version`
 * (the stale-version gate runs on it, and it is bound into the authenticated data). The row's key is a
 * SHA-256 digest of the real one, which spells out the function path and arguments; the real key and
 * the whole entry are inside the ciphertext. Each row is sealed once, when its value advances: a flush
 * that touches one query leaves the other sealed rows exactly as they are stored.
 *
 * `load()` returns only rows that opened, and removes the rest from the store: a row that does not
 * authenticate (rotated key, another user's key, tampering) and a plaintext row from before encryption
 * was on. Both are a cache miss, which the live subscription refills. A row replaced by a `put` while the
 * load was still running is left alone: the adapter has no compare-and-delete, so the removal would take
 * the new value with the unreadable one.
 *
 * `onUnreadable` hears of each row that load removes, with the reason and nothing of the row: the key
 * column is a digest and the rest is ciphertext or, for a plaintext row, exactly what must not leak. It is
 * called once the removal settled, whether or not the store accepted it, so a row the store refuses to
 * delete is reported again on the next load, which retries it. A throwing hook is swallowed.
 */
const sealQueryCache = (
    adapter: QueryCacheAdapter,
    encryption: PersistenceEncryption | undefined,
    onUnreadable?: LunoraClientOptions["onQueryCacheUnreadable"],
): QueryCacheAdapter => {
    if (!encryption) {
        return adapter;
    }

    // Digests written while a load runs: its removal of an unreadable row must not take a newer write with it.
    const replaced = new Set<string>();
    let loads = 0;
    const loadRows = async (): Promise<StoredQuery[]> => {
        const rows = await adapter.load();
        let key: Promise<CryptoKey> | undefined;
        const opened = await Promise.all(
            rows.map(async (row): Promise<StoredQuery | undefined> => {
                try {
                    if (!isSealedEnvelope(row.sealed)) {
                        throw new Error("not sealed");
                    }

                    key ??= resolveEncryptionKey(encryption);

                    // The mirror of `put`: `value` is decoded from depth 0, as a server frame's `data` is.
                    const { value, ...rest } = JSON.parse(await openText(await key, row.sealed, "query", row.key, row.version)) as Record<string, unknown>;

                    return { ...(decodeWire(rest) as object), value: decodeWire(value) } as StoredQuery;
                } catch {
                    if (!replaced.has(row.key)) {
                        await adapter.remove(row.key).catch(() => undefined);

                        try {
                            onUnreadable?.({ reason: isSealedEnvelope(row.sealed) ? "undecryptable" : "plaintext" });
                        } catch {
                            // An app hook must not fail the load: the row is already a miss.
                        }
                    }

                    return undefined;
                }
            }),
        );

        return opened.filter((row) => row !== undefined);
    };

    return {
        clear: async () => adapter.clear(),
        load: async () => {
            loads += 1;

            try {
                return await loadRows();
            } finally {
                loads -= 1;

                if (loads === 0) {
                    replaced.clear();
                }
            }
        },
        put: async (storageKey, entry) => {
            const key = await resolveEncryptionKey(encryption);
            const digest = await digestStorageKey(storageKey);
            const { value, ...rest } = entry;
            const { ts, version } = rest;
            // `value` is encoded as a tree of its own, at the depth a server frame's `data` is decoded at: nested
            // under the entry it would sit one level deeper, and a result the live path reads could not be stored.
            const sensitive = JSON.stringify({ ...(encodeWire({ ...rest, key: storageKey }) as object), value: encodeWire(value) });
            const sealed = await sealText(key, sensitive, "query", digest, version);

            if (loads > 0) {
                replaced.add(digest);
            }

            await adapter.put(digest, {
                // eslint-disable-next-line unicorn/no-null -- `CachedQuery.identity` is `string | null`; this placeholder names nobody, the real one is inside the ciphertext
                identity: null,
                sealed,
                ts,
                value: undefined,
                ...(version === undefined ? {} : { version }),
            });
        },
        remove: async (storageKey) => adapter.remove(await digestStorageKey(storageKey)),
    };
};

export default sealQueryCache;
