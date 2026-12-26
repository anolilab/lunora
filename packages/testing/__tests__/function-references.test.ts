/** `ctx.run*` with a generated `api` / `internal` reference, as app code calls it, resolved through `options.functions`. */
import { defineSchema, defineTable, initLunora, v } from "@lunora/server";
import { describe, expect, it } from "vitest";

import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const { action, internalMutation, internalQuery, mutation, query } = initLunora.dataModel().create();

const schema = defineSchema({ orders: defineTable({ item: v.string() }) });

/** What codegen's `internal.orders.<name>` is at runtime. */
const ref = (name: string): never => ({ __lunoraRef: `orders:${name}` }) as never;

const list = internalQuery.query(async ({ ctx }) => {
    const orders = await ctx.db.query("orders").collect();

    // Two orders placed in one millisecond come back in the order of their random ids, so sort by name.
    return orders.map((order) => String(order.item)).toSorted((a, b) => a.localeCompare(b));
});
const place = internalMutation.input({ item: v.string() }).mutation(async ({ args, ctx }) => {
    await ctx.db.insert("orders", args);

    if (args.item === "broken") {
        throw new Error("out of stock");
    }
});

const readThrough = query.query(({ ctx }) => ctx.runQuery(ref("list"), {}));
const placeThrough = mutation.input({ item: v.string() }).mutation(({ args, ctx }) => ctx.runMutation(ref("place"), args));
const placeAll = action.input({ items: v.array(v.string()) }).action(async ({ args, ctx }) => {
    for (const item of args.items) {
        // eslint-disable-next-line no-await-in-loop -- one order after another, so a refused one stops the rest
        await ctx.runMutation(ref("place"), { item });
    }

    return ctx.runQuery(ref("list"), {});
});

/** The shape of the generated `LUNORA_FUNCTIONS`, which erases every function to one interface. */
interface GeneratedFunction {
    args: Record<string, unknown>;
    handler:
        | ((context: unknown, args: Record<string, unknown>, signal?: AbortSignal) => AsyncIterable<unknown>)
        | ((context: unknown, args: Record<string, unknown>) => unknown);
    kind: "action" | "mutation" | "query" | "stream";
}

const functions = { "orders:list": list, "orders:place": place } as unknown as Record<string, GeneratedFunction>;

const harnesses = trackHarnesses();

describe("ctx.run* with a generated reference", () => {
    it("runs a query, a mutation and an action's calls through options.functions", async () => {
        expect.assertions(3);

        const t = harnesses.track(lunoraTest(schema, { functions }));

        await t.mutation(placeThrough, { item: "lamp" });

        await expect(t.query(readThrough, {})).resolves.toStrictEqual(["lamp"]);
        await expect(t.action(placeAll, { items: ["desk", "chair"] })).resolves.toStrictEqual(["chair", "desk", "lamp"]);
        // A composed mutation called by reference still rolls back whole.
        await expect(t.action(placeAll, { items: ["broken"] })).rejects.toThrow("out of stock");
    });

    it("rejects a path nothing is registered under, naming the option", async () => {
        expect.assertions(1);

        const t = harnesses.track(lunoraTest(schema));

        await expect(t.query(readThrough, {})).rejects.toMatchObject({
            code: "FUNCTION_NOT_FOUND",
            message: expect.stringContaining('functions: { "orders:list": … }') as string,
        });
    });

    it("refuses a reference to a function of another kind", async () => {
        expect.assertions(1);

        const t = harnesses.track(lunoraTest(schema, { functions: { "orders:list": place } }));

        await expect(t.query(readThrough, {})).rejects.toThrow("expected a registered query, received a mutation reference");
    });
});
