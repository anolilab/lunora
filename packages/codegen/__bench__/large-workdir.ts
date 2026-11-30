import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { runCodegen } from "../src/index";
import writeLargeFixture from "./large-fixture";

/**
 * Under `__bench__`, not `os.tmpdir()`: from here `createCodegenProject` finds
 * `packages/codegen/tsconfig.json` and the workspace `node_modules`, so the large
 * fixture's imports resolve and its return types are inferred for real.
 */
const largeWorkdirPrefix = join(dirname(fileURLToPath(import.meta.url)), ".tmp-");

const PROCEDURE_MARKER = ": FunctionReference<";

/**
 * A fixture whose imports stop resolving still generates, with every return type
 * `unknown`, and times far faster — so neither the bench nor its test accepts one.
 * @param root a workdir `runCodegen` has run over
 * @param procedures how many procedures the fixture was written with
 */
const assertReturnTypesResolve = (root: string, procedures: number): void => {
    const api = readFileSync(join(root, "lunora", "_generated", "api.ts"), "utf8");
    let module = "";
    let found = 0;

    for (const line of api.split("\n")) {
        const trimmed = line.trim();

        if (trimmed.endsWith(": {")) {
            module = trimmed.slice(0, -": {".length);
        }

        const marker = trimmed.indexOf(PROCEDURE_MARKER);

        if (marker === -1) {
            continue;
        }

        found += 1;

        if (trimmed.endsWith(", unknown>;")) {
            throw new Error(
                `large fixture: ${module}.${trimmed.slice(0, marker)} returns unknown in the generated api.ts; its imports did not resolve from ${root}`,
            );
        }
    }

    if (found !== procedures) {
        throw new Error(`large fixture: the generated api.ts lists ${String(found)} procedures, expected ${String(procedures)}`);
    }
};

/**
 * Writes the large fixture into a fresh in-repo workdir, runs codegen over it once
 * and checks every return type resolved. The workdir is removed if any of that fails.
 * @param procedures number of procedures to generate
 * @param tables number of tables to generate
 * @returns the primed workdir path; the caller removes it
 */
const primeLargeWorkdir = (procedures: number, tables: number): string => {
    const created = mkdtempSync(largeWorkdirPrefix);

    try {
        writeLargeFixture(created, procedures, tables);
        runCodegen({ projectRoot: created, wranglerQueueProducers: [] });
        assertReturnTypesResolve(created, procedures);
    } catch (error) {
        rmSync(created, { force: true, recursive: true });

        throw error;
    }

    return created;
};

export { assertReturnTypesResolve, largeWorkdirPrefix, primeLargeWorkdir };
