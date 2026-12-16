import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverRlsProcedures from "../../src/discover/rls-procedures";

// The same self-contained branded builder the rls-metadata fixtures use: discovery
// resolves the `__lunoraProcedure` brand off the receiver's type, so the builder is
// declared inline.

const PREAMBLE = `
    interface Policy { table: string; on: string; when: (context: unknown) => unknown }
    declare const rls: (policies: unknown) => (options: { ctx: unknown }) => unknown;
    declare const definePolicy: (options: Policy) => Policy;
    declare const definePolicies: (policies: Policy[]) => Policy[];
    declare const loadPolicies: () => Policy[];

    interface QueryBuilder<Args> {
        readonly __lunoraProcedure: "query";
        use: <C>(middleware: (options: { ctx: unknown }) => C) => QueryBuilder<Args>;
        query: <R>(handler: (options: { args: Args; ctx: unknown }) => R) => { kind: "query" };
    }

    declare const c: {
        query: QueryBuilder<Record<never, never>>;
    };
`;

// A `definePolicies` list held in a `const` and handed to `rls` by name, then a
// call-produced policy list that cannot be enumerated statically.
const POLICIES = `${PREAMBLE}
    const policies = definePolicies([
        definePolicy({ on: "read", table: "notes", when: () => true }),
        definePolicy({ on: "insert", table: "posts", when: () => true }),
    ]);
    const r = rls(policies);
    export const aliased = c.query.use(r).query(async () => []);

    export const loaded = c.query.use(rls(loadPolicies())).query(async () => []);
`;

// A builder another module assembles, rls() behind a wrapper (the shape an app's shared
// `authMutation` takes), then procedures on it and on the bare builder reaching tables through the
// generated per-table facade.
const BUILDERS = `${PREAMBLE}
    const policies = definePolicies([definePolicy({ on: "read", table: "notes", when: () => true })]);
    const rowLevelSecurity = () => rls(policies);
    export const authQuery = c.query.use(rowLevelSecurity());
`;

const APP = `${PREAMBLE}
    import { authQuery } from "./builders";
    import * as builders from "./builders";
    export const viaImportedBuilder = authQuery.query(async ({ ctx }: { ctx: any }) => ctx.db.notes.findMany());
    export const viaNamespaceBuilder = builders.authQuery.query(async ({ ctx }: { ctx: any }) => ctx.db.notes.findMany());
    export const viaFacade = c.query.query(async ({ ctx }: { ctx: any }) => {
        await ctx.db.posts.insert({ title: "t" });

        return ctx.db.notes.findMany();
    });
    export const viaAnalytics = c.query.query(async ({ ctx }: { ctx: any }) => {
        await ctx.db.count("tallies");
        await ctx.db.aggregate("sums", {});
        await ctx.db.groups.groupBy({});
        await ctx.db.ranks.rank("byScore", {});

        return ctx.db.rankPage("pages", "byScore");
    });
    export const viaOtherEntryPoints = c.query.query(async ({ ctx }: { ctx: any }) => {
        await ctx.db.flags.exists();
        await ctx.db.findUnique("uniques", {});
        await ctx.db.rankBefore("befores", "byScore", {});
        await ctx.db.carts.upsert({ target: "sku" });
        await ctx.db.upsertMany("lines", { target: "sku" });
        await ctx.db.trash.hardDelete("id");
        await ctx.db.restore("archive", "id");
        await ctx.db.deleteWhere("stale", {});
        await ctx.db.patchWhere("drafts", {});
        await ctx.db.deleteAll("logs");

        return ctx.db.insertManyUnsafe("imports", []);
    });
`;

let workdir: string;
let project: Project;

describe("discoverRlsProcedures", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-rls-procedures-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "lunora", "policies.ts"), POLICIES, "utf8");
        writeFileSync(join(workdir, "lunora", "builders.ts"), BUILDERS, "utf8");
        writeFileSync(join(workdir, "lunora", "app.ts"), APP, "utf8");
        project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("reads the tables of policies declared through definePolicies behind a const", () => {
        expect.assertions(2);

        const procedure = discoverRlsProcedures(project, join(workdir, "lunora")).find((candidate) => candidate.exportName === "aliased");

        expect(procedure?.rlsTables).toStrictEqual(["notes", "posts"]);
        expect(procedure?.usesRls).toBe(true);
    });

    it("reads the tables a procedure reaches through the per-table facade", () => {
        expect.assertions(3);

        const procedure = discoverRlsProcedures(project, join(workdir, "lunora")).find((candidate) => candidate.exportName === "viaFacade");

        expect(procedure?.tablesRead).toStrictEqual(["notes"]);
        expect(procedure?.tablesWritten).toStrictEqual(["posts"]);
        expect(procedure?.rlsUnresolved).toBeUndefined();
    });

    it("reads the tables a procedure only counts, aggregates, groups or ranks, directly and through the facade", () => {
        expect.assertions(1);

        const procedure = discoverRlsProcedures(project, join(workdir, "lunora")).find((candidate) => candidate.exportName === "viaAnalytics");

        expect(procedure?.tablesRead).toStrictEqual(["tallies", "sums", "groups", "ranks", "pages"]);
    });

    it("records the remaining read and write entry points, an upsert as both", () => {
        expect.assertions(2);

        const procedure = discoverRlsProcedures(project, join(workdir, "lunora")).find((candidate) => candidate.exportName === "viaOtherEntryPoints");

        expect(procedure?.tablesRead).toStrictEqual(["flags", "uniques", "befores", "carts", "lines"]);
        expect(procedure?.tablesWritten).toStrictEqual(["carts", "lines", "trash", "archive", "stale", "drafts", "logs", "imports"]);
    });

    it("marks a chain that starts at a builder imported from another module as unresolved, not unguarded", () => {
        expect.assertions(2);

        const procedure = discoverRlsProcedures(project, join(workdir, "lunora")).find((candidate) => candidate.exportName === "viaImportedBuilder");

        expect(procedure?.usesRls).toBe(false);
        expect(procedure?.rlsUnresolved).toBe(true);
    });

    it("marks a chain that starts at a builder reached through a namespace import as unresolved", () => {
        expect.assertions(3);

        const procedure = discoverRlsProcedures(project, join(workdir, "lunora")).find((candidate) => candidate.exportName === "viaNamespaceBuilder");

        expect(procedure?.tablesRead).toStrictEqual(["notes"]);
        expect(procedure?.usesRls).toBe(false);
        expect(procedure?.rlsUnresolved).toBe(true);
    });

    it("keeps usesRls but reports no tables when the policies cannot be enumerated", () => {
        expect.assertions(2);

        const procedure = discoverRlsProcedures(project, join(workdir, "lunora")).find((candidate) => candidate.exportName === "loaded");

        expect(procedure?.rlsTables).toStrictEqual([]);
        expect(procedure?.usesRls).toBe(true);
    });
});
