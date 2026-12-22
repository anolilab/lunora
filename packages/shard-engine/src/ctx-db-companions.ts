/**
 * Companion-index maintenance, extracted from `ctx-db.ts`.
 *
 * This module owns the cohesive cluster that keeps a table's derived companion
 * indexes in step with a row write: the aggregate counters (`__agg_*`), the
 * rank companions (`__rank_*`), the geohash companions (`__geo_*`), and the FTS5
 * search shadow tables. It bundles the lazy first-touch backfills, the op-aware
 * `-prev + next` deltas, and the shared insert fan-out (`syncCompanionsForInsert`)
 * that also drives CDC, the reactive cache, and live-subscription broadcast.
 *
 * Backfill idempotency: an aggregate, rank or geohash rebuild is recorded durably under
 * its definition's signature (`ctx-db-companion-state`), so it runs once per
 * shard per definition — not once per ctx-db instance, which codegen builds per
 * dispatch. It runs BEFORE the triggering row write. The eager
 * `backfillAggregateIndexes` / `backfillRankIndexes` call the same
 * {@link ensureAggregateCompanion} / {@link ensureRankCompanion}.
 *
 * The maintenance functions need the DO writer's locals (`sql`, `schema`, the
 * read hook, the reactive cache, the CDC recorder, the subscription broadcast).
 * Those are threaded explicitly through {@link CompanionSyncDeps} rather than
 * captured from the writer closure, so the cluster reads as a pure function of
 * its dependencies — mirroring `ctx-db-rank-page`'s `RankPageDeps`.
 */

// eslint-disable-next-line import/no-extraneous-dependencies -- @lunora/search-core is a devDependency on purpose: packem inlines it into this bundle, so it is not a published runtime dep
import { analyzedSearchText, ftsTableName, searchTextUnchanged } from "@lunora/search-core";
import type { SQL } from "drizzle-orm";
import { sql as dsql } from "drizzle-orm";

import { readFieldPath } from "../../../shared/json-field-path";
import { aggregateSqlFunction, matchesStaticWhere } from "./aggregate-sql";
import type { AggregateTally } from "./aggregate-tally";
import { aggregateTableName, coerceAggregateNumber, encodeAggregateKey, foldAggregateTally } from "./aggregate-tally";
// Type-only imports for the structural surfaces the DO writer threads in — value
// imports would create a runtime cycle with `ctx-db.ts` (which imports this module).
import type { SchemaLike, SqlExec } from "./ctx-db";
import { aggregateSignature, geoSignature, rankSignature, readCompanionSignature, writeCompanionSignature } from "./ctx-db-companion-state";
import { runAll, runDrizzle } from "./do-exec";
import { DOC_COLUMN, geoTableName, isFtsAvailable, rowToDocument, serializeSqlValue, unwrapSql } from "./do-sql";
import { AGG_COUNT, AGG_KEY, AGG_VALUE, aggUpsertSql, jsonPathSql } from "./do-sql-drizzle";
// eslint-disable-next-line unicorn/prevent-abbreviations -- `param` is ./drizzle's exported bind-value helper; aliasing it here would hide which helper binds
import { param } from "./drizzle";
import { ftsPurgeDocument, ftsWriteDocument } from "./fts-companion";
import { encodeGeohash, geoIndexPrecision, readGeoPoint } from "./geo";
import { isLiveForCompanion } from "./query-args";
import { encodePartitionKey, matchesRankStaticWhere, rankTableName, sortColumnName } from "./rank";
import type { AggregateIndexDefinitionLike, GeoIndexDefinitionLike, RankIndexDefinitionLike } from "./schema-types";
import { WORKERD_SQLITE_LIMITS } from "./sql-engine";
import { mayHoldProjectedValue } from "./sql-projection";
import type { MutationDelta } from "./types";

/**
 * Whether none of the fields a rank index reads (partition / sort / static
 * `where`) differ between two row versions — the fast path that lets a patch of
 * an unrelated field skip companion maintenance.
 */
const rankIndexFieldsUnchanged = (index: RankIndexDefinitionLike, previous: Record<string, unknown>, next: Record<string, unknown>): boolean => {
    const fields = [...(index.partitionBy ?? []), ...index.sortBy.map((key) => key.field), ...(index.where ? Object.keys(index.where) : [])];

    // `where` keys may be dotted paths into an object column; read them the way the SQL and the matcher do.
    return fields.every((field) => readFieldPath(previous, field) === readFieldPath(next, field));
};

/** The rank companion's column list: `__id__, __partition__, __sort_k<i>__…`. */
const rankColumnsSql = (index: RankIndexDefinitionLike): SQL =>
    dsql.join(
        ["__id__", "__partition__", ...index.sortBy.map((_, i) => sortColumnName(i))].map((column) => dsql.identifier(column)),
        dsql`, `,
    );

/**
 * One row's rank-companion value tuple, in {@link rankColumnsSql} order: id,
 * canonical partition key, the serialized sort values. Shared by the single-row
 * insert and the chunked rebuild so the two encodings cannot diverge.
 */
const rankRowValuesSql = (index: RankIndexDefinitionLike, id: string, record: Record<string, unknown>): SQL => {
    const partitionKey = encodePartitionKey(index.partitionBy ?? [], record);
    // eslint-disable-next-line unicorn/no-null -- binds the rank sort column to SQLite: a missing sort field is a NULL column value, not undefined
    const sortValues = index.sortBy.map((key) => serializeSqlValue(record[key.field] ?? null));
    const valuesSql = dsql.join(
        [id, partitionKey, ...sortValues].map((value) => param(value)),
        dsql`, `,
    );

    return dsql`(${valuesSql})`;
};

/** INSERT one row's rank-companion entry. `columnsSql` is prebuilt via {@link rankColumnsSql}. */
const insertRankRow = (sql: SqlExec, rankTable: string, index: RankIndexDefinitionLike, columnsSql: SQL, id: string, record: Record<string, unknown>): void => {
    runDrizzle(sql, dsql`INSERT INTO ${dsql.identifier(rankTable)} (${columnsSql}) VALUES ${rankRowValuesSql(index, id, record)}`);
};

/** Rows read per page by {@link companionSourceRows}. */
const SOURCE_PAGE_ROWS = 1000;

/**
 * One full scan of `tableName`, decoded, keeping the rows a companion tallies:
 * live, and matching its static `where`. Read in primary-key pages, so a
 * rebuild holds one page in memory rather than the whole table, and no cursor
 * is open while the caller writes between pages (better-sqlite3 refuses a
 * write on a connection mid-iteration).
 *
 * Reads past the writer's read-byte meter: the rebuild is a one-page-at-a-time
 * self-heal, not the transaction's own read, and charging a whole table to it
 * would fail every write to that table until the companion could be rebuilt.
 */
const companionSourceRows = function* companionSourceRows(
    sql: SqlExec,
    tableName: string,
    softField: string | undefined,
    matchesWhere: (record: Record<string, unknown>) => boolean,
): Generator<Record<string, unknown>> {
    let after: string | undefined;

    for (;;) {
        const afterSql = after === undefined ? dsql`` : dsql` WHERE id > ${param(after)}`;
        const page = [
            ...runDrizzle(
                unwrapSql(sql),
                dsql`SELECT id, _creationTime, ${dsql.identifier(DOC_COLUMN)} FROM ${dsql.identifier(tableName)}${afterSql} ORDER BY id LIMIT ${param(SOURCE_PAGE_ROWS)}`,
            ),
        ];

        for (const row of page) {
            const record = rowToDocument(row);

            if (record && isLiveForCompanion(record, softField) && matchesWhere(record)) {
                yield record;
            }
        }

        if (page.length < SOURCE_PAGE_ROWS) {
            return;
        }

        after = String(page.at(-1)?.["id"]);
    }
};

/**
 * Rebuild an aggregate companion from scratch — TRUNCATE, re-tally through
 * {@link foldAggregateTally}, record the marker — so an index declared after
 * rows already existed, or whose definition changed, heals. The marker is
 * written last, so a rebuild cut short is simply redone.
 */
const rebuildAggregateCompanion = (
    sql: SqlExec,
    tableName: string,
    index: AggregateIndexDefinitionLike,
    softField: string | undefined,
    signature: string,
): void => {
    const aggTable = aggregateTableName(tableName, index.name);
    const by = index.by ?? [];
    const tallies = new Map<string, AggregateTally>();

    for (const record of companionSourceRows(sql, tableName, softField, (candidate) => !index.where || matchesStaticWhere(candidate, index.where))) {
        foldAggregateTally(tallies, encodeAggregateKey(by, record), index, record);
    }

    runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(aggTable)}`);

    // 3 params/row, so one statement lands just under Workerd's per-statement parameter cap.
    const CHUNK_ROWS = Math.floor(WORKERD_SQLITE_LIMITS.boundParams / 3);
    const entries = [...tallies];

    for (let start = 0; start < entries.length; start += CHUNK_ROWS) {
        const chunk = entries.slice(start, start + CHUNK_ROWS);
        const rowsSql = dsql.join(
            chunk.map(([encoded, tally]) => dsql`(${encoded}, ${tally.value}, ${tally.count})`),
            dsql`, `,
        );

        runDrizzle(sql, dsql`INSERT INTO ${dsql.identifier(aggTable)} (${AGG_KEY}, ${AGG_VALUE}, ${AGG_COUNT}) VALUES ${rowsSql}`);
    }

    writeCompanionSignature(sql, aggTable, signature);
};

/**
 * Rebuild an aggregate companion unless its durable marker records the current
 * definition. Must run **before** the triggering row write — otherwise the
 * rebuild would double-count the row that's about to be stepped.
 */
const ensureAggregateCompanion = (sql: SqlExec, tableName: string, index: AggregateIndexDefinitionLike, softField: string | undefined): void => {
    const signature = aggregateSignature(index, softField);

    if (readCompanionSignature(sql, aggregateTableName(tableName, index.name)) !== signature) {
        rebuildAggregateCompanion(sql, tableName, index, softField, signature);
    }
};

/**
 * Rebuild a rank companion from scratch — TRUNCATE, re-insert every live row
 * matching the static `where`, record the marker. Live rows only because the
 * write path removes a soft-deleted row from the companion and `restore()`
 * re-inserts it; a rebuild that kept it would make that re-insert collide on
 * `__id__`.
 */
const rebuildRankCompanion = (sql: SqlExec, tableName: string, index: RankIndexDefinitionLike, softField: string | undefined, signature: string): void => {
    const rankTable = rankTableName(tableName, index.name);
    const columnsSql = rankColumnsSql(index);

    runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(rankTable)}`);

    // id + partition + one per sort key bound per row, so one statement lands just under Workerd's per-statement parameter cap.
    const CHUNK_ROWS = Math.max(1, Math.floor(WORKERD_SQLITE_LIMITS.boundParams / (2 + index.sortBy.length)));
    let chunk: SQL[] = [];
    const flushChunk = (): void => {
        if (chunk.length > 0) {
            runDrizzle(sql, dsql`INSERT INTO ${dsql.identifier(rankTable)} (${columnsSql}) VALUES ${dsql.join(chunk, dsql`, `)}`);
            chunk = [];
        }
    };

    // Inserted chunk by chunk as the scan pages, so the rebuild never holds the whole table.
    for (const record of companionSourceRows(sql, tableName, softField, (candidate) => !index.where || matchesRankStaticWhere(candidate, index.where))) {
        chunk.push(rankRowValuesSql(index, record["_id"] as string, record));

        if (chunk.length >= CHUNK_ROWS) {
            flushChunk();
        }
    }

    flushChunk();

    writeCompanionSignature(sql, rankTable, signature);
};

/** Rebuild a rank companion unless its durable marker records the current definition. Same ordering rule as the aggregate twin. */
const ensureRankCompanion = (sql: SqlExec, tableName: string, index: RankIndexDefinitionLike, softField: string | undefined): void => {
    const signature = rankSignature(index, softField);

    if (readCompanionSignature(sql, rankTableName(tableName, index.name)) !== signature) {
        rebuildRankCompanion(sql, tableName, index, softField, signature);
    }
};

/** The geohash companion's column list, in {@link geoRowValuesSql} order. */
const GEO_COLUMNS_SQL = dsql.join(
    ["__id__", "__geohash__", "__lat__", "__lng__"].map((column) => dsql.identifier(column)),
    dsql`, `,
);

/**
 * One row's geohash-companion value tuple, or `undefined` when the companion holds
 * no entry for it: no readable point, or soft-deleted. Shared by the single-row
 * sync and the chunked rebuild so the two cannot diverge.
 */
const geoRowValuesSql = (index: GeoIndexDefinitionLike, softField: string | undefined, id: string, record: Record<string, unknown>): SQL | undefined => {
    const point = isLiveForCompanion(record, softField) ? readGeoPoint(record, index.field) : undefined;

    return point && dsql`(${id}, ${encodeGeohash(point, geoIndexPrecision(index))}, ${point.lat}, ${point.lng})`;
};

/** Rebuild a geohash companion from scratch — TRUNCATE, re-insert every live row that holds a point, record the marker. */
const rebuildGeoCompanion = (sql: SqlExec, tableName: string, index: GeoIndexDefinitionLike, softField: string | undefined, signature: string): void => {
    const geoTable = geoTableName(tableName, index.name);

    runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(geoTable)}`);

    // 4 params/row, so one statement stays within Workerd's per-statement parameter cap.
    const CHUNK_ROWS = Math.floor(WORKERD_SQLITE_LIMITS.boundParams / 4);
    let chunk: SQL[] = [];
    const flushChunk = (): void => {
        if (chunk.length > 0) {
            runDrizzle(sql, dsql`INSERT INTO ${dsql.identifier(geoTable)} (${GEO_COLUMNS_SQL}) VALUES ${dsql.join(chunk, dsql`, `)}`);
            chunk = [];
        }
    };

    for (const record of companionSourceRows(sql, tableName, softField, () => true)) {
        const values = geoRowValuesSql(index, softField, String(record["_id"]), record);

        if (values) {
            chunk.push(values);
        }

        if (chunk.length >= CHUNK_ROWS) {
            flushChunk();
        }
    }

    flushChunk();

    writeCompanionSignature(sql, geoTable, signature);
};

/** Rebuild a geohash companion unless its durable marker records the current definition. Same ordering rule as the aggregate twin. */
const ensureGeoCompanion = (sql: SqlExec, tableName: string, index: GeoIndexDefinitionLike, softField: string | undefined): void => {
    const signature = geoSignature(index, softField);

    if (readCompanionSignature(sql, geoTableName(tableName, index.name)) !== signature) {
        rebuildGeoCompanion(sql, tableName, index, softField, signature);
    }
};

/**
 * Apply one rank index's `-prev + next` companion step for a single row write.
 * DELETE-by-id is unconditional (a missing row is a no-op); INSERT only when the
 * new row qualifies against the index's static `where` and is live — a soft
 * delete dropped its entry, and a later write into the still-deleted row must
 * not resurrect it.
 */
const syncRankIndexEntry = (
    sql: SqlExec,
    tableName: string,
    index: RankIndexDefinitionLike,
    softField: string | undefined,
    id: string,
    previous: Record<string, unknown> | undefined,
    next: Record<string, unknown> | undefined,
): void => {
    // Fast path: both sides exist, neither the soft-delete marker's liveness nor
    // any field this index reads changed — the companion entry is already
    // correct, so skip the DELETE+INSERT pair. Liveness is part of the key: a
    // deleted row holds no entry, so restoring it must insert one.
    if (
        previous &&
        next &&
        isLiveForCompanion(previous, softField) === isLiveForCompanion(next, softField) &&
        rankIndexFieldsUnchanged(index, previous, next)
    ) {
        return;
    }

    const rankTable = rankTableName(tableName, index.name);

    if (previous) {
        runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(rankTable)} WHERE ${dsql.identifier("__id__")} = ${id}`);
    }

    if (!next || !isLiveForCompanion(next, softField) || (index.where && !matchesRankStaticWhere(next, index.where))) {
        // Nothing to insert: a pure delete, a soft-deleted `next`, or one that
        // doesn't qualify against the index's static `where` (the prior entry,
        // if any, is gone).
        return;
    }

    insertRankRow(sql, rankTable, index, rankColumnsSql(index), id, next);
};

/**
 * The DO-writer locals the companion-maintenance cluster needs. The factory
 * (`createShardCtxDb`) builds one of these and threads it into
 * {@link createCompanionSync}, replacing what was previously closure capture so
 * the cluster is a pure function of its dependencies.
 */
interface CompanionSyncDeps {
    /** Broadcast a write delta to live (hibernated) WebSocket subscribers. */
    broadcast: (delta: MutationDelta) => void;
    /** Invalidate reactive-cache entries that read `(table, id)` / the table's scan bucket. */

    /**
     * Index positions a row occupies. Supplied by `ctx-db` (the only layer that
     * knows the schema's indexes) so the broadcast delta carries the same keys
     * the cache invalidation used, and no consumer re-derives them.
     */
    indexKeysFor: (table: string, document?: Record<string, unknown>) => ReadonlyArray<{ index: string; key: string }> | undefined;

    /**
     * `document` is the row's post-write image, used to derive the index
     * positions it occupies so only the range dependencies covering those
     * positions are invalidated. Omit it and every range on the table is
     * dropped (the conservative default).
     */
    invalidateCache: (table: string, id: string, document?: Record<string, unknown>) => void;
    /** Append a post-image to the CDC changelog when CDC is enabled; a no-op otherwise. */
    recordCdc: (table: string, id: string, op: "delete" | "insert" | "update", doc?: Record<string, unknown>) => void;
    /** The DO writer's schema view. */
    schema: SchemaLike;
    /** Project of `state.storage.sql` — the DO's SQLite handle. */
    sql: SqlExec;

    /**
     * Companions already verified against their durable marker. A host that builds
     * a ctx-db per dispatch passes one long-lived set so only the first touch per
     * shard instance pays the lookup; omitted, each ctx-db keeps its own.
     */
    verified?: Set<string>;
}

/** The companion-maintenance surface the writer destructures back into its hot write path. */
interface CompanionSync {
    /** Pre-write hook: ensure every aggregate counter on `tableName` is built from its current definition. */
    ensureBackfilledForTable: (tableName: string) => void;
    /** Rebuild a single aggregate companion unless the durable marker records it as built from this definition. */
    ensureBackfilledIndex: (tableName: string, index: AggregateIndexDefinitionLike) => void;
    /** Rebuild a single geohash companion unless the durable marker records it as built from this definition. */
    ensureGeoBackfilled: (tableName: string, index: GeoIndexDefinitionLike) => void;
    /** Pre-write hook: ensure every geohash companion on `tableName` is built from its current definition. */
    ensureGeoBackfilledForTable: (tableName: string) => void;
    /** Rebuild a single rank companion unless the durable marker records it as built from this definition. */
    ensureRankBackfilled: (tableName: string, index: RankIndexDefinitionLike) => void;
    /** Pre-write hook: ensure every rank companion on `tableName` is built from its current definition. */
    ensureRankBackfilledForTable: (tableName: string) => void;
    /** Post-write hook: apply the `-prev + next` step for every declared aggregate index. */
    syncAggregates: (tableName: string, previous: Record<string, unknown> | undefined, next: Record<string, unknown> | undefined) => void;
    /** Post-write companion maintenance shared by the single + bulk insert paths. */
    syncCompanionsForInsert: (tableName: string, id: string, document: Record<string, unknown>) => void;
    /** Keep the geohash companion tables in step with a row write (no-op without geo indexes). */
    syncGeo: (tableName: string, id: string, document: Record<string, unknown> | undefined) => void;
    /** Post-write hook: apply the `-prev + next` step for every declared rank index. */
    syncRanks: (tableName: string, id: string, previous: Record<string, unknown> | undefined, next: Record<string, unknown> | undefined) => void;

    /**
     * Keep the FTS5 shadow tables in step with a row write (no-op without search
     * indexes / FTS5). `previous` lets an index whose text didn't change skip
     * the rewrite entirely.
     */
    syncSearch: (tableName: string, id: string, document: Record<string, unknown> | undefined, previous?: Record<string, unknown>) => void;
}

/**
 * Build the companion-index maintenance cluster bound to one ctx-db instance.
 * The returned functions keep the aggregate, rank, geo, and FTS companions in step
 * with the writer's row writes; both the write path and the aggregate/rank/geo
 * reads share the returned backfill helpers.
 */
const createCompanionSync = (deps: CompanionSyncDeps): CompanionSync => {
    const { broadcast, indexKeysFor, invalidateCache, recordCdc, schema, sql } = deps;

    // Companions already verified against the durable marker, so only the first
    // touch per memo pays the lookup.
    const verified = deps.verified ?? new Set<string>();

    /**
     * The table's soft-delete marker column, or `undefined` when it has none.
     * Aggregate, rank and geohash companions hold LIVE rows only — see
     * {@link isLiveForCompanion} — so a soft delete removes the row and a
     * restore adds it back, and the readers can trust the companion instead of
     * always scanning.
     */
    const softDeleteFieldFor = (tableName: string): string | undefined => schema.tables[tableName]?.softDeleteMode?.field;

    /** Run {@link ensureAggregateCompanion} once per ctx-db per companion. */
    const ensureBackfilledIndex = (tableName: string, index: AggregateIndexDefinitionLike): void => {
        const companion = aggregateTableName(tableName, index.name);

        if (!verified.has(companion)) {
            ensureAggregateCompanion(sql, tableName, index, softDeleteFieldFor(tableName));
            verified.add(companion);
        }
    };

    /**
     * Recompute a min/max group's stored extreme from the source table, scoped
     * to the group's `by`-tuple and the index's static `where`. Used on the slow
     * path when the removed/old value *was* the stored extreme (so we can't tell
     * the new extreme without looking): a single `MIN`/`MAX(json_extract(...))`
     * over the group answers it. Runs AFTER the physical row write, so it sees
     * the post-write source. Returns the extreme (`null` when no numeric row
     * survives); the caller pins `__count__` from its own tracked tally.
     *
     * A `bigint` / bytes value is stored as an order-preserving KEY, and
     * `MIN`/`MAX(json_extract(...))` coerces that padded text to a REAL —
     * `1e+39` for a group whose real extreme is `9`. The reader refuses that
     * coercion on its own scan (`assertReducibleBySql`), but this is the write
     * path: refusing here would break `delete`. So a column that may hold one is
     * reduced in JS off the decoded documents instead — through
     * {@link foldAggregateTally}, the same fold both backfills seed a group with,
     * so the recompute cannot disagree with a rebuild. Same `coerceAggregateNumber` bound as every other
     * contribution, so a value that could never have been inserted cannot be
     * recomputed either.
     *
     * Not `ORDER BY json_extract(...) LIMIT 1`, which would read one row rather
     * than the group: the key is order-preserving only against other keys, and
     * SQLite orders every TEXT after every numeric — so on a mixed `v.any()`
     * column the extreme would be decided by storage class, not magnitude.
     *
     * The test is `mayHoldProjectedValue`, not `isProjectedKind`: the projection
     * runs on the RUNTIME value type (`sqlComparableProjection` branches on
     * `typeof value === "bigint"`), so a `v.any()` / `v.union()` / `v.from()`
     * column holding a bigint is stored as a padded key exactly like a declared
     * one. Gating on the declared kind sent those columns down the SQL branch and
     * wrote ~1e39 into the companion — the same silent wrong number, one
     * declaration away. Over-including is safe here because this branch only
     * reads documents; the reader's guard must stay narrow because it REFUSES.
     */
    const recomputeExtreme = (tableName: string, index: AggregateIndexDefinitionLike, record: Record<string, unknown>): { value: null | number } => {
        const by = index.by ?? [];
        const field = index.field ?? "";
        const conditions: SQL[] = [];

        const pushEq = (key: string, literal: unknown): void => {
            const value = serializeSqlValue(literal);

            if (value === null) {
                conditions.push(dsql`${jsonPathSql(key)} IS NULL`);
            } else {
                conditions.push(dsql`${jsonPathSql(key)} = ${value}`);
            }
        };

        for (const key of by) {
            // eslint-disable-next-line unicorn/no-null -- canonical key tuple: a missing by-field is matched as NULL, mirroring encodeAggregateKey's null-fill
            pushEq(key, record[key] ?? null);
        }

        const softField = softDeleteFieldFor(tableName);

        if (softField !== undefined) {
            // The companion tallies live rows only, so the extreme must be
            // recomputed over live rows only — otherwise a soft-deleted row
            // becomes the group's min/max the moment the real one leaves.
            // eslint-disable-next-line unicorn/no-null -- live means the marker column IS NULL; pushEq's null branch emits exactly that
            pushEq(softField, null);
        }

        for (const [key, expected] of Object.entries(index.where ?? {})) {
            pushEq(key, expected !== null && typeof expected === "object" && !Array.isArray(expected) ? (expected as { eq: unknown }).eq : expected);
        }

        const whereSql = conditions.length > 0 ? dsql` WHERE ${dsql.join(conditions, dsql` AND `)}` : dsql``;
        const validator = schema.tables[tableName]?.shape[field];

        if (validator && mayHoldProjectedValue(validator)) {
            // Maintenance the caller cannot see or avoid: a group's survivors are rescanned, so the
            // read goes around the transaction's read meter, as the companion backfills do.
            const rows = runDrizzle(
                unwrapSql(sql),
                dsql`SELECT id, _creationTime, ${dsql.identifier(DOC_COLUMN)} FROM ${dsql.identifier(tableName)}${whereSql}`,
            ).toArray();
            // The canonical reducer, not a second copy of it: this is the same
            // fold the two backfills seed a group with, so a recomputed extreme
            // cannot disagree with a rebuilt one. Single-group, so the key is
            // the empty string and only `value` is read — the caller pins
            // `__count__` from its own tracked tally.
            const tallies = new Map<string, AggregateTally>();

            for (const row of rows) {
                const document = rowToDocument(row);

                if (document) {
                    foldAggregateTally(tallies, "", index, document);
                }
            }

            // eslint-disable-next-line unicorn/no-null -- empty min/max group stores NULL value
            return { value: tallies.get("")?.value ?? null };
        }

        const sqlFunction = aggregateSqlFunction(index.op);
        const ref = jsonPathSql(field);
        const row = runDrizzle<{ value: null | number }>(
            sql,
            dsql`SELECT ${dsql.raw(sqlFunction)}(${ref}) AS value FROM ${dsql.identifier(tableName)}${whereSql}`,
        ).one();

        // eslint-disable-next-line unicorn/no-null -- empty min/max group stores NULL value
        return { value: row.value ?? null };
    };

    /**
     * Op-aware companion maintenance for a single index. `previous`/`next` are
     * the row's pre/post images (either may be absent for delete/insert); a
     * patch passes both. The contribution of a row to its group depends on the
     * index `op`, and the row only contributes when it passes the index's static
     * `where`:
     *
     * - **count**: `__value__` and `__count__` both move by ±1 (value mirrors count).
     * - **sum**: `__value__` += ±field, `__count__` += ±1 (numeric rows only).
     * - **avg**: `__value__` accumulates the running sum, `__count__` the divisor; the reader divides. Same ±field/±1 steps as sum.
     * - **min/max**: `__count__` += ±1. The extreme is bumped cheaply on the +side (a new value more extreme than the stored one wins, or seeds an empty group); when a removed/old value *was* the stored extreme — or the group empties — we recompute from the source table.
     *
     * An update is decomposed into remove-old then add-new, so the same code
     * path handles the by-key/field-value change that a patch/replace can cause.
     */
    /* eslint-disable sonarjs/cognitive-complexity -- op-aware (count/sum/avg/min/max) maintenance over remove-old + add-new branches; splitting it would scatter the single companion-row update across helpers and read worse */
    const applyAggregateDelta = (
        tableName: string,
        index: AggregateIndexDefinitionLike,
        previous: Record<string, unknown> | undefined,
        next: Record<string, unknown> | undefined,
    ): void => {
        const aggTable = aggregateTableName(tableName, index.name);
        const { op } = index;
        const field = index.field ?? "";

        // Drop a companion row once its group is empty (`__count__` hit 0) so the
        // indexed groupBy walk matches SQL `GROUP BY`, which omits empty groups —
        // a left-behind zeroed/NULL row would surface as a phantom group.
        const pruneIfEmpty = (encodedKey: string): void => {
            runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(aggTable)} WHERE ${AGG_KEY} = ${encodedKey} AND ${AGG_COUNT} <= 0`);
        };

        // A soft delete is a patch that stamps the marker column, so it arrives
        // here as an ordinary previous/next pair. Gating both sides on liveness
        // decomposes it into "remove the live row, add nothing" — and a restore
        // into its mirror — which is what keeps the companion live-only without
        // a second code path.
        const softField = softDeleteFieldFor(tableName);
        const matchesWhere = (record: Record<string, unknown>): boolean => !index.where || matchesStaticWhere(record, index.where);
        const qualifies = (record: Record<string, unknown>): boolean => isLiveForCompanion(record, softField) && matchesWhere(record);

        // The companion's magnitude bound belongs to the TABLE, not to today's
        // tally. Gating the contribution on liveness (above) would otherwise let
        // a row that is dead on arrival — or patched while dead — carry a value
        // the REAL `__value__` column cannot hold, because nothing coerces it on
        // the way in. The throw then lands on `restore()` instead, on a write the
        // caller cannot fix: the row is accepted and can never be brought back.
        // So validate the post-image whenever it matches the index's static
        // `where`, which is exactly the set the bound applied to before
        // companions became live-only.
        if (next !== undefined && op !== "count" && matchesWhere(next)) {
            coerceAggregateNumber(next[field]);
        }

        const removes = previous && qualifies(previous) ? previous : undefined;
        const adds = next && qualifies(next) ? next : undefined;

        if (!removes && !adds) {
            return;
        }

        if (op === "count") {
            // The +1/−1 steps can collapse to a single delta per group.
            for (const [record, delta] of [
                [removes, -1],
                [adds, 1],
            ] as const) {
                if (!record) {
                    continue;
                }

                const encoded = encodeAggregateKey(index.by ?? [], record);

                runDrizzle(
                    sql,
                    aggUpsertSql(
                        aggTable,
                        encoded,
                        delta,
                        delta,
                        dsql`${AGG_VALUE} = ${AGG_VALUE} + excluded.${AGG_VALUE}, ${AGG_COUNT} = ${AGG_COUNT} + excluded.${AGG_COUNT}`,
                    ),
                );
            }

            if (removes) {
                pruneIfEmpty(encodeAggregateKey(index.by ?? [], removes));
            }

            return;
        }

        if (op === "sum" || op === "avg") {
            for (const [record, sign] of [
                [removes, -1],
                [adds, 1],
            ] as const) {
                if (!record) {
                    continue;
                }

                const numeric = coerceAggregateNumber(record[field]);

                if (numeric === undefined) {
                    continue;
                }

                const encoded = encodeAggregateKey(index.by ?? [], record);

                runDrizzle(
                    sql,
                    aggUpsertSql(
                        aggTable,
                        encoded,
                        sign * numeric,
                        sign,
                        dsql`${AGG_VALUE} = COALESCE(${AGG_VALUE}, 0) + excluded.${AGG_VALUE}, ${AGG_COUNT} = ${AGG_COUNT} + excluded.${AGG_COUNT}`,
                    ),
                );
            }

            if (removes) {
                pruneIfEmpty(encodeAggregateKey(index.by ?? [], removes));
            }

            return;
        }

        // min/max: maintain `__count__` always; bump `__value__` cheaply on the
        // add side, recompute on the remove side when the stored extreme leaves.
        if (removes) {
            const encoded = encodeAggregateKey(index.by ?? [], removes);
            const removedValue = coerceAggregateNumber(removes[field]);
            const existing = runDrizzle<{ count: number; value: null | number }>(
                sql,
                dsql`SELECT ${AGG_VALUE} AS value, ${AGG_COUNT} AS count FROM ${dsql.identifier(aggTable)} WHERE ${AGG_KEY} = ${encoded}`,
            ).toArray()[0];
            const remainingCount = (existing?.count ?? 0) - 1;

            if (remainingCount <= 0) {
                // Group emptied — drop the companion row so the indexed groupBy
                // walk matches SQL `GROUP BY` (which omits empty groups).
                runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(aggTable)} WHERE ${AGG_KEY} = ${encoded}`);
            } else if (existing && removedValue !== undefined && existing.value !== null && removedValue === existing.value) {
                // The departing row carried the stored extreme, so we can't keep
                // it without looking — recompute the group's extreme from the
                // source table. Companion maintenance runs AFTER the physical
                // row write (the row is gone on delete; on a shrinking update the
                // source already holds the new value), so the recompute sees the
                // post-write state and returns the correct surviving extreme. We
                // still pin `__count__` to the tracked `remainingCount` rather
                // than the recompute (which counts numeric `field`s, not rows).
                const recomputed = recomputeExtreme(tableName, index, removes);

                runDrizzle(
                    sql,
                    dsql`UPDATE ${dsql.identifier(aggTable)} SET ${AGG_VALUE} = ${recomputed.value}, ${AGG_COUNT} = ${remainingCount} WHERE ${AGG_KEY} = ${encoded}`,
                );
            } else {
                // The departing row wasn't the extreme — the stored value stands.
                runDrizzle(sql, dsql`UPDATE ${dsql.identifier(aggTable)} SET ${AGG_COUNT} = ${AGG_COUNT} - 1 WHERE ${AGG_KEY} = ${encoded}`);
            }
        }

        if (adds) {
            const encoded = encodeAggregateKey(index.by ?? [], adds);
            const addedValue = coerceAggregateNumber(adds[field]);

            // A non-numeric value contributes nothing to the extreme but still
            // counts toward the group (so an empty-group check stays accurate).
            if (addedValue === undefined) {
                runDrizzle(
                    sql,
                    // eslint-disable-next-line unicorn/no-null -- seeds an extreme-less group with NULL value
                    aggUpsertSql(aggTable, encoded, null, 1, dsql`${AGG_COUNT} = ${AGG_COUNT} + 1`),
                );
            } else {
                const op2 = op === "min" ? "MIN" : "MAX";

                runDrizzle(
                    sql,
                    aggUpsertSql(
                        aggTable,
                        encoded,
                        addedValue,
                        1,
                        dsql`${AGG_VALUE} = ${dsql.raw(op2)}(COALESCE(${AGG_VALUE}, excluded.${AGG_VALUE}), excluded.${AGG_VALUE}), ${AGG_COUNT} = ${AGG_COUNT} + 1`,
                    ),
                );
            }
        }
    };
    /* eslint-enable sonarjs/cognitive-complexity */

    /**
     * Pre-write hook: ensure every aggregate counter on `tableName` is built
     * from its current definition. A rebuild scans the live source table, so
     * callers MUST invoke this before the row write — otherwise the new row
     * lands in both the rebuild and the `+1` step that follows.
     */
    const ensureBackfilledForTable = (tableName: string): void => {
        for (const index of schema.tables[tableName]?.aggregateIndexes ?? []) {
            ensureBackfilledIndex(tableName, index);
        }
    };

    /**
     * Post-write hook: apply the `-prev + next` step for every declared
     * aggregate index. Must be paired with a `ensureBackfilledForTable` call
     * earlier in the same write so the counter is in step with the source.
     */
    const syncAggregates = (tableName: string, previous: Record<string, unknown> | undefined, next: Record<string, unknown> | undefined): void => {
        for (const index of schema.tables[tableName]?.aggregateIndexes ?? []) {
            applyAggregateDelta(tableName, index, previous, next);
        }
    };

    /** Run {@link ensureRankCompanion} once per ctx-db per companion. */
    const ensureRankBackfilled = (tableName: string, index: RankIndexDefinitionLike): void => {
        const companion = rankTableName(tableName, index.name);

        if (!verified.has(companion)) {
            ensureRankCompanion(sql, tableName, index, softDeleteFieldFor(tableName));
            verified.add(companion);
        }
    };

    /** Pre-write hook: ensure every rank companion on `tableName` is built from its current definition. */
    const ensureRankBackfilledForTable = (tableName: string): void => {
        for (const index of schema.tables[tableName]?.rankIndexes ?? []) {
            ensureRankBackfilled(tableName, index);
        }
    };

    /** Run {@link ensureGeoCompanion} once per ctx-db per companion. */
    const ensureGeoBackfilled = (tableName: string, index: GeoIndexDefinitionLike): void => {
        const companion = geoTableName(tableName, index.name);

        if (!verified.has(companion)) {
            ensureGeoCompanion(sql, tableName, index, softDeleteFieldFor(tableName));
            verified.add(companion);
        }
    };

    /** Pre-write hook: ensure every geohash companion on `tableName` is built from its current definition. */
    const ensureGeoBackfilledForTable = (tableName: string): void => {
        for (const index of schema.tables[tableName]?.geoIndexes ?? []) {
            ensureGeoBackfilled(tableName, index);
        }
    };

    /**
     * Apply a `-prev + next` step for every declared rank index, atomic with
     * the row write within the DO transaction. `delete` calls this with
     * `next === undefined`; `insert` with `previous === undefined`. The
     * companion is keyed by source row id so we just DELETE+INSERT instead of
     * trying to UPDATE in place — keeps the maintenance idempotent.
     */
    const syncRanks = (tableName: string, id: string, previous: Record<string, unknown> | undefined, next: Record<string, unknown> | undefined): void => {
        for (const index of schema.tables[tableName]?.rankIndexes ?? []) {
            syncRankIndexEntry(sql, tableName, index, softDeleteFieldFor(tableName), id, previous, next);
        }
    };

    /**
     * Keep the FTS5 shadow tables in step with a row write. A no-op when the
     * table declares no search indexes or when FTS5 is unavailable (the scan
     * fallback reads the live document table, so nothing to mirror). A write
     * replaces the document's one row at its mapped rowid; `doc === undefined`
     * deletes only (row removal).
     */
    const syncSearch = (tableName: string, id: string, document: Record<string, unknown> | undefined, previous?: Record<string, unknown>): void => {
        const indexes = schema.tables[tableName]?.searchIndexes ?? [];

        // The length check short-circuits `isFtsAvailable` — don't probe FTS
        // on a table with no search indexes.
        if (indexes.length === 0 || !isFtsAvailable(sql)) {
            return;
        }

        for (const index of indexes) {
            // Fast path: this write didn't touch the indexed text, so the
            // companion rows are already correct (mirrors the rank companion's
            // `rankIndexFieldsUnchanged` skip).
            if (searchTextUnchanged(previous, document, index)) {
                continue;
            }

            const ftName = ftsTableName(tableName, index.name);

            runAll(sql, document ? ftsWriteDocument(ftName, id, analyzedSearchText(document, index)) : ftsPurgeDocument(ftName, id));
        }
    };

    /**
     * Keep the geohash companion tables in step with a row write. A no-op when
     * the table declares no geo indexes. Delete then insert makes it idempotent
     * across insert/update; `document === undefined` (or a soft-deleted row, or a
     * missing/invalid point) deletes only. The raw `lat`/`lng` are stored beside
     * the geohash so the reader can Haversine-refine without re-decoding the source doc.
     */
    const syncGeo = (tableName: string, id: string, document: Record<string, unknown> | undefined): void => {
        for (const index of schema.tables[tableName]?.geoIndexes ?? []) {
            const geoTable = geoTableName(tableName, index.name);

            runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(geoTable)} WHERE ${dsql.identifier("__id__")} = ${id}`);

            const values = document && geoRowValuesSql(index, softDeleteFieldFor(tableName), id, document);

            if (values) {
                runDrizzle(sql, dsql`INSERT INTO ${dsql.identifier(geoTable)} (${GEO_COLUMNS_SQL}) VALUES ${values}`);
            }
        }
    };

    /**
     * Post-write companion maintenance shared by the insert paths — the single
     * `insert` and the `insertManyUnsafe` bulk loop run the identical fan-out, so
     * it lives here once: keep the search/aggregate/rank indexes, the CDC log, the
     * reactive cache and live subscriptions in step with a freshly-written row.
     * (The callers still own their own `after`-trigger + `onWrite` step, which
     * differ — `insertManyUnsafe` skips triggers.) Invalidate runs BEFORE the
     * broadcast so a subscriber re-running its query can't read a stale cache
     * entry; `invalidate(table, id)` clears both the per-id and the `table:*scan`
     * bucket (an insert can flip any scan-shaped result).
     */
    const syncCompanionsForInsert = (tableName: string, id: string, document: Record<string, unknown>): void => {
        syncSearch(tableName, id, document);
        syncGeo(tableName, id, document);
        syncAggregates(tableName, undefined, document);
        syncRanks(tableName, id, undefined, document);
        invalidateCache(tableName, id, document);
        recordCdc(tableName, id, "insert", document);
        broadcast({ indexKeys: indexKeysFor(tableName, document), key: id, op: "insert", row: document, table: tableName });
    };

    return {
        ensureBackfilledForTable,
        ensureBackfilledIndex,
        ensureGeoBackfilled,
        ensureGeoBackfilledForTable,
        ensureRankBackfilled,
        ensureRankBackfilledForTable,
        syncAggregates,
        syncCompanionsForInsert,
        syncGeo,
        syncRanks,
        syncSearch,
    };
};

export { createCompanionSync, ensureAggregateCompanion, ensureRankCompanion };
export type { CompanionSync, CompanionSyncDeps };
