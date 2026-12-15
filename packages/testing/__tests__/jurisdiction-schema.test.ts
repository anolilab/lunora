import { defineSchema, defineTable, initLunora, v } from "@lunora/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const { mutation, query } = initLunora.dataModel().create();

/** The shape an app that pins its Durable Objects declares. */
const schema = defineSchema({
    notes: defineTable({ body: v.string() }),
}).jurisdiction("eu");

const add = mutation.input({ body: v.string() }).mutation(async ({ args, ctx }) => await ctx.db.insert("notes", { body: args.body }));
const list = query.input({}).query(async ({ ctx }) => ctx.db.query("notes").collect());

const harnesses = trackHarnesses();

describe("lunoraTest with a schema that declares a jurisdiction", () => {
    afterEach(() => {
        harnesses.closeAll();
    });

    it("runs in memory, with no Durable Object namespace to pin and nothing logged", async () => {
        expect.assertions(2);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const t = harnesses.track(lunoraTest(schema));

        await t.mutation(add, { body: "hello" });

        await expect(t.query(list, {})).resolves.toHaveLength(1);
        expect(warn).not.toHaveBeenCalled();

        warn.mockRestore();
    });
});
