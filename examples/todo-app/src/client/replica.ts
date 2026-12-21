import { createSqliteWasmEngine } from "@lunora/replica/adapters/sqlite-wasm";
import type { ReplicaStorage, SnapshotEngine } from "@lunora/replica/storage";
import { createSnapshotStorage, opfsByteStore } from "@lunora/replica/storage";
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";

/**
 * The local replica of the todo list: a SQLite database per signed-in identity, kept in the browser's origin-private
 * file system so the list can be read after a reload with no network. It is opt-in (`?replica` on the page URL), so
 * the example is the plain app until asked.
 *
 * The engine is the real SQLite compiled to WebAssembly, held in memory and written back whole by the cross-tab
 * leader; `opfsByteStore` is where those bytes live. The module is loaded on the first open, not when the client is built.
 */
export const createLocalReplica = (): ReplicaStorage => {
    let engine: Promise<SnapshotEngine> | undefined;

    return createSnapshotStorage({
        engine: {
            open: async (bytes) => {
                engine ??= sqlite3InitModule().then((sqlite3) => createSqliteWasmEngine(sqlite3 as Parameters<typeof createSqliteWasmEngine>[0]));

                const ready = await engine;

                return ready.open(bytes);
            },
        },
        store: opfsByteStore(),
    });
};
