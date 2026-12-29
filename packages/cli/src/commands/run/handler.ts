import { LunoraError } from "@lunora/errors";

import { displaySafeJson } from "../../../../../shared/display-safe";
import { describeAdminTokenSource, resolveAdminCredential } from "../../util/admin-token";
import { adminFetch, resolveAdminBaseUrl, resolveDefaultAdminUrl } from "../../util/admin-url";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE, exitCodeForStatus } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { OutputFormat } from "../../util/output-format";
import { resolveWorkerUrl } from "../../util/resolve-target";
import type { RunRpcOptions } from "./index";

type FetchLike = (
    input: string,
    init?: { body?: string; headers?: Record<string, string>; method?: string },
) => Promise<{
    json: () => Promise<unknown>;
    ok: boolean;
    status: number;
    text: () => Promise<string>;
}>;

interface RunCommandOptions {
    args?: string;
    /** Forge this user id for the call (dispatches through the admin-gated `runAs` op). */
    as?: string;
    /** JSON-encoded extra identity claims to accompany {@link RunCommandOptions.as}. */
    claims?: string;
    cwd?: string;
    fetchImpl?: FetchLike;
    /** Output format: `pretty` (default) or `json`. */
    format?: OutputFormat;
    functionPath: string;
    /** Run as the system, so an `internal` function is reachable (dispatches through the admin-gated `runInternal` op). */
    internal?: boolean;
    logger: Logger;
    shard?: string;
    /** Admin bearer for the `runAs` / `runInternal` dispatch; resolved from the environment / `.dev.vars` when absent. */
    token?: string;
    url?: string;
}

interface RunCommandResult {
    body: unknown;
    code: number;
    /** Why the call failed before (or at) the RPC, for the `--format json` envelope. */
    error?: string;
    requestUrl: string;
}

/**
 * The `--format json` payload. The function's own return value is the point;
 * `functionPath` and `requestUrl` name what produced it so a captured document
 * is self-describing. There is no `ok` — the envelope's `code` is the verdict.
 */
interface RunCommandData {
    functionPath: string;
    requestUrl: string;
    result: unknown;
}

/**
 * Parse a JSON flag value into the argument/claims OBJECT the `/rpc` envelope
 * needs. Both `args` and `identity` are object-shaped on the wire, so a scalar
 * or array is rejected here rather than cast — `JSON.parse("5")` used to be
 * handed on as a `Record<string, unknown>` and reached the worker as a
 * malformed envelope with no local explanation.
 */
const parseArgsJson = (raw: string | undefined, flag = "--args"): Record<string, unknown> => {
    if (raw === undefined || raw.length === 0) {
        return {};
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(raw);
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        throw new LunoraError("INTERNAL", `failed to parse ${flag} as JSON: ${message}`, { cause: error });
    }

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new LunoraError("INTERNAL", `${flag} must be a JSON object (e.g. '{"id":1}'), got ${Array.isArray(parsed) ? "an array" : typeof parsed}`);
    }

    return parsed as Record<string, unknown>;
};

const TRAILING_SLASH = /\/$/u;

/** The admin op that dispatches a function under a forged identity. */
const RUN_AS_PATH = "__lunora_admin__:runAs";

/** The admin op that dispatches a function as the system, which is what reaches an `internal` one. */
const RUN_INTERNAL_PATH = "__lunora_admin__:runInternal";

/** Reserved admin function prefix — these carry the admin bearer rather than a user session. */
const ADMIN_PREFIX = "__lunora_admin__:";

/** Read the response body (JSON when parseable, raw text otherwise) and log it pretty-printed. Returns the body. */
const readAndLogBody = async (response: { text: () => Promise<string> }, logger: Logger): Promise<unknown> => {
    const text = await response.text();

    let body: unknown;

    try {
        body = JSON.parse(text);
    } catch {
        body = text;
    }

    logger.info(displaySafeJson(body, 2));

    return body;
};

/** How a call travels: a plain RPC, or nested in the admin op `--as` / `--internal` picks. */
type RunMode = "as" | "internal" | "plain";

/**
 * Name the flag that gets a refused plain call through, rather than leaving the
 * operator to work it out from a bare code.
 *
 * A shard denial is almost always "this app gates on identity and the CLI
 * brought none". An unknown function is either a typo or an `internal` one, which
 * the shard deliberately answers alike.
 */
const hintOnDenial = (logger: Logger, outcome: { body: unknown; mode: RunMode; status: number }): void => {
    if (outcome.mode !== "plain") {
        return;
    }

    // Read the code off the PARSED body, not the raw text: a substring match would
    // also fire on any response that merely quotes the code (an error message, a
    // log echo) and would stop firing the day the wire format is re-cased.
    const code = (outcome.body as { error?: { code?: unknown } } | undefined)?.error?.code;

    if (outcome.status === 403 && code === "FORBIDDEN_SHARD") {
        logger.info("this app authorizes per shard, so an anonymous call is denied — retry with --as <userId> to run as an authenticated user");
    } else if (code === "FUNCTION_NOT_FOUND") {
        logger.info("no public function has this path — if it is an internal one, retry with --internal (needs the root admin token)");
    }
};

/**
 * The `/rpc` envelope: either the call itself, or that call nested inside the
 * admin op its mode names.
 *
 * `--as` cannot be a plain RPC. A plain RPC arrives with no session, so any app
 * that configures `authorizeShard` — the recommended posture — default-denies it.
 * `runAs` forges the named identity for one dispatch, which is what the Studio's
 * "run as identity" tool does; the runtime exempts single-shard admin envelopes
 * from the tenant gate so the call reaches the DO's own bearer check.
 *
 * `--internal` cannot be one either: the shard answers `FUNCTION_NOT_FOUND` for an
 * `internal` function to every caller but the system, which `runInternal` is.
 */
const buildEnvelope = ({
    args,
    claims,
    mode,
    options,
}: {
    args: unknown;
    claims: Record<string, unknown> | undefined;
    mode: RunMode;
    options: RunCommandOptions;
}): Record<string, unknown> => {
    const call = { args, functionPath: options.functionPath };
    const envelopes: Record<RunMode, Record<string, unknown>> = {
        as: { args: { ...call, identity: claims, userId: options.as }, functionPath: RUN_AS_PATH },
        internal: { args: call, functionPath: RUN_INTERNAL_PATH },
        plain: call,
    };
    const envelope = envelopes[mode];

    if (options.shard !== undefined) {
        envelope.shardKey = options.shard;
    }

    return envelope;
};

/**
 * Where this call goes — which depends on whether it carries a credential.
 *
 * WITHOUT a bearer: the documented `run` behaviour. `--url`, else the
 * `lunora link` target, else the running dev worker, else wrangler's port.
 *
 * WITH a bearer the link is deliberately NOT consulted. `resolveWorkerUrl` has no
 * `--prod` gate, so a linked production worker would otherwise become the silent
 * target of a forged-identity or system mutation — no flag, no confirmation.
 * `resolveAdminBaseUrl` then applies the gate every other bearer-carrying command
 * already uses: it refuses to put a full-access admin bearer on the wire in
 * cleartext to a non-loopback host.
 *
 * Returns `undefined` (after logging) when the target is unusable.
 */
const resolveRunTarget = ({ cwd, logger, needsBearer, url }: { cwd: string; logger: Logger; needsBearer: boolean; url?: string }): string | undefined => {
    if (needsBearer) {
        return resolveAdminBaseUrl(url, logger, cwd);
    }

    const target = resolveWorkerUrl({ cwd, url });

    if (target !== undefined) {
        return target.replace(TRAILING_SLASH, "");
    }

    const fallback = resolveDefaultAdminUrl(cwd);

    if ("error" in fallback) {
        logger.error(fallback.error);

        return undefined;
    }

    return fallback.url.replace(TRAILING_SLASH, "");
};

/**
 * Parse the two JSON-bearing flags together.
 *
 * Both go through {@link parseArgsJson}, so both reject a non-object payload —
 * `--args` because the RPC envelope's `args` is a record, `--claims` because
 * forged identity claims are a record — and both report through the same
 * message channel, keeping the two failures indistinguishable to the operator.
 *
 * Returns `undefined` (after logging) when either flag is unusable.
 */
const parseRunPayloads = (
    { args, claims }: { args?: string; claims?: string },
    logger: Logger,
): { args: Record<string, unknown>; claims: Record<string, unknown> | undefined } | undefined => {
    try {
        return {
            args: parseArgsJson(args),
            claims: claims === undefined ? undefined : parseArgsJson(claims, "--claims"),
        };
    } catch (error: unknown) {
        logger.error(error instanceof Error ? error.message : String(error));

        return undefined;
    }
};

/** The mode the flags ask for, or the message explaining why they cannot be combined. */
const resolveRunMode = ({ as, claims, functionPath, internal }: RunCommandOptions): { error: string } | { mode: RunMode } => {
    if (internal === true) {
        if (as !== undefined || claims !== undefined) {
            return { error: "--internal runs as the system, with no user — it cannot be combined with --as or --claims." };
        }

        if (functionPath.startsWith(ADMIN_PREFIX)) {
            return { error: `--internal is for the app's own functions — run ${functionPath} without it.` };
        }

        return { mode: "internal" };
    }

    const runAs = as !== undefined && as !== "";

    // `--claims` only travels inside the `runAs` envelope. Without a non-empty
    // `--as` it was parsed and then dropped on the floor: the command made an
    // ANONYMOUS call and exited 0, which is an authoritative-looking wrong answer
    // for exactly the person debugging a claims-gated procedure.
    if (claims !== undefined && !runAs) {
        return { error: "--claims requires --as <userId> — extra identity claims only travel inside the admin-gated `runAs` dispatch." };
    }

    return { mode: runAs ? "as" : "plain" };
};

const runRpcCommand = async (options: RunCommandOptions): Promise<RunCommandResult> => {
    const cwd = options.cwd ?? process.cwd();
    // In `--format json` mode every human line — the POST echo, the pretty-printed
    // body `readAndLogBody` logs, the denial hint — moves to stderr so
    // stdout carries only the result document.
    const { logger } = options;
    const resolved = resolveRunMode(options);

    if ("error" in resolved) {
        logger.error(resolved.error);

        return { body: undefined, code: EXIT_CODE.USAGE, error: resolved.error, requestUrl: options.url ?? "" };
    }

    const { mode } = resolved;
    // A forged identity, a system run and the reserved admin paths all travel with
    // the full-access admin bearer, which changes how the target may be chosen.
    const needsBearer = mode !== "plain" || options.functionPath.startsWith(ADMIN_PREFIX);

    const baseUrl = resolveRunTarget({ cwd, logger, needsBearer, url: options.url });

    if (baseUrl === undefined) {
        // `resolveRunTarget` logged why the target was refused.
        return { body: undefined, code: EXIT_CODE.USAGE, error: "could not resolve a usable worker URL", requestUrl: options.url ?? "" };
    }

    const requestUrl = `${baseUrl}/_lunora/rpc`;

    const fetchImpl: FetchLike = options.fetchImpl ?? adminFetch;

    const parsed = parseRunPayloads(options, logger);

    if (parsed === undefined) {
        // `parseRunPayloads` logged which flag could not be read.
        return { body: undefined, code: EXIT_CODE.USAGE, error: "could not parse --args / --claims as JSON", requestUrl };
    }

    const { source, token } = needsBearer ? await resolveAdminCredential({ cwd, token: options.token, url: baseUrl }) : {};

    if (needsBearer && token === undefined) {
        const message =
            "admin token required — pass --token, set LUNORA_ADMIN_TOKEN, or add it to .dev.vars (local targets only); behind Cloudflare Access, `lunora access login <url> --client-id <id>`";

        logger.error(message);

        return { body: undefined, code: EXIT_CODE.AUTH, error: message, requestUrl };
    }

    if (token !== undefined) {
        logger.debug?.(`admin bearer from ${describeAdminTokenSource(source)}`);
    }

    const headers: Record<string, string> = {
        "content-type": "application/json",
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    };

    const payload = buildEnvelope({ args: parsed.args, claims: parsed.claims, mode, options });

    const modeLabels: Record<RunMode, string> = { as: ` (as ${options.as ?? ""})`, internal: " (internal)", plain: "" };

    logger.info(`POST ${requestUrl} -> ${options.functionPath}${modeLabels[mode]}`);

    const response = await fetchImpl(requestUrl, {
        body: JSON.stringify(payload),
        headers,
        method: "POST",
    });

    const body = await readAndLogBody(response, logger);

    hintOnDenial(logger, { body, mode, status: response.status });

    return {
        body,
        // The worker already said which failure this was — a 403 shard denial and
        // a 429 are different answers, and the taxonomy maps them.
        code: response.ok ? 0 : exitCodeForStatus(response.status),
        error: response.ok ? undefined : `${options.functionPath} failed: HTTP ${String(response.status)}`,
        requestUrl,
    };
};

/** `lunora run <functionPath>` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<RunRpcOptions> = defineHandler<RunRpcOptions, RunCommandData>(async ({ argument, cwd, format, logger, options }) => {
    const functionPath = argument[0];

    if (!functionPath) {
        const message = "missing function path. Usage: lunora run <functionPath> [--args <json>]";

        logger.error(message);

        return { code: EXIT_CODE.USAGE, error: message };
    }

    const result = await runRpcCommand({
        args: options.args,
        as: options.as,
        claims: options.claims,
        cwd,
        format,
        functionPath,
        internal: options.internal,
        logger,
        shard: options.shard,
        token: options.token,
        url: options.url,
    });

    return {
        code: result.code,
        data: { functionPath, requestUrl: result.requestUrl, result: result.body },
        error: result.error,
    };
});

export { execute };
export type { FetchLike, RunCommandData, RunCommandOptions, RunCommandResult };
export { readAndLogBody, runRpcCommand };
