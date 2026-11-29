import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// eslint-disable-next-line import/no-namespace -- vi.spyOn needs the module namespace object to count run-codegen's inference passes
import * as mutatorsModule from "../src/discover/mutators";
import { createCodegenProject, runCodegen } from "../src/index";

const PACKAGES = resolve(import.meta.dirname, "../..");

let workdir: string;

const SCHEMA = `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    panels: defineTable({
        kind: v.union(v.literal("metric"), v.literal("stat"), v.literal("traces"), v.literal("logs")),
        title: v.string(),
    }),
    backups: defineTable({
        status: v.string(),
        bytes: v.number(),
        trigger: v.string(),
        secret: v.string(),
    }).index("by_trigger", ["trigger", "status"]),
});
`;

const PANELS = `import { mutation, query, v } from "./_generated/server";

interface PanelView {
    kind: "logs" | "metric" | "stat" | "traces";
    title: string;
}

export const list = query({
    args: {},
    handler: async (ctx): Promise<PanelView[]> => {
        const rows = await ctx.db.query("panels").collect();

        return rows.map((row) => ({ kind: row.kind, title: row.title }));
    },
});

export const create = mutation({
    args: { kind: v.union(v.literal("stat"), v.literal("logs"), v.literal("metric"), v.literal("traces")), title: v.string() },
    handler: async (ctx, args) => ctx.db.insert("panels", args),
});
`;

const ALPHA = `import { api } from "./_generated/api";
import { mutation } from "./_generated/server";

export const seed = mutation({
    args: {},
    handler: async (ctx) => {
        const listed = await ctx.runQuery(api.panels.list, {});
        await ctx.runMutation(api.panels.create, { kind: "traces", title: "x" });

        return listed;
    },
});
`;

// Omit and Pick map over a key union, so their properties come out in that union's
// order, which is the order the checker created the key literals in.
const BACKUPS = `import type { Doc } from "./_generated/dataModel";
import { query } from "./_generated/server";

type BackupView = Omit<Doc<"backups">, "secret">;
type BackupSummary = Pick<Doc<"backups">, "trigger" | "bytes" | "status">;

export const list = query({
    args: {},
    handler: async (ctx): Promise<BackupView[]> => {
        const rows = await ctx.db.query("backups").collect();

        return rows.map(({ secret: _secret, ...view }) => view);
    },
});

export const summary = query({
    args: {},
    handler: async (ctx): Promise<BackupSummary[]> => {
        const rows = await ctx.db.query("backups").collect();

        return rows.map(({ bytes, status, trigger }) => ({ bytes, status, trigger }));
    },
});
`;

// Names the key literals in an order of its own before `backups.ts` is checked.
// Stands in for a pipeline stage before inference that touches the key literals
// in an order of its own, on the checker only the first pass uses.
const AUDIT = `type Keys = "trigger" | "status" | "_creationTime" | "bytes" | "_id";

export type { Keys };
`;

const run = () => runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

describe("runCodegen — stable rendering across checkers", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-union-order-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        mkdirSync(join(workdir, "node_modules/@lunora"), { recursive: true });

        for (const name of ["server", "values", "client"]) {
            symlinkSync(join(PACKAGES, name), join(workdir, "node_modules/@lunora", name), "dir");
        }

        writeFileSync(
            join(workdir, "tsconfig.json"),
            JSON.stringify({ compilerOptions: { module: "esnext", moduleResolution: "bundler", strict: true, target: "es2022" }, include: ["lunora"] }),
        );
        writeFileSync(join(workdir, "lunora", "schema.ts"), SCHEMA, "utf8");
        writeFileSync(join(workdir, "lunora", "panels.ts"), PANELS, "utf8");
        writeFileSync(join(workdir, "lunora", "alpha.ts"), ALPHA, "utf8");
    });

    afterEach(() => {
        vi.restoreAllMocks();
        rmSync(workdir, { force: true, recursive: true });
    });

    it("converges on the first inference pass after a comment-only edit", () => {
        expect.assertions(4);

        // Each inference pass ends in one `discoverMutators` call, so its calls count the passes.
        const passes = vi.spyOn(mutatorsModule, "discoverMutators");

        const cold = run();

        // A cold tree needs two: one to render `api.ts`, one to see the render is stable.
        expect(passes).toHaveBeenCalledTimes(2);

        passes.mockClear();

        // A new checker, which creates the literals in another order: `seed` names
        // `"traces"` before `panels.ts` declares the union.
        writeFileSync(join(workdir, "lunora", "panels.ts"), `// edited\n${PANELS}`, "utf8");

        const edited = run();

        expect(passes).toHaveBeenCalledTimes(1);
        expect(edited.generated.api).toBe(cold.generated.api);
        expect(edited.generated.functions).toBe(cold.generated.functions);
    });

    it("keeps a mapped type's properties in declaration order whatever the first pass's checker saw", () => {
        expect.assertions(4);

        writeFileSync(join(workdir, "lunora", "backups.ts"), BACKUPS, "utf8");
        writeFileSync(join(workdir, "lunora", "audit.ts"), AUDIT, "utf8");

        const cold = run();
        const passes = vi.spyOn(mutatorsModule, "discoverMutators");

        // An injected project, as the dev watchers pass one, whose checker has already
        // created the key literals: the first pass infers on it, every later pass on
        // a fresh checker that has not.
        const project = createCodegenProject(join(workdir, "lunora"));

        project
            .getSourceFileOrThrow(join(workdir, "lunora", "audit.ts"))
            .getTypeAliasOrThrow("Keys")
            .getType()
            .getText();

        const warm = runCodegen({ lint: false, project, projectRoot: workdir, wranglerQueueProducers: [] });

        expect(passes).toHaveBeenCalledTimes(1);
        expect(warm.generated.api).toBe(cold.generated.api);
        expect(warm.generated.api).toContain(
            'list: FunctionReference<"query", {}, { _id: import("./dataModel.js").Id<"backups">; _creationTime: number; status: string; bytes: number; trigger: string }[]>;',
        );
        expect(warm.generated.api).toContain('summary: FunctionReference<"query", {}, { status: string; bytes: number; trigger: string }[]>;');
    });
});
