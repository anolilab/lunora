import { statSync } from "node:fs";
import { dirname } from "node:path";

import { externalSqlBindings, findWranglerFile } from "@lunora/config/cloudflare";

import cloudflareConfigPath from "./cloudflare-config-path";
import type { CloudflarePluginOptions } from "./types";

/**
 * Where the worker `@lunora/vite` runs loads its dev vars, and the SQL bindings it reaches off this machine, both from
 * the config the Cloudflare plugin boots, found as that plugin finds it: its `configPath` (the remote-bindings temp
 * copy when one is injected), else the one the plugin's config-path environment variable names, each against Vite's root,
 * else the root's own wrangler config. `externalSql` is unknown when the options carry a `config` customizer: it can
 * change the bindings (turn a D1 binding remote, add a Hyperdrive one) after the file is read, and no file scan can see
 * what it returns. Pass the live options, for the injected `configPath`, with `config` as the user wrote it:
 * `localAiBinding` wraps it later.
 *
 * Each auxiliary Worker counts too: the app reaches one through a local service binding, and it writes wherever its own
 * bindings point. One with a `config` customizer, or with no `configPath` to read, makes `externalSql` unknown.
 */
const viteSessionWorker = (
    cloudflareOptions: CloudflarePluginOptions,
    { environment, root, wranglerConfigPath }: { environment: string | undefined; root: string; wranglerConfigPath: string | undefined },
): { configStamp: string; devVariablesDirectory: string; externalSql: string[] | undefined } => {
    const { auxiliaryWorkers, config, configPath: declared } = cloudflareOptions;
    const configPath =
        cloudflareConfigPath({ cloudflare: { configPath: declared ?? wranglerConfigPath }, wranglerConfigPath: undefined }, root) ?? findWranglerFile(root);
    const siblings = (Array.isArray(auxiliaryWorkers) ? (auxiliaryWorkers as { config?: unknown; configPath?: unknown }[]) : []).map((worker) =>
        worker.config === undefined ? cloudflareConfigPath({ cloudflare: worker, wranglerConfigPath: undefined }, root) : undefined,
    );
    const workers =
        config === undefined && !siblings.includes(undefined)
            ? [configPath, ...siblings].map((path) => externalSqlBindings({ configPath: path, environment, projectRoot: root }))
            : [undefined];

    return {
        // Two readings that agree prove nothing when a config was edited and edited back between them: the Cloudflare
        // plugin may have loaded the version in the middle. The modification times show it was written at all.
        configStamp: [configPath, ...siblings]
            .map((path) => (path === undefined ? "" : String(statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? "")))
            .join(","),
        devVariablesDirectory: configPath === undefined ? root : dirname(configPath),
        externalSql: workers.includes(undefined) ? undefined : workers.flatMap((labels) => labels ?? []),
    };
};

export default viteSessionWorker;
