import { defineSchema, defineTable } from "@lunora/server";
import type { Validator, ValidatorKind } from "@lunora/values";
import { v } from "@lunora/values";
import { decodeWire, encodeWire, stableWireKey } from "@lunora/wire";
import { describe, expect, it } from "vitest";

import { seedPlan } from "../src/plan";

const NOW = 1_785_000_000_000;

type Shape = Record<string, Validator>;

/** One column per kind; `Record` makes a kind added to `@lunora/values` a type error here. `v.from()` is the one kind the seeder refuses. */
const everyKind: Record<Exclude<ValidatorKind, "from">, Validator> = {
    any: v.any(),
    array: v.array(v.string()),
    bigint: v.bigint(),
    boolean: v.boolean(),
    bytes: v.bytes(),
    date: v.date(),
    geoPoint: v.geoPoint(),
    id: v.id("parents"),
    literal: v.literal(5n),
    null: v.null(),
    number: v.number(),
    object: v.object({ label: v.string() }),
    optional: v.optional(v.optional(v.geoPoint())),
    record: v.record(v.string(), v.string()),
    storage: v.storage(),
    string: v.string(),
    timestamp: v.timestamp(),
    union: v.union(v.boolean(), v.string()),
};

const natives = { amount: v.bigint(), blob: v.bytes(), place: v.geoPoint() };

/** The kinds JSON cannot carry, in every position a value can sit in. */
const nested: Shape = {
    inArray: v.array(v.bigint()),
    inArrayOfObjects: v.array(v.object(natives)),
    inNullable: v.bytes().nullable(),
    inObject: v.object(natives),
    inOptional: v.optional(v.bigint()),
    inRecord: v.record(v.string(), v.bytes()),
    inTwiceOptional: v.array(v.optional(v.optional(v.geoPoint()))),
    inUnion: v.union(v.bigint(), v.bytes(), v.geoPoint()),
};

const unique: Shape = {
    uniqueBigint: v.bigint().unique(),
    uniqueBoundedBigint: v
        .bigint()
        .check((value) => value > 0n && value < 100n, { schema: { exclusiveMinimum: 0, maximum: 99.5 } })
        .unique(),
    uniqueBytes: v.bytes().unique(),
    uniqueEnumBigint: v
        .bigint()
        .check((value) => value < 50n, { schema: { enum: Array.from({ length: 50 }, (_, index) => index) } })
        .unique(),
    uniqueGeoPoint: v.geoPoint().unique(),
};

const rowsOf = (shape: Shape, count: number): ReadonlyArray<Record<string, unknown>> =>
    seedPlan(defineSchema({ parents: defineTable({ name: v.string() }), t: defineTable(shape) }), { counts: { t: count }, now: NOW, seed: 7 }).find(
        (entry) => entry.table === "t",
    )!.rows;

/** Every cell its own column validator rejects, as `column: message`. */
const rejections = (shape: Shape, rows: ReadonlyArray<Record<string, unknown>>): string[] =>
    rows.flatMap((row) =>
        Object.entries(shape).flatMap(([column, validator]) => {
            const result = validator.safeParse(row[column]);

            return result.ok ? [] : [`${column}: ${result.error.message}`];
        }),
    );

describe("seeded rows against the schema's own validators", () => {
    it.each([
        ["every validator kind", everyKind],
        ["native values in nested positions", nested],
        ["unique native columns", unique],
    ])("accepts %s, before and after the wire", (_label, shape: Shape) => {
        expect.assertions(3);

        const rows = rowsOf(shape, 40);
        const wire = JSON.stringify(encodeWire(rows));
        const received = decodeWire(JSON.parse(wire)) as ReadonlyArray<Record<string, unknown>>;

        expect(rows).toHaveLength(40);
        expect(rejections(shape, rows)).toStrictEqual([]);
        expect(rejections(shape, received)).toStrictEqual([]);
    });

    it.each(Object.keys(unique))("deals %s without a repeat", (column) => {
        expect.assertions(1);

        const rows = rowsOf({ [column]: unique[column]! }, 50);

        expect(new Set(rows.map((row) => stableWireKey(row[column]))).size).toBe(50);
    });

    it("keeps a composite unique index over a bigint and a geo point distinct", () => {
        expect.assertions(1);

        const schema = defineSchema({
            t: defineTable({ level: v.bigint().check(() => true, { schema: { maximum: 2, minimum: 1 } }), place: v.geoPoint() }).index(
                "by_both",
                ["level", "place"],
                {
                    unique: true,
                },
            ),
        });
        const { rows } = seedPlan(schema, { counts: { t: 60 }, now: NOW })[0]!;

        expect(new Set(rows.map((row) => stableWireKey([row.level, row.place]))).size).toBe(60);
    });

    it("spreads unique geo points over the globe", () => {
        expect.assertions(2);

        const longitudes = rowsOf({ place: v.geoPoint().unique() }, 40).map((row) => (row.place as { lng: number }).lng);

        expect(Math.min(...longitudes)).toBeLessThan(-90);
        expect(Math.max(...longitudes)).toBeGreaterThan(90);
    });

    it("refuses a kind it has no generator for while planning, naming the column", () => {
        expect.assertions(1);

        const area = { ...v.string(), kind: "polygon" } as unknown as Validator;

        expect(() => rowsOf({ area }, 1)).toThrow(/column "area" is a v\.polygon\(\) column/u);
    });
});
