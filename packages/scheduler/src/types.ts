/**
 * The registered function kinds a {@link FunctionReference} can describe.
 * Mirrors `@lunora/client`'s `FunctionKind`.
 */

import type { ArgsOf, FunctionKind, FunctionReference } from "../../../shared/function-reference";

// Re-exported so consumers keep naming these through this package.
export type { ArgsOf, FunctionKind, FunctionReference } from "../../../shared/function-reference";

/**
 * Typed reference to a Lunora durable workflow — either the generated
 * `workflows.<name>` reference object (`_generated/api.ts`, which carries the
 * workflow's class name + export name) or, structurally, a `defineWorkflow()`
 * result imported directly. Both are matched by the `isLunoraWorkflow` brand and
 * carry the workflow's `params` in the phantom `__params`, so a `cronJobs()`
 * registration infers them.
 *
 * Declared structurally here so `@lunora/scheduler` can let a `cronJobs()`
 * builder target a workflow without depending on `@lunora/workflow` (and so the
 * generated `workflows.*` object needs no `@lunora/scheduler` import — it
 * matches structurally). A cron whose target is a {@link WorkflowReference}
 * starts a new workflow INSTANCE on each fire (the args become its `params`)
 * instead of dispatching a one-shot function. `@lunora/codegen` resolves the
 * concrete `lunora/workflows.ts` export statically; the runtime brand here is
 * the authoring-time guard.
 */
export interface WorkflowReference<Params = Record<string, unknown>> {
    /** Phantom carrier for the workflow's `params` type — drives `cronJobs()` arg inference. Never read at runtime. */
    readonly __params?: Params;
    /** The workflow's export key — its generated class name, reached as `ctx.exports.<className>` (present on a generated ref). */
    readonly className?: string;
    readonly isLunoraWorkflow: true;
    /** The workflow's export/stable name (present on a generated ref; a `defineWorkflow({ name })` override otherwise). */
    readonly name?: string;
}

/**
 * A function reference a scheduler or workpool may target.
 *
 * `stream` is excluded deliberately, and the exclusion is load-bearing rather
 * than tidiness: a scheduled job is dispatched as an ordinary `/rpc` call, and
 * the function runner cannot execute a stream function (see
 * `create-worker.ts`'s registry note). Accepting one compiles a job that is
 * guaranteed to fail when its alarm fires, long after the call site that
 * scheduled it.
 */
export type SchedulableReference<Args = unknown, Return = unknown> = FunctionReference<Exclude<FunctionKind, "stream">, Args, Return>;

/** A cron job's target: either a one-shot function dispatch or a durable workflow start. */
export type CronTarget = SchedulableReference | WorkflowReference<unknown>;

/** The arguments a cron's target accepts: the same as {@link ScheduleTargetArgs} for a workflow, else an open record (function args aren't inferred). */
export type CronTargetArgs<T extends CronTarget> = T extends WorkflowReference<unknown> ? ScheduleTargetArgs<T> : Record<string, unknown>;

/**
 * The arguments a one-shot schedule target ({@link Scheduler.runAfter} /
 * {@link Scheduler.runAt}) accepts. Unlike {@link CronTargetArgs} it resolves a
 * {@link FunctionReference}'s `args` through {@link ArgsOf} as well as a
 * {@link WorkflowReference}'s `params`, so scheduling a generated function
 * reference is arg-checked against that function's validator while scheduling a
 * workflow/agent is checked against its `params`.
 *
 * A workflow's params are the ones a caller passes to start it. A `defineWorkflow`
 * definition passed directly carries those as `__paramsInput` — its `__params` is
 * the handler side, which differs when its `params` schema transforms its input —
 * while a generated reference carries them as `__params`. Keyed on the property's
 * presence, because every object type satisfies an optional `__paramsInput` match.
 *
 * Narrowed to non-array objects, because that is all a scheduled start carries:
 * codegen reads a cron's args only from an object literal, the scheduler stores
 * absent or `null` args as `{}`, and the run's shard stamp spreads them. An
 * untyped reference takes an open record.
 */
export type ScheduleTargetArgs<T extends CronTarget> =
    T extends WorkflowReference<unknown>
        ? (
              "__paramsInput" extends keyof T ? Exclude<T["__paramsInput" & keyof T], undefined> : T extends WorkflowReference<infer Params> ? Params : never
          ) extends infer Args
            ? unknown extends Args
                ? Record<string, unknown>
                : Exclude<Extract<Args, object>, ReadonlyArray<unknown>>
            : never
        : T extends SchedulableReference
          ? ArgsOf<T>
          : Record<string, unknown>;

/** Narrow a {@link CronTarget} to a {@link WorkflowReference} by its runtime brand. */
export const isWorkflowReference = (target: unknown): target is WorkflowReference<unknown> =>
    typeof target === "object" && target !== null && (target as { isLunoraWorkflow?: unknown }).isLunoraWorkflow === true;

/**
 * Per-job retry policy. Wired into the SchedulerDO's existing attempts/backoff
 * machinery. When omitted, the DO falls back to its built-in defaults
 * (`maxAttempts: 5`, `backoff: "exponential"`, `baseMs: 30_000`) so existing
 * `runAfter`/`runAt` callers keep today's behaviour unchanged.
 *
 * On exhaustion (attempts > `maxAttempts`) the record is parked under the
 * `dead:` dead-letter key for inspection — never silently dropped.
 */
export interface RetryPolicy {
    /**
     * Backoff growth across attempts. `"exponential"` doubles the delay each
     * attempt (`baseMs * 2 ** (attempt - 1)`); `"linear"` grows it linearly
     * (`baseMs * attempt`). Default `"exponential"`.
     */
    backoff?: "exponential" | "linear";
    /** Base delay in milliseconds for the first retry. Default `30_000`. */
    baseMs?: number;

    /**
     * Keep retrying failed deliveries instead of dead-lettering. Overrides
     * `maxAttempts`, and logs once at `warn` at the attempt that would have
     * dead-lettered. The delay between attempts is clamped to between 1 second
     * and 30 minutes: the default backoff climbs to the 30-minute ceiling, but a
     * caller-supplied `maxMs` below it keeps a job that never succeeds retrying
     * that often.
     *
     * `cancel` applies once SchedulerDO has accepted the job. A job still in a
     * shard's outbox custody (its mutation committed, the hand-off has not
     * landed) is dropped from the shard's `dropOutboxEntry` admin RPC instead. A
     * stored call the scheduler refuses as invalid is parked and logged rather
     * than retried. Honoured by SchedulerDO; a `SchedulerHost` without unbounded
     * retry, such as the Node one, refuses it.
     */
    forever?: boolean;

    /**
     * Maximum number of **retries** after the initial dispatch. Default `5`, so
     * a job that keeps failing is dispatched 6 times in total before it is
     * dead-lettered (the park happens once `attempts > maxAttempts`).
     */
    maxAttempts?: number;
    /** Optional ceiling clamping the computed backoff delay. */
    maxMs?: number;
}

export interface RunOptions {
    /**
     * The key the job's receiver dedups a re-delivery on (the shard's mutation replay row, or the
     * workflow instance id). Defaults to one minted per scheduling. Set it when the same logical
     * job may be scheduled more than once and must run once: `@lunora/server`'s deferred-schedule
     * facade passes its own, so a replay of a hand-off that did land is answered from the first
     * run. Must match `^[A-Za-z0-9_][A-Za-z0-9_-]{0,99}$` (`400 INVALID_INPUT` otherwise).
     *
     * For a function target the shard dedups on an id derived from the target function, the user
     * who scheduled the job and the key, so a key is unique per scheduling user and function on a
     * shard; jobs scheduled without a user (cron, server code) share one scope per function. The
     * shard keeps that replay row for 24 hours, so the same key a day later runs again. A workflow
     * target uses the bare key as its instance id (already per workflow class), deduped for as long
     * as the instance exists.
     */
    dedupKey?: string;

    /**
     * Job id to store the record under, instead of one the SchedulerDO mints.
     *
     * Exists for `@lunora/server`'s deferred-schedule facade: inside a mutation a
     * `runAfter`/`runAt` is buffered until the transaction commits, but the
     * handler is handed the id synchronously, so the id has to be decided before
     * the call is made. Callers that are not deferring should leave it unset and
     * take the minted id from the return value. Anything that is not a plain
     * `[A-Za-z0-9_-]` id of at most 64 characters, or that LEADS with `-`, is
     * REFUSED (`400 INVALID_SCHEDULE_ID`) rather than replaced: the id is handed
     * to `WorkflowBinding.create({ id })` verbatim for a workflow target, and the
     * engine's instance-id grammar (`^[a-zA-Z0-9_][a-zA-Z0-9-_]*$`) refuses that
     * first character. Minting over it would mean two calls naming the same bad
     * id ran the job twice instead of the second answering `409`.
     *
     * **Not an idempotency key.** An id that is already scheduled is REFUSED
     * (`409 DUPLICATE_SCHEDULE_ID`), not replaced or de-duplicated: the time
     * index is keyed by time as well as id, so an overwrite would fire the new
     * job at the old job's instant and drop the slot it was actually scheduled
     * for. Cancel the existing job first if you mean to reschedule it. The id
     * is free again once the job has fired or been cancelled.
     */
    id?: string;

    /**
     * Cap for the {@link RunOptions.pool} this job joins, applied when the pool
     * is first created and refreshed on every enqueue that carries one. Ignored
     * without `pool`. A pool created by a `runAfter`/`runAt` that omits it caps
     * at 1 — {@link Workpool} is the usual way to set it.
     */
    maxConcurrency?: number;

    /**
     * Logical workpool this job belongs to. When set, the SchedulerDO gates the
     * job behind the pool's `maxConcurrency` (see {@link WorkpoolOptions}).
     * Usually populated by {@link Workpool.enqueue}; callers rarely set it on a
     * bare `runAfter`/`runAt`.
     */
    pool?: string;
    /** Per-job retry policy. Falls back to the DO's built-in defaults when omitted. */
    retry?: RetryPolicy;

    /**
     * The args hold values marked `v.sensitive`. The job still runs with them as given, but every
     * view of it outside the dispatch (`list`, `get`, `dead`, the job history and Studio's live
     * list) shows each top-level argument as `"[redacted]"`. `ctx.events.emit` sets it for an
     * event whose payload validator holds a marked field.
     */
    sensitive?: boolean;

    /**
     * The shard the job runs on when it fires. `null` is the default shard. Omitted, `ctx.scheduler`
     * fills in the shard that schedules the job; a scheduler built with `createScheduler` and used
     * directly has no shard of its own, so there an omitted key is the default shard too.
     */
    shardKey?: string | null;
}

export interface ScheduleRecord {
    args: Record<string, unknown>;

    /**
     * Number of dispatch attempts already made. Absent (treated as 0) until the
     * first failure, after which `recordRetry()` persists it on both the
     * `retry:` row and the `id:` header. Surfaced here so `/list` consumers and
     * the studio see the field the storage layer actually writes.
     */
    attempts?: number;

    /** The key every dispatch of this record is deduped on at its receiver; see {@link RunOptions.dedupKey}. */
    dedupKey?: string;

    /**
     * The scheduling user's dedup scope: the first 32 hex characters of an unsalted SHA-256 over
     * their user id. It keeps the raw id out of the scheduler's storage but is not a secret: a reader
     * who knows a user id can recompute it. A function target's receiver folds it into the shard
     * mutation id. Absent for a job no user scheduled (cron, server code).
     */
    dedupScope?: string;
    enqueuedAt: number;
    /** Why the job was dead-lettered. Set only on a parked (`/dead`) record. */
    error?: string;

    /**
     * The due time a pooled job had when its full pool first turned it away.
     * Each backpressure re-arm moves {@link ScheduleRecord.scheduledFor}, so the
     * dispatch reports this one as the job's due time and the lag metric counts
     * the wait for a slot. Absent until the first re-arm; cleared by a retry,
     * which measures its own attempt's lateness.
     */
    firstDueAt?: number;

    /**
     * The `ns:fn` path of the function to dispatch on fire. Absent when the job
     * targets a durable workflow/agent instead — see {@link ScheduleRecord.workflow}.
     * Exactly one of `functionPath` / `workflow` is set.
     */
    functionPath?: string;
    id: string;

    /**
     * Scheduler/workpool instance name the job was enqueued through. Echoed in
     * the dispatch payload so the runtime can call back the SAME DO instance's
     * `/complete` to release a pooled slot. Absent for the default instance.
     */
    instanceName?: string;

    /**
     * Logical workpool this job belongs to (set by {@link Workpool.enqueue}).
     * When present, the SchedulerDO only dispatches the job while the pool's
     * in-flight count is below its `maxConcurrency`; otherwise it stays queued
     * and drains as slots free. Absent for plain `runAfter`/`runAt` jobs, which
     * are never concurrency-gated.
     */
    pool?: string;
    /** Per-job retry policy (see {@link RetryPolicy}); absent means DO defaults. */
    retry?: RetryPolicy;

    /**
     * The id of the user who scheduled a workflow/agent job. An agent run the job starts is
     * owned by this user, never by an `owner` in {@link ScheduleRecord.args}, which may be a
     * client's. Unlike {@link ScheduleRecord.dedupScope} it is the raw id, because the run
     * dispatches as that user. Absent for a function target and for a job no user scheduled.
     */
    runOwner?: string;
    scheduledFor: number;

    /**
     * Set when the job was scheduled with {@link RunOptions.sensitive}: the stored args stay
     * intact for the dispatch, and the SchedulerDO masks them in every record it answers.
     */
    sensitive?: true;
    shardKey?: string;

    /**
     * The workflow/agent export key (its generated class name) to start a fresh durable instance
     * of on fire (the {@link ScheduleRecord.args} become its `params`). Set
     * instead of {@link ScheduleRecord.functionPath} when the job targets a
     * workflow/agent {@link WorkflowReference}. The runtime — not the DO — owns
     * the binding, so the dispatch payload carries this through to the Worker.
     */
    workflow?: string;
}

/**
 * Where a job is in its life, as {@link Scheduler.get} reports it.
 *
 * - `pending` — waiting for its fire time, a pool slot, or a retry backoff.
 * - `running` — its dispatch is in flight right now.
 * - `succeeded` — the dispatch answered 2xx. For a function target the receiver
 * answers only after the function returned, so this is the function's success;
 * for a workflow/agent target it means the instance was STARTED, not finished —
 * follow the instance (same id) for its outcome.
 * - `failed` — the retry budget ran out and the job was dead-lettered
 * ({@link Scheduler.dead}); `deadRetry` returns it to `pending`.
 * - `canceled` — removed by {@link Scheduler.cancel}.
 */
export type ScheduledJobState = "canceled" | "failed" | "pending" | "running" | "succeeded";

/**
 * A job as {@link Scheduler.get} sees it: the record plus its lifecycle state.
 * Terminal states (`succeeded`, `canceled`, and a purged `failed`) are kept for
 * a bounded retention window after `completedAt`, then answer `null`.
 */
export interface ScheduledJobView extends ScheduleRecord {
    /** When the job reached its terminal state (epoch ms). Absent while `pending`/`running`. */
    completedAt?: number;
    state: ScheduledJobState;
}

/**
 * How one cron fire ended. `skipped` is a tick that did not run: the previous
 * run of the same cron was still in flight (`reason: "in-flight"`), or the
 * deployment was paused (`reason: "paused"`).
 */
export type CronRunStatus = "failed" | "skipped" | "succeeded";

/** One recorded fire of a code-defined cron job (`cronJobs()`), as the SchedulerDO's `/cron/runs` reports it. */
export interface CronRunRecord {
    /** Run time in ms; `0` for a skipped tick. */
    durationMs: number;
    /** When the run finished, or when the tick was skipped (epoch ms). */
    endedAt: number;
    /** The thrown message of a `failed` run. */
    error?: string;
    /** The `cronJobs()` name. */
    name: string;
    /** Why a tick was `skipped`: the previous run still held the lease, or the deployment was paused. */
    reason?: "in-flight" | "paused";
    runId: string;
    /** Ticks of the same cron skipped while this run held the lease; on a `skipped` row, the consecutive ticks it stands for. */
    skipped: number;
    /** When the run began, or the first tick of a `skipped` row's streak (epoch ms). */
    startedAt: number;
    status: CronRunStatus;
}

/** A cron run that holds its lease right now. */
export interface CronRunInFlight {
    name: string;
    /** When the run last said it was still alive; the lease lapses fifteen minutes after this, or after `startedAt` when it never did. */
    renewedAt?: number;
    runId: string;
    /** Ticks skipped so far because this run was still going. */
    skipped: number;
    startedAt: number;
}

export interface Scheduler {
    /**
     * Stop a job that is waiting or running. On `ctx.scheduler` inside a mutation the call is held
     * until the commit and dropped on a rollback, so `cancelled` says whether the job could be
     * cancelled when the handler asked.
     */
    cancel: (id: string) => Promise<{ cancelled: boolean }>;

    /**
     * Jobs that exhausted their retry budget and were parked under `dead:`
     * (the DO's `/dead` view). Deliberately absent from {@link Scheduler.list} —
     * the park deletes the `id:` header — so this is the only view of a job
     * that failed permanently rather than being silently dropped.
     */
    dead: () => Promise<ScheduleRecord[]>;

    /**
     * Resurrect a parked job with a fresh attempt budget (the DO's
     * `POST /dead/retry`). `false` when the id is not parked; a racing double
     * recover is a no-op rather than an error.
     */
    deadRetry: (id: string) => Promise<boolean>;

    /**
     * Resolve a job by id with its lifecycle {@link ScheduledJobView.state} —
     * pending, running, or (for a bounded retention window) its terminal outcome.
     * `null` when the id was never scheduled or its terminal record has expired.
     */
    get: (id: string) => Promise<ScheduledJobView | null>;
    /** All pending scheduled jobs (the DO's `/list` view). */
    list: () => Promise<ScheduleRecord[]>;

    /**
     * Schedule `target` to run once, `delayMs` from now. `target` is a function
     * {@link FunctionReference} (dispatched as a one-shot) or a durable
     * {@link WorkflowReference} — the generated `workflows.<name>` /
     * `agents.<name>` ref — which starts a fresh instance on fire (args become
     * its `params`). {@link ScheduleTargetArgs} infers the accepted args from
     * whichever target was passed.
     *
     * **Resolves the job id, a bare string** — the same value `cancel`/`get`
     * take, and the same value the `ctx.scheduler` surface promises. This object
     * IS `ctx.scheduler` on the shard side (codegen installs it behind
     * `SchedulerLike`, whose `runAfter`/`runAt` are declared `Promise<string>`),
     * so resolving a `{ id, scheduledFor }` record here handed mutations an
     * object where every other gate — `@lunora/server`'s `Scheduler`,
     * `@lunora/shard-engine`'s `SchedulerLike`, `@lunora/runtime`'s httpAction
     * ctx, and the docs — said string. Nothing caught it, because the install is
     * a cast: apps wrote the object into a string column and `cancel(id)`
     * answered `{ cancelled: false }` with no error anywhere.
     *
     * The fire instant is not lost: `runAt` was handed it, and a caller that
     * needs it back reads `scheduledFor` off {@link Scheduler.get}.
     */
    runAfter: <T extends CronTarget>(delayMs: number, target: T, args: ScheduleTargetArgs<T>, options?: RunOptions) => Promise<string>;
    /** Like {@link Scheduler.runAfter} but fires at an absolute `date`/timestamp. Resolves the job id. */
    runAt: <T extends CronTarget>(date: Date | number, target: T, args: ScheduleTargetArgs<T>, options?: RunOptions) => Promise<string>;
}

/**
 * Cloudflare Durable Object data-residency jurisdiction. Widening union —
 * Cloudflare adds values over time.
 * @see https://developers.cloudflare.com/durable-objects/reference/data-location/
 */
export type DurableObjectJurisdiction = "eu" | "fedramp" | "us";

/** Subset of `DurableObjectNamespace` the package consumes. */
export interface DurableObjectNamespaceLike {
    get: (id: DurableObjectIdLike) => DurableObjectStubLike;
    idFromName: (name: string) => DurableObjectIdLike;

    /**
     * Derive a jurisdiction-restricted subnamespace. Optional because older
     * workers-types releases (and test doubles) may not expose it.
     */
    jurisdiction?: (jurisdiction: DurableObjectJurisdiction) => DurableObjectNamespaceLike;
}

export interface DurableObjectIdLike {
    toString: () => string;
}

export interface DurableObjectStubLike {
    fetch: (input: Request | string, init?: RequestInit) => Promise<Response>;
}

export interface LunoraSchedulerOptions {
    /**
     * The Worker's `env`, read only to tell a development runtime (which cannot pin a jurisdiction, so runs
     * un-pinned with one logged line) from a deployed one. Optional: inside the generated worker's isolate the
     * environment it already recorded is used. Pass it from a worker that builds a scheduler on its own.
     */
    env?: unknown;

    /**
     * The `SchedulerDO` instance this scheduler talks to. Each has its own alarm, storage and
     * concurrency, and `cancel`/`get`/`list` see only the jobs scheduled through the same one.
     * Default `default`.
     */
    instanceName?: string;

    /**
     * Pin the SchedulerDO (durable timers + cron state) to a Cloudflare
     * data-residency jurisdiction. Pass the same value as the worker's
     * `jurisdiction` so scheduled state co-resides with app data. Omit it to follow the
     * jurisdiction the app declared on its schema (none declared: the un-pinned global
     * namespace); `false` keeps the un-pinned namespace even then.
     */
    jurisdiction?: DurableObjectJurisdiction | false;

    /**
     * Binding to the `SchedulerDO` durable object namespace.
     *
     * The origin the DO dispatches back to is NOT passed here: it reads
     * `env.LUNORA_ORIGIN_URL` off its own binding at fire time, because a
     * caller-supplied dispatch target would be an SSRF vector.
     */
    namespace: DurableObjectNamespaceLike;

    /**
     * The instance that holds the deployment's pause flag and the registry of
     * named instances: the worker's `schedulerInstanceName`. Default `default`.
     * A named instance registers there the first time it is addressed, so a
     * pause reaches it and an instance created during a pause starts paused.
     */
    primaryInstanceName?: string;
}

/** Per-enqueue options for a {@link Workpool}. Extends {@link RunOptions} minus the implicit `pool` (the pool sets that). */
export interface EnqueueOptions {
    /** Run the job no sooner than this delay (ms) from now. Default `0` (next drain). */
    delayMs?: number;
    /** Per-job retry policy. Falls back to the DO's built-in defaults when omitted. */
    retry?: RetryPolicy;
    /** The shard the job runs on. Omitted, the default shard: a pool has no shard of its own. */
    shardKey?: string;
}

/**
 * Options for `createWorkpool`. Mirrors {@link LunoraSchedulerOptions}
 * (same `namespace` / `instanceName`) plus the bounded-concurrency
 * controls. A workpool is a NAMED logical pool inside the existing SchedulerDO —
 * it needs no extra Durable Object or wrangler binding beyond the SchedulerDO
 * the scheduler already uses.
 */
export interface WorkpoolOptions extends LunoraSchedulerOptions {
    /**
     * Maximum number of jobs from this pool that may be in flight at once.
     * Excess enqueues are persisted and drain as slots free. Must be a positive
     * integer.
     */
    maxConcurrency: number;

    /**
     * Pool name — the concurrency counter is keyed by this inside the
     * SchedulerDO storage (`pool:<name>`). Default `default`.
     */
    name?: string;
}

/**
 * Bounded-concurrency action queue (Lunora equivalent of `@convex-dev/workpool`).
 * Built on the existing SchedulerDO: `enqueue` schedules a job tagged with this
 * pool's name; the DO caps simultaneous dispatch at `maxConcurrency` and queues
 * the rest durably.
 */
export interface Workpool {
    /** Cancel a queued/in-flight pool job by id. */
    cancel: (id: string) => Promise<{ cancelled: boolean }>;

    /**
     * Enqueue `function_(args)` into the pool. Resolves with the durable job id
     * and the time it was scheduled for (it may not run immediately if the pool
     * is at capacity).
     */
    enqueue: <F extends SchedulableReference>(function_: F, args: ArgsOf<F>, options?: EnqueueOptions) => Promise<{ id: string; scheduledFor: number }>;
    /** The pool's name (the `pool:<name>` storage key suffix). */
    readonly name: string;
    /** Inspect the pool's current state — `inFlight` slots used and the configured `maxConcurrency`. */
    status: () => Promise<{ inFlight: number; maxConcurrency: number; queued: number }>;
}

// --- Cloudflare Queues-backed workpool ------------------------------------
//
// A second, lighter workpool that leans on Cloudflare Queues for concurrency,
// retries, and dead-lettering (configured in `wrangler.jsonc`, not code). It
// has NO hard concurrency cap, per-job cancel, or per-job status — reach for
// the SchedulerDO-based {@link Workpool} when you need those. All binding types
// are declared structurally so the package needs no `@cloudflare/workers-types`.

/** Per-message options for {@link QueueLike.send} — the subset Lunora uses. */
export interface QueueSendOptionsLike {
    /** Delay delivery to the consumer by this many seconds. */
    delaySeconds?: number;
}

/** One message in a `sendBatch` call. */
export interface QueueSendRequestLike<Body = unknown> {
    body: Body;
    delaySeconds?: number;
}

/** Producer side of a Cloudflare Queue binding (the `env` queue binding). */
export interface QueueLike<Body = unknown> {
    send: (body: Body, options?: QueueSendOptionsLike) => Promise<void>;
    sendBatch: (messages: Iterable<QueueSendRequestLike<Body>>, options?: QueueSendOptionsLike) => Promise<void>;
}

/** One delivered Cloudflare Queue message (consumer side). */
export interface QueueMessageLike<Body = unknown> {
    /** Marks the message delivered (won't be retried). */
    ack: () => void;
    /** 1-based count of delivery attempts so far. */
    readonly attempts: number;
    readonly body: Body;
    readonly id: string;
    /** Marks the message for retry on a later batch (→ dead-letter after `max_retries`). */
    retry: (options?: { delaySeconds?: number }) => void;
    readonly timestamp: Date;
}

/** A batch of messages handed to a `queue()` consumer handler. */
export interface MessageBatchLike<Body = unknown> {
    /** Mark every message delivered. */
    ackAll: () => void;
    readonly messages: ReadonlyArray<QueueMessageLike<Body>>;
    readonly queue: string;
    /** Mark every message for retry. */
    retryAll: (options?: { delaySeconds?: number }) => void;
}

/** The wire payload Lunora puts on the queue: a function dispatch. */
export interface QueueJob {
    /**
     * The call's arguments in WIRE form (`packages/wire/src/wire-codec`), so a `bigint`,
     * `Date` or bytes survives the queue's own JSON serialisation. The producers
     * encode; the shard's dispatch loop is the single decoder. A custom
     * {@link QueueDispatch} must forward this untouched — decoding it here and
     * letting the shard decode again flattens a `Date` to `{}`.
     */
    args?: Record<string, unknown>;
    functionPath: string;
    /** Routing hint forwarded to the Worker so the call lands on the right shard. */
    shardKey?: string;
}

/** Per-enqueue options for a {@link QueueWorkpool}. */
export interface QueueEnqueueOptions {
    /** Delay delivery by this many seconds (Queues-native). Default: immediate. */
    delaySeconds?: number;
    /** Routing hint — which shard the job should run against. */
    shardKey?: string;
}

/** Options for `createQueueWorkpool`. */
export interface QueueWorkpoolOptions {
    /** The Cloudflare Queue producer binding to enqueue onto. */
    queue: QueueLike<QueueJob>;
}

/**
 * Queues-backed producer: enqueue function dispatches onto a Cloudflare Queue.
 * Concurrency, retries, and dead-lettering are configured on the queue consumer
 * in `wrangler.jsonc` (`max_concurrency` / `max_retries` / `dead_letter_queue`),
 * not here — that's the whole point of using Queues over the DO workpool.
 */
export interface QueueWorkpool {
    /** Enqueue a single `fn(args)` dispatch. */
    enqueue: <F extends SchedulableReference>(function_: F, args: ArgsOf<F>, options?: QueueEnqueueOptions) => Promise<void>;
    /** Enqueue many dispatches in one `sendBatch`. Each job names its function `ref`. */
    enqueueBatch: (
        jobs: ReadonlyArray<{ args?: Record<string, unknown>; ref: FunctionReference; shardKey?: string }>,
        options?: QueueSendOptionsLike,
    ) => Promise<void>;
}

/**
 * Dispatches a single {@link QueueJob} — the consumer's per-message worker.
 * `messageId` is the queue message's native id, threaded through so the
 * dispatcher can attribute a failure to the exact message that caused it.
 */
export type QueueDispatch = (job: QueueJob, messageId?: string) => Promise<void>;

/** Options for `createQueueConsumer`. */
export interface QueueConsumerOptions {
    /** How each job is executed; e.g. the `httpDispatcher`. */
    dispatch: QueueDispatch;

    /**
     * The consumer's `max_retries` as deployed in `wrangler.jsonc`, which a
     * consumer cannot read at runtime. Used only to recognise a message's last
     * delivery, where a declined dispatch is re-enqueued through `requeue` (or
     * logged as the drop or dead-letter it becomes without one). Defaults to
     * Cloudflare's default of 3.
     */
    maxRetries?: number;

    /**
     * Re-enqueue a job whose dispatch is declined on its last delivery as a
     * copy delayed past the in-flight claim, with a fresh retry budget, instead
     * of letting it be dead-lettered or dropped while its call is still
     * running. Without it that loss is only logged.
     *
     * `queue` is the producer binding of the queue this consumer reads (the
     * one handed to `createQueueWorkpool`). `secret` keys the MAC the copy
     * carries — pass the admin token (`LUNORA_ADMIN_TOKEN`). The copy
     * dispatches under the replaced message's id so the shard serves the
     * declined call's result, and without a valid MAC no body can claim an id.
     */
    requeue?: { queue: QueueLike<QueueJob>; secret: string };
}

/** Options for the `httpDispatcher` — the default HTTP dispatcher. */
export interface HttpDispatcherOptions {
    /** Admin bearer token the dispatch endpoint accepts (`LUNORA_ADMIN_TOKEN`). */
    adminToken: string;
    /** Injectable fetch (tests); defaults to the global. */
    fetchImpl?: typeof fetch;
    /** Origin where the Worker is mounted (the `/_lunora/scheduler/dispatch` endpoint). */
    originUrl: string;

    /**
     * Abort a job's dispatch after this many ms; the abort is retryable, so the
     * consumer retries the message. Defaults to 5 minutes — raise it for a
     * workpool running jobs that legitimately run longer, lower it to fail a
     * stuck origin faster.
     */
    timeoutMs?: number;
}
