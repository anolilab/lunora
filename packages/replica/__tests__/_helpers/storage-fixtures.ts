import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import Database from "better-sqlite3";
import { IDBFactory } from "fake-indexeddb";
import initSqlJs from "sql.js";

import { createBetterSqlite3Engine } from "../../src/adapters/better-sqlite3";
import { createSqliteWasmEngine } from "../../src/adapters/sqlite-wasm";
import { createSqlJsEngine } from "../../src/adapters/sqljs";
import { indexedDbByteStore, memoryByteStore, opfsByteStore } from "../../src/storage/byte-stores";
import { fileByteStore } from "../../src/storage/node";
import type { ByteStore, SnapshotEngine } from "../../src/storage/types";
import type { TableDiff } from "../../src/table-diff";
import { createTableDiff } from "../../src/table-diff";
import { fakeLocks, fakeOpfsDirectory } from "./fake-opfs";

let SQL: Awaited<ReturnType<typeof initSqlJs>> | undefined;
let wasmEngine: SnapshotEngine | undefined;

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

/** Initialises the two WASM engines; each test file registers it with `beforeAll`. */
const loadEngines = async (): Promise<void> => {
    SQL = await initSqlJs();
    wasmEngine = await loadSqliteWasm();
};

/** The initialised sql.js module. */
const sqlJs = (): Awaited<ReturnType<typeof initSqlJs>> => {
    if (SQL === undefined) {
        throw new Error("loadEngines() has not run: register it with beforeAll");
    }

    return SQL;
};

const temporaryDirectories: string[] = [];

/** Removes the directories the file store fixtures created; each test file registers it with `afterEach`. */
const removeTemporaryDirectories = async (): Promise<void> => {
    await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })));
};

const engines: [name: string, make: () => SnapshotEngine][] = [
    ["sql.js", (): SnapshotEngine => createSqlJsEngine(sqlJs())],
    ["better-sqlite3", (): SnapshotEngine => createBetterSqlite3Engine(Database)],
    [
        "sqlite-wasm",
        (): SnapshotEngine => {
            if (wasmEngine === undefined) {
                throw new Error("loadEngines() has not run: register it with beforeAll");
            }

            return wasmEngine;
        },
    ],
];

const stores: [name: string, make: () => Promise<ByteStore>][] = [
    ["memory", async (): Promise<ByteStore> => memoryByteStore()],
    [
        "file",
        async (): Promise<ByteStore> => {
            const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

            temporaryDirectories.push(directory);

            return fileByteStore(directory);
        },
    ],
    ["indexedDB", async (): Promise<ByteStore> => indexedDbByteStore({ factory: new IDBFactory() })],
    [
        "opfs",
        async (): Promise<ByteStore> => {
            const directory = fakeOpfsDirectory();

            return opfsByteStore({ directory: async () => directory, locks: fakeLocks() });
        },
    ],
];

const combos = engines.flatMap(([engineName, makeEngine]) =>
    stores.map(([storeName, makeStore]) => [`${engineName} + ${storeName}`, makeEngine, makeStore] as const),
);

const todos = (...ids: string[]): TableDiff =>
    createTableDiff(
        "todos",
        ids.map((id) => ({ data: { id, title: `todo ${id}` }, type: "insert" as const })),
    );

export { combos, engines, loadEngines, removeTemporaryDirectories, sqlJs, stores, temporaryDirectories, todos };
