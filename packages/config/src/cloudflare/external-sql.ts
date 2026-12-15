/**
 * Which of a dev session's SQL bindings reach a database off this machine. `.global()` tables live in D1 or
 * behind Hyperdrive, so a write the local worker makes to one of them lands wherever that binding points: a
 * `remote: true` D1 or Hyperdrive binding is the deployed database, and a Hyperdrive connection string can name any host.
 * `lunora pull` refuses to replace rows through a session that reports one.
 */
import { LOCAL_CONNECTION_STRING_PREFIXES } from "./local-hyperdrive";
import { readWranglerJsonc } from "./wrangler-path";

interface ExternalSqlOptions {
    /** The wrangler config the session's worker runs; `undefined` when it has none. */
    configPath: string | undefined;
    /** Where wrangler's Hyperdrive connection-string variables are read. Defaults to `process.env`. */
    env?: NodeJS.ProcessEnv;
    /** The wrangler environment the session selects (`CLOUDFLARE_ENV`). */
    environment?: string;
    /** `false` when the session starts no remote proxy (`wrangler dev --local`), which keeps a `remote: true` binding local. */
    remoteProxy?: boolean;
}

type Entries = ReadonlyArray<{ binding?: unknown; localConnectionString?: unknown; remote?: unknown } | null | undefined>;

interface SqlSections {
    d1_databases?: Entries;
    hyperdrive?: Entries;
}

/** A dotted-quad in 127.0.0.0/8, not a DNS name that merely starts with `127.` (`127.example.com`). */
const LOOPBACK_IPV4 = /^127(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/u;

/** A Unix socket directory (`/var/run/postgresql`) is on this machine by definition. */
const isLocalHost = (host: string): boolean => host.startsWith("/") || host === "localhost" || host === "::1" || host === "[::1]" || LOOPBACK_IPV4.test(host);

/**
 * Whether a connection string names this machine. One that does not parse is taken as off it. libpq and `pg` also
 * take the host from `?host=` (with an empty authority, a socket directory or any host) and dial `?hostaddr=` in
 * its place, so all of them must be local; an empty authority with neither is the default local socket.
 */
const isLocalConnectionString = (value: string): boolean => {
    try {
        const url = new URL(value);
        // `postgres:` and `mysql:` are not special schemes, so their host stays percent-encoded.
        const hostname = decodeURIComponent(url.hostname);
        const hosts = [...(hostname === "" ? [] : [hostname]), ...url.searchParams.getAll("host"), ...url.searchParams.getAll("hostaddr")];

        return hosts.every((host) => isLocalHost(host));
    } catch {
        return false;
    }
};

const isExternalHyperdrive = (entry: NonNullable<Entries[number]>, binding: string, env: NodeJS.ProcessEnv, remoteProxy: boolean | undefined): boolean => {
    // A `remote: true` binding connects to the deployed Hyperdrive config through the remote proxy.
    if (entry.remote === true && remoteProxy !== false) {
        return true;
    }

    // Every place wrangler may take the database from: whichever of them it uses, none may point elsewhere.
    const candidates = [entry.localConnectionString, ...LOCAL_CONNECTION_STRING_PREFIXES.map((prefix) => env[`${prefix}${binding}`])];

    return candidates.some((value) => typeof value === "string" && value !== "" && !isLocalConnectionString(value));
};

/** Read the config, or `undefined` when it is missing or does not parse. */
const readSqlSections = (configPath: string): (SqlSections & { env?: Record<string, SqlSections | undefined> }) | undefined => {
    try {
        return readWranglerJsonc<SqlSections & { env?: Record<string, SqlSections | undefined> }>(configPath).parsed;
    } catch {
        return undefined;
    }
};

/**
 * The labels (`DB (D1)`, `PG (Hyperdrive)`) of the bindings in {@link ExternalSqlOptions.configPath} that reach a
 * database off this machine, or `undefined` when that config cannot be read: unknown is not local.
 */
const externalSqlBindings = (options: ExternalSqlOptions): string[] | undefined => {
    if (options.configPath === undefined) {
        return [];
    }

    const env = options.env ?? process.env;
    const parsed = readSqlSections(options.configPath);

    if (parsed === undefined) {
        return undefined;
    }

    // Neither section inherits into a named environment: a session that selects one reads that block's own arrays.
    const named = options.environment === undefined || options.environment === "" ? undefined : parsed.env?.[options.environment];
    const sections: SqlSections = named ?? parsed;
    const labels: string[] = [];

    for (const entry of options.remoteProxy === false ? [] : (sections.d1_databases ?? [])) {
        if (entry?.remote === true && typeof entry.binding === "string") {
            labels.push(`${entry.binding} (D1)`);
        }
    }

    for (const entry of sections.hyperdrive ?? []) {
        if (typeof entry?.binding !== "string") {
            continue;
        }

        if (isExternalHyperdrive(entry, entry.binding, env, options.remoteProxy)) {
            labels.push(`${entry.binding} (Hyperdrive)`);
        }
    }

    return labels;
};

export type { ExternalSqlOptions };
export { externalSqlBindings, isLocalConnectionString };
