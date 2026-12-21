import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createSqliteWasmEngine } from "../src/adapters/sqlite-wasm";
import { createSqlJsEngine } from "../src/adapters/sqljs";
import { memoryByteStore } from "../src/storage/byte-stores";
import { fileByteStore } from "../src/storage/node";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import type { ByteStore, ReplicaStorage, SnapshotEngine } from "../src/storage/types";
import { combos, loadEngines, removeTemporaryDirectories, sqlJs, temporaryDirectories, todos } from "./_helpers/storage-fixtures";

// eslint-disable-next-line vitest/require-top-level-describe -- the WASM engines are shared by every `describe.each` block of the file, so their init is file-scoped
beforeAll(loadEngines);

// eslint-disable-next-line vitest/require-top-level-describe -- the temporary directories are shared by every block of the file, so the cleanup is file-scoped
afterEach(removeTemporaryDirectories);

describe.each(combos)("replica storage contract (%s)", (_name, makeEngine, makeStore) => {
    const fresh = async (): Promise<{ storage: ReplicaStorage; store: ByteStore }> => {
        const store = await makeStore();

        return { storage: createSnapshotStorage({ engine: makeEngine(), store }), store };
    };

    it("reads back after close and reopen", async () => {
        expect.assertions(2);

        const { storage } = await fresh();
        const first = await storage.open("subj:a");

        first.mirror.applyDiff(todos("1", "2"));
        await first.close();

        const second = await storage.open("subj:a");

        expect(second.mirror.query("SELECT id, title FROM todos ORDER BY id")).toStrictEqual([
            { id: "1", title: "todo 1" },
            { id: "2", title: "todo 2" },
        ]);
        expect(second.mirror.version).toBe(0);

        await second.close();
    });

    it("destroy erases the file, so a reopen is empty", async () => {
        expect.assertions(2);

        const { storage, store } = await fresh();
        const first = await storage.open("subj:a");

        first.mirror.applyDiff(todos("1"));
        await first.flush();

        await expect(store.read("lunora-replica-u-subj%3Aa.sqlite")).resolves.toBeDefined();

        await first.destroy();

        const second = await storage.open("subj:a");

        expect(second.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);

        await second.close();
    });

    it("keeps a partition whose erase failed unreadable across a reopen, until an erase succeeds", async () => {
        expect.assertions(5);

        const { store } = await fresh();
        const file = "lunora-replica-u-subj%3Aa.sqlite";
        const reads: string[] = [];
        let failing = true;
        const flaky: ByteStore = {
            read: async (name) => {
                reads.push(name);

                return store.read(name);
            },
            remove: async (name) => {
                if (failing && name === file) {
                    throw new Error("storage unavailable");
                }

                await store.remove(name);
            },
            removeIfMarked: async (name, marker) => {
                if (failing && name === file) {
                    throw new Error("storage unavailable");
                }

                return store.removeIfMarked(name, marker);
            },
            write: async (name, bytes) => store.write(name, bytes),
        };
        const first = await createSnapshotStorage({ engine: makeEngine(), store: flaky }).open("subj:a");

        first.mirror.applyDiff(todos("1"));
        await first.flush();

        await expect(first.destroy()).rejects.toThrow("storage unavailable");

        // A reload: nothing in memory remembers the failure, and the bytes are still on disk.
        reads.length = 0;

        await expect(createSnapshotStorage({ engine: makeEngine(), store: flaky }).open("subj:a")).rejects.toThrow("storage unavailable");
        // The rows were never read, not even to be thrown away.
        expect(reads).not.toContain(file);

        failing = false;

        const reopened = await createSnapshotStorage({ engine: makeEngine(), store: flaky }).open("subj:a");

        expect(reopened.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);
        await expect(store.read(`${file}.retired`)).resolves.toBeUndefined();

        await reopened.close();
    });

    it("erases a partition whose retirement marker holds anything at all, never reading it", async () => {
        expect.assertions(4);

        const { storage, store } = await fresh();
        const file = "lunora-replica-u-subj%3Aa.sqlite";
        const first = await storage.open("subj:a");

        first.mirror.applyDiff(todos("1"));
        await first.close();

        // The marker's presence is the record: whatever bytes a crashed or foreign writer left in it still owe the erase.
        await store.write(`${file}.retired`, new Uint8Array([0xff, 0x00, 0x7f, 0xfe, 0x01]));

        const reopened = await storage.open("subj:a");

        expect(reopened.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);
        await expect(store.read(`${file}.retired`)).resolves.toBeUndefined();

        await reopened.close();

        // Persisted once more by the fresh session, with nothing of the old rows.
        expect(Buffer.from((await store.read(file)) ?? []).toString("latin1")).not.toContain("todo");
        await expect(store.read(`${file}.retired`)).resolves.toBeUndefined();
    });

    it("refuses to open a partition whose retirement marker cannot be read, without reading the partition", async () => {
        expect.assertions(2);

        const { store } = await fresh();
        const file = "lunora-replica-u-subj%3Aa.sqlite";
        const reads: string[] = [];
        const flaky: ByteStore = {
            read: async (name) => {
                reads.push(name);

                if (name === `${file}.retired`) {
                    throw new Error("marker unreadable");
                }

                return store.read(name);
            },
            remove: async (name) => store.remove(name),
            removeIfMarked: async (name, marker) => store.removeIfMarked(name, marker),
            write: async (name, bytes) => store.write(name, bytes),
        };

        await expect(createSnapshotStorage({ engine: makeEngine(), store: flaky }).open("subj:a")).rejects.toThrow("marker unreadable");
        expect(reads).not.toContain(file);
    });

    it("never shows one identity's rows to another", async () => {
        expect.assertions(3);

        const { storage } = await fresh();
        const alice = await storage.open("subj:alice");

        alice.mirror.applyDiff(todos("a1"));
        await alice.close();

        const bob = await storage.open("subj:bob");

        expect(bob.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);

        const anonymous = await storage.open(null);

        expect(anonymous.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);

        await bob.close();
        await anonymous.close();

        const aliceAgain = await storage.open("subj:alice");

        expect(aliceAgain.mirror.query("SELECT id FROM todos")).toStrictEqual([{ id: "a1" }]);

        await aliceAgain.close();
    });

    it("drops a file another identity's bytes were placed under", async () => {
        expect.assertions(1);

        const { storage, store } = await fresh();
        const alice = await storage.open("subj:alice");

        alice.mirror.applyDiff(todos("a1"));
        await alice.close();

        // Alice's file under Bob's name: the stamp inside it names Alice, so it must not be read as Bob's.
        const bytes = (await store.read("lunora-replica-u-subj%3Aalice.sqlite")) as Uint8Array;

        await store.write("lunora-replica-u-subj%3Abob.sqlite", bytes);

        const bob = await storage.open("subj:bob");

        expect(bob.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);

        await bob.close();
    });

    it("drops a file written under another persistence version", async () => {
        expect.assertions(2);

        const { storage } = await fresh();
        const old = await storage.open("subj:a", { version: "1" });

        old.mirror.applyDiff(todos("1"));
        await old.close();

        const same = await storage.open("subj:a", { version: "1" });

        expect(same.mirror.query("SELECT id FROM todos")).toStrictEqual([{ id: "1" }]);

        await same.close();

        const bumped = await storage.open("subj:a", { version: "2" });

        expect(bumped.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);

        await bumped.close();
    });

    it("removes the stale rows from storage as well, not only from the open database", async () => {
        expect.assertions(1);

        const { storage, store } = await fresh();
        const old = await storage.open("subj:a", { version: "1" });

        old.mirror.applyDiff(todos("1"));
        await old.close();

        // Opened under a new version and closed with no change of its own.
        const bumped = await storage.open("subj:a", { version: "2" });

        await bumped.close();

        // The bytes on disk, read without the mirror's own drop-on-open: only the write-back can have emptied them.
        const bytes = (await store.read(`lunora-replica-u-${encodeURIComponent("subj:a")}.sqlite`)) as Uint8Array;
        const onDisk = new (sqlJs().Database)(bytes);

        expect(onDisk.exec("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);

        onDisk.close();
    });

    it("keeps a row without a primary key when the first frame after a reopen carries it", async () => {
        expect.assertions(2);

        const { storage } = await fresh();
        const ref = { __lunoraRef: "stats/summary" };
        const frame = [{ count: 3 }, { id: "a", n: 1 }];
        const first = await storage.open("subj:a");
        const sink = first.frameSink(ref);

        sink.apply(frame);
        sink.dispose();
        await first.close();

        // The persisted file holds the content-derived id of the un-keyed row, so the reopened sink seeds it.
        const second = await storage.open("subj:a");

        second.frameSink(ref).apply(frame);

        expect(second.mirror.query("SELECT id FROM fn_stats_summary")).toHaveLength(2);
        expect(second.mirror.query("SELECT id FROM fn_stats_summary WHERE id = 'a'")).toHaveLength(1);

        await second.close();
    });

    it("does not write from a session that is not the writer, and writes once it becomes one", async () => {
        expect.assertions(3);

        const { storage, store } = await fresh();
        const follower = await storage.open("subj:a", { writer: false });

        follower.mirror.applyDiff(todos("1"));
        await follower.flush();

        await expect(store.read("lunora-replica-u-subj%3Aa.sqlite")).resolves.toBeUndefined();

        follower.setWriter(true);
        await follower.flush();

        const written = await storage.open("subj:a", { writer: false });

        expect(written.mirror.query("SELECT id FROM todos")).toStrictEqual([{ id: "1" }]);

        await written.close();
        await follower.close();

        await expect(store.read("lunora-replica-u-subj%3Aa.sqlite")).resolves.toBeDefined();
    });

    it("opens empty over bytes that are not a database", async () => {
        expect.assertions(1);

        const { storage, store } = await fresh();

        await store.write("lunora-replica-u-subj%3Aa.sqlite", new TextEncoder().encode("not a sqlite file at all, just text".repeat(8)));

        const session = await storage.open("subj:a");

        expect(session.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);

        await session.close();
    });

    it("keeps a row the server dropped while the client was away out of the next session", async () => {
        expect.assertions(2);

        const { storage } = await fresh();
        const ref = { __lunoraRef: "todos:list" };
        const first = await storage.open("subj:a");
        const sink = first.frameSink(ref);

        sink.apply([
            { id: "1", title: "keep" },
            { id: "2", title: "deleted offline" },
        ]);
        await first.close();

        const second = await storage.open("subj:a");

        expect(second.mirror.query("SELECT id FROM fn_todos_list ORDER BY id")).toStrictEqual([{ id: "1" }, { id: "2" }]);

        // The first frame of the new session no longer carries row 2.
        second.frameSink(ref).apply([{ id: "1", title: "keep" }]);

        expect(second.mirror.query("SELECT id FROM fn_todos_list ORDER BY id")).toStrictEqual([{ id: "1" }]);

        await second.close();
    });
});

describe("snapshot storage writes", () => {
    it("coalesces a burst of changes into one write and lands the final state", async () => {
        expect.assertions(2);

        const inner = memoryByteStore();
        const write = vi.spyOn(inner, "write");
        const storage = createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: inner });
        const session = await storage.open("subj:a");

        // The open itself writes the fresh file once.
        await session.flush();
        write.mockClear();

        for (let index = 0; index < 20; index += 1) {
            session.mirror.applyDiff(todos(String(index)));
        }

        await session.flush();

        expect(write).toHaveBeenCalledTimes(1);

        const reopened = await storage.open("subj:a", { writer: false });

        expect(reopened.mirror.query("SELECT id FROM todos")).toHaveLength(20);

        await reopened.close();
        await session.close();
    });

    it("reports a failed write from flush and retries on the next change", async () => {
        expect.assertions(3);

        const inner = memoryByteStore();
        const write = vi.spyOn(inner, "write");
        const storage = createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: inner });
        const session = await storage.open("subj:a");

        await session.flush();

        write.mockRejectedValueOnce(new Error("disk full"));
        session.mirror.applyDiff(todos("1"));

        await expect(session.flush()).rejects.toThrow("disk full");

        session.mirror.applyDiff(todos("2"));
        await session.flush();

        const reopened = await storage.open("subj:a", { writer: false });

        expect(reopened.mirror.query("SELECT id FROM todos ORDER BY id")).toStrictEqual([{ id: "1" }, { id: "2" }]);
        expect(write).toHaveBeenCalledTimes(3);

        await reopened.close();
        await session.close();
    });

    it("does not report an earlier failed write once a retry has landed", async () => {
        expect.assertions(2);

        const inner = memoryByteStore();
        const write = vi.spyOn(inner, "write");
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: inner }).open("subj:a");

        await session.flush();

        write.mockRejectedValueOnce(new Error("transient"));
        session.mirror.applyDiff(todos("1"));

        // One turn lets the scheduled write start; awaiting its (rejected) result runs after the writer's own handler.
        await Promise.resolve();
        await (write.mock.results.at(-1)?.value as Promise<void>).catch(() => undefined);

        // No change follows, so only `flush` retries, and the retry lands.
        await expect(session.flush()).resolves.toBeUndefined();
        await expect(inner.read("lunora-replica-u-subj%3Aa.sqlite")).resolves.toBeInstanceOf(Uint8Array);
    });

    it("lists no leftover temporary files after a file-store write", async () => {
        expect.assertions(2);

        const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

        temporaryDirectories.push(directory);

        const storage = createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: fileByteStore(directory) });
        const session = await storage.open("subj:a");

        session.mirror.applyDiff(todos("1"));
        await session.close();

        // Staging files have a directory of their own, which stays once a write has used it.
        const names = await readdir(directory);

        expect(names.filter((name) => name !== ".lunora-staging")).toStrictEqual(["lunora-replica-u-subj%3Aa.sqlite"]);
        await expect(readdir(join(directory, ".lunora-staging", "lunora-replica-u-subj%3Aa.sqlite"))).resolves.toStrictEqual([]);
    });
});

describe("snapshot storage edges", () => {
    it("lets a write in flight land before destroy removes the file", async () => {
        expect.assertions(2);

        const inner = memoryByteStore();
        let release: (() => void) | undefined;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        const slow: ByteStore = {
            ...inner,
            write: async (name, bytes) => {
                await gate;
                await inner.write(name, bytes);
            },
        };
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: slow }).open("subj:a");

        // The open scheduled a write of the fresh file; it is parked on the gate.
        await Promise.resolve();

        const destroyed = session.destroy();

        release?.();
        await destroyed;

        await expect(inner.read("lunora-replica-u-subj%3Aa.sqlite")).resolves.toBeUndefined();
        expect(session.mirror).toBeDefined();
    });

    it("removes the file even when the write in flight fails, and reports the erase unfinished", async () => {
        expect.assertions(2);

        const inner = memoryByteStore();
        let fail: (() => void) | undefined;
        const gate = new Promise<void>((_resolve, reject) => {
            fail = () => {
                reject(new Error("disk full"));
            };
        });
        const failing: ByteStore = {
            ...inner,
            write: async () => gate,
        };
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: failing }).open("subj:a");

        await inner.write("lunora-replica-u-subj%3Aa.sqlite", new Uint8Array([1]));
        await Promise.resolve();

        const destroyed = session.destroy();

        fail?.();

        // The store cannot take the epoch either, so the erase is owed again: it never claims a finish it cannot guard.
        await expect(destroyed).rejects.toThrow("disk full");
        await expect(inner.read("lunora-replica-u-subj%3Aa.sqlite")).resolves.toBeUndefined();
    });

    it("discards a valid SQLite file that carries no mirror stamp", async () => {
        expect.assertions(1);

        const store = memoryByteStore();
        const foreign = new (sqlJs().Database)();

        foreign.run("CREATE TABLE secrets (id TEXT PRIMARY KEY)");
        foreign.run("INSERT INTO secrets VALUES ('x')");
        await store.write("lunora-replica-anon.sqlite", foreign.export());

        const session = await createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store }).open(null);

        expect(session.mirror.query("SELECT name FROM sqlite_master WHERE name = 'secrets'")).toStrictEqual([]);

        await session.close();
    });
});

describe("snapshot storage restore failures", () => {
    it("closes the database it opened from bytes that turned out not to be one", async () => {
        expect.assertions(2);

        const store = memoryByteStore();
        const closed = vi.fn<() => void>();
        const engine: SnapshotEngine = {
            open: async (bytes) => {
                const database = await createSqlJsEngine(sqlJs()).open(bytes);

                if (bytes === undefined) {
                    return database;
                }

                return {
                    ...database,
                    adapter: {
                        ...database.adapter,
                        close: () => {
                            closed();
                            database.adapter.close();
                        },
                        query: () => {
                            throw new Error("file is not a database");
                        },
                    },
                };
            },
        };

        await store.write("lunora-replica-anon.sqlite", new Uint8Array([1, 2, 3]));

        const session = await createSnapshotStorage({ engine, store }).open(null);

        // The unreadable file costs a refetch, and its handle is released rather than abandoned.
        expect(closed).toHaveBeenCalledTimes(1);
        expect(session.mirror.query("SELECT 1 AS one")).toStrictEqual([{ one: 1 }]);

        await session.close();
    });

    it("closes the WASM database when restoring it from bytes fails", async () => {
        expect.assertions(2);

        const close = vi.fn<(pointer: number) => void>();

        class StubDatabase {
            public readonly statements: string[] = [];
            public pointer = 1;

            public checkRc(code: number): void {
                if (code !== 0) {
                    throw new Error(`rc ${code.toString()} on database ${this.pointer.toString()}`);
                }
            }

            public close(): void {
                close(this.pointer);
            }

            public exec(sql: string): undefined {
                this.statements.push(sql);

                return undefined;
            }
        }

        const engine = createSqliteWasmEngine({
            capi: {
                SQLITE_DESERIALIZE_FREEONCLOSE: 1,
                SQLITE_DESERIALIZE_RESIZEABLE: 2,
                sqlite3_deserialize: () => 7,
                sqlite3_js_db_export: () => new Uint8Array(),
            },
            oo1: {
                DB: StubDatabase,
            },
            wasm: { allocFromTypedArray: () => 1 },
        });

        await expect(Promise.resolve().then(() => engine.open(new Uint8Array([1])))).rejects.toThrow("rc 7 on database 1");
        expect(close).toHaveBeenCalledExactlyOnceWith(1);
    });
});

describe("snapshot storage flush", () => {
    it("reports a failed write to every caller that waited on it, and a retry supersedes it", async () => {
        expect.assertions(4);

        const inner = memoryByteStore();
        const write = vi.spyOn(inner, "write");
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: inner }).open("subj:a");

        await session.flush();

        write.mockRejectedValueOnce(new Error("disk full"));
        session.mirror.applyDiff(todos("1"));

        const first = session.flush();
        const second = session.flush();

        await expect(first).rejects.toThrow("disk full");
        await expect(second).rejects.toThrow("disk full");

        // A later flush retries, and what landed is what the caller asked for.
        await expect(session.flush()).resolves.toBeUndefined();

        const reopened = await createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: inner }).open("subj:a", { writer: false });

        expect(reopened.mirror.query("SELECT id FROM todos")).toStrictEqual([{ id: "1" }]);

        await reopened.close();
        await session.close();
    });

    it("does not report a failed write once the session stopped being the writer", async () => {
        expect.assertions(1);

        const inner = memoryByteStore();
        const write = vi.spyOn(inner, "write");
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: inner }).open("subj:a");

        await session.flush();

        write.mockRejectedValueOnce(new Error("disk full"));
        session.mirror.applyDiff(todos("1"));

        // One turn lets the scheduled write start; awaiting its (rejected) result runs after the writer's own handler.
        await Promise.resolve();
        await (write.mock.results.at(-1)?.value as Promise<void>).catch(() => undefined);

        // The lead moved to another tab, which persists its own copy of the rows: this session owes no write.
        session.setWriter(false);

        await expect(session.flush()).resolves.toBeUndefined();
    });

    it("discards a write that fails after the session was demoted while it was in flight", async () => {
        expect.assertions(3);

        const inner = memoryByteStore();
        const write = vi.spyOn(inner, "write");
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: inner }).open("subj:a");

        await session.flush();

        const writesBefore = write.mock.calls.length;
        const disk = Promise.withResolvers<undefined>();

        write.mockImplementationOnce(async () => disk.promise);
        session.mirror.applyDiff(todos("1"));

        // One turn lets the scheduled write start; it is still pending when the lead moves to another tab.
        await Promise.resolve();

        expect(write).toHaveBeenCalledTimes(writesBefore + 1);

        session.setWriter(false);
        disk.reject(new Error("disk full"));

        // The failure belongs to a write this session no longer owes, and no later flush replays it.
        await expect(session.flush()).resolves.toBeUndefined();
        await expect(session.flush()).resolves.toBeUndefined();
    });

    it("resolves for a session that is not the writer, which issues no write", async () => {
        expect.assertions(2);

        const inner = memoryByteStore();
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(sqlJs()), store: inner }).open("subj:a", { writer: false });

        session.mirror.applyDiff(todos("1"));

        await expect(session.flush()).resolves.toBeUndefined();
        await expect(inner.read("lunora-replica-u-subj%3Aa.sqlite")).resolves.toBeUndefined();

        await session.close();
    });
});
