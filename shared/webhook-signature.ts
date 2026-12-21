/**
 * The outbound-webhook signatures, shared by `@lunora/notify` (ctx.notify.webhook) and `@lunora/runtime` (the
 * change-export webhook sink). Both headers are `t=<unix seconds>,<scheme>=<hex>`, an HMAC-SHA256 under the secret:
 * `v1` (notify) covers `<t>.<body>`; `v2` (the export sink) also covers the delivery identity headers a receiver
 * deduplicates on, and is a different message, so neither verifier accepts the other's signature.
 * Like the other `shared/` helpers it is not a package: consumers import it by relative path and the
 * bundler inlines it, so it must stay zero-dependency (relative or built-in imports only).
 */

import { constantTimeEqual } from "./constant-time-equal";
import { signSiblingBody } from "./relay-signature";

const DEFAULT_TOLERANCE_SECONDS = 300;

// Digits only, and short enough to stay a safe integer: `Number("0x10")`, `"1e3"` and `" 5 "` would otherwise
// parse into a timestamp the sender never wrote.
const TIMESTAMP_PATTERN = /^\d{1,15}$/u;

/** The timestamp and every signature of the given scheme (`v1`, `v2`) in a `t=…,<scheme>=…` header, or `undefined` when it has none. */
const parseSignatureHeader = (header: string | null | undefined, scheme: "v1" | "v2"): { signatures: string[]; timestamp: string } | undefined => {
    if (header === null || header === undefined) {
        return undefined;
    }

    let timestamp: string | undefined;
    const signatures: string[] = [];

    for (const part of header.split(",")) {
        const separator = part.indexOf("=");

        if (separator !== -1) {
            const name = part.slice(0, separator).trim();
            const value = part.slice(separator + 1).trim();

            if (name === "t" && timestamp === undefined && TIMESTAMP_PATTERN.test(value)) {
                timestamp = value;
            } else if (name === scheme) {
                signatures.push(value.toLowerCase());
            }
        }
    }

    return timestamp === undefined || signatures.length === 0 ? undefined : { signatures, timestamp };
};

// Every candidate is compared, so which one matched (or that none did) is not visible in the timing.
const matchesAny = (candidates: ReadonlyArray<string>, expected: string): boolean =>
    candidates.map((signature) => constantTimeEqual(signature, expected)).some(Boolean);

/** The `t=<ts>,v1=<hex>` value signing `body` at `timestamp` (unix seconds). */
const signWebhookBody = async (secret: string, body: string, timestamp: number): Promise<string> =>
    `t=${String(timestamp)},v1=${await signSiblingBody(secret, `${String(timestamp)}.${body}`)}`;

/**
 * What a signed export delivery claims to be, in the headers it travels with. A receiver deduplicates on these, so they
 * are part of what is signed: a captured request replayed with a new delivery id or a larger cursor must not verify.
 * `filter` is `undefined` for an unfiltered sink and the empty string is a different, present value.
 */
interface WebhookDeliveryIdentity {
    cursor: string;
    deliveryId: string;
    filter: string | undefined;
    shard: string;
    sink: string;
}

/** The headers that carry a {@link WebhookDeliveryIdentity}, in the order they are signed. */
const DELIVERY_IDENTITY_HEADERS = {
    cursor: "x-lunora-cursor",
    deliveryId: "x-lunora-delivery-id",
    filter: "x-lunora-filter",
    shard: "x-lunora-shard",
    sink: "x-lunora-sink",
} as const;

/**
 * The exact bytes a delivery signature covers. A JSON array in a fixed order, so a `:` or `,` inside a shard key or table
 * name cannot make two identities spell the same text, and an absent filter (`undefined`, signed as JSON `null`) stays distinct from an empty one.
 * The leading label separates this message from the body-only `<t>.<body>` that `signWebhookBody` signs: one format's
 * signature never verifies as the other, and the two also use different scheme tags (`v2`, `v1`) in the header.
 */
const deliveryMessage = (timestamp: string, identity: WebhookDeliveryIdentity, body: string): string =>
    `lunora-delivery.v2.${timestamp}.${JSON.stringify([identity.sink, identity.shard, identity.cursor, identity.filter ?? null, identity.deliveryId])}.${body}`;

/** The `t=<ts>,v2=<hex>` value signing `body` together with the delivery identity at `timestamp` (unix seconds). */
const signWebhookDelivery = async (secret: string, body: string, identity: WebhookDeliveryIdentity, timestamp: number): Promise<string> =>
    `t=${String(timestamp)},v2=${await signSiblingBody(secret, deliveryMessage(String(timestamp), identity, body))}`;

/**
 * The headers of an outbound webhook: every layer is lowercased and a later layer replaces an earlier one. Header names are
 * case-insensitive, so a custom `X-Lunora-Signature` would otherwise sit beside the signing header and be merged into it by
 * `fetch`. A sender puts the headers a receiver relies on (the signature, the delivery identity) in the last layer, so no
 * custom header can replace or forge them.
 */
const mergeWebhookHeaders = (...layers: ReadonlyArray<Readonly<Record<string, string>> | undefined>): Record<string, string> =>
    Object.fromEntries(layers.flatMap((layer) => Object.entries(layer ?? {}).map(([name, value]) => [name.toLowerCase(), value])));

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
 * values (a secret being rotated) passes when any one matches. Malformed input resolves `false`; only a
 * misconfigured call (an empty `secret`, a negative or non-finite tolerance) throws.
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
    const { now = Date.now(), toleranceSeconds = DEFAULT_TOLERANCE_SECONDS } = options;

    if (secret.length === 0 || !Number.isFinite(toleranceSeconds) || toleranceSeconds < 0) {
        throw new TypeError("verifyWebhookSignature: `secret` must be non-empty and `toleranceSeconds` a non-negative number");
    }

    if (header === null || header === undefined) {
        return false;
    }

    const parsed = parseSignatureHeader(header, "v1");

    if (parsed === undefined || Math.abs(now / 1000 - Number(parsed.timestamp)) > toleranceSeconds) {
        return false;
    }

    return matchesAny(parsed.signatures, await signSiblingBody(secret, `${parsed.timestamp}.${body}`));
};

/** Reads one header out of a `Headers` or a plain record (names compared in lower case). */
type WebhookHeaderSource = Readonly<Record<string, string | string[] | undefined>> | { get: (name: string) => null | string };

const headerValue = (headers: WebhookHeaderSource, name: string): null | string => {
    if (typeof (headers as { get?: unknown }).get === "function") {
        return (headers as { get: (name: string) => null | string }).get(name);
    }

    for (const [key, value] of Object.entries(headers as Record<string, string | string[] | undefined>)) {
        if (key.toLowerCase() === name) {
            return typeof value === "string" ? value : (value?.[0] ?? null);
        }
    }

    return null;
};

/**
 * Check a delivery from the change-export webhook sink: the signature header, the raw body AND the identity headers it
 * arrived with (`x-lunora-sink`, `-shard`, `-cursor`, `-filter`, `-delivery-id`). A captured request replayed with a
 * different cursor or delivery id fails, so those headers are safe to deduplicate on. The timestamp tolerance, the
 * constant-time comparison and key rotation behave as in {@link verifyWebhookSignature}. A delivery signed by
 * `@lunora/notify`'s `ctx.notify.webhook` carries a `v1` signature and is refused here, and the reverse.
 * @param secret the secret the sink signed with.
 * @param body the raw request body.
 * @param headers the request's headers (a `Headers`, or a record).
 */
const verifyWebhookDelivery = async (
    secret: string,
    body: string,
    headers: WebhookHeaderSource,
    options: VerifyWebhookSignatureOptions = {},
): Promise<boolean> => {
    const { now = Date.now(), toleranceSeconds = DEFAULT_TOLERANCE_SECONDS } = options;

    if (secret.length === 0 || !Number.isFinite(toleranceSeconds) || toleranceSeconds < 0) {
        throw new TypeError("verifyWebhookDelivery: `secret` must be non-empty and `toleranceSeconds` a non-negative number");
    }

    const parsed = parseSignatureHeader(headerValue(headers, "x-lunora-signature"), "v2");
    const sink = headerValue(headers, DELIVERY_IDENTITY_HEADERS.sink);
    const shard = headerValue(headers, DELIVERY_IDENTITY_HEADERS.shard);
    const cursor = headerValue(headers, DELIVERY_IDENTITY_HEADERS.cursor);
    const deliveryId = headerValue(headers, DELIVERY_IDENTITY_HEADERS.deliveryId);

    // A delivery missing any identity header was not signed by the sink, which always sends all four.
    if (parsed === undefined || sink === null || shard === null || cursor === null || deliveryId === null) {
        return false;
    }

    if (Math.abs(now / 1000 - Number(parsed.timestamp)) > toleranceSeconds) {
        return false;
    }

    const identity: WebhookDeliveryIdentity = { cursor, deliveryId, filter: headerValue(headers, DELIVERY_IDENTITY_HEADERS.filter) ?? undefined, shard, sink };

    return matchesAny(parsed.signatures, await signSiblingBody(secret, deliveryMessage(parsed.timestamp, identity, body)));
};

export type { VerifyWebhookSignatureOptions, WebhookDeliveryIdentity, WebhookHeaderSource };
export { DELIVERY_IDENTITY_HEADERS, mergeWebhookHeaders, signWebhookBody, signWebhookDelivery, verifyWebhookDelivery, verifyWebhookSignature };
