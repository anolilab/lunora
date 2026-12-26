import { AsyncLocalStorage } from "node:async_hooks";

import { LunoraError } from "@lunora/errors";
import type { NotifyDefinition } from "@lunora/notify";
import type {
    ActionCtx,
    ArgsValidator,
    AuthState,
    EventDefinition,
    InferArgsInput,
    MutationCtx,
    QueryCtx,
    RegisteredAction,
    RegisteredMutation,
    RegisteredQuery,
    Schema,
    ServiceCaller,
    TableDefinition,
} from "@lunora/server";
import { registeredFunctionKind, resolveInProcessIdentity, runRegisteredFunction } from "@lunora/server/in-process";
import type { TransactionHeadroomTracker } from "@lunora/shard-engine";
import { decodeWire, encodeWire } from "@lunora/wire";

import type { RecordedWideEvent } from "./context-fakes";
import { createRecordingSpan, noopLog, noopMetrics, passthroughTrace, servicesContext, stubProxy } from "./context-fakes";
import type { FakeNotifyControls, NotifySurfaces } from "./fake-notify";
import { createFakeNotify } from "./fake-notify";
import type { FakeQueueControls, QueueSurface } from "./fake-queues";
import { createFakeQueues } from "./fake-queues";
import { createFakeScheduler, DEFAULT_SHARD_KEY } from "./fake-scheduler";
import type { FakeTopicControls, TopicSurface } from "./fake-topics";
import { createFakeTopics } from "./fake-topics";
import type { TestHttpRouter } from "./http-routes";
import { referencePath, serveHttpRoute, unknownFunction } from "./http-routes";
import { createShards } from "./shards";

/** The schema value produced by `@lunora/server`'s `defineSchema`. */
type TestSchema = Schema<Record<string, TableDefinition>>;

/**
 * A user-supplied identity, surfaced to handlers via `ctx.auth`. `userId` is the
 * subject the handler reads from `ctx.auth.userId`; any additional fields are
 * returned verbatim from `ctx.auth.getIdentity()` (mirroring a decoded JWT).
 */
interface TestIdentity extends Record<string, unknown> {
    userId?: null | string;
}

/**
 * An async iterable/iterator returned by {@link TestHarness.subscribe}.
 * Guarantees `return()` is always defined (unlike the optional `AsyncIterator.return`),
 * so callers can always unsubscribe without a `?.` guard.
 */
interface TestSubscription<R> extends AsyncIterable<R> {
    next: () => Promise<IteratorResult<R, R>>;
    return: () => Promise<IteratorResult<R, R>>;
}

/** An inline handler accepted by `query` / `mutation` / `run`, given direct context access. */
type InlineQueryFunction<R> = (context: CallerSurface & QueryCtx) => Promise<R> | R;
type InlineMutationFunction<R> = (context: CallerSurface & MutationCtx) => Promise<R> | R;
type InlineActionFunction<R> = (context: ActionCtx & CallerSurface) => Promise<R> | R;

/**
 * A map from function path strings (e.g. `"messages:send"`) to their registered
 * function objects: what a generated reference or a scheduled job names by path.
 *
 * Structural, so an app's generated `LUNORA_FUNCTIONS` fits as well as a map of
 * imported functions, whatever their argument types. Only mutations and actions can
 * be scheduled in production; a job that points at a query fails.
 */
type FunctionRegistry = Record<string, { handler: (...parameters: never[]) => unknown; kind: "action" | "mutation" | "query" | "stream" }>;

/**
 * Options accepted by {@link lunoraTest}.
 *
 * All options are optional — `lunoraTest(schema)` preserves v1 behaviour with
 * clearly-throwing stubs for unsupported surfaces.
 */
interface LunoraTestOptions {
    /**
     * The calling app `ctx.caller` reports, for an app that declares `incomingCalls`: what a request that arrived over a
     * service binding with a valid call token reads. Unset (the default), `ctx.caller` is `null`, a request with no token.
     * `t.withCaller(...)` views one test of a different caller. The token itself is the worker's to verify and is not
     * exercised here.
     */
    caller?: ServiceCaller;

    /**
     * Enforce the secure-by-default RLS guard on the writer registered
     * procedures dispatch through (`query`/`mutation`/`action`, via
     * `reference.handler`) — the same `enforceRls: true` production's generated
     * `buildCtx` always passes. Under a `.rls("required")` schema, a procedure
     * that touches a known, non-`.public()` table without `.use(rls(...))` in
     * its chain rejects with `RlsRequiredError`, exactly as it would on first
     * dispatch in production. Defaults to `true` so a green suite means the
     * deploy is RLS-safe; the harness's other surfaces — `t.run` and any
     * `@lunora/seed` helper built on it — stay on the trusted, UNGUARDED writer
     * regardless of this flag (mirroring production's admin/migration system
     * paths).
     *
     * Set to `false` to opt back into the pre-guard permissive behaviour (every
     * `lunoraTest` release before this option existed): every procedure's
     * `ctx.db` goes unguarded even under a `.rls("required")` schema. This
     * forfeits the "a passing suite means the deploy is safe" guarantee — a
     * procedure that forgot `.use(rls(...))` will pass in tests and throw
     * `RlsRequiredError` on its first production request. No effect when the
     * schema does not declare `.rls("required")` (the guard is a no-op there
     * either way).
     * @default true
     * @example
     * ```ts
     * // Restores the old permissive behavior for a suite not yet migrated.
     * const t = lunoraTest(schema, { enforceRls: false });
     * ```
     */
    enforceRls?: boolean;

    /**
     * Injectable `ctx.env` for every context (query / mutation / action). When
     * provided, handlers that read `ctx.env.SOME_KEY` (the validated `defineEnv`
     * surface) see this object. Left unset it stays `undefined` — matching the
     * optional `ctx.env?` field, so graceful `ctx.env?.KEY` access still yields
     * `undefined` rather than throwing. Not a throwing stub for exactly that
     * reason: `env` is designed to be legitimately absent.
     * @example
     * ```ts
     * const t = lunoraTest(schema, { env: { STRIPE_KEY: "sk_test_…" } });
     * ```
     */
    env?: Record<string, unknown>;

    /**
     * The app's `lunora/events.ts` default export. Enables `ctx.events` on mutation and
     * action contexts, built by `@lunora/server`'s own `createEvents` over the fake
     * scheduler: an emit schedules one job per listener, a mutation that rolls back drops
     * its emits, and `harness.scheduler.advance` runs the listeners. A listener is found
     * through `functions`, so register each `defineListener` export there under its
     * function path. Left unset, `ctx.events` is absent, as on a project without
     * `lunora/events.ts`.
     * @example
     * ```ts
     * import events from "../lunora/events";
     *
     * const t = lunoraTest(schema, { events, functions: { "welcome:sendWelcome": sendWelcome } });
     * ```
     */
    events?: Readonly<Record<string, EventDefinition>>;

    /**
     * Injectable `fetch` implementation for action and HTTP route contexts. When
     * provided, `ctx.fetch` in every `action` and `t.http` route (and `withIdentity`
     * views) resolves to this function rather than throwing the "not available in v1" stub.
     *
     * Pass `vi.fn()` or any `typeof globalThis.fetch` compatible implementation.
     * @example
     * ```ts
     * const fakeFetch = vi.fn(async () => Response.json({ ok: true }));
     * const t = lunoraTest(schema, { fetch: fakeFetch });
     * ```
     */
    fetch?: typeof globalThis.fetch;

    /**
     * Function registry. Maps a `functionPath` string (the value passed as the
     * second argument to `ctx.scheduler.runAfter` / `ctx.scheduler.runAt`, or the
     * one a generated `api` / `internal` reference carries) to the corresponding
     * registered function object. Pass the generated `LUNORA_FUNCTIONS` to register
     * every function of the app at once.
     *
     * Only required if your handlers schedule work, or pass a generated reference
     * to `ctx.run*`: a reference to a path not listed here rejects with
     * `FUNCTION_NOT_FOUND`. A scheduled job whose path
     * is NOT listed here fails with `FUNCTION_NOT_FOUND` when it comes due, as
     * in production. It is retried with backoff on the virtual clock, and once
     * the retry budget is spent the error is recorded on `t.scheduler.failures()`
     * and re-thrown from `advance` / `runPending`, unless they were called with
     * `{ throwOnError: false }`.
     * @example
     * ```ts
     * const t = lunoraTest(schema, {
     *   functions: { "messages:send": sendMutation },
     * });
     * ```
     */
    functions?: FunctionRegistry;

    /**
     * The app's `lunora/notify.ts` default export. Enables `ctx.notify` and its
     * `ctx.push` alias on every context, built by `@lunora/notify`'s own
     * `createNotify` — so register / list / unregister / broadcast behave as in
     * production, and channels are wired exactly when production wires them
     * (each factory is called with `options.env`; a push target for a transport
     * that resolved to nothing fails). Differences: deliveries are recorded and
     * report accepted instead of reaching a service (no send-time DNS re-check,
     * retry or circuit breaker), and subscriptions live in an in-memory store —
     * the definition's `store` is never called. Assert on deliveries with
     * `harness.notify.sent()`. Left unset, touching `ctx.notify` / `ctx.push` —
     * or calling `harness.notify.sent()` — throws, naming this option.
     * @example
     * ```ts
     * import notify from "../lunora/notify";
     *
     * const t = lunoraTest(schema, { notify });
     * await t.action(alertOwner, { orderId });
     * expect(t.notify.sent("push")).toHaveLength(1);
     * ```
     */
    notify?: NotifyDefinition;

    /**
     * Fixed value for `ctx.now` (epoch ms) in every context. Production captures
     * `Date.now()` once per execution; in tests a fixed `now` makes time-dependent
     * handlers deterministic. Defaults to the wall clock at harness creation.
     * @example
     * ```ts
     * const t = lunoraTest(schema, { now: 1_700_000_000_000 });
     * ```
     */
    now?: number;

    /**
     * The export names of the queues in `lunora/queues.ts` (the keys of
     * `ctx.queues`). Each gets a recording producer on mutation and action
     * contexts, behind `@lunora/queue`'s own validation (batch cap, delay
     * ceiling), so a send the platform would refuse rejects here too. A name not
     * listed rejects on use, as an undeclared queue does in production. Assert
     * on sends with `harness.queues.sent(name)`. Left unset, touching
     * `ctx.queues` — or calling `harness.queues.sent()` — throws, naming this
     * option.
     * @example
     * ```ts
     * const t = lunoraTest(schema, { queues: ["jobs"] });
     * await t.mutation(enqueueJob, { id: "a" });
     * expect(t.queues.sent("jobs")).toEqual([{ body: { id: "a" }, queue: "jobs" }]);
     * ```
     */
    queues?: ReadonlyArray<string>;

    /**
     * Fakes for `ctx.services` (the `lunora.config` `services` an app calls),
     * keyed like `ctx.services`. Set on action contexts only — queries and
     * mutations have no `ctx.services` at runtime either. A key with no fake
     * throws on use, naming the option to add it to.
     * @example
     * ```ts
     * const t = lunoraTest(schema, {
     *   services: { documentParser: { fetch: vi.fn(async () => Response.json({ text: "…" })) } },
     * });
     * ```
     */
    services?: Record<string, object>;

    /**
     * The shard the returned harness runs on, reported as `ctx.shardKey`. Every
     * shard has its own rows; `t.forShard(key)` views another one. This does not
     * change the default shard: a job scheduled with `shardKey: null` still runs
     * on `"__root__"`.
     * @default "__root__"
     * @example
     * ```ts
     * const t = lunoraTest(schema, { shardKey: "org_1" });
     * ```
     */
    shardKey?: string;

    /**
     * The export names of the topics in `lunora/queues.ts` (the keys of
     * `ctx.topics`). Each gets a recording publisher on mutation and action
     * contexts, built by `@lunora/queue`'s own `createTopicContext` — so the
     * batch cap, delay ceiling and reserved-key check reject as in production,
     * and a name not listed rejects on use. Bodies are recorded and size-checked
     * as `queues` records them, once per message however many subscriptions the
     * app declares; no subscription handler runs. Assert with
     * `harness.topics.published(name)`. Left unset, touching `ctx.topics` — or
     * calling `harness.topics.published()` — throws, naming this option.
     * @example
     * ```ts
     * const t = lunoraTest(schema, { topics: ["signups"] });
     * await t.mutation(signUp, { email: "a@example.test" });
     * expect(t.topics.published("signups")).toHaveLength(1);
     * ```
     */
    topics?: ReadonlyArray<string>;
}

/**
 * The in-memory test harness returned by {@link lunoraTest}. Mirrors the first
 * five methods of Convex's `convexTest`: `query` / `mutation` / `action` / `run`
 * / `withIdentity`. A harness is a view of one shard: all five use that shard's
 * in-memory `node:sqlite` database, so a write from one method is visible to a
 * read from another, and to every view of the same shard. `forShard` views
 * another shard. The `.global()` tables, the scheduler, the recorders and the
 * subscriptions' change signal are shared by every view.
 */
interface TestHarness {
    /** Run a registered `action` (or an inline `async (context) => …`) against the harness. */
    action: {
        <A extends ArgsValidator, R>(reference: RegisteredAction<A, R>, args: InferArgsInput<A>): Promise<R>;
        <R>(inline: InlineActionFunction<R>): Promise<R>;
    };
    /** Close every in-memory SQLite database of the harness, releasing the native handles. Idempotent; safe to call on any view. */
    close: () => void;

    /**
     * Return a harness view that runs on the given shard, as a call that names this `shardKey` does. Each shard holds its own
     * rows for every table but the `.global()` ones, which all shards share. The scheduler and the recorders are shared too,
     * and the identity and caller of this view are kept.
     * @example
     * ```ts
     * await t.forShard("org_1").mutation(createOrder, { total: 5 });
     *
     * expect(await t.forShard("org_2").query(listOrders, {})).toHaveLength(0);
     * ```
     */
    forShard: (shardKey: string) => TestHarness;

    /**
     * Send a request to a route on an `httpRouter()` and get its `Response`. `path` is resolved against
     * `http://localhost`. The route's `ctx` answers as this view's identity and caller. Headers on the request are not
     * read for identity: use `withIdentity`.
     *
     * As in the Worker, the route runs outside every shard: `ctx.run*` takes a generated `api` / `internal` reference,
     * found in `options.functions` (`internal*` functions included), and runs on the default shard `"__root__"` whatever
     * shard this view is on; `ctx.forShard(key)` names another. Each call is a dispatch of its own, so a mutation commits
     * or rolls back alone. `ctx.fetch` is `options.fetch`; `ctx.storage`, `ctx.live` and `ctx.fetchShard` throw. The
     * Worker's `authorizeShard` and request-level gates are not run.
     *
     * A failed `ctx.run*` throws what the Worker would: the code and message, no `data`, and `RPC_FAILED` /
     * "internal error" for an unhandled throw (the cause is logged).
     *
     * Rejects, whatever the route answered, when it runs a path `options.functions` does not list. Resolves once work
     * handed to `ctx.waitUntil` has settled, and rejects if any of it failed. Such work must therefore not wait for the
     * response body to be read. A streaming body runs after `t.http` resolved: what fails there shows in the stream or
     * the console and rejects nothing.
     * @example
     * ```ts
     * const response = await t.withIdentity({ userId: "u1" }).http(app, "/notes", { body: "hi", method: "POST" });
     *
     * expect(response.status).toBe(200);
     * ```
     */
    http: (router: TestHttpRouter, path: string, init?: RequestInit) => Promise<Response>;
    /** Run a registered `mutation` (or an inline `async (context) => …`) against the harness. */
    mutation: {
        <A extends ArgsValidator, R>(reference: RegisteredMutation<A, R>, args: InferArgsInput<A>): Promise<R>;
        <R>(inline: InlineMutationFunction<R>): Promise<R>;
    };

    /**
     * What handlers delivered through `ctx.notify` / `ctx.push` (enabled by
     * `options.notify`): `sent(channel?)` in send order, `clear()` to reset.
     * Both throw when the option was not passed. Shared with every view.
     */
    notify: FakeNotifyControls;
    /** Run a registered `query` (or an inline `async (context) => …`) against the harness. */
    query: {
        <A extends ArgsValidator, R>(reference: RegisteredQuery<A, R>, args: InferArgsInput<A>): Promise<R>;
        <R>(inline: InlineQueryFunction<R>): Promise<R>;
    };

    /**
     * What handlers enqueued through `ctx.queues` (declared by `options.queues`):
     * `sent(name?)` in send order, `clear()` to reset. A mutation's sends are
     * recorded once it commits, so one that throws leaves none. Both throw when
     * the option was not passed. Shared with every view.
     */
    queues: FakeQueueControls;

    /**
     * Direct db access at mutation-level (read + write), mirroring `convexTest`'s
     * `run`. This is the harness's trusted escape hatch: `ctx.db` here is always
     * the UNGUARDED writer, regardless of `options.enforceRls` or the schema's
     * RLS mode — seeding/asserting against a protected table never trips the
     * secure-by-default guard. A `ctx.runMutation`/`ctx.runQuery` call from
     * inside the body still dispatches the target as a real registered
     * procedure, so it is guarded exactly as `t.mutation`/`t.query` would guard
     * it.
     */
    run: <R>(function_: InlineMutationFunction<R>) => Promise<R>;

    /**
     * Controls for the fake in-memory scheduler. Always present; scheduler
     * jobs only execute when you call `advance(ms)` or `runPending()`.
     *
     * - `list()` — snapshot of all pending jobs (enqueue order).
     * - `advance(ms)` — tick the virtual clock forward by `ms` ms, executing every job
     * whose `scheduledFor` is now at or below virtual now.
     * - `runPending()` — execute all currently pending jobs regardless of their scheduled time.
     *
     * One scheduler serves every shard. A job runs on the shard its `shardKey`
     * names, else on the shard that scheduled it; `shardKey: null` is the default
     * shard.
     */
    scheduler: import("./fake-scheduler").FakeSchedulerControls;

    /**
     * Subscribe to a registered query (or inline query function) and receive
     * an async iterable of snapshots. The first value is emitted immediately
     * (the current query result). Subsequent values are emitted after each
     * `mutation` / `run` call on this harness completes.
     *
     * Subscriptions are table-agnostic — any mutation, on any shard, triggers a re-evaluation.
     * This matches the harness's single-writer model and keeps the implementation
     * free of DO machinery.
     * @example
     * ```ts
     * const sub = t.subscribe(list, {});
     * const first = await sub.next(); // current result
     * await t.mutation(send, { author: "ada", body: "hi" });
     * const second = await sub.next(); // updated result
     * await sub.return(); // unsubscribe
     * ```
     *
     * The iterable is lazy — it never buffers more than one pending result.
     * If you do not consume fast enough and multiple mutations fire, the next
     * `next()` call will reflect the most-recent state (intermediate snapshots
     * are coalesced).
     */
    subscribe: {
        <A extends ArgsValidator, R>(reference: RegisteredQuery<A, R>, args: InferArgsInput<A>): TestSubscription<R>;
        <R>(inline: InlineQueryFunction<R>): TestSubscription<R>;
    };

    /**
     * What handlers published through `ctx.topics` (declared by `options.topics`):
     * `published(name?)` in publish order, `clear()` to reset. Like queue sends, a
     * mutation's are recorded once it commits. Both throw when the option was not passed.
     * Shared with every view.
     */
    topics: FakeTopicControls;

    /**
     * What handlers attached to `ctx.span` — the **wide event** — during this
     * harness's runs, so a test can assert the instrumentation itself:
     *
     * ```ts
     * await t.mutation(checkout, { items: 3 });
     * expect(t.wideEvent().attributes["cart.items"]).toBe(3);
     * ```
     *
     * Accumulates across calls (it is not reset per run). Shared with every view.
     */
    wideEvent: () => RecordedWideEvent;

    /**
     * Return a harness view on the same shard that reports the given calling app on `ctx.caller`, as a request
     * that arrived over a service binding with a valid call token would; `null` is a request that carried none. The identity of
     * this view is kept: a service call has no user, so a view that is both is a test of a caller that asserts a user.
     */
    withCaller: (caller: null | ServiceCaller) => TestHarness;

    /** Return a harness view on the same shard that reports the given identity on `ctx.auth`. The caller of this view is kept. */
    withIdentity: (identity: TestIdentity) => TestHarness;
}

type RunRegisteredFunction = typeof runRegisteredFunction;

/** The app-specific surfaces codegen adds to a mutation context (and an action's) on top of `MutationCtx`. */
type HarnessMutationContext = CallerSurface & MutationCtx & NotifySurfaces & QueueSurface & TopicSurface;

/** `ctx.caller`, which codegen adds to every context of an app that declares `incomingCalls`. */
interface CallerSurface {
    readonly caller: null | ServiceCaller;
}

/** One view of the harness: an identity and a caller on one shard. */
interface HarnessView {
    /** Run a registered function as a request of its own: transaction, budget and wire round trip. */
    dispatch: (kind: "action" | "mutation" | "query", reference: unknown, args: unknown) => Promise<unknown>;
    harness: TestHarness;
    runScheduledJob: (kind: "action" | "mutation", reference: unknown, args: unknown) => Promise<unknown>;
}

/** The clock the current top-level harness call reads through `ctx.now`. */
const runClock = new AsyncLocalStorage<number>();

/**
 * Production encodes every registered dispatch result on the shard, sends it as JSON and decodes it
 * in the client, so a value the codec cannot carry fails there, `undefined` fields and functions
 * disappear, `-0` arrives as `0` and an array hole as `null`. A test must see
 * what a client sees, so registered results take the same round trip. Composed `ctx.runQuery` /
 * `ctx.runMutation` results are not encoded in production, so they are not encoded here either.
 */
const wireRoundTrip = (value: unknown): unknown => {
    try {
        // Wrapped as the response body is, so a top-level `undefined` survives `JSON.stringify` as an absent field.
        // Not `structuredClone`: the point is JSON's losses (`-0`, holes, functions), which it would keep.
        const json = JSON.stringify({ result: encodeWire(value) });
        const body = JSON.parse(json) as { result?: unknown };

        return decodeWire(body.result);
    } catch (error) {
        throw new LunoraError("WIRE_ENCODE_FAILED", error instanceof Error ? error.message : String(error), { cause: error });
    }
};

/** Each top-level dispatch's resource budget, so overlapping queries and actions never share one. */
const dispatchBudget = new AsyncLocalStorage<TransactionHeadroomTracker>();

/**
 * Build the `subscribe` method for a harness view. Extracted to keep
 * `createView` below the 4-level function-nesting limit.
 *
 * Returned function signature: `(referenceOrInline, args?) => TestSubscription`
 *
 * Design — push-based channel with a single pending-result slot:
 * - On each mutation, the listener re-evaluates the query and either resolves a waiting
 * `next()` call immediately, or stores the snapshot so the next `next()` resolves synchronously.
 * - Intermediate snapshots between two `next()` calls are coalesced (the next `next()` sees
 * the most-recent state).
 */
const buildSubscribe = (
    runRegistered: RunRegisteredFunction,
    queryContext: CallerSurface & QueryCtx,
    mutationListeners: Set<() => void>,
    clock: () => number,
): TestHarness["subscribe"] => {
    const factory = (referenceOrInline: unknown, args?: unknown): TestSubscription<unknown> => {
        let done = false;
        // Parked `next()` callers awaiting the next emit. An array (not a single
        // slot) so concurrent `next()` calls — e.g. `Promise.all([sub.next(),
        // sub.next()])` — all settle rather than the later call orphaning the
        // earlier one's promise. Every waiter settles from the same emit.
        const pendingWaiters: { reject: (error: unknown) => void; resolve: (value: IteratorResult<unknown>) => void }[] = [];
        let pendingResult: IteratorResult<unknown> | undefined;
        // A buffered re-evaluation FAILURE (mutually exclusive with pendingResult;
        // each emit clears the other). Wrapped in an object so an `undefined`
        // thrown value is still distinguishable from "no error buffered".
        let pendingError: { error: unknown } | undefined;

        // Monotonic notification sequence. Listener re-evaluations run concurrently
        // (each is a `runQuery().then(emit)`), so their promises can resolve out of
        // notification order — e.g. two back-to-back mutations whose snapshots resolve
        // in reverse would leave the OLDER snapshot buffered last. Each emit carries
        // the seq it was issued for; a stale emit (one a newer notification has already
        // superseded) is dropped so the latest state always wins.
        let latestSeq = 0;
        let appliedSeq = 0;

        // Every (re-)evaluation is its own run: it reads the clock as of that run.
        const runQuery = (): Promise<unknown> =>
            runClock.run(clock(), () => {
                if (registeredFunctionKind(referenceOrInline)) {
                    return runRegistered("query", referenceOrInline as never, queryContext, args, false);
                }

                return Promise.resolve((referenceOrInline as InlineQueryFunction<unknown>)(queryContext));
            });

        const emit = (seq: number, value: unknown): void => {
            // Drop a snapshot a newer notification has already superseded.
            if (seq < appliedSeq) {
                return;
            }

            appliedSeq = seq;

            const iterResult: IteratorResult<unknown> = { done: false, value };

            if (pendingWaiters.length === 0) {
                // No one is waiting — buffer for the next next() call, coalescing
                // any previously buffered result/error.
                pendingResult = iterResult;
                pendingError = undefined;
            } else {
                // This emit is the freshest snapshot; discard any older buffered
                // result/error so a later next() doesn't resurface a superseded one.
                pendingResult = undefined;
                pendingError = undefined;

                for (const waiter of pendingWaiters.splice(0)) {
                    waiter.resolve(iterResult);
                }
            }
        };

        /**
         * Surface a re-evaluation FAILURE at `seq`. Without this a query that
         * throws during a post-mutation re-eval would leave `appliedSeq` stuck
         * below `latestSeq` forever, so every later `next()` parks and never
         * settles. Advancing `appliedSeq` and rejecting/buffering the error lets
         * `next()` reject instead of hanging.
         */
        const emitError = (seq: number, error: unknown): void => {
            if (seq < appliedSeq) {
                return;
            }

            appliedSeq = seq;

            if (pendingWaiters.length === 0) {
                pendingError = { error };
                pendingResult = undefined;
            } else {
                pendingResult = undefined;
                pendingError = undefined;

                for (const waiter of pendingWaiters.splice(0)) {
                    waiter.reject(error);
                }
            }
        };

        /** Curry `emit` so the seq is captured and `.then(emitAt(seq))` stays a clean reference pass. */
        const emitAt =
            (seq: number) =>
            (value: unknown): void => {
                emit(seq, value);
            };

        /** Curry `emitError` so the seq is captured for a `.catch(emitErrorAt(seq))`. */
        const emitErrorAt =
            (seq: number) =>
            (error: unknown): void => {
                emitError(seq, error);
            };

        const listener = (): void => {
            if (done) {
                return;
            }

            latestSeq += 1;

            const seq = latestSeq;

            // Fire-and-forget: re-run the query and emit. A rejection is surfaced to
            // waiting/next next() callers via emitError (not propagated back to the
            // mutation that triggered the re-eval).
            runQuery().then(emitAt(seq)).catch(emitErrorAt(seq));
        };

        mutationListeners.add(listener);

        const iterator: TestSubscription<unknown> = {
            [Symbol.asyncIterator](): AsyncIterator<unknown, unknown> {
                return iterator;
            },

            next: (): Promise<IteratorResult<unknown>> => {
                if (done) {
                    return Promise.resolve({ done: true, value: undefined });
                }

                // A buffered result/error is safe to consume only if it reflects the
                // most recent notification (`appliedSeq === latestSeq`). If a newer
                // re-evaluation is still in flight, the buffer is stale — fall through
                // and wait for that emit so next() never resolves to a superseded
                // snapshot (the schedule-then-write race, where the schedule's empty
                // re-eval buffers before the write's re-eval lands).
                if (appliedSeq === latestSeq) {
                    if (pendingError !== undefined) {
                        const { error } = pendingError;

                        pendingError = undefined;

                        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- re-surfaces the subscription's original thrown value verbatim
                        return Promise.reject(error);
                    }

                    if (pendingResult !== undefined) {
                        const result = pendingResult;

                        pendingResult = undefined;

                        return Promise.resolve(result);
                    }
                }

                if (appliedSeq < latestSeq) {
                    // A newer notification is mid-flight; wait for its emit rather than
                    // racing it with our own runQuery(). Multiple concurrent next()
                    // calls each park their own resolver so none is orphaned.
                    return new Promise<IteratorResult<unknown>>((resolve, reject) => {
                        pendingWaiters.push({ reject, resolve });
                    });
                }

                // No notification outstanding — return the current query result. If
                // the query itself rejects, this next() rejects (surfacing the error).
                return runQuery().then((value) => {
                    // A mutation may have buffered a newer result/error while we
                    // evaluated; prefer it.
                    if (pendingError !== undefined) {
                        const { error } = pendingError;

                        pendingError = undefined;

                        throw error;
                    }

                    if (pendingResult !== undefined) {
                        const result = pendingResult;

                        pendingResult = undefined;

                        return result;
                    }

                    return { done: false, value } satisfies IteratorResult<unknown>;
                });
            },

            return: (): Promise<IteratorResult<unknown>> => {
                done = true;
                mutationListeners.delete(listener);

                // Settle every parked next() as done so no caller hangs after return().
                for (const waiter of pendingWaiters.splice(0)) {
                    waiter.resolve({ done: true, value: undefined });
                }

                return Promise.resolve({ done: true, value: undefined });
            },
        };

        // Emit the initial snapshot (seq 0, the baseline) so the first next() sees
        // data immediately without waiting for a mutation. A failing initial query
        // is surfaced through emitError so the first next() rejects rather than hangs.
        runQuery().then(emitAt(0)).catch(emitErrorAt(0));

        return iterator;
    };

    return factory;
};

/**
 * Spin up an in-memory Lunora function harness for `schema`.
 *
 * `lunoraTest(schema)` runs the migrations against a fresh `node:sqlite`
 * database per shard, builds the same `ctx.db` writer the real Durable Object builds (via
 * `@lunora/shard-engine`'s `createShardCtxDb`, with the same `enforceRls: true`
 * production's generated `buildCtx` passes), and returns a harness whose
 * `query` / `mutation` / `action` execute a registered function's `handler`
 * directly — no Durable Object, no `wrangler`, no network. Under a
 * `.rls("required")` schema a procedure missing `.use(rls(...))` therefore
 * rejects here exactly as it would on its first production dispatch — see
 * `LunoraTestOptions.enforceRls` to opt out, and `run`'s doc for the trusted
 * escape hatch (always unguarded).
 *
 * **v1 surfaces now supported:**
 *
 * - `ctx.env` (all contexts): inject the validated env via `options.env`; unset it
 * stays `undefined`, matching the optional `ctx.env?` field.
 * - `ctx.fetch` (actions and HTTP routes): inject a custom `fetch` via `options.fetch`.
 * - `harness.http(router, path, init)`: send a request to an `httpRouter()` route.
 * - `ctx.scheduler` (mutations + actions): fully functional fake with virtual clock;
 * control via `harness.scheduler.advance(ms)` / `runPending()` / `list()`. As in
 * production it is transactional inside a mutation: a job scheduled by a mutation
 * that then throws never becomes pending.
 * - `ctx.queues` (mutations + actions): recording producers for `options.queues`;
 * inspect via `harness.queues.sent(name)`.
 * - `ctx.topics` (mutations + actions): recording publishers for `options.topics`;
 * inspect via `harness.topics.published(name)`.
 * - `ctx.notify` / `ctx.push` (all contexts): built from `options.notify` with
 * recorded deliveries and in-memory subscriptions; inspect via `harness.notify.sent()`.
 * - `harness.subscribe(query, args)`: async iterable that re-emits after mutations.
 * - `.shardBy()` and `.global()` tables: `harness.forShard(key)` runs on another shard.
 *
 * **v1 stubs (still throwing):** `ctx.storage`, `ctx.vectors`, `ctx.workflows`.
 * These are clearly documented follow-ups.
 */
const lunoraTest = (schema: TestSchema, options?: LunoraTestOptions): TestHarness => {
    // Build the function registry map from the options object.
    const functionRegistryMap = new Map<string, { handler: unknown; kind: string }>(
        Object.entries(options?.functions ?? {}).map(([path, function_]) => [path, function_ as { handler: unknown; kind: string }]),
    );

    // Mutation listeners — subscription sources register here to be notified
    // after every mutation/run completes. Each listener is called with no args
    // and should re-evaluate its query snapshot.
    const mutationListeners = new Set<() => void>();

    // Set while a stored `.global()` row has not been announced: it stays when its mutation rolls back, and an action
    // commits it with no mutation at all.
    let globalWritePending = false;

    const notifyMutationListeners = (): void => {
        globalWritePending = false;

        for (const listener of mutationListeners) {
            listener();
        }
    };

    /** Notify the listeners after an entry that committed no mutation, if it stored a `.global()` row. */
    const announceGlobalWrites = (): void => {
        if (globalWritePending) {
            notifyMutationListeners();
        }
    };

    /** Pass-through `.then` callback: notify subscription listeners after a successful top-level mutation entry. */
    const notifyAfter = <R>(result: R): R => {
        notifyMutationListeners();

        return result;
    };

    // `ctx.now` for every context. Production captures it once per execution, so
    // the harness reads the clock when a handler touches `ctx.now` — not once when
    // the harness is built, which left a test that moved the clock with
    // `vi.setSystemTime` after setup reading a stale instant. A fixed
    // `options.now` still wins. The fake scheduler's virtual clock is seeded
    // from the same starting instant, so `ctx.scheduler.runAt(ctx.now + delay, …)`
    // schedules against the clock `ctx.now` reports.
    const currentNow = (): number => options?.now ?? Date.now();
    const schedulerSeedNow = currentNow();

    // Each top-level call runs under its own clock (see `runClock`). Nested calls inherit
    // it, overlapping calls keep their own, and a synchronous throw restores it.
    const inRun = <F extends (...args: never[]) => unknown>(run: F): F =>
        ((...args: never[]) => runClock.run(currentNow(), () => (run as (...callArgs: never[]) => unknown)(...args))) as F;
    // One recorder per harness (shared by the query/mutation/action contexts, so a
    // `ctx.runMutation` from a query accumulates onto the same wide event the real
    // runtime would — a composed call reuses the outer dispatch's span).
    const dispatchSpan = createRecordingSpan();
    // Recorders shared by every view, like the scheduler: what one identity's
    // handler sends is visible from any `withIdentity` scope.
    const { controls: queueControls, surfacesFor: queueSurfacesFor } = createFakeQueues(options?.queues);
    const { controls: topicControls, surfacesFor: topicSurfacesFor } = createFakeTopics(options?.topics);
    const { controls: notifyControls, surfaces: notifySurfaces } = createFakeNotify(options?.notify, options?.env ?? {});

    // One scheduler and one virtual clock for every shard and view.
    const { controls: schedulerControls, scheduler: fakeScheduler } = createFakeScheduler(
        // The whole job runs under the fire time's clock, so `ctx.now` and every composed
        // `ctx.runQuery` / `ctx.runMutation` read the same virtual instant. No identity or caller: a
        // scheduled dispatch is not the call that scheduled it.
        (kind, reference, shardKey, args, nowMs) =>
            // eslint-disable-next-line @typescript-eslint/no-use-before-define, unicorn/no-null -- invoked only by a sweep, after construction completes; `null` is the anonymous sentinel of both
            runClock.run(nowMs, () => createView(null, null, shardKey).runScheduledJob(kind, reference, args)),
        functionRegistryMap,
        schedulerSeedNow,
    );

    const shards = createShards(schema, {
        enforceRls: options?.enforceRls,
        events: options?.events,
        functions: options?.functions ?? {},
        headroomScope: dispatchBudget,
        onGlobalWrite: () => {
            globalWritePending = true;
        },
        scheduler: fakeScheduler,
    });

    const createView = (identity: null | TestIdentity, caller: null | ServiceCaller, shardKey: string): HarnessView => {
        const { createWriters, eventSurfaces, runInTransaction, runWithBudget, scheduler } = shards.shardFor(shardKey);

        /** Run one top-level mutation entry, then notify the subscriptions of what it left behind. */
        const runMutationEntry = <R>(body: () => Promise<R> | R): Promise<R> => runInTransaction(body).then(notifyAfter).finally(announceGlobalWrites);
        /** Run one top-level action entry. Its own shard writes notify nobody; a `.global()` write does. */
        const runActionEntry = <R>(body: () => Promise<R>): Promise<R> => runWithBudget(body).finally(announceGlobalWrites);

        const resolved = resolveInProcessIdentity(identity);
        const auth: AuthState = {
            getIdentity: () => Promise.resolve(resolved.claims),
            userId: resolved.userId,
        };
        const { database, rawDatabase } = createWriters(resolved);
        const sendSurfaces: QueueSurface & TopicSurface = { ...queueSurfacesFor(scheduler), ...topicSurfacesFor(scheduler) };

        const queryContext: CallerSurface & NotifySurfaces & QueryCtx = {
            ...notifySurfaces,
            auth,
            caller,
            db: database,
            env: options?.env,
            log: noopLog,
            metrics: noopMetrics,
            get now(): number {
                return runClock.getStore() ?? currentNow();
            },
            newId: () => crypto.randomUUID(),
            // Math.random, as production's unkeyed draw does, so a test that stubs it controls the value.
            // eslint-disable-next-line sonarjs/pseudo-random -- the unkeyed draw is Math.random by design; secrets use crypto.getRandomValues
            random: () => Math.random(),
            shardKey,
            span: dispatchSpan.handle,
            trace: passthroughTrace,

            runQuery: ((reference: never, args: never) =>
                // eslint-disable-next-line @typescript-eslint/no-use-before-define -- lazy closure: invoked only when a handler calls ctx.runQuery, after construction completes
                runInternal("query", reference, queryContext, args) as Promise<never>) as unknown as QueryCtx["runQuery"],
            secrets: stubProxy("secrets") as QueryCtx["secrets"],
            storage: stubProxy("storage") as QueryCtx["storage"],
            vectors: stubProxy("vectors") as QueryCtx["vectors"],
        };

        const mutationContext: HarnessMutationContext = {
            ...notifySurfaces,
            ...eventSurfaces,
            ...sendSurfaces,
            auth,
            caller,
            db: database,
            env: options?.env,
            log: noopLog,
            metrics: noopMetrics,
            get now(): number {
                return runClock.getStore() ?? currentNow();
            },
            newId: () => crypto.randomUUID(),
            // Math.random, as production's unkeyed draw does, so a test that stubs it controls the value.
            // eslint-disable-next-line sonarjs/pseudo-random -- the unkeyed draw is Math.random by design; secrets use crypto.getRandomValues
            random: () => Math.random(),
            shardKey,
            span: dispatchSpan.handle,
            trace: passthroughTrace,

            runMutation: ((reference: never, args: never) =>
                // eslint-disable-next-line @typescript-eslint/no-use-before-define -- lazy closure: invoked only when a handler calls ctx.runMutation, after construction completes
                runInternal("mutation", reference, mutationContext, args) as Promise<never>) as unknown as MutationCtx["runMutation"],

            runQuery: ((reference: never, args: never) =>
                // eslint-disable-next-line @typescript-eslint/no-use-before-define -- lazy closure: invoked only when a handler calls ctx.runQuery, after construction completes
                runInternal("query", reference, queryContext, args) as Promise<never>) as unknown as QueryCtx["runQuery"],
            scheduler,
            secrets: stubProxy("secrets") as MutationCtx["secrets"],
            storage: stubProxy("storage") as MutationCtx["storage"],
            vectors: stubProxy("vectors") as MutationCtx["vectors"],
            workflows: stubProxy("workflows") as MutationCtx["workflows"],
        };

        // The trusted escape hatch's context: same auth/env/scheduler/runMutation/
        // runQuery as `mutationContext` (composed `ctx.runMutation`/`ctx.runQuery`
        // calls still dispatch registered procedures through the GUARDED
        // `mutationContext`/`queryContext` closures above — only DIRECT `ctx.db`
        // access from a `t.run` body is unguarded), but `db` is the raw writer.
        // Backs `harness.run` only — `query`/`mutation`/`action` dispatch (both the
        // registered-procedure and inline-callback forms) stays on the guarded
        // `queryContext`/`mutationContext`/`actionContext` above.
        // Copy the descriptors, not the values: a spread would evaluate the `now` getter once.
        const rawMutationContext = Object.defineProperties(
            {},
            {
                ...Object.getOwnPropertyDescriptors(mutationContext),
                db: { enumerable: true, value: rawDatabase },
            },
        ) as HarnessMutationContext;

        // `services` is not on the base ActionCtx: codegen adds it to the app's own
        // action context when `lunora.config` declares services.
        const actionContext: ActionCtx & CallerSurface & NotifySurfaces & QueueSurface & TopicSurface & { services: Record<string, object> } = {
            ...notifySurfaces,
            ...eventSurfaces,
            ...sendSurfaces,
            auth,
            caller,
            db: database,
            env: options?.env,
            // Use the injected fetch when provided; fall back to the v1 stub otherwise.
            fetch: options?.fetch ?? (stubProxy("fetch", "fetch") as ActionCtx["fetch"]),
            log: noopLog,
            metrics: noopMetrics,
            get now(): number {
                return runClock.getStore() ?? currentNow();
            },
            newId: () => crypto.randomUUID(),
            // Math.random, as production's unkeyed draw does, so a test that stubs it controls the value.
            // eslint-disable-next-line sonarjs/pseudo-random -- the unkeyed draw is Math.random by design; secrets use crypto.getRandomValues
            random: () => Math.random(),
            shardKey,
            span: dispatchSpan.handle,
            trace: passthroughTrace,

            runAction: ((reference: never, args: never) =>
                // eslint-disable-next-line @typescript-eslint/no-use-before-define -- lazy closure: invoked only when a handler calls ctx.runAction, after construction completes
                runInternal("action", reference, actionContext, args) as Promise<never>) as unknown as ActionCtx["runAction"],

            // An action is not transactional, so a mutation it composes opens its
            // OWN BEGIN/COMMIT span — exactly as the generated shard's
            // `runMutationTransaction` does when `ctx.runMutation` is reached from a
            // non-mutation dispatch. Without it the composed handler's writes
            // autocommit one by one, so a mid-handler throw leaves the earlier ones
            // behind — the opposite of the atomicity the documented "do the
            // transactional work in a mutation and call it from the action" recipe
            // promises.
            runMutation: ((reference: never, args: never) =>
                runMutationEntry(() =>
                    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- lazy closure: invoked only when a handler calls ctx.runMutation, after construction completes
                    runInternal("mutation", reference, mutationContext, args),
                ) as Promise<never>) as unknown as MutationCtx["runMutation"],

            runQuery: ((reference: never, args: never) =>
                // eslint-disable-next-line @typescript-eslint/no-use-before-define -- lazy closure: invoked only when a handler calls ctx.runQuery, after construction completes
                runInternal("query", reference, queryContext, args) as Promise<never>) as unknown as QueryCtx["runQuery"],
            scheduler,
            secrets: stubProxy("secrets") as ActionCtx["secrets"],
            services: servicesContext(options?.services),
            storage: stubProxy("storage") as ActionCtx["storage"],
            vectors: stubProxy("vectors") as ActionCtx["vectors"],
            workflows: stubProxy("workflows") as ActionCtx["workflows"],
        };

        // Internal (server-to-server) dispatch surface used by ctx.run*. Mirrors
        // prod's `isSystemDispatch()` branch: internal functions are reachable here.
        const runInternal = (expected: "action" | "mutation" | "query", reference: unknown, context: unknown, args: unknown): Promise<unknown> => {
            const path = registeredFunctionKind(reference) === undefined ? referencePath(reference) : undefined;

            if (path === undefined) {
                return runRegisteredFunction(expected, reference as never, context, args, true);
            }

            const registered = functionRegistryMap.get(path);

            if (registered === undefined) {
                throw unknownFunction(path);
            }

            return runRegisteredFunction(expected, registered as never, context, args, true);
        };

        // Internal functions are reachable: the Worker and the scheduler are server-to-server surfaces.
        const dispatch: HarnessView["dispatch"] = (kind, reference, args) => {
            const contexts = { action: actionContext, mutation: mutationContext, query: queryContext };
            // Encoded inside a mutation's transaction, as production does, so an unencodable return rolls it back.
            const body = (): Promise<unknown> => runInternal(kind, reference, contexts[kind], args).then(wireRoundTrip);

            if (kind === "mutation") {
                return runMutationEntry(body);
            }

            return kind === "action" ? runActionEntry(body) : runWithBudget(body);
        };

        // Top-level dispatch for the fake scheduler. A scheduled job is a fresh
        // top-level entry (production dispatches it back to the Worker as its own
        // RPC), so a scheduled mutation runs inside its own BEGIN/COMMIT span and
        // notifies subscription listeners on success — mirroring a `t.mutation(...)`
        // call. A scheduled action runs unwrapped (no rollback semantics), exactly
        // as `runInternal` would. `internal*` targets are reachable here because the
        // scheduler is the trusted server-dispatch surface (allowInternal = true).
        const runScheduledJob: HarnessView["runScheduledJob"] = (kind, reference, args) => {
            if (kind === "mutation") {
                return dispatch(kind, reference, args);
            }

            return runActionEntry(() => runInternal("action", reference, actionContext, args));
        };

        const query = ((referenceOrInline: unknown, args?: unknown): Promise<unknown> => {
            if (registeredFunctionKind(referenceOrInline)) {
                return runWithBudget(() => runRegisteredFunction("query", referenceOrInline as never, queryContext, args, false).then(wireRoundTrip));
            }

            return runWithBudget(() => Promise.resolve((referenceOrInline as InlineQueryFunction<unknown>)(queryContext)));
        }) as TestHarness["query"];

        const mutation = ((referenceOrInline: unknown, args?: unknown): Promise<unknown> => {
            const body = registeredFunctionKind(referenceOrInline)
                ? (): Promise<unknown> => runRegisteredFunction("mutation", referenceOrInline as never, mutationContext, args, false).then(wireRoundTrip)
                : (): unknown => (referenceOrInline as InlineMutationFunction<unknown>)(mutationContext);

            return runMutationEntry(body);
        }) as TestHarness["mutation"];

        const action = ((referenceOrInline: unknown, args?: unknown): Promise<unknown> => {
            if (registeredFunctionKind(referenceOrInline)) {
                return runActionEntry(() => runRegisteredFunction("action", referenceOrInline as never, actionContext, args, false).then(wireRoundTrip));
            }

            return runActionEntry(() => Promise.resolve((referenceOrInline as InlineActionFunction<unknown>)(actionContext)));
        }) as TestHarness["action"];

        // A subscription re-run is its own top-level dispatch (production re-dispatches
        // the query), so it gets a fresh budget rather than accumulating onto the last one.
        const subscribe = buildSubscribe(
            (...parameters) => runWithBudget(() => runRegisteredFunction(...parameters).then(wireRoundTrip)),
            queryContext,
            mutationListeners,
            () => options?.now ?? Date.now(),
        );

        /** One `ctx.run*` of an HTTP route: the path names the function, and the call is a request of its own. */
        const dispatchFromRoute = (targetShard: string, path: string, args: unknown): Promise<unknown> | undefined => {
            const registered = functionRegistryMap.get(path);
            const kind = registeredFunctionKind(registered);

            if (kind === undefined) {
                return undefined;
            }

            return runClock.run(currentNow(), () => createView(identity, caller, targetShard).dispatch(kind, registered, wireRoundTrip(args ?? {})));
        };

        const http: TestHarness["http"] = (router, path, init) =>
            serveHttpRoute(
                {
                    auth,
                    caller,
                    dispatch: dispatchFromRoute,
                    env: options?.env,
                    fetch: actionContext.fetch,
                    // Not a shard's deferring facade: the Worker's scheduler is never part of a transaction.
                    scheduler: fakeScheduler,
                },
                router,
                path,
                init,
            );

        // The inline `t.run` body, hoisted so the harness object stays shallow.
        const runTopLevelInline = (function_: InlineMutationFunction<unknown>): Promise<unknown> => runMutationEntry(() => function_(rawMutationContext));

        const harness: TestHarness = {
            action: inRun(action),
            close: shards.close,
            forShard: (next) => createView(identity, caller, next).harness,
            http,
            mutation: inRun(mutation),
            notify: notifyControls,
            query: inRun(query),
            queues: queueControls,
            run: inRun(runTopLevelInline) as TestHarness["run"],
            scheduler: schedulerControls,
            subscribe,
            topics: topicControls,
            wideEvent: () => dispatchSpan.recorded,
            // A scoped view runs on the SAME shard, so writes performed under an
            // identity persist for every accessor.
            withCaller: (next) => createView(identity, next, shardKey).harness,
            withIdentity: (next) => createView(next, caller, shardKey).harness,
        };

        return { dispatch, harness, runScheduledJob };
    };

    // eslint-disable-next-line unicorn/no-null -- a fresh harness has no identity or caller; `null` is the anonymous sentinel of both
    return createView(null, options?.caller ?? null, options?.shardKey ?? DEFAULT_SHARD_KEY).harness;
};

export { lunoraTest };
export type { RecordedWideEvent } from "./context-fakes";
export type { FakeNotifyControls, NotifyChannel, SentNotification } from "./fake-notify";
export type { FakeQueueControls, SentQueueMessage } from "./fake-queues";
export type { FakeScheduledJob, FakeSchedulerControls, ScheduledJobFailure, SweepOptions } from "./fake-scheduler";
export type { FakeTopicControls, PublishedTopicMessage } from "./fake-topics";
export type { TestHttpRouter } from "./http-routes";
export type { FunctionRegistry, LunoraTestOptions, TestHarness, TestIdentity, TestSubscription };
