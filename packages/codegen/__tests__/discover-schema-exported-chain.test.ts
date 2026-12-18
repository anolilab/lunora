import { Project } from "ts-morph";
import { describe, expect, it } from "vitest";

import discoverSchema from "../src/discover/schema";

const discover = (body: string): ReturnType<typeof discoverSchema> => {
    const project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true });
    const schemaPath = "/virtual/lunora/schema.ts";

    project.createSourceFile(schemaPath, `import { defineSchema, defineTable, v } from "@lunora/server";\n${body}\n`);

    return discoverSchema(project, schemaPath);
};

const TABLES = "{ docs: defineTable({ body: v.string() }) }";

/** Each builder call returns a new schema, so only the calls that produce the default export count. */
describe("discoverSchema — the exported schema's chain", () => {
    it("ignores builder calls whose result the export never uses", () => {
        expect.assertions(2);

        const discarded = discover(`const schema = defineSchema(${TABLES});\nschema.rls("required");\nschema.jurisdiction("eu");\nexport default schema;`);
        const unused = discover(`const schema = defineSchema(${TABLES});\nconst eu = schema.jurisdiction("eu").rls("required");\nexport default schema;`);

        expect([discarded.rlsMode, discarded.jurisdiction]).toStrictEqual([undefined, undefined]);
        expect([unused.rlsMode, unused.jurisdiction]).toStrictEqual([undefined, undefined]);
    });

    it("reads the calls on both sides of a local binding", () => {
        expect.assertions(1);

        const schema = discover(`const schema = defineSchema(${TABLES}).jurisdiction("eu");\nexport default schema.rls("required");`);

        expect([schema.rlsMode, schema.jurisdiction]).toStrictEqual(["required", "eu"]);
    });

    it("reads pinAuth off the exported jurisdiction call through a local binding", () => {
        expect.assertions(2);

        const pinned = discover(`const schema = defineSchema(${TABLES});\nexport default schema.jurisdiction("eu", { pinAuth: true });`);
        const unpinned = discover(`const schema = defineSchema(${TABLES});\nexport default schema.jurisdiction("eu");`);

        expect(pinned.jurisdictionPinsAuth).toBe(true);
        expect(unpinned.jurisdictionPinsAuth).toBeUndefined();
    });

    it("refuses a default export it would trace through a let, whose initializer a later assignment can replace", () => {
        expect.assertions(1);

        expect(() =>
            discover(`const base = defineSchema(${TABLES});\nlet schema = base.jurisdiction("eu", { pinAuth: true });\nschema = base;\nexport default schema;`),
        ).toThrow(/"schema" is not a const/u);
    });

    it("reads through a let that nothing reassigns, and refuses one a destructuring reassigns", () => {
        expect.assertions(2);

        const schema = discover(`let schema = defineSchema(${TABLES}).jurisdiction("eu");\nexport default schema;`);

        expect(schema.jurisdiction).toBe("eu");
        expect(() =>
            discover(`const base = defineSchema(${TABLES});\nlet schema = base.jurisdiction("eu");\n[schema] = [base];\nexport default schema;`),
        ).toThrow(/"schema" is not a const/u);
    });

    it("refuses a let that a shorthand destructuring or a second var initializer replaces", () => {
        expect.assertions(2);

        expect(() =>
            discover(`const base = defineSchema(${TABLES});\nlet schema = base.jurisdiction("eu");\n({ schema } = { schema: base });\nexport default schema;`),
        ).toThrow(/"schema" is not a const/u);
        expect(() =>
            discover(`const base = defineSchema(${TABLES});\nvar schema = base.jurisdiction("eu");\nvar schema = base;\nexport default schema;`),
        ).toThrow(/"schema" is not a const/u);
    });

    it("reads through a non-null assertion on the default export", () => {
        expect.assertions(1);

        expect(discover(`const schema = defineSchema(${TABLES}).rls("required");\nexport default schema!;`).rlsMode).toBe("required");
    });

    it("reads a var through its initialized declaration when a bare one comes first", () => {
        expect.assertions(1);

        expect(discover(`var schema: any;\nvar schema: any = defineSchema(${TABLES}).jurisdiction("eu");\nexport default schema;`).jurisdiction).toBe("eu");
    });

    it("reads through a let that a destructuring default only reads", () => {
        expect.assertions(1);

        const schema = discover(`let schema = defineSchema(${TABLES}).jurisdiction("eu");\nlet other;\n({ other = schema } = {});\nexport default schema;`);

        expect(schema.jurisdiction).toBe("eu");
    });

    it("reads a builder call written with a string-literal bracket, and refuses a computed one", () => {
        expect.assertions(3);

        expect(discover(`const schema = defineSchema(${TABLES});\nexport default schema["rls"]("required");`).rlsMode).toBe("required");
        expect(discover(`export const schema = defineSchema(${TABLES})["rls"]("required");`).rlsMode).toBe("required");
        expect(() => discover(`const key = "rls";\nconst schema = defineSchema(${TABLES});\nexport default schema[key]("required");`)).toThrow(
            /computed name/u,
        );
    });

    it("reads the defineSchema() call the default export is built on, and refuses when it is built on none", () => {
        expect.assertions(3);

        const second = discover(
            `const draft = defineSchema({ drafts: defineTable({ body: v.string() }) });\nconst live = defineSchema(${TABLES}).rls("required");\nexport default live;`,
        );

        expect(second.tables.map((table) => table.name)).toStrictEqual(["docs"]);
        expect(second.rlsMode).toBe("required");
        expect(() => discover(`const a = defineSchema(${TABLES});\nconst b = defineSchema(${TABLES});\nexport default [a, b][1];`)).toThrow(
            /calls defineSchema\(\) more than once/u,
        );
    });

    it("follows a default export named by an export specifier", () => {
        expect.assertions(2);

        const secured = discover(
            `const base = defineSchema(${TABLES});\nconst eu = base.jurisdiction("eu");\nconst secured = base.rls("required");\nexport { secured as default };`,
        );

        expect(secured.rlsMode).toBe("required");
        expect(secured.jurisdiction).toBeUndefined();
    });

    it("refuses a default export it cannot trace to defineSchema(), rather than read the chain around the call", () => {
        expect.assertions(2);

        expect(() => discover(`const base = defineSchema(${TABLES});\nexport default Object.freeze(base.rls("required"));`)).toThrow(
            /cannot trace the default export back to defineSchema\(\)/u,
        );
        expect(() => discover(`const identity = (value) => value;\nexport default identity(defineSchema(${TABLES}).rls("required"));`)).toThrow(
            /cannot trace the default export/u,
        );
    });

    it("reads a let through an export default that a later top-level assignment cannot change", () => {
        expect.assertions(3);

        const snapshot = discover(`let schema = defineSchema(${TABLES}).rls("required");\nexport default schema;\nschema = schema.jurisdiction("eu");`);

        expect([snapshot.rlsMode, snapshot.jurisdiction]).toStrictEqual(["required", undefined]);
        expect(() =>
            discover(`let schema = defineSchema(${TABLES});\nexport default schema;\nfunction later() {\n    schema = schema.rls("required");\n}\nlater();`),
        ).toThrow(/"schema" is not a const/u);
        expect(() => discover(`let schema = defineSchema(${TABLES});\nexport { schema as default };\nschema = schema.rls("required");`)).toThrow(
            /"schema" is not a const/u,
        );
    });

    it("falls back to the chain around defineSchema(...) when nothing is default-exported", () => {
        expect.assertions(1);

        expect(discover(`export const schema = defineSchema(${TABLES}).rls("required");`).rlsMode).toBe("required");
    });
});
