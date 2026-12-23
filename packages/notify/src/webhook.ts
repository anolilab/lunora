import type { Provider, WebhookPayload } from "@visulima/notification";

import { mergeWebhookHeaders, signWebhookBody } from "../../../shared/webhook-signature";
import { DestinationError, destinationHash, destinationIdentity, guardedRequest, serialiseBody } from "./destination";

/** Outbound webhooks wired into `ctx.notify.webhook`. */
interface WebhookConfig {
    /**
     * Exact hostnames a webhook URL may use. Set, it is the only check on the host (it skips the
     * private-address and DNS checks, so it may name an internal service). Unset, the guard resolves the host
     * over DoH and refuses private, loopback, link-local and metadata addresses.
     */
    allowedHosts?: string[];

    /**
     * Credentials and other headers for the default `url`. They go only to a destination on that URL's origin
     * (scheme, host and port), so a send that names another host never carries them, and without a `url` they are
     * never sent. A send's own `headers` win.
     */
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
     * Leaves out the configured default `headers` even on the default `url`'s origin, so the request carries only
     * this send's own. For a destination that shares that origin but not its owner, such as another account's path on
     * the same hosted service.
     */
    omitDefaultHeaders?: boolean;

    /**
     * Signs this request: the `x-<prefix>-signature` header carries `t=<unix seconds>,v1=<hex>`, where `v1`
     * is HMAC-SHA256 of `<t>.<body>` under this secret. The receiver checks it with `verifyWebhookSignature`.
     */
    secret?: string;

    /**
     * Cancels the request when it aborts, so a caller that stopped waiting for this send cannot have it land later and send the
     * message again on its own retry. The send then fails as `rejected` and is neither retried nor counted by the circuit.
     */
    signal?: AbortSignal;
}

/** The id the engine reports for every webhook send. */
const WEBHOOK_PROVIDER_ID = "lunora-webhook";

/** The methods a webhook may use; `fetch` refuses the rest, and that refusal is the caller's, not the destination's. */
const WEBHOOK_METHODS = new Set(["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]);

const bodylessMethods = new Set(["GET", "HEAD"]);

const destinationOf = (config: WebhookConfig, payload: LunoraWebhookPayload): string | undefined => payload.url ?? config.url;

/** `url`'s origin, or `undefined` for a string that is not a URL (the guard refuses that one itself). */
const originOf = (url: string | undefined): string | undefined => (url === undefined ? undefined : URL.parse(url)?.origin);

/** The configured default `headers` when this send may carry them: they hold credentials for the default `url`'s origin only. */
const defaultHeadersFor = (
    config: WebhookConfig,
    defaultOrigin: string | undefined,
    sent: LunoraWebhookPayload,
    url: string,
): Record<string, string> | undefined =>
    sent.omitDefaultHeaders !== true && defaultOrigin !== undefined && originOf(url) === defaultOrigin ? config.headers : undefined;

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

/**
 * The webhook {@link Provider}, on the same guarded `fetch` as chat (see `chatProvider` for why it is not the
 * engine's own). It answers with a failed `Result` rather than throwing.
 */
const webhookProvider = (config: WebhookConfig): Provider<unknown, WebhookPayload> => {
    const signatureHeader = (config.signature?.header ?? `x-${config.signature?.prefix ?? "lunora"}-signature`).toLowerCase();
    const defaultOrigin = originOf(config.url);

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
                // An empty secret sends unsigned here; only the export sink treats it as a configuration error.
                const signature =
                    sent.secret !== undefined && sent.secret !== ""
                        ? { [signatureHeader]: await signWebhookBody(sent.secret, sentBody ?? "", Math.floor(Date.now() / 1000)) }
                        : undefined;
                const headers = mergeWebhookHeaders(
                    { "content-type": typeof sent.body === "string" ? "text/plain; charset=utf-8" : "application/json" },
                    defaultHeadersFor(config, defaultOrigin, sent, url),
                    sent.headers,
                    signature,
                );

                const response = await guardedRequest({
                    body: sentBody,
                    headers,
                    method,
                    policy: { allowedHosts: config.allowedHosts, maxResponseBytes: config.maxResponseBytes, timeoutMs: config.timeoutMs },
                    signal: sent.signal,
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

export type { LunoraWebhookPayload, WebhookConfig };
export type { VerifyWebhookSignatureOptions } from "../../../shared/webhook-signature";
export { verifyWebhookSignature } from "../../../shared/webhook-signature";
export { WEBHOOK_PROVIDER_ID, webhookBreakerKey, webhookProvider };
