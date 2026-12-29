/**
 * Project-level validation: the config checked against the project around it —
 * container images, unchained capabilities, and classes the worker entry does not
 * export.
 */
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import canonicalPath from "../canonical-path";
import type { DiscoveryCache } from "../discovery-cache";
import isWithinDirectory from "../is-within-directory";
import type { LocalWorkerEnv } from "../local-worker-env";
import { activeWranglerEnvironment, resolveLocalWorkerEnv } from "../local-worker-env";
import type { SchemaInfo } from "../schema-info";
import { discoverSchemaInfo } from "../schema-info";
import {
    COMPOSED_ENTRY_DURABLE_OBJECTS,
    GENERATED_CLASS_MODULES,
    GENERATED_DIRECTORY,
    isFrameworkDurableObject,
    MERGED_DURABLE_OBJECT,
    MERGED_ROLE_DURABLE_OBJECTS,
} from "../worker-entry";
import { isOwnedStudioAssets } from "./studio-assets";
import { foldMigrationClasses, objectBindingEntries } from "./validate-bindings";
import { validateSchedulerOrigin } from "./validate-settings";
import type { CapabilityMethod, WorkerEntry, WorkerEntryLocation } from "./worker-entry-checks";
import { locateWorkerEntry, readWorkerEntry, scanAppChains } from "./worker-entry-checks";
import type { WranglerConfig, WranglerContainerEntry, WranglerValidationReport } from "./wrangler-config";
import { mergeWranglerEnvironment } from "./wrangler-environment";
import { findWranglerFile, readWranglerJsonc } from "./wrangler-path";
import { validateWranglerConfigWithLocalEnv } from "./wrangler-validator";

interface WranglerProjectValidationOptions {
    /** Memoises the schema discovery, shared with binding inference. */
    cache?: DiscoveryCache;

    /**
     * A celld dev session: validate the top level whatever `CLOUDFLARE_ENV` says, with the vars celld boots the worker
     * with — the config's and `.dev.vars`, never `.env` or the shell. Only read with `includeLocalEnv` for the files.
     */
    celldDev?: boolean;

    /**
     * The wrangler config the worker runs, when not the project's own (`cloudflare({ configPath })`): its bindings,
     * the files it names and its local env are validated instead of the default `wrangler.jsonc`'s.
     */
    configPath?: string;

    /**
     * Cloudflare environment to validate against `env.<name>` in
     * wrangler.jsonc. See {@link mergeWranglerEnvironment} for which keys
     * inherit the top-level value vs must be redeclared per environment.
     * Omit to validate the top-level config only (unchanged default).
     */
    environment?: string;

    /**
     * Count the vars the local dev worker boots with (`.dev.vars`, else `.env*`, as
     * wrangler loads them) as set. For dev front-ends only (`vite dev`, rspack watch): a deploy ships neither file,
     * so `lunora deploy` / `doctor` must keep warning on a var that exists only there.
     */
    includeLocalEnv?: boolean;

    /**
     * Where the dev worker's wrangler config lives when it is not the one validated
     * (`cloudflare({ configPath })`, `wrangler dev --config`): `.dev.vars` and `.env*` are read beside it.
     * Only read with `includeLocalEnv`.
     */
    localConfigPath?: string;

    /**
     * The wrangler environment the worker is started or built with (`wrangler dev --env`, the `CLOUDFLARE_ENV` a
     * Vite build reads), when that is not `environment`. Its `env.<name>` block is validated when the config
     * declares one. With `includeLocalEnv` it defaults to `environment`, then `CLOUDFLARE_ENV`, and also names the
     * local files read.
     */
    localEnvironment?: string;
    projectRoot: string;
    schemaDir?: string;
}

interface WranglerProjectValidationResult {
    problems: ReadonlyArray<string>;
    report: WranglerValidationReport;
    wranglerPath: string | undefined;
}

/** Whether a `containers[].image` is a local path (a Dockerfile) rather than a registry reference. */
const isLocalImagePath = (image: string): boolean => image.startsWith("./") || image.startsWith("../") || image.startsWith("/") || image.includes("Dockerfile");

/**
 * The entries of a config array that TypeScript believes is an array but JSONC
 * does not guarantee. `WranglerConfig` describes a WELL-FORMED config; a
 * hand-written `"containers": {}` / `"workflows": {}` is reported by the shape
 * validator, but the FS-aware checks below run regardless and a bare `for…of`
 * over the object threw `is not iterable` out of `validateWranglerProject` —
 * a stack trace instead of the diagnostic, on every deploy/prepare/verify and
 * every `lunora dev` start.
 */
const iterableEntries = <T>(value: ReadonlyArray<T> | undefined): ReadonlyArray<T> => (Array.isArray(value) ? (value as ReadonlyArray<T>) : []);

/** A `durable_object` entry's missing named-image Dockerfiles — its local sources, in place of `image`. */
const namedImageErrors = (entry: WranglerContainerEntry | null | undefined, configDirectory: string, wranglerPath: string): string[] =>
    Object.entries(entry?.images ?? {}).flatMap(([name, named]) => {
        const dockerfile = named?.dockerfile;

        if (typeof dockerfile !== "string" || existsSync(dockerfile.startsWith("/") ? dockerfile : join(configDirectory, dockerfile))) {
            return [];
        }

        return [`containers images["${name}"] dockerfile "${dockerfile}" does not exist (resolved relative to ${wranglerPath}); create the Dockerfile`];
    });

/**
 * Wrangler uploads every file under `assets.directory`: its only built-in skips are `.assetsignore`, `_redirects` and
 * `_headers`, so a directory that is, or contains, the project publishes `.env`, `.git` and package-manager credentials
 * to a public URL. No project serves its own root on purpose; the client build output goes in a directory of its own.
 * Both sides are canonical, so a symlinked assets directory and a project root spelled through a symlink compare as what
 * they are, and a directory the build has not created yet still resolves through its nearest real ancestor.
 */
const collectAssetsRootErrors = (assets: WranglerConfig["assets"], configDirectory: string, projectRoot: string): string[] => {
    const directory = assets?.directory;

    if (typeof directory !== "string" || directory.length === 0) {
        return [];
    }

    const assetsDirectory = canonicalPath(resolve(configDirectory, directory));
    const root = canonicalPath(projectRoot);

    if (assetsDirectory !== root && !isWithinDirectory(root, assetsDirectory)) {
        return [];
    }

    return [
        `assets.directory "${directory}" is the project root or contains it, so a deploy would publish files such as .env, .git and .npmrc; point it at the client build output (e.g. "./dist/client")`,
    ];
};

/**
 * `assets.directory` may legitimately not exist at validation time (before the
 * client build, or before codegen for the Lunora-owned Studio block), so a
 * missing one is a warning, never an error.
 */
const collectMissingAssetsWarning = (assets: WranglerConfig["assets"], configDirectory: string): string[] => {
    const directory = assets?.directory;

    if (typeof directory !== "string" || directory.length === 0 || existsSync(directory.startsWith("/") ? directory : join(configDirectory, directory))) {
        return [];
    }

    const createdBy = isOwnedStudioAssets(assets)
        ? "it holds the Studio documents `lunora codegen` writes; run codegen before deploy"
        : "it is created by the client build; run the build before deploy";

    return [`assets.directory "${directory}" does not exist yet — ${createdBy}`];
};

/**
 * FS-aware existence check for local-path container images: every `./`, `../`,
 * `/`, or `Dockerfile`-bearing image must resolve to an existing file (wrangler
 * resolves it relative to the config file). Registry references are skipped.
 */
const collectContainerImageErrors = (
    containers: ReadonlyArray<WranglerContainerEntry | null | undefined>,
    configDirectory: string,
    wranglerPath: string,
): string[] => {
    const errors: string[] = [];

    for (const entry of iterableEntries(containers)) {
        const image = entry?.image;

        if (typeof image === "string" && isLocalImagePath(image) && !existsSync(image.startsWith("/") ? image : join(configDirectory, image))) {
            errors.push(
                `containers image "${image}" does not exist (resolved relative to ${wranglerPath}); create the Dockerfile or point image at a registry reference`,
            );
        }

        errors.push(...namedImageErrors(entry, configDirectory, wranglerPath));
    }

    return errors;
};

/**
 * Report a schema declaration whose matching `defineApp()` chain is missing.
 *
 * The generated builder already fails for these — but from the first REQUEST. So
 * `lunora codegen`, `build`, `verify`, `tsc` and the test suite all pass on a tree
 * where the app cannot answer, and it ships in that state.
 *
 * Without `.vectors()`, `ctx.vectors` is a throwing stub and `buildWorkerOptions`
 * rejects EVERY request, `/_lunora/health` included. Without `.global()` (or
 * `.hyperdriveGlobal()`), the shard gets no global writer, so every read or write
 * of a global table throws `INTERNAL` ("requires a globalDb writer") — and nothing
 * else says a word, because the wrangler check next to this one proves the `DB`
 * BINDING exists, which is the half a project usually gets right.
 *
 * Both requirements are static: the schema states them, and whether the app chains
 * the matching call is readable from the source. Same relationship the
 * unexported-class check validates, which is why it lives here rather than in the
 * runtime.
 *
 * Blocking — and not only at deploy: `@lunora/vite`'s wrangler-validator plugin
 * throws on any reported problem at `configResolved`, so this also refuses to
 * start `lunora dev`. Vector indexes are rare, but `.global()` tables are the
 * common case, and unlike the `DB` binding validated next to it, Lunora cannot
 * write the `.global(...)` chain into the user's `src/server.ts` for them. That
 * is the intended trade — the alternative is a dev server whose every global read
 * throws INTERNAL — but it is why every give-up route below reports nothing.
 *
 * It fails open both ways — see {@link scanAppChains}, which reads the
 * PROJECT rather than the worker entry. Keying "does this project compose an app"
 * on the entry is what silently disabled the check for the two commonest Vite-first
 * layouts: `main: "virtual:lunora/worker"` names no file at all, and a generated
 * `src/worker.ts` only re-exports the app composed in `src/server.ts`.
 */
const collectUnchainedCapabilityErrors = (schema: SchemaInfo | undefined, projectRoot: string): string[] => {
    const vectorIndexNames = schema?.vectorIndexNames ?? [];
    const required: { message: (site: string) => string; method: CapabilityMethod }[] = [];

    if (vectorIndexNames.length > 0) {
        required.push({
            message: (site) =>
                `schema declares vector index(es) ${vectorIndexNames.map((name) => `"${name}"`).join(", ")} but nothing chains .vectors(...) onto defineApp() ` +
                `(composed in: ${site}) — \`ctx.vectors\` is then a throwing stub and buildWorkerOptions rejects EVERY request, /_lunora/health included. ` +
                `Add \`.vectors((env) => ({ ${String(vectorIndexNames[0])}: env.<BINDING> }))\` to the chain.`,
            method: "vectors",
        });
    }

    if (schema?.hasD1GlobalTable) {
        required.push({
            message: (site) =>
                `schema declares .global() table(s) but nothing chains .global(...) onto defineApp() (composed in: ${site}) — the shard then has no global writer, ` +
                `so every read or write of a global table throws INTERNAL ("requires a globalDb writer"). ` +
                `Add \`.global({ d1: (env) => env.DB })\` to the chain.`,
            method: "global",
        });
    }

    // The Hyperdrive flavour of the same requirement: a different builder
    // method, the same missing `globalDb` and the same INTERNAL throw.
    //
    // The remediation is the shape `HyperdriveGlobalDeclaration` actually takes
    // (`@lunora/codegen`'s `emit-app.ts`): `engine` plus an `exec` built from the
    // binding, NOT a `hyperdrive: (env) => env.HYPERDRIVE` selector like the D1
    // line above. A blocking error whose suggested fix does not compile costs the
    // user the same round trip the error was meant to save.
    if (schema?.hasHyperdriveGlobalTable) {
        required.push({
            message: (site) =>
                `schema declares .global({ backend: "hyperdrive" }) table(s) but nothing chains .hyperdriveGlobal(...) onto defineApp() (composed in: ${site}) — ` +
                `the shard then has no global writer, so every read or write of those tables throws INTERNAL. ` +
                // eslint-disable-next-line no-secrets/no-secrets -- a code sample in a diagnostic, not a credential
                `Add \`.hyperdriveGlobal({ engine: "postgres", exec: (env) => buildPgExec(fromPostgresJs(async () => (await import("postgres")).default(` +
                `env.HYPERDRIVE.connectionString, { fetch_types: false, max: 5 }))) })\` to the chain ` +
                `(\`buildPgExec\` from \`@lunora/hyperdrive/global\`, \`fromPostgresJs\` from \`@lunora/hyperdrive\`).`,
            method: "hyperdriveGlobal",
        });
    }

    if (required.length === 0) {
        return [];
    }

    const scan = scanAppChains(projectRoot, new Set(required.map((entry) => entry.method)));

    if (scan === undefined) {
        return [];
    }

    return required.filter((entry) => !scan.chained.has(entry.method)).map((entry) => entry.message(scan.site));
};

/**
 * The phrase every unexported-class error carries.
 *
 * Exported because it is a CONTRACT, not prose: `lunora doctor` picks these
 * errors out of the report by substring to raise its own finding, and the
 * validator's report is a flat `string[]`. Until the report entries carry a
 * code, a copy-edit here would silently disable that check — so the copy-edit
 * has to go through this constant.
 */
const UNEXPORTED_CLASS_MARKER = "does not export it";

/**
 * What to tell a user whose entry does not export a declared class. Three cases,
 * because the wrong instruction is worse than none.
 *
 * An AUTHORED entry can simply re-export it — either by hand, or off the
 * generated app builder, which hands the class back on `app`.
 *
 * The class-A composed entry cannot: `@lunora/vite` GENERATES it, so there is no
 * file to add a line to. It forwards whatever codegen emitted, so a project's
 * OWN class gets there by being declared where codegen looks.
 *
 * Lunora's own Durable Objects are the third case: they are not `defineAgent` /
 * `defineContainer` / `defineWorkflow` declarations, so no amount of editing
 * those files makes codegen emit them, and "declare it in one of those" pointed
 * the user at hours of dead end.
 *
 * `SchedulerDO` can no longer reach here — declaring its binding is what makes
 * the composed entry re-export it, so the binding's presence is also its own
 * remedy. `SessionDO` still has no route on class-A, which is what this branch
 * now says.
 */
const remedyFor = (className: string, entry: WorkerEntry): string => {
    // The app merges its Durable Objects, so this binding still names a class
    // `LunoraDO` now hosts. A namespace that was ever deployed keeps its data in
    // that class — the merge does not move it — so "rename the class_name" is
    // only safe before the first deploy.
    if (entry.exports?.has(MERGED_DURABLE_OBJECT) === true && MERGED_ROLE_DURABLE_OBJECTS.has(className)) {
        return (
            `This app merges its Durable Objects (\`durableObjects.merge\` in lunora.config), so ${MERGED_DURABLE_OBJECT} hosts ${className}: ` +
            `bind only \`SHARD\` to "${MERGED_DURABLE_OBJECT}" and drop the SCHEDULER / SHARD_REGISTRY bindings. ` +
            `Do that only if this Worker has never been deployed — a deployed ${className} namespace keeps its data, which the merged class cannot reach; ` +
            `turn \`durableObjects.merge\` off to keep it.`
        );
    }

    // The merge was switched off after `SHARD` was bound to the merged class.
    // Once deployed, the shard data lives in that class and nothing moves it
    // back, so rebinding `SHARD` — or dropping it, as the generic advice below
    // would say — orphans all of it.
    if (className === MERGED_DURABLE_OBJECT) {
        return (
            `${MERGED_DURABLE_OBJECT} is the merged class (\`durableObjects.merge\` in lunora.config), and merging cannot be undone once deployed: ` +
            `the shard data lives in ${MERGED_DURABLE_OBJECT}. Turn \`durableObjects.merge\` back on. Only a Worker that has never been deployed may rebind SHARD to "ShardDO".`
        );
    }

    if (entry.kind !== "composed") {
        return (
            `Re-export it from the module that defines it (\`export { ${className} } from "./…";\`), ` +
            `or add it to the app builder's own export (\`export const { ${className} } = app;\`).`
        );
    }

    const composedExports = `it exports ${COMPOSED_ENTRY_DURABLE_OBJECTS.join(", ")}, SchedulerDO when its binding is declared, and every class codegen emits from your ${GENERATED_CLASS_MODULES.map((module) => `${module}.ts`).join(" / ")} declarations`;

    if (isFrameworkDurableObject(className)) {
        return (
            `\`@lunora/vite\` generates that entry — ${composedExports}, and ${className} is not among them. ` +
            `Class-A composition does not carry ${className}, so drop the binding; a project that needs it has to own its worker entry ` +
            `(add \`src/worker.ts\`, which \`lunora deploy\` bundles in place of \`main\`, and compose \`defineApp()\` there).`
        );
    }

    return (
        `\`@lunora/vite\` generates that entry, so there is no file to add a re-export to: ${composedExports}. ` +
        `Declare "${className}" in one of those and re-run \`lunora codegen\`, or drop the binding.`
    );
};

/**
 * Report every `durable_objects.bindings[].class_name` and
 * `workflows[].class_name` (and `exports` workflow class) the worker entry does
 * not export.
 *
 * `.scheduler(...)` and `.workflow(...)` on the generated app builder write the
 * binding and the migration entry but cannot add the `export { SchedulerDO }`
 * the entry needs, so the wiring is only half done — and wrangler refuses to
 * bundle the result: "Your Worker depends on the following Durable Objects,
 * which are not exported in your entrypoint file".
 *
 * The reason this belongs in the validator rather than being left to `wrangler
 * deploy` is what `verify` and `doctor` were reporting in the meantime. Both
 * printed a clean bill of health on a tree that could not deploy, and `verify`'s
 * own description is "validate wrangler.jsonc + codegen dry-run + tsc" — the
 * thing that is invalid IS the relationship between `wrangler.jsonc` and the
 * entry. Only `lunora build`, which shells out to `wrangler deploy --dry-run`,
 * caught it — so `verify` in a PR check went green and the deploy job failed.
 *
 * Reports nothing whenever the entry's exports cannot be decided — see
 * `readWorkerEntry`. A check that blocks must be sure.
 */
const collectUnexportedClassErrors = (wrangler: WranglerConfig, entry: WorkerEntry): string[] => {
    const exported = entry.exports;

    if (exported === undefined) {
        return [];
    }

    const declared: { className: string; label: string }[] = [];

    for (const binding of objectBindingEntries(wrangler.durable_objects?.bindings)) {
        // A binding naming a class in ANOTHER script is that script's to export;
        // only same-script bindings constrain this entry.
        if (typeof binding.class_name === "string" && binding.class_name.length > 0 && binding.script_name === undefined) {
            declared.push({ className: binding.class_name, label: "durable_objects.bindings" });
        }
    }

    for (const workflow of iterableEntries(wrangler.workflows)) {
        // Same `script_name` carve-out as the durable-object bindings above:
        // Cloudflare lets a workflow binding target a class in ANOTHER Worker,
        // which that script exports, not this entry.
        if (typeof workflow?.class_name === "string" && workflow.class_name.length > 0 && workflow.script_name === undefined) {
            declared.push({ className: workflow.class_name, label: "workflows" });
        }
    }

    // A workflow declared in `exports` is keyed by its class name and is always
    // this Worker's own — there is no `script_name` form to carve out.
    for (const [className, exportEntry] of Object.entries(wrangler.exports ?? {})) {
        if (exportEntry?.type === "workflow") {
            declared.push({ className, label: "workflows" });
        }
    }

    const missing = declared.filter((candidate) => !exported.has(candidate.className));

    return missing.map(
        (missed) =>
            `${missed.label} declares class "${missed.className}" but the ` +
            `${entry.kind === "composed" ? "composed class-A worker entry" : "worker entry"} (${entry.path}) ${UNEXPORTED_CLASS_MARKER} — ` +
            // The noun follows the LABEL, not the check: `workflows[]` names a
            // WorkflowEntrypoint, and calling it a Durable Object sent readers
            // looking for a migration entry that does not apply to it.
            `wrangler refuses to bundle a Worker whose ${missed.label === "workflows" ? "Workflow" : "Durable Object"} classes are not exported. ${remedyFor(missed.className, entry)}`,
    );
};

/**
 * Migrations that still create a per-role class in an app that merges its
 * Durable Objects. Every template's `v1` lists `ShardDO`, and reconcile only
 * appends, so an app that opts in before its first deploy would otherwise
 * create classes its entry no longer exports — and spend the account classes
 * the merge exists to save.
 */
const collectMergedMigrationErrors = (wrangler: WranglerConfig): string[] =>
    [...foldMigrationClasses(wrangler.migrations)]
        .filter((className) => MERGED_ROLE_DURABLE_OBJECTS.has(className))
        .map(
            (className) =>
                `migrations create class "${className}", which this app hosts in ${MERGED_DURABLE_OBJECT} because it merges its Durable Objects (\`durableObjects.merge\`). ` +
                `Before the first deploy, replace "${className}" with "${MERGED_DURABLE_OBJECT}" in new_sqlite_classes; ` +
                `a Worker already deployed with "${className}" keeps its data there and cannot merge — turn \`durableObjects.merge\` off.`,
        );

/**
 * `main` names a file `wrangler` will not find. {@link locateWorkerEntry} has
 * already decided that — build output and the class-A virtual specifier get
 * their own arms — so this only formats the `"absent"` one.
 *
 * A WARNING, not an error, and deliberately the weaker of the two — same call as
 * the `assets.directory` check below. It reports on a state a tree passes THROUGH
 * (`wrangler.jsonc` reconciled before the entry is written, an entry mid-rename),
 * and `@lunora/vite` throws on an error here, so blocking would stop `lunora dev`
 * on a project that is one keystroke from correct.
 */
const collectMissingEntryWarning = (location: WorkerEntryLocation): string[] => {
    if (location?.origin !== "absent") {
        return [];
    }

    // `existsSync` decided this, and it answers `false` for an unreadable parent
    // directory too — so the wording says what was observed, not that the file
    // is definitely gone.
    return [
        `main is set but no readable file is there (looked in ${location.path}) — wrangler cannot resolve the worker entry, so a deploy will fail there. ` +
            `Point main at the entry that composes your app, or remove it to fall back to the conventional locations.`,
    ];
};

/** What celld boots a dev worker with besides the config: `.dev.vars`, read last, and neither `.env` nor the shell. */
const CELLD_DEV_PROCESS_ENV: Readonly<Record<string, string>> = { CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false" };

/**
 * The env the dev worker boots with, read the way wrangler reads it. Advisory: a
 * malformed `CLOUDFLARE_*` flag makes wrangler refuse to start with its own
 * message, so that case falls back to `wrangler.jsonc` alone instead of adding a
 * second one. A local file that cannot be read (a directory, no permission) is
 * reported, because treating it as absent would name the wrong cause.
 */
const readLocalEnv = (
    wrangler: WranglerConfig,
    configPath: string,
    projectRoot: string,
    environment: string | undefined,
    celldDev: boolean,
): { env: LocalWorkerEnv | undefined; warning?: string } => {
    try {
        // A worker started from another config (`--config`, `cloudflare({ configPath })`) boots with that file's `vars`;
        // a missing one is wrangler's to report.
        const isAlternate = configPath !== findWranglerFile(projectRoot) && existsSync(configPath);
        const alternate = isAlternate ? readWranglerJsonc<WranglerConfig>(configPath).parsed : undefined;
        const env = resolveLocalWorkerEnv({
            config: alternate ?? wrangler,
            configPath,
            environment,
            projectRoot,
            ...(celldDev ? { processEnv: CELLD_DEV_PROCESS_ENV } : {}),
        });

        // The fallback stays, but the check would otherwise run on vars the worker never boots with, unannounced.
        return isAlternate && alternate === undefined
            ? { env, warning: `could not parse ${configPath} as JSONC — the LUNORA_ORIGIN_URL check used the project wrangler config instead.` }
            : { env };
    } catch (error: unknown) {
        // A file-system error carries a `code`; the flag check throws a plain `Error`.
        if (error instanceof Error && typeof (error as NodeJS.ErrnoException).code === "string") {
            const { path } = error as NodeJS.ErrnoException;

            return {
                env: undefined,
                warning: `could not read ${path ?? "the local dev env file"} (${error.message}) — the LUNORA_ORIGIN_URL check ignored the local dev env and used the wrangler config alone, and wrangler dev refuses a file it cannot read.`,
            };
        }

        return { env: undefined };
    }
};

/**
 * Whether `env` has its own `<name>` key; an inherited one (`constructor`) or a `null` map has none. A `null` or string block
 * counts in the config the worker runs, so the merge reports it instead of the top level being validated in its place. It does
 * not in one the worker never loads.
 */
const declaresEnvironment = (wrangler: WranglerConfig, name: string, runs: boolean): boolean => {
    const { env } = wrangler as { env?: unknown };

    if (typeof env !== "object" || env === null || !Object.hasOwn(env, name)) {
        return false;
    }

    const block = (env as Record<string, unknown>)[name];

    return runs || (typeof block === "object" && block !== null);
};

/** Whether `wranglerPath` is the project's own config, which a `configPath` can name too. */
const isProjectConfig = (wranglerPath: string, projectRoot: string): boolean => {
    const projectWranglerPath = findWranglerFile(projectRoot);

    return projectWranglerPath !== undefined && canonicalPath(wranglerPath) === canonicalPath(projectWranglerPath);
};

/** The environment the dev worker's local files are read for, and the one whose `env.<name>` block is validated. */
const selectedEnvironments = (
    wrangler: WranglerConfig,
    options: WranglerProjectValidationOptions,
    runs: boolean,
): { devEnvironment: string | undefined; environment: string | undefined } => {
    if (options.celldDev === true) {
        return { devEnvironment: undefined, environment: undefined };
    }

    const devEnvironment =
        options.includeLocalEnv === true ? (options.localEnvironment ?? options.environment ?? activeWranglerEnvironment()) : options.localEnvironment;

    return {
        devEnvironment,
        environment: options.environment ?? (devEnvironment !== undefined && declaresEnvironment(wrangler, devEnvironment, runs) ? devEnvironment : undefined),
    };
};

/** A `configPath` naming a directory or an unreadable file throws from the read; that is reported, not thrown. */
const readConfig = (wranglerPath: string): { error?: string; parsed?: WranglerConfig } => {
    try {
        return { parsed: readWranglerJsonc<WranglerConfig>(wranglerPath).parsed };
    } catch (error: unknown) {
        return { error: `failed to read ${wranglerPath}: ${error instanceof Error ? error.message : String(error)}` };
    }
};

/**
 * File-system aware variant: reads `wrangler.jsonc`/`wrangler.json` from
 * the given project root, discovers the schema (if any), and delegates to
 * `validateWranglerConfig`. Returns the legacy
 * `{ problems, wranglerPath }` shape plus the structured `report`.
 */
const validateWranglerProject = (options: WranglerProjectValidationOptions): WranglerProjectValidationResult => {
    const schemaDirectory = options.schemaDir ?? "lunora";
    const wranglerPath = options.configPath ?? findWranglerFile(options.projectRoot);

    if (!wranglerPath || !existsSync(wranglerPath)) {
        const message =
            options.configPath === undefined
                ? `wrangler.jsonc not found in ${options.projectRoot}; create one declaring at least the SHARD durable object binding.`
                : `${options.configPath} not found; create it, or point configPath at the wrangler config the worker runs.`;

        return {
            problems: [message],
            report: { errors: [message], valid: false, warnings: [] },
            wranglerPath: undefined,
        };
    }

    const { error: readError, parsed: wrangler } = readConfig(wranglerPath);

    if (wrangler === undefined) {
        const message = readError ?? `failed to parse ${wranglerPath} as JSONC.`;

        return {
            problems: [message],
            report: { errors: [message], valid: false, warnings: [] },
            wranglerPath,
        };
    }

    // A front-end validates the environment its worker runs or builds with (a dev one also reads that environment's
    // local files); every other caller keeps the top level unless it names an environment. An ambient CLOUDFLARE_ENV or `--env`
    // naming no `env.<name>` block is not this check's to refuse: the config falls back to the top level, as it did,
    // while the local files keep that name, since wrangler still reads `.dev.vars.<name>` for it.
    // A dev worker can run another config than the one checked here (`localConfigPath`).
    const runs = options.localConfigPath === undefined || canonicalPath(options.localConfigPath) === canonicalPath(wranglerPath);
    const { devEnvironment, environment } = selectedEnvironments(wrangler, options, runs);

    // Resolved ONCE for the FS-aware checks below, straight from the raw
    // `wrangler` — kept independent of `validateWranglerConfig`'s own
    // equivalent merge (called with `environment` a few lines down)
    // rather than fed this result, so there is exactly one merge input
    // (`wrangler` unmerged) and no risk of double-merging an already-merged
    // config, which would look up `merged.env` and find nothing.
    const { error: environmentError, merged: resolvedWrangler } = mergeWranglerEnvironment(wrangler, environment);

    if (environmentError !== undefined) {
        return {
            problems: [environmentError],
            report: { errors: [environmentError], valid: false, warnings: [] },
            wranglerPath,
        };
    }

    // Surface a parse failure as a warning rather than swallowing it — codegen
    // reports the actionable error elsewhere, but a complete miss is hard to debug.
    const { error: schemaError, info: schemaInfo } = discoverSchemaInfo(options.projectRoot, schemaDirectory, options.cache);
    const local =
        options.includeLocalEnv === true
            ? readLocalEnv(wrangler, options.localConfigPath ?? wranglerPath, options.projectRoot, devEnvironment ?? environment, options.celldDev === true)
            : undefined;
    const localEnv = local?.env;
    const report = validateWranglerConfigWithLocalEnv(wrangler, schemaInfo, { environment, localEnv });

    if (local?.warning !== undefined) {
        report.warnings.push(local.warning);
    }

    if (schemaError !== undefined) {
        report.warnings.push(`schema parse failed in ${schemaDirectory}/schema.ts: ${schemaError}`);
    }

    const configDirectory = dirname(wranglerPath);

    // Both are FS-aware checks, so neither could run in `validateWranglerConfig`
    // above. A local-path container image must point at an existing Dockerfile
    // (wrangler resolves it relative to the config file; registry references are
    // left to wrangler). And every declared Durable Object / Workflow class must
    // be exported by the worker entry, or wrangler refuses to bundle — an error
    // rather than a warning because `readModuleExports` reports nothing unless
    // it is certain, so what reaches here is a fact, and a warning meant `verify`
    // exited 0 on a tree `lunora build` rejects.
    // `undefined` means the entry cannot be decided (no resolvable file, or one
    // that does not parse), and the export check then reports nothing.
    const entryLocation = locateWorkerEntry(resolvedWrangler.main, options.projectRoot, wranglerPath, {
        deployed: options.configPath === undefined,
        projectConfig: isProjectConfig(wranglerPath, options.projectRoot),
    });
    const workerEntry = readWorkerEntry(entryLocation, options.projectRoot, schemaDirectory);

    report.errors.push(...collectContainerImageErrors(resolvedWrangler.containers ?? [], configDirectory, wranglerPath));
    report.warnings.push(...collectMissingEntryWarning(entryLocation));

    if (workerEntry !== undefined) {
        report.errors.push(...collectUnexportedClassErrors(resolvedWrangler, workerEntry));
    }

    if (workerEntry?.exports?.has(MERGED_DURABLE_OBJECT) === true) {
        report.errors.push(...collectMergedMigrationErrors(resolvedWrangler));

        // `LunoraDO` hosts the scheduler whenever codegen wrote its module, and
        // the config-only check above cannot see that — it looks for a
        // `SchedulerDO` binding a merged app never has.
        if (existsSync(join(options.projectRoot, schemaDirectory, GENERATED_DIRECTORY, "scheduler.ts"))) {
            validateSchedulerOrigin(resolvedWrangler, environment, report.warnings, {
                host: "the merged LunoraDO hosts the scheduler",
                localEnv,
            });
        }
    }

    // Deliberately outside that guard: both read the project, and an unresolvable
    // entry (class-A's virtual `main`) says nothing about the vector bindings or
    // the assets directory.
    report.errors.push(
        ...collectUnchainedCapabilityErrors(schemaInfo, options.projectRoot),
        ...collectAssetsRootErrors(resolvedWrangler.assets, configDirectory, options.projectRoot),
    );

    report.warnings.push(...collectMissingAssetsWarning(resolvedWrangler.assets, configDirectory));

    report.valid = report.errors.length === 0;

    return {
        problems: report.errors,
        report,
        wranglerPath,
    };
};

export type { WranglerProjectValidationOptions, WranglerProjectValidationResult };
export { isLocalImagePath, UNEXPORTED_CLASS_MARKER, validateWranglerProject };
