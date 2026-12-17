/**
 * The origin a `wrangler deploy` published to: what the health check probes, the
 * link records and the summary prints, so the three cannot name different hosts.
 *
 * A route in the config wins over wrangler's output, because wrangler prints a
 * custom domain without a scheme (`app.example.com (custom domain)`). The output is
 * read for a `*.workers.dev` URL only: any other URL in it can be a docs link from
 * a warning, which must never be probed or recorded as the deployment.
 */
import { readWranglerJsonc } from "@lunora/config/cloudflare";

const WORKERS_DEV_URL = /https?:\/\/[^\s"'<>]+\.workers\.dev[^\s"'<>]*/u;
const HTTPS_URL = /https:\/\/[^\s"'<>]+/u;

/** A route that sends every path of one host to the Worker: `app.example.com/*`, with no wildcard in the host. */
const WHOLE_HOST_ROUTE = /^(?:https:\/\/)?([^\s*/]+)\/\*$/u;

/** The routing keys of a wrangler scope, parsed from untrusted JSONC. */
interface RoutingScope {
    route?: unknown;
    routes?: unknown;
    workers_dev?: unknown;
}

interface DeployedOrigin {
    /** Whether the origin is a custom domain, whose DNS record and certificate Cloudflare creates at its first deploy. */
    customDomain: boolean;
    url: string;
}

interface DeployedOriginInputs {
    /** The environment to read in the config: the `--env` deployed, or none for a config already resolved for it. */
    environment: string | undefined;
    /** The config wrangler deployed, if there is one. */
    path: string | undefined;
    /** Wrangler's captured stdout. */
    stdout: string | undefined;
}

/** `https://<host>` when `host` is a plain hostname. */
const originOf = (host: string): string | undefined => {
    const url = `https://${host}`;

    return !host.includes("*") && URL.canParse(url) && new URL(url).host === host.toLowerCase() ? new URL(url).origin : undefined;
};

const customDomainOrigin = (route: unknown): string | undefined => {
    if (typeof route !== "object" || route === null) {
        return undefined;
    }

    const { custom_domain: customDomain, enabled, pattern } = route as { custom_domain?: unknown; enabled?: unknown; pattern?: unknown };

    // `enabled: false` keeps the domain attached but unroutable.
    return customDomain === true && enabled !== false && typeof pattern === "string" ? originOf(pattern) : undefined;
};

/**
 * The origin of a plain route. Only a route for the whole host counts: `app.example.com` matches its root alone and
 * `app.example.com/api/*` one prefix, so at either the health route may be answered by something else.
 */
const plainRouteOrigin = (route: unknown): string | undefined => {
    const pattern = typeof route === "object" && route !== null ? (route as { pattern?: unknown }).pattern : route;

    if (typeof pattern !== "string" || (typeof route === "object" && (route as { custom_domain?: unknown }).custom_domain === true)) {
        return undefined;
    }

    const host = WHOLE_HOST_ROUTE.exec(pattern)?.[1];

    return host === undefined ? undefined : originOf(host);
};

/**
 * The routes and `workers_dev` of the scope deployed. Each key is inheritable on its own, and `routes` beats `route`
 * wherever either came from, as in wrangler: a top-level `routes` outranks an environment's `route`.
 */
const readRouting = (path: string | undefined, environment: string | undefined): { routes: ReadonlyArray<unknown>; workersDev: boolean } => {
    const parsed = path === undefined ? undefined : readWranglerJsonc<RoutingScope & { env?: Record<string, RoutingScope | null> }>(path).parsed;
    const scope = environment === undefined ? undefined : parsed?.env?.[environment];
    const declared = scope?.routes ?? parsed?.routes;
    // Wrangler reads an empty `route` as none.
    const single = [scope?.route, parsed?.route].find((route) => route !== undefined && route !== "");
    const fallback = single === undefined ? [] : [single];
    const routes: ReadonlyArray<unknown> = Array.isArray(declared) ? declared : fallback;
    const workersDev = scope?.workers_dev ?? parsed?.workers_dev;

    return { routes, workersDev: typeof workersDev === "boolean" ? workersDev : routes.length === 0 };
};

/** The first origin `read` finds in `routes`. */
const firstOrigin = (routes: ReadonlyArray<unknown>, read: (route: unknown) => string | undefined): string | undefined => {
    for (const route of routes) {
        const origin = read(route);

        if (origin !== undefined) {
            return origin;
        }
    }

    return undefined;
};

/** The `*.workers.dev` URL in `wrangler deploy` output, if any. */
const parseWorkersDevelopmentUrl = (output: string | undefined): string | undefined => (output === undefined ? undefined : WORKERS_DEV_URL.exec(output)?.[0]);

/** The URL another host's CLI printed. Its config has no routes to read, and its domain is not known, so the first https URL counts. */
const parseHostUrl = (output: string | undefined): string | undefined =>
    parseWorkersDevelopmentUrl(output) ?? (output === undefined ? undefined : HTTPS_URL.exec(output)?.[0]);

/** The origin this deploy published to: a custom domain, else a whole-host route, else the workers.dev URL wrangler printed. */
const resolveDeployedOrigin = ({ environment, path, stdout }: DeployedOriginInputs): DeployedOrigin | undefined => {
    const { routes, workersDev } = readRouting(path, environment);
    const custom = firstOrigin(routes, customDomainOrigin);

    if (custom !== undefined) {
        return { customDomain: true, url: custom };
    }

    // With workers.dev off, a workers.dev URL in the output is not where this Worker answers.
    const url = firstOrigin(routes, plainRouteOrigin) ?? (workersDev ? parseWorkersDevelopmentUrl(stdout) : undefined);

    return url === undefined ? undefined : { customDomain: false, url };
};

export type { DeployedOrigin };
export { parseHostUrl, parseWorkersDevelopmentUrl, resolveDeployedOrigin };
