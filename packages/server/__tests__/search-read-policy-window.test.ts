/**
 * A search under a read policy that is not pushed into SQL (a range, or any policy behind `mask()`) is filtered
 * after the engine reads its relevance window. The window must grow until the caller's matches are found or the
 * source is spent: rows of other identities that outrank the caller's own must not empty the caller's search.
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

const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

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
    notes: defineTable({ body: v.string(), ownerId: v.string(), secret: v.optional(v.string()) }).searchIndex("by_body", { field: "body" }),
});

// A range policy: equivalent to `ownerId = me`, but not pushable (the rls docs list ranges as checked row by row).
const ownNotesRange = definePolicy<TestContext>({
    on: "read",
    table: "notes",
    when: ({ auth }) => {
        return { ownerId: { gte: auth.userId, lte: auth.userId } };
    },
});
// The same rule as plain equality, which IS pushed into the search SQL.
const ownNotesEq = definePolicy<TestContext>({
    on: "read",
    table: "notes",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});

let lastSql: SqlExec | undefined;

const seed = async (hidden: number, mine = 0): Promise<unknown> => {
    const sql = nodeSqlExec();

    lastSql = sql;

    runShardMigrations(sql, schema as never);

    const writer: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: schema as never, sql });

    await writer.insert(
        "notes",
        { _id: "n_alice", body: "needle in a much longer note body with plenty of other words around it", ownerId: "alice" },
        { allowExplicitId: true },
    );

    const rows = [
        ...Array.from({ length: hidden }, () => {
            return { body: "needle needle needle", ownerId: "bob" };
        }),
        ...Array.from({ length: mine }, () => {
            return { body: "needle needle needle", ownerId: "alice" };
        }),
    ];

    for (let start = 0; start < rows.length; start += 200) {
        // eslint-disable-next-line no-await-in-loop -- seeding in chunks
        await writer.insertMany("notes", rows.slice(start, start + 200));
    }

    return writer;
};

const aliceReads = async (writer: unknown, policy: Policy<TestContext>, masked = false) =>
    asUser(
        writer,
        "alice",
        [policy],
        async (db) => {
            const search = () => db.query("notes").withSearchIndex("by_body", (q: any) => q.search("body", "needle"));
            const collected = await search().collect();
            const taken = await search().take(1);
            const page = await search().paginate({ cursor: null, numItems: 1 });

            return {
                collect: collected.map((row: any) => row._id),
                page: page.page.map((row: any) => row._id),
                pageIsDone: page.isDone,
                take: taken.map((row: any) => row._id),
            };
        },
        masked,
    );

const expected = { collect: ["n_alice"], page: ["n_alice"], pageIsDone: true, take: ["n_alice"] };

const outcomeOf = async (run: () => Promise<unknown>): Promise<unknown> =>
    run().catch((error: unknown) => {
        return { error: String(error) };
    });

describe("shard search under a read policy that is not pushed into SQL", () => {
    it("serves this search from the FTS5 companion (the Durable Object path, not the LIKE fallback)", async () => {
        expect.assertions(1);

        await seed(1);

        const tables = [...lastSql!.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE name = 'notes__fts_by_body'")].map((row) => row.name);

        expect(tables).toStrictEqual(["notes__fts_by_body"]);
    });

    it("control: with 10 hidden matches, a range policy finds the caller's note on every terminal", async () => {
        expect.assertions(1);

        const writer = await seed(10);

        await expect(aliceReads(writer, ownNotesRange)).resolves.toStrictEqual(expected);
    });

    it("control: with 1100 hidden better-ranked matches, the equality (pushed) policy finds the caller's note", async () => {
        expect.assertions(1);

        const writer = await seed(1100);

        await expect(aliceReads(writer, ownNotesEq)).resolves.toStrictEqual(expected);
    }, 60_000);

    it("with 1100 hidden better-ranked matches, a range policy still finds the caller's note", async () => {
        expect.assertions(1);

        const writer = await seed(1100);

        await expect(outcomeOf(async () => aliceReads(writer, ownNotesRange))).resolves.toStrictEqual(expected);
    }, 60_000);

    it("with 1100 hidden better-ranked matches, a policy behind mask() still finds the caller's note", async () => {
        expect.assertions(1);

        const writer = await seed(1100);

        await expect(outcomeOf(async () => aliceReads(writer, ownNotesEq, true))).resolves.toStrictEqual(expected);
    }, 60_000);

    it("control: more than 1,024 VISIBLE matches still refuse collect() instead of returning a prefix", async () => {
        expect.assertions(1);

        const writer = await seed(0, 1100);

        await expect(
            asUser(writer, "alice", [ownNotesRange], async (db) =>
                db
                    .query("notes")
                    .withSearchIndex("by_body", (q: any) => q.search("body", "needle"))
                    .collect(),
            ),
        ).rejects.toThrow(/more than 1024 documents match/u);
    }, 60_000);

    it("refuses loudly, instead of answering short, when the caller's matches sit behind more than the window bound", async () => {
        expect.assertions(1);

        const writer = await seed(8300);

        await expect(
            asUser(writer, "alice", [ownNotesRange], async (db) =>
                db
                    .query("notes")
                    .withSearchIndex("by_body", (q: any) => q.search("body", "needle"))
                    .take(1),
            ),
        ).rejects.toThrow(/best-ranked documents pass this search's filters/u);
    }, 120_000);
});
