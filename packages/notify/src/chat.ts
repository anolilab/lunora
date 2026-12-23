import type { ChatPayload, Provider } from "@visulima/notification";

import type { DestinationPolicy, GuardedResponse } from "./destination";
import { DestinationError, destinationHash, destinationIdentity, guardedRequest, serialiseBody } from "./destination";

/** The chat services `ctx.notify.chat` can post to. */
type ChatProviderName = "discord" | "googlechat" | "msteams" | "slack" | "telegram";

/** A chat destination reached through a webhook URL (Teams, Discord, Google Chat). */
interface ChatWebhookConfig {
    /**
     * Exact hostnames a destination URL may use. Set, it is the only check on the host (it skips the
     * private-address and DNS checks, so it may name an internal service). Unset, the guard resolves the host
     * over DoH and refuses private, loopback, link-local and metadata addresses.
     */
    allowedHosts?: string[];
    /** Default destination URL, used when a send names none. */
    to?: string;
}

/** Slack: an incoming-webhook URL as `to`, or a channel id this config lists, posted with a bot `token`. */
interface SlackChatConfig extends ChatWebhookConfig {
    /**
     * Exact channel ids a send may post to as the bot. The bot can post into every channel it is a member of, so a
     * `to` that is not a webhook URL is refused unless it is listed here or is the configured `to` itself.
     */
    channels?: string[];
    /** Bot token for `chat.postMessage`, used when `to` is a listed channel id rather than a webhook URL. */
    token?: string;
}

/** Telegram: `to` is a chat id. The bot token is the credential, so there is no host to allow-list. */
interface TelegramChatConfig {
    botToken: string;
    parseMode?: "HTML" | "Markdown" | "MarkdownV2";
    /** Default chat id, used when a send names none. */
    to?: string;
}

/**
 * The chat services wired into `ctx.notify.chat`. Several can be wired at once; a send picks one with
 * `provider`, or omits it when exactly one is configured. A tenant's own destination goes in the send's `to`.
 */
interface ChatConfig {
    discord?: ChatWebhookConfig;
    googlechat?: ChatWebhookConfig;
    /** Largest response body read from a destination, in bytes (default 65536). */
    maxResponseBytes?: number;
    msteams?: ChatWebhookConfig;
    slack?: SlackChatConfig;
    telegram?: TelegramChatConfig;
    /** Time allowed for one request, in ms (default 5000). */
    timeoutMs?: number;
}

/** A chat message. `provider` is needed only when more than one chat service is configured. */
interface LunoraChatPayload extends ChatPayload {
    /** Names this destination's circuit breaker. Defaults to the destination's origin and path. */
    breakerKey?: string;

    /**
     * Send `text` as written, not as markup or as a mention. Telegram otherwise applies the configured `parseMode` and
     * refuses text it cannot parse (an unescaped `.` under `MarkdownV2`, a `<` under `HTML`); Slack reads `<!channel>`,
     * `<@U123>` and `<url|label>` out of `text`, so its `&`, `<` and `>` are sent as entities; Discord is told to parse no
     * mention. Machine-written text such as an alert sets this. Teams and Google Chat document no switch for either, so
     * their text goes as it is.
     */
    plainText?: boolean;
    provider?: ChatProviderName;

    /**
     * Cancels the request when it aborts, so a caller that stopped waiting for this send cannot have it land later and send the
     * message again on its own retry. The send then fails as `rejected` and is neither retried nor counted by the circuit.
     */
    signal?: AbortSignal;
}

/** The statuses a Teams delivery failure names that say to try again. */
const TEAMS_UNAVAILABLE = /HTTP error (?:408|429|5\d\d)/u;

/** The chat services, in the order they are looked up when a send names none. */
const PROVIDER_NAMES: ReadonlyArray<ChatProviderName> = ["slack", "msteams", "discord", "telegram", "googlechat"];

interface ChatTarget {
    provider: ChatProviderName;
    to: string;
}

const configured = (config: ChatConfig): ChatProviderName[] => PROVIDER_NAMES.filter((name) => config[name] !== undefined);

/** Which service and destination a send goes to. Throws a `rejected` failure when it cannot tell. */
const resolveChatTarget = (config: ChatConfig, payload: LunoraChatPayload): ChatTarget => {
    const available = configured(config);
    let { provider } = payload;

    if (provider === undefined) {
        if (available.length !== 1) {
            throw new DestinationError(
                "rejected",
                available.length === 0
                    ? "@lunora/notify: no chat service is configured"
                    : `@lunora/notify: several chat services are configured (${available.join(", ")}); pass \`provider\``,
            );
        }

        [provider] = available;
    } else if (!available.includes(provider)) {
        throw new DestinationError("rejected", `@lunora/notify: the "${provider}" chat service is not configured`);
    }

    const entry = config[provider as ChatProviderName];
    const to = payload.to ?? entry?.to;

    if (to === undefined || to === "") {
        throw new DestinationError("rejected", `@lunora/notify: the "${String(provider)}" chat send names no destination and no default \`to\` is configured`);
    }

    return { provider: provider as ChatProviderName, to };
};

/** The request for one chat send. */
interface ChatRequest {
    body: unknown;
    headers?: Record<string, string>;
    /** Refines a non-2xx answer whose body says more than its status. */
    onFailure?: (response: GuardedResponse) => DestinationError | undefined;
    policy: DestinationPolicy;
    url: string;
    /** Checks a 2xx answer that can still be a refusal (Slack's `ok: false`). */
    verify?: (response: GuardedResponse) => void;
}

/** `url` with query parameters set; a string that is not a URL is returned as is, for the guard to refuse. */
const withParameters = (url: string, parameters: Record<string, string | undefined>): string => {
    try {
        const parsed = new URL(url);

        for (const [name, value] of Object.entries(parameters)) {
            if (value !== undefined) {
                parsed.searchParams.set(name, value);
            }
        }

        return parsed.toString();
    } catch {
        return url;
    }
};

const parseJson = (text: string): Record<string, unknown> | undefined => {
    try {
        const parsed: unknown = JSON.parse(text);

        return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : undefined;
    } catch {
        return undefined;
    }
};

/** A destination that is a URL (the scheme is case-insensitive), as opposed to a channel id. */
const SECURE_URL = /^https:\/\//iu;

const SLACK_GONE = new Set(["account_inactive", "channel_not_found", "is_archived", "team_disabled"]);
const SLACK_UNAVAILABLE = new Set(["fatal_error", "internal_error", "ratelimited", "request_timeout", "service_unavailable"]);

/** Slack's own escaping: the three characters its message syntax is made of, so none of it is read out of text. */
const escapeSlack = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const slackRequest = (config: NonNullable<ChatConfig["slack"]>, to: string, payload: LunoraChatPayload): ChatRequest => {
    const threadTs = payload.threadId === undefined ? {} : { thread_ts: payload.threadId };
    const blocks = payload.blocks === undefined ? {} : { blocks: payload.blocks };
    const text = payload.plainText === true ? escapeSlack(payload.text) : payload.text;

    if (SECURE_URL.test(to)) {
        return { body: { text, ...blocks, ...threadTs }, policy: { allowedHosts: config.allowedHosts }, url: to };
    }

    // `to` stays out of the message: a value that is not an https URL can still be a mistyped webhook URL, a credential.
    // `Array.isArray`, because an `(env) => config` factory is not validated and a string's `includes` matches a substring.
    if (to !== config.to && !(Array.isArray(config.channels) && config.channels.includes(to))) {
        throw new DestinationError(
            "rejected",
            "@lunora/notify: a Slack destination that is not an https webhook URL must be a channel id listed in the slack chat config's `channels`",
        );
    }

    if (config.token === undefined) {
        throw new DestinationError("rejected", "@lunora/notify: a Slack channel id needs a bot `token` in the slack chat config; pass a webhook URL otherwise");
    }

    return {
        body: { channel: to, text, ...blocks, ...threadTs },
        headers: { authorization: `Bearer ${config.token}` },
        // The Web API is one fixed host, so the guard has nothing to learn about it.
        policy: { allowedHosts: ["slack.com"] },
        url: "https://slack.com/api/chat.postMessage",
        verify: ({ body }) => {
            const answer = parseJson(body);

            if (answer?.ok === true) {
                return;
            }

            const code = typeof answer?.error === "string" ? answer.error : "unknown_error";
            let reason: DestinationError["reason"] = "rejected";

            if (SLACK_GONE.has(code)) {
                reason = "gone";
            } else if (SLACK_UNAVAILABLE.has(code)) {
                reason = "unavailable";
            }

            throw new DestinationError(reason, `@lunora/notify: Slack refused the message (${code})`);
        },
    };
};

/** Teams wants its message envelope; an Adaptive Card passed as `blocks` is wrapped, an envelope or a legacy MessageCard is sent as is. */
const TEAMS_ENVELOPES = new Set(["message", "MessageCard"]);

const teamsBody = (payload: LunoraChatPayload): unknown => {
    const { blocks } = payload;

    if (typeof blocks === "object" && blocks !== null && TEAMS_ENVELOPES.has((blocks as { type?: unknown }).type as string)) {
        return blocks;
    }

    const card =
        typeof blocks === "object" && blocks !== null && (blocks as { type?: unknown }).type === "AdaptiveCard"
            ? blocks
            : {
                  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- the schema id is a fixed identifier Adaptive Cards require, never requested
                  $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
                  body: [{ text: payload.text, type: "TextBlock", wrap: true }],
                  type: "AdaptiveCard",
                  version: "1.2",
              };

    return { attachments: [{ content: card, contentType: "application/vnd.microsoft.card.adaptive", contentUrl: null }], type: "message" };
};

const TELEGRAM_GONE = /chat not found|bot was blocked|bot was kicked|user is deactivated|group chat was deleted/iu;

const telegramRequest = (config: NonNullable<ChatConfig["telegram"]>, to: string, payload: LunoraChatPayload): ChatRequest => {
    return {
        body: {
            chat_id: to,
            text: payload.text,
            ...(config.parseMode === undefined || payload.plainText === true ? {} : { parse_mode: config.parseMode }),
            ...(payload.threadId === undefined ? {} : { message_thread_id: Number(payload.threadId) }),
            ...(payload.blocks === undefined ? {} : { reply_markup: payload.blocks }),
        },
        onFailure: ({ body, status }) => {
            const description = parseJson(body)?.description;
            const text = typeof description === "string" ? description : "";

            // A 404 is Telegram not knowing the bot URL (an unset or wrong token), which is the configuration's fault for every chat, not one chat gone.
            if (status === 404) {
                return new DestinationError("rejected", "@lunora/notify: Telegram refused the bot token (HTTP 404)");
            }

            // Telegram answers a blocked bot with 403 and a missing chat with 400; both mean this chat will not take a message again.
            if (status === 403 || TELEGRAM_GONE.test(text)) {
                return new DestinationError(
                    "gone",
                    `@lunora/notify: Telegram will not deliver to this chat (${text === "" ? `HTTP ${String(status)}` : text})`,
                );
            }

            return undefined;
        },
        // The token is in the URL path, so the host is fixed and the URL never leaves this function.
        policy: { allowedHosts: ["api.telegram.org"] },
        url: `https://api.telegram.org/bot${config.botToken}/sendMessage`,
    };
};

const buildRequest = (config: ChatConfig, target: ChatTarget, payload: LunoraChatPayload): ChatRequest => {
    const { provider, to } = target;

    switch (provider) {
        case "discord": {
            return {
                body: {
                    content: payload.text,
                    // An empty `parse` list is Discord's documented way to ping nobody, so an @everyone or a <@id> in the text is only text (a masked link still renders: there is no switch for it).
                    ...(payload.plainText === true ? { allowed_mentions: { parse: [] } } : {}),
                    ...(payload.blocks === undefined ? {} : { embeds: Array.isArray(payload.blocks) ? payload.blocks : [payload.blocks] }),
                },
                policy: { allowedHosts: config.discord?.allowedHosts },
                // `wait=true` makes Discord answer with the created message, and an error for a bad one, instead of a bare 204.
                url: withParameters(to, { thread_id: payload.threadId, wait: "true" }),
            };
        }

        case "googlechat": {
            return {
                body: {
                    text: payload.text,
                    ...(payload.blocks === undefined ? {} : { cardsV2: payload.blocks }),
                    ...(payload.threadId === undefined ? {} : { thread: { threadKey: payload.threadId } }),
                },
                headers: { "content-type": "application/json; charset=UTF-8" },
                policy: { allowedHosts: config.googlechat?.allowedHosts },
                // eslint-disable-next-line no-secrets/no-secrets -- a Google Chat API enum value, not a secret
                url: payload.threadId === undefined ? to : withParameters(to, { messageReplyOption: "REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD" }),
            };
        }

        case "msteams": {
            return {
                body: teamsBody(payload),
                policy: { allowedHosts: config.msteams?.allowedHosts },
                url: to,
                // An Office 365 connector can answer HTTP 200 with the delivery error as its body (a throttled or oversized card).
                verify: ({ body }) => {
                    if (body.startsWith("Webhook message delivery failed")) {
                        throw new DestinationError(
                            TEAMS_UNAVAILABLE.test(body) ? "unavailable" : "rejected",
                            "@lunora/notify: Teams did not deliver the message",
                        );
                    }
                },
            };
        }

        case "slack": {
            return slackRequest(config.slack ?? {}, to, payload);
        }

        case "telegram": {
            return telegramRequest(config.telegram as NonNullable<ChatConfig["telegram"]>, to, payload);
        }

        default: {
            throw new DestinationError("rejected", `@lunora/notify: unknown chat service "${String(provider)}"`);
        }
    }
};

/** The id the engine reports for every chat send. */
const CHAT_PROVIDER_ID = "lunora-chat";

/**
 * The circuit-breaker key of one chat send: the service plus the destination, so one tenant's dead webhook
 * does not shed another's. Hashed, because a destination URL is a credential and a key is printed. `undefined`
 * when the send cannot be resolved; the send itself then fails on its own terms.
 */
const chatBreakerKey = (config: ChatConfig, payload: LunoraChatPayload): string | undefined => {
    try {
        const { provider, to } = resolveChatTarget(config, payload);

        return `${CHAT_PROVIDER_ID}:${provider}:${payload.breakerKey === undefined ? destinationIdentity(to) : destinationHash(`key:${payload.breakerKey}`)}`;
    } catch {
        return undefined;
    }
};

/**
 * The chat {@link Provider}: every service on one `fetch` of ours, because the guard has to own the request.
 * The engine's own chat providers follow redirects, read the whole response and retry inside themselves, none of
 * which can be switched off from outside, so a guard wrapped around them would guard only the first hop.
 *
 * It answers with a failed `Result` rather than throwing, so the middleware above it sees the
 * {@link DestinationError} itself and not a message.
 */
const chatProvider = (config: ChatConfig): Provider<unknown, ChatPayload> => {
    return {
        channel: "chat",
        id: CHAT_PROVIDER_ID,
        initialize: async () => {},
        isAvailable: () => configured(config).length > 0,
        send: async (payload) => {
            try {
                const sent = payload as LunoraChatPayload;
                const target = resolveChatTarget(config, sent);
                const request = buildRequest(config, target, sent);
                const response = await guardedRequest(
                    {
                        body: serialiseBody(request.body),
                        headers: { "content-type": "application/json", ...request.headers },
                        method: "POST",
                        policy: { ...request.policy, maxResponseBytes: config.maxResponseBytes, timeoutMs: config.timeoutMs },
                        signal: sent.signal,
                        url: request.url,
                    },
                    request.onFailure,
                );

                request.verify?.(response);

                return {
                    data: {
                        channel: "chat",
                        messageId: crypto.randomUUID(),
                        provider: target.provider,
                        response: { status: response.status },
                        sent: true,
                        timestamp: new Date(),
                    },
                    success: true,
                };
            } catch (error) {
                return { error, success: false };
            }
        },
    };
};

export type { ChatConfig, ChatProviderName, ChatWebhookConfig, LunoraChatPayload, SlackChatConfig, TelegramChatConfig };
export { CHAT_PROVIDER_ID, chatBreakerKey, chatProvider };
