/**
 * Shared types for the component-registry commands (`lunora registry
 * add|list|view|build`). The manifest shape mirrors `registry.json`; the option
 * / result types are shared across the four command orchestrators.
 */
import type { Logger } from "../../util/logger";
import type { CommandResult, OutputFormat } from "../../util/output-format";
import type { CatalogItem } from "./catalog";

/** A single file the item scaffolds into the project. */
interface RegistryFile {
    /** Source path inside the item dir (e.g. `schema.ts`). */
    from: string;
    /** Merge strategy. `create-or-skip` writes whole files; `schema-extension` AST-merges schema.ts. */
    merge: "create-or-skip" | "schema-extension";
    /** Destination under `lunora/`, relative to the project root (e.g. `lunora/ratelimit/index.ts`). */
    to: string;
}

/** A wrangler.jsonc binding addition. `path` is the jsonc key path; `value` the value to set. */
interface RegistryBinding {
    path: ReadonlyArray<string>;
    value: unknown;
}

/**
 * An environment variable an item needs. Scaffolded into `.dev.vars` (Workers'
 * local-secrets file) on add — non-secrets get their `value`; secrets get an
 * empty placeholder and a reminder to run `wrangler secret put` for production.
 */
interface RegistryEnvVariable {
    /** Human note on what the variable is for. */
    description?: string;
    /** The variable name (e.g. `RESEND_API_KEY`). */
    name: string;
    /** Mark as a secret: never write a value, only a placeholder, and remind about prod. Defaults to `true` when no `value` is given. */
    secret?: boolean;
    /** A default/example value for non-secret vars. */
    value?: string;
}

/** A re-export the item needs injected into the worker entry point (class-B/C only). */
interface EntrypointReexport {
    /** Optional JS comment placed above the re-export line. */
    comment?: string;
    /** Module specifier (e.g. `"_generated/workflows"` → `export * from "./lunora/_generated/workflows"`). */
    module: string;
}

/** The `registry.json` manifest shape. */
interface RegistryManifest {
    /** wrangler.jsonc additions (best-effort structural edits). */
    bindings?: ReadonlyArray<RegistryBinding>;
    /** npm deps to add to the project package.json (name → version range). */
    deps?: Readonly<Record<string, string>>;
    description?: string;
    /** npm devDependencies to add to the project package.json. */
    devDependencies?: Readonly<Record<string, string>>;
    /** Post-install guidance printed after the item is added (per-item next steps). */
    docs?: string;
    /** Worker-entry re-exports the item needs (class-B/C only). */
    entrypointReexports?: ReadonlyArray<EntrypointReexport>;
    /** Environment variables the item needs; scaffolded into `.dev.vars`. */
    envVars?: ReadonlyArray<RegistryEnvVariable>;
    files: ReadonlyArray<RegistryFile>;
    name: string;
    /** Packages whose install scripts `lunora registry add` denies in a pnpm project's `allowBuilds`. */
    pnpmDeniedBuilds?: ReadonlyArray<string>;
    /** Other registry items this one depends on (resolved transitively, deps first). */
    requires?: ReadonlyArray<string>;
    /** Short human-readable label (distinct from the longer `description`). */
    title?: string;
}

interface AddCommandOptions {
    /** Bypass the `--source` safety gate (matches init). */
    allowUnsafeSource?: boolean;
    /** `registry build --check`: verify the index is current instead of rewriting it. */
    check?: boolean;
    /** Inject a confirmer for non-interactive callers / tests. */
    confirm?: (prompt: string) => Promise<boolean>;
    cwd?: string;
    /** Preview the file-level changes (a content diff) and write nothing. */
    diff?: boolean;
    /** Print the plan and stop without writing anything. */
    dryRun?: boolean;
    /** Output format: `pretty` (default) or `json` — a JSON snapshot of the plan/list. */
    format?: OutputFormat;
    /** Local registry root (offline / tests). Expects per-item subdirs, each with a `registry.json`. */
    from?: string;
    /** `--list`: enumerate available items instead of adding. */
    list?: boolean;
    logger: Logger;
    /** Item names to add (positional args). */
    names: ReadonlyArray<string>;
    /** `registry build` output path for the generated catalog (defaults to the root's `index.json`). */
    out?: string;
    /** Force-overwrite existing files (take the incoming copy) instead of skipping/conflicting. */
    overwrite?: boolean;
    /** Override the git ref (branch, tag, or commit) items are fetched from (default: version-derived); appended to the `source` base when that is set. Ignored when `from` is set. */
    ref?: string;
    /** Override the remote registry source base (default gh:anolilab/lunora/registry). */
    source?: string;

    /**
     * Customize each resolved manifest after it is loaded but before the plan is
     * printed / reconciled — used to inject user-chosen values into otherwise
     * static manifests (e.g. the R2 `bucket_name` the init storage prompt asks
     * for). Applied to every item; return the manifest unchanged to leave it as-is.
     */
    transformManifest?: (manifest: RegistryManifest) => RegistryManifest;
    /** Skip the package.json mutation confirmation prompt. */
    yes?: boolean;
}

/**
 * One item in the `--format json` plan snapshot. Carries the concrete binding
 * VALUES, not just the key paths, so a plan consumer can audit the mutation
 * before it is applied.
 */
interface RegistryPlanItem {
    bindings: { path: string; value: unknown }[];
    deps: string[];
    devDependencies: string[];
    entrypointReexports: { comment?: string; module: string }[];
    envVars: { name: string; secret?: boolean; value?: string }[];
    files: { merge: RegistryFile["merge"]; to: string }[];
    name: string;
    requires: ReadonlyArray<string>;
    /** The family package versions this run will write (empty when none). */
    resolvedDependencies?: Record<string, string>;
    title?: string;
}

/** The `--format json` payload: the catalog (`list`) or the resolved plan (`add`). */
interface RegistryCommandData {
    items: ReadonlyArray<CatalogItem | RegistryPlanItem>;
}

interface AddCommandResult extends CommandResult<RegistryCommandData> {
    /** Bindings written to wrangler.jsonc. */
    bindings: ReadonlyArray<string>;
    /** Deps added to package.json. */
    deps: ReadonlyArray<string>;
    /** Files skipped because they already existed. */
    skipped: ReadonlyArray<string>;
    /** Files written (absolute paths). */
    written: ReadonlyArray<string>;
}

/** One resolved item: its parsed manifest plus the (possibly staged) directory it lives in. */
interface ResolvedItem {
    directory: string;
    manifest: RegistryManifest;
    /** The name it was asked for by (on the command line or in `requires`), which its manifest may not repeat. */
    name: string;
}

/** Outcome of reconciling a single file. */
type ReconcileOutcome = { kind: "skipped" | "written"; path: string };

/**
 * Per-run reconcile modifiers. `pinnedVersions` is the plan's resolved
 * dependency-name → concrete-version map (see `resolvePinnedDepVersions`), so
 * `workspace:*` ranges land in package.json as the exact published version the
 * CLI's release channel currently points at rather than a floating dist-tag. `familySpecifiers` is the
 * plan's `@better-auth/*` package → specifier map, resolved before anything is written.
 */
type ReconcileOptions = { diff?: boolean; familySpecifiers?: ReadonlyMap<string, string>; overwrite?: boolean; pinnedVersions?: ReadonlyMap<string, string> };

/** An empty (no-op) command result; spread to set a non-zero `code`. */
const emptyResult = (): AddCommandResult => {
    return { bindings: [], code: 0, deps: [], skipped: [], written: [] };
};

/**
 * Return a copy of `manifest` with `field` set to `fieldValue` on the binding
 * entry under the `section` (e.g. `r2_buckets`) whose `match.key` equals
 * `match.value` (e.g. `{ key: "binding", value: "UPLOADS" }`). Every other
 * section, entry, and the rest of the manifest are preserved, and it no-ops when
 * no matching binding/entry exists — so it's safe to run over any item. Used to
 * inject user-chosen values (R2 bucket name, D1 database name, send-email
 * destination) into an item's otherwise-static manifest before it's written.
 */
const setBindingField = (
    manifest: RegistryManifest,
    section: string,
    match: { key: string; value: string },
    field: string,
    fieldValue: string,
): RegistryManifest => {
    if (!manifest.bindings) {
        return manifest;
    }

    return {
        ...manifest,
        bindings: manifest.bindings.map((binding) => {
            if (binding.path[0] !== section || !Array.isArray(binding.value)) {
                return binding;
            }

            // `RegistryBinding.value` is `unknown`; `Array.isArray` widens it to
            // `any[]`, so re-narrow to `unknown[]` before touching the entries.
            const entries = binding.value as unknown[];

            return {
                ...binding,
                value: entries.map((entry) =>
                    typeof entry === "object" && entry !== null && (entry as Record<string, unknown>)[match.key] === match.value
                        ? { ...entry, [field]: fieldValue }
                        : entry,
                ),
            };
        }),
    };
};

export type {
    AddCommandOptions,
    AddCommandResult,
    EntrypointReexport,
    ReconcileOptions,
    ReconcileOutcome,
    RegistryBinding,
    RegistryCommandData,
    RegistryEnvVariable,
    RegistryFile,
    RegistryManifest,
    RegistryPlanItem,
    ResolvedItem,
};
export { emptyResult, setBindingField };
