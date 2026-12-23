/**
 * `rls()` over the real shard ctx-db: a `.withIndex()` range on the second field of a compound index holds under a
 * read policy whose pushed predicate is an `OR` (two grants, or an inline `OR`). One grant and an `in` list are
 * controls that never produced an `OR`.
 */
import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { Middleware, Policy } from "../src/index";
import { definePolicy, initLunora, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

interface TestContext {
    auth: { getIdentity: () => Promise<Record<string, unknown>>; userId: string };
    db: any;
}

interface Page {
    continueCursor: string;
    isDone: boolean;
    page: { _id: string }[];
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

const idsOf = (rows: ReadonlyArray<{ _id: string }>): string[] => rows.map((row) => row._id).toSorted((left, right) => left.localeCompare(right));

describe("rls() keeps a range on the second index field", () => {
    const schema = defineSchema({
        items: defineTable({ isPublic: v.boolean(), orgId: v.string(), ownerId: v.string(), priority: v.number() }).index("by_org_priority", [
            "orgId",
            "priority",
        ]),
    });

    const setup = async (): Promise<unknown> => {
        const sql = nodeSqlExec();

        runShardMigrations(sql, schema as never);

        let now = 1_700_000_000_000;
        const writer: any = createShardCtxDb({
            clock: () => {
                now += 1;

                return now;
            },
            schema: schema as never,
            sql,
        });

        for (const row of [
            { _id: "a_low_alice", isPublic: false, orgId: "orgA", ownerId: "alice", priority: 1 },
            { _id: "a_high_alice", isPublic: false, orgId: "orgA", ownerId: "alice", priority: 9 },
            { _id: "a_low_pub", isPublic: true, orgId: "orgA", ownerId: "bob", priority: 2 },
            { _id: "a_high_pub", isPublic: true, orgId: "orgA", ownerId: "bob", priority: 8 },
            { _id: "b_high_pub", isPublic: true, orgId: "orgB", ownerId: "bob", priority: 7 },
        ]) {
            // eslint-disable-next-line no-await-in-loop -- seeding
            await writer.insert("items", row, { allowExplicitId: true });
        }

        return writer;
    };

    const own = definePolicy<TestContext>({
        on: "read",
        table: "items",
        when: ({ auth }) => {
            return { ownerId: auth.userId };
        },
    });
    const pub = definePolicy<TestContext>({
        on: "read",
        table: "items",
        when: () => {
            return { isPublic: true };
        },
    });
    const orInline = definePolicy<TestContext>({
        on: "read",
        table: "items",
        when: ({ auth }) => {
            return { OR: [{ ownerId: auth.userId }, { isPublic: true }] };
        },
    });
    const inTwo = definePolicy<TestContext>({
        on: "read",
        table: "items",
        when: () => {
            return { ownerId: { in: ["alice", "bob"] } };
        },
    });
    const range = (q: any) => q.eq("orgId", "orgA").gte("priority", 5);

    const cases: [string, Policy<TestContext>[], string[]][] = [
        ["control: one grant", [own], ["a_high_alice"]],
        ["two grants (OR)", [own, pub], ["a_high_alice", "a_high_pub"]],
        ["inline OR", [orInline], ["a_high_alice", "a_high_pub"]],
        ["in two values", [inTwo], ["a_high_alice", "a_high_pub"]],
    ];

    describe.each(cases)("%s", (_name, policies, expected) => {
        it("collect", async () => {
            expect.hasAssertions();

            const writer = await setup();

            await expect(
                asUser(writer, "alice", policies, async (db) => idsOf(await db.query("items").withIndex("by_org_priority", range).collect())),
            ).resolves.toStrictEqual(expected);
        });

        it("paginate one by one", async () => {
            expect.hasAssertions();

            const writer = await setup();

            const seen = await asUser(writer, "alice", policies, async (db) => {
                const out: { _id: string }[] = [];
                let cursor: null | string = null;

                for (let step = 0; step < 8; step += 1) {
                    // eslint-disable-next-line no-await-in-loop -- cursor chain
                    const page = (await db.query("items").withIndex("by_org_priority", range).paginate({ cursor, numItems: 1 })) as Page;

                    out.push(...page.page);

                    if (page.isDone) {
                        break;
                    }

                    cursor = page.continueCursor;
                }

                return idsOf(out);
            });

            expect(seen).toStrictEqual(expected);
        });
    });
});
