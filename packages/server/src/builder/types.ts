import type { Infer, Validator } from "@lunora/values";

import type {
    ActionCtx as ActionContext,
    ArgsValidator,
    DurableStreamOptions,
    ExposeConfig,
    FunctionKind,
    InferArgs,
    MutationCtx as MutationContext,
    QueryCtx as QueryContext,
    RegisteredAction,
    RegisteredInternalAction,
    RegisteredInternalMutation,
    RegisteredInternalQuery,
    RegisteredInternalStream,
    RegisteredMutation,
    RegisteredQuery,
    RegisteredStream,
    X402ProcedureConfig,
} from "../types";

/**
 * Options for the `.stream()` terminal. `durable: true` is shorthand for
 * `durable: {}` — the runtime only ever sees the object form.
 */
export interface StreamOptions {
    durable?: boolean | DurableStreamOptions;
}

/** Builder discriminator. Codegen reads this kind. */
export type TerminalKind = FunctionKind;

/** Initial (empty) accumulated args for a fresh builder. */
export type EmptyArgs = Record<never, never>;

/**
 * `next()` advances the middleware chain. Called with no argument it forwards
 * the current context unchanged; called with `{ ctx }` it shallow-merges the
 * extension, and the result type reflects the widened context.
 */
export interface MiddlewareNext<ContextIn> {
    (): Promise<ContextIn>;
    <Extension extends Record<string, unknown>>(options: { ctx: Extension }): Promise<ContextIn & Extension>;
}

/**
 * A middleware receives the current context and a `next` continuation. Its
 * return type becomes the builder's new context, so `return next({ ctx })`
 * propagates the extension into every downstream `.use()` and the handler.
 */
export type Middleware<ContextIn, ContextOut> = (options: { ctx: ContextIn; next: MiddlewareNext<ContextIn> }) => ContextOut | Promise<ContextOut>;

/**
 * What a policy middleware (`rls()`, `mask()`) returns: a middleware generic over
 * the procedure context it is attached to, handing that same context on.
 *
 * Generic so `.use()` instantiates it with the builder's own context: a generated
 * `QueryCtx` / `MutationCtx` carries a typed `db` facade that is not assignable to
 * the untyped writer shape a policy module projects. Keeping the caller's type is
 * sound because the runtime only swaps `db` (and `orm`) for wrappers of the same
 * facade. `Required` is everything else the policies read (`auth`, a `tenantId`
 * an earlier middleware adds), so attaching them where it is missing is still a
 * type error rather than an `undefined` at request time.
 */
export type PolicyMiddleware<Required = unknown> = <Context extends Required & { db: object }>(options: {
    ctx: Context;
    next: MiddlewareNext<Context>;
}) => Promise<Context>;

/**
 * The context a `.use(...)` step actually receives: the procedure context plus
 * `args`, the call's arguments as declared by `.input(...)` up to this point in
 * the chain.
 *
 * A middleware that gates on the payload — a CAPTCHA token, a signup email —
 * has nowhere else to read it from: the procedure context carries the resolved
 * identity, not the request body. `args` is surfaced only AFTER the validators
 * have run, and as a frozen shallow copy, so a middleware cannot rewrite what
 * the handler is then handed.
 *
 * This is a PROCEDURE-builder surface. `httpAction` / `httpRoute` have no
 * `.use()` chain at all (`HttpActionCtx` is not a builder context) — an HTTP
 * handler reads its own `request` / `searchParams` / `body` and calls the
 * underlying helper (`verifyTurnstile(...)`, `assertEmailAllowed(...)`) inline,
 * or mounts a hono middleware.
 */
export type MiddlewareContext<Context, Args extends ArgsValidator> = Context & { readonly args: Readonly<InferArgs<Args>> };

/** What a guard gets: the call's validated arguments and the query's whole context, caller included. */
export interface GuardOptions<Args = Record<string, unknown>, Context = QueryContext> {
    readonly args: Args;
    readonly ctx: Context;
}

/** What a guard may return: an object to grant, or nothing. */
// eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- a guard that only throws is declared to return void, which is not assignable to undefined
export type GuardResult = object | void;

/**
 * Decides whether a caller may run a query, by throwing when not. What it returns is the `grant` the handler receives: a small
 * object of values the wire codec accepts, such as `{ role: "admin" }`.
 */
export type Guard<Args = Record<string, unknown>, Context = QueryContext, Grant extends GuardResult = GuardResult> = (
    options: GuardOptions<Args, Context>,
) => Grant | Promise<Grant>;

/** What a guard adds to the `grant`: its return value, or nothing when it returns none. */
export type GrantOf<Returned> = Returned extends object ? Returned : unknown;

/** The context behind a guard, without the caller: the result is shared by everyone the guard lets through with an equal grant. */
export type GuardedContext<Context> = Omit<Context, "auth" | "ip">;

/**
 * A query builder after `.guard()`. Its handler gets the `grant` and no caller. A `.use()` step still gets the whole context: an
 * `rls()` policy has to read who is asking, and a query that does is run for each caller rather than shared.
 */
export interface GuardedQueryBuilder<Context, Args extends ArgsValidator, Grant, Output = undefined> {
    readonly __lunoraProcedure: "query";

    /** See {@link QueryBuilder.expose}. */
    expose: (config: ExposeConfig) => GuardedQueryBuilder<Context, Args, Grant, Output>;

    /** A further guard. They run in order, and a later grant wins over an equal key of an earlier one. */
    guard: <Returned extends GuardResult>(
        check: Guard<InferArgs<Args>, Context, Returned>,
    ) => GuardedQueryBuilder<Context, Args, Grant & GrantOf<Returned>, Output>;
    input: <A extends ArgsValidator>(validators: A) => GuardedQueryBuilder<Context, A & Args, Grant, Output>;

    /** See {@link QueryBuilder.meta}. */
    meta: (value: Record<string, unknown>) => GuardedQueryBuilder<Context, Args, Grant, Output>;
    output: <V extends Validator>(validator: V) => GuardedQueryBuilder<Context, Args, Grant, Infer<V>>;
    query: [Output] extends [undefined]
        ? <R>(
              handler: (options: { args: InferArgs<Args>; ctx: GuardedContext<Context>; grant: Readonly<Grant> }) => Promise<R> | R,
          ) => RegisteredQuery<Args, Awaited<R>>
        : (
              handler: (options: { args: InferArgs<Args>; ctx: GuardedContext<Context>; grant: Readonly<Grant> }) => Output | Promise<Output>,
          ) => RegisteredQuery<Args, Output>;
    use: <ContextOut>(middleware: Middleware<MiddlewareContext<Context, Args>, ContextOut>) => GuardedQueryBuilder<ContextOut, Args, Grant, Output>;

    /** See {@link QueryBuilder.x402}. */
    x402: (config: X402ProcedureConfig) => GuardedQueryBuilder<Context, Args, Grant, Output>;
}

/** {@link GuardedQueryBuilder} for an internal query. */
export interface InternalGuardedQueryBuilder<Context, Args extends ArgsValidator, Grant, Output = undefined> {
    readonly __lunoraProcedure: "query";
    readonly __lunoraVisibility: "internal";

    /** See {@link GuardedQueryBuilder.guard}. */
    guard: <Returned extends GuardResult>(
        check: Guard<InferArgs<Args>, Context, Returned>,
    ) => InternalGuardedQueryBuilder<Context, Args, Grant & GrantOf<Returned>, Output>;
    input: <A extends ArgsValidator>(validators: A) => InternalGuardedQueryBuilder<Context, A & Args, Grant, Output>;

    /** See {@link QueryBuilder.meta}. */
    meta: (value: Record<string, unknown>) => InternalGuardedQueryBuilder<Context, Args, Grant, Output>;
    output: <V extends Validator>(validator: V) => InternalGuardedQueryBuilder<Context, Args, Grant, Infer<V>>;
    query: [Output] extends [undefined]
        ? <R>(
              handler: (options: { args: InferArgs<Args>; ctx: GuardedContext<Context>; grant: Readonly<Grant> }) => Promise<R> | R,
          ) => RegisteredInternalQuery<Args, Awaited<R>>
        : (
              handler: (options: { args: InferArgs<Args>; ctx: GuardedContext<Context>; grant: Readonly<Grant> }) => Output | Promise<Output>,
          ) => RegisteredInternalQuery<Args, Output>;
    use: <ContextOut>(middleware: Middleware<MiddlewareContext<Context, Args>, ContextOut>) => InternalGuardedQueryBuilder<ContextOut, Args, Grant, Output>;
}

/**
 * `Output` carries the type declared by `.output(validator)`. It defaults to
 * the `undefined` sentinel meaning "not declared": in that state the terminal
 * stays generic over the handler's own return type. Once `.output()` sets it to
 * a concrete type, the terminal requires the handler to return that type and
 * the registration is typed to it (the runtime parses the result through the
 * validator). `[Output] extends [undefined]` is wrapped in a tuple so a union
 * `Output` doesn't distribute and so the test is for the exact sentinel.
 */
export interface QueryBuilder<Context, Args extends ArgsValidator, Output = undefined> {
    readonly __lunoraProcedure: "query";

    /**
     * Publish this query on the opt-in public REST surface (plan 167) — the
     * runtime mints `GET /_lunora/rest/<namespace>/<fn>` (and `POST`), dispatching
     * THROUGH the procedure so `ctx.auth` / RLS / validators are enforced, and the
     * generated OpenAPI describes it. Default-closed: omit to keep it RPC-only.
     */
    expose: (config: ExposeConfig) => QueryBuilder<Context, Args, Output>;

    /**
     * Check the caller before the handler runs. The guard throws to refuse, or returns a `grant` for the handler:
     *
     * ```ts
     * const member = async ({ args, ctx }: GuardOptions<{ channelId: string }>) => {
     *     const row = await ctx.db.query("members").withIndex("by_channel_user", (q) => q.eq("channelId", args.channelId).eq("userId", ctx.auth.userId ?? "")).first();
     *
     *     if (!row) throw new LunoraError("FORBIDDEN", "join the channel first");
     *
     *     return { role: row.role };
     * };
     *
     * export const list = query.input({ channelId: v.string() }).guard(member).query(async ({ args, ctx, grant }) => …);
     * ```
     *
     * The handler's `ctx` has no `auth` and no `ip`, because its result is meant for everyone the guard lets through with an
     * equal grant. Put whatever the rows depend on into the grant.
     *
     * It comes before every `.use()` step: those wrap the handler, not the guard, and one in front of the guard is refused.
     */
    guard: <Returned extends GuardResult>(check: Guard<InferArgs<Args>, Context, Returned>) => GuardedQueryBuilder<Context, Args, GrantOf<Returned>, Output>;
    input: <A extends ArgsValidator>(validators: A) => QueryBuilder<Context, A & Args, Output>;

    /**
     * Attach static, per-procedure metadata. Merges across calls and is readable
     * from middleware as `ctx.meta`.
     *
     * The point is policy that is DATA rather than a call: `.meta({ rateLimit:
     * "pins/create" })` lets ONE generic middleware read the policy it is meant
     * to enforce off `ctx.meta`, where the same policy expressed only as
     * `.use(rateLimit("pins/create"))` has to be re-parameterised at every
     * `.use()` site. Mirrors tRPC's `.meta()`. The value is structured-cloned
     * and deep-frozen: the same copy reaches every request, so it must not be
     * mutable, and the object you passed stays yours (unfrozen). It must be
     * structured-cloneable data — a function or class instance is rejected.
     */
    meta: (value: Record<string, unknown>) => QueryBuilder<Context, Args, Output>;
    output: <V extends Validator>(validator: V) => QueryBuilder<Context, Args, Infer<V>>;
    query: [Output] extends [undefined]
        ? <R>(handler: (options: { args: InferArgs<Args>; ctx: Context }) => Promise<R> | R) => RegisteredQuery<Args, Awaited<R>>
        : (handler: (options: { args: InferArgs<Args>; ctx: Context }) => Output | Promise<Output>) => RegisteredQuery<Args, Output>;

    /**
     * Terminal: declare this procedure as a streaming query. The handler is an
     * async generator (or any function returning an `AsyncIterable<R>`) that
     * yields one chunk per server-pushed frame. The third `signal` argument is
     * tripped when the client cancels — break out of the loop or check
     * `signal.aborted` between yields.
     *
     * **Unavailable after `.output()`, deliberately.** Chunks are yielded as-is, with no per-chunk
     * validation, so declaring an output on a stream is a type error. Validate inside the handler, or
     * return the whole payload from `.query()` instead.
     *
     * Pass `{ durable: true }` to make the run outlive the socket that opened
     * it: chunks are persisted as they are produced, so a reload resumes the
     * same run from where it left off instead of dropping the work, and a
     * second client with the same arguments attaches to the same transcript.
     * That is what an LLM response wants; a progress ticker does not need it.
     */
    stream: [Output] extends [undefined]
        ? <R>(
              handler: (options: { args: InferArgs<Args>; ctx: Context; signal: AbortSignal }) => AsyncGenerator<R, void, void> | AsyncIterable<R>,
              options?: StreamOptions,
          ) => RegisteredStream<Args, R>
        : never;
    use: <ContextOut>(middleware: Middleware<MiddlewareContext<Context, Args>, ContextOut>) => QueryBuilder<ContextOut, Args, Output>;

    /**
     * Mark this query as paid. The origin worker answers an unpaid client RPC
     * with HTTP 402, verifies + settles the x402 payment, then dispatches. `price`
     * is USD (a number of dollars or a `"0.01"`/`"$0.01"` string); the network,
     * recipient, and facilitator come from the worker-level x402 charge config.
     */
    x402: (config: X402ProcedureConfig) => QueryBuilder<Context, Args, Output>;
}

export interface MutationBuilder<Context, Args extends ArgsValidator, Output = undefined> {
    readonly __lunoraProcedure: "mutation";

    /**
     * Publish this mutation on the opt-in public REST surface (plan 167) — the
     * runtime mints `POST /_lunora/rest/<namespace>/<fn>`, dispatching THROUGH the
     * procedure so `ctx.auth` / RLS / validators are enforced, and the generated
     * OpenAPI describes it. Default-closed: omit to keep it RPC-only.
     */
    expose: (config: ExposeConfig) => MutationBuilder<Context, Args, Output>;
    input: <A extends ArgsValidator>(validators: A) => MutationBuilder<Context, A & Args, Output>;

    /** See {@link QueryBuilder.meta}. */
    meta: (value: Record<string, unknown>) => MutationBuilder<Context, Args, Output>;
    mutation: [Output] extends [undefined]
        ? <R>(handler: (options: { args: InferArgs<Args>; ctx: Context }) => Promise<R> | R) => RegisteredMutation<Args, Awaited<R>>
        : (handler: (options: { args: InferArgs<Args>; ctx: Context }) => Output | Promise<Output>) => RegisteredMutation<Args, Output>;
    output: <V extends Validator>(validator: V) => MutationBuilder<Context, Args, Infer<V>>;
    use: <ContextOut>(middleware: Middleware<MiddlewareContext<Context, Args>, ContextOut>) => MutationBuilder<ContextOut, Args, Output>;

    /**
     * Mark this mutation as paid. The origin worker answers an unpaid client RPC
     * with HTTP 402, verifies + settles the x402 payment, then dispatches. `price`
     * is USD (a number of dollars or a `"0.01"`/`"$0.01"` string); the network,
     * recipient, and facilitator come from the worker-level x402 charge config.
     */
    x402: (config: X402ProcedureConfig) => MutationBuilder<Context, Args, Output>;
}

export interface ActionBuilder<Context, Args extends ArgsValidator, Output = undefined> {
    readonly __lunoraProcedure: "action";
    action: [Output] extends [undefined]
        ? <R>(handler: (options: { args: InferArgs<Args>; ctx: Context }) => Promise<R> | R) => RegisteredAction<Args, Awaited<R>>
        : (handler: (options: { args: InferArgs<Args>; ctx: Context }) => Output | Promise<Output>) => RegisteredAction<Args, Output>;

    /**
     * Publish this action on the opt-in public REST surface (plan 167) — the
     * runtime mints `POST /_lunora/rest/<namespace>/<fn>`, dispatching THROUGH the
     * procedure so `ctx.auth` / RLS / validators are enforced, and the generated
     * OpenAPI describes it. Default-closed: omit to keep it RPC-only.
     */
    expose: (config: ExposeConfig) => ActionBuilder<Context, Args, Output>;
    input: <A extends ArgsValidator>(validators: A) => ActionBuilder<Context, A & Args, Output>;

    /** See {@link QueryBuilder.meta}. */
    meta: (value: Record<string, unknown>) => ActionBuilder<Context, Args, Output>;
    output: <V extends Validator>(validator: V) => ActionBuilder<Context, Args, Infer<V>>;
    use: <ContextOut>(middleware: Middleware<MiddlewareContext<Context, Args>, ContextOut>) => ActionBuilder<ContextOut, Args, Output>;

    /**
     * Mark this action as paid. The origin worker answers an unpaid client RPC
     * with HTTP 402, verifies + settles the x402 payment, then dispatches. `price`
     * is USD (a number of dollars or a `"0.01"`/`"$0.01"` string); the network,
     * recipient, and facilitator come from the worker-level x402 charge config.
     */
    x402: (config: X402ProcedureConfig) => ActionBuilder<Context, Args, Output>;
}

/**
 * Internal builder variants. Identical to their public counterparts but carry
 * the `__lunoraVisibility: "internal"` brand codegen keys off to route the
 * registration into the `internal` object (and keep it off `api`). `input`/`use`
 * return the internal builder type so the brand survives the whole chain.
 */
export interface InternalQueryBuilder<Context, Args extends ArgsValidator, Output = undefined> {
    readonly __lunoraProcedure: "query";
    readonly __lunoraVisibility: "internal";

    /** See {@link QueryBuilder.guard}. */
    guard: <Returned extends GuardResult>(
        check: Guard<InferArgs<Args>, Context, Returned>,
    ) => InternalGuardedQueryBuilder<Context, Args, GrantOf<Returned>, Output>;
    input: <A extends ArgsValidator>(validators: A) => InternalQueryBuilder<Context, A & Args, Output>;

    /** See {@link QueryBuilder.meta}. */
    meta: (value: Record<string, unknown>) => InternalQueryBuilder<Context, Args, Output>;
    output: <V extends Validator>(validator: V) => InternalQueryBuilder<Context, Args, Infer<V>>;
    query: [Output] extends [undefined]
        ? <R>(handler: (options: { args: InferArgs<Args>; ctx: Context }) => Promise<R> | R) => RegisteredInternalQuery<Args, Awaited<R>>
        : (handler: (options: { args: InferArgs<Args>; ctx: Context }) => Output | Promise<Output>) => RegisteredInternalQuery<Args, Output>;
    /** See {@link QueryBuilder.stream}; the internal variant routes the registration into `internal` instead of `api`. */
    stream: <R>(
        handler: (options: { args: InferArgs<Args>; ctx: Context; signal: AbortSignal }) => AsyncGenerator<R, void, void> | AsyncIterable<R>,
        options?: StreamOptions,
    ) => RegisteredInternalStream<Args, R>;
    use: <ContextOut>(middleware: Middleware<MiddlewareContext<Context, Args>, ContextOut>) => InternalQueryBuilder<ContextOut, Args, Output>;
}

export interface InternalMutationBuilder<Context, Args extends ArgsValidator, Output = undefined> {
    readonly __lunoraProcedure: "mutation";
    readonly __lunoraVisibility: "internal";
    input: <A extends ArgsValidator>(validators: A) => InternalMutationBuilder<Context, A & Args, Output>;

    /** See {@link QueryBuilder.meta}. */
    meta: (value: Record<string, unknown>) => InternalMutationBuilder<Context, Args, Output>;
    mutation: [Output] extends [undefined]
        ? <R>(handler: (options: { args: InferArgs<Args>; ctx: Context }) => Promise<R> | R) => RegisteredInternalMutation<Args, Awaited<R>>
        : (handler: (options: { args: InferArgs<Args>; ctx: Context }) => Output | Promise<Output>) => RegisteredInternalMutation<Args, Output>;
    output: <V extends Validator>(validator: V) => InternalMutationBuilder<Context, Args, Infer<V>>;
    use: <ContextOut>(middleware: Middleware<MiddlewareContext<Context, Args>, ContextOut>) => InternalMutationBuilder<ContextOut, Args, Output>;
}

export interface InternalActionBuilder<Context, Args extends ArgsValidator, Output = undefined> {
    readonly __lunoraProcedure: "action";
    readonly __lunoraVisibility: "internal";
    action: [Output] extends [undefined]
        ? <R>(handler: (options: { args: InferArgs<Args>; ctx: Context }) => Promise<R> | R) => RegisteredInternalAction<Args, Awaited<R>>
        : (handler: (options: { args: InferArgs<Args>; ctx: Context }) => Output | Promise<Output>) => RegisteredInternalAction<Args, Output>;
    input: <A extends ArgsValidator>(validators: A) => InternalActionBuilder<Context, A & Args, Output>;

    /** See {@link QueryBuilder.meta}. */
    meta: (value: Record<string, unknown>) => InternalActionBuilder<Context, Args, Output>;
    output: <V extends Validator>(validator: V) => InternalActionBuilder<Context, Args, Infer<V>>;
    use: <ContextOut>(middleware: Middleware<MiddlewareContext<Context, Args>, ContextOut>) => InternalActionBuilder<ContextOut, Args, Output>;
}

/** The public root builders plus their `internal*` counterparts, returned by `.create()`. */
export interface LunoraBuilders {
    action: ActionBuilder<ActionContext, EmptyArgs>;
    internalAction: InternalActionBuilder<ActionContext, EmptyArgs>;
    internalMutation: InternalMutationBuilder<MutationContext, EmptyArgs>;
    internalQuery: InternalQueryBuilder<QueryContext, EmptyArgs>;
    mutation: MutationBuilder<MutationContext, EmptyArgs>;
    query: QueryBuilder<QueryContext, EmptyArgs>;
}

export interface DataModelInit<DataModel> {
    /** Phantom carrier for the generated `DataModel`; reserved for typed `ctx.db` (Plan2 1.2.7). */
    readonly __dataModel?: DataModel;
    create: () => LunoraBuilders;
}
