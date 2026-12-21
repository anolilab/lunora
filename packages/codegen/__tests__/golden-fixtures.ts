import { cpSync, mkdtempSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { CodegenResult } from "../src/index";

/** `packages/codegen/__tests__/fixtures` — where both the fixtures and their scratch workdirs live. */
const fixturesDirectory = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

/**
 * Copy a fixture's `lunora/` app into a fresh scratch workdir, leaving the
 * committed `_generated/` behind. Discovery already skips `_generated/`, but
 * keeping it out of the workdir makes that independence structural rather than
 * assumed: a golden can never quietly become an input to the run that reproduces
 * it.
 *
 * The workdir is created **beside the fixtures**, not in `os.tmpdir()`.
 * `createCodegenProject` walks up from the app for a `tsconfig.json` and falls
 * back to an isolated ts-morph project when it finds none, and module resolution
 * needs a `node_modules` up the same chain. An `os.tmpdir()` workdir has neither,
 * so every cross-module type the emitter asks for came back `any` and the goldens
 * recorded `unknown` where a real project infers `Id<"notes">` / `Doc_notes[]` —
 * byte-equality then locked the degraded inference in, and a regression that
 * erased a return type showed up as no diff at all. Under `fixtures/` the walk-up
 * finds `packages/codegen/tsconfig.json` and the workspace `node_modules`, which
 * is what a scaffolded app has.
 *
 * `.workdir-*` is gitignored so a run killed before its cleanup cannot fail the
 * repo-clean check in `scripts/check-generated-files.mjs`.
 */
const makeFixtureWorkdir = (fixtureRoot: string): string => {
    const workdir = mkdtempSync(join(fixturesDirectory, ".workdir-"));

    cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), {
        filter: (source) => !source.includes("_generated"),
        recursive: true,
    });

    return workdir;
};

/**
 * The fixture apps whose full `_generated/` output is committed and asserted
 * byte-for-byte, as `[fixture directory, golden directory relative to it]`.
 *
 * `simple` is the broad one (most tables, most add-ons); its golden sits under
 * `expected/` because nothing compiles it.
 *
 * `delta-sync` and `hyperdrive-shape` keep their goldens where a real project
 * keeps them — `lunora/_generated` — because they ARE compiled: emitted code says
 * `import schema from "../schema.js"`, which only resolves from inside the app
 * tree it was written for. Discovery skips `_generated/`, so the committed output
 * never feeds back into the run that regenerates it.
 *
 * `hyperdrive-shape` is `delta-sync` with the `.global()` table moved to the
 * Hyperdrive backend. The two backends emit different code in exactly the places
 * the shape overrides live, and only the D1 spelling was ever compiled — which is
 * how `readGlobalChangedTables` came to hand the narrower Hyperdrive thunk an
 * inline object literal carrying a `bookmark` it does not declare, emitting a
 * `shard.ts` that fails `tsc` for every Hyperdrive-global app with a shape.
 *
 * It exists because feature coverage here is per-emission-gate, not per-line:
 * the local-first sync overrides (`resolveShape`, `readGlobalShapeRows`,
 * `readGlobalChangedTables`) are emitted only when a project declares BOTH
 * `defineShape`s and `.global()` tables, and no fixture, example or template
 * did — so the whole delta-sync subsystem shipped with zero generated output
 * behind it. That is how the global writers came to be built without the shard's
 * `cdc` flag: the substring tests construct the writers directly with CDC on, so
 * the one thing nobody asserted was what codegen actually wires.
 *
 * `sdk-surface` commits ONLY `openrpc.json`: it is the second spec
 * `sdks/generated-check.sh` generates every SDK target from, one function per
 * result shape and argument form a model backend handles differently. It is the
 * real emitter's output rather than a hand-written document on purpose — a
 * hand-written schema for `v.bigint()` went stale when the emitter changed its
 * spelling, and every SDK kept passing against the stale one.
 *
 * `artifacts` commits the three files the `ctx.artifacts` capability touches
 * (`app.ts`, `server.ts`, `shard.ts`): an app that reads it, so the ActionCtx-only
 * wiring and the `.artifacts()` builder method are pinned byte-for-byte.
 *
 * `ai-search` is a one-action app reading `ctx.aiSearch` (plan 459). It is
 * compiled like `delta-sync`, which is the point: `ctx.aiSearch` is the raw
 * binding cast to a types-only `@lunora/bindings` subpath's `AiSearch`, with an
 * annotated (never cast) throwing stub, and only a compiled tree proves both
 * type-check for a consumer.
 *
 * `analytics-sql` is a one-action app reading `ctx.analyticsSql`, compiled the
 * same way: the binding goes through the `createAnalyticsSql` factory, and the
 * compiled tree proves the annotated stub and the ActionCtx-only field
 * type-check for a consumer.
 *
 * `app-events` declares `lunora/events.ts` and two `defineListener`s, compiled like
 * `delta-sync`: `ctx.events`, the typed `defineListener` and the shard's listener map
 * exist only for such an app, and the dispatch suite drives the emitted shard.
 *
 * `alerts` declares `lunora/alerts.ts` beside `lunora/notify.ts`, compiled like `delta-sync`: the golden
 * pins the shard's two hooks (`alertsDefinition`, `alertNotify`) that arm the alert tier, and a
 * type-only import of the emitted shard makes `lint:types` check them against the base class.
 *
 * `multi-database` spreads its `.global()` tables over two D1 databases, compiled like `delta-sync`: the golden pins the
 * builder's typed `databases` map, the per-database writer thunks and the routed admin planes.
 *
 * Shared by `capture-expected.ts` (which writes the goldens) and the tests that
 * assert them, so a new fixture is registered once. The optional third element
 * limits a fixture to those golden files.
 */
const GOLDEN_FIXTURES: ReadonlyArray<readonly [string, string, ReadonlyArray<string>?]> = [
    ["simple", "expected/_generated"],
    ["delta-sync", "lunora/_generated"],
    ["hyperdrive-shape", "lunora/_generated"],
    ["sdk-surface", "expected/_generated", ["openrpc.json"]],
    ["artifacts", "expected/_generated", ["app.ts", "server.ts", "shard.ts"]],
    ["ai-search", "lunora/_generated"],
    ["analytics-sql", "lunora/_generated"],
    ["live-stream", "lunora/_generated"],
    ["random-replay", "lunora/_generated"],
    ["app-events", "lunora/_generated"],
    ["alerts", "lunora/_generated"],
    ["multi-database", "lunora/_generated"],
];

/** Every emitted artifact captured into a golden directory, as `[filename, CodegenResult key]`. */
const GOLDEN_OUTPUTS: ReadonlyArray<readonly [string, keyof CodegenResult["generated"]]> = [
    ["app.ts", "app"],
    ["api.ts", "api"],
    ["internal.ts", "internal"],
    ["server.ts", "server"],
    ["dataModel.ts", "dataModel"],
    ["drizzle.global.ts", "drizzleGlobal"],
    ["drizzle.shard.ts", "drizzleShard"],
    ["shard.ts", "shard"],
    ["functions.ts", "functions"],
    ["openapi.json", "openApi"],
    ["openapi.ts", "openApiModule"],
    ["openrpc.json", "openRpc"],
    ["openrpc.ts", "openRpcModule"],
    ["advisor-procedures.json", "advisorProceduresJson"],
];

export { GOLDEN_FIXTURES, GOLDEN_OUTPUTS, makeFixtureWorkdir };
