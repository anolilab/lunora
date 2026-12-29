import { existsSync, rmSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import type { CodegenResult } from "@lunora/codegen";
import { readBoundServiceBindings, readServiceBindings, runCodegen } from "@lunora/codegen";
import type { DeployDriver, DeployRequest, DiscoveryCache, ToolchainCommand } from "@lunora/config";
import {
    clearApiSpecMarker,
    createDiscoveryCache,
    discoverContainerInfo,
    discoverSchemaInfo,
    inferLunoraBindings,
    MissingBuildOutputError,
    planToolchainInvocation,
    probeCelldToolchain,
    readApiSpecMarker,
    resolveDeployDriver,
    resolveLazyFunctions,
    resolveSchemaDirectory,
    runPostCodegenHook,
} from "@lunora/config";
import type { WranglerConfig } from "@lunora/config/cloudflare";
import {
    describePreservedCrons,
    mergeWranglerEnvironment,
    readWranglerJsonc,
    reconcileStudioAssets,
    reconcileWranglerBindings,
    reconcileWranglerCompatibilityDate,
    reconcileWranglerCrons,
    warnCloudflareCliConfigOnce,
    wranglerCodegenInputs,
} from "@lunora/config/cloudflare";
import { Spinner } from "@visulima/spinner";

import { resolveAdminBearer } from "../../util/admin-token";
import { adminFetch, describeHost, resolveAdminBaseUrl } from "../../util/admin-url";
import { evaluateAdvisoryGate, resolveStrictAdvisories } from "../../util/advisory-gate";
import type { ApiSpec } from "../../util/api-spec";
import { parseApiSpec } from "../../util/api-spec";
import reportArchitectureDiff from "../../util/architecture-diff";
import { checkArtifactsJurisdiction } from "../../util/artifacts-jurisdiction";
import { writeBindingManifestFile } from "../../util/binding-manifest-file";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { renderDeploySummary } from "../../util/deploy-summary";
import { deploysAsContainer, resolveDeployTargetOrError, resolveRunnableTargetOrError } from "../../util/deploy-target-resolve";
import { detectPackageManager, toolchainExecArgs } from "../../util/detect-package-manager";
import { isDockerAvailable } from "../../util/docker";
import { checkDurableObjectBudget } from "../../util/durable-object-budget";
import effectiveEnvironment from "../../util/effective-environment";
import type { ExitCode } from "../../util/exit-code";
import { EXIT_CODE } from "../../util/exit-code";
import { runLazySmokeLoad } from "../../util/lazy-smoke-load";
import type { Logger } from "../../util/logger";
import reportPlatformDiagnostics from "../../util/platform-diagnostics";
import projectRootFor from "../../util/project-root";
import { buildRailpackImages } from "../../util/railpack";
import { resolveWorkerUrl } from "../../util/resolve-target";
import rowCheckTargetRefusal from "../../util/row-check-target";
import type { ExpiringRowCounter, StoredRowChecker } from "../../util/schema-drift-gate";
import { runSchemaDriftGate } from "../../util/schema-drift-gate";
import type { SpawnDescriptor, Spawner } from "../../util/spawn";
import { defaultSpawner } from "../../util/spawn";
import { checkStoredRows, countExpiringRows } from "../../util/stored-row-check";
import snapshotWranglerConfig from "../../util/wrangler-snapshot";
import { validateWrangler } from "../../util/wrangler-validator";
import { clientBuildRefusal, clientBuildRuns, pluginBuildRuns, runClientBuild } from "../build/framework-build";
import type { ExportTarget } from "../data-transfer/export-rows";
import { accountPreflightError, appConfig, builtAccountError } from "./account-preflight";
import assetsRulesError from "./assets-rules";
import type { PreDeployCommand } from "./checks";
import {
    checkD1Placeholder,
    isLinkedMigrateUrl,
    resolveComposedWorkerEntry,
    runOpenShardGate,
    runPreDeployChecks,
    validateMigrateDeployPreflight,
} from "./checks";
import applySuppliedD1Ids from "./d1-ids";
import { healthCheckTimeoutError } from "./health-check";
import { generatedConfigPath, hasHyperdrivePlaceholder, provisionDeployHyperdrive } from "./hyperdrive";
import type { DeployOptions } from "./index";
import type { NodeTargetRuntime } from "./node-container";
import { buildNodeContainer, isNodeTargetRuntime, NODE_TARGET_RUNTIME_LABEL, NODE_TARGET_RUNTIMES, readNodeDeployProject } from "./node-container";
import completeDeploy from "./post-deploy";
import { offerMissingSecrets, warnDevVariablesNotPushed } from "./secrets";
import type { DeployCommandData, DeployCommandOptions, DeployCommandResult } from "./types";

const isInteractive = (options: DeployCommandOptions): boolean => {
    // `--format json` owns stdout for the JSON document — interactive spinners
    // would corrupt it, so json mode is always non-interactive.
    if (options.format === "json") {
        return false;
    }

    if (options.interactive !== undefined) {
        return options.interactive;
    }

    return process.stdout.isTTY && !process.env.CI;
};

/**
 * Build + push any Railpack `{ build }` containers before wrangler runs. Reads
 * the build sources from `lunora/containers.ts` (not wrangler.jsonc — by the
 * time it's reconciled the build kind is indistinguishable from a registry ref)
 * and delegates to the testable {@link buildRailpackImages} orchestrator.
 * Returns an error message when a build is blocked or fails, else `undefined`.
 */
const buildContainerImages = async (cwd: string, options: DeployCommandOptions): Promise<string | undefined> => {
    // A dry run must not push to the Cloudflare Registry; the read-only container checks still run in `runPreDeployChecks`.
    if (options.dryRun === true) {
        return undefined;
    }

    const targets = discoverContainerInfo(cwd, resolveSchemaDirectory(cwd), options.discoveryCache).containers.flatMap((container) =>
        container.schedulingPolicy === undefined && container.image.kind === "build"
            ? [{ buildDir: container.image.buildDir, exportName: container.exportName }]
            : [],
    );

    if (targets.length === 0) {
        return undefined;
    }

    const result = await buildRailpackImages({
        cwd,
        logger: options.logger,
        railpackAvailable: options.railpackAvailable,
        spawner: options.spawner,
        targets,
    });

    return result.code === 0 ? undefined : (result.error ?? "railpack build failed");
};

/**
 * Reconcile the committed `triggers.crons` with the schedules codegen discovered.
 *
 * `undefined` means codegen was skipped (e.g. `--prebuilt`): we have no evidence
 * of the project's crons, so leave the committed `triggers.crons` untouched —
 * clearing it would silently stop every production cron. A defined array
 * (including `[]`) means codegen ran and reconciling — clearing a
 * genuinely-removed last cron — is intended. Mirrors the
 * `if (codegen !== undefined)` guard on the schema-drift gate.
 */
const syncCronTriggers = (cwd: string, logger: Logger, cronTriggers: ReadonlyArray<string> | undefined): void => {
    if (cronTriggers === undefined) {
        return;
    }

    try {
        const reconciled = reconcileWranglerCrons(cwd, cronTriggers);

        if (reconciled.changed) {
            logger.success(`synced ${String(cronTriggers.length)} cron trigger(s) → ${reconciled.wranglerPath ?? "wrangler.jsonc"}`);
        }

        // A damaged `lunora.crons` ownership record degrades reconciliation to
        // add-only, which is safe but invisible — see `ReconcileCronsResult`.
        for (const warning of reconciled.warnings) {
            logger.warn(warning);
        }

        // The array is not the codegen-derived set. Say so — a `backupCron`
        // entry that quietly stopped being delivered is exactly the failure the
        // preservation exists to prevent, and silence is how it went unnoticed.
        const kept = describePreservedCrons(reconciled.preserved);

        if (kept !== undefined) {
            logger.info(kept);
        }
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        logger.warn(`cron trigger sync skipped: ${message}`);
    }
};

/**
 * Auto-provision the bindings the project's code implies before validating, so
 * a first deploy doesn't fail on a SESSION/SCHEDULER/DB binding the user never
 * had to hand-write. Idempotent — a no-op once the config is in sync — and
 * best-effort: a failure here must not abort the deploy, since the validator
 * still reports any genuinely missing requirement.
 */
const provisionBindings = async (
    cwd: string,
    logger: Logger,
    cronTriggers: ReadonlyArray<string> | undefined,
    target: string,
    environment: string | undefined,
    cache?: DiscoveryCache,
    skipCompanion = false,
): Promise<void> => {
    try {
        // Resolved for its side effect: reject an unregistered target before
        // reconciling a config shaped for the wrong provider. Every caller
        // (deploy, prepare, and `lunora dev`'s wrangler flavor) reconciles
        // through this function, so this is the one guard.
        resolveDeployDriver(target);

        const inferred = await inferLunoraBindings({ cache, projectRoot: cwd, schemaDir: resolveSchemaDirectory(cwd), skipCompanion });
        const reconciled = reconcileWranglerBindings(cwd, inferred, { environment, target });

        const writtenTo = reconciled.wranglerPath ?? "wrangler.jsonc";

        if (reconciled.added.length > 0) {
            logger.success(`provisioned bindings: ${reconciled.added.join(", ")} → ${writtenTo}`);
        }

        if (reconciled.updated.length > 0) {
            logger.success(`updated bindings: ${reconciled.updated.join(", ")} → ${writtenTo}`);
        }

        if (reconciled.devConfig !== undefined) {
            const { added, path, updated } = reconciled.devConfig;

            logger.success(`dev sidecar bindings: ${[...added, ...updated].join(", ")} → ${path}`);
        }

        for (const warning of reconciled.warnings) {
            logger.warn(warning);
        }
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        logger.warn(`binding inference skipped: ${message}`);
    }

    try {
        const reconciled = reconcileWranglerCompatibilityDate(cwd);

        if (reconciled.changed) {
            logger.success(
                `bumped compatibility_date to ${reconciled.date ?? "unknown"} (Workers Cache enabled) → ${reconciled.wranglerPath ?? "wrangler.jsonc"}`,
            );
        }
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        logger.warn(`compatibility date sync skipped: ${message}`);
    }

    syncCronTriggers(cwd, logger, cronTriggers);
};

/**
 * Run codegen (with optional spinner). Returns the {@link CodegenResult} on
 * success (the deploy needs its schema snapshot for the drift gate), or an
 * `{ error }` message on failure.
 */
const runCodegenStep = async (
    cwd: string,
    interactive: boolean,
    logger: Logger,
    apiSpec: ApiSpec | undefined,
    lazyFunctions: boolean | undefined,
    target: string,
    spawner: Spawner | undefined,
    jsonOutput: boolean,
    strictAdvisories: boolean,
    writeOutputs: boolean,
    lunoraDirectory: string,
): Promise<{ error?: string; result?: CodegenResult }> => {
    let codegenSpinner: Spinner | undefined;

    if (interactive) {
        codegenSpinner = new Spinner({ name: "dots" });
        codegenSpinner.start("running codegen");
    } else {
        logger.info("running codegen");
    }

    try {
        const result = runCodegen({
            apiSpec,
            dryRun: !writeOutputs,
            lazyFunctions,
            lunoraDirectory,
            projectRoot: cwd,
            target,
            ...wranglerCodegenInputs(cwd, target),
        });

        if (writeOutputs) {
            reconcileStudioAssets(cwd, target, logger);
        }

        codegenSpinner?.succeed("codegen complete");

        if (!codegenSpinner) {
            logger.success("codegen complete");
        }

        // Portability diagnostics (`platform_unsupported_feature` /
        // `platform_unknown_target`) mean the emitted `ctx.*` surface does not
        // match what the deploy target can actually serve — always blocking,
        // no opt-out, same as every other codegen caller
        // (`reportPlatformDiagnostics` is shared for exactly this reason).
        const platform = reportPlatformDiagnostics(result.platformDiagnostics, logger);

        if (platform.errors.length > 0) {
            // Every message was already logged above; the returned `error` is the
            // single-string abort reason the deploy result carries.
            return { error: platform.errors.join("; ") };
        }

        // ERROR-level schema advisories ("the call throws at runtime") gate on
        // the same `--no-strict-advisories` opt-out `lunora codegen` uses, so a
        // legitimately-partial target can still ship interactively while CI
        // stays strict by default.
        const { errorAdvisories, names, shouldBlock } = evaluateAdvisoryGate(result.advisories, strictAdvisories);

        if (shouldBlock) {
            const message =
                `${errorAdvisories.length.toString()} ERROR-level ${errorAdvisories.length === 1 ? "advisory" : "advisories"} (${names.join(", ")}). ` +
                // Command-neutral: this pipeline is reached from `deploy`, `prepare`
                // AND `build`, and all three now register the flag it names.
                `Pass --no-strict-advisories to downgrade this to a warning and continue.`;

            logger.error(message);

            return { error: message };
        }

        // Codegen ran in-process, not through the project's own `codegen`
        // script. Without this a deploy would ship output the project considers
        // unfinished, and the deploy pipeline has no reason to run that script
        // first, so nothing else would catch it.
        // A bundler plugin's build already ran this hook after its own codegen and before it bundled. Running it again would repeat it.
        const postCodegen = writeOutputs ? await runPostCodegenHook({ cwd, logger, spawner, stdoutToStderr: jsonOutput }) : undefined;

        // Already logged by the hook — this only decides that it BLOCKS.
        if (postCodegen?.error !== undefined) {
            return { error: postCodegen.error };
        }

        return { result };
    } catch (error: unknown) {
        codegenSpinner?.failed("codegen failed");

        const message = error instanceof Error ? error.message : String(error);

        logger.error(`codegen failed: ${message}`);

        return { error: `codegen failed: ${message}` };
    }
};

/**
 * Why `--preview` is refused. Cloudflare generates no version preview URL for a
 * Worker that implements a Durable Object, which every Lunora app does, and an
 * uploaded version runs against production's Durable Objects, D1 and R2. An
 * isolated copy is a separate Worker with its own resources: `lunora preview`.
 */
const PREVIEW_REFUSAL =
    "--preview is not supported: Cloudflare gives a Worker that implements a Durable Object no version preview URL, and a version shares " +
    "production's Durable Objects, D1 and R2. Deploy an isolated copy with `lunora preview deploy <name>` (its own Worker, Durable Object " +
    "namespace, D1, R2 and KV; `lunora preview delete <name>` removes it), or validate without publishing with `--dry-run`.";

/**
 * The neutral deploy request these options describe. The projection's
 * `configPath` is added when the command is planned
 * ({@link planToolchainInvocation}).
 */
const deployRequestFor = (cwd: string, options: DeployCommandOptions): DeployRequest => {
    return {
        dryRun: options.dryRun,
        // Class-B composition: bundle the `src/worker.ts` wrapper (which the
        // framework's CF adapter can't clobber) instead of the adapter-owned `main`.
        entry: resolveComposedWorkerEntry(cwd),
        environment: options.env,
        outDir: options.outDir,
        secretsFile: options.secretsFile,
        outFile: options.outFile,
        preview: options.preview,
        temporary: options.temporary,
    };
};

/**
 * Plan the target's deploy command without writing anything. The argv builder
 * is where a host refuses an option it has no equivalent for (celld has no
 * `--env`, `--temporary`, …), so the pre-deploy pipeline plans once up front — a
 * refusal then stops the deploy before codegen or provisioning has touched a
 * file — and {@link buildDeployCommand} plans again, against the provisioned
 * config, to run it.
 */
const planDeploy = (cwd: string, options: DeployCommandOptions, driver: DeployDriver): ReturnType<typeof planToolchainInvocation> => {
    const { toolchain } = driver;

    // `resolveRunnableTargetOrError` rejects a toolchain-less target (Node) at
    // selection; this is the backstop for a direct caller that skipped it.
    if (toolchain === undefined) {
        throw new Error(`deploy target "${driver.id}" has no command-line toolchain`);
    }

    const request = deployRequestFor(cwd, options);

    return planToolchainInvocation(driver, cwd, "deploy", (configPath) => toolchain.deploy({ ...request, configPath }));
};

/**
 * Assemble the target's deploy argv (the package-manager launcher is prepended
 * by the caller via {@link toolchainExecArgs}), write the config projection it
 * reads, and say what that projection left out.
 */
const buildDeployCommand = (cwd: string, options: DeployCommandOptions, driver: DeployDriver): ToolchainCommand => {
    const invocation = planDeploy(cwd, options, driver);
    const composedEntry = resolveComposedWorkerEntry(cwd);

    if (composedEntry !== undefined) {
        options.logger.info(`class-B composition: deploying ${composedEntry} (overrides wrangler main)`);
    }

    // A short-lived account is wrangler-provisioned when unauthenticated; it
    // errors itself if credentials are already present.
    if (options.temporary) {
        options.logger.info("temporary account: deploying to a short-lived Cloudflare account (~60min); wrangler will print a claim URL");
    }

    // A dry run validates + bundles without publishing. Nothing ships, so the
    // post-deploy finalize (migrations, baseline re-bless) is skipped by the caller.
    if (options.dryRun) {
        options.logger.info("dry run: validating + bundling without publishing");
    }

    // `lunora build` writes the bundled worker (+ esbuild metafile) to disk for
    // CI artifacting / bundle inspection.
    if (options.outDir !== undefined) {
        options.logger.info(`build artifact: emitting bundle to ${options.outDir}`);
    }

    invocation.commit();

    // Those keys configure nothing on that host, and an operator reading the
    // Cloudflare config should not assume otherwise.
    if (invocation.projection !== undefined && invocation.projection.dropped.length > 0) {
        options.logger.warn(
            `${driver.name} ignores these wrangler keys, so they were left out of ${invocation.projection.configPath}: ${invocation.projection.dropped.join(", ")}`,
        );
    }

    return invocation.command;
};

/**
 * Failed-deploy result with the empty validation shape shared by every
 * pre-wrangler abort. Exit 2 by default: everything that aborts before wrangler
 * runs — the pipeline, the `--migrate` preflight, the entry build — refuses
 * because the project or the invocation is wrong, never because the deploy
 * itself failed. A check that resolved a different bucket passes `code`.
 */
const NO_VALIDATION: DeployCommandResult["validation"] = { problems: [], wranglerPath: undefined };

const abortResult = (error: string, extra?: Partial<DeployCommandResult>): DeployCommandResult => {
    return {
        code: EXIT_CODE.USAGE,
        descriptor: undefined,
        error,
        validation: NO_VALIDATION,
        ...extra,
    };
};

/**
 * The `_headers` / `_redirects` limit error of the app's assets, logged. It runs once the client build and the codegen hooks have
 * written their rules, which include Lunora's own block, and before a container image is pushed.
 */
const appRulesError = (options: DeployCommandOptions, cwd: string, target: string): string | undefined => {
    const error = target === "cloudflare" ? assetsRulesError(appConfig(options, cwd)) : undefined;

    if (error !== undefined) {
        options.logger.error(error);
    }

    return error;
};

/**
 * Log wrangler.jsonc validation problems (if any) and report whether the deploy
 * must abort.
 *
 * Warnings are printed too, not just `report.errors`. This command is the one
 * that actually ships a Worker, so a warning it swallows is one the user meets
 * as a wrangler failure instead — which is what happened while the
 * unexported-class check was warning-level (it blocks now), and still applies to
 * the `unverifiedKeys` env-override notice and the missing-assets-directory
 * warning.
 */
const reportWranglerProblems = (validation: { problems: ReadonlyArray<string>; report?: { warnings: ReadonlyArray<string> } }, logger: Logger): boolean => {
    for (const warning of validation.report?.warnings ?? []) {
        logger.warn(`wrangler.jsonc: ${warning}`);
    }

    if (validation.problems.length === 0) {
        return false;
    }

    logger.error("wrangler.jsonc validation failed:");

    for (const problem of validation.problems) {
        logger.error(`  - ${problem}`);
    }

    return true;
};

/**
 * Assemble the wrangler {@link SpawnDescriptor}, including how its stdout is
 * handled — the one decision that has to be right for `--format json` to stay
 * pipeable:
 *
 * Pretty + publishing uses `captureStdout` (buffered AND teed, so the URL can be
 * read while the user still watches live progress). Json + publishing uses
 * `captureStdoutSilently` (buffered, never teed — the caller replays it to
 * stderr), because `captureStdout` there would interleave with the single JSON
 * document on stdout and corrupt it. A dry run has nothing to read, so its
 * stdout is left alone (mapped to stderr in json mode).
 */
const buildDeploySpawn = (cwd: string, options: DeployCommandOptions, driver: DeployDriver): SpawnDescriptor => {
    const jsonFormat = options.format === "json";
    // Read the deployed URL off wrangler's stdout on EVERY publishing run — a
    // `--format json` deploy needs to report where the thing went
    // just as much as a first pretty deploy does, and a re-deploy is how a
    // CHANGED url gets noticed.
    const publishes = options.dryRun !== true;

    const deployCommand = buildDeployCommand(cwd, options, driver);
    const exec = toolchainExecArgs(detectPackageManager(cwd), deployCommand);

    return {
        args: exec.args,
        captureStdout: publishes && !jsonFormat,
        captureStdoutSilently: publishes && jsonFormat,
        command: exec.command,
        cwd,
        stdoutToStderr: jsonFormat && !publishes,
    };
};

/**
 * {@link runPreDeployPipeline}'s outcome. Split on `error` so a passing run
 * always carries its resolved `target` — the caller must never fall back to
 * `resolveDeployDriver`'s default (Cloudflare) for a target it did not resolve.
 */
type PreDeployPipelineResult =
    | {
          /** Set when a check resolved its own exit code — otherwise the caller's default applies. */
          code?: ExitCode;
          error: string;
          schemaDrift?: { blocked: boolean; reason: string };
          target?: string;
          validation: DeployCommandResult["validation"];
      }
    | {
          codegen?: CodegenResult;
          error?: never;
          reblessSchemaBaseline?: () => void;
          recordArchitecture?: () => void;
          target: string;
          validation: DeployCommandResult["validation"];
      };

/** Why this run deploys no services, or `undefined` when it deploys them. */
const serviceDeploySkipReason = (options: DeployCommandOptions): string | undefined => {
    if (options.skipServices === true) {
        return "--skip-services";
    }

    // A service is deployed under its own name, which is production's: a preview
    // deploying it would replace the Worker production calls.
    if (options.isolatedPreview === true) {
        return "a preview never deploys services: they are production's Workers";
    }

    // A temporary account is the app's alone: services deployed with the real
    // login would land elsewhere, and the bindings could never resolve.
    if (options.temporary === true) {
        return "--temporary deploys the app to a throwaway account";
    }

    return undefined;
};

/**
 * The wrangler configs of the app's own services this run publishes, for the checks that run before any build; none when it publishes no
 * services. The companion is left out: it is generated, has no app code to read, and is written by codegen, which runs after these checks.
 */
const gateServicePaths = (cwd: string, options: DeployCommandOptions): string[] =>
    serviceDeploySkipReason(options) === undefined ? readServiceBindings(cwd).services.map((service) => service.wranglerPath) : [];

// A service is its own Worker, so its own client build runs first, from its folder. The parent driver deploys it, so the build must
// target the same host, and run for the environment wrangler deploys.
const serviceBuildOptions = (
    directory: string,
    options: DeployCommandOptions,
    driver: DeployDriver,
    frameworkBuild: boolean | undefined,
    spawner: Spawner,
): Parameters<typeof runClientBuild>[0] => {
    return {
        cwd: directory,
        environment: options.env,
        frameworkBuild,
        lazyFunctions: resolveLazyFunctions(options.lazyFunctions),
        logger: options.logger,
        outputJson: options.format === "json" || options.clientBuildOutputJson === true,
        spawner,
        strictAdvisories: resolveStrictAdvisories(options),
        target: driver.id,
    };
};

/**
 * The driver's toolchain when its services deploy from here. Otherwise the reason is logged, with the services it leaves undeployed,
 * and `undefined` is returned.
 */
const serviceToolchain = (
    services: ReadonlyArray<{ worker: string }>,
    options: DeployCommandOptions,
    driver: DeployDriver,
): NonNullable<DeployDriver["toolchain"]> | undefined => {
    const { toolchain } = driver;
    const skipped = toolchain === undefined ? `target "${driver.id}" has no deploy command` : serviceDeploySkipReason(options);

    if (skipped !== undefined || toolchain === undefined) {
        const names = services.map((service) => service.worker).join(", ");

        options.logger.warn(`services not deployed (${skipped ?? ""}): ${names} — deploy them yourself if the app calls anything new`);

        return undefined;
    }

    return toolchain;
};

/**
 * The first service whose client build the target refuses, named, so the deploy stops before any service is deployed. A refusal found
 * after an earlier service deployed would leave a partial set.
 */
const firstServiceRefusal = (
    services: ReadonlyArray<{ name: string; worker: string; wranglerPath: string }>,
    buildFor: (directory: string) => Parameters<typeof runClientBuild>[0],
): string | undefined => {
    for (const service of services) {
        const refusal = clientBuildRefusal(buildFor(dirname(service.wranglerPath)));

        if (refusal !== undefined) {
            return `service ${service.name} (${service.worker}): ${refusal}`;
        }
    }

    return undefined;
};

/**
 * The service refusal a deploy would hit, found before the app's client build writes anything. Read-only: it reads the service
 * bindings and runs the same refusal check the service loop runs. Services the deploy skips are not checked, as in the loop.
 */
const serviceRefusalBeforeWrites = (cwd: string, options: DeployCommandOptions, target: string): string | undefined => {
    const { error, services } = readBoundServiceBindings(cwd, resolveSchemaDirectory(cwd));

    // A read error is reported by the deploy itself; there is nothing to refuse here.
    if (error !== undefined || services.length === 0) {
        return undefined;
    }

    const driver = resolveDeployDriver(target);

    if (driver.toolchain === undefined || serviceDeploySkipReason(options) !== undefined) {
        return undefined;
    }

    const frameworkBuild = options.skipCodegen === true ? false : options.frameworkBuild;
    const workers = [...new Map(services.map((service) => [service.wranglerPath, service])).values()];

    return firstServiceRefusal(workers, (directory) => serviceBuildOptions(directory, options, driver, frameworkBuild, defaultSpawner));
};

/**
 * The refusals that stop a deploy before anything is written: an unusable target, an option the target refuses, and the
 * open-shard gate. {@link runDeployCommand} runs them before the client build, so a refused deploy leaves the project as
 * it found it; the pipeline runs them again, which is cheap and writes nothing.
 */
const preflightDeploy = (
    options: DeployCommandOptions,
    command: PreDeployCommand,
    beforeBuild: boolean,
): { code?: ExitCode; error: string; kind: "refused"; validation: DeployCommandResult["validation"] } | { kind: "ok"; target: string } => {
    const cwd = options.cwd ?? process.cwd();

    // Resolved ONCE, and before anything writes. This rewrites `_generated/*`
    // and may mutate `wrangler.jsonc` well before the wrangler step, so
    // validating at the point of driver use would leave those side effects behind
    // on an unknown target. Resolving here also means `lunora.config.*`'s `target`
    // reaches the driver, not just the `--target` flag.
    //
    // The `Runnable` form additionally rejects a registered-but-undeployable
    // target (a driver with no toolchain). That has to happen here rather than at
    // the wrangler step: codegen below tailors the whole `ctx.*` surface to the
    // target's capability matrix, and failing after that leaves the app rewritten
    // for a target it then refuses to ship.
    const resolvedTarget = resolveRunnableTargetOrError(cwd, options.target);

    if (resolvedTarget.target === undefined) {
        const message = resolvedTarget.error ?? "unknown deploy target";

        // Logged here, not just returned: the caller only prints `error` in
        // `--format json` mode, so a bare return exits 1 in silence.
        options.logger.error(message);

        return { kind: "refused", error: message, validation: NO_VALIDATION };
    }

    if (options.preview === true) {
        options.logger.error(PREVIEW_REFUSAL);

        return { kind: "refused", code: EXIT_CODE.USAGE, error: PREVIEW_REFUSAL, validation: NO_VALIDATION };
    }

    // An option the target refuses (celld has no `--env`, `--temporary`, …) has to
    // stop the deploy HERE, before codegen rewrites `_generated/*` and
    // provisioning writes `wrangler.jsonc` — not at the deploy step, after both.
    try {
        planDeploy(cwd, options, resolveDeployDriver(resolvedTarget.target));
    } catch (error) {
        // A client build this run is about to make creates the output a target needs, so that refusal waits for the
        // pipeline, after the build. An option the target refuses stops the deploy here, before anything is written.
        if (!(
            beforeBuild &&
            error instanceof MissingBuildOutputError &&
            clientBuildRuns(cwd, options.skipCodegen === true ? false : options.frameworkBuild, options.env)
        )) {
            const message = error instanceof Error ? error.message : String(error);

            options.logger.error(message);

            return { kind: "refused", error: message, validation: NO_VALIDATION };
        }
    }

    // The open-shard gate reads only source and Wrangler entrypoints, so it runs before codegen or
    // provisioning writes anything. A service is published only when this run deploys services.
    const gateError = options.openShardGatePassed === true ? undefined : runOpenShardGate(cwd, options, command, gateServicePaths(cwd, options));

    if (gateError !== undefined) {
        return { kind: "refused", code: gateError.code, error: gateError.error, validation: NO_VALIDATION };
    }

    // A service the target refuses stops the deploy here too: after the app's client build, a refused service would have left the
    // app's build output behind for nothing.
    const serviceRefusal = serviceRefusalBeforeWrites(cwd, options, resolvedTarget.target);

    if (serviceRefusal !== undefined) {
        options.logger.error(serviceRefusal);

        return { kind: "refused", code: EXIT_CODE.USAGE, error: serviceRefusal, validation: NO_VALIDATION };
    }

    return { kind: "ok", target: resolvedTarget.target };
};

// The spec to emit: the flag when given, else the one the client build's plugin emitted in this run (its codegen runs first and would
// otherwise be overridden by this run's default, deleting the files the plugin wrote).
const apiSpecFor = (options: DeployCommandOptions, cwd: string): ApiSpec | undefined =>
    options.apiSpec ?? (options.clientBuildRan === true ? readApiSpecMarker(cwd) : undefined);

/**
 * The celld toolchain a deploy runs (`celld`, `esbuild`, and `CELLD_BUCKET` for a
 * live deploy): its warnings print, and its errors come back as the deploy's
 * refusal. `prepare` writes nothing to the bucket, so it is probed as a dry run.
 * Nothing for any other target.
 */
const celldToolchainError = async (options: DeployCommandOptions, target: string, command: PreDeployCommand): Promise<string | undefined> => {
    if (target !== "celld") {
        return undefined;
    }

    const probe = await (options.celldToolchain ?? probeCelldToolchain)({
        dryRun: command === "prepare" || options.dryRun === true,
        env: process.env,
        purpose: "deploy",
    });

    for (const warning of probe.warnings) {
        options.logger.warn(warning);
    }

    return probe.errors.length > 0 ? probe.errors.join("; ") : undefined;
};

/**
 * The drift gate's stored-row read for `lunora deploy`: the deployed worker the
 * env-guarded `--migrate-url` (or the project link) names, under the admin
 * bearer. No URL means no target — never the localhost default, which would
 * judge a production schema change by an empty dev database.
 *
 * The deployed worker the gate reads rows from, or why there is none.
 */
const rowReadTarget = (cwd: string, options: DeployCommandOptions): { reason: string } | { target: ExportTarget | undefined } => {
    // An empty `--migrate-url` is unset, and the link recorded for this `--env` stands in for a missing one.
    const url = resolveWorkerUrl({ cwd, env: options.env, url: options.migrateUrl });
    const refusal = url === undefined ? undefined : rowCheckTargetRefusal(cwd, options.env, url);

    if (refusal !== undefined) {
        return { reason: refusal };
    }

    const baseUrl = url === undefined ? undefined : resolveAdminBaseUrl(url, options.logger, cwd);
    const token = baseUrl === undefined ? undefined : resolveAdminBearer({ cwd, token: options.migrateToken, url: baseUrl }).token;

    if (baseUrl !== undefined && token && url !== undefined && isLinkedMigrateUrl(cwd, options, url)) {
        if (options.migrateYes !== true) {
            return {
                reason: `${describeHost(baseUrl)} is the worker .lunora/project.json links, and the admin token is not sent to a linked worker unconfirmed; pass --migrate-yes to accept it, or name it with --migrate-url, to check them`,
            };
        }

        options.logger.warn(`deploy: reading the stored rows from ${describeHost(baseUrl)}, the worker .lunora/project.json links (accepted by --migrate-yes)`);
    }

    return { target: baseUrl === undefined || !token ? undefined : { baseUrl, fetchImpl: options.fetchImpl ?? adminFetch, token } };
};

type RowReadTarget = ReturnType<typeof rowReadTarget>;

const storedRowChecker =
    (target: () => RowReadTarget, codegen: CodegenResult): StoredRowChecker =>
    async (changes) => {
        const read = target();

        return "reason" in read
            ? { kind: "inconclusive", reason: read.reason }
            : checkStoredRows({ changes, tables: codegen.schemaTables, target: read.target });
    };

/** The count behind a TTL warning: how many stored rows the next sweep deletes. Best-effort, from the same target as the row check. */
const expiringRowCounter =
    (target: () => RowReadTarget): ExpiringRowCounter =>
    async (changes) => {
        const read = target();

        return "reason" in read ? read.reason : countExpiringRows({ changes, now: Date.now(), target: read.target });
    };

/** The gate's readers of the deployed worker's rows: only `lunora deploy` has one. */
const rowReaders = (
    command: string,
    cwd: string,
    options: DeployCommandOptions,
    codegen: CodegenResult,
): { checkStoredRows?: StoredRowChecker; countExpiringRows?: ExpiringRowCounter } => {
    if (command !== "deploy") {
        return {};
    }

    // Resolved on first use and shared, so a linked target accepted by --migrate-yes is announced once per deploy.
    let resolved: RowReadTarget | undefined;
    const target = (): RowReadTarget => {
        resolved ??= rowReadTarget(cwd, options);

        return resolved;
    };

    return { checkStoredRows: storedRowChecker(target, codegen), countExpiringRows: expiringRowCounter(target) };
};

/**
 * The D1 ids the environment supplies, written into the project's config and, when this run's client build made one, its generated copy.
 * `options.env` is the environment wrangler deploys: `lunora deploy` resolves `CLOUDFLARE_ENV` into it at its entry (see
 * `effectiveEnvironment`), so nothing here reads the variable itself. `lunora prepare` takes no `--env` and leaves it unset.
 */
const applyPipelineD1Ids = (cwd: string, options: DeployCommandOptions, command: PreDeployCommand): string | undefined =>
    applySuppliedD1Ids({
        clientBuilt: options.clientBuilt,
        command,
        cwd,
        logger: options.logger,
        wranglerEnvironment: options.env,
    });

/**
 * Everything both `lunora prepare` and `lunora deploy` must do before anything
 * ships: resolve the target, run codegen (with its post-hook, platform
 * diagnostics and ERROR-advisory gate), gate on schema drift, provision the
 * bindings the code implies, run the read-only pre-deploy checks, and validate
 * the resulting wrangler config.
 *
 * Shared because it was written twice. `prepare` had its own copy of the same
 * five steps and the two had already drifted in the direction that matters: only
 * deploy gated on ERROR-level advisories, so a CI job could run `lunora prepare`,
 * go green, and still be rejected by the deploy it was meant to pre-check. They
 * also provisioned differently — deploy reconciled inline, prepare went through
 * `DeployDriver.provision` — so "prepare then deploy" could reconcile twice by
 * two routes.
 *
 * Not identical in every respect: `prepare` takes no `--env`, so it always sees
 * the top-level config view while `deploy --env <name>` sees the environment's
 * own (non-inheritable) `vars` / `d1_databases` / `containers`. A green
 * `prepare` therefore does not prove a `deploy --env <name>` will pass.
 *
 * Stops before the container BUILD and the wrangler invocation, which is exactly
 * the line between the two commands: `prepare` answers "would this deploy?"
 * without pushing an image or a bundle.
 */
const runPreDeployPipeline = async (options: DeployCommandOptions, command: PreDeployCommand): Promise<PreDeployPipelineResult> => {
    const cwd = options.cwd ?? process.cwd();
    const interactive = isInteractive(options);
    const strictAdvisories = resolveStrictAdvisories(options);

    const preflight = preflightDeploy(options, command, false);

    if (preflight.kind === "refused") {
        return { code: preflight.code, error: preflight.error, validation: preflight.validation };
    }

    const { target } = preflight;

    // The same stop for a missing celld toolchain (`celld`, `esbuild`, the fleet
    // bucket): it is checked before codegen or provisioning writes a file.
    const toolchainError = await celldToolchainError(options, target, command);

    if (toolchainError !== undefined) {
        options.logger.error(toolchainError);

        // Not a usage error: the project is fine and the machine is not — the same
        // bucket the Docker check uses.
        return { code: EXIT_CODE.MISSING_DEPENDENCY, error: toolchainError, target, validation: NO_VALIDATION };
    }

    const schemaDirectory = resolveSchemaDirectory(cwd);
    let codegen: CodegenResult | undefined;

    if (!options.skipCodegen) {
        const codegenStep = await runCodegenStep(
            cwd,
            interactive,
            options.logger,
            apiSpecFor(options, cwd),
            resolveLazyFunctions(options.lazyFunctions),
            target,
            options.spawner,
            options.format === "json",
            strictAdvisories,
            options.clientBuildRan !== true,
            schemaDirectory,
        );

        if (codegenStep.error !== undefined) {
            return { error: codegenStep.error, target, validation: NO_VALIDATION };
        }

        codegen = codegenStep.result;
        // Codegen rewrites what discovery reads; nothing memoised before it may outlive it.
        options.discoveryCache?.clear();
    }

    let reblessSchemaBaseline: (() => void) | undefined;

    if (codegen !== undefined) {
        const gate = await runSchemaDriftGate({
            allowDrift: options.allowSchemaDrift === true,
            ...rowReaders(command, cwd, options, codegen),
            codegen,
            command,
            logger: options.logger,
        });

        if (gate.blocked) {
            return {
                error: `schema drift gate blocked ${command}`,
                schemaDrift: { blocked: true, reason: gate.reason },
                target,
                validation: NO_VALIDATION,
            };
        }

        reblessSchemaBaseline = gate.rebless;
    }

    const recordArchitecture = codegen && reportArchitectureDiff({ current: codegen.architecture, cwd, environment: options.env, logger: options.logger });

    // Provisioning WRITES `wrangler.jsonc`. On a dry run those writes are rolled
    // back — but not here: the caller owns that window, because the artifacts
    // that have to read the provisioned config (the wrangler bundle, and
    // `build --emit-bindings`'s requirements document) are produced after this
    // function returns. Restoring here derived both from the reverted config, so
    // `build --emit-bindings` handed a deployer `"crons": []` for an app with a
    // nightly cron. See `snapshotWranglerConfig`.
    // A deploy that skips services never ships the companion Worker either, so the app must not bind it: wrangler would fail to resolve it.
    await provisionBindings(
        cwd,
        options.logger,
        codegen?.cronTriggers,
        target,
        options.env,
        options.discoveryCache,
        serviceDeploySkipReason(options) !== undefined,
    );

    // After provisioning, which is what writes the placeholder, and before the guard that refuses it. Not for a preview: its
    // `env` block holds databases made for that preview alone, and a supplied id would point it at the shared one. Not for a
    // temporary deploy either: its Worker goes to a throwaway account that does not own the supplied database.
    const d1IdError =
        target === "cloudflare" && options.isolatedPreview !== true && options.temporary !== true ? applyPipelineD1Ids(cwd, options, command) : undefined;

    if (d1IdError !== undefined) {
        return { code: EXIT_CODE.USAGE, error: d1IdError, target, validation: NO_VALIDATION };
    }

    // Checks only, here: the Hyperdrive config is created just before wrangler runs (in `executeDeploy`),
    // so a later precheck or validation failure cannot leave an account resource behind.
    const hyperdriveError = await provisionDeployHyperdrive(cwd, options, command, target, "check");

    if (hyperdriveError !== undefined) {
        return { error: hyperdriveError, target, validation: NO_VALIDATION };
    }

    const checkError = runPreDeployChecks(cwd, options, command, target);

    if (checkError !== undefined) {
        return { code: checkError.code, error: checkError.error, target, validation: NO_VALIDATION };
    }

    // `--env <name>` validates the env-scoped view — a binding present only at
    // the top level is a real gap for that environment (non-inheritable; see
    // wrangler-validator.ts's NON_INHERITABLE_KEYS).
    const validation = validateWrangler({ environment: options.env, projectRoot: cwd, schemaDir: schemaDirectory });

    if (reportWranglerProblems(validation, options.logger)) {
        return { error: "wrangler validation failed", target, validation };
    }

    return { codegen, reblessSchemaBaseline, recordArchitecture, target, validation };
};

// Clears the redirect a build left behind, so one present after the build is this run's.
const clearDeployRedirect = (directory: string): void => {
    rmSync(join(directory, ".wrangler", "deploy", "config.json"), { force: true });
};

/**
 * Refuses or runs one service's client build and reports whether it ran. A refused build keeps the redirect a previous deploy
 * left; an allowed one clears it first, so a redirect present afterwards is this run's.
 */
const buildService = async (
    serviceBuild: Parameters<typeof runClientBuild>[0],
    frameworkBuild: boolean | undefined,
    environment: string | undefined,
): Promise<{ built: boolean; error: string | undefined }> => {
    const refusal = clientBuildRefusal(serviceBuild);

    if (refusal !== undefined) {
        return { built: false, error: refusal };
    }

    const built = clientBuildRuns(serviceBuild.cwd, frameworkBuild, environment);

    if (built) {
        clearDeployRedirect(serviceBuild.cwd);
    }

    return { built, error: await runClientBuild(serviceBuild) };
};

// The redirect is this run's output when the build ran (it cleared the old one first), or the artifact an earlier build left
// when the deploy is prebuilt or skips builds on purpose. A normal deploy whose service needed no build deploys the source config.
const serviceDeployConfig = (wranglerPath: string, built: boolean, frameworkBuild: boolean | undefined): string | undefined =>
    built || frameworkBuild === false ? generatedConfigPath(wranglerPath) : undefined;

/**
 * The read-only binding checks for one service, against its own source config. A D1 placeholder
 * is refused, and the Hyperdrive "check" phase stops on a missing connection string or credentials,
 * before any create call. Returns the blocking error.
 */
const checkServiceBindings = async (wranglerPath: string, options: DeployCommandOptions, driver: DeployDriver): Promise<string | undefined> => {
    const directory = dirname(wranglerPath);
    const placeholder = checkD1Placeholder(directory, options.logger, "deploy", driver.id, options.env, wranglerPath);

    return placeholder ?? provisionDeployHyperdrive(directory, options, "deploy", driver.id, "check", wranglerPath);
};

/** A service's deploy config: the copy its build left, or a prebuilt one, when wrangler reads that, else its source config. */
interface ServiceDeployTarget {
    /** Whether this run's build wrote the generated copy. */
    built: boolean;
    /** The config wrangler deploys: its bindings are checked and provisioned here. */
    config: string;
    /** A generated copy is already resolved for one environment, so its bindings are read without `--env`. */
    resolved: boolean;
    service: { name: string; worker: string; wranglerPath: string };
}

const serviceDeployTargets = (
    workers: ReadonlyArray<{ name: string; worker: string; wranglerPath: string }>,
    builds: boolean[],
    frameworkBuild: boolean | undefined,
): ServiceDeployTarget[] =>
    workers.map((service, index) => {
        const built = builds[index] === true;
        const generated = serviceDeployConfig(service.wranglerPath, built, frameworkBuild);

        return { built, config: generated ?? service.wranglerPath, resolved: generated !== undefined, service };
    });

/**
 * The read-only checks for a service's deploy config: its D1 placeholders, and the Hyperdrive "check" phase. A prebuilt copy can hold a
 * placeholder its source no longer has, and its environment is unknown, so a Hyperdrive placeholder in it cannot be resolved for a
 * named `--env`. Returns the failure that stops the deploy, if any.
 */
const checkServiceTarget = async (
    target: ServiceDeployTarget,
    options: DeployCommandOptions,
    driver: DeployDriver,
): Promise<BeforeSpawnFailure | undefined> => {
    const { config, resolved, service } = target;

    // A redirect to a file that is not there is wrangler's to report, and there is no config to check.
    if (!existsSync(config)) {
        return undefined;
    }

    const directory = dirname(service.wranglerPath);
    const environment = resolved ? undefined : options.env;
    const placeholder = checkD1Placeholder(directory, options.logger, "deploy", driver.id, environment, config);

    if (placeholder !== undefined) {
        return { code: EXIT_CODE.USAGE, error: `service ${service.name} (${service.worker}): ${placeholder}` };
    }

    if (resolved && !target.built && options.env !== undefined && hasHyperdrivePlaceholder(directory, undefined, config)) {
        const error = `service ${service.name} (${service.worker}): its prebuilt config ${config} still has a Hyperdrive placeholder, and it was not built for --env ${options.env}, so it cannot be resolved here. Build it with CLOUDFLARE_ENV=${options.env}.`;

        options.logger.error(error);

        return { code: EXIT_CODE.USAGE, error };
    }

    const hyperdriveError = await provisionDeployHyperdrive(
        directory,
        { ...options, clientBuildEnvironment: undefined, env: environment },
        "deploy",
        driver.id,
        "check",
        config,
    );

    return hyperdriveError === undefined ? undefined : { code: EXIT_CODE.USAGE, error: `service ${service.name} (${service.worker}): ${hyperdriveError}` };
};

/** The read-only checks of every service's deploy config, in service order. The first refusal is returned, before any service is created or deployed. */
const checkServiceTargets = async (
    cwd: string,
    targets: ServiceDeployTarget[],
    options: DeployCommandOptions,
    driver: DeployDriver,
): Promise<BeforeSpawnFailure | undefined> => {
    for (const target of targets) {
        // eslint-disable-next-line no-await-in-loop -- checks run in service order, and the first refusal stops before any service is created or deployed
        const failure = await checkServiceTarget(target, options, driver);

        if (failure !== undefined) {
            return failure;
        }
    }

    const deployed = targets.map(({ config, resolved }) => {
        return { environment: resolved ? undefined : options.env, path: config };
    });
    const accountError = await builtAccountError(
        options,
        cwd,
        driver.id,
        targets.map(({ service }) => service.wranglerPath),
        deployed,
    );

    if (accountError !== undefined) {
        return { code: EXIT_CODE.FAILURE, error: accountError };
    }

    const rulesError = driver.id === "cloudflare" ? assetsRulesError(deployed) : undefined;

    if (rulesError !== undefined) {
        options.logger.error(rulesError);

        return { code: EXIT_CODE.USAGE, error: rulesError };
    }

    return undefined;
};

/**
 * Create a service's Hyperdrive configs and write their ids into its deploy config. The source config gets the same ids when it is not the
 * config wrangler deploys, so a later deploy that reads the source needs no credentials for them.
 */
const createServiceBindings = async (
    target: ServiceDeployTarget,
    options: DeployCommandOptions,
    driver: DeployDriver,
): Promise<BeforeSpawnFailure | undefined> => {
    const { config, resolved, service } = target;

    if (!existsSync(config)) {
        return undefined;
    }

    const directory = dirname(service.wranglerPath);
    const environment = resolved ? undefined : options.env;
    const clientBuildEnvironment = target.built ? options.env : undefined;
    const error = await provisionDeployHyperdrive(directory, { ...options, clientBuildEnvironment, env: environment }, "deploy", driver.id, "create", config);

    if (error !== undefined) {
        return { code: EXIT_CODE.FAILURE, error: `service ${service.name} (${service.worker}): ${error}` };
    }

    if (config === service.wranglerPath) {
        return undefined;
    }

    const sourceError = await provisionDeployHyperdrive(
        directory,
        { ...options, clientBuildEnvironment: undefined },
        "deploy",
        driver.id,
        "create",
        service.wranglerPath,
    );

    return sourceError === undefined ? undefined : { code: EXIT_CODE.FAILURE, error: `service ${service.name} (${service.worker}): ${sourceError}` };
};

/**
 * Build each service in order, from its folder, and report whether each one built. A failed build
 * is returned as the failure that stops the deploy before any service is deployed.
 */
const buildServices = async (
    workers: ReadonlyArray<{ name: string; worker: string; wranglerPath: string }>,
    serviceBuildFor: (directory: string) => Parameters<typeof runClientBuild>[0],
    frameworkBuild: boolean | undefined,
    environment: string | undefined,
    logger: Logger,
): Promise<{ builds: boolean[]; failure?: BeforeSpawnFailure }> => {
    const builds: boolean[] = [];

    for (const service of workers) {
        // eslint-disable-next-line no-await-in-loop -- services build in order: a failed build stops the later services and the app deploy, which must not start on a partial set
        const { built, error: buildError } = await buildService(serviceBuildFor(dirname(service.wranglerPath)), frameworkBuild, environment);

        if (buildError !== undefined) {
            const message = `service ${service.name} (${service.worker}): ${buildError}`;

            logger.error(message);

            return { builds, failure: { code: EXIT_CODE.FAILURE, error: message } };
        }

        builds.push(built);
    }

    return { builds };
};

/** What every service deploy in one run shares. */
interface ServiceDeployRun {
    driver: DeployDriver;
    manager: ReturnType<typeof detectPackageManager>;
    options: DeployCommandOptions;
    spawner: Spawner;
    toolchain: NonNullable<DeployDriver["toolchain"]>;
}

/** Run one service's deploy command from its folder, against the config its bindings were prepared in. Returns the failure that stops the deploy, if any. */
const deployService = async (target: ServiceDeployTarget, run: ServiceDeployRun): Promise<BeforeSpawnFailure | undefined> => {
    const { driver, manager, options, spawner, toolchain } = run;
    const { config, service } = target;
    const directory = dirname(service.wranglerPath);

    let invocation: ReturnType<typeof planToolchainInvocation>;

    try {
        invocation = planToolchainInvocation(driver, directory, "deploy", (configPath) =>
            // Always an explicit config: wrangler left to discover one walks up
            // from the service folder and can find the app's `wrangler.json`
            // or a Vite build's `.wrangler/deploy/config.json` first.
            toolchain.deploy({ configPath: configPath ?? config, dryRun: options.dryRun === true, environment: options.env }),
        );
    } catch (error_: unknown) {
        return {
            code: EXIT_CODE.FAILURE,
            error: `service ${service.name} (${service.worker}): ${error_ instanceof Error ? error_.message : String(error_)}`,
        };
    }

    invocation.commit();

    const exec = toolchainExecArgs(manager, invocation.command);

    options.logger.info(`deploying service ${service.name} (${service.worker}) via ${exec.command} ${exec.args.join(" ")}`);

    const result = await spawner({ args: exec.args, command: exec.command, cwd: directory, stdoutToStderr: options.format === "json" });

    if (result.code !== 0) {
        return {
            code: EXIT_CODE.FAILURE,
            error: `service ${service.name} (${service.worker}): ${exec.command} ${exec.args.join(" ")} exited ${String(result.code)} — stopping before the app`,
        };
    }

    return undefined;
};

/**
 * Deploy each `lunora.config` service (plan 457) before the app, so the app's
 * `services[]` bindings never point at a Worker that does not exist yet, or at
 * an older one missing a method the app now calls. Each one goes through the
 * target's own deploy command, run from the service's folder (so a custom
 * `build` runs where the service lives) against the target's projection of the
 * service's config — celld's driver projects it like the app's. `--env` and
 * `--dry-run` pass through; a target refusing one says so here. Returns the
 * error that stops the deploy, if any.
 *
 * Every service's source checks run before any build, every build before the first binding is prepared, and every binding before the
 * first deploy, so a refusal in one service leaves none of them live.
 */
const deployServices = async (cwd: string, options: DeployCommandOptions, driver: DeployDriver, spawner: Spawner): Promise<BeforeSpawnFailure | undefined> => {
    const { error, services } = readBoundServiceBindings(cwd, resolveSchemaDirectory(cwd));

    if (error !== undefined) {
        return { code: EXIT_CODE.FAILURE, error };
    }

    if (services.length === 0) {
        return undefined;
    }

    const toolchain = serviceToolchain(services, options, driver);

    if (toolchain === undefined) {
        return undefined;
    }

    const manager = detectPackageManager(cwd);
    // Two keys may bind two entrypoints of one Worker: it deploys once.
    const workers = [...new Map(services.map((service) => [service.wranglerPath, service])).values()];
    // `--prebuilt` skips the app's client build, and a service's build is part of the same artifact, so it is skipped too.
    const frameworkBuild = options.skipCodegen === true ? false : options.frameworkBuild;
    const serviceBuildFor = (directory: string): Parameters<typeof runClientBuild>[0] =>
        serviceBuildOptions(directory, options, driver, frameworkBuild, spawner);

    const refused = firstServiceRefusal(workers, serviceBuildFor);

    if (refused !== undefined) {
        options.logger.error(refused);

        return { code: EXIT_CODE.USAGE, error: refused };
    }

    for (const service of workers) {
        // eslint-disable-next-line no-await-in-loop -- checks run in service order, and the first blocking one stops before any service is built or deployed
        const checkError = await checkServiceBindings(service.wranglerPath, options, driver);

        if (checkError !== undefined) {
            return { code: EXIT_CODE.USAGE, error: `service ${service.name} (${service.worker}): ${checkError}` };
        }
    }

    const { builds, failure: buildFailure } = await buildServices(workers, serviceBuildFor, frameworkBuild, options.env, options.logger);

    if (buildFailure !== undefined) {
        return buildFailure;
    }

    const targets = serviceDeployTargets(workers, builds, frameworkBuild);

    // Every service's deploy config is checked before the first service is created or deployed, so a refusal leaves none of them live.
    const checkFailure = await checkServiceTargets(cwd, targets, options, driver);

    if (checkFailure !== undefined) {
        return checkFailure;
    }

    const run: ServiceDeployRun = { driver, manager, options, spawner, toolchain };

    // Each service's Hyperdrive configs are created just before its own deploy, so a failed deploy leaves later services with none.
    for (const target of targets) {
        // eslint-disable-next-line no-await-in-loop -- services are created and deployed in order: a failure stops the later services and the app deploy, which must not start on a partial set
        const createFailure = await createServiceBindings(target, options, driver);

        if (createFailure !== undefined) {
            return createFailure;
        }

        // eslint-disable-next-line no-await-in-loop -- services deploy in order: a failed deploy stops the later services and the app deploy, which must not start on a partial set
        const failure = await deployService(target, run);

        if (failure !== undefined) {
            return failure;
        }
    }

    return undefined;
};

/** Warn when a Cloudflare deploy's account is near or at its Durable Object class cap; say nothing otherwise. */
const warnDurableObjectBudget = async (wranglerPath: string | undefined, target: string, environment: string | undefined, logger: Logger): Promise<void> => {
    if (target !== "cloudflare") {
        return;
    }

    // `--env` deploys to the environment's own `account_id` when it sets one.
    const parsed =
        wranglerPath === undefined
            ? undefined
            : readWranglerJsonc<{ account_id?: unknown; env?: Record<string, { account_id?: unknown } | undefined> }>(wranglerPath).parsed;
    const accountId = (environment === undefined ? undefined : parsed?.env?.[environment]?.account_id) ?? parsed?.account_id;
    const budget = await checkDurableObjectBudget({ accountId });

    if (budget.verdict === "near" || budget.verdict === "full") {
        logger.warn(budget.fix === undefined ? budget.message : `${budget.message} ${budget.fix}`);
    }
};

/** Only a real, non-temporary deploy may create account resources: a dry run must leave the account alone, and a temporary deploy's Worker goes to an account that would never see them. */
const createsAccountResources = (options: Pick<DeployCommandOptions, "dryRun" | "temporary">): boolean => options.dryRun !== true && options.temporary !== true;

/**
 * The first Artifacts check lets a missing namespace pass when a real deploy will create it, and a dry run or
 * build (which has the same outcome) reports that and goes on. A temporary deploy goes to a throwaway account
 * that can neither be checked nor have a namespace created in it, so it only says so.
 */
const artifactsModeFor = (options: Pick<DeployCommandOptions, "dryRun" | "temporary">): ArtifactsCheckMode => {
    if (options.temporary === true) {
        return "temporary";
    }

    return options.dryRun === true ? "preview" : "defer";
};

/**
 * How the Artifacts namespace check treats a namespace that does not exist yet: `defer` lets it pass because
 * `create` makes it later, just before the deploy; `preview` (a dry run) also lets it pass and only warns when
 * it cannot be checked; `temporary` makes no lookup at all.
 */
type ArtifactsCheckMode = "create" | "defer" | "preview" | "temporary";

/**
 * One refused namespace check as a line. An unchecked namespace stops the deploy too: the first
 * repo create() would make it unrestricted, and nothing afterwards can say whether it already was.
 */
const describeArtifactsFailure = (check: Awaited<ReturnType<typeof checkArtifactsJurisdiction>>): string => {
    const line = check.fix === undefined ? check.message : `${check.message} ${check.fix}`;

    return check.verdict === "unchecked" ? `${line} The deploy stops until it can be checked, as a namespace made by the first repo is unrestricted.` : line;
};

/**
 * Log each namespace check's outcome; returns the lines of the ones that stop the deploy. A dry run or build
 * needs no token to bundle, so a namespace it cannot check is a warning there and stops a real deploy.
 */
const reportArtifactsChecks = (
    checks: ReadonlyArray<Awaited<ReturnType<typeof checkArtifactsJurisdiction>>>,
    logger: Logger,
    mode: ArtifactsCheckMode,
): string[] => {
    const failures: string[] = [];

    for (const check of checks) {
        if (check.verdict === "ok") {
            // Said, not silent: a dry run or a build is where the operator learns a real deploy will create it.
            if (check.changesAccount === true) {
                logger.info(check.message);
            }
        } else if (check.verdict === "unchecked" && mode === "preview") {
            logger.warn(`dry run: ${check.message}${check.fix === undefined ? "" : ` ${check.fix}`} A real deploy stops here.`);
        } else {
            const line = describeArtifactsFailure(check);

            // Logged here like the migrate preflight: a pretty-mode run prints no returned error.
            logger.error(line);
            failures.push(line);
        }
    }

    return failures;
};

/**
 * Refuse a Cloudflare deploy that binds an Artifacts namespace outside the
 * schema's `.jurisdiction("…")`, or one that does not exist yet and cannot be created
 * (plan 460 D). Also stops when the lookup cannot be made at all: nothing else would
 * say whether the first repo create() makes an unrestricted namespace. Returns the
 * error that stops the deploy, if any.
 */
const checkArtifactsNamespaces = async (
    cwd: string,
    wranglerPath: string | undefined,
    target: string,
    environment: string | undefined,
    logger: Logger,
    cache: DiscoveryCache | undefined,
    mode: ArtifactsCheckMode,
): Promise<string | undefined> => {
    const parsed = target === "cloudflare" && wranglerPath !== undefined ? readWranglerJsonc<WranglerConfig>(wranglerPath).parsed : undefined;

    if (parsed === undefined) {
        return undefined;
    }

    // `artifacts` is non-inheritable, so `--env` reads only that environment's entries.
    const entries = (mergeWranglerEnvironment(parsed, environment).merged.artifacts ?? []).flatMap((entry) =>
        typeof entry?.binding === "string" && typeof entry.namespace === "string" ? [{ binding: entry.binding, namespace: entry.namespace }] : [],
    );
    // Parsed only once something is bound: the schema scan is the slow half.
    const jurisdiction = entries.length === 0 ? undefined : discoverSchemaInfo(cwd, resolveSchemaDirectory(cwd), cache).info?.jurisdiction;

    if (jurisdiction === undefined) {
        return undefined;
    }

    // One check per namespace: two bindings on a missing namespace would both see it absent and race to create it.
    const namespaces = [...new Map(entries.map((entry) => [entry.namespace, entry])).values()];

    if (mode === "temporary") {
        // The Worker goes to a throwaway account: a lookup in the real one says nothing about it, and --temporary
        // works without the token a lookup needs. The namespace is made there on first use, in no jurisdiction.
        logger.warn(
            `--temporary deploys to a throwaway account, so the jurisdiction ("${jurisdiction}") of Artifacts namespace ${namespaces.map((entry) => `"${entry.namespace}"`).join(", ")} was not checked: it is created there on first use, in no jurisdiction.`,
        );

        return undefined;
    }

    const accountId = (environment === undefined ? undefined : parsed.env?.[environment]?.account_id) ?? parsed.account_id;
    const checks = await Promise.all(
        namespaces.map(async (entry) =>
            checkArtifactsJurisdiction({ ...entry, accountId, create: mode === "create", jurisdiction, missingOk: mode === "defer" || mode === "preview" }),
        ),
    );
    const failures = reportArtifactsChecks(checks, logger, mode);

    return failures.length === 0 ? undefined : failures.join("\n");
};

/** A before-spawn step's failure: the exit code it maps to, and the message. */
interface BeforeSpawnFailure {
    code: number;
    error: string;
}

/**
 * The steps that change the account or the sibling Workers, run last, in the order of how little a
 * failure leaves behind: the Artifacts namespaces, then the Hyperdrive config (both are reused on a
 * retry and change nothing a running Worker sees), and only then the service Workers, which go live.
 */
const runBeforeSpawnSteps = async (
    cwd: string,
    options: DeployCommandOptions,
    driver: DeployDriver,
    spawner: Spawner,
    target: string,
    wranglerPath: string | undefined,
): Promise<BeforeSpawnFailure | undefined> => {
    const artifacts = createsAccountResources(options)
        ? await checkArtifactsNamespaces(cwd, wranglerPath, target, options.env, options.logger, options.discoveryCache, "create")
        : undefined;

    if (artifacts !== undefined) {
        return { code: EXIT_CODE.FAILURE, error: artifacts };
    }

    const hyperdrive = await provisionDeployHyperdrive(cwd, options, "deploy", target);

    if (hyperdrive !== undefined) {
        return { code: EXIT_CODE.FAILURE, error: hyperdrive };
    }

    return deployServices(cwd, options, driver, spawner);
};

/**
 * A module the Worker loads on demand (a lazy function module, or what the generated app loads with
 * `import()` in any build: the auth module, the spec documents) defers its evaluation error to the
 * first event, where a statically imported one fails the upload. Evaluating them in workerd here
 * keeps that failure ahead of the upload. The generated output decides whether there is anything to
 * check, so `--prebuilt` is covered too.
 */
const smokeLoadDeferredModules = async (
    cwd: string,
    options: Pick<DeployCommandOptions, "env" | "logger" | "smokeLauncher" | "smokeLoad">,
    driver: DeployDriver,
    wranglerPath: string | undefined,
): Promise<string | undefined> => {
    if (options.smokeLoad === false || driver.toolchain === undefined) {
        return undefined;
    }

    return runLazySmokeLoad({
        composedEntry: resolveComposedWorkerEntry(cwd),
        configPath: wranglerPath,
        cwd,
        environment: options.env,
        launcher: options.smokeLauncher,
        logger: options.logger,
        toolchain: driver.toolchain,
    });
};

const executeDeploy = async (input: DeployCommandOptions): Promise<DeployCommandResult> => {
    const options: DeployCommandOptions = { ...input, discoveryCache: input.discoveryCache ?? createDiscoveryCache() };
    const cwd = options.cwd ?? process.cwd();
    const interactive = isInteractive(options);

    const pipeline = await runPreDeployPipeline(options, options.commandName ?? "deploy");

    if (pipeline.error !== undefined) {
        // A validation failure carries its problem list; every earlier abort
        // shares the empty-validation shape, optionally with the drift verdict.
        if (pipeline.validation.problems.length > 0) {
            return { code: EXIT_CODE.USAGE, descriptor: undefined, error: pipeline.error, validation: pipeline.validation };
        }

        const extra = pipeline.schemaDrift === undefined ? undefined : { schemaDrift: pipeline.schemaDrift };

        return abortResult(pipeline.error, { ...extra, ...(pipeline.code === undefined ? {} : { code: pipeline.code }) });
    }

    const { validation } = pipeline;
    const driver = resolveDeployDriver(pipeline.target);

    // The Artifacts lookup runs on `--dry-run` too: a dry run reports what a real deploy would
    // refuse. A real deploy lets a missing namespace pass here and creates it last, just before
    // wrangler runs; a temporary one never creates it, as its Worker goes to an account that would
    // never see it.
    const preflightError =
        appRulesError(options, cwd, pipeline.target) ??
        validateMigrateDeployPreflight(options) ??
        (await checkArtifactsNamespaces(
            cwd,
            validation.wranglerPath,
            pipeline.target,
            options.env,
            options.logger,
            options.discoveryCache,
            artifactsModeFor(options),
        )) ??
        (await smokeLoadDeferredModules(cwd, options, driver, validation.wranglerPath));

    if (preflightError !== undefined) {
        return abortResult(preflightError);
    }

    // Non-blocking secret-drift reminder: `wrangler deploy` never pushes
    // `.dev.vars` values, so an edited `.dev.vars` would otherwise leave the
    // deployed worker with stale/missing secrets silently (Supabase #45242).
    warnDevVariablesNotPushed(cwd, options.logger, driver);

    // Non-blocking too: nothing this deploy runs reads a `cloudflare.config.ts`
    // (the target's own toolchain — wrangler, or celld — deploys from the
    // reconciled wrangler config), so it is correct as it stands. The risk is a
    // separate `cf deploy` shipping from a config Lunora never updates (#964).
    warnCloudflareCliConfigOnce(cwd, (message) => {
        options.logger.warn(message);
    });

    // Non-blocking as well: an account at its Durable Object class cap makes
    // wrangler reject a deploy that adds a class, and its error does not say
    // which limit (plan 462). Online only with credentials; silent otherwise.
    await warnDurableObjectBudget(validation.wranglerPath, pipeline.target, options.env, options.logger);

    // A missing required secret aborts rather than shipping a worker that will
    // crash; a terminal deploy first offers to generate + push the mintable ones.
    // Runs on `--dry-run` too, read-only, for the reason the Artifacts lookup does.
    // It comes before the image build because the build pushes to the registry and
    // a missing secret is usually known already: failing after the push leaves an
    // image behind for a deploy that was never going to ship.
    const { error: secretAbort, mintedSecretsFile } = await offerMissingSecrets(cwd, options, interactive, driver);

    if (secretAbort !== undefined) {
        options.logger.error(secretAbort);

        // `mintedSecretsFile` may be set here too — a secret can be recorded
        // and STILL abort (e.g. the second of two mintable keys failed to
        // push) — carry it through so the caller's `error` path doesn't drop
        // the one place that value is now recoverable.
        return { code: EXIT_CODE.USAGE, descriptor: undefined, error: secretAbort, mintedSecretsFile, validation };
    }

    // The build half of the pre-deploy gates. The read-only checks already ran in
    // the shared pipeline; this pushes container images, so it no-ops on a dry
    // run (enforced inside `buildContainerImages`).
    // railpack builds and pushes to the Cloudflare registry; celld builds each
    // container from its Dockerfile itself during `celld deploy`.
    const buildError = driver.toolchain?.prebuildsContainerImages === true ? await buildContainerImages(cwd, options) : undefined;

    if (buildError !== undefined) {
        // Secrets minted above are already recorded; the caller's error path must not drop that file.
        return abortResult(buildError, { mintedSecretsFile });
    }

    const spawner = options.spawner ?? defaultSpawner;
    const beforeSpawnError = await runBeforeSpawnSteps(cwd, options, driver, spawner, pipeline.target, validation.wranglerPath);

    if (beforeSpawnError !== undefined) {
        return { code: beforeSpawnError.code, descriptor: undefined, error: beforeSpawnError.error, mintedSecretsFile, validation };
    }

    const descriptor = buildDeploySpawn(cwd, options, driver);

    options.logger.info(`deploying via ${descriptor.command} ${descriptor.args.join(" ")}`);

    const result = await spawner(descriptor);

    // Replay what was captured silently, so `--format json` still shows the
    // deploy output the operator reads in a CI log — on stderr, where it can't
    // touch the document on stdout.
    if (descriptor.captureStdoutSilently === true && result.stdout !== undefined && result.stdout !== "") {
        process.stderr.write(result.stdout);
    }

    if (result.code !== 0) {
        return { code: result.code, descriptor, mintedSecretsFile, validation };
    }

    const completed = await completeDeploy({
        ...pipeline,
        cwd,
        descriptor,
        mintedSecretsFile,
        options,
        servicePaths: gateServicePaths(cwd, options),
        stdout: result.stdout,
    });

    return { ...completed, logsAvailable: driver.toolchain?.tail !== undefined };
};

/**
 * The client build a deploy runs before wrangler, or the failed result it returns. A refused option is a usage error, and it is
 * reported before the build writes anything. An account only the built config names is checked here, before anything is uploaded.
 */
const runDeployClientBuild = async (
    options: DeployCommandOptions,
    target: string,
    servicePaths: ReadonlyArray<string>,
): Promise<DeployCommandResult | undefined> => {
    const { logger } = options;
    const projectRoot = options.cwd ?? process.cwd();

    const clientBuild = {
        apiSpec: options.apiSpec,
        cwd: projectRoot,
        environment: options.env,
        bundleMetaPath: options.bundleMetaPath,
        frameworkBuild: options.skipCodegen === true ? false : options.frameworkBuild,
        strictAdvisories: resolveStrictAdvisories(options),
        lazyFunctions: resolveLazyFunctions(options.lazyFunctions),
        logger,
        outputJson: options.format === "json" || options.clientBuildOutputJson === true,
        spawner: options.spawner,
        target: options.target,
    };

    // A refused option is a usage error, and it is reported before the build writes anything.
    const refusal = clientBuildRefusal(clientBuild);

    if (refusal !== undefined) {
        logger.error(refusal);

        return { code: EXIT_CODE.USAGE, descriptor: undefined, error: refusal, validation: NO_VALIDATION };
    }

    // The spec a client build records is read after it runs, so a record left by an earlier run must not survive into this one.
    clearApiSpecMarker(projectRoot);

    // The redirect a build leaves is what wrangler deploys, and the build reads it too. One left by an earlier run, for another
    // environment, must not outlive this build: a build that does not write one then leaves wrangler on the source config.
    if (clientBuildRuns(projectRoot, clientBuild.frameworkBuild, options.env)) {
        clearDeployRedirect(projectRoot);
    }

    const clientBuildError = await runClientBuild(clientBuild);

    if (clientBuildError !== undefined) {
        logger.error(clientBuildError);

        return { code: EXIT_CODE.FAILURE, descriptor: undefined, error: clientBuildError, validation: NO_VALIDATION };
    }

    const accountError = await builtAccountError(options, projectRoot, target, servicePaths);

    return accountError === undefined ? undefined : { code: EXIT_CODE.FAILURE, descriptor: undefined, error: accountError, validation: NO_VALIDATION };
};

/** The `--env` a client build for this deploy runs with as `CLOUDFLARE_ENV`, or `undefined` when no client build runs for it. */
const clientBuildEnvironmentFor = (projectRoot: string, options: DeployCommandOptions): string | undefined => {
    const frameworkBuild = options.skipCodegen === true ? false : options.frameworkBuild;

    return clientBuildRuns(projectRoot, frameworkBuild, options.env) ? options.env : undefined;
};

/**
 * Whether this run's client build wrote the generated copy wrangler deploys. The redirect was cleared before the build, so one present
 * afterwards is the build's own, and a build that writes none leaves nothing this run vouches for.
 */
const clientBuildWroteCopy = (projectRoot: string, options: DeployCommandOptions): boolean =>
    clientBuildRuns(projectRoot, options.skipCodegen === true ? false : options.frameworkBuild, options.env) &&
    existsSync(join(projectRoot, ".wrangler", "deploy", "config.json"));

/**
 * Flags that act on a remote deployment, which a container deploy does not make. Refused rather than ignored, so a CI script
 * written for Cloudflare does not read a written directory as a migrated, health-checked release.
 */
const CONTAINER_REFUSED_FLAGS: ReadonlyArray<[keyof DeployCommandOptions, string]> = [
    ["emitBindings", "--emit-bindings"],
    ["env", "--env"],
    // The Node deploy bundles a hand-written worker entry and refuses a framework-composed one, so a framework build has no output
    // it could use. `--no-framework-build` (false) asks for what it already does and passes.
    ["frameworkBuild", "--framework-build"],
    ["healthCheck", "--health-check"],
    ["healthCheckTimeout", "--health-check-timeout"],
    ["migrate", "--migrate"],
    ["migrateAllowDestructive", "--migrate-allow-destructive"],
    ["migrateToken", "--migrate-token"],
    ["migrateUrl", "--migrate-url"],
    ["migrateYes", "--migrate-yes"],
    ["preview", "--preview"],
    // `build` and `prepare` refuse this target, so no earlier run wrote `_generated/*` for it: a bundle that skipped codegen would
    // ship whatever another target's codegen left there.
    ["skipCodegen", "--prebuilt"],
    ["temporary", "--temporary"],
];

/**
 * Why `options` cannot deploy as a container, before anything is written: a flag that has no meaning here, or an app the deploy
 * cannot bundle (a framework build's worker, a reserved secret name). Reading the project is read-only, so a refused app keeps
 * its `_generated/*` as it was.
 */
const containerDeployRefusal = (options: DeployCommandOptions, cwd: string, target: string): string | undefined => {
    const refused = CONTAINER_REFUSED_FLAGS.filter(([key]) => options[key] !== undefined && options[key] !== false).map(([, flag]) => flag);

    if (refused.length > 0) {
        return `${refused.join(", ")} ${refused.length === 1 ? "does" : "do"} not apply to --target ${target}, which writes a container build context instead of a hosted deployment`;
    }

    if (options.runtime !== undefined && !isNodeTargetRuntime(options.runtime)) {
        return `--runtime takes ${NODE_TARGET_RUNTIMES.join(" or ")}, not ${JSON.stringify(options.runtime)}`;
    }

    try {
        readNodeDeployProject(cwd);

        return undefined;
    } catch (error: unknown) {
        return error instanceof Error ? error.message : String(error);
    }
};

/** The runtime the container's server is built for; {@link containerDeployRefusal} has refused any value that names none. */
const containerRuntime = (options: DeployCommandOptions): NodeTargetRuntime => (options.runtime === "bun" ? "bun" : "node");

/**
 * `lunora deploy --target node`: codegen for the target, then the container build context `buildNodeContainer` writes, then
 * `docker build` when `--image` names a tag and an engine answers. `--dry-run` writes the context and builds no image.
 */
const runNodeContainerDeploy = async (options: DeployCommandOptions, target: string): Promise<DeployCommandResult> => {
    const { logger } = options;
    const cwd = options.cwd ?? process.cwd();
    const refusal = containerDeployRefusal(options, cwd, target);

    if (refusal !== undefined) {
        logger.error(refusal);

        return { code: EXIT_CODE.USAGE, descriptor: undefined, error: refusal, validation: NO_VALIDATION };
    }

    const gateError = runOpenShardGate(cwd, options, "deploy", []);

    if (gateError !== undefined) {
        return { code: gateError.code, descriptor: undefined, error: gateError.error, validation: NO_VALIDATION };
    }

    const codegen = await runCodegenStep(
        cwd,
        isInteractive(options),
        logger,
        options.apiSpec,
        resolveLazyFunctions(options.lazyFunctions),
        target,
        options.spawner,
        options.format === "json",
        resolveStrictAdvisories(options),
        true,
        // The directory the bundle reads `_generated/*` from, so a `schemaDir` project generates where it is bundled.
        resolveSchemaDirectory(cwd),
    );

    if (codegen.error !== undefined) {
        return { code: 1, descriptor: undefined, error: codegen.error, validation: NO_VALIDATION };
    }

    const runtime = containerRuntime(options);
    let artifact: Awaited<ReturnType<typeof buildNodeContainer>>;

    try {
        artifact = await buildNodeContainer(cwd, options.spawner ?? defaultSpawner, runtime);
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        logger.error(message);

        return { code: 1, descriptor: undefined, error: message, validation: NO_VALIDATION };
    }

    const context = relative(cwd, artifact.directory);
    const buildCommand = `docker build -t ${options.image ?? "<image>"} ${context}`;
    const required = artifact.env.filter((variable) => variable.required).map((variable) => variable.name);

    logger.success(`wrote the ${NODE_TARGET_RUNTIME_LABEL[runtime]} container build context to ${context} (${artifact.files.join(", ")})`);

    // Two kinds of schedule reach only the worker's scheduled() handler, which nothing calls in the container: createWorker's
    // own (backupCron, crons keys), named with their handler whether or not a declared cron shares the expression, since sharing
    // it delivers the cron job and not that handler; and a wrangler trigger the generated LUNORA_CRONS map does not deliver, as
    // for a hand-written scheduled().
    const entrySchedules = codegen.result?.workerEntryCrons ?? [];
    const named = new Set(entrySchedules.map((entry) => entry.cron));
    const delivered = new Set(artifact.deliveredCrons);
    const undeliveredTriggers = [...new Set(artifact.cronTriggers)].filter((cron) => !delivered.has(cron) && !named.has(cron));
    const neverRun = [...entrySchedules.map((entry) => `${entry.handler} "${entry.cron}"`), ...undeliveredTriggers.map((cron) => `triggers.crons "${cron}"`)];

    if (neverRun.length > 0) {
        logger.warn(`the Node server never calls the worker's scheduled() handler, so these schedules never run: ${neverRun.join(", ")}`);
    }

    if (artifact.unbound.length > 0) {
        logger.warn(
            `the Node server binds its own Durable Objects, crons, secrets, Hyperdrive and vars; these wrangler bindings are not bound, so reading one fails: ${artifact.unbound.join(", ")}`,
        );
    }

    logger.info(
        `run it with the SQLite data volume mounted at /data and these set: ${required.join(", ")} — ${join(context, "README.md")} lists every variable`,
    );

    const container = { directory: artifact.directory, files: artifact.files };

    if (options.image === undefined || options.dryRun === true) {
        logger.info(`build the image: ${buildCommand}`);

        return { code: 0, container, descriptor: undefined, validation: NO_VALIDATION };
    }

    if (!(options.dockerAvailable ?? isDockerAvailable)()) {
        logger.warn(`no Docker engine answered, so no image was built — build it where one runs: ${buildCommand}`);

        return { code: 0, container, descriptor: undefined, validation: NO_VALIDATION };
    }

    const descriptor: SpawnDescriptor = {
        args: ["build", "-t", options.image, artifact.directory],
        command: "docker",
        cwd,
        stdoutToStderr: options.format === "json",
    };
    let built: Awaited<ReturnType<Spawner>>;

    try {
        built = await (options.spawner ?? defaultSpawner)(descriptor);
    } catch (error: unknown) {
        // A spawn that cannot start (no docker binary on PATH, a permission error) is the same failed build as a nonzero exit.
        const message = `docker build could not start: ${error instanceof Error ? error.message : String(error)}`;

        logger.error(message);

        return { code: 1, container, descriptor, error: message, validation: NO_VALIDATION };
    }

    if (built.code !== 0) {
        const message = `docker build exited with code ${String(built.code)}`;

        logger.error(message);

        return { code: built.code, container, descriptor, error: message, validation: NO_VALIDATION };
    }

    logger.success(`built image ${options.image}`);

    return { code: 0, container: { ...container, image: options.image }, descriptor, validation: NO_VALIDATION };
};

/**
 * The target this run deploys as a container, if any. A container target is not a toolchain target, so it never reaches the
 * wrangler preflight. `build`, `prepare` and `lunora preview` share {@link runDeployCommand} and stay toolchain-only: the
 * preflight refuses it for them.
 */
const containerDeployTarget = (options: DeployCommandOptions, projectRoot: string): string | undefined => {
    if ((options.commandName ?? "deploy") !== "deploy" || options.isolatedPreview === true) {
        return undefined;
    }

    const { target } = resolveDeployTargetOrError(projectRoot, options.target);

    return target !== undefined && deploysAsContainer(target) ? target : undefined;
};

/** Why a hosted deploy cannot take a flag of the container deploy. Refused rather than ignored: the caller asked for something else. */
const containerOnlyFlagError = (options: DeployCommandOptions): string | undefined => {
    if (options.image !== undefined) {
        return "--image builds the container a `--target node` deploy writes, and this deploy's target is not a container target";
    }

    if (options.runtime !== undefined) {
        return "--runtime picks what runs the server a `--target node` deploy writes, and this deploy's target is not a container target";
    }

    return undefined;
};

/**
 * Run a deploy. In `--format json` mode the human/progress channel is already on
 * stderr (`defineHandler` routed it) and the Vercel-style summary is skipped, so
 * stdout is left to the single result document `execute` returns.
 */
const runDeployCommand = async (options: DeployCommandOptions): Promise<DeployCommandResult> => {
    // The dry-run rollback for `deploy --dry-run`: provisioning's writes stay on
    // disk until every artifact that has to describe them has been derived, then
    // the committed config goes back exactly as it was. Both artifacts are
    // produced inside this one window — the wrangler bundle by `executeDeploy`,
    // and `--emit-bindings`'s requirements document right after it — so nothing
    // else needs to own a snapshot.
    const { logger } = options;
    const projectRoot = options.cwd ?? process.cwd();

    const containerTarget = containerDeployTarget(options, projectRoot);

    if (containerTarget !== undefined) {
        return runNodeContainerDeploy(options, containerTarget);
    }

    const usageError = containerOnlyFlagError(options) ?? healthCheckTimeoutError(options);

    if (usageError !== undefined) {
        logger.error(usageError);

        return { code: EXIT_CODE.USAGE, descriptor: undefined, error: usageError, validation: NO_VALIDATION };
    }

    // A refused deploy must not rewrite the project, and the client build rewrites `_generated/*` and `dist/`, so the refusals
    // that need no writes run before it.
    const preflight = preflightDeploy(options, options.commandName ?? "deploy", true);

    if (preflight.kind === "refused") {
        return { code: preflight.code ?? EXIT_CODE.USAGE, descriptor: undefined, error: preflight.error, validation: preflight.validation };
    }

    const servicePaths = gateServicePaths(projectRoot, options);
    const accountError = await accountPreflightError(options, projectRoot, preflight.target, servicePaths);

    if (accountError !== undefined) {
        return { code: EXIT_CODE.FAILURE, descriptor: undefined, error: accountError, validation: NO_VALIDATION };
    }

    // The client build comes first: wrangler bundles whatever it finds on disk, so
    // a Vite-generated worker or an `assets` directory must exist before it reads them.
    const clientBuildFailure = await runDeployClientBuild(options, preflight.target, servicePaths);

    if (clientBuildFailure !== undefined) {
        return clientBuildFailure;
    }

    const restoreWrangler = options.dryRun === true ? snapshotWranglerConfig(projectRoot) : undefined;

    let result: DeployCommandResult;

    try {
        result = await executeDeploy({
            ...options,
            clientBuildEnvironment: clientBuildEnvironmentFor(projectRoot, options),
            clientBuilt: clientBuildWroteCopy(projectRoot, options),
            clientBuildRan: pluginBuildRuns(projectRoot, options.skipCodegen === true ? false : options.frameworkBuild, options.env),
            logger,
            openShardGatePassed: true,
        });

        if (result.code === 0 && options.emitBindings !== undefined) {
            const { error } = await writeBindingManifestFile({
                destination: options.emitBindings,
                environment: options.env,
                logger,
                projectRoot: options.cwd ?? process.cwd(),
                target: options.target,
            });

            if (error !== undefined) {
                logger.error(error);

                result = { ...result, code: EXIT_CODE.USAGE, error };
            }
        }
    } finally {
        restoreWrangler?.();
    }

    if (options.format === "json") {
        return result;
    }

    // Vercel-style summary block after a successful real deploy. Skipped on
    // failure, on dry runs (nothing went live) and for a preview (`lunora preview`
    // reports its own), and never in json mode (the early return above) where it
    // would corrupt the document on stdout.
    if (result.code === 0 && options.dryRun !== true && options.isolatedPreview !== true) {
        renderDeploySummary({
            cwd: options.cwd ?? process.cwd(),
            env: options.env,
            logger: options.logger,
            logsAvailable: result.logsAvailable === true,
            mintedSecretsFile: result.mintedSecretsFile,
            // From the deploy that just ran, not the link file — the link can be
            // stale (or absent on a first deploy), and this run knows the truth.
            url: result.deployment?.url,
        });
    }

    return result;
};

/** `lunora deploy` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<DeployOptions> = defineHandler<DeployOptions, DeployCommandData>(async ({ cwd: workingDirectory, format, logger, options }) => {
    const cwd = projectRootFor(workingDirectory, options.root);
    const { target } = resolveDeployTargetOrError(cwd, options.target);
    // Only wrangler follows `CLOUDFLARE_ENV`: a container or celld deploy has no environment, and refuses `--env`.
    const environment = target === "cloudflare" ? effectiveEnvironment(options.env, cwd) : options.env;

    // Fall back to the `.lunora/project.json` link so a linked checkout no longer needs --migrate-url repeated on every
    // `deploy --migrate`. The link is only trusted when it was recorded for THIS `--env` — a production-linked checkout
    // must not silently supply its URL to a `--env staging --migrate` run (see resolveWorkerUrl's env guard).
    // A container deploy has no worker to migrate and refuses `--migrate-url`, so only the flag itself reaches it.
    const migrateUrl = deploysAsContainer(target ?? "") ? options.migrateUrl : resolveWorkerUrl({ cwd, env: environment, url: options.migrateUrl });

    const result = await runDeployCommand({
        allowOpenShards: options.allowOpenShards === true,
        allowSchemaDrift: options.allowSchemaDrift === true,
        apiSpec: parseApiSpec(options.apiSpec),
        // `--prebuilt` trusts an artifact built earlier, so it must not rebuild the client.
        frameworkBuild: options.prebuilt === true ? false : options.frameworkBuild,
        lazyFunctions: resolveLazyFunctions(options.lazyFunctions),
        cwd,
        dryRun: options.dryRun === true,
        env: environment,
        format,
        healthCheck: options.healthCheck === true,
        healthCheckTimeout: options.healthCheckTimeout,
        image: options.image,
        logger,
        migrate: options.migrate === true,
        migrateToken: options.migrateToken,
        migrateUrl,
        migrateUrlLinked: migrateUrl !== undefined && (options.migrateUrl === undefined || options.migrateUrl === ""),
        migrateAllowDestructive: options.migrateAllowDestructive === true,
        migrateYes: options.migrateYes === true,
        preview: options.preview === true,
        runtime: options.runtime,
        // `--prebuilt` trusts a prior `lunora build`/`prepare`: skip codegen (and
        // thus the drift gate, which has no fresh snapshot to measure).
        skipCodegen: options.prebuilt === true,
        skipServices: options.skipServices === true,
        smokeLoad: options.smokeLoad,
        strictAdvisories: options.strictAdvisories,
        target: options.target,
        temporary: options.temporary === true,
    });

    return {
        code: result.code,
        data: {
            container: result.container,
            deployment: result.deployment,
            healthCheck: result.healthCheck,
            mintedSecretsFile: result.mintedSecretsFile,
            schemaDrift: result.schemaDrift,
            validation: result.validation,
        },
        error: result.error,
    };
});

export { execute };
// `provisionBindings` is shared with `lunora dev`'s wrangler flavor, which has
// no `@lunora/vite` to reconcile bindings for it on startup.
export { provisionBindings, runDeployCommand, runPreDeployPipeline, smokeLoadDeferredModules };
