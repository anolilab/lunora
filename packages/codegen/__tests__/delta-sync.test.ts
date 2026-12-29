/**
 * The `delta-sync` fixture: a project that declares both `defineShape`s and `.global()` tables.
 *
 * The local-first sync emissions are gated (`resolveShape` on `hasShapes`, the global reads on
 * `hasShapes && hasGlobalTables`), and no other fixture, example or template opens those gates.
 * The writers' unit tests construct them with CDC on, so only this file checks what codegen wires:
 * a global `__cdc_log` that is never written looks like a backend with CDC disabled.
 *
 * The golden stays at `lunora/_generated`, not under `expected/`: emitted code imports
 * `../schema.js`, which only resolves inside the app tree, and the type-only `shard.ts` import
 * below makes `lint:types` compile that whole generated tree. Byte-equality only holds because
 * `makeFixtureWorkdir` resolves types as a real app does (otherwise return types are `unknown`).
 */
import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { CodegenResult } from "../src/index";
import { runCodegen } from "../src/index";
import type { createShardDO } from "./fixtures/delta-sync/lunora/_generated/shard";
import { GOLDEN_OUTPUTS, makeFixtureWorkdir } from "./golden-fixtures";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "fixtures", "delta-sync");
const expectedDirectory = join(fixtureRoot, "lunora", "_generated");

/**
 * The emitted `createShardDO` config, read off the committed fixture rather than
 * off a hand-written mirror — these aliases are what makes layer 3 above check
 * the *generated* file and not a copy of it.
 */
type ShardConfig = NonNullable<Parameters<typeof createShardDO>[0]>;

/** The per-request context the shard hands its D1 global-writer thunk. */
type GlobalRequest = NonNullable<Parameters<NonNullable<ShardConfig["d1"]>>[1]>;

let workdir: string;
let generated: CodegenResult["generated"];

describe("delta-sync fixture", () => {
    // ONE codegen run for the whole file. Every assertion below reads the same
    // emission from the same fixture, and a per-test run paid the full ts-morph
    // cold start each time — enough, once the fixture grew, to blow the default
    // 60s per-test timeout on the first case.
    //
    // `lint: false` matches `capture-expected.ts`: it keeps `LUNORA_ADVISORIES`
    // empty so the golden stays decoupled from advisor behaviour.
    beforeAll(() => {
        workdir = makeFixtureWorkdir(fixtureRoot);
        generated = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated;
    }, 300_000);

    afterAll(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("output matches the committed lunora/_generated files (snapshot)", () => {
        expect.assertions(1);

        // One assertion over a filename→content map rather than one per file, so
        // a drift report names every file that moved instead of stopping at the
        // first.
        const emitted = Object.fromEntries(GOLDEN_OUTPUTS.map(([file, key]) => [file, generated[key]]));
        const committed = Object.fromEntries(GOLDEN_OUTPUTS.map(([file]) => [file, readFileSync(join(expectedDirectory, file), "utf8")]));

        expect(emitted).toStrictEqual(committed);
    });

    it("emits the shape overrides only a shapes-plus-global project reaches", () => {
        expect.assertions(5);

        const { shard } = generated;

        expect(shard).toContain("protected override resolveShape(");
        // The relay-uniform gate learns that a shape's read policy read the caller only through this forward.
        expect(shard).toContain("onCallerRead: identity?.onCallerRead,");
        expect(shard).toContain("protected override async readGlobalShapeRows(");
        expect(shard).toContain("protected override async readGlobalChangedTables(");
        // The changed-tables tick is the whole point of the global changelog: it
        // asks which tables moved, so a tick that omits a shape's table skips
        // that shape's membership drain entirely.
        expect(shard).toContain("globalDb.cdcChangedTables?.(sinceSeq, cursorOnly === undefined ? {} : { cursorOnly })");
    });

    it("threads the shard's cdc flag into every global-writer build", () => {
        expect.assertions(5);

        const { app, shard } = generated;

        // All four shard-side builds of the global writer — the ctx-db one, the
        // data migration's and the two shape overrides. Miss any one and that path writes/reads a
        // `__cdc_log` the others never see.
        expect([...shard.matchAll(/this\.globalCdcOptions\(config\.cdc \?\? false\)/gu)]).toHaveLength(4);
        // …and the app-side factory has to forward what the shard sent. Without
        // this the global `__cdc_log` is never written at all and the shape
        // poll's changed-tables fast path is unreachable.
        expect(app).toContain("cdc: request?.cdc ?? false,");
        expect(shard).toContain("runShardMigrations(this.sql as SqlExec, schema as unknown as SchemaLike, { cdc: config.cdc ?? false");
        // …and `defineApp()`, the composition path the templates use, has to be able to turn it on.
        expect(app).toContain("public cdc(enabled = true): this {");
        expect(app).toContain("cdc: this.cdcEnabled,");
    });

    it("gives a .source() table a route from the app builder to the ingest poll", () => {
        expect.assertions(3);

        const { app, shard } = generated;

        // The poll loop reads the resolver off its config and records an error when it gets undefined.
        expect(shard).toContain("client = config.sourceClient?.(env, source.binding);");
        // `createShardDO` is called from `app.ts` alone in a `defineApp()` project, so without this
        // every tick fails, the table stays empty, and codegen still exits 0.
        expect(app).toContain("public sourceClient(factory: (env: Env, binding: string) =>");
        expect(app).toContain("...(this.sourceClientFactory === undefined ? {} : { sourceClient: this.sourceClientFactory }),");
    });

    it("types the source-client resolver through the emitted config (compile-checked)", () => {
        expect.assertions(1);

        // Verified by `tsc` via `lint:types`: this stops compiling the moment the
        // resolver leaves the emitted shard config, which is the field the app
        // builder's `.sourceClient(...)` parameter type is derived from.
        const resolver: NonNullable<ShardConfig["sourceClient"]> = (_env, _binding) => undefined;

        expect(resolver({}, "CONTACTS_DB")).toBeUndefined();
    });

    it("types the cdc flag through the emitted config (compile-checked)", () => {
        expect.assertions(2);

        // Both locals are verified by `tsc` (via `lint:types`), not at runtime:
        // they stop compiling the moment `cdc` leaves the shard config or the
        // global-writer request, which is exactly how the flag went missing.
        const configurable: ShardConfig["cdc"] = true;
        const forwardable: GlobalRequest["cdc"] = true;

        expect(configurable).toBe(true);
        expect(forwardable).toBe(true);
    });
});
