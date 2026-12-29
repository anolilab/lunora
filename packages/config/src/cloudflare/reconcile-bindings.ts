/**
 * Write the bindings implied by `inferLunoraBindings` into the project's
 * `wrangler.jsonc`, idempotently and comment-preservingly.
 *
 * Mirrors `reconcileWranglerCrons`: structural edits via `jsonc-parser`'s
 * `modify` / `applyEdits` so user comments and formatting survive. Idempotent
 * by design — a binding already present (matched by name) is never duplicated,
 * so it is safe to run on every dev-server start and before every deploy.
 *
 * Scope: the Durable Object bindings the worker entry exports (plus their
 * `migrations[].new_sqlite_classes` entries) and the `DB` D1 binding for
 * `.global()` schemas. Capabilities that can't be provisioned safely — R2
 * (user-defined bucket name), or auth/scheduler used without the matching DO
 * exported — are returned as warnings rather than written, since a binding
 * referencing an unexported class would make `wrangler deploy` fail.
 */
import { createRequire } from "node:module";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

import type { DefaultScheduledContainerIR, DurableObjectScheduledContainerIR } from "@lunora/codegen";
import { containerBuildTag } from "@lunora/container";
import { readJsonSync } from "@visulima/fs";
import { findNodeAtLocation, parseTree } from "jsonc-parser";

import celldBindingId from "../celld/celld-binding-id";
import type { ExportedClasses, InferredAgent, InferredBindings, InferredContainer, InferredWorkflow } from "../infer-bindings";
import { applyModify } from "../jsonc-edit";
import { globalDatabaseBinding } from "../schema-info";
import type { DurableObjectSpec, GeneratedClassModule } from "../worker-entry";
import bindingNameOwner from "./binding-name-owner";
import type { Manifest } from "./lunora-manifest";
import { readManifest } from "./lunora-manifest";
import { d1PlaceholderId, HYPERDRIVE_PLACEHOLDER_ID } from "./placeholder-ids";
import { reconcileAssetRouting } from "./reconcile-assets";
import { planDevConfigResources, readOwnedDevResources, recordOwnedDevResources } from "./reconcile-dev-resources";
import type { OwnedTuning } from "./reconcile-queues";
import { readOwnedTuning, reconcileEnvQueues, reconcileQueues, recordOwnedTuning } from "./reconcile-queues";
import type { DevConfigServicesPlan, OwnedServices } from "./reconcile-services";
import { DEV_CONFIG, planDevConfigServices, readOwnedServices, reconcileServices, recordOwnedServices } from "./reconcile-services";
import collectWarnings from "./reconcile-warnings";
import { spaStaticPaths } from "./spa-assets";
import { studioAssetsPlan } from "./studio-assets";
import { objectBindingEntries, stringEntries } from "./validate-bindings";
import { scanAppChains } from "./worker-entry-checks";
import { settingLeaf, WORKFLOW_SETTING_KEYS, WORKFLOW_SETTINGS, workflowSettingsFor } from "./workflow-settings";
import { DEFAULT_OBSERVABILITY } from "./wrangler-config";
import { findWranglerFile, readWranglerJsonc } from "./wrangler-path";
import type { MigrationEntry, OwnershipRecord, ReconcileStep, WranglerShape } from "./wrangler-shape";

/**
 * A container/workflow that is declared (so codegen emits its class) but the
 * worker entry never re-exports — the one wiring step the generators can't always
 * do for the developer. wrangler rejects a `class_name` the deployed worker
 * doesn't export, so a deploy fails late on this; surfacing it as structured data
 * lets the Vite plugin raise it in the dev error overlay (not just the console)
 * the moment the gap appears. The human-readable form is also folded into
 * {@link ReconcileBindingsResult.warnings}.
 */
interface ExportGap {
    /** Generated class wrangler needs exported, e.g. `OrderPipelineWorkflow`. */
    className: string;
    /** The `lunora/{agents,containers,workflows}.ts` export name, e.g. `orderPipeline`. */
    exportName: string;
    /** Which declaration is unexported. */
    kind: "agent" | "container" | "workflow";
    /** The `_generated/{module}` to re-export from, e.g. `workflows`. */
    module: GeneratedClassModule;
}

interface ReconcileBindingsResult {
    /** Short labels for each binding written (e.g. `"SCHEDULER/SchedulerDO"`). */
    added: string[];
    /** `true` when `wrangler.jsonc` was rewritten. */
    changed: boolean;

    /** What was written to the SvelteKit / Nuxt dev sidecar's own config, when anything was. */
    devConfig?: { added: string[]; path: string; updated: string[] };

    /**
     * Declared containers/workflows the worker entry doesn't re-export — the
     * structured form of the corresponding `warnings` entries, for the dev error
     * overlay. Empty when every declaration is wired.
     */
    exportGaps: ExportGap[];

    /** Reason reconciliation was skipped, for logging. */
    reason?: string;

    /**
     * Short labels for each EXISTING entry whose settings were brought in line
     * with its declaration (e.g. `"queues.consumers/receipt-queue (max_retries)"`).
     * Kept apart from `added` so a retune is not logged as a new binding.
     */
    updated: string[];
    /** Non-fatal hints for capabilities that cannot be auto-provisioned. */
    warnings: string[];

    /** Resolved wrangler path, or `undefined` when none was found. */
    wranglerPath?: string;
}

/**
 * What a {@link planWranglerBindings} pass would change, before anything is
 * written. `edit` is absent when there is no readable wrangler config to edit.
 */
interface WranglerBindingsPlan extends Omit<ReconcileBindingsResult, "changed" | "devConfig"> {
    /** The dev sidecar's planned config, when it has one to plan. */
    devConfig?: DevConfigServicesPlan;

    edit?: {
        /** The Studio assets directory the planned config points at, relative to `wrangler.jsonc`; created on apply. */
        assetsDirectory?: string;
        manifest: Manifest | undefined;
        original: string;
        /** The ownership each step claims, written once the config is. */
        records: OwnershipRecord[];
        text: string;
    };
}

/**
 * The declared-but-not-re-exported containers and workflows, as structured
 * {@link ExportGap}s. The same gaps `collectWarnings` renders into prose — kept
 * here as data so the Vite plugin can raise them in the error overlay with a
 * precise remediation, rather than re-parsing the warning strings.
 *
 * Exported because reconciliation is not the only caller that needs the answer:
 * `lunora codegen` and `lunora doctor` both want the gaps WITHOUT rewriting
 * `wrangler.jsonc`, which is the rest of what `reconcileWranglerBindings` (`apply-bindings.ts`)
 * does. Deriving them again from `inferred.{containers,workflows,agents}` at each
 * call site is how one kind ends up silently uncovered.
 */
const collectExportGaps = (inferred: ExportedClasses): ExportGap[] => {
    const kinds: ReadonlyArray<[ExportGap["kind"], ExportGap["module"], ReadonlyArray<{ className: string; exported: boolean; exportName: string }>]> = [
        ["container", "containers", inferred.containers],
        ["workflow", "workflows", inferred.workflows],
        ["agent", "agents", inferred.agents],
    ];

    return kinds.flatMap(([kind, module, declarations]) =>
        declarations
            .filter((declaration) => !declaration.exported)
            .map(({ className, exportName }) => {
                return { className, exportName, kind, module };
            }),
    );
};

/** Compute the lowest free `vN` `migrations` tag (`v1`, `v2`, …). */
const nextMigrationTag = (migrations: ReadonlyArray<MigrationEntry | null | undefined>): string => {
    const used = new Set(objectBindingEntries(migrations).map((migration) => migration.tag));
    let index = 1;

    while (used.has(`v${String(index)}`)) {
        index += 1;
    }

    return `v${String(index)}`;
};

/**
 * The Durable Object classes the `migrations` list already declares, replayed
 * in order exactly the way wrangler's own `getDeclaredDOClassNames` does:
 * `deleted_classes` removes, `renamed_classes` moves `from` → `to`, and the two
 * `new_*` lists add.
 *
 * Counting only the `new_*` lists made a class introduced by a rename look
 * unregistered, so reconcile appended a second `new_sqlite_classes` entry for
 * it — which wrangler then refuses ("Cannot apply new_sqlite_classes migration
 * to existing class X"), permanently, because the append is written to the
 * committed config with no rollback on the dev / prepare paths.
 */
const declaredClassNames = (migrations: ReadonlyArray<MigrationEntry | null | undefined>): Set<string> => {
    const declared = new Set<string>();

    // Normalised the same way (and with the same helpers) as the validator's
    // `foldMigrationClassKinds`, which folds this identical hand-edited list:
    // a bare walk threw a raw `TypeError` on a `null` record or rename entry,
    // and a non-array `"new_classes": "ShardDO"` folded in one CHARACTER per
    // iteration instead of the class name.
    for (const migration of objectBindingEntries(migrations)) {
        for (const className of stringEntries(migration.deleted_classes)) {
            declared.delete(className);
        }

        for (const { from, to } of objectBindingEntries(migration.renamed_classes)) {
            if (from !== undefined) {
                declared.delete(from);
            }

            if (to !== undefined) {
                declared.add(to);
            }
        }

        for (const className of [...stringEntries(migration.new_classes), ...stringEntries(migration.new_sqlite_classes)]) {
            declared.add(className);
        }
    }

    return declared;
};

/** Add any missing Durable Object bindings + their migration classes. Pure. */
const reconcileDurableObjects = (text: string, parsed: WranglerShape, required: ReadonlyArray<DurableObjectSpec>): ReconcileStep => {
    const existingBindings = parsed.durable_objects?.bindings ?? [];
    const existingNames = new Set(existingBindings.map((binding) => binding.name));
    const missing = required.filter((object) => !existingNames.has(object.binding));

    let nextText = text;
    const added: string[] = [];

    if (missing.length > 0) {
        const nextBindings = [
            ...existingBindings,
            ...missing.map((object) => {
                return { class_name: object.className, name: object.binding };
            }),
        ];

        nextText = applyModify(nextText, ["durable_objects", "bindings"], nextBindings);
        added.push(...missing.map((object) => `${object.binding}/${object.className}`));
    }

    const migrations = parsed.migrations ?? [];
    const missingClasses = required.map((object) => object.className).filter((className) => !declaredClassNames(migrations).has(className));

    if (missingClasses.length > 0) {
        const nextMigrations = [...migrations, { new_sqlite_classes: missingClasses, tag: nextMigrationTag(migrations) }];

        nextText = applyModify(nextText, ["migrations"], nextMigrations);
    }

    return { added, text: nextText };
};

/**
 * Whether reconcile may add the KV and Hyperdrive bindings: their resources are created by
 * wrangler and `lunora deploy`, which only a Cloudflare target runs. An omitted target is
 * the default, Cloudflare.
 */
const createsCloudflareResources = (target: string | undefined): boolean => target === undefined || target === "cloudflare";

/** The placeholder-id advisory for a DB binding reconcile just wrote. Cloudflare only: celld projects the placeholder onto the database name. */
const placeholderWarnings = (added: ReadonlyArray<string>, target: string | undefined): string[] =>
    createsCloudflareResources(target)
        ? added
              .filter((label) => label.endsWith(" (D1)"))
              .map((label) => label.slice(0, -" (D1)".length))
              .map(
                  (binding) =>
                      `wrote a ${binding} binding with a placeholder database_id ("${d1PlaceholderId(binding)}") — set LUNORA_D1_ID_${binding.replaceAll(/[^A-Za-z0-9]/gu, "_").toUpperCase()} to the database's id, or run \`wrangler d1 create <name>\` and replace it, before deploying.`,
              )
        : [];

/**
 * Add the `DB` D1 binding for `.global()` schemas, if absent. Pure. Every target
 * writes the placeholder `wrangler d1 create` replaces: the file outlives the target,
 * and a later switch to Cloudflare must find a placeholder, not a fake id. celld
 * derives the database's identity from the placeholder when it projects the config.
 */
const reconcileD1 = (text: string, parsed: WranglerShape, namedDatabases: ReadonlyArray<string>): ReconcileStep => {
    const d1Bindings = parsed.d1_databases ?? [];
    const projectName = typeof parsed.name === "string" && parsed.name.length > 0 ? parsed.name : "lunora";
    // The default database's `DB`, then one `DB_<NAME>` per named database. A binding already there is left alone, so a
    // project that points it at a real database keeps it; each one gets a placeholder id the deploy step replaces.
    const missing = [
        { binding: "DB", database_name: projectName },
        ...namedDatabases.map((database) => {
            return { binding: globalDatabaseBinding(database), database_name: `${projectName}-${database}` };
        }),
    ].filter((entry) => !d1Bindings.some((binding) => binding.binding === entry.binding));
    // Another section holding the name makes wrangler reject the config, so the binding is not written over it.
    const owners = new Map(missing.map((entry) => [entry.binding, bindingNameOwner(parsed, entry.binding)]));
    const wanted = missing.filter((entry) => owners.get(entry.binding) === undefined);
    const warnings = missing
        .filter((entry) => owners.get(entry.binding) !== undefined)
        .map(
            (entry) =>
                `not adding the ${entry.binding} (D1) binding — the name is already bound by \`${String(owners.get(entry.binding))}\` in wrangler.jsonc. Rename that binding.`,
        );

    if (wanted.length === 0) {
        return { added: [], text, ...(warnings.length === 0 ? {} : { warnings }) };
    }

    const nextD1 = [
        ...d1Bindings,
        ...wanted.map((entry) => {
            return { ...entry, database_id: d1PlaceholderId(entry.binding) };
        }),
    ];

    return {
        added: wanted.map((entry) => `${entry.binding} (D1)`),
        text: applyModify(text, ["d1_databases"], nextD1),
        ...(warnings.length === 0 ? {} : { warnings }),
    };
};

/**
 * The self-describing single-`{ binding }` sections reconcile auto-writes:
 * wrangler key → the binding name it writes and the label it reports. They share
 * one shape — the binding name is the whole config, with no remote id to mint —
 * so {@link reconcileSelfDescribing} covers all of them, and its key type is
 * this table's keys.
 */
const SELF_DESCRIBING_BINDINGS = {
    ai: { binding: "AI", label: "AI (Workers AI)" },
    analytics: { binding: "ANALYTICS_SQL", label: "ANALYTICS_SQL (Analytics SQL)" },
    browser: { binding: "BROWSER", label: "BROWSER (Browser Rendering)" },
    images: { binding: "IMAGES", label: "IMAGES (Cloudflare Images)" },
} as const satisfies Partial<Record<keyof WranglerShape, { binding: string; label: string }>>;

/**
 * Whether reconcile should write the `analytics` binding: `ctx.analyticsSql` is
 * read and the project does NOT chain `.analyticsSql(...)` onto `defineApp()`.
 * The chain is a parsed call anywhere in the project ({@link scanAppChains}), so
 * a comment or string naming it does not count. With the override,
 * `ctx.analyticsSql` reads whatever it returns (typically the REST transport),
 * so the binding would be dead config. A project with no readable `defineApp()`
 * composition reads as not overridden: the binding is then what
 * `ctx.analyticsSql` reads by default.
 */
const wantsAnalyticsSqlBinding = (inferred: InferredBindings, projectRoot: string): boolean =>
    inferred.usesAnalyticsSql && scanAppChains(projectRoot, new Set(["analyticsSql"]))?.chained.has("analyticsSql") !== true;

/**
 * Add one {@link SELF_DESCRIBING_BINDINGS} section if absent, written safely
 * like `DB`. Idempotent on `parsed[key].binding`. Pure.
 */
const reconcileSelfDescribing = (text: string, parsed: WranglerShape, key: keyof typeof SELF_DESCRIBING_BINDINGS): ReconcileStep => {
    const { binding, label } = SELF_DESCRIBING_BINDINGS[key];
    const current = parsed[key]?.binding;

    if (typeof current === "string" && current.length > 0) {
        return { added: [], text };
    }

    // Another section holding the name makes wrangler reject the config, so the binding is not written over it.
    const owner = bindingNameOwner(parsed, binding);

    if (owner !== undefined) {
        return {
            added: [],
            text,
            warnings: [
                `${key}: not adding the ${label} binding — the name "${binding}" is already bound by \`${owner}\` in wrangler.jsonc. Rename that binding, then set ${key}.binding by hand.`,
            ],
        };
    }

    return { added: [label], text: applyModify(text, [key], { binding }) };
};

/** The warning for a binding reconcile would add under a name another section already uses. */
const nameTakenWarning = (key: string, name: string, owner: string): string =>
    `${key}: not adding "${name}" — the name is already bound by \`${owner}\` in wrangler.jsonc. Add a ${key} entry under another binding name and point the matching \`defineApp()\` override at it.`;

/**
 * Add a `HYPERDRIVE` binding when the project binds none, carrying the placeholder id. It makes
 * `ctx.sql` work in dev at once (an embedded Postgres), and `lunora deploy` creates the
 * Hyperdrive config from the connection string it is given. Pure.
 */
const reconcileHyperdrive = (text: string, parsed: WranglerShape, target: string | undefined): ReconcileStep => {
    if (!createsCloudflareResources(target) || (parsed.hyperdrive?.length ?? 0) > 0) {
        return { added: [], text };
    }

    const owner = bindingNameOwner(parsed, "HYPERDRIVE");

    if (owner !== undefined) {
        return { added: [], text, warnings: [nameTakenWarning("hyperdrive", "HYPERDRIVE", owner)] };
    }

    return {
        added: ["HYPERDRIVE (Hyperdrive, created on deploy)"],
        text: applyModify(text, ["hyperdrive"], [{ binding: "HYPERDRIVE", id: HYPERDRIVE_PLACEHOLDER_ID }]),
    };
};

/** The targets that serve a `KV` namespace binding; the others have no KV for `ctx.kv` to bind. */
const KV_TARGETS: ReadonlySet<string> = new Set(["celld", "cloudflare"]);

/**
 * Add an id-less `KV` namespace binding when the project binds none. Wrangler
 * creates the namespace on the first deploy and writes its id back, so nothing
 * here mints it. celld needs an id, but its projection derives one
 * (`projectCelldConfig`), so the config never carries a celld-only id into a
 * later Cloudflare deploy. A project that already binds a namespace (under any
 * name) is left alone: `createKv()` is handed whichever binding the app chose. Not run for a
 * jurisdiction-pinned schema: a namespace wrangler creates is unrestricted and
 * cannot be moved, so that app creates it itself. Pure.
 */
const reconcileKv = (text: string, parsed: WranglerShape, jurisdiction: InferredBindings["jurisdiction"], target: string | undefined): ReconcileStep => {
    if ((target !== undefined && !KV_TARGETS.has(target)) || jurisdiction !== undefined || (parsed.kv_namespaces?.length ?? 0) > 0) {
        return { added: [], text };
    }

    const owner = bindingNameOwner(parsed, "KV");

    if (owner !== undefined) {
        return { added: [], text, warnings: [nameTakenWarning("kv_namespaces", "KV", owner)] };
    }

    // celld creates nothing on deploy: the label names the id its projection derives.
    const label = target === "celld" ? `KV (Workers KV, celld namespace ${celldBindingId(parsed.name, "KV")})` : "KV (Workers KV, created on deploy)";

    return { added: [label], text: applyModify(text, ["kv_namespaces"], [{ binding: "KV" }]) };
};

/**
 * Add the `ARTIFACTS` binding when the project binds no namespace, naming the namespace after the
 * Worker. The namespace itself is created on first use. A logged-out dev session leaves the binding
 * out, since Artifacts only runs remotely. Not run for a jurisdiction-pinned schema: the first
 * `create()` against a missing namespace makes it unrestricted and its jurisdiction cannot change, and
 * a logged-in dev session would make that call, so that app creates the namespace itself (the hint
 * says how) and adds the binding, and `lunora deploy` then checks it. Pure.
 */
const reconcileArtifacts = (text: string, parsed: WranglerShape, jurisdiction: InferredBindings["jurisdiction"], target: string | undefined): ReconcileStep => {
    if (!createsCloudflareResources(target) || jurisdiction !== undefined || (parsed.artifacts?.length ?? 0) > 0) {
        return { added: [], text };
    }

    const owner = bindingNameOwner(parsed, "ARTIFACTS");

    if (owner !== undefined) {
        return { added: [], text, warnings: [nameTakenWarning("artifacts", "ARTIFACTS", owner)] };
    }

    const namespace = typeof parsed.name === "string" && parsed.name.length > 0 ? parsed.name : "lunora";

    return { added: ["ARTIFACTS (Cloudflare Artifacts)"], text: applyModify(text, ["artifacts"], [{ binding: "ARTIFACTS", namespace }]) };
};

/**
 * The array twin of {@link reconcileSelfDescribing}: add a self-describing
 * binding whose wrangler key holds a LIST, as a one-entry array, when the key
 * has no entry at all. Idempotent on ANY existing entry — an app that binds its
 * own resource under another name keeps it (pointing the `defineApp()` override
 * at it), and a second, unused binding is never added beside it. Pure.
 *
 * Skipped, with a warning instead, when the entry's binding name is already
 * taken by another section (`ANALYTICS` as a KV namespace, `AI_SEARCH` as an
 * `ai_search` instance, …): writing it would make wrangler reject the config
 * with "assigned to multiple bindings".
 *
 * - `analytics_engine_datasets` (`@lunora/bindings/analytics` usage) is written
 * as `{ binding: "ANALYTICS", dataset: "ANALYTICS" }`: the dataset is created
 * lazily on first write (no remote id to mint), and defaults to the binding name
 * on Cloudflare's side — written explicitly to avoid drift.
 * - `ai_search_namespaces` (`ctx.aiSearch` reads) is written as
 * `{ binding: "AI_SEARCH", namespace: "default" }`: `default` exists on every
 * account and wrangler creates a missing namespace on deploy. No `remote: true`
 * either — wrangler rates the binding "never has a local simulator" and proxies
 * it remotely in plain `wrangler dev`, exactly like `ai`.
 */
const reconcileSelfDescribingArray = (
    text: string,
    parsed: WranglerShape,
    key: "ai_search_namespaces" | "analytics_engine_datasets",
    entry: Readonly<Record<string, string>> & { binding: string },
    label: string,
): ReconcileStep => {
    if ((parsed[key]?.length ?? 0) > 0) {
        return { added: [], text };
    }

    const owner = bindingNameOwner(parsed, entry.binding);

    if (owner !== undefined) {
        return {
            added: [],
            text,
            warnings: [
                `${key}: not adding ${JSON.stringify(entry)} — the name "${entry.binding}" is already bound by \`${owner}\` in wrangler.jsonc. Add a ${key} entry under another binding name and point the matching \`defineApp()\` override at it.`,
            ],
        };
    }

    return { added: [label], text: applyModify(text, [key], [entry]) };
};

/**
 * Add the `worker_loaders` binding `jsCodeTool` reads (`LOADER`), if absent.
 * Self-describing — the binding name is the whole entry — so it auto-writes.
 * Idempotent on any existing `LOADER` entry; another loader binding is left
 * alone and `LOADER` added beside it. Pure.
 */
const reconcileWorkerLoaders = (text: string, parsed: WranglerShape): ReconcileStep => {
    const loaders = parsed.worker_loaders ?? [];

    if (loaders.some((loader) => loader.binding === "LOADER")) {
        return { added: [], text };
    }

    return { added: ["LOADER (Worker Loader)"], text: applyModify(text, ["worker_loaders"], [...loaders, { binding: "LOADER" }]) };
};

/** Map a camelCase custom instance type onto wrangler's snake_case fields. Pure. */
// eslint-disable-next-line sonarjs/function-return-type -- wrangler's instance_type IS a string-or-object union
const wranglerInstanceType = (instanceType: NonNullable<InferredContainer["instanceType"]>): Record<string, unknown> | string => {
    if (typeof instanceType === "string") {
        return instanceType;
    }

    const custom: Record<string, unknown> = {};

    if (instanceType.diskMb !== undefined) {
        custom.disk_mb = instanceType.diskMb;
    }

    if (instanceType.memoryMib !== undefined) {
        custom.memory_mib = instanceType.memoryMib;
    }

    if (instanceType.vcpu !== undefined) {
        custom.vcpu = instanceType.vcpu;
    }

    return custom;
};

/** The wrangler `containers[].image` for an inferred default-policy container. */
const imageRefFor = (container: DefaultScheduledContainerIR): string => {
    const { image } = container;

    if (image.kind === "dockerfile") {
        return image.dockerfilePath;
    }

    if (image.kind === "registry") {
        return image.reference;
    }

    // A Railpack `{ build }` source: `lunora deploy` builds + pushes this local
    // tag (derived from the export name) before wrangler runs, so wrangler.jsonc
    // references the pushed tag. See `containerBuildTag`.
    return containerBuildTag(container.exportName);
};

/**
 * Render a `durable_object`-scheduled container's `containers[]` entry: the
 * policy plus its named images (wrangler `dockerfile` / `build_context` /
 * `build_vars`, or a registry `image`). The instance size is chosen at start,
 * and the policy takes no `max_instances` or rollout, so none are written.
 */
const durableObjectContainerEntryFor = (container: DurableObjectScheduledContainerIR): Record<string, unknown> => {
    const images: Record<string, Record<string, unknown>> = {};

    for (const [name, image] of Object.entries(container.images ?? {})) {
        images[name] =
            image.kind === "registry"
                ? { image: image.reference }
                : {
                      build_context: image.buildContext,
                      dockerfile: image.dockerfilePath,
                      ...(container.buildArgs === undefined ? {} : { build_vars: container.buildArgs }),
                  };
    }

    return {
        class_name: container.className,
        scheduling_policy: "durable_object",
        ...(Object.keys(images).length > 0 ? { images } : {}),
        ...(container.name === undefined ? {} : { name: container.name }),
    };
};

/** Render one wrangler `containers[]` entry from an inferred container. Pure. */
const containerEntryFor = (container: InferredContainer): Record<string, unknown> => {
    if (container.schedulingPolicy === "durable_object") {
        return durableObjectContainerEntryFor(container);
    }

    const { image } = container;

    const entry: Record<string, unknown> = {
        class_name: container.className,
        image: imageRefFor(container),
    };

    if (image.kind === "dockerfile") {
        entry.image_build_context = image.buildContext;
    }

    // Build args (image_vars) only make sense for an image lunora builds.
    if (container.buildArgs !== undefined && image.kind !== "registry") {
        entry.image_vars = container.buildArgs;
    }

    if (container.instanceType !== undefined) {
        entry.instance_type = wranglerInstanceType(container.instanceType);
    }

    if (container.maxInstances !== undefined) {
        entry.max_instances = container.maxInstances;
    }

    if (container.name !== undefined) {
        entry.name = container.name;
    }

    if (container.rollout?.stepPercentage !== undefined) {
        entry.rollout_step_percentage = container.rollout.stepPercentage;
    }

    if (container.rollout?.gracePeriodSeconds !== undefined) {
        entry.rollout_active_grace_period = container.rollout.gracePeriodSeconds;
    }

    return entry;
};

/** The `containers[]` keys {@link containerEntryFor} can write, beyond the class and policy that identify an entry. */
const CONTAINER_SETTING_KEYS = [
    "image",
    "image_build_context",
    "image_vars",
    "images",
    "instance_type",
    "max_instances",
    "name",
    "rollout_step_percentage",
    "rollout_active_grace_period",
] as const;

/** Whether the JSONC `text` has a property at `path`. Pure. */
const hasProperty = (text: string, path: (number | string)[]): boolean => {
    const tree = parseTree(text);

    return tree !== undefined && findNodeAtLocation(tree, path) !== undefined;
};

/**
 * Bring the EXISTING `containers[index]` entry in line with the
 * `defineContainer` export that generates its class. As for workflow exports
 * ({@link retuneWorkflowExports}), a declared key that differs is written at its
 * own path, and one the export does not declare is kept and reported. That
 * includes the build settings left over once the image is a registry reference:
 * wrangler ignores them there, and hand-written ones could not be restored.
 *
 * `name` is the exception: it is how wrangler finds the deployed container
 * application, so writing a new one would create a second application beside the
 * running one. A difference is reported instead.
 */
const retuneContainer = (
    text: string,
    index: number,
    entry: NonNullable<WranglerShape["containers"]>[number],
    container: InferredContainer,
): { text: string; updated: string[]; warnings: string[] } => {
    const declared = containerEntryFor(container);
    const updated: string[] = [];
    const warnings: string[] = [];
    let nextText = text;

    // Application-level constraints are a default-policy field; a durable_object
    // entry takes its placement from the Durable Object namespace. Remove a
    // hand-written one rather than leaving wrangler to reject the deploy. One
    // edit removes only the first of a duplicated key, hence the loop.
    if (container.schedulingPolicy === "durable_object" && entry.constraints !== undefined) {
        const path = ["containers", index, "constraints"];

        while (hasProperty(nextText, path)) {
            nextText = applyModify(nextText, path, undefined);
        }

        updated.push(`containers/${container.className}.constraints`);
    }

    for (const key of CONTAINER_SETTING_KEYS) {
        const value = declared[key];
        const current = settingLeaf(entry, [key]);
        const label = `containers/${container.className}.${key}`;

        // Structural, so a hand-reordered `instance_type` or `image_vars` object is not a change.
        if (isDeepStrictEqual(current, value)) {
            continue;
        }

        if (value === undefined) {
            warnings.push(
                `${label} is set in wrangler.jsonc but defineContainer "${container.exportName}" does not declare it — reconcile leaves it in place. Remove it by hand if it was dropped from the definition.`,
            );
        } else if (key === "name") {
            warnings.push(
                `${label} is ${current === undefined ? "not set" : JSON.stringify(current)} in wrangler.jsonc but defineContainer "${container.exportName}" declares ${JSON.stringify(value)} — the name identifies the container application, so a new one creates a second application and leaves the old one running. Change the declaration to match, or rename the entry by hand and delete the old application.`,
            );
        } else {
            nextText = applyModify(nextText, ["containers", index, key], value);
            updated.push(label);
        }
    }

    return { text: nextText, updated, warnings };
};

/**
 * Add any missing `containers[]` entries (matched by `class_name`) and bring the
 * existing ones in line with their declaration ({@link retuneContainer}). The
 * Durable Object bindings + migration classes for containers ride through
 * `reconcileDurableObjects` with the built-in DOs; `observability` is handled
 * unconditionally by `reconcileObservability` (not just for containers). Pure.
 */
const reconcileContainers = (text: string, parsed: WranglerShape, containers: ReadonlyArray<InferredContainer>): ReconcileStep => {
    const existing = parsed.containers ?? [];
    const existingClasses = new Set(existing.map((entry) => entry.class_name));
    const missing = containers.filter((container) => !existingClasses.has(container.className));
    // Append first, retune second, as for workflows: the append rewrites the
    // array from `parsed`, and never moves an existing entry's index.
    let nextText = missing.length === 0 ? text : applyModify(text, ["containers"], [...existing, ...missing.map((container) => containerEntryFor(container))]);
    const updated: string[] = [];
    const warnings: string[] = [];

    for (const [index, entry] of existing.entries()) {
        const container = containers.find((candidate) => candidate.className === entry.class_name);

        if (container === undefined) {
            continue;
        }

        const declared = container.schedulingPolicy ?? "default";

        // The policy is immutable on Cloudflare — switching means a new container
        // application — so it is flagged, never rewritten in place.
        if ((entry.scheduling_policy ?? "default") !== declared) {
            warnings.push(
                `containers/${container.className} has scheduling_policy "${entry.scheduling_policy ?? "default"}" in wrangler.jsonc but defineContainer "${container.exportName}" declares "${declared}" — the policy is immutable, so replace the entry (and its container application) by hand.`,
            );

            continue;
        }

        const retune = retuneContainer(nextText, index, entry, container);

        nextText = retune.text;
        updated.push(...retune.updated);
        warnings.push(...retune.warnings);
    }

    return { added: missing.map((container) => `containers/${container.className}`), text: nextText, updated, warnings };
};

/**
 * Switch Workers Observability on when the key is entirely absent, so every
 * Lunora worker ships with Workers Logs + Traces enabled by default (not just
 * container apps), writing {@link DEFAULT_OBSERVABILITY}: `head_sampling_rate: 1`
 * keeps all logs initially — a sensible default users can dial down. An explicit `enabled: false` is a user billing
 * decision and is left untouched (`collectWarnings` flags the container case).
 * Pure.
 */
const reconcileObservability = (text: string, parsed: WranglerShape): ReconcileStep => {
    if (parsed.observability !== undefined) {
        return { added: [], text };
    }

    const nextText = applyModify(text, ["observability"], { ...DEFAULT_OBSERVABILITY });

    return { added: ["observability"], text: nextText };
};

/**
 * Upload source maps on deploy when the key is entirely absent, so production
 * stack traces and on-demand profiles (`lunora cloudflare profile`) show source
 * function names instead of mangled bundle names. Cloudflare retrieves the map
 * after the invocation completes, so it adds nothing to request CPU; it only
 * runs at `wrangler deploy` time. An explicit `false` is left untouched.
 * Cloudflare-only: celld and Node ignore the key. Pure.
 */
const reconcileUploadSourceMaps = (text: string, parsed: WranglerShape): ReconcileStep => {
    if (parsed.upload_source_maps !== undefined) {
        return { added: [], text };
    }

    return { added: ["upload_source_maps"], text: applyModify(text, ["upload_source_maps"], true) };
};

/**
 * The oldest toolchain that declares and runs Workflows in `exports`: wrangler
 * 4.142.0 and `@cloudflare/vite-plugin` 1.61.0. An older one ignores the field,
 * so moving a `workflows[]` binding into `exports` under it unregisters the
 * workflow.
 */
const WORKFLOW_EXPORTS_TOOLCHAIN: ReadonlyArray<{ minimum: readonly [number, number]; name: string }> = [
    { minimum: [4, 142], name: "wrangler" },
    { minimum: [1, 61], name: "@cloudflare/vite-plugin" },
];

/** The `pnpm add -D` arguments that lift every package in {@link WORKFLOW_EXPORTS_TOOLCHAIN} past its floor. */
const WORKFLOW_EXPORTS_UPGRADE: string = WORKFLOW_EXPORTS_TOOLCHAIN.map(({ minimum, name }) => `${name}@^${minimum.join(".")}.0`).join(" ");

/** The installed `major.minor` of `name` as resolved from the project, or `undefined` when it is not installed. */
const installedVersion = (projectRoot: string, name: string): readonly [number, number] | undefined => {
    try {
        const manifest = createRequire(join(projectRoot, "package.json")).resolve(`${name}/package.json`);
        const [major = 0, minor = 0] = String((readJsonSync(manifest) as { version?: unknown }).version)
            .split(".")
            .map(Number);

        return [major, minor];
    } catch {
        return undefined;
    }
};

/** A warning naming each installed toolchain package too old for workflow `exports`, or `undefined` when none is. */
const workflowExportsToolchainGap = (projectRoot: string): string | undefined => {
    const stale = WORKFLOW_EXPORTS_TOOLCHAIN.flatMap(({ minimum, name }) => {
        const version = installedVersion(projectRoot, name);

        return version !== undefined && (version[0] < minimum[0] || (version[0] === minimum[0] && version[1] < minimum[1]))
            ? [`${name} ${version.join(".")} (needs >= ${minimum.join(".")})`]
            : [];
    });

    return stale.length === 0
        ? undefined
        : `workflows are declared in wrangler \`exports\`, which ${stale.join(" and ")} cannot run — reconcile left workflows[] untouched. Upgrade (\`pnpm add -D ${WORKFLOW_EXPORTS_UPGRADE}\`) and re-run.`;
};

/**
 * Environment blocks are not rewritten (no reconcile step writes into them), so
 * a `workflows[]` in one keeps bindings the runtime no longer reads — named here.
 */
const environmentWorkflowWarnings = (parsed: WranglerShape): string[] =>
    Object.entries(parsed.env ?? {}).flatMap(([environment, block]) =>
        Array.isArray((block as { workflows?: unknown } | null)?.workflows)
            ? [
                  `env.${environment}.workflows declares workflow bindings, but Lunora now declares workflows in \`exports\` and resolves them on ctx.exports — move them to that environment's own \`exports\` by hand.`,
              ]
            : [],
    );

/**
 * Bring each EXISTING `exports.<Class>` workflow entry a `defineWorkflow` export
 * generates in line with the settings it declares: a declared leaf that differs
 * is written at its own path (so comments elsewhere in the entry survive). A
 * leaf the export does not declare but the entry carries is left alone and
 * reported: without an ownership record, a setting since removed from
 * `defineWorkflow` and one set by hand look the same, and deleting the second is
 * the worse mistake — but a stale `schedules` keeps starting instances, so it is
 * named.
 */
const retuneWorkflowExports = (
    text: string,
    exported: NonNullable<WranglerShape["exports"]>,
    workflows: ReadonlyArray<InferredWorkflow>,
): { text: string; updated: string[]; warnings: string[] } => {
    let nextText = text;
    const updated: string[] = [];
    const warnings: string[] = [];

    for (const workflow of workflows) {
        const entry = exported[workflow.className];

        if (entry?.type !== "workflow") {
            continue;
        }

        for (const { of, path } of WORKFLOW_SETTINGS) {
            const value = of(workflow);
            const current = settingLeaf(entry, path);
            const label = `exports/${workflow.className}.${path.join(".")}`;

            if (value === undefined) {
                if (current !== undefined) {
                    warnings.push(
                        `${label} is set in wrangler.jsonc but defineWorkflow "${workflow.exportName}" does not declare it — reconcile leaves it in place. Remove it by hand if it was dropped from the definition.`,
                    );
                }

                continue;
            }

            if (JSON.stringify(current) !== JSON.stringify(value)) {
                nextText = applyModify(nextText, ["exports", workflow.className, ...path], value);
                updated.push(label);
            }
        }
    }

    return { text: nextText, updated, warnings };
};

/**
 * Declare every `defineWorkflow` and `defineAgent` export as a wrangler
 * `exports.<Class>` workflow (`{ type: "workflow", name, …settings }`), which the
 * runtime reaches through `ctx.exports.<Class>` — no `workflows[]` binding. One
 * step owns both keys (the reconcile pipeline's disjoint-key invariant): it
 * adds the missing export entries (matched by class name), and MOVES a
 * `workflows[]` binding for a declared class that this worker defines (no
 * `script_name`) into its export. Cloudflare shares instances between a binding
 * and an export of the same `name`, so the move keeps every running instance.
 * Workflows and agents are NOT Durable Objects, so nothing else is written. An
 * existing export has its declared settings brought in line by
 * {@link retuneWorkflowExports}.
 *
 * Add-only for classes nothing declares: an entry whose class no declaration
 * generates is left in place and reported by `orphanedEntryWarnings`
 * (`reconcile-warnings.ts`) instead — see there for why removal needs ownership
 * this file cannot establish. Pure.
 */
const reconcileWorkflows = (
    text: string,
    parsed: WranglerShape,
    workflows: ReadonlyArray<InferredWorkflow>,
    agents: ReadonlyArray<InferredAgent>,
    toolchainGap: string | undefined,
): ReconcileStep => {
    if (toolchainGap !== undefined) {
        return { added: [], text, warnings: [toolchainGap] };
    }

    // Agents declare no deploy settings; only a `defineWorkflow` contributes any.
    const declared: ReadonlyArray<{ settings: Record<string, unknown>; workflow: InferredAgent | InferredWorkflow }> = [
        ...workflows.map((workflow) => {
            return { settings: workflowSettingsFor(workflow), workflow };
        }),
        ...agents.map((agent) => {
            return { settings: {}, workflow: agent };
        }),
    ];
    const declaredClasses = new Set(declared.map(({ workflow }) => workflow.className));
    const bindings = parsed.workflows ?? [];
    const moved = bindings.filter((entry) => entry.script_name === undefined && entry.class_name !== undefined && declaredClasses.has(entry.class_name));
    const exported = parsed.exports ?? {};
    const added: string[] = [];
    const updated: string[] = [];
    const warnings: string[] = [];
    let nextText = text;

    for (const { settings, workflow } of declared) {
        if (exported[workflow.className] !== undefined && exported[workflow.className] !== null) {
            continue;
        }

        const binding = moved.find((entry) => entry.class_name === workflow.className);
        // Settings set by hand on the binding move with it; the declaration's own win.
        const carried = Object.fromEntries(
            WORKFLOW_SETTING_KEYS.flatMap((key) => {
                const value = settingLeaf(binding, [key]);

                return value === undefined ? [] : [[key, value]];
            }),
        );
        // A moved binding keeps its DEPLOYED name: Cloudflare keys a workflow's
        // instances by name, so taking the declaration's instead would start a
        // new, empty workflow and orphan every running instance.
        const name = binding?.name ?? workflow.name;

        if (binding?.name !== undefined && binding.name !== workflow.name) {
            warnings.push(
                `workflows/${workflow.className} is deployed as "${binding.name}" but declared as "${workflow.name}" — its export keeps "${binding.name}" so running instances survive. Change the declaration to match, or rename deliberately (it starts a new, empty workflow).`,
            );
        }

        nextText = applyModify(nextText, ["exports", workflow.className], { type: "workflow", ...carried, ...settings, name });
        (binding === undefined ? added : updated).push(`exports/${workflow.className}`);
    }

    // Drop the moved bindings last: rewriting the array from `parsed` never
    // touches `exports`, and an emptied array goes rather than lingering as `[]`.
    if (moved.length > 0) {
        const remaining = bindings.filter((entry) => !moved.includes(entry));

        nextText = applyModify(nextText, ["workflows"], remaining.length === 0 ? undefined : remaining);
        updated.push(...moved.map((entry) => `workflows/${String(entry.class_name)} → exports`));
    }

    warnings.push(...environmentWorkflowWarnings(parsed));

    const retune = retuneWorkflowExports(nextText, exported, workflows);

    return { added, text: retune.text, updated: [...updated, ...retune.updated], warnings: [...warnings, ...retune.warnings] };
};

/**
 * Reconcile inferred Durable Object / D1 bindings into `wrangler.jsonc`.
 *
 * Writes only when something is missing; returns `changed: false` when the
 * config already satisfies the inferred needs.
 *
 * `environment`, when passed, does NOT change where this provisions — every
 * step below still only ADDS to the TOP-LEVEL config; wrangler's `env.<name>`
 * blocks have no auto-provisioning path today. The one write into the block is
 * {@link reconcileEnvQueues}, which retunes queue consumers the block already
 * declares and adds nothing. Otherwise it is used only to emit an
 * advisory warning, because bindings (`durable_objects`, `d1_databases`, …)
 * are non-inheritable (see `wrangler-environment.ts`'s `NON_INHERITABLE_KEYS`):
 * a `--env production` deploy needs its OWN copy of each one, and silently
 * writing only to the top level would leave that gap unmentioned. Extending
 * the JSONC writer itself to target `env.<name>.*` idempotently for every
 * binding kind here is a separate, larger change (each of the ~10 pipeline
 * steps below reads AND writes the top-level path) that this fix does not
 * attempt — `lunora deploy --env <name>` now VALIDATES the env-scoped view
 * (closing the reported gap), it just doesn't yet auto-provision it.
 *
 * Writes nothing — not `wrangler.jsonc`, not the ownership records in the
 * manifest, not the dev sidecar's config: `applyWranglerBindings` (`apply-bindings.ts`) does.
 * The split lets a watcher ask what a pass would change (see
 * `pendingBindingChanges`) from exactly the steps a real pass runs.
 */
const planWranglerBindings = (
    projectRoot: string,
    inferred: InferredBindings,
    { environment, target }: { environment?: string; target?: string } = {},
): WranglerBindingsPlan => {
    const wranglerPath = findWranglerFile(projectRoot);

    const exportGaps = collectExportGaps(inferred);

    if (!wranglerPath) {
        // No config to inspect — emit the raw capability hints unfiltered.
        return { added: [], exportGaps, reason: "wrangler.jsonc not found", updated: [], warnings: collectWarnings(inferred, projectRoot) };
    }

    const { parsed, text: original } = readWranglerJsonc<WranglerShape>(wranglerPath);

    if (parsed === undefined) {
        return {
            added: [],
            exportGaps,
            reason: `failed to parse ${wranglerPath} as JSONC`,
            updated: [],
            warnings: collectWarnings(inferred, projectRoot),
            wranglerPath,
        };
    }

    // Hints are filtered against the existing config so a wired-up project is quiet.
    const warnings = collectWarnings(inferred, projectRoot, parsed, target);

    // See the doc comment above: auto-provisioning has no env-scoped write
    // path, so a `--env <name>` deploy is told plainly rather than silently
    // getting top-level-only bindings its non-inheritable ones won't reach.
    if (environment !== undefined) {
        const envBlockDeclared = parsed.env?.[environment] !== undefined;

        warnings.push(
            envBlockDeclared
                ? `auto-provisioned bindings are written to the top level of wrangler.jsonc only (queue consumers "env.${environment}" already declares are retuned, nothing is added) — "env.${environment}" has its own (non-inheritable) bindings and must be reconciled by hand; \`lunora deploy --env ${environment}\` now validates them, so a gap here will be reported at deploy time.`
                : `--env "${environment}" was requested but wrangler.jsonc declares no "env.${environment}" block — auto-provisioned bindings are written to the top level only and will not apply to that environment.`,
        );
    }

    // Only exported container classes are provisionable — wrangler rejects a
    // class_name the worker doesn't export. Their DO bindings + migration
    // classes ride through `reconcileDurableObjects` alongside the built-ins.
    const exportedContainers = inferred.containers.filter((container) => container.exported);
    // A voice-enabled agent's real-time session runs in a dedicated Durable
    // Object (unlike the durable loop, which compiles onto a Workflow). Each such
    // agent's generated `VoiceSessionDO` subclass therefore needs a
    // `durable_objects` binding + `new_sqlite_classes` migration, reconciled
    // through the same `reconcileDurableObjects` step as the built-ins and
    // containers. Non-voice agents add nothing here (they only touch
    // `exports` via `exportedAgents`).
    const voiceAgents = inferred.agents.filter(
        (agent): agent is InferredAgent & { voiceBindingName: string; voiceClassName: string } =>
            agent.exported && agent.voice === true && agent.voiceBindingName !== undefined && agent.voiceClassName !== undefined,
    );
    const requiredDurableObjects: DurableObjectSpec[] = [
        ...inferred.durableObjects,
        ...exportedContainers.map((container) => {
            return { binding: container.bindingName, className: container.className };
        }),
        ...voiceAgents.map((agent) => {
            return { binding: agent.voiceBindingName, className: agent.voiceClassName };
        }),
    ];

    // Only exported workflow classes are provisionable — wrangler rejects a
    // class_name the worker doesn't export. Workflows are NOT Durable Objects,
    // so they get their own `exports` step and never touch durable_objects
    // / migrations (no `requiredDurableObjects` entry, unlike containers).
    const exportedWorkflows = inferred.workflows.filter((workflow) => workflow.exported);
    // Agents compile onto Cloudflare Workflows, so their exported agent
    // WorkflowEntrypoint classes reconcile into the SAME `exports` map (via the
    // single `reconcileWorkflows` step below — see its doc for why one step must
    // own that key). Same export gate as workflows.
    const exportedAgents = inferred.agents.filter((agent) => agent.exported);

    // Which queue consumer fields earlier passes wrote, so one taken out of
    // `defineQueue` can be taken back out of the config (see retuneConsumers).
    // The queue steps below fill `ownedScopes` with what THIS pass owns.
    const manifest = readManifest(projectRoot);
    const ownedTuning = readOwnedTuning(manifest, warnings);
    const ownedScopes: Record<string, OwnedTuning> = {};
    const ownedServicesRecord = readOwnedServices(manifest);
    let ownedServices: OwnedServices | undefined;
    // The dev config's share of the services record, by whether its write lands.
    let devOwned: Record<"unwritten" | "written", OwnedServices> = { unwritten: {}, written: {} };

    // The reconcile pipeline: each enabled step rewrites `text` but reads the
    // original `parsed`. This is only safe because the steps touch disjoint
    // top-level keys (durable_objects / migrations vs d1_databases vs ai vs
    // ai_search_namespaces vs analytics vs browser vs images vs analytics_engine_datasets vs worker_loaders vs containers /
    // observability vs assets + env.*.assets vs exports + workflows vs queues vs services + env.*.services;
    // the env queue step writes only env.<name>.queues). A future step that depends on a key an
    // earlier step mutated must re-parse rather than reuse `parsed`.
    // Self-describing bindings (SELF_DESCRIBING_BINDINGS, plus the array-shaped
    // ai_search_namespaces and analytics_engine_datasets) auto-write here;
    // kv is written without a remote id (wrangler creates the namespace on
    // deploy; the celld projection derives one), hyperdrive with a
    // placeholder id that deploy replaces once it has a connection string, and
    // artifacts with the Worker's name as its namespace; hyperdrive and artifacts
    // only for a Cloudflare target. Pipelines stays a hint: it carries an
    // un-mintable remote resource.
    const pipeline: ReadonlyArray<{ enabled: boolean; run: (text: string) => ReconcileStep }> = [
        { enabled: true, run: (text) => reconcileDurableObjects(text, parsed, requiredDurableObjects) },
        { enabled: inferred.needsD1, run: (text) => reconcileD1(text, parsed, inferred.namedD1Databases) },
        { enabled: inferred.usesKv, run: (text) => reconcileKv(text, parsed, inferred.jurisdiction, target) },
        { enabled: inferred.usesHyperdrive, run: (text) => reconcileHyperdrive(text, parsed, target) },
        { enabled: inferred.usesArtifacts, run: (text) => reconcileArtifacts(text, parsed, inferred.jurisdiction, target) },
        { enabled: inferred.usesAi, run: (text) => reconcileSelfDescribing(text, parsed, "ai") },
        {
            enabled: inferred.usesAiSearch,
            run: (text) =>
                reconcileSelfDescribingArray(
                    text,
                    parsed,
                    "ai_search_namespaces",
                    { binding: "AI_SEARCH", namespace: "default" },
                    "AI_SEARCH (AI Search namespace)",
                ),
        },
        // No `remote: true`: wrangler rates the Analytics SQL binding as never
        // having a local simulator and proxies it remotely in plain dev, like `ai`.
        // Skipped when the app points `ctx.analyticsSql` elsewhere with
        // `defineApp().analyticsSql(...)` (the REST transport, typically): the
        // binding would then be dead config that wrangler < 4.145.0 rejects.
        {
            enabled: wantsAnalyticsSqlBinding(inferred, projectRoot),
            run: (text) => reconcileSelfDescribing(text, parsed, "analytics"),
        },
        { enabled: inferred.usesBrowser, run: (text) => reconcileSelfDescribing(text, parsed, "browser") },
        { enabled: inferred.usesImages, run: (text) => reconcileSelfDescribing(text, parsed, "images") },
        {
            enabled: inferred.usesAnalytics,
            run: (text) =>
                reconcileSelfDescribingArray(
                    text,
                    parsed,
                    "analytics_engine_datasets",
                    { binding: "ANALYTICS", dataset: "ANALYTICS" },
                    "ANALYTICS (Analytics Engine)",
                ),
        },
        { enabled: inferred.usesWorkerLoader, run: (text) => reconcileWorkerLoaders(text, parsed) },
        { enabled: true, run: (text) => reconcileObservability(text, parsed) },
        // Cloudflare-only; an omitted target is the default, Cloudflare.
        { enabled: target === undefined || target === "cloudflare", run: (text) => reconcileUploadSourceMaps(text, parsed) },
        // Cloudflare-only (a Workers Static Assets key). Skipped when the routes could not be read: it would cut an owned list to the reserved pair.
        {
            enabled: (target === undefined || target === "cloudflare") && inferred.workerRoutes !== undefined,
            run: (text) =>
                reconcileAssetRouting(
                    text,
                    parsed,
                    inferred.workerRoutes ?? [],
                    manifest,
                    spaStaticPaths(projectRoot),
                    studioAssetsPlan(projectRoot, parsed, target),
                ),
        },
        { enabled: exportedContainers.length > 0, run: (text) => reconcileContainers(text, parsed, exportedContainers) },
        {
            enabled: exportedWorkflows.length > 0 || exportedAgents.length > 0,
            run: (text) => reconcileWorkflows(text, parsed, exportedWorkflows, exportedAgents, workflowExportsToolchainGap(projectRoot)),
        },
        {
            enabled: inferred.queues.length > 0,
            run: (text) => {
                const step = reconcileQueues(text, parsed, inferred.queues, ownedTuning.queues ?? {}, createsCloudflareResources(target));

                ownedScopes.queues = step.owned;

                // Written after the whole pipeline, so it also carries what the env queue step below owns.
                const record: OwnershipRecord = {
                    consequence: "an option removed from defineQueue stays deployed",
                    key: "queueTuning",
                    label: "queue tuning",
                    write: (current) => {
                        recordOwnedTuning(current, ownedTuning, ownedScopes);
                    },
                };

                return { ...step, record };
            },
        },
        {
            // Also runs with nothing declared, so an owned entry goes once its declaration does.
            // Skipped when the declaration is unreadable: reconciling against "none"
            // would strip every owned entry over a typo.
            enabled: inferred.services !== undefined && (inferred.services.length > 0 || Object.keys(ownedServicesRecord).length > 0),
            run: (text) => {
                const step = reconcileServices(text, parsed, inferred.services ?? [], ownedServicesRecord);

                ownedServices = step.owned;

                // Written after the dev config step below has planned what it owns.
                const record: OwnershipRecord = {
                    consequence: "a service removed from lunora.config stays bound",
                    key: "services",
                    label: "service bindings",
                    write: (current, { devConfigWritten }) => {
                        recordOwnedServices(current, { ...ownedServices, ...(devConfigWritten ? devOwned.written : devOwned.unwritten) });
                    },
                };

                return { ...step, record };
            },
        },
        ...(environment === undefined || parsed.env?.[environment] === undefined
            ? []
            : [
                  {
                      enabled: inferred.queues.length > 0,
                      run: (text: string) => {
                          const scope = `env.${environment}.queues`;
                          const step = reconcileEnvQueues(text, parsed, inferred.queues, environment, ownedTuning[scope] ?? {});

                          ownedScopes[scope] = step.owned;

                          return step;
                      },
                  },
              ]),
    ];

    let text = original;
    const added: string[] = [];
    const updated: string[] = [];
    const records: OwnershipRecord[] = [];

    for (const step of pipeline) {
        if (!step.enabled) {
            continue;
        }

        const result = step.run(text);

        text = result.text;
        added.push(...result.added);
        updated.push(...(result.updated ?? []));
        warnings.push(...(result.warnings ?? []));
        records.push(...[result.record].filter((record) => record !== undefined));
    }

    // The SvelteKit / Nuxt dev sidecar runs its own `wrangler.dev.jsonc`; its
    // worker hosts the actions, so it gets the same service bindings. Same
    // skip-when-unreadable rule as the services step. Planned before the
    // records are returned: the services record's `write` reads `ownedServices`.
    let devConfig: WranglerBindingsPlan["devConfig"];

    if (inferred.services !== undefined) {
        const devStep = planDevConfigServices(projectRoot, inferred.services, ownedServicesRecord);

        warnings.push(...devStep.warnings);
        devOwned = { unwritten: devStep.previouslyOwned, written: devStep.owned };
        devConfig = devStep;
    }

    // The same sidecar's actions use the app's D1 / KV / R2 bindings, which are declared in
    // `wrangler.jsonc` only.
    const devResources = planDevConfigResources(projectRoot, text, devConfig, readOwnedDevResources(manifest));

    warnings.push(...devResources.warnings);
    records.push({
        consequence: "a binding removed from wrangler.jsonc stays in wrangler.dev.jsonc",
        key: "devBindings",
        label: "dev sidecar bindings",
        write: (current, { devConfigWritten }) => {
            recordOwnedDevResources(current, devConfigWritten ? devResources.owned : devResources.previouslyOwned);
        },
    });

    if (devResources.text !== devResources.original) {
        devConfig = {
            added: [...(devConfig?.added ?? []), ...devResources.added],
            original: devResources.original,
            owned: devConfig?.owned ?? {},
            path: join(projectRoot, DEV_CONFIG),
            previouslyOwned: devConfig?.previouslyOwned ?? {},
            text: devResources.text,
            updated: [...(devConfig?.updated ?? []), ...devResources.updated],
            warnings: devConfig?.warnings ?? [],
        };
    }

    // A freshly-written DB binding carries a placeholder id; surface it so the
    // user runs `wrangler d1 create` before the deploy reaches wrangler (which
    // would otherwise fail late on the literal placeholder). `reconcileD1` is the
    // only step that emits this label.
    warnings.push(...placeholderWarnings(added, target));

    const assetsDirectory = studioAssetsPlan(projectRoot, parsed, target)?.directory;

    return { added, devConfig, edit: { assetsDirectory, manifest, original, records, text }, exportGaps, updated, warnings, wranglerPath };
};

export type { ExportGap, ReconcileBindingsResult, WranglerBindingsPlan };
export { collectExportGaps, planWranglerBindings };
