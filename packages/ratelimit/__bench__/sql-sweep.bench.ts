import { describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import type { RateLimitConfigMap } from "../src/index";
import { createSqlStore, RateLimiter } from "../src/index";
import createSql from "./cached-sql";

/**
 * The SQL store's retention sweep against a real `node:sqlite`. Statements are
 * prepared once per text, as workerd's `SqlStorage` caches them, so the numbers
 * reflect statement count rather than re-parsing.
 *
 * - **backlog of 32** — a sweep that hits its bound: 32 expired rows per call.
 * - **steady churn** — every consume is a new key and expires roughly one old row.
 */

const config = {
    hits: { kind: "fixed window", period: 1000, rate: 10 },
} satisfies RateLimitConfigMap<"hits">;

describe("sql store sweep", () => {
    const sql = createSql();
    const store = createSqlStore({ sql });
    let ts = 1;

    test("backlog of 32 expired rows ×100", async ({ bench }) => {
        await bench(
            "backlog of 32 expired rows ×100",
            batchedAsync(100, async () => {
                for (let index = 0; index < 32; index += 1) {
                    // eslint-disable-next-line no-await-in-loop -- sequential writes, as consumes land
                    await store.set(`hits:k${String(ts)}-${String(index)}`, { ts, value: 1 });
                }

                await store.sweep?.(ts, 32, () => true);
                ts += 1;
            }),
        ).run();
    });

    let clock = 1_700_000_000_000;
    let key = 0;
    const limiter = new RateLimiter({ config, now: () => clock, store: createSqlStore({ sql: createSql() }) });

    test("steady churn (new key per consume) ×1000", async ({ bench }) => {
        await bench(
            "steady churn (new key per consume) ×1000",
            batchedAsync(1000, async () => {
                clock += 10;
                key += 1;
                await limiter.limit("hits", { key: String(key) });
            }),
        ).run();
    });
});
