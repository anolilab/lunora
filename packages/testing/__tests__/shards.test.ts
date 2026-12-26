import type { EventEmitter, MutationCtx } from "@lunora/server";
import { defineEvents, defineListener, defineSchema, defineTable, initLunora, v } from "@lunora/server";
import { afterEach, describe, expect, it } from "vitest";

import type { LunoraTestOptions, TestHarness } from "../src/index";
import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const { action, internalMutation, mutation, query } = initLunora.dataModel().create();

const schema = defineSchema({
    // A named `.global()` database, next to the default one `plans` lives in.
    audits: defineTable({ note: v.string(), planId: v.id("plans") })
        .global({ database: "audit" })
        .relations((r) => {
            return { plan: r.one("plans", { field: "planId" }) };
        }),
    coupons: defineTable({ code: v.string() }).global().index("by_code", ["code"], { unique: true }),
    orders: defineTable({ note: v.string(), tenant: v.string() })
        .shardBy("tenant")
        .triggers((t) => {
            return {
                onRush: t.afterInsert(async (context, event) => {
                    if (event.doc.note === "rush") {
                        await context.scheduler.runAfter(0, "orders:record", { note: "rushed" });
                    }
                }),
            };
        }),
    plans: defineTable({ createdBy: v.string().serverDefault(({ auth }) => auth.userId ?? "nobody"), name: v.string() })
        .global()
        .index("by_name", ["name"], { unique: true })
        .triggers((t) => {
            return {
                onSale: t.afterInsert(async (context, event) => {
                    if (event.doc.name === "sale") {
                        await context.scheduler.runAfter(0, "orders:record", { note: "sale started" });
                    }
                }),
            };
        }),
});

const events = defineEvents({ orderPlaced: v.object({ note: v.string() }) });

/** The scheduled target: it writes to the shard it runs on, so the row says where the job landed. */
const record = internalMutation.input({ note: v.string() }).mutation(async ({ args, ctx }) => {
    await ctx.db.insert("orders", { note: args.note, tenant: ctx.shardKey });
});

const onOrderPlaced = defineListener(events.orderPlaced, {
    handler: async ({ ctx, payload }) => {
        await ctx.runMutation(record, { note: payload.note });
    },
});

const place = mutation.input({ note: v.string() }).mutation(async ({ args, ctx }) => {
    await ctx.db.insert("orders", { note: args.note, tenant: ctx.shardKey });
});

const target = { note: v.string(), shardKey: v.optional(v.union(v.string(), v.null())) };

const schedule = mutation.input(target).mutation(async ({ args, ctx }) => {
    await ctx.scheduler.runAfter(0, "orders:record", { note: args.note }, "shardKey" in args ? { shardKey: args.shardKey } : {});
});

const scheduleFromAction = action.input(target).action(async ({ args, ctx }) => {
    await ctx.scheduler.runAfter(0, "orders:record", { note: args.note }, "shardKey" in args ? { shardKey: args.shardKey } : {});
});

const orders = query.query(async ({ ctx }) => {
    const rows = await ctx.db.query("orders").collect();

    // Rows written in one millisecond come back in the order of their random ids, so sort by note.
    return rows.map((row) => String(row.note)).toSorted((a, b) => a.localeCompare(b));
});

/** A `.global()` table is read with `findMany`: D1 has no fluent `query()` reader. The untyped builders do not declare it. */
const findPage = async (context: { db: unknown }, table: string, options: object = {}): Promise<Record<string, unknown>[]> => {
    const { page } = await (context.db as { findMany: (table: string, options: object) => Promise<{ page: Record<string, unknown>[] }> }).findMany(
        table,
        options,
    );

    return page;
};

const plans = query.query(async ({ ctx }) => {
    const rows = await findPage(ctx, "plans");

    return rows.map((row) => `${String(row.name)} by ${String(row.createdBy)}`);
});

const addPlan = mutation.input({ fail: v.optional(v.boolean()), name: v.string() }).mutation(async ({ args, ctx }) => {
    await ctx.db.insert("orders", { note: `plan ${args.name}`, tenant: ctx.shardKey });
    await ctx.db.insert("plans", { name: args.name });

    if (args.fail === true) {
        throw new Error("rolled back");
    }
});

const functions = { "orders:onOrderPlaced": onOrderPlaced, "orders:record": record };

const harnesses = trackHarnesses();

const start = (options: LunoraTestOptions = {}): TestHarness => harnesses.track(lunoraTest(schema, { functions, ...options }));

describe("lunoraTest shards", () => {
    afterEach(() => {
        harnesses.closeAll();
    });

    describe("t.forShard", () => {
        it("keeps each shard's rows to itself", async () => {
            expect.assertions(4);

            const t = start();

            await t.forShard("org_1").mutation(place, { note: "one" });
            await t.forShard("org_2").mutation(place, { note: "two" });

            await expect(t.forShard("org_1").query(orders, {})).resolves.toStrictEqual(["one"]);
            await expect(t.forShard("org_2").query(orders, {})).resolves.toStrictEqual(["two"]);
            await expect(t.query(orders, {})).resolves.toStrictEqual([]);
            await expect(t.forShard("org_1").query(async (ctx) => ctx.shardKey)).resolves.toBe("org_1");
        });

        it("starts on the default shard, or on the one options.shardKey names", async () => {
            expect.assertions(2);

            const root = start();
            const tenant = start({ shardKey: "org_1" });

            await root.mutation(place, { note: "root" });
            await tenant.mutation(place, { note: "tenant" });

            await expect(root.forShard("__root__").query(orders, {})).resolves.toStrictEqual(["root"]);
            await expect(tenant.forShard("org_1").query(orders, {})).resolves.toStrictEqual(["tenant"]);
        });

        it("keeps the identity and caller of the view, and the shard through withIdentity and withCaller", async () => {
            expect.assertions(2);

            const caller = { env: "production", service: "billing" } as never;
            const t = start();
            const see = async (view: TestHarness): Promise<unknown> => view.query(async (ctx) => [ctx.auth.userId, ctx.caller, ctx.shardKey]);

            await expect(see(t.withIdentity({ userId: "ada" }).withCaller(caller).forShard("org_1"))).resolves.toStrictEqual(["ada", caller, "org_1"]);
            await expect(see(t.forShard("org_1").withIdentity({ userId: "ada" }).withCaller(caller))).resolves.toStrictEqual(["ada", caller, "org_1"]);
        });

        it("closes every shard and the global databases from any view, and opens none afterwards", async () => {
            expect.assertions(4);

            const t = start();
            const tenant = t.forShard("org_1");

            tenant.close();

            await expect(t.query(orders, {})).rejects.toThrow("not open");
            await expect(t.query(plans, {})).rejects.toThrow("not open");
            expect(() => {
                t.close();
            }).not.toThrow();
            expect(() => t.forShard("org_2")).toThrow('cannot open shard "org_2": this harness is closed');
        });
    });

    describe(".global() tables", () => {
        it("are shared by every shard, and stamp the writing identity", async () => {
            expect.assertions(3);

            const t = start();

            await t.forShard("org_1").withIdentity({ userId: "ada" }).mutation(addPlan, { name: "pro" });

            await expect(t.forShard("org_2").query(plans, {})).resolves.toStrictEqual(["pro by ada"]);
            await expect(t.query(plans, {})).resolves.toStrictEqual(["pro by ada"]);
            // The unique index spans the shards too.
            await expect(t.forShard("org_2").mutation(addPlan, { name: "pro" })).rejects.toMatchObject({ code: "CONFLICT" });
        });

        it("keep a write whose mutation rolled back, as D1 does", async () => {
            expect.assertions(2);

            const t = start();

            await expect(t.mutation(addPlan, { fail: true, name: "pro" })).rejects.toThrow("rolled back");

            await expect(Promise.all([t.query(orders, {}), t.query(plans, {})])).resolves.toStrictEqual([[], ["pro by nobody"]]);
        });

        it("load a relation into another named database", async () => {
            expect.assertions(1);

            const t = start();

            await t.forShard("org_1").run(async (ctx) => {
                const planId = await ctx.db.insert("plans", { name: "pro" });

                await ctx.db.insert("audits", { note: "added", planId });
            });

            const audits = await t.forShard("org_2").query(async (ctx) => findPage(ctx, "audits", { with: { plan: true } }));

            expect(audits).toMatchObject([{ note: "added", plan: { name: "pro" } }]);
        });

        it("store none of an insertMany that breaches a unique index, as a D1 batch does", async () => {
            expect.assertions(2);

            const t = start();

            await expect(t.run(async (ctx) => ctx.db.insertMany("coupons", [{ code: "a" }, { code: "b" }, { code: "a" }]))).rejects.toMatchObject({
                code: "CONFLICT",
            });
            await expect(t.query(async (ctx) => findPage(ctx, "coupons"))).resolves.toStrictEqual([]);
        });

        it("stay behind the RLS guard", async () => {
            expect.assertions(2);

            const guarded = defineSchema({ plans: defineTable({ name: v.string() }).global() }).rls("required");
            const t = harnesses.track(lunoraTest(guarded));

            await t.run(async (ctx) => ctx.db.insert("plans", { name: "pro" }));

            // `t.run` holds the unguarded writer, so the row is there and the guard is what refuses the procedure.
            await expect(t.run(async (ctx) => findPage(ctx, "plans"))).resolves.toMatchObject([{ name: "pro" }]);
            await expect(
                t.query(
                    query.query(async ({ ctx }) => findPage(ctx, "plans")),
                    {},
                ),
            ).rejects.toMatchObject({ code: "RLS_REQUIRED" });
        });

        it("reach a subscriber on another shard", async () => {
            expect.assertions(2);

            const t = start();
            const subscription = t.forShard("org_2").subscribe(plans, {});

            await expect(subscription.next()).resolves.toMatchObject({ value: [] });

            await t.forShard("org_1").mutation(addPlan, { name: "pro" });

            await expect(subscription.next()).resolves.toMatchObject({ value: ["pro by nobody"] });

            await subscription.return();
        });

        it.each([
            ["a mutation that rolls back", async (view: TestHarness) => view.mutation(addPlan, { fail: true, name: "pro" }).catch(() => undefined)],
            ["an action", async (view: TestHarness) => view.action(async (ctx) => (ctx as unknown as MutationCtx).db.insert("plans", { name: "pro" }))],
        ])("written by %s reach a subscriber that holds an older snapshot", async (_, write) => {
            expect.assertions(2);

            const t = start();
            const subscription = t.subscribe(plans, {});

            await expect(subscription.next()).resolves.toMatchObject({ value: [] });

            // Buffers an empty snapshot, which only a new notification replaces.
            await t.mutation(place, { note: "unrelated" });
            await write(t.forShard("org_1"));

            await expect(subscription.next()).resolves.toMatchObject({ value: ["pro by nobody"] });

            await subscription.return();
        });
    });

    describe("an empty shard key", () => {
        it("is refused, since its jobs would run on the default shard", () => {
            expect.assertions(2);

            const t = start();

            expect(() => t.forShard("")).toThrow("a shard key must not be empty");
            expect(() => start({ shardKey: "" })).toThrow("a shard key must not be empty");
        });
    });

    describe("a scheduled job", () => {
        /** What each shard holds once every pending job ran. */
        const landed = async (t: TestHarness): Promise<Record<string, unknown>> => {
            await t.scheduler.runPending();

            return {
                org_1: await t.forShard("org_1").query(orders, {}),
                org_2: await t.forShard("org_2").query(orders, {}),
                root: await t.forShard("__root__").query(orders, {}),
            };
        };

        it.each([
            ["a mutation", async (view: TestHarness, args: { note: string; shardKey?: string | null }) => view.mutation(schedule, args)],
            ["an action", async (view: TestHarness, args: { note: string; shardKey?: string | null }) => view.action(scheduleFromAction, args)],
        ])("scheduled by %s runs on the scheduling shard, the shard it names, or the default one for null", async (_, run) => {
            expect.assertions(2);

            // The harness itself starts on a tenant's shard, so the default shard is not simply the first one.
            const t = start({ shardKey: "org_1" });

            await run(t, { note: "own" });
            await run(t, { note: "named", shardKey: "org_2" });
            await run(t, { note: "default", shardKey: null });

            expect(t.scheduler.list().map((job) => job.shardKey)).toStrictEqual(["org_1", "org_2", undefined]);
            await expect(landed(t)).resolves.toStrictEqual({ org_1: ["own"], org_2: ["named"], root: ["default"] });
        });

        it("schedules its own follow-up on the shard it runs on", async () => {
            expect.assertions(1);

            const t = start({ functions: { ...functions, "orders:relay": schedule } });

            await t.run(async (ctx) => ctx.scheduler.runAfter(0, "orders:relay", { note: "relayed" }, { shardKey: "org_2" }));
            await t.scheduler.runPending();

            await expect(landed(t)).resolves.toStrictEqual({ org_1: [], org_2: ["relayed"], root: [] });
        });

        it("carries an emit to its listener on the emitting shard", async () => {
            expect.assertions(1);

            const t = start({ events });

            await t
                .forShard("org_1")
                .mutation(async (ctx) => (ctx as unknown as { events: EventEmitter<typeof events> }).events.emit("orderPlaced", { note: "heard" }));

            await expect(landed(t)).resolves.toStrictEqual({ org_1: ["heard"], org_2: [], root: [] });
        });

        it("scheduled by a trigger runs on the shard whose write fired it, a .global() write included", async () => {
            expect.assertions(1);

            const t = start();

            await t.forShard("org_1").mutation(place, { note: "rush" });
            await t.forShard("org_2").run(async (ctx) => ctx.db.insert("plans", { name: "sale" }));

            await expect(landed(t)).resolves.toStrictEqual({ org_1: ["rush", "rushed"], org_2: ["sale started"], root: [] });
        });

        it("scheduled by a .global() trigger survives the rollback its row survives", async () => {
            expect.assertions(2);

            const t = start();

            // The shard trigger's job goes with its row; the global one's stays with its own.
            await expect(
                t.forShard("org_1").mutation(async (ctx) => {
                    await ctx.db.insert("orders", { note: "rush", tenant: "org_1" });
                    await ctx.db.insert("plans", { name: "sale" });

                    throw new Error("rolled back");
                }),
            ).rejects.toThrow("rolled back");
            await expect(landed(t)).resolves.toStrictEqual({ org_1: ["sale started"], org_2: [], root: [] });
        });

        it("answers a repeated dedup key per shard, where the receiver keeps its replay row", async () => {
            expect.assertions(1);

            const t = start();
            const keyed = async (shardKey: string): Promise<unknown> =>
                t.forShard(shardKey).run(async (ctx) => ctx.scheduler.runAfter(0, "orders:record", { note: "keyed" }, { dedupKey: "once" }));

            await keyed("org_1");
            await keyed("org_1");
            await keyed("org_2");

            await expect(landed(t)).resolves.toStrictEqual({ org_1: ["keyed"], org_2: ["keyed"], root: [] });
        });

        it("is listed and cancelled from any shard, since they share one scheduler", async () => {
            expect.assertions(3);

            const t = start();
            const id = await t.forShard("org_1").run(async (ctx) => ctx.scheduler.runAfter(0, "orders:record", { note: "gone" }));

            await expect(t.forShard("org_2").query(async (ctx) => ctx.db.system.query("_scheduled_functions").collect())).resolves.toMatchObject([{ id }]);

            await expect(t.forShard("org_2").run(async (ctx) => ctx.scheduler.cancel(id))).resolves.toStrictEqual({ cancelled: true });
            await expect(landed(t)).resolves.toStrictEqual({ org_1: [], org_2: [], root: [] });
        });
    });
});
