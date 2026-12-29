import { isLunoraError, LunoraError, resolveDocumentationUrl, toErrorBody } from "@lunora/errors";
import type { Infer, Validator, ValidatorKind } from "@lunora/values";
import { parseValidatorMap, ValidationError } from "@lunora/values";
import { encodeWire } from "@lunora/wire";
import type { Context, Handler, Next } from "hono";
import { Hono } from "hono";
import { MESSAGE_MATCHER_IS_ALREADY_BUILT } from "hono/router";

import type { LiveTopicRef } from "../../../shared/live-stream";
import { isHeaderName } from "../../../shared/rest-surface";
import type { ServiceCaller } from "../../../shared/service-call-token";
import { isSafeHeaderValue, SSE_HEADERS, SSE_KEEPALIVE_FRAME, SSE_KEEPALIVE_MS, sseFrame } from "../../../shared/sse";
import applyOutput from "./apply-output";
import type { EmptyArgs } from "./builder/index";
import routeCacheControl from "./cache-control";
import { checkedMaxBytes, readRouteBody } from "./route-body";
import type { ActionCtx as ActionContext, ArgsValidator, InferArgs } from "./types";

/** HTTP verbs the typed {@link httpRoute} builder can bind to. */
type HttpMethod = "DELETE" | "GET" | "HEAD" | "OPTIONS" | "PATCH" | "POST" | "PUT" | "QUERY";

/** The `run*` trio, shared between {@link HttpActionCtx} itself and its `forShard(key)` view. */
type HttpRunners = Pick<ActionContext, "runAction" | "runMutation" | "runQuery">;

/**
 * Context handed to an HTTP action handler. A narrower view of {@link ActionContext}:
 * HTTP actions run in the worker (the "action runtime"), separate from the
 * transactional store, so there is no direct `db` / `vectors` surface — reach the
 * data layer through `runQuery` / `runMutation` / `runAction`, which forward an
 * RPC to a shard. `db`'s absence is principled: an HTTP handler is not
 * transactional.
 *
 * WHICH shard is the handler's to choose. A query/mutation ctx is already inside
 * the owning DO, so its `ctx.run*` has nowhere else to go; an HTTP action runs in
 * the worker, one hop away from every shard, so the bare `ctx.run*` targets the
 * DEFAULT shard and {@link HttpActionCtx.forShard} names any other. On a
 * `.shardBy(...)` app that distinction is the whole ballgame — the default shard
 * is the root DO, which holds none of a sharded table's rows.
 *
 * `scheduler` and `storage` ARE present, because neither needs the shard — the
 * scheduler talks to the scheduler DO, and R2 is a worker binding an HTTP
 * handler can reach where an action does. Both are optional: each exists only
 * when the app declared the matching capability (`.scheduler(...)` /
 * `.storage(...)`) on the generated app builder.
 *
 * Omitting them was costly out of proportion to the gap. Without `scheduler`,
 * "receive webhook → enqueue the real work → return 200" — the shape HTTP
 * actions exist for — forced a hop through a mutation plus a closed allow-list
 * of target strings, because a function reference cannot cross the RPC boundary
 * and a free-form target on an unauthenticated endpoint is a "call any internal
 * function" primitive. Without `storage`, any helper the ctx was threaded into
 * had to be typed for its storage-touching branch, so a handler was barred from
 * the helper even on the branches that never went near storage.
 */
// eslint-disable-next-line unicorn/prevent-abbreviations -- public API name re-exported by src/index.ts; renaming would break consumers
type HttpActionCtx = {
    /**
     * Which app called, when this request arrived over a service binding with a valid call token and
     * the app declares `incomingCalls`; `null` on every other request. Read it to decide whether to
     * serve a route: it is the token's verified issuer, never a header the caller chose.
     */
    readonly caller: ServiceCaller | null;

    /**
     * Forward a server-to-server request to a shard Durable Object carrying the
     * caller's resolved identity headers — the seam the live-stream primitive
     * (`defineLiveStream`) uses to reach the shard's subscriber registry. See
     * {@link ShardFetch}.
     */
    readonly fetchShard: ShardFetch;

    /**
     * The same `run*` trio bound to `shardKey`, mirroring
     * `createShardClient(...).forShard(key)`:
     *
     * ```ts
     * const rows = await ctx.forShard(channelId).runQuery(api.messages.list, { channelId });
     * ```
     *
     * Without it a webhook / REST route on a `.shardBy(...)` app could only reach
     * the default (root) shard, so it read an empty table and wrote to the wrong
     * DO — silently, with no way to say otherwise.
     */
    readonly forShard: (shardKey: string) => HttpRunners;

    /** Publish an arbitrary event to a live topic. See {@link LivePublisher}. */
    readonly live: LivePublisher;

    readonly scheduler?: ActionContext["scheduler"];
    readonly storage?: ActionContext["storage"];

    /**
     * The request's `ExecutionContext.waitUntil` — keep a promise alive past the
     * returned `Response`. Present whenever the host supplied one (a real
     * Cloudflare `ExecutionContext` always does; a partial context from a
     * framework mount seam or a unit test may not), hence optional.
     *
     * An HTTP action is the one ctx that routinely returns before its work is
     * done — "acknowledge the webhook in 200ms, then do the real thing" — and
     * without this a handler had no way to defer anything: work started and not
     * awaited is cancelled when the response resolves. Wrappers that need it
     * (`@lunora/x402`'s `withX402`, whose receipt sink must outlive the
     * response) read it structurally off whatever context they are handed, so
     * its absence made them silently no-op rather than fail.
     */
    readonly waitUntil?: (promise: Promise<unknown>) => void;
} & HttpRunners &
    Pick<ActionContext, "auth" | "cache" | "fetch">;

/** A raw handler wrapped by {@link httpAction}. Receives the raw request, returns the raw response. */
type HttpActionHandler = (context: HttpActionCtx, request: Request) => Promise<Response> | Response;

/** Init for {@link ShardFetch} — the fields the live-stream primitive needs. */
interface ShardFetchInit {
    /** Request body (already serialized). */
    body?: string;
    /** Extra headers merged over the forwarded identity headers. */
    headers?: Record<string, string>;
    /** HTTP method; defaults to `GET`. */
    method?: string;
}

/**
 * Forward a server-to-server request to a shard Durable Object, carrying the
 * caller's resolved identity headers. This is the seam the live-stream
 * primitive uses to reach the shard's subscriber registry: a worker-side
 * `.stream()` handler cannot itself hold a connection-scoped subscription (the
 * registry must be the single-actor DO), so the SSE stream is served by the DO
 * and this is how the route reaches it.
 *
 * Not a general-purpose escape hatch: like `ctx.run*` it dispatches as trusted
 * worker code, so a handler must have already run whatever authorization it
 * requires before forwarding. An internal call has no client-reachable path of
 * its own — the DO is never directly addressable.
 *
 * `shardKey === undefined` targets the app's default shard.
 */
type ShardFetch = (shardKey: string | undefined, path: string, init?: ShardFetchInit) => Promise<Response>;

/** Where a {@link LivePublisher.publish} goes. */
interface LivePublishOptions {
    /** The shard to publish on. Defaults to the ctx's default shard. */
    shardKey?: string;
}

/**
 * `ctx.live` — publish an event to a declared live topic. The event reaches the
 * SSE subscribers of the stream that declares the topic and followed it, and the
 * WebSocket whisper members that hold a live grant for that stream and topic
 * (see the live-stream docblock).
 *
 * Reachable from an HTTP-action ctx; an action (a scheduled job) publishes
 * through the same surface in-process (see the live-stream docblock).
 */
interface LivePublisher {
    /**
     * Publish `payload` to the topic `ref` names, from `_generated/live.ts`
     * (`live.posts.post({ postId })`). The stream comes from the ref, and the payload
     * is checked against the validator the topic declares. Best-effort — a topic with
     * no subscribers is a no-op. Rejects when the shard refuses the publish: a payload
     * its validator rejects or an undeclared topic (400), a `room:` topic (403), or a
     * payload over the publish cap (413), so a refused publish is not silently
     * dropped. On a target that does not serve live streams it rejects with
     * `LIVE_STREAMS_UNSUPPORTED`.
     */
    publish: <Payload>(topic: LiveTopicRef<Payload>, payload: NoInfer<Payload>, options?: LivePublishOptions) => Promise<void>;

    /**
     * End `options.userId`'s open subscriptions to the topic `ref` names, on every transport (SSE,
     * WebSocket, and a WebSocket held by a relay). The subscriber hears a `REVOKED` error on its
     * `onError` and is not resubscribed; the connection stays open for its other topics.
     * `onSubscribe` runs only at subscribe, so call this once the change that removes the user's
     * access has committed (from an action or an HTTP route: `ctx.live` is absent for a mutation).
     *
     * A subscribe racing the revoke can land after it. Its next reconnect asks `onSubscribe` again,
     * which must deny: revoke ends the subscriptions open now, it does not block new ones.
     *
     * Per shard: the call ends the subscriptions held on the shard `options.shardKey` names (the
     * default shard when omitted), so a topic followed on several shards needs one call per shard.
     * Idempotent. Rejects when the shard refuses (400 for a missing user or an over-long topic or
     * reason) or when a relay holding one of the user's sockets did not confirm (502
     * `LIVE_REVOKE_INCOMPLETE`: run it again), and with `LIVE_STREAMS_UNSUPPORTED` on a target that
     * does not serve live streams.
     * @returns the number of subscriptions ended; `0` when the user had none
     */
    revoke: (topic: LiveTopicRef, options: LiveRevokeOptions) => Promise<number>;
}

/** Whose subscriptions a {@link LivePublisher.revoke} ends, and where. */
interface LiveRevokeOptions {
    /** Why the access ended; the subscriber's `onError` receives it as `message`. At most 256 characters. */
    reason?: string;
    /** The shard to revoke on. Defaults to the ctx's default shard. */
    shardKey?: string;
    /** The user whose subscriptions end: the id `onSubscribe` saw as `ctx.auth.userId`. Must not be empty. */
    userId: string;
}

/**
 * The hono {@link https://hono.dev | Hono} environment used by {@link httpRouter}.
 * The runtime injects the per-request {@link HttpActionCtx} on the private
 * `__lunoraCtx` binding; the router promotes it to `c.var.lunora` so handlers can
 * read it as a typed variable.
 */
interface LunoraHttpEnv {
    /**
     * `__lunoraUnrouted` is how the runtime learns that no route matched (rather than a handler answering 404 on
     * purpose): only the router's own not-found handler calls it. `__lunoraShellFirst` marks a page navigation the
     * single-page app's assets binding answers with its shell (never a real file): when no route matches it, the
     * router says so before any app middleware runs, so a blanket auth gate cannot turn a deep link into its 401.
     */
    Bindings: Record<string, unknown> & { __lunoraCtx?: HttpActionCtx; __lunoraShellFirst?: boolean; __lunoraUnrouted?: () => void };
    Variables: { lunora: HttpActionCtx };
}

/** The hono app type {@link httpRouter} returns. */
type LunoraHttpApp = Hono<LunoraHttpEnv>;

/** A compiled route handler: a hono handler that resolves to a raw {@link Response}. */
type LunoraRouteHandler = (c: Context<LunoraHttpEnv>) => Promise<Response>;

/** A catalog-coded refusal with the code's documentation link, as {@link errorResponse} answers. */
const refusal = (code: string, error: string, init: ResponseInit): Response => {
    const documentationUrl = resolveDocumentationUrl({ code });

    return Response.json({ code, ...(documentationUrl === undefined ? {} : { docsUrl: documentationUrl }), error }, init);
};

/**
 * An error's `data` as the wire codec carries it, as an RPC error's does: it is how a 429 tells the caller how long to wait.
 * Data the codec refuses (a cycle, a class instance) is left out rather than losing the code and status.
 */
const encodeErrorData = (data: unknown): unknown => {
    try {
        return encodeWire(data);
    } catch {
        return undefined;
    }
};

/** Map a thrown error to its HTTP response, re-throwing anything unrecognised. */
const errorResponse = (error: unknown): Response => {
    if (error instanceof ValidationError) {
        return refusal("BAD_REQUEST", error.message, { status: 400 });
    }

    // Structural, NOT `instanceof`: the errors that actually reach a route
    // handler are minted by several classes (the facade's `@lunora/errors`
    // `LunoraError`, the runtime's own subclass, a twin rebuilt from a shard-RPC
    // error payload) and by other bundled copies of this package. An
    // `instanceof` test against any single class misses all of those and falls
    // through to the rethrow below, which escapes hono as a bare
    // `500 text/plain` — losing the code, status, hint and `data`.
    if (isLunoraError(error)) {
        const { body, redacted, status } = toErrorBody(error, {
            encodeData: encodeErrorData,
            fallbackCode: "INTERNAL_SERVER_ERROR",
            redactedMessage: "Internal error",
        });

        if (redacted) {
            // eslint-disable-next-line no-console -- log internal errors server-side; never echo raw details to the client
            console.error("[lunora] http action error (redacted on the wire):", error);
        }

        return Response.json(
            {
                code: body.code,
                ...(body.committed === undefined ? {} : { committed: body.committed }),
                ...(body.data === undefined ? {} : { data: body.data }),
                ...(body.docsUrl === undefined ? {} : { docsUrl: body.docsUrl }),
                error: body.message,
                ...(body.hint === undefined ? {} : { hint: body.hint }),
                ...(body.why === undefined ? {} : { why: body.why }),
            },
            { status },
        );
    }

    throw error;
};

/**
 * Wrap a `(ctx, request) => Response` handler as a hono handler. The raw escape
 * hatch — mount it with `app.all(path, httpAction(fn))`. `ctx` is the
 * runtime-injected {@link HttpActionCtx} lifted into `c.var.lunora` by
 * {@link httpRouter}; `request` is the underlying `c.req.raw`.
 *
 * A thrown `LunoraError` answers with its own status and code, as it does from
 * an {@link httpRoute}; anything else still escapes to the host's 500.
 *
 * The handler reads the request body itself, so no size limit applies to it: a
 * route that accepts a body from an untrusted caller has to bound that read.
 */
const httpAction =
    (handler: HttpActionHandler): LunoraRouteHandler =>
    async (c) => {
        try {
            return await handler(c.get("lunora"), c.req.raw);
        } catch (error) {
            return errorResponse(error);
        }
    };

/** Requests whose handler or middleware called `c.notFound()` itself, which is never "no route matched". */
const deliberateNotFound = new WeakSet<object>();

/** Apps built by {@link httpRouter}: the only Hono apps known to lift `__lunoraCtx` into `c.var.lunora`. */
const httpRouters = new WeakSet<object>();

const isHttpRouter = (app: object): boolean => httpRouters.has(app);

/**
 * Handlers registered through an {@link httpRouter}'s blanket `use` (`"*"`, `"/*"` or no path), which run around
 * every route. A `use` on a narrower path may own that path (a legacy handler that never calls `next()`), so it
 * counts as a route.
 */
const middlewareHandlers = new WeakSet<object>();

const BLANKET_PATHS: ReadonlySet<string> = new Set(["*", "/*"]);

/** Where Hono keeps the handler it wrapped when `.route()` mounts an app with its own error handler. */
const COMPOSED_HANDLER = "__COMPOSED_HANDLER";

const unwrapHandler = (handler: object): object => (handler as Record<string, object | undefined>)[COMPOSED_HANDLER] ?? handler;

/**
 * Whether some route of `app` (middleware left out) matches `request`'s method and path, by replaying the routes
 * into a router that answers `204` for each. Rebuilt when routes are added. A handler that is not known to be
 * middleware (a `use` on a `basePath()` view, or on a plain Hono app mounted with `.route()`) counts as a route, so
 * an unknown case keeps today's answer rather than serving the shell over it.
 */
const routeMatcher = (app: LunoraHttpApp): ((request: Request) => Promise<boolean>) => {
    let probe: Hono | undefined;
    let built = -1;

    return async (request) => {
        if (probe === undefined || built !== app.routes.length) {
            const next = new Hono();

            for (const route of app.routes) {
                if (!middlewareHandlers.has(unwrapHandler(route.handler))) {
                    // eslint-disable-next-line unicorn/no-null -- the Fetch API requires `null` (not `undefined`) for an empty 204 body
                    next.on(route.method, route.path, () => new Response(null, { status: 204 }));
                }
            }

            probe = next;
            built = app.routes.length;
        }

        const response = await probe.fetch(new Request(request.url, { method: request.method }));

        return response.status === 204;
    };
};

/**
 * Give `c` what a handler finds on it: `c.var.lunora`, and a `c.notFound()` that is told from "no route matched".
 * @throws LunoraError `INTERNAL_SERVER_ERROR` when the runtime injected no context.
 */
const liftContext = (c: Context<LunoraHttpEnv>): void => {
    const injected = c.env.__lunoraCtx;

    if (!injected) {
        throw new LunoraError("INTERNAL_SERVER_ERROR", "HttpActionCtx was not injected — mount httpRouter() on createWorker(), which supplies it per request.");
    }

    c.set("lunora", injected);

    // A handler or middleware that calls `c.notFound()` answers 404 on purpose (a denial, a hidden record). Hono
    // reaches the app's not-found handler through this member only from such a call; when no route matched it
    // calls the handler directly, so wrapping the member tells the two apart. It is a getter on `Context`'s
    // prototype, so only an own property on this request's context can shadow it.
    const deliberate = c.notFound;

    Object.defineProperty(c, "notFound", {
        value: () => {
            deliberateNotFound.add(c);

            return deliberate();
        },
    });
};

const isLifted = (c: Context<LunoraHttpEnv>): boolean => (c.get("lunora") as HttpActionCtx | undefined) !== undefined;

/** No route matched: tell the runtime, which may serve a single-page app's shell in place of this answer. */
const unrouted = (c: Context<LunoraHttpEnv>): Response => {
    const { __lunoraUnrouted: markUnrouted } = c.env;

    markUnrouted?.();

    return c.text("404 Not Found", 404);
};

/**
 * `handler` for a request whose context may not be lifted yet: the first handler or middleware to run does it. Not a
 * middleware of its own, since Hono calls a route with none around it directly, at a fraction of the cost.
 */
const lifting =
    (handler: Handler<LunoraHttpEnv>, hasRoute: (request: Request) => Promise<boolean>): Handler<LunoraHttpEnv> =>
    (c: Context<LunoraHttpEnv>, next: Next) => {
        if (isLifted(c)) {
            return handler(c, next) as unknown;
        }

        liftContext(c);

        const { __lunoraShellFirst: shellFirst } = c.env;

        // A page navigation no route matches gets the app shell from the runtime, whatever the app's middleware would
        // have answered: a blanket auth gate's 401 must not stand in for the shell of a client-side route.
        return shellFirst === true
            ? hasRoute(c.req.raw).then((routed) => (routed ? (handler(c, next) as unknown) : unrouted(c)))
            : (handler(c, next) as unknown);
    };

/**
 * Create the hono app for HTTP actions. Lifts the runtime-injected
 * `c.env.__lunoraCtx` into `c.var.lunora`, so both {@link httpAction} and the
 * typed {@link httpRoute} builder can read the action context. The full hono surface is available — plugins, path params, `.route`:
 *
 * ```ts
 * const app = httpRouter();
 * app.use("*", cors());
 * app.post("/webhook", httpAction(onWebhook));
 * app.get("/users/:id", getUser);
 * export default createWorker({ httpRouter: app, ... });
 * ```
 *
 * A request no route matched answers Hono's plain 404 and tells the runtime, which
 * may serve a single-page app's shell for it (`spaAssets` in `@lunora/runtime`).
 * That holds for a not-found handler the app sets with `app.notFound(…)` too. A
 * `c.notFound()` a handler or middleware returns stays a real 404.
 *
 * A request throws if the context is absent. `createWorker` injects it on
 * every request the router sees, so this only trips when the app is run
 * outside the runtime — a misconfiguration we surface loudly rather than let
 * `c.var.lunora` be silently `undefined` despite its non-optional type.
 */
const httpRouter = (): LunoraHttpApp => {
    const app = new Hono<LunoraHttpEnv>();
    const hasRoute = routeMatcher(app);
    const use = app.use.bind(app);
    const add = app.router.add.bind(app.router);

    // Every route method lands here. Hono's own refusal names neither the router nor the fix, and under `vite dev` it
    // surfaces as a 500 on every request: a hot update re-runs the module that adds the route, while the module that
    // built this router stays cached with a matcher it already compiled.
    app.router.add = (method, path, [handler, route]) => {
        const lifted = lifting(handler as Handler<LunoraHttpEnv>, hasRoute);

        if (middlewareHandlers.has(unwrapHandler(handler))) {
            middlewareHandlers.add(lifted);
        }

        // On the route itself too, which is what `.route()` copies into the app this one is mounted on. Hono adds this
        // very object to `app.routes` next, so it is changed rather than copied.
        Object.assign(route, { handler: lifted });

        try {
            add(method, path, [lifted, route]);
        } catch (error) {
            if (error instanceof Error && error.message === MESSAGE_MATCHER_IS_ALREADY_BUILT) {
                throw new LunoraError(
                    "INTERNAL_SERVER_ERROR",
                    `httpRouter(): cannot add ${method} ${path} after the router has served a request. Add every route before the first request; a module that adds routes to a router another module built must build its own instead (e.g. export a function that returns a fresh httpRouter()), or a dev-server hot update will hit this until restart. See https://lunora.sh/docs/concepts/http-endpoints#adding-routes-to-a-router-another-module-owns`,
                    { cause: error },
                );
            }

            throw error;
        }
    };

    httpRouters.add(app);

    // Hono assigns `use` per instance; recording what it registers is how a route is told from middleware.
    app.use = ((...arguments_: Parameters<typeof use>) => {
        const [path] = arguments_;

        if (typeof path !== "string" || BLANKET_PATHS.has(path)) {
            for (const handler of arguments_) {
                if (typeof handler === "function") {
                    middlewareHandlers.add(handler);
                }
            }
        }

        return use(...arguments_);
    }) as typeof app.use;

    // Every not-found handler, Hono's default or one the app sets later, also signals that no route matched. The
    // runtime serves a single-page app's shell only on that signal, never on a status: a 404 a handler returns,
    // `c.notFound()` included, stays a 404, and a custom handler still answers every miss that is not a page load.
    const setNotFound = app.notFound;

    app.notFound = (handler) =>
        setNotFound((c) => {
            const { __lunoraShellFirst: shellFirst, __lunoraUnrouted: markUnrouted } = c.env;

            // Nothing matched, so no handler has lifted the context.
            if (!isLifted(c)) {
                liftContext(c);

                if (shellFirst === true) {
                    return unrouted(c);
                }
            }

            if (!deliberateNotFound.has(c)) {
                markUnrouted?.();
            }

            return handler(c);
        });

    app.notFound((c) => c.text("404 Not Found", 404));

    return app;
};

/** The `{ ctx, searchParams, body, params }` a typed route handler receives. */
interface HttpRouteHandlerOptions<SearchParams extends ArgsValidator, Body extends ArgsValidator, Params extends ArgsValidator> {
    body: InferArgs<Body>;
    ctx: HttpActionCtx;
    params: InferArgs<Params>;
    searchParams: InferArgs<SearchParams>;
}

/**
 * The `{ ctx, searchParams, params, request, signal }` a streaming HTTP
 * handler receives. There is no parsed `body` — streams are typically GET, and
 * the raw `request` is exposed if a handler needs to read the body itself.
 * `signal` is tripped when the client disconnects.
 */
interface HttpStreamHandlerOptions<SearchParams extends ArgsValidator, Params extends ArgsValidator> {
    ctx: HttpActionCtx;
    params: InferArgs<Params>;
    request: Request;
    searchParams: InferArgs<SearchParams>;
    signal: AbortSignal;
}

/**
 * A typed REST route under construction. `.searchParams()` / `.body()` /
 * `.params()` accumulate validator maps (later calls merge, a colliding key
 * wins) that decode the URL query, JSON body, and hono path params into the
 * handler's typed `searchParams` / `body` / `params`. Like the procedure
 * builder, `.output(validator)` defaults to the `undefined` sentinel — while
 * unset the handler is generic over its own return; once set the handler must
 * return that type and the result is parsed through the validator before
 * serialization. It binds `.stream()` the same way, per yielded chunk.
 * `[Output] extends [undefined]` is tuple-wrapped so a union
 * `Output` doesn't distribute and the test is for the exact sentinel.
 *
 * The terminal `.handler()` yields a {@link LunoraRouteHandler} — mount it
 * directly with `app.get(path, route)`.
 */
interface HttpRouteBuilder<SearchParams extends ArgsValidator, Body extends ArgsValidator, Params extends ArgsValidator, Output = undefined> {
    /**
     * Declare the JSON body. A `.handler()` route reads at most 1 MiB of it,
     * counted as the bytes arrive, and answers 413 `PAYLOAD_TOO_LARGE` past that.
     * `options.maxBytes` raises or lowers the limit for this route. A `.stream()`
     * route does not read the body, so neither applies to it: a handler that reads
     * `request` bounds that read itself.
     * @throws LunoraError `INTERNAL` when `options.maxBytes` is not a positive integer.
     */
    body: <B extends ArgsValidator>(validators: B, options?: HttpRouteBodyOptions) => HttpRouteBuilder<SearchParams, B & Body, Params, Output>;

    /**
     * Attach a `Cache-Control` header to the response. Only meaningful when
     * Workers Cache is enabled in `wrangler.jsonc` (`"cache": { "enabled": true }`).
     *
     * Sent as written to an anonymous caller. When the request carries a
     * credential (`Authorization`, `Cookie`, `Cf-Access-Jwt-Assertion`, an x402
     * payment header, a Cloudflare Access identity, or one of
     * `options.credentialHeaders`), a value without a bare `private` or
     * `no-store` is sent as `private`, with `public`, `s-maxage`,
     * `proxy-revalidate` and a field-qualified `private="…"` removed.
     *
     * Only those credentials are recognised. An app that authenticates on
     * another header (`x-api-key`, a tenant header) must list it in
     * `options.credentialHeaders`, or its callers read as anonymous and get the
     * declared value, `public` included.
     */
    cacheControl: (value: string, options?: HttpRouteCacheOptions) => HttpRouteBuilder<SearchParams, Body, Params, Output>;

    /**
     * Attach a `Cache-Tag` header to the response for tag-based purging via
     * `ctx.cache.purge({ tags: [...] })`.
     */
    cacheTag: (value: string) => HttpRouteBuilder<SearchParams, Body, Params, Output>;
    handler: [Output] extends [undefined]
        ? <R>(handler: (options: HttpRouteHandlerOptions<SearchParams, Body, Params>) => Promise<R> | R) => LunoraRouteHandler
        : (handler: (options: HttpRouteHandlerOptions<SearchParams, Body, Params>) => Output | Promise<Output>) => LunoraRouteHandler;
    output: <V extends Validator>(validator: V) => HttpRouteBuilder<SearchParams, Body, Params, Infer<V>>;
    params: <P extends ArgsValidator>(validators: P) => HttpRouteBuilder<SearchParams, Body, P & Params, Output>;
    searchParams: <S extends ArgsValidator>(validators: S) => HttpRouteBuilder<S & SearchParams, Body, Params, Output>;

    /**
     * Terminal: declare this route as a streaming Server-Sent Events endpoint.
     * The handler is an async generator (or any function returning an
     * `AsyncIterable<R>`) that yields one chunk per SSE `data:` frame; on
     * iterator completion the route writes a final `event: complete` frame; on
     * throw, an `event: error` frame is written with `{code, message}` before
     * the stream closes. The chunks are JSON-encoded; `R` is inferred from the
     * handler's yielded type — unless `.output()` was declared, in which case each
     * chunk must be that type and is parsed through the validator before the frame
     * is written (a violation ends the stream with an `event: error` frame).
     *
     * A handler may yield a plain `R` (unchanged) or {@link sseEvent}, which
     * wraps one chunk so the pump emits an `id:` line ahead of its `data:`.
     */
    stream: [Output] extends [undefined]
        ? <R>(
              handler: (
                  options: HttpStreamHandlerOptions<SearchParams, Params>,
              ) => AsyncGenerator<R | SseEvent<R>, void, void> | AsyncIterable<R | SseEvent<R>>,
          ) => LunoraRouteHandler
        : (
              handler: (
                  options: HttpStreamHandlerOptions<SearchParams, Params>,
              ) => AsyncGenerator<Output | SseEvent<Output>, void, void> | AsyncIterable<Output | SseEvent<Output>>,
          ) => LunoraRouteHandler;

    /**
     * Attach a `Vary` header to the response so Cloudflare stores separate
     * cached variants per distinct value of the listed request headers.
     */
    vary: (value: string) => HttpRouteBuilder<SearchParams, Body, Params, Output>;
}

/** Options for {@link HttpRouteBuilder.body}. */
interface HttpRouteBodyOptions {
    /** The largest request body the route reads, in bytes. Defaults to 1 MiB. */
    readonly maxBytes?: number;
}

/** Options for {@link HttpRouteBuilder.cacheControl}. */
interface HttpRouteCacheOptions {
    /**
     * Request headers this app authenticates on beyond the built-in ones, as
     * `RestCachePolicy.credentialHeaders` declares them for a REST endpoint. A
     * request carrying one gets the `private` narrowing.
     */
    readonly credentialHeaders?: ReadonlyArray<string>;
}

/** Opens a fresh {@link HttpRouteBuilder}. The `path` documents intent; hono owns the actual routing at mount. */
type HttpRouteFactory = (path: string) => HttpRouteBuilder<EmptyArgs, EmptyArgs, EmptyArgs>;

/** The verb-keyed entry point: `httpRoute.get("/api/todos")…`. */
interface HttpRoute {
    delete: HttpRouteFactory;
    get: HttpRouteFactory;
    head: HttpRouteFactory;
    options: HttpRouteFactory;
    patch: HttpRouteFactory;
    post: HttpRouteFactory;
    put: HttpRouteFactory;
    query: HttpRouteFactory;
}

/** Accumulated route state threaded through the chain. */
interface RouteState {
    body: ArgsValidator;
    cacheControl?: string;
    cacheTag?: string;
    credentialHeaders?: ReadonlyArray<string>;
    maxBodyBytes?: number;
    method: HttpMethod;
    output?: Validator;
    params: ArgsValidator;
    path: string;
    searchParams: ArgsValidator;
    vary?: string;
}

/** Internal view exposing `_meta.inner` so search-param coercion can read the wrapped validator. */
interface ValidatorWithMeta extends Validator {
    readonly _meta?: { readonly inner?: Validator };
}

/** Peel a single `v.optional()` layer so coercion keys off the underlying kind. */
const unwrapOptional = (validator: Validator): Validator =>
    validator.kind === "optional" ? ((validator as ValidatorWithMeta)._meta?.inner ?? validator) : validator;

/**
 * Query-string values arrive as strings, but `@lunora/values` validators are
 * strict (no coercion). Coerce the scalar kinds back to their declared type so
 * `?limit=5` satisfies `v.number()`; a malformed value (e.g. `?limit=abc` → NaN)
 * is left for the validator to reject. Unrecognised kinds pass through as-is.
 */
const coerceScalar = (kind: ValidatorKind, raw: string): unknown => {
    switch (kind) {
        case "bigint": {
            try {
                return BigInt(raw);
            } catch {
                return raw;
            }
        }
        case "boolean": {
            if (raw === "true" || raw === "1") {
                return true;
            }

            if (raw === "false" || raw === "0") {
                return false;
            }

            return raw;
        }
        case "number": {
            // `Number("")` is `0`, so an empty-but-present numeric param
            // (`?limit=`) would silently satisfy `v.number()` as 0. Map the
            // empty string to NaN so the validator rejects it like any other
            // malformed value rather than coercing to a surprising 0.
            return raw === "" ? Number.NaN : Number(raw);
        }
        default: {
            return raw;
        }
    }
};

/**
 * Decode one declared query parameter from the hono request. Absent →
 * `undefined` (so `v.optional` passes and a required validator fails). An
 * `array` validator collects every repeated occurrence (`?tag=a&tag=b`) via
 * `c.req.queries`, coercing each element. Any other validator takes one value, and
 * a repeat is refused: picking one would silently drop the rest.
 */
const coerceSearchParameter = (validator: Validator, c: Context<LunoraHttpEnv>, key: string): unknown => {
    const effective = unwrapOptional(validator);

    if (effective.kind === "array") {
        const values = c.req.queries(key);

        if (values === undefined) {
            return undefined;
        }

        const element = (effective as ValidatorWithMeta)._meta?.inner;

        return values.map((raw) => coerceScalar(element?.kind ?? "string", raw));
    }

    const values = c.req.queries(key) ?? [];

    if (values.length > 1) {
        throw new LunoraError("BAD_REQUEST", `searchParams.${key}: expected one value, got ${String(values.length)}`);
    }

    const [raw] = values;

    return raw === undefined ? undefined : coerceScalar(effective.kind, raw);
};

const parseSearchParams = (validators: ArgsValidator, c: Context<LunoraHttpEnv>): Record<string, unknown> => {
    const raw: Record<string, unknown> = {};

    for (const key of Object.keys(validators)) {
        const validator = validators[key];

        if (!validator) {
            continue;
        }

        raw[key] = coerceSearchParameter(validator, c, key);
    }

    return parseValidatorMap(validators, raw, "searchParams");
};

/** Coerce + validate the declared hono path params (`/users/:id`). Path params arrive as strings. */
const parseParams = (validators: ArgsValidator, c: Context<LunoraHttpEnv>): Record<string, unknown> => {
    const provided = c.req.param() as Record<string, string | undefined>;
    const raw: Record<string, unknown> = {};

    for (const key of Object.keys(validators)) {
        const validator = validators[key];

        if (!validator) {
            continue;
        }

        const value = provided[key];

        raw[key] = value === undefined ? undefined : coerceScalar(unwrapOptional(validator).kind, value);
    }

    return parseValidatorMap(validators, raw, "params");
};

type LooseHandler = (options: {
    body: Record<string, unknown>;
    ctx: HttpActionCtx;
    params: Record<string, unknown>;
    searchParams: Record<string, unknown>;
}) => unknown;

/** Read + validate the JSON body. Over `maxBytes` is a 413; a non-JSON or non-object payload is a 400. */
const parseBody = async (validators: ArgsValidator, c: Context<LunoraHttpEnv>, maxBytes: number | undefined): Promise<Record<string, unknown>> => {
    let json: unknown;

    try {
        json = JSON.parse(await readRouteBody(c.req, maxBytes));
    } catch (error: unknown) {
        // Structural, as in `errorResponse`: a body stream may error with another copy's `LunoraError`.
        if (isLunoraError(error)) {
            throw error;
        }

        throw new LunoraError("BAD_REQUEST", "Invalid JSON body");
    }

    if (typeof json !== "object" || json === null || Array.isArray(json)) {
        throw new LunoraError("BAD_REQUEST", "Expected a JSON object body");
    }

    return parseValidatorMap(validators, json as Record<string, unknown>, "body");
};

/**
 * Reject a request whose verb is not the one the route was declared with.
 *
 * The verb is real routing information, not decoration: mounting
 * `httpRoute.post("/api/todos")…` as `app.get("/api/todos", create)` is a typo
 * hono cannot catch, and without this check the GET runs the POST handler and
 * dies in `parseBody` with `400 "Invalid JSON body"` instead of saying the
 * method is wrong. `HEAD` is accepted on a `GET` route (RFC 9110: HEAD is GET
 * without a body); everything else answers 405 with the required `Allow` header.
 */
const methodNotAllowed = (state: RouteState, c: Context<LunoraHttpEnv>): Response | undefined => {
    const { method } = c.req;

    if (method === state.method || (state.method === "GET" && method === "HEAD")) {
        return undefined;
    }

    return refusal("METHOD_NOT_ALLOWED", `${method} is not allowed on this route (declared as ${state.method})`, {
        headers: { allow: state.method },
        status: 405,
    });
};

/** `application/json`, or any structured-syntax `+json` type, ignoring parameters such as `charset`. */
const isJsonMediaType = (contentType: string): boolean => {
    const mediaType = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";

    return mediaType === "application/json" || (mediaType.startsWith("application/") && mediaType.endsWith("+json"));
};

/**
 * RFC 10008 §2 requires a QUERY server to fail a request whose `Content-Type` is missing or does not
 * describe its content, and never to sniff the type from the bytes. A route body is JSON, so a missing type
 * is a 400 and any other type a 415 that names what the route accepts.
 */
const queryMediaTypeError = (state: RouteState, c: Context<LunoraHttpEnv>): Response | undefined => {
    if (state.method !== "QUERY" || Object.keys(state.body).length === 0) {
        return undefined;
    }

    const contentType = c.req.header("content-type");

    if (contentType === undefined || contentType.trim() === "") {
        return refusal("BAD_REQUEST", "A QUERY request must declare its Content-Type", { status: 400 });
    }

    if (!isJsonMediaType(contentType)) {
        return refusal("UNSUPPORTED_MEDIA_TYPE", `${contentType} is not supported on this route; send application/json`, {
            headers: { "accept-query": "application/json" },
            status: 415,
        });
    }

    return undefined;
};

/**
 * Compile the accumulated route state into a {@link LunoraRouteHandler}. Reads
 * `ctx` from `c.var.lunora` (set by {@link httpRouter}'s middleware). Input
 * decode failures (bad query / body / params) surface as 400, a body over the
 * route's limit as 413; a result that violates `.output()` surfaces as 500 (see
 * {@link applyOutput}).
 */
const buildRouteHandler =
    (state: RouteState, userHandler: LooseHandler): LunoraRouteHandler =>
    async (c) => {
        const rejected = methodNotAllowed(state, c) ?? queryMediaTypeError(state, c);

        if (rejected) {
            return rejected;
        }

        try {
            const context = c.get("lunora");
            const searchParams = Object.keys(state.searchParams).length > 0 ? parseSearchParams(state.searchParams, c) : {};
            const params = Object.keys(state.params).length > 0 ? parseParams(state.params, c) : {};
            const body = Object.keys(state.body).length > 0 ? await parseBody(state.body, c, state.maxBodyBytes) : {};
            const result = await userHandler({ body, ctx: context, params, searchParams });
            const payload = state.output ? applyOutput(state.output, result) : result;

            const headers: Record<string, string> = {};

            if (state.cacheControl) {
                headers["cache-control"] = routeCacheControl(state, state.cacheControl, c);
            }

            if (state.cacheTag) {
                headers["cache-tag"] = state.cacheTag;
            }

            if (state.vary) {
                headers.vary = state.vary;
            }

            const hasCacheHeaders = Object.keys(headers).length > 0;

            if (payload === undefined) {
                // eslint-disable-next-line unicorn/no-null -- Response body must be `null` for an empty 204 (the Fetch API rejects `undefined`)
                return new Response(null, { headers: hasCacheHeaders ? headers : undefined, status: 204 });
            }

            return Response.json(payload, { headers: hasCacheHeaders ? headers : undefined });
        } catch (error: unknown) {
            return errorResponse(error);
        }
    };

type LooseStreamHandler = (options: {
    ctx: HttpActionCtx;
    params: Record<string, unknown>;
    request: Request;
    searchParams: Record<string, unknown>;
    signal: AbortSignal;
}) => AsyncGenerator<unknown, void, void> | AsyncIterable<unknown>;

/**
 * Read the SSE resume position off a request: the `Last-Event-ID` header a
 * browser `EventSource` replays automatically on reconnect, falling back to a
 * `lastEventId` query parameter for clients that cannot set that header.
 * The query fallback applies only when the header is absent. A present but empty
 * header is a cleared position (the server emitted an empty `id:`), so it returns
 * `undefined` rather than resurrecting a stale query value. Returns `undefined`
 * when there is no resume position, so a handler can treat it the same as
 * "resume from the beginning".
 *
 * The handler decides what to replay — the framework only surfaces the value.
 */
const lastEventId = (request: Request): string | undefined => {
    const header = request.headers.get("last-event-id");

    if (header !== null) {
        return header === "" ? undefined : header;
    }

    const query = new URL(request.url).searchParams.get("lastEventId");

    return query === null || query === "" ? undefined : query;
};

/**
 * Module-unique brand marking a yielded chunk as an opt-in SSE frame that
 * carries an event id. `Symbol.for` (not a fresh `Symbol()`) keeps the key
 * stable even if this package is bundled twice into one worker, and the brand
 * means a plain user chunk that happens to have `id`/`data` fields is NOT
 * mistaken for a frame — {@link sseEvent} is the only way to opt in.
 */
const SSE_EVENT_BRAND: unique symbol = Symbol.for("@lunora/server/sse-event");

/**
 * The shape {@link sseEvent} returns and a `.stream()` handler yields to attach an
 * SSE `id:` to one chunk. The brand is REQUIRED: a plain `{ data, id }` object does
 * not satisfy it, so a yield typed `SseEvent<T>` is always a frame the pump unwraps,
 * and the chunk type codegen derives from it is the type that reaches the wire.
 */
interface SseEvent<R> {
    readonly data: R;
    readonly id: string;
    readonly [SSE_EVENT_BRAND]: true;
}

/**
 * Wrap a chunk so the SSE pump emits `id: <id>` immediately before its `data:`
 * line:
 *
 * ```ts
 * httpRoute.get("/api/logs").stream(async function* logs() {
 *     for await (const entry of tail()) {
 *         yield sseEvent({ data: entry, id: entry.seq });
 *     }
 * });
 * ```
 *
 * `data` goes through the same wire codec and per-chunk `.output()` enforcement
 * as a plain yield; the wrapper is transport, not part of the user's contract.
 */
const sseEvent = <R>(frame: { data: R; id: string }): SseEvent<R> => {
    return { [SSE_EVENT_BRAND]: true, data: frame.data, id: frame.id };
};

const isSseEvent = (value: unknown): value is SseEvent<unknown> =>
    typeof value === "object" && value !== null && (value as Partial<SseEvent<unknown>>)[SSE_EVENT_BRAND] === true;

/**
 * Encode one yielded chunk into a default SSE frame. `.output()` is enforced
 * HERE — the pump's per-chunk contract check — against the chunk itself, or
 * against a branded {@link sseEvent}'s inner `data` (the wrapper is transport,
 * not the user's contract). A violating chunk throws out of the pump into its
 * catch and becomes a redacted `event: error` frame, the same verdict the RPC
 * and REST paths reach for a contract breach — a wrong chunk is not a stream
 * that keeps going.
 *
 * A data frame goes through the wire codec. Bare `JSON.stringify` flattens a
 * `Date` to an ISO string, an `ArrayBuffer` to `{}` and `NaN` to `null`, and
 * throws on a `bigint`, killing the stream mid-flight. The terminal sentinels are
 * not encoded: `complete` carries `{}` and `error` a plain `{ code, message }`.
 */
const frameChunk = (output: Validator | undefined, chunk: unknown): string => {
    if (isSseEvent(chunk)) {
        // Checked here so a bad id is a LunoraError: the shared helper's plain Error
        // would reach the client as INTERNAL_SERVER_ERROR instead of INTERNAL.
        if (!isSafeHeaderValue(chunk.id)) {
            throw new LunoraError("INTERNAL", "sseEvent id must not contain CR, LF, NUL or a character above U+00FF");
        }

        const data = output ? applyOutput(output, chunk.data) : chunk.data;

        return sseFrame(encodeWire(data), undefined, chunk.id);
    }

    return sseFrame(encodeWire(output ? applyOutput(output, chunk) : chunk));
};

/**
 * Compile the accumulated route state into an SSE {@link LunoraRouteHandler}.
 * Pumps the user iterator into a `text/event-stream` `ReadableStream`. The
 * stream wires the client `request.signal` through to the user handler so a
 * disconnect aborts in-flight work, and surfaces handler-thrown errors as an
 * `event: error` SSE frame (so clients see a structured payload instead of an
 * opaque transport-level disconnect).
 */
const buildStreamHandler =
    (state: RouteState, userHandler: LooseStreamHandler): LunoraRouteHandler =>
    // eslint-disable-next-line @typescript-eslint/require-await -- LunoraRouteHandler is contractually `(c) => Promise<Response>`; this handler returns synchronously (all awaits live inside the ReadableStream pump), so `async` is required by the type, not the body.
    async (c) => {
        const rejected = methodNotAllowed(state, c) ?? queryMediaTypeError(state, c);

        if (rejected) {
            return rejected;
        }

        let searchParams: Record<string, unknown>;
        let params: Record<string, unknown>;

        try {
            searchParams = Object.keys(state.searchParams).length > 0 ? parseSearchParams(state.searchParams, c) : {};
            params = Object.keys(state.params).length > 0 ? parseParams(state.params, c) : {};
        } catch (error: unknown) {
            return errorResponse(error);
        }

        const context = c.get("lunora");
        const request = c.req.raw;
        const encoder = new TextEncoder();
        const ac = new AbortController();

        // Already disconnected before we even started — return an empty body
        // and never construct the pump or run the user handler.
        if (request.signal.aborted) {
            return new Response("", { headers: SSE_HEADERS });
        }

        const onAbort = (): void => {
            ac.abort();
        };

        request.signal.addEventListener("abort", onAbort, { once: true });

        const stream = new ReadableStream<Uint8Array>({
            cancel() {
                // The downstream consumer dropped the stream — propagate the
                // cancel to the user iterator so any in-flight work bails out.
                request.signal.removeEventListener("abort", onAbort);
                ac.abort();
            },
            // KNOWN CEILING — no backpressure. The whole user iterator is driven
            // inside `start()`, enqueueing every chunk without consulting
            // `controller.desiredSize`, so a generator that yields faster than the
            // client reads buffers the difference in worker memory. Cancel IS
            // honored (see `cancel()` above and the `ac.signal` check below), so
            // nothing keeps running past a disconnect — this is a memory ceiling on
            // a live stream, not a leak.
            //
            // Deliberately left: draining on demand means hoisting the iterator and
            // pulling one chunk per `pull()`, which rewrites the abort / terminal-
            // frame / error-frame ordering this block already carries a scar from
            // (see the post-loop re-check). Do it when a real stream is observed
            // outrunning its reader; the fix is internal and does not move the public surface.
            async start(controller) {
                // A handler may stay silent for as long as it works, which a reader cannot tell
                // from a dead connection; the comment frame is the proof of life its idle bound
                // reads. It carries no id or data, so replay and `Last-Event-ID` never see it.
                const keepaliveFrame = encoder.encode(SSE_KEEPALIVE_FRAME);
                const keepalive = setInterval(() => {
                    controller.enqueue(keepaliveFrame);
                }, SSE_KEEPALIVE_MS);

                // A handler that ignores `signal` never leaves the loop below, so `finally` alone
                // would leave this timer running after a disconnect. Every abort path (consumer
                // cancel, request abort) runs this listener synchronously, so a tick never sees a
                // closed controller.
                ac.signal.addEventListener(
                    "abort",
                    () => {
                        clearInterval(keepalive);
                    },
                    { once: true },
                );

                try {
                    const iterator = userHandler({ ctx: context, params, request, searchParams, signal: ac.signal });

                    for await (const chunk of iterator) {
                        if (ac.signal.aborted) {
                            break;
                        }

                        // SSE was the one result path that skipped `applyOutput`,
                        // whose own contract is "every result-parsing site (RPC,
                        // REST, any future transport) must route through this
                        // helper" — so `.output()` is enforced per chunk inside
                        // `frameChunk`, alongside the branded-`sseEvent` framing.
                        controller.enqueue(encoder.encode(frameChunk(state.output, chunk)));
                    }

                    // Re-check after the loop: a consumer `cancel()` (or a client
                    // disconnect) aborts `ac` and breaks the pump, and the
                    // controller is already closed by then — enqueueing the
                    // terminal frame onto it throws a `TypeError` that would be
                    // caught below, logged as a bogus handler error, and then
                    // throw AGAIN out of the error frame and `close()`, rejecting
                    // `start()` unhandled on every mid-stream disconnect.
                    if (!ac.signal.aborted) {
                        controller.enqueue(encoder.encode(sseFrame({}, "complete")));
                    }
                } catch (error: unknown) {
                    // Mirror the shared `toErrorBody` redaction policy: only a
                    // non-internal LunoraError-shaped value gets its `code`/`message`
                    // echoed to the client. An internal-coded or unrecognized throw
                    // (which may carry stack traces, file paths, or internal
                    // identifiers in `.message`) is logged server-side and replaced
                    // with a generic frame.
                    const { body, redacted } = toErrorBody(error, {
                        encodeData: encodeErrorData,
                        fallbackCode: "INTERNAL_SERVER_ERROR",
                        redactedMessage: "Internal error",
                    });

                    if (redacted) {
                        // eslint-disable-next-line no-console -- log internal errors server-side; never echo raw details to the client
                        console.error("[lunora] unhandled stream handler error:", error);
                    }

                    // Same guard as the terminal frame above: nobody is left to
                    // read the error frame once the stream is cancelled, and
                    // enqueueing onto the closed controller would throw out of
                    // this catch.
                    if (!ac.signal.aborted) {
                        controller.enqueue(
                            encoder.encode(
                                sseFrame(
                                    {
                                        code: body.code,
                                        committed: body.committed,
                                        data: body.data,
                                        docsUrl: body.docsUrl,
                                        hint: body.hint,
                                        message: body.message,
                                        why: body.why,
                                    },
                                    "error",
                                ),
                            ),
                        );
                    }
                } finally {
                    clearInterval(keepalive);
                    request.signal.removeEventListener("abort", onAbort);

                    // `close()` throws on an already-closed/errored controller
                    // (a cancelled stream), which would escape `start()` as an
                    // unhandled rejection. The close is best-effort cleanup.
                    try {
                        controller.close();
                    } catch {
                        // already closed — nothing to do
                    }
                }
            },
        });

        return new Response(stream, { headers: SSE_HEADERS });
    };

/**
 * `credentialHeaders` as given, refused when a name is not a header name: a typo
 * would otherwise mean the app's credential header is never seen, and its callers
 * share a cached response. Said when the route is defined, not on a request.
 * @throws LunoraError `INTERNAL` naming the entry that is not a header name.
 */
const checkedCredentialHeaders = (names: ReadonlyArray<string> | undefined): ReadonlyArray<string> | undefined => {
    const invalid = names?.find((name) => !isHeaderName(name));

    if (invalid !== undefined) {
        throw new LunoraError("INTERNAL", `httpRoute .cacheControl(): credentialHeaders entry ${JSON.stringify(invalid)} is not a header name`);
    }

    return names;
};

const makeRouteBuilder = (state: RouteState): Record<string, unknown> => {
    return {
        body: (validators: ArgsValidator, options?: HttpRouteBodyOptions) =>
            makeRouteBuilder({
                ...state,
                body: { ...state.body, ...validators },
                maxBodyBytes: checkedMaxBytes(options?.maxBytes) ?? state.maxBodyBytes,
            }),
        cacheControl: (value: string, options?: HttpRouteCacheOptions) =>
            makeRouteBuilder({ ...state, cacheControl: value, credentialHeaders: checkedCredentialHeaders(options?.credentialHeaders) }),
        cacheTag: (value: string) => makeRouteBuilder({ ...state, cacheTag: value }),
        handler: (userHandler: LooseHandler): LunoraRouteHandler => buildRouteHandler(state, userHandler),
        output: (validator: Validator) => makeRouteBuilder({ ...state, output: validator }),
        params: (validators: ArgsValidator) => makeRouteBuilder({ ...state, params: { ...state.params, ...validators } }),
        searchParams: (validators: ArgsValidator) => makeRouteBuilder({ ...state, searchParams: { ...state.searchParams, ...validators } }),
        stream: (userHandler: LooseStreamHandler): LunoraRouteHandler => buildStreamHandler(state, userHandler),
        vary: (value: string) => makeRouteBuilder({ ...state, vary: value }),
    };
};

const makeRouteFactory =
    (method: HttpMethod): HttpRouteFactory =>
    (path: string) =>
        makeRouteBuilder({ body: {}, method, params: {}, path, searchParams: {} }) as unknown as HttpRouteBuilder<EmptyArgs, EmptyArgs, EmptyArgs>;

/**
 * Typed REST route builder. Compiles down to a {@link LunoraRouteHandler}, so a
 * typed route and a hand-written {@link httpAction} are interchangeable when
 * mounted on {@link httpRouter}:
 *
 * ```ts
 * export const listTodos = httpRoute
 *     .get("/api/todos")
 *     .searchParams({ limit: v.number(), q: v.optional(v.string()) })
 *     .output(v.array(v.object({ id: v.string(), text: v.string() })))
 *     .handler(async ({ ctx, searchParams }) => ctx.runQuery(api.todos.list, searchParams));
 *
 * export const getTodo = httpRoute
 *     .get("/api/todos/:id")
 *     .params({ id: v.string() })
 *     .handler(async ({ ctx, params }) => ctx.runQuery(api.todos.get, params));
 *
 * // QUERY (RFC 10008) is a safe, idempotent read whose filter travels as a typed
 * // JSON body instead of strings in the URL. Hono has no `app.query`, so mount it with `on`.
 * export const searchTodos = httpRoute
 *     .query("/api/todos/search")
 *     .body({ done: v.boolean(), limit: v.number() })
 *     .handler(async ({ ctx, body }) => ctx.runQuery(api.todos.search, body));
 *
 * const app = httpRouter();
 * app.get("/api/todos", listTodos);
 * app.get("/api/todos/:id", getTodo);
 * app.on("QUERY", "/api/todos/search", searchTodos);
 * ```
 */
const httpRoute: HttpRoute = {
    delete: makeRouteFactory("DELETE"),
    get: makeRouteFactory("GET"),
    head: makeRouteFactory("HEAD"),
    options: makeRouteFactory("OPTIONS"),
    patch: makeRouteFactory("PATCH"),
    post: makeRouteFactory("POST"),
    put: makeRouteFactory("PUT"),
    query: makeRouteFactory("QUERY"),
};

export { httpAction, httpRoute, httpRouter, isHttpRouter, lastEventId, sseEvent };

export type {
    HttpActionCtx,
    HttpActionHandler,
    HttpMethod,
    HttpRoute,
    HttpRouteBodyOptions,
    HttpRouteBuilder,
    HttpRouteCacheOptions,
    HttpRouteFactory,
    HttpRouteHandlerOptions,
    HttpRunners,
    HttpStreamHandlerOptions,
    LivePublisher,
    LivePublishOptions,
    LiveRevokeOptions,
    LunoraHttpApp,
    LunoraHttpEnv,
    LunoraRouteHandler,
    ShardFetch,
    ShardFetchInit,
    SseEvent,
};

// Public so an `httpAction` can guard a request-derived header value: the fix the `http_action_response_header_injection` advisor lint points to.
export { isSafeHeaderValue } from "../../../shared/sse";
