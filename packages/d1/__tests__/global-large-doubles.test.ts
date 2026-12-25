import type { DatabaseWriterLike, SchemaLike } from "@lunora/shard-engine";
import { beforeEach, describe, expect, it } from "vitest";

import { v } from "../../values/src/v";
import { createD1CtxDb as createD1ContextDatabase } from "../src/d1-ctx-db";
import { createD1Exec } from "./_helpers/node-sqlite-d1";

/**
 * A `.global()` number column is REAL, so a bound whole number past 2^53 compares right. A wide `in` list travels as
 * JSON text, which SQLite reads as INTEGER, and that is not equal to the REAL cell holding the same double.
 */
const schema: SchemaLike = {
    tables: {
        events: {
            indexes: [{ fields: ["at"], name: "by_at" }],
            shape: {
                at: { _meta: { column: { notNull: true } }, kind: "number" },
                label: { _meta: { column: { notNull: true } }, kind: "string" },
                obj: v.optional(v.object({ n: v.number() })),
            },
            shardMode: { kind: "global" },
        },
    },
};

// String() prints 1700000000123456800; the double is 1700000000123456768, and neighbouring doubles are 256 apart.
const BIG = 1_700_000_000_123_456_800;
const NEXT = BIG + 256;
const PREVIOUS = BIG - 256;
const filler = (count: number): number[] => Array.from({ length: count }, (_unused, index) => -(index + 1) * 7);

let writer: DatabaseWriterLike;
let statements: string[];

const ids = async (options: Record<string, unknown>): Promise<unknown[]> => {
    const { page } = await writer.findMany("events", options);

    return page.map((document_) => document_["_id"]).toSorted((left, right) => String(left).localeCompare(String(right)));
};

describe("global table whole numbers past 2^53", () => {
    beforeEach(async () => {
        const harness = createD1Exec();

        statements = [];
        writer = createD1ContextDatabase({
            clock: () => 1_700_000_000_000,
            exec: {
                ...harness.exec,
                all: (query, parameters) => {
                    statements.push(query);

                    return harness.exec.all(query, parameters);
                },
            },
            schema,
        });

        await writer.insert("events", { _id: "big", at: BIG, label: "big", obj: { n: BIG } }, { allowExplicitId: true });
        await writer.insert("events", { _id: "next", at: NEXT, label: "next", obj: { n: NEXT } }, { allowExplicitId: true });
        await writer.insert("events", { _id: "previous", at: PREVIOUS, label: "previous", obj: { n: PREVIOUS } }, { allowExplicitId: true });
        await writer.insert("events", { _id: "small", at: 7, label: "small", obj: { n: 7 } }, { allowExplicitId: true });
    });

    it("matches a narrow in list and excludes it under notIn", async () => {
        expect.assertions(2);

        await expect(ids({ where: { at: { in: [BIG, 7] } } })).resolves.toStrictEqual(["big", "small"]);
        await expect(ids({ baseWhere: { at: { notIn: [BIG, 7] } } })).resolves.toStrictEqual(["next", "previous"]);
    });

    it("matches a wide in list and excludes it under notIn", async () => {
        expect.assertions(2);

        await expect(ids({ where: { at: { in: [BIG, ...filler(120)] } } })).resolves.toStrictEqual(["big"]);
        await expect(ids({ baseWhere: { at: { notIn: [BIG, ...filler(120)] } } })).resolves.toStrictEqual(["next", "previous", "small"]);
    });

    it("matches the other doubles in a wide list that holds two of them", async () => {
        expect.assertions(1);

        await expect(ids({ where: { at: { in: [NEXT, PREVIOUS, ...filler(120)] } } })).resolves.toStrictEqual(["next", "previous"]);
    });

    it("agrees on equality, negation and the exact boundary", async () => {
        expect.assertions(4);

        await expect(ids({ where: { at: BIG } })).resolves.toStrictEqual(["big"]);
        await expect(ids({ baseWhere: { NOT: { at: BIG } } })).resolves.toStrictEqual(["next", "previous", "small"]);
        await expect(ids({ where: { at: { gt: BIG } } })).resolves.toStrictEqual(["next"]);
        await expect(ids({ where: { at: { lte: BIG } } })).resolves.toStrictEqual(["big", "previous", "small"]);
    });

    it("leaves a plain column comparison unwrapped so its index still serves it", async () => {
        expect.assertions(2);

        statements.length = 0;
        await ids({ where: { at: BIG } });
        await ids({ where: { at: { gt: BIG } } });

        const reads = statements.filter((query) => query.startsWith("SELECT"));

        expect(reads.length).toBeGreaterThan(0);
        expect(reads.filter((query) => query.includes("typeof"))).toStrictEqual([]);
    });

    it("compares a path leaf of an object column exactly", async () => {
        expect.assertions(3);

        await expect(ids({ where: { "obj.n": BIG } })).resolves.toStrictEqual(["big"]);
        await expect(ids({ baseWhere: { "obj.n": { notIn: [BIG] } } })).resolves.toStrictEqual(["next", "previous", "small"]);
        await expect(ids({ where: { "obj.n": { in: [BIG, ...filler(120)] } } })).resolves.toStrictEqual(["big"]);
    });
});
