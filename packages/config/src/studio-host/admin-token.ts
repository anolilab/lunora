import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { parseDevVariableEntries } from "../dev-variables-format";
import { activeWranglerEnvironment, devVariablesFileName } from "../local-worker-env";

/**
 * Parse a single `KEY=value` (optionally quoted) out of a `.dev.vars` body,
 * returning `undefined` when the key is absent or its value is empty. A thin
 * wrapper over {@link parseDevVariableEntries} — the single owner of the
 * `.dev.vars` line grammar — so the key-validation, comment-skip, and quote-strip
 * rules can't drift from every other reader/writer of the file.
 */
export const parseDevVariable = (contents: string, key: string): string | undefined => {
    const entry = parseDevVariableEntries(contents).find((candidate) => candidate.key === key);

    return entry === undefined || entry.value === "" ? undefined : entry.value;
};

/**
 * Resolve the worker's admin token so the studio can auto-authenticate in dev.
 *
 * The ONLY source is the project's `.dev.vars` — the file
 * `@cloudflare/vite-plugin` / `wrangler dev` feed the local worker, and
 * therefore the only token the worker's admin gate can verify. A shell-exported
 * `LUNORA_ADMIN_TOKEN` (the documented way to run `lunora backup` /
 * `lunora deploy --migrate` against **production**) never reaches the local
 * worker's `env`, so embedding it would both fail the gate and put a production
 * bearer into every `/__lunora` document served on the developer's machine.
 * When the two disagree we say so once and keep using `.dev.vars`.
 *
 * Under a wrangler environment (`CLOUDFLARE_ENV`) the worker reads `.dev.vars.<env>` instead when it exists, and only
 * that file: its token is the one used, never the base file's.
 *
 * Returns `undefined` when that file carries no token (the studio then prompts).
 */
export const resolveAdminToken = (root: string, environment: string | undefined = activeWranglerEnvironment()): string | undefined => {
    const file = devVariablesFileName(root, environment);
    let fromDevVariables: string | undefined;

    try {
        fromDevVariables = file === undefined ? undefined : parseDevVariable(readFileSync(join(root, file), "utf8"), "LUNORA_ADMIN_TOKEN");
    } catch {
        fromDevVariables = undefined;
    }

    const fromEnvironment = process.env["LUNORA_ADMIN_TOKEN"];

    if (typeof fromEnvironment === "string" && fromEnvironment !== "" && fromEnvironment !== fromDevVariables) {
        // Not rate-limited on purpose: each host resolves the token once per dev
        // session (the document is built once and cached), so this is one line.
        // eslint-disable-next-line no-console -- dev-host notice; the studio hosts have no shared logger at this seam.
        console.warn(
            `[lunora] LUNORA_ADMIN_TOKEN is exported in this shell but differs from ${String(file)} — the local worker only verifies that file's token, so the studio uses that one.`,
        );
    }

    return fromDevVariables;
};

/**
 * A cheap change stamp for the dev-vars file {@link resolveAdminToken} reads (`"0"` when absent), so a
 * host that caches the Studio document can re-render it when the admin token is
 * edited mid-session instead of embedding the one read at startup. The file name is part of it: creating
 * `.dev.vars.<env>` switches which file holds the token.
 */
export const devVariablesStamp = (root: string, environment: string | undefined = activeWranglerEnvironment()): string => {
    const file = devVariablesFileName(root, environment);

    if (file === undefined) {
        return "0";
    }

    try {
        const stats = statSync(join(root, file));

        // ctime, not mtime: `touch` and `cp -p` can set mtime back, but nothing can set ctime.
        return `${file}:${String(stats.ctimeMs)}:${String(stats.size)}`;
    } catch {
        return "0";
    }
};
