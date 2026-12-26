/**
 * Durable streams: the persisted backing store for a `.stream()` procedure
 * declared `durable`.
 *
 * An ordinary stream is a per-socket iterator — the producer is owned by the
 * socket that opened it, so a reload mid-generation loses everything already
 * yielded and cannot be resumed. That is fine for a progress feed and wrong for
 * anything expensive: a model's answer must survive a refresh, and a second tab
 * watching the same run must see the same tokens.
 *
 * A durable stream separates three concerns. **Identity:** a run is keyed by
 * `(functionPath, args)`, so the same call from any socket attaches to the same
 * run rather than starting a second one. **Durability:** every chunk is appended
 * to `__stream_chunks` under a monotonic `seq` before it reaches a socket, so a
 * reconnect replays from the last `seq` the client acknowledged and continues
 * live from there. **Lifetime:** `__stream_runs` records the terminal state, so
 * a client that attaches after the producer finished still gets the full
 * transcript and a `complete` frame instead of hanging.
 *
 * The store is host-neutral (it touches SQLite only through {@link SqlExec});
 * driving the producer and fanning chunks out to attached sockets is the host's
 * job.
 *
 * **Known ceiling.** A run whose producer dies with the DO instance (eviction
 * mid-generation) stays `running` with no live producer. Attaching to one
 * replays the persisted prefix and then fails with `STREAM_INTERRUPTED` rather
 * than silently restarting the handler — re-running a model call would bill
 * twice and duplicate the tail. Resumable-on-the-server producers would need
 * the handler itself to be replay-safe; use `@lunora/workflow` when you need
 * that guarantee today.
 */

import type { ErrorBody } from "@lunora/errors";
import { sql as dsql } from "drizzle-orm";

import type { SqlExec } from "./ctx-db";
import { runDrizzle } from "./do-exec";

const STREAM_RUNS_TABLE = "__stream_runs";
const STREAM_CHUNKS_TABLE = "__stream_chunks";

/** Terminal and non-terminal states a durable run can be in. */
type DurableStreamStatus = "complete" | "error" | "running";

/** What a failed run records and replays: the code and message, and the client-visible detail `toErrorBody` resolved. */
type DurableStreamFailure = Pick<ErrorBody, "code" | "docsUrl" | "hint" | "message" | "why">;

/** A durable run's header row — everything but the chunks themselves. */
interface DurableStreamRun {
    /** The failure's documentation link as `toErrorBody` resolved it, custom ones included; only when `status === "error"`. */
    docsUrl?: string;
    /** Redacted error message, present only when `status === "error"`. */
    error?: string;
    /** Error code, present only when `status === "error"`. */
    errorCode?: string;
    /** The failure's `hint` as `toErrorBody` resolved it; only when `status === "error"` and the failure had one. */
    hint?: ErrorBody["hint"];
    /** Highest `seq` appended so far; `0` before the first chunk. */
    lastSeq: number;
    /** Wall-clock millis when the run started — drives TTL trimming. */
    startedAt: number;
    status: DurableStreamStatus;
    /** The failure's `why` explanation; only when `status === "error"` and the failure had one. */
    why?: string;
}

/** One persisted chunk, in `seq` order. */
interface DurableStreamChunk {
    /** The wire-encoded chunk payload, JSON-stringified. */
    dataJson: string;
    seq: number;
}

/**
 * Create the durable-stream tables. Both are always present (empty until the
 * first durable stream runs, so a project with none pays nothing) because a
 * durable stream can be declared without a schema migration.
 */
const migrateDurableStreams = (sql: SqlExec): void => {
    runDrizzle(
        sql,
        dsql`CREATE TABLE IF NOT EXISTS ${dsql.identifier(STREAM_RUNS_TABLE)} (
            run_key TEXT PRIMARY KEY,
            status TEXT NOT NULL,
            last_seq INTEGER NOT NULL DEFAULT 0,
            error_code TEXT,
            error TEXT,
            docs_url TEXT,
            hint TEXT,
            why TEXT,
            started_at REAL NOT NULL,
            ttl_ms REAL NOT NULL
        )`,
    );

    // A table created by an earlier build lacks the failure's detail columns, and `CREATE TABLE IF NOT EXISTS` will not
    // add them. Pragma-checked rather than blindly ALTERed: this runs on every cold start, and an ALTER
    // that raises "duplicate column" each time is a failed statement per wake. Same shape as
    // `ctx-db-search-state.ts`.
    const columns = new Set(
        runDrizzle<{ name: string }>(sql, dsql`PRAGMA table_info(${dsql.identifier(STREAM_RUNS_TABLE)})`)
            .toArray()
            .map((column) => column.name),
    );

    for (const column of ["docs_url", "hint", "why"]) {
        if (!columns.has(column)) {
            runDrizzle(sql, dsql`ALTER TABLE ${dsql.identifier(STREAM_RUNS_TABLE)} ADD COLUMN ${dsql.identifier(column)} TEXT`);
        }
    }

    runDrizzle(
        sql,
        dsql`CREATE TABLE IF NOT EXISTS ${dsql.identifier(STREAM_CHUNKS_TABLE)} (
            run_key TEXT NOT NULL,
            seq INTEGER NOT NULL,
            data_json TEXT NOT NULL,
            PRIMARY KEY (run_key, seq)
        )`,
    );
};

/** The `{ hint }` a stored hint column holds (a JSON string or array of strings), or `{}` when there is none or it is unreadable. */
const hintOf = (stored: string | null): { hint?: ErrorBody["hint"] } => {
    if (stored === null) {
        return {};
    }

    try {
        const hint: unknown = JSON.parse(stored);

        return typeof hint === "string" || (Array.isArray(hint) && hint.every((entry) => typeof entry === "string")) ? { hint } : {};
    } catch {
        return {};
    }
};

/** Read a run header, or `undefined` when the run was never started (or was trimmed). */
const readStreamRun = (sql: SqlExec, runKey: string): DurableStreamRun | undefined => {
    const rows = runDrizzle<{
        docs_url: string | null;
        error: string | null;
        error_code: string | null;
        hint: string | null;
        last_seq: number;
        started_at: number;
        status: string;
        why: string | null;
    }>(
        sql,
        dsql`SELECT status, last_seq, error_code, error, docs_url, hint, why, started_at FROM ${dsql.identifier(STREAM_RUNS_TABLE)} WHERE run_key = ${runKey} LIMIT 1`,
    ).toArray();

    const row = rows[0];

    if (row === undefined) {
        return undefined;
    }

    return {
        ...(row.docs_url === null ? {} : { docsUrl: row.docs_url }),
        ...(row.error === null ? {} : { error: row.error }),
        ...(row.error_code === null ? {} : { errorCode: row.error_code }),
        ...hintOf(row.hint),
        lastSeq: row.last_seq,
        startedAt: row.started_at,
        status: row.status as DurableStreamStatus,
        ...(row.why === null ? {} : { why: row.why }),
    };
};

/**
 * Drop every chunk under a run key.
 *
 * All three reclamation paths — a fresh claim, an explicit delete, and a
 * terminal whose run row a sweep already took — need exactly this, and each
 * carried its own copy. The sweep's own delete is deliberately NOT one of them:
 * it is scoped by a subselect over `__stream_runs` and takes many keys at once.
 */
const deleteStreamChunks = (sql: SqlExec, runKey: string): void => {
    runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(STREAM_CHUNKS_TABLE)} WHERE run_key = ${runKey}`);
};

/**
 * Claim a run for production. Returns `true` when this caller created the row
 * and therefore owns the producer; `false` when a run already exists, in which
 * case the caller attaches to it instead of starting a second handler.
 *
 * The read and the insert are not a race despite being two statements: a DO
 * executes one event at a time and nothing awaits between them, so no second
 * attach can interleave. `RETURNING` would fold them into one statement, but
 * nothing else in the engine relies on it against workerd's SQLite yet.
 */
const claimStreamRun = (sql: SqlExec, runKey: string, startedAt: number, ttlMs: number): boolean => {
    if (readStreamRun(sql, runKey) !== undefined) {
        return false;
    }

    // A fresh claim is a fresh transcript, so the key must start empty: chunks a
    // sweep orphaned under it are `INSERT OR IGNORE`d over, silently dropping
    // this run's own chunks at the colliding seqs.
    deleteStreamChunks(sql, runKey);

    runDrizzle(
        sql,
        dsql`INSERT INTO ${dsql.identifier(STREAM_RUNS_TABLE)} (run_key, status, last_seq, started_at, ttl_ms)
             VALUES (${runKey}, ${"running"}, 0, ${startedAt}, ${ttlMs})`,
    );

    return true;
};

/**
 * Drop a run and its chunks outright — the reclaim path.
 *
 * A run is not a cache of an answer: it is the transcript of one execution. When
 * that execution can no longer be attached to (its producer died with the
 * instance) or a caller is asking for a NEW one rather than resuming, the row has
 * to go, or its key stays wedged until the TTL expires.
 */
const deleteStreamRun = (sql: SqlExec, runKey: string): void => {
    deleteStreamChunks(sql, runKey);
    runDrizzle(sql, dsql`DELETE FROM ${dsql.identifier(STREAM_RUNS_TABLE)} WHERE run_key = ${runKey}`);
};

/**
 * Append one chunk. Called before the chunk reaches any socket, so a client that
 * reconnects can always ask for everything after the last `seq` it saw without a
 * gap.
 *
 * Deliberately one statement: the run row's `last_seq` is written once at the
 * terminal instead of per chunk. A token-at-a-time generation is thousands of
 * chunks, and nothing reads `last_seq` mid-run — an attach replays from
 * `__stream_chunks` itself — so the second write was pure cost on the hottest
 * path this feature has.
 */
const appendStreamChunk = (sql: SqlExec, runKey: string, seq: number, dataJson: string): void => {
    runDrizzle(sql, dsql`INSERT OR IGNORE INTO ${dsql.identifier(STREAM_CHUNKS_TABLE)} (run_key, seq, data_json) VALUES (${runKey}, ${seq}, ${dataJson})`);
};

/**
 * Read the persisted chunks after `sinceSeq`, in order. `sinceSeq = 0` replays
 * the whole transcript, which is what a first-time attach to a finished run
 * asks for. At most `limit` of them (`-1` is SQLite's "no limit"): a transcript
 * can be far larger than what a caller should hold at once.
 */
const readStreamChunks = (sql: SqlExec, runKey: string, sinceSeq: number, limit = -1): DurableStreamChunk[] =>
    runDrizzle<{ data_json: string; seq: number }>(
        sql,
        dsql`SELECT seq, data_json FROM ${dsql.identifier(STREAM_CHUNKS_TABLE)} WHERE run_key = ${runKey} AND seq > ${sinceSeq} ORDER BY seq ASC LIMIT ${limit}`,
    )
        .toArray()
        .map((row) => {
            return { dataJson: row.data_json, seq: row.seq };
        });

/**
 * Mark a run finished. `errorCode`/`error`/`docsUrl`/`hint`/`why` are written only for the
 * `error` status.
 *
 * A run whose row is already gone gets its chunks dropped instead. The
 * runner's sweep spares a run it is producing, but a {@link trimStreamRuns}
 * caller that does not pass it can still take the row mid-run — and everything
 * appended afterwards is unreachable by every FUTURE sweep, which finds expired
 * runs through `__stream_runs`. Recording the terminal would resurrect a run
 * past its own retention; reclaiming the chunks is the honest half, and it is
 * what keeps the next claim under that key from inheriting them through
 * `appendStreamChunk`'s `INSERT OR IGNORE`.
 */
const finishStreamRun = (sql: SqlExec, runKey: string, status: "complete" | "error", lastSeq: number, failure?: DurableStreamFailure): void => {
    if (readStreamRun(sql, runKey) === undefined) {
        deleteStreamChunks(sql, runKey);

        return;
    }

    /* eslint-disable unicorn/no-null -- SQL NULL is the value being written: a run that completes must clear its error columns, and `undefined` is not bindable */
    const errorCode = failure?.code ?? null;
    const errorMessage = failure?.message ?? null;
    const documentationUrl = failure?.docsUrl ?? null;
    const hint = failure?.hint === undefined ? null : JSON.stringify(failure.hint);
    const why = failure?.why ?? null;
    /* eslint-enable unicorn/no-null */

    runDrizzle(
        sql,
        dsql`UPDATE ${dsql.identifier(STREAM_RUNS_TABLE)}
             SET status = ${status}, last_seq = ${lastSeq}, error_code = ${errorCode}, error = ${errorMessage}, docs_url = ${documentationUrl}, hint = ${hint}, why = ${why}
             WHERE run_key = ${runKey}`,
    );
};

/**
 * Drop every run (and its chunks) whose OWN retention window has elapsed —
 * except the runs in `live`, which are still producing on this instance.
 *
 * Each run stores the `ttlMs` of the procedure that created it, so the comparison
 * is per row. A shard mixing a 24h chat transcript with a 60s progress stream
 * must not lose the former because the latter happened to trigger the sweep.
 *
 * `ttlMs` is retention for a TRANSCRIPT, measured from `startedAt`, and a
 * generation may run past it. Trimming a still-producing run deleted the prefix
 * a reconnecting consumer resumes from: it asked for everything after chunk
 * `k` and silently got only what the producer appended after the sweep. The
 * caller passes the keys it is producing; a `running` row NOT among them has no
 * producer (a Durable Object runs one instance at a time, so a producer on a
 * previous instance died with it) and is abandoned, so it is trimmed like a
 * finished one.
 *
 * Deletes key by key rather than with one `NOT IN (…)`: the live set is
 * unbounded and workerd's SQLite caps bound parameters at 100.
 * ponytail: one statement pair per expired run; batch it if a sweep ever finds thousands.
 */
const trimStreamRuns = (sql: SqlExec, now: number, live: ReadonlySet<string>): void => {
    const expired = runDrizzle<{ run_key: string }>(
        sql,
        dsql`SELECT run_key FROM ${dsql.identifier(STREAM_RUNS_TABLE)} WHERE started_at + ttl_ms < ${now}`,
    ).toArray();

    for (const { run_key: runKey } of expired) {
        if (!live.has(runKey)) {
            deleteStreamRun(sql, runKey);
        }
    }
};

export { appendStreamChunk, claimStreamRun, deleteStreamRun, finishStreamRun, migrateDurableStreams, readStreamChunks, readStreamRun, trimStreamRuns };
export type { DurableStreamChunk, DurableStreamFailure, DurableStreamRun, DurableStreamStatus };
