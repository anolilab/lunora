/**
 * A read policy that is not pushable as a whole is usually an AND of an exact equality (the tenant) and a part SQL
 * cannot judge exactly (a range). The equality is pushed as a pre-filter and the full policy still decides every
 * row, so another tenant's better-ranked rows can neither empty nor break the caller's search or keyset read.
 */
import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { Middleware, Policy } from "../src/index";
import { definePolicy, initLunora, mask, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

interface TestContext {
    auth: { getIdentity: () => Promise<Record<string, unknown>>; userId: string };
    db: any;
}

const lunora = initLunora.dataModel<Record<string, never>>().create();

const rlsForTest = (policies: ReadonlyArray<Policy<TestContext>>): Middleware<any, any> =>
    (rls as unknown as (p: ReadonlyArray<Policy<TestContext>>) => Middleware<any, any>)(policies);

const statements: string[] = [];
const counters = { rowsRead: 0 };

const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            statements.push(query);
            counters.rowsRead += rows.length;

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

const asUser = async <T>(
    writer: unknown,
    userId: string,
    policies: ReadonlyArray<Policy<TestContext>>,
    body: (db: any) => Promise<T>,
    masked = false,
): Promise<T> =>
    (masked ? lunora.query.use(mask({ notes: { secret: "redact" } } as never) as never).use(rlsForTest(policies)) : lunora.query.use(rlsForTest(policies)))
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

const schema = defineSchema({
    notes: defineTable({ body: v.string(), ownerId: v.string(), priority: v.number(), secret: v.optional(v.string()) })
        .index("by_owner", ["ownerId"])
        .searchIndex("by_body", { field: "body" }),
});

const policyOf = (when: (auth: { userId: string | null }) => Record<string, unknown>): Policy<TestContext> =>
    definePolicy<TestContext>({ on: "read", table: "notes", when: ({ auth }) => when(auth) });

// The tenant equality beside a range: not pushable as a whole, its equality conjunct is.
const tenantAndRange = policyOf((auth) => {
    return { ownerId: auth.userId, priority: { gte: 5 } };
});
const tenantAndRangeInAnd = policyOf((auth) => {
    return { AND: [{ ownerId: auth.userId }, { priority: { gte: 5 } }] };
});
// A range only: no conjunct to push.
const rangeOnly = policyOf((auth) => {
    return { ownerId: { gte: auth.userId, lte: auth.userId } };
});
// An OR on top: one conjunct as a whole, not wholly pushable, so it is not split.
const orTopped = policyOf((auth) => {
    return { OR: [{ ownerId: auth.userId }, { priority: { gte: 99 } }] };
});

const seed = async (hidden: number, options: { mine?: number } = {}): Promise<unknown> => {
    const sql = nodeSqlExec();

    runShardMigrations(sql, schema as never);

    const writer: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: schema as never, sql });

    await writer.insert(
        "notes",
        { _id: "n_alice", body: "needle in a much longer note body with plenty of other words around it", ownerId: "alice", priority: 7 },
        { allowExplicitId: true },
    );

    const rows = [
        ...Array.from({ length: hidden }, () => {
            return { body: "needle needle needle", ownerId: "bob", priority: 9 };
        }),
        // Alice's rows below the range: hidden from her by the policy, though the tenant equality holds.
        ...Array.from({ length: options.mine ?? 0 }, (_unused, index) => {
            return { body: "other", ownerId: "alice", priority: index % 2 === 0 ? 1 : 8 };
        }),
    ];

    for (let start = 0; start < rows.length; start += 200) {
        // eslint-disable-next-line no-await-in-loop -- seeding in chunks
        await writer.insertMany("notes", rows.slice(start, start + 200));
    }

    return writer;
};

const search = (db: any) => db.query("notes").withSearchIndex("by_body", (q: any) => q.search("body", "needle"));

const aliceReads = async (writer: unknown, policy: Policy<TestContext>, masked = false) =>
    asUser(
        writer,
        "alice",
        [policy],
        async (db) => {
            const collected = await search(db).collect();
            const taken = await search(db).take(1);
            const page = await search(db).paginate({ cursor: null, numItems: 1 });

            return { collect: collected.map((row: any) => row._id), page: page.page.map((row: any) => row._id), take: taken.map((row: any) => row._id) };
        },
        masked,
    );

const expected = { collect: ["n_alice"], page: ["n_alice"], take: ["n_alice"] };

describe("shard search under a policy with a pushable conjunct", () => {
    it.each([1100, 9000])(
        "finds the caller's note behind %i better-ranked rows of another tenant, without throwing",
        async (hidden) => {
            expect.assertions(2);

            const writer = await seed(hidden);

            await expect(aliceReads(writer, tenantAndRange)).resolves.toStrictEqual(expected);
            await expect(aliceReads(writer, tenantAndRangeInAnd)).resolves.toStrictEqual(expected);
        },
        120_000,
    );

    it("behind mask(), the tenant conjunct still narrows the read", async () => {
        expect.assertions(1);

        const writer = await seed(9000);

        await expect(aliceReads(writer, tenantAndRange, true)).resolves.toStrictEqual(expected);
    }, 120_000);

    it("a conjunct naming a masked column never reaches SQL from a masked reader", async () => {
        expect.assertions(2);

        const writer = await seed(10);
        const onSecret = policyOf((auth) => {
            return { ownerId: auth.userId, secret: { ne: "x" } };
        });
        const onOwner = policyOf((auth) => {
            return { ownerId: auth.userId, priority: { gte: 5 } };
        });
        const onMaskedEquality = policyOf((auth) => {
            return { ownerId: auth.userId, secret: "x" };
        });

        statements.length = 0;
        await aliceReads(writer, onOwner, true);
        await aliceReads(writer, onSecret, true);
        await aliceReads(writer, onMaskedEquality, true);

        expect(statements.filter((statement) => /secret/u.test(statement))).toStrictEqual([]);

        // Control: the unmasked reader does push a conjunct on that column.
        statements.length = 0;
        await aliceReads(writer, onMaskedEquality, false);

        expect(statements.some((statement) => /secret/u.test(statement))).toBe(true);
    }, 60_000);

    it("control: a policy with no pushable conjunct keeps the bounded window", async () => {
        expect.assertions(2);

        const writer = await seed(8300);

        await expect(aliceReads(writer, rangeOnly)).rejects.toThrow(/best-ranked documents pass this search's filters/u);
        await expect(aliceReads(writer, orTopped)).rejects.toThrow(/best-ranked documents pass this search's filters/u);
    }, 120_000);

    it("control: with a few hidden rows the same policies answer the same", async () => {
        expect.assertions(3);

        const writer = await seed(10);

        await expect(aliceReads(writer, tenantAndRange)).resolves.toStrictEqual(expected);
        await expect(aliceReads(writer, rangeOnly)).resolves.toStrictEqual(expected);
        await expect(aliceReads(writer, orTopped)).resolves.toStrictEqual(expected);
    }, 60_000);
});

describe("keyset read under a policy with a pushable conjunct", () => {
    const visible = async (writer: unknown, policy: Policy<TestContext>) =>
        asUser(writer, "alice", [policy], async (db) => {
            const ids: string[] = [];
            let cursor: string | null = null;

            for (let guard = 0; guard < 100; guard += 1) {
                // eslint-disable-next-line no-await-in-loop -- each page's cursor comes from the one before
                const page: any = await db.query("notes").paginate({ cursor, numItems: 7 });

                ids.push(...page.page.map((row: any) => row._id));

                if (page.isDone) {
                    break;
                }

                cursor = page.continueCursor;
            }

            const collected = await db.query("notes").collect();

            return {
                collected: collected.map((row: any) => row._id).toSorted((a: string, b: string) => a.localeCompare(b)),
                paged: ids.toSorted((a: string, b: string) => a.localeCompare(b)),
            };
        });

    it("returns exactly the policy-visible rows across pages, reading only the caller's partition", async () => {
        expect.assertions(4);

        const writer = await seed(3000, { mine: 40 });

        counters.rowsRead = 0;

        const result = await visible(writer, tenantAndRange);
        const read = counters.rowsRead;
        const everything: any[] = await (writer as any).query("notes").collect();
        const wanted = everything
            .filter((row) => row.ownerId === "alice" && row.priority >= 5)
            .map((row) => row._id)
            .toSorted((a: string, b: string) => a.localeCompare(b));

        expect(wanted).toHaveLength(21);
        expect(result.paged).toStrictEqual(wanted);
        expect(result.collected).toStrictEqual(wanted);
        // 3,000 of another tenant's rows are never read: the statements stay near the caller's own 41.
        expect(read).toBeLessThan(500);
    }, 120_000);

    it("control: a range-only policy returns the same rows, scanning the whole table", async () => {
        expect.assertions(1);

        const writer = await seed(300, { mine: 40 });
        const result = await visible(writer, rangeOnly);

        expect(result.paged).toHaveLength(41);
    }, 60_000);
});
