import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import Database from "better-sqlite3";
import { IDBFactory } from "fake-indexeddb";
import initSqlJs from "sql.js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createBetterSqlite3Engine } from "../src/adapters/better-sqlite3";
import { createSqliteWasmEngine } from "../src/adapters/sqlite-wasm";
import { createSqlJsEngine } from "../src/adapters/sqljs";
import { LocalMirror } from "../src/local-mirror";
import { indexedDbByteStore, memoryByteStore, opfsByteStore } from "../src/storage/byte-stores";
import { fileByteStore } from "../src/storage/node";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import type { ByteStore, ReplicaStorage, SnapshotEngine } from "../src/storage/types";
import { createMirrorFrameSink, subscribeToMirror } from "../src/subscribe-mirror";
import { createTableDiff } from "../src/table-diff";
import { fakeLocks, fakeOpfsDirectory } from "./_helpers/fake-opfs";

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let wasmEngine: SnapshotEngine;

/**
 * The real `@sqlite.org/sqlite-wasm` module. It assumes a browser global, so Node gets the two properties it reads off
 * `self`, and the binary is handed over instead of being fetched. Everything after init is the real engine.
 */
const loadSqliteWasm = async (): Promise<SnapshotEngine> => {
    const directory = join(createRequire(import.meta.url).resolve("@sqlite.org/sqlite-wasm/package.json"), "..", "sqlite-wasm", "jswasm");

    Object.assign(globalThis, { self: globalThis });
    Object.assign(globalThis, { location: { href: "http://localhost/", pathname: "/", search: "" } });

    const module_ = (await import(join(directory, "sqlite3.mjs"))) as { default: (config: object) => Promise<never> };
    const sqlite3 = await module_.default({ print: () => undefined, printErr: () => undefined, wasmBinary: readFileSync(join(directory, "sqlite3.wasm")) });

    return createSqliteWasmEngine(sqlite3);
};

// eslint-disable-next-line vitest/require-top-level-describe -- the sql.js WASM engine is shared by every `describe.each` block below, so its init has to be file-scoped
beforeAll(async () => {
    SQL = await initSqlJs();
    wasmEngine = await loadSqliteWasm();
});

const temporaryDirectories: string[] = [];

// eslint-disable-next-line vitest/require-top-level-describe -- the temporary directories are shared by every block below, so the cleanup is file-scoped
afterEach(async () => {
    await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })));
});

const engines: [name: string, make: () => SnapshotEngine][] = [
    ["sql.js", () => createSqlJsEngine(SQL)],
    ["better-sqlite3", () => createBetterSqlite3Engine(Database)],
    ["sqlite-wasm", () => wasmEngine],
];

const stores: [name: string, make: () => Promise<ByteStore>][] = [
    ["memory", async () => memoryByteStore()],
    [
        "file",
        async () => {
            const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

            temporaryDirectories.push(directory);

            return fileByteStore(directory);
        },
    ],
    ["indexedDB", async () => indexedDbByteStore({ factory: new IDBFactory() })],
    [
        "opfs",
        async () => {
            const directory = fakeOpfsDirectory();

            return opfsByteStore({ directory: async () => directory, locks: fakeLocks() });
        },
    ],
];

const combos = engines.flatMap(([engineName, makeEngine]) =>
    stores.map(([storeName, makeStore]) => [`${engineName} + ${storeName}`, makeEngine, makeStore] as const),
);

const todos = (...ids: string[]) =>
    createTableDiff(
        "todos",
        ids.map((id) => ({ data: { id, title: `todo ${id}` }, type: "insert" as const })),
    );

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
        const onDisk = new SQL.Database(bytes);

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
        const storage = createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: inner });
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
        const storage = createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: inner });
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
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: inner }).open("subj:a");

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
        expect.assertions(1);

        const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

        temporaryDirectories.push(directory);

        const storage = createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: fileByteStore(directory) });
        const session = await storage.open("subj:a");

        session.mirror.applyDiff(todos("1"));
        await session.close();

        await expect(readdir(directory)).resolves.toStrictEqual(["lunora-replica-u-subj%3Aa.sqlite"]);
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
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: slow }).open("subj:a");

        // The open scheduled a write of the fresh file; it is parked on the gate.
        await Promise.resolve();

        const destroyed = session.destroy();

        release?.();
        await destroyed;

        await expect(inner.read("lunora-replica-u-subj%3Aa.sqlite")).resolves.toBeUndefined();
        expect(session.mirror).toBeDefined();
    });

    it("removes the file even when the write in flight fails", async () => {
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
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: failing }).open("subj:a");

        await inner.write("lunora-replica-u-subj%3Aa.sqlite", new Uint8Array([1]));
        await Promise.resolve();

        const destroyed = session.destroy();

        fail?.();

        await expect(destroyed).resolves.toBeUndefined();
        await expect(inner.read("lunora-replica-u-subj%3Aa.sqlite")).resolves.toBeUndefined();
    });

    it("discards a valid SQLite file that carries no mirror stamp", async () => {
        expect.assertions(1);

        const store = memoryByteStore();
        const foreign = new SQL.Database();

        foreign.run("CREATE TABLE secrets (id TEXT PRIMARY KEY)");
        foreign.run("INSERT INTO secrets VALUES ('x')");
        await store.write("lunora-replica-anon.sqlite", foreign.export());

        const session = await createSnapshotStorage({ engine: createSqlJsEngine(SQL), store }).open(null);

        expect(session.mirror.query("SELECT name FROM sqlite_master WHERE name = 'secrets'")).toStrictEqual([]);

        await session.close();
    });
});

// The request succeeds, then the commit fails (as a quota error does): only the transaction's outcome says whether it landed.
const failCommit = (transaction: IDBTransaction): void => {
    const objects = transaction.objectStore("snapshots");

    Object.assign(transaction, {
        objectStore: () => ({
            put: (...arguments_: Parameters<IDBObjectStore["put"]>) => {
                const request = objects.put(...arguments_);

                request.addEventListener("success", () => {
                    transaction.abort();
                });

                return request;
            },
        }),
    });
};

const failCommits = (database: IDBDatabase): void => {
    const original = database.transaction.bind(database);

    Object.assign(database, {
        transaction: (...arguments_: Parameters<IDBDatabase["transaction"]>) => {
            const transaction = original(...arguments_);

            failCommit(transaction);

            return transaction;
        },
    });
};

describe("byte stores", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("opfsByteStore reports an environment without the origin-private file system", async () => {
        expect.assertions(1);

        vi.stubGlobal("navigator", {});

        await expect(opfsByteStore().read("x")).rejects.toThrow("origin-private file system is not available");
    });

    it("opfsByteStore uses navigator.storage.getDirectory by default", async () => {
        expect.assertions(1);

        const directory = fakeOpfsDirectory();

        vi.stubGlobal("navigator", { storage: { getDirectory: async () => directory } });

        const store = opfsByteStore();

        await store.write("x", new Uint8Array([1, 2, 3]));

        expect([...((await store.read("x")) ?? [])]).toStrictEqual([1, 2, 3]);
    });

    it("opfsByteStore rethrows a failure that is not a missing file", async () => {
        expect.assertions(2);

        const store = opfsByteStore({
            directory: async () => {
                throw new Error("quota");
            },
        });

        await expect(store.read("x")).rejects.toThrow("quota");
        await expect(store.remove("x")).rejects.toThrow("quota");
    });

    it("opfsByteStore.remove of a missing file is not an error", async () => {
        expect.assertions(1);

        const store = opfsByteStore({ directory: async () => fakeOpfsDirectory() });

        await expect(store.remove("never-written")).resolves.toBeUndefined();
    });

    it("indexedDbByteStore retries an open that failed", async () => {
        expect.assertions(2);

        const real = new IDBFactory();
        let failures = 1;
        const factory = {
            open: (name: string, version?: number) => {
                if (failures > 0) {
                    failures -= 1;

                    const request = new EventTarget() as unknown as IDBOpenDBRequest;

                    Object.assign(request, { error: new Error("blocked") });
                    queueMicrotask(() => {
                        request.dispatchEvent(new Event("error"));
                    });

                    return request;
                }

                return real.open(name, version);
            },
        } as unknown as IDBFactory;
        const store = indexedDbByteStore({ factory });

        await expect(store.read("x")).rejects.toThrow("blocked");

        await store.write("x", new Uint8Array([9]));

        expect([...((await store.read("x")) ?? [])]).toStrictEqual([9]);
    });

    it("indexedDbByteStore rejects a write whose transaction aborts", async () => {
        expect.assertions(1);

        const real = new IDBFactory();
        const factory = {
            open: (name: string, version?: number) => {
                const request = real.open(name, version);

                request.addEventListener("success", () => {
                    failCommits(request.result);
                });

                return request;
            },
        } as unknown as IDBFactory;

        await expect(indexedDbByteStore({ factory }).write("x", new Uint8Array([1]))).rejects.toBeInstanceOf(Error);
    });

    it("opfsByteStore aborts the swap file and surfaces the write failure even when the abort fails", async () => {
        expect.assertions(2);

        const abort = vi.fn<() => Promise<void>>(async () => {
            throw new Error("abort failed");
        });
        const store = opfsByteStore({
            directory: async () => ({
                getFileHandle: async () => ({
                    createWritable: async () => ({
                        abort,
                        close: async () => undefined,
                        write: async () => {
                            throw new Error("disk full");
                        },
                    }),
                    getFile: async () => ({ arrayBuffer: async () => new ArrayBuffer(0) }),
                }),
                removeEntry: async () => undefined,
            }),
        });

        await expect(store.write("x", new Uint8Array([1]))).rejects.toThrow("disk full");
        expect(abort).toHaveBeenCalledTimes(1);
    });

    it("indexedDbByteStore releases its connection for another tab's upgrade and reopens on the next call", async () => {
        expect.assertions(2);

        const real = new IDBFactory();
        // No version: after the upgrade below the database is at version 2, and a reopen at 1 would be refused.
        const open = vi.fn<(name: string) => IDBOpenDBRequest>((name) => real.open(name));
        const store = indexedDbByteStore({ factory: { open } as unknown as IDBFactory });

        await store.write("x", new Uint8Array([7]));

        // The upgrade stays blocked until every open connection closes, so it only completes if the store let go.
        await new Promise<void>((resolve, reject) => {
            const upgrade = real.open("lunora-replica", 2);

            upgrade.addEventListener("success", () => {
                upgrade.result.close();
                resolve();
            });
            upgrade.addEventListener("error", () => {
                reject(upgrade.error ?? new Error("upgrade failed"));
            });
        });

        expect([...((await store.read("x")) ?? [])]).toStrictEqual([7]);
        expect(open).toHaveBeenCalledTimes(2);
    });

    it("indexedDbByteStore.remove of a missing record is not an error", async () => {
        expect.assertions(1);

        await expect(indexedDbByteStore({ factory: new IDBFactory() }).remove("never-written")).resolves.toBeUndefined();
    });

    it("fileByteStore rethrows a failure that is not a missing file", async () => {
        expect.assertions(1);

        const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

        temporaryDirectories.push(directory);

        // A directory where the file should be: readFile fails with EISDIR, not ENOENT.
        await mkdir(join(directory, "x"));

        await expect(fileByteStore(directory).read("x")).rejects.toThrow("EISDIR");
    });
});

describe("file byte store erasure", () => {
    it("removes a staging file a crash left behind together with the snapshot", async () => {
        expect.assertions(1);

        const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

        temporaryDirectories.push(directory);

        const store = fileByteStore(directory);

        await store.write("x", new Uint8Array([1]));
        // A process killed between writing the staging file and renaming it leaves this behind, with rows in it.
        await writeFile(join(directory, "x.tmp"), new Uint8Array([2]));
        await store.remove("x");

        await expect(readdir(directory)).resolves.toStrictEqual([]);
    });

    it("does not leave its staging file behind when the rename fails", async () => {
        expect.assertions(2);

        const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

        temporaryDirectories.push(directory);

        // A non-empty directory where the snapshot should go: the rename cannot replace it.
        await mkdir(join(directory, "x"));
        await writeFile(join(directory, "x", "keep"), new Uint8Array([1]));

        await expect(fileByteStore(directory).write("x", new Uint8Array([2]))).rejects.toBeInstanceOf(Error);
        await expect(readdir(directory)).resolves.toStrictEqual(["x"]);
    });

    it("reports a removal that failed instead of treating the snapshot as erased", async () => {
        expect.assertions(1);

        const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

        temporaryDirectories.push(directory);
        await mkdir(join(directory, "x"));

        await expect(fileByteStore(directory).remove("x")).rejects.toBeInstanceOf(Error);
    });
});

describe("snapshot storage restore failures", () => {
    it("closes the database it opened from bytes that turned out not to be one", async () => {
        expect.assertions(2);

        const store = memoryByteStore();
        const closed = vi.fn<() => void>();
        const engine: SnapshotEngine = {
            open: async (bytes) => {
                const database = await createSqlJsEngine(SQL).open(bytes);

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
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: inner }).open("subj:a");

        await session.flush();

        write.mockRejectedValueOnce(new Error("disk full"));
        session.mirror.applyDiff(todos("1"));

        const first = session.flush();
        const second = session.flush();

        await expect(first).rejects.toThrow("disk full");
        await expect(second).rejects.toThrow("disk full");

        // A later flush retries, and what landed is what the caller asked for.
        await expect(session.flush()).resolves.toBeUndefined();

        const reopened = await createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: inner }).open("subj:a", { writer: false });

        expect(reopened.mirror.query("SELECT id FROM todos")).toStrictEqual([{ id: "1" }]);

        await reopened.close();
        await session.close();
    });

    it("does not report a failed write once the session stopped being the writer", async () => {
        expect.assertions(1);

        const inner = memoryByteStore();
        const write = vi.spyOn(inner, "write");
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: inner }).open("subj:a");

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
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: inner }).open("subj:a");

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
        const session = await createSnapshotStorage({ engine: createSqlJsEngine(SQL), store: inner }).open("subj:a", { writer: false });

        session.mirror.applyDiff(todos("1"));

        await expect(session.flush()).resolves.toBeUndefined();
        await expect(inner.read("lunora-replica-u-subj%3Aa.sqlite")).resolves.toBeUndefined();

        await session.close();
    });
});

describe.each(engines)("mirror frame sink withdrawing a value (%s)", (_name, makeEngine) => {
    const reference = { __lunoraRef: "todos/list" };
    const withRow = async (): Promise<{ ids: () => string[]; mirror: LocalMirror; sink: ReturnType<typeof createMirrorFrameSink> }> => {
        const database = await makeEngine().open();
        const mirror = new LocalMirror({ db: database.adapter });
        const sink = createMirrorFrameSink(mirror, reference);

        sink.apply([{ id: "x" }]);

        return { ids: () => mirror.query<{ id: unknown }>("SELECT id FROM fn_todos_list ORDER BY id").map((row) => String(row.id)), mirror, sink };
    };

    it("keeps its memory of the rows when deleting them failed, so a later empty frame still removes them", async () => {
        expect.assertions(3);

        const { ids, mirror, sink } = await withRow();
        const applyDiff = vi.spyOn(mirror, "applyDiff").mockImplementationOnce(() => {
            throw new Error("storage unavailable");
        });

        expect(() => {
            sink.clear();
        }).toThrow("storage unavailable");
        expect(ids()).toStrictEqual(["x"]);

        applyDiff.mockRestore();
        // The recovery frame: the server's value is now empty, and the row the withdrawal could not delete goes.
        sink.apply([]);

        expect(ids()).toStrictEqual([]);
    });

    it("does not restore its memory over a clear that landed while the withdrawal was deleting", async () => {
        expect.assertions(2);

        const { ids, mirror, sink } = await withRow();

        vi.spyOn(mirror, "applyDiff").mockImplementationOnce(() => {
            // Another listener swept the table meanwhile, then the delete itself failed.
            mirror.clearData();

            throw new Error("storage unavailable");
        });

        expect(() => {
            sink.clear();
        }).toThrow("storage unavailable");

        // The sweep emptied the table: the next frame has to insert its rows again, which needs the memory to stay empty.
        sink.apply([{ id: "x" }]);

        expect(ids()).toStrictEqual(["x"]);
    });
});

describe.each(engines)("mirror frame sink after a reopen (%s)", (_name, makeEngine) => {
    // The first id decides the primary-key column's affinity, so SQLite may store the second one under another spelling
    // than the frame uses: the persisted key reads back as it was stored, while the frame still says what the server sent.
    it.each([
        ["an integer then a zero-padded string", [{ id: 2 }, { id: "01" }], [1, 2]],
        ["a bigint then a zero-padded string", [{ id: 2n }, { id: "01" }], [1, 2]],
        ["two strings", [{ id: "2" }, { id: "01" }], ["01", "2"]],
    ] as const)("keeps every row of a frame whose keys are %s", async (_label, frame, expected) => {
        expect.assertions(2);

        const database = await makeEngine().open();
        const mirror = new LocalMirror({ db: database.adapter });
        const reference = { __lunoraRef: "todos/list" };
        const ids = (): unknown[] =>
            mirror.query<{ id: unknown }>("SELECT id FROM fn_todos_list ORDER BY id").map((row) => (typeof row.id === "bigint" ? Number(row.id) : row.id));
        const first = createMirrorFrameSink(mirror, reference);

        first.apply([...frame]);
        first.dispose();

        // A reopened file: a new sink seeds its memory from the rows that are already there.
        const reopened = createMirrorFrameSink(mirror, reference);

        reopened.apply([...frame]);

        expect(ids()).toStrictEqual(expected);

        // Repeating the frame changes nothing: no row was lost to an alias.
        reopened.apply([...frame]);

        expect(ids()).toStrictEqual(expected);
    });

    // A build that renamed a table's primary key without bumping `version` leaves a file whose table has no such column.
    it("drops a persisted table that lacks the primary-key column instead of failing to build the sink", async () => {
        expect.assertions(4);

        const database = await makeEngine().open();
        const reference = { __lunoraRef: "todos/list" };
        const before = new LocalMirror({ db: database.adapter });
        const old = createMirrorFrameSink(before, reference);

        old.apply([{ id: "1", title: "old" }]);
        before.setOwner("fn_todos_list", "k");
        old.dispose();

        // The same file, reopened by a build whose primary key for the table is `uuid`.
        const mirror = new LocalMirror({ db: database.adapter, tables: { fn_todos_list: { primaryKey: "uuid" } } });
        const sink = createMirrorFrameSink(mirror, reference);

        // The rows of the old shape are gone with their claim, so nothing reads them as the new query's.
        expect(mirror.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);
        expect(mirror.ownerOf("fn_todos_list")).toBeUndefined();

        sink.apply([{ title: "new", uuid: "u1" }]);

        expect(mirror.query("SELECT uuid, title FROM fn_todos_list")).toStrictEqual([{ title: "new", uuid: "u1" }]);

        // The next frame is diffed against what was written, not against the old keys.
        sink.apply([{ title: "new", uuid: "u2" }]);

        expect(mirror.query("SELECT uuid FROM fn_todos_list")).toStrictEqual([{ uuid: "u2" }]);
    });

    it("drops a persisted table whose keys cannot be read instead of failing to build the sink", async () => {
        expect.assertions(2);

        const database = await makeEngine().open();
        const reference = { __lunoraRef: "todos/list" };
        const before = new LocalMirror({ db: database.adapter });
        const old = createMirrorFrameSink(before, reference);

        old.apply([{ id: "1" }]);
        old.dispose();

        const query = vi.spyOn(before, "query");

        query.mockImplementation((sql, params) => {
            if (sql.includes("AS pk")) {
                throw new Error("database disk image is malformed");
            }

            return Reflect.apply(Object.getPrototypeOf(before).query, before, [sql, params]);
        });

        const sink = createMirrorFrameSink(before, reference);

        query.mockRestore();
        sink.apply([{ id: "2" }]);

        expect(before.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "2" }]);
        expect(before.ownerOf("fn_todos_list")).toBeUndefined();
    });

    // The table is named from the function alone, so a second argument set shares it. Seeding the newcomer with every
    // key already in the table would delete the first set's rows on its first frame.
    it("does not seed a sink from rows a live sink of the same table wrote", async () => {
        expect.assertions(3);

        const database = await makeEngine().open();
        const mirror = new LocalMirror({ db: database.adapter });
        const reference = { __lunoraRef: "todos/list" };
        const ids = (): unknown[] => mirror.query<{ id: unknown }>("SELECT id FROM fn_todos_list ORDER BY id").map((row) => Number(row.id));
        const first = createMirrorFrameSink(mirror, reference);

        first.apply([{ id: 1 }, { id: 2 }]);

        const second = createMirrorFrameSink(mirror, reference);

        second.apply([{ id: 3 }]);
        first.apply([{ id: 1 }, { id: 2 }]);

        expect(ids()).toStrictEqual([1, 2, 3]);

        // Once every sink of the table is gone, a new one is a reopen again and seeds from the file.
        first.dispose();
        second.dispose();

        const reopened = createMirrorFrameSink(mirror, reference);

        reopened.apply([{ id: 3 }]);

        expect(ids()).toStrictEqual([3]);

        // A disposed sink is not counted twice.
        reopened.dispose();
        reopened.dispose();

        const again = createMirrorFrameSink(mirror, reference);

        again.apply([]);

        expect(ids()).toStrictEqual([]);
    });

    /** A mirror whose table holds rows `1` and `old` from an earlier session, with no sink live. */
    const reopenedMirror = async (): Promise<{ ids: () => string[]; mirror: LocalMirror }> => {
        const database = await makeEngine().open();
        const mirror = new LocalMirror({ db: database.adapter });
        const earlier = createMirrorFrameSink(mirror, { __lunoraRef: "todos/list" });

        earlier.apply([{ id: "1" }, { id: "old" }]);
        earlier.dispose();

        return { ids: () => mirror.query<{ id: unknown }>("SELECT id FROM fn_todos_list ORDER BY id").map((row) => String(row.id)), mirror };
    };

    it("lets the sink that is still live reconcile the persisted rows when the one that seeded stops before a frame", async () => {
        expect.assertions(1);

        const { ids, mirror } = await reopenedMirror();
        const reference = { __lunoraRef: "todos/list" };
        const stopped = createMirrorFrameSink(mirror, reference);
        const remaining = createMirrorFrameSink(mirror, reference);

        stopped.dispose();
        remaining.apply([{ id: "1" }]);

        // The server dropped `old` while the client was away: the first frame of the surviving sink removes it.
        expect(ids()).toStrictEqual(["1"]);
    });

    it("releases a sink whose subscription could not be created, so a retry still reconciles the persisted rows", async () => {
        expect.assertions(2);

        const { ids, mirror } = await reopenedMirror();
        const reference = { __lunoraRef: "todos/list" };
        const refusing = {
            subscribe: (): (() => void) => {
                throw new Error("unsupported argument");
            },
        };

        expect(() => subscribeToMirror(refusing, mirror, reference, {})).toThrow("unsupported argument");

        createMirrorFrameSink(mirror, reference).apply([{ id: "1" }]);

        expect(ids()).toStrictEqual(["1"]);
    });

    it("registers no sink when reading the persisted keys fails, so a retry still reconciles them", async () => {
        expect.assertions(2);

        const { ids, mirror } = await reopenedMirror();
        const reference = { __lunoraRef: "todos/list" };
        const query = vi.spyOn(mirror, "query").mockImplementationOnce(() => {
            throw new Error("storage unavailable");
        });

        expect(() => createMirrorFrameSink(mirror, reference)).toThrow("storage unavailable");

        query.mockRestore();
        createMirrorFrameSink(mirror, reference).apply([{ id: "1" }]);

        expect(ids()).toStrictEqual(["1"]);
    });
});

describe.each(engines)("a local read cannot change the replica (%s)", (_name, makeEngine) => {
    const open = async () => {
        const replica = createSnapshotStorage({ engine: makeEngine(), store: memoryByteStore() }).connect({
            fingerprint: () => "subj:a",
            isWriter: () => true,
            unresolved: () => false,
        });

        replica.register("k", { __lunoraRef: "todos:list" });
        await replica.whenReady();
        replica.confirmed("k", [{ id: "1" }, { id: "2" }]);

        return replica;
    };

    type Replica = Awaited<ReturnType<typeof open>>;

    const ids = (replica: Replica): string[] => replica.query<{ id: unknown }>("SELECT id FROM fn_todos_list ORDER BY id").map((row) => String(row.id));

    it.each([
        ["a second statement", "SELECT 1; DELETE FROM fn_todos_list", /more than one/],
        ["a statement behind a comment that hides a semicolon", "SELECT 1 -- ;\n; DELETE FROM fn_todos_list", /more than one/],
        ["a delete", "DELETE FROM fn_todos_list", /SELECT, WITH or VALUES/],
        ["a delete behind a common table expression", "WITH gone AS (SELECT 1) DELETE FROM fn_todos_list", /readonly|does not return data/],
        ["an insert that returns rows", "INSERT INTO fn_todos_list (id) VALUES ('9') RETURNING id", /SELECT, WITH or VALUES/],
        ["an update", "UPDATE fn_todos_list SET id = id || 'x' WHERE id = '1'", /SELECT, WITH or VALUES/],
        ["a write behind a leading comment", "/* read */ DELETE FROM fn_todos_list", /SELECT, WITH or VALUES/],
        ["a drop", "DROP TABLE fn_todos_list", /SELECT, WITH or VALUES/],
        ["a pragma", "PRAGMA writable_schema = 1", /SELECT, WITH or VALUES/],
        ["an attach", "ATTACH DATABASE ':memory:' AS other", /SELECT, WITH or VALUES/],
        ["an empty statement", "  -- nothing\n ", /needs a statement/],
    ])("refuses %s and leaves the rows alone", async (_label, sql, message) => {
        expect.assertions(2);

        const replica = await open();

        expect(() => replica.query(sql)).toThrow(message);
        expect(ids(replica)).toStrictEqual(["1", "2"]);

        await replica.close();
    });

    it.each([
        ["a select", "SELECT id FROM fn_todos_list ORDER BY id"],
        ["a trailing semicolon", "SELECT id FROM fn_todos_list ORDER BY id;"],
        ["a common table expression", "WITH t AS (SELECT id FROM fn_todos_list) SELECT id FROM t ORDER BY id"],
        ["a semicolon inside a string", "SELECT id FROM fn_todos_list WHERE ';' = ';' ORDER BY id"],
        ["a write keyword inside a quoted name", `SELECT id AS "delete; drop" FROM fn_todos_list ORDER BY id`],
        ["a leading comment", "-- all\nSELECT id FROM fn_todos_list ORDER BY id"],
        ["a values list", "VALUES (1), (2)"],
    ])("still answers %s", async (_label, sql) => {
        expect.assertions(1);

        const replica = await open();

        expect(replica.query(sql)).toHaveLength(2);

        await replica.close();
    });

    it("keeps mirroring after a refused read, a failed read and a successful one", async () => {
        expect.assertions(3);

        const replica = await open();

        expect(() => replica.query("WITH gone AS (SELECT 1) DELETE FROM fn_todos_list")).toThrow(/readonly|does not return data/);
        expect(() => replica.query("SELECT * FROM no_such_table")).toThrow(/no_such_table/);

        replica.query("SELECT 1");
        // A read that left the database read-only would make this frame fail silently, as a frame the mirror cannot take is dropped.
        replica.confirmed("k", [{ id: "1" }, { id: "2" }, { id: "3" }]);

        expect(ids(replica)).toStrictEqual(["1", "2", "3"]);

        await replica.close();
    });
});
