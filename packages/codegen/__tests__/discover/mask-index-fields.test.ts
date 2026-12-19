import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverMaskIndexFields from "../../src/discover/mask-procedures/index-fields";

// A self-contained branded builder, as in mask-procedures.test.ts: discovery
// resolves the `__lunoraProcedure` brand off the receiver's type.
const PREAMBLE = `
    type MaskPolicies = Record<string, Record<string, "hash" | "redact">>;
    declare const mask: (policies: MaskPolicies, options?: Record<string, unknown>) => (options: { ctx: unknown }) => unknown;
    declare const indexFieldsFromSchema: (schema: unknown) => Record<string, unknown>;
    declare const schema: unknown;
    declare const shared: Record<string, unknown>;
    declare const fields: Record<string, unknown>;

    interface QueryBuilder {
        readonly __lunoraProcedure: "query";
        use: <C>(middleware: (options: { ctx: unknown }) => C) => QueryBuilder;
        query: <R>(handler: () => R) => { kind: "query" };
    }

    declare const c: { query: QueryBuilder };
`;

const SOURCE = `${PREAMBLE}
    export const noOptions = c.query.use(mask({ users: { ssn: "redact" } })).query(() => null);

    export const noKey = c.query.use(mask({ users: { ssn: "redact" } }, { roles: [] })).query(() => null);

    export const fromSchema = c.query
        .use(mask({ users: { ssn: "redact" }, orders: { note: "hash" } }, { indexFields: indexFieldsFromSchema(schema) }))
        .query(() => null);

    export const literal = c.query
        .use(mask({ users: { ssn: "redact" } }, { indexFields: { users: { index: { by_dept: ["dept"] }, rank: { by_ssn_rank: ["ssn"] } } } }))
        .query(() => null);

    export const viaVariable = c.query.use(mask({ users: { ssn: "redact" } }, { indexFields: fields })).query(() => null);

    export const variableAndSpread = c.query.use(mask({ users: { ssn: "redact" } }, { indexFields: fields, ...shared })).query(() => null);

    export const spreadOptions = c.query.use(mask({ users: { ssn: "redact" } }, { ...shared })).query(() => null);

    export const spreadInsideMap = c.query
        .use(mask({ users: { ssn: "redact" } }, { indexFields: { users: { index: { ...shared } } } }))
        .query(() => null);

    export const computedName = c.query
        .use(mask({ users: { ssn: "redact" } }, { indexFields: { users: { index: { [shared.name as string]: ["dept"] } } } }))
        .query(() => null);

    export const computedTable = c.query
        .use(mask({ users: { ssn: "redact" } }, { indexFields: { [shared.table as string]: { index: { by_dept: ["dept"] } } } }))
        .query(() => null);

    export const computedKey = c.query.use(mask({ users: { ssn: "redact" } }, { ["indexFields"]: indexFieldsFromSchema(schema) })).query(() => null);

    export const quotedKey = c.query.use(mask({ users: { ssn: "redact" } }, { "indexFields": indexFieldsFromSchema(schema) })).query(() => null);

    export const emptyEntry = c.query.use(mask({ users: {} })).query(() => null);

    export const emptyBesideMasked = c.query.use(mask({ users: { ssn: "redact" }, orders: {} })).query(() => null);

    export const computedPolicyKey = c.query.use(mask({ [shared.table as string]: { ssn: "redact" }, users: { ssn: "redact" } })).query(() => null);

    export const hoistedPolicy = c.query.use(mask(shared as MaskPolicies)).query(() => null);

    export const unmasked = c.query.query(() => null);
`;

let workdir: string;
let rows: ReturnType<typeof discoverMaskIndexFields>;

const rowFor = (exportName: string) => rows.find((row) => row.exportName === exportName);

describe("discoverMaskIndexFields", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-mask-index-fields-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "lunora", "users.ts"), SOURCE, "utf8");
        rows = discoverMaskIndexFields(new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false }), join(workdir, "lunora"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("records one row per mask() call and none for an unmasked procedure", () => {
        expect.assertions(2);

        expect(rows).toHaveLength(16);
        expect(rowFor("unmasked")).toBeUndefined();
    });

    it("reads the masked tables and the call's file and line", () => {
        expect.assertions(2);

        expect(rowFor("fromSchema")).toMatchObject({ exportName: "fromSchema", file: "users", tables: ["users", "orders"] });
        // The `.use(mask(...))` line, one below `export const fromSchema`, not the declaration line.
        expect(rowFor("fromSchema")?.line).toBe(SOURCE.split("\n").findIndex((line) => line.includes('mask({ users: { ssn: "redact" }, orders')) + 1);
    });

    it("classifies a missing options argument and an options literal without the key as absent", () => {
        expect.assertions(2);

        expect(rowFor("noOptions")).toMatchObject({ declared: [], source: "absent" });
        expect(rowFor("noKey")).toMatchObject({ declared: [], source: "absent" });
    });

    it("classifies indexFieldsFromSchema(...) as schema", () => {
        expect.assertions(1);

        expect(rowFor("fromSchema")?.source).toBe("schema");
    });

    it("reads a hand-written map into (table, kind, name) triples", () => {
        expect.assertions(2);

        expect(rowFor("literal")?.source).toBe("literal");
        expect(rowFor("literal")?.declared).toStrictEqual([
            { kind: "index", name: "by_dept", table: "users" },
            { kind: "rank", name: "by_ssn_rank", table: "users" },
        ]);
    });

    it("stays unknown for a variable, a spread, or a map with a spread inside, never absent", () => {
        expect.assertions(4);

        expect(rowFor("viaVariable")?.source).toBe("unknown");
        expect(rowFor("variableAndSpread")?.source).toBe("unknown");
        expect(rowFor("spreadOptions")?.source).toBe("unknown");
        expect(rowFor("spreadInsideMap")?.source).toBe("unknown");
    });

    it("stays unknown for a computed key at any level of the map, and finds a quoted indexFields key", () => {
        expect.assertions(4);

        expect(rowFor("computedName")?.source).toBe("unknown");
        expect(rowFor("computedTable")?.source).toBe("unknown");
        expect(rowFor("computedKey")?.source).toBe("unknown");
        expect(rowFor("quotedKey")?.source).toBe("schema");
    });

    it("leaves out a policy entry that masks no column, which the runtime guard exempts", () => {
        expect.assertions(2);

        expect(rowFor("emptyEntry")?.tables).toStrictEqual([]);
        expect(rowFor("emptyBesideMasked")?.tables).toStrictEqual(["users"]);
    });

    it("does not take a computed policy key for a table name", () => {
        expect.assertions(1);

        expect(rowFor("computedPolicyKey")?.tables).toStrictEqual(["users"]);
    });

    it("records no tables for a policy that is not an object literal", () => {
        expect.assertions(1);

        expect(rowFor("hoistedPolicy")?.tables).toStrictEqual([]);
    });
});
