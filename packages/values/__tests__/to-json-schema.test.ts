import { describe, expect, it } from "vitest";

import type { JsonSchema, SchemaNodeReader } from "../src/json-schema-core";
import { jsonSchemaFromNode, objectSchemaFromNodes } from "../src/json-schema-core";
import { argsToJsonSchema, toJsonSchema } from "../src/to-json-schema";
import type { Validator, ValidatorKind } from "../src/v";
import { v } from "../src/v";

describe("toJsonSchema", () => {
    describe("scalars", () => {
        it("maps the primitive kinds", () => {
            expect.assertions(4);

            expect(toJsonSchema(v.string(), "output")).toStrictEqual({ type: "string" });
            expect(toJsonSchema(v.number(), "output")).toStrictEqual({ type: "number" });
            expect(toJsonSchema(v.boolean(), "output")).toStrictEqual({ type: "boolean" });
            expect(toJsonSchema(v.null(), "output")).toStrictEqual({ type: "null" });
        });

        it("carries bigint as an int64 decimal string", () => {
            expect.assertions(1);

            expect(toJsonSchema(v.bigint(), "output")).toStrictEqual({ format: "int64", type: "string" });
        });

        it("schemas date and timestamp as epoch-millisecond integers", () => {
            expect.assertions(2);

            expect(toJsonSchema(v.date(), "output")).toStrictEqual({ description: "epoch milliseconds (date)", type: "integer" });
            expect(toJsonSchema(v.timestamp(), "output")).toStrictEqual({ description: "epoch milliseconds (timestamp)", type: "integer" });
        });

        it("schemas bytes as base64-encoded string", () => {
            expect.assertions(1);

            expect(toJsonSchema(v.bytes(), "output")).toStrictEqual({ contentEncoding: "base64", description: "binary (ArrayBuffer)", type: "string" });
        });

        it("represents any as the empty (anything) schema", () => {
            expect.assertions(1);

            expect(toJsonSchema(v.any(), "output")).toStrictEqual({});
        });
    });

    describe("id and literal", () => {
        it("annotates an id with its target table", () => {
            expect.assertions(1);

            expect(toJsonSchema(v.id("users"), "output")).toStrictEqual({ description: 'Id<"users">', type: "string", "x-lunora-table": "users" });
        });

        it("emits a const for a literal", () => {
            expect.assertions(2);

            expect(toJsonSchema(v.literal("admin"), "output")).toStrictEqual({ const: "admin" });
            expect(toJsonSchema(v.literal(42), "output")).toStrictEqual({ const: 42 });
        });

        it("marks a storage key as a string with the lunora-storage extension", () => {
            expect.assertions(1);

            expect(toJsonSchema(v.storage(), "output")).toStrictEqual({ description: "storage object key", type: "string", "x-lunora-storage": true });
        });
    });

    describe("composites", () => {
        it("maps an array to items", () => {
            expect.assertions(1);

            expect(toJsonSchema(v.array(v.string()), "output")).toStrictEqual({ items: { type: "string" }, type: "array" });
        });

        it("maps a record to additionalProperties", () => {
            expect.assertions(1);

            expect(toJsonSchema(v.record(v.string(), v.number()), "output")).toStrictEqual({
                additionalProperties: { type: "number" },
                propertyNames: { type: "string" },
                type: "object",
            });
        });

        it("maps a union to anyOf", () => {
            expect.assertions(1);

            expect(toJsonSchema(v.union(v.string(), v.number()), "output")).toStrictEqual({ anyOf: [{ type: "string" }, { type: "number" }] });
        });

        it("expands a nested object, listing only non-optional keys as required", () => {
            expect.assertions(1);

            const schema = toJsonSchema(
                v.object({
                    age: v.optional(v.number()),
                    name: v.string(),
                    tags: v.array(v.string()),
                }),
                "output",
            );

            expect(schema).toStrictEqual({
                properties: {
                    age: { type: "number" },
                    name: { type: "string" },
                    tags: { items: { type: "string" }, type: "array" },
                },
                required: ["name", "tags"],
                type: "object",
            });
        });

        it("recurses through deeply nested shapes", () => {
            expect.assertions(1);

            const schema = toJsonSchema(v.object({ author: v.object({ id: v.id("users") }) }), "output");

            expect(schema).toStrictEqual({
                properties: {
                    author: {
                        properties: { id: { description: 'Id<"users">', type: "string", "x-lunora-table": "users" } },
                        required: ["id"],
                        type: "object",
                    },
                },
                required: ["author"],
                type: "object",
            });
        });
    });

    describe("nullable", () => {
        it("widens a nullable validator to also accept null", () => {
            expect.assertions(1);

            expect(toJsonSchema(v.string().nullable(), "output")).toStrictEqual({ anyOf: [{ type: "string" }, { type: "null" }] });
        });
    });

    describe("constraint-carrying .check()/.meta()", () => {
        it("merges a .check() schema fragment onto the node", () => {
            expect.assertions(1);

            const schema = toJsonSchema(
                v.string().check((s) => s.length > 0, { message: "non-empty", schema: { minLength: 1 } }),
                "output",
            );

            expect(schema).toStrictEqual({ minLength: 1, type: "string" });
        });

        it("ignores a predicate-only .check() (stays opaque)", () => {
            expect.assertions(1);

            expect(
                toJsonSchema(
                    v.string().check((s) => s.length > 0, "non-empty"),
                    "output",
                ),
            ).toStrictEqual({ type: "string" });
        });

        it("composes multiple .check() fragments, later keys winning on conflict", () => {
            expect.assertions(1);

            const schema = toJsonSchema(
                v
                    .number()
                    .check((n) => n >= 0, { schema: { minimum: 0 } })
                    .check((n) => n <= 100, { schema: { maximum: 100, minimum: 1 } }),
                "output",
            );

            expect(schema).toStrictEqual({ maximum: 100, minimum: 1, type: "number" });
        });

        it("reflects .meta() description and schema", () => {
            expect.assertions(1);

            const schema = toJsonSchema(v.string().meta({ description: "a slug", schema: { pattern: "^[a-z]+$" } }), "output");

            expect(schema).toStrictEqual({ description: "a slug", pattern: "^[a-z]+$", type: "string" });
        });

        it("rides inside the non-null branch when combined with .nullable()", () => {
            expect.assertions(1);

            const schema = toJsonSchema(
                v
                    .string()
                    .check((s) => s.length > 0, { schema: { minLength: 1 } })
                    .nullable(),
                "output",
            );

            expect(schema).toStrictEqual({ anyOf: [{ minLength: 1, type: "string" }, { type: "null" }] });
        });
    });
});

describe("argsToJsonSchema", () => {
    it("treats non-optional args as required and optional ones as not", () => {
        expect.assertions(1);

        const schema = argsToJsonSchema({
            cursor: v.optional(v.string()),
            limit: v.number(),
            room: v.id("rooms"),
        });

        expect(schema).toStrictEqual({
            properties: {
                cursor: { type: "string" },
                limit: { type: "number" },
                room: { description: 'Id<"rooms">', type: "string", "x-lunora-table": "rooms" },
            },
            required: ["limit", "room"],
            type: "object",
        });
    });

    it("yields an empty object schema for a no-arg function", () => {
        expect.assertions(1);

        expect(argsToJsonSchema({})).toStrictEqual({ properties: {}, required: [], type: "object" });
    });
});

describe("literal const carrier", () => {
    it("carries a bigint literal as its decimal string with type string", () => {
        expect.assertions(1);

        // The `typeof value === "bigint"` branch of validatorReader.literalSchema —
        // JSON Schema `const` must be JSON-serializable, so a bigint is stringified.
        expect(toJsonSchema(v.literal(9_007_199_254_740_993n), "output")).toStrictEqual({ const: "9007199254740993", format: "int64", type: "string" });
    });
});

describe("metaOf fallback", () => {
    it("treats a validator with no _meta bag as an empty (anything) schema", () => {
        expect.assertions(1);

        // The `introspect(validator)._meta ?? {}` fallback: a hand-rolled
        // validator-shaped node carrying only a `kind` and no `_meta`.
        const metaless = { kind: "any" } as unknown as Validator;

        expect(toJsonSchema(metaless, "output")).toStrictEqual({});
    });
});

describe("jsonSchemaFromNode over an IR-style reader", () => {
    // A minimal reader that mimics the codegen IR side: composite children may be
    // absent (`inner`/`valueChild` return undefined), exercising the branches the
    // runtime validatorReader (which always populates _meta) can never reach.
    const makeReader = (): SchemaNodeReader<{ kind: ValidatorKind }> => {
        return {
            constraints: () => undefined,
            fromAcceptsAbsent: (_node, side) => side === "input",
            inner: () => undefined,
            isNullable: () => false,
            sensitive: () => false,
            keyChild: () => undefined,
            kind: (node) => node.kind,
            literalSchema: () => {
                return { const: undefined };
            },
            members: () => [],
            shape: () => {
                return {};
            },
            tableName: () => undefined,
            valueChild: () => undefined,
        };
    };

    it("maps an array node with an absent inner child to an empty-items schema", () => {
        expect.assertions(1);

        const node: { kind: ValidatorKind } = { kind: "array" };

        expect(jsonSchemaFromNode(node, makeReader(), "output")).toStrictEqual({ items: {}, type: "array" });
    });

    it("maps an optional node with an absent inner child to an empty schema", () => {
        expect.assertions(1);

        const node: { kind: ValidatorKind } = { kind: "optional" };

        expect(jsonSchemaFromNode(node, makeReader(), "output")).toStrictEqual({});
    });

    it("maps a record node with an absent value child to open additionalProperties", () => {
        expect.assertions(1);

        const node: { kind: ValidatorKind } = { kind: "record" };

        expect(jsonSchemaFromNode(node, makeReader(), "output")).toStrictEqual({ additionalProperties: {}, type: "object" });
    });

    it("falls back to the empty schema for an unknown kind (default case)", () => {
        expect.assertions(1);

        // An out-of-band kind exercises the switch `default:` guard.
        const reader = makeReader();
        const node: { kind: ValidatorKind } = { kind: "totally-unknown" as ValidatorKind };

        expect(jsonSchemaFromNode<{ kind: ValidatorKind }>(node, reader, "output")).toStrictEqual({});
    });

    it("asks the reader whether a from node may be absent, per side", () => {
        expect.assertions(2);

        const shape: Record<string, { kind: ValidatorKind }> = { filled: { kind: "from" } };

        expect(objectSchemaFromNodes(shape, makeReader(), "input")).toStrictEqual({ properties: { filled: {} }, required: [], type: "object" });
        expect(objectSchemaFromNodes(shape, makeReader(), "output")).toStrictEqual({ properties: { filled: {} }, required: ["filled"], type: "object" });
    });

    it("objectSchemaFromNodes lists every non-optional key as required", () => {
        expect.assertions(1);

        const reader: SchemaNodeReader<{ kind: ValidatorKind }> = makeReader();
        const shape: Record<string, { kind: ValidatorKind }> = { flag: { kind: "boolean" }, maybe: { kind: "optional" } };
        const schema: JsonSchema = objectSchemaFromNodes(shape, reader, "output");

        expect(schema).toStrictEqual({
            properties: { flag: { type: "boolean" }, maybe: {} },
            required: ["flag"],
            type: "object",
        });
    });
});

// Every case here pairs the emitted schema with the RUNTIME verdict on the same
// value. The emitter shipped four claims the parser contradicted, and each only
// shows up when the two are asserted side by side: a client generated from the
// spec refused bodies the server accepts, and could not express what the server
// requires.
describe("schema agrees with the runtime parser", () => {
    it("does not close an object the parser leaves open", () => {
        expect.assertions(2);

        // `v.object` STRIPS an undeclared key by default (`.output()`'s
        // rejectUnknownKeys mode is the only thing that refuses one), so
        // `additionalProperties: false` had a generated client rejecting a body
        // the server accepts.
        const validator = v.object({ a: v.string() });

        expect(validator.safeParse({ a: "x", b: 1 }).ok).toBe(true);
        expect(toJsonSchema(validator, "output")).toStrictEqual({
            properties: { a: { type: "string" } },
            required: ["a"],
            type: "object",
        });
    });

    it("omits from `required` every field the parser accepts as absent", () => {
        expect.assertions(4);

        // `v.any()` accepts `undefined`, and a union with an optional member
        // does too — neither has `kind === "optional"`, which was the whole test
        // for requiredness.
        expect(v.object({ a: v.any() }).safeParse({}).ok).toBe(true);
        expect(argsToJsonSchema({ a: v.any() }).required).toStrictEqual([]);
        expect(v.object({ a: v.union(v.string(), v.optional(v.number())) }).safeParse({}).ok).toBe(true);
        expect(argsToJsonSchema({ a: v.union(v.string(), v.optional(v.number())) }).required).toStrictEqual([]);
    });

    it("describes bigint with one lossless carrier, scalar and literal alike", () => {
        expect.assertions(3);

        // `type: "integer"` advertised the one JSON form the parser refuses (a
        // number), and lost precision past 2^53 besides. A bigint rides as its
        // decimal string everywhere else in the system — the wire codec's tagged
        // payload, and `v.literal(5n)`'s own `const` — so the schema says string
        // too, exactly as `bytes` already says base64 string for an ArrayBuffer.
        expect(v.bigint().safeParse(5).ok).toBe(false);
        expect(toJsonSchema(v.bigint(), "output")).toStrictEqual({ format: "int64", type: "string" });
        expect(toJsonSchema(v.literal(5n), "output")).toStrictEqual({ const: "5", format: "int64", type: "string" });
    });

    it("reflects a record's key constraint the parser enforces", () => {
        expect.assertions(2);

        // The key validator was read for nothing: the parser rejects a
        // non-matching key, but the schema said any key would do.
        const validator = v.record(v.string().pattern(/^k_/u), v.number());

        expect(validator.safeParse({ nope: 1 }).ok).toBe(false);
        expect(toJsonSchema(validator, "output")).toStrictEqual({
            additionalProperties: { type: "number" },
            propertyNames: { pattern: "^k_", type: "string" },
            type: "object",
        });
    });
});

describe("a v.from field's optionality", () => {
    /** Fills an absent value with `"x"`; refuses anything but a string otherwise. */
    const standard = (fillsAbsent: boolean) => {
        return {
            "~standard": {
                validate: (value: unknown) => {
                    if (value === undefined && fillsAbsent) {
                        return { value: "x" };
                    }

                    return typeof value === "string" ? { value } : { issues: [{ message: "expected a string" }] };
                },
                vendor: "test",
                version: 1 as const,
            },
        };
    };

    it("lets a caller omit a defaulting schema but always hands it back", () => {
        expect.assertions(2);

        const shape = { filled: v.from(standard(true)), strict: v.from(standard(false)) };

        expect(argsToJsonSchema(shape).required).toStrictEqual(["strict"]);
        expect(toJsonSchema(v.object(shape), "output").required).toStrictEqual(["filled", "strict"]);
    });
});
