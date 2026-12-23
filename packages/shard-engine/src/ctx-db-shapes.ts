/**
 * Shape membership queries for declarative partial replication (Phase 3).
 *
 * A shape is a named, RLS-composed partial view of one table: the DO resolves
 * its predicate to an `effectiveWhere` (the shape's `where(ctx, args)` AND the
 * caller's RLS read base-where) and this module runs that predicate against the
 * shard's SQLite to answer two questions over the JSON-blob store:
 *
 * - **Seed** ({@link selectShapeRows}): the full current rowset a fresh
 * subscription replicates — one insert poke.
 * - **Per-flush membership + enrichment** ({@link selectShapeMembers}): of the
 * rows a write just changed, those that still satisfy the predicate, WITH their
 * current documents — so the poke emits an upsert for in-set ids and a delete
 * for the rest (a row that left the set, or a delete whose membership is
 * unknowable from the op alone), and never decodes a document it may not ship.
 *
 * Both go through the single `compileWhereSql` compiler the query/RLS paths
 * already use (`json_extract` field refs, `serializeSqlValue` literals), so a
 * shape's filter has ZERO semantic drift from an equivalent `query`/`rls`
 * predicate — there is no second, hand-rolled WHERE implementation.
 */

import type { SQL } from "drizzle-orm";
import { sql as dsql } from "drizzle-orm";

import type { SqlExec } from "./ctx-db";
import { CDC_LOG_TABLE, minCdcSeq } from "./ctx-db-cdc";
import { runDrizzle } from "./do-exec";
import { DOC_COLUMN, rowToDocument } from "./do-sql";
import { doWhereSqlStrategy } from "./do-sql-drizzle";
import { sqliteInList } from "./drizzle";
import { compileWhereSql } from "./where-sql";
import type { WhereInput } from "./where-types";

/** Build the `id IN (...)` restriction for a non-empty id list, or `undefined` to leave the query unrestricted. */
const idInClause = (ids: ReadonlyArray<string>): SQL | undefined => {
    if (ids.length === 0) {
        return undefined;
    }

    // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
    return sqliteInList(dsql`${dsql.identifier("id")}`, ids, false);
};

/** AND-compose an optional id restriction with the compiled `effectiveWhere`, returning the trailing `WHERE …` fragment (empty when unconstrained). */
const composeWhere = (effectiveWhere: WhereInput | undefined, idRestriction: SQL | undefined): SQL => {
    const conditions: SQL[] = [];

    if (idRestriction) {
        conditions.push(idRestriction);
    }

    const compiled = compileWhereSql(effectiveWhere, doWhereSqlStrategy);

    if (compiled) {
        conditions.push(dsql`(${compiled})`);
    }

    if (conditions.length === 0) {
        return dsql``;
    }

    return dsql` WHERE ${dsql.join(conditions, dsql` AND `)}`;
};

/** Add to `ambiguous` the keys whose base image cannot be evaluated: a compacted payload, or no entry at all in a log that was trimmed. */
const markUnprovableBases = (
    sql: SqlExec,
    ids: ReadonlyArray<string>,
    baseRows: ReadonlyArray<{ compacted: number; id: string; op: string }>,
    ambiguous: Set<string>,
): void => {
    const withBase = new Set<string>();

    for (const row of baseRows) {
        withBase.add(row.id);

        // A delete leaves nothing the client could hold; a compacted insert/update cannot be evaluated.
        if (row.op !== "delete" && row.compacted === 1) {
            ambiguous.add(row.id);
        }
    }

    // A key with no log row at or before the base never existed, unless the log was trimmed, which hides its history.
    const floor = minCdcSeq(sql);

    if (floor !== undefined && floor > 1) {
        for (const id of ids) {
            if (!withBase.has(id)) {
                ambiguous.add(id);
            }
        }
    }
};

/** One shape member: its `_id` key plus the decoded document (id + creationTime merged in). */
export interface ShapeRow {
    doc: Record<string, unknown>;
    id: string;
}

/**
 * The full current rowset of `table` satisfying `effectiveWhere` — the shape's
 * seed snapshot. Returns each member's `_id` + decoded document.
 */
export const selectShapeRows = (sql: SqlExec, table: string, effectiveWhere: WhereInput | undefined): ShapeRow[] => {
    const whereClause = composeWhere(effectiveWhere, undefined);

    const rows = runDrizzle(sql, dsql`SELECT id, _creationTime, ${dsql.identifier(DOC_COLUMN)} FROM ${dsql.identifier(table)}${whereClause}`).toArray();

    const result: ShapeRow[] = [];

    for (const row of rows) {
        const doc = rowToDocument(row);
        const { id } = row;

        if (doc !== undefined && typeof id === "string") {
            result.push({ doc, id });
        }
    }

    return result;
};

/**
 * Of the rows identified by `ids`, those that still satisfy `effectiveWhere`,
 * keyed by id and carrying the decoded document — the per-flush membership
 * probe AND the diff's late-enrichment read in one statement.
 *
 * The two used to be separate: the poke builder read every changed row's full
 * post-image out of the op-log first, then ran an id-only probe to decide which
 * of those documents it was allowed to ship. That decoded N documents to keep
 * the M ≤ N that survived, and the surviving values came from the op-log while
 * their membership came from this table — two sources for one row. Selecting the
 * document here settles both from the same read: a row absent from the result
 * is out of the set (upsert nothing, `delete` the key), and a row present is a
 * member whose current value is right here, already filtered by the predicate
 * the caller is allowed to see through.
 *
 * An empty `ids` short-circuits to an empty map (a flush that changed nothing
 * this shape cares about) without touching the store.
 */
export const selectShapeMembers = (
    sql: SqlExec,
    table: string,
    effectiveWhere: WhereInput | undefined,
    ids: ReadonlyArray<string>,
): Map<string, Record<string, unknown>> => {
    const members = new Map<string, Record<string, unknown>>();

    if (ids.length === 0) {
        return members;
    }

    const whereClause = composeWhere(effectiveWhere, idInClause(ids));

    const rows = runDrizzle(sql, dsql`SELECT id, _creationTime, ${dsql.identifier(DOC_COLUMN)} FROM ${dsql.identifier(table)}${whereClause}`).toArray();

    for (const row of rows) {
        const doc = rowToDocument(row);
        const { id } = row;

        if (doc !== undefined && typeof id === "string") {
            members.set(id, doc);
        }
    }

    return members;
};

/** The verdict of {@link selectShapeKeysHeldAtBase}: keys the subscriber held, and keys whose base state cannot be established. */
export interface ShapeKeysAtBase {
    /** Keys whose base image is gone (trimmed log, compacted payload) or could not be evaluated: neither held nor foreign can be proven. */
    ambiguous: Set<string>;
    /** Keys whose image at the base satisfied the subscriber's own predicate: the client may hold them. */
    held: Set<string>;
}

/**
 * Classify the non-member keys `ids` by their state at op-log position
 * `sinceSeq`, which is what decides whether a `delete` naming them may be sent.
 *
 * A key that does not satisfy the predicate now is either a row that left the
 * set (the client holds it and must drop it) or a row that was never in the set
 * (another tenant's, which the client must learn nothing about). The two differ
 * only in the key's state at the base the client last synced to, so this
 * evaluates the subscriber's own predicate against the key's last post-image at
 * or before `sinceSeq`, through the same compiler the membership probe uses (a
 * derived table named after the shape's table stands in for the row).
 *
 * `ambiguous` holds the keys the log cannot answer for: the post-image was
 * compacted away, the log was trimmed so a key with no entry at the base may
 * still have existed, or the predicate cannot run against a log row. The caller
 * picks the safe side (see `buildShapeDiff`).
 */
export const selectShapeKeysHeldAtBase = (
    sql: SqlExec,
    table: string,
    effectiveWhere: WhereInput | undefined,
    ids: ReadonlyArray<string>,
    sinceSeq: number,
): ShapeKeysAtBase => {
    const verdict: ShapeKeysAtBase = { ambiguous: new Set(), held: new Set() };

    if (ids.length === 0) {
        return verdict;
    }

    const logTable = dsql.identifier(CDC_LOG_TABLE);
    const tableColumn = dsql.identifier("table");
    // The key's newest log row at or before the base: its state when the client last synced.
    const atBase = dsql`c.${tableColumn} = ${table} AND ${sqliteInList(dsql`c.id`, ids, false)} AND c.seq = (
        SELECT MAX(q.seq) FROM ${logTable} q WHERE q.${tableColumn} = c.${tableColumn} AND q.id = c.id AND q.seq <= ${sinceSeq}
    )`;

    const baseRows = runDrizzle<{ compacted: number; id: string; op: string }>(
        sql,
        dsql`SELECT c.id AS id, c.op AS op, c.doc IS NULL AS compacted FROM ${logTable} c WHERE ${atBase}`,
    ).toArray();

    markUnprovableBases(sql, ids, baseRows, verdict.ambiguous);

    try {
        const compiled = compileWhereSql(effectiveWhere, doWhereSqlStrategy);
        const matching = runDrizzle<{ id: string }>(
            sql,
            dsql`SELECT ${dsql.identifier(table)}.id AS id FROM (
                SELECT c.id AS id, c.doc AS ${dsql.identifier(DOC_COLUMN)}, json_extract(c.doc, '$._creationTime') AS _creationTime
                FROM ${logTable} c WHERE ${atBase} AND c.op <> 'delete' AND c.doc IS NOT NULL
            ) AS ${dsql.identifier(table)}${compiled ? dsql` WHERE (${compiled})` : dsql``}`,
        ).toArray();

        for (const row of matching) {
            verdict.held.add(row.id);
        }
    } catch {
        // A predicate that cannot run against a log row says nothing about who held the key.
        for (const id of ids) {
            verdict.ambiguous.add(id);
        }
    }

    return verdict;
};
