/**
 * The Worker's signature over what a live topic keeps, which the shard checks before it replays anything.
 *
 * A subscribe's retention decides how much of a topic's history a connection is handed, so the shard must not take
 * it from a caller that could name its own: a browser reaches the Worker's control route, and a Worker that
 * predates the signature forwards the browser's fields. The Worker signs the retention it resolved from the stream's
 * declaration, and the shard refuses a subscribe whose signature does not match.
 *
 * Zero-dependency (bundler-inlined): `@lunora/runtime` signs and `@lunora/do` verifies, and neither may depend on the
 * other.
 */

import { constantTimeEqual } from "./constant-time-equal";
import type { ResolvedLiveRetention } from "./live-stream";
import { signSiblingBody } from "./relay-signature";

/** Header carrying the signature on a live subscribe's control request. */
export const LIVE_RETENTION_SIGNATURE_HEADER = "x-lunora-live-retention-sig";

/**
 * Names the key's purpose. The signing key is derived from the shared secret under this label, so the relay channel
 * (which signs frames with the secret itself) never holds a signature this key could be made to accept, or the
 * reverse. A change to the signed fields bumps the version.
 */
const KEY_LABEL = "lunora/live-retention/v1";

/** What a signature is bound to: the stream and topic it applies to, the connection and subscription that asked, and the retention. */
export interface LiveRetentionClaim {
    connectionId: string;
    /** The topic's retention, or `null` for a topic that keeps nothing. */
    retention: ResolvedLiveRetention | null;
    stream: string;
    subscriptionId: string;
    topic: string;
}

/**
 * Fixed field order in a JSON array, so no value can be read as part of another: a topic holding a delimiter cannot
 * be told apart from the field after it, and a signature for one claim is not valid for any other.
 */
const canonicalClaim = (claim: LiveRetentionClaim): string =>
    JSON.stringify([
        KEY_LABEL,
        claim.stream,
        claim.topic,
        claim.connectionId,
        claim.subscriptionId,
        // eslint-disable-next-line unicorn/no-null -- a topic that keeps nothing is signed as `null`, distinct from any pair of bounds
        claim.retention === null ? null : [claim.retention.maxAgeMs, claim.retention.maxMessages],
    ]);

/** The signature for `claim` under a key derived from `secret`, hex-encoded. */
export const signLiveRetention = async (secret: string, claim: LiveRetentionClaim): Promise<string> =>
    // The derived key is itself an HMAC output, so the signature never depends on `secret` being used as a key directly.
    signSiblingBody(await signSiblingBody(secret, KEY_LABEL), canonicalClaim(claim));

/** Whether `supplied` is the signature `secret` gives `claim`. Compared in constant time. */
export const verifyLiveRetention = async (secret: string, supplied: null | string | undefined, claim: LiveRetentionClaim): Promise<boolean> => {
    if (typeof supplied !== "string" || supplied.length === 0) {
        return false;
    }

    return constantTimeEqual(supplied, await signLiveRetention(secret, claim));
};
