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
 * Safety: the deployed worker is only ever read (`/_lunora/admin/export`), and the import target is always this
 * project's running dev server — there is no flag that points it anywhere else, and that server must have recorded
 * that every database its worker writes `.global()` tables to is on this machine. `--from` has no default, so
 * production is read only when the user names it.
 */
import { createReadStream, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";

import { discoverSchema } from "@lunora/codegen";
import type { DevServerDevVariables } from "@lunora/config";
import { activeWranglerEnvironment, readSchemaDirectory } from "@lunora/config";
import { isDevServerReady, readLiveDevServerState } from "@lunora/config/cli";
import { join } from "@visulima/path";
import { Project } from "ts-morph";

import { exportEndTables } from "../../../../../shared/export-end";
import { isLoopbackTarget, readDevVariablesToken, resolveAdminBearer } from "../../util/admin-token";
import { normalizeAdminBaseUrl, resolveAdminBaseUrl } from "../../util/admin-url";
import { acquirePidLock } from "../../util/checkout-lock";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { CommandResult, OutputFormat } from "../../util/output-format";
import { unrepairedTables, writePulledSnapshot } from "../../util/pulled-snapshot";
import { resolveProductionWorkerUrl, resolveWorkerUrl } from "../../util/resolve-target";
import guardCleanup from "../../util/termination-guard";
import { runExportCommand } from "./export";
import type { ImportCommandData } from "./import";
import { runImportCommand } from "./import";
import type { StreamingFetchLike } from "./shared";

const PRODUCTION = "production";

/**
 * better-auth's tables that hold credentials: password hashes (`account`), session and verification tokens, second
 * factors, passkeys, API keys, signing keys and OAuth grants, and `user`, whose rows those reference: replacing it
 * deletes a local identity whose account and sessions stay behind. The organization plugin's `member`, `teamMember`
 * and `invitation` grant those identities access: replacing them rewrites who may do what locally, for users that
 * were never copied. A schema that spreads `authTables(...)` is already out of reach (static discovery cannot read a
 * call), so this catches the ones a schema declares by hand.
 */
const AUTH_TABLES: ReadonlySet<string> = new Set([
    "account",
    "apikey",
    "devicecode",
    "invitation",
    "jwks",
    "member",
    "oauthaccesstoken",
    "oauthapplication",
    "oauthrefreshtoken",
    "passkey",
    "session",
    "ssoprovider",
    "teammember",
    "twofactor",
    "user",
    "verification",
]);

/** Parts of a column name, lowercased without `_` or `-`, that mark a credential whatever the table is called (`apiKeys`). */
const CREDENTIAL_STEMS: ReadonlyArray<string> = ["accesskey", "apikey", "authorization", "bearer", "credential", "passwd", "password", "privatekey", "secret"];

/** The slice of codegen's `ValidatorIR` that says what a field nests and whether it was declared sensitive. */
interface FieldValidator {
    inner?: FieldValidator;
    keyType?: FieldValidator;
    kind?: string;
    members?: ReadonlyArray<FieldValidator>;
    sensitive?: boolean;
    shape?: Record<string, FieldValidator>;
    unresolvedShape?: boolean;
    valueType?: FieldValidator;
}

/** `v.any()` and `v.from(schema)` carry no field tree static discovery can read, so what they hold is unknown. */
const OPAQUE_KINDS: ReadonlySet<string> = new Set(["any", "from"]);

/** Kinds that cannot carry a credential's text: `inputTokens: v.number()` counts a model's tokens. */
const COUNT_KINDS: ReadonlySet<string> = new Set(["bigint", "boolean", "null", "number"]);

const isCount = (validator: FieldValidator): boolean =>
    (validator.kind !== undefined && COUNT_KINDS.has(validator.kind)) ||
    (validator.kind === "optional" && validator.inner !== undefined && isCount(validator.inner)) ||
    (validator.kind === "union" && validator.members !== undefined && validator.members.length > 0 && validator.members.every((member) => isCount(member)));

const isCredentialField = (field: string, validator: FieldValidator): boolean => {
    const name = field.toLowerCase().replaceAll(/[-_]/gu, "");

    return (
        // A set of HTTP headers or one of them (`requestHeaders`, `authHeader`), where a bearer token travels.
        name.endsWith("header") ||
        name.endsWith("headers") ||
        CREDENTIAL_STEMS.some((stem) => name.includes(stem)) ||
        ((name.endsWith("token") || name.endsWith("tokens")) && !isCount(validator))
    );
};

/**
 * A table renamed away from better-auth's names (`modelName`), or an app's own table of invite or reset tokens,
 * still holds credentials: one with a password, key, header, `…token(s)` that is not a count, or secret
 * (`secretCiphertext`) field, at any depth of an object, array, union or record column (`mcpServers[].headers[].value`),
 * or a `v.sensitive(...)` one, stays out of a default pull. So does a column whose contents discovery cannot see (an
 * object built at runtime, `v.any()`, `v.from(...)`): unknown is not safe, and `--tables` still copies it on purpose.
 */
const nestsCredentials = (validator: FieldValidator): boolean =>
    validator.sensitive === true ||
    validator.unresolvedShape === true ||
    (validator.kind !== undefined && OPAQUE_KINDS.has(validator.kind)) ||
    Object.entries(validator.shape ?? {}).some(([field, child]) => isCredentialField(field, child) || nestsCredentials(child)) ||
    [validator.inner, validator.keyType, validator.valueType, ...(validator.members ?? [])].some((child) => child !== undefined && nestsCredentials(child));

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
    /** Comma-separated table allowlist; omit for the local schema's tables minus the auth and credential tables. */
    tables?: string | null;
    /** The deployed worker's admin bearer (else `LUNORA_ADMIN_TOKEN`). Never sent to the local worker. */
    token?: string | null;
    /** The deployed worker; overrides the `lunora link` record for `from`. `null` is the flag given without a value. */
    url?: string | null;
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

/**
 * The running dev session to write through. Its record must say which databases its worker writes `.global()`
 * tables to (`externalSql`), and none may be off this machine: a remote D1 binding is the deployed database, and a
 * Hyperdrive connection string can name any host. A session that cannot say is refused, not guessed at.
 */
const resolveTarget = (cwd: string, logger: Logger): CommandResult<PullCommandData> | { devVariables?: DevServerDevVariables; target: string } => {
    const session = readLiveDevServerState(cwd);

    if (session === undefined || session.provisional === true) {
        return fail(logger, EXIT_CODE.USAGE, "pull: no `lunora dev` is running for this project; start it, then pull again");
    }

    // A session records its SQL before its worker binds the port, so until it has answered nothing says what serves there.
    if (!isDevServerReady(session)) {
        return fail(logger, EXIT_CODE.USAGE, `pull: the dev server at ${session.url} is still starting; pull again once it answers`);
    }

    if (session.externalSql === undefined) {
        return fail(
            logger,
            EXIT_CODE.USAGE,
            `pull: the dev server at ${session.url} does not say which databases its worker writes .global() tables to (a --no-worker session, a worker the project's own Cloudflare plugin or a framework's dev server runs, or one still starting), so pull will not write to it`,
        );
    }

    if (session.externalSql.length > 0) {
        return fail(
            logger,
            EXIT_CODE.USAGE,
            `pull: the running dev session reaches ${session.externalSql.join(", ")} off this machine, so the pulled .global() tables, or the triggers and jobs the import runs, would write there; restart \`lunora dev\` without --remote, with no \`remote: true\` D1, KV, R2, queue, service, Vectorize or send_email binding and every Hyperdrive binding on a local database, and pull again`,
        );
    }

    const target = resolveAdminBaseUrl(session.url, logger);

    if (target === undefined || !isLoopbackTarget(target)) {
        return fail(logger, EXIT_CODE.USAGE, `pull: the local dev server resolved to ${String(target)}, which is not local; refusing to write there`);
    }

    return { devVariables: session.devVariables, target };
};

/**
 * The tables a pull with no `--tables` copies: the local schema's, as static discovery reads them, minus the auth
 * tables and any other that holds credentials. Naming them for the export keeps those rows on the deployed worker instead of filtering them here, after
 * they reached this machine; `--tables` can still name one on purpose.
 */
const defaultTables = (cwd: string, logger: Logger): CommandResult<PullCommandData> | { tables: string } => {
    const schemaDirectory = readSchemaDirectory(cwd);

    // Read from the default directory instead, a stale or missing schema there would choose the tables.
    if (schemaDirectory === undefined) {
        return fail(logger, EXIT_CODE.USAGE, "pull: cannot read the lunora() plugin's schemaDir from the Vite config; name the tables with --tables");
    }

    const schemaPath = join(cwd, schemaDirectory, "schema.ts");
    let discovered: ReadonlyArray<{ externallyManaged?: boolean; name: string; shape: Record<string, FieldValidator> }>;

    try {
        discovered = existsSync(schemaPath)
            ? discoverSchema(new Project({ compilerOptions: { noLib: true }, skipAddingFilesFromTsConfig: true }), schemaPath, cwd).tables
            : [];
    } catch (error: unknown) {
        return fail(
            logger,
            EXIT_CODE.USAGE,
            `pull: could not read ${schemaPath} (${error instanceof Error ? error.message : String(error)}); name the tables with --tables`,
        );
    }

    // An `.externallyManaged()` table's rows belong to an adapter or a sync (sign-up invitations, a `.source(...)`
    // mirror), which keeps its own local state about them; replacing them under it breaks that adapter locally.
    const skipped = discovered
        .filter((table) => table.externallyManaged === true || AUTH_TABLES.has(table.name.toLowerCase()) || nestsCredentials({ shape: table.shape }))
        .map((table) => table.name);
    const tables = discovered.map((table) => table.name).filter((name) => !skipped.includes(name));

    if (tables.length === 0) {
        return fail(logger, EXIT_CODE.USAGE, `pull: ${schemaPath} declares no table pull copies by default; name the tables with --tables`);
    }

    if (skipped.length > 0) {
        logger.info(
            `pull: leaving out ${skipped.join(", ")}, which hold credentials, the auth identities, rows an adapter manages or columns pull cannot see into; name one with --tables to copy it`,
        );
    }

    return { tables: tables.join(",") };
};

/** One snapshot line as a record (a blank line is an empty one), or `undefined` when it is not a JSON object. */
const parseRecord = (line: string): { table?: unknown } | undefined => {
    if (line.trim() === "") {
        return {};
    }

    try {
        const parsed = JSON.parse(line) as unknown;

        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed : undefined;
    } catch {
        return undefined;
    }
};

/**
 * Reads the snapshot. `unrequested` is what it holds that pull did not ask for: the first table outside the request,
 * or a reserved section (`$kv`, `$auth`). The export request names its tables and no section, but the replace import
 * trusts whatever the file holds, so a deployed worker that ignores the request (an older version, say) must not get
 * to overwrite or prune any other table. A line that is not a record is named by its number, as the importer would.
 * `covered` is the tables the end frame says the source's schema has; `withRows` those the snapshot has rows of.
 */
const readSnapshot = async (snapshot: string, tables: string): Promise<{ covered?: string[]; unrequested?: string; withRows: Set<string> }> => {
    const requested = new Set(tables.split(",").map((entry) => entry.trim()));
    const lines = createInterface({ crlfDelay: Number.POSITIVE_INFINITY, input: createReadStream(snapshot, "utf8") });
    const withRows = new Set<string>();
    let covered: string[] | undefined;
    let number = 0;

    try {
        for await (const line of lines) {
            number += 1;

            const record = parseRecord(line);

            if (record === undefined) {
                return { unrequested: `line ${String(number)}, which is not a JSON record`, withRows };
            }

            if (typeof record.table === "string" && (record.table.startsWith("$") || !requested.has(record.table))) {
                return { unrequested: `rows of ${record.table}, which pull did not ask for`, withRows };
            }

            if (typeof record.table === "string") {
                withRows.add(record.table);
            }

            covered = exportEndTables(record) ?? covered;
        }
    } finally {
        lines.close();
    }

    return { covered, withRows };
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
        from === PRODUCTION
            ? resolveProductionWorkerUrl({ cwd, prod: true, url: options.url ?? undefined })
            : resolveWorkerUrl({ cwd, env: from, url: options.url ?? undefined });

    if (url === undefined) {
        return fail(logger, EXIT_CODE.USAGE, `pull: no worker is linked for "${from}" — run \`lunora link --url <url> --env ${from}\`, or pass --url`);
    }

    // The URL is logged and kept in the pull record the dev banner prints, so it must not carry a credential; the
    // admin paths are appended to it, so a query or fragment would not reach the worker as meant either.
    if (URL.canParse(url)) {
        const { hash, password, search, username } = new URL(url);

        if (username !== "" || password !== "" || search !== "" || hash !== "") {
            return fail(
                logger,
                EXIT_CODE.USAGE,
                "pull: the source URL carries credentials, a query or a fragment; give its origin and pass the token with --token",
            );
        }
    }

    // Enforces https for the deployed host, so the bearer never crosses the network in cleartext.
    const baseUrl = resolveAdminBaseUrl(url, logger);

    if (baseUrl === undefined) {
        return { code: EXIT_CODE.USAGE, error: `pull: unusable --url ${url}` };
    }

    // Checked on the URL the export is sent to, so no resolution step can turn it into a local listener.
    if (isLoopbackTarget(baseUrl)) {
        return fail(logger, EXIT_CODE.USAGE, `pull: ${url} is the local machine; --from names a deployed environment to copy from`);
    }

    if (from !== PRODUCTION && isLinkedProduction(cwd, url)) {
        return fail(logger, EXIT_CODE.USAGE, `pull: ${url} is this project's production worker; name it with --from production`);
    }

    // A remote target skips the `.dev.vars` fallback, so a dev secret is never sent to the deployed worker.
    const { token } = resolveAdminBearer({ cwd, token: options.token ?? undefined, url: baseUrl });

    if (token === undefined) {
        return fail(logger, EXIT_CODE.AUTH, `pull: reading ${from} needs its admin token — set LUNORA_ADMIN_TOKEN (or pass --token)`);
    }

    return { baseUrl, token };
};

/** Read the deployed worker's export of `tables` into `snapshot`, refusing one that holds anything else. */
const exportSnapshot = async (
    options: PullCommandOptions,
    { from, snapshot, source, tables }: { from: string; snapshot: string; source: Source; tables: string },
): Promise<CommandResult<PullCommandData> | { replaceTables: string[]; rows: number }> => {
    const exported = await runExportCommand({
        cwd: options.cwd,
        fetchImpl: options.fetchImpl,
        logger: options.logger,
        out: snapshot,
        // Schema tables only: KV and storage are read live under `lunora dev --remote`, and the auth section
        // carries password hashes that have no business on a laptop.
        sections: [],
        tables,
        token: source.token,
        url: source.baseUrl,
    });

    if (exported.code !== 0) {
        return { code: exported.code, error: exported.error ?? `pull: reading ${from} failed` };
    }

    const { covered, unrequested, withRows } = await readSnapshot(snapshot, tables);

    if (unrequested !== undefined) {
        return fail(options.logger, EXIT_CODE.FAILURE, `pull: the ${from} export holds ${unrequested}; nothing was written locally`);
    }

    // The export skips a named table its schema lacks, so no rows can mean "not deployed" as well as "empty". A table
    // is emptied only when the source says it has it; one it does not, or a source too old to say, keeps its rows.
    const requested = tables
        .split(",")
        .map((table) => table.trim())
        .filter((table) => table !== "");
    const replaceTables = requested.filter((table) => withRows.has(table) || covered?.includes(table) === true);
    const kept = requested.filter((table) => !replaceTables.includes(table));

    if (kept.length > 0) {
        options.logger.warn(
            covered === undefined
                ? `pull: ${from} sent no rows of ${kept.join(", ")} and does not say whether it has those tables, so their local rows were left as they were`
                : `pull: ${from} does not have ${kept.join(", ")}, so their local rows were left as they were`,
        );
    }

    return { replaceTables, rows: exported.rows };
};

/** Why a flag's value cannot be used, or `undefined` when every one can. */
const unusableFlag = (options: PullCommandOptions): string | undefined => {
    // A flag given without its value arrives as `null`; read as absent, `--url` would fall back to another worker.
    const valueless = (["tables", "token", "url"] as const).find((flag) => options[flag] === null);

    if (valueless !== undefined) {
        return `pull: --${valueless} needs a value`;
    }

    // Read as absent, an empty value (an unset shell variable) would fall back to the linked worker instead.
    if (options.url?.trim() === "") {
        return "pull: --url is empty; omit it to read the worker linked for --from";
    }

    // Read as absent, an empty value would fall back to `LUNORA_ADMIN_TOKEN`, a credential the flag was meant to replace.
    if (options.token?.trim() === "") {
        return "pull: --token is empty; omit it to use LUNORA_ADMIN_TOKEN";
    }

    // The export reads an empty list (an unset shell variable) as "every table", and replace then rewrites them all.
    if (options.tables?.split(",").every((entry) => entry.trim() === "") === true) {
        return "pull: --tables names no table; omit it to pull every table";
    }

    return undefined;
};

/** Copy the `from` snapshot of `tables` into the local dev server at `target`, through a temp file that does not outlive the run. */
const copySnapshot = async (
    options: PullCommandOptions,
    { from, source, tables, target, targetToken }: { from: string; source: Source; tables: string; target: string; targetToken: string },
): Promise<CommandResult<PullCommandData>> => {
    const { cwd, logger } = options;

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
        const exported = await exportSnapshot(options, { from, snapshot, source, tables });

        if ("code" in exported) {
            return exported;
        }

        logger.info(`pull: replacing the local rows of the pulled tables at ${target} with the ${from} snapshot`);

        const record = { from, pulledAt: new Date().toISOString(), rows: exported.rows, source: source.baseUrl };
        let written: string[] = [];

        const imported = await runImportCommand({
            confirm: options.confirm,
            cwd,
            dryRun: options.dryRun,
            fetchImpl: options.fetchImpl,
            file: snapshot,
            format: options.format,
            logger,
            mode: "replace",
            // A requested table the source has but holds no rows of is emptied too, so the local table matches it.
            replaceTables: exported.replaceTables,
            // Batches land one by one, so a failed or interrupted import can leave part of the snapshot behind.
            // The record is read again at each write, not once up front: another pull from this source may have marked
            // tables while this one planned and asked.
            onWriteStart: (writing) => {
                written = writing;
                writePulledSnapshot(cwd, { ...record, incomplete: [...unrepairedTables(cwd, source.baseUrl, written), ...written] });
            },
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
            // Only the tables this pull wrote are repaired by it; any other an earlier pull left incomplete stays marked.
            writePulledSnapshot(cwd, { ...record, incomplete: unrepairedTables(cwd, source.baseUrl, written) });
            logger.success(`pull: the pulled tables now hold a snapshot of ${from} (${String(exported.rows)} rows)`);
        }

        return { code: 0, data };
    } finally {
        removeSnapshot();
        disarm();
    }
};

const runPullCommand = async (options: PullCommandOptions): Promise<CommandResult<PullCommandData>> => {
    const { cwd, logger } = options;
    const from = options.from?.trim();

    if (from === undefined || from === "") {
        return fail(logger, EXIT_CODE.USAGE, "pull: name the environment to copy from with --from <env> (e.g. --from staging, --from production)");
    }

    const unusable = unusableFlag(options);

    if (unusable !== undefined) {
        return fail(logger, EXIT_CODE.USAGE, unusable);
    }

    const source = resolveSource(options, from);

    if ("code" in source) {
        return source;
    }

    const selected = options.tables === undefined || options.tables === null ? defaultTables(cwd, logger) : { tables: options.tables };

    if ("code" in selected) {
        return selected;
    }

    // No flag reaches this: the target is this project's running dev server.
    const resolved = resolveTarget(cwd, logger);

    if ("code" in resolved) {
        return resolved;
    }

    const { target } = resolved;

    if (normalizeAdminBaseUrl(target) === source.baseUrl) {
        return fail(logger, EXIT_CODE.USAGE, "pull: the source and the local target are the same worker");
    }

    // The local worker's own token, from its dev-vars file only: `LUNORA_ADMIN_TOKEN` in this shell is the deployed one,
    // which must not be sent to the local target. The session says which file that worker reads (beside a nested
    // config, under the environment Vite's `--mode` selected); this shell's `CLOUDFLARE_ENV` is only a fallback.
    const { devVariables } = resolved;
    const targetToken =
        devVariables === undefined
            ? readDevVariablesToken(cwd, activeWranglerEnvironment())
            : readDevVariablesToken(devVariables.directory, devVariables.environment);

    if (targetToken === undefined) {
        return fail(
            logger,
            EXIT_CODE.AUTH,
            `pull: writing the local dev server needs its admin token — add LUNORA_ADMIN_TOKEN to ${devVariables === undefined ? ".dev.vars" : join(devVariables.directory, ".dev.vars")}`,
        );
    }

    // One pull at a time per project: two that replace the same table share its incomplete mark, and the one that
    // finishes first would clear it while the other is still writing.
    const lock = acquirePidLock(join(cwd, ".lunora", "pull.lock"), "`lunora pull`");

    if (lock.error !== undefined) {
        return fail(logger, EXIT_CODE.USAGE, `pull: ${lock.error}`);
    }

    try {
        return await copySnapshot(options, { from, source, tables: selected.tables, target, targetToken });
    } finally {
        lock.release();
    }
};

export type { PullCommandData, PullCommandOptions };
export { runPullCommand };
