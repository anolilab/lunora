import type { Id } from "@lunora/values";
import { beforeAll, describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import type { RateLimitDb, RateLimitStore } from "../src/index";
import { createDbStore } from "../src/index";

/**
 * One read-modify-write on the DB-backed store. The fake db's `findFirst()` is a linear scan over a table seeded with
 * many sibling rows, so the cost of each lookup stands out from fixture noise.
 */

const TABLE_ROWS = 512;

const createFakeDatabase = (): RateLimitDb => {
    const rows = new Map<string, Record<string, unknown>>();
    let counter = 0;
    const matches = (document: Record<string, unknown>, where: Record<string, unknown> = {}): boolean =>
        Object.entries(where).every(([field, value]) =>
            value === null ? document[field] === undefined || document[field] === null : document[field] === value,
        );

    return {
        delete: async <T extends string>(_table: T, id: Id<T>): Promise<void> => {
            rows.delete(id);
        },
        // Linear scan — stands in for the cost of walking the index range.
        findFirst: async (_table, args) => [...rows.values()].find((document) => matches(document, args?.where)) ?? null,
        insert: async <T extends string>(table: T, document: Record<string, unknown>, options?: { clientId?: string }): Promise<Id<T>> => {
            counter += 1;
            const id = (options?.clientId ?? `${table}-${String(counter)}`) as Id<T>;

            rows.set(id, { _id: id, ...document });

            return id;
        },
        patchIf: async <T extends string>(_table: T, id: Id<T>, args: { patch: Record<string, unknown>; where: Record<string, unknown> }) => {
            const existing = rows.get(id);

            if (!existing || !matches(existing, args.where)) {
                return { applied: false, doc: existing ?? null };
            }

            const next = { ...existing, ...args.patch };

            rows.set(id, next);

            return { applied: true, doc: next };
        },
    };
};

// Seed the store with TABLE_ROWS sibling rows so each index scan has real cost.
const seed = async (store: RateLimitStore): Promise<void> => {
    for (let index = 0; index < TABLE_ROWS; index += 1) {
        // eslint-disable-next-line no-await-in-loop -- ordered seeding
        await store.set(`seed:${String(index)}`, { ts: 0, value: index });
    }

    await store.set("hot", { ts: 0, value: 1 });
};

const currentStore = createDbStore({ db: createFakeDatabase() });

// One read-modify-write against the hot key: get() then set(), the shape every
// consuming limit() drives.
const readModifyWrite = async (store: RateLimitStore, ts: number): Promise<void> => {
    const prior = await store.get("hot");

    const next = { ts, value: (prior?.value ?? 0) + 1 };

    // The limiter writes through `setIf` when the store has one, as the current store does.
    await (store.setIf ? store.setIf("hot", next, prior) : store.set("hot", next));
};

let clock = 0;

// Seed in a file-level beforeAll. CodSpeed's instrumented runner does not pick up module-top-level await state, and
// vitest's own bench runner skips hooks registered inside a `describe` (its `runBenchmarkSuite` recurses into
// sub-suites without running their hooks), which leaves the bench scanning an empty table. A file-level hook runs under
// both.
beforeAll(async () => {
    await seed(currentStore);
});

describe("db store: get()+set() index lookups per consuming call", () => {
    test("current: cached id, find in get only (1 scan) ×100", async ({ bench }) => {
        await bench(
            "current: cached id, find in get only (1 scan) ×100",
            batchedAsync(100, async () => {
                clock += 1;
                await readModifyWrite(currentStore, clock);
            }),
        ).run();
    });
});
