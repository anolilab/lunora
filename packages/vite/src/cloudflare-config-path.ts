import { resolve } from "node:path";

import type { ResolvedLunoraPluginOptions } from "./types";

/**
 * The wrangler config the worker runs, made absolute against the project, or `undefined` for the project's own one:
 * Lunora's Cloudflare plugin's `configPath`, or with `cloudflare: false` the `wranglerConfigPath` naming what the
 * project's own plugin runs.
 */
const cloudflareConfigPath = (options: Pick<ResolvedLunoraPluginOptions, "cloudflare" | "projectRoot" | "wranglerConfigPath">): string | undefined => {
    const configPath: unknown = options.cloudflare === false ? options.wranglerConfigPath : (options.cloudflare as { configPath?: unknown }).configPath;

    return typeof configPath === "string" && configPath !== "" ? resolve(options.projectRoot, configPath) : undefined;
};

export default cloudflareConfigPath;
