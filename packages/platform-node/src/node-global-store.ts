/**
 * Node binding of the shared `@lunora/sql-store` core: the `.global()` table
 * backend. It has its own database file because a table shared by every shard
 * must not live inside any one of them. `sqliteDialect` comes from `@lunora/d1`,
 * which is not Cloudflare-bound.
 */

import { sqliteDialect } from "@lunora/d1";
import type { SchemaLike } from "@lunora/shard-engine";
import type { SqlCtxDbOptions, SqlCtxExec, SqlDialect } from "@lunora/sql-store";
import {
    backfillSqlSearchIndexes,
    createSqlCtxDb,
    runSqlAggregateMigrations,
    runSqlCdcMigration,
    runSqlGlobalTableMigrations,
    runSqlRankMigrations,
    runSqlSearchMigrations,
} from "@lunora/sql-store";

import Database from "#sqlite";

import type { SqliteDatabase } from "./drivers/sqlite-types";
import prepareDatabase from "./prepare-database";
import preparedStatement from "./prepared-statement";

/**
 * D1's dialect, with the one thing that differs on this host: how a search index
 * still backfilling is completed. `migrate()` here walks every index to the end.
 */
const nodeDialect: SqlDialect = { ...sqliteDialect, searchBackfillHint: "run the global store's migrate(), which backfills every search index to completion" };

/** The transaction open on each connection, if any: settles when it does. */
const transactionGates = new WeakMap<SqliteDatabase, { open?: Promise<void> }>();

/**
 * The Node store options — the shared store options minus the two this binding
 * owns. `dialect` is fixed (SQLite) and `exec` is the store's own connection;
 * letting a caller pass either would let them point the writer at a different
 * engine or a different database than the one `migrate` just provisioned.
 */
export type NodeGlobalContextDatabaseOptions = Omit<SqlCtxDbOptions, "dialect" | "exec">;

/**
 * Wrap a `better-sqlite3` connection as the async exec the store core consumes.
 *
 * `batch` runs the statements in order inside one `better-sqlite3`
 * transaction, which is synchronous, so nothing else runs between them. There is
 * no round trip to save; atomicity is the point. The store core's FTS5 search
 * companion writes each document as an ordered list of statements, and without
 * this two async writers interleaved at every `await` between them: one could
 * move a document's mapping while the other's entry was mid-write, leaving an
 * entry no later write or purge could reach. The `sqlite` dialect's contract
 * requires an ordered, atomic `batch` for exactly that reason.
 *
 * `transaction` holds `BEGIN IMMEDIATE` … `COMMIT` open across the awaits of
 * an async `work`, which `better-sqlite3`'s own synchronous `transaction()`
 * cannot. The connection is shared, so while one is open every other statement
 * waits for it to settle: run in between, another writer's statement would land
 * inside it and be rolled back with it. The wait and the statement (or the
 * `BEGIN`) run with no `await` between them, so nothing slips in after the check.
 */
export const createNodeSqlExec = (database: SqliteDatabase): SqlCtxExec => {
    // Per connection, not per wrapper: two execs over one database must still wait on each other's transaction.
    const shared = transactionGates.get(database) ?? {};

    transactionGates.set(database, shared);

    const direct: SqlCtxExec = {
        // eslint-disable-next-line @typescript-eslint/require-await -- the exec seam is async so a networked engine can await; better-sqlite3 is synchronous
        all: async (statement, parameters) => preparedStatement(database, statement).all(...(parameters as unknown[])) as Record<string, unknown>[],
        // eslint-disable-next-line @typescript-eslint/require-await -- see `all`
        batch: async (statements) => {
            database.transaction(() => {
                for (const { params, sql } of statements) {
                    preparedStatement(database, sql).run(...(params as unknown[]));
                }
            })();
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- see `all`
        run: async (statement, parameters) => {
            const result = preparedStatement(database, statement).run(...(parameters as unknown[]));

            return { rowsAffected: result.changes };
        },
    };

    return {
        all: async (statement, parameters) => {
            while (shared.open !== undefined) {
                // eslint-disable-next-line no-await-in-loop -- another transaction may open before this one resumes
                await shared.open;
            }

            return await direct.all(statement, parameters);
        },
        batch: async (statements) => {
            while (shared.open !== undefined) {
                // eslint-disable-next-line no-await-in-loop -- another transaction may open before this one resumes
                await shared.open;
            }
            await direct.batch?.(statements);
        },
        run: async (statement, parameters) => {
            while (shared.open !== undefined) {
                // eslint-disable-next-line no-await-in-loop -- another transaction may open before this one resumes
                await shared.open;
            }

            return await direct.run(statement, parameters);
        },
        transaction: async (work) => {
            while (shared.open !== undefined) {
                // eslint-disable-next-line no-await-in-loop -- another transaction may open before this one resumes
                await shared.open;
            }

            let settle: () => void = () => undefined;

            shared.open = new Promise<void>((resolve) => {
                settle = resolve;
            });

            // Set only once this wrapper's own BEGIN took: a refused one (the caller already holds a transaction on
            // the exposed connection) leaves that transaction theirs to finish.
            let owned = false;

            try {
                database.exec("BEGIN IMMEDIATE");
                owned = true;

                const result = await work(direct);

                database.exec("COMMIT");

                return result;
            } catch (error) {
                if (owned && database.inTransaction) {
                    database.exec("ROLLBACK");
                }

                throw error;
            } finally {
                shared.open = undefined;
                settle();
            }
        },
    };
};

/** Options for {@link createNodeGlobalStore}. */
export interface NodeGlobalStoreOptions {
    /**
     * SQLite file backing the `.global()` tables. Defaults to `:memory:`.
     *
     * Deliberately a *separate* database from any shard's: a global table is
     * shared by every shard, so keeping it inside one shard's file would make
     * that shard's lifecycle (and its single-writer gate) the global store's
     * too.
     */
    path?: string;
}

/** A `.global()` store for the Node target, plus the handles to run it down. */
export interface NodeGlobalStore {
    /** The underlying connection, for callers that need to run migrations or inspect it. */
    database: SqliteDatabase;
    /** Close the connection. Safe to call more than once. */
    dispose: () => void;
    /** The async exec the store core (and the migration helpers) consume. */
    exec: SqlCtxExec;

    /**
     * Create the schema's `.global()` tables and every companion table
     * (aggregate, rank, search) they need, then backfill the search indexes.
     * Idempotent — every statement is `CREATE TABLE IF NOT EXISTS`-shaped — so
     * it is safe to run on each boot, which is what a dev server does.
     */
    migrate: (schema: SchemaLike, options?: { cdc?: boolean }) => Promise<void>;
    /** Build a `.global()` writer bound to this store. */
    writer: (options: NodeGlobalContextDatabaseOptions) => ReturnType<typeof createSqlCtxDb>;
}

/**
 * Stand up the `.global()` backend for a Node target.
 *
 * The returned `writer` is the same `createSqlCtxDb` every other backend
 * returns, so the engine above it cannot tell which target it is running on —
 * which is the whole point of the dialect seam.
 */
export const createNodeGlobalStore = (options: NodeGlobalStoreOptions = {}): NodeGlobalStore => {
    const database = new Database(options.path ?? ":memory:");

    try {
        prepareDatabase(database);
    } catch (error) {
        database.close();

        throw error;
    }

    const exec = createNodeSqlExec(database);

    return {
        database,
        dispose: () => {
            if (database.open) {
                database.close();
            }
        },
        exec,
        migrate: async (schema, migrateOptions = {}) => {
            await runSqlGlobalTableMigrations(exec, schema, nodeDialect);
            await runSqlAggregateMigrations(exec, schema, nodeDialect);
            await runSqlRankMigrations(exec, schema, nodeDialect);
            await runSqlSearchMigrations(exec, schema, nodeDialect);
            await backfillSqlSearchIndexes(exec, schema, nodeDialect);

            if (migrateOptions.cdc === true) {
                await runSqlCdcMigration(exec, nodeDialect);
            }
        },
        // `exec` doubles as the provisioning scope: it is built once per store
        // (closed over above, not per call), while the host builds a writer per
        // request — so without it each writer would re-run the whole
        // CREATE-IF-NOT-EXISTS sweep before its first `.global()` access.
        writer: (writerOptions) => createSqlCtxDb({ ...writerOptions, dialect: nodeDialect, exec, provisionScope: exec }),
    };
};
