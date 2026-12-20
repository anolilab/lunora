/**
 * `lunoraTest` builds the writer production builds, so `mask()` reads the same schema-derived index map here without an
 * `indexFields` option: an index over a masked column is refused, an index over unmasked columns pages, and neither
 * needs the app to restate its schema. The suite is also what proves the map survives the `.rls("required")` guard.
 */
import type { Middleware } from "@lunora/server";
import { defineSchema, defineTable, initLunora, mask, v } from "@lunora/server";
import { afterEach, describe, expect, it } from "vitest";

import { lunoraTest } from "../src/index";
import trackHarnesses from "./harness-tracker";

const { query } = initLunora.dataModel().create();

const schema = defineSchema({
    users: defineTable({ name: v.string(), ssn: v.string() }).index("by_name", ["name"]).index("by_ssn", ["ssn"]).public(),
}).rls("required");

interface Reader {
    paginate: (options: { numItems: number }) => Promise<{ continueCursor: null | string; page: Record<string, unknown>[] }>;
    withIndex: (name: string) => Reader;
}

const maskSsn = mask({ users: { ssn: "redact" } }) as unknown as Middleware<any, any>;

const readThrough = (index: string) =>
    query
        .use(maskSsn)
        .query(async ({ ctx }) => (ctx.db as unknown as { query: (table: string) => Reader }).query("users").withIndex(index).paginate({ numItems: 2 }));

const harnesses = trackHarnesses();

const seeded = async (): Promise<ReturnType<typeof lunoraTest>> => {
    const t = lunoraTest(schema);

    harnesses.track(t);

    await t.run(async (ctx) => {
        const database = ctx.db as unknown as { insert: (table: string, document: Record<string, unknown>) => Promise<string> };

        await database.insert("users", { name: "a", ssn: "111-11-1111" });
        await database.insert("users", { name: "b", ssn: "222-22-2222" });
        await database.insert("users", { name: "c", ssn: "333-33-3333" });
    });

    return t;
};

describe("lunoraTest — mask() derives its index map from the schema", () => {
    afterEach(() => {
        harnesses.closeAll();
    });

    it("refuses an index over the masked column without an indexFields option", async () => {
        expect.assertions(1);

        const t = await seeded();

        await expect(t.query(readThrough("by_ssn"), {})).rejects.toThrow('would order rows by masked column "ssn"');
    });

    it("pages an index over unmasked columns, and its cursor carries no raw value", async () => {
        expect.assertions(2);

        const t = await seeded();
        const page = (await t.query(readThrough("by_name"), {})) as { continueCursor: string; page: Record<string, unknown>[] };

        expect(page.page.map((row) => row["ssn"])).toStrictEqual([null, null]);
        expect(Buffer.from(page.continueCursor.slice(2), "base64").toString("utf8")).not.toMatch(/\d{3}-\d{2}-\d{4}/u);
    });
});
