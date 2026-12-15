/**
 * `lunora pull --from <env>` — copy a deployed environment's shard data into the local dev server, so local
 * function code runs against real rows.
 *
 * It is a snapshot on purpose. Cloudflare has no remote Durable Object binding a local shard could use (wrangler's
 * `durable_objects` schema has no `remote` field), a remote one would run the DEPLOYED class code rather than the
 * local functions, and a shard's SQLite API is synchronous, so its storage cannot be proxied over the network
 * (plan 797). Reading the deployed worker's admin export and replaying it into the local worker's admin import
 * reuses two endpoints that already exist and keeps local OCC, transactions and live queries intact.
 *
 * Safety: the deployed worker is only ever read (`/_lunora/admin/export`), and the import target is always the
 * local dev server — there is no flag that points it anywhere else. `--from` has no default, so production is
 * read only when the user names it.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

import { liveRemoteD1Bindings } from "@lunora/config/cloudflare";
import { join } from "@visulima/path";

import { isLoopbackTarget, readDevVariablesToken, resolveAdminBearer } from "../../util/admin-token";
import { normalizeAdminBaseUrl, resolveAdminBaseUrl } from "../../util/admin-url";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { CommandResult, OutputFormat } from "../../util/output-format";
import { writePulledSnapshot } from "../../util/pulled-snapshot";
import { resolveProductionWorkerUrl, resolveWorkerUrl } from "../../util/resolve-target";
import guardCleanup from "../../util/termination-guard";
import { runExportCommand } from "./export";
import type { ImportCommandData } from "./import";
import { runImportCommand } from "./import";
import type { StreamingFetchLike } from "./shared";

const PRODUCTION = "production";

interface PullCommandOptions {
    /** Ask before replacing local rows. Defaults to the TUI prompt on a TTY. */
    confirm?: (prompt: string) => Promise<boolean>;
    cwd: string;
    /** Read the snapshot and print what replacing the local rows would do; write nothing locally. */
    dryRun?: boolean;
    fetchImpl?: StreamingFetchLike;
    format?: OutputFormat;
    /** The environment to read from. Required: there is no default, so production is never read by accident. */
    from?: string;
    logger: Logger;
    /** Comma-separated table allowlist; omit for every table. */
    tables?: string;
    /** The deployed worker's admin bearer (else `LUNORA_ADMIN_TOKEN`). Never sent to the local worker. */
    token?: string;
    /** The deployed worker; overrides the `lunora link` record for `from`. */
    url?: string;
    /** Skip the confirmation before local rows are replaced. */
    yes?: boolean;
}

interface PullCommandData {
    dryRun: boolean;
    from: string;
    /** Per pulled table, the local rows replacing them adds, overwrites and deletes. */
    plan?: NonNullable<ImportCommandData["summary"]["plan"]>;
    rows: number;
    source: string;
    target: string;
}

interface Source {
    baseUrl: string;
    token: string;
}

const fail = (logger: Logger, code: number, error: string): CommandResult<PullCommandData> => {
    logger.error(error);

    return { code, error };
};

/** `URL` lowercases the host and drops a default port, as the request itself does, so two spellings of one worker match. */
const canonicalUrl = (url: string): string => {
    try {
        return normalizeAdminBaseUrl(new URL(url).href);
    } catch {
        return normalizeAdminBaseUrl(url);
    }
};

/** The production link's worker, when `url` is it, so a production URL cannot be pulled under another name. */
const isLinkedProduction = (cwd: string, url: string): boolean => {
    const production = resolveProductionWorkerUrl({ cwd, prod: true });

    return production !== undefined && canonicalUrl(production) === canonicalUrl(url);
};

const resolveSource = (options: PullCommandOptions, from: string): CommandResult<PullCommandData> | Source => {
    const { cwd, logger } = options;
    const url =
        from === PRODUCTION ? resolveProductionWorkerUrl({ cwd, prod: true, url: options.url }) : resolveWorkerUrl({ cwd, env: from, url: options.url });

    if (url === undefined) {
        return fail(logger, EXIT_CODE.USAGE, `pull: no worker is linked for "${from}" — run \`lunora link --url <url> --env ${from}\`, or pass --url`);
    }

    if (isLoopbackTarget(url)) {
        return fail(logger, EXIT_CODE.USAGE, `pull: ${url} is the local machine; --from names a deployed environment to copy from`);
    }

    if (from !== PRODUCTION && isLinkedProduction(cwd, url)) {
        return fail(logger, EXIT_CODE.USAGE, `pull: ${url} is this project's production worker; name it with --from production`);
    }

    // Enforces https for the deployed host, so the bearer never crosses the network in cleartext.
    const baseUrl = resolveAdminBaseUrl(url, logger);

    if (baseUrl === undefined) {
        return { code: EXIT_CODE.USAGE, error: `pull: unusable --url ${url}` };
    }

    // A remote target skips the `.dev.vars` fallback, so a dev secret is never sent to the deployed worker.
    const { token } = resolveAdminBearer({ cwd, token: options.token, url: baseUrl });

    if (token === undefined) {
        return fail(logger, EXIT_CODE.AUTH, `pull: reading ${from} needs its admin token — set LUNORA_ADMIN_TOKEN (or pass --token)`);
    }

    return { baseUrl, token };
};

const runPullCommand = async (options: PullCommandOptions): Promise<CommandResult<PullCommandData>> => {
    const { cwd, logger } = options;
    const from = options.from?.trim();

    if (from === undefined || from === "") {
        return fail(logger, EXIT_CODE.USAGE, "pull: name the environment to copy from with --from <env> (e.g. --from staging, --from production)");
    }

    // The export reads an empty list (an unset shell variable) as "every table", and replace then rewrites them all.
    if (options.tables?.split(",").every((entry) => entry.trim() === "") === true) {
        return fail(logger, EXIT_CODE.USAGE, "pull: --tables names no table; omit it to pull every table");
    }

    const source = resolveSource(options, from);

    if ("code" in source) {
        return source;
    }

    // No flag reaches this: the target is the running dev server, or wrangler's default port.
    const target = resolveAdminBaseUrl(undefined, logger, cwd);

    if (target === undefined || !isLoopbackTarget(target)) {
        return fail(logger, EXIT_CODE.USAGE, `pull: the local dev server resolved to ${String(target)}, which is not local; refusing to write there`);
    }

    if (normalizeAdminBaseUrl(target) === source.baseUrl) {
        return fail(logger, EXIT_CODE.USAGE, "pull: the source and the local target are the same worker");
    }

    // `.global()` tables are written to D1, and a `--remote` session's D1 is the deployed database.
    const remoteD1 = liveRemoteD1Bindings(cwd);

    if (remoteD1.length > 0) {
        return fail(
            logger,
            EXIT_CODE.USAGE,
            `pull: the running dev session proxies D1 (${remoteD1.join(", ")}) to the deployed database, so the pulled .global() tables would be written there; restart \`lunora dev\` without --remote (and without \`remote: true\` on the D1 binding in the wrangler config) and pull again`,
        );
    }

    // The local worker's own token, from `.dev.vars` only: `LUNORA_ADMIN_TOKEN` in this shell is the deployed one,
    // which must not be sent to the local target.
    const targetToken = readDevVariablesToken(cwd);

    if (targetToken === undefined) {
        return fail(logger, EXIT_CODE.AUTH, "pull: writing the local dev server needs its admin token — add LUNORA_ADMIN_TOKEN to .dev.vars");
    }

    logger.warn(`pull: reading ${from} (${source.baseUrl}) — read-only; nothing is written to the deployed worker`);

    const directory = mkdtempSync(join(tmpdir(), "lunora-pull-"));
    const snapshot = join(directory, "snapshot.ndjson");
    // The snapshot is a full copy of the environment's rows; it must not outlive the run, and a `finally` does not
    // run when the process is interrupted.
    const removeSnapshot = (): void => {
        rmSync(directory, { force: true, recursive: true });
    };
    const disarm = guardCleanup(removeSnapshot);

    try {
        const exported = await runExportCommand({
            cwd,
            fetchImpl: options.fetchImpl,
            logger,
            out: snapshot,
            // Schema tables only: KV and storage are read live under `lunora dev --remote`, and auth rows carry
            // password hashes that have no business on a laptop.
            sections: [],
            tables: options.tables,
            token: source.token,
            url: source.baseUrl,
        });

        if (exported.code !== 0) {
            return { code: exported.code, error: exported.error ?? `pull: reading ${from} failed` };
        }

        logger.info(`pull: replacing the local rows of the pulled tables at ${target} with the ${from} snapshot`);

        const imported = await runImportCommand({
            confirm: options.confirm,
            cwd,
            dryRun: options.dryRun,
            fetchImpl: options.fetchImpl,
            file: snapshot,
            format: options.format,
            logger,
            mode: "replace",
            token: targetToken,
            url: target,
            yes: options.yes,
        });

        if (imported.code !== 0) {
            return { code: imported.code, error: imported.error ?? "pull: writing the local dev server failed" };
        }

        const plan = imported.data?.summary.plan;
        const data: PullCommandData = {
            dryRun: options.dryRun === true,
            from,
            ...(plan === undefined ? {} : { plan }),
            rows: exported.rows,
            source: source.baseUrl,
            target,
        };

        if (options.dryRun !== true) {
            writePulledSnapshot(cwd, { from, pulledAt: new Date().toISOString(), rows: exported.rows, source: source.baseUrl });
            logger.success(`pull: local data is now a snapshot of ${from} (${String(exported.rows)} rows); writes stay local`);
        }

        return { code: 0, data };
    } finally {
        removeSnapshot();
        disarm();
    }
};

export type { PullCommandData, PullCommandOptions };
export { runPullCommand };
