import { LunoraError } from "@lunora/errors";

import { ConflictError } from "./transaction";

/** The rounds a `patchIf` runs when its caller names no `maxAttempts`. */
const DEFAULT_MAX_ATTEMPTS = 16;

/** What one round of `patchIf` decided. */
interface PatchIfOutcome {
    applied: boolean;
    doc: Record<string, unknown> | null;
}

/**
 * Run `round` until it decides, up to `maxAttempts` times, and report how many ran. A round reads the row, evaluates
 * `where` and writes; it answers `undefined` when another writer changed the row in between. Both stores run their
 * `patchIf` through this, so the limit, the count and the error are one contract.
 * @throws LunoraError `BAD_REQUEST` when `maxAttempts` is not a whole number of at least 1.
 * @throws ConflictError `occ`, carrying `attempts`, when every round lost the row.
 */
const runPatchIf = async (
    tableName: string,
    maxAttempts: number | undefined,
    round: () => Promise<PatchIfOutcome | undefined>,
): Promise<PatchIfOutcome & { attempts: number }> => {
    const limit = maxAttempts ?? DEFAULT_MAX_ATTEMPTS;

    if (!Number.isInteger(limit) || limit < 1) {
        throw new LunoraError("BAD_REQUEST", `ctx.db.patchIf: maxAttempts must be a whole number of at least 1, got ${String(limit)}`);
    }

    for (let attempts = 1; attempts <= limit; attempts += 1) {
        // eslint-disable-next-line no-await-in-loop -- each round re-reads the row the last one lost
        const outcome = await round();

        if (outcome !== undefined) {
            return { ...outcome, attempts };
        }
    }

    throw new ConflictError(
        `patchIf on "${tableName}" lost the row to a concurrent write on every attempt (${String(limit)}); retry the operation`,
        "occ",
        limit,
    );
};

export type { PatchIfOutcome };
export { runPatchIf };
