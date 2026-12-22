import { DatabaseSync } from "node:sqlite";

import { beforeAll, describe, test } from "vitest";

import type { RateLimitConfigMap } from "../src/index";
import { createSqlStore, RateLimiter, tokenBudget } from "../src/index";

/**
 * Store operations per consume of an existing key, on the SQL store over a real `node:sqlite`: the steady state of
 * a limiter in front of a busy route. Each iteration consumes 200 of 500 warm keys.
 *
 * - **warm `limit()`** — a read and a write. An update rewrites the key's one row and cannot grow the table, so it
 * does not run the retention sweep (that waits for a create, or for the row to cross into a later retention
 * period). Sweeping after every write is a third statement per consume and about 1.6x here.
 * - **`tokenBudget.record`** — the limit's config is static, so `record` reads the stored balance once, inside
 * `limit()`. Reading it again just to look up the config is one more statement per record.
 *
 * Statements are prepared once per text, as workerd's `SqlStorage` caches them, so the numbers follow the
 * statement count rather than re-parsing. The clock advances 1 ms per consume, well inside one retention period.
 */

const KEYS = 500;
const CONSUMES = 200;

const createSql = () => {
    const database = new DatabaseSync(":memory:");
    const cache = new Map<string, ReturnType<DatabaseSync["prepare"]>>();

    return {
        exec: <Row = Record<string, unknown>>(query: string, ...params: unknown[]) => {
            let statement = cache.get(query);

            if (!statement) {
                statement = database.prepare(query);
                cache.set(query, statement);
            }

            const rows = statement.all(...(params as never[])) as Row[];

            return { toArray: () => rows };
        },
    };
};

// Never denies: the bench measures the store traffic of an admitted consume.
const config = {
    tokens: { capacity: 1e12, kind: "token bucket", period: 60_000, rate: 1e12 },
} satisfies RateLimitConfigMap<"tokens">;

const warmLimiter = () => {
    let now = 1_700_000_000_000;
    const limiter = new RateLimiter({
        config,
        now: () => {
            now += 1;

            return now;
        },
        store: createSqlStore({ sql: createSql() }),
    });

    return limiter;
};

const consumeLimiter = warmLimiter();
const budgetLimiter = warmLimiter();
const budget = tokenBudget(budgetLimiter, "tokens");

// Every key exists before the first iteration, so each measured consume is an update.
beforeAll(async () => {
    for (let index = 0; index < KEYS; index += 1) {
        // eslint-disable-next-line no-await-in-loop -- sequential seed writes into the same DB
        await consumeLimiter.limit("tokens", { key: `k${String(index)}` });
        // eslint-disable-next-line no-await-in-loop -- sequential seed writes into the same DB
        await budget.record(`k${String(index)}`, 1);
    }
});

let next = 0;

describe("SQL store — warm consume, 500 live keys", () => {
    test("200 × limit() on existing keys", async ({ bench }) => {
        await bench("200 × limit() on existing keys", async () => {
            for (let index = 0; index < CONSUMES; index += 1) {
                next = (next + 1) % KEYS;
                // eslint-disable-next-line no-await-in-loop -- sequential consumes, as requests land
                await consumeLimiter.limit("tokens", { key: `k${String(next)}` });
            }
        }).run();
    });

    test("200 × tokenBudget.record on existing keys", async ({ bench }) => {
        await bench("200 × tokenBudget.record on existing keys", async () => {
            for (let index = 0; index < CONSUMES; index += 1) {
                next = (next + 1) % KEYS;
                // eslint-disable-next-line no-await-in-loop -- sequential records, as requests land
                await budget.record(`k${String(next)}`, 10);
            }
        }).run();
    });
});
