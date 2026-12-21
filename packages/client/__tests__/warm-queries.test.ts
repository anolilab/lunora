import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SubscriptionState } from "../src/subscription";
import { WarmQueries } from "../src/warm-queries";

const stateOf = (id: string, overrides: Partial<SubscriptionState> = {}): SubscriptionState => ({ id, ...overrides }) as SubscriptionState;

const newWarmQueries = (options: { closed?: () => boolean; defaultMs?: number; maxPerSocket?: number } = {}) => {
    const retire = vi.fn<(state: SubscriptionState) => void>();
    const changed = vi.fn<() => void>();
    const warm = new WarmQueries({
        changed,
        defaultMs: options.defaultMs ?? 0,
        isClosed: options.closed ?? (() => false),
        maxPerSocket: options.maxPerSocket ?? 8,
        retire,
    });

    return { changed, retire, warm };
};

describe("warmQueries window", () => {
    it("lengthens a window to the longest any consumer asked for, and never shortens it", () => {
        expect.assertions(3);

        const { warm } = newWarmQueries();
        const state = stateOf("sub_1");

        warm.extend(state, 100);
        warm.extend(state, 5000);
        warm.extend(state, 200);

        expect(state.keepWarmMs).toBe(5000);

        warm.extend(state, 0);

        expect(state.keepWarmMs).toBe(5000);

        // A window that is not a usable number holds nothing.
        warm.extend(state, Number.NaN);

        expect(state.keepWarmMs).toBe(5000);
    });

    it("counts a consumer that names no window as the client's own", () => {
        expect.assertions(2);

        const { warm } = newWarmQueries({ defaultMs: 30_000 });
        const state = stateOf("sub_1", { keepWarmMs: 0 });

        warm.extend(state, undefined);

        expect(state.keepWarmMs).toBe(30_000);

        warm.extend(state, 10);

        expect(state.keepWarmMs).toBe(30_000);
    });
});

describe("warmQueries release and retirement", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("keeps a subscription with a window warm, tells the sync status, and retires it when the window ends", () => {
        expect.assertions(5);

        const { changed, retire, warm } = newWarmQueries();
        const state = stateOf("sub_1", { keepWarmMs: 1000 });

        warm.release(state);

        expect(warm.has(state)).toBe(true);
        expect(changed).toHaveBeenCalledTimes(1);
        expect(retire).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1000);

        expect(retire).toHaveBeenCalledExactlyOnceWith(state);
        expect(warm.has(state)).toBe(false);
    });

    const never = (): boolean => false;
    const always = (): boolean => true;

    it.each<[string, Partial<SubscriptionState>, () => boolean]>([
        ["no window", { keepWarmMs: undefined }, never],
        ["a zero window", { keepWarmMs: 0 }, never],
        ["a refusal on it", { keepWarmMs: 1000, refusal: { message: "denied" } }, never],
        ["a closed client", { keepWarmMs: 1000 }, always],
    ])("retires at once, keeping nothing, with %s", (_label, overrides, closed) => {
        expect.assertions(3);

        const { changed, retire, warm } = newWarmQueries({ closed });
        const state = stateOf("sub_1", overrides);

        warm.release(state);

        expect(retire).toHaveBeenCalledExactlyOnceWith(state);
        expect(warm.has(state)).toBe(false);
        expect(changed).not.toHaveBeenCalled();
    });

    it("retires every warm entry and stops their timers", () => {
        expect.assertions(4);

        const { retire, warm } = newWarmQueries();
        const first = stateOf("sub_1", { keepWarmMs: 1000 });
        const second = stateOf("sub_2", { keepWarmMs: 2000 });

        warm.release(first);
        warm.release(second);
        warm.retireAll();

        expect(retire.mock.calls.map(([state]) => state)).toStrictEqual([first, second]);
        expect(warm.has(first)).toBe(false);

        vi.advanceTimersByTime(10_000);

        // Each was retired once, by `retireAll`, and its own timer did not retire it again.
        expect(retire).toHaveBeenCalledTimes(2);
        expect(warm.has(second)).toBe(false);
    });
});

describe("warmQueries preload ownership", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("drops what a preload opened and parked", () => {
        expect.assertions(3);

        const { retire, warm } = newWarmQueries();
        const state = stateOf("sub_1", { keepWarmMs: 5000 });

        warm.park(state);
        warm.adoptPreload(state);
        warm.cancelPreload(state);

        expect(warm.has(state)).toBe(false);
        expect(retire).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(10_000);

        expect(retire).toHaveBeenCalledTimes(1);
    });

    it("leaves what a consumer claimed since, and what was never a preload's", () => {
        expect.assertions(4);

        const { retire, warm } = newWarmQueries();
        const claimed = stateOf("sub_1", { keepWarmMs: 5000 });
        const foreign = stateOf("sub_2", { keepWarmMs: 5000 });

        warm.park(claimed);
        warm.adoptPreload(claimed);
        warm.claim(claimed);
        warm.cancelPreload(claimed);

        warm.park(foreign);
        warm.cancelPreload(foreign);

        expect(warm.has(claimed)).toBe(false);
        expect(retire).not.toHaveBeenCalled();
        expect(warm.has(foreign)).toBe(true);

        vi.advanceTimersByTime(5000);

        expect(retire).toHaveBeenCalledTimes(1);
    });
});
