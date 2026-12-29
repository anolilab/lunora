import { describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import type { Middleware, Policy } from "../src/index";
import { bindTableFacade, definePolicy, initLunora, rls } from "../src/index";

/**
 * What does `.use(rls(policies))` cost per query call? The middleware
 * computes the effective `baseWhere` once per request, wraps `ctx.db`, and
 * leaves writes / reads gated. The wrap itself runs even when no policy
 * matches the read; the AND-merge runs when one returns a `WhereInput`.
 *
 * - **baseline** — same query handler, no RLS in the chain. The dispatch floor.
 * - **rls(true)** — policy returns `true`; wrapper installs but no `baseWhere`
 * is merged.
 * - **rls(predicate)** — policy returns a `WhereInput`; full AND-merge happens
 * per read.
 *
 * Each bench invokes the registered handler with a fresh ctx — that's
 * exactly what a per-request dispatch does in production.
 */

interface FakeWriter {
    count: (tableName: string, whereOrArgs?: unknown) => Promise<number>;
    delete: (id: string) => Promise<void>;
    findFirst: (tableName: string, args?: unknown) => Promise<Record<string, unknown> | null>;
    findFirstOrThrow: (tableName: string, args?: unknown) => Promise<Record<string, unknown>>;
    findMany: (tableName: string, args?: unknown) => Promise<{ continueCursor: null | string; isDone: boolean; page: Record<string, unknown>[] }>;
    get: (id: string) => Promise<Record<string, unknown> | null>;
    insert: (tableName: string, document: Record<string, unknown>) => Promise<string>;
    patch: (id: string, patch: Record<string, unknown>) => Promise<void>;
    query: (tableName: string) => never;
    replace: (id: string, document: Record<string, unknown>) => Promise<void>;
}

const createFakeWriter = (): FakeWriter => {
    return {
        async count() {
            return 0;
        },

        async delete() {
            /* noop */
        },

        async findFirst() {
            return null;
        },

        async findFirstOrThrow(tableName) {
            throw new Error(`not found: ${tableName}`);
        },

        async findMany() {
            return { continueCursor: null, isDone: true, page: [] };
        },

        async get() {
            return null;
        },

        async insert() {
            return "new-id";
        },

        async patch() {
            /* noop */
        },

        query() {
            throw new Error("query() not used in this bench");
        },

        async replace() {
            /* noop */
        },
    };
};

const lunora = initLunora.dataModel<Record<string, never>>().create();

interface BenchContext {
    auth: { roles?: ReadonlyArray<string>; userId: null | string };
    db: FakeWriter;
}

const buildContext = (): BenchContext => {
    return { auth: { roles: [], userId: "user_42" }, db: createFakeWriter() };
};

// 60 facade-bound tables: the per-request rebind cost scales with schema size.
const buildFacadeContext = (): BenchContext => {
    const context = buildContext();
    const db = context.db as unknown as Record<string, unknown>;

    for (let index = 0; index < 60; index += 1) {
        db[`table${String(index)}`] = bindTableFacade(context.db as never, `table${String(index)}`);
    }

    return context;
};

// Built once: the cost under test is the per-request rebind, not the runtime's own binding.
const facadeContext = buildFacadeContext();

// The procedure builder types `ctx.db` nominally; the RLS middleware signature
// is structural, so a permissive cast is needed in the bench harness to attach
// it without dragging the full DataModel typing in here. Same pattern the test
// harness uses (`rlsForTest`).
const rlsAsAny = <Context>(policies: ReadonlyArray<Policy<Context>>): Middleware<any, any> =>
    (rls as unknown as (p: ReadonlyArray<Policy<Context>>) => Middleware<any, any>)(policies);

const baselineHandler = lunora.query.query(async ({ ctx }) => {
    // Two reads — most queries touch more than one table. The procedure
    // builder types `ctx.db` nominally as `DatabaseReader`; the structural
    // writer (which carries `findMany`/`findFirst`) is what the RLS-wrapped
    // variants see. Cast through `BenchCtx["db"]` here so the bench measures
    // the same surface in every variant.
    const reader = ctx.db as unknown as BenchContext["db"];

    await reader.findMany("documents", { where: { ownerId: "user_42" } });
    await reader.findFirst("users", { where: { _id: "user_42" } });

    return null;
});

const policyTrue = definePolicy<BenchContext>({
    on: "read",
    table: "documents",
    when: () => true,
});

const policyPredicate = definePolicy<BenchContext>({
    on: "read",
    table: "documents",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});

const rlsTrueHandler = lunora.query.use(rlsAsAny<BenchContext>([policyTrue])).query(async ({ ctx }) => {
    await ctx.db.findMany("documents", { where: { ownerId: "user_42" } });
    await ctx.db.findFirst("users", { where: { _id: "user_42" } });

    return null;
});

const rlsPredicateHandler = lunora.query.use(rlsAsAny<BenchContext>([policyPredicate])).query(async ({ ctx }) => {
    await ctx.db.findMany("documents", { where: { ownerId: "user_42" } });
    await ctx.db.findFirst("users", { where: { _id: "user_42" } });

    return null;
});

describe("rls() middleware — per-query overhead", () => {
    test("baseline: no RLS in the chain ×10000", async ({ bench }) => {
        await bench(
            "baseline: no RLS in the chain ×10000",
            batchedAsync(10_000, async () => {
                await baselineHandler.handler(buildContext(), {});
            }),
        ).run();
    });

    test("rls(true): wrapper installs, no baseWhere merged ×1000", async ({ bench }) => {
        await bench(
            "rls(true): wrapper installs, no baseWhere merged ×1000",
            batchedAsync(1000, async () => {
                await rlsTrueHandler.handler(buildContext(), {});
            }),
        ).run();
    });

    test("rls(true) over a 60-table schema: facade rebind cost ×100", async ({ bench }) => {
        await bench(
            "rls(true) over a 60-table schema: facade rebind cost ×100",
            batchedAsync(100, async () => {
                await rlsTrueHandler.handler(facadeContext, {});
            }),
        ).run();
    });

    test("rls(predicate): full WhereInput AND-merge per read ×1000", async ({ bench }) => {
        await bench(
            "rls(predicate): full WhereInput AND-merge per read ×1000",
            batchedAsync(1000, async () => {
                await rlsPredicateHandler.handler(buildContext(), {});
            }),
        ).run();
    });
});
