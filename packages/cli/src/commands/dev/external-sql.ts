import { dirname } from "node:path";

import { activeWranglerEnvironment, updateDevServerState } from "@lunora/config";
import { externalSqlBindings, findWranglerFile } from "@lunora/config/cloudflare";

import type { DevCommandOptions, DevCommandPlan } from "./types";

/** The configs the planned `wrangler dev` runs, in order: wrangler takes the first as the primary Worker. */
const configArgs = (args: ReadonlyArray<string>): string[] =>
    args.flatMap((argument, index) => (argument === "--config" && args[index + 1] !== undefined ? [args[index + 1] as string] : []));

/**
 * What this session records as `externalSql` in `.lunora/dev.json`: the SQL bindings its worker reaches off this
 * machine, or `undefined` when this process does not run that worker with a config it can read (`--no-worker`,
 * the framework flavors, whose record `@lunora/vite` owns, and a target with its own dev server). The Node host
 * records its own, from the bindings each version it serves was built with.
 *
 * Read from the first `--config` argument wrangler is started with, so it is the file wrangler loads.
 */
const sessionExternalSql = (plan: DevCommandPlan, options: DevCommandOptions, cwd: string, target: string): string[] | undefined => {
    if (plan.flavor !== "wrangler" || !plan.workerEnabled || plan.celldSession === true || plan.nodeHost === true || target !== "cloudflare") {
        return undefined;
    }

    return externalSqlBindings({
        configPath: configArgs(plan.wrangler.args)[0],
        environment: process.env["CLOUDFLARE_ENV"],
        projectRoot: cwd,
        // `--local` starts wrangler with no remote proxy session (see `resolveRemotePlan`).
        remoteProxy: options.remote === true || options.local !== true,
    });
};

/**
 * Record {@link sessionExternalSql} on this process's `.lunora/dev.json`, after anything that sets the connection strings
 * it reads, with where that worker loads its dev vars: wrangler reads them beside the config it runs.
 */
const recordSessionExternalSql = (plan: DevCommandPlan, options: DevCommandOptions, cwd: string, target: string): void => {
    const externalSql = sessionExternalSql(plan, options, cwd, target);

    if (externalSql !== undefined) {
        const configPath = configArgs(plan.wrangler.args)[0] ?? findWranglerFile(cwd);
        const environment = activeWranglerEnvironment();

        updateDevServerState(
            cwd,
            {
                devVariables: { directory: configPath === undefined ? cwd : dirname(configPath), ...(environment === undefined ? {} : { environment }) },
                externalSql,
            },
            { expectedPid: process.pid },
        );
    }
};

export { recordSessionExternalSql, sessionExternalSql };
