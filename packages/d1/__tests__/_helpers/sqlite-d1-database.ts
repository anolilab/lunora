import type { DatabaseSync } from "node:sqlite";

import type { D1DatabaseLike, D1PreparedStatementLike } from "../../src/d1-client";

/**
 * A {@link D1DatabaseLike} over a real `node:sqlite` connection, so the statements run through SQLite itself. `beforeBatch`
 * runs first on every batch, so a test can make a concurrent write, or a failure, land between the plan and the batch.
 */
const createSqliteDatabase = (sqlite: DatabaseSync, beforeBatch: () => void = () => {}): D1DatabaseLike => {
    const prepare = (sql: string): D1PreparedStatementLike => {
        let bound: unknown[] = [];
        const stmt: D1PreparedStatementLike = {
            all: async () => {
                return { results: sqlite.prepare(sql).all(...(bound as never[])) as never[], success: true };
            },
            bind: (...values) => {
                bound = values;

                return stmt;
            },
            first: async () => null,
            raw: async () => [],
            run: async () => {
                sqlite.prepare(sql).all(...(bound as never[]));

                return { success: true };
            },
        };

        return stmt;
    };

    return {
        batch: async (stmts: D1PreparedStatementLike[]) => {
            beforeBatch();

            const results = [];

            // D1 runs a batch as one transaction: a failing statement undoes the ones before it.
            sqlite.exec("BEGIN");

            try {
                for (const stmt of stmts) {
                    // eslint-disable-next-line no-await-in-loop -- D1 batches run their statements in order
                    results.push(await stmt.run());
                }

                sqlite.exec("COMMIT");
            } catch (error) {
                sqlite.exec("ROLLBACK");

                throw error;
            }

            return results;
        },
        prepare,
        withSession: () => {
            return { getBookmark: () => null, prepare };
        },
    };
};

export default createSqliteDatabase;
