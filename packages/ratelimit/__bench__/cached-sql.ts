import { DatabaseSync } from "node:sqlite";

import type { SqlLike } from "../src/index";

/** `node:sqlite` behind the SQL store's `exec`, each statement prepared once per text, as workerd's `SqlStorage` caches them. */
const createSql = (): SqlLike => {
    const database = new DatabaseSync(":memory:");
    const cache = new Map<string, ReturnType<DatabaseSync["prepare"]>>();

    return {
        exec: <Row = Record<string, unknown>>(query: string, ...params: unknown[]) => {
            let statement = cache.get(query);

            if (!statement) {
                statement = database.prepare(query);
                cache.set(query, statement);
            }

            const rows = statement.all(...(params as never[])) as Row[];

            return { toArray: () => rows };
        },
    };
};

export default createSql;
