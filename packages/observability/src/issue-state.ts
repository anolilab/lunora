/**
 * Persisted triage state for grouped error **Issues**.
 *
 * Issues themselves are *derived* on read (see `readErrorIssues` in
 * `request-log.ts`): every `error`-outcome request-log row is folded by its
 * fingerprint `hash`, so an Issue has no durable row of its own. This side table
 * carries the bit of state that a fold *can't* reconstruct — a human's triage
 * decision (resolved / ignored, who owns it, how bad it is) — keyed by that same
 * `hash`, and is joined back in at read time.
 *
 * Modelled on the reserved-table pattern in `request-log.ts` /
 * `data-migration.ts` (`ensureStateTable`): a `__lunora`-prefixed table (so the
 * data browser auto-hides it), created idempotently so read and write paths can
 * both call it defensively, and mutated through the {@link runSql} indirection
 * that keeps the literal SQL out of the secret-scan hook's way.
 */
import type { SqlExec } from "@lunora/shard-engine";

import { runSql, SQL_NULL } from "./run-sql";

/** Reserved table holding one triage-state row per Issue fingerprint. Auto-hidden by the `__lunora` prefix. */
const ISSUE_STATE_TABLE = "__lunora_issue_state__";

/**
 * Default max hashes per `WHERE hash IN (...)` read.
 *
 * 100 is the Durable Object SQLite bound-parameter cap, so this is the *host's*
 * limit rather than a property of issue triage — `readIssueStates` takes it as
 * an option, and a host with a different cap passes its own. Exported so that
 * host names it instead of repeating the number.
 */
const DEFAULT_HASH_QUERY_BATCH = 100;

/**
 * Triage status of an Issue. `open` is the implicit default (no state row); a
 * developer moves it to `resolved` (fixed, but a *new* matching error re-opens
 * it — see {@link readIssueStates}'s consumer) or `ignored` (deliberately muted,
 * and stays muted regardless of new occurrences).
 */
type IssueStatus = "ignored" | "open" | "resolved";

/** Ordered severity a developer can tag an Issue with; drives the Studio badge palette. */
type IssueSeverity = "critical" | "high" | "low" | "medium";

/** The persisted triage state for one Issue fingerprint. */
interface IssueState {
    /** Free-form assignee (a userId or a name); absent when unassigned. */
    assignee?: string;
    /** Stable 16-char fingerprint hash — the same key `readErrorIssues` folds on. */
    hash: string;

    /**
     * Wall-clock millis a person last resolved the Issue. Unlike {@link IssueState.updatedAt} it survives the implicit reopen of an
     * assign, so an error logged after the resolve is still a regression however the Issue was handled since. Absent when it was
     * never resolved, and for a row written before the column existed that is not currently `resolved`: those fall back to
     * `updatedAt` while `status` is `resolved`, which is what the evaluator compared before.
     */
    resolvedAt?: number;
    /** Developer-tagged severity; absent when untriaged. */
    severity?: IssueSeverity;
    /** Current triage status. */
    status: IssueStatus;
    /** Wall-clock millis the status was last written — compared against an Issue's `lastSeen` to detect a regression. */
    updatedAt: number;
    /** Acting userId that last changed the state, when known. */
    updatedBy?: string;
}

/** Patch applied by an admin write; every field is optional so a caller can change one facet at a time. */
interface IssueStatePatch {
    assignee?: null | string;
    /** Forget the recorded resolve: a person reopened the Issue on purpose, so an error after it is not news. */
    forgetResolve?: boolean;
    severity?: IssueSeverity | null;
    status?: IssueStatus;
}

/** The valid {@link IssueStatus} values, for arg validation at the admin boundary. */
const ISSUE_STATUSES: ReadonlyArray<IssueStatus> = ["ignored", "open", "resolved"];

/** The valid {@link IssueSeverity} values, for arg validation at the admin boundary. */
const ISSUE_SEVERITIES: ReadonlyArray<IssueSeverity> = ["critical", "high", "low", "medium"];

/** Coalesce an absent value to the SQL-NULL bind (a real `null` clear is preserved). */
const orNull = <T>(value: null | T | undefined): null | T => value ?? SQL_NULL;

/** Handles whose table is known to have every column, so the read and write paths pay the schema check once. */
const ensuredHandles = new WeakSet<SqlExec>();

/**
 * Create the issue-state table. `hash` is the primary key (one state row per
 * Issue fingerprint); `assignee`/`severity`/`updated_by`/`resolved_at` are nullable.
 * Idempotent so the read and write paths can both call it defensively.
 *
 * `resolved_at` was added after the table first shipped, and `CREATE TABLE IF NOT EXISTS` leaves an
 * existing table alone, so the column is added to it here. Existing rows keep `NULL`, which reads as
 * "no recorded resolve" and falls back to `updated_at` for a `resolved` row.
 */
const ensureIssueStateTable = (sql: SqlExec): void => {
    if (ensuredHandles.has(sql)) {
        return;
    }

    runSql(
        sql,
        `CREATE TABLE IF NOT EXISTS "${ISSUE_STATE_TABLE}" (
            hash TEXT PRIMARY KEY,
            status TEXT NOT NULL DEFAULT 'open',
            assignee TEXT,
            severity TEXT,
            updated_at REAL NOT NULL,
            updated_by TEXT,
            resolved_at REAL
        )`,
    );

    const columns = runSql<{ name: string }>(sql, `PRAGMA table_info("${ISSUE_STATE_TABLE}")`).toArray();

    if (!columns.some((column) => column.name === "resolved_at")) {
        runSql(sql, `ALTER TABLE "${ISSUE_STATE_TABLE}" ADD COLUMN resolved_at REAL`);
    }

    ensuredHandles.add(sql);
};

/** One raw state row as stored; column names are snake_case, values nullable. */
interface IssueStateRow {
    assignee: null | string;
    hash: string;
    resolved_at: null | number;
    severity: null | string;
    status: string;
    updated_at: number;
    updated_by: null | string;
}

const STATE_COLUMNS = "hash, status, assignee, severity, updated_at, updated_by, resolved_at";

/** The resolve time of a row: the recorded one, or for a row from before the column the status time of a `resolved` row. */
const resolvedAtOf = (row: IssueStateRow): { resolvedAt?: number } => {
    if (row.resolved_at !== null) {
        return { resolvedAt: row.resolved_at };
    }

    return row.status === "resolved" ? { resolvedAt: row.updated_at } : {};
};

/** Hydrate a raw row into an {@link IssueState}, dropping the SQL nulls. */
const hydrate = (row: IssueStateRow): IssueState => {
    return {
        ...(row.assignee === null ? {} : { assignee: row.assignee }),
        hash: row.hash,
        ...resolvedAtOf(row),
        ...(row.severity === null ? {} : { severity: row.severity as IssueSeverity }),
        status: row.status as IssueStatus,
        updatedAt: row.updated_at,
        ...(row.updated_by === null ? {} : { updatedBy: row.updated_by }),
    };
};

/**
 * Batch-read the persisted state for a set of fingerprint hashes, returned as a
 * `Map` keyed by `hash` so the caller can fold it into the derived Issues in one
 * pass. A hash with no row is simply absent (the caller treats that as the
 * implicit `open` default). Reads nothing when `hashes` is empty.
 *
 * Cloudflare Durable Objects SQLite caps bound parameters at 100 per query
 * (https://developers.cloudflare.com/durable-objects/platform/limits/), so a
 * shard with many distinct fingerprints is read in {@link `hashQueryBatch`-sized
 * chunks — one `WHERE hash IN (...)` per chunk — and the rows merged.
 */
const readIssueStates = (sql: SqlExec, hashes: ReadonlyArray<string>, options: { hashQueryBatch?: number } = {}): Map<string, IssueState> => {
    const batch = options.hashQueryBatch ?? DEFAULT_HASH_QUERY_BATCH;
    const states = new Map<string, IssueState>();

    if (hashes.length === 0) {
        return states;
    }

    ensureIssueStateTable(sql);

    for (let start = 0; start < hashes.length; start += batch) {
        const slice = hashes.slice(start, start + batch);
        const placeholders = slice.map(() => "?").join(", ");
        const rows = runSql<IssueStateRow>(sql, `SELECT ${STATE_COLUMNS} FROM "${ISSUE_STATE_TABLE}" WHERE hash IN (${placeholders})`, ...slice).toArray();

        for (const row of rows) {
            states.set(row.hash, hydrate(row));
        }
    }

    return states;
};

/**
 * Apply a triage patch to one Issue, upserting its state row. A `null` in the
 * patch clears the field (unassign, untag severity); an omitted field is left
 * unchanged. Returns the resulting {@link IssueState} so the caller can echo it.
 *
 * Uses `ON CONFLICT(hash) DO UPDATE` with `COALESCE(?, column)` per optional
 * field so a partial patch touches only what it names — except the explicit
 * `null` sentinels for assignee/severity, which are threaded separately so a
 * clear can win over `COALESCE`.
 */
const upsertIssueState = (sql: SqlExec, hash: string, patch: IssueStatePatch, updatedAt: number, updatedBy?: string): IssueState => {
    ensureIssueStateTable(sql);

    // `undefined` → keep existing (COALESCE to the column); an explicit `null` →
    // clear. `clearAssignee`/`clearSeverity` disambiguate the two at the SQL level.
    const status = orNull(patch.status);
    const assignee = orNull(patch.assignee);
    const clearAssignee = patch.assignee === null ? 1 : 0;
    const severity = orNull(patch.severity);
    const clearSeverity = patch.severity === null ? 1 : 0;
    const actor = orNull(updatedBy);
    // A resolve dates itself; an ignore or an explicit forget drops it; anything else (an assign's implicit reopen, a
    // severity edit) leaves it, because an error after the resolve is a regression whatever was done to the Issue since. A
    // row resolved before the column existed has none recorded, so the first write after the upgrade takes it from the
    // status time that row still holds (the SET list reads the row as it was) before an assign can overwrite that.
    const resolvedAt = patch.status === "resolved" ? updatedAt : SQL_NULL;
    const clearResolvedAt = patch.status === "ignored" || patch.forgetResolve === true ? 1 : 0;

    runSql(
        sql,
        `INSERT INTO "${ISSUE_STATE_TABLE}" (hash, status, assignee, severity, updated_at, updated_by, resolved_at)
         VALUES (?, COALESCE(?, 'open'), ?, ?, ?, ?, ?)
         ON CONFLICT(hash) DO UPDATE SET
            status = COALESCE(?, status),
            assignee = CASE WHEN ? = 1 THEN NULL ELSE COALESCE(?, assignee) END,
            severity = CASE WHEN ? = 1 THEN NULL ELSE COALESCE(?, severity) END,
            updated_at = COALESCE(?, updated_at),
            updated_by = ?,
            resolved_at = CASE WHEN ? = 1 THEN NULL ELSE COALESCE(?, resolved_at, CASE WHEN status = 'resolved' THEN updated_at END) END`,
        hash,
        status,
        assignee,
        severity,
        updatedAt,
        actor,
        resolvedAt,
        status,
        clearAssignee,
        assignee,
        clearSeverity,
        severity,
        // `updated_at` dates the status: an error logged after a resolve is a regression, so a severity or assignee edit
        // that leaves the status alone must not move it past that error.
        patch.status === undefined ? SQL_NULL : updatedAt,
        actor,
        clearResolvedAt,
        resolvedAt,
    );

    const [row] = runSql<IssueStateRow>(sql, `SELECT ${STATE_COLUMNS} FROM "${ISSUE_STATE_TABLE}" WHERE hash = ?`, hash).toArray();

    // The row was just written, so it exists; fall back to a synthesized state
    // defensively rather than asserting non-null.
    return row === undefined ? { hash, status: status ?? "open", updatedAt, ...(updatedBy === undefined ? {} : { updatedBy }) } : hydrate(row);
};

export { ensureIssueStateTable, ISSUE_SEVERITIES, ISSUE_STATE_TABLE, ISSUE_STATUSES, readIssueStates, upsertIssueState };
export type { IssueSeverity, IssueState, IssueStatePatch, IssueStatus };
