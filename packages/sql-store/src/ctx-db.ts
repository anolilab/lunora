/**
 * D1 column-dialect twin of the DO `createShardCtxDb` (`@lunora/shard-engine`).
 *
 * Global (`.global()`) tables live in D1 with a real column-per-field physical
 * schema — not the DO's JSON blob — so `where`/`orderBy`/keyset-cursor refer to
 * actual columns (`"field"`) rather than `json_extract(...)`. The query and
 * cursor logic is identical to the DO path: it reuses the shared keyset/order
 * helpers from `@lunora/shard-engine`, but compiles `WHERE` through the drizzle-emitting
 * `compileWhereSql` with a `WhereSqlStrategy` (column refs + value
 * serialization) so the generated `ctx.db.<table>` facade (1.2.7) is
 * backend-agnostic.
 */

import { LunoraError } from "@lunora/errors";
// eslint-disable-next-line import/no-extraneous-dependencies -- @lunora/search-core is a devDependency on purpose: packem inlines it into this bundle, so it is not a published runtime dep
import {
    assertSearchWithinCap,
    createSearchAnalyzer,
    createSearchBuilder,
    finishSearchPage,
    MAX_SEARCH_TERMS,
    planSearchPage,
    resolveSearchScan,
    searchPageScan,
} from "@lunora/search-core";
import type {
    AggregateIndexDefinitionLike,
    AggregateOptions,
    AggregateResult,
    AggregateTally,
    CascadeVerifier,
    CdcChange,
    CrossShardCountArgs,
    CrossShardReadArgs,
    DatabaseWriterLike,
    DeleteVerifier,
    GroupByEntry,
    GroupByOptions,
    NullPlacement,
    PatchVerifier,
    PatchWriteOptions,
    QueryArgs,
    QueryPage,
    RankIndexDefinitionLike,
    RankPage,
    RankResult,
    SchedulerLike,
    SchemaLike,
    ServerDefaultContextLike,
    SortDirection,
    TableDefinitionLike,
    TableReaderLike,
    TriggerContextLike,
    TriggerEventLike,
    TriggerOpLike,
    TriggerTimingLike,
    WhereInput,
} from "@lunora/shard-engine";
import {
    aggregateSqlFunction,
    aggregateTableName,
    applyInsertDefaults,
    applyOnDelete,
    applySchemaDefaults,
    applySelect,
    assertFlatPredicate,
    assertInsertAllowed,
    assertNoExplicitUndefined,
    assertNoMarkerWrite,
    assertPatchAllowed,
    assertStorableRowId,
    assertValidClientId,
    CDC_LOG_TABLE,
    CDC_LOG_TABLE_SEQ_INDEX,
    cdcForkedError,
    cdcTrimmedError,
    coerceAggregateNumber,
    composeReadPredicate,
    ConflictError,
    CountRlsUnsupportedError,
    CURSOR_PREFIX,
    cursorBelowRetainedFloor,
    DEFAULT_GLOBAL_DATABASE,
    describeRelationWrites,
    encodeAggregateKey,
    encodePartitionKey,
    fanOutScalarCounts,
    findManyPage,
    foldAggregateTally,
    globalDatabaseOf,
    hasTrigger,
    holdsGlobalRows,
    isLiveForCompanion,
    matchesRankStaticWhere,
    matchesStaticWhere,
    mergeWhere,
    normalizeCountArgument,
    normalizeIdStructurally,
    NotFoundError,
    NotUniqueError,
    nullsFirstOf,
    nullsOrderSuffix,
    patchDependsOnRow,
    planWherePushdown,
    RANK_TIEBREAK,
    rankTableName,
    readAggregateValue,
    relationHooks,
    removeUnsetColumns,
    resolvePatch,
    resolveRankPartition,
    resolveRankSeekTuple,
    resolveRelationPredicates,
    resolveWith,
    runPatchIf,
    runRowValidators,
    runTriggers,
    selectIndexForAggregate,
    selectIndexForCount,
    selectIndexForGroupBy,
    softDeleteScope,
    sortColumnName,
    stripReservedPatchFields,
    throwingScheduler,
    tiebreakDirectionFor,
    uniqueIndexFields,
    unsetOnNullColumns,
    WORKERD_SQLITE_LIMITS,
} from "@lunora/shard-engine";
import type { WhereSqlStrategy } from "@lunora/shard-engine/sql";
import { assertNoForgedRelationMarker, compileWhereSql, rankPivotConditionSql, realReferenceSql, serverInList, unionAll } from "@lunora/shard-engine/sql";
import { decodeWire, encodeWire, needsWireEncoding, parseWire } from "@lunora/wire";
import { SQL, sql } from "drizzle-orm";

import { assertWithinBatchCap, resolveBatchCap } from "../../../shared/batch-cap";
import { isFieldPath, readFieldPath, rootOfFieldPath } from "../../../shared/json-field-path";
import { memoizePromise } from "../../../shared/promise-memo";
import asSql from "./as-sql";
import type { LegacyTextColumns } from "./column-provisioning";
import { MYSQL_EXACT_COLLATION, readLegacyTextColumns } from "./column-provisioning";
import { runSqlGlobalTableMigrationsOnce } from "./ctx-db-global-provisioning";
import { runSqlAggregateMigrations, runSqlRankMigrations } from "./ctx-db-migrations";
import type { SearchStage } from "./ctx-db-search";
import { createSearchSync, reconcileSearchRow, runSqlSearch, runSqlSearchMigrations } from "./ctx-db-search";
import { migrateSearchState } from "./ctx-db-search-state";
import findForeignHolder from "./delete-chain";
import type { SqlDialect } from "./dialect-types";
import createPointReadBatcher from "./point-read-batcher";
import { afterBaseRowCommitted } from "./post-commit-error";
import type { QueryTimer } from "./query-timeout";
import { abandonedWork, DEFAULT_QUERY_TIMEOUT_MS, SqlQueryTimeoutError, withQueryTimeout } from "./query-timeout";
import projectRelationPolicies from "./relation-reach";
import type { SqlCtxExec } from "./sql-exec";
import {
    BACKFILL_BATCH_SIZE,
    columnRefSql,
    createIndexIfNotExists,
    decodeRow,
    decodeRows,
    dropIndexIfExists,
    fieldRefSql,
    forEachRowPaged,
    indexState,
    MAX_BOUND_PARAMETERS,
    nextRowVersion,
    nullSafeEqualsSql,
    OCC_VERSION_COLUMN,
    pathContainsNeedle,
    pathInList,
    pathTextReference,
    pathTypeGuardSql,
    physicalColumn,
    queryAll,
    queryBatch,
    queryRun,
    retryCatalogRace,
    runInOrder,
    serializeColumnValue,
    serializeDocumentColumn,
    serializeFieldValue,
    tableColumns,
} from "./sql-exec";
import { effectiveColumnKind, sqliteDecode } from "./value-codec";

/** Order fields that already provide a stable tiebreak (no extra `id` term needed). */
const ID_ORDER_FIELDS = new Set(["_id", "id"]);

/** Exhaustiveness guard for the {@link orderTermsFor} switch: a dialect it does not spell out is a compile error here. */
const assertNeverDialect = (name: never): never => {
    throw new LunoraError("INTERNAL", `no ORDER BY NULL placement for dialect "${String(name)}"`);
};

/** One ORDER BY key as {@link orderTermsFor} reads it. */
type OrderTermKey = { direction: SortDirection; field: string; nullable?: boolean; nulls?: NullPlacement };

/**
 * The ORDER BY terms for one key, with each dialect's NULL placement spelled out.
 *
 * `buildSeekWhere` is shared and dialect-blind: its NULL-aware pivot assumes the
 * SQLite/MySQL default, NULLs FIRST ascending and LAST descending. Postgres is
 * the mirror (`DESC` implies NULLS FIRST), so an ORDER BY that leans on the
 * engine default puts the NULL group on the side the seek does NOT expect. The
 * visible failure is a `desc` page over a nullable column: the seek's
 * `OR col IS NULL` arm re-selects the NULL group, Postgres sorts it back to the
 * top of every page, and with at least `limit` NULL rows the cursor stops
 * advancing and pagination loops on the same page forever.
 *
 * Stating the placement here rather than branching `pivotCondition` on a dialect
 * keeps the seek builder pure and dialect-blind, and fixes the `asc` and
 * null-pivot shapes in the same stroke — they disagreed with the seek on
 * Postgres too, just less visibly.
 *
 * A nullable key only: on a non-nullable column the clause is noise that can cost the index.
 * Postgres always spells the placement out (its default is the mirror of the seek's); SQLite only when
 * the caller asked for a non-default placement; MySQL has no `NULLS` clause in its grammar, so a
 * requested placement becomes a leading `(col IS NULL)` key — NULL rows are `1`, so ascending puts
 * them last and descending first. MySQL's default needs nothing, as it already sorts the seek's way.
 * @returns the ORDER BY terms for the key, in order
 */
const orderTermsFor = (dialect: SqlDialect, key: OrderTermKey): SQL[] => {
    const direction = key.direction === "desc" ? "DESC" : "ASC";
    const nullable = key.nullable === true;
    const term = (placement: string): SQL => sql`${fieldRefSql(dialect, key.field)} ${sql.raw(`${direction}${placement}`)}`;

    switch (dialect.name) {
        case "mysql": {
            const column = term("");

            if (!nullable || key.nulls === undefined) {
                return [column];
            }

            return [sql`(${fieldRefSql(dialect, key.field)} IS NULL) ${sql.raw(key.nulls === "first" ? "DESC" : "ASC")}`, column];
        }
        case "postgres": {
            return [term(nullable ? nullsOrderSuffix(nullsFirstOf(key)) : "")];
        }
        case "sqlite": {
            return [term(nullable && key.nulls !== undefined ? nullsOrderSuffix(nullsFirstOf(key)) : "")];
        }
        default: {
            return assertNeverDialect(dialect.name);
        }
    }
};

/**
 * Drizzle `ORDER BY` list — the SQL-object twin of `@lunora/shard-engine`'s
 * string `compileOrderByText`: each key as `<col> ASC|DESC`, with an `id`
 * tiebreak appended unless an id field is already ordered (keeps paging
 * deterministic).
 *
 * The tiebreak follows the last key's direction, via the shared
 * `tiebreakDirectionFor`. Declared indexes here now carry the same
 * `(<fields>, _creationTime, id)` sort keys the DO builds (see
 * `indexSortKeys` below), and `normalizeOrderKeys` splices `_creationTime` in
 * ahead of the tiebreak, so an ordered read is an index walk on this backend
 * too — a single direction throughout is what keeps it one.
 *
 * NULL placement is the other half of that agreement — see {@link orderTermsFor}.
 */
const compileOrderBySql = (keys: ReadonlyArray<OrderTermKey>, dialect: SqlDialect): SQL => {
    const parts = keys.flatMap((key) => orderTermsFor(dialect, key));

    if (!keys.some((key) => ID_ORDER_FIELDS.has(key.field))) {
        // No adaptation: the helper reads `direction` off the last key and
        // nothing else, so the keys go in as they are.
        const tiebreak = tiebreakDirectionFor(keys);

        parts.push(sql`${columnRefSql("id")} ${sql.raw(tiebreak === "desc" ? "DESC" : "ASC")}`);
    }

    return sql.join(parts, sql`, `);
};

/**
 * What a sibling-database relation read carries: the cross-shard envelope plus the page bounds. A through predicate reads
 * its join rows in capped pages and treats a reader that ignores `limit` as broken, so the bounds must reach the reader.
 */
type CrossDatabaseReadArgs = CrossShardReadArgs & { cursor?: null | string; limit?: number };

interface SqlCtxDbOptions {
    /**
     * Resolved request auth handed to `.serverDefault(fn)` column factories so
     * server-trusted columns (owner/tenant ids) stamp from the verified caller,
     * never the client. The generated worker passes the per-request identity;
     * absent it, server-trusted columns stamp the anonymous slice (`userId: null`).
     */
    auth?: ServerDefaultContextLike["auth"];

    /**
     * Opt into change-data-capture: when `true`, every committed write appends a
     * post-image to the `__cdc_log` table (created lazily alongside the other
     * companion tables). Backs CDC streaming export for `.global()` tables — the
     * log is for export/CDC consumers, NOT point-in-time recovery: D1's PITR is
     * the platform's own Time Travel (`wrangler d1 time-travel restore`), an
     * atomic restore, not a changelog replay. Leave undefined for zero-cost
     * legacy behaviour.
     */
    cdc?: boolean;

    /**
     * How long `.global()` changelog entries are kept, in milliseconds. Absent
     * (the default) means forever — the log grows for the life of the database.
     *
     * Opt-in for the same reason the shard-local windows are, and the reason is
     * not caution: this log's streaming-export consumers hold opaque cursors
     * issued outside this deployment, and nothing here can see where they sit.
     * A default window would be a guess whose failure mode is silent data loss
     * in someone's warehouse. A deployment that wants the log bounded states a
     * window it knows covers its consumers; `.global()` shape pollers are then
     * protected exactly, by the floor this read path reports rather than by the
     * window. See `sweepSqlCdcRetention`.
     *
     * Time rather than rows because the log is SHARED: every shard in every
     * region writes it, so a row count is not a bound any single consumer can
     * reason about, while "older than N" is exactly what they compare their own
     * lag against.
     *
     * Setting it costs one index write per `.global()` write: the first sweep
     * builds `__cdc_log_ts` so a pass with nothing expired is one index seek
     * rather than a walk of the log (on D1, a billed row written per append
     * against reads of the whole log per pass).
     */
    cdcRetentionMs?: number;
    clock?: () => number;

    /**
     * Reader for a relation target that lives in a sibling `.global()` database, the way
     * `crossShardReader` is for a shard-local one. The hop is one routed read, so it takes the
     * same JSON-shaped args (RLS filters as data). Absent it, loading such a relation throws a "not supported" error.
     */
    crossDatabaseReader?: (table: string, args: CrossDatabaseReadArgs) => Promise<QueryPage>;

    /**
     * Cross-shard counter for **reverse cross-backend relations** — the `_count`
     * mirror of the `crossShardReader` option below, and like it takes the RLS filters as data.
     */
    crossShardCounter?: (table: string, args: CrossShardCountArgs) => Promise<number>;

    /**
     * Optional cross-shard reader for **reverse cross-backend relations**: a
     * `.global()` (D1) parent loading a shard-local (`.shardBy()`/root) child.
     * Such a child's rows are partitioned across every shard DO, so the local D1
     * writer can't resolve it. When provided, the relation loader routes the
     * child's read through this (the host wires it to the Query Coordinator's
     * RLS-correct `fanOut`, with identity forwarded so each shard applies its own
     * RLS). Absent it, loading such a relation throws a clear "not supported"
     * error (legacy behaviour). The forward direction (shard-local parent →
     * global child) and same-backend relations never touch this.
     *
     * Takes {@link CrossShardReadArgs}, not `QueryArgs`: the hop is JSON, so the
     * RLS filters are handed over as data (see that type's docblock).
     */
    crossShardReader?: (table: string, args: CrossShardReadArgs) => Promise<QueryPage>;

    /**
     * The `.global()` database this writer holds, by name. It provisions, lists and serves only the tables whose
     * `shardMode.database` is this one; the default database when omitted.
     */
    database?: string;

    /**
     * The SQL dialect that shapes every statement (identifier quoting, value
     * encode/decode, column types, upserts, RETURNING vs affected-rows).
     * `@lunora/d1` passes its `sqliteDialect`; the PlanetScale/Hyperdrive backend
     * passes its Postgres/MySQL dialect. Required — the core is engine-blind.
     */
    dialect: SqlDialect;
    exec: SqlCtxExec;
    idGenerator?: () => string;

    /**
     * Ceiling on the number of child join keys a relation-crossing `where`
     * predicate may materialize before the semijoin pre-resolver fails closed
     * (`relation predicate … exceeding the N-key limit`). D1 has no EXISTS
     * push-down, so an overflow here can only fail closed — never truncate the
     * `IN (...)` and silently mis-match. Defaults to the pre-resolver's shared
     * key cap when omitted.
     */
    maxRelationKeys?: number;

    /**
     * Called with the table each time a row write through this writer is stored, including a write a
     * trigger makes through the writer it is handed. The shard routes it to the same changed-table set its
     * own `.global()` writes broadcast to: a trigger's write to another global table happens inside this
     * writer, where the shard engine's broadcast never sees it, so without this a live query on that
     * table kept the pre-trigger row.
     *
     * `settledLate` is true for a statement abandoned at its deadline that settled afterwards: it may
     * have committed after the caller saw it fail, so its table is announced once it settles either way.
     */
    onWrite?: (table: string, settledLate?: boolean) => void;

    /**
     * Object identifying the database this store provisions, so the one-shot
     * `CREATE TABLE/INDEX IF NOT EXISTS` sweep is shared by every ctx-db built
     * against it instead of repeating per instance.
     *
     * Hosts build a ctx-db **per request** (the writer captures the caller's
     * identity and D1 bookmark), so without this the sweep — one round trip per
     * global table plus one per index — runs again on the first `.global()`
     * access of every request. On a 50-table schema that is ~1s in `lunora dev`
     * and a real latency floor in production.
     *
     * WHAT TO PASS: something that outlives the request AND names one database
     * (and one configuration). The D1 binding off `env` and the declaration
     * object a host builds once both qualify; the result of a per-request
     * factory does not — it keys the memo on a fresh object every time and
     * shares nothing (which is silent, and looks exactly like not passing it).
     *
     * INVARIANT, unenforced: one scope ⇒ one `schema`, `dialect` and `cdc`. The
     * memoised run closes over the FIRST writer's, so a later writer sharing a
     * scope with `cdc: true` behind one with `cdc: false` never gets
     * `__cdc_log`. Hosts pass app-level constants for all three, which is why
     * this is a note rather than a composite key.
     *
     * Two behaviours change with a shared memo, both benign and both worth
     * knowing: the DDL runs in the FIRST writer's D1 session, so a later
     * session's first read is no longer implicitly pinned behind a write of its
     * own (on a replicated binding that can mean one transient stale read on a
     * freshly-provisioned database); and a database reset out from under a live
     * isolate is no longer healed by the next request, since the entry lives as
     * long as the scope does.
     *
     * The aggregate-counter and rank-companion rebuilds share the scope too, so
     * a counter skewed by a lost companion write heals on the next isolate
     * rather than the next request. The per-write deltas keep it exact between
     * rebuilds, and a rebuild racing another isolate's write is itself what
     * skews it, so rebuilding less often is the safer direction.
     *
     * Omit it and the memo stays per ctx-db — slower, never wrong, and what the
     * tests want (they pair a fresh database with a reused schema object).
     */
    provisionScope?: object;

    /**
     * Deadline for each statement this writer sends, in milliseconds; past it the statement is abandoned with a
     * retryable `SqlQueryTimeoutError` instead of holding the dispatch that awaits it. Defaults to
     * {@link DEFAULT_QUERY_TIMEOUT_MS}; `0` or `Infinity` leaves statements unbounded.
     */
    queryTimeoutMs?: number;

    /** The timer that arms each statement's deadline; tests inject one to fire it by hand. */
    queryTimer?: QueryTimer;

    /**
     * Scheduler exposed to global-table trigger handlers as `ctx.scheduler`.
     * Absent it, `ctx.scheduler` is a stub that throws on use — pass one when
     * triggers on `.global()` tables need to enqueue follow-up work.
     */
    scheduler?: SchedulerLike;
    schema: SchemaLike;
}

/** Cap on re-entrant trigger writes before we treat it as a self-triggering loop. */
const MAX_TRIGGER_DEPTH = 50;

/**
 * One `EXPLAIN` row as a line of text. SQLite and D1 report a `detail` column, Postgres one
 * `QUERY PLAN` column; MySQL reports a wide table row, joined so no column is dropped.
 */
const planStepText = (step: Record<string, unknown>): string => {
    const text = step["detail"] ?? step["QUERY PLAN"];

    return typeof text === "string" ? text : Object.values(step).map(String).join(" | ");
};

/** Recompute every `.$onUpdateFn()` field the caller did not set explicitly, mutating `target` in place. */
const applyOnUpdate = (
    definition: TableDefinitionLike,
    provided: Record<string, unknown>,
    target: Record<string, unknown>,
    auth: ServerDefaultContextLike["auth"],
): void => {
    for (const [field, column] of tableColumns(definition)) {
        if (column.serverDefault) {
            // Server-trusted: if the client tried to set this field, overwrite it
            // with the server value so the column is never client-controllable. An
            // untouched field keeps its stored value (no re-stamp to the caller).
            if (field in provided) {
                // eslint-disable-next-line no-param-reassign -- documented mutate-in-place contract (see jsdoc above)
                target[field] = column.serverDefault({ auth });
            }

            continue;
        }

        if (column.onUpdateFn && !(field in provided)) {
            // Deliberate in-place mutation: callers pass the row they want
            // updated (e.g. `merged`/`replaced`) so the recomputed onUpdate
            // values land on the object that is about to be persisted.
            // eslint-disable-next-line no-param-reassign -- documented mutate-in-place contract (see jsdoc above)
            target[field] = column.onUpdateFn();
        }
    }
};

/** Coerce a SQL aggregate scalar into a number (`null` for an empty reduction). */
// eslint-disable-next-line unicorn/no-null -- GroupByEntry.value / AggregateResult are `number | null`; an empty reduction is null.
const aggregateScalar = (value: unknown): null | number => (value === null || value === undefined ? null : Number(value));

/**
 * Read the value of a scanned `min`/`max`/`sum`/`avg` reduction. `min`/`max` over a text column
 * (`string`, `id`) yield the extreme string itself, as the shard store does; every other
 * reduction stays numeric (a driver may hand a `sum` back as a string, which `Number` normalises).
 */
const aggregateScanValue = (definition: TableDefinitionLike, op: string, field: string | undefined, value: unknown): AggregateResult => {
    const validator = field === undefined ? undefined : definition.shape[field];
    const kind = validator && effectiveColumnKind(validator);
    const keepsText = typeof value === "string" && (op === "min" || op === "max") && (kind === "string" || kind === "id");

    return keepsText ? value : aggregateScalar(value);
};

/**
 * Map raw `GROUP BY` result rows into `GroupByEntry` records, rebuilding each
 * group's key tuple.
 *
 * Each group value is reversed through the same {@link sqliteDecode} every row
 * read uses. Without it the key carried the raw STORAGE form: SQLite has no
 * boolean, so a `v.boolean()` column grouped into `0`/`1` keys while the
 * companion-indexed path (which decodes its key tuple through `decodeWire`)
 * handed back `false`/`true` — the answer's TYPE depended on whether an
 * aggregate index happened to cover the request, and a caller's
 * `groups.find((group) => group.key.flag === true)` was `undefined` on the scan.
 */
const mapGroupByRows = (
    definition: TableDefinitionLike,
    by: ReadonlyArray<string>,
    rows: ReadonlyArray<Record<string, unknown>>,
    agg: { field?: string; op: string },
): GroupByEntry[] =>
    rows.map((row) => {
        const key: Record<string, unknown> = {};

        for (const field of by) {
            const validator = definition.shape[field];

            // eslint-disable-next-line unicorn/no-null -- GroupByEntry.key mirrors SQL group values; an absent grouped column is null in the result shape.
            key[field] = sqliteDecode(row[field] ?? null, validator && effectiveColumnKind(validator));
        }

        return { key, value: aggregateScanValue(definition, agg.op, agg.field, (row as { value: unknown }).value) };
    });

/**
 * Whether none of the fields a rank index reads (partition / sort / static
 * `where`) differ between two row versions — the fast path that lets a patch of
 * an unrelated field skip the rank companion's DELETE+INSERT. Twin of
 * `@lunora/shard-engine`'s `rankIndexFieldsUnchanged` (replicated rather than
 * imported — it is a private helper there). It does not cover the soft-delete
 * marker, whose liveness the caller compares as well.
 */
const rankIndexFieldsUnchanged = (index: RankIndexDefinitionLike, previous: Record<string, unknown>, next: Record<string, unknown>): boolean => {
    const fields = [...(index.partitionBy ?? []), ...index.sortBy.map((key) => key.field), ...(index.where ? Object.keys(index.where) : [])];

    // `where` keys may be dotted paths into an object column; read them the way the SQL and the matcher do.
    return fields.every((field) => readFieldPath(previous, field) === readFieldPath(next, field));
};

/** Join AND-conditions into one SQL, parenthesizing only when there's more than one. */
const andBranch = (conditions: SQL[]): SQL => (conditions.length === 1 ? (conditions[0] as SQL) : sql`(${sql.join(conditions, sql` AND `)})`);

/** Comma-joined quoted identifier list (column lists, SELECT lists). */
const identifierList = (names: ReadonlyArray<string>): SQL =>
    sql.join(
        // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
        names.map((name) => sql`${sql.identifier(name)}`),
        sql`, `,
    );

/** Comma-joined bound-value list (`VALUES (…)` tuples, `IN (…)` lists). */
const bindList = (values: ReadonlyArray<unknown>): SQL =>
    sql.join(
        // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
        values.map((value) => sql`${value}`),
        sql`, `,
    );

/**
 * Refuse, on Postgres, a top-level string the caller is writing that holds
 * U+0000.
 *
 * Postgres `text` cannot store the character at all, and the driver raised a
 * raw "invalid byte sequence … 0x00" for it. Checked on the fields the caller
 * WRITES — an insert's row, a patch's delta, a replacement — never on the
 * merged row: SQLite and MySQL store the character, so a row holding one must
 * stay patchable and re-importable there. It runs on what will be STORED, after
 * `runRowValidators`: a `v.from` column is stored as its parsed output, so a
 * transform can both produce a NUL from clean input and strip one from dirty input.
 * A NUL nested in an object or array is stored as JSON's `\u0000` escape and
 * needs no check.
 */
const assertStorableStrings = (engine: SqlDialect["name"], written: Record<string, unknown>): void => {
    if (engine !== "postgres") {
        return;
    }

    for (const [field, value] of Object.entries(written)) {
        if (typeof value === "string" && value.includes("\0")) {
            throw new LunoraError("BAD_REQUEST", `"${field}" holds a NUL character (U+0000), which a Postgres text column cannot store`);
        }
    }
};

/**
 * A rank-table value in a form every driver binds as the BLOB it came from. A
 * `v.bytes()` sort key is read back as `number[]` from the D1 binding and as an
 * `ArrayBuffer` from a decoded cursor; bound as-is, drizzle expands the array
 * into a value list and node:sqlite refuses the buffer. Sort columns hold no
 * other array — `sqliteEncode` stores arrays as JSON text.
 */
const bindableRankValue = (value: unknown): unknown => {
    if (value instanceof ArrayBuffer) {
        return new Uint8Array(value);
    }

    return Array.isArray(value) ? Uint8Array.from(value as number[]) : value;
};

/**
 * Build the lexicographic "strictly before" OR-of-AND branches for a rank
 * position count. Each pivot fixes the higher-priority sort columns with `IS ?`
 * equality and applies the directional less-than/greater-than comparison on the
 * pivot column; the final branch tie-breaks on the id column. Returns the SQL
 * branch strings and their bind params in matching order.
 */
const buildRankBeforeBranches = (
    engine: SqlDialect["name"],
    index: RankIndexDefinitionLike,
    sortColumns: ReadonlyArray<string>,
    own: Record<string, unknown>,
    rowId: string,
): SQL => {
    const branches: SQL[] = [];

    for (let pivot = 0; pivot < sortColumns.length + 1; pivot += 1) {
        const column = sortColumns[pivot];
        const sortKey = index.sortBy[pivot];
        // Each pivot's comparison comes from the shared `rankPivotConditionSql`,
        // which owns the NULL cases: `col < NULL` is UNKNOWN, and NULL rows sort
        // ahead of a non-null pivot ascending, so a bare comparator both
        // under-counts and mis-reads a NULL-valued row's own position. The
        // `__id__` tiebreak closes the tuple and is never NULL.
        const isSortPivot = pivot < sortColumns.length && column !== undefined && sortKey !== undefined;
        const direction = sortKey?.direction === "desc" ? "desc" : "asc";
        const pivotCondition = isSortPivot
            ? rankPivotConditionSql(column, bindableRankValue(own[column]), direction, false)
            : sql`${sql.identifier(RANK_TIEBREAK)} < ${rowId}`;

        if (pivotCondition === undefined) {
            continue;
        }

        const conditions: SQL[] = sortColumns
            .slice(0, pivot)
            // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
            .map((prefixColumn) => nullSafeEqualsSql(engine, sql`${sql.identifier(prefixColumn)}`, bindableRankValue(own[prefixColumn])));

        conditions.push(pivotCondition);

        branches.push(andBranch(conditions));
    }

    // Never `undefined`: an absent clause counts the WHOLE partition, and "every
    // pivot was a NULL at the start of its ordering" means nothing sorts before
    // this row at all.
    return branches.length > 0 ? sql.join(branches, sql` OR `) : sql`1 = 0`;
};

/**
 * Build the lexicographic seek predicate for a rankPage cursor. `columns` is the
 * ordered `[partition, ...sortColumns, id]` tuple with each column's direction;
 * `decoded` is the cursor's value tuple. Pushes its bind params onto `params`
 * (after any already present) and returns the `(... OR ...)` clause, or
 * `undefined` when the decoded cursor length doesn't match the column tuple.
 */
const buildRankCursorSeek = (
    engine: SqlDialect["name"],
    columns: ReadonlyArray<{ column: string; direction: "asc" | "desc" }>,
    decoded: ReadonlyArray<unknown>,
): SQL | undefined => {
    if (decoded.length !== columns.length) {
        return undefined;
    }

    const branches: SQL[] = [];

    for (const [pivot, col] of columns.entries()) {
        // Shared with the DO twin — see `rankPivotConditionSql` for why a bare
        // `>`/`<` at the pivot drops every row once a sort column holds NULL.
        const pivotCondition = rankPivotConditionSql(col.column, bindableRankValue(decoded[pivot]), col.direction, true);

        if (pivotCondition === undefined) {
            continue;
        }

        const conditions: SQL[] = [];

        for (let prefix = 0; prefix < pivot; prefix += 1) {
            const prefixCol = columns[prefix];

            if (prefixCol === undefined) {
                continue;
            }

            // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
            conditions.push(nullSafeEqualsSql(engine, sql`${sql.identifier(prefixCol.column)}`, bindableRankValue(decoded[prefix])));
        }

        conditions.push(pivotCondition);
        branches.push(andBranch(conditions));
    }

    if (branches.length === 0) {
        // The cursor sits at the end of the ordering on every pivot: no row
        // resumes after it.
        return sql`(1 = 0)`;
    }

    return sql`(${sql.join(branches, sql` OR `)})`;
};

/**
 * The rankPage column tuple in sort order: `[partition, ...sortColumns, id]`.
 * Partition and id sort ascending; each sort column follows its index direction.
 *
 * `nullable` marks the columns the seek has to place NULLs for: `__partition__`
 * is the canonical-JSON key tuple and `__id__` is store-minted, so only the
 * `__sort_k<i>__` columns can hold one (`syncRankIndexEntry` writes
 * `record[field] ?? null`). It drives the ORDER BY's `NULLS FIRST/LAST` — the
 * seek assumes SQLite's placement, which Postgres does not share.
 */
const rankPageColumns = (
    index: RankIndexDefinitionLike,
    sortColumns: ReadonlyArray<string>,
): { column: string; direction: "asc" | "desc"; nullable: boolean }[] => {
    // A rank index with no sort columns degenerates the cursor tuple to
    // `[__partition__, RANK_TIEBREAK]`, which lets `buildRankCursorSeek` silently
    // mismatch and return a wrong/empty page. The schema builder already requires
    // a non-empty `sortBy` (packages/server/src/schema.ts), so this is a
    // belt-and-suspenders guard that fails loudly instead of paginating wrong.
    if (index.sortBy.length === 0) {
        throw new LunoraError("INTERNAL", `rankIndex "${index.name}" requires at least one "sortBy" column for stable pagination`);
    }

    const columns: { column: string; direction: "asc" | "desc"; nullable: boolean }[] = [{ column: "__partition__", direction: "asc", nullable: false }];

    for (const [i, sortKey] of index.sortBy.entries()) {
        columns.push({ column: sortColumns[i] ?? sortColumnName(i), direction: sortKey.direction, nullable: true });
    }

    columns.push({ column: RANK_TIEBREAK, direction: "asc", nullable: false });

    return columns;
};

/**
 * Hydrate the source rows for a page of rank-companion ids, preserving the
 * companion's order. Batches the lookups into `IN (?, …)` chunks: D1 documents a
 * 100-parameter statement ceiling (https://developers.cloudflare.com/d1/platform/limits/),
 * so a 50-id chunk leaves headroom. A 100-row page issues ⌈n/50⌉ queries instead
 * of one-per-row. Rows that fail to decode are dropped.
 */
const hydrateRankRows = async (
    exec: SqlCtxExec,
    dialect: SqlDialect,
    definition: TableDefinitionLike,
    tableName: string,
    ids: ReadonlyArray<string>,
): Promise<Record<string, unknown>[]> => {
    const IN_CHUNK_SIZE = 50;
    const chunks: string[][] = [];

    for (let cursor = 0; cursor < ids.length; cursor += IN_CHUNK_SIZE) {
        chunks.push(ids.slice(cursor, cursor + IN_CHUNK_SIZE));
    }

    const fetched = await Promise.all(
        chunks.map(async (chunk) =>
            queryAll(exec, dialect, sql`SELECT * FROM ${sql.identifier(tableName)} WHERE ${sql.identifier("id")} IN (${bindList(chunk)})`),
        ),
    );

    const byId = new Map<string, Record<string, unknown>>();

    for (const rows of fetched) {
        for (const row of rows) {
            byId.set(row["id"] as string, row);
        }
    }

    const documents: Record<string, unknown>[] = [];

    for (const id of ids) {
        const decoded = decodeRow(definition, byId.get(id));

        if (decoded) {
            documents.push(decoded);
        }
    }

    return documents;
};

/**
 * Base64-encode a rankPage continuation cursor (the `[partition, ...sortValues, id]`
 * tuple) as JSON, behind the shared cursor marker.
 *
 * The marker is not decoration: `decodeCursor` refuses anything without it, so
 * a mint site that forgets it produces cursors its own reader rejects. This one
 * did, and only the rank pagination test caught it.
 */
const encodeRankCursor = (cursorValues: ReadonlyArray<unknown>): string => {
    // A `v.bytes()` sort key is a BLOB, which reaches here in whatever shape the
    // driver hands back (`number[]` from the D1 binding, a view elsewhere) and
    // has no JSON form: the array was later bound as a list, the view stringified
    // to `{}`, and either way the next page restarted from the first. Normalised
    // to an `ArrayBuffer` and wire-tagged, `decodeCursor` restores it.
    const values = cursorValues.map((value) => sqliteDecode(value, "bytes"));
    const json = JSON.stringify(needsWireEncoding(values) ? encodeWire(values) : values);
    const bytes = new TextEncoder().encode(json);
    let binary = "";

    for (const byte of bytes) {
        binary += String.fromCodePoint(byte);
    }

    return CURSOR_PREFIX + btoa(binary);
};

/**
 * Whether a column of this validator **could** hold a `bigint` — i.e. whether
 * `sqliteEncode` may have stored an order-preserving key there rather than a
 * value SQL can reduce.
 *
 * `sqliteEncode` keys off the RUNTIME type, so a `v.any()` / `v.union()` /
 * `v.from()` column holding a bigint is stored as a padded key exactly like a
 * declared one; gating on the declared kind alone is how the shard twin wrote
 * ~1e39 into a companion, one declaration away. Both the min/max write path
 * (which decides whether to reduce in SQL or fold in JS) and
 * {@link assertReducibleBySql} (which refuses a read outright) take this test —
 * they have to agree, because a column the writer treats as keyed is exactly
 * one the reader must not reduce.
 *
 * The widening only pays off because `sqliteDecode` reverses those columns'
 * keys too — it did not at first, and the fold then coerced 40 characters of
 * padding to `undefined` and left the companion holding a stale extreme. Widening
 * the detector and widening the decoder are one change, not two.
 *
 * `mayHoldProjectedValue` in `@lunora/shard-engine`'s `sql-projection.ts` is the
 * same rule for the DO plane, over `bigint` + `bytes` rather than `bigint` alone.
 * They belong together — beside the codec pair the two planes already share, in
 * `sql-projection.ts` — but the widths differ, so merging them is its own change.
 * @returns `true` when a value in this column may be a `bigint` key
 */
const mayHoldBigintKey = (validator: SchemaLike["tables"][string]["shape"][string] | undefined): boolean => {
    if (validator === undefined) {
        return false;
    }

    const kind = effectiveColumnKind(validator);

    return kind === "any" || kind === "bigint" || kind === "from" || kind === "union";
};

/**
 * Refuse a SQL-side reduce or group over a column stored as an order-preserving
 * key rather than as its value.
 *
 * A `v.bigint()` column holds the zero-padded key `bigintSqlKey`
 * ({@link file://./value-codec.ts}) builds, so
 * `SUM` over it coerces to nonsense (1.5e40 for a couple of small amounts),
 * `MIN`/`MAX` hand back the padded string, and a `GROUP BY` key comes back as 40
 * characters of padding. All three look like answers, and `SUM` past 2^53 used
 * instead to escape as a raw driver `RangeError`.
 *
 * The test is {@link mayHoldBigintKey}, not the declared kind: `sqliteEncode`
 * keys off the RUNTIME type, so a `bigint` written into a `v.any()` /
 * `v.union()` / `v.from()` column is stored as the identical key. Reading the
 * declared kind saw only `"any"` and let the scan reduce the padding — `sum` of
 * two small amounts came back as `2e+39`. Refusing per COLUMN over-matches (an
 * untyped column that only ever holds plain numbers is refused too), and that
 * is the side to be wrong on: the alternative returned a confident wrong
 * number, and the companion the error names answers both cases exactly.
 *
 * The maintained `__agg_` companion is what the error names instead. It is exact
 * per contribution — `coerceAggregateNumber` refuses any single `bigint` past
 * 2^53 outright — but its running total accumulates in a REAL column, so a sum
 * of in-range values can still cross 2^53 and round there. The message says so
 * rather than promising exactness the companion cannot give. Applied at every SQL-reducing entry point —
 * `aggregate`'s scan and both halves of `groupBy` — matching the shard twin's
 * `assertReducibleBySql`, which shipped guarding one and not its sibling.
 * @throws LunoraError `BAD_REQUEST` when `field` may hold an order-preserving key
 */
const assertReducibleBySql = (definition: SchemaLike["tables"][string], field: string, label: string): void => {
    if (mayHoldBigintKey(definition.shape[field])) {
        throw new LunoraError(
            "BAD_REQUEST",
            `${label}: "${field}" may hold an order-preserving key rather than a value SQL can reduce or group — declare an aggregateIndex covering this (by, field, op) so the maintained companion answers it instead (its running total is a REAL, so it stays exact only while the total is inside 2^53)`,
        );
    }
};

/** The columns every table has beside its declared fields: the id (under both spellings) and the creation time. */
const SYSTEM_FIELD_ROOTS: ReadonlySet<string> = new Set([...ID_ORDER_FIELDS, "_creationTime"]);

/**
 * Refuses a field whose root is not a column the table declares or one of {@link SYSTEM_FIELD_ROOTS}. A field name is
 * quoted as a SQL identifier, and SQLite and MySQL resolve an identifier case-insensitively: `SSN` would read the
 * declared `ssn` through a check that compares names exactly (a mask), and a physical column the schema no longer
 * declares would still answer a filter or a sort. The comparison is exact on every engine.
 * @throws LunoraError `BAD_REQUEST` naming the field
 */
const assertDeclaredField = (definition: SchemaLike["tables"][string], tableName: string, field: string, label: string): void => {
    const root = rootOfFieldPath(field);

    if (!SYSTEM_FIELD_ROOTS.has(root) && !Object.hasOwn(definition.shape, root)) {
        throw new LunoraError("BAD_REQUEST", `${label}: "${field}" is not a field of table "${tableName}"`);
    }
};

/** Applies {@link assertReducibleBySql} to every field a `groupBy` scan hands to SQL: the `by` keys and the reducer's own field. */
const assertGroupByReducibleBySql = (
    definition: SchemaLike["tables"][string],
    tableName: string,
    by: ReadonlyArray<string>,
    agg: { field?: string; op: string },
): void => {
    for (const field of by) {
        assertDeclaredField(definition, tableName, field, `groupBy(${tableName}, { by: [..."${field}"] })`);
        assertReducibleBySql(definition, field, `groupBy(${tableName}, { by: [..."${field}"] })`);
    }

    if (agg.field !== undefined) {
        assertDeclaredField(definition, tableName, agg.field, `groupBy(${tableName}, { agg: { op: "${agg.op}", field: "${agg.field}" } })`);
        assertReducibleBySql(definition, agg.field, `groupBy(${tableName}, { agg: { op: "${agg.op}", field: "${agg.field}" } })`);
    }
};

/**
 * The two changelog identifiers, imported from `@lunora/shard-engine` rather than
 * re-declared. The `.global()` log and the DO log are the same table under two
 * dialects, and a name that differed between them would break every consumer
 * that reads both — so the shared thing is shared, and only the DIALECT
 * differences (the MySQL key prefix below, the `SELECT` forms) live here.
 */
/* The changelog identifiers come from `@lunora/shard-engine` — see the import. */

/** Single-row table holding the `.global()` sweep lease — the fleet's only retention coordination. */
const CDC_SWEEP_TABLE = "__cdc_sweep";

const CDC_LOG_TABLE_TS_INDEX = "__cdc_log_ts";

/** The lease row's fixed key. One log, one sweeper, one row. */
const CDC_SWEEP_ROW = "global";

/**
 * How long a winning sweeper holds the lease, and therefore roughly how often
 * the FLEET sweeps in total — not how often each shard does.
 *
 * A shard-local sweep can pick its own interval because it is alone. Here the
 * interval has to be a property of the log, or a deployment's sweep rate would
 * scale with its shard count.
 */
const CDC_SWEEP_LEASE_MS = 60_000;

/**
 * Rows one `.global()` sweep pass may delete.
 *
 * Same REASON as the shard-local `SHARD_CDC_SWEEP_MAX_ROWS` in `@lunora/do` — an
 * unbounded first sweep over an accumulated backlog aborts and retries forever —
 * but deliberately a fifth of its value, and named apart from it so neither
 * reads as a re-export of the other. That sweep deletes from the shard's own
 * workerd SQLite; this one goes over the network to D1 or PlanetScale, where the
 * same row count is a much larger statement.
 */
const GLOBAL_CDC_SWEEP_MAX_ROWS = 10_000;

/**
 * Minimum spacing between LEASE ATTEMPTS on one isolate.
 *
 * The lease is what stops the fleet sweeping N times; this is what stops a busy
 * isolate paying a compare-and-set on every single `.global()` write. It is
 * module-level, so it is per-isolate and deliberately approximate — many
 * isolates means many attempts, but each is one small conditional `UPDATE` that
 * mostly matches nothing, and the lease makes the ones that do match harmless.
 */
const CDC_SWEEP_ATTEMPT_MS = 30_000;

/**
 * When this isolate last tried to claim the sweep lease. See
 * {@link CDC_SWEEP_ATTEMPT_MS}.
 *
 * One counter for the whole isolate, deliberately: an app has a single global
 * changelog, so "this isolate" and "this log" are the same scope. A worker that
 * ever bound two `.global()` backends would share the throttle between them and
 * sweep at most one per window — key this by store at that point, not before.
 */
let lastSweepAttemptAt = 0;

/** Create the `__cdc_log` table. Idempotent; only run when CDC is enabled. */
const runSqlCdcMigration = async (exec: SqlCtxExec, dialect: SqlDialect): Promise<void> => {
    const { autoincrementPrimaryKey, key, real, text } = dialect.companionTypes;

    // `doc` holds the full post-image JSON, which can be arbitrarily large — it
    // uses the unbounded `text` type, never the index-bounded `key` (`key` is
    // VARCHAR(768) on MySQL, which would silently truncate big rows).
    await queryRun(
        exec,
        dialect,
        sql`CREATE TABLE IF NOT EXISTS ${sql.identifier(CDC_LOG_TABLE)} (${sql.identifier("seq")} ${sql.raw(autoincrementPrimaryKey)}, ${sql.identifier("ts")} ${sql.raw(real)} NOT NULL, ${sql.identifier("table")} ${sql.raw(key)} NOT NULL, ${sql.identifier("id")} ${sql.raw(key)} NOT NULL, ${sql.identifier("op")} ${sql.raw(key)} NOT NULL, ${sql.identifier("doc")} ${sql.raw(text)})`,
    );

    // `("table", seq)` covers both the filter and the ordering of every
    // table-scoped changelog read (the `.global()` shape delta path); without it
    // that read scans the whole log in commit order and discards other tables'
    // rows. Mirrors the DO twin's `CDC_LOG_TABLE_SEQ_INDEX`.
    //
    // The key prefix is what makes this legal on MySQL. `key` is `VARCHAR(768)`
    // there precisely because 768 utf8mb4 characters is InnoDB's limit for a
    // SINGLE-column index (768 × 4 = 3072 bytes) — so adding `seq` to it puts the
    // composite key over that limit and the migration fails outright with
    // ER_TOO_LONG_KEY. A prefix bounds `table`'s contribution; it costs nothing in
    // selectivity because the column holds a table name, not user data. Engines
    // that index text directly (SQLite, Postgres) return no prefix and index the
    // whole column.
    const tablePrefix = dialect.indexKeyPrefix?.("string");

    await createIndexIfNotExists(exec, dialect, {
        // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
        columns: sql`${tablePrefix === undefined ? sql`${sql.identifier("table")}` : sql`${sql.identifier("table")}(${sql.raw(String(tablePrefix))})`}, ${sql.identifier("seq")}`,
        name: CDC_LOG_TABLE_SEQ_INDEX,
        table: CDC_LOG_TABLE,
        unique: false,
    });

    // The sweep lease. One row, and it is the whole of the cross-shard
    // coordination: see {@link sweepSqlCdcRetention}.
    await queryRun(
        exec,
        dialect,
        sql`CREATE TABLE IF NOT EXISTS ${sql.identifier(CDC_SWEEP_TABLE)} (${sql.identifier("id")} ${sql.raw(key)} NOT NULL PRIMARY KEY, ${sql.identifier("lease_until")} ${sql.raw(real)} NOT NULL)`,
    );

    // Seed it expired so the first writer to look can claim it. `DO NOTHING` on
    // conflict: every shard in the fleet runs this migration, and the row must
    // survive their races without any of them resetting a live lease.
    await queryRun(
        exec,
        dialect,
        sql`INSERT INTO ${sql.identifier(CDC_SWEEP_TABLE)} (${sql.identifier("id")}, ${sql.identifier("lease_until")}) VALUES (${CDC_SWEEP_ROW}, ${0}) ${
            // MySQL has no `DO NOTHING`; the conventional no-op assignment is the
            // same trick the upsert builder above uses for its dialect split.
            dialect.name === "mysql"
                ? sql`ON DUPLICATE KEY UPDATE ${sql.identifier("id")} = ${sql.identifier("id")}`
                : sql`ON CONFLICT(${sql.identifier("id")}) DO NOTHING`
        }`,
    );
};

/**
 * Try to become the fleet's sweeper for one window.
 *
 * The `.global()` changelog differs from the shard-local one in exactly one way
 * that matters here: it has no owner. Every shard writes it, from every region,
 * and none of them is the one that should trim it. Left to themselves they would
 * all trim it at once — N concurrent unbounded `DELETE`s against one D1 database.
 *
 * A lease row settles it without a registry: whoever wins the compare-and-set
 * sweeps, everyone else returns immediately, and the lease doubles as the
 * interval (a winner holds it for {@link CDC_SWEEP_LEASE_MS}, so the fleet
 * sweeps about that often in total rather than once per shard). A sweeper that
 * dies mid-pass loses nothing: the lease simply expires and the next writer
 * picks up where the `ts` cutoff says to.
 */
const acquireSqlCdcSweepLease = async (exec: SqlCtxExec, dialect: SqlDialect, now: number): Promise<boolean> => {
    const claim = sql`UPDATE ${sql.identifier(CDC_SWEEP_TABLE)} SET ${sql.identifier("lease_until")} = ${now + CDC_SWEEP_LEASE_MS} WHERE ${sql.identifier("id")} = ${CDC_SWEEP_ROW} AND ${sql.identifier("lease_until")} <= ${now}`;

    // Same compare-and-set idiom as the OCC write path: `RETURNING` where the
    // engine has it, affected-rows where it does not (MySQL).
    if (dialect.supportsReturning) {
        const claimed = await queryAll(exec, dialect, sql`${claim} RETURNING ${sql.identifier("id")}`);

        return claimed.length > 0;
    }

    const result = await queryRun(exec, dialect, claim);

    return (dialect.affectedRows ? dialect.affectedRows(result ?? { rowsAffected: 0 }) : 0) > 0;
};

/**
 * Delete `.global()` changelog entries older than `retentionMs`, at most
 * {@link GLOBAL_CDC_SWEEP_MAX_ROWS} per pass, and only if this writer wins the lease.
 *
 * **Time, not rows.** The shard-local twin bounds its log by row count because
 * one shard owns it and a row count is a memory bound on that one object. This
 * log is shared, so a row count means nothing to any individual consumer — but
 * "older than N" is directly what every consumer needs to reason about, and it
 * is the unit an operator can compare against their own connector's lag.
 *
 * **Which consumers this can strand, and what protects each:**
 *
 * - `.global()` shape pollers hold in-memory cursors this store cannot see. They
 *   are protected EXACTLY rather than approximately: {@link readSqlCdcChangedTables}
 *   reports the retained floor, and a poller below it treats the tick as "no
 *   visibility" and re-reads every shape. That is the same self-healing path a
 *   changelog error already takes, so a trimmed poller is slow for one tick, not
 *   wrong. No cursor registry, no assumption about how far behind a shard can be.
 * - Streaming-export / warehouse consumers hold opaque cursors issued outside
 *   this deployment. Nothing here can see them, so nothing here guesses:
 *   {@link readSqlCdcChanges} refuses a page below the floor rather than serving
 *   the surviving tail, and retention stays OFF unless an operator states a
 *   window they know covers their connector.
 */
const sweepSqlCdcRetention = async (exec: SqlCtxExec, dialect: SqlDialect, retentionMs: number, now: number): Promise<void> => {
    if (!(await acquireSqlCdcSweepLease(exec, dialect, now))) {
        return;
    }

    const cutoff = now - retentionMs;

    // The DELETE below walks the log in `seq` order, so with nothing expired it
    // reads every row to delete none. This probe answers the same question
    // through a `ts` index; `seq` order cannot, because writers stamp `ts` with
    // their own clocks and the lowest `seq` is not the oldest `ts`.
    //
    // The index is ensured here rather than in the CDC migration: only a store
    // with retention reads it, and the migration is memoised per provisioning
    // scope, so a store that enables retention later would never get it there.
    // On Postgres it builds concurrently so an upgrade does not stall writers
    // behind a build over a long log. A concurrent build that fails part-way
    // leaves an invalid index that `IF NOT EXISTS` takes for the real one and
    // the planner never uses, so the probe would scan on every pass after it:
    // an invalid index is dropped and built again. Rarely that is another
    // sweeper's build still running past its lease, which then fails and is
    // rebuilt on a later pass.
    //
    // A failed build must not cost the pass its DELETE: retention would stop
    // for as long as the build keeps failing. It is logged, the probe is
    // skipped, and the bounded DELETE runs as it did before the index existed.
    let probe = true;

    try {
        const tsIndex = await indexState(exec, dialect, CDC_LOG_TABLE, CDC_LOG_TABLE_TS_INDEX);

        if (tsIndex !== "valid") {
            if (tsIndex === "invalid") {
                await dropIndexIfExists(exec, dialect, CDC_LOG_TABLE, CDC_LOG_TABLE_TS_INDEX);
            }

            await createIndexIfNotExists(exec, dialect, {
                // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
                columns: sql`${sql.identifier("ts")}`,
                concurrently: true,
                name: CDC_LOG_TABLE_TS_INDEX,
                table: CDC_LOG_TABLE,
                unique: false,
            });
        }
    } catch (error) {
        probe = false;
        // eslint-disable-next-line no-console -- the sweep has no other channel, and its caller swallows its errors so a write never fails on maintenance.
        console.warn(`[@lunora/sql-store] changelog retention could not build "${CDC_LOG_TABLE_TS_INDEX}"; sweeping without it.`, error);
    }

    if (probe) {
        const expired = await queryAll(
            exec,
            dialect,
            sql`SELECT 1 AS ${sql.identifier("hit")} FROM ${sql.identifier(CDC_LOG_TABLE)} WHERE ${sql.identifier("ts")} <= ${cutoff} LIMIT 1`,
        );

        if (expired.length === 0) {
            return;
        }
    }

    // `+ts` keeps the planner off `__cdc_log_ts` here: with no statistics (D1 never runs ANALYZE) it could
    // range-scan every expired row through that index and sort by `seq`, rather than walk `seq` and stop at
    // the limit.
    //
    // Bounded per pass for the same reason the shard-local sweep is: the first
    // sweep after an operator enables retention faces the entire accumulated
    // log, and an unbounded DELETE that aborts leaves no progress behind.
    //
    // The bounded select is wrapped in a derived table, which looks redundant
    // and is not: MySQL rejects a `LIMIT` inside an `IN (subquery)` outright
    // ("This version of MySQL doesn't yet support 'LIMIT & IN/ALL/ANY/SOME
    // subquery'"), so the direct form throws on every Hyperdrive-MySQL
    // deployment while working fine on SQLite and Postgres. Materialising the
    // subquery through a derived table is the one form all three accept —
    // MySQL's own `DELETE … ORDER BY … LIMIT` would need a dialect split,
    // since Postgres has no such syntax. Postgres requires the alias, so it is
    // not optional either.
    await queryRun(
        exec,
        dialect,
        sql`
            DELETE FROM ${sql.identifier(CDC_LOG_TABLE)} WHERE ${sql.identifier("seq")} IN (
                        SELECT ${sql.identifier("seq")} FROM (
                            SELECT ${sql.identifier("seq")} FROM ${sql.identifier(CDC_LOG_TABLE)} WHERE +${sql.identifier("ts")} <= ${cutoff} ORDER BY ${sql.identifier("seq")} ASC LIMIT ${sql.raw(String(GLOBAL_CDC_SWEEP_MAX_ROWS))}
                        ) AS ${sql.identifier("expired")}
                    )
        `,
    );
};

/** Oldest `seq` still retained in the `.global()` changelog, or `undefined` when it is empty. */
const readSqlCdcFloor = async (exec: SqlCtxExec, dialect: SqlDialect): Promise<number | undefined> => {
    const rows = await queryAll(exec, dialect, sql`SELECT MIN(${sql.identifier("seq")}) AS ${sql.identifier("seq")} FROM ${sql.identifier(CDC_LOG_TABLE)}`);
    const floor = Number(rows[0]?.["seq"] ?? Number.NaN);

    return Number.isFinite(floor) ? floor : undefined;
};

/**
 * High-watermark of the `.global()` changelog — the largest `seq` ever
 * ALLOCATED, which is what makes it a witness rather than a reading. `0` when
 * nothing has been written, `undefined` on an engine that cannot answer.
 *
 * SQLite reads it from `sqlite_sequence`, the AUTOINCREMENT bookkeeping row,
 * which a `DELETE` does not touch — so it survives the retention sweep clearing
 * the row that carries the current maximum, and `MAX(seq)` does not (it reports
 * NULL for a fully swept log). That difference is the whole point: a watermark
 * that a trim can lower would accuse every healthy consumer of holding a rewound
 * cursor.
 *
 * `undefined` on Postgres and MySQL, so the guard below simply does not run
 * there. Both DO have a sequence, but reading it means dialect-specific
 * catalogue SQL against engines this package has no suite for, and MySQL's
 * `information_schema` AUTO_INCREMENT is a cached estimate rather than a fact —
 * a wrong watermark here refuses a consumer that is perfectly in sync. The one
 * engine `.global()` runs on for D1 is SQLite, which is where the restore
 * semantics this guards against (Time Travel) live; `dropIndexIfShapeChanged` in
 * `ctx-db-migrations.ts` is scoped the same way for the same reason.
 */
const readSqlCdcWatermark = async (exec: SqlCtxExec, dialect: SqlDialect): Promise<number | undefined> => {
    if (dialect.name !== "sqlite") {
        return undefined;
    }

    const rows = await queryAll(
        exec,
        dialect,
        sql`SELECT ${sql.identifier("seq")} AS ${sql.identifier("seq")} FROM ${sql.identifier("sqlite_sequence")} WHERE ${sql.identifier("name")} = ${CDC_LOG_TABLE}`,
    );
    const head = Number(rows[0]?.["seq"] ?? Number.NaN);

    // No bookkeeping row means no row was ever inserted, so the true watermark is
    // `0` — the same answer the shard plane's `readCdcCursor` gives for an empty
    // log, and the one `cdcForkedError` is written against.
    return Number.isFinite(head) ? head : 0;
};

/** Serialize a changelog post-image, tagging the leaves JSON cannot carry. Identity for a pure-JSON document. */
const encodeCdcDocJson = (doc: Record<string, unknown>): string => JSON.stringify(needsWireEncoding(doc) ? encodeWire(doc) : doc);

/**
 * Append one committed mutation to the changelog (post-image JSON, or NULL for
 * delete).
 *
 * The post-image is a decoded document — a `v.bigint()` column is a real
 * `bigint` and a `v.bytes()` column an `ArrayBuffer` — so it goes through
 * `encodeWire` before `JSON.stringify`, exactly as the DO twin's
 * `encodeDocJson` does. A bare `JSON.stringify` throws on the former and
 * silently records `{}` for the latter, and it throws AFTER the row is already
 * committed. `needsWireEncoding` keeps the common pure-JSON document on the
 * allocation-free path and byte-identical to what it was before.
 */
const cdcAppendSql = (ts: number, table: string, id: string, op: CdcChange["op"], doc: Record<string, unknown> | undefined): SQL =>
    sql`INSERT INTO ${sql.identifier(CDC_LOG_TABLE)} (${sql.identifier("ts")}, ${sql.identifier("table")}, ${sql.identifier("id")}, ${sql.identifier("op")}, ${sql.identifier("doc")}) VALUES (${ts}, ${table}, ${id}, ${op}, ${
        // eslint-disable-next-line unicorn/no-null -- SQL NULL is the correct post-image for a delete; the `id` identifies the removed row.
        doc === undefined ? null : encodeCdcDocJson(doc)
    })`;

/**
 * How long a hole in the `.global()` changelog's `seq` holds the poll cursor
 * back — see "Late commits" on {@link readSqlCdcChangedTables}. Far above an
 * append's commit latency, well below `GLOBAL_SHAPE_RESYNC_MS`.
 */
const CDC_LATE_COMMIT_WINDOW_MS = 10_000;

/** How far below the head a cold or resync poll looks for a hole. */
// ponytail: fixed tail; an append overtaken by more than this many commits falls back to the resync.
const CDC_LATE_COMMIT_SCAN_ROWS = 1000;

/** The leading run of `rows` (ordered by `seq`) before the first hole whose next row was appended after `cutoff`. */
const rowsBeforeLateCommit = (rows: Record<string, unknown>[], sinceSeq: number, cutoff: number): Record<string, unknown>[] => {
    let previous = sinceSeq;

    for (const [index, row] of rows.entries()) {
        const seq = Number(row["seq"]);

        if (seq > previous + 1 && Number(row["ts"]) > cutoff) {
            return rows.slice(0, index);
        }

        previous = seq;
    }

    return rows;
};

/**
 * Read changelog entries newer than `sinceSeq` in commit order, up to `limit`
 * (clamped to [1, 10000]); plus the cursor to resume from.
 *
 * On Postgres and MySQL the page also stops at the first late-commit hole: an
 * allocated `seq` not yet visible, followed by a row younger than
 * {@link CDC_LATE_COMMIT_WINDOW_MS} (see "Late commits" on
 * {@link readSqlCdcChangedTables}). The cursor is a consumer's only record of
 * what it has seen, so handing out rows past an in-flight append would skip that
 * append for good. Stopping the page instead of just the cursor keeps the
 * cursor the `seq` of the last change returned. A permanent hole (a failed
 * append) holds the page back for one window only.
 */
const readSqlCdcChanges = async (
    exec: SqlCtxExec,
    options: { limit?: number; now?: number; sinceSeq?: number },
    dialect: SqlDialect,
): Promise<{ changes: CdcChange[]; cursor: number }> => {
    const sinceSeq = options.sinceSeq ?? 0;
    const limit = Math.max(1, Math.min(options.limit ?? 1000, 10_000));

    // Retention-gap guard, mirroring the shard-local `runShardCdcSync`. Without
    // it a consumer resuming below a swept floor is handed the surviving tail
    // with an advanced cursor and no indication anything was skipped — a
    // warehouse table permanently missing the trimmed range, reported nowhere.
    // `+ 1` because a consumer sitting exactly at `floor - 1` has seen
    // everything below the floor.
    //
    // Unconditional, unlike `readSqlCdcChangedTables`, which reads the floor only
    // when retention is configured. That reader runs on the 2s shape poll and its
    // consumers self-heal by re-reading; this one serves opaque warehouse cursors
    // that cannot. Skipping the probe when retention is currently off would
    // disarm the guard for a deployment that swept and then turned retention
    // back off — one round trip per export page is not worth trading a silent
    // gap for.
    //
    // Read BEFORE the watermark below, though its verdict comes second: this is
    // the probe that touches `__cdc_log` itself, so a caller pointed at a
    // database where the changelog was never created still gets an error naming
    // `__cdc_log` rather than one naming `sqlite_sequence`, which SQLite has not
    // created either.
    const floor = await readSqlCdcFloor(exec, dialect);

    // Rollback guard, ahead of the retention guard because it is the only one
    // that says the cursor itself is meaningless rather than merely out of range.
    //
    // No consumer can legitimately hold a `seq` above the high-watermark: `seq`
    // is allocated monotonically and the watermark outlives a sweep (see
    // {@link readSqlCdcWatermark}), and the only cursor this module ever hands
    // out is the `seq` of a row it actually returned. A cursor above it is
    // therefore proof that the log rolled back underneath the consumer — on D1,
    // a Time Travel restore, which rewinds the entire database and every durable
    // record of the pre-restore timeline inside it.
    //
    // The consumer's own cursor is the only surviving witness, and unlike the
    // shard plane there is no second one: the `.global()` changelog has no
    // archive, and no epoch row (which a restore would rewind anyway — the
    // shard's exists to be RE-MINTED once a witness has proved the fork, and
    // there is no channel here to carry a re-minted epoch to a consumer; see the
    // PR description). So this witness is acted on where it is presented.
    //
    // Serving the empty page this read would otherwise produce tells the consumer
    // it is caught up. The store's post-restore writes then climb back through
    // seqs it has already passed and are skipped one by one, silently and
    // permanently — a warehouse table missing everything written after the
    // restore, reported nowhere. So refuse, and carry the surviving watermark so
    // a resynchronisation knows where the timeline it is on actually starts.
    const watermark = await readSqlCdcWatermark(exec, dialect);

    if (watermark !== undefined && sinceSeq > watermark) {
        throw cdcForkedError(watermark, sinceSeq, "global");
    }

    if (floor !== undefined && cursorBelowRetainedFloor(floor, sinceSeq)) {
        throw cdcTrimmedError(floor, sinceSeq, "global");
    }

    const rows = await queryAll(
        exec,
        dialect,
        sql`SELECT seq, ts, ${sql.identifier("table")}, id, op, doc FROM ${sql.identifier(CDC_LOG_TABLE)} WHERE seq > ${sinceSeq} ORDER BY seq ASC LIMIT ${sql.raw(String(limit))}`,
    );

    const visible = dialect.name === "sqlite" ? rows : rowsBeforeLateCommit(rows, sinceSeq, (options.now ?? Date.now()) - CDC_LATE_COMMIT_WINDOW_MS);
    const changes = visible.map((row): CdcChange => {
        const { doc } = row;
        const base = { id: String(row.id), op: String(row.op) as CdcChange["op"], seq: Number(row.seq), table: String(row.table), ts: Number(row.ts) };

        // `decodeWire` mirrors the `encodeWire` on the append side, so a
        // `v.bigint()` / `v.bytes()` post-image comes back as the real value
        // rather than its tagged form. Identity for a pure-JSON document.
        return typeof doc === "string" ? { ...base, doc: parseWire(doc) as Record<string, unknown> } : base;
    });

    return { changes, cursor: changes.at(-1)?.seq ?? sinceSeq };
};

/**
 * Two scalar columns locating the first live hole above `lower`: `gap` is the
 * first row newer than `cutoff` whose predecessor `seq` is missing, `below` the
 * last row before that hole. Both are uncorrelated, so each is evaluated once
 * per statement. The plain `v.seq > lower` sits beside the arithmetic form so
 * the scan stays a primary-key range.
 */
const lateCommitCap = (lower: SQL, cutoff: number): SQL => {
    const log = sql.identifier(CDC_LOG_TABLE);
    const gap = sql`(SELECT MIN(v.seq) FROM ${log} v WHERE v.seq > ${lower} AND v.seq - 1 > ${lower} AND v.ts > ${cutoff} AND NOT EXISTS (SELECT 1 FROM ${log} p WHERE p.seq = v.seq - 1))`;

    return sql`${gap} AS ${sql.identifier("gap")}, (SELECT MAX(q.seq) FROM ${log} q WHERE q.seq > ${lower} AND q.seq < ${gap}) AS ${sql.identifier("below")}`;
};

/** Lower `cursor` to just under the hole {@link lateCommitCap} found, if any — to `fallback` when no row precedes the hole. */
const capAtLateCommit = (cursor: number, row: Record<string, unknown> | undefined, fallback: number): number => {
    const gap = Number(row?.["gap"] ?? Number.NaN);

    if (!Number.isFinite(gap)) {
        return cursor;
    }

    const below = Number(row?.["below"] ?? Number.NaN);

    return Math.min(cursor, Number.isFinite(below) ? below : fallback);
};

/**
 * SQLite's changed-tables read: a skip-scan over `("table", seq)`, one index
 * seek per distinct table for its highest `seq` above `sinceSeq`.
 *
 * The plain `… WHERE seq > ? GROUP BY "table"` is planned without statistics
 * (D1 keeps none unless something runs `ANALYZE`), and SQLite then satisfies
 * the grouping by walking the whole covering index: every poll read every row
 * of the log. On `node:sqlite` with 100k entries in 20 tables that is ~2.2ms
 * for a 50-row delta, and D1 bills it as 100k rows read. Ranging on `seq`
 * instead reads only the delta, but sorts whole rows (`doc` included), so a
 * poll from far back costs ~10x the index walk. This form is O(tables · log n)
 * at any distance, and yields the same rows. The outer `ORDER BY` keeps them
 * in name order, which SQL does not promise for a recursive CTE's output.
 */
const sqliteChangedTablesSql = (sinceSeq: number): SQL => {
    const log = sql.identifier(CDC_LOG_TABLE);
    const table = sql.identifier("table");

    return sql`SELECT ${table}, seq FROM (WITH RECURSIVE "t"("name") AS (SELECT MIN(${table}) FROM ${log} UNION ALL SELECT (SELECT MIN(${table}) FROM ${log} WHERE ${table} > "t"."name") FROM "t" WHERE "t"."name" IS NOT NULL) SELECT "t"."name" AS ${table}, (SELECT MAX(seq) FROM ${log} WHERE ${table} = "t"."name" AND seq > ${sinceSeq}) AS seq FROM "t" WHERE "t"."name" IS NOT NULL) WHERE seq IS NOT NULL ORDER BY ${table}`;
};

/**
 * Which tables the changelog recorded a write to after `sinceSeq`, plus the
 * cursor to resume from. Metadata only — it reads no `doc`, so its cost is
 * index seeks (on SQLite, see {@link sqliteChangedTablesSql}) rather than the
 * size of the documents in it.
 *
 * The `.global()` shape poll asks this once per tick for the whole shard, and a
 * shape whose table is absent from the answer skips its membership read
 * entirely.
 *
 * **One statement, and the cursor comes out of the same rows as the tables.**
 * Reading the head separately — in either order — opens a window where a write
 * commits between the two round trips and ends up absent from `tables` while
 * sitting at or below the adopted `cursor`, which loses it for good. Deriving
 * the cursor as the max `seq` actually returned closes that window by
 * construction: the caller can never advance past a row this scan did not see.
 *
 * **Late commits.** Postgres and MySQL allocate `seq` at INSERT, not at commit,
 * so an append holding `N` can commit after one holding `N + 1`. A poll that
 * adopts `N + 1` while `N` is still in flight skips `N` until the next resync
 * pass. So on those engines the cursor stops below the first HOLE in `seq`
 * rather than at the highest row seen: a hole is an allocated `seq` that is not
 * (yet) visible, which is exactly what an in-flight append looks like. Tables
 * above the hole are still reported, so nothing is delayed — rows past the
 * cursor are just reported again next tick.
 *
 * A hole can also be permanent (a failed append burns its `seq`), and a cursor
 * pinned under one forever would re-report everything above it on every tick.
 * So a hole only holds the cursor while the first row after it is younger than
 * {@link CDC_LATE_COMMIT_WINDOW_MS}: that row's append started before its own
 * `seq` was allocated, which is after the hole's, so once it is that old the
 * hole's owner has either committed (and is visible) or never will. An append
 * slower than the window falls back to the resync interval, as before. A MySQL
 * `auto_increment_increment` above 1 makes every step a hole, which holds the
 * cursor one window behind the head: correct, just less narrowing.
 *
 * D1 skips all of this: single writer, `AUTOINCREMENT`, and `withSession` gives
 * both reads one snapshot, so there is no hole to wait for — and D1 bills rows
 * read.
 */
const readSqlCdcChangedTables = async (
    exec: SqlCtxExec,
    sinceSeq: number,
    dialect: SqlDialect,
    options: { cursorOnly?: boolean; now?: number; retained?: boolean } = {},
): Promise<{ cursor: number; floor?: number; tables: string[] }> => {
    const log = sql.identifier(CDC_LOG_TABLE);
    const guarded = dialect.name !== "sqlite";
    const cutoff = (options.now ?? Date.now()) - CDC_LATE_COMMIT_WINDOW_MS;

    if (options.cursorOnly) {
        // The caller is reading everything this pass regardless, so the table
        // list would be discarded — and on the cold-instance case that produces
        // it, computing it means grouping the entire changelog. `MAX(seq)` over
        // the primary key answers what is actually wanted, and the hole search is
        // bounded to the log's tail for the same reason. Never below `sinceSeq`:
        // the `seq` before the log's first row is missing too, and is no hole.
        const tail = sql`GREATEST((SELECT MAX(seq) FROM ${log}) - ${sql.raw(String(CDC_LATE_COMMIT_SCAN_ROWS))}, ${sinceSeq})`;
        const head = await queryAll(exec, dialect, sql`SELECT MAX(seq) AS seq${guarded ? sql`, ${lateCommitCap(tail, cutoff)}` : sql``} FROM ${log}`);
        const rawCursor = Number(head[0]?.["seq"] ?? sinceSeq);

        return { cursor: capAtLateCommit(Number.isFinite(rawCursor) ? rawCursor : sinceSeq, head[0], sinceSeq), tables: [] };
    }

    const rows = await queryAll(
        exec,
        dialect,
        guarded
            ? // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
              sql`SELECT ${sql.identifier("table")} AS ${sql.identifier("table")}, MAX(seq) AS seq, ${lateCommitCap(sql`${sinceSeq}`, cutoff)} FROM ${log} WHERE seq > ${sinceSeq} GROUP BY ${sql.identifier("table")}`
            : sqliteChangedTablesSql(sinceSeq),
    );

    let cursor = sinceSeq;
    const tables: string[] = [];

    for (const row of rows) {
        const seq = Number(row["seq"]);

        if (Number.isFinite(seq) && seq > cursor) {
            cursor = seq;
        }

        tables.push(String(row["table"]));
    }

    // Every row carries the same uncorrelated cap, so the first is as good as any.
    cursor = capAtLateCommit(cursor, rows[0], sinceSeq);

    // The retained floor, so a caller can tell "nothing changed" from "what
    // changed was swept away". Read AFTER the scan, not before: the floor only
    // ever rises, so a sweep interleaving between the two makes this report a
    // gap that has only just opened — one wasted full pass. Reading it first
    // would let a sweep land after it and hide a gap that is real.
    //
    // Only when retention is configured. With no sweep the floor never moves off
    // the log's first row, so the gap it detects cannot occur — and this is a
    // read on a two-second poll, which is the wrong place to spend a round trip
    // proving something that is true by construction.
    const floor = options.retained === true ? await readSqlCdcFloor(exec, dialect) : undefined;

    return { cursor, tables, ...(floor === undefined ? {} : { floor }) };
};

/** SQLite phrases `SQLITE_TOOBIG` as "string or blob too big"; D1, workerd and `node:sqlite` all surface that same text. */
const SQLITE_ROW_TOO_BIG_RE = /string or blob too big/iu;

/** Postgres' wording for a heap tuple that will not fit its page (`ERROR: row is too big: size 8168, maximum size 8160`). */
const PG_ROW_TOO_BIG_RE = /row is too big/iu;

/**
 * Does `error` say the row this write tried to store is over the engine's
 * per-row ceiling, and if so, what is that ceiling called? Returns `undefined`
 * when the error is anything else.
 *
 * Recognised per dialect, because only the wording is shared with the
 * shard-local plane:
 *
 * - **SQLite** (D1, workerd, `node:sqlite`) phrases `SQLITE_TOOBIG` as "string
 *   or blob too big" — the same text the `lunora-row-too-big` solutions entry
 *   in `@lunora/errors` keys on.
 * - **MySQL** raises `ER_TOO_BIG_ROWSIZE`. Drivers disagree on which field
 *   carries it — mysql2 sets `errno`, others only the symbolic `code` — so
 *   accept either, the way `createIndexIfNotExists` already accepts
 *   `ER_DUP_KEYNAME`.
 * - **Postgres** raises `program_limit_exceeded` (SQLSTATE 54000) with "row is
 *   too big"; the code alone is too broad (it also covers target-list and
 *   argument-count limits), so the message is what decides.
 */
const rowTooBigLimit = (dialect: SqlDialect, error: unknown): string | undefined => {
    const { code, errno } = error as { code?: unknown; errno?: unknown };
    const message = error instanceof Error ? error.message : "";

    switch (dialect.name) {
        case "mysql": {
            return errno === 1118 || code === "ER_TOO_BIG_ROWSIZE"
                ? "InnoDB's per-row ceiling — roughly 8 KB, half a 16 KB page, for the part of the row stored inline"
                : undefined;
        }
        case "postgres": {
            return PG_ROW_TOO_BIG_RE.test(message) ? "the 8 KB heap page a tuple must fit once its wide columns have been TOASTed out" : undefined;
        }
        default: {
            return SQLITE_ROW_TOO_BIG_RE.test(message) ? "the storage engine's per-row ceiling (2 MB on D1)" : undefined;
        }
    }
};

/**
 * Row-size overflow is the one storage-engine limit a caller can act on, so it
 * must survive the wire. None of the three engines raises a `LunoraError`, and
 * `toErrorBody` redacts every foreign throw to `INTERNAL` / "Internal error" /
 * 500 — leaving the operator a redacted 500 for a document they can simply move
 * to R2. `PAYLOAD_TOO_LARGE` is catalogued non-internal (413), so this message
 * reaches the client with the limit named.
 *
 * The shard-local plane does the same thing in its own `runWrite`
 * (`@lunora/shard-engine`); the recogniser is not shared because the engine
 * ceilings and their error shapes are not.
 */
const throwIfRowTooBig = (dialect: SqlDialect, error: unknown, table: string): void => {
    const limit = rowTooBigLimit(dialect, error);

    if (limit === undefined) {
        return;
    }

    throw new LunoraError(
        "PAYLOAD_TOO_LARGE",
        `document is too large to store in "${table}": a single row cannot exceed ${limit}. The limit is on the STORED bytes, which are UTF-8. Keep the payload in R2 (ctx.storage) and store a reference on the row.`,
    );
};

/**
 * Reads-and-decides an operator `patch` makes before giving up with `ConflictError`.
 * Each miss means another writer changed the row in between, so a run of this
 * length is sustained contention on one row, not bad luck.
 */
const OCC_RETRY_ATTEMPTS = 16;

/** The column `patchIf`'s read evaluates its `where` into; double-underscored so no schema field can take the name. */
const PATCH_IF_MATCH_COLUMN = "__lunora_patch_if_match__";

/**
 * Statements in one `insertMany` batch. A batch of 50 rows with change records is a few INSERTs and 50 records, so
 * one batch carries a typical call whole; past it, the call splits into consecutive batches.
 */
const MAX_INSERT_BATCH_STATEMENTS = 100;

/**
 * Tables some relation declares an `onDelete` action on (cascade, set null or restrict). Deleting one of their rows
 * runs that action per row, so a batched delete never takes them.
 */
const tablesWithOnDelete = (schema: SchemaLike): Set<string> =>
    new Set(
        Object.values(schema.tables).flatMap((definition) =>
            Object.values(definition.relationMap ?? {}).flatMap((relation) => (relation.kind === "one" && relation.onDelete ? [relation.table] : [])),
        ),
    );

/** Rows written together and the statements that write them, which a batch never splits. */
interface WriteUnit {
    ids: string[];
    statements: SQL[];
}

/** Pack `units` into batches of at most {@link MAX_INSERT_BATCH_STATEMENTS} statements, never splitting a unit. */
const packWriteBatches = (units: ReadonlyArray<WriteUnit>): WriteUnit[] => {
    const batches: WriteUnit[] = [];

    for (const unit of units) {
        const current = batches.at(-1);

        if (current !== undefined && current.statements.length + unit.statements.length <= MAX_INSERT_BATCH_STATEMENTS) {
            current.ids.push(...unit.ids);
            current.statements.push(...unit.statements);
        } else {
            batches.push({ ids: [...unit.ids], statements: [...unit.statements] });
        }
    }

    return batches;
};

/**
 * The JSON path a batched row's guard hands `json_extract` when its guarded UPDATE or DELETE missed its version check
 * (`changes()` is not 1). It is not a valid path, so the statement fails with an error that names it ("bad JSON path:
 * '…'") and the batch's transaction rolls back whole; the writer tells that abort from any other failure by this name.
 * `changes()` is not a constant, so SQLite cannot evaluate the expression ahead of the statement that holds it.
 */
const BATCH_VERSION_CONFLICT = "__lunora_batch_version_conflict__";

/** Whether `error`, or an error it wraps, is the abort a batched row's guard raised on a missed version check. */
const isBatchVersionConflict = (error: unknown): boolean => {
    for (let current: unknown = error, depth = 0; current instanceof Error && depth < 5; current = current.cause, depth += 1) {
        if (current.message.includes(BATCH_VERSION_CONFLICT)) {
            return true;
        }
    }

    return false;
};

/** The caller's delete verdict on the row as read; `false`, or a row that cannot be decoded, refuses like the RLS gate. */
const assertDeleteAllowed = (verify: DeleteVerifier | undefined, row: Record<string, unknown> | null | undefined): void => {
    if (verify !== undefined && (row === null || row === undefined || !verify(row))) {
        throw new LunoraError("FORBIDDEN", "delete denied by policy");
    }
};

/** A refused batch is a `400`, as on the shard writer, so the caller sees a clear failure rather than a silent slow path. */
const batchLimitError = (message: string): LunoraError => new LunoraError("BATCH_LIMIT_EXCEEDED", message, { status: 400 });

/**
 * `insertMany`'s per-row path: `insert` each document in order, reporting each stored row through `onStored`. Under
 * `skipDuplicates` a unique conflict leaves `null` in its slot and the rows after it go on; any other failure stops
 * the call with the rows before it stored.
 */
const insertEachRow = async (
    insert: (document: Record<string, unknown>) => Promise<string>,
    documents: ReadonlyArray<Record<string, unknown>>,
    skipDuplicates: boolean,
    onStored: ((ids: ReadonlyArray<string>, startIndex: number) => void) | undefined,
): Promise<(string | null)[]> => {
    const ids: (string | null)[] = [];

    for (const [index, document] of documents.entries()) {
        let id: string | null;

        try {
            // eslint-disable-next-line no-await-in-loop -- sequential by design: preserves insert order, and a failed row stops the rows after it
            id = await insert(document);
        } catch (error) {
            if (!(skipDuplicates && error instanceof ConflictError && error.kind === "unique")) {
                throw error;
            }

            // eslint-disable-next-line unicorn/no-null -- a skipped duplicate keeps its input slot
            id = null;
        }

        ids.push(id);

        if (id !== null) {
            onStored?.([id], index);
        }
    }

    return ids;
};

/** One INSERT of consecutive rows, the change records of those rows, their ids and the input index of the first. */
interface InsertUnit {
    cdc: SQL[];
    ids: string[];
    insert: SQL;
    start: number;
}

/**
 * Pack `units` into batches of at most {@link MAX_INSERT_BATCH_STATEMENTS} statements, never splitting a unit: every
 * batch holds its inserts first, then their records in row order, and names the rows it stores so the caller can
 * announce them once it commits.
 */
const packInsertBatches = (units: ReadonlyArray<InsertUnit>): { ids: string[]; start: number; statements: SQL[] }[] => {
    const batches: { cdc: SQL[]; ids: string[]; inserts: SQL[]; start: number }[] = [];

    for (const { cdc, ids, insert, start } of units) {
        const current = batches.at(-1);

        if (current !== undefined && current.inserts.length + current.cdc.length + 1 + cdc.length <= MAX_INSERT_BATCH_STATEMENTS) {
            current.inserts.push(insert);
            current.cdc.push(...cdc);
            current.ids.push(...ids);
        } else {
            batches.push({ cdc: [...cdc], ids: [...ids], inserts: [insert], start });
        }
    }

    return batches.map((batch) => {
        return { ids: batch.ids, start: batch.start, statements: [...batch.inserts, ...batch.cdc] };
    });
};

/**
 * Remap a write's raw engine error to the coded one a caller can act on, then
 * rethrow — the single `catch` body every write path shares.
 *
 * A UNIQUE-index breach is a {@link ConflictError} (`CONFLICT`, 409): the caller
 * lost a race or wrote a duplicate, both of which they can answer. A row over
 * the engine's ceiling is {@link throwIfRowTooBig}'s `PAYLOAD_TOO_LARGE`.
 * Anything else is rethrown untouched — guessing at an unrecognised engine error
 * is how a redacted 500 becomes a wrong 409.
 *
 * Takes `dialect` rather than a pre-destructured `isUniqueViolation`, matching
 * `throwIfRowTooBig`: the two used to disagree, which is why the identical catch
 * body could not simply be lifted out.
 */
const mapWriteError = (dialect: SqlDialect, error: unknown, table: string): never => {
    if (dialect.isUniqueViolation(error)) {
        throw new ConflictError(`unique constraint violation on "${table}"`, "unique");
    }

    throwIfRowTooBig(dialect, error, table);

    throw error;
};

/** Postgres deadlock / serialization failure and InnoDB deadlock: the engine rolled the transaction back. */
const isTransactionConflict = (error: unknown): boolean => {
    const { code, errno } = (error ?? {}) as { code?: unknown; errno?: unknown };

    return code === "40P01" || code === "40001" || errno === 1213 || code === "ER_LOCK_DEADLOCK";
};

/**
 * A row write whose transaction the engine aborted to break a lock cycle applied nothing, so it surfaces as the
 * same retryable `occ` conflict a lost compare-and-set does instead of a raw driver error.
 */
const mapTransactionConflict = (error: unknown): never => {
    if (isTransactionConflict(error)) {
        throw new ConflictError("the write's transaction was rolled back by a lock conflict with a concurrent write; retry it", "occ");
    }

    throw error;
};

/**
 * The provisioning sweep in flight (or completed) for a given
 * {@link SqlCtxDbOptions.provisionScope} and `.global()` database, so per-request ctx-dbs built against
 * the same database share one run. A scope serves one database, but keying by the database too keeps a
 * scope handed to two of them from making the second skip its own sweep. Weak so a scope that goes out
 * of scope takes its entry with it; a rejected run is evicted so the next call retries.
 */
const provisioningByScope = new WeakMap<object, Map<string, Promise<void>>>();

/** The legacy-collation probe per {@link SqlCtxDbOptions.provisionScope} and database: one catalog read per isolate, like the sweep it follows. */
const legacyTextByScope = new WeakMap<object, Map<string, Promise<LegacyTextColumns>>>();

/**
 * The aggregate-counter and rank-companion rebuilds per {@link SqlCtxDbOptions.provisionScope}, keyed by
 * companion. Each rebuild reads the whole source table and rewrites the companion, so keyed per ctx-db it
 * ran on the first aggregate read or write of EVERY request (hosts build one ctx-db per request): on a
 * 20k-row table, 95 statements where the counter lookup itself is one. Shared like provisioning, it runs
 * once per isolate. The value is the run itself, so concurrent first callers share one rebuild instead of
 * interleaving two DELETE-then-INSERT passes over the same companion.
 */
const companionBackfillsByScope = new WeakMap<object, Map<string, CompanionBackfill>>();

/**
 * Rebuilds a companion. It resolves to {@link COMPANION_SUPERSEDED} when it stopped because a newer run (or an
 * eviction) took over its key, in which case the companion was not filled and the caller must not trust it.
 */
type CompanionRebuild = (superseded: () => boolean) => Promise<boolean | typeof COMPANION_SUPERSEDED>;

const COMPANION_SUPERSEDED = "superseded";

/** A scope's companion rebuild: the writer that started it, the definition it built, and whether it has settled. */
interface CompanionBackfill {
    definition: string;
    owner: object;
    run: Promise<boolean | typeof COMPANION_SUPERSEDED>;
    settled: boolean;
}

/**
 * How long a writer waits on a rebuild another writer started before it starts its own. On Workers a
 * request cancelled mid-rebuild (client gone, CPU limit) can leave that rebuild pending forever, and the
 * writers of every later request in the isolate would otherwise wait on it with it.
 */
const COMPANION_BACKFILL_WAIT_MS = 30_000;

/**
 * One row per companion table holding the token of the rebuild that last claimed it. Every rebuild write is
 * conditional on that token in the same statement, so a replaced run's statement that was already dispatched
 * (and which the in-process {@link CompanionRebuild} check cannot recall) writes nothing once it lands.
 */
const COMPANION_FENCE_TABLE = "__lunora_companion_fence";

/**
 * INSERTs of `rows` into `companion`, many rows per statement, each applied only while `held` (the rebuild's fence
 * claim) is true. The rows travel as a `UNION ALL` derived table: the form all three engines accept under the
 * fence's `WHERE`, nested by {@link unionAll} under workerd's five-term compound limit. Postgres types a `UNION` of
 * bare parameters as `text`, which a `DOUBLE PRECISION` or `BYTEA` column refuses, and a nested group cannot take
 * its types from a sibling's, so every value is cast there. Every row names its columns: MySQL names a nested
 * group's columns from its first row, and two equal literals there would collide. Sized so each statement stays
 * under {@link MAX_BOUND_PARAMETERS} with the fence's two.
 */
const fencedInsertRows = (
    dialect: SqlDialect,
    companion: string,
    held: SQL,
    columns: ReadonlyArray<{ name: string; type: string }>,
    rows: ReadonlyArray<ReadonlyArray<unknown>>,
): SQL[] => {
    const perStatement = Math.max(1, Math.floor((MAX_BOUND_PARAMETERS - 2) / columns.length));
    const cell = (value: unknown, column: { name: string; type: string }): SQL => {
        // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
        const typed = dialect.name === "postgres" ? sql`CAST(${value} AS ${sql.raw(column.type)})` : sql`${value}`;

        return sql`${typed} AS ${sql.identifier(column.name)}`;
    };
    const branch = (values: ReadonlyArray<unknown>): SQL =>
        sql`SELECT ${sql.join(
            values.map((value, index) => cell(value, columns[index] as { name: string; type: string })),
            sql`, `,
        )}`;
    const statements: SQL[] = [];

    for (let start = 0; start < rows.length; start += perStatement) {
        const branches = rows.slice(start, start + perStatement).map((values) => branch(values));

        statements.push(
            sql`INSERT INTO ${sql.identifier(companion)} (${identifierList(columns.map((column) => column.name))}) SELECT * FROM (${unionAll(branches)}) AS ${sql.identifier("__rows__")} WHERE EXISTS (SELECT 1 FROM ${sql.identifier(COMPANION_FENCE_TABLE)} WHERE ${held})`,
        );
    }

    return statements;
};

/**
 * A companion's key in {@link companionBackfillsByScope}: a JSON tuple tagged with the kind, since index names
 * may contain any separator a string key would use. One key per companion table, whatever its definition, so
 * two definitions of one index never rebuild that table at the same time.
 */
const companionBackfillKey = (kind: "aggregate" | "rank", tableName: string, indexName: string): string => JSON.stringify([kind, tableName, indexName]);

/**
 * The definition a rebuild tallied under, so a writer built against a changed one rebuilds rather than trusting it. A
 * rank companion passes its table's soft-delete marker too, because a rebuild leaves out the rows it marks.
 */
const companionDefinition = (index: AggregateIndexDefinitionLike | RankIndexDefinitionLike, softField?: string): string =>
    JSON.stringify([index, softField], (_, value: unknown) => (typeof value === "bigint" ? `${String(value)}n` : value));

/**
 * The server `in` renderer, with one change for path values. Their items are SQL fragments (see
 * `serializeFieldValue`), which the column form's wide branch cannot unpack, so a list holding one goes to
 * {@link pathInList} whatever its length.
 */
const pathAwareInList = (engine: "mysql" | "postgres") => {
    const serverIn = serverInList(engine);

    return (reference: SQL, items: ReadonlyArray<unknown>, negated: boolean, budget?: number): SQL => {
        if (items.some((item) => item instanceof SQL)) {
            return pathInList(engine, reference, items, negated);
        }

        return serverIn(reference, items, negated, budget);
    };
};

/** The database each writer holds, so an import takes it from the writer it writes through rather than a second argument. */
const writerDatabases = new WeakMap<object, string>();

/** Takes {@link assertNoMarkerWrite} against the row a write is about to change, read raw. */
const assertMarkerUnchanged = (
    definition: TableDefinitionLike,
    tableName: string,
    op: string,
    patch: Record<string, unknown>,
    snapshot: Record<string, unknown> | undefined,
): void => {
    const field = definition.softDeleteMode?.field;

    if (field !== undefined && field in patch) {
        assertNoMarkerWrite(definition, tableName, op, patch, snapshot === undefined ? undefined : (decodeRow(definition, snapshot) ?? undefined));
    }
};

/** A replace takes a whole document, so one that leaves the marker out would clear a tombstone: the stored one is carried forward. */
const tombstoneOf = (definition: TableDefinitionLike, previous: Record<string, unknown>, trusted: boolean): Record<string, unknown> => {
    const field = definition.softDeleteMode?.field;

    return !trusted && field !== undefined && previous[field] !== undefined && previous[field] !== null ? { [field]: previous[field] } : {};
};

/**
 * Passed as `patch`'s unlisted last argument by the engine's own `restore`, which has to clear the marker a caller's
 * patch may not. Module-private: the writer's declared signature has no such parameter, so no caller can supply it.
 */
const OWN_MARKER_WRITE = Symbol("lunora.markerWrite");

/** The `.global()` database `writer` holds: what its `database` option named, or the default database. */
const databaseOfWriter = (writer: DatabaseWriterLike): string => writerDatabases.get(writer) ?? DEFAULT_GLOBAL_DATABASE;

interface WriterLineage {
    /** Identifies this writer's rebuilds in the scope-shared map. Its triggers' writers share it: they are part of the write that fired them. */
    backfillOwner: object;

    /**
     * How many triggers deep this writer's writes are. Per writer rather than one counter for all of them: a counter
     * cannot tell a chain of triggers from many rows of one `Promise.all` whose triggers overlap.
     */
    triggerLevel: number;
}

/** The lineage a trigger's writer starts from, keyed by its options. */
const writerLineages = new WeakMap<SqlCtxDbOptions, WriterLineage>();

const createSqlCtxDb = (options: SqlCtxDbOptions): DatabaseWriterLike => {
    const { crossDatabaseReader, crossShardCounter, crossShardReader, maxRelationKeys, schema } = options;
    const database = options.database ?? DEFAULT_GLOBAL_DATABASE;
    const exec = withQueryTimeout(options.exec, options.queryTimeoutMs ?? DEFAULT_QUERY_TIMEOUT_MS, options.queryTimer);
    // The row a write is about to change is read from the primary: `exec` is a D1 session that may
    // be served by a replica that has not seen a recent insert, and a write seeded from it treats a
    // live row as absent (delete becomes a no-op, patch reports "not found") or CAS-checks a stale
    // version. Without a primary, every read already hits the authoritative store.
    const writeSnapshotExec =
        options.exec.primary === undefined
            ? exec
            : withQueryTimeout(options.exec.primary, options.queryTimeoutMs ?? DEFAULT_QUERY_TIMEOUT_MS, options.queryTimer);

    // The engine dialect for this ctx-db. Destructured into the names the body
    // already uses so the (large) closure body is unchanged — these block-scoped
    // locals shadow the module-level SQLite helpers/imports. `@lunora/hyperdrive/global`
    // injects a Postgres/MySQL dialect; absent one, this is the SQLite default.
    const { dialect } = options;
    // MySQL columns created before the dialect pinned `utf8mb4_0900_bin`, by table. Set by `ensureMigrated`, which every
    // read and write awaits before it compiles a `where`; empty on every other engine and on a fully pinned database.
    let legacyText: LegacyTextColumns = new Map();

    // Value encode stays the shared SQLite codec on every engine — storage is
    // SQLite-shaped everywhere. Identifier quoting and placeholder numbering are
    // drizzle's job (rendered per-engine via SqlDialect.render), so the base only carries
    // the per-engine WHERE differences: the substring test's position function,
    // and (on D1) the bound-parameter budget. `serialize` is per-TABLE — see
    // {@link whereSqlStrategyFor}.
    const whereSqlStrategyBase: Omit<WhereSqlStrategy, "fieldRef" | "serialize"> = {
        rangeTypeGuard: (field, type) => pathTypeGuardSql(dialect, field, type),
        // `contains` keeps whatever case behaviour each engine's substring test
        // already gives callers, which is NOT the same across the three: SQLite is
        // ASCII-case-insensitive (the compiler's `instr(lower(…), lower(…))`
        // default), while Postgres (`strpos`) and MySQL (`LOCATE`) are both
        // byte-exact. MySQL's `LOCATE` follows the column collation and
        // `@lunora/hyperdrive`'s dialect pins every character column to
        // `utf8mb4_0900_bin` — a column's collation beats a bound literal's — so it
        // is case-SENSITIVE there, not case-insensitive as this comment used to say.
        // Left as-is deliberately: there is no majority to fold toward, and making
        // MySQL insensitive would silently widen every shipped `contains` filter.
        ...(dialect.name === "mysql"
            ? {
                  containsExpr: (reference, term) => {
                      const text = pathTextReference(reference);

                      // A path searches its leaf's text for the term's text, the same substring test a column gets.
                      return text === undefined ? sql`LOCATE(${term}, ${reference}) > 0` : sql`LOCATE(${pathContainsNeedle("mysql", term)}, ${text}) > 0`;
                  },
              }
            : {}),
        ...(dialect.name === "postgres"
            ? {
                  containsExpr: (reference, term) => {
                      const text = pathTextReference(reference);

                      // A path searches its leaf's text for the term's text, the same substring test a column gets.
                      return text === undefined ? sql`strpos(${reference}, ${term}) > 0` : sql`strpos(${text}, ${pathContainsNeedle("postgres", term)}) > 0`;
                  },
              }
            : {}),
        // The compiler defaults `inList` to SQLite's bounded `json_each` form,
        // because D1 is the same Workerd build as a Durable Object and caps a
        // statement at 100 bound parameters. The other two engines bind
        // thousands and have no `json_each`, so they take a literal list up to
        // a bound and one array/JSON parameter past it.
        ...(dialect.name === "sqlite" ? {} : { inList: pathAwareInList(dialect.name) }),
        // Only a path (`json_extract`) can read back as an INTEGER; a typed number column is REAL affinity, where the wrap
        // changes nothing and only keeps the column's index from serving the comparison.
        ...(dialect.name === "sqlite"
            ? { realReference: (reference: SQL, field: string) => (isFieldPath(field) ? realReferenceSql(reference) : reference) }
            : {}),
    };

    /** One `WhereSqlStrategy` per table definition — see {@link whereSqlStrategyFor}. Definitions come from `defineSchema` and never mutate, so the entry is valid for the ctx-db's life. */
    const whereStrategyByDefinition = new WeakMap<TableDefinitionLike, WhereSqlStrategy>();

    /**
     * The `where` strategy for one table: the engine base above, plus a
     * value encode that knows which COLUMN it is filling.
     *
     * That last part is not a nicety. `v.any()` / `v.union()` / `v.from()` store
     * as TEXT on every engine, so a number or boolean written to one is kept in
     * the marked, self-describing form `serializeDocumentColumn` writes —
     * `sqliteEncode` cannot infer that from the value alone, and the kind-blind
     * binding this replaced bound a bare `42` against a column holding the marked
     * text. Nothing matched: `where: { un: 42 }` returned no rows, `{ un: { gt: 5 } }`
     * returned no rows, and — because a keyset cursor's pivot binds through this
     * same strategy — page 2 of a `.paginate()` ordered on such a column came back
     * EMPTY, silently dropping every row after the first page. The identical
     * operations against the DO row store are correct, so moving a table to
     * `.global()` changed the answers.
     *
     * What this does NOT fix: the marked form is JSON text, so SQLite orders an
     * untyped column's numbers LEXICOGRAPHICALLY (`1.5, 10, 100, 2, 9`). Ranges
     * and cursors are now consistent WITH that order — the same order `ORDER BY`
     * uses, which is what makes paging return every row — but it is not numeric
     * order. Making it numeric means an order-preserving stored encoding for an
     * untyped column, i.e. a storage-format change with a migration, so it is
     * stated here rather than half-done.
     */
    const whereSqlStrategyFor = (definition: TableDefinitionLike): WhereSqlStrategy => {
        const cached = whereStrategyByDefinition.get(definition);

        if (cached !== undefined) {
            return cached;
        }

        const tableName = Object.keys(schema.tables).find((name) => schema.tables[name] === definition);

        if (tableName === undefined) {
            throw new LunoraError("INTERNAL", "where strategy requested for a table definition outside the schema");
        }

        const strategy: WhereSqlStrategy = {
            ...whereSqlStrategyBase,
            // A column left on a case-folding or PAD SPACE collation compares exactly under an explicit one. It is applied to
            // every use of the reference, so a policy and a caller's filter on that column both mean what they say; the
            // price is that the column's own index cannot serve the comparison until the table is converted.
            fieldRef: (field) => {
                assertDeclaredField(definition, tableName, field, `where(${tableName})`);

                const reference = fieldRefSql(dialect, field);

                return !isFieldPath(field) && legacyText.get(tableName)?.has(physicalColumn(field)) === true
                    ? sql`${reference} COLLATE ${sql.raw(MYSQL_EXACT_COLLATION)}`
                    : reference;
            },
            serialize: (value, field) => serializeFieldValue(dialect, field, value, (bound) => serializeDocumentColumn(definition, field, bound)),
        };

        whereStrategyByDefinition.set(definition, strategy);

        return strategy;
    };

    /** NULL-safe equality for the OCC guard, bound to this ctx-db's engine (see the module-level {@link nullSafeEqualsSql}). */
    const nullSafeEquals = (reference: SQL, value: unknown): SQL => nullSafeEqualsSql(dialect.name, reference, value);

    /**
     * Build an `INSERT … VALUES … <conflict clause>` upsert as a drizzle SQL for
     * the aggregate counters. SQLite/Postgres emit `ON CONFLICT(<key>) DO UPDATE
     * SET …`; MySQL emits `ON DUPLICATE KEY UPDATE …` (keyed off `dialect.name`).
     * The `set` callback returns `{ <unquoted column>: <update expression> }`
     * pairs, building expressions from `excluded(col)` (the proposed row) and
     * `current(col)` (the existing row — qualified with the table name on Postgres,
     * where a bare reference is ambiguous between the target and `excluded`).
     */
    const upsertSql = (config: {
        columns: ReadonlyArray<string>;
        conflictKey: string;
        set: (excluded: (column: string) => SQL, current: (column: string) => SQL) => Record<string, SQL>;
        table: string;
        values: ReadonlyArray<unknown>;
    }): SQL => {
        const columnList = identifierList(config.columns);
        const valueList = bindList(config.values);
        const excluded = (column: string): SQL => (dialect.name === "mysql" ? sql`VALUES(${sql.identifier(column)})` : sql`excluded.${sql.identifier(column)}`);
        // Postgres can't resolve a bare existing-row column in the SET RHS (it's in
        // both the target and `excluded` scopes) — qualify with the table name.
        const current = (column: string): SQL =>
            // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
            dialect.name === "postgres" ? sql`${sql.identifier(config.table)}.${sql.identifier(column)}` : sql`${sql.identifier(column)}`;
        const assignments = sql.join(
            Object.entries(config.set(excluded, current)).map(([column, expression]) => sql`${sql.identifier(column)} = ${expression}`),
            sql`, `,
        );
        const conflict =
            dialect.name === "mysql"
                ? sql`ON DUPLICATE KEY UPDATE ${assignments}`
                : sql`ON CONFLICT(${sql.identifier(config.conflictKey)}) DO UPDATE SET ${assignments}`;

        return sql`INSERT INTO ${sql.identifier(config.table)} (${columnList}) VALUES (${valueList}) ${conflict}`;
    };

    const clock = options.clock ?? (() => Date.now());
    const generateId = options.idGenerator ?? (() => crypto.randomUUID());
    const cdcEnabled = options.cdc ?? false;
    // Positive-and-finite only: a zero or negative window would mean "delete
    // everything ever written", which is never what an operator means by a
    // retention setting and is not a state this should be able to reach by typo.
    const cdcRetentionMs =
        typeof options.cdcRetentionMs === "number" && Number.isFinite(options.cdcRetentionMs) && options.cdcRetentionMs > 0
            ? options.cdcRetentionMs
            : undefined;
    // Resolved request auth for `.serverDefault(fn)` column factories; defaults
    // to the anonymous slice when the writer is built without a caller identity.
    // eslint-disable-next-line unicorn/no-null -- the auth slice models the anonymous caller as null identity/userId (mirrors `ServerDefaultContext`)
    const auth: ServerDefaultContextLike["auth"] = options.auth ?? { identity: null, userId: null };

    /**
     * The changelog append for a post-image when CDC is enabled; none
     * otherwise. Like the aggregate/rank/search companion writes on this
     * backend, the append is a separate statement after the row write (D1 has
     * no multi-statement transaction here), so a crash between the two can leave
     * a committed write without its changelog entry — the same at-least-once
     * companion caveat the other D1 sync hooks carry. The DO backend appends
     * inside the row write's transaction and so is atomic.
     */
    const cdcStatements = (table: string, id: string, op: CdcChange["op"], doc?: Record<string, unknown>): SQL[] =>
        cdcEnabled ? [cdcAppendSql(clock(), table, id, op, doc)] : [];

    /** Throttled changelog retention sweep, run after a write's changelog append. */
    const sweepCdcRetention = async (): Promise<void> => {
        if (!cdcEnabled || cdcRetentionMs === undefined) {
            return;
        }

        const now = clock();

        // Per-isolate throttle before the fleet-wide lease: the lease is a write,
        // and attempting it on every changelog append would double this path's
        // cost. See {@link CDC_SWEEP_ATTEMPT_MS}.
        if (now - lastSweepAttemptAt < CDC_SWEEP_ATTEMPT_MS) {
            return;
        }

        lastSweepAttemptAt = now;

        try {
            await sweepSqlCdcRetention(exec, dialect, cdcRetentionMs, now);
        } catch {
            // Retention is maintenance. A failed sweep must never surface on a
            // write whose row and changelog entry have already committed — the
            // log simply stays larger until a later pass claims the lease.
        }
    };
    const scheduler = options.scheduler ?? throwingScheduler;

    const { backfillOwner, triggerLevel } = writerLineages.get(options) ?? { backfillOwner: {}, triggerLevel: 0 };

    // Memoized companion-DDL guard. In production NOTHING outside this ctx-db
    // calls the `runD1*Migrations` helpers (they're exported for tests/dev
    // hosts), so without this every search write would hit a non-existent fts5
    // shadow table ("no such table") and every aggregate/rank read would fall
    // back to a scan. We run all three CREATE-IF-NOT-EXISTS migrations exactly
    // once per ctx-db, lazily, before any path that can touch a companion. The
    // cached value is the resolving `Promise` so concurrent first-callers share
    // the single round-trip rather than racing duplicate DDL (mirrors the
    // dialect's fts5 flag).
    //
    // "Once per ctx-db" is only cheap when the ctx-db outlives the request — and
    // it does not: hosts build one per request so the writer can carry the
    // caller's identity and bookmark. `provisionScope` lifts the memo onto the
    // database it provisions ({@link SqlCtxDbOptions.provisionScope}), which is
    // what makes the sweep once-per-isolate rather than once-per-request.
    //
    // A caller that passes no scope gets a private one. That is not a special
    // case in disguise: the entry then lives exactly as long as this closure
    // holds the key, which IS a per-ctx-db memo — same lifetime as the `let` it
    // replaces, one mechanism instead of two.
    const provisionScope = options.provisionScope ?? {};

    const provisionOnce = async (): Promise<void> => {
        const provisioned = provisioningByScope.get(provisionScope) ?? new Map<string, Promise<void>>();
        const cached = provisioned.get(database);

        if (cached) {
            return cached;
        }

        const run = (async (): Promise<void> => {
            // Base `.global()` tables first — the companion migrations below and
            // every read/write path assume they exist.
            // DDL runs without the statement deadline: an index build on a large table can outlast it, and a
            // timed-out build would be re-issued by every later request while the first still runs. The search
            // migration below also indexes a page of existing rows, so it keeps the deadline.
            const ddl = options.exec;

            await runSqlGlobalTableMigrationsOnce(provisionScope, ddl, schema, dialect, database);
            await retryCatalogRace(dialect, async () => {
                await runSqlAggregateMigrations(ddl, schema, dialect, database);
                await runSqlRankMigrations(ddl, schema, dialect, database);
                // The search companions record their backfill progress, so the state
                // table has to exist before the first page runs.
                await migrateSearchState(ddl, dialect);
                await runSqlSearchMigrations(exec, schema, dialect, database);

                if (cdcEnabled) {
                    await runSqlCdcMigration(ddl, dialect);
                }
            });
        })().catch((error: unknown) => {
            // Don't cache a rejection — a transient DDL failure (e.g. a dropped
            // connection) would otherwise poison every later call on this
            // scope. Clear the cache so the next call retries the idempotent
            // CREATE-IF-NOT-EXISTS migrations.
            provisioned.delete(database);
            throw error;
        });

        // Recorded synchronously (the IIFE above has only run to its first
        // await), so concurrent first-callers single-flight onto this run — and
        // so the `delete` above can never drop a fresher entry than its own.
        provisioned.set(database, run);
        provisioningByScope.set(provisionScope, provisioned);

        return run;
    };

    const ensureMigrated = async (): Promise<void> => {
        await provisionOnce();

        if (dialect.name !== "mysql") {
            return;
        }

        const byDatabase = legacyTextByScope.get(provisionScope) ?? new Map<string, Promise<LegacyTextColumns>>();

        legacyTextByScope.set(provisionScope, byDatabase);
        legacyText = await memoizePromise(byDatabase, database, async () => readLegacyTextColumns(options.exec, schema, dialect, database));
    };

    /**
     * The single choke-point for the id-addressed ops (`delete`/`patch`/`replace`/`restore`): validates the
     * table the caller pinned and provisions the tables (memoized) first. There is no id-only resolution. The id
     * is only ever read from `table`, so a foreign id finds nothing there and is treated as absent, and an id
     * held by two global tables (a `.source()` table may overlap another's) is never ambiguous.
     *
     * A pinned table is returned without probing for the id: every caller reads the row next (`rawRow`) and
     * treats an absent one as not found.
     */
    const resolveGlobalTable = async (table: string): Promise<string | undefined> => {
        // `hasOwn` keeps a name such as `constructor` from resolving to a prototype member. A swapped `(id, table)`
        // call, or one that names no table, would otherwise read as a missing row; no id names a schema table. The
        // type check comes first because `hasOwn` coerces an omitted table to the key "undefined".
        if (typeof table !== "string" || !Object.hasOwn(schema.tables, table)) {
            throw new LunoraError("BAD_REQUEST", `ctx.db by-id write (table, id): "${table}" is not a table in this schema`);
        }

        await ensureMigrated();

        const pinned = schema.tables[table];

        return pinned !== undefined && holdsGlobalRows(pinned, database, true) ? table : undefined;
    };

    // Per-companion backfill state, shared across the ctx-dbs of one
    // `provisionScope` (see `companionBackfillsByScope`). Each entry resolves
    // to `true` once the companion was found and rebuilt, or `false` once we
    // know it is missing, so the indexed path is skipped from then on.
    let companionBackfills = companionBackfillsByScope.get(provisionScope);

    if (companionBackfills === undefined) {
        companionBackfills = new Map();
        companionBackfillsByScope.set(provisionScope, companionBackfills);
    }

    const backfills = companionBackfills;

    /** How many post-write deltas {@link settledBackfill} has skipped: a write compares it before and after its transaction. */
    let skippedDeltas = 0;

    /**
     * Each run is passed a check for whether it still owns `key`. A run that was replaced (or evicted) stops
     * before its next companion write, so it cannot interleave its DELETE-then-INSERT with its replacement's.
     */
    const startBackfill = (key: string, definition: string, rebuild: CompanionRebuild): Promise<boolean | typeof COMPANION_SUPERSEDED> => {
        const run = (async (): Promise<boolean | typeof COMPANION_SUPERSEDED> => {
            await ensureMigrated();

            return await rebuild(() => backfills.get(key)?.run !== run);
        })();
        const entry: CompanionBackfill = { definition, owner: backfillOwner, run, settled: false };

        run.then(
            (outcome) => {
                // A superseded run's outcome is never trusted. Replaced or evicted runs are already gone from the map;
                // one that lost its fence is still there, and would be handed back to every caller as its own answer.
                if (outcome === COMPANION_SUPERSEDED && backfills.get(key) === entry) {
                    backfills.delete(key);
                } else {
                    entry.settled = true;
                }

                return undefined;
            },
            () => {
                if (backfills.get(key) === entry) {
                    backfills.delete(key);
                }
            },
        ).catch(() => undefined);
        backfills.set(key, entry);

        return run;
    };

    /**
     * Run `rebuild` once per scope for `key`; a rejected run is evicted so the
     * next caller retries it.
     *
     * Provisioning is awaited first. A `false` ("companion missing") is kept for
     * the life of the scope, so one recorded before provisioning created the
     * companion would switch its deltas off for every later writer.
     *
     * A run another writer started and that has not settled is waited on for at
     * most {@link COMPANION_BACKFILL_WAIT_MS}, then replaced by this writer's own.
     * A run of another definition is waited on the same way, then rebuilt over.
     */
    const backfillAttempt = async (key: string, definition: string, rebuild: CompanionRebuild): Promise<boolean | typeof COMPANION_SUPERSEDED> => {
        const cached = backfills.get(key);

        if (cached === undefined) {
            return await startBackfill(key, definition, rebuild);
        }

        const sameDefinition = cached.definition === definition;

        if (sameDefinition && (cached.settled || cached.owner === backfillOwner)) {
            return await cached.run;
        }

        if (cached.settled) {
            return await startBackfill(key, definition, rebuild);
        }

        let timer: ReturnType<typeof setTimeout> | undefined;
        const stalled = new Promise<"stalled">((resolve) => {
            timer = setTimeout(resolve, COMPANION_BACKFILL_WAIT_MS, "stalled");
        });
        const outcome = await Promise.race([cached.run, stalled]).finally(() => {
            clearTimeout(timer);
        });

        if (outcome !== "stalled" && sameDefinition) {
            return outcome;
        }

        return backfills.get(key) === cached ? await startBackfill(key, definition, rebuild) : await backfillAttempt(key, definition, rebuild);
    };

    const backfillOnce = async (key: string, definition: string, rebuild: CompanionRebuild): Promise<boolean> => {
        const outcome = await backfillAttempt(key, definition, rebuild);

        // A superseded run may have emptied the companion without refilling it: report its replacement's outcome,
        // or rebuild if the key was evicted with none.
        return outcome === COMPANION_SUPERSEDED ? await backfillOnce(key, definition, rebuild) : outcome;
    };

    /**
     * The outcome of `key`'s rebuild if it has settled under `definition`, otherwise `undefined` after dropping the
     * entry. For the post-commit delta sync: the row is already in the table, so a rebuild started now would tally
     * it and the delta would count it twice. With no settled rebuild to trust the delta is skipped, and the next
     * writer's pre-write hook rebuilds from the table instead.
     */
    const settledBackfill = async (key: string, definition: string): Promise<boolean | undefined> => {
        const entry = backfills.get(key);
        const outcome = entry?.settled === true && entry.definition === definition ? await entry.run : undefined;

        if (typeof outcome === "boolean") {
            return outcome;
        }

        backfills.delete(key);
        skippedDeltas += 1;

        return undefined;
    };

    /**
     * Forget `tableName`'s settled rebuilds after its companion batch failed:
     * the source row committed without its deltas, so the companions are stale
     * until the next writer rebuilds them from the table.
     */
    const evictCompanionBackfills = (tableName: string): void => {
        const definition = schema.tables[tableName];

        for (const index of definition?.aggregateIndexes ?? []) {
            backfills.delete(companionBackfillKey("aggregate", tableName, index.name));
        }

        for (const index of definition?.rankIndexes ?? []) {
            backfills.delete(companionBackfillKey("rank", tableName, index.name));
        }
    };

    /**
     * Whether `table` has a corresponding `__agg_<index>` companion table on
     * the D1 binding. Global tables ship with their own DDL — counter tables
     * are opt-in: if the user hasn't defined one, we silently fall back to a
     * SCAN-based count. The same opt-in shape is what `runSqlAggregateMigrations`
     * (the helper exported for tests/dev hosts) uses to materialize it.
     */
    const counterTableExists = async (table: string, indexName: string): Promise<boolean> => {
        const aggTable = aggregateTableName(table, indexName);
        const rows = await queryAll(exec, dialect, asSql(dialect.tableExists(aggTable)));

        return rows.length > 0;
    };

    /**
     * Claim `companion` for one rebuild run by writing a fresh token to its fence row (last claim wins), and
     * return that run's writers. Both are conditional on the token still being the stored one, evaluated inside
     * the statement, so a superseded run's late DELETE or INSERT is a no-op on every engine.
     */
    const claimCompanionFence = async (
        companion: string,
    ): Promise<{
        guardedDelete: () => SQL;
        guardedInsertRows: (columns: ReadonlyArray<{ name: string; type: string }>, rows: ReadonlyArray<ReadonlyArray<unknown>>) => SQL[];
        /** Whether the claim is still the stored one. Read after the guarded writes: a claim landing late makes them no-ops. */
        stillHeld: () => Promise<boolean>;
    }> => {
        const { key } = dialect.companionTypes;
        const token = generateId();

        await queryRun(
            exec,
            dialect,
            sql`CREATE TABLE IF NOT EXISTS ${sql.identifier(COMPANION_FENCE_TABLE)} (${sql.identifier("name")} ${sql.raw(key)} PRIMARY KEY, ${sql.identifier("token")} ${sql.raw(key)} NOT NULL)`,
        );
        await queryRun(
            exec,
            dialect,
            upsertSql({
                columns: ["name", "token"],
                conflictKey: "name",
                set: (excluded) => {
                    return { token: excluded("token") };
                },
                table: COMPANION_FENCE_TABLE,
                values: [companion, token],
            }),
        );

        const held = sql`${sql.identifier("name")} = ${companion} AND ${sql.identifier("token")} = ${token}`;

        return {
            guardedDelete: () =>
                sql`DELETE FROM ${sql.identifier(companion)} WHERE EXISTS (SELECT 1 FROM ${sql.identifier(COMPANION_FENCE_TABLE)} WHERE ${held})`,
            stillHeld: async () => {
                const rows = await queryAll(exec, dialect, sql`SELECT 1 FROM ${sql.identifier(COMPANION_FENCE_TABLE)} WHERE ${held}`);

                return rows.length > 0;
            },
            guardedInsertRows: (columns, rows) => fencedInsertRows(dialect, companion, held, columns, rows),
        };
    };

    /**
     * Rebuild a counter from a paged table scan. Cheap to call (memoised per
     * scope); idempotent — TRUNCATE then re-tally so a previously-skewed
     * counter heals on the next isolate. Pages via a keyset cursor on `id` (the
     * table's primary key) with a fixed batch size, so a large global table
     * never has to fit in a single result buffer.
     */
    const rebuildCounter = async (
        tableName: string,
        index: AggregateIndexDefinitionLike,
        superseded: () => boolean,
    ): Promise<boolean | typeof COMPANION_SUPERSEDED> => {
        const definition = schema.tables[tableName];

        if (!definition || !(await counterTableExists(tableName, index.name))) {
            return false;
        }

        const by = index.by ?? [];
        const tallies = new Map<string, AggregateTally>();

        // Keyset pagination on `id` — tallies accumulate incrementally so the
        // memory footprint is `unique(by)` keys, not row count. The fold is
        // op-aware (sum/avg accumulate the running sum, min/max the extreme),
        // mirroring the DO backfill.
        await forEachRowPaged(exec, dialect, definition, tableName, (document) => {
            if (index.where && !matchesStaticWhere(document, index.where)) {
                return;
            }

            const encoded = encodeAggregateKey(by, document);

            foldAggregateTally(tallies, encoded, index, document);
        });

        const aggTable = aggregateTableName(tableName, index.name);

        if (superseded()) {
            return COMPANION_SUPERSEDED;
        }

        const fence = await claimCompanionFence(aggTable);

        await queryRun(exec, dialect, fence.guardedDelete());

        const { integer, key, real } = dialect.companionTypes;
        const inserts = fence.guardedInsertRows(
            [
                { name: "__key__", type: key },
                { name: "__value__", type: real },
                { name: "__count__", type: integer },
            ],
            [...tallies].map(([encoded, tally]) => [encoded, tally.value, tally.count]),
        );

        // One round trip for the whole backfill when the exec exposes `batch`
        // (rows are keyed by distinct `__key__`, so order across them doesn't
        // matter); a sequential `run()` loop otherwise.
        if (!superseded()) {
            await queryBatch(exec, dialect, inserts);
        }

        // A claim abandoned at its deadline can land after this one and turn every guarded write above into a no-op.
        return superseded() || !(await fence.stillHeld()) ? COMPANION_SUPERSEDED : true;
    };

    const ensureBackfilled = (tableName: string, index: AggregateIndexDefinitionLike): Promise<boolean> =>
        backfillOnce(companionBackfillKey("aggregate", tableName, index.name), companionDefinition(index), (superseded) =>
            rebuildCounter(tableName, index, superseded),
        );

    /**
     * Reduce one group's extreme in JS, off the decoded rows, for a column
     * {@link mayHoldBigintKey} matches — through {@link foldAggregateTally}, the
     * same fold both backfills seed a group with, so a recomputed extreme cannot
     * disagree with a rebuilt one.
     *
     * Pages by keyset on `id` like {@link ensureRankBackfilled} rather than
     * selecting the group in one statement: the fold reads every surviving row,
     * and one write against a 200k-row group otherwise put 200k rows in the
     * isolate — for a predicate most matching columns never need.
     * @returns the surviving extreme, or `null` when the group has no numeric row
     */
    const foldGroupExtreme = async (
        definition: SchemaLike["tables"][string],
        tableName: string,
        index: AggregateIndexDefinitionLike,
        conditions: SQL[],
        on: SqlCtxExec,
    ): Promise<null | number> => {
        // Single-group, so the tally key is the empty string and only `value` is
        // read — the caller pins `__count__` from its own tracked tally.
        const tallies = new Map<string, AggregateTally>();
        let cursorId: string | undefined;
        let hasMore = true;

        while (hasMore) {
            const seek = cursorId === undefined ? conditions : [...conditions, sql`${sql.identifier("id")} > ${cursorId}`];
            const pageWhere = seek.length > 0 ? sql` WHERE ${sql.join(seek, sql` AND `)}` : sql``;
            // `id` rides along only as the keyset cursor; the fold reads just the
            // reduced column, and `decodeRow` skips whatever the projection left out.
            // eslint-disable-next-line no-await-in-loop -- keyset paging is inherently sequential: each page's WHERE depends on the prior page's last id.
            const pageRows = await queryAll(
                on,
                dialect,
                sql`SELECT ${sql.identifier("id")}, ${columnRefSql(index.field ?? "")} FROM ${sql.identifier(tableName)}${pageWhere} ORDER BY ${sql.identifier("id")} ASC LIMIT ${sql.raw(String(BACKFILL_BATCH_SIZE))}`,
            );

            for (const decoded of decodeRows(definition, pageRows)) {
                foldAggregateTally(tallies, "", index, decoded);
            }

            cursorId = pageRows.at(-1)?.["id"] as string | undefined;
            hasMore = pageRows.length === BACKFILL_BATCH_SIZE;
        }

        // eslint-disable-next-line unicorn/no-null -- an extreme-less group stores NULL, matching what both backfills seed
        return tallies.get("")?.value ?? null;
    };

    /**
     * Recompute a min/max group's extreme from the source table, scoped to the
     * group's `by`-tuple and the index's static `where`, against the D1 column
     * dialect. Runs AFTER the physical row write, so it sees the post-write
     * source and returns the surviving extreme (`null` when none survives). The
     * caller pins `__count__` from its own tracked tally.
     *
     * A column that may hold an order-preserving key goes to
     * {@link foldGroupExtreme} rather than to `MIN`/`MAX`. Not
     * `ORDER BY <col> LIMIT 1` either: the key is order-preserving only against
     * other keys, and SQLite orders every TEXT after every numeric — so on a
     * mixed `v.any()` column the extreme would be decided by storage class rather
     * than by magnitude.
     */
    const recomputeExtreme = async (
        tableName: string,
        index: AggregateIndexDefinitionLike,
        document: Record<string, unknown>,
        on: SqlCtxExec,
    ): Promise<null | number> => {
        const field = index.field ?? "";
        const conditions: SQL[] = [];
        const definition = schema.tables[tableName];
        // Column-aware, for the same reason `whereSqlStrategyFor` is: an untyped
        // (`v.any()`/`v.union()`/`v.from()`) `by` or static-`where` column stores a
        // number in a marked form only the column's kind can reproduce, and a
        // kind-blind binding here scoped the recompute to no rows at all.
        const serialize = (key: string, value: unknown): unknown =>
            serializeFieldValue(dialect, key, value, (bound) => (definition ? serializeDocumentColumn(definition, key, bound) : serializeColumnValue(bound)));

        for (const key of index.by ?? []) {
            // eslint-disable-next-line unicorn/no-null -- canonical key tuple: a missing by-field is matched as NULL, mirroring encodeAggregateKey's null-fill
            const value = serialize(key, document[key] ?? null);

            conditions.push(value === null ? sql`${columnRefSql(key)} IS NULL` : sql`${columnRefSql(key)} = ${value}`);
        }

        for (const [key, expected] of Object.entries(index.where ?? {})) {
            const literal = expected !== null && typeof expected === "object" && !Array.isArray(expected) ? (expected as { eq: unknown }).eq : expected;
            const value = serialize(key, literal);
            // A static `where` key may be a dotted path into an object column.
            const reference = fieldRefSql(dialect, key);

            conditions.push(value === null ? sql`${reference} IS NULL` : sql`${reference} = ${value}`);
        }

        const whereSql = conditions.length > 0 ? sql` WHERE ${sql.join(conditions, sql` AND `)}` : sql``;

        if (definition && mayHoldBigintKey(definition.shape[field])) {
            return foldGroupExtreme(definition, tableName, index, conditions, on);
        }

        const sqlFunction = aggregateSqlFunction(index.op);
        const rows = await queryAll(
            on,
            dialect,
            sql`SELECT ${sql.raw(sqlFunction)}(${columnRefSql(field)}) AS ${sql.identifier("value")} FROM ${sql.identifier(tableName)}${whereSql}`,
        );

        return aggregateScalar(rows[0]?.["value"]);
    };

    /**
     * Drop a companion group row whose last contributing source row was just
     * removed. An emptied group must be ABSENT (not a zeroed row): the indexed
     * `groupBy` walk enumerates every companion row, so a leftover zeroed row
     * (value `null`/0, count 0) would surface a phantom group a SQL `GROUP BY`
     * omits. We trigger strictly on a non-positive `__count__` — never on a zero value,
     * since a `sum` can legitimately be 0 with rows present. A scalar
     * `aggregate()`/`count()` reads an absent key as null/0, identical to the
     * zeroed row it replaces, so removing it keeps those paths correct.
     */
    const pruneEmptyGroupSql = (aggTable: string, encoded: string): SQL =>
        sql`DELETE FROM ${sql.identifier(aggTable)} WHERE ${sql.identifier("__key__")} = ${encoded} AND ${sql.identifier("__count__")} <= 0`;

    /**
     * Op-aware companion maintenance for a single index, against the D1 column
     * dialect. Mirrors the DO `applyAggregateDelta`: count/sum/avg step
     * `__value__`/`__count__` directly; min/max bump cheaply on the add side and
     * recompute from the source when the stored extreme leaves or the group
     * empties. An update is remove-old then add-new. Companion maintenance runs
     * after the physical row write, so the recompute sees the post-write source.
     *
     * Every op RETURNS its ordered statements for the caller's companion batch,
     * so a write that fails partway rolls back with the rest of the aggregates.
     * min/max read the companion row (and may recompute from the source) while
     * collecting, then return their writes like the others.
     */
    /* eslint-disable sonarjs/cognitive-complexity -- op-aware (count/sum/avg/min/max) maintenance over remove-old + add-new branches; splitting it would scatter the single companion-row update across helpers and read worse */
    const applyAggregateDelta = async (
        tableName: string,
        index: AggregateIndexDefinitionLike,
        previous: Record<string, unknown> | undefined,
        next: Record<string, unknown> | undefined,
        on: SqlCtxExec,
    ): Promise<SQL[]> => {
        const aggTable = aggregateTableName(tableName, index.name);
        const { op } = index;
        const field = index.field ?? "";

        const removes = previous && (!index.where || matchesStaticWhere(previous, index.where)) ? previous : undefined;
        const adds = next && (!index.where || matchesStaticWhere(next, index.where)) ? next : undefined;

        if (!removes && !adds) {
            return [];
        }

        if (op === "count" || op === "sum" || op === "avg") {
            const statements: SQL[] = [];
            // Track the group keys we touched so an emptied group can be pruned
            // (a `by`-changing update steps both the removes and the adds key;
            // only the removes side can reach `__count__ <= 0`).
            const touched = new Set<string>();

            const steps: { encoded: string; numeric: number; sign: -1 | 1 }[] = [];

            for (const [document, sign] of [
                [removes, -1],
                [adds, 1],
            ] as const) {
                if (!document) {
                    continue;
                }

                // count steps `__value__` by ±1; sum/avg step it by the row's
                // numeric field value (skipping rows without one).
                const numeric = op === "count" ? 1 : coerceAggregateNumber(document[field]);

                if (numeric !== undefined) {
                    steps.push({ encoded: encodeAggregateKey(index.by ?? [], document), numeric, sign });
                }
            }

            // Upserted in key order, not removes-then-adds: inside a write's transaction each upsert holds its
            // group row's lock until commit, so two writes moving rows between the same groups in opposite
            // directions would otherwise take the two locks in opposite order and deadlock.
            steps.sort((left, right) => (left.encoded < right.encoded ? -1 : Number(left.encoded > right.encoded)));

            for (const { encoded, numeric, sign } of steps) {
                touched.add(encoded);

                statements.push(
                    upsertSql({
                        columns: ["__key__", "__value__", "__count__"],
                        conflictKey: "__key__",
                        set: (excluded, current) => {
                            return {
                                __count__: sql`${current("__count__")} + ${excluded("__count__")}`,
                                // count's `__value__` is never NULL (seeded with the
                                // delta); a sum/avg group seeded by a valueless row can
                                // be, hence the COALESCE on that side only.
                                __value__:
                                    op === "count"
                                        ? sql`${current("__value__")} + ${excluded("__value__")}`
                                        : sql`COALESCE(${current("__value__")}, 0) + ${excluded("__value__")}`,
                            };
                        },
                        table: aggTable,
                        values: [encoded, sign * numeric, sign],
                    }),
                );
            }

            for (const encoded of touched) {
                statements.push(pruneEmptyGroupSql(aggTable, encoded));
            }

            return statements;
        }

        // min/max.
        // Reads (the existing row, and the source recompute) happen here; the writes join the batch so they commit atomically with the other aggregates.
        // The removes side and the adds side, each with its group key: written in key order (removes first on one
        // key) for the same lock-order reason as the count/sum/avg upserts.
        const removing: SQL[] = [];
        const adding: SQL[] = [];
        let removesKey: string | undefined;
        let addsKey: string | undefined;

        if (removes) {
            const encoded = encodeAggregateKey(index.by ?? [], removes);

            removesKey = encoded;
            const removedValue = coerceAggregateNumber(removes[field]);
            const existingRows = await queryAll(
                on,
                dialect,
                sql`SELECT ${sql.identifier("__value__")} AS ${sql.identifier("value")}, ${sql.identifier("__count__")} AS ${sql.identifier("count")} FROM ${sql.identifier(aggTable)} WHERE ${sql.identifier("__key__")} = ${encoded}`,
            );
            const existing = existingRows[0] as { count: number; value: null | number } | undefined;
            const existingValue = aggregateScalar(existing?.value);
            const remainingCount = (existing?.count ?? 0) - 1;

            if (remainingCount <= 0) {
                // Last contributing row left: remove the group row entirely so
                // the indexed `groupBy` walk omits it (a zeroed row would surface
                // a phantom group a SQL `GROUP BY` skips). Scalar `aggregate()`
                // reads an absent min/max group as null, same as the prior NULL
                // row, so this stays correct.
                removing.push(sql`DELETE FROM ${sql.identifier(aggTable)} WHERE ${sql.identifier("__key__")} = ${encoded}`);
            } else if (existing && removedValue !== undefined && existingValue !== null && removedValue === existingValue) {
                const recomputed = await recomputeExtreme(tableName, index, removes, on);

                removing.push(
                    sql`UPDATE ${sql.identifier(aggTable)} SET ${sql.identifier("__value__")} = ${recomputed}, ${sql.identifier("__count__")} = ${remainingCount} WHERE ${sql.identifier("__key__")} = ${encoded}`,
                );
            } else {
                removing.push(
                    sql`UPDATE ${sql.identifier(aggTable)} SET ${sql.identifier("__count__")} = ${sql.identifier("__count__")} - 1 WHERE ${sql.identifier("__key__")} = ${encoded}`,
                );
            }
        }

        if (adds) {
            const encoded = encodeAggregateKey(index.by ?? [], adds);

            addsKey = encoded;
            const addedValue = coerceAggregateNumber(adds[field]);

            if (addedValue === undefined) {
                adding.push(
                    upsertSql({
                        columns: ["__key__", "__value__", "__count__"],
                        conflictKey: "__key__",
                        set: (_excluded, current) => {
                            return { __count__: sql`${current("__count__")} + 1` };
                        },
                        table: aggTable,
                        // eslint-disable-next-line unicorn/no-null -- seeds an extreme-less group with NULL value; the literal 1 seeds the count
                        values: [encoded, null, 1],
                    }),
                );
            } else {
                // The two-argument `MIN`/`MAX` is SQLite's own; Postgres and MySQL spell it `LEAST`/`GREATEST`.
                const [least, greatest] = dialect.name === "sqlite" ? ["MIN", "MAX"] : ["LEAST", "GREATEST"];
                const extremeFunction = op === "min" ? least : greatest;

                adding.push(
                    upsertSql({
                        columns: ["__key__", "__value__", "__count__"],
                        conflictKey: "__key__",
                        set: (excluded, current) => {
                            return {
                                __count__: sql`${current("__count__")} + 1`,
                                __value__: sql`${sql.raw(extremeFunction)}(COALESCE(${current("__value__")}, ${excluded("__value__")}), ${excluded("__value__")})`,
                            };
                        },
                        table: aggTable,
                        values: [encoded, addedValue, 1],
                    }),
                );
            }
        }

        return removesKey !== undefined && addsKey !== undefined && addsKey < removesKey ? [...adding, ...removing] : [...removing, ...adding];
    };
    /* eslint-enable sonarjs/cognitive-complexity */

    /** Pre-write hook: rebuild counters once per scope before the row mutation. */
    const ensureBackfilledForTable = async (tableName: string): Promise<void> => {
        const indexes = schema.tables[tableName]?.aggregateIndexes;

        if (!indexes || indexes.length === 0) {
            return;
        }

        for (const index of indexes) {
            // eslint-disable-next-line no-await-in-loop -- backfills run sequentially on the single shared D1 connection to avoid interleaving DELETE/INSERT statements.
            await ensureBackfilled(tableName, index);
        }
    };

    /** Post-write hook: the `-prev + next` step for every declared counter, as statements for the companion batch. */
    const aggregateStatements = async (
        tableName: string,
        previous: Record<string, unknown> | undefined,
        next: Record<string, unknown> | undefined,
        on: SqlCtxExec,
    ): Promise<SQL[]> => {
        const indexes = schema.tables[tableName]?.aggregateIndexes;
        const statements: SQL[] = [];

        if (!indexes || indexes.length === 0) {
            return statements;
        }

        for (const index of indexes) {
            // Skip when the user hasn't materialized the counter companion
            // table — the SCAN fallback still answers correctly. The pre-write
            // `ensureBackfilledForTable` hook always runs immediately before
            // this sync (see insert/patch/replace/delete), so this reads its
            // settled answer rather than re-probing `sqlite_master` (see
            // `settledBackfill` for when it is gone).
            // eslint-disable-next-line no-await-in-loop -- resolves from the memo, sequentially so the -prev/+next writes don't interleave across indexes.
            const exists = await settledBackfill(companionBackfillKey("aggregate", tableName, index.name), companionDefinition(index));

            if (!exists) {
                continue;
            }

            // eslint-disable-next-line no-await-in-loop -- op-aware step runs sequentially on the shared D1 connection (see above).
            statements.push(...(await applyAggregateDelta(tableName, index, previous, next, on)));
        }

        return statements;
    };

    const rankTableExists = async (table: string, indexName: string): Promise<boolean> => {
        const rankTable = rankTableName(table, indexName);
        const rows = await queryAll(exec, dialect, asSql(dialect.tableExists(rankTable)));

        return rows.length > 0;
    };

    /**
     * Lazy backfill of a rank companion. Mirrors the aggregate counter twin —
     * `rebuildCounter`. TRUNCATE then re-insert; memoised per scope.
     *
     * Bounded end to end, not just on the read: the source table is paged by
     * keyset cursor on `id`, and the tuples that page produces are flushed
     * before the next one is read, so neither the buffered `SQL` objects nor the
     * dispatched batch ever grows to the row count.
     */
    const rebuildRankCompanion = async (
        tableName: string,
        index: RankIndexDefinitionLike,
        superseded: () => boolean,
    ): Promise<boolean | typeof COMPANION_SUPERSEDED> => {
        const definition = schema.tables[tableName];

        if (!definition || !(await rankTableExists(tableName, index.name))) {
            return false;
        }

        const rankTable = rankTableName(tableName, index.name);

        if (superseded()) {
            return COMPANION_SUPERSEDED;
        }

        const fence = await claimCompanionFence(rankTable);

        await queryRun(exec, dialect, fence.guardedDelete());

        const keyType = dialect.companionTypes.key;
        // Typed as the rank migration types them: each sort column takes its source field's column type.
        const insertColumns = [
            { name: "__id__", type: keyType },
            { name: "__partition__", type: keyType },
            ...index.sortBy.map((sortKey, i) => {
                const validator = definition.shape[sortKey.field];

                return { name: sortColumnName(i), type: dialect.columnType(validator ? effectiveColumnKind(validator) : undefined) };
            }),
        ];

        // Tuples are flushed a page at a time, several rows per INSERT. The aggregate
        // twin buffers its whole insert list because that list is `unique(by)`
        // keys, not rows; a rank tuple is per ROW, so buffering the same way put
        // the entire table — plus one drizzle `SQL` object per row — in the
        // isolate and handed the engine an N-statement batch, on a path that
        // runs lazily inside a request (every first write, and every first
        // `rank()`/`rankPage()`, against a table with a declared rankIndex).
        //
        // `forEachRowPaged` awaits an async `onDoc`, so the flush happens from
        // inside the walk: the writes go to the companion table while the walk
        // pages the source, and the peak is one page of tuples either way.
        let pending: unknown[][] = [];

        const flush = async (): Promise<void> => {
            const batch = pending;

            pending = [];

            if (batch.length === 0 || superseded()) {
                return;
            }

            // Rows are keyed by distinct `__id__`, so order across a batch
            // doesn't matter; a `run()`-per-statement loop when the exec has no
            // `batch` seam.
            await queryBatch(exec, dialect, fence.guardedInsertRows(insertColumns, batch));
        };

        const softField = definition.softDeleteMode?.field;

        await forEachRowPaged(exec, dialect, definition, tableName, async (document) => {
            // The rank readers do not filter on the marker, so a soft-deleted row must hold no entry.
            if (!isLiveForCompanion(document, softField) || (index.where && !matchesRankStaticWhere(document, index.where))) {
                return;
            }

            const partitionKey = encodePartitionKey(index.partitionBy ?? [], document);
            // eslint-disable-next-line unicorn/no-null -- SQL bind value: an absent sort-key column must bind `null`, not undefined.
            const sortValues = index.sortBy.map((key) => serializeColumnValue(document[key.field] ?? null));

            pending.push([document["_id"], partitionKey, ...sortValues]);

            if (pending.length >= BACKFILL_BATCH_SIZE) {
                await flush();
            }
        });

        await flush();

        // See the aggregate twin: a late claim leaves the guarded writes above as no-ops.
        return superseded() || !(await fence.stillHeld()) ? COMPANION_SUPERSEDED : true;
    };

    const ensureRankBackfilled = (tableName: string, index: RankIndexDefinitionLike): Promise<boolean> =>
        backfillOnce(
            companionBackfillKey("rank", tableName, index.name),
            companionDefinition(index, schema.tables[tableName]?.softDeleteMode?.field),
            (superseded) => rebuildRankCompanion(tableName, index, superseded),
        );

    /** Pre-write hook: rebuild rank companions once per scope. */
    const ensureRankBackfilledForTable = async (tableName: string): Promise<void> => {
        const indexes = schema.tables[tableName]?.rankIndexes;

        if (!indexes || indexes.length === 0) {
            return;
        }

        for (const index of indexes) {
            // eslint-disable-next-line no-await-in-loop -- rank backfills run sequentially on the single shared D1 connection to avoid interleaving DELETE/INSERT statements.
            await ensureRankBackfilled(tableName, index);
        }
    };

    /**
     * Post-write hook: DELETE+INSERT keeps the companion in lockstep with the
     * source row, returned as ordered statements for the companion batch. Skips
     * silently when the user hasn't materialized the companion (the SCAN-free
     * rank path will be unavailable, but the data remains correct).
     */
    const rankStatements = async (
        tableName: string,
        id: string,
        previous: Record<string, unknown> | undefined,
        next: Record<string, unknown> | undefined,
        // eslint-disable-next-line sonarjs/cognitive-complexity -- rank companion sync: fast-path + soft-delete + per-index branches are inherent
    ): Promise<SQL[]> => {
        const definition = schema.tables[tableName];
        const indexes = definition?.rankIndexes;
        const statements: SQL[] = [];

        if (!indexes || indexes.length === 0) {
            return statements;
        }

        const softField = definition.softDeleteMode?.field;

        for (const index of indexes) {
            // Fast path: both images exist, and neither the soft-delete marker's
            // liveness nor a field THIS index reads (partition / sort / static
            // `where`) changed — the companion entry is already correct, so skip
            // the DELETE+INSERT pair (mirrors the DO twin). Liveness is part of
            // the test because a deleted row holds no entry: clearing the marker,
            // by `restore()` or any other write, must insert one.
            if (
                previous !== undefined &&
                next !== undefined &&
                isLiveForCompanion(previous, softField) === isLiveForCompanion(next, softField) &&
                rankIndexFieldsUnchanged(index, previous, next)
            ) {
                continue;
            }

            // eslint-disable-next-line no-secrets/no-secrets -- false positive: this is a function name referenced in a comment, not a secret.
            // The pre-write `ensureRankBackfilledForTable` hook always runs
            // immediately before this sync, so this reads its settled answer
            // rather than re-probing `sqlite_master`.
            // eslint-disable-next-line no-await-in-loop -- resolves from the memo, sequentially so DELETE/INSERT pairs don't interleave across indexes.
            const exists = await settledBackfill(companionBackfillKey("rank", tableName, index.name), companionDefinition(index, softField));

            if (!exists) {
                continue;
            }

            const rankTable = rankTableName(tableName, index.name);

            if (previous) {
                statements.push(sql`DELETE FROM ${sql.identifier(rankTable)} WHERE ${sql.identifier("__id__")} = ${id}`);
            }

            // A write into a still-deleted row (admin fix-up, `$onUpdateFn` stamp, `onSetNull` cascade) must not bring its entry back.
            if (next && isLiveForCompanion(next, softField)) {
                if (index.where && !matchesRankStaticWhere(next, index.where)) {
                    continue;
                }

                const sortColumns = index.sortBy.map((_, i) => sortColumnName(i));
                const columnList = identifierList(["__id__", "__partition__", ...sortColumns]);
                const partitionKey = encodePartitionKey(index.partitionBy ?? [], next);
                // eslint-disable-next-line unicorn/no-null -- SQL bind value: an absent sort-key column must bind `null`, not undefined.
                const sortValues = index.sortBy.map((key) => serializeColumnValue(next[key.field] ?? null));

                statements.push(sql`INSERT INTO ${sql.identifier(rankTable)} (${columnList}) VALUES (${bindList([id, partitionKey, ...sortValues])})`);
            }
        }

        return statements;
    };

    /**
     * Drop `tableName`'s rebuild memo after its companion statements failed outside a transaction. An abandoned
     * statement may still land. A rebuild started before it does would count the row and then a late delta again,
     * so the memo is dropped only once it settles: on success too, unless it was the whole batch, since the
     * statements after a lone one never ran. A failure before anything was dispatched (a read that prepared the
     * deltas) evicts at once: waiting for a read that may never answer would leave the unchanged counters trusted.
     */
    const evictAfterFailedCompanions = (tableName: string, error: unknown, progress: { batched: boolean; dispatched: boolean }): void => {
        const late = abandonedWork(error);

        if (late === undefined || !progress.dispatched) {
            evictCompanionBackfills(tableName);

            return;
        }

        late.then(
            () => {
                if (!progress.batched) {
                    evictCompanionBackfills(tableName);
                }

                return undefined;
            },
            () => {
                evictCompanionBackfills(tableName);
            },
        ).catch(() => undefined);
    };

    /**
     * Run `apply` in one transaction and announce its row through `onWrite` once the transaction has committed.
     *
     * The deadline can fire while COMMIT is in flight: the caller is told the write failed, yet it may still commit,
     * and nothing else would announce it. Only the transaction's own late result (`true`) proves that; a statement
     * abandoned inside it settles to a query result, never `true`, and its transaction rolled back.
     */
    const commitAnnounced = async (
        tableName: string,
        apply: (on: SqlCtxExec) => Promise<boolean>,
        transaction: NonNullable<SqlCtxExec["transaction"]>,
    ): Promise<boolean> => {
        let written: boolean;

        try {
            written = await transaction(apply);
        } catch (error) {
            abandonedWork(error)
                ?.then((committed) => {
                    if (committed === true) {
                        options.onWrite?.(tableName, true);
                    }

                    return undefined;
                })
                .catch(() => undefined);

            return mapTransactionConflict(error);
        }

        if (written) {
            options.onWrite?.(tableName);
        }

        return written;
    };

    /**
     * Follow a row write abandoned at its deadline to wherever it settles: it may still land.
     *
     * Without a transaction the companion memo is dropped now and again once it settles, since the write may
     * land after a rebuild that ran in the meantime and so did not count it; if it never settles, the first
     * eviction is the only one. Where the row commits on its own (`rowCommitsAlone`), its table is announced
     * through `onWrite` once it settles, either way: the caller saw it fail, so nothing else would.
     */
    const settleAbandonedWrite = (failure: unknown, tableName: string, rowCommitsAlone: boolean): void => {
        if (!(failure instanceof SqlQueryTimeoutError)) {
            return;
        }

        const late = abandonedWork(failure);
        const evicts = exec.transaction === undefined;

        if (evicts) {
            evictCompanionBackfills(tableName);
        }

        const settle = (): undefined => {
            if (evicts) {
                evictCompanionBackfills(tableName);
            }

            if (rowCommitsAlone) {
                options.onWrite?.(tableName, true);
            }

            return undefined;
        };

        late?.then(settle, settle).catch(() => undefined);
    };

    /**
     * One row write and its aggregate, rank and CDC companion statements, as one unit wherever the exec can make
     * them one. An exec with `transaction` (Postgres, MySQL) runs the row write, the companion reads (a min/max
     * recompute) and the companion writes on one connection in one transaction, so a failure anywhere leaves
     * neither the row nor its counters changed; the Node host's `transaction` does the same under `BEGIN IMMEDIATE`.
     * Without one (D1, node-pg, a single mysql2 connection) the row commits first and the companions follow as one
     * atomic `batch` on the sqlite dialect, so a failure between the two leaves the companions behind the row until
     * the next rebuild: D1 has no interactive transaction to hold the row write's `RETURNING` result open across.
     * The exception is a plain-statement row write (an INSERT) on a sqlite `batch` exec with a change record: the
     * row and its record are then one atomic batch, so neither lands without the other.
     * A row write abandoned at its deadline there may still land without its companions, so it evicts the
     * companions' rebuild memo the same way a failed companion write does, and the next companion read rebuilds.
     *
     * `write` is the row write: a plain statement, which has no CAS result to read back, or a function that runs a
     * guarded write and reports a CAS miss as `false`; nothing was written, so no companion statement runs. The companion
     * statements are ORDERED (a rank DELETE precedes its INSERT, an aggregate step precedes its prune), so they go
     * through `runInOrder`, not the unordered `queryBatch`.
     */
    const writeWithCompanions = async (
        tableName: string,
        write: SQL | ((on: SqlCtxExec) => Promise<boolean>),
        prepare: (on: SqlCtxExec) => Promise<SQL[]>,
        id: string,
        cdc: SQL[],
    ): Promise<boolean> => {
        const definition = schema.tables[tableName];
        // A lone row write already commits atomically; BEGIN/COMMIT only pays off when companions ride along.
        const hasCompanions = cdcEnabled || (definition?.aggregateIndexes?.length ?? 0) > 0 || (definition?.rankIndexes?.length ?? 0) > 0;
        // Without a transaction the row is already stored when its companions fail.
        const rowCommitsAlone = exec.transaction === undefined || !hasCompanions;
        // A plain-statement row write rides in one atomic batch with its change record: a round trip fewer than the
        // row followed by its record, and never a row without one.
        const foldCdc = typeof write !== "function" && rowCommitsAlone && cdc.length > 0 && exec.batch !== undefined && dialect.name === "sqlite";
        const writeRow = async (on: SqlCtxExec): Promise<boolean> => {
            if (typeof write === "function") {
                return write(on);
            }

            try {
                await (foldCdc ? runInOrder(on, dialect, [write, ...cdc]) : queryRun(on, dialect, write));
            } catch (error) {
                mapWriteError(dialect, error, tableName);
            }

            return true;
        };
        const apply = async (on: SqlCtxExec): Promise<boolean> => {
            let wrote: boolean;

            try {
                wrote = await writeRow(on);
            } catch (error) {
                settleAbandonedWrite(error, tableName, rowCommitsAlone);

                throw error;
            }

            if (!wrote) {
                return false;
            }

            // A row that commits on its own is stored now; one inside a transaction is announced once that commits,
            // below: announced earlier, a read made before the commit could be cached past the invalidation it drives.
            if (rowCommitsAlone) {
                options.onWrite?.(tableName);
            }

            const progress = { batched: false, dispatched: false };

            try {
                // Without a transaction the change record goes first, on its own, straight after the row (unless it
                // already went with the row, see `foldCdc`): the later companion statements (and the reads that prepare
                // them) can time out or fail, and must never leave a committed row without its record. Inside a
                // transaction it commits with them, last.
                if (rowCommitsAlone && cdc.length > 0 && !foldCdc) {
                    await runInOrder(on, dialect, cdc);
                }

                const statements = rowCommitsAlone ? await prepare(on) : [...(await prepare(on)), ...cdc];

                if (statements.length > 0) {
                    // Whether the companions are in flight as one atomic batch, which lands whole or not at all.
                    progress.batched = on.batch !== undefined && dialect.name === "sqlite";
                    progress.dispatched = true;
                    await runInOrder(on, dialect, statements);
                }
            } catch (error) {
                // Inside a transaction the row rolled back with its companions, so the counters still agree.
                if (exec.transaction === undefined) {
                    evictAfterFailedCompanions(tableName, error, progress);
                }

                // The error says the row is stored (see `afterBaseRowCommitted`) when it is.
                if (rowCommitsAlone) {
                    await afterBaseRowCommitted(tableName, id, async () => {
                        await Promise.resolve();

                        throw error;
                    });
                }

                throw error;
            }

            return true;
        };
        let written: boolean;
        const skippedBefore = skippedDeltas;

        try {
            written = exec.transaction === undefined || !hasCompanions ? await apply(exec) : await commitAnnounced(tableName, apply, exec.transaction);

            // A delta skipped inside the transaction assumed the next rebuild would count this row, but it was not yet
            // committed: a rebuild that settled before the commit tallied the table without it and would be trusted.
            // (Concurrent writers also move the counter; the extra eviction costs only a rebuild.)
            if (written && skippedDeltas !== skippedBefore && exec.transaction !== undefined && hasCompanions) {
                evictCompanionBackfills(tableName);
            }
        } catch (error) {
            const late = abandonedWork(error);

            // The caller's search sync never runs after a throw, and a write abandoned at its deadline may still
            // commit: once it settles, the row's search entries are put in step with whatever it left.
            if (late !== undefined) {
                const settle = async (): Promise<void> => {
                    await reconcileSearchRow({ dialect, exec, schema }, tableName, id);
                };

                late.then(settle, settle).catch(() => undefined);
            }

            throw error;
        }

        if (written) {
            // The row and its companions are committed by now.
            await afterBaseRowCommitted(tableName, id, sweepCdcRetention);
        }

        return written;
    };

    // Search companions (fts5 shadow or portable inverted table) are maintained
    // by `ctx-db-search`, which owns both layouts; the writer only needs the
    // hook.
    const syncSearch = createSearchSync({ dialect, exec, schema });

    /**
     * Precomputed `(table → timing → op)` matcher: matches the DO ctx-db
     * fast-path so writer methods can skip the `await fireTriggers(...)`
     * microtask when no trigger is declared for the (timing, op).
     */
    const triggerMatchers = new Set<string>();

    for (const [tableName, definition] of Object.entries(schema.tables)) {
        for (const trigger of Object.values(definition.triggerMap ?? {})) {
            triggerMatchers.add(`${tableName} ${trigger.timing} ${trigger.op}`);
        }
    }

    const hasMatchingTrigger = (tableName: string, timing: TriggerTimingLike, op: TriggerOpLike): boolean =>
        triggerMatchers.has(`${tableName} ${timing} ${op}`);

    let triggerWriter: DatabaseWriterLike | undefined;

    /** The writer this one's triggers write through, one level deeper. */
    const nestedWriter = (): DatabaseWriterLike => {
        if (triggerWriter === undefined) {
            const nestedOptions: SqlCtxDbOptions = { ...options, provisionScope };

            writerLineages.set(nestedOptions, { backfillOwner, triggerLevel: triggerLevel + 1 });
            triggerWriter = createSqlCtxDb(nestedOptions);
        }

        return triggerWriter;
    };

    const triggerContext: TriggerContextLike = {
        // A getter, so a trigger that writes nothing builds no writer.
        get db() {
            return nestedWriter();
        },
        scheduler,
    };

    /** Fire matching triggers with a depth guard against runaway self-triggering. */
    const fireTriggers = async (timing: TriggerTimingLike, op: TriggerOpLike, event: TriggerEventLike): Promise<void> => {
        if (triggerLevel >= MAX_TRIGGER_DEPTH) {
            throw new ConflictError(
                `trigger recursion exceeded ${String(MAX_TRIGGER_DEPTH)} levels on "${event.table}" — check for a self-triggering write`,
                "trigger",
            );
        }

        await runTriggers({ ctx: triggerContext, event, op, schema, tableName: event.table, timing });
    };

    /**
     * Snapshot the RAW stored row (physical column values, not decoded into a
     * document) for `id` in `tableName`. Captured BEFORE a write's before-
     * trigger / onDelete-cascade `await` window so the optimistic-concurrency
     * CAS can compare stored-value to stored-value. Returns `undefined` when the
     * row is gone.
     */
    const rawRow = async (tableName: string, id: string): Promise<Record<string, unknown> | undefined> => {
        const rows = await queryAll(writeSnapshotExec, dialect, sql`SELECT * FROM ${sql.identifier(tableName)} WHERE ${sql.identifier("id")} = ${id}`);

        return rows[0];
    };

    /** The guarded statement `tryGuardedWrite` runs, without its `RETURNING`. */
    const guardedWriteSql = (
        table: string,
        verb: "DELETE" | "UPDATE",
        setClause: SQL | undefined,
        snapshot: Record<string, unknown>,
        condition: SQL | undefined,
    ): SQL => {
        // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
        const versionRef = sql`${sql.identifier(OCC_VERSION_COLUMN)}`;
        const guardClause = sql.join(
            [
                // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
                nullSafeEquals(sql`${sql.identifier("id")}`, snapshot["id"]),
                // eslint-disable-next-line unicorn/no-null -- SQL bind value: `?? null` so a row written before this column existed (or a driver that omits it) compares against SQL NULL.
                nullSafeEquals(versionRef, snapshot[OCC_VERSION_COLUMN] ?? null),
                ...(condition === undefined ? [] : [sql`(${condition})`]),
            ],
            sql` AND `,
        );
        return verb === "UPDATE"
            ? sql`UPDATE ${sql.identifier(table)} SET ${setClause}, ${versionRef} = ${nextRowVersion.sql(versionRef)} WHERE ${guardClause}`
            : sql`DELETE FROM ${sql.identifier(table)} WHERE ${guardClause}`;
    };

    /**
     * The statement behind {@link runGuardedWrite}, reporting a CAS miss as
     * `false` instead of throwing. `condition`, when given, is ANDed into the
     * same `WHERE`, so the write applies only while the stored row both still
     * holds the snapshot's version and matches it — one statement, decided by
     * the engine (`patchIf`).
     */
    const tryGuardedWrite = async (
        table: string,
        verb: "DELETE" | "UPDATE",
        setClause: SQL | undefined,
        snapshot: Record<string, unknown>,
        condition: SQL | undefined,
        on: SqlCtxExec,
    ): Promise<boolean> => {
        const base = guardedWriteSql(table, verb, setClause, snapshot, condition);

        try {
            if (dialect.supportsReturning) {
                // SQLite/Postgres: a `RETURNING "id"` row proves the CAS matched;
                // an empty set means a concurrent write changed the row.
                const returned = await queryAll(on, dialect, sql`${base} RETURNING ${sql.identifier("id")}`);

                return returned.length > 0;
            }

            // MySQL: no RETURNING — the affected-row count is the CAS signal.
            const result = await queryRun(on, dialect, base);

            return (dialect.affectedRows ? dialect.affectedRows(result ?? { rowsAffected: 0 }) : 0) > 0;
        } catch (error) {
            return mapWriteError(dialect, error, table);
        }
    };

    /**
     * Run an optimistic-concurrency-guarded write — the D1 twin of the DO
     * dialect's `runGuardedWrite`. D1 stores rows as real columns (no `__doc__`
     * blob) and `SqlCtxExec.run` returns no rows-affected count, so the CAS is
     * expressed as `WHERE "id" IS ? AND "_version" IS ? ... RETURNING "id"` run
     * via `exec.all` (both D1 and node:sqlite support `RETURNING`). The bound
     * values are the RAW column values captured at read time ({@link rawRow});
     * `IS` gives NULL-safe equality, which is what makes a row written before
     * {@link OCC_VERSION_COLUMN} existed (version `NULL`) still guardable. An
     * empty RETURNING set means a concurrent write committed during the
     * intervening `await` and changed the row — surfaced as a
     * {@link ConflictError}.
     *
     * The guard binds TWO parameters at any table width. Comparing every
     * physical column instead — which is what this did — cost `2N+2` parameters
     * on an `UPDATE` and blew D1's 100-per-statement ceiling from 50 declared
     * fields up, so a table that provisioned and inserted fine lost every update
     * to a redacted "Internal error". The version bump rides in the `SET` list
     * as `COALESCE("_version", 0) + 1`, an expression rather than a bound value,
     * so it costs nothing against that budget either.
     *
     * Bumping on every guarded write also gives MySQL a real affected-rows
     * signal: a `patch` that writes back identical field values would otherwise
     * report 0 rows changed and read as a phantom conflict.
     *
     * `snapshot` of `undefined` means there was nothing on disk at read time
     * (only happens on the delete path when the row was already gone); the
     * guard is skipped because there is no write to perform.
     */
    const runGuardedWrite = async (
        table: string,
        verb: "DELETE" | "UPDATE",
        setClause: SQL | undefined,
        snapshot: Record<string, unknown> | undefined,
        on: SqlCtxExec,
    ): Promise<void> => {
        if (snapshot === undefined) {
            return;
        }

        if (!(await tryGuardedWrite(table, verb, setClause, snapshot, undefined, on))) {
            throw new ConflictError(`optimistic concurrency conflict on "${table}" — the row changed during this mutation; refetch and retry`, "occ");
        }
    };

    /**
     * The version columns a {@link runGuardedWrite} `UPDATE` of `snapshot` leaves
     * on the row: `_version` bumped as its `SET` does, and `_creationTime` as
     * written. The search companion's write lands only while the row still holds
     * them.
     */
    const writtenBy = (snapshot: Record<string, unknown> | undefined, creationTime: unknown = snapshot?.["_creationTime"]): Record<string, unknown> => {
        return { _creationTime: creationTime, [OCC_VERSION_COLUMN]: nextRowVersion.value(snapshot?.[OCC_VERSION_COLUMN]) };
    };

    /**
     * The row `patch` would write from the RAW `snapshot`: merge, `onUpdate`, refinements and the caller's verdict.
     * Shared by `writePatch` and `patchMany`'s batched path, so a batched row is the row `patch` writes.
     */
    const preparePatchRow = (
        tableName: string,
        definition: TableDefinitionLike,
        id: string,
        patch: Record<string, unknown>,
        snapshot: Record<string, unknown> | undefined,
        patchOptions: PatchWriteOptions | undefined,
    ): { existing: Record<string, unknown>; merged: Record<string, unknown>; snapshot: Record<string, unknown> } => {
        const existing = decodeRow(definition, snapshot);

        if (!existing || snapshot === undefined) {
            throw new LunoraError("NOT_FOUND", `document not found: ${id}`);
        }

        // Atomic field operators resolve against THIS read; the version check below
        // rejects the write if the row has moved since, and `patch` re-reads.
        const effectivePatch = resolvePatch(definition, patch, existing);
        const mergedRow: Record<string, unknown> = { ...existing, ...stripReservedPatchFields(effectivePatch), _id: id };

        applyOnUpdate(definition, effectivePatch, mergedRow, auth);

        // The returned document, the trigger's and the change record are what a later `get` reads back.
        removeUnsetColumns(unsetOnNullColumns(definition), effectivePatch, mergedRow);

        // Refinement checks fire on the merged row so a patch that flips
        // a field to an invalid value is rejected before D1 sees it. A transform
        // column (`v.from` anywhere inside) is stored as its parsed output, and is
        // parsed only when the patch sets it to something other than what is stored:
        // the rest of the row, an update hook's value included, is stored output,
        // which its own transform would reject or apply twice.
        const patched = new Set(Object.keys(effectivePatch));
        const merged = runRowValidators(definition, mergedRow, {
            only: patched,
            patched,
            previous: () => existing,
            table: tableName,
            tolerateStoredNull: true,
        });

        assertStorableStrings(dialect.name, Object.fromEntries(Object.keys(effectivePatch).map((field) => [field, merged[field]])));

        // The caller's authorization verdict, taken on the row this attempt actually produces:
        // `merged` carries each transform column's parsed OUTPUT, which is what lands.
        assertPatchAllowed(patchOptions, existing, merged);

        return { existing, merged, snapshot };
    };

    /** Every column of `merged` as the `SET` list of a full-row UPDATE. */
    const patchAssignments = (definition: TableDefinitionLike, merged: Record<string, unknown>): SQL =>
        sql.join(
            // eslint-disable-next-line unicorn/no-null -- SQL bind value: an absent column must bind `null`, not undefined.
            Object.keys(definition.shape).map((field) => sql`${sql.identifier(field)} = ${serializeDocumentColumn(definition, field, merged[field] ?? null)}`),
            sql`, `,
        );

    /**
     * The update pipeline `patch` and `patchIf` share, applied to the RAW
     * `snapshot` read just before: merge, `onUpdate`, refinements, the
     * before-update trigger, one guarded UPDATE (with `condition` ANDed in when
     * given), then companions, CDC and the after-update trigger. Returns the
     * written document, or `undefined` when the guarded UPDATE matched no row —
     * the row moved since `snapshot`, or no longer matches `condition`.
     */
    const writePatch = async (
        tableName: string,
        definition: TableDefinitionLike,
        id: string,
        patch: Record<string, unknown>,
        rawSnapshot: Record<string, unknown> | undefined,
        condition?: SQL,
        patchOptions?: PatchWriteOptions,
    ): Promise<Record<string, unknown> | undefined> => {
        const { existing, merged, snapshot } = preparePatchRow(tableName, definition, id, patch, rawSnapshot, patchOptions);

        if (hasMatchingTrigger(tableName, "before", "update")) {
            await fireTriggers("before", "update", { doc: { ...merged }, id, op: "update", previous: existing, table: tableName });
        }

        await ensureBackfilledForTable(tableName);
        await ensureRankBackfilledForTable(tableName);

        const assignments = patchAssignments(definition, merged);

        const written = await writeWithCompanions(
            tableName,
            async (on) => await tryGuardedWrite(tableName, "UPDATE", assignments, snapshot, condition, on),
            async (on) => [...(await aggregateStatements(tableName, existing, merged, on)), ...(await rankStatements(tableName, id, existing, merged))],
            id,
            cdcStatements(tableName, id, "update", merged),
        );

        if (!written) {
            return undefined;
        }

        await syncSearch(tableName, id, { document: merged, previous: existing, written: writtenBy(snapshot) });

        if (hasMatchingTrigger(tableName, "after", "update")) {
            await fireTriggers("after", "update", { doc: merged, id, op: "update", previous: existing, table: tableName });
        }

        return merged;
    };

    /** Serialize a document into the ordered `[id, _creationTime, ...fields]` column tuple. */
    const columnTuple = (
        definition: TableDefinitionLike,
        id: string,
        creationTime: number,
        document: Record<string, unknown>,
    ): { columns: string[]; values: unknown[] } => {
        const fields = Object.keys(definition.shape);

        return {
            // Raw (unquoted) column names — the INSERT quotes them via `sql.identifier`.
            columns: ["id", "_creationTime", ...fields],
            // eslint-disable-next-line unicorn/no-null -- SQL bind value: an absent column must bind `null`, not undefined.
            values: [id, creationTime, ...fields.map((field) => serializeDocumentColumn(definition, field, document[field] ?? null))],
        };
    };

    /**
     * Indexed groupBy fast-path: when an aggregateIndex's `by` matches the
     * request, every group answer is already in the reducer-aware `__agg_`
     * companion — read each group's `__value__`/`__count__` and project via
     * `readAggregateValue`. Covers every op (count/sum/avg/min/max). Returns the
     * group entries, or `undefined` to signal "fall through to the SQL
     * `GROUP BY` scan" (no matching index, or its counter isn't built).
     */
    const tryIndexedGroupBy = async (
        tableName: string,
        aggregateIndexes: ReadonlyArray<AggregateIndexDefinitionLike>,
        agg: NonNullable<GroupByOptions["agg"]>,
        groupOptions: GroupByOptions,
    ): Promise<GroupByEntry[] | undefined> => {
        const planned = selectIndexForGroupBy(aggregateIndexes, agg.op, agg.field, groupOptions.by, groupOptions.where);

        if (!planned) {
            return undefined;
        }

        const counterReady = await ensureBackfilled(tableName, planned.index);

        if (!counterReady) {
            return undefined;
        }

        const aggTable = aggregateTableName(tableName, planned.index.name);
        const partialKeys = Object.keys(planned.partial);

        // Fully-specified group key → at most one companion row.
        if (partialKeys.length === (planned.index.by ?? []).length && partialKeys.length > 0) {
            const encoded = encodeAggregateKey(planned.index.by ?? [], planned.partial);
            const rowsIndexed = await queryAll(
                exec,
                dialect,
                sql`SELECT ${sql.identifier("__value__")} AS ${sql.identifier("value")}, ${sql.identifier("__count__")} AS ${sql.identifier("count")} FROM ${sql.identifier(aggTable)} WHERE ${sql.identifier("__key__")} = ${encoded}`,
            );

            if (rowsIndexed.length === 0) {
                return [];
            }

            const row = rowsIndexed[0] as { count: number; value: null | number };

            return [{ key: { ...planned.partial }, value: readAggregateValue(agg.op, { count: row.count, value: aggregateScalar(row.value) }) }];
        }

        // A partially-constraining request (`where` pins a strict subset of the
        // index's `by`-tuple → `partialKeys.length > 0` but not the full length,
        // since the fully-specified case returned above) can't be answered by
        // enumerating the whole companion: that would leak the groups the `where`
        // filters out (indexed/scan divergence). Fall back to the SQL `GROUP BY`
        // scan, which compiles and honours the `where`. The static-`where`-carry
        // case (a partial key sourced from the index's own baked-in `where`, on a
        // field the request never mentioned) also falls back here — the companion
        // is scoped to that value, so it likewise can't answer an unfiltered
        // request over it; the scan is the correct, complete answer either way.
        if (partialKeys.length > 0) {
            return undefined;
        }

        // Fully open group key (no constraint) → enumerate every companion row.
        const rowsIndexed = await queryAll(
            exec,
            dialect,
            sql`SELECT ${sql.identifier("__key__")} AS ${sql.identifier("key")}, ${sql.identifier("__value__")} AS ${sql.identifier("value")}, ${sql.identifier("__count__")} AS ${sql.identifier("count")} FROM ${sql.identifier(aggTable)}`,
        );

        return rowsIndexed.map((row) => {
            const typed = row as { count: number; key: string; value: null | number };

            return {
                // `encodeAggregateKey` writes `JSON.stringify(encodeWire(ordered))`,
                // so a bare `JSON.parse` hands back the wire-tagged ARRAY rather
                // than the value — a `v.bigint()` group key came out as
                // `["$lunora.wire$","bigint","42"]`. The shard twin decodes it;
                // this side did not, so one query returned different key shapes
                // depending on backend and index materialisation.
                key: decodeWire(JSON.parse(typed.key)) as Record<string, unknown>,
                value: readAggregateValue(agg.op, { count: typed.count, value: aggregateScalar(typed.value) }),
            };
        });
    };

    /**
     * Is `childTable` an explicitly shard-local relation target (`.shardBy()` or
     * root)? Such children live across every shard DO, so a `.global()` parent
     * can only load them via the injected cross-shard reader. A `global`/undefined child of this writer's own
     * database stays on the local D1 writer; one of a sibling database goes through `crossDatabaseReader`.
     */
    const isShardLocalTarget = (childTable: string): boolean => {
        const kind = schema.tables[childTable]?.shardMode?.kind;

        return kind === "shardBy" || kind === "root";
    };

    /**
     * Is `childTable` a table of a sibling `.global()` database, one this writer's own connection cannot serve? A table
     * that never named a `shardMode` counts as the default database's, the way {@link holdsGlobalRows} reads it; an
     * unknown table and a shard-local one are nobody's sibling.
     */
    const isSiblingDatabaseTarget = (childTable: string): boolean => {
        const definition = schema.tables[childTable];

        return (
            definition !== undefined &&
            (definition.shardMode === undefined || definition.shardMode.kind === "global") &&
            !holdsGlobalRows(definition, database, true)
        );
    };

    /**
     * The definition of a table this writer serves. An unknown name and a table of a sibling database are refused: a
     * trigger is handed this raw writer, outside the engine's routing, so without the check its write would run on this
     * writer's connection, failing on a missing table or landing in a stale copy of it.
     */
    const ownTable = (tableName: string): TableDefinitionLike => {
        const definition = schema.tables[tableName];

        if (!definition) {
            throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
        }

        if (isSiblingDatabaseTarget(tableName)) {
            throw new LunoraError(
                "BAD_REQUEST",
                `table '${tableName}' lives in the global database '${globalDatabaseOf(definition)}', not '${database}'; address it through the writer of its database`,
            );
        }

        return definition;
    };

    const crossDatabaseUnsupported = (childTable: string): never => {
        throw new LunoraError(
            "INTERNAL",
            `cross-database relation: the global database '${database}' cannot load '${childTable}' from another database — wire a cross-database reader to support it`,
        );
    };

    const crossDatabaseCountUnsupported = (childTable: string): never => {
        throw new LunoraError(
            "CROSS_DATABASE_UNSUPPORTED",
            `a relation count from the global database '${database}' to '${childTable}' in another database cannot be one SQL statement; read '${childTable}' through its own table`,
        );
    };

    /**
     * Refuse a delete whose `onDelete` chain reaches a table of a sibling database, before the first row changes. The holder
     * probe reads each level only when that level runs, so an earlier hard cascade could commit before a deeper level
     * refused it, and a retry cannot give those rows back. `skipOnDelete` runs no action, so there is no chain to check.
     */
    let hasSiblingTables: boolean | undefined;

    const assertDeleteChainOwned = (root: string, skipOnDelete: boolean): void => {
        // A schema that keeps every table in one database has nothing to refuse, so the relation walk is skipped for it.
        hasSiblingTables ??= Object.keys(schema.tables).some((name) => isSiblingDatabaseTarget(name));

        const holder = skipOnDelete || !hasSiblingTables ? undefined : findForeignHolder(schema, root, isSiblingDatabaseTarget);

        if (holder !== undefined) {
            throw new LunoraError(
                "CROSS_DATABASE_UNSUPPORTED",
                `deleting from '${root}' runs an onDelete action on '${holder}', a table of another database than '${database}'; an onDelete rule cannot span two databases`,
            );
        }
    };

    const crossBackendUnsupported = (childTable: string): never => {
        throw new LunoraError(
            "INTERNAL",
            `cross-backend relation: a global table cannot load the shard-local relation '${childTable}' (it spans every shard) — wire a cross-shard reader to support it`,
        );
    };

    /**
     * SECURITY (RLS across the fan-out): the cross-shard hop is a JSON envelope,
     * so the two carriers the relation loader uses to enforce the CHILD table's
     * read policy can't ride along as-is — and dropping them silently returns
     * every child row for the FK, since the serving shard reads through its RAW
     * ctx-db. Convert both to data (see {@link CrossShardReadArgs}):
     *
     * - `baseWhere` (this hop's policy filter) is ANDed into `where`.
     * - `relationBaseWhere` (a function, for NESTED `with` levels) is projected
     *   into a table → filter map over the tables the hop can reach: its `with`,
     *   `where` and `baseWhere`, and the relations each projected policy filters by
     *   (see `projectRelationPolicies`). Tables with no restricting policy simply
     *   don't appear; a reached protected table with none refuses.
     *
     * `relationMask` has the same problem and NO such projection: a mask policy
     * isn't serializable (a custom `MaskFn` is a closure over the request, and
     * `"hash"` needs the caller context). THIS hop's own rows are still masked —
     * the relation loader applies the mask to whatever the fetcher returns — but a
     * nested `with` is hydrated on the serving shard, past the mask's reach. So a
     * masked read that would cross with nested relations is REFUSED rather than
     * served in the clear, matching how the mask middleware already fails closed
     * on `aggregate`/`groupBy` over a masked column.
     */
    const toCrossShardArgs = (childTable: string, childArgs: Parameters<DatabaseWriterLike["findMany"]>[1]): CrossShardReadArgs => {
        if (childArgs?.relationMask !== undefined && childArgs.with !== undefined && Object.keys(childArgs.with).length > 0) {
            throw new LunoraError(
                "MASK_UNSUPPORTED",
                `masking cannot follow a nested \`with\` across the cross-shard relation hop to "${childTable}" — the nested rows are hydrated on the serving shard, where the mask policy does not exist. Read the nested relation at its own (masked) call site instead.`,
            );
        }

        const where = mergeWhere(childArgs?.baseWhere, childArgs?.where);

        // Forwarded verbatim to the shard reader, which would refuse it too; refuse here so no hop is made first.
        assertNoForgedRelationMarker(where);
        assertNoForgedRelationMarker(childArgs?.with);

        const relationPolicies = childArgs?.relationBaseWhere
            ? projectRelationPolicies(childTable, childArgs.with, where, schema, childArgs.relationBaseWhere)
            : {};

        return {
            orderBy: childArgs?.orderBy,
            relationPolicies,
            where,
            with: childArgs?.with,
        };
    };

    // Backend-routed child fetch for the relation pre-resolver, available to the
    // aggregate/count/groupBy paths (the `findMany` method aliases this for its
    // nested `with` load). Mutually recursive with `writer`, so it reads
    // `writer` at call time.
    const relationPredicateFetcher: DatabaseWriterLike["findMany"] = (childTable, childArgs) => {
        if (isSiblingDatabaseTarget(childTable)) {
            return crossDatabaseReader
                ? crossDatabaseReader(childTable, { ...toCrossShardArgs(childTable, childArgs), cursor: childArgs?.cursor, limit: childArgs?.limit })
                : crossDatabaseUnsupported(childTable);
        }

        if (!isShardLocalTarget(childTable)) {
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- lazy closure read of post-construction `writer`
            return writer.findMany(childTable, childArgs);
        }

        return crossShardReader ? crossShardReader(childTable, toCrossShardArgs(childTable, childArgs)) : crossBackendUnsupported(childTable);
    };

    /**
     * Resolve relation-crossing predicates on the aggregate/count/groupBy paths
     * (the ones that compile `where` directly). D1 has no EXISTS push-down, so
     * this is semijoin-only and an oversized child key set fails closed via the
     * configured key cap. The child read honours its own RLS through
     * `relationBaseWhere`, so a relation-filtered aggregate can never measure
     * rows the caller can't see. Returns the input reference unchanged when no
     * relation predicate is present — callers use that to keep their indexed
     * fast-path.
     */
    const resolveAggregateRelations = (
        where: WhereInput | undefined,
        predicateTable: string,
        relationBaseWhere: ((table: string) => undefined | WhereInput) | undefined,
    ): Promise<WhereInput | undefined> =>
        resolveRelationPredicates(where, {
            fetcher: relationPredicateFetcher,
            maxRelationKeys,
            relationBaseWhere,
            schema,
            tableName: predicateTable,
        });

    /**
     * Point-read coalescer for `get`. Rows come back keyed by id so a missing
     * id resolves to `null` rather than shifting the result order.
     */
    const pointReads = createPointReadBatcher<Record<string, unknown>>(async (table, ids) => {
        const rows = await queryAll(exec, dialect, sql`SELECT * FROM ${sql.identifier(table)} WHERE ${sql.identifier("id")} IN (${bindList(ids)})`);
        const byId = new Map<string, Record<string, unknown>>();

        for (const row of rows) {
            const { id } = row;

            if (typeof id === "string") {
                byId.set(id, row);
            }
        }

        return byId;
    });

    /**
     * Compile a `findMany` read down to its SQL. The predicate, ordering and page size come from
     * {@link composeReadPredicate}, so this only emits them as text. Shared by `findMany` and
     * `explain`, so the statement a plan describes is the one a read runs.
     */
    const compileFindMany = async (tableName: string, definition: TableDefinitionLike, args: QueryArgs) => {
        const { fetchLimit, limit, orderKeys, predicate } = await composeReadPredicate(definition, args, {
            fetcher: relationPredicateFetcher,
            maxRelationKeys,
            schema,
            tableName,
        });

        for (const key of orderKeys) {
            assertDeclaredField(definition, tableName, key.field, `orderBy(${tableName})`);
        }

        const whereCondition = compileWhereSql(predicate, whereSqlStrategyFor(definition));
        const orderBy = compileOrderBySql(orderKeys, dialect);

        let query = sql`SELECT * FROM ${sql.identifier(tableName)}`;

        if (whereCondition) {
            query = sql`${query} WHERE ${whereCondition}`;
        }

        query = sql`${query} ORDER BY ${orderBy}`;

        if (fetchLimit !== undefined) {
            query = sql`${query} LIMIT ${sql.raw(String(fetchLimit))}`;
        }

        return { limit, orderKeys, query };
    };

    /**
     * Everything an insert decides about a row before it writes anything: defaults, validators, the stored strings
     * check, the id and the creation time. `insert` and `insertMany` both build their rows here so the two cannot
     * drift; a row that fails here has sent nothing to the store.
     */
    const prepareInsertRow = async (
        tableName: string,
        document: Record<string, unknown>,
        insertOptions: Parameters<DatabaseWriterLike["insert"]>[2],
    ): Promise<{
        creationTime: number;
        definition: TableDefinitionLike;
        documentWithMeta: Record<string, unknown>;
        id: string;
        withDefaults: Record<string, unknown>;
    }> => {
        const definition = ownTable(tableName);

        // Companion DDL must exist before the sync hooks below run an
        // INSERT against the fts/agg/rank tables.
        await ensureMigrated();

        // Refinements declared via `.check(predicate)` fire on the post-default
        // row so a defaulted value still passes its checks. A `v.from` column the
        // caller wrote is stored as its parsed output; a defaulted one is declared as
        // that output already, and a trusted replay holds it.
        if (insertOptions?.allowExplicitId !== true) {
            assertNoMarkerWrite(definition, tableName, "insert", document);
        }

        const withDefaults = runRowValidators(definition, applyInsertDefaults(definition, document, auth), {
            supplied: document,
            table: tableName,
            trusted: insertOptions?.allowExplicitId === true,
        });

        // The caller's verdict, taken on the row with its defaults: one the gate never saw can land here. Before any
        // write, so a refused row in a batch sends nothing.
        assertInsertAllowed(insertOptions?.verify, withDefaults);

        assertStorableStrings(dialect.name, withDefaults);

        let id: string;
        if (insertOptions?.clientId !== undefined) {
            assertValidClientId(insertOptions.clientId);
            id = insertOptions.clientId;
        } else if (insertOptions?.allowExplicitId && typeof withDefaults["_id"] === "string") {
            assertStorableRowId(withDefaults["_id"]);
            id = withDefaults["_id"];
        } else {
            id = generateId();
        }
        // Like `_id` above, a document-supplied `_creationTime` is only honored
        // under the trusted-import `allowExplicitId` opt-in. The default mutation
        // path (and the optimistic `clientId` path) mints from `clock()` so a
        // raw-forwarded client payload can't backdate/forward-date the row —
        // sync reconciles by `clientId`, not by a client-chosen time.
        const creationTime = insertOptions?.allowExplicitId && typeof withDefaults["_creationTime"] === "number" ? withDefaults["_creationTime"] : clock();

        return { creationTime, definition, documentWithMeta: { ...withDefaults, _creationTime: creationTime, _id: id }, id, withDefaults };
    };

    /**
     * Whether `insertMany` may send `tableName`'s rows as multi-row INSERTs in one batch. Only where that batch is
     * one ordered transaction (the sqlite dialect over an exec with `batch` and no `transaction`: D1), and only for
     * a table with nothing that needs each row on its own: a trigger, or an aggregate, rank or search companion.
     * A new per-row hook on the insert path belongs in this check, or batched rows skip it.
     */
    const insertBatchEligible = (tableName: string): boolean => {
        const definition = schema.tables[tableName];

        return (
            definition !== undefined &&
            dialect.name === "sqlite" &&
            exec.batch !== undefined &&
            exec.transaction === undefined &&
            !hasMatchingTrigger(tableName, "before", "insert") &&
            !hasMatchingTrigger(tableName, "after", "insert") &&
            (definition.aggregateIndexes?.length ?? 0) === 0 &&
            (definition.rankIndexes?.length ?? 0) === 0 &&
            (definition.searchIndexes?.length ?? 0) === 0
        );
    };

    /**
     * Write prepared rows as multi-row INSERTs, each batch followed by its rows' change records, in batches of at
     * most {@link MAX_INSERT_BATCH_STATEMENTS} statements. Each batch is one D1 transaction: its rows and records
     * land together or not at all. Atomicity is per batch, so a failure in a later batch leaves the earlier ones
     * stored; each batch is announced through `onWrite` and `onStored` as it commits, so those are not lost.
     */
    const insertRowsBatched = async (
        tableName: string,
        rows: ReadonlyArray<{ columns: string[]; documentWithMeta: Record<string, unknown>; id: string; values: unknown[] }>,
        onStored: ((ids: ReadonlyArray<string>, startIndex: number) => void) | undefined,
    ): Promise<void> => {
        const [first] = rows;

        if (first === undefined) {
            return;
        }

        const { columns } = first;

        for (const row of rows) {
            if (row.columns.length !== columns.length || row.columns.some((column, index) => column !== columns[index])) {
                throw new LunoraError("INTERNAL", `insertMany: rows of "${tableName}" serialized to different column lists`);
            }
        }

        const rowsPerStatement = Math.max(1, Math.floor(MAX_BOUND_PARAMETERS / columns.length));
        // A unit is one INSERT with the change records of its rows; units are never split across batches.
        const units: InsertUnit[] = [];

        for (let start = 0; start < rows.length; start += rowsPerStatement) {
            const chunk = rows.slice(start, start + rowsPerStatement);
            const tuples = chunk.map((row) => sql`(${bindList(row.values)})`);

            units.push({
                cdc: chunk.flatMap((row) => cdcStatements(tableName, row.id, "insert", row.documentWithMeta)),
                ids: chunk.map((row) => row.id),
                insert: sql`INSERT INTO ${sql.identifier(tableName)} (${identifierList(columns)}) VALUES ${sql.join(tuples, sql`, `)}`,
                start,
            });
        }

        for (const batch of packInsertBatches(units)) {
            try {
                // eslint-disable-next-line no-await-in-loop -- batches commit in input order, each one D1 transaction
                await runInOrder(exec, dialect, batch.statements);
            } catch (error) {
                // Like a lone row write outside a transaction: an abandoned batch may still land, and is announced then.
                settleAbandonedWrite(error, tableName, true);
                mapWriteError(dialect, error, tableName);
            }

            options.onWrite?.(tableName);
            onStored?.(batch.ids, batch.start);
        }
    };

    const onDeleteTargets = tablesWithOnDelete(schema);

    /**
     * Whether `deleteMany` may remove `tableName`'s rows with `DELETE … IN` statements in one batch. The same
     * ordered-transaction requirement as {@link insertBatchEligible}, and nothing that needs each row on its own: a
     * delete trigger, an aggregate, rank or search companion, an `onDelete` action some relation declares on the table,
     * or a soft delete (which stamps a marker through the update path). A new per-row hook on the delete path
     * belongs in this check, or batched rows skip it.
     */
    const deleteBatchEligible = (tableName: string): boolean => {
        const definition = schema.tables[tableName];

        return (
            definition !== undefined &&
            dialect.name === "sqlite" &&
            exec.batch !== undefined &&
            exec.transaction === undefined &&
            definition.softDeleteMode === undefined &&
            !onDeleteTargets.has(tableName) &&
            !hasMatchingTrigger(tableName, "before", "delete") &&
            !hasMatchingTrigger(tableName, "after", "delete") &&
            (definition.aggregateIndexes?.length ?? 0) === 0 &&
            (definition.rankIndexes?.length ?? 0) === 0 &&
            (definition.searchIndexes?.length ?? 0) === 0
        );
    };

    /**
     * The statement after a batched row's guarded UPDATE or DELETE: its change record when CDC is on, else a bare
     * check. Either way it fails with {@link BATCH_VERSION_CONFLICT} unless the write changed exactly one row, aborting
     * the batch, so a record is only ever written for a row whose version check held.
     */
    const batchRowGuard = (tableName: string, id: string, op: "delete" | "update", doc: Record<string, unknown> | undefined): SQL => {
        const check = sql`json_extract('{}', CASE WHEN changes() = 1 THEN '$' ELSE ${sql.raw(`'${BATCH_VERSION_CONFLICT}'`)} END) IS NOT NULL`;

        if (!cdcEnabled) {
            return sql`SELECT 1 WHERE ${check}`;
        }

        // eslint-disable-next-line unicorn/no-null -- SQL NULL is a delete's post-image, as `cdcAppendSql` writes it.
        const postImage = doc === undefined ? null : encodeCdcDocJson(doc);

        return sql`INSERT INTO ${sql.identifier(CDC_LOG_TABLE)} (${identifierList(["ts", "table", "id", "op", "doc"])}) SELECT ${clock()}, ${tableName}, ${id}, ${op}, ${postImage} WHERE ${check}`;
    };

    /**
     * Read `ids` once and take each one's `verify` on the row read, as `delete` takes it; then one guarded
     * `DELETE … WHERE id IS ? AND _version IS ?` per row, followed by {@link batchRowGuard}, which aborts the batch
     * should the row have moved since this read. An id with no row is a no-op, as for `delete`.
     */
    const checkedDeleteUnits = async (
        tableName: string,
        ids: ReadonlyArray<string>,
        verify: ReadonlyMap<string, DeleteVerifier> | undefined,
    ): Promise<WriteUnit[]> => {
        const definition = schema.tables[tableName];

        if (ids.length === 0 || definition === undefined) {
            return [];
        }

        const snapshots = new Map<string, Record<string, unknown>>();

        for (let start = 0; start < ids.length; start += MAX_BOUND_PARAMETERS) {
            const chunk = ids.slice(start, start + MAX_BOUND_PARAMETERS);
            // eslint-disable-next-line no-await-in-loop -- one read per chunk under the bind limit, before anything is written
            const rows = await queryAll(
                writeSnapshotExec,
                dialect,
                sql`SELECT * FROM ${sql.identifier(tableName)} WHERE ${sql.identifier("id")} IN (${bindList(chunk)})`,
            );

            for (const row of rows) {
                snapshots.set(String(row["id"]), row);
            }
        }

        return ids.flatMap((id) => {
            const snapshot = snapshots.get(id);

            if (snapshot === undefined) {
                return [];
            }

            assertDeleteAllowed(verify?.get(id), decodeRow(definition, snapshot));

            return [
                {
                    ids: [id],
                    statements: [guardedWriteSql(tableName, "DELETE", undefined, snapshot, undefined), batchRowGuard(tableName, id, "delete", undefined)],
                },
            ];
        });
    };

    /**
     * Delete `ids` (distinct) as `DELETE … WHERE id IN (…)` statements in batches of at most
     * {@link MAX_INSERT_BATCH_STATEMENTS} statements. With CDC on, each DELETE is preceded by an `INSERT … SELECT`
     * of the change records of the rows it is about to remove: within the batch's transaction that is exactly the
     * rows that exist, so an unknown id gets no record, without a read first. The records keep input order.
     * An id `verify` names goes through {@link checkedDeleteUnits} instead: read, decided, and deleted under its
     * version; a moved row aborts its batch, whose rows then take `deleteRow` one by one.
     * Each batch is announced through `onWrite` and `onStored` as it commits.
     */
    const deleteRowsBatched = async (
        tableName: string,
        ids: ReadonlyArray<string>,
        verify: ReadonlyMap<string, DeleteVerifier> | undefined,
        onStored: ((ids: ReadonlyArray<string>) => void) | undefined,
        deleteRow: (id: string) => Promise<void>,
    ): Promise<void> => {
        const table = sql.identifier(tableName);
        // A record statement binds its timestamp, table name and op besides the ids.
        const perStatement = MAX_BOUND_PARAMETERS - 3;
        const checked = ids.filter((id) => verify?.has(id) === true);
        // Checked rows are read and decided before anything is sent, so a refusal deletes nothing.
        const units: WriteUnit[] = await checkedDeleteUnits(tableName, checked, verify);
        const unchecked = ids.filter((id) => verify?.has(id) !== true);

        for (let start = 0; start < unchecked.length; start += perStatement) {
            const chunk = unchecked.slice(start, start + perStatement);
            const statements: SQL[] = [];

            if (cdcEnabled) {
                const wanted = sql.join(
                    chunk.map((id, index) => sql`(${sql.raw(String(index))}, ${id})`),
                    sql`, `,
                );

                statements.push(
                    sql`INSERT INTO ${sql.identifier(CDC_LOG_TABLE)} (${identifierList(["ts", "table", "id", "op", "doc"])}) SELECT ${clock()}, ${tableName}, ${table}.${sql.identifier("id")}, ${"delete"}, NULL FROM (VALUES ${wanted}) AS ${sql.identifier("wanted")}, ${table} WHERE ${table}.${sql.identifier("id")} = ${sql.identifier("wanted")}.${sql.identifier("column2")} ORDER BY ${sql.identifier("wanted")}.${sql.identifier("column1")}`,
                );
            }

            statements.push(sql`DELETE FROM ${table} WHERE ${sql.identifier("id")} IN (${bindList(chunk)})`);
            units.push({ ids: chunk, statements });
        }

        for (const batch of packWriteBatches(units)) {
            try {
                // eslint-disable-next-line no-await-in-loop -- batches commit in input order, each one D1 transaction
                await runInOrder(exec, dialect, batch.statements);
            } catch (error) {
                if (!isBatchVersionConflict(error)) {
                    settleAbandonedWrite(error, tableName, true);
                    mapWriteError(dialect, error, tableName);
                }

                // A checked row moved since its read: the batch rolled back whole, and its rows take `delete` one by
                // one, which reads each again and takes its verdict on that read.
                for (const id of batch.ids) {
                    // eslint-disable-next-line no-await-in-loop -- the per-row path, in order: a refusal stops at its row
                    await deleteRow(id);
                    onStored?.([id]);
                }

                continue;
            }

            options.onWrite?.(tableName);
            onStored?.(batch.ids);
        }
    };

    /**
     * Whether `patchMany` may write `patches` to `tableName` as guarded UPDATEs in one batch. The same
     * ordered-transaction requirement as {@link insertBatchEligible}; no update trigger and no aggregate, rank or search
     * companion; and only plain value patches (no operator or field path, which resolve against a re-read row), each
     * row once, none touching a unique column (a breach would abort the batch rather than stop at its row) or the
     * soft-delete marker. A new per-row hook on the update path belongs in this check, or batched rows skip it.
     */
    const patchBatchEligible = (tableName: string, patches: ReadonlyArray<{ id: string; patch: Record<string, unknown> }>): boolean => {
        const definition = schema.tables[tableName];

        if (
            definition === undefined ||
            dialect.name !== "sqlite" ||
            exec.batch === undefined ||
            exec.transaction !== undefined ||
            hasMatchingTrigger(tableName, "before", "update") ||
            hasMatchingTrigger(tableName, "after", "update") ||
            (definition.aggregateIndexes?.length ?? 0) > 0 ||
            (definition.rankIndexes?.length ?? 0) > 0 ||
            (definition.searchIndexes?.length ?? 0) > 0
        ) {
            return false;
        }

        const unique = uniqueIndexFields(definition.indexes, definition.shape).flat();
        const hooked = new Set(tableColumns(definition).flatMap(([field, column]) => (column.onUpdateFn === undefined ? [] : [field])));

        // An `onUpdate` hook rewrites its column on every patch that leaves it out, so a unique one can collide on a
        // row whose patch never names it, and a collision would abort the batch rather than stop at its row.
        if (unique.some((field) => hooked.has(field))) {
            return false;
        }

        const guarded = new Set(unique);

        const seen = new Set<string>();

        return patches.every(({ id, patch }) => {
            if (seen.has(id) || patchDependsOnRow(definition, patch) || Object.keys(patch).some((field) => guarded.has(field))) {
                return false;
            }

            seen.add(id);

            return true;
        });
    };

    /**
     * Read every row of `patches` once, prepare each as `patch` would, then write them as guarded UPDATEs, each
     * followed by {@link batchRowGuard}, in batches of at most {@link MAX_INSERT_BATCH_STATEMENTS} statements. A row
     * that moved since the read aborts its batch whole (D1 runs a batch as one transaction); that batch's rows then go
     * through `patch` one by one, which re-reads each and raises `ConflictError` exactly where `patch` would. Each
     * committed batch is announced through `onWrite` and `onStored`.
     */
    const patchRowsBatched = async (
        tableName: string,
        definition: TableDefinitionLike,
        patches: ReadonlyArray<{ id: string; options?: PatchWriteOptions; patch: Record<string, unknown> }>,
        onStored: ((ids: ReadonlyArray<string>) => void) | undefined,
        patchRow: (entry: { id: string; options?: PatchWriteOptions; patch: Record<string, unknown> }) => Promise<void>,
    ): Promise<void> => {
        const snapshots = new Map<string, Record<string, unknown>>();

        for (let start = 0; start < patches.length; start += MAX_BOUND_PARAMETERS) {
            const chunk = patches.slice(start, start + MAX_BOUND_PARAMETERS).map(({ id }) => id);
            // eslint-disable-next-line no-await-in-loop -- one read per chunk under the bind limit, before anything is written
            const rows = await queryAll(
                writeSnapshotExec,
                dialect,
                sql`SELECT * FROM ${sql.identifier(tableName)} WHERE ${sql.identifier("id")} IN (${bindList(chunk)})`,
            );

            for (const row of rows) {
                snapshots.set(String(row["id"]), row);
            }
        }

        // Every row is prepared before the first is sent, so a missing row, a refused value or a `verify` that says no
        // (taken, as `patch` takes it, on the row this read returned and the post-image built from it) sends nothing.
        // The version guard then holds each row to that read, so the verdict is about the row that lands.
        const units: WriteUnit[] = patches.map(({ id, options: patchOptions, patch }) => {
            assertMarkerUnchanged(definition, tableName, "patchMany", patch, snapshots.get(id));

            const { merged, snapshot } = preparePatchRow(tableName, definition, id, patch, snapshots.get(id), patchOptions);

            return {
                ids: [id],
                statements: [
                    guardedWriteSql(tableName, "UPDATE", patchAssignments(definition, merged), snapshot, undefined),
                    batchRowGuard(tableName, id, "update", merged),
                ],
            };
        });
        const entryOf = new Map(patches.map((entry) => [entry.id, entry]));

        for (const batch of packWriteBatches(units)) {
            try {
                // eslint-disable-next-line no-await-in-loop -- batches commit in input order, each one D1 transaction
                await runInOrder(exec, dialect, batch.statements);
            } catch (error) {
                if (!isBatchVersionConflict(error)) {
                    settleAbandonedWrite(error, tableName, true);
                    mapWriteError(dialect, error, tableName);
                }

                for (const id of batch.ids) {
                    // eslint-disable-next-line no-await-in-loop -- the per-row path, in order: a conflict stops at its row
                    await patchRow(entryOf.get(id) as { id: string; options?: PatchWriteOptions; patch: Record<string, unknown> });
                    onStored?.([id]);
                }

                continue;
            }

            options.onWrite?.(tableName);
            onStored?.(batch.ids);
        }
    };

    const relationWrites = describeRelationWrites(schema);

    // A `consistency: "primary"` read runs on a second ctx-db built over the exec's primary, so
    // the whole read (relation loads included) is served from the primary, not just its top-level
    // rows. The primary exec opens its own session per statement (see `buildPrimaryExec`), so the
    // writer carries no read state and is built once. The primary-built ctx-db has no `primary` of
    // its own, so this does not recurse. It shares `provisionScope`, so the DDL sweep is not
    // repeated, and the gate runs on the replica so no DDL goes through the primary exec.
    let primaryWriter: DatabaseWriterLike | undefined;
    const primaryReads = async (): Promise<DatabaseWriterLike | undefined> => {
        const { primary } = options.exec;

        if (primary === undefined) {
            return undefined;
        }

        await ensureMigrated();

        primaryWriter ??= createSqlCtxDb({ ...options, exec: primary, provisionScope });

        return primaryWriter;
    };

    const writer: DatabaseWriterLike = {
        relationWrites,

        /**
         * Which tables the changelog saw a write to after `sinceSeq` (see
         * {@link DatabaseWriterLike.cdcChangedTables}) — `undefined` when this
         * store has CDC disabled, since there is then no log to answer from and
         * the caller must fall back to re-reading. A missing/never-migrated log
         * table reports the same way rather than throwing: "no visibility" is a
         * state the caller already handles, and a poll tick is the wrong place
         * to surface a migration problem.
         */
        async cdcChangedTables(
            sinceSeq: number,
            readOptions?: { cursorOnly?: boolean },
        ): Promise<{ cursor: number; floor?: number; tables: string[] } | undefined> {
            if (!cdcEnabled) {
                return undefined;
            }

            try {
                await ensureMigrated();

                return await readSqlCdcChangedTables(exec, sinceSeq, dialect, { ...readOptions, now: clock(), retained: cdcRetentionMs !== undefined });
            } catch {
                return undefined;
            }
        },

        async aggregate(tableName, aggOptions: AggregateOptions): Promise<AggregateResult> {
            const definition = ownTable(tableName);

            // Ensure the companion tables exist so the indexed fast-path can
            // find (and backfill) the `__agg_` companion instead of falling
            // back to a scan on a binding that never ran the migration helper.
            await ensureMigrated();

            // Reject an off-allowlist `op` up front (it's a compile-time-only
            // type) before it can reach any SQL-emitting path.
            aggregateSqlFunction(aggOptions.op);

            if (aggOptions.op === "count") {
                return writer.count(tableName, {
                    baseWhere: aggOptions.baseWhere,
                    relationBaseWhere: aggOptions.relationBaseWhere,
                    restrictsCounts: aggOptions.restrictsCounts,
                    where: aggOptions.where,
                });
            }

            if (!aggOptions.field) {
                throw new LunoraError("INTERNAL", `aggregate(${tableName}, { op: "${aggOptions.op}" }): "field" is required for non-count reducers`);
            }

            // Soft delete: aggregate over LIVE rows only; force the scan path (the
            // indexed companion counts deleted rows too).
            const aggScope = softDeleteScope(definition.softDeleteMode, undefined);
            const effective = mergeWhere(mergeWhere(aggOptions.baseWhere, aggOptions.where), aggScope);
            // Rewrite any relation-crossing predicate to a flat semijoin clause
            // before compiling. The resolver returns `effective` unchanged when
            // there is none, so `hasRelation` skips the no-op fetch and disables
            // the indexed fast-path (which can't honour a relation filter and
            // would otherwise silently over-aggregate).
            const resolved = await resolveAggregateRelations(effective, tableName, aggOptions.relationBaseWhere);
            const hasRelation = resolved !== effective;

            // Indexed fast-path: the `__agg_` companion is now reducer-aware
            // (`__value__` holds the sum / running sum / extreme, `__count__`
            // the row count), so a matching `(by, field, op)` index whose
            // counter is materialized answers sum/avg/min/max in one row lookup.
            // We only attempt it when no baseWhere is set; the RLS predicate
            // falls through to the SQL scan below.
            if (definition.aggregateIndexes && !aggOptions.baseWhere && !hasRelation && !aggScope) {
                const planned = selectIndexForAggregate(definition.aggregateIndexes, aggOptions.op, aggOptions.field, aggOptions.where);

                if (planned) {
                    const counterReady = await ensureBackfilled(tableName, planned.index);

                    if (counterReady) {
                        const encoded = encodeAggregateKey(planned.index.by ?? [], planned.key);
                        const aggTable = aggregateTableName(tableName, planned.index.name);
                        const rows = await queryAll(
                            exec,
                            dialect,
                            sql`SELECT ${sql.identifier("__value__")} AS ${sql.identifier("value")}, ${sql.identifier("__count__")} AS ${sql.identifier("count")} FROM ${sql.identifier(aggTable)} WHERE ${sql.identifier("__key__")} = ${encoded}`,
                        );
                        const row = rows[0] as { count: number; value: null | number } | undefined;

                        return readAggregateValue(aggOptions.op, row === undefined ? undefined : { count: row.count, value: aggregateScalar(row.value) });
                    }
                }
            }

            assertDeclaredField(definition, tableName, aggOptions.field, `aggregate(${tableName}, { op: "${aggOptions.op}", field: "${aggOptions.field}" })`);
            assertReducibleBySql(definition, aggOptions.field, `aggregate(${tableName}, { op: "${aggOptions.op}", field: "${aggOptions.field}" })`);

            const whereCondition = compileWhereSql(resolved, whereSqlStrategyFor(definition));
            const aggregateFunction = sql.raw(aggregateSqlFunction(aggOptions.op));
            const query = sql`SELECT ${aggregateFunction}(${columnRefSql(aggOptions.field)}) AS ${sql.identifier("value")} FROM ${sql.identifier(tableName)}`;
            const rows = await queryAll(exec, dialect, whereCondition ? sql`${query} WHERE ${whereCondition}` : query);
            const value = rows[0]?.["value"];

            return aggregateScanValue(definition, aggOptions.op, aggOptions.field, value);
        },

        async count(tableName, whereOrOptions) {
            const definition = ownTable(tableName);

            // Ensure the `__agg_` companion exists so the indexed count path
            // can find (and backfill) it rather than scanning.
            await ensureMigrated();

            const countOptions = normalizeCountArgument(whereOrOptions);

            if (countOptions.restrictsCounts) {
                throw new CountRlsUnsupportedError(tableName);
            }

            // Soft delete: a `count()` reflects LIVE rows; force the scan path.
            const countScope = softDeleteScope(definition.softDeleteMode, undefined);
            const effective = mergeWhere(mergeWhere(countOptions.baseWhere, countOptions.where), countScope);
            // Rewrite any relation-crossing predicate to a flat semijoin clause
            // before compiling. `hasRelation` (resolver returned a new tree)
            // disables the indexed counter, which can't honour a relation filter.
            const resolved = await resolveAggregateRelations(effective, tableName, countOptions.relationBaseWhere);
            const hasRelation = resolved !== effective;

            // Indexed path: same planner as the DO dialect (see ctx-db.ts).
            // We only attempt the counter when no baseWhere is set; otherwise
            // we route uniformly through SQL so the RLS predicate participates.
            if (definition.aggregateIndexes && !countOptions.baseWhere && !hasRelation && !countScope) {
                const planned = selectIndexForCount(definition.aggregateIndexes, countOptions.where);

                if (planned) {
                    const counterReady = await ensureBackfilled(tableName, planned.index);

                    if (counterReady) {
                        const encoded = encodeAggregateKey(planned.index.by ?? [], planned.key);
                        const aggTable = aggregateTableName(tableName, planned.index.name);
                        const rows = await queryAll(
                            exec,
                            dialect,
                            sql`SELECT ${sql.identifier("__value__")} AS ${sql.identifier("value")} FROM ${sql.identifier(aggTable)} WHERE ${sql.identifier("__key__")} = ${encoded}`,
                        );

                        return Number(rows[0]?.["value"] ?? 0);
                    }
                }
            }

            const whereCondition = compileWhereSql(resolved, whereSqlStrategyFor(definition));
            const query = sql`SELECT COUNT(*) AS ${sql.identifier("count")} FROM ${sql.identifier(tableName)}`;
            const rows = await queryAll(exec, dialect, whereCondition ? sql`${query} WHERE ${whereCondition}` : query);

            return Number(rows[0]?.["count"] ?? 0);
        },

        async delete(table, id, deleteOptions) {
            // A remote-write replay runs on the shard-local writer only; this one would stamp its own marker over the image.
            if (deleteOptions?.asStored !== undefined) {
                throw new LunoraError("NOT_IMPLEMENTED", `ctx.db.delete("${table}"): asStored is not supported on a .global() table's writer`);
            }

            const tableName = await resolveGlobalTable(table);

            if (!tableName) {
                // A shard-local table, or one this database holds no row of, is a no-op; a table of a sibling database is
                // refused, because reporting success would leave the row in place.
                ownTable(table);

                return;
            }

            // Apply declared `onDelete` actions to holder rows before the
            // physical delete, mirroring the DO path. Snapshot the RAW stored
            // row up front so the optimistic-concurrency CAS below compares
            // stored-value to stored-value across the cascade `await` window.
            const definition = schema.tables[tableName];

            if (!definition) {
                return;
            }

            assertDeleteChainOwned(tableName, deleteOptions?.skipOnDelete === true);

            const snapshot = await rawRow(tableName, id);

            // An absent row is a no-op, before any trigger or cascade: a pinned
            // table is not probed for the id, so this read is the existence check.
            if (snapshot === undefined) {
                return;
            }

            const existing = decodeRow(definition, snapshot);
            // Soft delete unless `hard` was forced; `softField` undefined ⇒ legacy
            // physical path. A delete cascades as a delete (soft→soft, hard→hard).
            const hard = deleteOptions?.hard === true;
            const softField = !hard && definition.softDeleteMode ? definition.softDeleteMode.field : undefined;

            // Idempotent: re-soft-deleting an already-soft-deleted (or absent) row
            // is a no-op so the cascade + companion sync don't fire spuriously.
            if (softField && (!existing || (existing[softField] !== null && existing[softField] !== undefined))) {
                return;
            }

            // The caller's verdict, taken on the row this delete is guarded on: the version check below holds the
            // delete to this read, so the verdict is about the row that goes.
            assertDeleteAllowed(deleteOptions?.verify, existing);

            // `before` fires ahead of cascade resolution so a throwing guard
            // aborts the delete before any holder rows are touched.
            if (hasMatchingTrigger(tableName, "before", "delete")) {
                await fireTriggers("before", "delete", { id, op: "delete", previous: existing ?? undefined, table: tableName });
            }

            // A holder kept in a Durable Object has no table in this database, so
            // the action is refused by name rather than left to a "no such table".
            if (deleteOptions?.skipOnDelete !== true) {
                await applyOnDelete({
                    deletedId: id,
                    deletedReference: (references) => existing?.[references],
                    findHolders: async (holderTable, field, value, page) => {
                        if (isShardLocalTarget(holderTable)) {
                            throw new LunoraError(
                                "INTERNAL",
                                `cross-backend cascade from global '${tableName}' into shard-local '${holderTable}' is not supported: its rows live in Durable Objects, which this delete cannot reach. Remove the relation's onDelete and delete the '${holderTable}' rows yourself, or make '${holderTable}' a .global() table`,
                            );
                        }

                        // A hard delete must see soft-deleted holders to remove them; a
                        // soft delete skips already-deleted holders.
                        const holders = await writer.findMany(holderTable, {
                            ...page,
                            consistency: "primary",
                            includeDeleted: hard,
                            where: { [field]: value },
                        });

                        return holders.page;
                    },
                    // `verify` judges the row this delete targets; a holder is judged by `verifyCascade`, for its own table.
                    onCascade: (holderTable, holderId) => {
                        const verifyCascade = deleteOptions?.verifyCascade;

                        return writer.delete(holderTable, holderId, {
                            ...deleteOptions,
                            verify: verifyCascade === undefined ? undefined : (row) => verifyCascade(holderTable, row),
                        });
                    },
                    onRestrict: (message) => {
                        throw new ConflictError(message, "restrict");
                    },
                    onSetNull: (holderTable, holderId, field) => {
                        // eslint-disable-next-line unicorn/no-null -- onSetNull writes a SQL NULL into the holder column; that is the literal value being persisted.
                        const cleared = { [field]: null };
                        const verifyCascade = deleteOptions?.verifyCascade;
                        const verify: PatchVerifier | undefined =
                            verifyCascade === undefined ? undefined : (previous, next) => verifyCascade(holderTable, previous, next);

                        return writer.patch(holderTable, holderId, cleared, { verify });
                    },
                    schema,
                    tableName,
                });
            }

            await ensureBackfilledForTable(tableName);
            await ensureRankBackfilledForTable(tableName);

            if (softField && existing) {
                // Soft delete: keep the row, stamp the marker via an all-column
                // UPDATE (same encoding as `patch`). Companions re-sync to the
                // merged row; read scoping (not companion removal) hides it.
                const marker = { [softField]: clock() };
                const merged: Record<string, unknown> = { ...existing, ...marker };

                // The marker is this write's explicit field; every other `$onUpdateFn` column restamps like any other update.
                applyOnUpdate(definition, marker, merged, auth);
                const assignments = sql.join(
                    Object.keys(definition.shape).map(
                        // eslint-disable-next-line unicorn/no-null -- SQL bind value: an absent column binds `null`, matching the patch path.
                        (field) => sql`${sql.identifier(field)} = ${serializeDocumentColumn(definition, field, merged[field] ?? null)}`,
                    ),
                    sql`, `,
                );

                // The rank companion has no marker column to filter on, so a soft
                // delete REMOVES the rank entry (like a physical delete); search +
                // aggregates stay maintained (search hides via the read filter).
                // `restore()` re-adds the rank entry through the patch path.
                await writeWithCompanions(
                    tableName,
                    async (on) => {
                        await runGuardedWrite(tableName, "UPDATE", assignments, snapshot, on);

                        return true;
                    },
                    async (on) => [
                        ...(await aggregateStatements(tableName, existing, merged, on)),
                        ...(await rankStatements(tableName, id, existing, undefined)),
                    ],
                    id,
                    cdcStatements(tableName, id, "update", merged),
                );
                await syncSearch(tableName, id, { document: merged, previous: existing, written: writtenBy(snapshot) });

                // `delete()` was called → fire the DELETE triggers (the flag flip
                // is the storage detail of how the delete is recorded).
                if (hasMatchingTrigger(tableName, "after", "delete")) {
                    await fireTriggers("after", "delete", { id, op: "delete", previous: existing, table: tableName });
                }

                return;
            }

            await writeWithCompanions(
                tableName,
                async (on) => {
                    await runGuardedWrite(tableName, "DELETE", undefined, snapshot, on);

                    return true;
                },
                async (on) => [
                    ...(await aggregateStatements(tableName, existing ?? undefined, undefined, on)),
                    ...(await rankStatements(tableName, id, existing ?? undefined, undefined)),
                ],
                id,
                cdcStatements(tableName, id, "delete"),
            );

            // The row is gone from here on: a failure below is reported as such (see `afterBaseRowCommitted`).
            await afterBaseRowCommitted(tableName, id, async () => {
                await syncSearch(tableName, id, undefined);

                if (hasMatchingTrigger(tableName, "after", "delete")) {
                    await fireTriggers("after", "delete", { id, op: "delete", previous: existing ?? undefined, table: tableName });
                }
            });
        },

        /**
         * Delete `ids` of `table`; an id with no row is a no-op. On a table {@link deleteBatchEligible} admits, the
         * rows go in one D1 batch (several past {@link MAX_INSERT_BATCH_STATEMENTS} statements) with their change
         * records and no read; anywhere else it runs `delete` per id. `onStored` names each id once its delete has
         * settled, so rows removed ahead of a failure are still announced. Returns the requested count.
         */
        async deleteMany(table, ids, batchOptions) {
            assertWithinBatchCap(ids.length, resolveBatchCap(batchOptions?.limit, "deleteMany", batchLimitError), "deleteMany", batchLimitError);

            const tableName = await resolveGlobalTable(table);

            const verifyOf = (id: string): { verify?: DeleteVerifier; verifyCascade?: CascadeVerifier } | undefined => {
                const verify = batchOptions?.verify?.get(id);
                const verifyCascade = batchOptions?.verifyCascade;

                return verify === undefined && verifyCascade === undefined ? undefined : { verify, verifyCascade };
            };

            if (tableName === undefined || !deleteBatchEligible(tableName)) {
                for (const id of ids) {
                    // eslint-disable-next-line no-await-in-loop -- sequential by design: each row's cascade and companions land before the next
                    await writer.delete(table, id, verifyOf(id));
                    batchOptions?.onStored?.([id]);
                }

                return { deleted: ids.length };
            }

            // A repeated id is a no-op the second time, as on the per-row path.
            const distinct = [...new Set(ids)];

            if (distinct.length === 0) {
                return { deleted: 0 };
            }

            await deleteRowsBatched(tableName, distinct, batchOptions?.verify, batchOptions?.onStored, async (id) =>
                writer.delete(tableName, id, verifyOf(id)),
            );
            await afterBaseRowCommitted(tableName, distinct.at(-1) as string, sweepCdcRetention);

            return { deleted: ids.length };
        },

        async findFirst(tableName, args = {}) {
            if (args.consistency === "primary") {
                const primary = await primaryReads();

                if (primary !== undefined) {
                    return primary.findFirst(tableName, args);
                }
            }

            const result = await writer.findMany(tableName, { ...args, limit: 1 });

            // eslint-disable-next-line unicorn/no-null -- findFirst's public return is `doc | null`; no match returns null.
            return result.page[0] ?? null;
        },

        async findFirstOrThrow(tableName, args = {}) {
            const document = await writer.findFirst(tableName, args);

            if (document === null) {
                throw new NotFoundError(`findFirstOrThrow: no "${tableName}" document matched`);
            }

            return document;
        },

        async findMany(tableName, args = {}) {
            if (args.consistency === "primary") {
                const primary = await primaryReads();

                if (primary !== undefined) {
                    return primary.findMany(tableName, args);
                }
            }

            const definition = ownTable(tableName);

            // Refused before the page is read, so an empty page does not slip past a count the same request refuses on a full one.
            for (const countName of Object.keys(args.with?.["_count"] ?? {})) {
                const countRelation = definition.relationMap?.[countName];

                if (countRelation !== undefined && countRelation.through === undefined && isSiblingDatabaseTarget(countRelation.table)) {
                    crossDatabaseCountUnsupported(countRelation.table);
                }
            }

            // The primary list read — provision the global tables first so a
            // fresh database returns an empty page instead of `no such table`.
            await ensureMigrated();

            /**
             * Grouped aggregate counter for `_count` relation loading. For
             * local D1 children, issues one `SELECT :whereField AS __fk__,
             * COUNT(*) … GROUP BY :whereField` and returns all tallies in a
             * single round-trip. For shard-local (cross-shard reverse
             * direction), fans out parallel scalar `crossShardCounter` calls
             * since the coordinator interface doesn't expose grouped counts.
             *
             * CORRECTNESS: `policyWhere` may contain relation predicates (e.g.
             * `{author:{is:W}}`). These are resolved via `resolveAggregateRelations`
             * BEFORE `compileWhereSql` so they are rewritten into flat IN clauses
             * rather than compiled raw as scalar equality (which never matches).
             * The cross-shard fan-out path routes through `crossShardCounter`,
             * whose serving shard resolves predicates in its full `count()`, under
             * the policies projected here for the tables they reach.
             */
            const relationGroupedCounter = async (
                childTable: string,
                whereField: string,
                values: unknown[],
                policyWhere?: WhereInput,
                relationBaseWhere?: (table: string) => undefined | WhereInput,
            ): Promise<Map<unknown, number>> => {
                // One grouped statement cannot read a table of another database: refuse it rather than count against a missing table.
                if (isSiblingDatabaseTarget(childTable)) {
                    return crossDatabaseCountUnsupported(childTable);
                }

                if (isShardLocalTarget(childTable)) {
                    // Cross-shard reverse direction: parallel scalar counts per FK value.
                    if (!crossShardCounter) {
                        return crossBackendUnsupported(childTable);
                    }

                    const relationPolicies = relationBaseWhere ? projectRelationPolicies(childTable, undefined, policyWhere, schema, relationBaseWhere) : {};

                    return fanOutScalarCounts(
                        (table, where) => crossShardCounter(table, { relationPolicies, where }),
                        childTable,
                        whereField,
                        values,
                        policyWhere,
                    );
                }

                // Local D1 child: one grouped SQL query.
                const childDefinition = schema.tables[childTable];

                if (!childDefinition) {
                    throw new LunoraError("INTERNAL", `unknown table: ${childTable}`);
                }

                // Build WHERE: whereField IN (values) [AND policyWhere] [AND softDeleteScope].
                // Then resolve any relation predicates before SQL compilation — without
                // this, a relation predicate in policyWhere is compiled as scalar equality
                // and silently returns 0 for every group (fail-closed but wrong).
                const softScope = softDeleteScope(childDefinition.softDeleteMode, undefined);
                const inFilter: WhereInput = { [whereField]: { in: values } };
                const combined = mergeWhere(mergeWhere(inFilter, policyWhere), softScope);
                // resolveAggregateRelations rewrites relation-crossing predicates (e.g.
                // {author:{is:W}}) into flat IN clauses — consistent with count() /
                // findMany(). The table such a predicate reads is filtered by its own
                // policy: without it the count answers for rows the caller cannot read.
                const resolvedCombined = await resolveAggregateRelations(combined, childTable, relationBaseWhere);
                const whereCondition = compileWhereSql(resolvedCombined, whereSqlStrategyFor(childDefinition));

                // `physicalColumn` maps `_id`/`id` → `id`; all other fields are themselves.
                const fieldRef = columnRefSql(whereField);

                let groupQuery = sql`SELECT ${fieldRef} AS __fk__, COUNT(*) AS ${sql.identifier("count")} FROM ${sql.identifier(childTable)}`;

                if (whereCondition) {
                    groupQuery = sql`${groupQuery} WHERE ${whereCondition}`;
                }

                groupQuery = sql`${groupQuery} GROUP BY ${fieldRef}`;

                const groupRows = await queryAll(exec, dialect, groupQuery);
                const foreignKey = childDefinition.shape[whereField];
                const foreignKeyKind = foreignKey && effectiveColumnKind(foreignKey);
                const result = new Map<unknown, number>();

                for (const row of groupRows) {
                    // The caller looks a count up by the parent's decoded value, so a stored form would never match.
                    result.set(sqliteDecode(row["__fk__"], foreignKeyKind), Number(row["count"] ?? 0));
                }

                return result;
            };

            const { limit, orderKeys, query } = await compileFindMany(tableName, definition, args);

            const rows = await queryAll(exec, dialect, query);
            const documents = decodeRows(definition, rows);

            const result = findManyPage(documents, { endCursor: args.endCursor, limit, omitContinueCursor: args.omitContinueCursor, orderKeys });

            if (args.with) {
                await resolveWith({
                    fetcher: relationPredicateFetcher,
                    groupedCounter: relationGroupedCounter,
                    parents: result.page,
                    ...relationHooks(args),
                    schema,
                    tableName,
                    with: args.with,
                });
            }

            // The cursors were encoded from the full, unprojected rows, so `applySelect` only trims the payload.
            return { ...result, page: applySelect(result.page, args.select, args.with) };
        },

        async explain(tableName, args = {}) {
            const definition = ownTable(tableName);

            await ensureMigrated();

            const { query } = await compileFindMany(tableName, definition, args);
            // SQLite and D1 spell it `EXPLAIN QUERY PLAN`; Postgres and MySQL, plain `EXPLAIN`.
            const prefix = dialect.name === "sqlite" ? "EXPLAIN QUERY PLAN" : "EXPLAIN";
            const steps = await queryAll(exec, dialect, sql`${sql.raw(prefix)} ${query}`);
            const { params, sql: text } = dialect.render(query);

            return { params, plan: steps.map((step) => planStepText(step)), sql: text };
        },

        async get(table, id) {
            // `hasOwn` keeps a name such as `constructor` from resolving to a prototype member.
            const definition = Object.hasOwn(schema.tables, table) ? schema.tables[table] : undefined;

            if (!definition) {
                throw new LunoraError("BAD_REQUEST", `ctx.db.get(table, id): "${table}" is not a table in this schema`);
            }

            // Only this database's `.global()` tables are provisioned here; a shard-local row, or one of a sibling database, never lives here.
            if (!holdsGlobalRows(definition, database, true)) {
                // eslint-disable-next-line unicorn/no-null -- writer.get's public return is `doc | null`; an absent row returns null.
                return null;
            }

            await ensureMigrated();

            // Coalesced: every `get` issued in this tick against `table`
            // becomes ONE `IN (…)` round-trip. `Promise.all(ids.map(ctx.db.get))`
            // is the idiomatic join, and against a remote store each of those
            // would otherwise be its own network hop.
            return decodeRow(definition, await pointReads.load(table, id));
        },

        async groupBy(tableName, groupOptions: GroupByOptions): Promise<ReadonlyArray<GroupByEntry>> {
            const definition = ownTable(tableName);

            // Ensure the `__agg_` companion exists so the indexed groupBy path
            // can find (and backfill) it rather than scanning.
            await ensureMigrated();

            const agg = groupOptions.agg ?? { op: "count" };

            // Reject an off-allowlist reducer `op` before any SQL is emitted.
            aggregateSqlFunction(agg.op);

            if (agg.op !== "count" && !agg.field) {
                throw new LunoraError("INTERNAL", `groupBy(${tableName}, { agg: { op: "${agg.op}" } }): "field" is required for non-count reducers`);
            }

            // Soft delete: group over LIVE rows only; force the scan path.
            const groupScope = softDeleteScope(definition.softDeleteMode, undefined);
            const effective = mergeWhere(mergeWhere(groupOptions.baseWhere, groupOptions.where), groupScope);
            // Rewrite any relation-crossing predicate to a flat semijoin clause
            // before compiling. `hasRelation` disables the indexed companion,
            // which can't honour a relation filter and would over-aggregate.
            const resolved = await resolveAggregateRelations(effective, tableName, groupOptions.relationBaseWhere);
            const hasRelation = resolved !== effective;

            // Indexed path: when no baseWhere is set and an aggregateIndex's
            // `by` exactly matches `groupOptions.by`, every group answer is
            // already in the reducer-aware companion table — covers every op
            // (count/sum/avg/min/max) now that `__value__`/`__count__` are
            // maintained per op. baseWhere falls through to scan so RLS composes.
            if (definition.aggregateIndexes && !groupOptions.baseWhere && !hasRelation && !groupScope) {
                const indexed = await tryIndexedGroupBy(tableName, definition.aggregateIndexes, agg, groupOptions);

                if (indexed !== undefined) {
                    return indexed;
                }
            }

            // Whatever the companion above would have answered is exactly what
            // the scan refuses here: every field this hands to SQL — the `by`
            // keys AND the reducer's field.
            assertGroupByReducibleBySql(definition, tableName, groupOptions.by, agg);

            const whereCondition = compileWhereSql(resolved, whereSqlStrategyFor(definition));

            const select: SQL[] = groupOptions.by.map((field) => sql`${columnRefSql(field)} AS ${sql.identifier(field)}`);

            if (agg.op === "count") {
                select.push(sql`COUNT(*) AS ${sql.identifier("value")}`);
            } else {
                // `agg.field` is asserted present for non-count reducers by the
                // guard above; re-check locally so the column ref stays typed
                // without a non-null assertion.
                if (!agg.field) {
                    throw new LunoraError("INTERNAL", `groupBy(${tableName}, { agg: { op: "${agg.op}" } }): "field" is required for non-count reducers`);
                }

                select.push(sql`${sql.raw(aggregateSqlFunction(agg.op))}(${columnRefSql(agg.field)}) AS ${sql.identifier("value")}`);
            }

            const groupBy = sql.join(
                groupOptions.by.map((field) => columnRefSql(field)),
                sql`, `,
            );

            let query = sql`SELECT ${sql.join(select, sql`, `)} FROM ${sql.identifier(tableName)}`;

            if (whereCondition) {
                query = sql`${query} WHERE ${whereCondition}`;
            }

            query = sql`${query} GROUP BY ${groupBy}`;

            const rows = await queryAll(exec, dialect, query);

            return mapGroupByRows(definition, groupOptions.by, rows, agg);
        },

        /**
         * Insert a document. A client-chosen `_id` is **ignored** by default —
         * a caller able to pick its own id can collide with peer rows, defeat
         * unique constraints, and forge references in foreign tables.
         *
         * Two opt-ins override that: a validated `options.clientId` (public —
         * a UUID an optimistic client supplies so a sync engine can reconcile by
         * key) or `options.allowExplicitId` (the trusted dev/admin import path,
         * honoring a verbatim `_id` on `document`). Otherwise a fresh id is
         * minted even if a handler forwards a raw client payload.
         */
        async insert(tableName, document, insertOptions) {
            const { creationTime, definition, documentWithMeta, id, withDefaults } = await prepareInsertRow(tableName, document, insertOptions);

            // `before` sees a shallow copy so an abort-only handler can't reassign
            // the row's top-level fields before they persist. Nested values are
            // still shared by reference — before-handlers are abort/side-effect
            // only, never row transformers (use `.$defaultFn`/`.$onUpdateFn`).
            if (hasMatchingTrigger(tableName, "before", "insert")) {
                await fireTriggers("before", "insert", { doc: { ...documentWithMeta }, id, op: "insert", table: tableName });
            }

            await ensureBackfilledForTable(tableName);
            await ensureRankBackfilledForTable(tableName);

            const { columns, values } = columnTuple(definition, id, creationTime, withDefaults);

            await writeWithCompanions(
                tableName,
                sql`INSERT INTO ${sql.identifier(tableName)} (${identifierList(columns)}) VALUES (${bindList(values)})`,
                async (on) => [
                    ...(await aggregateStatements(tableName, undefined, documentWithMeta, on)),
                    ...(await rankStatements(tableName, id, undefined, documentWithMeta)),
                ],
                id,
                cdcStatements(tableName, id, "insert", documentWithMeta),
            );

            // The row and its companions are stored from here on: a failure below is reported as such (see `afterBaseRowCommitted`).
            await afterBaseRowCommitted(tableName, id, async () => {
                // eslint-disable-next-line unicorn/no-null -- an inserted row's version starts at SQL NULL
                await syncSearch(tableName, id, { document: documentWithMeta, written: { _creationTime: creationTime, [OCC_VERSION_COLUMN]: null } });

                if (hasMatchingTrigger(tableName, "after", "insert")) {
                    await fireTriggers("after", "insert", { doc: documentWithMeta, id, op: "insert", table: tableName });
                }
            });

            return id;
        },

        /**
         * Insert `documents` in input order, returning their ids. On a table {@link insertBatchEligible} admits, the
         * rows are prepared first (so a validator failure sends nothing) and then written as multi-row INSERTs with
         * their change records in one D1 batch of at most {@link MAX_INSERT_BATCH_STATEMENTS} statements, or several
         * consecutive ones: a unique breach stores none of its batch's rows. Anywhere else, or with
         * `skipDuplicates`, it runs `insert` per row and the rows ahead of a failure stay stored.
         */
        async insertMany(tableName, documents, batchOptions) {
            assertWithinBatchCap(documents.length, resolveBatchCap(batchOptions?.limit, "insertMany", batchLimitError), "insertMany", batchLimitError);

            const insertOptions = { ...(batchOptions?.allowExplicitId === true ? { allowExplicitId: true } : {}), verify: batchOptions?.verify };

            if (batchOptions?.skipDuplicates === true || documents.length < 2 || !insertBatchEligible(tableName)) {
                return insertEachRow(
                    async (document) => writer.insert(tableName, document, insertOptions),
                    documents,
                    batchOptions?.skipDuplicates === true,
                    batchOptions?.onStored,
                );
            }

            const rows: { columns: string[]; documentWithMeta: Record<string, unknown>; id: string; values: unknown[] }[] = [];

            for (const document of documents) {
                // eslint-disable-next-line no-await-in-loop -- in order, so the first invalid row is the one reported
                const { creationTime, definition, documentWithMeta, id, withDefaults } = await prepareInsertRow(tableName, document, insertOptions);

                rows.push({ ...columnTuple(definition, id, creationTime, withDefaults), documentWithMeta, id });
            }

            await insertRowsBatched(tableName, rows, batchOptions?.onStored);

            const ids = rows.map((row) => row.id);

            await afterBaseRowCommitted(tableName, ids.at(-1) as string, sweepCdcRetention);

            return ids;
        },

        normalizeId(tableName, id) {
            return normalizeIdStructurally(schema, tableName, id);
        },

        async patch(table, id, patch, patchOptions, markerWrite?: typeof OWN_MARKER_WRITE) {
            // A key present with value `undefined` is a silent-data-loss footgun:
            // `runRowValidators` skips it (`v.optional(x).parse(undefined)` is
            // fine) and `serializeColumnValue(merged[field] ?? null)` then wrote
            // SQL NULL, so `patch(id, { bio: undefined })` cleared the column with
            // no error. The shard twin has refused this since it was found there;
            // sharing its guard rather than restating it is what keeps the two
            // from drifting again.
            assertNoExplicitUndefined("patch", patch);
            const tableName = await resolveGlobalTable(table);

            if (!tableName) {
                throw new LunoraError("NOT_FOUND", `document not found: ${id}`);
            }

            const definition = schema.tables[tableName];

            if (!definition) {
                throw new LunoraError("NOT_FOUND", `document not found: ${id}`);
            }

            // Each attempt reads the RAW stored row alongside the decoded `existing`: the raw values
            // seed the optimistic-concurrency CAS, before the before-update trigger's `await` window
            // can let a concurrent write slip in. A plain patch that loses the version check is a real
            // conflict. An operator patch (`{ increment: 1 }`) is a function of the row, not a value the
            // caller saw, so it re-reads and re-resolves: concurrent counters must not throw.
            const attempts = patchDependsOnRow(definition, patch) ? OCC_RETRY_ATTEMPTS : 1;

            for (let attempt = 0; attempt < attempts; attempt += 1) {
                // eslint-disable-next-line no-await-in-loop -- each attempt re-reads the row a lost race moved
                const snapshot = await rawRow(tableName, id);

                if (markerWrite !== OWN_MARKER_WRITE) {
                    assertMarkerUnchanged(definition, tableName, "patch", patch, snapshot);
                }

                // eslint-disable-next-line no-await-in-loop -- see above
                if (await writePatch(tableName, definition, id, patch, snapshot, undefined, patchOptions)) {
                    return;
                }
            }

            throw new ConflictError(`optimistic concurrency conflict on "${tableName}" — the row changed during this mutation; refetch and retry`, "occ");
        },

        /**
         * Patch each row of `patches` in input order. On a table and patch set {@link patchBatchEligible} admits, every
         * row is read in one round trip and prepared first (so a missing row or a refused value sends nothing), then
         * written with its change record in one D1 batch, or several past {@link MAX_INSERT_BATCH_STATEMENTS}
         * statements. Anywhere else it runs `patch` per row. `onStored` names each row once it is stored. An entry's
         * `verify` is taken as `patch` takes it; on the batched path every row's verdict comes before the first write.
         */
        async patchMany(table, patches, batchOptions) {
            assertWithinBatchCap(patches.length, resolveBatchCap(batchOptions?.limit, "patchMany", batchLimitError), "patchMany", batchLimitError);

            const tableName = await resolveGlobalTable(table);
            const definition = tableName === undefined ? undefined : schema.tables[tableName];

            // Every entry, before the first write, so a refused one leaves the earlier rows as they were.
            for (const entry of patches) {
                assertNoMarkerWrite(definition, tableName ?? table, "patchMany", entry.patch);
            }

            if (tableName === undefined || definition === undefined || patches.length === 0 || !patchBatchEligible(tableName, patches)) {
                for (const { id, options: patchOptions, patch } of patches) {
                    // eslint-disable-next-line no-await-in-loop -- sequential by design: a failed row stops the rows after it
                    await writer.patch(table, id, patch, patchOptions);
                    batchOptions?.onStored?.([id]);
                }

                return { patched: patches.length };
            }

            for (const { patch } of patches) {
                assertNoExplicitUndefined("patch", patch);
            }

            await patchRowsBatched(tableName, definition, patches, batchOptions?.onStored, async (entry) =>
                writer.patch(tableName, entry.id, entry.patch, entry.options),
            );
            await afterBaseRowCommitted(tableName, patches.at(-1)?.id as string, sweepCdcRetention);

            return { patched: patches.length };
        },

        /**
         * Conditional patch — see `DatabaseWriterLike.patchIf`. One statement
         * decides: `UPDATE … WHERE id = ? AND _version IS ? AND (<where>)`, on D1,
         * Postgres and MySQL alike (MySQL reads the affected-row count).
         *
         * The read before it fetches the row and evaluates `where` in the same
         * `SELECT`, so a non-matching row returns without firing a trigger. When
         * the UPDATE then misses, the row moved after that read: it is read and
         * decided again, up to `maxAttempts` rounds, then `ConflictError`.
         */
        async patchIf(table, id, args) {
            assertNoExplicitUndefined("patchIf", args.patch);

            const tableName = await resolveGlobalTable(table);
            const definition = tableName === undefined ? undefined : schema.tables[tableName];
            const condition = definition === undefined ? undefined : (compileWhereSql(args.where, whereSqlStrategyFor(definition)) ?? sql`1 = 1`);

            // Refused before the row is read: a `where` that matches nothing would otherwise report `applied: false`.
            if (tableName !== undefined && definition !== undefined) {
                assertNoMarkerWrite(definition, tableName, "patchIf", args.patch);
            }

            return runPatchIf(tableName ?? table, args.maxAttempts, async () => {
                // A table that keeps no rows here has no row to match.
                if (tableName === undefined || definition === undefined || condition === undefined) {
                    // eslint-disable-next-line unicorn/no-null -- no such row: nothing to match, nothing written
                    return { applied: false, doc: null };
                }

                const [read] = await queryAll(
                    writeSnapshotExec,
                    dialect,
                    sql`SELECT *, CASE WHEN (${condition}) THEN 1 ELSE 0 END AS ${sql.identifier(PATCH_IF_MATCH_COLUMN)} FROM ${sql.identifier(tableName)} WHERE ${sql.identifier("id")} = ${id}`,
                );

                if (read === undefined) {
                    // eslint-disable-next-line unicorn/no-null -- no such row: nothing to match, nothing written
                    return { applied: false, doc: null };
                }

                const { [PATCH_IF_MATCH_COLUMN]: match, ...snapshot } = read;

                if (Number(match) !== 1) {
                    // eslint-disable-next-line unicorn/no-null -- `doc` is `Record | null`, matching `get`
                    return { applied: false, doc: decodeRow(definition, snapshot) ?? null };
                }

                assertMarkerUnchanged(definition, tableName, "patchIf", args.patch, snapshot);

                const merged = await writePatch(tableName, definition, id, args.patch, snapshot, condition, { verify: args.verify });

                return merged && { applied: true, doc: merged };
            });
        },

        async restore(table, id, restoreOptions) {
            const tableName = await resolveGlobalTable(table);
            // Read before the table check because a pinned table is not probed for the id, and an absent row reports as
            // not found whatever its table.
            const snapshot = tableName === undefined ? undefined : await rawRow(tableName, id);

            if (!tableName || snapshot === undefined) {
                throw new LunoraError("NOT_FOUND", `document not found: ${id}`);
            }

            const definition = schema.tables[tableName];
            const field = definition?.softDeleteMode?.field;

            if (!definition || !field) {
                throw new LunoraError("INTERNAL", `ctx.db.restore: table "${tableName}" is not a .softDelete() table`);
            }

            // `patch` sees the marker change and re-adds the row's rank entry with the write.
            // eslint-disable-next-line unicorn/no-null -- clearing the soft-delete marker writes SQL NULL into the column
            await (writer.patch as (...args: unknown[]) => Promise<void>)(table, id, { [field]: null }, restoreOptions, OWN_MARKER_WRITE);
        },

        query(tableName) {
            const definition = ownTable(tableName);

            const LEGACY_READER_ERROR = "the legacy query()/withIndex() reader is not available on the D1 (global) backend; use findMany";

            // The D1 backend doesn't expose the scan/index reader — `findMany`
            // is the public read surface there. Only `.withSearchIndex()` is
            // supported, so a staged search runs and every other terminal op
            // throws the same legacy-reader error the bare `query()` used to.
            // Predicates pushed on by `.filter()`. RLS installs one of these on
            // every restricted read, so a search reader that refused them would
            // make `.withSearchIndex()` unusable on any table with a read policy.
            //
            // Every one of them runs over every returned row. A `whereFilter` that
            // `isPushableWhere` proves exact on this engine is ALSO ANDed into the
            // search SQL (`pushedWhere`), so it does not widen the read; any other
            // predicate makes a bounded read scan the whole relevance window, as
            // it does on the shard reader.
            const searchFilters: ((document: Record<string, unknown>) => boolean)[] = [];
            let inMemoryFilters = 0;
            let pushedWhere: undefined | WhereInput;

            // MySQL text equality follows the column collation, and a table
            // created before `@lunora/hyperdrive` pinned `utf8mb4_0900_bin` keeps a
            // case-folding, PAD SPACE one — so string comparisons stay in memory
            // there. The main-table `where` below does re-collate such columns, but
            // the search companion's own columns are not covered by that probe.
            const exactText = dialect.name !== "mysql";

            // The pushed `where` joins the main table as `m`, beside the search
            // companion, so every column it names is qualified.
            const mainTableStrategy: WhereSqlStrategy = {
                ...whereSqlStrategyFor(definition),
                // Replaces the base reference, so it repeats the base's declared-field check.
                fieldRef: (field) => {
                    assertDeclaredField(definition, tableName, field, `where(${tableName})`);

                    return sql`m.${columnRefSql(field)}`;
                },
                // `isPushableWhere` keeps every path out of this `where`, and the inherited guard would not carry the `m.` qualifier.
                rangeTypeGuard: () => {
                    throw new LunoraError("INTERNAL", "a path range is never pushed into a search");
                },
            };

            const passesSearchFilters = (document: Record<string, unknown>): boolean => searchFilters.every((predicate) => predicate(document));

            const runSearch = async (stage: SearchStage, limit: number | undefined): Promise<Record<string, unknown>[]> => {
                // Ensure the search companion exists (and is backfilled) before
                // reading it — the fts5 shadow, or the portable inverted table.
                await ensureMigrated();

                // Relevance order bounds the read: the caller's limit when there
                // is one, `MAX_SEARCH_SCAN` otherwise. An in-memory filter
                // narrows *within* that window rather than widening the read, so
                // it reads the full window and trims after. A pushed one is in
                // the SQL already, so the caller's limit stands.
                // Placeholders the search statement binds besides the policy: up to
                // two per term (the portable layout tests each term twice), plus
                // its staged `.eq()` filters. The policy's `in` lists are budgeted
                // against what is left of D1's per-statement cap.
                const searchParams = 2 * MAX_SEARCH_TERMS + stage.filters.length;
                const compiled = pushedWhere === undefined ? undefined : compileWhereSql(pushedWhere, mainTableStrategy, undefined, searchParams);
                // A policy too wide to fit beside the search at all (dozens of
                // equality branches) is filtered in memory instead of failing.
                const tooWide =
                    compiled !== undefined &&
                    dialect.name === "sqlite" &&
                    dialect.render(compiled).params.length + searchParams > WORKERD_SQLITE_LIMITS.boundParams;
                const scope = tooWide ? undefined : compiled;
                const selective = inMemoryFilters > 0 || tooWide;
                const rows = await runSqlSearch(
                    exec,
                    dialect,
                    definition,
                    tableName,
                    scope === undefined ? stage : { ...stage, scope },
                    resolveSearchScan(selective ? undefined : limit),
                );

                // An unbounded read asked for one row past the cap; a full
                // window means the caller would get a prefix that looks whole.
                if (!selective && limit === undefined) {
                    assertSearchWithinCap(rows);
                }

                const kept = rows.filter((row) => passesSearchFilters(row));

                return limit === undefined ? kept : kept.slice(0, limit);
            };

            const buildReader = (stage: SearchStage | undefined): TableReaderLike => {
                const reader: TableReaderLike = {
                    /**
                     * Lazy row iteration, paging through `paginate` exactly as the
                     * shard reader does — so `for await` behaves the same on a
                     * `.global()` table as on a sharded one, and hits the same
                     * directed `LEGACY_READER_ERROR` when the chain is not a
                     * search stage (via `paginate` below). Without this the
                     * public `TableReader` type promised an iterator that only
                     * one backend had.
                     */
                    // eslint-disable-next-line generator-star-spacing -- prettier owns this spacing and formats it as `async *[…]`; the rule wants `async* […]`, and prettier runs last
                    async *[Symbol.asyncIterator]() {
                        if (!stage) {
                            throw new LunoraError("INTERNAL", LEGACY_READER_ERROR);
                        }

                        // Runs the same unbounded read `.collect()` runs, rather
                        // than paging.
                        //
                        // Paging here could not terminate honestly. A page is
                        // capped at `MAX_SEARCH_SCAN`, and a page sized to the
                        // cap cannot fetch the probe row that tells "exactly
                        // that many matches" from "ten times as many" — so
                        // `planSearchPage` refuses it rather than reporting a
                        // false `isDone`. A `for await` built on paging would
                        // therefore die at the cap with a `BAD_REQUEST` it
                        // cannot act on, while `.collect()` on the same query
                        // raises the cap error. The unbounded read gives one
                        // answer for both.
                        //
                        // Nothing is given up: the page size was the cap, so
                        // the old loop already read the whole window in one
                        // query and a `break` saved nothing. Relevance order is
                        // why — a scored search has to rank its whole window
                        // before it knows which row is first.
                        yield* await runSearch(stage, undefined);
                    },
                    async collect() {
                        if (!stage) {
                            throw new LunoraError("INTERNAL", LEGACY_READER_ERROR);
                        }

                        return runSearch(stage, undefined);
                    },
                    // eslint-disable-next-line @typescript-eslint/require-await -- declared `() => Promise<...>` so every caller can uniformly `await`/`.rejects` it; `async` here (rather than a bare throw) is what turns this into a rejected promise instead of a synchronous throw
                    async collectWithScores() {
                        // The three search layouts (`search-layout.ts`) compute and
                        // order by `__score__` in SQL exactly like the sharded FTS5
                        // path does, but none of them selects it back out of the
                        // final row set — the same discard `.global()`'s `collect()`
                        // has always done. Surfacing it needs plumbing through all
                        // three layouts, not just this reader, so — like
                        // `withGeoIndex()` below — this fails closed with a clear
                        // error instead of a confusing "not a function" for now.
                        throw new LunoraError(
                            // A backend limitation the caller can act on, not a
                            // fault in Lunora. `INTERNAL` made it a 500 that read
                            // as a bug and could not be branched on; the
                            // `*_UNSUPPORTED` codes are how every other
                            // topology limit in the catalogue is expressed.
                            "GLOBAL_SEARCH_SCORES_UNSUPPORTED",
                            `collectWithScores() is not supported on \`.global()\` tables (table "${tableName}") — relevance scores are not yet surfaced on this backend; use .collect() instead`,
                        );
                    },
                    filter(predicate) {
                        // Chainable on the bare reader (like `order()` below): RLS
                        // installs a predicate at query() time, BEFORE the caller
                        // can stage `.withSearchIndex()`. `searchFilters` is
                        // scoped to the whole query() call, so a pre-stage
                        // predicate carries into the search stage; a non-search
                        // chain still surfaces LEGACY_READER_ERROR at its
                        // terminal.
                        searchFilters.push(predicate);

                        // A conjunct SQL keeps exactly is pushed even when the rest of the policy is not: the
                        // search window then fills from the caller's own rows. The predicate stays a filter.
                        const pushdown = planWherePushdown(predicate, definition.shape, exactText);

                        if (pushdown !== undefined) {
                            pushedWhere = mergeWhere(pushedWhere, pushdown.where);
                        }

                        if (pushdown?.exact !== true) {
                            inMemoryFilters += 1;
                        }

                        return reader;
                    },
                    async first() {
                        if (!stage) {
                            throw new LunoraError("INTERNAL", LEGACY_READER_ERROR);
                        }

                        const rows = await runSearch(stage, 1);

                        // eslint-disable-next-line unicorn/no-null -- documented `first()` result shape (Doc | null) returned to callers
                        return rows[0] ?? null;
                    },
                    order() {
                        // `.order()` is meaningful only on the scan/index reader,
                        // which D1 doesn't expose (search returns relevance order);
                        // it stays chainable so a non-search chain still surfaces
                        // the same legacy-reader error at its terminal.
                        return reader;
                    },
                    async paginate(pageOptions) {
                        if (!stage) {
                            throw new LunoraError("INTERNAL", LEGACY_READER_ERROR);
                        }

                        // Cursor decoding, the bounded-page refusal and the cap
                        // are the shared policy in `search-query`, so both
                        // backends page identically; one row past the page is
                        // fetched so `hasMore` is observed, not guessed.
                        const plan = planSearchPage(pageOptions);

                        return finishSearchPage(await runSearch(stage, searchPageScan(plan)), plan);
                    },
                    async take(limit) {
                        if (!stage) {
                            throw new LunoraError("INTERNAL", LEGACY_READER_ERROR);
                        }

                        return runSearch(stage, limit);
                    },
                    async unique() {
                        if (!stage) {
                            throw new LunoraError("INTERNAL", LEGACY_READER_ERROR);
                        }

                        // Over-fetch one past the single row we expect: 0 → null,
                        // 1 → the row, ≥2 → ambiguous (an error). Mirrors Convex.
                        const rows = await runSearch(stage, 2);

                        if (rows.length > 1) {
                            throw new NotUniqueError(`unique() on table "${tableName}" matched ${String(rows.length)} documents; expected at most one`);
                        }

                        // eslint-disable-next-line unicorn/no-null -- documented `unique()` result shape (Doc | null) returned to callers
                        return rows[0] ?? null;
                    },
                    withGeoIndex() {
                        // Geospatial (`.geoIndex()` / `.near()` / `.within()`) is a
                        // sharded DO-SQLite feature; `.global()` tables have no
                        // geohash companion, so codegen types this `never` and the
                        // runtime refuses it rather than returning wrong results.
                        throw new LunoraError(
                            "INTERNAL",
                            `geo indexes are not supported on \`.global()\` tables (table "${tableName}") — geospatial queries run only on sharded tables`,
                        );
                    },
                    withIndex() {
                        throw new LunoraError("INTERNAL", LEGACY_READER_ERROR);
                    },
                    withSearchIndex(indexName, search) {
                        // eslint-disable-next-line sonarjs/no-nested-functions -- the .find predicate sits inside the reader builder's terminal; hoisting it out for one lookup would be more indirection than it saves
                        const searchDefinition = (definition.searchIndexes ?? []).find((index) => index.name === indexName);

                        if (!searchDefinition) {
                            throw new LunoraError("INTERNAL", `unknown search index "${indexName}" on table "${tableName}"`);
                        }

                        const searchStage: SearchStage = {
                            definition: searchDefinition,
                            field: searchDefinition.field,
                            filters: [],
                            hasQuery: false,
                            indexName,
                            query: "",
                        };

                        search(createSearchBuilder(searchStage, tableName, createSearchAnalyzer(searchDefinition.language)));

                        if (!searchStage.hasQuery) {
                            throw new LunoraError("INTERNAL", `search index "${indexName}" on table "${tableName}" requires a .search(field, query) call`);
                        }

                        return buildReader(searchStage);
                    },
                };

                return reader;
            };

            return buildReader(undefined);
        },

        async rank(tableName, indexName, rankOptions): Promise<null | RankResult> {
            const definition = ownTable(tableName);

            const index = definition.rankIndexes?.find((i) => i.name === indexName);

            if (!index) {
                throw new LunoraError("INTERNAL", `unknown rankIndex "${indexName}" on table "${tableName}"`);
            }

            // Same RLS coupling-seam semantics as count(): position is a
            // count-rows-strictly-before; an RLS-restricted ctx can't return
            // a correct count, so the rank throws the same error.
            if (rankOptions.restrictsCounts) {
                throw new CountRlsUnsupportedError(tableName);
            }

            // Ensure the `__rank_` companion exists so the indexed rank path
            // can find (and backfill) it rather than returning null.
            await ensureMigrated();

            const counterReady = await ensureRankBackfilled(tableName, index);

            if (!counterReady) {
                // No companion table — caller can't get a rank from D1 in
                // this dialect. Surface as null (the row may exist in the
                // source table but isn't tracked).
                // eslint-disable-next-line unicorn/no-null -- rank's public return is `RankResult | null`; an untracked row reads as null.
                return null;
            }

            const rowId = typeof rankOptions.row === "string" ? rankOptions.row : (rankOptions.row["_id"] as string | undefined);

            if (!rowId) {
                // eslint-disable-next-line unicorn/no-null -- rank's public return is `RankResult | null` (see above).
                return null;
            }

            const rankTable = rankTableName(tableName, index.name);
            const sortColumns = index.sortBy.map((_, i) => sortColumnName(i));
            const selectList = identifierList(["__partition__", ...sortColumns]);
            const ownRows = await queryAll(
                exec,
                dialect,
                sql`SELECT ${selectList} FROM ${sql.identifier(rankTable)} WHERE ${sql.identifier("__id__")} = ${rowId}`,
            );

            const own = ownRows[0];

            if (!own) {
                // eslint-disable-next-line unicorn/no-null -- rank's public return is `RankResult | null` (see above).
                return null;
            }

            const partitionKey = own["__partition__"] as string;

            const effective = mergeWhere(rankOptions.baseWhere, rankOptions.where);

            // rank() uses `where` solely to pin/validate the partition, never as
            // a row filter — a relation-crossing predicate has nowhere to apply,
            // so resolving it would silently drop it (fail-**open**). Reject it.
            assertFlatPredicate(effective, schema, tableName, "rank");

            const partitionFromWhere = resolveRankPartition(index, effective);

            if (partitionFromWhere) {
                const requestedKey = encodePartitionKey(index.partitionBy ?? [], partitionFromWhere);

                if (requestedKey !== partitionKey) {
                    // eslint-disable-next-line unicorn/no-null -- rank's public return is `RankResult | null`; a partition mismatch reads as null.
                    return null;
                }
            }

            const beforeClause = buildRankBeforeBranches(dialect.name, index, sortColumns, own, rowId);

            const beforeRows = await queryAll(
                exec,
                dialect,
                sql`SELECT COUNT(*) AS c FROM ${sql.identifier(rankTable)} WHERE ${sql.identifier("__partition__")} = ${partitionKey} AND (${beforeClause})`,
            );
            const totalRows = await queryAll(
                exec,
                dialect,
                sql`SELECT COUNT(*) AS c FROM ${sql.identifier(rankTable)} WHERE ${sql.identifier("__partition__")} = ${partitionKey}`,
            );

            return { position: Number(beforeRows[0]?.["c"] ?? 0) + 1, total: Number(totalRows[0]?.["c"] ?? 0) };
        },

        async rankPage(tableName, indexName, rankPageOptions = {}): Promise<RankPage> {
            // Parity with rank(): rankPage's `where` only pins the partition, never
            // a row filter, so a relation-crossing predicate would be silently
            // dropped (fail-**open**). Reject it first — mirrors the DO twin, which
            // guards before the rankIndex lookup.
            assertFlatPredicate(mergeWhere(rankPageOptions.baseWhere, rankPageOptions.where), schema, tableName, "rankPage");

            const definition = ownTable(tableName);

            const index = definition.rankIndexes?.find((i) => i.name === indexName);

            if (!index) {
                throw new LunoraError("INTERNAL", `unknown rankIndex "${indexName}" on table "${tableName}"`);
            }

            // Ensure the `__rank_` companion exists so the indexed rankPage path
            // can find (and backfill) it rather than returning an empty page.
            await ensureMigrated();

            const counterReady = await ensureRankBackfilled(tableName, index);

            if (!counterReady) {
                // eslint-disable-next-line unicorn/no-null -- RankPage's public `continueCursor` is `string | null`; an unbuilt companion returns an empty page with a null cursor.
                return { continueCursor: null, isDone: true, page: [] };
            }

            const rankTable = rankTableName(tableName, index.name);
            const sortColumns = index.sortBy.map((_, i) => sortColumnName(i));
            const take = Math.max(1, Math.min(1000, Math.floor(rankPageOptions.take ?? 100)));
            const effective = mergeWhere(rankPageOptions.baseWhere, rankPageOptions.where);
            const partitionFromWhere = resolveRankPartition(index, effective);

            // Column tuple in rank order: [partition, ...sortColumns, id], all
            // ascending except the sort columns, which follow their index.
            const rankColumns = rankPageColumns(index, sortColumns);
            const orderBy = sql.join(
                rankColumns.flatMap((col) => orderTermsFor(dialect, { direction: col.direction, field: col.column, nullable: col.nullable })),
                sql`, `,
            );

            const whereClauses: SQL[] = [];

            // A pre-encoded `partitionKey` from the cross-shard coordinator pins
            // the partition directly; shard-local callers omit it and the
            // partition resolves from `where`. This side read only the `where`
            // form, so a coordinator-issued page silently scanned every partition.
            if (typeof rankPageOptions.partitionKey === "string") {
                whereClauses.push(sql`${sql.identifier("__partition__")} = ${rankPageOptions.partitionKey}`);
            } else if (partitionFromWhere) {
                whereClauses.push(sql`${sql.identifier("__partition__")} = ${encodePartitionKey(index.partitionBy ?? [], partitionFromWhere)}`);
            }

            // `after` wins over `cursor`, sharing the shard twin's resolver: the
            // cross-shard coordinator forwards a structured `{ partitionKey,
            // sortValues, rowId }` key, and this side read only `cursor`. A caller
            // paging with `after` got page one every time — an `after` loop never
            // terminated — with no error, because both fields sit on the SHARED
            // `RankPageOptions` and the facade forwards the object verbatim.
            const seekTuple = resolveRankSeekTuple(rankPageOptions);

            if (seekTuple !== undefined) {
                const seek = buildRankCursorSeek(dialect.name, rankColumns, seekTuple);

                if (seek !== undefined) {
                    whereClauses.push(seek);
                }
            }

            const selectColumns = identifierList([RANK_TIEBREAK, "__partition__", ...sortColumns]);

            let query = sql`SELECT ${selectColumns} FROM ${sql.identifier(rankTable)}`;

            if (whereClauses.length > 0) {
                query = sql`${query} WHERE ${sql.join(whereClauses, sql` AND `)}`;
            }

            query = sql`${query} ORDER BY ${orderBy} LIMIT ${sql.raw(String(take + 1))}`;
            const rankRows = await queryAll(exec, dialect, query);
            const hasMore = rankRows.length > take;
            const usable = hasMore ? rankRows.slice(0, take) : rankRows;

            const ids = usable.map((rankRow) => rankRow[RANK_TIEBREAK] as string);
            const documents = await hydrateRankRows(exec, dialect, definition, tableName, ids);

            // eslint-disable-next-line unicorn/no-null -- RankPage's public `continueCursor` is `string | null`; `null` marks the final page.
            let continueCursor: null | string = null;

            const last = usable.at(-1);

            if (hasMore && last !== undefined) {
                const cursorValues: unknown[] = [last["__partition__"], ...sortColumns.map((column) => last[column]), last[RANK_TIEBREAK]];

                continueCursor = encodeRankCursor(cursorValues);
            }

            return { continueCursor, isDone: !hasMore, page: documents };
        },

        async replace(table, id, document, replaceOptions) {
            // A remote-write replay runs on the shard-local writer only; without the merge, this one would store the
            // stored image as a whole row and clear every column it does not carry.
            if (replaceOptions?.asStored !== undefined) {
                throw new LunoraError("NOT_IMPLEMENTED", `ctx.db.replace("${table}"): asStored is not supported on a .global() table's writer`);
            }

            assertNoExplicitUndefined("replace", document);
            const tableName = await resolveGlobalTable(table);

            if (!tableName) {
                throw new LunoraError("NOT_FOUND", `document not found: ${id}`);
            }

            const definition = schema.tables[tableName];

            if (!definition) {
                throw new LunoraError("NOT_FOUND", `document not found: ${id}`);
            }

            // Always snapshot the RAW stored row — it seeds the optimistic-
            // concurrency CAS below. `previous` (the decoded prior doc) is only
            // needed when a trigger or an aggregate/rank index has to step the
            // old `by`-tuple; decode it from the same snapshot to avoid a second
            // round-trip.
            const snapshot = await rawRow(tableName, id);

            if (snapshot === undefined) {
                throw new LunoraError("NOT_FOUND", `document not found: ${id}`);
            }

            const needsPrevious =
                hasTrigger(schema, tableName, "update") || (definition.aggregateIndexes ?? []).length > 0 || (definition.rankIndexes ?? []).length > 0;
            const previous = needsPrevious ? (decodeRow(definition, snapshot) ?? undefined) : undefined;
            // `_creationTime` is when the row was INSERTED, so a rewrite carries
            // the stored one forward — the same thing `patch` does. Minting a
            // fresh `clock()` here moved every replaced row to the end of every
            // `_creationTime`-ordered index and past every live keyset cursor, so
            // a paginating client saw it twice or never.
            //
            // A client-supplied `_creationTime` is honored only under the
            // trusted-replay `allowExplicitId` opt-in (CDC replay, data-migration
            // rewrite — both replay a row's original creation time); a forged one
            // on the default mutation path cannot overwrite the persisted
            // timestamp.
            const replayed = replaceOptions?.allowExplicitId && typeof document["_creationTime"] === "number" ? document["_creationTime"] : undefined;
            const stored = typeof snapshot["_creationTime"] === "number" ? snapshot["_creationTime"] : undefined;
            // `clock()` is the last resort, for a row with no readable stored
            // timestamp; the `??` chain keeps it unevaluated on the normal paths.
            const creationTime = replayed ?? stored ?? clock();
            const replacement: Record<string, unknown> = {
                ...document,
                ...tombstoneOf(definition, decodeRow(definition, snapshot) ?? {}, replaceOptions?.allowExplicitId === true),
                _creationTime: creationTime,
                _id: id,
            };
            if (replaceOptions?.allowExplicitId !== true) {
                assertNoMarkerWrite(definition, tableName, "replace", document, decodeRow(definition, snapshot) ?? undefined);
            }

            applyOnUpdate(definition, document, replacement, auth);

            // Refinement checks fire on the post-onUpdate row so a defaulted
            // field still has to satisfy its `.check()` predicate. A `v.from` column
            // the caller wrote is stored as its parsed output; an update hook's value
            // is already that output, and so is a trusted replay's document.
            // `replace` takes an insert document, so a column it leaves out takes its schema's default as on insert,
            // except on a trusted replay, which restores a stored row as it was.
            const trusted = replaceOptions?.allowExplicitId === true;
            const replaced = runRowValidators(definition, trusted ? replacement : applySchemaDefaults(definition, replacement), {
                previous: () => previous ?? decodeRow(definition, snapshot) ?? undefined,
                supplied: document,
                table: tableName,
                trusted,
            });

            // As for patch: the verdict is taken on what lands, a schema default and an update hook's value included.
            if (replaceOptions?.verify !== undefined) {
                assertPatchAllowed(replaceOptions, previous ?? decodeRow(definition, snapshot) ?? {}, replaced);
            }

            assertStorableStrings(dialect.name, replaced);

            if (hasMatchingTrigger(tableName, "before", "update")) {
                await fireTriggers("before", "update", { doc: { ...replaced }, id, op: "update", previous, table: tableName });
            }

            await ensureBackfilledForTable(tableName);
            await ensureRankBackfilledForTable(tableName);

            const fields = Object.keys(definition.shape);
            const assignments = sql.join(
                [
                    sql`${sql.identifier("_creationTime")} = ${creationTime}`,
                    // eslint-disable-next-line unicorn/no-null -- SQL bind value: an absent column must bind `null`, not undefined.
                    ...fields.map((field) => sql`${sql.identifier(field)} = ${serializeDocumentColumn(definition, field, replaced[field] ?? null)}`),
                ],
                sql`, `,
            );

            await writeWithCompanions(
                tableName,
                async (on) => {
                    await runGuardedWrite(tableName, "UPDATE", assignments, snapshot, on);

                    return true;
                },
                async (on) => [...(await aggregateStatements(tableName, previous, replaced, on)), ...(await rankStatements(tableName, id, previous, replaced))],
                id,
                cdcStatements(tableName, id, "update", replaced),
            );

            // The row and its companions are stored from here on: a failure below is reported as such (see `afterBaseRowCommitted`).
            await afterBaseRowCommitted(tableName, id, async () => {
                await syncSearch(tableName, id, { document: replaced, previous, written: writtenBy(snapshot, creationTime) });

                if (hasMatchingTrigger(tableName, "after", "update")) {
                    await fireTriggers("after", "update", { doc: replaced, id, op: "update", previous, table: tableName });
                }
            });
        },
    };

    writerDatabases.set(writer, database);

    return writer;
};

export { createSqlCtxDb, databaseOfWriter, readSqlCdcChangedTables, readSqlCdcChanges, readSqlCdcFloor, runSqlCdcMigration, sweepSqlCdcRetention };
export type { SqlCtxDbOptions };

export { decodeGlobalRow, type SqlCtxExec } from "./sql-exec";
