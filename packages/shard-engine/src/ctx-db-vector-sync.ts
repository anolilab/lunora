/**
 * The `__lunora_vector_sync` table: one record per row whose vectors are not
 * known to match it.
 *
 * A vector index lives outside the shard's SQLite, so a write syncs it only after
 * the commit, and that sync can fail or never run. The record is written next to
 * the row, in the same transaction, and removed once a sync of that row succeeded.
 * What remains is the set of written rows whose index entry may be stale, which the
 * shard's alarm retries and an operator can list.
 *
 * A record holds no document. A retry reads the row as it is THEN, so it can only
 * ever write the current value, and a row that is gone means its vectors go too.
 */

import { LunoraError } from "@lunora/errors";
import { sql as dsql } from "drizzle-orm";

import type { SqlExec } from "./ctx-db";
import { runDrizzle } from "./do-exec";
import { DOC_COLUMN, tryRowToDocument } from "./do-sql";

const VECTOR_SYNC_TABLE = "__lunora_vector_sync";

/** Longest error text kept on a record; an embedder's error can carry a whole response body. */
const VECTOR_SYNC_ERROR_LENGTH = 500;

/** Names the write a record stands for. */
interface VectorSyncKey {
    id: string;
    table: string;
    /** Fresh per write, so a sync of an older write cannot settle the record of a newer one. */
    token: string;
}

interface VectorSyncRecord extends VectorSyncKey {
    /** Syncs started so far, the write's own included. */
    attempts: number;
}

/** One record as served by `getVectorSyncQueue`. */
interface VectorSyncEntry {
    /** Syncs started so far, the write's own included. */
    attempts: number;
    /** The last failure, or `undefined` when no sync of this write has failed yet. */
    error: string | undefined;
    id: string;
    /** When the next retry is due, or, once `parked`, when the retries stopped. */
    nextAttemptAt: number;
    /** The retries ran out: only a new write of the row, a backfill or an operator's retry syncs it. */
    parked: boolean;
    table: string;
    /** When the write that is not synced yet was made. */
    writtenAt: number;
}

interface VectorSyncColumns {
    attempts: number;
    dead: number;
    last_error: string | null;
    next_attempt_at: number;
    row_id: string;
    table_name: string;
    token: string;
    written_at: number;
}

const TABLE = dsql.identifier(VECTOR_SYNC_TABLE);

const migrateVectorSync = (sql: SqlExec): void => {
    runDrizzle(
        sql,
        dsql`CREATE TABLE IF NOT EXISTS ${TABLE} (
            table_name TEXT NOT NULL,
            row_id TEXT NOT NULL,
            token TEXT NOT NULL,
            attempts INTEGER NOT NULL,
            next_attempt_at REAL NOT NULL,
            written_at REAL NOT NULL,
            dead INTEGER NOT NULL DEFAULT 0,
            last_error TEXT,
            PRIMARY KEY (table_name, row_id)
        )`,
    );

    // Leads with `dead` so the due scan reads only live records.
    runDrizzle(sql, dsql`CREATE INDEX IF NOT EXISTS ${dsql.identifier(`${VECTOR_SYNC_TABLE}_due`)} ON ${TABLE} (dead, next_attempt_at)`);
};

/** Record a write whose sync is still to run. Replaces the row's earlier record: the newest write is the one to index. */
const recordVectorSync = (sql: SqlExec, key: VectorSyncKey, now: number, nextAttemptAt: number): void => {
    runDrizzle(
        sql,
        dsql`INSERT OR REPLACE INTO ${TABLE} (table_name, row_id, token, attempts, next_attempt_at, written_at, dead)
            VALUES (${key.table}, ${key.id}, ${key.token}, 1, ${nextAttemptAt}, ${now}, 0)`,
    );
};

const readVectorSync = (sql: SqlExec, table: string, id: string): VectorSyncRecord | undefined => {
    const [row] = runDrizzle<Pick<VectorSyncColumns, "attempts" | "token">>(
        sql,
        dsql`SELECT token, attempts FROM ${TABLE} WHERE table_name = ${table} AND row_id = ${id}`,
    ).toArray();

    return row === undefined ? undefined : { attempts: row.attempts, id, table, token: row.token };
};

/** The live records due at `now`, oldest due first. */
const readDueVectorSync = (sql: SqlExec, now: number, limit: number): VectorSyncRecord[] =>
    runDrizzle<Pick<VectorSyncColumns, "attempts" | "row_id" | "table_name" | "token">>(
        sql,
        dsql`SELECT table_name, row_id, token, attempts FROM ${TABLE} WHERE dead = 0 AND next_attempt_at <= ${now} ORDER BY next_attempt_at ASC LIMIT ${limit}`,
    )
        .toArray()
        .map((row) => {
            return { attempts: row.attempts, id: row.row_id, table: row.table_name, token: row.token };
        });

/**
 * Count a retry before it runs and set when the next one is due, so a sync that takes
 * the whole instance down with it still moves along the backoff.
 */
const startVectorSync = (sql: SqlExec, record: VectorSyncRecord, nextAttemptAt: number): VectorSyncRecord => {
    const attempts = record.attempts + 1;

    runDrizzle(
        sql,
        dsql`UPDATE ${TABLE} SET attempts = ${attempts}, next_attempt_at = ${nextAttemptAt}
            WHERE table_name = ${record.table} AND row_id = ${record.id} AND token = ${record.token}`,
    );

    return { ...record, attempts };
};

/** Remove the record of a write that is synced. A record of a newer write stays. */
const forgetVectorSync = (sql: SqlExec, key: VectorSyncKey): void => {
    runDrizzle(sql, dsql`DELETE FROM ${TABLE} WHERE table_name = ${key.table} AND row_id = ${key.id} AND token = ${key.token}`);
};

/** Store a failed sync: due again at `at`, or parked at `at`. A record of a newer write is left alone. */
const failVectorSync = (sql: SqlExec, key: VectorSyncKey, failure: { at: number; error: string; parked: boolean }): void => {
    runDrizzle(
        sql,
        dsql`UPDATE ${TABLE} SET next_attempt_at = ${failure.at}, dead = ${failure.parked ? 1 : 0}, last_error = ${failure.error.slice(0, VECTOR_SYNC_ERROR_LENGTH)}
            WHERE table_name = ${key.table} AND row_id = ${key.id} AND token = ${key.token}`,
    );
};

/** When the earliest live record is due, or `undefined` when nothing waits for a retry. */
const nextVectorSyncAt = (sql: SqlExec): number | undefined => {
    const [row] = runDrizzle<{ due: number | null }>(sql, dsql`SELECT MIN(next_attempt_at) AS due FROM ${TABLE} WHERE dead = 0`).toArray();

    return row?.due ?? undefined;
};

/**
 * Put records back on the first rung, due at `now`: every record, those of one
 * table, or one row's. Answers how many there were. Each gets a new token, so a
 * sync already running cannot write its failure over the reset.
 */
const requeueVectorSync = (sql: SqlExec, now: number, target: { id?: string; table?: string } = {}): number => {
    const { id, table } = target;
    const byTable = table === undefined ? dsql`1 = 1` : dsql`table_name = ${table}`;
    const where = id === undefined ? byTable : dsql`${byTable} AND row_id = ${id}`;
    const [row] = runDrizzle<{ total: number }>(sql, dsql`SELECT COUNT(*) AS total FROM ${TABLE} WHERE ${where}`).toArray();
    const total = row?.total ?? 0;

    if (total > 0) {
        runDrizzle(sql, dsql`UPDATE ${TABLE} SET token = lower(hex(randomblob(16))), attempts = 0, next_attempt_at = ${now}, dead = 0 WHERE ${where}`);
    }

    return total;
};

/** `[table, id]`, the primary key, which a record keeps for its whole life. */
const parseVectorSyncCursor = (cursor: string): [string, string] => {
    let parsed: unknown;

    try {
        parsed = JSON.parse(cursor);
    } catch {
        parsed = undefined;
    }

    if (!Array.isArray(parsed) || parsed.length !== 2 || typeof parsed[0] !== "string" || typeof parsed[1] !== "string") {
        throw new LunoraError("BAD_REQUEST", `getVectorSyncQueue: malformed cursor ${JSON.stringify(cursor)}`);
    }

    return [parsed[0], parsed[1]];
};

/** One page of records, live and parked alike, ordered by table and row id. */
const readVectorSyncQueue = (sql: SqlExec, limit: number, cursor?: string): { entries: VectorSyncEntry[]; nextCursor: string | undefined } => {
    const after = cursor === undefined ? undefined : parseVectorSyncCursor(cursor);
    const where = after === undefined ? dsql`` : dsql`WHERE (table_name, row_id) > (${after[0]}, ${after[1]})`;
    // One row past the page says whether another page exists.
    const rows = runDrizzle<VectorSyncColumns>(
        sql,
        dsql`SELECT table_name, row_id, attempts, next_attempt_at, written_at, dead, last_error FROM ${TABLE} ${where} ORDER BY table_name ASC, row_id ASC LIMIT ${limit + 1}`,
    ).toArray();
    const entries = rows.slice(0, limit).map((row): VectorSyncEntry => {
        return {
            attempts: row.attempts,
            error: row.last_error ?? undefined,
            id: row.row_id,
            nextAttemptAt: row.next_attempt_at,
            parked: row.dead === 1,
            table: row.table_name,
            writtenAt: row.written_at,
        };
    });
    const last = entries.at(-1);

    return { entries, nextCursor: rows.length > limit && last !== undefined ? JSON.stringify([last.table, last.id]) : undefined };
};

/**
 * The stored document behind a record: `undefined` when the row is gone. Throws
 * when the stored document cannot be parsed, because "unreadable" must never be
 * taken for "deleted": that would remove the vectors of a row that still exists.
 */
const readVectorSyncDocument = (sql: SqlExec, table: string, id: string): Record<string, unknown> | undefined => {
    const [row] = runDrizzle(sql, dsql`SELECT id, _creationTime, ${dsql.identifier(DOC_COLUMN)} FROM ${dsql.identifier(table)} WHERE id = ${id}`).toArray();

    if (row === undefined) {
        return undefined;
    }

    const document = tryRowToDocument(row);

    if (document === undefined) {
        throw new LunoraError("INTERNAL", `the stored document of "${table}" row ${id} cannot be parsed`);
    }

    return document;
};

export {
    failVectorSync,
    forgetVectorSync,
    migrateVectorSync,
    nextVectorSyncAt,
    readDueVectorSync,
    readVectorSync,
    readVectorSyncDocument,
    readVectorSyncQueue,
    recordVectorSync,
    requeueVectorSync,
    startVectorSync,
    VECTOR_SYNC_TABLE,
};
export type { VectorSyncEntry, VectorSyncKey, VectorSyncRecord };
