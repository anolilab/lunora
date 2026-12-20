import { encodeWire } from "@lunora/wire";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";

import type { AsyncStorageLike } from "../src/async-storage-persistence";
import { createAsyncStoragePersistence } from "../src/async-storage-persistence";
import { createAsyncStorageQueryCache } from "../src/async-storage-query-cache";
import { LunoraClient } from "../src/lunora-client";
import { OfflineQueue } from "../src/offline-queue";
import { createIndexedDbPersistence, createInMemoryPersistence } from "../src/persistence";
import { createIndexedDbQueryCache, createInMemoryQueryCache } from "../src/query-cache";
import { ENVELOPE_FORMAT } from "../src/record-cipher";
import sealQueryCache from "../src/sealed-query-cache";
import type { CachedQuery, PersistedMutation, PersistenceAdapter, PersistenceEncryption } from "../src/types";

const generateKey = async (): Promise<CryptoKey> => crypto.subtle.generateKey({ length: 256, name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

const encryptionWith = (key: CryptoKey): PersistenceEncryption => {
    return { getKey: async () => key };
};

/**
 * An adapter that counts the appends and replaces that have landed. Sealing is async, so a write is not
 * in the store when `enqueue` returns: `landed(n)` resolves once `n` writes have been stored.
 */
const tracked = (inner: PersistenceAdapter): { adapter: PersistenceAdapter; landed: (count?: number) => Promise<void> } => {
    let done = 0;
    const waiters: { count: number; resolve: () => void }[] = [];
    const note = async (write: Promise<void>): Promise<void> => {
        await write;
        done += 1;

        for (const waiter of waiters) {
            if (done >= waiter.count) {
                waiter.resolve();
            }
        }
    };

    return {
        adapter: {
            ...inner,
            append: async (mutation) => note(inner.append(mutation)),
            replace: async (mutation) => note(inner.replace(mutation)),
        },
        landed: async (count = 1) =>
            done >= count
                ? undefined
                : new Promise<void>((resolve) => {
                      waiters.push({ count, resolve });
                  }),
    };
};

type Evict = (entry: { args: Record<string, unknown>; functionPath: string; id?: string }, error: Error & { code?: string }) => void;

const mutation = (overrides: Partial<PersistedMutation> = {}): PersistedMutation => {
    return {
        args: { amount: 4_200_000_000_000n, body: "the secret note", when: new Date("2026-01-02T03:04:05Z") },
        clientId: "client-1",
        functionPath: "notes:create",
        id: "m1",
        identity: "subj:alice",
        shardKey: "shard-a",
        ...overrides,
    };
};

/** Queue a write through a keyed queue, wait for it to land, and hand back the store it landed in. */
const writeThrough = async (
    key: CryptoKey,
    record: PersistedMutation,
    version?: string,
): Promise<{ store: PersistenceAdapter; stored: PersistedMutation[] }> => {
    const store = createInMemoryPersistence();
    const { adapter, landed } = tracked(store);
    const queue = new OfflineQueue({}, { encryption: encryptionWith(key), persistence: adapter, version });

    queue.enqueue({ ...record, reject: () => undefined, resolve: () => undefined });
    await landed();

    return { store, stored: await store.load() };
};

describe("offline queue encryption", () => {
    it("round trips a write, including values JSON cannot carry, and keeps the sensitive fields out of the clear", async () => {
        expect.assertions(7);

        const key = await generateKey();
        const { store, stored } = await writeThrough(key, mutation());
        const [record] = stored;

        expect(stored).toHaveLength(1);
        expect(record?.id).toBe("m1");
        expect(record?.sealed?.fmt).toBe(ENVELOPE_FORMAT);

        const text = JSON.stringify(stored, (_name, value: unknown) => (typeof value === "bigint" ? String(value) : value));

        expect(["notes:create", "the secret note", "subj:alice", "client-1", "shard-a"].filter((secret) => text.includes(secret))).toStrictEqual([]);

        const queue = new OfflineQueue({}, { encryption: encryptionWith(key), persistence: store });

        await queue.hydrate();

        const [restored] = queue.drain();

        expect(restored).toMatchObject({ clientId: "client-1", functionPath: "notes:create", id: "m1", identity: "subj:alice", shardKey: "shard-a" });
        expect(restored?.args.amount).toBe(4_200_000_000_000n);
        expect(restored?.args.when).toStrictEqual(new Date("2026-01-02T03:04:05Z"));
    });

    it("persists and restores args nested as deep as the call wire accepts", async () => {
        expect.assertions(4);

        // The deepest value sits 64 levels down: the call wire encodes and decodes `args` from depth 0, so
        // sealing the whole record (args one level deeper) must not turn a sendable write into a lost one.
        let deep: unknown = 7n;

        for (let level = 0; level < 64; level += 1) {
            deep = { next: deep };
        }

        expect(() => encodeWire(deep)).not.toThrow();

        const key = await generateKey();
        const { store, stored } = await writeThrough(key, mutation({ args: deep as Record<string, unknown> }));

        expect(stored).toHaveLength(1);

        const queue = new OfflineQueue({}, { encryption: encryptionWith(key), persistence: store });

        await queue.hydrate();

        const [restored] = queue.drain();
        let leaf: unknown = restored?.args;

        for (let level = 0; level < 64; level += 1) {
            leaf = (leaf as { next: unknown }).next;
        }

        expect(restored?.id).toBe("m1");
        expect(leaf).toBe(7n);
    });

    it("seals each write under a fresh IV", async () => {
        expect.assertions(2);

        const key = await generateKey();
        const store = createInMemoryPersistence();
        const { adapter, landed } = tracked(store);
        const queue = new OfflineQueue({}, { encryption: encryptionWith(key), persistence: adapter });

        queue.enqueue({ ...mutation({ id: "a" }), reject: () => undefined, resolve: () => undefined });
        queue.enqueue({ ...mutation({ id: "b" }), reject: () => undefined, resolve: () => undefined });
        await landed(2);

        const rows = await store.load();
        const ivs = rows.map((record) => record.sealed?.iv);

        expect(new Set(ivs).size).toBe(2);
        expect(atob(ivs[0] ?? "")).toHaveLength(12);
    });

    it("persists writes in enqueue order even when an earlier one takes longer to seal", async () => {
        expect.assertions(2);

        const key = await generateKey();
        let release!: () => void;
        const slow = new Promise<void>((resolve) => {
            release = resolve;
        });
        let calls = 0;
        const store = createInMemoryPersistence();
        const { adapter, landed } = tracked(store);
        // The first write's key arrives late, the second's at once: unchained, the second would land first.
        const encryption: PersistenceEncryption = {
            getKey: async () => {
                calls += 1;

                if (calls === 1) {
                    await slow;
                }

                return key;
            },
        };
        const queue = new OfflineQueue({}, { encryption, persistence: adapter });

        queue.enqueue({ ...mutation({ id: "first" }), reject: () => undefined, resolve: () => undefined });
        queue.enqueue({ ...mutation({ id: "second" }), reject: () => undefined, resolve: () => undefined });

        // Unchained, the second seal starts inside its own `enqueue` and can finish before the first, which
        // then lands behind it. Chained, it does not ask for a key until the first record has landed.
        expect(calls).toBeLessThan(2);

        release();
        await landed(2);

        const stored = await store.load();

        expect(stored.map((record) => record.id)).toStrictEqual(["first", "second"]);
    });

    it("refuses a key that cannot decrypt instead of sealing records it could never open", async () => {
        expect.assertions(2);

        const encryptOnly = await crypto.subtle.generateKey({ length: 256, name: "AES-GCM" }, false, ["encrypt"]);
        const store = createInMemoryPersistence();
        const reported = vi.fn<(context: { operation: string }) => void>();
        const failed = new Promise<void>((resolve) => {
            reported.mockImplementation(() => {
                resolve();
            });
        });
        const queue = new OfflineQueue({ onPersistenceError: reported }, { encryption: encryptionWith(encryptOnly), persistence: store });

        queue.enqueue({ ...mutation(), reject: () => undefined, resolve: () => undefined });
        await failed;

        expect(reported.mock.calls[0]![0].operation).toBe("append");
        await expect(store.load()).resolves.toStrictEqual([]);
    });

    it("re-seals a write whose identity stamp is rewritten", async () => {
        expect.assertions(3);

        const key = await generateKey();
        const store = createInMemoryPersistence();
        const { adapter, landed } = tracked(store);
        const queue = new OfflineQueue({}, { encryption: encryptionWith(key), persistence: adapter });

        queue.enqueue({ ...mutation({ identity: "1:abc" }), reject: () => undefined, resolve: () => undefined });
        await landed();

        const [before] = await store.load();

        queue.restampIdentity("1:abc", "subj:alice");
        await landed(2);

        const [after] = await store.load();
        const reader = new OfflineQueue({}, { encryption: encryptionWith(key), persistence: store });

        await reader.hydrate();

        expect(after?.sealed?.iv).not.toBe(before?.sealed?.iv);
        expect(JSON.stringify(after)).not.toContain("subj:alice");
        expect(reader.drain()[0]?.identity).toBe("subj:alice");
    });

    it.each([
        [
            "tampered ciphertext",
            (record: PersistedMutation) => {
                const raw = atob(record.sealed?.ct ?? "");
                const flipped = String.fromCodePoint((raw.codePointAt(0)! + 1) % 256) + raw.slice(1);

                return { ...record, sealed: { ...record.sealed!, ct: btoa(flipped) } };
            },
        ],
        [
            "a record moved to another storage key",
            (record: PersistedMutation) => {
                return { ...record, id: "elsewhere" };
            },
        ],
        [
            "a record relabelled with another version",
            (record: PersistedMutation) => {
                return { ...record, version: "v9" };
            },
        ],
    ])("drops %s with OFFLINE_DECRYPT_FAILED and purges it", async (_name, alter) => {
        expect.assertions(5);

        const key = await generateKey();
        const { stored } = await writeThrough(key, mutation({ id: "m1" }), "v1");
        const store = createInMemoryPersistence();

        await store.append(alter(stored[0]!));

        const onEvict = vi.fn<Evict>();
        const queue = new OfflineQueue({}, { encryption: encryptionWith(key), onEvict, persistence: store, version: "v1" });

        await queue.hydrate();

        expect(onEvict).toHaveBeenCalledTimes(1);
        expect(onEvict.mock.calls[0]?.[1].code).toBe("OFFLINE_DECRYPT_FAILED");
        expect(onEvict.mock.calls[0]?.[0].functionPath).toBe("");
        expect(queue.size).toBe(0);
        await expect(store.load()).resolves.toStrictEqual([]);
    });

    it("persists a write whose failed append is retried while its identity stamp is being rewritten", async () => {
        expect.assertions(2);

        const key = await generateKey();
        let calls = 0;
        const store = createInMemoryPersistence();
        const { adapter, landed } = tracked(store);
        let failed!: () => void;
        const appendFailed = new Promise<void>((resolve) => {
            failed = resolve;
        });
        const queue = new OfflineQueue(
            {
                onPersistenceError: () => {
                    failed();
                },
            },
            {
                encryption: {
                    getKey: async () => {
                        calls += 1;

                        if (calls === 1) {
                            throw new Error("keystore locked");
                        }

                        return key;
                    },
                },
                persistence: adapter,
            },
        );

        queue.enqueue({ ...mutation({ identity: "1:abc" }), reject: () => undefined, resolve: () => undefined });
        await appendFailed;
        // The failure is reported before the append's bookkeeping settles; a flush any earlier skips the write as still in flight.
        await new Promise<void>((resolve) => {
            setImmediate(resolve);
        });

        // Same turn: the rewrite queues behind the sealing in flight, and the retry queues behind the rewrite.
        // Neither may wait on the other.
        queue.restampIdentity("1:abc", "subj:alice");
        queue.flushUnpersisted();
        await landed(2);

        const reader = new OfflineQueue({}, { encryption: encryptionWith(key), persistence: store });

        await reader.hydrate();

        expect(reader.size).toBe(1);
        expect(reader.drain()[0]?.identity).toBe("subj:alice");
    });

    it("drops a write sealed under another key, and one whose key provider rejects", async () => {
        expect.assertions(6);

        const { store } = await writeThrough(await generateKey(), mutation());
        const wrong = vi.fn<Evict>();
        const wrongKey = new OfflineQueue({}, { encryption: encryptionWith(await generateKey()), onEvict: wrong, persistence: store });

        await wrongKey.hydrate();

        expect(wrong.mock.calls.map(([, error]) => error.code)).toStrictEqual(["OFFLINE_DECRYPT_FAILED"]);
        expect(wrongKey.size).toBe(0);

        const { store: second } = await writeThrough(await generateKey(), mutation());
        const rejected = vi.fn<Evict>();
        const rejecting = new OfflineQueue(
            {},
            {
                encryption: {
                    getKey: async () => {
                        throw new Error("keystore locked");
                    },
                },
                onEvict: rejected,
                persistence: second,
            },
        );

        await expect(rejecting.hydrate()).resolves.toStrictEqual([]);
        expect(rejected.mock.calls.map(([, error]) => error.code)).toStrictEqual(["OFFLINE_DECRYPT_FAILED"]);
        expect(rejecting.size).toBe(0);
        await expect(second.load()).resolves.toStrictEqual([]);
    });

    it("restores a stored write once when the session enqueued the same id while the key was resolving", async () => {
        expect.assertions(1);

        const key = await generateKey();
        const { store } = await writeThrough(key, mutation({ id: "m1" }));
        let release!: () => void;
        const slow = new Promise<void>((resolve) => {
            release = resolve;
        });
        let keyAsked!: () => void;
        const asked = new Promise<void>((resolve) => {
            keyAsked = resolve;
        });
        const queue = new OfflineQueue(
            {},
            {
                encryption: {
                    getKey: async () => {
                        keyAsked();
                        await slow;

                        return key;
                    },
                },
                // Reads the sealed store; the live write's own append is swallowed so it cannot collide with the stored row.
                persistence: { ...store, append: async () => undefined },
            },
        );
        const restoring = queue.hydrate();

        await asked;
        queue.enqueue({ ...mutation({ id: "m1" }), reject: () => undefined, resolve: () => undefined });
        release();
        await restoring;

        expect(queue.drain().map((item) => item.id)).toStrictEqual(["m1"]);
    });

    it("asks the key provider once per hydrate, however many records it opens", async () => {
        expect.assertions(1);

        const key = await generateKey();
        const store = createInMemoryPersistence();
        const { adapter, landed } = tracked(store);
        const writer = new OfflineQueue({}, { encryption: encryptionWith(key), persistence: adapter });

        for (const id of ["a", "b", "c"]) {
            writer.enqueue({ ...mutation({ id }), reject: () => undefined, resolve: () => undefined });
        }

        await landed(3);

        const getKey = vi.fn<() => Promise<CryptoKey>>(async () => key);

        await new OfflineQueue({}, { encryption: { getKey }, persistence: store }).hydrate();

        expect(getKey).toHaveBeenCalledTimes(1);
    });

    it("never writes plaintext when the key cannot be had: the write stays queued and is reported", async () => {
        expect.hasAssertions();

        const store = createInMemoryPersistence();
        const append = vi.spyOn(store, "append");
        const onPersistenceError = vi.fn<(context: { operation: string }) => void>();
        const queue = new OfflineQueue(
            { onPersistenceError },
            {
                encryption: {
                    getKey: () => {
                        throw new Error("no key");
                    },
                },
                persistence: store,
            },
        );

        queue.enqueue({ ...mutation(), reject: () => undefined, resolve: () => undefined });
        await vi.waitFor(() => {
            expect(onPersistenceError).toHaveBeenCalledTimes(1);
        });

        expect(onPersistenceError.mock.calls[0]?.[0].operation).toBe("append");
        expect(append).not.toHaveBeenCalled();
        expect(queue.size).toBe(1);
    });

    it("drops a plaintext record written before encryption was on", async () => {
        expect.assertions(4);

        const store = createInMemoryPersistence();

        await store.append({ args: { n: 1 }, functionPath: "a:legacy", id: "old" });

        const onEvict = vi.fn<Evict>();
        const queue = new OfflineQueue({}, { encryption: encryptionWith(await generateKey()), onEvict, persistence: store });

        await queue.hydrate();

        expect(onEvict.mock.calls.map(([entry, error]) => [entry.id, error.code])).toStrictEqual([["old", "OFFLINE_DECRYPT_FAILED"]]);
        expect(onEvict.mock.calls[0]?.[0].functionPath).toBe("a:legacy");
        expect(queue.size).toBe(0);
        await expect(store.load()).resolves.toStrictEqual([]);
    });

    it("drops a sealed record found with no key configured instead of replaying an empty function", async () => {
        expect.assertions(3);

        const { store } = await writeThrough(await generateKey(), mutation());
        const onEvict = vi.fn<Evict>();
        const queue = new OfflineQueue({}, { onEvict, persistence: store });

        await queue.hydrate();

        expect(onEvict.mock.calls.map(([, error]) => error.code)).toStrictEqual(["OFFLINE_DECRYPT_FAILED"]);
        expect(queue.size).toBe(0);
        await expect(store.load()).resolves.toStrictEqual([]);
    });

    it("opens a record from an older persistenceVersion first, so the stale drop still names its function and arguments", async () => {
        expect.assertions(3);

        const key = await generateKey();
        const { store } = await writeThrough(key, mutation(), "v1");
        const onEvict = vi.fn<Evict>();
        const queue = new OfflineQueue({}, { encryption: encryptionWith(key), onEvict, persistence: store, version: "v2" });

        await queue.hydrate();

        expect(onEvict.mock.calls[0]?.[1].code).toBe("OFFLINE_VERSION_STALE");
        expect(onEvict.mock.calls[0]?.[0].functionPath).toBe("notes:create");
        expect(onEvict.mock.calls[0]?.[0].args.body).toBe("the secret note");
    });

    it("behaves exactly as before with no key configured", async () => {
        expect.assertions(2);

        const store = createInMemoryPersistence();
        const { adapter, landed } = tracked(store);
        const queue = new OfflineQueue({}, { persistence: adapter });

        queue.enqueue({ ...mutation({ args: { n: 1 } }), reject: () => undefined, resolve: () => undefined });
        await landed();

        const [record] = await store.load();

        expect(record).toMatchObject({ args: { n: 1 }, functionPath: "notes:create", id: "m1" });
        expect(record?.sealed).toBeUndefined();
    });

    it("seals through the IndexedDB and AsyncStorage adapters too", async () => {
        expect.assertions(5);

        const key = await generateKey();
        const items = new Map<string, string>();
        const storage: AsyncStorageLike = {
            getItem: async (name) => items.get(name) ?? null,
            removeItem: async (name) => {
                items.delete(name);
            },
            setItem: async (name, value) => {
                items.set(name, value);
            },
        };

        const roundTrip = async (base: PersistenceAdapter): Promise<unknown> => {
            const { adapter, landed } = tracked(base);
            const queue = new OfflineQueue({}, { encryption: encryptionWith(key), persistence: adapter });

            queue.enqueue({ ...mutation(), reject: () => undefined, resolve: () => undefined });
            await landed();

            const reader = new OfflineQueue({}, { encryption: encryptionWith(key), persistence: base });

            await reader.hydrate();

            return reader.drain()[0]?.args.body;
        };

        await expect(roundTrip(createIndexedDbPersistence({ indexedDB: new IDBFactory() }))).resolves.toBe("the secret note");
        await expect(roundTrip(createAsyncStoragePersistence({ storage }))).resolves.toBe("the secret note");
        expect([...items.values()].join("")).not.toContain("the secret note");
        expect(items.size).toBe(1);
        expect([...items.values()].join("")).toContain(ENVELOPE_FORMAT);
    });
});

const entry = (overrides: Partial<CachedQuery> = {}): CachedQuery => {
    return {
        identity: "subj:alice",
        serverCursor: 7,
        ts: 1000,
        value: { rows: [{ secret: "private row", when: new Date("2026-01-02T03:04:05Z") }] },
        ...overrides,
    };
};

const CACHE_KEY = 'notes:list::{"owner":"alice"}::';

describe("query cache encryption", () => {
    it("round trips an entry, and the stored row names neither the key nor the value", async () => {
        expect.assertions(6);

        const key = await generateKey();
        const inner = createInMemoryQueryCache();
        const cache = sealQueryCache(inner, encryptionWith(key));

        await cache.put(CACHE_KEY, entry());

        const rows = await inner.load();

        expect(rows).toHaveLength(1);
        expect(rows[0]?.key).toMatch(/^[0-9a-f]{64}$/u);
        expect(rows[0]?.ts).toBe(1000);
        expect(JSON.stringify(rows)).not.toMatch(/notes|private row|alice/u);

        const [restored] = await cache.load();

        expect(restored).toMatchObject({ identity: "subj:alice", key: CACHE_KEY, serverCursor: 7, ts: 1000 });
        expect((restored?.value as { rows: { when: Date }[] }).rows[0]?.when).toStrictEqual(new Date("2026-01-02T03:04:05Z"));
    });

    it("persists and restores a value nested as deep as the live read path accepts", async () => {
        expect.assertions(3);

        // The value sits 64 array levels down: a server frame's `data` is decoded from depth 0, so sealing the
        // whole entry (the value one level deeper) must not turn a readable result into one that is not stored.
        let deep: unknown = 7n;

        for (let level = 0; level < 64; level += 1) {
            deep = [deep];
        }

        expect(() => encodeWire(deep)).not.toThrow();

        const key = await generateKey();
        const cache = sealQueryCache(createInMemoryQueryCache(), encryptionWith(key));

        await cache.put(CACHE_KEY, entry({ value: deep }));

        const [restored] = await cache.load();
        let leaf: unknown = restored?.value;

        for (let level = 0; level < 64; level += 1) {
            [leaf] = leaf as unknown[];
        }

        expect(restored?.key).toBe(CACHE_KEY);
        expect(leaf).toBe(7n);
    });

    it("removes a plaintext row from before encryption, and retries the removal on the next boot when the store refused it", async () => {
        expect.assertions(4);

        const inner = createInMemoryQueryCache();
        const remove = vi.spyOn(inner, "remove").mockRejectedValueOnce(new Error("storage busy"));

        await inner.put("legacy::{}::", entry());

        const cache = sealQueryCache(inner, encryptionWith(await generateKey()));

        // Never served, even though it could not be deleted this time.
        await expect(cache.load()).resolves.toStrictEqual([]);
        await expect(inner.load()).resolves.toHaveLength(1);

        await expect(cache.load()).resolves.toStrictEqual([]);

        expect(remove).toHaveBeenCalledTimes(2);
    });

    it("reports a plaintext row once with its reason and nothing of the row, and again when the store refused the removal", async () => {
        expect.assertions(4);

        const inner = createInMemoryQueryCache();

        vi.spyOn(inner, "remove").mockRejectedValueOnce(new Error("storage busy"));
        await inner.put(CACHE_KEY, entry({ value: "private row" }));

        const onUnreadable = vi.fn<(event: { reason: "plaintext" | "undecryptable" }) => void>();
        const cache = sealQueryCache(inner, encryptionWith(await generateKey()), onUnreadable);

        await cache.load();

        expect(onUnreadable.mock.calls).toStrictEqual([[{ reason: "plaintext" }]]);
        expect(JSON.stringify(onUnreadable.mock.calls)).not.toMatch(/notes|private row|alice/u);

        await cache.load();

        expect(onUnreadable).toHaveBeenCalledTimes(2);

        await cache.load();

        // The second load removed it, so a clean load is silent.
        expect(onUnreadable).toHaveBeenCalledTimes(2);
    });

    it("reports a sealed row that does not open as undecryptable", async () => {
        expect.assertions(1);

        const inner = createInMemoryQueryCache();

        await sealQueryCache(inner, encryptionWith(await generateKey())).put(CACHE_KEY, entry());

        const onUnreadable = vi.fn<(event: { reason: "plaintext" | "undecryptable" }) => void>();

        await sealQueryCache(inner, encryptionWith(await generateKey()), onUnreadable).load();

        expect(onUnreadable.mock.calls).toStrictEqual([[{ reason: "undecryptable" }]]);
    });

    it("does not report a load that drops nothing", async () => {
        expect.assertions(2);

        const key = await generateKey();
        const inner = createInMemoryQueryCache();
        const onUnreadable = vi.fn<(event: { reason: "plaintext" | "undecryptable" }) => void>();
        const cache = sealQueryCache(inner, encryptionWith(key), onUnreadable);

        await cache.load();
        await cache.put(CACHE_KEY, entry());

        await expect(cache.load()).resolves.toHaveLength(1);
        expect(onUnreadable).not.toHaveBeenCalled();
    });

    it("loads the readable rows even when the hook throws", async () => {
        expect.assertions(3);

        const key = await generateKey();
        const inner = createInMemoryQueryCache();
        const onUnreadable = vi.fn<(event: { reason: "plaintext" | "undecryptable" }) => void>(() => {
            throw new Error("hook failed");
        });
        const cache = sealQueryCache(inner, encryptionWith(key), onUnreadable);

        await inner.put("legacy::{}::", entry());
        await cache.put(CACHE_KEY, entry());

        const rows = await cache.load();

        expect(rows.map((row) => row.key)).toStrictEqual([CACHE_KEY]);
        expect(onUnreadable).toHaveBeenCalledTimes(1);
        await expect(inner.load()).resolves.toHaveLength(1);
    });

    it("keeps a replacement written while load was still resolving the key for the row it replaced", async () => {
        expect.assertions(2);

        const oldKey = await generateKey();
        const newKey = await generateKey();
        const inner = createInMemoryQueryCache();

        await sealQueryCache(inner, encryptionWith(oldKey)).put(CACHE_KEY, entry({ value: "old" }));

        let release!: () => void;
        const slow = new Promise<void>((resolve) => {
            release = resolve;
        });
        let keyAsked!: () => void;
        const asked = new Promise<void>((resolve) => {
            keyAsked = resolve;
        });
        let calls = 0;
        const cache = sealQueryCache(inner, {
            getKey: async () => {
                calls += 1;

                // The load asks first and waits; the write that follows gets its key at once.
                if (calls === 1) {
                    keyAsked();
                    await slow;
                }

                return newKey;
            },
        });
        const loading = cache.load();

        await asked;
        await cache.put(CACHE_KEY, entry({ value: "new" }));
        release();

        await expect(loading).resolves.toStrictEqual([]);
        await expect(cache.load()).resolves.toMatchObject([{ key: CACHE_KEY, value: "new" }]);
    });

    it("removes an entry by its real key and clears the store", async () => {
        expect.assertions(3);

        const inner = createInMemoryQueryCache();
        const cache = sealQueryCache(inner, encryptionWith(await generateKey()));

        await cache.put(CACHE_KEY, entry());
        await cache.put("other::{}::", entry());
        await cache.remove(CACHE_KEY);

        const remaining = await cache.load();

        expect(remaining.map((row) => row.key)).toStrictEqual(["other::{}::"]);

        await cache.clear();

        await expect(inner.load()).resolves.toStrictEqual([]);
        await expect(cache.load()).resolves.toStrictEqual([]);
    });

    it.each([
        [
            "tampered ciphertext",
            (row: CachedQuery & { key: string }) => {
                const raw = atob(row.sealed?.ct ?? "");

                return { ...row, sealed: { ...row.sealed!, ct: btoa(String.fromCodePoint((raw.codePointAt(0)! + 1) % 256) + raw.slice(1)) } };
            },
        ],
        [
            "a row moved to another storage key",
            (row: CachedQuery & { key: string }) => {
                return { ...row, key: "f".repeat(64) };
            },
        ],
        [
            "a row relabelled with another version",
            (row: CachedQuery & { key: string }) => {
                return { ...row, version: "v9" };
            },
        ],
    ])("discards %s instead of hydrating it", async (_name, alter) => {
        expect.assertions(2);

        const key = await generateKey();
        const source = createInMemoryQueryCache();

        await sealQueryCache(source, encryptionWith(key)).put(CACHE_KEY, entry({ version: "v1" }));

        const [row] = await source.load();
        const inner = createInMemoryQueryCache();

        await inner.put(alter(row!).key, alter(row!));

        await expect(sealQueryCache(inner, encryptionWith(key)).load()).resolves.toStrictEqual([]);

        await vi.waitFor(async () => {
            await expect(inner.load()).resolves.toStrictEqual([]);
        });
    });

    it("discards a row sealed under another key, a plaintext row from before encryption, and everything when the provider rejects", async () => {
        expect.assertions(3);

        const source = createInMemoryQueryCache();

        await sealQueryCache(source, encryptionWith(await generateKey())).put(CACHE_KEY, entry());

        const [row] = await source.load();
        const inner = createInMemoryQueryCache();

        await inner.put(row!.key, row!);
        await inner.put("legacy::{}::", entry());

        await expect(sealQueryCache(inner, encryptionWith(await generateKey())).load()).resolves.toStrictEqual([]);

        await inner.put("legacy::{}::", entry());

        const rejecting = sealQueryCache(inner, {
            getKey: async () => {
                throw new Error("keystore locked");
            },
        });

        await expect(rejecting.load()).resolves.toStrictEqual([]);

        await vi.waitFor(async () => {
            await expect(inner.load()).resolves.toStrictEqual([]);
        });
    });

    it("refuses to write when the key cannot be had, leaving nothing in the store", async () => {
        expect.assertions(2);

        const inner = createInMemoryQueryCache();
        const cache = sealQueryCache(inner, {
            getKey: () => {
                throw new Error("no key");
            },
        });

        await expect(cache.put(CACHE_KEY, entry())).rejects.toThrow("no key");
        await expect(inner.load()).resolves.toStrictEqual([]);
    });

    it("round trips through the AsyncStorage cache, where the whole cache is one wire-encoded blob", async () => {
        expect.assertions(3);

        const items = new Map<string, string>();
        const inner = createAsyncStorageQueryCache({
            storage: {
                getItem: async (name) => items.get(name) ?? null,
                removeItem: async (name) => {
                    items.delete(name);
                },
                setItem: async (name, value) => {
                    items.set(name, value);
                },
            },
        });
        const cache = sealQueryCache(inner, encryptionWith(await generateKey()));

        await cache.put(CACHE_KEY, entry());

        const [restored] = await cache.load();

        expect(restored).toMatchObject({ key: CACHE_KEY, ts: 1000 });
        expect((restored?.value as { rows: { secret: string }[] }).rows[0]?.secret).toBe("private row");
        expect([...items.values()].join("")).not.toMatch(/private row|notes:list|alice/u);
    });

    it("is the adapter itself when no key is configured", () => {
        expect.assertions(1);

        const inner = createInMemoryQueryCache();

        expect(sealQueryCache(inner, undefined)).toBe(inner);
    });

    it("works over the IndexedDB adapter and keeps its LRU index on the readable timestamp", async () => {
        expect.assertions(2);

        const inner = createIndexedDbQueryCache({ indexedDB: new IDBFactory(), maxEntries: 2 });
        const cache = sealQueryCache(inner, encryptionWith(await generateKey()));

        await cache.put("a::{}::", entry({ ts: 1 }));
        await cache.put("b::{}::", entry({ ts: 2 }));
        await cache.put("c::{}::", entry({ ts: 3 }));

        const opened = await cache.load();
        const stored = await inner.load();

        expect(opened.map((row) => row.key).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["b::{}::", "c::{}::"]);
        expect(stored.every((row) => /^[0-9a-f]{64}$/u.test(row.key))).toBe(true);
    });
});

describe("client wiring", () => {
    /** A socket that never opens: these tests are about what hydrate reads from storage, not the wire. */
    const fakeSocket = (): typeof WebSocket => {
        class Socket {
            public static readonly OPEN = 1;

            public readyState = 0;

            public readonly sent: string[] = [];

            private readonly listeners = new Set<unknown>();

            public addEventListener(_type: string, listener: unknown): void {
                this.listeners.add(listener);
            }

            public close(): void {
                this.readyState = 3;
                this.listeners.clear();
            }

            public removeEventListener(_type: string, listener: unknown): void {
                this.listeners.delete(listener);
            }

            public send(data: string): void {
                this.sent.push(data);
            }
        }

        return Socket as unknown as typeof WebSocket;
    };

    it("reports a stored write it cannot decrypt on onMutationSettled and does not replay it", async () => {
        expect.hasAssertions();

        const persistence = createInMemoryPersistence();

        await persistence.append({ args: { n: 1 }, functionPath: "a:legacy", id: "old" });

        const fetchMock = vi.fn<typeof fetch>();
        const client = new LunoraClient({
            encryption: encryptionWith(await generateKey()),
            fetch: fetchMock,
            heartbeatIntervalMs: 0,
            persistence,
            queryCache: false,
            url: "https://app.example",
            WebSocket: fakeSocket(),
        });
        const events: { code?: string; hadAwaiter: boolean; id: string; status: string }[] = [];

        client.onMutationSettled((event) => {
            events.push(event);
        });

        await vi.waitFor(() => {
            expect(events).toHaveLength(1);
        });

        expect(events[0]).toMatchObject({ code: "OFFLINE_DECRYPT_FAILED", hadAwaiter: false, id: "old", status: "rejected" });
        expect(fetchMock).not.toHaveBeenCalled();

        client.close();
    });

    it("refuses construction on a runtime without Web Crypto instead of persisting in the clear", () => {
        expect.assertions(1);

        const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");

        Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });

        try {
            expect(
                () =>
                    new LunoraClient({
                        encryption: { getKey: async () => ({}) as CryptoKey },
                        heartbeatIntervalMs: 0,
                        persistence: false,
                        queryCache: false,
                        url: "https://app.example",
                    }),
            ).toThrow(/Web Crypto/u);
        } finally {
            if (original) {
                Object.defineProperty(globalThis, "crypto", original);
            }
        }
    });

    it("hydrates no value from a sealed read-cache row when no key is configured", async () => {
        expect.hasAssertions();

        const key = await generateKey();
        const inner = createInMemoryQueryCache();

        await sealQueryCache(inner, encryptionWith(key)).put(CACHE_KEY, entry());

        const remove = vi.spyOn(inner, "remove");
        const client = new LunoraClient({
            fetch: vi.fn<typeof fetch>(),
            heartbeatIntervalMs: 0,
            persistence: false,
            queryCache: inner,
            url: "https://app.example",
            WebSocket: fakeSocket(),
        });

        await client.whenReady();
        await vi.waitFor(() => {
            expect(remove).toHaveBeenCalledTimes(1);
        });

        client.close();
    });
});

describe("module load", () => {
    it("does not need the text codec globals until a record is sealed, so a client without `encryption` still loads on a host that lacks them", async () => {
        expect.assertions(1);

        vi.resetModules();
        vi.stubGlobal("TextEncoder", undefined);
        vi.stubGlobal("TextDecoder", undefined);

        try {
            await expect(import("../src/record-cipher")).resolves.toHaveProperty("sealText");
        } finally {
            vi.unstubAllGlobals();
            vi.resetModules();
        }
    });
});
