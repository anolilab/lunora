/**
 * A read `forbid` holding a relation predicate (`some` / `is` / `every` / `none`, under `NOT` too) is resolved over
 * every child row, not only the rows the caller can read: a forbid that missed a flagged comment because someone
 * else wrote it would hide nothing. A grant still leans only on the children the caller can read.
 */
import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { Middleware, Policy } from "../src/index";
import { definePolicy, forbid, initLunora, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

interface TestContext {
    auth: { getIdentity: () => Promise<Record<string, unknown>>; userId: string };
    db: any;
}

const lunora = initLunora.dataModel<Record<string, never>>().create();

const rlsForTest = (policies: ReadonlyArray<Policy<TestContext>>): Middleware<any, any> =>
    (rls as unknown as (p: ReadonlyArray<Policy<TestContext>>) => Middleware<any, any>)(policies);

const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

const asUser = async <T>(writer: unknown, userId: string, policies: ReadonlyArray<Policy<TestContext>>, body: (db: any) => Promise<T>): Promise<T> =>
    lunora.query
        .use(rlsForTest(policies))
        .query(async ({ ctx }) => body((ctx as unknown as TestContext).db))
        .handler(
            {
                auth: {
                    getIdentity: async () => {
                        return { roles: [], userId };
                    },
                    userId,
                },
                db: writer,
            } satisfies TestContext,
            {},
        );

const ids = (rows: ReadonlyArray<{ _id: string }>): string[] => rows.map((row) => row._id).toSorted((left, right) => left.localeCompare(right));

const schema = defineSchema({
    comments: defineTable({ authorId: v.string(), docId: v.id("docs"), flagged: v.boolean() }).relations((r) => {
        return { doc: r.one("docs", { field: "docId" }) };
    }),
    docs: defineTable({ title: v.string() }).relations((r) => {
        return { comments: r.many("comments", { field: "docId" }) };
    }),
});

const setup = async (flaggedBy: string): Promise<any> => {
    const sql = nodeSqlExec();

    runShardMigrations(sql, schema as never);

    const writer: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: schema as never, sql });

    await writer.insert("docs", { _id: "d_flagged", title: "flagged doc" }, { allowExplicitId: true });
    await writer.insert("docs", { _id: "d_clean", title: "clean doc" }, { allowExplicitId: true });
    await writer.insert("comments", { _id: "c1", authorId: flaggedBy, docId: "d_flagged", flagged: true }, { allowExplicitId: true });

    return writer;
};

/** The same data under `.rls("required")`: the writer handed to a handler is the guarded one. */
const setupRequired = async (flaggedBy: string): Promise<any> => {
    const requiredSchema = (schema as unknown as { rls: (mode: "required") => unknown }).rls("required");
    const sql = nodeSqlExec();

    runShardMigrations(sql, requiredSchema as never);

    const seed: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: requiredSchema as never, sql });

    await seed.insert("docs", { _id: "d_flagged", title: "flagged doc" }, { allowExplicitId: true });
    await seed.insert("docs", { _id: "d_clean", title: "clean doc" }, { allowExplicitId: true });
    await seed.insert("comments", { _id: "c1", authorId: flaggedBy, docId: "d_flagged", flagged: true }, { allowExplicitId: true });

    return createShardCtxDb({ clock: () => 1_700_000_000_000, enforceRls: true, schema: requiredSchema as never, sql });
};

// Comments: each user reads only their own.
const ownComments = definePolicy<TestContext>({
    on: "read",
    table: "comments",
    when: ({ auth }) => {
        return { authorId: auth.userId };
    },
});
// Docs: everyone reads every doc, EXCEPT a doc that carries a flagged comment.
const readDocs = definePolicy<TestContext>({ on: "read", table: "docs", when: () => true });
const hideFlagged = forbid<TestContext>({
    on: "read",
    table: "docs",
    when: () => {
        return { comments: { some: { flagged: true } } };
    },
});

const listIds = async (writer: unknown, policies: ReadonlyArray<Policy<TestContext>>, user = "alice") =>
    asUser(writer, user, policies, async (db) => {
        const { page } = await db.findMany("docs", {});

        return ids(page);
    });

describe("a read forbid over a relation predicate sees every child row", () => {
    it("control: the forbid hides the flagged doc when the reader can see the flagged comment", async () => {
        expect.assertions(1);

        const writer = await setup("alice");

        await expect(listIds(writer, [ownComments, readDocs, hideFlagged])).resolves.toStrictEqual(["d_clean"]);
    });

    it("hides the flagged doc when the flagged comment is someone else's, on findMany and get", async () => {
        expect.assertions(2);

        const writer = await setup("bob");

        await expect(listIds(writer, [ownComments, readDocs, hideFlagged])).resolves.toStrictEqual(["d_clean"]);
        await expect(asUser(writer, "alice", [ownComments, readDocs, hideFlagged], async (db) => db.get("docs", "d_flagged"))).resolves.toBeNull();
    });

    it("holds under NOT, `none`, `every` and a nested relation, whoever wrote the flagged comment", async () => {
        expect.assertions(3);

        const writer = await setup("bob");
        const forbidding = (when: () => Record<string, unknown>): Policy<TestContext> => forbid<TestContext>({ on: "read", table: "docs", when });

        // `none`: forbids a doc with no unflagged comment; d_clean has no comments at all, so it is refused too.
        await expect(
            listIds(writer, [
                ownComments,
                readDocs,
                forbidding(() => {
                    return { comments: { none: { flagged: false } } };
                }),
            ]),
        ).resolves.toStrictEqual([]);
        // `NOT some`: forbids every doc without a flagged comment, so only the flagged one stays.
        await expect(
            listIds(writer, [
                ownComments,
                readDocs,
                forbidding(() => {
                    return { NOT: { comments: { some: { flagged: true } } } };
                }),
            ]),
        ).resolves.toStrictEqual(["d_flagged"]);
        // `every`: a doc whose every comment is flagged is refused (the childless doc too).
        await expect(
            listIds(writer, [
                ownComments,
                readDocs,
                forbidding(() => {
                    return { comments: { every: { flagged: true } } };
                }),
            ]),
        ).resolves.toStrictEqual([]);
    });

    it("does not narrow a grant: a grant over the relation still sees only the comments the caller can read", async () => {
        expect.assertions(2);

        const grantFlagged = definePolicy<TestContext>({
            on: "read",
            table: "docs",
            when: () => {
                return { comments: { some: { flagged: true } } };
            },
        });

        await expect(listIds(await setup("alice"), [ownComments, grantFlagged])).resolves.toStrictEqual(["d_flagged"]);
        await expect(listIds(await setup("bob"), [ownComments, grantFlagged])).resolves.toStrictEqual([]);
    });

    it("does not widen a caller's own where: its relation predicate still sees only readable comments", async () => {
        expect.assertions(1);

        const writer = await setup("bob");

        await expect(
            asUser(writer, "alice", [ownComments, readDocs], async (db) => {
                const { page } = await db.findMany("docs", { where: { comments: { some: { flagged: true } } } });

                return ids(page);
            }),
        ).resolves.toStrictEqual([]);
    });

    it("does not mark a decision a grant shares: a forbid and a grant returning one object resolve it separately", async () => {
        expect.assertions(1);

        const shared = { comments: { some: { flagged: true } } };
        const grant = definePolicy<TestContext>({ on: "read", table: "docs", when: () => shared });
        const refuse = forbid<TestContext>({ on: "read", table: "docs", when: () => shared });

        // The forbid hides d_flagged outright; the grant (the doc's only grant) must not turn into an unfiltered read.
        await expect(listIds(await setup("bob"), [ownComments, grant, refuse])).resolves.toStrictEqual([]);
    });

    it("resolves a nested relation under a forbid over every child, whoever wrote them", async () => {
        expect.assertions(2);

        const writer = await setup("bob");
        const viaNested = forbid<TestContext>({
            on: "read",
            table: "docs",
            when: () => {
                return { comments: { some: { doc: { is: { title: "flagged doc" } }, flagged: true } } };
            },
        });

        await expect(listIds(writer, [ownComments, readDocs, viaNested])).resolves.toStrictEqual(["d_clean"]);
        await expect(
            asUser(writer, "alice", [ownComments, readDocs, hideFlagged], async (db) => db.findFirst("docs", { where: { title: "flagged doc" } })),
        ).resolves.toBeNull();
    });

    describe('.rls("required")', () => {
        it("a forbid reads a child table that has no read policy; a grant over it still fails closed", async () => {
            expect.assertions(2);

            const policies = [readDocs, hideFlagged];
            const grantOverChildren = definePolicy<TestContext>({
                on: "read",
                table: "docs",
                when: () => {
                    return { comments: { some: { flagged: true } } };
                },
            });

            await expect(listIds(await setupRequired("bob"), policies)).resolves.toStrictEqual(["d_clean"]);
            await expect(listIds(await setupRequired("bob"), [grantOverChildren])).rejects.toMatchObject({ code: "RLS_REQUIRED" });
        });
    });
});
