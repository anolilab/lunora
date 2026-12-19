import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import { defineSchema, defineTable } from "../src/schema";

/**
 * `.renamedFrom("old")` is a declaration the migration planners read; `defineSchema` is where a declaration they cannot
 * honour fails, at module load, rather than as a rename that moves one table and leaves a companion behind.
 */
describe("defineTable().renamedFrom()", () => {
    it("records the previous table name beside the fluent method", () => {
        expect.assertions(2);

        expect(defineTable({ title: v.string() }).renamedFrom("articles").renamedFromTable).toBe("articles");
        expect(defineTable({ title: v.string() }).renamedFromTable).toBeUndefined();
    });

    it.each(["", "a b", "a.b", "x;drop"])("refuses %j, which is not a bare table name", (name) => {
        expect.assertions(1);

        expect(() => defineTable({ title: v.string() }).renamedFrom(name)).toThrow(/bare identifier/u);
    });
});

describe("defineSchema — declared renames", () => {
    it("accepts a table and a column rename on a Durable Object table and a global one", () => {
        expect.assertions(1);

        expect(() =>
            defineSchema({
                notes: defineTable({ text: v.string().renamedFrom("body") }).renamedFrom("memos"),
                prefs: defineTable({ theme: v.string().renamedFrom("skin") }).global(),
            }),
        ).not.toThrow();
    });

    it("refuses a table renamed from the name it already has", () => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: defineTable({ text: v.string() }).renamedFrom("notes") })).toThrow(/the name it already has/u);
    });

    it("refuses a table renamed from a table the schema still declares", () => {
        expect.assertions(1);

        expect(() =>
            defineSchema({
                memos: defineTable({ text: v.string() }),
                notes: defineTable({ text: v.string() }).renamedFrom("memos"),
            }),
        ).toThrow(/"memos" is still a table of this schema/u);
    });

    it("refuses two tables claiming one source", () => {
        expect.assertions(1);

        expect(() =>
            defineSchema({
                a: defineTable({ text: v.string() }).renamedFrom("old"),
                b: defineTable({ text: v.string() }).renamedFrom("old"),
            }),
        ).toThrow(/both declared \.renamedFrom\("old"\)/u);
    });

    it("refuses a column renamed from a column the table still declares", () => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: defineTable({ body: v.string(), text: v.string().renamedFrom("body") }) })).toThrow(/"body" is still a column/u);
    });

    it("reads a hint on the v.optional wrapper and on the field it wraps alike", () => {
        expect.assertions(2);

        expect(() => defineSchema({ notes: defineTable({ body: v.string(), text: v.optional(v.string()).renamedFrom("body") }) })).toThrow(/still a column/u);
        expect(() => defineSchema({ notes: defineTable({ body: v.string(), text: v.optional(v.string().renamedFrom("body")) }) })).toThrow(/still a column/u);
    });

    it("refuses two columns claiming one source", () => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: defineTable({ a: v.string().renamedFrom("old"), b: v.string().renamedFrom("old") }) })).toThrow(
            /both declared \.renamedFrom\("old"\)/u,
        );
    });

    it.each([
        ["a search index", () => defineTable({ title: v.string() }).renamedFrom("old").searchIndex("by_title", { field: "title" })],
        ["an aggregate index", () => defineTable({ title: v.string() }).renamedFrom("old").aggregateIndex("total")],
        ["a geo index", () => defineTable({ at: v.geoPoint() }).renamedFrom("old").geoIndex("by_at", { field: "at" })],
    ])("refuses a table rename on a table with %s, whose companion tables are keyed on the table name", (_name, make) => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: make() })).toThrow(/not renamed in place/u);
    });

    it("refuses to rename a column a search index is built on", () => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: defineTable({ text: v.string().renamedFrom("body") }).searchIndex("by_text", { field: "text" }) })).toThrow(
            /search index "by_text" is built on it/u,
        );
    });

    it("lets an ordinary index follow the renamed column", () => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: defineTable({ text: v.string().renamedFrom("body") }).index("by_text", ["text"]) })).not.toThrow();
    });
});
