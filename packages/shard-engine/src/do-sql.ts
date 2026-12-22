/**
 * The DO store's shared SQL string/expression helpers, extracted from
 * `ctx-db.ts` so both `ctx-db.ts` and its sibling modules (notably
 * `ctx-db-migrations`) build the same `json_extract(__doc__, …)` paths,
 * identifier quoting, `CREATE INDEX` scaffold, aggregate-counter columns, and
 * the shared row/column shape probes from one place.
 *
 * These are pure helpers over the DO's column layout: `DOC_COLUMN` is the
 * stored JSON document column, `jsonPath`/`qualifiedJsonPath` map schema field
 * names onto the literal `json_extract` (or the dedicated `id`/`_creationTime`
 * columns), and their `…Sql` twins wrap the literal path in `dsql.raw` so
 * SQLite's expression indexes still match. `serializeSqlValue` is re-exported
 * from `./serialize-sql` so callers have a single SQL-helper import surface.
 */

import { LunoraError } from "@lunora/errors";
import { decodeWire, encodeWire, needsWireEncoding, WIRE_TAG } from "@lunora/wire";
import { sql as dsql } from "drizzle-orm";

import type { KindedValidator } from "../../../shared/effective-kind";
import { effectiveKind } from "../../../shared/effective-kind";
import type { RangeOperandType } from "../../../shared/json-field-path";
import { FieldPathError, isFieldPath, splitFieldPath, SQLITE_JSON_TYPE_NAMES } from "../../../shared/json-field-path";
import { jsonPathSegment } from "../../../shared/json-path-segment";
import { quoteIdentifier } from "../../../shared/quote-identifier";
import { foldIdentifier } from "../../../shared/sql-identifier";
import type { ColumnMetaLike, SqlExec, TableDefinitionLike } from "./ctx-db";
import { runDrizzle } from "./do-exec";
import { renderSql } from "./drizzle";
import { decodeBigintSqlKey, mayHoldProjectedValue, sqlComparableProjection } from "./sql-projection";
/** The stored JSON document column every DO table carries alongside `id` / `_creationTime`. */
const DOC_COLUMN = "__doc__";

/**
 * Reserved top-level key inside the `__doc__` blob holding the **wire-tagged
 * originals** of the top-level fields that {@link encodeDocJson} projected to a
 * SQL-comparable scalar. See {@link encodeDocJson} for why the projection
 * exists. Named for its contents: it holds the values SQL canNOT read, not the
 * ones it can.
 *
 * **Nothing upstream reserves this name.** The only reserved-name enforcement in
 * the stack is `RESERVED_TABLE_NAMES` in `@lunora/codegen`'s `discover/schema`,
 * which covers TABLE names colliding with `ctx.db` members, and
 * `SYSTEM_INDEX_FIELDS` in `@lunora/server`'s `schema`, which is the two-entry
 * list `["_creationTime", "_id"]` of indexable system fields. Neither prohibits
 * a user field name, and there is no `__`-prefix guard anywhere.
 *
 * {@link encodeDocJson} therefore refuses the name itself. That guard is
 * **prospective**: it stops new writes, and it cannot speak for a row already on
 * disk that carries the name from before it existed. {@link decodeDocJson}
 * narrows the remaining exposure by claiming the key only when its value is a
 * plain object — a scalar or array under this name is left where it is rather
 * than spread across the document — but a pre-existing plain-object field of
 * this exact name would still be hoisted. No released version has ever written
 * it, so the window is a schema that declared the name independently.
 */
const DOC_ORIGINALS_KEY = "__originals__";

/**
 * Suffix of the default-order index on a table. It is the only framework index on
 * the table itself: the rank, geo, aggregate and search companions (`__rank_`,
 * `__geo_`, `__agg_`, `__fts_`) index their own companion tables, so a lookup by
 * `tbl_name` never sees them. A declared index named `_x` is `<table>__x`, which
 * is why the exclusion is this exact name and not the whole `<table>__` prefix.
 */
const BY_CREATION_INDEX_SUFFIX = "__by_creation";

/** Suffix of the framework index behind a `.ttl()` table's expiry sweep. */
const TTL_INDEX_SUFFIX = "__ttl";

/**
 * Reserved table recording the secondary and `.unique()` indexes the migration pass created, by name. It decides which
 * index the pass may drop: an index someone made by hand is not in it, however closely its name and SQL resemble ours.
 * `name` compares case-insensitively because SQLite does for an index name.
 */
const INDEX_LEDGER_TABLE = "__lunora_framework_indexes";

/**
 * Encode a document into the `__doc__` blob's on-disk string form.
 *
 * Two things happen, in this order.
 *
 * First, top-level `bigint` / bytes fields are projected to a SQL-comparable
 * scalar via {@link sqlComparableProjection} — the same function the query side
 * binds through — and their wire-tagged originals are parked under
 * {@link DOC_ORIGINALS_KEY}. `json_extract(__doc__, '$.f')` is the only way this
 * store reads a field — every `where`, `.index()`, `ORDER BY` and SQL-scan
 * aggregate goes through it — and it addresses top-level fields exclusively.
 * Storing a `bigint` in its tagged-array form put the array's raw JSON text on
 * the other side of all of those: `filter`/`withIndex` silently matched nothing,
 * `SUM` read 0, `MAX` handed the raw tagged string back to the caller. The
 * projection is what makes those answers right; the parked original is what
 * keeps the round-trip exact, since the projection is a sort key rather than the
 * value.
 *
 * Second, whatever remains goes through `encodeWire` (`packages/wire/src/wire-codec.ts`),
 * which covers the nested leaves SQL never addresses — a `bigint` inside a
 * `v.object()`, a `v.bytes()` in an array — plus `Date`/`Map`/`Set`.
 *
 * A document with none of those leaves is untouched by both steps and encodes
 * byte-identically to plain `JSON.stringify` — the property the OCC
 * compare-and-swap and every already-stored row depend on.
 * @throws LunoraError `BAD_REQUEST` when the document declares the reserved {@link DOC_ORIGINALS_KEY} field, or holds a value no codec can store (a class instance, a cycle, nesting past the wire codec's 64-level cap)
 */
const encodeDocJson = (document: Record<string, unknown>): string => {
    // Refuse the reserved key rather than clobber it. Both outcomes of letting
    // it through are silent data loss ON WRITE: a projected document overwrites
    // the user's value with the originals map, and one with nothing to project
    // still decodes as though the key were ours — spreading the user's own
    // object up to the top level and dropping the field. Nothing upstream
    // rejects the name (see DOC_ORIGINALS_KEY), so this is the only guard.
    if (Object.hasOwn(document, DOC_ORIGINALS_KEY)) {
        throw new LunoraError(
            "BAD_REQUEST",
            `"${DOC_ORIGINALS_KEY}" is reserved by the row store's document encoding and cannot be used as a field name — rename the field`,
        );
    }

    let projected: Record<string, unknown> | undefined;
    let originals: Record<string, unknown> | undefined;

    for (const [field, value] of Object.entries(document)) {
        const comparable = sqlComparableProjection(value);

        if (comparable !== undefined) {
            // Cloned lazily and in insertion order, so a document needing no
            // projection stays byte-identical and one that does only gains the
            // reserved key, at the end.
            projected ??= { ...document };
            // Null-prototype: a field literally named `__proto__` would otherwise
            // hit `Object.prototype`'s setter and the value would vanish instead
            // of being parked. The wire codec guards the same key for the same
            // reason.
            originals ??= Object.create(null) as Record<string, unknown>;
            projected[field] = comparable;
            originals[field] = value;
        }
    }

    if (projected && originals) {
        projected[DOC_ORIGINALS_KEY] = originals;
    }

    const source = projected ?? document;

    try {
        // `encodeWire` is identity for pure JSON, so for a document with no
        // wire-typed leaf — the overwhelmingly common case — it rebuilds the whole
        // tree only for `JSON.stringify` to discard it. Ask first and skip it.
        return needsWireEncoding(source) ? JSON.stringify(encodeWire(source)) : JSON.stringify(source);
    } catch (error: unknown) {
        // `encodeWire` throws a bare `TypeError` for a non-plain object and a
        // `RangeError` past its depth cap. Unwrapped, both reach the caller as
        // an opaque redacted `RPC_FAILED`; re-thrown as a typed error the
        // writer names what it could not store.
        throw new LunoraError("BAD_REQUEST", `this document cannot be stored: ${error instanceof Error ? error.message : String(error)}`);
    }
};

/**
 * Inverse of {@link encodeDocJson}. `decodeWire` runs first (only when the text
 * can hold a tag; a plain row is returned as parsed) and turns every
 * tagged leaf — including the ones parked under {@link DOC_ORIGINALS_KEY} —
 * back into real `bigint`/`ArrayBuffer`/`Date` values, so restoring the
 * projected fields is a plain overwrite.
 *
 * Accepts every blob this store has ever written: a pre-codec plain-JSON row
 * (no sentinel, no reserved key — `decodeWire` is the identity on it) and a row
 * written while `bigint`s were stored tagged in place (the sentinel decodes;
 * there is nothing to un-project).
 */
const decodeDocJson = (raw: string): Record<string, unknown> => {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    // `encodeWire` output carries the tag verbatim, so a row without it decodes to a copy of what `JSON.parse` returned;
    // skipping that copy is the common case. A `\u` escape could spell the tag in a blob written by raw SQL, so it
    // takes the slow path too.
    const decoded = raw.includes(WIRE_TAG) || raw.includes(String.raw`\u`) ? (decodeWire(parsed) as Record<string, unknown>) : parsed;
    const originals = decoded[DOC_ORIGINALS_KEY];

    // Claim the key only when it looks like ours. `encodeDocJson` always writes
    // a plain object here, so a scalar or array under this name predates the
    // write guard and belongs to the user — spreading a string would explode it
    // into `{"0":"h","1":"e",…}`, which is worse than leaving it alone.
    //
    // Read the key before destructuring, not as part of it: almost no document
    // carries projected originals, and a rest-destructure copies every OTHER
    // field into a fresh object to isolate one that is usually absent — a full
    // per-document allocation, on every row of every read, discarded unused by
    // the early return below.
    if (originals === null || typeof originals !== "object" || Array.isArray(originals)) {
        return decoded;
    }

    const fields = { ...decoded };

    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- DOC_ORIGINALS_KEY is a module constant, not caller input; the rule guards against attacker-chosen keys. The spread above is what creates own properties correctly, which a per-key assignment loop would not for a field literally named `__proto__`.
    delete fields[DOC_ORIGINALS_KEY];

    return { ...fields, ...(originals as Record<string, unknown>) };
};

/** The geohash-companion table name for `.geoIndex(name)` on `table` (mirrors `ftsTableName`'s `__fts_` convention). */
const geoTableName = (table: string, indexName: string): string => `${table}__geo_${indexName}`;

/** The segments of a dotted field name, as a `VALIDATION_ERROR` when it is malformed or too deep. */
const pathSegments = (field: string): string[] => {
    try {
        return splitFieldPath(field);
    } catch (error) {
        if (error instanceof FieldPathError) {
            throw new LunoraError("VALIDATION_ERROR", error.message);
        }

        throw error;
    }
};

/**
 * Shared body of {@link jsonPath} / {@link qualifiedJsonPath}; `prefix` is `""`
 * or a quoted `"table".` qualifier. Internal columns live alongside the doc;
 * expose them via the dedicated stored column so SQLite can hit the regular
 * index lookup path instead of decoding JSON.
 */

/**
 * The SQL string literal of a document path: `'$.profile.plan'`. Two grammars, both owed, in this order:
 * `jsonPathSegment` quotes each key for SQLite's JSON-path grammar, then `'` doubling escapes the finished path for
 * the literal it sits in. A dotted name is a path into an object column (`profile.plan`): each segment is quoted
 * on its own and the dots between them stay, so SQLite descends through the objects. A column name is an
 * identifier, so a dot is never part of one.
 */
const jsonPathLiteral = (field: string): string => {
    const path = isFieldPath(field)
        ? pathSegments(field)
              .map((segment) => jsonPathSegment(segment))
              .join(".")
        : jsonPathSegment(field);

    return `'$.${path.replaceAll("'", "''")}'`;
};

const documentPath = (prefix: string, field: string): string => {
    if (field === "_id" || field === "id") {
        return `${prefix}id`;
    }

    if (field === "_creationTime") {
        return `${prefix}_creationTime`;
    }

    return `json_extract(${prefix}${DOC_COLUMN}, ${jsonPathLiteral(field)})`;
};

const jsonPath = (field: string): string => documentPath("", field);

/**
 * The test that the leaf at path `field` is a JSON value of `type`: `json_type(__doc__, '$.a.b') IN (…)`, built from
 * the same path literal as {@link jsonPath} so it addresses the leaf the comparison reads. `json_extract` flattens a
 * boolean to `1` or `0`, so the comparison alone cannot tell `true` from the number `1`; the type can. A JSON `null`
 * leaf is NULL here, as it is in the comparison, so a `NOT` over the range treats it like a missing key.
 * @throws LunoraError `VALIDATION_ERROR` for a malformed or too-deep path.
 */
const jsonTypeGuard = (field: string, type: RangeOperandType): string =>
    `NULLIF(json_type(${DOC_COLUMN}, ${jsonPathLiteral(field)}), 'null') IN (${SQLITE_JSON_TYPE_NAMES[type]})`;

/**
 * Table-qualified twin of {@link jsonPath}, for the correlation refs in a
 * pushed-down EXISTS subquery: the parent side must name the outer table and
 * the child side its alias, so neither binds to the wrong scope on a
 * self-relation. Mirrors `jsonPath`'s `_id`/`id`/`_creationTime` column mapping.
 */
const qualifiedJsonPath = (table: string, field: string): string => documentPath(`${quoteIdentifier(table)}.`, field);

/**
 * Reverse one `GROUP BY` group-key value read straight off
 * `json_extract(__doc__, '$.field')`.
 *
 * SQLite has no boolean, so a stored JSON `true` extracts as the INTEGER `1`.
 * The companion-indexed `groupBy` decodes its key tuple through `decodeWire` and
 * hands back a real `true`, so the same query answered two different TYPES
 * depending on whether an aggregate index happened to cover it — and a caller's
 * `groups.find((group) => group.key.flag === true)` was `undefined` on the scan
 * path. The declared kind is the only thing that can tell 1-the-boolean from
 * 1-the-number, so the reversal is driven off it.
 *
 * A bigint is stored as its padded sort key, in an untyped column too, so a column
 * that may hold one is decoded back to the bigint a document read returns.
 *
 * `effectiveKind`, so `v.optional(v.boolean())` answers like `v.boolean()`.
 * @returns the value in its JS form
 */
const decodeGroupKeyValue = (validator: KindedValidator | undefined, value: unknown): unknown => {
    if (validator === undefined) {
        return value;
    }

    if (typeof value === "string") {
        return mayHoldProjectedValue(validator) ? (decodeBigintSqlKey(value) ?? value) : value;
    }

    return (value === 0 || value === 1) && effectiveKind(validator) === "boolean" ? value === 1 : value;
};

/**
 * Memo for {@link tableColumns}, keyed by the definition object itself.
 *
 * A table definition is built once from the schema and never mutated after
 * construction — a migration produces a NEW definition rather than editing the
 * live one — so the derived column list is a per-definition constant. Keyed
 * weakly so a definition dropped by a schema swap takes its entry with it.
 */
const TABLE_COLUMNS_CACHE = new WeakMap<TableDefinitionLike, ReadonlyArray<readonly [string, ColumnMetaLike]>>();

/**
 * The schema-declared columns of a table, as `[field, columnMeta]` pairs (skips
 * fields without a `.column()` validator meta).
 *
 * Memoized because it is on the write path, not merely because it repeats:
 * `applyInsertDefaults` calls it on every insert and `applyOnUpdate` on every
 * patch/replace, and each call walked `Object.entries(shape)` and built a fresh
 * array of fresh pairs — allocation proportional to the table's width, per row
 * written, to rebuild a value that cannot have changed.
 *
 * The returned array is shared and frozen, and so is every pair in it. This
 * function is exported from the package root, so "shared" cannot be left to a
 * doc comment: a caller that pushed to the array — or reassigned a pair's column
 * meta — would poison the memo for every later write on that table, and the
 * symptom, `.default()` values silently no longer applying, is data loss that no
 * test would attribute back here. Freezing costs one call per column per table,
 * once, and turns the mutation into an immediate throw instead.
 */
const tableColumns = (definition: TableDefinitionLike): ReadonlyArray<readonly [string, ColumnMetaLike]> => {
    const cached = TABLE_COLUMNS_CACHE.get(definition);

    if (cached !== undefined) {
        return cached;
    }

    const columns: (readonly [string, ColumnMetaLike])[] = [];

    for (const [field, validator] of Object.entries(definition.shape)) {
        const column = validator._meta?.column;

        if (column) {
            columns.push(Object.freeze<readonly [string, ColumnMetaLike]>([field, column]));
        }
    }

    Object.freeze(columns);
    TABLE_COLUMNS_CACHE.set(definition, columns);

    return columns;
};

/**
 * @returns the parsed document fields, or `undefined` when the row is absent
 */
const rowToDocument = (row: Record<string, unknown> | undefined): Record<string, unknown> | undefined => {
    if (!row) {
        return undefined;
    }

    const raw = row[DOC_COLUMN];
    let parsed: Record<string, unknown>;

    if (typeof raw === "string") {
        parsed = decodeDocJson(raw);
    } else if (raw && typeof raw === "object") {
        parsed = raw as Record<string, unknown>;
    } else {
        parsed = {};
    }

    const { id } = row;

    if (typeof id === "string") {
        parsed["_id"] = id;
    }

    const creationTime = row["_creationTime"];

    if (typeof creationTime === "number") {
        parsed["_creationTime"] = creationTime;
    }

    return parsed;
};

/**
 * Parse a stored row into a document, yielding `undefined` for an unparseable
 * blob rather than throwing — the tolerant twin of {@link rowToDocument}.
 *
 * Every caller that walks *many* rows wants this one: the search backfill and
 * the LIKE-scan search both read whole pages, and one corrupt document there
 * would otherwise take down a shard's cold start or every search on the table,
 * rather than costing the single row it belongs to. Callers reading one row by
 * id want the throw, so this is a separate function rather than a flag.
 */
const tryRowToDocument = (row: Record<string, unknown> | undefined): Record<string, unknown> | undefined => {
    try {
        return rowToDocument(row);
    } catch {
        return undefined;
    }
};

/**
 * Memoized per-`SqlExec` FTS5 capability probe. Cloudflare Durable Objects ship
 * SQLite with FTS5; `node:sqlite` (used in tests) does not. We create and drop a
 * throwaway virtual table once per handle and cache the result — the DO's `sql`
 * object is stable for the object's lifetime, so this runs at most once per DO.
 */
const ftsAvailabilityCache = new WeakMap<SqlExec, boolean>();

/**
 * Key under which a wrapping handle (the writer's read-byte meter) exposes the
 * handle it wraps. A writer is built per dispatch, so its wrapper is too; keying
 * the probe cache on the wrapper would re-run the probe — a CREATE and a DROP —
 * on every write to a searchable table.
 */
const WRAPPED_SQL = Symbol("lunora.wrappedSql");

/** The handle under a wrapping handle, or `sql` itself when it wraps nothing. */
const unwrapSql = (sql: SqlExec): SqlExec => (sql as { [WRAPPED_SQL]?: SqlExec })[WRAPPED_SQL] ?? sql;

/**
 * Whether this engine has FTS5. `existingFtsTable`, when the caller has already seen an FTS5 virtual table in
 * `sqlite_master`, is read first: preparing a read on it loads the module, so a build without FTS5 fails there and the
 * CREATE/DROP probe below is skipped on a warm wake.
 */
const isFtsAvailable = (wrapper: SqlExec, existingFtsTable?: string): boolean => {
    const sql = unwrapSql(wrapper);
    const cached = ftsAvailabilityCache.get(sql);

    if (cached !== undefined) {
        return cached;
    }

    if (existingFtsTable !== undefined) {
        try {
            runDrizzle(sql, dsql`SELECT 1 FROM ${dsql.identifier(existingFtsTable)} LIMIT 0`).toArray();
            ftsAvailabilityCache.set(sql, true);

            return true;
        } catch {
            // A failed read is not proof that FTS5 is missing; the write probe below decides.
        }
    }

    let available: boolean;

    try {
        runDrizzle(sql, dsql`CREATE VIRTUAL TABLE IF NOT EXISTS ${dsql.identifier("__lunora_fts_probe")} USING fts5(x)`);
        available = true;
    } catch {
        available = false;
    } finally {
        // Always attempt the DROP so the probe table never lingers — if the
        // CREATE threw, the IF EXISTS makes the DROP a no-op; if the CREATE
        // succeeded but a later statement threw (today there isn't one,
        // but keep the invariant for future probes), the DROP still runs.
        try {
            runDrizzle(sql, dsql`DROP TABLE IF EXISTS ${dsql.identifier("__lunora_fts_probe")}`);
        } catch {
            // The probe table cleanup is best-effort; swallow so the
            // availability decision still propagates.
        }
    }

    ftsAvailabilityCache.set(sql, available);

    return available;
};

/**
 * Every filtered read this store emits ends `ORDER BY _creationTime ASC, id ASC`
 * (the default total order; see `compileOrderByText`). An index on the filter
 * expressions ALONE cannot satisfy that ordering, so SQLite answers
 * `WHERE f = ? ORDER BY _creationTime, id LIMIT n` by reading every matching row
 * into a temp B-tree, sorting it, and returning n:
 *
 * `SEARCH messages USING INDEX messages_by_channel (<expr>=?)` followed by
 * `USE TEMP B-TREE FOR ORDER BY` — sorting every match to return two rows.
 *
 * That makes the most common read in the framework — `.withIndex(f).first()`, a
 * paginated feed — cost O(matching rows) instead of O(limit), and get worse as
 * the table grows rather than staying flat. Measured on `node:sqlite`, a
 * `LIMIT 2` over one key: 35.8us at 250 rows per key, 407.5us at 2500. With the
 * sort keys in the index it is 3.0us and 3.1us — flat, and the temp B-tree is
 * gone from the plan.
 *
 * DESC reads keep the index too (SQLite walks it backwards); only a MIXED
 * direction would still need a partial sort — which is why the implicit `id`
 * tiebreak follows the last sort key's direction (see `tiebreakDirectionFor`),
 * so a descending read stays an index walk rather than producing that shape.
 *
 * The geo and rank companions (in `ctx-db-migrations.ts`) already index their sort keys. This brings
 * the user-declared index in line with them.
 */
const INDEX_SORT_KEYS = dsql`_creationTime, id`;

/** How a sort-keyed index's `CREATE INDEX` statement ends, rendered from {@link INDEX_SORT_KEYS}. */
const INDEX_SORT_KEYS_TAIL = `, ${renderSql("sqlite", INDEX_SORT_KEYS).sql})`;

/**
 * Whether an index that predates the ledger looks like one `ctx-db-migrations.ts` created: named `<table>_<something>` (bar the
 * default-order {@link BY_CREATION_INDEX_SUFFIX} index) and built over the document column's JSON path or ending in the
 * {@link INDEX_SORT_KEYS} suffix. Only used once, to adopt the indexes of a database that has no ledger yet.
 */
const looksFrameworkCreated = (tableName: string, name: string, statement: null | string): boolean =>
    foldIdentifier(name).startsWith(`${foldIdentifier(tableName)}_`) &&
    foldIdentifier(name) !== foldIdentifier(`${tableName}${BY_CREATION_INDEX_SUFFIX}`) &&
    statement !== null &&
    (statement.includes("json_extract(") || statement.trimEnd().endsWith(INDEX_SORT_KEYS_TAIL));

export { quoteIdentifier } from "../../../shared/quote-identifier";
export {
    BY_CREATION_INDEX_SUFFIX,
    decodeDocJson,
    decodeGroupKeyValue,
    DOC_COLUMN,
    DOC_ORIGINALS_KEY,
    encodeDocJson,
    geoTableName,
    INDEX_LEDGER_TABLE,
    INDEX_SORT_KEYS,
    isFtsAvailable,
    jsonPath,
    jsonTypeGuard,
    looksFrameworkCreated,
    qualifiedJsonPath,
    rowToDocument,
    tableColumns,
    tryRowToDocument,
    TTL_INDEX_SUFFIX,
    unwrapSql,
    WRAPPED_SQL,
};

export { serializeSqlValue } from "./serialize-sql";
