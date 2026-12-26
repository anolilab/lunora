import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RateLimiter } from "../src/rate-limiter";
import { createMemoryStore, createSqlStore } from "../src/store";
import type { RateLimitConfigMap, RateLimitStore } from "../src/types";
import createSqliteSql from "./_helpers/node-sqlite";

const NOT_CONFIGURED_RE = /not configured/;
const POSITIVE_COUNT_RE = /count must be a positive integer/;
const LOST_RE = /refund lost to concurrent writes/;

const config = {
    fixed: { kind: "fixed window", period: 1000, rate: 5 },
    sliding: { kind: "sliding window", period: 1000, rate: 5 },
    token: { kind: "token bucket", period: 1000, rate: 5 },
} satisfies RateLimitConfigMap<"fixed" | "sliding" | "token">;

type Name = keyof typeof config;

const NAMES: Name[] = ["fixed", "sliding", "token"];

/** A store whose writes are counted, so a refund that must do nothing can be shown to have written nothing. */
const counted = (store: RateLimitStore): { store: RateLimitStore; writes: ReturnType<typeof vi.fn<() => void>> } => {
    const writes = vi.fn<() => void>();

    return {
        store: {
            ...store,
            delete: (key) => {
                writes();

                return store.delete(key);
            },
            set: (key, value) => {
                writes();

                return store.set(key, value);
            },
        },
        writes,
    };
};

describe.each(["memory store", "sql store"])("refund over the %s", (storeKind) => {
    let harness: ReturnType<typeof createSqliteSql>;
    let clock: { now: number };

    beforeEach(() => {
        harness = createSqliteSql();
        clock = { now: 0 };
    });

    afterEach(() => {
        harness.close();
    });

    const makeStore = (): RateLimitStore => (storeKind === "memory store" ? createMemoryStore() : createSqlStore({ sql: harness.sql }));

    const makeLimiter = (overrides: { denyList?: string[]; normalize?: (key: string) => string; store?: RateLimitStore } = {}) =>
        new RateLimiter({ config, denyList: overrides.denyList, normalize: overrides.normalize, now: () => clock.now, store: overrides.store ?? makeStore() });

    describe.each(NAMES)("%s", (name) => {
        it("gives back what was charged, and the units are usable again", async () => {
            expect.assertions(4);

            const limiter = makeLimiter();

            await limiter.limit(name, { count: 3, key: "u1" });

            await expect(limiter.getValue(name, { key: "u1" })).resolves.toMatchObject({ value: 2 });

            await limiter.refund(name, { count: 3, key: "u1" });

            await expect(limiter.getValue(name, { key: "u1" })).resolves.toMatchObject({ value: 5 });
            await expect(limiter.limit(name, { count: 5, key: "u1" })).resolves.toMatchObject({ ok: true });
            await expect(limiter.limit(name, { key: "u1" })).resolves.toMatchObject({ ok: false });
        });

        it("gives back only the count asked for, and defaults to one unit", async () => {
            expect.assertions(2);

            const limiter = makeLimiter();

            await limiter.limit(name, { count: 4, key: "u1" });
            await limiter.refund(name, { count: 2, key: "u1" });

            await expect(limiter.getValue(name, { key: "u1" })).resolves.toMatchObject({ value: 3 });

            await limiter.refund(name, { key: "u1" });

            await expect(limiter.getValue(name, { key: "u1" })).resolves.toMatchObject({ value: 4 });
        });

        it("never gives back more than the limit holds", async () => {
            expect.assertions(3);

            const limiter = makeLimiter();

            await limiter.limit(name, { key: "u1" });
            await limiter.refund(name, { count: 50, key: "u1" });

            await expect(limiter.getValue(name, { key: "u1" })).resolves.toMatchObject({ value: 5 });
            await expect(limiter.limit(name, { count: 5, key: "u1" })).resolves.toMatchObject({ ok: true });
            await expect(limiter.limit(name, { key: "u1" })).resolves.toMatchObject({ ok: false });
        });

        it("leaves another key's charges alone", async () => {
            expect.assertions(2);

            const limiter = makeLimiter();

            await limiter.limit(name, { count: 3, key: "u1" });
            await limiter.limit(name, { count: 2, key: "u2" });
            await limiter.refund(name, { count: 3, key: "u1" });

            await expect(limiter.getValue(name, { key: "u1" })).resolves.toMatchObject({ value: 5 });
            await expect(limiter.getValue(name, { key: "u2" })).resolves.toMatchObject({ value: 3 });
        });

        it("writes nothing for a key that was never charged", async () => {
            expect.assertions(2);

            const { store, writes } = counted(makeStore());
            const limiter = makeLimiter({ store });

            await limiter.refund(name, { count: 2, key: "never" });

            expect(writes).not.toHaveBeenCalled();
            expect(store.get(`${name}:never`)).toBeUndefined();
        });

        it("writes nothing when nothing is left to give back", async () => {
            expect.assertions(2);

            const { store, writes } = counted(makeStore());
            const limiter = makeLimiter({ store });

            await limiter.limit(name, { key: "u1" });
            await limiter.refund(name, { key: "u1" });

            writes.mockClear();

            await limiter.refund(name, { count: 4, key: "u1" });

            expect(writes).not.toHaveBeenCalled();
            await expect(limiter.getValue(name, { key: "u1" })).resolves.toMatchObject({ value: 5 });
        });

        it("writes nothing once the charge has aged out", async () => {
            expect.assertions(3);

            const { store, writes } = counted(makeStore());
            const limiter = makeLimiter({ store });

            await limiter.limit(name, { count: 5, key: "u1" });

            // Two periods on: a window has rolled over twice and a bucket has refilled in full.
            clock.now = 2000;
            writes.mockClear();

            await limiter.refund(name, { count: 5, key: "u1" });

            expect(writes).not.toHaveBeenCalled();
            await expect(limiter.limit(name, { count: 5, key: "u1" })).resolves.toMatchObject({ ok: true });
            await expect(limiter.limit(name, { key: "u1" })).resolves.toMatchObject({ ok: false });
        });

        it("refunds the global limit when no key is given", async () => {
            expect.assertions(1);

            const limiter = makeLimiter();

            await limiter.limit(name, { count: 2 });
            await limiter.refund(name, { count: 2 });

            await expect(limiter.getValue(name)).resolves.toMatchObject({ value: 5 });
        });
    });

    it("refunds a fixed window only inside the window the charge was made in", async () => {
        expect.assertions(2);

        const limiter = makeLimiter();

        await limiter.limit("fixed", { count: 4, key: "u1" });

        clock.now = 1000;
        await limiter.limit("fixed", { count: 3, key: "u1" });
        await limiter.refund("fixed", { count: 3, key: "u1" });

        await expect(limiter.getValue("fixed", { key: "u1" })).resolves.toMatchObject({ value: 5 });

        // The new window's charge went back; the first window's 4 units are not credited a second time.
        clock.now = 1500;

        await expect(limiter.getValue("fixed", { key: "u1" })).resolves.toMatchObject({ value: 5 });
    });

    it("refunds a token bucket on top of what it has refilled, capped at capacity", async () => {
        expect.assertions(2);

        const limiter = makeLimiter();

        await limiter.limit("token", { count: 5, key: "u1" });

        // 400 ms refill 2 of the 5 tokens; a refund of 4 lands on those 2 and stops at 5.
        clock.now = 400;
        await limiter.refund("token", { count: 2, key: "u1" });

        await expect(limiter.getValue("token", { key: "u1" })).resolves.toMatchObject({ value: 4 });

        await limiter.refund("token", { count: 4, key: "u1" });

        await expect(limiter.getValue("token", { key: "u1" })).resolves.toMatchObject({ value: 5 });
    });

    it("rejects an unconfigured name the way limit does", async () => {
        expect.assertions(2);

        const limiter = makeLimiter();

        await expect(limiter.limit("nope" as Name)).rejects.toThrow(NOT_CONFIGURED_RE);
        await expect(limiter.refund("nope" as Name)).rejects.toThrow(NOT_CONFIGURED_RE);
    });

    it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("rejects a count of %s the way limit does", async (count) => {
        expect.assertions(2);

        const limiter = makeLimiter();

        await expect(limiter.limit("fixed", { count })).rejects.toThrow(POSITIVE_COUNT_RE);
        await expect(limiter.refund("fixed", { count })).rejects.toThrow(POSITIVE_COUNT_RE);
    });

    it("finds the budget charged under a normalized key", async () => {
        expect.assertions(1);

        const limiter = makeLimiter({ normalize: (key) => key.trim().toLowerCase() });

        await limiter.limit("fixed", { count: 3, key: " Alice@Example.com " });
        await limiter.refund("fixed", { count: 3, key: "ALICE@example.com" });

        await expect(limiter.getValue("fixed", { key: "alice@example.com" })).resolves.toMatchObject({ value: 5 });
    });

    it("keeps the storage key's name and key halves apart", async () => {
        expect.assertions(2);

        // `a` keyed by `b:c` and the global limit `a:b` would meet under a naive `name:key` join.
        const limiter = new RateLimiter({
            config: { a: { kind: "fixed window", period: 1000, rate: 5 }, "a:b": { kind: "fixed window", period: 1000, rate: 5 } },
            now: () => clock.now,
            store: makeStore(),
        });

        await limiter.limit("a", { count: 2, key: "b" });
        await limiter.limit("a:b", { count: 3 });
        await limiter.refund("a:b", { count: 3 });

        await expect(limiter.getValue("a", { key: "b" })).resolves.toMatchObject({ value: 3 });
        await expect(limiter.getValue("a:b")).resolves.toMatchObject({ value: 5 });
    });

    it("keeps a key with a lone surrogate apart from its look-alike", async () => {
        expect.assertions(2);

        const limiter = makeLimiter();

        await limiter.limit("fixed", { count: 2, key: "ip:a\uD800" });
        await limiter.limit("fixed", { count: 2, key: "ip:a\uFFFD" });
        await limiter.refund("fixed", { count: 2, key: "ip:a\uD800" });

        await expect(limiter.getValue("fixed", { key: "ip:a\uD800" })).resolves.toMatchObject({ value: 5 });
        await expect(limiter.getValue("fixed", { key: "ip:a\uFFFD" })).resolves.toMatchObject({ value: 3 });
    });

    it("writes nothing for a denied key", async () => {
        expect.assertions(1);

        const { store, writes } = counted(makeStore());
        const limiter = makeLimiter({ denyList: ["banned"], store });

        await limiter.refund("fixed", { key: "banned" });

        expect(writes).not.toHaveBeenCalled();
    });
});

describe("refund against a store that can lose a write", () => {
    /** A memory-backed store whose `setIf` loses the next `lose` writes, as a concurrent consume would make it. */
    const contended = () => {
        const inner = createMemoryStore();
        const state = { lose: 0 };
        const setIf = vi.fn<NonNullable<RateLimitStore["setIf"]>>(async (key, value) => {
            if (state.lose > 0) {
                state.lose -= 1;

                return false;
            }

            await inner.set(key, value);

            return true;
        });

        return { setIf, state, store: { ...inner, setIf } satisfies RateLimitStore };
    };

    it("reads and decides again after a lost write, then lands", async () => {
        expect.assertions(2);

        const { setIf, state, store } = contended();
        const limiter = new RateLimiter({ config, now: () => 0, store });

        await limiter.limit("fixed", { count: 3, key: "u1" });

        setIf.mockClear();
        state.lose = 2;

        await limiter.refund("fixed", { count: 3, key: "u1" });

        // The first two attempts lost; the third won.
        expect(setIf).toHaveBeenCalledTimes(3);
        await expect(limiter.getValue("fixed", { key: "u1" })).resolves.toMatchObject({ value: 5 });
    });

    it("fails loudly when every attempt loses, rather than keeping units the caller is owed", async () => {
        expect.assertions(2);

        const { state, store } = contended();
        const limiter = new RateLimiter({ config, now: () => 0, store });

        await limiter.limit("fixed", { count: 3, key: "u1" });

        state.lose = Number.POSITIVE_INFINITY;

        await expect(limiter.refund("fixed", { count: 3, key: "u1" })).rejects.toThrow(LOST_RE);
        await expect(limiter.getValue("fixed", { key: "u1" })).resolves.toMatchObject({ value: 2 });
    });
});
