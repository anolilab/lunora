import { resolve } from "node:path";

import type { ResolvedLunoraPluginOptions } from "./types";

/**
 * The wrangler config the worker runs, made absolute, or `undefined` for the project's own one: Lunora's Cloudflare
 * plugin's `configPath`, or with `cloudflare: false` the `wranglerConfigPath` naming what the project's own plugin
 * runs. A relative path is resolved against Vite's root (`viteRoot`), as `@cloudflare/vite-plugin` resolves its
 * `configPath`, so both read the same file when a vite.config moves `root` off `projectRoot`.
 */
const cloudflareConfigPath = (options: Pick<ResolvedLunoraPluginOptions, "cloudflare" | "wranglerConfigPath">, viteRoot: string): string | undefined => {
    const configPath: unknown = options.cloudflare === false ? options.wranglerConfigPath : (options.cloudflare as { configPath?: unknown }).configPath;

    return typeof configPath === "string" && configPath !== "" ? resolve(viteRoot, configPath) : undefined;
};

export default cloudflareConfigPath;
