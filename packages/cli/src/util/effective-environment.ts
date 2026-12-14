import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parseDevVariableEntries, wranglerDotenvFiles } from "@lunora/config";

/** Environment variable names are case-insensitive on Windows, so wrangler reads `cloudflare_env` there too; elsewhere that is another variable. */
const isCloudflareEnvKey = (key: string): boolean => (process.platform === "win32" ? key.toUpperCase() === "CLOUDFLARE_ENV" : key === "CLOUDFLARE_ENV");

/**
 * The environment wrangler picks for itself: `CLOUDFLARE_ENV` from the process environment, else from the project's `.env` and
 * `.env.local`, which wrangler loads too (a later file wins, and an empty assignment clears an earlier one). Empty means unset.
 */
const ambientCloudflareEnvironment = (cwd: string): string | undefined => {
    const fromProcess = process.env["CLOUDFLARE_ENV"];

    if (fromProcess !== undefined && fromProcess !== "") {
        return fromProcess;
    }

    let found: string | undefined;

    for (const file of wranglerDotenvFiles()) {
        try {
            const value = parseDevVariableEntries(readFileSync(join(cwd, file), "utf8")).findLast((entry) => isCloudflareEnvKey(entry.key))?.value;

            found = value ?? found;
        } catch {
            // A file that is absent or unreadable names no environment, as wrangler skips it.
        }
    }

    return found === "" ? undefined : found;
};

/**
 * The wrangler environment a command acts on: an explicit `--env`, else the one `CLOUDFLARE_ENV` names. Wrangler follows that
 * variable for every command it runs, so a Lunora command that read only `--env` would check, and record minted secrets for, a
 * different Worker than the one wrangler then deploys to. Resolved once at the command's entry, so everything below sees one answer.
 */
const effectiveEnvironment = (explicit: string | undefined, cwd: string): string | undefined => explicit ?? ambientCloudflareEnvironment(cwd);

export default effectiveEnvironment;
