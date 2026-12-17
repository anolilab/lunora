/**
 * Remote-binding dev for the Vite path (`vite dev`), mirroring `lunora dev`.
 *
 * When remote mode is on (the `--remote`-equivalent `LUNORA_REMOTE` env, or the
 * `remote` key in `lunora.config.*`), the worker `@cloudflare/vite-plugin` boots
 * should read/write the project's **deployed** D1/KV/R2/Vectorize/Queues/
 * Services/AI instead of empty local resources. We get there exactly like the
 * CLI: materialize a temp wrangler config with `"remote": true` injected on each
 * eligible binding (DO shards stay local) and point the cloudflare plugin's
 * `configPath` at it. All the decision + materialization logic is reused from
 * `@lunora/config` — this module only wires it into the Vite plugin lifecycle.
 *
 * Materialization and cleanup both live in the plugin lifecycle: the temp config
 * is written from the `config` hook — after Lunora has provisioned the bindings
 * the project's code implies — and disposed when Vite's dev server closes (the
 * `buildEnd`/`closeBundle` hooks), so it never leaks past the dev session.
 */
import type { RemoteDataSessionFacts } from "@lunora/config";
import {
    acknowledgeRemoteDataSession,
    describeRemoteDataSession,
    lunoraLine,
    readProjectRemotePreference,
    readRemoteDataSession,
    REMOTE_DATA_SESSION_ENV,
} from "@lunora/config";
import type { RemotePlan } from "@lunora/config/cloudflare";
import { describeWithheld, materializeDevWranglerConfig, resolveRemoteEnabled, toRemotePlan } from "@lunora/config/cloudflare";
import type { Plugin } from "vite";
import { loadEnv } from "vite";

import type { CloudflarePluginOptions } from "./types";

/** The cloudflare-plugin options Lunora sets: the temp config the worker runs, and where a `--remote-data` mirror persists. */
interface RemoteCloudflareOptions {
    configPath?: string;
    persistState?: boolean | { path: string };
    remoteBindings?: boolean;
}

/** Inputs to the Vite remote-binding decision — injectable so tests don't touch the env/fs. */
interface PlanViteRemoteOptions {
    /** Injection seam — defaults to the real confirmation sent to `lunora dev`. */
    acknowledge?: typeof acknowledgeRemoteDataSession;
    /** Injection seam — defaults to the real materializer. */
    materialize?: typeof materializeDevWranglerConfig;
    /** Project root containing `wrangler.jsonc` + the optional `lunora.config.*`. */
    projectRoot: string;
    /** Injection seam — defaults to the real `lunora.config.*` reader. */
    readPreference?: typeof readProjectRemotePreference;
    /** The raw `LUNORA_REMOTE_DATA_SESSION` value `lunora dev --remote-data` sets; defaults to the process env. */
    remoteDataSession?: string;
    /** The raw `LUNORA_REMOTE` env value; defaults to `process.env.LUNORA_REMOTE`. */
    remoteEnv?: string;
}

const noopCleanup = (): void => {};

/**
 * The `CLOUDFLARE_ENV` this module exported, so a later `config` pass can tell it from the developer's own. Module
 * state, not the plugin instance's: `process.env` outlives the instance, and a `vite.config` reload builds fresh ones.
 */
let exportedEnvironment: string | undefined;

/** The `lunora dev --remote-data` session this dev server was started under, or `undefined`. Throws on an unreadable one. */
const sessionOf = (options: PlanViteRemoteOptions): RemoteDataSessionFacts | undefined =>
    readRemoteDataSession(options.remoteDataSession ?? process.env[REMOTE_DATA_SESSION_ENV]);

/** The refusal when a `--remote-data` session cannot be wired into the worker this dev server runs. */
const unwiredSession = (session: RemoteDataSessionFacts, why: string): Error =>
    new Error(
        lunoraLine(
            `lunora dev --remote-data ${session.environment} cannot follow the deployed shards here: ${why}. Restart without --remote-data to run on local data.`,
        ),
    );

/**
 * Decide whether the Vite dev worker uses remote bindings and, if so,
 * materialize the temp config. Pure decision + a single fs write via the
 * injected materializer; returns a `cleanup` for the dev server's close hook.
 *
 * There is no `--remote` flag on the Vite path (Vite has no Lunora CLI flags),
 * so the precedence reduces to `LUNORA_REMOTE` env > `lunora.config.*` `remote`.
 *
 * Call this from a `config` hook, never at plugin-factory time — see
 * {@link remoteBindingsPlugin} for the two defects that timing caused.
 */
const planViteRemoteBindings = (options: PlanViteRemoteOptions): RemotePlan => {
    const readPreference = options.readPreference ?? readProjectRemotePreference;
    // `--remote-data` implies remote bindings, as on `lunora dev`: deployed shard rows beside local D1 rows would be a
    // view of the data that exists nowhere.
    const session = sessionOf(options);
    const worker = session?.worker;
    const enabled =
        worker !== undefined ||
        resolveRemoteEnabled({
            configPreference: readPreference(options.projectRoot),
            envValue: options.remoteEnv ?? process.env["LUNORA_REMOTE"],
        });

    if (!enabled) {
        return { bindings: [], cleanup: noopCleanup, enabled: false, withheld: [] };
    }

    const materialize = options.materialize ?? materializeDevWranglerConfig;

    return toRemotePlan(
        materialize({
            projectRoot: options.projectRoot,
            remote: true,
            ...(session === undefined || worker === undefined ? {} : { environment: session.environment, vars: worker.vars }),
        }),
        true,
    );
};

/**
 * Announce a `--remote-data` session, and refuse one whose worker this plugin cannot configure: the session's vars
 * ride the temp config, so a worker Lunora does not configure would serve local rows under a banner naming the
 * deployed environment. `options` is `undefined` on the BYO path (`cloudflare: false`).
 */
const admitSession = (session: RemoteDataSessionFacts | undefined, options: RemoteCloudflareOptions | undefined): void => {
    if (session === undefined) {
        return;
    }

    // eslint-disable-next-line no-console -- the dev server's logger isn't available in the `config` hook.
    console.warn(lunoraLine(`Data: ${describeRemoteDataSession(session)}`));

    if (session.worker === undefined) {
        return;
    }

    if (options === undefined) {
        throw unwiredSession(session, "this project adds @cloudflare/vite-plugin itself (`cloudflare: false`)");
    }

    if (typeof options.configPath === "string") {
        throw unwiredSession(session, `the Cloudflare plugin runs ${options.configPath} (\`cloudflare.configPath\`), which Lunora does not copy`);
    }

    // The Cloudflare plugin then ignores every `remote: true` the temp config carries, so D1 / KV / R2 stay local.
    if (options.remoteBindings === false) {
        throw unwiredSession(session, "the Cloudflare plugin runs with remote bindings off (`cloudflare.remoteBindings: false`)");
    }
};

/**
 * Persist a `--remote-data` mirror apart from `.wrangler/state`, so local dev data is neither read nor overwritten.
 * `unwired` says why the temp config carrying the session vars is not what the worker runs, which refuses the start.
 */
const persistSessionMirror = (session: RemoteDataSessionFacts | undefined, target: RemoteCloudflareOptions, unwired: string | undefined): void => {
    if (session?.worker === undefined) {
        return;
    }

    if (unwired !== undefined) {
        throw unwiredSession(session, unwired);
    }

    // eslint-disable-next-line no-param-reassign -- the Cloudflare plugin reads its options object lazily, after this hook
    target.persistState = { path: session.worker.persistDirectory };
};

/**
 * Make the Cloudflare plugin run the wrangler environment whose bindings carry the session (`env.<env>` when the config
 * declares it, else the top level): it reads `CLOUDFLARE_ENV` from `process.env` and `.env*` in its own `config` hook,
 * after this one. The top-level bindings may be another deployment's D1 and KV, so a mismatch refuses the start rather
 * than run the shards against one deployment and the actions against another. Returns the value it exported, if any.
 */
const followSessionEnvironment = (session: RemoteDataSessionFacts, plan: RemotePlan, ambient: string | undefined): string | undefined => {
    const selected = ambient === "" ? undefined : ambient;

    if (selected === plan.environment) {
        return undefined;
    }

    if (selected !== undefined) {
        const carried = plan.environment === undefined ? "the top-level bindings" : `env.${plan.environment}`;

        throw unwiredSession(session, `CLOUDFLARE_ENV selects "${selected}", but the session's vars and remote bindings are on ${carried}`);
    }

    process.env["CLOUDFLARE_ENV"] = plan.environment;

    return plan.environment;
};

/**
 * Wrap the cloudflare-plugin options so the dev worker loads the materialized
 * remote temp config (via `configPath`) when — and only when — remote mode is
 * on and a temp config was materialized. A `configPath` the caller already set
 * wins (their explicit choice).
 *
 * Pure decision only — the serve-vs-build gate lives in
 * {@link remoteBindingsPlugin}'s `config` hook, because the resolved Vite
 * `command` is unknown at plugin-factory time. An eager serve check there would
 * always read `command` as undefined and strip `configPath`.
 */
const withRemoteBindings = (options: CloudflarePluginOptions, plan: RemotePlan): CloudflarePluginOptions => {
    if (!plan.enabled || plan.configPath === undefined) {
        return options;
    }

    const existing = options as RemoteCloudflareOptions;

    // A user-supplied `configPath` is their explicit choice — never override it.
    if (typeof existing.configPath === "string") {
        return options;
    }

    return { ...options, configPath: plan.configPath };
};

/**
 * On the BYO path (`cloudflare: false`) Lunora has no options object to inject
 * into, so print the materialized path with what to do with it, rather than
 * leaving `LUNORA_REMOTE` looking like it took effect.
 */
const announceUnwired = (plan: RemotePlan): void => {
    if (!plan.enabled || plan.configPath === undefined) {
        return;
    }

    const flipped = plan.bindings.length > 0 ? ` (${plan.bindings.join(", ")})` : "";

    // eslint-disable-next-line no-console -- surface the degradation; the dev server's logger isn't available in the `config` hook.
    console.info(
        lunoraLine(
            `remote bindings${flipped} are materialized at ${plan.configPath} — this project adds @cloudflare/vite-plugin itself (\`cloudflare: false\`), so pass that path as its \`configPath\` to use them.`,
        ),
    );
};

/**
 * A `enforce: "pre"` plugin that materializes the remote temp wrangler config
 * and injects it into the cloudflare plugin's `configPath` — but only on a
 * `vite` serve, never a production build (so the deployed worker is never
 * affected) — then disposes the temp file when the dev server tears down.
 *
 * Both halves are deferred into the `config` hook, and each deferral closes a
 * defect of its own.
 *
 * The command check: at plugin-factory time Vite has not yet resolved `serve`
 * vs `build`, so it has to run here. An eager factory-time check always read
 * `command` as undefined and stripped `configPath`, so remote bindings never
 * activated on `vite dev` at all.
 *
 * The materialization: the temp config is a COPY of `wrangler.jsonc`, and
 * Lunora provisions the bindings the project's code implies from
 * `bindingsProvisionPlugin`'s own `config` hook — earlier in this same phase,
 * since both are `enforce: "pre"` and that plugin is registered first. (It is a
 * plugin of its own, registered unconditionally, precisely so this copy is not a
 * binding short whenever `validateWrangler` is off — `wranglerValidatorPlugin`
 * only validates, and is registered after this one.) Copying
 * the file at factory time therefore snapshotted it BEFORE that write, and the
 * dev worker booted against a config missing the binding Lunora had just added:
 * a `vite dev` that logged `inferred bindings → AI (Workers AI)`, passed
 * validation, and served a worker with no `env.AI`. That is the remote twin of
 * the local defect the reconcile's move into `config` fixed.
 *
 * The injection mutates the SAME options object handed to `cloudflare()` in
 * place — the cloudflare plugin reads `pluginConfig.configPath` lazily inside
 * its own `config` hook, which runs after this `enforce: "pre"` one, so the
 * injection takes effect.
 *
 * The disposer reads the CURRENT plan rather than a factory-time capture,
 * because no plan exists until `config` has run.
 *
 * When remote mode was requested but nothing materialized (no eligible binding,
 * no wrangler file, …), the plan's `reason` is logged so the degradation isn't
 * silent.
 *
 * `options` is `undefined` on the BYO path (`cloudflare: false`), where the
 * project constructs `cloudflare()` itself and Lunora has no options object to
 * inject into: the materialized path is printed with what to do with it, rather
 * than leaving `LUNORA_REMOTE` looking like it took effect.
 */
const remoteBindingsPlugin = (
    options: CloudflarePluginOptions | undefined,
    planOptions: PlanViteRemoteOptions,
    /** Told each plan as it is made, for a plugin that must know what this session withholds. */
    onPlan?: (plan: RemotePlan) => void,
): Plugin => {
    let plan: RemotePlan = { bindings: [], cleanup: noopCleanup, enabled: false, withheld: [] };
    /** The path THIS plugin injected, so a re-entrant `config` can tell it from a user-supplied one. */
    let injected: string | undefined;
    /** The `--remote-data` session whose vars and mirror the last `config` pass wired into the worker. */
    let wired: RemoteDataSessionFacts | undefined;

    const dispose = (): void => {
        plan.cleanup();
    };

    return {
        buildEnd: dispose,
        closeBundle: dispose,
        config(userConfig, env) {
            if (env.command !== "serve") {
                return;
            }

            // A no-op before the first materialization; it only bites when Vite
            // re-runs `config` on the same plugin instance, where replacing the
            // plan without disposing would orphan the previous temp file.
            plan.cleanup();
            wired = undefined;

            const supplied = options as RemoteCloudflareOptions | undefined;
            const session = sessionOf(planOptions);

            // Forget our OWN injection from a previous `config` pass before
            // deciding: on a re-entrant pass it is the temp file `plan.cleanup()`
            // just unlinked, not a path the user chose.
            if (injected !== undefined && supplied?.configPath === injected) {
                delete supplied.configPath;
            }

            if (exportedEnvironment !== undefined && process.env["CLOUDFLARE_ENV"] === exportedEnvironment) {
                delete process.env["CLOUDFLARE_ENV"];
            }

            exportedEnvironment = undefined;

            admitSession(session, supplied);

            // A user-supplied `configPath` runs their file: a copy of the project's
            // config would be written (and gitignored) for nothing, and withholds nothing.
            if (typeof supplied?.configPath === "string") {
                plan = { bindings: [], cleanup: noopCleanup, enabled: false, withheld: [] };
                onPlan?.(plan);

                return;
            }

            plan = planViteRemoteBindings(planOptions);

            /** Report what the plan withholds — only when its temp config is what the worker runs. */
            const report = (runs: boolean): void => {
                onPlan?.(runs ? plan : { ...plan, withheld: [] });

                for (const binding of runs ? plan.withheld : []) {
                    // eslint-disable-next-line no-console -- surface the withholding; the dev server's logger isn't available in the `config` hook.
                    console.warn(lunoraLine(describeWithheld(binding)));
                }
            };

            if (options === undefined) {
                // The project wires the printed path into its own plugin, so the plan is what it runs.
                report(true);
                announceUnwired(plan);

                return;
            }

            const target = options as RemoteCloudflareOptions;
            const merged = withRemoteBindings(options, plan) as RemoteCloudflareOptions;
            const injecting = merged.configPath !== undefined;

            report(injecting);

            persistSessionMirror(session, target, injecting ? undefined : (plan.reason ?? "no temp wrangler config was written"));
            wired = session?.worker === undefined ? undefined : session;

            if (wired !== undefined) {
                // Read as the Cloudflare plugin reads it: `process.env` first, then the mode's `.env*` files.
                const ambient = loadEnv(env.mode, userConfig.root ?? process.cwd(), "CLOUDFLARE_")["CLOUDFLARE_ENV"];

                exportedEnvironment = followSessionEnvironment(wired, plan, ambient);
            }

            if (injecting) {
                target.configPath = merged.configPath;
                injected = merged.configPath;

                // Only on our own injection: a user-supplied `configPath` runs their file, not the flipped copy.
                if (plan.bindings.length > 0) {
                    // eslint-disable-next-line no-console -- the dev server's logger isn't available in the `config` hook.
                    console.info(lunoraLine(`remote bindings: ${plan.bindings.join(", ")} → deployed resources`));
                }
            } else if (plan.enabled && plan.configPath === undefined && plan.reason !== undefined) {
                // eslint-disable-next-line no-console -- surface the silent degradation; the dev server's logger isn't available in the `config` hook.
                console.info(lunoraLine(`remote bindings requested but not applied: ${plan.reason}`));
            }
        },
        // Once every `config` hook has run, so the Cloudflare plugin has read the options this one set. Throwing here
        // stops the dev server, which is what `lunora dev` would otherwise do when the confirmation never comes.
        async configureServer() {
            if (wired !== undefined) {
                await (planOptions.acknowledge ?? acknowledgeRemoteDataSession)(wired);
            }
        },
        enforce: "pre",
        name: "lunora:remote-bindings",
    };
};

export type { PlanViteRemoteOptions };
export { planViteRemoteBindings, remoteBindingsPlugin, withRemoteBindings };
