import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/** A `null` written to a `v.optional` column that does not accept `null` removes the field; one that does keeps it. */
const schema = {
    tables: {
        items: {
            indexes: [],
            shape: {
                any: v.optional(v.any()),
                external: v.optional(
                    v.from({
                        "~standard": {
                            validate: (value: unknown) => {
                                return { value: value as null | string };
                            },
                            vendor: "test",
                            version: 1,
                        },
                    }),
                ),
                maybe: v.optional(v.union(v.string(), v.null())),
                name: v.string(),
                note: v.optional(v.string()),
                nested: v.optional(v.optional(v.string()).nullable()),
                nullable: v.optional(v.string()).nullable(),
                parentId: v.optional(v.id("items")),
            },
            relationMap: { parent: { field: "parentId", kind: "one", onDelete: "set null", references: "_id", table: "items" } },
        },
    },
} as unknown as SchemaLike;

const setup = () => {
    const harness = createSqliteExec();

    runShardMigrations(harness.sql, schema);

    const writer = createShardContextDatabase({ schema, sql: harness.sql });
    /** The stored JSON itself: an absent key and a stored `null` must not look alike. */
    const stored = (id: string): Record<string, unknown> =>
        JSON.parse(String(harness.sql.exec(`SELECT "__doc__" AS document FROM "items" WHERE "id" = ?`, id).toArray()[0]?.["document"])) as Record<
            string,
            unknown
        >;

    return { stored, writer };
};

describe("ctx-db patch — null on an optional column (shard-local)", () => {
    it("removes a field whose column does not accept null", async () => {
        expect.assertions(3);

        const { stored, writer } = setup();
        const id = await writer.insert("items", { name: "a", note: "x" });

        await writer.patch("items", id, { note: null });

        expect(Object.hasOwn(stored(id), "note")).toBe(false);
        expect(Object.hasOwn((await writer.get("items", id)) ?? {}, "note")).toBe(false);
        expect(stored(id)["name"]).toBe("a");
    });

    it("removes it through patchIf, and the returned doc omits it", async () => {
        expect.assertions(3);

        const { stored, writer } = setup();
        const id = await writer.insert("items", { name: "a", note: "x" });

        const result = await writer.patchIf?.("items", id, { patch: { note: null }, where: { note: "x" } });

        expect(result?.applied).toBe(true);
        expect(Object.hasOwn(result?.doc ?? {}, "note")).toBe(false);
        expect(Object.hasOwn(stored(id), "note")).toBe(false);
    });

    it("keeps the null on a column that accepts it", async () => {
        expect.assertions(1);

        const { stored, writer } = setup();
        const id = await writer.insert("items", { any: 1, external: "e", maybe: "m", name: "a", nested: "n", nullable: "n" });

        await writer.patch("items", id, { any: null, external: null, maybe: null, nested: null, nullable: null });

        expect(stored(id)).toMatchObject({ any: null, external: null, maybe: null, nested: null, nullable: null });
    });

    it("publishes the columns a null removes, for the RLS update gate", () => {
        expect.assertions(1);

        const { writer } = setup();

        expect([...(writer.unsetOnNullFields?.get("items") ?? [])]).toStrictEqual(["note", "parentId"]);
    });

    it('removes the foreign key an `onDelete: "set null"` clears on an optional column', async () => {
        expect.assertions(1);

        const { stored, writer } = setup();
        const parent = await writer.insert("items", { name: "parent" });
        const child = await writer.insert("items", { name: "child", parentId: parent });

        await writer.delete("items", parent);

        expect(Object.hasOwn(stored(child), "parentId")).toBe(false);
    });
});
