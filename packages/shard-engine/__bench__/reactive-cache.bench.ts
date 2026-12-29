import { beforeAll, describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import { createDependencyTracker } from "../src/dependency-tracker";
import { ReactiveCache, reactiveCacheKey } from "../src/reactive-cache";

/**
 * `miss` minus `baseline` is what the cache wrapper itself costs; `hit` skips the handler. The handler is a
 * small work-unit so hit and miss differ measurably without the handler dominating the miss path.
 *
 * Every bench runs its call {@link CALLS} times per sample (`tools/bench-batch.ts` says why).
 */

const CALLS = 1000;

const SYNTHETIC_WORK_SIZE = 100;

const syntheticHandler = async (): Promise<number> => {
    // A tiny await + loop keeps the JIT honest and mirrors a small query handler.
    await Promise.resolve();

    let sum = 0;

    for (let index = 0; index < SYNTHETIC_WORK_SIZE; index += 1) {
        sum += index;
    }

    return sum;
};

// Synchronous cache construction persists under CodSpeed; only the async prime
// must move into beforeAll.
const primedCache = new ReactiveCache({ maxEntries: 1024 });
const primedKey = reactiveCacheKey("primed:handler", { id: "p1" }, null);

// Tiny cache for the miss path so every iteration evicts the previous entry.
const missCache = new ReactiveCache({ maxEntries: 1 });
let missCounter = 0;

// Prime the hit-path cache in a file-level beforeAll. CodSpeed's instrumented runner does not pick up
// module-top-level await state, and vitest's own bench runner skips hooks registered inside a `describe` (its
// `runBenchmarkSuite` recurses into sub-suites without running their hooks), which left the "hit" arm timing a
// miss. A file-level hook runs under both.
beforeAll(async () => {
    await primedCache.run(primedKey, createDependencyTracker().collect(), syntheticHandler);
});

describe("ReactiveCache.run — hit vs miss vs no-cache", () => {
    test(`hit: cache.run returns memoized result ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `hit: cache.run returns memoized result ×${String(CALLS)}`,
            batchedAsync(CALLS, async () => {
                await primedCache.run(primedKey, createDependencyTracker().collect(), syntheticHandler);
            }),
        ).run();
    });

    test(`miss: cache.run runs handler + stores result (eviction-forced) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `miss: cache.run runs handler + stores result (eviction-forced) ×${String(CALLS)}`,
            batchedAsync(CALLS, async () => {
                missCounter += 1;
                const key = reactiveCacheKey("miss:handler", { n: missCounter }, null);

                await missCache.run(key, createDependencyTracker().collect(), syntheticHandler);
            }),
        ).run();
    });

    test(`baseline: handler invoked directly (no cache wrapper) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `baseline: handler invoked directly (no cache wrapper) ×${String(CALLS)}`,
            batchedAsync(CALLS, async () => {
                await syntheticHandler();
            }),
        ).run();
    });
});
