import { describe, expect, it } from "vitest";

import { emitApp } from "../src/emit-app";
import baseOptions from "./emit-app-options";

// Issue #287: `POST /_lunora/admin/import` needs `resolveTableSharding` and
// `importGlobals` wired on the worker, or a `.global()` table silently never
// reaches the import path — the endpoint answers 200 with `inserted: {}` for a
// write that never happened. Both are mechanical over the schema this file
// already imports when the app has a D1-backed `.global()` table, so codegen
// emits them the same way it already emits `runShardExport`/`runShardImport`.
describe("emitApp — admin bulk-import wiring (.global())", () => {
    it("wires options.importGlobals when the app has a .global() table", () => {
        expect.assertions(5);

        const output = emitApp({ ...baseOptions, hasGlobal: true });

        expect(output).toContain("options.importGlobals = buildGlobalImporter(database, this.cdcEnabled);");
        expect(output).toContain("options.importGlobalsSupportsDryRun = true;");
        expect(output).toContain("options.importGlobalsSupportsReplace = true;");
        expect(output).toContain('onConflict: request.onConflict ?? "skip",');
        expect(output).toContain("const buildGlobalImporter =");
    });

    it("wires resolveTableSharding from a literal table map for every app, .global() or not", () => {
        expect.assertions(3);

        const output = emitApp({
            ...baseOptions,
            tables: [
                { name: "users", shardMode: "root" },
                { name: "messages", shardMode: { field: "channelId", kind: "shardBy" } },
                { name: "settings", shardMode: "global" },
            ],
        });

        expect(output).toContain(
            [
                "        const tableSharding = new Map<string, ShardingInfo>([",
                '            ["users", { mode: { kind: "root" } }],',
                '            ["messages", { mode: { field: "channelId", kind: "shardBy" } }],',
                '            ["settings", { mode: { kind: "global" } }],',
                "        ]);",
            ].join("\n"),
        );
        expect(output).toContain("options.listSchemaTables = () => [...tableSharding.keys()];");
        expect(output).toContain("options.resolveTableSharding = (table) => tableSharding.get(table);");
    });

    it("wires a .shardRegistry() declaration into both the shard and the worker's coordinator", () => {
        expect.assertions(4);

        const output = emitApp({ ...baseOptions, tables: [{ name: "messages", shardMode: { field: "channelId", kind: "shardBy" } }] });

        expect(output).toContain("public shardRegistry(selector: Selector<Env, ShardNamespaceLike | ShardRegistryRpc>): this {");
        expect(output).toContain(
            "...(this.shardRegistrySelector ? { shardRegistry: (rawEnv: Record<string, unknown>) => this.shardRegistrySelector?.(rawEnv as Env) } : {}),",
        );
        expect(output).toContain(
            "options.queryCoordinator = createQueryCoordinator({ registry: createDynamicShardRegistry({ jurisdiction: false, env, namespace: shardRegistry }) });",
        );
        expect(output).toContain("import { createDynamicShardRegistry, createQueryCoordinator, createWorker, resolveLogArchiveFromEnv }");
    });

    it("offers no .shardRegistry() to a schema without .shardBy() tables", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, tables: [{ name: "users", shardMode: "root" }] });

        expect(output).not.toContain("shardRegistry");
        expect(output).not.toContain("createDynamicShardRegistry");
    });

    it("importGlobals routes rows through @lunora/d1's importGlobalRows over the same D1 writer", () => {
        expect.assertions(4);

        const output = emitApp({ ...baseOptions, hasGlobal: true });

        expect(output).toContain(
            'import { abortStagedGlobalRows, applyCdcChanges, applySqlMigrationFiles, commitStagedGlobalRows, createD1CtxDb, emitD1QueryCost, exportGlobalRows, facetGlobalColumn, importGlobalRows, listGlobalTables, readD1CdcChanges, readGlobalTablePage, retryingExec, stageGlobalRows } from "@lunora/d1";',
        );
        expect(output).toContain("return importGlobalRows(writer, schema as unknown as");
        // A dry run must reach the D1 importer, or a global table would be written by a check.
        expect(output).toContain("dryRun: request.dryRun === true,");
        // A replace import stages its `.global()` rows in D1 and swaps them in at commit.
        expect(output).toContain("options.importGlobalsStaging = buildGlobalImportStaging(database, this.cdcEnabled);");
    });

    it("wires lunora migrate apply to the D1 binding, so the generated SQL files have something to run against", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasGlobal: true });

        expect(output).toContain("options.applySqlMigrations = (request) =>");
        expect(output).toContain('applySqlMigrationFiles(database, request.files, { ...request, schema: schema as unknown as D1CtxDbOptions["schema"] });');
    });

    it("wraps the D1 exec so .global() reads retry D1's transient failures", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasGlobal: true });

        // Every `.global()` read runs through this exec, not through a
        // `D1Client` — so an unwrapped exec means the app eats D1's documented
        // baseline error rate on every read no matter what the client offers.
        expect(output).toContain(
            "const buildSessionExec = (database: D1DatabaseLike, constraint: string, onBookmark?: (bookmark: string | undefined) => void): D1Exec => {",
        );
        expect(output).toContain("return retryingExec({");
    });

    it("opens a first-primary session beside the replica exec for consistency: primary reads", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasGlobal: true });

        // A primary read must not reuse the replica session: the replica pins to the
        // caller's bookmark or first-unconstrained, which can miss a just-committed write.
        expect(output).toContain('const replica = buildSessionExec(database, bookmark ?? "first-unconstrained", onBookmark);');
        expect(output).toContain("primary: buildPrimaryExec(database) };");
    });

    it("omits the admin-import wiring entirely for an app with no .global() table", () => {
        expect.assertions(6);

        const output = emitApp(baseOptions);

        expect(output).not.toContain("resolveTableSharding");
        expect(output).not.toContain("importGlobals");
        expect(output).not.toContain("buildGlobalImporter");
        expect(output).not.toContain("exportGlobals");
        expect(output).not.toContain("syncGlobals");
        expect(output).not.toContain("applyGlobals");
    });

    it("omits the admin-import wiring for a Hyperdrive-backed global app (D1-only wiring)", () => {
        expect.assertions(1);

        const output = emitApp({ ...baseOptions, hasHyperdriveGlobal: true });

        expect(output).not.toContain("resolveTableSharding");
    });
});

// The import half above is only a quarter of the global admin plane. `@lunora/runtime`
// also reads `exportGlobals` (export + `lunora backup create` + the scheduled R2
// backup), `syncGlobals` (CDC sync + the warehouse-connector feed) and `applyGlobals`
// (point-in-time-recovery apply) off the worker options, and every one of them is
// guarded by a bare `if (option)` — so an unset option is not an error, it is a 200
// with the global storage plane missing from the answer. Export was the severe one:
// `importGlobals` IS wired, so an export→import round trip restored cleanly having
// silently dropped every `.global()` row from the backup.
describe("emitApp — admin export/sync/apply wiring (.global())", () => {
    it("wires options.exportGlobals so backups and exports cover the global plane", () => {
        expect.assertions(3);

        const output = emitApp({ ...baseOptions, hasGlobal: true });

        expect(output).toContain("options.exportGlobals = buildGlobalExporter(database);");
        expect(output).toContain("const buildGlobalExporter =");
        expect(output).toContain(
            'exportGlobalRows(buildExec(database), schema as unknown as D1CtxDbOptions["schema"], { database: databaseName, tables: request.tables })',
        );
    });

    it("wires options.syncGlobals + options.applyGlobals for CDC sync and PITR apply", () => {
        expect.assertions(4);

        const output = emitApp({ ...baseOptions, hasGlobal: true });

        expect(output).toContain("options.syncGlobals = buildGlobalCdcSync(database);");
        expect(output).toContain("options.applyGlobals = buildGlobalCdcApplier(database, this.cdcEnabled);");
        expect(output).toContain("const buildGlobalCdcSync =");
        expect(output).toContain("const buildGlobalCdcApplier =");
    });

    // The global `__cdc_log` is created lazily, and only when the writer runs with
    // CDC enabled — so on most apps it does not exist at all. `readD1CdcChanges`
    // throws `no such table: __cdc_log` against a database without it, which would
    // turn "nothing has changed yet" into a 500 on the sync endpoint. The shard-local
    // twin (`runShardCdcSync`) probes `sqlite_master` and returns an empty page; the
    // emitted global twin must do the same.
    it("syncGlobals probes for __cdc_log and returns an empty page when the log does not exist", () => {
        expect.assertions(3);

        const output = emitApp({ ...baseOptions, hasGlobal: true });

        expect(output).toContain("const present = await exec.all(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`, [\"__cdc_log\"]);");
        expect(output).toContain("return { changes: [], cursor: request.sinceSeq };");
        expect(output).toContain("const page = await readD1CdcChanges(exec, request);");
    });

    it("applyGlobals replays through the same D1 writer and reports the count", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasGlobal: true });

        expect(output).toContain(
            'await applyCdcChanges(writer, request.changes as unknown as Parameters<typeof applyCdcChanges>[1], schema as unknown as D1CtxDbOptions["schema"]);',
        );
        expect(output).toContain("return request.changes.length;");
    });

    it("wires a Hyperdrive-backed global app through the Hyperdrive helpers, not the D1 builders", () => {
        expect.assertions(4);

        const output = emitApp({ ...baseOptions, hasHyperdriveGlobal: true });

        expect(output).toContain("exportHyperdriveGlobalRows(");
        expect(output).not.toContain("buildGlobalExporter");
        expect(output).not.toContain("buildGlobalCdcSync");
        expect(output).not.toContain("buildGlobalCdcApplier");
    });
});

// Issue #600: on a database that has never been migrated, `/api/auth/*` 500s
// with `no such table: rateLimit` — better-auth's durable rate limiter runs
// ahead of every handler. The cause is the cold-start window: `auth` used to be
// assigned BEFORE `ensureMigrated` resolved, so a concurrent request saw a
// non-null `auth` and served auth against tables that did not exist yet.
describe("emitApp — auth cold start", () => {
    it("assigns `auth` only once the migration has resolved", () => {
        expect.assertions(1);

        const output = emitApp({ ...baseOptions, hasAuth: true });
        const migration = output.indexOf("await ensureMigrated(createMigrationAuth(");
        const assignment = output.indexOf("auth ??= requestAuth;");

        expect(migration).toBeLessThan(assignment);
    });

    // The other half of the same window, and the opposite ordering constraint:
    // `ensureMigrated` ends with better-auth's `invalidateSchemaChecks(database)`,
    // which reads a `WeakMap` entry only `createSchemaCheck` writes and returns
    // silently when there is none. The adapter-backed request instance is the only
    // thing that registers one, so constructing it AFTER the migration left that
    // invalidation inert and a pre-migration mismatch verdict cached for the life
    // of the isolate. Constructing it first — while still assigning it after —
    // makes the invalidation land.
    it("constructs the request instance before the migration, so the schema-check invalidation lands", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasAuth: true });
        const construction = output.indexOf("const requestAuth = createAuth({ ...resolvedOptions, database: lunoraD1Adapter(");
        const migration = output.indexOf("await ensureMigrated(createMigrationAuth(");

        expect(construction).toBeGreaterThan(-1);
        expect(construction).toBeLessThan(migration);
    });

    it("does not share an in-flight init across requests, so a cancelled cold start cannot hang the isolate", () => {
        // A promise created by one request can only settle inside that request on Workers. A
        // `authInit ??= initAuth(env)` shared across requests would never settle when the request
        // that created it is cancelled, and every later request would fail awaiting it.
        expect.assertions(4);

        const output = emitApp({ ...baseOptions, hasAuth: true });

        expect(output).not.toMatch(/\bauthInit\b/u);
        expect(output).toContain("let authInitialised = false;");
        expect(output).toContain("const ensureAuth = async (env: Env): Promise<void> => {");
        expect(output).toContain("await initAuth(env);");
    });

    it("remembers a finished init only, so a failed one retries on the next call", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasAuth: true });
        const init = output.indexOf("await initAuth(env);");

        expect(init).toBeGreaterThan(-1);
        // The flag is set after the awaited init, so a rejection leaves it unset.
        expect(output.indexOf("authInitialised = true;", init)).toBeGreaterThan(init);
    });

    it("swallows a failed init once a concurrent request's init has finished", () => {
        // A request that lost the race and then hit a transient error must not fail when auth is up.
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasAuth: true });
        const handler = output.indexOf("} catch (error) {", output.indexOf("await initAuth(env);"));

        expect(handler).toBeGreaterThan(-1);
        expect(output.slice(handler, handler + 300)).toMatch(/if \(authInitialised\) \{\s+return;\s+\}\s+throw error;/u);
    });

    it("keeps the first instance a concurrent init finishes, so the built worker and the getter agree", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasAuth: true });

        expect(output).toContain("auth ??= requestAuth;");
        expect(output).toContain("authOptions ??= resolvedOptions;");
    });

    it("migrates through the raw binding, never the adapter better-auth rejects", () => {
        expect.assertions(4);

        const output = emitApp({ ...baseOptions, hasAuth: true });

        expect(output).toContain(
            "await ensureMigrated(createMigrationAuth({ ...resolvedOptions, database: authBinding as never }), { backfills: this.authDeclaration.backfills });",
        );
        expect(output).toContain('await import("@lunora/auth/migrate")');
        expect(output).not.toContain('from "@lunora/auth/migrate"');
        expect(output).not.toContain("ensureMigrated(createAuth({ ...resolvedOptions, database: lunoraD1Adapter(");
    });
});

// Issue #601: the writer is rebuilt per request (it carries the caller's
// identity and D1 bookmark), so a per-instance provisioning memo re-runs the
// whole CREATE-IF-NOT-EXISTS sweep on every request's first `.global()` access.
describe("emitApp — per-isolate provisioning scope", () => {
    it("scopes the D1 writer's provisioning to the binding", () => {
        expect.assertions(1);

        expect(emitApp({ ...baseOptions, hasGlobal: true })).toContain("provisionScope: database,");
    });

    it("scopes the Hyperdrive writer's provisioning to the declaration, not the per-request exec", () => {
        // `exec(env)` is a user callback that builds a fresh client per call, so
        // scoping to its result keys the memo on a new object every request and
        // shares nothing — inert, and indistinguishable from having no scope.
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, hasHyperdriveGlobal: true });

        expect(output).toContain("provisionScope: declaration,");
        expect(output).not.toContain("provisionScope: exec,");
    });
});
