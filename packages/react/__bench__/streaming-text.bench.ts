import { describe, test } from "vitest";

import type { StreamingTextEvent } from "../../../shared/streaming-text";
import { createStreamingText } from "../../../shared/streaming-text";

/**
 * The agent-chat surfaces' in-flight reply text (`streamingText`), as every adapter computes it: once per render,
 * from the stream's events so far. This streams an 8000-token reply one delta per render, with a progress event
 * every 50 deltas and one delta of another thread every 100, the way a tool-calling turn interleaves them.
 * Folding in only the events appended since the last render keeps the reply linear in its length. Re-joining
 * every event per render is quadratic, and at 8000 tokens hundreds of times slower.
 *
 * Measured on the shared fold rather than through `useAgentChat`: at this length React's own rendering costs
 * more than the fold does, which would bury the difference.
 */

const TOKENS = 8000;

const events: StreamingTextEvent[] = [];

for (let token = 0; token < TOKENS; token += 1) {
    events.push({ text: `tok${String(token % 7)} `, threadKey: "t1", turn: 0 });

    if (token % 50 === 49) {
        events.push({ kind: "progress" });
    }

    if (token % 100 === 99) {
        events.push({ text: "elsewhere ", threadKey: "t2", turn: 0 });
    }
}

describe("streamingText — 8000-token reply, one delta per render", () => {
    test("fold per render", async ({ bench }) => {
        await bench("fold per render", () => {
            const fold = createStreamingText();
            // The stream state grows by appending, so each render sees the same events plus the new ones.
            const visible: StreamingTextEvent[] = [];
            let text = "";

            for (const event of events) {
                visible.push(event);
                text = fold(visible, "t1", 0);
            }

            if (text.length !== TOKENS * 5) {
                throw new Error(`expected the whole reply, folded ${String(text.length)} chars`);
            }
        }).run();
    });
});
