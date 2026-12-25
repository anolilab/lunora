/**
 * `defineLiveStream` — server side of live topic streams.
 *
 * A live stream lets server code publish an arbitrary event to a named topic
 * (`ctx.live.publish`) and lets a browser follow several of them over ONE
 * Server-Sent Events connection. The subscriber registry is the shard Durable
 * Object, and a live event is delivered only to the SSE subscribers that
 * followed its topic through the publishing stream. A WebSocket whisper member
 * receives one only after the same `onSubscribe` admits it for that stream and
 * topic: the subscribe is posted to the control route with the socket's
 * connection id, which the socket learns from its `identity` frame. A whisper
 * join alone never admits a stream's event.
 *
 * It does NOT replace either existing realtime primitive.
 *
 * **Live queries** push the *result of a query* (rows, masked, RLS-scoped) to a
 * subscriber. A live stream carries an arbitrary ad-hoc event — "a comment was
 * posted", "the build finished" — that is not a row and has no query.
 *
 * **Whispers** (`client.whisper`, `onWhisper`) are the same arbitrary-event idea,
 * but only over the WebSocket transport and only for a *client* sender. A live
 * stream is server-published and reaches a browser over SSE, so a page that
 * already holds an SSE connection can follow topics without opening a WebSocket.
 *
 * ```ts
 * // lunora/live.ts
 * import { defineLiveStream, v } from "@lunora/server";
 * import { api } from "./_generated/api";
 *
 * export const posts = defineLiveStream({
 *     id: "posts",
 *     topics: {
 *         // a keyed topic: the wire topic is "post:<postId>"
 *         post: { key: { postId: v.id("posts") }, payload: v.object({ event: v.literal("comment_added"), commentId: v.id("comments") }) },
 *         // a keyless topic: the wire topic is just "feed"
 *         feed: { payload: v.object({ postId: v.id("posts") }) },
 *     },
 *     onSubscribe: async ({ ctx, topic, key }) => topic === "post" && (await ctx.runQuery(api.posts.canRead, { postId: key.postId })),
 * });
 *
 * // publish from any HTTP action: the reference names the stream and the topic, and types the payload
 * import { live } from "./_generated/live";
 * await ctx.live.publish(live.posts.post({ postId }), { event: "comment_added", commentId });
 * ```
 *
 * Codegen reads the stream from its literals (`id`, topic names, key fields in order), mounts its
 * connect and control routes on the worker (see {@link liveStreamRouter}), and writes
 * `_generated/live.ts`, whose references carry no server code and so can be handed to
 * a framework hook in the browser. A publish is checked against the declaration: a payload the
 * topic's validator rejects, or a topic the stream never declared, rejects with `BAD_REQUEST`.
 *
 * # Authorization defaults to DENY, loudly
 *
 * A topic name is attacker-controlled, and an SSE subscription is a live tap on
 * it. So:
 *
 * - A subscribe is parsed against the stream's declared `topics` BEFORE anything
 *   else runs. A name that is not declared, a wrong number of key segments, a
 *   segment its validator rejects, or a non-canonical spelling is denied with the
 *   same 403 as any other denial, and `onSubscribe` is never called for it. This
 *   holds under `allowAnonymousControl` too. Key segments are percent-encoded, so
 *   a key containing `:` cannot read as a second segment or as another topic.
 * - With `onSubscribe` **omitted**, every subscribe is DENIED (an anonymous
 *   caller is admitted only under `allowAnonymousControl`). There is no
 *   implicit "anyone may follow any topic" — that would make a typo in a route
 *   mount an open event bus.
 * - With `onSubscribe` **provided**, the handler decides per topic. Only a
 *   literal `true` allows; anything else — including a forgotten `return` —
 *   denies, and a handler that **throws** denies.
 * - `allowAnonymousControl: true` never bypasses `onSubscribe`. With a handler,
 *   the handler decides for every caller. Without one, it admits an anonymous
 *   caller (no identity) to any topic, and an authenticated caller is still
 *   denied. Set it only for a genuinely public stream (a status page, a public
 *   feed). It is opt-in for exactly the reason above.
 * - A subscription belongs to the stream that authorized it. A publish's reference
 *   names its stream and reaches only that stream's subscribers, so a public stream cannot
 *   tap a topic a private stream granted.
 *
 * # Retention is opt-in, per topic, and not a second authorizer
 *
 * A topic with `retain` keeps its recent messages in the shard's SQLite. A subscriber that connects, or
 * reconnects with the position of the last message it saw, is replayed what it is owed, in order, and the
 * live stream continues from the same point: a message published while the subscribe is processed is either
 * replayed or delivered live, never both. A position older than what the topic still holds, or a missed
 * stretch too large for one connection to queue, is reported as a `gap` instead of being replayed in part,
 * so the client can refetch. A subscriber that joins with no position gets the newest retained messages
 * that fit one connection's queue, and is not told when older ones were left out.
 *
 * Replay runs behind the same `onSubscribe` as live delivery: a subscribe it denies never reaches the shard,
 * `since` or not. But `onSubscribe` decides per TOPIC, once, at connect time. Every retained message of the
 * topic is shown to any caller it admits, including messages published before that caller had access. So a
 * topic whose history must not reach a newly admitted caller must not declare `retain`: scope it with a key
 * (`post:<id>`) so that admission to the topic is admission to its whole history. A WebSocket grant for a
 * retained topic is refused, because replay is served to SSE connections only.
 *
 * # The subscriber registry is a single hot object
 *
 * Subscriber state lives in ONE shard Durable Object per shard key, so a very
 * busy topic is a hot object — every publish scans that object's subscribers.
 * That is the deliberate ceiling of reusing the shard instead of minting a
 * Durable Object per stream id. When throughput matters, shard by key: connect
 * with `?shard=<key>` and publish with `{ shardKey }` so a topic's publishers
 * and subscribers land on the same DO. Cross-shard fan-out is not wired: a
 * publisher that targets the wrong shard reaches no SSE subscriber. Within one
 * shard, the owner's relays do carry live grants and frames to the WebSocket
 * whisper members they hold.
 *
 * # Publish reach
 *
 * `ctx.live.publish` is on the HTTP-action context and on the action context
 * (a scheduled job runs as an action inside its shard). An action publishes
 * in-process to the subscribers of its own shard, so an omitted `shardKey` means
 * the shard the action runs on, and a `shardKey` naming another shard is refused.
 * A queue consumer has no shard, so its `ctx.live.publish` is forwarded to the
 * shard the publish names, like an HTTP action's. Unlike an HTTP action's, that
 * publish is not checked against a caller: a queue consumer is trusted worker
 * code with no client behind it. A consumer must not pass a `shardKey` taken
 * from a client-supplied message body without checking it itself, or any message
 * can publish into any shard.
 *
 * A retried action (an at-least-once scheduler re-fire) publishes again: a
 * subscriber can see the same event twice, so make the payload idempotent on its
 * own id if that matters.
 */

import { isLunoraError, LunoraError } from "@lunora/errors";
import type { Infer, Validator } from "@lunora/values";
import { isStringValidator, parseValidatorMap } from "@lunora/values";
import type { ExecutionContext } from "hono";
import { Hono } from "hono";

import type { LiveTopicRetention, ResolvedLiveRetention } from "../../../shared/live-stream";
import {
    isLiveIdentifier,
    isReservedLiveTopicName,
    LIVE_CONNECT_PATH,
    LIVE_CONTROL_PATH,
    liveConnectPath,
    liveControlPath,
    liveRetainBoundProblem,
    MAX_LIVE_RETAIN_AGE_MS,
    MAX_LIVE_RETAIN_MESSAGES,
    parseLiveTopic,
} from "../../../shared/live-stream";
import { readBodyTextCapped } from "../../../shared/read-body-text-capped";
import type { HttpActionCtx as HttpActionContext, LunoraRouteHandler } from "./http";
import { httpAction, httpRouter, isHttpRouter } from "./http";

/** One declared topic: the key that addresses it (string-valued fields, in order) and the payload it carries. */
interface LiveTopicDeclaration {
    /**
     * Absent for a keyless topic, whose wire topic is just its name. Every value is a string on the wire, so each
     * validator takes a string and gives one back; `defineLiveStream` refuses any but a string, id or string literal.
     */
    key?: Readonly<Record<string, Validator<string>>>;
    payload: Validator;

    /**
     * Keep this topic's recent messages, so a subscriber that joins late or reconnects after a gap is caught up
     * instead of starting empty. Absent, the topic is fire-and-forget as it always was. Both bounds are optional
     * and capped (1000 messages, 7 days), and an omitted one takes its cap, so a retained topic can never grow
     * without limit. See the module docblock for what replay does and does not authorize.
     */
    retain?: LiveTopicRetention;
}

/** The `topics` map of a {@link LiveStreamConfig}. */
type LiveTopics = Readonly<Record<string, LiveTopicDeclaration>>;

/** The key a topic is addressed by, as the validators infer it. A keyless topic has an empty key. */
type LiveTopicKey<Topic extends LiveTopicDeclaration> =
    Topic["key"] extends Readonly<Record<string, Validator>>
        ? { readonly [Field in keyof Topic["key"]]: Infer<Topic["key"][Field]> }
        : Readonly<Record<string, never>>;

/** The payload a topic carries, as its validator infers it. */
type LiveTopicPayload<Topic extends LiveTopicDeclaration> = Infer<Topic["payload"]>;

/** What `onSubscribe` receives: the parsed topic, narrowed by declaration so `key` matches `topic`. */
type LiveSubscribeOptions<Topics extends LiveTopics> = {
    [Name in keyof Topics & string]: {
        ctx: HttpActionContext;
        key: LiveTopicKey<Topics[Name]>;
        /** The wire topic exactly as the browser sent it. */
        raw: string;
        topic: Name;
    };
}[keyof Topics & string];

/**
 * Verdict handler for a live-topic subscribe. Return `true` to allow; anything
 * else denies (and a throw denies). It is only called for a topic that parsed
 * against the stream's declaration.
 */
type LiveSubscribeHandler<Topics extends LiveTopics = LiveTopics> = (options: LiveSubscribeOptions<Topics>) => boolean | Promise<boolean>;

/** Config for {@link defineLiveStream}. */
interface LiveStreamConfig<Topics extends LiveTopics = LiveTopics> {
    /**
     * Opt-in for a public stream. It never skips {@link LiveStreamConfig.onSubscribe}:
     * when a handler is present, the handler decides for every caller and this flag
     * changes nothing. When `onSubscribe` is omitted, `true` admits an ANONYMOUS
     * caller (no identity) to any topic, and an authenticated caller is still
     * denied. Defaults to `false`. See the module docblock for why the default is deny.
     */
    allowAnonymousControl?: boolean;
    /** Stable id, used to derive {@link LiveStream.connectPath} / {@link LiveStream.controlPath}. */
    id: string;

    /**
     * Per-topic authorization, consulted for every subscribe from every caller.
     * Omitted ⇒ default-deny (unless `allowAnonymousControl` admits anonymous callers).
     */
    onSubscribe?: LiveSubscribeHandler<Topics>;

    /**
     * The topics this stream carries, by name. A subscribe or publish naming anything
     * else is refused. A topic with a `key` is addressed as `name:<key values>`; one
     * without is addressed by its name alone.
     */
    topics: Topics;
}

/** The two route handlers {@link defineLiveStream} produces, plus the declaration they enforce. */
interface LiveStream<Topics extends LiveTopics = LiveTopics> {
    /** Served at `connectPath` by the worker's live-stream router. Returns the SSE response. */
    connect: LunoraRouteHandler;
    /** `GET` path for the SSE connection. */
    connectPath: string;
    /** Served at `controlPath` by the worker's live-stream router. Returns a JSON ack. */
    control: LunoraRouteHandler;
    /** `POST` path for subscribe / unsubscribe control. */
    controlPath: string;
    id: string;

    /**
     * The retention the wire `topic` declares, with both bounds settled, or `undefined` when the topic keeps
     * nothing (or is not one of this stream's). The shard reads it on a publish, to store the message. A subscribe
     * gets the same value from the control route, which the runtime signs before it reaches the shard.
     */
    retention: (topic: string) => ResolvedLiveRetention | undefined;
    readonly topics: Topics;

    /**
     * Check a publish against the declaration: the wire `topic` must be a declared
     * topic in its canonical spelling and `payload` must satisfy its validator.
     * @returns the payload as the validator parsed it, which is what subscribers must receive
     * @throws LunoraError `BAD_REQUEST` (400) when either does not
     */
    validatePublish: (topic: string, payload: unknown) => unknown;
}

/** A subscribe or unsubscribe control message is a topic name and a few options. */
const MAX_CONTROL_BODY_BYTES = 65_536;

/** Read and JSON-parse a request body, returning `undefined` on a malformed or oversized payload. */
const readJsonBody = async (request: Request): Promise<Record<string, unknown> | undefined> => {
    try {
        const text = await readBodyTextCapped(request, MAX_CONTROL_BODY_BYTES);

        if (text === null) {
            return undefined;
        }

        const parsed: unknown = JSON.parse(text);

        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
    } catch {
        return undefined;
    }
};

const forbidden = (topic: string): Response => Response.json({ code: "FORBIDDEN_TOPIC", error: `subscribe to "${topic}" was denied` }, { status: 403 });

const badRequest = (message: string): Response => Response.json({ code: "BAD_REQUEST", error: message }, { status: 400 });

/** Settle a declared retention: an omitted bound takes its ceiling. {@link retentionProblem} has already vetted the declaration. */
const resolveRetention = (retain: LiveTopicRetention): ResolvedLiveRetention => {
    return { maxAgeMs: retain.maxAgeMs ?? MAX_LIVE_RETAIN_AGE_MS, maxMessages: retain.maxMessages ?? MAX_LIVE_RETAIN_MESSAGES };
};

/**
 * Why a declared retention is unusable, or `undefined` when it is fine. Each bound must be a positive
 * integer within its ceiling: zero keeps nothing, and a fraction or a ceiling-breaker is a typo.
 */
const retentionProblem = (retain: LiveTopicRetention): string | undefined => {
    for (const field of ["maxMessages", "maxAgeMs"] as const) {
        const problem = retain[field] === undefined ? undefined : liveRetainBoundProblem(field, retain[field]);

        if (problem !== undefined) {
            return problem;
        }
    }

    return undefined;
};

/** Reject a key a subscribe could never match: a field that is not an identifier, or whose value is not a string on the wire. */
const assertKey = (id: string, name: string, key: Readonly<Record<string, Validator<string>>>): void => {
    for (const [field, validator] of Object.entries(key)) {
        if (!isLiveIdentifier(field)) {
            throw new TypeError(`defineLiveStream("${id}"): key field "${name}.${field}" must be a plain identifier`);
        }

        // A key segment is a string on the wire. A validator of another kind would deny every subscribe, silently.
        if (!isStringValidator(validator)) {
            throw new TypeError(`defineLiveStream("${id}"): key field "${name}.${field}" must be a string validator (v.string(), v.id(), v.literal(…))`);
        }
    }
};

/** Reject a declaration whose topics could not be told apart on the wire, or could never be published. */
const assertDeclaration = (id: string, topics: LiveTopics): void => {
    for (const [name, topic] of Object.entries(topics)) {
        if (!isLiveIdentifier(name)) {
            throw new TypeError(`defineLiveStream("${id}"): topic name "${name}" must be a plain identifier (letters, digits and "_", starting with a letter)`);
        }

        // `room:` and the socket prefix are the reserved topic spaces. A publish refuses them with FORBIDDEN_TOPIC, so a
        // topic declared there would fail only at runtime.
        if (isReservedLiveTopicName(name)) {
            throw new TypeError(`defineLiveStream("${id}"): topic name "${name}" would encode into a reserved topic prefix`);
        }

        const problem = topic.retain === undefined ? undefined : retentionProblem(topic.retain);

        if (problem !== undefined) {
            throw new TypeError(`defineLiveStream("${id}"): topic "${name}": ${problem}`);
        }

        assertKey(id, name, topic.key ?? {});
    }
};

const badPayload = (topic: string, error: unknown): LunoraError =>
    new LunoraError("BAD_REQUEST", `publish to "${topic}" was refused: ${error instanceof Error ? error.message : String(error)}`, { status: 400 });

/**
 * Define a live topic stream. See the module docblock for the authorization
 * defaults and the hot-shard ceiling.
 *
 * Two limits to know before you ship. First, a subscription is authorized once,
 * at subscribe, and is not re-checked while the connection stays open: a
 * credential with an expiry ends the stream at that expiry, and a cookie session
 * with no expiry keeps receiving until the client closes the connection or
 * reconnects. `ctx.live.revoke` ends a user's open subscriptions to a topic when
 * their access is removed; call it after that change commits. Second, live streams are unavailable when delivery authorization is
 * enabled. Codegen refuses an app that declares a live stream and also calls
 * `.deliveryAuthorization(...)`, because the shard answers every `/_lunora/live/*`
 * route with 501 in that mode.
 */
const defineLiveStream = <const Topics extends LiveTopics>(config: LiveStreamConfig<Topics>): LiveStream<Topics> => {
    assertDeclaration(config.id, config.topics);

    const connectPath = liveConnectPath(config.id);
    const controlPath = liveControlPath(config.id);
    const fieldsByTopic: Record<string, ReadonlyArray<string>> = Object.fromEntries(
        Object.entries(config.topics).map(([name, topic]) => [name, Object.keys(topic.key ?? {})]),
    );

    /** The declared `(name, key)` behind a wire topic, or `undefined` when it is not one this stream carries. */
    const parseTopic = (raw: string): undefined | { declaration: LiveTopicDeclaration; key: Record<string, string>; name: string } => {
        const parsed = parseLiveTopic(raw, fieldsByTopic);
        const declared = parsed === undefined ? undefined : config.topics[parsed.name];

        if (parsed === undefined || declared === undefined) {
            return undefined;
        }

        try {
            // The segments are strings on the wire; each must also satisfy its declared validator (an id of the right table, a literal).
            return { declaration: declared, key: parseValidatorMap(declared.key ?? {}, parsed.key, "key") as Record<string, string>, name: parsed.name };
        } catch {
            return undefined;
        }
    };

    const validatePublish = (topic: string, payload: unknown): unknown => {
        const parsed = parseTopic(topic);

        if (parsed === undefined) {
            throw new LunoraError("BAD_REQUEST", `"${topic}" is not a topic declared by live stream "${config.id}"`, { status: 400 });
        }

        const { declaration } = parsed;

        try {
            return parseValidatorMap({ payload: declaration.payload }, { payload }, "topic").payload;
        } catch (error) {
            throw badPayload(topic, error);
        }
    };

    const retention = (topic: string): ResolvedLiveRetention | undefined => {
        const retain = parseTopic(topic)?.declaration.retain;

        return retain === undefined ? undefined : resolveRetention(retain);
    };

    const authorize = async (context: HttpActionContext, raw: string): Promise<boolean> => {
        // The raw topic is attacker-controlled: nothing, `onSubscribe` included, sees it until it parses as a declared topic.
        const parsed = parseTopic(raw);

        if (parsed === undefined) {
            return false;
        }

        // No handler: the only thing that can admit a caller is the anonymous opt-in, and only for
        // a caller with no identity. `onSubscribe`, when present, is consulted for every caller.
        if (!config.onSubscribe) {
            return config.allowAnonymousControl === true && context.auth.userId === null;
        }

        try {
            // Strict equality, mirroring `onWhisper`: only a literal `true`
            // allows. A handler returning a row, an object, or `undefined` from a
            // forgotten `return` must not open a topic.
            // Read the verdict as `unknown`: an untyped handler can return anything.
            const verdict: unknown = await config.onSubscribe({ ctx: context, key: parsed.key, raw, topic: parsed.name } as LiveSubscribeOptions<Topics>);

            return verdict === true;
        } catch (error) {
            // Fail closed, but log it: a throw here is a dependency failure, not an intentional denial.
            // eslint-disable-next-line no-console -- log the authorization failure server-side; the client gets only the 403
            console.error("[lunora] live subscribe authorization threw; denying:", error);

            return false;
        }
    };

    // The SSE stream is served by the shard DO (see the module docblock). Opening
    // the connection grants nothing: each topic is authorized on its own
    // subscribe, so a page that connects and never subscribes receives no events.
    const connect = httpAction(async (context, request) => {
        const shardKey = new URL(request.url).searchParams.get("shard") ?? undefined;

        return context.fetchShard(shardKey, LIVE_CONNECT_PATH, { method: "GET" });
    });

    const control = httpAction(async (context, request) => {
        const body = await readJsonBody(request);

        if (!body) {
            return badRequest("Expected a JSON object body");
        }

        const { action } = body;
        const topic = typeof body.topic === "string" ? body.topic : undefined;

        if (topic === undefined || topic.length === 0) {
            return badRequest("topic is required");
        }

        // Publish is deliberately absent: it has its own internal endpoint that only
        // `ctx.live.publish` reaches. Mounted publicly, this route would let any
        // browser write into any stream's topics.
        if (action !== "subscribe" && action !== "unsubscribe") {
            return badRequest("action must be subscribe or unsubscribe");
        }

        const shardKey = typeof body.shardKey === "string" ? body.shardKey : undefined;

        // The verdict reads data through `ctx.run*`, so it must see the shard the topic
        // is served from. The bare `run*` targets the default shard; overlay the trio for the
        // requested one so an `onSubscribe` on a `.shardBy(...)` app checks the right tenant.
        const authorizing: HttpActionContext = shardKey === undefined ? context : { ...context, ...context.forShard(shardKey) };

        if (action === "subscribe" && !(await authorize(authorizing, topic))) {
            return forbidden(topic);
        }

        // The stream and the retention are set here, never taken from the body: a subscription is scoped to the stream whose
        // `onSubscribe` granted it (see the module docblock), and a client that could pick its retention could widen the replay
        // window past what the app declared. The key is written after the spread so a client's own value cannot survive it, and an
        // unsubscribe's `undefined` is dropped by JSON, so it carries none.
        // eslint-disable-next-line unicorn/no-null -- wire value: `null` says "this topic keeps nothing", which an absent field must not
        const declaredRetention = action === "subscribe" ? (retention(topic) ?? null) : undefined;
        const forwarded = context.fetchShard(shardKey, LIVE_CONTROL_PATH, {
            body: JSON.stringify({ ...body, retention: declaredRetention, stream: config.id }),
            method: "POST",
        });

        if (action !== "subscribe") {
            return forwarded;
        }

        // A subscribe naming a shard the caller may not address is refused by the
        // runtime's shard gate. An `onSubscribe` that swallows that refusal and returns
        // `true` reaches here, so the refusal must read as the same denial a topic gets:
        // the reply must not distinguish a refused shard from a denied topic.
        try {
            return await forwarded;
        } catch (error) {
            if (isLunoraError(error) && error.code === "FORBIDDEN_SHARD") {
                return forbidden(topic);
            }

            throw error;
        }
    });

    return { connect, connectPath, control, controlPath, id: config.id, retention, topics: config.topics, validatePublish };
};

/** A declared stream {@link liveStreamRouter} serves. `load` runs on the first request that reaches the stream. */
interface LiveStreamMount {
    /** The stream's `id`, which names its routes: `/live/<id>/connect` and `/live/<id>/control`. */
    id: string;
    /** The stream's two handlers, deferred so a worker starts without evaluating every live module. */
    load: () => Promise<Pick<LiveStream, "connect" | "control">>;
}

/** Anything with a `fetch` a request can be handed to: `httpRouter()`, or a framework host's router. */
interface LiveRouterApp {
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- bivariant params let a hono app, typed against its own bindings, assign here
    fetch(request: Request, env?: Record<string, unknown>, context?: ExecutionContext): Promise<Response> | Response;
}

/** The triggers a framework host may carry beside its `fetch`, which the runtime reads by name. */
interface LiveHostTriggers {
    email?: unknown;
    queue?: unknown;
    scheduled?: unknown;
}

/** The router a live-stream router hands every other request to: an app with a `fetch`, or a bare `fetch` handler. */
type LiveRouterFallback =
    | (LiveHostTriggers & LiveRouterApp)
    | ((request: Request, env?: Record<string, unknown>, context?: ExecutionContext) => Promise<Response> | Response);

/**
 * A framework host's triggers, copied by name as the runtime reads them. Spreading the host instead would also copy
 * the own properties of a class-instance host, which the router has no use for.
 */
const hostTriggersOf = (host: LiveRouterFallback | undefined): LiveHostTriggers => {
    if (typeof host !== "object") {
        return {};
    }

    return {
        ...(typeof host.email === "function" ? { email: host.email } : {}),
        ...(typeof host.queue === "function" ? { queue: host.queue } : {}),
        ...(typeof host.scheduled === "function" ? { scheduled: host.scheduled } : {}),
    };
};

/** The stream ids each Hono app already carries. Registering one again would add duplicate routes on every build. */
const mountedStreams = new WeakMap<object, Set<string>>();

/**
 * Register each stream's connect and control routes on `app`. A route loads its stream on the first request and then
 * runs the stream's own handler, so the middleware `app` already has runs for these routes as well.
 */
const mountStreams = (app: Pick<ReturnType<typeof httpRouter>, "get" | "post">, mounts: ReadonlyArray<LiveStreamMount>): void => {
    for (const mount of mounts) {
        let loaded: Promise<Pick<LiveStream, "connect" | "control">> | undefined;
        const stream = (): Promise<Pick<LiveStream, "connect" | "control">> => {
            loaded ??= mount.load().catch((error: unknown) => {
                // A failed load is forgotten, so the next request retries it rather than replaying the rejection.
                loaded = undefined;

                throw error;
            });

            return loaded;
        };

        app.get(liveConnectPath(mount.id), async (context) => {
            const { connect } = await stream();

            return connect(context);
        });
        app.post(liveControlPath(mount.id), async (context) => {
            const { control } = await stream();

            return control(context);
        });
    }
};

/**
 * Serve each declared stream's connect and control routes. Codegen emits this as the worker's `httpRouter`, or wraps
 * a framework host with it, so a stream needs no `app.get` / `app.post` of its own.
 *
 * A `fallback` built by `httpRouter()` gets the stream routes registered on it, so its middleware runs for
 * them, and it is returned as the router. Any other `fallback`, a plain Hono app included, is a framework host: the stream routes are matched
 * first on a router of their own, and every other request goes to the host. With no `fallback`, the router is the
 * stream routes alone.
 *
 * Only the exact method and path of a stream's two routes are taken. Calling this again with the same Hono app adds
 * nothing for a stream it already carries, so the same app can be passed on every build.
 */
const liveStreamRouter = (mounts: ReadonlyArray<LiveStreamMount>, fallback?: LiveRouterFallback): LiveRouterApp => {
    // Only an `httpRouter()` app lifts `__lunoraCtx` into `c.var.lunora`, which the stream handlers read. Any other
    // Hono app is a framework host and goes through the stream router like a plain fetch handler.
    if (fallback instanceof Hono && isHttpRouter(fallback)) {
        const mounted = mountedStreams.get(fallback) ?? new Set<string>();
        const fresh = mounts.filter((mount) => !mounted.has(mount.id));

        mountStreams(fallback, fresh);
        mountedStreams.set(fallback, mounted);

        for (const mount of fresh) {
            mounted.add(mount.id);
        }

        return fallback;
    }

    const streams = httpRouter();

    mountStreams(streams, mounts);

    if (fallback === undefined) {
        return streams;
    }

    const streamKeys = new Set(mounts.flatMap((mount) => [`GET ${liveConnectPath(mount.id)}`, `POST ${liveControlPath(mount.id)}`]));
    const delegate = (request: Request, env: Record<string, unknown> | undefined, context: ExecutionContext | undefined): Promise<Response> | Response =>
        typeof fallback === "function" ? fallback(request, env, context) : fallback.fetch(request, env, context);

    return {
        ...hostTriggersOf(fallback),
        fetch: (request, env, context) =>
            streamKeys.has(`${request.method} ${new URL(request.url).pathname}`) ? streams.fetch(request, env, context) : delegate(request, env, context),
    };
};

export { defineLiveStream, liveStreamRouter };
export type {
    LiveRouterApp,
    LiveRouterFallback,
    LiveStream,
    LiveStreamConfig,
    LiveStreamMount,
    LiveSubscribeHandler,
    LiveSubscribeOptions,
    LiveTopicDeclaration,
    LiveTopicKey,
    LiveTopicPayload,
    LiveTopics,
};

export { type LiveTopicRef, type LiveTopicRetention } from "../../../shared/live-stream";
