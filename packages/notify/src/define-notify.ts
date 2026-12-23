import type { NotifyConfig, NotifyDefinition } from "./types";

const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === "string");

const assertDestinationConfig = (key: "chat" | "webhook", value: unknown): void => {
    if (value === undefined || typeof value === "function") {
        return;
    }

    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new TypeError(`defineNotify: \`${key}\` must be a config object or an \`(env) => config\` function`);
    }

    // `chat` holds one config per service, `webhook` is one config itself.
    const configs: [string, unknown][] = key === "chat" ? Object.entries(value) : [[key, value]];

    for (const [name, config] of configs) {
        const { allowedHosts } = (config ?? {}) as { allowedHosts?: unknown };

        if (allowedHosts !== undefined && !isStringArray(allowedHosts)) {
            throw new TypeError(`defineNotify: \`${key === "chat" ? `chat.${name}` : key}.allowedHosts\` must be an array of hostnames when provided`);
        }
    }

    const channels = key === "chat" ? (value as { slack?: { channels?: unknown } }).slack?.channels : undefined;

    if (channels !== undefined && !isStringArray(channels)) {
        throw new TypeError("defineNotify: `chat.slack.channels` must be an array of channel ids when provided");
    }
};

/**
 * Declare the notification channels for a Lunora app. Pure validation +
 * branding — codegen discovers the default export of `lunora/notify.ts`, imports
 * it into the generated worker, and wires `ctx.notify` / `ctx.push` from it
 * (mirrors how `defineFlags` feeds codegen to build `ctx.flags`).
 *
 * ```ts
 * // lunora/notify.ts
 * import { defineNotify, webPushFromEnv, fcmFromEnv } from "@lunora/notify";
 * import { d1SubscriptionStore } from "@lunora/notify";
 *
 * export default defineNotify({
 *     webPush: (env) => webPushFromEnv(env),   // VAPID_* from .dev.vars
 *     fcm: (env) => fcmFromEnv(env),           // FCM_SERVICE_ACCOUNT (+ FCM_PROJECT_ID)
 *     store: (env) => d1SubscriptionStore(env.DB),
 * });
 * ```
 *
 * Only edge-safe channels are wired here — Web Push and FCM run on Web Crypto +
 * `fetch` under workerd. APNs (`node:http2`) and SMS/Node-only queue adapters are
 * intentionally **not** exposed on the edge facade; route heavy fan-out through
 * `@lunora/queue` instead (see `broadcastViaQueue`).
 */
const defineNotify = (config: NotifyConfig): NotifyDefinition => {
    if (config.webPush !== undefined && typeof config.webPush !== "function" && typeof config.webPush !== "object") {
        throw new TypeError("defineNotify: `webPush` must be a WebPushConfig object or an `(env) => WebPushConfig` function");
    }

    if (config.fcm !== undefined && typeof config.fcm !== "function" && typeof config.fcm !== "object") {
        throw new TypeError("defineNotify: `fcm` must be an FcmConfig object or an `(env) => FcmConfig` function");
    }

    // A malformed destination config is reported where the app can see it, not on the first send.
    assertDestinationConfig("chat", config.chat);
    assertDestinationConfig("webhook", config.webhook);

    if (config.store !== undefined && typeof config.store !== "function") {
        throw new TypeError("defineNotify: `store` must be a function `(env) => SubscriptionStore` when provided");
    }

    if (config.allowedPushOrigins !== undefined && !isStringArray(config.allowedPushOrigins)) {
        throw new TypeError('defineNotify: `allowedPushOrigins` must be an array of origin strings (e.g. ["https://fcm.googleapis.com"]) when provided');
    }

    // Clamped with `Math.max(1, …)` downstream, which turns a `NaN` into `NaN`
    // and would page a broadcast zero rows forever. Reject here instead, where
    // the app can see it.
    for (const key of ["broadcastPageSize", "concurrency"] as const) {
        const value = config[key];

        if (value !== undefined && (!Number.isInteger(value) || value < 1)) {
            throw new TypeError(`defineNotify: \`${key}\` must be a positive integer when provided`);
        }
    }

    if (config.webPush === undefined && config.fcm === undefined) {
        throw new TypeError("defineNotify: configure at least one push channel — `webPush` and/or `fcm`");
    }

    return { ...config, isLunoraNotify: true };
};

/** True when a value is a {@link defineNotify} result (the runtime brand check). */
const isNotifyDefinition = (value: unknown): value is NotifyDefinition =>
    typeof value === "object" && value !== null && (value as { isLunoraNotify?: unknown }).isLunoraNotify === true;

export { defineNotify, isNotifyDefinition };
