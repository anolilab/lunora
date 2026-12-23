import { DatabaseSync } from "node:sqlite";

import { serveRelationFanout } from "@lunora/do";
import type { SchemaLike } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { decodeWire } from "@lunora/wire";
import { describe, expect, it } from "vitest";

import { UNFILTERED_RELATION_SCOPE, UNFILTERED_SCOPE_WIRE_KEY } from "../../../shared/relation-operators";
import { createCrossShardRelationCapabilities } from "../src/cross-shard-relations";

/**
 * A read `forbid` marks its relation nodes with `UNFILTERED_RELATION_SCOPE` so they resolve over every child row.
 * The cross-shard hop carries the child's read policy as JSON, and a symbol key does not survive JSON, so the shard
 * that serves the hop would resolve the same forbid over only the rows the caller may read: the oracle the marker
 * exists to close, reopened for a reverse relation that crosses shards.
 */
const markedForbid = (): Record<string, unknown> => {
    return { NOT: { comments: { some: { flagged: true }, [UNFILTERED_RELATION_SCOPE]: true } } };
};

const capture = async (args: Record<string, unknown>): Promise<{ args: Record<string, unknown> }> => {
    let sent: { args: Record<string, unknown> } | undefined;

    const { crossShardReader } = createCrossShardRelationCapabilities({
        fetch: async (request) => {
            sent = decodeWire(JSON.parse(await (request as Request).text())) as { args: Record<string, unknown> };

            return Response.json({ data: [], failed: 0, ok: 1 });
        },
        origin: "https://app.test",
    });

    await crossShardReader("local", args);

    return sent as { args: Record<string, unknown> };
};

const nodeOf = (where: unknown): Record<PropertyKey, unknown> => (where as { NOT: { comments: Record<PropertyKey, unknown> } }).NOT.comments;

describe("cross-shard relation hop keeps a forbid's unfiltered scope", () => {
    it("control: an ordinary relation node crosses the hop intact and without the field", async () => {
        expect.assertions(2);

        const sent = await capture({ where: { NOT: { comments: { some: { flagged: true } } } } });

        expect(nodeOf(sent.args.where).some).toStrictEqual({ flagged: true });
        expect(Object.hasOwn(nodeOf(sent.args.where), UNFILTERED_SCOPE_WIRE_KEY)).toBe(false);
    });

    it("the forbid's unfiltered marker on `where` crosses the hop as an explicit field", async () => {
        expect.assertions(1);

        const sent = await capture({ where: markedForbid() });

        expect(nodeOf(sent.args.where)[UNFILTERED_SCOPE_WIRE_KEY]).toBe(true);
    });

    it("the forbid's unfiltered marker inside `relationPolicies` crosses the hop as an explicit field", async () => {
        expect.assertions(1);

        const sent = await capture({ relationPolicies: { local: markedForbid() }, where: {} });
        const policies = sent.args.relationPolicies as Record<string, unknown>;

        expect(nodeOf(policies.local)[UNFILTERED_SCOPE_WIRE_KEY]).toBe(true);
    });
});

/**
 * Across the whole hop: the parent's reader encodes, the worker body goes through JSON, and the serving shard reads
 * through its real ctx-db. Two readers' comments flag two posts; the caller may read only their own comments, yet a
 * forbid that hides a post for a flagged comment must hide it whoever wrote the comment.
 */
const schema: SchemaLike = {
    tables: {
        comments: {
            indexes: [],
            relationMap: { post: { field: "postId", kind: "one", references: "_id", table: "posts" } },
            shape: { author: { kind: "string" }, flagged: { kind: "boolean" }, postId: { kind: "string" } },
        },
        posts: {
            indexes: [],
            relationMap: { comments: { field: "postId", kind: "many", references: "_id", table: "comments" } },
            shape: { title: { kind: "string" } },
        },
    },
};

const hopThroughShard = async (args: Record<string, unknown>): Promise<string[]> => {
    const database = new DatabaseSync(":memory:");
    const sql = {
        exec: (query: string, ...parameters: unknown[]) => {
            const rows = database.prepare(query).all(...(parameters as never[])) as Record<string, unknown>[];

            return { one: () => rows[0]!, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };

    runShardMigrations(sql as never, schema);

    const writer = createShardCtxDb({ schema, sql: sql as never });

    await writer.insert("posts", { _id: "p1", title: "flagged by someone else" }, { allowExplicitId: true });
    await writer.insert("posts", { _id: "p2", title: "clean" }, { allowExplicitId: true });
    await writer.insert("comments", { _id: "c1", author: "other", flagged: true, postId: "p1" }, { allowExplicitId: true });
    await writer.insert("comments", { _id: "c2", author: "me", flagged: false, postId: "p2" }, { allowExplicitId: true });

    const { crossShardReader } = createCrossShardRelationCapabilities({
        fetch: async (request) => {
            const body = decodeWire(JSON.parse(await (request as Request).text())) as { args: Record<string, unknown>; functionPath: string };
            const page = await serveRelationFanout(schema, writer, body.functionPath, body.args);

            return Response.json({ data: page, failed: 0, ok: 1 });
        },
        origin: "https://app.test",
    });

    const { page } = await crossShardReader("posts", args);

    database.close();

    return page.map((row) => String(row._id)).toSorted((a, b) => a.localeCompare(b));
};

describe("a forbid across the cross-shard hop, served by the real shard ctx-db", () => {
    const readable = { comments: { author: "me" } };

    it("control: without a forbid every post is returned", async () => {
        expect.assertions(1);

        await expect(hopThroughShard({ relationPolicies: readable, where: {} })).resolves.toStrictEqual(["p1", "p2"]);
    });

    it("control: a plain (filtered) node sees only the caller's comments, so the post the forbid should hide stays", async () => {
        expect.assertions(1);

        await expect(hopThroughShard({ relationPolicies: readable, where: { NOT: { comments: { some: { flagged: true } } } } })).resolves.toStrictEqual([
            "p1",
            "p2",
        ]);
    });

    it("a forbid's flagged comment written by someone else still hides the post", async () => {
        expect.assertions(1);

        await expect(hopThroughShard({ relationPolicies: readable, where: markedForbid() })).resolves.toStrictEqual(["p2"]);
    });
});
