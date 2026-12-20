import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";

import { createBetterSqlite3Engine } from "../src/adapters/better-sqlite3";
import { LocalMirror } from "../src/local-mirror";
import { memoryByteStore } from "../src/storage/byte-stores";
import type { ClientReplicaHost } from "../src/storage/client-replica";
import { ClientReplica } from "../src/storage/client-replica";
import LocalReplicaNotReadyError from "../src/storage/local-replica-not-ready-error";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import type { ByteStore, ReplicaSession } from "../src/storage/types";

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

    // The retirement marker of a partition rides the same store: it is neither logged nor held, so these tests keep
    // watching the partition's own file.
    const isMarker = (name: string): boolean => name.endsWith(".retired");
    const store: ByteStore = {
        read: async (name) => {
            if (isMarker(name)) {
                return inner.read(name);
            }

            record(`read ${name}`);
            await gates.get("read");

            return inner.read(name);
        },
        remove: async (name) => {
            if (!isMarker(name)) {
                record(`remove ${name}`);
                await gates.get("remove");
            }

            await inner.remove(name);
        },
        removeIfMarked: async (name, marker) => {
            record(`remove ${name}`);
            await gates.get("remove");

            return inner.removeIfMarked(name, marker);
        },
        write: async (name, bytes) => {
            if (!isMarker(name)) {
                record(`write ${name}`);
                await gates.get("write");
            }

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

/** A store holding `rows` of `LIST` for `identity`, as an earlier session left them. */
const persisted = async (identity: string, rows: Record<string, unknown>[]): Promise<ByteStore> => {
    const inner = memoryByteStore();
    const earlier = connect(inner, hostFor({ fingerprint: () => identity }));

    earlier.register("k", LIST);
    await earlier.whenReady();
    earlier.confirmed("k", rows);
    await earlier.close();

    return inner;
};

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

describe("clientReplica open races", () => {
    it("takes the writer role as it is when the held frames are applied, not as it was when the open began", async () => {
        expect.assertions(2);

        let writer = true;
        const { hold, log, reached, store } = loggedStore(await persisted("subj:a", [{ id: "old" }]));
        const release = hold("read");
        const replica = connect(store, hostFor({ isWriter: () => writer }));

        replica.reconcile();
        // The open has asked for the role (as a writer) once it reads the file.
        await reached(`read ${fileOf("subj:a")}`);
        replica.register("k", LIST);
        replica.confirmed("k", [{ id: "held" }]);

        // This tab lost the lead while its file was opening.
        writer = false;
        release();
        await replica.whenReady();
        await replica.flush();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "held" }]);
        // A follower never writes the shared file: the held frame must not have scheduled a write.
        expect(log.filter((entry) => entry.startsWith("write"))).toHaveLength(0);

        await replica.close();
    });

    it("opens the identity that is current when a stale open finishes, and keeps waiters for it", async () => {
        expect.assertions(2);

        let id: string | null = "subj:a";
        const { hold, inner, reached, store } = loggedStore();
        const release = hold("read");
        const replica = connect(store, hostFor({ fingerprint: () => id }));

        replica.reconcile();
        await reached(`read ${fileOf("subj:a")}`);

        const waiting = replica.whenReady();

        // The first sign-in changed the identity with no `identityRetired` and no frame to say so.
        id = "subj:b";
        release();
        await waiting;

        expect(replica.query("SELECT 1 AS one")).toStrictEqual([{ one: 1 }]);
        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();

        await replica.close();
    });

    it("keeps the waiters queued when a listener moves the identity while the held frames are applied", async () => {
        expect.assertions(2);

        let id: string | null = "subj:a";
        const { hold, store } = loggedStore();
        const release = hold("read");
        const replica = connect(store, hostFor({ fingerprint: () => id }));
        let moved = false;

        replica.subscribe(() => {
            if (!moved && id === "subj:a") {
                moved = true;
                id = "subj:b";
                replica.identityRetired();
            }
        });
        replica.reconcile();
        replica.register("k", LIST);
        replica.confirmed("k", [{ id: "1" }]);

        const waiting = replica.whenReady();

        release();
        await waiting;

        // Resolved only once the session that serves the identity the client now holds is open.
        expect(moved).toBe(true);
        expect(() => replica.query("SELECT 1 AS one")).not.toThrow();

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

describe("clientReplica erasing a retired partition", () => {
    /** A store whose `remove` of `file` rejects `times` times, then works. */
    const removalFails = (inner: ByteStore, times: number) => {
        let left = times;
        const store: ByteStore = {
            read: async (name) => inner.read(name),
            remove: async (name) => {
                if (left > 0) {
                    left -= 1;

                    throw new Error("storage unavailable");
                }

                await inner.remove(name);
            },
            removeIfMarked: async (name, marker) => {
                if (left > 0) {
                    left -= 1;

                    throw new Error("storage unavailable");
                }

                return inner.removeIfMarked(name, marker);
            },
            write: async (name, bytes) => inner.write(name, bytes),
        };

        return store;
    };

    it("does not serve the old rows again when erasing them failed once, and erases them before it opens", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const replica = connect(removalFails(inner, 1), hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "secret" }]);

        // The same user's claims changed: the rows read under the old ones must go.
        replica.identityRetired();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.close();

        const next = connect(inner, hostFor());

        await next.whenReady();

        expect(next.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await next.close();
    });

    /** A store whose `remove` and, separately, `write` of a retirement marker fail while the matching switch is on. */
    const switchable = (inner: ByteStore) => {
        const state = { markerWrites: false, removes: false };
        const reads: string[] = [];
        const store: ByteStore = {
            read: async (name) => {
                reads.push(name);

                return inner.read(name);
            },
            remove: async (name) => {
                if (state.removes) {
                    throw new Error("storage unavailable");
                }

                await inner.remove(name);
            },
            removeIfMarked: async (name, marker) => {
                if (state.removes) {
                    throw new Error("storage unavailable");
                }

                return inner.removeIfMarked(name, marker);
            },
            write: async (name, bytes) => {
                if (state.markerWrites && name.endsWith(".retired")) {
                    throw new Error("marker unavailable");
                }

                await inner.write(name, bytes);
            },
        };

        return { reads, state, store };
    };

    it("does not read a retired partition again after a reload when its erase had failed", async () => {
        expect.assertions(7);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const before = switchable(inner);
        const replica = connect(before.store, hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        before.state.removes = true;
        replica.identityRetired();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        await replica.close();

        // The page was reloaded and storage is still failing: nothing remembers the failure but the store.
        const after = switchable(inner);

        after.state.removes = true;

        const reloaded = connect(after.store, hostFor());

        reloaded.register("k", LIST);

        await expect(reloaded.whenReady()).rejects.toThrow("storage unavailable");
        expect(() => reloaded.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);
        expect(after.reads).not.toContain(fileOf("subj:a"));

        // Storage came back: the next retirement of that identity erases the partition, clears the marker and serves it empty.
        after.state.removes = false;
        reloaded.identityRetired();
        await reloaded.whenReady();

        expect(reloaded.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await reloaded.flush();

        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();
        // The fresh file written after the erase holds nothing of the old rows.
        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await reloaded.close();
    });

    it("refuses the partition for the page when neither the erase nor the marker could be written", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { state, store } = switchable(inner);
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        state.removes = true;
        state.markerWrites = true;
        replica.identityRetired();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");
        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);

        // Nothing durable could be written, so only the page's memory holds the refusal: the rows are still on disk.
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();
    });

    it("erases the partition when only the marker could not be written", async () => {
        expect.assertions(2);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { state, store } = switchable(inner);
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        state.markerWrites = true;
        replica.identityRetired();
        await replica.whenReady();

        await replica.flush();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);
        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await replica.close();
    });

    it("empties only its own tables, and leaves the file, when a tab that is not the writer retires the claims", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "old" }]);
        const leader = connect(inner, hostFor());
        const follower = connect(inner, hostFor({ isWriter: () => false }));

        leader.register("k", LIST);
        follower.register("k", LIST);
        await leader.whenReady();
        await follower.whenReady();

        expect(follower.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "old" }]);

        // The leader retires first: it erases the file and writes what it holds under the new claims.
        leader.identityRetired();
        await leader.whenReady();
        leader.confirmed("k", [{ id: "new" }]);
        await leader.flush();

        // The follower retires after: what it read under the old claims goes, and the leader's file stays.
        follower.identityRetired();

        expect(follower.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);

        const reopened = connect(inner, hostFor());

        reopened.register("k", LIST);
        await reopened.whenReady();

        expect(reopened.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "new" }]);

        await Promise.all([leader.close(), follower.close(), reopened.close()]);
    });

    it("erases the partition of an open that failed after its retirement was decided, before the identity is served again", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        let failing = true;
        let opening!: () => void;
        let release!: () => void;
        const reading = new Promise<void>((resolve) => {
            opening = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        // The first read of the partition rejects once the retirement has overtaken it; storage works again after that.
        const store: ByteStore = {
            read: async (name) => {
                if (failing && name === fileOf("subj:a")) {
                    failing = false;
                    opening();
                    await gate;

                    throw new Error("storage unavailable");
                }

                return inner.read(name);
            },
            remove: async (name) => inner.remove(name),
            removeIfMarked: async (name, marker) => inner.removeIfMarked(name, marker),
            write: async (name, bytes) => inner.write(name, bytes),
        };
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        replica.reconcile();
        await reading;

        // The claims were retired while the file was opening, then the open failed: no session came back to erase.
        replica.identityRetired();
        release();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.flush();

        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();

        await replica.close();
    });

    /** A replica whose open of `subj:a` fails after the retirement of that identity was decided: only the eraser can still act on it. */
    const retiredWhileOpening = async (eraserOf: ConstructorParameters<typeof ClientReplica>[1]): Promise<ClientReplica> => {
        let opening!: () => void;
        let fail!: () => void;
        const reading = new Promise<void>((resolve) => {
            opening = resolve;
        });
        const gate = new Promise<ReplicaSession>((_resolve, reject) => {
            fail = () => {
                reject(new Error("storage unavailable"));
            };
        });
        const replica = new ClientReplica(
            async () => {
                opening();

                return gate;
            },
            eraserOf,
            hostFor(),
        );

        replica.register("k", LIST);
        replica.reconcile();
        await reading;
        replica.identityRetired();
        fail();

        return replica;
    };

    it("erases through the eraser it was given, so one that relies on its receiver still works", async () => {
        expect.assertions(1);

        class ReceiverBoundEraser {
            public readonly erased: string[] = [];

            private readonly owner = "partition-store";

            public async erase(): Promise<void> {
                this.erased.push(this.owner);
            }
        }

        const eraser = new ReceiverBoundEraser();
        const replica = await retiredWhileOpening(() => eraser);

        // `close` waits for the queued erase; `flush` has no session to wait on.
        await replica.close();

        expect(eraser.erased).toStrictEqual(["partition-store"]);
    });

    it("keeps working when the eraser for an identity cannot even be built", async () => {
        expect.assertions(2);

        // An identity with a lone surrogate cannot be encoded into a file name, so the factory throws for it.
        const replica = await retiredWhileOpening(() => {
            throw new URIError("URI malformed");
        });

        // The queued erase threw, yet the open that waits behind it still ran (and failed as the test's open does).
        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");
        await expect(replica.close()).resolves.toBeUndefined();
    });

    /**
     * A store whose reads of `file` fail while `down.reads` is on and whose removes of it fail while `down.removes` is on:
     * the byte store is unavailable, so neither the open of the partition nor the erase can get through. The first read
     * waits on `gate` so a retirement can be decided while that open is in flight.
     */
    const unavailable = (inner: ByteStore, file: string) => {
        const down = { markerWrites: false, reads: true, removes: true };
        const reads: string[] = [];
        let opening!: () => void;
        let release!: () => void;
        const inFlight = new Promise<void>((resolve) => {
            opening = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        let first = true;
        const store: ByteStore = {
            read: async (name) => {
                reads.push(name);

                if (down.reads && name === file) {
                    if (first) {
                        first = false;
                        opening();
                        await gate;
                    }

                    throw new Error("storage unavailable");
                }

                return inner.read(name);
            },
            remove: async (name) => {
                if (down.removes && name === file) {
                    throw new Error("storage unavailable");
                }

                await inner.remove(name);
            },
            removeIfMarked: async (name, marker) => {
                if (down.removes && name === file) {
                    throw new Error("storage unavailable");
                }

                return inner.removeIfMarked(name, marker);
            },
            write: async (name, bytes) => {
                if (down.markerWrites && name.endsWith(".retired")) {
                    throw new Error("marker unavailable");
                }

                await inner.write(name, bytes);
            },
        };

        return { down, inFlight, reads, release, store };
    };

    it("refuses the identity while the partition of a failed open cannot be erased, and erases it before serving it once storage is back", async () => {
        expect.assertions(4);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { down, inFlight, release, store } = unavailable(inner, fileOf("subj:a"));
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        replica.reconcile();
        await inFlight;
        replica.identityRetired();
        release();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");
        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);

        // Storage is back: the next retirement erases the partition before it opens, and serves it empty.
        down.reads = false;
        down.removes = false;
        replica.identityRetired();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.flush();

        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await replica.close();
    });

    it("does not read a partition again after a reload when its open and its erase both failed", async () => {
        expect.assertions(8);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const before = unavailable(inner, fileOf("subj:a"));
        const replica = connect(before.store, hostFor());

        replica.register("k", LIST);
        replica.reconcile();
        await before.inFlight;
        replica.identityRetired();
        before.release();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        await replica.close();

        // The obligation reached the store, not only this page: the partition is marked although no session ever opened.
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeDefined();

        // The page reloaded and the store still cannot remove: the old rows are not read, and the open says why.
        const still = unavailable(inner, fileOf("subj:a"));

        still.down.reads = false;

        const reloaded = connect(still.store, hostFor());

        reloaded.register("k", LIST);

        await expect(reloaded.whenReady()).rejects.toThrow("storage unavailable");
        expect(still.reads).not.toContain(fileOf("subj:a"));
        expect(() => reloaded.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);

        // The store recovered: a later page erases the partition first, serves it empty and clears the marker.
        still.down.removes = false;
        reloaded.identityRetired();
        await reloaded.whenReady();

        expect(reloaded.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await reloaded.flush();

        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();
        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await reloaded.close();
    });

    it("erases through the store alone while every read of the partition still fails", async () => {
        expect.assertions(4);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { down, inFlight, release, store } = unavailable(inner, fileOf("subj:a"));
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        replica.reconcile();
        await inFlight;

        // Reads of the partition are down for good: only the removal works, and the erase must not depend on a read.
        down.removes = false;
        replica.identityRetired();
        release();

        // The identity's next open fails like the first one, which is after the erase has run.
        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();
        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);

        await replica.close();
    });

    it("keeps the obligation in memory when neither the marker nor the erase could be written, and erases once storage is back", async () => {
        expect.assertions(4);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { down, inFlight, release, store } = unavailable(inner, fileOf("subj:a"));
        const replica = connect(store, hostFor());

        down.markerWrites = true;
        replica.register("k", LIST);
        replica.reconcile();
        await inFlight;
        replica.identityRetired();
        release();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");
        // Nothing durable could be written: only this page remembers.
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();

        down.reads = false;
        down.removes = false;
        down.markerWrites = false;
        replica.identityRetired();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.flush();

        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await replica.close();
    });

    it("erases the partition of an identity retired while its open still waited its turn", async () => {
        expect.assertions(2);

        const inner = await persisted("subj:b", [{ id: "secret" }]);
        let id: string | null = "subj:a";
        const { hold, store } = loggedStore(inner);
        const replica = connect(store, hostFor({ fingerprint: () => id }));

        replica.register("k", LIST);
        await replica.whenReady();

        // The previous identity's erase is held, so the next identity's open waits behind it.
        const release = hold("remove");

        id = "subj:b";
        replica.reconcile();
        // Its claims are retired before the open ever started.
        replica.identityRetired();
        release();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.flush();

        expect(Buffer.from((await inner.read(fileOf("subj:b"))) ?? []).toString("latin1")).not.toContain("secret");

        await replica.close();
    });

    it("does not remove a fresh snapshot another session published after it finished the erase this one left unfinished", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { state, store } = switchable(inner);
        let id: string | null = "subj:a";
        const first = connect(store, hostFor({ fingerprint: () => id }));

        first.register("k", LIST);
        await first.whenReady();

        // The erase fails once its marker is down: the file is still there, marked, and this client remembers the session.
        state.removes = true;
        first.identityRetired();

        await expect(first.whenReady()).rejects.toThrow("storage unavailable");

        // Another tab opens the marked partition: it finishes the erase and publishes rows read under the new claims.
        const second = connect(inner, hostFor());

        second.register("k", LIST);
        await second.whenReady();
        second.confirmed("k", [{ id: "fresh" }]);
        await second.flush();

        // Storage is back and this client returns to the subject: its saved erase is for a snapshot that is gone.
        state.removes = false;
        id = "subj:b";
        first.identityRetired();
        await first.whenReady();
        id = "subj:a";
        first.identityRetired();
        await first.whenReady();

        expect(first.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "fresh" }]);
        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).toContain("fresh");

        await Promise.all([first.close(), second.close()]);
    });

    it("does not remove a fresh snapshot when the erase of an unopened partition had already marked it and failed", async () => {
        expect.assertions(4);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { down, inFlight, release, store } = unavailable(inner, fileOf("subj:a"));
        const first = connect(store, hostFor());

        first.register("k", LIST);
        first.reconcile();
        await inFlight;

        // The open fails after the retirement was decided, and the erase marks the partition but cannot remove it.
        first.identityRetired();
        release();

        await expect(first.whenReady()).rejects.toThrow("storage unavailable");
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeDefined();

        // Another tab opens the marked partition: it finishes the erase and publishes rows read under the new claims.
        down.reads = false;
        down.removes = false;

        const second = connect(inner, hostFor());

        second.register("k", LIST);
        await second.whenReady();
        second.confirmed("k", [{ id: "fresh" }]);
        await second.flush();

        // This client retries: that retirement was finished by another session, and the snapshot is not its to remove.
        first.identityRetired();
        await first.whenReady();

        expect(first.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "fresh" }]);
        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).toContain("fresh");

        await Promise.all([first.close(), second.close()]);
    });

    it("stays closed to the partition when erasing it keeps failing, and says why", async () => {
        expect.assertions(4);

        const replica = connect(removalFails(await persisted("subj:a", [{ id: "secret" }]), Number.POSITIVE_INFINITY), hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        replica.identityRetired();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        // Nothing reads the retired rows: a read is refused, with the failure as its cause.
        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);
        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(
            expect.objectContaining({ cause: expect.objectContaining({ message: "storage unavailable" }) }),
        );

        // A later retirement tries the erase again.
        await expect(replica.close()).resolves.toBeUndefined();
    });

    /** A store whose first read of `file` rejects (an engine or storage failure while opening): the identity's open fails once, with nothing opened to erase. */
    const readFailsOnce = (inner: ByteStore, file: string): ByteStore => {
        let failed = false;

        return {
            ...inner,
            read: async (name) => {
                if (name === file && !failed) {
                    failed = true;

                    throw new Error("storage unavailable");
                }

                return inner.read(name);
            },
        };
    };

    it("erases the partition when the claims are retired after its open failed, so the next open does not serve the old rows", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const replica = connect(readFailsOnce(inner, fileOf("subj:a")), hostFor());

        replica.register("k", LIST);

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        // The same user's claims changed after the failure was recorded: nothing was opened, but the rows on disk were read under the old ones.
        replica.identityRetired();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.flush();

        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await replica.close();
    });

    it("erases the previous user's partition when they sign out after its open failed", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        let id: string | null = "subj:a";
        const replica = connect(readFailsOnce(inner, fileOf("subj:a")), hostFor({ fingerprint: () => id }));

        replica.register("k", LIST);

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        id = null;
        replica.identityRetired();
        await replica.whenReady();

        // Signed out: the previous user's file is gone from the store, not merely unread.
        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();

        await replica.close();
    });

    it("erases the previous user's partition when the identity changes with no retirement after its open failed", async () => {
        expect.assertions(2);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        let id: string | null = "subj:a";
        const replica = connect(readFailsOnce(inner, fileOf("subj:a")), hostFor({ fingerprint: () => id }));

        replica.register("k", LIST);

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        id = "subj:b";
        replica.reconcile();
        await replica.whenReady();

        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();

        await replica.close();
    });

    it("leaves the file of a tab that is not the writer alone when its open failed, and empties what it reads", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "old" }]);
        const follower = connect(readFailsOnce(inner, fileOf("subj:a")), hostFor({ isWriter: () => false }));

        follower.register("k", LIST);

        await expect(follower.whenReady()).rejects.toThrow("storage unavailable");

        // The writer owns the file and has already rewritten it under the new claims: this tab must not erase it.
        follower.identityRetired();
        await follower.whenReady();

        await expect(inner.read(fileOf("subj:a"))).resolves.toBeDefined();
        // What this tab read from it is emptied once in, as for a tab that is retired while its open is in flight.
        expect(follower.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);

        await follower.close();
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

describe("clientReplica frames held while the identity is unknown", () => {
    const ANON = "lunora-replica-anon.sqlite";

    it("keeps a frame held while a session probe re-opened the question out of the anonymous file until the identity is known", async () => {
        expect.assertions(3);

        let unresolved = false;
        const { hold, inner, reached, store } = loggedStore();
        const replica = connect(store, hostFor({ fingerprint: () => null, unresolved: () => unresolved }));
        const installed = new Promise<void>((resolve) => {
            replica.subscribe(resolve);
        });

        replica.register("k", LIST);

        const release = hold("read");

        replica.reconcile();
        await reached(`read ${ANON}`);

        // A probe starts while the anonymous file opens: a `null` fingerprint may still become a user. The frame is held.
        unresolved = true;
        replica.confirmed("k", [{ id: "leaked" }]);
        release();
        await installed;
        await replica.flush();

        // The session is open for nobody in particular yet: the frame was not confirmed under the anonymous identity.
        expect(Buffer.from((await inner.read(ANON)) ?? []).toString("latin1")).not.toContain("leaked");

        // The probe answered with no user: the held frame is the anonymous session's after all.
        unresolved = false;
        replica.reconcile();
        await replica.flush();

        expect(Buffer.from((await inner.read(ANON)) ?? []).toString("latin1")).toContain("leaked");
        expect(replica.rows("k", LIST)).toStrictEqual([{ id: "leaked" }]);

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

describe("clientReplica readiness while the identity is unknown", () => {
    it("keeps a wait pending while the identity is unknown, and ends it when the answer is the same anonymous identity", async () => {
        expect.assertions(4);

        let unresolved = false;
        const { hold, reached, store } = loggedStore();
        const release = hold("read");
        const replica = connect(store, hostFor({ fingerprint: () => null, unresolved: () => unresolved }));
        const opened = new Promise<void>((resolve) => {
            replica.subscribe(resolve);
        });
        let ready = false;

        replica.reconcile();
        await reached(`read lunora-replica-anon.sqlite`);

        // A session probe starts while the anonymous file is still opening.
        unresolved = true;

        const waiting = replica.whenReady().then(() => {
            ready = true;

            return ready;
        });

        release();
        await opened;
        await Promise.resolve();

        expect(ready).toBe(false);
        expect(() => replica.query("SELECT 1")).toThrow(LocalReplicaNotReadyError);

        // The probe answered: nobody is signed in, the same anonymous identity the file was opened for.
        unresolved = false;
        replica.reconcile();
        await waiting;

        expect(ready).toBe(true);
        expect(replica.query("SELECT 1 AS one")).toStrictEqual([{ one: 1 }]);

        await replica.close();
    });
});

describe("clientReplica a session probe that starts while the file opens", () => {
    it("applies the frames held during a session probe once it answers as the identity the session is open for", async () => {
        expect.assertions(4);

        let unresolved = false;
        let writer = false;
        const inner = memoryByteStore();
        const replica = connect(inner, hostFor({ fingerprint: () => null, isWriter: () => writer, unresolved: () => unresolved }));

        replica.register("k", LIST);
        await replica.whenReady();
        replica.confirmed("k", [{ id: "before" }]);

        // A session probe starts: the anonymous file is open and holds rows, but the identity is not known to be anonymous.
        unresolved = true;
        replica.confirmed("k", [{ id: "before" }, { id: "held" }]);

        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);

        // The probe answered signed out, and this tab took the lead while it was pending.
        unresolved = false;
        writer = true;
        replica.reconcile();

        expect(replica.query("SELECT id FROM fn_todos_list ORDER BY id")).toStrictEqual([{ id: "before" }, { id: "held" }]);

        // The role was asked again before the held frame was applied, so it was persisted.
        await replica.flush();

        expect(Buffer.from((await inner.read("lunora-replica-anon.sqlite")) ?? []).toString("latin1")).toContain("held");

        // Held frames are not replayed once applied.
        replica.confirmed("k", [{ id: "before" }]);

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "before" }]);

        await replica.close();
    });

    it("drops the frames held for an identity the client has left", async () => {
        expect.assertions(1);

        let id: string | null = "subj:a";
        let unknown = false;
        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => id, unresolved: () => unknown }));

        replica.register("k", LIST);
        await replica.whenReady();

        // Held while the identity is unknown, then the answer is another user.
        id = null;
        unknown = true;
        replica.confirmed("k", [{ id: "a-only" }]);
        id = "subj:b";
        unknown = false;
        replica.identityRetired();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.close();
    });
});

describe("clientReplica listeners that read while held frames are applied", () => {
    const DONE = { __lunoraRef: "todos:done" };

    it("applies each held frame once when a listener reads the replica as the open installs", async () => {
        expect.assertions(3);

        const { hold, reached, store } = loggedStore();
        const release = hold("read");
        const replica = connect(store, hostFor());
        const reads: number[] = [];

        replica.subscribe(() => {
            try {
                reads.push(replica.query("SELECT id FROM fn_todos_list").length);
            } catch {
                // Not readable yet: the listener woken before the session is served reads nothing.
            }
        });
        replica.register("a", LIST);
        replica.register("b", DONE);
        replica.reconcile();
        await reached(`read ${fileOf("subj:a")}`);
        replica.confirmed("a", [{ id: "1" }]);
        replica.confirmed("b", [{ id: "2" }]);
        release();
        await replica.whenReady();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);
        expect(replica.query("SELECT id FROM fn_todos_done")).toStrictEqual([{ id: "2" }]);
        // One notification for each held frame and one for the open: a read inside the listener applies nothing again.
        expect(reads.filter((count) => count > 0)).toHaveLength(3);

        await replica.close();
    });

    it("applies each frame held during a session probe once when a listener reads the replica", async () => {
        expect.assertions(3);

        let unresolved = false;
        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => null, unresolved: () => unresolved }));
        let reading = false;

        replica.register("a", LIST);
        replica.register("b", DONE);
        await replica.whenReady();

        unresolved = true;
        replica.confirmed("a", [{ id: "1" }]);
        replica.confirmed("b", [{ id: "2" }]);

        const changes = vi.fn<() => void>();

        replica.subscribe(() => {
            changes();

            if (!reading) {
                reading = true;
                // `query` reconciles first: it must not apply the frames this listener was woken by a second time.
                replica.query("SELECT 1 AS one");
                reading = false;
            }
        });

        unresolved = false;
        replica.reconcile();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);
        expect(replica.query("SELECT id FROM fn_todos_done")).toStrictEqual([{ id: "2" }]);
        expect(changes).toHaveBeenCalledTimes(2);

        await replica.close();
    });
});

describe("clientReplica readiness when a listener reacts to the open", () => {
    it("keeps a wait queued when the listener woken by the open retires the session just installed", async () => {
        expect.assertions(3);

        let id: string | null = "subj:a";
        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => id }));
        let moved = false;

        replica.subscribe(() => {
            if (!moved) {
                moved = true;
                id = "subj:b";
                replica.identityRetired();
            }
        });
        replica.reconcile();

        await replica.whenReady();

        // Resolved only once the session of the identity the client holds now is open: the wait never ends on a retired one.
        expect(moved).toBe(true);
        expect(id).toBe("subj:b");
        expect(() => replica.query("SELECT 1 AS one")).not.toThrow();

        await replica.close();
    });
});

describe("clientReplica claims retired while a follower opens", () => {
    it("keeps the writer's file when a follower still opening is told the claims were retired", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "old" }]);
        const { hold, log, reached, store } = loggedStore(inner);
        const release = hold("read");
        const follower = connect(store, hostFor({ isWriter: () => false }));

        follower.register("k", LIST);
        follower.reconcile();
        await reached(`read ${fileOf("subj:a")}`);

        follower.identityRetired();
        release();
        await follower.whenReady();

        // The tab holds nothing it read under the old claims, and never erased what the leader persisted.
        expect(follower.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);
        expect(log.filter((entry) => entry.startsWith("remove"))).toStrictEqual([]);
        await expect(inner.read(fileOf("subj:a"))).resolves.toBeDefined();

        await follower.close();
    });
});

describe("clientReplica close after a retirement", () => {
    it("still erases a retired partition whose open finished after the client closed", async () => {
        expect.assertions(1);

        const inner = await persisted("subj:a", [{ id: "old" }]);
        const { hold, reached, store } = loggedStore(inner);
        const release = hold("read");
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        replica.reconcile();
        await reached(`read ${fileOf("subj:a")}`);

        // The claims were retired while the file was opening, then the client closed before it finished.
        replica.identityRetired();

        const closing = replica.close();

        release();
        await closing;

        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();
    });
});
