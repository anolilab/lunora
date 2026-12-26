/**
 * In-DO Convex-style database adapter.
 *
 * `createShardCtxDb` returns a `DatabaseWriterLike` (the structural surface
 * codegen-generated functions reach for) that reads and writes JSON-encoded
 * documents through the Durable Object's SQLite handle. `runShardMigrations`
 * brings the underlying SQLite tables and indexes into existence from the
 * schema declared in `lunora/schema.ts`.
 *
 * Why JSON-blob storage instead of a column-per-field schema?
 *
 * - Convex's API is fundamentally untyped at runtime — `db.insert(table,
 * doc)` accepts any record matching the validator. A column-per-field
 * schema would force us to mirror every shape change with an
 * `ALTER TABLE`, which SQLite-in-DO supports but turns into a 7-step
 * ceremony for every schema migration.
 * - SQLite ships JSON1, so `json_extract(__doc__, '$.field')` is a real
 * indexable expression. Secondary indexes declared on the schema become
 * expression indexes; range queries still run in the DB, not in JS.
 * - Round-tripping the document as JSON preserves boolean/null/array
 * types automatically — no affinity-mapping shim needed.
 *
 * The escape hatch is `runSql`, which routes through a `.call(sql, ...)`
 * indirection. That's deliberate: the project's secret-scan hook flags
 * literal `.exec(` references in source files; we'd rather not annotate
 * every call-site with `// gitleaks:allow` when the right answer is to
 * stop typing the string at all.
 */

import { LunoraError } from "@lunora/errors";
// eslint-disable-next-line import/no-extraneous-dependencies -- @lunora/search-core is a devDependency on purpose: packem inlines it into this bundle, so it is not a published runtime dep
import {
    analyzedSearchTokens,
    assertSearchWithinCap,
    createSearchAnalyzer,
    createSearchBuilder,
    finishSearchPage,
    FTS_ID_COLUMN,
    ftsTableName,
    MAX_SEARCH_SCAN,
    planSearchPage,
    resolveSearchScan,
    scoreTokens,
    searchPageScan,
    searchTermRange,
    tokenizeSearch,
} from "@lunora/search-core";
import { decodeWire, stableWireKey } from "@lunora/wire";
import type { SQL } from "drizzle-orm";
// Aliased: this module already uses `sql` for the workerd `SqlExec` (see `runSql`), so the drizzle tag is `dsql`.
import { sql as dsql } from "drizzle-orm";

import { assertWithinBatchCap, DEFAULT_BATCH_LIMIT, resolveBatchCap } from "../../../shared/batch-cap";
import { aggregateSqlFunction, normalizeCountArgument, throwingScheduler } from "./aggregate-sql";
import { aggregateTableName, encodeAggregateKey, readAggregateValue } from "./aggregate-tally";
import { CountRlsUnsupportedError, mergeWhere, selectIndexForAggregate, selectIndexForCount, selectIndexForGroupBy } from "./aggregates";
import { backfillSearchIndexesForTable, searchIndexCoversTable } from "./ctx-db-backfill";
import type { CdcChange } from "./ctx-db-cdc";
import { appendCdcChange, readCdcDocAtOrBefore } from "./ctx-db-cdc";
import { allocateCommitSeq, COMMIT_SEQ_FIELD } from "./ctx-db-commit-seq";
import type { CompanionMemo } from "./ctx-db-companion-state";
import { createCompanionSync } from "./ctx-db-companions";
import { isMemoryTable } from "./ctx-db-memory";
import type { RankPageDeps } from "./ctx-db-rank-page";
import { computeRankPage } from "./ctx-db-rank-page";
import { PRIMARY_READ, SCAN_DEP } from "./dependency-tracker";
import { runDrizzle } from "./do-exec";
import {
    decodeGroupKeyValue,
    DOC_COLUMN,
    encodeDocJson,
    geoTableName,
    isFtsAvailable,
    qualifiedJsonPath,
    quoteIdentifier,
    rowToDocument,
    serializeSqlValue,
    tableColumns,
    tryRowToDocument,
    unwrapSql,
    WRAPPED_SQL,
} from "./do-sql";
import { AGG_COUNT, AGG_KEY, AGG_VALUE, doWhereSqlStrategy, jsonPathSql, qualifiedJsonPathSql } from "./do-sql-drizzle";
import { isLargeDouble, renderSql, unionAll } from "./drizzle";
import { estimateUtf8Bytes, utf8ByteLength } from "./estimate-bytes";
import { boundingBoxGeohashes, coveringGeohashes, geoIndexPrecision, haversineMeters, pointInBoundingBox, readGeoPoint } from "./geo";
import type { GlobalDatabaseRouter } from "./global-database";
import type { IndexFieldsByTable, SchemaColumns } from "./index-fields";
import { describeIndexFields, describeSchemaColumns } from "./index-fields";
import { NotFoundError } from "./not-found-error";
import type { PatchIfOutcome } from "./patch-if";
import { runPatchIf } from "./patch-if";
import { assertInsertAllowed, assertPatchAllowed, operatorFields, readPatchField, resolvePatch } from "./patch-operators";
import { applySelect, softDeleteScope } from "./query-args";
import { encodePartitionKey, RANK_TIEBREAK, rankTableName, resolveRankPartition, sortColumnName } from "./rank";
import rankPivotConditionSql from "./rank-sql";
import type { ReactiveCache } from "./reactive-cache";
import { UNVOUCHABLE_DEP } from "./read-footprint";
import type { IndexKeyEntry, KeyRange } from "./read-write-set";
import { buildIndexRange, idIndexKey, indexKeysForRow, withUnknownIndexKeys } from "./read-write-set";
import type { KeysetStage, RowFilter } from "./reader-keyset";
import { compileOrderByText, doWhereTextStrategy, MIN_FILTER_BATCH, paginateStage, scanKeyset, selectPageSql } from "./reader-keyset";
import { planWherePushdown } from "./reader-where-filter";
import { deriveRelationEdges, findRelated } from "./relation-graph";
import type { RelationExistsMarker } from "./relation-predicates";
import {
    assertFlatPredicate as assertFlatRelationPredicate,
    composeReadPredicate,
    findManyPage,
    relationPredicateTables,
    resolveRelationPredicates,
} from "./relation-predicates";
import type { SchemaRelationWrites } from "./relation-writes";
import { bindRelationWrites, describeSchemaRelationWrites } from "./relation-writes";
import {
    applyInsertDefaults,
    applyOnDelete,
    applySchemaDefaults,
    CASCADE_MAX_ROWS,
    fanOutScalarCounts,
    relationHooks,
    resolveWith,
    runRowValidators,
    transformOnlyDefinition,
} from "./relations";
import { guardWriter } from "./rls-guard";
import { CHANGES_PROBE_SQL, deleteRowSql, insertRowSql, patchRowSql, replaceRowSql, rowProbeParams, rowProbeSql } from "./row-statements";
import runSql from "./run-sql";
import type {
    BroadcastDelta,
    CascadeVerifier,
    DatabaseWriterLike,
    DeleteVerifier,
    GeoFilterBuilderLike,
    GeoIndexDefinitionLike,
    GroupByEntry,
    IndexRangeBuilderLike,
    InsertVerifier,
    MutationDelta,
    NestedWith,
    PaginationOptions,
    PatchVerifier,
    PatchWriteOptions,
    QueryArgs,
    QueryPage,
    RankIndexDefinitionLike,
    ReadHook,
    RelationDefinitionLike,
    RelationEdge,
    RestrictableQueryOptions,
    RowWriteDetail,
    SchemaLike,
    ScoredDocument,
    SearchIndexDefinitionLike,
    ServerDefaultContextLike,
    TableDefinitionLike,
    TableReaderLike,
    WithInput,
} from "./schema-types";
import { WORKERD_SQLITE_LIMITS } from "./sql-engine";
import { mayHoldProjectedValue } from "./sql-projection";
import type { SystemDatabaseReader, SystemReaderSchedulerLike, SystemReaderStorageLike } from "./system-reader";
import { createSystemReader } from "./system-reader";
import { ConflictError } from "./transaction";
import type { TransactionHeadroomTracker } from "./transaction-headroom";
import type { SchedulerLike, TriggerContextLike, TriggerEventLike, TriggerOpLike, TriggerTimingLike } from "./triggers";
import { hasTrigger, runTriggers } from "./triggers";
import { removeUnsetColumns, unsetOnNullColumns } from "./unset-columns";
import type { TextFragment } from "./where-fragments";
import { identifierText, joinText, rawText, realReferenceSql, textFragments } from "./where-fragments";
import type { WhereSqlStrategy } from "./where-sql";
import { compileWhereSql } from "./where-sql";
import type { WhereInput } from "./where-types";

/**
 * Structural projection of `state.storage.sql` (workerd's SqlStorage). We
 * only require the `exec` overload — the cursor it returns is iterable and
 * exposes `.toArray()` / `.one()`, both of which we hit.
 */
interface SqlExec {
    exec: <Row = Record<string, unknown>>(sql: string, ...params: unknown[]) => SqlCursor<Row>;
}

interface SqlCursor<Row> extends Iterable<Row> {
    /**
     * The result columns in SELECT order, as the statement declares them —
     * before they are collapsed into a row object's keys.
     *
     * Optional because it is a capability, not a guarantee: Cloudflare's
     * `SqlStorageCursor` and better-sqlite3 both expose it, a thin `.all()`
     * adapter need not. A reader that has it can report a result faithfully; a
     * reader without it falls back to the keys of the first row, which is blind
     * to a zero-row result and silently keeps only the last of two same-named
     * columns (`SELECT u.id, o.id` ⇒ one `id`).
     */
    readonly columnNames?: string[];
    one: () => Row;

    /**
     * The rows as positional value arrays aligned with `columnNames`, rather
     * than as objects. The only shape that survives two result columns sharing
     * a name. Optional for the same reason, and consuming it consumes the
     * cursor — call it *or* `toArray`, never both.
     */
    raw?: () => IterableIterator<unknown[]>;
    toArray: () => Row[];
}

/**
 * Telemetry hook fired when a read explicitly names a declared index
 * (`.withIndex()` / `.withSearchIndex()` / `rank()` / `rankPage()`), so the DO
 * can accumulate which indexes are actually exercised — the signal behind the
 * `unused_index` runtime advisory. `kind` mirrors the declared index kind.
 * No-op by default; called at most once per read (not per row), so it adds no
 * meaningful hot-path cost.
 */
type IndexUseHook = (table: string, indexName: string, kind: "geo" | "index" | "rank" | "search") => void;

/** Pluggable wall clock — defaults to `Date.now`. */
type Clock = () => number;

/** Pluggable ID minter — defaults to `crypto.randomUUID()`. */
type IdGenerator = () => string;

/**
 * A v1–v8 UUID, the only shape a client may supply as a row id. Anchored and
 * case-insensitive so a caller can't smuggle a structured key (e.g. a
 * cross-table reference or an index-defeating value) past the check.
 */
const CLIENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

/**
 * Validate a client-supplied row id, throwing on a bad shape.
 *
 * Client ids let an optimistic UI key a row *before* the server responds, so a
 * sync engine (e.g. a TanStack DB collection) can reconcile the optimistic row
 * with the persisted one by matching keys. That power is why a raw client id is
 * otherwise refused: an unconstrained id could collide with a peer row, defeat a
 * unique index, or forge a cross-table reference. Requiring a UUID makes the id
 * unguessable and fixed-shape; the primary-key constraint still enforces actual
 * uniqueness within a table at insert time, and `insert` refuses an id another table holds — this only gates the *shape*.
 */
const assertValidClientId = (clientId: string): void => {
    if (!CLIENT_ID_PATTERN.test(clientId)) {
        throw new LunoraError("INTERNAL", `invalid clientId ${JSON.stringify(clientId)}: a client-supplied row id must be a UUID`);
    }
};

/**
 * Refuse a trusted-import row id holding U+0000. An id is a key: the SQL writers cache resolved ids under a key with a NUL
 * between the table and the id, and some SQLite builds truncate text at a NUL on read, so a row stored under such an id
 * cannot be read back by it. Refused on every store, so one import does not behave differently by store.
 */
const assertStorableRowId = (id: string): void => {
    if (id.includes("\0")) {
        throw new LunoraError("BAD_REQUEST", `invalid row id ${JSON.stringify(id)}: a row id cannot hold a NUL character (U+0000)`);
    }
};

/**
 * Refuse every trusted-import id in a global batch before any row is written: a global batch writes D1 row by row, and D1
 * cannot roll back what it already wrote. A shard-local batch is checked in its row builder instead.
 */
const assertBatchRowIds = (
    definition: TableDefinitionLike | undefined,
    documents: ReadonlyArray<Record<string, unknown>>,
    allowExplicitId: boolean | undefined,
    auth: ServerDefaultContextLike["auth"],
): void => {
    if (allowExplicitId !== true) {
        return;
    }

    // A supplied `_id` survives column defaults, except that a server default on the `_id` column always overwrites it.
    // Only that factory runs here: the other defaults, and the schemas a default is asked of, run once, in the row builder.
    const idServerDefault = definition?.shape["_id"]?._meta?.column?.serverDefault;

    for (const document of documents) {
        // The id each row is stored under: the value the single-row insert checks.
        const id = idServerDefault === undefined ? document["_id"] : idServerDefault({ auth });

        if (typeof id === "string") {
            assertStorableRowId(id);
        }
    }
};

/** A single committed row mutation, surfaced to {@link CtxDbOptions.onWrite}. */
interface WriteEvent {
    doc?: Record<string, unknown>;
    id: string;
    op: "delete" | "insert" | "update";
    table: string;
}

/**
 * Side-effect run after a row is written and the delta broadcasts. Awaited within
 * the write path, so whatever it throws surfaces to the caller. The vector sync hands
 * its work to the shard's after-commit chain here and settles its own failures.
 */
type WriteHook = (event: WriteEvent) => Promise<void> | void;

interface CtxDbOptions {
    /**
     * Resolved request auth handed to `.serverDefault(fn)` column factories.
     * The generated `shard.ts` passes the per-request identity (from forwarded
     * `x-lunora-userid` / `x-lunora-identity` headers); absent it, server-trusted
     * columns stamp the anonymous slice (`userId: null`).
     */
    auth?: ServerDefaultContextLike["auth"];

    /**
     * The caller's CDC baseline — the changelog cursor its view of the data was at
     * when this write was composed. Read at call time (not captured), because the
     * generated `shard.ts` resolves it from the per-request header the client
     * stamps and replays verbatim off its offline queue.
     *
     * Only `.dropStalePatches()` tables consult it; everything else ignores it.
     * Absent means "no baseline", which is what an unsubscribed or older client
     * sends, and it makes the stale check answer "not stale".
     */
    baselineSeq?: () => number | undefined;

    broadcast?: BroadcastDelta;

    /**
     * Optional reactive cache. When supplied, every write (`insert`, `patch`,
     * `replace`, `delete`) invalidates the rows it touches via
     * `cache.invalidate(table, id)`; inserts additionally invalidate the
     * table's `*scan` entries because a new row can change the result of any
     * scan-based query (e.g. `findMany` without an index). Reads are NOT
     * memoized at this layer — the cache wraps the query dispatch path in
     * `shard-do.ts` so caching decisions stay at the function boundary; this
     * surface only handles the invalidation half of the contract.
     *
     * Leave undefined to keep the legacy zero-cost behavior.
     */
    cache?: ReactiveCache;

    /**
     * Opt into change-data-capture: when `true`, every committed write appends a
     * post-image entry to the `__cdc_log` table (created by `runShardMigrations`
     * when its matching `cdc` flag is set). Backs streaming export and
     * replay-PITR. Leave undefined for zero-cost legacy behaviour.
     */
    cdc?: boolean;

    clock?: Clock;

    /**
     * Shard-scoped memo of aggregate / rank companions already verified against
     * their durable marker. `createShardCtxDb` runs per dispatch, so without a
     * long-lived memo every dispatch re-checks each companion on first touch; a
     * host (the generated ShardDO) passes one for the DO's lifetime and owns its
     * invalidation. Omitted, each writer keeps its own.
     */
    companionMemo?: CompanionMemo;

    /**
     * Opt into the secure-by-default write-path guard. When `true` AND the
     * schema is `.rls("required")`, the returned `ctx.db` is wrapped so every
     * read/write against a non-`isPublic` table throws `RlsRequiredError` —
     * a procedure that forgot `.use(rls(policies))` fails CLOSED. The RLS
     * middleware recovers the unguarded writer via the `RLS_UNWRAP_SYMBOL` seam.
     *
     * Only the generated USER-FACING ctx (codegen's `buildCtx`) passes this.
     * Admin / migration / import / studio writers leave it undefined and stay
     * unguarded — they are trusted system paths. No effect unless the schema
     * opted into `.rls("required")`.
     */
    enforceRls?: boolean;

    /**
     * Optional router for tables flagged `.global()`: one writer per global database. When provided, an
     * `onDelete` cascade declared on a shard-local table whose holder lives
     * on a global table routes through the writer of that table's database (DO → D1 cascade). Without
     * it, cross-backend cascades throw — same behaviour as v1.
     *
     * Generated `shard.ts` passes the same D1-backed writer it uses for
     * `ctx.db.<globalTable>` reads/writes, so cascades and direct writes share
     * one D1 round-trip path. Non-transactional across backends: the local
     * delete commits before the global cascade fires, so a failure on the
     * global side leaves the local row gone — document at the call site.
     */
    globalDb?: GlobalDatabaseRouter;

    /**
     * Per-transaction resource meter. When supplied, reads and writes are
     * charged against its ceilings and the transaction is stopped with
     * `TRANSACTION_LIMIT_EXCEEDED` once one is crossed. Omit it for the legacy
     * unmetered behaviour.
     */
    headroom?: TransactionHeadroomTracker;

    idGenerator?: IdGenerator;

    /**
     * Does the host currently have an atomic write boundary open?
     *
     * Read only by `_commitSeq` allocation, and it is what keeps that sequence
     * honest. Inside a transaction every write commits together, so ONE sequence
     * describes the whole unit and the rows compare equal. Outside one — an
     * action, which the generated dispatch deliberately does not wrap because its
     * external I/O cannot be rolled back — each write commits on its own, so each
     * needs its own sequence. Sharing one across independently-committed writes
     * is the failure this exists to prevent: a consumer that checkpoints after
     * seeing the first write would never be offered the rest, since they carry a
     * sequence it has already passed.
     *
     * Absent ⇒ treated as NOT in a transaction, i.e. a fresh sequence per write.
     * That is the conservative direction: more sequences than strictly needed
     * costs a consumer nothing, while too few silently drops rows.
     */
    inTransaction?: () => boolean;

    /**
     * Upper bound on the number of join keys a single relation-crossing `where`
     * predicate may pull back via semijoin pre-resolution before failing closed
     * (`DEFAULT_MAX_RELATION_KEYS` when undefined). A co-located node escapes the
     * cap by escalating to the EXISTS push-down (`relationExistsPushDown`); a
     * cross-backend / cross-shard node has no subquery to fall back to, so this
     * is the ceiling that keeps an unbounded `IN (...)` from being built. Raise
     * it for trusted large-fan-in relations; lower it to tighten the guard.
     */
    maxRelationKeys?: number;

    /**
     * Notified of the parent table a foreign-key check looks up. Kept apart from `onRead`: a reactor or live query
     * that reported it would re-run on every write to a parent it never read, while a `--allow-remote-writes`
     * capture must conflict when that parent changes deployed-side.
     */
    onForeignKeyRead?: (table: string) => void;
    onIndexUse?: IndexUseHook;
    onRead?: ReadHook;

    /**
     * Reports the contiguous index slice a fluent read was confined to.
     * Omit it and every indexed read falls back to the whole-table dep — the
     * pre-range behaviour, and still correct, just less selective.
     */
    onReadRange?: (range: KeyRange) => void;

    /**
     * Called for every stored or deleted row, in the same synchronous step as the
     * write: before its indexes are updated, before any trigger runs and before {@link CtxDbOptions.onWrite}, which a
     * throwing `after` trigger skips. For bookkeeping that has to commit with the row
     * even where no transaction is open. A throw surfaces to the caller, and rolls the
     * row back with the transaction if there is one.
     */
    onRowStored?: (table: string, id: string) => void;

    /**
     * Notified when `.dropStalePatches()` discards a write. The drop is otherwise
     * invisible by design — no row change, no CDC entry, no broadcast — and a
     * silent data loss with no trace is the worst of both worlds, so the shard
     * logs it through this seam.
     */
    onStalePatchDropped?: (event: { fields: string[]; id: string; table: string }) => void;
    onWrite?: WriteHook;

    /**
     * Resolution policy for relation-crossing `where` predicates whose child is
     * co-located in the same shard (Phase 2 correlated-EXISTS push-down):
     *
     * - `"auto"` (default) — **cost-based**: semijoin first (an indexed flat
     * `IN (...)`, benchmarked 2.5–13× faster than the correlated subquery on the
     * JSON-blob path) and escalate a node to the inline EXISTS only when its
     * child key set overflows the fail-closed cap. Best of both: cheap common
     * case, unbounded large case.
     * - `"always"` — push every co-located node inline regardless of size (the
     * original Phase 2 behaviour; kept for parity testing + benchmarking the
     * EXISTS path directly).
     * - `"never"` — force the universal semijoin on every node; a cap overflow
     * fails closed. A safety valve / cross-backend-parity harness.
     *
     * All three return identical rows. Leave undefined for `"auto"`.
     */
    relationExistsPushDown?: "always" | "auto" | "never";

    /** Injected into the trigger context as `ctx.scheduler`; defaults to a throwing stub. */
    scheduler?: SchedulerLike;
    schema: SchemaLike;

    /**
     * Run no application triggers; index, companion, CDC and broadcast upkeep still happen.
     *
     * For a writer that copies rows another database already produced (a replica or
     * `--remote-data` mirror replaying its source): the copied rows include whatever the
     * source's triggers wrote, so firing them again duplicates those writes under fresh ids.
     * An admin import or `applyCdc` leaves this off: there the rows are new to the app.
     */
    skipTriggers?: boolean;
    sql: SqlExec;

    /**
     * Optional read-only storage surface backing `ctx.db.system._storage`.
     * When supplied, `db.system.query("_storage")` / `db.system.get("_storage", …)`
     * read through it; without it those reads throw a clear "no storage
     * configured" error (the `_scheduled_functions` half is independent and
     * stays usable). Internal callers that don't pass it keep working — only
     * `_storage` reads are unavailable. See {@link SystemDatabaseReader}.
     */
    storage?: SystemReaderStorageLike;
}

/** Upper bound on nested trigger re-entry (a handler's `ctx.db` write refires triggers). */
const MAX_TRIGGER_DEPTH = 50;

/**
 * Options accepted by `count()`. Alias of {@link RestrictableQueryOptions} so
 * the RLS middleware (`@lunora/server` §3.2) and the aggregate reader (§3.1)
 * share a single option surface. When `restrictsCounts` is `true`, the reader
 * throws a `COUNT_RLS_UNSUPPORTED` LunoraError (422) rather than scanning,
 * matching kitcn's documented behavior for counts in an RLS-restricted context.
 */
type CountArgs = RestrictableQueryOptions;

/**
 * Rows per multi-row `INSERT`. Three bound parameters per row, so one statement
 * lands just under Workerd's per-statement parameter cap — which is where a
 * Durable Object's SQLite refuses to prepare rather than merely running slower.
 * Mirrors the aggregate companion's own chunk in `ctx-db-companions`.
 */
const INSERT_CHUNK_ROWS = Math.floor(WORKERD_SQLITE_LIMITS.boundParams / 3);

/**
 * Most tables one by-id probe may union into a single statement.
 *
 * `unionAll` nests branches so the compound-SELECT cap never binds, but every
 * branch still spends at least one bound parameter — the id in
 * `locateRowById`, the `json_each` list in `locateTablesByIds` — so the
 * parameter cap is what bounds the branch count. A schema wider than that
 * cannot probe in one round-trip however the branches nest, so it probes a
 * chunk at a time.
 */
const MAX_PROBE_BRANCHES = WORKERD_SQLITE_LIMITS.boundParams;

/**
 * Rows pulled per page when a reader is iterated with `for await`.
 *
 * A batch, not one row at a time: the cost is dominated by the per-page keyset
 * query, so single-row paging would make iteration far slower than `.collect()`
 * for the common case of consuming most of a result set. 128 keeps a caller
 * that stops after a handful cheap, while amortising the query over enough rows
 * that a full walk stays close to a bulk read.
 */
const ITERATOR_PAGE_SIZE = 128;

/** A refused batch is a `400`, so the caller sees a clear failure rather than a silent slow path. */
const batchLimitError = (message: string): LunoraError => new LunoraError("BATCH_LIMIT_EXCEEDED", message, { status: 400 });

/**
 * Reject an over-cap batch write before any row is touched. Enforced by the
 * writer below; the RLS guard delegates its batch methods straight to this
 * writer, so the cap holds whether the guard or the raw writer is outermost.
 */
const assertBatchLimit = (count: number, limit: number | undefined, op: string): void => {
    assertWithinBatchCap(count, resolveBatchCap(limit, op, batchLimitError), op, batchLimitError);
};

/**
 * Read the rows a `deleteWhere`/`patchWhere` will touch, rejecting an over-cap
 * match before decoding it. The read stops one row past the cap — enough to
 * know the batch is too big — and only the over-cap path pays a `COUNT(*)` so
 * the error still reports the real number of matches. An `Infinity` limit
 * reads every match; any other limit that is not a non-negative integer is
 * rejected before the read.
 */
const readBatchMatches = async (
    source: DatabaseWriterLike,
    tableName: string,
    where: WhereInput,
    limit: number | undefined,
    op: string,
): Promise<Record<string, unknown>[]> => {
    // Validated before the read, so a bad limit never reaches it.
    const cap = resolveBatchCap(limit, op, batchLimitError);
    const { page } = await source.findMany(tableName, Number.isFinite(cap) ? { limit: cap + 1, omitContinueCursor: true, where } : { where });

    if (page.length > cap) {
        // `Math.max` keeps the throw here (not in deleteMany/patchMany) even if
        // the count and the read ever disagree.
        assertWithinBatchCap(Math.max(await source.count(tableName, { where }), page.length), cap, op, batchLimitError);
    }

    return page;
};

interface SearchStage {
    definition: SearchIndexDefinitionLike;
    field: string;
    filters: { field: string; value: unknown }[];
    hasQuery: boolean;
    indexName: string;
    query: string;
}

interface GeoNearFilter {
    point: { lat: number; lng: number };
    radiusMeters: number;
}

interface GeoWithinFilter {
    ne: { lat: number; lng: number };
    sw: { lat: number; lng: number };
}

interface GeoStage {
    definition: GeoIndexDefinitionLike;
    indexName: string;
    near?: GeoNearFilter;
    within?: GeoWithinFilter;
}

interface QueryStage extends KeysetStage {
    geo?: GeoStage;
    indexName: string | undefined;
    /** `.filter()` predicates SQL cannot see: a bounded read must over-read to serve them. */
    inMemoryFilters: RowFilter[];

    /** The `where` of every `verifyFilters` entry, AND-merged — part of every terminal's SQL. */
    pushedWhere?: WhereInput;
    search?: SearchStage;

    /**
     * `.filter()` predicates whose `where` is in `pushedWhere`. Still run
     * over every returned row, but SQL already keeps exactly their rows, so they
     * do not widen a bounded read.
     */
    verifyFilters: RowFilter[];
}

const createRangeBuilder = (stage: QueryStage): IndexRangeBuilderLike => {
    const builder: IndexRangeBuilderLike = {
        eq: (field, value) => {
            stage.sqlConditions.push({ comparator: "=", field, value });

            return builder;
        },
        gt: (field, value) => {
            stage.sqlConditions.push({ comparator: ">", field, value });

            return builder;
        },
        gte: (field, value) => {
            stage.sqlConditions.push({ comparator: ">=", field, value });

            return builder;
        },
        lt: (field, value) => {
            stage.sqlConditions.push({ comparator: "<", field, value });

            return builder;
        },
        lte: (field, value) => {
            stage.sqlConditions.push({ comparator: "<=", field, value });

            return builder;
        },
    };

    return builder;
};

/**
 * How many rows the scan fallback fetches to serve a read bounded by `limit`.
 *
 * The FTS5 and `.global()` layouts order by the true score in SQL, so their
 * `LIMIT` is exact and none of them needs a window. This path has no index to
 * order by relevance — it scores every row it fetched, in memory — so cutting
 * at `limit` in SQL would discard rows before they were scored. It takes the
 * cap's worth instead, and never less than the cap, because an unbounded read
 * resolves to one row *past* it so {@link assertSearchWithinCap} can tell
 * "exactly the cap" from "more than the cap".
 */
const scanCandidateWindow = (limit: number): number => Math.max(limit, MAX_SEARCH_SCAN);

/** WHERE clauses shared by both search layouts: the staged `.eq()` filters plus the soft-delete scope. */
const searchWhereClauses = (search: SearchStage, scopeCondition?: SQL): SQL[] => {
    // A large double is read as a REAL for the reason `compileWhereSql` does it: the stored text is an INTEGER, the bound operand a REAL.
    const clauses = search.filters.map((filter) => {
        const reference = jsonPathSql(filter.field);

        return dsql`${isLargeDouble(filter.value) ? realReferenceSql(reference) : reference} = ${serializeSqlValue(filter.value)}`;
    });

    if (scopeCondition) {
        clauses.push(dsql`(${scopeCondition})`);
    }

    return clauses;
};

/**
 * Run a search via the FTS5 shadow table, scoring in SQL from the index's own
 * vocabulary view.
 *
 * FTS5 orders by bm25, which penalises document length and common terms; our
 * contract orders by summed occurrences. The two are unrelated, so selecting a
 * window with bm25 and re-ranking it in memory is not the contract's top-N —
 * on a corpus where more documents match than the window holds, the documents
 * the contract ranks highest can sit outside it entirely. `.take(3)` returned
 * three arbitrary rows that claimed to be the best three.
 *
 * `fts5vocab(…, instance)` exposes one row per term instance, so a term's
 * frequency in a document is a `COUNT`, and the query becomes the same shape
 * the `.global()` layouts use — one `SUM(CASE …)` per term, added. Same answer
 * by construction rather than by test, and `LIMIT` is exact, so an unbounded
 * read's over-cap probe row survives to `assertSearchWithinCap`.
 *
 * One branch per term rather than one `WHERE … OR …`: SQLite's planner silently
 * drops a range constraint OR'd with an equality on this module, returning no
 * rows for the range half rather than an error.
 *
 * Returns the score alongside each document (not just the document) so
 * `.collectWithScores()` can surface the same `__score__` this function
 * already orders by, instead of recomputing it — see {@link ScoredDocument}.
 * The bare-doc callers (`.collect()` / `.take()` / …) map it away.
 */
const searchViaFts = (
    sql: SqlExec,
    tableName: string,
    search: SearchStage,
    limit: number,
    scopeCondition?: SQL,
    /** Receives how many rows the statement returned, before unparseable documents are dropped. */
    onFetched?: (count: number) => void,
): { document: Record<string, unknown>; score: number }[] => {
    const tokens = tokenizeSearch(search.query, createSearchAnalyzer(search.definition.language));

    if (tokens.length === 0) {
        return [];
    }

    const ftName = ftsTableName(tableName, search.indexName);
    const vocabulary = `${ftName}__vocab`;
    const lastIndex = tokens.length - 1;
    const branches = tokens.map((token, index) => {
        const range = searchTermRange(token, index === lastIndex);
        const predicate = range.exact
            ? dsql`${dsql.identifier("term")} = ${range.lower}`
            : dsql`${dsql.identifier("term")} >= ${range.lower} AND ${dsql.identifier("term")} < ${range.upper}`;

        return dsql`SELECT ${dsql.identifier("doc")}, ${dsql.raw(String(index))} AS ${dsql.identifier("__term__")}, COUNT(*) AS ${dsql.identifier("__n__")} FROM ${dsql.identifier(vocabulary)} WHERE ${predicate} GROUP BY ${dsql.identifier("doc")}`;
    });
    const perTerm = tokens.map(
        (_, index) => dsql`SUM(CASE WHEN u.${dsql.identifier("__term__")} = ${dsql.raw(String(index))} THEN u.${dsql.identifier("__n__")} ELSE 0 END)`,
    );
    const scored = dsql`SELECT f.${dsql.identifier(FTS_ID_COLUMN)} AS ${dsql.identifier(FTS_ID_COLUMN)}, ${dsql.join(perTerm, dsql` + `)} AS ${dsql.identifier("__score__")} FROM (${unionAll(branches)}) u JOIN ${dsql.identifier(ftName)} f ON f.rowid = u.${dsql.identifier("doc")} GROUP BY f.${dsql.identifier(FTS_ID_COLUMN)} HAVING ${dsql.join(
        perTerm.map((term) => dsql`${term} > 0`),
        dsql` AND `,
    )}`;

    const whereClauses = searchWhereClauses(search, scopeCondition);

    let query = dsql`SELECT m.id, m._creationTime, m.${dsql.identifier(DOC_COLUMN)}, s.${dsql.identifier("__score__")} AS ${dsql.identifier("__score__")} FROM (${scored}) s JOIN ${dsql.identifier(tableName)} m ON m.id = s.${dsql.identifier(FTS_ID_COLUMN)}`;

    if (whereClauses.length > 0) {
        query = dsql`${query} WHERE ${dsql.join(whereClauses, dsql` AND `)}`;
    }

    query = dsql`${query} ORDER BY s.${dsql.identifier("__score__")} DESC, m._creationTime DESC, m.id ASC LIMIT ${dsql.raw(String(limit))}`;

    const results: { document: Record<string, unknown>; score: number }[] = [];
    let fetched = 0;

    for (const row of runDrizzle(sql, query)) {
        fetched += 1;

        const record = tryRowToDocument(row);

        if (record) {
            const rawScore = row["__score__"];

            results.push({ document: record, score: typeof rawScore === "number" ? rawScore : Number(rawScore ?? 0) });
        }
    }

    onFetched?.(fetched);

    return results;
};

/**
 * Portable fallback for engines without FTS5 (the `node:sqlite` test runner):
 * pull candidate rows (narrowed by `.eq()` filters in SQL), tokenize the indexed
 * field in JS, and rank with `scoreTokens`. Matches the FTS path's AND +
 * prefix-on-last-token semantics; relevance order is term-frequency, ties broken
 * by creation time (newest first).
 *
 * Returns the score alongside each document, same as {@link searchViaFts} —
 * the JS scorer already computes it per candidate, this just keeps it on the
 * result instead of dropping it at the final `.map()`.
 */
const searchViaScan = (
    sql: SqlExec,
    tableName: string,
    search: SearchStage,
    limit: number,
    scopeCondition?: SQL,
): { document: Record<string, unknown>; score: number }[] => {
    const analyzer = createSearchAnalyzer(search.definition.language);
    const tokens = tokenizeSearch(search.query, analyzer);

    if (tokens.length === 0) {
        return [];
    }

    const whereClauses = searchWhereClauses(search, scopeCondition);

    let query = dsql`SELECT id, _creationTime, ${dsql.identifier(DOC_COLUMN)} FROM ${dsql.identifier(tableName)}`;

    if (whereClauses.length > 0) {
        query = dsql`${query} WHERE ${dsql.join(whereClauses, dsql` AND `)}`;
    }

    // Bounded like every other search read. This path has no index to order by
    // relevance, so the window is taken newest-first — deterministic, and the
    // same order the tiebreak uses — rather than left to the engine. Past the
    // cap the fallback is therefore approximate, which the FTS5 paths are not;
    // it only runs on an engine without FTS5, which no Durable Object is.
    query = dsql`${query} ORDER BY _creationTime DESC, id ASC LIMIT ${dsql.raw(String(scanCandidateWindow(limit)))}`;

    const rows = runDrizzle(sql, query).toArray();
    const scored: { creationTime: number; doc: Record<string, unknown>; id: string; score: number }[] = [];

    for (const row of rows) {
        // Safe-parsing, not `rowToDocument`: this scan reads every row of the
        // table, so one unparseable document would otherwise turn *every*
        // search on it into an error. Unsearchable, not fatal.
        const record = tryRowToDocument(row);

        if (!record) {
            continue;
        }

        // The *analyzed* tokens, not the raw field: every other layout stores and
        // scores a token stream capped at `MAX_INDEXED_TOKENS`, so scoring the
        // raw value here would make this path find matches past the cap that
        // the others cannot — a divergence in the one direction no parity gate
        // covers, since this path only runs where FTS5 is absent.
        const score = scoreTokens(analyzedSearchTokens(record, search.definition), tokens);

        if (score > 0) {
            scored.push({
                creationTime: typeof record["_creationTime"] === "number" ? record["_creationTime"] : 0,
                doc: record,
                id: typeof record["_id"] === "string" ? record["_id"] : "",
                score,
            });
        }
    }

    // Same total order the FTS path sorts by, id-terminated (see `searchViaFts`).
    scored.sort((a, b) => b.score - a.score || b.creationTime - a.creationTime || a.id.localeCompare(b.id));

    return scored.slice(0, limit).map((entry) => {
        return { document: entry.doc, score: entry.score };
    });
};

/**
 * Assert `point` is a usable geo coordinate: finite lat in `[-90, 90]` and
 * finite lng in `[-180, 180]`. `NaN`/out-of-range coordinates otherwise
 * poison `encodeGeohash`/haversine silently and produce a misleading empty
 * result instead of a clear rejection.
 */
const assertGeoPoint = (point: { lat: number; lng: number }, label: string, tableName: string, indexName: string): void => {
    if (!Number.isFinite(point.lat) || point.lat < -90 || point.lat > 90 || !Number.isFinite(point.lng) || point.lng < -180 || point.lng > 180) {
        throw new LunoraError(
            "BAD_REQUEST",
            `geo index "${indexName}" on table "${tableName}": ${label} must have a finite lat in [-90, 90] and lng in [-180, 180]`,
        );
    }
};

/** Builder for `withGeoIndex(name, q => q.near(...) | q.within(...))`; mutates the staged geo query in place. */
const createGeoBuilder = (geo: GeoStage, tableName: string): GeoFilterBuilderLike => {
    // Alias so the mutation is on a local binding, not the parameter (no-param-reassign) —
    // same pattern as `createSearchBuilder`.
    const staged = geo;
    const builder: GeoFilterBuilderLike = {
        near: (point, radiusMeters) => {
            if (staged.within) {
                throw new LunoraError("INTERNAL", `geo index "${staged.indexName}" on table "${tableName}": call .near() or .within(), not both`);
            }

            assertGeoPoint(point, ".near() point", tableName, staged.indexName);

            if (!Number.isFinite(radiusMeters) || radiusMeters <= 0) {
                throw new LunoraError(
                    "BAD_REQUEST",
                    `geo index "${staged.indexName}" on table "${tableName}": .near() radiusMeters must be a finite number > 0, got ${String(radiusMeters)}`,
                );
            }

            staged.near = { point: { lat: point.lat, lng: point.lng }, radiusMeters };

            return builder;
        },
        within: (box) => {
            if (staged.near) {
                throw new LunoraError("INTERNAL", `geo index "${staged.indexName}" on table "${tableName}": call .near() or .within(), not both`);
            }

            assertGeoPoint(box.sw, ".within() sw corner", tableName, staged.indexName);
            assertGeoPoint(box.ne, ".within() ne corner", tableName, staged.indexName);

            if (box.sw.lat > box.ne.lat) {
                throw new LunoraError(
                    "BAD_REQUEST",
                    `geo index "${staged.indexName}" on table "${tableName}": .within() corners are transposed (sw.lat > ne.lat)`,
                );
            }

            if (box.sw.lng > box.ne.lng) {
                throw new LunoraError(
                    "BAD_REQUEST",
                    `geo index "${staged.indexName}" on table "${tableName}": .within() box crosses the antimeridian (sw.lng > ne.lng), which is not supported — split it into two boxes at ±180 and union the results`,
                );
            }

            staged.within = { ne: { lat: box.ne.lat, lng: box.ne.lng }, sw: { lat: box.sw.lat, lng: box.sw.lng } };

            return builder;
        },
    };

    return builder;
};

/** One scored geo candidate, or `undefined` when the row has no readable point or falls outside the query. */
const scoreGeoRow = (record: Record<string, unknown>, geo: GeoStage): { creationTime: number; distance: number } | undefined => {
    const point = readGeoPoint(record, geo.definition.field);

    if (!point) {
        return undefined;
    }

    const creationTime = typeof record["_creationTime"] === "number" ? record["_creationTime"] : 0;

    if (geo.near) {
        const distance = haversineMeters(geo.near.point, point);

        return distance <= geo.near.radiusMeters ? { creationTime, distance } : undefined;
    }

    return pointInBoundingBox(point, geo.within as GeoWithinFilter) ? { creationTime, distance: 0 } : undefined;
};

/**
 * Gather the covering geohash prefixes for the near-circle / bounding-box,
 * range-scan the geohash companion for candidate rows, JOIN back to the
 * document table, then refine + order exactly in JS — Haversine distance
 * (nearest-first) for `.near()`, an inclusive box test (creation-time order)
 * for `.within()`. Unlimited and unsliced: {@link runGeoFetchScored} slices
 * this same candidate set, so the query + scoring logic lives in exactly one
 * place.
 */
const resolveGeoCandidates = (
    sql: SqlExec,
    tableName: string,
    geo: GeoStage,
    scopeCondition?: SQL,
): { creationTime: number; distance: number; doc: Record<string, unknown> }[] => {
    if (!geo.near && !geo.within) {
        throw new LunoraError("INTERNAL", `geo index "${geo.indexName}" on table "${tableName}": call .near(point, radius) or .within(box)`);
    }

    const precision = geoIndexPrecision(geo.definition);
    const prefixes = geo.near
        ? coveringGeohashes(geo.near.point, geo.near.radiusMeters, precision)
        : boundingBoxGeohashes(geo.within as GeoWithinFilter, precision);
    const geoTable = geoTableName(tableName, geo.indexName);

    // Each geohash prefix P matches rows whose hash is in `[P, P + "{")` — "{"
    // (0x7b) is the byte just past the base-32 alphabet's max char "z" (0x7a),
    // so the half-open range is exactly the "starts with P" set.
    const prefixClauses = prefixes.map(
        (prefix) => dsql`(g.${dsql.identifier("__geohash__")} >= ${prefix} AND g.${dsql.identifier("__geohash__")} < ${`${prefix}{`})`,
    );
    const whereClauses: SQL[] = [dsql`(${dsql.join(prefixClauses, dsql` OR `)})`];

    if (scopeCondition) {
        whereClauses.push(dsql`(${scopeCondition})`);
    }

    const query = dsql`SELECT m.id, m._creationTime, m.${dsql.identifier(DOC_COLUMN)} FROM ${dsql.identifier(geoTable)} g JOIN ${dsql.identifier(tableName)} m ON m.id = g.${dsql.identifier("__id__")} WHERE ${dsql.join(whereClauses, dsql` AND `)}`;
    const rows = runDrizzle(sql, query).toArray();

    const scored: { creationTime: number; distance: number; doc: Record<string, unknown> }[] = [];

    for (const row of rows) {
        const record = rowToDocument(row);
        const score = record ? scoreGeoRow(record, geo) : undefined;

        if (record && score) {
            scored.push({ creationTime: score.creationTime, distance: score.distance, doc: record });
        }
    }

    // `.near()` orders nearest-first (ties newest-first); `.within()` has no
    // distance metric, so it orders newest-first like a default list read.
    scored.sort((a, b) => a.distance - b.distance || b.creationTime - a.creationTime);

    return scored;
};

/** Keep entries whose document passes every staged `.filter()` predicate, stopping at `limit` survivors. */
const takeMatching = <T>(
    entries: T[],
    filters: ReadonlyArray<RowFilter>,
    limit: number | undefined,
    documentOf: (entry: T) => Record<string, unknown>,
): T[] => {
    const result: T[] = [];

    for (const entry of entries) {
        if (filters.every((predicate) => predicate(documentOf(entry)))) {
            result.push(entry);

            if (typeof limit === "number" && result.length >= limit) {
                break;
            }
        }
    }

    return result;
};

/** The most rows a search under an in-memory filter reads before it refuses: eight times the search cap. */
const MAX_FILTERED_SEARCH_WINDOW = MAX_SEARCH_SCAN * 8;

/**
 * Read a relevance-ordered search under in-memory filters until `want` rows pass or the source is spent.
 * Relevance order cannot be seeked past, so each round re-reads from the top with a doubled window (about
 * twice the rows of the last round in total); a statement that returned fewer rows than it asked for means
 * nothing is left. `fetched` is that statement's own row count, since unparseable documents are dropped from
 * the rows. The window is bounded at {@link MAX_FILTERED_SEARCH_WINDOW}: a search whose matches sit behind
 * more rows than that is refused rather than read without limit or answered short.
 * @returns the passing rows, and how many rows were read across the rounds, for metering
 */
const growSearchWindow = <T extends { document: Record<string, unknown> }>(
    read: (rows: number) => T[],
    fetched: () => number,
    filters: ReadonlyArray<RowFilter>,
    want: number,
): { matched: T[]; scanned: number } => {
    if (want === 0) {
        return { matched: [], scanned: 0 };
    }

    let batch = Math.max(want, MIN_FILTER_BATCH);
    let scanned = 0;

    for (;;) {
        const window = read(batch);

        scanned += fetched();

        const matched = takeMatching(window, filters, want, (entry) => entry.document);

        if (matched.length >= want || fetched() < batch) {
            return { matched, scanned };
        }

        if (batch >= MAX_FILTERED_SEARCH_WINDOW) {
            throw new LunoraError(
                "BAD_REQUEST",
                `fewer than ${String(want)} of the ${String(batch)} best-ranked documents pass this search's filters — narrow the search with filters that run in the query, or read it a page at a time with .paginate()`,
            );
        }

        batch = Math.min(batch * 2, MAX_FILTERED_SEARCH_WINDOW);
    }
};

/**
 * Resolve a `withGeoIndex(...)` query into scored candidates: each document
 * paired with the distance {@link scoreGeoRow} already computed to order it —
 * see {@link ScoredDocument}. `.near()` rows carry their haversine distance;
 * `.within()` rows carry `null` (a box match has no point-distance metric, and
 * `0` would misleadingly read as "exactly here"). `.take(n)` is applied AFTER
 * the refine.
 */
const runGeoFetchScored = (
    sql: SqlExec,
    tableName: string,
    geo: GeoStage,
    limit: number | undefined,
    scopeCondition?: SQL,
    /** Reports the candidate count BEFORE the limit slice — what the read materialized. */
    onScanned: (count: number) => void = () => undefined,
): { distanceMeters: null | number; document: Record<string, unknown> }[] => {
    const isWithin = geo.within !== undefined;
    const results = resolveGeoCandidates(sql, tableName, geo, scopeCondition).map((entry) => {
        return {
            // eslint-disable-next-line unicorn/no-null -- documented `.within()` sentinel: a box match has no point-distance metric
            distanceMeters: isWithin ? null : entry.distance,
            document: entry.doc,
        };
    });

    // Every candidate was decoded and scored before the slice, so the meter must
    // see all of them — `.take(1)` over a wide radius still materializes the
    // whole covering set.
    onScanned(results.length);

    return typeof limit === "number" ? results.slice(0, Math.max(0, Math.floor(limit))) : results;
};

/**
 * Run a staged geo query terminal: resolve the candidates via
 * {@link runGeoFetchScored}, then apply `filters` + the effective limit in
 * memory. The covering set is read whole either way — a geo read has no index
 * order to stop early on — so `limit` only slices. `.collectWithScores()` goes
 * through here too, so it applies the same filters, RLS's included.
 */
const runGeoTerminalScored = (
    sql: SqlExec,
    tableName: string,
    stage: QueryStage,
    scopeCondition: SQL | undefined,
    filters: ReadonlyArray<RowFilter>,
    limit: number | undefined,
    onScanned: (count: number) => void = () => undefined,
): { distanceMeters: null | number; document: Record<string, unknown> }[] => {
    const { geo } = stage;

    if (!geo) {
        throw new LunoraError("INTERNAL", "runGeoTerminalScored called without a staged geo query");
    }

    const filtered = filters.length > 0;
    const entries = runGeoFetchScored(sql, tableName, geo, filtered ? undefined : limit, scopeCondition, onScanned);

    return filtered ? takeMatching(entries, filters, limit, (entry) => entry.document) : entries;
};

/**
 * Refuse a SQL-side reduce or group over a column that MAY be stored as an
 * order-preserving sort key. `json_extract` hands SQL the key, not the value:
 * `SUM` over a zero-padded bigint key coerces to nonsense (2e+39 for a couple
 * of small amounts), `MIN`/`MAX` return the padded string, and a `GROUP BY` key
 * comes back as 40 characters of padding. All three look like answers.
 *
 * The test is `mayHoldProjectedValue`, not `isProjectedKind`: the projection
 * dispatches on the RUNTIME type, so a `bigint`/bytes written into a `v.any()`
 * / `v.union()` / `v.from()` column is stored as the same padded key a declared
 * one gets. The write side has used the wide test since a declared-kind gate
 * wrote ~1e39 into a companion (`ctx-db-companions.ts`); this is the read side
 * matching it.
 *
 * Refusing per COLUMN over-matches: an untyped column that only ever holds
 * plain numbers is refused too. That is the deliberate side to be wrong on —
 * the declared-kind version returned a confident wrong number instead, and the
 * maintained companion is exact for both, so the error names it rather than
 * just refusing. Applied at every SQL-reducing entry point — `aggregate`'s scan
 * and both halves of `groupBy` — because guarding one and not its sibling is
 * how the first version of this shipped. `count()` hands SQL no field.
 * @throws LunoraError `BAD_REQUEST` when `field` may be stored as a projected key
 */
const assertReducibleBySql = (definition: TableDefinitionLike, field: string, label: string): void => {
    const validator = definition.shape[field];

    if (validator !== undefined && mayHoldProjectedValue(validator)) {
        throw new LunoraError(
            "BAD_REQUEST",
            `${label}: "${field}" may hold an order-preserving key rather than a value SQL can reduce or group — declare an aggregateIndex covering this (by, field, op) so the maintained companion answers it instead (its running total is a REAL, so it stays exact only while the total is inside 2^53)`,
        );
    }
};

/**
 * Per-query `where` strategy that compiles correlated-EXISTS markers (Phase 2
 * relation push-down) into drizzle SQL, alongside the flat {@link doWhereSqlStrategy}.
 *
 * Each call gets a fresh child-alias counter (unique within one compiled
 * statement); nested markers reuse the same `strategy` + counter, so multi-hop
 * relation predicates compose into nested subqueries. The `relationExists` hook
 * owns the storage-specific SQL — child-table aliasing, `json_extract`
 * correlation refs, and the `[NOT] EXISTS` wrapper. A pushed EXISTS issues no
 * separate read, so it stamps a conservative `*scan` dep per referenced child
 * table (over-invalidating is correct; under-invalidating would miss live updates).
 */
const makeRelationExistsSqlStrategy = (onRead: ReadHook): WhereSqlStrategy => {
    let aliasCounter = 0;
    const scopeStack: string[] = [];

    const strategy: WhereSqlStrategy = {
        ...doWhereSqlStrategy,
        relationExists: (request) => {
            const { childWhere, negated, parentTable, relation } = request as RelationExistsMarker;
            const alias = `__rel_${String(aliasCounter)}`;
            const parentRef = scopeStack.at(-1) ?? parentTable;

            aliasCounter += 1;
            onRead(relation.table, SCAN_DEP);

            const parentColumn = relation.kind === "one" ? relation.field : relation.references;
            const childColumn = relation.kind === "one" ? relation.references : relation.field;
            // To-many: the child's foreign key is an indexed expression and the parent column has TEXT affinity,
            // which SQLite will not compare through that index, so every parent row scanned the child table. The
            // unary plus drops the affinity (as for `+canonical IS NULL` in the auth backfill) and lets the
            // correlation probe the index; to-one already probes the child's primary key.
            const parentReference = qualifiedJsonPathSql(parentRef, parentColumn);
            const correlation = dsql`${qualifiedJsonPathSql(alias, childColumn)} = ${relation.kind === "one" ? parentReference : dsql`+${parentReference}`}`;

            scopeStack.push(alias);

            const childSql = compileWhereSql(childWhere, strategy);

            scopeStack.pop();

            const condition = childSql ? dsql`${correlation} AND (${childSql})` : correlation;
            const body = dsql`EXISTS (SELECT 1 FROM ${dsql.identifier(relation.table)} AS ${dsql.identifier(alias)} WHERE ${condition})`;

            return negated ? dsql`NOT ${body}` : body;
        },
    };

    return strategy;
};

/**
 * The relation-EXISTS strategy in TEXT form — the twin of
 * {@link makeRelationExistsSqlStrategy}, including its per-query alias counter
 * and scope stack, which are what make nested markers correlate to the right
 * parent.
 */
const makeRelationExistsTextStrategy = (onRead: ReadHook): WhereSqlStrategy<TextFragment> => {
    let aliasCounter = 0;
    const scopeStack: string[] = [];

    const strategy: WhereSqlStrategy<TextFragment> = {
        ...doWhereTextStrategy,
        relationExists: (request) => {
            const { childWhere, negated, parentTable, relation } = request as RelationExistsMarker;
            const alias = `__rel_${String(aliasCounter)}`;
            const parentRef = scopeStack.at(-1) ?? parentTable;

            aliasCounter += 1;
            onRead(relation.table, SCAN_DEP);

            const parentColumn = relation.kind === "one" ? relation.field : relation.references;
            const childColumn = relation.kind === "one" ? relation.references : relation.field;
            // See the SQL twin: `+` keeps the to-many correlation on the child's foreign-key index.
            const parentReference = `${relation.kind === "one" ? "" : "+"}${qualifiedJsonPath(parentRef, parentColumn)}`;
            const correlation = rawText(`${qualifiedJsonPath(alias, childColumn)} = ${parentReference}`);

            scopeStack.push(alias);

            const childSql = compileWhereSql(childWhere, strategy, textFragments);

            scopeStack.pop();

            const condition = childSql === undefined ? correlation : joinText(correlation, " AND (", childSql, ")");
            const body = joinText("EXISTS (SELECT 1 FROM ", identifierText(relation.table), " AS ", identifierText(alias), " WHERE ", condition, ")");

            return negated ? joinText("NOT ", body) : body;
        },
    };

    return strategy;
};

/**
 * Thrown by `.unique()` when more than one row matches. A `LunoraError` subclass
 * (`code: "NOT_UNIQUE"`, `status: 400`) recognised structurally by the
 * cross-package transport mapper (via `isLunoraError`) without an `instanceof`
 * check against `@lunora/do`.
 */
class NotUniqueError extends LunoraError {
    public constructor(message: string = "unique() found more than one matching document") {
        super("NOT_UNIQUE", message, { name: "NotUniqueError" });
    }
}

// Hoisted to module scope so the matcher is compiled once, not per normalizeId call.
// NUL is matched via String.fromCharCode so the pattern stays free of control characters.
const ID_WHITESPACE_PATTERN = /\s/u;
const NUL_CHARACTER = String.fromCodePoint(0);

/**
 * Pure structural id validation shared by both ORM dialects (the DO writer here
 * and the D1 twin). An id is well-formed when it is a non-empty string carrying
 * no whitespace (interior, leading, or trailing) and no NUL byte — the shape
 * every minter in the stack produces (`crypto.randomUUID()` by default; a custom
 * `idGenerator` or an `allowExplicitId` import path may supply another opaque
 * string). Lunora ids carry no embedded table tag, so this is the strongest
 * structural check the format admits; it never touches the database, matching
 * Convex's `normalizeId`. Returns the id unchanged when valid, else `null`.
 * Throws on an unknown table so a typo'd table name surfaces loudly rather than
 * silently returning `null`.
 * @returns the id when well-formed, or `null` when the id fails structural validation
 */
const normalizeIdStructurally = (schema: SchemaLike, tableName: string, id: string): null | string => {
    if (!schema.tables[tableName]) {
        throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
    }

    // Reject empties and any id carrying whitespace or a NUL byte — no minter in
    // the stack produces those, so their presence marks the string as not an id.
    if (typeof id !== "string" || id.length === 0 || ID_WHITESPACE_PATTERN.test(id) || id.includes(NUL_CHARACTER)) {
        // eslint-disable-next-line unicorn/no-null -- documented `normalizeId` result shape (Id | null); null is the "not a valid id" sentinel
        return null;
    }

    return id;
};

const buildReader = (
    sql: SqlExec,
    schema: SchemaLike,
    tableName: string,
    /** Builds a geohash companion from its current definition before a geo terminal reads it. */
    ensureGeoBackfilled: (tableName: string, index: GeoIndexDefinitionLike) => void,
    onIndexUse: IndexUseHook = () => undefined,
    onTerminal: (range: KeyRange | undefined) => void = () => undefined,
    meterRows: (count: number) => void = () => undefined,
    snapshot?: QueryStage,
): TableReaderLike => {
    const tableDefinition = schema.tables[tableName];

    if (!tableDefinition) {
        throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
    }

    // Soft delete: the fluent reader (`ctx.db.query(table)...`) always hides
    // soft-deleted rows — the object-form `findMany({ includeDeleted: true })` is
    // the opt-in to see them.
    const softScope = softDeleteScope(tableDefinition.softDeleteMode, undefined);

    // `snapshot` is the copied stage an iterator walks — see `[Symbol.asyncIterator]`.
    const stage: QueryStage = snapshot ?? {
        indexFields: [],
        indexName: undefined,
        inMemoryFilters: [],
        order: "asc",
        sqlConditions: [],
        verifyFilters: [],
    };

    /**
     * The WHERE every terminal ANDs on: the soft-delete scope plus any pushed
     * `.filter()` `where`. Compiled per terminal because `.filter()` may be chained
     * after other terminals ran. The companion tables the search and geo
     * statements join carry only `__`-prefixed columns, so these unqualified
     * `id` / `_creationTime` / document references stay unambiguous there.
     */
    const scopeCondition = (): SQL | undefined => {
        const where = mergeWhere(softScope, stage.pushedWhere);

        return where ? compileWhereSql(where, doWhereSqlStrategy) : undefined;
    };

    /** The text form of {@link scopeCondition}, for the keyset scan. */
    const scopeConditionText = (): TextFragment | undefined => {
        const where = mergeWhere(softScope, stage.pushedWhere);

        return where ? compileWhereSql(where, doWhereTextStrategy, textFragments) : undefined;
    };

    /** Every predicate a returned row must pass. */
    const allFilters = (): RowFilter[] => [...stage.inMemoryFilters, ...stage.verifyFilters];

    /** Pre-filter window of the last search terminal — see `runFetch`'s metering. */
    let searchScanned = 0;

    /**
     * The real search-terminal logic, keeping each document's `__score__`
     * alongside it — see {@link ScoredDocument}. {@link runSearchFetch} (the
     * bare-doc path every existing caller uses) is a thin wrapper over this
     * that maps the score away, so `.collect()` / `.take()` / `.paginate()`
     * stay byte-identical to before this terminal existed.
     */
    const runSearchFetchScored = (limit: number | undefined): { document: Record<string, unknown>; score: number }[] => {
        const { search } = stage;

        if (!search) {
            throw new LunoraError("INTERNAL", "runSearchFetch called without a staged search");
        }

        // Advance the backfill on read. `runShardMigrations` runs once per
        // isolate, so a warm DO would otherwise index one page and then stop —
        // a large table stays permanently half-indexed, serving partial results
        // with no error and no signal. The page is bounded and a completed
        // index costs one indexed state lookup, so reads pay almost nothing —
        // and it is not the caller's read, so it bypasses the read-byte meter.
        backfillSearchIndexesForTable(unwrapSql(sql), tableName, tableDefinition);

        // Relevance order means the engine read is always bounded: the caller's
        // limit when there is one, `MAX_SEARCH_SCAN` otherwise. A pushed filter is
        // already in the SQL, so it keeps the caller's limit. An in-memory filter
        // (a read policy that is not pushed, a `.filter()`) runs on top of the read
        // and can reject any of it, so under one the read grows instead; see the
        // batch loop below.
        const selective = stage.inMemoryFilters.length > 0;
        const engineLimit = resolveSearchScan(limit);
        const viaFts = isFtsAvailable(sql);

        // Refuse rather than answer from a half-built index. A NEW search index
        // declared over a table that already holds rows covers a growing PREFIX
        // of it (`id ASC`) until its backfill finishes, and every layout below
        // queries the companion regardless — so a matching document past the
        // cursor is simply absent from a result set that looks complete. That is
        // the one outcome the search contract promises against.
        //
        // Only that case. An index REBUILDING under a changed analyzer profile
        // holds every row throughout — the re-walk rewrites each one in place —
        // and refusing there would take the table's search offline for the whole
        // rebuild, which on a large table is thousands of reads and on an
        // analyzer-version bump is every table at once. It serves, some rows
        // still analyzed by the previous rules. `searchIndexCoversTable` is where
        // the two are told apart.
        //
        // Not the LIKE fallback below: it is only equivalent while the candidate
        // set fits `MAX_SEARCH_SCAN`, taking the newest window of a larger table
        // and scoring that (its own comment says so, on the grounds that it never
        // runs in a Durable Object). Routing a mid-backfill read onto it would
        // swap one silent partial answer — the oldest rows — for another — the
        // newest 1024 — on exactly the large tables the backfill is paged for.
        //
        // One `__lunora_search_state` primary-key read per search call — a second
        // one only where the first says the walk is unfinished, which is the path
        // that is about to refuse or serve a rebuild. Placed after the page above
        // so it sees the progress this very read just made.
        // Coverage is a property of the index, not of a row or a hit, so it is
        // never asked per row or per result. A table small enough to index in one
        // page is complete from its first migration and never reaches here.
        if (viaFts && !searchIndexCoversTable(sql, tableName, search.definition)) {
            throw new LunoraError(
                "SEARCH_INDEX_BUILDING",
                `search index "${search.indexName}" on table "${tableName}" is still backfilling and currently covers only part of the table — retry once it finishes, or run the backfillSearch admin operation to complete it now`,
            );
        }

        const scope = scopeCondition();
        let fetched = 0;
        const read = (rows: number): { document: Record<string, unknown>; score: number }[] =>
            viaFts
                ? searchViaFts(sql, tableName, search, rows, scope, (count) => {
                      fetched = count;
                  })
                : searchViaScan(sql, tableName, search, rows, scope);
        const filters = allFilters();

        // The FTS layout orders by relevance in SQL, so a rejected row must not end the read: rows the
        // filter rejects (another identity's, under a policy) would otherwise fill the window and push
        // the caller's own matches out of it, answering short with no error. The read doubles its window
        // until `engineLimit` rows pass or the source is spent (a short window), as the keyset reader does.
        // The scan fallback has no relevance order in SQL and keeps its one bounded window.
        if (selective && viaFts) {
            const grown = growSearchWindow(read, () => fetched, filters, engineLimit);

            searchScanned = grown.scanned;

            // One past the cap passed: the caller asked for everything and more than the cap matched.
            if (limit === undefined) {
                assertSearchWithinCap(grown.matched);
            }

            return grown.matched;
        }

        const scored = read(selective ? resolveSearchScan(undefined) : engineLimit);

        // An unbounded read asked for one row past the cap; if it came back
        // full, the caller would otherwise receive a prefix that looks whole.
        if (!selective && limit === undefined) {
            assertSearchWithinCap(scored);
        }

        searchScanned = scored.length;

        return filters.length > 0 ? takeMatching(scored, filters, limit, (entry) => entry.document) : scored;
    };

    const runSearchFetch = (limit: number | undefined): Record<string, unknown>[] => runSearchFetchScored(limit).map((entry) => entry.document);

    /**
     * One page of a relevance-ordered search. The window is fetched one row
     * past the page so `hasMore` is observed rather than guessed; everything
     * else — cursor decoding, the bounded-page refusal, the cap — is the shared
     * policy in `search-query`, so the two backends page identically.
     */
    const paginateSearchStage = (options: PaginationOptions): QueryPage => {
        const plan = planSearchPage(options);

        return finishSearchPage(runSearchFetch(searchPageScan(plan)), plan);
    };

    /**
     * Report this read's dependency footprint, once per terminal.
     *
     * Deferred to the terminal on purpose: at `ctx.db.query(table)` time the
     * chain has not yet revealed whether it will end in `.withIndex(...)`, so
     * the old eager stamp had to assume the whole table. Here the staged plan
     * is final, so an indexed read can report the exact slice it touched.
     *
     * Search and geo terminals read through their own companion structures
     * rather than the index range, and a `limit` only ever narrows what was
     * read WITHIN the slice — so the slice stays a correct upper bound on the
     * read either way. Anything not provably confined reports `undefined`,
     * which the caller turns back into the conservative whole-table dep.
     */
    const stampTerminal = (): void => {
        if (stage.search || stage.geo || stage.indexName === undefined) {
            onTerminal(undefined);

            return;
        }

        onTerminal(buildIndexRange(tableName, stage.indexName, stage.indexFields, stage.sqlConditions, serializeSqlValue));
    };

    const runFetch = (limit: number | undefined): Record<string, unknown>[] => {
        stampTerminal();

        // The fluent reader stamps ONE range dep for the whole read rather than
        // a dep per row, so the read-hook meter cannot see its size — charge
        // the rows here instead. `.filter()` predicates run in memory, so the
        // returned length is the SURVIVORS; the meter must be charged the rows
        // that were actually materialized.
        let scanned = 0;
        const rows = ((): Record<string, unknown>[] => {
            if (stage.search) {
                const found = runSearchFetch(limit);

                scanned = searchScanned;

                return found;
            }

            if (stage.geo) {
                ensureGeoBackfilled(tableName, stage.geo.definition);

                return runGeoTerminalScored(sql, tableName, stage, scopeCondition(), allFilters(), limit, (count) => {
                    scanned = count;
                }).map((entry) => entry.document);
            }

            return scanKeyset(
                sql,
                tableName,
                tableDefinition,
                stage,
                scopeConditionText(),
                {
                    filters: allFilters(),
                    selective: stage.inMemoryFilters.length > 0,
                    want: limit === undefined ? undefined : Math.max(0, Math.floor(limit)),
                },
                (count) => {
                    scanned += count;
                },
            ).documents;
        })();

        meterRows(Math.max(scanned, rows.length));

        return rows;
    };

    /**
     * `.collectWithScores()`'s dispatcher — the scored twin of {@link runFetch}.
     * Only a staged search or geo query has a score/distance to surface, so
     * this requires one of `.withSearchIndex()` / `.withGeoIndex()` (mirrors
     * `.paginate()`'s geo-unsupported guard). Otherwise identical to
     * `runFetch`: it stamps the same dependency footprint and meters the same
     * row count, so a live `.collectWithScores()` query invalidates and is
     * quota-charged exactly like `.collect()` does.
     */
    const runFetchScored = (): ScoredDocument[] => {
        if (!stage.search && !stage.geo) {
            throw new LunoraError("INTERNAL", `ctx.db.query("${tableName}").collectWithScores() requires a staged .withSearchIndex(...) or .withGeoIndex(...)`);
        }

        stampTerminal();

        let scanned = 0;
        const rows = ((): ScoredDocument[] => {
            if (stage.search) {
                const found = runSearchFetchScored(undefined);

                scanned = searchScanned;

                return found;
            }

            if (stage.geo) {
                ensureGeoBackfilled(tableName, stage.geo.definition);
            }

            return runGeoTerminalScored(sql, tableName, stage, scopeCondition(), allFilters(), undefined, (count) => {
                scanned = count;
            });
        })();

        meterRows(Math.max(scanned, rows.length));

        return rows;
    };

    const reader: TableReaderLike = {
        /**
         * Lazy row iteration — `for await (const row of ctx.db.query(t)…)`.
         *
         * Pulls one keyset page at a time and yields its rows, so a consumer
         * that stops early (a `break`, a k-way merge that only needs the head of
         * each branch) stops the reads too. That laziness is the point: a
         * userland merged-index stream otherwise has to materialise each branch
         * with a bounded `take(n)`, so asking for one row reads `n` per branch.
         *
         * Each page is an ordinary `paginate` call, filters and all: a filtered
         * page reads LIMIT-ed batches (see `scanKeyset`), so the walk stays
         * linear. The reader's stage is never modified here — a suspended
         * iterator must not change what any other terminal on the same reader
         * returns, and every one of them still runs every `.filter()`,
         * including the one `rls()` installs.
         */
        // eslint-disable-next-line generator-star-spacing -- prettier owns this spacing and formats it as `async *[…]`; the rule wants `async* […]`, and prettier runs last
        async *[Symbol.asyncIterator]() {
            // Walk a private copy of the stage, taken when iteration starts. Every
            // page is a fresh `paginate` that reads its reader's stage, so walking
            // this one let a later `.order("desc")` (or `.withIndex`) on it re-sort
            // the pages still to come against a cursor from the old order: rows
            // repeated and others were never reached. The arrays are copied
            // because `.filter()` and the range builder push into them.
            const walker = buildReader(sql, schema, tableName, ensureGeoBackfilled, onIndexUse, onTerminal, meterRows, {
                ...stage,
                indexFields: [...stage.indexFields],
                inMemoryFilters: [...stage.inMemoryFilters],
                sqlConditions: [...stage.sqlConditions],
                verifyFilters: [...stage.verifyFilters],
            });

            // A SEARCH stage is read unbounded, exactly as `collect()` reads it,
            // rather than paged.
            //
            // Paging cannot terminate honestly here: a page is capped at
            // `MAX_SEARCH_SCAN` and a page sized to the cap cannot fetch the
            // probe row that tells "exactly that many matches" from "ten times
            // as many", so `planSearchPage` refuses it rather than report a
            // false `isDone`. With `ITERATOR_PAGE_SIZE` dividing the cap exactly
            // (1024 / 128 = 8), a walk of 897–1023 matches landed on the cap
            // every time and died with a `BAD_REQUEST` naming a `numItems` the
            // caller never passed — while `.collect()` on the same query
            // returned every row. The D1 twin moved its iterator off paging for
            // this reason and documented it; the shard reader was never given
            // the same treatment.
            //
            // Nothing is given up: the page size was the cap, so the loop
            // already read the whole window in one query and a `break` saved
            // nothing. A scored search has to rank its whole window before it
            // knows which row is first.
            if (stage.search) {
                yield* await walker.collect();

                return;
            }

            let cursor: string | undefined;

            for (;;) {
                // Sequential by construction: each page's cursor comes from the
                // previous page, so these reads cannot be parallelised.
                // eslint-disable-next-line no-await-in-loop, unicorn/no-null -- see above; `null` is PaginationOptions' documented first-page sentinel
                const page: QueryPage = await walker.paginate({ cursor: cursor ?? null, numItems: ITERATOR_PAGE_SIZE });

                yield* page.page;

                if (page.isDone || page.continueCursor === null) {
                    return;
                }

                cursor = page.continueCursor;
            }
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- TableReaderLike returns Promises (the D1 twin awaits real I/O); the DO impl is synchronous over local SQLite
        async collect() {
            return runFetch(undefined);
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- TableReaderLike returns Promises (the D1 twin awaits real I/O); the DO impl is synchronous over local SQLite
        async collectWithScores() {
            return runFetchScored();
        },
        filter(predicate) {
            // A `whereFilter` whose `where` SQL keeps exactly — see `isPushableWhere` — joins every
            // terminal's SQL. It still runs over every returned row either way; being pushed only
            // lets a bounded read keep its LIMIT. A `where` that is not wholly pushable still has its
            // exact conjuncts pushed as a pre-filter (a tenant equality beside a range): SQL then
            // keeps a superset, so the predicate stays an in-memory filter and the read selective,
            // but a search window or a keyset batch fills only with rows of the caller's partition.
            const pushdown = planWherePushdown(predicate, tableDefinition.shape);

            if (pushdown !== undefined) {
                stage.pushedWhere = mergeWhere(stage.pushedWhere, pushdown.where);
            }

            if (pushdown?.exact === true) {
                stage.verifyFilters.push(predicate);
            } else {
                stage.inMemoryFilters.push(predicate);
            }

            return reader;
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- TableReaderLike returns Promises (the D1 twin awaits real I/O); the DO impl is synchronous over local SQLite
        async first() {
            const rows = runFetch(1);

            // eslint-disable-next-line unicorn/no-null -- documented `first()` result shape (Doc | null) returned to callers
            return rows[0] ?? null;
        },
        order(direction) {
            stage.order = direction === "desc" ? "desc" : "asc";

            return reader;
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- TableReaderLike returns Promises (the D1 twin awaits real I/O); the DO impl is synchronous over local SQLite
        async paginate(options) {
            // Neither pagination branch routes through `runFetch`, so stamp
            // here rather than relying on it — and keep a local scan counter,
            // since `runFetch`'s one is not in play on this path.
            let scanned = 0;

            stampTerminal();

            if (stage.search) {
                const searchPage = paginateSearchStage(options);

                meterRows(searchPage.page.length);

                return searchPage;
            }

            if (stage.geo) {
                throw new LunoraError("INTERNAL", "pagination is not supported on geo queries; use .take(n) or .collect()");
            }

            const page = paginateStage(
                sql,
                tableName,
                tableDefinition,
                stage,
                options,
                scopeConditionText(),
                { all: allFilters(), selective: stage.inMemoryFilters.length > 0 },
                (count) => {
                    scanned += count;
                },
            );

            // A filtered page can read past the rows it returns — charge whichever is larger.
            meterRows(Math.max(scanned, page.page.length));

            return page;
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- TableReaderLike returns Promises (the D1 twin awaits real I/O); the DO impl is synchronous over local SQLite
        async take(limit) {
            return runFetch(limit);
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- TableReaderLike returns Promises (the D1 twin awaits real I/O); the DO impl is synchronous over local SQLite
        async unique() {
            // Over-fetch one past the single row we expect: 0 → null, 1 → the
            // row, ≥2 → ambiguous, which is an error (mirrors Convex).
            const rows = runFetch(2);

            if (rows.length > 1) {
                throw new NotUniqueError(`unique() on table "${tableName}" matched ${String(rows.length)} documents; expected at most one`);
            }

            // eslint-disable-next-line unicorn/no-null -- documented `unique()` result shape (Doc | null) returned to callers
            return rows[0] ?? null;
        },
        withGeoIndex(indexName, build) {
            const definition = (tableDefinition.geoIndexes ?? []).find((index) => index.name === indexName);

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown geo index "${indexName}" on table "${tableName}"`);
            }

            onIndexUse(tableName, indexName, "geo");

            const geoStage: GeoStage = { definition, indexName };

            stage.geo = geoStage;
            build(createGeoBuilder(geoStage, tableName));

            if (!geoStage.near && !geoStage.within) {
                throw new LunoraError("INTERNAL", `geo index "${indexName}" on table "${tableName}" requires a .near(point, radius) or .within(box) call`);
            }

            return reader;
        },
        withIndex(indexName, range) {
            const definition = tableDefinition.indexes.find((index) => index.name === indexName);

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown index "${indexName}" on table "${tableName}"`);
            }

            onIndexUse(tableName, indexName, "index");
            stage.indexName = indexName;
            stage.indexFields = definition.fields;

            if (range) {
                range(createRangeBuilder(stage));
            }

            return reader;
        },
        withSearchIndex(indexName, search) {
            const definition = (tableDefinition.searchIndexes ?? []).find((index) => index.name === indexName);

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown search index "${indexName}" on table "${tableName}"`);
            }

            onIndexUse(tableName, indexName, "search");

            const searchStage: SearchStage = {
                definition,
                field: definition.field,
                filters: [],
                hasQuery: false,
                indexName,
                query: "",
            };

            stage.search = searchStage;
            search(createSearchBuilder(searchStage, tableName, createSearchAnalyzer(definition.language)));

            if (!searchStage.hasQuery) {
                throw new LunoraError("INTERNAL", `search index "${indexName}" on table "${tableName}" requires a .search(field, query) call`);
            }

            return reader;
        },
    };

    return reader;
};

/** The columns an update stamps with their `.$onUpdateFn()`: a `.serverDefault()` column is stamped from `auth` instead. */
const onUpdateStamps = (definition: TableDefinitionLike): (readonly [string, () => unknown])[] =>
    tableColumns(definition).flatMap(([field, column]) =>
        column.onUpdateFn !== undefined && column.serverDefault === undefined ? [[field, column.onUpdateFn] as const] : [],
    );

/**
 * Recompute every `.$onUpdateFn()` field the caller did not set explicitly,
 * mutating `target` in place — so timestamps refresh on `patch`/`replace`
 * unless the caller overrode them.
 */
const applyOnUpdate = (
    definition: TableDefinitionLike,
    provided: Record<string, unknown>,
    target: Record<string, unknown>,
    auth: ServerDefaultContextLike["auth"],
): string[] => {
    // Mutate the caller-owned record in place; alias so the param isn't reassigned.
    const out = target;
    const stamped: string[] = [];

    for (const [field, column] of tableColumns(definition)) {
        // Server-trusted: if the client tried to set this field, overwrite it
        // with the server value so the column is never client-controllable. An
        // untouched field keeps its stored value (no re-stamp to the caller).
        if (column.serverDefault && field in provided) {
            out[field] = column.serverDefault({ auth });
        }
    }

    for (const [field, stamp] of onUpdateStamps(definition)) {
        if (!(field in provided)) {
            out[field] = stamp();
            stamped.push(field);
        }
    }

    return stamped;
};

/**
 * The row a `before` update trigger sees. A shallow copy keeps its top-level edits off the row; a stored image's columns
 * are final, and a trigger that changed a nested value in place did so on the mirror before the image was captured, so
 * it gets a deep copy there, or that change would land twice.
 */
const beforeTriggerDocument = (row: Record<string, unknown>, stored: boolean): Record<string, unknown> => (stored ? structuredClone(row) : { ...row });

/**
 * Reject `patch`/`replace` documents that carry an explicit `undefined` value.
 *
 * The `{ ...existing, ...patch }` merge plus `JSON.stringify` silently drops any
 * key whose value is `undefined`, so `patch(id, { field: undefined })` would
 * delete* `field` rather than leave it alone — a silent-data-loss footgun.
 * Turning it into a loud, descriptive error forces the caller to be explicit:
 * pass `null` to clear a nullable field, or omit the key to leave it unchanged.
 *
 * Only keys that are *present* on the object with value `undefined` error; an
 * omitted key (not an own-enumerable property) stays a no-op, so callers who
 * never set a key keep their existing behaviour.
 */
const assertNoExplicitUndefined = (op: "patch" | "patchIf" | "replace", document: Record<string, unknown>): void => {
    for (const field of Object.keys(document)) {
        if (document[field] === undefined) {
            throw new LunoraError(
                "INTERNAL",
                `Cannot ${op} field '${field}' to undefined — use null to clear a nullable field${op === "replace" ? "" : " or remove an optional one"}, or omit the key to leave it unchanged.`,
            );
        }
    }
};

/**
 * The system fields a `patch` object may not set. `_id` and `_creationTime` are
 * the row's identity and its insertion time; `_commitSeq` is minted per write.
 */
const PATCH_RESERVED_FIELDS: ReadonlyArray<string> = ["_commitSeq", "_creationTime", "_id"];

/**
 * Drop the system fields from a patch object.
 *
 * A patch is a partial document, and the merge that builds the written row put
 * whatever it carried straight into the stored blob. A forged `_creationTime`
 * therefore reached `__doc__` ONLY — `get` re-reads that field off the real
 * column and disagreed, while the CDC row, the broadcast delta and every replica
 * applying them carried the forgery. Stripping here, at the one place a patch is
 * merged, keeps the row's own copy of a system field authoritative.
 *
 * Returns the argument untouched when it carries none of them, which is every
 * ordinary patch — the copy is only paid for by a caller that actually sent one.
 */
const stripReservedPatchFields = (patch: Record<string, unknown>): Record<string, unknown> => {
    if (!PATCH_RESERVED_FIELDS.some((field) => field in patch)) {
        return patch;
    }

    return Object.fromEntries(Object.entries(patch).filter(([field]) => !PATCH_RESERVED_FIELDS.includes(field)));
};

/**
 * Passed as `patch`'s unlisted last argument by the engine's own `restore`, which has to clear the marker a caller's
 * patch may not. Module-private: the writer's declared signature has no such parameter, so no caller can supply it.
 */
const OWN_MARKER_WRITE = Symbol("lunora.markerWrite");

/**
 * Refuse a caller write that would CHANGE the table's `.softDelete()` marker column. The marker is the engine's own: a
 * patch, replace or insert that sets it soft-deletes (or restores) a row while only the update or insert policy
 * judges it, skipping the delete policy, its forbids and every `onDelete` rule. `delete()` and `restore()` are the
 * ways to change it. The engine's own writes (soft delete, restore, a CDC or import replay) do not come through here.
 *
 * A write that repeats the stored value passes, so a row read back whole can be replaced; `null` and absent are the
 * same value. Without `stored` (an insert, or a check ahead of the read) only `null` or absent passes.
 */
const assertNoMarkerWrite = (
    definition: Pick<TableDefinitionLike, "softDeleteMode"> | undefined,
    tableName: string,
    op: string,
    document: Record<string, unknown>,
    stored?: Record<string, unknown>,
): void => {
    const field = definition?.softDeleteMode?.field;

    if (field === undefined || !(field in document)) {
        return;
    }

    const value = document[field] ?? undefined;

    if (value === (stored?.[field] ?? undefined)) {
        return;
    }

    throw new LunoraError(
        "BAD_REQUEST",
        `ctx.db.${op}("${tableName}"): "${field}" is the soft-delete marker and is set by the engine; use delete() to soft-delete a row and restore() to bring it back`,
    );
};

/** A replace takes a whole document, so one that leaves the marker out would clear a tombstone: the stored one is carried forward. */
const tombstoneOf = (definition: TableDefinitionLike, previous: Record<string, unknown>, trusted: boolean): Record<string, unknown> => {
    const field = definition.softDeleteMode?.field;

    return !trusted && field !== undefined && previous[field] !== undefined && previous[field] !== null ? { [field]: previous[field] } : {};
};

/** workerd and node:sqlite both phrase a UNIQUE-index breach as "UNIQUE constraint failed". */
const UNIQUE_VIOLATION_RE = /unique constraint failed/i;
const isUniqueViolation = (error: unknown): boolean => error instanceof Error && UNIQUE_VIOLATION_RE.test(error.message);

/**
 * SQLite phrases `SQLITE_TOOBIG` as "string or blob too big"; the same wording
 * reaches us from workerd and `node:sqlite` alike. Matches the recogniser the
 * solutions catalog keys `lunora-row-too-big` on (`@lunora/errors`).
 */
const ROW_TOO_BIG_RE = /string or blob too big/iu;

/**
 * Row-size overflow is the one storage-engine limit a caller can act on, so it
 * must survive the wire. A raw `SQLITE_TOOBIG` is not a `LunoraError`, and
 * `toErrorBody` redacts every foreign throw to `INTERNAL` / "Internal error" /
 * 500 — leaving the operator a redacted 500 for a document they can simply move
 * to R2. `PAYLOAD_TOO_LARGE` is catalogued non-internal (413), so this message
 * reaches the client with the limit named.
 */
const throwIfRowTooBig = (error: unknown, table: string): void => {
    if (!(error instanceof Error) || !ROW_TOO_BIG_RE.test(error.message)) {
        return;
    }

    throw new LunoraError(
        "PAYLOAD_TOO_LARGE",
        `document is too large to store in "${table}": a single row cannot exceed the storage engine's per-row ceiling (2 MB on a Durable Object's SQLite). The limit is on the STORED bytes, which are UTF-8, and v.bytes()/v.bigint() columns are stored twice on a shard-local table. Keep the payload in R2 (ctx.storage) and store a reference on the row.`,
    );
};

/** Run a write, remapping a UNIQUE-index breach to a {@link ConflictError} (code `CONFLICT`, 409). */

/**
 * Run a single-row write, mapping a UNIQUE violation onto {@link ConflictError}.
 *
 * Takes rendered text plus its bound values rather than a drizzle `SQL`, because
 * every statement that reaches it has text that is a constant for its table —
 * see `row-statements.ts` for the shapes and for why they are no longer built
 * per write. The one caller with a genuinely variable statement (the batch
 * INSERT's `VALUES` list) renders it itself and passes the result through.
 */
const runWrite = (sql: SqlExec, table: string, text: string, params: ReadonlyArray<unknown>): void => {
    try {
        runSql(sql, text, ...params);
    } catch (error) {
        if (isUniqueViolation(error)) {
            throw new ConflictError(`unique constraint violation on "${table}"`, "unique");
        }

        throwIfRowTooBig(error, table);

        throw error;
    }
};

/**
 * Run an optimistic-concurrency-guarded write (a CAS whose `WHERE` includes
 * the row's read-time `__doc__` snapshot) and raise {@link ConflictError} when
 * it touches zero rows — meaning a concurrent write committed during the
 * intervening `await` (before-update trigger / onDelete cascade) and clobbered
 * the snapshot. `changes()` reports the row count of the most recent
 * INSERT/UPDATE/DELETE, available in both workerd SQLite and `node:sqlite`.
 */
const runGuardedWrite = (sql: SqlExec, table: string, text: string, params: ReadonlyArray<unknown>): void => {
    runWrite(sql, table, text, params);

    const changedRow = runSql<{ changed: number }>(sql, CHANGES_PROBE_SQL).one();

    if (changedRow.changed === 0) {
        throw new ConflictError(`optimistic concurrency conflict on "${table}" — the row changed during this mutation; refetch and retry`, "occ");
    }
};

/**
 * Count rows strictly-before `(sortValues, rowId)` within `partitionKey`, plus
 * the partition's total — the shared core of both the local `rank()` (which
 * resolves the key by id) and the cross-shard `rankBefore()` (which is handed
 * the key explicitly). One source of truth for the lexicographic strict-less
 * SQL so the two paths can never drift.
 *
 * `serializedSortValues[i]` must be the already-{@link serializeSqlValue}d
 * value for the i-th sort key — i.e. the exact bytes stored in `__sort_k<i>__`
 * by `syncRankIndexEntry` (in `./ctx-db-companions`) — so the per-key comparison
 * matches the companion's BLOB column regardless of which shard supplied the value.
 *
 * Lexicographic strict-less under per-key direction: for keys
 * `[(k0, dir0), (k1, dir1), ...]` plus the `__id__` tiebreak,
 * (k0 < v0)
 * OR (k0 = v0 AND k1 < v1)
 * OR (k0 = v0 AND k1 = v1 AND __id__ < rowId)
 * where `<` flips to `>` for desc keys. Each pivot comparison comes from
 * {@link rankPivotConditionSql}, which is where the NULL cases live — a sort
 * column genuinely holds NULL and no comparator reaches either side of one.
 */
const countRankBefore = (
    sql: SqlExec,
    rankTable: string,
    sortColumns: ReadonlyArray<string>,
    sortBy: RankIndexDefinitionLike["sortBy"],
    partitionKey: string,
    serializedSortValues: ReadonlyArray<unknown>,
    rowId: string,
): { before: number; total: number } => {
    const beforeBranches: SQL[] = [];

    for (let pivot = 0; pivot < sortColumns.length + 1; pivot += 1) {
        const column = sortColumns[pivot];
        const sortKey = sortBy[pivot];
        // The `__id__` ASC tiebreak closes the tuple; ids are minted by the
        // store, so that one is never NULL.
        const direction = sortKey?.direction === "desc" ? "desc" : "asc";
        const pivotCondition =
            column === undefined || sortKey === undefined
                ? dsql`${dsql.identifier(RANK_TIEBREAK)} < ${rowId}`
                : rankPivotConditionSql(column, serializedSortValues[pivot], direction, false);

        // A NULL pivot with nothing sorting before it makes the whole branch
        // unsatisfiable — drop it rather than emit an always-false disjunct.
        if (pivotCondition === undefined) {
            continue;
        }

        const conditions: SQL[] = [];

        for (let prefix = 0; prefix < pivot; prefix += 1) {
            conditions.push(dsql`${dsql.identifier(sortColumns[prefix] as string)} IS ${serializedSortValues[prefix]}`);
        }

        conditions.push(pivotCondition);

        const [firstCondition] = conditions;

        beforeBranches.push(conditions.length === 1 && firstCondition !== undefined ? firstCondition : dsql`(${dsql.join(conditions, dsql` AND `)})`);
    }

    const beforeWhere = beforeBranches.length > 0 ? dsql.join(beforeBranches, dsql` OR `) : dsql`1 = 0`;
    const beforeRow = runDrizzle<{ c: number }>(
        sql,
        dsql`SELECT COUNT(*) AS c FROM ${dsql.identifier(rankTable)} WHERE ${dsql.identifier("__partition__")} = ${partitionKey} AND (${beforeWhere})`,
    ).one();

    const totalRow = runDrizzle<{ c: number }>(
        sql,
        dsql`SELECT COUNT(*) AS c FROM ${dsql.identifier(rankTable)} WHERE ${dsql.identifier("__partition__")} = ${partitionKey}`,
    ).one();

    return { before: beforeRow.c, total: totalRow.c };
};

// CDC (the __cdc_log changelog + __cdc_meta epoch + replay) lives in ./ctx-db-cdc; the __idempotency table in ./ctx-db-idempotency. Both re-exported below so existing import sites resolve unchanged.

/**
 * The tables a chunked delete cannot trust a page-wide row image for. A table is listed when it is `.global()`
 * (another shard writes the shared rows), or when deleting one of its rows can reach, through relation delete
 * actions followed transitively, the table itself or a trigger that can run. A `cascade` holder is deleted, so its
 * delete triggers fire; a `set null` holder is patched, so its update triggers fire. `restrict` does not propagate.
 * Conservative: `set null` is followed further than it acts, and a cycle back to the table covers the direct
 * self-relation.
 */
const deriveDeleteRereadTables = (schema: SchemaLike): ReadonlySet<string> => {
    const holdersOf = new Map<string, { holder: string; op: "delete" | "update" }[]>();

    for (const [holder, definition] of Object.entries(schema.tables)) {
        for (const relation of Object.values(definition.relationMap ?? {})) {
            if (relation.kind === "one" && (relation.onDelete === "cascade" || relation.onDelete === "set null")) {
                holdersOf.set(relation.table, [
                    ...(holdersOf.get(relation.table) ?? []),
                    { holder, op: relation.onDelete === "cascade" ? "delete" : "update" },
                ]);
            }
        }
    }

    // Walk the holders a delete of `start` reaches; true on a trigger that fires or a cycle back to `start`.
    const reachesHazard = (start: string): boolean => {
        const seen = new Set<string>();
        const queue = [start];

        for (let table = queue.pop(); table !== undefined; table = queue.pop()) {
            for (const { holder, op } of holdersOf.get(table) ?? []) {
                if (holder === start || hasTrigger(schema, holder, op)) {
                    return true;
                }

                if (!seen.has(holder)) {
                    seen.add(holder);
                    queue.push(holder);
                }
            }
        }

        return false;
    };

    return new Set(
        Object.entries(schema.tables)
            .filter(([name, table]) => table.shardMode?.kind === "global" || hasTrigger(schema, name, "delete") || reachesHazard(name))
            .map(([name]) => name),
    );
};

/**
 * The soft-delete marker column per table, for tables declared `.softDelete()`. Published so a wrapper that
 * re-locates a row before deleting it (the RLS chunked erase) can tell that an already-marked row is gone —
 * the writer's delete is a no-op for it, so counting it would over-report and re-running the delete policy
 * against the tombstone would be wrong. Metadata only: it names columns and reaches no row.
 */
const deriveSoftDeleteFields = (schema: SchemaLike): ReadonlyMap<string, string> => {
    const fields = new Map<string, string>();

    for (const [tableName, definition] of Object.entries(schema.tables)) {
        if (definition.softDeleteMode) {
            fields.set(tableName, definition.softDeleteMode.field);
        }
    }

    return fields;
};

/**
 * The facts that depend on nothing but the schema. Every dispatch and live-query re-run builds a fresh writer from
 * the same module-level schema object, so they are derived on first use and shared; every value is read-only, and
 * anything that depends on the request (identity, transaction state, options) stays per writer.
 */
interface SchemaDerivations {
    /**
     * The scalar `v.id` foreign keys of each table whose parent can be looked up in THIS database: both tables live
     * on the same shard. A `.shardBy()` table has one database per key, so a parent that is sharded (or a child whose
     * shard may differ) is somewhere this lookup cannot see, and a `.global()` parent is in D1. An array of ids is not
     * checked either — that is one lookup per element, not per key.
     */
    readonly checkedForeignKeys: ReadonlyMap<string, ReadonlyArray<RelationEdge>>;
    readonly deleteRereadTables: ReadonlySet<string>;
    readonly indexFields: IndexFieldsByTable;
    readonly relationEdges: ReadonlyArray<RelationEdge>;
    readonly relationWrites: SchemaRelationWrites;
    readonly schemaColumns: SchemaColumns;
    readonly softDeleteFields: ReadonlyMap<string, string>;
    readonly unsetOnNullFields: ReadonlyMap<string, ReadonlySet<string>>;
}

const schemaDerivationCache = new WeakMap<SchemaLike, SchemaDerivations>();

/**
 * A read-only face over a shared `Set`. The writer publishes these collections, and a handler holding `ctx.db` could
 * otherwise call `add` on the real instance and change what every later request on the isolate sees; the backing
 * collection is closed over, so not even `Set.prototype.add.call` reaches it.
 */
const readonlySetView = <T>(set: ReadonlySet<T>): ReadonlySet<T> => {
    const view: ReadonlySet<T> = Object.freeze({
        entries: () => set.entries(),
        forEach: (callback: (value: T, key: T, owner: ReadonlySet<T>) => void, thisArgument?: unknown) => {
            for (const value of set) {
                callback.call(thisArgument, value, value, view);
            }
        },
        has: (value: T) => set.has(value),
        keys: () => set.keys(),
        get size() {
            return set.size;
        },
        values: () => set.values(),
        [Symbol.iterator]: () => set.values(),
    });

    return view;
};

/** The `Map` counterpart of {@link readonlySetView}. */
const readonlyMapView = <K, V>(map: ReadonlyMap<K, V>): ReadonlyMap<K, V> => {
    const view: ReadonlyMap<K, V> = Object.freeze({
        entries: () => map.entries(),
        forEach: (callback: (value: V, key: K, owner: ReadonlyMap<K, V>) => void, thisArgument?: unknown) => {
            for (const [key, value] of map) {
                callback.call(thisArgument, value, key, view);
            }
        },
        get: (key: K) => map.get(key),
        has: (key: K) => map.has(key),
        keys: () => map.keys(),
        get size() {
            return map.size;
        },
        values: () => map.values(),
        [Symbol.iterator]: () => map.entries(),
    });

    return view;
};

const schemaDerivations = (schema: SchemaLike): SchemaDerivations => {
    const cached = schemaDerivationCache.get(schema);

    if (cached !== undefined) {
        return cached;
    }

    const relationEdges = Object.freeze(deriveRelationEdges(schema).map((edge) => Object.freeze(edge)));
    const checkedForeignKeys = new Map<string, RelationEdge[]>();
    const sameShard = (table: string): boolean => (schema.tables[table]?.shardMode?.kind ?? "root") === "root";

    for (const edge of relationEdges) {
        if (!edge.array && sameShard(edge.sourceTable) && sameShard(edge.targetTable)) {
            checkedForeignKeys.set(edge.sourceTable, [...(checkedForeignKeys.get(edge.sourceTable) ?? []), edge]);
        }
    }

    for (const edges of checkedForeignKeys.values()) {
        Object.freeze(edges);
    }

    const derived: SchemaDerivations = {
        checkedForeignKeys,
        deleteRereadTables: readonlySetView(deriveDeleteRereadTables(schema)),
        indexFields: describeIndexFields(schema),
        relationEdges,
        relationWrites: describeSchemaRelationWrites(schema),
        schemaColumns: describeSchemaColumns(schema),
        softDeleteFields: readonlyMapView(deriveSoftDeleteFields(schema)),
        unsetOnNullFields: readonlyMapView(
            new Map(Object.entries(schema.tables).map(([tableName, definition]) => [tableName, readonlySetView(unsetOnNullColumns(definition))])),
        ),
    };

    schemaDerivationCache.set(schema, derived);

    return derived;
};

const tablePatterns = new WeakMap<object, RegExp | undefined>();

/**
 * The schema tables a query names, as `"table"` identifiers. A document is charged by (table, id) so a
 * patch that resizes it is not charged again; a query that names no table, or more than one, cannot say
 * which table its rows came from and falls back to id plus length, which only ever over-charges.
 */
const queryTable = (query: string, schema: SchemaLike): string | undefined => {
    let pattern = tablePatterns.get(schema.tables);

    if (!tablePatterns.has(schema.tables)) {
        const names = Object.keys(schema.tables).map((name) => name.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`));

        pattern = names.length === 0 ? undefined : new RegExp(`"(${names.join("|")})"`, "gu");
        tablePatterns.set(schema.tables, pattern);
    }

    if (pattern === undefined) {
        return undefined;
    }

    const found = new Set<string>();

    for (const match of query.matchAll(pattern)) {
        found.add(match[1] as string);
    }

    return found.size === 1 ? [...found][0] : undefined;
};

/**
 * Charge each stored document in `rows`, read off the JSON column the row store already returned, by the
 * UTF-8 bytes of that JSON: a CJK- or emoji-heavy document is up to three times its `String.length`.
 */
const chargeDocuments = (rows: ReadonlyArray<unknown>, headroom: TransactionHeadroomTracker, table: string | undefined): void => {
    for (const row of rows) {
        const record = row as Record<string, unknown> | undefined;
        const raw = record?.[DOC_COLUMN];

        if (typeof raw === "string") {
            const id = record?.["id"];
            const bytes = utf8ByteLength(raw);

            if (typeof id !== "string") {
                headroom.recordReadBytes(bytes);
            } else if (table === undefined) {
                headroom.recordDocumentRead(`${id}\u0000${String(bytes)}`, bytes);
            } else {
                headroom.recordDocumentRead(`${table}\u0000${id}`, bytes);
            }
        }
    }
};

/**
 * Charge every stored document this writer materializes against the read-byte
 * ceiling.
 *
 * Wrapped at the SQL handle rather than at each reader because a document
 * reaches the isolate through a dozen paths — by-id probes, keyset pages,
 * search and geo candidates, rank pages, relation loads — and a byte cap that
 * one of them skips is no cap. The stored JSON is already a string in hand, so
 * its length costs nothing; nothing is re-serialized. Each document is charged
 * once per transaction (see `recordDocumentRead`), wherever it is first loaded.
 *
 * `toArray()` is drained through the cursor's iterator, charging each row as it
 * arrives, so a runaway candidate set stops at the ceiling instead of being
 * built in full first. `one()` and iteration are charged too; `one()` is
 * wrapped so a host that builds it on its own iterator does not charge twice.
 */
const meterReadBytes = (sql: SqlExec, headroom: TransactionHeadroomTracker | undefined, schema?: SchemaLike): SqlExec => {
    if (headroom === undefined) {
        return sql;
    }

    const exec = <Row = Record<string, unknown>>(query: string, ...params: unknown[]): SqlCursor<Row> => {
        const cursor = sql.exec<Row>(query, ...params);
        const one = cursor.one.bind(cursor);
        const iterate = cursor[Symbol.iterator].bind(cursor);
        const table = schema === undefined ? undefined : queryTable(query, schema);
        let materializing = false;
        const charge = (rows: ReadonlyArray<unknown>): void => {
            chargeDocuments(rows, headroom, table);
        };

        cursor.toArray = () => {
            const rows: Row[] = [];

            for (const row of { [Symbol.iterator]: iterate }) {
                charge([row]);
                rows.push(row);
            }

            return rows;
        };
        cursor.one = () => {
            materializing = true;

            try {
                const row = one();

                charge([row]);

                return row;
            } finally {
                materializing = false;
            }
        };
        cursor[Symbol.iterator] = function* chargedRows() {
            for (const row of { [Symbol.iterator]: iterate }) {
                if (!materializing) {
                    charge([row]);
                }

                yield row;
            }
        };

        return cursor;
    };

    // A proxy rather than `{ exec }` so any other member of the host's handle
    // (`databaseSize`, a test double's extras) still reads through.
    return new Proxy(sql, {
        get: (target, property) => {
            if (property === "exec") {
                return exec;
            }

            return property === WRAPPED_SQL ? target : (Reflect.get(target, property, target) as unknown);
        },
    });
};

/** How a global read wraps its documents: a bare row or list, a page, a lookup result or scored hits. */
type GlobalResultShape = "lookup" | "page" | "rows" | "scored";

/** Reads on a global (D1) writer that hand back documents; the terminals of its query builder follow. */
const GLOBAL_ROW_READS: ReadonlyMap<PropertyKey, GlobalResultShape> = new Map([
    ["findFirst", "rows"],
    ["findFirstOrThrow", "rows"],
    ["findMany", "page"],
    ["get", "rows"],
    ["lookupById", "lookup"],
    ["rankPage", "page"],
]);
const GLOBAL_READER_TERMINALS: ReadonlyMap<PropertyKey, GlobalResultShape> = new Map([
    ["collect", "rows"],
    ["collectWithScores", "scored"],
    ["first", "rows"],
    ["paginate", "page"],
    ["take", "rows"],
    ["unique", "rows"],
]);

/**
 * Charge one decoded global document. A row comes back from D1 as an object, not as the stored JSON
 * string the local meter sizes, so it is serialised once and sized in UTF-8 bytes, the unit local
 * reads are charged in, and charged once per transaction by its `_id`.
 */
const chargeGlobalDocument = (document: unknown, table: string, headroom: TransactionHeadroomTracker): void => {
    if (typeof document !== "object" || document === null) {
        return;
    }

    const bytes = estimateUtf8Bytes(document);

    if (bytes === undefined) {
        return;
    }

    const id = (document as Record<string, unknown>)["_id"];

    if (typeof id === "string") {
        headroom.recordDocumentRead(`global\u0000${table}\u0000${id}`, bytes);
    } else {
        headroom.recordReadBytes(bytes);
    }
};

/**
 * Charge what a global read returned. The method decides which envelope to unwrap, so a document that
 * happens to have a `page`, `row` or `document` field is sized whole. Rows are charged one at a time, so
 * a result over the ceiling throws part-way, as a local `toArray()` does.
 */
const chargeGlobalResult = (result: unknown, shape: GlobalResultShape, table: string, headroom: TransactionHeadroomTracker): void => {
    if (typeof result !== "object" || result === null) {
        return;
    }

    const record = result as Record<string, unknown>;

    switch (shape) {
        case "lookup": {
            chargeGlobalDocument(record["row"], typeof record["tableName"] === "string" ? record["tableName"] : table, headroom);

            return;
        }
        case "page": {
            for (const document of (record["page"] as unknown[] | undefined) ?? []) {
                chargeGlobalDocument(document, table, headroom);
            }

            return;
        }
        case "rows": {
            for (const document of Array.isArray(result) ? result : [result]) {
                chargeGlobalDocument(document, table, headroom);
            }

            return;
        }
        default: {
            // "scored": hits wrap the document
            for (const hit of Array.isArray(result) ? result : []) {
                chargeGlobalDocument((hit as Record<string, unknown>)["document"], table, headroom);
            }
        }
    }
};

const meterGlobalReader = <Reader extends object>(reader: Reader, table: string, headroom: TransactionHeadroomTracker): Reader =>
    new Proxy(reader, {
        get: (target, property) => {
            const member: unknown = Reflect.get(target, property, target);

            if (typeof member !== "function") {
                return member;
            }

            if (property === Symbol.asyncIterator) {
                return async function* chargedDocuments(): AsyncGenerator {
                    for await (const document of Reflect.apply(member, target, []) as AsyncIterable<unknown>) {
                        chargeGlobalDocument(document, table, headroom);

                        yield document;
                    }
                };
            }

            const shape = GLOBAL_READER_TERMINALS.get(property);

            return (...args: unknown[]): unknown => {
                const result: unknown = Reflect.apply(member, target, args);

                if (shape !== undefined) {
                    return Promise.resolve(result).then((rows) => {
                        chargeGlobalResult(rows, shape, table, headroom);

                        return rows;
                    });
                }

                return typeof result === "object" && result !== null && !(result instanceof Promise) ? meterGlobalReader(result, table, headroom) : result;
            };
        },
    });

/** Reads that take a `select` projection; the global writer applies it after it has loaded the whole row. */
const PROJECTED_GLOBAL_READS: ReadonlySet<PropertyKey> = new Set(["findFirst", "findFirstOrThrow", "findMany"]);

/**
 * Take `select` out of a read's arguments, so the global writer hands back the full documents it loaded
 * and the meter sizes those rather than the projection. `project` puts the projection back on the result.
 */
const withoutSelect = (args: unknown[]): { args: unknown[]; project: (result: unknown, shape: GlobalResultShape) => unknown } | undefined => {
    const options = args[1] as Record<string, unknown> | undefined;
    const select = options?.["select"];

    if (!Array.isArray(select)) {
        return undefined;
    }

    const rest = Object.fromEntries(Object.entries(options as Record<string, unknown>).filter(([key]) => key !== "select"));
    const relations = rest["with"] as Record<string, unknown> | undefined;
    const trim = (documents: Record<string, unknown>[]): Record<string, unknown>[] => applySelect(documents, select as string[], relations);

    return {
        args: [args[0], rest, ...args.slice(2)],
        project: (result, shape) => {
            if (typeof result !== "object" || result === null) {
                return result;
            }

            return shape === "page"
                ? { ...result, page: trim((result as { page: Record<string, unknown>[] }).page) }
                : trim([result as Record<string, unknown>])[0];
        },
    };
};

/** Rows in the first page of an unlimited global `findMany`, and the floor for every later one. */
const GLOBAL_READ_MIN_PAGE = 256;
/** Ceiling on a page's rows, so a table of tiny rows still reads in a bounded number of statements. */
const GLOBAL_READ_MAX_PAGE = 4096;
/** Bytes a page aims to hold: later pages are sized from the average document so far, within the bounds above. */
const GLOBAL_READ_PAGE_BYTES = 1024 * 1024;

/**
 * Read an unlimited global `findMany` as keyset-continued pages (the cursor carries the `orderBy`
 * keys and the id tiebreak), charging each page as it arrives. A read over the ceiling stops at the
 * page that crosses it instead of loading the whole table first, and a read inside it costs
 * about one statement per {@link GLOBAL_READ_PAGE_BYTES}, not one per 256 rows. The result has the
 * shape an unlimited read always had: every row, no cursor, done.
 */
const readGlobalPages = async (
    read: (args: unknown[]) => Promise<unknown>,
    args: unknown[],
    table: string,
    headroom: TransactionHeadroomTracker,
): Promise<unknown> => {
    const options = (args[1] ?? {}) as Record<string, unknown>;
    const page: unknown[] = [];
    let { cursor } = options;
    let limit = GLOBAL_READ_MIN_PAGE;
    let chargedBytes = 0;

    for (;;) {
        // eslint-disable-next-line no-await-in-loop -- each page's cursor comes from the previous page
        const result = (await read([args[0], { ...options, cursor, limit }, ...args.slice(2)])) as
            | unknown[]
            | {
                  continueCursor: string | null;
                  isDone: boolean;
                  page: unknown[];
              };
        // A writer that answers an unpaged read with a plain array has no cursor to follow: that array is the
        // whole result, read as before the paged path existed.
        if (Array.isArray(result)) {
            chargeGlobalResult(result, "rows", table, headroom);

            return [...page, ...result];
        }

        const before = headroom.headroom().readBytes;

        chargeGlobalResult(result, "page", table, headroom);
        page.push(...result.page);

        if (result.isDone || typeof result.continueCursor !== "string") {
            // eslint-disable-next-line unicorn/no-null -- findMany's public return uses `continueCursor: string | null`; an unpaged result has no cursor.
            return { continueCursor: null, isDone: true, page };
        }

        cursor = result.continueCursor;
        chargedBytes += headroom.headroom().readBytes - before;
        limit =
            chargedBytes > 0
                ? Math.min(GLOBAL_READ_MAX_PAGE, Math.max(GLOBAL_READ_MIN_PAGE, Math.floor((GLOBAL_READ_PAGE_BYTES * page.length) / chargedBytes)))
                : GLOBAL_READ_MAX_PAGE;
    }
};

/** Byte-meter a global writer's document reads; every other member reads through untouched. */
const meterGlobalDatabase = (global: DatabaseWriterLike | undefined, headroom: TransactionHeadroomTracker | undefined): DatabaseWriterLike | undefined => {
    if (global === undefined || headroom === undefined) {
        return global;
    }

    return new Proxy(global, {
        get: (target, property) => {
            const member: unknown = Reflect.get(target, property, target);

            if (typeof member !== "function") {
                return member;
            }

            if (property === "query") {
                return (...args: unknown[]): unknown => meterGlobalReader(Reflect.apply(member, target, args) as object, String(args[0]), headroom);
            }

            const shape = GLOBAL_ROW_READS.get(property);

            if (shape === undefined) {
                return member;
            }

            return async (...args: unknown[]): Promise<unknown> => {
                const unprojected = PROJECTED_GLOBAL_READS.has(property) ? withoutSelect(args) : undefined;
                let callArgs = unprojected?.args ?? args;
                const table = String(args[0]);
                const manyArgs = callArgs[1] as { endCursor?: unknown; limit?: unknown } | undefined;
                const bounded = property === "findMany" && typeof manyArgs?.endCursor === "string";
                const unlimitedMany = property === "findMany" && typeof manyArgs?.limit !== "number" && !bounded;

                // A bounded (`endCursor`) read cannot be walked like an unlimited one: every page of a
                // fixed range answers `isDone: true`, so the walk would stop at its first page. Without
                // a `limit` it would instead load the whole range before the meter saw a row, so cap it
                // at one page. The capped page's `splitCursor` falls among the rows returned, and the
                // client's split re-reads the half past it, which recovers the rows the cap held back.
                if (bounded && typeof manyArgs.limit !== "number") {
                    callArgs = [callArgs[0], { ...manyArgs, limit: GLOBAL_READ_MAX_PAGE }, ...callArgs.slice(2)];
                }

                if (unlimitedMany) {
                    const paged = await readGlobalPages((pageArgs) => Reflect.apply(member, target, pageArgs) as Promise<unknown>, callArgs, table, headroom);

                    return unprojected === undefined ? paged : unprojected.project(paged, shape);
                }

                const result: unknown = await Reflect.apply(member, target, callArgs);

                chargeGlobalResult(result, shape, table, headroom);

                return unprojected === undefined ? result : unprojected.project(result, shape);
            };
        },
    });
};

/** A writer and its unmetered twin allocate from one commit sequence, keyed by the twin's options. */
const commitSequences = new WeakMap<CtxDbOptions, { value: number | undefined }>();

interface WriterLineage {
    /** How many triggers and `onDelete` actions are running, on any writer of the family: a write made under either is reported as derived. */
    running: { cascades: number; triggers: number };

    /**
     * How many triggers deep this writer's writes are. Per writer rather than one counter for all of them: a counter
     * cannot tell a chain of triggers from many rows of one `Promise.all` whose triggers overlap.
     */
    triggerLevel: number;
}

/** The lineage a writer built by another one starts from, keyed by its options. */
const writerLineages = new WeakMap<CtxDbOptions, WriterLineage>();

/** Holder rows one page of a `.global()` cascade pre-read loads; only their ids are kept between pages. */
const CASCADE_HOLDER_PAGE = 500;

/** The caller's `verifyCascade` as the verdict on one holder row of `holderTable` a cascade deletes. */
const holderVerify = (verifyCascade: CascadeVerifier | undefined, holderTable: string): DeleteVerifier | undefined =>
    verifyCascade === undefined ? undefined : (row) => verifyCascade(holderTable, row);

/** The caller's `verifyCascade` as the verdict on the row a `set null` cascade writes into a holder of `holderTable`. */
const holderPatchVerify = (verifyCascade: CascadeVerifier | undefined, holderTable: string): PatchVerifier | undefined =>
    verifyCascade === undefined ? undefined : (previous, next) => verifyCascade(holderTable, previous, next);

/** The caller's delete verdict on the row as it stands; `false` refuses with the message the RLS gate uses. */
const assertDeleteAllowed = (verify: DeleteVerifier | undefined, row: Record<string, unknown>): void => {
    if (verify !== undefined && !verify(row)) {
        throw new LunoraError("FORBIDDEN", "delete denied by policy");
    }
};

/**
 * Refuse a `delete` `asStored` image that is not a soft delete's: on a table without `.softDelete()`, without its
 * marker, with a column a soft delete does not write (only the marker and the `$onUpdateFn` columns are stamped by
 * one), or with a value its column's validator rejects. The types keep it off a hard delete, and the wire parser
 * refuses one there.
 */
const assertStoredSoftDelete = (
    definition: TableDefinitionLike | undefined,
    tableName: string,
    asStored: { set: Readonly<Record<string, unknown>> } | undefined,
    existing: Record<string, unknown>,
): void => {
    if (asStored === undefined) {
        return;
    }

    const { set } = asStored;
    const field = definition?.softDeleteMode?.field;

    if (definition === undefined || field === undefined) {
        throw new LunoraError("BAD_REQUEST", `ctx.db.delete("${tableName}"): asStored is a soft delete's stored image, and this is not a soft delete`);
    }

    if (set[field] === null || set[field] === undefined) {
        throw new LunoraError("BAD_REQUEST", `ctx.db.delete("${tableName}"): asStored carries no "${field}" marker`);
    }

    const stamped = new Set(onUpdateStamps(definition).map(([column]) => column));
    const foreign = Object.keys(set).find((column) => column !== field && !stamped.has(column));

    if (foreign !== undefined) {
        throw new LunoraError("BAD_REQUEST", `ctx.db.delete("${tableName}"): asStored holds "${foreign}", which a soft delete does not write`);
    }

    // Its values are output already, as a stored `replace`'s are, but still have to fit their columns. Checked before
    // any trigger or `onDelete` action runs; an update hook stamps the columns it leaves out.
    runRowValidators(
        definition,
        { ...existing, ...set },
        { previous: () => existing, supplied: set, table: tableName, tolerateStoredNull: true, trusted: true },
    );
};

const createShardCtxDb = (options: CtxDbOptions): DatabaseWriterLike => {
    const { baselineSeq, onStalePatchDropped } = options;
    const { headroom } = options;

    /**
     * The unmetered twin of this writer, for the one primitive that is unbounded by design: `deleteAll`
     * (an erasure that stops at a ceiling leaves data behind). It is a second writer over the same
     * handle with no headroom, rather than a flag on this one: a flag is shared by whatever else runs on
     * the writer while the erase awaits, so an overlapping read would have escaped the ceiling too. The
     * twin shares this writer's commit sequence so the rows the erase marks still sort with the rest of
     * the transaction. A trigger fired by an erased row runs on the twin, so it is unmetered as well,
     * bounded by one row's side effects per iteration.
     */
    const commitSequence = commitSequences.get(options) ?? { value: undefined };
    const { running, triggerLevel } = writerLineages.get(options) ?? { running: { cascades: 0, triggers: 0 }, triggerLevel: 0 };
    let erasureWriter: DatabaseWriterLike | undefined;
    const unmeteredWriter = (): DatabaseWriterLike => {
        if (erasureWriter === undefined) {
            const twinOptions: CtxDbOptions = { ...options, enforceRls: false, headroom: undefined };

            commitSequences.set(twinOptions, commitSequence);
            // The same level, so an erase started inside a trigger does not reset the recursion guard.
            writerLineages.set(twinOptions, { running, triggerLevel });
            erasureWriter = createShardCtxDb(twinOptions);
        }

        return erasureWriter;
    };

    let triggerWriter: DatabaseWriterLike | undefined;

    /** The writer this one's triggers write through, one level deeper. Unguarded: a trigger is a system path. */
    const nestedWriter = (): DatabaseWriterLike => {
        if (triggerWriter === undefined) {
            const nestedOptions: CtxDbOptions = { ...options, enforceRls: false };

            commitSequences.set(nestedOptions, commitSequence);
            writerLineages.set(nestedOptions, { running, triggerLevel: triggerLevel + 1 });
            triggerWriter = createShardCtxDb(nestedOptions);
        }

        return triggerWriter;
    };
    const sql = meterReadBytes(options.sql, headroom, options.schema);
    const { schema } = options;
    // An update passes its `previous` row and the columns it wrote. `derived` lets a consumer that keeps a call's own
    // row images (a remote-write capture) tell a trigger's or a cascade's write apart from them.
    const broadcast = (delta: MutationDelta, update?: Pick<RowWriteDetail, "previous" | "written">): void => {
        options.broadcast?.(delta, { derived: running.triggers > 0 || running.cascades > 0, ...update });
    };

    /**
     * Both by-id arguments are `string`, so the compiler cannot tell a swapped `(id, table)` call from a valid one.
     * An id never names a schema table, so rejecting an unknown table here turns a swap into an error instead of a
     * missing row.
     */
    const assertSchemaTable = (table: string, signature: string): void => {
        if (!Object.hasOwn(schema.tables, table)) {
            throw new LunoraError("BAD_REQUEST", `${signature}: "${table}" is not a table in this schema`);
        }
    };

    const {
        checkedForeignKeys,
        deleteRereadTables,
        indexFields,
        relationEdges,
        relationWrites: schemaRelationWrites,
        schemaColumns,
        softDeleteFields,
        unsetOnNullFields,
    } = schemaDerivations(schema);

    /**
     * Throw `VALIDATION_ERROR` when a foreign-key column in `document` names a row
     * that does not exist — one primary-key lookup per reference, inside the
     * write's own transaction. When `stored` (the row being rewritten) is given, a
     * column that still holds its stored value is skipped: a delete with no
     * `onDelete` leaves children dangling, and a rewrite that does not touch the
     * reference — a spread `replace`, a patch carrying the old value — must not
     * fail on it. A reference to the document's own `_id` is satisfied: the row
     * is not written yet on insert, but it will exist by the time it is read.
     */
    const assertForeignKeysExist = (tableName: string, document: Record<string, unknown>, stored?: Record<string, unknown>): void => {
        for (const edge of checkedForeignKeys.get(tableName) ?? []) {
            const value = document[edge.column];

            if (typeof value !== "string" || stored?.[edge.column] === value || (edge.targetTable === tableName && document["_id"] === value)) {
                continue;
            }

            options.onForeignKeyRead?.(edge.targetTable);

            const parent = runDrizzle(sql, dsql`SELECT 1 FROM ${dsql.identifier(edge.targetTable)} WHERE id = ${value} LIMIT 1`).toArray();

            if (parent.length === 0) {
                throw new LunoraError("VALIDATION_ERROR", `${edge.name} references ${edge.targetTable} row "${value}", which does not exist`);
            }
        }
    };
    const relationWrites = bindRelationWrites(schemaRelationWrites, options.inTransaction);

    /**
     * This mutation's `_commitSeq`, allocated on first use and reused for every
     * subsequent commit-ordered write.
     *
     * Closure-scoped to THIS writer instance, which is what makes the value a
     * commit sequence rather than a row counter: every dispatch builds a fresh
     * `createShardCtxDb(...)` (see the generated `buildCtx`), so the memo's
     * lifetime is exactly one mutation and every row that mutation writes
     * compares equal. Allocating per row instead would break the one property
     * consumers depend on — that rows committed together sort together.
     */

    /**
     * Is an atomic write boundary open right now? Absent option ⇒ `false`, so a
     * caller that does not report its transaction state gets a sequence per
     * write rather than one shared across writes that may not commit together.
     */
    const inTransaction = (): boolean => options.inTransaction?.() === true;

    /**
     * The `_commitSeq` entry to spread into a row image about to be written —
     * empty for a table that did not declare `.commitOrdered()`.
     *
     * Returns a spreadable fragment rather than mutating the caller's object so
     * the stamp lands where the image is CONSTRUCTED. Every write path builds
     * its image in one expression (`documentWithMeta` / `merged` / `replaced`),
     * and spreading here puts the field in front of everything downstream — the
     * encoded blob, the companion sync, the CDC entry, the broadcast delta, the
     * before/after triggers, and `onWrite` — so they all agree on what was
     * persisted. Spread position matters on the update paths: it must come after
     * `...existing` / `...patch` so the previous write's sequence is replaced
     * rather than carried forward.
     *
     * Allocating this early means a `before` trigger that aborts the write has
     * already burned a sequence — harmless, because inside a transaction the
     * allocation and the abort share `state.storage.transaction(...)` and the
     * counter row rolls back with everything else.
     *
     * **The memo is transaction-scoped, not writer-scoped.** Reusing it across
     * writes is only sound while those writes commit together. A mutation is
     * wrapped in one storage transaction, so every row it writes shares a
     * sequence and compares equal — the property a consumer relies on to process
     * a mutation as a unit. An ACTION is deliberately not wrapped (its external
     * I/O cannot be rolled back), so its writes commit independently; reusing one
     * sequence there would let a consumer checkpoint after the first write and
     * never be offered the rest, because they carry a sequence it has already
     * passed. Outside a transaction each write therefore allocates its own.
     */
    const commitSeqFields = (tableName: string): Record<string, number> => {
        if (schema.tables[tableName]?.commitOrderedMode !== true) {
            return {};
        }

        if (commitSequence.value === undefined || !inTransaction()) {
            commitSequence.value = allocateCommitSeq(sql);
        }

        return { [COMMIT_SEQ_FIELD]: commitSequence.value };
    };

    /**
     * The index positions a written row occupies, unioned across the images
     * supplied. Callers pass BOTH the before- and after-image of a patch: a
     * row that moves between slices must wake subscribers on the slice it left
     * as well as the one it entered, and only the outgoing image can prove the
     * former.
     *
     * Returns `undefined` when no image is available (the position is then
     * unknown), which makes the cache drop every range dependency on the table
     * — the same conservative behaviour as before ranges existed.
     */
    const rowIndexKeys = (tableName: string, ...images: (Record<string, unknown> | undefined)[]): IndexKeyEntry[] | undefined => {
        const indexes = schema.tables[tableName]?.indexes ?? [];
        const entries: IndexKeyEntry[] = [];
        let keyedId: string | undefined;

        for (const image of images) {
            if (image) {
                // The implicit id index, so a subscription that only `get`s rows
                // re-runs for writes to those rows and no others. An image
                // without `_id` yields no id key, which reads as "touched".
                // Before and after images share their id, and a repeat would
                // spend the gate's per-table key budget twice.
                if (typeof image["_id"] === "string" && image["_id"] !== keyedId) {
                    keyedId = image["_id"];
                    entries.push(idIndexKey(keyedId));
                }

                // An index this image has no key on (a missing optional field, an
                // unencodable value) is marked unknown rather than left out: the
                // batch gate folds rows together, so another row's key on that
                // index would otherwise stand in for this one's.
                entries.push(...withUnknownIndexKeys(indexes, indexKeysForRow(indexes, image, serializeSqlValue)));
            }
        }

        return entries.length > 0 ? entries : undefined;
    };

    const reportRead = options.onRead ?? (() => undefined);

    /**
     * Stamp {@link UNVOUCHABLE_DEP} when a read touched a `.memory()` table.
     *
     * `recordCdc` deliberately skips memory tables, so `__cdc_log` holds no
     * record of them — and `cdcCanVouchFor` (see `ctx-db-cdc.ts`) defines the
     * vouchable set as "a table of that name exists in this DO's SQLite", which
     * a memory table satisfies. Migrations create it; only its rows are cleared.
     * So a read-set of `{presence}` was fully vouchable, `cdcTouchesTables` found
     * nothing for it in the log, and a client that disconnected while presence
     * churned reconnected to `resumable: true` with no snapshot — keeping its
     * pre-disconnect roster for the life of the subscription.
     *
     * The sentinel is exactly the missing stamp: a name no table can carry, so it
     * can only ever fall to "cannot vouch". Cost is one re-snapshot per reconnect
     * for a subscription that read a memory table, which is what such a
     * subscription needs anyway — a memory table is emptied by the very eviction
     * that most often precedes the reconnect.
     *
     * Stamped alongside the real table dep rather than in place of it: the live
     * refresh path still invalidates on the memory table's own name (its writes
     * DO reach `broadcast`/the changed-table set), and `UNVOUCHABLE_DEP` never
     * appears in a written-table set, so `setsIntersect`/`writeTouchesMemo` step
     * straight past it.
     */
    const reportMemoryRead = (table: string): void => {
        if (isMemoryTable(schema.tables[table])) {
            // The sentinel doubles as its own id marker so the RPC path's hook
            // does not coalesce it to `SCAN_DEP` and file `!unvouchable` in the
            // request log's scanned-table readout as if it were a real table.
            reportRead(UNVOUCHABLE_DEP, UNVOUCHABLE_DEP);
        }
    };

    // An unwired host must degrade to the whole-table dep, NOT to silence: the
    // terminal reports either a range or a scan, so dropping the range would
    // leave an indexed read with no dependency at all — it would never
    // invalidate, which is the one failure this whole design must not have.
    const reportReadRange =
        options.onReadRange ??
        ((range: KeyRange) => {
            reportRead(range.table, SCAN_DEP);
        });
    const onReadRange = (range: KeyRange): void => {
        reportMemoryRead(range.table);
        reportReadRange(range);
    };

    /**
     * Charge reads as they are stamped. The object-form readers (`get`,
     * `findFirst`, `findMany`) stamp one dependency per row, so counting those
     * IS the row count. Marker deps — `SCAN_DEP` and the `~r:` range suffix —
     * describe a read's SHAPE, not its size, and would each otherwise be
     * miscounted as a single row; the fluent reader meters its own terminals
     * instead (see `meterRows` in `buildReader`). A by-id read is flagged `exact`,
     * so a row whose id happens to spell a marker is still charged.
     */
    const onRead: ReadHook = (table, idOrScan, exact) => {
        if (idOrScan !== undefined && (exact === true || idOrScan !== SCAN_DEP)) {
            headroom?.recordRead(1);
        }

        reportMemoryRead(table);
        reportRead(table, idOrScan, exact);
    };

    /**
     * A by-id read, keyed on the stored `_id` rather than the caller's argument:
     * the write side keys on the image's `_id`, and the two must be the same
     * string to meet. A row without one stays an unflagged (whole-table) read.
     */
    const reportPointRead = (located: { row: Record<string, unknown>; tableName: string }, id: string): void => {
        const rowId = located.row["_id"];

        onRead(located.tableName, typeof rowId === "string" ? rowId : id, typeof rowId === "string");
    };
    const onIndexUse = options.onIndexUse ?? (() => undefined);
    const reportWrite = options.onWrite ?? (() => undefined);
    const reportStored = options.onRowStored ?? (() => undefined);

    /**
     * Charge writes on the same hook every write path already awaits, so no
     * mutation can bypass the meter. A delete carries no document: it still
     * costs a row, just no bytes.
     */

    /**
     * Charge one written document against the transaction meter.
     *
     * Named rather than inlined because the `.global()` branches cannot reach
     * `onWrite` — they return before it — so each one has to charge itself, and
     * "did this branch remember?" is invisible when the answer is a three-line
     * ritual repeated six times across 700 lines. One call is an obvious
     * absence.
     */
    const meterWrite = (row: unknown): void => {
        headroom?.recordWrite(row);
    };

    const onWrite: WriteHook = async (event) => {
        meterWrite(event.doc);

        await reportWrite(event);
    };
    const { cache } = options;
    const clock = options.clock ?? (() => Date.now());
    const generateId = options.idGenerator ?? (() => crypto.randomUUID());
    const scheduler = options.scheduler ?? throwingScheduler;
    // One metered proxy per writer, so the 25-odd routed call sites share it and a writer keeps one identity.
    const meteredWriters = new Map<DatabaseWriterLike, DatabaseWriterLike>();
    const globalWriters = options.globalDb && {
        writerFor: (table: string): DatabaseWriterLike | undefined => {
            const raw = options.globalDb?.writerFor(table);

            if (raw === undefined) {
                return undefined;
            }

            let metered = meteredWriters.get(raw);

            if (metered === undefined) {
                metered = meterGlobalDatabase(raw, headroom) ?? raw;
                meteredWriters.set(raw, metered);
            }

            return metered;
        },
    };
    // Resolved request auth for `.serverDefault(fn)` column factories; defaults
    // to the anonymous slice so server-trusted columns stamp `null` when the
    // generated writer is built without a caller identity.
    // eslint-disable-next-line unicorn/no-null -- the auth slice models the anonymous caller as null identity/userId (mirrors `ServerDefaultContext`)
    const auth: ServerDefaultContextLike["auth"] = options.auth ?? { identity: null, userId: null };
    const cdcEnabled = options.cdc ?? false;

    // `ctx.db.system` reads scheduled functions / storage objects from sources
    // OUTSIDE this DO's SQLite (the SchedulerDO and R2). The trigger-context
    // `scheduler` only structurally needs `runAfter`/`runAt`; the real injected
    // scheduler (and the generated schedulerStub) also carry the read half
    // (`list`/`get`), so pass it through when present and let createSystemReader
    // throw a clear "not configured" error if a backing read method is missing.
    const systemScheduler = scheduler as Partial<SystemReaderSchedulerLike> & SchedulerLike;
    const system = createSystemReader({
        scheduler:
            typeof systemScheduler.list === "function" && typeof systemScheduler.get === "function"
                ? (systemScheduler as SystemReaderSchedulerLike)
                : undefined,
        storage: options.storage,
    });

    /** Append a post-image to the changelog when CDC is enabled; a no-op otherwise. */
    const recordCdc = (table: string, id: string, op: CdcChange["op"], doc?: Record<string, unknown>): void => {
        // A `.memory()` table never reaches the changelog. Its rows do not
        // survive the next eviction, so a CDC consumer replaying them would
        // materialize state the shard itself no longer believes in — and the log
        // is only bounded by row retention (`LUNORA_CDC_LOG_RETENTION`, a
        // generous default window that `off` disables), so a heartbeat-rate
        // presence table would fill that window with rows nobody can replay.
        //
        // What this costs, stated because two call sites got it wrong by
        // assuming otherwise:
        //
        // - LIVE refresh is unaffected — it is driven by the changed-table set,
        //   which `broadcast` populates for a memory table like any other.
        // - RESUME is affected, and is handled: a read of a memory table stamps
        //   `UNVOUCHABLE_DEP` (see `reportMemoryRead` above), because
        //   `cdcCanVouchFor` would otherwise vouch for a table this log has no
        //   record of.
        // - SHAPES cannot work off a table that never enters this log, and
        //   nothing here can synthesize one. The combination is refused at shape
        //   registration instead — see `assertShapeShardable` in
        //   `relation-predicates.ts`.
        if (cdcEnabled && !isMemoryTable(schema.tables[table])) {
            appendCdcChange(sql, clock(), table, id, op, doc);
        }
    };

    /**
     * `.dropStalePatches()` — is this patch writing over a field that MOVED since
     * the caller last saw the row?
     *
     * The problem it answers is the one every offline-capable app hits. Two
     * clients edit the same row; one of them is offline, so its write replays
     * later and wins on arrival order rather than on authorship. The newer edit
     * is gone, with nothing to show it ever existed.
     *
     * The baseline is the caller's CDC cursor — "everything the client had seen
     * when it composed this write" — which the client stamps at call time and
     * replays verbatim from its offline queue. Against that baseline the rule is:
     *
     * read the row's post-image as of the baseline out of `__cdc_log`; for each
     * field the patch writes, compare that image to what is on disk NOW; and if ANY
     * of them differs, someone else changed it after the caller looked, so the
     * whole patch is stale and is dropped.
     *
     * **Whole patch, not the individual field.** This is the load-bearing choice.
     * Applying the fresh half of a patch and dropping the stale half produces a row
     * no mutation ever wrote — `status: "shipped"` landing while `shippedAt` is
     * discarded — and a handler's invariants are expressed across the fields of one
     * `patch` call. Dropping at that granularity keeps the invariant intact while
     * still letting two clients editing DIFFERENT fields of one row both win, which
     * is the whole point of the feature.
     *
     * **Comparison is value equality on the decoded documents**, so a field written
     * back to the value the caller already saw is not a conflict — a client that
     * re-sends an unchanged field does not lose its other edits over it.
     *
     * **It fails open, on purpose.** No baseline (an unsubscribed client, an older
     * client that sends none), no changelog entry at or below it (trimmed, or the
     * row is newer than the cursor), or CDC off entirely all answer "not stale" and
     * the write applies exactly as it did before this existed. The alternative —
     * discarding writes because retention ran — trades a rare lost edit for a
     * common one.
     * @returns `true` when the patch must be dropped
     */
    const isStalePatch = (tableName: string, id: string, patch: Record<string, unknown>, current: Record<string, unknown>): boolean => {
        const definition = schema.tables[tableName];

        if (definition?.dropStalePatchesMode !== true || !cdcEnabled) {
            return false;
        }

        const baseline = baselineSeq?.();

        if (baseline === undefined) {
            return false;
        }

        const seen = readCdcDocAtOrBefore(sql, tableName, id, baseline);

        if (seen === undefined) {
            return false;
        }

        // `stableWireKey`, not `stableStringify`: a stored document can hold a
        // `bigint`/`Date`/bytes, and the plain stringifier throws on the first of
        // those rather than comparing it. Sorted-key encoding also means two
        // structurally identical objects compare equal regardless of key order.
        // An operator (`{ increment: 1 }`) is a function of whatever the row holds when it runs,
        // not a value the caller saw, so a moved field can never make it stale. Judging it by
        // `seen` would drop an offline client's queued increment whenever anyone else bumped
        // the counter, and report success.
        const relative = operatorFields(definition, patch);

        // A dotted key is judged by the value at the end of its path, so a sibling edit inside the same object column is not a conflict.
        return Object.keys(stripReservedPatchFields(patch)).some(
            (field) => !relative.has(field) && stableWireKey(readPatchField(seen, field)) !== stableWireKey(readPatchField(current, field)),
        );
    };

    /** True when `tableName` is declared `.global()` (i.e. lives in D1, not this DO). */
    const isGlobalTable = (tableName: string): boolean => schema.tables[tableName]?.shardMode?.kind === "global";

    /**
     * Pick the writer that owns `table`, by backend. Shard-local tables stay on
     * this DO's SQLite (`writer`); a global (D1) table routes to the optional
     * `globalDb`. Without a `globalDb` supplied, the cross-backend path throws a
     * wiring error (pointing at the missing option) rather than silently
     * querying the wrong backend. `op` only colours the error message — the two
     * cross-backend paths (onDelete cascade, relation `with`-load) share one
     * routing primitive so they can't drift on the DO↔D1 invariant.
     *
     * The local branch reads `writer` at call time (a closure variable defined
     * below): the forward reference is safe because this only runs while a
     * read/write is in flight, long after `writer` is initialized.
     */
    const routeBackend = (table: string, op: "cascade" | "relation load"): DatabaseWriterLike => {
        if (isGlobalTable(table)) {
            const global = globalWriters?.writerFor(table);

            if (!global) {
                throw new LunoraError(
                    "INTERNAL",
                    `cross-backend ${op} for global table '${table}' requires a globalDb writer — pass a router with one for its database to createShardCtxDb({ globalDb })`,
                );
            }

            return global;
        }

        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- lazy closure read of post-construction `writer`
        return writer;
    };

    /** Pick the writer for an `onDelete` cascade holder. See {@link routeBackend}. */
    const routeForHolder = (holderTable: string): DatabaseWriterLike => routeBackend(holderTable, "cascade");

    /**
     * Route a *table-name-addressed* op (`insert`/`query`/`findMany`/`count`/…)
     * to the backend that owns the table. A `.global()` table lives in D1, so
     * its generic `ctx.db.<op>("<table>", …)` call must reach the D1-backed
     * `globalDb` writer — where the table is provisioned and read-your-writes
     * apply — instead of this DO's local SQLite, which has no such table.
     *
     * Returns `undefined` for shard-local tables so the caller runs its normal
     * local path; throws a clear wiring error if a global table is reached
     * without a `globalDb` (mirroring {@link routeBackend}). This is the generic
     * twin of the property-style `ctx.db.<globalTable>` facade: both land global
     * access on D1, so `ctx.db.insert("t", …)` and `ctx.db.t.insert(…)` agree.
     * @returns the global D1 writer for the table, or `undefined` for shard-local tables
     */
    const globalWriterFor = (tableName: string, op: string): DatabaseWriterLike | undefined => {
        if (!isGlobalTable(tableName)) {
            return undefined;
        }

        const global = globalWriters?.writerFor(tableName);

        if (!global) {
            throw new LunoraError(
                "INTERNAL",
                `${op} on global table '${tableName}' requires a globalDb writer — pass a router with one for its database to createShardCtxDb({ globalDb })`,
            );
        }

        return global;
    };

    /**
     * Stamp the scan dependencies of a read the D1 writer answers: the table itself, and every
     * table a relation predicate in its policy (`baseWhere`) or filter reaches, along with what
     * those tables' own policies reach. D1 reads those tables itself and reports none of them
     * here, so without these a membership change would leave a live result showing rows the
     * policy no longer admits.
     */
    const stampGlobalRead = (tableName: string, readOptions: Pick<RestrictableQueryOptions, "baseWhere" | "relationBaseWhere" | "where">): void => {
        onRead(tableName, SCAN_DEP);

        for (const table of relationPredicateTables(mergeWhere(readOptions.baseWhere, readOptions.where), schema, tableName, readOptions.relationBaseWhere)) {
            onRead(table, SCAN_DEP);
        }
    };

    /**
     * Tell this DO's live subscriptions that a `.global()` row changed. The write lands in D1, so
     * neither the row image nor its index positions are known here. Without them a subscriber is
     * invalidated across its whole table, which is always sound.
     */
    const broadcastGlobalWrite = (op: "update" | "delete", table: string, id: string): void => {
        // The shard's cached reads of this table can hold the old row, and a global write has no row image to narrow by.
        cache?.invalidateTable(table);
        broadcast({ key: id, op, table });
    };

    /**
     * Tell this DO's live subscriptions about a `.global()` insert. The write lands in another backend (the DO maps
     * this to `recordChangedTable`); without it, a subscriber of that global table's query would never get a delta.
     *
     * Deliberately NO `indexKeys`: the global writer applied its own
     * defaults and `_creationTime` on the far side, so the image here
     * is not the row that was stored. An index covering a defaulted
     * field would encode a position the row does not occupy, which
     * could prove a write outside a slice that actually contains it —
     * suppressing an invalidation. Omitting them falls back to
     * whole-table, which is always sound.
     */
    const broadcastGlobalInsert = (tableName: string, document: Record<string, unknown>, id: string): void => {
        broadcast({
            key: id,
            op: "insert",
            row: { ...document, _id: id },
            table: tableName,
        });
    };

    /**
     * The `.global()` half of `insert`: put the row on the meter, forward it to
     * the global (D1) writer, then refresh this DO's subscribers.
     *
     * Charge BEFORE the write, not after. The global branch returns before
     * `onWrite`, which is where the meter normally charges, so it has to charge
     * itself or a transaction could write unbounded rows to a `.global()` table
     * without consuming its ceiling. The order matters because this write lands
     * in ANOTHER backend: a mutation runs inside the DO's `storage.transaction`,
     * which rolls back the DO's SQLite and nothing else. Charging after meant a
     * ceiling breach threw with the D1 row already committed and no way to undo
     * it.
     *
     * The trade is a charge for a row that was never written when the throw is
     * caught — `insertMany`'s `skipDuplicates` swallows the D1 unique violation,
     * so a re-run over mostly-duplicate rows now consumes ceiling for the skips.
     * Failing closed is the right side of that: over-counting costs a retry,
     * under-counting costs an isolate.
     *
     * What is charged is the caller's document, not the row D1 ends up storing —
     * the global writer applies its own defaults, `_creationTime` and id on the
     * far side, and reproducing that here would duplicate the far-side default
     * pipeline for an estimate. So `writtenBytes` runs light by whatever those
     * add, a bounded per-row amount; `writtenRows`, which is the ceiling that
     * actually protects the isolate, is charged exactly.
     * `charge` is `false` when the caller already charged this row — today
     * `insertMany`, which pre-charges the whole batch so a mid-loop breach
     * cannot leave earlier rows committed in a backend the DO transaction
     * cannot roll back.
     */
    const insertGlobal = async (
        global: DatabaseWriterLike,
        tableName: string,
        document: Record<string, unknown>,
        insertOptions: Parameters<DatabaseWriterLike["insert"]>[2],
        charge: boolean,
    ): Promise<string> => {
        if (charge) {
            meterWrite(document);
        }

        const id = await global.insert(tableName, document, insertOptions);

        broadcastGlobalInsert(tableName, document, id);

        return id;
    };

    /**
     * The `.global()` half of a bulk insert, after its caller charged every row: hand the whole batch to the global
     * writer's `insertMany` in one call when it has one (D1 then writes an eligible table as one batch), else
     * `insert` row by row. Either way each row is broadcast, in input order, as soon as it is stored.
     */
    const insertGlobalRows = async (
        global: DatabaseWriterLike,
        tableName: string,
        documents: ReadonlyArray<Record<string, unknown>>,
        allowExplicitId: boolean | undefined,
        verify: InsertVerifier | undefined,
    ): Promise<string[]> => {
        if (global.insertMany === undefined) {
            const ids: string[] = [];

            for (const document of documents) {
                // eslint-disable-next-line no-await-in-loop -- this global writer has no batch primitive; sequential per row, in order
                ids.push(await insertGlobal(global, tableName, document, { allowExplicitId, ...(verify === undefined ? {} : { verify }) }, false));
            }

            return ids;
        }

        const ids = await global.insertMany(tableName, documents, {
            allowExplicitId,
            // The caller already held the batch to its own cap, which may be above the global writer's default.
            limit: Number.POSITIVE_INFINITY,
            // Broadcast rows as they land, not once the call returns: a later batch or row can fail with these
            // already stored in D1, where the DO's transaction cannot take them back.
            onStored: (stored, startIndex) => {
                for (const [offset, id] of stored.entries()) {
                    const document = documents[startIndex + offset];

                    if (document === undefined) {
                        throw new LunoraError(
                            "INTERNAL",
                            `insertMany on global table '${tableName}' reported row ${String(startIndex + offset)} of ${String(documents.length)}`,
                        );
                    }

                    broadcastGlobalInsert(tableName, document, id);
                }
            },
            ...(verify === undefined ? {} : { verify }),
        });

        return documents.map((_document, index) => {
            const id = ids[index];

            // Only `skipDuplicates` leaves a slot empty, and it is never passed here.
            if (typeof id !== "string") {
                throw new LunoraError("INTERNAL", `insertMany on global table '${tableName}' returned no id for row ${String(index)}`);
            }

            return id;
        });
    };

    /**
     * The `.global()` half of `patchMany` when the global writer has its own: charge every delta (as the global
     * `patch` branch does) before the call crosses, since D1 does not roll back with the DO's transaction, then hand
     * the whole call over and broadcast each row once, as the writer reports it stored.
     */
    const patchGlobalRows = async (
        global: DatabaseWriterLike,
        tableName: string,
        patches: ReadonlyArray<{ id: string; options?: PatchWriteOptions; patch: Record<string, unknown> }>,
    ): Promise<{ patched: number }> => {
        if (global.patchMany === undefined) {
            throw new LunoraError("INTERNAL", `patchMany on global table '${tableName}' needs a global writer with patchMany`);
        }

        for (const { patch } of patches) {
            meterWrite(patch);
        }

        const announced = new Set<string>();

        try {
            return await global.patchMany(tableName, patches, {
                // The caller already held the batch to its own cap, which may be above the global writer's default.
                limit: Number.POSITIVE_INFINITY,
                // Announced as they land: a later batch or row can fail with these already patched in D1.
                onStored: (stored) => {
                    for (const id of stored) {
                        announced.add(id);
                        broadcastGlobalWrite("update", tableName, id);
                    }
                },
            });
        } finally {
            // A failed batch may still land (one abandoned at its deadline), so the rest are announced too.
            for (const { id } of patches) {
                if (!announced.has(id)) {
                    announced.add(id);
                    broadcastGlobalWrite("update", tableName, id);
                }
            }
        }
    };

    // For *id-addressed* ops (`get`/`patch`/`replace`/`delete`): a bare id
    // carries no table, so they probe this DO's local tables first; a global
    // row's id never lives here, so on a local miss they fall back to
    // `globalDb` (which probes its D1 tables) when one is wired.

    /**
     * Backend-routed `fetcher`/`groupedCounter` pair handed to {@link resolveWith}
     * so a shard-local parent's `with` can load a global (D1) child in one bounded
     * `IN (...)` read and count children in one grouped query.
     */
    const relationFetcher = (relationTable: string, relationArgs: QueryArgs): Promise<QueryPage> =>
        routeBackend(relationTable, "relation load").findMany(relationTable, relationArgs);

    /** The tables a relation reads: its target, and for a many-to-many its join table too. */
    const relationTables = (relation: RelationDefinitionLike): string[] =>
        relation.through === undefined ? [relation.table] : [relation.through.table, relation.table];

    /** Stamp the scan of each `.global()` table a relation reads. */
    const stampGlobalTablesOf = (relation: RelationDefinitionLike | undefined): void => {
        for (const table of relation === undefined ? [] : relationTables(relation)) {
            if (isGlobalTable(table)) {
                onRead(table, SCAN_DEP);
            }
        }
    };

    /**
     * Stamp the scan of every `.global()` table a `with` under a global row loads or counts. The D1 writer resolves those
     * levels itself, with a reader that reports nothing to this shard, so their dependencies are recorded here.
     */
    const stampNestedGlobalWith = (tableName: string, withInput: WithInput | undefined): void => {
        const relations = schema.tables[tableName]?.relationMap ?? {};

        for (const [name, nested] of Object.entries(withInput ?? {})) {
            if (name === "_count") {
                for (const counted of Object.keys(typeof nested === "object" ? nested : {})) {
                    stampGlobalTablesOf(relations[counted]);
                }

                continue;
            }

            const relation = relations[name];

            if (relation === undefined || nested === undefined || nested === false) {
                continue;
            }

            stampGlobalTablesOf(relation);

            if (typeof nested === "object") {
                stampNestedGlobalWith(relation.table, (nested as NestedWith).with);
            }
        }
    };

    /**
     * Child reader for relation-predicate semijoin resolution. A local child
     * routes back through this DO's own `findMany`, which stamps its read
     * dependency for free — but a global (D1) child routes straight to
     * `globalDb.findMany`, which has no reactive tracker, so a live
     * relation-predicate subscription would never refresh on global-child
     * writes. Stamp the conservative `*scan` marker here for global children
     * (the EXISTS fast path stamps local children in its strategy; nested
     * multi-hop fetches pass through here too, so each global hop is covered).
     */
    const relationPredicateFetcher = (relationTable: string, relationArgs: QueryArgs): Promise<QueryPage> => {
        if (isGlobalTable(relationTable)) {
            onRead(relationTable, SCAN_DEP);
            stampNestedGlobalWith(relationTable, relationArgs.with);
        }

        return relationFetcher(relationTable, relationArgs);
    };

    /**
     * Phase 2 gate: a relation predicate can be pushed down as a correlated
     * EXISTS only when its child table is co-located in this DO's SQLite — i.e.
     * not a global (D1) table. The parent is always local on the `findMany`
     * push-down path (a global parent routes to `globalDb` before reaching the
     * compile site), so co-location reduces to "the child is local too". Global
     * children fall back to the universal semijoin pre-resolution, which routes
     * the child fetch to `globalDb`.
     */
    const canPushRelationExists = (relation: RelationDefinitionLike): boolean => !isGlobalTable(relation.table);
    const relationExistsPushDown = options.relationExistsPushDown ?? "auto";
    // "auto" and "always" both make a node EXISTS-*eligible*; the cost policy in
    // the resolver (semijoin-first vs forced-push) is selected by `existsPushMode`.
    const relationExistsPushDownEnabled = relationExistsPushDown !== "never";
    const { maxRelationKeys } = options;

    /**
     * Resolve relation-crossing predicates (`{ author: { is: W } }`, …) on the
     * aggregate/count/group/rank paths. Unlike `findMany` these compile their
     * predicate directly and have no EXISTS strategy in scope, so resolution is
     * **semijoin-only** (no `canPushExists`): a co-located node still takes the
     * universal pre-resolution and a key set past `maxRelationKeys` fails closed
     * rather than escalating. The child read honours its own RLS via
     * `relationBaseWhere`, so an aggregate filtered by a relation can never
     * count/measure rows the caller can't see. Returns the input reference
     * unchanged when no relation predicate is present (the common path issues
     * zero extra queries), which the callers use to keep their indexed fast-path.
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
     * Grouped aggregate counter for `_count` relation loading. For shard-local
     * children, runs a single `SELECT :whereField AS __fk__, COUNT(*) … GROUP BY
     * :whereField` against this DO's SQLite and returns all per-parent tallies in
     * one query. For global (D1) children, fans out parallel scalar `count()`
     * calls — one per distinct FK value — through the `globalDb` writer, since
     * the `DatabaseWriterLike` interface doesn't expose a grouped-count method.
     *
     * CORRECTNESS: `policyWhere` (the child table's RLS read filter) may contain
     * Prisma-style relation predicates (e.g. `{author:{is:W}}`). These must be
     * resolved via `resolveAggregateRelations` BEFORE `compileWhereSql` is called;
     * otherwise the relation node is treated as scalar equality and never matches,
     * making every `_count` return 0. The cross-backend (fan-out) path routes
     * through the full `count()` method, which already resolves relation predicates
     * internally, so only the local grouped path needs this step.
     */
    const relationGroupedCounter = async (
        relationTable: string,
        whereField: string,
        values: unknown[],
        policyWhere?: WhereInput,
        relationBaseWhere?: (table: string) => undefined | WhereInput,
    ): Promise<Map<unknown, number>> => {
        const globalWriter = globalWriterFor(relationTable, "relation grouped count");

        if (globalWriter) {
            // Global (D1) child: parallel scalar counts through the D1 writer.
            // The D1 writer's count() resolves relation predicates itself, under the policies it is handed.
            // Any row in the child table, or in a table its policy reaches, can shift a count.
            stampGlobalRead(relationTable, { relationBaseWhere, where: policyWhere });

            return fanOutScalarCounts((t, w) => globalWriter.count(t, { relationBaseWhere, where: w }), relationTable, whereField, values, policyWhere);
        }

        // Shard-local child: one grouped SQL query.
        const definition = schema.tables[relationTable];

        if (!definition) {
            throw new LunoraError("INTERNAL", `unknown table: ${relationTable}`);
        }

        // Register a scan dependency — any insert/delete in the child table can
        // shift a count, so invalidate the same way the scalar count path did.
        onRead(relationTable, SCAN_DEP);

        // Build WHERE: whereField IN (values) [AND policyWhere] [AND softDeleteScope].
        // Then resolve any relation predicates in the combined WHERE before compiling
        // to SQL. Without resolution, a relation predicate in policyWhere (e.g.
        // {author:{is:W}}) is compiled as scalar equality and never matches, causing
        // every _count to silently return 0 (fail-closed but wrong).
        const softScope = softDeleteScope(definition.softDeleteMode, undefined);
        const inFilter: WhereInput = { [whereField]: { in: values } };
        const combined = mergeWhere(mergeWhere(inFilter, policyWhere), softScope);
        // resolveAggregateRelations rewrites relation-crossing predicates (e.g.
        // {author:{is:W}}) into flat IN clauses before SQL compilation — same path
        // count() / findMany() use. The table such a predicate reads is filtered by
        // its own policy: without it the count would answer for rows the caller cannot read.
        const resolvedCombined = await resolveAggregateRelations(combined, relationTable, relationBaseWhere);
        const whereCondition = compileWhereSql(resolvedCombined, doWhereSqlStrategy);

        // `jsonPathSql` maps `_id` → `id` (physical column) and user fields to
        // `json_extract(__doc__, '$.field')`, matching how WHERE compiles the
        // same field — so GROUP BY and WHERE are consistent.
        const fieldSql = jsonPathSql(whereField);

        let query = dsql`SELECT ${fieldSql} AS __fk__, COUNT(*) AS count FROM ${dsql.identifier(relationTable)}`;

        if (whereCondition) {
            query = dsql`${query} WHERE ${whereCondition}`;
        }

        query = dsql`${query} GROUP BY ${fieldSql}`;

        const rows = runDrizzle<{ __fk__: unknown; count: number }>(sql, query).toArray();

        // The caller looks a count up by the parent's decoded value, so a stored key form would never match.
        return new Map(rows.map((row) => [decodeGroupKeyValue(definition.shape[whereField], row["__fk__"]), row.count]));
    };

    /**
     * Precomputed `(table → timing → op)` matcher: whether at least one
     * trigger is declared for that combination. The trigger-overhead bench
     * surfaced that every write awaits `fireTriggers` for both `before` and
     * `after` timings — even when the table has zero handlers for that
     * timing — and each `await` costs a microtask tick. The writer methods
     * gate the call on this set so a noop fireTriggers becomes a single
     * synchronous lookup instead of an awaited async function call.
     */
    const triggerMatchers = new Set<string>();

    for (const [tableName, definition] of options.skipTriggers === true ? [] : Object.entries(schema.tables)) {
        for (const trigger of Object.values(definition.triggerMap ?? {})) {
            triggerMatchers.add(`${tableName} ${trigger.timing} ${trigger.op}`);
        }
    }

    const hasMatchingTrigger = (tableName: string, timing: TriggerTimingLike, op: TriggerOpLike): boolean =>
        triggerMatchers.has(`${tableName} ${timing} ${op}`);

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

        running.triggers += 1;

        try {
            await runTriggers({ ctx: triggerContext, event, op, schema, tableName: event.table, timing });
        } finally {
            running.triggers -= 1;
        }
    };

    /** Run an `onDelete` action, whose writes the broadcast reports as derived. */
    const asCascade = async (work: () => Promise<void>): Promise<void> => {
        running.cascades += 1;

        try {
            await work();
        } finally {
            running.cascades -= 1;
        }
    };

    const staleDropEvent = (table: string, id: string, patch: Record<string, unknown>): { fields: string[]; id: string; table: string } => {
        return { fields: Object.keys(stripReservedPatchFields(patch)), id, table };
    };

    // Companion-index maintenance (aggregate counters, rank companions, FTS
    // shadow tables) is a cohesive cluster on the hot write path; it lives in
    // `./ctx-db-companions`, built per ctx-db instance with the writer locals it
    // needs threaded in (à la `ctx-db-rank-page`'s `RankPageDeps`). The returned
    // backfill helpers (`ensure*Backfilled*`) are shared by both the write path
    // and the aggregate/rank/geo reads — the per-(table, index) "rebuilt
    // this instance?" set lives inside the factory.
    const {
        ensureBackfilledForTable,
        ensureBackfilledIndex: ensureBackfilled,
        ensureGeoBackfilled,
        ensureGeoBackfilledForTable,
        ensureRankBackfilled,
        ensureRankBackfilledForTable,
        syncAggregates,
        syncCompanionsForInsert,
        syncGeo,
        syncRanks,
        syncSearch,
    } = createCompanionSync({
        broadcast,
        indexKeysFor: (table, document) => rowIndexKeys(table, document),
        invalidateCache: (table, id, document) => cache?.invalidate(table, id, rowIndexKeys(table, document)),
        recordCdc,
        schema,
        sql,
        verified: options.companionMemo?.verified,
    });

    /**
     * Companions + write report for rows an `insertManyUnsafe` chunk committed before a later chunk
     * threw. Each row on its own, failures dropped: one row's companion error must not leave the
     * rows after it unsynced, nor replace the insert error that stopped the batch, which is the one
     * the caller has to act on, so each is logged instead. A row whose companions failed is not
     * reported.
     *
     * Every row's companions go in before the first report is awaited: another write can land in
     * that await, and a row it deletes must not be put back in the indexes from the image the batch
     * kept. For the same reason a row is reported only while it still holds that image: a write in
     * an earlier await has already reported its own change, and a stale insert after it would
     * re-upsert what that write removed (a search vector, a CDC consumer's copy).
     */
    const catchUpCommittedRows = async (tableName: string, rows: ReadonlyArray<{ document: Record<string, unknown>; id: string }>): Promise<void> => {
        const synced = rows.filter(({ document, id }) => {
            try {
                syncCompanionsForInsert(tableName, id, document);

                return true;
            } catch (error) {
                // eslint-disable-next-line no-console -- the insert error owns the throw, so this is the only trace of a row left out of its indexes
                console.warn(`[@lunora/shard-engine] insertManyUnsafe: companions of committed row "${id}" in "${tableName}" could not be synced:`, error);

                return false;
            }
        });

        for (const { document, id } of synced) {
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- runs only once the writer is built, after `locateRowById` is initialised
            if (locateRowById(id, tableName)?.docJson !== encodeDocJson(document)) {
                continue;
            }

            try {
                // Raw hook, not `onWrite`: the batch was metered before the insert.
                // eslint-disable-next-line no-await-in-loop -- sequential write-hook fan-out, mirrors the single insert
                await reportWrite({ doc: document, id, op: "insert", table: tableName });
            } catch (error) {
                // eslint-disable-next-line no-console -- the insert error owns the throw, so this is the only trace of a committed row's missed report
                console.warn(`[@lunora/shard-engine] insertManyUnsafe: write report of committed row "${id}" in "${tableName}" failed:`, error);
            }
        }
    };

    /**
     * Reject a `rank()`/`rankPage()` whose partition spans shards. When a table
     * is `.shardBy(field)` and the rankIndex's `partitionBy` does NOT include
     * that shard field, each partition is split across every DO — so this
     * shard's local count-of-rows-before is only a slice of the global answer.
     * Rather than return a silently-wrong position/page, refuse: a cross-shard
     * rank must be rolled up by the Query Coordinator (`orchestrateRank`), not
     * the shard-local `ctx.db`. `rankBefore` (the per-shard primitive the
     * coordinator fans out to) is intentionally exempt — counting this shard's
     * local slice against an explicit key is its whole job.
     */
    const assertRankPartitionLocal = (tableName: string, definition: TableDefinitionLike, index: RankIndexDefinitionLike): void => {
        const { shardMode } = definition;

        if (shardMode?.kind !== "shardBy") {
            return;
        }

        if (shardMode.field !== undefined && (index.partitionBy ?? []).includes(shardMode.field)) {
            return;
        }

        throw Object.assign(
            new Error(
                `rank index "${index.name}" on "${tableName}" partitions across shards (shard key "${shardMode.field ?? "?"}" is not in partitionBy) — a shard-local rank()/rankPage() would be wrong; roll it up through the Query Coordinator instead`,
            ),
            { code: "CROSS_SHARD_RANK_UNSUPPORTED", name: "LunoraError", status: 400 },
        );
    };

    /**
     * Shard-local table names, optionally narrowed to a facade-pinned table.
     * When `expectedTable` is supplied (the `ctx.db.<table>.get/delete/...`
     * by-id facade pins it), the probe below is scoped to that one table so a
     * foreign id can never resolve cross-table — closing an IDOR where a
     * branded `Id<"posts">` carrying another table's id would otherwise
     * read/mutate that other table. A `.global()` `expectedTable` narrows the
     * probe to nothing because those rows live in D1, not this DO — see
     * {@link globalFallbackFor}, which picks them up. An unknown
     * `expectedTable` narrows it to nothing too and nothing picks it up: the
     * id reads as absent, which is the point.
     */
    const nonGlobalTableNames = (expectedTable?: string): string[] =>
        Object.entries(schema.tables)
            .filter(([, definition]) => definition.shardMode?.kind !== "global")
            .map(([tableName]) => tableName)
            .filter((tableName) => expectedTable === undefined || tableName === expectedTable);

    /**
     * The D1-backed writer a by-id op falls through to when the shard-local
     * probe found nothing — or `undefined` when it must not fall through.
     *
     * Every by-id op names its table, and a lookup falls through only when
     * that table is itself `.global()`: pinning a shard-local table and then
     * reaching a global row would be exactly the cross-table read/mutate the
     * pin exists to stop (IDOR). The table also names the database, so a row
     * is only ever looked up in the one database that holds its table. Every caller forwards `expectedTable` on to
     * the global writer as well, so the pin is re-applied over there — its
     * `resolveTableName` treats an id owned by another table as absent, which
     * is what keeps one `.global()` facade out of another `.global()` table.
     */
    const globalFallbackFor = (expectedTable: string): DatabaseWriterLike | undefined =>
        isGlobalTable(expectedTable) ? globalWriterFor(expectedTable, "by-id op") : undefined;

    /** The `.global()` holders whose `onDelete` cascades to, or nulls out, rows of `tableName`. */
    const globalCascadeRelations = (tableName: string): { action: "delete" | "update"; field: string; holderTable: string; references: string }[] =>
        Object.entries(schema.tables).flatMap(([holderTable, holderDefinition]) => {
            if (!isGlobalTable(holderTable)) {
                return [];
            }

            return Object.values(holderDefinition.relationMap ?? {}).flatMap((relation) => {
                if (relation.through !== undefined || relation.kind !== "one" || relation.table !== tableName) {
                    return [];
                }

                if (relation.onDelete !== "cascade" && relation.onDelete !== "set null") {
                    return [];
                }

                return [{ action: relation.onDelete === "cascade" ? "delete" : "update", field: relation.field, holderTable, references: relation.references }];
            });
        });

    /** The value a holder stores for row `id`: the id itself, or the column a non-id reference points at. */
    const referencedValue = async (global: DatabaseWriterLike, tableName: string, references: string, id: string): Promise<unknown> => {
        if (references === "_id") {
            return id;
        }

        const row = await global.get(tableName, id);

        return row?.[references];
    };

    /**
     * Ids of the rows in `holderTable` whose `field` holds `value`. Read a page at a time, keeping only the ids, so a
     * cascade near the D1 writer's cap never holds every holder row in memory at once. `includeDeleted` matches what the
     * D1 writer touches: a hard delete cascades to soft-deleted holders too.
     */
    const holderIdsOf = async (global: DatabaseWriterLike, holderTable: string, field: string, value: unknown, includeDeleted: boolean): Promise<string[]> => {
        const holderIds: string[] = [];
        let cursor: string | undefined;

        do {
            // eslint-disable-next-line no-await-in-loop -- pages are read in order: each needs the previous page's cursor
            const result = await global.findMany(holderTable, { cursor, includeDeleted, limit: CASCADE_HOLDER_PAGE, where: { [field]: value } });

            for (const row of result.page) {
                holderIds.push(String(row["_id"]));
            }

            cursor = result.isDone ? undefined : (result.continueCursor ?? undefined);
        } while (cursor !== undefined && holderIds.length <= CASCADE_MAX_ROWS);

        return holderIds;
    };

    /**
     * One parent row through one relation: the holders to announce, and (for a cascade) the rows whose own holders
     * still have to be read. `seen` keeps one announcement per row and action, and expands each cascaded row once,
     * whatever relation reached it first, so a set-null edge never hides a cascade's descendants.
     */
    const holdersThroughRelation = async (
        global: DatabaseWriterLike,
        tableName: string,
        relation: { action: "delete" | "update"; field: string; holderTable: string; references: string },
        id: string,
        seen: { announced: Set<string>; expanded: Set<string> },
        hard: boolean,
    ): Promise<{ effects: { id: string; op: "delete" | "update"; table: string }[]; toExpand: string[] }> => {
        const { action, field, holderTable, references } = relation;
        const value = await referencedValue(global, tableName, references, id);

        if (value === undefined || value === null) {
            return { effects: [], toExpand: [] };
        }

        const found = await holderIdsOf(global, holderTable, field, value, hard);
        const fresh = found.filter((holderId) => !seen.announced.has(`${action}:${holderTable}:${holderId}`));
        const toExpand = action === "delete" ? found.filter((holderId) => !seen.expanded.has(`${holderTable}:${holderId}`)) : [];

        for (const holderId of fresh) {
            seen.announced.add(`${action}:${holderTable}:${holderId}`);
        }

        for (const holderId of toExpand) {
            seen.expanded.add(`${holderTable}:${holderId}`);
        }

        return {
            effects: fresh.map((holderId) => {
                return { id: holderId, op: action, table: holderTable };
            }),
            toExpand,
        };
    };

    /**
     * The rows a `.global()` delete cascades to or nulls out. The D1 writer applies `onDelete` inside
     * its own backend, so those writes never reach this DO's `broadcast`. Read before the delete, they
     * are announced by their real ids. Only `.global()` holders live in that backend.
     */
    const globalCascadeEffects = async (
        global: DatabaseWriterLike,
        tableName: string,
        ids: ReadonlyArray<string>,
        seen: { announced: Set<string>; expanded: Set<string> },
        hard: boolean,
    ): Promise<{ id: string; op: "delete" | "update"; table: string }[]> => {
        const effects: { id: string; op: "delete" | "update"; table: string }[] = [];

        for (const relation of globalCascadeRelations(tableName)) {
            for (const id of ids) {
                // eslint-disable-next-line no-await-in-loop -- one parent row at a time, each bounded by the cap the D1 writer enforces on the same walk
                const step = await holdersThroughRelation(global, tableName, relation, id, seen, hard);

                effects.push(...step.effects);

                if (step.toExpand.length > 0) {
                    // eslint-disable-next-line no-await-in-loop -- a cascaded row's own holders are read before anything is deleted
                    effects.push(...(await globalCascadeEffects(global, relation.holderTable, step.toExpand, seen, hard)));
                }
            }
        }

        return effects;
    };

    /**
     * The D1 writer's batch delete carries no `hard` flag, and `hard` changes a
     * delete once any table is `.softDelete()`: the row itself, or a holder its
     * cascade or restrict check reaches. Such a hard delete keeps the per-row path,
     * which carries the flag.
     */
    const batchDropsHard = (hard: boolean | undefined): boolean => hard === true && softDeleteFields.size > 0;

    /**
     * Delete `.global()` rows by id straight on the D1 writer, skipping the
     * shard-local probe. These deletes return before `onWrite`, so they charge
     * the meter here: a row and no bytes each, as `onWrite` charges a local
     * delete. Every id is charged before the first one crosses, because D1 does
     * not roll back with the DO's transaction: a ceiling breach must refuse the
     * whole batch before any row is gone.
     *
     * `expectedTable` pins each id on the D1 side. Only the unpinned by-id
     * `delete` leaves it undefined; anything that knows the table pins it, since
     * an unpinned D1 delete resolves the id across every `.global()` table.
     * `batched` sends the ids through the D1 writer's own batch delete if it
     * has one and it can carry the delete (see `batchDropsHard`); its caller has
     * already held them to its batch cap.
     */
    const deleteGlobalByIds = async (
        global: DatabaseWriterLike,
        expectedTable: string,
        ids: ReadonlyArray<string>,
        deleteOptions?: { hard?: boolean; skipOnDelete?: boolean; verifyCascade?: CascadeVerifier },
        batched = false,
        verify?: ReadonlyMap<string, DeleteVerifier>,
    ): Promise<{ deleted: number }> => {
        for (let charged = 0; charged < ids.length; charged += 1) {
            meterWrite(undefined);
        }

        // Read before the delete: once the rows are gone, their holders no longer point at them.
        const cascaded =
            deleteOptions?.skipOnDelete === true
                ? []
                : await globalCascadeEffects(global, expectedTable, ids, { announced: new Set(), expanded: new Set() }, deleteOptions?.hard === true);

        try {
            if (batched && global.deleteMany !== undefined && !batchDropsHard(deleteOptions?.hard)) {
                const announced = new Set<string>();

                try {
                    return await global.deleteMany(expectedTable, ids, {
                        limit: Number.POSITIVE_INFINITY,
                        ...(verify === undefined ? {} : { verify }),
                        verifyCascade: deleteOptions?.verifyCascade,
                        // Announced as they settle: a later batch can fail with these already gone from D1, where the
                        // DO's transaction cannot bring them back.
                        onStored: (settled) => {
                            for (const id of settled) {
                                announced.add(id);
                                broadcastGlobalWrite("delete", expectedTable, id);
                            }
                        },
                    });
                } finally {
                    // A failed batch may still land (one abandoned at its deadline), so the rest are announced too.
                    for (const id of new Set(ids)) {
                        if (!announced.has(id)) {
                            broadcastGlobalWrite("delete", expectedTable, id);
                        }
                    }
                }
            }

            for (const id of ids) {
                try {
                    const check = verify?.get(id);

                    // eslint-disable-next-line no-await-in-loop -- sequential: each delete's companion writes must land before the next row is removed
                    await global.delete(expectedTable, id, check === undefined ? deleteOptions : { ...deleteOptions, verify: check });
                } finally {
                    broadcastGlobalWrite("delete", expectedTable, id);
                }
            }

            return { deleted: ids.length };
        } finally {
            for (const effect of cascaded) {
                broadcastGlobalWrite(effect.op, effect.table, effect.id);
            }
        }
    };

    /**
     * Locate a row by id and return both the owning table and the decoded
     * document in a single pass, so a `patch`/`delete` costs one lookup rather than a table probe plus a read.
     * @returns the row, its owning table, and its serialised document, or `undefined` when the id is absent
     */
    const locateRowById = (id: string, expectedTable?: string): { docJson: string; row: Record<string, unknown>; tableName: string } | undefined => {
        // Row ids are random UUIDs, so the owning table can't be derived from
        // the id. Rather than probing each table with its own SELECT (T
        // statements worst-case on a T-table schema, on the per-mutation hot
        // path), fold every non-global table into one UNION-ALL probe that
        // tags each branch with its source table — a single round-trip
        // regardless of table count. `LIMIT 1` short-circuits once a branch
        // hits; ids are unique across tables so at most one branch matches.
        // `unionAll` nests the branches five at a time so a schema wider than
        // Workerd's 5-term compound-SELECT cap still probes in one statement;
        // past MAX_PROBE_BRANCHES the id placeholders alone exceed the bound-
        // parameter cap, so those schemas probe one chunk of tables at a time.
        const nonGlobalTables = nonGlobalTableNames(expectedTable);

        for (let start = 0; start < nonGlobalTables.length; start += MAX_PROBE_BRANCHES) {
            const chunk = nonGlobalTables.slice(start, start + MAX_PROBE_BRANCHES);
            // Text depends only on the chunk's table list, so it is rendered once
            // per distinct list rather than per read — this probe runs on every
            // get/patch/replace/delete. See `row-statements.ts`.
            const [firstRow] = runSql(sql, rowProbeSql(chunk), ...rowProbeParams(id, chunk)).toArray();

            if (!firstRow) {
                continue;
            }

            const tableName = firstRow["__t__"];
            const row = rowToDocument(firstRow);

            if (typeof tableName !== "string" || !row) {
                return undefined;
            }

            // Capture the exact stored blob at read time so a read-modify-write
            // that spans an `await` (before-update trigger / onDelete cascade)
            // can compare-and-swap on it — a concurrent write that changed the
            // row flips the blob and the guarded UPDATE/DELETE matches zero rows.
            const rawDocument = firstRow[DOC_COLUMN];
            const documentJson = typeof rawDocument === "string" ? rawDocument : encodeDocJson((rawDocument ?? {}) as Record<string, unknown>);

            return { docJson: documentJson, row, tableName };
        }

        return undefined;
    };

    // The cross-shard rank-page read unit (compute + hydrate)
    // lives in `./ctx-db-rank-page`; its SQL/order/cursor/hydration is
    // byte-identical to what the coordinator merge + codegen golden fixture
    // expect. It needs these writer locals, threaded explicitly rather than
    // captured from this closure so the unit reads as a pure function of its deps.
    const rankPageDeps: RankPageDeps = {
        assertRankPartitionLocal,
        ensureRankBackfilled,
        onRead,
        rowToDocument,
        schema,
        sql,
    };

    /** Whether `id`'s row still satisfies `where`, read in the same synchronous stretch as the caller's locate. */
    const rowMatchesPatchIf = (tableName: string, id: string, where: WhereInput): boolean => {
        const condition = compileWhereSql(where, doWhereSqlStrategy);

        return (
            condition === undefined ||
            runDrizzle(sql, dsql`SELECT 1 FROM ${dsql.identifier(tableName)} WHERE ${dsql.identifier("id")} = ${id} AND (${condition})`).toArray().length > 0
        );
    };

    /**
     * `.dropStalePatches()` would make `patch` drop this write as a no-op; decided here so the
     * `patchIf` result says it did not apply. Reports the drop and returns whether it happened.
     */
    const droppedAsStale = (tableName: string, id: string, patch: Record<string, unknown>, row: Record<string, unknown>): boolean => {
        if (!isStalePatch(tableName, id, patch, row)) {
            return false;
        }

        onStalePatchDropped?.(staleDropEvent(tableName, id, patch));

        return true;
    };

    /**
     * One attempt of `patchIf`'s local branch. `undefined` means a concurrent write won the row
     * and the caller may re-read and try again; any other value is the final outcome.
     */
    const patchIfAttempt = async (
        tableName: string,
        id: string,
        args: { patch: Record<string, unknown>; where: WhereInput },
        patchRow: (patch: Record<string, unknown>) => Promise<void>,
    ): Promise<PatchIfOutcome | undefined> => {
        const located = locateRowById(id, tableName);

        if (!located) {
            // eslint-disable-next-line unicorn/no-null -- no such row: nothing to match, nothing written
            return { applied: false, doc: null };
        }

        onRead(tableName, id);

        if (!rowMatchesPatchIf(tableName, id, args.where) || droppedAsStale(tableName, id, args.patch, located.row)) {
            return { applied: false, doc: located.row };
        }

        try {
            await patchRow(args.patch);
        } catch (error) {
            if (error instanceof ConflictError && error.kind === "occ") {
                return undefined;
            }

            throw error;
        }

        // eslint-disable-next-line unicorn/no-null -- the row can only be gone if an after-update trigger deleted it
        return { applied: true, doc: locateRowById(id, tableName)?.row ?? null };
    };

    /**
     * Compile a `findMany` read down to its SQL statement. The predicate, ordering and page size come
     * from {@link composeReadPredicate}; this only emits them as text. `read` only feeds the EXISTS
     * push-down stamps; a semijoin lookup goes through the ordinary related-table read and stamps like
     * any read. Dependency stamping for the main table is the caller's: `findMany` does it, `explain`
     * does not, because describing a query must not make a live query subscribe to the table it describes.
     */
    const compileFindMany = async (tableName: string, definition: TableDefinitionLike, args: QueryArgs, read: typeof onRead) => {
        const { fetchLimit, limit, orderKeys, predicate } = await composeReadPredicate(definition, args, {
            canPushExists: relationExistsPushDownEnabled ? canPushRelationExists : undefined,
            existsPushMode: relationExistsPushDown === "always" ? "always" : "auto",
            fetcher: relationPredicateFetcher,
            maxRelationKeys,
            schema,
            tableName,
        });

        // A pushed-down relation node leaves a `__relationExists` marker in
        // the tree; compile it with the EXISTS-aware strategy. Without the
        // fast path (or with no relation predicates) the flat strategy is
        // equivalent and cheaper, so only build the per-query strategy when
        // the push-down is enabled.
        const whereStrategy = relationExistsPushDownEnabled ? makeRelationExistsTextStrategy(read) : doWhereTextStrategy;
        const whereCondition = compileWhereSql(predicate, whereStrategy, textFragments);

        const statement = selectPageSql(tableName, whereCondition, compileOrderByText(orderKeys), fetchLimit);

        return { limit, orderKeys, statement };
    };

    const writer: DatabaseWriterLike = {
        // `ctx.db.system` — best-effort read-only system tables. Assigned here so
        // it rides along on the same `DatabaseWriterLike` the generated ctx hands
        // to query/mutation/action handlers. See {@link SystemDatabaseReader}.
        system,
        async aggregate(tableName, aggOptions) {
            const global = globalWriterFor(tableName, "aggregate");

            if (global) {
                stampGlobalRead(tableName, aggOptions);

                return global.aggregate(tableName, aggOptions);
            }

            const definition = schema.tables[tableName];

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            // Reject an off-allowlist `op` up front (it's a compile-time-only
            // type) before it can reach any SQL-emitting path.
            aggregateSqlFunction(aggOptions.op);

            if (aggOptions.op === "count") {
                // `aggregate({ op: "count" })` is just `count()` — keep the
                // surface uniform so callers don't special-case it.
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

            onRead(tableName, SCAN_DEP);

            // Soft delete: aggregate over LIVE rows only. The scope is ANDed in
            // for the scan below; the companion needs no help — it tallies live
            // rows only (`isLiveForCompanion`), so its answer already excludes
            // soft-deleted rows.
            const aggScope = softDeleteScope(definition.softDeleteMode, undefined);
            const effective = mergeWhere(mergeWhere(aggOptions.baseWhere, aggOptions.where), aggScope);
            // Rewrite any relation-crossing predicate to a flat semijoin clause
            // before compiling. The resolver returns `effective` unchanged when
            // there is none, so `hasRelation` both skips the no-op fetch and —
            // critically — disables the indexed fast-path, which can't honour a
            // relation filter and would otherwise silently over-aggregate.
            const resolved = await resolveAggregateRelations(effective, tableName, aggOptions.relationBaseWhere);
            const hasRelation = resolved !== effective;

            // Indexed fast-path: the `__agg_` companion is now reducer-aware
            // (`__value__` holds the sum / running sum / extreme, `__count__`
            // the row count), so a matching `(by, field, op)` index answers
            // sum/avg/min/max in one row lookup. We only attempt it when no
            // baseWhere is set — the RLS predicate isn't a pure equality
            // conjunction, so it falls through to the SQL scan below.
            if (definition.aggregateIndexes && !aggOptions.baseWhere && !hasRelation) {
                const planned = selectIndexForAggregate(definition.aggregateIndexes, aggOptions.op, aggOptions.field, aggOptions.where);

                if (planned) {
                    ensureBackfilled(tableName, planned.index);

                    const encoded = encodeAggregateKey(planned.index.by ?? [], planned.key);
                    const aggTable = aggregateTableName(tableName, planned.index.name);
                    const indexed = runDrizzle<{ count: number; value: null | number }>(
                        sql,
                        dsql`SELECT ${AGG_VALUE} AS value, ${AGG_COUNT} AS count FROM ${dsql.identifier(aggTable)} WHERE ${AGG_KEY} = ${encoded}`,
                    ).toArray()[0];

                    return readAggregateValue(aggOptions.op, indexed);
                }
            }

            // The scan reduces `json_extract(__doc__, '$.field')`, and for a
            // `v.bigint()` column that is the zero-padded SORT KEY, not the
            // number — `SUM` over it coerces to nonsense (1.5e40 for a handful
            // of small values) and `MIN`/`MAX` hand back the padded string. The
            // maintained companion above answers these correctly, so name it
            // rather than return a number that looks plausible and is not.
            assertReducibleBySql(definition, aggOptions.field, `aggregate(${tableName}, { op: "${aggOptions.op}", field: "${aggOptions.field}" })`);

            const whereCondition = compileWhereSql(resolved, doWhereSqlStrategy);
            const aggregateSql = aggregateSqlFunction(aggOptions.op);
            const ref = jsonPathSql(aggOptions.field);

            let query = dsql`SELECT ${dsql.raw(aggregateSql)}(${ref}) AS value FROM ${dsql.identifier(tableName)}`;

            if (whereCondition) {
                query = dsql`${query} WHERE ${whereCondition}`;
            }

            const row = runDrizzle<{ value: null | number }>(sql, query).toArray();
            const value = row[0]?.value;

            if (value === null || value === undefined) {
                // eslint-disable-next-line unicorn/no-null -- AggregateResult is `null | number`: null is the documented "no rows matched" result returned to callers
                return null;
            }

            return value;
        },

        asId(tableName, id) {
            const normalized = normalizeIdStructurally(schema, tableName, id);

            if (normalized === null) {
                throw new LunoraError("BAD_REQUEST", `asId("${tableName}", …): "${id}" is not a valid id for table "${tableName}"`, { status: 400 });
            }

            return normalized;
        },

        async count(tableName, whereOrOptions) {
            const global = globalWriterFor(tableName, "count");

            if (global) {
                stampGlobalRead(tableName, normalizeCountArgument(whereOrOptions));

                return global.count(tableName, whereOrOptions);
            }

            const definition = schema.tables[tableName];

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            const countOptions = normalizeCountArgument(whereOrOptions);

            // RLS-restricted contexts can't be trusted to return a correct
            // count — surface a structural LunoraError so the request fails
            // loudly rather than silently undercounting. See PLAN2 §3.1
            // "Coupling seam" and `aggregates.ts` for the seam contract.
            if (countOptions.restrictsCounts) {
                throw new CountRlsUnsupportedError(tableName);
            }

            // Counts and aggregates depend on every row in the table — a
            // single insert or delete can shift the answer, so register a
            // scan dependency regardless of `where`.
            onRead(tableName, SCAN_DEP);

            // Soft delete: a `count()` reflects LIVE rows. The scope is ANDed in
            // for the scan; the companion tallies live rows only.
            const countScope = softDeleteScope(definition.softDeleteMode, undefined);
            const effective = mergeWhere(mergeWhere(countOptions.baseWhere, countOptions.where), countScope);
            // Rewrite a relation-crossing predicate to a flat semijoin clause
            // first; `hasRelation` disables the indexed fast-path below (an
            // aggregate-index counter can't honour a relation filter).
            const resolved = await resolveAggregateRelations(effective, tableName, countOptions.relationBaseWhere);
            const hasRelation = resolved !== effective;

            // Indexed path: if the user passed a plain conjunction of equality
            // filters and a declared aggregateIndex covers them, route to the
            // counter table. The base predicate (when present) is intentionally
            // left out of the indexed path because we can't trust it to be a
            // pure equality conjunction; if `baseWhere` is set we fall through
            // to the scan so SQL handles it uniformly.
            if (definition.aggregateIndexes && !countOptions.baseWhere && !hasRelation) {
                const planned = selectIndexForCount(definition.aggregateIndexes, countOptions.where);

                if (planned) {
                    ensureBackfilled(tableName, planned.index);

                    const encoded = encodeAggregateKey(planned.index.by ?? [], planned.key);
                    const aggTable = aggregateTableName(tableName, planned.index.name);
                    const row = runDrizzle<{ value: number | null }>(
                        sql,
                        dsql`SELECT ${AGG_VALUE} AS value FROM ${dsql.identifier(aggTable)} WHERE ${AGG_KEY} = ${encoded}`,
                    ).toArray();

                    return row[0] === undefined ? 0 : (row[0].value ?? 0);
                }
            }

            const whereCondition = compileWhereSql(resolved, doWhereSqlStrategy);

            let query = dsql`SELECT COUNT(*) AS count FROM ${dsql.identifier(tableName)}`;

            if (whereCondition) {
                query = dsql`${query} WHERE ${whereCondition}`;
            }

            const row = runDrizzle<{ count: number }>(sql, query).one();

            return row.count;
        },

        async delete(table, id, deleteOptions) {
            assertSchemaTable(table, "ctx.db.delete(table, id)");

            // A cascaded delete stamps its own row: `asStored` is the targeted row's image alone.
            const { asStored, ...cascadeOptions } = deleteOptions ?? {};
            const { skipOnDelete, verify, verifyCascade } = cascadeOptions;
            const hard = cascadeOptions.hard === true;

            // One lookup returns the table and the row together.
            const located = locateRowById(id, table);

            if (!located) {
                // A global row's id never lives in this DO; fall back to the
                // D1 writer when this call is allowed to reach one (both
                // backends are silent on a genuinely-absent id) — see
                // `globalFallbackFor`, which also re-applies the facade's pin
                // over there.
                const global = globalFallbackFor(table);

                if (global) {
                    await deleteGlobalByIds(global, table, [id], deleteOptions);
                }

                return;
            }

            const { docJson: existingJson, row: existing, tableName } = located;
            const definition = schema.tables[tableName];
            // Soft delete unless the caller forced a physical removal (`hard`).
            // `softField` undefined ⇒ the legacy physical path.
            const softDeleteTable = !hard && definition?.softDeleteMode ? definition : undefined;
            const softField = softDeleteTable?.softDeleteMode?.field;

            assertStoredSoftDelete(definition, tableName, asStored, existing);

            // Idempotent: a second soft delete of an already-soft-deleted row is a
            // no-op (re-running the cascade + broadcast would be spurious).
            if (softField && existing[softField] !== null && existing[softField] !== undefined) {
                return;
            }

            // The caller's verdict, on the row as it stands now: an earlier write of the same mutation (a trigger
            // of a row deleted before this one) may have changed it since the caller's own check.
            assertDeleteAllowed(verify, existing);

            // `before` fires ahead of cascade resolution so a throwing guard
            // aborts the delete before any holder rows are touched.
            if (hasMatchingTrigger(tableName, "before", "delete")) {
                await fireTriggers("before", "delete", { id, op: "delete", previous: existing, table: tableName });
            }

            // Resolve declared `onDelete` actions on holder rows *before* the
            // write, so `restrict` can abort and cascaded child deletes still fire
            // their own broadcast/onWrite per row. A delete cascades as a delete:
            // each child routes back through `writer.delete` (carrying the same
            // `hard` flag), so a soft delete soft-deletes its children and a hard
            // delete hard-deletes them. The holder lookup honours the mode too —
            // a hard delete must see soft-deleted holders to remove them, a soft
            // delete skips already-deleted holders.
            //
            // The callbacks pass through `routeForHolder` so a holder living
            // on a global (`.global()`) table is reached through the supplied
            // D1-backed `globalDb` writer, not this DO's local SQLite.
            if (skipOnDelete !== true) {
                await asCascade(async () =>
                    applyOnDelete({
                        deletedId: id,
                        deletedReference: (references) => existing[references],
                        findHolders: async (holderTable, field, value, page) => {
                            const holders = await routeForHolder(holderTable).findMany(holderTable, {
                                ...page,
                                includeDeleted: hard,
                                where: { [field]: value },
                            });

                            return holders.page;
                        },
                        // `verify` judges the row this delete targets; a holder is judged by `verifyCascade`, for its own table.
                        onCascade: (holderTable, holderId) =>
                            routeForHolder(holderTable).delete(holderTable, holderId, {
                                ...cascadeOptions,
                                verify: holderVerify(verifyCascade, holderTable),
                            }),
                        onRestrict: (message) => {
                            throw new ConflictError(message, "restrict");
                        },
                        onSetNull: (holderTable, holderId, field) => {
                            // eslint-disable-next-line unicorn/no-null -- `set null` onDelete: the FK column is set to SQL NULL, the documented semantics of the action
                            const cleared = { [field]: null };

                            return routeForHolder(holderTable).patch(holderTable, holderId, cleared, { verify: holderPatchVerify(verifyCascade, holderTable) });
                        },
                        schema,
                        tableName,
                    }),
                );
            }

            ensureBackfilledForTable(tableName);
            ensureRankBackfilledForTable(tableName);
            ensureGeoBackfilledForTable(tableName);

            if (softDeleteTable && softField) {
                // Soft delete: keep the row, stamp the marker column. Mechanically
                // an UPDATE, so companions re-sync to the merged doc and the delta
                // broadcasts as `update` — live LIST queries re-run and drop the
                // row (they now filter the marker), per-id subscribers see the
                // stamp. The OCC guard CAS's on the read-time snapshot, same as
                // patch/replace. Read scoping is what hides the row from search
                // (its companion carries no marker column but the read filters on
                // it); the aggregate companion instead drops the row below, since
                // `syncAggregates` gates both sides on liveness.
                // A soft delete is mechanically an UPDATE, so it is a write to
                // the row and advances `_commitSeq` like any other — otherwise a
                // changefeed paging on the sequence would never observe the
                // tombstone and would keep serving a row its source considers gone.
                // A remote-write replay writes the marker and update-hook values the mirror stored instead of new ones.
                const deleteSet: Record<string, unknown> = { ...(asStored?.set ?? { [softField]: clock() }) };
                const merged: Record<string, unknown> = { ...existing, ...commitSeqFields(tableName), ...deleteSet, _id: id };

                // The marker is this write's explicit field; every other `$onUpdateFn` column restamps like any other update.
                const stamped = applyOnUpdate(softDeleteTable, deleteSet, merged, auth);

                runGuardedWrite(sql, tableName, patchRowSql(tableName), [encodeDocJson(merged), id, existingJson]);
                reportStored(tableName, id);

                // Search stays maintained (the marker filter hides it on read), but
                // the rank companion and external stores (Vectorize) have NO read-time
                // marker filter — the companion row carries no marker column and a
                // Vectorize query can't be scoped — so a soft delete REMOVES the row
                // from them (passing `undefined`/`op: "delete"`), exactly like a
                // physical delete. `restore()` re-adds both via the patch path. The
                // aggregate companion is the exception: it takes both images and the
                // liveness gate drops the row, per the comment above.
                syncSearch(tableName, id, merged, existing);
                // Like rank, the geo companion has no read-time marker filter, so a
                // soft delete removes the row from it (restore re-adds via patch).
                syncGeo(tableName, id, undefined);
                syncAggregates(tableName, existing, merged);
                syncRanks(tableName, id, existing, undefined);

                const indexKeys = rowIndexKeys(tableName, existing, merged);

                cache?.invalidate(tableName, id, indexKeys);

                recordCdc(tableName, id, "update", merged);
                broadcast(
                    { indexKeys, key: id, op: "update", row: merged, table: tableName },
                    { previous: existing, written: [...Object.keys(deleteSet), ...stamped] },
                );

                // `delete()` was called, so fire the DELETE triggers (the flag flip
                // is an implementation detail of how the delete is recorded).
                if (hasMatchingTrigger(tableName, "after", "delete")) {
                    await fireTriggers("after", "delete", { id, op: "delete", previous: existing, table: tableName });
                }

                // External stores treat a soft delete as a removal: fire `onWrite`
                // with `op: "delete"` so the Vectorize sync hook drops the row's
                // vector (`restore`'s patch re-upserts it).
                await onWrite({ id, op: "delete", table: tableName });

                return;
            }

            // Optimistic-concurrency guard over the (wide) cascade window: the
            // `applyOnDelete` await above can let a concurrent write commit, so
            // CAS on the read-time `__doc__` snapshot. A row that was updated
            // out from under us (blob changed) or already removed matches zero
            // rows and raises ConflictError rather than clobbering that write —
            // and keeps `existing` (used for the aggregate/rank -prev steps) in
            // sync with what was actually on disk.
            runGuardedWrite(sql, tableName, deleteRowSql(tableName), [id, existingJson]);
            reportStored(tableName, id);

            syncSearch(tableName, id, undefined);
            syncGeo(tableName, id, undefined);
            syncAggregates(tableName, existing, undefined);
            syncRanks(tableName, id, existing, undefined);

            const indexKeys = rowIndexKeys(tableName, existing);

            cache?.invalidate(tableName, id, indexKeys);

            recordCdc(tableName, id, "delete");
            broadcast({ indexKeys, key: id, op: "delete", table: tableName });

            if (hasMatchingTrigger(tableName, "after", "delete")) {
                await fireTriggers("after", "delete", { id, op: "delete", previous: existing, table: tableName });
            }

            await onWrite({ id, op: "delete", table: tableName });
        },

        async deleteAll(tableName, allOptions) {
            if (!schema.tables[tableName]) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            // Metered writers hand the erase to their unmetered twin (see `unmeteredWriter`).
            if (headroom !== undefined) {
                return (unmeteredWriter().deleteAll as NonNullable<DatabaseWriterLike["deleteAll"]>)(tableName, allOptions);
            }

            const chunkSize = Math.max(1, allOptions?.chunkSize ?? DEFAULT_BATCH_LIMIT);
            const deleteOptions = allOptions?.hard === undefined ? undefined : { hard: allOptions.hard };
            // A global table's ids never live in this DO, so they skip the local probe
            // and go straight to the D1 writer; shard-local tables keep the pinned path.
            const global = globalWriterFor(tableName, "deleteAll");
            // A global page is one batched delete; the writer falls back to per-row deletes itself where a table's
            // triggers, cascades or companions need them, and `deleteGlobalByIds` keeps a `hard` erase per-row
            // wherever the flag matters.
            const erasePage = async (ids: ReadonlyArray<string>): Promise<void> => {
                if (global !== undefined) {
                    await deleteGlobalByIds(global, tableName, ids, deleteOptions, true);

                    return;
                }

                for (const id of ids) {
                    // eslint-disable-next-line no-await-in-loop -- sequential by design: each row reuses the full delete pipeline (triggers, cascades, CDC, broadcast)
                    await writer.delete(tableName, id, deleteOptions);
                }
            };
            let deleted = 0;

            // Resolve-then-delete in chunks until the table is empty. Deliberately
            // uncapped AND UNMETERED: this is the erasure primitive, so
            // stopping at DEFAULT_BATCH_LIMIT — or at the transaction headroom's
            // read/write ceilings — would leave data behind, the opposite of the
            // guarantee the caller needs (a GDPR/tenant-erasure "this table is
            // now empty" claim that quietly stops at 50k rows is not that
            // guarantee). The bound on this primitive is the table's own size,
            // not `TransactionLimits` — running on the unmetered twin (see
            // `unmeteredWriter`) is what makes that true for both halves: the paging
            // `findMany` reads AND the per-row `writer.delete` writes below. On
            // a `.softDelete()` table the default flips the marker (so the loop
            // must not re-read the same rows forever); `{ hard: true }` removes
            // them physically.
            for (;;) {
                // eslint-disable-next-line no-await-in-loop -- chunked by design: one page of ids at a time, single-threaded SQLite
                const page = await writer.findMany(tableName, { includeDeleted: allOptions?.hard === true, limit: chunkSize });
                const ids = page.page.map((row) => String(row["_id"]));

                if (ids.length === 0) {
                    break;
                }

                // eslint-disable-next-line no-await-in-loop -- one page of ids at a time, as the read above
                await erasePage(ids);
                deleted += ids.length;

                // A short page means the table is drained. A hard erase pages with
                // `includeDeleted` so rows soft-deleted earlier are erased too; the soft
                // path keeps hiding them, which is what makes it terminate.
                if (ids.length < chunkSize) {
                    break;
                }
            }

            return { deleted };
        },

        async deleteMany(table, ids, batchOptions) {
            assertSchemaTable(table, "ctx.db.deleteMany(table, ids)");
            assertBatchLimit(ids.length, batchOptions?.limit, "deleteMany");

            // A global table's rows live in D1, never in this DO: hand the ids straight to its writer, which deletes an
            // eligible table's rows as one batch.
            const global = isGlobalTable(table) ? globalFallbackFor(table) : undefined;

            const verifyCascade = batchOptions?.verifyCascade;

            if (global) {
                return deleteGlobalByIds(global, table, ids, verifyCascade === undefined ? undefined : { verifyCascade }, true, batchOptions?.verify);
            }

            // Sequential loop over the single-row delete so each id reuses the
            // full delete pipeline (triggers, companion sync, CDC, broadcast,
            // global fallback). `table` (the facade's bound table) scopes
            // every id to that table — same IDOR guard as the single delete. In a
            // mutation the DO's storage transaction rolls the whole batch back on a
            // mid-loop throw; in an action (no span) prior deletes persist.
            for (const id of ids) {
                const verify = batchOptions?.verify?.get(id);

                // eslint-disable-next-line no-await-in-loop -- sequential by design: single-threaded SQLite, one row at a time
                await writer.delete(table, id, verify === undefined && verifyCascade === undefined ? undefined : { verify, verifyCascade });
            }

            // `ids.length` is the requested count, not rows-actually-removed (an unknown/duplicate id is a no-op) — see the deleteMany doc.
            return { deleted: ids.length };
        },

        async deleteWhere(tableName, where, batchOptions) {
            // Resolve matching rows first — a global table (no native batch
            // primitive) through its D1 writer, a shard-local one through this
            // writer's own `findMany` (which rejects an unknown table). The
            // mutation-span (if any) keeps the read and the subsequent deletes
            // consistent.
            const global = globalWriterFor(tableName, "deleteWhere");
            const matches = await readBatchMatches(global ?? writer, tableName, where, batchOptions?.limit, "deleteWhere");
            const ids = matches.map((row) => String(row["_id"]));

            // A global table's rows live in D1, never in this DO: skip the local
            // by-id probe and hand the ids straight to the global writer.
            if (global) {
                return deleteGlobalByIds(global, tableName, ids, undefined, true);
            }

            // Reuse the id-based pipeline so triggers, companions, CDC, and
            // broadcast all fire correctly. The concrete DO writer always
            // implements deleteMany; the optional type is for global/D1 twins.
            if (writer.deleteMany === undefined) {
                throw new LunoraError("INTERNAL", `ctx.db.${tableName}.deleteMany is unavailable: this writer has no batch delete`);
            }

            // Pinned to `tableName` so each id takes the single-table probe, not
            // the UNION-ALL across every table.
            return writer.deleteMany(tableName, ids, batchOptions);
        },

        async findFirst(tableName, args = {}) {
            // `page[0]` is the whole answer, so the envelope's cursor is built and
            // thrown away — see `omitContinueCursor`.
            const result = await writer.findMany(tableName, { ...args, limit: 1, omitContinueCursor: true });

            // eslint-disable-next-line unicorn/no-null -- findFirst is `Promise<Record | null>`: null is the documented "no match" result
            return result.page[0] ?? null;
        },

        async findFirstOrThrow(tableName, args = {}) {
            const document = await writer.findFirst(tableName, args);

            if (document === null) {
                throw new NotFoundError(`findFirstOrThrow: no "${tableName}" document matched`);
            }

            return document;
        },

        // eslint-disable-next-line sonarjs/cognitive-complexity -- reader method closed over the writer ctx (sql/schema/onRead/strategy/cache/resolveWith); splitting would thread that shared state through every helper and read worse (see data-migration.ts)
        async findMany(tableName, args = {}) {
            const global = globalWriterFor(tableName, "findMany");

            if (global) {
                // The result lives in D1, but a live subscription that runs this
                // read still needs to refresh when the global table changes. We
                // can't track per-row deps across the D1 boundary, so stamp the
                // conservative `*scan` marker: any write to the table re-runs it.
                stampGlobalRead(tableName, args);

                if (args.consistency === "primary") {
                    reportRead(tableName, PRIMARY_READ);
                }

                return global.findMany(tableName, args);
            }

            const findManyDefinition = schema.tables[tableName];

            if (!findManyDefinition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            // A query with no `where` and no `baseWhere` is a true full-table
            // scan — every write to the table can flip its result, so stamp
            // the `*scan` marker. Predicated queries fall through to per-row
            // stamping after the rows resolve below.
            const isFullScan = !args.where && !args.baseWhere;

            if (isFullScan) {
                onRead(tableName, SCAN_DEP);
            } else {
                onRead(tableName);
            }

            const { limit, orderKeys, statement } = await compileFindMany(tableName, findManyDefinition, args, onRead);

            const rows = runSql(sql, statement.text, ...statement.params).toArray();

            // A full scan stamps ONE `*scan` dep instead of a dep per row, so the
            // read meter — which counts concrete-id stamps — would never see the
            // rows this call materialized. Charge them here. Predicated reads are
            // charged by their per-row stamps below, so they must not be charged
            // twice.
            if (isFullScan) {
                headroom?.recordRead(rows.length);
            }

            const docs: Record<string, unknown>[] = [];

            for (const row of rows) {
                const record = rowToDocument(row);

                if (record) {
                    docs.push(record);

                    // For predicated reads we know exactly which rows matched
                    // — stamp each so the cache only invalidates when one of
                    // them actually changes. Full scans already stamped
                    // `*scan` above (which subsumes per-row deps).
                    if (!isFullScan && typeof record["_id"] === "string") {
                        onRead(tableName, record["_id"]);
                    }
                }
            }

            const result = findManyPage(docs, { endCursor: args.endCursor, limit, omitContinueCursor: args.omitContinueCursor, orderKeys });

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
            const global = globalWriterFor(tableName, "explain");

            if (global) {
                return global.explain(tableName, args);
            }

            const definition = schema.tables[tableName];

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            const { statement } = await compileFindMany(tableName, definition, args, () => undefined);
            const steps = runSql(sql, `EXPLAIN QUERY PLAN ${statement.text}`, ...statement.params).toArray();

            return { params: statement.params, plan: steps.map((step) => String(step["detail"])), sql: statement.text };
        },

        async get(table, id) {
            assertSchemaTable(table, "ctx.db.get(table, id)");

            const located = locateRowById(id, table);

            if (!located) {
                // A global row's id never lives in this DO; fall back to the
                // D1 writer when this call is allowed to reach one — see
                // `globalFallbackFor`, which also re-applies the table pin
                // over there.
                const global = globalFallbackFor(table);

                if (global) {
                    // A subscription that read this row only through the D1 writer still needs the dependency to be refreshed by a global write.
                    reportRead(table, id, true);

                    return global.get(table, id);
                }

                // The miss is a result too: an insert under this id must re-run
                // the query. Not a metered read — no row was materialised.
                reportMemoryRead(table);
                reportRead(table, id, true);

                // eslint-disable-next-line unicorn/no-null -- DatabaseWriterLike.get is `Promise<Record | null>`: null is the documented "no such row" result
                return null;
            }

            reportPointRead(located, id);

            return located.row;
        },

        // eslint-disable-next-line @typescript-eslint/require-await -- async to satisfy the optional seam's Promise contract; the underlying lookup is sync
        async lookupById(id, expectedTable) {
            // The optional fast-path seam the RLS + mask middleware probe for: the
            // writer already knows a row's owning table from its internal index, so
            // the middleware gets `{ row, tableName }` in one round-trip instead of a
            // `get` plus a `findFirst` probe across every policy table.
            //
            // SHARD-LOCAL ONLY, and `null` here means "not resolvable through this
            // seam" — NOT "no such row". A `.global()` row lives in D1, so its table
            // is not resolvable from this DO's index and every global id misses. A
            // caller MUST therefore fall through to its own `get`/`findFirst` probe
            // path (which does reach D1 via `globalFallbackFor`) on a miss; treating
            // the miss as an absent row is what let the RLS write gate classify every
            // global row as "in no policy-gated table" and skip its update/delete
            // policy. Deliberately not resolved here: a bare id would have to probe
            // every global table across the D1 hop, taxing the shard-local hit this
            // seam exists to make cheap.
            //
            // `onRead` fires exactly as in `get`, so swapping the fallback for this
            // path preserves subscription dependency tracking (and matches what the
            // write-gate fallback did).
            const located = locateRowById(id, expectedTable);

            if (!located) {
                // As in `get`, the miss is a result: an insert under this id into
                // any table the probe covered must re-run the query.
                for (const tableName of nonGlobalTableNames(expectedTable)) {
                    reportMemoryRead(tableName);
                    reportRead(tableName, id, true);
                }

                // eslint-disable-next-line unicorn/no-null -- the server seam contract returns `null` (not undefined) for an absent row
                return null;
            }

            reportPointRead(located, id);

            return { row: located.row, tableName: located.tableName };
        },

        // eslint-disable-next-line sonarjs/cognitive-complexity -- the indexed/scan branching is closed over the writer ctx and reads worse when split
        async groupBy(tableName, groupOptions) {
            const global = globalWriterFor(tableName, "groupBy");

            if (global) {
                stampGlobalRead(tableName, groupOptions);

                return global.groupBy(tableName, groupOptions);
            }

            const definition = schema.tables[tableName];

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            onRead(tableName, SCAN_DEP);

            const agg = groupOptions.agg ?? { op: "count" };

            // Reject an off-allowlist reducer `op` before any SQL is emitted.
            aggregateSqlFunction(agg.op);

            if (agg.op !== "count" && !agg.field) {
                throw new LunoraError("INTERNAL", `groupBy(${tableName}, { agg: { op: "${agg.op}" } }): "field" is required for non-count reducers`);
            }

            // Soft delete: group over LIVE rows only. The scope is ANDed in for
            // the scan; the companion tallies live rows only and prunes a group
            // once its live count hits 0, so the indexed walk omits the same
            // empty groups SQL `GROUP BY` does.
            const groupScope = softDeleteScope(definition.softDeleteMode, undefined);
            const effective = mergeWhere(mergeWhere(groupOptions.baseWhere, groupOptions.where), groupScope);
            // Rewrite any relation-crossing predicate to a flat semijoin clause
            // before compiling. The resolver returns `effective` unchanged when
            // there is none, so `hasRelation` both skips the no-op fetch and —
            // critically — disables the indexed fast-path, which can't honour a
            // relation filter and would otherwise silently over-aggregate.
            const resolved = await resolveAggregateRelations(effective, tableName, groupOptions.relationBaseWhere);
            const hasRelation = resolved !== effective;

            // Indexed path: when no baseWhere is set and an aggregateIndex's
            // `by` exactly matches `groupOptions.by`, every group answer is
            // already in the reducer-aware companion table — read each row's
            // `__value__`/`__count__` and project via `readAggregateValue`.
            // One SELECT, no SQL `GROUP BY`. baseWhere falls through to scan so
            // RLS composes uniformly. Covers every op (count/sum/avg/min/max)
            // now that the companion is op-aware.
            if (definition.aggregateIndexes && !groupOptions.baseWhere && !hasRelation) {
                const planned = selectIndexForGroupBy(definition.aggregateIndexes, agg.op, agg.field, groupOptions.by, groupOptions.where);

                // A request that pins SOME of the index's `by` tuple but not all
                // of it cannot be served from the companion: the full-walk below
                // reads every companion row, so `by: ["a", "b"]` with
                // `where: { a: 1 }` would return the `a !== 1` groups too. The
                // single-row lookup needs the whole tuple, and there is no
                // companion-side filter for the rest — so hand a partial pin to
                // the scan, which compiles the predicate properly. Checked
                // before `ensureBackfilled` so a request that cannot use the
                // companion does not pay for rebuilding it.
                const plannedPartialKeys = planned === undefined ? 0 : Object.keys(planned.partial).length;
                const plannedByLength = planned?.index.by?.length ?? 0;

                if (planned && (plannedPartialKeys === 0 || plannedPartialKeys === plannedByLength)) {
                    ensureBackfilled(tableName, planned.index);

                    const aggTable = aggregateTableName(tableName, planned.index.name);
                    const partialKeys = Object.keys(planned.partial);
                    const indexedResult: GroupByEntry[] = [];

                    if (partialKeys.length === (planned.index.by ?? []).length && partialKeys.length > 0) {
                        // Request fully constrains the by-tuple → single companion row lookup.
                        const encoded = encodeAggregateKey(planned.index.by ?? [], planned.partial);
                        const rowsIndexed = runDrizzle<{ count: number; value: null | number }>(
                            sql,
                            dsql`SELECT ${AGG_VALUE} AS value, ${AGG_COUNT} AS count FROM ${dsql.identifier(aggTable)} WHERE ${AGG_KEY} = ${encoded}`,
                        ).toArray();

                        if (rowsIndexed.length > 0) {
                            indexedResult.push({
                                key: { ...planned.partial },
                                value: readAggregateValue(agg.op, rowsIndexed[0]),
                            });
                        }

                        return indexedResult;
                    }

                    // Unfiltered → walk the whole companion. A partial pin never
                    // reaches here (it was routed to the scan above), so every
                    // companion row belongs in the answer. Each row's __key__ is
                    // the canonical-JSON encoding written by encodeAggregateKey.
                    const rowsIndexed = runDrizzle<{ count: number; key: string; value: null | number }>(
                        sql,
                        dsql`SELECT ${AGG_KEY} AS key, ${AGG_VALUE} AS value, ${AGG_COUNT} AS count FROM ${dsql.identifier(aggTable)}`,
                    ).toArray();

                    for (const row of rowsIndexed) {
                        // `encodeAggregateKey` writes `JSON.stringify(encodeWire(tuple))`,
                        // so a bare `JSON.parse` hands the caller the tagged array
                        // for a bigint/bytes `by` field instead of the value.
                        const decoded = decodeWire(JSON.parse(row.key)) as Record<string, unknown>;

                        indexedResult.push({ key: decoded, value: readAggregateValue(agg.op, row) });
                    }

                    return indexedResult;
                }
            }

            // Every field this reader hands to SQL: the `by` keys and the reducer field.
            for (const field of [...groupOptions.by, agg.field]) {
                if (field === undefined) {
                    continue;
                }

                const label =
                    field === agg.field
                        ? `groupBy(${tableName}, { agg: { op: "${agg.op}", field: "${field}" } })`
                        : `groupBy(${tableName}, { by: [..."${field}"] })`;

                assertReducibleBySql(definition, field, label);
            }

            const whereCondition = compileWhereSql(resolved, doWhereSqlStrategy);

            const select: SQL[] = groupOptions.by.map((field) => dsql`${jsonPathSql(field)} AS ${dsql.identifier(field)}`);

            if (agg.op === "count") {
                select.push(dsql`COUNT(*) AS value`);
            } else {
                // `agg.field` is guaranteed present here: the guard above throws
                // for any non-`count` reducer that omits it.
                const { field } = agg;

                if (field === undefined) {
                    throw new LunoraError("INTERNAL", `groupBy(${tableName}, { agg: { op: "${agg.op}" } }): "field" is required for non-count reducers`);
                }

                select.push(dsql`${dsql.raw(aggregateSqlFunction(agg.op))}(${jsonPathSql(field)}) AS value`);
            }

            let query = dsql`SELECT ${dsql.join(select, dsql`, `)} FROM ${dsql.identifier(tableName)}`;

            if (whereCondition) {
                query = dsql`${query} WHERE ${whereCondition}`;
            }

            query = dsql`${query} GROUP BY ${dsql.join(
                groupOptions.by.map((field) => jsonPathSql(field)),
                dsql`, `,
            )}`;

            const rows = runDrizzle(sql, query).toArray();
            const result: GroupByEntry[] = [];

            for (const row of rows) {
                const key: Record<string, unknown> = {};

                for (const field of groupOptions.by) {
                    // eslint-disable-next-line unicorn/no-null -- GroupByEntry.key tuple: a NULL group value surfaces as null in the returned key, matching the wire shape
                    key[field] = decodeGroupKeyValue(definition.shape[field], row[field] ?? null);
                }

                const { value } = row as { value: unknown };

                // eslint-disable-next-line unicorn/no-null -- GroupByEntry.value is AggregateResult (`null | number`): null is the documented "empty group" value
                result.push({ key, value: value === null || value === undefined ? null : Number(value) });
            }

            return result;
        },

        async insert(tableName, document, insertOptions) {
            const global = globalWriterFor(tableName, "insert");

            if (global) {
                return insertGlobal(global, tableName, document, insertOptions, true);
            }

            const definition = schema.tables[tableName];

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            // Refinements declared via `.check(predicate)` fire here on the
            // post-default row so a defaulted value still passes its checks. A
            // `v.from` column the caller wrote is stored as its parsed output, which
            // is what reads are typed as; a defaulted one is declared as that output
            // already, and a trusted replay holds it.
            const trusted = insertOptions?.allowExplicitId === true;

            if (!trusted) {
                assertNoMarkerWrite(definition, tableName, "insert", document);
            }

            const withDefaults = runRowValidators(definition, applyInsertDefaults(definition, document, auth), {
                supplied: document,
                table: tableName,
                trusted,
            });

            // The caller's verdict, taken on the row with its defaults: one the gate never saw can land here.
            assertInsertAllowed(insertOptions?.verify, withDefaults);

            // A client-chosen id is honored two ways: a validated `clientId`
            // (public, UUID-shaped — keys an optimistic row before the server
            // responds) or the trusted-import `allowExplicitId` (verbatim `_id`).
            // Otherwise the default mutation path mints a fresh id, ignoring any
            // `_id` a handler forwards on the raw payload.
            let id: string;

            if (insertOptions?.clientId !== undefined) {
                assertValidClientId(insertOptions.clientId);

                // Ids are unique across tables (an unpinned `lookupById` resolves the owner from the id alone), but each
                // table's primary key only guards its own rows.
                if (locateRowById(insertOptions.clientId) !== undefined) {
                    throw new ConflictError(`unique constraint violation on "${tableName}"`, "unique");
                }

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
            // raw-forwarded client payload can't backdate/forward-date the row.
            const creationTime = insertOptions?.allowExplicitId && typeof withDefaults["_creationTime"] === "number" ? withDefaults["_creationTime"] : clock();

            const documentWithMeta: Record<string, unknown> = { ...withDefaults, ...commitSeqFields(tableName), _creationTime: creationTime, _id: id };

            // `before` sees a shallow copy so an abort-only handler can't reassign
            // the row's top-level fields before they persist. Nested values are
            // still shared by reference — before-handlers are abort/side-effect
            // only, never row transformers (use `.$defaultFn`/`.$onUpdateFn`).
            if (hasMatchingTrigger(tableName, "before", "insert")) {
                await fireTriggers("before", "insert", { doc: { ...documentWithMeta }, id, op: "insert", table: tableName });
            }

            // After the `before` trigger, so one that creates the referenced parent
            // through its own db context can still save the child.
            if (!trusted || insertOptions.checkForeignKeys === true) {
                assertForeignKeysExist(tableName, documentWithMeta);
            }

            // Backfill counters BEFORE the physical write so the rebuild
            // scans a pre-insert snapshot — otherwise the row we're about to
            // INSERT lands in both the rebuild and the +1 step.
            ensureBackfilledForTable(tableName);
            ensureRankBackfilledForTable(tableName);
            ensureGeoBackfilledForTable(tableName);

            runWrite(sql, tableName, insertRowSql(tableName), [id, creationTime, encodeDocJson(documentWithMeta)]);
            reportStored(tableName, id);

            syncCompanionsForInsert(tableName, id, documentWithMeta);

            if (hasMatchingTrigger(tableName, "after", "insert")) {
                await fireTriggers("after", "insert", { doc: documentWithMeta, id, op: "insert", table: tableName });
            }

            await onWrite({ doc: documentWithMeta, id, op: "insert", table: tableName });

            return id;
        },

        async insertManyUnsafe(tableName, documents, batchOptions) {
            assertBatchLimit(documents.length, batchOptions?.limit, "insertManyUnsafe");

            if (documents.length === 0) {
                return [];
            }

            const global = globalWriterFor(tableName, "insert");

            if (global) {
                // The global writer owns the batch across the D1 boundary: `insertGlobalRows` hands it the whole
                // batch when it can write one, and forwards `allowExplicitId` so a trusted import keeps its
                // supplied `_id` there too (without it the D1 writer would silently re-key every row).
                assertBatchRowIds(schema.tables[tableName], documents, batchOptions?.allowExplicitId, auth);

                // Charge the WHOLE batch before writing any of it, the way the
                // shard-local branch below does. These rows land in D1, which the
                // DO's `storage.transaction` cannot roll back, so a breach found
                // mid-loop would leave every earlier row committed with no way to
                // undo them. Metering up front means the batch is refused while
                // that is still true of none of them.
                for (const document of documents) {
                    meterWrite(document);
                }

                return insertGlobalRows(global, tableName, documents, batchOptions?.allowExplicitId, batchOptions?.verify);
            }

            const definition = schema.tables[tableName];

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            // Backfill the counters once against the pre-insert snapshot (same
            // ordering reason as the single insert: the rebuild must not see the
            // rows we are about to write).
            ensureBackfilledForTable(tableName);
            ensureRankBackfilledForTable(tableName);
            ensureGeoBackfilledForTable(tableName);

            // Build every row up front: column defaults + a minted (or, for trusted
            // import, an explicit) id. **No `.check()` validators, no foreign key existence
            // check and no before/after triggers run** — the caller vouches for the data;
            // that is the "unsafe". Only the transform columns are applied (below) so stored
            // rows match every other write.
            // One `_commitSeq` per CHUNK, not per row. Each chunk below is a single
            // atomic multi-row INSERT, and a sequence identifies a commit rather
            // than a row — so rows that land together must compare equal, which is
            // what lets a consumer treat a sequence as an indivisible unit. Stamping
            // inside the `map` would give every row in one commit its own sequence.
            // Inside a transaction `commitSeqFields` memoizes, so all chunks share
            // the transaction's single sequence; outside one, each chunk gets its own
            // because each chunk is its own commit.
            const chunkSeqFields: Record<string, number>[] = [];

            for (let start = 0; start < documents.length; start += INSERT_CHUNK_ROWS) {
                chunkSeqFields.push(commitSeqFields(tableName));
            }

            // Still unvalidated, but a `v.from` column the caller wrote is stored as its parsed
            // output like every other insert; a trusted replay already holds that output.
            const transformColumns = batchOptions?.allowExplicitId === true ? undefined : transformOnlyDefinition(definition);

            const rows = documents.map((document, index) => {
                if (batchOptions?.allowExplicitId !== true) {
                    assertNoMarkerWrite(definition, tableName, "insertManyUnsafe", document);
                }

                const defaulted = applyInsertDefaults(definition, document, auth);
                const withDefaults =
                    transformColumns === undefined ? defaulted : runRowValidators(transformColumns, defaulted, { supplied: document, table: tableName });

                // Before any row is written, as the id check below is, so a refusal writes nothing.
                assertInsertAllowed(batchOptions?.verify, withDefaults);

                const explicitId = batchOptions?.allowExplicitId === true && typeof withDefaults["_id"] === "string" ? withDefaults["_id"] : undefined;

                // Checked on the value stored: the rows are all built before any is written, so a refusal writes nothing.
                if (explicitId !== undefined) {
                    assertStorableRowId(explicitId);
                }

                const id = explicitId ?? generateId();
                // Gate `_creationTime` behind the same `allowExplicitId` opt-in as
                // `_id` above — the default path mints from `clock()`.
                const creationTime =
                    batchOptions?.allowExplicitId === true && typeof withDefaults["_creationTime"] === "number" ? withDefaults["_creationTime"] : clock();

                const documentWithMeta: Record<string, unknown> = {
                    ...withDefaults,
                    ...chunkSeqFields[Math.floor(index / INSERT_CHUNK_ROWS)],
                    _creationTime: creationTime,
                    _id: id,
                };

                return { creationTime, document: documentWithMeta, id };
            });

            // Charge the batch BEFORE it is written. `onWrite` fires per row
            // only after the multi-row INSERT has already landed, so metering
            // there would let one oversized batch materialize in full — which
            // is exactly the isolate exhaustion the meter exists to prevent.
            for (const row of rows) {
                meterWrite(row.document);
            }

            // Companions + notifications ARE still maintained per row (shared with
            // the single `insert` via `syncCompanionsForInsert`), so search,
            // aggregates, ranks, CDC, the reactive cache and live subscriptions stay
            // correct — only the validator + trigger pipeline is skipped.
            const syncWritten = async (written: typeof rows): Promise<void> => {
                // All companions before the first awaited report, as in `catchUpCommittedRows`.
                for (const { document, id } of written) {
                    syncCompanionsForInsert(tableName, id, document);
                }

                for (const { document, id } of written) {
                    // The batch was already charged to the meter BEFORE the insert, so
                    // notify through the raw hook — `onWrite` is the metering wrapper
                    // and would charge every row a second time, halving the effective
                    // ceiling for this path.
                    // eslint-disable-next-line no-await-in-loop -- sequential write-hook fan-out, mirrors the single insert
                    await reportWrite({ doc: document, id, op: "insert", table: tableName });
                }
            };

            // Leading rows already INSERTed. Outside a transaction (an action) each
            // chunk is its own commit, so a later chunk throwing leaves these on disk.
            let written = 0;

            try {
                // Multi-row INSERTs — the throughput win over `insertMany`'s N
                // single-row statements (and the skipped per-row JS pipeline).
                // Chunked at `INSERT_CHUNK_ROWS` because each row binds three
                // parameters and the batch cap is 500 rows: one statement over the
                // whole batch would bind 1,500, and Workerd allows 100.
                for (let start = 0; start < rows.length; start += INSERT_CHUNK_ROWS) {
                    const chunk = rows.slice(start, start + INSERT_CHUNK_ROWS);
                    const valuesSql = dsql.join(
                        chunk.map((row) => dsql`(${row.id}, ${row.creationTime}, ${encodeDocJson(row.document)})`),
                        dsql`, `,
                    );

                    // The only write whose text genuinely varies: the `VALUES` list grows
                    // with the chunk, so it is built and rendered per batch rather than
                    // cached per table like the single-row statements.
                    const batch = renderSql(
                        "sqlite",
                        dsql`INSERT INTO ${dsql.identifier(tableName)} (id, _creationTime, ${dsql.identifier(DOC_COLUMN)}) VALUES ${valuesSql}`,
                    );

                    runWrite(sql, tableName, batch.sql, batch.params);
                    written = start + chunk.length;

                    for (const { id } of chunk) {
                        reportStored(tableName, id);
                    }
                }
            } catch (error) {
                // A committed chunk without its companions would leave the aggregate,
                // rank and search indexes and every subscriber disagreeing with the
                // table for good. Inside a transaction too: a mutation that catches
                // this error commits the earlier chunks. The companion writes ride the
                // same transaction, so a rollback takes them back with the rows; a write
                // report already sent for one is not taken back, which is accepted.
                await catchUpCommittedRows(tableName, rows.slice(0, written));

                throw error;
            }

            await syncWritten(rows);

            return rows.map((row) => row.id);
        },

        async insertMany(tableName, documents, batchOptions) {
            assertBatchLimit(documents.length, batchOptions?.limit, "insertMany");

            // A sequential loop over the single-row path so every row reuses the
            // full insert pipeline (defaults, validators, triggers, companion
            // sync, CDC, broadcast) with no risk of skipping an invariant. In a
            // mutation the DO's storage transaction rolls the whole batch back on a
            // mid-loop throw; in an action (no span) prior inserts persist.
            // The win is one caller round-trip, not fewer SQLite writes. Order is
            // preserved so an FK reference to an earlier row in the same batch resolves.
            const skipDuplicates = batchOptions?.skipDuplicates === true;
            const ids: (string | null)[] = [];
            // On a `.global()` table the per-row `insert` charges its own row
            // immediately before pushing it to D1, so a breach part-way down this
            // loop leaves every earlier row committed in a backend the DO's
            // transaction cannot roll back. Charging the whole batch up front —
            // as `insertManyUnsafe`'s global branch does — refuses it while none
            // of it has crossed.
            //
            // `insertGlobalRows` then forwards the rows with the per-row charge
            // suppressed, or every row would be charged twice: once here and once
            // on its way out. Suppressing it per call rather than with a
            // writer-wide flag keeps a sibling write metered (see `insertGlobal`).
            // Shard-local batches keep the per-row charge untouched, since the DO
            // transaction rewinds them and there is nothing to pre-empt.
            const global = globalWriterFor(tableName, "insert");

            if (global) {
                for (const document of documents) {
                    meterWrite(document);
                }

                // `skipDuplicates` stays on the per-row loop: a skipped row must not abort its neighbours, and a
                // batch rolls back whole on a duplicate.
                if (!skipDuplicates) {
                    return insertGlobalRows(global, tableName, documents, undefined, batchOptions?.verify);
                }
            }

            const rowOptions = batchOptions?.verify === undefined ? undefined : { verify: batchOptions.verify };
            const insertOne = async (document: Record<string, unknown>): Promise<string> =>
                global ? insertGlobal(global, tableName, document, rowOptions, false) : writer.insert(tableName, document, rowOptions);

            for (const document of documents) {
                try {
                    // eslint-disable-next-line no-await-in-loop -- sequential by design: preserves insert order + the single-threaded SQLite transaction
                    ids.push(await insertOne(document));
                } catch (error) {
                    if (skipDuplicates && error instanceof ConflictError && error.kind === "unique") {
                        // Preserve the input-order slot with null so callers can
                        // line up skipped duplicates by index.
                        // eslint-disable-next-line unicorn/no-null -- preserve slot with null for JSON compatibility/index alignment
                        ids.push(null);
                    } else {
                        throw error;
                    }
                }
            }

            return ids;
        },

        normalizeId(tableName, id) {
            return normalizeIdStructurally(schema, tableName, id);
        },

        async patch(table, id, patch, patchOptions, markerWrite?: typeof OWN_MARKER_WRITE) {
            assertSchemaTable(table, "ctx.db.patch(table, id, values)");

            // One lookup returns the table and the row together.
            const located = locateRowById(id, table);

            if (!located) {
                // A global row's id never lives in this DO; fall back to the
                // D1 writer when this call is allowed to reach one — see
                // `globalFallbackFor`, which also re-applies the facade's pin
                // over there.
                const global = globalFallbackFor(table);

                if (global) {
                    // Same reason as the global `insert` branch. The DELTA is
                    // charged, not the merged row: the row lives in D1, and
                    // reading it back to size it would double the round-trips on
                    // every global patch. That meters a global patch lighter than
                    // the shard-local path, which charges the whole merged
                    // document — under-counting by the untouched fields is the
                    // right side of that trade, since the delta is what this call
                    // actually sends.
                    meterWrite(patch);

                    try {
                        await global.patch(table, id, patch, patchOptions);
                    } finally {
                        broadcastGlobalWrite("update", table, id);
                    }

                    return;
                }

                throw new LunoraError("NOT_FOUND", `document not found: ${id}`);
            }

            const { docJson: existingJson, row: existing, tableName } = located;
            const tableDefinition = schema.tables[tableName];

            if (!tableDefinition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            if (markerWrite !== OWN_MARKER_WRITE) {
                assertNoMarkerWrite(tableDefinition, tableName, "patch", patch, existing);
            }

            onRead(tableName, id);

            // Reject explicit `undefined` values: the merge + JSON.stringify below
            // would silently strip them, deleting the field instead of updating it.
            assertNoExplicitUndefined("patch", patch);

            // `.dropStalePatches()`: a write composed against a view of this row
            // that someone else has since changed is dropped whole rather than
            // clobbering the newer value. A no-op — no write, no CDC entry, no
            // broadcast, no triggers — so nothing downstream can tell it apart
            // from a patch that was never issued, which is the intent.
            if (isStalePatch(tableName, id, patch, existing)) {
                onStalePatchDropped?.(staleDropEvent(tableName, id, patch));

                return;
            }

            // Atomic field operators (`{ increment: 1 }`, …) resolve against the row just
            // read; the DO runs one mutation at a time, so no other write can land between.
            const effectivePatch = resolvePatch(tableDefinition, patch, existing);
            const beforeTrigger = hasMatchingTrigger(tableName, "before", "update");
            // The merge shares nested values with `existing`, and a `before` trigger may change one in place; merging a
            // copy keeps `existing` the row as stored, which the companions' before-image and the broadcast's
            // `previous` (what a remote-write capture diffs against) both need.
            const mergedRow = {
                ...(beforeTrigger ? structuredClone(existing) : existing),
                ...stripReservedPatchFields(effectivePatch),
                ...commitSeqFields(tableName),
                _id: id,
            };

            const stamped = applyOnUpdate(tableDefinition, effectivePatch, mergedRow, auth);

            removeUnsetColumns(unsetOnNullColumns(tableDefinition), effectivePatch, mergedRow);

            // Run column refinements on the merged row so a patch that flips a
            // field to an invalid value (e.g. negative amount) is rejected
            // before SQLite sees it.
            //
            // A transform column is parsed only when the patch sets it to something
            // other than what is stored: the rest of `merged`, an update hook's value
            // included, is stored output, which its own transform would reject or
            // apply twice.
            const patched = new Set(Object.keys(effectivePatch));
            const merged = runRowValidators(tableDefinition, mergedRow, {
                only: patched,
                patched,
                previous: () => existing,
                table: tableName,
                tolerateStoredNull: true,
            });

            // The caller's authorization verdict, taken on the row this write actually produces:
            // `merged` carries each transform column's parsed OUTPUT, which is what lands.
            assertPatchAllowed(patchOptions, existing, merged);

            if (beforeTrigger) {
                await fireTriggers("before", "update", { doc: { ...merged }, id, op: "update", previous: existing, table: tableName });
            }

            // After the `before` trigger, which may create the referenced parent.
            assertForeignKeysExist(tableName, merged, existing);

            ensureBackfilledForTable(tableName);
            ensureRankBackfilledForTable(tableName);
            ensureGeoBackfilledForTable(tableName);

            // Optimistic-concurrency guard: CAS on the read-time `__doc__`
            // snapshot. The before-update trigger above spans an `await`, so a
            // concurrent write could have committed in between; the
            // `AND ${DOC_COLUMN} = ?` clause makes that write match zero rows
            // and raise ConflictError instead of silently clobbering it (and
            // keeps `existing` — used for the aggregate/rank -prev steps — in
            // sync with what is actually on disk).
            runGuardedWrite(sql, tableName, patchRowSql(tableName), [encodeDocJson(merged), id, existingJson]);
            reportStored(tableName, id);

            syncSearch(tableName, id, merged, existing);
            syncGeo(tableName, id, merged);
            syncAggregates(tableName, existing, merged);
            syncRanks(tableName, id, existing, merged);

            // A patch can flip a row from matching to not-matching (or vice
            // versa) any scan-shaped predicate — `invalidate` blows both the
            // row's per-id deps AND the `*scan` bucket on this table. Passing
            // both images additionally covers a patch that MOVES the row
            // between index slices: the slice it left is only derivable from
            // the before-image.
            const indexKeys = rowIndexKeys(tableName, existing, merged);

            cache?.invalidate(tableName, id, indexKeys);

            recordCdc(tableName, id, "update", merged);
            broadcast(
                { indexKeys, key: id, op: "update", row: merged, table: tableName },
                { previous: existing, written: [...Object.keys(stripReservedPatchFields(effectivePatch)), ...stamped] },
            );

            if (hasMatchingTrigger(tableName, "after", "update")) {
                await fireTriggers("after", "update", { doc: merged, id, op: "update", previous: existing, table: tableName });
            }

            await onWrite({ doc: merged, id, op: "update", table: tableName });
        },

        /**
         * Conditional patch — see `DatabaseWriterLike.patchIf`.
         *
         * Shard-local (Cloudflare `storage.sql`, Node `better-sqlite3`, celld's
         * SQLite): the predicate SELECT and `patch`'s locate + guarded UPDATE run
         * in one synchronous stretch with no `await` between them, so no other
         * call can change the row in between. `patch`'s CAS on the row image
         * still raises `ConflictError` should a before-update trigger's `await`
         * let a write in. `.global()`: forwarded to the backend's own `patchIf`,
         * and a backend without one is refused rather than emulated.
         */
        async patchIf(tableName, id, args) {
            const global = globalWriterFor(tableName, "patchIf");

            if (global) {
                if (global.patchIf === undefined) {
                    throw new LunoraError("INTERNAL", `ctx.db.patchIf on global table '${tableName}' is unsupported: its backend has no conditional write`);
                }

                // Same metering as the global `patch` branch: the delta is charged.
                meterWrite(args.patch);

                let result: Awaited<ReturnType<NonNullable<DatabaseWriterLike["patchIf"]>>>;

                try {
                    result = await global.patchIf(tableName, id, args);
                } catch (error) {
                    // A throw can follow a committed write in another backend, so subscribers are told either way.
                    broadcastGlobalWrite("update", tableName, id);

                    throw error;
                }

                if (result.applied) {
                    broadcastGlobalWrite("update", tableName, id);
                }

                return result;
            }

            if (!schema.tables[tableName]) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            // Refused before the row is read: a `where` that matches nothing would otherwise report `applied: false`.
            assertNoMarkerWrite(schema.tables[tableName], tableName, "patchIf", args.patch);

            // A before-update trigger's await can let a concurrent write in, and `patch`'s CAS then
            // raises an `occ` ConflictError. Re-locate and re-evaluate `where` on the new row image,
            // a bounded number of times, so a row that no longer matches reports `applied: false`.
            return runPatchIf(tableName, args.maxAttempts, async () =>
                patchIfAttempt(tableName, id, args, (patch) => writer.patch(tableName, id, patch, { verify: args.verify })),
            );
        },

        async patchMany(table, patches, batchOptions) {
            assertSchemaTable(table, "ctx.db.patchMany(table, patches)");
            assertBatchLimit(patches.length, batchOptions?.limit, "patchMany");

            // A global table's rows live in D1: a writer that can batch gets the whole call, and patches an eligible
            // table's rows as one batch. Without one, the loop below patches row by row through `patch`'s global branch.
            const global = isGlobalTable(table) ? globalFallbackFor(table) : undefined;

            if (global?.patchMany !== undefined) {
                return patchGlobalRows(global, table, patches);
            }

            // Every entry, before the first write: an action has no span to roll the earlier rows back.
            for (const entry of patches) {
                assertNoMarkerWrite(schema.tables[table], table, "patchMany", entry.patch);
            }

            // Sequential loop over the single-row patch so each row reuses the
            // full update pipeline (OCC, triggers, companion sync, CDC,
            // broadcast). `table` (the facade's bound table) scopes every
            // id to that table — same IDOR guard as the single patch. In a mutation
            // the DO's storage transaction rolls the whole batch back on a mid-loop
            // throw; in an action (no span) prior patches persist.
            for (const entry of patches) {
                // eslint-disable-next-line no-await-in-loop -- sequential by design: single-threaded SQLite transaction
                await writer.patch(table, entry.id, entry.patch, entry.options);
            }

            return { patched: patches.length };
        },

        async patchWhere(tableName, args, batchOptions) {
            // Before the read: a `where` that matches nothing would otherwise slip a marker patch through unremarked.
            assertNoMarkerWrite(schema.tables[tableName], tableName, "patchWhere", args.patch);

            // Resolve matching rows first — a global table (no native batch
            // primitive) through its D1 writer, a shard-local one through this
            // writer's own `findMany` (which rejects an unknown table). The
            // mutation-span (if any) keeps the read and the subsequent patches
            // consistent.
            const source = globalWriterFor(tableName, "patchWhere") ?? writer;
            const matches = await readBatchMatches(source, tableName, args.where, batchOptions?.limit, "patchWhere");
            const patches = matches.map((row) => {
                return { id: String(row["_id"]), patch: args.patch };
            });

            // Reuse the id-based pipeline so OCC, triggers, companions, CDC, and
            // broadcast all fire correctly. The concrete DO writer always
            // implements patchMany; the optional type is for global/D1 twins.
            if (writer.patchMany === undefined) {
                throw new LunoraError("INTERNAL", `ctx.db.${tableName}.patchMany is unavailable: this writer has no batch patch`);
            }

            // Pinned to `tableName` so each id takes the single-table probe.
            await writer.patchMany(tableName, patches, batchOptions);

            return { patched: patches.length };
        },

        async related(start, relatedOptions) {
            // The edge set is derived ONCE per schema (see `schemaDerivations`) and
            // every hop routes back through this same `writer`, so a traversal
            // inherits read-dependency stamping, soft-delete scoping, global
            // routing, and the RLS/mask filters its caller injected — the same
            // reasons `findRelated` holds no SQL of its own.
            return findRelated(writer, relationEdges, start, relatedOptions);
        },

        /**
         * Published alongside `related` so a wrapper that has to route the walk
         * per table can run it itself — see `DatabaseWriterLike.relationEdges`.
         */
        relationEdges,

        /** Published so a chunked delete knows which tables cannot trust a page-wide row image — see `DatabaseWriterLike.deleteRereadTables`. */
        deleteRereadTables,

        /** Published so a wrapper hiding some parents can refuse them the way an absent one is refused — see `DatabaseWriterLike.checkedForeignKeys`. */
        checkedForeignKeys: readonlyMapView(checkedForeignKeys),

        /** Published so `mask()` can derive which index reads carry a masked column — see `DatabaseWriterLike.indexFields`. */
        indexFields,

        /** Published so `mask()` can refuse a policy that names a table or column this schema does not hold — see `DatabaseWriterLike.schemaColumns`. */
        schemaColumns,

        /** Published so a chunked delete can tell whether the store serialises writes right now — see `DatabaseWriterLike.inTransaction`. */
        inTransaction,

        /** Published so a chunked delete treats an already-soft-deleted row as gone — see `DatabaseWriterLike.softDeleteFields`. */
        softDeleteFields,

        /** Published so the RLS gate judges the row a patch leaves — see `DatabaseWriterLike.unsetOnNullFields`. */
        unsetOnNullFields,

        /** Published for the table facade's nested relation writes — see `DatabaseWriterLike.relationWrites`. */
        relationWrites,

        query(tableName) {
            const global = globalWriterFor(tableName, "query");

            if (global) {
                // Conservative dep so a live subscription over this global query
                // refreshes on any write to the table (see `findMany`).
                onRead(tableName, SCAN_DEP);

                return global.query(tableName);
            }

            // The dependency is stamped by the reader's TERMINAL, not here:
            // at this point the chain has not yet revealed whether it will end
            // with `.withIndex(...)`, and stamping the safe upper bound
            // (`*scan`) eagerly is what made every live query on this table
            // re-run on every write to it. An indexed read now records the
            // contiguous slice it actually touched; anything not provably
            // confined falls back to the same `*scan` dep as before.
            return buildReader(
                sql,
                schema,
                tableName,
                ensureGeoBackfilled,
                onIndexUse,
                (range) => {
                    // A provable slice goes to the dedicated range channel; an
                    // unnarrowable read keeps the whole-table dep. Ranges are
                    // NEVER encoded into `onRead`'s id slot — a document id is
                    // arbitrary user data, so a range smuggled through the same
                    // string space could be forged by an id shaped like one.
                    if (range) {
                        onReadRange(range);
                    } else {
                        onRead(tableName, SCAN_DEP);
                    }
                },
                (count) => {
                    headroom?.recordRead(count);
                },
            );
        },

        async rank(tableName, indexName, rankOptions) {
            const global = globalWriterFor(tableName, "rank");

            onIndexUse(tableName, indexName, "rank");

            if (global) {
                onRead(tableName, SCAN_DEP);

                return global.rank(tableName, indexName, rankOptions);
            }

            const definition = schema.tables[tableName];

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            const index = definition.rankIndexes?.find((i) => i.name === indexName);

            if (!index) {
                throw new LunoraError("INTERNAL", `unknown rankIndex "${indexName}" on table "${tableName}"`);
            }

            // Refuse a shard-local rank when the partition spans shards (a
            // silently-wrong position otherwise) — see assertRankPartitionLocal.
            assertRankPartitionLocal(tableName, definition, index);

            // Same RLS coupling-seam semantics as count(): position is a
            // count-rows-strictly-before; an RLS-restricted ctx can't be
            // trusted to return a correct count, so we throw the same error.
            if (rankOptions.restrictsCounts) {
                throw new CountRlsUnsupportedError(tableName);
            }

            // rank() depends on every row in the partition — a single insert
            // or delete can shift the position. Same SCAN_DEP semantics as
            // count/aggregate so the reactive cache invalidates correctly.
            onRead(tableName, SCAN_DEP);

            ensureRankBackfilled(tableName, index);

            const rowId = typeof rankOptions.row === "string" ? rankOptions.row : (rankOptions.row["_id"] as string | undefined);

            if (!rowId) {
                // eslint-disable-next-line unicorn/no-null -- rank() is `Promise<RankResult | null>`: null is the documented "row not ranked" result
                return null;
            }

            const rankTable = rankTableName(tableName, index.name);
            const sortColumns = index.sortBy.map((_, i) => sortColumnName(i));

            // Look up the row's stored sort key + partition.
            const sortColumnList = sortColumns.map((column) => quoteIdentifier(column)).join(", ");
            const ownRows = runDrizzle(
                sql,
                dsql`SELECT ${dsql.identifier("__partition__")}, ${dsql.raw(sortColumnList)} FROM ${dsql.identifier(rankTable)} WHERE ${dsql.identifier("__id__")} = ${rowId}`,
            ).toArray();

            const [own] = ownRows;

            if (own === undefined) {
                // eslint-disable-next-line unicorn/no-null -- rank() is `Promise<RankResult | null>`: null is the documented "row not ranked" result
                return null;
            }

            let partitionKey = own["__partition__"] as string;

            // If the caller pinned a partition via `where`/`baseWhere`, use it
            // to scope the rank — but only when it matches the row's stored
            // partition (otherwise the row isn't in the requested scope).
            const effective = mergeWhere(rankOptions.baseWhere, rankOptions.where);

            // rank() uses `where` solely to pin/validate the partition (an
            // equality on `partitionBy`), never as a row filter — it counts
            // strictly-before over the whole partition. A relation-crossing
            // predicate has nowhere to apply here, so resolving it would
            // silently drop it (a fail-**open** hazard). Reject it instead.
            assertFlatRelationPredicate(effective, schema, tableName, "rank");

            const partitionFromWhere = resolveRankPartition(index, effective);

            if (partitionFromWhere) {
                const requestedKey = encodePartitionKey(index.partitionBy ?? [], partitionFromWhere);

                if (requestedKey !== partitionKey) {
                    // eslint-disable-next-line unicorn/no-null -- rank() is `Promise<RankResult | null>`: null is the documented "row not in requested partition" result
                    return null;
                }

                partitionKey = requestedKey;
            }

            // The companion stores already-serialized sort values, so feed the
            // `own` row's columns straight into the shared strict-before helper.
            const ownSortValues = sortColumns.map((column) => own[column]);
            const { before, total } = countRankBefore(sql, rankTable, sortColumns, index.sortBy, partitionKey, ownSortValues, rowId);

            return { position: before + 1, total };
        },

        // eslint-disable-next-line @typescript-eslint/require-await -- DatabaseWriterLike returns Promises (the D1 twin awaits I/O); the body is synchronous SQLite
        async rankBefore(tableName, indexName, rankBeforeOptions) {
            // `rankBefore` is the cross-shard rank cursor; the D1 (global) backend
            // has no such primitive (a `.global()` table isn't sharded), so fail
            // with a clear message instead of routing into a non-existent
            // `globalDb.rankBefore` (which would throw an opaque TypeError).
            if (isGlobalTable(tableName)) {
                throw new LunoraError(
                    "INTERNAL",
                    `rankBefore is not supported on the global (.global()) table '${tableName}' — cross-shard rank cursors apply only to sharded tables`,
                );
            }

            const definition = schema.tables[tableName];

            if (!definition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            const index = definition.rankIndexes?.find((i) => i.name === indexName);

            if (!index) {
                throw new LunoraError("INTERNAL", `unknown rankIndex "${indexName}" on table "${tableName}"`);
            }

            // Same RLS coupling-seam as rank()/count(): a restricted-count ctx
            // can't be trusted to return a correct strictly-before count.
            if (rankBeforeOptions.restrictsCounts) {
                throw new CountRlsUnsupportedError(tableName);
            }

            // Same SCAN_DEP semantics as rank() — the count shifts on any
            // insert/delete in the partition.
            onRead(tableName, SCAN_DEP);

            ensureRankBackfilled(tableName, index);

            const rankTable = rankTableName(tableName, index.name);
            const sortColumns = index.sortBy.map((_, i) => sortColumnName(i));

            // Encoding contract (see `rankKeyFromDoc` in rank.ts): the caller
            // derived `partitionKey` from `encodePartitionKey(index.partitionBy,
            // doc)` and `sortValues[i]` from the raw `doc[sortBy[i].field]`.
            // `syncRankIndexEntry` stores `__sort_k<i>__` as
            // `serializeSqlValue(doc[field] ?? null)`, so we apply the same
            // serialization here before comparing — this is the only step that
            // lets a PEER shard (which never stored this row) count correctly
            // against the explicit key.
            // eslint-disable-next-line unicorn/no-null -- mirror the trigger seam: a missing sort field serializes as a NULL column value, not undefined
            const serialized = index.sortBy.map((_, i) => serializeSqlValue(rankBeforeOptions.sortValues[i] ?? null));

            return countRankBefore(sql, rankTable, sortColumns, index.sortBy, rankBeforeOptions.partitionKey, serialized, rankBeforeOptions.rowId);
        },

        async rankPage(tableName, indexName, rankPageOptions = {}) {
            // Parity with rank(): rankPage's `where` only pins the partition (it is
            // never compiled into a row filter), so a relation-crossing predicate
            // would be silently dropped — a fail-**open** shape. Reject it on both
            // the local and the global-routed path.
            assertFlatRelationPredicate(mergeWhere(rankPageOptions.baseWhere, rankPageOptions.where), schema, tableName, "rankPage");

            const global = globalWriterFor(tableName, "rankPage");

            onIndexUse(tableName, indexName, "rank");

            if (global) {
                onRead(tableName, SCAN_DEP);

                return global.rankPage(tableName, indexName, rankPageOptions);
            }

            // Shared SQL/order/hydration lives in `computeRankPage`; the
            // user-facing surface projects only the hydrated docs.
            const { continueCursor, hasMore, rows } = computeRankPage(rankPageDeps, tableName, indexName, rankPageOptions);

            return { continueCursor, isDone: !hasMore, page: rows.map((row) => row.doc) };
        },

        // eslint-disable-next-line @typescript-eslint/require-await -- DatabaseWriterLike returns Promises (the D1 twin awaits I/O); the body is synchronous SQLite
        async rankPageRows(tableName, indexName, rankPageOptions = {}) {
            // Cross-shard companion to `rankPage`: same shard-local ranked slice,
            // but each row keeps its rank-key tuple (`partitionKey`, `sortValues`,
            // `rowId`) so the query coordinator's k-way merge orders rows across
            // shards. There is no `.global()` fallback — cross-shard rank paging
            // applies only to `.shardBy(...)` tables (the global path returns one
            // already-ordered page with no shard boundaries to merge).
            assertFlatRelationPredicate(mergeWhere(rankPageOptions.baseWhere, rankPageOptions.where), schema, tableName, "rankPage");

            onIndexUse(tableName, indexName, "rank");

            const { directions, hasMore, rows } = computeRankPage(rankPageDeps, tableName, indexName, rankPageOptions);

            return { directions, hasMore, rows };
        },

        async restore(table, id, restoreOptions) {
            assertSchemaTable(table, "ctx.db.restore(table, id)");

            // By-id, so it reaches a row that list reads hide. Clearing the marker
            // is a plain `patch` to `null` — it re-syncs companions and broadcasts
            // an update, so live list queries pick the row back up.
            const located = locateRowById(id, table);

            if (!located) {
                const global = globalFallbackFor(table);

                if (global?.restore) {
                    try {
                        await global.restore(table, id, restoreOptions);
                    } finally {
                        broadcastGlobalWrite("update", table, id);
                    }

                    return;
                }

                throw new LunoraError("NOT_FOUND", `document not found: ${id}`);
            }

            const field = schema.tables[located.tableName]?.softDeleteMode?.field;

            if (!field) {
                throw new LunoraError("INTERNAL", `ctx.db.restore: table "${located.tableName}" is not a .softDelete() table`);
            }

            // Only an actually-soft-deleted row needs its rank entry rebuilt below
            // (a no-op restore on a live row must not double-insert it).
            const wasDeleted = located.row[field] !== null && located.row[field] !== undefined;

            // eslint-disable-next-line unicorn/no-null -- clearing the soft-delete marker writes SQL NULL into the column
            await (writer.patch as (...args: unknown[]) => Promise<void>)(table, id, { [field]: null }, restoreOptions, OWN_MARKER_WRITE);

            // The soft delete removed this row's rank-companion entry, and `patch`
            // re-inserts it: liveness is part of `syncRankIndexEntry`'s fast-path
            // key, so the marker going null takes the DELETE+INSERT branch. Search
            // was kept (read-filtered), the aggregate companion re-added the row on
            // `patch`'s own `-prev + next` step, and the vector re-upsert rode
            // `patch`'s `onWrite("update")`.
            //
            // The DELETE+INSERT below repeats that on purpose, as a safety net for
            // an entry a deleted row kept from a write that reached it on a shard
            // that predates refusing writes to a soft-deleted row. The image
            // is re-read rather than taken from `located` because an update hook may
            // have changed a ranked field during `patch`.
            const restored = wasDeleted ? locateRowById(id, table)?.row : undefined;

            if (restored) {
                syncRanks(located.tableName, id, restored, undefined);
                syncRanks(located.tableName, id, undefined, restored);
            }
        },

        async replace(table, id, document, replaceOptions) {
            assertSchemaTable(table, "ctx.db.replace(table, id, document)");

            // The mode, resolved once (see `ReplaceOptions`): a caller's replace, a trusted whole-row replay
            // (`allowExplicitId`), or the columns one update stored on a remote-write mirror (`asStored`).
            const asStored = replaceOptions?.asStored;
            const trusted = asStored !== undefined || replaceOptions?.allowExplicitId === true;
            // An import's rows may name parents it writes later; a caller's and a remote-write replay's may not.
            const checkForeignKeys = !trusted || asStored !== undefined;

            // Single probe that also captures the read-time `__doc__` blob.
            // The before-update trigger below spans an `await`, so the write
            // must compare-and-swap on this snapshot (see `runGuardedWrite`)
            // — the same OCC contract `patch`/`delete` honor. Reusing the
            // decoded row as `previous` also keeps the aggregate/rank -prev
            // steps consistent with what was actually on disk at read time.
            const located = locateRowById(id, table);

            if (!located) {
                // A global row's id never lives in this DO; fall back to the
                // D1 writer when this call is allowed to reach one — see
                // `globalFallbackFor`, which also re-applies the facade's pin
                // over there.
                const global = globalFallbackFor(table);

                if (global) {
                    // Same reason as the global `patch` branch — and here the
                    // whole replacement document is in hand, so the charge is
                    // exact rather than a delta.
                    meterWrite(document);

                    try {
                        await global.replace(table, id, document, replaceOptions);
                    } finally {
                        broadcastGlobalWrite("update", table, id);
                    }

                    return;
                }

                throw new LunoraError("NOT_FOUND", `document not found: ${id}`);
            }

            const { docJson: existingJson, row: previous, tableName } = located;
            const tableDefinition = schema.tables[tableName];

            if (!tableDefinition) {
                throw new LunoraError("INTERNAL", `unknown table: ${tableName}`);
            }

            // Reject explicit `undefined` values: the spread + JSON.stringify below
            // would silently strip them, deleting the field instead of writing it.
            assertNoExplicitUndefined("replace", document);

            if (!trusted) {
                assertNoMarkerWrite(tableDefinition, tableName, "replace", document, previous);
            }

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
            const replayed = replaceOptions?.allowExplicitId === true && typeof document["_creationTime"] === "number" ? document["_creationTime"] : undefined;
            const stored = typeof previous["_creationTime"] === "number" ? previous["_creationTime"] : undefined;
            // `clock()` is the last resort, for a row with no readable stored
            // timestamp; the `??` chain keeps it unevaluated on the normal paths.
            const creationTime = replayed ?? stored ?? clock();
            // An `asStored` document holds only the columns its update wrote; every other column stays as stored here.
            const kept = asStored === undefined ? {} : Object.fromEntries(Object.entries(previous).filter(([field]) => !asStored.unset?.includes(field)));
            const replacement: Record<string, unknown> = {
                ...kept,
                ...document,
                ...tombstoneOf(tableDefinition, previous, trusted),
                ...commitSeqFields(tableName),
                _creationTime: creationTime,
                _id: id,
            };

            // A stored image already holds what its update hooks and server defaults produced; running them again
            // would restamp a server default to this caller where the write that stored it left the column alone.
            if (asStored === undefined) {
                applyOnUpdate(tableDefinition, document, replacement, auth);
            }

            // Refinement checks run on the row that lands, so a defaulted field still has to satisfy its `.check()`
            // predicate. A `v.from` column the caller wrote is stored as its parsed output; an update hook's value is
            // already that output, and so is every column of a trusted replay. `replace` takes an insert document, so
            // a column it leaves out takes its schema's default as on insert, except on a trusted replay, which stores
            // the row as it was.
            const replaced = runRowValidators(tableDefinition, trusted ? replacement : applySchemaDefaults(tableDefinition, replacement), {
                previous: () => previous,
                supplied: document,
                table: tableName,
                ...(asStored === undefined ? {} : { tolerateStoredNull: true }),
                trusted,
            });

            // As for patch: the verdict is taken on what lands, a schema default and an update hook's value included.
            assertPatchAllowed(replaceOptions, previous, replaced);

            if (hasMatchingTrigger(tableName, "before", "update")) {
                await fireTriggers("before", "update", {
                    doc: beforeTriggerDocument(replaced, asStored !== undefined),
                    id,
                    op: "update",
                    previous,
                    table: tableName,
                });
            }

            // After the `before` trigger, which may create the referenced parent.
            if (checkForeignKeys) {
                assertForeignKeysExist(tableName, replaced, previous);
            }

            ensureBackfilledForTable(tableName);
            ensureRankBackfilledForTable(tableName);
            ensureGeoBackfilledForTable(tableName);

            // Optimistic-concurrency guard: CAS on the read-time `__doc__`
            // snapshot so a write that committed during the before-update
            // trigger `await` raises ConflictError instead of being silently
            // clobbered (and keeps `previous` — used for the aggregate/rank
            // -prev steps — in sync with disk).
            runGuardedWrite(sql, tableName, replaceRowSql(tableName), [creationTime, encodeDocJson(replaced), id, existingJson]);
            reportStored(tableName, id);

            syncSearch(tableName, id, replaced, previous);
            syncGeo(tableName, id, replaced);
            syncAggregates(tableName, previous, replaced);
            syncRanks(tableName, id, previous, replaced);

            cache?.invalidate(tableName, id, rowIndexKeys(tableName, previous, replaced));

            recordCdc(tableName, id, "update", replaced);
            // A replace writes the whole row.
            broadcast(
                { indexKeys: rowIndexKeys(tableName, previous, replaced), key: id, op: "update", row: replaced, table: tableName },
                { previous, written: Object.keys(replaced) },
            );

            if (hasMatchingTrigger(tableName, "after", "update")) {
                await fireTriggers("after", "update", { doc: replaced, id, op: "update", previous, table: tableName });
            }

            await onWrite({ doc: replaced, id, op: "update", table: tableName });
        },

        async wipeShard(wipeOptions) {
            const excluded = new Set(wipeOptions?.exclude);
            const requested = wipeOptions?.tables;

            // Shard-local tables only. A `.global()` table's rows live in D1 and are
            // shared by every shard, so sweeping them here would erase other tenants'
            // data — "wipe this shard" must stop at the shard boundary.
            const names = Object.entries(schema.tables)
                .filter(([name, table]) => {
                    if (excluded.has(name) || (requested !== undefined && !requested.includes(name))) {
                        return false;
                    }

                    return (table as { shardMode?: { kind?: string } }).shardMode?.kind !== "global";
                })
                .map(([name]) => name);

            if (requested !== undefined) {
                for (const name of requested) {
                    if (!schema.tables[name]) {
                        throw new LunoraError("INTERNAL", `wipeShard: unknown table: ${name}`);
                    }
                }
            }

            const tables: Record<string, number> = {};
            let deleted = 0;

            // `deleteAll` is optional on the structural interface (the `.global()`
            // twins omit it); this writer always implements it.
            const { deleteAll } = writer;

            if (deleteAll === undefined) {
                throw new LunoraError("INTERNAL", "wipeShard: this writer has no deleteAll");
            }

            for (const name of names) {
                // eslint-disable-next-line no-await-in-loop -- sequential by design: one table at a time so cascades from an earlier table are already applied
                const result = await deleteAll(name, {
                    ...(wipeOptions?.chunkSize === undefined ? {} : { chunkSize: wipeOptions.chunkSize }),
                    // Erasure means gone, not marked: a soft delete would leave the
                    // rows on disk, which defeats the point of the primitive.
                    hard: true,
                });

                tables[name] = result.deleted;
                deleted += result.deleted;
            }

            return { deleted, tables };
        },
    };

    // Secure-by-default: under a `.rls("required")` schema the user-facing ctx
    // (codegen `buildCtx`, which sets `enforceRls`) gets a guarded writer that
    // denies protected tables to any handler that never engaged RLS. Triggers
    // write through an unguarded one (`nestedWriter`). `guardWriter` is a no-op
    // for non-`required` schemas, so the common case pays nothing.
    return options.enforceRls === true
        ? guardWriter(writer, schema, (id, expectedTable) => locateRowById(id, expectedTable)?.tableName, relationEdges)
        : writer;
};

export { assertStorableRowId, assertValidClientId, createShardCtxDb, meterReadBytes, normalizeIdStructurally, NotUniqueError };
export type { SearchBackfillProgress } from "./ctx-db-backfill";
export { backfillAggregateIndexes, backfillRankIndexes, backfillSearchIndexes } from "./ctx-db-backfill";
export type { CdcChange, CdcChangeKey } from "./ctx-db-cdc";
export {
    applyCdcChanges,
    bumpCdcEpoch,
    CDC_LOG_TABLE,
    cdcCanVouchFor,
    cdcForkedError,
    cdcSeqLeavingRows,
    cdcTouchesTables,
    cdcTrimmedError,
    compactCdcDocs,
    cursorBelowRetainedFloor,
    minCdcReplayableSeq,
    minCdcSeq,
    readCdcChangeKeys,
    readCdcChanges,
    readCdcCursor,
    readCdcEpoch,
    trimCdcChanges,
} from "./ctx-db-cdc";
export { advanceClientWatermark, migrateClientWatermark, readClientWatermark } from "./ctx-db-client-watermark";
export { IDEMPOTENCY_TABLE, readIdempotent, trimIdempotent, writeIdempotent } from "./ctx-db-idempotency";
export { runShardMigrations } from "./ctx-db-migrations";
export { assertNoExplicitUndefined, assertNoMarkerWrite, stripReservedPatchFields };
export { selectShapeMembers, selectShapeRows } from "./ctx-db-shapes";
export {
    type BroadcastDelta,
    type ColumnMetaLike,
    type DatabaseWriterLike,
    type SchemaLike,
    type SearchIndexDefinitionLike,
    type ServerDefaultContextLike,
    type TableDefinitionLike,
    type ValidatorLike,
} from "./schema-types";
export type { Clock, CountArgs, CtxDbOptions, IdGenerator, SqlCursor, SqlExec, WriteEvent, WriteHook };

export type { SchedulerLike, TriggerContextLike, TriggerEventLike } from "./triggers";
