import { array, assert as assertProperty, constantFrom, integer, property, record } from "fast-check";
import { describe, expect, it } from "vitest";

import { availableAt, enforcedCapacity, evaluate, refundAt } from "../src/algorithms";
import type { RateLimitConfig, RateLimitValue } from "../src/types";

/**
 * Model-based checks of a refund over random histories of charges and refunds. State
 * is carried from one step to the next exactly as a store would persist it: a charge
 * persists its `value` when admitted, a refund persists its result when it has one.
 * Time only moves forward, and no step reads a clock.
 */

const PERIOD = 1000;
const RATE = 5;

const CONFIGS: Record<string, RateLimitConfig> = {
    "fixed window": { kind: "fixed window", period: PERIOD, rate: RATE },
    "fixed window with rollover capacity": { capacity: 8, kind: "fixed window", period: PERIOD, rate: RATE },
    "sliding window": { kind: "sliding window", period: PERIOD, rate: RATE },
    "token bucket": { kind: "token bucket", period: PERIOD, rate: RATE },
    "token bucket with burst capacity": { capacity: 8, kind: "token bucket", period: PERIOD, rate: RATE },
};

const configArbitrary = constantFrom(...Object.values(CONFIGS));

type Step = { advance: number; count: number; refund: boolean };

const stepArbitrary = record({
    advance: integer({ max: 1500, min: 0 }),
    count: integer({ max: RATE, min: 1 }),
    refund: constantFrom(false, false, true),
});

const historyArbitrary = array(stepArbitrary, { maxLength: 60 });

/** Walk the history, calling `visit` with the state a step started from and the one it left; stop at the first `false`. */
const replay = (
    config: RateLimitConfig,
    steps: ReadonlyArray<Step>,
    visit: (step: Step & { after: RateLimitValue | undefined; before: RateLimitValue | undefined; now: number }) => boolean,
): boolean => {
    let state: RateLimitValue | undefined;
    let now = 0;

    for (const step of steps) {
        now += step.advance;

        const before = state;
        const next = step.refund
            ? refundAt(config, before, { count: step.count, now })
            : evaluate(config, before, { consume: true, count: step.count, now, reserve: false }).value;

        state = next ?? state;

        if (!visit({ ...step, after: state, before, now })) {
            return false;
        }
    }

    return true;
};

const available = (config: RateLimitConfig, state: RateLimitValue | undefined, now: number): number => availableAt(config, state, now).value;

describe("refund properties", () => {
    it("never leaves a limit with more available than its capacity", async () => {
        expect.assertions(1);

        const invariant = property(configArbitrary, historyArbitrary, (config, steps) =>
            // The stored figure itself, not only its projection: `availableAt` caps a token bucket at capacity and would hide an overshoot.
            replay(
                config,
                steps,
                ({ after, now }) => (after?.value ?? 0) <= enforcedCapacity(config) + 1e-9 && available(config, after, now) <= enforcedCapacity(config) + 1e-9,
            ),
        );

        await expect(assertProperty(invariant, { numRuns: 300 })).resolves.toBeUndefined();
    });

    it("never takes availability away", async () => {
        expect.assertions(1);

        const invariant = property(configArbitrary, historyArbitrary, (config, steps) =>
            replay(config, steps, ({ after, before, now, refund }) => !refund || available(config, after, now) >= available(config, before, now) - 1e-9),
        );

        await expect(assertProperty(invariant, { numRuns: 300 })).resolves.toBeUndefined();
    });

    it("lets through no more than the capacity in a window, however many units are charged and refunded", async () => {
        expect.assertions(1);

        const config = CONFIGS["fixed window"]!;
        // The units still charged in each window: what was admitted there, less what was refunded of it.
        const invariant = property(historyArbitrary, (steps) => {
            const net = new Map<number, number>();
            let now = 0;
            let state: RateLimitValue | undefined;

            for (const step of steps) {
                now += step.advance;

                const window = Math.floor(now / PERIOD);
                const held = net.get(window) ?? 0;

                if (step.refund) {
                    state = refundAt(config, state, { count: step.count, now }) ?? state;
                    net.set(window, held - Math.min(step.count, held));
                } else {
                    const result = evaluate(config, state, { consume: true, count: step.count, now, reserve: false });

                    state = result.value ?? state;
                    net.set(window, result.status.ok ? held + step.count : held);
                }

                // The model: everything admitted and not given back is exactly what is missing from the window.
                if (available(config, state, now) !== RATE - (net.get(window) ?? 0)) {
                    return false;
                }
            }

            return true;
        });

        await expect(assertProperty(invariant, { numRuns: 300 })).resolves.toBeUndefined();
    });

    it("restores what a charge took when it is refunded at the same time", async () => {
        expect.assertions(1);

        const invariant = property(
            configArbitrary,
            historyArbitrary,
            integer({ max: 1500, min: 0 }),
            integer({ max: RATE, min: 1 }),
            integer({ max: 3000, min: 0 }),
            (config, steps, advance, count, later) => {
                let state: RateLimitValue | undefined;
                let now = 0;

                for (const step of steps) {
                    now += step.advance;
                    state = evaluate(config, state, { consume: true, count: step.count, now, reserve: false }).value ?? state;
                }

                now += advance;

                const charged = evaluate(config, state, { consume: true, count, now, reserve: false });

                if (!charged.status.ok || charged.value === undefined) {
                    return true;
                }

                const restored = refundAt(config, charged.value, { count, now }) ?? charged.value;

                // Same figure now and at any later time: the state a store holds differs in its stamp, not in what it admits.
                return [now, now + later].every((at) => Math.abs(available(config, restored, at) - available(config, state, at)) < 1e-9);
            },
        );

        await expect(assertProperty(invariant, { numRuns: 500 })).resolves.toBeUndefined();
    });

    it("changes nothing once the window has rolled over", async () => {
        expect.assertions(1);

        const invariant = property(
            constantFrom(CONFIGS["fixed window"]!, CONFIGS["sliding window"]!, CONFIGS["token bucket"]!),
            historyArbitrary,
            integer({ max: 5000, min: 2 * PERIOD }),
            integer({ max: 10, min: 1 }),
            (config, steps, advance, count) => {
                let state: RateLimitValue | undefined;
                let now = 0;

                for (const step of steps) {
                    now += step.advance;
                    state = evaluate(config, state, { consume: true, count: step.count, now, reserve: false }).value ?? state;
                }

                // Two periods on, a window has rolled over twice and a bucket (capacity = rate) has refilled in full.
                return refundAt(config, state, { count, now: now + advance }) === undefined;
            },
        );

        await expect(assertProperty(invariant, { numRuns: 300 })).resolves.toBeUndefined();
    });

    it("writes nothing for a key that was never charged", async () => {
        expect.assertions(1);

        const invariant = property(
            configArbitrary,
            integer({ max: 1_000_000, min: 0 }),
            integer({ max: 10, min: 1 }),
            (config, now, count) => refundAt(config, undefined, { count, now }) === undefined,
        );

        await expect(assertProperty(invariant)).resolves.toBeUndefined();
    });
});
