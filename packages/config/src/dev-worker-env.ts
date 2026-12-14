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
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";

import { devVariablesFileFor } from "../../../shared/dev-vars-file";
import type { WranglerConfig } from "./cloudflare/wrangler-config";
// The concrete modules, not the `./cloudflare` barrel: that barrel pulls in
// `assert-wrangler`, which imports `./log-badge` from this same package — a cycle
// the bundler resolves to an undefined binding at runtime rather than an error.
import { findWranglerFile, readWranglerJsonc } from "./cloudflare/wrangler-path";
import { DEV_VARS_FILE, parseDevVariableEntries, wranglerDotenvFiles } from "./dev-variables-format";
import { activeScope, activeWranglerEnvironment, localEnvDirectory } from "./local-worker-env";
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

/**
 * What the launcher knows about the worker it starts. Without it the helper reads the project's default wrangler config,
 * which is the wrong file when the launcher runs another one from the same directory (`@cloudflare/vite-plugin`'s
 * `configPath`, a dev sidecar config).
 */
interface DevWorkerSetup {
    /** The wrangler config the dev worker runs; the project's default config when omitted. */
    configPath?: string;
    /** `--var` values the launcher starts the worker with; they win over the config's `vars` and over the dev-vars file. */
    vars?: Readonly<Record<string, string>>;
}

/** What the active wrangler scope (an `env.<name>` block, else the top level) says about the local env. */
interface WranglerScopeFacts {
    /** The scope declares `WORKER_ENV` in its `vars`. */
    declaresMarker: boolean;
    /** The scope has a `secrets` block that would drop a file-sourced `WORKER_ENV`: it is neither in `vars` nor in `secrets.required`. */
    secretsFilterDropsMarker: boolean;
}

/** The wrangler config the dev worker runs: the one the launcher selected, else the project's default one. `undefined` when it is missing or unreadable. */
const readSelectedWranglerConfig = (projectRoot: string, setup: DevWorkerSetup): WranglerConfig | undefined => {
    const wranglerPath = setup.configPath ?? findWranglerFile(projectRoot);

    if (wranglerPath === undefined || !existsSync(wranglerPath)) {
        return undefined;
    }

    try {
        return readWranglerJsonc<WranglerConfig>(wranglerPath).parsed;
    } catch {
        // A config that cannot be read is the validator's to report; the marker is advice, never a reason to stop the dev server.
        return undefined;
    }
};

/**
 * What the wrangler config the worker runs says about `WORKER_ENV` for one scope. `vars` is not inherited by an
 * `env.<name>` block, so a named environment is judged by its own block and the top level by itself. A project with no
 * (or an unparseable) config says nothing, and a `--var` the launcher passes counts as declared.
 */
const wranglerScopeFacts = (projectRoot: string, environment: string | undefined, setup: DevWorkerSetup): WranglerScopeFacts => {
    const scope = activeScope(readSelectedWranglerConfig(projectRoot, setup), environment);
    const declaresMarker = DEV_WORKER_ENV_VAR in (scope.vars ?? {}) || Object.hasOwn(setup.vars ?? {}, DEV_WORKER_ENV_VAR);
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
 * `directory` is where wrangler reads it: beside the config the worker runs, else the project root.
 *
 * `undefined` when the environment name cannot name a dev-vars file (a path, or the reserved `example`): the name comes
 * from the shell, so it never reaches a path unchecked, and the caller then touches no file.
 */
const devVariablesFileName = (directory: string, environment: string | undefined): string | undefined => {
    const named = devVariablesFileFor(environment);

    if (named === undefined) {
        return undefined;
    }

    return named !== DEV_VARS_FILE && existsSync(join(directory, named)) ? named : DEV_VARS_FILE;
};

/** What a look at the dev-vars file found. */
type DevVariablesFileState = { kind: "changed" } | { kind: "gone" } | { kind: "irregular" } | { kind: "linked" } | { content: string; kind: "plain" };

/**
 * Read the dev-vars file only if it is a regular, unlinked file, checking before and after the read that it is still the
 * same one. The marker is written by replacing the file atomically, which turns a link into a regular copy of the linked
 * file's contents; `lunora env push` recognises a named file that is a link to another and refuses to send it, but would
 * not recognise the copy and would upload it. A file that is gone (or goes while it is being looked at) is a file with
 * nothing to top up, never an error: the marker is optional.
 */
const inspectDevVariablesFile = (path: string): DevVariablesFileState => {
    try {
        const before = lstatSync(path);

        if (before.isSymbolicLink() || before.nlink > 1) {
            return { kind: "linked" };
        }

        // Only a regular file is ever read. A named pipe with no writer would block the synchronous read for ever, and
        // this runs in a dev-server startup hook; a socket or device is no dev-vars file either.
        if (!before.isFile()) {
            return { kind: "irregular" };
        }

        const content = readFileSync(path, "utf8");
        const after = lstatSync(path);

        if (after.isSymbolicLink() || after.nlink > 1) {
            return { kind: "linked" };
        }

        // Two regular, unlinked files, but not the same one: an editor or another tool replaced the file between the two looks.
        // That is not a link, but the content just read may belong to the file that is gone, so it is not used either.
        if (after.ino !== before.ino || after.dev !== before.dev) {
            return { kind: "changed" };
        }

        return { content, kind: "plain" };
    } catch {
        return { kind: "gone" };
    }
};

/** Why the marker is left out of a file that could not be used, for the states that are not "gone" or "plain". */
const unusableMessage = (kind: "changed" | "irregular" | "linked", file: string): string => {
    if (kind === "linked") {
        return `left ${DEV_WORKER_ENV_VAR} out of ${file}: it is a link to another file, and adding the marker would replace the link with a copy of that file's contents.`;
    }

    if (kind === "irregular") {
        return `left ${DEV_WORKER_ENV_VAR} out of ${file}: it is not a regular file (a named pipe, socket or device), so it was not read.`;
    }

    return `left ${DEV_WORKER_ENV_VAR} out of ${file}: the file changed while it was being looked at, so the marker was not written. It is added the next time the dev server starts.`;
};

/** Why a file-sourced marker never reaches the worker under a `secrets` block. */
const SECRETS_FILTER_REASON = (file: string): string =>
    `the active wrangler config has a \`secrets\` block, which drops keys from ${file} that are not in \`vars\` or \`secrets.required\`.`;

/** What to do about it. */
const SECRETS_FILTER_ADVICE =
    `Declare ${DEV_WORKER_ENV_VAR} in \`vars\` of a wrangler config used only for local development (not the one you deploy, and not in \`secrets.required\`, which would make it a secret the deployment must have) ` +
    `and have the dev worker run that config (a Vite-owned worker: \`lunora({ cloudflare: { configPath } })\` in vite.config). ` +
    `\`lunora dev\` passes the marker as a dev-only \`--var\` only where it launches wrangler itself (a wrangler project, or the SvelteKit / Nuxt sidecar); ` +
    `for a Vite-owned worker it runs the project's own dev script and passes none.`;

/**
 * The other wrangler scope (`"top level"` or `environment "<name>"`) that reads the base `.dev.vars` and sets
 * `WORKER_ENV` to something else in its own `vars`, if any. `.dev.vars` is read by every run whose environment has
 * no `.dev.vars.<name>` beside the config, and the file wins over `vars`: a marker written for one run would turn
 * another scope's configured value (a `production`, say) into development.
 */
const scopeSharingFileWithOwnMarker = (
    projectRoot: string,
    directory: string,
    environment: string | undefined,
    file: string,
    setup: DevWorkerSetup,
): string | undefined => {
    if (file !== DEV_VARS_FILE) {
        return undefined;
    }

    const sets = (variables: Record<string, unknown> | null | undefined): boolean =>
        variables !== undefined && variables !== null && Object.hasOwn(variables, DEV_WORKER_ENV_VAR) && variables[DEV_WORKER_ENV_VAR] !== DEV_WORKER_ENV_VALUE;

    /** The scope of `config` that reads the base file and sets its own value, leaving out the running one (`skip`, and the top level unless `topLevelCounts`). */
    const conflicting = (config: WranglerConfig, skip: string | undefined, topLevelCounts: boolean): string | undefined => {
        if (topLevelCounts && sets(config.vars)) {
            return "top level";
        }

        for (const [name, scope] of Object.entries(config.env ?? {})) {
            const own = devVariablesFileFor(name);
            const readsBase = own === undefined || own === DEV_VARS_FILE || !existsSync(join(directory, own));

            if (name !== skip && readsBase && sets(scope.vars)) {
                return `environment "${name}"`;
            }
        }

        return undefined;
    };

    const selected = readSelectedWranglerConfig(projectRoot, setup);
    const fromSelected = selected === undefined ? undefined : conflicting(selected, environment, environment !== undefined);

    if (fromSelected !== undefined) {
        return `${fromSelected} of the wrangler config`;
    }

    // A second config in the same directory (the default one beside a custom `configPath`) reads the same file too,
    // every scope of it, since none of them is the run being set up.
    const sibling = findWranglerFile(directory);

    if (setup.configPath === undefined || sibling === undefined || sibling === setup.configPath) {
        return undefined;
    }

    const siblingConfig = readSelectedWranglerConfig(projectRoot, { configPath: sibling });
    const fromSibling = siblingConfig === undefined ? undefined : conflicting(siblingConfig, undefined, true);

    return fromSibling === undefined ? undefined : `${fromSibling} of ${relative(projectRoot, sibling) || sibling}`;
};

/**
 * Why the marker should not be written to `file` (shown to the developer as `shown`, which says where it is when it is
 * not in the project root) for this wrangler setup, or `undefined` when it should. Each reason says
 * what to do instead.
 */
const markerBlocker = (
    projectRoot: string,
    directory: string,
    environment: string | undefined,
    file: string,
    shown: string,
    setup: DevWorkerSetup,
): string | undefined => {
    const active = wranglerScopeFacts(projectRoot, environment, setup);

    const sharer = scopeSharingFileWithOwnMarker(projectRoot, directory, environment, file, setup);

    if (sharer !== undefined) {
        const own = environment === undefined ? "top level" : `"${environment}" environment`;

        return (
            `left ${DEV_WORKER_ENV_VAR} out of ${shown}: the ${sharer} sets it in \`vars\`, and ${shown} is shared with runs of that scope, where the file's value would win over it. ` +
            `Declare it in the ${own}'s \`vars\` to choose its value.`
        );
    }

    // A `secrets` block makes wrangler drop file-sourced keys it does not list, so a marker written to the file would
    // never reach the worker. Say so instead of reporting success.
    if (active.secretsFilterDropsMarker) {
        return `${DEV_WORKER_ENV_VAR} was not added to ${shown}: ${SECRETS_FILTER_REASON(shown)} ${SECRETS_FILTER_ADVICE}`;
    }

    return undefined;
};

/** How many times the file may change under the helper before it gives up and leaves the marker out. */
const MAX_WRITE_ATTEMPTS = 3;

const declaresMarkerInFile = (content: string): boolean => parseDevVariableEntries(content).some((entry) => entry.key === DEV_WORKER_ENV_VAR);

/**
 * `content` with the marker on a line of its own at the end, after a newline if the file does not end with one.
 *
 * Appends and never rewrites: the caller has just parsed the whole file and found no top-level binding, so there is
 * nothing to replace. A line scan (`upsertDevVariableLine`) would have to decide which lines are bindings, and a line inside
 * a quoted multi-line secret (a private key, say) can read as `WORKER_ENV=...` on its own; replacing it would alter the
 * credential and leave the worker with no marker at all. Existing lines are left byte for byte as they were.
 */
const withMarkerAppended = (content: string): string => {
    const separator = content === "" || content.endsWith("\n") ? "" : "\n";

    return `${content}${separator}${DEV_WORKER_ENV_VAR}="${DEV_WORKER_ENV_VALUE}"\n`;
};

/**
 * Whether the marker is already declared, so there is nothing to add. A marker in the file is left as it is, but a
 * `secrets` block makes wrangler drop it, and the worker then runs without it exactly as if it were absent: that is
 * reported instead of being treated as in effect.
 */
const alreadyDeclared = (active: WranglerScopeFacts, content: string, file: string, info: (message: string) => void): boolean => {
    if (active.declaresMarker) {
        return true;
    }

    if (!declaresMarkerInFile(content)) {
        return false;
    }

    if (active.secretsFilterDropsMarker) {
        info(`${DEV_WORKER_ENV_VAR} is in ${file} but will not reach the Worker: ${SECRETS_FILTER_REASON(file)} ${SECRETS_FILTER_ADVICE}`);
    }

    return true;
};

/** The marker is optional, so a file that cannot be written (a read-only directory, a full disk) is reported, never thrown into the dev-server startup hook. */
const writeFailedMessage = (shown: string, error: unknown): string =>
    `left ${DEV_WORKER_ENV_VAR} out of ${shown}: it could not be written (${error instanceof Error && "code" in error ? String(error.code) : "write failed"}). Declare it in \`vars\` of a wrangler config used only for local development instead.`;

/** A `.env` file's text, or `""` when it cannot be read: only used to see whether it already sets the marker. */
const readFileSafely = (path: string): string => {
    try {
        return lstatSync(path).isFile() ? readFileSync(path, "utf8") : "";
    } catch {
        return "";
    }
};

/** Whether wrangler, finding no dev-vars file, would take bindings from the shell environment, as `resolveLocalWorkerEnv` decides it. */
const readsShellEnvironment = (projectRoot: string, environment: string | undefined, setup: DevWorkerSetup): boolean =>
    process.env["CLOUDFLARE_INCLUDE_PROCESS_ENV"]?.toLowerCase() === "true" ||
    (activeScope(readSelectedWranglerConfig(projectRoot, setup), environment).secrets ?? undefined) !== undefined;

/**
 * No dev-vars file where the worker reads one (a fresh checkout, a config in a sub-directory that `fillDevSecrets`,
 * which works on the project root, never fills): create one holding only the marker. Not when wrangler would read
 * `.env` files there instead: a `.dev.vars` hides every one of them, so the developer is told instead.
 * Created exclusively, so a file another writer has just made is never replaced.
 */
const createMarkerFile = (
    projectRoot: string,
    directory: string,
    environment: string | undefined,
    target: { file: string; path: string; shown: string },
    setup: DevWorkerSetup,
    info: (message: string) => void,
): void => {
    if (wranglerScopeFacts(projectRoot, environment, setup).declaresMarker) {
        return;
    }

    // Without a dev-vars file wrangler may read the shell's environment instead (`CLOUDFLARE_INCLUDE_PROCESS_ENV`, or any
    // `secrets` block); a new `.dev.vars` would cut every shell-provided binding off.
    if (process.env["CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV"]?.toLowerCase() !== "false" && readsShellEnvironment(projectRoot, environment, setup)) {
        if (process.env[DEV_WORKER_ENV_VAR] !== undefined) {
            return;
        }

        info(
            `${DEV_WORKER_ENV_VAR} is not set for the dev worker: there is no ${target.shown}, and creating one would stop wrangler from reading bindings from the shell environment. ` +
                `Set ${DEV_WORKER_ENV_VAR}=${DEV_WORKER_ENV_VALUE} in the shell, or declare it in \`vars\` of a wrangler config used only for local development.`,
        );

        return;
    }

    const dotenv = wranglerDotenvFiles(environment).filter((name) => existsSync(join(directory, name)));

    if (dotenv.length > 0) {
        if (!dotenv.some((name) => declaresMarkerInFile(readFileSafely(join(directory, name))))) {
            info(
                `${DEV_WORKER_ENV_VAR} is not set for the dev worker: there is no ${target.shown}, and creating one would hide ${dotenv.join(", ")}, which wrangler reads instead. ` +
                    `Add ${DEV_WORKER_ENV_VAR}=${DEV_WORKER_ENV_VALUE} to ${dotenv.at(-1) ?? ".env"}.`,
            );
        }

        return;
    }

    const blocker = markerBlocker(projectRoot, directory, environment, target.file, target.shown, setup);

    if (blocker !== undefined) {
        info(blocker);

        return;
    }

    try {
        // `wx`: fails if the file appeared since it was looked for; owner-only, like every dev-vars writer.
        writeFileSync(target.path, withMarkerAppended(""), { flag: "wx", mode: 0o600 });
    } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) {
            info(writeFailedMessage(target.shown, error));
        }

        return;
    }

    info(`created ${target.shown} with ${DEV_WORKER_ENV_VAR}=${DEV_WORKER_ENV_VALUE} so the dev worker runs in development mode`);
};

const appendMarker = (path: string, content: string, shown: string, info: (message: string) => void): void => {
    try {
        // The same atomic, owner-only write every other `.dev.vars` writer uses — a
        // torn write here would take the developer's secrets with it.
        writeDevVariablesFileAtomically(path, withMarkerAppended(content));
    } catch (error) {
        info(writeFailedMessage(shown, error));

        return;
    }

    info(`set ${DEV_WORKER_ENV_VAR}=${DEV_WORKER_ENV_VALUE} in ${shown} so the dev worker runs in development mode`);
};

/**
 * Top up the dev-vars file the worker reads (`.dev.vars`, or `.dev.vars.<env>` for the active wrangler environment),
 * beside the wrangler config the launcher runs (`setup.configPath`), else in the project root,
 * with the dev-environment flag unless the project already declares it (in that file, in the active environment's
 * wrangler `vars`, or as a `--var` the launcher passes). The wrangler config judged is the one the launcher says the
 * worker runs (`setup.configPath`), else the project's default one.
 */
const ensureDevWorkerEnv = (projectRoot: string, info: (message: string) => void, setup: DevWorkerSetup = {}): void => {
    const environment = activeWranglerEnvironment();
    // Wrangler reads the dev-vars files beside the config it runs, so that is where the marker goes: the config the
    // launcher selected, else the project root.
    const directory = localEnvDirectory({ configPath: setup.configPath, projectRoot });
    const file = devVariablesFileName(directory, environment);

    if (file === undefined) {
        info(
            `left ${DEV_WORKER_ENV_VAR} out of the dev-vars files: CLOUDFLARE_ENV "${String(environment)}" cannot name one (use letters, digits, "_" and "-", and not "example"), so no file was touched.`,
        );

        return;
    }

    const path = join(directory, file);
    const shown = relative(projectRoot, path) || file;
    let state = inspectDevVariablesFile(path);

    if (state.kind === "gone") {
        createMarkerFile(projectRoot, directory, environment, { file, path, shown }, setup, info);

        return;
    }

    if (state.kind === "linked" || state.kind === "changed" || state.kind === "irregular") {
        info(unusableMessage(state.kind, shown));

        return;
    }

    if (alreadyDeclared(wranglerScopeFacts(projectRoot, environment, setup), state.content, shown, info)) {
        return;
    }

    const blocker = markerBlocker(projectRoot, directory, environment, file, shown, setup);

    if (blocker !== undefined) {
        info(blocker);

        return;
    }

    // Another writer (`lunora env set`, an editor) can save the file between the read above and this write, and the
    // write replaces the whole file, so a stale snapshot would silently drop what it saved. The file is inspected again
    // right before the write and the marker is added to what is there now; a file that keeps changing is left alone, and
    // one that has become a link or gone is not touched. A write that lands in the instant between that inspection and
    // the rename is the one window left, as for every dev-vars writer.
    for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
        if (declaresMarkerInFile(state.content)) {
            return;
        }

        const latest = inspectDevVariablesFile(path);

        if (latest.kind === "gone") {
            return;
        }

        if (latest.kind === "linked" || latest.kind === "changed" || latest.kind === "irregular") {
            info(unusableMessage(latest.kind, shown));

            return;
        }

        if (latest.content === state.content) {
            appendMarker(path, state.content, shown, info);

            return;
        }

        state = latest;
    }

    info(`left ${DEV_WORKER_ENV_VAR} out of ${shown}: the file kept changing while it was being read.`);
};

export { DEV_WORKER_ENV_VALUE, DEV_WORKER_ENV_VAR, ensureDevWorkerEnv };
