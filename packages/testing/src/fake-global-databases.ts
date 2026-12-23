import type { SqlCtxExec } from "@lunora/d1";
import { createCrossDatabaseReader, createD1CtxDb } from "@lunora/d1";
import type { ResolvedIdentity } from "@lunora/server/in-process";
import type { DatabaseWriterLike, GlobalDatabaseRouter, SchedulerLike, SchemaLike } from "@lunora/shard-engine";
import { createGlobalDatabaseRouter, globalDatabaseOf } from "@lunora/shard-engine";

import { createSqlExec } from "./node-sqlite";

/** The harness's `.global()` databases, shared by every shard. */
interface FakeGlobalDatabases {
    close: () => void;
    /** The writers one identity uses from one shard; `scheduler` is the one the tables' triggers get there. */
    routerFor: (identity: ResolvedIdentity, scheduler: SchedulerLike) => GlobalDatabaseRouter;
}

/** Run a synchronous statement as D1 answers one: a failure rejects, it does not throw. */
const settle = <T>(run: () => T): Promise<T> => Promise.resolve().then(run);

/**
 * One in-memory SQLite database per `.global()` database of `schema`, served by the writer `@lunora/d1` serves D1
 * with. They are separate from the shards' databases because D1 is: a mutation that rolls back keeps its global writes.
 * `onWrite` hears of each stored row.
 */
const createFakeGlobalDatabases = (schema: SchemaLike, onWrite: () => void): FakeGlobalDatabases => {
    const names = new Set(
        Object.values(schema.tables)
            .filter((table) => table.shardMode?.kind === "global")
            .map((table) => globalDatabaseOf(table)),
    );
    const databases = [...names].map((name) => {
        const {
            close,
            sql: { exec: runStatement },
        } = createSqlExec();
        const exec: SqlCtxExec = {
            all: (query, parameters) => settle(() => runStatement(query, ...parameters).toArray()),
            // One transaction, as D1 runs a batch. The writer sends an `insertMany` this way only when it can, so
            // without it a unique breach would leave the rows before it behind.
            batch: (statements) =>
                settle(() => {
                    runStatement("BEGIN");

                    try {
                        for (const { params, sql } of statements) {
                            runStatement(sql, ...params);
                        }

                        runStatement("COMMIT");
                    } catch (error) {
                        runStatement("ROLLBACK");

                        throw error;
                    }
                }),
            run: (query, parameters) =>
                settle(() => {
                    runStatement(query, ...parameters);
                }),
        };

        return { close, exec, name };
    });

    return {
        close: () => {
            for (const { close } of databases) {
                close();
            }
        },
        routerFor: (identity, scheduler) => {
            const writers = new Map<string, DatabaseWriterLike>();
            const crossDatabaseReader = createCrossDatabaseReader(schema, (name) => writers.get(name));

            for (const { exec, name } of databases) {
                writers.set(
                    name,
                    createD1CtxDb({
                        auth: { identity: identity.claims, userId: identity.userId },
                        crossDatabaseReader,
                        database: name,
                        exec,
                        onWrite,
                        // Every shard and identity shares the tables, so they are created once per harness.
                        provisionScope: exec,
                        // The statement deadline is a timer, and a suite's fake timers would fire it.
                        queryTimeoutMs: 0,
                        scheduler,
                        schema,
                    }),
                );
            }

            return createGlobalDatabaseRouter(schema, Object.fromEntries(writers));
        },
    };
};

// eslint-disable-next-line import/prefer-default-export -- named export: import sites stay uniform, per the repo's no-default-mixing convention
export { createFakeGlobalDatabases };
