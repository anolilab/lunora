import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import { definePolicy, defineSchema, defineTable, forbid, initLunora, rls } from "../src/index";
import { matchesWhere, provesWhere } from "../src/rls/where-match";

/**
 * A whole number past 2^53 whose shortest decimal text is not its exact integer (a nanosecond timestamp, a 64-bit id
 * held as a number) must match the same rows in SQL as in the in-memory matcher. SQLite read the stored document text
 * back as an INTEGER and compared it exactly against the REAL operand, so a `forbid` on such a value admitted the row.
 */
const schema = defineSchema({ t: defineTable({ n: v.optional(v.number()) }) });
const lunora = initLunora.dataModel<Record<string, never>>().create();

// String() prints 1700000000123456800; the double is 1700000000123456768, and neighbouring doubles are 256 apart.
const BIG = 1_700_000_000_123_456_800;
const NANOSECONDS = Date.parse("2026-12-25T10:11:12.345Z") * 1e6;
const filler = (count: number): number[] => Array.from({ length: count }, (_unused, index) => -(index + 1) * 7);

const makeWriter = async (stored: number): Promise<any> => {
    const database = new DatabaseSync(":memory:");
    const sql: SqlExec = {
        exec: <Row>(query: string, ...parameters: unknown[]) => {
            const rows = database.prepare(query).all(...(parameters as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };

    runShardMigrations(sql, schema as never);

    const writer: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: schema as never, sql });

    await writer.insert("t", { _id: "blocked", n: stored }, { allowExplicitId: true });
    await writer.insert("t", { _id: "fine", n: 7 }, { allowExplicitId: true });

    return writer;
};

const runWith = async (policies: unknown[], stored: number, body: (db: any) => Promise<unknown>): Promise<unknown> => {
    const writer = await makeWriter(stored);
    const handler = (lunora.query as any).use((rls as any)(policies)).query(async ({ ctx }: any) => body(ctx.db));

    return handler.handler(
        {
            auth: {
                getIdentity: async () => {
                    return { roles: [], userId: "u" };
                },
                userId: "u",
            },
            db: writer,
        },
        {},
    );
};

const forbidN = (value: unknown): unknown[] => [
    definePolicy({ on: "read", table: "t", when: () => true }),
    forbid({
        on: "read",
        table: "t",
        when: () => {
            return { n: value };
        },
    }),
];
const grantN = (value: unknown): unknown[] => [
    definePolicy({
        on: "read",
        table: "t",
        when: () => {
            return { n: value };
        },
    }),
];
const ids = (rows: { _id: string }[]): string[] => rows.map((row) => row._id).toSorted((left, right) => left.localeCompare(right));
const findAll = async (db: any): Promise<string[]> => {
    const { page } = await db.findMany("t", {});

    return ids(page);
};

describe("rls over whole numbers past 2^53", () => {
    it("agrees with the in-memory matcher on the stored value", () => {
        expect.assertions(3);

        expect(matchesWhere({ n: BIG }, { n: BIG })).toBe(true);
        expect(provesWhere({ n: BIG }, { n: BIG })).toBe(true);
        expect(matchesWhere({ n: BIG }, { NOT: { n: BIG } })).toBe(false);
    });

    it.each([
        ["a literal", BIG, BIG],
        ["a nanosecond timestamp", NANOSECONDS, NANOSECONDS],
    ])("hides the row a forbid on %s names", async (_name, blocked, stored) => {
        expect.assertions(1);

        await expect(runWith(forbidN(blocked), stored, findAll)).resolves.toStrictEqual(["fine"]);
    });

    it("hides the forbidden row from get and findFirst", async () => {
        expect.assertions(2);

        await expect(
            runWith(forbidN(BIG), BIG, async (db) => {
                const row = await db.get("t", "blocked");

                return row?._id ?? null;
            }),
        ).resolves.toBeNull();
        await expect(
            runWith(forbidN(BIG), BIG, async (db) => {
                const row = await db.findFirst("t", { where: { _id: "blocked" } });

                return row?._id ?? null;
            }),
        ).resolves.toBeNull();
    });

    it("re-checks query().collect() the same way", async () => {
        expect.assertions(1);

        await expect(runWith(forbidN(BIG), BIG, async (db) => ids(await db.query("t").collect()))).resolves.toStrictEqual(["fine"]);
    });

    it("grants the row an equality names", async () => {
        expect.assertions(1);

        await expect(runWith(grantN(BIG), BIG, findAll)).resolves.toStrictEqual(["blocked"]);
    });

    it("hides the row under a narrow and a wide notIn", async () => {
        expect.assertions(2);

        await expect(runWith(grantN({ notIn: [BIG] }), BIG, findAll)).resolves.toStrictEqual(["fine"]);
        await expect(runWith(grantN({ notIn: [BIG, ...filler(120)] }), BIG, findAll)).resolves.toStrictEqual(["fine"]);
    });

    it("keeps the boundary exact: gt excludes the equal row, gte includes it", async () => {
        expect.assertions(4);

        await expect(runWith(grantN({ gt: BIG }), BIG, findAll)).resolves.toStrictEqual([]);
        await expect(runWith(grantN({ gte: BIG }), BIG, findAll)).resolves.toStrictEqual(["blocked"]);
        await expect(runWith(grantN({ gt: BIG - 256 }), BIG, findAll)).resolves.toStrictEqual(["blocked"]);
        await expect(runWith(grantN({ lt: BIG + 256 }), BIG, findAll)).resolves.toStrictEqual(["blocked", "fine"]);
    });
});
