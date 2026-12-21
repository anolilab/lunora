import { describe, expect, it } from "vitest";

import type { StreamingTextEvent } from "../../../shared/streaming-text";
import { createStreamingText } from "../../../shared/streaming-text";

const naive = (events: ReadonlyArray<StreamingTextEvent>, threadKey: string, assistantCount: number): string =>
    events.map((event) => (event.kind !== "progress" && event.threadKey === threadKey && event.turn >= assistantCount ? event.text : "")).join("");

const token = (index: number, turn = 3, threadKey = "t1"): StreamingTextEvent => {
    return { kind: "token", text: `tok${(index % 7).toString()} `, threadKey, turn };
};

/** A progress event shaped like a matching token, so only its `kind` keeps it out of the text. */
const progress = (threadKey: string, turn: number): StreamingTextEvent => {
    const event = { data: { step: 1 }, kind: "progress" as const, text: "progress ", threadKey, turn };

    return event;
};

interface History {
    assistantCount: number;
    events: StreamingTextEvent[];
    threadKey: string;
}

/** One step of a chat's stream history, picked by `roll`. */
const advance = (history: History, roll: number, step: number, sameThread: boolean): History => {
    const { assistantCount, events, threadKey } = history;

    if (roll < 0.02) {
        return { ...history, events: [] };
    }

    if (roll < 0.04) {
        return { ...history, threadKey: threadKey === "t1" ? "t2" : "t1" };
    }

    if (roll < 0.06) {
        // The in-flight turn persisted: its deltas fall away and the next turn streams.
        return { ...history, assistantCount: assistantCount + 1 };
    }

    if (roll < 0.08) {
        // A fresh stream at least as long as the folded one, sharing none of its events.
        return { ...history, events: Array.from({ length: events.length + 1 }, (_v, index) => token(step + index, assistantCount, threadKey)) };
    }

    if (roll < 0.12) {
        return { ...history, events: [...events, progress(threadKey, assistantCount)] };
    }

    if (roll < 0.14) {
        return { ...history, events: [...events, token(step, assistantCount - 1, threadKey)] };
    }

    if (roll < 0.16) {
        // The same array again: a re-render with no new chunk.
        return history;
    }

    return { ...history, events: [...events, token(step, assistantCount, sameThread ? threadKey : "other")] };
};

describe(createStreamingText, () => {
    it("equals joining every matching delta, through resets, thread switches, persisted turns and progress events", () => {
        expect.hasAssertions();

        const fold = createStreamingText();
        let seed = 1;
        const random = (): number => {
            seed = (seed * 16_807) % 2_147_483_647;

            return seed / 2_147_483_647;
        };
        let history: History = { assistantCount: 2, events: [], threadKey: "t1" };
        let nonEmpty = 0;

        for (let step = 0; step < 4000; step += 1) {
            history = advance(history, random(), step, random() < 0.9);

            const expected = naive(history.events, history.threadKey, history.assistantCount);

            expect(fold(history.events, history.threadKey, history.assistantCount)).toBe(expected);

            if (expected !== "") {
                nonEmpty += 1;
            }
        }

        // Most steps compare real text, so a missed reset cannot hide behind an empty string.
        expect(nonEmpty).toBeGreaterThan(2000);
    });

    it("starts over when the first or the last folded event is no longer where it was", () => {
        expect.hasAssertions();

        const [a, b, c, x, y] = [0, 1, 2, 3, 4].map((index) => token(index));
        const fold = createStreamingText();

        fold([a!, b!, c!], "t1", 2);

        expect(fold([x!, b!, c!], "t1", 2)).toBe(naive([x!, b!, c!], "t1", 2));

        fold([a!, b!, c!], "t1", 2);

        expect(fold([a!, y!, x!], "t1", 2)).toBe(naive([a!, y!, x!], "t1", 2));
    });

    it("reads only the events appended since the previous call", () => {
        expect.hasAssertions();

        const fold = createStreamingText();
        let reads = 0;
        const counted = (index: number): StreamingTextEvent => {
            const event = token(index);

            return new Proxy(event, {
                get(target, property) {
                    if (property === "kind") {
                        reads += 1;
                    }

                    return Reflect.get(target, property) as unknown;
                },
            });
        };
        let events: StreamingTextEvent[] = [];

        for (let index = 0; index < 200; index += 1) {
            events = [...events, counted(index)];
            fold(events, "t1", 2);
        }

        // One read of `kind` per event, not one per event per call.
        expect(reads).toBe(200);
    });
});
