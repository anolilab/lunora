/**
 * A `.global()` table's reader has only the methods its backend serves. Type-level: the generated `server.ts` is compiled
 * with an app that uses each reader, and every line marked `// error` must be the only kind that fails.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { ModuleKind, ModuleResolutionKind, Project, ScriptTarget } from "ts-morph";
import { describe, expect, it } from "vitest";

import { runCodegen } from "../src/index";

const here = dirname(fileURLToPath(import.meta.url));

const schemaOf = (global: string): string => `
import { defineSchema, defineTable, v } from "@lunora/server";

export default defineSchema({
    messages: defineTable({ body: v.string(), channel: v.string() }).index("by_channel", ["channel"]).searchIndex("by_body", { field: "body" }),
    tasks: defineTable({ channel: v.string() }).index("by_channel", ["channel"]),
    organizations: defineTable({ name: v.string(), slug: v.string() })${global}.index("by_slug", ["slug"]).searchIndex("by_name", { field: "name" }),
});
`;

// eslint-disable-next-line no-secrets/no-secrets -- the source of a compiled app, not a credential
const USAGE = `
import type { DatabaseReader } from "@lunora/server";
import { rls } from "@lunora/server";

import type { SearchIndexNamesByTable } from "./_generated/dataModel.js";
import type { Doc, MutationCtx, QueryCtx, TableName, TableReaderFacade } from "./_generated/server.js";
import { query } from "./_generated/server.js";

export const allowed = async (ctx: QueryCtx) => {
    const found: Doc<"organizations">[] = await ctx.db.query("organizations").withSearchIndex("by_name", (q) => q.search("name", "acme")).collect();
    const one: Doc<"organizations"> | null = await ctx.db.query("organizations").filter((row) => row.slug === "a").order("asc").withSearchIndex("by_name", (q) => q.search("name", "acme")).filter((row) => row.slug === "a").first();
    const search = ctx.db.query("organizations").withSearchIndex("by_name", (q) => q.search("name", "acme"));
    for await (const row of search) { const slug: string = row.slug; void slug; }
    await search.take(1);
    await search.unique();
    await search.paginate({ cursor: null, numItems: 5 });
    await ctx.db.organizations.withSearchIndex("by_name", (q) => q.search("name", "acme")).take(3);
    await ctx.db.organizations.findMany({ where: { slug: "a" } });

    const messages: Doc<"messages">[] = await ctx.db.query("messages").withIndex("by_channel", (q) => q.eq("channel", "general")).collect();
    await ctx.db.query("messages").first();
    await ctx.db.messages.withSearchIndex("by_body", (q) => q.search("body", "hi")).collectWithScores();

    // A schema-agnostic consumer still takes the bound db, and a computed table name still reads.
    const agnostic: Pick<DatabaseReader, "query"> = ctx.db;
    await ctx.db.query("messages" as string).collect();

    return { agnostic, found, messages, one };
};

/** Generic over shard tables only: each keeps its row type although the schema also has a global table. */
export const newest = async <T extends "messages" | "tasks">(ctx: QueryCtx, table: T): Promise<Doc<T> | null> => ctx.db.query(table).order("desc").first();
export const all = async <T extends "messages" | "tasks">(ctx: QueryCtx, table: T): Promise<Doc<T>[]> => ctx.db.query(table).withIndex("by_channel").collect();
export const found = async <T extends "messages" | "tasks">(facade: TableReaderFacade<T>, name: SearchIndexNamesByTable[T]): Promise<Doc<T>[]> => facade.withSearchIndex(name, (q) => q).collect();

export const refused = async (ctx: QueryCtx, mutationCtx: MutationCtx, table: TableName) => {
    await ctx.db.query("organizations").withIndex("by_slug", (q) => q.eq("slug", "acme")).first(); // error
    await mutationCtx.db.query("organizations").withIndex("by_slug"); // error
    await ctx.db.query("organizations").withGeoIndex("by_slug" as never, (q) => q); // error
    await ctx.db.query("organizations").collect(); // error
    await ctx.db.query("organizations").first(); // error
    await ctx.db.query("organizations").take(1); // error
    await ctx.db.query("organizations").unique(); // error
    await ctx.db.query("organizations").order("desc").paginate({ cursor: null, numItems: 5 }); // error
    for await (const row of ctx.db.query("organizations")) { void row; } // error
    await ctx.db.query("organizations").withSearchIndex("by_typo", (q) => q); // error
    await ctx.db.query("organizations").withSearchIndex("by_name", (q) => q.search("name", "a")).withIndex("by_slug"); // error
    await ctx.db.organizations.withSearchIndex("by_name", (q) => q.search("name", "a")).collectWithScores(); // error
    await mutationCtx.db.organizations.withSearchIndex("by_name", (q) => q.search("name", "a")).collectWithScores(); // error
    await ctx.db.query(table).collect(); // error
};

export const behindRls = query.use(rls([])).query(async ({ ctx }) => {
    await ctx.db.query("messages").withIndex("by_channel").first();
    await ctx.db.query("organizations").withIndex("by_slug").first(); // error
});
`;

const SHARD_ONLY_SCHEMA = `
import { defineSchema, defineTable, v } from "@lunora/server";

export default defineSchema({
    messages: defineTable({ body: v.string() }).searchIndex("by_body", { field: "body" }),
    notes: defineTable({ body: v.string() }).searchIndex("by_body", { field: "body" }),
});
`;

const SHARD_ONLY_USAGE = `
import type { Doc, TableName, TableReaderFacade } from "./_generated/server.js";

export const scored = async <T extends TableName>(facade: TableReaderFacade<T>): Promise<{ document: Doc<T>; score: number }[]> => facade.withSearchIndex("by_body" as never, (q) => q).collectWithScores();
`;

/** The lines of `usage` that fail to compile against the code generated for `schema`, beside the ones it marks. */
const compile = (schema: string, usage: string): { failing: Set<string>; marked: Set<string> } => {
    const workdir = mkdtempSync(join(here, "fixtures", ".workdir-"));
    const app = join(workdir, "lunora");

    try {
        mkdirSync(app);
        writeFileSync(join(app, "schema.ts"), schema);
        runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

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

        // Added after codegen ran, so its deliberate errors never reach discovery.
        project.createSourceFile(join(app, "usage.ts"), usage);

        return {
            failing: new Set(
                project.getPreEmitDiagnostics().map((diagnostic) => `${diagnostic.getSourceFile()?.getBaseName() ?? ""}:${String(diagnostic.getLineNumber())}`),
            ),
            marked: new Set(usage.split("\n").flatMap((line, index) => (line.endsWith("// error") ? [`usage.ts:${String(index + 1)}`] : []))),
        };
    } finally {
        rmSync(workdir, { force: true, recursive: true });
    }
};

describe("generated reader for a .global() table", () => {
    it.each([
        ["D1", ".global()"],
        ["Hyperdrive", '.global({ backend: "hyperdrive" })'],
    ])("offers search and nothing its backend throws on (%s)", (_backend, global) => {
        expect.assertions(2);

        const { failing, marked } = compile(schemaOf(global), USAGE);

        expect(marked.size).toBeGreaterThan(0);
        expect(failing).toStrictEqual(marked);
    });

    it("leaves a schema without one as it was, down to a helper generic over its tables", () => {
        expect.assertions(1);

        expect(compile(SHARD_ONLY_SCHEMA, SHARD_ONLY_USAGE).failing).toStrictEqual(new Set());
    });
});
