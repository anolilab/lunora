/**
 * Give `vite dev` and `vite preview` a database for a Hyperdrive binding that has none.
 *
 * Wrangler refuses to resolve a Hyperdrive binding without a local connection
 * string, which takes the whole dev server down. `startLocalHyperdrive` serves an
 * embedded PGlite for each such binding and hands wrangler its address through
 * the environment variable it reads, before the Cloudflare plugin resolves the
 * worker's bindings. `lunora dev` starts the same database itself, and the Vite
 * child it spawns inherits the variable, so this plugin then finds nothing to do.
 *
 * Every config resolution asks again, and the starter only serves bindings that
 * still have no database, so a binding added after the first start gets one on
 * the next reload. The databases belong to the project, not to one server:
 * `restartServer` resolves the new config before it closes the old server, so a
 * server closing only starts a short countdown, and the databases stop when no
 * server has come back by the end of it.
 */
import { readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { lunoraLine } from "@lunora/config/cli";
import type { LocalHyperdrive } from "@lunora/config/cloudflare";
import { startLocalHyperdrive } from "@lunora/config/cloudflare";
import type { Plugin } from "vite";
import { loadEnv } from "vite";

import type { PendingCloseMap } from "./server-close";
import { registerDevServerClose, runPendingClose } from "./server-close";

/** How long after the last server closes before the databases stop, so a restart keeps them. */
const STOP_GRACE_MS = 5000;

/** How long a resolved config waits for its server before the databases stop: the rest of the config resolution and the plugins' setup still run in between. */
const ARRIVAL_GRACE_MS = 30_000;

interface LocalHyperdriveOptions {
    projectRoot: string;
    /** Injection seam; defaults to the real PGlite. */
    start?: typeof startLocalHyperdrive;
    /** The wrangler config the Cloudflare plugin runs, when it is not the project's own, given Vite's root. */
    wranglerConfigPath?: (viteRoot: string) => string | undefined;
}

/** What a project has running in this process. */
interface Session {
    databases: LocalHyperdrive[];
    /** Startups run one after another, so two config resolutions never start the same binding twice. */
    pending: Promise<void>;
    servers: number;
    /** A shutdown in flight, so a config resolved while it runs starts its databases after it, not into it. */
    stopping: Promise<void>;
    stopTimer?: ReturnType<typeof setTimeout>;
}

const sessions = new Map<string, Session>();

/**
 * The config `vite preview` runs: the one the build wrote, which `@cloudflare/vite-plugin` finds through
 * `.wrangler/deploy/config.json` under Vite's root. The build already flattened it to the environment it was built
 * for, so its bindings are the preview's, whatever `CLOUDFLARE_ENV` says now. `undefined` before a build, and for a
 * pointer whose output was cleaned since: the starter would fail on it and take `vite preview` down before it starts.
 */
const builtWorkerConfig = (root: string): string | undefined => {
    const redirect = resolve(root, ".wrangler", "deploy", "config.json");

    try {
        const { configPath } = JSON.parse(readFileSync(redirect, "utf8")) as { configPath?: unknown };

        if (typeof configPath !== "string" || configPath === "") {
            return undefined;
        }

        const target = resolve(dirname(redirect), configPath);

        return statSync(target, { throwIfNoEntry: false })?.isFile() === true ? target : undefined;
    } catch {
        return undefined;
    }
};

const sessionFor = (projectRoot: string): Session => {
    const existing = sessions.get(projectRoot);

    if (existing !== undefined) {
        return existing;
    }

    const created: Session = { databases: [], pending: Promise.resolve(), servers: 0, stopping: Promise.resolve() };

    sessions.set(projectRoot, created);

    return created;
};

const stopAll = async (session: Session): Promise<void> => {
    const databases = session.databases.splice(0);

    await Promise.allSettled(databases.map(async (database) => database.stop()));
};

/** Stop the databases after the grace period. Unref'd: the countdown must not keep a finished process alive. */
const scheduleStop = (session: Session, graceMs: number): ReturnType<typeof setTimeout> => {
    const timer = setTimeout(() => {
        // A startup still in flight adds its database after the timer fires: wait for it, then stop only if no server has come back.
        session.pending
            .then(async () => {
                if (session.servers === 0) {
                    // eslint-disable-next-line no-param-reassign -- the session is a plain state record, mutated by design
                    session.stopping = stopAll(session);
                    await session.stopping;
                }

                return undefined;
            })
            .catch((): undefined => undefined);
    }, graceMs);

    timer.unref();

    return timer;
};

const localHyperdrive = ({ projectRoot, start = startLocalHyperdrive, wranglerConfigPath }: LocalHyperdriveOptions): Plugin => {
    // Close callbacks of middleware-mode servers, which have no httpServer to listen on.
    const pendingMiddlewareCloses: PendingCloseMap = new Map();

    // A server (dev or preview) now depends on the databases: its close starts the countdown once no other server does.
    const serverCame = (listen: (onClose: () => void) => void): void => {
        const session = sessionFor(projectRoot);
        let closed = false;

        session.servers += 1;
        clearTimeout(session.stopTimer);

        listen(() => {
            // Idempotent: some hosts deliver both close signals for one server.
            if (closed) {
                return;
            }

            closed = true;
            session.servers -= 1;

            if (session.servers === 0) {
                session.stopTimer = scheduleStop(session, STOP_GRACE_MS);
            }
        });
    };

    return {
        async config(config, env) {
            // A build's output is the deploy config; a dev server and a preview both run the worker.
            if (env.command !== "serve") {
                return;
            }

            // `@cloudflare/vite-plugin` copies these keys from Vite's `.env.<mode>` files into `process.env` in its own
            // `config` hook, which runs after this `pre` one. Copied here first, the same way (same root, prefixes, and a
            // value already in `process.env` winning), a `CLOUDFLARE_ENV` or a connection string set only in those files
            // decides which bindings need a database, as it decides what wrangler resolves.
            // The root as the plugins before this one left it, as the Cloudflare plugin reads it after them.
            const root = config.root === undefined ? process.cwd() : resolve(config.root);

            Object.assign(process.env, loadEnv(env.mode, root, ["CLOUDFLARE_", "WRANGLER_HYPERDRIVE_LOCAL_CONNECTION_STRING_"]));

            const session = sessionFor(projectRoot);

            // A server is on its way: the countdown to stop the databases is off until it has come and gone again.
            clearTimeout(session.stopTimer);

            const previous = session.pending;
            const attempt = (async () => {
                await previous;
                // A shutdown already running would close what this start opens, so it finishes first.
                await session.stopping;

                const local = await start({
                    onWarning: (message) => {
                        // eslint-disable-next-line no-console -- the dev server's logger isn't available while the Cloudflare plugin resolves its config.
                        console.warn(lunoraLine(message));
                    },
                    projectRoot,
                    wranglerConfigPath: (env.isPreview === true ? builtWorkerConfig(root) : undefined) ?? wranglerConfigPath?.(root),
                });

                if (local !== undefined) {
                    session.databases.push(local);
                }

                if (local !== undefined && local.bindings.length > 0) {
                    // eslint-disable-next-line no-console -- see above.
                    console.info(lunoraLine(`Hyperdrive ${local.bindings.join(", ")}: embedded Postgres (PGlite), data in .wrangler/state/lunora-pglite.`));
                }
            })();

            // Later attempts queue behind this one whether it succeeds or not; only this caller sees its error.
            session.pending = attempt.catch((): undefined => undefined);

            try {
                await attempt;
            } finally {
                // The countdown restarts once the startup is done, so a server gets the grace period to arrive and
                // a replacement that never does (its config failed later) does not keep the databases running.
                if (session.servers === 0) {
                    clearTimeout(session.stopTimer);
                    session.stopTimer = scheduleStop(session, ARRIVAL_GRACE_MS);
                }
            }
        },
        buildEnd() {
            // Middleware-mode close (no httpServer to listen on); a no-op in classic dev mode and for a build.
            runPendingClose(pendingMiddlewareCloses, this.environment);
        },
        configureServer(server) {
            serverCame((onClose) => {
                registerDevServerClose(server, pendingMiddlewareCloses, onClose);
            });
        },
        configurePreviewServer(server) {
            serverCame((onClose) => {
                server.httpServer.once("close", onClose);
            });
        },
        enforce: "pre",
        name: "lunora:local-hyperdrive",
    };
};

export default localHyperdrive;
