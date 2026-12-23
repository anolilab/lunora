import { LunoraError } from "@lunora/errors";

import type { AlertRule } from "./alerts";
import { validateAlertRules } from "./alerts";

/** The chat services `ctx.notify.chat` reaches. */
type AlertChatProvider = "discord" | "googlechat" | "msteams" | "slack" | "telegram";

/** A chat service (Slack, Teams, Discord, Telegram, Google Chat) reached through `ctx.notify.chat`. */
interface AlertChatChannel {
    kind: "chat";
    /** Which configured chat service; needed only when `lunora/notify.ts` wires more than one. */
    provider?: AlertChatProvider;

    /**
     * Destination (a webhook URL, a Telegram chat id, or a Slack channel id listed in `slack.channels`); falls
     * back to the one in `lunora/notify.ts`.
     */
    to?: string;
}

/**
 * A generic outbound webhook reached through `ctx.notify.webhook`. The body is the firing as JSON and an
 * `idempotency-key` header names it, so a receiver can drop a delivery that was retried.
 */
interface AlertWebhookChannel {
    kind: "webhook";
    /** Destination URL; falls back to the one in `lunora/notify.ts`. */
    url?: string;
}

type AlertChannel = AlertChatChannel | AlertWebhookChannel;

/** What `lunora/alerts.ts` passes to {@link defineAlerts}. */
interface AlertsConfig {
    /** Where firings go, by name. At least one is required when there are rules. */
    channels?: Record<string, AlertChannel>;
    rules: ReadonlyArray<AlertRule>;
}

/** The branded result of {@link defineAlerts}. */
interface AlertsDefinition extends AlertsConfig {
    isLunoraAlerts: true;
}

/**
 * Declare an app's alert rules and the channels that carry them. Pure validation and branding: codegen
 * finds the default export of `lunora/alerts.ts` and hands it to each shard, which evaluates the rules
 * on its alarm and delivers through `ctx.notify` (so `lunora/notify.ts` must exist).
 *
 * Each shard evaluates its own data: an incident seen by N shards notifies N times.
 *
 * ```ts
 * // lunora/alerts.ts
 * export default defineAlerts({
 *     channels: { ops: { kind: "chat" } },
 *     rules: [
 *         { kind: "issue", name: "new-errors", severity: "high" },
 *         { kind: "errorRate", name: "error-spike", severity: "critical", threshold: 0.1, windowMs: 300_000 },
 *     ],
 * });
 * ```
 */
const defineAlerts = (config: AlertsConfig): AlertsDefinition => {
    validateAlertRules(config.rules);

    const channels = Object.keys(config.channels ?? {});

    if (config.rules.length > 0 && channels.length === 0) {
        throw new LunoraError("VALIDATION_ERROR", "defineAlerts: declare at least one channel, or the rules have nowhere to notify");
    }

    for (const rule of config.rules) {
        for (const name of rule.channels ?? []) {
            if (!channels.includes(name)) {
                throw new LunoraError("VALIDATION_ERROR", `alert rule "${rule.name}": the channel "${name}" is not declared`);
            }
        }
    }

    return { ...config, isLunoraAlerts: true };
};

/** True for a {@link defineAlerts} result (the runtime brand check). */
const isAlertsDefinition = (value: unknown): value is AlertsDefinition =>
    typeof value === "object" && value !== null && (value as { isLunoraAlerts?: unknown }).isLunoraAlerts === true;

export type { AlertChannel, AlertChatChannel, AlertChatProvider, AlertsConfig, AlertsDefinition, AlertWebhookChannel };
export { defineAlerts, isAlertsDefinition };
