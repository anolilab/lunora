/**
 * `createNodeWorkflowHost` — the Node implementation of the `@lunora/workflow`
 * binding surface (`WorkflowBindingLike`, bound on the derived env under each
 * workflow's export key — its generated class name), backed
 * by the `@visulima/workflow` engine (`createRuntime`).
 *
 * # How the seam maps
 *
 * A Lunora `defineWorkflow` result (branded `isLunoraWorkflow`) is compiled into
 * a visulima `WorkflowConfig`: the handler runs through the exact same
 * `createWorkflowRunContext` assembly the Cloudflare host uses, but with the
 * native `cloudflare:workers` `WorkflowStep` replaced by an adapter over the
 * visulima `RunContext`:
 *
 * - `step.do(name, cb)` / `step.do(name, config, cb)` → `ctx.step(name, cb)` —
 * memoized + replay-safe in the visulima engine. The engine has neither
 * per-step retries nor compensation, so both are emulated inside the one
 * `ctx.step` call the adapter makes (see {@link runActivation}):
 * `config.retries` becomes an in-callback attempt loop, and `rollback` handlers
 * are collected per activation and run in reverse declaration order when the
 * instance fails. `config.timeout` is NOT emulated — see the same place for why.
 * - `step.sleep(name, duration)` / `step.sleepUntil(name, ts)` → `ctx.sleep(...)`
 * with a millisecond `Duration`. Cloudflare-style duration strings
 * ("1 minute", "2 hours", …) are parsed; `sleepUntil` in the past resolves
 * immediately.
 * - `step.waitForEvent(name, { type, timeout })` → `ctx.waitForEvent(name, type,
 * { timeout })`, resolving `{ payload, type }` and rejecting with a
 * `WorkflowTimeoutError` once `timeout` has passed.
 *
 * The runtime executes a `trigger` synchronously to completion or suspension, so
 * `create` resolves with the run already advanced as far as it can go (any
 * `sleep`/`waitForEvent` leaves it `suspended`/`waiting`). Instance status maps
 * visulima `RunStatus` → `WorkflowInstanceStatus` (`completed` → `complete`,
 * `failed` → `errored`, `suspended`/`waiting` → `waiting`); `sendEvent` maps to
 * `signal` and rejects unless the run is waiting for exactly that event name.
 *
 * Nothing here owns a timer: a due `sleep` or wait timeout resumes only when
 * `poll()` is called.
 *
 * # Known gaps (documented in `plans/234-node-host-findings.md`)
 *
 * - `pause`, `restart` throw `NOT_IMPLEMENTED` — the visulima engine has no
 * equivalent. `terminate` drops the run and writes a tombstone in its place, so
 * a later `status()` reports `terminated` instead of collapsing into the
 * `unknown` an invalid instance id also returns.
 * - **`terminate` is a barrier only within this process.** The engine has no
 * cancellation hook, so an activation already in flight still runs to
 * completion; what stops it re-animating the run is that the store handed to
 * the runtime drops writes for terminated ids. A `terminate` in another
 * process cannot do that — cross-process, the lease is the only mechanism.
 * - `create({ id })` is honoured through an alias row rather than passed to the
 * engine, which mints its own run ids: the same id twice resolves to one run
 * and `get(id)` finds it. The id is not the run id, so `instance.id` is the
 * engine's.
 * - `ctx.run` still dispatches to `/_lunora/scheduler/dispatch`, which has no
 * Node HTTP server — a workflow body that calls `ctx.run` fails at runtime.
 * - `ctx.parallel` joins only branches that finish inside `create()`. Nothing
 * here signals a parent when a child finishes later, and the engine holds one
 * pending event per run, so a branch that sleeps or waits fails the group. That
 * branch was already created by then and keeps running.
 * - The engine holds one pending suspension per run. When concurrent branches of
 * one body suspend, the first suspends the run and the others are reached again
 * on its next activation, so their sleeps start counting then.
 * - A step callback that races `step.sleep` against other work is given up when the
 * run suspends, so that other work may run again on resume.
 *
 * `store` is required rather than defaulted, because the only default available
 * is the engine's in-process `MemoryStore` and a host that silently loses every
 * run on restart should not be the thing a caller gets for saying nothing.
 * `createNodeWorkflowStore` (`./node-workflow-store`) is the durable choice;
 * `new MemoryStore()` stays available for tests, as an explicit one.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { setImmediate as nextMacrotask } from "node:timers/promises";

import { LunoraError } from "@lunora/errors";
import type {
    WorkflowBatchDeleteResult,
    WorkflowBindingLike,
    WorkflowCreateBatchError,
    WorkflowCreateBatchOptions,
    WorkflowCreateOptions,
    WorkflowInstanceLike,
    WorkflowInstanceStatus,
    WorkflowRollbackHandlerLike,
    WorkflowStatusResult,
    WorkflowStepConfigLike,
    WorkflowStepContextLike,
    WorkflowStepLike,
    WorkflowStepRollbackOptionsLike,
} from "@lunora/workflow";
import {
    createWorkflowRunContext,
    isBranchJoinStep,
    isNonRetryableError,
    isWorkflowDefinition,
    resolveWorkflowParams,
    workflowClassName,
    workflowDefaultName,
} from "@lunora/workflow";
import type { RunContext, RunStatus, WorkflowRuntime, WorkflowStore } from "@visulima/workflow";
import { createRuntime, defineWorkflow as defineVisulimaWorkflow } from "@visulima/workflow";

import type { NodeWorkflowStore } from "./node-workflow-store";
import { TERMINATED_DEFINITION_ID } from "./node-workflow-store";

const sharedCreating = new WeakMap<WorkflowStore, Map<string, Promise<WorkflowInstanceLike>>>();

/** Cloudflare's per-call cap on `Workflow.deleteBatch`, enforced here so a batch that works locally does not fail on deploy. */
const MAX_DELETE_BATCH = 100;

/** The most instances one `createBatch` call takes, as Cloudflare's binding does. */
const MAX_CREATE_BATCH = 100;

/**
 * The entries one `createBatch` call creates, after checking the 1–100 size
 * Cloudflare takes per call. `count` shares one params object across them all.
 */
const batchEntriesOf = (batchOptions: WorkflowCreateBatchOptions): ReadonlyArray<WorkflowCreateOptions> => {
    const size = "instances" in batchOptions ? batchOptions.instances.length : batchOptions.count;

    if (!Number.isInteger(size) || size < 1 || size > MAX_CREATE_BATCH) {
        throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: createBatch takes 1 to ${String(MAX_CREATE_BATCH)} instances, got ${String(size)}`);
    }

    return "instances" in batchOptions
        ? batchOptions.instances
        : Array.from({ length: batchOptions.count }, () => {
              return { params: batchOptions.params };
          });
};

/** The most due runs `poll` asks the engine for at once. It keeps asking until a page is short. */
const SWEEP_PAGE_SIZE = 100;

/** Millisecond multipliers for every duration unit the parser recognises. */
const DURATION_MS: Record<string, number> = {
    d: 86_400_000,
    day: 86_400_000,
    days: 86_400_000,
    h: 3_600_000,
    hour: 3_600_000,
    hours: 3_600_000,
    m: 60_000,
    millisecond: 1,
    milliseconds: 1,
    minute: 60_000,
    minutes: 60_000,
    ms: 1,
    s: 1000,
    second: 1000,
    seconds: 1000,
    w: 604_800_000,
    week: 604_800_000,
    weeks: 604_800_000,
    month: 2_592_000_000,
    months: 2_592_000_000,
};

/** Matches a numeric amount followed by a duration unit. */
const DURATION_PATTERN = /^(\d+(?:\.\d+)?)\s*([a-z]+)$/i;

/** Parse a Cloudflare-style `number | string` duration into milliseconds. */
const toMs = (duration: number | string): number => {
    if (typeof duration === "number") {
        // `NaN` and `Infinity` are rejected rather than clamped: both would reach
        // `context.sleep` as a wake-at the engine can never satisfy, so a run
        // sleeps forever with no error to explain it.
        if (!Number.isFinite(duration)) {
            throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: workflow duration must be finite, got ${String(duration)}`);
        }

        return Math.max(0, duration);
    }

    const match = DURATION_PATTERN.exec(duration.trim());

    if (match === null) {
        throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: unsupported workflow duration "${duration}"`);
    }

    const amount = Number(match[1]);
    const unit = (match[2] ?? "").toLowerCase();
    const perUnit = DURATION_MS[unit];

    if (perUnit === undefined) {
        throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: unsupported workflow duration "${duration}"`);
    }

    const ms = amount * perUnit;

    // A literal so large it overflows to `Infinity` ("1e400 ms") parses fine and
    // is just as unsatisfiable as an explicit `Infinity`.
    if (!Number.isFinite(ms)) {
        throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: workflow duration "${duration}" overflows`);
    }

    return Math.max(0, ms);
};

/**
 * `definitionId` of an alias row: a caller-supplied instance id pointing at the
 * run id the engine actually minted, with the real id in `snapshot`.
 *
 * `runtime.trigger` assigns run ids and accepts no override, so a caller id
 * cannot *be* the run id. It can still be honoured, which is what the binding
 * contract actually requires: `create({ id })` twice with one id yields one run,
 * and `get(id)` finds it. `ctx.spawn` depends on exactly that pair — it mints a
 * child id, calls `create({ id })`, then `get(id)` (`@lunora/workflow`'s
 * `fan-out.ts`) — so refusing the option instead of resolving it takes fan-out
 * out entirely.
 *
 * The alias lives in the store rather than a `Map` so a spawn survives the
 * restart the rest of this host is built to survive.
 */
const ALIAS_DEFINITION_ID = "@lunora/platform-node:alias";

/** How often a live named create renews its alias claim; comfortably inside the store's 30-second lease. */
const ALIAS_CLAIM_RENEW_MS = 10_000;

/** The store key of the reverse alias pointer a run carries back to its caller-supplied id. */
const aliasOfKey = (runId: string): string => `@lunora/platform-node:alias-of:${runId}`;

/** The per-attempt info a `step.do` callback receives. */
const stepContext = (name: string, count: number, attempt: number, config: WorkflowStepConfigLike): WorkflowStepContextLike => {
    return {
        attempt,
        config,
        step: { count, name },
    };
};

/** Marks an event payload this host delivered — see {@link wrapEvent}. */
const EVENT_ENVELOPE_KEY = "@lunora/platform-node:event";

/**
 * The engine resolves a timed-out wait to a bare `undefined`, which is also what
 * an event sent without a payload would resolve to. Every event this host sends
 * travels in an envelope, so a bare `undefined` can only be a timeout.
 */
const wrapEvent = (payload: unknown): Record<string, unknown> => {
    return { [EVENT_ENVELOPE_KEY]: true, payload };
};

/** The payload of a delivered event. One without the envelope came from `runtime.signal` directly, or from a run persisted before it existed. */
const unwrapEvent = (delivered: unknown): unknown => {
    if (typeof delivered === "object" && delivered !== null && (delivered as Record<string, unknown>)[EVENT_ENVELOPE_KEY] === true) {
        return (delivered as { payload?: unknown }).payload;
    }

    return delivered;
};

/** The error a timed-out wait rejects with, under the name Cloudflare's Workflows runtime gives it. */
const eventTimeoutError = (name: string, type: string): Error => {
    const error = new Error(`@lunora/platform-node: step.waitForEvent("${name}") timed out waiting for event "${type}"`);

    error.name = "WorkflowTimeoutError";

    return error;
};

/**
 * Whether `error` is how the engine suspends a run. Matched by name because the
 * engine's package entry exports neither the class nor its predicate.
 */
const isSuspendSignal = (error: unknown): boolean => error instanceof Error && error.name === "SuspendSignal";

/** Separates a repeated step name from its occurrence in an engine step id. Cloudflare refuses control characters in a step name, and so does the adapter for this one. */
const REPEAT_SEPARATOR = "\u001F";

/**
 * The engine step that records when a run was created, so that `event.timestamp`
 * is the same on every activation, as Cloudflare's is. `@lunora/workflow` builds
 * the replay-dedup ids from it, so a fresh value per activation would give a
 * replayed body new ids. The separator keeps it apart from every step id the
 * adapter makes.
 */
const CREATED_AT_STEP = `${REPEAT_SEPARATOR}createdAt`;

/** Count one more use of `name` and return its 1-based occurrence. */
const nextOccurrence = (counts: Map<string, number>, name: string): number => {
    const occurrence = (counts.get(name) ?? 0) + 1;

    counts.set(name, occurrence);

    return occurrence;
};

/** What a suspended or finished activation answers a call that must not continue: nothing. */
const never = async <T>(): Promise<T> =>
    new Promise<T>(() => {
        /* deliberately left pending */
    });

/** Config a `step.do` with no `config` argument runs under — one attempt, no retry. */
const DEFAULT_STEP_CONFIG: WorkflowStepConfigLike = { retries: { limit: 1 } };

/**
 * The longest delay Node's timers honour. Anything above it is silently taken
 * as 1 ms, so an unclamped oversized backoff fires on the next tick — turning
 * the pause that was meant to spare a failing dependency into back-to-back
 * retries. A `delay` of "1 month" alone is already past this, so the finite
 * `retries.limit` guard does not put it out of reach.
 */
const MAX_TIMER_MS = 2_147_483_647;

/**
 * Wait `ms` before the next attempt, capped at {@link MAX_TIMER_MS}. The cap is
 * a ceiling, not a fix for the underlying limit: the backoff is an in-process
 * `setTimeout`, so a wait anywhere near it outlives the activation's lease
 * regardless. Clamping only keeps an oversized backoff from becoming no backoff.
 */
const delay = async (ms: number): Promise<void> =>
    new Promise((resolve) => {
        setTimeout(resolve, Math.min(ms, MAX_TIMER_MS));
    });

/**
 * The pause before attempt `attempt + 1`, from the step's `backoff` and base
 * `delay`. `constant` is the default, matching Cloudflare's `WorkflowBackoff`.
 */
const backoffMs = (base: number, backoff: "constant" | "exponential" | "linear" | undefined, attempt: number): number => {
    switch (backoff) {
        case "exponential": {
            return base * 2 ** (attempt - 1);
        }
        case "linear": {
            return base * attempt;
        }
        default: {
            return base;
        }
    }
};

/**
 * The pause before attempt `attempt + 1`. A `retries.delay` function computes
 * the whole wait from the failure, so `backoff` does not scale it — matching
 * Cloudflare, which hands it the failed attempt's context and error.
 */
const retryWaitMs = async (
    config: WorkflowStepConfigLike,
    baseDelay: number,
    attempt: number,
    context: WorkflowStepContextLike,
    error: unknown,
): Promise<number> => {
    const configuredDelay = config.retries?.delay;

    if (typeof configuredDelay === "function") {
        return toMs(await configuredDelay({ ctx: context, error: error instanceof Error ? error : new Error(String(error)) }));
    }

    return backoffMs(baseDelay, config.retries?.backoff, attempt);
};

/** One registered `rollback`. Registered when its step starts, so it covers a step that failed or could not finish. */
interface Compensation {
    /** The latest attempt's context. */
    context: WorkflowStepContextLike;
    handler: WorkflowRollbackHandlerLike;
    name: string;
    /** What the step returned, or `undefined` when it failed or could not finish. */
    output: unknown;
}

/**
 * Run every registered compensation, newest step first — the saga unwind
 * Cloudflare performs natively when an instance fails.
 *
 * A handler that throws is swallowed deliberately: the instance's own error is
 * what the run reports and what the caller acts on, and one failed compensation
 * must not mask it nor strand the compensations still queued behind it.
 */
const compensate = async (entries: ReadonlyArray<Compensation>, cause: unknown): Promise<void> => {
    const error = cause instanceof Error ? cause : new Error(String(cause));

    for (const entry of entries.toReversed()) {
        try {
            // eslint-disable-next-line no-await-in-loop -- compensations must unwind in order, not concurrently
            await entry.handler({ ctx: entry.context, error, output: entry.output, stepName: entry.name });
        } catch {
            /* see above */
        }
    }
};

/** Map a visulima `RunStatus` onto the Lunora `WorkflowInstanceStatus` vocabulary. */
const mapStatus = (status: RunStatus): WorkflowInstanceStatus => {
    switch (status) {
        case "completed": {
            return "complete";
        }
        case "failed": {
            return "errored";
        }
        default: {
            return "waiting";
        }
    }
};

/**
 * Run one activation of a workflow body against a visulima `RunContext`,
 * adapted into the native `WorkflowStepLike` surface.
 *
 * # Suspension stays out of the body
 *
 * The engine suspends by throwing. Let through, that throw would run the body's
 * own `catch` and `finally` blocks as if the sleep had failed. The adapter keeps
 * it: the call the body made never settles, and the signal goes to the engine
 * from here. Before it does, every step still running finishes, because the
 * engine stores the history only when the activation ends and a step that settled
 * later would run again. If the body itself finishes meanwhile (a `Promise.race`
 * against a sleep), that outcome wins. Once the activation has ended, an
 * abandoned branch of the body can start nothing more.
 *
 * A step whose callback sleeps is not waited for, since it may be waiting on that
 * sleep. A callback that races the sleep against other work looks the same, so
 * that work may run again on resume.
 *
 * # Names are scoped to where the call was made
 *
 * A memoized step replays without running its callback, so the calls inside it
 * are missing from the replay. Counted together with the body's, they would shift
 * every later use of a name onto another step's id, and its stored output.
 *
 * # Retries and rollbacks are emulated here
 *
 * The engine offers one durable primitive — `ctx.step(id, fn)`, memoized by id —
 * and neither a per-step retry config nor compensation.
 *
 * - Retries: `config.retries` drives an attempt loop around the callback, so
 * only the attempt that finally succeeds is memoized and `ctx.attempt` counts
 * up the way Cloudflare's does. `limit` is read as the total number of
 * attempts, and a `NonRetryableError` ends the loop at once. A non-finite
 * `limit` is rejected outright — `attempt >= limit` could never end the loop.
 * The backoff wait is an in-process `setTimeout` rather than a durable sleep, so
 * a crash mid-backoff restarts the step at attempt 1 instead of resuming the
 * countdown — at-least-once either way — and it is capped at {@link MAX_TIMER_MS}.
 * - Rollbacks: they run when the body fails, not when a step does, so a step
 * failure the body handles compensates nothing. Steps still running then finish
 * first: undoing a write that has not landed yet undoes nothing. The list is per activation; the
 * engine re-executes the body from the top on every activation, so a `step.do`
 * whose result is memoized registers its rollback again. Compensations are plain
 * calls, not durable steps — a crash *during* the unwind leaves it half-done, and
 * `rollbackConfig` is ignored.
 *
 * `config.timeout` is deliberately NOT emulated. The contract hands the callback
 * no `AbortSignal`, so the best this seam could do is reject while the work it
 * was supposed to cancel keeps running — a step that reports failure and then
 * completes its side effect is worse than one that takes too long. Rated
 * `unsupported` in `NODE_CAPABILITIES`'s `workflows` note for that reason.
 */
const runActivation = async (context: RunContext, body: (step: WorkflowStepLike) => Promise<unknown>): Promise<unknown> => {
    /** Where step calls are made from: the body, a step's callback, or the rollback handlers. Each numbers its own calls. */
    interface CallScope {
        doCounts: Map<string, number>;
        engineCounts: Map<string, number>;
        /** Prefixes the engine ids of the calls made here. Absent for the body, whose ids are the bare names. */
        engineId?: string;
        inRollback: boolean;
        /** The running step this scope is the callback of. */
        step?: RunningStep;
    }

    /** A step whose callback is running. `release` ends the wait for it: it settled, or it cannot settle in this activation. */
    interface RunningStep {
        calledFrom: CallScope;
        release: () => void;
        released: Promise<unknown>;
    }

    const createScope = (scope: Omit<CallScope, "doCounts" | "engineCounts">): CallScope => {
        return { ...scope, doCounts: new Map(), engineCounts: new Map() };
    };

    const compensations: Compensation[] = [];
    const running = new Set<RunningStep>();
    const suspension = Promise.withResolvers<unknown>();

    const bodyScope = createScope({ inRollback: false });

    /**
     * The scope of the current call, unset in the body. One per activation rather
     * than per module, because a callback that creates a child runs the child's
     * activation inside itself.
     */
    const caller = new AsyncLocalStorage<CallScope>();

    const currentScope = (): CallScope => caller.getStore() ?? bodyScope;

    let ended = false;
    /** Resolves when `ended` is set, so that a step does not sit out a backoff nobody will act on. */
    const activationEnded = Promise.withResolvers<undefined>();

    /** Whether an abandoned branch is calling after the activation ended. A rollback handler may still use steps. */
    const isAbandoned = (): boolean => ended && !currentScope().inRollback;

    /**
     * The engine id for this use of `name` in `scope`. The engine refuses a
     * repeated id, so repeats carry their occurrence; the body's first use stays
     * bare, which is the id stored runs already have. A nested call always carries
     * its scope, marked by `>` so that it cannot read as an occurrence. One count
     * across `do`, `sleep` and `waitForEvent`, because the engine keeps their ids
     * in one namespace.
     */
    const engineIdOf = (name: string, scope: CallScope): string => {
        if (name.includes(REPEAT_SEPARATOR)) {
            throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: step name ${JSON.stringify(name)} contains a control character`);
        }

        const occurrence = nextOccurrence(scope.engineCounts, name);
        const local = occurrence === 1 ? name : `${name}${REPEAT_SEPARATOR}${String(occurrence)}`;

        return scope.engineId === undefined ? local : `${scope.engineId}${REPEAT_SEPARATOR}>${local}`;
    };

    /** For a call that never returns to its step: the step cannot settle in this activation, nor can the steps around it. */
    const releaseSteps = (scope: CallScope): void => {
        for (let { step } = scope; step !== undefined; step = step.calledFrom.step) {
            step.release();
        }
    };

    /** Leaves an abandoned call pending. */
    const abandon = async <T>(): Promise<T> => {
        releaseSteps(currentScope());

        return never();
    };

    /** Make an engine call that may suspend the run, keeping the suspension away from the body. */
    const suspendable = async <T>(call: () => Promise<T>): Promise<T> => {
        if (isAbandoned()) {
            return abandon();
        }

        try {
            return await call();
        } catch (error) {
            const scope = currentScope();

            // Nothing resumes an unwind, so a rollback handler has to see this fail rather than wait forever.
            if (!isSuspendSignal(error) || scope.inRollback) {
                throw error;
            }

            releaseSteps(scope);
            suspension.resolve(error);

            return never();
        }
    };

    /** Resolves once no step is running and the body has started no further one. */
    const stepsSettled = async (): Promise<void> => {
        do {
            // eslint-disable-next-line no-await-in-loop -- each pass waits for the steps the previous one let the body start
            await Promise.all([...running].map(async (step) => step.released));
            // The body continues from a settled step in microtasks; a macrotask runs after all of them.
            // eslint-disable-next-line no-await-in-loop -- see above
            await nextMacrotask();
        } while (running.size > 0);
    };

    const step: WorkflowStepLike = {
        do: async (
            name: string,
            configOrCallback: WorkflowStepConfigLike | ((context: WorkflowStepContextLike) => Promise<unknown>),
            callbackOrRollback?: ((context: WorkflowStepContextLike) => Promise<unknown>) | WorkflowStepRollbackOptionsLike,
            maybeRollback?: WorkflowStepRollbackOptionsLike,
        ) => {
            if (isAbandoned()) {
                return abandon();
            }

            const hasConfig = typeof configOrCallback !== "function";
            const callback = hasConfig ? (callbackOrRollback as (context: WorkflowStepContextLike) => Promise<unknown>) : configOrCallback;
            const rollback = hasConfig ? maybeRollback : (callbackOrRollback as WorkflowStepRollbackOptionsLike);

            if (typeof callback !== "function") {
                throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: step.do("${name}") requires a callback`);
            }

            const config = hasConfig ? configOrCallback : DEFAULT_STEP_CONFIG;
            const declaredLimit = config.retries?.limit ?? 1;

            // `Math.trunc` and `Math.max` both propagate `NaN` and `Infinity`,
            // so an unvalidated limit leaves `attempt >= limit` forever false
            // and the attempt loop never ends. Rejected here rather than in
            // `defineStep` because this is where every path converges: a direct
            // `step.do(name, config, cb)` never sees `defineStep`, and
            // `ctx.runStep(step, args, { config })` can override whatever it
            // declared.
            if (!Number.isFinite(declaredLimit)) {
                throw new LunoraError(
                    "VALIDATION_ERROR",
                    `@lunora/platform-node: step.do("${name}") retries.limit must be a finite number, got ${String(declaredLimit)}`,
                );
            }

            const limit = Math.max(1, Math.trunc(declaredLimit));
            const configuredDelay = config.retries?.delay;
            const baseDelay = configuredDelay === undefined || typeof configuredDelay === "function" ? 0 : toMs(configuredDelay);
            const scope = currentScope();
            const engineId = engineIdOf(name, scope);
            const count = nextOccurrence(scope.doCounts, name);

            // Pushed before anything is awaited, so concurrent steps keep their
            // declaration order whatever order they settle in.
            const compensation: Compensation | undefined =
                rollback?.rollback === undefined
                    ? undefined
                    : { context: stepContext(name, count, 1, config), handler: rollback.rollback, name, output: undefined };

            if (compensation !== undefined) {
                compensations.push(compensation);
            }

            const { promise: released, resolve } = Promise.withResolvers<undefined>();
            const runningStep: RunningStep = {
                calledFrom: scope,
                release: () => {
                    running.delete(runningStep);
                    resolve(undefined);
                },
                released,
            };

            const attemptUntilDone = async (): Promise<unknown> => {
                for (let attempt = 1; ; attempt += 1) {
                    const attemptContext = stepContext(name, count, attempt, config);

                    if (compensation !== undefined) {
                        compensation.context = attemptContext;
                    }

                    try {
                        // eslint-disable-next-line no-await-in-loop -- attempts are sequential by definition
                        return await callback(attemptContext);
                    } catch (error) {
                        if (attempt >= limit || isNonRetryableError(error)) {
                            throw error;
                        }

                        const backoff = async (): Promise<void> => {
                            const wait = await retryWaitMs(config, baseDelay, attempt, attemptContext, error);

                            if (wait > 0) {
                                await delay(wait);
                            }
                        };

                        // eslint-disable-next-line no-await-in-loop -- see above
                        await Promise.race([backoff(), activationEnded.promise]);

                        // The instance failed during the backoff and is being compensated; another attempt would redo what is undone.
                        if (isAbandoned()) {
                            throw error;
                        }
                    }
                }
            };

            running.add(runningStep);

            try {
                const output = await context.step(engineId, async () =>
                    caller.run(createScope({ engineId, inRollback: scope.inRollback, step: runningStep }), attemptUntilDone),
                );

                if (compensation !== undefined) {
                    compensation.output = output;
                }

                return output;
            } finally {
                runningStep.release();
            }
        },
        sleep: async (name, duration) => {
            const ms = toMs(duration);
            const engineId = engineIdOf(name, currentScope());

            if (ms === 0) {
                return;
            }

            await suspendable(async () => context.sleep(engineId, ms));
        },
        sleepUntil: async (name, timestamp) => {
            const target = typeof timestamp === "number" ? timestamp : timestamp.getTime();

            // An invalid `Date` yields `NaN`, which `Math.max` propagates straight
            // through to `context.sleep`.
            if (!Number.isFinite(target)) {
                throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: step.sleepUntil("${name}") needs a valid timestamp`);
            }

            const engineId = engineIdOf(name, currentScope());
            const ms = Math.max(0, target - Date.now());

            if (ms === 0) {
                return;
            }

            await suspendable(async () => context.sleep(engineId, ms));
        },
        waitForEvent: (async (name, options) => {
            if (isBranchJoinStep(name)) {
                throw new LunoraError(
                    "NOT_IMPLEMENTED",
                    "@lunora/platform-node: ctx.parallel branches which sleep or wait are not supported on the Node host — start the child with ctx.spawn instead",
                );
            }

            const engineId = engineIdOf(name, currentScope());
            const timeout = options.timeout === undefined ? undefined : toMs(options.timeout);
            const delivered = await suspendable(async () => context.waitForEvent(engineId, options.type, { timeout }));

            if (delivered === undefined) {
                throw eventTimeoutError(name, options.type);
            }

            return { payload: unwrapEvent(delivered), type: options.type };
        }) as WorkflowStepLike["waitForEvent"],
    };

    // Settled into a value, so a body abandoned at a suspension cannot reject unhandled later.
    const outcome = body(step).then(
        (output) => {
            return { ok: true as const, output };
        },
        (error: unknown) => {
            return { error, ok: false as const };
        },
    );

    const settled =
        (await Promise.race([outcome, suspension.promise.then(() => undefined)])) ?? (await Promise.race([outcome, stepsSettled().then(() => undefined)]));

    ended = true;
    activationEnded.resolve(undefined);

    if (settled === undefined) {
        throw await suspension.promise;
    }

    if (settled.ok) {
        return settled.output;
    }

    await stepsSettled();

    // An id that starts with the separator is one no name in the body can produce.
    await caller.run(createScope({ engineId: `${REPEAT_SEPARATOR}rollback`, inRollback: true }), async () => compensate(compensations, settled.error));

    throw settled.error;
};

/** Options for {@link createNodeWorkflowHost}. */
interface NodeWorkflowHostOptions<Workflows extends Record<string, { isLunoraWorkflow: true }>> {
    /** Base env merged under the derived workflow bindings — surfaced to workflow bodies as `ctx.env` and used to resolve spawned children. */
    env?: Record<string, unknown>;
    /** How long (ms) the engine holds a cross-process lease while an activation runs, for stores that implement `acquire`. Defaults to 30000. */
    leaseTtlMs?: number;
    /** Where runs are persisted. Required — see the header for why there is no default. `createNodeWorkflowStore(database)` is the durable one. */
    store: WorkflowStore;
    /** The declared workflows keyed by their `lunora/workflows.ts` export name (e.g. `{ orderPipeline: orderPipeline }`). Values must be `defineWorkflow` results. */
    workflows: Workflows;
}

/** A fully-wired Node workflow host. */
interface NodeWorkflowHost<Workflows extends Record<string, { isLunoraWorkflow: true }>> {
    /** Per-export-name `WorkflowBindingLike` — the map `ctx.workflows` consumes. */
    readonly bindings: { [K in keyof Workflows]: WorkflowBindingLike };

    /**
     * The caller's `env` plus one binding per workflow under its class name
     * (`OrderPipelineWorkflow`), the key `ctx.exports` would carry on Cloudflare —
     * merge this into a worker env so `ctx.spawn`/`ctx.parallel` resolve
     * children through the same runtime.
     */
    readonly env: Record<string, unknown>;

    /**
     * Resume every run whose sleep or wait timeout is due, and return how many due
     * runs were handed to the engine. That includes a run another process is
     * resuming at that moment, which the engine does not tell apart. Nothing here
     * runs on a timer, so without a caller a run never wakes. A run that fails
     * records that in its own status; one that could not be resumed at all is not
     * counted, stays due for the next poll and is logged once.
     */
    poll: (now?: number) => Promise<number>;
    /** The underlying visulima runtime, for tests and direct inspection. */
    readonly runtime: WorkflowRuntime;
}

/**
 * Create a Node workflow host: compile every declared Lunora workflow onto the
 * visulima engine, derive the workflow env, and expose the per-workflow
 * `WorkflowBindingLike` handles.
 */
const createNodeWorkflowHost = <Workflows extends Record<string, { isLunoraWorkflow: true }>>(
    options: NodeWorkflowHostOptions<Workflows>,
): NodeWorkflowHost<Workflows> => {
    // One pass, so `id` is a `string` by construction downstream — the earlier
    // shape (validate into a Map, re-index, re-validate to recover the
    // narrowing, then two `as string`) asserted three times what this proves once.
    const compiled = Object.entries(options.workflows).map(([exportName, value]) => {
        if (!isWorkflowDefinition(value)) {
            throw new LunoraError("VALIDATION_ERROR", `@lunora/platform-node: "${exportName}" is not a defineWorkflow result`);
        }

        return { definition: value, exportName, id: value.name ?? workflowDefaultName(exportName) };
    });

    const { store } = options;
    const env: Record<string, unknown> = { ...options.env };

    const visulimaWorkflows = compiled.map(({ definition, exportName, id }) =>
        defineVisulimaWorkflow({
            id,
            tags: [exportName],
            run: async (runContext: RunContext) => {
                const createdAt = await runContext.step(CREATED_AT_STEP, () => Date.now());

                return runActivation(runContext, async (step) => {
                    const params = await resolveWorkflowParams({ exportName, payload: runContext.payload, schema: definition.params });
                    const context = createWorkflowRunContext({
                        env,
                        event: {
                            instanceId: runContext.runId,
                            payload: runContext.payload as Record<string, unknown>,
                            timestamp: new Date(createdAt),
                            workflowName: id,
                        },
                        exportName,
                        params,
                        step,
                    });

                    return await definition.handler(context);
                });
            },
        }),
    );

    /**
     * Ids terminated by this host.
     *
     * `terminate` writes its tombstone through `store` directly, which is
     * outside the engine's per-run activation queue. An activation already in
     * flight therefore runs to completion and its own `save` lands *after* the
     * tombstone — the run reports `terminated`, then reports its output. The
     * engine exposes no cancellation hook, but it does route every write through
     * the store it was handed, so the barrier goes there: writes for a
     * terminated run are dropped.
     *
     * In-process only, and deliberately: an activation racing a `terminate` is
     * by definition in this process. A `terminate` in one process cannot stop an
     * activation in another — that needs the lease, not a set.
     */
    const aliasStore: NodeWorkflowStore | undefined = (() => {
        const candidate = store as Partial<NodeWorkflowStore>;

        return typeof candidate.aliasClaim === "function" &&
            typeof candidate.claimAlias === "function" &&
            typeof candidate.forgetAlias === "function" &&
            typeof candidate.ownsAlias === "function" &&
            typeof candidate.recordAliasRun === "function" &&
            typeof candidate.releaseAlias === "function" &&
            typeof candidate.renewAlias === "function" &&
            typeof candidate.setAliasRun === "function"
            ? (candidate as NodeWorkflowStore)
            : undefined;
    })();

    const terminated = new Set<string>();

    interface NamedCreateScope {
        aliasToken: string;
        callerId: string;
        definitionId: string;
        publishError?: unknown;
    }

    /** The named create an engine activation belongs to, so its first save publishes the run early. */
    const namedCreateScope = new AsyncLocalStorage<NamedCreateScope>();
    const publishHooks: { publish?: (callerId: string, aliasToken: string, definitionId: string, runId: string) => Promise<void> } = {};

    // Rebuilt member by member rather than spread: `MemoryStore` is a class, so
    // its methods live on the prototype and `{ ...store }` would copy none of them.
    const guardedStore: WorkflowStore = {
        acquire: store.acquire === undefined ? undefined : async (runId, token, ttlMs) => store.acquire?.(runId, token, ttlMs) ?? false,
        delete: async (runId) => store.delete(runId),
        due: async (now, limit) => store.due(now, limit),
        // Tombstones and aliases are this host's bookkeeping, not runs. They
        // share the store because it is the only durable thing here, but handing
        // one to the engine makes it look up a `definitionId` no workflow is
        // registered under — which is how an in-flight activation that reloaded
        // a terminated run used to surface as "No workflow registered with id
        // @lunora/platform-node:terminated" instead of "this run is gone".
        load: async (runId) => {
            const row = await store.load(runId);

            return row === undefined || row.definitionId === TERMINATED_DEFINITION_ID || row.definitionId === ALIAS_DEFINITION_ID ? undefined : row;
        },
        release: store.release === undefined ? undefined : async (runId, token) => store.release?.(runId, token),
        save: async (run) => {
            if (terminated.has(run.runId)) {
                return;
            }

            // A tombstone written by another process is durable too: never let a
            // stale activation's snapshot overwrite it.
            const durable = await store.load(run.runId);

            if (durable?.definitionId === TERMINATED_DEFINITION_ID) {
                return;
            }

            await store.save(run);

            const activeCreate = namedCreateScope.getStore();

            if (
                activeCreate?.definitionId === run.definitionId &&
                run.definitionId !== ALIAS_DEFINITION_ID &&
                run.definitionId !== TERMINATED_DEFINITION_ID &&
                publishHooks.publish !== undefined
            ) {
                // Record the minted run id before touching the alias rows, so a crash
                // before publication can be recovered by attaching to this run. Then
                // publish early; the later publish after the trigger repairs any alias
                // rows this could not.
                if (aliasStore !== undefined) {
                    await aliasStore.recordAliasRun(activeCreate.callerId, activeCreate.aliasToken, run.runId).catch(() => false);
                }

                try {
                    await publishHooks.publish(activeCreate.callerId, activeCreate.aliasToken, activeCreate.definitionId, run.runId);
                } catch (error) {
                    activeCreate.publishError = error;
                }
            }
        },
    };

    const runtime = createRuntime({ leaseTtlMs: options.leaseTtlMs, store: guardedStore, workflows: visulimaWorkflows });

    /** Remove both directions of a caller-id alias and its durable claim. */
    const removeAliasPair = async (id: string, runId?: string): Promise<void> => {
        const reverseKey = runId === undefined ? undefined : aliasOfKey(runId);
        const reverse = reverseKey === undefined ? undefined : await store.load(reverseKey);
        const reverseCaller = reverse?.definitionId === ALIAS_DEFINITION_ID ? (reverse.snapshot as string) : undefined;
        const callerId = reverseCaller ?? id;
        const forward = await store.load(callerId);
        const forwardRun = forward?.definitionId === ALIAS_DEFINITION_ID ? (forward.snapshot as string) : undefined;

        if (forwardRun !== undefined && (runId === undefined || forwardRun === runId)) {
            await store.delete(callerId).catch(() => undefined);
        }

        if (reverseKey !== undefined && reverseCaller !== undefined) {
            await store.delete(reverseKey).catch(() => undefined);
        }

        if (runId !== undefined) {
            await aliasStore?.forgetAlias(callerId, runId).catch(() => undefined);

            if (id !== callerId) {
                await aliasStore?.forgetAlias(id, runId).catch(() => undefined);
            }
        }
    };

    /**
     * Drop a run and its stored state. Returns `false` when `id` names no run.
     * Marked terminated first, like `terminate`, so an activation in flight
     * cannot write the run back; unlike `terminate` it leaves no tombstone, so
     * a deleted run reads back as `unknown`.
     */
    const deleteRun = async (id: string): Promise<boolean> => {
        const current = await store.load(id);

        if (current === undefined || current.definitionId === ALIAS_DEFINITION_ID) {
            return false;
        }

        terminated.add(id);
        await store.delete(id);

        // The caller-supplied id is freed with the run, however the run was
        // reached: a surviving alias would turn a later `create({ id })` into a
        // "retried create" of the deleted run.
        await removeAliasPair(id, id);
        await aliasStore?.forgetAlias(id, id).catch(() => undefined);

        return true;
    };

    const instanceFor = (id: string): WorkflowInstanceLike => {
        return {
            delete: async () => {
                await deleteRun(id);
            },
            id,
            pause: () =>
                Promise.reject(
                    new LunoraError(
                        "NOT_IMPLEMENTED",
                        `@lunora/platform-node: workflow instance "${id}" cannot be paused — the visulima engine has no pause equivalent`,
                    ),
                ),
            restart: () =>
                Promise.reject(
                    new LunoraError(
                        "NOT_IMPLEMENTED",
                        `@lunora/platform-node: workflow instance "${id}" cannot be restarted — the visulima engine has no restart equivalent`,
                    ),
                ),
            resume: async () => {
                // The tombstone carries a `definitionId` no workflow is registered
                // under, so handing it to the engine surfaces its "no workflow
                // registered with id …" error instead of the state the caller asked
                // about. `sendEvent` and `sweep` already screen it out.
                const current = await store.load(id);

                if (current?.definitionId === TERMINATED_DEFINITION_ID) {
                    throw new LunoraError("BAD_REQUEST", `@lunora/platform-node: workflow instance "${id}" was terminated and cannot be resumed`);
                }

                await runtime.resume(id);
            },
            sendEvent: async (event) => {
                const run = await runtime.getRun(id);

                if (run?.status !== "waiting" || run.pending?.kind !== "event" || run.pending.eventName !== event.type) {
                    throw new LunoraError("BAD_REQUEST", `@lunora/platform-node: workflow instance "${id}" is not waiting for event "${event.type}"`);
                }

                await runtime.signal(id, event.type, wrapEvent(event.payload));
            },
            subscribe: () =>
                Promise.reject(
                    new LunoraError(
                        "NOT_IMPLEMENTED",
                        `@lunora/platform-node: workflow instance "${id}" cannot be subscribed to — the visulima engine keeps no per-instance event log to replay`,
                    ),
                ),
            status: async (): Promise<WorkflowStatusResult> => {
                // The store read comes first and answers two of the three cases
                // outright, so the miss path costs one load rather than the two
                // it would take to ask the runtime and then check for a tombstone.
                const stored = await store.load(id);

                if (stored === undefined) {
                    return { status: "unknown" };
                }

                if (stored.definitionId === TERMINATED_DEFINITION_ID) {
                    return { status: "terminated" };
                }

                const run = await runtime.getRun(id);

                if (run === undefined) {
                    return { status: "unknown" };
                }

                return {
                    error: run.error === undefined ? undefined : { message: run.error.message, name: run.error.name },
                    output: run.output,
                    status: mapStatus(run.status),
                };
            },
            terminate: async () => {
                // Only a run that exists can be terminated. Writing the tombstone
                // unconditionally would mint a row for any string a caller passed
                // to `get()`, so `status()` would report `terminated` for an id
                // that was never a run — and the store would grow one row per
                // such call, forever.
                const current = await store.load(id);

                if (current === undefined) {
                    return;
                }

                // Marked before the writes, so an activation that lands between
                // the delete and the tombstone is dropped too.
                terminated.add(id);

                // Delete before writing the tombstone: `save` is an upsert of the
                // run row alone, so on its own it would leave the run's lease held
                // until expiry. `delete` drops both. Caller-id aliases and their
                // claims stay in place so the id remains reserved and resolvable to
                // this terminated run; only delete frees it.
                await store.delete(id);

                // Then a tombstone rather than nothing: a deleted run reads back
                // as `unknown`, which is also what an invalid instance id returns,
                // so the caller loses the ability to tell the two apart. The
                // tombstone keeps the original workflow definition so a create with
                // the same caller id cannot attach another workflow's run to it.
                await store.save({
                    definitionId: TERMINATED_DEFINITION_ID,
                    runId: id,
                    snapshot: { definitionId: current.definitionId },
                    status: "failed",
                    updatedAt: Date.now(),
                });
            },
        };
    };

    /** Resolve a caller-supplied id to the run it names, or return it unchanged. */
    const resolveAlias = async (instanceId: string): Promise<string> => {
        const row = await store.load(instanceId);

        return row?.definitionId === ALIAS_DEFINITION_ID ? (row.snapshot as string) : instanceId;
    };

    const badNamedDefinition = (callerId: string): LunoraError =>
        new LunoraError("BAD_REQUEST", `@lunora/platform-node: workflow create({ id: "${callerId}" }) names a run of another workflow definition`);

    const writeAliasRows = async (callerId: string, runId: string): Promise<void> => {
        const updatedAt = Date.now();

        await store.save({
            definitionId: ALIAS_DEFINITION_ID,
            runId: callerId,
            snapshot: runId,
            status: "failed",
            updatedAt,
        });
        // The reverse pointer, so deleting the run by either id frees the alias.
        await store.save({
            definitionId: ALIAS_DEFINITION_ID,
            runId: aliasOfKey(runId),
            snapshot: callerId,
            status: "failed",
            updatedAt,
        });
    };

    const aliasedInstance = async (definitionId: string, callerId: string, aliasedRunId: string): Promise<WorkflowInstanceLike> => {
        const aliasedRun = await store.load(aliasedRunId);

        if (aliasedRun?.definitionId === TERMINATED_DEFINITION_ID) {
            const { snapshot } = aliasedRun;
            const tombstoneDefinition =
                typeof snapshot === "object" && snapshot !== null && typeof (snapshot as { definitionId?: unknown }).definitionId === "string"
                    ? (snapshot as { definitionId: string }).definitionId
                    : undefined;
            const claim = await aliasStore?.aliasClaim(callerId);
            const originalDefinition = tombstoneDefinition ?? (claim?.status === "published" ? claim.definitionId : undefined);

            if (originalDefinition !== definitionId) {
                throw badNamedDefinition(callerId);
            }
        } else if (aliasedRun?.definitionId !== definitionId) {
            throw badNamedDefinition(callerId);
        }

        return instanceFor(aliasedRunId);
    };

    const claimNamedAlias = async (callerId: string, aliasToken: string, definitionId: string): Promise<WorkflowInstanceLike | undefined> => {
        if (aliasStore === undefined) {
            return undefined;
        }

        const deadline = Date.now() + 5000;

        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- claim state is shared with another process
            const claim = await aliasStore.claimAlias(callerId, aliasToken, definitionId);

            if (claim.status === "claimed") {
                return undefined;
            }

            if (claim.status === "published") {
                if (claim.definitionId !== definitionId) {
                    throw badNamedDefinition(callerId);
                }

                // A crash after publication but before the alias rows were written is
                // repaired here; the claim is the authoritative run identity.
                // eslint-disable-next-line no-await-in-loop -- one repair write after publication
                await writeAliasRows(callerId, claim.runId);

                return instanceFor(claim.runId);
            }

            if (Date.now() >= deadline) {
                throw new LunoraError("CONFLICT", `@lunora/platform-node: workflow create({ id: "${callerId}" }) is already being created`);
            }

            // eslint-disable-next-line no-await-in-loop -- short bounded poll across processes; a stale claim becomes reclaimable
            await new Promise((resolve) => {
                setTimeout(resolve, 10);
            });
        }
    };

    publishHooks.publish = async (callerId, aliasToken, definitionId, runId) => {
        if (aliasStore !== undefined) {
            const claim = await aliasStore.aliasClaim(callerId);

            if (claim?.status === "published") {
                if (claim.definitionId !== definitionId || claim.runId !== runId) {
                    throw new LunoraError("CONFLICT", `@lunora/platform-node: workflow create({ id: "${callerId}" }) lost its alias claim`);
                }

                await writeAliasRows(callerId, runId);

                return;
            }

            if (claim?.status !== "pending" || !(await aliasStore.ownsAlias(callerId, aliasToken))) {
                throw new LunoraError("CONFLICT", `@lunora/platform-node: workflow create({ id: "${callerId}" }) lost its alias claim`);
            }
        }

        await writeAliasRows(callerId, runId);

        if (aliasStore !== undefined && !(await aliasStore.setAliasRun(callerId, aliasToken, runId))) {
            throw new LunoraError("CONFLICT", `@lunora/platform-node: workflow create({ id: "${callerId}" }) lost its alias claim`);
        }
    };

    const cleanupFailedNamedRun = async (
        callerId: string,
        aliasToken: string,
        claimedAlias: boolean,
        result: Awaited<ReturnType<typeof runtime.trigger>> | undefined,
    ): Promise<void> => {
        const claim = aliasStore === undefined ? undefined : await aliasStore.aliasClaim(callerId).catch(() => undefined);
        const committed = result !== undefined && claim?.status === "published" && claim.runId === result.runId;

        if (committed) {
            // The run and its alias claim are durable; alias-row repair is left to the retry.
            return;
        }

        if (result !== undefined) {
            const forward = await store.load(callerId).catch(() => undefined);

            if (forward?.definitionId === ALIAS_DEFINITION_ID && forward.snapshot === result.runId) {
                await store.delete(callerId).catch(() => undefined);
            }

            // The run exists but no alias names it, so the caller's retry with this id would start a second run.
            // Remove the run before reporting the failure, so a failed create leaves nothing behind.
            await deleteRun(result.runId);
        }

        if (claimedAlias && aliasStore !== undefined) {
            // Release last: while the pending claim is visible, concurrent creators wait instead of racing us.
            await aliasStore.releaseAlias(callerId, aliasToken).catch(() => undefined);
        }
    };

    const waitForAliasPublication = async (definitionId: string, callerId: string, deadline: number): Promise<WorkflowInstanceLike | undefined> => {
        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- the creator publishes this claim asynchronously
            const claim = await aliasStore?.aliasClaim(callerId);

            if (claim?.status === "published") {
                if (claim.definitionId !== definitionId) {
                    throw badNamedDefinition(callerId);
                }

                // eslint-disable-next-line no-await-in-loop -- repair a publication interrupted before its aliases landed
                await writeAliasRows(callerId, claim.runId);

                return aliasedInstance(definitionId, callerId, claim.runId);
            }

            if (claim?.status === "pending") {
                if (Date.now() >= deadline) {
                    throw new LunoraError("CONFLICT", `@lunora/platform-node: workflow create({ id: "${callerId}" }) is already being created`);
                }

                // eslint-disable-next-line no-await-in-loop -- short bounded poll for publication or cleanup
                await new Promise((resolve) => {
                    setTimeout(resolve, 10);
                });
                continue;
            }

            // No claim row: a legacy alias is accepted, while a forward row whose creator
            // released its failed claim without deleting the alias is retried as a create.
            // eslint-disable-next-line no-await-in-loop -- one read after the claim disappeared
            const row = await store.load(callerId);

            if (row?.definitionId === ALIAS_DEFINITION_ID) {
                return aliasedInstance(definitionId, callerId, row.snapshot as string);
            }

            return undefined;
        }
    };

    const waitForExistingAlias = async (definitionId: string, callerId: string): Promise<WorkflowInstanceLike | undefined> => {
        if (aliasStore === undefined) {
            const row = await store.load(callerId);

            return row?.definitionId === ALIAS_DEFINITION_ID ? aliasedInstance(definitionId, callerId, row.snapshot as string) : undefined;
        }

        return waitForAliasPublication(definitionId, callerId, Date.now() + 5000);
    };

    const startAliasHeartbeat = (callerId: string, aliasToken: string): (() => void) => {
        if (aliasStore === undefined) {
            return () => undefined;
        }

        const timer = setInterval(() => {
            aliasStore.renewAlias(callerId, aliasToken).catch(() => undefined);
        }, ALIAS_CLAIM_RENEW_MS);

        timer.unref();

        return () => {
            clearInterval(timer);
        };
    };

    const startClaimedNamedRun = async (
        definitionId: string,
        callerId: string,
        params: unknown,
        aliasToken: string,
        claimedAlias: boolean,
    ): Promise<WorkflowInstanceLike> => {
        let result: Awaited<ReturnType<typeof runtime.trigger>> | undefined;
        const stopHeartbeat = startAliasHeartbeat(callerId, aliasToken);

        try {
            if (aliasStore !== undefined && !(await aliasStore.ownsAlias(callerId, aliasToken))) {
                throw new LunoraError("CONFLICT", `@lunora/platform-node: workflow create({ id: "${callerId}" }) lost its alias claim`);
            }

            const scope: NamedCreateScope = { aliasToken, callerId, definitionId };
            result = await namedCreateScope.run(scope, () => runtime.trigger(definitionId, params));

            if (scope.publishError !== undefined) {
                throw scope.publishError instanceof Error ? scope.publishError : new Error("workflow alias publication failed", { cause: scope.publishError });
            }

            await publishHooks.publish?.(callerId, aliasToken, definitionId, result.runId);
        } catch (error) {
            await cleanupFailedNamedRun(callerId, aliasToken, claimedAlias, result);

            throw error;
        } finally {
            stopHeartbeat();
        }

        return instanceFor(result.runId);
    };

    /** Start the run a caller-supplied id names, aliasing the id to the minted one, or find the run it already names. */
    const startNamedRun = async (definitionId: string, createOptions: { id: string; params?: unknown }): Promise<WorkflowInstanceLike> => {
        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- a retry re-reads after a failed creator released its alias
            const existing = await store.load(createOptions.id);

            // A retried create with the same id is the same run, not a second one.
            if (existing?.definitionId === ALIAS_DEFINITION_ID) {
                // eslint-disable-next-line no-await-in-loop -- wait for the creator to publish or clean up
                const resolved = await waitForExistingAlias(definitionId, createOptions.id);

                if (resolved !== undefined) {
                    return resolved;
                }

                continue;
            }

            // An id that already names a real run is refused rather than aliased over.
            if (existing !== undefined) {
                throw new LunoraError(
                    "BAD_REQUEST",
                    `@lunora/platform-node: workflow create({ id: "${createOptions.id}" }) names an existing run — pass the id a previous create returned, or a fresh one`,
                );
            }

            const aliasToken = crypto.randomUUID();
            const claimedAlias = aliasStore !== undefined;
            // eslint-disable-next-line no-await-in-loop -- the claim must be held before starting a run
            const claimed = await claimNamedAlias(createOptions.id, aliasToken, definitionId);

            if (claimed !== undefined) {
                return claimed;
            }

            // eslint-disable-next-line no-await-in-loop -- a create result replaces the loop with its return
            return await startClaimedNamedRun(definitionId, createOptions.id, createOptions.params, aliasToken, claimedAlias);
        }
    };

    /**
     * Creates still running, shared across hosts wrapping the same store, by
     * workflow and caller-supplied id. Persistent stores also serialize through
     * their alias-claim row for cross-process callers.
     */
    const creating = sharedCreating.get(store) ?? new Map<string, Promise<WorkflowInstanceLike>>();

    sharedCreating.set(store, creating);

    const creatingKey = (definitionId: string, instanceId: string): string => JSON.stringify([definitionId, instanceId]);

    /** Start a run. Concurrent creates with one id share one run. */
    const startRun = async (definitionId: string, createOptions?: { id?: string; params?: unknown }): Promise<WorkflowInstanceLike> => {
        const instanceId = createOptions?.id;

        if (instanceId === undefined) {
            const result = await runtime.trigger(definitionId, createOptions?.params);

            return instanceFor(result.runId);
        }

        const key = creatingKey(definitionId, instanceId);
        const inFlight = creating.get(key);

        if (inFlight !== undefined) {
            return inFlight;
        }

        const started = startNamedRun(definitionId, { id: instanceId, params: createOptions?.params }).finally(() => {
            creating.delete(key);
        });

        creating.set(key, started);

        return started;
    };

    /** Runs whose failure to resume was already logged. */
    const reportedStuck = new Set<string>();

    const poll = async (now = Date.now()): Promise<number> => {
        const swept = new Set<string>();
        let handedOver = 0;

        for (;;) {
            // Runs that could not be resumed stay due and come back first in every page, so each page has to have room beyond them.
            const limit = SWEEP_PAGE_SIZE + swept.size;
            // eslint-disable-next-line no-await-in-loop -- a page is taken once the previous one's runs are no longer due
            const page = await runtime.sweep(now, limit);
            const fresh = page.filter((result) => !swept.has(result.runId));

            for (const result of fresh) {
                swept.add(result.runId);

                // The engine reports a run it could not resume as `failed` too, but leaves its stored state suspended.
                // eslint-disable-next-line no-await-in-loop -- one read, and only for a failure
                const stored = result.status === "failed" ? await store.load(result.runId) : undefined;

                if (stored === undefined || stored.status === "failed") {
                    handedOver += 1;
                } else if (!reportedStuck.has(result.runId)) {
                    reportedStuck.add(result.runId);
                    // eslint-disable-next-line no-console -- the run stays due and its status stays `waiting`, so the log is the only record of why
                    console.error(`[@lunora/platform-node] workflow run "${result.runId}" is due but could not be resumed`, result.error);
                }
            }

            if (page.length < limit || fresh.length === 0) {
                return handedOver;
            }
        }
    };

    const bindings: Record<string, WorkflowBindingLike> = {};

    for (const { exportName, id } of compiled) {
        const binding: WorkflowBindingLike = {
            create: async (createOptions) => startRun(id, createOptions),
            // Sequential, not `Promise.all`: two entries sharing a caller id must
            // collapse onto one run, and concurrent alias reads would both miss.
            // Object form, as Cloudflare's binding: an entry that fails is reported
            // in `errors` at its input index and the rest still run.
            createBatch: async (batchOptions) => {
                const entries = batchEntriesOf(batchOptions);
                const created: WorkflowInstanceLike[] = [];
                const errors: WorkflowCreateBatchError[] = [];
                const claimed = new Set<string>();

                for (const [index, createOptions] of entries.entries()) {
                    const instanceId = createOptions.id;

                    // Cloudflare refuses a repeated id and an id that already names an instance, and reports each one at its
                    // index. A single create's "same id is the same run" retry does not apply inside a batch.
                    const taken =
                        instanceId !== undefined &&
                        // eslint-disable-next-line no-await-in-loop -- the alias write of one entry must be visible to the next entry's check
                        (claimed.has(instanceId) || creating.has(creatingKey(id, instanceId)) || (await store.load(instanceId)) !== undefined);

                    if (instanceId !== undefined && taken) {
                        errors.push({ code: 409, id: instanceId, index, message: `workflow instance "${instanceId}" already exists in this batch or store` });

                        continue;
                    }

                    if (instanceId !== undefined) {
                        claimed.add(instanceId);
                    }

                    try {
                        // eslint-disable-next-line no-await-in-loop -- see above; the alias read must observe the previous entry's write
                        created.push(await startRun(id, createOptions));
                    } catch (error) {
                        // A refused create (a bad request) is a 400, anything else a 500.
                        errors.push({
                            code: error instanceof LunoraError ? 400 : 500,
                            id: instanceId,
                            index,
                            message: error instanceof Error ? error.message : String(error),
                        });
                    }
                }

                return { created, errors };
            },
            // Sequential for the same reason as `createBatch`: a duplicate id must
            // find the first entry's delete, so it is reported deleted, not missing.
            deleteBatch: async (instanceIds) => {
                if (instanceIds.length > MAX_DELETE_BATCH) {
                    throw new LunoraError(
                        "VALIDATION_ERROR",
                        `@lunora/platform-node: deleteBatch takes at most ${String(MAX_DELETE_BATCH)} instance ids, got ${String(instanceIds.length)}`,
                    );
                }

                const result: WorkflowBatchDeleteResult = { deleted: [], errors: [] };
                // Per input id: a duplicate repeats its first outcome, as Cloudflare does —
                // re-resolving it would miss, since the first delete freed its alias.
                const outcomes = new Map<string, boolean>();

                for (const instanceId of instanceIds) {
                    // eslint-disable-next-line no-await-in-loop -- see above
                    const deleted = outcomes.get(instanceId) ?? (await deleteRun(await resolveAlias(instanceId)));

                    outcomes.set(instanceId, deleted);

                    if (deleted) {
                        result.deleted.push({ id: instanceId });
                    } else {
                        result.errors.push({ code: 404, id: instanceId, message: `workflow instance "${instanceId}" not found` });
                    }
                }

                return result;
            },
            get: async (instanceId) => instanceFor(await resolveAlias(instanceId)),
        };

        bindings[exportName] = binding;
        env[workflowClassName(exportName)] = binding;
    }

    return { bindings: bindings as NodeWorkflowHost<Workflows>["bindings"], env, poll, runtime };
};

export { createNodeWorkflowHost };
export type { NodeWorkflowHost, NodeWorkflowHostOptions };
