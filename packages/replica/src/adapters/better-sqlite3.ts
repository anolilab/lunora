import type { SnapshotEngine } from "../storage/types";
import { narrowSafeIntegers } from "./int64";
import type { SqliteAdapter } from "./types";

/** A better-sqlite3 database that can also write itself out: what the snapshot engine needs of one. */
type SerializableDatabase = Parameters<typeof createBetterSqlite3Adapter>[0] & { serialize: () => Uint8Array };

/**
 * Create a {@link SqliteAdapter} backed by [better-sqlite3](https://github.com/WiseLibs/better-sqlite3)
 * (a synchronous SQLite3 binding for Node.js).
 *
 * The adapter takes a structural projection of better-sqlite3's `Database` so
 * the package never imports from `better-sqlite3` directly — consumers install
 * it themselves and pass in their database instance.
 * @param database An already-initialised better-sqlite3 `Database` instance.
 * @param database.close Tear down the database connection.
 * @param database.exec Execute one or more SQL statements (no params, no results).
 * @param database.prepare Prepare a SQL statement for repeated execution.
 * @param database.transaction Wrap a function so its statements run in a transaction.
 * @experimental
 */
export const createBetterSqlite3Adapter = (database: {
    close: () => void;
    exec: (sql: string) => void;
    prepare: (sql: string) => {
        all: (params?: unknown[]) => unknown[];
        get: (params?: unknown[]) => unknown;
        run: (params?: unknown[]) => { lastInsertRowid: number | bigint };
        safeIntegers: (toggle?: boolean) => unknown;
    };
    transaction: (function_: () => void) => () => void;
}): SqliteAdapter => {
    return {
        exec(sql: string, params?: ReadonlyArray<unknown>): void {
            if (params && params.length > 0) {
                database.prepare(sql).run([...params]);
            } else {
                database.exec(sql);
            }
        },

        query<T = Record<string, unknown>>(sql: string, params?: ReadonlyArray<unknown>): T[] {
            const stmt = database.prepare(sql);

            // Decode INTEGER columns as `bigint` rather than through a double —
            // see `./int64`. `narrowSafeIntegers` puts an ordinary integer back
            // to a `number`, so only a real int64 stays wide.
            stmt.safeIntegers(true);

            const rows = params && params.length > 0 ? stmt.all([...params]) : stmt.all();

            return narrowSafeIntegers<T>(rows as Record<string, unknown>[]);
        },

        transaction(function_: () => void): void {
            const wrapped = database.transaction(function_);
            wrapped();
        },

        close(): void {
            database.close();
        },
    };
};

/**
 * A {@link SnapshotEngine} over better-sqlite3, for `createSnapshotStorage`: each
 * open builds an in-memory database from the stored bytes, and `export` is
 * `serialize()`.
 * @param Database The better-sqlite3 `Database` constructor.
 * @experimental
 */
export const createBetterSqlite3Engine = (
    // `never`: the constructor takes a path or a Node `Buffer`, and naming `Buffer` here would put `@types/node` into the
    // declaration a browser consumer type-checks. Any constructor that takes more than nothing is assignable to it.
    Database: new (source: never) => SerializableDatabase,
): SnapshotEngine => {
    // better-sqlite3 reads a database from a `Buffer` only (`Buffer.isBuffer`), not from any `Uint8Array`.
    const Open = Database as unknown as new (source: Uint8Array | string) => SerializableDatabase;

    return {
        open(bytes) {
            const database = new Open(bytes === undefined ? ":memory:" : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));

            return {
                adapter: createBetterSqlite3Adapter(database),
                // A plain `Uint8Array`: a Node `Buffer` is a view whose `slice` shares memory and whose `.buffer` may be a pooled block.
                export: () => new Uint8Array(database.serialize()),
            };
        },
    };
};
