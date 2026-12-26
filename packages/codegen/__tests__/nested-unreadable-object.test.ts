/**
 * A `v.object(...)` whose field map is built at runtime (`v.object(partial(fields))`) is an object with unknown keys. Nested
 * inside `.input()` or a column it used to come out as `{}`, which accepts anything while looking like a real shape, and the
 * OpenAPI document described it as an object with no properties. It is `unknown` in the generated type and an open object
 * in the schema, whereas an object written literally empty keeps its empty shape.
 */
import { Project } from "ts-morph";
import { describe, expect, it } from "vitest";

import { renderArgsType, validatorToType } from "../src/emit/shared";
import type { SchemaIR, ValidatorIR } from "../src/ir";
import { parseValidator } from "../src/parse-validator";
import { buildSchemaSnapshot } from "../src/schema-drift";
import { objectSchema, validatorIrToJsonSchema } from "../src/schema-ir";

/** Parse `expression` the way codegen reads a validator, with `partial` and `fields` in scope as things it cannot read. */
const parse = (expression: string): ValidatorIR => {
    const file = new Project({ useInMemoryFileSystem: true }).createSourceFile(
        "snippet.ts",
        `declare const partial: (fields: unknown) => Record<string, unknown>;\nconst fields = { id: v.string() };\nconst target = ${expression};`,
        { overwrite: true },
    );

    return parseValidator(file.getVariableDeclarationOrThrow("target").getInitializerOrThrow());
};

describe("a v.object whose field map cannot be read", () => {
    it.each([
        ["bare", "v.object(partial(fields))", "unknown"],
        ["as an array element", "v.array(v.object(partial(fields)))", "Array<unknown>"],
        ["as a record value", "v.record(v.string(), v.object(partial(fields)))", "Record<string, unknown>"],
        ["inside another object", "v.object({ patch: v.object(partial(fields)) })", "{ patch: unknown }"],
        ["optional", "v.optional(v.object(partial(fields)))", "unknown | undefined"],
        ["in a union", "v.union(v.string(), v.object(partial(fields)))", "string | unknown"],
        ["with no argument at all", "v.object()", "unknown"],
    ])("is typed unknown %s", (_name, expression, expected) => {
        expect.assertions(1);

        expect(validatorToType(parse(expression), "input")).toBe(expected);
    });

    it("types the same in a column, so a `Doc_*` row does not claim a shape", () => {
        expect.assertions(1);

        expect(validatorToType(parse("v.object(partial(fields))"), "output")).toBe("unknown");
    });

    it("types an argument record that holds one as a required `unknown` key", () => {
        expect.assertions(1);

        expect(renderArgsType({ patch: parse("v.object(partial(fields))") })).toBe("{ patch: unknown }");
    });

    it.each([
        ["an object written literally empty", "v.object({})", "{  }"],
        ["a field map held in a const", "v.object(fields)", "{ id: string }"],
        ["an object that spreads a const", "v.object({ ...fields, n: v.number() })", "{ id: string; n: number }"],
        ["an object with an inline field", "v.object({ a: v.string() })", "{ a: string }"],
    ])("keeps the shape of %s", (_name, expression, expected) => {
        expect.assertions(1);

        expect(validatorToType(parse(expression), "input")).toBe(expected);
    });

    it("is an open object in the JSON schema, not one with no properties", () => {
        expect.assertions(2);

        expect(validatorIrToJsonSchema(parse("v.object(partial(fields))"), "input")).toStrictEqual({ additionalProperties: {}, type: "object" });
        expect(validatorIrToJsonSchema(parse("v.array(v.object(partial(fields)))"), "input")).toMatchObject({
            items: { additionalProperties: {}, type: "object" },
        });
    });

    it("stays a required property of the object around it, as it is at runtime", () => {
        expect.assertions(1);

        expect(objectSchema({ patch: parse("v.object(partial(fields))") }, "input")).toStrictEqual({
            properties: { patch: { additionalProperties: {}, type: "object" } },
            required: ["patch"],
            type: "object",
        });
    });

    it("keeps an object written literally empty as one with no properties", () => {
        expect.assertions(1);

        expect(validatorIrToJsonSchema(parse("v.object({})"), "input")).toStrictEqual({ properties: {}, required: [], type: "object" });
    });

    it("leaves the schema snapshot bytes as they were, so no deployed baseline reads as drifted", () => {
        expect.assertions(2);

        const snapshotOf = (validator: ValidatorIR) => {
            const schema: SchemaIR = {
                tables: [
                    {
                        indexes: [],
                        name: "items",
                        rankIndexes: [],
                        relations: [],
                        searchIndexes: [],
                        shape: { d: validator },
                        shardMode: "root",
                        vectorIndexes: [],
                    },
                ],
                vectorIndexes: [],
            };

            return JSON.stringify(buildSchemaSnapshot(schema, []));
        };
        const unreadable = parse("v.object(partial(fields))");

        expect(unreadable.unresolvedShape).toBe(true);
        expect(snapshotOf(unreadable)).toBe(snapshotOf({ kind: "object", shape: {} }));
    });
});
