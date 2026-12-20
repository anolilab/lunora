/**
 * The one outbound-webhook signature format, shared by `@lunora/notify` (ctx.notify.webhook) and
 * `@lunora/runtime` (the change-export webhook sink) so a receiver verifies both with the same code.
 *
 * The header value is `t=<unix seconds>,v1=<hex>`; `v1` is HMAC-SHA256 of `<t>.<body>` under the secret.
 * Like the other `shared/` helpers it is not a package: consumers import it by relative path and the
 * bundler inlines it, so it must stay zero-dependency (relative or built-in imports only).
 */

import { constantTimeEqual } from "./constant-time-equal";
import { signSiblingBody } from "./relay-signature";

const DEFAULT_TOLERANCE_SECONDS = 300;

// Digits only, and short enough to stay a safe integer: `Number("0x10")`, `"1e3"` and `" 5 "` would otherwise
// parse into a timestamp the sender never wrote.
const TIMESTAMP_PATTERN = /^\d{1,15}$/u;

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

    let timestamp: string | undefined;
    const signatures: string[] = [];

    for (const part of header.split(",")) {
        const separator = part.indexOf("=");

        if (separator !== -1) {
            const name = part.slice(0, separator).trim();
            const value = part.slice(separator + 1).trim();

            if (name === "t" && timestamp === undefined && TIMESTAMP_PATTERN.test(value)) {
                timestamp = value;
            } else if (name === "v1") {
                signatures.push(value.toLowerCase());
            }
        }
    }

    if (timestamp === undefined || signatures.length === 0) {
        return false;
    }

    if (Math.abs(now / 1000 - Number(timestamp)) > toleranceSeconds) {
        return false;
    }

    const expected = await signSiblingBody(secret, `${timestamp}.${body}`);

    // Every candidate is compared, so which one matched (or that none did) is not visible in the timing.
    return signatures.map((signature) => constantTimeEqual(signature, expected)).some(Boolean);
};

export type { VerifyWebhookSignatureOptions };
export { signWebhookBody, verifyWebhookSignature };
