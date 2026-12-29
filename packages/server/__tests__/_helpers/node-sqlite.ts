import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";

/** A fresh in-memory `node:sqlite` database behind the `SqlExec` seam. `one()` does not throw on an empty or multi-row result. */
const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

export default nodeSqlExec;
