/**
 * `isNull` takes a boolean. A truthy non-boolean used to mean `IS NULL` in the SQL compiler and
 * `IS NOT NULL` in the in-memory matcher, so the two readers kept opposite rows; both now refuse it.
 */
import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import { matchesWhere } from "../src/rls/where-match";
import { defineSchema, defineTable } from "../src/schema";

const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

const schema = defineSchema({ t: defineTable({ lockedAt: v.optional(v.number()) }) });

const insertRows = async (): Promise<any> => {
    const sql = nodeSqlExec();

    runShardMigrations(sql, schema as never);

    const writer: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: schema as never, sql });

    await writer.insert("t", { _id: "open" }, { allowExplicitId: true });
    await writer.insert("t", { _id: "locked", lockedAt: 5 }, { allowExplicitId: true });

    return writer;
};

describe("isNull operand", () => {
    it.each([
        [true, ["open"]],
        [false, ["locked"]],
    ])("control: isNull: %j keeps the same rows in SQL and in the matcher", async (operand, expected) => {
        expect.assertions(2);

        const writer = await insertRows();
        const where = { lockedAt: { isNull: operand } };
        const all = await writer.findMany("t", {});
        const filtered = await writer.findMany("t", { where });
        const rows = all.page as Record<string, unknown>[];
        const sqlIds = (filtered.page as { _id: string }[]).map((row) => row._id);
        const jsIds = rows.filter((row) => matchesWhere(row, where as never)).map((row) => String(row["_id"]));

        expect(sqlIds).toStrictEqual(expected);
        expect(jsIds).toStrictEqual(expected);
    });

    it.each([1, 0, "true", "false", null, {}])("refuses isNull: %j with BAD_REQUEST in SQL and in the matcher", async (operand) => {
        expect.assertions(2);

        const writer = await insertRows();
        const where = { lockedAt: { isNull: operand } };

        await expect(writer.findMany("t", { where })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(() => matchesWhere({ _id: "open" }, where as never)).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
    });
});

describe("an undefined AND/OR/NOT in the matcher", () => {
    it.each([{ AND: undefined }, { OR: undefined }, { NOT: undefined }])("reads %j like {}", (where) => {
        expect.assertions(2);
        expect(matchesWhere({ _id: "x" }, where as never)).toBe(matchesWhere({ _id: "x" }, {}));
        expect(matchesWhere({ _id: "x" }, where as never)).toBe(true);
    });

    it.each([{ AND: null }, { OR: null }, { NOT: null }])("refuses %j", (where) => {
        expect.assertions(1);
        expect(() => matchesWhere({ _id: "x" }, where as never)).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
    });
});
