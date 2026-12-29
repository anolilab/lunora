/**
 * `lunora cloudflare profile` — capture an on-demand CPU or heap profile from a
 * live Worker (or one of its Durable Objects) and save it as a gzip-compressed
 * pprof file.
 *
 * Calls `POST /accounts/{id}/workers/workers/{worker}/versions/{version}/profile`.
 * The response is binary (gzipped pprof), so it is read with `arrayBuffer()` and
 * written to disk untouched — the shared REST helper parses every body as JSON
 * and would turn a profile into a failure. The capture does not invoke any
 * code: the target must be taking traffic while it runs.
 *
 * Credentials follow the other API-backed tools: `CLOUDFLARE_API_TOKEN` (needs
 * "Workers Scripts Read") and `CLOUDFLARE_ACCOUNT_ID`, falling back to the
 * wrangler config's `account_id`.
 * @see https://developers.cloudflare.com/workers/observability/profiling-in-production/
 */
import { findWranglerFile, readWranglerJsonc } from "@lunora/config/cloudflare";

import { capErrorBody } from "../../../../../../shared/cap-error-body";
import { displaySafe } from "../../../../../../shared/display-safe";
import type { CloudflareEnvironment } from "../../../util/cloudflare-credentials";
import { resolveCloudflareCredentials } from "../../../util/cloudflare-credentials";
import { EXIT_CODE } from "../../../util/exit-code";
import type { Logger } from "../../../util/logger";
import type { ProfileRequest, ProfileType } from "../../../util/pprof-capture";
import { captureProfile, validateProfileRequest, writeProfile } from "../../../util/pprof-capture";

/** The subset of the wrangler config this command reads. */
interface WranglerProfileShape {
    account_id?: unknown;
    /** Per-environment overrides; an `env.<name>.name` is the deployed Worker name as given. */
    env?: Record<string, { name?: unknown } | undefined>;
    name?: unknown;
    upload_source_maps?: unknown;
}

const API_BASE = "https://api.cloudflare.com/client/v4/accounts";

const PERMISSION = "Workers Scripts Read";

/** A Durable Object instance id: 64 hexadecimal characters. */
const ACTOR_ID_RE = /^[\da-f]{64}$/iu;

interface ProfileCommandOptions {
    /** Durable Object instance id (64 hex); requires `namespaceId`. */
    actorId?: string;
    cwd: string;
    /** Capture window in ms (default 10000, 1000–50000). */
    durationMs?: string;
    /** Wrangler environment: deployed as `<name>-<env>`. */
    env?: string;
    /** Defaults to `process.env`. */
    environment?: CloudflareEnvironment;
    /** Defaults to the global `fetch`; injected in tests. */
    fetch?: typeof globalThis.fetch;
    logger: Logger;
    /** Durable Object namespace id; requires `actorId`. */
    namespaceId?: string;
    /** Clock for the default file name (tests). */
    now?: Date;
    /** Output file; defaults to `<worker>-<type>-<timestamp>.pprof.gz` in `cwd`. */
    out?: string;
    type?: string;
    /** Worker version id, or `latest` (default). */
    version?: string;
    /** Worker name or id; defaults to the wrangler config's `name`. */
    worker?: string;
}

interface ProfileData {
    bytes: number;
    durationMs: number;
    file: string;
    profileType: ProfileType;
    version: string;
    worker: string;
}

interface ProfileResult {
    code: number;
    data?: ProfileData;
    error?: string;
}

const fail = (logger: Logger, code: number, message: string): ProfileResult => {
    logger.error(message);

    return { code, error: message };
};

/** The `errors[].message` strings of a v4 envelope, or the capped raw text when the body is not one. */
const describeBody = (text: string): string => {
    try {
        const body = JSON.parse(text) as { errors?: unknown };

        if (Array.isArray(body.errors)) {
            const messages = body.errors
                .map((entry: unknown) => (typeof entry === "object" && entry !== null && "message" in entry ? String(entry.message) : ""))
                .filter((message) => message.length > 0);

            if (messages.length > 0) {
                return displaySafe(capErrorBody(messages.join("; ")));
            }
        }
    } catch {
        // Not JSON — a gateway page; fall through to the raw text.
    }

    return displaySafe(capErrorBody(text.trim()));
};

/** Hint appended to the refusals a user can act on. */
const hintForStatus = (status: number): string => {
    switch (status) {
        case 401:
        case 403: {
            return ` — check that CLOUDFLARE_API_TOKEN is valid and has the "${PERMISSION}" permission on this account`;
        }
        case 404: {
            return " — check the worker name, version, and (for a Durable Object) the namespace and actor ids";
        }
        case 429: {
            return " — rate limited; wait and retry";
        }
        default: {
            return "";
        }
    }
};

const validate = (options: ProfileCommandOptions): { error: string } | ProfileRequest => {
    const request = validateProfileRequest(options.type, options.durationMs);

    if ("error" in request) {
        return request;
    }

    if ((options.namespaceId === undefined) !== (options.actorId === undefined)) {
        return { error: "profile: --namespace-id and --actor-id must be passed together to profile a Durable Object" };
    }

    if (options.actorId !== undefined && !ACTOR_ID_RE.test(options.actorId)) {
        return { error: "profile: --actor-id must be a 64-character hexadecimal Durable Object id" };
    }

    return request;
};

interface Target {
    accountId: string;
    sourceMapsMissing: boolean;
    token: string;
    worker: string;
}

/** The account, token and Worker to profile, or the refusal that stops the command before any call. */
const resolveTarget = (options: ProfileCommandOptions): ProfileResult | Target => {
    const { logger } = options;
    const wranglerPath = findWranglerFile(options.cwd);
    const wrangler = wranglerPath === undefined ? undefined : readWranglerJsonc<WranglerProfileShape>(wranglerPath).parsed;
    const { accountId, token } = resolveCloudflareCredentials(options.environment ?? process.env, wrangler?.account_id);

    if (token === undefined) {
        return fail(
            logger,
            EXIT_CODE.AUTH,
            `CLOUDFLARE_API_TOKEN is not set. \`lunora cloudflare profile\` calls the Cloudflare API with an API token (a wrangler login session is not reused); create one with the "${PERMISSION}" permission.`,
        );
    }

    if (accountId === undefined) {
        return fail(logger, EXIT_CODE.USAGE, "No Cloudflare account: set CLOUDFLARE_ACCOUNT_ID or `account_id` in wrangler.jsonc.");
    }

    const configuredName = typeof wrangler?.name === "string" && wrangler.name.length > 0 ? wrangler.name : undefined;
    const baseName = options.worker ?? configuredName;

    if (baseName === undefined) {
        return fail(logger, EXIT_CODE.USAGE, "profile: no Worker name — pass one, or set `name` in wrangler.jsonc.");
    }

    // A wrangler environment deploys as `env.<env>.name` when set, else `<name>-<env>`; an explicit worker name is taken as given.
    const envName = options.env === undefined ? undefined : wrangler?.env?.[options.env]?.name;
    let worker = baseName;

    if (options.worker === undefined && options.env !== undefined) {
        worker = typeof envName === "string" && envName.length > 0 ? envName : `${baseName}-${options.env}`;
    }

    return { accountId, sourceMapsMissing: wrangler !== undefined && wrangler.upload_source_maps !== true, token, worker };
};

const runProfileCommand = async (options: ProfileCommandOptions): Promise<ProfileResult> => {
    const { logger } = options;
    const checked = validate(options);

    if ("error" in checked) {
        return fail(logger, EXIT_CODE.USAGE, checked.error);
    }

    const target = resolveTarget(options);

    if ("code" in target) {
        return target;
    }

    const { durationMs, profileType } = checked;
    const { accountId, token, worker } = target;
    const version = options.version ?? "latest";
    const captured = await captureProfile({
        body: {
            duration_ms: durationMs,
            profile_type: profileType,
            ...(options.namespaceId === undefined || options.actorId === undefined ? {} : { actor_id: options.actorId, namespace_id: options.namespaceId }),
        },
        describeBody,
        durationMs,
        fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
        headers: { Authorization: `Bearer ${token}` },
        hintForStatus,
        logger,
        url: `${API_BASE}/${encodeURIComponent(accountId)}/workers/workers/${encodeURIComponent(worker)}/versions/${encodeURIComponent(version)}/profile`,
    });

    if ("code" in captured) {
        return fail(logger, captured.code, captured.error);
    }

    const { bytes } = captured;
    const stamp = (options.now ?? new Date()).toISOString().replaceAll(/[:.]/gu, "-");
    const written = writeProfile(options.cwd, options.out, `${worker}-${profileType}-${stamp}.pprof.gz`, bytes);

    if ("error" in written) {
        return fail(logger, EXIT_CODE.FAILURE, `profile failed: ${written.error}.`);
    }

    const { file } = written;

    logger.success(`Wrote ${String(bytes.byteLength)} bytes to ${file}`);
    logger.info("Open it with `go tool pprof -http=: <file>` (pprof reads gzip directly) or upload it to a flamegraph viewer.");

    if (target.sourceMapsMissing) {
        logger.warn("wrangler config has no `upload_source_maps: true` — TypeScript function names in the profile may be mangled.");
    }

    return { code: EXIT_CODE.SUCCESS, data: { bytes: bytes.byteLength, durationMs, file, profileType, version, worker } };
};

export type { ProfileCommandOptions, ProfileData, ProfileResult };
export { runProfileCommand };
