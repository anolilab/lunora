import type { Provider, WebhookPayload } from "@visulima/notification";

import { constantTimeEqual } from "../../../shared/constant-time-equal";
import { signSiblingBody } from "../../../shared/relay-signature";
import { DestinationError, destinationHash, destinationIdentity, guardedRequest } from "./destination";

/** Outbound webhooks wired into `ctx.notify.webhook`. */
interface WebhookConfig {
    /**
     * Exact hostnames a webhook URL may use. Set, it is the only check on the host (it skips the
     * private-address and DNS checks, so it may name an internal service). Unset, the guard resolves the host
     * over DoH and refuses private, loopback, link-local and metadata addresses.
     */
    allowedHosts?: string[];
    /** Headers sent with every request. A send's own `headers` win. */
    headers?: Record<string, string>;
    /** Largest response body read from a destination, in bytes (default 65536). */
    maxResponseBytes?: number;
    /** HTTP method when a send names none (default POST). */
    method?: string;
    /** Names of the signature header, for sends that carry a `secret`. */
    signature?: {
        /** The whole header name. Wins over `prefix`. */
        header?: string;
        /** The middle of `x-<prefix>-signature` (default `lunora`). */
        prefix?: string;
    };
    /** Time allowed for one request, in ms (default 5000). */
    timeoutMs?: number;
    /** Default destination URL, used when a send names none. */
    url?: string;
}

/** An outbound webhook. */
interface LunoraWebhookPayload extends WebhookPayload {
    /** Names this destination's circuit breaker. Defaults to the destination URL's origin and path. */
    breakerKey?: string;

    /**
     * Signs this request: the `x-<prefix>-signature` header carries `t=<unix seconds>,v1=<hex>`, where `v1`
     * is HMAC-SHA256 of `<t>.<body>` under this secret. The receiver checks it with `verifyWebhookSignature`.
     */
    secret?: string;
}

/** The id the engine reports for every webhook send. */
const WEBHOOK_PROVIDER_ID = "lunora-webhook";

const DIGITS_PATTERN = /^\d+$/u;

/** The methods a webhook may use; `fetch` refuses the rest, and that refusal is the caller's, not the destination's. */
const WEBHOOK_METHODS = new Set(["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]);

const bodylessMethods = new Set(["GET", "HEAD"]);

/** Header names lowercased, so a send's `Content-Type` replaces the default `content-type` instead of joining it. */
const lowercaseKeys = (headers: Record<string, string> | undefined): Record<string, string> =>
    Object.fromEntries(Object.entries(headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]));

/** The `t=<ts>,v1=<hex>` value signing `body` at `timestamp` (unix seconds). */
const signWebhookBody = async (secret: string, body: string, timestamp: number): Promise<string> =>
    `t=${String(timestamp)},v1=${await signSiblingBody(secret, `${String(timestamp)}.${body}`)}`;

/** Options for {@link verifyWebhookSignature}. */
interface VerifyWebhookSignatureOptions {
    /** The current time in ms (default `Date.now()`); a test passes its own. */
    now?: number;
    /** How far the signed timestamp may be from now, either way, in seconds (default 300). */
    toleranceSeconds?: number;
}

/**
 * Check the signature header of a webhook that was sent with a `secret`. Pass the request body exactly as it
 * arrived: re-serialised JSON signs differently. A timestamp outside the tolerance is refused, so a captured
 * request cannot be replayed later. The comparison is constant-time, and a header carrying several `v1`
 * values (a secret being rotated) passes when any one matches.
 * @param secret the secret the sender signed with.
 * @param body the raw request body.
 * @param header the value of the signature header.
 */
const verifyWebhookSignature = async (
    secret: string,
    body: string,
    header: string | null | undefined,
    options: VerifyWebhookSignatureOptions = {},
): Promise<boolean> => {
    if (header === null || header === undefined) {
        return false;
    }

    let timestamp: number | undefined;
    const signatures: string[] = [];

    for (const part of header.split(",")) {
        const separator = part.indexOf("=");
        const name = part.slice(0, separator).trim();
        const value = part.slice(separator + 1).trim();

        if (name === "t" && timestamp === undefined && DIGITS_PATTERN.test(value)) {
            timestamp = Number(value);
        } else if (name === "v1") {
            signatures.push(value.toLowerCase());
        }
    }

    if (timestamp === undefined || signatures.length === 0) {
        return false;
    }

    if (Math.abs((options.now ?? Date.now()) / 1000 - timestamp) > (options.toleranceSeconds ?? 300)) {
        return false;
    }

    const expected = await signSiblingBody(secret, `${String(timestamp)}.${body}`);

    // Every candidate is compared, so which one matched (or that none did) is not visible in the timing.
    return signatures.map((signature) => constantTimeEqual(signature, expected)).some(Boolean);
};

const destinationOf = (config: WebhookConfig, payload: LunoraWebhookPayload): string | undefined => payload.url ?? config.url;

/**
 * The circuit-breaker key of one webhook send: the destination's origin and path, hashed (the URL is a
 * credential and a key is printed), or the caller's own `breakerKey`. `undefined` when the send names no
 * destination; the send itself then fails on its own terms.
 */
const webhookBreakerKey = (config: WebhookConfig, payload: LunoraWebhookPayload): string | undefined => {
    const url = destinationOf(config, payload);

    if (payload.breakerKey !== undefined) {
        return `${WEBHOOK_PROVIDER_ID}:${destinationHash(`key:${payload.breakerKey}`)}`;
    }

    return url === undefined ? undefined : `${WEBHOOK_PROVIDER_ID}:${destinationIdentity(url)}`;
};

const serialiseBody = (body: unknown): string => {
    if (typeof body === "string") {
        return body;
    }

    try {
        return JSON.stringify(body ?? null);
    } catch {
        // A BigInt or a cycle is the caller's data, not an outage: retrying it only opens the destination's circuit.
        throw new DestinationError("rejected", "@lunora/notify: the webhook body cannot be serialised to JSON");
    }
};

/**
 * The webhook {@link Provider}, on the same guarded `fetch` as chat (see `chatProvider` for why it is not the
 * engine's own). It answers with a failed `Result` rather than throwing.
 */
const webhookProvider = (config: WebhookConfig): Provider<unknown, WebhookPayload> => {
    const signatureHeader = (config.signature?.header ?? `x-${config.signature?.prefix ?? "lunora"}-signature`).toLowerCase();

    return {
        channel: "webhook",
        id: WEBHOOK_PROVIDER_ID,
        initialize: async () => {},
        isAvailable: () => true,
        send: async (payload) => {
            try {
                const sent = payload as LunoraWebhookPayload;
                const url = destinationOf(config, sent);

                if (url === undefined || url === "") {
                    throw new DestinationError("rejected", "@lunora/notify: the webhook send names no URL and no default `url` is configured");
                }

                const method = (sent.method ?? config.method ?? "POST").toUpperCase();

                if (!WEBHOOK_METHODS.has(method)) {
                    throw new DestinationError("rejected", `@lunora/notify: webhook method "${method}" is not supported`);
                }

                const body = serialiseBody(sent.body);
                // The signature covers the bytes that go out, so a GET or HEAD, which sends none, signs an empty body.
                const sentBody = bodylessMethods.has(method) ? undefined : body;
                const headers: Record<string, string> = {
                    "content-type": "application/json",
                    ...lowercaseKeys(config.headers),
                    ...lowercaseKeys(sent.headers),
                };

                if (sent.secret !== undefined && sent.secret !== "") {
                    headers[signatureHeader] = await signWebhookBody(sent.secret, sentBody ?? "", Math.floor(Date.now() / 1000));
                }

                const response = await guardedRequest({
                    body: sentBody,
                    headers,
                    method,
                    policy: { allowedHosts: config.allowedHosts, maxResponseBytes: config.maxResponseBytes, timeoutMs: config.timeoutMs },
                    url,
                });

                return {
                    data: { channel: "webhook", messageId: crypto.randomUUID(), response: { status: response.status }, sent: true, timestamp: new Date() },
                    success: true,
                };
            } catch (error) {
                return { error, success: false };
            }
        },
    };
};

export type { LunoraWebhookPayload, VerifyWebhookSignatureOptions, WebhookConfig };
export { verifyWebhookSignature, WEBHOOK_PROVIDER_ID, webhookBreakerKey, webhookProvider };
