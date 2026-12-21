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
 * `__originals__` blob that holds a projected field's original value). That is O(rows) once. What says "done" is the
 * data, never a remembered flag: every cold start asks whether any row still holds the old key, so a row an older release
 * wrote under it after the rename (a rollback, then a roll forward) is moved, or refused when it also holds the new key.
 * A partial index over exactly those rows keeps that question a probe instead of a scan.
 *
 * Both names present is refused, never merged. Neither case falls back to dropping the old name and adding the new.
 */

import { LunoraError } from "@lunora/errors";
import type { SQL } from "drizzle-orm";
import { sql as dsql } from "drizzle-orm";

import type { SchemaLike, SqlExec } from "./ctx-db";
import { runDrizzle } from "./do-exec";
import { BY_CREATION_INDEX_SUFFIX, DOC_COLUMN, DOC_ORIGINALS_KEY, INDEX_LEDGER_TABLE, TTL_INDEX_SUFFIX } from "./do-sql";
import declaredColumnRenames from "./renames";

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

/** Prefix of the partial index that answers "does a row still hold this old key?"; `__lunora` keeps it out of the data browser. */
const OLD_KEY_INDEX_PREFIX = "__lunora_oldkey__";

const oldKeyIndexName = (tableName: string, source: string): string => `${OLD_KEY_INDEX_PREFIX}${tableName}__${source}`;

/** A renamed table keeps its indexes under their old names; the column pass that follows recreates these under the new one. */
const dropOldKeyIndexes = (sql: SqlExec, tableName: string): void => {
    const held = runDrizzle<{ name: string }>(
        sql,
        dsql`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ${tableName} COLLATE NOCASE AND substr(name, 1, ${OLD_KEY_INDEX_PREFIX.length}) = ${OLD_KEY_INDEX_PREFIX}`,
    ).toArray();

    for (const { name } of held) {
        runDrizzle(sql, dsql`DROP INDEX IF EXISTS ${dsql.identifier(name)}`);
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
    dropOldKeyIndexes(sql, tableName);
    dropRenamedTableIndexes(sql, source, tableName, looksFrameworkCreated);
};

/**
 * `json_type(<doc>, '$."key"') IS NOT NULL` with the path as a literal: SQLite matches a partial index to a query only when
 * the query repeats the index's expression, and a bound parameter never matches. The names are bare identifiers, so the
 * quote doubling is for the grammar, not for safety.
 */
const keyPresent = (key: string): SQL => dsql`json_type(${dsql.raw(DOC_COLUMN)}, ${dsql.raw(`'${keyPath(key).replaceAll("'", "''")}'`)}) IS NOT NULL`;

const hasKey = (sql: SqlExec, tableName: string, key: string, other?: string): boolean => {
    const extra = other === undefined ? dsql`` : dsql` AND json_type(${dsql.raw(DOC_COLUMN)}, ${keyPath(other)}) IS NOT NULL`;

    return runDrizzle(sql, dsql`SELECT 1 AS present FROM ${dsql.identifier(tableName)} WHERE ${keyPresent(key)}${extra} LIMIT 1`).toArray().length > 0;
};

/**
 * Index the rows that hold `source`, so the next cold start's probe reads an empty index instead of every row. Best
 * effort: the rename never depends on it, and a failure leaves the probe a scan of the table.
 */
const ensureOldKeyIndex = (sql: SqlExec, tableName: string, source: string): void => {
    try {
        runDrizzle(
            sql,
            dsql`CREATE INDEX IF NOT EXISTS ${dsql.identifier(oldKeyIndexName(tableName, source))} ON ${dsql.identifier(tableName)} (id) WHERE ${keyPresent(source)}`,
        );
    } catch {
        // Without the index the probe is a scan of the table, which is slower and still correct.
    }
};

const renameColumn = (sql: SqlExec, tableName: string, column: string, source: string): void => {
    if (!tableExists(sql, tableName)) {
        return;
    }

    // `column` is a live key again if it was once the old key of the opposite rename, which makes that index a full one.
    runDrizzle(sql, dsql`DROP INDEX IF EXISTS ${dsql.identifier(oldKeyIndexName(tableName, column))}`);

    if (hasKey(sql, tableName, source)) {
        if (hasKey(sql, tableName, source, column)) {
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
            dsql`UPDATE ${table} SET ${doc} = json_remove(json_set(${doc}, ${keyPath(column)}, ${doc} -> ${keyPath(source)}), ${keyPath(source)}) WHERE ${keyPresent(source)}`,
        );
    }

    ensureOldKeyIndex(sql, tableName, source);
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

export default applyShardRenames;
