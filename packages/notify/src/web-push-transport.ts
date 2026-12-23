import type { NotificationResult, Provider, PushPayload, RecipientResult, Result } from "@visulima/notification";
import { NotificationError, RequiredOptionError } from "@visulima/notification";
import type { PushSubscriptionLike, WebPushConfig } from "@visulima/notification/providers/web-push";

import { fromBase64Url, toBase64Url } from "../../../shared/base64";
import { readCapped } from "../../../shared/read-capped";

const PROVIDER_ID = "web-push";

/** RFC 8030's longest retention a push service is asked for when neither the config nor the message sets one: 28 days. */
const DEFAULT_TTL_SECONDS = 2_419_200;

const DEFAULT_TIMEOUT_MS = 30_000;

/** RFC 8292 caps a VAPID token at 24 hours; half of that leaves room for clock skew at the push service. */
const VAPID_TOKEN_LIFETIME_SECONDS = 12 * 60 * 60;

/** The aes128gcm record size. A Web Push message is a single record, so this only has to exceed the payload. */
const RECORD_SIZE = 4096;

/**
 * The most of a refused response's body kept in its failure text. The text is stored on the subscription
 * row as `lastError`, so a push service (or whoever answers at the registered endpoint) must not be able
 * to make it arbitrarily large.
 */
const MAX_ERROR_BODY_BYTES = 4096;

const encoder = new TextEncoder();

const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
    const out = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
    let offset = 0;

    for (const part of parts) {
        out.set(part, offset);
        offset += part.byteLength;
    }

    return out;
};

const hkdf = async (
    salt: Uint8Array<ArrayBuffer>,
    ikm: Uint8Array<ArrayBuffer>,
    info: Uint8Array<ArrayBuffer>,
    length: number,
): Promise<Uint8Array<ArrayBuffer>> => {
    const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);

    return new Uint8Array(await crypto.subtle.deriveBits({ hash: "SHA-256", info, name: "HKDF", salt }, key, length * 8));
};

/** A P-256 private scalar plus its uncompressed public point, as the JWK Web Crypto imports. */
const p256Jwk = (privateKey: string, publicPoint: Uint8Array): JsonWebKey => {
    return {
        crv: "P-256",
        d: privateKey,
        ext: true,
        kty: "EC",
        x: toBase64Url(publicPoint.slice(1, 33)),
        y: toBase64Url(publicPoint.slice(33, 65)),
    };
};

/** The application server's ephemeral ECDH key pair for one message: the private key and its uncompressed public point. */
interface ServerKeys {
    privateKey: CryptoKey;
    publicKey: Uint8Array<ArrayBuffer>;
}

/** What {@link encryptPayload} needs that a real send generates: only a test supplies them, to reproduce RFC 8291's example. */
interface EncryptionInputs {
    salt?: Uint8Array<ArrayBuffer>;
    serverKeys?: ServerKeys;
}

const freshServerKeys = async (): Promise<ServerKeys> => {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);

    return { privateKey: pair.privateKey, publicKey: new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)) };
};

/**
 * Encrypt `plaintext` for `subscription` as RFC 8291 specifies (aes128gcm, one record): the header
 * (salt, record size, the server's public key) followed by the ciphertext.
 */
const encryptPayload = async (
    subscription: PushSubscriptionLike,
    plaintext: Uint8Array<ArrayBuffer>,
    inputs: EncryptionInputs = {},
): Promise<Uint8Array<ArrayBuffer>> => {
    const userAgentPublic = fromBase64Url(subscription.keys.p256dh) as Uint8Array<ArrayBuffer>;
    const authSecret = fromBase64Url(subscription.keys.auth) as Uint8Array<ArrayBuffer>;
    const salt = inputs.salt ?? crypto.getRandomValues(new Uint8Array(16));
    const server = inputs.serverKeys ?? (await freshServerKeys());

    const userAgentKey = await crypto.subtle.importKey("raw", userAgentPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: userAgentKey }, server.privateKey, 256));

    const keyInfo = concat(encoder.encode("WebPush: info\0"), userAgentPublic, server.publicKey);
    const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
    const contentKey = await hkdf(salt, ikm, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
    const nonce = await hkdf(salt, ikm, encoder.encode("Content-Encoding: nonce\0"), 12);

    const aesKey = await crypto.subtle.importKey("raw", contentKey, { name: "AES-GCM" }, false, ["encrypt"]);
    // 0x02 is the padding delimiter of the last (here: only) record.
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ iv: nonce, name: "AES-GCM" }, aesKey, concat(plaintext, new Uint8Array([2]))));

    const recordSize = new Uint8Array(4);

    new DataView(recordSize.buffer).setUint32(0, RECORD_SIZE);

    return concat(salt, recordSize, new Uint8Array([server.publicKey.byteLength]), server.publicKey, ciphertext);
};

/** A VAPID token (RFC 8292): an ES256 JWT for the push service's origin. */
const vapidToken = async (audience: string, subject: string, signingKey: CryptoKey): Promise<string> => {
    const header = toBase64Url(encoder.encode(JSON.stringify({ alg: "ES256", typ: "JWT" })));
    const claims = toBase64Url(
        encoder.encode(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + VAPID_TOKEN_LIFETIME_SECONDS, sub: subject })),
    );
    // Web Crypto's ECDSA signature is already the raw r||s form JWS wants.
    const signature = new Uint8Array(await crypto.subtle.sign({ hash: "SHA-256", name: "ECDSA" }, signingKey, encoder.encode(`${header}.${claims}`)));

    return `${header}.${claims}.${toBase64Url(signature)}`;
};

const parseSubscription = (target: unknown): PushSubscriptionLike | undefined => {
    let parsed: unknown = target;

    if (typeof target === "string") {
        try {
            parsed = JSON.parse(target);
        } catch {
            return undefined;
        }
    }

    const candidate = parsed as Partial<PushSubscriptionLike> | null | undefined;

    if (typeof candidate?.endpoint !== "string" || typeof candidate.keys?.p256dh !== "string" || typeof candidate.keys.auth !== "string") {
        return undefined;
    }

    return candidate as PushSubscriptionLike;
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : "Request failed");

const JSON_START = /^\s*[["{]/u;

/**
 * A refused response's body as it appears in the failure text: plain text is kept, a JSON body is dropped
 * (only a JSON string survives). Stored `lastError` rows and the gone/retry classifiers read this format.
 * A body cut off at the cap no longer parses, so one that starts like JSON is dropped without parsing.
 */
const errorBodyText = (text: string, overflowed: boolean): string => {
    if (overflowed && JSON_START.test(text)) {
        return "";
    }

    try {
        const parsed: unknown = JSON.parse(text);

        return typeof parsed === "string" ? parsed : "";
    } catch {
        return text;
    }
};

/** The failure text of a redirect. It names only the status: the target and the body are the endpoint's to choose, and the text is stored. */
const redirectFailure = (status: number): string => `HTTP ${String(status)}: the push endpoint answered with a redirect; redirects are not followed`;

// Anchored to the start, after the engine's bracketed prefixes, so a response body echoed into another failure cannot forge it.
const REDIRECT_FAILURE = /^(?:\[[^\]]*\]\s*)*HTTP 3\d\d: the push endpoint answered with a redirect; redirects are not followed/u;

/** Whether a failure is a refused redirect. The endpoint answers the same way on a retry, so none is spent on it. */
const isWebPushRedirectFailure = (message: string): boolean => REDIRECT_FAILURE.test(message);

/** The outcome of one POST, read without following a redirect and with the body read only up to a cap. */
const deliver = async (
    subscription: PushSubscriptionLike,
    body: Uint8Array<ArrayBuffer>,
    headers: Record<string, string>,
    timeoutMs: number,
    fetchImpl: typeof fetch,
): Promise<{ error?: string }> => {
    const signal = AbortSignal.timeout(timeoutMs);
    let response: Response;

    try {
        // A followed redirect would re-send this POST, VAPID token included, to a URL that never went through the
        // register-time check or the router's send-time DNS check.
        response = await fetchImpl(subscription.endpoint, { body, headers, method: "POST", redirect: "manual", signal });
    } catch (error) {
        return { error: messageOf(error) };
    }

    if (response.ok) {
        await response.body?.cancel();

        return {};
    }

    if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();

        return { error: redirectFailure(response.status) };
    }

    const { status } = response;

    if (status === 404 || status === 410) {
        await response.body?.cancel();

        return { error: `Subscription gone (HTTP ${String(status)}) — remove this subscription` };
    }

    let text = "";
    let overflowed = false;

    try {
        ({ overflowed, text } = await readCapped(response.body, MAX_ERROR_BODY_BYTES, signal));
    } catch {
        // The status is the verdict; an unreadable body only shortens the message.
    }

    return { error: `HTTP ${String(status)}: ${errorBodyText(text, overflowed)}`.trim() };
};

interface WebPushTransportOptions {
    /** Injected for tests; defaults to the global `fetch`. */
    fetch?: typeof fetch;
}

/**
 * An edge-safe Web Push transport (VAPID, RFC 8292; aes128gcm, RFC 8291). It replaces
 * `@visulima/notification`'s web-push provider, which POSTs with `fetch`'s default redirect
 * handling and counts any status below 400 as delivered. The endpoint is client-supplied, so
 * here a redirect is refused and reported as a failure.
 *
 * One POST per target per send: the engine's retry middleware owns retries.
 */
const createWebPushTransport = (config: WebPushConfig, options: WebPushTransportOptions = {}): Provider<unknown, PushPayload> => {
    const defaultTtl = config.ttl ?? DEFAULT_TTL_SECONDS;
    const defaultUrgency = config.urgency ?? "normal";
    const timeoutMs = config.timeout ?? DEFAULT_TIMEOUT_MS;
    const configured = (): boolean => Boolean(config.vapidPublicKey && config.vapidPrivateKey && config.vapidSubject);

    // At construction, so a config with an empty VAPID field fails once and loudly instead of on every send.
    if (!configured()) {
        throw new RequiredOptionError(PROVIDER_ID, ["vapidPublicKey", "vapidPrivateKey", "vapidSubject"]);
    }

    const sendOne = async (target: unknown, payload: PushPayload, signingKey: CryptoKey): Promise<RecipientResult> => {
        const subscription = parseSubscription(target);
        // The receipt names the target as given; a subscription object is named by its JSON form.
        const id = typeof target === "string" ? target : JSON.stringify(target);

        if (subscription === undefined) {
            return { error: "Invalid push subscription (expected { endpoint, keys: { p256dh, auth } })", id, status: "failed" };
        }

        try {
            const { origin } = new URL(subscription.endpoint);
            const token = await vapidToken(origin, config.vapidSubject, signingKey);
            const message = JSON.stringify({ badge: payload.badge, body: payload.body, data: payload.data, image: payload.imageUrl, title: payload.title });
            const body = await encryptPayload(subscription, encoder.encode(message));

            const { error } = await deliver(
                subscription,
                body,
                {
                    Authorization: `vapid t=${token},k=${config.vapidPublicKey}`,
                    "Content-Encoding": "aes128gcm",
                    "Content-Type": "application/octet-stream",
                    TTL: String(payload.ttl ?? defaultTtl),
                    Urgency: payload.urgency ?? defaultUrgency,
                },
                timeoutMs,
                options.fetch ?? fetch,
            );

            return error === undefined ? { id, messageId: `${PROVIDER_ID}-${crypto.randomUUID()}`, status: "sent" } : { error, id, status: "failed" };
        } catch (error) {
            // A malformed endpoint URL or subscription key is this target's fault; the other targets are still sent.
            return { error: messageOf(error), id, status: "failed" };
        }
    };

    return {
        channel: "push",
        features: { batchSending: false, media: false, richContent: true },
        id: PROVIDER_ID,
        initialize: () => {},
        isAvailable: configured,
        options: config,
        send: async (payload): Promise<Result<NotificationResult>> => {
            const ttl = payload.ttl ?? defaultTtl;

            if (!Number.isInteger(ttl) || ttl < 0) {
                return {
                    error: new NotificationError(PROVIDER_ID, `Invalid ttl: expected a non-negative integer number of seconds, got ${String(ttl)}`),
                    success: false,
                };
            }

            let signingKey: CryptoKey;

            try {
                signingKey = await crypto.subtle.importKey(
                    "jwk",
                    { ...p256Jwk(config.vapidPrivateKey, fromBase64Url(config.vapidPublicKey)), key_ops: ["sign"] },
                    { name: "ECDSA", namedCurve: "P-256" },
                    false,
                    ["sign"],
                );
            } catch (error) {
                return { error: new NotificationError(PROVIDER_ID, `VAPID keys are not usable: ${messageOf(error)}`), success: false };
            }

            const targets: unknown[] = Array.isArray(payload.to) ? payload.to : [payload.to];
            const recipients: RecipientResult[] = [];

            for (const target of targets) {
                // eslint-disable-next-line no-await-in-loop -- one POST at a time per send, as the engine's per-target receipts expect
                recipients.push(await sendOne(target, payload, signingKey));
            }

            const sent = recipients.find((recipient) => recipient.status === "sent");

            if (sent === undefined) {
                // The engine retries the group by this one error. A refused redirect is never worth a retry, so it is
                // reported only when no other failure (one a retry might fix) is there to report instead.
                const failures = recipients.filter((recipient) => recipient.status === "failed");
                const chosen = failures.find((recipient) => !isWebPushRedirectFailure(recipient.error ?? "")) ?? failures[0];

                return { error: new NotificationError(PROVIDER_ID, chosen?.error ?? "All recipients failed"), success: false };
            }

            return {
                data: { channel: "push", messageId: sent.messageId ?? "", provider: PROVIDER_ID, recipients, sent: true, timestamp: new Date() },
                success: true,
            };
        },
        validateCredentials: configured,
    };
};

export type { EncryptionInputs, ServerKeys, WebPushTransportOptions };
export { createWebPushTransport, encryptPayload, isWebPushRedirectFailure, p256Jwk };
