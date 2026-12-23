import { deriveShapeCheckpointKey, shapeCheckpointScope, signCheckpointFor } from "@lunora/shard-engine";

/** Env secret a test shard is built with, so a test can sign a checkpoint the shard will accept. */
const SHAPE_TEST_SECRET = "shape-checkpoint-test-secret";

/** The env a test shard takes so it signs and verifies checkpoints under {@link SHAPE_TEST_SECRET}. */
const shapeTestEnv = { LUNORA_RELAY_SECRET: SHAPE_TEST_SECRET };

interface SignedCheckpoint {
    args: Record<string, unknown>;
    cursor: number;
    effectiveWhere?: Record<string, unknown>;
    epoch: string;
    identity?: Record<string, unknown>;
    name: string;
    table: string;
    userId?: string;
}

/** The signature a shard under {@link SHAPE_TEST_SECRET} gives a checkpoint for the named subscriber and shape. */
const signCheckpoint = (checkpoint: SignedCheckpoint): string | undefined =>
    signCheckpointFor(
        deriveShapeCheckpointKey(SHAPE_TEST_SECRET),
        { identity: checkpoint.identity, userId: checkpoint.userId },
        shapeCheckpointScope(checkpoint.name, checkpoint.args, { effectiveWhere: checkpoint.effectiveWhere, table: checkpoint.table }),
        checkpoint.cursor,
        checkpoint.epoch,
    );

export type { SignedCheckpoint };
export { SHAPE_TEST_SECRET, shapeTestEnv, signCheckpoint };
