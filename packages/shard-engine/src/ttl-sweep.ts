/**
 * Declarative table-level TTL sweep (`.ttl(field, { after })`).
 *
 * A table's TTL policy names an epoch-millisecond column whose value (optionally
 * offset by `after`) is the row's expiry instant. The DO alarm periodically calls
 * {@link selectExpiredIds} to page the expired rows, then removes each THROUGH the
 * schema-aware writer (`runShardWrite`) so companions/CDC/subscriptions
 * stay correct and a `.softDelete()` table soft-deletes (flips the marker) rather
 * than physically removing the row. On a soft-delete table already-deleted rows
 * are excluded from the scan so the sweep doesn't re-process tombstones.
 */

import type { SQL } from "drizzle-orm";
import { sql as dsql } from "drizzle-orm";

import type { SqlExec } from "./ctx-db";
import { runDrizzle } from "./do-exec";
import { jsonPathSql } from "./do-sql-drizzle";

/** The sweep's "expired at `now`" predicate, shared by the page scan and the per-row recheck so the two cannot drift. */
const expiredConditions = (spec: TtlSweepSpec, now: number): SQL[] => {
    const cutoff = now - (spec.after ?? 0);
    const conditions = [dsql`${jsonPathSql(spec.field)} IS NOT NULL`, dsql`${jsonPathSql(spec.field)} < ${cutoff}`];

    if (spec.softDeleteField !== undefined) {
        conditions.push(dsql`${jsonPathSql(spec.softDeleteField)} IS NULL`);
    }

    return conditions;
};

/** One table's resolved TTL policy, as surfaced to the DO alarm by the generated shard subclass. */
export interface TtlSweepSpec {
    /** Millisecond offset added to `field` to derive the expiry (`field + after`); absent ⇒ `field` is the absolute expiry. */
    after?: number;
    /** The epoch-millisecond expiry column. */
    field: string;
    /** The `.softDelete()` marker column, when the table soft-deletes — expired-but-already-tombstoned rows are skipped. */
    softDeleteField?: string;
    /** The table whose expired rows are swept. */
    table: string;
}

/** A row's place in the sweep's order, for paging past rows that could not be deleted. */
export interface TtlSweepCursor {
    /** The row's `field` value, without the `after` offset. */
    expiry: number;
    rowid: number;
}

/**
 * Select up to `limit` ids of rows in `spec.table` whose TTL expired at `now`
 * (i.e. `field + (after ?? 0) < now`), oldest expiry first. `hasMore` is `true` when
 * matches remained beyond `limit`, so the caller can loop a bounded batch. When
 * `spec.softDeleteField` is set, rows already soft-deleted (marker non-null) are
 * excluded so the sweep never re-touches a tombstone. `cursors[n]` is the place of
 * `ids[n]`; pass one as `from` to select only the rows behind it.
 *
 * Ordered by `(field, rowid)` because that is the `__ttl` index's own order. Ordering
 * by `id` makes SQLite walk the primary key over every live row, or sort the whole
 * backlog for each page.
 */
export const selectExpiredIds = (
    sql: SqlExec,
    spec: TtlSweepSpec,
    now: number,
    limit: number,
    from?: TtlSweepCursor,
): { cursors: TtlSweepCursor[]; hasMore: boolean; ids: string[] } => {
    const expiry = jsonPathSql(spec.field);
    const conditions = expiredConditions(spec, now);

    if (from !== undefined) {
        conditions.push(dsql`${expiry} >= ${from.expiry}`, dsql`(${expiry} > ${from.expiry} OR rowid > ${from.rowid})`);
    }

    const query = dsql`SELECT id, ${expiry} AS expiry, rowid AS row_id FROM ${dsql.identifier(spec.table)} WHERE ${dsql.join(conditions, dsql` AND `)} ORDER BY ${expiry}, rowid LIMIT ${dsql.raw(String(Math.max(0, Math.floor(limit)) + 1))}`;
    const rows = runDrizzle<{ expiry: number; id: string; row_id: number }>(sql, query).toArray();
    const page = rows.slice(0, limit);

    return {
        cursors: page.map((row) => {
            return { expiry: row.expiry, rowid: row.row_id };
        }),
        hasMore: rows.length > limit,
        ids: page.map((row) => row.id),
    };
};

/**
 * Whether the row `id` in `spec.table` is STILL expired at `now`, by the same
 * predicate {@link selectExpiredIds} paged it with. The sweep awaits each
 * row's delete, and a delete that does real I/O (a trigger, a `.global()`
 * cascade) lets other requests run — a write that refreshed the TTL field of a
 * row selected earlier in the page must keep that row alive.
 */
export const isTtlExpired = (sql: SqlExec, spec: TtlSweepSpec, id: string, now: number): boolean => {
    const query = dsql`SELECT 1 AS hit FROM ${dsql.identifier(spec.table)} WHERE id = ${id} AND ${dsql.join(expiredConditions(spec, now), dsql` AND `)}`;

    return runDrizzle<{ hit: number }>(sql, query).toArray().length > 0;
};

/**
 * The earliest expiry instant (`field + after`) among `spec.table`'s live rows,
 * or `undefined` when no row carries a numeric TTL. A non-numeric value never
 * satisfies the sweep's `< cutoff`, so it never expires and is not reported.
 */
export const nextTtlExpiry = (sql: SqlExec, spec: TtlSweepSpec): number | undefined => {
    const live = spec.softDeleteField === undefined ? dsql`` : dsql` WHERE ${jsonPathSql(spec.softDeleteField)} IS NULL`;
    const query = dsql`SELECT MIN(${jsonPathSql(spec.field)}) AS expiry FROM ${dsql.identifier(spec.table)}${live}`;
    const expiry = runDrizzle<{ expiry: unknown }>(sql, query).toArray()[0]?.expiry;

    return typeof expiry === "number" ? expiry + (spec.after ?? 0) : undefined;
};
