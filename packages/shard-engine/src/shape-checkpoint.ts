/**
 * Signing and verifying the checkpoints a shape poke carries. The MAC itself lives in `shared/shape-checkpoint.ts`
 * (the shard and the relay tier both use it); this adds what only the engine can do: naming a resolved shape.
 */
import { stableWireKey } from "@lunora/wire";

import { toBase64Url } from "../../../shared/base64";
import { claimsFingerprint, sha256 } from "../../../shared/claims-fingerprint";
import { signShapeCheckpoint, verifyShapeCheckpoint } from "../../../shared/shape-checkpoint";
import type { ResolvedShape } from "./types";

/** Who a checkpoint is for: the verified claims of the socket it is sent to. */
interface CheckpointSubject {
    identity?: Record<string, unknown>;
    userId?: string;
}

/**
 * A digest of what a shape IS for one subscriber: its name, its args, and the table and predicate they resolved to
 * under that subscriber's identity. A checkpoint signed for one scope is refused for any other, so one tenant's
 * checkpoint cannot be replayed against another tenant's shape, nor against a differently-parameterised one.
 * @returns `undefined` when the predicate cannot be encoded stably; such a shape is never resumed
 */
const shapeCheckpointScope = (name: string, args: Record<string, unknown> | undefined, resolved: ResolvedShape): string | undefined => {
    try {
        // eslint-disable-next-line unicorn/no-null -- an absent predicate is a distinct scope ("unfiltered"); `null` encodes, `undefined` would collide with a nested absent field
        const predicate = stableWireKey(resolved.effectiveWhere ?? null);

        return toBase64Url(sha256(new TextEncoder().encode(JSON.stringify([name, stableWireKey(args ?? {}), resolved.table, predicate]))).subarray(0, 16));
    } catch {
        return undefined;
    }
};

/** The signature for the checkpoint `cursor` on `epoch`, or `undefined` when there is no key, scope or epoch to bind it to. */
const signCheckpointFor = (
    key: Uint8Array | undefined,
    subject: CheckpointSubject,
    scope: string | undefined,
    cursor: number,
    epoch: string | undefined,
): string | undefined =>
    key === undefined || scope === undefined || epoch === undefined
        ? undefined
        : signShapeCheckpoint(key, { claims: claimsFingerprint(subject.userId, subject.identity), cursor, epoch, scope });

/** Whether `supplied` is the signature this shard gives the checkpoint `cursor` on `epoch` for `subject` and `scope`. */
const verifyCheckpointFor = (
    key: Uint8Array | undefined,
    supplied: unknown,
    subject: CheckpointSubject,
    scope: string | undefined,
    cursor: number | undefined,
    epoch: string | undefined,
): boolean =>
    key !== undefined &&
    scope !== undefined &&
    epoch !== undefined &&
    cursor !== undefined &&
    verifyShapeCheckpoint(key, supplied, { claims: claimsFingerprint(subject.userId, subject.identity), cursor, epoch, scope });

export type { CheckpointSubject };
export { shapeCheckpointScope, signCheckpointFor, verifyCheckpointFor };

export { deriveShapeCheckpointKey } from "../../../shared/shape-checkpoint";
