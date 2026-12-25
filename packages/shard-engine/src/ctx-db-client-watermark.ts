/**
 * The `__client_watermark` table: the per-client custom-mutator watermark for
 * the local-first sync engine (Phase 4).
 *
 * Each row maps an `(identity, client_id)` pair to the highest custom-mutator
 * `mutation_id` the DO has applied for that client. Scoping by the authenticated
 * `identity` (the same fingerprint `__idempotency` uses) keeps the watermark
 * authoritative: a `clientId` is client-supplied and unauthenticated, so without
 * the identity in the key one user could reuse another's `clientId` and suppress
 * their sequence (later seqs classified as already-applied replays). It is a
 * single monotonic counter per pair — the high-watermark the poke protocol
 * echoes back so the client's outbox can drop confirmed pending mutations and
 * TanStack DB can collapse the matching optimistic overlay.
 *
 * Anonymous clients have no authenticated `identity`, so the pair degrades to
 * `("", clientId)` and the `clientId` alone is the principal. The protocol
 * contract is therefore that `clientId` MUST be globally unique per client — the
 * SDK mints it with `crypto.randomUUID` (with a collision-resistant fallback, see
 * `@lunora/client`'s `nextId`), so two anonymous clients never share a watermark
 * namespace. A caller that overrides `clientId` is responsible for the same
 * uniqueness; reusing one across anonymous clients is what the `identity` key
 * guards against once they authenticate.
 *
 * The dispatch contract the watermark enforces (see the DO push path):
 * - `id <= watermark` → already processed (skip, return ok);
 * - `id == watermark + 1` → run the server impl authoritatively and advance the
 * watermark — inside the handler's commit on the transactional path
 * (`commitMutationBookkeeping`, `strict`), so the watermark is durable iff the
 * writes are, and as its own write after they auto-commit on the best-effort
 * one. {@link advanceClientWatermark} spells out why the non-atomic path is
 * still safe;
 * - `id > watermark + 1` → an out-of-order gap; the batch halts so the client
 * resends from `watermark + 1`.
 *
 * Each row carries `last_seen_at`, stamped whenever the push path reads or
 * advances it, so the shard can drop clients it has not heard from in a long
 * time ({@link trimClientWatermark}). A client that comes back after its row was
 * dropped would otherwise be wedged on a gap, so the push path adopts its
 * sequence when it is exactly one past the watermark the client says it last saw
 * confirmed (see `classifyClientMutation` in the DO).
 *
 * Extracted as a cohesive unit (it touches the store only through `SqlExec`);
 * `ctx-db.ts` re-exports these so existing import sites resolve unchanged.
 */

import { sql as dsql } from "drizzle-orm";

import type { SqlExec } from "./ctx-db";
import { runDrizzle } from "./do-exec";

const CLIENT_WATERMARK_TABLE = "__client_watermark";

/** Index backing {@link trimClientWatermark}'s `WHERE last_seen_at < ?` sweep without scanning the table. */
const CLIENT_WATERMARK_SEEN_INDEX = `${CLIENT_WATERMARK_TABLE}_last_seen_at`;

/** A stored watermark row: the highest applied sequence and when the push path last read or advanced it (millis). */
interface ClientWatermarkRow {
    lastMutationId: number;
    lastSeenAt: number;
}

/**
 * Create the `__client_watermark` table. Keyed by `(identity, client_id)`;
 * `last_mutation_id` is the monotonic high-watermark of applied custom mutations
 * for that pair, `last_seen_at` drives the retention sweep. Created alongside
 * `__cdc_log` (custom mutators imply CDC), so non-sync apps pay nothing.
 */
const migrateClientWatermark = (sql: SqlExec): void => {
    runDrizzle(
        sql,
        dsql`CREATE TABLE IF NOT EXISTS ${dsql.identifier(CLIENT_WATERMARK_TABLE)} (
            identity TEXT NOT NULL,
            client_id TEXT NOT NULL,
            last_mutation_id INTEGER NOT NULL,
            last_seen_at REAL NOT NULL,
            PRIMARY KEY (identity, client_id)
        )`,
    );

    const columns = runDrizzle<{ name: string }>(sql, dsql`PRAGMA table_info(${dsql.identifier(CLIENT_WATERMARK_TABLE)})`).toArray();

    if (!columns.some((column) => column.name === "last_seen_at")) {
        // A shard created before the column existed. Its rows are stamped with the
        // upgrade time, not 0: a 0 would make the first sweep drop every live
        // client at once. One statement, so no crash can leave the column added
        // and the stamp missing. DDL takes no bound parameters, hence the inlined
        // integer.
        runDrizzle(
            sql,
            dsql`ALTER TABLE ${dsql.identifier(CLIENT_WATERMARK_TABLE)} ADD COLUMN last_seen_at REAL NOT NULL DEFAULT ${dsql.raw(String(Date.now()))}`,
        );
    }

    // Isolated like `__idempotency`'s index: a failed first build must not brick
    // cold starts; the sweep falls back to a table scan until the next wake retries.
    try {
        runDrizzle(
            sql,
            dsql`CREATE INDEX IF NOT EXISTS ${dsql.identifier(CLIENT_WATERMARK_SEEN_INDEX)} ON ${dsql.identifier(CLIENT_WATERMARK_TABLE)} (last_seen_at)`,
        );
    } catch {
        /* degraded sweep; the next cold start retries */
    }
};

/**
 * Read a client's stored watermark row, or `undefined` when the pair has no row
 * (never seen, or swept). The push path reads `last_seen_at` with the watermark
 * to decide whether the row is due a fresh stamp.
 */
const readClientWatermarkRow = (sql: SqlExec, identity: string, clientId: string): ClientWatermarkRow | undefined => {
    const row = runDrizzle<{ last_mutation_id: number; last_seen_at: number }>(
        sql,
        dsql`SELECT last_mutation_id, last_seen_at FROM ${dsql.identifier(CLIENT_WATERMARK_TABLE)} WHERE identity = ${identity} AND client_id = ${clientId} LIMIT 1`,
    ).toArray()[0];

    return row === undefined ? undefined : { lastMutationId: row.last_mutation_id, lastSeenAt: row.last_seen_at };
};

/**
 * Read a client's current watermark — the highest `mutation_id` applied for
 * `(identity, clientId)`, or `0` when the pair is unseen (so its first mutation
 * is `watermark + 1 == 1`). `identity` is the authenticated user fingerprint
 * (`""` for anonymous), so a reused/spoofed `clientId` under a different identity
 * reads its own zeroed counter and can't suppress the real owner's sequence.
 */
const readClientWatermark = (sql: SqlExec, identity: string, clientId: string): number => readClientWatermarkRow(sql, identity, clientId)?.lastMutationId ?? 0;

/** Stamp a pair's `last_seen_at` without moving its watermark. A no-op when the pair has no row. */
const touchClientWatermark = (sql: SqlExec, identity: string, clientId: string, now: number): void => {
    runDrizzle(sql, dsql`UPDATE ${dsql.identifier(CLIENT_WATERMARK_TABLE)} SET last_seen_at = ${now} WHERE identity = ${identity} AND client_id = ${clientId}`);
};

/**
 * Advance an `(identity, clientId)` pair's watermark to `mutationId` and stamp
 * its `last_seen_at`. On the best-effort path this runs as its own write AFTER
 * the mutator's writes auto-commit — NOT atomically with them (the transactional path,
 * `commitMutationBookkeeping` in `shard-do.ts`, calls this with
 * `{ strict: true }` inside the handler's commit instead). The non-atomic case is safe because the gap
 * self-heals: a crash between the handler commit and this advance leaves the
 * watermark behind, so the client's unacked replay re-classifies as `"next"`,
 * re-runs idempotently (the idempotency row dedups the actual write), and
 * re-advances — only ever *replaying*, never skipping or double-applying. The
 * `MAX(...)` upsert keeps the column monotonic even if an out-of-order advance is
 * ever attempted.
 */
const advanceClientWatermark = (sql: SqlExec, identity: string, clientId: string, mutationId: number, now: number): void => {
    runDrizzle(
        sql,
        dsql`INSERT INTO ${dsql.identifier(CLIENT_WATERMARK_TABLE)} (identity, client_id, last_mutation_id, last_seen_at) VALUES (${identity}, ${clientId}, ${mutationId}, ${now})
             ON CONFLICT(identity, client_id) DO UPDATE SET last_mutation_id = MAX(last_mutation_id, excluded.last_mutation_id), last_seen_at = excluded.last_seen_at`,
    );
};

/**
 * Drop at most `maxRows` watermark rows of clients the push path has not read or
 * advanced since `olderThanTs` (millis), oldest first, and report whether stale
 * rows remain. Bounded like `trimCdcChanges`, and for the same reason: the first
 * sweep after an upgrade faces every row the table gathered before it had a
 * sweep, and an unbounded `DELETE` that exceeds the DO's limits aborts having
 * removed nothing, then runs again unchanged.
 */
const trimClientWatermark = (sql: SqlExec, olderThanTs: number, maxRows: number): boolean => {
    runDrizzle(
        sql,
        dsql`DELETE FROM ${dsql.identifier(CLIENT_WATERMARK_TABLE)} WHERE rowid IN (
            SELECT rowid FROM ${dsql.identifier(CLIENT_WATERMARK_TABLE)} WHERE last_seen_at < ${olderThanTs} ORDER BY last_seen_at ASC LIMIT ${maxRows}
        )`,
    );

    return runDrizzle(sql, dsql`SELECT 1 FROM ${dsql.identifier(CLIENT_WATERMARK_TABLE)} WHERE last_seen_at < ${olderThanTs} LIMIT 1`).toArray().length > 0;
};

export {
    advanceClientWatermark,
    CLIENT_WATERMARK_TABLE,
    migrateClientWatermark,
    readClientWatermark,
    readClientWatermarkRow,
    touchClientWatermark,
    trimClientWatermark,
};
export type { ClientWatermarkRow };
