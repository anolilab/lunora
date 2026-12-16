/**
 * Resolve the deployed worker a command READS from by environment name — `lunora pull --from <env>` and
 * `lunora dev --remote-data <env>` — with the rules both share: production is reached only when named, the URL must
 * be https off-loopback and carry no credentials, and the admin bearer never comes from `.dev.vars`.
 */
import { isLoopbackTarget, resolveAdminBearer } from "./admin-token";
import { normalizeAdminBaseUrl, resolveAdminBaseUrl } from "./admin-url";
import { EXIT_CODE } from "./exit-code";
import type { Logger } from "./logger";
import { resolveProductionWorkerUrl, resolveWorkerUrl } from "./resolve-target";

const PRODUCTION = "production";

interface DeployedSource {
    baseUrl: string;
    token: string;
}

interface DeployedSourceRequest {
    /** The command, as its messages are prefixed (`pull`, `dev`). */
    command: string;
    cwd: string;
    /** The environment named on the command line. */
    environment: string;
    /** The flag that names it (`--from`, `--remote-data`), for the messages that tell the user what to pass. */
    flag: string;
    logger: Logger;
    /** An explicit admin bearer (`--token`); otherwise `LUNORA_ADMIN_TOKEN`. */
    token?: string;
    /** An explicit worker URL (`--url`); otherwise the `lunora link` record for {@link DeployedSourceRequest.environment}. */
    url?: string;
}

/** `URL` lowercases the host and drops a default port, as the request itself does, so two spellings of one worker match. */
const canonicalUrl = (url: string): string => {
    try {
        return normalizeAdminBaseUrl(new URL(url).href);
    } catch {
        return normalizeAdminBaseUrl(url);
    }
};

/** The production link's worker, when `url` is it, so a production URL cannot be read under another name. */
const isLinkedProduction = (cwd: string, url: string): boolean => {
    const production = resolveProductionWorkerUrl({ cwd, prod: true });

    return production !== undefined && canonicalUrl(production) === canonicalUrl(url);
};

/**
 * The deployed worker and the bearer to read it with, or the refusal (already logged) with its exit code.
 */
const resolveDeployedSource = (request: DeployedSourceRequest): DeployedSource | { code: number; error: string } => {
    const { command, cwd, environment, flag, logger } = request;
    const fail = (code: number, error: string): { code: number; error: string } => {
        logger.error(error);

        return { code, error };
    };
    const url =
        environment === PRODUCTION
            ? resolveProductionWorkerUrl({ cwd, prod: true, url: request.url })
            : resolveWorkerUrl({ cwd, env: environment, url: request.url });

    if (url === undefined) {
        return fail(
            EXIT_CODE.USAGE,
            `${command}: no worker is linked for "${environment}" — run \`lunora link --url <url> --env ${environment}\`, or pass --url`,
        );
    }

    // The URL is logged, and kept in records the dev banner prints, so it must not carry a credential; admin paths
    // are appended to it, so a query or fragment would not reach the worker as meant either.
    if (URL.canParse(url)) {
        const { hash, password, search, username } = new URL(url);

        if (username !== "" || password !== "" || search !== "" || hash !== "") {
            return fail(
                EXIT_CODE.USAGE,
                `${command}: the source URL carries credentials, a query or a fragment; give its origin and pass the token with --token`,
            );
        }
    }

    // Enforces https for the deployed host, so the bearer never crosses the network in cleartext.
    const baseUrl = resolveAdminBaseUrl(url, logger);

    if (baseUrl === undefined) {
        return { code: EXIT_CODE.USAGE, error: `${command}: unusable --url ${url}` };
    }

    // Checked on the URL the requests are sent to, so no resolution step can turn it into a local listener.
    if (isLoopbackTarget(baseUrl)) {
        return fail(EXIT_CODE.USAGE, `${command}: ${url} is the local machine; ${flag} names a deployed environment to read from`);
    }

    if (environment !== PRODUCTION && isLinkedProduction(cwd, url)) {
        return fail(EXIT_CODE.USAGE, `${command}: ${url} is this project's production worker; name it with ${flag} production`);
    }

    // A remote target skips the `.dev.vars` fallback, so a dev secret is never sent to the deployed worker.
    const { token } = resolveAdminBearer({ cwd, token: request.token, url: baseUrl });

    if (token === undefined) {
        return fail(EXIT_CODE.AUTH, `${command}: reading ${environment} needs its admin token — set LUNORA_ADMIN_TOKEN (or pass --token)`);
    }

    return { baseUrl, token };
};

export type { DeployedSource, DeployedSourceRequest };
export { canonicalUrl, resolveDeployedSource };
