import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import discoverMigrations from "../../src/discover/migrations";

const NON_STATIC_ID_RE = /must declare `id` as a non-empty string literal/u;
const DUPLICATE_ID_RE = /Duplicate migration id "dup"/u;

let workdir: string;

describe("discover/migrations", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-migrate-disco-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    const writeSource = (relative: string, source: string): void => {
        const full = join(workdir, relative);

        mkdirSync(full.slice(0, Math.max(0, full.lastIndexOf("/"))), { recursive: true });
        writeFileSync(full, source);
    };

    const newProject = (): Project => new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });

    describe("discoverMigrations", () => {
        it("lifts a top-level defineMigration export into MigrationIR", () => {
            expect.assertions(1);

            writeSource(
                "migrations.ts",
                `
            import { defineMigration } from "@lunora/server";
            export const backfill = defineMigration({
                id: "backfill-read-by",
                table: "messages",
                up: (document) => ({ ...document, readBy: [] }),
            });
        `,
            );

            const result = discoverMigrations(newProject(), workdir);

            expect(result).toEqual([{ exportName: "backfill", filePath: "migrations", id: "backfill-read-by", table: "messages" }]);
        });

        it("lifts a migration wrapped in satisfies/as/parens", () => {
            expect.assertions(1);

            writeSource(
                "migrations.ts",
                `
            import { defineMigration, type RegisteredMigration } from "@lunora/server";
            export const viaSatisfies = defineMigration({ id: "a", table: "t", up: (d) => ({ ...d, x: 1 }) }) satisfies RegisteredMigration;
            export const viaAs = defineMigration({ id: "b", table: "t", up: (d) => ({ ...d, x: 1 }) }) as RegisteredMigration;
            export const viaParens = (defineMigration({ id: "c", table: "t", up: (d) => ({ ...d, x: 1 }) }));
        `,
            );

            expect(discoverMigrations(newProject(), workdir).map((migration) => migration.id)).toStrictEqual(["a", "b", "c"]);
        });

        it("marks an `up` that returns its document unchanged as an identity, in each spelling", () => {
            expect.assertions(1);

            writeSource(
                "migrations.ts",
                `
            import { defineMigration } from "@lunora/server";
            export const a = defineMigration({ id: "arrow", table: "t", up: (document) => document });
            export const b = defineMigration({ id: "parenthesized", table: "t", up: async (doc) => (doc) });
            export const c = defineMigration({ id: "block", table: "t", up(doc) { return doc; } });
            export const d = defineMigration({ id: "function", table: "t", up: function (doc) { return doc; } });
            export const e = defineMigration({ id: "spread", table: "t", up: (doc) => ({ ...doc }) });
            export const f = defineMigration({ id: "two-statements", table: "t", up: (doc) => { console.log(doc); return doc; } });
            export const g = defineMigration({ id: "other-value", table: "t", up: (doc, context) => context });
            export const h = defineMigration({ id: "wrapped", table: "t", up: ((doc) => doc) });
        `,
            );

            const result = discoverMigrations(newProject(), workdir);

            expect(Object.fromEntries(result.map((migration) => [migration.id, migration.identity === true]))).toStrictEqual({
                arrow: true,
                block: true,
                function: true,
                "other-value": false,
                parenthesized: true,
                spread: false,
                "two-statements": false,
                wrapped: true,
            });
        });

        it("marks an `up` that returns nothing as an identity that skips every row, in each spelling", () => {
            expect.assertions(1);

            writeSource(
                "migrations.ts",
                `
            import { defineMigration } from "@lunora/server";
            export const a = defineMigration({ id: "arrow", table: "t", up: () => undefined });
            export const b = defineMigration({ id: "async", table: "t", up: async () => undefined });
            export const c = defineMigration({ id: "empty-block", table: "t", up: () => {} });
            export const d = defineMigration({ id: "bare-return", table: "t", up(doc) { return; } });
            export const e = defineMigration({ id: "return-undefined", table: "t", up: function () { return undefined; } });
            export const f = defineMigration({ id: "parenthesized", table: "t", up: (doc) => (undefined) });
            export const g = defineMigration({ id: "document", table: "t", up: (doc) => doc });
            export const h = defineMigration({ id: "side-effect", table: "t", up: (doc) => { console.log(doc); } });
            export const i = defineMigration({ id: "value", table: "t", up: () => null });
            export const j = defineMigration({ id: "conditional", table: "t", up: (doc) => (doc.x ? undefined : doc) });
        `,
            );

            const result = discoverMigrations(newProject(), workdir);

            expect(Object.fromEntries(result.map((migration) => [migration.id, [migration.identity === true, migration.skipsRows === true]]))).toStrictEqual({
                arrow: [true, true],
                async: [true, true],
                "bare-return": [true, true],
                conditional: [false, false],
                document: [true, false],
                "empty-block": [true, true],
                "return-undefined": [true, true],
                parenthesized: [true, true],
                "side-effect": [false, false],
                value: [false, false],
            });
        });

        it("resolves an `up` given by name: a same-file identity function is an identity, a transforming or unresolvable one is not", () => {
            expect.assertions(1);

            writeSource(
                "helpers.ts",
                `
            export const importedIdentity = (doc: unknown) => doc;
        `,
            );
            writeSource(
                "migrations.ts",
                `
            import { defineMigration } from "@lunora/server";
            import { importedIdentity } from "./helpers";
            const noop = (doc: unknown) => doc;
            function noopDeclaration(doc: unknown) { return doc; }
            const rewrite = (doc: Record<string, unknown>) => ({ ...doc, touched: true });
            export const a = defineMigration({ id: "named-const", table: "t", up: noop });
            export const b = defineMigration({ id: "named-function", table: "t", up: noopDeclaration });
            export const c = defineMigration({ id: "named-transform", table: "t", up: rewrite });
            export const d = defineMigration({ id: "imported", table: "t", up: importedIdentity });
            export const up = noop;
            export const e = defineMigration({ id: "shorthand", table: "t", up });
            export const f = defineMigration({ id: "unresolvable", table: "t", up: someGlobal });
        `,
            );

            const result = discoverMigrations(newProject(), workdir);

            expect(Object.fromEntries(result.map((migration) => [migration.id, migration.identity === true]))).toStrictEqual({
                imported: true,
                "named-const": true,
                "named-function": true,
                "named-transform": false,
                shorthand: true,
                unresolvable: false,
            });
        });

        it("reads a literal `covers` declaration, and ignores one it cannot read", () => {
            expect.assertions(1);

            writeSource(
                "migrations.ts",
                `
            import { defineMigration } from "@lunora/server";
            const MODE = "global";
            export const a = defineMigration({ id: "mode", table: "t", covers: { shardMode: "global", table: "t" }, up: (doc) => ({ ...doc }) });
            export const b = defineMigration({ id: "region", table: "t", covers: { jurisdiction: "eu" }, up: (doc) => doc });
            export const c = defineMigration({ id: "memory", table: "t", covers: { memory: true, table: "t" }, up: (doc) => ({ ...doc }) });
            export const d = defineMigration({ id: "dynamic", table: "t", covers: { shardMode: MODE, table: "t" }, up: (doc) => ({ ...doc }) });
            export const e = defineMigration({ id: "none", table: "t", up: (doc) => ({ ...doc }) });
            export const f = defineMigration({ id: "ttl", table: "t", covers: { table: "t", ttl: { after: 1000, field: "expiresAt" } }, up: (doc) => ({ ...doc }) });
            export const g = defineMigration({ id: "ttl-no-after", table: "t", covers: { table: "t", ttl: { field: "expiresAt" } }, up: (doc) => ({ ...doc }) });
            export const h = defineMigration({ id: "ttl-dynamic", table: "t", covers: { table: "t", ttl: { after: OFFSET, field: "expiresAt" } }, up: (doc) => ({ ...doc }) });
        `,
            );

            const result = discoverMigrations(newProject(), workdir);

            expect(Object.fromEntries(result.map((migration) => [migration.id, migration.covers]))).toStrictEqual({
                dynamic: { table: "t" },
                memory: { memory: true, table: "t" },
                mode: { shardMode: "global", table: "t" },
                none: undefined,
                region: { jurisdiction: "eu" },
                ttl: { table: "t", ttl: { after: 1000, field: "expiresAt" } },
                "ttl-dynamic": { table: "t" },
                "ttl-no-after": { table: "t", ttl: { field: "expiresAt" } },
            });
        });

        it("detects an aliased import — `import { defineMigration as dm }`", () => {
            expect.assertions(2);

            writeSource(
                "migrations.ts",
                `
            import { defineMigration as dm } from "@lunora/server";
            export const m = dm({ id: "aliased", table: "users", up: (d) => d });
        `,
            );

            const result = discoverMigrations(newProject(), workdir);

            expect(result).toHaveLength(1);
            expect(result[0]?.id).toBe("aliased");
        });

        it("ignores a local `defineMigration` not imported from @lunora/server", () => {
            expect.assertions(1);

            writeSource(
                "migrations.ts",
                `
            const defineMigration = (definition: { id: string; table: string; up: (d: unknown) => unknown }) => definition;
            export const m = defineMigration({ id: "local", table: "t", up: (d) => d });
        `,
            );

            const result = discoverMigrations(newProject(), workdir);

            expect(result).toHaveLength(0);
        });

        it("leaves table empty when it is not a static string literal", () => {
            expect.assertions(1);

            writeSource(
                "migrations.ts",
                `
            import { defineMigration } from "@lunora/server";
            const TABLE = "messages";
            export const m = defineMigration({ id: "dyn-table", table: TABLE, up: (d) => d });
        `,
            );

            const result = discoverMigrations(newProject(), workdir);

            expect(result[0]).toMatchObject({ id: "dyn-table", table: "" });
        });

        it("sorts discovered migrations by id", () => {
            expect.hasAssertions();

            writeSource(
                "a.ts",
                `
            import { defineMigration } from "@lunora/server";
            export const second = defineMigration({ id: "b-second", table: "t", up: (d) => d });
        `,
            );
            writeSource(
                "z.ts",
                `
            import { defineMigration } from "@lunora/server";
            export const first = defineMigration({ id: "a-first", table: "t", up: (d) => d });
        `,
            );

            const result = discoverMigrations(newProject(), workdir);

            expect(result.map((migration) => migration.id)).toEqual(["a-first", "b-second"]);
        });

        it("throws MIGRATION_ID_NOT_STATIC when id is not a string literal", () => {
            expect.assertions(2);

            writeSource(
                "migrations.ts",
                `
            import { defineMigration } from "@lunora/server";
            const dynamicId = "nope";
            export const m = defineMigration({ id: dynamicId, table: "t", up: (d) => d });
        `,
            );

            const project = newProject();

            expect(() => discoverMigrations(project, workdir)).toThrow(NON_STATIC_ID_RE);

            let caught: unknown;

            try {
                discoverMigrations(project, workdir);
            } catch (error: unknown) {
                caught = error;
            }

            expect(caught).toMatchObject({ code: "MIGRATION_ID_NOT_STATIC", name: "LunoraError", status: 500 });
        });

        it("throws DUPLICATE_MIGRATION_ID when two declarations share an id", () => {
            expect.assertions(3);

            writeSource(
                "one.ts",
                `
            import { defineMigration } from "@lunora/server";
            export const a = defineMigration({ id: "dup", table: "t", up: (d) => d });
        `,
            );
            writeSource(
                "two.ts",
                `
            import { defineMigration } from "@lunora/server";
            export const b = defineMigration({ id: "dup", table: "t", up: (d) => d });
        `,
            );

            const project = newProject();

            expect(() => discoverMigrations(project, workdir)).toThrow(DUPLICATE_ID_RE);

            let caught: unknown;

            try {
                discoverMigrations(project, workdir);
            } catch (error: unknown) {
                caught = error;
            }

            expect(caught).toMatchObject({ code: "DUPLICATE_MIGRATION_ID", id: "dup", name: "LunoraError", status: 500 });
            expect((caught as { paths: string[] }).paths).toEqual(expect.arrayContaining(["one", "two"]));
        });
    });
});
