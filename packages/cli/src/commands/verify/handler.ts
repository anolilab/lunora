import { existsSync } from "node:fs";
import { join } from "node:path";

import type { CodegenResult } from "@lunora/codegen";
import { runCodegen } from "@lunora/codegen";
import { resolveSchemaDirectory } from "@lunora/config";
import { resolveLazyFunctions } from "@lunora/config/cli";
import { wranglerCodegenInputs } from "@lunora/config/cloudflare";

import { evaluateAdvisoryGate, resolveStrictAdvisories } from "../../util/advisory-gate";
import type { ApiSpec } from "../../util/api-spec";
import { parseApiSpec } from "../../util/api-spec";
import { renderCodegenHint } from "../../util/codegen-error";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { resolveTargetOrError } from "../../util/deploy-target-resolve";
import { detectPackageManager, execArgsFor } from "../../util/detect-package-manager";
import effectiveEnvironment from "../../util/effective-environment";
import { EXIT_CODE } from "../../util/exit-code";
import type { HealthFetch } from "../../util/health-probe";
import { probeHealth } from "../../util/health-probe";
import type { Logger } from "../../util/logger";
import type { OutputFormat } from "../../util/output-format";
import reportPlatformDiagnostics from "../../util/platform-diagnostics";
import { runSchemaDriftGate } from "../../util/schema-drift-gate";
import type { Spawner } from "../../util/spawn";
import { defaultSpawner } from "../../util/spawn";
import { validateWrangler } from "../../util/wrangler-validator";
import type { VerifyOptions } from "./index";

interface VerifyCommandOptions {
    /** Override the schema-drift gate — report breaking drift as a warning instead of an error. */
    allowSchemaDrift?: boolean;
    /** Which API spec(s) codegen would emit. Defaults to codegen's `"openapi"` when omitted. */
    apiSpec?: ApiSpec;
    cwd?: string;

    /**
     * Cloudflare environment name. Validates the `env.<name>` view of
     * `wrangler.jsonc`, the way `lunora deploy --env` does — omitted, the top
     * level is validated, which is the wrong surface for an env-scoped project.
     */
    env?: string;

    /** Output format: `pretty` (default) or `json`. */
    format?: OutputFormat;
    /** Injectable fetch for the health probe; defaults to the global `fetch`. */
    healthFetch?: HealthFetch;

    /**
     * Deployment base URL to probe `/_lunora/health` against. When omitted the
     * health step is skipped entirely, so `verify` stays offline-safe by default.
     */
    healthUrl?: string;

    /** Opt into per-module lazy function imports. */
    lazyFunctions?: boolean;
    logger: Logger;
    /** Injectable subprocess runner for the tsc step; defaults to the real spawner. */
    spawner?: Spawner;

    /**
     * Fail on ERROR-level codegen advisories. `undefined` leaves the CI-vs-local
     * default (`resolveStrictAdvisories`) in charge, exactly as for `codegen`,
     * `prepare`, `build` and `deploy`.
     */
    strictAdvisories?: boolean;

    /**
     * Deploy target the drift gate's snapshot is emitted for. Defaults to
     * `"target"` in `lunora.config.*`, then `"cloudflare"`. Verify never writes, but
     * a snapshot emitted for the wrong target compares against the wrong
     * baseline.
     */
    target?: string;
    /** When false, skip the TypeScript type-check step. Defaults to true. */
    typecheck?: boolean;
}

/** The `--format json` payload: everything the gate found, and where it looked. */
interface VerifyCommandData {
    errors: ReadonlyArray<string>;
    warnings: ReadonlyArray<string>;
    wranglerPath: string | undefined;
}

interface VerifyCommandResult extends VerifyCommandData {
    code: number;
    /** Set when the run aborted before validation ran — an unregistered deploy target. */
    error?: string;
}

/**
 * Run `tsc --noEmit` for the project when it ships a `tsconfig.json`. Returns an
 * `{ error }` when type-checking failed, `{ warning }` when it was skipped (no
 * tsconfig), or an empty object on success.
 */
const runTypecheckStep = async (cwd: string, spawner: Spawner, format: OutputFormat): Promise<{ error?: string; warning?: string }> => {
    if (!existsSync(join(cwd, "tsconfig.json"))) {
        return { warning: "no tsconfig.json found — skipping TypeScript type-check" };
    }

    const exec = execArgsFor(detectPackageManager(cwd), "tsc", ["--noEmit", "-p", "tsconfig.json"]);
    // tsc writes its diagnostics to stdout, which in json mode belongs to the
    // result document alone — the type errors would otherwise be spliced into it.
    const result = await spawner({ args: exec.args, command: exec.command, cwd, stdoutToStderr: format === "json" });

    return result.code === 0 ? {} : { error: `type errors: tsc --noEmit exited ${String(result.code)}` };
};

/**
 * Run the opt-in health probe when a `healthUrl` is supplied, logging a success
 * line on green. Returns the probe error on red, else `undefined`. Kept separate
 * from {@link runVerifyCommand} so its branching doesn't inflate that function's
 * cognitive complexity; the skip (no `healthUrl`) keeps `verify` offline-safe.
 *
 * Verify probes the AGGREGATE route once, with no retry: it validates a
 * checkout rather than gating a release, so "is this deployment healthy right
 * now" is the whole question — `deploy --health-check` is the one that waits
 * for a fresh version to propagate.
 */
const probeHealthIfRequested = async (options: VerifyCommandOptions, logger: Logger): Promise<string | undefined> => {
    if (options.healthUrl === undefined || options.healthUrl === "") {
        return undefined;
    }

    const probe = await probeHealth({ baseUrl: options.healthUrl, fetchImpl: options.healthFetch });

    if (probe.error === undefined) {
        // Report the URL the verdict actually came from. Rebuilding it here
        // would agree with the probe only while `verify` keeps the default
        // `paths` — the moment it passes more, the message names the wrong one.
        logger.success(`verify: health probe ok (${probe.url})`);

        return undefined;
    }

    return probe.error;
};

/**
 * The blocking-advisory error for this run, or `undefined` when nothing blocks.
 *
 * ERROR-level advisories mean the call throws at runtime, and `verify` is the
 * documented pre-deploy gate — it already runs the other two gates a codegen run
 * produces (the platform diagnostics and the schema-drift gate). Nothing read
 * `codegen.advisories`, so verify went green on exactly the projects `prepare`
 * and `deploy` refuse. Same opt-out and same CI-on/local-off default as every
 * other caller (`resolveStrictAdvisories`).
 */
const blockingAdvisoryError = (advisories: CodegenResult["advisories"], options: VerifyCommandOptions): string | undefined => {
    const { errorAdvisories, names, shouldBlock } = evaluateAdvisoryGate(advisories, resolveStrictAdvisories(options));

    if (!shouldBlock) {
        return undefined;
    }

    return (
        `${errorAdvisories.length.toString()} ERROR-level ${errorAdvisories.length === 1 ? "advisory" : "advisories"} (${names.join(", ")}). ` +
        `Pass --no-strict-advisories to downgrade this to a warning and continue.`
    );
};

/** Log the collected errors/warnings and build the command result. */
const reportVerifyResult = (logger: Logger, errors: string[], warnings: string[], wranglerPath: string | undefined): VerifyCommandResult => {
    if (errors.length === 0 && warnings.length === 0) {
        logger.success("verify: project is valid");

        return { code: 0, errors: [], warnings: [], wranglerPath };
    }

    if (warnings.length > 0) {
        logger.warn("verify: warnings:");

        for (const warning of warnings) {
            logger.warn(`  - ${warning}`);
        }
    }

    if (errors.length > 0) {
        logger.error("verify: errors:");

        for (const error of errors) {
            logger.error(`  - ${error}`);

            // Surface the actionable Lunora fix (the same hint the Vite overlay
            // and `lunora dev` show) directly under a recognized codegen error.
            const hint = renderCodegenHint(error);

            if (hint !== undefined) {
                logger.error(hint);
            }
        }

        // The first error is the reason the envelope carries; the rest are in
        // `data.errors`, so a consumer never has to scrape the prose above.
        return { code: 1, error: errors[0], errors, warnings, wranglerPath };
    }

    logger.success("verify: project is valid (with warnings)");

    return { code: 0, errors: [], warnings, wranglerPath };
};

/**
 * Validate a Lunora project without mutating any file. First the wrangler
 * config (bindings, compat date, schema-driven D1/Vectorize), then a codegen
 * dry-run that surfaces schema/function parse errors without touching
 * `lunora/_generated/`, then a TypeScript type-check (`tsc --noEmit`) when the
 * project ships a `tsconfig.json`. Exits non-zero if any step reports an error.
 */
const runVerifyCommand = async (options: VerifyCommandOptions): Promise<VerifyCommandResult> => {
    const cwd = options.cwd ?? process.cwd();
    // In `--format json` mode every human/progress line goes to stderr so
    // stdout carries only the serialized structured result.
    const { logger } = options;

    const schemaDirectory = resolveSchemaDirectory(cwd);
    const validation = validateWrangler({ environment: options.env, projectRoot: cwd, schemaDir: schemaDirectory });
    const errors: string[] = [...validation.report.errors];
    const warnings: string[] = [...validation.report.warnings];

    try {
        // `dryRun` keeps `lunora/_generated/` untouched but still returns the
        // current schema snapshot, so the read-only drift gate can run without
        // mutating any file (verify never writes — see `readOnly: true`).
        // Validated even though verify never writes: the drift gate compares a
        // snapshot emitted for this target against the committed baseline, so
        // an unrecognized name silently checks the wrong surface.
        const resolvedTarget = resolveTargetOrError(cwd, options.target);

        if (resolvedTarget.target === undefined) {
            const message = resolvedTarget.error ?? "unknown deploy target";

            logger.error(message);

            // Exit 2, the same bucket the `--format` guard above uses: an
            // unresolved `--target` is a flag naming a driver that does not
            // exist, not a verification that found a problem.
            return { code: EXIT_CODE.USAGE, error: message, errors: [message], warnings: [], wranglerPath: undefined };
        }

        const codegen = runCodegen({
            apiSpec: options.apiSpec,
            lazyFunctions: resolveLazyFunctions(options.lazyFunctions),
            dryRun: true,
            lunoraDirectory: schemaDirectory,
            projectRoot: cwd,
            target: resolvedTarget.target,
            ...wranglerCodegenInputs(cwd, resolvedTarget.target),
        });

        // The target is resolved and validated immediately above precisely so
        // the surface is gated against it — reporting everything else this run
        // produced and dropping the one output that depends on the target left
        // `lunora verify`, the documented pre-deploy gate, green on an app whose
        // host cannot serve what codegen emitted.
        const platform = reportPlatformDiagnostics(codegen.platformDiagnostics, logger);

        errors.push(...platform.errors);
        warnings.push(...platform.warnings);

        const advisoryError = blockingAdvisoryError(codegen.advisories, options);

        if (advisoryError !== undefined) {
            errors.push(advisoryError);
        }

        const gate = await runSchemaDriftGate({ allowDrift: options.allowSchemaDrift === true, codegen, command: "verify", logger, readOnly: true });

        if (gate.blocked) {
            errors.push(gate.reason);
        }
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        errors.push(`codegen failed: ${message}`);
    }

    if (options.typecheck !== false) {
        const typecheck = await runTypecheckStep(cwd, options.spawner ?? defaultSpawner, options.format ?? "pretty");

        if (typecheck.error !== undefined) {
            errors.push(typecheck.error);
        }

        if (typecheck.warning !== undefined) {
            warnings.push(typecheck.warning);
        }
    }

    // Opt-in health probe: only runs when a deployment URL is given, so the
    // default `verify` never touches the network.
    const healthError = await probeHealthIfRequested(options, logger);

    if (healthError !== undefined) {
        errors.push(healthError);
    }

    return reportVerifyResult(logger, errors, warnings, validation.wranglerPath);
};

/** `lunora verify` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<VerifyOptions> = defineHandler<VerifyOptions, VerifyCommandData>(async ({ cwd, format, logger, options }) => {
    const result = await runVerifyCommand({
        allowSchemaDrift: options.allowSchemaDrift === true,
        apiSpec: parseApiSpec(options.apiSpec),
        lazyFunctions: resolveLazyFunctions(options.lazyFunctions),
        cwd,
        env: effectiveEnvironment(options.env, cwd),
        format,
        healthUrl: options.healthUrl,
        logger,
        strictAdvisories: options.strictAdvisories,
        target: options.target,
        // `--no-typecheck` is declared as a `no-*` option but cerebro exposes it
        // under the negated `typecheck` key (false when passed, true when absent).
        typecheck: options.typecheck === false ? false : undefined,
    });

    return {
        code: result.code,
        data: { errors: result.errors, warnings: result.warnings, wranglerPath: result.wranglerPath },
        error: result.error,
    };
});

export { execute };
export type { VerifyCommandData, VerifyCommandOptions, VerifyCommandResult };
export { runVerifyCommand };
