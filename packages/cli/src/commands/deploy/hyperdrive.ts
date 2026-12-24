/**
 * Create the Hyperdrive config a binding needs, from a connection string.
 *
 * Reconcile writes `{ binding: "HYPERDRIVE", id: <placeholder> }` so dev works at
 * once (an embedded Postgres serves it). A deploy needs a real config, and
 * Hyperdrive has no wrangler auto-provisioning, so here the config is created
 * from the Postgres/MySQL connection string in `LUNORA_<BINDING>_URL` and its id
 * written back to `wrangler.jsonc`. A config of the same name is reused, so a
 * re-deploy (or a second machine) never creates a duplicate. The connection
 * string stays in the environment: it is sent to Cloudflare and never logged,
 * written, or put on a command line.
 *
 * An app with `.global({ backend: "hyperdrive" })` tables gets its configs with
 * Hyperdrive's query cache disabled. The cache is on by default and a write does
 * not invalidate it, so the store's OCC re-reads, CDC polls and live-query
 * re-runs would see rows up to `max_age + stale_while_revalidate` old. Which
 * binding the user's `exec` reads is not knowable here, so every config the
 * deploy creates or reuses is set that way.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { discoverSchemaInfo, resolveSchemaDirectory } from "@lunora/config";
import { applyModify, findWranglerFile, HYPERDRIVE_PLACEHOLDER_ID, readWranglerJsonc } from "@lunora/config/cloudflare";

import { cloudflareRestRequest } from "../../../../../shared/cloudflare-rest";
import { displaySafe } from "../../../../../shared/display-safe";
import boundedName from "../../util/bounded-name";
import type { CloudflareEnvironment } from "../../util/cloudflare-credentials";
import { resolveCloudflareCredentials } from "../../util/cloudflare-credentials";
import type { Logger } from "../../util/logger";
import type { PreDeployCommand } from "./checks";
import type { DeployCommandOptions } from "./types";

/** Cloudflare caps a Hyperdrive config's name at 32 characters. */
const NAME_LIMIT = 32;

const REQUEST_TIMEOUT_MS = 15_000;

const POSTGRES_PORT = 5432;
const MYSQL_PORT = 3306;

/** The slice of a hand-written `wrangler.jsonc` this reads; every field is untrusted. */
interface HyperdriveWrangler {
    account_id?: unknown;
    env?: Record<string, { account_id?: unknown; hyperdrive?: unknown; name?: unknown } | undefined>;
    hyperdrive?: unknown;
    name?: unknown;
}

interface ProvisionHyperdriveOptions {
    /** Check everything a real deploy would, and make no API call or file change. */
    /** Check everything a real deploy would, make no API call or file change, and still stop on what it would stop on. */
    checkOnly?: boolean;
    cwd: string;
    /** Create (or update) every config with Hyperdrive's query cache off. */
    disableCaching?: boolean;
    dryRun?: boolean;
    /** Defaults to `process.env`. */
    environment?: CloudflareEnvironment & Record<string, string | undefined>;
    fetch?: typeof globalThis.fetch;
    logger: Logger;
    /** The `--env` being deployed. */
    wranglerEnvironment?: string;
    /** The config to provision, when it is not the `wrangler.jsonc` found in `cwd` (a service's own). */
    wranglerPath?: string;
}

type Request = (path: string, init?: RequestInit) => ReturnType<typeof cloudflareRestRequest>;

const NON_VARIABLE_CHARACTER = /[^A-Za-z0-9]/gu;

/** The environment variable a binding's connection string is read from. */
const connectionStringVariable = (binding: string): string => `LUNORA_${binding.replaceAll(NON_VARIABLE_CHARACTER, "_").toUpperCase()}_URL`;

/** Two bindings whose names differ only in punctuation read one variable and map to one config name. */
const sharedVariable = (
    bindings: ReadonlyArray<string>,
    variableOf: (binding: string) => string = connectionStringVariable,
): { bindings: string[]; variable: string } | undefined => {
    const seen = new Map<string, string>();

    for (const binding of bindings) {
        const variable = variableOf(binding);
        const other = seen.get(variable);

        if (other !== undefined) {
            return { bindings: [other, binding], variable };
        }

        seen.set(variable, binding);
    }

    return undefined;
};

/** The config name for a binding: the deployed Worker's name and the binding, within the 32-character limit. */
const configName = (workerName: string, binding: string): string => boundedName(`${workerName}-${binding}`, NAME_LIMIT);

/** Cloudflare's name for the engine a URL scheme speaks: `postgresql` is `postgres`, and MariaDB is reached as `mysql`. */
const engineOf = (scheme: string): string => {
    if (scheme === "postgresql") {
        return "postgres";
    }

    return scheme === "mariadb" ? "mysql" : scheme;
};

const defaultPort = (scheme: string): number => (scheme === "mysql" ? MYSQL_PORT : POSTGRES_PORT);

/** The `origin` Cloudflare wants, from a `postgres://` or `mysql://` URL, or `undefined` when it is not one. */
const parseOrigin = (value: string): Record<string, number | string> | undefined => {
    try {
        const url = new URL(value);
        const scheme = url.protocol.slice(0, -1);
        const database = decodeURIComponent(url.pathname.slice(1));

        if (!["mariadb", "mysql", "postgres", "postgresql"].includes(scheme) || url.hostname === "" || database === "") {
            return undefined;
        }

        return {
            database,
            host: url.hostname,
            password: decodeURIComponent(url.password),
            port: url.port === "" ? defaultPort(engineOf(scheme)) : Number(url.port),
            // Cloudflare's name for the engine; `postgresql://` is the same thing spelled out.
            scheme: engineOf(scheme),
            user: decodeURIComponent(url.username),
        };
    } catch {
        // Not a URL, or invalid percent-encoding in it: the caller reports it as unusable.
        return undefined;
    }
};

/** An API error can echo what was submitted: the password and any URL are removed before it is shown. */
const redact = (reason: string, origin: Record<string, number | string> | undefined): string => {
    const password = typeof origin?.password === "string" ? origin.password : "";
    // An error that quotes the submitted request carries the password JSON-escaped, one that quotes the URL carries it percent-encoded.
    const spellings = password === "" ? [] : [password, JSON.stringify(password).slice(1, -1), encodeURIComponent(password)];
    let withoutPassword = reason;

    for (const spelling of spellings) {
        withoutPassword = withoutPassword.replaceAll(spelling, "<redacted>");
    }

    return withoutPassword
        .split(" ")
        .map((word) => (word.includes("://") ? "<url>" : word))
        .join(" ");
};

/** The bindings still carrying the placeholder id, with their position in the array. */
const placeholderEntries = (hyperdrive: unknown): { binding: string; index: number }[] =>
    (Array.isArray(hyperdrive) ? (hyperdrive as unknown[]) : []).flatMap((entry, index) => {
        const { binding, id } = (typeof entry === "object" && entry !== null ? entry : {}) as { binding?: unknown; id?: unknown };

        return typeof binding === "string" && id === HYPERDRIVE_PLACEHOLDER_ID ? [{ binding, index }] : [];
    });

/** What Cloudflare said went wrong, from its error envelope, without echoing the request. */
const describeFailure = (outcome: { status: number; text: string }): string => {
    let reasons = "";

    try {
        const { errors } = JSON.parse(outcome.text) as { errors?: { message?: unknown }[] };

        reasons = (errors ?? [])
            .flatMap((error) => (typeof error.message === "string" ? [error.message] : []))
            .slice(0, 2)
            .join("; ");
    } catch {
        // Not JSON (a gateway page): the status is all there is.
    }

    return reasons === "" ? `HTTP ${String(outcome.status)}` : `HTTP ${String(outcome.status)}: ${displaySafe(reasons)}`;
};

/** A field as text, or `undefined` when it is absent. */
const asText = (value: unknown): string | undefined => (typeof value === "string" || typeof value === "number" ? value.toString() : undefined);

/** The fields of an existing config's origin that say which database it reaches. */
const ORIGIN_IDENTITY = ["scheme", "host", "port", "database", "user"] as const;

/** `postgres` and `postgresql` name the same engine; compare them as one. */
const normalizeScheme = (scheme: string | undefined): string | undefined => (scheme === "postgresql" ? "postgres" : scheme);

/** An origin field as text, with the engine's two Postgres spellings treated alike. */
const identityOf = (field: (typeof ORIGIN_IDENTITY)[number], value: unknown): string | undefined => {
    const text = asText(value);

    return field === "scheme" ? normalizeScheme(text) : text;
};

/** Pages after which a listing is given up on: no account holds this many Hyperdrive configs. */
const MAX_PAGES = 50;

interface ListedConfig {
    id?: unknown;
    name?: unknown;
    origin?: Record<string, unknown>;
}

/** The config called `name`, following the listing's pages until it is found or they run out. Throws on an API failure. */
const findConfig = async (request: Request, name: string): Promise<ListedConfig | undefined> => {
    for (let page = 1; page <= MAX_PAGES; page += 1) {
        // eslint-disable-next-line no-await-in-loop -- each page is only asked for if the previous one didn't have it
        const listed = await request(page === 1 ? "/hyperdrive/configs" : `/hyperdrive/configs?page=${String(page)}`);

        if (!listed.ok) {
            throw new Error(`listing Hyperdrive configs failed (${describeFailure(listed)})`);
        }

        // A reply that isn't a list can't show the name is absent, and absence is what permits a create.
        if (!Array.isArray(listed.body.result)) {
            throw new TypeError("the listing of Hyperdrive configs had no result list");
        }

        const found = (listed.body.result as ListedConfig[]).find((entry) => entry.name === name);
        const info = (typeof listed.body.result_info === "object" && listed.body.result_info !== null ? listed.body.result_info : {}) as {
            total_pages?: unknown;
        };

        if (found !== undefined || typeof info.total_pages !== "number" || page >= info.total_pages) {
            return found;
        }
    }

    // Out of pages to ask for while the listing says there are more: absence is unproven, so no create.
    throw new Error(`the listing of Hyperdrive configs has more than ${String(MAX_PAGES)} pages, so "${name}" can't be shown to be absent`);
};

/**
 * The id of the config called `name`, creating it when there is none. A config of that name that
 * reaches another database is not reused: its id would point the binding at the wrong one. One that
 * does is updated with the connection string's password, so a rotated password reaches the deployed
 * binding. Throws on an API failure or a mismatch.
 */
const configId = async (
    request: Request,
    name: string,
    origin: Record<string, number | string>,
    disableCaching: boolean,
): Promise<{ id: string; reused: boolean }> => {
    const caching = disableCaching ? { caching: { disabled: true } } : {};
    const existing = await findConfig(request, name);

    if (typeof existing?.id === "string") {
        // Every field must be listed and equal: a config whose origin can't be confirmed is not reused.
        // The password is never listed.
        const differs = ORIGIN_IDENTITY.filter((field) => identityOf(field, existing.origin?.[field]) !== identityOf(field, origin[field]));

        if (differs.length > 0) {
            throw new Error(
                `a Hyperdrive config named "${name}" already exists for a different origin, or one that can't be confirmed (${differs.join(", ")}). Delete it, or rename the Worker, so the binding does not reach the wrong database.`,
            );
        }

        const updated = await request(`/hyperdrive/configs/${encodeURIComponent(existing.id)}`, {
            body: JSON.stringify({ origin, ...caching }),
            method: "PATCH",
        });

        if (!updated.ok) {
            throw new Error(`updating its credentials failed (${describeFailure(updated)})`);
        }

        return { id: existing.id, reused: true };
    }

    const created = await request("/hyperdrive/configs", { body: JSON.stringify({ name, origin, ...caching }), method: "POST" });

    if (!created.ok) {
        throw new Error(`creating it failed (${describeFailure(created)})`);
    }

    const { id } = (typeof created.body.result === "object" && created.body.result !== null ? created.body.result : {}) as { id?: unknown };

    if (typeof id !== "string") {
        throw new TypeError("the response carried no id");
    }

    return { id, reused: false };
};

/** Why a binding cannot get its config yet, or `undefined` when it can. */
const blocker = (binding: string, origin: unknown, hasCredentials: boolean, supplied: boolean): string | undefined => {
    if (origin === undefined && supplied) {
        // Never echo the value: it holds the password.
        return `${connectionStringVariable(binding)} is set but is not a usable connection string for the "${binding}" Hyperdrive binding: it needs a postgres://, postgresql:// or mysql:// scheme, a host and a database name, with any special characters percent-encoded.`;
    }

    if (origin === undefined) {
        return `the "${binding}" Hyperdrive binding has no config yet. Set ${connectionStringVariable(binding)} to its postgres:// or mysql:// connection string and Lunora creates the config, or run \`wrangler hyperdrive create\` and put its id in wrangler.jsonc.`;
    }

    return hasCredentials
        ? undefined
        : `creating the "${binding}" Hyperdrive config needs CLOUDFLARE_API_TOKEN (Hyperdrive: Edit) and CLOUDFLARE_ACCOUNT_ID, or run \`wrangler hyperdrive create\` and put its id in wrangler.jsonc.`;
};

interface BindingSetup {
    accountId: string;
    binding: string;
    disableCaching: boolean;
    fetch?: typeof globalThis.fetch;
    index: number;
    logger: Logger;
    origin: Record<string, number | string>;
    /** The JSON path of the array holding the binding. */
    path: string[];
    token: string;
    workerName: string;
    wranglerPath: string;
}

/** Create (or reuse) one binding's config and return `wrangler.jsonc`'s text with its id in, and the id; throws on an API failure. */
const setUpBinding = async (setup: BindingSetup, text: string): Promise<{ id: string; text: string }> => {
    const name = configName(setup.workerName, setup.binding);
    const { id, reused } = await configId(
        async (requestPath, init) =>
            cloudflareRestRequest({
                accountId: setup.accountId,
                apiToken: setup.token,
                ...(setup.fetch === undefined ? {} : { fetch: setup.fetch }),
                init: { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
                path: requestPath,
            }),
        name,
        setup.origin,
        setup.disableCaching,
    );

    setup.logger.success(`${reused ? "reusing" : "created"} Hyperdrive config "${name}" for ${setup.binding} → ${setup.wranglerPath}`);

    return { id, text: applyModify(text, [...setup.path, setup.index, "id"], id) };
};

const nonEmpty = (value: string | undefined): string | undefined => (value === undefined || value === "" ? undefined : value);

/** The generated copy a framework build points wrangler at, through `.wrangler/deploy/config.json`, instead of the source config. */
const generatedConfigPath = (wranglerPath: string): string | undefined => {
    const redirect = join(dirname(wranglerPath), ".wrangler", "deploy", "config.json");

    try {
        // Read the way wrangler reads it, comments and trailing commas included: a redirect read as strict JSON would be taken
        // for absent while wrangler follows it.
        const { configPath } = readWranglerJsonc<{ configPath?: unknown }>(redirect).parsed ?? {};

        return typeof configPath === "string" ? resolve(dirname(redirect), configPath) : undefined;
    } catch {
        // No build has run, or the redirect is not readable: wrangler deploys the source config.
        return undefined;
    }
};

/** The config wrangler deploys in place of `wranglerPath`, and the environment to read in it: a generated config is already resolved for one. */
const deployedConfig = (wranglerPath: string, environment: string | undefined): { environment: string | undefined; path: string } => {
    const generated = generatedConfigPath(wranglerPath);

    return generated !== undefined && existsSync(generated) ? { environment: undefined, path: generated } : { environment, path: wranglerPath };
};

/**
 * The build copied the placeholder into the generated config wrangler deploys, so a framework project
 * built before `lunora deploy` would ship it. The generated config is already resolved for the one
 * environment it was built for (`CLOUDFLARE_ENV`), so its Hyperdrive array is the top-level one, and
 * an id is written only when that is the environment being deployed: another environment's id there
 * would point a different Worker at this database. Otherwise it is left alone and says so.
 */
const recordInGeneratedConfig = (
    wranglerPath: string,
    binding: string,
    id: string,
    environments: { built: string | undefined; deployed: string | undefined },
    logger: Logger,
): void => {
    const generatedPath = generatedConfigPath(wranglerPath);

    if (generatedPath === undefined || generatedPath === wranglerPath) {
        return;
    }

    if (environments.built !== environments.deployed) {
        logger.warn(
            `the build output ${generatedPath} was made for ${environments.built === undefined ? "the default environment" : `"${environments.built}"`}, not ${environments.deployed === undefined ? "the default environment" : `"${environments.deployed}"`}, so the "${binding}" Hyperdrive id was not written there. Build with CLOUDFLARE_ENV set to the environment you deploy, then deploy again.`,
        );

        return;
    }

    let read: ReturnType<typeof readWranglerJsonc<HyperdriveWrangler>>;

    try {
        read = readWranglerJsonc<HyperdriveWrangler>(generatedPath);
    } catch {
        // The build output is gone: there is nothing to deploy from it.
        return;
    }

    const entry = placeholderEntries(read.parsed?.hyperdrive).find((candidate) => candidate.binding === binding);

    if (entry !== undefined) {
        writeFileSync(generatedPath, applyModify(read.text, ["hyperdrive", entry.index, "id"], id), "utf8");
    }
};

/** What `wrangler.jsonc` holds for Hyperdrive in the environment being deployed. */
interface PlaceholderScan {
    accountId: unknown;
    entries: { binding: string; index: number }[];
    /** The JSON path of the array the entries sit in. */
    path: string[];
    /** The name the Worker is deployed under, which the config names are built from. */
    workerName: string;
    wranglerPath: string;
}

/** The Worker's deployed name: an environment's own `name`, else wrangler's `<name>-<env>`. */
const deployedName = (parsed: HyperdriveWrangler, wranglerEnvironment: string | undefined): string => {
    const base = typeof parsed.name === "string" && parsed.name !== "" ? parsed.name : "lunora";

    if (wranglerEnvironment === undefined) {
        return base;
    }

    const own = parsed.env?.[wranglerEnvironment]?.name;

    return typeof own === "string" && own !== "" ? own : `${base}-${wranglerEnvironment}`;
};

const scanPlaceholders = (cwd: string, wranglerEnvironment: string | undefined, configPath?: string): PlaceholderScan | undefined => {
    const wranglerPath = configPath ?? findWranglerFile(cwd);
    const parsed = wranglerPath === undefined ? undefined : readWranglerJsonc<HyperdriveWrangler>(wranglerPath).parsed;

    if (wranglerPath === undefined || parsed === undefined) {
        return undefined;
    }

    // `hyperdrive` does not inherit into an environment: a named deploy reads and writes only that
    // block's array. A top-level placeholder is not what the environment's Worker is deployed with.
    const scope = wranglerEnvironment === undefined ? undefined : parsed.env?.[wranglerEnvironment];
    const entries = placeholderEntries(wranglerEnvironment === undefined ? parsed.hyperdrive : scope?.hyperdrive);

    return entries.length === 0
        ? undefined
        : {
              accountId: scope?.account_id ?? parsed.account_id,
              entries,
              path: wranglerEnvironment === undefined ? ["hyperdrive"] : ["env", wranglerEnvironment, "hyperdrive"],
              workerName: deployedName(parsed, wranglerEnvironment),
              wranglerPath,
          };
};

/**
 * The checks every run makes before any API call: no two bindings share a variable, and each has a
 * usable connection string and credentials. A dry run or a build only warns about the latter two (it
 * needs no production secrets to bundle) and says what a real deploy will stop on. Returns the
 * error that blocks the deploy, if any.
 */
const preflight = (
    origins: ReadonlyArray<{ binding: string; origin: Record<string, number | string> | undefined; supplied: boolean }>,
    hasCredentials: boolean,
    options: Pick<ProvisionHyperdriveOptions, "dryRun" | "logger">,
): string | undefined => {
    const collision = sharedVariable(origins.map(({ binding }) => binding));

    if (collision !== undefined) {
        const message = `deploy blocked: the Hyperdrive bindings ${collision.bindings.map((name) => `"${name}"`).join(" and ")} both read ${collision.variable} and would share one config. Rename one so their names differ in letters or digits, not only in punctuation.`;

        options.logger.error(message);

        return message;
    }

    for (const { binding, origin, supplied } of origins) {
        const blocked = blocker(binding, origin, hasCredentials, supplied);

        if (blocked !== undefined && options.dryRun === true) {
            options.logger.warn(`dry run: ${blocked} A real deploy stops here.`);
        } else if (blocked !== undefined) {
            const message = `deploy blocked: ${blocked}`;

            options.logger.error(message);

            return message;
        }
    }

    return undefined;
};

/** Warn when the config `id` (bound as `binding`) still caches queries, or when that can't be read. */
const warnIfCaching = async (request: Request, binding: string, id: string, logger: Logger): Promise<void> => {
    let outcome: Awaited<ReturnType<Request>>;

    try {
        outcome = await request(`/hyperdrive/configs/${encodeURIComponent(id)}`);
    } catch (error) {
        // The check is advisory: a network failure or timeout must not stop the deploy.
        logger.warn(
            `could not check whether the "${binding}" Hyperdrive config has query caching off (${error instanceof Error ? error.message : String(error)}).`,
        );

        return;
    }

    if (!outcome.ok) {
        logger.warn(`could not check whether the "${binding}" Hyperdrive config has query caching off (${describeFailure(outcome)}).`);

        return;
    }

    const { caching } = (typeof outcome.body.result === "object" && outcome.body.result !== null ? outcome.body.result : {}) as {
        caching?: { disabled?: unknown };
    };

    if (caching?.disabled !== true) {
        logger.warn(
            `the "${binding}" Hyperdrive config has query caching on, so .global() tables would read rows up to 75 s old. Run \`wrangler hyperdrive update ${id} --caching-disabled\`.`,
        );
    }
};

/**
 * Warn about each binding that already has a real id but whose config still caches queries. Only a
 * config this deploy creates or reuses gets caching turned off; one whose id was put in by hand, or
 * created before, keeps it on. The check needs the deploy's API credentials and is skipped without
 * them; it never changes the config, since the user chose that id.
 */
const warnCachingOn = async (
    options: Pick<ProvisionHyperdriveOptions, "cwd" | "fetch" | "logger" | "wranglerEnvironment" | "wranglerPath">,
    environment: CloudflareEnvironment,
): Promise<void> => {
    const wranglerPath = options.wranglerPath ?? findWranglerFile(options.cwd);
    const parsed = wranglerPath === undefined ? undefined : readWranglerJsonc<HyperdriveWrangler>(wranglerPath).parsed;
    const scope = options.wranglerEnvironment === undefined ? parsed : parsed?.env?.[options.wranglerEnvironment];
    const { accountId, token } = resolveCloudflareCredentials(environment, scope?.account_id ?? parsed?.account_id);

    if (accountId === undefined || token === undefined) {
        return;
    }

    const request: Request = async (path, init) =>
        cloudflareRestRequest({
            accountId,
            apiToken: token,
            ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
            init: { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
            path,
        });

    for (const entry of Array.isArray(scope?.hyperdrive) ? (scope.hyperdrive as unknown[]) : []) {
        const { binding, id } = (typeof entry === "object" && entry !== null ? entry : {}) as { binding?: unknown; id?: unknown };

        if (typeof binding === "string" && typeof id === "string" && id !== HYPERDRIVE_PLACEHOLDER_ID) {
            // eslint-disable-next-line no-await-in-loop -- one request at a time keeps the warnings in binding order
            await warnIfCaching(request, binding, id, options.logger);
        }
    }
};

/**
 * Replace every placeholder Hyperdrive id in `wrangler.jsonc` with a real config's.
 * Returns the error that blocks the deploy, or `undefined` when nothing is left to do.
 */
const provisionHyperdrive = async (options: ProvisionHyperdriveOptions): Promise<string | undefined> => {
    const environment = options.environment ?? process.env;

    // The "check" phase is followed by "create" in the same deploy; asking once is enough. A dry run calls no API.
    if (options.disableCaching === true && options.checkOnly !== true && options.dryRun !== true) {
        await warnCachingOn(options, environment);
    }

    const scan = scanPlaceholders(options.cwd, options.wranglerEnvironment, options.wranglerPath);

    if (scan === undefined) {
        return undefined;
    }

    const { entries, path, wranglerPath } = scan;
    const { accountId, token } = resolveCloudflareCredentials(environment, scan.accountId);
    const origins = entries.map(({ binding }) => {
        const value = environment[connectionStringVariable(binding)] ?? "";

        return { binding, origin: parseOrigin(value), supplied: value !== "" };
    });
    // Everything a binding needs is checked before the first API call, so a later binding's missing
    // connection string cannot leave an earlier one's config created and its id unrecorded.
    const refused = preflight(origins, token !== undefined && accountId !== undefined, options);

    if (refused !== undefined) {
        return refused;
    }

    if (options.dryRun === true || options.checkOnly === true) {
        return undefined;
    }

    for (const [position, { binding, index }] of entries.entries()) {
        const origin = origins[position]?.origin;

        if (origin === undefined || token === undefined || accountId === undefined) {
            continue;
        }

        try {
            // Written after each binding: a config that exists in the account is recorded at once.
            // eslint-disable-next-line no-await-in-loop -- one config at a time keeps the log in binding order
            const { id, text } = await setUpBinding(
                {
                    accountId,
                    binding,
                    disableCaching: options.disableCaching === true,
                    fetch: options.fetch,
                    index,
                    logger: options.logger,
                    origin,
                    path,
                    token,
                    workerName: scan.workerName,
                    wranglerPath,
                },
                readFileSync(wranglerPath, "utf8"),
            );

            writeFileSync(wranglerPath, text, "utf8");
            recordInGeneratedConfig(
                wranglerPath,
                binding,
                id,
                { built: nonEmpty(environment.CLOUDFLARE_ENV), deployed: options.wranglerEnvironment },
                options.logger,
            );
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            const message = `deploy blocked: the "${binding}" Hyperdrive config could not be set up: ${redact(reason, origins[position]?.origin)}`;

            options.logger.error(message);

            return message;
        }
    }

    return undefined;
};

/** `prepare` hands the artifacts to someone else's deployer, which would receive the placeholder; stop it. */
const blockPlaceholder = (cwd: string, options: Pick<DeployCommandOptions, "env" | "logger">): string | undefined => {
    const binding = scanPlaceholders(cwd, options.env)?.entries[0]?.binding;

    if (binding === undefined) {
        return undefined;
    }

    const message = `prepare blocked: the "${binding}" Hyperdrive binding still has its placeholder id. Run \`lunora deploy\` with ${connectionStringVariable(binding)} set to create the config, or put the id from \`wrangler hyperdrive create\` in wrangler.jsonc.`;

    options.logger.error(message);

    return message;
};

/** A temporary deploy uploads to a throwaway account, where a config made in your real one does not exist. */
const blockTemporary = (cwd: string, options: Pick<DeployCommandOptions, "env" | "logger">): string | undefined => {
    const binding = scanPlaceholders(cwd, options.env)?.entries[0]?.binding;

    if (binding === undefined) {
        return undefined;
    }

    const message = `deploy blocked: the "${binding}" Hyperdrive binding has no config, and a --temporary deploy cannot create one: it would be made in your account while the Worker goes to a temporary one, which a temporary account has no database for. Deploy without --temporary.`;

    options.logger.error(message);

    return message;
};

/**
 * The deploy pipeline's step. It creates account resources, so only a real Cloudflare
 * deploy creates them: a dry run must leave the account alone, and `prepare` (which
 * hands the artifacts to someone else's deployer) only refuses to pass the placeholder on.
 */
const provisionDeployHyperdrive = async (
    cwd: string,
    options: Pick<DeployCommandOptions, "clientBuildEnvironment" | "discoveryCache" | "dryRun" | "env" | "logger" | "temporary">,
    command: PreDeployCommand,
    target: string,
    phase: "check" | "create" = "create",
    wranglerPath?: string,
): Promise<string | undefined> => {
    if (target !== "cloudflare") {
        return undefined;
    }

    if (command === "prepare") {
        return blockPlaceholder(cwd, options);
    }

    if (options.temporary === true) {
        return blockTemporary(cwd, options);
    }

    // A dry run reports a missing connection string or token as a warning and creates nothing. The "check" phase of a real
    // deploy stops on them too, but defers the creation to the "create" phase, the last step before wrangler runs.
    // Only a client build this run gave the --env name as CLOUDFLARE_ENV has written a generated config for that environment. A build
    // that did not run leaves whatever an earlier build wrote, so `built` must not claim the deployed environment for it.
    const environment = options.clientBuildEnvironment === undefined ? undefined : { ...process.env, CLOUDFLARE_ENV: options.clientBuildEnvironment };
    const schema = discoverSchemaInfo(cwd, resolveSchemaDirectory(cwd), options.discoveryCache);

    // A schema that can't be read may still declare `.global({ backend: "hyperdrive" })` tables; caching off is the side that can't serve stale rows.
    if (schema.error !== undefined) {
        options.logger.warn(`could not read the schema (${schema.error}), so Hyperdrive configs are set up with query caching off.`);
    }

    return provisionHyperdrive({
        checkOnly: phase === "check",
        cwd,
        disableCaching: schema.error !== undefined || schema.info?.hasHyperdriveGlobalTable === true,
        dryRun: options.dryRun,
        environment,
        logger: options.logger,
        wranglerEnvironment: options.env,
        wranglerPath,
    });
};

/** Whether the config at `configPath` still has a placeholder Hyperdrive id for the environment `environment` names. */
const hasHyperdrivePlaceholder = (cwd: string, environment: string | undefined, configPath: string): boolean =>
    scanPlaceholders(cwd, environment, configPath) !== undefined;

export type { ProvisionHyperdriveOptions };
export {
    connectionStringVariable,
    deployedConfig,
    generatedConfigPath,
    hasHyperdrivePlaceholder,
    provisionDeployHyperdrive,
    provisionHyperdrive,
    sharedVariable,
};
