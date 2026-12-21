/**
 * The `multi-database` fixture: a schema that spreads its `.global()` tables over two D1 databases.
 *
 * The type-only import below pulls the fixture's whole generated shard tree into the program, where `lint:types` compiles
 * it. The emitted `app.ts` imports `@lunora/runtime`, which this package does not depend on, so it is compiled by
 * `@lunora/cli`'s `generated-multi-database.test.ts`; here it is pinned by the golden and the assertions below.
 */
import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { CodegenResult } from "../src/index";
import { runCodegen } from "../src/index";
import type { createShardDO } from "./fixtures/multi-database/lunora/_generated/shard";
import { GOLDEN_OUTPUTS, makeFixtureWorkdir } from "./golden-fixtures";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "fixtures", "multi-database");
const expectedDirectory = join(fixtureRoot, "lunora", "_generated");

type ShardConfig = NonNullable<Parameters<typeof createShardDO>[0]>;

let workdir: string;
let generated: CodegenResult["generated"];

/** Compile-time: the shard config takes a thunk for each database the schema names, and only those. */
const namedThunks: Record<keyof NonNullable<ShardConfig["d1Databases"]>, true> = { audit: true };

const assignments = (source: string, plane: string): number => source.split(`options.${plane} = `).length - 1;

describe("multi-database fixture", () => {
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

    it("names the schema's database in the builder's declaration and the shard's config", () => {
        expect.assertions(3);

        expect(Object.keys(namedThunks)).toStrictEqual(["audit"]);
        expect(generated.app).toContain('type GlobalDatabaseName = "audit";');
        expect(generated.shard).toContain("d1Databases?: { audit?: (env: Record<string, unknown>");
    });

    it("hands the engine one writer per database, none sharing the default's bookmark, changelog or write session", () => {
        expect.assertions(5);

        const { shard } = generated;

        expect(shard).toContain("createGlobalDatabaseRouter(schema as unknown as SchemaLike, { default: globalDb, ...globalDatabases })");
        expect(shard).toContain('config.d1Databases?.["audit"]?.(env, namedGlobalRequest)');
        // Pinned to the primary, no bookmark callbacks, and no changelog: a D1 bookmark and `__cdc_log` belong to one database.
        expect(shard).toMatch(/const namedGlobalRequest = \{\s+bookmark: "first-primary",\s+cdc: false,/u);
        expect(shard).not.toMatch(/const namedGlobalRequest = \{[^}]*onBookmark/u);
        // The default database's bookmark is read from `writeBookmark`; the named database's write must not record it.
        expect(shard).toContain("this.recordGlobalWrite(table, undefined, globalWriteSession)");
    });

    it("routes every admin plane once: by table, or with the coded refusal for the two that keep one cursor", () => {
        expect.assertions(13);

        const { app } = generated;

        expect(app).toContain("options.globalIntrospector = createRoutedGlobalIntrospector(globalSchema, execs);");
        expect(app).toContain("options.importGlobals = createRoutedGlobalImporter(globalSchema, execs, this.cdcEnabled);");
        expect(app).toContain("options.importGlobalsStaging = createRoutedGlobalImportStaging(globalSchema, execs, this.cdcEnabled);");
        expect(app).toContain("options.exportGlobals = createRoutedGlobalExporter(globalSchema, execs);");
        expect(app).toContain('options.syncGlobals = refuseGlobalPlane("changelog sync");');
        expect(app).toContain('options.applyGlobals = refuseGlobalPlane("point-in-time apply");');

        // One assignment per plane: none is written for a single database and then overwritten.
        for (const plane of ["globalIntrospector", "importGlobals", "importGlobalsStaging", "exportGlobals", "syncGlobals", "applyGlobals"]) {
            expect(assignments(app, plane)).toBe(1);
        }

        // The single-database plane helpers are not emitted for an app that routes through `@lunora/d1`: they would be unused.
        expect(app).not.toContain("buildGlobalCdcSync");
    });

    it("tells each database's writer which database it holds, or the named one would provision the default's tables", () => {
        expect.assertions(1);

        expect(generated.app).toMatch(/return createD1CtxDb\(\{\s+database: databaseName,/u);
    });

    it("resolves every database's binding through one check that refuses two databases on one binding", () => {
        expect.assertions(2);

        expect(generated.app).toContain("assertDistinctGlobalBindings(bindings);");
        expect(generated.app).toContain("crossDatabaseReader: createCrossDatabaseReader(");
    });

    it("leaves `.cdc()` working for the default database", () => {
        expect.assertions(1);

        expect(generated.app).not.toContain("GLOBAL_DATABASE_PLANE_UNSUPPORTED");
    });
});
