/**
 * Describe, as portable data, everything a built Worker needs provisioned.
 *
 * # Why this exists
 *
 * `lunora deploy` is the batteries-included path: it infers what the app needs,
 * reconciles `wrangler.jsonc`, provisions, and publishes. A project that already
 * runs its own infrastructure-as-code does not want that half — it wants the
 * bundle, plus a statement of the resources the bundle expects to be bound to,
 * so its own program can create them.
 *
 * Without such a statement the requirements get restated by hand in the IaC
 * program, and the two drift silently: a binding added on one side is simply
 * missing on the other, and the failure lands at runtime as an undefined `env.X`.
 *
 * `wranglerToAlchemy` solves the adjacent problem (translate the config into a
 * program to run). This solves the complementary one: hand back the
 * requirements so an existing program can consume them, in whatever tool.
 *
 * # Why it reads `wrangler.jsonc` rather than re-inferring
 *
 * By the time `lunora build` has produced a bundle, the pre-deploy pipeline has
 * already run `inferLunoraBindings` and `reconcileWranglerBindings`, so the
 * config on disk IS the resolved answer. Deriving the manifest from anything
 * else would create a third source of truth to keep in step.
 *
 * # Why every binding is listed, including the ones Lunora cannot provision
 *
 * A KV namespace id, a Hyperdrive id, a Vectorize index — Lunora warns about
 * these and never writes them, because it cannot mint them. Those are precisely
 * the ones an external deployer CAN create, so omitting them would leave out the
 * half the consumer most needs. Anything unrecognised is reported in
 * {@link BindingManifest.unknown} rather than dropped, so a binding type added to
 * wrangler before it is added here degrades to a name instead of vanishing.
 */
import { compareCodeUnits } from "../../../../shared/compare-code-units";
import type { WranglerConfigShape } from "./wrangler-to-alchemy";

/** Schema version of the emitted document, so a consumer can gate on shape changes. */
const BINDING_MANIFEST_VERSION = 1;

/**
 * One resource the built Worker expects to be bound to. `binding` is the name the
 * Worker reads off `env`; the remaining fields are whatever identifies the
 * resource for that type, omitted when the config does not carry them (an id
 * Lunora could not mint is absent here exactly as it is absent from the config).
 */
interface BindingRequirement {
    /** The `env` property name the Worker reads. */
    binding: string;

    /**
     * Durable Object / Workflow / Container class the Worker must export. Present
     * for the class-backed binding types, so a deployer can assert the bundle
     * exports it before publishing.
     */
    className?: string;
    /** Bucket name (`r2`), database name (`d1`), dataset (`analytics_engine`), queue name (`queue`), index (`vectorize`), stream (`pipeline`), namespace (`artifacts`, `ai_search_namespace`), instance (`ai_search`), Worker name (`service`). */
    resource?: string;
    /** Remote resource id, when the config declares one (`d1`, `kv`, `hyperdrive`, `vpc_service`, `vpc_network`). */
    resourceId?: string;
    /** For `durable_object`: whether the class uses SQLite storage (`new_sqlite_classes`). */
    sqlite?: boolean;
    /** The kind of resource, keyed to the wrangler section it came from. */
    type:
        | "ai"
        | "ai_search"
        | "ai_search_namespace"
        | "analytics_engine"
        | "analytics_sql"
        | "artifacts"
        | "assets"
        | "browser"
        | "container"
        | "d1"
        | "durable_object"
        | "hyperdrive"
        | "images"
        | "kv"
        | "media"
        | "pipeline"
        | "queue_consumer"
        | "queue_producer"
        | "r2"
        | "service"
        | "stream"
        | "vectorize"
        | "vpc_network"
        | "vpc_service"
        | "workflow";
}

/** The document the `lunora build --emit-bindings` flag writes. */
interface BindingManifest {
    /** Every resource the Worker expects, sorted by `type` then `binding` so the file is diff-stable. */
    bindings: ReadonlyArray<BindingRequirement>;
    /** `compatibility_date`, when declared. */
    compatibilityDate?: string;
    /** `compatibility_flags`, when declared. */
    compatibilityFlags?: ReadonlyArray<string>;
    /** Cron expressions the Worker must be triggered on (`triggers.crons`). */
    crons: ReadonlyArray<string>;

    /**
     * Config keys whose value is not the shape wrangler expects — `kv_namespaces`
     * as an object, a `null` entry in `queues.producers` — sorted. Whatever they
     * held is left out of `bindings`: the builder reads a hand-edited config
     * during `lunora dev`, where throwing would abort the start, and wrangler
     * reports the bad key itself when it loads the file.
     */
    malformed: ReadonlyArray<string>;
    /** Worker name from `wrangler.jsonc`. */
    name?: string;

    /**
     * Wrangler sections present in the config that this version does not model,
     * by field name. Empty for a fully-understood config; non-empty is a prompt to
     * extend the collector, and is surfaced to the user rather than silently
     * dropped.
     */
    unknown: ReadonlyArray<string>;
    /** Names of `vars` entries. Values are deliberately excluded — a manifest is committed and read by CI, and a `vars` entry can hold a value a project would rather not publish. */
    vars: ReadonlyArray<string>;
    /** Schema version — {@link BINDING_MANIFEST_VERSION}. */
    version: number;
}

/**
 * Wrangler sections carried into the manifest, beyond the ones read explicitly
 * below. Used to decide what lands in {@link BindingManifest.unknown}: a
 * top-level key that is neither a known binding section nor a known non-binding
 * setting is something this translation has not caught up with.
 */
const NON_BINDING_FIELDS = new Set([
    "$schema",
    "account_id",
    "compatibility_date",
    "compatibility_flags",
    "keep_vars",
    "main",
    "migrations",
    "minify",
    "name",
    "observability",
    "placement",
    "routes",
    "rules",
    "secrets",
    "triggers",
    "upload_source_maps",
    "vars",
    "workers_dev",
]);

/**
 * The wider config this reads. {@link WranglerConfigShape} covers what the
 * Alchemy translation models; a manifest additionally lists the sections that
 * translation reports as unsupported, so those it reads are declared here.
 */
interface ManifestConfigShape extends WranglerConfigShape {
    ai?: { binding?: string };
    ai_search?: ReadonlyArray<{ binding?: string; instance_name?: string }>;
    ai_search_namespaces?: ReadonlyArray<{ binding?: string; namespace?: string }>;
    /** The Analytics SQL binding — a parameterless `{ binding }`, distinct from `analytics_engine_datasets`. */
    analytics?: { binding?: string };
    analytics_engine_datasets?: ReadonlyArray<{ binding?: string; dataset?: string }>;
    artifacts?: ReadonlyArray<{ binding?: string; namespace?: string }>;
    /** Static assets carry a real `binding` the Worker reads (`env.ASSETS`). */
    assets?: { binding?: string; directory?: string };
    browser?: { binding?: string };
    containers?: ReadonlyArray<{ class_name?: string; image?: string; max_instances?: number }>;
    /** Top-level exports; only `type: "workflow"` entries map to a binding requirement (see {@link collectWorkflowExports}). */
    exports?: Record<string, { name?: string; type?: string } | null | undefined>;
    hyperdrive?: ReadonlyArray<{ binding?: string; id?: string }>;
    images?: { binding?: string };
    media?: { binding?: string };
    /** `pipeline` is wrangler's deprecated spelling of `stream`; both are read. */
    pipelines?: ReadonlyArray<{ binding?: string; pipeline?: string; stream?: string }>;
    /** Adds `consumers` — the Alchemy translation models producers only. */
    queues?: { consumers?: ReadonlyArray<{ queue?: string }>; producers?: ReadonlyArray<{ binding?: string; queue?: string }> };
    /** Service bindings to sibling Workers; `service` is the Worker name. */
    services?: ReadonlyArray<{ binding?: string; entrypoint?: string; service?: string }>;
    stream?: { binding?: string };
    vectorize?: ReadonlyArray<{ binding?: string; index_name?: string }>;
    vpc_networks?: ReadonlyArray<{ binding?: string; network_id?: string; tunnel_id?: string }>;
    vpc_services?: ReadonlyArray<{ binding?: string; service_id?: string }>;
    workflows?: ReadonlyArray<{ binding?: string; class_name?: string; name?: string }>;
}

/** Drop keys whose value is `undefined` so the emitted JSON carries no empty fields. */
const compact = (requirement: BindingRequirement): BindingRequirement =>
    Object.fromEntries(Object.entries(requirement).filter(([, value]) => value !== undefined)) as unknown as BindingRequirement;

/**
 * Every array-shaped wrangler section that maps to one binding per entry, as a
 * table rather than a loop apiece.
 *
 * `binding`/`resource`/`resourceId` name the entry fields each section uses for
 * the three manifest columns. Keeping it declarative means adding a section is
 * one row — and lets {@link KNOWN_BINDING_FIELDS} be derived from it, instead of
 * a third hand-maintained list that can silently fall out of step.
 */
const ARRAY_SECTIONS: ReadonlyArray<{
    bindingKey: string;
    field: keyof ManifestConfigShape;
    /** Entry field(s) carrying the id; with several, the first non-empty one wins. */
    resourceIdKey?: ReadonlyArray<string> | string;
    /** Entry field(s) carrying the resource name; with several, the first non-empty one wins. */
    resourceKey?: ReadonlyArray<string> | string;
    type: BindingRequirement["type"];
}> = [
    // An `ai_search` instance must exist at deploy time; a namespace is created by wrangler if missing.
    { bindingKey: "binding", field: "ai_search", resourceKey: "instance_name", type: "ai_search" },
    { bindingKey: "binding", field: "ai_search_namespaces", resourceKey: "namespace", type: "ai_search_namespace" },
    { bindingKey: "binding", field: "analytics_engine_datasets", resourceKey: "dataset", type: "analytics_engine" },
    { bindingKey: "binding", field: "artifacts", resourceKey: "namespace", type: "artifacts" },
    // Keyed by `class_name`, not `name`: a wrangler `containers[]` entry has no
    // `name` field at all (see `@lunora/config`'s own `ContainerEntry`). Keying on
    // the absent field pushed every real container into `unnamed` — the manifest
    // reporting a problem it had invented. The identity IS the class, which is
    // also how the paired `durable_objects.bindings` entry finds it; `image` is
    // the thing an external deployer has to build or pull.
    { bindingKey: "class_name", field: "containers", resourceKey: "image", type: "container" },
    { bindingKey: "binding", field: "d1_databases", resourceIdKey: "database_id", resourceKey: "database_name", type: "d1" },
    { bindingKey: "binding", field: "hyperdrive", resourceIdKey: "id", type: "hyperdrive" },
    { bindingKey: "binding", field: "kv_namespaces", resourceIdKey: "id", type: "kv" },
    { bindingKey: "binding", field: "pipelines", resourceKey: ["stream", "pipeline"], type: "pipeline" },
    { bindingKey: "binding", field: "r2_buckets", resourceKey: "bucket_name", type: "r2" },
    { bindingKey: "binding", field: "services", resourceKey: "service", type: "service" },
    { bindingKey: "binding", field: "vectorize", resourceKey: "index_name", type: "vectorize" },
    { bindingKey: "binding", field: "vpc_networks", resourceIdKey: ["tunnel_id", "network_id"], type: "vpc_network" },
    { bindingKey: "binding", field: "vpc_services", resourceIdKey: "service_id", type: "vpc_service" },
    { bindingKey: "binding", field: "workflows", resourceKey: "name", type: "workflow" },
];

/** Parameterless `{ binding }` sections — the platform capabilities with nothing to provision. */
const SINGLETON_SECTIONS = [
    { field: "ai", type: "ai" },
    { field: "analytics", type: "analytics_sql" },
    { field: "assets", type: "assets" },
    { field: "browser", type: "browser" },
    { field: "images", type: "images" },
    { field: "media", type: "media" },
    { field: "stream", type: "stream" },
] as const satisfies ReadonlyArray<{ field: keyof ManifestConfigShape; type: BindingRequirement["type"] }>;

/** The binding sections this module understands, derived from the tables above so the three can never disagree. */
const KNOWN_BINDING_FIELDS = new Set<string>([
    ...ARRAY_SECTIONS.map((section) => section.field as string),
    ...SINGLETON_SECTIONS.map((section) => section.field),
    "durable_objects",
    "exports",
    "queues",
]);

const readString = (entry: Record<string, unknown>, keys: ReadonlyArray<string> | string | undefined): string | undefined => {
    const value = (typeof keys === "string" ? [keys] : (keys ?? []))
        .map((key) => entry[key])
        .find((candidate) => typeof candidate === "string" && candidate !== "");

    return value as string | undefined;
};

/**
 * The binding name an entry declares under `keys`, or none. A name that is
 * present but not a string is a mistake in the config, not a missing name, so it
 * is recorded under `field.key` and answered as `wrongType` — the caller skips
 * the entry without also reporting it as unnamed.
 */
const bindingNameOf = (
    entry: Record<string, unknown>,
    keys: ReadonlyArray<string> | string | undefined,
    field: string,
    malformed: Set<string>,
): { name?: string; wrongType: boolean } => {
    const name = readString(entry, keys);

    if (name !== undefined) {
        return { name, wrongType: false };
    }

    const wrongType = (typeof keys === "string" ? [keys] : (keys ?? [])).find((key) => {
        const value = entry[key];

        return value !== undefined && value !== null && typeof value !== "string";
    });

    if (wrongType !== undefined) {
        malformed.add(`${field}.${wrongType}`);
    }

    return { wrongType: wrongType !== undefined };
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The object entries of an array-shaped section. A section that is not an array,
 * or an entry that is not an object, is recorded under `key` and skipped. An
 * absent (or `null`) section is simply empty.
 */
const entriesOf = (value: unknown, key: string, malformed: Set<string>): Record<string, unknown>[] => {
    if (value === undefined || value === null) {
        return [];
    }

    if (!Array.isArray(value)) {
        malformed.add(key);

        return [];
    }

    const entries = value.filter((entry) => isRecord(entry));

    if (entries.length !== value.length) {
        malformed.add(key);
    }

    return entries;
};

/** The strings of a list-valued key, recorded and skipped the same way as {@link entriesOf}. */
const stringsOf = (value: unknown, key: string, malformed: Set<string>): string[] => {
    if (value === undefined || value === null) {
        return [];
    }

    if (!Array.isArray(value)) {
        malformed.add(key);

        return [];
    }

    const strings = value.filter((entry): entry is string => typeof entry === "string");

    if (strings.length !== value.length) {
        malformed.add(key);
    }

    return strings;
};

/** An object-shaped section, or `{}` — recording `key` when it is present but not an object. */
const recordOf = (value: unknown, key: string, malformed: Set<string>): Record<string, unknown> => {
    if (isRecord(value)) {
        return value;
    }

    if (value !== undefined && value !== null) {
        malformed.add(key);
    }

    return {};
};

/** A string-valued top-level setting, recording `key` when it is present but not a string. */
const stringOf = (value: unknown, key: string, malformed: Set<string>): string | undefined => {
    if (typeof value === "string") {
        return value;
    }

    if (value !== undefined && value !== null) {
        malformed.add(key);
    }

    return undefined;
};

/** The table-driven sections: one binding per array entry. */
const collectArrayBindings = (config: Record<string, unknown>, unnamed: string[], malformed: Set<string>): BindingRequirement[] => {
    const out: BindingRequirement[] = [];

    for (const section of ARRAY_SECTIONS) {
        for (const raw of entriesOf(config[section.field], section.field, malformed)) {
            const { name: binding, wrongType } = bindingNameOf(raw, section.bindingKey, section.field, malformed);

            if (wrongType) {
                continue;
            }

            // A section entry with no binding name has nothing a Worker can read
            // off `env`. Emitting `{"binding": ""}` would hand an IaC program a
            // resource it cannot wire, so it is reported instead — the same
            // "surface it, never invent it" rule the `unknown` list follows.
            if (binding === undefined) {
                unnamed.push(section.field);
                continue;
            }

            out.push({
                binding,
                className: readString(raw, "class_name"),
                resource: readString(raw, section.resourceKey),
                resourceId: readString(raw, section.resourceIdKey),
                type: section.type,
            });
        }
    }

    return out;
};

/** Durable Objects — the only section whose storage mode is declared elsewhere (`migrations`). */
const collectDurableObjectBindings = (config: Record<string, unknown>, unnamed: string[], malformed: Set<string>): BindingRequirement[] => {
    const sqlite = new Set(
        entriesOf(config["migrations"], "migrations", malformed).flatMap((migration) =>
            stringsOf(migration["new_sqlite_classes"], "migrations.new_sqlite_classes", malformed),
        ),
    );
    const durableObjects = recordOf(config["durable_objects"], "durable_objects", malformed);
    const out: BindingRequirement[] = [];

    for (const entry of entriesOf(durableObjects["bindings"], "durable_objects.bindings", malformed)) {
        const { name: binding, wrongType } = bindingNameOf(entry, "name", "durable_objects.bindings", malformed);

        if (wrongType) {
            continue;
        }

        if (binding === undefined) {
            unnamed.push("durable_objects");
            continue;
        }

        const className = readString(entry, "class_name");

        out.push({
            binding,
            className,
            // Only meaningful for a class this Worker defines; a `script_name`
            // binding points at another Worker's class, whose storage mode is
            // that Worker's business.
            sqlite: entry["script_name"] === undefined && className !== undefined ? sqlite.has(className) : undefined,
            type: "durable_object",
        });
    }

    return out;
};

/** Queues — the one section producing two kinds, only one of which is an `env` binding. */
const collectQueueBindings = (config: Record<string, unknown>, unnamed: string[], malformed: Set<string>): BindingRequirement[] => {
    const queues = recordOf(config["queues"], "queues", malformed);
    const out: BindingRequirement[] = [];

    for (const entry of entriesOf(queues["producers"], "queues.producers", malformed)) {
        const { name: binding, wrongType } = bindingNameOf(entry, "binding", "queues.producers", malformed);

        if (wrongType) {
            continue;
        }

        if (binding === undefined) {
            unnamed.push("queues.producers");
            continue;
        }

        out.push({ binding, resource: readString(entry, "queue"), type: "queue_producer" });
    }

    // A consumer has no `env` binding — it is a subscription. `binding` carries
    // the queue name so the entry still has a stable identity to sort and diff on.
    for (const entry of entriesOf(queues["consumers"], "queues.consumers", malformed)) {
        const { name: queue, wrongType: queueWrongType } = bindingNameOf(entry, "queue", "queues.consumers", malformed);

        if (queueWrongType) {
            continue;
        }

        if (queue === undefined) {
            unnamed.push("queues.consumers");
            continue;
        }

        out.push({ binding: queue, resource: queue, type: "queue_consumer" });
    }

    return out;
};

/**
 * Workflows declared in wrangler `exports` — how Lunora declares its workflows
 * and agents. Reached as `ctx.exports.<Class>`, so the requirement's `binding`
 * is the class key. Any other export type is not modelled here and is reported
 * in `unknown` rather than dropped.
 */
const collectWorkflowExports = (config: Record<string, unknown>, unmodelled: string[], malformed: Set<string>): BindingRequirement[] =>
    Object.entries(recordOf(config["exports"], "exports", malformed)).flatMap(([className, entry]) => {
        if (!isRecord(entry) || entry["type"] !== "workflow") {
            unmodelled.push(`exports.${className}`);

            return [];
        }

        return [{ binding: className, className, resource: readString(entry, "name"), type: "workflow" as const }];
    });

/** The `{ binding }` sections; one with a binding that is not a string is malformed rather than a requirement. */
const collectSingletonBindings = (config: Record<string, unknown>, malformed: Set<string>): BindingRequirement[] =>
    SINGLETON_SECTIONS.flatMap((section) => {
        const { binding } = recordOf(config[section.field], section.field, malformed);

        if (binding === undefined) {
            return [];
        }

        if (typeof binding !== "string") {
            malformed.add(`${section.field}.binding`);

            return [];
        }

        return [{ binding, type: section.type }];
    });

const collectBindings = (config: Record<string, unknown>, unnamed: string[], unmodelled: string[], malformed: Set<string>): BindingRequirement[] => [
    ...collectWorkflowExports(config, unmodelled, malformed),
    ...collectArrayBindings(config, unnamed, malformed),
    ...collectDurableObjectBindings(config, unnamed, malformed),
    ...collectQueueBindings(config, unnamed, malformed),
    ...collectSingletonBindings(config, malformed),
];

/**
 * Build the manifest for a parsed `wrangler.jsonc`.
 *
 * Pure: reads nothing and writes nothing, so the caller decides where the
 * document lands and the mapping stays testable as a plain object comparison.
 *
 * Total over any parsed JSON: the config is user-edited and read on every
 * `lunora dev` start, so a section of the wrong shape lands in
 * {@link BindingManifest.malformed} instead of throwing.
 * @param config The parsed, already-reconciled `wrangler.jsonc`.
 * @returns the requirements document.
 */
const buildBindingManifest = (config: ManifestConfigShape): BindingManifest => {
    // Entries this run could not name. Reported alongside the unmodelled
    // sections, for the same reason: an under-provisioned deploy must be visible
    // here rather than at runtime.
    const unnamed: string[] = [];
    const unmodelled: string[] = [];
    const malformed = new Set<string>();
    const source = recordOf(config, "(wrangler config)", malformed);
    const bindings = collectBindings(source, unnamed, unmodelled, malformed)
        .map((requirement) => compact(requirement))
        .toSorted((a, b) => compareCodeUnits(a.type, b.type) || compareCodeUnits(a.binding, b.binding));

    const unknown = [
        ...Object.keys(source).filter((field) => !NON_BINDING_FIELDS.has(field) && !KNOWN_BINDING_FIELDS.has(field)),
        ...unnamed.map((field) => `${field} (entry with no binding name)`),
        ...unmodelled,
    ].toSorted(compareCodeUnits);

    const compatibilityDate = stringOf(source["compatibility_date"], "compatibility_date", malformed);
    const flags = source["compatibility_flags"];
    const compatibilityFlags = flags === undefined || flags === null ? undefined : stringsOf(flags, "compatibility_flags", malformed);
    const crons = stringsOf(recordOf(source["triggers"], "triggers", malformed)["crons"], "triggers.crons", malformed);
    const name = stringOf(source["name"], "name", malformed);
    const variableNames = Object.keys(recordOf(source["vars"], "vars", malformed)).toSorted(compareCodeUnits);

    return {
        bindings,
        ...(compatibilityDate === undefined ? {} : { compatibilityDate }),
        ...(compatibilityFlags === undefined ? {} : { compatibilityFlags }),
        crons,
        malformed: [...malformed].toSorted(compareCodeUnits),
        ...(name === undefined ? {} : { name }),
        unknown,
        vars: variableNames,
        version: BINDING_MANIFEST_VERSION,
    };
};

export { BINDING_MANIFEST_VERSION, buildBindingManifest };
export type { BindingManifest, BindingRequirement, ManifestConfigShape };
