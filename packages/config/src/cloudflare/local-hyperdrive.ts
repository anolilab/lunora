/**
 * A Postgres for `lunora dev` behind a Hyperdrive binding.
 *
 * Wrangler refuses to start a dev session for a Hyperdrive binding that has no
 * local database to dial, and a developer who has not set one up gets an error
 * naming an environment variable. Here that database is an embedded PGlite
 * (real Postgres compiled to WASM) behind its wire-protocol socket server, so
 * `ctx.sql` works with no Docker and no account. Its data directory sits under
 * `.wrangler/`, so rows survive a restart.
 *
 * Only a binding with nothing of its own is served: an explicit
 * `localConnectionString` in `wrangler.jsonc`, or the environment variable wrangler
 * reads, always wins. The connection string is handed to wrangler through that
 * same variable, which both `wrangler dev` and the Cloudflare Vite plugin read
 * when they resolve bindings, so it never touches the user's config file.
 *
 * `@electric-sql/pglite` and `@electric-sql/pglite-socket` are optional peers,
 * loaded on demand: an app without Hyperdrive never pays for them.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, linkSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { relative } from "node:path";

import join from "../path";
import { findWranglerFile, readWranglerJsonc } from "./wrangler-path";

/** Wrangler's variable for a binding's local database; the `WRANGLER_` spelling is its deprecated twin. */
const LOCAL_CONNECTION_STRING_PREFIXES = ["CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_", "WRANGLER_HYPERDRIVE_LOCAL_CONNECTION_STRING_"] as const;

/** The variable that points wrangler at `binding`'s local database. */
const variableFor = (binding: string): string => `${LOCAL_CONNECTION_STRING_PREFIXES[0]}${binding}`;

/** The two packages PGlite is served from, and the install line a missing one is told to run. */
const INSTALL_HINT = "pnpm add -D @electric-sql/pglite @electric-sql/pglite-socket";

/** The slice of PGlite this module drives, so a test can stand in for the WASM engine. */
interface PgliteRuntime {
    createServer: (dataDirectory: string) => Promise<{ connectionString: string; stop: () => Promise<void> }>;
}

interface StartLocalHyperdriveOptions {
    /** Defaults to `process.env`; the connection strings are written here and removed again by `stop`. */
    env?: NodeJS.ProcessEnv;
    /** Injection seam; defaults to the real PGlite. Resolves `undefined` when it is not installed. */
    load?: () => Promise<PgliteRuntime | undefined>;
    /** Called once with a line to show the developer when the database could not be started. */
    onWarning?: (message: string) => void;
    projectRoot: string;
    /** The wrangler config the session actually runs (the Cloudflare plugin's `configPath`); defaults to the project's own. */
    wranglerConfigPath?: string;
}

interface LocalHyperdrive {
    /** The bindings served by PGlite. */
    bindings: string[];
    stop: () => Promise<void>;
}

/** An address nothing listens on: port 1 refuses the connection at once. */
const UNAVAILABLE_CONNECTION_STRING = "postgres://postgres:postgres@127.0.0.1:1/postgres"; // gitleaks:allow -- a placeholder that connects to nothing

/** Whether wrangler would find a local database for `binding` without help. */
const hasLocalDatabase = (binding: string, entry: { localConnectionString?: unknown }, env: NodeJS.ProcessEnv): boolean =>
    (typeof entry.localConnectionString === "string" && entry.localConnectionString !== "") ||
    // The refusing address is what an earlier attempt left when it could not serve a database, not one the developer supplied:
    // a later attempt (a Vite restart after installing PGlite, or the other process letting go of the lock) may try again.
    LOCAL_CONNECTION_STRING_PREFIXES.some((prefix) => {
        const value = env[`${prefix}${binding}`] ?? "";

        return value !== "" && value !== UNAVAILABLE_CONNECTION_STRING;
    });

/** The Hyperdrive bindings in `wrangler.jsonc` that nothing local backs yet. */
const bindingsNeedingDatabase = (
    projectRoot: string,
    env: NodeJS.ProcessEnv,
    wranglerEnvironment: string | undefined = env["CLOUDFLARE_ENV"],
    configPath?: string,
): string[] => {
    const wranglerPath = configPath ?? findWranglerFile(projectRoot);
    type Entries = ReadonlyArray<{ binding?: string; localConnectionString?: string } | null>;
    const parsed =
        wranglerPath === undefined
            ? undefined
            : readWranglerJsonc<{ env?: Record<string, { hyperdrive?: Entries } | undefined>; hyperdrive?: Entries }>(wranglerPath).parsed;
    // `hyperdrive` does not inherit into an environment: a named session reads that block's own array.
    const named = wranglerEnvironment === undefined || wranglerEnvironment === "" ? undefined : parsed?.env?.[wranglerEnvironment];
    const entries = named === undefined ? parsed?.hyperdrive : named.hyperdrive;

    return (entries ?? []).flatMap((entry) =>
        typeof entry?.binding === "string" && entry.binding !== "" && !hasLocalDatabase(entry.binding, entry, env) ? [entry.binding] : [],
    );
};

/** The slice of PGlite and its socket server that {@link serveDatabase} drives, so a test can stand in for them. */
interface PgliteParts {
    PGlite: { create: (options: { dataDir: string; extensions?: Record<string, unknown> }) => Promise<{ close: () => Promise<void> }> };
    PGLiteSocketServer: new (options: { db: never; host: string; maxConnections: number; port: number }) => {
        getServerConn: () => string;
        start: () => Promise<void>;
        stop: () => Promise<void>;
    };
    vector?: unknown;
}

/**
 * Open a persistent PGlite in `dataDirectory` and serve it on a free loopback port. A server that
 * fails to start closes the database it opened, because the caller gets no handle to do it with.
 */
const serveDatabase = async (
    { PGlite, PGLiteSocketServer, vector }: PgliteParts,
    dataDirectory: string,
): Promise<{ connectionString: string; stop: () => Promise<void> }> => {
    const database = await PGlite.create({ dataDir: dataDirectory, ...(vector === undefined ? {} : { extensions: { vector } }) });
    let server: InstanceType<PgliteParts["PGLiteSocketServer"]> | undefined;

    try {
        // Port 0 lets the OS pick a free one; a pool opens several connections, which PGlite's single-connection default would refuse.
        server = new PGLiteSocketServer({ db: database as never, host: "127.0.0.1", maxConnections: 16, port: 0 });
        await server.start();
    } catch (error) {
        // The caller gets no handle for a server that failed to start, so the open database is closed here.
        await Promise.allSettled([server?.stop(), database.close()]);

        throw error;
    }

    const [host = "127.0.0.1", port = "5432"] = server.getServerConn().split(":");

    return {
        // PGlite authenticates as "trust", so these credentials are placeholders.
        connectionString: `postgres://postgres:postgres@${host}:${port}/postgres`, // gitleaks:allow
        stop: async () => {
            try {
                await server.stop();
            } finally {
                // The database closes even when the socket's shutdown fails, before the caller lets go of the directory.
                await database.close();
            }
        },
    };
};

const UNSAFE_PATH_CHARACTER = /[^\w-]/gu;

/**
 * A directory name for a binding that cannot leave the state directory. A name with anything but
 * letters, digits, `_` and `-` (so no `..`, no separator) is cleaned and closed with a short hash of
 * the original, which keeps two such names apart.
 */
const directoryNameFor = (binding: string): string => {
    const safe = binding.replaceAll(UNSAFE_PATH_CHARACTER, "_");

    return safe === binding ? binding : `${safe}-${createHash("sha256").update(binding).digest("hex").slice(0, 8)}`;
};

/** Whether a process id is running. `EPERM` means it exists but belongs to someone else. */
const isProcessAlive = (pid: number): boolean => {
    try {
        process.kill(pid, 0);

        return true;
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === "EPERM";
    }
};

/** What taking a data directory's lock came to: the release to call on stop, or the process that holds it. */
type DirectoryLock = { holder: number | undefined } | { release: () => void };

/**
 * Whether the project's only SQL driver is `mysql2`: then the embedded Postgres cannot back its
 * Hyperdrive binding, and the developer needs a local MySQL of their own. A project with a Postgres
 * driver (`pg`, `postgres`), or none that can be read, is assumed to want Postgres.
 */
const isMysqlOnly = (projectRoot: string): boolean => {
    try {
        const manifest = JSON.parse(readFileSync(join(projectRoot, "package.json"), "utf8")) as {
            dependencies?: Record<string, unknown>;
            devDependencies?: Record<string, unknown>;
        };
        const names = new Set([...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.devDependencies ?? {})]);

        return names.has("mysql2") && !names.has("pg") && !names.has("postgres");
    } catch {
        return false;
    }
};

/** Locks this process holds, so a second starter here sees a live owner instead of a pid it takes for stale. */
const heldHere = new Set<string>();

/** Remove every lock this process still holds. Synchronous, so it can run from an `exit` handler. */
const releaseHeldLocks = (): void => {
    for (const lockPath of heldHere) {
        rmSync(lockPath, { force: true });
    }

    heldHere.clear();
};

let exitHookInstalled = false;

/** A process that quits (`q`, Ctrl+C, SIGTERM) before the databases' grace period ends would leave its locks behind. */
const installExitHook = (): void => {
    if (!exitHookInstalled) {
        exitHookInstalled = true;
        process.once("exit", releaseHeldLocks);
    }
};

/** What a lock file names. `pid` is -1 unless `kind` is `"pid"`; `token` identifies the acquisition, not just the process. */
interface LockHolder {
    kind: "garbage" | "gone" | "pid" | "unreadable";
    pid: number;
    token: string;
}

const readHolder = (lockPath: string): LockHolder => {
    try {
        const [first = "", token = ""] = readFileSync(lockPath, "utf8").split("\n");
        const pid = Number.parseInt(first, 10);

        return Number.isInteger(pid) ? { kind: "pid", pid, token } : { kind: "garbage", pid: -1, token: "" };
    } catch (error) {
        // Only a missing file is "gone"; any other failure leaves the owner unchecked, so the lock stays respected.
        return { kind: (error as NodeJS.ErrnoException).code === "ENOENT" ? "gone" : "unreadable", pid: -1, token: "" };
    }
};

/** The pid a lock names, or `undefined` when the file was unreadable, garbage or gone. */
const knownPid = (holder: LockHolder): number | undefined => (holder.kind === "pid" ? holder.pid : undefined);

/** The warning's pid clause, empty when no pid is known. */
const describeHolder = (pid: number | undefined): string => (pid === undefined ? "" : ` (pid ${String(pid)})`);

/** Whether the lock names another process that is running. */
const isOtherLiveProcess = (holder: LockHolder): boolean => holder.kind === "pid" && holder.pid !== process.pid && isProcessAlive(holder.pid);

/** Link the private file into place, or `undefined` when the lock already exists. */
const publishLock = (mine: string, lockPath: string): DirectoryLock | undefined => {
    try {
        linkSync(mine, lockPath);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
            throw error;
        }

        return undefined;
    }

    heldHere.add(lockPath);
    installExitHook();

    return {
        release: () => {
            // Idempotent, and only for the lock this starter took: a second call finds nothing to remove.
            if (heldHere.delete(lockPath)) {
                rmSync(lockPath, { force: true });
            }
        },
    };
};

/**
 * Move a stale lock aside, which only one contender can win. If what was moved turns out to be a live
 * process's (another contender had already replaced the stale one), it is put back and that process is
 * reported as the holder. `undefined` means the way is clear to try the link again.
 */
const takeOverStale = (lockPath: string, stale: LockHolder): DirectoryLock | undefined => {
    const aside = `${lockPath}.stale.${randomUUID()}`;

    try {
        renameSync(lockPath, aside);
    } catch {
        return undefined;
    }

    const moved = readHolder(aside);

    try {
        if (moved.token !== stale.token && isOtherLiveProcess(moved)) {
            try {
                linkSync(aside, lockPath);
            } catch {
                // Somebody linked a lock in meanwhile; theirs stands.
            }

            return { holder: moved.pid };
        }

        return undefined;
    } finally {
        rmSync(aside, { force: true });
    }
};

/**
 * Take the lock beside a data directory. Two engines on one PGlite directory would corrupt it, and
 * `vite dev` has no `.lunora/dev.json` claim to prevent that the way `lunora dev` does.
 *
 * The pid is written to a private file and hard-linked into place, which fails atomically if the lock
 * exists, so a lock is never seen half-written and a contender can't mistake an acquisition in
 * progress for a stale one. A lock whose process has gone is taken over (see {@link takeOverStale}).
 */
const lockDirectory = (lockPath: string): DirectoryLock => {
    const mine = `${lockPath}.${String(process.pid)}.${randomUUID()}`;

    // The pid names the process; the token names this acquisition, so a reused pid is not mistaken for the lock it replaced.
    writeFileSync(mine, `${String(process.pid)}\n${randomUUID()}`, "utf8");

    try {
        for (let attempt = 0; attempt < 3; attempt += 1) {
            const published = publishLock(mine, lockPath);

            if (published !== undefined) {
                return published;
            }

            if (heldHere.has(lockPath)) {
                return { holder: process.pid };
            }

            const holder = readHolder(lockPath);

            if (holder.kind === "unreadable" || isOtherLiveProcess(holder)) {
                return { holder: knownPid(holder) };
            }

            // Gone: the next attempt takes it. Otherwise it is stale: its process has gone, it is not a pid,
            // or it is a lock this process never released.
            const blocked = holder.kind === "gone" ? undefined : takeOverStale(lockPath, holder);

            if (blocked !== undefined) {
                return blocked;
            }
        }

        return { holder: knownPid(readHolder(lockPath)) };
    } finally {
        rmSync(mine, { force: true });
    }
};

/** A module-not-found error that names one of the PGlite packages. */
const PGLITE_PACKAGE = /@electric-sql\/pglite/u;

/** The real PGlite, or `undefined` when either package is not installed. */
const loadPglite = async (): Promise<PgliteRuntime | undefined> => {
    try {
        const [{ PGlite }, { PGLiteSocketServer }] = await Promise.all([import("@electric-sql/pglite"), import("@electric-sql/pglite-socket")]);
        // Optional: pgvector ships separately, and `CREATE EXTENSION vector` needs it loaded.
        const vector = await import("@electric-sql/pglite-pgvector").then(
            (module_) => module_.vector,
            (): undefined => undefined,
        );

        return { createServer: async (dataDirectory) => serveDatabase({ PGlite, PGLiteSocketServer, vector }, dataDirectory) };
    } catch (error) {
        // Only a package that isn't installed reads as missing; an installed one that throws on import keeps its error.
        const { code, message } = error as { code?: string; message?: string };

        if ((code === "ERR_MODULE_NOT_FOUND" || code === "MODULE_NOT_FOUND") && PGLITE_PACKAGE.test(message ?? "")) {
            return undefined;
        }

        throw error;
    }
};

/** Load the embedded Postgres, keeping the reason when an installed package throws instead of rethrowing it. */
const tryLoad = async (load: () => Promise<PgliteRuntime | undefined>): Promise<{ failure?: string; runtime?: PgliteRuntime }> => {
    try {
        return { runtime: await load() };
    } catch (error) {
        return { failure: error instanceof Error ? error.message : String(error) };
    }
};

/** Start one database under `lock`; the lock is released when the start fails, or when the database stops. */
const startServer = async (
    runtime: PgliteRuntime,
    directory: string,
    lock: { release: () => void },
): Promise<{ connectionString: string; stop: () => Promise<void> }> => {
    try {
        const server = await runtime.createServer(directory);

        return {
            connectionString: server.connectionString,
            stop: async () => {
                try {
                    await server.stop();
                } finally {
                    lock.release();
                }
            },
        };
    } catch (error) {
        lock.release();

        throw error;
    }
};

/** The embedded Postgres is installed but threw while loading: say why, instead of asking for an install. */
const loadFailureWarning = (bindings: ReadonlyArray<string>, reason: string): string =>
    `Hyperdrive binding ${bindings.map((binding) => `"${binding}"`).join(", ")}: the embedded Postgres is installed but failed to load (${reason}), so \`ctx.sql\` will fail to connect in dev. ` +
    `Set ${variableFor(bindings[0] ?? "<BINDING>")} to use a database of your own.`;

/** Why the bindings get no embedded database: MySQL needs a local MySQL of the developer's own, otherwise PGlite isn't installed. */
const noDatabaseWarning = (bindings: ReadonlyArray<string>, mysql: boolean): string => {
    const names = bindings.map((binding) => `"${binding}"`).join(", ");
    const variable = variableFor(bindings[0] ?? "<BINDING>");

    return mysql
        ? `Hyperdrive binding ${names}: this project's SQL driver is mysql2, and the embedded database speaks PostgreSQL, so \`ctx.sql\` will fail to connect in dev. Set ${variable} to a local MySQL connection string.`
        : `Hyperdrive binding ${names} has no local database, so \`ctx.sql\` will fail to connect in dev. Run \`${INSTALL_HINT}\` for an embedded Postgres, or set ${variable}.`;
};

/** Why the embedded Postgres did not start; from data it already had, how to discard that data or go around it. */
const startFailureWarning = (projectRoot: string, error: unknown, existing: { binding: string; directory: string } | undefined): string => {
    const reason = error instanceof Error ? error.message : String(error);

    if (existing === undefined) {
        return `Could not start the embedded Postgres for Hyperdrive: ${reason}`;
    }

    const shown = relative(projectRoot, existing.directory);

    return (
        `Could not start the embedded Postgres for Hyperdrive binding "${existing.binding}" from its existing data in ${shown}: ${reason}. ` +
        `If that data was written by an older embedded Postgres, delete ${shown} to start over (this discards its local rows), ` +
        `or set ${variableFor(existing.binding)} to use a database of your own.`
    );
};

/**
 * Start a PGlite for every Hyperdrive binding with no local database, and point
 * wrangler at it through its environment variable. Resolves `undefined` when
 * there is nothing to serve, or when PGlite is not installed (after saying how
 * to install it).
 */
const startLocalHyperdrive = async (options: StartLocalHyperdriveOptions): Promise<LocalHyperdrive | undefined> => {
    const env = options.env ?? process.env;
    const bindings = bindingsNeedingDatabase(options.projectRoot, env, undefined, options.wranglerConfigPath);

    if (bindings.length === 0) {
        return undefined;
    }

    // Bindings that get no database still get an address that refuses connections, so wrangler starts the
    // session and `ctx.sql` fails with a connection error, instead of the whole dev server refusing to boot.
    // What this call wrote into the environment, so releasing it removes only that: a later call may have replaced a value.
    const written = new Map<string, string>();
    const makeUnavailable = (binding: string): void => {
        env[variableFor(binding)] = UNAVAILABLE_CONNECTION_STRING;
        written.set(binding, UNAVAILABLE_CONNECTION_STRING);
    };
    const started: { binding: string; stop: () => Promise<void> }[] = [];
    const release = async (): Promise<void> => {
        // Emptied as it goes, so a second call (the failure path, then the caller's stop) has nothing left to stop or unlock.
        const stopping = started.splice(0);
        const entries = [...written];

        written.clear();

        for (const [binding, value] of entries) {
            if (env[variableFor(binding)] === value) {
                Reflect.deleteProperty(env, variableFor(binding));
            }
        }

        await Promise.allSettled(stopping.map(async (server) => server.stop()));
    };
    const mysql = isMysqlOnly(options.projectRoot);
    const { failure: loadFailure, runtime } = mysql ? { failure: undefined, runtime: undefined } : await tryLoad(options.load ?? loadPglite);

    if (runtime === undefined) {
        options.onWarning?.(loadFailure === undefined ? noDatabaseWarning(bindings, mysql) : loadFailureWarning(bindings, loadFailure));

        for (const binding of bindings) {
            makeUnavailable(binding);
        }

        return { bindings: [], stop: release };
    }

    // The binding whose engine is booting from data it already had: a start that fails there is most
    // likely data an older embedded Postgres wrote, which only the developer may decide to discard.
    let startingFromExistingData: { binding: string; directory: string } | undefined;

    try {
        for (const binding of bindings) {
            const directory = join(options.projectRoot, ".wrangler", "state", "lunora-pglite", directoryNameFor(binding));
            const existed = existsSync(directory);

            mkdirSync(directory, { recursive: true });

            const lock = lockDirectory(`${directory}.lock`);

            if ("holder" in lock) {
                options.onWarning?.(
                    `Hyperdrive binding "${binding}": another process${describeHolder(lock.holder)} has its embedded Postgres open, so \`ctx.sql\` will fail to connect here. Stop it, or set ${variableFor(binding)} to use a database of your own.`,
                );
                makeUnavailable(binding);

                continue;
            }

            // Sequential: two engines booting at once contend for the same WASM instantiation.
            startingFromExistingData = existed ? { binding, directory } : undefined;

            // eslint-disable-next-line no-await-in-loop -- two engines booting at once contend for the same WASM instantiation
            const server = await startServer(runtime, directory, lock);

            startingFromExistingData = undefined;

            started.push({ binding, stop: server.stop });
            env[variableFor(binding)] = server.connectionString;
            written.set(binding, server.connectionString);
        }
    } catch (error) {
        options.onWarning?.(startFailureWarning(options.projectRoot, error, startingFromExistingData));

        await release();

        // Every binding, including the ones that had started, still gets the refusing address.
        for (const binding of bindings) {
            makeUnavailable(binding);
        }

        return { bindings: [], stop: release };
    }

    return { bindings: started.map(({ binding }) => binding), stop: release };
};

export type { LocalHyperdrive, PgliteParts, PgliteRuntime, StartLocalHyperdriveOptions };
export { bindingsNeedingDatabase, LOCAL_CONNECTION_STRING_PREFIXES, releaseHeldLocks, serveDatabase, startLocalHyperdrive };
