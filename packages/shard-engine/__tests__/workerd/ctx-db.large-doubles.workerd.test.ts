import { aroundEach, describe, expect, it } from "vitest";

import { matchesWhere } from "../../../server/src/rls/where-match";
import { v } from "../../../values/src/v";
import { createShardCtxDb, runShardMigrations } from "../../src/ctx-db";
import type { SchemaLike } from "../../src/schema-types";
import { createWorkerdExec, FRESH_DO_TIMEOUT, inFreshDurableObject } from "./_helpers/do-sqlite";

aroundEach(inFreshDurableObject, FRESH_DO_TIMEOUT);

/** Whole numbers past 2^53 whose shortest text is not the exact integer: SQLite reads the stored document text as INTEGER. */
const schema = { tables: { t: { indexes: [{ fields: ["n"], name: "by_n" }], shape: { n: v.optional(v.number()) } } } } as unknown as SchemaLike;
// String() prints 1700000000123456800; the double is 1700000000123456768, and neighbouring doubles are 256 apart.
const BIG = 1_700_000_000_123_456_800;
const NEXT = BIG + 256;
const SAFE = 2 ** 53 + 2;
const filler = (count: number): number[] => Array.from({ length: count }, (_unused, index) => -(index + 1) * 7);

const setup = async (): Promise<any> => {
    const { sql } = createWorkerdExec();

    runShardMigrations(sql, schema);

    const writer: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema, sql });

    await writer.insert("t", { _id: "row", n: BIG }, { allowExplicitId: true });
    await writer.insert("t", { _id: "next", n: NEXT }, { allowExplicitId: true });
    await writer.insert("t", { _id: "safe", n: SAFE }, { allowExplicitId: true });
    await writer.insert("t", { _id: "other", n: 7 }, { allowExplicitId: true });

    return writer;
};
const ids = async (writer: any, options: Record<string, unknown>) =>
    ((await writer.findMany("t", options)) as { page: { _id: string }[] }).page.map((row) => row._id).toSorted((left, right) => left.localeCompare(right));

describe("workerd DO SQLite: whole numbers past 2^53", () => {
    it("agrees with the in-memory matcher", () => {
        expect.assertions(2);

        expect(matchesWhere({ n: BIG }, { n: BIG })).toBe(true);
        expect(matchesWhere({ n: BIG }, { NOT: { n: BIG } })).toBe(false);
    });

    it("finds the row an equality names and keeps it out of every negation", async () => {
        expect.assertions(4);

        const writer = await setup();

        await expect(ids(writer, { where: { n: BIG } })).resolves.toStrictEqual(["row"]);
        await expect(ids(writer, { baseWhere: { NOT: { n: BIG } } })).resolves.toStrictEqual(["next", "other", "safe"]);
        await expect(ids(writer, { baseWhere: { n: { ne: BIG } } })).resolves.toStrictEqual(["next", "other", "safe"]);
        await expect(ids(writer, { baseWhere: { n: { notIn: [BIG] } } })).resolves.toStrictEqual(["next", "other", "safe"]);
    });

    it("matches a narrow and a wide in list the same way", async () => {
        expect.assertions(4);

        const writer = await setup();

        await expect(ids(writer, { where: { n: { in: [BIG, 7] } } })).resolves.toStrictEqual(["other", "row"]);
        await expect(ids(writer, { where: { n: { in: [BIG, ...filler(120)] } } })).resolves.toStrictEqual(["row"]);
        await expect(ids(writer, { baseWhere: { n: { notIn: [BIG, 7] } } })).resolves.toStrictEqual(["next", "safe"]);
        await expect(ids(writer, { baseWhere: { n: { notIn: [BIG, ...filler(120)] } } })).resolves.toStrictEqual(["next", "other", "safe"]);
    });

    it("keeps the boundary exact", async () => {
        expect.assertions(3);

        const writer = await setup();

        await expect(ids(writer, { where: { n: { gt: BIG } } })).resolves.toStrictEqual(["next"]);
        await expect(ids(writer, { where: { n: { gte: BIG } } })).resolves.toStrictEqual(["next", "row"]);
        await expect(ids(writer, { where: { n: { lte: BIG } } })).resolves.toStrictEqual(["other", "row", "safe"]);
    });

    it("leaves an exactly-representable number unchanged", async () => {
        expect.assertions(2);

        const writer = await setup();

        await expect(ids(writer, { where: { n: SAFE } })).resolves.toStrictEqual(["safe"]);
        await expect(ids(writer, { baseWhere: { n: { notIn: [SAFE] } } })).resolves.toStrictEqual(["next", "other", "row"]);
    });

    it("pages an index over the column without repeating or dropping a row", async () => {
        expect.assertions(1);

        const writer = await setup();
        const seen: string[] = [];
        let cursor: string | null = null;

        for (let step = 0; step < 8; step += 1) {
            // eslint-disable-next-line no-await-in-loop -- each page needs the previous cursor
            const result: any = await writer.query("t").withIndex("by_n").paginate({ cursor, numItems: 1 });

            seen.push(...(result.page as { _id: string }[]).map((row) => row._id));

            if (result.isDone) {
                break;
            }

            cursor = result.continueCursor;
        }

        expect(seen).toStrictEqual(["other", "safe", "row", "next"]);
    });
});
