/**
 * The `multi-database` fixture: a schema that spreads its `.global()` tables over two D1 databases.
 *
 * The type-only import below pulls the fixture's whole generated shard tree into the program, where `lint:types` compiles
 * it: the builder's typed `databases` map, the shard's `d1Databases` thunks and the routed admin planes have to
 * type-check for a consumer, and a golden compare alone would not notice a tree that stopped compiling. Only the shard
 * is compiled here: the emitted `app.ts` imports `@lunora/runtime`, which this package does not depend on, so its wiring
 * is pinned by the golden and the assertions below and compiled by `test:templates`.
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

/** The shard config's per-database thunks are keyed by the schema's database names, and only those. */
const thunkNames: (keyof NonNullable<ShardConfig["d1Databases"]>)[] = ["audit"];

let workdir: string;
let generated: CodegenResult["generated"];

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

        expect(thunkNames).toStrictEqual(["audit"]);
        expect(generated.app).toContain('type GlobalDatabaseName = "audit";');
        expect(generated.shard).toContain("d1Databases?: { audit?: (env: Record<string, unknown>");
    });

    it("hands the engine one writer per database, with no bookmark callbacks and a primary pin for the named one", () => {
        expect.assertions(4);

        const { shard } = generated;

        expect(shard).toContain("createGlobalDatabaseRouter(schema as unknown as SchemaLike, { default: globalDb, ...globalDatabases })");
        expect(shard).toContain('config.d1Databases?.["audit"]?.(env, namedGlobalRequest)');
        expect(shard).toContain('bookmark: "first-primary"');
        // The default database's bookmark is read from `writeBookmark`; the named database's write must not record it.
        expect(shard).toContain("this.recordGlobalWrite(table, undefined, globalWriteSession)");
    });

    it("routes every admin plane that follows a table, and refuses the two that keep one cursor", () => {
        expect.assertions(7);

        const { app } = generated;

        expect(app).toContain("options.globalIntrospector = buildRoutedGlobalIntrospector(bindings);");
        expect(app).toContain("options.importGlobals = buildRoutedGlobalImporter(bindings, this.cdcEnabled);");
        expect(app).toContain("options.importGlobalsStaging = buildRoutedGlobalImportStaging(bindings, this.cdcEnabled);");
        expect(app).toContain("options.exportGlobals = buildRoutedGlobalExporter(bindings);");
        expect(app).toContain('options.syncGlobals = refuseGlobalPlane("changelog sync");');
        expect(app).toContain('options.applyGlobals = refuseGlobalPlane("point-in-time apply");');
        // The routed planes are assigned after the single-database defaults, so none of the six is left to a default.
        expect(app.indexOf("options.syncGlobals = refuseGlobalPlane")).toBeGreaterThan(app.indexOf("options.syncGlobals = buildGlobalCdcSync("));
    });

    it("tells each database's writer which database it holds, or the named one would provision the default's tables", () => {
        expect.assertions(1);

        expect(generated.app).toMatch(/return createD1CtxDb\(\{\s+database: databaseName,/u);
    });

    it("refuses two names that resolve to one binding, and a changelog the named database does not have", () => {
        expect.assertions(2);

        expect(generated.app).toContain("resolves to the same D1 binding as the default database");
        expect(generated.app).toContain(".cdc(): the changelog covers the default global database only");
    });
});
