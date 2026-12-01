/**
 * Provisioning for the `.global()` store: everything that reshapes the DATABASE
 * rather than reads or writes a row.
 *
 * Table DDL (its column drift repair lives in `column-provisioning.ts`), the
 * declared/`.unique()`/default-order indexes, the aggregate and rank companion tables, and the one-shot storage
 * rewrites for `v.bigint()` and untyped columns — the cluster `ensureMigrated`
 * runs once per ctx-db, and nothing on a read or write path calls.
 *
 * Split out of `ctx-db.ts` along the same seam as `ctx-db-search.ts` and for the
 * same reason: everything here reaches the engine through `sql-exec`, never
 * through the store core, so there is no cycle back. Mirrors the DO plane, whose
 * `ctx-db-migrations.ts` holds the identical cluster.
 */

import { LunoraError } from "@lunora/errors";
import type { RankIndexDefinitionLike, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { aggregateTableName, rankTableName, sortColumnName } from "@lunora/shard-engine";
import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";

import { validatorAcceptsNull } from "../../../shared/accepts-null";
import { addColumnIfMissing, alterGlobalTableDrift, globalColumnAffinity, relaxNullAcceptingColumns } from "./column-provisioning";
import type { SqlDialect } from "./dialect-types";
import type { SqlCtxExec } from "./sql-exec";
import { columnRefSql, createIndexIfNotExists, MAX_BOUND_PARAMETERS, OCC_VERSION_COLUMN, queryAll, queryBatch, queryRun, tableColumns } from "./sql-exec";
import {
    BIGINT_KEY_LENGTH,
    bigintSqlKey,
    effectiveColumnKind,
    isUntypedColumnKind,
    rewriteLegacyUntypedNumber,
    UNTYPED_NUMBER_PREFIX,
    UNTYPED_WIRE_PREFIX,
} from "./value-codec";

/**
 * Fields whose values a UNIQUE index must cover in FULL, so the column is
 * declared as a bounded type and its index takes no key prefix.
 *
 * Two producers, one contract: a `.unique()` column, and a single-column entry
 * in `definition.indexes` with `unique: true`. The second was missed when
 * `.unique()` was bounded — `indexRef` read only the validator's own flag, so a
 * declared unique index on a plain text field still took `(191)` and enforced
 * uniqueness of the PREFIX, which is the same false ER_DUP_ENTRY the column
 * flag was fixed for.
 *
 * A COMPOSITE unique index cannot be handled the same way: InnoDB caps a key at
 * 3072 bytes total, so bounding every column to 768 characters (3072 bytes under
 * utf8mb4) overflows the moment there are two of them. Those are refused in
 * {@link assertIndexableUniqueIndexes} rather than silently prefixed, because a
 * prefixed composite UNIQUE constrains something other than what was declared.
 */
const fullValueIndexedFields = (definition: SchemaLike["tables"][string]): ReadonlySet<string> => {
    const fields = new Set<string>();

    for (const index of definition.indexes) {
        if (index.unique === true && index.fields.length === 1) {
            fields.add(index.fields[0] as string);
        }
    }

    return fields;
};

/**
 * Refuse a composite UNIQUE index on a dialect that can only index a text column
 * by prefix. Prefixing each column would enforce uniqueness of the prefixes, not
 * of the values — a silent weakening of the declared constraint, and the exact
 * defect single-column unique indexes were just fixed for.
 */
const assertIndexableUniqueIndexes = (tableName: string, definition: SchemaLike["tables"][string], dialect: SqlDialect): void => {
    if (dialect.indexKeyPrefix === undefined) {
        return;
    }

    for (const index of definition.indexes) {
        if (index.unique !== true || index.fields.length <= 1) {
            continue;
        }

        const prefixed = index.fields.filter((field) => {
            const validator = definition.shape[field];

            return validator !== undefined && dialect.indexKeyPrefix?.(effectiveColumnKind(validator)) !== undefined;
        });

        if (prefixed.length > 0) {
            throw new Error(
                `${tableName}.${index.name}: a composite unique index cannot cover ${prefixed.join(", ")} in full on this engine ` +
                    `(its key limit forces a prefix, which would constrain the prefix rather than the value). ` +
                    `Split it into single-column unique indexes, or store those fields as a bounded type.`,
            );
        }
    }
};

/** Does `validator`'s column get `NOT NULL`? Shared with {@link relaxNullAcceptingColumns}, which repairs tables provisioned before null-accepting kinds were exempt. */
const requiresNotNull = (validator: ValidatorLike): boolean =>
    validator._meta?.column?.notNull === true && validator.kind !== "optional" && !validatorAcceptsNull(validator);

/** Build the column DDL for a global table as a drizzle `SQL`: framework columns plus a typed column per declared field. */
const globalTableColumnsDdl = (tableName: string, definition: SchemaLike["tables"][string], dialect: SqlDialect): SQL => {
    const fieldColumns: SQL[] = [];
    const fullValueFields = fullValueIndexedFields(definition);

    for (const [field, validator] of Object.entries(definition.shape)) {
        if (!validator._meta?.column) {
            continue;
        }

        // Required, non-optional fields get NOT NULL; optional ones stay nullable
        // so an insert that omits them can't trip a constraint. So do the kinds
        // that accept null while keeping the default `notNull` flag — `v.any()`,
        // `v.null()`, `v.literal(null)`, a union with one of those as a member:
        // NOT NULL there refused the value the validator had just accepted.
        const notNull = requiresNotNull(validator) ? " NOT NULL" : "";

        fieldColumns.push(sql`${sql.identifier(field)} ${sql.raw(`${globalColumnAffinity(validator, dialect, fullValueFields.has(field))}${notNull}`)}`);
    }

    const frameworkColumns = [
        ...dialect.frameworkColumns().map((column) => sql`${sql.identifier(column.name)} ${sql.raw(column.type)}`),
        // The optimistic-concurrency row version (see `OCC_VERSION_COLUMN`).
        // Nullable and untyped by the dialect's `frameworkColumns` on purpose:
        // it is the store core's own bookkeeping, not part of the physical
        // contract the D1/Hyperdrive dialects publish, and `INSERT` never binds
        // it.
        sql`${sql.identifier(OCC_VERSION_COLUMN)} ${sql.raw(dialect.companionTypes.integer)}`,
    ];
    const total = frameworkColumns.length + fieldColumns.length;

    // `VALIDATION_ERROR`, not `INTERNAL`: a table too wide is the schema
    // author's input, and an internal-coded error has its message replaced with
    // "Internal error" on the way out — redacting the one sentence that says
    // what to do. `ensureMigrated` does not cache the rejection, so every
    // request re-runs this; an opaque 500 forever is a bad way to learn a table
    // has too many columns.
    const limit = dialect.maxTableColumns;

    if (limit !== undefined && total > limit) {
        // Exactly one column over is the case that reads as an accusation
        // rather than a diagnosis: `_version` joined the framework set after
        // this table was provisioned, so a table that fit at the engine's limit
        // yesterday is one column over today, and its rows are real. The limit
        // is hard — no `ALTER` can widen a table already at it — so the
        // difference between the two cases is worth a sentence: one is "your
        // schema is too wide", the other is "your data needs moving first".
        const displacedByRowVersion = total - 1 === limit;
        const path = `Move one or more fields into a single object field, or split the table — either way the existing rows need a data migration (\`defineMigration\` + \`lunora migrate up\`); there is no in-place path.`;

        throw new LunoraError(
            "VALIDATION_ERROR",
            `@lunora/sql-store: global table "${tableName}" needs ${String(total)} columns, over this engine's ${String(limit)}-column limit. ${
                displacedByRowVersion
                    ? `One of them is "${OCC_VERSION_COLUMN}", the row version every guarded write reads, which caps declared fields at ${String(limit - frameworkColumns.length)}. A table provisioned at ${String(limit)} columns before that column existed cannot be widened to hold it. `
                    : ""
            }${path}`,
        );
    }

    return sql.join([...frameworkColumns, ...fieldColumns], sql`, `);
};

/**
 * The default total order every read here ends with, appended to a declared
 * index so the index can answer the sort instead of the engine sorting every
 * match into a temp B-tree.
 *
 * Same defect, same fix, as `INDEX_SORT_KEYS` in `@lunora/shard-engine`'s
 * `ctx-db-migrations.ts` — this backend simply never got it. `compileOrderBySql`
 * below used to say so in its own doc. Measured on `node:sqlite`, 50k rows,
 * `WHERE status = ? ORDER BY _creationTime, id LIMIT 21`: 134.0us against a
 * fields-only index, 11.3us with the sort keys on it, and the `USE TEMP B-TREE
 * FOR ORDER BY` step disappears from the plan.
 *
 * NOT appended to a UNIQUE index: `(email, _creationTime, id)` is unique for
 * every row, so the constraint would silently stop rejecting duplicates — data
 * corruption rather than a slow query. Same split as the DO twin.
 */
const indexSortKeys = (dialect: SqlDialect): SQL | undefined => {
    // Not on an engine that needs a key prefix to index text. MySQL declares
    // `id VARCHAR(768)` — 768 utf8mb4 characters is 3072 bytes, which is exactly
    // InnoDB's whole-index key limit on its own — so appending it to ANY other
    // column raises ER_TOO_LONG_KEY and the migration fails outright. Prefixing
    // it (`id(191)`) would create, but MySQL cannot satisfy an ORDER BY from a
    // prefixed column, so the index would cost writes and buy nothing. The
    // engine that actually backs `.global()` is D1 (SQLite); Postgres indexes
    // text directly and gets the fix too.
    if (dialect.indexKeyPrefix?.("string") !== undefined) {
        return undefined;
    }

    return sql`${columnRefSql("_creationTime")}, ${columnRefSql("id")}`;
};

/** Blocked unique-index messages already logged in this isolate; see {@link assertNoDuplicatesUnder}. */
const loggedBlockedIndexes = new Set<string>();

/**
 * Are the rows already on disk duplicates under `spec`, so a UNIQUE index over
 * them cannot exist? Throws a diagnostic naming the table and the remedy when
 * they are; returns silently when they are not.
 *
 * Restricted to rows where EVERY indexed column is non-NULL, because the two
 * sides disagree about NULL: `GROUP BY` treats NULLs as equal, a UNIQUE index
 * treats them as distinct. Without the filter, an optional `.unique()` field
 * with two unset rows reads as a duplicate and a `CREATE UNIQUE INDEX` that
 * would have SUCCEEDED is refused instead.
 *
 * `spec.refs` are the index's columns UNJOINED — the joined `spec.columns`
 * cannot be taken apart into the one predicate per column this filter needs.
 * They are also never key-PREFIXED (`col(191)`), which would not be legal in a
 * `GROUP BY`: every unique index that reaches here indexes its columns in full,
 * because a single-column one is in {@link fullValueIndexedFields} and a
 * composite one on a prefixing engine is already refused by
 * {@link assertIndexableUniqueIndexes}.
 */
const assertNoDuplicatesUnder = async (
    exec: SqlCtxExec,
    dialect: SqlDialect,
    spec: { columns: SQL; name: string; refs: SQL[]; table: string },
    situation: string,
): Promise<void> => {
    const nonNull = sql.join(
        spec.refs.map((reference) => sql`${reference} IS NOT NULL`),
        sql` AND `,
    );
    const duplicates = await queryAll(
        exec,
        dialect,
        sql`SELECT ${spec.columns} FROM ${sql.identifier(spec.table)} WHERE ${nonNull} GROUP BY ${spec.columns} HAVING COUNT(*) > 1 LIMIT 1`,
    );

    if (duplicates.length > 0) {
        const message = `unique index "${spec.name}" on "${spec.table}" ${situation}: existing rows are duplicates under it. De-duplicate the table with a data migration first.`;

        // The refusal goes out unredacted, so no transport edge logs it, and every request re-runs this check
        // until the rows are repaired. Log each blocked index once per isolate so operators see why the store
        // refuses traffic without one line per request.
        if (!loggedBlockedIndexes.has(message)) {
            loggedBlockedIndexes.add(message);
            // eslint-disable-next-line no-console -- the only channel a provisioning pass has; deduplicated per isolate above.
            console.error(`[@lunora/sql-store] ${message}`);
        }

        throw new LunoraError("UNIQUE_INDEX_DUPLICATES", message);
    }
};

/**
 * Create one index, turning the engine's bare duplicate-key error into a
 * diagnostic that names the table and the remedy.
 *
 * A `CREATE UNIQUE INDEX` over rows that already violate it raises
 * `UNIQUE constraint failed: <table>.<column>` — a bare engine `Error` with no
 * indication of which of the schema's indexes produced it or what to do about
 * it. It raises it from inside `ensureMigrated`, which every read and write on
 * the `.global()` store awaits first, and the table loop that calls this bails
 * at the first throw: so one unmigratable index takes down the whole global
 * plane, and every table declared after the offending one is never provisioned
 * at all. The provisioning promise is not cached on rejection, so each request
 * retries cleanly — and re-fails identically, because nothing about the rows
 * changed.
 *
 * Both producers of a unique index — a declared `unique: true` index and a
 * `.unique()` column — go through here, so neither reaches `CREATE UNIQUE INDEX`
 * unexplained.
 *
 * The probe runs only AFTER the create has actually failed, and only when the
 * dialect recognises the failure as a unique violation — unlike the DO twin's
 * `createIndexGuarded`, which asks the catalog whether the index is already held
 * and probes before creating. Both work; this way round costs nothing on the
 * path that succeeds, which matters more here than there: `ensureMigrated` runs
 * once per ctx-db and a host builds one of those per request, where a shard runs
 * its migration pass once per wake. It also needs no per-engine "does this index
 * exist" query, so the guard covers Postgres and MySQL rather than only the
 * SQLite `dropIndexIfShapeChanged` is limited to.
 *
 * The original error is always what propagates. A DDL failure the dialect does
 * not call a unique violation (a name colliding with an existing table, say) is
 * therefore never relabelled — not even on a table that does hold duplicates,
 * where a probe run unconditionally would have found them and blamed the wrong
 * thing.
 */
const createIndexGuarded = async (
    exec: SqlCtxExec,
    dialect: SqlDialect,
    spec: { columns: SQL; name: string; refs: SQL[]; table: string; unique: boolean },
): Promise<void> => {
    if (!spec.unique) {
        await createIndexIfNotExists(exec, dialect, spec);

        return;
    }

    try {
        await createIndexIfNotExists(exec, dialect, spec);
    } catch (error) {
        if (dialect.isUniqueViolation(error)) {
            await assertNoDuplicatesUnder(exec, dialect, spec, "cannot be created");
        }

        throw error;
    }
};

/** The parenthesised column list of a `CREATE INDEX` statement; comparing it keeps a shape check insensitive to how the surrounding DDL is spelled. */
const indexColumnList = (statement: string): string | undefined => {
    const open = statement.indexOf("(");

    return open === -1 ? undefined : statement.slice(open, statement.lastIndexOf(")") + 1);
};

/** The `CREATE INDEX` statement `spec` would create, rendered for the dialect. */
const declaredIndexStatement = (dialect: SqlDialect, spec: { columns: SQL; name: string; table: string; unique: boolean }): string => {
    const unique = spec.unique ? sql`UNIQUE ` : sql``;

    return dialect.render(sql`CREATE ${unique}INDEX ${sql.identifier(spec.name)} ON ${sql.identifier(spec.table)} (${spec.columns})`).sql;
};

/** The column list `spec` would be created with, rendered for the dialect. */
const declaredIndexColumnList = (dialect: SqlDialect, spec: { columns: SQL; name: string; table: string; unique: boolean }): string | undefined =>
    indexColumnList(declaredIndexStatement(dialect, spec));

/**
 * Whether the index the engine already holds (`held`, its stored `CREATE` text) has a DIFFERENT column list than
 * `spec` would create. `false` when either side cannot be read, so an unreadable definition is left alone, not dropped.
 */
const indexShapeChanged = (dialect: SqlDialect, held: string, spec: { columns: SQL; name: string; table: string; unique: boolean }): boolean => {
    const wanted = declaredIndexColumnList(dialect, spec);

    return wanted !== undefined && wanted !== indexColumnList(held);
};

/** An identifier as SQLite compares it: ASCII letters folded to lower case, everything else untouched. Not `toLowerCase()`, which also folds non-ASCII letters that SQLite keeps distinct. */
const foldIdentifier = (name: string): string => name.replaceAll(/[A-Z]/gu, (letter) => letter.toLowerCase());

/**
 * The `sqlite_master` rows one table's provisioning judges its DDL against: the table's own `CREATE TABLE` text and the
 * stored `CREATE INDEX` text of each index on it. Read by {@link readTableCatalog} in one query per table, and kept in step
 * with the table's own DROPs, so a name is never judged against a definition the run has already removed.
 */
interface TableCatalog {
    /** Index definitions by folded name. An implicit index (no stored `sql`) is absent: there is nothing of ours in it to replace. */
    indexes: Map<string, string>;
    /** The table's `CREATE TABLE` text, or `undefined` when it does not exist yet. */
    table: string | undefined;
}

/**
 * Read `tableName`'s rows from `sqlite_master` with one targeted query. A lookup per declared index would scan the whole
 * catalog each time, since `sqlite_master` has no index to seek. The query is targeted rather than the whole catalog because
 * the sequential route is the fallback for an engine that refuses the batched planner's whole-catalog read; it must keep
 * working when that read is refused.
 */
const readTableCatalog = async (exec: SqlCtxExec, dialect: SqlDialect, tableName: string): Promise<TableCatalog> => {
    const catalog: TableCatalog = { indexes: new Map(), table: undefined };

    if (dialect.name !== "sqlite") {
        return catalog;
    }

    const rows = await queryAll(exec, dialect, sql`SELECT type, name, sql FROM sqlite_master WHERE tbl_name = ${tableName} COLLATE NOCASE`);

    for (const row of rows) {
        const statement = row["sql"];

        if (typeof statement !== "string") {
            continue;
        }

        if (row["type"] === "table") {
            catalog.table = statement;
        } else if (row["type"] === "index") {
            catalog.indexes.set(foldIdentifier(String(row["name"])), statement);
        }
    }

    return catalog;
};

/**
 * Note the index `spec` now holds, as its `CREATE` text, so a later name in this run that folds to the same index is judged
 * against it. A name already held stays as it was: `CREATE INDEX IF NOT EXISTS` left that index in place.
 */
const recordCreatedIndex = (catalog: TableCatalog, dialect: SqlDialect, spec: { columns: SQL; name: string; table: string; unique: boolean }): void => {
    const folded = foldIdentifier(spec.name);

    if (!catalog.indexes.has(folded)) {
        catalog.indexes.set(folded, declaredIndexStatement(dialect, spec));
    }
};

/**
 * Drop `name` when the engine already holds an index by that name built from a
 * DIFFERENT column list.
 *
 * `CREATE INDEX IF NOT EXISTS` does not replace a differing definition and does
 * not complain, so a database provisioned before {@link indexSortKeys} existed
 * would keep its filter-only index forever and never see the improvement. The
 * DO twin (`dropIndexIfShapeChanged`) exists for exactly this.
 *
 * SQLite only — that is the engine `.global()` tables run on (D1), and it is the
 * one whose catalog echoes the CREATE statement back verbatim, so the comparison
 * is a string compare rather than a per-engine column-list reconstruction. On
 * Postgres/MySQL a pre-existing index of the old shape is left alone: the new
 * shape reaches fresh databases, and an existing one keeps working, slower.
 */
const dropIndexIfShapeChanged = async (
    exec: SqlCtxExec,
    dialect: SqlDialect,
    spec: { columns: SQL; name: string; refs: SQL[]; table: string; unique: boolean },
    catalog: TableCatalog,
): Promise<void> => {
    if (dialect.name !== "sqlite") {
        return;
    }

    // No entry, or an implicit index the engine created for a constraint — nothing of ours to replace.
    const current = catalog.indexes.get(foldIdentifier(spec.name));

    if (current === undefined) {
        return;
    }

    // Compare the parenthesised column list rather than the whole statement, so
    // this stays insensitive to how the surrounding DDL is spelled.
    if (!indexShapeChanged(dialect, current, spec)) {
        return;
    }

    // A UNIQUE index is dropped only once we know the new shape can actually be
    // created. Dropping first and letting the follow-up `CREATE UNIQUE INDEX`
    // fail on rows that are duplicates under the NEW column set leaves the table
    // with no constraint at all — and the failed migration re-runs and re-fails
    // on every wake, so the gap does not close on its own. Refusing here keeps
    // the old constraint in force and names what has to be de-duplicated.
    //
    // There is a TOCTOU window between this probe and the create, which is
    // acceptable: this runs at provisioning time, only when an index's declared
    // fields actually changed, and losing the race costs a failed migration
    // rather than a silently unprotected table.
    if (spec.unique) {
        await assertNoDuplicatesUnder(exec, dialect, spec, "cannot be re-created with its new column list; the previous index is left in place");
    }

    await queryRun(exec, dialect, sql`DROP INDEX IF EXISTS ${sql.identifier(spec.name)}`);
    catalog.indexes.delete(foldIdentifier(spec.name));
};

/** One index a `.global()` table is provisioned with. */
interface GlobalIndexSpec {
    columns: SQL;
    /** `declared` is a schema index (shape-checked, may be re-created); `default-order` and `unique-column` are synthesized. */
    kind: "declared" | "default-order" | "unique-column";
    name: string;
    /** The columns UNJOINED, for the NULL filter on the duplicate probe in {@link assertNoDuplicatesUnder}. */
    refs: SQL[];
    table: string;
    unique: boolean;
}

/**
 * Every index a `.global()` table is provisioned with, in creation order: its declared secondary indexes, the default
 * total-order index, then the synthesized `.unique()` column indexes. Pure (no I/O), so the sequential pass and the
 * batched planner create exactly the same set.
 */
const globalTableIndexSpecs = (tableName: string, definition: SchemaLike["tables"][string], dialect: SqlDialect): GlobalIndexSpec[] => {
    assertIndexableUniqueIndexes(tableName, definition, dialect);

    const fullValueFields = fullValueIndexedFields(definition);

    // Index column reference as drizzle SQL, with a key prefix where the engine
    // demands it (MySQL can't index its now-unbounded TEXT string columns without
    // one). Framework columns (id/_creationTime — absent from `shape`) are already
    // index-safe types, so they get no prefix.
    const indexRef = (field: string): SQL => {
        const reference = columnRefSql(field);
        const validator = definition.shape[field];
        // A `.unique()` column is declared as a type the engine indexes in FULL
        // (`columnType`'s `unique` option), so it never takes a key prefix. A
        // prefixed UNIQUE index constrains the PREFIX: two distinct values that
        // agree on their first 191 characters collided as a duplicate.
        const prefix =
            validator && dialect.indexKeyPrefix && validator._meta?.column?.unique !== true && !fullValueFields.has(field)
                ? dialect.indexKeyPrefix(effectiveColumnKind(validator))
                : undefined;

        return prefix === undefined ? reference : sql`${reference}(${sql.raw(String(prefix))})`;
    };

    const sortKeys = indexSortKeys(dialect);
    const specs: GlobalIndexSpec[] = [];

    for (const index of definition.indexes) {
        const references = index.fields.map((field) => indexRef(field));
        const fields = sql.join(references, sql`, `);
        const unique = index.unique ?? false;

        specs.push({
            columns: unique || sortKeys === undefined ? fields : sql`${fields}, ${sortKeys}`,
            kind: "declared",
            name: `${tableName}_${index.name}`,
            refs: references,
            table: tableName,
            unique,
        });
    }

    // The DEFAULT total order, for the reads that name no index at all — a bare
    // `findMany({ limit })` or `paginate()`. The table above declares only `id`
    // as its primary key, so nothing indexed `ORDER BY _creationTime, id` and the
    // engine read the whole table into a temp B-tree to return the first page.
    // The DO twin creates the same index on every row table.
    if (sortKeys !== undefined) {
        specs.push({ columns: sortKeys, kind: "default-order", name: `${tableName}__by_creation`, refs: [], table: tableName, unique: false });
    }

    // `.unique()` columns synthesize a UNIQUE index so the engine enforces the
    // constraint (the write layer maps breaches to ConflictError), mirroring the
    // DO twin's `migrateSecondaryIndexes`.
    for (const [field, column] of tableColumns(definition)) {
        if (!column.unique) {
            continue;
        }

        const reference = indexRef(field);

        specs.push({ columns: reference, kind: "unique-column", name: `${tableName}_unique_${field}`, refs: [reference], table: tableName, unique: true });
    }

    return specs;
};

const UNIQUE_INDEX_STATEMENT = /^\s*create\s+unique\s/iu;

/**
 * Reserved table recording the secondary and `.unique()` indexes this module created for `.global()` tables, by name. It
 * decides which index {@link undeclaredFrameworkIndexes} may drop: an index someone made by hand is not in it, however
 * closely its name and SQL resemble ours. `name` compares case-insensitively because SQLite does for an index name. The DO
 * twin keeps the same table under the same name.
 */
const INDEX_LEDGER_TABLE = "__lunora_framework_indexes";

/** The DDL of {@link INDEX_LEDGER_TABLE}; idempotent. */
const indexLedgerDdl = (): SQL =>
    sql`CREATE TABLE IF NOT EXISTS ${sql.identifier(INDEX_LEDGER_TABLE)} (name TEXT PRIMARY KEY COLLATE NOCASE, table_name TEXT NOT NULL)`;

/** Note that this module owns the index `indexName` on `tableName`. */
const recordIndexStatement = (indexName: string, tableName: string): SQL =>
    sql`INSERT OR IGNORE INTO ${sql.identifier(INDEX_LEDGER_TABLE)} (name, table_name) VALUES (${indexName}, ${tableName})`;

/**
 * Create the ledger of framework-created indexes for these tables. A database that has none yet predates it, so the first
 * run adopts every index the old name-and-SQL-shape rule would have called ours (named `<table>_<something>`, bar the
 * default-order index, and UNIQUE or ending in the {@link indexSortKeys} suffix): a stale one is then still dropped
 * exactly once, and from then on only the ledger decides. SQLite only, like the rest of the drop logic.
 */
// ponytail: the CREATE and the adoption are separate round trips; a connection lost between them leaves stale legacy indexes undropped, as before the ledger existed.
const ensureIndexLedger = async (exec: SqlCtxExec, dialect: SqlDialect, tableNames: ReadonlyArray<string>): Promise<void> => {
    if (dialect.name !== "sqlite") {
        return;
    }

    const existing = await queryAll(
        exec,
        dialect,
        sql`SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = ${INDEX_LEDGER_TABLE} COLLATE NOCASE`,
    );

    if (existing.length > 0) {
        return;
    }

    await queryRun(exec, dialect, indexLedgerDdl());

    const sortKeys = indexSortKeys(dialect);
    const sortKeysTail = sortKeys === undefined ? undefined : `, ${dialect.render(sortKeys).sql})`;

    for (const tableName of tableNames) {
        const prefix = `${foldIdentifier(tableName)}_`;
        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared D1 connection.
        const held = await queryAll(
            exec,
            dialect,
            sql`SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ${tableName} COLLATE NOCASE AND sql IS NOT NULL`,
        );

        for (const row of held) {
            const name = String(row["name"]);
            const statement = String(row["sql"]);

            if (
                foldIdentifier(name).startsWith(prefix) &&
                foldIdentifier(name) !== foldIdentifier(`${tableName}__by_creation`) &&
                (UNIQUE_INDEX_STATEMENT.test(statement) || (sortKeysTail !== undefined && statement.trimEnd().endsWith(sortKeysTail)))
            ) {
                // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared D1 connection.
                await queryRun(exec, dialect, recordIndexStatement(name, tableName));
            }
        }
    }
};

/**
 * The names, among those the ledger holds for a table, of the indexes this module created for a declaration the schema no
 * longer has.
 *
 * `CREATE INDEX IF NOT EXISTS` only ever adds, so a `.unique()` taken off a column kept rejecting duplicates for good.
 * Only what the ledger names is a candidate, so an index added by hand is left alone whatever it looks like — the DO twin
 * (`dropUndeclaredIndexes`) draws the same line. SQLite only, like the rest of the shape checks: the engine that backs
 * `.global()` is D1.
 */
const undeclaredFrameworkIndexes = (dialect: SqlDialect, specs: ReadonlyArray<GlobalIndexSpec>, owned: ReadonlyArray<string>): string[] => {
    if (dialect.name !== "sqlite") {
        return [];
    }

    const declared = new Set(specs.map((spec) => foldIdentifier(spec.name)));

    return owned.filter((name) => !declared.has(foldIdentifier(name)));
};

/** Drop the indexes a global table holds for declarations it no longer has (see {@link undeclaredFrameworkIndexes}). */
const dropUndeclaredGlobalIndexes = async (
    exec: SqlCtxExec,
    tableName: string,
    specs: ReadonlyArray<GlobalIndexSpec>,
    dialect: SqlDialect,
    catalog: TableCatalog,
): Promise<void> => {
    if (dialect.name !== "sqlite") {
        return;
    }

    const rows = await queryAll(
        exec,
        dialect,
        sql`SELECT "l"."name" FROM ${sql.identifier(INDEX_LEDGER_TABLE)} AS "l" WHERE "l"."table_name" = ${tableName} COLLATE NOCASE`,
    );

    for (const name of undeclaredFrameworkIndexes(
        dialect,
        specs,
        rows.map((row) => String(row["name"])),
    )) {
        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared D1 connection.
        await queryRun(exec, dialect, sql`DROP INDEX IF EXISTS ${sql.identifier(name)}`);
        catalog.indexes.delete(foldIdentifier(name));
        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared D1 connection.
        await queryRun(exec, dialect, sql`DELETE FROM ${sql.identifier(INDEX_LEDGER_TABLE)} WHERE ${sql.identifier(INDEX_LEDGER_TABLE)}."name" = ${name}`);
    }
};

/** Create a global table's declared secondary indexes and its synthesized `.unique()` column indexes. */
const createGlobalTableIndexes = async (exec: SqlCtxExec, tableName: string, definition: SchemaLike["tables"][string], dialect: SqlDialect): Promise<void> => {
    const specs = globalTableIndexSpecs(tableName, definition, dialect);
    // Only a declared or unique-column index is judged against the catalog: a table with just its default-order index reads nothing.
    const catalog: TableCatalog = specs.some((spec) => spec.kind !== "default-order")
        ? await readTableCatalog(exec, dialect, tableName)
        : { indexes: new Map(), table: undefined };

    for (const spec of specs) {
        if (spec.kind === "default-order") {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared D1 connection.
            await createIndexIfNotExists(exec, dialect, spec);
            recordCreatedIndex(catalog, dialect, spec);
            continue;
        }

        if (spec.kind === "declared") {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared D1 connection.
            await dropIndexIfShapeChanged(exec, dialect, spec, catalog);
        }

        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared D1 connection.
        await createIndexGuarded(exec, dialect, spec);
        recordCreatedIndex(catalog, dialect, spec);

        if (dialect.name === "sqlite") {
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared D1 connection.
            await queryRun(exec, dialect, recordIndexStatement(spec.name, spec.table));
        }
    }

    await dropUndeclaredGlobalIndexes(exec, tableName, specs, dialect, catalog);
};

/**
 * Reserved table recording the one-shot, per-table storage migrations that have
 * run to completion on this binding.
 *
 * One row per finished job, keyed by name — the same shape, and for the same
 * reason, as `__lunora_search_state`: a probe that has to look at the DATA to
 * decide whether it is done costs a scan every time it is asked, and
 * `ensureMigrated` asks once per ctx-db (per request, on a Hyperdrive binding).
 */
const MIGRATION_STATE_TABLE = "__lunora_migration_state";

/** Create the marker table. Idempotent; runs only for a table that has a one-shot migration to consider. */
const ensureMigrationState = async (exec: SqlCtxExec, dialect: SqlDialect): Promise<void> => {
    await queryRun(
        exec,
        dialect,
        sql`CREATE TABLE IF NOT EXISTS ${sql.identifier(MIGRATION_STATE_TABLE)} (${sql.identifier("name")} ${sql.raw(dialect.companionTypes.key)} PRIMARY KEY)`,
    );
};

/** Has `marker`'s migration already finished on this binding? One primary-key lookup. */
const migrationCompleted = async (exec: SqlCtxExec, dialect: SqlDialect, marker: string): Promise<boolean> => {
    const rows = await queryAll(
        exec,
        dialect,
        sql`SELECT ${sql.identifier("name")} FROM ${sql.identifier(MIGRATION_STATE_TABLE)} WHERE ${sql.identifier("name")} = ${marker}`,
    );

    return rows.length > 0;
};

/**
 * Record one table's storage rewrite as finished, and report the rows it could
 * not convert — once, here, rather than by re-scanning them on every cold start
 * from now on.
 *
 * A concurrent cold start that inserted the same marker first is the expected
 * race, not a failure: both passes walked the same table to the same end.
 */
const completeLegacyRewrite = async (
    exec: SqlCtxExec,
    dialect: SqlDialect,
    marker: string,
    tableName: string,
    unconvertible: number,
    describeUnconvertible: string | undefined,
): Promise<void> => {
    if (unconvertible > 0 && describeUnconvertible !== undefined) {
        // eslint-disable-next-line no-console -- the only channel a provisioning pass has; reported once per table rather than re-scanned every cold start.
        console.warn(
            `[@lunora/sql-store] storage migration "${marker}" on "${tableName}": ${String(unconvertible)} row(s) ${describeUnconvertible} and were left as stored — range filters and ORDER BY over them stay wrong until they are corrected by hand.`,
        );
    }

    try {
        await queryRun(exec, dialect, sql`INSERT INTO ${sql.identifier(MIGRATION_STATE_TABLE)} (${sql.identifier("name")}) VALUES (${marker})`);
    } catch (error) {
        if (!dialect.isUniqueViolation(error)) {
            throw error;
        }
    }
};

/**
 * Rows converted per pass by {@link runLegacyColumnRewrite}; keeps one
 * statement's bound-parameter count inside D1's budget.
 *
 * Rendered into the `LIMIT` inline (`sql.raw`) rather than bound: mysql2's
 * prepared-statement path rejects a placeholder there with
 * `Incorrect arguments to mysqld_stmt_execute`, which took the whole MySQL
 * provisioning pass down. It is a module constant, so nothing caller-supplied
 * reaches the statement text.
 */
const LEGACY_REWRITE_PAGE = 100;

/**
 * One storage-format rewrite: which columns it touches, how it recognises a row
 * still in the old form, and what the new form is.
 */
interface LegacyColumnRewrite {
    /** New stored value for `raw`, or `undefined` to leave the column exactly as stored. */
    convert: (raw: unknown) => unknown;

    /**
     * What an unconvertible row holds, for the one-shot warning — completing the
     * sentence "N row(s) …".
     *
     * Omitted by a rewrite whose probe over-matches rows that are CORRECT as
     * stored, where a warning would fire on every ordinary table and mean
     * nothing.
     */
    describeUnconvertible?: string;

    /** The declared columns this pass considers. Empty means the table has nothing to do. */
    fields: string[];

    /** Recorded in {@link MIGRATION_STATE_TABLE} once the walk finishes; unique per rewrite AND table. */
    marker: string;

    /** SQL matching a row whose `field` may still hold the old form. May over-match — `convert` decides per row. */
    probe: (field: string) => SQL;
}

/**
 * The `SET` assignments that convert one row's legacy columns, and the `WHERE`
 * guard that makes applying them safe — both empty when every column is already
 * in the new form.
 *
 * The guard is the compare-and-swap the user write path already does
 * (`runGuardedWrite`, in `ctx-db.ts`). The page below is read, then written in a second
 * round trip; a user write that commits in between holds the NEW encoding, and
 * an unguarded `WHERE id = ?` overwrote it with the re-encoded value this pass
 * read — silently reverting a committed write to a stale amount. Comparing each
 * column against the exact text the page read means the losing statement
 * updates nothing, and the row is already in the new encoding either way.
 *
 * A value the new encoding cannot hold — one the rewrite's `convert` returns
 * `undefined` for — contributes no assignment and is left exactly as stored
 * rather than aborting the pass.
 */
const legacyRewriteStatements = (row: Record<string, unknown>, rewrite: LegacyColumnRewrite): { assignments: SQL[]; guards: SQL[] } => {
    const assignments: SQL[] = [];
    const guards: SQL[] = [];

    for (const field of rewrite.fields) {
        const raw = row[field];
        const next = rewrite.convert(raw);

        if (next === undefined) {
            continue;
        }

        assignments.push(sql`${columnRefSql(field)} = ${next}`);
        guards.push(sql`${columnRefSql(field)} = ${raw}`);
    }

    return { assignments, guards };
};

/** The predicate that is true for a row still holding a legacy encoding in any of the rewrite's columns. */
const legacyRowPredicate = (rewrite: LegacyColumnRewrite): SQL =>
    sql.join(
        rewrite.fields.map((field) => rewrite.probe(field)),
        sql` OR `,
    );

/**
 * Walk one table and rewrite every column still holding a superseded storage
 * form into the one this build writes.
 *
 * **A storage-format change is not optional, and this is why.** Both rewrites
 * below replace a form that is exact for `=` but sorts wrongly, so every range
 * filter, `ORDER BY`, page cursor and `MIN`/`MAX` over such a column returned
 * the wrong rows. Fixing the writer alone leaves a table holding BOTH forms,
 * which is worse than where it started: the new binding does not match a row
 * still in the old form, so `eq` starts missing rows it used to find. Converting
 * the stragglers is what keeps that from being a silent read break, so it runs
 * from the same provisioning pass that creates the table.
 *
 * **A converted table costs one primary-key lookup, and that is the point.**
 * `ensureMigrated` runs per ctx-db — per request on a Hyperdrive binding — and
 * no probe here can use an index (`LENGTH(col)`, `col LIKE`), so it is a full
 * table scan on every cold start, forever, on a table where it will never match
 * again. Worse, the rows it CANNOT convert keep matching, so each start pages
 * through them from the top. Completion is therefore recorded per table in
 * {@link MIGRATION_STATE_TABLE} and read back before any of that: the walk runs
 * once, and a table it has finished is a single keyed lookup from then on.
 *
 * Recording completion is sound because nothing writes the legacy form any more:
 * a row this pass could not convert is unconvertible for the same reason next
 * time (it is reported once rather than re-scanned every start), and a user
 * write that races the pass writes the NEW encoding — the compare-and-swap in
 * {@link legacyRewriteStatements} is what stops this pass reverting it. The one
 * case that assumption does not cover is an isolate of a PRE-change build still
 * writing while a new one finishes the walk; delete that table's row from
 * `__lunora_migration_state` to make the pass run again.
 *
 * It pages on a keyset cursor over `id`, so a value it cannot convert is stepped
 * over rather than retried forever within a run.
 */
const runLegacyColumnRewrite = async (exec: SqlCtxExec, tableName: string, dialect: SqlDialect, rewrite: LegacyColumnRewrite): Promise<void> => {
    if (rewrite.fields.length === 0) {
        return;
    }

    await ensureMigrationState(exec, dialect);

    if (await migrationCompleted(exec, dialect, rewrite.marker)) {
        return;
    }

    const legacy = legacyRowPredicate(rewrite);
    const selected = sql.join([columnRefSql("id"), ...rewrite.fields.map((field) => columnRefSql(field))], sql`, `);
    let cursor = "";
    let unconvertible = 0;

    for (;;) {
        // eslint-disable-next-line no-await-in-loop -- keyset pages run sequentially on the single shared connection; each page's cursor comes from the previous one.
        const rows = await queryAll(
            exec,
            dialect,
            sql`SELECT ${selected} FROM ${sql.identifier(tableName)} WHERE (${legacy}) AND ${columnRefSql("id")} > ${cursor} ORDER BY ${columnRefSql("id")} LIMIT ${sql.raw(String(LEGACY_REWRITE_PAGE))}`,
        );

        if (rows.length === 0) {
            // eslint-disable-next-line no-await-in-loop -- the loop's exit: one write, on the shared connection, and the pass is over.
            await completeLegacyRewrite(exec, dialect, rewrite.marker, tableName, unconvertible, rewrite.describeUnconvertible);

            return;
        }

        const updates: SQL[] = [];

        for (const row of rows) {
            const { id } = row;
            const { assignments, guards } = typeof id === "string" ? legacyRewriteStatements(row, rewrite) : { assignments: [], guards: [] };

            if (assignments.length === 0) {
                // Matched the probe but holds nothing the new encoding can write.
                unconvertible += 1;

                continue;
            }

            updates.push(
                sql`UPDATE ${sql.identifier(tableName)} SET ${sql.join(assignments, sql`, `)} WHERE ${columnRefSql("id")} = ${id} AND ${sql.join(guards, sql` AND `)}`,
            );
        }

        // eslint-disable-next-line no-await-in-loop -- one round trip per page; the rows are keyed by distinct `id`, so order across them doesn't matter.
        await queryBatch(exec, dialect, updates);

        const last = rows.at(-1)?.["id"];

        if (typeof last !== "string") {
            return;
        }

        cursor = last;
    }
};

/**
 * `prefix` as a SQL string literal matching every value that starts with it.
 *
 * Rendered into the statement, so it is only safe for a value that cannot close
 * the quote or act as a wildcard. Both callers pass a module constant from
 * `value-codec.ts` — `$lunora.wire$` and that plus `#` — which carry no quote,
 * no backslash, and neither LIKE wildcard (`%`, `_`). Nothing caller-supplied
 * reaches here; a schema field name never does.
 */
const likePrefixLiteral = (prefix: string): string => `'${prefix}%'`;

/** The declared fields of `table` that are stored as a `bigint` key. */
const bigintFields = (definition: SchemaLike["tables"][string]): string[] =>
    Object.entries(definition.shape)
        .filter(([, validator]) => validator._meta?.column !== undefined && effectiveColumnKind(validator) === "bigint")
        .map(([field]) => field);

/**
 * The declared `v.any()` / `v.union()` / `v.from()` fields of `table` — the
 * columns whose stored form keys off the runtime value's type, so a number
 * written to one is kept as an order-preserving key.
 */
const untypedFields = (definition: SchemaLike["tables"][string]): string[] =>
    Object.entries(definition.shape)
        .filter(([, validator]) => validator._meta?.column !== undefined && isUntypedColumnKind(effectiveColumnKind(validator)))
        .map(([field]) => field);

/**
 * Rewrite any `v.bigint()` column still holding the plain decimal text an
 * earlier build stored into the order-preserving key {@link bigintSqlKey} now
 * writes. Decimal text is exact for `=` but sorts `"9"` after `"10"`.
 */
const bigintRewrite = (tableName: string, definition: SchemaLike["tables"][string]): LegacyColumnRewrite => {
    return {
        convert: (raw) => {
            if (typeof raw !== "string" || raw.length === BIGINT_KEY_LENGTH) {
                return undefined;
            }

            try {
                return bigintSqlKey(BigInt(raw));
            } catch {
                return undefined;
            }
        },
        describeUnconvertible: "hold a value the order-preserving key cannot represent (non-numeric text, or a magnitude past 39 digits)",
        fields: bigintFields(definition),
        marker: `bigint-key:${tableName}`,
        probe: (field) => sql`(${columnRefSql(field)} IS NOT NULL AND LENGTH(${columnRefSql(field)}) <> ${BIGINT_KEY_LENGTH})`,
    };
};

const rewriteLegacyBigintColumns = async (exec: SqlCtxExec, tableName: string, definition: SchemaLike["tables"][string], dialect: SqlDialect): Promise<void> =>
    runLegacyColumnRewrite(exec, tableName, dialect, bigintRewrite(tableName, definition));

/**
 * Rewrite any untyped column still holding a number as the marked JSON an
 * earlier build wrote (`$lunora.wire$42`) into the order-preserving key form
 * (`$lunora.wire$#3ff8…`).
 *
 * Same defect as the bigint rewrite above, in the last column kind that had been
 * left on the lossy form: JSON text sorts `"10"` before `"2"`, so `orderBy`,
 * ranges, cursors and `MIN`/`MAX` over a `.global()` `v.union()` column ran on
 * text order — `where: { un: { gt: 5 } }` matched 1 of the 3 rows above it,
 * while the identical read against the DO row store matched all 3.
 *
 * The probe over-matches on purpose: it selects every row whose column carries
 * the wire marker without the number tag, which is also every marked BOOLEAN and
 * every wire-encoded COMPOSITE. Narrowing it further would mean encoding the
 * form rules into SQL, and the rewrite helper in `value-codec.ts` — the one
 * place that knows both forms — decides per row anyway. Those rows convert to `undefined`
 * and are left byte-identical, and this pass reports NO unconvertible count: a
 * marked boolean and a wire-encoded composite are correct exactly as stored, so
 * warning about them would fire on most tables and mean nothing.
 *
 * The two patterns are rendered into the statement rather than bound, for the
 * reason the `LIMIT` above is: it keeps the probe's bound-parameter count at
 * ZERO per column. Bound, a table near D1's 100-column ceiling would need 2
 * placeholders per untyped column and blow the 100-parameter budget outright —
 * a hard provisioning failure, not a wrong answer. See {@link likePrefixLiteral}
 * for why rendering these two is safe.
 */
const untypedRewrite = (tableName: string, definition: SchemaLike["tables"][string]): LegacyColumnRewrite => {
    return {
        convert: rewriteLegacyUntypedNumber,
        fields: untypedFields(definition),
        marker: `untyped-number-key:${tableName}`,
        // Two separate patterns rather than one concatenated expression: MySQL's
        // `||` is logical OR, not string concatenation, so assembling the
        // pattern in SQL would silently match nothing there.
        probe: (field) =>
            sql`(${columnRefSql(field)} LIKE ${sql.raw(likePrefixLiteral(UNTYPED_WIRE_PREFIX))} AND ${columnRefSql(field)} NOT LIKE ${sql.raw(likePrefixLiteral(UNTYPED_NUMBER_PREFIX))})`,
    };
};

const rewriteLegacyUntypedNumbers = async (exec: SqlCtxExec, tableName: string, definition: SchemaLike["tables"][string], dialect: SqlDialect): Promise<void> =>
    runLegacyColumnRewrite(exec, tableName, dialect, untypedRewrite(tableName, definition));

/**
 * Provision one `.global()` table statement by statement: `CREATE TABLE IF NOT EXISTS` with the physical `id` /
 * `_creationTime` / row-version columns plus a typed column per declared field, any missing columns, then its indexes and
 * the one-shot storage rewrites. Idempotent and additive only: it never drops or retypes an existing column, so
 * destructive schema changes still need an explicit migration.
 *
 * Every statement is its own awaited round trip; the batched provisioning module avoids that for the additive cases.
 */
const provisionGlobalTable = async (exec: SqlCtxExec, tableName: string, definition: SchemaLike["tables"][string], dialect: SqlDialect): Promise<void> => {
    const columns = globalTableColumnsDdl(tableName, definition, dialect);

    await queryRun(exec, dialect, sql`CREATE TABLE IF NOT EXISTS ${sql.identifier(tableName)} (${columns})`);
    await alterGlobalTableDrift(exec, tableName, definition, dialect);
    await relaxNullAcceptingColumns(exec, tableName, definition, dialect);
    await createGlobalTableIndexes(exec, tableName, definition, dialect);
    await rewriteLegacyBigintColumns(exec, tableName, definition, dialect);
    await rewriteLegacyUntypedNumbers(exec, tableName, definition, dialect);
};

/** The one-shot storage rewrites that apply to a table (none for a table with no bigint / untyped column). */
const legacyRewrites = (tableName: string, definition: SchemaLike["tables"][string]): LegacyColumnRewrite[] =>
    [bigintRewrite(tableName, definition), untypedRewrite(tableName, definition)].filter((rewrite) => rewrite.fields.length > 0);

/**
 * Provision every `.global()` table one statement at a time: the original, engine-agnostic path. Each statement is its own
 * awaited round trip, and later statements read what earlier ones created. Kept as the fallback for an exec with no `batch`
 * and for any table the batched planner will not handle (drift that needs an ALTER, a changed index, an unfinished rewrite).
 */
const provisionGlobalTablesSequentially = async (exec: SqlCtxExec, schema: SchemaLike, dialect: SqlDialect, only?: ReadonlySet<string>): Promise<void> => {
    let ledgerReady = false;

    for (const [tableName, definition] of Object.entries(schema.tables)) {
        if (definition.shardMode?.kind !== "global" || (only !== undefined && !only.has(tableName))) {
            continue;
        }

        // Lazily, so a pass that has nothing to provision (the batched route's empty remainder) spends no round trip on it.
        if (!ledgerReady) {
            ledgerReady = true;
            // eslint-disable-next-line no-await-in-loop -- once, before the first table.
            await ensureIndexLedger(
                exec,
                dialect,
                Object.entries(schema.tables)
                    .filter(([, other]) => other.shardMode?.kind === "global")
                    .map(([name]) => name),
            );
        }

        // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the single shared D1 connection; the table must exist before its indexes.
        await provisionGlobalTable(exec, tableName, definition, dialect);
    }
};

/**
 * Whether a table's companion tables belong in the `.global()` database.
 *
 * Deliberately looser than `runSqlGlobalTableMigrations`, which provisions base
 * tables only for `shardMode.kind === "global"`: a `SchemaLike` caller may
 * legitimately omit `shardMode` altogether, and excluding those would silently
 * stop provisioning companions a table does want. What it DOES exclude is an
 * explicit `root` or `shardBy` table — its rows live in the Durable Objects, so
 * a `__agg_`/`__rank_` table created for it here is an orphan nothing ever
 * writes to and nothing ever reads. Same rule, same reasoning, as
 * `globalSearchIndexes`.
 */
const companionsBelongHere = (definition: SchemaLike["tables"][string]): boolean =>
    definition.shardMode === undefined || definition.shardMode.kind === "global";

/**
 * Materialize the `__agg_<index>` companion tables for every declared
 * `aggregateIndex` on a global table. Global tables in Lunora ship their own
 * DDL — counter tables are opt-in so production hosts can decide where they
 * live. Tests and dev hosts can call this once after their schema migration to
 * unlock O(1) counts.
 *
 * Idempotent (`CREATE TABLE IF NOT EXISTS`).
 */
const runSqlAggregateMigrations = async (exec: SqlCtxExec, schema: SchemaLike, dialect: SqlDialect): Promise<void> => {
    const { integer, key, real } = dialect.companionTypes;

    for (const [tableName, definition] of Object.entries(schema.tables)) {
        const indexes = definition.aggregateIndexes;

        if (!indexes || indexes.length === 0 || !companionsBelongHere(definition)) {
            continue;
        }

        for (const index of indexes) {
            const aggTable = aggregateTableName(tableName, index.name);

            // `__value__` is op-aware now (count / running sum / extreme — NULL
            // for an empty min/max group) and `__count__` tracks the row count
            // (avg divisor + empty-group detection). It is nullable; the pre-
            // reducer-aware shape declared it `NOT NULL`.
            // eslint-disable-next-line no-await-in-loop -- DDL statements run sequentially on the single shared connection.
            await queryRun(
                exec,
                dialect,
                sql`CREATE TABLE IF NOT EXISTS ${sql.identifier(aggTable)} (${sql.identifier("__key__")} ${sql.raw(key)} PRIMARY KEY, ${sql.identifier("__value__")} ${sql.raw(real)}, ${sql.identifier("__count__")} ${sql.raw(integer)} NOT NULL DEFAULT 0)`,
            );

            // Alpha-era companion-rebuild caveat (SQLite/D1 only): a binding that
            // materialized this table before `__count__` existed gets the column
            // added here (defaulted 0). `CREATE TABLE IF NOT EXISTS` won't reshape
            // an existing table. Fresh PG/MySQL tables are created with `__count__`
            // already, so this legacy reshape is skipped off SQLite.
            if (dialect.name === "sqlite") {
                // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared connection.
                await addColumnIfMissing(exec, dialect, aggTable, "__count__", `${integer} NOT NULL DEFAULT 0`);
            }
        }
    }
};

/**
 * A rank btree index column. MySQL can't index a full VARCHAR(768)/TEXT column in
 * a *composite* index (3072-byte key limit), so VARCHAR/TEXT key columns get a
 * 191-char utf8mb4 prefix (keeps several columns under the cap); SQLite/Postgres
 * — and number/real columns everywhere — index in full.
 */
const rankIndexColumn = (dialect: SqlDialect, column: string, direction: "ASC" | "DESC", needsPrefix: boolean): SQL => {
    // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
    const reference = dialect.name === "mysql" && needsPrefix ? sql`${sql.identifier(column)}(191)` : sql`${sql.identifier(column)}`;

    return sql`${reference} ${sql.raw(direction)}`;
};

/** The rank btree key tuple in sort order: `__partition__`, the sort columns, then `__id__` — each prefixed where MySQL's type demands it. */
const rankBtreeColumns = (dialect: SqlDialect, index: RankIndexDefinitionLike, definition: SchemaLike["tables"][string]): SQL[] => {
    // __partition__/__id__ are the VARCHAR(768) `key` type → always prefixed on MySQL.
    const columns: SQL[] = [rankIndexColumn(dialect, "__partition__", "ASC", true)];

    for (const [i, sortKey] of index.sortBy.entries()) {
        const validator = definition.shape[sortKey.field];
        const needsPrefix = validator !== undefined && dialect.indexKeyPrefix?.(effectiveColumnKind(validator)) !== undefined;

        columns.push(rankIndexColumn(dialect, sortColumnName(i), sortKey.direction === "desc" ? "DESC" : "ASC", needsPrefix));
    }

    columns.push(rankIndexColumn(dialect, "__id__", "ASC", true));

    return columns;
};

/** Each rank sort column is typed by its source field's kind (the same type + serialized form the main table uses), so it accepts the stored sort key and orders correctly. A generic BLOB would reject the value on Postgres (BYTEA is strict). */
const rankSortColumnDefs = (dialect: SqlDialect, index: RankIndexDefinitionLike, definition: SchemaLike["tables"][string]): SQL[] =>
    index.sortBy.map((sortKey, i) => {
        const validator = definition.shape[sortKey.field];
        const columnType = dialect.columnType(validator ? effectiveColumnKind(validator) : undefined);

        return sql`${sql.identifier(sortColumnName(i))} ${sql.raw(columnType)}`;
    });

const SORT_COLUMN_NAME = /__sort_k\d+__/gu;

/**
 * Drop a rank companion whose `__sort_k<i>__` columns no longer match the declared `sortBy`. `CREATE TABLE IF NOT EXISTS`
 * never reshapes a table that exists, so a `sortBy` that gained a key leaves the companion without the column its rebuild
 * INSERTs into, and every write to the source table fails with "no such column". The companion is derived data, rebuilt
 * from the source rows on the next touch (`ensureRankBackfilled`); dropping the table takes its btree index with it.
 *
 * SQLite only, read from the stored `CREATE TABLE` text because D1's authorizer refuses `PRAGMA table_info`.
 */
const dropRankCompanionIfColumnsChanged = async (
    exec: SqlCtxExec,
    dialect: SqlDialect,
    rankTable: string,
    sortColumns: ReadonlyArray<string>,
    catalog: TableCatalog,
): Promise<TableCatalog> => {
    // An absent table has nothing to drop.
    if (dialect.name !== "sqlite" || catalog.table === undefined) {
        return catalog;
    }

    const held = catalog.table.match(SORT_COLUMN_NAME) ?? [];

    if (held.length === sortColumns.length && held.every((name, i) => name === sortColumns[i])) {
        return catalog;
    }

    await queryRun(exec, dialect, sql`DROP TABLE ${sql.identifier(rankTable)}`);

    // Dropping the table takes its indexes with it, so nothing of the old catalog still holds.
    return { indexes: new Map(), table: undefined };
};

/**
 * Materialize the `__rank_<index>` companion tables for every declared
 * `rankIndex` on a global table. Mirrors `runSqlAggregateMigrations` — same
 * opt-in pattern so production hosts decide whether to spend the DDL.
 *
 * Idempotent (`CREATE TABLE IF NOT EXISTS` + `createIndexIfNotExists`).
 */
const runSqlRankMigrations = async (exec: SqlCtxExec, schema: SchemaLike, dialect: SqlDialect): Promise<void> => {
    const { key } = dialect.companionTypes;

    for (const [tableName, definition] of Object.entries(schema.tables)) {
        const indexes = definition.rankIndexes;

        if (!indexes || indexes.length === 0 || !companionsBelongHere(definition)) {
            continue;
        }

        for (const index of indexes) {
            // A rebuild inserts `__id__`, `__partition__` and every sort key in one statement, with the fence's two
            // parameters: a wider tuple could never be rebuilt, so it is refused here rather than when it first is.
            const maxSortKeys = MAX_BOUND_PARAMETERS - 4;

            if (index.sortBy.length > maxSortKeys) {
                throw new LunoraError(
                    "BAD_REQUEST",
                    `rank index "${index.name}" on ${tableName} has ${String(index.sortBy.length)} sort keys; at most ${String(maxSortKeys)} fit the ${String(MAX_BOUND_PARAMETERS)} parameters one statement binds`,
                );
            }

            const rankTable = rankTableName(tableName, index.name);
            const sortColumnDefs = rankSortColumnDefs(dialect, index, definition);

            // eslint-disable-next-line no-await-in-loop -- one targeted read per companion, before its DDL.
            const rankCatalog = await readTableCatalog(exec, dialect, rankTable);

            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared connection; a reshaped companion goes before its CREATE below.
            const companionCatalog = await dropRankCompanionIfColumnsChanged(
                exec,
                dialect,
                rankTable,
                index.sortBy.map((_, i) => sortColumnName(i)),
                rankCatalog,
            );

            const columnPart = sortColumnDefs.length > 0 ? sql`, ${sql.join(sortColumnDefs, sql`, `)}` : sql``;

            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared connection; the table must exist before its index below.
            await queryRun(
                exec,
                dialect,
                sql`CREATE TABLE IF NOT EXISTS ${sql.identifier(rankTable)} (${sql.identifier("__id__")} ${sql.raw(key)} PRIMARY KEY, ${sql.identifier("__partition__")} ${sql.raw(key)} NOT NULL${columnPart})`,
            );

            const orderedColumns = rankBtreeColumns(dialect, index, definition);
            const btreeName = `${tableName}__rank_${index.name}__btree`;

            const btree = { columns: sql.join(orderedColumns, sql`, `), name: btreeName, refs: [], table: rankTable, unique: false };

            // A flipped sort direction changes the btree's column list under the same name.
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared D1 connection (the CREATE INDEX follows its CREATE TABLE).
            await dropIndexIfShapeChanged(exec, dialect, btree, companionCatalog);
            // eslint-disable-next-line no-await-in-loop -- DDL runs sequentially on the shared D1 connection (the CREATE INDEX follows its CREATE TABLE).
            await createIndexIfNotExists(exec, dialect, btree);
            recordCreatedIndex(companionCatalog, dialect, btree);
        }
    }
};

export type { GlobalIndexSpec, LegacyColumnRewrite };
export {
    declaredIndexColumnList,
    foldIdentifier,
    globalTableColumnsDdl,
    globalTableIndexSpecs,
    INDEX_LEDGER_TABLE,
    indexColumnList,
    indexLedgerDdl,
    indexShapeChanged,
    legacyRewrites,
    legacyRowPredicate,
    MIGRATION_STATE_TABLE,
    provisionGlobalTable,
    provisionGlobalTablesSequentially,
    recordIndexStatement,
    runSqlAggregateMigrations,
    runSqlRankMigrations,
    undeclaredFrameworkIndexes,
};
