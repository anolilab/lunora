import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";

import { createBetterSqlite3Engine } from "../src/adapters/better-sqlite3";
import { LocalMirror } from "../src/local-mirror";
import { memoryByteStore } from "../src/storage/byte-stores";
import LocalReplicaNotReadyError from "../src/storage/local-replica-not-ready-error";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import { connect, fileOf, hostFor, LIST, loggedStore, persisted } from "./_helpers/client-replica-fixtures";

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
        expect(log.filter((entry) => entry.startsWith("read") && !entry.endsWith(".epoch"))).toStrictEqual([
            `read ${fileOf("subj:a")}`,
            `read ${fileOf("subj:b")}`,
        ]);

        await replica.close();
    });

    it("opens the next session only after the last one's file has been erased", async () => {
        expect.assertions(1);

        const { hold, reached, store } = loggedStore();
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

    it("reads another query's retained rows as nobody's when the frame that would replace them could not be taken", async () => {
        expect.assertions(3);

        const replica = connect(loggedStore().store, hostFor());

        replica.register("a", LIST);
        await replica.whenReady();
        replica.confirmed("a", [{ id: "1" }]);

        expect(replica.rows("a", LIST)).toStrictEqual([{ id: "1" }]);

        // Another argument set of the function takes the table over, and its first frame fails to land.
        replica.release("a");
        replica.register("b", LIST);

        const applyDiff = vi.spyOn(LocalMirror.prototype, "applyDiff").mockImplementationOnce(() => {
            throw new Error("storage unavailable");
        });

        replica.confirmed("b", [{ id: "2" }]);

        // The rows still in the table are the first set's: they are no answer for `b`.
        expect(replica.rows("b", LIST)).toBeUndefined();

        applyDiff.mockRestore();
        replica.confirmed("b", [{ id: "2" }]);

        expect(replica.rows("b", LIST)).toStrictEqual([{ id: "2" }]);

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

    it("refuses a second function that maps to a table another mirrored query already uses", async () => {
        expect.assertions(4);

        const replica = connect(loggedStore().store, hostFor());

        // `todos/list` and `todos_list` both derive `fn_todos_list`.
        replica.register("slash", { __lunoraRef: "todos/list" });

        expect(() => {
            replica.register("underscore", { __lunoraRef: "todos_list" });
        }).toThrow("fn_todos_list");
        // Registering the same subscription again stays valid, and so does a function with a table of its own.
        expect(() => {
            replica.register("slash", { __lunoraRef: "todos/list" });
        }).not.toThrow();
        expect(() => {
            replica.register("other", { __lunoraRef: "todos/other" });
        }).not.toThrow();

        // The refused one left nothing behind: once the first is released the table is free for it.
        replica.release("slash");

        expect(() => {
            replica.register("underscore", { __lunoraRef: "todos_list" });
        }).not.toThrow();

        await replica.close();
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

        // A frame for a query nobody registered is ignored.
        replica.confirmed("unknown", [{ id: "9" }]);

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

describe("clientReplica retracting a confirmed value", () => {
    it("empties the table of a query whose confirmed value was withdrawn, and keeps it empty on disk", async () => {
        expect.assertions(3);

        const inner = memoryByteStore();
        const replica = connect(inner, hostFor());

        replica.register("k", LIST);
        await replica.whenReady();
        replica.confirmed("k", [{ id: "1" }, { id: "2" }]);
        replica.confirmed("k", undefined);

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);

        await replica.close();

        const reopened = connect(inner, hostFor());

        reopened.register("k", LIST);
        await reopened.whenReady();

        expect(reopened.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);

        // The value comes back: the table follows it.
        reopened.confirmed("k", [{ id: "3" }]);

        expect(reopened.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "3" }]);

        await reopened.close();
    });

    it("drops a held frame and clears the persisted rows when the value is withdrawn while the file opens", async () => {
        expect.assertions(2);

        const inner = await persisted("subj:a", [{ id: "old" }]);
        const { hold, store } = loggedStore(inner);
        const release = hold("read");
        const replica = connect(store, hostFor());

        replica.reconcile();
        replica.register("k", LIST);
        replica.confirmed("k", [{ id: "held" }]);
        replica.confirmed("k", undefined);
        release();
        await replica.whenReady();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);

        await replica.close();

        const reopened = connect(inner, hostFor());

        reopened.register("k", LIST);
        await reopened.whenReady();

        expect(reopened.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);

        await reopened.close();
    });

    it("keeps the persisted rows of a query that registers with no value yet, for an offline start", async () => {
        expect.assertions(1);

        const replica = connect(await persisted("subj:a", [{ id: "1" }]), hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);

        await replica.close();
    });
});

describe("clientReplica failures", () => {
    it("opens the identity the client holds now instead of replaying the failure of the one it left", async () => {
        expect.assertions(3);

        let fail = true;
        let opens = 0;
        let id: string | null = null;
        const replica = createSnapshotStorage({
            engine: {
                open: async (bytes) => {
                    opens += 1;

                    if (fail) {
                        throw new Error("disk unavailable");
                    }

                    return createBetterSqlite3Engine(Database).open(bytes);
                },
            },
            store: memoryByteStore(),
        }).connect(hostFor({ fingerprint: () => id }));

        await expect(replica.whenReady()).rejects.toThrow("disk unavailable");

        // Asked again for the same identity: no new attempt.
        await expect(replica.whenReady()).rejects.toThrow("disk unavailable");

        // A first sign-in: the identity changed with no `identityRetired`, and the new partition can open.
        fail = false;
        id = "subj:a";

        await expect(replica.whenReady()).resolves.toBeUndefined();

        await replica.close();
    });

    it("reads again for the new identity before a read reports the stored failure", async () => {
        expect.assertions(3);

        let fail = true;
        let id: string | null = null;
        const replica = createSnapshotStorage({
            engine: {
                open: async (bytes) => {
                    if (fail) {
                        throw new Error("disk unavailable");
                    }

                    return createBetterSqlite3Engine(Database).open(bytes);
                },
            },
            store: memoryByteStore(),
        }).connect(hostFor({ fingerprint: () => id }));

        await expect(replica.whenReady()).rejects.toThrow("disk unavailable");

        fail = false;
        id = "subj:a";

        // The failure belongs to the identity that is gone: this read is "not ready yet", with no cause.
        let thrown: unknown;

        try {
            replica.query("SELECT 1");
        } catch (error) {
            thrown = error;
        }

        expect(thrown).toBeInstanceOf(LocalReplicaNotReadyError);
        expect((thrown as Error).cause).toBeUndefined();

        await replica.close();
    });

    it("tells the subscribers when it closes, before it forgets them", async () => {
        expect.assertions(2);

        const replica = connect(loggedStore().store, hostFor());
        const listener = vi.fn<() => void>();

        replica.subscribe(listener);
        await replica.whenReady();
        listener.mockClear();

        await replica.close();

        expect(listener).toHaveBeenCalledTimes(1);
        expect(() => replica.query("SELECT 1")).toThrow(LocalReplicaNotReadyError);
    });
});

describe("clientReplica opening a file whose table shape drifted", () => {
    it("opens and mirrors a table whose persisted shape lacks the primary key the build now declares", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "old" }]);
        const storage = createSnapshotStorage({ engine: createBetterSqlite3Engine(Database), store: inner });
        // The same `version`, but a build that now keys the table by `uuid`.
        const replica = storage.connect(hostFor(), { tables: { fn_todos_list: { primaryKey: "uuid" } } });

        replica.register("k", LIST);

        await expect(replica.whenReady()).resolves.toBeUndefined();

        replica.confirmed("k", [{ uuid: "u1" }]);

        expect(replica.rows("k", LIST)).toStrictEqual([{ uuid: "u1" }]);
        expect(replica.query("SELECT name FROM pragma_table_info('fn_todos_list') ORDER BY name")).toStrictEqual([{ name: "uuid" }]);

        await replica.close();
    });
});

describe("clientReplica table ownership", () => {
    it("refuses a function whose table differs from a mirrored one only in letter case, which SQLite folds", () => {
        expect.assertions(2);

        const replica = connect(loggedStore().store, hostFor());

        replica.register("a", { __lunoraRef: "todos:List" });

        expect(() => {
            replica.register("b", { __lunoraRef: "todos:list" });
        }).toThrow("already holds");

        // Once the first is released the name is free again, whatever its spelling.
        replica.release("a");

        expect(() => {
            replica.register("b", { __lunoraRef: "todos:list" });
        }).not.toThrow();
    });
});

describe("clientReplica writer role", () => {
    it("stops writing at the next lap once the tab has lost the lead, though no frame told it", async () => {
        expect.assertions(2);

        let writer = true;
        const { hold, log, reached, store } = loggedStore();
        const replica = connect(store, hostFor({ isWriter: () => writer }));

        replica.register("k", LIST);
        await replica.whenReady();
        await replica.flush();

        const writes = (): number => log.filter((entry) => entry === `write ${fileOf("subj:a")}`).length;
        const before = writes();
        const release = hold("write");

        replica.confirmed("k", [{ id: "1" }]);
        await reached(`write ${fileOf("subj:a")}`);

        // A second change lands while the first write is in flight, then the lead moves to another tab.
        replica.confirmed("k", [{ id: "1" }, { id: "2" }]);
        writer = false;
        release();
        await replica.flush();

        expect(writes() - before).toBe(1);
        expect(replica.query("SELECT id FROM fn_todos_list")).toHaveLength(2);

        await replica.close();
    });
});

describe("clientReplica withdrawing a confirmed value", () => {
    it("empties the table of a withdrawn value even when its rows carry no primary key", async () => {
        expect.assertions(3);

        const replica = connect(loggedStore().store, hostFor());
        const changed = vi.fn<() => void>();

        replica.register("k", LIST);
        await replica.whenReady();
        replica.confirmed("k", [{ total: 1 }]);

        expect(replica.query("SELECT * FROM fn_todos_list")).toHaveLength(1);

        replica.subscribe(changed);
        replica.confirmed("k", undefined);

        expect(replica.query("SELECT * FROM fn_todos_list")).toStrictEqual([]);
        expect(changed).toHaveBeenCalledTimes(1);

        await replica.close();
    });
});
