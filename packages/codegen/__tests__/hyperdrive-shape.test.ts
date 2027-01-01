/**
 * The `hyperdrive-shape` fixture: `delta-sync` with its `.global()` table moved
 * to the Hyperdrive backend.
 *
 * The Hyperdrive thunk's declared request type has no `bookmark`, so the emitted shard must not pass one
 * in an inline literal (TS2353). The type-only re-export of the generated `shard.ts` below pulls the whole
 * generated tree into the program, where `lint:types` compiles it.
 */
import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { CodegenResult } from "../src/index";
import { runCodegen } from "../src/index";
import { GOLDEN_OUTPUTS, makeFixtureWorkdir } from "./golden-fixtures";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "fixtures", "hyperdrive-shape");
const expectedDirectory = join(fixtureRoot, "lunora", "_generated");

let workdir: string;
let generated: CodegenResult["generated"];

describe("hyperdrive-shape fixture", () => {
    // ONE codegen run for the whole file — every assertion reads the same
    // emission, and a per-test run pays the full ts-morph cold start each time.
    // `lint: false` matches `capture-expected.ts`.
    beforeAll(() => {
        workdir = makeFixtureWorkdir(fixtureRoot);
        generated = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;
    }, 300_000);

    afterAll(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("output matches the committed lunora/_generated files (snapshot)", () => {
        expect.assertions(1);

        const emitted = Object.fromEntries(GOLDEN_OUTPUTS.map(([file, key]) => [file, generated[key]]));
        const committed = Object.fromEntries(GOLDEN_OUTPUTS.map(([file]) => [file, readFileSync(join(expectedDirectory, file), "utf8")]));

        expect(emitted).toStrictEqual(committed);
    });

    it("routes both shape overrides through the Hyperdrive global thunk", () => {
        expect.assertions(3);

        const { shard } = generated;

        expect(shard).toContain("protected override async readGlobalShapeRows(");
        expect(shard).toContain("protected override async readGlobalChangedTables(");
        expect(shard).not.toContain("config.d1?.(env,");
    });

    it("binds every widened global request to a named local before handing it to the thunk", () => {
        expect.assertions(2);

        const { shard } = generated;

        // The Hyperdrive thunk's declared request type has no `bookmark`, so an
        // INLINE literal carrying one is an excess-property error. All four call
        // sites (the dispatch path, the data migration and both shape overrides)
        // therefore go through a named local, which widens to the literal's own type and is assignable.
        expect([...shard.matchAll(/const globalRequest = (?:defineReaders\()?\{/gu)]).toHaveLength(4);
        expect(shard).not.toMatch(/hyperdriveGlobal\?\.\(env, \{/u);
    });
});

// eslint-disable-next-line import/prefer-default-export -- keeps the generated tree in the `lint:types` program
export type { createShardDO } from "./fixtures/hyperdrive-shape/lunora/_generated/shard";
