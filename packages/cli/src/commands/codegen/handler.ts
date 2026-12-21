import { join } from "node:path";

import type { Finding } from "@lunora/codegen";
import { runCodegen } from "@lunora/codegen";
import type { DeclaredClasses } from "@lunora/config";
import { applyLintIgnores, detectLintTools, inferExportedClasses, resolveLazyFunctions, resolveSchemaDirectory } from "@lunora/config";
import type { ExportGap } from "@lunora/config/cloudflare";
import { collectExportGaps, reconcileStudioAssets, warnCloudflareCliConfigOnce, wranglerCodegenInputs } from "@lunora/config/cloudflare";

import { evaluateAdvisoryGate, resolveStrictAdvisories } from "../../util/advisory-gate";
import type { ApiSpec } from "../../util/api-spec";
import { parseApiSpec } from "../../util/api-spec";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { resolveTargetOrError } from "../../util/deploy-target-resolve";
import { EXIT_CODE } from "../../util/exit-code";
import { reportLintIgnoreOutcomes } from "../../util/lint-ignore-report";
import type { Logger } from "../../util/logger";
import type { OutputFormat } from "../../util/output-format";
import reportPlatformDiagnostics from "../../util/platform-diagnostics";
import type { CodegenOptions } from "./index";

/** Cloudflare caps a Worker at 3 Cron Triggers (distinct cron expressions). */
const CRON_TRIGGER_LIMIT = 3;

interface CodegenCommandOptions {
    /** Which API spec(s) to emit. Defaults to codegen's `"openapi"` when omitted. */
    apiSpec?: ApiSpec;
    cwd?: string;
    /** Output format: `pretty` (default) or `json`. */
    format?: OutputFormat;
    /** Opt into per-module lazy function loading; also enabled by LUNORA_LAZY_FUNCTIONS. */
    lazyFunctions?: boolean;
    logger: Logger;

    /**
     * Fail the run when any ERROR-level advisory is reported. Defaults to CI
     * detection so a local `lunora codegen` stays advisory while a pipeline
     * gates on it; `--no-strict-advisories` forces it off either way.
     */
    strictAdvisories?: boolean;
    /** Deploy target the emitted `ctx.*` surface is tailored to. Resolved by the caller; falls back to `"target"` in `lunora.config.*`, then `"cloudflare"`. */
    target?: string;
}

/** The `--format json` payload: what codegen wrote, and what it has to say about it. */
interface CodegenCommandData {
    advisories: ReadonlyArray<{ detail: string; level: Finding["level"]; name: string; remediation: string; suppressed?: Finding["suppressed"] }>;
    cronTriggers: ReadonlyArray<string>;
    /** ERROR-level advisories that made the run fail, when strict mode is on. */
    failedAdvisories: number;
    outputDirectory: string;
}

interface CodegenCommandResult extends CodegenCommandData {
    /**
     * Exit code, when the run resolved one itself. Only a USAGE refusal does —
     * every other outcome is classified from `error`/`failedAdvisories` by
     * `execute`, which cannot tell a bad `--format` (the invocation is wrong,
     * exit 2) from a failed codegen (exit 1) after the fact.
     */
    code?: number;
    /** Set when the run failed: an unregistered target, or an error-level platform diagnostic. */
    error?: string;
}

/** Run codegen and also return the classes it discovered, so the export-gap check in `execute` need not discover them again. */
const runCodegenWithClasses = (options: CodegenCommandOptions): { declared?: DeclaredClasses; result: CodegenCommandResult } => {
    const projectRoot = options.cwd ?? process.cwd();
    const { logger } = options;

    // CI is the default gate: a pipeline should fail on an ERROR advisory, a
    // local run should not have its workflow interrupted by one.
    const strictAdvisories = resolveStrictAdvisories(options);

    // Validated here because codegen resolves no driver of its own — an
    // unregistered name would otherwise emit the full Cloudflare surface
    // un-gated and exit 0.
    const resolvedTarget = resolveTargetOrError(projectRoot, options.target);

    if (resolvedTarget.target === undefined) {
        options.logger.error(resolvedTarget.error ?? "unknown deploy target");

        // Exit 2 for the same reason a bad `--format` does: an unresolved
        // `--target` names a driver that does not exist, which is the
        // invocation being wrong rather than codegen failing.
        return {
            result: {
                advisories: [],
                code: EXIT_CODE.USAGE,
                cronTriggers: [],
                error: resolvedTarget.error ?? "unknown deploy target",
                failedAdvisories: 0,
                outputDirectory: "",
            },
        };
    }

    const { target } = resolvedTarget;

    const result = runCodegen({
        apiSpec: options.apiSpec,
        lazyFunctions: resolveLazyFunctions(options.lazyFunctions),
        projectRoot,
        target,
        ...wranglerCodegenInputs(projectRoot, target),
    });

    // The emitted Studio loaders may read `ASSETS`; a plain `wrangler deploy` after this never reconciles it.
    reconcileStudioAssets(projectRoot, target, logger);

    const commandResult: CodegenCommandResult = {
        advisories: result.advisories.map((advisory) => {
            return {
                detail: advisory.detail,
                level: advisory.level,
                name: advisory.name,
                remediation: advisory.remediation,
                suppressed: advisory.suppressed,
            };
        }),
        cronTriggers: result.cronTriggers,
        failedAdvisories: 0,
        outputDirectory: result.outputDirectory,
    };

    // What was actually emitted, from codegen itself — the set varies with the
    // project's features and `--api-spec`, so any list restated here is wrong
    // for someone.
    logger.success(`codegen wrote ${result.writtenFiles.join(", ")} to ${result.outputDirectory}`);

    // Static schema advisories (unindexed FKs, …). Surface each with its
    // remediation so the warning is actionable; one grouped `warn` keeps it in
    // line with the cron-trigger warning below.
    // A suppressed finding was accepted by an inline directive: it stays listed
    // with its reason, but it is not a warning to act on.
    const active = result.advisories.filter((advisory) => advisory.suppressed === undefined);
    const suppressed = result.advisories.filter((advisory) => advisory.suppressed !== undefined);

    if (active.length > 0) {
        const count = active.length;
        const lines = active.map((advisory) => `  [${advisory.level}] ${advisory.name} — ${advisory.detail}\n      ↳ ${advisory.remediation}`);

        logger.warn(`${count.toString()} schema ${count === 1 ? "advisory" : "advisories"}:\n${lines.join("\n")}`);
    }

    if (suppressed.length > 0) {
        const lines = suppressed.map(
            (advisory) => `  [${advisory.level}] ${advisory.name} (suppressed: ${advisory.suppressed?.reason ?? ""}) — ${advisory.detail}`,
        );

        logger.info(`${suppressed.length.toString()} suppressed:\n${lines.join("\n")}`);
    }

    const platform = reportPlatformDiagnostics(result.platformDiagnostics, logger);

    if (platform.errors.length > 0) {
        // Every message was already logged; `error` is the single-string reason
        // this command's result carries.
        commandResult.error = platform.errors.join("; ");
    }

    // An ERROR advisory says something is broken, not merely untidy — the one
    // that prompted this read "the call throws at runtime". Exiting 0 on those
    // meant three workflows could deploy and fail on first use with a green
    // build. WARN and INFO stay non-blocking.
    const { errorAdvisories, names, shouldBlock } = evaluateAdvisoryGate(commandResult.advisories, strictAdvisories);

    if (shouldBlock) {
        logger.error(
            `${errorAdvisories.length.toString()} ERROR-level ${errorAdvisories.length === 1 ? "advisory" : "advisories"} (${names.join(", ")}). ` +
                `Codegen wrote its output; this exit code is the gate. Pass --no-strict-advisories to downgrade it to a warning.`,
        );
    }

    // Distinct cron expressions map 1:1 to wrangler `triggers.crons`; Cloudflare
    // caps a Worker at CRON_TRIGGER_LIMIT of them. Jobs sharing an expression
    // count once, so this fires only on genuinely distinct over-scheduling.
    if (result.cronTriggers.length > CRON_TRIGGER_LIMIT) {
        logger.warn(
            `${result.cronTriggers.length.toString()} distinct cron expressions declared — Cloudflare allows at most ${CRON_TRIGGER_LIMIT.toString()} Cron Triggers per Worker. ` +
                `Consolidate schedules (jobs can share one expression) or move finer-grained work to Durable Object alarms via @lunora/scheduler (runAfter/runAt).`,
        );
    }

    return { declared: result, result: { ...commandResult, failedAdvisories: strictAdvisories ? errorAdvisories.length : 0 } };
};

const runCodegenCommand = (options: CodegenCommandOptions): CodegenCommandResult => runCodegenWithClasses(options).result;

/**
 * Warn about declared containers/workflows/agents the worker entry never
 * re-exports.
 *
 * The gap is invisible to everything codegen itself can see: `tsc` is clean,
 * codegen is clean, the tests pass, and wrangler only rejects the unexported
 * `class_name` at deploy — so a project can ship workflows that have no workflow
 * to run. The dev server raises it in the error overlay and `build`/`deploy`
 * warn, but a project that drives its own dev server and deploys through its own
 * IaC runs neither, and `lunora codegen` was the one command it does run that
 * stayed silent.
 *
 * A warning rather than a non-zero exit, deliberately: codegen runs on every
 * file save, and a hard failure between declaring a workflow and wiring the entry
 * would fail the edit that is halfway through fixing it. `doctor`, `prepare` and
 * `deploy` all still fail on it, which is where failing is useful.
 *
 * Lives in the command wrapper, not in `runCodegenCommand`, because inference is
 * async and that function is a published sync entry point for exactly the IaC
 * callers this helps — see `concepts/monorepos-and-iac`.
 */
const warnAboutExportGaps = async (projectRoot: string, logger: Logger, declared: DeclaredClasses | undefined, outputDirectory: string): Promise<void> => {
    let gaps: ReadonlyArray<ExportGap>;
    const schemaDirectory = resolveSchemaDirectory(projectRoot);
    // Codegen's classes stand in only when it read the schema directory this check reads, which a plugin's `schemaDir` can move.
    // `join`, not `resolve`: both sides build the path that way, and an absolute `schemaDir` is joined onto the root.
    const reusable = join(projectRoot, schemaDirectory, "_generated") === outputDirectory ? declared : undefined;

    try {
        gaps = collectExportGaps(await inferExportedClasses({ declared: reusable, projectRoot, schemaDir: schemaDirectory }));
    } catch (error: unknown) {
        // Best-effort: inference failures are owned by the commands that gate on
        // them, so this does not fail the run. It is still SAID, though —
        // returning silently made a skipped check indistinguishable from a clean
        // one, which is the same shape of quiet as the gap it looks for. A
        // project whose entry this cannot resolve would read `lunora codegen` as
        // proof its workflows are wired and find out at deploy.
        logger.warn(
            `could not check whether declared containers/workflows/agents are re-exported by the worker entry: ` +
                `${error instanceof Error ? error.message : String(error)}. Run \`lunora doctor\` to check explicitly.`,
        );

        return;
    }

    for (const gap of gaps) {
        logger.warn(
            `${gap.kind} "${gap.exportName}" is declared but ${gap.className} is not exported by the worker entry — ` +
                `add \`export * from "./lunora/_generated/${gap.module}"\` so wrangler can provision its binding. ` +
                `Until then it deploys with nothing to run.`,
        );
    }
};

/**
 * Keep the project's linters and formatters skipping what codegen just wrote.
 *
 * `init` offers this and `add` re-applies it, which covers a project scaffolded
 * by Lunora. It missed the projects that adopted Lunora INTO an existing
 * codebase — they never run `init`, so nothing ever told their linter about
 * `_generated/`, and the first `lint` after adoption buries the real findings
 * under thousands of generated-file errors. Every such project runs codegen.
 *
 * Deliberately on the COMMAND, not in `runCodegen`: the dev watcher calls the
 * library directly on every save, and re-reading four config files per keystroke
 * to write nothing is not worth it. Once per explicit `lunora codegen` is.
 *
 * Detection-driven with no prompt, like `add`: the tools present in the project
 * answer the question, and every writer is idempotent, so the common case is
 * silent. Best-effort — a lint config this cannot safely edit is reported as
 * something to paste, never a failed codegen.
 */
const syncLintIgnores = (projectRoot: string, logger: Logger): void => {
    try {
        reportLintIgnoreOutcomes(applyLintIgnores(projectRoot, detectLintTools(projectRoot)), logger);
    } catch {
        // Generated output is written and valid; a linter that could not be
        // taught about it is not a reason to fail the run.
    }
};

/** `lunora codegen` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<CodegenOptions> = defineHandler<CodegenOptions, CodegenCommandData>(async ({ cwd, format, logger, options }) => {
    const { declared, result } = runCodegenWithClasses({
        apiSpec: parseApiSpec(options.apiSpec),
        cwd,
        format,
        lazyFunctions: resolveLazyFunctions(options.lazyFunctions),
        logger,
        strictAdvisories: options.strictAdvisories,
        target: options.target,
    });

    // After codegen, so the classes it reports on are the ones just emitted. In
    // `--format json` mode stdout carries only the serialized result, so the
    // warning goes to the same stderr logger the rest of the run's prose uses.
    //
    // Only when generation actually ran. `runCodegenCommand` returns early with
    // an empty `outputDirectory` for an invalid `--format` or an unresolved
    // `--target`, and scanning then stacks export-gap warnings on top of the
    // real error — about a codegen that never happened. `outputDirectory` is the
    // signal rather than `result.error`, which is also set for a platform
    // diagnostic raised AFTER a successful emit, where the warning still applies.
    if (result.outputDirectory !== "") {
        const commandLogger = logger;

        syncLintIgnores(cwd, commandLogger);
        await warnAboutExportGaps(cwd, commandLogger, declared, result.outputDirectory);
        // Lunora keeps wrangler.jsonc in step with what codegen emits; a `cf`
        // config beside it never is (#964). Once per process tree.
        warnCloudflareCliConfigOnce(cwd, (message) => {
            commandLogger.warn(message);
        });
    }

    return {
        code: result.code ?? (result.error === undefined && result.failedAdvisories === 0 ? 0 : 1),
        data: {
            advisories: result.advisories,
            cronTriggers: result.cronTriggers,
            failedAdvisories: result.failedAdvisories,
            outputDirectory: result.outputDirectory,
        },
        error: result.error,
    };
});

export { execute, runCodegenCommand };
export type { CodegenCommandData, CodegenCommandOptions, CodegenCommandResult };
