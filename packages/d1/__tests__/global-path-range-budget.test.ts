import type { SchemaLike } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { v } from "../../values/src/v";
import { createD1CtxDb as createD1ContextDatabase } from "../src/d1-ctx-db";
import { createD1Exec } from "./_helpers/node-sqlite-d1";

/**
 * D1 binds at most 100 parameters per statement, and on a `.global()` table each comparison over a dotted path binds
 * the path again, in its read and in its type test. The `in` list budget has to count every one of them, or a `where`
 * with a few multi-operator path ranges and a list that just fits overruns the cap.
 */
const PATHS = 9;
const D1_BOUND_PARAMS = 100;

const schema = {
    tables: {
        rows: {
            indexes: [],
            shape: Object.fromEntries(Array.from({ length: PATHS }, (_unused, index) => [`o${String(index)}`, v.optional(v.object({ x: v.number() }))])),
            shardMode: { kind: "global" },
        },
    },
} as unknown as SchemaLike;

describe("global path range parameter budget", () => {
    it("keeps a list beside multi-operator path ranges within the bound-parameter cap", async () => {
        expect.assertions(2);

        const harness = createD1Exec();
        const bound: number[] = [];
        const writer = createD1ContextDatabase({
            clock: () => 1,
            exec: {
                ...harness.exec,
                all: (query, parameters) => {
                    bound.push(parameters?.length ?? 0);

                    return harness.exec.all(query, parameters);
                },
            },
            schema,
        });

        await writer.insert(
            "rows",
            { _id: "id0", ...Object.fromEntries(Array.from({ length: PATHS }, (_unused, index) => [`o${String(index)}`, { x: 3 }])) },
            { allowExplicitId: true },
        );

        const where: Record<string, unknown> = { _id: { in: Array.from({ length: 50 }, (_unused, index) => `id${String(index)}`) } };

        for (let index = 0; index < PATHS; index += 1) {
            where[`o${String(index)}.x`] = { gte: 1, lte: 5 };
        }

        bound.length = 0;

        const { page } = await writer.findMany("rows", { where });

        expect(page.map((row) => row["_id"])).toStrictEqual(["id0"]);
        expect(Math.max(...bound)).toBeLessThanOrEqual(D1_BOUND_PARAMS);
    });
});
