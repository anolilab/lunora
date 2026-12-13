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

import { readProjectEnvOptional } from "@lunora/codegen";

import { findWranglerFile, readWranglerJsonc } from "./cloudflare/wrangler-path";
import { DEV_VARS_EXAMPLE_FILE, readDevVariableMarkers } from "./dev-variables-format";
import type { LocalWorkerEnvOptions } from "./local-worker-env";
import { activeScope } from "./local-worker-env";
import join from "./path";
import { isPlaceholderValue } from "./scaffold-dev-variables";

interface AppSecretDeclarations {
    /** Keys the example marks `# lunora:generate`: Lunora may mint a value, as for its own packages' keys. */
    generate: ReadonlySet<string>;
    /** Keys that may be empty on purpose, from `# lunora:optional` and `env.optional`, and are not also marked `generate`. */
    optional: ReadonlySet<string>;
    /** `secrets.required` of the active wrangler scope: names the Worker needs on its target. */
    required: string[];
}

/** The `secrets.required` names of the active wrangler scope, ignoring anything that is not a non-empty string. */
const wranglerRequiredSecrets = (projectRoot: string, environment: string | undefined): string[] => {
    const wranglerPath = findWranglerFile(projectRoot);

    if (wranglerPath === undefined) {
        return [];
    }

    let parsed: ReturnType<typeof readWranglerJsonc<LocalWorkerEnvOptions["config"]>>["parsed"];

    try {
        ({ parsed } = readWranglerJsonc<LocalWorkerEnvOptions["config"]>(wranglerPath));
    } catch {
        // A config that cannot be read is the validator's to report; the gate falls back to the package-derived keys.
        return [];
    }

    const { required } = activeScope(parsed, environment).secrets ?? {};

    return Array.isArray(required) ? required.filter((name): name is string => typeof name === "string" && name !== "") : [];
};

/** What the app declares about its secrets for `environment` (a wrangler environment name, or `undefined` for the top level). */
const readAppSecretDeclarations = (options: { environment?: string; projectRoot: string }): AppSecretDeclarations => {
    const examplePath = join(options.projectRoot, DEV_VARS_EXAMPLE_FILE);
    const markers = existsSync(examplePath)
        ? readDevVariableMarkers(readFileSync(examplePath, "utf8"))
        : { generate: new Set<string>(), optional: new Set<string>() };

    // A key marked both is one the app wants minted, so `generate` wins and `optional` only ever names keys left empty.
    const optional = [...markers.optional, ...readProjectEnvOptional(options.projectRoot)].filter((key) => !markers.generate.has(key));

    return {
        generate: markers.generate,
        optional: new Set(optional),
        required: wranglerRequiredSecrets(options.projectRoot, options.environment),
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
export { isUnfilledValue, readAppSecretDeclarations };
