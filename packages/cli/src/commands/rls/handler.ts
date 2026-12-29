import { decodeWire, encodeWire, isPlainObject } from "@lunora/wire";

import { displaySafe, displaySafeJson } from "../../../../../shared/display-safe";
import { resolveAdminCredential } from "../../util/admin-token";
import { adminFetch, resolveAdminBaseUrl } from "../../util/admin-url";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE, exitCodeForStatus } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { OutputFormat } from "../../util/output-format";
import { resolveProductionTarget } from "../../util/resolve-target";
import type { FetchLike } from "../run/handler";
import type { RlsOptions } from "./index";

/** Answered by the worker itself from the procedure's policies; see `@lunora/runtime`'s `explain-access-rpc`. */
const EXPLAIN_ACCESS_OP = "__lunora_admin__:explainAccess";

const RLS_SUBCOMMANDS = ["explain"] as const;

/** One policy's part, as `@lunora/server`'s `PolicyEvaluation` reports it. Only the fields printed are typed. */
interface PolicyEvaluation {
    decision?: unknown;
    index: number;
    reason: string;
    verdict: string;
}

/** The explanation the op returns (the server's procedure-level explanation). Only the fields printed are typed. */
interface AccessExplanation {
    allowed: boolean;
    decision: "allow" | "deny" | "filter";
    filter?: unknown;
    reason: string;
    /** `step` is the step's 1-based place in the chain: a write that stops early leaves out the steps it never ran. */
    steps: ReadonlyArray<{ evaluated: ReadonlyArray<PolicyEvaluation>; step: number }>;
}

interface RlsCommandOptions {
    /** JSON identity claims. */
    claims?: string;
    /** Project root, so the running dev server's recorded URL can be found when `--url` is absent. */
    cwd?: string;
    /** Positional arguments after the subcommand; any is a usage error. */
    extraArguments?: ReadonlyArray<string>;
    fetchImpl?: FetchLike;
    format?: OutputFormat;
    functionPath?: string;
    /** `url` was read from `.lunora/project.json`, not given as `--url`: a remote one then needs `--yes`. */
    linked?: boolean;
    logger: Logger;
    nextRow?: string;
    operation?: string;
    prod?: boolean;
    row?: string;
    subcommand?: string;
    table?: string;
    token?: string;
    url?: string;
    userId?: string;
    /** `--yes`: accept a linked `--prod` target off this machine. */
    yes?: boolean;
}

interface RlsCommandResult {
    code: number;
    error?: string;
    explanation?: AccessExplanation;
}

const rlsFailure = (logger: Logger, error: string, code: number): RlsCommandResult => {
    logger.error(error);

    return { code, error };
};

/**
 * Parse a JSON-object flag into `value`, or say why it is not one. Wire-decoded, as the Studio's
 * fields are, so a `v.bigint()` or `v.bytes()` column can be given in its tagged form.
 */
const parseObjectFlag = (name: string, raw: string | undefined): { error?: string; value?: Record<string, unknown> } => {
    if (raw === undefined) {
        return {};
    }

    try {
        const parsed: unknown = decodeWire(JSON.parse(raw));

        // A tag that decodes to a Date, Map or bytes is no object of fields: the worker refuses it too.
        if (isPlainObject(parsed)) {
            return { value: parsed };
        }
    } catch {
        // Reported below with the same message as a non-object.
    }

    return { error: `--${name} must be a JSON object` };
};

/** Why the invocation is malformed before any flag value is read, if it is. */
const usageError = (options: RlsCommandOptions): string | undefined => {
    if (options.extraArguments !== undefined && options.extraArguments.length > 0) {
        return `rls: unexpected argument "${options.extraArguments.join(" ")}" after "${options.subcommand ?? ""}"`;
    }

    if (!RLS_SUBCOMMANDS.includes(options.subcommand as (typeof RLS_SUBCOMMANDS)[number])) {
        return `rls: unknown subcommand "${options.subcommand ?? ""}" — expected ${RLS_SUBCOMMANDS.join(" | ")}`;
    }

    if (options.functionPath === undefined || options.table === undefined || options.operation === undefined) {
        return "rls explain needs --function, --table and --operation";
    }

    // The worker refuses this too; caught here so no token or worker is needed to learn it.
    if (options.claims !== undefined && (options.userId ?? "").trim() === "") {
        return "rls explain --claims needs --user: the claims belong to a signed-in caller, and the anonymous caller has none";
    }

    return undefined;
};

/** The rows a write needs and was not given. The worker refuses these too; caught here so no token or worker is needed to learn it. */
const missingRowError = (operation: string | undefined, row: object | undefined, nextRow: object | undefined): string | undefined => {
    if (operation !== "read" && row === undefined) {
        return `rls explain --operation ${operation ?? ""} needs --row: the document an insert passes, or the current row`;
    }

    return operation === "update" && nextRow === undefined ? "rls explain --operation update needs --next-row: the row after the update" : undefined;
};

/** The explanation as text: the verdict, its reason, and each step's policies by position. */
const formatExplanation = (explanation: AccessExplanation): string => {
    const lines = [`${displaySafe(explanation.decision.toUpperCase())}: ${displaySafe(explanation.reason)}`];

    if (explanation.decision === "filter") {
        lines.push(`  reads are narrowed to: ${displaySafeJson(explanation.filter)}`);
    }

    explanation.steps.forEach((step) => {
        if (explanation.steps.length > 1) {
            lines.push(`  rls() step ${String(step.step)}:`);
        }

        if (step.evaluated.length === 0) {
            lines.push("    no policy for this table and operation ran");
        }

        for (const evaluation of step.evaluated) {
            lines.push(`    policy #${displaySafe(evaluation.index)}  ${displaySafe(evaluation.verdict)}  ${displaySafe(evaluation.reason)}`);
        }
    });

    return lines.join("\n");
};

/** The error message out of the worker's `{ error: { message } }` envelope, else the raw body. */
const errorText = (text: string): string => {
    try {
        const message = (JSON.parse(text) as { error?: { message?: unknown } }).error?.message;

        return typeof message === "string" ? message : text;
    } catch {
        return text;
    }
};

/**
 * `lunora rls explain` core: POST the `explainAccess` admin op, which answers from the
 * procedure's own policies through `@lunora/server`'s `explainProcedureAccess`, and print
 * the decision. The op runs no procedure and reads no stored row.
 */
const runRlsCommand = async (options: RlsCommandOptions): Promise<RlsCommandResult> => {
    const { logger } = options;

    const usage = usageError(options);

    if (usage !== undefined) {
        return rlsFailure(logger, usage, EXIT_CODE.USAGE);
    }

    const parsed = {
        claims: parseObjectFlag("claims", options.claims),
        nextRow: parseObjectFlag("next-row", options.nextRow),
        row: parseObjectFlag("row", options.row),
    };
    const invalid =
        Object.values(parsed).find((flag) => flag.error !== undefined)?.error ?? missingRowError(options.operation, parsed.row.value, parsed.nextRow.value);

    if (invalid !== undefined) {
        return rlsFailure(logger, invalid, EXIT_CODE.USAGE);
    }

    if (options.prod && options.url === undefined) {
        return rlsFailure(logger, "--prod needs --url or a project linked to production with `lunora link`", EXIT_CODE.USAGE);
    }

    const baseUrl = resolveAdminBaseUrl(options.url, logger, options.cwd, { linked: options.linked, prod: options.prod, yes: options.yes });

    if (baseUrl === undefined) {
        // `resolveAdminBaseUrl` logged the reason it refused the target.
        return { code: EXIT_CODE.USAGE, error: "could not resolve a usable worker URL" };
    }

    const { token } = await resolveAdminCredential({ cwd: options.cwd ?? process.cwd(), token: options.token, url: baseUrl });

    if (!token) {
        return rlsFailure(
            logger,
            "admin token required — pass --token, set LUNORA_ADMIN_TOKEN, or add it to .dev.vars (local targets only); behind Cloudflare Access, `lunora access login <url> --client-id <id>`",
            EXIT_CODE.AUTH,
        );
    }

    const args = {
        functionPath: options.functionPath,
        operation: options.operation,
        table: options.table,
        ...(options.userId === undefined ? {} : { userId: options.userId }),
        ...(parsed.claims.value === undefined ? {} : { identity: parsed.claims.value }),
        ...(parsed.row.value === undefined ? {} : { row: parsed.row.value }),
        ...(parsed.nextRow.value === undefined ? {} : { nextRow: parsed.nextRow.value }),
    };
    const fetchImpl: FetchLike = options.fetchImpl ?? adminFetch;
    const response = await fetchImpl(`${baseUrl}/_lunora/rpc`, {
        body: JSON.stringify({ args: encodeWire(args), functionPath: EXPLAIN_ACCESS_OP }),
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        method: "POST",
    });
    const text = await response.text();

    if (!response.ok) {
        return rlsFailure(logger, `rls explain failed: HTTP ${String(response.status)}: ${displaySafe(errorText(text))}`, exitCodeForStatus(response.status));
    }

    let explanation: AccessExplanation | undefined;

    try {
        // Left wire-encoded: both outputs are JSON, where a decoded bigint throws and bytes lose their type.
        explanation = (JSON.parse(text) as { result?: unknown }).result as AccessExplanation | undefined;
    } catch {
        return rlsFailure(logger, `rls explain failed: worker returned non-JSON: ${displaySafe(text)}`, 1);
    }

    if (typeof explanation?.decision !== "string" || !Array.isArray(explanation.steps)) {
        return rlsFailure(logger, "rls explain failed: the worker returned no explanation (does it predate the explainAccess op?)", 1);
    }

    if (options.format !== "json") {
        logger.info(formatExplanation(explanation));
    }

    return { code: 0, explanation };
};

/** `lunora rls` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<RlsOptions> = defineHandler<RlsOptions, AccessExplanation>(
    async ({ argument, cwd, format, logger, options, rawArgv, rawUnknown }) => {
        // Cerebro hands a string option given without a value through as null, which the checks below
        // would read as absent: a bare --url would fall back to the local worker, a bare --user to the
        // anonymous caller.
        const valueless = Object.entries(options as Record<string, unknown>).flatMap(([name, value]) =>
            value === null ? [`--${name.replaceAll(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`)}`] : [],
        );

        if (valueless.length > 0) {
            const error = `rls explain: ${[...new Set(valueless)].join(", ")} needs a value`;

            logger.error(error);

            return { code: EXIT_CODE.USAGE, error };
        }

        const separator = rawArgv.indexOf("--");
        // Cerebro reads any inline value but "false" as true, so a typo such as --prod=flase would
        // target production.
        const invalidProductionFlag = (separator === -1 ? rawArgv : rawArgv.slice(0, separator)).find(
            (token) => token.startsWith("--prod=") && token !== "--prod=true" && token !== "--prod=false",
        );

        if (invalidProductionFlag !== undefined) {
            const error = `rls explain: ${invalidProductionFlag} is not a boolean: write --prod, --prod=true or --prod=false`;

            logger.error(error);

            return { code: EXIT_CODE.USAGE, error };
        }

        // Cerebro still parses an option written after `--` (`-- --prod=false` turns --prod off), so every
        // token there is refused as an extra argument rather than let it retarget the request. A mistyped
        // option (`--usr ada`) stops the parser, which sets it and what follows aside rather than refusing it.
        const result = await runRlsCommand({
            claims: options.claims,
            cwd,
            extraArguments: [
                ...new Set([...argument.slice(1), ...rawUnknown.filter((token) => token !== "--"), ...(separator === -1 ? [] : rawArgv.slice(separator + 1))]),
            ],
            format,
            functionPath: options.function,
            logger,
            nextRow: options.nextRow,
            operation: options.operation,
            prod: options.prod,
            row: options.row,
            subcommand: argument[0],
            table: options.table,
            token: options.token,
            ...resolveProductionTarget({ cwd, prod: options.prod === true, url: options.url }),
            userId: options.user,
            yes: options.yes === true,
        });

        return { code: result.code, data: result.explanation, error: result.error };
    },
);

export type { AccessExplanation, RlsCommandOptions, RlsCommandResult };
export { type FetchLike } from "../run/handler";
export { execute, formatExplanation, runRlsCommand };
