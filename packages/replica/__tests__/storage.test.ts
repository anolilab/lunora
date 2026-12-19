import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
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
import { indexedDbByteStore, memoryByteStore, opfsByteStore } from "../src/storage/byte-stores";
import { fileByteStore } from "../src/storage/node";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import type { ByteStore, ReplicaStorage, SnapshotEngine } from "../src/storage/types";
import { createTableDiff } from "../src/table-diff";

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

/** An in-memory stand-in for the File System Access directory handle, so the real OPFS store code runs in Node. */
const fakeOpfsDirectory = () => {
    const files = new Map<string, Uint8Array>();
    const notFound = () => Object.assign(new Error("not found"), { name: "NotFoundError" });

    return {
        files,
        getFileHandle: async (name: string, options?: { create?: boolean }) => {
            if (!files.has(name) && options?.create !== true) {
                throw notFound();
            }

            return {
                createWritable: async () => {
                    let pending: Uint8Array | undefined;

                    return {
                        // Committed on close, like the real swap file.
                        close: async () => {
                            files.set(name, pending ?? new Uint8Array());
                        },
                        write: async (data: Uint8Array) => {
                            pending = new Uint8Array(data);
                        },
                    };
                },
                getFile: async () => {
                    const bytes = files.get(name) as Uint8Array;

                    return { arrayBuffer: async () => new Uint8Array(bytes).buffer };
                },
            };
        },
        removeEntry: async (name: string) => {
            if (!files.delete(name)) {
                throw notFound();
            }
        },
    };
};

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

            return opfsByteStore({ directory: async () => directory });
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
