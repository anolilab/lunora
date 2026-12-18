import { invalidateSchemaChecks } from "@better-auth/core/db/internal";

import type { SqlExecutor } from "./sql-store";

/** The binding each `d1Executor` wraps: better-auth keys a database's schema verdict on it. */
const executorDatabases = new WeakMap<SqlExecutor, object>();

/** The D1 binding behind an executor `d1Executor` built, if it built this one. */
const executorDatabase = (executor: SqlExecutor): object | undefined => executorDatabases.get(executor);

/** Called by `d1Executor` for each executor it builds. */
const recordExecutorDatabase = (executor: SqlExecutor, database: object): void => {
    executorDatabases.set(executor, database);
};

/**
 * The executors whose provisioning has finished. Only the settled result is shared across requests, never an
 * in-flight promise: on Workers a promise can only settle inside the request that created it, so one left behind
 * by a cancelled request would fail every later statement in the isolate.
 */
const provisioned = new WeakSet<SqlExecutor>();

/**
 * Run `provision` over `executor` until it has finished once per isolate. A failure is not kept: the caller sees
 * it, and the next call provisions again, so a transient error does not stick for the life of the isolate. The
 * first `provision` to finish for an executor is the one that counts.
 *
 * Concurrent callers each run `provision`, so it has to be idempotent and tolerate overlapping runs (the generated
 * worker's one coalesces them through the `Once` variant of the `@lunora/d1` sweep; `CREATE ... IF NOT EXISTS` is safe either way).
 */
const provisionOnce = async (executor: SqlExecutor, provision: (executor: SqlExecutor) => Promise<void>): Promise<void> => {
    if (provisioned.has(executor)) {
        return;
    }

    await provision(executor);

    // A schema verdict an adapter without `provision` cached before the tables existed is stale once
    // they do; better-auth keys it on the binding.
    const database = executorDatabase(executor);

    if (database !== undefined) {
        invalidateSchemaChecks(database);
    }

    provisioned.add(executor);
};

/**
 * `executor`, with every statement held until `provision` has run over it ({@link provisionOnce}). The
 * provisioning itself runs over the unwrapped executor, so it cannot wait on itself.
 */
const provisionedExecutor = (executor: SqlExecutor, provision: (executor: SqlExecutor) => Promise<void>): SqlExecutor => {
    const ready = async (): Promise<void> => provisionOnce(executor, provision);
    return {
        all: async (sql, parameters) => {
            await ready();

            return executor.all(sql, parameters);
        },
        ...(executor.batch === undefined
            ? {}
            : {
                  batch: async (statements: ReadonlyArray<{ params: ReadonlyArray<unknown>; sql: string }>): Promise<void> => {
                      await ready();
                      await executor.batch?.(statements);
                  },
              }),
        run: async (sql, parameters) => {
            await ready();
            await executor.run(sql, parameters);
        },
    };
};

export { executorDatabase, provisionedExecutor, provisionOnce, recordExecutorDatabase };
