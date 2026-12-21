import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { retentionMs } from "../src/algorithms";
import { RateLimiter } from "../src/rate-limiter";
import { createMemoryStore, createSqlStore } from "../src/store";
import type { RateLimitStore } from "../src/types";
import createSqliteSql from "./_helpers/node-sqlite";

const config = { hits: { capacity: 5, kind: "token bucket", period: 1000, rate: 5 } } as const;
const RETENTION = retentionMs(Object.values(config));

/**
 * A memory store that counts sweeps. `withSetIf` adds a conditional write, so the limiter takes the
 * `setIf` branch the database store uses instead of the plain `set` one.
 */
const countingStore = (withSetIf: boolean): { store: RateLimitStore; sweeps: () => number } => {
    const inner = createMemoryStore();
    let sweeps = 0;
    const store: RateLimitStore = {
        ...inner,
        sweep: (olderThanTs, limit, owns) => {
            sweeps += 1;

            return inner.sweep?.(olderThanTs, limit, owns);
        },
    };

    if (withSetIf) {
        store.setIf = async (storageKey, value) => {
            await inner.set(storageKey, value);

            return true;
        };
    }

    return { store, sweeps: () => sweeps };
};

describe.each([
    ["set", false],
    ["setIf", true],
])("retention sweep cadence through %s", (_label, withSetIf) => {
    it("sweeps after a create, not after an update within the same retention period", async () => {
        expect.assertions(3);

        const { store, sweeps } = countingStore(withSetIf);
        const limiter = new RateLimiter({ config, now: () => 0, store });

        await limiter.limit("hits", { key: "a" });

        expect(sweeps()).toBe(1);

        await limiter.limit("hits", { key: "a" });
        await limiter.limit("hits", { key: "a" });
        await limiter.limit("hits", { key: "a" });

        expect(sweeps()).toBe(1);

        await limiter.limit("hits", { key: "b" });

        expect(sweeps()).toBe(2);
    });

    it("sweeps an update once it moves the row into a later retention period", async () => {
        expect.assertions(2);

        let now = 0;
        const { store, sweeps } = countingStore(withSetIf);
        const limiter = new RateLimiter({ config, now: () => now, store });

        await limiter.limit("hits", { key: "a" });
        now = RETENTION;
        await limiter.limit("hits", { key: "a" });

        expect(sweeps()).toBe(2);

        now = RETENTION + 1;
        await limiter.limit("hits", { key: "a" });

        expect(sweeps()).toBe(2);
    });
});

describe("retention on the SQL store", () => {
    let close: () => void;
    let sql: ReturnType<typeof createSqliteSql>["sql"];

    const rowCount = (): number => sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM "_lunora_rate_limits"`).toArray()[0]?.n ?? 0;

    beforeEach(() => {
        ({ close, sql } = createSqliteSql());
    });

    afterEach(() => {
        close();
    });

    it("drains a burst's expired rows while only an existing key keeps writing", async () => {
        expect.assertions(1);

        let now = 0;
        const limiter = new RateLimiter({ config, now: () => now, store: createSqlStore({ sql }) });

        await limiter.limit("hits", { key: "hot" });

        for (let index = 0; index < 200; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- each consume must land before the next
            await limiter.limit("hits", { key: `burst-${String(index)}` });
        }

        // One consume of the hot key per retention period: each crosses into a new period and sweeps 32.
        for (let period = 1; period <= 8; period += 1) {
            now = period * RETENTION;
            // eslint-disable-next-line no-await-in-loop -- the clock moves between consumes
            await limiter.limit("hits", { key: "hot" });
        }

        expect(rowCount()).toBe(1);
    });

    it("keeps a shared table bounded when one limiter only updates its keys", async () => {
        expect.assertions(1);

        let now = 0;
        const store = createSqlStore({ sql });
        // Same limits under two names, as two features sharing the default table would have.
        const updater = new RateLimiter({ config, now: () => now, store });
        const creator = new RateLimiter({ config: { other: config.hits }, now: () => now, store });

        await updater.limit("hits", { key: "hot" });

        // 40 rows of the updater's become the oldest expired rows in the table.
        for (let index = 0; index < 40; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- each consume must land before the next
            await updater.limit("hits", { key: `idle-${String(index)}` });
        }

        // From here the updater only rewrites its hot key and the creator only adds new keys. The creator's
        // sweeps read the 32 oldest expired rows, own none of the updater's, and delete nothing while they lead.
        for (let step = 1; step <= 100; step += 1) {
            now = step * 1000;
            // eslint-disable-next-line no-await-in-loop -- the clock moves between consumes
            await updater.limit("hits", { key: "hot" });
            // eslint-disable-next-line no-await-in-loop -- see above
            await creator.limit("other", { key: `new-${String(step)}` });
        }

        // Live rows only: the hot key plus the creator's keys inside the horizon.
        expect(rowCount()).toBeLessThanOrEqual(2 + RETENTION / 1000);
    });
});
