import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { CLOUDFLARE_CLI_CONFIG_WARNING_ENV } from "@lunora/config/cloudflare";
import type { Compiler, Stats } from "@rspack/core";
import { rspack } from "@rspack/core";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { lunoraRspack } from "../src/index";
import { resolveOptions } from "../src/options";
import { LunoraRspackPlugin } from "../src/plugin";
import { createFixture, SCHEMA, SCHEMA_WITH_ERROR_ADVISORY, SCHEMA_WITH_GLOBAL, WRANGLER } from "./fixture";

/**
 * End-to-end coverage against a REAL `@rspack/core` compiler.
 *
 * This suite exists because a hand-rolled compiler double cannot be trusted to
 * reproduce the compiler's own lifecycle. The first version of this package set
 * `watchMode` on a fake compiler *before* calling `apply()` and every unit test
 * passed — while the real compiler, which assigns `watchMode` in `watch()` long
 * after `apply()` runs inside `createCompiler()`, took the opposite branch every
 * time. Two shipped behaviours (dev-var scaffolding, watch-mode escalation) were
 * dead or inverted underneath a green suite.
 *
 * So: real compiler, real filesystem, real hook ordering. Nothing here is a
 * double.
 */

/** The advisory a deliberately-broken schema raises; matched in two places. */
const ERROR_ADVISORY_RE = /ERROR-level.*index_references_unknown_field/u;

/** Per-test timeout for every real-compiler test in this file. */
const TEST_TIMEOUT_MS = 60_000;

/**
 * How long a watch session may take to reach the build count its test expects.
 * Kept well inside {@link TEST_TIMEOUT_MS}, so a stalled session fails with the
 * builds it did see — and is torn down — rather than as a bare test timeout.
 */
const WATCH_DEADLINE_MS = TEST_TIMEOUT_MS - 20_000;

/**
 * Backdate every file and directory under `root` by a minute, so a watcher that
 * starts now does not count the fixture's own writes as changes. The next build
 * then comes only from what changes after `watch()`: the test's edit, or the
 * plugin's own codegen and binding-reconcile output.
 */
const ageFixture = (root: string): void => {
    const past = new Date(Date.now() - 60_000);

    for (const path of [root, ...readdirSync(root, { encoding: "utf8", recursive: true }).map((entry) => join(root, entry))]) {
        utimesSync(path, past, past);
    }
};

/** A fixture removed once the test finishes — after any watch session on it has closed. */
const fixture = (...args: Parameters<typeof createFixture>): string => {
    const root = createFixture(...args);

    onTestFinished(() => {
        rmSync(root, { force: true, recursive: true });
    });

    return root;
};

/** A production (one-shot) compiler over `root`, with the plugin applied. */
const productionCompiler = (root: string, wranglerArgs?: string[]): Compiler =>
    rspack({
        context: root,
        entry: "./index.js",
        mode: "production",
        output: { path: join(root, "dist") },
        plugins: [
            wranglerArgs === undefined ? lunoraRspack({ projectRoot: root }) : new LunoraRspackPlugin(resolveOptions({ projectRoot: root }), wranglerArgs),
        ],
    });

/** Run a compiler once and resolve its stats. */
const runOnce = async (compiler: Compiler): Promise<Stats> =>
    new Promise<Stats>((resolve, reject) => {
        compiler.run((error, stats) => {
            compiler.close(() => {
                if (error) {
                    reject(error);

                    return;
                }

                resolve(stats as Stats);
            });
        });
    });

/** A `.dev.vars` line setting the scheduler origin. */
const originLine = (value: string): string => `LUNORA_ORIGIN_URL=${JSON.stringify(value)}\n`;

/** The `console.warn` lines about a Cloudflare CLI config, from a spy. */
const cfWarnings = (warn: { mock: { calls: unknown[][] } }): string[] =>
    warn.mock.calls.map(([message]) => String(message)).filter((message) => message.includes("cloudflare.config.ts"));

/** The compilation's error messages, as plain strings. */
const errorsOf = (stats: Stats): string[] => stats.toJson({ all: false, errors: true }).errors?.map((entry) => entry.message ?? "") ?? [];

/** Promisified `Watching#close` — module scope so the teardown chain stays flat. */
const closeWatching = async (watching: { close: (callback: () => void) => void }): Promise<void> =>
    new Promise((resolve) => {
        watching.close(() => {
            resolve();
        });
    });

/** Promisified `Compiler#close`. Leaving either open keeps the vitest worker alive. */
const closeCompiler = async (compiler: Compiler): Promise<void> =>
    new Promise((resolve) => {
        compiler.close(() => {
            resolve();
        });
    });

/**
 * Watch `root`, run `act(n)` after build `n`, and resolve with every build's
 * error list plus the total build count.
 *
 * `settleMs` is spent idle AFTER the last build the test expects, which is how
 * a regeneration cascade is detected: an unterminated one keeps producing
 * builds through that window.
 *
 * The session is closed when the test finishes, whatever the outcome: one that
 * outlives its test keeps rebuilding, and its late assertions land in the next.
 */
const watchRun = async (
    root: string,
    act: (buildNumber: number) => void,
    options: { expectedBuilds: number; schemaDir?: string; settleMs: number; wranglerArgs?: string[] },
): Promise<{ builds: string[][]; devVarsExists: boolean }> =>
    new Promise((resolve, reject) => {
        ageFixture(root);

        const compiler = rspack({
            context: root,
            entry: "./index.js",
            mode: "development",
            output: { path: join(root, "dist") },
            plugins: [new LunoraRspackPlugin(resolveOptions({ projectRoot: root, schemaDir: options.schemaDir }), options.wranglerArgs)],
        });

        const builds: string[][] = [];
        let settleTimer: NodeJS.Timeout | undefined;
        let deadline: NodeJS.Timeout | undefined;
        let watching: ReturnType<typeof compiler.watch> | undefined;
        let closing: Promise<void> | undefined;

        const teardown = async (): Promise<void> => {
            closing ??= (async () => {
                clearTimeout(settleTimer);
                clearTimeout(deadline);

                if (watching !== undefined) {
                    await closeWatching(watching);
                }

                await closeCompiler(compiler);
            })();

            await closing;
        };

        onTestFinished(teardown);

        const fail = (reason: Error): void => {
            teardown()
                .finally(() => {
                    reject(reason);
                })
                .catch(reject);
        };

        deadline = setTimeout(() => {
            fail(
                new Error(
                    `watch session reached ${String(builds.length)} of ${String(options.expectedBuilds)} expected builds in ${String(WATCH_DEADLINE_MS)}ms — ` +
                        `the edit after build ${String(builds.length)} started no rebuild. Errors per build so far: ${JSON.stringify(builds)}`,
                ),
            );
        }, WATCH_DEADLINE_MS);

        // Read `.dev.vars` before tearing down: the teardown removes nothing, but
        // reading first keeps the assertion independent of close ordering.
        const finish = (): void => {
            const devVarsExists = existsSync(join(root, ".dev.vars"));

            // `teardown` only awaits close callbacks, which never fail, so settling
            // in `finally` is settling after a completed close.
            teardown()
                .finally(() => {
                    resolve({ builds, devVarsExists });
                })
                .catch(reject);
        };

        watching = compiler.watch({ aggregateTimeout: 50, poll: false }, (error, stats) => {
            if (closing !== undefined) {
                return;
            }

            if (error) {
                fail(error);

                return;
            }

            builds.push(errorsOf(stats as Stats));

            if (builds.length < options.expectedBuilds) {
                act(builds.length);

                return;
            }

            clearTimeout(deadline);
            clearTimeout(settleTimer);
            settleTimer = setTimeout(finish, options.settleMs);
        });
    });

describe("rspack build (real compiler)", () => {
    // `LUNORA_CODEGEN=0` must not silence it: the warning is the first thing a
    // session does, ahead of every codegen and validation switch.
    it.each([
        ["", "codegen on"],
        ["0", "LUNORA_CODEGEN=0"],
    ])(
        "warns about a cloudflare.config.ts on a one-shot build (LUNORA_CODEGEN=%j, %s)",
        async (codegen) => {
            expect.assertions(2);

            vi.stubEnv(CLOUDFLARE_CLI_CONFIG_WARNING_ENV, "");
            vi.stubEnv("LUNORA_CODEGEN", codegen);

            const root = fixture();

            writeFileSync(join(root, "cloudflare.config.ts"), "export default {};\n", "utf8");

            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

            try {
                await runOnce(productionCompiler(root));

                expect(cfWarnings(warn)).toHaveLength(1);
                expect(cfWarnings(warn)[0]).toContain("https://github.com/anolilab/lunora/issues/964");
            } finally {
                warn.mockRestore();
                vi.unstubAllEnvs();
            }
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "generates the API surface and emits the bundle",
        async () => {
            expect.assertions(3);

            const root = fixture();
            const stats = await runOnce(productionCompiler(root));

            expect(errorsOf(stats)).toStrictEqual([]);
            expect(readFileSync(join(root, "lunora", "_generated", "api.ts"), "utf8")).toContain("list: FunctionReference");
            expect(existsSync(join(root, "dist", "main.js"))).toBe(true);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "writes the D1 binding a .global() table implies into wrangler.jsonc",
        async () => {
            expect.assertions(2);

            const root = fixture({ dependencies: { "@lunora/d1": "*" }, schema: SCHEMA_WITH_GLOBAL });
            const stats = await runOnce(productionCompiler(root));

            expect(errorsOf(stats)).toStrictEqual([]);

            // Read the config back rather than merely asserting the build succeeded:
            // provisioning could no-op and validation could stop requiring `DB`, and a
            // pass/fail assertion alone would not notice either.
            expect(readFileSync(join(root, "wrangler.jsonc"), "utf8")).toContain("d1_databases");
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "fails the build on an ERROR-level advisory, and emits no bundle",
        async () => {
            expect.assertions(2);

            const root = fixture({ schema: SCHEMA_WITH_ERROR_ADVISORY });
            const stats = await runOnce(productionCompiler(root));

            expect(errorsOf(stats).join("\n")).toMatch(ERROR_ADVISORY_RE);

            // A reported error is only a real gate if it also stops the output: an
            // advisory says a call throws at runtime, so shipping the bundle anyway
            // would make the gate cosmetic.
            expect(existsSync(join(root, "dist", "main.js"))).toBe(false);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "keeps generating under LUNORA_CODEGEN=0, so the production gate still fires",
        async () => {
            expect.assertions(2);

            const root = fixture({ schema: SCHEMA_WITH_ERROR_ADVISORY });

            // `LUNORA_CODEGEN` is a dev switch. If a one-shot build honoured it, an app
            // could ship against a surface its target cannot serve — green the whole
            // way — because someone exported a variable in a shell profile.
            vi.stubEnv("LUNORA_CODEGEN", "0");

            try {
                const stats = await runOnce(productionCompiler(root));

                expect(errorsOf(stats).join("\n")).toMatch(ERROR_ADVISORY_RE);
                expect(existsSync(join(root, "lunora", "_generated"))).toBe(true);
            } finally {
                vi.unstubAllEnvs();
            }
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "reports a wrangler config that cannot satisfy the schema without crashing the compiler",
        async () => {
            expect.assertions(1);

            const root = fixture({ wrangler: false });
            const stats = await runOnce(productionCompiler(root));

            expect(errorsOf(stats).join("\n")).toContain("wrangler.jsonc not found");
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "validates the top-level config on a one-shot build, whatever --env the dev worker is given",
        async () => {
            expect.assertions(1);

            vi.stubEnv("CLOUDFLARE_ENV", "");

            const root = fixture();

            // The staging block declares no SHARD; the top level the build ships does.
            writeFileSync(
                join(root, "wrangler.jsonc"),
                WRANGLER.replace('["ShardDO"] }]', '["ShardDO"] }],\n    "env": { "staging": { "name": "lunora-app-staging" } }'),
                "utf8",
            );

            try {
                const stats = await runOnce(productionCompiler(root, ["--env", "staging"]));

                expect(errorsOf(stats).join("\n")).not.toContain("SHARD");
            } finally {
                vi.unstubAllEnvs();
            }
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "reports a codegen crash as a build error rather than rejecting the hook",
        async () => {
            expect.assertions(1);

            const root = fixture();

            writeFileSync(join(root, "lunora", "schema.ts"), "export const schema = notDefineSchema(;\n", "utf8");

            // A rejected `beforeCompile` takes a watch session down with it. Even in a
            // one-shot build the failure has to arrive as a compilation error, because
            // that is the single path both modes share.
            const stats = await runOnce(productionCompiler(root));

            expect(errorsOf(stats)).not.toStrictEqual([]);
        },
        TEST_TIMEOUT_MS,
    );
});

describe("rspack watch (real compiler)", () => {
    it(
        "rebuilds on a newly added function file and settles, with no regeneration cascade",
        async () => {
            expect.assertions(3);

            const root = fixture();

            const { builds } = await watchRun(
                root,
                () => {
                    writeFileSync(
                        join(root, "lunora", "ping.ts"),
                        'import { query } from "./_generated/server";\n\nexport const ping = query({ args: {}, handler: async () => "pong" });\n',
                        "utf8",
                    );
                },
                { expectedBuilds: 2, settleMs: 2500 },
            );

            // Discovered without being imported from anywhere — the reason the whole
            // schema directory is watched rather than a file list.
            expect(readFileSync(join(root, "lunora", "_generated", "api.ts"), "utf8")).toContain("ping");
            expect(builds.flat()).toStrictEqual([]);

            // Codegen's own writes land inside the watched directory, and the first
            // pass reconciles an inferred binding into the watched `wrangler.jsonc`.
            // Three builds is the ceiling: the initial one, the new file, and that
            // one-time reconcile write. Settling at all inside the window is the
            // assertion — an ungated cascade keeps building through it.
            expect(builds.length).toBeLessThanOrEqual(3);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "does not let a postcodegen hook that rewrites generated output loop forever",
        async () => {
            expect.assertions(1);

            const root = fixture({
                scripts: { postcodegen: String.raw`node -e "require('fs').appendFileSync('lunora/_generated/api.ts', '// formatted\n')"` },
            });

            const { builds } = await watchRun(
                root,
                () => {
                    writeFileSync(join(root, "lunora", "schema.ts"), `${SCHEMA}\n// touched\n`, "utf8");
                },
                { expectedBuilds: 2, settleMs: 4000 },
            );

            // The documented guarantee: "a postcodegen that writes under lunora/ will
            // not retrigger the dev watchers". Before the source-fingerprint gate this
            // measured 73 builds in 25 seconds, each spawning a subprocess.
            expect(builds.length).toBeLessThanOrEqual(3);
        },
        TEST_TIMEOUT_MS,
    );

    // Under `LUNORA_CODEGEN=0` a watch pass returns before any codegen work, and
    // the warning used to sit behind that return.
    it.each([
        ["", "codegen on"],
        ["0", "LUNORA_CODEGEN=0"],
    ])(
        "warns about a cloudflare.config.ts once per session, not on every pass (LUNORA_CODEGEN=%j, %s)",
        async (codegen) => {
            expect.assertions(2);

            vi.stubEnv(CLOUDFLARE_CLI_CONFIG_WARNING_ENV, "");
            vi.stubEnv("LUNORA_CODEGEN", codegen);

            const root = fixture();

            writeFileSync(join(root, "cloudflare.config.ts"), "export default {};\n", "utf8");

            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

            try {
                const { builds } = await watchRun(
                    root,
                    () => {
                        // Release the process-tree guard, so only the plugin calling it
                        // from its once-per-session slot (not every pass) keeps the
                        // rebuild's pass quiet.
                        vi.stubEnv(CLOUDFLARE_CLI_CONFIG_WARNING_ENV, "");
                        writeFileSync(join(root, "lunora", "schema.ts"), `${SCHEMA}\n// touched\n`, "utf8");
                    },
                    { expectedBuilds: 2, settleMs: 2000 },
                );

                expect(builds.length).toBeGreaterThanOrEqual(2);
                expect(cfWarnings(warn)).toHaveLength(1);
            } finally {
                warn.mockRestore();
                vi.unstubAllEnvs();
            }
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "warns once when a cloudflare.config.ts appears mid-session, and never repeats it",
        async () => {
            expect.assertions(3);

            vi.stubEnv(CLOUDFLARE_CLI_CONFIG_WARNING_ENV, "");

            const root = fixture();
            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
            const warningsAfterBuild: number[] = [];

            try {
                const { builds } = await watchRun(
                    root,
                    (buildNumber) => {
                        warningsAfterBuild.push(cfWarnings(warn).length);

                        if (buildNumber === 1) {
                            // Session started clean; now `cf migrate` runs in another terminal.
                            writeFileSync(join(root, "cloudflare.config.ts"), "export default {};\n", "utf8");
                        } else {
                            // Release the process-tree guard: only the session's own
                            // "already warned" state may keep this pass quiet.
                            vi.stubEnv(CLOUDFLARE_CLI_CONFIG_WARNING_ENV, "");
                        }

                        writeFileSync(join(root, "lunora", "schema.ts"), `${SCHEMA}\n// touched ${String(buildNumber)}\n`, "utf8");
                    },
                    { expectedBuilds: 3, settleMs: 2000 },
                );

                expect(builds.length).toBeGreaterThanOrEqual(3);
                // Nothing before the file existed; exactly one after the pass that saw it.
                expect(warningsAfterBuild).toStrictEqual([0, 1]);
                expect(cfWarnings(warn)).toHaveLength(1);
            } finally {
                warn.mockRestore();
                vi.unstubAllEnvs();
            }
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "warns about a cloudflare.config.ts that appears mid-session even when the rebuild only touched app code",
        async () => {
            expect.assertions(1);

            vi.stubEnv(CLOUDFLARE_CLI_CONFIG_WARNING_ENV, "");

            const root = fixture();
            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

            try {
                // An app-code rebuild skips the codegen pass outright (nothing it reads
                // moved), but the Cloudflare CLI warning is asked on every compile. The
                // first edit only lets the first pass's own writes settle, so the build
                // that sees the new file is a pure app-code one.
                await watchRun(
                    root,
                    (buildNumber) => {
                        if (buildNumber === 2) {
                            writeFileSync(join(root, "cloudflare.config.ts"), "export default {};\n", "utf8");
                        }

                        writeFileSync(join(root, "index.js"), `console.log(${String(buildNumber)});\n`, "utf8");
                    },
                    { expectedBuilds: 3, settleMs: 1000 },
                );

                expect(cfWarnings(warn)).toHaveLength(1);
            } finally {
                warn.mockRestore();
                vi.unstubAllEnvs();
            }
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "scaffolds .dev.vars, which only runs when watchMode is actually true",
        async () => {
            expect.assertions(3);

            const root = fixture();

            writeFileSync(join(root, ".dev.vars"), "EXISTING=1\n", "utf8");

            const { builds, devVarsExists } = await watchRun(
                root,
                () => {
                    writeFileSync(join(root, "lunora", "schema.ts"), `${SCHEMA}\n// touched\n`, "utf8");
                },
                { expectedBuilds: 2, settleMs: 2000 },
            );

            expect(devVarsExists).toBe(true);

            // `WORKER_ENV` is the step a BYO-worker project needs and the Vite plugin
            // owns. Its presence proves `prepareDevSession` ran at all — it is
            // unreachable whenever `watchMode` is read before `watch()` assigns it.
            expect(readFileSync(join(root, ".dev.vars"), "utf8")).toContain("WORKER_ENV");
            expect(builds.flat()).toStrictEqual([]);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "re-runs the wrangler check when .dev.vars changes, since a watch pass counts its vars",
        async () => {
            expect.assertions(2);

            const root = fixture();
            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

            writeFileSync(
                join(root, "wrangler.jsonc"),
                WRANGLER.replace(
                    '[{ "name": "SHARD", "class_name": "ShardDO" }]',
                    '[{ "name": "SHARD", "class_name": "ShardDO" }, { "name": "SCHEDULER", "class_name": "SchedulerDO" }]',
                ).replace('["ShardDO"]', '["ShardDO", "SchedulerDO"]'),
                "utf8",
            );
            writeFileSync(join(root, ".dev.vars"), originLine("http://localhost:5173"), "utf8");

            const originWarnings = (): string[] =>
                warn.mock.calls.map(([message]) => String(message)).filter((message) => message.includes("LUNORA_ORIGIN_URL"));

            let warningsBeforeEdit: string[] | undefined;

            try {
                await watchRun(
                    root,
                    (buildNumber) => {
                        // Build 1's own writes (inferred bindings) can move the fingerprint, so the
                        // first edit only lets them settle; the next build is then a pure local-env edit.
                        if (buildNumber === 1) {
                            writeFileSync(join(root, "index.js"), "console.log(1);\n", "utf8");
                        }

                        if (buildNumber === 2) {
                            warningsBeforeEdit = originWarnings();

                            // Only the local env changes: schema, tsconfig and wrangler config are untouched.
                            writeFileSync(join(root, ".dev.vars"), originLine(""), "utf8");
                        }
                    },
                    { expectedBuilds: 3, settleMs: 1000 },
                );

                expect(warningsBeforeEdit).toStrictEqual([]);
                expect(originWarnings()).toHaveLength(1);
            } finally {
                warn.mockRestore();
            }
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "checks the local env of the environment the worker is spawned with (--env), not CLOUDFLARE_ENV",
        async () => {
            expect.assertions(2);

            vi.stubEnv("CLOUDFLARE_ENV", "");

            const root = fixture();
            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

            writeFileSync(
                join(root, "wrangler.jsonc"),
                WRANGLER.replace(
                    '[{ "name": "SHARD", "class_name": "ShardDO" }]',
                    '[{ "name": "SHARD", "class_name": "ShardDO" }, { "name": "SCHEDULER", "class_name": "SchedulerDO" }]',
                ).replace('["ShardDO"]', '["ShardDO", "SchedulerDO"]'),
                "utf8",
            );
            writeFileSync(join(root, ".dev.vars.staging"), originLine("http://localhost:5173"), "utf8");

            const originWarnings = (): string[] =>
                warn.mock.calls.map(([message]) => String(message)).filter((message) => message.includes("LUNORA_ORIGIN_URL"));

            try {
                await watchRun(root, () => {}, { expectedBuilds: 1, settleMs: 500, wranglerArgs: ["--env", "staging"] });

                // `--env staging` reads `.dev.vars.staging`, which sets the var.
                expect(originWarnings()).toStrictEqual([]);

                await watchRun(root, () => {}, { expectedBuilds: 1, settleMs: 500 });

                // Without it the worker reads `.dev.vars` (absent), so the var is unset.
                expect(originWarnings()).toHaveLength(1);
            } finally {
                warn.mockRestore();
                vi.unstubAllEnvs();
            }
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "keeps watching when the --config the worker is given cannot be read",
        async () => {
            expect.assertions(1);

            const root = fixture();

            // Exists, so it is read, and reading a directory throws.
            mkdirSync(join(root, "unreadable.jsonc"));

            const { builds } = await watchRun(root, () => {}, { expectedBuilds: 1, settleMs: 500, wranglerArgs: ["--config", "unreadable.jsonc"] });

            expect(builds.length).toBeGreaterThan(0);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "does not fail on an environment block of a wrangler.jsonc the worker does not run",
        async () => {
            expect.assertions(1);

            const root = fixture();
            const withStaging = (block: string): string => `{ "env": { "staging": ${block} },${WRANGLER.trimStart().slice(1)}`;

            // With both files and no `--config`, wrangler runs `wrangler.json`, whose block is fine.
            writeFileSync(join(root, "wrangler.jsonc"), withStaging("null"), "utf8");
            writeFileSync(join(root, "wrangler.json"), withStaging("{}"), "utf8");

            const { builds } = await watchRun(root, () => {}, { expectedBuilds: 1, settleMs: 500, wranglerArgs: ["--env", "staging"] });

            expect(builds.at(-1)).toStrictEqual([]);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "watches the files beside a --config it cannot read, so repairing that config reruns the pass",
        async () => {
            expect.assertions(1);

            const root = fixture();

            // Exists, so it is read, and reading a directory throws.
            mkdirSync(join(root, "alt", "wrangler.jsonc"), { recursive: true });

            // The session reaches build 3 only if the edit beside the selected config started a rebuild; `watchRun`
            // rejects at its deadline otherwise.
            const { builds } = await watchRun(
                root,
                (buildNumber) => {
                    // Build 1's own writes can move the fingerprint, so the first edit only lets them settle.
                    if (buildNumber === 1) {
                        writeFileSync(join(root, "index.js"), "console.log(1);\n", "utf8");
                    }

                    // Beside the selected config, not the project's: only a watcher that followed `--config` sees it.
                    if (buildNumber === 2) {
                        writeFileSync(join(root, "alt", ".dev.vars"), originLine("http://localhost:5173"), "utf8");
                    }
                },
                { expectedBuilds: 3, settleMs: 1000, wranglerArgs: ["--config", join("alt", "wrangler.jsonc")] },
            );

            expect(builds.length).toBeGreaterThanOrEqual(3);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "clears a wrangler failure once the config is fixed, without touching the schema",
        async () => {
            expect.assertions(2);

            const root = fixture({ wrangler: false });

            const { builds } = await watchRun(
                root,
                () => {
                    // Only `wrangler.jsonc` changes — the schema is untouched. The pass
                    // has to rerun anyway: its fingerprint covers the wrangler config,
                    // and a failed pass does not record one, so the stale finding is
                    // not replayed forever.
                    writeFileSync(join(root, "wrangler.jsonc"), WRANGLER, "utf8");
                },
                { expectedBuilds: 2, settleMs: 2500 },
            );

            expect(builds[0]?.join("\n")).toContain("wrangler.jsonc not found");
            expect(builds.at(-1)).toStrictEqual([]);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "rebuilds when a wrangler.jsonc appears beside an existing wrangler.json",
        async () => {
            expect.assertions(2);

            const root = fixture({ wrangler: false });

            writeFileSync(join(root, "wrangler.json"), WRANGLER, "utf8");

            // Settle the binding reconcile first: on a fresh fixture it writes INTO the
            // watched `wrangler.json`, which would start the next build by itself.
            await runOnce(productionCompiler(root));

            const { builds } = await watchRun(
                root,
                () => {
                    // `wrangler.jsonc` outranks `wrangler.json`, so creating one changes
                    // which config validation reads — here, one with no SHARD binding.
                    writeFileSync(join(root, "wrangler.jsonc"), '{ "name": "lunora-app" }\n', "utf8");
                },
                { expectedBuilds: 2, settleMs: 2500 },
            );

            expect(builds[0]).toStrictEqual([]);
            expect(builds.at(-1)?.join("\n")).toContain("SHARD");
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "re-runs the pass when lunora.config changes, since `codegen.exclude` decides which files the cached Project is seeded with",
        async () => {
            expect.assertions(1);

            // Every `postcodegen` run appends a line, so the file counts passes. The
            // config sits outside `lunora/`, so only registering it as a dependency of
            // the compilation and folding it into the fingerprint lets an edit reach codegen.
            const root = fixture({ scripts: { postcodegen: `node -e "require('fs').appendFileSync('.hook-runs', 'x')"` } });

            await runOnce(productionCompiler(root));

            await watchRun(
                root,
                () => {
                    // Cleared AFTER build 1, whose pass always runs the hook: only a second
                    // pass, started by the config edit, can bring the file back.
                    rmSync(join(root, ".hook-runs"), { force: true });
                    writeFileSync(join(root, "lunora.config.ts"), 'export default { codegen: { exclude: ["seed/**"] } };\n', "utf8");
                },
                { expectedBuilds: 2, settleMs: 2500 },
            );

            expect(existsSync(join(root, ".hook-runs"))).toBe(true);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "follows a `target` edit to another runnable target mid-watch, regenerating for the new one",
        async () => {
            expect.assertions(2);

            // `deliveryAuthorization` is a Cloudflare-only surface: codegen omits it for celld.
            const root = fixture();

            writeFileSync(join(root, "lunora.config.ts"), 'export default { target: "cloudflare" };\n', "utf8");

            const appPath = join(root, "lunora", "_generated", "app.ts");
            let beforeEdit = "";

            await watchRun(
                root,
                () => {
                    // Read on the first build's callback, when the cloudflare output is on disk.
                    beforeEdit = readFileSync(appPath, "utf8");
                    writeFileSync(join(root, "lunora.config.ts"), 'export default { target: "celld" };\n', "utf8");
                },
                { expectedBuilds: 2, settleMs: 2500 },
            );

            expect(beforeEdit).toContain("deliveryAuthorization");
            expect(readFileSync(appPath, "utf8")).not.toContain("deliveryAuthorization");
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "re-runs the pass when a lunora.config appears above a nested schema directory",
        async () => {
            expect.assertions(1);

            // The schema directory is `web/lunora`, so the nearest config codegen reads is
            // `web/lunora.config.ts`, which does not exist at the start.
            const root = fixture({ scripts: { postcodegen: `node -e "require('fs').appendFileSync('.hook-runs', 'x')"` } });

            mkdirSync(join(root, "web"));
            renameSync(join(root, "lunora"), join(root, "web", "lunora"));

            // A one-shot pass first, so codegen's own writes land before the watch starts. Without
            // it, the writes after the first watch build fire a second build that runs the pass
            // with the nested config already in place, and the test passes with the watch broken.
            await runOnce(
                rspack({
                    context: root,
                    entry: "./index.js",
                    mode: "production",
                    output: { path: join(root, "dist") },
                    plugins: [lunoraRspack({ projectRoot: root, schemaDir: "web/lunora" })],
                }),
            );

            await watchRun(
                root,
                () => {
                    // Cleared AFTER build 1, whose pass always runs the hook: only a pass started
                    // by the new config can bring the file back.
                    rmSync(join(root, ".hook-runs"), { force: true });
                    writeFileSync(join(root, "web", "lunora.config.ts"), 'export default { codegen: { exclude: ["seed/**"] } };\n', "utf8");
                },
                { expectedBuilds: 2, schemaDir: "web/lunora", settleMs: 2500 },
            );

            expect(existsSync(join(root, ".hook-runs"))).toBe(true);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "re-runs the pass when a package.json appears between a nested schema directory and the config above it",
        async () => {
            expect.assertions(1);

            // `apps/lunora.config.ts` governs `apps/web/lunora` until `apps/web/package.json`
            // makes `apps/web/` the project boundary and cuts it off.
            const root = fixture({ scripts: { postcodegen: `node -e "require('fs').appendFileSync('.hook-runs', 'x')"` } });

            mkdirSync(join(root, "apps", "web"), { recursive: true });
            renameSync(join(root, "lunora"), join(root, "apps", "web", "lunora"));
            writeFileSync(join(root, "apps", "lunora.config.ts"), 'export default { codegen: { exclude: ["seed/**"] } };\n', "utf8");

            await runOnce(
                rspack({
                    context: root,
                    entry: "./index.js",
                    mode: "production",
                    output: { path: join(root, "dist") },
                    plugins: [lunoraRspack({ projectRoot: root, schemaDir: "apps/web/lunora" })],
                }),
            );

            await watchRun(
                root,
                () => {
                    rmSync(join(root, ".hook-runs"), { force: true });
                    writeFileSync(join(root, "apps", "web", "package.json"), "{}\n", "utf8");
                },
                { expectedBuilds: 2, schemaDir: "apps/web/lunora", settleMs: 2500 },
            );

            expect(existsSync(join(root, ".hook-runs"))).toBe(true);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "re-runs the pass when the target of a source symlinked from outside lunora/ changes",
        async () => {
            expect.assertions(1);

            const root = fixture({ scripts: { postcodegen: `node -e "require('fs').appendFileSync('.hook-runs', 'x')"` } });
            const outside = mkdtempSync(join(tmpdir(), "lunora-linked-"));
            const target = join(outside, "linked.ts");

            onTestFinished(() => {
                rmSync(outside, { force: true, recursive: true });
            });

            writeFileSync(target, "export const linked = 1;\n", "utf8");
            symlinkSync(target, join(root, "lunora", "linked.ts"));

            await runOnce(productionCompiler(root));

            await watchRun(
                root,
                () => {
                    // The edit lands under the target's path only, which the watch on `lunora/` does not cover.
                    rmSync(join(root, ".hook-runs"), { force: true });
                    writeFileSync(target, "export const linked = 2;\n", "utf8");
                },
                { expectedBuilds: 2, settleMs: 2500 },
            );

            expect(existsSync(join(root, ".hook-runs"))).toBe(true);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "re-runs the pass when a tsconfig.json appears nearer a nested schema directory",
        async () => {
            expect.assertions(1);

            // With the schema directory at `web/lunora`, a new `web/tsconfig.json` is the one
            // codegen resolves from then on. It does not exist yet, so only watching it as a
            // missing file starts a build, and only listing it as a pass input lets that build regenerate.
            const root = fixture({ scripts: { postcodegen: `node -e "require('fs').appendFileSync('.hook-runs', 'x')"` } });

            mkdirSync(join(root, "web"));
            renameSync(join(root, "lunora"), join(root, "web", "lunora"));

            await runOnce(
                rspack({
                    context: root,
                    entry: "./index.js",
                    mode: "production",
                    output: { path: join(root, "dist") },
                    plugins: [lunoraRspack({ projectRoot: root, schemaDir: "web/lunora" })],
                }),
            );

            await watchRun(
                root,
                () => {
                    rmSync(join(root, ".hook-runs"), { force: true });
                    writeFileSync(join(root, "web", "tsconfig.json"), '{ "compilerOptions": { "strict": true } }\n', "utf8");
                },
                { expectedBuilds: 2, schemaDir: "web/lunora", settleMs: 2500 },
            );

            expect(existsSync(join(root, ".hook-runs"))).toBe(true);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "stops re-running a pass that keeps failing on identical inputs",
        async () => {
            expect.assertions(2);

            // Every `postcodegen` run appends a line, so the file counts invocations.
            // It lives outside `lunora/` and is not the tsconfig or wrangler config, so
            // it never moves the fingerprint.
            const root = fixture({
                scripts: { postcodegen: `node -e "require('fs').appendFileSync('.hook-runs', 'x'); process.exit(1)"` },
            });

            await runOnce(productionCompiler(root));
            rmSync(join(root, ".hook-runs"), { force: true });

            const { builds } = await watchRun(
                root,
                (buildNumber) => {
                    // Each touch is a rebuild on UNCHANGED codegen inputs — editing app
                    // code while a hook is broken. A failed pass records no fingerprint
                    // so it retries, and without a cap every such save re-runs codegen
                    // and respawns the failing hook.
                    writeFileSync(join(root, "index.js"), `console.log("app");\n// ${String(buildNumber)}\n`, "utf8");
                },
                { expectedBuilds: 5, settleMs: 2000 },
            );

            // Bounded by MAX_FAILED_RETRIES, not by the number of rebuilds.
            expect(readFileSync(join(root, ".hook-runs"), "utf8").length).toBeLessThanOrEqual(2);

            // Capping the re-runs must not silently drop the error.
            expect(builds.at(-1)?.join("\n")).toContain("postcodegen");
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "retries a failed pass whose fix changes nothing the fingerprint covers",
        async () => {
            expect.assertions(2);

            // The hook fails until a sentinel appears. The sentinel sits OUTSIDE
            // `lunora/` and is not the tsconfig or the wrangler config, so creating it
            // changes no fingerprinted input — the pass can only rerun because a failed
            // one records no fingerprint. Recording it up front pinned the failure: the
            // stale finding replayed on every later compilation with no way to clear it.
            const root = fixture({ scripts: { postcodegen: `node -e "process.exit(require('fs').existsSync('.hook-ok') ? 0 : 1)"` } });

            // Settle the project first. The very first pass on a fresh fixture
            // reconciles an inferred binding INTO the watched `wrangler.jsonc`, which
            // moves the fingerprint on its own and would let the pass rerun for the
            // wrong reason — masking exactly what this test is for.
            await runOnce(productionCompiler(root));

            const { builds } = await watchRun(
                root,
                () => {
                    writeFileSync(join(root, ".hook-ok"), "", "utf8");
                    // `index.js` is rspack's entry, watched by rspack and absent from the
                    // fingerprint — it is what makes a rebuild happen at all here.
                    writeFileSync(join(root, "index.js"), 'console.log("app");\n// touched\n', "utf8");
                },
                { expectedBuilds: 2, settleMs: 2500 },
            );

            expect(builds[0]).not.toStrictEqual([]);
            expect(builds.at(-1)).toStrictEqual([]);
        },
        TEST_TIMEOUT_MS,
    );

    it(
        "logs an ERROR-level advisory without failing the rebuild",
        async () => {
            expect.assertions(1);

            const root = fixture();

            const { builds } = await watchRun(
                root,
                () => {
                    writeFileSync(join(root, "lunora", "schema.ts"), SCHEMA_WITH_ERROR_ADVISORY, "utf8");
                },
                { expectedBuilds: 2, settleMs: 2000 },
            );

            // The opposite of the production case above: a half-typed schema must not
            // take the watcher down, which is what a thrown finding would do.
            expect(builds.flat()).toStrictEqual([]);
        },
        TEST_TIMEOUT_MS,
    );
});
