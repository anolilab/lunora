import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_RATE_LIMIT_RETRIES } from "../src/client-tuning";
import { FrameRetries, isUsableHint } from "../src/frame-retries";

describe(FrameRetries, () => {
    const gate = { closed: false };
    let retries: FrameRetries;

    beforeEach(() => {
        vi.useFakeTimers();
        gate.closed = false;
        retries = new FrameRetries(() => gate.closed);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("counts a refusal against the bound, and refuses to retry past it", () => {
        expect.assertions(2);

        const delays = Array.from({ length: MAX_RATE_LIMIT_RETRIES }, () => retries.take("sub_1", 250));

        expect(delays).toStrictEqual(Array.from<number>({ length: MAX_RATE_LIMIT_RETRIES }).fill(250));
        expect(retries.take("sub_1", 250)).toBeUndefined();
    });

    it("keeps a count per id", () => {
        expect.assertions(1);

        for (let used = 0; used < MAX_RATE_LIMIT_RETRIES; used += 1) {
            retries.take("sub_1", 250);
        }

        expect(retries.take("sub_2", 250)).toBe(250);
    });

    it("takes no retry for a hint a timer cannot use, or once closed, and does not count it", () => {
        expect.assertions(5);

        expect(retries.take("sub_1", undefined)).toBeUndefined();
        expect(retries.take("sub_1", -1)).toBeUndefined();
        expect(retries.take("sub_1", Number.NaN)).toBeUndefined();

        gate.closed = true;

        expect(retries.take("sub_1", 250)).toBeUndefined();

        gate.closed = false;

        // Nothing above spent a retry.
        expect(Array.from({ length: MAX_RATE_LIMIT_RETRIES }, () => retries.take("sub_1", 250)).every((delay) => delay === 250)).toBe(true);
    });

    it("forgets the count with the timer on cancel, and keeps it on clearTimer and when a timer fires", () => {
        expect.assertions(3);

        const send = vi.fn<() => void>();

        retries.take("sub_1", 250);
        retries.after("sub_1", 250, send);
        retries.clearTimer("sub_1");
        vi.advanceTimersByTime(1000);

        expect(send).not.toHaveBeenCalled();

        for (let used = 1; used < MAX_RATE_LIMIT_RETRIES; used += 1) {
            retries.take("sub_1", 250);
        }

        // The count survived `clearTimer`: this was the last retry, the next is refused.
        expect(retries.take("sub_1", 250)).toBeUndefined();

        retries.cancel("sub_1");

        expect(retries.take("sub_1", 250)).toBe(250);
    });

    it("sends once after the delay, and a later retry of the same id replaces the pending one", () => {
        expect.assertions(3);

        const first = vi.fn<() => void>();
        const second = vi.fn<() => void>();

        retries.after("sub_1", 100, first);
        retries.after("sub_1", 100, second);
        vi.advanceTimersByTime(100);

        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(1000);

        expect(second).toHaveBeenCalledTimes(1);
    });

    it("sends nothing once the client is closed, and clear drops every timer and count", () => {
        expect.assertions(3);

        const send = vi.fn<() => void>();

        retries.after("sub_1", 100, send);
        retries.after("sub_2", 100, send);
        retries.clear();
        vi.advanceTimersByTime(1000);

        expect(send).not.toHaveBeenCalled();

        retries.after("sub_3", 100, send);
        gate.closed = true;
        vi.advanceTimersByTime(100);

        expect(send).not.toHaveBeenCalled();

        gate.closed = false;

        for (let used = 0; used < MAX_RATE_LIMIT_RETRIES; used += 1) {
            retries.take("sub_1", 250);
        }

        retries.clear();

        expect(retries.take("sub_1", 250)).toBe(250);
    });

    it("resets only the count", () => {
        expect.assertions(2);

        const send = vi.fn<() => void>();

        for (let used = 0; used < MAX_RATE_LIMIT_RETRIES; used += 1) {
            retries.take("sub_1", 250);
        }

        retries.after("sub_1", 100, send);
        retries.resetCount("sub_1");
        vi.advanceTimersByTime(100);

        expect(send).toHaveBeenCalledTimes(1);
        expect(retries.take("sub_1", 250)).toBe(250);
    });
});

describe(isUsableHint, () => {
    it("accepts a finite, non-negative number and nothing else", () => {
        expect.assertions(6);

        expect(isUsableHint(0)).toBe(true);
        expect(isUsableHint(1500)).toBe(true);
        expect(isUsableHint(-1)).toBe(false);
        expect(isUsableHint(Number.POSITIVE_INFINITY)).toBe(false);
        expect(isUsableHint("1000")).toBe(false);
        expect(isUsableHint(undefined)).toBe(false);
    });
});
