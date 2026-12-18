/**
 * Which of a dev session's SQL bindings reach a database off this machine. `.global()` tables live in D1 or
 * behind Hyperdrive, so a write the local worker makes to one of them lands wherever that binding points: a
 * `remote: true` D1 or Hyperdrive binding is the deployed database, and a Hyperdrive connection string can name any host.
 * A remote binding the app writes through (KV, R2, a queue producer, a service, Vectorize, send_email, and AI Search and Artifacts,
 * which have no local mode) is listed too: the import runs the app's triggers, which can write there or schedule jobs
 * that do.
 * `lunora pull` refuses to replace rows through a session that reports one.
 */
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

import join from "../path";
import { LOCAL_CONNECTION_STRING_PREFIXES } from "./local-hyperdrive";
import { readWranglerJsonc } from "./wrangler-path";

interface ExternalSqlOptions {
    /** A config the session's worker runs instead of the project's own; `undefined` for the project's own. */
    configPath: string | undefined;
    /** Where wrangler's Hyperdrive connection-string variables are read. Defaults to `process.env`. */
    env?: NodeJS.ProcessEnv;
    /** The wrangler environment the session selects (`CLOUDFLARE_ENV`). */
    environment?: string;
    /** Where the project's own wrangler config is looked up when {@link ExternalSqlOptions.configPath} is unset. */
    projectRoot: string;
    /** `false` when the session starts no remote proxy (`wrangler dev --local`), which keeps a `remote: true` binding local. */
    remoteProxy?: boolean;
}

type Entries = ReadonlyArray<{ binding?: unknown; localConnectionString?: unknown; name?: unknown; remote?: unknown } | null | undefined>;

interface SqlSections {
    ai_search?: Entries;
    ai_search_namespaces?: Entries;
    artifacts?: Entries;
    d1_databases?: Entries;
    hyperdrive?: Entries;
    kv_namespaces?: Entries;
    queues?: { producers?: Entries } | null;
    r2_buckets?: Entries;
    send_email?: Entries;
    services?: Entries;
    vectorize?: Entries;
}

/**
 * The labels of the remote bindings a trigger or a job it schedules can write deployed data through. AI Search has no
 * local simulator and Artifacts is remote in the wrangler versions Lunora supports, so both reach the deployed service
 * with or without `remote: true`.
 */
const remoteWriteBindings = (sections: SqlSections, remoteProxy: boolean): string[] =>
    (
        [
            [sections.kv_namespaces, "KV", false],
            [sections.r2_buckets, "R2", false],
            [sections.queues?.producers, "Queue", false],
            [sections.services, "Service", false],
            [sections.vectorize, "Vectorize", false],
            // A remote one sends real mail, to real recipients, from a job a replayed row's trigger schedules.
            [sections.send_email, "send_email", false],
            [sections.ai_search, "AI Search", true],
            [sections.ai_search_namespaces, "AI Search namespace", true],
            [sections.artifacts, "Artifacts", true],
        ] as const
    ).flatMap(([entries, kind, alwaysRemote]) =>
        (Array.isArray(entries) ? (entries as Entries) : []).flatMap((entry) => {
            // `send_email` names its binding with `name`; every other section with `binding`.
            const label = entry?.binding ?? entry?.name;

            return (alwaysRemote || (remoteProxy && entry?.remote === true)) && typeof label === "string" ? [`${label} (${kind})`] : [];
        }),
    );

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
 * The config `wrangler dev` loads with no `--config`: the nearest `wrangler.json` from the project root up, else the
 * nearest `wrangler.jsonc`, else `wrangler.toml`. Not the order `findWranglerFile` probes, which is the Vite plugin's.
 */
const wranglerDefaultConfig = (projectRoot: string): string | undefined => {
    for (const name of ["wrangler.json", "wrangler.jsonc", "wrangler.toml"]) {
        for (let directory = resolve(projectRoot); ; directory = dirname(directory)) {
            const candidate = join(directory, name);

            if (existsSync(candidate)) {
                return candidate;
            }

            if (dirname(directory) === directory) {
                break;
            }
        }
    }

    return undefined;
};

/**
 * The config the session's worker runs (`path` unset when there is none), or `undefined` when wrangler would load
 * one this JSONC reader cannot see into.
 */
const sessionConfig = (options: ExternalSqlOptions): { path: string | undefined } | undefined => {
    if (options.configPath !== undefined) {
        return { path: options.configPath };
    }

    // With no `--config`, `wrangler dev` follows a build's `.wrangler/deploy/config.json` to the config it generated.
    if (existsSync(join(options.projectRoot, ".wrangler", "deploy", "config.json"))) {
        return undefined;
    }

    const path = wranglerDefaultConfig(options.projectRoot);

    // With none of the three, there are no bindings.
    return path?.endsWith(".toml") === true ? undefined : { path };
};

/**
 * The labels (`DB (D1)`, `PG (Hyperdrive)`) of the bindings in the session's wrangler config that reach a
 * database off this machine, or `undefined` when that config cannot be read: unknown is not local.
 */
const externalSqlBindings = (options: ExternalSqlOptions): string[] | undefined => {
    const config = sessionConfig(options);

    if (config === undefined) {
        return undefined;
    }

    const configPath = config.path;

    if (configPath === undefined) {
        return [];
    }

    const env = options.env ?? process.env;
    const parsed = readSqlSections(configPath);

    if (parsed === undefined) {
        return undefined;
    }

    // Neither section inherits into a named environment: a session that selects one reads that block's own arrays.
    const named = options.environment === undefined || options.environment === "" ? undefined : parsed.env?.[options.environment];
    const sections: SqlSections = named ?? parsed;
    const labels: string[] = remoteWriteBindings(sections, options.remoteProxy !== false);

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
export { externalSqlBindings, isLocalConnectionString, wranglerDefaultConfig };
