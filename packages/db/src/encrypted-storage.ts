import type { PersistenceEncryption } from "@lunora/client";
import { isSealedEnvelope, openText, resolveEncryptionKey, sealText } from "@lunora/client/record-cipher";
import type { LeaderElection, StorageAdapter, StorageDiagnostic } from "@tanstack/offline-transactions";
import { BroadcastChannelLeader, IndexedDBAdapter, LocalStorageAdapter, WebLocksLeader } from "@tanstack/offline-transactions";

interface EncryptedStorageHooks {
    encryption: PersistenceEncryption;
    onStorageFailure?: (diagnostic: StorageDiagnostic) => void;

    /** A row that could not be opened was deleted; `storageKey` is its `tx:<id>` key, the only name left once the payload is unreadable. */
    onUnreadable: (storageKey: string) => void;
}

/** The key the provider hands back; named through the option so this file never spells the DOM type. */
type EncryptionKey = Awaited<ReturnType<PersistenceEncryption["getKey"]>>;

/** What the executor does itself when neither store is usable, minus the online-only mode this wrapper cannot hand back. */
const memoryStorage = (): StorageAdapter => {
    const rows = new Map<string, string>();

    return {
        clear: () => {
            rows.clear();

            return Promise.resolve();
        },
        delete: (key) => {
            rows.delete(key);

            return Promise.resolve();
        },
        // eslint-disable-next-line unicorn/no-null -- the executor's StorageAdapter contract reports a missing row as `null`
        get: (key) => Promise.resolve(rows.get(key) ?? null),
        keys: () => Promise.resolve([...rows.keys()]),
        set: (key, value) => {
            rows.set(key, value);

            return Promise.resolve();
        },
    };
};

/** What the executor is handed: the store, and the election that decides whether this tab may use it. */
interface EncryptedOutbox {
    leaderElection: LeaderElection;
    storage: StorageAdapter;
}

const neverLeads: LeaderElection = {
    isLeader: () => false,
    onLeadershipChange: () => () => undefined,
    releaseLeadership: () => undefined,
    requestLeadership: () => Promise.resolve(false),
};

/** What the executor falls back to when the runtime has neither Web Locks nor BroadcastChannel: one context, so it leads. */
const alwaysLeads: LeaderElection = {
    isLeader: () => true,
    onLeadershipChange: () => () => undefined,
    releaseLeadership: () => undefined,
    requestLeadership: () => Promise.resolve(true),
};

/** The election the executor would pick for itself, which handing it `leaderElection` replaces. */
const pickElection = (): LeaderElection & { dispose?: () => void } => {
    if (WebLocksLeader.isSupported()) {
        return new WebLocksLeader();
    }

    return BroadcastChannelLeader.isSupported() ? new BroadcastChannelLeader() : alwaysLeads;
};

/** `metadata.version` of a serialized transaction: the stamp `defineCollections` puts on every write. */
const stampedVersion = (serialized: string): string | undefined => {
    try {
        const version = (JSON.parse(serialized) as { metadata?: { version?: unknown } }).metadata?.version;

        return typeof version === "string" ? version : undefined;
    } catch {
        return undefined;
    }
};

const diagnosticCode = (error: Error | undefined): StorageDiagnostic["code"] => {
    if (error?.name === "SecurityError") {
        return "STORAGE_BLOCKED";
    }

    return error?.name === "QuotaExceededError" ? "QUOTA_EXCEEDED" : "UNKNOWN_ERROR";
};

/**
 * The executor's own storage choice, kept: IndexedDB, else localStorage, else nothing durable (`undefined`,
 * after reporting it). Passing `storage` to the executor skips that probe, so it is redone here, once.
 */
const probeStorage = async (onStorageFailure: EncryptedStorageHooks["onStorageFailure"]): Promise<StorageAdapter | undefined> => {
    const indexedDatabase = await IndexedDBAdapter.probe();

    if (indexedDatabase.available) {
        return new IndexedDBAdapter();
    }

    const local = LocalStorageAdapter.probe();

    if (local.available) {
        return new LocalStorageAdapter();
    }

    const error = indexedDatabase.error ?? local.error;

    onStorageFailure?.({
        code: diagnosticCode(error),
        error,
        message: "No durable storage is available for the encrypted outbox; the client's own queue holds offline writes.",
        mode: "online-only",
    });

    return undefined;
};

/**
 * Seal every row the offline executor persists. The executor keeps one JSON string per write under
 * `tx:<id>`; this stores `{ fmt, iv, ct, version? }` instead, so function names, arguments, identity and
 * the replay bookkeeping are all inside the ciphertext. The id (the storage key) and the version stamp
 * stay readable: the executor lists rows by key, and the stamp is bound into the authenticated data.
 *
 * A row that does not open (wrong or rotated key, tampering, a plaintext row from before encryption was
 * on) is deleted and reported through `onUnreadable` when the executor reads it from the boot listing,
 * then looks absent to the executor. The same failure on a later read of a row the executor is still
 * holding in memory throws and leaves the row alone. A write that cannot be sealed is refused: the
 * executor's persist step throws, and nothing is stored.
 *
 * The executor is handed an election too: a runtime with no durable store, found at once or by the probe
 * (a browser that has `indexedDB` but refuses to open it, and has no `localStorage` either), never leads,
 * so the outbox sink declines the write to the client's own queue.
 */
const createEncryptedOutboxStorage = (hooks: EncryptedStorageHooks): EncryptedOutbox => {
    const local = LocalStorageAdapter.probe();

    // Neither store can exist here. The executor must still not probe for itself: with a key configured
    // a store that answers its later probe would be written in the clear. A tab that never leads makes
    // `createExecutorOutboxSink` decline the write to the client's own queue, which is sealed and durable
    // on its own, and the executor never touches the store it was handed. Passing a store without that
    // would make the sink accept the write into memory and lose it on app kill.
    if (typeof indexedDB === "undefined" && !local.available) {
        // Deferred: the app's callback usually closes over the `defineCollections` result, not yet assigned.
        queueMicrotask(() => {
            hooks.onStorageFailure?.({
                code: diagnosticCode(local.error),
                error: local.error,
                message: "No durable storage is available for the encrypted outbox; the client's own queue holds offline writes.",
                mode: "online-only",
            });
        });

        return { leaderElection: neverLeads, storage: memoryStorage() };
    }

    let probed: Promise<StorageAdapter | undefined> | undefined;
    let election: (LeaderElection & { dispose?: () => void }) | undefined;
    // The rows the last listing returned and nothing has read yet. Only these are dropped when they do not
    // open: the executor reads them once at boot, before it holds the write in memory. A read of any other
    // row happens while the executor still owns the write (a retry), so deleting it would lose a write that
    // is about to be sent again, and that write's key may be only momentarily wrong or unavailable.
    let unread = new Set<string>();
    // One key per listing: `getAll` lists the keys, then reads each row, and a provider backed by a
    // keystore should not be asked once per row.
    let listingKey: Promise<EncryptionKey> | undefined;

    const probe = async (): Promise<StorageAdapter | undefined> => {
        probed ??= probeStorage(hooks.onStorageFailure);

        return probed;
    };
    // Never read, because a tab with no durable store does not lead; kept so the type stays one adapter.
    const placeholder = memoryStorage();
    const store = async (): Promise<StorageAdapter> => (await probe()) ?? placeholder;
    // Whether the next listing is the executor's restoration of the stored writes at boot (see `keys`).
    let restoring = false;
    // Set once that listing was taken. Leading again later (a heartbeat from a lower tab id took leadership and it
    // came back) lists the outbox too, but by then the executor holds writes in memory whose rows must survive.
    let restored = false;
    const noteLeadership = (leads: boolean): void => {
        restoring ||= leads && !restored;
    };

    // The executor takes any supplied store as offline-capable and leads over it, so a tab whose probe found
    // nothing durable must not lead: a write accepted into a store that is not there would be lost on reload.
    const leaderElection: LeaderElection & { dispose: () => void } = {
        dispose: () => {
            election?.dispose?.();
        },
        isLeader: () => election?.isLeader() ?? false,
        onLeadershipChange: (callback) =>
            election?.onLeadershipChange((leads) => {
                noteLeadership(leads);
                callback(leads);
            }) ?? (() => undefined),
        releaseLeadership: () => {
            election?.releaseLeadership();
        },
        requestLeadership: async () => {
            if ((await probe()) === undefined) {
                return false;
            }

            election ??= pickElection();

            const leads = await election.requestLeadership();

            noteLeadership(leads);

            return leads;
        },
    };

    const open = async (key: string, raw: string): Promise<string> => {
        const row = JSON.parse(raw) as { version?: unknown };

        if (!isSealedEnvelope(row)) {
            throw new Error("not sealed");
        }

        listingKey ??= resolveEncryptionKey(hooks.encryption);

        const pending = listingKey;
        let sealingKey: EncryptionKey;

        try {
            sealingKey = await pending;
        } catch (error) {
            // A rejection is shared only while the rest of a boot listing is still being read, so a locked
            // keystore is asked once for it; a later read (the executor's retry) asks again once it unlocks.
            if (listingKey === pending && unread.size === 0) {
                listingKey = undefined;
            }

            throw error;
        }

        return openText(sealingKey, row, "outbox", key, typeof row.version === "string" ? row.version : undefined);
    };

    const storage: StorageAdapter = {
        clear: async () => {
            const target = await store();

            await target.clear();
        },
        delete: async (key) => {
            const target = await store();

            await target.delete(key);
        },
        get: async (key) => {
            const target = await store();
            const raw = await target.get(key);
            // Before the missing-row return: a listed row that vanished (another tab sent it) must leave the set
            // too, or `open` never sees it empty and keeps a rejected key lookup cached after the keystore recovers.
            const listed = unread.delete(key);

            if (raw === null) {
                // eslint-disable-next-line unicorn/no-null -- the executor's StorageAdapter contract reports a missing row as `null`
                return null;
            }

            try {
                return await open(key, raw);
            } catch (error: unknown) {
                if (!listed) {
                    throw error;
                }

                await target.delete(key).catch(() => undefined);

                // The adapters swallow some storage failures themselves, so the deletion is checked by reading
                // the row back. One that is still there is not a drop: it stays for the next boot to try again.
                if ((await target.get(key).catch(() => raw)) !== null) {
                    // eslint-disable-next-line unicorn/no-null -- an unreadable row is reported absent, as the contract spells it
                    return null;
                }

                hooks.onUnreadable(key);

                // eslint-disable-next-line unicorn/no-null -- an unreadable row is reported absent, as the contract spells it
                return null;
            }
        },
        keys: async () => {
            listingKey = undefined;

            // Only the listing right after this tab became leader is the restoration; any other (a peek at the
            // outbox from a non-leader tab, or later) must not make a row it reads deletable.
            const listing = restoring;

            restoring = false;

            const target = await store();
            const keys = await target.keys();

            // After the listing, so a failed one leaves the restoration owed for the next gain of leadership.
            restored ||= listing;

            unread = new Set(listing ? keys : []);

            return keys;
        },
        set: async (key, value) => {
            listingKey = undefined;

            const version = stampedVersion(value);
            const sealed = await sealText(await resolveEncryptionKey(hooks.encryption), value, "outbox", key, version);
            const target = await store();

            await target.set(key, JSON.stringify(version === undefined ? sealed : { ...sealed, version }));
        },
    };

    return { leaderElection, storage };
};

export default createEncryptedOutboxStorage;
