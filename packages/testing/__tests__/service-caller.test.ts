import { defineSchema, defineTable, initLunora, v } from "@lunora/server";
import { afterEach, describe, expect, it } from "vitest";

import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const schema = defineSchema({
    notes: defineTable({ body: v.string() }),
});

const { internalMutation } = initLunora.dataModel().create();

const harnesses = trackHarnesses();

const callerOf = (ctx: { caller: unknown }): unknown => ctx.caller;

describe("ctx.caller in the harness", () => {
    afterEach(() => {
        harnesses.closeAll();
    });

    it("is null on every context by default, as a request that carried no token", async () => {
        expect.assertions(3);

        const t = harnesses.track(lunoraTest(schema));

        await expect(t.query((ctx) => callerOf(ctx))).resolves.toBeNull();
        await expect(t.mutation((ctx) => callerOf(ctx))).resolves.toBeNull();
        await expect(t.action((ctx) => callerOf(ctx))).resolves.toBeNull();
    });

    it("reports the caller the suite says it is, on query, mutation and action", async () => {
        expect.assertions(3);

        const t = harnesses.track(lunoraTest(schema, { caller: { app: "dashboard", depth: 1 } }));

        await expect(t.query((ctx) => callerOf(ctx))).resolves.toStrictEqual({ app: "dashboard", depth: 1 });
        await expect(t.mutation((ctx) => callerOf(ctx))).resolves.toStrictEqual({ app: "dashboard", depth: 1 });
        await expect(t.action((ctx) => callerOf(ctx))).resolves.toStrictEqual({ app: "dashboard", depth: 1 });
    });

    it("views one test as another caller, and as no caller, over the same data", async () => {
        expect.assertions(4);

        const t = harnesses.track(lunoraTest(schema));
        const reports = t.withCaller({ app: "reports", depth: 2 });

        await reports.mutation(async (ctx) => ctx.db.insert("notes", { body: "from reports" }));

        await expect(reports.query((ctx) => callerOf(ctx))).resolves.toStrictEqual({ app: "reports", depth: 2 });
        await expect(t.query((ctx) => callerOf(ctx))).resolves.toBeNull();
        await expect(reports.withCaller(null).query((ctx) => callerOf(ctx))).resolves.toBeNull();
        await expect(t.query((ctx) => ctx.db.query("notes").collect())).resolves.toHaveLength(1);
    });

    it("does not hand a scheduled job the suite's caller: a job is no longer a service call", async () => {
        expect.assertions(2);

        const jobCallers: unknown[] = [];
        const record = internalMutation.mutation(({ ctx }) => {
            jobCallers.push(callerOf(ctx as unknown as { caller: unknown }));
        });
        const t = harnesses.track(lunoraTest(schema, { caller: { app: "dashboard", depth: 1 }, functions: { "jobs:record": record } }));

        await t.mutation(async (ctx) => {
            await ctx.scheduler.runAfter(0, "jobs:record", {});
        });
        await t.scheduler.runPending();

        await expect(t.query((ctx) => callerOf(ctx))).resolves.toStrictEqual({ app: "dashboard", depth: 1 });
        expect(jobCallers).toStrictEqual([null]);
    });

    it("keeps the caller through withIdentity, and the identity through withCaller", async () => {
        expect.assertions(3);

        const t = harnesses.track(lunoraTest(schema, { caller: { app: "dashboard", depth: 1 } }));
        const asUser = t.withIdentity({ userId: "u1" });

        await expect(asUser.query((ctx) => callerOf(ctx))).resolves.toStrictEqual({ app: "dashboard", depth: 1 });
        await expect(asUser.withCaller({ app: "reports", depth: 1 }).query((ctx) => ctx.auth.userId)).resolves.toBe("u1");
        await expect(asUser.withCaller(null).query((ctx) => callerOf(ctx))).resolves.toBeNull();
    });
});
