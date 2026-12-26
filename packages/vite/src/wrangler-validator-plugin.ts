import { spawnSync } from "node:child_process";
import { basename } from "node:path";

import type { DiscoveryCache } from "@lunora/config";
import { lunoraLine } from "@lunora/config";
import type { WranglerConfig } from "@lunora/config/cloudflare";
import { assertWranglerSatisfiesSchema, findWranglerFile, mergeWranglerEnvironment, readWranglerJsonc } from "@lunora/config/cloudflare";
import type { Plugin, ResolvedConfig } from "vite";
import { loadEnv } from "vite";

import { oncePerBuildSync } from "./build-session";
import cloudflareConfigPath from "./cloudflare-config-path";
import type { ResolvedLunoraPluginOptions } from "./types";

/** Mirrors the config-layer heuristic: a container image that is a local path. */
const isLocalImagePath = (image: string): boolean => image.startsWith("./") || image.startsWith("../") || image.startsWith("/") || image.includes("Dockerfile");

/**
 * Warn (never throw) when the project declares Dockerfile-built containers but
 * no Docker-compatible engine answers. The Cloudflare plugin builds and runs
 * containers during `vite dev`, so without Docker the dev server would die
 * later with an opaque engine error — surface the actionable hint up front.
 * Containers may also be deliberately disabled (`dev.enable_containers`), so
 * this must stay advisory.
 */
const probeDocker = (): boolean => {
    try {
        // eslint-disable-next-line sonarjs/no-os-command-from-path -- `docker` must resolve from PATH (Docker Desktop/Colima install locations vary); args are fixed and no shell is involved
        return spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0;
    } catch {
        return false;
    }
};

const warnWhenDockerMissing = (wranglerPath: string, environment: string | undefined, dockerAvailable: () => boolean = probeDocker): void => {
    const { parsed } = readWranglerJsonc<WranglerConfig>(wranglerPath);
    // The worker runs `env.<name>`'s containers, which are not inherited from the top level; an environment the
    // config does not declare falls back to the top level, as validation does.
    const containers = parsed === undefined ? [] : mergeWranglerEnvironment(parsed, environment).merged.containers;
    // A `durable_object`-scheduled container builds its named images, and one with a `dockerfile` is built locally.
    const needsDocker = (containers ?? []).some(
        (entry) =>
            (typeof entry?.image === "string" && isLocalImagePath(entry.image)) ||
            Object.values(entry?.images ?? {}).some((named) => typeof named?.dockerfile === "string"),
    );

    if (!needsDocker || dockerAvailable()) {
        return;
    }

    // eslint-disable-next-line no-console -- a one-time warning for the developer; this package takes no logger
    console.warn(
        lunoraLine(
            `${basename(wranglerPath)} declares containers built from a local Dockerfile, but no Docker-compatible engine is running. Start Docker (or Colima) before \`vite dev\`, or the container instances will fail to start.`,
        ),
    );
};

/**
 * Vite plugin that validates the project's `wrangler.jsonc` against the
 * bindings implied by `lunora/schema.ts`. Throws (Vite renders nicely) on
 * missing requirements during `configResolved`. Delegates the parsing /
 * validation logic to `@lunora/config` so the rules stay in lockstep with
 * the CLI (`lunora deploy`).
 *
 * Provisioning runs BEFORE this, in `bindingsProvisionPlugin`'s `config` hook,
 * which is the order `lunora dev` uses (infer → reconcile, no validation pass):
 * the bindings this check requires are the ones Lunora writes itself, so
 * validating first killed the dev server the first time a project declared a
 * `.global()` table or a container. That plugin is registered unconditionally and
 * ahead of this one — the write is not optional the way the check is, and it must
 * land in `config` to reach the worker at all (see its docblock).
 *
 * Skipped under `vite preview`, which resolves with `command: "serve"` and so
 * runs `apply: "serve"` plugins: previewing a built app must not probe Docker.
 *
 * `runsOnCelld` answers whether `vite dev` serves the worker on celld, which runs the project's own config.
 */
const wranglerValidatorPlugin = (options: ResolvedLunoraPluginOptions, discovery?: DiscoveryCache, runsOnCelld?: () => boolean): Plugin => {
    let isPreview = false;
    let isBuild = false;

    const validate = (config: ResolvedConfig): void => {
        // Shared with `@lunora/rspack` — same rules, same messages, only the
        // closing remedy differs.
        // `cloudflare({ configPath })` (or a BYO plugin's, named by `wranglerConfigPath`) is the config the
        // worker boots and builds from, so its bindings are the ones checked, with `.dev.vars` / `.env*` beside it.
        // A celld dev session boots the project's own config at its top level (`planCelldConfig`) and the Cloudflare
        // plugin is out of the dev server, so its `configPath` and `CLOUDFLARE_ENV` name nothing that runs.
        const onCelld = !isBuild && runsOnCelld?.() === true;
        const configPath = onCelld ? undefined : cloudflareConfigPath(options, config.root);
        const wranglerPath = configPath ?? findWranglerFile(options.projectRoot);
        // `loadEnv` reads `process.env` too, so this is the Cloudflare plugin's `CLOUDFLARE_ENV` either way.
        const modeEnvironment = loadEnv(config.mode, config.root, "CLOUDFLARE_")["CLOUDFLARE_ENV"];
        const environment = onCelld || modeEnvironment === "" ? undefined : modeEnvironment;

        assertWranglerSatisfiesSchema(
            {
                ...options,
                cache: discovery,
                celldDev: onCelld,
                configPath,
                includeLocalEnv: !isBuild,
                // `vite dev --mode <m>` can select the wrangler environment from `.env.<m>`, which the
                // Cloudflare plugin reads the same way; an empty value is no environment.
                localEnvironment: environment,
            },
            (message) => {
                // eslint-disable-next-line no-console -- runs in `configResolved`, before Vite's logger reaches plugins
                console.warn(message);
            },
            `Update ${basename(wranglerPath ?? "wrangler.jsonc")} and ${isBuild ? "rerun the build" : "restart the dev server"}.`,
        );

        if (wranglerPath !== undefined) {
            warnWhenDockerMissing(wranglerPath, environment);
        }
    };

    return {
        // `isPreview` is on the config-hook env only — never on the resolved config.
        config(_userConfig, env) {
            isPreview = env.isPreview === true;
            isBuild = env.command === "build";
        },
        // Once per `vite build`, not once per environment pass — see `oncePerBuild`.
        // Synchronous either way, so a refusal throws before any other plugin's hook runs on.
        configResolved(config) {
            if (isPreview) {
                return;
            }

            if (isBuild) {
                oncePerBuildSync(options, "validate-wrangler", () => {
                    validate(config);
                });

                return;
            }

            validate(config);
        },
        enforce: "pre",
        name: "lunora:wrangler-validator",
    };
};

// `warnWhenDockerMissing` is exported for tests (the docker probe is injectable there).
export { warnWhenDockerMissing, wranglerValidatorPlugin };
