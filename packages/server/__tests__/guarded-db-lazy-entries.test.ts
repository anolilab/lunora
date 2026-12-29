/**
 * rls(), mask() and storageRules() republish ctx.db without running the lazy
 * per-table facade getters: a table entry is built once, on first read, over
 * the outermost writer. The counts below are exact; nothing here is timed.
 */
import { describe, expect, it } from "vitest";

import type { FacadeWriterLike } from "../src/facade";
import { bindOrm, bindTableFacade, createTableFacades, installTableFacades } from "../src/facade";
import type { Middleware } from "../src/index";
import { definePolicy, defineStorageRule, initLunora, mask, rls, storageRules } from "../src/index";

const lunora = initLunora.dataModel<Record<string, never>>().create();
const TABLES = ["t0", "t1", "t2", "t3", "t4", "t5"];
const METHODS = [
    "aggregate",
    "assertPatchAllowed",
    "count",
    "delete",
    "deleteAll",
    "deleteMany",
    "deleteWhere",
    "explain",
    "findFirst",
    "findFirstOrThrow",
    "findMany",
    "get",
    "groupBy",
    "insert",
    "insertMany",
    "insertManyUnsafe",
    "lookupById",
    "patch",
    "patchIf",
    "patchMany",
    "patchWhere",
    "query",
    "rank",
    "rankPage",
    "related",
    "replace",
    "restore",
    "wipeShard",
];
// The key set and the overridden methods must not move.
const BASE_KEYS = [...METHODS, "system"];
const MASK_OVERRIDES = [
    "aggregate",
    "count",
    "deleteWhere",
    "explain",
    "findFirst",
    "findFirstOrThrow",
    "findMany",
    "get",
    "groupBy",
    "lookupById",
    "patchIf",
    "patchWhere",
    "query",
    "rank",
    "rankPage",
    "related",
];
const HIDDEN = Symbol("hidden");
const SHOWN = Symbol("shown");
const RLS_CHAIN = Symbol.for("lunora.rls.wrapped-chain");

interface Call {
    args: unknown;
    method: string;
    table: unknown;
}

interface Page {
    page: Record<string, unknown>[];
}

const makeBase = (extraTables: string[] = []): { base: Record<PropertyKey, any>; calls: Call[] } => {
    const calls: Call[] = [];
    const base: Record<PropertyKey, any> = {
        system: {
            get: async () => undefined,
            query: () => {
                return { collect: async () => [] };
            },
        },
    };

    for (const method of METHODS) {
        base[method] = async (table: unknown, args?: unknown) => {
            calls.push({ args, method, table });

            return method === "findMany"
                ? { continueCursor: undefined, isDone: true, page: [{ _id: "r1", ownerId: "u1", secret: "s3cret", table }] }
                : undefined;
        };
    }

    installTableFacades(base as unknown as FacadeWriterLike, createTableFacades([...TABLES, ...extraTables]));

    return { base, calls };
};

const policies = TABLES.map((table) =>
    definePolicy({
        on: "read",
        table,
        when: () => {
            return { ownerId: "u1" };
        },
    }),
);
const rlsGuard = (): Middleware<any, any> => (rls as any)(policies);
const maskGuard = (): Middleware<any, any> => (mask as any)(Object.fromEntries(TABLES.map((table) => [table, { secret: "redact" }])));
const storageGuard = (): Middleware<any, any> => (storageRules as any)([defineStorageRule({ bucket: "b", on: "read", when: () => true })]);

interface Scenario {
    guards: () => Middleware<any, any>[];
    masks: boolean;
    name: string;
    policies: boolean;
}

const SCENARIOS: Scenario[] = [
    { guards: () => [rlsGuard()], masks: false, name: "rls", policies: true },
    { guards: () => [maskGuard()], masks: true, name: "mask", policies: false },
    { guards: () => [rlsGuard(), maskGuard()], masks: true, name: "rls then mask", policies: true },
    { guards: () => [maskGuard(), rlsGuard()], masks: true, name: "mask then rls", policies: true },
    { guards: () => [(rls as any)([])], masks: false, name: "rls([])", policies: false },
    { guards: () => [storageGuard()], masks: false, name: "storage", policies: false },
];
const GATED = SCENARIOS.filter((scenario) => scenario.policies || scenario.masks);
const byName = (name: string): Scenario => SCENARIOS.find((scenario) => scenario.name === name)!;

interface Run {
    /** ctx.db as each step saw it: the base first, the handler's db last. */
    layers: Record<PropertyKey, any>[];
    orm: { query: Record<string, any> };
}

/**
 * Run the guards with a tap after each one, and hand the handler's ctx to
 * `inspect` while the handler is still running.
 */
const run = async (scenario: Scenario, base: Record<PropertyKey, any>, inspect: (state: Run) => Promise<void> | void = () => {}): Promise<Run> => {
    const layers: Record<PropertyKey, any>[] = [];
    const tap: Middleware<any, any> = async ({ ctx, next }: any) => {
        layers.push(ctx.db);

        return next();
    };
    let builder: any = lunora.query.use(tap);

    for (const guard of scenario.guards()) {
        builder = builder.use(guard).use(tap);
    }

    let state: Run | undefined;

    await builder
        .query(async ({ ctx }: any) => {
            state = { layers, orm: ctx.orm };
            await inspect(state);

            return null;
        })
        .handler(
            {
                auth: { userId: "u1" },
                db: base,
                orm: bindOrm(base),
                storage: { bucketName: "b", download: async () => undefined },
            },
            {},
        );

    return state!;
};

/** How many tables `db` has bound: an unread one is inherited, a bound one is its own. */
const materialised = (db: Record<PropertyKey, any>): number => TABLES.filter((table) => Object.hasOwn(db, table)).length;

const outermost = (state: Run): Record<PropertyKey, any> => state.layers.at(-1)!;

/**
 * Read every table through `read` and assert, in one expectation, that each
 * read shows the outermost wrapper's guards: the rls policy's `where` reached
 * the base call, and the masked column came back redacted.
 */
const assertGuarded = async (scenario: Scenario, calls: Call[], read: (table: string) => Promise<Page>): Promise<void> => {
    const seen: { baseWhere: unknown; secret: unknown }[] = [];

    for (const table of TABLES) {
        const start = calls.length;

        // eslint-disable-next-line no-await-in-loop -- one table at a time so each read's base call is attributable
        const result = await read(table);
        const call = calls.slice(start).find((entry) => entry.method === "findMany" && entry.table === table);

        seen.push({ baseWhere: (call?.args as { baseWhere?: unknown } | undefined)?.baseWhere, secret: result.page[0]?.["secret"] });
    }

    const expected = {
        ...(scenario.policies ? { baseWhere: { ownerId: "u1" } } : {}),
        ...(scenario.masks ? { secret: null } : {}),
    };

    expect(seen).toMatchObject(TABLES.map(() => expected));
};

describe.each(SCENARIOS)("$name keeps table entries lazy", (scenario) => {
    const gateOn = scenario.policies || scenario.masks;

    it("builds no facade until the handler reads one, and then exactly one", async () => {
        expect.assertions(5);

        const { base } = makeBase();

        await run(scenario, base, (state) => {
            expect(state.layers.map((layer) => materialised(layer))).toStrictEqual(state.layers.map(() => 0));

            expect(outermost(state)["t0"]).toBeDefined();
            expect(materialised(outermost(state))).toBe(1);

            const below = state.layers.slice(0, -1).map((layer) => materialised(layer));

            // Ungated, the outermost entry resolves to the base's own facade, so the base binds it too.
            expect(below.slice(1).every((count) => count === 0)).toBe(true);
            expect(below[0]).toBe(gateOn ? 0 : 1);
        });
    });

    it("keeps the key set, the tables and the identity of a table entry", async () => {
        expect.assertions(4);

        const { base } = makeBase();

        await run(scenario, base, (state) => {
            const db = outermost(state);
            const expected = scenario.masks ? [...BASE_KEYS, "relationWrites"] : BASE_KEYS;

            expect(Object.keys(db).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(expected.toSorted((a, b) => a.localeCompare(b)));
            expect(TABLES.every((table) => table in db)).toBe(true);
            expect(db["t3"]).toBe(db["t3"]);
            expect(typeof db["t3"].findMany).toBe("function");
        });
    });

    it("reads a non-facade enumerable getter once and copies its value", async () => {
        expect.assertions(2);

        const { base } = makeBase();
        const marker = { marker: true };
        let reads = 0;

        Object.defineProperty(base, "extra", {
            configurable: true,
            enumerable: true,
            get: () => {
                reads += 1;

                return marker;
            },
        });

        await run(scenario, base, (state) => {
            const descriptor = Object.getOwnPropertyDescriptor(outermost(state), "extra");

            expect(reads).toBe(1);
            expect(descriptor).toStrictEqual({ configurable: true, enumerable: true, value: marker, writable: true });
        });
    });

    it("copies enumerable symbols and leaves non-enumerable ones behind", async () => {
        expect.assertions(3);

        const { base } = makeBase();

        base[SHOWN] = "shown";
        Object.defineProperty(base, HIDDEN, { configurable: true, enumerable: false, value: "hidden", writable: false });

        await run(scenario, base, (state) => {
            const db = outermost(state);

            expect(Object.hasOwn(db, HIDDEN)).toBe(false);
            expect(db[SHOWN]).toBe("shown");
            // Only the step that minted it carries the rls chain; a later wrapper must not inherit it.
            expect(Object.hasOwn(db, RLS_CHAIN)).toBe(scenario.name === "rls" || scenario.name === "rls([])" || scenario.name === "mask then rls");
        });
    });

    it("keeps the wrapper's own method where a table has its name", async () => {
        expect.assertions(2);

        const { base } = makeBase(["count"]);

        await run(scenario, base, (state) => {
            const { count } = outermost(state);

            expect(typeof count).toBe("function");
            // Only `storage` leaves `count` alone; from any other wrapper the base's would read around the guard.
            expect(count === base["count"]).toBe(scenario.name === "storage");
        });
    });
});

describe.each(GATED)("$name answers every table through the outermost wrapper", (scenario) => {
    it("guards ctx.db.<table> and ctx.orm.query.<table>", async () => {
        expect.assertions(2);

        const { base, calls } = makeBase();

        await run(scenario, base, async (state) => {
            const db = outermost(state);

            await assertGuarded(scenario, calls, async (table) => db[table].findMany({}));
            await assertGuarded(scenario, calls, async (table) => state.orm.query[table].findMany({}));
        });
    });

    it("guards entries the base already materialised or had assigned", async () => {
        expect.assertions(2);

        const { base, calls } = makeBase();
        const preRead = [base["t0"], base["t1"]];

        expect(preRead.map((entry) => typeof entry.findMany)).toStrictEqual(["function", "function"]);

        base["t2"] = bindTableFacade(base as unknown as FacadeWriterLike, "t2");

        await run(scenario, base, async (state) => {
            const db = outermost(state);

            await assertGuarded(scenario, calls, async (table) => db[table].findMany({}));
        });
    });
});

describe.each(GATED)("$name guards a db derived from another", (scenario) => {
    it("answers every table through the outermost wrapper when middleware put Object.create(ctx.db) in between", async () => {
        expect.assertions(1);

        const { base, calls } = makeBase();
        // Own copies of the methods, as a wrapper that overrides them has: `copyDatabaseEntries` reads own keys only.
        const derived = Object.assign(Object.create(base) as Record<PropertyKey, any>, Object.fromEntries(METHODS.map((method) => [method, base[method]])));

        await run(scenario, derived, async (state) => {
            const db = outermost(state);

            await assertGuarded(scenario, calls, async (table) => db[table].findMany({}));
        });
    });
});

describe("overrides win over the base's methods", () => {
    it.each([
        ["rls", METHODS],
        ["rls([])", METHODS],
        ["mask", MASK_OVERRIDES],
        ["storage", ["system"]],
    ])("%s", async (name, overrides) => {
        expect.assertions(1);

        const { base } = makeBase();

        await run(byName(name), base, (state) => {
            const db = outermost(state);

            expect(overrides.filter((method) => db[method] === base[method])).toStrictEqual([]);
        });
    });
});
