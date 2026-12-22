/**
 * In-place renames of `.global()` tables and columns the schema DECLARES (`.renamedFrom("old")`).
 *
 * `CREATE TABLE IF NOT EXISTS` and the additive column provisioning would otherwise read a renamed name as a new one,
 * create it empty beside the old, and leave every existing row stranded under the old name. This pass runs before them
 * and moves the old name to the new one, so the rows, their indexes and their constraints come along.
 *
 * Only declared renames are acted on, and each is idempotent: the old name gone and the new one present means it already
 * happened (another isolate, a hand-applied migration file, an earlier boot), so a hint left in the schema is inert. Both
 * names present is resolved only when one side holds no rows (the empty one is what an isolate of the other release
 * created, and dropping it loses nothing); two populated tables are refused, never merged, and so is an engine that
 * cannot rename in place. Neither falls back to a drop and an add of data.
 *
 * The retained changelog moves with the data: an entry recorded under the old table name is rewritten to the new one, and
 * the old field key of a renamed column to the new key. A replay only knows the previous name each schema declares, so
 * entries left under an older name than that (a chain `A` to `B` to `C`) could not be applied.
 */

import { LunoraError } from "@lunora/errors";
import type { SchemaLike } from "@lunora/shard-engine";
import { CDC_LOG_TABLE, declaredColumnRenames, DEFAULT_GLOBAL_DATABASE, holdsGlobalRows } from "@lunora/shard-engine";
import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";

import { foldIdentifier } from "../../../shared/sql-identifier";
import asSql from "./as-sql";
import { probeColumns } from "./column-provisioning";
import { globalTableIndexSpecs, INDEX_LEDGER_TABLE } from "./ctx-db-migrations";
import type { SqlDialect } from "./dialect-types";
import type { SqlCtxExec } from "./sql-exec";
import { dropIndexIfExists, indexState, isOneIndexName, queryAll, queryBatch, queryRun } from "./sql-exec";

type TableDefinition = SchemaLike["tables"][string];

/**
 * Whether the catalog holds `tableName`. A probe that fails answers nothing, so it throws: reading a transient error as
 * "absent" let the provisioner create the new table empty beside the old one and split the rows across the two.
 */
const tableExists = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string): Promise<boolean> => {
    // SQLite resolves table names ASCII-case-insensitively; the dialect's own probe matches the stored spelling exactly.
    const probe =
        dialect.name === "sqlite"
            ? sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${tableName} COLLATE NOCASE`
            : asSql(dialect.tableExists(tableName));
    const rows = await queryAll(exec, dialect, probe);

    return rows.length > 0;
};

/** How many changelog entries one statement of a table rewrite moves. */
const CHANGELOG_TABLE_CHUNK = 10_000;

/** How many changelog entries a column rewrite reads, and updates in one batch, at a time. */
const CHANGELOG_COLUMN_BATCH = 100;

/** How many times a batch whose entries changed under the rewrite is read and rewritten again. */
const CHANGELOG_COLUMN_RETRIES = 5;

/**
 * The most entries a column rewrite touches in one pass. Each batch is a round trip to the database, and a pass runs inside
 * one request; entries past the cap keep the old key, as before this rewrite existed.
 */
const CHANGELOG_COLUMN_MAX_ENTRIES = 10_000;

/** A rewrite that fails never stops the provisioning pass it rides on: the entries stay as recorded, which replay still maps one hop. */
const bestEffort = async (what: string, run: () => Promise<void>): Promise<void> => {
    try {
        await run();
    } catch (error) {
        // eslint-disable-next-line no-console -- the rename itself is safe; only the retained entries keep their recorded names, and an operator should know.
        console.warn(`[@lunora/sql-store] could not rewrite the changelog entries of ${what}; they keep the names they were recorded under.`, error);
    }
};

/**
 * Move the retained changelog entries of a renamed table onto its new name, a chunk at a time until none is left. Asked on
 * every pass, whether or not the table moved on this one: the probe is the log's `(table, seq)` index, so a log with nothing
 * left under the old name costs one statement, and a pass that failed midway is finished by the next.
 */
const renameChangelogTable = async (exec: SqlCtxExec, dialect: SqlDialect, source: string, tableName: string): Promise<void> => {
    // A hint naming the table's own name moves nothing, and would match the same entries on every lap.
    if (source === tableName) {
        return;
    }

    const log = sql.identifier(CDC_LOG_TABLE);
    const table = sql.identifier("table");
    const seq = sql.identifier("seq");

    await bestEffort(`table "${source}"`, async () => {
        if (!(await tableExists(exec, dialect, CDC_LOG_TABLE))) {
            return;
        }

        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- one chunk at a time: each probe asks what the previous one left.
            const held = await queryAll(exec, dialect, sql`SELECT 1 AS ${sql.identifier("present")} FROM ${log} WHERE ${table} = ${source} LIMIT 1`);

            if (held.length === 0) {
                return;
            }

            // The bounded select sits in a derived table: MySQL rejects a `LIMIT` inside an `IN (subquery)`, as the retention sweep notes.
            // eslint-disable-next-line no-await-in-loop -- sequential by design: the next probe depends on this chunk having landed.
            await queryRun(
                exec,
                dialect,
                sql`UPDATE ${log} SET ${table} = ${tableName} WHERE ${seq} IN (SELECT ${seq} FROM (SELECT ${seq} FROM ${log} WHERE ${table} = ${source} ORDER BY ${seq} ASC LIMIT ${sql.raw(String(CHANGELOG_TABLE_CHUNK))}) AS ${sql.identifier("moving")})`,
            );
        }
    });
};

/**
 * Move the old key of a renamed column to the new one in the retained changelog entries of its table. Done in code, in
 * batches, because JSON editing in SQL differs on each engine; the `LIKE` only narrows what is read, and the parse decides.
 * The values are left as recorded (wire-tagged or not): only a top-level key changes. An entry holding both keys is left
 * alone, as the replay refuses it. Run in the pass that renames the column, where the old key is known to exist, and
 * capped at {@link CHANGELOG_COLUMN_MAX_ENTRIES}. `tableNames` is the table's name and, when the same pass renames the
 * table, its previous one: entries a failed table rewrite left under it are not skipped here, as the next pass could no
 * longer find the old column to run this for.
 */
const renameChangelogColumn = async (
    exec: SqlCtxExec,
    dialect: SqlDialect,
    tableNames: ReadonlyArray<string>,
    column: string,
    source: string,
): Promise<void> => {
    const log = sql.identifier(CDC_LOG_TABLE);
    // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
    const boundTables = tableNames.map((name) => sql`${name}`);

    await bestEffort(`column "${tableNames.join("/")}.${source}"`, async () => {
        if (!(await tableExists(exec, dialect, CDC_LOG_TABLE))) {
            return;
        }

        const readEntries = async (after: number, through?: number): Promise<Record<string, unknown>[]> =>
            queryAll(
                exec,
                dialect,
                sql`SELECT seq, doc FROM ${log} WHERE ${sql.identifier("table")} IN (${sql.join(boundTables, sql`, `)}) AND doc LIKE ${['%"', source, '"%'].join("")} AND seq > ${after}${through === undefined ? sql`` : sql` AND seq <= ${through}`} ORDER BY seq ASC LIMIT ${sql.raw(String(CHANGELOG_COLUMN_BATCH))}`,
            );

        /** The updates of the entries that still hold the old key and not the new one. */
        const rewritesOf = (rows: ReadonlyArray<Record<string, unknown>>): SQL[] => {
            const updates: SQL[] = [];

            for (const row of rows) {
                const document = typeof row["doc"] === "string" ? (JSON.parse(row["doc"]) as Record<string, unknown>) : undefined;

                if (document !== undefined && Object.hasOwn(document, source) && !Object.hasOwn(document, column)) {
                    const renamed = Object.fromEntries(Object.entries(document).map(([key, value]) => [key === source ? column : key, value]));

                    // Matching the document as read: another isolate that finished this rewrite, and a later one, is never undone by a stale copy.
                    updates.push(
                        sql`UPDATE ${log} SET ${sql.identifier("doc")} = ${JSON.stringify(renamed)} WHERE seq = ${Number(row["seq"])} AND ${sql.identifier("doc")} = ${String(row["doc"])}`,
                    );
                }
            }

            return updates;
        };

        let after = 0;

        for (let read = 0; read < CHANGELOG_COLUMN_MAX_ENTRIES;) {
            // eslint-disable-next-line no-await-in-loop -- one batch at a time: each reads past the last seq the previous one covered.
            let rows = await readEntries(after);
            const last = rows.at(-1);

            if (last === undefined) {
                return;
            }

            const through = Number(last["seq"]);
            const covered = rows.length;

            // An update that finds the document changed does nothing, and the change may be another key's rewrite that left this
            // one undone, after which no pass can find the old column: the batch is read again until nothing in it is left to rewrite.
            for (let attempt = 0; attempt < CHANGELOG_COLUMN_RETRIES; attempt += 1) {
                const updates = rewritesOf(rows);

                if (updates.length === 0) {
                    break;
                }

                // eslint-disable-next-line no-await-in-loop -- sequential by design: the next read must see these updates.
                await queryBatch(exec, dialect, updates);
                // eslint-disable-next-line no-await-in-loop -- sequential by design: this read is what the next lap judges.
                rows = await readEntries(after, through);
            }

            const left = rewritesOf(rows).length;

            if (left > 0) {
                // eslint-disable-next-line no-console -- the rename goes on and no later pass can find the old column, so these entries keep the old key: an operator should know.
                console.warn(
                    `[@lunora/sql-store] ${String(left)} changelog entries of column "${tableNames.join("/")}.${source}" kept changing while they were rewritten; they keep the key "${source}".`,
                );
            }

            after = through;
            read += covered;
        }
    });
};

const refuse = (message: string): never => {
    throw new LunoraError("VALIDATION_ERROR", message);
};

/**
 * Run a rename statement, accepting a failure the other isolate caused: two cold starts both probe, both see the old name,
 * and the slower one's statement fails because the faster one's landed. A failure that leaves the old name in place
 * means this engine cannot rename in place, which is reported rather than worked around.
 */
const renameStatement = async (exec: SqlCtxExec, dialect: SqlDialect, statement: SQL, landed: () => Promise<boolean>, what: string): Promise<void> => {
    try {
        await queryRun(exec, dialect, statement);
    } catch (error) {
        // A probe that cannot answer leaves the outcome unknown, so the statement's own failure is what surfaces.
        const alreadyLanded = await landed().catch(() => {
            throw error;
        });

        if (alreadyLanded) {
            return;
        }

        const cause = error instanceof Error ? error.message : String(error);

        refuse(
            `could not rename ${what} in place (${cause}). Nothing was dropped or recreated; rename it with an explicit migration, or remove the .renamedFrom().`,
        );
    }
};

/**
 * Drop the indexes a renamed SQLite table still holds under its old name, together with the ledger rows that vouch for
 * them: an index's physical name embeds the table name (`<table>_<index>`) and SQLite has no `RENAME INDEX`, so the
 * provisioner recreates each under the new name. Runs whenever the new table exists, not only in the pass that renamed it,
 * because a generated migration file (which only knows the declared indexes) or an isolate that died after the `ALTER`
 * leaves the default-order and `.unique()` ones behind, and a ledger row that outlives its table keeps a removed
 * `.unique()` enforced.
 */
const dropStrandedIndexes = async (exec: SqlCtxExec, dialect: SqlDialect, source: string, tableName: string, definition: TableDefinition): Promise<void> => {
    const oldNames = new Set(
        globalTableIndexSpecs(tableName, definition, dialect).map((spec) => foldIdentifier(`${source}${spec.name.slice(tableName.length)}`)),
    );
    const held = await queryAll(exec, dialect, sql`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ${tableName} COLLATE NOCASE`);
    // No ledger yet means this database predates it; any other failure is not that answer.
    const ledgered = (await tableExists(exec, dialect, INDEX_LEDGER_TABLE))
        ? await queryAll(exec, dialect, sql`SELECT "name" FROM ${sql.identifier(INDEX_LEDGER_TABLE)} WHERE "table_name" = ${source} COLLATE NOCASE`)
        : [];

    for (const row of held) {
        const name = String(row["name"]);

        if (oldNames.has(foldIdentifier(name))) {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
            await queryRun(exec, dialect, sql`DROP INDEX IF EXISTS ${sql.identifier(name)}`);
        }
    }

    // The first provisioning pass adopts whatever indexes a ledger-less database holds.
    for (const row of ledgered) {
        const name = String(row["name"]);

        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
        await queryRun(exec, dialect, sql`DROP INDEX IF EXISTS ${sql.identifier(name)}`);
        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
        await queryRun(exec, dialect, sql`DELETE FROM ${sql.identifier(INDEX_LEDGER_TABLE)} WHERE "name" = ${name}`);
    }
};

/** Move one Postgres or MySQL index of `tableName` to a new name. */
const renameIndex = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string, oldName: string, newName: string): Promise<void> => {
    if (dialect.name === "postgres") {
        await queryRun(exec, dialect, sql`ALTER INDEX IF EXISTS ${sql.identifier(oldName)} RENAME TO ${sql.identifier(newName)}`);

        return;
    }

    try {
        await queryRun(exec, dialect, sql`ALTER TABLE ${sql.identifier(tableName)} RENAME INDEX ${sql.identifier(oldName)} TO ${sql.identifier(newName)}`);
    } catch {
        // MySQL before 8.0 has no `RENAME INDEX`; the provisioner creates the missing one.
    }
};

/**
 * Carry a renamed Postgres or MySQL table's indexes to their new names. Idempotent, so it runs on every pass that finds the
 * table under its new name, not only in the one that renamed it: a pass that died between the `ALTER TABLE` and these
 * renames leaves old-named indexes that nothing else would ever pick up. An index that is already under its new name, or
 * was never there, is left alone, and the provisioner creates whichever is missing.
 */
const renameIndexes = async (exec: SqlCtxExec, dialect: SqlDialect, source: string, tableName: string, definition: TableDefinition): Promise<void> => {
    for (const spec of globalTableIndexSpecs(tableName, definition, dialect)) {
        const oldName = `${source}${spec.name.slice(tableName.length)}`;

        // The engine's own lookup decides what a name matches: Postgres cuts a name past 63 bytes the way the DDL cut it, and
        // MySQL compares names by collation, so a JS comparison against the catalog's spelling would miss both.
        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
        if ((await indexState(exec, dialect, tableName, oldName)) === "absent" || (await indexState(exec, dialect, tableName, spec.name)) !== "absent") {
            continue;
        }

        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
        await renameIndex(exec, dialect, tableName, oldName, spec.name);
    }
};

/**
 * Carry the index a `.unique()` column synthesizes to the column's new name, on Postgres and MySQL (SQLite's index ledger
 * sweeps the old one). Its name embeds the column, and an index left under the old name still holds that name: a later
 * column declared under it would find "its" index present and be left without a constraint. Runs on every pass that has the
 * hint, so a database renamed before this existed, which holds the index under both names, is cleaned up too.
 */
const renameUniqueIndex = async (
    exec: SqlCtxExec,
    dialect: SqlDialect,
    tableName: string,
    column: string,
    source: string,
    definition: TableDefinition,
): Promise<void> => {
    const newName = `${tableName}_unique_${column}`;
    // A declared index may be called `unique_<old column>`, and then the name is its own.
    const declared = new Set(definition.indexes.map((index) => `${tableName}_${index.name}`));
    const oldNames = [tableName, definition.renamedFromTable]
        .filter((name) => name !== undefined)
        .map((name) => `${name}_unique_${source}`)
        .filter((name) => !declared.has(name));

    for (const oldName of oldNames) {
        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
        if ((await indexState(exec, dialect, tableName, oldName)) === "absent" || (await isOneIndexName(exec, dialect, tableName, oldName, newName))) {
            continue;
        }

        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
        const state = await indexState(exec, dialect, tableName, newName);

        if (state === "absent") {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
            await renameIndex(exec, dialect, tableName, oldName, newName);
        } else if (state === "valid") {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
            await dropIndexIfExists(exec, dialect, tableName, oldName);
        }
    }
};

/** Whether `tableName` holds at least one row. Soft-deleted rows count: they are data. */
const hasRows = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string): Promise<boolean> => {
    const rows = await queryAll(exec, dialect, sql`SELECT 1 AS present FROM ${sql.identifier(tableName)} LIMIT 1`);

    return rows.length > 0;
};

/**
 * Drop a table the caller has just found empty, with the ledger rows that vouch for its indexes (SQLite keeps them in a
 * ledger of its own). A drop the database refuses (another table's foreign key points at it) is reported as the refusal
 * of the rename, naming both tables, since nothing was changed.
 */
const refuseDrop = (error: unknown, tableName: string, source: string, target: string, what = "dropped"): never => {
    const cause = error instanceof Error ? error.message : String(error);

    return refuse(
        `table "${target}" is declared .renamedFrom("${source}"), the database holds both and "${tableName}" is empty, but it could not be ${what} (${cause}). Nothing was changed; drop "${tableName}" yourself, or move "${source}"'s rows by hand.`,
    );
};

/** The ledger rows that vouch for a dropped SQLite table's indexes; empty when the database predates the ledger. */
const ledgerCleanup = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string): Promise<SQL[]> =>
    dialect.name === "sqlite" && (await tableExists(exec, dialect, INDEX_LEDGER_TABLE))
        ? [sql`DELETE FROM ${sql.identifier(INDEX_LEDGER_TABLE)} WHERE "table_name" = ${tableName} COLLATE NOCASE`]
        : [];

/** A row-holding table is what the guards below refuse to drop; this is its refusal. */
const refusePopulated = (tableName: string, source: string, target: string): never =>
    refuse(
        `table "${target}" is declared .renamedFrom("${source}"), the database holds both, and "${tableName}" gained rows after it was found empty (a worker of the other release wrote to it). Nothing was dropped; move one table's rows into the other by hand, then drop the emptied one.`,
    );

/**
 * SQLite has no conditional `DROP`, and a batch cannot read between its statements. This one raises `integer overflow`
 * when the table holds a row, which aborts the batch, and so rolls back, before the drop is reached. The overflow sits in a
 * `CASE` branch so SQLite does not evaluate it for an empty table.
 */
const sqliteEmptinessGuard = (tableName: string): SQL =>
    sql`SELECT CASE WHEN EXISTS (SELECT 1 FROM ${sql.identifier(tableName)}) THEN abs(-9223372036854775808) ELSE 0 END`;

/**
 * Drop `tableName`, then run `trailing`, only if the table still holds no row at the moment of the drop. The emptiness
 * the caller probed earlier is not enough: a worker of the other release can insert between that probe and the drop, and
 * a plain `DROP TABLE` then discards the row without a trace. A table that turns out populated throws, with nothing dropped.
 *
 * - SQLite: one `batch` (D1's ordered transaction) opening with {@link sqliteEmptinessGuard}; a write from another
 *   connection cannot interleave inside it.
 * - Postgres: a transaction that takes `ACCESS EXCLUSIVE` on the table first and reads it second. An insert that committed
 *   earlier is seen; one that comes later waits for the lock, and once the transaction commits it resolves the name again
 *   and writes to whichever table holds it then, so it is not discarded.
 * - MySQL: DDL commits implicitly and a transaction holds nothing, so `LOCK TABLES … WRITE` on a pinned connection stands
 *   in for the lock. `trailing` runs after `UNLOCK TABLES`, because a connection holding table locks may touch only those
 *   tables. A write that lands between the unlock and the rename touches a table that no longer exists. A server or
 *   account that refuses `LOCK TABLES` (it needs the LOCK TABLES privilege) gets the look-again below instead of a refusal.
 * - An exec without those primitives (a single MySQL connection, a Postgres client without `transaction`, a SQLite exec
 *   without `batch`) can only look again right before the drop. That narrows the window and does not close it; no engine
 *   call can from outside a transaction.
 */
const dropWhileEmpty = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string, trailing: SQL[]): Promise<void> => {
    const table = sql.identifier(tableName);
    const drop = sql`DROP TABLE IF EXISTS ${table}`;
    const cleanup = await ledgerCleanup(exec, dialect, tableName);
    const ensureEmpty = async (target: SqlCtxExec): Promise<void> => {
        if (await hasRows(target, dialect, tableName)) {
            throw new LunoraError("VALIDATION_ERROR", `table "${tableName}" holds rows`);
        }
    };
    const inOrder = async (target: SqlCtxExec, statements: SQL[]): Promise<void> => {
        for (const statement of statements) {
            // eslint-disable-next-line no-await-in-loop -- DDL runs in order on the one connection.
            await queryRun(target, dialect, statement);
        }
    };

    if (dialect.name === "sqlite" && exec.batch !== undefined) {
        await exec.batch([sqliteEmptinessGuard(tableName), drop, ...cleanup, ...trailing].map((statement) => dialect.render(statement)));

        return;
    }

    if (dialect.name === "postgres" && exec.transaction !== undefined) {
        await exec.transaction(async (tx) => {
            await queryRun(tx, dialect, sql`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
            await ensureEmpty(tx);
            await inOrder(tx, [drop, ...cleanup, ...trailing]);
        });

        return;
    }

    if (dialect.name === "mysql" && exec.transaction !== undefined) {
        const hold = { locked: false };

        try {
            await exec.transaction(async (tx) => {
                await queryRun(tx, dialect, sql`LOCK TABLES ${table} WRITE`);
                hold.locked = true;

                try {
                    await ensureEmpty(tx);
                    await queryRun(tx, dialect, drop);
                } finally {
                    // The pinned connection goes back to the pool: it must not take a lock with it.
                    await queryRun(tx, dialect, sql`UNLOCK TABLES`);
                }
            });
            await inOrder(exec, [...cleanup, ...trailing]);

            return;
        } catch (error) {
            // Before the lock is held nothing was decided: a pool-less connection rejects the transaction, and an account
            // without the privilege rejects the lock. Past it, the failure is the drop's, or the table's rows.
            if (hold.locked) {
                throw error;
            }
        }
    }

    await ensureEmpty(exec);
    await inOrder(exec, [drop, ...cleanup, ...trailing]);
};

/** Whether the dialect's guarded drop also carries the statements that follow it, so they commit or roll back with it. */
const dropIsAtomic = (exec: SqlCtxExec, dialect: SqlDialect): boolean =>
    (dialect.name === "sqlite" && exec.batch !== undefined) || (dialect.name === "postgres" && exec.transaction !== undefined);

const dropEmptyTable = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string, source: string, target: string): Promise<void> => {
    try {
        await dropWhileEmpty(exec, dialect, tableName, []);
    } catch (error) {
        // Gone already is the state wanted: another isolate's pass may have dropped it between the probe and here.
        if (!(await tableExists(exec, dialect, tableName).catch(() => true))) {
            return;
        }

        if (await hasRows(exec, dialect, tableName).catch(() => false)) {
            refusePopulated(tableName, source, target);
        }

        refuseDrop(error, tableName, source, target);
    }
};

/**
 * Drop the empty `tableName` and rename the populated `source` onto it as one unit. Two isolates that cold-start together
 * both probe "source has rows, target is empty"; run apart, the slower one's drop lands after the faster one's rename and
 * drops the populated table. Together, the loser's guard finds the table populated (or its rename fails because the source
 * is gone) and nothing is dropped, which is then read as the other isolate having finished the rename. Where
 * {@link dropWhileEmpty} cannot make the rename part of the drop (MySQL commits DDL implicitly), the rename follows it and
 * a rename that finds the work done is accepted.
 */
const replaceEmptyTable = async (exec: SqlCtxExec, dialect: SqlDialect, source: string, tableName: string): Promise<void> => {
    const rename = sql`ALTER TABLE ${sql.identifier(source)} RENAME TO ${sql.identifier(tableName)}`;
    const landed = async (): Promise<boolean> => !(await tableExists(exec, dialect, source)) && (await tableExists(exec, dialect, tableName));
    let renamed = dropIsAtomic(exec, dialect);

    try {
        await dropWhileEmpty(exec, dialect, tableName, renamed ? [rename] : []);
    } catch (error) {
        // A probe that cannot answer leaves the outcome unknown, so the unit's own failure is what surfaces.
        if (await landed().catch(() => false)) {
            return;
        }

        if (await hasRows(exec, dialect, tableName).catch(() => false)) {
            refusePopulated(tableName, source, tableName);
        }

        if (await tableExists(exec, dialect, tableName).catch(() => true)) {
            refuseDrop(error, tableName, source, tableName, `replaced by "${source}"`);
        }

        // The empty table is gone, dropped by another isolate: the rename is all that is left, and the unit did not run it.
        renamed = false;
    }

    if (!renamed) {
        await renameStatement(exec, dialect, rename, landed, `table "${source}" to "${tableName}"`);
    }
};

const renameTable = async (exec: SqlCtxExec, dialect: SqlDialect, source: string, tableName: string, definition: TableDefinition): Promise<void> => {
    if (!(await tableExists(exec, dialect, source))) {
        if (await tableExists(exec, dialect, tableName)) {
            await (dialect.name === "sqlite"
                ? dropStrandedIndexes(exec, dialect, source, tableName, definition)
                : renameIndexes(exec, dialect, source, tableName, definition));
        }

        return;
    }

    if (await tableExists(exec, dialect, tableName)) {
        // A pass of the other release (a worker not yet rolled over, or one rolled back) creates the name it knows, empty, beside
        // the one that holds the data. That is not a conflict: the empty side has nothing to lose. Only two populated tables are.
        const [sourceHasRows, targetHasRows] = [await hasRows(exec, dialect, source), await hasRows(exec, dialect, tableName)];

        if (sourceHasRows && targetHasRows) {
            refuse(
                `table "${tableName}" is declared .renamedFrom("${source}"), but the database holds both "${source}" and "${tableName}" and both have rows — renaming would overwrite one of them. Move or drop one of them first.`,
            );
        }

        if (!sourceHasRows) {
            // The new name wins when both are empty, and when the old one is: it is the table this release provisions.
            await dropEmptyTable(exec, dialect, source, source, tableName);

            return;
        }

        await replaceEmptyTable(exec, dialect, source, tableName);
    } else {
        await renameStatement(
            exec,
            dialect,
            sql`ALTER TABLE ${sql.identifier(source)} RENAME TO ${sql.identifier(tableName)}`,
            async () => !(await tableExists(exec, dialect, source)) && (await tableExists(exec, dialect, tableName)),
            `table "${source}" to "${tableName}"`,
        );
    }

    await (dialect.name === "sqlite"
        ? dropStrandedIndexes(exec, dialect, source, tableName, definition)
        : renameIndexes(exec, dialect, source, tableName, definition));
};

/**
 * Whether one stored column of a MySQL table answers to both names, which is a rename that changes only case. The engine
 * folds a column name by the collation of its catalog (`utf8mb3_tolower_ci`), so `Ä` and `ä` are one name there and `a`
 * and `ä` are two; a fold written in code only agrees on ASCII. The catalog compares the two bound names itself.
 */
const isOneMysqlColumn = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string, column: string, source: string): Promise<boolean> => {
    const rows = await queryAll(
        exec,
        dialect,
        sql`SELECT 1 AS present FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ${tableName} AND column_name = ${column} AND column_name = ${source} LIMIT 1`,
    );

    return rows.length > 0;
};

/**
 * A MySQL column renamed only in case (`Title` to `title`). MySQL resolves column names case-insensitively, so the probes
 * below would find the "other" name present whichever spelling the table holds, and refuse the rename as a conflict with
 * itself. The catalog keeps the spelling, so it is what says whether the rename is still to do.
 */
const renameCaseOnlyColumn = async (
    exec: SqlCtxExec,
    dialect: SqlDialect,
    tableName: string,
    column: string,
    source: string,
    previousTable?: string,
): Promise<void> => {
    const stored = async (): Promise<boolean> => {
        const rows = await queryAll(
            exec,
            dialect,
            sql`SELECT column_name AS name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ${tableName}`,
        );

        return rows.some((row) => String(row["name"]) === source);
    };

    if (!(await stored())) {
        return;
    }

    await renameChangelogColumn(exec, dialect, previousTable === undefined ? [tableName] : [tableName, previousTable], column, source);

    await renameStatement(
        exec,
        dialect,
        sql`ALTER TABLE ${sql.identifier(tableName)} RENAME COLUMN ${sql.identifier(source)} TO ${sql.identifier(column)}`,
        async () => !(await stored()),
        `column "${tableName}.${source}" to "${column}"`,
    );
};

const renameColumn = async (
    exec: SqlCtxExec,
    dialect: SqlDialect,
    tableName: string,
    column: string,
    source: string,
    previousTable?: string,
): Promise<void> => {
    if (!(await tableExists(exec, dialect, tableName))) {
        return;
    }

    if (dialect.name === "mysql" && (await isOneMysqlColumn(exec, dialect, tableName, column, source))) {
        await renameCaseOnlyColumn(exec, dialect, tableName, column, source, previousTable);

        return;
    }

    if (!(await probeColumns(exec, dialect, tableName, [source]))) {
        return;
    }

    if (await probeColumns(exec, dialect, tableName, [column])) {
        // The two probes are two reads: another isolate's rename landing between them shows both names of what is one column.
        if (!(await probeColumns(exec, dialect, tableName, [source]))) {
            return;
        }

        refuse(
            `column "${tableName}.${column}" is declared .renamedFrom("${source}"), but the table holds both "${source}" and "${column}" — renaming would overwrite "${column}". Copy or drop one of them first.`,
        );
    }

    // Before the column moves: a pass that dies between the two still finds the old column, and runs both again.
    await renameChangelogColumn(exec, dialect, previousTable === undefined ? [tableName] : [tableName, previousTable], column, source);

    await renameStatement(
        exec,
        dialect,
        sql`ALTER TABLE ${sql.identifier(tableName)} RENAME COLUMN ${sql.identifier(source)} TO ${sql.identifier(column)}`,
        async () => (await probeColumns(exec, dialect, tableName, [column])) && !(await probeColumns(exec, dialect, tableName, [source])),
        `column "${tableName}.${source}" to "${column}"`,
    );
};

/**
 * Apply every declared rename of a `.global()` table, table first so its columns are looked up under the new name. Costs
 * nothing, not one query, for a schema that declares none.
 */
const applyGlobalRenames = async (exec: SqlCtxExec, schema: SchemaLike, dialect: SqlDialect, database: string = DEFAULT_GLOBAL_DATABASE): Promise<void> => {
    for (const [tableName, definition] of Object.entries(schema.tables)) {
        if (!holdsGlobalRows(definition, database)) {
            continue;
        }

        const columns = declaredColumnRenames(definition);

        if (definition.renamedFromTable === undefined && columns.length === 0) {
            continue;
        }

        if (definition.renamedFromTable !== undefined) {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
            await renameTable(exec, dialect, definition.renamedFromTable, tableName, definition);
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
            await renameChangelogTable(exec, dialect, definition.renamedFromTable, tableName);
        }

        for (const [column, source] of columns) {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
            await renameColumn(exec, dialect, tableName, column, source, definition.renamedFromTable);

            if (dialect.name !== "sqlite") {
                // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
                await renameUniqueIndex(exec, dialect, tableName, column, source, definition);
            }
        }
    }
};

export default applyGlobalRenames;
