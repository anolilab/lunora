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
 *
 * The retained changelog moves with the data: an entry recorded under the old table name is rewritten to the new one, and
 * the old field key of an entry of a renamed column to the new key. The replay side only knows the previous name each
 * schema declares, so entries left under an older name than that (a chain `A` to `B` to `C`, replayed by a schema that
 * declares only `C` renamed from `B`) could not be applied. Rewriting at each rename keeps every retained entry one hop
 * from the declared name.
 */

import { LunoraError } from "@lunora/errors";
import type { SQL } from "drizzle-orm";
import { sql as dsql } from "drizzle-orm";

import type { SchemaLike, SqlExec } from "./ctx-db";
import { CDC_LOG_TABLE } from "./ctx-db-cdc";
import { VECTOR_SYNC_TABLE } from "./ctx-db-vector-sync";
import { runDrizzle } from "./do-exec";
import { BY_CREATION_INDEX_SUFFIX, DOC_COLUMN, DOC_ORIGINALS_KEY, INDEX_LEDGER_TABLE, looksFrameworkCreated, TTL_INDEX_SUFFIX } from "./do-sql";
import declaredColumnRenames from "./renames";

/** `$."a"` — the JSON path of a top-level key. The names are bare identifiers, so quoting is for the grammar, not for safety. */
const keyPath = (key: string): string => `$."${key}"`;

const originalsPath = (key: string): string => `$."${DOC_ORIGINALS_KEY}"."${key}"`;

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
const dropRenamedTableIndexes = (sql: SqlExec, source: string, tableName: string): void => {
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

/**
 * How many changelog entries one statement rewrites. The log holds up to a million entries by default, and one statement
 * over all of them would hold the Durable Object for as long as it takes to rewrite the table and its `(table, seq)` index.
 */
const CHANGELOG_REWRITE_CHUNK = 10_000;

/**
 * Run `update` over the entries `where` selects, `CHANGELOG_REWRITE_CHUNK` at a time, in `seq` order. Each chunk reads past
 * the last `seq` the previous one covered, so a predicate on the document (which no index answers) is not rescanned from the
 * first entry on every lap. A start that dies midway begins again from the first entry, and finds only what is left.
 */
const rewriteChangelog = (sql: SqlExec, where: SQL, update: SQL): void => {
    const log = dsql.identifier(CDC_LOG_TABLE);
    const seq = dsql.identifier("seq");
    let after = 0;

    for (;;) {
        const chunk = runDrizzle<{ first: null | number; last: null | number }>(
            sql,
            dsql`SELECT min(${seq}) AS first, max(${seq}) AS last FROM (SELECT ${seq} FROM ${log} WHERE ${where} AND ${seq} > ${after} ORDER BY ${seq} LIMIT ${dsql.raw(String(CHANGELOG_REWRITE_CHUNK))})`,
        ).toArray()[0];

        const first = chunk?.first;
        const last = chunk?.last;

        // `min` and `max` of nothing are NULL: no entry is left past `after`.
        if (typeof first !== "number" || typeof last !== "number") {
            return;
        }

        runDrizzle(sql, dsql`UPDATE ${log} SET ${update} WHERE ${where} AND ${seq} BETWEEN ${first} AND ${last}`);

        after = last;
    }
};

/**
 * Move the retained changelog entries of a renamed table onto its new name. Asked on every cold start, whether or not the
 * table itself moved on this one: the lookup is the log's `(table, seq)` index, so a log with nothing left under the old
 * name costs one probe, and entries a release that did not rewrite them left behind are moved on the next start.
 */
const renameChangelogTable = (sql: SqlExec, source: string, tableName: string): void => {
    // A hint naming the table's own name moves nothing, and would match the same entries on every lap.
    if (source === tableName || !tableExists(sql, CDC_LOG_TABLE)) {
        return;
    }

    const table = dsql.identifier("table");

    rewriteChangelog(sql, dsql`${table} = ${source}`, dsql`${table} = ${tableName}`);
};

/**
 * Move the vector sync records of a renamed table onto its new name: under the old one they would read as a table that left
 * the schema and be dropped unsynced. A record the new name already has is the newer write, so it stays.
 */
const renameVectorSyncTable = (sql: SqlExec, source: string, tableName: string): void => {
    if (source === tableName || !tableExists(sql, VECTOR_SYNC_TABLE)) {
        return;
    }

    runDrizzle(sql, dsql`UPDATE OR IGNORE ${dsql.identifier(VECTOR_SYNC_TABLE)} SET table_name = ${tableName} WHERE table_name = ${source}`);
};

/**
 * Move the old key of a renamed column to the new one in the retained changelog entries of its table. Run only where the
 * rows themselves still held the old key: the log can hold up to a million entries, and an unindexed probe of them on every
 * cold start would cost more than the rename it answers. An entry holding both keys is left alone, as the replay refuses it.
 */
const renameChangelogColumn = (sql: SqlExec, tableName: string, column: string, source: string): void => {
    if (!tableExists(sql, CDC_LOG_TABLE)) {
        return;
    }

    const doc = dsql.identifier("doc");
    const table = dsql`${dsql.identifier("table")} = ${tableName} AND ${doc} IS NOT NULL`;
    const oldKeyOnly = dsql`json_type(${doc}, ${keyPath(source)}) IS NOT NULL AND json_type(${doc}, ${keyPath(column)}) IS NULL`;

    // A projected field keeps its original value beside the scalar, in the entry as in the row (a `v.bigint()` is read back
    // from it): moved first, so an entry is never left with the scalar under the new key and the original under the old.
    rewriteChangelog(
        sql,
        dsql`${table} AND ${oldKeyOnly} AND json_type(${doc}, ${originalsPath(source)}) IS NOT NULL`,
        dsql`${doc} = json_remove(json_set(${doc}, ${originalsPath(column)}, ${doc} -> ${originalsPath(source)}), ${originalsPath(source)})`,
    );
    rewriteChangelog(
        sql,
        dsql`${table} AND ${oldKeyOnly}`,
        dsql`${doc} = json_remove(json_set(${doc}, ${keyPath(column)}, ${doc} -> ${keyPath(source)}), ${keyPath(source)})`,
    );
};

const renameTable = (sql: SqlExec, source: string, tableName: string): void => {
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
    dropRenamedTableIndexes(sql, source, tableName);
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

        // First: a start that dies between the two re-runs both, since the rows still hold the old key.
        renameChangelogColumn(sql, tableName, column, source);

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
const applyShardRenames = (sql: SqlExec, tables: ReadonlyArray<readonly [string, SchemaLike["tables"][string]]>): void => {
    for (const [tableName, definition] of tables) {
        if (definition.renamedFromTable !== undefined) {
            renameTable(sql, definition.renamedFromTable, tableName);
            renameChangelogTable(sql, definition.renamedFromTable, tableName);
            renameVectorSyncTable(sql, definition.renamedFromTable, tableName);
        }

        for (const [column, source] of declaredColumnRenames(definition)) {
            renameColumn(sql, tableName, column, source);
        }
    }
};

export default applyShardRenames;
