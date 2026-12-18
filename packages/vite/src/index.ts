import { createRequire } from "node:module";
import { resolve } from "node:path";

import { cloudflare } from "@cloudflare/vite-plugin";
import {
    assertBuildTargetMatches,
    createDiscoveryCache,
    isRunnableTarget,
    resolveLazyFunctions,
    resolveTargetOrThrow,
    runnableTargetIds,
    targetRunsOwnDevServer,
} from "@lunora/config";
import errorOverlayPlugin from "@visulima/vite-overlay";
import type { Plugin } from "vite";

import agentRulesHintPlugin from "./agent-rules-hint-plugin";
import assetHeadersPlugin from "./asset-headers-plugin";
import bindingsProvisionPlugin from "./bindings-provision-plugin";
import bundleMetaPlugin from "./bundle-meta-plugin";
import { celldDevPlugin, celldDevSupport, withoutDevWhen } from "./celld-dev-plugin";
import cloudflareCliConfigPlugin from "./cloudflare-cli-config-plugin";
import cloudflareConfigPath from "./cloudflare-config-path";
import codegenPlugin from "./codegen-plugin";
import containerLogsPlugin from "./container-logs-plugin";
import devStatePlugin from "./dev-state-plugin";
import devVariablesPlugin from "./dev-variables-plugin";
import viteSessionWorker from "./external-sql";
import { frameworkComposePlugin } from "./framework-compose-plugin";
import { createPluginContext, frameworkDetectPlugin } from "./framework-detect-plugin";
import localAiBinding from "./local-ai-binding";
import localHyperdrive from "./local-hyperdrive";
import logStreamPlugin from "./log-stream-plugin";
import { overlayDocumentationLinkPlugin, withOverlayDocumentationContext } from "./overlay-documentation-link";
import { proxyCheckPlugin } from "./proxy-check-plugin";
import { remoteBindingsPlugin } from "./remote-bindings-plugin";
import serviceWorkersPlugin from "./service-workers";
import { signalDiagnosticsPlugin } from "./signal-diagnostics";
import { lunoraDocumentationFinder, lunoraSolutionFinder, lunoraSolutionFinders, withDocumentationLink } from "./solution-finders";
import { studioPlugin } from "./studio-plugin";
import type { CloudflarePluginOptions, LunoraPluginOptions, LunoraPlugins, OverlayPluginOptions, ResolvedLunoraPluginOptions } from "./types";
import { withWorkerStartupHint } from "./worker-startup-hint";
import { wranglerValidatorPlugin } from "./wrangler-validator-plugin";

/** A `wranglerConfigPath` naming a TOML file, trailing separators included: it still resolves to that file. */
const TOML_CONFIG = /\.toml[/\\]*$/i;

/**
 * Resolve the `overlay` toggle into the overlay plugin's options — or `false` to
 * skip it. Lunora's fix finder is **prepended** so it runs before the
 * overlay's built-ins; a user's own finders follow and can still win per
 * error via a strictly higher `priority` (equal priority keeps Lunora first,
 * since the overlay sorts stably). Lunora's docs-only finder goes last, so a
 * user's finder wins even a tie with it. Lunora also forwards both `error` AND `warn`
 * console calls by default (the overlay's own default is `["error"]` only) so
 * Lunora's branded `warn` advisories surface in the browser too — the user can
 * override `forwardedConsoleMethods`.
 */
// eslint-disable-next-line sonarjs/function-return-type -- returns the overlay options object, or false to skip; the union mirrors the resolved overlay field.
const resolveOverlayOption = (overlay: LunoraPluginOptions["overlay"]): false | OverlayPluginOptions => {
    if (overlay === false) {
        return false;
    }

    const userOverlay = overlay === true || overlay === undefined ? {} : overlay;

    return {
        ...userOverlay,
        // After the spread + nullish-coalesce so an explicit `undefined` from the
        // user doesn't erase Lunora's default (the spread would otherwise win).
        forwardedConsoleMethods: userOverlay.forwardedConsoleMethods ?? ["error", "warn"],
        solutionFinders: [
            lunoraSolutionFinder,
            // Lunora's own finders are already registered, and a docs finder wrapped again would print its link twice.
            ...(userOverlay.solutionFinders ?? []).filter((finder) => !lunoraSolutionFinders.includes(finder)).map((finder) => withDocumentationLink(finder)),
            lunoraDocumentationFinder,
        ],
    };
};

/**
 * `resolveTargetOrThrow`, plus the check that the resolved target is one this
 * plugin can actually run.
 *
 * `isRunnableTarget` is the shared predicate the CLI's `deploy`/`dev` guard
 * uses too, so the two cannot drift. `resolveTargetOrThrow` accepts a
 * codegen-only target like `node` — legitimately, since generating for it is
 * meaningful — so without this check the plugin would go on to run the
 * **Cloudflare** build pipeline against it and emit the wrong surface silently.
 */
const resolveRunnableTargetOrThrow = (projectRoot: string, explicit?: string): string => {
    const target = resolveTargetOrThrow(projectRoot, explicit);

    if (!isRunnableTarget(target)) {
        const runnable = runnableTargetIds();

        throw new Error(
            `target "${target}" has no command-line toolchain, so the Lunora Vite plugin cannot build or serve it — it can only generate for it (\`lunora codegen --target ${target}\`). Buildable targets: ${runnable.join(", ")}`,
        );
    }

    assertBuildTargetMatches(target, projectRoot);

    return target;
};

const resolveOptions = (options: LunoraPluginOptions | undefined): ResolvedLunoraPluginOptions => {
    const input = options ?? {};
    // `lazyFunctions` moved to `codegen.lazyFunctions` in lunora.config. A plugin that still passes it would otherwise
    // regenerate the eager registry without a word, so the removed option is refused here.
    if ((input as { lazyFunctions?: unknown }).lazyFunctions !== undefined) {
        throw new Error(
            "lunora(): the `lazyFunctions` option was removed. Set `codegen: { lazyFunctions: true }` in lunora.config (or pass --lazy-functions for one run).",
        );
    }
    const schemaDirectory = input.schemaDir ?? "lunora";

    // Each integration toggle is `boolean | options`: `false` opts out, `true`
    // (or omitted) means defaults, an object forwards its options.
    let cloudflareOption: false | CloudflarePluginOptions;

    if (input.cloudflare === false) {
        cloudflareOption = false;
    } else if (input.cloudflare === true || input.cloudflare === undefined) {
        cloudflareOption = {};
    } else {
        cloudflareOption = input.cloudflare;
    }

    // An empty path (`cond ? "wrangler.local.jsonc" : ""`) names no config, as every reader of the path takes it.
    const wranglerConfigPath = input.wranglerConfigPath === "" ? undefined : input.wranglerConfigPath;

    if (wranglerConfigPath !== undefined && cloudflareOption !== false) {
        throw new Error("lunora(): `wranglerConfigPath` is for `cloudflare: false`. With Lunora's Cloudflare plugin, pass `cloudflare: { configPath }`.");
    }

    // Every consumer parses JSONC, and would otherwise skip a TOML config's settings without a word.
    if (wranglerConfigPath !== undefined && TOML_CONFIG.test(wranglerConfigPath)) {
        throw new Error("lunora(): `wranglerConfigPath` must name a wrangler.jsonc or wrangler.json config; Lunora does not read wrangler.toml.");
    }

    const projectRoot = input.projectRoot ?? process.cwd();
    const target = resolveRunnableTargetOrThrow(projectRoot, input.target);

    return {
        allowUnauthenticatedShardAccess: input.allowUnauthenticatedShardAccess ?? false,
        apiSpec: input.apiSpec ?? "openapi",
        lazyFunctions: resolveLazyFunctions(),
        cloudflare: cloudflareOption,
        studio: input.studio ?? true,
        // Derived, never taken from `input`: codegen always writes
        // `<schemaDir>/_generated`, so this is the only value that can be true —
        // eslint-disable-next-line no-secrets/no-secrets -- false positive: a function name referenced in a comment, not a credential.
        // and `frameworkComposePlugin` uses it as the composed worker's import base.
        generatedDir: `${schemaDirectory}/_generated`,
        overlay: resolveOverlayOption(input.overlay),
        projectRoot,
        schemaDir: schemaDirectory,
        // The only route a class-A app has to `createShardDO(config)` — it has no
        // worker entry of its own to pass one from. See `LunoraShardConfig`.
        shard: input.shard ?? {},
        // Same resolution AND validation as the CLI — explicit option, then
        // `lunora.config.*`, then the default — so a project that sets `target`
        // once gets it in `vite build` and `lunora deploy` alike, and a typo
        // fails here rather than emitting the default surface silently.
        target,
        validateWrangler: input.validateWrangler ?? true,
        wranglerConfigPath,
    };
};

/**
 * Lunora Vite plugin. Returns a flat array of Vite plugins that:
 *
 * 1. Run `@lunora/codegen` on startup + on schema file changes.
 * 2. Validate the project's `wrangler.jsonc` against the schema's implied bindings.
 * 3. Inject `@visulima/vite-overlay` for runtime error overlays (unless `overlay: false`).
 * 4. Include `@cloudflare/vite-plugin` so users get one-import setup (unless `cloudflare: false`).
 *
 * `@cloudflare/vite-plugin` and `@visulima/vite-overlay` are direct dependencies,
 * so they're imported statically — opt out per-feature via the options rather
 * than relying on whether they're installed.
 */

const lunora = (options?: LunoraPluginOptions): LunoraPlugins => {
    const resolved = resolveOptions(options);
    // `@cloudflare/vite-plugin` resolves a relative `configPath` against Vite's root, which a vite.config (or a plugin's
    // `config` hook) can move off `projectRoot`, so each consumer passes the root it sees at the hook that reads the path.
    const workerConfigPath = (viteRoot: string): string | undefined => cloudflareConfigPath(resolved, viteRoot);
    // Shared, mutable context threaded through every Lunora sub-plugin so the
    // detected meta-framework is computed once and readable downstream.
    const context = createPluginContext();
    // One startup's source scans (schema, capabilities, containers), shared by
    // binding provisioning, the wrangler validator, container logs and
    // `buildStart`'s reconcile instead of each parsing the project again.
    const discovery = createDiscoveryCache();
    // What `remoteBindingsPlugin` and `localAiBinding` left out of this session,
    // read by the env check. Both decide in a `config` hook, which runs before any
    // `configResolved`, so the check sees them.
    let withheld: ReadonlyArray<string> = [];
    let withheldLocally: ReadonlyArray<string> = [];
    // Set once the Cloudflare plugin Lunora adds is known: the BYO path (`cloudflare: false`) runs a worker whose
    // config Lunora cannot see, so it reports nothing.
    let sessionWorker: Parameters<typeof devStatePlugin>[1];
    // The root the Cloudflare plugin's `config` hook resolved its worker config against; a later plugin can still move it.
    let cloudflareRoot: string | undefined;
    // A host with its own dev server (celld): `vite dev` runs the Worker on
    // it when it can — the Cloudflare plugin then builds only — and falls back
    // to workerd, saying why, when it can't (a Vite virtual `main`). Only with
    // Lunora's own Cloudflare plugin, which is the one it can take out of dev.
    const ownDevServer = resolved.cloudflare !== false && targetRunsOwnDevServer(resolved.target);
    const celld = celldDevSupport(resolved.projectRoot, resolved.target);
    const onCelld = (): boolean => ownDevServer && celld().runs;

    // `devVariablesPlugin` is `enforce: "pre"` + `apply: "serve"`: it offers to
    // scaffold `.dev.vars` before `@cloudflare/vite-plugin` boots the worker.
    // The framework-detect plugin runs early (its `config` hook) so the
    // detection result is available to later hooks; it's a no-op beyond a dev
    // log for the standalone (class-C) flow.
    const plugins: Plugin[] = [
        frameworkDetectPlugin(resolved, context),
        // Reads the detected framework off `context` and, for a class-A
        // framework, resolves the `virtual:lunora/worker` entry to a
        // `composeWorker`-based worker that routes `/_lunora/*` to Lunora and
        // falls through to the framework SSR handler — so the template never
        // hand-wires `createWorker({ httpRouter })`. A no-op for class-C only:
        // the `cloudflare: false` BYO path still resolves the virtual entry (the
        // vinext template's wrangler `main` points at it), because who adds the
        // Cloudflare plugin says nothing about who composes the worker.
        frameworkComposePlugin(resolved, context),
        devVariablesPlugin(resolved, {
            configPath: workerConfigPath,
            withheld: () => [...new Set([...withheld, ...withheldLocally])],
        }),
        // Writes the bindings the code implies into `wrangler.jsonc` from its
        // `config` hook — before `@cloudflare/vite-plugin` parses that file and
        // before `remoteBindingsPlugin` copies it. Unconditional: provisioning is
        // not validation, and gating it on `validateWrangler` took the write back
        // out of `config` for anyone who turned the CHECKS off.
        bindingsProvisionPlugin(resolved, discovery),
        codegenPlugin(resolved, discovery, onCelld),
        // Build-only: writes the server bundle's metafile for `lunora build`, which
        // cannot otherwise see what a Vite-built worker contains.
        bundleMetaPlugin(resolved.projectRoot),
        // Build-only: Lunora's default security headers for the static assets
        // Cloudflare serves without running the Worker, via the client build's `_headers`.
        assetHeadersPlugin(resolved),
        logStreamPlugin(),
        // Logs a SIGTERM shutdown, which Vite otherwise ends with exit 143 and
        // no output.
        signalDiagnosticsPlugin(),
        // Registers the running dev server in `.lunora/dev.json` so
        // `lunora dev --background|stop|status|logs` manage Vite projects too.
        devStatePlugin(resolved, (environment) => sessionWorker?.(environment)),
        agentRulesHintPlugin(resolved),
        // Unconditional, and on build as well as serve: a `cloudflare.config.ts`
        // beside the wrangler config goes stale whatever the checks are set to.
        cloudflareCliConfigPlugin(resolved),
        // Catches the two silent dev-proxy misconfigurations (missing `ws: true`,
        // origin-rewriting `changeOrigin`) that leave live queries permanently
        // unconnected while HTTP RPC still answers.
        proxyCheckPlugin(),
    ];

    if (resolved.studio) {
        plugins.push(studioPlugin(resolved, onCelld));
    }

    if (resolved.validateWrangler) {
        plugins.push(wranglerValidatorPlugin(resolved, discovery, onCelld));
    }

    if (resolved.overlay !== false) {
        plugins.push(withOverlayDocumentationContext(errorOverlayPlugin(resolved.overlay)));

        // With client forwarding off the overlay drops every browser report, so the bridge would only
        // ship error details to the dev server for nothing. Same precedence as the overlay's own read.
        // eslint-disable-next-line sonarjs/deprecation -- the overlay still honours the deprecated flag first, so this must too
        if (resolved.overlay.logClientRuntimeError ?? resolved.overlay.forwardConsole ?? true) {
            plugins.push(overlayDocumentationLinkPlugin(resolved.overlay.forwardedConsoleMethods ?? ["error"]));
        }
    }

    // Docker runs the dev containers for whoever started them, so tailing their
    // logs is independent of WHO added the Cloudflare plugin. Under
    // `cloudflare: false` the project adds it itself and still runs containers —
    // gating this on the option left that path with silent containers. A project
    // that declares none never imports `dockerode` either way.
    plugins.push(containerLogsPlugin(resolved, discovery));

    // The Cloudflare plugin Lunora adds, or `undefined` on the BYO path — where
    // the remote plugin reports the materialized config instead of injecting it.
    const cloudflareOptions = resolved.cloudflare === false ? undefined : { ...resolved.cloudflare };

    // A BYO project that names its config runs that file, as a `cloudflare: { configPath }` does: the
    // remote copy of the default config is not what its worker loads, so none is written.
    const remoteOptions = cloudflareOptions ?? (resolved.wranglerConfigPath === undefined ? undefined : { configPath: resolved.wranglerConfigPath });

    // Honor remote-binding dev (`LUNORA_REMOTE` / `lunora.config.*` `remote`) on the
    // `vite dev` path too, exactly like `lunora dev`: materialize a temp wrangler
    // config with `"remote": true` on each eligible binding (DO shards stay local)
    // and inject it as the cloudflare plugin's `configPath`.
    //
    // Registered AFTER `bindingsProvisionPlugin` on purpose: both are
    // `enforce: "pre"`, so this plugin's `config` hook runs after that one has
    // provisioned the inferred bindings into `wrangler.jsonc` — and the temp
    // config is a copy of that file. Materializing any earlier copies it a
    // binding short. That is also why the provisioning plugin cannot be gated on
    // `validateWrangler`: this copy would go a binding short whenever it was off.
    plugins.push(
        remoteBindingsPlugin(remoteOptions, { projectRoot: resolved.projectRoot }, (plan) => {
            withheld = plan.withheld.map((entry) => entry.binding);
        }),
    );

    // A project that brings its own `cloudflare()` plugin (`cloudflare: false`) still needs the local Hyperdrive
    // database before that plugin resolves its bindings; Lunora's own branch below registers it with its plugin.
    if (cloudflareOptions === undefined) {
        plugins.push(localHyperdrive({ projectRoot: resolved.projectRoot, wranglerConfigPath: workerConfigPath }));
    }

    if (cloudflareOptions !== undefined) {
        // Only `config` is taken now: `localAiBinding`'s `config` hook swaps in its own customizer before anything
        // reads it, while the remote-bindings hook injects the `configPath` the worker boots later, so that is read live.
        const declaredConfig = cloudflareOptions["config"];

        // The Cloudflare plugin, like wrangler, reads `.dev.vars` beside the config the worker boots.
        sessionWorker = (selection) => {
            if (onCelld()) {
                return undefined;
            }

            const worker = viteSessionWorker({ ...cloudflareOptions, config: declaredConfig }, selection);

            // Read from a root the worker's config did not come from, the bindings would describe another file.
            return cloudflareRoot === undefined || cloudflareRoot === selection.root ? worker : { ...worker, externalSql: undefined };
        };

        plugins.push(
            serviceWorkersPlugin(cloudflareOptions, resolved.projectRoot),
            // Without a Cloudflare login, drop the `ai` binding from the dev worker so
            // its remote proxy session can't stop the dev server from booting.
            // Wrap the Cloudflare plugins' startup hooks so a Worker-entry evaluation
            // failure (e.g. a circular import in `lunora/`) surfaces an actionable
            // hint instead of a bare, file-less `runner-worker` TypeError.
            ...withoutDevWhen(
                [
                    localHyperdrive({ projectRoot: resolved.projectRoot, wranglerConfigPath: workerConfigPath }),
                    localAiBinding(cloudflareOptions, {
                        onWithheld: (bindings) => {
                            withheldLocally = bindings;
                        },
                        projectRoot: resolved.projectRoot,
                    }),
                    ...withWorkerStartupHint(cloudflare(cloudflareOptions)),
                    {
                        // Right after the Cloudflare plugin, so it sees the root that plugin resolved, as that plugin does.
                        config(userConfig) {
                            // Vite gives `config.root` forward slashes on Windows, where `resolve` returns backslashes.
                            cloudflareRoot = (userConfig.root === undefined || userConfig.root === "" ? process.cwd() : resolve(userConfig.root)).replaceAll(
                                "\\",
                                "/",
                            );
                        },
                        name: "lunora:cloudflare-root",
                    },
                ],
                onCelld,
            ),
        );

        if (ownDevServer) {
            plugins.push(celldDevPlugin(resolved.projectRoot, onCelld), {
                apply: (_config, env) => env.command === "serve" && env.isPreview !== true && !onCelld(),
                configureServer(server) {
                    server.config.logger.warn(
                        `[lunora] target "${resolved.target}": vite dev serves the worker in workerd, not on ${resolved.target} — ${celld().reason ?? "it cannot run this project"}. \`vite build\` then \`lunora deploy\` ships it to ${resolved.target}.`,
                    );
                },
                name: "lunora:target-runtime-notice",
            });
        }
    }

    return plugins;
};

// Read the real published version from the package manifest at load time rather
// than a hardcoded `"0.0.0"` (which lied to anyone introspecting the plugin for
// support diagnostics). `../package.json` resolves to this package's manifest
// from both `src/index.ts` (tsc/vitest) and the bundled `dist/index.mjs`.
const VERSION: string = (createRequire(import.meta.url)("../package.json") as { version: string }).version;

export { default as codegenPlugin } from "./codegen-plugin";
export { default as containerLogsPlugin } from "./container-logs-plugin";
export type { ReconcileResult } from "./cron-sync";
export { reconcileWranglerCrons } from "./cron-sync";
export type { DetectedFramework, FrameworkClass, FrameworkDetection } from "./detect-framework";
export { detectFramework } from "./detect-framework";
export { default as devStatePlugin } from "./dev-state-plugin";
export { default as devVariablesPlugin } from "./dev-variables-plugin";
export type { ClassAWiring, WorkerEntryComposition } from "./framework-compose-plugin";
export { buildWorkerEntrySource, CLASS_A_WIRING, frameworkComposePlugin, isAutoComposable, LUNORA_WORKER_VIRTUAL_ID } from "./framework-compose-plugin";
// The custom HMR event the codegen plugin sends on the client environment's hot
// channel after a successful codegen run (in place of a blanket browser reload).
export { default as LUNORA_API_UPDATED_EVENT } from "./hmr-events";
// `framework-detect-plugin` (the `LunoraPluginContext` bag + `createPluginContext`
// + the plugin itself) stays internal plumbing — it is wired into `lunora()`
// here and consumed only there + in tests until a second reader (PLAN4 M4
// composition) justifies a public surface. Only `detectFramework` (above) is public.
export { default as logStreamPlugin } from "./log-stream-plugin";
export { checkLunoraProxy, proxyCheckPlugin } from "./proxy-check-plugin";
export type { PlanViteRemoteOptions } from "./remote-bindings-plugin";
export { planViteRemoteBindings, remoteBindingsPlugin, withRemoteBindings } from "./remote-bindings-plugin";
// The error→solution rule table itself lives in `@lunora/codegen` (shared with
// the standalone `lunora dev` CLI); `@lunora/vite` only wraps it as an overlay
// finder. Import `findLunoraSolution` / `LUNORA_SOLUTION_RULES` from `@lunora/codegen`.
export type { Solution, SolutionFinder } from "./solution-finders";
export { lunoraSolutionFinder, lunoraSolutionFinders } from "./solution-finders";
export { buildStudioUrl, STUDIO_PATH, studioPlugin } from "./studio-plugin";
export type {
    CloudflarePluginOptions,
    LunoraPluginOptions,
    LunoraPlugins,
    LunoraShardConfig,
    OverlayPluginOptions,
    ResolvedLunoraPluginOptions,
} from "./types";
export { augmentWorkerStartupError, isWorkerEntryEvalError, withWorkerStartupHint, WORKER_STARTUP_HINT } from "./worker-startup-hint";
export { wranglerValidatorPlugin } from "./wrangler-validator-plugin";
// Class-A composition surface. `LUNORA_WORKER_VIRTUAL_ID` is the virtual entry a
// class-A template points its wrangler `main` at (or re-exports) so the worker
// composing the framework SSR handler under `composeWorker`'s `httpRouter` seam
// is emitted by the plugin, not hand-wired. `buildWorkerEntrySource` /
// `isAutoComposable` / `CLASS_A_WIRING` are exported for the CLI + tests.
// `GeneratedClassModule` / `GENERATED_CLASS_MODULES` are owned by `@lunora/config`
// (the wrangler validator decides the composed entry's exports from the same
// list); re-exported here so this package's surface is unchanged.
export type { GeneratedClassModule } from "@lunora/config";
export { GENERATED_CLASS_MODULES } from "@lunora/config";
export type { RemotePlan } from "@lunora/config/cloudflare";
export { lunora, resolveOverlayOption, VERSION };
