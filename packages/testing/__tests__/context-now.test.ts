import { defineSchema, defineTable, initLunora, v } from "@lunora/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const { action, mutation, query } = initLunora.dataModel().create();

const schema = defineSchema({
    stamps: defineTable({ at: v.number() }),
});

/** Reads `ctx.now` the way a handler does; production captures it per execution. */
const stamp = mutation.input({}).mutation(async ({ ctx }) => await ctx.db.insert("stamps", { at: ctx.now }));

const harnesses = trackHarnesses();

const start = (options?: Parameters<typeof lunoraTest>[1]): ReturnType<typeof lunoraTest> => harnesses.track(lunoraTest(schema, options));

describe("ctx.now in the harness", () => {
    afterEach(() => {
        vi.useRealTimers();
        harnesses.closeAll();
    });

    it("reads the clock per execution, so a clock moved after setup is seen", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ now: 1000, toFake: ["Date"] });

        const t = start();

        vi.setSystemTime(5000);

        const id = await t.mutation(stamp, {});
        const row = await t.run(async (ctx) => await ctx.db.get("stamps", id));

        expect(row).toMatchObject({ at: 5000 });

        vi.setSystemTime(9000);
        await t.mutation(stamp, {});

        const ats = await t.run(async (ctx) => {
            const rows = await ctx.db.query("stamps").collect();

            return rows.map((entry) => entry.at);
        });

        expect(ats).toStrictEqual([5000, 9000]);
    });

    it("holds one clock for the whole run, even when the clock moves mid-run", async () => {
        expect.assertions(1);

        vi.useFakeTimers({ now: 1000, toFake: ["Date"] });

        const twice = mutation.input({}).mutation(async ({ ctx }) => {
            const before = ctx.now;

            vi.setSystemTime(7000);

            return [before, ctx.now];
        });

        const t = start();

        await expect(t.mutation(twice, {})).resolves.toStrictEqual([1000, 1000]);
    });

    describe("of a call an action composes", () => {
        const now = query.input({}).query(({ ctx }) => ctx.now);
        const mutationNow = mutation.input({}).mutation(({ ctx }) => ctx.now);

        /** Calls each function at its start and again after ten seconds of work. */
        const working = action.input({}).action(async ({ ctx }) => {
            const before = [await ctx.runMutation(mutationNow, {}), await ctx.runQuery(now, {})];

            vi.setSystemTime(Date.now() + 10_000);

            return { after: [await ctx.runMutation(mutationNow, {}), await ctx.runQuery(now, {})], before, own: ctx.now };
        });

        it("begins at the call, while the action keeps its own start", async () => {
            expect.assertions(1);

            vi.useFakeTimers({ now: 1000, toFake: ["Date"] });

            await expect(start().action(working, {})).resolves.toStrictEqual({ after: [11_000, 11_000], before: [1000, 1000], own: 1000 });
        });

        it("counts from the fire time in a scheduled action", async () => {
            expect.assertions(1);

            vi.useFakeTimers({ now: 1000, toFake: ["Date"] });

            const seen: unknown[] = [];
            const scheduled = action.input({}).action(async ({ ctx }) => {
                seen.push(await ctx.runMutation(mutationNow, {}));
                vi.setSystemTime(Date.now() + 10_000);
                seen.push(await ctx.runMutation(mutationNow, {}), ctx.now);
            });
            const t = start({ functions: { "jobs:scheduled": scheduled } });

            await t.run(async (ctx) => {
                await ctx.scheduler.runAfter(60_000, "jobs:scheduled", {});
            });
            await t.scheduler.advance(60_000);

            expect(seen).toStrictEqual([61_000, 71_000, 61_000]);
        });

        it("keeps a fixed options.now", async () => {
            expect.assertions(1);

            vi.useFakeTimers({ now: 1000, toFake: ["Date"] });

            await expect(start({ now: 42 }).action(working, {})).resolves.toStrictEqual({ after: [42, 42], before: [42, 42], own: 42 });
        });
    });

    it("shares the clock of a mutation with what it composes", async () => {
        expect.assertions(1);

        vi.useFakeTimers({ now: 1000, toFake: ["Date"] });

        const inner = mutation.input({}).mutation(({ ctx }) => ctx.now);
        const outer = mutation.input({}).mutation(async ({ ctx }) => {
            vi.setSystemTime(7000);

            return [ctx.now, await ctx.runMutation(inner, {})];
        });

        await expect(start().mutation(outer, {})).resolves.toStrictEqual([1000, 1000]);
    });

    it("keeps a fixed options.now for every context", async () => {
        expect.assertions(1);

        const t = start({ now: 42 });

        const id = await t.mutation(stamp, {});

        await expect(t.run(async (ctx) => await ctx.db.get("stamps", id))).resolves.toMatchObject({ at: 42 });
    });
});
