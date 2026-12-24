/**
 * Planning `lunora dev`: the worker and inspector ports, the loopback and
 * `--remote` resolution, the framework sidecar, and the per-flavor plan.
 * Pure apart from the port probes, so it is unit-testable.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { readDevServiceBindings } from "@lunora/codegen";
import {
    activeWranglerEnvironment,
    detectFramework,
    DEV_VARS_FILE,
    readDevVariablesRecord,
    readProjectDependencyNames,
    REMOTE_DATA_SESSION_ENV,
    resolveDeployDriver,
    resolveProjectTarget,
    resolveSchemaDirectory,
    targetRunsOwnDevServer,
} from "@lunora/config";
import type { RemotePlan, WithheldBinding } from "@lunora/config/cloudflare";
import { findWranglerFile, materializeDevWranglerConfig, materializeServiceDevConfigs, readWranglerJsonc, toRemotePlan } from "@lunora/config/cloudflare";

import { servesDevInProcess } from "../../util/deploy-target-resolve";
import { detectPackageManager, execArgsFor, runScriptCommand, toolchainExecArgs } from "../../util/detect-package-manager";
import { findAvailablePort } from "../../util/free-port";
import { hasIpv6Loopback } from "../../util/loopback";
import type { SpawnDescriptor } from "../../util/spawn";
import type { DevFlavor } from "./lifecycle";
import { codegenRequested, detectDevFlavor, viteDevCommand, withViteChildEnv } from "./lifecycle";
import { planNodeDevServer } from "./node-dev-server";
import { planOwnDevServer } from "./own-dev-server";
import type { RemoteDataSession } from "./remote-data";
import { startRemoteDataSession } from "./remote-data";
import type { DevCommandOptions, DevCommandPlan } from "./types";

/**
 * The dev-only wrangler config the `framework-worker` sidecar runs (`wrangler dev
 * -c wrangler.dev.jsonc`). Committed in the SvelteKit / Nuxt templates: its
 * `main` is the Lunora-only `lunora/server.ts` worker (`.build()`, exporting
 * `ShardDO`), and its `dev.port` pins the sidecar port the framework front end
 * proxies to (SvelteKit) or the client points at (Nuxt). Kept separate from the
 * deploy `wrangler.jsonc` (whose `main` is the framework adapter's built output,
 * which doesn't exist in dev).
 */
const DEV_WRANGLER_CONFIG = "wrangler.dev.jsonc";

/** Default port the embedded studio server listens on (the URL you open). */
const DEFAULT_STUDIO_PORT = 6173;

/** Default port `wrangler dev` serves the worker on. */
const DEFAULT_WORKER_PORT = 8787;

/** Default port Vite serves on — the state record carries the real resolved URL. */
const DEFAULT_VITE_PORT = 5173;

const noopCleanup = (): void => {};

/** A synchronous teardown for a session: the mirror is removed before `close` first awaits (see `startRemoteDataSession`). */
const closeSession =
    (session: RemoteDataSession): (() => void) =>
    () => {
        // eslint-disable-next-line @typescript-eslint/no-floating-promises -- teardown is synchronous by contract; the proxy close and the mirror removal finish on their own
        session.close();
    };

/**
 * Throw (after removing the config copy) when wrangler, given no `--env`, would take the shell's CLOUDFLARE_ENV instead
 * of the top level the copy edited: that environment's vars do not inherit the proxy vars written at the top level, so
 * the shards would read and write local rows with no sign of it.
 */
const refuseShellEnvironment = (session: RemoteDataSession, copy: { cleanup: () => void; environment?: string }): void => {
    const shellEnvironment = activeWranglerEnvironment();

    if (copy.environment === undefined && shellEnvironment !== undefined && shellEnvironment !== session.environment) {
        copy.cleanup();

        throw new Error(
            `--remote-data ${session.environment} runs the top level of the wrangler config, which declares no env.${session.environment}, but CLOUDFLARE_ENV=${shellEnvironment} would make wrangler run env.${shellEnvironment} instead; unset CLOUDFLARE_ENV`,
        );
    }
};

/**
 * Resolve remote-binding mode into the extra `wrangler dev` args + a banner
 * summary. When `--remote`/`LUNORA_REMOTE` is set we materialize a temp wrangler
 * config with `"remote": true` on each D1/KV/R2 binding (Durable Object shards
 * stay local) and point `wrangler dev --config` at it, so the local worker reads
 * and writes the **deployed** resources. When disabled, or when there's nothing
 * to remote, dev runs fully local — on a temp copy without the `ai` binding when
 * wrangler has no Cloudflare login, since that binding's remote proxy session
 * would otherwise stop `wrangler dev` from booting.
 */
const resolveRemotePlan = (options: DevCommandOptions, cwd: string): { args: string[]; plan: RemotePlan } => {
    const session = options.remoteDataSession;

    // `--local` starts wrangler with no remote proxy session, so the `ai` binding
    // can't take the session down and no temp config is needed.
    if (!options.remote && options.local === true && session === undefined) {
        return { args: [], plan: { bindings: [], cleanup: noopCleanup, enabled: false, withheld: [] } };
    }

    // `--remote-data` implies `--remote`: shard rows from the deployed shard beside `.global()` rows from a local D1
    // would be a view of the data that exists nowhere.
    const remote = options.remote === true || session !== undefined;
    const materialize = options.materializeDev ?? materializeDevWranglerConfig;
    const plan = toRemotePlan(
        materialize({ projectRoot: cwd, remote, ...(session === undefined ? {} : { environment: session.environment, vars: session.vars }) }),
        remote,
    );
    // The environment's own bindings, not the top level's, which may be another deployment's resources.
    const configArgs = [
        ...(plan.configPath === undefined ? [] : ["--config", plan.configPath]),
        ...(plan.environment === undefined ? [] : ["--env", plan.environment]),
    ];

    if (session === undefined) {
        return { args: configArgs, plan };
    }

    // The proxy vars reach the worker only through the temp config. Without one the shards would follow nothing and
    // write locally, and a `postcodegen` hook that writes the config later runs after this plan, too late to carry them.
    if (plan.configPath === undefined) {
        plan.cleanup();

        throw new Error(
            `--remote-data ${session.environment} needs a wrangler config before \`lunora dev\` starts (${plan.reason ?? "no temp config was written"}); run \`lunora codegen\` first`,
        );
    }

    refuseShellEnvironment(session, plan);

    return {
        // The mirror persists apart from `.wrangler/state`, so local dev data is neither read nor overwritten by it.
        args: [...configArgs, "--persist-to", session.persistDirectory],
        plan: {
            ...plan,
            cleanup: () => {
                plan.cleanup();
                closeSession(session)();
            },
        },
    };
};

/**
 * One `--config` per `lunora.config` service (plan 457), so a `wrangler dev`
 * runs the sibling Workers in the same session and the app's `services[]`
 * bindings resolve to them locally. Two keys bound to one Worker add it once.
 * A declaration codegen rejects adds nothing; codegen reports it.
 *
 * A service with a custom build runs from a copy of its config whose
 * `build.cwd` is absolute — the session's cwd is the app's folder, which is
 * where wrangler would otherwise run the service's `build.command` (see
 * `materializeServiceDevConfigs`). `cleanup` unlinks those copies.
 */
const planServiceConfigs = (options: DevCommandOptions, cwd: string): { args: string[]; cleanup: () => void; withheld: WithheldBinding[] } => {
    const paths = [...new Set(readDevServiceBindings(cwd, resolveSchemaDirectory(cwd)).services.map((service) => service.wranglerPath))];
    const { cleanup, configPaths, withheld } = (options.materializeServiceConfigs ?? materializeServiceDevConfigs)(paths, { projectRoot: cwd });

    return { args: configPaths.flatMap((path) => ["--config", path]), cleanup, withheld };
};

/**
 * The wrangler flavor's {@link planServiceConfigs} args. wrangler treats the
 * first `--config` as the primary Worker, so the app's own config leads when no
 * remote temp config already does.
 */
const resolveServiceArgs = (cwd: string, services: ReadonlyArray<string>, remoteArgs: ReadonlyArray<string>): string[] => {
    const primary = findWranglerFile(cwd);

    if (services.length === 0 || primary === undefined) {
        return [];
    }

    return [...(remoteArgs.length > 0 ? [] : ["--config", primary]), ...services];
};

/**
 * `--local` when asked for: wrangler then starts no remote proxy session, so a
 * binding with no local mode (`ai`) — in the app or in any service sharing the
 * session — cannot take the whole session down in a shell with no Cloudflare
 * credentials. That binding then fails when called instead.
 */
const localArgs = (options: DevCommandOptions): string[] => (options.local === true ? ["--local"] : []);

/** Read `dev.ip` from one wrangler config file, or `undefined` when unset / the file doesn't parse. */
const readDevIp = (wranglerPath: string): unknown => readWranglerJsonc<{ dev?: { ip?: unknown } }>(wranglerPath).parsed?.dev?.ip;

/**
 * Extra `wrangler dev` args that pin the worker to the IPv4 loopback
 * (`--ip 127.0.0.1`) when the host has no IPv6 loopback (`::1`) — without which
 * `workerd`'s default `[::1]` bind aborts on startup with `Cannot assign
 * requested address`. Returns nothing (leaving wrangler's default) when the host
 * has `::1`, or when the wrangler config the `wrangler dev` process actually
 * runs with already pins `dev.ip` — an explicit user choice always wins over
 * the auto-detection.
 *
 * `sidecarConfigFile`, when given, names the config `wrangler dev` is actually
 * invoked with (e.g. the `framework-worker` flavor's sidecar runs `--config
 * wrangler.dev.jsonc`, not the project's default `wrangler.jsonc`) — it is
 * checked FIRST, since that's the file whose `dev.ip` the spawned process
 * would honor. The project's default wrangler config is still checked after
 * (a `dev.ip` pinned there is a reasonable project-wide default), but a
 * `dev.ip` in the wrong file must never suppress the flag the sidecar actually
 * needs.
 */
const resolveLoopbackArgs = (cwd: string, hasLoopback: () => boolean, sidecarConfigFile?: string): string[] => {
    if (sidecarConfigFile !== undefined) {
        const sidecarConfigPath = join(cwd, sidecarConfigFile);

        if (existsSync(sidecarConfigPath) && readDevIp(sidecarConfigPath) !== undefined) {
            return [];
        }
    }

    const wranglerPath = findWranglerFile(cwd);

    if (wranglerPath !== undefined && readDevIp(wranglerPath) !== undefined) {
        return [];
    }

    return hasLoopback() ? [] : ["--ip", "127.0.0.1"];
};

/** Hosts a `.dev.vars` origin can name that resolve to this machine. */
const LOOPBACK_ORIGIN_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "::1", "[::1]", "localhost"]);

/**
 * `.dev.vars` keys whose value is a loopback origin on `port` — i.e. the keys
 * that pin the project to the worker serving there. `AUTH_URL`,
 * `BETTER_AUTH_URL` and the templates' app-origin vars are all written as
 * `http://localhost:8787` by the scaffolds.
 */
const devVariablesPinningPort = (cwd: string, port: number): string[] => {
    let values: Record<string, string> | undefined;

    try {
        values = readDevVariablesRecord(join(cwd, DEV_VARS_FILE));
    } catch {
        // Unreadable `.dev.vars` — nothing is pinned.
        return [];
    }

    const pinned: string[] = [];

    for (const [key, value] of Object.entries(values ?? {})) {
        let parsed: URL;

        try {
            parsed = new URL(value);
        } catch {
            continue;
        }

        if (LOOPBACK_ORIGIN_HOSTS.has(parsed.hostname) && parsed.port === String(port)) {
            pinned.push(key);
        }
    }

    return pinned;
};

/**
 * Resolve the port `wrangler dev` binds, so Lunora knows the worker origin up
 * front (the studio proxies to it). Precedence — an explicit choice always wins:
 *
 * 1. `--worker-port` on the CLI (`options.workerPort`).
 * 2. `dev.port` pinned in the project's wrangler config.
 * 3. The first free port at/above 8787.
 *
 * Step 3 restores the free-port fallback that a fixed port would otherwise
 * disable: `wrangler dev` only auto-probes for an open port when none is passed,
 * so without this two projects both defaulting to 8787 would collide (the second
 * crashing with `EADDRINUSE`) instead of the second one landing on 8788.
 *
 * That fallback is silent, though, and a project whose `.dev.vars` names
 * `http://localhost:8787` has committed to that port: OAuth callbacks and the
 * client's own origin are registered against it, and a worker on 8788 answers
 * none of them. Refuse rather than drift, naming the keys that disagree —
 * `--worker-port` is the escape when the operator means it. Projects that pin
 * nothing keep the silent fallback, which is the case it was added for.
 */
const resolveWorkerPort = async (options: DevCommandOptions, cwd: string): Promise<number> => {
    if (options.workerPort !== undefined) {
        return options.workerPort;
    }

    const wranglerPath = findWranglerFile(cwd);

    if (wranglerPath !== undefined) {
        const { parsed } = readWranglerJsonc<{ dev?: { port?: unknown } }>(wranglerPath);

        if (typeof parsed?.dev?.port === "number") {
            return parsed.dev.port;
        }
    }

    const port = await (options.findFreePort ?? findAvailablePort)(DEFAULT_WORKER_PORT);

    if (port === DEFAULT_WORKER_PORT) {
        return port;
    }

    const pinned = devVariablesPinningPort(cwd, DEFAULT_WORKER_PORT);

    if (pinned.length > 0) {
        throw new Error(
            `port ${String(DEFAULT_WORKER_PORT)} is in use, but ${DEV_VARS_FILE} pins the worker origin to it (${pinned.join(", ")}). ` +
                `Serving on ${String(port)} would leave those URLs pointing at nothing. Stop whatever holds ${String(DEFAULT_WORKER_PORT)}, ` +
                `or run \`lunora dev --worker-port ${String(port)}\` and update those values to match.`,
        );
    }

    return port;
};

/**
 * Resolve the port `wrangler dev` exposes its devtools inspector on. Precedence
 * mirrors {@link resolveWorkerPort} — an explicit choice always wins:
 *
 * 1. `--inspector-port` on the CLI (`options.inspectorPort`).
 * 2. `dev.inspector_port` pinned in the project's wrangler config.
 * 3. `undefined` — no `--inspector-port` reaches wrangler, which keeps its own default: 9229, probing upward while that is taken.
 *
 * Step 3 is deliberately NOT the free-port probe the worker port falls back to.
 * Wrangler already walks upward on its own, and pinning a port from here would
 * claim one nothing asked for. The walk is what makes this worth configuring at
 * all: in a repo where other `wrangler dev` processes pin 9230+ in their own dev
 * scripts, an unpinned inspector climbs into one of THEIR ports and kills a
 * worker that named the port in its config — so the fix is to make pinning
 * possible, not to start pinning by default.
 */
const resolveInspectorPort = (options: DevCommandOptions, cwd: string): number | undefined => {
    if (options.inspectorPort !== undefined) {
        return options.inspectorPort;
    }

    const wranglerPath = findWranglerFile(cwd);

    if (wranglerPath === undefined) {
        return undefined;
    }

    const { parsed } = readWranglerJsonc<{ dev?: { inspector_port?: unknown } }>(wranglerPath);
    const pinned = parsed?.dev?.inspector_port;

    return typeof pinned === "number" ? pinned : undefined;
};

/**
 * The `--remote-data` half of the framework-worker sidecar, which owns the shards there: a temp copy of
 * `wrangler.dev.jsonc` carrying the session vars and the environment's D1 / KV / R2 bindings from `wrangler.jsonc`, with
 * remote bindings on (the same rule as the wrangler flavor), and the mirror persisted apart from `.wrangler/state`.
 * Throws when no copy can be written, since the sidecar would otherwise serve local rows under a session that names a
 * deployed environment.
 */
const planSidecarRemoteData = (
    options: DevCommandOptions,
    cwd: string,
    session: RemoteDataSession,
): { args: string[]; bindings: string[]; cleanup: () => void; configPath: string; withheld: WithheldBinding[] } => {
    const materialize = options.materializeDev ?? materializeDevWranglerConfig;
    const result = materialize({
        environment: session.environment,
        projectRoot: cwd,
        remote: true,
        // The committed config mirrors the top level's D1 / KV / R2 bindings; the session's environment may bind others.
        resourcesFrom: findWranglerFile(cwd) ?? join(cwd, "wrangler.jsonc"),
        vars: session.vars,
        wranglerPath: join(cwd, DEV_WRANGLER_CONFIG),
    });

    if (result.configPath === undefined) {
        throw new Error(`--remote-data could not prepare the worker sidecar's config: ${result.reason ?? `${DEV_WRANGLER_CONFIG} could not be copied`}`);
    }

    refuseShellEnvironment(session, result);

    return {
        // As the wrangler flavor: the environment's own bindings, not the top level's, which may be another deployment's.
        args: ["--persist-to", session.persistDirectory, ...(result.environment === undefined ? [] : ["--env", result.environment])],
        bindings: toRemotePlan(result, true).bindings,
        cleanup: result.cleanup,
        configPath: result.configPath,
        withheld: result.withheld,
    };
};

/** Merge the session variable into a child's optional `env`. */
const withSessionEnv = (base: { env?: Record<string, string> }, session: Record<string, string>): { env?: Record<string, string> } =>
    Object.keys(session).length === 0 ? base : { env: { ...base.env, ...session } };

/**
 * What a `--remote-data` session tells the framework dev server: the facts its studio banner shows and, when that
 * server runs the shard worker itself (the vite flavor), the worker vars and mirror directory.
 */
const remoteDataChildEnv = (session: RemoteDataSession | undefined, runsWorker: boolean): Record<string, string> => {
    if (session === undefined) {
        return {};
    }

    const facts = {
        environment: session.environment,
        origin: session.origin,
        writable: session.writes,
        ...(runsWorker ? { worker: { ackUrl: session.ackUrl, persistDirectory: session.persistDirectory, vars: session.vars } } : {}),
    };

    return { [REMOTE_DATA_SESSION_ENV]: JSON.stringify(facts) };
};

/**
 * The plan's `--remote-data` half on the Vite flavors. Only where the dev server wires the shard worker itself does the
 * session wait for its confirmation: a dependency on `@lunora/vite` does not prove that `lunora()` runs.
 */
const remoteDataPlan = (
    session: RemoteDataSession | undefined,
    flavor: "framework-worker" | "vite",
): Pick<DevCommandPlan, "awaitRemoteDataAck" | "remoteData"> => {
    if (session === undefined) {
        return {};
    }

    return {
        ...(flavor === "vite" ? { awaitRemoteDataAck: session.waitForAck } : {}),
        remoteData: { environment: session.environment, origin: session.origin, writable: session.writes },
    };
};

/**
 * The `framework-worker` flavor's `wrangler dev` sidecar, run from the
 * committed `wrangler.dev.jsonc`.
 */
const planWorkerSidecar = (
    options: DevCommandOptions,
    cwd: string,
    manager: ReturnType<typeof detectPackageManager>,
): { bindings: string[]; cleanup: () => void; sidecar: SpawnDescriptor & { tag: string }; withheld: WithheldBinding[] } => {
    // The sidecar runs `--config wrangler.dev.jsonc`, not the deploy
    // `wrangler.jsonc` — check its own `dev.ip` first.
    const loopbackArgs = resolveLoopbackArgs(cwd, options.hasIpv6Loopback ?? hasIpv6Loopback, DEV_WRANGLER_CONFIG);
    // The toolchain is the target's, not always wrangler's. `options.target` is
    // the resolved target when `runDevCommand` plans; the config's otherwise,
    // for a direct caller.
    const driver = resolveDeployDriver(options.target ?? resolveProjectTarget(cwd));

    // `runDevCommand` refuses a toolchain-less target before planning, so this
    // only guards a direct caller — and must not fall back to a bare `wrangler`.
    if (driver.toolchain === undefined) {
        throw new Error(`deploy target "${driver.id}" has no dev server to run the worker sidecar`);
    }

    // The sidecar's worker hosts the actions, so it runs the services beside it;
    // reconcile writes their bindings into `wrangler.dev.jsonc`.
    // The mirror's copy first: it is the half that refuses to plan, and a refusal after the services' copies were written
    // would leave those in the project.
    const mirror = options.remoteDataSession === undefined ? undefined : planSidecarRemoteData(options, cwd, options.remoteDataSession);
    let services: ReturnType<typeof planServiceConfigs>;

    try {
        services = planServiceConfigs(options, cwd);
    } catch (error) {
        mirror?.cleanup();

        throw error;
    }

    const devCommand = driver.toolchain.dev({
        configPath: mirror?.configPath ?? DEV_WRANGLER_CONFIG,
        extraArgs: [...loopbackArgs, ...localArgs(options), "--var", "WORKER_ENV:development", ...services.args, ...(mirror?.args ?? [])],
    });
    const exec = toolchainExecArgs(manager, devCommand);

    return {
        bindings: mirror?.bindings ?? [],
        cleanup: () => {
            services.cleanup();
            mirror?.cleanup();
        },
        sidecar: { args: exec.args, command: exec.command, cwd, tag: "worker" },
        withheld: [...services.withheld, ...(mirror?.withheld ?? [])],
    };
};

/**
 * The vite / framework-worker flavors spawn no `wrangler dev` of their own (or
 * only the sidecar), so a flag meant for it is named back with where its knob
 * lives instead of being accepted and dropped.
 */
const warnWranglerOnlyFlags = (options: DevCommandOptions, flavor: "framework-worker" | "vite"): void => {
    if (options.worker === false) {
        options.logger.warn(
            `--no-worker does not apply to the ${flavor} flavor: Vite owns the worker, codegen and studio in-process. Run your framework's dev script instead.`,
        );
    }

    // `--inspector-port` is a `wrangler dev` flag and this branch spawns no
    // `wrangler dev` of its own, so say where the knob actually lives rather
    // than accepting the flag and dropping it.
    if (options.inspectorPort !== undefined) {
        options.logger.warn(
            flavor === "framework-worker"
                ? `--inspector-port does not apply to the ${flavor} flavor: pin \`dev.inspector_port\` in ${DEV_WRANGLER_CONFIG} — that is the config the worker sidecar runs.`
                : `--inspector-port does not apply to the ${flavor} flavor: Vite owns the worker. Pin it in vite.config — \`lunora({ cloudflare: { inspectorPort: ${String(options.inspectorPort)} } })\`.`,
        );
    }

    if (options.local === true && flavor === "vite") {
        options.logger.warn(
            "--local does not apply to the vite flavor: Vite owns the worker. Turn remote bindings off in vite.config — `lunora({ cloudflare: { remoteBindings: false } })`.",
        );
    }
};

/**
 * Plan `lunora dev`. Wrangler flavor: the worker runs via `wrangler dev` and
 * nothing else as a child process. Vite flavor (`@lunora/vite` declared): the
 * plugin already runs the worker inside the Vite dev server, so the one child
 * is the project's own dev script (`vite dev`, `astro dev`, …) and every CLI
 * sibling is disabled. Pure + synchronous so it's unit-testable.
 */
const planDevCommand = (options: DevCommandOptions): DevCommandPlan => {
    const cwd = options.cwd ?? process.cwd();
    const manager = detectPackageManager(cwd);
    const flavor = options.flavor ?? detectDevFlavor(cwd);

    if (flavor === "vite" || flavor === "framework-worker") {
        // `@lunora/vite` already runs the worker + studio + codegen (and remote
        // bindings, dev vars, container logs) inside the Vite dev server — the
        // CLI's own siblings would duplicate them, so they're all disabled and
        // the primary child is the project's own dev server. Remote mode is
        // forwarded as env (`LUNORA_REMOTE=1`) for the plugin's remote-bindings
        // handling; no temp wrangler config is materialized here. The Vite
        // plugin writes the authoritative `.lunora/dev.json` (real resolved URL
        // + Vite's PID) once the server listens; `workerOrigin` is only the
        // pre-listen default.
        const exec = viteDevCommand(cwd);

        // The `framework-worker` flavor (SvelteKit / Nuxt) adds a `wrangler dev`
        // sidecar that owns the real `ShardDO`, run from the committed
        // `wrangler.dev.jsonc` (its `dev.port` pins the port). On a host without
        // IPv6 loopback, prepend `--ip 127.0.0.1` so workerd doesn't abort
        // binding its default `[::1]`. `--var WORKER_ENV:development` streams the
        // sidecar's RPC dispatch summaries to the terminal (mirrors the wrangler
        // flavor). One-shot codegen runs in `runDevCommand` before the sidecar
        // spawns, so `lunora/server.ts`'s `_generated` imports resolve.
        const worker = flavor === "framework-worker" ? planWorkerSidecar(options, cwd, manager) : undefined;
        const sidecar = worker?.sidecar;
        const session = options.remoteDataSession;

        warnWranglerOnlyFlags(options, flavor);

        return {
            runsCodegenWatch: false,
            flavor,
            ipv4LoopbackForced: false,
            remote: {
                // The sidecar's deployed bindings: the actions it runs can write them directly.
                bindings: worker?.bindings ?? [],
                // The session's proxy and mirror live in this process, whichever child runs the shards.
                cleanup: session === undefined ? noopCleanup : closeSession(session),
                enabled: options.remote === true || session !== undefined,
                withheld: worker?.withheld ?? [],
            },
            ...remoteDataPlan(session, flavor),
            ...(worker ? { serviceConfigCleanup: worker.cleanup } : {}),
            ...(sidecar ? { sidecar } : {}),
            studioEnabled: false,
            studioPort: options.port ?? DEFAULT_STUDIO_PORT,
            // Always true here. On these flavors the child is the FRAMEWORK dev
            // server (Vite runs the worker, codegen and studio in-process), not
            // the standalone `wrangler dev` this command owns — so there is
            // nothing for `--no-worker` to hand to an external runner, and
            // honouring it would park the process having started nothing.
            workerEnabled: true,
            workerOrigin: `http://localhost:${String(DEFAULT_VITE_PORT)}`,
            workerPort: DEFAULT_VITE_PORT,
            wrangler: {
                args: exec.args,
                command: exec.command,
                cwd,
                ...withSessionEnv(withViteChildEnv(options), remoteDataChildEnv(session, flavor === "vite")),
                tag: "vite",
            },
        };
    }

    // In a meta-framework project WITHOUT `@lunora/vite` (wrangler flavor, so
    // the vite branch above didn't take it) the worker still runs inside the
    // framework's dev server, so `lunora dev` (wrangler-only) gives just the
    // worker — no frontend, no HMR. Surface a one-line redirect hint; the
    // wrangler spawn still runs regardless (this is a hint, not a redirect).
    const detection = detectFramework(cwd);
    const frameworkHint =
        detection.framework === "none"
            ? undefined
            : `this project uses ${detection.framework} — the worker runs inside Vite there. run \`${runScriptCommand(manager, "dev")}\` for the full app (frontend + HMR); \`lunora dev\` starts only the worker.`;
    const workerPort = options.workerPort ?? DEFAULT_WORKER_PORT;
    const remote = resolveRemotePlan(options, cwd);
    // `--var WORKER_ENV:development` flags the worker as a dev deployment so the
    // runtime streams every RPC dispatch summary to the terminal by default
    // (`@lunora/do`'s `isDevEnvironment`). `wrangler dev` only — never `deploy` —
    // so it can't leak into production; a `WORKER_ENV` in wrangler config / a
    // `--var` the user passes still wins. Mirrors the Vite plugin's injection.
    // `--config <temp>` (when remote) points wrangler at a config whose D1/KV/R2
    // bindings carry `"remote": true`.
    // On a host without IPv6 loopback, prepend `--ip 127.0.0.1` so workerd doesn't
    // abort trying to bind its default `[::1]` (see resolveLoopbackArgs).
    const loopbackArgs = resolveLoopbackArgs(cwd, options.hasIpv6Loopback ?? hasIpv6Loopback);
    // Only when something actually asked for a port. Passing wrangler's own
    // default here would pin 9229 for every project — including the ones relying
    // on wrangler walking off it — which is the opposite of what #689 needs.
    const inspectorArgs = options.inspectorPort === undefined ? [] : ["--inspector-port", String(options.inspectorPort)];
    const services = planServiceConfigs(options, cwd);
    const exec = execArgsFor(manager, "wrangler", [
        "dev",
        "--port",
        String(workerPort),
        ...inspectorArgs,
        ...loopbackArgs,
        ...localArgs(options),
        "--var",
        "WORKER_ENV:development",
        ...remote.args,
        ...resolveServiceArgs(cwd, services.args, remote.args),
    ]);

    return {
        runsCodegenWatch: codegenRequested(options),
        flavor,
        frameworkHint,
        ipv4LoopbackForced: loopbackArgs.length > 0,
        remote: { ...remote.plan, withheld: [...remote.plan.withheld, ...services.withheld] },
        ...(options.remoteDataSession === undefined
            ? {}
            : {
                  remoteData: {
                      environment: options.remoteDataSession.environment,
                      origin: options.remoteDataSession.origin,
                      writable: options.remoteDataSession.writes,
                  },
              }),
        serviceConfigCleanup: services.cleanup,
        studioEnabled: options.studio !== false,
        studioPort: options.port ?? DEFAULT_STUDIO_PORT,
        workerEnabled: options.worker !== false,
        workerOrigin: `http://localhost:${String(workerPort)}`,
        workerPort,
        wrangler: { args: exec.args, command: exec.command, cwd, tag: "wrangler" },
    };
};

/**
 * Why this session cannot run `--remote-data`, or `undefined`. The flag needs this process to own the shard worker's
 * config and persistence: `wrangler dev` itself, the framework-worker sidecar, or `@lunora/vite`'s plugin inside the
 * framework dev server. Anything else is refused by name rather than ignored, since a session that silently ran
 * local would show data it did not read from the deployed environment.
 */
const remoteDataRefusal = (options: Pick<DevCommandOptions, "target" | "tunnel" | "worker">, flavor: DevFlavor, cwd: string): string | undefined => {
    if (options.target !== undefined && (targetRunsOwnDevServer(options.target) || servesDevInProcess(options.target))) {
        return `--remote-data needs a workerd session, and --target ${options.target} runs its own dev server`;
    }

    // The vite flavor's worker is configured by `@lunora/vite`'s remote-bindings plugin; `@lunora/rspack` has none.
    if (flavor === "vite" && !readProjectDependencyNames(cwd).has("@lunora/vite")) {
        return "--remote-data needs @lunora/vite to wire the worker inside the dev server; this project runs it through @lunora/rspack, which cannot yet";
    }

    if (flavor === "wrangler" && options.worker === false) {
        return "--remote-data needs the worker this command spawns; drop --no-worker";
    }

    if (options.tunnel !== undefined) {
        return "--remote-data cannot be combined with --tunnel: the tunnel would publish the deployed environment's rows";
    }

    return undefined;
};

/** Plan a `--remote-data` session: refuse what phase 1 cannot run, then start the proxy and plan around it. */
const planRemoteDataDev = async (options: DevCommandOptions & { cwd: string }, environment: string): Promise<DevCommandPlan> => {
    const flavor = options.flavor ?? detectDevFlavor(options.cwd);
    const refusal = remoteDataRefusal(options, flavor, options.cwd);

    if (refusal !== undefined) {
        throw new Error(refusal);
    }

    // As `buildDevPlan`: only the wrangler flavor pre-picks the ports its own `wrangler dev` argv carries.
    const workerPort = flavor === "wrangler" ? await resolveWorkerPort(options, options.cwd) : options.workerPort;
    const inspectorPort = flavor === "wrangler" ? resolveInspectorPort(options, options.cwd) : options.inspectorPort;
    const session = await (options.startRemoteData ?? startRemoteDataSession)({
        acceptLinked: options.remoteDataAccepted === true,
        cwd: options.cwd,
        environment,
        logger: options.logger,
        writes: options.remoteDataWrites === true,
    });

    try {
        return planDevCommand({ ...options, flavor, inspectorPort, remoteDataSession: session, workerPort });
    } catch (error) {
        await session.close();

        throw error;
    }
};

/**
 * Resolve the worker port (a free-port probe for the wrangler flavor, so the
 * origin stays deterministic without pinning a busy 8787) and build the dev
 * plan. Extracted from `runDevCommand` so its startup orchestration stays
 * legible — the async port resolution is the only reason planning isn't inline.
 */
const buildDevPlan = async (options: DevCommandOptions): Promise<DevCommandPlan> => {
    const cwd = options.cwd ?? process.cwd();

    if (options.remoteData !== undefined) {
        return planRemoteDataDev({ ...options, cwd }, options.remoteData);
    }

    // A host with its own dev server (celld) runs the standalone flavor
    // `resolveTargetFlavor` already picked, but none of the `wrangler dev`
    // planning below applies to it.
    if (options.target !== undefined && targetRunsOwnDevServer(options.target)) {
        return planOwnDevServer({
            cwd,
            driver: resolveDeployDriver(options.target),
            options,
            studioPort: options.port ?? DEFAULT_STUDIO_PORT,
            workerPort: await resolveWorkerPort(options, cwd),
        });
    }

    if (options.target !== undefined && servesDevInProcess(options.target)) {
        return planNodeDevServer({ cwd, options, studioPort: options.port ?? DEFAULT_STUDIO_PORT, workerPort: await resolveWorkerPort(options, cwd) });
    }

    const flavor = options.flavor ?? detectDevFlavor(cwd);
    // The vite flavor lets Vite resolve its own port; only the wrangler flavor
    // needs a pre-picked free port passed through as `--port`.
    const workerPort = flavor === "wrangler" ? await resolveWorkerPort(options, cwd) : options.workerPort;
    // Same split for the inspector: the other flavors get the flag back as a
    // warning (see `planDevCommand`), so the wrangler-config fallback is only
    // read where a `wrangler dev` argv exists to carry it.
    const inspectorPort = flavor === "wrangler" ? resolveInspectorPort(options, cwd) : options.inspectorPort;

    return planDevCommand({ ...options, cwd, flavor, inspectorPort, workerPort });
};

export { buildDevPlan, planDevCommand, remoteDataRefusal, resolveInspectorPort, resolveWorkerPort };
