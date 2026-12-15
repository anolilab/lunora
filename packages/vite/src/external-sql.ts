import { externalSqlBindings, findWranglerFile } from "@lunora/config/cloudflare";

import cloudflareConfigPath from "./cloudflare-config-path";
import type { CloudflarePluginOptions } from "./types";

/**
 * The SQL bindings the worker `@lunora/vite` runs reaches off this machine, read from the config it actually boots:
 * a custom `configPath`, the remote-bindings temp copy injected there, or else the project's own wrangler config.
 */
const viteExternalSql = (cloudflareOptions: CloudflarePluginOptions, projectRoot: string, environment: string | undefined): string[] | undefined =>
    externalSqlBindings({ configPath: cloudflareConfigPath(cloudflareOptions, projectRoot) ?? findWranglerFile(projectRoot), environment });

export default viteExternalSql;
