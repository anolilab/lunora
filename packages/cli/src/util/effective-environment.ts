import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parseDevVariableEntries, wranglerDotenvFiles } from "@lunora/config";

/** Environment variable names are case-insensitive on Windows, so wrangler reads `cloudflare_env` there too; elsewhere that is another variable. */
const isCloudflareEnvKey = (key: string): boolean => (process.platform === "win32" ? key.toUpperCase() === "CLOUDFLARE_ENV" : key === "CLOUDFLARE_ENV");

/**
 * Expand `${NAME}` and `$NAME` references the way dotenv-expand does: a referenced value is itself expanded, against the same
 * sources. A reference back into one still being expanded resolves to empty, so a cycle ends instead of recursing.
 */
const expandReferences = (raw: string, values: ReadonlyMap<string, string>, active: ReadonlySet<string> = new Set<string>()): string =>
    raw.replaceAll(/\$\{(\w+)\}|\$(\w+)/gu, (_match: string, braced: string | undefined, bare: string | undefined) => {
        const name = braced ?? bare ?? "";
        const referenced = values.get(name) ?? process.env[name];

        return referenced === undefined || active.has(name) ? "" : expandReferences(referenced, values, new Set([...active, name]));
    });

/**
 * The environment wrangler picks for itself: `CLOUDFLARE_ENV` from the process environment, else from the project's `.env` and
 * `.env.local`, which wrangler loads too (a later file wins, and an empty assignment clears an earlier one). Empty means unset.
 */
const ambientCloudflareEnvironment = (cwd: string): string | undefined => {
    const fromProcess = process.env["CLOUDFLARE_ENV"];

    if (fromProcess !== undefined && fromProcess !== "") {
        return fromProcess;
    }

    let raw: string | undefined;
    const values = new Map<string, string>();

    for (const file of wranglerDotenvFiles()) {
        try {
            const entries = parseDevVariableEntries(readFileSync(join(cwd, file), "utf8"));

            for (const { key, value } of entries) {
                values.set(key, value);
            }

            raw = entries.findLast((entry) => isCloudflareEnvKey(entry.key))?.value ?? raw;
        } catch {
            // A file that is absent or unreadable names no environment, as wrangler skips it.
        }
    }

    if (raw === undefined) {
        return undefined;
    }

    // Wrangler expands references before it reads the name, against the other `.env` values and then the process environment.
    const expanded = expandReferences(raw, values);

    return expanded === "" ? undefined : expanded;
};

/**
 * The wrangler environment a command acts on: an explicit `--env`, else the one `CLOUDFLARE_ENV` names. Wrangler follows that
 * variable for every command it runs, so a Lunora command that read only `--env` would check, and record minted secrets for, a
 * different Worker than the one wrangler then deploys to. Resolved once at the command's entry, so everything below sees one answer.
 */
const effectiveEnvironment = (explicit: string | undefined, cwd: string): string | undefined => explicit ?? ambientCloudflareEnvironment(cwd);

export default effectiveEnvironment;
