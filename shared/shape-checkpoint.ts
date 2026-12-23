/**
 * The shard's signature over a shape poke's checkpoint, which it checks before it resumes a `shape_subscribe` from one.
 *
 * A resume diffs `(checkpoint, cursor]` of the op log under the subscriber's predicate, and a diff names the keys that
 * left the shape since the checkpoint. A checkpoint the client chose therefore lets it ask about any retained range of
 * the log, and learn which rows were once in its scope and are gone, or (where a key's history was trimmed) a key it
 * never held. The shard signs every checkpoint it sends, binding it to the claims it was read under, the shape (name,
 * args and the predicate they resolved to), the changelog epoch and the cursor, and resumes only from a checkpoint that
 * verifies for the subscriber and shape asking. A client treats the signature as opaque and echoes it beside the
 * checkpoint; one that does not simply re-seeds.
 *
 * Synchronous on purpose, like {@link claimsFingerprint}: it runs where a poke is framed, on the frame path of a Durable
 * Object, so `crypto.subtle` (async) would let the next frame of the same socket run first.
 *
 * Zero-dependency (bundler-inlined), so the shard engine's relay tier and the shard sign and verify with one definition.
 */

import { toBase64Url } from "./base64";
import { sha256 } from "./claims-fingerprint";
import { constantTimeEqual } from "./constant-time-equal";

/**
 * Names the key's purpose. The signing key is derived from the deployment secret under this label, so the secret is
 * never used as a key directly and no other channel signed with it holds a value this key would accept. A change to the
 * signed fields bumps the version.
 */
const KEY_LABEL = "lunora/shape-checkpoint/v1";

const encoder = new TextEncoder();

/** HMAC-SHA256 (RFC 2104) over the synchronous digest. */
const hmacSha256 = (key: Uint8Array, message: Uint8Array): Uint8Array => {
    const block = key.length > 64 ? sha256(key) : key;
    const inner = new Uint8Array(64 + message.length);
    const outer = new Uint8Array(64 + 32);

    for (let index = 0; index < 64; index += 1) {
        const byte = block[index] ?? 0;

        inner[index] = byte ^ 0x36;
        outer[index] = byte ^ 0x5c;
    }

    inner.set(message, 64);
    outer.set(sha256(inner), 64);

    return sha256(outer);
};

/** What a signature is bound to. */
interface ShapeCheckpointClaim {
    /** {@link claimsFingerprint} of the socket the checkpoint is for. */
    claims: string;
    /** The `__cdc_log` cursor the shape's view reflects. */
    cursor: number;
    /** The changelog epoch the cursor belongs to; `undefined` when the frame names none. */
    epoch: string | undefined;
    /** Digest of the shape's name, args and resolved predicate (see `shapeScope`). */
    scope: string;
}

/** The signing key for `secret`: an HMAC output, so the signature never depends on `secret` being usable as a key itself. */
const deriveShapeCheckpointKey = (secret: string): Uint8Array => hmacSha256(encoder.encode(secret), encoder.encode(KEY_LABEL));

/**
 * The signature for `claim` under `key`.
 *
 * Fixed field order in a JSON array, so no value can be read as part of another: an epoch holding a delimiter cannot be
 * told apart from the field after it, and a signature for one claim is not valid for any other.
 * @returns 16 bytes of HMAC-SHA256, base64url
 */
const signShapeCheckpoint = (key: Uint8Array, claim: ShapeCheckpointClaim): string =>
    toBase64Url(
        hmacSha256(
            key,
            // eslint-disable-next-line unicorn/no-null -- a frame that names no epoch is signed as `null`, distinct from any epoch string
            encoder.encode(JSON.stringify([KEY_LABEL, claim.claims, claim.scope, claim.epoch ?? null, claim.cursor])),
        ).subarray(0, 16),
    );

/** Whether `supplied` is the signature `key` gives `claim`. Compared in constant time. */
const verifyShapeCheckpoint = (key: Uint8Array, supplied: unknown, claim: ShapeCheckpointClaim): boolean =>
    typeof supplied === "string" && supplied.length > 0 && constantTimeEqual(supplied, signShapeCheckpoint(key, claim));

export type { ShapeCheckpointClaim };
export { deriveShapeCheckpointKey, hmacSha256, signShapeCheckpoint, verifyShapeCheckpoint };
