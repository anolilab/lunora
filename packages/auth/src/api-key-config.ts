import type { BetterAuthOptions } from "better-auth";

/**
 * What the plugin's own options say about one configuration: where its keys are stored and
 * where on a request it reads them from. better-auth keeps the resolved options inside the
 * plugin's closures, so nothing else can read them back.
 */
interface ApiKeyConfigRecord {
    configId: string | undefined;
    /** A `customAPIKeyGetter` can read a key from anywhere on the request, so no header list covers it. */
    customKeyGetter: boolean;
    /** The plugin's `apiKeyHeaders`, as a list. */
    headers: string[];
    storage: "database" | "secondary-storage";
}

// A string, not a module-local `Symbol`: the `plugins` and `worker` entries are bundled
// separately, and the admin plane and the worker must find what the plugin factory wrote. Kept
// apart from the wrapper so neither pulls in `@better-auth/api-key`.
const API_KEY_CONFIGS = "lunoraApiKeyConfigs";

/** better-auth's own default for `apiKeyHeaders`. */
const DEFAULT_API_KEY_HEADER = "x-api-key";

const recordsOf = (plugin: { id: string }): ApiKeyConfigRecord[] | undefined => {
    const records = (plugin as Record<string, unknown>)[API_KEY_CONFIGS];

    return Array.isArray(records) ? (records as ApiKeyConfigRecord[]) : undefined;
};

/**
 * The configurations of the installed `api-key` plugin, or `undefined` when none is installed
 * or it was not built by the `@lunora/auth/plugins/api-key` wrapper (so its options are unknown).
 */
const apiKeyConfigs = (plugins: ReadonlyArray<{ id: string }> | undefined): ReadonlyArray<ApiKeyConfigRecord> | undefined => {
    const plugin = plugins?.find((candidate) => candidate.id === "api-key");

    return plugin === undefined ? undefined : recordsOf(plugin);
};

/**
 * The request headers that can carry an API key under `options`, or `undefined` when the key
 * source is not known from headers: an `api-key` plugin not built by the wrapper, or one with a
 * `customAPIKeyGetter`.
 *
 * The worker's identity memo keys on `Cookie` + `Authorization`. With
 * `enableSessionForAPIKeys`, better-auth resolves a key ahead of the cookie, so a key request
 * cached under its cookie would serve the key's owner to a later cookie-only request and keep a
 * deleted key resolving for the window. A request carrying any of these headers must therefore
 * never be cached across requests, and with an unknown key source nothing can be.
 * `x-api-key` is included even when no configuration reads it: a resolver composed around
 * better-auth may still, and leaving that one header uncached costs nothing.
 */
const apiKeyCredentialHeaders = (options: Pick<BetterAuthOptions, "plugins">): ReadonlyArray<string> | undefined => {
    const headers = new Set([DEFAULT_API_KEY_HEADER]);

    for (const plugin of options.plugins ?? []) {
        if (plugin.id !== "api-key") {
            continue;
        }

        const records = recordsOf(plugin);

        if (records === undefined) {
            return undefined;
        }

        for (const record of records) {
            if (record.customKeyGetter || !Array.isArray(record.headers)) {
                return undefined;
            }

            for (const header of record.headers) {
                headers.add(header.toLowerCase());
            }
        }
    }

    return [...headers];
};

export type { ApiKeyConfigRecord };
export { API_KEY_CONFIGS, apiKeyConfigs, apiKeyCredentialHeaders, DEFAULT_API_KEY_HEADER };
