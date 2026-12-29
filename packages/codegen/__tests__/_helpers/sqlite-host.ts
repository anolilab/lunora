import type { DatabaseSync } from "node:sqlite";

type Run = (query: string, ...parameters: unknown[]) => unknown;

/** `storage.sql.exec` over a `node:sqlite` database, returning the cursor shape the shard reads. */
export const sqliteExec =
    (database: DatabaseSync): Run =>
    (query, ...parameters) => {
        const rows = database.prepare(query).all(...(parameters as never[])) as unknown[];

        return { one: () => rows[0], toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
    };

/**
 * `storage.transaction` with real BEGIN/ROLLBACK, so a failed handler rolls back. A state without it
 * falls through to a bare call (see `cloudflare-host.ts`) and a rollback assertion passes for the wrong reason.
 */
export const sqliteTransaction =
    (run: Run) =>
    async <R>(closure: () => Promise<R>): Promise<R> => {
        run("BEGIN");

        try {
            const result = await closure();

            run("COMMIT");

            return result;
        } catch (error) {
            run("ROLLBACK");

            throw error;
        }
    };
