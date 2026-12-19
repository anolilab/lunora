import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";

import { createBetterSqlite3Engine } from "../src/adapters/better-sqlite3";
import { memoryByteStore } from "../src/storage/byte-stores";
import type { ClientReplicaHost } from "../src/storage/client-replica";
import LocalReplicaNotReadyError from "../src/storage/local-replica-not-ready-error";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import type { ByteStore } from "../src/storage/types";

const LIST = { __lunoraRef: "todos:list" };
const fileOf = (identity: string): string => `lunora-replica-u-${encodeURIComponent(identity)}.sqlite`;

/** A byte store whose calls are logged, and whose `write` / `remove` can each be held until released. */
const loggedStore = (inner: ByteStore = memoryByteStore()) => {
    const log: string[] = [];
    const gates = new Map<string, Promise<void>>();
    let waiting: { entry: string; resolve: () => void }[] = [];

    const record = (entry: string): void => {
        log.push(entry);

        for (const waiter of waiting.filter((candidate) => candidate.entry === entry)) {
            waiter.resolve();
        }

        waiting = waiting.filter((candidate) => candidate.entry !== entry);
    };

    /** Resolves once the store has been asked for `entry` (for example `read <file>`). */
    const reached = async (entry: string): Promise<void> =>
        new Promise<void>((resolve) => {
            if (log.includes(entry)) {
                resolve();
            } else {
                waiting.push({ entry, resolve });
            }
        });

    const hold = (operation: "read" | "remove" | "write"): (() => void) => {
        let release: () => void = () => undefined;

        gates.set(
            operation,
            new Promise<void>((resolve) => {
                release = resolve;
            }),
        );

        return () => {
            release();
            gates.delete(operation);
        };
    };

    const store: ByteStore = {
        read: async (name) => {
            record(`read ${name}`);
            await gates.get("read");

            return inner.read(name);
        },
        remove: async (name) => {
            record(`remove ${name}`);
            await gates.get("remove");
            await inner.remove(name);
        },
        write: async (name, bytes) => {
            record(`write ${name}`);
            await gates.get("write");
            await inner.write(name, bytes);
        },
    };

    return { hold, inner, log, reached, store };
};

const hostFor = (overrides: Partial<ClientReplicaHost> = {}): ClientReplicaHost => {
    return {
        fingerprint: () => "subj:a",
        isWriter: () => true,
        unresolved: () => false,
        ...overrides,
    };
};

const connect = (store: ByteStore, host: ClientReplicaHost) => createSnapshotStorage({ engine: createBetterSqlite3Engine(Database), store }).connect(host);

describe("clientReplica", () => {
    it("serves reads only to the identity the client holds, even before the old session is retired", async () => {
        expect.assertions(3);

        let current: string | null | undefined = "subj:a";
        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => current ?? null, unresolved: () => current === undefined }));

        replica.reconcile();
        await replica.whenReady();

        expect(replica.query("SELECT 1 AS one")).toStrictEqual([{ one: 1 }]);

        // The identity moved and nothing has told the replica yet: the open session is someone else's.
        current = "subj:b";

        expect(() => replica.query("SELECT 1 AS one")).toThrow(LocalReplicaNotReadyError);

        // A `null` that may still become a user is not an identity either.
        current = undefined;

        expect(() => replica.query("SELECT 1 AS one")).toThrow(LocalReplicaNotReadyError);

        await replica.close();
    });

    it("opens as a writer only when the host says so, and follows the role as it moves between tabs", async () => {
        expect.assertions(3);

        let writer = false;
        const { log, store } = loggedStore();
        const replica = connect(store, hostFor({ isWriter: () => writer }));

        replica.register("k", LIST);
        await replica.whenReady();
        await replica.flush();

        // A non-writer does not even write the fresh file.
        expect(log.filter((entry) => entry.startsWith("write"))).toStrictEqual([]);

        // This tab became the leader: the next frame is the moment it learns it, and it persists what it holds.
        writer = true;
        replica.confirmed("k", [{ id: "1" }]);
        await replica.flush();

        expect(log.filter((entry) => entry.startsWith("write"))).toStrictEqual([`write ${fileOf("subj:a")}`]);

        // Demoted again: the next frame is not written.
        writer = false;
        replica.confirmed("k", [{ id: "1" }, { id: "2" }]);
        await replica.flush();

        expect(log.filter((entry) => entry.startsWith("write"))).toHaveLength(1);

        await replica.close();
    });

    it("erases a session whose open finished after the identity had already moved on", async () => {
        expect.assertions(2);

        let id: string | null = "subj:a";
        const { hold, inner, log, reached, store } = loggedStore();
        const release = hold("read");
        const replica = connect(store, hostFor({ fingerprint: () => id }));

        replica.reconcile();
        // Alice's file is being opened (and held) before the identity moves.
        await reached(`read ${fileOf("subj:a")}`);

        id = "subj:b";
        replica.reconcile();
        release();
        await replica.whenReady();
        await replica.flush();

        // Alice's open resolved for an identity nobody holds any more: her file is erased, bob's is served.
        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();
        expect(log.filter((entry) => entry.startsWith("read"))).toStrictEqual([`read ${fileOf("subj:a")}`, `read ${fileOf("subj:b")}`]);

        await replica.close();
    });

    it("opens the next session only after the last one's file has been erased", async () => {
        expect.assertions(2);

        const { hold, log, reached, store } = loggedStore();
        let current: string | null = "subj:a";
        const replica = connect(store, hostFor({ fingerprint: () => current }));

        replica.reconcile();
        await replica.whenReady();
        replica.register("k", LIST);
        replica.confirmed("k", [{ id: "1" }]);
        await replica.flush();

        // Sign out and straight back in as the same user: the erase of the first session is still in flight.
        const release = hold("remove");

        current = null;
        replica.reconcile();
        await reached(`remove ${fileOf("subj:a")}`);

        current = "subj:a";
        replica.reconcile();

        const reopened = replica.whenReady();

        release();
        await reopened;

        // The second open found the file gone, so it never read the first session's rows.
        expect(log.indexOf(`remove ${fileOf("subj:a")}`)).toBeGreaterThan(-1);
        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.close();
    });

    it("takes a frame with a null row without throwing and keeps the others", async () => {
        expect.assertions(2);

        const replica = connect(loggedStore().store, hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        // A `get` that found nothing sits in a result array as `null`.
        expect(() => {
            replica.confirmed("k", [{ id: "1" }, null]);
        }).not.toThrow();
        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);

        await replica.close();
    });

    it("rejects whenReady called after close", async () => {
        expect.assertions(1);

        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => null, unresolved: () => true }));

        await replica.close();

        await expect(replica.whenReady()).rejects.toThrow(LocalReplicaNotReadyError);
    });

    it("rejects whenReady once closed", async () => {
        expect.assertions(1);

        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => null, unresolved: () => true }));
        const pending = replica.whenReady();

        await replica.close();

        await expect(pending).rejects.toThrow("closed");
    });

    it("refuses a second argument set of one function, and hands over a value the query already holds", async () => {
        expect.assertions(3);

        const replica = connect(loggedStore().store, hostFor());

        replica.register("todos:list::{a}", LIST, [{ id: "1" }]);

        expect(() => {
            replica.register("todos:list::{b}", LIST);
        }).toThrow("already mirrored with other arguments");
        expect(() => {
            replica.register("todos:list::{a}", LIST);
        }).not.toThrow();

        await replica.whenReady();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);

        await replica.close();
    });
});

describe("clientReplica frames and listeners", () => {
    it("holds the latest frame per query until the file is open, then applies it after the persisted rows", async () => {
        expect.assertions(3);

        const { hold, store } = loggedStore();
        const release = hold("read");
        const replica = connect(store, hostFor());

        replica.reconcile();
        replica.register("k", LIST);
        replica.confirmed("k", [{ id: "1", title: "first" }]);
        replica.confirmed("k", [{ id: "1", title: "second" }]);

        // The file is still opening: nothing can be read and nothing is applied yet.
        expect(() => replica.query("SELECT 1")).toThrow(LocalReplicaNotReadyError);

        release();
        await replica.whenReady();

        expect(replica.query("SELECT id, title FROM fn_todos_list")).toStrictEqual([{ id: "1", title: "second" }]);

        // A frame for a query nobody registered, or a missing value, is ignored.
        replica.confirmed("unknown", [{ id: "9" }]);
        replica.confirmed("k", undefined);

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);

        await replica.close();
    });

    it("stops feeding a query once it is released, and lets another argument set take its table", async () => {
        expect.assertions(2);

        const replica = connect(loggedStore().store, hostFor());

        replica.register("a", LIST);
        await replica.whenReady();
        replica.confirmed("a", [{ id: "1" }]);
        replica.release("a");
        replica.confirmed("a", [{ id: "2" }]);

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);

        // The table is free for a different argument set now.
        expect(() => {
            replica.register("b", LIST);
        }).not.toThrow();

        await replica.close();
    });

    it("notifies subscribers when rows change and when it opens, and survives a listener that throws", async () => {
        expect.assertions(3);

        const replica = connect(loggedStore().store, hostFor());
        const seen: string[] = [];

        replica.subscribe(() => {
            throw new Error("a faulty listener");
        });

        const stop = replica.subscribe(() => {
            seen.push("changed");
        });

        replica.register("k", LIST);
        await replica.whenReady();

        const afterOpen = seen.length;

        replica.confirmed("k", [{ id: "1" }]);

        expect(afterOpen).toBeGreaterThan(0);
        expect(seen.length).toBeGreaterThan(afterOpen);

        stop();
        replica.confirmed("k", [{ id: "2" }]);

        expect(seen).toHaveLength(afterOpen + 1);

        await replica.close();
    });

    it("reports a database that fails to open, and keeps reporting it for reads and waits", async () => {
        expect.assertions(4);

        const broken = createSnapshotStorage({
            engine: {
                open: async () => {
                    throw new Error("disk unavailable");
                },
            },
            store: memoryByteStore(),
        }).connect(hostFor());
        const waiting = broken.whenReady();

        await expect(waiting).rejects.toThrow("disk unavailable");
        await expect(broken.whenReady()).rejects.toThrow("disk unavailable");
        expect(() => broken.query("SELECT 1")).toThrow(LocalReplicaNotReadyError);

        // A frame for a replica that failed to open is dropped, not held for ever.
        broken.register("k", LIST);
        broken.confirmed("k", [{ id: "1" }]);

        await expect(broken.close()).resolves.toBeUndefined();
    });

    it("does nothing after close, and refuses a Cloudflare Worker", async () => {
        expect.assertions(3);

        const replica = connect(loggedStore().store, hostFor());

        await replica.whenReady();
        await replica.close();
        replica.reconcile();

        expect(() => replica.query("SELECT 1")).toThrow(LocalReplicaNotReadyError);

        vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });

        try {
            expect(() => connect(loggedStore().store, hostFor())).toThrow("not supported inside a Cloudflare Worker");
        } finally {
            vi.unstubAllGlobals();
        }

        // Flushing a replica with nothing open resolves.
        await expect(replica.flush()).resolves.toBeUndefined();
    });
});

describe("clientReplica identity edges", () => {
    it("opens once a frame arrives for an identity that settled without a setAuthToken", async () => {
        expect.assertions(3);

        let current: string | null | undefined;
        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => current ?? null, unresolved: () => current === undefined }));
        const waiting = replica.whenReady();

        replica.register("k", LIST);
        // The open attempt queued at construction has run and found the identity unknown.
        await Promise.resolve();

        // A session probe answered "nobody": the identity is known, and nothing called reconcile.
        current = null;
        replica.confirmed("k", [{ id: "1" }]);

        await waiting;

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);

        // A read re-checks too.
        const second = connect(loggedStore().store, hostFor({ fingerprint: () => current ?? null, unresolved: () => current === undefined }));

        current = undefined;
        second.register("k", LIST);
        current = "subj:a";

        expect(() => second.query("SELECT 1")).toThrow(LocalReplicaNotReadyError);

        await second.whenReady();

        expect(second.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.close();
        await second.close();
    });

    it("erases the replica of a user whose claims changed, though the identity is the same", async () => {
        expect.assertions(3);

        const { log, reached, store } = loggedStore();
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        await replica.whenReady();
        replica.confirmed("k", [{ id: "1" }]);
        await replica.flush();

        replica.identityRetired();
        await reached(`remove ${fileOf("subj:a")}`);
        await replica.whenReady();

        // The rows read under the old claims are gone from memory and from disk, and the file is read again afterwards.
        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);
        expect(log.filter((entry) => entry.startsWith("read"))).toHaveLength(2);
        expect(log.lastIndexOf(`read ${fileOf("subj:a")}`)).toBeGreaterThan(log.indexOf(`remove ${fileOf("subj:a")}`));

        await replica.close();
    });
});
