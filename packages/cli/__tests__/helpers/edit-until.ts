import { vi } from "vitest";

/**
 * Applies `edit` until `milestone` is reached. A watcher opened a moment ago can miss a write made right after it: macOS starts
 * its file-system event stream asynchronously, so one write may land before the stream is live.
 */
const editUntil = async (milestone: Promise<void>, edit: () => void): Promise<void> => {
    let reached = false;

    const seen = milestone.then(() => {
        reached = true;

        return true;
    });

    await vi.waitFor(
        () => {
            if (!reached) {
                edit();

                throw new Error("the edit has not been seen yet");
            }
        },
        { interval: 250, timeout: 25_000 },
    );
    await seen;
};

export default editUntil;
