import { DISPATCH_CLAIM_CEILING_MS, DISPATCH_DECLINED_HEADER, DISPATCH_IN_PROGRESS } from "../../../shared/dispatch-claim";
import { jsonResponse } from "../../../shared/json-response";
import { DEDUP_SCOPE_GRAMMAR_MESSAGE, isDedupScope } from "../../../shared/scheduled-mutation-id";
import { SCHEDULER_SIGNATURE_HEADER, SCHEDULER_TIMESTAMP_HEADER, signSchedulerDispatch } from "../../../shared/scheduler-dispatch";
import resolveScheduleId from "./resolve-schedule-id";
import type { CronRunInFlight, CronRunRecord, RetryPolicy, ScheduledJobState, ScheduledJobView, ScheduleRecord } from "./types";
import assertDedupKey from "./validate-dedup-key";

/**
 * Minimal projection of `DurableObjectState` for the SchedulerDO. Declared
 * structurally so unit tests can pass a fake state without booting the
 * workers runtime. The WebSocket methods are optional: they back the live
 * `/ws` subscription (push the job list on every change) and are absent in the
 * storage-only fakes, in which case the DO simply serves no live sockets.
 */
interface SchedulerDOState {
    /** Accept a hibernatable server WebSocket (workers `state.acceptWebSocket`). */
    acceptWebSocket?: (ws: WebSocket) => void;
    /** Every accepted server WebSocket (workers `state.getWebSockets`). */
    getWebSockets?: () => WebSocket[];

    /**
     * Register a constant ping/pong auto-response so the runtime answers a
     * known keepalive frame on a hibernated socket WITHOUT waking this DO (no
     * billable request, no dispatch). Optional: absent in the unit harness and
     * older runtimes, present on the real `DurableObjectState`. Mirrors
     * `@lunora/do`'s `ShardDOState.setWebSocketAutoResponse` — see
     * {@link SchedulerDO.armWebSocketKeepalive}.
     */
    setWebSocketAutoResponse?: (pair: WebSocketRequestResponsePair) => void;
    storage: {
        delete: (key: string | string[]) => Promise<number | boolean>;
        deleteAlarm: () => Promise<void> | void;
        get: <T = unknown>(key: string) => Promise<T | undefined>;
        getAlarm: () => Promise<number | null>;
        list: <T = unknown>(options?: { end?: string; limit?: number; prefix?: string; startAfter?: string }) => Promise<Map<string, T>>;
        put: <T = unknown>(entries: Record<string, T> | string, value?: T) => Promise<void>;
        setAlarm: (scheduledTime: number | Date) => Promise<void> | void;
    };
}

interface SchedulerEnv {
    [key: string]: unknown;

    /* eslint-disable no-secrets/no-secrets -- JSDoc names a stable env-var, not a secret */

    /**
     * Fallback bearer token attached to the dispatch when
     * {@link SchedulerEnv.LUNORA_SCHEDULER_SECRET} is not configured. Sent as
     * `authorization: Bearer <token>`.
     */
    /* eslint-enable no-secrets/no-secrets */
    LUNORA_ADMIN_TOKEN?: string;

    /**
     * Base URL where the Worker is mounted. SchedulerDO uses this at dispatch
     * time to call back into the Worker. Read at fire time (NOT taken from the
     * request body, which carries no dispatch target at all) to prevent SSRF.
     */
    LUNORA_ORIGIN_URL?: string;

    /**
     * Shared secret used to HMAC-sign each dispatch so the runtime receiver can
     * authenticate the call (header `x-lunora-scheduler-signature`). The signature
     * covers the body, the send time (`x-lunora-scheduler-timestamp`) and the
     * forwarded identity headers, via the shared `schedulerDispatchCanonical`. Without
     * it the dispatch is sent unsigned (optionally bearer-authenticated via
     * {@link SchedulerEnv.LUNORA_ADMIN_TOKEN}).
     */
    LUNORA_SCHEDULER_SECRET?: string;
}

/**
 * Client→server text frame the runtime answers with {@link WS_KEEPALIVE_PONG}
 * via the DO Hibernation API's auto-response — see
 * {@link SchedulerDO.armWebSocketKeepalive}. The exchange never wakes this
 * Durable Object, so an idle `/ws` subscription stays alive across
 * hibernation without a billable request. Deliberately the SAME literal pair
 * `@lunora/do`'s `ShardDO` uses (not imported — `@lunora/scheduler` doesn't
 * depend on `@lunora/do`, and both sides just need to agree on the wire
 * value the client already sends on its heartbeat).
 */
const WS_KEEPALIVE_PING = "lunora-ping";
/** Canned reply the runtime returns for {@link WS_KEEPALIVE_PING}; this class has no `webSocketMessage` handler at all, so before this auto-response existed the ping simply went unanswered. */
const WS_KEEPALIVE_PONG = "lunora-pong";

const HEADER_PREFIX = "id:";
const RETRY_PREFIX = "retry:";
const DEAD_PREFIX = "dead:";
const POOL_PREFIX = "pool:";

/**
 * Owner and share token of a slot carried over from a pool row written before slots had owners
 * (see `migrateLegacyPools`). No dedup key can equal it: `:` is outside their grammar.
 */
const LEGACY_SLOT_OWNER = "legacy:";
// `pq:<encoded pool>:<id>` — one row per pending pooled job, written and removed
// in the SAME storage call as its `id:` header, so `/pool` counts one pool by
// listing its own prefix instead of walking every header. The pool name is
// hex-encoded because it may contain `:` (pool `a` must not list pool `a:b`), and hex
// takes any UTF-16 string, including the lone surrogates older builds persisted.
const POOL_QUEUE_PREFIX = "pq:";
// `done:<id>` holds a finished job's terminal record so `/get` stays one read.
// `dt:<inverted completedAt>:<id>` indexes those rows newest-first, which is the
// order `/history` pages in and puts every expired row at the END of the prefix
// for the retention sweep. Neither may start with `t:`: every clock in this
// class lists that prefix.
const DONE_PREFIX = "done:";
const DONE_INDEX_PREFIX = "dt:";
// `repair:<id>` is left when a dispatched job's outcome could not be written: it
// holds the `succeeded` row that failed to land. The orphan walk writes the row
// back and drops the job's leftover rows, so a lost write costs neither the
// history entry nor a second run.
const REPAIR_PREFIX = "repair:";
// `cl:<hex name>` is a cron job's in-flight lease, `cr:<hex name>:<inverted
// startedAt>:<runId>` one recorded fire, newest first per job. Names are
// hex-encoded like pool names, so job `a` never lists job `a:b`'s rows.
// `inst:<hex name>` registers a named scheduler instance with the one that holds the
// pause flag, so a pause can reach every instance. Hex like the pool names: a name
// may contain `:`, and `inst:a` must not list `inst:a:b`.
const INSTANCE_PREFIX = "inst:";
const CRON_LEASE_PREFIX = "cl:";
const CRON_RUN_PREFIX = "cr:";
// Runs kept per cron job.
const CRON_HISTORY_LIMIT = 50;
// Durable Object `put` and `delete` take at most 128 keys per call.
const MAX_STORAGE_BATCH = 128;

/** A non-empty string, or `undefined` for anything else. */
const optionalName = (value: unknown): string | undefined => (typeof value === "string" && value.length > 0 ? value : undefined);

/**
 * Whether the env holds a credential the dispatch receiver can accept. A blank secret is never used to sign or
 * verify. The receiver trims the bearer it gets and compares it with its configured token as is, so an admin token
 * that is blank or has surrounding whitespace never matches.
 */
const hasDispatchCredential = (env: Pick<SchedulerEnv, "LUNORA_ADMIN_TOKEN" | "LUNORA_SCHEDULER_SECRET">): boolean => {
    if (optionalName(env.LUNORA_SCHEDULER_SECRET?.trim()) !== undefined) {
        return true;
    }

    const trimmedToken = optionalName(env.LUNORA_ADMIN_TOKEN?.trim());

    return trimmedToken !== undefined && trimmedToken === env.LUNORA_ADMIN_TOKEN;
};
/** Four hex digits per UTF-16 code unit: no separator character can appear in the segment. */
const encodePoolName = (pool: string): string =>
    // eslint-disable-next-line unicorn/prefer-code-point -- code units, not code points: a lone surrogate must round-trip
    Array.from({ length: pool.length }, (_, index) => pool.charCodeAt(index).toString(16).padStart(4, "0")).join("");

const decodePoolName = (segment: string): string => {
    let name = "";

    for (let index = 0; index < segment.length; index += 4) {
        // eslint-disable-next-line unicorn/prefer-code-point -- code units, not code points: a lone surrogate must round-trip
        name += String.fromCharCode(Number.parseInt(segment.slice(index, index + 4), 16));
    }

    return name;
};

const poolQueuePrefix = (pool: string): string => `${POOL_QUEUE_PREFIX}${encodePoolName(pool)}:`;

/**
 * Present only while no `id:` header can be missing its `t:` entry, so a fresh
 * instance may skip the full orphan walk — see
 * {@link SchedulerDO.reindexOrphanedRecords}. Absent in a store written by an
 * older build, which therefore gets walked once.
 */
const CLEAN_KEY = "meta:clean";

/**
 * Present once every pool row in this store has the slot shape, so a fresh instance skips the scan
 * in {@link SchedulerDO.migrateLegacyPools}. Written only after the converted rows are, so a
 * migration cut off part way runs again.
 */
const POOLS_MIGRATED_KEY = "meta:pools-migrated";

/**
 * The deployment pause flag ({@link DeploymentPauseState}). Held here because
 * this is the one durable object every app that schedules or crons anything
 * has, and the alarm that must hold jobs reads it without a hop; the worker's
 * router and queue consumer read it through `GET /pause`.
 */
const PAUSE_KEY = "meta:paused";
// Default page size for the `/list` + WS `jobs` view (listPage()) and the
// page size used internally by the exact-count cursor loop (forEachPage()).
// Mirrors the alarm path's existing `limit: 100` bound so the whole file has
// one bounded-page convention: every storage.list() here carries a limit.
const DEFAULT_LIST_LIMIT = 100;
// Pages of the `dt:` index one `/history` request reads while every entry is stale.
const HISTORY_SCAN_PAGES = 10;

/**
 * Retries allowed after the original attempt before {@link SchedulerDO.recordRetry}
 * parks a record in the dead-letter (`dead:`) prefix. Overridable per job via
 * {@link RetryPolicy.maxAttempts}. Exported so test doubles of the scheduler
 * (`@lunora/testing`'s fake scheduler) model the same budget instead of
 * duplicating the number.
 */
const MAX_RETRY_ATTEMPTS = 5;

/**
 * Backoff before the first retry, in milliseconds; doubles on each subsequent
 * retry under the default `"exponential"` backoff (`baseMs * 2 ** (attempts - 1)`).
 * Overridable per job via {@link RetryPolicy.baseMs}. Exported alongside
 * {@link MAX_RETRY_ATTEMPTS} for the same reason.
 */
const RETRY_BASE_DELAY_MS = 30_000;

/**
 * Bounds on the delay between attempts of a {@link RetryPolicy.forever} job. The
 * floor stops a `baseMs: 0` policy from re-arming in a hot alarm loop that never
 * ends; the ceiling stops exponential growth (or a huge `maxMs`) from leaving a
 * job that is meant to keep trying silent for days, and keeps it inside the
 * schedulable range no matter how many attempts accumulate.
 */
const FOREVER_RETRY_MIN_DELAY_MS = 1000;
const FOREVER_RETRY_MAX_DELAY_MS = 1_800_000;
// When a pooled job can't run because its pool is at `maxConcurrency`, it is
// re-armed this far in the future so a later alarm drains it as slots free.
// Small enough to feel responsive, large enough to avoid a busy alarm loop.
const POOL_BACKPRESSURE_DELAY_MS = 1000;

/**
 * How many due records one {@link SchedulerDO.alarm} drain keeps in flight at
 * once.
 *
 * This is not an arbitrary tuning knob, and raising it buys nothing.
 * {@link SchedulerDO.dispatch} is an outbound `fetch`, and a Workers/Durable
 * Object invocation may have at most **six connections simultaneously waiting
 * for response headers** — a seventh simply queues behind them. So six is the
 * platform's own concurrency, expressed here rather than discovered at runtime.
 *
 * It matters because the runtime's `/_lunora/scheduler/dispatch` receiver
 * answers only AFTER the dispatched function has finished running: a dispatch's
 * latency is the whole job's latency, not a kick's. Draining one record at a
 * time therefore serialised every scheduled job in the app behind whichever one
 * was running, and made a workpool's `maxConcurrency` unreachable — only one job
 * was ever in flight, so the pool's semaphore never saw a second holder.
 *
 * The 15-minute alarm wall clock bounds the drain as a whole (one alarm
 * invocation), so this divides the wall time a given backlog needs by up to six;
 * it does not remove the ceiling. A backlog that still cannot finish inside it
 * is bounded work, not lost work: an unreached record keeps BOTH its `id:`
 * header and its `t:` index entry, so the next alarm fires it normally.
 */
const MAX_CONCURRENT_DISPATCHES = 6;

/**
 * How long a claimed-but-unsettled record stays reserved before another
 * instance may fire it again, in milliseconds.
 *
 * {@link SchedulerDO.drainRecordGuarded} claims a due record BEFORE
 * {@link SchedulerDO.dispatch}'s outbound fetch. The claim used to delete the
 * record's `t:` index entry outright, which left an `id:` header with no index
 * whenever the instance was evicted mid-dispatch —
 * {@link SchedulerDO.reindexOrphanedRecords} then re-armed it and the successor
 * fired the job again ON SIGHT, while the first attempt could still be running
 * at the origin. The claim instead re-arms the record HERE, so it is never
 * unindexed, is never an orphan, and is not re-fired until this horizon passes.
 *
 * **The number is the platform's, not a tuning guess.** The only dispatch a
 * successor could collide with is one this scheduler itself started, and that
 * dispatch is an `await` inside an `alarm()` invocation — which Cloudflare caps
 * at fifteen minutes of wall time. When the cap is reached the invocation is
 * torn down and its pending fetch with it, so no claim this DO minted can still
 * be live fifteen minutes after it was minted. A shorter lease would re-open
 * exactly the concurrent double-run this closes, for jobs whose duration falls
 * in the gap; a longer one would buy nothing and only delay recovery.
 *
 * **What it costs at the other edge.** A job whose instance genuinely died —
 * nothing running anywhere — now waits out the lease instead of re-firing on
 * the successor's next boot. That is the price of being unable to tell "still
 * running elsewhere" from "lost" without a signal from the receiver: the job is
 * delayed, never dropped, and the delay is bounded by this constant.
 *
 * **What it does NOT bound, and who does.** If the receiver keeps executing
 * after the DO's side of the fetch is gone (a handler that outlives its
 * request), no lease length can see that — so the answer is not a lease length.
 * The RECEIVER answers it: `@lunora/do` claims a dispatch's dedup key before
 * running the handler and declines a second delivery of a live key with
 * `409 DISPATCH_IN_PROGRESS` (#803). That claim dies with the isolate that
 * holds it, and carries its own staleness ceiling — equal to this constant —
 * for a handler that hangs while the isolate lives on. This constant therefore
 * governs only how soon a genuinely lost job is retried, not whether an
 * overlapping one runs twice.
 */
// Fifteen minutes, read from the value the shard claim and the runtime's slot renewals share.
const DISPATCH_LEASE_MS: number = DISPATCH_CLAIM_CEILING_MS;

/**
 * How long a terminal (`succeeded` / `canceled` / purged `failed`) record keeps
 * answering `/get` and `/history` after it settled. Expiry is enforced on read,
 * so the window holds even when no alarm runs to sweep; the sweep only reclaims
 * the storage.
 */
const TERMINAL_RETENTION_MS = 604_800_000; // seven days
// Rows one sweep reclaims: each costs a `done:` and a `dt:` key in the same
// delete, and a Durable Object delete takes at most MAX_STORAGE_BATCH keys.
const TERMINAL_SWEEP_BATCH = 64;

// Batches per sweep: 4 × 64 outruns the 100 outcomes one alarm pass can write.
// ponytail: an idle scheduler sweeps nothing until its next alarm, cancel or purge; reads hide expired rows meanwhile.
const TERMINAL_SWEEP_PASSES = 4;

// Largest accepted `scheduledFor`, in epoch milliseconds: the biggest value
// that still fits in TIME_PAD digits (999_999_999_999_999 = 1e15 - 1). Capping
// here — rather than at the 8.64e15 ECMAScript `Date` max — guarantees EVERY
// accepted value zero-pads to a uniform TIME_PAD width, so the time index's
// lexical order always matches numeric order. A larger (16-digit) cap would let
// a value like 1.5e15 sort BEFORE 2e14 and fire jobs wildly out of order;
// anything >= 1e21 would additionally switch `String()` to exponential notation
// and corrupt the index outright. ~year 33658, so no practical range is lost.
const MAX_SCHEDULED_FOR_MS = 999_999_999_999_999;
// Zero-padded to 15 digits so lexical order matches numeric order — see
// indexKey(). MAX_SCHEDULED_FOR_MS is capped to the largest 15-digit value so
// every accepted timestamp pads to exactly this width (never wider).
const TIME_PAD = 15;
const padTime = (n: number): string => String(n).padStart(TIME_PAD, "0");

/**
 * Can `value` be written into the `t:` time index at all? A positive integer no
 * greater than {@link MAX_SCHEDULED_FOR_MS} is exactly the range `padTime()`
 * renders as TIME_PAD digits, which is what makes the index's lexical order
 * match numeric order.
 *
 * Shared by BOTH writers of the index — {@link SchedulerDO.handleSchedule},
 * which rejects an out-of-range request, and {@link SchedulerDO.recordRetry},
 * which dead-letters an out-of-range retry. A retry ladder is every bit as
 * capable of producing an unindexable time as an untrusted caller is
 * (`{ retry: { maxAttempts: 60 } }` runs the default 30s base past the cap after
 * ~36 doublings), and a value that lands outside this range does not merely
 * mis-sort: a 16-digit key sorts above every `end` bound `alarm()` computes, so
 * the job is never listed, dispatched or dead-lettered again, and a value at or
 * above 1e21 renders as `'8.6e+21'`, which `Number.parseInt()` in
 * {@link SchedulerDO.rescheduleAlarm} reads back as `8` — arming the alarm at a
 * permanently past instant that the runtime then re-delivers in a tight loop.
 */
const isIndexableTime = (value: number): boolean => Number.isInteger(value) && value > 0 && value <= MAX_SCHEDULED_FOR_MS;

/** What a reader sees in place of each argument of a job scheduled `sensitive`. */
const REDACTED_ARGUMENT = "[redacted]";

/**
 * A record as the SchedulerDO answers it to a reader. A job scheduled `sensitive` shows each
 * top-level argument as {@link REDACTED_ARGUMENT}; storage keeps the args, which the dispatch posts
 * to the job's function. A workflow job's raw `runOwner` is left out too: only the dispatch needs
 * it, and a reader has the hashed `dedupScope`. The admin routes forward these answers verbatim to
 * Studio and the admin client, so masking here covers every reader.
 */
const readerView = <T extends ScheduleRecord>(record: T): T => {
    const shown = { ...record };

    delete shown.runOwner;

    return shown.sensitive === true ? { ...shown, args: Object.fromEntries(Object.keys(shown.args).map((name) => [name, REDACTED_ARGUMENT])) } : shown;
};

interface ScheduleRequestBody {
    args: Record<string, unknown>;

    /** The receivers' replay-dedup key, when the caller fixed one (see `RunOptions.dedupKey`). */
    dedupKey?: string;

    /** The scheduling user's dedup scope (see `ScheduleRecord.dedupScope`); absent for a job no user scheduled. */
    dedupScope?: string;

    /**
     * The `ns:fn` path of the function to dispatch on fire. Absent when the job
     * targets a durable workflow/agent instead — see
     * {@link ScheduleRequestBody.workflow}. Exactly one of the two is set.
     */
    functionPath?: string;

    /**
     * Job id chosen by the caller instead of minted here. Set by
     * `@lunora/server`'s deferred-schedule facade, which has to hand a mutation
     * handler the id synchronously while holding the call back until the
     * transaction commits. Ignored unless it is a safe key segment (see `resolveScheduleId`)
     * — the id becomes part of two storage keys, so a value carrying a `:` would
     * corrupt the time index.
     */
    id?: string;

    /**
     * The scheduler/workpool instance name the enqueuing client routed to
     * (`createWorkpool({ instanceName })`). Echoed in the dispatch payload so the
     * runtime can call back the SAME DO instance's `/complete` to release a
     * pooled job's slot. Defaults to `"default"`.
     */
    instanceName?: string;

    /**
     * Workpool concurrency cap, sent alongside `pool` by `Workpool.enqueue`.
     * Persisted on the pool's `pool:<name>` storage row so the alarm-time
     * concurrency gate has a value even if the in-memory client is gone.
     */
    maxConcurrency?: number;

    /** Logical workpool name; gates dispatch behind {@link ScheduleRequestBody.maxConcurrency}. */
    pool?: string;
    /** Per-job retry policy; overrides the DO's built-in defaults when present. */
    retry?: RetryPolicy;
    /** The scheduling user of a workflow/agent job (see `ScheduleRecord.runOwner`); ignored for a function target. */
    runOwner?: string;
    scheduledFor: number;
    /** The args hold `v.sensitive` values: readers see them masked (see {@link readerView}). */
    sensitive?: boolean;
    shardKey?: string;

    /**
     * The workflow/agent export key (its generated class name) to start a fresh durable instance
     * of on fire (the {@link ScheduleRequestBody.args} become its `params`). Set
     * instead of {@link ScheduleRequestBody.functionPath} when the job targets a
     * workflow/agent. Passed straight through to the dispatch payload so the
     * runtime — which owns the binding — can `create()` the instance.
     */
    workflow?: string;
}

/** One attempt's share of a pool slot. */
interface SlotShare {
    /**
     * When the attempt started, or last renewed (`/pool/renew`, sent while its handler runs). The
     * share lapses {@link DISPATCH_LEASE_MS} later, `/complete` or not. That is the recovery for a
     * lost completion: an isolate that died before `/complete` stops renewing too.
     */
    at: number;

    /** Names the attempt; the runtime echoes it on `/complete` and `/pool/renew`. */
    token: string;
}

/**
 * One held pool slot. Owned by the scheduling (its id and `dedupKey` together), not by the job id
 * alone: an id is free for a new job once its header goes, while the job that ran under it may still
 * be running on the slot; and a fixed `dedupKey` can be shared by distinct jobs bound for other shards.
 */
interface PoolSlot {
    /**
     * The attempts of this owner that may still be running. A re-fire shares the slot with the
     * attempt before it, and each share lapses on its own, so the slot is held until the last of
     * them settles or goes silent, not when the first does.
     */
    attempts: SlotShare[];
    id: string;

    /**
     * An attempt of this owner reached the origin (its kick went through, or the shard declined a
     * re-fire because one is still running), so that attempt's `/complete` is what frees the slot.
     */
    kicked?: true;
    owner: string;
}

/** Durable per-pool state stored under `pool:<name>`. */
interface PoolState {
    /** `slots.length`. */
    inFlight: number;

    maxConcurrency: number;

    /**
     * The concurrency semaphore. Release is by owner, so an at-least-once `/complete` for a slot
     * already freed is a no-op and can never free another job's slot.
     */
    slots: PoolSlot[];
}

/**
 * One pool's live backlog, as surfaced by `GET /status`. `inFlight`/
 * `maxConcurrency` mirror the durable {@link PoolState} semaphore; `queued`
 * is the number of pending (not-yet-dispatched) jobs routed to this pool.
 */
interface SchedulerPoolStatus {
    /** Jobs currently dispatched-but-not-yet-completed (the held slots). */
    inFlight: number;
    /** The pool's concurrency cap. */
    maxConcurrency: number;
    /** The logical workpool name (the `pool:<name>` suffix). */
    name: string;
    /** Pending jobs routed to this pool but not yet dispatched. */
    queued: number;
}

/**
 * App-level scheduler backlog, as returned by `GET /status`. `pools` carries
 * the per-pool breakdown; `backlog` and `inFlight` are the app-wide sums of
 * `queued` and `inFlight` across every pool — the SLO view's headline numbers.
 */
interface SchedulerStatus {
    /** Sum of every pool's `queued` count — the total pending backlog. */
    backlog: number;
    /** Sum of every pool's `inFlight` count — the total held concurrency slots. */
    inFlight: number;
    /** Per-pool backlog breakdown, one entry per `pool:<name>` record. */
    pools: SchedulerPoolStatus[];
}

/** Whether the deployment is paused, as `GET /pause` answers it. */
interface DeploymentPauseState {
    paused: boolean;
    /** When the pause began (epoch ms). */
    pausedAt?: number;
    /** The operator's note, shown wherever the pause is. */
    reason?: string;
}

interface CancelRequestBody {
    id: string;
}

/** A `dead:` row: the parked record and, since parks are indexed in `dt:`, when it was parked. */
interface DeadRecord extends ScheduleRecord {
    completedAt?: number;
}

/** A `done:<id>` row: the job's last record plus how it ended. */
interface TerminalRecord extends ScheduleRecord {
    completedAt: number;
    state: Extract<ScheduledJobState, "canceled" | "failed" | "succeeded">;
}

/**
 * Durable Object that stores pending scheduled invocations sorted by their
 * `scheduledFor` time and fires them via HTTP on alarm. Storage layout:
 * `id:<id>` maps to {@link ScheduleRecord}; `t:<paddedTime>:<id>` maps to the
 * id (used as a sorted index).
 *
 * On every mutation the DO recomputes the earliest pending task and updates
 * the alarm via `state.storage.setAlarm(time)`.
 */
class SchedulerDO {
    private static indexKey(scheduledFor: number, id: string): string {
        // Zero-pad so the lexical order matches numerical order. Use the shared
        // padTime()/TIME_PAD so the pad width has a single source of truth and
        // can't drift from the rest of the module (alarm()/rescheduleAlarm()).
        return `t:${padTime(scheduledFor)}:${id}`;
    }

    private static terminalIndexKey(completedAt: number, id: string): string {
        return `${DONE_INDEX_PREFIX}${padTime(MAX_SCHEDULED_FOR_MS - completedAt)}:${id}`;
    }

    /** A cron run row's key: newest end first under its job's prefix. */
    private static cronRunKey(run: CronRunRecord): string {
        return `${CRON_RUN_PREFIX}${encodePoolName(run.name)}:${padTime(MAX_SCHEDULED_FOR_MS - run.endedAt)}:${run.runId}`;
    }

    /** Whether `lease` still holds: its newest sign of life is within {@link DISPATCH_LEASE_MS}. */
    private static leaseIsLive(lease: CronRunInFlight, now: number): boolean {
        return (lease.renewedAt ?? lease.startedAt) > now - DISPATCH_LEASE_MS;
    }

    /** A cron job name off an untrusted body, or `undefined` when absent or implausible. */
    private static cronName(body: unknown): string | undefined {
        const name = (body as { name?: unknown } | undefined)?.name;

        return typeof name === "string" && name.length > 0 && name.length <= 256 ? name : undefined;
    }

    /** The record's `pq:` row key, or `undefined` for a job outside any pool. */
    private static poolQueueKey(record: ScheduleRecord): string | undefined {
        return record.pool === undefined ? undefined : `${poolQueuePrefix(record.pool)}${record.id}`;
    }

    /**
     * The rows that make `record` a pending job — its header, plus its `pq:` row
     * when pooled — ready to spread into one multi-key `put`, so the two can
     * never disagree.
     */
    private static pendingRows(record: ScheduleRecord): Record<string, ScheduleRecord | string> {
        const queueKey = SchedulerDO.poolQueueKey(record);

        return { [`${HEADER_PREFIX}${record.id}`]: record, ...(queueKey === undefined ? {} : { [queueKey]: record.id }) };
    }

    /** The header key plus the `pq:` row key, to spread into the same multi-key `delete`. */
    private static pendingKeys(record: ScheduleRecord): string[] {
        return Object.keys(SchedulerDO.pendingRows(record));
    }

    private static json(body: unknown, status: number = 200): Response {
        return jsonResponse(body, status);
    }

    private static error(status: number, code: string, message: string): Response {
        return SchedulerDO.json({ error: { code, message } }, status);
    }

    /**
     * Resolve the effective retry parameters for a record: its per-job
     * {@link RetryPolicy} merged over the DO's built-in defaults. Callers that
     * never set `record.retry` get today's behaviour verbatim
     * (`maxAttempts: 5`, exponential, `baseMs: 30_000`, no ceiling). A
     * `forever` policy has its delay clamped into
     * [{@link FOREVER_RETRY_MIN_DELAY_MS}, {@link FOREVER_RETRY_MAX_DELAY_MS}].
     */
    private static resolveRetry(record: ScheduleRecord): {
        backoff: "exponential" | "linear";
        baseMs: number;
        forever: boolean;
        maxAttempts: number;
        maxMs?: number;
    } {
        const policy = record.retry;
        const maxAttempts =
            typeof policy?.maxAttempts === "number" && Number.isInteger(policy.maxAttempts) && policy.maxAttempts > 0 ? policy.maxAttempts : MAX_RETRY_ATTEMPTS;
        const baseMs = typeof policy?.baseMs === "number" && Number.isFinite(policy.baseMs) && policy.baseMs >= 0 ? policy.baseMs : RETRY_BASE_DELAY_MS;
        const backoff = policy?.backoff === "linear" ? "linear" : "exponential";
        const maxMs = typeof policy?.maxMs === "number" && Number.isFinite(policy.maxMs) && policy.maxMs >= 0 ? policy.maxMs : undefined;
        const forever = policy?.forever === true;

        if (!forever) {
            return { backoff, baseMs, forever, maxAttempts, maxMs };
        }

        return {
            backoff,
            baseMs: Math.max(FOREVER_RETRY_MIN_DELAY_MS, baseMs),
            forever,
            maxAttempts,
            maxMs: Math.min(FOREVER_RETRY_MAX_DELAY_MS, Math.max(FOREVER_RETRY_MIN_DELAY_MS, maxMs ?? FOREVER_RETRY_MAX_DELAY_MS)),
        };
    }

    /** Clamp an untrusted `maxConcurrency` to a positive integer, else fall back. */
    private static normalizeConcurrency(value: unknown, fallback: number): number {
        return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : fallback;
    }

    /**
     * Sanitize an untrusted retry policy from the wire into a `RetryPolicy` (or
     * `undefined` when nothing valid was provided). Keeps obviously-bad values
     * out of storage so {@link SchedulerDO.resolveRetry} never has to re-guard.
     * @returns The normalized policy, or `undefined` if no valid policy was found.
     */
    private static normalizeRetry(value: unknown): RetryPolicy | undefined {
        if (typeof value !== "object" || value === null) {
            return undefined;
        }

        const raw = value as Record<string, unknown>;
        const policy: RetryPolicy = {};

        if (typeof raw.maxAttempts === "number" && Number.isInteger(raw.maxAttempts) && raw.maxAttempts > 0) {
            policy.maxAttempts = raw.maxAttempts;
        }

        if (typeof raw.baseMs === "number" && Number.isFinite(raw.baseMs) && raw.baseMs >= 0) {
            policy.baseMs = raw.baseMs;
        }

        if (raw.backoff === "exponential" || raw.backoff === "linear") {
            policy.backoff = raw.backoff;
        }

        if (typeof raw.maxMs === "number" && Number.isFinite(raw.maxMs) && raw.maxMs >= 0) {
            policy.maxMs = raw.maxMs;
        }

        if (raw.forever === true) {
            policy.forever = true;
        }

        return Object.keys(policy).length === 0 ? undefined : policy;
    }

    /** Only a workflow target can start an agent run, so only there is the scheduling user's raw id stored. */
    private static runOwnerField(body: ScheduleRequestBody, workflow: string | undefined): { runOwner?: string } {
        const runOwner = workflow === undefined ? undefined : optionalName(body.runOwner);

        return runOwner === undefined ? {} : { runOwner };
    }

    /** A request's dedup key and scope, or the 400 refusing one the receivers could not carry. */
    private static dedupFields(body: ScheduleRequestBody): Response | { dedupKey: string | undefined; dedupScope: string | undefined } {
        let dedupKey: string | undefined;

        try {
            dedupKey = assertDedupKey(body.dedupKey);
        } catch (error) {
            return SchedulerDO.error(400, "INVALID_INPUT", error instanceof Error ? error.message : "invalid `dedupKey`");
        }

        if (body.dedupScope !== undefined && !isDedupScope(body.dedupScope)) {
            return SchedulerDO.error(400, "INVALID_INPUT", DEDUP_SCOPE_GRAMMAR_MESSAGE);
        }

        return { dedupKey, dedupScope: body.dedupScope };
    }

    /**
     * The key the record was scheduled with (`<id>-<32 random hex>` unless the caller fixed one:
     * `-` keeps it inside the workflow engine's instance-id grammar `^[a-zA-Z0-9_][a-zA-Z0-9-_]*$`,
     * and a 64-char id plus the suffix stays under its 100-char ceiling). A row scheduled before the
     * key was stored falls back to `<id>-<enqueuedAt>`, or the bare id without a usable stamp.
     *
     * Known one-time window, accepted: a record whose attempt ran under the bare id on a build
     * before this key, and whose response was lost, is retried after the upgrade under the new key,
     * which the receiver has never seen, so that one job can run twice. Only records in flight
     * across that deploy are exposed; no key-version field is kept to close it.
     */
    private static dedupKey(record: ScheduleRecord): string {
        if (record.dedupKey !== undefined) {
            return record.dedupKey;
        }

        return Number.isSafeInteger(record.enqueuedAt) && record.enqueuedAt > 0 ? `${record.id}-${String(record.enqueuedAt)}` : record.id;
    }

    /**
     * A row in an older shape reads as empty: it records neither who owns a slot nor when its
     * attempts started. The shape before slots had owners is carried into slots before any drain
     * (`migrateLegacyPools`); one this file wrote and never shipped is not.
     */
    private static poolFromRow(stored: PoolState | undefined, now: number, maxConcurrencyHint?: number): PoolState {
        const maxConcurrency = stored?.maxConcurrency ?? SchedulerDO.normalizeConcurrency(maxConcurrencyHint, 1);
        // A share past the ceiling has lapsed (see `SlotShare.at`), and a slot with none left is free.
        const live = (share: SlotShare | undefined): boolean =>
            typeof share?.token === "string" && typeof share.at === "number" && now - share.at < DISPATCH_LEASE_MS;
        const slots = Array.isArray(stored?.slots)
            ? stored.slots.flatMap((slot) => {
                  const attempts = Array.isArray(slot.attempts) ? slot.attempts.filter((share) => live(share)) : [];

                  return attempts.length === 0 ? [] : [{ ...slot, attempts }];
              })
            : [];

        return { inFlight: slots.length, maxConcurrency, slots };
    }

    /** One scheduling of a record: its id is free for a new job once its header goes, its key is not. */
    private static leaseOf(record: ScheduleRecord): string {
        return `${record.id}\u0000${SchedulerDO.dedupKey(record)}`;
    }

    private static holds(slot: PoolSlot, id: string | undefined, owner: string): boolean {
        return slot.owner === owner && (id === undefined || slot.id === id);
    }

    /**
     * The row with `attempt`'s share of the slot of `owner` under `jobId` given up, and the slot freed
     * once no share is left (pure — the caller persists it). Unchanged when `owner` holds none, or no
     * share named `attempt`, so a re-delivered completion is a no-op, and one that names no attempt
     * cannot free a share a re-fire still runs under.
     */
    private static releaseOwner(pool: PoolState, owner: string, jobId: string | undefined, attempt: string | undefined): PoolState {
        const slots = pool.slots.flatMap((slot) => {
            // A job dispatched before attempt tokens completes naming its id and no attempt. Its slot
            // is a migrated one, which holds no share of any later attempt, so freeing it is safe.
            if (attempt === undefined && slot.owner === LEGACY_SLOT_OWNER && slot.id === jobId) {
                return [];
            }

            if (!SchedulerDO.holds(slot, jobId, owner)) {
                return [slot];
            }

            const attempts = slot.attempts.filter((share) => share.token !== attempt);

            return attempts.length === 0 ? [] : [{ ...slot, attempts }];
        });

        return { ...pool, inFlight: slots.length, slots };
    }

    /**
     * Release for a `/complete` that names no owner (the operator's `/pool/release`): every slot an
     * attempt under `jobId` holds at the origin, or with no id the oldest such slot, the one most
     * likely leaked. A slot whose kick has not gone through is left alone, since its own dispatch
     * settles it; with no id and no kicked slot, the oldest slot goes, so the operator always frees one.
     */
    private static releaseUnowned(pool: PoolState, jobId: string | undefined): PoolState {
        if (jobId !== undefined) {
            const slots = pool.slots.filter((slot) => slot.id !== jobId || slot.kicked !== true);

            return { ...pool, inFlight: slots.length, slots };
        }

        const kicked = pool.slots.filter((slot) => slot.kicked === true);
        const candidates = kicked.length > 0 ? kicked : pool.slots;
        const lastSeen = (slot: PoolSlot): number => Math.max(...slot.attempts.map((share) => share.at));
        const oldest = candidates.toSorted((left, right) => lastSeen(left) - lastSeen(right))[0];
        const slots = pool.slots.filter((slot) => slot !== oldest);

        return { ...pool, inFlight: slots.length, slots };
    }

    /**
     * Normalize the mutually-exclusive dispatch target off an untrusted body: a
     * one-shot function path (`functionPath`) or a durable workflow/agent
     * instance (`workflow`, a workflow/agent export key). Returns `undefined`
     * when neither is present so the caller can reject the schedule.
     */
    private static resolveScheduleTarget(body: ScheduleRequestBody | undefined): { functionPath?: string; workflow?: string } | undefined {
        const functionPath = typeof body?.functionPath === "string" && body.functionPath.length > 0 ? body.functionPath : undefined;
        const workflow = typeof body?.workflow === "string" && body.workflow.length > 0 ? body.workflow : undefined;

        if (functionPath === undefined && workflow === undefined) {
            return undefined;
        }

        return { functionPath, workflow };
    }

    protected readonly state: SchedulerDOState;

    protected readonly env: SchedulerEnv;

    /**
     * This instance's one run of {@link SchedulerDO.reindexOrphanedRecords},
     * shared by every caller so none proceeds before it settles. Once is enough:
     * an orphan can only be minted by an eviction, and an eviction ends the
     * instance that minted it. A rejection is surfaced to the first caller only.
     */
    private recovery: Promise<void> | undefined;

    /** Whether {@link SchedulerDO.recovery} completed, so this instance may vouch for the store via {@link CLEAN_KEY}. */
    private recovered = false;

    /**
     * Set when a swallowed storage failure may have left a header with no `t:`
     * entry in THIS instance (see `drainRecordGuarded`). Sticky: the instance
     * then never writes {@link CLEAN_KEY} back, so its successor runs the walk.
     */
    private dirty = false;

    /**
     * Tail of the serialized `pool:<name>` critical section — see
     * the pool lock (`withPoolLock`). Per-instance, which is the right scope: the pool rows
     * live in this Durable Object's own storage and only this instance writes
     * them.
     */
    private poolLock: Promise<unknown> = Promise.resolve();

    /**
     * Scheduling (see {@link SchedulerDO.leaseOf}) → the `t:` index key its in-flight claim currently
     * holds, for every dispatch this instance has open. See `drainRecordGuarded()`.
     *
     * A lease moves a record's index entry without rewriting its `scheduledFor`,
     * so while a claim is held the live key is NOT the one derivable from the
     * record. Anything that has to remove such a record — `removeRecord()`, on
     * the `/cancel` path — would otherwise delete a key that no longer exists
     * and strand the real one.
     *
     * In-memory and per-instance on purpose: it answers "is THIS instance
     * dispatching that record right now", which is exactly when the divergence
     * can be observed by another request. A lease left behind by an instance that
     * died has no live dispatch to protect and is reconciled from storage
     * instead — `alarm()` drops it as a dangling entry once the header is gone.
     */
    private readonly activeLeases = new Map<string, string>();

    /**
     * Schedulings (see {@link SchedulerDO.leaseOf}) `/cancel` removed while this instance held their
     * dispatch lease. Keyed by the scheduling, not the id: a new job reusing the id can drain while
     * the cancelled attempt is still in flight, and clearing its own entry must not clear this one,
     * or the cancelled attempt's failure would write the cancelled job back over the new one.
     *
     * The attempt is already in flight when such a cancel lands, and whatever it
     * settles to must not write the job back: `recordRetry()` and
     * `requeuePooled()` re-create the `id:` header and a `t:` entry, so a
     * failed attempt would resurrect a job `/cancel` answered `{ cancelled: true }`
     * for, and it would fire again. Both check this set synchronously right
     * before their single write, so no `/cancel` can land between the check and
     * the write. Cleared with the lease in `drainRecordGuarded()`.
     */
    private readonly cancelledLeases = new Set<string>();

    public constructor(state: SchedulerDOState, env: SchedulerEnv) {
        this.state = state;
        this.env = env;

        this.armWebSocketKeepalive();
    }

    public async fetch(request: Request): Promise<Response> {
        // An orphan is minted by a death DURING dispatch — after the claim
        // deleted the `t:` entry and before `rescheduleAlarm()` re-armed — so
        // the instance that comes back has no alarm left to recover from, and
        // recovering from `alarm()` alone would never run. Every route needs the
        // recovery anyway: `/list` and `/status` under-report an orphan, and
        // `armAlarmIfEarlier` on a fresh `/schedule` compares against a clock
        // derived from `t:` alone. Memoized per instance, so this is one settled
        // promise per request after the first.
        await this.reindexOrphanedRecords();

        const url = new URL(request.url);

        // `/ws` gates on the Upgrade header rather than the HTTP method, so it
        // stays a dedicated check; the rest dispatch on `${method} ${pathname}`.
        if (url.pathname === "/ws" && request.headers.get("Upgrade") === "websocket") {
            return this.handleWebSocketUpgrade();
        }

        switch (`${request.method} ${url.pathname}`) {
            case "GET /cron/runs": {
                return this.handleCronRuns();
            }
            case "GET /dead": {
                return this.handleDeadList(url);
            }
            case "GET /get": {
                return this.handleGet(url);
            }
            case "GET /history": {
                return this.handleHistory(url);
            }
            case "GET /instances": {
                return this.handleListInstances();
            }
            case "GET /list": {
                return this.handleList(url);
            }
            case "GET /pause": {
                return SchedulerDO.json(await this.pauseState());
            }
            case "GET /pool": {
                return this.handlePoolStatus(url);
            }
            case "GET /status": {
                return this.handleStatus();
            }
            case "POST /cancel": {
                return this.handleCancel(request);
            }
            case "POST /complete": {
                return this.handleComplete(request);
            }
            case "POST /cron/begin": {
                return this.handleCronBegin(request);
            }
            case "POST /cron/end": {
                return this.handleCronEnd(request);
            }
            case "POST /cron/renew": {
                return this.handleCronRenew(request);
            }
            case "POST /dead/cancel": {
                return this.handleDeadCancel(request);
            }
            case "POST /dead/retry": {
                return this.handleDeadRetry(request);
            }
            case "POST /instances/register": {
                return this.handleRegisterInstance(request);
            }
            case "POST /pause": {
                return this.handleSetPause(request);
            }
            case "POST /pool/renew": {
                return this.handlePoolRenew(request);
            }
            case "POST /schedule": {
                return this.handleSchedule(request);
            }
            default: {
                break;
            }
        }

        return jsonResponse({ error: { code: "NOT_FOUND" } }, 404);
    }

    /** Called by the Workers runtime when the alarm previously set by `rescheduleAlarm()` fires. */
    public async alarm(): Promise<void> {
        // BEFORE the due slice is read, so a job recovered here fires in this
        // very pass rather than waiting for the next one.
        await this.reindexOrphanedRecords();

        // Paused: hold every job exactly where it is — header, index and attempt
        // count untouched — and stop the clock. Deleting the alarm rather than
        // re-arming it matters: every due `t:` row is in the past, so a re-arm
        // would fire again at once and spin. Resume re-derives the clock from
        // `t:`, and the held jobs drain on that first alarm.
        const pause = await this.pauseState();

        if (pause.paused) {
            await this.state.storage.deleteAlarm();

            return;
        }

        const now = Date.now();
        // Each entry carries the index key the record was SELECTED under, not one
        // derived from the record. A leased record is indexed at its lease
        // horizon while its `scheduledFor` still names its real due time, so the
        // two disagree for the whole of a claim — and a claim that deletes a
        // recomputed key deletes nothing and leaves the record indexed twice.
        // See {@link drainRecordGuarded}.
        const due: { claimKey: string; record: ScheduleRecord }[] = [];
        const selected = new Set<string>();

        // Pull only the prefix slice that's due. `~` sorts after all digits
        // in ASCII so it bounds the time-padded id portion. If the runtime
        // doesn't support `end`, the `limit` keeps the page bounded.
        const indexEntries = await this.state.storage.list<string>({
            end: `t:${padTime(now)}:~`,
            limit: 100,
            prefix: "t:",
        });

        const candidates: { indexKey: string; recordId: string }[] = [];

        for (const [indexKey, recordId] of indexEntries.entries()) {
            const dueAt = Number.parseInt(indexKey.slice(2, indexKey.indexOf(":", 2)), 10);

            if (Number.isFinite(dueAt) && dueAt <= now) {
                candidates.push({ indexKey, recordId });
            }
        }

        // Read every due header concurrently instead of one awaited round trip
        // per entry. Not `storage.get(keys[])`: the host storage contract
        // (`SchedulerDOState.storage.get`) is single-key so the node host and
        // celld stay supported; the runtime pipelines concurrent single gets.
        const records = await Promise.all(candidates.map((candidate) => this.state.storage.get<ScheduleRecord>(`${HEADER_PREFIX}${candidate.recordId}`)));

        /* eslint-disable no-await-in-loop -- sequential by design: a dangling-index delete must land before the next one, and the deletes are local Durable Object storage. */
        for (const [position, { indexKey, recordId }] of candidates.entries()) {
            const record = records[position];

            if (record && selected.has(recordId)) {
                // A record carrying TWO due index entries. One record is one
                // job: draining both would hand two lanes the same record and
                // dispatch it twice, which is the very thing the lease exists
                // to prevent. Nothing should produce this — but a swallowed
                // post-settle delete can (see `drainRecordGuarded`'s tail), so
                // the extra row is reconciled away here rather than dispatched.
                await this.state.storage.delete(indexKey);
            } else if (record) {
                selected.add(recordId);
                due.push({ claimKey: indexKey, record });
            } else {
                // Dangling index entry: this `t:` row points at an `id:`
                // header that no longer exists (e.g. a partial-failure path
                // left the index at a stale time while the header moved on,
                // then the job later dispatched and cleared its header).
                // Delete the orphan now — otherwise rescheduleAlarm() keeps
                // arming the alarm to this past time, which fires, finds no
                // record, re-arms to the same past time, and busy-loops
                // forever, burning DO duty cycles.
                await this.state.storage.delete(indexKey);
            }
        }
        /* eslint-enable no-await-in-loop */

        // Per-pool concurrency is gated by the durable `pool:<name>` row, which
        // reservePoolSlot() reads FRESH from storage for every record, under the
        // pool lock. We deliberately do NOT cache pool state across the drain:
        // dispatch() awaits an outbound fetch, during which the DO input gate is
        // open and a concurrent /complete can decrement the pool row. A stale
        // cached copy written back afterwards would resurrect the completed
        // job's slot and hold pool capacity until the claim ceiling reclaims it
        // (see `SlotShare.at`).
        //
        // A drain is the only place an orphan can be minted (see
        // reindexOrphanedRecords), so the store stops vouching for itself for
        // exactly its duration: an instance that dies inside it leaves no
        // CLEAN_KEY behind, and its successor runs the full walk.
        // The marker delete sits inside the try: if it rejects, the drain is skipped (it must
        // not run without the marker gone) and the finally still re-arms the clock.
        let draining = false;

        try {
            if (due.length > 0) {
                await this.state.storage.delete(CLEAN_KEY);
                draining = true;
            }

            await this.drainDue(due);
        } finally {
            // Always re-arm the clock, even if a record threw above — otherwise a
            // single failing record could leave the DO with no future alarm and
            // strand every still-pending job.
            await this.rescheduleAlarm();

            if (draining && this.recovered && !this.dirty) {
                await this.state.storage.put(CLEAN_KEY, true);
            }
        }

        // Reclaiming history is housekeeping; expiry is enforced on read, so a
        // failed sweep only delays freeing the rows.
        await this.sweepTerminal().catch(() => undefined);

        if (due.length > 0) {
            // Jobs fired (and were removed or moved to retry), so push the new list
            // to live subscribers — this is the moment a studio wants to see.
            await this.broadcastChange();
        }
    }

    /**
     * Internal dispatch hook; overridden in unit tests to capture the outgoing
     * request. Returns `true` ONLY on an explicit 2xx response (`response.ok`).
     * Anything else — a network failure, a 5xx, OR a non-2xx such as 404
     * (receiver route not mounted) / 401 / 403 / 4xx — returns `false` and
     * enters the retry pipeline via {@link recordRetry}. Treating 4xx as
     * success used to permanently delete the job; since the receiver may simply
     * be missing (404) or transiently failing, we retry rather than silently
     * drop. After {@link MAX_RETRY_ATTEMPTS} the record is parked under a
     * `dead:` key for inspection — never silently deleted.
     *
     * One non-2xx is told apart: a `409` carrying `DISPATCH_IN_PROGRESS` returns
     * `"in-progress"`. The shard is saying the first attempt of this very record
     * is still running, so {@link recordRetry} re-arms it without charging an
     * attempt — see there.
     *
     * The dispatch target is taken from `env.LUNORA_ORIGIN_URL` (NOT from the
     * stored record) so a schedule request can never name where the DO calls
     * back — that would be SSRF. If that env var is missing at fire time (a deploy/binding
     * regression — schedule time already enforced its presence) we return
     * `false` so the record is retried rather than silently dropped.
     */
    protected async dispatch(record: ScheduleRecord, attempt?: string): Promise<boolean | "in-progress"> {
        const originUrl = typeof this.env.LUNORA_ORIGIN_URL === "string" && this.env.LUNORA_ORIGIN_URL.length > 0 ? this.env.LUNORA_ORIGIN_URL : undefined;

        if (!originUrl) {
            // The origin was configured at schedule time (handleSchedule()
            // refuses to enqueue without it) but is now missing — a deploy or
            // binding regression. Treat it as a transient failure (return
            // false) so alarm() routes the record through recordRetry() and
            // preserves it for a later fire, rather than deleting an unfired
            // job as if it had succeeded.
            return false;
        }

        const body = JSON.stringify({
            args: record.args,
            // Names this attempt's share of the pool slot; the receiver echoes it on `/complete`.
            attempt,
            // The receiver's replay-dedup key (shard mutation id, workflow instance id). The record
            // id alone is not enough: it is free again once its job settles, and the shard keeps a
            // dedup row for a day, so a job scheduled under a reused id would be answered from the
            // previous job's result. The key is fixed once per scheduling and carried through every
            // retry, so a re-fire of this record still collapses onto its first attempt.
            dedupKey: SchedulerDO.dedupKey(record),
            // Scopes the shard mutation id the receiver derives to the user who scheduled the job;
            // `undefined` (dropped by JSON.stringify) for a job no user scheduled.
            dedupScope: record.dedupScope,
            functionPath: record.functionPath,
            id: record.id,
            // Echoed so the receiver can call back the SAME DO instance.
            instanceName: record.instanceName,
            // When the job belongs to a workpool, the receiver must report
            // completion back to the SchedulerDO (`POST /complete { pool, id, dedupKey, attempt }`)
            // so the pool's concurrency slot is released — see handleComplete().
            pool: record.pool,
            // Who owns the agent run a workflow job starts; the receiver puts it on the run in
            // place of any `owner` in the args. `undefined` (dropped) for every other job.
            runOwner: record.runOwner,
            scheduledFor: record.firstDueAt ?? record.scheduledFor,
            shardKey: record.shardKey,
            // Present instead of `functionPath` for a workflow/agent target; the
            // runtime starts a fresh instance of this binding. `undefined` when
            // absent, so JSON.stringify drops it and the payload is unchanged for
            // ordinary function dispatches.
            workflow: record.workflow,
        });

        try {
            const headers: Record<string, string> = { "content-type": "application/json" };

            // Authenticate the dispatch so the receiver route can reject anonymous
            // callers (an unauthenticated receiver would execute arbitrary
            // functions for anyone who can reach the origin). We HMAC-sign the
            // exact JSON body together with the send time and the identity headers
            // (see `schedulerDispatchCanonical`) and send it as a header; the
            // runtime-side receiver re-derives the HMAC and compares.
            //
            // Env vars (read at fire time, never from the request body):
            //   LUNORA_SCHEDULER_SECRET — shared HMAC secret. Preferred.
            //   LUNORA_ADMIN_TOKEN      — fallback bearer if no HMAC secret is set.
            // With neither configured `/schedule` refuses up front (SCHEDULER_AUTH_NOT_CONFIGURED),
            // so a job already stored before the secret was removed is the only unsigned dispatch left.
            //
            // Computed inside the try so a crypto.subtle failure routes to retry
            // (return false) instead of throwing out of dispatch() — a throw would
            // escape drainRecord()/alarm() and orphan the job (its time-index entry
            // is already claimed/deleted by alarm() before dispatch runs, so an
            // un-retried throw leaves a header with no index that can never re-fire).
            // Stamped per attempt, so a retry signs with a fresh timestamp the receiver
            // still accepts.
            const timestamp = Date.now();
            const signature = await this.signDispatch(body, timestamp);

            if (signature !== undefined) {
                headers[SCHEDULER_SIGNATURE_HEADER] = signature;
                headers[SCHEDULER_TIMESTAMP_HEADER] = String(timestamp);
            } else if (typeof this.env.LUNORA_ADMIN_TOKEN === "string" && this.env.LUNORA_ADMIN_TOKEN.length > 0) {
                headers.authorization = `Bearer ${this.env.LUNORA_ADMIN_TOKEN}`;
            }

            // repo-rule-disable-next-line fetch-without-deadline -- a deadline would abandon an attempt that is still running and the re-fire would overlap it; the claim ceiling, DISPATCH_LEASE_MS, bounds an attempt instead
            const response = await fetch(`${originUrl}/_lunora/scheduler/dispatch`, {
                body,
                headers,
                method: "POST",
            });

            // Success is an explicit 2xx only. A 404 (receiver route missing),
            // any other 4xx, or a 5xx is NOT treated as done — the caller
            // (alarm()) keeps the record and routes it through recordRetry()
            // rather than deleting it. A re-fire is deduplicated by `dedupKey`:
            // the receiver spends it as the shard's replay-dedup
            // `mutationId` for a function target and as the WORKFLOW INSTANCE id
            // for a `workflow` target. Retry-after-failure is the easy case —
            // this attempt is over before the next begins, so the dedup row (or
            // the existing instance) is already there. The hard case is a
            // re-fire that OVERLAPS a live attempt, which only an eviction can
            // produce and which DISPATCH_LEASE_MS narrows. Every target kind now
            // survives it: a mutation through the shard's single-writer gate, a
            // workflow through its instance id, and an ACTION because the shard
            // claims its dedup key before running the handler and answers a
            // second delivery `409 DISPATCH_IN_PROGRESS` (#803). A 409 is not
            // 2xx, so the record is re-armed — which is the point: the decline
            // is "come back later", never "done".
            //
            // Recognised by the header the shard's claim path alone sets: a
            // handler can throw an error with the code `DISPATCH_IN_PROGRESS` of its own,
            // and that is a real failure the budget must see.
            if (response.status === 409 && response.headers.get(DISPATCH_DECLINED_HEADER) === "1") {
                const declined = await response.json().then(
                    (envelope: unknown) => (envelope as { error?: { code?: unknown } } | null)?.error?.code === DISPATCH_IN_PROGRESS,
                    () => false,
                );

                if (declined) {
                    return "in-progress";
                }
            }

            return response.ok;
        } catch {
            return false;
        }
    }

    /**
     * Register the hibernation-safe ping/pong keepalive. The runtime answers a
     * {@link WS_KEEPALIVE_PING} text frame with {@link WS_KEEPALIVE_PONG}
     * WITHOUT waking this Durable Object, keeping an idle `/ws` subscription
     * alive across hibernation with no billable wakeup and no dispatch. Without
     * this, a client's heartbeat ping goes unanswered and its watchdog force-
     * closes the socket every ~90s, defeating hibernation (each unanswered ping
     * wakes the DO to reconnect) — mirrors `@lunora/do`'s
     * `ShardDO.armWebSocketKeepalive`. The auto-response is per-instance, so
     * this re-runs on every construction (including a post-hibernation wake).
     * Guarded: the API and the `WebSocketRequestResponsePair` global are absent
     * in the unit harness and on older runtimes, where it degrades to a no-op.
     */
    private armWebSocketKeepalive(): void {
        const setter = this.state.setWebSocketAutoResponse;

        if (typeof setter !== "function" || typeof WebSocketRequestResponsePair === "undefined") {
            return;
        }

        setter.call(this.state, new WebSocketRequestResponsePair(WS_KEEPALIVE_PING, WS_KEEPALIVE_PONG));
    }

    /**
     * Drain the due slice with up to {@link MAX_CONCURRENT_DISPATCHES} records in
     * flight at once, so a slow job delays only its own lane instead of every
     * other due job in the app (see the constant for why the drain used to
     * serialise whole jobs, not just their kicks).
     *
     * Lanes pull from the head of the slice, so records still ENTER dispatch in
     * the slice's order — the same `t:<paddedTime>:<id>` order the sequential
     * drain used. What is no longer implied is that they FINISH in that order,
     * which was never a guarantee worth relying on anyway: two jobs due at the
     * same instant already ran in storage-key (id) order rather than arrival
     * order, a saturated pooled job is pushed {@link POOL_BACKPRESSURE_DELAY_MS}
     * into the future ahead of its queue-mates, and a failed job re-enters at the
     * end of a backoff. Nothing in the public surface documents an ordering
     * guarantee; jobs that must be ordered must chain themselves.
     *
     * {@link drainRecordGuarded} swallows every throw, so no lane can reject and
     * abandon its siblings.
     */
    private async drainDue(due: { claimKey: string; record: ScheduleRecord }[]): Promise<void> {
        const queue = [...due];
        const lanes: Promise<void>[] = [];
        // Fixed BEFORE the loop: each lane's body runs synchronously up to its
        // first await, so it has already shifted a record off `queue` by the
        // time the next iteration's condition is evaluated. Reading
        // `queue.length` there would race the lanes and open too few of them.
        const width = Math.min(MAX_CONCURRENT_DISPATCHES, queue.length);

        for (let lane = 0; lane < width; lane += 1) {
            lanes.push(
                (async () => {
                    for (let entry = queue.shift(); entry !== undefined; entry = queue.shift()) {
                        // eslint-disable-next-line no-await-in-loop -- one lane drains its records in sequence; the lanes themselves are what run concurrently
                        await this.drainRecordGuarded(entry.record, entry.claimKey);
                    }
                })(),
            );
        }

        await Promise.all(lanes);
    }

    /**
     * Run `critical` with exclusive access to the `pool:<name>` rows.
     *
     * Every pool mutation is a read-modify-write (`loadPool` → mutate →
     * `savePool`), and the two halves are separated by an `await`. That was safe
     * while the drain ran one record at a time — the Durable Object input gate
     * keeps a foreign event (a concurrent `/complete`) out while a storage
     * operation is in flight, and nothing else in this instance could interleave.
     * Concurrent lanes break exactly that assumption: lane A and lane B can both
     * issue their `get` before either `put` lands, both observe `inFlight: 0`,
     * and the second `put` then erases the first lane's reservation — the pool
     * oversubscribes and one holder's id is lost, so its slot is never released.
     *
     * The lock is a promise chain rather than anything cleverer because the
     * critical section is two local storage ops with no I/O in it. It is held
     * across NO outbound fetch: `dispatch()` runs outside it, which is the whole
     * point of draining concurrently.
     *
     * The chain is rebuilt from a swallowed copy so one rejecting section can
     * never wedge every later one.
     */
    private async withPoolLock<T>(critical: () => Promise<T>): Promise<T> {
        const run = this.poolLock.then(critical, critical);

        this.poolLock = run.then(
            () => undefined,
            () => undefined,
        );

        return run;
    }

    /**
     * Claim + drain one due record with per-record fault isolation, so a storage
     * throw can never abort the whole alarm pass (which would skip the remaining
     * due records and the `rescheduleAlarm()` that re-arms the clock).
     *
     * The claim is a LEASE, not a deletion. The record's `t:` entry is moved
     * from its due time to `now + DISPATCH_LEASE_MS` before
     * {@link SchedulerDO.dispatch} is called, so this alarm pass (and the next)
     * will not pick it up again, while the record is never left WITHOUT an index
     * entry. That distinction is the whole point: deleting the entry outright
     * made an instance evicted mid-dispatch leave an `id:` header with no index,
     * which {@link SchedulerDO.reindexOrphanedRecords} re-armed and the
     * successor fired AGAIN on sight — concurrently with an attempt that could
     * still be running at the origin. A leased record is not an orphan, so the
     * successor leaves it alone until the lease lapses; see
     * {@link DISPATCH_LEASE_MS} for why that horizon is fifteen minutes and what
     * it does and does not bound.
     *
     * The lease is released as soon as this instance knows the attempt settled —
     * dispatched, re-armed for retry, backpressured, or dead-lettered — so the
     * horizon only ever governs the one case nobody is left to report: a lost
     * instance.
     *
     * A throw reaching here always means the job was NOT dispatched:
     * {@link drainRecord} swallows its own post-dispatch cleanup errors and
     * returns instead of throwing once a kick succeeds, so every escaping throw
     * comes from the pre-dispatch or failed-dispatch paths. Nothing is in flight,
     * so the lease is dropped and the due-time claim re-asserted — keeping the
     * job re-fireable on the very next alarm (at-least-once) rather than letting
     * a transient storage blip cost it a whole lease.
     *
     * With one exception, checked first: a record that already has a durable
     * `dead:` row is TERMINAL, and re-claiming it would re-dispatch a job the
     * dead-letter says is finished. See the comment on that branch.
     *
     * `claimKey` is the index key `alarm()` SELECTED this record under, passed
     * down rather than recomputed. That is load-bearing, not tidiness: a lease
     * moves the record's index entry and deliberately does NOT rewrite its
     * `scheduledFor` (that field is the job's real due time, which `/list`,
     * `/get`, `/dead` and the studio all show, and which `parkDead` preserves).
     * So from the moment a lease is taken the live key and the key derivable
     * from the record disagree — and a claim that recomputed it would delete a
     * key that no longer exists while adding a second one, leaving the record
     * indexed twice and dispatched twice. That is the same double-run the lease
     * exists to close, re-entering through the expiry path.
     */
    private async drainRecordGuarded(record: ScheduleRecord, claimKey: string): Promise<void> {
        // Derived once: the horizon must be the same value in the key written
        // below and in every key deleted afterwards, and `Date.now()` advances
        // across the awaits in between.
        const leaseKey = SchedulerDO.indexKey(Date.now() + DISPATCH_LEASE_MS, record.id);

        try {
            // `alarm()` read this record before the drain began, and a record
            // queued behind the lanes waits out other records' dispatches — each
            // an outbound fetch with the input gate open. A `/cancel` landing in
            // that wait deletes the header, and dispatching the copy read earlier
            // would fire a job the caller was told is cancelled. Re-read it here;
            // a miss leaves only the claim key, which is dropped as dangling.
            //
            // Presence alone is not enough: after the cancel, `/schedule` may
            // have reused the id for a NEW job. That header is not this record,
            // so it is left alone with its own index entry, and the stale copy is
            // simply not dispatched. Nothing rewrites a due record's header
            // between `alarm()` reading it and this claim, so any difference
            // means a different job.
            const stored = await this.state.storage.get<ScheduleRecord>(`${HEADER_PREFIX}${record.id}`);

            if (stored === undefined) {
                await this.state.storage.delete(claimKey);

                return;
            }

            if (JSON.stringify(stored) !== JSON.stringify(record)) {
                return;
            }

            // A terminal record (dead-lettered or succeeded) must never be re-dispatched even when a
            // prior attempt died between writing the terminal row and deleting its pending keys.
            if (
                (await this.state.storage.get(`${DEAD_PREFIX}${record.id}`)) !== undefined ||
                (await this.state.storage.get(`${DONE_PREFIX}${record.id}`)) !== undefined
            ) {
                await this.state.storage.delete(claimKey);
                await this.state.storage.delete([`${RETRY_PREFIX}${record.id}`, ...SchedulerDO.pendingKeys(record)]).catch(() => {
                    // The terminal row already makes this record undispatchable; mark dirty so
                    // the recovery walk retries the dangling pending keys instead of going clean.
                    this.dirty = true;
                });

                return;
            }

            // A pause can land while this record waits behind other lanes'
            // dispatches. Leave its due-time claim untouched so resume fires it.
            if (await this.isPaused()) {
                return;
            }

            // Delete-then-put, in that order. The inverse would leave BOTH keys
            // if the delete failed, and a record indexed twice is dispatched
            // twice — the exact defect this lease exists to close. This order's
            // failure mode is the benign one: a record with no index at all,
            // which nothing has dispatched yet and which the catch below (or, if
            // that fails too, `reindexOrphanedRecords`) re-arms.
            await this.state.storage.delete(claimKey);
            await this.state.storage.put(leaseKey, record.id);
            // Only now is `leaseKey` the record's live index key. `removeRecord`
            // reads this so a `/cancel` landing mid-dispatch deletes the key that
            // EXISTS rather than one derived from `scheduledFor`.
            this.activeLeases.set(SchedulerDO.leaseOf(record), leaseKey);
            await this.drainRecord(record);
        } catch {
            try {
                // A job cancelled mid-attempt is terminal: drop the lease and
                // re-assert nothing, or the claim below would re-fire it.
                if (this.cancelledLeases.has(SchedulerDO.leaseOf(record))) {
                    await this.state.storage.delete(leaseKey);

                    return;
                }

                // `parkDead` writes `dead:<id>` and THEN clears the pending rows.
                // If that clear is what threw, the park is already durable and
                // re-asserting the claim would dispatch a job that has a terminal
                // dead-letter record — a duplicate run of a workflow or any other
                // non-idempotent job, which at-least-once does not license. Finish
                // the park's cleanup instead; the delete is idempotent, so a later
                // pass retries it if this one throws too.
                //
                // The lease goes FIRST, as its own op rather than folded into the
                // batch below: a park whose row-clear fails must not be left
                // holding an index entry that would fire the terminal job again at
                // the horizon. Dropping the lease leaves exactly the pre-lease
                // residue — an `id:`/`retry:` row with no index, inert until a
                // later pass clears it.
                if ((await this.state.storage.get(`${DEAD_PREFIX}${record.id}`)) !== undefined) {
                    await this.state.storage.delete(leaseKey);
                    await this.state.storage.delete([`${RETRY_PREFIX}${record.id}`, ...SchedulerDO.pendingKeys(record)]);

                    return;
                }

                // Nothing was dispatched, so there is no in-flight attempt for the
                // lease to protect: re-assert the due-time claim and drop it, which
                // restores exactly the pre-lease recovery timing (the next alarm).
                await this.state.storage.put(claimKey, record.id);
                await this.state.storage.delete(leaseKey);
            } catch {
                // The infra is failing hard enough that even the recovery throws.
                // Swallow so the remaining due records still drain and
                // rescheduleAlarm() still runs. Whichever of the two keys survived
                // keeps the job recoverable — at worst it re-fires at the lease
                // horizon instead of immediately. If neither survived, only the
                // orphan walk finds it, so keep the next instance from skipping it.
                this.dirty = true;
            }

            return;
        } finally {
            // Cleared before the release below rather than after it, which leaves
            // one storage op during which a `/cancel` cannot see the lease. That
            // window is benign by construction: the attempt has already settled,
            // so either the header is gone (a successful dispatch — `handleCancel`
            // finds nothing to remove) or the record has been rewritten at its own
            // retry/backpressure key, which `removeRecord` then derives correctly
            // from the record it just read.
            this.activeLeases.delete(SchedulerDO.leaseOf(record));
            this.cancelledLeases.delete(SchedulerDO.leaseOf(record));
        }

        try {
            await this.state.storage.delete(leaseKey);
        } catch {
            // The attempt settled but its lease outlived it. After a successful
            // dispatch the `id:` header is already gone, so the surviving entry
            // is a dangling index row `alarm()` deletes on sight rather than
            // firing. After a retry/backpressure re-arm the header DOES survive,
            // so the record is briefly indexed twice — `alarm()` reconciles that
            // by dropping the extra due entry rather than draining both.
        }
    }

    /**
     * Process one due (already index-claimed) record within an alarm drain:
     * apply the workpool concurrency gate, dispatch, and settle the result.
     * A saturated pool re-arms the job (backpressure, no attempt charged); a
     * free slot is reserved durably before dispatch and released immediately if
     * the kick fails (success holds it until the runtime reports completion, and
     * an in-progress decline holds it for the attempt still running).
     * Success clears the `id:`/`retry:` rows; failure routes to
     * {@link recordRetry}. Pool state is read FRESH from storage per record (see
     * {@link reservePoolSlot}) and never held across the dispatch() await, so a
     * concurrent /complete landing mid-dispatch can't be clobbered.
     * Once a kick succeeds, post-dispatch cleanup (clearing the `id:`/`retry:`
     * rows) is swallowed rather than allowed to throw, so a successful dispatch
     * NEVER propagates an error to {@link drainRecordGuarded}: every throw that
     * escapes comes from the pre-dispatch or failed-dispatch paths, where the job
     * is still re-fireable and the guard safely re-claims the time index.
     * @returns `true` only when the record was successfully dispatched (a 2xx
     * kick); `false` on pool backpressure or a failed dispatch (the job is still
     * re-fireable — already re-armed here). The value is informational (the guard
     * branches on throw/no-throw, not on this boolean).
     */
    private async drainRecord(record: ScheduleRecord): Promise<boolean> {
        const reserved = await this.reservePoolSlot(record);

        if (reserved === false) {
            // Pool at capacity — re-armed by reservePoolSlot(); skip dispatch.
            return false;
        }

        const outcome = await this.dispatch(record, reserved.attempt);
        const ok = outcome === true;
        const poolName = record.pool;
        const now = Date.now();
        const { attempt, reenteredFrom } = reserved;

        if (poolName !== undefined && outcome !== false) {
            // A kick that went through: this attempt's /complete frees its share (the receiver sends
            // it before answering, so it may be gone already), and an attempt before it keeps its own
            // until it completes or goes silent, since past the shard's claim ceiling a re-delivery
            // runs beside a handler still going. Or a decline for an attempt still running, whose
            // claim, and so the attempt, the shard ends within the ceiling from now: the shares held
            // are counted from now. A declined re-fire started nothing and gives up its own share, and
            // the slot goes if the attempt before it settled meanwhile. A declined first dispatch
            // keeps its share standing in for the attempt the shard says is running, whose token
            // this slot never had: the ceiling frees it.
            // Swallowed: a kicked job must never re-fire, and a throw from here would re-claim it.
            // Unmarked, the slot is still held by its owner, which is the safe side.
            await this.updateSlot(poolName, record, (slot) => {
                if (outcome === true) {
                    return { ...slot, kicked: true };
                }

                const attempts = slot.attempts.flatMap((share) => (share.token === attempt && reenteredFrom !== undefined ? [] : [{ ...share, at: now }]));

                return attempts.length === 0 ? undefined : { ...slot, attempts, kicked: true };
            }).catch((error: unknown) => {
                // eslint-disable-next-line no-console -- no logger is injected into SchedulerDO; a slot left unmarked cannot be freed by `/pool/release { id }`
                console.warn(`@lunora/scheduler: job "${record.id}" kept its slot in pool "${poolName}" unmarked`, error);
            });
        } else if (poolName !== undefined) {
            // The kick failed and started nothing: this attempt's share goes, and a re-fire puts back
            // the mark the slot had. The earlier attempts' shares keep their own starts and renewals.
            await this.updateSlot(poolName, record, (slot) => {
                const attempts = slot.attempts.filter((share) => share.token !== attempt);

                return attempts.length === 0 ? undefined : { ...slot, ...reenteredFrom, attempts };
            });
        }

        // Cancelled mid-attempt: `/cancel` already removed this job's rows, and
        // the id may since belong to a NEW job whose header the cleanup below
        // would delete. Leave the rows alone — except that a kick which went
        // through RAN the job, so its `canceled` outcome is corrected.
        if (this.cancelledLeases.has(SchedulerDO.leaseOf(record))) {
            if (ok) {
                await this.correctCanceledToSucceeded(record).catch(() => undefined);
            }

            return ok;
        }

        if (ok) {
            const completedAt = Date.now();

            try {
                await this.writeTerminal(record, "succeeded", completedAt);
            } catch {
                // History only: the job ran, and nothing here may make it re-fire.
                // Leave the row for the next instance's orphan walk to restore, and
                // keep that walk from re-indexing the job's leftover header.
                this.dirty = true;
                await this.state.storage
                    .put<TerminalRecord>(`${REPAIR_PREFIX}${record.id}`, { ...record, completedAt, state: "succeeded" })
                    .catch(() => undefined);
            }

            // The job was kicked (2xx). It must never re-fire, so the time-index
            // claim stays deleted regardless of what happens next. Clear the
            // header + retry rows in one batched delete; if THAT throws (a
            // transient storage blip), the only fallout is a lingering `id:` row
            // — harmless and idempotent to re-clear on a later pass. Swallow it
            // so the caller never re-claims the index and double-dispatches an
            // already-run job.
            try {
                await this.state.storage.delete([...SchedulerDO.pendingKeys(record), `${RETRY_PREFIX}${record.id}`]);
            } catch {
                // Lingering header only — never re-fire a dispatched job. Once its
                // lease is dropped it is unindexed, which the next instance's
                // orphan walk is what reconciles; see `dirty`.
                this.dirty = true;
            }

            return true;
        }

        // Dispatch failed (or the pool kick was released): re-arm for retry. A
        // throw here propagates to the caller, which re-claims the time index so
        // the job stays re-fireable (at-least-once).
        await this.recordRetry(record, outcome === "in-progress");

        return false;
    }

    /**
     * Concurrency gate for a pooled record. Returns `false` (and re-arms the
     * job via {@link requeuePooled}) when the pool is at `maxConcurrency`;
     * otherwise the token naming this attempt's share of the slot, plus `reenteredFrom` (the kick
     * mark the slot had) when the record already holds a slot an earlier attempt kept. Non-pooled
     * records get `{}` without touching any pool state.
     *
     * The pool row is read FRESH from storage on every call — never cached
     * across the drain — and the read-modify-write runs under
     * the pool lock (`withPoolLock`). Both halves are load-bearing. Freshness is what
     * keeps a concurrent `/complete` landing during a dispatch from being
     * clobbered by a stale in-memory copy (which would hold a freed slot until the
     * claim ceiling). The lock is what
     * keeps two drain lanes from both reading the same pre-reservation row and
     * both believing a slot was free — without it the pool oversubscribes past
     * `maxConcurrency` and one holder is dropped from `slots`.
     */
    private async reservePoolSlot(record: ScheduleRecord): Promise<false | { attempt?: string; reenteredFrom?: Pick<PoolSlot, "kicked"> }> {
        const poolName = record.pool;

        if (poolName === undefined) {
            return {};
        }

        const reserved = await this.withPoolLock(async (): Promise<false | { attempt: string; reenteredFrom?: Pick<PoolSlot, "kicked"> }> => {
            const pool = await this.loadPool(poolName);
            const owner = SchedulerDO.dedupKey(record);
            const now = Date.now();
            const attempt = crypto.randomUUID();
            const held = pool.slots.find((slot) => SchedulerDO.holds(slot, record.id, owner));

            // Re-entry before the cap: a record still holding its slot (an earlier attempt was
            // declined in-progress or lost with its instance, and that slot is kept until the
            // attempt settles) counts against the cap itself, so checking the cap first would
            // backpressure its own re-fire forever. By owner and id: a new job under a reused id, or
            // another job sharing a fixed key, is another scheduling and queues for a slot of its own.
            if (held !== undefined) {
                // A share of its own while this re-fire is in flight, and the slot unmarked, so the
                // operator's `/pool/release { id }` leaves it to this dispatch; drainRecord() marks
                // it again once the kick reached the origin, or puts the mark back if it failed.
                const refired: PoolSlot = { attempts: [...held.attempts, { at: now, token: attempt }], id: held.id, owner: held.owner };

                await this.savePool(poolName, { ...pool, slots: pool.slots.map((slot) => (slot === held ? refired : slot)) });

                return { attempt, reenteredFrom: held.kicked === true ? { kicked: true } : {} };
            }

            if (pool.slots.length >= pool.maxConcurrency) {
                return false;
            }

            // Reserve a slot durably BEFORE dispatching so neither a concurrent
            // alarm nor a sibling lane in this same pass can oversubscribe the
            // pool.
            const slots = [...pool.slots, { attempts: [{ at: now, token: attempt }], id: record.id, owner }];

            await this.savePool(poolName, { ...pool, inFlight: slots.length, slots });

            return { attempt };
        });

        if (reserved === false) {
            // Backpressure, not failure: re-arm outside the lock — it writes only
            // this record's own rows, so holding the pool lock for it would stall
            // every other lane's reservation for nothing.
            await this.requeuePooled(record);
        }

        return reserved;
    }

    /**
     * Accept a hibernatable live subscription to the job list. The scheduler has
     * exactly one subscription shape (the whole list), so there's no per-socket
     * registry or dependency tracking — every accepted socket gets the full list
     * on connect and on every change. The worker is responsible for gating the
     * upgrade behind the admin token before it reaches here.
     */
    private async handleWebSocketUpgrade(): Promise<Response> {
        if (this.state.acceptWebSocket === undefined) {
            return SchedulerDO.error(501, "WS_UNSUPPORTED", "WebSocket subscriptions are not supported in this runtime");
        }

        const pair = new WebSocketPair();
        const client = pair[0];
        const server = pair[1];

        this.state.acceptWebSocket(server);
        // Seed the new subscriber with the current (bounded) list so its first
        // value arrives over the same channel as later changes, in the same
        // `{ records, truncated }` shape `broadcastChange()` and `/list` use.
        server.send(await this.jobsMessage());

        // eslint-disable-next-line unicorn/no-null -- a 101 WebSocket-upgrade Response must have a null body
        return new Response(null, { status: 101, webSocket: client });
    }

    /**
     * Re-list the jobs (bounded — see {@link listPage}) and push them to
     * every connected subscriber. Called after any change (schedule / cancel /
     * alarm-fire) so live studios reflect it immediately. A no-op when the
     * runtime doesn't support hibernated sockets.
     */
    private async broadcastChange(): Promise<void> {
        const sockets = this.state.getWebSockets?.();

        if (sockets === undefined || sockets.length === 0) {
            return;
        }

        const message = await this.jobsMessage();

        for (const socket of sockets) {
            try {
                socket.send(message);
            } catch {
                /* a closing socket — the runtime will clean it up on close */
            }
        }
    }

    /** The `/ws` push: the first page of pending jobs as readers see them. */
    private async jobsMessage(): Promise<string> {
        const { records, truncated } = await this.listPage(HEADER_PREFIX, DEFAULT_LIST_LIMIT);

        return JSON.stringify({ records: records.map((record) => readerView(record)), truncated, type: "jobs" });
    }

    /**
     * One bounded page of the rows under `prefix`, in key order, plus the
     * `cursor` a caller resumes from (the last key of the page) when `truncated`.
     * Lists `limit + 1` and slices back down so both facts are known without a
     * second round-trip.
     *
     * Shared by `/list` (pending headers) and `/dead` (dead-letter records) so
     * NEITHER can materialize an unbounded set into one JSON response: nothing
     * prunes `dead:`, so a workpool with a broken origin parks thousands of rows
     * and the studio's only view of them — and only way to requeue them — would
     * fail exactly when it is needed.
     */
    private async listPage(prefix: string, limit: number, startAfter?: string): Promise<{ cursor?: string; records: ScheduleRecord[]; truncated: boolean }> {
        const entries = await this.state.storage.list<ScheduleRecord>({
            limit: limit + 1,
            prefix,
            ...(startAfter === undefined ? {} : { startAfter }),
        });
        const keys = [...entries.keys()];
        const records = [...entries.values()];
        const truncated = records.length > limit;

        if (!truncated) {
            return { records, truncated };
        }

        return { cursor: keys[limit - 1], records: records.slice(0, limit), truncated };
    }

    /**
     * Page through every row under `prefix` exactly once with bounded per-page
     * memory (a `limit`+`startAfter` cursor loop), invoking `visit` for each.
     * Unlike {@link listPage}, which intentionally truncates for the studio's
     * live view, `/status` and `/pool` need EXACT counts — this walks the full
     * set, but never materializes more than one page at a time.
     */
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- T types the stored rows for the caller and is forwarded to `storage.list`; without it every visitor casts.
    private async forEachPage<T>(prefix: string, visit: (value: T, key: string) => void, pageSize: number = DEFAULT_LIST_LIMIT): Promise<void> {
        let startAfter: string | undefined;

        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- each page's cursor (startAfter) depends on the previous page's last key, so the pages are inherently sequential
            const page = await this.state.storage.list<T>(startAfter === undefined ? { limit: pageSize, prefix } : { limit: pageSize, prefix, startAfter });

            if (page.size === 0) {
                break;
            }

            for (const [key, value] of page.entries()) {
                visit(value, key);
            }

            const keys = [...page.keys()];

            startAfter = keys.at(-1);

            if (page.size < pageSize) {
                break;
            }
        }
    }

    /**
     * HMAC-SHA-256 sign a dispatch with `env.LUNORA_SCHEDULER_SECRET`, returning a
     * base64url signature, or `undefined` when no secret is configured. The signed
     * string is the shared `schedulerDispatchCanonical`, which the receiver rebuilds
     * from the body, the timestamp and the forwarded identity headers.
     */
    private async signDispatch(body: string, timestamp: number): Promise<string | undefined> {
        const secret = typeof this.env.LUNORA_SCHEDULER_SECRET === "string" ? this.env.LUNORA_SCHEDULER_SECRET : undefined;

        // A blank secret is a key anyone can guess, so it signs nothing and the bearer token is sent instead.
        if (!secret || secret.trim().length === 0) {
            return undefined;
        }

        // The shared signer memoizes the imported key per secret: importing it
        // costs as much as the signature itself, and this runs on every dispatch.
        return signSchedulerDispatch(secret, { body, timestamp });
    }

    /**
     * Move a failed record into the retry pipeline with configurable backoff.
     * The retry budget/backoff comes from the record's {@link RetryPolicy}
     * (falling back to the DO defaults); on exhaustion the record is parked
     * under a `dead:` key for manual inspection.
     *
     * **A `DISPATCH_IN_PROGRESS` decline (`inProgress`) is not charged.** It
     * means the record's first attempt is still running on the shard, not that
     * anything failed; charging it would spend the budget while that attempt is
     * doing the work, and if it then failed the job would dead-letter having
     * run once. It still re-arms at the backoff of the NEXT charged attempt, at
     * least {@link RETRY_BASE_DELAY_MS} apart — nothing else rate-limits an
     * uncharged retry, and polling a running attempt faster gains nothing.
     *
     * It is bounded, not forever, only because the shard's claim is: a claim
     * older than the shard's fifteen-minute ceiling is treated as stale and the
     * next delivery runs (and is charged as usual if it fails). A handler that
     * hangs therefore costs at most that long in declines before the ordinary
     * budget applies again. Without that ceiling, not charging would let one hung
     * handler keep its record retrying and never dead-letter.
     *
     * A {@link RetryPolicy.forever} record never parks on its budget. Its
     * attempt count saturates at `Number.MAX_SAFE_INTEGER` so the stored count
     * and the backoff exponent stay finite; the delay ceiling in
     * {@link SchedulerDO.resolveRetry} is what keeps the backoff indexable.
     */
    private async recordRetry(record: ScheduleRecord, inProgress = false): Promise<void> {
        // Cancelled mid-attempt: neither re-arm nor dead-letter a job the caller
        // was told is gone. See `cancelledLeases`.
        if (this.cancelledLeases.has(SchedulerDO.leaseOf(record))) {
            return;
        }

        const { backoff, baseMs, forever, maxAttempts, maxMs } = SchedulerDO.resolveRetry(record);
        const previous = record.attempts ?? 0;
        const attempts = Math.min(Number.MAX_SAFE_INTEGER, previous + (inProgress ? 0 : 1));
        const step = Math.min(Number.MAX_SAFE_INTEGER, previous + 1);
        const rawDelay = backoff === "linear" ? baseMs * step : baseMs * 2 ** (step - 1);
        const cappedDelay = maxMs === undefined ? rawDelay : Math.min(rawDelay, maxMs);
        const delayMs = inProgress ? Math.max(cappedDelay, RETRY_BASE_DELAY_MS) : cappedDelay;
        // Round: `baseMs`/`maxMs` are only validated as finite and non-negative,
        // so a fractional one (0.5) yields a fractional instant whose `String()`
        // carries a '.' and therefore does NOT pad to TIME_PAD digits — the key
        // then sorts outside alarm()'s end bound and the job is stranded from the
        // very first retry.
        const nextScheduledFor = Math.round(Date.now() + delayMs);

        if (!forever && attempts > maxAttempts) {
            await this.parkDead(record, attempts, `after ${String(attempts)} attempts`);

            return;
        }

        // A forever job never reaches `parkDead`, the only other line a failing job
        // logs, so say it once where a default job would have parked.
        if (forever && !inProgress && attempts === maxAttempts + 1) {
            // eslint-disable-next-line no-console -- no logger is injected into SchedulerDO; emit via console so the host captures it
            console.warn(
                `@lunora/scheduler: job "${record.id}" (${record.functionPath ?? record.workflow ?? "unknown"}) has failed ${String(attempts)} attempts and keeps retrying (retry.forever)`,
            );
        }

        if (!isIndexableTime(nextScheduledFor)) {
            // The backoff ladder ran past the largest instant the `t:` index can
            // represent (see isIndexableTime). Writing the key anyway is strictly
            // worse than parking: the job would be invisible to every later alarm
            // AND could pin the alarm in the past. A retry that cannot be
            // scheduled is a job that will never run, and the dead-letter is
            // exactly the surface for that — `/dead/retry` re-arms it for now,
            // which is the only sane recovery anyway.
            await this.parkDead(record, attempts, `at attempt ${String(attempts)}: the retry backoff exceeded the largest schedulable time`);

            return;
        }

        const retryRecord: ScheduleRecord = {
            ...record,
            attempts,
            firstDueAt: undefined,
            scheduledFor: nextScheduledFor,
        };

        // Re-arm via the standard time index so the alarm fires at the right
        // moment. One multi-key put, so a `/cancel` cannot land between the rows
        // and leave half a job behind.
        await this.state.storage.put<ScheduleRecord | string>({
            ...SchedulerDO.pendingRows(retryRecord),
            [`${RETRY_PREFIX}${record.id}`]: retryRecord,
            [SchedulerDO.indexKey(nextScheduledFor, record.id)]: record.id,
        });
    }

    /**
     * Terminal park into the dead-letter (`dead:`) prefix, with `reason` naming
     * why in the emitted warning. Shared by the two ways a retry ends for good:
     * an exhausted attempt budget, and a backoff that ran past the largest
     * schedulable time (see {@link isIndexableTime}).
     */
    private async parkDead(record: ScheduleRecord, attempts: number, reason: string): Promise<void> {
        // A slot this job still holds is left alone: the attempt holding it may still be running,
        // and its /complete or the claim ceiling (`SlotShare.at`) frees it.
        const completedAt = Date.now();

        // Indexed in `dt:` like any other outcome, so `/history` lists the failure
        // from the moment it is parked rather than only after a purge.
        await this.state.storage.put<DeadRecord | string>({
            [`${DEAD_PREFIX}${record.id}`]: { ...record, attempts, completedAt, error: `dead-lettered ${reason}` } satisfies DeadRecord,
            [SchedulerDO.terminalIndexKey(completedAt, record.id)]: record.id,
        });
        // Park is terminal; clear the pending retry row AND the live header row
        // in one batched delete. Leaving `id:<id>` behind would keep the dead job
        // visible in `/list` (and the studio) as a scheduled job
        // that can never fire — only the `dead:` record should survive.
        await this.state.storage.delete([`${RETRY_PREFIX}${record.id}`, ...SchedulerDO.pendingKeys(record)]);

        // eslint-disable-next-line no-console -- no logger is injected into SchedulerDO; emit via console so the host captures dead-letter parks
        console.warn(`@lunora/scheduler: job "${record.id}" (${record.functionPath ?? record.workflow ?? "unknown"}) parked in dead-letter ${reason}`);
    }

    /** Rewrite `record`'s slot under the pool lock (`undefined` frees it); a no-op when it holds none. */
    private async updateSlot(poolName: string, record: ScheduleRecord, change: (slot: PoolSlot) => PoolSlot | undefined): Promise<void> {
        const owner = SchedulerDO.dedupKey(record);

        await this.withPoolLock(async () => {
            const pool = await this.loadPool(poolName);

            if (!pool.slots.some((slot) => SchedulerDO.holds(slot, record.id, owner))) {
                return;
            }

            const slots = pool.slots.flatMap((slot) => {
                if (!SchedulerDO.holds(slot, record.id, owner)) {
                    return [slot];
                }

                const next = change(slot);

                return next === undefined ? [] : [next];
            });

            await this.savePool(poolName, { ...pool, inFlight: slots.length, slots });
        });
    }

    /** Read the durable `pool:<name>` row, defaulting to a fresh empty pool. */
    private async loadPool(name: string, maxConcurrencyHint?: number): Promise<PoolState> {
        return SchedulerDO.poolFromRow(await this.state.storage.get<PoolState>(`${POOL_PREFIX}${name}`), Date.now(), maxConcurrencyHint);
    }

    private async savePool(name: string, pool: PoolState): Promise<void> {
        await this.state.storage.put(`${POOL_PREFIX}${name}`, pool);
    }

    /**
     * Re-arm a pooled job that couldn't run because its pool was at capacity.
     * No attempt is charged (this is backpressure, not a failure): the job is
     * pushed `POOL_BACKPRESSURE_DELAY_MS` into the future so a later alarm
     * drains it once a slot frees, keeping its `id:` header and retry policy.
     */
    private async requeuePooled(record: ScheduleRecord): Promise<void> {
        // Cancelled while its lease was held: nothing to re-arm. See `cancelledLeases`.
        if (this.cancelledLeases.has(SchedulerDO.leaseOf(record))) {
            return;
        }

        const nextScheduledFor = Date.now() + POOL_BACKPRESSURE_DELAY_MS;
        const requeued: ScheduleRecord = { ...record, firstDueAt: record.firstDueAt ?? record.scheduledFor, scheduledFor: nextScheduledFor };

        await this.state.storage.put<ScheduleRecord | string>({
            ...SchedulerDO.pendingRows(requeued),
            [SchedulerDO.indexKey(nextScheduledFor, record.id)]: record.id,
        });
    }

    /**
     * Release a pool slot when the runtime reports an action finished. This is
     * the durable-semaphore decrement: dispatch() only KICKS the action and
     * holds the slot; the runtime calls back here (`POST /complete { pool, id, dedupKey }`) once
     * the action settles, freeing the slot for the next queued job. Idempotent
     * and safe if the job/pool is already gone.
     */
    private async handleComplete(request: Request): Promise<Response> {
        const body = (await request.json().catch(() => undefined)) as { attempt?: string; dedupKey?: string; id?: string; pool?: string } | undefined;
        const poolName = typeof body?.pool === "string" && body.pool.length > 0 ? body.pool : undefined;
        const owner = typeof body?.dedupKey === "string" && body.dedupKey.length > 0 ? body.dedupKey : undefined;
        const jobId = typeof body?.id === "string" && body.id.length > 0 ? body.id : undefined;
        const attempt = typeof body?.attempt === "string" && body.attempt.length > 0 ? body.attempt : undefined;

        if (poolName === undefined) {
            return SchedulerDO.error(400, "INVALID_INPUT", "pool is required");
        }

        // Under the pool lock: this read-modify-write races the concurrent drain
        // lanes, which reserve and release the same row while their dispatches
        // are in flight (the input gate is open across an outbound fetch, so a
        // `/complete` genuinely does land mid-drain). See `withPoolLock`.
        const next = await this.withPoolLock(async () => {
            const pool = await this.loadPool(poolName);

            // The runtime names the owner, so a re-delivered completion, or one for an earlier job
            // under a reused id, frees nothing of anyone else's.
            const released = owner === undefined ? SchedulerDO.releaseUnowned(pool, jobId) : SchedulerDO.releaseOwner(pool, owner, jobId, attempt);

            await this.savePool(poolName, released);

            return released;
        });

        // A freed slot means a queued job can now run; pull the alarm forward so
        // the drain happens promptly instead of waiting for the backpressure tick.
        await this.armAlarmIfEarlier(Date.now());

        return SchedulerDO.json({ inFlight: next.inFlight });
    }

    /**
     * `POST /pool/renew { pool, id, dedupKey, attempt }` — a pooled attempt still running says so,
     * which restarts its share's {@link DISPATCH_LEASE_MS} window. The runtime sends it while the
     * handler runs (see `keepPoolSlotAlive` in `@lunora/runtime`), so a job outliving the ceiling
     * keeps its slot; one whose isolate died stops renewing and its slot goes at the ceiling.
     *
     * Only a share the slot still lists can renew it: a lapsed slot may already be counted free, and
     * reviving it would put the pool past its cap.
     */
    private async handlePoolRenew(request: Request): Promise<Response> {
        const body = (await request.json().catch(() => undefined)) as { attempt?: unknown; dedupKey?: unknown; id?: unknown; pool?: unknown } | undefined;
        const text = (value: unknown): string | undefined => (typeof value === "string" && value.length > 0 ? value : undefined);
        const attempt = text(body?.attempt);
        const owner = text(body?.dedupKey);
        const jobId = text(body?.id);
        const poolName = text(body?.pool);

        if (attempt === undefined || owner === undefined || jobId === undefined || poolName === undefined) {
            return SchedulerDO.error(400, "INVALID_INPUT", "pool, id, dedupKey and attempt are required");
        }

        const renewed = await this.withPoolLock(async () => {
            const pool = await this.loadPool(poolName);
            const held = pool.slots.find((slot) => SchedulerDO.holds(slot, jobId, owner) && slot.attempts.some((share) => share.token === attempt));

            if (held === undefined) {
                return false;
            }

            const now = Date.now();
            const renewedSlot = { ...held, attempts: held.attempts.map((share) => (share.token === attempt ? { ...share, at: now } : share)) };

            await this.savePool(poolName, { ...pool, slots: pool.slots.map((slot) => (slot === held ? renewedSlot : slot)) });

            return true;
        });

        return SchedulerDO.json({ renewed });
    }

    /** `GET /pool?name=` — inspect a pool's slot usage + queued count. */
    private async handlePoolStatus(url: URL): Promise<Response> {
        const name = url.searchParams.get("name");

        if (name === null || name.length === 0) {
            return SchedulerDO.error(400, "INVALID_INPUT", "name is required");
        }

        const pool = await this.loadPool(name);
        let queued = 0;

        // Exact count over this pool's own `pq:` rows only — O(this pool's
        // backlog), not O(every pending job) — through the bounded cursor loop.
        await this.forEachPage<string>(poolQueuePrefix(name), () => {
            queued += 1;
        });

        return SchedulerDO.json({ inFlight: pool.inFlight, maxConcurrency: pool.maxConcurrency, queued });
    }

    /**
     * `GET /status` — the app-level backlog signal that powers the studio's
     * SLO view. Enumerates every durable `pool:<name>` row for its `inFlight`/
     * `maxConcurrency` semaphore, counts the pending (not-yet-dispatched) jobs
     * routed to each pool from its `pq:` rows, and rolls those up into app-wide
     * `backlog` (sum of `queued`) and `inFlight` (sum of held slots) totals.
     *
     * Pools that have rows but no queued jobs still appear (with `queued: 0`) so
     * a saturated-but-idle pool stays visible; a pool that only ever existed as
     * queued jobs without a persisted row is unreachable here (the schedule path
     * always writes a `pool:<name>` row before the job's header), so a single
     * scan over `pool:` plus a cursor loop over `pq:` is sufficient.
     */
    private async handleStatus(): Promise<Response> {
        // Count pending jobs per pool from its `pq:` rows, not every header.
        const queuedByPool = new Map<string, number>();

        await this.forEachPage<string>(POOL_QUEUE_PREFIX, (_recordId, key) => {
            const name = decodePoolName(key.slice(POOL_QUEUE_PREFIX.length, key.indexOf(":", POOL_QUEUE_PREFIX.length)));

            queuedByPool.set(name, (queuedByPool.get(name) ?? 0) + 1);
        });

        const pools: SchedulerPoolStatus[] = [];
        let backlog = 0;
        let inFlight = 0;

        // Pool rows go through the SAME bounded cursor loop as the headers. One
        // row per pool name is small in every app anyone has written, but the
        // names come from user code and nothing caps how many there are, so this
        // file has exactly one convention and no unlimited list() left in it.
        await this.forEachPage<PoolState>(POOL_PREFIX, (pool, key) => {
            const name = key.slice(POOL_PREFIX.length);
            // Read as the alarm path reads it, so an old-shape row counts the same here.
            const slots = SchedulerDO.poolFromRow(pool, Date.now()).inFlight;
            const queued = queuedByPool.get(name) ?? 0;

            pools.push({ inFlight: slots, maxConcurrency: pool.maxConcurrency, name, queued });
            backlog += queued;
            inFlight += slots;
        });

        const status: SchedulerStatus = { backlog, inFlight, pools };

        return SchedulerDO.json(status);
    }

    /**
     * Persist (or refresh) a pool's concurrency cap, so the alarm-time gate has
     * a durable `maxConcurrency` even after the enqueuing client is gone.
     */
    private async persistPoolCap(pool: string, requestedMaxConcurrency: number | undefined): Promise<void> {
        // Under the pool lock, or this write puts back a slot a drain lane changed since the read.
        await this.withPoolLock(async () => {
            const current = await this.loadPool(pool, requestedMaxConcurrency);

            // Spread, so refreshing the cap on a new enqueue keeps the held slots.
            await this.savePool(pool, { ...current, maxConcurrency: SchedulerDO.normalizeConcurrency(requestedMaxConcurrency, current.maxConcurrency) });
        });
    }

    /**
     * The `409` a caller-supplied id earns when something durable already holds
     * it, or `undefined` when the id is free.
     *
     * A pending header is the obvious half: `put` on `id:<id>` overwrites, but
     * the `t:` index is keyed by TIME as well as id, so the OLD entry survives.
     * The drain then dispatches the NEW record at the OLD time and deletes the
     * entry it should have fired at — the job runs early and never runs again.
     * Refused rather than made a replace: `RunOptions.id` exists so a deferred
     * schedule can name its own job, and silently retiming someone else's is the
     * worse failure.
     *
     * The `dead:` row holds the id too, and for a worse reason. A dead record
     * keeps NO `id:` header, so a pending-only check leaves the id apparently
     * free — and a later `/dead/retry` writes the revived corpse straight over
     * the new job's header and adds a SECOND time index under the same id. The
     * new job is gone and the dead one fires in its place. Recovering a dead job
     * is an operator action taken minutes or days after the schedule, so nothing
     * at schedule time would ever have surfaced the collision.
     */
    private async idConflict(id: string): Promise<Response | undefined> {
        if ((await this.state.storage.get<ScheduleRecord>(`${HEADER_PREFIX}${id}`)) !== undefined) {
            return SchedulerDO.error(
                409,
                "DUPLICATE_SCHEDULE_ID",
                `a job with id "${id}" is already scheduled — cancel it first, or schedule under a different id`,
            );
        }

        if ((await this.state.storage.get<ScheduleRecord>(`${DEAD_PREFIX}${id}`)) !== undefined) {
            return SchedulerDO.error(
                409,
                "DUPLICATE_SCHEDULE_ID",
                `id "${id}" is held by a dead-letter record — retry or cancel it (POST /dead/retry, POST /dead/cancel) first, or schedule under a different id`,
            );
        }

        return undefined;
    }

    /**
     * The id the record is stored under, or the `Response` refusing it.
     *
     * A caller id that is not a safe key segment is refused with a `400` rather
     * than minted over: `RunOptions.id` is not an idempotency key, so swapping an
     * invalid one for a random id made two calls naming it schedule two jobs
     * where the second should have answered `409`.
     *
     * Only an id the CALLER chose can collide — a minted one is 96 random bits —
     * so {@link idConflict} costs two `get`s on the deferred path and nothing on
     * the ordinary one.
     */
    private async resolveId(requested: unknown): Promise<Response | string> {
        let id: string;

        try {
            id = resolveScheduleId(requested);
        } catch (error: unknown) {
            return SchedulerDO.error(400, "INVALID_SCHEDULE_ID", error instanceof Error ? error.message : "invalid `id`");
        }

        if (requested === undefined) {
            return id;
        }

        return (await this.idConflict(id)) ?? id;
    }

    private async handleSchedule(request: Request): Promise<Response> {
        const body = (await request.json().catch(() => undefined)) as ScheduleRequestBody | undefined;
        const target = SchedulerDO.resolveScheduleTarget(body);

        if (!body || target === undefined) {
            return SchedulerDO.error(400, "INVALID_INPUT", "functionPath or workflow is required");
        }

        const { functionPath, workflow } = target;

        // Reject NaN, +/-Infinity and non-positive timestamps. A finite
        // positive number is a precondition for the time-index padding to
        // sort correctly.
        //
        // Cap at MAX_SCHEDULED_FOR_MS (the largest value that still pads to
        // TIME_PAD digits) and require an integer: a value wider than the pad
        // would zero-pad to a longer key that mis-sorts against shorter ones,
        // and for values >= 1e21 `String()` switches to exponential notation
        // ('1e+21'), which additionally breaks the `Number.parseInt()` recovery
        // in alarm()/rescheduleAlarm() (it stops at the 'e').
        if (typeof body.scheduledFor !== "number" || !isIndexableTime(body.scheduledFor)) {
            return SchedulerDO.error(400, "INVALID_INPUT", "scheduledFor must be a positive integer epoch-millisecond number no greater than 999999999999999");
        }

        // Dispatch target lives only in env — the schedule request has no field
        // for one, and a caller-supplied one would be an SSRF vector. Refuse
        // schedules if the env hasn't been configured: the job would be unfireable.
        if (typeof this.env.LUNORA_ORIGIN_URL !== "string" || this.env.LUNORA_ORIGIN_URL.length === 0) {
            return SchedulerDO.error(500, "ORIGIN_NOT_CONFIGURED", "LUNORA_ORIGIN_URL env binding must be set on the SchedulerDO");
        }

        // The receiver refuses an unsigned dispatch, so with neither credential every job would fire into a 403
        // and retry to the dead-letter. `lunora dev` scaffolds LUNORA_ADMIN_TOKEN into `.dev.vars`, so local runs pass.
        if (!hasDispatchCredential(this.env)) {
            return SchedulerDO.error(
                500,
                "SCHEDULER_AUTH_NOT_CONFIGURED",
                "LUNORA_SCHEDULER_SECRET or LUNORA_ADMIN_TOKEN env binding must be set on the SchedulerDO (an admin token with no leading or trailing whitespace), or its dispatches are unsigned and the receiver rejects every job with 403",
            );
        }

        const pool = optionalName(body.pool);

        const instanceName = optionalName(body.instanceName);
        const retry = SchedulerDO.normalizeRetry(body.retry);

        const dedup = SchedulerDO.dedupFields(body);

        if (dedup instanceof Response) {
            return dedup;
        }

        const resolved = await this.resolveId(body.id);

        if (resolved instanceof Response) {
            return resolved;
        }

        const id = resolved;

        if (pool !== undefined) {
            await this.persistPoolCap(pool, body.maxConcurrency);
        }

        // A caller-chosen id is free again once its job finished, but `/get`
        // reads the terminal row first — a reused id would keep answering the
        // OLD job's outcome. Its `dt:` entry is left for the sweep, which checks
        // the row it points at before deleting it.
        // Dropped in the same synchronous run as the replacement's write below, which
        // Durable Object storage commits together or not at all: a failed write must
        // not also cost the old outcome.
        const dropOutcome = body.id === undefined ? undefined : this.state.storage.delete([`${DONE_PREFIX}${id}`, `${REPAIR_PREFIX}${id}`]);

        const record: ScheduleRecord = {
            // body is parsed from an untrusted request; args may be absent at runtime
            // despite the type, so the ?? fallback is a real guard.
            // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- parsed wire data can omit args
            args: body.args ?? {},
            // Fixed here, once per scheduling, and carried by every retry; random rather than
            // derived from the clock, so a reused id never meets its previous job's key however
            // close together the two are scheduled, or whether this instance was recreated between.
            dedupKey: dedup.dedupKey ?? `${id}-${crypto.randomUUID().replaceAll("-", "")}`,
            ...(dedup.dedupScope === undefined ? {} : { dedupScope: dedup.dedupScope }),
            enqueuedAt: Date.now(),
            id,
            ...(functionPath === undefined ? {} : { functionPath }),
            ...(instanceName === undefined ? {} : { instanceName }),
            ...(pool === undefined ? {} : { pool }),
            ...(retry === undefined ? {} : { retry }),
            ...SchedulerDO.runOwnerField(body, workflow),
            scheduledFor: body.scheduledFor,
            ...(body.sensitive === true ? { sensitive: true as const } : {}),
            shardKey: body.shardKey,
            ...(workflow === undefined ? {} : { workflow }),
        };

        // One multi-key put: the header, its time index and its `pq:` row land
        // together or not at all.
        const write = this.state.storage.put<ScheduleRecord | string>({
            ...SchedulerDO.pendingRows(record),
            [SchedulerDO.indexKey(record.scheduledFor, id)]: id,
        });

        await Promise.all([dropOutcome, write]);
        // Fast path: the new job is the only thing that could have moved the
        // earliest-pending time *earlier*. If a current alarm is already at or
        // before the new job, no rescan is needed — just keep it. Only when the
        // new job is sooner (or no alarm is set) do we (re)arm. Avoids a `t:`
        // list on every schedule of a not-earliest job.
        await this.armAlarmIfEarlier(record.scheduledFor);
        await this.broadcastChange();

        return SchedulerDO.json({ id, scheduledFor: record.scheduledFor });
    }

    private async handleCancel(request: Request): Promise<Response> {
        const body = (await request.json().catch(() => undefined)) as CancelRequestBody | undefined;

        if (!body?.id) {
            return SchedulerDO.error(400, "INVALID_INPUT", "id is required");
        }

        const record = await this.state.storage.get<ScheduleRecord>(`${HEADER_PREFIX}${body.id}`);

        if (!record) {
            return SchedulerDO.json({ cancelled: false });
        }

        // A header beside an outcome row is the residue of a settled job whose
        // cleanup failed (`/schedule` clears the outcome when it reuses an id):
        // tidy it up, but the job already ended and keeps its real outcome.
        if ((await this.state.storage.get(`${DONE_PREFIX}${body.id}`)) !== undefined) {
            await this.removeRecord(record);
            await this.rescheduleAlarm();

            return SchedulerDO.json({ cancelled: false });
        }

        // A slot this record still holds is not freed here: the attempt holding it may still be
        // running, and its /complete or the claim ceiling (`SlotShare.at`) frees it.
        await this.removeRecord(record);
        // The cancel already took effect; a failed outcome write costs only the history row.
        await this.writeTerminal(record, "canceled").catch(() => undefined);
        await this.sweepTerminal().catch(() => undefined);

        await this.rescheduleAlarm();
        await this.broadcastChange();

        return SchedulerDO.json({ cancelled: true });
    }

    /**
     * `GET /list[?cursor=]` — one bounded page of pending jobs. `truncated` says
     * whether more rows follow and `cursor` is what a caller passes back to get
     * them (`createScheduler.list()` walks every page; the studio shows one).
     */
    private async handleList(url: URL): Promise<Response> {
        const { cursor, records, truncated } = await this.listPage(HEADER_PREFIX, DEFAULT_LIST_LIMIT, url.searchParams.get("cursor") ?? undefined);

        return SchedulerDO.json({ cursor, records: records.map((record) => readerView(record)), truncated });
    }

    /**
     * `GET /dead` — list the dead-letter records: jobs that exhausted their
     * retry budget ({@link recordRetry}) and were parked under `dead:<id>`
     * instead of being silently dropped. These never appear in `/list` (their
     * `id:` header is deleted on park), so this is the ONLY way the studio can
     * surface — and recover — a permanently-failed job. Bounded and cursored
     * like `/list`: nothing prunes `dead:`, so this set grows without limit.
     */
    private async handleDeadList(url: URL): Promise<Response> {
        const { cursor, records, truncated } = await this.listPage(DEAD_PREFIX, DEFAULT_LIST_LIMIT, url.searchParams.get("cursor") ?? undefined);

        return SchedulerDO.json({ cursor, records: records.map((record) => readerView(record)), truncated });
    }

    /**
     * `POST /dead/retry { id }` — resurrect a dead-letter record: reset its
     * exhausted attempt count to 0 (a fresh retry budget), re-arm it for
     * immediate dispatch via the standard time index, and drop the `dead:` row.
     * The new `id:` header makes it visible to `/list` and the live `/ws`
     * subscription again. A miss is a no-op (`{ retried: false }`).
     */
    private async handleDeadRetry(request: Request): Promise<Response> {
        const body = (await request.json().catch(() => undefined)) as { id?: string } | undefined;

        if (typeof body?.id !== "string" || body.id.length === 0) {
            return SchedulerDO.error(400, "INVALID_INPUT", "id is required");
        }

        const dead = await this.state.storage.get<DeadRecord>(`${DEAD_PREFIX}${body.id}`);

        if (dead === undefined) {
            return SchedulerDO.json({ retried: false });
        }

        const scheduledFor = Date.now();
        // Reset attempts so the resurrected job gets a full retry budget; re-arm
        // via the standard time index and drop the dead row in one move. Going
        // through the normal header+index path means a pooled job re-enters the
        // concurrency gate on the next drain exactly like a fresh enqueue.
        const revived: DeadRecord = { ...dead, attempts: 0, firstDueAt: undefined, scheduledFor };

        // The park reason and time described the attempts this budget reset discards.
        delete revived.error;
        delete revived.completedAt;

        // A purge that wrote its `failed` outcome but failed to drop the dead row
        // leaves that outcome behind, and `/get` reads it before the header. Dropped
        // first: should the put below fail, the dead row still answers `failed`.
        await this.state.storage.delete(`${DONE_PREFIX}${dead.id}`);

        // The revived header and the dead row's removal are issued in the same
        // synchronous run, which Durable Object storage commits together or not at
        // all: a failed half must not leave a queued job that `/get` still answers
        // `failed` for, or a dead row that blocks its id once it succeeds. The dead
        // row goes with the `dt:` entry `parkDead` wrote, which would otherwise take
        // a `/history` page slot until the retention sweep reclaims it.
        const revive = this.state.storage.put<ScheduleRecord | string>({
            ...SchedulerDO.pendingRows(revived),
            [SchedulerDO.indexKey(scheduledFor, dead.id)]: dead.id,
        });
        const dropDead = this.state.storage.delete(
            dead.completedAt === undefined
                ? [`${DEAD_PREFIX}${dead.id}`]
                : [`${DEAD_PREFIX}${dead.id}`, SchedulerDO.terminalIndexKey(dead.completedAt, dead.id)],
        );

        await Promise.all([revive, dropDead]);
        await this.armAlarmIfEarlier(scheduledFor);
        await this.broadcastChange();

        return SchedulerDO.json({ id: dead.id, retried: true, scheduledFor });
    }

    /**
     * `POST /dead/cancel { id }` — permanently drop a dead-letter record the
     * operator has decided not to recover. Returns `{ removed }` (false when
     * nothing matched). Idempotent: a repeated purge is a harmless no-op.
     */
    private async handleDeadCancel(request: Request): Promise<Response> {
        const body = (await request.json().catch(() => undefined)) as { id?: string } | undefined;

        if (typeof body?.id !== "string" || body.id.length === 0) {
            return SchedulerDO.error(400, "INVALID_INPUT", "id is required");
        }

        const dead = await this.state.storage.get<DeadRecord>(`${DEAD_PREFIX}${body.id}`);

        if (dead === undefined) {
            return SchedulerDO.json({ removed: false });
        }

        // Purging the dead-letter row must not make the job read as "never
        // existed": it failed, and `/get` keeps saying so for the retention window.
        // At the time it was parked, so the outcome keeps its place in `/history`.
        await this.writeTerminal(dead, "failed", dead.completedAt);
        await this.state.storage.delete(`${DEAD_PREFIX}${body.id}`);
        await this.sweepTerminal().catch(() => undefined);

        return SchedulerDO.json({ removed: true });
    }

    /**
     * `GET /get?id=` — one job with its lifecycle state, in O(1) reads. Responds
     * `{ record }` on a hit and `{}` on a miss (JSON has no `undefined`; the
     * client reads it back as `null`).
     *
     * The terminal row is read FIRST: a successful dispatch writes it before
     * clearing the header, so a header that outlived a swallowed cleanup still
     * reads as `succeeded`. A reused id cannot hit a stale terminal row, because
     * `/schedule` deletes it. `running` is this instance's own lease set — the
     * only instance that can be dispatching — so a lease orphaned by an eviction
     * reads as `pending`, which is what it is until the lease lapses.
     */
    private async handleGet(url: URL): Promise<Response> {
        const id = url.searchParams.get("id");

        if (id === null || id.length === 0) {
            return SchedulerDO.error(400, "INVALID_INPUT", "id is required");
        }

        const terminal = await this.readTerminal(id);

        if (terminal !== undefined) {
            return SchedulerDO.json({ record: readerView(terminal) });
        }

        const header = await this.state.storage.get<ScheduleRecord>(`${HEADER_PREFIX}${id}`);

        if (header !== undefined) {
            const record: ScheduledJobView = { ...readerView(header), state: this.activeLeases.has(SchedulerDO.leaseOf(header)) ? "running" : "pending" };

            return SchedulerDO.json({ record });
        }

        const dead = await this.state.storage.get<ScheduleRecord>(`${DEAD_PREFIX}${id}`);

        return SchedulerDO.json(dead === undefined ? {} : { record: { ...readerView(dead), state: "failed" } satisfies ScheduledJobView });
    }

    /**
     * `GET /history[?cursor=]` — one bounded page of finished jobs, newest first,
     * within the retention window. Paged off the `dt:` index, then each page's
     * rows are read; an index entry whose row was replaced (id reuse) or has
     * expired is skipped rather than shown.
     */
    private async handleHistory(url: URL): Promise<Response> {
        let startAfter = url.searchParams.get("cursor") ?? undefined;
        const records: TerminalRecord[] = [];

        // Stale entries (a reused id, an expired row) still count toward a page, so
        // one page of them would answer no records with a cursor. Keep reading until
        // something shows or the index ends, within a bound.
        for (let pass = 0; pass < HISTORY_SCAN_PAGES; pass += 1) {
            // eslint-disable-next-line no-await-in-loop -- each page starts after the previous one's last key
            const entries = await this.state.storage.list<string>({
                limit: DEFAULT_LIST_LIMIT + 1,
                prefix: DONE_INDEX_PREFIX,
                ...(startAfter === undefined ? {} : { startAfter }),
            });
            const page = [...entries.entries()];
            const shown = page.slice(0, DEFAULT_LIST_LIMIT);
            // eslint-disable-next-line no-await-in-loop -- see above
            const rows = await Promise.all(shown.map(async ([key, id]) => this.readTerminal(id, key)));

            records.push(...rows.filter((row) => row !== undefined).map((row) => readerView(row)));
            startAfter = shown.at(-1)?.[0];

            if (page.length <= DEFAULT_LIST_LIMIT) {
                return SchedulerDO.json({ records, truncated: false });
            }

            if (records.length > 0) {
                break;
            }
        }

        return SchedulerDO.json({ cursor: startAfter, records, truncated: true });
    }

    /**
     * The unexpired terminal row for `id`, or `undefined`. With `indexKey`, only
     * the row that index entry was written for — a newer outcome under the same
     * id has its own entry.
     */
    private async readTerminal(id: string, indexKey?: string): Promise<TerminalRecord | undefined> {
        const row = (await this.state.storage.get<TerminalRecord>(`${DONE_PREFIX}${id}`)) ?? (await this.readParked(id));

        if (row === undefined || row.completedAt <= Date.now() - TERMINAL_RETENTION_MS) {
            return undefined;
        }

        if (indexKey !== undefined && SchedulerDO.terminalIndexKey(row.completedAt, id) !== indexKey) {
            return undefined;
        }

        return row;
    }

    /** A parked job as an outcome row, when it was parked with its failure time. */
    private async readParked(id: string): Promise<TerminalRecord | undefined> {
        const dead = await this.state.storage.get<DeadRecord>(`${DEAD_PREFIX}${id}`);

        return dead?.completedAt === undefined ? undefined : { ...dead, completedAt: dead.completedAt, state: "failed" };
    }

    /**
     * Rewrite the `canceled` outcome `/cancel` wrote for `record` to `succeeded`,
     * because the dispatch it raced went through. Only while that row is still
     * this record's and no new job has reused the id; the reads and the write
     * await no I/O in between, so the input gate keeps `/schedule` out.
     */
    private async correctCanceledToSucceeded(record: ScheduleRecord): Promise<void> {
        const row = await this.state.storage.get<TerminalRecord>(`${DONE_PREFIX}${record.id}`);

        if (row?.state !== "canceled" || (await this.state.storage.get(`${HEADER_PREFIX}${record.id}`)) !== undefined) {
            return;
        }

        // Rebuilt the way `writeTerminal` builds it, so key order matches.
        if (JSON.stringify(row) !== JSON.stringify({ ...record, completedAt: row.completedAt, state: row.state })) {
            return;
        }

        // One synchronous run, so storage commits the old entry's removal and the new
        // row together: a failed write must not leave a `canceled` row with no index.
        await Promise.all([this.state.storage.delete(SchedulerDO.terminalIndexKey(row.completedAt, record.id)), this.writeTerminal(record, "succeeded")]);
    }

    /** Record how `record` ended: its `done:` row and `dt:` index entry, in one put. */
    private async writeTerminal(record: ScheduleRecord, state: TerminalRecord["state"], completedAt = Date.now()): Promise<void> {
        const row: TerminalRecord = { ...record, completedAt, state };

        await this.state.storage.put<TerminalRecord | string>({
            [`${DONE_PREFIX}${record.id}`]: row,
            [SchedulerDO.terminalIndexKey(completedAt, record.id)]: record.id,
        });
    }

    /**
     * Reclaim terminal rows past {@link TERMINAL_RETENTION_MS}, in up to
     * {@link TERMINAL_SWEEP_PASSES} batches — enough to outpace one full drain's
     * worth of new outcomes, so a steady load cannot outgrow the sweep. Runs on
     * every alarm and after a cancel or purge, the paths that write outcomes.
     */
    private async sweepTerminal(): Promise<void> {
        for (let pass = 0; pass < TERMINAL_SWEEP_PASSES; pass += 1) {
            // eslint-disable-next-line no-await-in-loop -- each pass lists what the previous one left
            if ((await this.sweepTerminalBatch()) < TERMINAL_SWEEP_BATCH) {
                return;
            }
        }
    }

    /**
     * Reclaim one batch and answer how many index entries it held. The index is
     * newest-first, so every expired entry sorts after the horizon key. A `done:`
     * row is deleted only when THIS entry is its index — an id reused since owns
     * a newer row with its own entry.
     */
    private async sweepTerminalBatch(): Promise<number> {
        // `+ 1` makes the bound inclusive of a row exactly at the horizon, which
        // `readTerminal` already treats as expired.
        const horizon = SchedulerDO.terminalIndexKey(Date.now() - TERMINAL_RETENTION_MS + 1, "~");
        const expired = await this.state.storage.list<string>({ limit: TERMINAL_SWEEP_BATCH, prefix: DONE_INDEX_PREFIX, startAfter: horizon });

        if (expired.size === 0) {
            return 0;
        }

        const owned = await Promise.all(
            [...expired.entries()].map(async ([key, id]) => {
                const row = await this.state.storage.get<TerminalRecord>(`${DONE_PREFIX}${id}`);

                return row !== undefined && SchedulerDO.terminalIndexKey(row.completedAt, id) === key ? [key, `${DONE_PREFIX}${id}`] : [key];
            }),
        );

        await this.state.storage.delete(owned.flat());

        return expired.size;
    }

    private async pauseState(): Promise<DeploymentPauseState> {
        return (await this.state.storage.get<DeploymentPauseState>(PAUSE_KEY)) ?? { paused: false };
    }

    private async isPaused(): Promise<boolean> {
        const state = await this.pauseState();

        return state.paused;
    }

    /**
     * `POST /instances/register { name }` — record a named scheduler instance, on
     * the instance that holds the pause flag, and answer the pause state it was
     * recorded under. The write and the read sit in one handler, so a pause
     * either lands first (and the new instance is told) or after (and its
     * fan-out lists the new instance). Idempotent.
     */
    private async handleRegisterInstance(request: Request): Promise<Response> {
        const name = SchedulerDO.cronName(await request.json().catch(() => undefined));

        if (name === undefined) {
            return SchedulerDO.error(400, "INVALID_INPUT", "name is required");
        }

        await this.state.storage.put(`${INSTANCE_PREFIX}${encodePoolName(name)}`, name);

        return SchedulerDO.json(await this.pauseState());
    }

    /** `GET /instances` — every registered instance name, for the pause fan-out. */
    private async handleListInstances(): Promise<Response> {
        const instances: string[] = [];

        await this.forEachPage<string>(INSTANCE_PREFIX, (name) => {
            instances.push(name);
        });

        return SchedulerDO.json({ instances });
    }

    /**
     * `POST /pause { paused, reason? }` — pause or resume the deployment.
     * Pausing stops the alarm (see `alarm()`); resuming re-derives it from the
     * time index, so every job held while paused fires on the next alarm, late
     * but with its attempt budget intact. Idempotent both ways; re-pausing keeps
     * the original `pausedAt`.
     */
    private async handleSetPause(request: Request): Promise<Response> {
        const body = (await request.json().catch(() => undefined)) as { paused?: unknown; reason?: unknown } | undefined;

        if (typeof body?.paused !== "boolean") {
            return SchedulerDO.error(400, "INVALID_INPUT", "paused (boolean) is required");
        }

        if (!body.paused) {
            // Clock first, flag second: a failed arm leaves the deployment paused and
            // the resume retryable, while a failed flag delete only costs an alarm
            // that finds the flag, stops itself, and waits for the retry.
            const earliest = await this.earliestPendingTime();

            if (earliest !== undefined && Number.isFinite(earliest)) {
                await this.state.storage.setAlarm(earliest);
            }

            await this.state.storage.delete(PAUSE_KEY);

            return SchedulerDO.json({ paused: false } satisfies DeploymentPauseState);
        }

        const current = await this.pauseState();
        const next: DeploymentPauseState = {
            paused: true,
            pausedAt: current.pausedAt ?? Date.now(),
            ...(typeof body.reason === "string" && body.reason.length > 0 ? { reason: body.reason.slice(0, 500) } : {}),
        };

        await this.state.storage.put(PAUSE_KEY, next);
        await this.state.storage.deleteAlarm();

        return SchedulerDO.json(next);
    }

    /**
     * `POST /cron/begin { name }` — take the in-flight lease for one cron job, or
     * answer `{ acquired: false }` and record the tick as skipped when a run of
     * the same job still holds it.
     *
     * The lease lives here rather than in the worker because Cloudflare delivers
     * cron triggers to whichever isolate it likes: module state cannot see a run
     * in another isolate, and this Durable Object is the one place every fire of
     * an app passes through. The check and the write are atomic for the same
     * reason every read-modify-write in this class is: the input gate keeps any
     * other request out while a storage operation is pending, and nothing between
     * them awaits I/O.
     *
     * A lease with no sign of life (its start, or its last `/cron/renew`) within
     * {@link DISPATCH_LEASE_MS} is treated as lost: the run was torn down or its
     * worker died. The lost run is recorded as failed rather than vanishing.
     */
    private async handleCronBegin(request: Request): Promise<Response> {
        const name = SchedulerDO.cronName(await request.json().catch(() => undefined));

        if (name === undefined) {
            return SchedulerDO.error(400, "INVALID_INPUT", "name is required");
        }

        const leaseKey = `${CRON_LEASE_PREFIX}${encodePoolName(name)}`;
        const now = Date.now();

        const pause = await this.pauseState();

        // A skip's history row is best-effort: the decision is already made, and a
        // failed write must not surface as an error the worker reads as "scheduler
        // unreachable, run unguarded".
        if (pause.paused) {
            await this.recordCronSkip(name, "paused", now).catch(() => undefined);

            return SchedulerDO.json({ acquired: false, reason: "paused" });
        }

        const lease = await this.state.storage.get<CronRunInFlight>(leaseKey);

        if (lease !== undefined && SchedulerDO.leaseIsLive(lease, now)) {
            await this.state.storage.put(leaseKey, { ...lease, skipped: lease.skipped + 1 }).catch(() => undefined);
            await this.recordCronSkip(name, "in-flight", now).catch(() => undefined);

            return SchedulerDO.json({ acquired: false, reason: "in-flight", runningSince: lease.startedAt });
        }

        if (lease !== undefined) {
            await this.recordLostCronRun(lease, now);
        }

        const runId = resolveScheduleId(undefined);

        await this.state.storage.put(leaseKey, { name, runId, skipped: 0, startedAt: now } satisfies CronRunInFlight);

        return SchedulerDO.json({ acquired: true, runId });
    }

    /**
     * `POST /cron/renew { name, runId }` — a running cron job says it is still
     * alive, which restarts the {@link DISPATCH_LEASE_MS} window. The ceiling
     * assumes a `scheduled()` invocation is torn down at fifteen minutes; a run
     * with no such bound (a manual run from Studio, a host that does not enforce
     * it) renews instead of being declared lost while it works.
     *
     * Only the run that holds the lease, and only while it is still live, can
     * extend it. A lapsed lease may already have been recorded as lost or taken
     * over, and reviving it would give two runs the lease.
     */
    private async handleCronRenew(request: Request): Promise<Response> {
        const body = (await request.json().catch(() => undefined)) as { runId?: unknown } | undefined;
        const name = SchedulerDO.cronName(body);

        if (name === undefined || typeof body?.runId !== "string") {
            return SchedulerDO.error(400, "INVALID_INPUT", "name and runId are required");
        }

        const leaseKey = `${CRON_LEASE_PREFIX}${encodePoolName(name)}`;
        const lease = await this.state.storage.get<CronRunInFlight>(leaseKey);
        const now = Date.now();

        if (lease?.runId !== body.runId || !SchedulerDO.leaseIsLive(lease, now)) {
            return SchedulerDO.json({ renewed: false });
        }

        await this.state.storage.put(leaseKey, { ...lease, renewedAt: now } satisfies CronRunInFlight);

        return SchedulerDO.json({ renewed: true });
    }

    /**
     * `POST /cron/end { name, runId, status, error? }` — release the lease and
     * record the run. A `runId` that no longer holds the lease (its lease expired
     * and was already recorded as lost) is ignored, so a late report cannot
     * record the same run twice or free a successor's lease.
     */
    private async handleCronEnd(request: Request): Promise<Response> {
        const body = (await request.json().catch(() => undefined)) as { error?: unknown; runId?: unknown; status?: unknown } | undefined;
        const name = SchedulerDO.cronName(body);

        if (name === undefined || typeof body?.runId !== "string" || (body.status !== "succeeded" && body.status !== "failed")) {
            return SchedulerDO.error(400, "INVALID_INPUT", "name, runId and status (succeeded | failed) are required");
        }

        const leaseKey = `${CRON_LEASE_PREFIX}${encodePoolName(name)}`;
        const lease = await this.state.storage.get<CronRunInFlight>(leaseKey);

        if (lease?.runId !== body.runId) {
            return SchedulerDO.json({ recorded: false });
        }

        const now = Date.now();

        // Record first, release second: a failed write keeps the lease, which a
        // later tick or read then reconciles into a failed run instead of the run
        // vanishing. The reverse order would lose it outright.
        await this.recordCronRun({
            durationMs: now - lease.startedAt,
            endedAt: now,
            ...(body.status === "failed" && typeof body.error === "string" ? { error: body.error.slice(0, 2000) } : {}),
            name,
            runId: lease.runId,
            skipped: lease.skipped,
            startedAt: lease.startedAt,
            status: body.status,
        });
        await this.state.storage.delete(leaseKey);

        return SchedulerDO.json({ recorded: true });
    }

    /**
     * `GET /cron/runs` — every cron job's in-flight lease and recorded runs,
     * newest end first per job. Bounded by {@link CRON_HISTORY_LIMIT} rows per job
     * and by the app's own `cronJobs()` declarations.
     */
    private async handleCronRuns(): Promise<Response> {
        const inFlight: CronRunInFlight[] = [];
        const lost: [string, CronRunInFlight][] = [];
        const runs: CronRunRecord[] = [];
        const now = Date.now();

        await this.forEachPage<CronRunInFlight>(CRON_LEASE_PREFIX, (lease, key) => {
            if (SchedulerDO.leaseIsLive(lease, now)) {
                inFlight.push(lease);
            } else {
                lost.push([key, lease]);
            }
        });

        // A run that died with no later tick to notice is reconciled here, so it
        // reads as failed rather than running forever. Record first, release
        // second, as in `/cron/end`: a failed write keeps the lease for a retry.
        for (const [key, lease] of lost) {
            // eslint-disable-next-line no-await-in-loop -- a handful of lost leases at most; each record-then-delete pair stays ordered
            await this.recordLostCronRun(lease, now);
            // eslint-disable-next-line no-await-in-loop -- see above
            await this.state.storage.delete(key);
        }
        await this.forEachPage<CronRunRecord>(CRON_RUN_PREFIX, (run) => {
            runs.push(run);
        });

        return SchedulerDO.json({ inFlight, runs });
    }

    /** Record a run whose lease lapsed without a `/cron/end`. */
    private async recordLostCronRun(lease: CronRunInFlight, now: number): Promise<void> {
        // A `/cron/end` whose lease delete failed already recorded this run.
        const recorded = await this.state.storage.list({
            limit: CRON_HISTORY_LIMIT + MAX_STORAGE_BATCH,
            prefix: `${CRON_RUN_PREFIX}${encodePoolName(lease.name)}:`,
        });

        if ([...recorded.keys()].some((key) => key.endsWith(`:${lease.runId}`))) {
            return;
        }

        await this.recordCronRun({
            durationMs: now - lease.startedAt,
            endedAt: now,
            error: "the run never reported completion; its lease expired",
            name: lease.name,
            runId: lease.runId,
            skipped: lease.skipped,
            startedAt: lease.startedAt,
            status: "failed",
        });
    }

    /**
     * Record a skipped tick, folded into the newest row when that row is a skip
     * for the same reason. Otherwise a long run or a long pause would write one
     * row per tick and push every real run out of the {@link CRON_HISTORY_LIMIT}.
     */
    private async recordCronSkip(name: string, reason: "in-flight" | "paused", now: number): Promise<void> {
        const prefix = `${CRON_RUN_PREFIX}${encodePoolName(name)}:`;
        const newest = await this.state.storage.list<CronRunRecord>({ limit: 1, prefix });
        const [entry] = newest.entries();

        if (entry?.[1].status === "skipped" && entry[1].reason === reason) {
            const [key, streak] = entry;
            const folded = { ...streak, endedAt: now, skipped: streak.skipped + 1 };

            // Write the folded row before dropping the old one, so a failed write keeps the streak.
            await this.recordCronRun(folded, SchedulerDO.cronRunKey(folded) === key ? undefined : key);

            return;
        }

        await this.recordCronRun({
            durationMs: 0,
            endedAt: now,
            name,
            reason,
            runId: resolveScheduleId(undefined),
            skipped: 1,
            startedAt: now,
            status: "skipped",
        });
    }

    /**
     * Write one run row and drop that job's rows past {@link CRON_HISTORY_LIMIT}.
     * Keyed newest END first, so a run is the newest row the moment it is
     * recorded, however many ticks were skipped while it held the lease.
     */
    private async recordCronRun(run: CronRunRecord, superseded?: string): Promise<void> {
        const prefix = `${CRON_RUN_PREFIX}${encodePoolName(run.name)}:`;
        const write = this.state.storage.put(SchedulerDO.cronRunKey(run), run);

        // A row this write replaces (a skip streak moved to its new key) goes in the
        // same synchronous run, which storage commits as one: a failed delete must
        // not leave both copies of the streak behind.
        await Promise.all([write, superseded === undefined ? undefined : this.state.storage.delete(superseded)]);

        // Each write adds one row, so the overflow past the limit is a handful
        // at most and one bounded page reaches all of it (more only for a history a
        // larger limit once wrote), deleted in the batches the host accepts.
        const rows = await this.state.storage.list({ limit: CRON_HISTORY_LIMIT + MAX_STORAGE_BATCH + 1, prefix });
        const stale = [...rows.keys()].filter((key) => key !== superseded).slice(CRON_HISTORY_LIMIT);

        for (let start = 0; start < stale.length; start += MAX_STORAGE_BATCH) {
            // eslint-disable-next-line no-await-in-loop -- bounded batches of local Durable Object storage writes
            await this.state.storage.delete(stale.slice(start, start + MAX_STORAGE_BATCH));
        }
    }

    private async removeRecord(record: ScheduleRecord): Promise<void> {
        // Single batched delete: the header, time-index entry, and any pending
        // retry row in one storage round-trip instead of three.
        //
        // TWO index keys when the record is claimed by an in-flight dispatch on
        // this instance. A lease moves the entry to its horizon but leaves
        // `scheduledFor` alone, so the derivable key and the live key diverge for
        // the length of the claim — and `/cancel` can land in exactly that window
        // (the header is cleared only once the kick returns, so the cancel does
        // take effect). Deleting only the derivable one would leave the lease
        // entry behind, holding the alarm at the horizon. The keys are equal
        // whenever nothing is leased, and deleting an absent key is a no-op.
        const keys = [...SchedulerDO.pendingKeys(record), SchedulerDO.indexKey(record.scheduledFor, record.id), `${RETRY_PREFIX}${record.id}`];
        const leaseKey = this.activeLeases.get(SchedulerDO.leaseOf(record));

        if (leaseKey !== undefined) {
            keys.push(leaseKey);
            // Before the delete, so the in-flight attempt sees it however it
            // settles — see `cancelledLeases`.
            this.cancelledLeases.add(SchedulerDO.leaseOf(record));
        }

        await this.state.storage.delete(keys);
    }

    /**
     * Arm the alarm for `scheduledFor` only if it is sooner than the currently
     * set alarm (or none is set). Used on the schedule path: inserting a job
     * can only ever pull the earliest-pending time *earlier*, never later, so a
     * full `t:` rescan is unnecessary unless the new job is the new earliest.
     */
    private async armAlarmIfEarlier(scheduledFor: number): Promise<void> {
        const current = await this.state.storage.getAlarm();

        if (current === null || scheduledFor < current) {
            await this.state.storage.setAlarm(scheduledFor);
        }
    }

    /**
     * Re-index every pending job whose time-index entry is gone, and fire it now.
     *
     * A record with an `id:` header but no `t:` entry is invisible to every
     * clock in this class: {@link SchedulerDO.rescheduleAlarm} derives the alarm
     * from `t:` alone, and `alarm()`'s inline reconciliation only handles the
     * INVERSE orphan (a `t:` entry whose header is gone). Left alone such a job
     * sits in `/list` and `/status.backlog` forever — never fires, never reaches
     * `/dead`.
     *
     * **This is no longer how a lost dispatch looks.**
     * {@link SchedulerDO.drainRecordGuarded} used to claim a record by deleting
     * its `t:` entry outright, so an instance evicted mid-dispatch minted an
     * orphan on every claimed record and this method re-fired each of them ON
     * SIGHT — concurrently with attempts that could still have been running at
     * the origin. The claim is a lease now (see {@link DISPATCH_LEASE_MS}): a
     * claimed record keeps a `t:` entry at the lease horizon, so it is not an
     * orphan, is not recovered here, and is re-fired by the ordinary alarm drain
     * only once the lease lapses.
     *
     * What still reaches this method is the residue of a storage failure — a
     * claim released with no lease written, or a pre-lease record written by an
     * older build — where nothing was dispatched and firing immediately is
     * exactly right.
     *
     * The dispatch is deduplicated by the record's `dedupKey`, which the receiver spends
     * as `x-lunora-mutation-id` for a function target and as the workflow
     * INSTANCE id for a `workflow` target. A mutation's dedup read runs inside
     * the shard's single-writer gate, so a mutation is exactly-once even under a
     * genuinely concurrent re-fire; a workflow re-attaches to the running
     * instance rather than starting a second one. An ACTION takes no gate —
     * gating one would let any caller freeze a whole shard for the length of an
     * action's outbound I/O — and its dedup row is written only after the
     * handler returns, so the cache alone could not tell "already ran" from
     * "still running". The shard closes that itself (#803): it claims the dedup
     * key before entering the handler and answers a second delivery of a live
     * key `409 DISPATCH_IN_PROGRESS`, which is a non-2xx, so the record is
     * re-armed rather than cleared.
     *
     * Bounded walks (all `t:` values, `pq:` rows, then all `id:` headers) rather
     * than a per-header `get`, so the cost is one pass over each prefix.
     *
     * **The walk runs only when {@link CLEAN_KEY} is absent.** It is O(every
     * pending job), and an instance is evicted between alarms spaced wider than the
     * idle timeout, so it must not run on every new instance. The key is sufficient because
     * every remaining way to mint an orphan sits inside an alarm drain: the
     * schedule, dead-retry, retry and requeue writes each put header and index in
     * ONE call, and cancel deletes them in one. `alarm()` deletes the key before
     * a non-empty drain and writes it back only after the drain settled with no
     * swallowed failure ({@link dirty}) in an instance whose own recovery
     * finished — so an instance that dies mid-drain, or swallowed a failed
     * index write, leaves the key absent and its successor walks. A store from
     * an older build has no key and is walked once. The no-clock check at the
     * end is cheap and runs on every new instance regardless.
     */
    private async reindexOrphanedRecords(): Promise<void> {
        if (this.recovery !== undefined) {
            return this.recovery;
        }

        const run = this.recoverStore();

        this.recovery = run;
        // A failed attempt is forgotten, so the next request or alarm retries the walk
        // instead of skipping recovery for the rest of this instance.
        run.catch(() => {
            this.recovery = undefined;
        });

        return run;
    }

    /** One run of {@link reindexOrphanedRecords}. */
    private async recoverStore(): Promise<void> {
        await this.migrateLegacyPools();

        if ((await this.state.storage.get(CLEAN_KEY)) === undefined) {
            await this.reindexWalk();
            await this.state.storage.put(CLEAN_KEY, true);
        }

        // A drain that was cut off never reached its `rescheduleAlarm()`, so the
        // instance that comes back can hold pending `t:` rows and NO clock at
        // all. A leased record is not an orphan, so the walk does not re-arm for
        // it; the clock is re-derived from `t:` here, and only when none is set,
        // so an armed alarm is never pushed later.
        if ((await this.state.storage.getAlarm()) === null) {
            const earliest = await this.earliestPendingTime();

            // Deliberately NOT `rescheduleAlarm()`: that clears the alarm when
            // nothing is pending, and an instance whose store is empty has no
            // alarm to clear. This path only ever ADDS a missing clock.
            if (earliest !== undefined && Number.isFinite(earliest)) {
                await this.state.storage.setAlarm(earliest);
            }
        }

        this.recovered = true;
    }

    /**
     * Write back the outcome a failed write lost, then drop the marker and any
     * header the job left behind. Skipped when a newer outcome already exists
     * (the id was reused and finished again); the marker goes either way.
     */
    private async restoreOutcome(row: TerminalRecord): Promise<void> {
        // A header that is not this job's belongs to a later job of the same id: it
        // keeps its rows, and the old outcome must not shadow it.
        const header = await this.state.storage.get<ScheduleRecord>(`${HEADER_PREFIX}${row.id}`);

        if (header !== undefined && header.enqueuedAt !== row.enqueuedAt) {
            await this.state.storage.delete(`${REPAIR_PREFIX}${row.id}`);

            return;
        }

        if ((await this.state.storage.get(`${DONE_PREFIX}${row.id}`)) === undefined) {
            await this.writeTerminal(row, "succeeded", row.completedAt);
        }

        // Record first, drop second: a failure keeps the marker for the next walk.
        await this.state.storage.delete([`${REPAIR_PREFIX}${row.id}`, ...SchedulerDO.pendingKeys(row), `${RETRY_PREFIX}${row.id}`]);
    }

    /**
     * Carry pool rows written before slots had owners (`{ inFlight, inFlightIds? }`) into slots,
     * before this instance's first drain reads them: read as empty, their jobs would run beside new
     * ones past the cap. Every route and the alarm wait for this, so nothing else touches a pool row
     * meanwhile. Each job gets a kicked slot under {@link LEGACY_SLOT_OWNER} with one share stamped
     * now, so a lost job's slot lapses at the ceiling; its completion, which names its id and no
     * attempt, frees it sooner. A row with a count but no ids gets anonymous slots, which only the
     * ceiling or the operator's `/pool/release` frees.
     */
    private async migrateLegacyPools(): Promise<void> {
        if ((await this.state.storage.get(POOLS_MIGRATED_KEY)) !== undefined) {
            return;
        }

        const migrated: [string, PoolState][] = [];
        const now = Date.now();

        await this.forEachPage<PoolState & { inFlightIds?: unknown }>(POOL_PREFIX, (row, key) => {
            if (Array.isArray(row.slots)) {
                return;
            }

            const count = Number.isSafeInteger(row.inFlight) && row.inFlight > 0 ? row.inFlight : 0;
            const ids = Array.isArray(row.inFlightIds)
                ? row.inFlightIds.filter((id): id is string => typeof id === "string")
                : Array.from({ length: count }, (_, index) => `${LEGACY_SLOT_OWNER}${String(index)}`);
            const slots = ids.map((id): PoolSlot => {
                return { attempts: [{ at: now, token: LEGACY_SLOT_OWNER }], id, kicked: true, owner: LEGACY_SLOT_OWNER };
            });

            migrated.push([key, { inFlight: slots.length, maxConcurrency: row.maxConcurrency, slots }]);
        });

        for (const [key, row] of migrated) {
            // eslint-disable-next-line no-await-in-loop -- one write per old-shape row, of which a store has a handful at most; a batched put caps at 128 keys
            await this.state.storage.put(key, row);
        }

        await this.state.storage.put(POOLS_MIGRATED_KEY, true);
    }

    /** The full orphan walk — see {@link reindexOrphanedRecords}. */
    private async reindexWalk(): Promise<void> {
        const indexed = new Set<string>();
        // Read BEFORE the headers, so a job scheduled mid-walk is at worst
        // re-put (idempotent) rather than missed.
        const queueRows = new Set<string>();

        await this.forEachPage<string>("t:", (recordId) => {
            indexed.add(recordId);
        });

        await this.forEachPage<string>(POOL_QUEUE_PREFIX, (_recordId, key) => {
            queueRows.add(key);
        });

        // Jobs that ran but whose outcome write failed: restored below (and their leftover header dropped, so they are not run again).
        const ran = new Map<string, TerminalRecord>();

        await this.forEachPage<TerminalRecord>(REPAIR_PREFIX, (row) => {
            ran.set(row.id, row);
        });

        const headerQueueKeys = new Set<string>();
        const orphans: ScheduleRecord[] = [];
        // Backfill: a pooled header written before `pq:` rows existed has none,
        // and `/pool` would under-count it until it next moves.
        const missingQueueRows: [string, string][] = [];

        await this.forEachPage<ScheduleRecord>(HEADER_PREFIX, (record) => {
            // A record whose `scheduledFor` is not representable as an index key
            // is deliberately unindexed (see `isIndexableTime`) — leave it alone.
            if (!indexed.has(record.id) && isIndexableTime(record.scheduledFor)) {
                orphans.push(record);
            }

            const queueKey = SchedulerDO.poolQueueKey(record);

            if (queueKey !== undefined) {
                headerQueueKeys.add(queueKey);

                if (!queueRows.has(queueKey)) {
                    missingQueueRows.push([queueKey, record.id]);
                }
            }
        });

        // A `pq:` row is stray unless it is the row of a header's current pool: its header may be gone (a build that
        // deleted headers without their queue rows), or may have been rewritten into another pool. Either would keep
        // `/pool` counting a job there that is not.
        const strayQueueRows = [...queueRows].filter((key) => !headerQueueKeys.has(key));

        for (let start = 0; start < strayQueueRows.length; start += MAX_STORAGE_BATCH) {
            // eslint-disable-next-line no-await-in-loop -- bounded batches of local Durable Object storage writes
            await this.state.storage.delete(strayQueueRows.slice(start, start + MAX_STORAGE_BATCH));
        }

        for (let start = 0; start < missingQueueRows.length; start += MAX_STORAGE_BATCH) {
            // eslint-disable-next-line no-await-in-loop -- bounded batches of local Durable Object storage writes
            await this.state.storage.put(Object.fromEntries(missingQueueRows.slice(start, start + MAX_STORAGE_BATCH)));
        }

        for (const row of ran.values()) {
            // eslint-disable-next-line no-await-in-loop -- one row per lost outcome write; each restore-then-drop pair stays ordered
            await this.restoreOutcome(row);
        }

        for (const record of orphans) {
            // eslint-disable-next-line no-await-in-loop -- Durable Object storage is single-threaded local state; the index write and the alarm arm must land in order per record
            await this.state.storage.put(SchedulerDO.indexKey(record.scheduledFor, record.id), record.id);
            // eslint-disable-next-line no-await-in-loop -- same
            await this.armAlarmIfEarlier(record.scheduledFor);
        }
    }

    /**
     * The time component of the earliest pending `t:` entry, or `undefined` when
     * there is no pending entry at all. Reads exactly one row — the index's
     * lexical order is its numeric order. A present-but-unreadable key yields
     * `NaN`, which callers must distinguish from "nothing pending": the two
     * answers mean opposite things for the alarm.
     */
    private async earliestPendingTime(): Promise<number | undefined> {
        const entries = await this.state.storage.list<string>({ limit: 1, prefix: "t:" });
        const first = entries.entries().next();

        if (first.done) {
            return undefined;
        }

        const [indexKey] = first.value;

        return Number.parseInt(indexKey.slice(2, indexKey.indexOf(":", 2)), 10);
    }

    private async rescheduleAlarm(): Promise<void> {
        // Paused, every held `t:` row is in the past: arming for it would spin.
        // Resume re-runs this with the flag gone.
        if (await this.isPaused()) {
            await this.state.storage.deleteAlarm();

            return;
        }

        const earliest = await this.earliestPendingTime();

        if (earliest === undefined) {
            await this.state.storage.deleteAlarm();

            return;
        }

        if (Number.isFinite(earliest)) {
            await this.state.storage.setAlarm(earliest);
        }
    }
}

export { DISPATCH_LEASE_MS, MAX_CONCURRENT_DISPATCHES, MAX_RETRY_ATTEMPTS, MAX_SCHEDULED_FOR_MS, RETRY_BASE_DELAY_MS, SchedulerDO, TERMINAL_RETENTION_MS };
export type { DeploymentPauseState, SchedulerDOState, SchedulerEnv, SchedulerPoolStatus, SchedulerStatus };
