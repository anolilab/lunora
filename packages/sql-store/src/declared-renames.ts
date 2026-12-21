/**
 * In-place renames of `.global()` tables and columns the schema DECLARES (`.renamedFrom("old")`).
 *
 * `CREATE TABLE IF NOT EXISTS` and the additive column provisioning would otherwise read a renamed name as a new one,
 * create it empty beside the old, and leave every existing row stranded under the old name. This pass runs before them
 * and moves the old name to the new one, so the rows, their indexes and their constraints come along.
 *
 * Only declared renames are acted on, and each is idempotent: the old name gone and the new one present means it already
 * happened (another isolate, a hand-applied migration file, an earlier boot), so a hint left in the schema is inert. Both
 * names present is refused, never merged, and so is an engine that cannot rename in place; neither falls back to a drop
 * and an add.
 */

import { LunoraError } from "@lunora/errors";
import type { SchemaLike } from "@lunora/shard-engine";
import { declaredColumnRenames } from "@lunora/shard-engine";
import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";

import asSql from "./as-sql";
import { probeColumns } from "./column-provisioning";
import { foldIdentifier, globalTableIndexSpecs, INDEX_LEDGER_TABLE } from "./ctx-db-migrations";
import type { SqlDialect } from "./dialect-types";
import type { SqlCtxExec } from "./sql-exec";
import { queryAll, queryRun } from "./sql-exec";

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

/** Carry a renamed Postgres or MySQL table's indexes to their new names; an index that was never there has nothing to rename. */
const renameIndexes = async (exec: SqlCtxExec, dialect: SqlDialect, source: string, tableName: string, definition: TableDefinition): Promise<void> => {
    for (const spec of globalTableIndexSpecs(tableName, definition, dialect)) {
        const oldName = `${source}${spec.name.slice(tableName.length)}`;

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
                // The provisioner creates the missing one.
            }
        }
    }
};

const renameTable = async (exec: SqlCtxExec, dialect: SqlDialect, source: string, tableName: string, definition: TableDefinition): Promise<void> => {
    if (!(await tableExists(exec, dialect, source))) {
        if (dialect.name === "sqlite" && (await tableExists(exec, dialect, tableName))) {
            await dropStrandedIndexes(exec, dialect, source, tableName, definition);
        }

        return;
    }

    if (await tableExists(exec, dialect, tableName)) {
        refuse(
            `table "${tableName}" is declared .renamedFrom("${source}"), but the database holds both "${source}" and "${tableName}" — renaming would overwrite one of them. Move or drop "${tableName}" first.`,
        );
    }

    await renameStatement(
        exec,
        dialect,
        sql`ALTER TABLE ${sql.identifier(source)} RENAME TO ${sql.identifier(tableName)}`,
        async () => !(await tableExists(exec, dialect, source)) && (await tableExists(exec, dialect, tableName)),
        `table "${source}" to "${tableName}"`,
    );

    await (dialect.name === "sqlite"
        ? dropStrandedIndexes(exec, dialect, source, tableName, definition)
        : renameIndexes(exec, dialect, source, tableName, definition));
};

const renameColumn = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string, column: string, source: string): Promise<void> => {
    if (!(await tableExists(exec, dialect, tableName)) || !(await probeColumns(exec, dialect, tableName, [source]))) {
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
