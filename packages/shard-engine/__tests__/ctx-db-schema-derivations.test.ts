import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase } from "../src/ctx-db";
import type { RelationEdge, TableDefinitionLike } from "../src/schema-types";
import createSqliteExec from "./_helpers/node-sqlite";

const idOf = (table: string): { _meta: { tableName: string }; kind: string } => {
    return { _meta: { tableName: table }, kind: "id" };
};

const blogSchema = (): SchemaLike => {
    return {
        tables: {
            comments: {
                indexes: [],
                relationMap: { post: { field: "postId", kind: "one", onDelete: "cascade", references: "_id", table: "posts" } },
                shape: { body: { kind: "string" }, postId: idOf("posts") },
            },
            posts: {
                indexes: [],
                relationMap: { comments: { field: "postId", kind: "many", references: "_id", table: "comments" } },
                shape: { title: { kind: "string" } },
                softDeleteMode: { field: "deletedAt" },
            },
        },
    };
};

const taggedSchema = (): SchemaLike => {
    return {
        tables: {
            articles: {
                indexes: [],
                relationMap: { tags: { kind: "many", table: "tags", through: { from: "articleId", table: "articleTags", to: "tagId" } } },
                shape: { title: { kind: "string" } },
            },
            articleTags: {
                indexes: [],
                shape: { articleId: idOf("articles"), tagId: idOf("tags") },
            },
            tags: { indexes: [], shape: { name: { kind: "string" } } },
        },
    };
};

/** Wraps every table definition so reads of the facts the derivations walk are counted. */
const countingSchema = (schema: SchemaLike): { reads: () => number; schema: SchemaLike } => {
    let reads = 0;
    const tables: Record<string, TableDefinitionLike> = {};

    for (const [name, definition] of Object.entries(schema.tables)) {
        tables[name] = new Proxy(definition, {
            get(target, property, receiver) {
                if (property === "relationMap" || property === "shape") {
                    reads += 1;
                }

                return Reflect.get(target, property, receiver) as unknown;
            },
        });
    }

    return { reads: () => reads, schema: { ...schema, tables } };
};

let harness: ReturnType<typeof createSqliteExec>;

const writerFor = (schema: SchemaLike, inTransaction: () => boolean = () => true): DatabaseWriterLike =>
    createShardContextDatabase({ clock: () => 1_700_000_000_000, inTransaction, schema, sql: harness.sql });

describe("ctx-db schema derivations", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("walks the schema once, not once per writer", () => {
        expect.assertions(2);

        const counted = countingSchema(blogSchema());

        writerFor(counted.schema);

        const afterFirst = counted.reads();

        writerFor(counted.schema);

        expect(counted.reads()).toBe(afterFirst);

        writerFor(counted.schema);

        expect(counted.reads()).toBe(afterFirst);
    });

    it("keeps each schema's facts separate and shares them between writers of one schema", () => {
        expect.assertions(5);

        const blog = blogSchema();
        const tagged = taggedSchema();
        const blogWriter = writerFor(blog);
        const taggedWriter = writerFor(tagged);

        expect(blogWriter.relationEdges?.map((edge) => edge.name)).toStrictEqual(["comments.postId"]);
        expect(taggedWriter.relationEdges?.map((edge) => edge.name)).toStrictEqual(["articleTags.articleId", "articleTags.tagId"]);
        expect(Object.keys(blogWriter.relationWrites ?? {})).toStrictEqual(["comments", "posts"]);
        expect(Object.keys(taggedWriter.relationWrites ?? {})).toStrictEqual(["articles"]);
        expect(writerFor(blog).relationEdges).toBe(blogWriter.relationEdges);
    });

    it("freezes the shared edge list so one writer cannot change another's", () => {
        expect.assertions(2);

        const schema = blogSchema();
        const first = writerFor(schema);

        expect(() => {
            (first.relationEdges as RelationEdge[]).push({ array: false, column: "x", name: "posts.x", sourceTable: "posts", targetTable: "posts" });
        }).toThrow(TypeError);
        expect(writerFor(schema).relationEdges?.map((edge) => edge.name)).toStrictEqual(["comments.postId"]);
    });

    it("freezes each shared edge so one writer cannot rewrite another's foreign-key checks", () => {
        expect.assertions(2);

        const schema = blogSchema();
        const [edge] = writerFor(schema).relationEdges ?? [];

        expect(() => {
            (edge as { column: string }).column = "title";
        }).toThrow(TypeError);
        expect(writerFor(schema).relationEdges?.[0]?.column).toBe("postId");
    });

    it("freezes each shared relation-write descriptor", () => {
        expect.assertions(2);

        const schema = blogSchema();
        const descriptor = writerFor(schema).relationWrites?.["comments"]?.["post"];

        expect(() => {
            (descriptor as { field: string }).field = "body";
        }).toThrow(TypeError);
        expect(writerFor(schema).relationWrites?.["comments"]?.["post"]).toMatchObject({ field: "postId" });
    });

    it("freezes a many-to-many descriptor and its join table in every writer's copy", () => {
        expect.assertions(3);

        const schema = taggedSchema();
        const descriptor = writerFor(schema).relationWrites?.["articles"]?.["tags"];

        expect(() => {
            (descriptor as { table: string }).table = "articles";
        }).toThrow(TypeError);
        expect(() => {
            (descriptor?.through as { table: string }).table = "tags";
        }).toThrow(TypeError);
        expect(writerFor(schema).relationWrites?.["articles"]?.["tags"]).toMatchObject({
            table: "tags",
            through: { from: "articleId", table: "articleTags", to: "tagId" },
        });
    });

    it("publishes the shared soft-delete and delete re-read collections read-only", () => {
        expect.assertions(6);

        const schema = blogSchema();
        const first = writerFor(schema);

        expect(() => {
            Map.prototype.set.call(first.softDeleteFields, "comments", "body");
        }).toThrow(TypeError);
        expect(() => {
            Map.prototype.clear.call(first.checkedForeignKeys);
        }).toThrow(TypeError);
        expect(() => {
            Set.prototype.add.call(first.deleteRereadTables, "comments");
        }).toThrow(TypeError);

        const second = writerFor(schema);

        expect([...(second.softDeleteFields ?? [])]).toStrictEqual([["posts", "deletedAt"]]);
        expect(second.deleteRereadTables?.has("comments")).toBe(false);
        expect([...(second.checkedForeignKeys?.keys() ?? [])]).toStrictEqual([...(first.checkedForeignKeys?.keys() ?? [])]);
    });

    it("answers a many-to-many write's transaction state per writer", () => {
        expect.assertions(4);

        const schema = taggedSchema();
        let firstInTransaction = true;
        const first = writerFor(schema, () => firstInTransaction);
        const second = writerFor(schema, () => false);
        const refusalOf = (writer: DatabaseWriterLike): string | undefined => {
            const info = writer.relationWrites?.["articles"]?.["tags"];

            return info?.through === undefined ? "not a through relation" : info.refusalNow();
        };

        expect(refusalOf(first)).toBeUndefined();
        expect(refusalOf(second)).toMatch(/run it in a mutation/u);

        firstInTransaction = false;

        expect(refusalOf(first)).toMatch(/run it in a mutation/u);

        expect(refusalOf(writerFor(schema, () => true))).toBeUndefined();
    });

    it("hands a schema without many-to-many relations the shared relation-write map as it is", () => {
        expect.assertions(2);

        const schema = blogSchema();
        const first = writerFor(schema);

        expect(first.relationWrites).toBeDefined();
        expect(writerFor(schema, () => false).relationWrites).toBe(first.relationWrites);
    });
});
