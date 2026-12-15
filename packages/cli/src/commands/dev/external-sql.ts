import { updateDevServerState } from "@lunora/config";
import { externalSqlBindings, findWranglerFile } from "@lunora/config/cloudflare";

import type { DevCommandOptions, DevCommandPlan } from "./types";

/**
 * What this session records as `externalSql` in `.lunora/dev.json`: the SQL bindings its worker reaches off this
 * machine, or `undefined` when this process does not run that worker with a config it can read (`--no-worker`,
 * the framework flavors, whose record `@lunora/vite` owns, and a target with its own dev server). The Node host
 * records its own, from the bindings each version it serves was built with.
 */
const sessionExternalSql = (plan: DevCommandPlan, options: DevCommandOptions, cwd: string, target: string): string[] | undefined => {
    if (plan.flavor !== "wrangler" || !plan.workerEnabled || plan.celldSession === true || plan.nodeHost === true || target !== "cloudflare") {
        return undefined;
    }

    return externalSqlBindings({
        configPath: plan.remote.configPath ?? findWranglerFile(cwd),
        environment: process.env["CLOUDFLARE_ENV"],
        // `--local` starts wrangler with no remote proxy session (see `resolveRemotePlan`).
        remoteProxy: options.remote === true || options.local !== true,
    });
};

/** Record {@link sessionExternalSql} on this process's `.lunora/dev.json`, after anything that sets the connection strings it reads. */
const recordSessionExternalSql = (plan: DevCommandPlan, options: DevCommandOptions, cwd: string, target: string): void => {
    const externalSql = sessionExternalSql(plan, options, cwd, target);

    if (externalSql !== undefined) {
        updateDevServerState(cwd, { externalSql }, { expectedPid: process.pid });
    }
};

export { recordSessionExternalSql, sessionExternalSql };
