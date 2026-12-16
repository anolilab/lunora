import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import type { DevProcessSpawner } from "@lunora/config";
import { DEFAULT_BUNDLE_META_PATH, resolveLazyFunctions } from "@lunora/config/cli";

import type { ApiSpec } from "../../util/api-spec";
import { parseApiSpec } from "../../util/api-spec";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { resolveDeployTargetOrError } from "../../util/deploy-target-resolve";
import effectiveEnvironment from "../../util/effective-environment";
import type { Logger } from "../../util/logger";
import type { OutputFormat } from "../../util/output-format";
import projectRootFor from "../../util/project-root";
import type { Spawner } from "../../util/spawn";
import { defaultSpawner } from "../../util/spawn";
import { runDeployCommand } from "../deploy/handler";
import type { DeployCommandResult } from "../deploy/types";
import type { BundleSize } from "./bundle-size";
import { measureBundle, WORKER_SIZE_LIMIT_BYTES } from "./bundle-size";
import { viteBundleMetaPath } from "./framework-build";
import type { BuildOptions } from "./index";
import { checkStartupBudget } from "./startup-check";

/** Default artifact directory — gitignored alongside the other `.lunora/` state. */
const DEFAULT_OUT_DIR = ".lunora/build";

interface BuildCommandOptions {
    /**
     * Per-run override for the schema-drift gate. `build` runs the same gate
     * `deploy` does (it IS `deploy --dry-run` underneath), so the blocked-drift
     * message it prints tells the operator to pass this — and it used to be
     * rejected as an unknown option by the command that had just printed it.
     *
     * Per-run only: a build publishes nothing, so it never advances the
     * committed baseline (see `schema-drift-gate.ts`).
     */
    allowSchemaDrift?: boolean;
    /** Which API spec(s) codegen emits. */
    apiSpec?: ApiSpec;
    cwd?: string;

    /**
     * Path to write the binding manifest to. Relative paths resolve against the
     * project root, and parent directories are created.
     */
    emitBindings?: string;
    /** Output format: `pretty` (default) or `json`. */
    format?: OutputFormat;
    /** `false` skips the vite/rsbuild client build even when wrangler reads its output. */
    frameworkBuild?: boolean;
    /** Opt into per-module lazy function imports. */
    lazyFunctions?: boolean;
    logger: Logger;
    /** Directory the bundled worker is written to (default `.lunora/build`). */
    outDir?: string;
    /** Starts the smoke check's `wrangler dev`; the deploy command's `smokeLauncher` option, passed through unchanged. */
    smokeLauncher?: DevProcessSpawner;
    /** `false` skips evaluating the deferred modules (lazy functions, auth, spec documents) before the bundle is written. */
    smokeLoad?: boolean;
    spawner?: Spawner;

    /** `false` (`--no-startup-check`) skips profiling the built Worker's startup CPU. Default on. */
    startupCheck?: boolean;

    /**
     * Fail the build on ERROR-level codegen advisories. `undefined` leaves the
     * CI-vs-local default (`resolveStrictAdvisories`) in charge. `build` runs the
     * same gate `deploy` does and prints the same remediation, so it has to take
     * the same opt-out — the gate named a flag `build` rejected.
     */
    strictAdvisories?: boolean;

    /**
     * Deploy target the artifact is built for. Defaults to `"target"` in
     * `lunora.config.*`, then `"cloudflare"`. `build` is the artifact half of the
     * `lunora build` → `lunora deploy --prebuilt` CI split, so without this that
     * split can only ever produce a default-target artifact.
     */
    target?: string;
}

/**
 * A build result is the deploy result plus the weight of what was produced.
 * `bundle` is absent when the out-dir could not be measured (see
 * {@link measureBundle}) and on a failed build, where nothing was written.
 */
interface BuildCommandResult extends DeployCommandResult {
    bundle?: BundleSize;
}

/**
 * The `--format json` payload. The weight of what was produced is what a CI
 * consumer runs this command for, so `build` reports it rather than delegating
 * to deploy's payload, which has no field to carry it.
 */
interface BuildCommandData {
    bundle?: BundleSize;
    deployment?: DeployCommandResult["deployment"];
    /** Where the bundle was written. */
    outDir: string;
    validation: DeployCommandResult["validation"];
}

/**
 * `defaultSpawner` with every child's stdout folded into stderr.
 *
 * `build` takes over its own `--format json` document (below), which means the
 * `format` deploy sees is `undefined` — and `format` is what deploy would
 * otherwise have used to keep wrangler's chatter off stdout. Forcing it here
 * keeps stdout carrying exactly one JSON document.
 */
const stderrOnlySpawner: Spawner = async (descriptor) => defaultSpawner({ ...descriptor, stdoutToStderr: true });

/** Bundle sizes are always kilobytes-and-up; one unit keeps the two halves comparable at a glance. */
const kib = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KiB`;

// What the out-dir holds, by name, size and mtime. Taken before and after a run, it shows whether the run rewrote anything, without reading the clock.
const outDirectoryFingerprint = (directory: string): string => {
    if (!existsSync(directory)) {
        return "";
    }

    return readdirSync(directory, { encoding: "utf8", recursive: true })
        .map((name) => {
            try {
                const stat = lstatSync(join(directory, name));

                return `${name}:${String(stat.size)}:${String(stat.mtimeMs)}`;
            } catch {
                // Removed between listing and reading: its absence is part of what changed.
                return `${name}:gone`;
            }
        })
        .join("\n");
};

/** Weigh the out-dir and say what it weighs; reporting never changes the exit code (`wrangler deploy` is what rejects an oversized upload). */
const reportBundle = (outDirectoryPath: string, outDirectory: string, logger: Logger): ReturnType<typeof measureBundle> => {
    const bundle = measureBundle(outDirectoryPath);

    if (bundle === undefined) {
        // Never report 0 bytes for this: an out-dir layout we no longer
        // recognise would measure as the healthiest possible bundle.
        logger.warn(`could not weigh the bundle — nothing uploadable was found in ${outDirectory}`);

        return bundle;
    }

    const percent = ((bundle.rawBytes / WORKER_SIZE_LIMIT_BYTES) * 100).toFixed(1);
    const summary =
        `bundle: ${kib(bundle.rawBytes)} raw across ${String(bundle.files)} file(s) — ${percent}% of Cloudflare's ` +
        `64 MiB uncompressed Worker size limit (${kib(bundle.gzipBytes)} gzipped, for reference; there is no compressed limit)`;

    if (bundle.rawBytes > WORKER_SIZE_LIMIT_BYTES) {
        logger.warn(`${summary} — Cloudflare will reject this upload`);
    } else {
        logger.info(summary);
    }

    return bundle;
};

/** The upload form is scratch for the startup profile; its per-run directory goes whether or not the build succeeded. */
const discardStartupBundle = (startupBundle: string | undefined): void => {
    if (startupBundle === undefined) {
        return;
    }

    try {
        rmSync(dirname(startupBundle), { force: true, recursive: true });
    } catch {
        // Scratch only: a failed removal must not replace the build's own outcome or stop the metadata restore after it.
    }
};

const profileStartup = async (projectRoot: string, startupBundle: string | undefined, logger: Logger, spawner: Spawner): Promise<void> => {
    if (startupBundle === undefined) {
        return;
    }

    try {
        await checkStartupBudget({ bundleFile: startupBundle, cwd: projectRoot, logger, spawner });
    } finally {
        discardStartupBundle(startupBundle);
    }
};

/**
 * Build the Worker without deploying: this is `deploy` in its dry-run +
 * `--outdir` mode, so it reuses the entire pre-deploy pipeline (codegen, the
 * schema-drift gate, binding provisioning, container preflight, wrangler
 * validation) and then emits the bundle to disk instead of publishing.
 */
const runBuildCommand = async (options: BuildCommandOptions): Promise<BuildCommandResult> => {
    const outDirectory = options.outDir ?? DEFAULT_OUT_DIR;
    const jsonMode = options.format === "json";

    // `build` owns its `--format json` payload instead of delegating to deploy's:
    // the bundle measurement below is what a CI consumer runs this command for,
    // and the deploy result has no field to carry it.
    const { logger } = options;
    const projectRoot = options.cwd ?? process.cwd();
    // Wrangler follows CLOUDFLARE_ENV for a build as for a deploy, and the client build and the D1 ids must agree with it. `deploy`
    // resolves it at its entry; `build` has no `--env`, so it is resolved here, for the cloudflare target only.
    const { target } = resolveDeployTargetOrError(projectRoot, options.target);

    // The Vite child writes a per-run file, but the out-dir destination keeps its stable name. Both are cleared first, so a leftover
    // from an earlier run cannot stand in for this run's output.
    const destination = resolve(projectRoot, outDirectory, "bundle-meta.json");
    const viteMeta = viteBundleMetaPath(projectRoot, randomUUID());

    // Held in memory so a failed run can put back the metafile it did not replace.
    const previous = existsSync(destination) ? readFileSync(destination) : undefined;

    rmSync(destination, { force: true });
    rmSync(viteMeta, { force: true });

    const outDirectoryPath = resolve(projectRoot, outDirectory);
    const outBefore = outDirectoryFingerprint(outDirectoryPath);
    let result: DeployCommandResult | undefined;
    // In a temp directory outside the project: `measureBundle` counts every file in the out-dir, and the upload form would double the
    // reported size whatever the out-dir is. The directory is removed on every path, see the finally blocks below.
    const startupBundle = options.startupCheck === false ? undefined : join(mkdtempSync(join(tmpdir(), "lunora-startup-")), "worker.bundle");

    try {
        result = await runDeployCommand({
            allowSchemaDrift: options.allowSchemaDrift,
            apiSpec: options.apiSpec,
            bundleMetaPath: viteMeta,
            frameworkBuild: options.frameworkBuild,
            lazyFunctions: resolveLazyFunctions(options.lazyFunctions),
            // So the drift gate names `build` and offers only the flags `build`
            // registers. It publishes nothing, so it never advances the baseline.
            commandName: "build",
            clientBuildOutputJson: jsonMode,
            cwd: options.cwd,
            dryRun: true,
            // The requirements document has to describe the PROVISIONED config, so
            // deploy writes it inside its own dry-run rollback window rather than
            // handing it back here, where the committed config is already restored.
            emitBindings: options.emitBindings,
            env: target === "cloudflare" ? effectiveEnvironment(undefined, projectRoot) : undefined,
            format: undefined,
            interactive: jsonMode ? false : undefined,
            logger,
            outDir: outDirectory,
            outFile: startupBundle,
            smokeLauncher: options.smokeLauncher,
            smokeLoad: options.smokeLoad,
            spawner: options.spawner ?? (jsonMode ? stderrOnlySpawner : undefined),
            strictAdvisories: options.strictAdvisories,
            target: options.target,
        });

        // Wrangler writes its own metafile into the out-dir for a worker it bundles. A
        // Vite-built worker is uploaded as Vite's output, so wrangler leaves that file
        // absent and the Vite plugin's copy stands in, under the same name.
        // A prebuilt worker has no per-run file; the plain `vite build` that produced it left its metafile at the default path.
        const source = options.frameworkBuild === false ? join(projectRoot, DEFAULT_BUNDLE_META_PATH) : viteMeta;

        if (result.code === 0 && !existsSync(destination) && existsSync(source)) {
            mkdirSync(dirname(destination), { recursive: true });
            copyFileSync(source, destination);
        }
    } finally {
        // A throw from the deploy leaves no profile to take, so the upload form goes here; a successful run keeps it for the profile below.
        if (result === undefined) {
            discardStartupBundle(startupBundle);
        }

        rmSync(viteMeta, { force: true });

        // `destination` is empty unless this run wrote it, so a failed run puts the previous file back only where nothing new landed
        // and the out-dir was not rewritten.
        if (previous !== undefined && !existsSync(destination) && outDirectoryFingerprint(outDirectoryPath) === outBefore && result?.code !== 0) {
            mkdirSync(dirname(destination), { recursive: true });
            writeFileSync(destination, previous);
        }
    }

    if (result.code !== 0) {
        discardStartupBundle(startupBundle);

        return result;
    }

    try {
        logger.success(`build complete — bundle written to ${outDirectory}`);

        const bundle = reportBundle(resolve(options.cwd ?? process.cwd(), outDirectory), outDirectory, logger);

        await profileStartup(projectRoot, startupBundle, logger, options.spawner ?? defaultSpawner);

        return { ...result, bundle };
    } finally {
        discardStartupBundle(startupBundle);
    }
};

/** `lunora build` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<BuildOptions> = defineHandler<BuildOptions, BuildCommandData>(async ({ cwd: workingDirectory, format, logger, options }) => {
    const cwd = projectRootFor(workingDirectory, options.root);

    const result = await runBuildCommand({
        allowSchemaDrift: options.allowSchemaDrift === true,
        apiSpec: parseApiSpec(options.apiSpec),
        lazyFunctions: resolveLazyFunctions(options.lazyFunctions),
        cwd,
        emitBindings: options.emitBindings,
        format,
        frameworkBuild: options.frameworkBuild,
        logger,
        outDir: options.outDir,
        smokeLoad: options.smokeLoad,
        startupCheck: options.startupCheck,
        strictAdvisories: options.strictAdvisories,
        target: options.target,
    });

    return {
        code: result.code,
        data: { bundle: result.bundle, deployment: result.deployment, outDir: options.outDir ?? DEFAULT_OUT_DIR, validation: result.validation },
        error: result.error,
    };
});

export { execute };
export type { BuildCommandData, BuildCommandOptions, BuildCommandResult };
export { runBuildCommand };
