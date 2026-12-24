import type { FileHandle } from "node:fs/promises";
import { open, rm } from "node:fs/promises";
import { resolve } from "node:path";

import type { AdminTokenScope } from "../../../../../shared/admin-token-scope";
import { ADMIN_TOKEN_SCOPES, isAdminTokenScope } from "../../../../../shared/admin-token-scope";
import { displaySafe } from "../../../../../shared/display-safe";
import { resolveAdminCredential } from "../../util/admin-token";
import { adminFetch, resolveAdminBaseUrl } from "../../util/admin-url";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE, exitCodeForStatus } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { OutputFormat } from "../../util/output-format";
import { resolveProductionTarget } from "../../util/resolve-target";
import type { FetchLike } from "../run/handler";
import type { AdminTokenOptions } from "./index";

const ADMIN_TOKENS_PATH = "/_lunora/admin/tokens";

const DAY_MS = 86_400_000;

const MINUTE_MS = 60_000;

/** How long a rotated token keeps working, so the jobs that hold it can be given the new one. */
const DEFAULT_GRACE_MINUTES = 60;

const MAX_GRACE_MINUTES = 525_600;

const SUBCOMMANDS = ["create", "list", "revoke", "rotate"] as const;

type Subcommand = (typeof SUBCOMMANDS)[number];

/** Owner read and write only: the file holds a live credential. */
const OUTPUT_MODE = 0o600;

/** The server's limit on a token name. */
const MAX_NAME_LENGTH = 64;

/** The counter a rotation appends. Longer digit runs are left alone: they are dates or ids, not a counter. */
const ROTATION_SUFFIX = /-(\d{1,3})$/u;

interface AdminTokenCommandOptions {
    cwd?: string;
    expiresDays?: number;
    fetchImpl?: FetchLike;
    format?: OutputFormat;
    /** For `rotate`: minutes the old token keeps working. `0` revokes it at once. */
    graceMinutes?: number;
    /** `url` was read from `.lunora/project.json`, not given as `--url`: a remote one then needs `--yes`. */
    linked?: boolean;
    logger: Logger;
    name?: string;
    now?: () => number;
    /** Opens the `--output` file; a test replaces it to make the write fail. */
    openFile?: typeof open;
    /** Write the secret to this new file: instead of printing it for `create`, and required for `rotate`. */
    output?: string;
    prod?: boolean;
    /** For `create`: the comma-separated scopes the token gets, as typed. */
    scope?: string;
    subcommand: string | undefined;
    token?: string;
    url?: string;
    /** `--yes`: accept a linked `--prod` target off this machine. */
    yes?: boolean;
}

interface AdminTokenCommandResult {
    code: number;
    data?: unknown;
    error?: string;
}

interface TokenRow {
    createdAt: number;
    expiresAt?: number;
    lastUsedAt?: number;
    name: string;
    /** Revoked, but the row still holds the name: revoke again to clear it. */
    revoked?: boolean;
    scopes?: string[];
}

const failure = (logger: Logger, error: string, code: number): AdminTokenCommandResult => {
    logger.error(error);

    return { code, error };
};

const when = (epochMs: number | undefined, fallback: string): string => (epochMs === undefined ? fallback : new Date(epochMs).toISOString());

/** The `--scope` list. Absent is no scopes; an unknown name is refused before anything is sent. */
const parseScopes = (scope: string | undefined): { error: string } | { scopes: AdminTokenScope[] } => {
    const names = (scope ?? "")
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== "");
    const unknown = names.filter((name) => !isAdminTokenScope(name));

    if (unknown.length > 0) {
        return { error: `unknown scope ${unknown.join(", ")} — expected ${ADMIN_TOKEN_SCOPES.join(", ")}` };
    }

    return { scopes: [...new Set(names.filter(isAdminTokenScope))] };
};

const report = (logger: Logger, subcommand: Subcommand, data: Record<string, unknown>, name: string | undefined): void => {
    if (subcommand === "create" || subcommand === "rotate") {
        if (typeof data.output === "string") {
            logger.success(`created admin token "${displaySafe(data.name)}" and wrote it to ${data.output}`);
        } else {
            logger.success(`created admin token "${displaySafe(data.name)}" — copy it now, it is not shown again:`);
            logger.info(displaySafe(data.token));
        }

        if (Array.isArray(data.scopes) && data.scopes.length > 0) {
            logger.info(`scopes: ${displaySafe(data.scopes.map(String).join(", "))}`);
        }

        return;
    }

    if (subcommand === "revoke") {
        logger.success(`revoked admin token "${String(name)}"`);

        return;
    }

    const tokens = (data.tokens ?? []) as TokenRow[];

    if (tokens.length === 0) {
        logger.info("no named admin tokens");
    }

    for (const row of tokens) {
        const scopes = row.scopes === undefined || row.scopes.length === 0 ? "" : `  scopes ${displaySafe(row.scopes.join(","))}`;

        logger.info(
            `${displaySafe(row.name)}  created ${when(row.createdAt, "?")}  last used ${when(row.lastUsedAt, "never")}  expires ${when(row.expiresAt, "never")}${scopes}${row.revoked === true ? "  revoked (its row still holds the name: revoke it again to free it)" : ""}`,
        );
    }
};

interface IssueRequest {
    expiresAt?: number;
    name: string;
    scopes: ReadonlyArray<string>;
}

type Answer = { code: number; error: string; ok: false; status: number } | { data: Record<string, unknown>; ok: true };

type Send = (method: "DELETE" | "GET" | "POST", query?: string, issue?: IssueRequest) => Promise<Answer>;

/** With `createdAt` the server refuses when the name now belongs to another token; with `graceMs` the token ends that much later. */
const revokeQuery = (name: string, createdAt?: unknown, graceMs = 0): string =>
    `?name=${encodeURIComponent(name)}${typeof createdAt === "number" ? `&createdAt=${String(createdAt)}` : ""}${graceMs > 0 ? `&graceMs=${String(graceMs)}` : ""}`;

const createSender =
    (options: AdminTokenCommandOptions, subcommand: Subcommand, baseUrl: string, token: string): Send =>
    async (method, query, issue) => {
        const response = await (options.fetchImpl ?? adminFetch)(`${baseUrl}${ADMIN_TOKENS_PATH}${query ?? ""}`, {
            body:
                issue === undefined
                    ? undefined
                    : JSON.stringify({ expiresAt: issue.expiresAt, name: issue.name, ...(issue.scopes.length === 0 ? {} : { scopes: issue.scopes }) }),
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            method,
        });
        const text = await response.text();
        const { status } = response;

        if (!response.ok) {
            return {
                code: exitCodeForStatus(status),
                error: `admin-token ${subcommand} failed: HTTP ${String(status)}: ${displaySafe(text)}`,
                ok: false,
                status,
            };
        }

        try {
            return { data: JSON.parse(text) as Record<string, unknown>, ok: true };
        } catch {
            // A create's answer may hold the new secret even when it cannot be parsed, so its body is not quoted.
            const quoted = issue === undefined ? `: ${displaySafe(text)}` : "";

            return { code: EXIT_CODE.FAILURE, error: `admin-token ${subcommand} failed: worker returned non-JSON${quoted}`, ok: false, status };
        }
    };

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Revoke a token whose secret did not reach the user, so no live credential is left that nobody holds.
 * Returns what to tell them.
 */
const withdraw = async (send: Send, name: string, createdAt: unknown): Promise<string> => {
    const byHand = `it may still be live; revoke it with \`lunora admin-token revoke ${name}\``;

    // Without it the revoke would go by name alone, and the name may belong to someone else's token by now.
    if (typeof createdAt !== "number") {
        return `the worker did not identify the new token, so nothing was revoked. If \`lunora admin-token list\` shows "${name}" from this run, ${byHand}`;
    }

    try {
        const answer = await send("DELETE", revokeQuery(name, createdAt));

        return answer.ok ? `the new token "${name}" was revoked` : `the new token "${name}" could not be revoked: ${byHand}`;
    } catch {
        return `the new token "${name}" could not be revoked: ${byHand}`;
    }
};

/** Create a token and deliver its secret: to the `--output` file, or in the returned data for the caller to print. */
const issueToken = async (send: Send, issue: IssueRequest, options: AdminTokenCommandOptions): Promise<AdminTokenCommandResult> => {
    const { logger } = options;
    const output = options.output === undefined ? undefined : resolve(options.cwd ?? process.cwd(), options.output);
    let handle: FileHandle | undefined;

    if (output !== undefined) {
        try {
            // Reserved before the token exists, so a path that cannot be used costs nothing. `wx` refuses an
            // existing file and a symlink, so the secret never lands in a file someone else prepared.
            handle = await (options.openFile ?? open)(output, "wx", OUTPUT_MODE);
        } catch (error) {
            const exists = (error as NodeJS.ErrnoException).code === "EEXIST";

            return failure(
                logger,
                exists
                    ? `--output ${output} already exists; no token was created`
                    : `could not create --output ${output}: ${messageOf(error)}; no token was created`,
                EXIT_CODE.USAGE,
            );
        }
    }

    /** Remove the reserved file. Never throws, since a token may still have to be revoked: returns what to add to the error instead. */
    const discardFile = async (): Promise<string> => {
        if (handle === undefined || output === undefined) {
            return "";
        }

        // The failure being reported is the one that matters; a close that fails too adds nothing.
        await handle.close().catch(() => undefined);

        try {
            await rm(output, { force: true });

            return "";
        } catch (error) {
            return `; ${output} could not be removed: ${messageOf(error)}`;
        }
    };

    let answer: Answer;

    try {
        answer = await send("POST", undefined, issue);
    } catch (error) {
        answer = { code: EXIT_CODE.FAILURE, error: messageOf(error), ok: false, status: 0 };
    }

    if (!answer.ok) {
        const leftover = await discardFile();

        // Only a 4xx says no token was made. Nothing is revoked here: the name may belong to someone else's token.
        const refused = answer.status >= 400 && answer.status < 500;
        const unsure = `; a token named "${issue.name}" may exist now. Check \`lunora admin-token list\`, and if this run created it, remove it with \`lunora admin-token revoke ${issue.name}\``;

        return failure(logger, `${answer.error}${refused ? "" : unsure}${leftover}`, answer.code);
    }

    const { token, ...created } = answer.data;

    // The secret is shown once and cannot be recovered from `list`, so success without it is a failure.
    if (typeof token !== "string" || token.length === 0) {
        const leftover = await discardFile();

        return failure(
            logger,
            `the worker's answer did not include the created token; ${await withdraw(send, issue.name, created.createdAt)}${leftover}`,
            EXIT_CODE.FAILURE,
        );
    }

    if (handle === undefined) {
        return { code: EXIT_CODE.SUCCESS, data: answer.data };
    }

    try {
        await handle.writeFile(token);
        // A full disk can surface only here or on close, and a rotation ends the old token right after.
        await handle.sync();
        await handle.close();
    } catch (error) {
        const leftover = await discardFile();

        return failure(
            logger,
            `could not write the token to ${String(output)}: ${messageOf(error)}; ${await withdraw(send, issue.name, created.createdAt)}${leftover}`,
            EXIT_CODE.FAILURE,
        );
    }

    return { code: EXIT_CODE.SUCCESS, data: { ...created, output } };
};

/** The next unused name for a rotation: `ci` becomes `ci-2`, then `ci-3`. A name is unique, so both tokens need one while they overlap. */
const nextName = (name: string, taken: ReadonlySet<string>): string => {
    const counter = ROTATION_SUFFIX.exec(name)?.[1];
    const base = counter === undefined ? name : name.slice(0, -(counter.length + 1));
    let next = counter === undefined ? 2 : Number(counter) + 1;

    for (;;) {
        const suffix = `-${String(next)}`;
        const candidate = `${base.slice(0, MAX_NAME_LENGTH - suffix.length)}${suffix}`;

        if (!taken.has(candidate)) {
            return candidate;
        }

        next += 1;
    }
};

/**
 * End the token a rotation replaced, and only that one: its `expiresAt` after a grace period, none when it was revoked at once.
 * `graceIgnored` when a grace period was asked for and the worker revoked anyway, as one that predates it does.
 */
const endReplaced = async (
    send: Send,
    old: TokenRow,
    graceMinutes: number,
): Promise<{ code: number; error: string } | { expiresAt?: number; graceIgnored?: boolean }> => {
    const { name } = old;
    const graceMs = Math.round(graceMinutes * MINUTE_MS);
    const unsure = (reason: string): string => `"${name}" was not revoked and may still be live: ${reason}. Run \`lunora admin-token revoke ${name}\``;

    try {
        const answer = await send("DELETE", revokeQuery(name, old.createdAt, graceMs));

        if (answer.ok) {
            return typeof answer.data.expiresAt === "number" ? { expiresAt: answer.data.expiresAt } : { graceIgnored: graceMs > 0 };
        }

        // Someone else revoking it in between is the outcome this run wanted.
        if (answer.status === 404) {
            return {};
        }

        return {
            code: answer.code,
            error:
                answer.status === 409
                    ? `"${name}" now belongs to another token, so nothing was revoked. Check \`lunora admin-token list\``
                    : unsure(answer.error),
        };
    } catch (error) {
        return { code: EXIT_CODE.FAILURE, error: unsure(messageOf(error)) };
    }
};

const rotateToken = async (send: Send, name: string, options: AdminTokenCommandOptions, expiresAt: number | undefined): Promise<AdminTokenCommandResult> => {
    const { logger } = options;
    const listed = await send("GET");

    if (!listed.ok) {
        return failure(logger, listed.error, listed.code);
    }

    const tokens = (listed.data.tokens ?? []) as TokenRow[];
    const old = tokens.find((row) => row.name === name);

    if (old === undefined) {
        return failure(logger, `no admin token named "${name}"`, EXIT_CODE.NOT_FOUND);
    }

    if (old.revoked === true) {
        return failure(logger, `admin token "${name}" is already revoked; create a new one instead`, EXIT_CODE.CONFLICT);
    }

    const lifetime = old.expiresAt === undefined ? undefined : old.expiresAt - old.createdAt;
    const issued = await issueToken(
        send,
        {
            expiresAt: expiresAt ?? (lifetime === undefined ? undefined : (options.now ?? Date.now)() + lifetime),
            name: nextName(name, new Set(tokens.map((row) => row.name))),
            scopes: old.scopes ?? [],
        },
        options,
    );

    if (issued.data === undefined) {
        logger.info(`"${name}" still works`);

        return { ...issued, error: `${String(issued.error)}; "${name}" still works` };
    }

    const data: Record<string, unknown> = { ...(issued.data as Record<string, unknown>), replaced: name };

    if (options.format !== "json") {
        report(logger, "rotate", data, name);
    }

    const ended = await endReplaced(send, old, options.graceMinutes ?? DEFAULT_GRACE_MINUTES);

    if ("error" in ended) {
        return { ...failure(logger, `the replacement was created, but ${ended.error}`, ended.code), data };
    }

    if (ended.expiresAt !== undefined) {
        data.replacedExpiresAt = ended.expiresAt;
    }

    if (ended.graceIgnored === true) {
        logger.warn(
            `the worker ignored the grace period and revoked "${name}" now: deploy it with this Lunora version. Move the jobs that use "${name}" at once`,
        );
    }

    if (options.format !== "json") {
        logger.success(
            ended.expiresAt === undefined
                ? `revoked admin token "${name}"; it stops working within 30 seconds`
                : `"${name}" stops working at ${when(ended.expiresAt, "?")}`,
        );
    }

    return { code: EXIT_CODE.SUCCESS, data };
};

/** What is wrong with the flags a rotation needs, or that only a rotation takes. */
const rotationProblem = ({ graceMinutes, output }: AdminTokenCommandOptions, subcommand: Subcommand): string | undefined => {
    if (subcommand !== "rotate") {
        return graceMinutes === undefined ? undefined : "--grace-minutes applies to `admin-token rotate` only";
    }

    if (output === undefined) {
        return "admin-token rotate: --output <file> is required; the new token is written there and never printed";
    }

    return graceMinutes === undefined || (graceMinutes >= 0 && graceMinutes <= MAX_GRACE_MINUTES)
        ? undefined
        : `--grace-minutes must be between 0 and ${String(MAX_GRACE_MINUTES)}`;
};

/** The usage refusal for input that cannot be sent: a missing name, a bad expiry, a flag on the wrong verb, or `--prod` without `--url`. */
const inputRefusal = (options: AdminTokenCommandOptions, subcommand: Subcommand): AdminTokenCommandResult | undefined => {
    const { logger } = options;

    if (subcommand !== "list" && (options.name === undefined || options.name === "")) {
        return failure(logger, `admin-token ${subcommand}: a token name is required`, EXIT_CODE.USAGE);
    }

    if (options.expiresDays !== undefined && (!Number.isFinite(options.expiresDays) || options.expiresDays <= 0)) {
        return failure(logger, "--expires-days must be a positive number", EXIT_CODE.USAGE);
    }

    if (options.scope !== undefined && subcommand !== "create") {
        return failure(logger, "--scope applies to `admin-token create` only", EXIT_CODE.USAGE);
    }

    if (options.output !== undefined && subcommand !== "create" && subcommand !== "rotate") {
        return failure(logger, "--output applies to `admin-token create` and `admin-token rotate` only", EXIT_CODE.USAGE);
    }

    const rotation = rotationProblem(options, subcommand);

    if (rotation !== undefined) {
        return failure(logger, rotation, EXIT_CODE.USAGE);
    }

    const parsed = parseScopes(options.scope);

    if ("error" in parsed) {
        return failure(logger, `admin-token create: ${parsed.error}`, EXIT_CODE.USAGE);
    }

    if (options.prod && options.url === undefined) {
        return failure(logger, "--prod needs --url or a project linked to production with `lunora link`", EXIT_CODE.USAGE);
    }

    return undefined;
};

/** `lunora admin-token` core. Every call goes to `/_lunora/admin/tokens`, which only the root admin token may use. */
const runAdminTokenCommand = async (options: AdminTokenCommandOptions): Promise<AdminTokenCommandResult> => {
    const { logger } = options;
    const subcommand = SUBCOMMANDS.find((candidate) => candidate === options.subcommand);

    if (subcommand === undefined) {
        return failure(logger, `admin-token: unknown subcommand "${options.subcommand ?? ""}" — expected ${SUBCOMMANDS.join(" | ")}`, EXIT_CODE.USAGE);
    }

    const refusal = inputRefusal(options, subcommand);

    if (refusal !== undefined) {
        return refusal;
    }

    const parsed = parseScopes(options.scope);
    const scopes = "scopes" in parsed ? parsed.scopes : [];

    const baseUrl = resolveAdminBaseUrl(options.url, logger, options.cwd, { linked: options.linked, prod: options.prod, yes: options.yes });

    if (baseUrl === undefined) {
        return { code: EXIT_CODE.USAGE, error: "could not resolve a usable worker URL" };
    }

    const { token } = await resolveAdminCredential({ cwd: options.cwd ?? process.cwd(), token: options.token, url: baseUrl });

    if (!token) {
        return failure(
            logger,
            "root admin token required — pass --token, set LUNORA_ADMIN_TOKEN, or add it to .dev.vars (local targets only); behind Cloudflare Access, `lunora access login <url> --client-id <id>`",
            EXIT_CODE.AUTH,
        );
    }

    const send = createSender(options, subcommand, baseUrl, token);
    const name = options.name ?? "";
    const expiresAt = options.expiresDays === undefined ? undefined : (options.now ?? Date.now)() + options.expiresDays * DAY_MS;

    if (subcommand === "rotate") {
        return rotateToken(send, name, options, expiresAt);
    }

    let result: AdminTokenCommandResult;

    if (subcommand === "create") {
        result = await issueToken(send, { expiresAt, name, scopes }, options);
    } else {
        const answer = subcommand === "list" ? await send("GET") : await send("DELETE", revokeQuery(name));

        result = answer.ok ? { code: EXIT_CODE.SUCCESS, data: answer.data } : failure(logger, answer.error, answer.code);
    }

    if (result.data !== undefined && options.format !== "json") {
        report(logger, subcommand, result.data as Record<string, unknown>, name);
    }

    return result;
};

/** `lunora admin-token` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<AdminTokenOptions> = defineHandler<AdminTokenOptions, unknown>(async ({ argument, cwd, format, logger, options }) => {
    const result = await runAdminTokenCommand({
        cwd,
        expiresDays: options.expiresDays,
        format,
        graceMinutes: options.graceMinutes,
        logger,
        name: argument[1],
        output: options.output,
        prod: options.prod,
        scope: options.scope,
        subcommand: argument[0],
        token: options.token,
        ...resolveProductionTarget({ cwd, prod: options.prod === true, url: options.url }),
        yes: options.yes === true,
    });

    return { code: result.code, data: result.data, error: result.error };
});

export { execute, runAdminTokenCommand };
export type { AdminTokenCommandOptions, AdminTokenCommandResult };
