import type { FSWatcher } from "node:fs";
import { watch } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

import { activeWranglerEnvironment, readDevServerState, readDevVariablesRecord, updateDevServerState, wranglerDotenvFiles } from "@lunora/config";
import { externalSqlBindings, wranglerDefaultConfig } from "@lunora/config/cloudflare";

import type { Logger } from "../../util/logger";
import type { DevCommandOptions, DevCommandPlan } from "./types";

/** The configs the planned `wrangler dev` runs, in order: wrangler takes the first as the primary Worker. */
const configArgs = (args: ReadonlyArray<string>): string[] =>
    args.flatMap((argument, index) => (argument === "--config" && args[index + 1] !== undefined ? [args[index + 1] as string] : []));

/**
 * Each `.env` file `wrangler dev` loads into its own environment at startup, where it reads the variable that points a
 * Hyperdrive binding at its local database. Every one is checked, not their merge: which of them wrangler
 * takes depends on its `--env` and the shell, and none may point off this machine. One it cannot read, it skips.
 */
const wranglerDotenv = (cwd: string): Record<string, string>[] =>
    wranglerDotenvFiles(activeWranglerEnvironment()).flatMap((file) => {
        try {
            return [readDevVariablesRecord(join(cwd, file)) ?? {}];
        } catch {
            return [];
        }
    });

/** Whether this process runs the worker whose `externalSql` it records (see {@link sessionExternalSql}). */
const ownsExternalSql = (plan: DevCommandPlan, target: string): boolean =>
    plan.flavor === "wrangler" && plan.workerEnabled && plan.celldSession !== true && plan.nodeHost !== true && target === "cloudflare";

/**
 * What this session records as `externalSql` in `.lunora/dev.json`: the SQL bindings its worker reaches off this
 * machine, or `undefined` when this process does not run that worker with a config it can read (`--no-worker`,
 * the framework flavors, whose record `@lunora/vite` owns, and a target with its own dev server). The Node host
 * records its own, from the bindings each version it serves was built with.
 *
 * Read from the `--config` arguments wrangler is started with, so it is the file wrangler loads, and from every
 * sibling Worker after the first: a trigger can call one through a local service binding, and it writes wherever its
 * own bindings point. Unknown when any of them cannot be read.
 */
const sessionExternalSql = (
    plan: DevCommandPlan,
    options: DevCommandOptions,
    cwd: string,
    target: string,
    dotenv: ReadonlyArray<Record<string, string>> = wranglerDotenv(cwd),
): string[] | undefined => {
    if (!ownsExternalSql(plan, target)) {
        return undefined;
    }

    const [primary, ...siblings] = configArgs(plan.wrangler.args);
    const workers = [primary, ...siblings].flatMap((configPath) =>
        [process.env, ...dotenv].map((env) =>
            externalSqlBindings({
                configPath,
                env,
                environment: process.env["CLOUDFLARE_ENV"],
                projectRoot: cwd,
                // `--local` starts wrangler with no remote proxy session (see `resolveRemotePlan`).
                remoteProxy: options.remote === true || options.local !== true,
            }),
        ),
    );

    return workers.includes(undefined) ? undefined : [...new Set(workers.flatMap((labels) => labels ?? []))];
};

/**
 * The files whose edit changes what {@link sessionExternalSql} reads, by directory: each `--config`, or with none, a
 * wrangler config written in the project directory or any above it, where wrangler looks for one.
 */
const watchedConfigFiles = (plan: DevCommandPlan, cwd: string): Map<string, Set<string>> => {
    const byDirectory = new Map<string, Set<string>>();
    const add = (directory: string, name: string): void => {
        byDirectory.set(directory, new Set([...(byDirectory.get(directory) ?? []), name]));
    };
    const configPaths = configArgs(plan.wrangler.args);

    if (configPaths.length > 0) {
        for (const configPath of configPaths) {
            add(dirname(resolve(cwd, configPath)), basename(configPath));
        }

        return byDirectory;
    }

    for (let directory = resolve(cwd); ; directory = dirname(directory)) {
        for (const name of ["wrangler.json", "wrangler.jsonc", "wrangler.toml"]) {
            add(directory, name);
        }

        if (dirname(directory) === directory) {
            return byDirectory;
        }
    }
};

/**
 * Record {@link sessionExternalSql} on this process's `.lunora/dev.json`, after anything that sets the connection strings
 * it reads, with where that worker loads its dev vars: wrangler reads them beside the config it runs. `wrangler dev`
 * reloads its bindings when that config changes, so the record is taken again on every edit to it; one that cannot be
 * read, or a watch that fails, withdraws it, and `pull` refuses a session that does not say. Returns the watch's stop,
 * or `undefined` when this process does not own the record.
 */
const recordSessionExternalSql = (plan: DevCommandPlan, options: DevCommandOptions, cwd: string, target: string, logger: Logger): (() => void) | undefined => {
    if (!ownsExternalSql(plan, target)) {
        return undefined;
    }

    // Set once a watch fails: an edit it would have seen can no longer be ruled out, so the record stays withdrawn.
    let blind = false;
    // Read once: wrangler loads its `.env` files when it starts, and a config reload does not read them again.
    const dotenv = wranglerDotenv(cwd);
    // Every binding recorded so far. wrangler swaps in the edited bindings once its reload finishes, which this process
    // cannot see, so a reading that drops one withdraws the record for good rather than vouch for a reload under way.
    const reached = new Set<string>();
    let narrowed = false;
    const record = (): void => {
        const reading = blind || narrowed ? undefined : sessionExternalSql(plan, options, cwd, target, dotenv);

        if (reading !== undefined && [...reached].some((label) => !reading.includes(label))) {
            narrowed = true;
            logger.warn("dev: the wrangler config no longer reaches a database it did; restart lunora dev before lunora pull");
        }

        const externalSql = narrowed ? undefined : reading;

        for (const label of externalSql ?? []) {
            reached.add(label);
        }

        // The config {@link sessionExternalSql} classified: with no `--config`, the one wrangler finds from here up.
        const configPath = configArgs(plan.wrangler.args)[0] ?? wranglerDefaultConfig(cwd);
        const environment = activeWranglerEnvironment();

        updateDevServerState(
            cwd,
            externalSql === undefined
                ? { externalSql }
                : {
                      devVariables: { directory: configPath === undefined ? cwd : dirname(configPath), ...(environment === undefined ? {} : { environment }) },
                      externalSql,
                  },
            { expectedPid: process.pid },
        );

        // The write swallows its failure. A record still vouching for the bindings wrangler loaded before would let
        // pull through a session that may now reach a deployed database, so the session ends, as `lunora dev stop` ends it.
        const recorded = readDevServerState(cwd);

        if (recorded?.pid === process.pid && recorded.externalSql !== undefined && recorded.externalSql.join("\n") !== externalSql?.join("\n")) {
            logger.error("dev: could not update .lunora/dev.json, which lunora pull reads, after the wrangler config changed; stopping lunora dev");
            process.kill(process.pid, "SIGTERM");
        }
    };
    const watchers: FSWatcher[] = [];
    const stopWatching = (reason: string): void => {
        blind = true;
        record();
        logger.warn(`dev: stopped watching the wrangler config (${reason}); restart lunora dev before lunora pull`);
    };

    record();

    const searchesAncestors = configArgs(plan.wrangler.args).length === 0;

    // Through the directory, so a config created later, or replaced by an editor's rename, is seen too.
    for (const [directory, names] of watchedConfigFiles(plan, cwd)) {
        try {
            const watcher = watch(directory, (_event, filename) => {
                // Node does not promise a name; an unnamed event may be one of these files.
                if (filename === null || names.has(filename)) {
                    record();
                }
            });

            watcher.on("error", (error: unknown) => {
                watcher.close();
                stopWatching(error instanceof Error ? error.message : String(error));
            });
            watchers.push(watcher);
        } catch (error: unknown) {
            const { code } = error as NodeJS.ErrnoException;
            // A missing directory holds no config yet, so nothing there can change what wrangler loads until it exists.
            // An ancestor the developer cannot read (a shared or system parent) is not one they edit a config in; one
            // already there was classified above. Exhausted watch limits still blind the session.
            const unreadableAncestor = searchesAncestors && directory !== resolve(cwd) && (code === "EACCES" || code === "EPERM");

            if (code !== "ENOENT" && !unreadableAncestor) {
                stopWatching(error instanceof Error ? error.message : String(error));
            }
        }
    }

    return () => {
        for (const watcher of watchers) {
            watcher.close();
        }
    };
};

export { recordSessionExternalSql, sessionExternalSql };
