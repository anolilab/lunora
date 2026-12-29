import { describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import type { RateLimitConfigMap } from "../src/index";
import { createMemoryStore, RateLimiter } from "../src/index";

/**
 * `limit()` is the consumer side — every request a procedure gates pays
 * this cost: read prior, run the algorithm (`evaluate`), write the new
 * value. `getValue` (the sibling bench) only does the read; this bench
 * measures the read+write path that's actually on the hot path.
 *
 * - **token bucket** — single bucket; cheapest mode.
 * - **fixed window** — different algorithm, same store IO shape.
 * - **sliding window** — algorithm with the most arithmetic.
 * - **deny-list hit** — short-circuits before the algorithm runs.
 * - **2000 live keys** — the retention sweep only has work with many live keys.
 */

const PERIOD_MS = 1000;
const RATE_PER_PERIOD = 10_000;
const NOW = 1_700_000_000_000;

const tokenBucketConfig = {
    hits: { kind: "token bucket", period: PERIOD_MS, rate: RATE_PER_PERIOD },
} satisfies RateLimitConfigMap<"hits">;

const fixedWindowConfig = {
    hits: { kind: "fixed window", period: PERIOD_MS, rate: RATE_PER_PERIOD },
} satisfies RateLimitConfigMap<"hits">;

const slidingWindowConfig = {
    hits: { kind: "sliding window", period: PERIOD_MS, rate: RATE_PER_PERIOD },
} satisfies RateLimitConfigMap<"hits">;

let clock = NOW;

const tokenBucket = new RateLimiter({ config: tokenBucketConfig, now: () => clock });
const fixedWindow = new RateLimiter({ config: fixedWindowConfig, now: () => clock });
const slidingWindow = new RateLimiter({ config: slidingWindowConfig, now: () => clock });
const withDenyList = new RateLimiter({ config: tokenBucketConfig, denyList: ["banned-key"], now: () => clock });

describe("RateLimiter.limit() — algorithm + store-write throughput", () => {
    test("token bucket ×10000", async ({ bench }) => {
        await bench(
            "token bucket ×10000",
            batchedAsync(10_000, async () => {
                clock += 1;
                await tokenBucket.limit("hits", { key: "user-42" });
            }),
        ).run();
    });

    test("fixed window ×10000", async ({ bench }) => {
        await bench(
            "fixed window ×10000",
            batchedAsync(10_000, async () => {
                clock += 1;
                await fixedWindow.limit("hits", { key: "user-42" });
            }),
        ).run();
    });

    test("sliding window (most arithmetic) ×10000", async ({ bench }) => {
        await bench(
            "sliding window (most arithmetic) ×10000",
            batchedAsync(10_000, async () => {
                clock += 1;
                await slidingWindow.limit("hits", { key: "user-42" });
            }),
        ).run();
    });

    test("deny-list hit (short-circuit before algorithm) ×10000", async ({ bench }) => {
        await bench(
            "deny-list hit (short-circuit before algorithm) ×10000",
            batchedAsync(10_000, async () => {
                await withDenyList.limit("hits", { key: "banned-key" });
            }),
        ).run();
    });
});

const LIVE_KEYS = Array.from({ length: 2000 }, (_, index) => `user-${String(index)}`);
const manyKeys = new RateLimiter({ config: tokenBucketConfig, now: () => clock, store: createMemoryStore() });
let keyIndex = 0;

describe("RateLimiter.limit() — memory store with many live keys", () => {
    test("token bucket, 2000 live keys round-robin ×1000", async ({ bench }) => {
        await bench(
            "token bucket, 2000 live keys round-robin ×1000",
            batchedAsync(1000, async () => {
                clock += 1;
                keyIndex = (keyIndex + 1) % LIVE_KEYS.length;
                await manyKeys.limit("hits", { key: LIVE_KEYS[keyIndex] });
            }),
        ).run();
    });
});
