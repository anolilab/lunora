import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, watch, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { runCodegen } from "@lunora/codegen";
import { consumeStudioWrite, STUDIO_WRITE_TEMP_SUFFIX } from "@lunora/config/studio-host";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { configDigest, startCodegenWatch } from "../../src/util/codegen-watch";
import type { Logger } from "../../src/util/logger";
import { createRecordingSpawner } from "../../src/util/spawn";

// eslint-disable-next-line vitest/prefer-import-in-mock -- `vi.mock(import("@lunora/codegen"), ...)` type-checks the mock's shape against the module's `default`-bearing type, which this partial re-export doesn't satisfy
vi.mock("@lunora/codegen", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@lunora/codegen")>();

    return { ...actual, runCodegen: vi.fn<typeof actual.runCodegen>() };
});

// Whether an event is the echo of a studio handler's write is `@lunora/config`'s
// to decide and test; here a test only says which answer it gets.
vi.mock(import("@lunora/config/studio-host"), async (importOriginal) => {
    const actual = await importOriginal();

    return { ...actual, consumeStudioWrite: vi.fn<typeof actual.consumeStudioWrite>() };
});

// Real by default; a test that needs exact events replaces one call with a listener it drives itself.
vi.mock(import("node:fs"), async (importOriginal) => {
    const actual = await importOriginal();

    return { ...actual, watch: vi.fn<typeof actual.watch>(actual.watch) as unknown as typeof actual.watch };
});

const silentLogger = (): { errors: string[]; logger: Logger; warns: string[] } => {
    const errors: string[] = [];
    const warns: string[] = [];

    return {
        errors,
        logger: {
            error: (message) => errors.push(message),
            info: () => {},
            success: () => {},
            warn: (message) => warns.push(message),
        },
        warns,
    };
};

/**
 * A project root with a `postcodegen` script — the only thing
 * `runPostCodegenHook` reads before deciding to spawn.
 */
const projectWithPostCodegen = (script = "echo done"): string => {
    const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-hook-"));

    writeFileSync(join(workdir, "package.json"), JSON.stringify({ name: "app", packageManager: "pnpm@9.0.0", scripts: { postcodegen: script } }), "utf8");
    writeFileSync(join(workdir, "schema.ts"), "", "utf8");

    return workdir;
};

describe("startCodegenWatch", () => {
    beforeEach(async () => {
        // Back to the REAL implementation between tests, not a bare stub: this
        // file is the only place `startCodegenWatch` runs end to end against
        // codegen, and the pre-existing `watchAvailable` cases below are what
        // covers that. Only the hook cases opt into a stub.
        const actual = await vi.importActual<typeof import("@lunora/codegen")>("@lunora/codegen");

        vi.mocked(runCodegen).mockReset();
        vi.mocked(runCodegen).mockImplementation(actual.runCodegen);

        const studioHost = await vi.importActual<typeof import("@lunora/config/studio-host")>("@lunora/config/studio-host");

        vi.mocked(consumeStudioWrite).mockReset();
        vi.mocked(consumeStudioWrite).mockImplementation(studioHost.consumeStudioWrite);

        const fs = await vi.importActual<typeof import("node:fs")>("node:fs");

        vi.mocked(watch).mockReset();
        vi.mocked(watch).mockImplementation(fs.watch);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
    });

    /** Counts the watcher's codegen runs, and resolves once the Nth has happened: the test waits on the run, not a poll. */
    const runCounter = (): { reached: (count: number) => Promise<void>; report: () => void } => {
        let runs = 0;
        const waiting = new Map<number, () => void>();

        return {
            report: (): void => {
                runs += 1;
                waiting.get(runs)?.();
            },
            reached: (count: number): Promise<void> =>
                new Promise((resolve) => {
                    if (runs >= count) {
                        resolve();
                    } else {
                        waiting.set(count, resolve);
                    }
                }),
        };
    };

    /** Stub codegen to a clean run, so a test can reach the hook without a real project. */
    const codegenSucceeds = (): void => {
        vi.mocked(runCodegen).mockReturnValue({ platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>);
    };

    it("forwards lazy function mode to startup codegen", async () => {
        expect.assertions(1);

        codegenSucceeds();

        const workdir = projectWithPostCodegen();
        const { spawner } = createRecordingSpawner();
        const { logger } = silentLogger();
        const handle = startCodegenWatch({ lazyFunctions: true, logger, lunoraDirectory: ".", projectRoot: workdir, spawner });

        try {
            await handle.ready;

            expect(runCodegen).toHaveBeenCalledWith(expect.objectContaining({ lazyFunctions: true }));
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("honors the lazy environment opt-in when its flag is absent", async () => {
        expect.assertions(1);

        vi.stubEnv("LUNORA_LAZY_FUNCTIONS", "1");
        codegenSucceeds();
        const workdir = projectWithPostCodegen();
        const { spawner } = createRecordingSpawner();
        const { logger } = silentLogger();
        const handle = startCodegenWatch({ logger, lunoraDirectory: ".", projectRoot: workdir, spawner });
        try {
            await handle.ready;

            expect(runCodegen).toHaveBeenCalledWith(expect.objectContaining({ lazyFunctions: true }));
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("reports a missing schema without building a codegen project", async () => {
        expect.assertions(2);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-noschema-"));
        const { errors, logger } = silentLogger();

        try {
            await startCodegenWatch({ logger, lunoraDirectory: ".", projectRoot: workdir }).close();

            expect(runCodegen).not.toHaveBeenCalled();
            expect(errors.join(" ")).toContain("schema.ts not found");
        } finally {
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("reuses one codegen project across runs and drops it after a failed run", async () => {
        expect.hasAssertions();

        // No `postcodegen` script, so no settle window delays the reruns.
        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-project-"));

        writeFileSync(join(workdir, "schema.ts"), "", "utf8");

        // Each run reports itself, so the test waits for the run its edit caused instead of polling the mock.
        const runs = runCounter();

        vi.mocked(runCodegen).mockImplementationOnce(() => {
            runs.report();
            throw new Error("schema.ts is not parseable");
        });
        vi.mocked(runCodegen).mockImplementation(() => {
            runs.report();

            return { platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>;
        });

        const projectOf = (call: number): unknown => vi.mocked(runCodegen).mock.calls[call]?.[0].project;
        const handle = startCodegenWatch({ debounceMs: 0, logger: silentLogger().logger, lunoraDirectory: ".", projectRoot: workdir });

        try {
            await handle.ready;

            writeFileSync(join(workdir, "schema.ts"), "// edit 1", "utf8");
            await runs.reached(2);

            writeFileSync(join(workdir, "schema.ts"), "// edit 2", "utf8");
            await runs.reached(3);

            expect(projectOf(0)).toBeDefined();
            expect(projectOf(1)).not.toBe(projectOf(0));
            expect(projectOf(2)).toBe(projectOf(1));
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("rebuilds the project when a tsconfig it extends changes", async () => {
        expect.assertions(2);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-extends-"));

        writeFileSync(join(workdir, "base.json"), JSON.stringify({ compilerOptions: { strict: false } }), "utf8");
        writeFileSync(join(workdir, "tsconfig.json"), JSON.stringify({ extends: "./base.json" }), "utf8");
        writeFileSync(join(workdir, "schema.ts"), "", "utf8");

        const runs = runCounter();
        vi.mocked(runCodegen).mockImplementation(() => {
            runs.report();

            return { platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>;
        });

        const projectOf = (call: number): unknown => vi.mocked(runCodegen).mock.calls[call]?.[0].project;
        const handle = startCodegenWatch({ debounceMs: 0, logger: silentLogger().logger, lunoraDirectory: ".", projectRoot: workdir });

        try {
            await handle.ready;

            // The extended file changes its settings; the selected tsconfig's own bytes do not.
            writeFileSync(join(workdir, "base.json"), JSON.stringify({ compilerOptions: { strict: true } }), "utf8");
            writeFileSync(join(workdir, "schema.ts"), "// edit", "utf8");
            await runs.reached(2);

            expect(projectOf(1)).toBeDefined();
            expect(projectOf(1)).not.toBe(projectOf(0));
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("rebuilds the project when the dependencies are installed again", async () => {
        expect.assertions(2);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-install-"));

        writeFileSync(join(workdir, "tsconfig.json"), JSON.stringify({}), "utf8");
        mkdirSync(join(workdir, "node_modules"), { recursive: true });
        writeFileSync(join(workdir, "node_modules", ".modules.yaml"), "layoutVersion: 5\n", "utf8");
        writeFileSync(join(workdir, "schema.ts"), "", "utf8");

        const runs = runCounter();
        vi.mocked(runCodegen).mockImplementation(() => {
            runs.report();

            return { platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>;
        });

        const projectOf = (call: number): unknown => vi.mocked(runCodegen).mock.calls[call]?.[0].project;
        const handle = startCodegenWatch({ debounceMs: 0, logger: silentLogger().logger, lunoraDirectory: ".", projectRoot: workdir });

        try {
            await handle.ready;

            // `pnpm install` rewrites its marker; the next schema save must not reuse declarations read before it.
            writeFileSync(join(workdir, "node_modules", ".modules.yaml"), "layoutVersion: 5\nupdated: true\n", "utf8");
            writeFileSync(join(workdir, "schema.ts"), "// edit", "utf8");
            await runs.reached(2);

            expect(projectOf(1)).toBeDefined();
            expect(projectOf(1)).not.toBe(projectOf(0));
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("rebuilds the project when the workspace above it is installed again", async () => {
        expect.assertions(2);

        // A pnpm workspace keeps its lockfile and `node_modules` at the root, above the project that `lunora dev` runs in.
        const workspace = mkdtempSync(join(tmpdir(), "lunora-cw-workspace-"));
        const projectRoot = join(workspace, "app");

        mkdirSync(projectRoot, { recursive: true });
        writeFileSync(join(workspace, "pnpm-lock.yaml"), "lockfileVersion: 9\n", "utf8");
        mkdirSync(join(workspace, "node_modules"), { recursive: true });
        writeFileSync(join(workspace, "node_modules", ".modules.yaml"), "layoutVersion: 5\n", "utf8");
        writeFileSync(join(projectRoot, "tsconfig.json"), JSON.stringify({}), "utf8");
        writeFileSync(join(projectRoot, "schema.ts"), "", "utf8");

        const runs = runCounter();
        vi.mocked(runCodegen).mockImplementation(() => {
            runs.report();

            return { platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>;
        });

        const projectOf = (call: number): unknown => vi.mocked(runCodegen).mock.calls[call]?.[0].project;
        const handle = startCodegenWatch({ debounceMs: 0, logger: silentLogger().logger, lunoraDirectory: ".", projectRoot });

        try {
            await handle.ready;

            writeFileSync(join(workspace, "node_modules", ".modules.yaml"), "layoutVersion: 5\nupdated: true\n", "utf8");
            writeFileSync(join(projectRoot, "schema.ts"), "// edit", "utf8");
            await runs.reached(2);

            expect(projectOf(1)).toBeDefined();
            expect(projectOf(1)).not.toBe(projectOf(0));
        } finally {
            await handle.close();
            rmSync(workspace, { force: true, recursive: true });
        }
    });

    it("rebuilds the project when the include globs of its tsconfig change", async () => {
        expect.assertions(2);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-include-edit-"));

        writeFileSync(join(workdir, "tsconfig.json"), JSON.stringify({ include: ["src"] }), "utf8");
        writeFileSync(join(workdir, "schema.ts"), "", "utf8");

        const runs = runCounter();
        vi.mocked(runCodegen).mockImplementation(() => {
            runs.report();

            return { platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>;
        });

        const projectOf = (call: number): unknown => vi.mocked(runCodegen).mock.calls[call]?.[0].project;
        const handle = startCodegenWatch({ debounceMs: 0, logger: silentLogger().logger, lunoraDirectory: ".", projectRoot: workdir });

        try {
            await handle.ready;

            writeFileSync(join(workdir, "tsconfig.json"), JSON.stringify({ include: ["lib"] }), "utf8");
            writeFileSync(join(workdir, "schema.ts"), "// edit", "utf8");
            await runs.reached(2);

            expect(projectOf(1)).toBeDefined();
            expect(projectOf(1)).not.toBe(projectOf(0));
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("keeps the project when a file the include globs newly match is added, until the next rebuild", async () => {
        expect.assertions(1);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-include-"));

        writeFileSync(join(workdir, "tsconfig.json"), JSON.stringify({ include: ["src", "schema.ts"] }), "utf8");
        mkdirSync(join(workdir, "src"), { recursive: true });
        writeFileSync(join(workdir, "src", "a.ts"), "export const a = 1;\n", "utf8");
        writeFileSync(join(workdir, "schema.ts"), "", "utf8");

        const runs = runCounter();
        vi.mocked(runCodegen).mockImplementation(() => {
            runs.report();

            return { platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>;
        });

        const projectOf = (call: number): unknown => vi.mocked(runCodegen).mock.calls[call]?.[0].project;
        const handle = startCodegenWatch({ debounceMs: 0, logger: silentLogger().logger, lunoraDirectory: ".", projectRoot: workdir });

        try {
            await handle.ready;

            // A new file under `src/` is matched by the include glob, but the settings-only check does not glob the tree on a save.
            writeFileSync(join(workdir, "src", "globals.d.ts"), "declare const x: number;", "utf8");
            writeFileSync(join(workdir, "schema.ts"), "// edit", "utf8");
            await runs.reached(2);

            expect(projectOf(1)).toBe(projectOf(0));
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("regenerates when a lunora.config beside the Lunora folder changes, since codegen reads its settings from it", async () => {
        expect.assertions(2);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-config-"));

        // A package.json marks the project root, which bounds the config search codegen does.
        writeFileSync(join(workdir, "package.json"), "{}", "utf8");
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "lunora", "schema.ts"), "", "utf8");
        writeFileSync(join(workdir, "lunora.config.ts"), "export default {};\n", "utf8");

        const runs = runCounter();
        vi.mocked(runCodegen).mockImplementation(() => {
            runs.report();

            return { platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>;
        });

        const handle = startCodegenWatch({ debounceMs: 0, logger: silentLogger().logger, lunoraDirectory: "lunora", projectRoot: workdir });

        try {
            await handle.ready;

            // The save changes the config's content, which is what codegen reads, so the digest moves and the listener regenerates.
            writeFileSync(join(workdir, "lunora.config.ts"), "export default { codegen: { lazyFunctions: true } };\n", "utf8");

            // The config folder's watch is registered with its listener. The listener is the observable point at which a save is
            // reported, so the test drives it directly rather than racing a real folder watch.
            const configListener = vi.mocked(watch).mock.calls.find((call) => call[0] === workdir && call.length === 2)?.[1] as
                | ((event: string, filename: string) => void)
                | undefined;

            expect(configListener).toBeDefined();

            configListener?.("change", "lunora.config.ts");
            await runs.reached(2);

            expect(vi.mocked(runCodegen).mock.calls.length).toBeGreaterThanOrEqual(2);
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("regenerates when the app's wrangler config changes, since codegen reads it too", async () => {
        expect.assertions(2);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-wrangler-"));

        writeFileSync(join(workdir, "package.json"), "{}", "utf8");
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "lunora", "schema.ts"), "", "utf8");
        writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "shop" }\n', "utf8");

        const runs = runCounter();
        vi.mocked(runCodegen).mockImplementation(() => {
            runs.report();

            return { platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>;
        });

        const handle = startCodegenWatch({ debounceMs: 0, logger: silentLogger().logger, lunoraDirectory: "lunora", projectRoot: workdir });

        try {
            await handle.ready;

            // A renamed Worker renames the companion Worker codegen emits for `studio.companion`.
            writeFileSync(join(workdir, "wrangler.jsonc"), '{ "name": "store" }\n', "utf8");

            const configListener = vi.mocked(watch).mock.calls.find((call) => call[0] === workdir && call.length === 2)?.[1] as
                | ((event: string, filename: string) => void)
                | undefined;

            expect(configListener).toBeDefined();

            configListener?.("change", "wrangler.jsonc");
            await runs.reached(2);

            expect(vi.mocked(runCodegen).mock.calls.length).toBeGreaterThanOrEqual(2);
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("regenerates on a config-folder event that reports no file name, rather than dropping it", async () => {
        expect.assertions(2);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-config-unnamed-"));

        writeFileSync(join(workdir, "package.json"), "{}", "utf8");
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "lunora", "schema.ts"), "", "utf8");

        const runs = runCounter();
        vi.mocked(runCodegen).mockImplementation(() => {
            runs.report();

            return { platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>;
        });

        const handle = startCodegenWatch({ debounceMs: 0, logger: silentLogger().logger, lunoraDirectory: "lunora", projectRoot: workdir });

        try {
            await handle.ready;

            const configListener = vi.mocked(watch).mock.calls.find((call) => call[0] === workdir && call.length === 2)?.[1] as
                | ((event: string, filename: string | null) => void)
                | undefined;

            expect(configListener).toBeDefined();

            configListener?.("rename", null);
            await runs.reached(2);

            expect(vi.mocked(runCodegen).mock.calls.length).toBeGreaterThanOrEqual(2);
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("digests the config content, so a rewrite of identical bytes is no change", () => {
        expect.assertions(3);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-digest-"));

        try {
            const config = join(workdir, "lunora.config.ts");
            const absent = configDigest([config]);

            writeFileSync(config, "export default {};\n", "utf8");
            const first = configDigest([config]);

            writeFileSync(config, "export default {};\n", "utf8");

            expect(configDigest([config])).toBe(first);
            expect(first).not.toBe(absent);

            writeFileSync(config, "export default { codegen: { lazyFunctions: true } };\n", "utf8");

            expect(configDigest([config])).not.toBe(first);
        } finally {
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("digests the creation of an empty config as a change, since an empty file and no file are different inputs", () => {
        expect.assertions(2);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-empty-"));

        try {
            const config = join(workdir, "lunora.config.ts");
            const absent = configDigest([config]);

            writeFileSync(config, "", "utf8");

            expect(configDigest([config])).not.toBe(absent);
            expect(configDigest([config])).toBe(configDigest([config]));
        } finally {
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    it("says so, and keeps the Lunora folder watch, when a config folder cannot be watched", async () => {
        expect.assertions(3);

        const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-config-fail-"));

        writeFileSync(join(workdir, "package.json"), "{}", "utf8");
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "lunora", "schema.ts"), "", "utf8");

        const runs = runCounter();
        vi.mocked(runCodegen).mockImplementation(() => {
            runs.report();

            return { platformDiagnostics: [] } as unknown as ReturnType<typeof runCodegen>;
        });

        // Only the config folder's watch (two arguments) fails; the Lunora folder's recursive watch still starts.
        const actual = await vi.importActual<typeof import("node:fs")>("node:fs");
        vi.mocked(watch).mockImplementation(((path: string, ...rest: unknown[]) => {
            if (path === workdir && rest.length === 1) {
                throw new Error("EPERM: operation not permitted");
            }

            return (actual.watch as (...args: unknown[]) => unknown)(path, ...rest);
        }) as typeof watch);

        const { logger, warns } = silentLogger();
        const handle = startCodegenWatch({ debounceMs: 0, logger, lunoraDirectory: "lunora", projectRoot: workdir });

        try {
            await handle.ready;

            expect(warns.some((warning) => warning.includes(`could not watch ${workdir}`))).toBe(true);
            expect(handle.watchAvailable).toBe(true);

            await runs.reached(1);

            expect(vi.mocked(runCodegen)).toHaveBeenCalledWith(expect.objectContaining({ projectRoot: workdir }));
        } finally {
            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        }
    });

    describe("postcodegen hook", () => {
        it("runs the project's postcodegen after a successful generate", async () => {
            expect.assertions(2);

            codegenSucceeds();

            const workdir = projectWithPostCodegen();
            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            // `close()` resolves once the in-flight run is done — the seam that
            // makes this deterministic instead of a guessed number of ticks.
            await startCodegenWatch({ logger, lunoraDirectory: ".", projectRoot: workdir, spawner }).close();

            expect(calls).toHaveLength(1);
            expect(calls[0]?.descriptor.args).toContain("postcodegen");

            rmSync(workdir, { force: true, recursive: true });
        });

        it("does NOT run postcodegen when codegen failed", async () => {
            expect.assertions(2);

            // A post-step that rewrites `_generated/**` would be editing the
            // PREVIOUS run's files and reporting success.
            const workdir = projectWithPostCodegen();
            const { calls, spawner } = createRecordingSpawner();
            const { errors, logger } = silentLogger();

            vi.mocked(runCodegen).mockImplementation(() => {
                throw new Error("schema.ts is not parseable");
            });

            await startCodegenWatch({ logger, lunoraDirectory: ".", projectRoot: workdir, spawner }).close();

            expect(calls).toHaveLength(0);
            expect(errors.join(" ")).toContain("schema.ts is not parseable");

            rmSync(workdir, { force: true, recursive: true });
        });

        it("calls onSettled after a run whose hook succeeded, and not after one whose hook failed", async () => {
            expect.assertions(2);

            codegenSucceeds();

            const workdir = projectWithPostCodegen();
            const { logger } = silentLogger();
            const settledAfterSuccess = vi.fn<(run: { hookRan: boolean; sequence: number; startup: boolean }) => void>();
            const settledAfterFailure = vi.fn<(run: { hookRan: boolean; sequence: number; startup: boolean }) => void>();

            await startCodegenWatch({
                logger,
                lunoraDirectory: ".",
                onSettled: settledAfterSuccess,
                projectRoot: workdir,
                spawner: createRecordingSpawner().spawner,
            }).close();
            // A failed hook can leave generated output half-written; a dev server reloading on it would serve that.
            await startCodegenWatch({
                logger,
                lunoraDirectory: ".",
                onSettled: settledAfterFailure,
                projectRoot: workdir,
                spawner: createRecordingSpawner(1).spawner,
            }).close();

            // The startup run, whose hook ran after codegen wrote: a dev server that loaded before the hook finished must reload.
            expect(settledAfterSuccess).toHaveBeenCalledExactlyOnceWith({ hookRan: true, sequence: 1, startup: true });
            expect(settledAfterFailure).not.toHaveBeenCalled();

            rmSync(workdir, { force: true, recursive: true });
        });

        it("reports the output unusable when a step after codegen fails, and usable when nothing was written", async () => {
            expect.assertions(2);

            const workdir = projectWithPostCodegen();
            const { logger } = silentLogger();

            // Codegen returned, so it wrote; reading its diagnostics then throws, so the run never reaches `postcodegen`.
            vi.mocked(runCodegen).mockImplementation(
                () =>
                    ({
                        get platformDiagnostics(): never {
                            throw new Error("diagnostics unavailable");
                        },
                    }) as never,
            );

            const afterWrite = startCodegenWatch({ logger, lunoraDirectory: ".", projectRoot: workdir, spawner: createRecordingSpawner().spawner });

            await afterWrite.close();

            vi.mocked(runCodegen).mockImplementation(() => {
                throw new Error("schema.ts is not parseable");
            });

            const beforeWrite = startCodegenWatch({ logger, lunoraDirectory: ".", projectRoot: workdir, spawner: createRecordingSpawner().spawner });

            await beforeWrite.close();

            expect(afterWrite.generation().usable).toBe(false);
            // A codegen failure writes nothing, so the previous output stays usable.
            expect(beforeWrite.generation().usable).toBe(true);

            rmSync(workdir, { force: true, recursive: true });
        });

        it("reports a failing hook and still regenerates on the next change", async () => {
            // `hasAssertions`, not a count: both assertions run inside
            // `vi.waitFor`, which retries them an indeterminate number of times.
            expect.hasAssertions();

            codegenSucceeds();

            const workdir = projectWithPostCodegen();
            const { calls, spawner } = createRecordingSpawner(1);
            const { errors, logger } = silentLogger();

            const handle = startCodegenWatch({ debounceMs: 0, logger, lunoraDirectory: ".", projectRoot: workdir, spawner });

            await vi.waitFor(() => {
                expect(errors.join(" ")).toContain("postcodegen");
            });

            // The claim worth pinning: unlike `prepare`/`deploy`, a bad hook must
            // not end the loop — the next edit is the chance to fix it. A
            // `watchAvailable` assertion cannot see this; it is set
            // synchronously, before the hook ever runs.
            //
            // Past HOOK_SETTLE_MS first, or the watcher would (correctly) treat
            // this write as the hook's own.
            // The settle window reads `Date.now()`, so move that clock instead of sleeping through it.
            vi.useFakeTimers({ toFake: ["Date"] });
            vi.setSystemTime(Date.now() + 350);

            writeFileSync(join(workdir, "schema.ts"), "// edited", "utf8");
            await vi.waitFor(() => {
                expect(calls.length).toBeGreaterThan(1);
            });

            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        });

        it("does not retrigger itself when the hook writes under the watched directory", async () => {
            expect.assertions(2);

            codegenSucceeds();

            // The loop this guards: `runCodegen` only writes `_generated/`, which
            // the watcher filters, but `postcodegen` is arbitrary project code at
            // the project root. A hook that touches anything else under
            // `lunora/` wakes the watcher, which regenerates, which runs the hook
            // — a subprocess every ~100ms for as long as `lunora dev` is up.
            const workdir = projectWithPostCodegen();
            const calls: unknown[] = [];
            const writingSpawner = (): Promise<{ code: number }> => {
                calls.push(1);

                return Promise.resolve({ code: 0 });
            };

            // The watcher's listener, driven by hand: a real watch reports the hook's write at an unpredictable moment.
            let emit: ((event: string, filename: string) => void) | undefined;

            vi.mocked(watch).mockImplementationOnce(((_path: string, _options: unknown, listener: (event: string, filename: string) => void) => {
                emit = listener;

                return { close: () => {} };
            }) as unknown as typeof watch);

            // Date and timers only: nothing here may wait on real time. Time moves only through advanceTimersByTimeAsync.
            vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });

            const handle = startCodegenWatch({
                debounceMs: 0,
                logger: silentLogger().logger,
                lunoraDirectory: ".",
                projectRoot: workdir,
                spawner: writingSpawner,
            });

            await handle.ready;

            // The hook's write reaches the watcher as the hook exits: inside the settle window.
            expect(emit).toBeTypeOf("function");

            emit?.("change", "touched-by-hook.ts");
            // Past the debounce, short of the 300 ms settle window.
            await vi.advanceTimersByTimeAsync(250);

            // Startup only. Without the settle window this climbs without bound.
            expect(calls).toHaveLength(1);

            await handle.close();
            rmSync(workdir, { force: true, recursive: true });
        });

        it("does not retrigger itself when a SLOW hook writes before it exits", async () => {
            expect.assertions(2);

            codegenSucceeds();

            // The settle window alone cannot cover this: it is armed only once the
            // hook RESOLVES, so a hook that writes early and runs longer than the
            // window leaves its own event unfiltered. Every realistic
            // `postcodegen` — a `tsc`, a patch script — is in that class, which
            // makes this the common case rather than the exotic one, and it loops
            // forever rather than costing one extra run.
            const workdir = projectWithPostCodegen();
            const calls: unknown[] = [];
            const hookWrote = Promise.withResolvers<undefined>();
            const finishHook = Promise.withResolvers<undefined>();
            const slowWritingSpawner = async (): Promise<{ code: number }> => {
                calls.push(1);
                hookWrote.resolve(undefined);

                await finishHook.promise;

                return { code: 0 };
            };

            // The watcher's listener, driven by hand: a real watch reports the hook's write at an unpredictable moment.
            let emit: ((event: string, filename: string) => void) | undefined;

            vi.mocked(watch).mockImplementationOnce(((_path: string, _options: unknown, listener: (event: string, filename: string) => void) => {
                emit = listener;

                return { close: () => {} };
            }) as unknown as typeof watch);

            // Date and timers only: nothing here may wait on real time. Time moves only through advanceTimersByTimeAsync.
            vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });

            const handle = startCodegenWatch({
                debounceMs: 0,
                logger: silentLogger().logger,
                lunoraDirectory: ".",
                projectRoot: workdir,
                spawner: slowWritingSpawner,
            });

            // `close()` in a `finally`: a regression here IS the runaway loop, and
            // leaving the watcher live on a failed assertion hangs the whole run
            // rather than reporting one red test.
            try {
                await hookWrote.promise;

                // The hook writes while it is still running, then keeps running.
                expect(emit).toBeTypeOf("function");

                emit?.("change", "touched-by-hook.ts");
                await vi.advanceTimersByTimeAsync(250);
                finishHook.resolve(undefined);
                await handle.ready;
                await vi.advanceTimersByTimeAsync(250);

                expect(calls).toHaveLength(1);
            } finally {
                // `close()` waits for the in-flight hook, so a failure before the release above must not leave it pending.
                finishHook.resolve(undefined);
                await handle.close();
                rmSync(workdir, { force: true, recursive: true });
            }
        });

        it("runs only the hook for a studio write, whose handler already ran codegen", async () => {
            expect.assertions(1);

            codegenSucceeds();

            // `lunora dev` serves Studio from this process, and its schema and
            // policy handlers run codegen in the request that writes the file.
            // Their write is a temporary file renamed over the source, which raises
            // an event for the temporary file and (on macOS) two for the source.
            const workdir = projectWithPostCodegen();
            const schemaPath = join(workdir, "schema.ts");
            const hookRuns = runCounter();
            const spawner = (): Promise<{ code: number }> => {
                hookRuns.report();

                return Promise.resolve({ code: 0 });
            };

            vi.mocked(consumeStudioWrite).mockImplementation((path) => path === schemaPath);

            // The watcher's listener, driven by hand: a real watch also reports the fixture files written just before it started
            // (macOS), and only becomes active some time after `watch()` returns.
            let emit: ((event: string, filename: string) => void) | undefined;

            vi.mocked(watch).mockImplementationOnce(((_path: string, _options: unknown, listener: (event: string, filename: string) => void) => {
                emit = listener;

                return { close: () => {} };
            }) as unknown as typeof watch);

            // Only the clock the settle window reads: the debounce timer stays real.
            vi.useFakeTimers({ toFake: ["Date"] });

            const handle = startCodegenWatch({ debounceMs: 50, logger: silentLogger().logger, lunoraDirectory: ".", projectRoot: workdir, spawner });

            try {
                await handle.ready;

                // Past HOOK_SETTLE_MS (300), or the watcher would treat this write as the startup hook's own.
                vi.setSystemTime(Date.now() + 301);

                emit?.("rename", `schema.ts${STUDIO_WRITE_TEMP_SUFFIX}`);
                emit?.("rename", "schema.ts");
                emit?.("change", "schema.ts");

                await hookRuns.reached(2);

                // Startup only: the studio write ran the hook without codegen.
                expect(runCodegen).toHaveBeenCalledTimes(1);
            } finally {
                vi.useRealTimers();
                await handle.close();
                rmSync(workdir, { force: true, recursive: true });
            }
        });

        it("runs the hook after the current one for a studio write made while it runs", async () => {
            expect.assertions(1);

            codegenSucceeds();

            // Events that land while a hook runs are dropped as its own writes, but a studio write is not one, and its handler ran
            // codegen without the hook.
            const workdir = projectWithPostCodegen();
            const schemaPath = join(workdir, "schema.ts");
            const hookRuns = runCounter();
            let releaseStartupHook: (() => void) | undefined;
            const startupHook = new Promise<void>((resolve) => {
                releaseStartupHook = resolve;
            });
            let spawned = 0;
            const spawner = async (): Promise<{ code: number }> => {
                spawned += 1;
                hookRuns.report();

                if (spawned === 1) {
                    await startupHook;
                }

                return { code: 0 };
            };

            vi.mocked(consumeStudioWrite).mockImplementation((path) => path === schemaPath);

            let emit: ((event: string, filename: string) => void) | undefined;

            vi.mocked(watch).mockImplementationOnce(((_path: string, _options: unknown, listener: (event: string, filename: string) => void) => {
                emit = listener;

                return { close: () => {} };
            }) as unknown as typeof watch);

            vi.useFakeTimers({ toFake: ["Date"] });

            const handle = startCodegenWatch({ debounceMs: 50, logger: silentLogger().logger, lunoraDirectory: ".", projectRoot: workdir, spawner });

            try {
                // Not `handle.ready`: it waits for the startup hook, which is held open here.
                await hookRuns.reached(1);

                emit?.("rename", `schema.ts${STUDIO_WRITE_TEMP_SUFFIX}`);
                emit?.("rename", "schema.ts");
                emit?.("change", "schema.ts");

                releaseStartupHook?.();

                await hookRuns.reached(2);

                // Startup only: the studio handler already ran codegen for its write.
                expect(runCodegen).toHaveBeenCalledTimes(1);
            } finally {
                vi.useRealTimers();
                await handle.close();
                rmSync(workdir, { force: true, recursive: true });
            }
        });

        it("is a no-op for a project that declares no postcodegen script", async () => {
            expect.assertions(1);

            codegenSucceeds();

            const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-nohook-"));

            writeFileSync(join(workdir, "package.json"), JSON.stringify({ name: "app" }), "utf8");
            writeFileSync(join(workdir, "schema.ts"), "", "utf8");

            const { calls, spawner } = createRecordingSpawner();
            const { logger } = silentLogger();

            await startCodegenWatch({ logger, lunoraDirectory: ".", projectRoot: workdir, spawner }).close();

            expect(calls).toHaveLength(0);

            rmSync(workdir, { force: true, recursive: true });
        });
    });

    describe("watchAvailable flag — degraded path (non-existent directory)", () => {
        // `await handle.close()` rather than a bare call: the startup run is
        // async now, and letting it float past the end of the test lands it in
        // the next test's `beforeEach` — the shape that makes a different case
        // fail on each run.
        it("sets watchAvailable:false and emits an escalated warning naming the consequence", async () => {
            expect.assertions(3);

            // Watching a path that does not exist causes fs.watch to throw
            // ENOENT, which triggers the catch block and the degraded state.
            const missingPath = join(tmpdir(), `lunora-cw-missing-${String(Date.now())}`);
            const { logger, warns } = silentLogger();

            const handle = startCodegenWatch({
                logger,
                lunoraDirectory: ".",
                projectRoot: missingPath,
            });

            expect(handle.watchAvailable).toBe(false);
            // The warning must name the consequence, not just say "unavailable".
            expect(warns.some((w) => w.includes("NOT auto-regenerate"))).toBe(true);
            // "lunora codegen" must appear as the remediation action.
            expect(warns.some((w) => w.includes("lunora codegen"))).toBe(true);

            await handle.close();
        });
    });

    describe("watchAvailable flag — happy path", () => {
        it("sets watchAvailable:true on platforms that support recursive watch", async () => {
            // On platforms where recursive watch is not supported at all (some CI
            // Linux environments) this might be false; the key invariant is that the
            // property is a boolean in both cases.
            expect.assertions(1);

            const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-"));

            try {
                writeFileSync(join(workdir, "schema.ts"), "", "utf8");

                const { logger } = silentLogger();
                const handle = startCodegenWatch({
                    logger,
                    lunoraDirectory: ".",
                    projectRoot: workdir,
                });

                expect(typeof handle.watchAvailable).toBe("boolean");

                await handle.close();
            } finally {
                rmSync(workdir, { force: true, recursive: true });
            }
        });
    });

    describe("reusing startup output", () => {
        // A real Lunora folder: the record is only as good as the reads of a real codegen run.
        const fixture = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "codegen", "__tests__", "fixtures", "simple", "lunora");

        // The add-ons the fixture's schema needs; codegen refuses to run without them declared.
        const manifest = (scripts: Record<string, string> = {}): Record<string, unknown> => {
            return { dependencies: { "@lunora/d1": "*", "@lunora/storage": "*" }, name: "app", packageManager: "pnpm@9.0.0", scripts };
        };

        const project = (): string => {
            const workdir = mkdtempSync(join(tmpdir(), "lunora-cw-reuse-"));

            cpSync(fixture, join(workdir, "lunora"), { recursive: true });
            writeFileSync(join(workdir, "package.json"), JSON.stringify(manifest()));

            return workdir;
        };

        /** One dev session: start, wait for the startup run, optionally edit while it runs, stop. */
        const session = async (workdir: string, during?: () => Promise<void>, warnings: string[] = []): Promise<string[]> => {
            const successes: string[] = [];
            const { logger } = silentLogger();
            const handle = startCodegenWatch({
                debounceMs: 0,
                logger: { ...logger, success: (message) => successes.push(message), warn: (message) => warnings.push(message) },
                lunoraDirectory: "lunora",
                projectRoot: workdir,
            });

            try {
                await handle.ready;
                await during?.();
            } finally {
                await handle.close();
            }

            return successes;
        };

        it("does not run codegen at a start whose inputs are unchanged since the last run, and says so", async () => {
            expect.assertions(3);

            const workdir = project();

            try {
                await session(workdir);

                expect(runCodegen).toHaveBeenCalledTimes(1);

                const successes = await session(workdir);

                expect(runCodegen).toHaveBeenCalledTimes(1);
                expect(successes.join("\n")).toContain("inputs unchanged");
            } finally {
                rmSync(workdir, { force: true, recursive: true });
            }
        });

        it("runs codegen at a start after a function file changed while it was stopped", async () => {
            expect.assertions(1);

            const workdir = project();

            try {
                await session(workdir);
                appendFileSync(join(workdir, "lunora", "messages.ts"), "\nexport const marker = 1;\n");
                await session(workdir);

                expect(runCodegen).toHaveBeenCalledTimes(2);
            } finally {
                rmSync(workdir, { force: true, recursive: true });
            }
        });

        it("reuses the output at the start after a session whose edits regenerated it", async () => {
            expect.assertions(2);

            const workdir = project();
            const runs = runCounter();
            const actual = vi.mocked(runCodegen).getMockImplementation() as typeof runCodegen;

            vi.mocked(runCodegen).mockImplementation((options) => {
                const result = actual(options);

                runs.report();

                return result;
            });

            try {
                await session(workdir, async () => {
                    appendFileSync(join(workdir, "lunora", "messages.ts"), "\nexport const marker = 1;\n");
                    await runs.reached(2);
                });

                expect(runCodegen).toHaveBeenCalledTimes(2);

                await session(workdir);

                // The record the edit's run left, not the startup one its edit made stale, is what this start reads.
                expect(runCodegen).toHaveBeenCalledTimes(2);
            } finally {
                rmSync(workdir, { force: true, recursive: true });
            }
        });

        it.each([
            ["wrangler.jsonc", '{ "name": "app" }\n', '{ "name": "app", "triggers": { "crons": [] } }\n'],
            ["lunora.config.ts", "export default {};\n", "export default {}; // edited\n"],
        ])("runs codegen at a start after %s changed while it was stopped, since codegen reads it", async (file, before, after) => {
            expect.assertions(2);

            const workdir = project();

            writeFileSync(join(workdir, file), before, "utf8");

            try {
                await session(workdir);
                await session(workdir);

                expect(runCodegen).toHaveBeenCalledTimes(1);

                writeFileSync(join(workdir, file), after, "utf8");
                await session(workdir);

                expect(runCodegen).toHaveBeenCalledTimes(2);
            } finally {
                rmSync(workdir, { force: true, recursive: true });
            }
        });

        it("reports the platform diagnostics of the run it skipped", async () => {
            expect.assertions(2);

            const workdir = project();
            const actual = vi.mocked(runCodegen).getMockImplementation() as typeof runCodegen;
            const diagnostic = { level: "warning", message: "vectors are emulated", name: "platform_emulated_feature", remediation: "none" };

            vi.mocked(runCodegen).mockImplementation(
                (options) => ({ ...actual(options), platformDiagnostics: [diagnostic] }) as unknown as ReturnType<typeof runCodegen>,
            );

            try {
                const first: string[] = [];
                const second: string[] = [];

                await session(workdir, undefined, first);
                await session(workdir, undefined, second);

                expect(runCodegen).toHaveBeenCalledTimes(1);
                expect(second.filter((line) => line.includes("platform_emulated_feature"))).toStrictEqual(
                    first.filter((line) => line.includes("platform_emulated_feature")),
                );
            } finally {
                rmSync(workdir, { force: true, recursive: true });
            }
        });

        it("runs codegen at the start after a failed run, even once the inputs are back as they were", async () => {
            expect.assertions(1);

            const workdir = project();
            const messages = join(workdir, "lunora", "messages.ts");
            const original = readFileSync(messages, "utf8");

            try {
                await session(workdir);
                appendFileSync(messages, "\nexport const marker = 1;\n");
                vi.mocked(runCodegen).mockImplementationOnce(() => {
                    throw new Error("messages.ts does not parse");
                });
                await session(workdir);
                writeFileSync(messages, original);
                await session(workdir);

                expect(runCodegen).toHaveBeenCalledTimes(3);
            } finally {
                rmSync(workdir, { force: true, recursive: true });
            }
        });

        it("always runs codegen, and keeps no record, for a project with a postcodegen script", async () => {
            expect.assertions(2);

            const workdir = project();

            writeFileSync(join(workdir, "package.json"), JSON.stringify(manifest({ postcodegen: "echo done" })));

            const { spawner } = createRecordingSpawner();
            const start = async (): Promise<void> => {
                await startCodegenWatch({ logger: silentLogger().logger, lunoraDirectory: "lunora", projectRoot: workdir, spawner }).ready;
            };

            try {
                await start();
                await start();

                expect(vi.mocked(runCodegen).mock.results.map((result) => result.type)).toStrictEqual(["return", "return"]);
                expect(existsSync(join(workdir, ".lunora", "codegen-inputs.json"))).toBe(false);
            } finally {
                rmSync(workdir, { force: true, recursive: true });
            }
        });
    });
});
