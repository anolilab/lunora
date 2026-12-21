/**
 * The tree codegen emits for a schema that names two D1 databases has to type-check for a consumer.
 *
 * The emitted `app.ts` wires the builder's typed `databases` map, the per-database writers and the routed admin planes
 * against `@lunora/runtime`, `@lunora/d1` and `@lunora/server`. Only this package depends on all of them together with
 * the emitter, and no template or example names a database, so without this nothing compiles that output.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { runCodegen } from "@lunora/codegen";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = join(here, "..", "..", "codegen", "__tests__", "fixtures", "multi-database", "lunora");
const GENERATED_FILES = ["api", "app", "dataModel", "functions", "internal", "server", "shard"] as const;

let workdir: string;
let diagnostics: string[];

describe("the emitted tree of a schema that names two databases", () => {
    beforeAll(() => {
        workdir = mkdtempSync(join(here, ".workdir-multi-database-"));
        cpSync(fixture, join(workdir, "lunora"), { filter: (source) => !source.includes("_generated"), recursive: true });

        const { generated } = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });
        const directory = join(workdir, "lunora", "_generated");

        mkdirSync(directory, { recursive: true });

        for (const name of GENERATED_FILES) {
            writeFileSync(join(directory, `${name}.ts`), generated[name]);
        }

        // The scheduler module is emitted only for an app that declares crons; the builder imports it unconditionally.
        writeFileSync(join(directory, "crons.ts"), "export const LUNORA_CRONS: Record<string, never[]> = {};\n");
        writeFileSync(
            join(workdir, "tsconfig.json"),
            JSON.stringify({
                compilerOptions: { noEmit: true, skipLibCheck: true },
                extends: join(here, "..", "tsconfig.json"),
                include: ["lunora/_generated/app.ts"],
            }),
        );

        const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");

        try {
            execFileSync(process.execPath, [tsc, "-p", join(workdir, "tsconfig.json")], { encoding: "utf8", stdio: "pipe" });
            diagnostics = [];
        } catch (error) {
            diagnostics = String((error as { stdout?: string }).stdout ?? error)
                .split("\n")
                .filter((line) => line.includes("error TS"));
        }
    }, 300_000);

    afterAll(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("compiles: the builder, the shard and the routed planes type-check against the runtime", () => {
        expect.assertions(1);

        expect(diagnostics.filter((line) => line.includes("_generated/"))).toStrictEqual([]);
    });
});
