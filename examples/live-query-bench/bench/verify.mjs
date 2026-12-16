// Pure checks behind the harness's delivery claims. They live apart from the benchmark scripts, which run on import, so
// the tests in verify.test.mjs can reach them.

import { signature } from "./workload.mjs";

/**
 * The version a delivered top-ten board names, or null when the board is no state of the first `latestSent` writes.
 * A null means the server showed a state no write sequence produces, which fails the run.
 * @param {Map<string, number[]>} versionsOf the versions per board signature
 * @param {Array<{ playerId: string, score: number }>} rows the delivered board
 * @param {number} latestSent the newest write sent
 * @returns {number | null} the newest matching version, or null
 */
export const versionOfBoard = (versionsOf, rows, latestSent) => {
    return versionsOf.get(signature(rows))?.find((candidate) => candidate <= latestSent) ?? null;
};

/**
 * Credits one cursor frame to a visitor's queue of flushed samples, oldest first. The frame names the newest sample it
 * holds, so that sample is delivered. Older samples still waiting were superseded before the observer saw them and are
 * marked coalesced. A sample the frame does not name is never credited.
 * @param {Array<{ seq: number, at: number }>} queue the visitor's flushed samples, oldest first, updated in place
 * @param {number} seq the newest sample the frame names
 * @param {number} at the time the frame arrived
 */
export const creditFrame = (queue, seq, at) => {
    while (queue.length > 0 && queue[0].seq < seq) {
        const superseded = queue.shift();

        superseded.coalesced = true;
    }

    if (queue.length > 0 && queue[0].seq === seq) {
        const named = queue.shift();

        named.deliveredAt = at;
    }
};
