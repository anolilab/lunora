/**
 * Node adapter: a SQLite-backed job table satisfying the provider-neutral
 * `@lunora/platform` `SchedulerHost` contract.
 *
 * `SchedulerHost`'s docstring promises three things: at-least-once delivery,
 * durable persistence across host recycling, and time-based dispatch. On
 * Cloudflare all three come from `SchedulerDO` — Durable Object storage holds
 * the job rows and workerd re-delivers the alarm that drains them, even after
 * the process that scheduled a job is long gone.
 *
 * A Node process has no runtime to hand that job to, so this host owns the
 * whole loop itself: rows live in `_lunora_scheduler_jobs` on the same
 * `better-sqlite3` connection as the rest of the shard, and **every pending
 * row is re-armed from the table** — at construction and by a recurring window
 * pass, each arming only the rows due within {@link ARM_WINDOW_MS}, so a large
 * backlog of far-off jobs costs no timers. That last part is what turns persistence into
 * durability. An earlier revision of this file persisted nothing and said so,
 * on the grounds that "persisting the job row without something to re-arm it
 * would be worse than this in-memory implementation" — correct as far as it
 * went, and the missing half was simply the re-arm.
 *
 * A job whose `scheduled_for` elapsed while nothing was running fires on the
 * next construction rather than being dropped: late, but delivered, which is
 * what at-least-once owes a caller.
 *
 * The contract's optional `deadLetter` member is declared again here. Plan 267
 * removed it, correctly: it is the documented at-least-once claim, and this
 * host's timer body used to delete a row rather than deliver it, so nothing
 * could ever exhaust a retry budget and "parked" was a state no job could
 * reach. Delivery now exists (`onDispatch`), failures increment `attempts`,
 * and a job that burns its budget lands in `state = 'dead'` — so the member
 * describes something real rather than being re-declared on the same evidence
 * that justified dropping it.
 *
 * `cron` **is** implemented here, and this is the first host in the repo to
 * populate it. Its optionality on the contract is Cloudflare-shaped — crons
 * live in `wrangler.jsonc` and are reconciled at build time, so there is no
 * runtime call that could add one — and `SchedulerHost.cron`'s docstring is
 * explicit that presence is a host's declaration that dynamic cron works. On
 * Node it does: expressions are parsed by `@visulima/cron-parser`'s `cloudflare`
 * entry (the dialect `@lunora/scheduler` validates with, so one grammar stays
 * authoritative across the repo: the default dialect reads weekday 1 as Monday,
 * Cloudflare as Sunday) and re-armed from the durable table on
 * construction exactly like one-shot jobs. The sixth, seconds-leading field the
 * host contract's conformance suite registers stays accepted (`seconds:
 * "optional"`, as `@lunora/scheduler` does); a five-field expression keeps the
 * Cloudflare weekday numbering.
 *
 * An app's DECLARED crons (the generated `LUNORA_CRONS` map) go through
 * `declareCrons`, not `cron`. `cron` keys a row by expression and function
 * path, so two declared jobs that share both but differ in args would collapse
 * into one, and it has no way to drop a job the app no longer declares, whose
 * row would keep firing on every restart. `declareCrons` keys by job name and
 * replaces the whole declared set; rows registered through `cron` are not
 * touched by it.
 */

import { randomUUID } from "node:crypto";
import { deserialize, serialize } from "node:v8";

import { LunoraError } from "@lunora/errors";
import type { ScheduledJob, ScheduledJobRecord, ScheduledJobStatus, ScheduleOptions, SchedulerHost } from "@lunora/platform";
import isValidCronExpression from "@lunora/scheduler/validate";
import { parse } from "@visulima/cron-parser/cloudflare";
import type Database from "better-sqlite3";

/**
 * The `cloudflare` entry fixes the dialect; `seconds` keeps the optional leading seconds field working.
 * `tz` pins UTC, as Cloudflare's cron triggers are: without it the parser uses the process's local
 * zone, so a `0 9 * * *` declared for 09:00 UTC would fire at 09:00 local and move again across DST.
 */
const CRON_PARSE_OPTIONS = { seconds: "optional", tz: "UTC" } as const;

/**
 * Retry policy applied when a caller supplies none. `ScheduleOptions.retry`
 * documents each field as falling back to "the host's defaults"; these are this
 * host's, and they are deliberately modest — a Node host is usually a dev
 * server or a single-node deployment, where a job retrying for ten minutes is
 * noise rather than resilience.
 */
const DEFAULT_RETRY = {
    backoffMultiplier: 2,
    initialDelayMs: 1000,
    maxAttempts: 5,
    maxDelayMs: 60_000,
} as const;

/**
 * Largest delay `setTimeout` accepts as a 32-bit signed integer. Any delay
 * above this (~24.8 days) is clamped to 1 ms with a `TimeoutOverflowWarning`,
 * which would fire a cron tick far ahead of its target timestamp. Job timers
 * never get near it: they are armed only inside {@link ARM_WINDOW_MS}.
 */
const MAX_TIMEOUT_MS = 2_147_483_647;

/** How long one host owns a cron tick claim before another host may take it over. */
const CRON_TICK_LEASE_MS = 30_000;

/**
 * A job gets a timer only once it falls due within this window; the window pass,
 * every half window, arms the rest as they come close. Holding a timer per pending
 * row cost ~0.5 KB each and a long blocking start for a large backlog. The pass is
 * also how this process sees a row another process sharing the file inserted or
 * rescheduled, so such a row can fire up to half a window late.
 */
const ARM_WINDOW_MS = 60_000;

/**
 * Most job deliveries holding a slot at once; a fired timer past this waits in a
 * FIFO queue. Without it a backlog of overdue jobs all fire in one tick and start
 * one dispatch each. A queued job is not claimed yet, so one this host never
 * reaches stays pending for a restart or another process. A delivery gives up its
 * slot after {@link SLOT_HOLD_MS} even if it is still running, so handlers that
 * never settle cannot stop every other job on this host.
 */
const MAX_CONCURRENT_DELIVERIES = 32;

/**
 * How long one delivery holds its slot. Past it the delivery keeps running and keeps
 * its claim (renewed as before), but stops counting against
 * {@link MAX_CONCURRENT_DELIVERIES}, and the next queued job starts.
 */
const SLOT_HOLD_MS = 300_000;

/**
 * Most rows one window pass arms, so an overdue backlog costs this many timers and
 * queued ids at a time rather than one per row. A pass that came back full runs again
 * once the batch it armed is used up, so a backlog moves at delivery speed, not a
 * batch per interval.
 */
const ARM_BATCH = 1000;

/**
 * How long a claimed job stays invisible to other processes sharing the
 * database file. A claimer that dies mid-dispatch leaves its row claimed; once
 * the lease lapses the next construction (or a waiting process's re-arm)
 * delivers it again, which is the at-least-once contract.
 */
const CLAIM_LEASE_MS = 60_000;
// Renewed well inside the lease, so a handler that runs past it keeps the row.
const CLAIM_RENEW_MS = CLAIM_LEASE_MS / 3;
// A claim that throws (SQLITE_BUSY while another process holds the write lock) is retried after this.
const CLAIM_RETRY_MS = 1000;

// Migrating a database written by an older build: a locked file is retried with back-off, bounded.
const MIGRATION_RETRY_LIMIT = 5;
const MIGRATION_RETRY_BASE_MS = 20;

/**
 * How long a timer-driven statement waits before looking again when another
 * task holds a transaction open on the shared connection. The shard host's
 * single-writer lock does not cover these timers, so a claim, renewal or
 * settlement run then would join that `BEGIN` and be undone by its rollback
 * while this host's claim stamp had already moved on.
 */
const FOREIGN_TRANSACTION_RETRY_MS = 10;

/**
 * How long a `succeeded` or `canceled` row keeps answering `get()` before it is
 * deleted — the same seven days `SchedulerDO` keeps its terminal records, so
 * the answer to "did my job run?" does not depend on the host.
 */
const TERMINAL_RETENTION_MS = 604_800_000;

/** Row shape of `_lunora_scheduler_jobs`. */
interface JobRow {
    args: Buffer;
    attempts: number;
    claimed_at: number | null;
    completed_at: number | null;
    function_path: string;
    id: string;
    retry: Buffer | null;
    scheduled_for: number;
    state: "canceled" | "dead" | "pending" | "succeeded";
}

/** Row shape of `_lunora_scheduler_crons`. */
interface CronRow {
    args: Buffer;
    expression: string;
    function_path: string;
    key: string;
}

/** One declared cron job, as {@link NodeSchedulerHost.declareCrons} takes it. */
interface NodeDeclaredCron {
    args: Record<string, unknown>;
    expression: string;
    functionPath: string;
    /** The job's `cronJobs()` name, unique across the app. Keys its row. */
    name: string;
}

/**
 * Refuse an expression that is not a 5- or 6-field cron with a next occurrence,
 * through `@lunora/scheduler`'s shared validator, so this host accepts exactly
 * what codegen and `cronJobs()` accept. A bare parse is not enough: the parser
 * fills `""` with every-minute and pads a short expression, and
 * `0 0 31 4,6,9,11 *` parses but never occurs, which `armCron` would swallow.
 */
const assertNextRun = (expression: string, label: string): void => {
    if (!isValidCronExpression(expression)) {
        throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: ${label} has cron expression "${expression}", which is invalid or never occurs`);
    }
};

/** Key prefix of a declared cron's row, keeping them apart from rows `cron()` registered. */
const DECLARED_CRON_PREFIX = "declared:";

/** A cron row as a log line names it: the declared job's name, or the expression `cron()` registered. */
const describeCron = (row: CronRow): string =>
    row.key.startsWith(DECLARED_CRON_PREFIX)
        ? `job "${row.key.slice(DECLARED_CRON_PREFIX.length)}" (${row.function_path})`
        : `"${row.expression}" (${row.function_path})`;

/** Options for {@link createNodeSchedulerHost}. */
interface NodeSchedulerHostOptions {
    /**
     * Called when a job or cron tick comes due — this host's stand-in for the
     * Worker fetch `SchedulerDO` makes when its alarm drains the queue.
     *
     * A handler that **throws** marks the delivery failed, which is what drives
     * the retry/dead-letter machinery: the job's `attempts` increments and it is
     * either re-armed with backoff or parked. A handler that resolves marks the
     * job `succeeded`.
     *
     * Omitting it makes every delivery trivially succeed, which means a caller
     * who forgets to pass one gets a scheduler that quietly drops work — the
     * precise failure plan 267 caught. Supply one in anything real; the
     * conformance host supplies one purely so the TCK can tell a delivery apart
     * from an expired timer.
     *
     * `job.scheduledFor` is the due time (a cron tick's planned fire time).
     * Forwarding it as the dispatch body's `scheduledFor` is what lets the shard
     * record the `scheduler.lag_ms` metric, as the Worker dispatch path does.
     */
    onDispatch?: (functionPath: string, args: Record<string, unknown>, job: { attempts: number; id: string; scheduledFor: number }) => Promise<void> | void;
}

/**
 * The scheduler half of a Node platform instance, plus the test-only hook the
 * TCK's dead-letter legs need.
 */
interface NodeSchedulerHost {
    /**
     * Make `crons` the app's declared cron set: upsert each one, arm it, and
     * delete and disarm any declared row not in the list (a job the app removed
     * or renamed). Every expression is parsed before anything is written, so an
     * invalid one throws and leaves the previous set in place. Throws after
     * `dispose()`.
     */
    declareCrons: (crons: ReadonlyArray<NodeDeclaredCron>) => void;

    /**
     * Clear every armed `setTimeout` (one-shot jobs and cron ticks alike) and
     * put the host into a terminal, closed state: afterwards `schedule()` and
     * `cron()` throw rather than arm a fresh timer nothing would ever clear.
     *
     * Rows are left in place on purpose: `dispose()` is shutdown, not deletion,
     * and the next construction over the same database re-arms exactly what was
     * still pending. An armed timer is also a handle that keeps the event loop —
     * and transitively the process — alive until it fires, which is what
     * produces the "worker process failed to exit gracefully" delay if it is
     * left uncleared.
     */
    dispose: () => void;

    /**
     * Deliveries running now, one-shot jobs and cron ticks alike, each from its timer firing until the scheduler has
     * recorded the outcome, labelled by job. A drain waits for these before the database the scheduler writes to is closed.
     */
    pendingDispatches: () => { labels: string[]; waits: Promise<unknown>[] };
    scheduler: SchedulerHost;

    /**
     * Drive a pending job straight to its dead-letter state without waiting out
     * a real retry budget. Exactly the hook `ConformanceHost.simulateDeadLetter`
     * describes: the observable invariants of dead-lettering are contract-level,
     * while how many failures it takes to get there is host policy.
     */
    simulateDeadLetter: (id: string) => Promise<boolean>;

    /**
     * Stop firing: clear every armed timer and arm none from then on, while rows are still written and kept. A shutdown calls
     * it before draining, so no job or cron tick starts after the drain checked for running work; each then re-arms from its
     * row after a restart. A delivery already running finishes. One-way; `dispose()` still ends the host.
     */
    suspend: () => void;
}

/**
 * Delay before attempt number `attempts` (1-based), capped at `maxDelayMs`.
 * Exponential on the multiplier, the shape `ScheduleOptions.retry` describes.
 */
const backoffFor = (attempts: number, retry: ScheduleOptions["retry"]): number => {
    const initial = retry?.initialDelayMs ?? DEFAULT_RETRY.initialDelayMs;
    const multiplier = retry?.backoffMultiplier ?? DEFAULT_RETRY.backoffMultiplier;
    const max = retry?.maxDelayMs ?? DEFAULT_RETRY.maxDelayMs;

    return Math.min(max, initial * multiplier ** Math.max(0, attempts - 1));
};

/** Build a durable, SQLite-backed scheduler over `database`. */
const createNodeSchedulerHost = (database: Database.Database, options: NodeSchedulerHostOptions = {}): NodeSchedulerHost => {
    /** In-flight deliveries, each with its job label; see {@link NodeSchedulerHost.pendingDispatches}. */
    const dispatching = new Map<Promise<unknown>, { label: string }>();

    const trackDispatch = (dispatch: { label: string }, run: Promise<unknown>): void => {
        const settled = run.then(
            () => undefined,
            () => undefined,
        );

        dispatching.set(settled, dispatch);
        settled.finally(() => dispatching.delete(settled)).catch(() => undefined);
    };

    database.exec(
        `CREATE TABLE IF NOT EXISTS _lunora_scheduler_jobs (
            id TEXT PRIMARY KEY,
            function_path TEXT NOT NULL,
            args BLOB NOT NULL,
            scheduled_for INTEGER NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            retry BLOB,
            state TEXT NOT NULL DEFAULT 'pending'
        )`,
    );

    // Databases created by an older build lack the later columns.
    const hasColumn = (table: string, name: string): boolean =>
        database
            .prepare<[], { name: string }>(`PRAGMA table_info(${table})`)
            .all()
            .some((column) => column.name === name);

    // Construction is synchronous, so the back-off blocks the thread for the wait: bounded, and short.
    const sleepSync = (ms: number): void => {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    };

    const addColumn = (table: string, name: string): void => {
        for (let attempt = 0; ; attempt += 1) {
            try {
                database.exec(`ALTER TABLE ${table} ADD COLUMN ${name} INTEGER`);

                return;
            } catch (error) {
                // Another process sharing the file added it between our check and
                // our ALTER: nothing left to do.
                if (hasColumn(table, name)) {
                    return;
                }

                // A lock held by a process still migrating is transient; anything else is a real failure.
                const busy = error instanceof Error && "code" in error && error.code === "SQLITE_BUSY";

                if (!busy || attempt >= MIGRATION_RETRY_LIMIT) {
                    throw error;
                }

                sleepSync(MIGRATION_RETRY_BASE_MS * 2 ** attempt);
            }
        }
    };

    for (const column of ["claimed_at", "completed_at"]) {
        if (!hasColumn("_lunora_scheduler_jobs", column)) {
            addColumn("_lunora_scheduler_jobs", column);
        }
    }

    // Finished rows stay for the retention window, so the per-completion sweep and the pending scans need this.
    database.exec("CREATE INDEX IF NOT EXISTS _lunora_scheduler_jobs_state_completed ON _lunora_scheduler_jobs (state, completed_at)");
    // The window pass reads pending rows by due time on every tick.
    database.exec("CREATE INDEX IF NOT EXISTS _lunora_scheduler_jobs_state_scheduled ON _lunora_scheduler_jobs (state, scheduled_for)");

    database.exec(
        `CREATE TABLE IF NOT EXISTS _lunora_scheduler_crons (
            key TEXT PRIMARY KEY,
            expression TEXT NOT NULL,
            function_path TEXT NOT NULL,
            args BLOB NOT NULL
        )`,
    );
    // Durable per-tick claim: two processes on one database file both arm timers,
    // but only the process that inserts this row may dispatch the tick.
    database.exec(
        `CREATE TABLE IF NOT EXISTS _lunora_scheduler_cron_ticks (
            cron_key TEXT PRIMARY KEY,
            due_at INTEGER NOT NULL,
            claimed_at INTEGER NOT NULL,
            completed_at INTEGER
        )`,
    );
    if (!hasColumn("_lunora_scheduler_cron_ticks", "completed_at")) {
        addColumn("_lunora_scheduler_cron_ticks", "completed_at");
    }

    const insertJob = database.prepare<[string, string, Buffer, number, Buffer | null]>(
        "INSERT INTO _lunora_scheduler_jobs (id, function_path, args, scheduled_for, retry) VALUES (?, ?, ?, ?, ?)",
    );
    const selectJob = database.prepare<[string], JobRow>("SELECT * FROM _lunora_scheduler_jobs WHERE id = ?");
    const selectByState = database.prepare<[string], JobRow>("SELECT * FROM _lunora_scheduler_jobs WHERE state = ? ORDER BY scheduled_for");
    // A claimed row is eligible only once its claim was taken at or before the bound, so live
    // claims (another process's, or this host's own deliveries) never take a place in the batch.
    const selectPendingDueBy = database.prepare<[number, number, number], Pick<JobRow, "claimed_at" | "id" | "scheduled_for">>(
        "SELECT id, scheduled_for, claimed_at FROM _lunora_scheduler_jobs WHERE state = 'pending' AND scheduled_for <= ? AND (claimed_at IS NULL OR claimed_at <= ?) ORDER BY scheduled_for LIMIT ?",
    );
    const selectAnyPending = database.prepare<[], { found: number }>("SELECT 1 AS found FROM _lunora_scheduler_jobs WHERE state = 'pending' LIMIT 1");
    // `claimed_at` survives a cancel that lands mid-dispatch: if that attempt then
    // succeeds, the job ran, and `succeedClaimedJob` (keyed on the claim) records so.
    const cancelPendingJob = database.prepare<[number, string]>(
        "UPDATE _lunora_scheduler_jobs SET state = 'canceled', completed_at = ? WHERE id = ? AND state = 'pending'",
    );
    const parkJob = database.prepare<[number, number, string]>(
        "UPDATE _lunora_scheduler_jobs SET state = 'dead', attempts = ?, completed_at = ?, claimed_at = NULL WHERE id = ?",
    );
    const sweepTerminal = database.prepare<[number]>("DELETE FROM _lunora_scheduler_jobs WHERE state IN ('succeeded', 'canceled') AND completed_at <= ?");
    // Settlement and renewal are conditional on still holding the claim: a handler
    // that outlived its lease must not delete or re-arm a row another host took.
    const succeedClaimedJob = database.prepare<[number, number, string, number]>(
        "UPDATE _lunora_scheduler_jobs SET state = 'succeeded', attempts = ?, completed_at = ?, claimed_at = NULL WHERE id = ? AND claimed_at = ?",
    );
    const renewClaimedJob = database.prepare<[number, string, number]>(
        "UPDATE _lunora_scheduler_jobs SET claimed_at = ? WHERE id = ? AND claimed_at = ? AND state = 'pending'",
    );
    const updateClaimedAttempt = database.prepare<[number, number, string, number]>(
        "UPDATE _lunora_scheduler_jobs SET attempts = ?, scheduled_for = ?, claimed_at = NULL WHERE id = ? AND claimed_at = ? AND state = 'pending'",
    );
    const parkClaimedJob = database.prepare<[number, number, string, number]>(
        "UPDATE _lunora_scheduler_jobs SET state = 'dead', attempts = ?, completed_at = ?, claimed_at = NULL WHERE id = ? AND claimed_at = ? AND state = 'pending'",
    );
    // One statement, so two processes on one file cannot both take the row: the
    // loser's WHERE no longer matches and it gets zero rows back. `scheduled_for`
    // is checked too: another process's retry may have pushed the row past the
    // time this host's timer was armed for.
    const claimJob = database.prepare<[number, string, number, number], JobRow>(
        "UPDATE _lunora_scheduler_jobs SET claimed_at = ? WHERE id = ? AND state = 'pending' AND scheduled_for <= ? AND (claimed_at IS NULL OR claimed_at < ?) RETURNING *",
    );
    const requeueJob = database.prepare<[number, string]>(
        "UPDATE _lunora_scheduler_jobs SET state = 'pending', attempts = 0, completed_at = NULL, scheduled_for = ? WHERE id = ? AND state = 'dead'",
    );
    const upsertCron = database.prepare<[string, string, string, Buffer]>(
        `INSERT INTO _lunora_scheduler_crons (key, expression, function_path, args) VALUES (?, ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET expression = excluded.expression, function_path = excluded.function_path, args = excluded.args`,
    );
    // One row per cron tracks the newest tick it has claimed; a stale claim
    // (a crashed host) may be taken over after the lease window.
    const claimCronTick = database.prepare<[string, number, number, number]>(
        `INSERT INTO _lunora_scheduler_cron_ticks (cron_key, due_at, claimed_at, completed_at) VALUES (?, ?, ?, NULL)
         ON CONFLICT (cron_key) DO UPDATE SET due_at = excluded.due_at, claimed_at = excluded.claimed_at, completed_at = NULL
         WHERE _lunora_scheduler_cron_ticks.due_at < excluded.due_at
            OR (_lunora_scheduler_cron_ticks.due_at = excluded.due_at
                AND _lunora_scheduler_cron_ticks.completed_at IS NULL
                AND _lunora_scheduler_cron_ticks.claimed_at <= ?)`,
    );
    const completeCronTick = database.prepare<[number, string, number, number]>(
        "UPDATE _lunora_scheduler_cron_ticks SET completed_at = ? WHERE cron_key = ? AND due_at = ? AND claimed_at = ? AND completed_at IS NULL",
    );
    const selectCrons = database.prepare<[], CronRow>("SELECT * FROM _lunora_scheduler_crons");
    const selectCron = database.prepare<[string], CronRow>("SELECT * FROM _lunora_scheduler_crons WHERE key = ?");
    const deleteCron = database.prepare<[string]>("DELETE FROM _lunora_scheduler_crons WHERE key = ?");
    const deleteCronTick = database.prepare<[string]>("DELETE FROM _lunora_scheduler_cron_ticks WHERE cron_key = ?");

    /**
     * Read the connection's open/closed state *now*.
     *
     * Called through a function rather than as `database.open` directly because
     * TypeScript narrows the property after an early `if (!database.open)
     * return`, and then treats every later check in the same function as
     * redundant — which is exactly wrong here, since an `await` sits in
     * between and the caller may have closed the connection during it. The
     * indirection keeps each check a real runtime read.
     */
    const isOpen = (): boolean => database.open;

    /** Whether any task holds a transaction open on the shared connection, read live for the same reason as {@link isOpen}. */
    const inTransaction = (): boolean => database.inTransaction;

    /**
     * Decode a job's stored retry policy. `null` is SQLite's own NULL arriving
     * through better-sqlite3's nullable-column mapping, not a value this
     * package's API ever produces.
     */

    const decodeRetry = (value: Buffer | null): ScheduleOptions["retry"] => (value === null ? undefined : (deserialize(value) as ScheduleOptions["retry"]));

    /**
     * Terminal-shutdown flag, kept alongside the connection's own open state.
     *
     * `dispose()` is one-way: after it runs, `schedule()`/`cron()` throw rather
     * than arm a fresh timer nothing would ever clear — the handle-leak class
     * the disposer exists to eliminate. Tracked separately from
     * `database.open` because the scheduler can be disposed while the caller
     * keeps the connection open for other work.
     */
    let closed = false;
    /** Set by `suspend()`: rows are still written, but no timer is armed, so nothing fires until a restart re-arms them. */
    let suspended = false;

    /**
     * Resolve once no transaction is open on the shared connection, or the host
     * shut down while waiting. Unref'd, so a wait cut short by `dispose()` never
     * holds the process open.
     */
    const outsideForeignTransaction = async (): Promise<void> => {
        if (closed || !isOpen() || !inTransaction()) {
            return;
        }

        await new Promise<void>((resolve) => {
            setTimeout(resolve, FOREIGN_TRANSACTION_RETRY_MS).unref();
        });

        await outsideForeignTransaction();
    };

    /** Armed one-shot job timers, keyed by job id. */
    const jobTimers = new Map<string, ReturnType<typeof setTimeout>>();
    /** Armed cron tick timers, keyed by cron key. */
    const cronTimers = new Map<string, ReturnType<typeof setTimeout>>();

    /**
     * Cron keys whose tick is awaiting `onDispatch`. Kept apart from `cronTimers`,
     * which drops a key the moment its timer fires: without this, a `declareCrons`
     * or `cron()` during a slow run would arm a fresh timer that starts a second run
     * alongside the first.
     */
    const runningCrons = new Set<string>();

    /**
     * The declared keys this process last armed through `declareCrons`. A tick
     * whose row then vanishes was removed by another process managing the same
     * file, which is worth a log line; a key this process dropped itself is not.
     */
    let declaredKeys = new Set<string>();

    const toStatus = (row: JobRow): ScheduledJobStatus => {
        return {
            attempts: row.attempts,
            functionPath: row.function_path,
            id: row.id,
            scheduledFor: row.scheduled_for,
        };
    };

    /** Jobs whose timer fired, waiting for a delivery slot; a Set keeps insertion order and drops a repeat. */
    const queuedJobs = new Set<string>();
    /** Jobs being delivered now, so the window pass does not arm a timer for a row this host holds. */
    const deliveringJobs = new Set<string>();
    /** The deliveries among those still holding a slot; see {@link SLOT_HOLD_MS}. */
    const slotJobs = new Set<string>();
    const slotTimers = new Map<string, ReturnType<typeof setTimeout>>();
    /** Armed job timers that came from a window pass and have not fired: the batch not yet used up. */
    const batchTimers = new Set<string>();

    const clearJobTimer = (id: string): void => {
        queuedJobs.delete(id);
        batchTimers.delete(id);

        const timer = jobTimers.get(id);

        if (timer !== undefined) {
            clearTimeout(timer);
            jobTimers.delete(id);
        }
    };

    const armJob = (id: string, scheduledFor: number): void => {
        clearJobTimer(id);

        if (suspended) {
            return;
        }

        const delay = Math.max(0, scheduledFor - Date.now());

        // The row stays pending, and the window pass arms it once it comes close.
        if (delay > ARM_WINDOW_MS) {
            return;
        }

        const timer = setTimeout(() => {
            jobTimers.delete(id);
            batchTimers.delete(id);
            queuedJobs.add(id);
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- `armJob` and `deliver` are mutually recursive by nature (a retry re-arms, an arm delivers), so one of the two references has to precede its definition
            startQueuedDeliveries();
        }, delay);

        jobTimers.set(id, timer);
    };

    /**
     * Re-arm a job this host failed to claim. It is gone, not pending, not yet
     * due, or held by another process. Held: wait out its lease so a claimer that
     * died does not strand the row. Not yet due (another process rescheduled a
     * retry): wait for its new time.
     */
    const followUnclaimedJob = (id: string): void => {
        const held = selectJob.get(id);

        if (!closed && held?.state === "pending") {
            armJob(id, held.claimed_at === null ? held.scheduled_for : held.claimed_at + CLAIM_LEASE_MS);
        }
    };

    let windowTimer: ReturnType<typeof setInterval> | undefined;
    let windowRetryTimer: ReturnType<typeof setTimeout> | undefined;

    /**
     * Keep the window interval referenced while any job is pending, and unreferenced otherwise. Job
     * timers exist only inside the window, so without this a script that schedules a far-off job and
     * has nothing else running would exit and leave the job for the next start, where a timer per
     * job used to keep it up until the job fired. Suspended or closed, the host holds nothing open.
     */
    const holdProcessWhilePending = (): void => {
        if (closed || suspended || !isOpen()) {
            windowTimer?.unref();

            return;
        }

        try {
            if (selectAnyPending.get() === undefined) {
                // Read inside another task's transaction, "none pending" may be a cancel that
                // rolls back. Keeping the hold is always safe; the next pass or settle reconciles it.
                if (!inTransaction()) {
                    windowTimer?.unref();
                }
            } else {
                windowTimer?.ref();
            }
        } catch {
            // A failed read leaves the hold as it was; the next pass or job change reads again.
        }
    };

    /** Whether the last window pass hit {@link ARM_BATCH}, so more due rows may be waiting behind it. */
    let lastPassFull = false;
    let passRunning = false;

    /**
     * Arm every pending row due within {@link ARM_WINDOW_MS} that has no timer yet. A row held
     * by another process is due when its lease lapses, the rule {@link followUnclaimedJob} applies.
     * Runs from a timer, so a failed read is skipped rather than thrown: the next pass reads again.
     *
     * The batch is the earliest {@link ARM_BATCH} eligible rows. A claimed row is eligible only
     * when its lease lapses before the next interval pass (half a window from now), which is still
     * soon enough to arm it on time: every claim's lease ends within a window of when it was taken.
     * A live claim, renewed every {@link CLAIM_RENEW_MS} by whoever holds it (this host's own
     * deliveries included), therefore never takes a place, however many there are. What can fill
     * the batch is due rows with no claim, and each of those leaves it: its timer fires, and the
     * delivery claims it, moves its `scheduled_for` later on failure, or takes it out of `pending`.
     *
     * The pass also decides whether the interval holds the process open; see
     * {@link holdProcessWhilePending}.
     */
    const armDueWindow = (): void => {
        if (closed || suspended || !isOpen()) {
            return;
        }

        // A pass inside another task's transaction would read fine, but every claim it leads to
        // waits for that transaction anyway; looking again shortly keeps an overdue job from
        // sitting out a whole interval. Held meanwhile, since holding is safe and the retry's pass
        // decides it; otherwise an idle process with pending rows could exit before the retry.
        if (inTransaction()) {
            windowTimer?.ref();
            windowRetryTimer ??= setTimeout(() => {
                windowRetryTimer = undefined;
                armDueWindow();
            }, FOREIGN_TRANSACTION_RETRY_MS);
            windowRetryTimer.unref();

            return;
        }

        const now = Date.now();
        const horizon = now + ARM_WINDOW_MS;
        let rows: Pick<JobRow, "claimed_at" | "id" | "scheduled_for">[];

        try {
            rows = selectPendingDueBy.all(horizon, now + ARM_WINDOW_MS / 2 - CLAIM_LEASE_MS, ARM_BATCH);
        } catch (error) {
            // Nothing was armed, so hold the process for the next pass, which reconciles the hold.
            windowTimer?.ref();
            // eslint-disable-next-line no-console -- a failed read leaves due jobs unarmed until the next pass, and nothing else would show why
            console.error("[@lunora/platform-node] scheduler window pass could not read pending jobs; the next pass tries again", error);

            return;
        }

        lastPassFull = rows.length === ARM_BATCH;
        passRunning = true;

        try {
            for (const row of rows) {
                const due = row.claimed_at === null ? row.scheduled_for : Math.max(row.scheduled_for, row.claimed_at + CLAIM_LEASE_MS);

                if (due <= horizon && !jobTimers.has(row.id) && !queuedJobs.has(row.id) && !deliveringJobs.has(row.id)) {
                    armJob(row.id, due);
                }

                if (jobTimers.has(row.id)) {
                    batchTimers.add(row.id);
                }
            }
        } finally {
            passRunning = false;
        }

        holdProcessWhilePending();
    };

    /**
     * Refill once the armed batch is used up: every timer it armed has fired or was cleared, and
     * nothing is queued. Waiting cannot stall a backlog, since each of those timers is due within the
     * window (an overdue row's at once), and its delivery settling, or the cancel or park that
     * cleared it, comes back here. Rows behind a full batch are scheduled no earlier than any row in
     * it, and the interval pass still runs regardless. Not from inside a pass, which is still arming.
     */
    const refillIfBatchUsedUp = (): void => {
        if (!passRunning && lastPassFull && queuedJobs.size === 0 && batchTimers.size === 0) {
            armDueWindow();
        }
    };

    /**
     * Claim a job whose timer just fired, or re-arm it and answer `undefined`
     * when this host cannot take it right now.
     */
    const claimDue = (id: string, now: number): JobRow | undefined => {
        if (inTransaction()) {
            if (!closed) {
                armJob(id, now + FOREIGN_TRANSACTION_RETRY_MS);
            }

            return undefined;
        }

        try {
            const row = claimJob.get(now, id, now, now - CLAIM_LEASE_MS);

            if (row === undefined) {
                followUnclaimedJob(id);
            }

            return row;
        } catch {
            // The timer is already spent and the row is still pending, so without a re-arm nothing
            // would run it again until the next construction.
            if (!closed && isOpen()) {
                armJob(id, Date.now() + CLAIM_RETRY_MS);
            }

            return undefined;
        }
    };

    /**
     * Keep this host's claim on `id` alive while its handler runs, renewing well
     * inside the lease. Every settlement is conditional on the stamp this
     * returns. A renewal that comes due while another task holds a transaction
     * open waits for it to end: run inside it, a rollback would revert the
     * renewal after the stamp had moved, and no settlement would match the row.
     */
    const holdClaim = (id: string, claimedAt: number): { release: () => void; stamp: () => number } => {
        let claimStamp = claimedAt;
        let renewTimer: ReturnType<typeof setTimeout> | undefined;

        const renewAfter = (ms: number): void => {
            renewTimer = setTimeout(() => {
                if (!isOpen()) {
                    return;
                }

                if (inTransaction()) {
                    renewAfter(FOREIGN_TRANSACTION_RETRY_MS);

                    return;
                }

                const renewedAt = Date.now();

                try {
                    if (renewClaimedJob.run(renewedAt, id, claimStamp).changes === 1) {
                        claimStamp = renewedAt;
                    }
                } catch {
                    // A thrown renewal is a missed tick, not a lost claim: the next tick retries before the lease expires.
                }

                renewAfter(CLAIM_RENEW_MS);
            }, ms);
            renewTimer.unref();
        };

        renewAfter(CLAIM_RENEW_MS);

        return {
            release: () => {
                clearTimeout(renewTimer);
            },
            stamp: () => claimStamp,
        };
    };

    /**
     * Deliver one job, then settle its row: marked `succeeded` on success, re-armed with
     * backoff while attempts remain, parked in `dead` once they are exhausted.
     *
     * Every database touch is guarded on `database.open`, because a timer can
     * outlive a `close()` the caller made in between (shutdown, test cleanup)
     * and a statement against a closed better-sqlite3 connection throws
     * synchronously inside the timer callback, where no caller's try/catch can
     * reach it. None of them runs while another task holds a transaction open
     * either; see {@link FOREIGN_TRANSACTION_RETRY_MS}.
     */
    const deliver = async (id: string, onLabel?: (label: string) => void): Promise<void> => {
        if (!isOpen()) {
            return;
        }

        const now = Date.now();
        const row = claimDue(id, now);

        if (row === undefined) {
            return;
        }

        onLabel?.(`scheduled job ${row.function_path} (${id})`);

        const attempts = row.attempts + 1;
        const retry = decodeRetry(row.retry);
        const claim = holdClaim(id, now);

        try {
            await options.onDispatch?.(row.function_path, deserialize(row.args) as Record<string, unknown>, { attempts, id, scheduledFor: row.scheduled_for });
            await outsideForeignTransaction();

            if (isOpen() && !inTransaction()) {
                const completedAt = Date.now();

                succeedClaimedJob.run(attempts, completedAt, id, claim.stamp());
                sweepTerminal.run(completedAt - TERMINAL_RETENTION_MS);
            }
        } catch (error: unknown) {
            await outsideForeignTransaction();

            // Logged with the error object (its stack and cause): the retry below is silent, and a job that keeps failing
            // would otherwise be parked with nothing on record saying why. All this loop decides is whether any budget is
            // left.
            // eslint-disable-next-line no-console -- the retry is silent, so the log is the only trace of why the job failed
            console.error("[@lunora/platform-node] scheduled job %s (%s) failed on attempt %d", row.function_path, id, attempts, error);

            // `closed` is checked too: `dispose()` cleared `jobTimers` and
            // may have run while this dispatch was in flight, and a re-arm after
            // that would mint a fresh timer nothing would ever clear.
            if (closed || !isOpen()) {
                return;
            }

            const maxAttempts = retry?.maxAttempts ?? DEFAULT_RETRY.maxAttempts;

            if (attempts >= maxAttempts) {
                parkClaimedJob.run(attempts, Date.now(), id, claim.stamp());

                return;
            }

            const nextAt = Date.now() + backoffFor(attempts, retry);

            if (updateClaimedAttempt.run(attempts, nextAt, id, claim.stamp()).changes === 1) {
                armJob(id, nextAt);
            }
        } finally {
            claim.release();
        }
    };

    /**
     * Start queued deliveries while a slot is free; each that settles starts the next. Only a
     * started delivery is tracked, so a drain waits for running work, not for the queue, which
     * `suspend()` and `dispose()` drop.
     */
    const startQueuedDeliveries = (): void => {
        if (closed || suspended) {
            queuedJobs.clear();

            return;
        }

        for (const id of queuedJobs) {
            if (slotJobs.size >= MAX_CONCURRENT_DELIVERIES) {
                return;
            }

            queuedJobs.delete(id);

            // A delivery that outlived its slot still owns the row; it re-arms itself if it fails.
            if (deliveringJobs.has(id)) {
                continue;
            }

            deliveringJobs.add(id);
            slotJobs.add(id);

            const dispatch = { label: `scheduled job ${id}` };
            const slotTimer = setTimeout(() => {
                slotTimers.delete(id);
                slotJobs.delete(id);
                // eslint-disable-next-line no-console -- a handler this slow is likely hung, and nothing else would show it
                console.warn(
                    `[@lunora/platform-node] ${dispatch.label} has run for ${String(SLOT_HOLD_MS)} ms; it keeps running and its claim, but no longer holds a delivery slot`,
                );
                startQueuedDeliveries();
            }, SLOT_HOLD_MS);

            slotTimer.unref();
            slotTimers.set(id, slotTimer);

            trackDispatch(
                dispatch,
                deliver(id, (label) => {
                    dispatch.label = label;
                })
                    .catch(() => {
                        // `deliver` settles its own failures into the retry /
                        // dead-letter machinery; this only keeps the promise from
                        // floating.
                    })
                    .finally(() => {
                        clearTimeout(slotTimers.get(id));
                        slotTimers.delete(id);
                        slotJobs.delete(id);
                        deliveringJobs.delete(id);
                        holdProcessWhilePending();
                        startQueuedDeliveries();

                        refillIfBatchUsedUp();
                    }),
            );
        }
    };

    /**
     * Arm the next tick for a cron row, and keep arming after each one.
     *
     * Unlike a one-shot job a cron has no row to delete on success and no retry
     * budget to exhaust — a tick that throws is dropped and the next tick is
     * armed regardless, which is how a recurring schedule has to behave: a
     * failed 09:00 run must not cancel 10:00.
     *
     * The next tick is armed after the dispatch settles, from the time it
     * settles, so a run that outlasts the interval skips the ticks it covers
     * rather than overlapping itself. That is the outcome Cloudflare's per-job
     * lease gives (a tick landing during a run is skipped); here the skip is
     * not recorded anywhere.
     *
     * Chunked past {@link MAX_TIMEOUT_MS}: a monthly cron's next tick is up to ~2.68e9 ms out, which
     * `setTimeout` clamps to 1 ms. The tick would fire, dispatch, and re-arm
     * onto the same far-future target — an unbounded ~1 ms dispatch loop for a
     * schedule that should fire once a month.
     */
    // Assigned below: `settleCronTick`, `recoverCron` and `armCron` call each other.
    let settleCronTick: (row: CronRow, scheduledFor: number, failure: { error: unknown } | undefined, claimedAt?: number) => void;
    let recoverCron: (row: CronRow, what: string, error: unknown) => number | undefined;

    /** Arm `row`'s next tick and return when it is due, or `undefined` when nothing was armed. */
    const armCron = (row: CronRow): number | undefined => {
        // A running tick re-reads its row and re-arms when it settles, so it picks up
        // this definition (or its removal) then; arming now would overlap the run.
        if (runningCrons.has(row.key)) {
            return undefined;
        }

        const existing = cronTimers.get(row.key);

        if (existing !== undefined) {
            clearTimeout(existing);
            cronTimers.delete(row.key);
        }

        if (suspended) {
            return undefined;
        }

        let nextAt: number;

        try {
            nextAt = parse(row.expression, CRON_PARSE_OPTIONS).next().getTime();
        } catch {
            // An unparseable expression is a permanent condition, not a transient
            // one — re-arming would spin. `cron()` validates before it ever
            // writes a row, so reaching here means the row predates this process
            // (a database written by an older build).
            return undefined;
        }

        const delay = Math.max(0, nextAt - Date.now());

        if (delay > MAX_TIMEOUT_MS) {
            cronTimers.set(
                row.key,
                setTimeout(() => {
                    armCron(row);
                }, MAX_TIMEOUT_MS),
            );

            return nextAt;
        }

        const timer = setTimeout(() => {
            cronTimers.delete(row.key);

            if (closed || !isOpen()) {
                return;
            }

            // Re-read before dispatching: another process passing `crons` may have
            // removed or changed this job since it was armed. Inside a handler:
            // a throw from a timer callback would take the process down.
            let current: CronRow | undefined;

            try {
                current = selectCron.get(row.key);
            } catch (error) {
                recoverCron(row, `could not read its row before the tick due ${new Date(nextAt).toISOString()}, so that tick was skipped`, error);

                return;
            }

            if (current === undefined) {
                settleCronTick(row, nextAt, undefined);

                return;
            }

            // This timer was armed for the old schedule; firing the new job on it
            // would run it early (an every-minute timer firing a daily job).
            if (current.expression !== row.expression) {
                armCron(current);

                return;
            }

            const dispatched = current;
            let claimedTick: { changes: number };
            const claimedAt = Date.now();

            try {
                claimedTick = claimCronTick.run(row.key, nextAt, claimedAt, claimedAt - CRON_TICK_LEASE_MS);
            } catch (error) {
                recoverCron(row, `could not claim its tick due ${new Date(nextAt).toISOString()}, so that tick was skipped`, error);

                return;
            }

            if (claimedTick.changes === 0) {
                // Another host on this database already owns this tick; keep our
                // own timer aligned without dispatching it a second time.
                settleCronTick(dispatched, nextAt, undefined);

                return;
            }

            runningCrons.add(row.key);

            trackDispatch(
                { label: `cron ${describeCron(dispatched)}` },
                (async (): Promise<void> => {
                    let failure: { error: unknown } | undefined;

                    try {
                        await options.onDispatch?.(dispatched.function_path, deserialize(dispatched.args) as Record<string, unknown>, {
                            attempts: 0,
                            // Per tick: a shard dedups replays on this id, so a constant one would run only the first tick of each day.
                            id: `${row.key}:${String(nextAt)}`,
                            scheduledFor: nextAt,
                        });
                    } catch (error) {
                        // See the docstring: a dropped tick must not stop the schedule, but it is logged.
                        failure = { error };
                    } finally {
                        runningCrons.delete(row.key);
                    }

                    settleCronTick(dispatched, nextAt, failure, claimedAt);
                })().catch((error: unknown) => {
                    // `settleCronTick` handles its own database failures, so this is a
                    // last resort; it still must not leave the job quiet.
                    recoverCron(dispatched, "failed to settle its tick", error);
                }),
            );
        }, delay);

        cronTimers.set(row.key, timer);

        return nextAt;
    };

    recoverCron = (row, what, error) => {
        // A closed connection is shutdown, not a fault: re-arming would only fail again.
        const nextRun = closed || !isOpen() ? undefined : armCron(row);
        const next = nextRun === undefined ? "none scheduled, the scheduler is closed" : new Date(nextRun).toISOString();

        // eslint-disable-next-line no-console -- the package logs host-side failures to the console; without this the job would go quiet
        console.error(`[@lunora/platform-node] cron ${describeCron(row)} ${what}; re-armed from its last known definition, next run: ${next}`, error);

        return nextRun;
    };

    settleCronTick = (row, scheduledFor, failure, claimedAt) => {
        if (claimedAt !== undefined && !closed && isOpen()) {
            try {
                completeCronTick.run(Date.now(), row.key, scheduledFor, claimedAt);
            } catch (error) {
                recoverCron(row, `could not record completion of its tick due ${new Date(scheduledFor).toISOString()}`, error);

                return;
            }
        }

        let nextRun: number | undefined;

        // `closed` checked alongside `isOpen()`: a tick that lands during
        // `dispose()` must not arm the next one, since that timer would be
        // minted after `cronTimers` was cleared.
        if (!closed && isOpen()) {
            // Re-read rather than re-arm `row`: `declareCrons` may have removed
            // or changed this cron while the tick was in flight.
            let current: CronRow | undefined;
            let readFailed = false;

            try {
                current = selectCron.get(row.key);
            } catch (error) {
                readFailed = true;
                nextRun = recoverCron(row, "could not read its row after its tick", error);
            }

            if (current !== undefined) {
                nextRun = armCron(current);
            } else if (!readFailed && declaredKeys.has(row.key)) {
                declaredKeys.delete(row.key);
                // eslint-disable-next-line no-console -- the package logs host-side failures to the console; nothing else would show that this cron stopped
                console.warn(
                    `[@lunora/platform-node] declared cron ${describeCron(row)} was removed from the database by another process passing \`crons\`; it stops firing here`,
                );
            }
        }

        if (failure !== undefined) {
            const next = nextRun === undefined ? "none scheduled" : new Date(nextRun).toISOString();

            // eslint-disable-next-line no-console -- the tick is dropped by design, so this line is its only trace
            console.error(
                `[@lunora/platform-node] cron ${describeCron(row)} tick due ${new Date(scheduledFor).toISOString()} failed; next run: ${next}`,
                failure.error,
            );
        }
    };

    const scheduler: SchedulerHost = {
        // eslint-disable-next-line @typescript-eslint/require-await -- the contract's cancel is async so a real host can await I/O; better-sqlite3 is synchronous
        cancel: async (id) => {
            if (closed) {
                // Answers `false` for the same reason cancelling an unknown id
                // does — there is nothing on its way that this call stopped.
                // Not a throw, so teardown-order races stay benign (see
                // `NodePlatform.close()`, which disposes the scheduler first).
                return false;
            }

            clearJobTimer(id);

            // Scoped to `state = 'pending'` so cancelling a *parked* job reports
            // `false`. A dead-lettered job is no longer on its way — answering
            // `true` would tell a caller it stopped a delivery that had already
            // permanently failed.
            const now = Date.now();
            const cancelled = cancelPendingJob.run(now, id).changes > 0;

            // After the update, so a refill does not read this row as still pending and re-arm it.
            refillIfBatchUsedUp();

            // A host that only cancels never completes a job or restarts, the other
            // two places finished rows are reclaimed.
            sweepTerminal.run(now - TERMINAL_RETENTION_MS);
            holdProcessWhilePending();

            return cancelled;
        },

        // eslint-disable-next-line @typescript-eslint/require-await -- see `cancel`
        cron: async (expression, functionPath, args) => {
            if (closed) {
                throw new Error("platform closed: cannot register a cron");
            }

            // Checked before writing: an invalid or never-occurring expression must
            // fail the caller's await rather than land a row that can never be armed.
            assertNextRun(expression, `cron for ${functionPath}`);

            const row: CronRow = {
                args: serialize(args ?? {}),
                expression,
                function_path: functionPath,
                key: `${expression} ${functionPath}`,
            };

            upsertCron.run(row.key, row.expression, row.function_path, row.args);
            armCron(row);
        },

        deadLetter: {
            // eslint-disable-next-line @typescript-eslint/require-await -- see `cancel`
            list: async () => (closed || !isOpen() ? [] : selectByState.all("dead").map((row) => toStatus(row))),
            // eslint-disable-next-line @typescript-eslint/require-await -- see `cancel`
            requeue: async (id) => {
                if (closed || !isOpen()) {
                    // Same answer the `list` guard above gives for a closed or
                    // closed-over connection: nothing was moved, and teardown
                    // code must not receive a `TypeError` from better-sqlite3.
                    return false;
                }

                // "Due immediately" rather than the original `scheduled_for`,
                // which is by definition in the past by the time an operator
                // requeues it: recovering a parked job means trying it now, and
                // re-arming an elapsed timestamp is the same thing said less
                // clearly.
                const dueAt = Date.now();

                if (requeueJob.run(dueAt, id).changes === 0) {
                    return false;
                }

                armJob(id, dueAt);
                holdProcessWhilePending();

                return true;
            },
        },

        // eslint-disable-next-line @typescript-eslint/require-await -- see `cancel`
        get: async (id) => {
            const row = closed || !isOpen() ? undefined : selectJob.get(id);

            if (row === undefined || (row.completed_at !== null && row.state !== "dead" && row.completed_at <= Date.now() - TERMINAL_RETENTION_MS)) {
                // eslint-disable-next-line unicorn/no-null -- the contract answers `null` for an unknown or forgotten id
                return null;
            }

            const states = { canceled: "canceled", dead: "failed", pending: "pending", succeeded: "succeeded" } as const;
            // A live claim is a delivery in flight; one past its lease belongs to a claimer that died and is waiting to be retaken.
            const running = row.state === "pending" && row.claimed_at !== null && row.claimed_at >= Date.now() - CLAIM_LEASE_MS;
            const record: ScheduledJobRecord = { ...toStatus(row), state: running ? "running" : states[row.state] };

            if (row.completed_at !== null) {
                record.completedAt = row.completed_at;
            }

            return record;
        },

        // Empty after `dispose()` rather than a query against a possibly-closed
        // connection: a disposed host has nothing on its way, and teardown code
        // that lists during shutdown must not get a `TypeError` from better-sqlite3.
        // eslint-disable-next-line @typescript-eslint/require-await -- see `cancel`
        list: async () => (closed || !isOpen() ? [] : selectByState.all("pending").map((row) => toStatus(row))),

        // eslint-disable-next-line @typescript-eslint/require-await -- see `cancel`
        schedule: async (functionPath, args, scheduleOptions) => {
            if (closed) {
                throw new Error("platform closed: cannot schedule a job");
            }

            // Refused before the row is written or a timer armed, and as INVALID_INPUT: a
            // shard outbox treats that code as a deterministic refusal and parks the call,
            // where an uncatalogued throw would be re-offered every half hour for good.
            if (scheduleOptions?.retry?.forever === true) {
                throw new LunoraError("INVALID_INPUT", "retry.forever is not supported by the Node scheduler host; set a finite retry.maxAttempts");
            }

            // A UUID rather than a per-process counter: the counter restarted
            // at 0 on every construction, and rows persist in
            // `_lunora_scheduler_jobs` — so a second host over the same
            // database re-minted `node-job-1` and blew the PRIMARY KEY on the
            // INSERT. A UUID cannot collide with a persisted row.
            const id = `node-job-${randomUUID()}`;
            let scheduledFor: number;

            if (scheduleOptions?.at === undefined) {
                scheduledFor = Date.now() + (scheduleOptions?.delayMs ?? 0);
            } else {
                scheduledFor = typeof scheduleOptions.at === "number" ? scheduleOptions.at : scheduleOptions.at.getTime();
            }

            // eslint-disable-next-line unicorn/no-null -- writing SQL NULL into the nullable `retry` BLOB column; better-sqlite3 has no other spelling for it
            insertJob.run(id, functionPath, serialize(args), scheduledFor, scheduleOptions?.retry === undefined ? null : serialize(scheduleOptions.retry));
            armJob(id, scheduledFor);
            holdProcessWhilePending();

            const job: ScheduledJob = { id, scheduledFor };

            return job;
        },
    };

    sweepTerminal.run(Date.now() - TERMINAL_RETENTION_MS);

    // Re-arm what the last process left behind, and keep looking. This is the loop that
    // makes the durability claim true rather than aspirational — without it the
    // rows above are a log of work nobody will ever do.
    windowTimer = setInterval(armDueWindow, ARM_WINDOW_MS / 2);
    windowTimer.unref();
    armDueWindow();

    // Declared rows are armed only by `declareCrons`: a process that does not
    // manage the declared set (an admin script on the same file) must neither
    // fire nor delete them. Rows registered through `cron()` re-arm as before.
    for (const row of selectCrons.all()) {
        if (!row.key.startsWith(DECLARED_CRON_PREFIX)) {
            armCron(row);
        }
    }

    const clearTimers = (): void => {
        for (const timer of jobTimers.values()) {
            clearTimeout(timer);
        }

        for (const timer of cronTimers.values()) {
            clearTimeout(timer);
        }

        for (const timer of slotTimers.values()) {
            clearTimeout(timer);
        }

        jobTimers.clear();
        cronTimers.clear();
        queuedJobs.clear();
        batchTimers.clear();
        slotTimers.clear();
        // Unref'd before clearing as well, so nothing still holding the handle reads it as live.
        windowTimer?.unref();
        clearInterval(windowTimer);
        windowTimer = undefined;
        clearTimeout(windowRetryTimer);
        windowRetryTimer = undefined;
    };

    return {
        pendingDispatches: () => {
            return { labels: [...dispatching.values()].map((dispatch) => dispatch.label), waits: [...dispatching.keys()] };
        },
        declareCrons: (crons) => {
            if (closed) {
                throw new Error("platform closed: cannot declare crons");
            }

            const names = new Set<string>();

            for (const cron of crons) {
                // A row is keyed by name, so a second job of the same name would silently replace the first.
                if (names.has(cron.name)) {
                    throw new LunoraError(
                        "VALIDATION_ERROR",
                        `@lunora/platform-node: two declared cron jobs are named "${cron.name}"; cron job names must be unique`,
                    );
                }

                names.add(cron.name);
                assertNextRun(cron.expression, `cron job "${cron.name}"`);
            }

            const rows: CronRow[] = crons.map((cron) => {
                return {
                    args: serialize(cron.args),
                    expression: cron.expression,
                    function_path: cron.functionPath,
                    key: `${DECLARED_CRON_PREFIX}${cron.name}`,
                };
            });
            const keep = new Set(rows.map((row) => row.key));

            // The stale-row read is inside the write transaction, and IMMEDIATE takes the
            // write lock before it: read outside, two processes starting with different
            // maps would each miss the other's rows and both sets would survive. Under
            // the lock the replace is atomic, so the last writer's set is the only one left.
            database
                .transaction(() => {
                    for (const row of selectCrons.all()) {
                        if (row.key.startsWith(DECLARED_CRON_PREFIX) && !keep.has(row.key)) {
                            deleteCron.run(row.key);
                            deleteCronTick.run(row.key);
                        }
                    }

                    for (const row of rows) {
                        upsertCron.run(row.key, row.expression, row.function_path, row.args);
                    }
                })
                .immediate();

            for (const [key, timer] of cronTimers) {
                if (key.startsWith(DECLARED_CRON_PREFIX) && !keep.has(key)) {
                    clearTimeout(timer);
                    cronTimers.delete(key);
                }
            }

            declaredKeys = keep;

            for (const row of rows) {
                armCron(row);
            }
        },
        dispose: () => {
            clearTimers();
            closed = true;
        },
        scheduler,
        // eslint-disable-next-line @typescript-eslint/require-await -- see `cancel`
        simulateDeadLetter: async (id) => {
            const row = selectJob.get(id);

            if (row?.state !== "pending") {
                return false;
            }

            clearJobTimer(id);

            const retry = decodeRetry(row.retry);

            parkJob.run((retry?.maxAttempts ?? DEFAULT_RETRY.maxAttempts) + 1, Date.now(), id);
            refillIfBatchUsedUp();
            holdProcessWhilePending();

            return true;
        },
        suspend: () => {
            suspended = true;
            clearTimers();
        },
    };
};

export type { NodeDeclaredCron, NodeSchedulerHost, NodeSchedulerHostOptions };
export { createNodeSchedulerHost };
