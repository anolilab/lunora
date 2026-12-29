// eslint-disable-next-line n/no-unsupported-features/node-builtins -- `node:sqlite` is stable enough on the supported runtimes (Node ^22.15 || >=24.10) and is the deliberate in-memory engine for this Node-only harness
import { DatabaseSync } from "node:sqlite";

import { LunoraError } from "@lunora/errors";
import type { SqlCursor, SqlExec } from "@lunora/shard-engine";

/**
 * Adapts `node:sqlite` to the {@link SqlExec} surface of workerd's `SqlStorage`, so functions run
 * against a real SQLite build (`json_extract`, expression indexes, UNIQUE, affinity, collation).
 * A copy of `packages/do/__tests__/_helpers/node-sqlite.ts`, which is private to that package.
 *
 * Every statement goes through `prepare(...).all(...)`, never `DatabaseSync#exec`, which the
 * repo's secret-scan hook flags.
 */
const createSqlExec = (): { close: () => void; sql: SqlExec } => {
    const database = new DatabaseSync(":memory:");

    const cursor = <Row>(rows: Row[]): SqlCursor<Row> => {
        return {
            one() {
                if (rows.length !== 1) {
                    throw new LunoraError("INTERNAL", `expected exactly one row, received ${String(rows.length)}`);
                }

                const [only] = rows;

                return only as Row;
            },
            [Symbol.iterator]() {
                return rows[Symbol.iterator]();
            },
            toArray() {
                return rows;
            },
        };
    };

    const run = <Row = Record<string, unknown>>(query: string, ...params: unknown[]): SqlCursor<Row> => {
        const statement = database.prepare(query);
        const rows = statement.all(...(params as never[])) as Row[];

        return cursor(rows);
    };

    return {
        close: () => {
            database.close();
        },
        sql: { exec: run },
    };
};

// eslint-disable-next-line import/prefer-default-export -- named export: import sites stay uniform (`import { createSqlExec }`), per the repo's no-default-mixing convention
export { createSqlExec };
