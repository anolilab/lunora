import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverRlsMetadata from "../../src/discover/rls-procedures/metadata";

// A self-contained branded builder + RLS DSL. Discovery resolves the
// `__lunoraProcedure` brand off the receiver's *type*, so the builder is
// declared inline (the isolated test project has no workspace module
// resolution). `.use` returns the same builder so the `.use(rls(...)).query(...)`
// chain type-checks and the chain walk finds the `rls(...)` call.
// eslint-disable-next-line no-secrets/no-secrets -- the high-entropy match is a TypeScript type name inside this test source fixture, not a credential
const PREAMBLE = `
    interface Policy { table: string; on: string; when: (context: unknown) => unknown }
    interface Role { name: string; description?: string; permissions?: unknown[] }
    declare const rls: (policies: Policy[], options?: { roles?: Role[] }) => (options: { ctx: unknown }) => unknown;
    declare const defineRole: (name: string, options?: { description?: string; permissions?: unknown[] }) => Role;
    declare const definePermission: (name: string, options?: { description?: string }) => { name: string };
    declare const query: <R>(config: { args: Record<string, unknown>; handler: (ctx: unknown) => R }) => { kind: "query" };

    interface QueryBuilder<Args> {
        readonly __lunoraProcedure: "query";
        use: <C>(middleware: (options: { ctx: unknown }) => C) => QueryBuilder<Args>;
        query: <R>(handler: (options: { args: Args; ctx: unknown }) => R) => { kind: "query" };
    }

    interface MutationBuilder<Args> {
        readonly __lunoraProcedure: "mutation";
        use: <C>(middleware: (options: { ctx: unknown }) => C) => MutationBuilder<Args>;
        mutation: <R>(handler: (options: { args: Args; ctx: unknown }) => R) => { kind: "mutation" };
    }

    declare const c: {
        mutation: MutationBuilder<Record<never, never>>;
        query: QueryBuilder<Record<never, never>>;
    };
`;

// A builder-form query guarded by `.use(rls([...], { roles: [...] }))` with the
// policies + roles spelled out as inline array literals so the static extractor
// can read `table`/`on` and the role names/permissions.
const DOCUMENTS = `${PREAMBLE}
    export const list = c.query
        .use(
            rls(
                [
                    { table: "documents", on: "read", when: ({ auth }) => ({ ownerId: auth.userId }) },
                    { table: "documents", on: "update", when: () => true },
                ],
                {
                    roles: [
                        defineRole("admin", { description: "Full access", permissions: ["documents:delete", definePermission("documents:write")] }),
                        defineRole("viewer"),
                    ],
                },
            ),
        )
        .query(() => null);

    // A bare-factory procedure — no builder chain, so it contributes nothing.
    export const peek = query({ args: {}, handler: () => null });
`;

// A second file re-registering the "admin" role plus a fresh one, to prove
// roles dedupe by name across files (first declaration wins).
const POSTS = `${PREAMBLE}
    export const moderate = c.mutation
        .use(
            rls([{ table: "posts", on: "delete", when: () => true }], {
                roles: [defineRole("admin"), defineRole("editor", { permissions: ["posts:write"] })],
            }),
        )
        .mutation(() => null);
`;

// Policies declared through `definePolicies` / `definePolicy`: one list held in a
// `const` and handed to `rls` by name, and one policy held in a `const` and
// listed inline.
const DEFINED = `${PREAMBLE}
    const policies = definePolicies([
        definePolicy({ on: "read", table: "notes", when: () => true }),
        definePolicy({ on: "insert", table: "posts", when: () => true }),
    ]);
    const r = rls(policies);
    export const q = c.query.use(r).query(async () => []);

    const one = definePolicy({ on: "read", table: "notes", when: () => true });
    export const single = c.query.use(rls(definePolicies([one]))).query(async () => []);

    const list = [definePolicy({ on: "update", table: "posts", when: () => true })];
    export const listed = c.query.use(rls(definePolicies(list))).query(async () => []);

    export const guarded = c.query
        .use(rls(definePolicies([definePolicy({ on: "read", table: "notes", when: () => true }), forbid({ on: "read", table: "secrets", when: () => true })])))
        .query(async () => []);

    export const literal = c.query
        .use(rls([{ effect: "forbid", on: "read", table: "secrets", when: () => true }, { effect: "allow", on: "read", table: "notes", when: () => true }]))
        .query(async () => []);

    const effect = "forbid" as const;
    const refusal = "forbid";
    declare const pickEffect: () => "allow" | "forbid";
    export const indirect = c.query
        .use(
            rls([
                { effect, on: "read", table: "shorthand", when: () => true },
                { effect: refusal, on: "read", table: "named", when: () => true },
                { effect: \`forbid\`, on: "read", table: "templated", when: () => true },
                { effect: pickEffect(), on: "read", table: "unknown", when: () => true },
            ]),
        )
        .query(async () => []);

    export const quoted = c.query
        .use(rls([{ "effect": "forbid", on: "read", table: "quotedSecrets", when: () => true }]))
        .query(async () => []);
`;

let workdir: string;
let project: Project;

describe("discoverRlsMetadata", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-rls-meta-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "lunora", "documents.ts"), DOCUMENTS, "utf8");
        writeFileSync(join(workdir, "lunora", "posts.ts"), POSTS, "utf8");
        writeFileSync(join(workdir, "lunora", "defined.ts"), DEFINED, "utf8");
        project = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("reads policies declared through definePolicies and definePolicy", () => {
        expect.assertions(3);

        const { policies } = discoverRlsMetadata(project, join(workdir, "lunora"));

        // The list held in a `const` and handed to `rls` by name.
        expect(policies).toContainEqual({ file: "defined", on: "read", procedure: "q", table: "notes" });
        expect(policies).toContainEqual({ file: "defined", on: "insert", procedure: "q", table: "posts" });
        // A single policy held in a `const` and listed inline.
        expect(policies).toContainEqual({ file: "defined", on: "read", procedure: "single", table: "notes" });
    });

    it("reads a `const` list handed to definePolicies by name", () => {
        expect.assertions(1);

        const { policies } = discoverRlsMetadata(project, join(workdir, "lunora"));

        expect(policies).toContainEqual({ file: "defined", on: "update", procedure: "listed", table: "posts" });
    });

    it("extracts each policy's table + operation and the declaring procedure", () => {
        expect.assertions(3);

        const { policies } = discoverRlsMetadata(project, join(workdir, "lunora"));

        expect(policies).toContainEqual({ file: "documents", on: "read", procedure: "list", table: "documents" });
        expect(policies).toContainEqual({ file: "documents", on: "update", procedure: "list", table: "documents" });
        expect(policies).toContainEqual({ file: "posts", on: "delete", procedure: "moderate", table: "posts" });
    });

    it("reads a forbid(...) policy and marks it as one, apart from the grants", () => {
        expect.assertions(2);

        const { policies } = discoverRlsMetadata(project, join(workdir, "lunora"));

        expect(policies).toContainEqual({ effect: "forbid", file: "defined", on: "read", procedure: "guarded", table: "secrets" });
        expect(policies).toContainEqual({ file: "defined", on: "read", procedure: "guarded", table: "notes" });
    });

    it('marks an object literal that declares effect: "forbid" as a forbid, and leaves any other literal a grant', () => {
        expect.assertions(2);

        const { policies } = discoverRlsMetadata(project, join(workdir, "lunora"));

        expect(policies).toContainEqual({ effect: "forbid", file: "defined", on: "read", procedure: "literal", table: "secrets" });
        expect(policies).toContainEqual({ file: "defined", on: "read", procedure: "literal", table: "notes" });
    });

    it("reads the effect of a policy literal whose `effect` key is quoted", () => {
        expect.assertions(1);

        const { policies } = discoverRlsMetadata(project, join(workdir, "lunora"));

        expect(policies).toContainEqual({ effect: "forbid", file: "defined", on: "read", procedure: "quoted", table: "quotedSecrets" });
    });

    it("reads an effect held in a const, shorthand or template literal, and skips one it cannot read", () => {
        expect.assertions(4);

        const { policies } = discoverRlsMetadata(project, join(workdir, "lunora"));

        expect(policies).toContainEqual({ effect: "forbid", file: "defined", on: "read", procedure: "indirect", table: "shorthand" });
        expect(policies).toContainEqual({ effect: "forbid", file: "defined", on: "read", procedure: "indirect", table: "named" });
        expect(policies).toContainEqual({ effect: "forbid", file: "defined", on: "read", procedure: "indirect", table: "templated" });
        expect(policies.some((policy) => policy.table === "unknown")).toBe(false);
    });

    it("captures role names, descriptions, and permission names, deduping by name", () => {
        expect.assertions(3);

        const { roles } = discoverRlsMetadata(project, join(workdir, "lunora"));

        // The "admin" role appears once (the richer first declaration wins the dedupe).
        expect(roles.filter((role) => role.name === "admin")).toHaveLength(1);
        expect(roles).toContainEqual({ description: "Full access", name: "admin", permissions: ["documents:delete", "documents:write"] });
        expect(roles).toContainEqual({ name: "viewer", permissions: [] });
    });

    it("ignores bare-factory procedures and non-rls chains", () => {
        expect.assertions(1);

        const { policies } = discoverRlsMetadata(project, join(workdir, "lunora"));

        // `peek` has no builder chain, so it can declare no policy.
        expect(policies.some((policy) => policy.procedure === "peek")).toBe(false);
    });
});
