/**
 * The secrets an app declares itself, as opposed to the ones Lunora derives from the packages it imports
 * ({@link ./package-secrets-registry}). Three declarations, each in the place that already owns that kind of fact:
 *
 * - `secrets.required` in the wrangler config: a name the Worker needs on its target. Wrangler's schema allows nothing else
 * under `secrets` (`additionalProperties: false`), so this is a list of names and cannot say anything more about them.
 * - `# lunora:optional` / `# lunora:generate` above a key in `.dev.vars.example` (see {@link readDevVariableMarkers}).
 * - `env.optional` in `lunora.config.*`, for an app that would rather keep the list out of the example file.
 *
 * Every command that decides what a deployment needs (`deploy`'s secrets gate, `env diff|push|doctor`, `doctor`) reads them
 * through here, so they cannot disagree about which keys count.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { readProjectEnvOptional } from "@lunora/codegen";

import { isSecretKeyName } from "../../../shared/secret-key";
import { findWranglerFile, readWranglerJsonc } from "./cloudflare/wrangler-path";
import { DEV_VARS_EXAMPLE_FILE, readDevVariableMarkers } from "./dev-variables-format";
import type { LocalWorkerEnvOptions } from "./local-worker-env";
import { activeScope } from "./local-worker-env";
import join from "./path";
import { isPlaceholderValue } from "./scaffold-dev-variables";

interface AppSecretDeclarations {
    /** Keys the example marks `# lunora:generate`: Lunora may mint a value, as for its own packages' keys. */
    generate: ReadonlySet<string>;
    /** Keys that may be empty on purpose, from `# lunora:optional` and `env.optional`, and are neither marked `generate` nor in `required`. */
    optional: ReadonlySet<string>;
    /** `secrets.required` of the active wrangler scope: names the Worker needs on its target. */
    required: string[];
    /** Names the active wrangler scope sets in `vars` to a usable value and that are not credentials: plain values, so absent from the secret list. */
    vars: ReadonlySet<string>;
}

/**
 * Whether a `vars` entry stands in for a secret-store entry. A credential never does, whatever it holds: `vars` sit in the config
 * in plain text, so a name like `LUNORA_ADMIN_TOKEN` there is a placeholder or a leak, and the gate must still ask for the real one.
 * A public setting (`AUTH_URL`) does, once it has a value: an empty string, an `<angle>` template or a placeholder such as `changeme`
 * is the unset state.
 */
const suppliesPlainValue = (name: string, value: unknown, credentials: ReadonlySet<string>): boolean => {
    if (credentials.has(name) || isSecretKeyName(name) || value === null || value === undefined) {
        return false;
    }

    return typeof value !== "string" || !isPlaceholderValue(value);
};

/**
 * Whether a generated copy records another environment than the one asked for. The Vite plugin writes `definedEnvironments` and, for a named
 * environment, `targetEnvironment`; a copy without that record is taken to be the right one. Without `--env` wrangler reads `CLOUDFLARE_ENV`.
 */
const isForAnotherEnvironment = (copy: string, environment: string | undefined): boolean => {
    const { parsed } = readWranglerJsonc<{ definedEnvironments?: unknown; targetEnvironment?: unknown }>(copy);
    const requested = environment ?? (process.env["CLOUDFLARE_ENV"] === "" ? undefined : process.env["CLOUDFLARE_ENV"]);

    return Array.isArray(parsed?.definedEnvironments) && (parsed.targetEnvironment ?? undefined) !== requested;
};

/**
 * The config wrangler deploys. A framework build leaves a redirect at `.wrangler/deploy/config.json` to the generated config it wrote,
 * and wrangler follows it, so the source config is not what a deploy ships: a `vars` entry added to the source after the build is not
 * in the Worker. With no readable redirect, the source is what it deploys. A copy built for another environment is stale, since wrangler
 * refuses to deploy it: the build still to come writes a new one from the source.
 */
const deployedWranglerPath = (projectRoot: string, wranglerPath: string, environment: string | undefined): { path: string; resolved: boolean } => {
    try {
        const redirect = join(projectRoot, ".wrangler", "deploy", "config.json");
        const { configPath } = readWranglerJsonc<{ configPath?: unknown }>(redirect).parsed ?? {};

        if (typeof configPath === "string") {
            const copy = resolve(projectRoot, ".wrangler", "deploy", configPath);

            if (existsSync(copy) && !isForAnotherEnvironment(copy, environment)) {
                return { path: copy, resolved: true };
            }
        }
    } catch {
        // No build has run, or the redirect cannot be read: wrangler deploys the source config.
    }

    return { path: wranglerPath, resolved: false };
};

/** The active scope of the config wrangler deploys; empty when there is none, or it cannot be read. */
const readDeployedScope = (projectRoot: string, environment: string | undefined): ReturnType<typeof activeScope> => {
    const wranglerPath = findWranglerFile(projectRoot);

    if (wranglerPath === undefined) {
        return {};
    }

    const deployed = deployedWranglerPath(projectRoot, wranglerPath, environment);
    let parsed: ReturnType<typeof readWranglerJsonc<LocalWorkerEnvOptions["config"]>>["parsed"];

    try {
        ({ parsed } = readWranglerJsonc<LocalWorkerEnvOptions["config"]>(deployed.path));
    } catch {
        // A config that cannot be read is the validator's to report; the gate falls back to the package-derived keys.
        return {};
    }

    // A generated copy is already resolved for the one environment it was built for: its top level is that environment's scope.
    return activeScope(parsed, deployed.resolved ? undefined : environment);
};

/** The names of the active scope's `send_email` bindings. */
const readSendEmailBindings = (projectRoot: string, environment: string | undefined): ReadonlySet<string> => {
    const { send_email: entries } = readDeployedScope(projectRoot, environment);
    const names = Array.isArray(entries) ? entries.map((entry: { name?: unknown } | null) => entry?.name) : [];

    return new Set(names.filter((name): name is string => typeof name === "string" && name !== ""));
};

/** What the active wrangler scope declares: the `secrets.required` names (non-empty strings only) and the names of its `vars`. */
const readWranglerScope = (projectRoot: string, environment: string | undefined, credentials: ReadonlySet<string>): { required: string[]; vars: string[] } => {
    const scope = readDeployedScope(projectRoot, environment);
    const { required } = scope.secrets ?? {};

    return {
        required: Array.isArray(required) ? required.filter((name): name is string => typeof name === "string" && name !== "") : [],
        vars: Object.entries(scope.vars ?? {})
            .filter(([name, value]) => suppliesPlainValue(name, value, credentials))
            .map(([name]) => name),
    };
};

/** The example's markers, none when the file is absent or cannot be read: a broken example is for the doctor to report, not for a deploy to die on. */
const readExampleMarkers = (projectRoot: string): ReturnType<typeof readDevVariableMarkers> => {
    try {
        return readDevVariableMarkers(readFileSync(join(projectRoot, DEV_VARS_EXAMPLE_FILE), "utf8"));
    } catch {
        return { generate: new Set<string>(), optional: new Set<string>() };
    }
};

/**
 * What the app declares about its secrets for `environment`, a wrangler environment name, or the top level when absent. The caller
 * passes the environment its command resolved (the `--env` flag, else `CLOUDFLARE_ENV`), so this never reads the variable itself:
 * a second reading could disagree with the one the command already acted on.
 *
 * `credentials` are the names the packages read as secrets, which a spelling cannot show (a renamed signing key): a `vars` entry
 * never supplies one of them.
 */
const readAppSecretDeclarations = (options: { credentials?: ReadonlySet<string>; environment?: string; projectRoot: string }): AppSecretDeclarations => {
    const markers = readExampleMarkers(options.projectRoot);
    const { required, vars } = readWranglerScope(options.projectRoot, options.environment, options.credentials ?? new Set<string>());
    // A key marked both is one the app wants minted, so `generate` wins. A name wrangler requires is never optional: wrangler
    // refuses a deploy that lacks it, so skipping it here would hide a failure the deploy then hits.
    const optional = [...markers.optional, ...readProjectEnvOptional(options.projectRoot)].filter(
        (key) => !markers.generate.has(key) && !required.includes(key),
    );

    return {
        generate: markers.generate,
        optional: new Set(optional),
        required,
        vars: new Set(vars),
    };
};

/**
 * Whether a value is still a fill-me-in placeholder. An optional key left empty is not one: that is its intended state, and
 * reporting it forever means a correct setup can never come out clean. A placeholder value on an optional key (`changeme`) is
 * still unfilled — the marker excuses an empty value, not a forgotten one.
 */
const isUnfilledValue = (key: string, value: string, optional: ReadonlySet<string>): boolean =>
    isPlaceholderValue(value) && !(optional.has(key) && value.trim() === "");

export type { AppSecretDeclarations };
export { isUnfilledValue, readAppSecretDeclarations, readSendEmailBindings };
