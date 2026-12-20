/**
 * Pure-logic diffing for `lunora migrate generate`.
 *
 * Given two `SchemaSnapshot`s (the previous one persisted at
 * `lunora/migrations/.snapshot.json`, and the current one parsed live from
 * `lunora/schema.ts`), compute the SQL needed to bring D1 from the previous
 * shape to the new one.
 *
 * Only **global** tables go through here — sharded / root tables live in
 * per-DO SQLite and don't need a migration runner.
 *
 * Supported diffs in v0.1: CREATE TABLE (new table appears), DROP TABLE (table
 * removed), ALTER TABLE … ADD COLUMN (column added), CREATE INDEX (index added),
 * and DROP INDEX (index removed).
 *
 * Renames are supported only when the schema DECLARES them (`.renamedFrom("old")` on a
 * table or a column). A removed name next to an added one with no declaration stays a
 * drop plus an add: the generator never pairs them by similarity, because a wrong guess
 * drops data.
 *
 * Explicitly unsupported in v0.1 (documented as v0.2): column
 * type change, column removal (SQLite has no DROP COLUMN before 3.35; even with
 * it, we'd rather make the user opt in explicitly because it's destructive),
 * and index rename.
 *
 * Any unsupported delta is surfaced via {@link SchemaDiff.unsupported} so the
 * caller can write a comment block into the migration file.
 *
 * The physical D1 dialect (column affinities, framework columns, index naming,
 * identifier quoting) is NOT re-derived here — it's imported from the canonical
 * `@lunora/d1/dialect`, the same source the runtime's `runD1GlobalTableMigrations`
 * uses, so a generated migration is byte-identical to what the runtime would
 * auto-provision.
 */
import type { FieldSnapshot } from "@lunora/codegen";
import {
    columnRef,
    frameworkColumnDdl,
    MAX_D1_TABLE_COLUMNS,
    OCC_VERSION_COLUMN,
    physicalIndexName,
    quoteIdentifier,
    sqlAffinityForKind,
} from "@lunora/d1/dialect";
import { LunoraError } from "@lunora/errors";

import { ALLOW_DESTRUCTIVE_MARKER } from "../../../../shared/allow-destructive-marker";

/** Compact snapshot of a single global table — what we persist + diff. */
interface TableSnapshot {
    columns: Record<string, ColumnSnapshot>;
    indexes: Record<string, IndexSnapshot>;
    /** Table name (also the JSON key — duplicated for ease of iteration). */
    name: string;
    /** `.renamedFrom("old")` — the table was stored as this before. Absent when the table declares no rename. */
    renamedFrom?: string;
}

interface ColumnSnapshot {
    /**
     * The column's full validator shape — the SAME {@link FieldSnapshot} the
     * deploy gate diffs (`shared/schema-snapshot.ts`), not a second parallel
     * format.
     *
     * `sqlType` alone is lossy: `bigint`, `array`, `record`, `id`, `literal` and
     * `string` all map to the TEXT affinity, so `v.string()` → `v.bigint()` was
     * byte-identical here and `migrate generate` answered "no schema changes
     * detected" for a change `lunora prepare` blocks as breaking.
     *
     * Optional so a `.snapshot.json` written before this existed still parses —
     * it simply gets no deep check until the next generate rewrites it.
     */
    field?: FieldSnapshot;
    /** True when the column accepts NULL (validator wrapped in v.optional). */
    nullable: boolean;
    /** `.renamedFrom("old")` — the column was stored as this before. Absent when the column declares no rename. */
    renamedFrom?: string;
    /** SQLite type affinity, derived from the validator. */
    sqlType: "BLOB" | "INTEGER" | "REAL" | "TEXT";
}

interface IndexSnapshot {
    fields: ReadonlyArray<string>;
    name: string;
    unique: boolean;
}

interface SchemaSnapshot {
    tables: Record<string, TableSnapshot>;
    version: 1;
}

interface DiffEntry {
    kind: "addColumn" | "createIndex" | "createTable" | "dropIndex" | "dropTable" | "renameColumn" | "renameTable";
    /** Generated SQL for this delta (already terminated with `;`). */
    sql: string;
    /** Human-readable summary, used in migration headers. */
    summary: string;
}

interface UnsupportedEntry {
    kind: "columnTypeChange" | "dropColumn" | "indexRename";
    /** Human-readable description, embedded as SQL comments. */
    summary: string;
}

interface SchemaDiff {
    /** No-op marker — true when there is genuinely nothing to apply. */
    empty: boolean;
    entries: ReadonlyArray<DiffEntry>;
    unsupported: ReadonlyArray<UnsupportedEntry>;
}

/**
 * Map a Lunora validator kind to a SQLite type affinity — the canonical
 * `@lunora/d1/dialect` mapping. Re-exported under this name because
 * `schema-snapshot.ts` builds the persisted snapshot from it.
 */
const validatorKindToSqlType = (kind: string): ColumnSnapshot["sqlType"] => sqlAffinityForKind(kind);

const renderColumnDefinition = (name: string, column: ColumnSnapshot): string => {
    const parts = [quoteIdentifier(name), column.sqlType];

    if (!column.nullable) {
        parts.push("NOT NULL");
    }

    return parts.join(" ");
};

/**
 * Emit `CREATE TABLE` SQL for a new global table.
 *
 * Refuses a table past D1's column ceiling rather than writing SQL that
 * `lunora migrate up` will reject: the runtime auto-provisioner checks the same
 * number, and a migration file is the worse place to find out — the failure
 * lands later, against a database, with none of the schema context that names
 * which table and field to split.
 */
const renderCreateTable = (table: TableSnapshot): string => {
    const columns = Object.entries(table.columns).map(([columnName, column]) => `    ${renderColumnDefinition(columnName, column)}`);
    // The runtime auto-provisioner adds an optimistic-concurrency row version
    // alongside the dialect's framework columns, and the guarded-write CAS reads
    // it. Emitting it here too keeps a hand-applied migration file and the
    // auto-provisioner agreeing on both the physical shape and the column budget
    // — off the one shared `OCC_VERSION_COLUMN`, so the name cannot drift.
    const frameworkColumns = [...frameworkColumnDdl(), `${quoteIdentifier(OCC_VERSION_COLUMN)} INTEGER`];
    const total = frameworkColumns.length + columns.length;

    if (total > MAX_D1_TABLE_COLUMNS) {
        throw new LunoraError(
            "VALIDATION_ERROR",
            `table "${table.name}" needs ${String(total)} columns, over D1's ${String(MAX_D1_TABLE_COLUMNS)}-column limit — split the table, or move the extra fields into one object field`,
        );
    }

    const lines = [...frameworkColumns.map((column) => `    ${column}`), ...columns].join(",\n");

    return `CREATE TABLE IF NOT EXISTS ${quoteIdentifier(table.name)} (\n${lines}\n);`;
};

/**
 * `lunora migrate apply` gates a destructive file on `--yes`, not on this marker, so the marker matters only to
 * `MigrationRunner`, when a user splits the file at each `;` into its entries by hand. On the line before the statement,
 * so the split keeps it with its `DROP` rather than handing it to the next statement.
 */
const renderDropTable = (tableName: string): string => `${ALLOW_DESTRUCTIVE_MARKER}\nDROP TABLE IF EXISTS ${quoteIdentifier(tableName)};`;

/**
 * `ALTER TABLE … ADD COLUMN`, always nullable. SQLite rejects `ADD COLUMN … NOT NULL` without a default on a table
 * that already has rows, and D1 is SQLite, so a NOT NULL add fails exactly when it matters. The runtime
 * auto-provisioner makes the same choice (see `alterGlobalTableDrift` in `@lunora/sql-store`), and the declared
 * `notNull` is still enforced on write. Existing rows read the new column as NULL until they are written, so for a
 * required column the statement is followed by a comment that says so and gives the backfill to run. The snapshot
 * records no default value, so the value is left for the author to fill in rather than guessed.
 */
const renderAddColumn = (tableName: string, columnName: string, column: ColumnSnapshot): string => {
    const statement = `ALTER TABLE ${quoteIdentifier(tableName)} ADD COLUMN ${renderColumnDefinition(columnName, { ...column, nullable: true })};`;

    if (column.nullable) {
        return statement;
    }

    return `${statement}\n-- ${quoteIdentifier(tableName)}.${quoteIdentifier(columnName)} is required, so rows written before it read NULL. Backfill them:\n-- UPDATE ${quoteIdentifier(tableName)} SET ${quoteIdentifier(columnName)} = <value> WHERE ${quoteIdentifier(columnName)} IS NULL;`;
};

const renderCreateIndex = (tableName: string, index: IndexSnapshot): string => {
    const fields = index.fields.map((field) => columnRef(field)).join(", ");
    const uniqueClause = index.unique ? "UNIQUE " : "";

    return `CREATE ${uniqueClause}INDEX IF NOT EXISTS ${physicalIndexName(tableName, index.name)} ON ${quoteIdentifier(tableName)} (${fields});`;
};

/** Confirmed for `MigrationRunner` the same way as {@link renderDropTable}. */
const renderDropIndex = (tableName: string, indexName: string): string =>
    `${ALLOW_DESTRUCTIVE_MARKER}\nDROP INDEX IF EXISTS ${physicalIndexName(tableName, indexName)};`;

/**
 * A rename breaks every reader of the old name, so it carries the same confirmation a drop does (see
 * {@link renderDropTable}); the data itself moves in place.
 */
const renderRenameTable = (from: string, to: string): string =>
    `${ALLOW_DESTRUCTIVE_MARKER}\nALTER TABLE ${quoteIdentifier(from)} RENAME TO ${quoteIdentifier(to)};`;

const renderRenameColumn = (tableName: string, from: string, to: string): string =>
    `${ALLOW_DESTRUCTIVE_MARKER}\nALTER TABLE ${quoteIdentifier(tableName)} RENAME COLUMN ${quoteIdentifier(from)} TO ${quoteIdentifier(to)};`;

/**
 * The column's shape with `optional` stripped — that flag is the same fact as
 * {@link ColumnSnapshot.nullable}, which is reported on its own line, so leaving
 * it in would make one nullability edit print twice. `refined` is stripped too: a
 * `.min()`/`.max()` changes no column, so "write SQL manually" has nothing to
 * write — the deploy gate reports what it means for stored values. `undefined` for a snapshot
 * written before the shape was recorded.
 */
const shapeForm = (column: ColumnSnapshot): string | undefined =>
    // `optional: undefined` drops that key from the JSON without moving any
    // other — `JSON.stringify` omits undefined values and a re-assignment keeps
    // the original key position, so the form stays order-stable.
    column.field === undefined ? undefined : JSON.stringify({ ...column.field, optional: undefined, refined: undefined, renamedFrom: undefined });

/** Where the D1 table-rebuild recipe for dropping a `NOT NULL` lives. */
const RELAX_NOT_NULL_DOCS = "https://lunora.sh/docs/concepts/migrations#relaxing-not-null-on-a-d1-table";

/** Surface type/nullability changes on an existing column as unsupported deltas. */
const diffExistingColumn = (tableName: string, columnName: string, old: ColumnSnapshot, column: ColumnSnapshot, unsupported: UnsupportedEntry[]): void => {
    const previousShape = shapeForm(old);
    const shape = shapeForm(column);

    if (old.sqlType !== column.sqlType) {
        unsupported.push({
            kind: "columnTypeChange",
            summary: `column type change on ${tableName}.${columnName}: ${old.sqlType} → ${column.sqlType} (write SQL manually)`,
        });
    } else if (previousShape !== undefined && shape !== undefined && previousShape !== shape) {
        // Same affinity, different validator — the case a `{nullable, sqlType}`
        // snapshot could not see at all.
        const detail =
            old.field?.kind === column.field?.kind
                ? `${String(column.field?.kind)} shape/constraints changed`
                : `${String(old.field?.kind)} → ${String(column.field?.kind)}`;

        unsupported.push({
            kind: "columnTypeChange",
            summary: `column type change on ${tableName}.${columnName}: ${detail} (write SQL manually)`,
        });
    }

    if (old.nullable !== column.nullable) {
        // SQLite cannot drop a column constraint in place, so relaxing one means a
        // table rebuild; the guide carries the recipe.
        const remedy = column.nullable ? `rebuild the table — ${RELAX_NOT_NULL_DOCS}` : "write SQL manually";

        unsupported.push({
            kind: "columnTypeChange",
            summary: `nullability change on ${tableName}.${columnName}: ${
                old.nullable ? "NULL" : "NOT NULL"
            } → ${column.nullable ? "NULL" : "NOT NULL"} (${remedy})`,
        });
    }
};

/**
 * The declared column renames that apply to a table, as new name → previous name. A hint counts only when the previous
 * snapshot holds the old column and the schema no longer declares it, so a hint left behind after the rename ran, or
 * one naming a column that never existed, matches nothing and stays inert.
 */
const resolveColumnRenames = (tableName: string, previous: Record<string, ColumnSnapshot>, next: Record<string, ColumnSnapshot>): Map<string, string> => {
    const renames = new Map<string, string>();

    for (const [columnName, column] of Object.entries(next)) {
        const source = column.renamedFrom;

        if (source === undefined || source === columnName || previous[source] === undefined || next[source] !== undefined) {
            continue;
        }

        if (previous[columnName] !== undefined) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `column "${tableName}.${columnName}" is declared .renamedFrom("${source}"), but the previous snapshot holds both "${source}" and "${columnName}" — renaming would overwrite "${columnName}". Drop or rename it first.`,
            );
        }

        renames.set(columnName, source);
    }

    return renames;
};

const diffColumns = (
    tableName: string,
    previous: Record<string, ColumnSnapshot>,
    next: Record<string, ColumnSnapshot>,
    renames: ReadonlyMap<string, string>,
    entries: DiffEntry[],
    unsupported: UnsupportedEntry[],
): void => {
    const renamedAway = new Set(renames.values());

    for (const [columnName, column] of Object.entries(next)) {
        const source = renames.get(columnName);
        const old = previous[source ?? columnName];

        if (old === undefined) {
            entries.push({
                kind: "addColumn",
                sql: renderAddColumn(tableName, columnName, column),
                summary: `ADD COLUMN ${tableName}.${columnName}`,
            });

            continue;
        }

        if (source !== undefined) {
            entries.push({
                kind: "renameColumn",
                sql: renderRenameColumn(tableName, source, columnName),
                summary: `RENAME COLUMN ${tableName}.${source} TO ${columnName}`,
            });
        }

        diffExistingColumn(tableName, columnName, old, column, unsupported);
    }

    for (const columnName of Object.keys(previous)) {
        if (next[columnName] === undefined && !renamedAway.has(columnName)) {
            unsupported.push({
                kind: "dropColumn",
                summary: `DROP COLUMN ${tableName}.${columnName} (SQLite drop-column requires careful migration — write SQL manually)`,
            });
        }
    }
};

const diffIndexes = (
    tableName: string,
    previousIndexes: Record<string, IndexSnapshot>,
    next: Record<string, IndexSnapshot>,
    renames: ReadonlyMap<string, string>,
    entries: DiffEntry[],
    unsupported: UnsupportedEntry[],
): void => {
    // SQLite rewrites an index's column list when the column is renamed, so a renamed column is the same field here,
    // not an index that changed.
    const renamedTo = new Map([...renames].map(([to, from]) => [from, to] as const));
    const previous = Object.fromEntries(
        Object.entries(previousIndexes).map(([name, index]) => [name, { ...index, fields: index.fields.map((field) => renamedTo.get(field) ?? field) }]),
    );

    for (const [indexName, index] of Object.entries(next)) {
        const old = previous[indexName];

        if (old === undefined) {
            entries.push({
                kind: "createIndex",
                sql: renderCreateIndex(tableName, index),
                summary: `CREATE INDEX ${indexName} ON ${tableName}`,
            });

            continue;
        }

        // Compare structurally — fields are an ordered tuple, unique is a flag.
        const fieldsEqual = old.fields.length === index.fields.length && old.fields.every((field, i) => field === index.fields[i]);

        if (!fieldsEqual || old.unique !== index.unique) {
            // Renaming an index / changing its fields or unique flag would mean
            // a drop+create, but we do NOT emit that SQL automatically: index
            // changes are surfaced through `unsupported` so the user reviews and
            // writes the drop+create by hand (avoids silently rebuilding an
            // index — potentially expensive or lock-heavy — under their feet).
            unsupported.push({
                kind: "indexRename",
                summary: `index ${indexName} changed on ${tableName} — drop+create manually if intentional`,
            });
        }
    }

    for (const indexName of Object.keys(previous)) {
        if (next[indexName] === undefined) {
            entries.push({
                kind: "dropIndex",
                sql: renderDropIndex(tableName, indexName),
                summary: `DROP INDEX ${indexName}`,
            });
        }
    }
};

/** Emit CREATE TABLE + CREATE INDEX entries for a brand-new global table. */
const diffNewTable = (tableName: string, table: TableSnapshot, entries: DiffEntry[]): void => {
    entries.push({
        kind: "createTable",
        sql: renderCreateTable(table),
        summary: `CREATE TABLE ${tableName}`,
    });

    for (const index of Object.values(table.indexes)) {
        entries.push({
            kind: "createIndex",
            sql: renderCreateIndex(tableName, index),
            summary: `CREATE INDEX ${index.name} ON ${tableName}`,
        });
    }
};

/**
 * The declared table renames that apply, as new name → previous name. Same rule as {@link resolveColumnRenames}: only a
 * hint whose old table the previous snapshot holds and the schema no longer declares counts.
 */
const resolveTableRenames = (previous: Record<string, TableSnapshot>, next: Record<string, TableSnapshot>): Map<string, string> => {
    const renames = new Map<string, string>();

    for (const [tableName, table] of Object.entries(next)) {
        const source = table.renamedFrom;

        if (source === undefined || source === tableName || previous[source] === undefined || next[source] !== undefined) {
            continue;
        }

        if (previous[tableName] !== undefined) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `table "${tableName}" is declared .renamedFrom("${source}"), but the previous snapshot holds both "${source}" and "${tableName}" — renaming would overwrite "${tableName}". Drop or rename it first.`,
            );
        }

        renames.set(tableName, source);
    }

    return renames;
};

/**
 * Re-create a renamed table's indexes under the new name. SQLite has no `RENAME INDEX` and an index's physical name
 * embeds the table name (`<table>_<index>`), so each is dropped under the old name and created under the new one; the
 * runtime provisioner adds the framework's own (default-order and `.unique()`) afterwards. Runs after the column
 * renames, because the new indexes name the new columns.
 */
const recreateRenamedIndexes = (tableName: string, source: string, previous: TableSnapshot, table: TableSnapshot, entries: DiffEntry[]): void => {
    for (const index of Object.values(previous.indexes)) {
        entries.push({ kind: "dropIndex", sql: renderDropIndex(source, index.name), summary: `DROP INDEX ${index.name} (renamed with ${source})` });
    }

    for (const index of Object.values(table.indexes)) {
        entries.push({ kind: "createIndex", sql: renderCreateIndex(tableName, index), summary: `CREATE INDEX ${index.name} ON ${tableName}` });
    }
};

/**
 * Compute a {@link SchemaDiff} from two snapshots. Pure function — no I/O.
 *
 * A rename is emitted only for a table or column whose schema declaration names its previous name
 * (`.renamedFrom()`); everything else keeps the drop-plus-add reading, because pairing a removed name with an added one
 * by guesswork drops data whenever the guess is wrong.
 */

const diffSnapshots = (previous: SchemaSnapshot | undefined, next: SchemaSnapshot): SchemaDiff => {
    const previousTables = previous?.tables ?? {};
    const entries: DiffEntry[] = [];
    const unsupported: UnsupportedEntry[] = [];
    const tableRenames = resolveTableRenames(previousTables, next.tables);
    const renamedAway = new Set(tableRenames.values());

    // Tables added or compared in detail.
    for (const [tableName, table] of Object.entries(next.tables)) {
        const source = tableRenames.get(tableName);
        const old = previousTables[source ?? tableName];

        if (old === undefined) {
            diffNewTable(tableName, table, entries);

            continue;
        }

        const columnRenames = resolveColumnRenames(tableName, old.columns, table.columns);

        if (source !== undefined) {
            entries.push({ kind: "renameTable", sql: renderRenameTable(source, tableName), summary: `RENAME TABLE ${source} TO ${tableName}` });
        }

        diffColumns(tableName, old.columns, table.columns, columnRenames, entries, unsupported);

        if (source === undefined) {
            diffIndexes(tableName, old.indexes, table.indexes, columnRenames, entries, unsupported);
        } else {
            recreateRenamedIndexes(tableName, source, old, table, entries);
        }
    }

    // Tables removed.
    for (const tableName of Object.keys(previousTables)) {
        if (next.tables[tableName] === undefined && !renamedAway.has(tableName)) {
            entries.push({
                kind: "dropTable",
                sql: renderDropTable(tableName),
                summary: `DROP TABLE ${tableName}`,
            });
        }
    }

    return {
        empty: entries.length === 0 && unsupported.length === 0,
        entries,
        unsupported,
    };
};

/**
 * Render a complete migration file body from a diff. Includes a header,
 * each SQL statement, and (if any) a trailing comment block describing the
 * manual SQL the user needs to fill in for unsupported deltas.
 */
const renderMigrationFile = (name: string, diff: SchemaDiff, generatedAt: string): string => {
    const lines: string[] = [
        `-- Lunora migration: ${name}`,
        `-- Generated at ${generatedAt}`,
        "-- This file was produced by `lunora migrate generate`. Review carefully before applying.",
        "",
    ];

    for (const entry of diff.entries) {
        lines.push(`-- ${entry.summary}`, entry.sql, "");
    }

    if (diff.unsupported.length > 0) {
        lines.push(
            "-- ---------------------------------------------------------------",
            "-- The following deltas are NOT auto-generated in v0.1.",
            "-- Write the appropriate SQL below by hand:",
            "--",
        );

        for (const entry of diff.unsupported) {
            lines.push(`--   * ${entry.summary}`);
        }

        lines.push("-- ---------------------------------------------------------------", "");
    }

    if (diff.empty) {
        lines.push("-- No changes detected. Re-running `lunora migrate generate` will overwrite this file.", "");
    }

    return lines.join("\n");
};

export type { ColumnSnapshot, DiffEntry, IndexSnapshot, SchemaDiff, SchemaSnapshot, TableSnapshot, UnsupportedEntry };
export {
    diffSnapshots,
    renderAddColumn,
    renderCreateIndex,
    renderCreateTable,
    renderDropIndex,
    renderDropTable,
    renderMigrationFile,
    renderRenameColumn,
    renderRenameTable,
    validatorKindToSqlType,
};
