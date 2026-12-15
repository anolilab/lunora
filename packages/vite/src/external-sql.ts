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
 */
const viteSessionWorker = (
    cloudflareOptions: CloudflarePluginOptions,
    { environment, root, wranglerConfigPath }: { environment: string | undefined; root: string; wranglerConfigPath: string | undefined },
): { devVariablesDirectory: string; externalSql: string[] | undefined } => {
    const { config, configPath: declared } = cloudflareOptions as { config?: unknown; configPath?: unknown };
    const configPath = cloudflareConfigPath({ configPath: declared ?? wranglerConfigPath }, root) ?? findWranglerFile(root);

    return {
        devVariablesDirectory: configPath === undefined ? root : dirname(configPath),
        externalSql: config === undefined ? externalSqlBindings({ configPath, environment, projectRoot: root }) : undefined,
    };
};

export default viteSessionWorker;
