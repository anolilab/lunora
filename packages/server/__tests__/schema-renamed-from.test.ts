import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import { defineSchemaExtension } from "../src/plugin";
import { defineSchema, defineTable, defineVectorIndex } from "../src/schema";

const embed = (): ReadonlyArray<number> => [0];
const vectorize = { dimensions: 1, embed, index: "notes_bio", metric: "cosine" } as const;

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
        [
            "a rank index",
            () =>
                defineTable({ score: v.number() })
                    .renamedFrom("old")
                    .rankIndex("by_score", { sortBy: [{ field: "score" }] }),
        ],
        ["an external source", () => defineTable({ body: v.string() }).renamedFrom("old").source({ binding: "DOCS", query: "select 1" })],
        ["an inline vector index", () => defineTable({ bio: v.string() }).renamedFrom("old").vectorize("bio", vectorize)],
    ])("refuses a table rename on a table with %s, whose companion tables are keyed on the table name", (_name, make) => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: make() })).toThrow(/not renamed in place/u);
    });

    it("refuses a table rename on a table a standalone vector index reads", () => {
        expect.assertions(1);

        expect(() =>
            defineSchema(
                { notes: defineTable({ bio: v.string() }).renamedFrom("old") },
                { notes_bio: defineVectorIndex({ dimensions: 1, embed, metric: "cosine", source: { select: (row) => String(row["bio"]), table: "notes" } }) },
            ),
        ).toThrow(/it has a vector index/u);
    });

    it("refuses to rename a column an inline vector index embeds", () => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: defineTable({ bio: v.string().renamedFrom("about") }).vectorize("bio", vectorize) })).toThrow(
            /vector index "[^"]+" is built on it/u,
        );
    });

    it("holds an extension's table to the same rule, so a plugin cannot sneak a rename past the vector check", () => {
        expect.assertions(1);

        const extension = defineSchemaExtension("kit", {
            tables: { notes: defineTable({ bio: v.string() }).renamedFrom("old") },
            vectorIndexes: {
                bio: defineVectorIndex({ dimensions: 1, embed, metric: "cosine", source: { select: (row) => String(row["bio"]), table: "notes" } }),
            },
        });

        expect(() => defineSchema({ todos: defineTable({ title: v.string() }) }).extend(extension)).toThrow(/it has a vector index/u);
    });

    it("refuses a table renamed from a name that differs only by case, which SQLite cannot rename", () => {
        expect.assertions(1);

        expect(() => defineSchema({ Notes: defineTable({ text: v.string() }).renamedFrom("notes") })).toThrow(/only by letter case/u);
    });

    it("refuses a D1 column renamed from a name that differs only by case, and lets a Durable Object column do it", () => {
        expect.assertions(2);

        expect(() => defineSchema({ prefs: defineTable({ Theme: v.string().renamedFrom("theme") }).global() })).toThrow(/only by letter case/u);
        expect(() => defineSchema({ prefs: defineTable({ Theme: v.string().renamedFrom("theme") }) })).not.toThrow();
    });

    it("lets a Hyperdrive table change case, since a quoted Postgres name is a different name", () => {
        expect.assertions(2);

        expect(() =>
            defineSchema({
                Prefs: defineTable({ Theme: v.string().renamedFrom("theme") })
                    .renamedFrom("prefs")
                    .global({ backend: "hyperdrive" }),
            }),
        ).not.toThrow();
        expect(() => defineSchema({ Prefs: defineTable({ theme: v.string() }).renamedFrom("prefs").global() })).toThrow(/only by letter case/u);
    });

    it("refuses to rename a column a search index is built on", () => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: defineTable({ text: v.string().renamedFrom("body") }).searchIndex("by_text", { field: "text" }) })).toThrow(
            /search index "by_text" is built on it/u,
        );
    });

    it.each([
        [
            "a search index filters on",
            /search index "s" is built on it/u,
            () => defineTable({ a: v.string().renamedFrom("was"), b: v.string() }).searchIndex("s", { field: "b", filterFields: ["a"] }),
        ],
        [
            "an aggregate index sums",
            /aggregate index "s" is built on it/u,
            () => defineTable({ a: v.number().renamedFrom("was") }).aggregateIndex("s", { field: "a", op: "sum" }),
        ],
        [
            "an aggregate index groups by",
            /aggregate index "s" is built on it/u,
            () => defineTable({ a: v.string().renamedFrom("was") }).aggregateIndex("s", { by: ["a"] }),
        ],
        [
            "an aggregate index filters on",
            /aggregate index "s" is built on it/u,
            () => defineTable({ a: v.string().renamedFrom("was") }).aggregateIndex("s", { where: { a: "x" } }),
        ],
        [
            "a rank index sorts by",
            /rank index "s" is built on it/u,
            () => defineTable({ a: v.number().renamedFrom("was") }).rankIndex("s", { sortBy: [{ field: "a" }] }),
        ],
        [
            "a rank index partitions by",
            /rank index "s" is built on it/u,
            () => defineTable({ a: v.string().renamedFrom("was"), b: v.number() }).rankIndex("s", { partitionBy: ["a"], sortBy: [{ field: "b" }] }),
        ],
        [
            "a rank index filters on",
            /rank index "s" is built on it/u,
            () => defineTable({ a: v.string().renamedFrom("was"), b: v.number() }).rankIndex("s", { sortBy: [{ field: "b" }], where: { a: "x" } }),
        ],
        ["a geo index covers", /geo index "s" is built on it/u, () => defineTable({ a: v.geoPoint().renamedFrom("was") }).geoIndex("s", { field: "a" })],
        [
            "a vector index stores as metadata",
            /vector index "[^"]+" is built on it/u,
            () => defineTable({ a: v.string(), b: v.string().renamedFrom("was") }).vectorize("a", { ...vectorize, metadata: ["b"] }),
        ],
        [
            "an external source fills",
            /has an external \.source\(\)/u,
            () => defineTable({ a: v.string().renamedFrom("was") }).source({ binding: "DOCS", query: "select 1" }),
        ],
    ])("refuses to rename a column %s", (_name, message, make) => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: make() })).toThrow(message);
    });

    it("refuses any column rename on a table a standalone vector index reads, and leaves other tables alone", () => {
        expect.assertions(2);

        const indexes = {
            notes_bio: defineVectorIndex({ dimensions: 1, embed, metric: "cosine", source: { select: (row) => String(row["bio"]), table: "notes" } }),
        };

        expect(() => defineSchema({ notes: defineTable({ bio: v.string().renamedFrom("about") }) }, indexes)).toThrow(/vector index "notes_bio"/u);
        expect(() =>
            defineSchema({ notes: defineTable({ bio: v.string() }), other: defineTable({ text: v.string().renamedFrom("body") }) }, indexes),
        ).not.toThrow();
    });

    it("lets an ordinary index follow the renamed column", () => {
        expect.assertions(1);

        expect(() => defineSchema({ notes: defineTable({ text: v.string().renamedFrom("body") }).index("by_text", ["text"]) })).not.toThrow();
    });
});
