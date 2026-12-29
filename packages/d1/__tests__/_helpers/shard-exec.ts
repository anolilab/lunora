import type { DatabaseSync } from "node:sqlite";

import type { SqlCursor, SqlExec } from "@lunora/shard-engine";

/**
 * The DO store's synchronous `SqlExec` over `node:sqlite`. The DO package keeps its own harness in its own
 * `__tests__`, which this package can't import.
 */
const shardExec = (database: DatabaseSync): SqlExec => {
    return {
        exec: <Row = Record<string, unknown>>(query: string, ...parameters: unknown[]): SqlCursor<Row> => {
            const rows = database.prepare(query).all(...(parameters as never[])) as Row[];

            return {
                one() {
                    if (rows.length !== 1) {
                        throw new Error(`expected exactly one row, received ${String(rows.length)}`);
                    }

                    return rows[0]!;
                },
                [Symbol.iterator]() {
                    return rows[Symbol.iterator]();
                },
                toArray() {
                    return rows;
                },
            };
        },
    };
};

export default shardExec;
