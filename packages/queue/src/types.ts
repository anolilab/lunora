/**
 * Structural types for Cloudflare Queues, the producer surface bound to
 * `ctx.queues`, and the consumer handler a `defineQueue` declares.
 *
 * Everything here is **Node-safe** — the Cloudflare `Queue` / `MessageBatch` /
 * `Message` runtime types are mirrored structurally (`*Like`) so plain-object
 * test doubles satisfy the contract without pulling workerd into a unit test,
 * exactly as `@lunora/workflow` mirrors `Workflow` and `@lunora/d1` mirrors
 * `D1Database`. Codegen and `@lunora/config` import these to derive binding
 * names and reconcile wrangler config from the same definitions the runtime
 * uses.
 */
import type { DispatchLogger, DispatchRunFunction } from "@lunora/dispatch";
import type { MessageBatchLike, MessageLike, MessageSendRequestLike, QueueBindingLike, QueueSendBatchOptions, QueueSendOptions } from "@lunora/platform";
import type { StandardSchemaV1 } from "@standard-schema/spec";

/**
 * Resolves the Standard Schema a queue or topic declares, or `undefined` when it
 * declares none. Async so codegen can load the definition's module on first send
 * instead of importing `lunora/queues.ts` (which imports `_generated/api`) into
 * the shard's static graph.
 */
export type QueueSchemaLoader = () => Promise<StandardSchemaV1 | undefined>;

/**
 * The typed producer bound to `ctx.queues.<name>`. Sending is a side effect, so
 * the generated context exposes this only on `MutationCtx` / `ActionCtx` (never
 * the deterministic `QueryCtx`), mirroring `ctx.scheduler` / `ctx.workflows`.
 */
export interface QueueProducer<Body = unknown> {
    /** Enqueue one message. */
    send: (body: Body, options?: QueueSendOptions) => Promise<void>;
    /** Enqueue a batch of messages in one call. */
    sendBatch: (messages: Iterable<MessageSendRequestLike<Body>>, options?: QueueSendBatchOptions) => Promise<void>;
}

/**
 * `ctx.queues` — the map of declared queue export names → typed producers.
 * Keyed by the exact export names `createQueueContext` / `createQueues` are
 * handed, so `queues.jobs` is a `QueueProducer` rather than `QueueProducer |
 * undefined` under `noUncheckedIndexedAccess`. `Name` defaults to `string`
 * (an open map) for schema-agnostic callers.
 */
export type Queues<Name extends string = string> = Readonly<Record<Name, QueueProducer>>;

/** Options the package-level `createQueues` factory takes. */
export interface LunoraQueuesOptions<Name extends string = string> {
    /** Map of `lunora/queues.ts` export name → Cloudflare `Queue` producer binding. */
    bindings: Record<Name, QueueBindingLike>;
    /** Export name → loader of the queue's declared `schema`; a send is checked against it before it reaches the binding. */
    schemas?: Partial<Record<Name, QueueSchemaLoader>>;
}

// ─── Consumer side (the `defineQueue` handler) ──────────────────────────────

// The dispatch primitives (`ctx.run` shape, function refs, the logger) are
// shared with `@lunora/workflow` via `@lunora/dispatch`, re-exported here so
// queue's public surface stays self-describing.
export type { ArgsOf, FunctionReference, DispatchLogger as QueueLogger, DispatchRunFunction as QueueRunFunction, RunFunctionOptions } from "@lunora/dispatch";

/**
 * The context handed to a `defineQueue` handler. Decoupled from `@lunora/server`
 * (like the workflow run context): to touch data, call a Lunora mutation/action
 * via `ctx.run(api.x.y, args)` — the dispatch goes through the same
 * `/_lunora/scheduler/dispatch` path the SchedulerDO and workflows use.
 */
export interface QueueRunContext {
    /** The worker `env` (bindings + vars). */
    readonly env: Record<string, unknown>;

    /**
     * `ctx.live.publish(ref, payload)` — push an event to the SSE subscribers of the
     * `defineLiveStream` that declares `ref`'s topic, on the shard the publish names. Present only when the
     * runtime hands the consumer a publisher (an app that declares a live stream on
     * a target that serves one); absent otherwise. A consumer runs in the Worker, so
     * the publish is forwarded to the shard rather than made in-process.
     */
    readonly live?: QueueLivePublisher;

    /** Queue-name-prefixed logger. */
    readonly log: DispatchLogger;

    /**
     * Invoke a Lunora function (query/mutation/action) by reference.
     *
     * Batch-unaware: a failure it throws is attributed to nothing, so a
     * deterministic failure retries the whole batch. Inside the `batch.messages`
     * loop, prefer {@link QueueMessage.run}, which pins the call to its message.
     */
    readonly run: DispatchRunFunction;
}

/**
 * The publisher a queue consumer's `ctx.live` is. Structural, so the runtime
 * builds it without importing this package. See {@link QueueRunContext.live}.
 */
export interface QueueLivePublisher {
    publish: <Payload>(topic: QueueLiveTopicRef<Payload>, payload: NoInfer<Payload>, options?: { shardKey?: string }) => Promise<void>;

    /**
     * End `options.userId`'s open subscriptions to the topic on the shard the call names; resolves with how many ended.
     * A consumer is trusted worker code: a `shardKey` taken from a message body must be checked before it is passed.
     */
    revoke: (topic: QueueLiveTopicRef, options: { reason?: string; shardKey?: string; userId: string }) => Promise<number>;
}

/**
 * A reference to one declared live topic, as `_generated/live.ts` hands it out.
 * Structural, so this package needs neither the server nor the client: the phantom
 * `Payload` is what types the event.
 */
export interface QueueLiveTopicRef<Payload = unknown> {
    readonly __lunoraLive: string;
    readonly __payload?: Payload;
    readonly topic: string;
}

/**
 * One delivered message as the push handler sees it: the Cloudflare `Message`
 * plus `run` — a {@link QueueRunContext.run} pinned to THIS message.
 *
 * Prefer `message.run(api.x.y, args)` over `ctx.run(...)` inside the batch
 * loop. The pin is what lets the dispatcher attribute a deterministic dispatch
 * failure (400/403/404/422) to the one message that caused it: that message is
 * acked and every other one is retried, instead of the whole batch being
 * re-delivered because of a single poison message. A plain `ctx.run` call
 * carries no message id, so its failure stays unattributed and the whole batch
 * retries.
 */
export interface QueueMessage<Body = unknown> extends MessageLike<Body> {
    /** {@link QueueRunContext.run}, pinned to this message for failure attribution. */
    readonly run: DispatchRunFunction;
}

/** The delivered batch as the push handler sees it — {@link QueueMessage}s rather than bare `Message`s. */
export interface QueueMessageBatch<Body = unknown> extends Omit<MessageBatchLike<Body>, "messages"> {
    readonly messages: ReadonlyArray<QueueMessage<Body>>;
}

/** Whether a declared queue is consumed by this worker (push) or polled externally (pull). */
export type QueueConsumerMode = "pull" | "push";

/** The handler body run for each delivered batch (push consumers only). */
export type QueueHandler<Body = unknown> = (context: QueueRunContext, batch: QueueMessageBatch<Body>) => Promise<void> | void;

/** Push-consumer batch/retry tuning, mirrored onto the wrangler `queues.consumers[]` entry. */
export interface QueueConsumerTuning {
    /** Name of the dead-letter queue messages land in after `maxRetries`. */
    deadLetterQueue?: string;
    /** Max messages per batch (1–100, Cloudflare default 10). */
    maxBatchSize?: number;
    /** Max seconds to wait before delivering a partial batch (0–60, default 5). */
    maxBatchTimeout?: number;
    /** Max concurrent consumer invocations (1–250). Unset lets Cloudflare autoscale. Not emulated by Miniflare in dev. */
    maxConcurrency?: number;
    /** Retries **after** the initial delivery, before a message is dropped / dead-lettered. Default 3, so up to 4 deliveries in total. */
    maxRetries?: number;
    /** Delay in seconds before a failed batch is retried. */
    retryDelay?: number;
}

/**
 * The config object passed to `defineQueue`. `Body` is what a producer sends;
 * `Output` is what the handler receives, which differs from `Body` only when the
 * `schema` transforms.
 */
export interface QueueConfig<Body = unknown, Output = Body> extends QueueConsumerTuning {
    /**
     * The push-consumer body. Required for `mode: "push"` (the default); omit it
     * for `mode: "pull"`, where an external worker polls the queue over HTTP.
     */
    handler?: QueueHandler<Output>;
    /** How this queue is consumed. Defaults to `"push"`. */
    mode?: QueueConsumerMode;

    /**
     * Stable wrangler queue name (`queues.producers[].queue`). Defaults to the
     * kebab-cased export name (`emailQueue` → `email-queue`).
     */
    name?: string;

    /**
     * A Standard Schema (zod, valibot, arktype, `v.from(...)`) every message body
     * is checked against, on send and again before the handler runs. The second
     * check is the one that matters for bodies this app did not produce: the
     * Cloudflare dashboard or REST API, or an older deploy. A body that fails on
     * receive is acked and logged, not retried, since a retry cannot fix it.
     */
    schema?: StandardSchemaV1<Body, Output>;
}

/** The branded result of `defineQueue`, discovered by codegen + config. */
export interface QueueDefinition<Body = unknown, Output = Body> extends QueueConfig<Body, Output> {
    /**
     * Phantom carrier for the message body type, so codegen can type the
     * generated `ctx.queues.<name>` producer as `QueueProducer<Body>` from
     * `typeof <export>`. Never assigned at runtime (type-only).
     */
    readonly __lunoraBody?: Body;
    /** Runtime brand identifying a `defineQueue` result. */
    isLunoraQueue: true;
}

// ─── Topics (one publish → every subscription's queue) ──────────────────────

/**
 * The typed publisher bound to `ctx.topics.<name>`. A publish is one send to
 * **each** subscription's queue, in parallel, so it is not atomic: when one send
 * fails the call rejects, and a retry re-delivers to the subscriptions whose send
 * already succeeded. Delivery is at-least-once per subscription — make handlers
 * idempotent. A topic with no subscriptions publishes to nobody.
 */
export interface TopicPublisher<Payload = unknown> {
    /** Publish one message to every subscription. */
    publish: (payload: Payload, options?: QueueSendOptions) => Promise<void>;
    /** Publish a batch (at most 100) to every subscription in one send per subscription. */
    publishBatch: (messages: Iterable<MessageSendRequestLike<Payload>>, options?: QueueSendBatchOptions) => Promise<void>;
}

/** `ctx.topics` — declared topic export names → typed publishers, keyed like {@link Queues}. */
export type Topics<Name extends string = string> = Readonly<Record<Name, TopicPublisher>>;

/** The branded result of `defineTopic`, discovered by codegen. Carries no deploy config of its own. */
export interface TopicDefinition<Payload = unknown, Output = Payload> {
    /**
     * Phantom carrier for the payload type, so codegen can type `ctx.topics.<name>`.
     * Named like {@link QueueDefinition}'s so one emitted helper reads both. Never
     * assigned at runtime.
     */
    readonly __lunoraBody?: Payload;
    /** Runtime brand identifying a `defineTopic` result. */
    isLunoraTopic: true;
    /** Checked on publish and, through every subscription, before each handler. See {@link QueueConfig.schema}. */
    schema?: StandardSchemaV1<Payload, Output>;
}

/** The config passed to `defineSubscription`: a push consumer's handler plus its own retry/DLQ tuning. */
export interface SubscriptionConfig<Output = unknown> extends QueueConsumerTuning {
    handler: QueueHandler<Output>;

    /**
     * Stable wrangler queue name for this subscription. Defaults to the
     * kebab-cased export name, exactly like a `defineQueue` export.
     */
    name?: string;
}

/**
 * The branded result of `defineSubscription`: a push {@link QueueDefinition}
 * (so dispatch, retries, the DLQ, wrangler reconcile and the studio treat it as
 * the queue it is) tagged with the topic it consumes.
 */
export interface SubscriptionDefinition<Payload = unknown, Output = Payload> extends QueueDefinition<Payload, Output> {
    handler: QueueHandler<Output>;
    mode: "push";
    /** The topic this subscription consumes. */
    topic: TopicDefinition<Payload, Output>;
}

/** Wiring info for one declared topic, emitted by codegen into the generated shard. */
export interface TopicBindingSpec<Name extends string = string> {
    /** The `lunora/queues.ts` topic export name, e.g. `signups`. */
    exportName: Name;
    /** Set when the topic declares a `schema`; a publish is checked against it. */
    loadSchema?: QueueSchemaLoader;
    /** One entry per subscription: its export name and its `Queue` producer binding. */
    subscriptions: ReadonlyArray<{ binding: string; exportName: string }>;
}

/** Wiring info for one declared queue, emitted by codegen into the generated shard/handler. */
export interface QueueBindingSpec<Name extends string = string> {
    /** The Cloudflare `Queue` producer binding name, e.g. `QUEUE_EMAIL`. */
    binding: string;
    /** The `lunora/queues.ts` export name, e.g. `emailQueue`. */
    exportName: Name;
    /** Set when the queue declares a `schema`; a send is checked against it. */
    loadSchema?: QueueSchemaLoader;
    /** The stable wrangler queue name, e.g. `email-queue`. */
    name: string;
}

export {
    type MessageBatchLike,
    type MessageLike,
    type MessageSendRequestLike,
    type QueueBindingLike,
    type QueueContentType,
    type QueueRetryOptions,
    type QueueSendBatchOptions,
    type QueueSendOptions,
} from "@lunora/platform";
