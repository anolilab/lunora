import { webcrypto } from "node:crypto";

import type { PersistenceEncryption } from "@lunora/client";
import { OutboxDeclinedError } from "@lunora/client";
import type { OfflineExecutor } from "@tanstack/offline-transactions";
import { LocalStorageAdapter } from "@tanstack/offline-transactions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createExecutorOutboxSink, defineCollections } from "../src";
import createEncryptedOutboxStorage from "../src/encrypted-storage";

const usersList = { __lunoraRef: "users:list" } as never;

/** An in-memory `localStorage` shim: Node has none, and without it the executor goes online-only. */
const memoryLocalStorage = () => {
    const store = new Map<string, string>();

    return {
        clear: () => {
            store.clear();
        },
        getItem: (key: string) => store.get(key) ?? null,
        key: (index: number) => [...store.keys()][index] ?? null,
        get length() {
            return store.size;
        },
        removeItem: (key: string) => {
            store.delete(key);
        },
        setItem: (key: string, value: string) => {
            store.set(key, value);
        },
        store,
    };
};

/** An exclusive Web Locks shim, so the executor elects itself leader at once instead of after ~10s. */
const memoryWebLocks = () => {
    const tails = new Map<string, Promise<void>>();

    return {
        async request(name: string, optionsOrCallback: unknown, maybeCallback?: unknown): Promise<unknown> {
            const callback = (typeof optionsOrCallback === "function" ? optionsOrCallback : maybeCallback) as (lock: unknown) => unknown;
            const previous = tails.get(name);
            let release!: () => void;
            const held = new Promise<void>((resolve) => {
                release = resolve;
            });
            const chained = (previous ?? Promise.resolve()).then(() => held);

            tails.set(name, chained);

            if (previous) {
                await previous;
            }

            try {
                return await callback({ mode: "exclusive", name });
            } finally {
                release();

                if (tails.get(name) === chained) {
                    tails.delete(name);
                }
            }
        },
    };
};

type Key = Awaited<ReturnType<PersistenceEncryption["getKey"]>>;

// Node's `webcrypto` types and the DOM's name two different `CryptoKey`s; they are the same object at runtime.
const generateKey = async (): Promise<Key> =>
    (await webcrypto.subtle.generateKey({ length: 256, name: "AES-GCM" }, false, ["encrypt", "decrypt"])) as unknown as Key;

const makeClient = (options: { encryption?: PersistenceEncryption; mutation?: () => Promise<unknown>; version?: string }) => {
    const mutation = vi.fn<(reference: { __lunoraRef: string }, args: Record<string, unknown>) => Promise<unknown>>(options.mutation ?? (async () => "ok"));
    const client = {
        confirmedMutationWatermark: () => 0,
        currentBaseline: () => undefined,
        currentIdentity: () => "user-a",
        getAuthToken: () => null,
        isPersistedVersionStale: (stamped: string | undefined) => options.version !== undefined && stamped !== options.version,
        mutation,
        persistenceEncryption: () => options.encryption,
        replayIdentityVerdict: (stamped: null | string | undefined) => {
            if (stamped === "user-a") {
                return { credential: { judged: stamped }, verdict: "match" as const };
            }

            return { verdict: "mismatch" as const };
        },
        subscribe: vi.fn<() => () => void>(() => () => undefined),
        writeIdentityStamp: () => "user-a",
        writeVersionStamp: () => options.version,
    };

    return { client: client as never, mutation };
};

const TX_KEY_RE = /^tx:/u;
const CLEARTEXT_RE = /messages:send|the secret note|user-a|c1:1/u;

type Rejected = { code?: string; collection: string; error: Error };

/** A mutation that never settles, so the write stays in storage for the next "session" to find. */
const never = async (): Promise<never> =>
    new Promise<never>(() => {
        /* held */
    });

const executors: OfflineExecutor[] = [];
let storage: ReturnType<typeof memoryLocalStorage>;

const boot = async (options: { encryption?: PersistenceEncryption; mutation?: () => Promise<unknown>; version?: string }) => {
    const { client, mutation } = makeClient(options);
    const onWriteRejected = vi.fn<(event: Rejected) => void>();
    const database = defineCollections(client, { users: { list: usersList } }, { onWriteRejected });

    executors.push(database.executor);
    await database.executor.waitForInit();

    return { database, mutation, onWriteRejected };
};

const write = () =>
    ({
        args: { text: "the secret note" },
        clientId: "c1",
        functionPath: "messages:send",
        idempotencyKey: "c1:1",
        identity: "user-a",
        mutationId: 1,
    }) as never;

/** Queue a write that stays held in storage, then end that session. */
const queueHeld = async (encryption: PersistenceEncryption | undefined, version?: string): Promise<void> => {
    const { database, mutation } = await boot({ encryption, mutation: never, version });

    await createExecutorOutboxSink(database.executor).enqueue({ ...(write() as object), ...(version === undefined ? {} : { version }) } as never);
    await vi.waitFor(() => {
        expect(mutation).toHaveBeenCalledTimes(1);
    });
    database.executor.dispose();
};

const storedRows = (): [string, string][] => [...storage.store.entries()].filter(([name]) => name.startsWith("offline-tx:tx:"));

describe("encrypted durable outbox", () => {
    beforeEach(() => {
        storage = memoryLocalStorage();
        vi.stubGlobal("localStorage", storage);
        vi.stubGlobal("window", globalThis);
        vi.stubGlobal("navigator", { locks: memoryWebLocks() });
    });

    afterEach(() => {
        for (const executor of executors.splice(0)) {
            executor.dispose();
        }

        vi.unstubAllGlobals();
    });

    it("stores only ciphertext, and a later session with the same key replays the write", async () => {
        const key = await generateKey();
        const encryption = { getKey: async () => key };

        await queueHeld(encryption, "v1");

        const rows = storedRows();

        expect(rows).toHaveLength(1);

        const [, raw] = rows[0]!;

        expect(raw).not.toMatch(CLEARTEXT_RE);
        expect(JSON.parse(raw)).toMatchObject({ fmt: "lunora.enc.v1", version: "v1" });

        const { mutation } = await boot({ encryption, version: "v1" });

        await vi.waitFor(() => {
            expect(mutation).toHaveBeenCalledWith({ __lunoraRef: "messages:send" }, { text: "the secret note" }, expect.anything());
        });
    });

    it("seals each row under its own IV", async () => {
        const key = await generateKey();
        const { database, mutation } = await boot({ encryption: { getKey: async () => key }, mutation: never });
        const sink = createExecutorOutboxSink(database.executor);

        await sink.enqueue(write());
        await vi.waitFor(() => {
            expect(mutation).toHaveBeenCalledTimes(1);
        });
        await sink.enqueue({ ...(write() as object), idempotencyKey: "c1:2", mutationId: 2 } as never);
        await vi.waitFor(() => {
            expect(storedRows()).toHaveLength(2);
        });

        const ivs = storedRows().map(([, raw]) => (JSON.parse(raw) as { iv: string }).iv);

        expect(new Set(ivs).size).toBe(2);
    });

    it("seals a rewrite of the same row under a fresh IV", async () => {
        const key = await generateKey();
        const adapter = createEncryptedOutboxStorage({ encryption: { getKey: async () => key }, onUnreadable: () => undefined }).storage;
        const value = JSON.stringify({ metadata: {}, retryCount: 0 });

        await adapter.set("tx:1", value);

        const [[, first]] = storedRows() as [[string, string]];

        await adapter.set("tx:1", value);

        const [[, second]] = storedRows() as [[string, string]];

        expect((JSON.parse(second) as { iv: string }).iv).not.toBe((JSON.parse(first) as { iv: string }).iv);
    });

    it("leaves a row it cannot open alone when read mid-session, and drops it only when read from the boot listing", async () => {
        const written = createEncryptedOutboxStorage({ encryption: { getKey: async () => generateKey() }, onUnreadable: () => undefined }).storage;
        const onUnreadable = vi.fn<(storageKey: string) => void>();
        // A different key, as after a rotation: the executor's retry reads the row while it still holds the write in memory.
        const { leaderElection, storage: reader } = createEncryptedOutboxStorage({ encryption: { getKey: async () => generateKey() }, onUnreadable });

        await written.set("tx:1", JSON.stringify({ metadata: {} }));

        await expect(reader.get("tx:1")).rejects.toBeInstanceOf(Error);
        expect(onUnreadable).not.toHaveBeenCalled();
        expect(storedRows()).toHaveLength(1);

        await leaderElection.requestLeadership();
        await reader.keys();

        await expect(reader.get("tx:1")).resolves.toBeNull();
        expect(onUnreadable).toHaveBeenCalledWith("tx:1");
        expect(storedRows()).toStrictEqual([]);
    });

    it("reads a row again once a key provider that was momentarily unavailable recovers", async () => {
        const key = await generateKey();
        let locked = false;
        const adapter = createEncryptedOutboxStorage({
            encryption: {
                getKey: async () => {
                    if (locked) {
                        throw new Error("keystore locked");
                    }

                    return key;
                },
            },
            onUnreadable: () => undefined,
        }).storage;

        await adapter.set("tx:1", JSON.stringify({ metadata: {} }));

        locked = true;

        // The executor's retry reads the row without listing or writing first.
        await expect(adapter.get("tx:1")).rejects.toThrow("keystore locked");

        locked = false;

        await expect(adapter.get("tx:1")).resolves.toBe(JSON.stringify({ metadata: {} }));
    });

    it("asks the key provider again after a listed row vanished and a lookup was rejected", async () => {
        const key = await generateKey();
        let locked = false;
        const make = () =>
            createEncryptedOutboxStorage({
                encryption: {
                    getKey: async () => {
                        if (locked) {
                            throw new Error("keystore locked");
                        }

                        return key;
                    },
                },
                onUnreadable: () => undefined,
            });
        const { leaderElection, storage: adapter } = make();
        const other = make().storage;
        const value = JSON.stringify({ metadata: {} });

        await adapter.set("tx:1", value);
        await adapter.set("tx:2", value);
        await leaderElection.requestLeadership();
        await adapter.keys();

        // Another tab sent tx:1 after this listing, so the read of it finds nothing.
        await other.delete("tx:1");

        await expect(adapter.get("tx:1")).resolves.toBeNull();

        locked = true;
        await adapter.get("tx:2");
        locked = false;

        // A row this tab never listed, read once the keystore is back: the earlier rejection must not be reused.
        await other.set("tx:3", value);

        await expect(adapter.get("tx:3")).resolves.toBe(value);
    });

    it("makes a row deletable only in the listing taken after this tab became leader", async () => {
        const written = createEncryptedOutboxStorage({ encryption: { getKey: async () => generateKey() }, onUnreadable: () => undefined }).storage;
        const onUnreadable = vi.fn<(storageKey: string) => void>();
        const { leaderElection, storage: reader } = createEncryptedOutboxStorage({ encryption: { getKey: async () => generateKey() }, onUnreadable });

        await written.set("tx:1", JSON.stringify({ metadata: {} }));

        // A peek from a tab that is not (yet) the leader must not use up the restoration.
        await reader.keys();

        await expect(reader.get("tx:1")).rejects.toBeInstanceOf(Error);
        expect(storedRows()).toHaveLength(1);

        await leaderElection.requestLeadership();
        await reader.keys();

        await expect(reader.get("tx:1")).resolves.toBeNull();
        expect(onUnreadable).toHaveBeenCalledWith("tx:1");
        expect(storedRows()).toStrictEqual([]);
    });

    it("does not make a row deletable when this tab leads again after the boot restoration", async () => {
        let current = await generateKey();
        const onUnreadable = vi.fn<(storageKey: string) => void>();
        const { leaderElection, storage: adapter } = createEncryptedOutboxStorage({ encryption: { getKey: async () => current }, onUnreadable });
        const value = JSON.stringify({ metadata: {} });

        await adapter.set("tx:1", value);
        await leaderElection.requestLeadership();
        await adapter.keys();

        await expect(adapter.get("tx:1")).resolves.toBe(value);

        // The write is now in flight in the executor's memory. This tab loses leadership and wins it back, and the
        // executor lists the outbox again; the key was rotated meanwhile, so the row does not open.
        leaderElection.releaseLeadership();
        current = await generateKey();

        await expect(leaderElection.requestLeadership()).resolves.toBe(true);

        await adapter.keys();

        await expect(adapter.get("tx:1")).rejects.toBeInstanceOf(Error);
        expect(onUnreadable).not.toHaveBeenCalled();
        expect(storedRows()).toHaveLength(1);
    });

    it("keeps the restoration owed when its listing fails, and cleans up on the next leadership gain", async () => {
        const key = await generateKey();
        const sealWith = async (sealing: Key, name: string) => {
            const { storage: writer } = createEncryptedOutboxStorage({ encryption: { getKey: async () => sealing }, onUnreadable: () => undefined });

            await writer.set(name, JSON.stringify({ metadata: {} }));
        };
        const onUnreadable = vi.fn<(storageKey: string) => void>();
        const { leaderElection, storage: reader } = createEncryptedOutboxStorage({ encryption: { getKey: async () => key }, onUnreadable });

        await sealWith(await generateKey(), "tx:1");
        await sealWith(key, "tx:2");
        await leaderElection.requestLeadership();

        // The first listing, the boot restoration, fails: no row was restored. IndexedDB rejects a failed listing;
        // the localStorage adapter used here reports it as empty, so the rejection is injected.
        vi.spyOn(LocalStorageAdapter.prototype, "keys").mockRejectedValueOnce(new Error("storage unavailable"));

        await expect(reader.keys()).rejects.toThrow("storage unavailable");

        leaderElection.releaseLeadership();
        await leaderElection.requestLeadership();

        await expect(reader.keys()).resolves.toStrictEqual(["tx:1", "tx:2"]);
        await expect(reader.get("tx:1")).resolves.toBeNull();
        await expect(reader.get("tx:2")).resolves.toBe(JSON.stringify({ metadata: {} }));
        expect(onUnreadable).toHaveBeenCalledExactlyOnceWith("tx:1");
    });

    it("leaves a stored row alone when the outbox is listed again after boot and the provider rejects", async () => {
        const key = await generateKey();
        let locked = false;
        const onUnreadable = vi.fn<(storageKey: string) => void>();
        const { leaderElection, storage: adapter } = createEncryptedOutboxStorage({
            encryption: {
                getKey: async () => {
                    if (locked) {
                        throw new Error("keystore locked");
                    }

                    return key;
                },
            },
            onUnreadable,
        });

        await adapter.set("tx:1", JSON.stringify({ metadata: {} }));
        await leaderElection.requestLeadership();
        await adapter.keys();
        await adapter.get("tx:1");

        // `executor.peekOutbox()` lists and reads every row again, long after the restoration.
        locked = true;
        await adapter.keys();

        await expect(adapter.get("tx:1")).rejects.toThrow("keystore locked");
        expect(onUnreadable).not.toHaveBeenCalled();
        expect(storedRows()).toHaveLength(1);
    });

    // Pins what already happens, so a change to the adapter cannot start dropping the row or answer the peek with a short list.
    it("keeps a stored row when the executor's outbox peek cannot open it, and fails the peek with the provider's own error", async () => {
        expect.hasAssertions();

        const key = await generateKey();
        let locked = false;
        const encryption = {
            getKey: async () => {
                if (locked) {
                    throw new Error("keystore locked");
                }

                return key;
            },
        };
        const { database, mutation, onWriteRejected } = await boot({ encryption, mutation: never });

        await createExecutorOutboxSink(database.executor).enqueue(write());
        await vi.waitFor(() => {
            expect(mutation).toHaveBeenCalledTimes(1);
        });

        locked = true;

        // Not the boot restoration, so the row is not deleted or reported dropped. The peek fails rather than answer with a
        // short list: the executor's own retry reads the same row through the same store and needs the throw to try again.
        await expect(database.executor.peekOutbox()).rejects.toThrow("keystore locked");
        expect(onWriteRejected).not.toHaveBeenCalled();
        expect(storedRows()).toHaveLength(1);

        locked = false;

        await expect(database.executor.peekOutbox()).resolves.toHaveLength(1);
    });

    it("does not report a write as dropped when its row could not be deleted", async () => {
        const written = createEncryptedOutboxStorage({ encryption: { getKey: async () => generateKey() }, onUnreadable: () => undefined }).storage;
        const onUnreadable = vi.fn<(storageKey: string) => void>();
        const { leaderElection, storage: reader } = createEncryptedOutboxStorage({ encryption: { getKey: async () => generateKey() }, onUnreadable });

        await written.set("tx:1", JSON.stringify({ metadata: {} }));
        await leaderElection.requestLeadership();
        await reader.keys();

        // The adapters swallow some storage failures themselves, so the row simply stays.
        vi.stubGlobal("localStorage", { ...storage, removeItem: () => undefined });

        await expect(reader.get("tx:1")).resolves.toBeNull();
        expect(onUnreadable).not.toHaveBeenCalled();
        expect(storedRows()).toHaveLength(1);
    });

    it.each([
        [
            "tampered ciphertext",
            (name: string, raw: string): [string, string] => {
                const row = JSON.parse(raw) as { ct: string };
                const bytes = atob(row.ct);

                return [name, JSON.stringify({ ...row, ct: btoa(String.fromCodePoint((bytes.codePointAt(0)! + 1) % 256) + bytes.slice(1)) })];
            },
        ],
        ["a row moved to another storage key", (name: string, raw: string): [string, string] => [`${name}-moved`, raw]],
        [
            "a row relabelled with another version",
            (name: string, raw: string): [string, string] => [name, JSON.stringify({ ...(JSON.parse(raw) as object), version: "v9" })],
        ],
    ])("drops %s on the next boot, reports OFFLINE_DECRYPT_FAILED and does not replay it", async (_name, alter) => {
        const key = await generateKey();
        const encryption = { getKey: async () => key };

        await queueHeld(encryption, "v1");

        const [name, raw] = storedRows()[0]!;

        storage.removeItem(name);

        const [alteredName, alteredRaw] = alter(name, raw);

        storage.setItem(alteredName, alteredRaw);

        const { mutation, onWriteRejected } = await boot({ encryption, version: "v1" });

        await vi.waitFor(() => {
            expect(onWriteRejected).toHaveBeenCalledTimes(1);
        });

        expect(onWriteRejected.mock.calls[0]![0].code).toBe("OFFLINE_DECRYPT_FAILED");
        expect(onWriteRejected.mock.calls[0]![0].collection).toMatch(TX_KEY_RE);
        expect(mutation).not.toHaveBeenCalled();
        expect(storedRows()).toStrictEqual([]);
    });

    it("drops a write sealed under another key, and every write when the key provider rejects", async () => {
        const written = await generateKey();

        await queueHeld({ getKey: async () => written });

        const wrong = await boot({ encryption: { getKey: async () => generateKey() } });

        await vi.waitFor(() => {
            expect(wrong.onWriteRejected).toHaveBeenCalledTimes(1);
        });

        expect(wrong.onWriteRejected.mock.calls[0]![0].code).toBe("OFFLINE_DECRYPT_FAILED");
        expect(wrong.mutation).not.toHaveBeenCalled();

        // Leadership is exclusive: the next session cannot start while this one is still alive.
        wrong.database.executor.dispose();

        const sharedKey = await generateKey();

        await queueHeld({ getKey: async () => sharedKey });

        const locked = await boot({
            encryption: {
                getKey: async () => {
                    throw new Error("keystore locked");
                },
            },
        });

        await vi.waitFor(() => {
            expect(locked.onWriteRejected).toHaveBeenCalledTimes(1);
        });

        expect(locked.onWriteRejected.mock.calls[0]![0].code).toBe("OFFLINE_DECRYPT_FAILED");
        expect(locked.mutation).not.toHaveBeenCalled();
        expect(storedRows()).toStrictEqual([]);
    });

    it("drops a plaintext write left from before encryption was on", async () => {
        await queueHeld(undefined);

        expect(storedRows()[0]![1]).toContain("messages:send");

        const { mutation, onWriteRejected } = await boot({ encryption: { getKey: async () => generateKey() } });

        await vi.waitFor(() => {
            expect(onWriteRejected).toHaveBeenCalledTimes(1);
        });

        expect(onWriteRejected.mock.calls[0]![0].code).toBe("OFFLINE_DECRYPT_FAILED");
        expect(mutation).not.toHaveBeenCalled();
        expect(storedRows()).toStrictEqual([]);
    });

    it("opens a row from an older persistenceVersion first, so the stale drop still names its function", async () => {
        const key = await generateKey();
        const encryption = { getKey: async () => key };

        await queueHeld(encryption, "v1");

        const { mutation, onWriteRejected } = await boot({ encryption, version: "v2" });

        await vi.waitFor(() => {
            expect(onWriteRejected).toHaveBeenCalledTimes(1);
        });

        expect(onWriteRejected.mock.calls[0]![0]).toMatchObject({ code: "OFFLINE_VERSION_STALE", collection: "messages:send" });
        expect(mutation).not.toHaveBeenCalled();
    });

    it("stores nothing, in the clear or otherwise, when the key provider rejects", async () => {
        // At this level on purpose: a failed store inside the real executor also leaves an internal
        // promise of its own rejected with nothing awaiting it, which is true of a storage quota failure
        // today and says nothing about this wrapper.
        const rows = new Map<string, string>();
        const { storage: storageAdapter } = createEncryptedOutboxStorage({
            encryption: {
                getKey: async () => {
                    throw new Error("keystore locked");
                },
            },
            onUnreadable: () => undefined,
        });

        vi.stubGlobal("localStorage", { ...storage, setItem: (name: string, value: string) => rows.set(name, value) });

        await expect(storageAdapter.set("tx:1", JSON.stringify({ metadata: {}, secret: "the secret note" }))).rejects.toThrow("keystore locked");
        expect(rows.size).toBe(0);
        expect(storedRows()).toStrictEqual([]);
    });

    it("keeps today's plaintext storage when no key is configured", async () => {
        await queueHeld(undefined);

        const [, raw] = storedRows()[0]!;

        expect(raw).toContain("messages:send");
        expect(JSON.parse(raw)).not.toHaveProperty("fmt");
    });

    it("declines a write to the client's own queue, as without encryption, when the runtime has no durable store", async () => {
        vi.unstubAllGlobals();
        vi.stubGlobal("window", globalThis);
        vi.stubGlobal("navigator", { locks: memoryWebLocks() });

        const onStorageFailure = vi.fn<(diagnostic: { code: string }) => void>();
        const { client } = makeClient({ encryption: { getKey: async () => generateKey() }, mutation: never });
        const database = defineCollections(client, { users: { list: usersList } }, { onStorageFailure });

        executors.push(database.executor);
        await database.executor.waitForInit();

        // The sink refuses (the client keeps the write in its own, sealed and durable, queue) instead of
        // accepting it into a memory store that app kill would lose.
        await expect(createExecutorOutboxSink(database.executor).enqueue(write())).rejects.toBeInstanceOf(OutboxDeclinedError);
        expect(onStorageFailure).toHaveBeenCalledTimes(1);
    });

    it("declines a write to the client's own queue when IndexedDB refuses to open and there is no localStorage", async () => {
        vi.unstubAllGlobals();
        vi.stubGlobal("window", globalThis);
        vi.stubGlobal("navigator", { locks: memoryWebLocks() });
        vi.stubGlobal("indexedDB", {
            open: () => {
                throw new DOMException("blocked", "SecurityError");
            },
        });

        const onStorageFailure = vi.fn<(diagnostic: { code: string; mode: string }) => void>();
        const { client } = makeClient({ encryption: { getKey: async () => generateKey() }, mutation: never });
        const database = defineCollections(client, { users: { list: usersList } }, { onStorageFailure });

        executors.push(database.executor);
        await database.executor.waitForInit();

        // A store handed to the executor makes it offline-capable, and a memory store would lose the write on app
        // kill: the tab must not lead, so the sink declines and the client's own (sealed, durable) queue keeps it.
        expect(database.executor.isOfflineEnabled).toBe(false);
        await expect(createExecutorOutboxSink(database.executor).enqueue(write())).rejects.toBeInstanceOf(OutboxDeclinedError);
        expect(onStorageFailure).toHaveBeenCalledTimes(1);
        expect(onStorageFailure.mock.calls[0]![0]).toMatchObject({ code: "STORAGE_BLOCKED", mode: "online-only" });
    });

    it("never lets the executor's own probe pick plaintext localStorage after the wrapper found none", async () => {
        // localStorage refuses the wrapper's availability probe and then recovers before the executor
        // would run its own: with a key configured nothing may reach it in the clear.
        let refuse = true;

        vi.stubGlobal("localStorage", {
            ...storage,
            setItem: (name: string, value: string) => {
                if (refuse && name.startsWith("__offline-tx-probe__")) {
                    refuse = false;

                    throw new DOMException("blocked", "SecurityError");
                }

                storage.store.set(name, value);
            },
        });

        const { client } = makeClient({ encryption: { getKey: async () => generateKey() }, mutation: never });
        const database = defineCollections(client, { users: { list: usersList } });

        executors.push(database.executor);
        await database.executor.waitForInit();

        await expect(createExecutorOutboxSink(database.executor).enqueue(write())).rejects.toBeInstanceOf(OutboxDeclinedError);
        expect(storedRows()).toStrictEqual([]);
    });
});
