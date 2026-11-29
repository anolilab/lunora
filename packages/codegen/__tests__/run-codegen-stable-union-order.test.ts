import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// eslint-disable-next-line import/no-namespace -- vi.spyOn needs the module namespace object to count run-codegen's inference passes
import * as mutatorsModule from "../src/discover/mutators";
import { runCodegen } from "../src/index";

const PACKAGES = resolve(import.meta.dirname, "../..");

let workdir: string;

const SCHEMA = `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    panels: defineTable({
        kind: v.union(v.literal("metric"), v.literal("stat"), v.literal("traces"), v.literal("logs")),
        title: v.string(),
    }),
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

const run = () => runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });

describe("runCodegen — union member order", () => {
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
});
