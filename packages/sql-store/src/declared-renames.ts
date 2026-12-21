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
 */

import { LunoraError } from "@lunora/errors";
import type { SchemaLike } from "@lunora/shard-engine";
import { declaredColumnRenames } from "@lunora/shard-engine";
import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";

import { foldIdentifier } from "../../../shared/sql-identifier";
import asSql from "./as-sql";
import { probeColumns } from "./column-provisioning";
import { globalTableIndexSpecs, INDEX_LEDGER_TABLE } from "./ctx-db-migrations";
import type { SqlDialect } from "./dialect-types";
import type { SqlCtxExec } from "./sql-exec";
import { indexState, queryAll, queryRun } from "./sql-exec";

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

        if (dialect.name === "postgres") {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
            await queryRun(exec, dialect, sql`ALTER INDEX IF EXISTS ${sql.identifier(oldName)} RENAME TO ${sql.identifier(spec.name)}`);
        } else {
            try {
                // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
                await queryRun(
                    exec,
                    dialect,
                    sql`ALTER TABLE ${sql.identifier(tableName)} RENAME INDEX ${sql.identifier(oldName)} TO ${sql.identifier(spec.name)}`,
                );
            } catch {
                // MySQL before 8.0 has no `RENAME INDEX`; the provisioner creates the missing one.
            }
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

const dropEmptyTable = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string, source: string, target: string): Promise<void> => {
    try {
        // `IF EXISTS`: another isolate's pass may have dropped it between the probe and here, which is the state wanted.
        await queryRun(exec, dialect, sql`DROP TABLE IF EXISTS ${sql.identifier(tableName)}`);
    } catch (error) {
        refuseDrop(error, tableName, source, target);
    }

    for (const cleanup of await ledgerCleanup(exec, dialect, tableName)) {
        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
        await queryRun(exec, dialect, cleanup);
    }
};

/**
 * Drop the empty `tableName` and rename the populated `source` onto it as one unit. Two isolates that cold-start together
 * both probe "source has rows, target is empty"; run apart, the slower one's drop lands after the faster one's rename and
 * drops the populated table. Together, the loser's rename fails (the source is gone) and takes its drop back with it, and
 * the failure is then read as the other isolate having finished the rename. SQLite runs the unit as the exec's `batch` (D1's
 * ordered transaction) and Postgres in a transaction. MySQL commits DDL implicitly, so there, and on an exec with neither,
 * the source is probed again right before the drop, which narrows the window and does not close it.
 */
const replaceEmptyTable = async (exec: SqlCtxExec, dialect: SqlDialect, source: string, tableName: string): Promise<void> => {
    const rename = sql`ALTER TABLE ${sql.identifier(source)} RENAME TO ${sql.identifier(tableName)}`;
    const landed = async (): Promise<boolean> => !(await tableExists(exec, dialect, source)) && (await tableExists(exec, dialect, tableName));
    const unit = [sql`DROP TABLE ${sql.identifier(tableName)}`, ...(await ledgerCleanup(exec, dialect, tableName)), rename];
    const batch = dialect.name === "sqlite" ? exec.batch : undefined;
    const transaction = dialect.name === "postgres" ? exec.transaction : undefined;

    if (batch === undefined && transaction === undefined) {
        if (!(await tableExists(exec, dialect, source))) {
            return;
        }

        await dropEmptyTable(exec, dialect, tableName, source, tableName);
        await renameStatement(exec, dialect, rename, landed, `table "${source}" to "${tableName}"`);

        return;
    }

    try {
        await (batch === undefined
            ? transaction?.call(exec, async (tx) => {
                  for (const statement of unit) {
                      // eslint-disable-next-line no-await-in-loop -- DDL runs in order inside the one transaction.
                      await queryRun(tx, dialect, statement);
                  }
              })
            : batch.call(
                  exec,
                  unit.map((statement) => dialect.render(statement)),
              ));
    } catch (error) {
        // A probe that cannot answer leaves the outcome unknown, so the unit's own failure is what surfaces.
        if (await landed().catch(() => false)) {
            return;
        }

        refuseDrop(error, tableName, source, tableName, `replaced by "${source}"`);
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
 * A MySQL column renamed only in case (`Title` to `title`). MySQL resolves column names case-insensitively, so the probes
 * below would find the "other" name present whichever spelling the table holds, and refuse the rename as a conflict with
 * itself. The catalog keeps the spelling, so it is what says whether the rename is still to do.
 */
const renameCaseOnlyColumn = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string, column: string, source: string): Promise<void> => {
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

    await renameStatement(
        exec,
        dialect,
        sql`ALTER TABLE ${sql.identifier(tableName)} RENAME COLUMN ${sql.identifier(source)} TO ${sql.identifier(column)}`,
        async () => !(await stored()),
        `column "${tableName}.${source}" to "${column}"`,
    );
};

const renameColumn = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string, column: string, source: string): Promise<void> => {
    if (!(await tableExists(exec, dialect, tableName))) {
        return;
    }

    if (dialect.name === "mysql" && foldIdentifier(column) === foldIdentifier(source)) {
        await renameCaseOnlyColumn(exec, dialect, tableName, column, source);

        return;
    }

    if (!(await probeColumns(exec, dialect, tableName, [source]))) {
        return;
    }

    if (await probeColumns(exec, dialect, tableName, [column])) {
        refuse(
            `column "${tableName}.${column}" is declared .renamedFrom("${source}"), but the table holds both "${source}" and "${column}" — renaming would overwrite "${column}". Copy or drop one of them first.`,
        );
    }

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
const applyGlobalRenames = async (exec: SqlCtxExec, schema: SchemaLike, dialect: SqlDialect): Promise<void> => {
    for (const [tableName, definition] of Object.entries(schema.tables)) {
        if (definition.shardMode?.kind !== "global") {
            continue;
        }

        const columns = declaredColumnRenames(definition);

        if (definition.renamedFromTable === undefined && columns.length === 0) {
            continue;
        }

        if (definition.renamedFromTable !== undefined) {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
            await renameTable(exec, dialect, definition.renamedFromTable, tableName, definition);
        }

        for (const [column, source] of columns) {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared connection.
            await renameColumn(exec, dialect, tableName, column, source);
        }
    }
};

export default applyGlobalRenames;
