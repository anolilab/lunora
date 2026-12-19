import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { execute, runDeployCommand } from "../../src/commands/deploy/handler";
import type { DeployOptions } from "../../src/commands/deploy/index";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import type { SpawnDescriptor } from "../../src/util/spawn";
import { createRecordingSpawner } from "../../src/util/spawn";
import { runExecute } from "../helpers/execute";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "..", "..", "..", "codegen", "__tests__", "fixtures", "simple");

/** Every spawn the deploy `execute` path makes goes through `defaultSpawner`; this records them. */
const executeSpawns: SpawnDescriptor[] = [];

vi.mock(import("../../src/util/spawn"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        defaultSpawner: async (descriptor: SpawnDescriptor) => {
            executeSpawns.push(descriptor);

            return { code: 0, descriptor, stderr: "", stdout: "" };
        },
    };
});

const silentLogger = (): Logger => {
    return { error: () => {}, info: () => {}, success: () => {}, warn: () => {} };
};

const wranglerWith = (extra: Record<string, unknown>): string =>
    JSON.stringify({
        compatibility_date: "2026-04-07",
        compatibility_flags: ["nodejs_compat"],
        d1_databases: [{ binding: "DB", database_id: "real-db-id-abc123", database_name: "x" }],
        durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
        migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }],
        name: "lunora-app",
        ...extra,
    });

const isClientBuild = (descriptor: SpawnDescriptor): boolean => descriptor.args.includes("vite") && descriptor.args.includes("build");

const noSecretList = () => Promise.resolve({ names: [], ok: false });

/** Records like the given spawner, and writes the redirect a composed service's build leaves behind. */
const withGeneratedConfig =
    (serviceDirectory: string, recorded: ReturnType<typeof createRecordingSpawner>["spawner"]) => async (descriptor: Parameters<typeof recorded>[0]) => {
        if (isClientBuild(descriptor) && descriptor.cwd === serviceDirectory) {
            mkdirSync(join(serviceDirectory, ".wrangler", "deploy"), { recursive: true });
            writeFileSync(join(serviceDirectory, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../generated.jsonc" }), "utf8");
        }

        return recorded(descriptor);
    };

let workdir: string;

describe("lunora deploy — client build before wrangler", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-deploy-framework-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "wrangler.jsonc"), wranglerWith({ main: "virtual:lunora/worker" }), "utf8");
        writeFileSync(join(workdir, "vite.config.ts"), "export default {};\n", "utf8");
        executeSpawns.length = 0;
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("runs vite build before wrangler's dry run for a Vite-generated worker", async () => {
        expect.assertions(2);

        const { calls, spawner } = createRecordingSpawner();

        await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), spawner, secretLister: noSecretList });

        expect(calls.findIndex((call) => isClientBuild(call.descriptor))).toBe(0);
        expect(calls.some((call) => call.descriptor.args.includes("--dry-run"))).toBe(true);
    });

    it("leaves the postcodegen hook to the plugin's client build, which runs it before bundling, so it runs once", async () => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "package.json"),
            JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/storage": "*" }, name: "app", scripts: { postcodegen: "echo done" } }),
            "utf8",
        );

        const { calls, spawner } = createRecordingSpawner();

        await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), spawner, secretLister: () => Promise.resolve({ names: [], ok: false }) });

        const hookRuns = calls.filter((call) => call.descriptor.args.join(" ").includes("postcodegen"));

        expect(hookRuns).toHaveLength(0);
    });

    it("refuses an unusable target before the client build writes anything", async () => {
        expect.assertions(2);

        const { calls, spawner } = createRecordingSpawner();

        const result = await runDeployCommand({
            cwd: workdir,
            dryRun: true,
            logger: silentLogger(),
            spawner,
            secretLister: () => Promise.resolve({ names: [], ok: false }),
            target: "no-such-target",
        });

        expect(result.code).not.toBe(0);
        expect(calls.some((call) => isClientBuild(call.descriptor))).toBe(false);
    });

    it("leaves the API spec files a plugin build wrote as they are, rather than regenerating them", async () => {
        expect.assertions(2);

        const { calls, spawner: recorded } = createRecordingSpawner();
        const spawner = async (descriptor: Parameters<typeof recorded>[0]) => {
            if (isClientBuild(descriptor)) {
                mkdirSync(join(workdir, "lunora", "_generated"), { recursive: true });
                writeFileSync(join(workdir, "lunora", "_generated", "openrpc.json"), "from the plugin build", "utf8");
            }

            return recorded(descriptor);
        };

        await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), spawner, secretLister: () => Promise.resolve({ names: [], ok: false }) });

        expect(calls.some((call) => isClientBuild(call.descriptor))).toBe(true);
        expect(readFileSync(join(workdir, "lunora", "_generated", "openrpc.json"), "utf8")).toBe("from the plugin build");
    });

    it("tells the client build when advisories are opted out, so its plugin does not fail on them", async () => {
        expect.assertions(1);

        const { calls, spawner } = createRecordingSpawner();

        await runDeployCommand({
            cwd: workdir,
            dryRun: true,
            logger: silentLogger(),
            spawner,
            secretLister: () => Promise.resolve({ names: [], ok: false }),
            strictAdvisories: false,
        });

        const build = calls.find((call) => isClientBuild(call.descriptor));

        expect(build?.descriptor.env?.LUNORA_STRICT_ADVISORIES).toBe("0");
    });

    it("builds for the environment --env names, so the client output matches the environment wrangler deploys", async () => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "wrangler.jsonc"),
            wranglerWith({
                d1_databases: [{ binding: "DB", database_id: "real-db-id-abc123", database_name: "x" }],
                durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                env: {
                    staging: {
                        d1_databases: [{ binding: "DB", database_id: "real-db-id-abc123", database_name: "x" }],
                        durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                        name: "lunora-app-staging",
                    },
                },
                main: "virtual:lunora/worker",
                migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }],
            }),
            "utf8",
        );

        const { calls, spawner } = createRecordingSpawner();

        await runDeployCommand({
            cwd: workdir,
            dryRun: true,
            env: "staging",
            logger: silentLogger(),
            spawner,
            secretLister: () => Promise.resolve({ names: [], ok: false }),
        });

        const build = calls.find((call) => isClientBuild(call.descriptor));

        expect(build?.descriptor.env?.CLOUDFLARE_ENV).toBe("staging");
    });

    it("keeps the client build out of a --prebuilt deploy, which trusts an artifact built earlier", async () => {
        expect.assertions(1);

        await runExecute<DeployOptions>(execute, {
            commandName: "deploy",
            cwd: workdir,
            options: { dryRun: true, prebuilt: true },
        });

        expect(executeSpawns.some((descriptor) => isClientBuild(descriptor))).toBe(false);
    });

    it("skips the client build with --no-framework-build", async () => {
        expect.assertions(1);

        await runExecute<DeployOptions>(execute, {
            commandName: "deploy",
            cwd: workdir,
            options: { dryRun: true, frameworkBuild: false },
        });

        expect(executeSpawns.some((descriptor) => isClientBuild(descriptor))).toBe(false);
    });

    it("runs the client build for a deploy that is not prebuilt", async () => {
        expect.assertions(1);

        await runExecute<DeployOptions>(execute, {
            commandName: "deploy",
            cwd: workdir,
            options: { dryRun: true },
        });

        expect(executeSpawns.some((descriptor) => isClientBuild(descriptor))).toBe(true);
    });
});

// A copy an earlier build left: it records no environment, and it is what wrangler follows while the redirect to it stands.
const SUPPLIED_D1_ID = "0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e";
const STALE_D1_ID = "9d3e7c10-2a4b-4c8d-8e6f-0a1b2c3d4e5f";

describe("lunora deploy — a D1 id supplied with a build that writes no copy", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-deploy-d1-copy-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "wrangler.jsonc"), wranglerWith({ main: "virtual:lunora/worker" }), "utf8");
        writeFileSync(join(workdir, "vite.config.ts"), "export default {};\n", "utf8");
        mkdirSync(join(workdir, ".wrangler", "deploy"), { recursive: true });
        mkdirSync(join(workdir, "dist"), { recursive: true });
        writeFileSync(join(workdir, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/wrangler.json" }), "utf8");
        writeFileSync(join(workdir, "dist", "wrangler.json"), JSON.stringify({ d1_databases: [{ binding: "DB", database_id: STALE_D1_ID }] }), "utf8");
        vi.stubEnv("LUNORA_D1_ID_DB", SUPPLIED_D1_ID);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(workdir, { force: true, recursive: true });
    });

    // The build ran but wrote no redirect (an assets-only step), so the copy is an earlier build's, not this run's, and wrangler's
    // redirect is gone: the ids belong in the source config alone.
    it("writes the id into the source config and leaves an earlier build's copy alone when the client build writes no copy", async () => {
        expect.assertions(2);

        // A dry run restores the source config once it is done, so what wrangler read is captured while it runs.
        const { spawner } = createRecordingSpawner();
        const sourceAsWranglerReadIt: string[] = [];
        const recording = (descriptor: SpawnDescriptor) => {
            if (descriptor.args.includes("--dry-run")) {
                sourceAsWranglerReadIt.push(readFileSync(join(workdir, "wrangler.jsonc"), "utf8"));
            }

            return spawner(descriptor);
        };

        await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), spawner: recording, secretLister: noSecretList });

        expect(JSON.parse(readFileSync(join(workdir, "dist", "wrangler.json"), "utf8"))).toMatchObject({ d1_databases: [{ database_id: STALE_D1_ID }] });
        expect(sourceAsWranglerReadIt.join("")).toContain(SUPPLIED_D1_ID);
    });
});

describe("lunora deploy — a service's client build", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-deploy-service-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "wrangler.jsonc"), wranglerWith({ main: "virtual:lunora/worker" }), "utf8");
        writeFileSync(join(workdir, "vite.config.ts"), "export default {};\n", "utf8");
        writeFileSync(join(workdir, "lunora.config.ts"), `export default { services: { parser: { dir: "./services/parser" } } };\n`, "utf8");
        mkdirSync(join(workdir, "services", "parser"), { recursive: true });
        writeFileSync(join(workdir, "services", "parser", "wrangler.jsonc"), wranglerWith({ assets: { directory: "./dist" }, main: "src/index.ts" }), "utf8");
        writeFileSync(join(workdir, "services", "parser", "vite.config.ts"), "export default {};\n", "utf8");
        executeSpawns.length = 0;
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("deploys the config a service's own build generated, not its source config", async () => {
        expect.assertions(1);

        const serviceDirectory = join(workdir, "services", "parser");
        const { calls, spawner: recorded } = createRecordingSpawner();
        const spawner = withGeneratedConfig(serviceDirectory, recorded);

        await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), spawner, secretLister: noSecretList });

        const deploy = calls.find((call) => call.descriptor.cwd === serviceDirectory && !isClientBuild(call.descriptor));

        expect(deploy?.descriptor.args.join(" ")).toContain("generated.jsonc");
    });

    it("deploys the config a service's build generated under --env too, since that build ran for the deployed environment", async () => {
        expect.assertions(1);

        writeFileSync(
            join(workdir, "wrangler.jsonc"),
            wranglerWith({
                d1_databases: [{ binding: "DB", database_id: "real-db-id-abc123", database_name: "x" }],
                durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                env: {
                    staging: {
                        d1_databases: [{ binding: "DB", database_id: "real-db-id-abc123", database_name: "x" }],
                        durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                        name: "lunora-app-staging",
                    },
                },
                main: "virtual:lunora/worker",
                migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }],
            }),
            "utf8",
        );

        const serviceDirectory = join(workdir, "services", "parser");
        const { calls, spawner: recorded } = createRecordingSpawner();
        const spawner = withGeneratedConfig(serviceDirectory, recorded);

        await runDeployCommand({
            cwd: workdir,
            dryRun: true,
            env: "staging",
            logger: silentLogger(),
            spawner,
            secretLister: noSecretList,
        });

        const deploy = calls.find((call) => call.descriptor.cwd === serviceDirectory && !isClientBuild(call.descriptor));

        expect(deploy?.descriptor.args.join(" ")).toContain("generated.jsonc");
    });

    it("builds a service whose assets are configured only under the --env block, for that environment", async () => {
        expect.assertions(2);

        writeFileSync(
            join(workdir, "wrangler.jsonc"),
            wranglerWith({
                env: {
                    staging: {
                        d1_databases: [{ binding: "DB", database_id: "real-db-id-abc123", database_name: "x" }],
                        durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                        name: "lunora-app-staging",
                    },
                },
                main: "virtual:lunora/worker",
            }),
            "utf8",
        );
        writeFileSync(
            join(workdir, "services", "parser", "wrangler.jsonc"),
            wranglerWith({ env: { staging: { assets: { directory: "./dist" } } }, main: "src/index.ts" }),
            "utf8",
        );

        const serviceDirectory = join(workdir, "services", "parser");
        const { calls, spawner: recorded } = createRecordingSpawner();
        const spawner = withGeneratedConfig(serviceDirectory, recorded);

        await runDeployCommand({ cwd: workdir, dryRun: true, env: "staging", logger: silentLogger(), spawner, secretLister: noSecretList });

        const build = calls.find((call) => isClientBuild(call.descriptor) && call.descriptor.cwd === serviceDirectory);

        expect(build).toBeDefined();
        expect(build?.descriptor.env?.CLOUDFLARE_ENV).toBe("staging");
    });

    it.each([
        ["the app", ""],
        ["a service", "services/parser"],
    ])("stops before any upload when the build of %s names an account without a workers.dev subdomain", async (_label, directory) => {
        expect.assertions(3);

        const built = join(workdir, directory);
        const fetchStub = vi.fn<typeof globalThis.fetch>(async (url) =>
            (url as string).includes("/built-acc/")
                ? Response.json({ errors: [{ code: 10_007, message: "no subdomain" }], success: false }, { status: 404 })
                : Response.json({ result: { subdomain: "acme" }, success: true }),
        );

        vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
        vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
        vi.stubGlobal("fetch", fetchStub);
        writeFileSync(join(built, "generated.jsonc"), wranglerWith({ account_id: "built-acc", main: "index.js" }), "utf8");

        const { calls, spawner } = createRecordingSpawner();

        try {
            const result = await runDeployCommand({
                cwd: workdir,
                logger: silentLogger(),
                secretLister: noSecretList,
                spawner: withGeneratedConfig(built, spawner),
            });

            expect(result.error).toContain("/accounts/built-acc/workers/subdomain");
            expect(calls.some((call) => isClientBuild(call.descriptor) && call.descriptor.cwd === built)).toBe(true);
            expect(calls.filter((call) => call.descriptor.args.includes("deploy"))).toHaveLength(0);
        } finally {
            vi.unstubAllEnvs();
            vi.unstubAllGlobals();
        }
    });

    const overDynamicLimit = Array.from({ length: 101 }, (_, index) => `/old${String(index)}/* /new${String(index)}/:splat 301`).join("\n");

    it.each([
        ["the app", "_headers", "", Array.from({ length: 101 }, (_, index) => `/p${String(index)}\n  X-A: 1`).join("\n"), "_headers has 101 rules"],
        ["the app", "_headers", "", `/*\n  X-A: ${"v".repeat(2000)}`, "_headers line 2 is"],
        ["the app", "_redirects", "", overDynamicLimit, "_redirects has 101 dynamic rules"],
        ["a service", "_redirects", "services/parser", overDynamicLimit, "_redirects has 101 dynamic rules"],
    ])("stops before any upload when the build of %s leaves a %s over a Cloudflare limit", async (_label, file, directory, content, message) => {
        expect.assertions(3);

        const built = join(workdir, directory);

        vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
        vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
        vi.stubGlobal(
            "fetch",
            vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: { subdomain: "acme" }, success: true })),
        );
        mkdirSync(join(built, "public"), { recursive: true });
        writeFileSync(join(built, "public", file), content, "utf8");
        writeFileSync(join(built, "generated.jsonc"), wranglerWith({ assets: { directory: "public" }, main: "index.js" }), "utf8");

        const { calls, spawner } = createRecordingSpawner();

        try {
            const result = await runDeployCommand({
                cwd: workdir,
                logger: silentLogger(),
                secretLister: noSecretList,
                spawner: withGeneratedConfig(built, spawner),
            });

            expect(result.error).toContain(message);
            expect(calls.some((call) => isClientBuild(call.descriptor) && call.descriptor.cwd === built)).toBe(true);
            expect(calls.filter((call) => call.descriptor.args.includes("deploy"))).toHaveLength(0);
        } finally {
            vi.unstubAllEnvs();
            vi.unstubAllGlobals();
        }
    });

    it.each([
        ["a prebuilt deploy reads the source config", false, `/p\n  X-A: ${"v".repeat(2001)}`, true],
        ["a file within the limits deploys", undefined, `/*\n  X-A: ${"v".repeat(1990)}`, false],
        ["a file past the upload cap but within Cloudflare's limits deploys", undefined, `# ${"c".repeat(3 * 1024 * 1024)}\n/*\n  X-A: 1`, false],
    ])("%s", async (_label, frameworkBuild, content, refused) => {
        expect.assertions(1);

        vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
        vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
        vi.stubGlobal(
            "fetch",
            vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: { subdomain: "acme" }, success: true })),
        );
        mkdirSync(join(workdir, "public"), { recursive: true });
        writeFileSync(join(workdir, "public", "_headers"), content, "utf8");
        writeFileSync(join(workdir, "wrangler.jsonc"), wranglerWith({ assets: { directory: "public" }, main: "index.js" }), "utf8");

        const { spawner } = createRecordingSpawner();

        try {
            const result = await runDeployCommand({ cwd: workdir, dryRun: true, frameworkBuild, logger: silentLogger(), secretLister: noSecretList, spawner });

            expect(result.error?.includes("_headers line") === true).toBe(refused);
        } finally {
            vi.unstubAllEnvs();
            vi.unstubAllGlobals();
        }
    });

    it("stops before an upload when the postcodegen hook leaves a _headers over the limit", async () => {
        expect.assertions(2);

        vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
        vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
        vi.stubGlobal(
            "fetch",
            vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: { subdomain: "acme" }, success: true })),
        );
        mkdirSync(join(workdir, "public"), { recursive: true });
        writeFileSync(join(workdir, "public", "_headers"), "/*\n  X-A: 1", "utf8");
        writeFileSync(join(workdir, "wrangler.jsonc"), wranglerWith({ assets: { directory: "public" }, main: "index.js" }), "utf8");
        writeFileSync(
            join(workdir, "package.json"),
            JSON.stringify({ dependencies: { "@lunora/d1": "1.0.0", "@lunora/storage": "1.0.0" }, name: "app", scripts: { postcodegen: "node ./patch.mjs" } }),
            "utf8",
        );

        const { calls, spawner } = createRecordingSpawner();
        const overLimit = async (descriptor: Parameters<typeof spawner>[0]) => {
            if (descriptor.args.includes("postcodegen")) {
                writeFileSync(join(workdir, "public", "_headers"), `/*\n  X-A: ${"v".repeat(2001)}`, "utf8");
            }

            return spawner(descriptor);
        };

        try {
            const result = await runDeployCommand({ cwd: workdir, logger: silentLogger(), secretLister: noSecretList, spawner: overLimit });

            expect(result.error).toContain("_headers line");
            expect(calls.filter((call) => call.descriptor.args.includes("deploy"))).toHaveLength(0);
        } finally {
            vi.unstubAllEnvs();
            vi.unstubAllGlobals();
        }
    });

    it("keeps the redirect a previous deploy left when the service's build is refused", async () => {
        expect.assertions(2);

        const serviceDirectory = join(workdir, "services", "parser");
        const redirect = join(serviceDirectory, ".wrangler", "deploy", "config.json");

        writeFileSync(join(serviceDirectory, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");
        mkdirSync(dirname(redirect), { recursive: true });
        writeFileSync(redirect, JSON.stringify({ configPath: "../../previous.jsonc" }), "utf8");

        const { spawner } = createRecordingSpawner();
        const result = await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), spawner, secretLister: noSecretList });

        expect(result.code).not.toBe(0);
        expect(readFileSync(redirect, "utf8")).toContain("previous.jsonc");
    });

    it("tells a service's client build the advisory opt-out, as it does the app's", async () => {
        expect.assertions(1);

        const serviceDirectory = join(workdir, "services", "parser");
        const { calls, spawner } = createRecordingSpawner();

        await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), spawner, secretLister: noSecretList, strictAdvisories: false });

        const build = calls.find((call) => isClientBuild(call.descriptor) && call.descriptor.cwd === serviceDirectory);

        expect(build?.descriptor.env?.LUNORA_STRICT_ADVISORIES).toBe("0");
    });

    it("keeps a service's client build out of a --prebuilt deploy, as it keeps the app's out", async () => {
        expect.assertions(1);

        const serviceDirectory = join(workdir, "services", "parser");
        const { calls, spawner } = createRecordingSpawner();

        await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), skipCodegen: true, spawner, secretLister: noSecretList });

        expect(calls.some((call) => isClientBuild(call.descriptor) && call.descriptor.cwd === serviceDirectory)).toBe(false);
    });

    it("deploys the redirect an earlier build left for a service when a --prebuilt deploy skips that build", async () => {
        expect.assertions(2);

        const serviceDirectory = join(workdir, "services", "parser");

        mkdirSync(join(serviceDirectory, ".wrangler", "deploy"), { recursive: true });
        writeFileSync(join(serviceDirectory, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../generated.jsonc" }), "utf8");

        const { calls, spawner } = createRecordingSpawner();

        await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), skipCodegen: true, spawner, secretLister: noSecretList });

        const deploy = calls.find((call) => call.descriptor.cwd === serviceDirectory && !isClientBuild(call.descriptor));

        expect(calls.some((call) => isClientBuild(call.descriptor) && call.descriptor.cwd === serviceDirectory)).toBe(false);
        expect(deploy?.descriptor.args.join(" ")).toContain("generated.jsonc");
    });

    it("deploys a plain service's source config on a normal deploy, even when an earlier build left a redirect for it", async () => {
        expect.assertions(2);

        const serviceDirectory = join(workdir, "services", "parser");

        // A plain worker: no Vite config and no assets, so a normal deploy runs no build for it.
        rmSync(join(serviceDirectory, "vite.config.ts"), { force: true });
        writeFileSync(join(serviceDirectory, "wrangler.jsonc"), wranglerWith({ main: "src/index.ts" }), "utf8");
        mkdirSync(join(serviceDirectory, ".wrangler", "deploy"), { recursive: true });
        writeFileSync(join(serviceDirectory, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../generated.jsonc" }), "utf8");

        const { calls, spawner } = createRecordingSpawner();

        await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), spawner, secretLister: noSecretList });

        const deploy = calls.find((call) => call.descriptor.cwd === serviceDirectory && !isClientBuild(call.descriptor));

        expect(calls.some((call) => isClientBuild(call.descriptor) && call.descriptor.cwd === serviceDirectory)).toBe(false);
        expect(deploy?.descriptor.args.join(" ")).not.toContain("generated.jsonc");
    });

    it("refuses before any service deploys when a later service's target differs, so no earlier service is left deployed alone", async () => {
        expect.assertions(3);

        // A second service that names another host: refused. It sorts after parser, so parser would deploy first if nothing checked ahead.
        writeFileSync(
            join(workdir, "lunora.config.ts"),
            `export default { services: { parser: { dir: "./services/parser" }, zed: { dir: "./services/zed" } } };\n`,
            "utf8",
        );
        mkdirSync(join(workdir, "services", "zed"), { recursive: true });
        writeFileSync(join(workdir, "services", "zed", "wrangler.jsonc"), wranglerWith({ assets: { directory: "./dist" }, main: "src/index.ts" }), "utf8");
        writeFileSync(join(workdir, "services", "zed", "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");
        writeFileSync(join(workdir, "services", "zed", "vite.config.ts"), "export default {};\n", "utf8");

        const serviceDirectory = join(workdir, "services", "parser");
        const { calls, spawner } = createRecordingSpawner();
        const result = await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), spawner, secretLister: noSecretList });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(calls.some((call) => call.descriptor.cwd === serviceDirectory)).toBe(false);
        // The app's own client build waits for the refusal too: a refused service must not leave the app's output behind.
        expect(calls.some((call) => isClientBuild(call.descriptor) && call.descriptor.cwd === workdir)).toBe(false);
    });

    it("refuses a service whose own target differs from the parent deploy, rather than building for another host", async () => {
        expect.assertions(2);

        const serviceDirectory = join(workdir, "services", "parser");

        writeFileSync(join(serviceDirectory, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");

        const { calls, spawner } = createRecordingSpawner();
        const result = await runDeployCommand({
            cwd: workdir,
            dryRun: true,
            logger: silentLogger(),
            spawner,
            secretLister: noSecretList,
        });

        expect(result.code).not.toBe(0);
        expect(calls.some((call) => isClientBuild(call.descriptor) && call.descriptor.cwd === serviceDirectory)).toBe(false);
    });

    it("runs the service's client build from its folder, before that service's wrangler deploy", async () => {
        expect.assertions(2);

        const serviceDirectory = join(workdir, "services", "parser");
        const { calls, spawner } = createRecordingSpawner();

        await runDeployCommand({ cwd: workdir, dryRun: true, logger: silentLogger(), spawner, secretLister: noSecretList });

        const build = calls.findIndex((call) => isClientBuild(call.descriptor) && call.descriptor.cwd === serviceDirectory);
        const deploy = calls.findIndex((call) => call.descriptor.cwd === serviceDirectory && !isClientBuild(call.descriptor));

        expect(build).toBeGreaterThanOrEqual(0);
        expect(build).toBeLessThan(deploy);
    });
});
