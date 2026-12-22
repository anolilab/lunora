import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { CodegenResult, PlatformDiagnostic } from "@lunora/codegen";
import { runCodegen } from "@lunora/codegen";
import type { DevProcessSpawner, DiscoveryCache } from "@lunora/config";
import { createDiscoveryCache, D1_PLACEHOLDER_ID, d1PlaceholderId, parseDevVariableEntries, probeCelldToolchain } from "@lunora/config";
import { CLOUDFLARE_CLI_CONFIG_WARNING_ENV, HYPERDRIVE_PLACEHOLDER_ID } from "@lunora/config/cloudflare";
import { parse as parseJsonc } from "jsonc-parser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { StreamingFetchLike } from "../../src/commands/data-transfer/shared";
import { runDeployCommand, runPreDeployPipeline } from "../../src/commands/deploy/handler";
import type { DeployCommandResult } from "../../src/commands/deploy/types";
import { UNCONFIRMED_MINT_MARKER } from "../../src/util/dev-variables-file";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { HealthFetch } from "../../src/util/health-probe";
import type { Logger } from "../../src/util/logger";
import type { RecordedSpawn, Spawner } from "../../src/util/spawn";
import { createRecordingSpawner } from "../../src/util/spawn";

// A pass-through wrapper around the real `runCodegen` — every existing test in
// this file runs the genuine codegen pass unmodified. Only the platform-
// diagnostics / advisory gate tests below override a single call's result (via
// `mockImplementationOnce`, layered on the REAL result so the rest of the
// deploy pipeline still gets a valid `CodegenResult`) to exercise a diagnostic
// shape the shipped `cloudflare` capability matrix can never actually produce
// (it rates every feature `native`/`emulated`, never `unsupported`).
// eslint-disable-next-line vitest/prefer-import-in-mock -- `vi.mock(import("@lunora/codegen"), ...)` type-checks the mock's shape against the module's `default`-bearing type, which this partial re-export doesn't satisfy
vi.mock("@lunora/codegen", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@lunora/codegen")>();

    return { ...actual, runCodegen: vi.fn<typeof actual.runCodegen>(actual.runCodegen) };
});

// Keep the deploy suite hermetic: the deploy-time missing-secret gate lists the
// target's remote secrets via `wrangler secret list`, which would shell out to a
// real wrangler. Stub it to "can't determine" (ok: false) so the gate is a no-op
// and the deploy proceeds, exactly as before the gate existed. Cases that
// exercise the gate inject their own lister.

/**
 * The fixture schema has a `.shardBy()` table, so codegen writes a shard registry and the
 * deploy requires its `LUNORA_RELAY_SECRET`. The fixture's `@lunora/notify` reads provider keys (VAPID, FCM) that only an
 * operator can set, and a deploy missing one stops in a terminal too. Marking them all deployed keeps the missing-secret
 * tests on the one secret they are about: the core admin token, which a terminal mints.
 */
const REGISTRY_SECRET_DEPLOYED = ["LUNORA_RELAY_SECRET", "FCM_SERVICE_ACCOUNT", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];

const noRemoteSecrets = (): Promise<{ names: string[]; ok: boolean }> => Promise.resolve({ names: [], ok: false });

/** A celld toolchain that is in place, so the deploy tests do not look for `celld` and `esbuild` on this host. */
const celldReady = (): Promise<{ errors: string[]; warnings: string[] }> => Promise.resolve({ errors: [], warnings: [] });

// The container deploy cases run a full ts-morph codegen pass (container
// discovery + class generation), which is fast locally (~0.5s) but can blow past
// the shared 30s CI timeout when the runner is under heavy concurrent load (e.g.
// an affected=all run). Give this suite extra headroom on CI only — locally the
// 10s default still surfaces a genuine hang quickly.
if (process.env.CI) {
    vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });
}

/** Run async `body` while capturing everything written to `process.stdout`. */
const captureStdout = async (body: () => Promise<void>): Promise<string> => {
    let captured = "";
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array): boolean => {
        captured += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");

        return true;
    });

    try {
        await body();
    } finally {
        spy.mockRestore();
    }

    return captured;
};

/** What a real `wrangler deploy` prints once the Worker is live. */
const WRANGLER_DEPLOY_OUTPUT = `Total Upload: 12.34 KiB / gzip: 4.56 KiB
Uploaded lunora-app (2.21 sec)
Deployed lunora-app triggers (0.85 sec)
  https://lunora-app.acme.workers.dev
Current Version ID: 1f2e3d4c-5b6a-7089-9a0b-1c2d3e4f5a6b
`;

/**
 * A recording spawner that behaves like wrangler: when the descriptor asked for
 * stdout (either capture mode), it resolves with real-looking deploy output so
 * the URL parser has something to read.
 */
const deployingSpawner = (stdout: string = WRANGLER_DEPLOY_OUTPUT, exitCode = 0): { calls: RecordedSpawn[]; spawner: Spawner } => {
    const calls: RecordedSpawn[] = [];

    const spawner: Spawner = (descriptor) => {
        calls.push({ descriptor });

        const captured = descriptor.captureStdout === true || descriptor.captureStdoutSilently === true;

        return Promise.resolve({ code: exitCode, stdout: captured ? stdout : undefined });
    };

    return { calls, spawner };
};

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "..", "..", "..", "codegen", "__tests__", "fixtures", "simple");

const VALID_WRANGLER = `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO"] }],
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    },
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-db-id-abc123" }]
}
`;

/** A `lunora/crons.ts` declaring one schedule, for the trigger-reconciliation tests. */
const CRONS_FIXTURE = `import { cronJobs } from "@lunora/scheduler";
import { internal } from "./_generated/internal.js";

const crons = cronJobs();

crons.cron("ping", "0 * * * *", internal.messages.list, {});

export default crons;
`;

/**
 * `VALID_WRANGLER` plus a declared `env.<name>` block repeating the same
 * (non-inheritable) bindings — real wrangler only WARNS on an undeclared
 * `--env <name>` and then deploys with NO bindings at all (confirmed against
 * wrangler 4.114.0: `wrangler deploy --dry-run --env doesnotexist` prints
 * "No bindings found."), which is exactly the silent failure mode the deploy
 * validator's env-scoping gate exists to turn into a loud one — so any test
 * exercising a real `--env <name>` deploy needs a matching declared block,
 * same as a correctly-configured project would have.
 */
const validWranglerWithEnv = (name: string): string => `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO"] }],
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-db-id-abc123" }],
    "env": {
        "${name}": {
            "durable_objects": {
                "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
            },
            "d1_databases": [{ "binding": "DB", "database_name": "x-${name}", "database_id": "real-db-id-${name}" }]
        }
    }
}
`;

const silentLogger = (): { errors: string[]; infos: string[]; logger: Logger; successes: string[]; warns: string[] } => {
    const errors: string[] = [];
    const infos: string[] = [];
    const successes: string[] = [];
    const warns: string[] = [];

    return {
        errors,
        infos,
        logger: {
            error: (message) => errors.push(message),
            info: (message) => infos.push(message),
            success: (message) => successes.push(message),
            warn: (message) => warns.push(message),
        },
        successes,
        warns,
    };
};

let workdir: string;

describe("lunora deploy", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-deploy-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    describe("lunora deploy", () => {
        it("routes a per-environment queue name in the registry its codegen step emits", async () => {
            expect.assertions(1);

            writeFileSync(
                join(workdir, "lunora", "queues.ts"),
                `import { defineQueue } from "@lunora/queue";\n\nexport const jobs = defineQueue({ handler: async () => {} });\n`,
                "utf8",
            );
            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                validWranglerWithEnv("preview").replace(
                    `"d1_databases": [{ "binding": "DB", "database_name": "x-preview"`,
                    `"queues": { "producers": [{ "binding": "QUEUE_JOBS", "queue": "jobs-preview" }] },\n            "d1_databases": [{ "binding": "DB", "database_name": "x-preview"`,
                ),
                "utf8",
            );

            const { spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            await runDeployCommand({ cwd: workdir, dryRun: true, env: "preview", logger, secretLister: noRemoteSecrets, spawner });

            const codegen = vi.mocked(runCodegen).mock.results.at(-1);

            expect(codegen?.type === "return" ? codegen.value.generated.queues : "").toContain(
                '"jobs-preview": { binding: "QUEUE_JOBS", definition: jobs, exportName: "jobs" },',
            );
        });

        describe("deploy target", () => {
            it("rejects an unregistered target declared in lunora.config.ts", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "clouflare" };\n`, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner });

                // Deploy used to read only the `--target` flag, so a typo in the
                // committed config failed `codegen`/`prepare`/`dev` and shipped
                // fine from here — the one command where the fallback matters.
                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(result.error).toMatch(/unknown deploy target "clouflare"/);

                // And it must abort BEFORE spawning wrangler: the resolution
                // happens up front so nothing is written or published first.
                expect(calls).toHaveLength(0);
            });

            it("lets --target override lunora.config.ts", async () => {
                expect.assertions(1);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "clouflare" };\n`, "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner, target: "cloudflare" });

                expect(result.code).toBe(0);
            });

            // `send_email` bindings exist only on Cloudflare, so the project's own target would ask for a Resend key here.
            it("writes the binding manifest for the --target it deploys to", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), JSON.stringify({ ...JSON.parse(VALID_WRANGLER), send_email: [{ name: "SEND_EMAIL" }] }), "utf8");
                writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");
                writeFileSync(
                    join(workdir, "lunora", "mail.ts"),
                    'import { createMailerFromEnv } from "@lunora/mail";\nconst mailer = (env) => createMailerFromEnv(env, { cloudflareSend: () => {} });\n',
                    "utf8",
                );

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    dryRun: true,
                    emitBindings: "bindings.json",
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "cloudflare",
                });

                expect(result.code).toBe(0);
                expect((JSON.parse(readFileSync(join(workdir, "bindings.json"), "utf8")) as { secrets: string[] }).secrets).not.toContain("RESEND_API_KEY");
            });

            // celld refuses the Cloudflare-only keys the reconciler writes (it
            // always adds `observability`), so the deploy must hand celld the
            // projection — and run the `celld` binary itself, never through
            // `pnpm exec` / `npx --`, which would resolve an npm package instead.
            // celld has no secret store, so every required secret (the core admin token and
            // the push/mail keys this app declares) has to be carried as a plain `vars` entry.
            const CELLD_VARS = Object.fromEntries(
                ["LUNORA_ADMIN_TOKEN", "LUNORA_RELAY_SECRET", "FCM_SERVICE_ACCOUNT", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"].map((key) => [
                    key,
                    "set",
                ]),
            );
            const CELLD_WRANGLER = JSON.stringify({ ...JSON.parse(VALID_WRANGLER), vars: CELLD_VARS });

            // celld's projection replaces only the exact placeholder; any other placeholder id would be deployed as the database's identity.
            it("blocks a celld deploy whose D1 database_id is a placeholder the projection does not replace", async () => {
                expect.assertions(3);

                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    JSON.stringify({ ...JSON.parse(CELLD_WRANGLER), d1_databases: [{ binding: "DB", database_id: "" }] }),
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });

                expect(result).toMatchObject({ code: 2, error: expect.stringMatching(/placeholder database_id/u) });
                expect(calls).toHaveLength(0);
                expect(result.error).toMatch(/"DB".*\(""\), which celld would use/u);
            });

            it("lets a celld deploy through when every D1 id is a placeholder reconcile wrote, which the projection replaces", async () => {
                expect.assertions(1);

                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    JSON.stringify({
                        ...JSON.parse(CELLD_WRANGLER),
                        d1_databases: [
                            { binding: "DB", database_id: D1_PLACEHOLDER_ID },
                            { binding: "DB_AUDIT", database_id: d1PlaceholderId("DB_AUDIT") },
                        ],
                    }),
                    "utf8",
                );

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });

                expect(result.error ?? "").not.toMatch(/placeholder database_id/u);
            });

            it('lets a celld deploy through when a real database identity merely contains "replace"', async () => {
                expect.assertions(1);

                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    JSON.stringify({ ...JSON.parse(CELLD_WRANGLER), d1_databases: [{ binding: "DB", database_id: "replacement-orders" }] }),
                    "utf8",
                );

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });

                expect(result.error ?? "").not.toMatch(/placeholder database_id/u);
            });

            // Reconcile writes each named database's binding with a placeholder of its own, so a deploy has to recognise every one.
            it("blocks a Cloudflare deploy whose named database's D1 binding still has its own placeholder", async () => {
                expect.assertions(3);

                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    JSON.stringify({
                        ...JSON.parse(VALID_WRANGLER),
                        d1_databases: [
                            { binding: "DB", database_id: "00000000-aaaa-bbbb-cccc-000000000001" },
                            { binding: "DB_AUDIT", database_id: d1PlaceholderId("DB_AUDIT") },
                        ],
                    }),
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();
                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner, target: "cloudflare" });

                expect(result).toMatchObject({ code: 2, error: expect.stringMatching(/placeholder database_id/u) });
                expect(result.error).toContain("DB_AUDIT");
                expect(calls).toHaveLength(0);
            });

            it("aborts a celld deploy before spawning when a required secret is not in the vars", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });

                expect(result).toMatchObject({ code: 2, error: expect.stringMatching(/LUNORA_ADMIN_TOKEN/u) });
                expect(result.error).toMatch(/rather than committing it/u);
                expect(calls).toHaveLength(0);
            });

            it("aborts a celld deploy when a required secret is in the vars but empty", async () => {
                expect.assertions(2);

                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    JSON.stringify({ ...JSON.parse(VALID_WRANGLER), vars: { ...CELLD_VARS, LUNORA_ADMIN_TOKEN: "" } }),
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });

                expect(result).toMatchObject({ code: 2, error: expect.stringMatching(/LUNORA_ADMIN_TOKEN \(empty or a placeholder\)/u) });
                expect(calls).toHaveLength(0);
            });

            it("aborts a celld deploy of a sharded app whose vars lack the shard registry's relay secret", async () => {
                expect.assertions(2);

                const withoutRelaySecret = Object.fromEntries(Object.entries(CELLD_VARS).filter(([key]) => key !== "LUNORA_RELAY_SECRET"));

                const hosting = {
                    ...JSON.parse(VALID_WRANGLER),
                    durable_objects: {
                        bindings: [
                            { name: "SHARD", class_name: "ShardDO" },
                            { name: "SHARD_REGISTRY", class_name: "ShardRegistryDO" },
                        ],
                    },
                    migrations: [{ tag: "v1", new_sqlite_classes: ["ShardDO", "ShardRegistryDO"] }],
                    vars: withoutRelaySecret,
                };

                writeFileSync(join(workdir, "wrangler.jsonc"), JSON.stringify(hosting), "utf8");
                // The app hosts the registry: it exports the class codegen wrote. A sharded app that only has the module does not need the secret.
                mkdirSync(join(workdir, "src"), { recursive: true });
                writeFileSync(
                    join(workdir, "src", "index.ts"),
                    'export { ShardDO } from "../lunora/_generated/shard.js";\nexport { ShardRegistryDO } from "../lunora/_generated/shardRegistry.js";\n',
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });

                expect(result).toMatchObject({ code: 2, error: expect.stringMatching(/LUNORA_RELAY_SECRET/u) });
                expect(calls).toHaveLength(0);
            });

            // celld cannot see a secret manager the app reads at runtime, so a key only `.dev.vars` names is the app's call.
            it("ships a celld deploy whose app-only .dev.vars secret is not in the vars, and names it", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), CELLD_WRANGLER, "utf8");
                writeFileSync(join(workdir, ".dev.vars"), "OPENAI_API_KEY=sk-local\n", "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger, warns } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });

                expect(result.code).toBe(0);
                expect(warns.some((message) => message.includes("not set in the wrangler vars: OPENAI_API_KEY"))).toBe(true);
            });

            it("ships a celld-target app with `celld deploy` on the projected config", async () => {
                expect.assertions(5);

                writeFileSync(join(workdir, "wrangler.jsonc"), CELLD_WRANGLER, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger, warns } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });

                expect(result.code).toBe(0);
                expect(calls.map((call) => [call.descriptor.command, ...call.descriptor.args])).toStrictEqual([
                    ["celld", "deploy", join(workdir, ".celld.wrangler.json")],
                ]);

                const projected = JSON.parse(readFileSync(join(workdir, ".celld.wrangler.json"), "utf8")) as Record<string, unknown>;

                expect(projected["observability"]).toBeUndefined();
                expect(projected["durable_objects"]).toBeDefined();
                expect(warns.some((message) => message.includes("observability"))).toBe(true);
            });

            it("links and probes the https URL another host's deploy printed", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), CELLD_WRANGLER, "utf8");

                const { spawner } = deployingSpawner("deployed lunora-app\n  https://app.cells.example.net\n");
                const { logger } = silentLogger();
                const healthFetch = vi.fn<HealthFetch>(async () => {
                    return { headers: new Headers(), ok: true, status: 200 };
                });
                const result = await runDeployCommand({
                    cwd: workdir,
                    healthCheck: true,
                    healthFetch,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });
                const link = JSON.parse(readFileSync(join(workdir, ".lunora", "project.json"), "utf8")) as { workerUrl?: string };

                expect(result.code).toBe(0);
                expect(result.deployment?.url).toBe("https://app.cells.example.net");
                expect(link.workerUrl).toBe("https://app.cells.example.net");
                expect(healthFetch.mock.calls.map(([url]) => url)).toStrictEqual(["https://app.cells.example.net/_lunora/health/ready"]);
            });

            it("dry-runs celld with `celld deploy --dry-run`", async () => {
                expect.assertions(1);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                await runDeployCommand({
                    cwd: workdir,
                    dryRun: true,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });

                expect(calls.at(-1)?.descriptor.args.at(-1)).toBe("--dry-run");
            });

            // The refusal lives in the driver's argv builder, which runs before
            // the projection is written: a refused deploy changes nothing.
            it("refuses a celld deploy when the toolchain is missing, before the pipeline writes anything", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: () => Promise.resolve({ errors: ["celld is not on PATH"], warnings: [] }),
                });

                // A missing tool is the machine, not a bad flag: EXIT_CODE.MISSING_DEPENDENCY.
                expect(result).toMatchObject({ code: 9, error: "celld is not on PATH" });
                expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toBe(VALID_WRANGLER);
                expect(existsSync(join(workdir, ".celld.wrangler.json"))).toBe(false);
                expect(calls).toHaveLength(0);
            });

            // The real probe with `celld` and `esbuild` on PATH and no CELLD_BUCKET: only what the run is asked to do decides.
            const probeWithoutBucket: typeof probeCelldToolchain = (probe) =>
                probeCelldToolchain({ ...probe, env: {}, run: () => Promise.resolve({ code: 0, stdout: "99.0.0" }) });

            it("prepares a celld app with CELLD_BUCKET unset, and refuses the deploy", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), CELLD_WRANGLER, "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();
                const prepared = await runPreDeployPipeline({ celldToolchain: probeWithoutBucket, cwd: workdir, logger, spawner, target: "celld" }, "prepare");
                const deployed = await runDeployCommand({
                    celldToolchain: probeWithoutBucket,
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                });

                expect(prepared.error).toBeUndefined();
                expect(deployed).toMatchObject({ code: EXIT_CODE.MISSING_DEPENDENCY, error: expect.stringMatching(/CELLD_BUCKET/u) });
            });

            it("refuses --preview for celld before the pipeline writes anything", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    preview: true,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });

                expect(result).toMatchObject({ code: 2, error: expect.stringMatching(/--preview is not supported/u) });
                // Refused before provisioning, so the committed config is untouched —
                // not merely the projection left unwritten.
                expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toBe(VALID_WRANGLER);
                expect(existsSync(join(workdir, ".celld.wrangler.json"))).toBe(false);
                expect(calls).toHaveLength(0);
            });
        });

        describe("services", () => {
            const declareParser = (): void => {
                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(join(workdir, "lunora.config.ts"), `export default { services: { parser: { dir: "./services/parser" } } };\n`, "utf8");
                mkdirSync(join(workdir, "services", "parser"), { recursive: true });
                writeFileSync(join(workdir, "services", "parser", "wrangler.jsonc"), `{ "name": "parser", "main": "src/index.ts" }\n`, "utf8");
            };

            it("deploys each service before the app, passing --env and --dry-run through", async () => {
                expect.assertions(4);

                declareParser();
                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("production"), "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, dryRun: true, env: "production", logger, secretLister: noRemoteSecrets, spawner });

                expect(result.code).toBe(0);
                // An explicit --config: discovery would walk up to the app's config.
                expect(calls[0]?.descriptor.args.join(" ")).toContain(
                    `wrangler deploy --config ${join(workdir, "services", "parser", "wrangler.jsonc")} --env production --dry-run`,
                );
                expect(calls.at(-1)?.descriptor.args.join(" ")).not.toContain("services/parser");
                // From the service's folder, so its own build command runs there.
                expect(calls[0]?.descriptor.cwd).toBe(join(workdir, "services", "parser"));
            });

            it("leaves wrangler.jsonc and package.json as they were after a dry run", async () => {
                expect.assertions(2);

                declareParser();
                writeFileSync(join(workdir, "package.json"), `{ "name": "app" }\n`, "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                await runDeployCommand({ cwd: workdir, dryRun: true, logger, secretLister: noRemoteSecrets, spawner });

                expect(readFileSync(join(workdir, "package.json"), "utf8")).toBe(`{ "name": "app" }\n`);
                expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toBe(VALID_WRANGLER);
            });

            it("deploys each service through celld's own deploy, from a projection of the service's config", async () => {
                expect.assertions(3);

                declareParser();
                writeFileSync(
                    join(workdir, "services", "parser", "wrangler.jsonc"),
                    `{ "name": "parser", "main": "src/index.ts", "workers_dev": false }\n`,
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();
                const result = await runDeployCommand({
                    cwd: workdir,
                    dryRun: true,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    target: "celld",
                    celldToolchain: celldReady,
                });
                const projection = join(workdir, "services", "parser", ".celld.wrangler.json");

                expect(result.code).toBe(0);
                expect([calls[0]?.descriptor.command, ...(calls[0]?.descriptor.args ?? [])]).toStrictEqual(["celld", "deploy", projection, "--dry-run"]);
                // celld refuses `workers_dev`, which a service bound by the app usually sets.
                expect(JSON.parse(readFileSync(projection, "utf8"))).toStrictEqual({ main: "src/index.ts", name: "parser" });
            });

            it("stops before the app when a service fails", async () => {
                expect.assertions(1);

                declareParser();

                const failing: Spawner = async () => {
                    return { code: 1 };
                };
                const { logger } = silentLogger();
                const failed = await runDeployCommand({ cwd: workdir, dryRun: true, logger, secretLister: noRemoteSecrets, spawner: failing });

                expect(failed.error).toMatch(
                    /^service parser \(parser\): .*wrangler deploy --config \S+services\/parser\/wrangler\.jsonc --dry-run exited 1 — stopping before the app$/u,
                );
            });

            it.each([
                ["--skip-services", { skipServices: true }, "--skip-services"],
                ["--temporary", { temporary: true }, "--temporary deploys the app to a throwaway account"],
                ["an isolated preview", { isolatedPreview: true }, "a preview never deploys services: they are production's Workers"],
            ] as const)("deploys no service on %s, and says why", async (_label, extra, reason) => {
                expect.assertions(2);

                declareParser();

                const { calls, spawner } = createRecordingSpawner();
                const { logger, warns } = silentLogger();

                await runDeployCommand({ cwd: workdir, dryRun: true, logger, secretLister: noRemoteSecrets, spawner, ...extra });

                expect(calls.some((call) => call.descriptor.args.join(" ").includes("services/parser"))).toBe(false);
                expect(warns).toContainEqual(expect.stringContaining(`services not deployed (${reason})`));
            });

            describe("binding checks and Hyperdrive provisioning", () => {
                const parserConfig = (): string => join(workdir, "services", "parser", "wrangler.jsonc");

                afterEach(() => {
                    vi.unstubAllEnvs();
                    vi.unstubAllGlobals();
                });

                it("refuses a service whose D1 binding still has its placeholder, before any service or the app is deployed", async () => {
                    expect.assertions(2);

                    declareParser();
                    writeFileSync(
                        parserConfig(),
                        JSON.stringify({
                            d1_databases: [{ binding: "DB", database_id: D1_PLACEHOLDER_ID, database_name: "parser" }],
                            main: "src/index.ts",
                            name: "parser",
                        }),
                        "utf8",
                    );

                    const { calls, spawner } = createRecordingSpawner();
                    const { logger } = silentLogger();
                    const result = await runDeployCommand({ cwd: workdir, dryRun: true, logger, secretLister: noRemoteSecrets, spawner });

                    expect(result.error).toContain('service parser (parser): deploy blocked: the "DB" D1 binding has a placeholder database_id');
                    expect(calls).toHaveLength(0);
                });

                it("creates a service's Hyperdrive config and writes its id into the service's config before that service deploys", async () => {
                    expect.assertions(2);

                    declareParser();
                    writeFileSync(
                        parserConfig(),
                        JSON.stringify({ hyperdrive: [{ binding: "HYPERDRIVE", id: HYPERDRIVE_PLACEHOLDER_ID }], main: "src/index.ts", name: "parser" }),
                        "utf8",
                    );
                    vi.stubEnv("LUNORA_HYPERDRIVE_URL", "postgres://u:p@h/db");
                    vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                    const fetchStub = vi.fn<typeof globalThis.fetch>(async (_url, init) =>
                        Response.json({ errors: [], result: init?.method === "POST" ? { id: "created-id" } : [], success: true }),
                    );

                    vi.stubGlobal("fetch", fetchStub);

                    // The app's own deploy fails after the service's, so the run stops there and the service's spawn is all that is read.
                    const idAtServiceDeploy: unknown[] = [];
                    const spawner: Spawner = async (descriptor) => {
                        if (descriptor.args.join(" ").includes("services/parser")) {
                            idAtServiceDeploy.push((parseJsonc(readFileSync(parserConfig(), "utf8")) as { hyperdrive: { id: string }[] }).hyperdrive[0]?.id);

                            return { code: 0 };
                        }

                        return { code: 1 };
                    };
                    const { logger } = silentLogger();

                    await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner });

                    expect(idAtServiceDeploy).toStrictEqual(["created-id"]);
                    expect(fetchStub.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
                });

                it("stops before any service deploys when a service's Hyperdrive binding has no connection string", async () => {
                    expect.assertions(3);

                    declareParser();
                    writeFileSync(
                        parserConfig(),
                        JSON.stringify({ hyperdrive: [{ binding: "HYPERDRIVE", id: HYPERDRIVE_PLACEHOLDER_ID }], main: "src/index.ts", name: "parser" }),
                        "utf8",
                    );
                    vi.stubEnv("LUNORA_HYPERDRIVE_URL", "");
                    vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
                    vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>());

                    const { calls, spawner } = createRecordingSpawner();
                    const { errors, logger } = silentLogger();
                    const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner });

                    expect(result.error).toContain("service parser (parser): deploy blocked");
                    expect(errors.join(" ")).toContain("LUNORA_HYPERDRIVE_URL");
                    expect(calls).toHaveLength(0);
                });

                /** A prebuilt service: wrangler reads the copy its build left behind, through the redirect. */
                const writePrebuiltService = (generated: unknown): string => {
                    const redirectDir = join(workdir, "services", "parser", ".wrangler", "deploy");

                    mkdirSync(redirectDir, { recursive: true });
                    writeFileSync(join(redirectDir, "config.json"), JSON.stringify({ configPath: "../../generated.wrangler.json" }), "utf8");

                    const generatedPath = join(workdir, "services", "parser", "generated.wrangler.json");

                    writeFileSync(generatedPath, JSON.stringify(generated), "utf8");

                    return generatedPath;
                };

                it("refuses a prebuilt service whose generated config still has a D1 placeholder the source has resolved, before any service or the app is deployed", async () => {
                    expect.assertions(2);

                    declareParser();
                    writeFileSync(
                        parserConfig(),
                        JSON.stringify({
                            d1_databases: [{ binding: "DB", database_id: "resolved-id", database_name: "parser" }],
                            main: "src/index.ts",
                            name: "parser",
                        }),
                        "utf8",
                    );
                    writePrebuiltService({
                        d1_databases: [{ binding: "DB", database_id: D1_PLACEHOLDER_ID, database_name: "parser" }],
                        main: "src/index.ts",
                        name: "parser",
                    });

                    const { calls, spawner } = createRecordingSpawner();
                    const { logger } = silentLogger();
                    const result = await runDeployCommand({
                        cwd: workdir,
                        dryRun: true,
                        frameworkBuild: false,
                        logger,
                        secretLister: noRemoteSecrets,
                        spawner,
                    });

                    expect(result.error).toContain('service parser (parser): deploy blocked: the "DB" D1 binding has a placeholder database_id');
                    expect(calls).toHaveLength(0);
                });

                it("writes the Hyperdrive id a prebuilt service's generated config needs into that config, before the service deploys", async () => {
                    expect.assertions(2);

                    declareParser();
                    writeFileSync(
                        parserConfig(),
                        JSON.stringify({ hyperdrive: [{ binding: "HYPERDRIVE", id: "resolved-id" }], main: "src/index.ts", name: "parser" }),
                        "utf8",
                    );

                    const generatedPath = writePrebuiltService({
                        hyperdrive: [{ binding: "HYPERDRIVE", id: HYPERDRIVE_PLACEHOLDER_ID }],
                        main: "src/index.ts",
                        name: "parser",
                    });

                    vi.stubEnv("LUNORA_HYPERDRIVE_URL", "postgres://u:p@h/db");
                    vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                    const fetchStub = vi.fn<typeof globalThis.fetch>(async (_url, init) =>
                        Response.json({ errors: [], result: init?.method === "POST" ? { id: "created-id" } : [], success: true }),
                    );

                    vi.stubGlobal("fetch", fetchStub);

                    // The app's own deploy fails after the service's, so the run stops there and the service's spawn is all that is read.
                    const idAtServiceDeploy: unknown[] = [];
                    const spawner: Spawner = async (descriptor) => {
                        if (descriptor.args.join(" ").includes("services/parser")) {
                            idAtServiceDeploy.push((parseJsonc(readFileSync(generatedPath, "utf8")) as { hyperdrive: { id: string }[] }).hyperdrive[0]?.id);

                            return { code: 0 };
                        }

                        return { code: 1 };
                    };
                    const { logger } = silentLogger();

                    await runDeployCommand({ cwd: workdir, frameworkBuild: false, logger, secretLister: noRemoteSecrets, spawner });

                    expect(idAtServiceDeploy).toStrictEqual(["created-id"]);
                    expect(fetchStub.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
                });

                it("refuses a prebuilt service's Hyperdrive placeholder under --env, since that build's environment is unknown", async () => {
                    expect.assertions(2);

                    declareParser();
                    writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("production"), "utf8");
                    writeFileSync(
                        parserConfig(),
                        JSON.stringify({ hyperdrive: [{ binding: "HYPERDRIVE", id: "resolved-id" }], main: "src/index.ts", name: "parser" }),
                        "utf8",
                    );
                    writePrebuiltService({ hyperdrive: [{ binding: "HYPERDRIVE", id: HYPERDRIVE_PLACEHOLDER_ID }], main: "src/index.ts", name: "parser" });

                    const { calls, spawner } = createRecordingSpawner();
                    const { logger } = silentLogger();
                    const result = await runDeployCommand({
                        cwd: workdir,
                        dryRun: true,
                        env: "production",
                        frameworkBuild: false,
                        logger,
                        secretLister: noRemoteSecrets,
                        spawner,
                    });

                    expect(result.error).toContain("was not built for --env production");
                    expect(calls).toHaveLength(0);
                });

                it("writes the ids a prebuilt service's generated config got into its source too, so a later source deploy needs no credentials", async () => {
                    expect.assertions(2);

                    declareParser();
                    writeFileSync(
                        parserConfig(),
                        JSON.stringify({ hyperdrive: [{ binding: "HYPERDRIVE", id: HYPERDRIVE_PLACEHOLDER_ID }], main: "src/index.ts", name: "parser" }),
                        "utf8",
                    );
                    writePrebuiltService({ hyperdrive: [{ binding: "HYPERDRIVE", id: HYPERDRIVE_PLACEHOLDER_ID }], main: "src/index.ts", name: "parser" });
                    vi.stubEnv("LUNORA_HYPERDRIVE_URL", "postgres://u:p@h/db");
                    vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
                    vi.stubGlobal(
                        "fetch",
                        vi.fn<typeof globalThis.fetch>(async (_url, init) =>
                            Response.json({ errors: [], result: init?.method === "POST" ? { id: "created-id" } : [], success: true }),
                        ),
                    );

                    const { spawner } = createRecordingSpawner();
                    const { logger } = silentLogger();

                    await runDeployCommand({ cwd: workdir, frameworkBuild: false, logger, secretLister: noRemoteSecrets, spawner });

                    // A later deploy reads the source, with no credentials: its placeholder is already the created id.
                    vi.stubEnv("LUNORA_HYPERDRIVE_URL", "");
                    vi.stubEnv("CLOUDFLARE_API_TOKEN", "");
                    const later = createRecordingSpawner();
                    const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner: later.spawner });

                    expect(result.error ?? "").not.toContain("deploy blocked");
                    expect(later.calls.some((call) => call.descriptor.args.join(" ").includes("services/parser"))).toBe(true);
                });

                it("creates a later service's Hyperdrive config only after the first service has deployed, so a failed first deploy leaves it none", async () => {
                    expect.assertions(2);

                    declareParser();
                    writeFileSync(
                        join(workdir, "lunora.config.ts"),
                        `export default { services: { parser: { dir: "./services/parser" }, other: { dir: "./services/other" } } };\n`,
                        "utf8",
                    );
                    mkdirSync(join(workdir, "services", "other"), { recursive: true });
                    writeFileSync(
                        join(workdir, "services", "other", "wrangler.jsonc"),
                        JSON.stringify({ hyperdrive: [{ binding: "HYPERDRIVE", id: HYPERDRIVE_PLACEHOLDER_ID }], main: "src/index.ts", name: "other" }),
                        "utf8",
                    );
                    writeFileSync(
                        parserConfig(),
                        JSON.stringify({ hyperdrive: [{ binding: "HYPERDRIVE", id: HYPERDRIVE_PLACEHOLDER_ID }], main: "src/index.ts", name: "parser" }),
                        "utf8",
                    );
                    vi.stubEnv("LUNORA_HYPERDRIVE_URL", "postgres://u:p@h/db");
                    vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                    const fetchStub = vi.fn<typeof globalThis.fetch>(async (_url, init) =>
                        Response.json({ errors: [], result: init?.method === "POST" ? { id: "created-id" } : [], success: true }),
                    );

                    vi.stubGlobal("fetch", fetchStub);

                    // Services deploy in name order, so `other` goes first and its deploy fails: `parser` must never have been created.
                    const spawner: Spawner = async (descriptor) => {
                        return { code: descriptor.args.join(" ").includes("services/other") ? 1 : 0 };
                    };
                    const { logger } = silentLogger();

                    await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner });

                    const created = fetchStub.mock.calls
                        .filter(([, init]) => init?.method === "POST")
                        .map(([, init]) => (JSON.parse(init?.body as string) as { name: string }).name);

                    expect(created).toStrictEqual(["other-hyperdrive"]);
                    expect(created.some((name) => name.includes("parser"))).toBe(false);
                });
            });
        });

        it("--dry-run leaves the committed wrangler.jsonc byte-identical", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, dryRun: true, logger, secretLister: noRemoteSecrets, spawner });

            expect(result.code).toBe(0);
            // A dry run answers "would this deploy?" — it must not edit a
            // hand-maintained, committed config to get there.
            expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toBe(VALID_WRANGLER);
        });

        describe("cloudflare cli config", () => {
            beforeEach(() => {
                vi.stubEnv(CLOUDFLARE_CLI_CONFIG_WARNING_ENV, "");
            });

            afterEach(() => {
                vi.unstubAllEnvs();
            });

            it("warns about a cloudflare.config.ts before spawning wrangler, and still deploys", async () => {
                expect.assertions(5);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(join(workdir, "cloudflare.config.ts"), "export default {};\n", "utf8");

                const { logger, warns } = silentLogger();
                const recording = createRecordingSpawner();
                let warnedBeforeSpawn = false;
                const spawner: Spawner = (descriptor) => {
                    warnedBeforeSpawn = warns.some((message) => message.includes("cloudflare.config.ts"));

                    return recording.spawner(descriptor);
                };

                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner });
                const cfWarnings = warns.filter((message) => message.includes("cloudflare.config.ts"));

                expect(result.code).toBe(0);
                expect(recording.calls).toHaveLength(1);
                expect(warnedBeforeSpawn).toBe(true);
                expect(cfWarnings).toHaveLength(1);
                expect(cfWarnings[0]).toContain("https://github.com/anolilab/lunora/issues/964");
            });

            it("stays quiet without one", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger, warns } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner });

                expect(result.code).toBe(0);
                expect(warns.some((message) => message.includes("cloudflare.config"))).toBe(false);
            });
        });

        describe("durable object class budget", () => {
            afterEach(() => {
                vi.unstubAllEnvs();
                vi.unstubAllGlobals();
            });

            it("warns when the account is near its class cap, and still deploys", async () => {
                expect.assertions(3);

                // Plan 462: wrangler's own error at the cap does not name the
                // limit, so the deploy says it first — without blocking.
                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
                vi.stubGlobal(
                    "fetch",
                    vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: [], result_info: { total_count: 495 }, success: true })),
                );

                const { logger, warns } = silentLogger();
                const recording = createRecordingSpawner();
                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner: recording.spawner });

                expect(result.code).toBe(0);
                expect(recording.calls).toHaveLength(1);
                expect(warns.some((message) => message.includes("495 of 500 Durable Object classes"))).toBe(true);
            });
        });

        describe("hyperdrive config", () => {
            const withPlaceholder = (extra: Record<string, unknown> = {}): void => {
                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    JSON.stringify({
                        ...(JSON.parse(VALID_WRANGLER) as Record<string, unknown>),
                        hyperdrive: [{ binding: "HYPERDRIVE", id: "<replace-with-hyperdrive-create-id>" }],
                        ...extra,
                    }),
                    "utf8",
                );
            };
            const hyperdriveApi = () => {
                const posts: string[] = [];
                const fetchStub = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
                    if (init?.method === "POST") {
                        posts.push(init.body as string);
                    }

                    return Response.json({ errors: [], result: init?.method === "POST" ? { id: "created-id" } : [], success: true });
                });

                return { fetchStub, posts };
            };

            afterEach(() => {
                vi.unstubAllEnvs();
                vi.unstubAllGlobals();
            });

            it("creates the config only once nothing else can refuse the deploy, and before wrangler runs", async () => {
                expect.assertions(4);

                withPlaceholder();
                vi.stubEnv("LUNORA_HYPERDRIVE_URL", "postgres://u:p@h/db");
                vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                const { fetchStub, posts } = hyperdriveApi();

                vi.stubGlobal("fetch", fetchStub);

                const recording = createRecordingSpawner();
                const result = await runDeployCommand({
                    cwd: workdir,
                    logger: silentLogger().logger,
                    secretLister: noRemoteSecrets,
                    spawner: recording.spawner,
                });

                expect(result.code).toBe(0);
                expect(posts).toHaveLength(1);
                expect(recording.calls).toHaveLength(1);
                expect((parseJsonc(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")) as { hyperdrive: { id: string }[] }).hyperdrive[0]?.id).toBe(
                    "created-id",
                );
            });

            it("stops a real deploy at the pre-deploy checks, before anything is built or shipped, when the connection string is missing", async () => {
                expect.assertions(4);

                withPlaceholder();
                vi.stubEnv("LUNORA_HYPERDRIVE_URL", "");
                vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                const { fetchStub } = hyperdriveApi();

                vi.stubGlobal("fetch", fetchStub);

                const recording = createRecordingSpawner();
                const { errors, logger, warns } = silentLogger();
                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner: recording.spawner });

                expect(result.error).toContain("deploy blocked");
                expect(errors.join(" ")).toContain("LUNORA_HYPERDRIVE_URL");
                expect(recording.calls).toHaveLength(0);
                // Stopped by the early check itself, not left to the last step after a "dry run" warning.
                expect(warns.join(" ")).not.toContain("dry run");
            });

            it("creates nothing when a later precheck refuses the deploy", async () => {
                expect.assertions(3);

                // A D1 binding still carrying its placeholder id stops the deploy in the pre-deploy checks.
                withPlaceholder({ d1_databases: [{ binding: "DB", database_id: "<replace-with-d1-create-id>", database_name: "x" }] });
                vi.stubEnv("LUNORA_HYPERDRIVE_URL", "postgres://u:p@h/db");
                vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                const { fetchStub, posts } = hyperdriveApi();

                vi.stubGlobal("fetch", fetchStub);

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger: silentLogger().logger,
                    secretLister: noRemoteSecrets,
                    spawner: createRecordingSpawner().spawner,
                });

                expect(result.code).not.toBe(0);
                expect(posts).toStrictEqual([]);
                expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toContain("<replace-with-hyperdrive-create-id>");
            });
        });

        describe("artifacts namespace jurisdiction", () => {
            /** `VALID_WRANGLER` binding one Artifacts namespace, over the fixture schema pinned to `eu`. */
            const seedPinnedArtifacts = (): void => {
                const wrangler = JSON.parse(VALID_WRANGLER) as Record<string, unknown>;
                const schemaPath = join(workdir, "lunora", "schema.ts");

                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    JSON.stringify({ ...wrangler, artifacts: [{ binding: "ARTIFACTS", namespace: "repos" }] }),
                    "utf8",
                );
                writeFileSync(schemaPath, readFileSync(schemaPath, "utf8").replace(/\}\);\s*$/u, '}).jurisdiction("eu");\n'), "utf8");
            };

            afterEach(() => {
                vi.unstubAllEnvs();
                vi.unstubAllGlobals();
            });

            it("stops before wrangler when a bound namespace is outside the schema's jurisdiction", async () => {
                expect.assertions(4);

                seedPinnedArtifacts();
                vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
                // The class-budget lookup gets the same body, finds no count and stays silent.
                vi.stubGlobal(
                    "fetch",
                    vi.fn<typeof globalThis.fetch>(async () => Response.json({ result: { jurisdiction: "unrestricted", namespace: "repos" }, success: true })),
                );

                const { errors, logger } = silentLogger();
                const recording = createRecordingSpawner();
                const result = await runDeployCommand({ cwd: workdir, dryRun: true, logger, secretLister: noRemoteSecrets, spawner: recording.spawner });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(result.error).toContain('Artifacts namespace "repos" (binding ARTIFACTS) is in the "unrestricted" jurisdiction');
                // Pretty mode prints no returned error, so the refusal must reach the logger.
                expect(errors.some((message) => message.includes('Artifacts namespace "repos" (binding ARTIFACTS)'))).toBe(true);
                expect(recording.calls).toHaveLength(0);
            });

            /** A fetch where the namespace is absent until a POST creates it; `posts` records the creations. */
            const absentUntilCreated = () => {
                const posts: string[] = [];
                const fetchStub = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
                    if (init?.method === "POST") {
                        posts.push(init.body as string);

                        return Response.json({ result: { jurisdiction: "eu", namespace: "repos" }, success: true });
                    }

                    return posts.length > 0
                        ? Response.json({ result: { jurisdiction: "eu", namespace: "repos" }, success: true })
                        : Response.json({ errors: [{ code: 404, message: "not found" }], success: false }, { status: 404 });
                });

                return { fetchStub, posts };
            };

            it("creates a missing pinned namespace once, even when two bindings name it", async () => {
                expect.assertions(3);

                seedPinnedArtifacts();
                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    JSON.stringify({
                        ...(JSON.parse(VALID_WRANGLER) as Record<string, unknown>),
                        artifacts: [
                            { binding: "ARTIFACTS", namespace: "repos" },
                            { binding: "MIRROR", namespace: "repos" },
                        ],
                    }),
                    "utf8",
                );
                vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                const { fetchStub, posts } = absentUntilCreated();

                vi.stubGlobal("fetch", fetchStub);

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger: silentLogger().logger,
                    secretLister: noRemoteSecrets,
                    spawner: createRecordingSpawner().spawner,
                });

                expect(result.code).toBe(0);
                expect(posts).toHaveLength(1);
                expect(JSON.parse(posts[0] ?? "{}")).toStrictEqual({ jurisdiction: "eu", namespace: "repos" });
            });

            it("makes no lookup on a --temporary deploy, whose Worker goes to a throwaway account, and warns instead of stopping", async () => {
                expect.assertions(4);

                seedPinnedArtifacts();
                vi.stubEnv("CLOUDFLARE_API_TOKEN", "");

                const { fetchStub, posts } = absentUntilCreated();

                vi.stubGlobal("fetch", fetchStub);

                const { logger, warns } = silentLogger();
                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner: createRecordingSpawner().spawner,
                    temporary: true,
                });

                expect(posts).toStrictEqual([]);
                expect(fetchStub).not.toHaveBeenCalled();
                expect(result.error).toBeUndefined();
                expect(warns.some((message) => message.includes("--temporary deploys to a throwaway account") && message.includes('"repos"'))).toBe(true);
            });

            it("creates nothing on a dry run, and lets it pass since a real deploy would create the namespace", async () => {
                expect.assertions(3);

                seedPinnedArtifacts();
                vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                const { fetchStub, posts } = absentUntilCreated();

                vi.stubGlobal("fetch", fetchStub);

                const { infos, logger } = silentLogger();
                const result = await runDeployCommand({
                    cwd: workdir,
                    dryRun: true,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner: createRecordingSpawner().spawner,
                });

                expect(posts).toStrictEqual([]);
                expect(result.error).toBeUndefined();
                // Said, so the operator learns from the dry run that a real deploy will create it.
                expect(
                    infos.some((message) => message.includes('Artifacts namespace "repos" (binding ARTIFACTS) does not exist yet; it will be created')),
                ).toBe(true);
            });

            it("lets a dry run through with a warning when there is no API token to check the namespace with, so a build needs none", async () => {
                expect.assertions(4);

                seedPinnedArtifacts();
                vi.stubEnv("CLOUDFLARE_API_TOKEN", "");

                const { errors, logger, warns } = silentLogger();
                const result = await runDeployCommand({
                    cwd: workdir,
                    dryRun: true,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner: createRecordingSpawner().spawner,
                });

                expect(result.error).toBeUndefined();
                expect(errors).toStrictEqual([]);
                expect(warns.some((message) => message.includes("dry run:") && message.includes("A real deploy stops here"))).toBe(true);
                // Says what to set, not only that the real deploy will stop.
                expect(warns.some((message) => message.includes("CLOUDFLARE_API_TOKEN"))).toBe(true);
            });

            it("stops before wrangler when there is no API token to check the namespace with", async () => {
                expect.assertions(4);

                seedPinnedArtifacts();
                vi.stubEnv("CLOUDFLARE_API_TOKEN", "");

                const { errors, logger } = silentLogger();
                const recording = createRecordingSpawner();
                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner: recording.spawner });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(result.error).toContain("The deploy stops until it can be checked");
                expect(errors.some((message) => message.includes('the jurisdiction of Artifacts namespace "repos" (binding ARTIFACTS) was not checked'))).toBe(
                    true,
                );
                expect(recording.calls).toHaveLength(0);
            });
        });

        it("runs codegen, validates wrangler, then spawns `pnpm exec wrangler deploy`", async () => {
            expect.assertions(5);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            expect(result.code).toBe(0);
            expect(result.validation.problems).toEqual([]);
            expect(calls).toHaveLength(1);

            const args = calls[0]?.descriptor.args.join(" ") ?? "";

            expect(args).toContain("wrangler");
            expect(args).toContain("deploy");
        });

        it("refuses --preview on Cloudflare before anything is written: a version would share production's Durable Objects and D1", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, preview: true, spawner });

            expect(result).toMatchObject({ code: 2, error: expect.stringMatching(/--preview is not supported.*lunora preview deploy <name>/u) });
            expect(calls).toHaveLength(0);
            expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toBe(VALID_WRANGLER);
        });

        it("skipCodegen (the --prebuilt path) deploys without running codegen", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            // Remove the schema so codegen would fail if it ran — skipCodegen must bypass it.
            rmSync(join(workdir, "lunora"), { force: true, recursive: true });

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, skipCodegen: true, spawner });

            expect(result.code).toBe(0);
            expect(calls).toHaveLength(1);
        });

        it("blocks the deploy when containers build from a Dockerfile but Docker is unavailable", async () => {
            expect.assertions(3);

            const wranglerWithContainer = VALID_WRANGLER.replace(
                '"durable_objects":',
                `"containers": [{ "class_name": "TranscoderContainer", "image": "./containers/transcoder/Dockerfile", "max_instances": 2 }],
    "durable_objects":`,
            );

            writeFileSync(join(workdir, "wrangler.jsonc"), wranglerWithContainer, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, dockerAvailable: () => false, logger, spawner });

            expect(result.code).toBe(EXIT_CODE.MISSING_DEPENDENCY);
            expect(calls).toHaveLength(0);
            expect(errors.join(" ")).toContain("no Docker-compatible engine");
        });

        it("does not require Docker when the container image is a registry reference", async () => {
            expect.assertions(1);

            const wranglerWithRegistryContainer = VALID_WRANGLER.replace(
                '"durable_objects":',
                `"observability": { "enabled": true },
    "containers": [{ "class_name": "TranscoderContainer", "image": "docker.io/acme/transcoder:1.4", "max_instances": 2 }],
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO", "TranscoderContainer"] }],
    "durable_objects": {
        "bindings": [
            { "name": "SHARD", "class_name": "ShardDO" },
            { "name": "CONTAINER_TRANSCODER", "class_name": "TranscoderContainer" }
        ]
    },
    "unused_durable_objects":`,
            );

            writeFileSync(join(workdir, "wrangler.jsonc"), wranglerWithRegistryContainer, "utf8");

            const { spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, dockerAvailable: () => false, logger, spawner });

            expect(result.code).toBe(0);
        });

        it("builds + pushes a Railpack { build } container before wrangler deploy", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(
                join(workdir, "lunora", "containers.ts"),
                `import { defineContainer } from "@lunora/container";
export const worker = defineContainer({ image: { build: "./services/worker" } });
`,
                "utf8",
            );
            mkdirSync(join(workdir, "services", "worker"), { recursive: true });

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                dockerAvailable: () => true,
                logger,
                railpackAvailable: () => true,
                spawner,
            });

            expect(result.code).toBe(0);
            // railpack build → wrangler containers push → wrangler deploy.
            expect(calls.map((call) => call.descriptor.command)).toStrictEqual(["railpack", "pnpm", "pnpm"]);
            expect(calls[0]?.descriptor.args).toStrictEqual(["build", "./services/worker", "--name", "lunora-worker:build"]);
        });

        it("--dry-run neither builds nor pushes a container image", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(
                join(workdir, "lunora", "containers.ts"),
                `import { defineContainer } from "@lunora/container";
export const worker = defineContainer({ image: { build: "./services/worker" } });
`,
                "utf8",
            );
            mkdirSync(join(workdir, "services", "worker"), { recursive: true });

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({
                cwd: workdir,
                dryRun: true,
                secretLister: noRemoteSecrets,
                dockerAvailable: () => true,
                logger,
                railpackAvailable: () => true,
                spawner,
            });

            expect(result.code).toBe(0);
            // `wrangler containers push` uploads to the Cloudflare Registry — a
            // dry run must reach neither it nor the railpack build.
            expect(
                calls.map((call) => call.descriptor.args.join(" ")).filter((line) => line.includes("containers push") || line.startsWith("build ")),
            ).toStrictEqual([]);
        });

        it("blocks the deploy when a { build } container needs Railpack but it is unavailable", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(
                join(workdir, "lunora", "containers.ts"),
                `import { defineContainer } from "@lunora/container";
export const worker = defineContainer({ image: { build: "./services/worker" } });
`,
                "utf8",
            );
            mkdirSync(join(workdir, "services", "worker"), { recursive: true });

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                dockerAvailable: () => true,
                logger,
                railpackAvailable: () => false,
                spawner,
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
        });

        it("blocks deploy when a Railpack build directory is missing", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(
                join(workdir, "lunora", "containers.ts"),
                `import { defineContainer } from "@lunora/container";
export const worker = defineContainer({ image: { build: "./services/worker" } });
`,
                "utf8",
            );
            // NOTE: ./services/worker is deliberately NOT created.

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                dockerAvailable: () => true,
                logger,
                railpackAvailable: () => true,
                spawner,
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(errors.join(" ")).toContain("build directory");
        });

        it("blocks deploy when a container's Dockerfile is missing", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(
                join(workdir, "lunora", "containers.ts"),
                `import { defineContainer } from "@lunora/container";
export const transcoder = defineContainer({ image: "./containers/transcoder" });
`,
                "utf8",
            );
            // NOTE: ./containers/transcoder/Dockerfile is deliberately NOT created.

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, dockerAvailable: () => true, logger, spawner });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(errors.join(" ")).toContain("Dockerfile");
        });

        it("blocks deploy when a durable_object container's named-image Dockerfile is missing", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(
                join(workdir, "lunora", "containers.ts"),
                `import { defineContainer } from "@lunora/container";
export const agentComputer = defineContainer({ schedulingPolicy: "durable_object", images: { base: "./container" } });
`,
                "utf8",
            );

            const { spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, dockerAvailable: () => true, logger, spawner });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(errors.join(" ")).toContain('`images["base"]` path');
        });

        it("bundles src/worker.ts as the deploy entry for class-B composition when present", async () => {
            expect.assertions(3);

            // Class-B (SvelteKit/Astro): the framework's CF adapter owns wrangler
            // `main`, so the composed worker lives at src/worker.ts and must be
            // passed positionally to override `main`.
            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            mkdirSync(join(workdir, "src"), { recursive: true });
            writeFileSync(join(workdir, "src", "worker.ts"), "export default { fetch() {} };\nexport const ShardDO = class {};", "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { infos, logger } = silentLogger();

            // The generated app defers its OpenAPI document, so the smoke check would boot a real `wrangler dev` on this stub entry.
            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, smokeLoad: false, spawner });

            expect(result.code).toBe(0);

            const args = calls[0]?.descriptor.args ?? [];

            expect(args).toContain("src/worker.ts");
            expect(infos.some((line) => line.includes("class-B composition"))).toBe(true);
        });

        it("runs the default pre-deploy smoke check through the launcher before it deploys", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { spawner } = createRecordingSpawner();
            const { logger } = silentLogger();
            // A lazy registry is the case the check exists for: its functions load on demand, so the check runs and asks for its Worker to be launched.
            mkdirSync(join(workdir, "src"), { recursive: true });
            writeFileSync(join(workdir, "src", "index.ts"), "export class ShardDO {}\nexport default { fetch() {} };\n", "utf8");
            const smokeLauncher = vi.fn<DevProcessSpawner>(() => {
                throw new Error("no wrangler in this test");
            });

            await runDeployCommand({ cwd: workdir, lazyFunctions: true, secretLister: noRemoteSecrets, logger, smokeLauncher, spawner });

            expect(smokeLauncher).toHaveBeenCalledWith(expect.any(String), expect.any(Array), expect.objectContaining({ cwd: workdir }));
        });

        it("does not add a positional entry when src/worker.ts is absent (class-A/C)", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            expect(result.code).toBe(0);
            // exec wrangler deploy — three args, no positional entry path
            expect(calls[0]?.descriptor.args).toStrictEqual(["exec", "wrangler", "deploy"]);
        });

        it("forwards --env to wrangler", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("production"), "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, env: "production", logger, spawner });

            const args = calls[0]?.descriptor.args ?? [];

            expect(args).toContain("--env");
            expect(args).toContain("production");
        });

        describe("env-scoped wrangler validation (CONFIG-02)", () => {
            it("blocks --env production when the SHARD binding exists only at the top level (env.production has none)", async () => {
                expect.assertions(3);

                // Top-level-only bindings, `env.production` declares nothing —
                // the exact shape a `deploy --env production` gate used to wave
                // through despite wrangler deploying with NO bindings at all for
                // that environment (durable_objects is non-inheritable).
                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-db-id-abc123" }],
    "env": { "production": {} }
}
`,
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, env: "production", logger, secretLister: noRemoteSecrets, spawner });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(result.error).toBe("wrangler validation failed");
                // Never reached the wrangler spawn.
                expect(calls).toHaveLength(0);
            });

            it("deploys once env.production repeats its own bindings", async () => {
                expect.assertions(1);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("production"), "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, env: "production", logger, secretLister: noRemoteSecrets, spawner });

                expect(result.code).toBe(0);
            });

            // `vars`, `d1_databases` and `containers` are all non-inheritable in
            // wrangler: `deploy --env <name>` uses the env block's value and
            // ignores the top level. The three read-only preflights used to read
            // the TOP LEVEL regardless of `--env`, so an env-scoped placeholder /
            // loopback origin shipped silently, and the reverse layout (real
            // values in the env block, dev values at the top) was falsely blocked.
            it("blocks a placeholder database_id declared only in env.production", async () => {
                expect.assertions(2);

                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO"] }],
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-db-id-abc123" }],
    "env": {
        "production": {
            "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
            "d1_databases": [{ "binding": "DB", "database_name": "x-prod", "database_id": "<replace-with-d1-create-id>" }]
        }
    }
}
`,
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                await runDeployCommand({ cwd: workdir, env: "production", logger, secretLister: noRemoteSecrets, spawner });

                expect(calls).toHaveLength(0);
                expect(errors.join(" ")).toContain("placeholder database_id");
            });

            it("blocks a localhost origin var declared only in env.production", async () => {
                expect.assertions(2);

                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO"] }],
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-db-id-abc123" }],
    "vars": { "LUNORA_ORIGIN_URL": "https://app.example.com" },
    "env": {
        "production": {
            "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
            "d1_databases": [{ "binding": "DB", "database_name": "x-prod", "database_id": "real-db-id-prod" }],
            "vars": { "LUNORA_ORIGIN_URL": "http://localhost:8787" }
        }
    }
}
`,
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                await runDeployCommand({ cwd: workdir, env: "production", logger, secretLister: noRemoteSecrets, spawner });

                expect(calls).toHaveLength(0);
                expect(errors.join(" ")).toContain("point at localhost");
            });

            it("blocks a localhost var the old name allowlist did not cover", async () => {
                expect.assertions(3);

                // The gate used to be a list of names (`LUNORA_ORIGIN_URL`, `AUTH_URL`).
                // Neither of these is on it, and both shipped a localhost default from a
                // registry item — so the check has to key on the VALUE being loopback,
                // not on recognising the variable.
                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO"] }],
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-db-id-abc123" }],
    "vars": {
        "APP_BASE_URL": "http://localhost:5173",
        "PUBLIC_STORAGE_BASE_URL": "http://127.0.0.1:8787",
        "SOME_FLAG": "on"
    }
}
`,
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner });
                const reported = errors.join(" ");

                expect(calls).toHaveLength(0);
                expect(reported).toContain("APP_BASE_URL, PUBLIC_STORAGE_BASE_URL");
                // A non-URL var is not an offender — the check must not flag every string.
                expect(reported).not.toContain("SOME_FLAG");
            });

            it("blocks a loopback address outside 127.0.0.1, and only a real one", async () => {
                expect.assertions(4);

                // The whole 127.0.0.0/8 block is loopback, so a deployed Worker cannot
                // reach 127.0.0.2 either — the gate keyed on the literal `127.0.0.1` and
                // let the rest of the range through. `127.example.com` is the other half
                // of the invariant: a dotted quad is an address, a "127."-prefixed NAME is
                // a routable host and blocking it would be a false alarm.
                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO"] }],
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-db-id-abc123" }],
    "vars": {
        "APP_BASE_URL": "http://127.0.0.2:8787",
        "SHORTHAND_URL": "http://127.1:8787",
        "NAMED_HOST_URL": "https://127.example.com"
    }
}
`,
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner });
                const reported = errors.join(" ");

                expect(calls).toHaveLength(0);
                expect(reported).toContain("APP_BASE_URL");
                // `new URL()` canonicalises 127.1 to 127.0.0.1, so the gate sees a quad.
                expect(reported).toContain("SHORTHAND_URL");
                expect(reported).not.toContain("NAMED_HOST_URL");
            });

            it("does not block on a localhost origin the deployed environment overrides", async () => {
                expect.assertions(1);

                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO"] }],
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-db-id-abc123" }],
    "vars": { "LUNORA_ORIGIN_URL": "http://localhost:8787" },
    "env": {
        "production": {
            "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }] },
            "d1_databases": [{ "binding": "DB", "database_name": "x-prod", "database_id": "real-db-id-prod" }],
            "vars": { "LUNORA_ORIGIN_URL": "https://app.example.com" }
        }
    }
}
`,
                    "utf8",
                );

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, env: "production", logger, secretLister: noRemoteSecrets, spawner });

                expect(result.code).toBe(0);
            });

            it("blocks the deploy when the entry does not export a declared class", async () => {
                expect.assertions(2);

                // wrangler refuses to bundle this Worker, so shipping it can only
                // fail — the validator now parses the entry rather than scanning
                // it, which is what makes the finding certain enough to block on
                // the one command that ships.
                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": { "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }, { "name": "SCHEDULER", "class_name": "SchedulerDO" }] },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO", "SchedulerDO"] }],
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-db-id-abc123" }]
}
`,
                    "utf8",
                );
                mkdirSync(join(workdir, "src"), { recursive: true });
                writeFileSync(join(workdir, "src", "index.ts"), "export const ShardDO = class {};\nexport default { fetch() {} };\n", "utf8");

                const { spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(errors.join("\n")).toContain("SchedulerDO");
            });

            it("blocks --env <name> that names no declared environment", async () => {
                expect.assertions(3);

                // No "env" block at all in the config.
                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, env: "canary", logger, secretLister: noRemoteSecrets, spawner });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(calls).toHaveLength(0);
                expect(errors.some((line) => line.includes("names no environment declared"))).toBe(true);
            });
        });

        it("forwards --temporary to wrangler", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner, temporary: true });

            const args = calls[0]?.descriptor.args ?? [];

            expect(args).toContain("--temporary");
        });

        it("omits --temporary by default", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            const args = calls[0]?.descriptor.args ?? [];

            expect(args).not.toContain("--temporary");
        });

        it("auto-provisions missing bindings from inference, then blocks on D1 placeholder", async () => {
            expect.assertions(5);

            // A worker entry that exports ShardDO triggers binding inference.
            // The simple fixture has .global() tables so reconcile will write the
            // DB binding with the placeholder database_id — which must then BLOCK
            // the deploy with a clear error.
            mkdirSync(join(workdir, "src", "server"), { recursive: true });
            writeFileSync(join(workdir, "src", "server", "index.ts"), "export const ShardDO = class {};\nexport default { fetch() {} };", "utf8");
            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                `{
    "name": "x",
    "main": "src/server/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"]
}`,
                "utf8",
            );

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            // Bindings were written into wrangler.jsonc by reconcile
            const written = readFileSync(join(workdir, "wrangler.jsonc"), "utf8");

            expect(written).toContain("ShardDO");
            expect(written).toContain('"DB"');

            // But deploy is blocked on the placeholder — wrangler is never spawned
            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(errors.some((line) => line.includes("placeholder database_id") || line.includes("wrangler d1 create"))).toBe(true);
        });

        // celld's D1 takes any id, so reconcile names the database after the worker and
        // the Cloudflare-only placeholder gate does not apply.
        it("writes a usable D1 id for a celld target and does not block on the placeholder", async () => {
            expect.assertions(3);

            mkdirSync(join(workdir, "src", "server"), { recursive: true });
            writeFileSync(join(workdir, "src", "server", "index.ts"), "export const ShardDO = class {};\nexport default { fetch() {} };", "utf8");
            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                `{
    "name": "x",
    "main": "src/server/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"]
}`,
                "utf8",
            );

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({
                cwd: workdir,
                dryRun: true,
                logger,
                secretLister: noRemoteSecrets,
                spawner,
                target: "celld",
                celldToolchain: celldReady,
            });
            const written = JSON.parse(readFileSync(join(workdir, ".celld.wrangler.json"), "utf8")) as { d1_databases: unknown[] };

            expect(result.code).toBe(0);
            expect(written.d1_databases).toStrictEqual([{ binding: "DB", database_id: "x", database_name: "x" }]);
            expect(calls.at(-1)?.descriptor.command).toBe("celld");
        });

        it("proceeds when D1 binding has a real database_id (not the placeholder)", async () => {
            expect.assertions(3);

            // Wrangler already has all bindings, including a real D1 database_id.
            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            expect(result.code).toBe(0);
            expect(calls).toHaveLength(1);
            expect(result.error).toBeUndefined();
        });

        it("aborts when wrangler has a problem inference cannot fix", async () => {
            expect.assertions(3);

            // A stale compatibility_date is outside what reconcile touches, so
            // even after binding provisioning the validator must still abort.
            // We pre-write the SHARD binding and a real DB id so the D1
            // placeholder check is not triggered before the validator runs.
            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                `{
    "name": "x",
    "main": "src/index.ts",
    "compatibility_date": "2020-01-01",
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    },
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-id-xyz" }]
}`,
                "utf8",
            );

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(errors.some((line) => line.includes("compatibility_date"))).toBe(true);
        });

        it("aborts before wrangler runs when assets.directory is the project root", async () => {
            expect.assertions(3);

            // Wrangler would upload `.env` and `.git` from the project root as public assets.
            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                `{
    "name": "x",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "assets": { "directory": "." },
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    },
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "real-id-xyz" }]
}`,
                "utf8",
            );

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(errors.some((line) => line.includes("is the project root or contains it"))).toBe(true);
        });

        it("blocks deploy when D1 binding has placeholder database_id", async () => {
            expect.assertions(4);

            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    },
    "d1_databases": [{ "binding": "DB", "database_name": "lunora-app", "database_id": "<replace-with-d1-create-id>" }]
}`,
                "utf8",
            );

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(errors.some((line) => line.includes("placeholder database_id"))).toBe(true);
            expect(errors.some((line) => line.includes("wrangler d1 create"))).toBe(true);
        });

        // A hand-written `"d1_databases": [null]` type-checks as an array, so the
        // `Array.isArray` normalisation let it through and the placeholder gate
        // then dereferenced `entry.database_id` — a TypeError out of a preflight
        // instead of the validator's report on the malformed config.
        it("reports the malformed config instead of throwing on a null d1_databases entry", async () => {
            expect.assertions(3);

            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    },
    "d1_databases": [null]
}`,
                "utf8",
            );

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            // The validator's own report, not a stack trace out of the gate.
            expect(errors.join(" ")).not.toContain("Cannot read properties");
        });

        it("syncs code-first cron schedules into wrangler.jsonc triggers.crons", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(join(workdir, "lunora", "crons.ts"), CRONS_FIXTURE, "utf8");

            const { spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            expect(result.code).toBe(0);

            const written = readFileSync(join(workdir, "wrangler.jsonc"), "utf8");

            expect(written).toContain("0 * * * *");
        });

        it("clears a cron it generated but keeps the entry the user hand-wrote", async () => {
            expect.assertions(3);

            // `backupCron` and `createWorker({ crons })` are documented as needing a
            // hand-written `triggers.crons` entry and are invisible to codegen, so a
            // deploy that replaced the array wholesale silently stopped the nightly
            // backup of every app that followed the docs.
            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                VALID_WRANGLER.replace('"d1_databases"', '"triggers": { "crons": ["0 0 * * *"] },\n    "d1_databases"'),
                "utf8",
            );
            writeFileSync(join(workdir, "lunora", "crons.ts"), CRONS_FIXTURE, "utf8");
            // Which entries Lunora owns is recorded here, so it survives a fresh
            // CI clone — the first pass writes it, the second reads it back.
            writeFileSync(
                join(workdir, "package.json"),
                JSON.stringify({ dependencies: { "@lunora/d1": "1.0.0", "@lunora/scheduler": "1.0.0", "@lunora/storage": "1.0.0" }, name: "app" }),
                "utf8",
            );

            const { spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const first = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            expect(first.code).toBe(0);

            // The schedule is deleted from `lunora/crons.ts` — that one must go.
            rmSync(join(workdir, "lunora", "crons.ts"));

            const second = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            expect(second.code).toBe(0);

            const parsed = parseJsonc(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")) as { triggers?: { crons?: string[] } };

            expect(parsed.triggers?.crons).toStrictEqual(["0 0 * * *"]);
        });

        it("preserves committed triggers.crons on the --prebuilt (skipCodegen) path", async () => {
            expect.assertions(2);

            // --prebuilt skips codegen, so no cron schedules are discovered. The
            // committed triggers.crons must be left untouched — clearing it would
            // silently stop every production cron. Remove the lunora/ schema so
            // codegen would fail if it ran, proving the path really is skipped.
            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                VALID_WRANGLER.replace('"d1_databases"', '"triggers": { "crons": ["*/5 * * * *"] },\n    "d1_databases"'),
                "utf8",
            );
            rmSync(join(workdir, "lunora"), { force: true, recursive: true });

            const { spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, skipCodegen: true, spawner });

            expect(result.code).toBe(0);

            const parsed = parseJsonc(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")) as { triggers?: { crons?: string[] } };

            expect(parsed.triggers?.crons).toEqual(["*/5 * * * *"]);
        });

        it("does not run migrations when --migrate is not set", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });

            // Only one spawn call (wrangler deploy); no migration RPC calls
            expect(result.code).toBe(0);
            expect(calls).toHaveLength(1);
        });

        it("skips migration phase when deploy fails (non-zero exit)", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            // A spawner that simulates a failed deploy
            const { spawner: failingSpawner } = createRecordingSpawner(1);
            const { logger, infos } = silentLogger();

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                logger,
                migrate: true,
                migrateToken: "test-token",
                migrateUrl: "https://my-worker.workers.dev",
                migrateYes: true,
                spawner: failingSpawner,
            });

            expect(result.code).toBe(1);
            // No migration info messages — migration phase was skipped
            expect(infos.some((line) => line.includes("--migrate"))).toBe(false);
        });

        it("--migrate: blocks before deploy when production migration confirmation is missing", async () => {
            expect.assertions(4);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                logger,
                migrate: true,
                migrateToken: "test-token",
                migrateUrl: "https://my-worker.workers.dev",
                spawner,
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(result.descriptor).toBeUndefined();
            expect(calls).toHaveLength(0);
            expect(errors.some((line) => line.includes("--migrate-yes"))).toBe(true);
        });

        it("--migrate: blocks before deploy when the worker migration URL is missing", async () => {
            expect.assertions(4);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                logger,
                migrate: true,
                migrateToken: "test-token",
                migrateYes: true,
                spawner,
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(result.descriptor).toBeUndefined();
            expect(calls).toHaveLength(0);
            expect(errors.some((line) => line.includes("--migrate-url"))).toBe(true);
        });

        it("--migrate: runs all declared migrations after a successful deploy", async () => {
            expect.assertions(4);

            // Write a migrations.ts so discoverMigrations finds at least one id
            const lunoraDirectory = join(workdir, "lunora");
            const migrationsFile = join(lunoraDirectory, "migrations.ts");

            writeFileSync(
                migrationsFile,
                `import { defineMigration } from "@lunora/server";

export const backfillNames = defineMigration({
    id: "backfill-names",
    table: "users",
    up: (doc) => doc,
});
`,
                "utf8",
            );

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();

            // Provide a fetch stub so runMigrateDataCommand succeeds without a
            // real worker. The RPC endpoint returns a 200 JSON body.
            const fetchStub: StreamingFetchLike = () =>
                Promise.resolve({
                    ok: true,
                    text: () => Promise.resolve(JSON.stringify({ status: "ok" })),
                } as Response);

            const { infos, logger } = silentLogger();

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                fetchImpl: fetchStub,
                logger,
                migrate: true,
                migrateToken: "test-token",
                migrateUrl: "https://my-worker.workers.dev",
                migrateYes: true,
                spawner,
            });

            // Deploy succeeded
            expect(result.code).toBe(0);
            // wrangler deploy was spawned exactly once
            expect(calls).toHaveLength(1);
            // Migration log messages emitted
            expect(infos.some((line) => line.includes("--migrate"))).toBe(true);
            expect(infos.some((line) => line.includes("backfill-names"))).toBe(true);
        });

        it("--migrate applies the generated SQL files before the data migrations", async () => {
            expect.assertions(4);

            writeFileSync(
                join(workdir, "lunora", "migrations.ts"),
                `import { defineMigration } from "@lunora/server";

export const backfillNames = defineMigration({
    id: "backfill-names",
    table: "users",
    up: (doc) => doc,
});
`,
                "utf8",
            );
            mkdirSync(join(workdir, "lunora", "migrations"), { recursive: true });
            writeFileSync(
                join(workdir, "lunora", "migrations", "20261101090000_create_emails.sql"),
                'CREATE TABLE IF NOT EXISTS "emails" ("_id" TEXT);\n',
                "utf8",
            );
            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { spawner } = createRecordingSpawner();
            const { logger } = silentLogger();
            const urls: string[] = [];
            const fetchStub: StreamingFetchLike = async (url) => {
                urls.push(url);

                const body = url.endsWith("/_lunora/admin/sql-migrations")
                    ? { files: [{ destructive: [], name: "20261101090000_create_emails.sql", skipped: [], state: "ran", statements: [] }] }
                    : { status: "ok" };

                return { ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) } as Response;
            };

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                fetchImpl: fetchStub,
                logger,
                migrate: true,
                migrateToken: "test-token",
                migrateUrl: "https://my-worker.workers.dev",
                migrateYes: true,
                spawner,
            });

            const sqlAt = urls.findIndex((url) => url.endsWith("/_lunora/admin/sql-migrations"));
            const dataAt = urls.findIndex((url) => url.endsWith("/_lunora/migrate"));

            expect(result.code).toBe(0);
            expect(sqlAt).toBeGreaterThanOrEqual(0);
            expect(dataAt).toBeGreaterThan(sqlAt);
            expect(urls.filter((url) => url.endsWith("/_lunora/admin/sql-migrations"))).toHaveLength(1);
        });

        it("--migrate stops after a refused SQL file: no data migration runs, and the deploy fails", async () => {
            expect.assertions(3);

            writeFileSync(
                join(workdir, "lunora", "migrations.ts"),
                `import { defineMigration } from "@lunora/server";

export const backfillNames = defineMigration({
    id: "backfill-names",
    table: "users",
    up: (doc) => doc,
});
`,
                "utf8",
            );
            mkdirSync(join(workdir, "lunora", "migrations"), { recursive: true });
            writeFileSync(join(workdir, "lunora", "migrations", "20261107100000_drop_emails.sql"), 'DROP TABLE IF EXISTS "emails";\n', "utf8");
            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { spawner } = createRecordingSpawner();
            const { logger } = silentLogger();
            const urls: string[] = [];
            const fetchStub: StreamingFetchLike = async (url) => {
                urls.push(url);

                return { ok: false, status: 409, text: () => Promise.resolve(JSON.stringify({ code: "MIGRATION_DESTRUCTIVE" })) } as Response;
            };

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                fetchImpl: fetchStub,
                logger,
                migrate: true,
                migrateToken: "test-token",
                migrateUrl: "https://my-worker.workers.dev",
                migrateYes: true,
                spawner,
            });

            expect(result.code).not.toBe(0);
            expect(urls.some((url) => url.endsWith("/_lunora/migrate"))).toBe(false);
            expect(urls).toHaveLength(1);
        });

        it("--migrate does not claim migrations were applied when none were", async () => {
            expect.assertions(3);

            // No `lunora/migrations.ts`: discovery finds nothing to run.
            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { spawner } = createRecordingSpawner();
            const { infos, logger, warns } = silentLogger();
            const fetchStub: StreamingFetchLike = () =>
                Promise.resolve({ ok: true, text: () => Promise.resolve(JSON.stringify({ status: "ok" })) } as Response);

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                fetchImpl: fetchStub,
                logger,
                migrate: true,
                migrateToken: "test-token",
                migrateUrl: "https://my-worker.workers.dev",
                migrateYes: true,
                spawner,
            });

            expect(result.code).toBe(0);
            // The truthful line is there — discovery found nothing to run…
            expect([...infos, ...warns].some((line) => line.includes("migration"))).toBe(true);
            // …and the summary does not contradict it from the flag alone.
            expect(infos.some((line) => line.includes("migrations: applied"))).toBe(false);
        });

        it("--migrate fails after the deploy when migration discovery throws, and runs no migration", async () => {
            expect.assertions(5);

            // Two declarations sharing one id: discovery rejects the project rather than pick one.
            const duplicate = (exportName: string): string => `import { defineMigration } from "@lunora/server";

export const ${exportName} = defineMigration({
    id: "backfill-names",
    table: "users",
    up: (doc) => doc,
});
`;

            writeFileSync(join(workdir, "lunora", "migrations.ts"), duplicate("backfillNames"), "utf8");
            writeFileSync(join(workdir, "lunora", "more-migrations.ts"), duplicate("backfillNamesAgain"), "utf8");
            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();
            const urls: string[] = [];
            const fetchStub: StreamingFetchLike = async (url) => {
                urls.push(url);

                return { ok: true, status: 200, text: () => Promise.resolve(JSON.stringify({ status: "ok" })) } as Response;
            };

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                fetchImpl: fetchStub,
                logger,
                migrate: true,
                migrateToken: "test-token",
                migrateUrl: "https://my-worker.workers.dev",
                migrateYes: true,
                skipCodegen: true,
                spawner,
            });

            // codegen throws a duplicate id as a plain Error, not a LunoraError, so it maps to no narrower bucket.
            expect(result.code).toBe(EXIT_CODE.FAILURE);
            // The reason travels in the result too, so `--format json` carries it.
            expect(result.error).toContain("Duplicate migration id");
            expect(calls).toHaveLength(1);
            // The SQL files ran before discovery, so only the data migrations are said not to have run.
            expect(errors.some((line) => line.includes("no data migration was run"))).toBe(true);
            expect(urls.some((url) => url.endsWith("/_lunora/migrate"))).toBe(false);
        });

        it("--migrate exits with the usage code when a migration id is not a string literal", async () => {
            expect.assertions(1);

            writeFileSync(
                join(workdir, "lunora", "migrations.ts"),
                `import { defineMigration } from "@lunora/server";

const id = "backfill-names";

export const backfillNames = defineMigration({
    id,
    table: "users",
    up: (doc) => doc,
});
`,
                "utf8",
            );
            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { spawner } = createRecordingSpawner();
            const { logger } = silentLogger();
            const fetchStub: StreamingFetchLike = () =>
                Promise.resolve({ ok: true, text: () => Promise.resolve(JSON.stringify({ status: "ok" })) } as Response);

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                fetchImpl: fetchStub,
                logger,
                migrate: true,
                migrateToken: "test-token",
                migrateUrl: "https://my-worker.workers.dev",
                migrateYes: true,
                skipCodegen: true,
                spawner,
            });

            // The project's own source is wrong: the usage bucket, not a generic failure.
            expect(result.code).toBe(EXIT_CODE.USAGE);
        });

        it("--migrate succeeds with nothing to run when there is no lunora/ directory", async () => {
            expect.assertions(3);

            rmSync(join(workdir, "lunora"), { force: true, recursive: true });
            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

            const { spawner } = createRecordingSpawner();
            const { errors, infos, logger } = silentLogger();
            const fetchStub: StreamingFetchLike = () =>
                Promise.resolve({ ok: true, text: () => Promise.resolve(JSON.stringify({ status: "ok" })) } as Response);

            const result = await runDeployCommand({
                cwd: workdir,
                secretLister: noRemoteSecrets,
                fetchImpl: fetchStub,
                logger,
                migrate: true,
                migrateToken: "test-token",
                migrateUrl: "https://my-worker.workers.dev",
                migrateYes: true,
                skipCodegen: true,
                spawner,
            });

            expect(result.code).toBe(0);
            expect(errors).toStrictEqual([]);
            expect(infos.some((line) => line.includes("no data migrations declared"))).toBe(true);
        });

        describe("--format json", () => {
            it("hands back the structured result the envelope is built from", async () => {
                expect.assertions(5);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();
                let result: DeployCommandResult | undefined;

                const stdout = await captureStdout(async () => {
                    result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, format: "json", logger, spawner });
                });

                // `defineHandler` writes the document; deploy itself writes nothing,
                // which is what keeps the two from interleaving.
                expect(stdout).toBe("");
                expect(result?.code).toBe(0);
                expect(result).toHaveProperty("validation");
                expect(result?.validation.problems).toEqual([]);
                expect(result?.descriptor?.args).toContain("deploy");
            });

            it("captures the spawned wrangler's stdout SILENTLY so it can't corrupt the JSON document", async () => {
                // Regression: `wrangler deploy`'s progress + deployed-URL output
                // must never interleave with the JSON on stdout, or
                // `lunora deploy --format json | jq` breaks. json mode therefore
                // captures without teeing (`captureStdoutSilently`); the plain
                // `captureStdout` used in pretty mode WOULD tee, and corrupt it.
                expect.assertions(5);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { calls, spawner } = deployingSpawner();
                const { logger } = silentLogger();

                let result: DeployCommandResult | undefined;

                const stdout = await captureStdout(async () => {
                    result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, format: "json", logger, spawner });
                });

                expect(calls[0]?.descriptor.captureStdoutSilently).toBe(true);
                expect(calls[0]?.descriptor.captureStdout).toBe(false);

                // Wrangler's own text never reaches stdout, so the document
                // `defineHandler` writes there is the only thing on it.
                expect(stdout).toBe("");
                expect(result).toHaveProperty("deployment");

                // Pretty mode tees, so the user still watches live progress.
                const pretty = deployingSpawner();

                await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner: pretty.spawner });

                expect(pretty.calls[0]?.descriptor.captureStdout).toBe(true);
            });

            it("routes a postcodegen script's stdout to stderr in json mode", async () => {
                expect.assertions(4);

                // Same reservation as wrangler's output above: in `--format json`
                // stdout carries one JSON document, so a `postcodegen` script that
                // prints anything would interleave with and corrupt it.
                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(
                    join(workdir, "package.json"),
                    JSON.stringify({
                        dependencies: { "@lunora/d1": "1.0.0", "@lunora/storage": "1.0.0" },
                        name: "app",
                        scripts: { postcodegen: "node ./patch.mjs" },
                    }),
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                await captureStdout(async () => {
                    await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, format: "json", logger, spawner });
                });

                const hookCall = calls.find((call) => call.descriptor.args.includes("postcodegen"));

                expect(hookCall).toBeDefined();
                expect(hookCall?.descriptor.stdoutToStderr).toBe(true);

                // Pretty mode leaves the script's output on stdout, where the user reads it.
                const pretty = createRecordingSpawner();

                await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner: pretty.spawner });

                const prettyHookCall = pretty.calls.find((call) => call.descriptor.args.includes("postcodegen"));

                expect(prettyHookCall).toBeDefined();
                expect(prettyHookCall?.descriptor.stdoutToStderr).toBe(false);
            });

            it("carries the failure reason for the envelope when validation fails", async () => {
                expect.assertions(3);

                // No wrangler.jsonc → validation failure, deploy never spawns.
                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();
                let result: DeployCommandResult | undefined;

                const stdout = await captureStdout(async () => {
                    result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, format: "json", logger, spawner });
                });

                // The document is `defineHandler`'s; deploy itself writes nothing.
                expect(stdout).toBe("");
                expect(result?.code).toBe(EXIT_CODE.USAGE);
                expect(result?.error).toBeDefined();
            });

            it("reports the deployed URL, so an automation never has to read it with its eyes", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = deployingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, env: undefined, secretLister: noRemoteSecrets, format: "json", logger, spawner });

                expect(result.deployment?.url).toBe("https://lunora-app.acme.workers.dev");
                expect(result.deployment?.workerName).toBe("lunora-app");
                expect(result.deployment?.dryRun).toBe(false);
                expect(Number.isNaN(Date.parse(result.deployment?.deployedAt ?? ""))).toBe(false);
            });

            it("--dry-run reports the discriminator and no URL — nothing was published", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { calls, spawner } = deployingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, dryRun: true, secretLister: noRemoteSecrets, format: "json", logger, spawner });

                expect(result.deployment?.dryRun).toBe(true);
                expect(result.deployment?.url).toBeUndefined();
                // Nothing to read → wrangler's stdout is not captured at all.
                expect(calls[0]?.descriptor.captureStdoutSilently).toBe(false);
            });
        });

        describe("link capture", () => {
            it("records the deployed URL after a real deploy", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = deployingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner });
                const written = JSON.parse(readFileSync(join(workdir, ".lunora", "project.json"), "utf8")) as { workerUrl?: string };

                expect(result.code).toBe(0);
                expect(written.workerUrl).toBe("https://lunora-app.acme.workers.dev");
            });

            it("--temporary reports the URL but never records it as the checkout's target", async () => {
                expect.assertions(2);

                // The account is deleted in ~60 minutes; a link pointing at it
                // would silently misroute `run` / `logs` / `--migrate` afterwards.
                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = deployingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, secretLister: noRemoteSecrets, logger, spawner, temporary: true });

                expect(result.deployment?.url).toBe("https://lunora-app.acme.workers.dev");
                expect(existsSync(join(workdir, ".lunora", "project.json"))).toBe(false);
            });
        });

        describe("--health-check", () => {
            it("passes when the new version answers", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = deployingSpawner();
                const { logger } = silentLogger();
                const healthFetch = vi.fn<HealthFetch>(async () => {
                    return { headers: new Headers(), ok: true, status: 200 };
                });

                const result = await runDeployCommand({ cwd: workdir, healthCheck: true, healthFetch, secretLister: noRemoteSecrets, logger, spawner });

                expect(result.code).toBe(0);
                expect(result.healthCheck?.ok).toBe(true);
                // Probed at the URL THIS run published to, readiness gate first.
                expect(healthFetch).toHaveBeenCalledWith(
                    "https://lunora-app.acme.workers.dev/_lunora/health/ready",
                    expect.objectContaining({ redirect: "manual" }),
                );
                expect(result.healthCheck?.error).toBeUndefined();
            });

            it("fails the command when the probe never goes green, and says the deploy itself succeeded", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = deployingSpawner();
                const { errors, logger } = silentLogger();
                const healthFetch = vi.fn<HealthFetch>(async () => {
                    return { headers: new Headers(), ok: false, status: 503 };
                });

                const result = await runDeployCommand({
                    cwd: workdir,
                    healthCheck: true,
                    healthFetch,
                    healthSleep: async () => {},
                    secretLister: noRemoteSecrets,
                    logger,
                    spawner,
                });

                expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);
                expect(result.healthCheck?.error).toContain("returned HTTP 503");
                // The deploy succeeded and the probe did not — different facts.
                expect(errors.join("\n")).toContain("the deploy succeeded, but the new version did not answer");
                // The identity is still reported: the version IS out there.
                expect(result.deployment?.url).toBe("https://lunora-app.acme.workers.dev");
            });

            it("is skipped (with a warning) on a dry run, which publishes nothing to probe", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = deployingSpawner();
                const { logger, warns } = silentLogger();
                const healthFetch = vi.fn<HealthFetch>(async () => {
                    return { headers: new Headers(), ok: true, status: 200 };
                });

                const result = await runDeployCommand({
                    cwd: workdir,
                    dryRun: true,
                    healthCheck: true,
                    healthFetch,
                    secretLister: noRemoteSecrets,
                    logger,
                    spawner,
                });

                expect(result.code).toBe(0);
                expect(healthFetch).not.toHaveBeenCalled();
                expect(warns.join("\n")).toContain("--health-check skipped");
            });

            it("refuses rather than guessing an origin when no URL can be resolved", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                // wrangler printed no URL (custom-route-only worker) and the
                // checkout has no link → nothing safe to probe.
                const { spawner } = deployingSpawner("Total Upload: 1 KiB\nDeployed lunora-app triggers\n");
                const { errors, logger } = silentLogger();
                const healthFetch = vi.fn<HealthFetch>(async () => {
                    return { headers: new Headers(), ok: true, status: 200 };
                });

                const result = await runDeployCommand({ cwd: workdir, healthCheck: true, healthFetch, secretLister: noRemoteSecrets, logger, spawner });

                expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);
                expect(healthFetch).not.toHaveBeenCalled();
                expect(errors.join("\n")).toContain("no URL to probe could be resolved");
            });
        });

        describe("--health-check on a custom domain", () => {
            const CUSTOM_DOMAIN_WRANGLER = VALID_WRANGLER.replace(
                `"name": "lunora-app",`,
                `"name": "lunora-app",\n    "workers_dev": false,\n    "routes": [{ "pattern": "app.example.com", "custom_domain": true }],`,
            );
            /** Wrangler's output for it: the domain has no scheme, and the only URL is a docs link. */
            const CUSTOM_DOMAIN_OUTPUT =
                "warning: see https://developers.cloudflare.com/workers/\nDeployed lunora-app triggers (4.18 sec)\n  app.example.com (custom domain)\n";

            const answering = (ok: boolean) =>
                vi.fn<HealthFetch>(async () => {
                    return { headers: new Headers(), ok, status: ok ? 200 : 503 };
                });

            const readBaseline = (): string => readFileSync(join(workdir, "lunora", ".lunora-schema.json"), "utf8");

            const deployCustomDomain = async (healthFetch: HealthFetch, options: Partial<Parameters<typeof runDeployCommand>[0]> = {}) => {
                writeFileSync(join(workdir, "wrangler.jsonc"), CUSTOM_DOMAIN_WRANGLER, "utf8");

                const { calls, spawner } = deployingSpawner(CUSTOM_DOMAIN_OUTPUT);
                const recorded = silentLogger();
                const delays: number[] = [];
                const result = await runDeployCommand({
                    cwd: workdir,
                    healthCheck: true,
                    healthFetch,
                    healthSleep: async (ms) => {
                        delays.push(ms);
                    },
                    logger: recorded.logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    ...options,
                });

                return { ...recorded, calls, delays, result };
            };

            it("probes the host of the generated config a prebuilt deploy uploads, not the source config's", async () => {
                expect.assertions(3);

                mkdirSync(join(workdir, ".wrangler", "deploy"), { recursive: true });
                mkdirSync(join(workdir, "dist"), { recursive: true });
                writeFileSync(join(workdir, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/wrangler.json" }), "utf8");
                writeFileSync(join(workdir, "dist", "wrangler.json"), CUSTOM_DOMAIN_WRANGLER.replace("app.example.com", "built.example.com"), "utf8");

                const healthFetch = answering(true);
                const { result } = await deployCustomDomain(healthFetch, { skipCodegen: true });

                expect(result.code).toBe(0);
                expect(result.deployment?.url).toBe("https://built.example.com");
                expect(String(healthFetch.mock.calls[0]?.[0])).toContain("https://built.example.com/");
            });

            /** Deploy once for a baseline (codegen writes the first one itself), then add a column only a re-bless records. */
            const driftSchema = async (): Promise<void> => {
                await deployCustomDomain(answering(true));

                const schemaPath = join(workdir, "lunora", "schema.ts");

                writeFileSync(
                    schemaPath,
                    readFileSync(schemaPath, "utf8").replace(
                        "title: v.optional(v.string()),",
                        "title: v.optional(v.string()),\n        subtitle: v.optional(v.string()),",
                    ),
                    "utf8",
                );
                rmSync(join(workdir, ".lunora"), { force: true, recursive: true });
            };

            it("probes, links and reports the configured domain, not a URL from the output", async () => {
                expect.assertions(5);

                const healthFetch = answering(true);
                const { infos, result } = await deployCustomDomain(healthFetch);
                const link = JSON.parse(readFileSync(join(workdir, ".lunora", "project.json"), "utf8")) as { workerUrl?: string };

                expect(result.code).toBe(0);
                expect(healthFetch.mock.calls.map(([url]) => url)).toStrictEqual(["https://app.example.com/_lunora/health/ready"]);
                expect(result.deployment?.url).toBe("https://app.example.com");
                expect(link.workerUrl).toBe("https://app.example.com");
                expect(infos).toContain("  url:     https://app.example.com");
            });

            it("waits longer by default than for a workers.dev URL, and as long as --health-check-timeout says", async () => {
                expect.assertions(4);

                const byDefault = await deployCustomDomain(answering(false));
                const chosen = await deployCustomDomain(answering(false), { healthCheckTimeout: 30 });

                expect(byDefault.delays).toHaveLength(59);
                expect(byDefault.errors.join("\n")).toContain("did not answer within 120s");
                expect(chosen.delays).toHaveLength(14);
                expect(chosen.errors.join("\n")).toContain("did not answer within 30s");
            });

            it.each([
                ["zero", { healthCheckTimeout: 0 }, "must be a positive number"],
                ["not a number", { healthCheckTimeout: Number.NaN }, "must be a positive number"],
                ["endless in milliseconds", { healthCheckTimeout: 1e308 }, "must be a positive number"],
                ["given without --health-check", { healthCheck: false, healthCheckTimeout: 30 }, "needs --health-check"],
            ])("refuses a timeout that is %s before anything runs", async (_label, options, reason) => {
                expect.assertions(3);

                const { calls, result } = await deployCustomDomain(answering(true), options);

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(result.error).toContain(reason);
                expect(calls).toHaveLength(0);
            });

            it("records the deploy before the probe, so a failed probe leaves only the probe failed", async () => {
                expect.assertions(4);

                await driftSchema();

                expect(readBaseline()).not.toContain("subtitle");

                const { result } = await deployCustomDomain(answering(false));

                expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);
                expect(readBaseline()).toContain("subtitle");
                expect(existsSync(join(workdir, ".lunora", "project.json"))).toBe(true);
            });

            it("keeps the baseline back when --migrate never ran because the probe failed", async () => {
                expect.assertions(3);

                await driftSchema();

                const fetchImpl = vi.fn<StreamingFetchLike>();
                const { result } = await deployCustomDomain(answering(false), {
                    fetchImpl,
                    migrate: true,
                    migrateToken: "token",
                    migrateUrl: "https://app.example.com",
                    migrateYes: true,
                });

                expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);
                expect(readBaseline()).not.toContain("subtitle");
                expect(fetchImpl.mock.calls.filter(([url]) => url.includes("migrate"))).toHaveLength(0);
            });
        });

        describe("workers.dev subdomain preflight", () => {
            afterEach(() => {
                vi.unstubAllEnvs();
                vi.unstubAllGlobals();
            });

            const deployTo = async (
                answer: (...request: Parameters<typeof globalThis.fetch>) => Promise<Response>,
                options: Partial<Parameters<typeof runDeployCommand>[0]> = {},
                config: string = VALID_WRANGLER,
            ) => {
                writeFileSync(join(workdir, "wrangler.jsonc"), config, "utf8");

                const fetchStub = vi.fn<typeof globalThis.fetch>(answer);

                vi.stubEnv("CLOUDFLARE_API_TOKEN", "secret-token-value");
                vi.stubGlobal("fetch", fetchStub);

                const { calls, spawner } = deployingSpawner();
                const recorded = silentLogger();

                vi.mocked(runCodegen).mockClear();

                const result = await runDeployCommand({ cwd: workdir, logger: recorded.logger, secretLister: noRemoteSecrets, spawner, ...options });
                const asked = fetchStub.mock.calls.map(([url]) => url as string).filter((url) => url.endsWith("/workers/subdomain"));

                return { ...recorded, asked, calls, result };
            };

            const missing = async (): Promise<Response> =>
                Response.json({ errors: [{ code: 10_007, message: "no subdomain" }], result: null, success: false }, { status: 404 });

            it.each([
                ["a deploy", false],
                ["a dry run", true],
            ])("stops %s to an account without one before codegen or wrangler runs", async (_label, dryRun) => {
                expect.assertions(5);

                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                const { calls, errors, result } = await deployTo(missing, { dryRun });

                expect(result.code).toBe(EXIT_CODE.FAILURE);
                expect(result.error).toContain("has no workers.dev subdomain");
                expect(errors.join("\n")).toContain("/accounts/acc/workers/subdomain");
                expect(calls).toHaveLength(0);
                expect(runCodegen).not.toHaveBeenCalled();
            });

            it("asks the account of the deployed environment", async () => {
                expect.assertions(1);

                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "");

                const config = validWranglerWithEnv("staging").replace(`"staging": {`, `"staging": {\n            "account_id": "staging-acc",`);
                const { asked } = await deployTo(missing, { env: "staging" }, config);

                expect(asked).toStrictEqual(["https://api.cloudflare.com/client/v4/accounts/staging-acc/workers/subdomain"]);
            });

            it.each([
                ["a refused token", async () => Response.json({ errors: [{ code: 10_000 }], success: false }, { status: 403 }), "HTTP 403"],
                [
                    "a network failure",
                    async () => {
                        throw new TypeError("fetch failed");
                    },
                    "fetch failed",
                ],
            ])("deploys anyway on %s, saying it was not checked", async (_label, answer: () => Promise<Response>, reason) => {
                expect.assertions(3);

                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                const { calls, infos, result } = await deployTo(answer);

                expect(result.code).toBe(0);
                expect(calls).toHaveLength(1);
                expect(infos.find((line) => line.includes("subdomain was not checked"))).toContain(reason);
            });

            const declareServices = (): void => {
                writeFileSync(
                    join(workdir, "lunora.config.ts"),
                    `export default { services: { mailer: { dir: "./services/mailer" }, parser: { dir: "./services/parser" }, twin: { dir: "./services/twin" } } };\n`,
                    "utf8",
                );

                for (const [name, accountId] of [
                    ["mailer", "mailer-acc"],
                    ["parser", "parser-acc"],
                    ["twin", "app-acc"],
                ] as const) {
                    mkdirSync(join(workdir, "services", name), { recursive: true });
                    writeFileSync(
                        join(workdir, "services", name, "wrangler.jsonc"),
                        JSON.stringify({ account_id: accountId, main: "src/index.ts", name }),
                        "utf8",
                    );
                }
            };
            const APP_WITH_ACCOUNT = VALID_WRANGLER.replace(`"name": "lunora-app",`, `"name": "lunora-app",\n    "account_id": "app-acc",`);
            const asksAbout = (accountId: string): string => `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/subdomain`;

            it("asks each account the services deploy to once, and stops before any build when one has none", async () => {
                expect.assertions(5);

                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "");
                declareServices();

                const { asked, calls, errors, result } = await deployTo(
                    async (url) =>
                        (url as string).includes("/parser-acc/") ? await missing() : Response.json({ result: { subdomain: "acme" }, success: true }),
                    {},
                    APP_WITH_ACCOUNT,
                );

                expect(asked.toSorted((a, b) => a.localeCompare(b))).toStrictEqual([asksAbout("app-acc"), asksAbout("mailer-acc"), asksAbout("parser-acc")]);
                expect(result.code).toBe(EXIT_CODE.FAILURE);
                expect(errors).toHaveLength(1);
                expect(errors[0]).toMatch(/^account parser-acc: .*has no workers\.dev subdomain/u);
                expect(calls).toHaveLength(0);
            });

            it("asks only the app's account with --skip-services", async () => {
                expect.assertions(1);

                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "");
                declareServices();

                const { asked } = await deployTo(missing, { skipServices: true }, APP_WITH_ACCOUNT);

                expect(asked).toStrictEqual([asksAbout("app-acc")]);
            });

            it("asks CLOUDFLARE_ACCOUNT_ID only for a config that names no account, as wrangler does", async () => {
                expect.assertions(2);

                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "env-acc");
                declareServices();

                const named = await deployTo(missing, { skipServices: true }, APP_WITH_ACCOUNT);
                const unnamed = await deployTo(missing);

                expect(named.asked).toStrictEqual([asksAbout("app-acc")]);
                expect(unnamed.asked.toSorted((a, b) => a.localeCompare(b))).toStrictEqual(
                    ["app-acc", "env-acc", "mailer-acc", "parser-acc"].map((accountId) => asksAbout(accountId)),
                );
            });

            it("asks the account a prebuilt service's generated config names, not its source config's", async () => {
                expect.assertions(2);

                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "");
                declareServices();

                const parser = join(workdir, "services", "parser");

                mkdirSync(join(parser, ".wrangler", "deploy"), { recursive: true });
                mkdirSync(join(parser, "dist"), { recursive: true });
                writeFileSync(join(parser, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/wrangler.json" }), "utf8");
                writeFileSync(join(parser, "dist", "wrangler.json"), JSON.stringify({ account_id: "built-acc", name: "parser" }), "utf8");

                const { asked, calls } = await deployTo(missing, { frameworkBuild: false }, APP_WITH_ACCOUNT);

                expect(asked.toSorted((a, b) => a.localeCompare(b))).toStrictEqual([asksAbout("app-acc"), asksAbout("built-acc"), asksAbout("mailer-acc")]);
                expect(calls).toHaveLength(0);
            });

            it("asks nothing for a --temporary deploy, whose account wrangler makes", async () => {
                expect.assertions(2);

                vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");

                const { asked, result } = await deployTo(missing, { temporary: true });

                expect(result.code).toBe(0);
                expect(asked).toHaveLength(0);
            });
        });

        describe("first-deploy prerequisites a dry run does not check", () => {
            const prerequisitesOf = async (config: string, options: Partial<Parameters<typeof runDeployCommand>[0]> = {}): Promise<string[]> => {
                writeFileSync(join(workdir, "wrangler.jsonc"), config, "utf8");

                const { spawner } = deployingSpawner();
                const { infos, logger } = silentLogger();

                await runDeployCommand({ cwd: workdir, dryRun: true, logger, secretLister: noRemoteSecrets, spawner, ...options });

                return infos.filter((line) => line.startsWith("dry run: not checked"));
            };
            const line = (needs: string): string =>
                `dry run: not checked, and a first deploy needs: ${needs}. See https://lunora.sh/docs/deployment#first-deploy-to-a-new-account`;

            it("names the ones the config makes relevant", async () => {
                expect.assertions(2);

                const config = VALID_WRANGLER.replace(
                    `"name": "lunora-app",`,
                    `"name": "lunora-app",
    "routes": [{ "pattern": "app.example.com", "custom_domain": true }],
    "r2_buckets": [{ "binding": "FILES", "bucket_name": "files" }],
    "send_email": [{ "name": "EMAIL" }],`,
                );

                await expect(prerequisitesOf(config)).resolves.toStrictEqual([
                    line("the API token's permissions, R2 being enabled, the custom domain's DNS and certificate, the email sending domain"),
                ]);
                await expect(prerequisitesOf(VALID_WRANGLER)).resolves.toStrictEqual([line("the API token's permissions")]);
            });

            it("reads them from the generated config a prebuilt deploy uploads", async () => {
                expect.assertions(1);

                mkdirSync(join(workdir, ".wrangler", "deploy"), { recursive: true });
                mkdirSync(join(workdir, "dist"), { recursive: true });
                writeFileSync(join(workdir, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../dist/wrangler.json" }), "utf8");
                writeFileSync(
                    join(workdir, "dist", "wrangler.json"),
                    VALID_WRANGLER.replace(`"name": "lunora-app",`, `"name": "lunora-app",\n    "send_email": [{ "name": "EMAIL" }],`),
                    "utf8",
                );

                await expect(prerequisitesOf(VALID_WRANGLER, { skipCodegen: true })).resolves.toStrictEqual([
                    line("the API token's permissions, the email sending domain"),
                ]);
            });

            it("names the ones only a service deployed with the app makes relevant", async () => {
                expect.assertions(2);

                mkdirSync(join(workdir, "services", "mailer", "src"), { recursive: true });
                writeFileSync(join(workdir, "lunora.config.ts"), `export default { services: { mailer: { dir: "./services/mailer" } } };\n`, "utf8");
                writeFileSync(join(workdir, "services", "mailer", "src", "index.ts"), "export default {};\n", "utf8");
                writeFileSync(
                    join(workdir, "services", "mailer", "wrangler.jsonc"),
                    JSON.stringify({
                        compatibility_date: "2026-04-07",
                        main: "src/index.ts",
                        name: "mailer",
                        routes: [{ custom_domain: true, pattern: "mailer.example.com" }],
                        send_email: [{ name: "EMAIL" }],
                    }),
                    "utf8",
                );

                await expect(prerequisitesOf(VALID_WRANGLER)).resolves.toStrictEqual([
                    line("the API token's permissions, the custom domain's DNS and certificate, the email sending domain"),
                ]);
                await expect(prerequisitesOf(VALID_WRANGLER, { skipServices: true })).resolves.toStrictEqual([line("the API token's permissions")]);
            });

            it("reads a service no build ran for from its source config, whatever an earlier build left", async () => {
                expect.assertions(1);

                const mailer = join(workdir, "services", "mailer");

                mkdirSync(join(mailer, ".wrangler", "deploy"), { recursive: true });
                mkdirSync(join(mailer, "src"), { recursive: true });
                writeFileSync(join(workdir, "lunora.config.ts"), `export default { services: { mailer: { dir: "./services/mailer" } } };\n`, "utf8");
                writeFileSync(join(mailer, "src", "index.ts"), "export default {};\n", "utf8");
                writeFileSync(
                    join(mailer, "wrangler.jsonc"),
                    JSON.stringify({ compatibility_date: "2026-04-07", main: "src/index.ts", name: "mailer", send_email: [{ name: "EMAIL" }] }),
                    "utf8",
                );
                writeFileSync(join(mailer, ".wrangler", "deploy", "config.json"), JSON.stringify({ configPath: "../../stale.json" }), "utf8");
                writeFileSync(join(mailer, "stale.json"), JSON.stringify({ name: "mailer", r2_buckets: [{ binding: "FILES", bucket_name: "files" }] }), "utf8");

                await expect(prerequisitesOf(VALID_WRANGLER)).resolves.toStrictEqual([line("the API token's permissions, the email sending domain")]);
            });

            it.each([
                ["a real deploy", { dryRun: false }],
                ["a --temporary dry run, whose account wrangler makes", { temporary: true }],
                ["`lunora build`", { commandName: "build" as const }],
            ])("says nothing on %s", async (_label, options) => {
                expect.assertions(1);

                await expect(prerequisitesOf(VALID_WRANGLER, options)).resolves.toStrictEqual([]);
            });
        });

        describe("vectorize metadata indexes", () => {
            it.each([
                ["creates them on a deploy to the configured account", {}, 1],
                ["leaves the configured account alone on --temporary", { temporary: true }, 0],
            ])("%s", async (_label, options, created) => {
                expect.assertions(2);

                writeFileSync(
                    join(workdir, "wrangler.jsonc"),
                    VALID_WRANGLER.replace(`"main":`, `"vectorize": [{ "binding": "MESSAGES", "index_name": "messages-text" }],\n    "main":`),
                    "utf8",
                );

                const schemaPath = join(workdir, "lunora", "schema.ts");

                writeFileSync(
                    schemaPath,
                    readFileSync(schemaPath, "utf8")
                        .replace("export const schema", "const embed = async (text: string): Promise<number[]> => [text.length];\n\nexport const schema")
                        .replace(
                            `        .shardBy("channelId")`,
                            `        .shardBy("channelId")\n        .vectorize("text", { dimensions: 1024, embed, index: "messages-text", metadata: ["channelId"], metric: "cosine" })`,
                        ),
                    "utf8",
                );

                const { calls, spawner } = deployingSpawner();
                const { logger } = silentLogger();
                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner, ...options });

                expect(result.error).toBeUndefined();
                expect(calls.filter((call) => call.descriptor.args.includes("create-metadata-index"))).toHaveLength(created);
            });
        });

        describe("missing-secret gate", () => {
            it("mints a missing secret, records it in .dev.vars, and never logs the value", async () => {
                expect.assertions(6);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { errors, infos, logger, successes } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    // Remote has no secrets → the core LUNORA_ADMIN_TOKEN is missing + mintable,
                    // and .dev.vars has no value for it yet → a fresh value is minted.
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(0);
                // The result carries the (filename-only) record location so the caller
                // (the end-of-deploy summary) can point at it too.
                expect(result.mintedSecretsFile).toBe(".dev.vars");

                const secretPush = calls.find((call) => call.descriptor.args.join(" ").includes("secret put LUNORA_ADMIN_TOKEN"));

                // `wrangler secret put` is write-only — the ONLY place this value can
                // still be read back from is the file it was disclosed into.
                expect(secretPush?.descriptor.input).toMatch(/^[a-f0-9]{64}$/u);

                const mintedValue = secretPush?.descriptor.input ?? "";

                expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toContain(`LUNORA_ADMIN_TOKEN="${mintedValue}"`);

                // Never printed, logged, or otherwise disclosed anywhere but the file.
                expect([...errors, ...infos, ...successes].join("\n")).not.toContain(mintedValue);
                // The success line names the key and points at the file — never the value.
                expect(successes.some((line) => line.includes("LUNORA_ADMIN_TOKEN") && line.includes(".dev.vars"))).toBe(true);
            });

            it("the end-of-deploy summary points at the file a minted secret was recorded into", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = createRecordingSpawner();
                const { infos, logger } = silentLogger();

                await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                // The summary is where an operator looks after a long deploy — it must
                // name the file too, not just the log line printed minutes earlier.
                expect(infos.some((line) => line.includes("secrets:") && line.includes(".dev.vars"))).toBe(true);
                expect(infos.some((line) => line.includes("deploy complete") || line.includes("worker:"))).toBe(true);
            });

            it("--env production's summary points at the .dev.vars.production sibling, not the bare file", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("production"), "utf8");

                const { spawner } = createRecordingSpawner();
                const { infos, logger } = silentLogger();

                await runDeployCommand({
                    cwd: workdir,
                    env: "production",
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(infos.some((line) => line.includes("secrets:") && line.includes(".dev.vars.production"))).toBe(true);
                // Never claims the bare, environment-agnostic file for a named --env.
                expect(infos.some((line) => line.includes("secrets:") && !line.includes(".dev.vars.production"))).toBe(false);
            });

            it("writes the minted secret file owner-only (mode 0o600), not world-readable", async () => {
                expect.assertions(1);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                // eslint-disable-next-line no-bitwise -- checking the permission bits is the point of this test
                expect(statSync(join(workdir, ".dev.vars")).mode & 0o777).toBe(0o600);
            });

            it("never reuses an existing local .dev.vars value — always mints fresh, even for a non-placeholder key", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                // A real (non-placeholder) value already sits in .dev.vars for the
                // missing key. Reusing it — the behaviour this test guards against —
                // would let a real-but-weak shared dev secret quietly become the
                // value protecting the deploy target.
                const existingValue = "existing-local-dev-token";

                writeFileSync(join(workdir, ".dev.vars"), `LUNORA_ADMIN_TOKEN="${existingValue}"\n`, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(0);

                const secretPush = calls.find((call) => call.descriptor.args.join(" ").includes("secret put LUNORA_ADMIN_TOKEN"));

                // A fresh value was minted — never the pre-existing local one.
                expect(secretPush?.descriptor.input).toMatch(/^[a-f0-9]{64}$/u);
                expect(secretPush?.descriptor.input).not.toBe(existingValue);
            });

            it("pushes several minted secrets in one `secret bulk` call carrying a JSON body on stdin", async () => {
                expect.assertions(5);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                // A second secret-typed key the remote lacks → two mintable keys in one gate.
                writeFileSync(join(workdir, ".dev.vars"), 'AUTH_SECRET="local"\n', "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                const bulkCalls = calls.filter((call) => call.descriptor.args.join(" ").includes("secret bulk"));
                const bodies = bulkCalls.map((call) => JSON.parse(call.descriptor.input ?? "{}") as Record<string, string>);

                expect(result.code).toBe(0);
                expect(bulkCalls).toHaveLength(1);
                expect(Object.keys(bodies[0] ?? {}).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["AUTH_SECRET", "LUNORA_ADMIN_TOKEN"]);
                expect(calls.filter((call) => call.descriptor.args.join(" ").includes("secret put"))).toHaveLength(0);
                // The recorded values are the pushed ones.
                expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toContain(`LUNORA_ADMIN_TOKEN="${bodies[0]?.LUNORA_ADMIN_TOKEN ?? ""}"`);
            });

            it("falls back to one `secret put` per key when the bulk push fails", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(join(workdir, ".dev.vars"), 'AUTH_SECRET="local"\n', "utf8");

                const calls: RecordedSpawn[] = [];
                const spawner: Spawner = (descriptor) => {
                    calls.push({ descriptor });

                    return Promise.resolve({ code: descriptor.args.includes("bulk") ? 1 : 0 });
                };
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                const puts = calls.filter((call) => call.descriptor.args.join(" ").includes("secret put"));

                expect(result.code).toBe(0);
                expect(calls.filter((call) => call.descriptor.args.includes("bulk"))).toHaveLength(1);
                expect(puts).toHaveLength(2);
                expect(puts.every((call) => /^[a-f0-9]{64}$/u.test(call.descriptor.input ?? ""))).toBe(true);
            });

            it("records the keys a failed bulk push carried, keeps an existing local value, and names the uncertain ones", async () => {
                expect.assertions(8);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(join(workdir, ".dev.vars"), 'AUTH_SECRET="local"\n', "utf8");

                const calls: RecordedSpawn[] = [];
                let puts = 0;
                // Bulk fails, the first put lands, the second fails — as when auth
                // expires mid-retry after a bulk request whose outcome is unknown.
                const spawner: Spawner = (descriptor) => {
                    calls.push({ descriptor });

                    if (descriptor.args.includes("bulk")) {
                        return Promise.resolve({ code: 1 });
                    }

                    if (descriptor.args.join(" ").includes("secret put")) {
                        puts += 1;

                        return Promise.resolve({ code: puts === 2 ? 1 : 0 });
                    }

                    return Promise.resolve({ code: 0 });
                };
                const { logger, warns } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                const bulkBody = JSON.parse(calls.find((call) => call.descriptor.args.includes("bulk"))?.descriptor.input ?? "{}") as Record<string, string>;
                const recorded = readFileSync(join(workdir, ".dev.vars"), "utf8");

                expect(result.code).not.toBe(0);
                expect(Object.keys(bulkBody).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["AUTH_SECRET", "LUNORA_ADMIN_TOKEN"]);
                expect(recorded).toContain(`LUNORA_ADMIN_TOKEN="${bulkBody.LUNORA_ADMIN_TOKEN ?? "missing"}"`);
                // The key whose put failed may or may not be live: a local value it already had stays the active one,
                // and the minted value is kept beside it, commented out, in case the bulk request did apply it.
                expect(recorded).toContain('AUTH_SECRET="local"');
                expect(parseDevVariableEntries(recorded).filter((entry) => entry.key === "AUTH_SECRET")).toStrictEqual([
                    { key: "AUTH_SECRET", value: "local" },
                ]);
                expect(recorded).toMatch(new RegExp(String.raw`^# .*AUTH_SECRET="${bulkBody.AUTH_SECRET ?? "missing"}"`, "mu"));
                expect(warns.join("\n")).toMatch(/AUTH_SECRET: the failed push may already have set/u);
                expect(warns.join("\n")).not.toMatch(/LUNORA_ADMIN_TOKEN[^\n]*may already have set/u);
            });

            it("a re-deploy after an uncertain bulk push keeps the record of a key the target has and re-mints one it lacks", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const adminLine = `LUNORA_ADMIN_TOKEN="${"a".repeat(64)}"`;
                const staleAuthLine = `AUTH_SECRET="${"b".repeat(64)}"`;

                writeFileSync(join(workdir, ".dev.vars"), `${adminLine}\n${staleAuthLine}\n`, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    // The bulk request did set the admin token; AUTH_SECRET never reached the target.
                    secretLister: () => Promise.resolve({ names: [...REGISTRY_SECRET_DEPLOYED, "LUNORA_ADMIN_TOKEN"], ok: true }),
                    spawner,
                });

                const secretCalls = calls.filter((call) => /secret (?:put|bulk)/u.test(call.descriptor.args.join(" ")));
                const recorded = readFileSync(join(workdir, ".dev.vars"), "utf8");

                expect(result.code).toBe(0);
                expect(secretCalls.map((call) => call.descriptor.args.join(" "))).toStrictEqual(["exec wrangler secret put AUTH_SECRET"]);
                expect(recorded).toContain(adminLine);
                expect(recorded).toContain(`AUTH_SECRET="${secretCalls[0]?.descriptor.input ?? "missing"}"`);
            });

            it("clears the unconfirmed-mint marker once a later deploy pushes that key successfully", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(
                    join(workdir, ".dev.vars"),
                    `LUNORA_ADMIN_TOKEN="${"a".repeat(64)}"\nAUTH_SECRET="old"\n${UNCONFIRMED_MINT_MARKER}AUTH_SECRET="${"c".repeat(64)}"\n`,
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    // The earlier uncertain push never reached the target, so AUTH_SECRET is re-minted and lands.
                    secretLister: () => Promise.resolve({ names: [...REGISTRY_SECRET_DEPLOYED, "LUNORA_ADMIN_TOKEN"], ok: true }),
                    spawner,
                });

                const put = calls.find((call) => call.descriptor.args.join(" ").includes("secret put AUTH_SECRET"));
                const recorded = readFileSync(join(workdir, ".dev.vars"), "utf8");

                // A marker left behind would make every later `env push` refuse AUTH_SECRET.
                expect(result.code).toBe(0);
                expect(recorded).toContain(`AUTH_SECRET="${put?.descriptor.input ?? "missing"}"`);
                expect(recorded).not.toContain(UNCONFIRMED_MINT_MARKER);
            });

            it("scans the project once per deploy: each discovery result is computed a single time", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const computed = new Map<string, number>();
                const requested = new Map<string, number>();
                const inner = createDiscoveryCache();
                const discoveryCache: DiscoveryCache = {
                    clear: () => {
                        inner.clear();
                    },
                    memo: (key, compute) => {
                        requested.set(key, (requested.get(key) ?? 0) + 1);

                        return inner.memo(key, () => {
                            computed.set(key, (computed.get(key) ?? 0) + 1);

                            return compute();
                        });
                    },
                };
                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                await runDeployCommand({
                    cwd: workdir,
                    discoveryCache,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                // Provisioning and the secrets gate both infer bindings → the same scan is requested twice.
                expect([...requested.keys()].some((key) => key.startsWith("capabilities:") && (requested.get(key) ?? 0) >= 2)).toBe(true);
                expect([...computed.keys()].some((key) => key.startsWith("capabilities:"))).toBe(true);
                expect([...computed.values()].every((count) => count === 1)).toBe(true);
            });

            it("--env production writes the minted secret into a sibling .dev.vars.production, leaving bare .dev.vars untouched", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("production"), "utf8");

                // A pre-existing bare .dev.vars (local dev's own file) must not be
                // touched by a secret minted for a DIFFERENT, named environment.
                // eslint-disable-next-line no-secrets/no-secrets -- test fixture literal, not a real secret
                const localDevVars = 'SOME_OTHER_LOCAL_VAR="untouched"\n';

                writeFileSync(join(workdir, ".dev.vars"), localDevVars, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    env: "production",
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(0);

                const secretPush = calls.find((call) => call.descriptor.args.join(" ").includes("secret put LUNORA_ADMIN_TOKEN"));
                const mintedValue = secretPush?.descriptor.input ?? "";

                expect(mintedValue).toMatch(/^[a-f0-9]{64}$/u);
                // The env-scoped sibling file gets the minted value...
                expect(readFileSync(join(workdir, ".dev.vars.production"), "utf8")).toContain(`LUNORA_ADMIN_TOKEN="${mintedValue}"`);
                // ...and the bare, environment-agnostic .dev.vars is left exactly as it was.
                expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toBe(localDevVars);
            });

            it("makes the file it records a minted secret in un-committable first", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("production"), "utf8");
                // What every scaffolded project ships: `.dev.vars` exactly, which
                // git matches by exact name — it does NOT cover `.dev.vars.production`.
                writeFileSync(join(workdir, ".gitignore"), "node_modules\n.dev.vars\n", "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    env: "production",
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(0);
                expect(existsSync(join(workdir, ".dev.vars.production"))).toBe(true);
                expect(readFileSync(join(workdir, ".gitignore"), "utf8")).toContain(".dev.vars.*");
            });

            it("refuses to mint a secret before pushing it when its record file is tracked by git", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("production"), "utf8");
                writeFileSync(join(workdir, ".dev.vars.production"), "OK=1\n", "utf8");
                // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
                execFileSync("git", ["init", "-q"], { cwd: workdir });
                // eslint-disable-next-line sonarjs/no-os-command-from-path -- `git` must resolve from PATH; fixed args, no shell.
                execFileSync("git", ["add", ".dev.vars.production"], { cwd: workdir });

                const { calls, spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    env: "production",
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                // The value could not be recorded, and a pushed write-only secret with no copy is lost: nothing is pushed.
                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(calls.filter((call) => /secret (?:bulk|put)/u.test(call.descriptor.args.join(" ")))).toHaveLength(0);
                expect(readFileSync(join(workdir, ".dev.vars.production"), "utf8")).toBe("OK=1\n");
                expect(errors.join("\n")).toContain("git rm --cached .dev.vars.production");
            });

            it("refuses to mint a secret before pushing it when .gitignore cannot cover its record file", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("production"), "utf8");
                // A directory where `.gitignore` should be: the ignore patterns cannot be written.
                mkdirSync(join(workdir, ".gitignore"));

                const { calls, spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    env: "production",
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(calls.filter((call) => /secret (?:bulk|put)/u.test(call.descriptor.args.join(" ")))).toHaveLength(0);
                expect(errors.join("\n")).toContain(".gitignore could not be updated");
            });

            it("records a default deploy's minted secret in .dev.vars even when a named file links to it", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(join(workdir, ".dev.vars"), "LOCAL=1\n", "utf8");
                // The named file is the link; it is refused where it is read or written, the bare file is not.
                symlinkSync(join(workdir, ".dev.vars"), join(workdir, ".dev.vars.production"));

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(0);
                expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toMatch(/LUNORA_ADMIN_TOKEN="?[a-f0-9]{64}/u);
            });

            it("keeps the .dev.vars.example negation LAST when it appends a wider ignore above it", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("production"), "utf8");
                // A project that already un-ignores the committed example file but
                // has never seen the `.dev.vars.*` pattern. git is last-match-wins,
                // so appending the wildcard BELOW the negation re-ignores a file the
                // templates ship — the scaffold's own example vanishes from `git status`.
                writeFileSync(join(workdir, ".gitignore"), "node_modules\n.dev.vars\n!.dev.vars.example\n", "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    env: "production",
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(0);

                const patterns = readFileSync(join(workdir, ".gitignore"), "utf8")
                    .split("\n")
                    .map((line) => line.trim());

                expect(patterns).toContain(".dev.vars.*");
                expect(patterns.lastIndexOf("!.dev.vars.example")).toBeGreaterThan(patterns.lastIndexOf(".dev.vars.*"));
            });

            it("interactively generates + pushes a missing mintable secret before deploying", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    // Remote has no secrets → the core LUNORA_ADMIN_TOKEN is missing + mintable.
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                const argv = calls.map((call) => call.descriptor.args.join(" "));

                expect(result.code).toBe(0);
                // The mintable secret was generated + pushed (via stdin) before the deploy spawn.
                expect(argv.some((line) => line.includes("wrangler secret put LUNORA_ADMIN_TOKEN"))).toBe(true);
                expect(argv.some((line) => line.includes("wrangler deploy"))).toBe(true);
            });

            it("records a single key whose `secret put` failed, since the write may still have landed", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                // One missing key, so no bulk request: the lone `secret put` exits non-zero.
                const { calls, spawner } = createRecordingSpawner(1);
                const { logger, warns } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                const put = calls.find((call) => call.descriptor.args.join(" ").includes("secret put LUNORA_ADMIN_TOKEN"));

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).toContain(`LUNORA_ADMIN_TOKEN="${put?.descriptor.input ?? "missing"}"`);
                // No bulk request was sent, so none may be blamed.
                expect(warns.join("\n")).not.toContain("bulk push");
            });

            it("aborts an interactive deploy when the confirmed secret push fails instead of deploying anyway", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                // Every spawn (including the confirmed `wrangler secret put`) fails.
                const { calls, spawner } = createRecordingSpawner(1);
                const { errors, logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                // Never reached the wrangler deploy spawn — a failed secret push must
                // not fall through to shipping a worker still missing that secret.
                expect(calls.some((call) => call.descriptor.args.join(" ").includes("wrangler deploy"))).toBe(false);
                expect(errors.some((line) => line.includes("failed to push required secret"))).toBe(true);
            });

            it("launches wrangler through npx (secret-push + deploy) when the project declares npm", async () => {
                expect.assertions(5);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                // `detectPackageManager` reads the nearest package.json's `packageManager`.
                // The manifest must also declare the fixture's add-ons: this schema has
                // `.global()` tables, and codegen's required-package gate reads a manifest
                // that exists as authoritative ("declares nothing"), not as "cannot tell".
                writeFileSync(
                    join(workdir, "package.json"),
                    `{ "dependencies": { "@lunora/d1": "*", "@lunora/storage": "*" }, "packageManager": "npm@10.9.0" }\n`,
                    "utf8",
                );

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(0);

                // Every wrangler invocation now goes through `npx -- wrangler …`.
                const secretPush = calls.find((call) => call.descriptor.args.includes("secret"));
                const deploySpawn = calls.find((call) => call.descriptor.args.includes("deploy"));

                // The secret value travels over stdin (`input`), never on argv.
                expect(secretPush?.descriptor).toMatchObject({ args: ["--", "wrangler", "secret", "put", "LUNORA_ADMIN_TOKEN"], command: "npx" });
                expect(typeof secretPush?.descriptor.input).toBe("string");
                expect(secretPush?.descriptor.args).not.toContain(secretPush?.descriptor.input);

                expect(deploySpawn?.descriptor).toMatchObject({ args: ["--", "wrangler", "deploy"], command: "npx" });
            });

            it("aborts a non-interactive deploy when a required secret is missing on the target", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: false,
                    logger,
                    // Worker exists (ok) but has no secrets → can't prompt → must abort.
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                // Never reached the wrangler deploy spawn.
                expect(calls.some((call) => call.descriptor.args.join(" ").includes("wrangler deploy"))).toBe(false);
                expect(errors.some((line) => line.includes("missing required secret"))).toBe(true);
            });

            it("reports a missing required secret before building or pushing a container image", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(
                    join(workdir, "lunora", "containers.ts"),
                    `import { defineContainer } from "@lunora/container";
export const worker = defineContainer({ image: { build: "./services/worker" } });
`,
                    "utf8",
                );
                mkdirSync(join(workdir, "services", "worker"), { recursive: true });

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    dockerAvailable: () => true,
                    interactive: false,
                    logger,
                    railpackAvailable: () => true,
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(result.error).toMatch(/missing required secret\(s\) on the deploy target/u);
                // The railpack build and `wrangler containers push` both leave an image in the account's registry.
                expect(calls).toStrictEqual([]);
            });

            it("still prints the .dev.vars drift reminder when a required secret is missing", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(join(workdir, ".dev.vars"), 'APP_NAME="demo"\n', "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger, warns } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: false,
                    logger,
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                // An edited `.dev.vars` is the likeliest reason a secret is missing, so the reminder belongs ahead of the abort.
                expect(warns.some((line) => line.includes("does not push secrets"))).toBe(true);
            });

            // Every secret the app needs apart from its FCM keys, which each case decides.
            const DEPLOYED_WITHOUT_FCM_KEYS = ["LUNORA_ADMIN_TOKEN", "LUNORA_RELAY_SECRET", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];

            const writeNotifyWithFcm = (fcmValue: string): void => {
                writeFileSync(
                    join(workdir, "lunora", "notify.ts"),
                    `import { defineNotify, fcmFromEnv, webPushFromEnv } from "@lunora/notify";
const getAccessToken = async (): Promise<string> => "token-from-the-app";
export default defineNotify({ fcm: ${fcmValue}, webPush: (env) => webPushFromEnv(env) });
`,
                    "utf8",
                );
            };

            const deployWithSecrets = (names: ReadonlyArray<string>): ReturnType<typeof runDeployCommand> => {
                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                return runDeployCommand({
                    cwd: workdir,
                    interactive: false,
                    logger,
                    secretLister: () => Promise.resolve({ names: [...names], ok: true }),
                    spawner,
                });
            };

            it("deploys an fcm channel with its own getAccessToken without FCM_SERVICE_ACCOUNT", async () => {
                expect.assertions(1);

                writeNotifyWithFcm("(env) => ({ ...fcmFromEnv(env), getAccessToken })");

                const result = await deployWithSecrets([...DEPLOYED_WITHOUT_FCM_KEYS, "FCM_PROJECT_ID"]);

                expect(result.code).toBe(0);
            });

            it("asks an fcm channel with its own getAccessToken for FCM_PROJECT_ID", async () => {
                expect.assertions(2);

                writeNotifyWithFcm("(env) => ({ ...fcmFromEnv(env), getAccessToken })");

                const result = await deployWithSecrets(DEPLOYED_WITHOUT_FCM_KEYS);

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(result.error).toMatch(/missing required secret\(s\) on the deploy target: FCM_PROJECT_ID\./u);
            });

            it("still requires FCM_SERVICE_ACCOUNT when the fcm channel leaves its token to fcmFromEnv", async () => {
                expect.assertions(2);

                writeNotifyWithFcm("(env) => fcmFromEnv(env)");

                const result = await deployWithSecrets([...DEPLOYED_WITHOUT_FCM_KEYS, "FCM_PROJECT_ID"]);

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(result.error).toMatch(/missing required secret\(s\) on the deploy target: FCM_SERVICE_ACCOUNT\./u);
            });

            it("a staging deploy requires a secret-typed key declared only in .dev.vars.staging", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("staging"), "utf8");
                writeFileSync(join(workdir, ".dev.vars.staging"), 'STRIPE_API_KEY="x"\n', "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    env: "staging",
                    interactive: false,
                    logger,
                    secretLister: () => Promise.resolve({ names: [...DEPLOYED_WITHOUT_FCM_KEYS, "FCM_SERVICE_ACCOUNT", "FCM_PROJECT_ID"], ok: true }),
                    spawner,
                });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(result.error).toMatch(/missing required secret\(s\) on the deploy target: STRIPE_API_KEY\./u);
            });

            it("names only the missing keys in a non-interactive abort's fix, never a mint-everything generate and push", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("staging"), "utf8");
                writeFileSync(join(workdir, ".dev.vars.staging"), 'STRIPE_API_KEY="x"\n', "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();
                const deployed = [...DEPLOYED_WITHOUT_FCM_KEYS, "FCM_SERVICE_ACCOUNT", "FCM_PROJECT_ID"].filter((name) => name !== "LUNORA_ADMIN_TOKEN");

                const result = await runDeployCommand({
                    cwd: workdir,
                    env: "staging",
                    interactive: false,
                    logger,
                    secretLister: () => Promise.resolve({ names: deployed, ok: true }),
                    spawner,
                });

                // An unscoped `env generate --set` mints every generatable key and `env push` uploads them all,
                // rotating the ones already live on the target.
                expect(result.error).not.toMatch(/env generate --set|env push/u);
                expect(result.error).toContain(
                    `\`wrangler secret bulk --env staging < secrets.json\`, where secrets.json is ${JSON.stringify({ LUNORA_ADMIN_TOKEN: "<value>", STRIPE_API_KEY: "<value>" })}`,
                );
                expect(result.error).toContain("LUNORA_ADMIN_TOKEN can be any random value");
                // A provider-issued key cannot be generated, so a random value is never suggested for it.
                expect(result.error).not.toMatch(/STRIPE_API_KEY can be/u);
            });

            it("refuses to mint for an environment whose values cannot be recorded locally, before asking or pushing", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("example"), "utf8");

                const { calls, spawner } = createRecordingSpawner();
                const { logger } = silentLogger();
                const confirm = vi.fn<(message: string) => Promise<boolean>>(() => Promise.resolve(true));

                const result = await runDeployCommand({
                    cwd: workdir,
                    env: "example",
                    interactive: true,
                    logger,
                    secretConfirm: confirm,
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).not.toBe(0);
                expect(result.error).toMatch(/cannot be recorded/u);
                expect(confirm).not.toHaveBeenCalled();
                expect(calls.some((call) => /secret (?:put|bulk)/u.test(call.descriptor.args.join(" ")))).toBe(false);
            });

            it("records the pushed value and keeps the local one when a per-key retry after a failed bulk push throws", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                writeFileSync(join(workdir, ".dev.vars"), 'AUTH_SECRET="local"\n', "utf8");

                const calls: RecordedSpawn[] = [];
                let puts = 0;
                // Bulk exits non-zero, then the spawner itself rejects on the second put (a spawn error).
                const spawner: Spawner = (descriptor) => {
                    calls.push({ descriptor });

                    if (descriptor.args.includes("bulk")) {
                        return Promise.resolve({ code: 1 });
                    }

                    if (descriptor.args.join(" ").includes("secret put")) {
                        puts += 1;

                        return puts === 2 ? Promise.reject(new Error("spawn EAGAIN")) : Promise.resolve({ code: 0 });
                    }

                    return Promise.resolve({ code: 0 });
                };
                const { logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    interactive: true,
                    logger,
                    secretConfirm: () => Promise.resolve(true),
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });
                const bulkBody = JSON.parse(calls.find((call) => call.descriptor.args.includes("bulk"))?.descriptor.input ?? "{}") as Record<string, string>;
                const recorded = readFileSync(join(workdir, ".dev.vars"), "utf8");

                expect(result.code).not.toBe(0);
                expect(recorded).toContain(`LUNORA_ADMIN_TOKEN="${bulkBody.LUNORA_ADMIN_TOKEN ?? "missing"}"`);
                expect(recorded).toContain('AUTH_SECRET="local"');
            });

            it("a staging deploy's missing-secret remediation names --env staging, not --prod", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), validWranglerWithEnv("staging"), "utf8");

                const { spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    env: "staging",
                    interactive: false,
                    logger,
                    secretLister: () => Promise.resolve({ names: REGISTRY_SECRET_DEPLOYED, ok: true }),
                    spawner,
                });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(errors.some((line) => line.includes("wrangler secret bulk --env staging") && !line.includes("--prod"))).toBe(true);
            });
        });

        describe("platform-diagnostics / advisory gate", () => {
            /** Append an index referencing a column that doesn't exist — `index_references_unknown_field` is an ERROR-level advisory. */
            const addBogusIndexToSchema = (dir: string): void => {
                const schemaPath = join(dir, "lunora", "schema.ts");
                const schema = readFileSync(schemaPath, "utf8");
                const patched = schema.replace(
                    `.searchIndex("by_text", { field: "text", filterFields: ["channelId"] }),`,
                    `.searchIndex("by_text", { field: "text", filterFields: ["channelId"] })\n        .index("by_bogus", ["doesNotExist"]),`,
                );

                expect(patched).not.toBe(schema);

                writeFileSync(schemaPath, patched, "utf8");
            };

            it("deploys a clean project with the gate in place", async () => {
                expect.assertions(1);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner, strictAdvisories: true });

                expect(result.code).toBe(0);
            });

            it("aborts a strict deploy on an ERROR-level codegen advisory", async () => {
                expect.assertions(5);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                addBogusIndexToSchema(workdir);

                const { calls, spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner, strictAdvisories: true });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(calls).toHaveLength(0);
                expect(result.error).toContain("ERROR-level");
                expect(errors.some((line) => line.includes("index_references_unknown_field"))).toBe(true);
            });

            it("--no-strict-advisories deploys anyway despite the same ERROR-level advisory", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                addBogusIndexToSchema(workdir);

                const { spawner } = createRecordingSpawner();
                const { logger } = silentLogger();

                const result = await runDeployCommand({ cwd: workdir, logger, secretLister: noRemoteSecrets, spawner, strictAdvisories: false });

                expect(result.code).toBe(0);
            });

            it("aborts on an error-level platform diagnostic even with the advisory opt-out set", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                // The shipped `cloudflare` capability matrix rates every feature
                // native/emulated — never unsupported — so a real project can't
                // produce this diagnostic today. Layer it onto the REAL codegen
                // result (one call only) so the rest of the pipeline still sees a
                // valid `CodegenResult`.
                const actual = await vi.importActual<typeof import("@lunora/codegen")>("@lunora/codegen");
                const diagnostic: PlatformDiagnostic = {
                    level: "error",
                    message: `ctx.ai is used, but target "cloudflare" does not support it`,
                    name: "platform_unsupported_feature",
                    remediation: "remove the usage, or choose a target that supports it",
                    target: "cloudflare",
                };

                vi.mocked(runCodegen).mockImplementationOnce((options): CodegenResult => {
                    return { ...actual.runCodegen(options), platformDiagnostics: [diagnostic] };
                });

                const { calls, spawner } = createRecordingSpawner();
                const { errors, logger } = silentLogger();

                const result = await runDeployCommand({
                    cwd: workdir,
                    logger,
                    secretLister: noRemoteSecrets,
                    spawner,
                    // The opt-out downgrades ERROR advisories, never platform
                    // diagnostics — those mean the emitted surface doesn't match
                    // what the target can actually serve.
                    strictAdvisories: false,
                });

                expect(result.code).toBe(EXIT_CODE.USAGE);
                expect(calls).toHaveLength(0);
                expect(result.error).toContain("ctx.ai");
                expect(errors.some((line) => line.includes("platform_unsupported_feature"))).toBe(true);
            });
        });
    });
});
