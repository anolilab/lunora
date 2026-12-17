/**
 * Remote-binding dev support (`LUNORA_REMOTE=1`).
 *
 * When `lunora dev` runs with `LUNORA_REMOTE` set, the local worker should hit
 * the project's **deployed** D1/KV/R2 instead of empty local-only resources —
 * so you debug against real data. wrangler 4 ships this natively: a binding
 * tagged `"remote": true` in the config is proxied to the deployed resource
 * during `wrangler dev`, keeping local iteration speed and breakpoint
 * debugging. We therefore lean entirely on the platform's remote-binding mode
 * rather than hand-rolling HTTP proxy shims (the approach VOID-TEARDOWN §4.5
 * sketches predates wrangler's native support).
 *
 * Two halves live here, both pure/file-system-local and unit-testable.
 *
 * {@link planRemoteBindings} is the decision layer: given a parsed wrangler
 * config it reports which binding entries are eligible for remote mode. The
 * stateless storage + service bindings whose wrangler schema accepts
 * `"remote": true` qualify (D1, KV, R2, Vectorize, Queue producers, Services,
 * AI, AI Search); Durable Objects are never remoted, because a Lunora shard's
 * authoritative state is its DO SQLite and CF has no remote-DO mode — shards run
 * locally while their data deps point at production (the PLAN5 §5.3 boundary).
 *
 * {@link materializeDevWranglerConfig} writes a sibling temp config with
 * `"remote": true` injected onto each eligible binding, comment-preservingly, so
 * `lunora dev` can point `wrangler dev --config` at it without ever mutating the
 * user's checked-in `wrangler.jsonc`. It returns a `cleanup` disposer so the caller
 * can remove the file when dev exits.
 */
import { existsSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

import { parse as parseJsonc } from "jsonc-parser";

import { applyModify } from "../jsonc-edit";
import { hasCloudflareCredentials } from "./credentials";
import type { WithheldBinding } from "./dev-config";
import { noopCleanup, withheldBindings, writeDevConfig } from "./dev-config";
import { readManifest } from "./lunora-manifest";
import { mirrorResourceBindings, readOwnedDevResources } from "./reconcile-dev-resources";
import { DEV_CONFIG, ownedDevConfigServiceBindings, ownedServiceBindings } from "./reconcile-services";
import { findWranglerFile, readWranglerJsonc } from "./wrangler-path";

/**
 * The wrangler config sections Lunora can safely flip to remote mode in dev,
 * each with the human label used in logs and the structural `shape` the entry
 * lives in.
 *
 * `"array"` is a top-level array of binding objects (`d1_databases`,
 * `kv_namespaces`, `r2_buckets`, `vectorize`, `services`). `"producers"` is
 * `queues.producers[]` — consumers are NOT remoted (their schema has no `remote`
 * field) and the edit path is two levels deep. `"object"` is a single binding
 * object, not an array (`ai`), whose edit path targets the section key directly.
 *
 * Every kind here was confirmed against `wrangler/config-schema.json`: the
 * entry's schema declares a `remote` property. Deliberately omits
 * `durable_objects` (no CF remote-DO mode; shards stay local) and sections whose
 * schema has no `remote` field (`hyperdrive`, `analytics_engine_datasets`,
 * `secrets_store_secrets`, queue consumers, …). Widening further is a one-line
 * table edit.
 */
const REMOTE_ELIGIBLE_KEYS = {
    ai: { label: "AI", shape: "object" },
    // Both AI Search sections are remote in plain `wrangler dev` already (wrangler
    // rates them "never has a local simulator"); tagging them here only silences
    // its "may incur usage charges" warning under `LUNORA_REMOTE`.
    ai_search: { label: "AI Search", shape: "array" },
    ai_search_namespaces: { label: "AI Search namespace", shape: "array" },
    // Analytics SQL is likewise remote-only in plain `wrangler dev` (never a local
    // simulator, wrangler >= 4.145.0); tagging it only silences the usage warning.
    analytics: { label: "Analytics SQL", shape: "object" },
    d1_databases: { label: "D1", shape: "array" },
    kv_namespaces: { label: "KV", shape: "array" },
    queues: { label: "Queue", shape: "producers" },
    r2_buckets: { label: "R2", shape: "array" },
    services: { label: "Service", shape: "array" },
    vectorize: { label: "Vectorize", shape: "array" },
} as const;

type RemoteEligibleKey = keyof typeof REMOTE_ELIGIBLE_KEYS;

/**
 * The eligible sections of one structural `shape` — a mapped key type over the
 * table, so a section narrowed by {@link hasShape} indexes
 * {@link RemoteWranglerShape} at its real type, without a cast.
 */
type RemoteSectionOfShape<Shape> = {
    [Key in RemoteEligibleKey]: (typeof REMOTE_ELIGIBLE_KEYS)[Key]["shape"] extends Shape ? Key : never;
}[RemoteEligibleKey];

const REMOTE_ELIGIBLE_KEY_LIST = Object.keys(REMOTE_ELIGIBLE_KEYS) as RemoteEligibleKey[];

/** One binding object as it appears in any eligible section. */
interface BindingEntry {
    binding?: string;
    id?: unknown;
    remote?: boolean;
}

/** One binding entry we mark remote, with enough provenance to log + edit it. */
interface RemoteBindingPlan {
    /** The binding name as declared in the config (e.g. `"DB"`, `"FILES"`). */
    binding: string;
    /** Short kind label for logging (`"D1"`, `"KV"`, `"R2"`, `"Vectorize"`, …). */
    kind: string;

    /**
     * The jsonc edit path within {@link RemoteBindingPlan.section}, relative to
     * the section key: `[index]` for an `"array"` section, `["producers", index]`
     * for a queue producer, or `[]` for the single-object `ai` section. The
     * materializer prepends the section key and appends `"remote"`.
     */
    path: ReadonlyArray<number | string>;
    /** The wrangler config key the entry lives under. */
    section: RemoteEligibleKey;
}

/** The structural slice of a wrangler config the remote planner reads. */
interface RemoteWranglerShape {
    ai?: BindingEntry | null;
    ai_search?: ReadonlyArray<BindingEntry | null | undefined>;
    ai_search_namespaces?: ReadonlyArray<BindingEntry | null | undefined>;
    analytics?: BindingEntry | null;
    artifacts?: ReadonlyArray<BindingEntry | null | undefined>;
    d1_databases?: ReadonlyArray<BindingEntry | null | undefined>;
    kv_namespaces?: ReadonlyArray<BindingEntry | null | undefined>;
    queues?: { producers?: ReadonlyArray<BindingEntry | null | undefined> } | null;
    r2_buckets?: ReadonlyArray<BindingEntry | null | undefined>;
    services?: ReadonlyArray<BindingEntry | null | undefined>;
    vectorize?: ReadonlyArray<BindingEntry | null | undefined>;
}

/** Derive the log/plan name for an entry: its declared `binding`, else a positional fallback. */
const entryName = (entry: BindingEntry, fallback: string): string => (typeof entry.binding === "string" ? entry.binding : fallback);

/**
 * Collect remote plans from an array of binding entries, each plan's edit path
 * being `[...pathPrefix, index]`. Used for the flat `"array"` sections (empty
 * prefix) and for `queues.producers` (prefix `["producers"]`).
 */
const planArrayEntries = (
    section: RemoteEligibleKey,
    entries: ReadonlyArray<BindingEntry | null | undefined>,
    kind: string,
    pathPrefix: ReadonlyArray<number | string>,
): RemoteBindingPlan[] => {
    const plans: RemoteBindingPlan[] = [];

    for (const [index, entry] of entries.entries()) {
        if (entry === null || entry === undefined) {
            continue;
        }

        // An id-less KV namespace is one wrangler has not created yet: there is no deployed one to proxy to.
        if (section === "kv_namespaces" && (typeof entry.id !== "string" || entry.id === "")) {
            continue;
        }

        plans.push({ binding: entryName(entry, `#${String(index)}`), kind, path: [...pathPrefix, index], section });
    }

    return plans;
};

/** Narrow `section` to the eligible sections of `shape`. */
const hasShape = <Shape extends (typeof REMOTE_ELIGIBLE_KEYS)[RemoteEligibleKey]["shape"]>(
    section: RemoteEligibleKey,
    shape: Shape,
): section is RemoteSectionOfShape<Shape> => REMOTE_ELIGIBLE_KEYS[section].shape === shape;

/** Plans for one eligible section, dispatched on its declared structural shape. */
const planSection = (section: RemoteEligibleKey, parsed: RemoteWranglerShape): RemoteBindingPlan[] => {
    const { label } = REMOTE_ELIGIBLE_KEYS[section];

    if (hasShape(section, "array")) {
        return planArrayEntries(section, parsed[section] ?? [], label, []);
    }

    if (hasShape(section, "object")) {
        // Single-object section (`ai`, `analytics`): one binding, edit path is the section key itself.
        const entry = parsed[section];

        return entry === null || entry === undefined ? [] : [{ binding: entryName(entry, section), kind: label, path: [], section }];
    }

    return planArrayEntries(section, parsed.queues?.producers ?? [], label, ["producers"]);
};

/**
 * Inspect a parsed wrangler config and list every eligible binding that should
 * be flipped to remote mode. Pure — no file-system access, no mutation. An
 * entry already carrying `"remote": true` is still reported (so logging is
 * complete) but the materializer's edit is a harmless no-op for it.
 */
const planRemoteBindings = (parsed: RemoteWranglerShape): RemoteBindingPlan[] => REMOTE_ELIGIBLE_KEY_LIST.flatMap((section) => planSection(section, parsed));

/**
 * Inject `"remote": true` onto each planned binding in the config `text`,
 * comment-preservingly via jsonc edits. Pure string→string; the edits target
 * disjoint entries so applying them sequentially is safe. The edit path is
 * `[section, ...plan.path, "remote"]`, which resolves to the array element, the
 * `queues.producers[i]` entry, or the single `ai` object as the plan demands.
 */
const injectRemoteFlags = (text: string, plans: ReadonlyArray<RemoteBindingPlan>): string => {
    let next = text;

    for (const plan of plans) {
        next = applyModify(next, [plan.section, ...plan.path, "remote"], true);
    }

    return next;
};

interface MaterializeDevOptions {
    /**
     * The deployed environment the session reads (`lunora dev --remote-data <env>`). When the config declares
     * `env.<environment>`, its bindings and vars are the ones edited, and the result names it for `wrangler dev --env`:
     * the top-level ones may be another deployment's resources entirely.
     */
    environment?: string;
    /** Whether wrangler can authenticate; defaults to a probe of `projectRoot`. */
    hasCredentials?: () => boolean;
    projectRoot: string;
    /** Proxy the eligible bindings to the deployed resources (`--remote` / `LUNORA_REMOTE`). Off, only the logged-out `ai` withholding applies. */
    remote: boolean;

    /**
     * The deployment config whose D1 / KV / R2 bindings, in the selected environment, the copy runs with in place of
     * the ones reconcile mirrored from its top level (the framework-worker sidecar's): those may be another
     * deployment's resources. Throws when a hand-written binding of the copy names another resource.
     */
    resourcesFrom?: string;
    /** Worker `vars` the session adds (`lunora dev --remote-data`); set, a temp config is always written to carry them. */
    vars?: Readonly<Record<string, string>>;
    /** The config to copy, when the worker runs another file than `projectRoot`'s `wrangler.jsonc` (the framework-worker sidecar's). */
    wranglerPath?: string;
}

interface MaterializeDevResult {
    /** Removes the temp config. Always safe to call: idempotent, and a no-op when nothing was written. */
    cleanup: () => void;
    /** The temp config to pass to `wrangler dev --config`, or `undefined` to run the user's file unchanged. */
    configPath?: string;
    /** The wrangler environment whose bindings were used, to pass as `wrangler dev --env`; unset for the top level. */
    environment?: string;
    /** Why remote mode produced no temp config, for the dev log. Only set when nothing was written. */
    reason?: string;
    /** The bindings flipped to remote, for the dev banner. */
    remoteBindings: RemoteBindingPlan[];
    /** The `ai` binding name left out for lack of Cloudflare credentials, for the dev warning. */
    withheld: WithheldBinding[];
}

/** A dev session's remote-binding decision, as `lunora dev` and `vite dev` both act on it. */
interface RemotePlan {
    /** The bindings flipped to remote, as `NAME (kind)` labels for the banner. */
    bindings: string[];
    /** Removes the temp config. Idempotent, and a no-op when nothing was written; every shutdown path calls it. */
    cleanup: () => void;
    /** The temp config the worker runs with, or `undefined` to run the user's file unchanged. */
    configPath?: string;
    /** Whether remote mode was requested. */
    enabled: boolean;
    /** The wrangler environment the session runs (`wrangler dev --env`); unset for the top level. */
    environment?: string;
    /** Why remote mode didn't take effect despite being requested, for logging. */
    reason?: string;
    /** Remote-only bindings (`ai`, `artifacts`) left out for lack of Cloudflare credentials, for the dev warning. */
    withheld: WithheldBinding[];
}

/**
 * The {@link RemotePlan} a materialization amounts to, with `enabled` saying
 * whether remote mode was asked for. The one place the `NAME (kind)` banner
 * labels are spelled, so `lunora dev` and `vite dev` print the same list.
 */
const toRemotePlan = (result: MaterializeDevResult, enabled: boolean): RemotePlan => {
    return {
        bindings: result.remoteBindings.map((binding) => `${binding.binding} (${binding.kind})`),
        cleanup: result.cleanup,
        configPath: result.configPath,
        enabled,
        ...(result.environment === undefined ? {} : { environment: result.environment }),
        reason: result.reason,
        withheld: result.withheld,
    };
};

/**
 * The part of the config a session edits and runs: `env.<environment>` when the config declares it, else the top
 * level. Bindings and vars do not inherit into a wrangler environment, so a declared one stands alone.
 */
const selectEnvironment = (
    root: RemoteWranglerShape & { env?: Record<string, RemoteWranglerShape | null | undefined> },
    name: string | undefined,
): { environment?: string; parsed: RemoteWranglerShape; scope: string[] } => {
    const block = name === undefined ? undefined : root.env?.[name];

    return block && name !== undefined ? { environment: name, parsed: block, scope: ["env", name] } : { parsed: root, scope: [] };
};

/**
 * The copy's `text` and the parse of its `scope` with the D1 / KV / R2 sections taken from the selected scope of the
 * deployment config at `path`, or `undefined` when they already match. Refuses a hand-written entry that names another
 * resource than the deployment's binding of that name: remoted, it would reach a resource the deployed worker does not use.
 */
const deploymentResources = (
    path: string,
    options: Pick<MaterializeDevOptions, "environment" | "projectRoot">,
    text: string,
    parsed: RemoteWranglerShape,
    scope: ReadonlyArray<string>,
): { parsed: RemoteWranglerShape; text: string } | undefined => {
    const source = existsSync(path)
        ? readWranglerJsonc<RemoteWranglerShape & { env?: Record<string, RemoteWranglerShape | null | undefined> }>(path).parsed
        : undefined;

    if (source === undefined) {
        throw new Error(`${path} could not be read for the D1 / KV / R2 bindings the dev session's actions use`);
    }

    const selected = selectEnvironment(source, options.environment);
    // The recorded ownership covers the copy's top level only; every entry of an env block of it is hand-written.
    const owned = scope.length === 0 ? readOwnedDevResources(readManifest(options.projectRoot)) : {};
    const merged = mirrorResourceBindings(text, parsed, selected.parsed, owned, scope);

    if (merged.conflicts.length > 0) {
        throw new Error(
            `the dev config binds ${merged.conflicts.join(", ")} by hand to another resource than ${selected.environment === undefined ? "the top level" : `env.${selected.environment}`} of ${basename(path)}, so the session would reach a resource the deployed worker does not use; make the entry match or remove it`,
        );
    }

    if (merged.text === text) {
        return undefined;
    }

    const root = parseJsonc(merged.text, [], { allowTrailingComma: true }) as RemoteWranglerShape & { env?: Record<string, RemoteWranglerShape> };

    return { parsed: selectEnvironment(root, scope.length === 0 ? undefined : options.environment).parsed, text: merged.text };
};

/**
 * The service bindings Lunora wrote into `scope` of the config at `wranglerPath`. The sidecar's config records its
 * ownership apart from `wrangler.jsonc`'s, and only for its top level: an env block of it is hand-written.
 */
const localServiceBindings = (wranglerPath: string, projectRoot: string, scope: ReadonlyArray<string>): ReadonlySet<string> => {
    const manifest = readManifest(projectRoot);

    if (resolve(wranglerPath) !== resolve(projectRoot, DEV_CONFIG)) {
        return ownedServiceBindings(manifest, scope);
    }

    return scope.length === 0 ? ownedDevConfigServiceBindings(manifest) : new Set();
};

/**
 * Write the temp wrangler config a dev session runs with: the user's file with any
 * eligible bindings flipped to `"remote": true` (when `remote` is set), and the
 * `ai` binding removed when the session has no Cloudflare login. See `dev-config.ts`
 * for why the `ai` removal exists.
 *
 * The temp file sits beside the source `wrangler.jsonc`, not in an OS temp dir,
 * because wrangler resolves a config's relative `main`/`assets`/`migrations_dir`
 * paths against the config file's own directory. Returns no `configPath` when there
 * is nothing to change, so the caller runs the user's file unchanged.
 */
const materializeDevWranglerConfig = (options: MaterializeDevOptions): MaterializeDevResult => {
    const unchanged = (reason?: string): MaterializeDevResult => {
        return { cleanup: noopCleanup, reason, remoteBindings: [], withheld: [] };
    };
    const wranglerPath = options.wranglerPath ?? findWranglerFile(options.projectRoot);

    if (wranglerPath === undefined || !existsSync(wranglerPath)) {
        return unchanged(`${wranglerPath ?? "wrangler.jsonc"} not found`);
    }

    const { parsed: root, text } = readWranglerJsonc<RemoteWranglerShape & { env?: Record<string, RemoteWranglerShape | null | undefined> }>(wranglerPath);

    if (root === undefined) {
        return unchanged(`failed to parse ${wranglerPath} as JSONC`);
    }

    const { environment, parsed, scope } = selectEnvironment(root, options.environment);
    // An env block of the copy is checked too: remoted as written, a mismatched entry would read another deployment's data.
    const resources = options.resourcesFrom === undefined ? undefined : deploymentResources(options.resourcesFrom, options, text, parsed, scope);

    // A Lunora-owned service binding (plan 457) runs locally beside the app in the
    // same dev session, so remoting it would call the deployed Worker instead.
    const localServices = localServiceBindings(wranglerPath, options.projectRoot, scope);
    const plans = options.remote
        ? planRemoteBindings(resources?.parsed ?? parsed).filter((plan) => plan.section !== "services" || !localServices.has(plan.binding))
        : [];
    const withheld = withheldBindings(parsed, options.hasCredentials ?? (() => hasCloudflareCredentials({ projectRoot: options.projectRoot })));
    const remoteBindings = withheld.some(({ kind }) => kind === "ai") ? plans.filter((plan) => plan.section !== "ai") : plans;

    const variables = Object.entries(options.vars ?? {});

    if (remoteBindings.length === 0 && withheld.length === 0 && variables.length === 0 && resources === undefined) {
        return { ...unchanged(options.remote ? "no remote-eligible bindings to proxy" : undefined), ...(environment === undefined ? {} : { environment }) };
    }

    let contents = resources?.text ?? text;

    for (const { kind } of withheld) {
        contents = applyModify(contents, [...scope, kind], undefined);
    }

    for (const plan of remoteBindings) {
        contents = applyModify(contents, [...scope, plan.section, ...plan.path, "remote"], true);
    }

    for (const [key, value] of variables) {
        contents = applyModify(contents, [...scope, "vars", key], value);
    }

    // Beside the copied file: wrangler resolves the config's relative `main`/`assets` paths against its directory.
    const written = writeDevConfig(dirname(wranglerPath), "dev", contents, options.projectRoot);

    return { cleanup: written.cleanup, configPath: written.configPath, environment, remoteBindings, withheld };
};

/**
 * Parse a `LUNORA_REMOTE` env value into the on/off decision. Truthy when set to
 * `"1"` or `"true"` (case-insensitive); anything else — unset, `"0"`, `"false"`,
 * empty — is off. Mirrors the `"1" | "true"` convention used across the runtime.
 */
const isRemoteEnvEnabled = (value: string | undefined): boolean => {
    if (value === undefined) {
        return false;
    }

    const normalized = value.trim().toLowerCase();

    return normalized === "1" || normalized === "true";
};

/** The three inputs that can switch remote-binding dev on, in precedence order. */
interface RemoteEnableInputs {
    /**
     * The `remote` preference from `lunora.config.*` (the lowest-priority signal).
     * `undefined` means "no project preference"; an explicit `false` here loses
     * to neither the flag nor the env when those are absent — it just stays off.
     */
    configPreference?: boolean;
    /** The raw `LUNORA_REMOTE` env value (parsed with {@link isRemoteEnvEnabled}). */
    envValue?: string;
    /** The explicit `--remote` CLI flag — `true` when passed, `undefined`/`false` otherwise. */
    flag?: boolean;
}

/**
 * Resolve whether remote-binding dev is on, with a clear precedence:
 *
 * 1. an explicit `--remote` flag (highest — a deliberate per-invocation choice),
 * 2. then `LUNORA_REMOTE` in the environment,
 * 3. then the `remote` key in `lunora.config.*` (lowest — a project default).
 *
 * The flag and env are one-directional (they can only turn remote *on*); only
 * the config preference carries a meaningful `false`, and it applies solely when
 * neither stronger signal is present. So a project that sets `"remote": false`
 * is still overridable per-run by `--remote` or `LUNORA_REMOTE=1`.
 */
const resolveRemoteEnabled = (inputs: RemoteEnableInputs): boolean => {
    if (inputs.flag === true) {
        return true;
    }

    if (isRemoteEnvEnabled(inputs.envValue)) {
        return true;
    }

    return inputs.configPreference ?? false;
};

export type { MaterializeDevOptions, MaterializeDevResult, RemoteBindingPlan, RemoteEnableInputs, RemotePlan, RemoteWranglerShape };
export { injectRemoteFlags, isRemoteEnvEnabled, materializeDevWranglerConfig, planRemoteBindings, REMOTE_ELIGIBLE_KEYS, resolveRemoteEnabled, toRemotePlan };
