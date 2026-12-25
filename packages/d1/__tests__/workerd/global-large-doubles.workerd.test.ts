import type { SchemaLike } from "@lunora/shard-engine";
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { matchesWhere } from "../../../server/src/rls/where-match";
import { v } from "../../../values/src/v";
import type { D1Exec } from "../../src/d1-ctx-db";
import { createD1CtxDb, runD1GlobalTableMigrations } from "../../src/d1-ctx-db";

/** A `.global()` number column is REAL; a wide `in` list reaches SQLite as JSON text, which it reads as INTEGER. */
const exec: D1Exec = {
    all: async (query, parameters) => {
        const { results } = await env.DB.prepare(query)
            .bind(...parameters)
            .all();

        return results;
    },
    run: async (query, parameters) => {
        await env.DB.prepare(query)
            .bind(...parameters)
            .run();
    },
};
const schema = { tables: { t: { indexes: [], shape: { n: v.optional(v.number()) }, shardMode: { kind: "global" } } } } as unknown as SchemaLike;
// String() prints 1700000000123456800; the double is 1700000000123456768, and neighbouring doubles are 256 apart.
const BIG = 1_700_000_000_123_456_800;
const SAFE = 2 ** 53 + 2;
const filler = (count: number): number[] => Array.from({ length: count }, (_unused, index) => -(index + 1) * 7);

const setup = async (value: number): Promise<any> => {
    await env.DB.prepare("DROP TABLE IF EXISTS t").run();
    await runD1GlobalTableMigrations(exec, schema);

    const writer: any = createD1CtxDb({ exec, idGenerator: () => crypto.randomUUID(), schema });

    await writer.insert("t", { _id: "row", n: value }, { allowExplicitId: true });
    await writer.insert("t", { _id: "other", n: 7 }, { allowExplicitId: true });

    return writer;
};
const ids = async (writer: any, options: Record<string, unknown>) =>
    ((await writer.findMany("t", options)) as { page: { _id: string }[] }).page.map((row) => row._id).toSorted((left, right) => left.localeCompare(right));

describe("workerd D1: wide in / notIn list over whole numbers past 2^53", () => {
    it.each([
        ["a number whose text is not its integer, one item", BIG, 0],
        ["a number whose text is its integer, wide list", SAFE, 120],
        ["a number whose text is not its integer, wide list", BIG, 120],
    ])("%s: in finds the row, notIn hides it", async (_name, value, extra) => {
        expect.assertions(2);

        const writer = await setup(value);
        const list = [value, ...filler(extra)];

        await expect(ids(writer, { where: { n: { in: list } } })).resolves.toStrictEqual(["row"]);
        await expect(ids(writer, { baseWhere: { n: { notIn: list } } })).resolves.toStrictEqual(["other"]);
    });

    it("agrees with the in-memory matcher", () => {
        expect.assertions(2);

        expect(matchesWhere({ n: BIG }, { n: { in: [BIG, ...filler(120)] } })).toBe(true);
        expect(matchesWhere({ n: BIG }, { n: { notIn: [BIG, ...filler(120)] } })).toBe(false);
    });
});
