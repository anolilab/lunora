/**
 * Whether a Worker's `env` describes a development deployment.
 *
 * `lunora dev`, the Vite and Rspack plugins and celld set `WORKER_ENV=development`; an app may also carry
 * `CF_ENV`, `ENVIRONMENT` or `NODE_ENV`. Several packages gate development-only behaviour on this (mail
 * capture, the dev payment provider) and must agree on it, or one of them behaves like production while
 * another behaves like development in the same Worker.
 *
 * Like the sibling `shared/*` helpers this is inlined by each consumer's bundler, so keep it
 * dependency-free. A consumer must drop `outDir`/`rootDir` from its `tsconfig.json` (TS6059).
 */

/** The env vars that name the deployment's environment. */
const DEV_ENVIRONMENT_VARS: ReadonlyArray<string> = ["CF_ENV", "ENVIRONMENT", "NODE_ENV", "WORKER_ENV"];

/** Values that name a development environment. Anchored, so `production` or `staging` never match. */
const DEV_ENVIRONMENT_PATTERN: RegExp = /^(?:dev(?:elopment)?|local(?:host)?|test)$/iu;

/** The environment vars `env` sets to a non-empty string, as `[name, value]` pairs. */
const setEnvironmentValues = (env: unknown): Array<[name: string, value: string]> => {
    const record = (typeof env === "object" && env !== null ? env : {}) as Record<string, unknown>;

    return DEV_ENVIRONMENT_VARS.flatMap((name) => {
        const value = record[name];

        return typeof value === "string" && value !== "" ? [[name, value] as [string, string]] : [];
    });
};

/**
 * The first environment var that rules development out: one set to a value that is not a development
 * one. `undefined` when none does, which includes an `env` that sets none of them.
 */
const nonDevelopmentEnvironment = (env: unknown): [name: string, value: string] | undefined =>
    setEnvironmentValues(env).find(([, value]) => !DEV_ENVIRONMENT_PATTERN.test(value));

/**
 * At least one environment var is set, and every one that is set names development.
 *
 * `every`, not `some`: a production deploy that also carries a leftover `NODE_ENV=development` stays
 * production. An `env` that sets none of them is production too, so a missing var fails closed. An empty
 * value counts as unset, so a blank `.dev.vars` line does not turn development off.
 */
const isDevelopmentEnvironment = (env: unknown): boolean => {
    if (typeof env !== "object" || env === null) {
        return false;
    }

    let named = false;

    // A plain loop rather than the two helpers above: a shard asks this several times per request.
    for (const name of DEV_ENVIRONMENT_VARS) {
        const value = (env as Record<string, unknown>)[name];

        if (typeof value === "string" && value !== "") {
            if (!DEV_ENVIRONMENT_PATTERN.test(value)) {
                return false;
            }

            named = true;
        }
    }

    return named;
};

/**
 * Whether a dev-vars entry is a development marker: one of the variables {@link isDevelopmentEnvironment} reads
 * (`CF_ENV`, `ENVIRONMENT`, `NODE_ENV`, `WORKER_ENV`) naming a dev or test environment, matched exactly as it matches
 * it (the value is not trimmed, so a value that would rule development out at runtime is never mistaken for a marker).
 *
 * The tooling writes the marker to the dev-vars file the local worker reads, and that file is also what `lunora env push`
 * uploads. A marker on a deployed worker turns on development-only behaviour there (mail capture, the dev payment
 * provider, the local jurisdiction fallback), so nothing may ever push it.
 */
const isDevelopmentMarker = (key: string, value: string): boolean => DEV_ENVIRONMENT_VARS.includes(key) && DEV_ENVIRONMENT_PATTERN.test(value);

/**
 * Whether a dev-capture feature is on. An explicit `flagName` (`"1"`/`"true"` vs `"0"`/`"false"`) always wins;
 * unset, capture is on only when {@link isDevelopmentEnvironment} holds. Any other value (a typo, or the EMPTY
 * STRING wrangler supplies for a declared-but-unset var) is not an override: it warns and falls through to
 * environment detection rather than forcing capture off, which would send real provider mail from a dev box.
 */
const resolveCaptureFlag = (env: Readonly<Record<string, unknown>>, flagName: string, packageName: string): boolean => {
    const flag = env[flagName];

    if (typeof flag === "string") {
        const normalized = flag.toLowerCase();

        if (normalized === "1" || normalized === "true") {
            return true;
        }

        if (normalized === "0" || normalized === "false") {
            return false;
        }

        // eslint-disable-next-line no-console -- surface a likely-misconfigured flag rather than swallowing it
        console.warn(`${packageName}: unrecognized ${flagName} value "${flag}" — expected "1"/"true" or "0"/"false"; falling back to environment detection.`);
    }

    return isDevelopmentEnvironment(env);
};

export {
    DEV_ENVIRONMENT_PATTERN,
    DEV_ENVIRONMENT_VARS,
    isDevelopmentEnvironment,
    isDevelopmentMarker,
    nonDevelopmentEnvironment,
    resolveCaptureFlag,
    setEnvironmentValues,
};
