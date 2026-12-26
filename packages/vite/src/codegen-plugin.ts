import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

import {
    CodegenDiagnosticError,
    createCodegenProject,
    findTsconfig,
    fingerprintSchemaSources,
    isTestPath,
    PROJECT_CONFIG_FILENAMES,
    projectConfigCandidatePaths,
    readProjectLazyFunctions,
    readServiceBindings,
    refreshCodegenProject,
    runCodegen,
} from "@lunora/codegen";
import type { DiscoveryCache } from "@lunora/config";
import {
    blockingFindingsMessage,
    CODEGEN_ENV,
    createDiscoveryCache,
    isCodegenDisabled,
    LUNORA_TAG,
    reportCodegenFindings,
    runPostCodegenHook,
    STRICT_ADVISORIES_ENV,
    writeApiSpecMarker,
} from "@lunora/config";
import type { ExportGap } from "@lunora/config/cloudflare";
import { findWranglerFile, reconcileBindingsSafely, reconcileWranglerExtras, WRANGLER_FILES, wranglerCodegenInputs } from "@lunora/config/cloudflare";
import { consumeStudioWrite } from "@lunora/config/studio-host";
import type { Project } from "ts-morph";
import type { Plugin, ViteDevServer } from "vite";
import { isRunnableDevEnvironment } from "vite";

import { createBindingDriftNotifier } from "./binding-drift";
import { markBuildStarted, oncePerBuild } from "./build-session";
import cloudflareConfigPath from "./cloudflare-config-path";
import { computeConfigFingerprint } from "./config-fingerprint";
import configFlipRegenerates from "./config-flip";
import LUNORA_API_UPDATED_EVENT from "./hmr-events";
import { createRegenerateScheduler, HOOK_SETTLE_MS } from "./regenerate-scheduler";
import type { PendingCloseMap } from "./server-close";
import { registerDevServerClose, runPendingClose } from "./server-close";
import type { ResolvedLunoraPluginOptions } from "./types";
import watchPath from "./watch-path";

/** Matches a project-variant tsconfig filename (`tsconfig.build.json`, …). */
const TSCONFIG_VARIANT_RE = /[/\\]tsconfig\..+\.json$/u;

/** A source binding inference scans: it reads `.ts`, `.tsx`, `.js` and their module variants. */
const BINDING_SOURCE_RE = /\.[cm]?[jt]sx?$/u;

/** An input of an RPC service's declaration snapshot: a source (`.js` too, under `allowJs`) or a tsconfig. */
const SERVICE_SOURCE_RE = /(?:\.[cm]?[jt]sx?|(?:^|[/\\])tsconfig(?:\..+)?\.json)$/u;

/**
 * Compose the dev error-overlay message for declared-but-not-re-exported
 * containers/workflows. These would otherwise fail only at `wrangler deploy`
 * (which rejects a `class_name` the worker doesn't export); surfacing the precise
 * fix in the browser overlay turns a late deploy failure into an immediate,
 * actionable dev-time error.
 */
const formatExportGapOverlay = (gaps: ReadonlyArray<ExportGap>): string => {
    const lines = gaps.map((gap) => `  • ${gap.kind} "${gap.exportName}" — class ${gap.className} is not exported by your worker entry.`);
    const hints = [...new Set(gaps.map((gap) => gap.module))].map((module) => `  export * from "./lunora/_generated/${module}";`);

    return [
        `[lunora] ${String(gaps.length)} declared ${gaps.length === 1 ? "binding is" : "bindings are"} not exported by your worker entry — \`wrangler deploy\` will fail.`,
        ...lines,
        "",
        "Add to your worker entry:",
        ...hints,
    ].join("\n");
};

/** Callbacks injected from the dev-server context into {@link runCodegenSafely}. */
interface OverlayCallbacks {
    /** Called on fatal codegen failure to push the error into the browser overlay. */
    onError: (error: unknown, message: string) => void;
}

/** {@link runCodegenSafely}'s result. */
interface CodegenSafelyResult {
    /**
     * Set when codegen reported at least one ERROR-level advisory or
     * platform diagnostic — one message aggregating all of them, ready to
     * fail a `vite build` with. Every level is still logged unconditionally
     * above; this is only the caller's signal for whether to escalate.
     */
    blockingMessage?: string;

    /**
     * Set when codegen THREW — the schema could not be parsed/emitted at all.
     * The hardest failure signal this function has, and (like
     * {@link CodegenSafelyResult.blockingMessage}) only the caller's escalation
     * signal: the message is logged and pushed to the overlay regardless.
     *
     * Distinct from a merely absent `outputDirectory`, which also covers the
     * benign "no schema.ts yet" case an uninitialised project is in at
     * `buildStart` — that one must stay non-fatal.
     */
    failure?: string;

    /**
     * Set when codegen wrote its output but `.lunora/api-spec.json` could not be written. The output is still returned, so dev
     * runs the post-codegen hook and invalidates the generated modules; only `vite build` escalates, because the CLI reads the
     * marker to pick the API spec it deploys.
     */
    markerFailure?: string;
    /** Absolute directory codegen actually wrote to; `undefined` when codegen was skipped or failed. */
    outputDirectory?: string;

    /** The ts-morph Project the run used, when it succeeded — the watcher's to refresh on the next save. */
    project?: Project;
}

/**
 * Report a missing `schema.ts`, and — only on a watch-triggered run — escalate
 * it to the overlay. Extracted to keep {@link runCodegenSafely}'s cognitive
 * complexity within the repo's lint budget — no other behavior change from
 * inlining it.
 *
 * `overlay` is only ever passed on a watch-triggered run (the debounced
 * `onChange` callback in `configureServer`) — `buildStart` always calls
 * {@link runCodegenSafely} with `overlay` omitted, for both `vite build` and
 * `vite dev`. So its presence here IS the "just lost one" signal: at
 * `buildStart` a missing schema.ts is the normal state of an uninitialised
 * project (no `lunora init` yet, or a non-Lunora project) and must stay
 * silent beyond the warning. During a watch session it means schema.ts
 * disappeared out from under previously-generated output — `_generated/*`
 * now references a file that no longer exists — so surface it the same way
 * every other codegen failure in this function reaches the overlay.
 */
const reportMissingSchema = (schemaPath: string, logger: { warn: (message: string) => void }, overlay: OverlayCallbacks | undefined): void => {
    logger.warn(`${LUNORA_TAG} schema.ts not found at ${schemaPath} — codegen skipped`);

    if (overlay !== undefined) {
        const message = `schema.ts not found at ${schemaPath} — generated output is now stale`;

        overlay.onError(new Error(message), message);
    }
};

/**
 * Log a codegen failure and return its line. In dev mode (`overlay` passed) it is
 * also pushed to the browser error overlay, so the user sees it without leaving
 * the browser.
 */
const reportCodegenFailure = (error: unknown, logger: { error: (message: string) => void }, overlay: OverlayCallbacks | undefined): string => {
    const message = error instanceof Error ? error.message : String(error);
    const failure = `${LUNORA_TAG} codegen failed: ${message}`;

    logger.error(failure);
    overlay?.onError(error, message);

    return failure;
};

/**
 * Run codegen, returning the absolute directory codegen actually wrote to
 * (so callers can invalidate the *real* output, not an independently-guessed
 * path) and — when any advisory/platform diagnostic is ERROR-level — an
 * aggregated `blockingMessage` the caller can escalate.
 *
 * Pass `overlay` to surface fatal failures in the Vite error overlay during
 * dev. Omit it (build mode) to keep the current log-and-return behaviour.
 */
const runCodegenSafely = (
    // `workerConfigPath`: the absolute wrangler config the worker runs when it is not the project's own. Codegen
    // reads its queue producers and assets from it; reconciliation still writes the project's own file.
    options: Pick<ResolvedLunoraPluginOptions, "apiSpec" | "lazyFunctions" | "projectRoot" | "schemaDir" | "target"> & { workerConfigPath?: string },
    logger: { error: (message: string) => void; info?: (message: string) => void; warn: (message: string) => void },
    overlay?: OverlayCallbacks,
    project?: Project,
): CodegenSafelyResult => {
    const schemaPath = join(options.projectRoot, options.schemaDir, "schema.ts");

    if (!existsSync(schemaPath)) {
        reportMissingSchema(schemaPath, logger, overlay);

        return {};
    }

    try {
        // Built here rather than by `runCodegen` so a dev server can hand it to the
        // watcher: the first save then refreshes it instead of parsing the program again.
        const runProject = project ?? createCodegenProject(join(options.projectRoot, options.schemaDir));
        const result = runCodegen({
            apiSpec: options.apiSpec,
            lazyFunctions: options.lazyFunctions,
            lunoraDirectory: options.schemaDir,
            project: runProject,
            projectRoot: options.projectRoot,
            target: options.target,
            ...wranglerCodegenInputs(options.projectRoot, undefined, options.workerConfigPath),
        });

        reconcileWranglerExtras(options.projectRoot, result.cronTriggers, logger);

        // Outside the codegen failure path: the output is already on disk, so a marker that cannot be written must not
        // hide it from dev's post-codegen and invalidation steps.
        let markerFailure: string | undefined;

        try {
            writeApiSpecMarker(options.projectRoot, options.apiSpec);
        } catch (error: unknown) {
            markerFailure = `${LUNORA_TAG} could not write the API spec marker: ${error instanceof Error ? error.message : String(error)}`;

            logger.error(markerFailure);
        }

        // Surface static schema advisories (unindexed FKs, …) and
        // platform-portability diagnostics (a `ctx.*` surface the target cannot
        // provide) in the dev/build log. Without this a `vite build` against a
        // mis-declared target emits the default surface, prints nothing, and
        // exits 0 — the Vite-first path around the guard the CLI already has.
        // Shared with `@lunora/rspack` so the two agree on the presentation.
        reportCodegenFindings(result, logger);

        // Codegen succeeded. The browser error overlay (if any was shown) is
        // cleared by the single `full-reload` the change handler sends after a
        // successful run — so there is nothing to do here. (Build mode passes no
        // overlay at all.)

        // Every level above is already logged; this only decides whether the
        // caller escalates. `vite build` gates on it (same reason `lunora
        // deploy` does: an ERROR advisory says a call throws at runtime, and a
        // platform diagnostic says the emitted surface doesn't match the
        // target) — `vite dev` never does, matching `lunora codegen`'s own
        // advisory-outside-CI default.
        return {
            blockingMessage: blockingFindingsMessage(result, { strictAdvisories: process.env[STRICT_ADVISORIES_ENV] !== "0" }),
            markerFailure,
            outputDirectory: resolve(result.outputDirectory),
            project: runProject,
        };
    } catch (error: unknown) {
        return { failure: reportCodegenFailure(error, logger, overlay) };
    }
};

/**
 * A content hash of everything under the generated directory: the directory, then
 * each file's relative path and bytes, sorted by path (the construction
 * `fingerprintSchemaSources` in `@lunora/codegen` uses). Content rather than
 * size and mtime: a same-length rewrite inside one tick of a coarse mtime clock,
 * or by a hook that preserves timestamps, must still read as a change. So a hook
 * that rewrites a file to identical bytes does not notify, which is right: the
 * worker's input did not change.
 */
const fingerprintGeneratedOutput = (directory: string): string => {
    let entries;

    try {
        entries = readdirSync(directory, { recursive: true, withFileTypes: true });
    } catch {
        return "absent";
    }

    const paths = entries
        .filter((entry) => entry.isFile())
        .map((entry) => relative(directory, join(entry.parentPath, entry.name)))
        .toSorted((left, right) => left.localeCompare(right));
    const hash = createHash("sha256").update(directory);

    for (const path of paths) {
        try {
            hash.update(path)
                .update("\u0000")
                .update(readFileSync(join(directory, path)));
        } catch {
            // Removed between the walk and the read: it is not part of the output.
        }
    }

    return hash.digest("hex");
};

/**
 * Notify the dev environments after a successful codegen run — replacing the old
 * single, blanket browser `full-reload` that dropped every open WebSocket
 * subscription, optimistic-mutation layer, offline-queue entry, and form field
 * on every schema save (the worst default for a real-time framework).
 *
 * Non-runnable worker environments (workerd, run by `@cloudflare/vite-plugin`,
 * for which {@link isRunnableDevEnvironment} returns `false`) still get a scoped
 * `full-reload` on their own hot channel: the build-side `invalidateModule` loop
 * alone does not evict the remote runner's evaluated-module cache, so the worker
 * would keep serving the previous `_generated/*`. The scoped reload makes the
 * runner drop its cache and re-evaluate the fresh generated code. Astro uses the
 * same idiom for Cloudflare's workerd.
 *
 * The client/browser environment (always named `client`) is NOT reloaded. Vite's
 * granular module HMR already re-imports the changed `_generated/*` in place, and
 * the worker reload bounces the socket so the client's reconnect path
 * re-subscribes with fresh server behaviour — all without a page reload. We emit
 * a scoped custom event ({@link LUNORA_API_UPDATED_EVENT}) as a non-destructive
 * hook instead. The one exception is `clearErrorOverlay`: when this run recovers
 * from a codegen error overlay, the client is reloaded once so the overlay is
 * cleared — a rare broken-to-fixed transition where a reload is expected, not a
 * per-keystroke one.
 *
 * Falls back to a browser `full-reload` only when there is genuinely no client
 * environment.
 */
const notifyEnvironmentsAfterCodegen = (server: ViteDevServer, changedFile: string, clearErrorOverlay: boolean): void => {
    // The value type of the `environments` record — captured so the client env
    // can be tracked as possibly-absent (defensive; Vite always registers one).
    let clientEnvironment: (typeof server.environments)[string] | undefined;

    for (const [name, environment] of Object.entries(server.environments)) {
        if (name === "client") {
            clientEnvironment = environment;

            continue;
        }

        // A runnable (Node SSR) environment re-evaluates on its next request off
        // the invalidated module graph, so it needs no reload signal.
        if (isRunnableDevEnvironment(environment)) {
            continue;
        }

        // Non-runnable, non-client → the workerd worker: evict its runner cache.
        environment.hot.send({ path: "*", triggeredBy: changedFile, type: "full-reload" });
    }

    if (clientEnvironment === undefined) {
        // No client environment at all — fall back to a browser reload.
        server.hot.send({ type: "full-reload" });

        return;
    }

    if (clearErrorOverlay) {
        clientEnvironment.hot.send({ type: "full-reload" });

        return;
    }

    clientEnvironment.hot.send({ event: LUNORA_API_UPDATED_EVENT, type: "custom" });
};

/**
 * Codegen's logger outside a dev-server context. Module-scoped because two
 * hooks now share it — `configResolved` (the cold-start run) and `buildStart`
 * (the post-codegen hook and binding reconcile). The dev server's own logger
 * is used instead for watch-triggered runs, see `serverLogger` below.
 */
const consoleLogger = {
    error: (message: string): void => {
        // eslint-disable-next-line no-console -- the plugin's default logger is the console
        console.error(message);
    },
    info: (message: string): void => {
        // eslint-disable-next-line no-console -- the plugin's default logger is the console
        console.info(message);
    },
    warn: (message: string): void => {
        // eslint-disable-next-line no-console -- the plugin's default logger is the console
        console.warn(message);
    },
};

/** Each codegen run's post-steps, by step — a build's environments share one run (see `buildStart`). */
const runSteps = new WeakMap<CodegenSafelyResult, Map<string, Promise<unknown>>>();

/**
 * Run `step` once per codegen run. Environments built concurrently all await
 * the one call, so none starts bundling `_generated/` before it has finished.
 */
const oncePerRun = async <T>(run: CodegenSafelyResult, step: string, perform: () => Promise<T>): Promise<T> => {
    const steps = runSteps.get(run) ?? new Map<string, Promise<unknown>>();

    runSteps.set(run, steps);

    if (!steps.has(step)) {
        steps.set(step, perform());
    }

    return steps.get(step) as Promise<T>;
};

/**
 * Vite plugin that runs `@lunora/codegen` on startup and on file changes
 * inside the lunora schema directory.
 *
 * `discovery` is the startup's shared source-scan memo (see
 * `bindingsProvisionPlugin`); `buildStart`'s binding reconcile reads it and then
 * ends it, so nothing after startup sees a scan from before an edit.
 *
 * `runsOnCelld` answers whether `vite dev` serves the worker on celld, which runs the project's own config.
 */
const codegenPlugin = (options: ResolvedLunoraPluginOptions, discovery?: DiscoveryCache, runsOnCelld?: () => boolean): Plugin => {
    const absoluteSchemaDirectory = resolve(options.projectRoot, options.schemaDir);
    // Resolved against Vite's root as the Cloudflare plugin resolves it, so a
    // `configPath` that names the file reconciliation writes (the first of
    // `WRANGLER_FILES` present) is not counted as custom. That file is looked up
    // per scan: deleting a `wrangler.jsonc` identical to the `wrangler.json` beside
    // it leaves the config fingerprint, and so the server, unchanged. Compared
    // through symlinks, since a `wrangler.jsonc` linking to the worker's file is
    // that same file.
    const canonical = (path: string): string => {
        try {
            return realpathSync(path);
        } catch {
            return path;
        }
    };

    // Read once, at construction: the env cannot change under a running server,
    // and both consumers below (the dev-only `buildStart` skip and the watcher
    // registration) must agree on one answer.
    const codegenDisabled = isCodegenDisabled(process.env[CODEGEN_ENV]);

    // Seed from the resolved option (itself derived as `<schemaDir>/_generated`,
    // the only path codegen writes), then treat codegen's returned output dir as
    // authoritative once it has run — so the change-guard and the invalidation
    // loop below can never target a directory nothing writes.
    let absoluteGeneratedDirectory = resolve(options.projectRoot, options.generatedDir);

    // When the project's `postcodegen` last finished, and whether one is running
    // right now — see {@link HOOK_SETTLE_MS}. Plugin-scoped, not server-scoped:
    // `buildStart` runs the hook too, and the watcher registered in
    // `configureServer` has to ignore what that one wrote.
    let hookSettledAt = 0;
    let hookRunning = false;

    // The generated output the dev environments were last told about, so a save
    // that leaves it unchanged sends no reload. Plugin-scoped because both
    // `configureServer` and `buildStart` seed it.
    let notifiedGenerated: string | undefined;

    // Captured in configureServer and used to push overlay events. Undefined in
    // build mode (vite build) — the overlay callbacks are never wired up then.
    let devServer: ViteDevServer | undefined;

    // Teardown callbacks pending a middleware-mode dev-server close (no
    // httpServer to hang a "close" listener on) — see `server-close.ts` for
    // the middleware/`buildEnd` mechanics and the restart-race rationale.
    // Without this, a pending debounce could still run codegen against a
    // torn-down module graph, and the cached ts-morph Project + timer would
    // leak past the server's life.
    const pendingMiddlewareTeardowns: PendingCloseMap = new Map();

    // --- Config-drift auto-restart state (see the config watcher in
    // configureServer) --- Lives at the plugin-factory scope so it survives a
    // `server.restart()` (Vite re-invokes the hooks on the SAME plugin instance).
    //
    // `configFingerprint` is the binding-relevant baseline of wrangler.jsonc +
    // lunora.config.*, refreshed after every Lunora-initiated config write so codegen's
    // own idempotent rewrites never look like drift. `restartInFlight` collapses a
    // burst of edits during the async restart window into one restart.
    //
    // `configBaselineSettled` is false during the startup window — from
    // configureServer setting the baseline until buildStart finishes its own
    // binding-provisioning write and re-baselines. While unsettled, a config
    // event just adopts the new baseline instead of restarting, so the initial
    // `reconcileBindings` write (or a restart's own reconcile) can't race the
    // watcher into a spurious mid-boot restart. Reset each configureServer so a
    // `server.restart()` re-guards its fresh boot window.
    let configFingerprint: string | undefined;
    let configBaselineSettled = false;
    let restartInFlight = false;
    // A binding scan the restart window suppressed, and the running server's way
    // to schedule it again — so a save that landed mid-restart is still checked.
    let driftSkippedForRestart = false;
    let rearmDrift: (() => void) | undefined;

    // Captured via the `config` hook (fires before `buildStart`), same idiom as
    // `createCommandProbe` in `dev-worker-env.ts`. `buildStart` runs for BOTH
    // `vite build` and `vite dev` — the presence/absence of the `overlay`
    // callbacks below is NOT a build/dev signal (build mode's `buildStart` call
    // also omits it), so without this a `vite build` against a mis-declared
    // target logs an ERROR line and still exits 0.
    let command: "build" | "serve" | undefined;
    // `vite preview` resolves with `command: "serve"`, but runs the built worker under the Cloudflare plugin, not celld.
    let isPreview = false;

    // Vite's root, which a relative `configPath` resolves against; `configResolved` sets it before any hook generates.
    let viteRoot = options.projectRoot;
    const codegenOptions = (): Parameters<typeof runCodegenSafely>[0] => {
        // A celld dev session runs the project's own config, so its queues and assets are the dev worker's; a build
        // still deploys from the named one.
        const onCelld = command === "serve" && !isPreview && runsOnCelld?.() === true;

        return { ...options, workerConfigPath: onCelld ? undefined : cloudflareConfigPath(options, viteRoot) };
    };
    const runsCustomWorkerConfig = (): boolean => {
        const { workerConfigPath } = codegenOptions();

        return (
            workerConfigPath !== undefined &&
            canonical(workerConfigPath) !== canonical(resolve(findWranglerFile(options.projectRoot) ?? join(options.projectRoot, WRANGLER_FILES[0])))
        );
    };

    // `configResolved`'s codegen run, handed to `buildStart` so it escalates and
    // post-processes that run instead of repeating it. See the hook for why the
    // run moved earlier.
    let primedCodegen: CodegenSafelyResult | undefined;

    // The environments whose `buildStart` already took `primedCodegen`. One
    // instance serves every environment of a build when the plugins are passed
    // inline, so each must get the primed run; a second start in the SAME
    // environment is a `--watch` rebuild, which must generate afresh rather than
    // replay a stale run.
    const primedConsumers = new Set<string>();

    /**
     * The primed run for `environmentName`'s `buildStart`, once. Dev starts only
     * the client, so there the run is dropped at once: it holds the Project the
     * watcher now owns, and a restart re-primes anyway.
     */
    const takePrimedRun = (environmentName: string): CodegenSafelyResult | undefined => {
        const primed = primedConsumers.has(environmentName) ? undefined : primedCodegen;

        primedConsumers.add(environmentName);

        if (command !== "build") {
            primedCodegen = undefined;
        }

        return primed;
    };

    /**
     * `buildStart`'s run of the project's `postcodegen`, exactly as `lunora
     * build`/`prepare`/`deploy` run it — a Vite project's codegen is owned here,
     * so without it `vite build` shipped output the project considers
     * unfinished. Answers the hook's error, if any.
     */
    const runStartupPostCodegen = async (): Promise<string | undefined> => {
        // `hookRunning` (not just the settle window) for the whole call: the
        // window is armed only once the hook RESOLVES, so a hook that writes
        // early and runs longer than it would leave its own event unfiltered for
        // the watcher `configureServer` registers.
        hookRunning = true;

        let hook;

        try {
            hook = await runPostCodegenHook({ cwd: options.projectRoot, logger: consoleLogger });
        } finally {
            hookRunning = false;
        }

        // Armed only when a hook actually RAN. Arming it on every regeneration
        // would deafen the watcher for the window after each one — dropping real
        // saves, in every project that declares no `postcodegen`, which is nearly
        // all of them.
        if (hook.ran) {
            hookSettledAt = Date.now();
            // The hook may have edited sources the startup scans cached, and the
            // binding reconcile that follows must read them as they are now.
            discovery?.clear();
        }

        return hook.error;
    };

    /** The shared codegen run of a `vite build`, primed for this environment's `buildStart`. */
    const primeBuildCodegen = async (): Promise<void> => {
        primedCodegen = await oncePerBuild(options, "codegen", () => {
            const { blockingMessage, failure, markerFailure, outputDirectory } = runCodegenSafely(codegenOptions(), consoleLogger);

            // Without the Project: a build has no watcher to hand it to, and the
            // session would otherwise hold it until the next build.
            return { blockingMessage, failure, markerFailure, outputDirectory };
        });
    };

    return {
        config(_userConfig, env) {
            command = env.command;
            isPreview = env.isPreview === true;
        },
        // Codegen has to land before any OTHER plugin initialises, not before
        // our own `buildStart`: `virtual:lunora/worker` imports
        // `_generated/app.ts`, and Vite runs every `configureServer` — the
        // Cloudflare plugin's included — before the first `buildStart`. On a
        // cold `_generated/` that left a window (2.6s in the playground, and
        // `_generated/` is gitignored so CI is always cold) in which the worker
        // entry's own import could not resolve; whoever read the entry inside it
        // failed on a specifier that would exist a moment later. `configResolved`
        // is the last hook that still runs before the rest of the container, and
        // codegen is synchronous, so the window closes entirely rather than
        // getting smaller.
        //
        // A `vite build` resolves the config again for every environment, so the
        // run is shared across those passes (`oncePerBuild`) — they would only
        // regenerate the same project. Synchronous in dev, as described above.
        configResolved(config): Promise<void> | undefined {
            viteRoot = config.root;
            primedConsumers.clear();

            if (command === "build") {
                return primeBuildCodegen();
            }

            if (!codegenDisabled) {
                primedCodegen = runCodegenSafely(codegenOptions(), consoleLogger);
            }

            return undefined;
        },
        async buildStart() {
            // Build mode: no devServer, no overlay callbacks.
            //
            // {@link isCodegenDisabled} is a DEV switch, honoured only in serve mode:
            // `vite build` must keep generating, because the escalation below is the
            // only thing that fails a build on an ERROR-level advisory or platform
            // diagnostic. Skipping generation would skip that gate too — an app
            // shipping against a surface its target cannot serve, CI green the whole
            // way, from a variable someone exported in a shell profile.
            const skipCodegen = command !== "build" && codegenDisabled;
            const run =
                takePrimedRun(command === "build" ? this.environment.name : "") ?? (skipCodegen ? {} : runCodegenSafely(codegenOptions(), consoleLogger));
            const { blockingMessage, failure, markerFailure, outputDirectory } = run;

            // Every environment of a build starts from the one shared run, so the
            // steps that act on its output — the project's `postcodegen` and the
            // binding reconcile — run once for all of them (`oncePerRun`), each
            // environment awaiting it. Escalation below still runs in each:
            // whichever environment fails first fails the build.
            if (command === "build") {
                markBuildStarted(options);
            }

            // Codegen threw: the schema could not be parsed or emitted at all.
            // Without this a `vite build` went on to bundle whatever `_generated/*`
            // the last good run left on disk — a schema typo in CI exited 0 and
            // shipped types and routes for a schema that no longer exists. Failing
            // here is the same policy the ERROR-advisory escalation below applies to
            // a strictly SOFTER signal; dev stays log-only (the overlay already
            // reported it) for the same reason it does there.
            if (command === "build" && failure !== undefined) {
                this.error(failure);
            }

            // The CLI's deploy reads this marker to pick the API spec, so a build without it would ship the wrong one.
            if (command === "build" && markerFailure !== undefined) {
                this.error(markerFailure);
            }

            absoluteGeneratedDirectory = outputDirectory ?? absoluteGeneratedDirectory;

            // The project's own post-generation step — only after a run that
            // produced output (a hook over a tree codegen did not write edits the
            // previous run's files). A build must not ship output the project's own
            // post-step could not finish — the same reason `lunora build`/`deploy`
            // abort on it, and the whole point of running the hook here. Dev stays
            // log-only (the hook already reported), matching the advisory policy
            // one branch below: interrupting the dev server on a hook the next save
            // may fix is the worse loop.
            const hookError = outputDirectory === undefined ? undefined : await oncePerRun(run, "postcodegen", runStartupPostCodegen);

            if (command === "build" && hookError !== undefined) {
                this.error(hookError);
            }

            // `vite build` fails on an ERROR-level advisory/platform diagnostic —
            // silence here is how an app ships built against a surface its target
            // can't serve, or a call known to throw at runtime, with CI green the
            // whole way (the same gap `lunora deploy` closed for the CLI path).
            // `vite dev` stays log-only, matching `lunora codegen`'s own
            // advisory-outside-CI default — interrupting the dev server on every
            // ERROR-level advisory would be a worse loop than the terminal warning.
            if (command === "build" && blockingMessage !== undefined) {
                this.error(blockingMessage);
            }

            // Auto-provision the bindings the code implies. Done once per start,
            // not on every save: writing wrangler.jsonc restarts the dev server
            // (and every open socket with it), and an autosaved half-typed queue
            // name would be provisioned for good. A save that needs a new binding
            // gets a restart hint instead — see `createBindingDriftNotifier`. In
            // dev, a declared-but-not-re-exported container/workflow is raised in
            // the browser error overlay (Vite buffers it and replays to clients
            // on connect) so the fix surfaces here rather than at a late
            // `wrangler deploy` failure.
            await oncePerRun(run, "reconcile", async () =>
                reconcileBindingsSafely({ ...options, cache: discovery }, consoleLogger, (gaps) => {
                    devServer?.hot.send({
                        err: { loc: undefined, message: formatExportGapOverlay(gaps), stack: "" },
                        type: "error",
                    });
                }),
            );

            // Startup is over: from here on a scan must see the current sources.
            discovery?.clear();

            // Re-baseline the config-drift fingerprint AFTER our own binding write,
            // so the watcher event for that write is absorbed instead of read as an
            // external edit (which would restart the just-started server). Dev only
            // — build mode has no watcher. buildStart runs after configureServer, so
            // this supersedes the baseline captured there. Marking the baseline
            // settled closes the startup window: any binding-write event still
            // queued from `reconcileBindings` now matches this baseline (or is
            // absorbed by the unsettled guard if it arrives before this line).
            if (devServer !== undefined) {
                configFingerprint = computeConfigFingerprint(options.projectRoot, codegenOptions().workerConfigPath);
                configBaselineSettled = true;
                // The worker first evaluates the output as this start's codegen and
                // `postcodegen` left it (`@cloudflare/vite-plugin` awaits the
                // client's `buildStart` before it loads the worker entry), not as
                // `configureServer` saw it.
                notifiedGenerated = fingerprintGeneratedOutput(absoluteGeneratedDirectory);
            }
        },
        configureServer(server: ViteDevServer) {
            devServer = server;

            server.watcher.add(absoluteSchemaDirectory);

            // A service folder may sit outside the Vite root, where nothing watches it yet.
            const rpcServiceDirectories = readServiceBindings(options.projectRoot)
                .services.filter((service) => service.rpcEntrypoint !== undefined)
                .map((service) => dirname(service.wranglerPath));

            server.watcher.add(rpcServiceDirectories);

            // Baseline the config-drift fingerprint from the current on-disk state
            // before any watcher event can fire (buildStart re-baselines it after
            // its binding write). See the config watcher wired at the end of this
            // hook and `computeConfigFingerprint` for the anti-loop rationale.
            // `configBaselineSettled` reopens the startup window: until buildStart
            // finishes its reconcile+re-baseline, config events only adopt (never
            // restart), so this hook's own boot — and a `server.restart()`'s —
            // can't restart on its own binding-provisioning write.
            configFingerprint = computeConfigFingerprint(options.projectRoot, codegenOptions().workerConfigPath);
            configBaselineSettled = false;

            // Reuse the dev server's logger for codegen output. Declared here
            // (not inside the debounced callback) so the arrow bodies don't nest
            // past the lint depth limit.
            const serverLogger = {
                error: (message: string): void => {
                    server.config.logger.error(message);
                },
                info: (message: string): void => {
                    server.config.logger.info(message);
                },
                warn: (message: string): void => {
                    server.config.logger.warn(message);
                },
            };

            // True while a codegen error overlay is showing in the browser, so
            // the next *successful* run knows to reload the client once to clear
            // it (see `notifyEnvironmentsAfterCodegen`). Normal saves never set
            // this, so they stay non-destructive.
            let hadErrorOverlay = false;

            // Overlay callbacks: push failures to the browser and clear on recovery.
            const overlay: OverlayCallbacks = {
                onError(error, message) {
                    hadErrorOverlay = true;

                    // `CodegenDiagnosticError` carries the exact source location;
                    // for plain errors the location is unavailable in the overlay
                    // — steer the user to the terminal where the full stack is logged.
                    const loc = error instanceof CodegenDiagnosticError ? { column: error.column, file: error.file, line: error.line } : undefined;
                    const overlayMessage =
                        loc === undefined
                            ? `[lunora] codegen failed: ${message}\n(see terminal for full stack trace and file location)`
                            : `[lunora] codegen failed: ${message}`;

                    devServer?.hot.send({
                        err: {
                            loc,
                            message: overlayMessage,
                            stack: error instanceof Error ? (error.stack ?? "") : "",
                        },
                        type: "error",
                    });
                },
            };

            // True only for the directory itself or a real descendant — a bare
            // `startsWith` would also match a sibling whose name shares the
            // prefix (e.g. `lunora-foo/` for schemaDir `lunora`).
            const isInside = (path: string, directory: string): boolean => path === directory || path.startsWith(directory + sep);

            // Set once the server is torn down so a debounced callback that fires
            // after `close` no-ops instead of writing to a dead ws/module graph.
            let closed = false;

            // The reused ts-morph Project, refreshed from disk on each run so the
            // dev-loop never re-parses the user's whole TS program per save. Seeded
            // from `configResolved`'s cold run, so even the first save only
            // refreshes it. Kept after a codegen run that threw: see
            // `runWatchCodegen`. Dropped (rebuilt next run) when a refresh throws,
            // whenever a tsconfig changes, and on server close.
            let cachedProject: Project | undefined = primedCodegen?.project;

            // Seeded from disk: the worker that is starting evaluates this output,
            // unless `buildStart` (which re-seeds) changes it first.
            notifiedGenerated = fingerprintGeneratedOutput(absoluteGeneratedDirectory);

            // Invalidate generated modules across every environment's module graph
            // so the dev server picks up new types/values. `@cloudflare/vite-plugin`
            // runs the worker (and SSR) in their own Vite environments, each with
            // its own graph the client graph doesn't cover — `server.environments`
            // is always present on Vite 8 (the plugin's peer), so walk them all.
            const invalidateGenerated = (): void => {
                for (const environment of Object.values(server.environments)) {
                    const graph = environment.moduleGraph;

                    for (const moduleEntry of graph.idToModuleMap.values()) {
                        if (moduleEntry.id && isInside(moduleEntry.id, absoluteGeneratedDirectory)) {
                            // Invalidate via the owning environment graph so each
                            // environment re-pulls the regenerated module.
                            graph.invalidateModule(moduleEntry);
                        }
                    }
                }
            };

            /**
             * Refresh the cached Project and run codegen from it. Answers whether
             * it emitted.
             */
            const runWatchCodegen = (): boolean => {
                // Reuse the cached Project across runs: build it on first use,
                // otherwise sync it with the on-disk file set so discovery sees
                // the same files a fresh Project would — without re-parsing the
                // whole TS program.
                if (cachedProject === undefined) {
                    cachedProject = createCodegenProject(absoluteSchemaDirectory);
                } else {
                    try {
                        refreshCodegenProject(cachedProject, absoluteSchemaDirectory);
                    } catch (error: unknown) {
                        // A refresh that threw may have left the Project half-synced
                        // with the disk, and only a fresh one is known to match it.
                        cachedProject = undefined;
                        reportCodegenFailure(error, serverLogger, overlay);

                        return false;
                    }
                }

                // `blockingMessage` (an ERROR-level advisory/platform
                // diagnostic) is intentionally ignored here: dev stays
                // log-only (already logged inside runCodegenSafely) —
                // only `vite build`, in buildStart above, escalates it.
                const { outputDirectory } = runCodegenSafely(codegenOptions(), serverLogger, overlay, cachedProject);

                if (outputDirectory === undefined) {
                    // Codegen was skipped or threw. The Project is kept: the only
                    // files codegen writes into it are generated ones, and the next
                    // refresh re-reads every file it holds from disk, so a save that
                    // fixes the error stays a warm run instead of a cold start.
                    return false;
                }

                absoluteGeneratedDirectory = outputDirectory;

                return true;
            };

            const bindingDrift = createBindingDriftNotifier({
                cache: discovery ?? createDiscoveryCache(),
                isSuppressed: () => {
                    if (restartInFlight) {
                        driftSkippedForRestart = true;
                    }

                    // The scan plans against the project's own wrangler config, which a
                    // custom `configPath` worker does not run: it would say the wrong thing.
                    return restartInFlight || closed || runsCustomWorkerConfig();
                },
                project: options,
                warn: serverLogger.warn,
            });

            rearmDrift = bindingDrift.noteSave;

            /**
             * One debounced regeneration: run codegen, run the project's
             * `postcodegen`, then tell the client. `codegen: false` is the event of
             * a studio handler's own write, which already ran codegen from it, so
             * only the steps after codegen run.
             *
             * A named function rather than the timer callback's body so the timer
             * stays synchronous (`setTimeout` cannot await) and so the nesting here
             * stops one level short of the depth limit. Never rejects — the `catch`
             * is its outermost statement — because a timer callback has nobody to
             * hand a rejection to.
             */
            const regenerate = async (changedFile: string, onHookSettled: (consumedSources: string) => void, codegen: boolean): Promise<void> => {
                try {
                    // The server may have closed during the debounce window.
                    if (closed) {
                        return;
                    }

                    if (codegen && !runWatchCodegen()) {
                        return;
                    }

                    // Snapshot the sources codegen just consumed, so the settle
                    // recheck below can tell whether they moved under it while the
                    // project's `postcodegen` was running. Taken AFTER the emit —
                    // `runCodegen` only writes `_generated/`, so the sources are
                    // identical either way, and both this call and the recheck's
                    // then read the SAME `absoluteGeneratedDirectory` (the emit
                    // reassigns it in `runWatchCodegen`) and so exclude the same tree.
                    const consumedSources = fingerprintSchemaSources(absoluteSchemaDirectory);

                    // The project's post-generation step, before the client is told
                    // the API changed — the point of the hook is that what the dev
                    // server compiles is the FINISHED output, so reloading first
                    // would serve the unfinished copy for the hook's duration.
                    // Failures are reported inside the hook and never end the watch
                    // loop: the next edit is the chance to fix it.
                    // See the `buildStart` call for why the flag brackets the whole
                    // call rather than relying on the settle window alone.
                    hookRunning = true;

                    let hook;

                    try {
                        hook = await runPostCodegenHook({ cwd: options.projectRoot, logger: serverLogger });
                    } finally {
                        hookRunning = false;
                    }

                    // Armed only when a hook actually RAN — see HOOK_SETTLE_MS.
                    if (hook.ran) {
                        hookSettledAt = Date.now();
                        onHookSettled(consumedSources);
                    }

                    // Stop short of the reload when the post-step failed: the
                    // output on disk is exactly what the hook exists to finish, so
                    // pushing it to the client serves the unfinished copy. Leaving
                    // the previous modules in place keeps the app on the last
                    // version that WAS finished until the next save fixes it. The
                    // hook already reported why, and the watch loop stays alive.
                    if (hook.error !== undefined) {
                        return;
                    }

                    // Compared against the last NOTIFIED output, not the one before
                    // this run: a run whose hook failed returned above without
                    // notifying, so the next run still owes the reload.
                    const generated = fingerprintGeneratedOutput(absoluteGeneratedDirectory);

                    // Vite already reloads the worker for the saved source file
                    // itself; a second reload for unchanged generated output only
                    // evaluates the worker twice. A studio write (`codegen: false`)
                    // wrote its files before this ran, and recovery from an error
                    // overlay must reload to clear it, so both always notify.
                    if (!codegen || hadErrorOverlay || generated !== notifiedGenerated) {
                        invalidateGenerated();

                        // Scope the reload: evict the workerd runner's module cache
                        // (invalidateModule alone doesn't reach it) and nudge the
                        // client with a custom event instead of a destructive browser
                        // reload — unless we're recovering from an error overlay.
                        notifyEnvironmentsAfterCodegen(server, changedFile, hadErrorOverlay);
                        hadErrorOverlay = false;
                        notifiedGenerated = generated;
                    }

                    // After the client is told, so the binding scan never delays the reload.
                    bindingDrift.noteSave();
                } catch (error: unknown) {
                    // Awaiting the hook made this async, which turns what used to be
                    // an uncaught exception into a silent unhandled rejection.
                    serverLogger.error(`${LUNORA_TAG} codegen watch: ${error instanceof Error ? error.message : String(error)}`);
                }
            };

            // The watcher's timers and the budget that bounds them. It hands
            // `regenerate` the arming callback rather than being called back on,
            // so the two stay one-directional.
            // The value codegen last generated with, so a config save that flips `codegen.lazyFunctions` regenerates `_generated/`.
            let lazyFunctionsSeen = readProjectLazyFunctions(absoluteSchemaDirectory);
            const scheduler = createRegenerateScheduler({
                // Late-bound: `regenerate` reassigns `absoluteGeneratedDirectory`
                // from codegen's emit, and the recheck must exclude the same tree
                // the pre-hook snapshot did.
                fingerprint: () => fingerprintSchemaSources(absoluteSchemaDirectory),
                logger: serverLogger,
                regenerate: (changedFile: string, onHookSettled: (consumedSources: string) => void, codegen: boolean): void => {
                    // Fire-and-forget: `regenerate` reports every failure itself (its
                    // `catch` is its outermost statement) and there is nothing in a
                    // timer callback to await it from. Async at all because the
                    // project's `postcodegen` inside is a subprocess.
                    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- resolve-only by construction; a rejection here could only come from the catch handler itself
                    regenerate(changedFile, onHookSettled, codegen);
                },
            });

            /**
             * Whether a change outside any RPC service folder is one codegen should
             * rerun for. A tsconfig change only drops the cached Project.
             */
            const isCodegenInput = (normalized: string): boolean => {
                // A tsconfig change can move path aliases / compiler options out
                // from under a reused Project, so drop the cache and rebuild it
                // from scratch on the next run. Checked FIRST — before the
                // schema-directory gate below — because the tsconfig that backs
                // cross-file type resolution (a shared validator, a path alias)
                // sits at the project root for every shipped template, not under
                // the schema directory; gating this on `absoluteSchemaDirectory`
                // first meant a root tsconfig save could never reach this branch.
                // `tsconfig.*.json` variants (e.g. a referenced
                // `tsconfig.build.json`) match by name wherever the watcher sees
                // them; it never triggers codegen itself — there is nothing new
                // to emit.
                if (TSCONFIG_VARIANT_RE.test(normalized)) {
                    cachedProject = undefined;

                    return false;
                }

                // `codegen.exclude` in lunora.config decides which `lunora/` files a Project
                // is seeded with, so a config save drops the cached Project. The next run
                // seeds a fresh one. It does not regenerate here: a binding-relevant save
                // already restarts the server, and a second pass racing that restart could
                // invalidate the new server from the old one.
                // The candidates codegen reads for the schema directory, so a nearer
                // `lunora.config.*` (above a nested schema folder) counts as well.
                if (PROJECT_CONFIG_FILENAMES.includes(basename(normalized)) && projectConfigCandidatePaths(absoluteSchemaDirectory).includes(normalized)) {
                    cachedProject = undefined;

                    // `codegen.lazyFunctions` decides the shape of `_generated/`, so a flip regenerates now. The project-root config is
                    // hashed by content, so saving it restarts the server, and the restarted server's first codegen reads the new value:
                    // regenerating here too would race that restart. Only a nearer config, which the restart does not cover, regenerates.
                    const lazyNow = readProjectLazyFunctions(absoluteSchemaDirectory);
                    const flipped = lazyNow !== lazyFunctionsSeen;
                    lazyFunctionsSeen = lazyNow;

                    return configFlipRegenerates({ baselineSettled: configBaselineSettled, file: normalized, flipped, projectRoot: options.projectRoot });
                }

                // Only a file literally named `tsconfig.json` can possibly be the
                // one `findTsconfig` would resolve, so gate its (existsSync-walk)
                // cost on that cheap basename check instead of paying it on every
                // watcher event — every `.ts` save otherwise walked the tree just
                // to answer a question only a tsconfig save could ever say yes to.
                // Recomputed here rather than captured once, so a tsconfig created
                // AFTER the cached Project was first built — nothing was found
                // walking up from the schema directory that time, so the Project
                // fell back to an isolated one — still invalidates the moment it
                // appears on disk.
                if (normalized.endsWith(`${sep}tsconfig.json`) && normalized === findTsconfig(absoluteSchemaDirectory)) {
                    cachedProject = undefined;

                    return false;
                }

                // Only react to changes inside the schema dir from here on, and
                // ignore generated output.
                if (!isInside(normalized, absoluteSchemaDirectory)) {
                    return false;
                }

                if (isInside(normalized, absoluteGeneratedDirectory)) {
                    return false;
                }

                if (!normalized.endsWith(".ts")) {
                    return false;
                }

                // Skip test files — codegen does not read them as source (the
                // same rule it walks with), so a save there would rerun it for
                // nothing on every keystroke of a test. The one reader that does
                // see them is secret discovery: a key pasted into a test is
                // reported on the next regeneration (another save, `lunora
                // codegen`, or the deploy gate), not on the test's own save.
                if (isTestPath(relative(absoluteSchemaDirectory, normalized).split(sep).join("/"))) {
                    return false;
                }

                return true;
            };

            const onChange = (file: string): void => {
                const normalized = resolve(file);

                // An RPC service's sources and tsconfig feed its `_generated/services/` snapshot.
                const inRpcService =
                    SERVICE_SOURCE_RE.test(normalized) &&
                    !normalized.includes(`${sep}node_modules${sep}`) &&
                    rpcServiceDirectories.some((directory) => isInside(normalized, directory));

                if (!inRpcService && !isCodegenInput(normalized)) {
                    return;
                }

                // …and skip anything the project's `postcodegen` wrote, so a hook
                // that rewrites a schema-directory file doesn't read as a
                // developer's save: while it runs, and for a settle window after
                // it exits. See HOOK_SETTLE_MS. A studio write landing here is
                // dropped as well, so two hooks never run at once; the settle
                // recheck sees the sources it changed and regenerates.
                if (hookRunning || Date.now() - hookSettledAt < HOOK_SETTLE_MS) {
                    // Drop a debounce an earlier event already scheduled too —
                    // otherwise the hook's first write still lands a queued rerun.
                    scheduler.cancelPending();

                    return;
                }

                // A studio handler wrote this file and ran codegen from it already,
                // so only the steps after codegen are left to run.
                if (consumeStudioWrite(normalized)) {
                    scheduler.onStudioWrite(normalized);

                    return;
                }

                // `regenerate` schedules the binding scan once this save settles; one an
                // earlier save scheduled would read the disk mid-edit.
                bindingDrift.invalidate();
                scheduler.onSave(normalized);
            };

            // Binding inference scans `src/` as well as the schema directory, and
            // `regenerate` schedules the scan only for a codegen input it ran on. So
            // this covers `src/` always, and in the schema directory every source
            // codegen does not regenerate from: all of them with codegen watch off,
            // and the non-`.ts` ones (`.js`, `.tsx`, …) with it on.
            const sourceDirectory = resolve(options.projectRoot, "src");
            const isUnder = (file: string, directory: string): boolean => file.startsWith(`${directory}${sep}`);
            const onDriftSource = (file: string): void => {
                const normalized = resolve(file);

                if (!BINDING_SOURCE_RE.test(normalized) || isUnder(normalized, absoluteGeneratedDirectory)) {
                    return;
                }

                const regenerates = !codegenDisabled && normalized.endsWith(".ts");

                if (isUnder(normalized, sourceDirectory) || (!regenerates && isUnder(normalized, absoluteSchemaDirectory))) {
                    bindingDrift.noteSave();
                }
            };

            // A tsconfig DELETION can't be caught by the `normalized === findTsconfig(...)`
            // check inside `onChange` above: `findTsconfig` re-walks the tree at
            // call time, and by the time this fires the file is already gone, so
            // the live walk resolves to a DIFFERENT config (a parent's) or
            // `undefined` — never the deleted path, so that equality never
            // matches and a cached Project built against the now-missing
            // tsconfig would survive stale. Basename alone is enough here
            // (no `findTsconfig` re-walk needed): over-invalidating on an
            // unrelated tsconfig.json's removal costs a wasted rebuild, never
            // a wrong one — the same "degrade only toward extra work" contract
            // `readShapeMemoCursor`-style fallbacks in this repo already lean on.
            const onConfigFileRemoved = (file: string): void => {
                const normalized = resolve(file);

                if (normalized.endsWith(`${sep}tsconfig.json`) || TSCONFIG_VARIANT_RE.test(normalized)) {
                    cachedProject = undefined;
                }
            };

            // Gated at REGISTRATION, not inside the handler. Gating the run would
            // still pay for it: the debounced body builds or refreshes the whole
            // ts-morph program before calling codegen, and reads the skipped result
            // as "codegen threw" — dropping the cached Project, so the next save
            // rebuilds from scratch. Disabling codegen would cost more than leaving
            // it on, and log a line per keystroke. The tsconfig-invalidation handler
            // goes with it: it exists only to keep that cache honest.
            if (codegenDisabled) {
                server.config.logger.info(
                    `${LUNORA_TAG} codegen watch disabled (${CODEGEN_ENV}) — _generated/ is written only by an explicit \`lunora codegen\``,
                );
            } else {
                server.watcher.on("add", onChange);
                server.watcher.on("change", onChange);
                server.watcher.on("unlink", onChange);
                server.watcher.on("unlink", onConfigFileRemoved);
            }

            // Like the schema directory, `src/` may sit outside the Vite root.
            watchPath(server, sourceDirectory);
            server.watcher.on("add", onDriftSource);
            server.watcher.on("change", onDriftSource);
            server.watcher.on("unlink", onDriftSource);

            // The config files whose binding-relevant drift restarts the dev server
            // in place. Both wrangler candidate names are watched (even if absent
            // now) so creating one mid-session is caught. `@cloudflare/vite-plugin`
            // already restarts on its own wrangler config change when the Cloudflare
            // integration is active, but it does NOT watch lunora.config.* (the remote-
            // binding preference) — and Vite's `server.restart()` coalesces
            // concurrent calls via its `_restartPromise`, so a same-tick double
            // restart is harmless. Under the BYO (`cloudflare: false`) path nothing
            // else watches wrangler.jsonc, so this becomes the sole restart trigger.
            const { workerConfigPath } = codegenOptions();
            const configWatchPaths = new Set<string>([
                ...WRANGLER_FILES.map((name) => resolve(options.projectRoot, name)),
                // Every candidate name, so CREATING the config mid-session is
                // picked up: `load()` reads it once when the composed entry is
                // built and nothing invalidates a virtual module, so an unwatched
                // create silently did nothing until a manual restart.
                ...PROJECT_CONFIG_FILENAMES.map((name) => resolve(options.projectRoot, name)),
                // Also every config codegen may read above a nested schema directory.
                ...projectConfigCandidatePaths(absoluteSchemaDirectory),
                // The named worker config codegen reads queues and assets from, when there is one.
                ...(workerConfigPath === undefined ? [] : [workerConfigPath]),
            ]);

            for (const configPath of configWatchPaths) {
                watchPath(server, configPath, [absoluteSchemaDirectory]);
            }

            const onConfigChange = (file: string): void => {
                if (!configWatchPaths.has(resolve(file))) {
                    return;
                }

                // A restart is already resolving — let it settle; the fresh server
                // reads the latest on-disk config, so this edit is not lost.
                if (restartInFlight) {
                    return;
                }

                const nextFingerprint = computeConfigFingerprint(options.projectRoot, codegenOptions().workerConfigPath);

                // Startup window: buildStart may still be provisioning bindings into
                // wrangler.jsonc. Adopt those writes as the baseline rather than
                // treating them as external drift — restarting mid-boot is never what
                // the edit meant, and buildStart's re-baseline will settle the window.
                if (!configBaselineSettled) {
                    configFingerprint = nextFingerprint;

                    return;
                }

                // First observation (baseline not yet set) — adopt it, don't restart.
                if (configFingerprint === undefined) {
                    configFingerprint = nextFingerprint;

                    return;
                }

                // Unchanged binding-relevant slice — a codegen cron rewrite, or a
                // comment/whitespace-only edit. Nothing to restart for.
                if (nextFingerprint === configFingerprint) {
                    return;
                }

                // Adopt the new baseline BEFORE restarting so a failed restart (which
                // keeps the current server up) doesn't re-fire on the same edit.
                configFingerprint = nextFingerprint;
                restartInFlight = true;

                server.config.logger.info(`${LUNORA_TAG} ${basename(resolve(file))} changed — restarting dev server`);

                // `server.restart()` must never throw out of the watcher: on failure
                // keep serving the last-good config and surface the reason. The user
                // can re-save the config to retry. `.finally` clears the guard on both
                // paths; the terminal `.catch` handles a rejected restart (and marks
                // the promise handled, so it never floats).
                Promise.resolve(server.restart())
                    .finally(() => {
                        restartInFlight = false;

                        // On whichever server now runs: the restarted one, or the old one when the restart failed.
                        if (driftSkippedForRestart) {
                            driftSkippedForRestart = false;
                            rearmDrift?.();
                        }
                    })
                    .catch((error: unknown) => {
                        const message = error instanceof Error ? error.message : String(error);

                        server.config.logger.error(
                            `${LUNORA_TAG} dev server restart failed: ${message} — keeping the running server; re-save your config to retry.`,
                        );
                        server.hot.send({ err: { loc: undefined, message: `[lunora] dev server restart failed: ${message}`, stack: "" }, type: "error" });
                    });
            };

            server.watcher.on("add", onConfigChange);
            server.watcher.on("change", onConfigChange);
            server.watcher.on("unlink", onConfigChange);

            // Tear down on server close: stop a pending debounce from firing on a
            // dead ws/module graph and drop the watcher listeners so repeated
            // `configureServer` invocations (restarts) don't leak handlers.
            // Idempotent (`closed` guard) since classic mode and the `buildEnd`
            // fallback below can both fire for the same server.
            const teardown = (): void => {
                if (closed) {
                    return;
                }

                closed = true;

                // Drop the reused Project so a restart rebuilds it fresh and the
                // parsed TS program isn't held past the server's life.
                cachedProject = undefined;

                scheduler.dispose();
                bindingDrift.dispose();

                if (!codegenDisabled) {
                    server.watcher.off("add", onChange);
                    server.watcher.off("change", onChange);
                    server.watcher.off("unlink", onChange);
                    server.watcher.off("unlink", onConfigFileRemoved);
                }
                server.watcher.off("add", onDriftSource);
                server.watcher.off("change", onDriftSource);
                server.watcher.off("unlink", onDriftSource);
                server.watcher.off("add", onConfigChange);
                server.watcher.off("change", onConfigChange);
                server.watcher.off("unlink", onConfigChange);
            };

            return () => {
                registerDevServerClose(server, pendingMiddlewareTeardowns, teardown);
            };
        },
        buildEnd() {
            // Middleware-mode close fallback (no-op in classic dev mode and in
            // `vite build` — the map is only populated by a middleware-mode
            // `configureServer`); see `server-close.ts`.
            runPendingClose(pendingMiddlewareTeardowns, this.environment);
        },
        name: "lunora:codegen",
    };
};

export default codegenPlugin;
