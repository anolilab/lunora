import { externalSqlBindings, findWranglerFile } from "@lunora/config/cloudflare";

import cloudflareConfigPath from "./cloudflare-config-path";
import type { CloudflarePluginOptions } from "./types";

/**
 * The SQL bindings the worker `@lunora/vite` runs reaches off this machine, read from the config it actually boots:
 * a custom `configPath`, the remote-bindings temp copy injected there, or else the project's own wrangler config.
 * Unknown when the plugin's options carry a `config` customizer: it can change the bindings (turn a D1 binding
 * remote, add a Hyperdrive one) after the file is read, and no file scan can see what it returns. Pass the live
 * options, for the injected `configPath`, with `config` as the user wrote it: `localAiBinding` wraps it later.
 */
const viteExternalSql = (cloudflareOptions: CloudflarePluginOptions, projectRoot: string, environment: string | undefined): string[] | undefined =>
    (cloudflareOptions as { config?: unknown }).config === undefined
        ? externalSqlBindings({ configPath: cloudflareConfigPath(cloudflareOptions, projectRoot) ?? findWranglerFile(projectRoot), environment })
        : undefined;

export default viteExternalSql;
