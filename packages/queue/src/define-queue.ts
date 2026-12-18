/**
 * `defineQueue` and the pure naming helpers shared by the runtime, codegen, and
 * the config layer. Everything here is Node-safe — no Cloudflare runtime imports
 * — so codegen and `@lunora/config` derive binding names and the stable wrangler
 * queue name from the exact same logic the runtime uses (mirrors
 * `defineWorkflow` / `defineContainer`).
 */
import type { StandardSchemaV1 } from "@standard-schema/spec";

import type { QueueConfig, QueueDefinition } from "./types";

/**
 * Refuse a `schema` that is not a Standard Schema v1 object. Shared by queues and
 * topics: a malformed one would otherwise surface on the first send, or worse on
 * the first delivery, as a `TypeError` that names neither the option nor the queue.
 */
const assertStandardSchema = (schema: unknown, where: string): void => {
    const props = (schema as { "~standard"?: { validate?: unknown; version?: unknown } } | undefined)?.["~standard"];

    if (props?.version !== 1 || typeof props.validate !== "function") {
        throw new TypeError(`${where}: \`schema\` must be a Standard Schema v1 object (zod, valibot, arktype, v.from(...))`);
    }
};

/**
 * The wrangler producer binding name for a queue export: `emailQueue` →
 * `QUEUE_EMAIL_QUEUE`, `email` → `QUEUE_EMAIL`. The `QUEUE_` prefix namespaces
 * these away from `SHARD`/`SESSION`/`SCHEDULER`/`CONTAINER_*` so a
 * queue export can never collide with the built-in bindings.
 */
const queueBindingName = (exportName: string): string => `QUEUE_${exportName.replaceAll(/(?<=[a-z0-9])(?=[A-Z])/g, "_").toUpperCase()}`;

/**
 * The stable queue name wrangler registers (`queues.producers[].queue` and
 * `queues.consumers[].queue`): `emailQueue` → `email-queue`. Used as the
 * deployed queue's identifier when no explicit `name` override is given.
 */
const queueDefaultName = (exportName: string): string => exportName.replaceAll(/(?<=[a-z0-9])(?=[A-Z])/g, "-").toLowerCase();

/**
 * Declare a Cloudflare Queue deployed alongside the app. Pure validation +
 * branding: codegen discovers the export, emits the typed `ctx.queues.<name>`
 * producer and (for push consumers) the worker `queue()` dispatch; the config
 * layer reconciles the wrangler `queues.producers[]` / `queues.consumers[]`
 * entries from the same definition.
 *
 * ```ts
 * // lunora/queues.ts
 * import { defineQueue } from "@lunora/queue";
 * import { api } from "./_generated/api";
 *
 * export const emailQueue = defineQueue<{ to: string }>({
 *     handler: async (ctx, batch) => {
 *         for (const message of batch.messages) {
 *             await message.run(api.email.send, { to: message.body.to });
 *             message.ack();
 *         }
 *     },
 * });
 * ```
 *
 * Enqueue from a mutation or action: `await ctx.queues.emailQueue.send({ to })`.
 *
 * Pass a Standard Schema as `schema` to have the body checked, and typed, from it:
 * `send` validates before enqueueing, and the consumer validates again before the
 * handler, so a message from the Cloudflare dashboard or an older deploy cannot
 * reach it malformed. A body that fails on receive is acked and logged, never
 * retried.
 *
 * `message.run(...)` is `ctx.run(...)` pinned to that message — prefer it inside
 * the batch loop. A deterministic failure (400/403/404/422) from a pinned call
 * is attributed to its message: that one is acked and the rest are retried,
 * instead of one poison message re-delivering (and eventually dead-lettering)
 * the whole batch.
 *
 * ⚠️ **Privileged dispatch.** A push handler's `ctx.run(...)` calls back into
 * Lunora functions over the admin-authenticated dispatch endpoint (the same
 * trusted path the scheduler and workflows use), so those calls run with the
 * system identity — **end-user RLS is not applied**. Treat a queue handler as
 * trusted server code: declare a `schema` (or validate `message.body` yourself),
 * since the body may be attacker-influenced if anything user-facing can enqueue,
 * and don't forward an unchecked body straight into a privileged mutation.
 */
function defineQueue<Body = unknown>(config: QueueConfig<Body> & { schema?: never }): QueueDefinition<Body>;
function defineQueue<Schema extends StandardSchemaV1>(
    config: QueueConfig<StandardSchemaV1.InferInput<Schema>, StandardSchemaV1.InferOutput<Schema>> & { schema: Schema },
): QueueDefinition<StandardSchemaV1.InferInput<Schema>, StandardSchemaV1.InferOutput<Schema>>;
function defineQueue(config: QueueConfig<unknown, unknown>): QueueDefinition<unknown, unknown> {
    const mode = config.mode ?? "push";

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- guards untrusted JS callers despite the typed union
    if (mode !== "push" && mode !== "pull") {
        throw new TypeError(`defineQueue: \`mode\` must be "push" or "pull" (got ${JSON.stringify(config.mode)})`);
    }

    if (mode === "push" && typeof config.handler !== "function") {
        throw new TypeError('defineQueue: `handler` must be a function for a push consumer (omit it only when `mode: "pull"`)');
    }

    if (config.name !== undefined && (typeof config.name !== "string" || config.name.length === 0)) {
        throw new TypeError("defineQueue: `name` must be a non-empty string when provided");
    }

    if (config.schema !== undefined) {
        assertStandardSchema(config.schema, "defineQueue");
    }

    return { ...config, isLunoraQueue: true, mode };
}

/** True when a value is a `defineQueue` result (the runtime brand check). */
const isQueueDefinition = (value: unknown): value is QueueDefinition =>
    typeof value === "object" && value !== null && (value as { isLunoraQueue?: unknown }).isLunoraQueue === true;

export { assertStandardSchema, defineQueue, isQueueDefinition, queueBindingName, queueDefaultName };
