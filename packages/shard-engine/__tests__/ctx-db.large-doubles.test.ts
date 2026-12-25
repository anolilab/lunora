import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { doWhereTextStrategy } from "../src/reader-keyset";
import { textFragments } from "../src/where-fragments";
import { compileWhereSql } from "../src/where-sql";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * A `v.number()` holding a whole number past 2^53 whose shortest decimal text is not its exact integer (a nanosecond
 * timestamp, a 64-bit id held as a number) is written into the document as that text, which SQLite reads back as an
 * INTEGER. The operand binds as a REAL, and SQLite compares the two exactly, so the same double used to miss `eq` /
 * `in` and slip through every negation.
 */
const schema: SchemaLike = {
    tables: {
        events: {
            indexes: [{ fields: ["at"], name: "by_at" }],
            shape: { at: { kind: "number" }, label: { kind: "string" } },
        },
    },
};

// String() prints 1700000000123456800; the double is 1700000000123456768, and neighbouring doubles are 256 apart.
const BIG = 1_700_000_000_123_456_800;
const NEXT = BIG + 256;
const PREVIOUS = BIG - 256;
const filler = (count: number): number[] => Array.from({ length: count }, (_unused, index) => -(index + 1) * 7);

let harness: ReturnType<typeof createSqliteExec>;
let writer: DatabaseWriterLike;

const ids = async (options: Record<string, unknown>): Promise<unknown[]> => {
    const { page } = await writer.findMany("events", options);

    return page.map((document_) => document_["_id"]).toSorted((left, right) => String(left).localeCompare(String(right)));
};

describe("ctx-db whole numbers past 2^53", () => {
    beforeEach(async () => {
        harness = createSqliteExec();
        runShardMigrations(harness.sql, schema);
        writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: harness.sql });

        await writer.insert("events", { _id: "big", at: BIG, label: "big" }, { allowExplicitId: true });
        await writer.insert("events", { _id: "next", at: NEXT, label: "next" }, { allowExplicitId: true });
        await writer.insert("events", { _id: "previous", at: PREVIOUS, label: "previous" }, { allowExplicitId: true });
        await writer.insert("events", { _id: "small", at: 7, label: "small" }, { allowExplicitId: true });
    });

    afterEach(() => {
        harness.close();
    });

    it("finds the row an equality names", async () => {
        expect.assertions(2);

        await expect(ids({ where: { at: BIG } })).resolves.toStrictEqual(["big"]);
        await expect(ids({ where: { at: { eq: NEXT } } })).resolves.toStrictEqual(["next"]);
    });

    it("excludes the row under ne and NOT", async () => {
        expect.assertions(2);

        await expect(ids({ where: { at: { ne: BIG } } })).resolves.toStrictEqual(["next", "previous", "small"]);
        await expect(ids({ baseWhere: { NOT: { at: BIG } } })).resolves.toStrictEqual(["next", "previous", "small"]);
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

    it("agrees on both sides of the exact boundary", async () => {
        expect.assertions(4);

        await expect(ids({ where: { at: { gt: BIG } } })).resolves.toStrictEqual(["next"]);
        await expect(ids({ where: { at: { gte: BIG } } })).resolves.toStrictEqual(["big", "next"]);
        await expect(ids({ where: { at: { lt: BIG } } })).resolves.toStrictEqual(["previous", "small"]);
        await expect(ids({ where: { at: { lte: BIG } } })).resolves.toStrictEqual(["big", "previous", "small"]);
    });

    it("hides the row from findFirst behind a base predicate", async () => {
        expect.assertions(2);

        await expect(writer.findFirst("events", { baseWhere: { NOT: { at: BIG } }, where: { _id: "big" } })).resolves.toBeNull();
        await expect(writer.findFirst("events", { baseWhere: { at: { notIn: [BIG] } }, where: { _id: "big" } })).resolves.toBeNull();
    });

    it("pages an index over the column without repeating or dropping a row", async () => {
        expect.assertions(1);

        const seen: unknown[] = [];
        let cursor: string | null = null;

        for (let step = 0; step < 6; step += 1) {
            // eslint-disable-next-line no-await-in-loop -- each page needs the previous cursor
            const result = await writer.query("events").withIndex("by_at").paginate({ cursor, numItems: 1 });

            seen.push(...result.page.map((document_) => document_["_id"]));

            if (result.isDone) {
                break;
            }

            cursor = result.continueCursor;
        }

        expect(seen).toStrictEqual(["small", "previous", "big", "next"]);
    });

    it("leaves the SQL of every other number untouched", () => {
        expect.assertions(3);

        const compile = (where: Record<string, unknown>): string => compileWhereSql(where as never, doWhereTextStrategy, textFragments)?.text ?? "";

        expect(compile({ at: Number.MAX_SAFE_INTEGER })).not.toContain("typeof");
        expect(compile({ at: { in: [1.5, 12_345, Number.MAX_SAFE_INTEGER] } })).not.toContain("typeof");
        expect(compile({ at: BIG })).toContain("typeof");
    });
});

describe("ctx-db search filter over whole numbers past 2^53", () => {
    const searchSchema: SchemaLike = {
        tables: {
            events: {
                indexes: [],
                searchIndexes: [{ field: "label", filterFields: ["at"], name: "by_label" }],
                shape: { at: { kind: "number" }, label: { kind: "string" } },
            },
        },
    };

    it("finds the row an .eq() filter names", async () => {
        expect.assertions(1);

        const searchHarness = createSqliteExec();

        try {
            runShardMigrations(searchHarness.sql, searchSchema);

            const searchWriter = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema: searchSchema, sql: searchHarness.sql });

            await searchWriter.insert("events", { _id: "big", at: BIG, label: "shared term" }, { allowExplicitId: true });
            await searchWriter.insert("events", { _id: "next", at: NEXT, label: "shared term" }, { allowExplicitId: true });

            const found = await searchWriter
                .query("events")
                .withSearchIndex("by_label", (q) => q.search("label", "shared").eq("at", BIG))
                .collect();

            expect(found.map((document_) => document_["_id"])).toStrictEqual(["big"]);
        } finally {
            searchHarness.close();
        }
    });
});
