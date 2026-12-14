/**
 * Declare the dev worker's environment in `.dev.vars` when nothing else does.
 *
 * `.dev.vars` is the one channel that reaches the dev worker's `env` on EVERY
 * host: `@cloudflare/vite-plugin` and `wrangler dev` both load it. Setting it
 * through a bundler plugin's own options reaches only the first of those, so a
 * BYO-worker project — the shipped vinext default, and every `@lunora/rspack`
 * project by construction — ran its whole dev session with `isDevEnvironment`
 * false: no RPC dispatch summaries, redacted argument/error detail, and the
 * studio security audit running as if in production.
 *
 * `lunora dev` sets the same var via `wrangler dev --var`, so it is covered
 * either way; a developer running plain `wrangler dev` alongside their bundler is
 * the case this exists for.
 *
 * The file is gitignored and dev-only, so this can never reach a deployed worker.
 * A `WORKER_ENV` the developer already declares — in `.dev.vars` or in the
 * wrangler config's `vars` — wins and is never overwritten.
 */
import { existsSync, lstatSync, readFileSync } from "node:fs";

import { devVariablesFileFor } from "../../../shared/dev-vars-file";
import type { WranglerConfig } from "./cloudflare/wrangler-config";
// The concrete modules, not the `./cloudflare` barrel: that barrel pulls in
// `assert-wrangler`, which imports `./log-badge` from this same package — a cycle
// the bundler resolves to an undefined binding at runtime rather than an error.
import { findWranglerFile, readWranglerJsonc } from "./cloudflare/wrangler-path";
import { DEV_VARS_FILE, parseDevVariableEntries, upsertDevVariableLine } from "./dev-variables-format";
import { activeScope, activeWranglerEnvironment } from "./local-worker-env";
import join from "./path";
import { writeDevVariablesFileAtomically } from "./scaffold-dev-variables";

/**
 * Worker env var the dev tooling sets so the Lunora runtime recognises a
 * development deployment (`@lunora/do`'s `isDevEnvironment`) and therefore
 * streams every RPC dispatch summary to the terminal, keeps argument/error
 * detail unredacted, and runs the studio security audit with `dev: true`.
 */
const DEV_WORKER_ENV_VAR = "WORKER_ENV";

/** The value that flags a dev deployment. */
const DEV_WORKER_ENV_VALUE = "development";

/** What the active wrangler scope (an `env.<name>` block, else the top level) says about the local env. */
interface WranglerScopeFacts {
    /** The scope declares `WORKER_ENV` in its `vars`. */
    declaresMarker: boolean;
    /** The scope has a `secrets` block that would drop a file-sourced `WORKER_ENV`: it is neither in `vars` nor in `secrets.required`. */
    secretsFilterDropsMarker: boolean;
}

/**
 * What the wrangler config says about `WORKER_ENV` for one scope. `vars` is not inherited by an `env.<name>` block,
 * so a named environment is judged by its own block and the top level by itself. A project with no (or an unparseable)
 * config says nothing.
 */
const wranglerScopeFacts = (projectRoot: string, environment: string | undefined): WranglerScopeFacts => {
    const wranglerPath = findWranglerFile(projectRoot);

    if (wranglerPath === undefined) {
        return { declaresMarker: false, secretsFilterDropsMarker: false };
    }

    const scope = activeScope(readWranglerJsonc<WranglerConfig>(wranglerPath).parsed, environment);
    const declaresMarker = DEV_WORKER_ENV_VAR in (scope.vars ?? {});
    const required = Array.isArray(scope.secrets?.required) ? scope.secrets.required : [];

    // Wrangler keeps a key loaded from a dev-vars file only if the scope has no `secrets` block, or the key is a
    // `var` or listed in `secrets.required`; anything else in the file never reaches the worker.
    return {
        declaresMarker,
        secretsFilterDropsMarker: scope.secrets !== undefined && scope.secrets !== null && !declaresMarker && !required.includes(DEV_WORKER_ENV_VAR),
    };
};

/**
 * The dev-vars file the dev worker reads. Wrangler loads `.dev.vars.<env>` INSTEAD of `.dev.vars` when a wrangler
 * environment is active (`CLOUDFLARE_ENV`) and that file exists, so a marker written to `.dev.vars` alone would never
 * reach the worker.
 *
 * `undefined` when the environment name cannot name a dev-vars file (a path, or the reserved `example`): the name comes
 * from the shell, so it never reaches a path unchecked, and the caller then touches no file.
 */
const devVariablesFileName = (projectRoot: string, environment: string | undefined): string | undefined => {
    const named = devVariablesFileFor(environment);

    if (named === undefined) {
        return undefined;
    }

    return named !== DEV_VARS_FILE && existsSync(join(projectRoot, named)) ? named : DEV_VARS_FILE;
};

/** How many times the file may change under the helper before it gives up and leaves the marker out. */
const MAX_WRITE_ATTEMPTS = 3;

/**
 * Top up the dev-vars file the worker reads (`.dev.vars`, or `.dev.vars.<env>` for the active wrangler environment)
 * with the dev-environment flag unless the project already declares it (in that file, or in the active
 * environment's wrangler `vars`).
 */
const ensureDevWorkerEnv = (projectRoot: string, info: (message: string) => void): void => {
    const environment = activeWranglerEnvironment();
    const file = devVariablesFileName(projectRoot, environment);

    if (file === undefined) {
        info(
            `left ${DEV_WORKER_ENV_VAR} out of the dev-vars files: CLOUDFLARE_ENV "${String(environment)}" cannot name one (use letters, digits, "_" and "-", and not "example"), so no file was touched.`,
        );

        return;
    }

    const path = join(projectRoot, file);
    let content: string;

    try {
        content = readFileSync(path, "utf8");
    } catch {
        // No `.dev.vars` (a project with no secrets at all): `fillDevSecrets`
        // creates one whenever there is anything to write, so nothing to top up.
        return;
    }

    // The write replaces the file atomically, which turns a link into a regular file holding a copy. `lunora env push`
    // recognises a named file that is a link to another one and refuses to send it; after the copy it would not, and
    // would upload the copied values. So a linked file is never rewritten.
    const stat = lstatSync(path);

    if (stat.isSymbolicLink() || stat.nlink > 1) {
        info(
            `left ${DEV_WORKER_ENV_VAR} out of ${file}: it is a link to another file, and adding the marker would replace the link with a copy of that file's contents.`,
        );

        return;
    }

    const active = wranglerScopeFacts(projectRoot, environment);

    if (parseDevVariableEntries(content).some((entry) => entry.key === DEV_WORKER_ENV_VAR) || active.declaresMarker) {
        return;
    }

    // The base `.dev.vars` is shared with every run, named or not. A named run that falls back to it must not write a
    // marker there when the base config sets `WORKER_ENV` itself: a later base run would read the file's value instead
    // of the one the developer configured (the file wins over `vars`), possibly turning a production setting into
    // development.
    if (environment !== undefined && file === DEV_VARS_FILE && wranglerScopeFacts(projectRoot, undefined).declaresMarker) {
        info(
            `left ${DEV_WORKER_ENV_VAR} out of ${file}: the base wrangler config sets it, and ${file} is shared with runs that do not use the "${environment}" environment. ` +
                `Declare it in the "${environment}" environment's \`vars\` to choose its value.`,
        );

        return;
    }

    // A `secrets` block makes wrangler drop file-sourced keys it does not list, so a marker written to the file would
    // never reach the worker. Say so instead of reporting success.
    if (active.secretsFilterDropsMarker) {
        info(
            `${DEV_WORKER_ENV_VAR} was not added to ${file}: the active wrangler config has a \`secrets\` block, which drops keys from ${file} that are not in \`vars\` or \`secrets.required\`. ` +
                `Declare ${DEV_WORKER_ENV_VAR} there (or run \`lunora dev\`, which passes it as a dev-only binding) so the dev worker runs in development mode.`,
        );

        return;
    }

    // Another writer (`lunora env set`, an editor) can save the file between the read above and this write, and the
    // write replaces the whole file, so a stale snapshot would silently drop what it saved. The file is read again right
    // before the write and the marker is added to what is there now; a file that keeps changing is left alone. A write
    // that lands in the instant between that read and the rename is the one window left, as for every dev-vars writer.
    let snapshot = content;

    for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
        if (parseDevVariableEntries(snapshot).some((entry) => entry.key === DEV_WORKER_ENV_VAR)) {
            return;
        }

        let latest: string;

        try {
            latest = readFileSync(path, "utf8");
        } catch {
            return;
        }

        if (latest === snapshot) {
            // The same atomic, owner-only write every other `.dev.vars` writer uses — a
            // torn write here would take the developer's secrets with it.
            writeDevVariablesFileAtomically(path, upsertDevVariableLine(snapshot, DEV_WORKER_ENV_VAR, DEV_WORKER_ENV_VALUE));

            info(`set ${DEV_WORKER_ENV_VAR}=${DEV_WORKER_ENV_VALUE} in ${file} so the dev worker runs in development mode`);

            return;
        }

        snapshot = latest;
    }

    info(`left ${DEV_WORKER_ENV_VAR} out of ${file}: the file kept changing while it was being read.`);
};

export { DEV_WORKER_ENV_VALUE, DEV_WORKER_ENV_VAR, ensureDevWorkerEnv };
