import { defineSchema, defineTable, v } from "@lunora/server";
import { Project } from "ts-morph";
import { describe, expect, it } from "vitest";

import discoverSchema from "../src/discover/schema";
import { schemaFromIr } from "../src/schema-from-ir";

const indexNames = (indexes: ReadonlyArray<{ name: string }>): string[] => indexes.map((index) => index.name);

describe("schemaFromIr", () => {
    it("keeps chained indexes in declaration order, as the runtime table builder does", () => {
        expect.hasAssertions();

        const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });
        const schemaPath = "/virtual/lunora/schema.ts";

        project.createSourceFile(
            schemaPath,
            `
            import { defineSchema, defineTable, v } from "@lunora/server";

            export const schema = defineSchema({
                slots: defineTable({ flag: v.boolean(), kind: v.boolean() })
                    .index("by_flag", ["flag"], { unique: true })
                    .index("by_kind", ["kind"], { unique: true }),
            });
            `,
        );

        const runtime = defineSchema({
            slots: defineTable({ flag: v.boolean(), kind: v.boolean() })
                .index("by_flag", ["flag"], { unique: true })
                .index("by_kind", ["kind"], { unique: true }),
        });
        const seeded = schemaFromIr(discoverSchema(project, schemaPath));

        expect(indexNames(seeded.tables.slots?.indexes ?? [])).toStrictEqual(["by_flag", "by_kind"]);
        expect(indexNames(seeded.tables.slots?.indexes ?? [])).toStrictEqual(indexNames(runtime.tables.slots?.indexes ?? []));
    });

    it.each([
        ["5n", 5n],
        ["-5n", -5n],
        ["1_000_000n", 1_000_000n],
        ["-9_007_199_254_740_993n", -9_007_199_254_740_993n],
        ["0xffn", 255n],
        ["-0x1_0n", -16n],
        ["1_000", 1000],
        ["-1_000.5", -1000.5],
        ["1_000e-3", 1],
        ["1_000e+3", 1_000_000],
        ["0x10", 16],
        ["-0x10", -16],
        ['"5n"', "5n"],
    ])("reads the literal %s as its runtime value", (source, expected) => {
        expect.assertions(1);

        const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });
        const schemaPath = "/virtual/lunora/schema.ts";

        project.createSourceFile(
            schemaPath,
            `
            import { defineSchema, defineTable, v } from "@lunora/server";

            export const schema = defineSchema({ plans: defineTable({ tier: v.literal(${source}) }) });
            `,
        );

        const tier = schemaFromIr(discoverSchema(project, schemaPath)).tables.plans?.shape.tier as unknown as { _meta: { value: unknown } };

        expect(tier._meta.value).toBe(expected);
    });
});
