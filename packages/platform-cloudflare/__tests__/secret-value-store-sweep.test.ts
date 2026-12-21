import { describe, expect, it } from "vitest";

import { createSecretValueStore } from "../src/cloudflare-host";

interface ListOptions {
    end?: string;
    limit?: number;
    prefix?: string;
}

/** A sorted-key storage double that honours list's prefix, end and limit, and counts the rows each list returns. */
const sortedStorage = () => {
    const records = new Map<string, unknown>();
    const counts = { listRows: 0 };
    const txn = {
        delete: async (key: string) => records.delete(key),
        get: async <T>(key: string) => records.get(key) as T | undefined,
        put: async (key: string, value: unknown) => {
            records.set(key, value);
        },
    };

    return {
        counts,
        records,
        storage: {
            ...txn,
            list: async <T>(options: ListOptions = {}) => {
                // Durable Object storage orders keys by their bytes, not by locale.
                const keys = [...records.keys()]
                    .filter((key) => (options.prefix === undefined || key.startsWith(options.prefix)) && (options.end === undefined || key < options.end))
                    .toSorted((left, right) => (left < right ? -1 : 1))
                    .slice(0, options.limit ?? records.size);

                counts.listRows += keys.length;

                return new Map(keys.map((key) => [key, records.get(key) as T]));
            },
            transaction: async <T>(closure: (t: typeof txn) => Promise<T>) => closure(txn),
        },
    };
};

/** `count` puts at one instant; the nth expires `ttlMs + n * stepMs` from now. */
const putMany = async (store: ReturnType<typeof createSecretValueStore>, count: number, ttlMs: number, stepMs = 0): Promise<string[]> =>
    Promise.all(Array.from({ length: count }, async (_, index) => store.put(async () => "sealed", { scope: "s", ttlMs: ttlMs + index * stepMs })));

describe("createSecretValueStore put sweep", () => {
    it("reads no live record while sweeping", async () => {
        expect.assertions(1);

        const clock = { now: 1_000_000 };
        const { counts, storage } = sortedStorage();
        const store = createSecretValueStore(storage, { now: () => clock.now });

        await putMany(store, 50, 3_600_000);

        expect(counts.listRows).toBe(0);
    });

    it("removes expired records oldest first up to the sweep cap, and the rest on a later put", async () => {
        expect.assertions(5);

        const clock = { now: 1_000_000 };
        const { records, storage } = sortedStorage();
        const store = createSecretValueStore(storage, { now: () => clock.now });

        // Expiries 1 001 000, 1 001 001, … 1 001 039: distinct, so the order the sweep removes them in is observable.
        await putMany(store, 40, 1000, 1);

        const live = await store.put(async () => "sealed", { scope: "s", ttlMs: 3_600_000 });

        clock.now += 2000;
        await store.put(async () => "sealed", { scope: "s", ttlMs: 3_600_000 });

        const expiries = [...records.values()].map((record) => (record as { expiresAt: number }).expiresAt);

        // 42 records are stored; that put removes the 32 oldest of the 40 expired ones, never a live one.
        expect(records.size).toBe(42 - 32);
        expect(Math.min(...expiries)).toBe(1_001_032);
        expect([...records.keys()].some((key) => key.endsWith(live))).toBe(true);

        // The 8 expired records past the cap go on the next put; the three live ones stay.
        await store.put(async () => "sealed", { scope: "s", ttlMs: 3_600_000 });

        expect(records.size).toBe(3);
        expect([...records.keys()].some((key) => key.endsWith(live))).toBe(true);
    });

    it("sweeps a record at the instant it expires", async () => {
        expect.assertions(1);

        const clock = { now: 1_000_000 };
        const { records, storage } = sortedStorage();
        const store = createSecretValueStore(storage, { now: () => clock.now });
        const expiring = await store.put(async () => "sealed", { scope: "s", ttlMs: 1000 });

        clock.now += 1000;
        await store.put(async () => "sealed", { scope: "s", ttlMs: 3_600_000 });

        expect([...records.keys()].some((key) => key.endsWith(expiring))).toBe(false);
    });
});
