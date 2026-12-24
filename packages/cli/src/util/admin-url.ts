import { readLiveDevServerState } from "@lunora/config/cli";
import { LunoraError } from "@lunora/errors";

import { displaySafe } from "../../../../shared/display-safe";
import { isLoopbackHostname, isLoopbackTarget } from "./admin-token";
import type { Logger } from "./logger";
import { resolveProductionWorkerUrl } from "./resolve-target";

const TRAILING_SLASH = /\/$/u;

/** Wrangler's port — the last-resort default when nothing else says where the worker is. */
const WRANGLER_DEV_URL = "http://localhost:8787";

/**
 * Whether a URL recorded in `.lunora/dev.json` names this machine. A `*.localhost`
 * name counts only over https: RFC 6761 reserves it for loopback, but a resolver
 * that does not special-case it asks DNS, and TLS is then what keeps the answer
 * honest, since no public CA issues certificates for `.localhost`.
 */
const isLocalDevServerUrl = (url: string): boolean => {
    if (!URL.canParse(url)) {
        return false;
    }

    const { hostname, protocol } = new URL(url);

    return isLoopbackHostname(hostname) || (protocol === "https:" && hostname.endsWith(".localhost"));
};

/**
 * The URL `.lunora/dev.json` records for a live dev server: `url` when it names
 * this machine, `foreign` when it names any other host.
 *
 * The record is a file in the checkout, so it arrives with anything that copies or
 * clones one, and its liveness check only asks that some process holds the
 * recorded pid. A record naming another host is therefore no evidence of a server
 * the user started, and is never a target for a token.
 */
const readLocalDevServerUrl = (cwd: string): { foreign: string } | { url: string } | undefined => {
    const recorded = readLiveDevServerState(cwd)?.url;

    if (recorded === undefined) {
        return undefined;
    }

    return isLocalDevServerUrl(recorded) ? { url: recorded } : { foreign: recorded };
};

/**
 * Where an admin command should send its request when the user passed no
 * `--url`.
 *
 * The historical default was wrangler's `localhost:8787`, which is wrong for
 * every Vite-based project: those listen on 5173 and *bump to the next free
 * port* when it is taken, so the right port is not knowable in advance. The
 * running dev server already records its resolved URL in `.lunora/dev.json`
 * (the same record `lunora dev status`/`lunora dev stop` and the MCP server read, and the same
 * one that makes a second `lunora dev` idempotent), so read it instead of
 * guessing — a live record beats a hardcoded port every time.
 *
 * A record naming another host (see {@link readLocalDevServerUrl}) is refused,
 * not replaced by wrangler's port, which could be a different worker than the
 * one the user meant.
 */
const resolveDefaultAdminUrl = (cwd: string | undefined): { error: string } | { url: string } => {
    const recorded = cwd === undefined ? undefined : readLocalDevServerUrl(cwd);

    if (recorded === undefined) {
        return { url: WRANGLER_DEV_URL };
    }

    if ("foreign" in recorded) {
        // The host, not the raw string, which can hide the real host behind userinfo; a string that is no URL is shown
        // without its control characters, since the file can come with the checkout.
        const host = URL.canParse(recorded.foreign) ? new URL(recorded.foreign).host : JSON.stringify(displaySafe(recorded.foreign));

        return {
            error: `.lunora/dev.json records a dev server at ${host}, which is not this machine, so it is not used as the target — pass --url to name the worker`,
        };
    }

    return recorded;
};

/**
 * A linked URL's host for a message: the raw string can carry userinfo, which would print a credential and hide the
 * real host. A string that is no URL is printed without control characters, since `.lunora/project.json` can come with
 * the checkout.
 */
const describeHost = (url: string): string => (URL.canParse(url) ? new URL(url).host : displaySafe(url));

/**
 * Whether a bearer sent to `url` would cross the network in cleartext: anything
 * but https, unless the host is this machine.
 */
const isCleartextToRemote = (url: URL): boolean => url.protocol !== "https:" && !isLoopbackHostname(url.hostname);

/**
 * The base-URL normalization every admin command shares: drop the trailing
 * slash so `https://worker/` and `https://worker` name one target. Exported
 * because callers that COMPARE two `--url` values (the `d1-to-hyperdrive`
 * self-migration guard) have to use the same rule the request path uses, or the
 * guard and the work disagree.
 */
const normalizeAdminBaseUrl = (url: string): string => url.replace(TRAILING_SLASH, "");

/** Where a `--prod` command's URL came from, and whether `--yes` accepted it. */
interface TargetProvenance {
    /**
     * The URL was read from `.lunora/project.json` (`true`) or given as `--url`
     * (`false`). Unset under `--prod`, a URL equal to the production link counts
     * as read from it, so a caller that forgets to say fails closed.
     */
    linked?: boolean;
    prod?: boolean;
    yes?: boolean;
}

/** Whether `url` is the production worker this checkout's `.lunora/project.json` links. */
const isProductionLink = (url: URL, cwd: string): boolean => {
    const link = resolveProductionWorkerUrl({ cwd, prod: true });

    return link !== undefined && URL.canParse(link) && normalizeAdminBaseUrl(new URL(link).href) === normalizeAdminBaseUrl(url.href);
};

/**
 * Whether the admin token may go to `url`, given where the URL came from.
 *
 * `.lunora/project.json` is gitignored by convention, but a repository, archive
 * or copied directory can carry one, and `--prod` with no `--url` then sends the
 * shell's `LUNORA_ADMIN_TOKEN` (or `--token`) to whatever host it names. So a
 * linked target off this machine needs `--yes`, and the refusal names the host so
 * the user can see what they would be accepting; under `--yes` the host is still
 * logged. Refusing rather than prompting keeps one rule for every command: the
 * destructive ones already demand `--yes` for any remote target, and a prompt
 * cannot share stdout with `export`'s stream or `--format json`.
 */
const allowLinkedTarget = (url: URL, provenance: TargetProvenance | undefined, logger: Logger, cwd?: string): boolean => {
    const linked = provenance?.linked ?? (provenance?.prod === true && cwd !== undefined && isProductionLink(url, cwd));

    if (!linked || isLoopbackHostname(url.hostname)) {
        return true;
    }

    if (provenance?.yes !== true) {
        logger.error(
            `--prod: the target ${url.host} comes from .lunora/project.json, not --url, and the admin token is not sent to a linked worker unconfirmed — re-run with --yes to accept it, or pass --url`,
        );

        return false;
    }

    logger.warn(`--prod: sending the admin token to ${url.host}, the worker .lunora/project.json links (accepted by --yes)`);

    return true;
};

/**
 * Normalize a `--url` value to a base URL and refuse to send the full-access
 * admin bearer in cleartext to a non-loopback host (a network MITM would gain
 * full admin access). Returns `undefined` (after logging) when the URL is
 * unusable so the caller can exit non-zero.
 *
 * With no `--url`, falls back to the running dev server's recorded URL (see
 * {@link resolveDefaultAdminUrl}) and only then to wrangler's default port. A
 * `--prod` URL read from the link file passes {@link allowLinkedTarget} too.
 */
const resolveAdminBaseUrl = (rawUrl: string | undefined, logger: Logger, cwd?: string, provenance?: TargetProvenance): string | undefined => {
    const fallback = rawUrl === undefined ? resolveDefaultAdminUrl(cwd) : { url: rawUrl };

    if ("error" in fallback) {
        logger.error(fallback.error);

        return undefined;
    }

    const candidate = fallback.url;

    let parsed: URL;

    try {
        parsed = new URL(candidate);
    } catch {
        logger.error(`invalid --url: ${candidate}`);

        return undefined;
    }

    if (isCleartextToRemote(parsed)) {
        logger.error(`refusing to send the admin bearer over ${parsed.protocol}// to ${parsed.hostname} — use https for non-localhost targets`);

        return undefined;
    }

    if (!allowLinkedTarget(parsed, provenance, logger, cwd)) {
        return undefined;
    }

    return normalizeAdminBaseUrl(candidate);
};

/**
 * `globalThis.fetch` for the admin commands, with a refused or dropped
 * connection named. Node reports those as a bare "fetch failed" `TypeError` and
 * keeps the real reason (`ECONNREFUSED …`) on `cause`, so a stopped dev server
 * otherwise surfaces as a message that says neither where nor why. Anything else
 * (an abort, a timeout) is rethrown as it is.
 *
 * `init` is the narrow shape every admin command sends, so the one widening to
 * `RequestInit` lives here: a `Uint8Array` body is `BodyInit` at runtime but not
 * to TypeScript.
 */
const adminFetch = async (
    input: string,
    init?: { body?: string | Uint8Array; headers?: Record<string, string>; method?: string; signal?: AbortSignal },
): Promise<Response> => {
    try {
        return await fetch(input, init as RequestInit);
    } catch (error: unknown) {
        if (!(error instanceof TypeError)) {
            throw error;
        }

        const reason = error.cause instanceof Error ? error.cause.message : error.message;
        const hint = isLoopbackTarget(input) ? " — is the dev server running? Start it, or pass --url to point at the worker" : "";

        throw new LunoraError("INTERNAL", `could not reach ${input} (${reason})${hint}`, { cause: error });
    }
};

export {
    adminFetch,
    allowLinkedTarget,
    describeHost,
    isCleartextToRemote,
    normalizeAdminBaseUrl,
    readLocalDevServerUrl,
    resolveAdminBaseUrl,
    resolveDefaultAdminUrl,
};
