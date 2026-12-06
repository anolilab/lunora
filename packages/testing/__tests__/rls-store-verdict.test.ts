/**
 * The RLS gate and the real store together: a column a write leaves out and a `v.from` schema default fills in is
 * judged by the policy on the row the store writes. The gate alone cannot see it, so a replace that leaves an allowed
 * policy column to its default is admitted, and an insert whose default the policy denies is refused.
 */
import type { Middleware, Policy } from "@lunora/server";
import { definePolicies, definePolicy, defineSchema, defineTable, initLunora, rls, v } from "@lunora/server";
import { afterEach, describe, expect, it } from "vitest";

import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const { mutation } = initLunora.dataModel().create();

/** See `rls-enforcement.test.ts`: the raw builder types `ctx.db` nominally, so the middleware is cast once here. */
const rlsForTest = <Context>(policies: ReadonlyArray<Policy<Context>>): Middleware<any, any> =>
    (rls as unknown as (p: ReadonlyArray<Policy<Context>>) => Middleware<any, any>)(policies);

/** A string schema with its own default: an absent value becomes `fallback`. */
const defaultsTo = (fallback: string) => {
    return {
        "~standard": {
            types: undefined as unknown as { input: string | undefined; output: string },
            validate: (value: unknown) => {
                if (value === undefined) {
                    return { value: fallback };
                }

                return typeof value === "string" ? { value } : { issues: [{ message: "expected a string" }] };
            },
            vendor: "test",
            version: 1 as const,
        },
    };
};

const schema = defineSchema({
    docs: defineTable({ tenant: v.from(defaultsTo("alice")), title: v.string() }),
    notes: defineTable({ owner: v.from(defaultsTo("bob")), title: v.string() }),
}).rls("required");

const policies = definePolicies([
    definePolicy({ on: "read", table: "docs", when: () => true }),
    definePolicy({
        on: "update",
        table: "docs",
        when: () => {
            return { tenant: "alice" };
        },
    }),
    definePolicy({ on: "read", table: "notes", when: () => true }),
    definePolicy({ on: "insert", table: "notes", when: ({ row }) => row?.["owner"] !== "bob" }),
]);

type Writer = {
    insert: (table: string, document: Record<string, unknown>) => Promise<string>;
    replace: (table: string, id: string, document: Record<string, unknown>) => Promise<void>;
};

const replaceDoc = mutation
    .use(rlsForTest(policies))
    .input({ id: v.string(), tenant: v.optional(v.string()), title: v.string() })
    .mutation(async ({ args, ctx }) => {
        const { id, ...document } = args;

        await (ctx.db as unknown as Writer).replace("docs", id, document);
    });

const insertNote = mutation
    .use(rlsForTest(policies))
    .input({ owner: v.optional(v.string()), title: v.string() })
    .mutation(async ({ args, ctx }) => (ctx.db as unknown as Writer).insert("notes", args));

const harnesses = trackHarnesses();

describe("lunoraTest — RLS verdicts taken by the store", () => {
    afterEach(() => {
        harnesses.closeAll();
    });

    it("admits a replace whose default fills an allowed policy column, and refuses one that moves the row out", async () => {
        expect.assertions(3);

        const t = lunoraTest(schema);

        harnesses.track(t);

        const id = await t.run(async (ctx) => (ctx.db as unknown as Writer).insert("docs", { tenant: "alice", title: "a" }));

        await t.mutation(replaceDoc, { id, title: "b" });

        await expect(
            t.run(async (ctx) => (ctx.db as unknown as { get: (table: string, id: string) => Promise<unknown> }).get("docs", id)),
        ).resolves.toMatchObject({ tenant: "alice", title: "b" });
        await expect(t.mutation(replaceDoc, { id, tenant: "bob", title: "c" })).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(
            t.run(async (ctx) => (ctx.db as unknown as { get: (table: string, id: string) => Promise<unknown> }).get("docs", id)),
        ).resolves.toMatchObject({ tenant: "alice", title: "b" });
    });

    it("refuses an insert whose default the policy denies, and stores nothing", async () => {
        expect.assertions(3);

        const t = lunoraTest(schema);

        harnesses.track(t);

        await expect(t.mutation(insertNote, { title: "a" })).rejects.toMatchObject({ code: "FORBIDDEN", message: "insert denied by policy" });
        await expect(t.mutation(insertNote, { owner: "carol", title: "b" })).resolves.toEqual(expect.any(String));
        await expect(t.run(async (ctx) => ctx.db.query("notes").collect())).resolves.toMatchObject([{ owner: "carol", title: "b" }]);
    });
});
