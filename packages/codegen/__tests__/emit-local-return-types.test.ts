import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { ModuleKind, ModuleResolutionKind, Project, ScriptTarget } from "ts-morph";
import { describe, expect, it } from "vitest";

import { runCodegen } from "../src/index";

const here = dirname(fileURLToPath(import.meta.url));

const compile = (app: string, files: string[]): string => {
    const project = new Project({
        compilerOptions: {
            module: ModuleKind.ESNext,
            moduleResolution: ModuleResolutionKind.Bundler,
            noEmit: true,
            skipLibCheck: true,
            strict: true,
            target: ScriptTarget.ES2022,
        },
    });

    for (const file of files) {
        project.addSourceFileAtPath(join(app, "_generated", file));
    }

    return project.formatDiagnosticsWithColorAndContext(project.getPreEmitDiagnostics());
};

/**
 * A declared return type that names a type the handler's module can see and
 * `_generated/` cannot — a local alias, or an import relative to the handler —
 * wrapped in a global generic. The checker prints `Omit<Post, "body">` with its
 * arguments as written, so the local name reached `api.ts` bare (TS2304).
 */
describe("generated return types over module-local names", () => {
    it("compiles api.ts and functions.ts and names no handler-local type", () => {
        expect.assertions(3);

        const workdir = mkdtempSync(join(here, "fixtures", ".workdir-"));
        const app = join(workdir, "lunora");

        try {
            mkdirSync(join(app, "admin"), { recursive: true });
            writeFileSync(
                join(app, "schema.ts"),
                `import { defineSchema, defineTable, v } from "@lunora/server";
export default defineSchema({ posts: defineTable({ body: v.string(), title: v.string() }) });
`,
            );
            writeFileSync(join(app, "types.ts"), `export interface Author { name: string; email: string }\n`);
            writeFileSync(
                join(app, "posts.ts"),
                `import { query } from "./_generated/server.js";

type Post = { body: string; id: string; title: string };

export const list = query.query(async (): Promise<Omit<Post, "body">[]> => []);
export const drafts = query.query(async (): Promise<Partial<Post>> => ({}));
export const byId = query.query(async (): Promise<Record<string, Post>> => ({}));
`,
            );
            writeFileSync(
                join(app, "admin", "authors.ts"),
                `import { query } from "../_generated/server.js";
import type { Author } from "../types.js";

interface Post { body: string; title: string }

export const names = query.query(async (): Promise<Pick<Author, "name">[]> => []);
export const latest = query.query(async (): Promise<(Omit<Post, "body"> & { author: Author }) | null> => null);
`,
            );

            const { generated } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

            expect(compile(app, ["api.ts", "functions.ts"])).toBe("");
            // Every return type above must come through as a shape, never `unknown`.
            expect(generated.api).not.toMatch(/FunctionReference<"query", [^>]*, unknown>/u);
            // A qualified `import("../types.js").Author` resolves; a bare name does not.
            expect(generated.api).not.toMatch(/(?<![$.\w])(?:Post|Author)\b/u);
        } finally {
            rmSync(workdir, { force: true, recursive: true });
        }
    });
});
