import { existsSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";

import type { WranglerConfig } from "@lunora/config/cloudflare";
import { mergeWranglerEnvironment, readWranglerJsonc } from "@lunora/config/cloudflare";

import { readRulesFiles } from "../../util/cloud-client";

/** A wrangler config and the environment to read in it, `undefined` for a generated one, which is already resolved. */
interface DeployedConfig {
    environment: string | undefined;
    path: string;
}

/** The assets directory wrangler uploads for a config, or `undefined` when it names none or the build has not made it. */
const builtAssetsDirectory = ({ environment, path }: DeployedConfig): string | undefined => {
    const { parsed } = existsSync(path) ? readWranglerJsonc<WranglerConfig>(path) : { parsed: undefined };

    if (parsed === undefined) {
        return undefined;
    }

    // An undeclared `--env` is the validator's error to report, so the unmerged view stands in for it here.
    const { error, merged } = mergeWranglerEnvironment(parsed, environment);
    const directory = (error === undefined ? merged : parsed).assets?.directory;

    if (typeof directory !== "string" || directory === "") {
        return undefined;
    }

    const resolved = resolve(dirname(path), directory);

    return existsSync(resolved) && statSync(resolved).isDirectory() ? resolved : undefined;
};

/**
 * The first `_headers` / `_redirects` file, in the assets directory of a config wrangler uploads, that is over a Cloudflare
 * limit. Wrangler uploads both files as they are and Cloudflare skips the rules past a limit, so the deploy would go green with
 * part of the rules missing. A config with no `assets` directory, or a directory the build has not made, has nothing to check:
 * the missing directory is wrangler's error to report.
 */
const assetsRulesError = (configs: ReadonlyArray<DeployedConfig>): string | undefined => {
    for (const config of configs) {
        const directory = builtAssetsDirectory(config);

        if (directory === undefined) {
            continue;
        }

        try {
            readRulesFiles(directory, false);
        } catch (error) {
            return `${config.path}: assets directory ${directory}: ${error instanceof Error ? error.message : String(error)}`;
        }
    }

    return undefined;
};

export default assetsRulesError;
