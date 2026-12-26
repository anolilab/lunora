/**
 * The advisory that replaced an abort.
 *
 * Codegen resolves an `.input(sharedArgs)` and a `{ ...sharedArgs }` to the
 * `const` literal behind them; a record ASSEMBLED at runtime has nothing to
 * read. Throwing on that took down two shipped paths (`lunora introspect`
 * generates `.input(<table>List.args)`, and `defineSchema({ ...authTables(o) })`
 * is the documented auth wiring), so the gap is reported instead — and the
 * report has to be precise, because a warning nobody can act on is noise.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverUnreadableArguments from "../../src/discover/unreadable-arguments";
import type { SchemaIR, ValidatorIR } from "../../src/ir";

// Self-contained, like `procedure-middleware.test.ts`: the classifier keys on
// the `__lunoraProcedure` brand, so the builder has to carry it here rather than
// come from an unresolvable `./_generated/server`.
const PREAMBLE = `
    declare const v: { number: () => unknown; string: () => unknown };

    interface QueryBuilder<Args> {
        readonly __lunoraProcedure: "query";
        input: <A>(args: A) => QueryBuilder<A>;
        query: <R>(handler: (options: { args: Args }) => R) => { kind: "query" };
    }

    declare const c: {
        query: QueryBuilder<Record<never, never>> & (<R>(config: { args?: Record<string, unknown>; handler: () => R }) => { kind: "query" });
    };
`;

let workdir: string;
let project: Project;

const findingsFor = (source: string): ReturnType<typeof discoverUnreadableArguments> => {
    const filePath = join(workdir, "lunora", "probe.ts");

    writeFileSync(filePath, `${PREAMBLE}${source}`, "utf8");
    // The pass deliberately reads only files discovery already loaded, so the
    // harness has to load this one — `runCodegen` gets that from
    // `discoverFunctions`. Without it every assertion here passes vacuously.
    project.addSourceFileAtPath(filePath);

    return discoverUnreadableArguments(project, join(workdir, "lunora"));
};

describe("discoverUnreadableArguments", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-unreadable-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("reports a chained `.input()` whose record cannot be read", () => {
        expect.assertions(2);

        const findings = findingsFor(`
    const buildArgs = () => ({ id: v.string() });

    export const list = c.query.input(buildArgs()).query(async () => []);
`);

        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({ level: "WARN", metadata: { exportName: "list" }, name: "procedure_arguments_unreadable" });
    });

    it("reports a bare-factory `args:` that cannot be read", () => {
        expect.assertions(1);

        // The bare factory is an IMPORTED identifier — `resolveCalleeKind` keys
        // on the import coming from a Lunora surface module.
        const findings = findingsFor(`
    import { query } from "@lunora/server";

    const buildArgs = () => ({ id: 1 });

    export const list = query({ args: buildArgs(), handler: async () => [] });
`);

        expect(findings.map((finding) => finding.metadata?.["exportName"])).toStrictEqual(["list"]);
    });

    it("stays quiet when the record resolves", () => {
        expect.assertions(1);

        const findings = findingsFor(`
    const sharedArgs = { id: v.string() };

    export const list = c.query.input({ ...sharedArgs, page: v.number() }).query(async () => []);
    export const get = c.query.input(sharedArgs).query(async () => []);
`);

        expect(findings).toStrictEqual([]);
    });

    it.each([
        ["an argument", "{ patch: v.object(partial(itemFields)) }"],
        ["an array element", "{ rows: v.array(v.object(partial(itemFields))) }"],
        ["an optional argument", "{ patch: v.optional(v.object(partial(itemFields))) }"],
        ["a union member", "{ patch: v.union(v.string(), v.object(partial(itemFields))) }"],
        ["a record value", "{ patch: v.record(v.string(), v.object(partial(itemFields))) }"],
        ["a nested object", "{ outer: v.object({ inner: v.object(partial(itemFields)) }) }"],
        ["a spread record that holds one", "{ ...sharedArgs }"],
        ["an object that spreads a call next to readable fields", "{ patch: v.object({ id: v.string(), ...partial(itemFields) }) }"],
    ])("reports a `v.object(call())` as %s", (_name, args) => {
        expect.assertions(2);

        const findings = findingsFor(`
    declare const partial: (fields: unknown) => Record<string, unknown>;
    declare const itemFields: Record<string, unknown>;
    const sharedArgs = { patch: v.object(partial(itemFields)) };

    export const update = c.query.input(${args}).query(async () => []);
`);

        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({ level: "WARN", metadata: { exportName: "update" }, name: "procedure_arguments_unreadable" });
    });

    it.each([
        ["an empty object written literally", "{ patch: v.object({}) }"],
        ["a const field map", "{ patch: v.object(itemFields) }"],
        ["an inline field map", "{ patch: v.object({ id: v.string() }) }"],
        ["a field map that spreads a const", "{ patch: v.object({ ...itemFields, extra: v.number() }) }"],
        ["an array of readable objects", "{ rows: v.array(v.object(itemFields)) }"],
    ])("stays quiet for %s", (_name, args) => {
        expect.assertions(1);

        expect(
            findingsFor(`
    const itemFields = { id: v.string() };

    export const update = c.query.input(${args}).query(async () => []);
`),
        ).toStrictEqual([]);
    });

    describe("a schema column", () => {
        const unreadable: ValidatorIR = { kind: "object", shape: {}, unresolvedShape: true };
        const schemaOf = (shape: Record<string, ValidatorIR>): SchemaIR => {
            return {
                tables: [{ indexes: [], name: "items", rankIndexes: [], relations: [], searchIndexes: [], shape, shardMode: "root", vectorIndexes: [] }],
                vectorIndexes: [],
            };
        };
        const run = (shape: Record<string, ValidatorIR>) => discoverUnreadableArguments(project, join(workdir, "lunora"), schemaOf(shape));

        it.each([
            ["a column", { d: unreadable }],
            ["an optional column", { d: { inner: unreadable, kind: "optional" } }],
            ["an array column", { d: { inner: unreadable, kind: "array" } }],
            ["an object column that holds one", { d: { kind: "object", shape: { inner: unreadable } } }],
        ] as [string, Record<string, ValidatorIR>][])("reports %s with an object whose fields could not be read, naming table and column", (_name, shape) => {
            expect.assertions(2);

            const findings = run({ title: { kind: "string" }, ...shape });

            expect(findings).toHaveLength(1);
            expect(findings[0]).toMatchObject({
                detail: expect.stringContaining("items.d"),
                level: "WARN",
                metadata: { column: "d", table: "items" },
                name: "procedure_arguments_unreadable",
            });
        });

        it("stays quiet for an object written literally empty, a readable one, and a table with no such column", () => {
            expect.assertions(1);

            expect(run({ a: { kind: "object", shape: {} }, b: { kind: "object", shape: { x: { kind: "string" } } }, c: { kind: "string" } })).toStrictEqual([]);
        });

        it("is not asked for when codegen has no schema to read", () => {
            expect.assertions(1);

            expect(discoverUnreadableArguments(project, join(workdir, "lunora"))).toStrictEqual([]);
        });
    });

    it("stays quiet for a procedure that declares no arguments at all", () => {
        expect.assertions(1);

        expect(findingsFor(`export const list = c.query.query(async () => []);`)).toStrictEqual([]);
    });

    it("does not report a factory call whose whole options object is a variable", () => {
        expect.assertions(1);

        // `args` is optional in this form, so an unreadable options object does
        // not tell us a record was declared — reporting one would be a guess.
        // The shared tri-state still calls it opaque, which is what the security
        // lints need; this advisory is the narrower question.
        const findings = findingsFor(`
    declare const config: never;

    export const list = c.query(config);
`);

        expect(findings).toStrictEqual([]);
    });
});
