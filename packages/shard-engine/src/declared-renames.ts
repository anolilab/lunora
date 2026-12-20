/**
 * In-place renames of Durable Object tables and columns the schema DECLARES (`.renamedFrom("old")`).
 *
 * `runShardMigrations` creates a table from its name, so without this pass a renamed table is created empty beside the
 * old one, and a renamed column reads as a new field on rows that still store the old key. Runs before the table pass,
 * once per cold start, and costs nothing — not one query — for a schema that declares no rename.
 *
 * Only declared renames are acted on, and each is idempotent, so a hint left in the schema after the rename ran is inert.
 *
 * A table: the old table gone and the new one present means it already moved (`ALTER TABLE … RENAME TO`, which keeps the
 * rows; the framework indexes are dropped and the table pass recreates them under the new name, since an index's
 * physical name embeds the table's).
 *
 * A column: rows hold their fields as JSON, so the old key is rewritten to the new one in every row (and in the
 * `__originals__` blob that holds a projected field's original value). That is O(rows) once, and a marker row makes
 * every later cold start a single primary-key probe.
 *
 * Both names present is refused, never merged. Neither case falls back to dropping the old name and adding the new.
 */

import { LunoraError } from "@lunora/errors";
import { sql as dsql } from "drizzle-orm";

import type { SchemaLike, SqlExec } from "./ctx-db";
import { runDrizzle } from "./do-exec";
import { BY_CREATION_INDEX_SUFFIX, DOC_COLUMN, DOC_ORIGINALS_KEY, INDEX_LEDGER_TABLE, TTL_INDEX_SUFFIX } from "./do-sql";
import declaredColumnRenames from "./renames";

/** Reserved table recording the column renames already applied. Auto-hidden from the data browser by the `__lunora` prefix. */
const RENAME_MARKER_TABLE = "__lunora_declared_renames";

/** `$."a"` — the JSON path of a top-level key. The names are bare identifiers, so quoting is for the grammar, not for safety. */
const keyPath = (key: string): string => `$."${key}"`;

const originalsPath = (key: string): string => `$."${DOC_ORIGINALS_KEY}"."${key}"`;

/** Whether an index of `tableName` has the name and SQL a framework-created one has; how a database without a ledger tells ours from a hand-made one. */
type LooksFrameworkCreated = (tableName: string, indexName: string, statement: null | string) => boolean;

const refuse = (message: string): never => {
    throw new LunoraError("VALIDATION_ERROR", message);
};

const tableExists = (sql: SqlExec, tableName: string): boolean =>
    runDrizzle(sql, dsql`SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = ${tableName} COLLATE NOCASE`).toArray().length > 0;

/**
 * Drop the indexes the framework created for a table that was just renamed, and the ledger rows that vouch for them. An
 * index's physical name embeds the table name, SQLite has no `RENAME INDEX`, and the table pass that follows recreates
 * every declared one under the new name.
 */
const dropRenamedTableIndexes = (sql: SqlExec, source: string, tableName: string, looksFrameworkCreated: LooksFrameworkCreated): void => {
    const drop = (name: string): void => {
        runDrizzle(sql, dsql`DROP INDEX IF EXISTS ${dsql.identifier(name)}`);
    };

    // Neither is in the ledger: the default-order and TTL indexes are created by name, not recorded.
    drop(`${source}${BY_CREATION_INDEX_SUFFIX}`);
    drop(`${source}${TTL_INDEX_SUFFIX}`);

    if (!tableExists(sql, INDEX_LEDGER_TABLE)) {
        // A database that predates the ledger adopts, on this same pass, only indexes named after the new table, so the
        // ones still carrying the old name would be left taxing every write, or enforcing a `.unique()` removed later.
        const held = runDrizzle<{ name: string; sql: null | string }>(
            sql,
            dsql`SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ${tableName} COLLATE NOCASE`,
        ).toArray();

        for (const { name, sql: statement } of held) {
            if (looksFrameworkCreated(source, name, statement)) {
                drop(name);
            }
        }

        return;
    }

    const owned = runDrizzle<{ name: string }>(
        sql,
        dsql`SELECT name FROM ${dsql.identifier(INDEX_LEDGER_TABLE)} WHERE table_name = ${source} COLLATE NOCASE`,
    ).toArray();

    for (const { name } of owned) {
        drop(name);
        runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(INDEX_LEDGER_TABLE)} WHERE name = ${name}`);
    }
};

const renameTable = (sql: SqlExec, source: string, tableName: string, looksFrameworkCreated: LooksFrameworkCreated): void => {
    if (!tableExists(sql, source)) {
        return;
    }

    if (tableExists(sql, tableName)) {
        refuse(
            `table "${tableName}" is declared .renamedFrom("${source}"), but the database holds both "${source}" and "${tableName}" — renaming would overwrite one of them. Move or drop "${tableName}" first.`,
        );
    }

    runDrizzle(sql, dsql`ALTER TABLE ${dsql.identifier(source)} RENAME TO ${dsql.identifier(tableName)}`);
    dropRenamedTableIndexes(sql, source, tableName, looksFrameworkCreated);
};

const hasKey = (sql: SqlExec, tableName: string, path: string, other?: string): boolean => {
    const extra = other === undefined ? dsql`` : dsql` AND json_type(${dsql.raw(DOC_COLUMN)}, ${other}) IS NOT NULL`;

    return (
        runDrizzle(
            sql,
            dsql`SELECT 1 AS present FROM ${dsql.identifier(tableName)} WHERE json_type(${dsql.raw(DOC_COLUMN)}, ${path}) IS NOT NULL${extra} LIMIT 1`,
        ).toArray().length > 0
    );
};

const renameColumn = (sql: SqlExec, tableName: string, column: string, source: string): void => {
    const marker = `column:${tableName}:${source}>${column}`;

    runDrizzle(sql, dsql`CREATE TABLE IF NOT EXISTS ${dsql.identifier(RENAME_MARKER_TABLE)} (key TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`);

    if (runDrizzle(sql, dsql`SELECT 1 AS done FROM ${dsql.identifier(RENAME_MARKER_TABLE)} WHERE key = ${marker}`).toArray().length > 0) {
        return;
    }

    if (tableExists(sql, tableName) && hasKey(sql, tableName, keyPath(source))) {
        if (hasKey(sql, tableName, keyPath(source), keyPath(column))) {
            refuse(
                `column "${tableName}.${column}" is declared .renamedFrom("${source}"), but some rows hold both "${source}" and "${column}" — renaming would overwrite "${column}". Copy or drop one of them first.`,
            );
        }

        const doc = dsql.raw(DOC_COLUMN);
        const table = dsql.identifier(tableName);

        // A projected field keeps its original value beside the scalar the indexes read; it moves with the field.
        runDrizzle(
            sql,
            dsql`UPDATE ${table} SET ${doc} = json_remove(json_set(${doc}, ${originalsPath(column)}, ${doc} -> ${originalsPath(source)}), ${originalsPath(source)}) WHERE json_type(${doc}, ${originalsPath(source)}) IS NOT NULL`,
        );
        runDrizzle(
            sql,
            dsql`UPDATE ${table} SET ${doc} = json_remove(json_set(${doc}, ${keyPath(column)}, ${doc} -> ${keyPath(source)}), ${keyPath(source)}) WHERE json_type(${doc}, ${keyPath(source)}) IS NOT NULL`,
        );
    }

    runDrizzle(sql, dsql`INSERT OR IGNORE INTO ${dsql.identifier(RENAME_MARKER_TABLE)} (key, applied_at) VALUES (${marker}, ${Date.now()})`);
    // The opposite rename is no longer done once this one has run, so renaming back and forth is not skipped as "applied".
    runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(RENAME_MARKER_TABLE)} WHERE key = ${`column:${tableName}:${column}>${source}`}`);
};

/** Apply every declared rename of a Durable Object table, the table first so its columns are rewritten under the new name. */
const applyShardRenames = (
    sql: SqlExec,
    tables: ReadonlyArray<readonly [string, SchemaLike["tables"][string]]>,
    looksFrameworkCreated: LooksFrameworkCreated,
): void => {
    for (const [tableName, definition] of tables) {
        if (definition.renamedFromTable !== undefined) {
            renameTable(sql, definition.renamedFromTable, tableName, looksFrameworkCreated);
        }

        for (const [column, source] of declaredColumnRenames(definition)) {
            renameColumn(sql, tableName, column, source);
        }
    }
};

export { applyShardRenames, RENAME_MARKER_TABLE };
