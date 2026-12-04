import { resolve } from "node:path";

/** The Cloudflare plugin's `configPath`, made absolute against the project, or `undefined` for the project's own wrangler config. */
const cloudflareConfigPath = (options: object, projectRoot: string): string | undefined => {
    const { configPath } = options as { configPath?: unknown };

    return typeof configPath === "string" && configPath !== "" ? resolve(projectRoot, configPath) : undefined;
};

export default cloudflareConfigPath;
