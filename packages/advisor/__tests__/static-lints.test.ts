import type { TableDefinition } from "@lunora/server";
import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { AdvisorFindRead, AdvisorQueryRead, AdvisorSchema, AdvisorTable } from "../src";
import {
    duplicateIndex,
    emptyIndex,
    filterWithoutIndex,
    fromServerSchema,
    globalTableNearColumnLimit,
    indexReferencesUnknownField,
    relationReferencesUnknownField,
    relationReferencesUnknownTable,
    runAdvisor,
    throughRelationMissingUniqueIndex,
    unindexedRelationTarget,
} from "../src";

/** Build a LintContext from query reads only (an empty schema), for the query-shaped lints. */
const queryContext = (queries: AdvisorQueryRead[]) => {
    return { queries, schema: { tables: [] } };
};

const read = (over: Partial<AdvisorQueryRead> = {}): AdvisorQueryRead => {
    return {
        file: "messages",
        hasFilter: true,
        hasIndex: false,
        line: 10,
        scope: { kind: "export", name: "list" },
        table: "messages",
        ...over,
    };
};

describe("duplicate_index", () => {
    const prefixSchema = () =>
        fromServerSchema(
            defineSchema({
                feedback: defineTable({ status: v.string(), upvoteCount: v.number() })
                    .index("by_status", ["status"])
                    .index("by_status_upvotes", ["status", "upvoteCount"]),
            }),
        );
    const throughIndex = (name: string | undefined, terminal: string | undefined, table = "feedback"): AdvisorQueryRead =>
        read({ hasFilter: false, hasIndex: true, index: { bounds: ["eq"], name }, table, terminal });

    it("keeps a prefix index that a read takes in its own order", () => {
        expect.assertions(1);

        // `by_status` returns one status by creation time, `by_status_upvotes` by votes: not interchangeable.
        expect(duplicateIndex.run({ findReads: [], queries: [throughIndex("by_status", "take")], schema: prefixSchema() })).toHaveLength(0);
    });

    it.each(["collect", "first", "paginate", undefined])("treats a %s read through a prefix index as order-dependent", (terminal) => {
        expect.assertions(1);

        expect(duplicateIndex.run({ findReads: [], queries: [throughIndex("by_status", terminal)], schema: prefixSchema() })).toHaveLength(0);
    });

    it("flags a prefix index whose every read is a .unique()", () => {
        expect.assertions(2);

        const findings = duplicateIndex.run({
            findReads: [],
            queries: [throughIndex("by_status", "unique"), throughIndex("by_status_upvotes", "take")],
            schema: prefixSchema(),
        });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ coveredBy: { name: "by_status_upvotes" }, index: "by_status" });
    });

    it("flags a prefix index nothing reads", () => {
        expect.assertions(1);

        expect(duplicateIndex.run({ findReads: [], queries: [], schema: prefixSchema() })).toHaveLength(1);
    });

    it("keeps a prefix index when the reads are unknown or an index name is not a literal", () => {
        expect.assertions(4);

        expect(duplicateIndex.run({ schema: prefixSchema() })).toHaveLength(0);
        expect(duplicateIndex.run({ queries: [], schema: prefixSchema() })).toHaveLength(0);
        expect(duplicateIndex.run({ findReads: [], queries: [throughIndex(undefined, "take")], schema: prefixSchema() })).toHaveLength(0);
        // A dynamic table could be this one.
        expect(duplicateIndex.run({ findReads: [], queries: [throughIndex("by_status", "take", "")], schema: prefixSchema() })).toHaveLength(0);
    });

    it("keeps a prefix index when a bare query is handed on before its index is chosen", () => {
        expect.assertions(1);

        const handedOn = read({ hasFilter: false, table: "feedback", terminal: undefined });

        expect(duplicateIndex.run({ findReads: [], queries: [handedOn], schema: prefixSchema() })).toHaveLength(0);
    });

    it("keeps an unread prefix index whose exact twin is read in order", () => {
        expect.assertions(2);

        const schema = fromServerSchema(
            defineSchema({
                feedback: defineTable({ status: v.string(), upvoteCount: v.number() })
                    .index("by_status_upvotes", ["status", "upvoteCount"])
                    .index("by_status", ["status"])
                    .index("by_status_v2", ["status"]),
            }),
        );
        const findings = duplicateIndex.run({ findReads: [], queries: [throughIndex("by_status_v2", "take")], schema });

        // Only the twin is reported, and it points at `by_status`, which must therefore survive.
        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ coveredBy: { name: "by_status" }, index: "by_status_v2" });
    });

    describe("reads that name no index", () => {
        const find = (over: Partial<AdvisorFindRead> = {}): AdvisorFindRead => {
            return { creationOrdered: true, file: "feedback", line: 3, pinned: ["status"], table: "feedback", ...over };
        };
        const run = (findReads: AdvisorFindRead[], schema = prefixSchema()) => duplicateIndex.run({ findReads, queries: [], schema });

        it("keeps a prefix index a creation-ordered read pins every column of", () => {
            expect.assertions(2);

            // `where: { status }` sorted by creation time walks `(status, _creationTime, id)`; the longer index sorts every match.
            expect(run([find()])).toHaveLength(0);
            expect(run([find({ table: "" })])).toHaveLength(0);
        });

        it("still flags the prefix when the read sorts by another column or pins less", () => {
            expect.assertions(2);

            expect(run([find({ creationOrdered: false })])).toHaveLength(1);
            // `where: { status: { in: [...] } }` pins nothing, and an `in` sorts on either index.
            expect(run([find({ pinned: [] })])).toHaveLength(1);
        });

        it("keeps every prefix on a table whose where cannot be read", () => {
            expect.assertions(1);

            expect(run([find({ pinned: undefined })])).toHaveLength(0);
        });

        it("keeps a prefix index leading with a keyed many relation's foreign key but not on a many-to-many join table", () => {
            expect.assertions(3);

            const keyed = fromServerSchema(
                defineSchema({
                    comments: defineTable({ createdAt: v.number(), feedbackId: v.id("feedback") })
                        .index("by_feedback", ["feedbackId"])
                        .index("by_feedback_created", ["feedbackId", "createdAt"]),
                    feedback: defineTable({ title: v.string() }).relations((r) => {
                        return { comments: r.many("comments", { field: "feedbackId" }) };
                    }),
                }),
            );
            const through = fromServerSchema(
                defineSchema({
                    post_tags: defineTable({ postId: v.id("posts"), tagId: v.id("tags") })
                        .index("byPost", ["postId"])
                        .index("byPair", ["postId", "tagId"], { unique: true }),
                    posts: defineTable({ title: v.string() }).relations((r) => {
                        return { tags: r.many("tags", { through: { from: "postId", table: "post_tags", to: "tagId" } }) };
                    }),
                    tags: defineTable({ label: v.string() }),
                }),
            );

            const filtered = fromServerSchema(
                defineSchema({
                    comments: defineTable({ createdAt: v.number(), feedbackId: v.id("feedback"), status: v.string() })
                        .index("by_feedback_status", ["feedbackId", "status"])
                        .index("by_feedback_status_created", ["feedbackId", "status", "createdAt"]),
                    feedback: defineTable({ title: v.string() }).relations((r) => {
                        return { comments: r.many("comments", { field: "feedbackId" }) };
                    }),
                }),
            );

            // A capped `with: { comments: { limit } }` reads one parent's comments by equality, in creation order,
            // ANDed with the relation's own `where`, so `{ where: { status } }` walks `by_feedback_status`.
            expect(run([], keyed)).toHaveLength(0);
            expect(run([], filtered)).toHaveLength(0);
            expect(run([], through)).toHaveLength(1);
        });
    });

    it("ignores ordered reads of a same-named index on another table", () => {
        expect.assertions(1);

        expect(duplicateIndex.run({ findReads: [], queries: [throughIndex("by_status", "take", "tickets")], schema: prefixSchema() })).toHaveLength(1);
    });

    it("flags an exact duplicate even when a longer index covers it and ordered reads use it", () => {
        expect.assertions(2);

        const schema = fromServerSchema(
            defineSchema({
                feedback: defineTable({ status: v.string(), upvoteCount: v.number() })
                    .index("by_status_upvotes", ["status", "upvoteCount"])
                    .index("by_status", ["status"])
                    .index("by_status_copy", ["status"]),
            }),
        );
        const findings = duplicateIndex.run({ findReads: [], queries: [throughIndex("by_status", "take"), throughIndex("by_status_copy", "take")], schema });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ coveredBy: { name: "by_status" }, index: "by_status_copy" });
    });

    it("flags exactly one of two exact-duplicate indexes", () => {
        expect.assertions(2);

        const schema = defineSchema({
            posts: defineTable({ authorId: v.string() }).index("a", ["authorId"]).index("b", ["authorId"]),
        });

        const findings = duplicateIndex.run({ schema: fromServerSchema(schema) });

        expect(findings).toHaveLength(1);
        // Tie broken by name: the later-sorted ("b") is reported as redundant.
        expect(findings[0]?.metadata).toMatchObject({ index: "b" });
    });

    it("flags a non-unique index exactly covered by a unique one, whatever their names", () => {
        expect.assertions(3);

        const schema = defineSchema({
            posts: defineTable({ authorId: v.string() }).index("a", ["authorId"]).index("b", ["authorId"], { unique: true }),
        });

        const findings = duplicateIndex.run({ schema: fromServerSchema(schema) });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ index: "a" });
        expect(findings[0]?.metadata).toMatchObject({ coveredBy: { name: "b" } });
    });

    it("never reports a unique index as redundant", () => {
        expect.assertions(1);

        const schema = defineSchema({
            users: defineTable({ email: v.string(), tenant: v.string() })
                .index("byEmail", ["email"], { unique: true })
                .index("byEmailTenant", ["email", "tenant"]),
        });

        expect(duplicateIndex.run({ findReads: [], queries: [], schema: fromServerSchema(schema) })).toHaveLength(0);
    });

    it("passes for disjoint indexes", () => {
        expect.assertions(1);

        const schema = defineSchema({
            posts: defineTable({ authorId: v.string(), slug: v.string() }).index("byAuthor", ["authorId"]).index("bySlug", ["slug"]),
        });

        expect(duplicateIndex.run({ schema: fromServerSchema(schema) })).toHaveLength(0);
    });
});

describe("index_references_unknown_field", () => {
    it("flags an index on a column the table does not declare", () => {
        expect.assertions(2);

        // Built directly rather than through `defineSchema` + `fromServerSchema`:
        // `validateIndexFields` (packages/server/src/schema.ts) now rejects this
        // exact shape at construction time, so `defineSchema` can never hand back
        // a `Schema` with an index over an undeclared column. But the codegen
        // feeder (`packages/codegen/src/advisor.ts`'s `toAdvisorSchema`) builds
        // `AdvisorSchema` straight from its own AST-derived `SchemaIR` and never
        // imports `@lunora/server` — a schema.ts typo is discoverable there
        // *before* the module is ever executed, so this lint stays reachable from
        // that path and needs a fixture that bypasses `defineSchema` entirely.
        const schema: AdvisorSchema = {
            tables: [
                {
                    fields: ["title"],
                    indexes: [{ fields: ["authorId"], kind: "index", name: "byAuthor" }],
                    name: "posts",
                    relations: [],
                },
            ],
        };

        const findings = indexReferencesUnknownField.run({ schema });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ field: "authorId", index: "byAuthor", table: "posts" });
    });

    it("treats system fields (_id / _creationTime) as valid", () => {
        expect.assertions(1);

        const schema = defineSchema({
            posts: defineTable({ title: v.string() }).index("byCreated", ["_creationTime"]),
        });

        expect(indexReferencesUnknownField.run({ schema: fromServerSchema(schema) })).toHaveLength(0);
    });

    it("checks search-index fields too", () => {
        expect.assertions(1);

        const schema = defineSchema({
            posts: defineTable({ body: v.string() }).searchIndex("byText", { field: "body", filterFields: ["ghostFilter"] }),
        });

        // `body` resolves; `ghostFilter` does not.
        const findings = indexReferencesUnknownField.run({ schema: fromServerSchema(schema) });

        expect(findings).toHaveLength(1);
    });
});

describe("relation_references_unknown_table", () => {
    it("flags a relation whose target table is absent", () => {
        expect.assertions(2);

        const schema = defineSchema({
            posts: defineTable({ ghostId: v.string() }).relations((r) => {
                return { ghost: r.one("ghosts", { field: "ghostId" }) };
            }),
        });

        const findings = relationReferencesUnknownTable.run({ schema: fromServerSchema(schema) });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ relation: "ghost", target: "ghosts", table: "posts" });
    });

    it("passes when the target exists", () => {
        expect.assertions(1);

        const schema = defineSchema({
            posts: defineTable({ authorId: v.string() }).relations((r) => {
                return { author: r.one("users", { field: "authorId" }) };
            }),
            users: defineTable({ name: v.string() }),
        });

        expect(relationReferencesUnknownTable.run({ schema: fromServerSchema(schema) })).toHaveLength(0);
    });
});

describe("relation_references_unknown_field", () => {
    it("flags a `one` relation whose FK column is not declared", () => {
        expect.assertions(2);

        const schema = defineSchema({
            posts: defineTable({ title: v.string() }).relations((r) => {
                return { author: r.one("users", { field: "authorId" }) };
            }),
            users: defineTable({ name: v.string() }),
        });

        const findings = relationReferencesUnknownField.run({ schema: fromServerSchema(schema) });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ column: "authorId", owner: "posts", side: "field" });
    });

    it("flags a missing `references` column on the target", () => {
        expect.assertions(2);

        const schema = defineSchema({
            posts: defineTable({ authorId: v.string() }).relations((r) => {
                return { author: r.one("users", { field: "authorId", references: "ghostKey" }) };
            }),
            users: defineTable({ name: v.string() }),
        });

        const findings = relationReferencesUnknownField.run({ schema: fromServerSchema(schema) });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ column: "ghostKey", owner: "users", side: "references" });
    });

    it("stays silent when the target table is unknown (the table lint owns that)", () => {
        expect.assertions(1);

        const schema = defineSchema({
            posts: defineTable({ ghostId: v.string() }).relations((r) => {
                return { ghost: r.one("ghosts", { field: "ghostId" }) };
            }),
        });

        expect(relationReferencesUnknownField.run({ schema: fromServerSchema(schema) })).toHaveLength(0);
    });

    // `many` reverses which table owns which column: the FK `field` lives on the
    // TARGET (`@lunora/server`'s `many: … the FK field lives on the target table,
    // matching this table's references`), `references` on the holder. Without
    // these two cases the swap could be dropped or inverted and every to-many
    // relation in every schema would raise a false build-failing ERROR.
    it("flags a `many` relation whose FK column is missing from the TARGET table", () => {
        expect.assertions(2);

        const schema = defineSchema({
            posts: defineTable({ title: v.string() }),
            users: defineTable({ name: v.string() }).relations((r) => {
                return { posts: r.many("posts", { field: "authorId" }) };
            }),
        });

        const findings = relationReferencesUnknownField.run({ schema: fromServerSchema(schema) });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ column: "authorId", owner: "posts", side: "field" });
    });

    it("flags a `many` relation whose `references` column is missing from the HOLDER table", () => {
        expect.assertions(2);

        const schema = defineSchema({
            posts: defineTable({ authorId: v.string() }),
            users: defineTable({ name: v.string() }).relations((r) => {
                return { posts: r.many("posts", { field: "authorId", references: "ghostKey" }) };
            }),
        });

        const findings = relationReferencesUnknownField.run({ schema: fromServerSchema(schema) });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ column: "ghostKey", owner: "users", side: "references" });
    });

    it("stays silent on a correctly-wired `many` relation", () => {
        expect.assertions(1);

        const schema = defineSchema({
            posts: defineTable({ authorId: v.string() }),
            users: defineTable({ name: v.string() }).relations((r) => {
                return { posts: r.many("posts", { field: "authorId" }) };
            }),
        });

        expect(relationReferencesUnknownField.run({ schema: fromServerSchema(schema) })).toHaveLength(0);
    });
});

describe("global_table_near_column_limit", () => {
    /** A `.global()` table with `count` declared string fields. */
    const globalTableWith = (count: number) =>
        defineSchema({
            wide: defineTable(Object.fromEntries(Array.from({ length: count }, (_unused, index) => [`f${String(index)}`, v.string()]))).global(),
        });

    it("flags a global table within ten columns of the ceiling", () => {
        expect.assertions(2);

        // 88 fields + id + _creationTime = 90, the warning threshold.
        const findings = globalTableNearColumnLimit.run({ schema: fromServerSchema(globalTableWith(88)) });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ columns: 90, limit: 100, table: "wide" });
    });

    it("stays silent one column below the threshold", () => {
        expect.assertions(1);

        expect(globalTableNearColumnLimit.run({ schema: fromServerSchema(globalTableWith(87)) })).toHaveLength(0);
    });

    it("ignores a shard-local table, whose fields never become columns", () => {
        expect.assertions(1);

        // Same width, stored as one JSON document — the ceiling does not apply.
        const schema = defineSchema({
            wide: defineTable(Object.fromEntries(Array.from({ length: 200 }, (_unused, index) => [`f${String(index)}`, v.string()]))),
        });

        expect(globalTableNearColumnLimit.run({ schema: fromServerSchema(schema) })).toHaveLength(0);
    });
});

describe("empty_index", () => {
    it("flags a secondary index with no columns", () => {
        expect.assertions(2);

        const schema = defineSchema({
            posts: defineTable({ title: v.string() }).index("empty", []),
        });

        const findings = emptyIndex.run({ schema: fromServerSchema(schema) });

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ index: "empty", table: "posts" });
    });

    it("passes for an index with columns", () => {
        expect.assertions(1);

        const schema = defineSchema({
            posts: defineTable({ title: v.string() }).index("byTitle", ["title"]),
        });

        expect(emptyIndex.run({ schema: fromServerSchema(schema) })).toHaveLength(0);
    });
});

describe("filter_without_index", () => {
    it("flags a filtered read with no index", () => {
        expect.assertions(2);

        const findings = filterWithoutIndex.run(queryContext([read({ table: "posts", line: 7 })]));

        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ file: "messages", line: 7, table: "posts" });
    });

    it("passes when the read narrows with an index", () => {
        expect.assertions(1);

        expect(filterWithoutIndex.run(queryContext([read({ hasIndex: true })]))).toHaveLength(0);
    });

    it("ignores reads without a filter and reads on a dynamic (non-literal) table", () => {
        expect.assertions(1);

        const findings = filterWithoutIndex.run(queryContext([read({ hasFilter: false }), read({ table: "" })]));

        expect(findings).toHaveLength(0);
    });

    it("finds nothing when no queries are supplied (runtime callers)", () => {
        expect.assertions(1);

        expect(filterWithoutIndex.run({ schema: { tables: [] } })).toHaveLength(0);
    });
});

describe("runAdvisor with the full static set", () => {
    it("aggregates findings from every lint, correctness first", () => {
        expect.assertions(2);

        // Built directly rather than through `defineSchema` — see the comment in
        // `index_references_unknown_field` above: `byGhost`'s unknown field would
        // now throw at construction time, but the codegen feeder never goes
        // through `defineSchema`, so this fixture mirrors that IR shape by hand.
        const schema: AdvisorSchema = {
            tables: [
                {
                    // unindexed FK (authorId) + a redundant index pair + an unknown index field.
                    fields: ["authorId", "createdAt"],
                    indexes: [
                        { fields: ["authorId"], kind: "index", name: "byAuthor" },
                        { fields: ["authorId", "createdAt"], kind: "index", name: "byAuthorCreated" },
                        { fields: ["ghost"], kind: "index", name: "byGhost" },
                    ],
                    name: "posts",
                    relations: [{ field: "authorId", kind: "one", name: "author", references: "_id", table: "users" }],
                },
                { fields: ["name"], indexes: [], name: "users", relations: [] },
            ],
        };

        const findings = runAdvisor({ findReads: [], queries: [], schema }, { source: "static" });
        const names = findings.map((finding) => finding.name);

        // index_references_unknown_field (byGhost), duplicate_index (byAuthor, which no read uses),
        // and unindexed_foreign_key never fires here because byAuthor leads authorId.
        expect(names).toContain("index_references_unknown_field");
        expect(names).toContain("duplicate_index");
    });
});

describe("through relations (many-to-many)", () => {
    const joinShape = { postId: v.id("posts"), tagId: v.id("tags") };
    const schemaWith = (join: TableDefinition) =>
        defineSchema({
            post_tags: join,
            posts: defineTable({ title: v.string() }).relations((r) => {
                return { tags: r.many("tags", { through: { from: "postId", table: "post_tags", to: "tagId" } }) };
            }),
            tags: defineTable({ label: v.string() }),
        });
    // `defineSchema` already refuses a join table without the unique pair, so the two lint-worthy shapes are
    // built as the codegen feeder sees them: straight from the IR, with the join table's indexes dropped.
    const withoutUnique = (indexes: AdvisorTable["indexes"]) => {
        const schema = fromServerSchema(schemaWith(defineTable(joinShape).index("byPair", ["postId", "tagId"], { unique: true })));

        return { ...schema, tables: schema.tables.map((table) => (table.name === "post_tags" ? { ...table, indexes } : table)) };
    };

    it("through_relation_missing_unique_index flags a join table without the unique pair and not the documented shape", () => {
        expect.assertions(3);

        const documented = fromServerSchema(schemaWith(defineTable(joinShape).index("byPair", ["postId", "tagId"], { unique: true })));

        expect(throughRelationMissingUniqueIndex.run({ schema: withoutUnique([]) })).toHaveLength(1);
        // A plain (non-unique) index over the pair does not stop a repeated connect from storing it twice.
        expect(throughRelationMissingUniqueIndex.run({ schema: withoutUnique([{ fields: ["postId", "tagId"], kind: "index", name: "byPair" }]) })).toHaveLength(
            1,
        );
        expect(throughRelationMissingUniqueIndex.run({ schema: documented })).toHaveLength(0);
    });

    it("the relation lints accept a through relation whose join table has both keys", () => {
        expect.assertions(2);

        const schema = fromServerSchema(schemaWith(defineTable(joinShape).index("byPair", ["postId", "tagId"], { unique: true })));

        expect(relationReferencesUnknownField.run({ schema })).toHaveLength(0);
        expect(relationReferencesUnknownTable.run({ schema })).toHaveLength(0);
    });

    it("relation_references_unknown_field flags a through key the join table does not have", () => {
        expect.assertions(1);

        const schema = fromServerSchema(schemaWith(defineTable(joinShape).index("byPair", ["postId", "tagId"], { unique: true })));
        const dropped = { ...schema, tables: schema.tables.map((table) => (table.name === "post_tags" ? { ...table, fields: ["postId"] } : table)) };

        expect(relationReferencesUnknownField.run({ schema: dropped })[0]?.metadata).toMatchObject({ column: "tagId", owner: "post_tags" });
    });

    it("unindexed_relation_target flags the join table's `to` column when no index leads with it", () => {
        expect.assertions(2);

        const schema = fromServerSchema(schemaWith(defineTable(joinShape).index("byPair", ["postId", "tagId"], { unique: true })));
        const findings = unindexedRelationTarget.run({ schema });

        // `postId` leads the unique index, so only the reverse lookup through `tagId` scans the join table.
        expect(findings).toHaveLength(1);
        expect(findings[0]?.metadata).toMatchObject({ fkColumn: "tagId", table: "post_tags" });
    });
});
