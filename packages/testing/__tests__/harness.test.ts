import { defineSchema, defineTable, initLunora, v } from "@lunora/server";
import { afterEach, describe, expect, it } from "vitest";

import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const { internalMutation, mutation, query } = initLunora.dataModel().create();

const schema = defineSchema({
    messages: defineTable({
        author: v.string(),
        body: v.string(),
    }),
});

const send = mutation
    .input({ author: v.string(), body: v.string() })
    .mutation(async ({ args, ctx }) => ctx.db.insert("messages", { author: args.author, body: args.body }));

const list = query.query(async ({ ctx }) => ctx.db.query("messages").collect());

const whoAmI = query.query(({ ctx }) => ctx.auth.userId);

// ctx.storage is still a v1 stub — used to verify the "not available" error path.
const touchStorage = mutation.mutation(async ({ ctx }) => ctx.storage.getUrl("fake-id"));

const internalSend = internalMutation
    .input({ author: v.string(), body: v.string() })
    .mutation(async ({ args, ctx }) => ctx.db.insert("messages", { author: args.author, body: args.body }));

// A public mutation that routes through ctx.runMutation to the internal one,
// modelling prod's trusted system dispatch (where internals are reachable).
const sendViaInternal = mutation
    .input({ author: v.string(), body: v.string() })
    .mutation(async ({ args, ctx }) => ctx.runMutation(internalSend, { author: args.author, body: args.body }));

// Track every harness so each test's in-memory SQLite handle is closed in
// afterEach — exercising the harness `close()` API and leaking no native handles.
const harnesses = trackHarnesses();

const start = (): ReturnType<typeof lunoraTest> => {
    const t = lunoraTest(schema);

    harnesses.track(t);

    return t;
};

describe("lunoraTest", () => {
    afterEach(() => {
        harnesses.closeAll();
    });

    it("reads back a row written by a mutation", async () => {
        expect.assertions(2);

        const t = start();

        await t.mutation(send, { author: "ada", body: "hi" });

        const rows = await t.query(list, {});

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ author: "ada", body: "hi" });
    });

    it("exposes direct db access via run", async () => {
        expect.assertions(1);

        const t = start();

        await t.run(async (ctx) => ctx.db.insert("messages", { author: "grace", body: "from run" }));

        const rows = await t.query(list, {});

        expect(rows).toHaveLength(1);
    });

    it("reflects the injected identity via withIdentity and persists writes across the scope", async () => {
        expect.assertions(3);

        const t = start();

        await expect(t.query(whoAmI, {})).resolves.toBeNull();

        const scoped = t.withIdentity({ userId: "u1" });

        await expect(scoped.query(whoAmI, {})).resolves.toBe("u1");

        // A write under the scoped accessor must be visible from the base harness
        // (they share one in-memory SQLite handle).
        await scoped.mutation(send, { author: "u1", body: "scoped write" });

        const rows = await t.query(list, {});

        expect(rows).toHaveLength(1);
    });

    it("runs an inline query function", async () => {
        expect.assertions(1);

        const t = start();

        await t.mutation(send, { author: "ada", body: "one" });
        await t.mutation(send, { author: "ada", body: "two" });

        const count = await t.query(async (ctx) => {
            const rows = await ctx.db.query("messages").collect();

            return rows.length;
        });

        expect(count).toBe(2);
    });

    it("inserts, patches, and deletes a batch through ctx.db in one handler", async () => {
        expect.assertions(4);

        const t = start();

        const ids = await t.run(async (ctx) =>
            ctx.db.insertMany("messages", [
                { author: "ada", body: "one" },
                { author: "ada", body: "two" },
                { author: "grace", body: "three" },
            ]),
        );

        expect(ids).toHaveLength(3);
        await expect(t.query(list, {})).resolves.toHaveLength(3);

        await t.run(async (ctx) =>
            ctx.db.patchMany("messages", [
                { id: ids[0]!, patch: { body: "one!" } },
                { id: ids[1]!, patch: { body: "two!" } },
            ]),
        );

        const result = await t.run(async (ctx) => ctx.db.deleteMany("messages", [ids[2]!]));

        expect(result).toStrictEqual({ deleted: 1 });
        await expect(t.query(list, {})).resolves.toHaveLength(2);
    });

    it("rejects an over-limit batch up front", async () => {
        expect.assertions(1);

        const t = start();
        const tooMany = Array.from({ length: 3 }, (_, index) => {
            return { author: "ada", body: `m${String(index)}` };
        });

        await expect(t.run(async (ctx) => ctx.db.insertMany("messages", tooMany, { limit: 2 }))).rejects.toThrow(/exceeds the limit of 2/);
    });

    it("rolls back the whole mutation when a batch throws mid-way (atomic, matching production)", async () => {
        expect.assertions(2);

        const t = start();

        // The harness now wraps mutation dispatch in the same BEGIN/COMMIT span the
        // real ShardDO uses, so a partial batch + a later throw leaves NOTHING
        // behind. Before this, the harness ran handlers directly and these rows
        // would have persisted (the production-vs-harness fidelity gap, 053 §Q3).
        await expect(
            t.run(async (ctx) => {
                await ctx.db.insertMany("messages", [
                    { author: "ada", body: "a" },
                    { author: "ada", body: "b" },
                ]);

                throw new Error("boom");
            }),
        ).rejects.toThrow("boom");

        await expect(t.query(list, {})).resolves.toHaveLength(0);
    });

    it("a successful mutation still commits (the span is not a no-op)", async () => {
        expect.assertions(1);

        const t = start();

        await t.run(async (ctx) => ctx.db.insertMany("messages", [{ author: "ada", body: "kept" }]));

        await expect(t.query(list, {})).resolves.toHaveLength(1);
    });

    it("throws a clear error when a handler touches a stubbed surface (ctx.storage)", async () => {
        expect.assertions(1);

        const t = start();

        await expect(t.mutation(touchStorage, {})).rejects.toThrow("ctx.storage is not available in the in-memory @lunora/testing harness (v1)");
    });

    it("tells the caller what to do instead when a surface has no fake and no option", async () => {
        expect.assertions(1);

        const t = start();

        await expect(t.mutation(touchStorage, {})).rejects.toThrow(/running worker/u);
    });

    it("rejects an internal function called on the external surface", async () => {
        expect.assertions(2);

        const t = start();

        // @ts-expect-error -- an internal function is a type error at the top level; this pins the runtime guard for untyped callers
        await expect(async () => t.mutation(internalSend, { author: "ada", body: "leak" })).rejects.toThrow(
            "is an internal function — it is unreachable from the external RPC boundary in production",
        );

        // The rejected call must not have written anything.
        const rows = await t.query(list, {});

        expect(rows).toHaveLength(0);
    });

    it("allows an internal function called through ctx.runMutation", async () => {
        expect.assertions(2);

        const t = start();

        await t.mutation(sendViaInternal, { author: "grace", body: "via internal" });

        const rows = await t.query(list, {});

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ author: "grace", body: "via internal" });
    });

    it("does not let a failing mutation roll back a concurrently-issued one (serialized, single-writer)", async () => {
        expect.assertions(2);

        const t = start();

        // Two top-level mutations issued concurrently. The first writes then throws
        // (its write must roll back); the second writes and commits. Before the fix,
        // the module-level transactionDepth flag let the second ride the first's
        // BEGIN/COMMIT span, so the first's ROLLBACK discarded BOTH rows (0 left).
        const results = await Promise.allSettled([
            t.mutation(async (ctx) => {
                await ctx.db.insert("messages", { author: "fail", body: "rolled back" });

                throw new Error("boom");
            }),
            t.mutation(async (ctx) => ctx.db.insert("messages", { author: "ok", body: "committed" })),
        ]);

        expect(results.map((r) => r.status)).toStrictEqual(["rejected", "fulfilled"]);

        // Only the committed mutation's row survives; the failed one rolled back.
        const rows = (await t.query(list, {})) as { author: string }[];

        expect(rows.map((r) => r.author)).toStrictEqual(["ok"]);
    });

    it("phrases the internal-function rejection without quoting the kind as a name", async () => {
        expect.assertions(2);

        const t = start();

        // @ts-expect-error -- an internal function is a type error at the top level; this pins the runtime guard for untyped callers
        await expect(async () => t.mutation(internalSend, { author: "ada", body: "leak" })).rejects.toThrow("This mutation is an internal function");

        // The old wording quoted the kind (`"mutation" is an internal function`),
        // which read as if a function literally named "mutation" existed.
        // @ts-expect-error -- an internal function is a type error at the top level; this pins the runtime guard for untyped callers
        await expect(async () => t.mutation(internalSend, { author: "ada", body: "leak" })).rejects.not.toThrow('"mutation" is an internal function');
    });

    it("still runs a public function on the external surface", async () => {
        expect.assertions(1);

        const t = start();

        await t.mutation(send, { author: "ada", body: "public ok" });

        const rows = await t.query(list, {});

        expect(rows).toHaveLength(1);
    });
});
