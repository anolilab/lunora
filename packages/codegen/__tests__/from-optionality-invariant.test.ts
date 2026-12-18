/**
 * One question, five answers that must agree: may this `v.from(...)` field be
 * omitted, and is it present on what comes back? The server's insert and input
 * types, the generated `Insert_` and api argument types, the Studio's
 * insert-optional flag, the OpenAPI/OpenRPC `required` lists, and the store's
 * default fill each answer it on their own, so each is read here from its real
 * output and checked against the same row.
 *
 * zod is not a dependency of these packages, so the defaulting schema is a
 * hand-rolled Standard Schema: absent becomes `"x"`, a string passes, anything
 * else is an issue. Its declared types say the same (`input: string |
 * undefined`, `output: string`).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { applySchemaDefaults } from "@lunora/shard-engine";
import type { Infer, InferInput, InsertShape, JsonSchema } from "@lunora/values";
import { argsToJsonSchema, toJsonSchema, v } from "@lunora/values";
import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it } from "vitest";

import discoverFunctions from "../src/discover/functions";
import resolveStandardSchemaType from "../src/discover/functions/resolve-standard-schema-type";
import discoverSchema from "../src/discover/schema";
import { buildTableColumns } from "../src/emit/shard-metadata";
import { renderArgsType, renderInsertInterface } from "../src/emit/shared";
import { buildOpenApiDocument } from "../src/openapi";
import { buildOpenRpcDocument } from "../src/openrpc";
import { setStandardTypeResolver } from "../src/parse-validator";

/** The answer every surface must give for a field: may a caller omit it, and may a reader find it absent. */
interface Row {
    readonly fill: unknown;
    readonly omittable: boolean;
    readonly presentOnRead: boolean;
}

const ROWS: Readonly<Record<string, Row>> = {
    bare: { fill: "x", omittable: true, presentOnRead: true },
    // `v.object` refuses an absent object, so the column is required and nothing fills it whole.
    nested: { fill: undefined, omittable: false, presentOnRead: true },
    // The nested field of `nested`, filled when its object is parsed.
    nestedInner: { fill: undefined, omittable: true, presentOnRead: true },
    // `v.optional` short-circuits on `undefined`, so the schema never runs and the field stays absent.
    optional: { fill: undefined, omittable: true, presentOnRead: false },
    // A union tries its members in order; the `v.from` member accepts absent and supplies the default.
    union: { fill: "x", omittable: true, presentOnRead: true },
};

const SHAPE_SOURCE = `{
    bare: v.from(defaulted),
    nested: v.object({ nestedInner: v.from(defaulted) }),
    optional: v.optional(v.from(defaulted)),
    union: v.union(v.from(defaulted), v.number()),
}`;

const STD_SOURCE = `
interface Std<I, O> {
    "~standard": { types?: { input: I; output: O }; validate: (value: unknown) => { value: O }; vendor: string; version: 1 };
}

declare const defaulted: Std<string | undefined, string>;
`;

const defaulted: {
    readonly "~standard": {
        readonly types?: { readonly input: string | undefined; readonly output: string };
        readonly validate: (value: unknown) => { issues: ReadonlyArray<{ message: string }> } | { value: string };
        readonly vendor: string;
        readonly version: 1;
    };
} = {
    "~standard": {
        validate: (value) => {
            if (value === undefined) {
                return { value: "x" };
            }

            return typeof value === "string" ? { value } : { issues: [{ message: "expected a string" }] };
        },
        vendor: "test",
        version: 1,
    },
};

const runtimeShape = {
    bare: v.from(defaulted),
    nested: v.object({ nestedInner: v.from(defaulted) }),
    optional: v.optional(v.from(defaulted)),
    union: v.union(v.from(defaulted), v.number()),
};

/** Every key the rendered TS object type declares, at any depth, mapped to whether it is `key?:`. */
const optionalKeysOf = (rendered: string): Record<string, boolean> =>
    Object.fromEntries([...rendered.matchAll(/(?:^|[{;\n]) *(\w+)(\?)?:/gu)].map((match) => [match[1], match[2] === "?"]));

/** Each property of an object schema, and of its `nested` property, mapped to whether it may be absent. */
const omittableIn = (schema: JsonSchema): Record<string, boolean> => {
    const required = (schema.required ?? []) as ReadonlyArray<string>;
    const properties = (schema.properties ?? {}) as Record<string, JsonSchema>;
    const nested = properties["nested"] ?? {};
    const nestedRequired = (nested.required ?? []) as ReadonlyArray<string>;
    const top = Object.fromEntries(Object.keys(properties).map((key) => [key, !required.includes(key)]));

    return { ...top, nestedInner: !nestedRequired.includes("nestedInner") };
};

const expected = (pick: (row: Row) => boolean): Record<string, boolean> => Object.fromEntries(Object.entries(ROWS).map(([key, row]) => [key, pick(row)]));

let workdir: string;

describe("a v.from field gets one optionality answer on every surface", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-from-invariant-"));
        setStandardTypeResolver(resolveStandardSchemaType);
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
        setStandardTypeResolver(undefined);
    });

    const discover = () => {
        mkdirSync(join(workdir, "functions"));
        writeFileSync(
            join(workdir, "schema.ts"),
            `import { defineSchema, defineTable, v } from "@lunora/server";\n${STD_SOURCE}\nexport const schema = defineSchema({ drafts: defineTable(${SHAPE_SOURCE}) });\n`,
        );
        writeFileSync(
            join(workdir, "functions", "drafts.ts"),
            `import { query, v } from "@lunora/server";\n${STD_SOURCE}\nexport const create = query.input(${SHAPE_SOURCE}).output(v.object(${SHAPE_SOURCE})).query(() => null);\n`,
        );

        // Without strict null checks `string | undefined` collapses to `string`.
        const project = new Project({ compilerOptions: { strict: true }, skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
        const schema = discoverSchema(project, join(workdir, "schema.ts"));
        const [create] = discoverFunctions(project, join(workdir, "functions"));
        const [table] = schema.tables;

        if (create === undefined || table === undefined) {
            throw new Error("the fixture procedure or table was not discovered");
        }

        return { create: { ...create, expose: { rest: true } }, schema, table };
    };

    it("server types: an insert and a caller's input may omit it, a read always has it unless optional", () => {
        expect.assertions(0);

        type OptionalKeys<T> = { [K in keyof T]-?: undefined extends T[K] ? K : never }[keyof T];
        type Args = typeof runtimeShape;
        const argsObject = v.object(runtimeShape);

        expectTypeOf<OptionalKeys<InsertShape<Args>>>().toEqualTypeOf<"bare" | "optional" | "union">();
        expectTypeOf<OptionalKeys<InferInput<typeof argsObject>>>().toEqualTypeOf<"bare" | "optional" | "union">();
        expectTypeOf<OptionalKeys<InferInput<typeof argsObject>["nested"]>>().toEqualTypeOf<"nestedInner">();
        expectTypeOf<OptionalKeys<Infer<typeof argsObject>>>().toEqualTypeOf<"optional">();
        expectTypeOf<OptionalKeys<Infer<typeof argsObject>["nested"]>>().toEqualTypeOf<never>();
    });

    it("generated types: Insert_ and the api args omit the same keys", () => {
        expect.assertions(2);

        const { create, table } = discover();
        // The system fields are always optional and not part of the fixture.
        const insertKeys = Object.fromEntries(Object.entries(optionalKeysOf(renderInsertInterface(table))).filter(([key]) => !key.startsWith("_")));

        expect(insertKeys).toStrictEqual(expected((row) => row.omittable));
        expect(optionalKeysOf(renderArgsType(create.args))).toStrictEqual(expected((row) => row.omittable));
    });

    it("the Studio's insert form flags the same columns optional", () => {
        expect.assertions(1);

        const { schema } = discover();
        const columns = buildTableColumns(schema)["drafts"] ?? [];
        const userColumns = columns.filter((column) => !column.name.startsWith("_"));

        expect(Object.fromEntries(userColumns.map((column) => [column.name, column.optional]))).toStrictEqual(
            Object.fromEntries(Object.entries(ROWS).flatMap(([key, row]) => (key === "nestedInner" ? [] : [[key, row.omittable]]))),
        );
    });

    it("the specs require what a caller must send and list what a response always carries", () => {
        expect.assertions(7);

        const { create } = discover();
        const openApi = buildOpenApiDocument({ functions: [create], httpRoutes: [] }) as {
            paths: Record<string, Record<string, Record<string, unknown>>>;
        };
        const rpcPost = openApi.paths["/_lunora/rpc#drafts:create"]?.["post"] as {
            requestBody: { content: { "application/json": { schema: { properties: { args: JsonSchema } } } } };
            responses: { "200": { content: { "application/json": { schema: JsonSchema } } } };
        };
        const restGet = Object.values(openApi.paths).find((item) => item["get"] !== undefined)?.["get"] as {
            parameters: ReadonlyArray<{ name: string; required: boolean }>;
        };
        const openRpc = buildOpenRpcDocument({ functions: [create] }) as {
            methods: ReadonlyArray<{ params: ReadonlyArray<{ schema: JsonSchema }>; result: { schema: JsonSchema } }>;
        };
        const [method] = openRpc.methods;
        const input = expected((row) => row.omittable);
        const output = expected((row) => !row.presentOnRead);

        expect(omittableIn(rpcPost.requestBody.content["application/json"].schema.properties.args)).toStrictEqual(input);
        expect(omittableIn(rpcPost.responses["200"].content["application/json"].schema)).toStrictEqual(output);
        expect(omittableIn(method?.params[0]?.schema ?? {})).toStrictEqual(input);
        expect(omittableIn(method?.result.schema ?? {})).toStrictEqual(output);
        // A REST query's args ride the query string, one parameter per top-level key.
        expect(Object.fromEntries(restGet.parameters.map((parameter) => [parameter.name, !parameter.required]))).toStrictEqual(
            Object.fromEntries(Object.entries(input).filter(([key]) => key !== "nestedInner")),
        );
        // The runtime validators publish the same lists.
        expect(omittableIn(argsToJsonSchema(runtimeShape))).toStrictEqual(input);
        expect(omittableIn(toJsonSchema(v.object(runtimeShape), "output"))).toStrictEqual(output);
    });

    it("the store fills exactly the columns it lets a caller omit, and the parser agrees", () => {
        expect.assertions(3);

        const filled = applySchemaDefaults({ indexes: [], shape: runtimeShape }, {});

        expect(filled).toStrictEqual(Object.fromEntries(Object.entries(ROWS).flatMap(([key, row]) => (row.fill === undefined ? [] : [[key, row.fill]]))));
        expect(Object.fromEntries(Object.entries(runtimeShape).map(([key, validator]) => [key, validator.safeParse(undefined).ok]))).toStrictEqual(
            Object.fromEntries(Object.entries(ROWS).flatMap(([key, row]) => (key === "nestedInner" ? [] : [[key, row.omittable]]))),
        );
        // The nested field is filled once its object is parsed.
        expect(runtimeShape.nested.parse({})).toStrictEqual({ nestedInner: "x" });
    });
});
