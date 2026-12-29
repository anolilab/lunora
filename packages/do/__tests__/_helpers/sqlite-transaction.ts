import type { ShardDOState } from "../../src/shard-do";
import type createSqliteExec from "./node-sqlite";

type SqliteHarness = ReturnType<typeof createSqliteExec>;

/**
 * `storage.transaction` over the `node:sqlite` harness, standing in for workerd's auto-rolling-back boundary. Without it
 * `ShardHost.transaction` falls through to a bare call, so nothing rolls back and a rollback assertion would pass vacuously.
 * `beforeCommit` runs inside the transaction, once the closure has resolved.
 */
const sqliteTransaction =
    (database: SqliteHarness, beforeCommit?: () => void) =>
    async <T>(run: () => Promise<T>): Promise<T> => {
        database.sql.exec("BEGIN");

        try {
            const value = await run();

            beforeCommit?.();
            database.sql.exec("COMMIT");

            return value;
        } catch (error) {
            database.sql.exec("ROLLBACK");

            throw error;
        }
    };

/** `state` with its storage given a `transaction` over `database`. */
const withTransaction = (state: ShardDOState, database: SqliteHarness, beforeCommit?: () => void): ShardDOState =>
    ({ ...state, storage: { ...state.storage, transaction: sqliteTransaction(database, beforeCommit) } }) as ShardDOState;

export { sqliteTransaction, withTransaction };
