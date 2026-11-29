import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

import type { Project } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createCodegenProject, refreshCodegenProject, runCodegen } from "../src/index";

const PACKAGES = resolve(import.meta.dirname, "../..");

let workdir: string;

const schemaWith = (tables: string): string => `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
${tables}
});
`;

const PANELS_TABLE = `    panels: defineTable({
        title: v.string(),
    }),`;

const NOTES_TABLE = `    notes: defineTable({
        body: v.string(),
        pinned: v.boolean(),
    }),`;

const PANELS = `import { mutation, query, v } from "./_generated/server";

export const list = query({
    args: {},
    handler: async (ctx) => ctx.db.query("panels").collect(),
});

export const create = mutation({
    args: { title: v.string() },
    handler: async (ctx, args) => ctx.db.insert("panels", args),
});
`;

const NOTES = `import { query } from "./_generated/server";

export const list = query({
    args: {},
    handler: async (ctx) => ctx.db.query("notes").collect(),
});
`;

const lunoraPath = (...segments: string[]): string => join(workdir, "lunora", ...segments);

const generatedDirectory = (): string => lunoraPath("_generated");

const run = (project?: Project): ReturnType<typeof runCodegen> => runCodegen({ lint: false, project, projectRoot: workdir, wranglerQueueProducers: [] });

/** Every file under `_generated/`, by path relative to it. */
const snapshotGenerated = (): Record<string, string> =>
    Object.fromEntries(
        readdirSync(generatedDirectory(), { encoding: "utf8", recursive: true })
            .filter((name) => statSync(join(generatedDirectory(), name)).isFile())
            .toSorted((left, right) => left.localeCompare(right))
            .map((name) => [relative(generatedDirectory(), join(generatedDirectory(), name)), readFileSync(join(generatedDirectory(), name), "utf8")]),
    );

/** What a cold run on a fresh Project emits for the sources now on disk. */
const freshOutput = (): Record<string, string> => {
    rmSync(generatedDirectory(), { force: true, recursive: true });
    run();

    return snapshotGenerated();
};

/** The sources a warm run is fixed back to: one more table and a module reading it, so the output must move. */
const writeFixedSources = (): void => {
    writeFileSync(lunoraPath("schema.ts"), schemaWith(`${PANELS_TABLE}\n${NOTES_TABLE}`), "utf8");
    writeFileSync(lunoraPath("notes.ts"), NOTES, "utf8");
};

describe("a reused codegen Project after a run that threw", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-project-after-throw-"));
        mkdirSync(lunoraPath(), { recursive: true });
        mkdirSync(join(workdir, "node_modules/@lunora"), { recursive: true });

        for (const name of ["server", "values", "client"]) {
            symlinkSync(join(PACKAGES, name), join(workdir, "node_modules/@lunora", name), "dir");
        }

        writeFileSync(
            join(workdir, "tsconfig.json"),
            JSON.stringify({ compilerOptions: { module: "esnext", moduleResolution: "bundler", strict: true, target: "es2022" }, include: ["lunora"] }),
        );
        writeFileSync(lunoraPath("schema.ts"), schemaWith(PANELS_TABLE), "utf8");
        writeFileSync(lunoraPath("panels.ts"), PANELS, "utf8");
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("emits what a fresh Project emits once a discovery error is fixed", () => {
        expect.assertions(2);

        const project = createCodegenProject(lunoraPath());

        run(project);

        writeFileSync(lunoraPath("schema.ts"), schemaWith(`${PANELS_TABLE}\n${PANELS_TABLE}`), "utf8");
        refreshCodegenProject(project, lunoraPath());

        expect(() => run(project)).toThrow(/declared more than once/);

        writeFixedSources();
        refreshCodegenProject(project, lunoraPath());
        run(project);

        const warm = snapshotGenerated();

        expect(warm).toStrictEqual(freshOutput());
    });

    it("emits what a fresh Project emits after a throw left generated files ahead of the disk", () => {
        expect.assertions(3);

        const project = createCodegenProject(lunoraPath());

        run(project);

        // `app.ts` is the first file written, so a directory in its place fails the write phase after
        // `dataModel.ts` and `api.ts` were synced into the Project but before either reached the disk.
        rmSync(join(generatedDirectory(), "app.ts"));
        mkdirSync(join(generatedDirectory(), "app.ts"));
        writeFixedSources();
        refreshCodegenProject(project, lunoraPath());

        expect(() => run(project)).toThrow(/EISDIR/);

        const dataModelPath = join(generatedDirectory(), "dataModel.ts");

        expect(project.getSourceFileOrThrow(dataModelPath).getFullText()).not.toBe(readFileSync(dataModelPath, "utf8"));

        // Back to the original sources, so the Project's synced copies now describe a table that is gone.
        writeFileSync(lunoraPath("schema.ts"), schemaWith(PANELS_TABLE), "utf8");
        rmSync(lunoraPath("notes.ts"));
        rmSync(join(generatedDirectory(), "app.ts"), { recursive: true });
        refreshCodegenProject(project, lunoraPath());
        run(project);

        const warm = snapshotGenerated();

        expect(warm).toStrictEqual(freshOutput());
    });
});
