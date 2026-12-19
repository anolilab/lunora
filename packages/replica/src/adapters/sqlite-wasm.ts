import type { SnapshotEngine } from "../storage/types";
import { narrowSafeIntegers } from "./int64";
import type { SqliteAdapter } from "./types";

/** The slice of an initialised `@sqlite.org/sqlite-wasm` module the snapshot engine uses. */
interface SqliteWasmModule {
    capi: {
        sqlite3_deserialize: (database: number, schema: string, memory: number, length: number, capacity: number, flags: number) => number;
        sqlite3_js_db_export: (database: number) => Uint8Array;
        SQLITE_DESERIALIZE_FREEONCLOSE: number;
        SQLITE_DESERIALIZE_RESIZEABLE: number;
    };
    oo1: {
        DB: new (filename?: string, flags?: string) => Parameters<typeof createSqliteWasmAdapter>[0] & { checkRc: (code: number) => void; pointer: number };
    };
    wasm: { allocFromTypedArray: (bytes: Uint8Array) => number };
}

/**
 * Create a {@link SqliteAdapter} backed by the [official SQLite Wasm](https://www.npmjs.com/package/@sqlite.org/sqlite-wasm)
 * (a WebAssembly build of SQLite that runs in browsers and Node.js).
 *
 * The adapter takes a structural projection of the OO API (`sqlite3.oo1.DB`) so
 * the package never imports from `@sqlite.org/sqlite-wasm` directly — consumers
 * install it themselves and pass in their database instance.
 *
 * IMPORTANT (REPLICA-01): the real `oo1.DB.exec()` does NOT return sql.js's
 * `{ columns, values }[]` result shape — with `rowMode: "object"` and
 * `returnValue: "resultRows"` it returns the rows directly, as
 * `Record<string, unknown>[]`. This adapter is written against that real shape.
 * @param database An already-initialised `sqlite3.oo1.DB` instance.
 * @param database.close Tear down the database connection.
 * @param database.exec Execute SQL with optional bind params. With
 * `{ returnValue: "resultRows", rowMode: "object" }` it returns the matched
 * rows directly (`Record<string, unknown>[]`); otherwise (DDL/DML/BEGIN/
 * COMMIT/ROLLBACK) its return value is unused here.
 * @experimental
 */
export const createSqliteWasmAdapter = (database: {
    close: () => void;
    exec: (
        sql: string,
        options?: {
            bind?: unknown[];
            returnValue?: "resultRows";
            rowMode?: "object";
        },
    ) => Record<string, unknown>[] | undefined;
}): SqliteAdapter => {
    return {
        exec(sql: string, params?: ReadonlyArray<unknown>): void {
            if (params && params.length > 0) {
                database.exec(sql, { bind: [...params] });
            } else {
                database.exec(sql);
            }
        },

        query<T = Record<string, unknown>>(sql: string, params?: ReadonlyArray<unknown>): T[] {
            const rows = database.exec(sql, {
                bind: params && params.length > 0 ? [...params] : undefined,
                returnValue: "resultRows",
                rowMode: "object",
            });

            // This build decodes an out-of-range INTEGER as a `bigint` on its
            // own (`bigIntEnabled`), so there is no per-call flag to set here —
            // only the same narrowing the other two adapters apply, so all
            // three agree on when a column is a `number` and when it is wide.
            // The real driver builds each row on a null-prototype object; a plain one is what the other adapters hand back
            // and what a caller's `hasOwnProperty` / `toStrictEqual` expects.
            return narrowSafeIntegers<T>(
                (rows ?? []).map((row) => {
                    return { ...row };
                }),
            );
        },

        transaction(function_: () => void): void {
            database.exec("BEGIN");
            try {
                function_();
                database.exec("COMMIT");
            } catch (error) {
                database.exec("ROLLBACK");
                throw error;
            }
        },

        close(): void {
            database.close();
        },
    };
};

/**
 * A {@link SnapshotEngine} over the official SQLite Wasm build, for
 * `createSnapshotStorage`. Each open is an in-memory `oo1.DB`, restored from the
 * stored bytes with `sqlite3_deserialize` and saved with `sqlite3_js_db_export`.
 * The OPFS VFS of that build is not used: it runs only in a Worker, and a
 * synchronous `localQuery` cannot wait on one.
 * @param sqlite3 The initialised module (`await sqlite3InitModule()`).
 * @experimental
 */
export const createSqliteWasmEngine = (sqlite3: SqliteWasmModule): SnapshotEngine => {
    return {
        open(bytes) {
            const database = new sqlite3.oo1.DB(":memory:", "c");

            if (bytes !== undefined) {
                try {
                    // The heap block is handed to SQLite, which frees it when the database closes: on a failure too, so it is
                    // not released here.
                    const memory = sqlite3.wasm.allocFromTypedArray(bytes);

                    database.checkRc(
                        sqlite3.capi.sqlite3_deserialize(
                            database.pointer,
                            "main",
                            memory,
                            bytes.length,
                            bytes.length,
                            sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE + sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE,
                        ),
                    );
                } catch (error) {
                    database.close();

                    throw error;
                }
            }

            return { adapter: createSqliteWasmAdapter(database), export: () => sqlite3.capi.sqlite3_js_db_export(database.pointer) };
        },
    };
};
