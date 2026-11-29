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
