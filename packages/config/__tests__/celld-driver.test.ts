import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { planCelldServiceConfig, projectCelldConfig } from "../src/celld/celld-config";
import { resolveDeployDriver } from "../src/driver-registry";
import { toolchainExecArgs } from "../src/package-manager";

describe("celld deploy driver", () => {
    const driver = resolveDeployDriver("celld");

    it("runs the celld binary from PATH on the projected config", () => {
        expect.assertions(2);

        expect(driver.toolchain?.deploy({ configPath: ".celld.wrangler.json" })).toStrictEqual({
            args: ["deploy", ".celld.wrangler.json"],
            onPath: true,
            tool: "celld",
        });
        expect(driver.toolchain?.dev({ configPath: ".celld.wrangler.json", extraArgs: ["--port", "8790"] }).args).toStrictEqual([
            "dev",
            ".celld.wrangler.json",
            "--port",
            "8790",
        ]);
    });

    // Each of these has an obvious wrong fallback — a dry run that publishes, an
    // `--env` that quietly deploys the top-level config — so the driver refuses
    // rather than drop the flag.
    it.each([
        [{ environment: "staging" }, /no Wrangler environments/u],
        [{ temporary: true }, /no short-lived accounts/u],
        [{ outDir: "dist" }, /does not write its bundle/u],
        [{ secretsFile: "secrets.json" }, /no secret store/u],
        [{ outFile: "worker.bundle" }, /does not write its upload artifact/u],
        [{ entry: "src/worker.ts" }, /composed framework entry/u],
    ])("refuses the deploy option %o it has no equivalent for", (request, message) => {
        expect.assertions(1);

        expect(() => driver.toolchain?.deploy(request)).toThrow(message);
    });

    it("maps a dry run onto `celld deploy --dry-run`, which bundles without writing", () => {
        expect.assertions(1);

        expect(driver.toolchain?.deploy({ configPath: "c.json", dryRun: true }).args).toStrictEqual(["deploy", "c.json", "--dry-run"]);
    });

    it("declares no secret store and no log tail", () => {
        expect.assertions(3);

        expect(driver.toolchain?.secretList).toBeUndefined();
        expect(driver.toolchain?.secretPut).toBeUndefined();
        expect(driver.toolchain?.tail).toBeUndefined();
    });
});

describe(toolchainExecArgs, () => {
    it("goes through the package manager for a project dependency", () => {
        expect.assertions(1);

        expect(toolchainExecArgs("npm", { args: ["deploy"], tool: "wrangler" })).toStrictEqual({ args: ["--", "wrangler", "deploy"], command: "npx" });
    });

    // `npx -- celld` would fetch an npm package called `celld` when none is
    // installed locally — somebody else's code — so a PATH binary never goes
    // through the package manager, whichever one the project uses.
    it("runs a PATH binary directly, whatever the package manager", () => {
        expect.assertions(2);

        expect(toolchainExecArgs("npm", { args: ["deploy"], onPath: true, tool: "celld" })).toStrictEqual({ args: ["deploy"], command: "celld" });
        expect(toolchainExecArgs("bun", { args: ["deploy"], onPath: true, tool: "celld" })).toStrictEqual({ args: ["deploy"], command: "celld" });
    });
});

describe(projectCelldConfig, () => {
    it("refuses to give an id-less binding a fleet-wide id when the Worker has no name", () => {
        expect.assertions(1);

        expect(() => projectCelldConfig({ kv_namespaces: [{ binding: "CACHE" }] })).toThrow(/needs the Worker's `name`/u);
    });

    it("turns an exports workflow into a workflows[] binding named after the class", () => {
        expect.assertions(2);

        const { config, dropped } = projectCelldConfig({
            exports: { OrderPipelineWorkflow: { name: "order-pipeline", schedules: ["0 * * * *"], type: "workflow" } },
            name: "app",
        });

        expect(config["workflows"]).toStrictEqual([{ binding: "OrderPipelineWorkflow", class_name: "OrderPipelineWorkflow", name: "order-pipeline" }]);
        expect(dropped).toStrictEqual([]);
    });

    it("keeps what celld accepts and names everything it drops", () => {
        expect.assertions(2);

        const { config, dropped } = projectCelldConfig({
            compatibility_date: "2026-06-10",
            durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
            limits: { cpu_ms: 30_000 },
            main: "src/server.ts",
            name: "app",
            observability: { enabled: true },
            version_metadata: { binding: "CF_VERSION_METADATA" },
        });

        expect(config).toStrictEqual({
            compatibility_date: "2026-06-10",
            durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
            main: "src/server.ts",
            name: "app",
        });
        expect(dropped).toStrictEqual(["limits", "observability", "version_metadata"]);
    });

    it("strips container keys celld does not accept, per entry", () => {
        expect.assertions(2);

        const { config, dropped } = projectCelldConfig({
            containers: [{ class_name: "Sandbox", image: "./Dockerfile", image_build_context: ".", max_instances: 2 }],
        });

        expect(config["containers"]).toStrictEqual([{ class_name: "Sandbox", image: "./Dockerfile", max_instances: 2 }]);
        expect(dropped).toStrictEqual(["containers[0].image_build_context"]);
    });

    it("keeps new_sqlite_classes migrations", () => {
        expect.assertions(1);

        expect(projectCelldConfig({ migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }] }).config["migrations"]).toStrictEqual([
            { new_sqlite_classes: ["ShardDO"], tag: "v1" },
        ]);
    });

    // Dropping the step would deploy a class layout the migration history says
    // no longer exists; celld refuses the whole deploy for it anyway.
    it("refuses a migration step celld cannot apply, by name", () => {
        expect.assertions(1);

        expect(() => projectCelldConfig({ migrations: [{ renamed_classes: [{ from: "A", to: "B" }], tag: "v2" }] })).toThrow(
            /migration "v2" uses `renamed_classes`/u,
        );
    });

    it("drops module rules celld's bundler has no loader for", () => {
        expect.assertions(2);

        const { config, dropped } = projectCelldConfig({
            rules: [
                { globs: ["**/*.js"], type: "ESModule" },
                { globs: ["**/*.txt"], type: "Text" },
            ],
        });

        expect(config["rules"]).toStrictEqual([{ globs: ["**/*.txt"], type: "Text" }]);
        expect(dropped).toStrictEqual(["rules[0]"]);
    });

    // A key celld refuses but whose value configures nothing is dropped without
    // a report — otherwise every Vite build's generated defaults flood it.
    it("does not report dropping a key that configures nothing", () => {
        expect.assertions(1);

        expect(projectCelldConfig({ send_email: [], vectorize: [] }).dropped).toStrictEqual([]);
    });

    // celld takes a D1 id as the fleet-wide identity: every project left with the
    // Cloudflare placeholder would share one database.
    it("gives a D1 database still on the Cloudflare placeholder its name as the id", () => {
        expect.assertions(1);

        const { config } = projectCelldConfig({
            d1_databases: [
                { binding: "DB", database_id: "<replace-with-d1-create-id>", database_name: "app" },
                { binding: "DB_AUDIT", database_id: "<replace-with-d1-create-id-DB_AUDIT>", database_name: "audit" },
                { binding: "OTHER", database_id: "real-id", database_name: "other" },
            ],
        });

        expect(config["d1_databases"]).toStrictEqual([
            { binding: "DB", database_id: "app", database_name: "app" },
            { binding: "DB_AUDIT", database_id: "audit", database_name: "audit" },
            { binding: "OTHER", database_id: "real-id", database_name: "other" },
        ]);
    });

    it("gives a placeholder D1 database with no name an id of its own, per worker and binding", () => {
        expect.assertions(1);

        const { config } = projectCelldConfig({
            d1_databases: [{ binding: "DB", database_id: "<replace-with-d1-create-id>" }],
            name: "app",
        });

        expect(config["d1_databases"]).toStrictEqual([{ binding: "DB", database_id: "app-DB" }]);
    });

    it("keeps KV bindings that differ only by case apart", () => {
        expect.assertions(1);

        const { config } = projectCelldConfig({ kv_namespaces: [{ binding: "CACHE" }, { binding: "cache" }], name: "app" });

        expect(config["kv_namespaces"]).toStrictEqual([
            { binding: "CACHE", id: "app-CACHE" },
            { binding: "cache", id: "app-cache" },
        ]);
    });

    it("gives each id-less KV namespace its own id, keeping the ids it already has", () => {
        expect.assertions(1);

        const { config } = projectCelldConfig({ kv_namespaces: [{ binding: "KV" }, { binding: "CACHE" }, { binding: "OWN", id: "sessions" }], name: "app" });

        expect(config["kv_namespaces"]).toStrictEqual([
            { binding: "KV", id: "app-KV" },
            { binding: "CACHE", id: "app-CACHE" },
            { binding: "OWN", id: "sessions" },
        ]);
    });
});

describe("celld config projection on disk", () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-celld-config-"));
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    // Beside wrangler.jsonc, not under `.celld/`: celld takes the config's
    // directory as the project root and requires `main` inside it.
    it("plans the projection beside the project's JSONC config, and writes it only on write()", () => {
        expect.assertions(3);

        writeFileSync(join(root, "wrangler.jsonc"), `{\n    // comment\n    "main": "src/server.ts",\n    "observability": { "enabled": true },\n}\n`, "utf8");

        const projected = resolveDeployDriver("celld").projectConfig?.(root, "deploy");

        expect(projected?.configPath).toBe(join(root, ".celld.wrangler.json"));
        // A plan: a command refused after planning must leave nothing behind.
        expect(existsSync(join(root, ".celld.wrangler.json"))).toBe(false);

        projected?.write();

        expect(JSON.parse(readFileSync(join(root, ".celld.wrangler.json"), "utf8"))).toStrictEqual({ main: "src/server.ts" });
    });

    // `wrangler dev --var WORKER_ENV:development` on Cloudflare; without it the
    // runtime treats the dev worker as production (live mail, no capture).
    it("marks the dev projection as development, over a configured value as wrangler's --var does", () => {
        expect.assertions(2);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ main: "src/server.ts", vars: { API: "x" } }), "utf8");
        resolveDeployDriver("celld").projectConfig?.(root, "dev").write();

        expect(JSON.parse(readFileSync(join(root, ".celld.wrangler.json"), "utf8"))).toMatchObject({ vars: { API: "x", WORKER_ENV: "development" } });

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ main: "src/server.ts", vars: { WORKER_ENV: "staging" } }), "utf8");
        resolveDeployDriver("celld").projectConfig?.(root, "dev").write();

        expect(JSON.parse(readFileSync(join(root, ".celld.wrangler.json"), "utf8"))).toMatchObject({ vars: { WORKER_ENV: "development" } });
    });

    // The app projection carries nothing the committed wrangler config does not, so
    // an unwritable `.gitignore` (here a directory: EISDIR even as root) must not stop it.
    it("still writes the app projection when .gitignore cannot be updated", () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ main: "src/server.ts" }), "utf8");
        mkdirSync(join(root, ".gitignore"));
        resolveDeployDriver("celld").projectConfig?.(root, "deploy").write();

        expect(existsSync(join(root, ".celld.wrangler.json"))).toBe(true);
    });

    it("refuses a source entry outside the project, which celld would resolve against the wrong root", () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ main: "../shared/worker.ts" }), "utf8");

        expect(() => resolveDeployDriver("celld").projectConfig?.(root, "deploy")).toThrow(/must sit inside/u);
    });

    it("says where celld deploys from when there is no wrangler config", () => {
        expect.assertions(1);

        expect(() => resolveDeployDriver("celld").projectConfig?.(root, "deploy")).toThrow(/no wrangler.jsonc or wrangler.json/u);
    });

    /** A project on `@lunora/vite` after `vite build`: the plugin's output plus its deploy redirect. */
    const writeViteBuild = (assetsIgnore = "wrangler.json\n.dev.vars\n"): void => {
        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ main: "virtual:lunora/worker", name: "app", observability: { enabled: true } }), "utf8");
        mkdirSync(join(root, ".wrangler", "deploy"), { recursive: true });
        writeFileSync(join(root, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/server/wrangler.json" }), "utf8");
        mkdirSync(join(root, "dist", "server"), { recursive: true });
        mkdirSync(join(root, "dist", "client"), { recursive: true });
        writeFileSync(join(root, "dist", "client", ".assetsignore"), assetsIgnore, "utf8");
        writeFileSync(
            join(root, "dist", "server", "wrangler.json"),
            JSON.stringify({
                assets: { directory: "../client" },
                jsx_factory: "React.createElement",
                main: "index.js",
                name: "app",
                no_bundle: true,
                observability: { enabled: true },
                rules: [{ globs: ["**/*.js"], type: "ESModule" }],
                vectorize: [],
            }),
            "utf8",
        );
    };

    // The assets sit in a sibling of the server bundle, and celld wants every
    // path inside the config's directory — so the projection lands in the
    // build's output root with both paths rebased onto it.
    it("deploys a Vite-built worker from its build output", () => {
        expect.assertions(4);

        writeViteBuild();

        const projected = resolveDeployDriver("celld").projectConfig?.(root, "deploy");

        projected?.write();

        expect(projected?.configPath).toBe(join(root, "dist", ".celld.wrangler.json"));
        expect(JSON.parse(readFileSync(join(root, "dist", ".celld.wrangler.json"), "utf8"))).toStrictEqual({
            assets: { directory: "client" },
            main: "server/index.js",
            name: "app",
            rules: [],
        });
        // Only what the project configured, plus what the projection did to the build.
        expect(projected?.dropped).toStrictEqual(["observability", "no_bundle (celld re-bundles the build output)", "client/.assetsignore (matched no files)"]);
        expect(existsSync(join(root, "dist", "client", ".assetsignore"))).toBe(false);
    });

    // The build output is no place for a `.gitignore`, and is ignored already.
    it("writes no .gitignore into a Vite build's output", () => {
        expect.assertions(1);

        writeViteBuild();
        resolveDeployDriver("celld").projectConfig?.(root, "deploy").write();

        expect(existsSync(join(root, "dist", ".gitignore"))).toBe(false);
    });

    // celld resolves `migrations_dir` against the projection's directory — the
    // build output here — while wrangler resolves it against the project.
    it("points a Vite build's D1 migrations back at the project", () => {
        expect.assertions(1);

        writeViteBuild();
        mkdirSync(join(root, "migrations"));
        writeFileSync(
            join(root, "dist", "server", "wrangler.json"),
            JSON.stringify({ d1_databases: [{ binding: "DB", database_id: "db", database_name: "db" }], main: "index.js", name: "app" }),
            "utf8",
        );

        const projected = resolveDeployDriver("celld").projectConfig?.(root, "deploy");

        projected?.write();

        expect(JSON.parse(readFileSync(String(projected?.configPath), "utf8"))).toMatchObject({
            d1_databases: [{ binding: "DB", migrations_dir: "../../migrations" }],
        });
    });

    it("points a Vite build's nested D1 migrations_pattern back at the project", () => {
        expect.assertions(1);

        writeViteBuild();
        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({
                d1_databases: [{ binding: "DB", migrations_dir: "drizzle", migrations_pattern: "drizzle/*/migration.sql" }],
                main: "virtual:lunora/worker",
                name: "app",
            }),
            "utf8",
        );
        mkdirSync(join(root, "drizzle"));
        writeFileSync(
            join(root, "dist", "server", "wrangler.json"),
            JSON.stringify({ d1_databases: [{ binding: "DB", database_id: "db", database_name: "db" }], main: "index.js", name: "app" }),
            "utf8",
        );

        const projected = resolveDeployDriver("celld").projectConfig?.(root, "deploy");

        projected?.write();

        expect(JSON.parse(readFileSync(String(projected?.configPath), "utf8"))).toMatchObject({
            d1_databases: [{ binding: "DB", migrations_dir: "../../drizzle", migrations_pattern: "../../drizzle/*/migration.sql" }],
        });
    });

    it("keeps an .assetsignore that is hiding something, and stops instead", () => {
        expect.assertions(2);

        writeViteBuild("secret.txt\n");
        writeFileSync(join(root, "dist", "client", "secret.txt"), "x", "utf8");

        expect(() => resolveDeployDriver("celld").projectConfig?.(root, "deploy")).toThrow(/hides secret.txt/u);
        expect(existsSync(join(root, "dist", "client", ".assetsignore"))).toBe(true);
    });

    it("asks for a build when a Vite-built worker has none yet", () => {
        expect.assertions(1);

        writeFileSync(join(root, "wrangler.jsonc"), JSON.stringify({ main: "virtual:lunora/worker" }), "utf8");

        expect(() => resolveDeployDriver("celld").projectConfig?.(root, "deploy")).toThrow(/Run the project's build/u);
    });

    // `celld dev` watches and rebuilds from source; serving a stale build
    // output as a dev server would be worse than saying so.
    it("refuses a dev server for a Vite-built worker", () => {
        expect.assertions(1);

        writeViteBuild();

        expect(() => resolveDeployDriver("celld").projectConfig?.(root, "dev")).toThrow(/`celld dev` rebuilds from a source file/u);
    });
});

describe(planCelldServiceConfig, () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-celld-service-"));
        mkdirSync(join(root, "services", "parser"), { recursive: true });
        writeFileSync(join(root, "services", "parser", "wrangler.jsonc"), `{ "name": "parser", "main": "src/index.ts", "workers_dev": false }\n`);
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it("projects a service beside the app's config, rebased onto the app root, keys celld refuses dropped", () => {
        expect.assertions(3);

        const projected = planCelldServiceConfig(root, join(root, "services", "parser", "wrangler.jsonc"));

        projected.write();

        expect(projected.configPath).toBe(join(root, ".celld.service.parser.wrangler.json"));
        expect(projected.dropped).toStrictEqual(["workers_dev"]);
        expect(JSON.parse(readFileSync(projected.configPath, "utf8"))).toStrictEqual({
            main: "services/parser/src/index.ts",
            name: "parser",
            vars: { WORKER_ENV: "development" },
        });
    });

    it("inlines the service's own .dev.vars, which celld would read from the app's folder instead, and keeps the name out of the path", () => {
        expect.assertions(2);

        writeFileSync(join(root, "services", "parser", "wrangler.jsonc"), `{ "name": "../parser", "main": "src/index.ts", "vars": { "MODE": "config" } }\n`);
        writeFileSync(join(root, "services", "parser", ".dev.vars"), `MODE=local\nTOKEN=secret\n`);

        const projected = planCelldServiceConfig(root, join(root, "services", "parser", "wrangler.jsonc"));

        projected.write();

        expect(projected.configPath).toBe(join(root, ".celld.service...-parser.wrangler.json"));
        expect(JSON.parse(readFileSync(projected.configPath, "utf8")).vars).toStrictEqual({ MODE: "local", TOKEN: "secret", WORKER_ENV: "development" });
    });

    it("keeps a WORKER_ENV the service's .dev.vars sets explicitly", () => {
        expect.assertions(1);

        writeFileSync(join(root, "services", "parser", ".dev.vars"), `WORKER_ENV=staging\n`);

        const projected = planCelldServiceConfig(root, join(root, "services", "parser", "wrangler.jsonc"));

        projected.write();

        expect(JSON.parse(readFileSync(projected.configPath, "utf8")).vars).toStrictEqual({ WORKER_ENV: "staging" });
    });

    // The projection inlines the service's `.dev.vars`: with no ignore in place it
    // must not reach the disk at all.
    it("writes no service projection when .gitignore cannot be updated", () => {
        expect.assertions(2);

        writeFileSync(join(root, "services", "parser", ".dev.vars"), `TOKEN=secret\n`);
        mkdirSync(join(root, ".gitignore"));

        const projected = planCelldServiceConfig(root, join(root, "services", "parser", "wrangler.jsonc"));

        expect(() => {
            projected.write();
        }).toThrow(/EISDIR/u);
        expect(existsSync(projected.configPath)).toBe(false);
    });

    it("refuses a service outside the app's folder, which celld cannot resolve from there", () => {
        expect.assertions(1);

        expect(() => planCelldServiceConfig(join(root, "app"), join(root, "services", "parser", "wrangler.jsonc"))).toThrow(/must sit inside/u);
    });
});
