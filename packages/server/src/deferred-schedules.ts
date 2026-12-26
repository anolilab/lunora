import { assertDedupKey, assertScheduleDelay, assertScheduleInstant, resolveScheduleId } from "@lunora/scheduler";
import { encodeArgsOrThrow } from "@lunora/wire";

import { heldCancelId } from "../../../shared/held-call-id";
import { AGENT_RUN_FUNCTION_PATH } from "../../../shared/scheduler-dispatch";

/**
 * `ctx.scheduler.runAfter(0, …)` — documented as "the deterministic equivalent
 * of an `afterCommit` hook" — held until the mutation's transaction has actually
 * committed.
 *
 * ## Why a mutation cannot just schedule
 *
 * The scheduler is an RPC to a different Durable Object: `runAt` persists the
 * job and arms an alarm the moment it is called. A mutation runs inside the
 * shard's storage transaction, which can roll back — an OCC conflict, an RLS
 * denial, a validator, a failed row halfway through a batch. The rows go away;
 * the job does not. `insert order; runAfter(0, sendReceipt); patch inventory →
 * ConflictError` sends a receipt for an order that never existed, and with a
 * zero delay the job can dispatch while the transaction is still open.
 *
 * So the facade buffers instead: while a deferral window is open (see
 * {@link beginDeferredSchedules}) a `runAfter`/`runAt` call records the call and
 * returns, and the window's settle either dispatches the buffered calls — in
 * declaration order, after the commit — or drops them.
 *
 * ## Why buffering alone is not enough
 *
 * Everything between the COMMIT and the scheduler's acknowledgement is outside
 * the transaction, and a failure there leaves writes that are durable and a job
 * that exists nowhere: the scheduler unreachable, the DO evicted mid-settle, the
 * isolate killed. That is not merely an error the caller sees — the mutation's
 * replay-dedup row commits INSIDE the span, so the client's retry short-circuits
 * on it and is told the mutation succeeded. The job is lost with nothing
 * reported.
 *
 * So a buffered call also takes out durable custody ({@link ScheduleOutbox}) as
 * it is buffered — inside the transaction, next to the writes — and releases it
 * only once the scheduler has the job. What survives a settle is precisely the
 * set of jobs that were promised and not enqueued, and the host retries them
 * until they land. The id is decided before the call, so a retry of a job that
 * did land is refused as a duplicate rather than double-scheduled.
 *
 * ## The job id
 *
 * `runAfter`/`runAt` answer the job id, and a handler routinely stores it on the
 * row it just wrote so it can `cancel` later. A buffered call has not reached the
 * scheduler yet, so it cannot have the id the scheduler would mint — and a
 * promise resolved at flush time is worse than useless: awaiting it inside the
 * mutation would deadlock on a flush that runs after the handler returns.
 *
 * The facade therefore decides the id itself — through `resolveScheduleId`, the
 * same rule the SchedulerDO applies, so a caller's own `options.id` is honoured
 * exactly where the DO would honour it — and passes it to the underlying
 * scheduler when the call is finally made (`@lunora/scheduler`'s `RunOptions.id`).
 * The value a handler is handed is the id the job really gets, deferred or not:
 * outside a mutation the id came from the caller or the DO, and inside one it
 * must answer the same way rather than silently replacing it with a fresh UUID.
 *
 * ## Why the window is open/close rather than "is this a mutation ctx"
 *
 * `ctx.runMutation` hands the CALLER's context to the callee, so a mutation
 * reached from an action runs with the action's `ctx` — and, since that
 * composition opens its own transaction, its schedules must be deferred too
 * while the action's own schedules stay immediate. The window tracks the
 * transaction, not the context's kind; the facade is installed on every dispatch
 * that can host a mutation handler, exactly like the deferred-delete queue.
 *
 * ## Why each window owns its own buffer
 *
 * One buffer per FACADE with a depth counter — which is what this was — makes
 * every transaction reachable through a context share one list, and the two
 * halves of that are both wrong. A window that settles as rolled back while
 * another is still open used to return without draining, so its jobs stayed in
 * the shared list and the next window to commit dispatched them: work whose
 * writes are gone. And the mirror image, an outermost rollback, spliced the
 * whole list — discarding jobs a sibling had already committed. A ctx is shared
 * (`ctx.runMutation` hands it down) and an action need not await the mutation it
 * composes, so both orderings are reachable from ordinary code.
 *
 * So a window is a buffer: the calls made while it is the innermost open one are
 * its own, a rollback drops only those, and a commit either dispatches them (no
 * enclosing window) or hands them to the window that will commit on its behalf.
 *
 * ## What else a window holds
 *
 * `cancel`, because "replace the pending job" is a cancel and a schedule: sent at
 * once, the cancel survived a rollback that dropped the replacement, and nothing
 * was left to run. And queue sends (`deferred-queue-sends.ts`), which leave the
 * shard the same way a job does.
 */

/** A held call as the outbox stores it. What it means depends on the kind of id it is stored under; see `shared/held-call-id.ts`. */
interface HeldCallEnvelope {
    args: unknown;
    options: Record<string, unknown> | undefined;
    target: unknown;
    when: number;
}

/**
 * A buffered call, ready to be replayed against the real scheduler or queue.
 *
 * The `id` rides along because the window owes the outbox a `forget(id)` on both
 * exits — the call landed, or the window it belonged to was dropped — and the
 * closure alone cannot say which entry it is. The envelope does so custody can be
 * taken again when a nested rollback undoes the cancel that ended it.
 */
interface PendingCall {
    envelope: HeldCallEnvelope;
    id: string;
    run: () => Promise<unknown>;

    /** What `record` answered for this call, so its hand-off can be told apart from another call under the same id. */
    token: string | undefined;
}

/**
 * Durable custody for a buffered schedule, between the COMMIT and the moment the
 * scheduler accepts the job.
 *
 * A structural mirror of `@lunora/shard-engine`'s `ScheduleOutbox`, for the same
 * reason {@link SchedulerLike} below mirrors rather than imports: this type
 * appears in `withDeferredSchedules`'s exported signature, and naming a
 * `@lunora/shard-engine` type there pulls that package into the declaration
 * bundle of everything that re-exports this one. `@lunora/do` supplies the real
 * implementation and the shapes match structurally.
 *
 * The two halves land on opposite sides of the COMMIT on purpose. `record` runs
 * while the handler is still inside its transaction, so the entry is durable
 * exactly when the writes are and rolls back with them; `forget` runs after the
 * dispatch settles. What survives is precisely the set of jobs that were promised
 * and not enqueued.
 *
 * Optional throughout: a ctx with no outbox (a unit harness, a host with no
 * store) keeps the previous best-effort behaviour rather than failing to build.
 */
interface ScheduleOutbox {
    /**
     * The schedule-rate budget for `target`, asked once per target per dispatch. Returns the
     * instant a schedule to `target` may not fire before, or `undefined` when within budget.
     * Never throws: a deferral only ever moves a job later.
     */
    admit: (target: string) => number | undefined;

    /** Release custody — the scheduler has the job, or the window that owned it was dropped. */
    forget: (id: string) => void;

    /**
     * Run one post-commit hand-off under the store's eye and release custody when it lands, so an
     * operator who drops the entry while the call is still awaiting the scheduler is seen, and the
     * job is taken back out when it lands. A failure it will retry is its own to log, and it
     * resolves: the write is durable and the job is kept. It rejects with one the caller has to see.
     * When absent the facade runs the call and `forget`s the id, and every failure is the caller's.
     */
    handOff?: (id: string, run: () => Promise<unknown>, token?: string) => Promise<void>;

    /**
     * Take custody of one buffered call. Runs INSIDE the transaction, so a throw
     * here rolls the mutation back — which is the right answer, and the only
     * moment at which failing is free.
     *
     * `when` is always the ABSOLUTE instant, even for a `runAfter`: a delay
     * replayed after an hour in custody would fire an hour late, and the retry has
     * to reproduce the fire time the caller asked for, not the wait.
     */
    record: (id: string, envelope: HeldCallEnvelope) => string | undefined;

    /** Ask the host to wake its retry loop — called when a dispatch left entries behind. */
    wake: () => void;
}

/** One open deferral window: one transaction's buffered calls. */
interface ScheduleWindow {
    /** Cleared by the window's own settle, so a second settle is a no-op rather than a second drain. */
    open: boolean;
    /** The window that was innermost when this one opened — the transaction whose commit this one rides. */
    parent: ScheduleWindow | undefined;
    pending: PendingCall[];
    /** Puts back the enclosing windows' jobs this one cancelled, should it roll back while they still commit. */
    restores: (() => void)[];
}

interface ScheduleQueue {
    /**
     * The schedule-rate decision per target, taken on the first call to that target in
     * this facade (one dispatch). `undefined` as a value means admitted.
     */
    decisions: Map<string, number | undefined>;

    /**
     * The innermost window still open, or `undefined` when calls go straight
     * through — an action schedules immediately, as documented.
     */
    innermost: ScheduleWindow | undefined;
    /** Durable custody for this facade's buffered calls; absent on a harness with no store. */
    outbox: ScheduleOutbox | undefined;
}

/**
 * Per-facade queues, keyed on the facade itself — a `WeakMap` for the same
 * reason the deferred-delete queue is one: `ctx.scheduler` is handed to user code
 * and a queue stamped onto it would show up in anything that walks the context.
 */
const queues = new WeakMap<object, ScheduleQueue>();

/**
 * Name a schedule target for an error message — a bare `"ns:fn"` string, a
 * function reference's path, or a workflow/agent binding. Mirrors
 * `@lunora/scheduler`'s own `targetLabel`, which cannot be imported: it is
 * module-private there, and the point of naming the target is that the message is
 * useful, not that the two spellings are shared.
 */
const scheduleTargetLabel = (target: unknown): string => {
    if (typeof target === "string") {
        return target;
    }

    const reference = (target ?? {}) as { __lunoraRef?: unknown; binding?: unknown };
    const named = reference.__lunoraRef ?? reference.binding;

    return typeof named === "string" ? named : "<unknown>";
};

/**
 * Mark an error raised after the commit, so a caller can tell it from a rolled-back mutation and does
 * not run the write again.
 */
const markCommitted = (error: unknown): Error => {
    if (typeof error === "object" && error !== null) {
        Object.assign(error, { committed: true });
    }

    return error as Error;
};

/** The nearest window up the chain that has not settled yet, if any. */
const enclosingWindow = (from: ScheduleWindow | undefined): ScheduleWindow | undefined => {
    let candidate = from;

    while (candidate !== undefined && !candidate.open) {
        candidate = candidate.parent;
    }

    return candidate;
};

/** Every window that has not settled, from `from` outwards. */
const openWindows = (from: ScheduleWindow | undefined): ScheduleWindow[] => {
    const windows: ScheduleWindow[] = [];

    for (let window = enclosingWindow(from); window !== undefined; window = enclosingWindow(window.parent)) {
        windows.push(window);
    }

    return windows;
};

/** The newest call held under `id` and the window that holds it. */
const findHeldCall = (from: ScheduleWindow | undefined, id: string): { call: PendingCall; owner: ScheduleWindow } | undefined => {
    for (const owner of openWindows(from)) {
        const call = owner.pending.findLast((candidate) => candidate.id === id);

        if (call !== undefined) {
            return { call, owner };
        }
    }

    return undefined;
};

/** Take a call out of the window that holds it, and out of custody. */
const dropHeldCall = (queue: ScheduleQueue, owner: ScheduleWindow, call: PendingCall): number => {
    const index = owner.pending.indexOf(call);

    owner.pending.splice(index, 1);
    queue.outbox?.forget(call.id);

    return index;
};

/**
 * Hold a call until the transaction `window` belongs to commits, taking custody of it on the way.
 * Buffered against the window that is innermost at the call, so it is dropped only if THAT
 * transaction rolls back.
 */
const holdCall = (queue: ScheduleQueue, window: ScheduleWindow, id: string, envelope: HeldCallEnvelope, run: () => Promise<unknown>): PendingCall => {
    const call: PendingCall = { envelope, id, run, token: queue.outbox?.record(id, envelope) };

    window.pending.push(call);

    return call;
};

/**
 * Hold `run` until the transaction open on `scheduler` commits. For the calls that leave the shard
 * through something other than the scheduler, but have to land with the same commit.
 * @returns `false` when no transaction is open, so the caller makes the call itself
 */
const holdUntilCommit = (scheduler: object, id: string, envelope: HeldCallEnvelope, run: () => Promise<unknown>): boolean => {
    const queue = queues.get(scheduler);

    if (queue?.innermost === undefined) {
        return false;
    }

    holdCall(queue, queue.innermost, id, envelope, run);

    return true;
};

/** Whether a call on `scheduler` would be held right now. */
const isHoldingCalls = (scheduler: object): boolean => queues.get(scheduler)?.innermost !== undefined;

/** The slice of a function context the window needs. */
interface DeferredScheduleContext {
    scheduler?: unknown;
}

/**
 * The scheduler surface the facade wraps — the methods it intercepts, plus
 * whatever else the concrete scheduler carries (spread through untouched). `cancel`
 * and `get` are optional because a scheduler double may have neither.
 *
 * A structural mirror rather than an import: `@lunora/scheduler`'s `Scheduler`,
 * `@lunora/shard-engine`'s `SchedulerLike` and the test harness's fake all reach
 * here, and their `target`/`args` parameters disagree. `never` parameters accept
 * every one of them while still pinning the shape and the `Promise<string>` a
 * caller depends on.
 *
 * `args` is REQUIRED here and that is load-bearing, not a typo. A parameter
 * declared optional widens to `never | undefined` — i.e. `undefined` — and
 * `undefined` is not assignable to the `ScheduleTargetArgs<T>` that
 * `@lunora/scheduler`'s `Scheduler.runAfter`/`runAt` require, so with `args?`
 * the one scheduler this facade exists to wrap was the one scheduler that could
 * not be passed to it: `withDeferredSchedules(createScheduler(env))` failed to
 * compile and every real call site had to cast. Required, `never` is assignable
 * to anything, so the real `Scheduler`, the shard-engine mirror (whose `args` IS
 * optional) and the harness fake all satisfy it.
 */
interface SchedulerLike {
    cancel?: (id: string) => Promise<unknown>;
    get?: (id: string) => Promise<unknown>;
    runAfter: (delayMs: number, target: never, args: never, options?: never) => Promise<string>;
    runAt: (timestampMs: number, target: never, args: never, options?: never) => Promise<string>;
}

/**
 * A call's due time once the schedule-rate budget has deferred it. Never earlier than
 * asked: `runAfter` is a delay, so it is compared against the window's end as a delay too.
 */
const deferredWhen = (method: "runAfter" | "runAt", when: number, deferredTo: number): number =>
    method === "runAfter" ? Math.max(when, deferredTo - Date.now()) : Math.max(when, deferredTo);

/**
 * One post-commit call. Accepted means custody ends; anything still in the outbox after the drain
 * is a job the caller was told it had and the scheduler does not, which the retry loop is for.
 * An outbox with `handOff` runs the call itself so a concurrent drop is seen.
 */
const handOffDeferred = async (outbox: ScheduleOutbox | undefined, { id, run, token }: PendingCall): Promise<void> => {
    if (outbox?.handOff !== undefined) {
        await outbox.handOff(id, run, token);

        return;
    }

    await run();
    outbox?.forget(id);
};

/**
 * Hand over every buffered call, in declaration order.
 * @returns the failures the caller has to see; an outbox that keeps the job absorbs its own
 */
const handOffAll = async (outbox: ScheduleOutbox | undefined, draining: ReadonlyArray<PendingCall>): Promise<unknown[]> => {
    const failures: unknown[] = [];

    for (const pendingCall of draining) {
        try {
            // eslint-disable-next-line no-await-in-loop -- declaration order is the contract: `runAfter(0, a)` then `runAfter(0, b)` must enqueue a before b
            await handOffDeferred(outbox, pendingCall);
        } catch (error) {
            failures.push(error);
        }
    }

    if (failures.length > 0) {
        // Entries survived this drain, so the host's retry loop has work.
        outbox?.wake();
    }

    return failures;
};

/**
 * The caller's options with the scheduling user's id set as `dedupUserId`, which `@lunora/scheduler`'s
 * client hashes into the key's dedup scope and, for a workflow job, also posts raw as the owner of the
 * agent run it starts. A `dedupUserId` the caller passed itself is dropped when there is no user, so
 * app code can choose neither the scope its key is deduped in nor whom a scheduled run belongs to.
 */
const withDedupUser = (options: Record<string, unknown> | undefined, userId: (() => string | undefined) | undefined): Record<string, unknown> | undefined => {
    const user = userId?.();

    if (user !== undefined && user.length > 0) {
        return { ...options, dedupUserId: user };
    }

    // `in`, not an own-property check: one reached through the prototype would reach the client too.
    return options === undefined || !("dedupUserId" in options)
        ? options
        : Object.fromEntries(Object.entries(options).filter(([key]) => key !== "dedupUserId"));
};

/**
 * The caller's options with the shard the job runs on settled: the one it named, else the shard that
 * schedules it, because that is where the rows the job is about are. `null` asks for the default
 * shard, which only the worker knows, so it is sent as no key at all. Settled before custody is
 * taken, so a replay runs where the live call would have.
 */
const withScheduleShard = (label: string, options: Record<string, unknown> | undefined, shardKey: string | undefined): Record<string, unknown> | undefined => {
    const named = options?.["shardKey"];

    if (named === null) {
        return { ...options, shardKey: undefined };
    }

    // The agent run-start mutation reads the agent threads, which only the default shard has; the worker refuses it anywhere else.
    return named !== undefined || shardKey === undefined || label === AGENT_RUN_FUNCTION_PATH ? options : { ...options, shardKey };
};

/**
 * Wrap a scheduler so `runAfter`/`runAt`/`cancel` can be held for a transaction.
 *
 * Call once per dispatch, OUTSIDE the read-stamping wrapper: the spread reads
 * through that proxy's `get` trap, so `get`/`list` stay stamped.
 *
 * Generic so the facade comes back as the SAME scheduler type it was handed:
 * every other method is spread through unchanged, and a caller
 * that had to widen to `unknown` and cast back — the generated shard among them
 * — could not be type-checked against the contract this docblock describes.
 * @param scheduler the `ctx.scheduler` implementation to wrap
 * @param outbox durable custody for buffered calls; absent on a harness with no store
 * @param userId reads the user the call is scheduled for, at each call; the raw id is fixed in
 * the custody record, so a replay with no identity still lands in the same dedup scope
 * @param shardKey the shard this scheduler belongs to: where a job that names no `shardKey` runs
 */
const withDeferredSchedules = <S extends SchedulerLike>(scheduler: S, outbox?: ScheduleOutbox, userId?: () => string | undefined, shardKey?: string): S => {
    const inner = scheduler as unknown as Record<string, unknown>;
    const queue: ScheduleQueue = { decisions: new Map(), innermost: undefined, outbox };

    const call = (method: "runAfter" | "runAt", when: number, target: unknown, args: unknown, options: unknown): Promise<string> =>
        (inner[method] as (when: number, target: unknown, args: unknown, options: unknown) => Promise<string>).call(inner, when, target, args, options);

    const schedule = (
        method: "runAfter" | "runAt",
        when: number,
        target: unknown,
        args: unknown,
        callerOptions: Record<string, unknown> | undefined,
    ): Promise<string> => {
        const label = scheduleTargetLabel(target);
        const options = withDedupUser(withScheduleShard(label, callerOptions, shardKey), userId);
        // The schedule-rate budget, decided once per target per dispatch. A fan-out of many
        // jobs to one target from one invocation is one decision, so it is never deferred
        // piecemeal. A deferral only moves the job later: a job already due after the
        // deferral keeps its time. See schedule-rate-breaker.ts in `@lunora/do`.
        if (!queue.decisions.has(label)) {
            queue.decisions.set(label, queue.outbox?.admit(label));
        }

        const deferredTo = queue.decisions.get(label);
        const due = deferredTo === undefined ? when : deferredWhen(method, when, deferredTo);

        const open = queue.innermost;

        if (open === undefined) {
            return call(method, due, target, args, options);
        }

        // Decided here so the handler gets the real id synchronously; the
        // underlying scheduler is told to use it when the call is replayed. A
        // caller's own `options.id` survives — `resolveScheduleId` is the rule the
        // SchedulerDO applies, so the id answered here is the id the record is
        // stored under, and an id already taken still reaches the DO's refusal.
        const id = resolveScheduleId(options?.id);
        // Fixed with the custody record, so the live call and every replay of it carry one key: a
        // replay of a hand-off that did land (its answer lost) is then answered from the first run.
        // A caller's key is checked here, inside the transaction: refused at hand-off it would park
        // a job whose mutation already committed.
        const custodied = { ...options, dedupKey: assertDedupKey(options?.["dedupKey"]) ?? `${id}-${crypto.randomUUID().replaceAll("-", "")}` };

        // Durable custody, taken HERE — while the handler is still inside its
        // transaction. That placement is the whole point: the entry commits with
        // the writes, rolls back with them, and is what the shard retries from when
        // the dispatch below never happens (the scheduler unreachable, the isolate
        // gone). Deferring the record to the settle would put it back outside the
        // transaction, next to the failure it exists to survive.
        //
        // The encode runs here for the same reason. `@lunora/scheduler` encodes
        // `args` on its way to the DO and refuses a value the codec cannot carry;
        // doing it at settle time made that refusal land AFTER the commit, on a
        // mutation that had already succeeded. Encoded here it rolls the mutation
        // back, which is the answer a caller can act on.
        const envelope: HeldCallEnvelope = {
            // `?? {}`: an absent `args` would be dropped from the stored JSON, and the retry loop refuses a row without one.
            args: encodeArgsOrThrow(`ctx.scheduler.${method}`, scheduleTargetLabel(target), args ?? {}),
            options: custodied,
            target,
            // Whole milliseconds, rounded up — the instant `@lunora/scheduler`'s
            // `runAt` stores, so the replay and the live call agree. `due` already
            // carries any schedule-rate deferral, so custody and the call agree on it.
            when: Math.ceil(method === "runAfter" ? Date.now() + due : due),
        };

        holdCall(queue, open, id, envelope, async () => call(method, due, target, args, { ...custodied, id }));

        return Promise.resolve(id);
    };

    const cancel = async (id: string): Promise<unknown> => {
        const cancelNow = async (): Promise<unknown> => (inner["cancel"] as (jobId: string) => Promise<unknown>).call(inner, id);
        const open = queue.innermost;

        if (open === undefined) {
            return cancelNow();
        }

        // Scheduled by this transaction and not handed over yet, so there is nothing to ask the scheduler.
        const scheduled = findHeldCall(open, id);

        if (scheduled !== undefined) {
            const { call: held, owner } = scheduled;
            const index = dropHeldCall(queue, owner, held);

            if (owner !== open) {
                open.restores.push(() => {
                    // Where the owner's calls are now: with itself, or with the window it settled into.
                    const heir = enclosingWindow(owner);

                    if (heir !== undefined) {
                        held.token = queue.outbox?.record(held.id, held.envelope);
                        heir.pending.splice(heir === owner ? index : heir.pending.length, 0, held);
                    }
                });
            }

            return { cancelled: true };
        }

        const cancelId = heldCancelId(id);

        if (findHeldCall(open, cancelId) !== undefined) {
            return { cancelled: false };
        }

        // Held before the scheduler is asked, so a schedule under the same id that follows without
        // awaiting this one still goes out behind it.
        const held = holdCall(queue, open, cancelId, { args: {}, options: undefined, target: id, when: Date.now() }, cancelNow);
        let live = false;

        try {
            // The real cancel answers after the commit, when the handler is gone, so the handler gets
            // what it would have been told now: a job that is waiting or running can be cancelled.
            const job = (await (inner["get"] as (jobId: string) => Promise<unknown>).call(inner, id)) as { state?: unknown } | null | undefined;

            live = job?.state === "pending" || job?.state === "running";
        } finally {
            if (!live) {
                const stillHeld = findHeldCall(open, cancelId);

                if (stillHeld?.call === held) {
                    dropHeldCall(queue, stillHeld.owner, held);
                }
            }
        }

        return { cancelled: live };
    };

    // Spread rather than a Proxy — same trade as the deferred-delete facade: the
    // scheduler is built once per dispatch and read on a hot path.
    const facade: Record<string, unknown> = {
        ...inner,
        // Without a `get` there is no answer to give before the commit, so the cancel stays as it is.
        ...(typeof inner["cancel"] === "function" && typeof inner["get"] === "function" ? { cancel } : {}),
        runAfter: (delayMs: number, target: unknown, args?: unknown, options?: Record<string, unknown>): Promise<string> => {
            // Run here rather than left to the underlying scheduler: buffered, the
            // guard would not fire until the flush — which runs AFTER the commit,
            // turning a caller's bad argument into a 500 on a mutation that already
            // succeeded.
            assertScheduleDelay(delayMs, "ctx.scheduler.runAfter");

            return schedule("runAfter", delayMs, target, args, options);
        },
        runAt: (timestampMs: number, target: unknown, args?: unknown, options?: Record<string, unknown>): Promise<string> => {
            // `runAfter`'s bound, in absolute terms, and run HERE for the same
            // reason: buffered, the underlying scheduler's guard would not fire
            // until the flush, after the commit.
            assertScheduleInstant(timestampMs, Date.now(), "ctx.scheduler.runAt");

            return schedule("runAt", timestampMs, target, args, options);
        },
    };

    Object.setPrototypeOf(facade, Object.getPrototypeOf(inner) as object | null);

    queues.set(facade, queue);

    // The facade is `inner` plus its overrides on the same prototype, so it is
    // the same scheduler by every structural measure the caller can apply.
    return facade as unknown as S;
};

/**
 * Open a deferral window on `context.scheduler` and return its settle function.
 *
 * Call it around the transaction, then settle with `true` once the commit has
 * landed (the buffered calls are dispatched, in order) or `false` when it rolled
 * back (they are dropped). The window owns the calls made while IT was the
 * innermost open one, so a rollback drops those and nothing else; on a commit an
 * enclosing window takes them over, which is how a `ctx.runMutation` inside an
 * open transaction hands its schedules to the span that actually commits them.
 *
 * A context whose scheduler was never wrapped gets an inert settle, so a caller
 * needs no branch.
 *
 * The settle NEVER stops early. It runs after the commit, so a job that fails to
 * enqueue can no longer fail the write that queued it — and abandoning the rest
 * of the batch on the first failure loses jobs the caller was told (by the id it
 * was handed) were scheduled. So every buffered call is attempted, in declaration
 * order.
 *
 * A failure the outbox will retry is not raised: the write is durable and the job
 * is still in custody, so an error would read as "nothing happened" and a caller
 * that repeated the call would write twice. What is raised, marked
 * `committed: true`, is a refusal no retry can change (`DUPLICATE_SCHEDULE_ID`,
 * `INVALID_INPUT`), and any failure nothing will retry (no outbox, or no
 * scheduler to retry through) — as itself when one job failed, so its code and
 * status survive, and as an `AggregateError` when several did.
 *
 * The caller's own post-commit work must still run: a settle that throws does not
 * excuse skipping the deferred-delete flush behind it.
 * @param context the dispatch context whose `scheduler` carries the queue
 */
const beginDeferredSchedules = (context: DeferredScheduleContext): ((committed: boolean) => Promise<void>) => {
    const { scheduler } = context;
    const queue = typeof scheduler === "object" && scheduler !== null ? queues.get(scheduler) : undefined;

    if (!queue) {
        return async (): Promise<void> => {};
    }

    const opened: ScheduleWindow = { open: true, parent: queue.innermost, pending: [], restores: [] };

    queue.innermost = opened;

    return async (committed: boolean): Promise<void> => {
        if (!opened.open) {
            return;
        }

        opened.open = false;

        // Windows settle in whatever order their transactions resolve, which is not
        // necessarily the order they opened: an action can leave a `ctx.runMutation`
        // un-awaited. So the innermost is recomputed rather than popped.
        if (queue.innermost === opened) {
            queue.innermost = enclosingWindow(opened.parent);
        }

        const draining = opened.pending.splice(0);
        const restores = opened.restores.splice(0);

        if (!committed) {
            // Dropped, so the outbox must let go too — otherwise the retry loop
            // resurrects exactly the jobs this window decided not to run. Not
            // merely belt-and-braces: a `ctx.runMutation` nested inside a mutation
            // has no savepoint, so its own throw settles it `false` while the
            // ENCLOSING span still commits, and its entries would survive.
            for (const { id } of draining) {
                queue.outbox?.forget(id);
            }

            for (const restore of restores.toReversed()) {
                restore();
            }

            return;
        }

        const enclosing = enclosingWindow(opened.parent);

        if (enclosing !== undefined) {
            // SQLite-in-DO has no savepoints: a nested dispatch shares the enclosing
            // BEGIN/COMMIT span, so it cannot commit — and must not schedule — alone.
            enclosing.pending.push(...draining);
            enclosing.restores.push(...restores);

            return;
        }

        const failures = await handOffAll(queue.outbox, draining);
        const [first, ...rest] = failures;

        if (first !== undefined) {
            // A lone failure is rethrown AS ITSELF: the SchedulerDO's refusals are
            // coded (`DUPLICATE_SCHEDULE_ID`, `INVALID_INPUT`) and that code decides
            // the status and whether the message survives redaction, all of which an
            // aggregate would bury. Several become one error naming them together,
            // because there is no single answer to give.
            throw markCommitted(
                rest.length === 0
                    ? first
                    : new AggregateError(
                          failures,
                          `ctx.scheduler: ${String(failures.length)} of ${String(draining.length)} deferred calls failed after the commit`,
                      ),
            );
        }
    };
};

export { beginDeferredSchedules, holdUntilCommit, isHoldingCalls, withDeferredSchedules };
