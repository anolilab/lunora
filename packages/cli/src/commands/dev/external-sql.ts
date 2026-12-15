import { activeWranglerEnvironment, resolveLocalWorkerEnv, updateDevServerState } from "@lunora/config";
import { externalSqlBindings, findWranglerFile, isLocalConnectionString, readWranglerJsonc } from "@lunora/config/cloudflare";

import type { DevCommandOptions, DevCommandPlan } from "./types";

type HyperdriveEntries = ReadonlyArray<{ binding?: unknown } | null | undefined>;

/** The Node host binds no D1 and builds its one Hyperdrive binding from `DATABASE_URL`, read as the worker's env reads it. */
const nodeExternalSql = (cwd: string): string[] => {
    const configPath = findWranglerFile(cwd);

    if (configPath === undefined) {
        return [];
    }

    const environment = activeWranglerEnvironment();
    const { parsed } = readWranglerJsonc<{ env?: Record<string, { hyperdrive?: HyperdriveEntries } | undefined>; hyperdrive?: HyperdriveEntries }>(configPath);
    const entries = (environment === undefined ? undefined : parsed?.env?.[environment]) ?? parsed;
    const names = (entries?.hyperdrive ?? []).flatMap((entry) => (typeof entry?.binding === "string" ? [entry.binding] : []));
    const url = resolveLocalWorkerEnv({ config: undefined, configPath, environment, projectRoot: cwd }).env["DATABASE_URL"] ?? process.env["DATABASE_URL"];

    return typeof url === "string" && url !== "" && !isLocalConnectionString(url) ? names.map((name) => `${name} (Hyperdrive)`) : [];
};

/**
 * What this session records as `externalSql` in `.lunora/dev.json`: the SQL bindings its worker reaches off this
 * machine, or `undefined` when this process does not run that worker with a config it can read (`--no-worker`,
 * the framework flavors, whose record `@lunora/vite` owns, and a target with its own dev server).
 */
const sessionExternalSql = (plan: DevCommandPlan, options: DevCommandOptions, cwd: string, target: string): string[] | undefined => {
    if (plan.flavor !== "wrangler" || !plan.workerEnabled || plan.celldSession === true) {
        return undefined;
    }

    if (plan.nodeHost === true) {
        return nodeExternalSql(cwd);
    }

    if (target !== "cloudflare") {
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
