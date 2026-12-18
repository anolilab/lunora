/**
 * Translate a `wrangler.jsonc` into an [Alchemy 2](https://alchemy.run) program.
 *
 * # Why translate rather than ask for a second config
 *
 * `wrangler.jsonc` is already the source of truth for what an app needs, and
 * Lunora already infers and reconciles it — `inferLunoraBindings` decides that
 * a project needs a shard namespace and a bucket, `reconcileWranglerBindings`
 * writes them. Asking a developer to restate all of that in an
 * `alchemy.run.ts` would give the project two sources of truth that drift, and
 * the drift would surface as a deploy that provisions something the app does
 * not bind.
 *
 * So Alchemy is an output, not a thing to configure: read the config, emit the
 * program, run it with `alchemy deploy alchemy.run.ts --stage <stage>`.
 *
 * # Why Alchemy 2
 *
 * Lunora Cloud provisions tenant Workers with Alchemy 2
 * (`apps/cloud/containers/provision`). Emitting the same version means a
 * project can move between the managed platform and its own account — or run
 * both — with one tool and one resource model.
 *
 * # Why this emits source rather than calling Alchemy
 *
 * Alchemy 2 is an Effect program with a Node-shaped engine (rolldown, `fs`, a
 * state store). `@lunora/config` is imported by `@lunora/vite`, so importing
 * Alchemy here would push that tree into every project that merely wanted to
 * read `lunora.config.*`, and into any bundle targeting workerd — where none
 * of it survives.
 *
 * Emitting text keeps this module pure and dependency-free. Alchemy is invoked
 * as a CLI against the generated file, so it only has to exist on the machine
 * that deploys (`alchemy` and `@alchemy.run/cloudflare` at `2.0.0-beta.88`
 * with `effect@4.2.1`: the pins the emitted header and the eject README name,
 * which are the repo's `catalog:cloudflare` set).
 * The provision box pins its own, older pair; the Cloudflare provider moved
 * out of `alchemy/Cloudflare` between the two, so the emitted imports follow
 * the newer one.
 *
 * # Adoption, not re-creation
 *
 * A project translated from an existing `wrangler.jsonc` already *has* its D1
 * database and its bucket, with data in them. Alchemy 2 decides this in its
 * planner (`Plan.ts`): with no state for a resource it calls the provider's
 * `read`, which looks the resource up by its physical name. D1, KV, R2, Queue
 * and Vectorize carry no ownership tags, so a match is adopted silently. A
 * Worker is tagged, and an untagged one (deployed by wrangler) reads as
 * `Unowned` — the planner then fails with `OwnedBySomeoneElse` unless the
 * adopt policy is on (`AdoptPolicy.ts`).
 *
 * So the emitted stack body is piped through `AdoptPolicy.adopt(true)`: the
 * in-program equivalent of `alchemy deploy --adopt`, captured on every
 * resource at registration. Every resource also gets an explicit `name` (or
 * KV `title`) taken from the config, because that name is what `read` matches
 * on — a generated name would never match and Alchemy would create alongside.
 *
 * KV is the one gap: Alchemy adopts a namespace by title, and wrangler records
 * only its id. The binding name stands in for the title, with a comment in the
 * emitted source saying to set the real one before deploying to an account
 * that already has the namespace.
 */
import { isSecretKeyName } from "../../../../shared/secret-key";
import type { WranglerObservability, WranglerObservabilityTraces, WranglerQueueConsumer } from "./wrangler-config";
import { DEFAULT_OBSERVABILITY } from "./wrangler-config";

/** A Durable Object binding as `wrangler.jsonc` spells it. */
interface WranglerDurableObjectBinding {
    class_name?: string;
    name?: string;
    script_name?: string;
}

/** The slice of `wrangler.jsonc` that translates into Alchemy resources. */
interface WranglerConfigShape {
    ai?: { binding?: string };
    analytics_engine_datasets?: ReadonlyArray<{ binding?: string; dataset?: string }>;
    /** Static assets. Alchemy 2 always binds them as `ASSETS`. */
    assets?: { binding?: string; directory?: string; html_handling?: string; not_found_handling?: string; run_worker_first?: boolean | ReadonlyArray<string> };
    browser?: { binding?: string };
    compatibility_date?: string;
    compatibility_flags?: ReadonlyArray<string>;
    d1_databases?: ReadonlyArray<{ binding?: string; database_id?: string; database_name?: string; jurisdiction?: string }>;
    durable_objects?: { bindings?: ReadonlyArray<WranglerDurableObjectBinding> };
    hyperdrive?: ReadonlyArray<{ binding?: string; id?: string }>;
    images?: { binding?: string };
    kv_namespaces?: ReadonlyArray<{ binding?: string; id?: string }>;
    main?: string;
    /** `new_sqlite_classes` marks which DO classes get SQLite storage. */
    migrations?: ReadonlyArray<{ new_classes?: ReadonlyArray<string>; new_sqlite_classes?: ReadonlyArray<string>; tag?: string }>;
    name?: string;
    observability?: WranglerObservability;
    queues?: { consumers?: ReadonlyArray<WranglerQueueConsumer>; producers?: ReadonlyArray<{ binding?: string; queue?: string }> };
    r2_buckets?: ReadonlyArray<{ binding?: string; bucket_name?: string; jurisdiction?: string }>;
    tail_consumers?: ReadonlyArray<{ environment?: string; service?: string }>;
    triggers?: { crons?: ReadonlyArray<string> };
    vars?: Readonly<Record<string, unknown>>;
    vectorize?: ReadonlyArray<{ binding?: string; index_name?: string }>;
    workers_dev?: boolean;
    workflows?: ReadonlyArray<{ binding?: string; class_name?: string; name?: string; script_name?: string }>;
}

/** How {@link wranglerToAlchemy} shapes the program. */
interface AlchemyOptions {
    /** Declare the provisioned resources only (no Worker, no queue consumers) and return the ids to paste into `wrangler.jsonc`. */
    resourcesOnly?: boolean;
}

/** What the translation could not carry over, so the caller can say so out loud. */
interface AlchemyTranslation {
    /**
     * The D1 bindings whose `databaseId` a resources-only program returns, so the caller can name the variable each one goes into.
     * Empty for the full program, which returns its URL, and for a database the app already has an id for.
     */
    d1Ids: ReadonlyArray<string>;

    /** The emitted program source (`alchemy.run.ts`). */
    source: string;

    /**
     * What `wrangler.jsonc` holds that this translation drops, or carries only in part.
     *
     * Reported rather than silently omitted: a deploy that quietly loses a
     * service binding produces a worker whose `env.AUTH` is undefined at
     * runtime, and nothing in the build says why. Entries that were carried with a caveat (a name Alchemy would have to
     * guess, a credential copied into source) are listed too, because the operator has to act on them.
     */
    unsupported: ReadonlyArray<string>;
}

/**
 * JSON-encode for embedding in emitted source. Every config value that reaches the program goes through here, comments included:
 * `wrangler.jsonc` is data from whoever last edited it, so a value is never spliced in raw, where a newline or a quote could end a
 * comment or a string and start code. U+2028 and U+2029 are escaped on top of JSON's own rules: JSON leaves them raw, and
 * JavaScript ends a `//` comment at either. `JSON.stringify(undefined)` is `undefined` at runtime, whatever its type says, and
 * interpolated into the program it reads `undefined`, which is what this keeps returning for it.
 */
const literal = (value: unknown): string =>
    (JSON.stringify(value) as string | undefined)?.replaceAll("\u2028", String.raw`\u2028`).replaceAll("\u2029", String.raw`\u2029`) ?? "undefined";

/**
 * Whether a binding name can be emitted as a bare object key / identifier.
 *
 * A binding is an env var name, so in practice it is `SCREAMING_SNAKE` — but
 * nothing enforces that, and a name with a hyphen would emit a program that
 * does not parse. Quoting the odd ones keeps the emitter total.
 */
const SAFE_IDENTIFIER = /^[A-Z_a-z][\w$]*$/u;

/**
 * Words an identifier cannot be, so `const class = …` or a shorthand `default,` would not parse. A property key may still be one.
 * `eval` and `arguments` are in: a module is strict, and strict mode forbids declaring either.
 */
const RESERVED_WORDS: ReadonlySet<string> = new Set(
    "arguments await break case catch class const continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield".split(
        " ",
    ),
);

const isSafeIdentifier = (name: string): boolean => SAFE_IDENTIFIER.test(name);

/** Whether `name` can stand as a local const or a shorthand property: well-formed, and not a reserved word. */
const isBareIdentifier = (name: string): boolean => isSafeIdentifier(name) && !RESERVED_WORDS.has(name);

/** The local const an emitted resource would bind to; distinct names can map to the same one (see `Emission.claim`). */
const localName = (binding: string): string => (isBareIdentifier(binding) ? binding : `binding_${binding.replaceAll(/\W/gu, "_")}`);

/**
 * An object key for `binding`. `__proto__` is computed: written as a plain key it sets the object's prototype instead of adding a
 * property, so the binding would be lost.
 */
const objectKey = (binding: string): string => {
    if (binding === "__proto__") {
        return `[${literal(binding)}]`;
    }

    return isSafeIdentifier(binding) ? binding : literal(binding);
};

/** Names the emitted program declares itself, which a resource const must not shadow or redeclare. */
const PROGRAM_NAMES = ["AdoptPolicy", "Cloudflare", "Effect", "Stack", "localState", "worker"];

/**
 * One entry of the worker's `env` object.
 *
 * Emits shorthand (`DB,`) when the binding name is already the local const —
 * the generated file gets read by humans debugging a deploy, and `DB: DB` is
 * noise.
 */
const envEntry = (binding: string, value: string): string =>
    isBareIdentifier(binding) && value === binding ? `${binding},` : `${objectKey(binding)}: ${value},`;

/**
 * The set of Durable Object classes that use SQLite storage.
 *
 * Wrangler records it once per migration entry, so it is accumulated across
 * all of them rather than read off the newest — a class introduced in `v1` is
 * still SQLite-backed at `v3`.
 */
const sqliteClasses = (config: WranglerConfigShape): ReadonlySet<string> => {
    const classes = new Set<string>();

    for (const migration of config.migrations ?? []) {
        for (const className of migration.new_sqlite_classes ?? []) {
            classes.add(className);
        }
    }

    return classes;
};

/** Sections this translation emits, or deliberately has no use for. Anything else is reported. */
const HANDLED_FIELDS = new Set([
    "$schema",
    "ai",
    "analytics_engine_datasets",
    "assets",
    "browser",
    "compatibility_date",
    "compatibility_flags",
    "d1_databases",
    "durable_objects",
    "images",
    "kv_namespaces",
    "main",
    "migrations",
    "name",
    "observability",
    "queues",
    "r2_buckets",
    "tail_consumers",
    "triggers",
    "vars",
    "vectorize",
    "workers_dev",
    "workflows",
]);

/**
 * Why a section the translation does not carry is reported. Fields listed in `HANDLED_FIELDS` are emitted; these are the others, which
 * the program leaves out or carries only in part, or that a resources-only program omits by design.
 */
const UNSUPPORTED_REASONS: Readonly<Record<string, string>> = {
    account_id: "account_id (the program selects the account through CLOUDFLARE_ACCOUNT_ID, so deploy it with that account's id)",
    hyperdrive: "hyperdrive (Alchemy creates a Hyperdrive config from origin credentials wrangler.jsonc does not carry)",
    keep_vars: "keep_vars (not emitted, and whether Alchemy keeps dashboard-set vars on deploy is not checked)",
    minify: "minify (not emitted: the program does not set the Worker's bundle minification)",
};

/**
 * Accumulates the emitted program as it is built: resource declarations,
 * `env` entries, and whatever gets reported.
 */
interface Emission {
    /**
     * Reserve a local const named `base`, or `base_2`, `base_3`, … when that is
     * taken: `foo-bar` and `binding_foo_bar` both sanitise to
     * `binding_foo_bar`, and a duplicate `const` does not compile.
     */
    claim: (base: string) => string;
    /** The D1 bindings whose `databaseId` the program returns. */
    d1Ids: string[];
    env: string[];
    /** `binding: resource.idProperty` entries for the resources whose id wrangler.jsonc needs pasted back (D1, KV). */
    ids: string[];
    /** Statements after the worker (queue consumers need its script name). */
    post: string[];
    resources: string[];
    unsupported: string[];
}

/** A real D1 id. Eject and `lunora init` leave a `<create with: …>` placeholder there, which names no database yet. */
const D1_DATABASE_ID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;

/**
 * `wrangler.jsonc` is hand-edited, so the value is whatever JSON it holds. Dropping a malformed one would create the
 * resource in the default jurisdiction, which cannot be changed afterwards, so it stops generation instead.
 */
const jurisdictionProp = (jurisdiction: unknown, resource: string): string => {
    if (jurisdiction === undefined) {
        return "";
    }

    if (typeof jurisdiction !== "string") {
        throw new TypeError(`${resource}.jurisdiction must be a string, got ${JSON.stringify(jurisdiction)}`);
    }

    return `, jurisdiction: ${literal(jurisdiction)}`;
};

/** Whether a config name is set: a blank one names nothing, so adoption would fall back to the binding. */
const isNamed = (name: unknown): name is string => typeof name === "string" && name.trim() !== "";

/**
 * How a D1 entry names its database. `guessed` is a real id with no name: adoption would look the database up by the binding name,
 * so the id Alchemy returned could name another one.
 */
const d1Naming = (d1: { binding?: string; database_id?: unknown; database_name?: string }): { guessed: boolean; named: boolean } => {
    const named = isNamed(d1.database_name);

    return { guessed: !named && D1_DATABASE_ID.test(String(d1.database_id)) && d1.binding !== undefined, named };
};

/** The bucket a wrangler entry names. Without one, Alchemy would look for a bucket named after the binding, which is said out loud. */
const r2BucketName = (r2: { binding?: string; bucket_name?: string }, out: Emission): string | undefined => {
    if (isNamed(r2.bucket_name)) {
        return r2.bucket_name;
    }

    if (r2.binding !== undefined) {
        out.unsupported.push(
            `r2_buckets ${JSON.stringify(r2.binding)} (no bucket_name, so Alchemy would look for a bucket named ${JSON.stringify(r2.binding)})`,
        );
    }

    return r2.binding;
};

/**
 * What the program cannot carry for one D1 entry, reported, and whether its id is one the program returns. A guessed id is not: the app
 * already has that database's id, and a lookup by a guessed name could hand back another database to paste over it.
 */
const d1Entry = (d1: { binding?: string; database_id?: unknown; database_name?: string }, out: Emission): { guessed: boolean; named: boolean } => {
    const naming = d1Naming(d1);
    const { binding } = d1;

    if (binding !== undefined) {
        // Migrations are not in wrangler.jsonc, so no program can apply them: a fresh database is created empty.
        out.unsupported.push(
            `d1_databases ${JSON.stringify(binding)} (the program applies no SQL migrations: run lunora migrate apply once the Worker is deployed)`,
        );

        if (naming.guessed) {
            // `JSON.stringify` keeps a hand-edited multiline binding on one line, since this lands in the eject README.
            out.unsupported.push(
                `d1_databases ${JSON.stringify(binding)} (has a database_id but no database_name, so Alchemy would look for a database named ${JSON.stringify(binding)})`,
            );
        } else {
            out.d1Ids.push(binding);
        }
    }

    return naming;
};

/** D1, R2, KV, Queue producers and Vectorize: declared by physical name so `read` adopts an existing one. */
const emitProvisioned = (config: WranglerConfigShape, out: Emission): Map<string, string> => {
    const queueConsts = new Map<string, string>();
    const declare = (binding: string | undefined, construct: string, props: string, comment?: string, idProperty?: string): string | undefined => {
        if (binding === undefined) {
            return undefined;
        }

        if (comment !== undefined) {
            out.resources.push(`// ${comment}`);
        }

        const name = out.claim(localName(binding));

        out.resources.push(`const ${name} = yield* Cloudflare.${construct}(${literal(binding)}, ${props});`);
        out.env.push(envEntry(binding, name));

        if (idProperty !== undefined) {
            out.ids.push(`${objectKey(binding)}: ${name}.${idProperty}`);
        }

        return name;
    };

    // A jurisdiction cannot change after creation, and an R2 bucket name is unique only within
    // its jurisdiction, so leaving it out would create (or adopt) the wrong resource.
    for (const d1 of config.d1_databases ?? []) {
        // Adoption matches the physical name, which wrangler only records here as `database_name`. Without it (or with a
        // blank one) the binding name stands in, and a database named differently would be created next to the real one
        // or the wrong one adopted.
        const { guessed, named } = d1Entry(d1, out);

        declare(
            d1.binding,
            "D1.Database",
            `{ name: ${literal(named ? d1.database_name : d1.binding)}${jurisdictionProp(d1.jurisdiction, `d1_databases ${JSON.stringify(d1.binding ?? "")}`)} }`,
            undefined,
            // The app already has this database's id, so there is none to paste back, and a guessed one must not replace it.
            guessed ? undefined : "databaseId",
        );
    }

    for (const r2 of config.r2_buckets ?? []) {
        declare(
            r2.binding,
            "R2.Bucket",
            `{ name: ${literal(r2BucketName(r2, out))}${jurisdictionProp(r2.jurisdiction, `r2_buckets ${JSON.stringify(r2.binding ?? "")}`)} }`,
        );
    }

    for (const kv of config.kv_namespaces ?? []) {
        declare(
            kv.binding,
            "KV.Namespace",
            `{ title: ${literal(kv.binding)} }`,
            `Adopted by title, and wrangler records only the id: set the namespace's real title here before deploying to an account that has it.`,
            "namespaceId",
        );
    }

    for (const producer of config.queues?.producers ?? []) {
        const name = declare(producer.binding, "Queues.Queue", `{ name: ${literal(producer.queue ?? producer.binding)} }`);

        if (name !== undefined && producer.queue !== undefined) {
            queueConsts.set(producer.queue, name);
        }
    }

    for (const index of config.vectorize ?? []) {
        declare(
            index.binding,
            "Vectorize.Index",
            `{ name: ${literal(index.index_name ?? index.binding)} }`,
            "Adopts the existing index; to create it fresh, add its `dimensions` and `metric` (wrangler.jsonc does not carry them).",
        );
    }

    return queueConsts;
};

/** The binding-only kinds: nothing to provision, an `env` descriptor each. */
const emitBindingOnly = (config: WranglerConfigShape, out: Emission): void => {
    for (const dataset of config.analytics_engine_datasets ?? []) {
        if (dataset.binding !== undefined) {
            out.env.push(
                envEntry(
                    dataset.binding,
                    `Cloudflare.AnalyticsEngine.Dataset(${literal(dataset.binding)}, { dataset: ${literal(dataset.dataset ?? dataset.binding)} })`,
                ),
            );
        }
    }

    for (const [section, construct] of [
        [config.ai, "Workers.AI"],
        [config.browser, "Workers.Browser"],
        [config.images, "Images.Images"],
    ] as const) {
        if (section?.binding !== undefined) {
            out.env.push(envEntry(section.binding, `Cloudflare.${construct}(${literal(section.binding)})`));
        }
    }
};

/** Durable Objects, hosted here or (with `script_name`) by another Worker. */
const emitDurableObjects = (config: WranglerConfigShape, out: Emission): void => {
    const sqlite = sqliteClasses(config);

    for (const durableObject of config.durable_objects?.bindings ?? []) {
        if (durableObject.name === undefined || durableObject.class_name === undefined) {
            continue;
        }

        const scriptName = durableObject.script_name === undefined ? "" : `, scriptName: ${literal(durableObject.script_name)}`;

        // Alchemy 2 derives the migration itself: an existing class is matched
        // by binding name, a new one is always created SQLite-backed. So only a
        // KV-backed class this Worker hosts needs saying out loud.
        if (durableObject.script_name === undefined && !sqlite.has(durableObject.class_name)) {
            out.env.push(
                `// ${literal(durableObject.class_name)} is KV-backed in wrangler.jsonc; Alchemy 2 keeps an existing class as-is but creates a new one SQLite-backed.`,
            );
        }

        out.env.push(
            envEntry(
                durableObject.name,
                `Cloudflare.Workers.DurableObject(${literal(durableObject.name)}, { className: ${literal(durableObject.class_name)}${scriptName} })`,
            ),
        );
    }
};

/** Workflows, registered under the name Alchemy derives from the host script and class. */
const emitWorkflows = (config: WranglerConfigShape, out: Emission): void => {
    for (const workflow of config.workflows ?? []) {
        if (workflow.binding === undefined) {
            continue;
        }

        const className = workflow.class_name ?? workflow.binding;
        const scriptName = workflow.script_name === undefined ? "" : `, scriptName: ${literal(workflow.script_name)}`;

        // Alchemy names a Workflow `<script>-<class>-<hash>`, not wrangler's `name`.
        if (workflow.name !== undefined) {
            out.env.push(`// Workflow ${literal(workflow.name)}: Alchemy 2 registers it under its own derived name, so instances of the old one stay there.`);
        }

        out.env.push(envEntry(workflow.binding, `Cloudflare.Workflows.Workflow(${literal(className)}, { className: ${literal(className)}${scriptName} })`));
    }
};

/**
 * Queue consumers attach the Worker to a queue after it exists. A consumed
 * queue with no producer binding is declared here, adopted by name like the
 * rest.
 */
const emitConsumers = (config: WranglerConfigShape, queueConsts: Map<string, string>, out: Emission): void => {
    for (const consumer of config.queues?.consumers ?? []) {
        if (consumer.queue === undefined) {
            continue;
        }

        // A pull consumer has no Worker to attach; it is read over HTTP.
        if (consumer.type === "http_pull") {
            out.unsupported.push(`queues.consumers "${consumer.queue}" (http_pull)`);

            continue;
        }

        let queueConst = queueConsts.get(consumer.queue);

        if (queueConst === undefined) {
            queueConst = out.claim(`queue_${consumer.queue.replaceAll(/\W/gu, "_")}`);
            queueConsts.set(consumer.queue, queueConst);
            out.resources.push(`const ${queueConst} = yield* Cloudflare.Queues.Queue(${literal(consumer.queue)}, { name: ${literal(consumer.queue)} });`);
        }

        const settings = Object.entries({
            batchSize: consumer.max_batch_size,
            maxConcurrency: consumer.max_concurrency,
            maxRetries: consumer.max_retries,
            maxWaitTimeMs: consumer.max_batch_timeout === undefined ? undefined : consumer.max_batch_timeout * 1000,
            retryDelay: consumer.retry_delay,
        }).filter(([, value]) => value !== undefined);

        const props = [
            `queueId: ${queueConst}.queueId`,
            "scriptName: worker.workerName",
            consumer.dead_letter_queue === undefined ? undefined : `deadLetterQueue: ${literal(consumer.dead_letter_queue)}`,
            settings.length === 0 ? undefined : `settings: { ${settings.map(([key, value]) => `${key}: ${literal(value)}`).join(", ")} }`,
        ].filter((prop): prop is string => prop !== undefined);

        out.post.push(`yield* Cloudflare.Queues.Consumer(${literal(`${consumer.queue}-consumer`)}, { ${props.join(", ")} });`);
    }
};

/** A config section that holds something: not absent and not an empty list. */
const isPresent = (value: unknown): boolean => value !== undefined && !(Array.isArray(value) && value.length === 0);

/** Everything present in the config that no emitter above consumed. */
const collectUnsupported = (config: WranglerConfigShape, out: Emission): void => {
    for (const [field, value] of Object.entries(config)) {
        if (HANDLED_FIELDS.has(field) || !isPresent(value)) {
            continue;
        }

        out.unsupported.push(UNSUPPORTED_REASONS[field] ?? field);
    }

    if (config.assets?.binding !== undefined && config.assets.binding !== "ASSETS") {
        out.unsupported.push(`assets.binding "${config.assets.binding}" (Alchemy 2 always binds assets as ASSETS)`);
    }
};

/** `{ key: value, … }` source for the entries that are set, or `undefined` when none are. */
const objectLiteral = (entries: Readonly<Record<string, string | undefined>>): string | undefined => {
    const set = Object.entries(entries).filter((entry): entry is [string, string] => entry[1] !== undefined);

    return set.length === 0 ? undefined : `{ ${set.map(([key, value]) => `${key}: ${value}`).join(", ")} }`;
};

const observabilityChannel = (channel: WranglerObservabilityTraces): Record<string, string | undefined> => {
    return {
        destinations: channel.destinations === undefined ? undefined : literal(channel.destinations),
        headSamplingRate: channel.head_sampling_rate === undefined ? undefined : literal(channel.head_sampling_rate),
        persist: channel.persist === undefined ? undefined : literal(channel.persist),
    };
};

/**
 * The worker's `observability` prop.
 *
 * Emitted whenever wrangler.jsonc has the block: without the prop Alchemy
 * applies its own default (logs on, every request sampled), so a project that
 * lowered its sampling or turned logs off would deploy at that default.
 * Alchemy writes the script-upload metadata, which has no field for
 * `redact_query_string` or `issues` — those are reported, since dropping the
 * redaction silently puts every emailed `?token=` into Workers Logs.
 */
const emitObservability = (observability: WranglerObservability | undefined, out: Emission): string | undefined => {
    if (observability === undefined) {
        return undefined;
    }

    if (observability.redact_query_string === true) {
        out.unsupported.push("observability.redact_query_string (Alchemy 2 cannot set it; enable query-string redaction in the dashboard)");
    }

    if (observability.issues !== undefined) {
        out.unsupported.push("observability.issues (Alchemy 2 cannot set it; configure Workers Issues in the dashboard)");
    }

    // The API requires `enabled` (and `invocationLogs` on logs); wrangler
    // leaves them optional. A present block without the switch is on, as
    // the sampling resolver reads it, so `{}` or a sampling-only
    // block keeps request logs instead of deploying them off.
    const enabled = observability.enabled ?? DEFAULT_OBSERVABILITY.enabled;
    const { logs, traces } = observability;

    return objectLiteral({
        enabled: literal(enabled),
        headSamplingRate: observability.head_sampling_rate === undefined ? undefined : literal(observability.head_sampling_rate),
        logs:
            logs === undefined
                ? undefined
                : objectLiteral({
                      enabled: literal(logs.enabled ?? enabled),
                      invocationLogs: literal(logs.invocation_logs ?? true),
                      ...observabilityChannel(logs),
                  }),
        traces:
            traces === undefined
                ? undefined
                : objectLiteral({ enabled: traces.enabled === undefined ? undefined : literal(traces.enabled), ...observabilityChannel(traces) }),
    });
};

/**
 * The services to attach as tail consumers. Alchemy resolves a consumer to its script name alone, so an entry that names an
 * `environment` is reported instead: the bare service would attach a different Worker than the config named.
 */
const emitTailConsumers = (config: WranglerConfigShape, out: Emission): string[] => {
    const services: string[] = [];

    for (const consumer of config.tail_consumers ?? []) {
        if (consumer.service === undefined) {
            continue;
        }

        if (consumer.environment === undefined) {
            services.push(consumer.service);
        } else if (isNamed(consumer.environment)) {
            out.unsupported.push(
                `tail_consumers ${JSON.stringify(consumer.service)} (environment ${JSON.stringify(consumer.environment)}: Alchemy 2 attaches a tail consumer by script name only)`,
            );
        } else {
            out.unsupported.push(
                `tail_consumers ${JSON.stringify(consumer.service)} (environment ${JSON.stringify(consumer.environment)} is not a name, so the consumer was left off: correct or remove it)`,
            );
        }
    }

    return services;
};

/** The worker's props, one line each, omitting what the config does not set. */
const workerProps = (
    config: WranglerConfigShape,
    workerName: string,
    env: ReadonlyArray<string>,
    observability: string | undefined,
    tailConsumers: ReadonlyArray<string>,
): string[] => {
    const { assets } = config;
    const assetsProps =
        assets?.directory === undefined
            ? undefined
            : Object.entries({
                  directory: assets.directory,
                  htmlHandling: assets.html_handling,
                  notFoundHandling: assets.not_found_handling,
                  runWorkerFirst: assets.run_worker_first,
              })
                  .filter(([, value]) => value !== undefined)
                  .map(([key, value]) => `${key}: ${literal(value)}`)
                  .join(", ");
    const compatibility = Object.entries({
        date: config.compatibility_date,
        flags: config.compatibility_flags?.length ? config.compatibility_flags : undefined,
    })
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => `${key}: ${literal(value)}`);

    return [
        `name: ${literal(workerName)},`,
        config.main === undefined ? undefined : `main: ${literal(config.main)},`,
        assetsProps === undefined ? undefined : `assets: { ${assetsProps} },`,
        compatibility.length === 0 ? undefined : `compatibility: { ${compatibility.join(", ")} },`,
        config.triggers?.crons === undefined || config.triggers.crons.length === 0 ? undefined : `crons: ${literal(config.triggers.crons)},`,
        tailConsumers.length === 0 ? undefined : `tailConsumers: ${literal(tailConsumers)},`,
        config.workers_dev === undefined ? undefined : `workersDev: ${literal(config.workers_dev)},`,
        observability === undefined ? undefined : `observability: ${observability},`,
        env.length === 0 ? undefined : `env: {\n                ${env.join("\n                ")}\n            },`,
    ].filter((line): line is string => line !== undefined);
};

/** What a resources-only program still leaves out of the resources it covers: a Hyperdrive config, named environments, and the account the config names. */
const RESOURCE_ONLY_OMISSIONS = ["hyperdrive", "env", "account_id"] as const;

/** Whether a parsed JSON value is one object, not `null` and not a list. */
const isObjectEntry = (value: unknown): value is object => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A list section as the emitters read it. `wrangler.jsonc` is parsed JSONC, so a list can hold anything: a `null` entry or a section that
 * is not a list is left out and reported by its path, rather than stopping the run in whichever emitter reads it first.
 */
const cleanList = <T extends object>(section: string, list: ReadonlyArray<T> | undefined, out: Emission): ReadonlyArray<T> | undefined => {
    const value: unknown = list;

    if (value === undefined) {
        return undefined;
    }

    if (!Array.isArray(value)) {
        out.unsupported.push(`${section} (not a list, so it was left out: correct or remove it)`);

        return [];
    }

    return value.flatMap((entry: unknown, index: number): T[] => {
        if (isObjectEntry(entry)) {
            return [entry as T];
        }

        out.unsupported.push(`${section}[${String(index)}] (not an object, so it was left out: correct or remove it)`);

        return [];
    });
};

/** The config with every list section the emitters read cut to its object entries, so they never see a malformed one. */
const readableConfig = (config: WranglerConfigShape, out: Emission): WranglerConfigShape => {
    return {
        ...config,
        analytics_engine_datasets: cleanList("analytics_engine_datasets", config.analytics_engine_datasets, out),
        d1_databases: cleanList("d1_databases", config.d1_databases, out),
        durable_objects: config.durable_objects && {
            ...config.durable_objects,
            bindings: cleanList("durable_objects.bindings", config.durable_objects.bindings, out),
        },
        hyperdrive: cleanList("hyperdrive", config.hyperdrive, out),
        kv_namespaces: cleanList("kv_namespaces", config.kv_namespaces, out),
        queues: config.queues && {
            ...config.queues,
            consumers: cleanList("queues.consumers", config.queues.consumers, out),
            producers: cleanList("queues.producers", config.queues.producers, out),
        },
        r2_buckets: cleanList("r2_buckets", config.r2_buckets, out),
        tail_consumers: cleanList("tail_consumers", config.tail_consumers, out),
        vectorize: cleanList("vectorize", config.vectorize, out),
        workflows: cleanList("workflows", config.workflows, out),
    };
};

/**
 * Queues a consumer names that no producer binding declares. The full program declares them for the consumer; resources-only has
 * no consumer, so nothing creates or adopts them.
 */
const consumerOnlyQueues = (config: WranglerConfigShape): string[] => {
    const declared = new Set(
        (config.queues?.producers ?? []).flatMap((producer) => (producer.binding === undefined ? [] : [producer.queue ?? producer.binding])),
    );
    const named = (config.queues?.consumers ?? []).flatMap((consumer) => [consumer.queue, consumer.dead_letter_queue].filter((queue) => isNamed(queue)));

    return [...new Set(named)].filter((queue) => !declared.has(queue));
};

/** The `resourcesOnly` program: the resources, then the ids of those `wrangler.jsonc` records by id. */
const resourcesOnlySource = (workerName: string, out: Emission): string =>
    [
        "// GENERATED by @lunora/config from wrangler.jsonc — resources only. `lunora deploy` keeps shipping the Worker.",
        "//",
        "// Provision with Alchemy 2. Pinned to the set Lunora's own Alchemy deploys run on: alchemy@2.0.0-beta.88,",
        "// @alchemy.run/cloudflare@2.0.0-beta.88, effect@4.2.1. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN from a file or your",
        "// secret store, not typed on the command line, so the token stays out of shell history. Then run:",
        "//   npx alchemy deploy alchemy.run.ts --stage production",
        "// Give each D1 id it prints to `lunora deploy` as LUNORA_D1_ID_<BINDING> (DB → LUNORA_D1_ID_DB), and paste a KV `id` into",
        "// wrangler.jsonc, then run `lunora deploy` as usual.",
        "// Use one shape per stage: this program shares its stack name and state with the full one, so running it where the full",
        "// program was deployed plans the Worker's deletion.",
        "// State is kept locally in .alchemy/ (localState); swap in Cloudflare.state() to keep it in your account.",
        "// Existing resources are adopted by name, never re-created (see AdoptPolicy.adopt below).",
        "",
        `import { AdoptPolicy, Stack } from "alchemy";`,
        `import { localState } from "alchemy/State";`,
        `import * as Cloudflare from "@alchemy.run/cloudflare";`,
        `import { Effect } from "effect";`,
        "",
        "export default Stack(",
        `    ${literal(workerName)},`,
        "    { providers: Cloudflare.providers(), state: localState() },",
        "    Effect.gen(function* () {",
        ...out.resources.map((line) => `        ${line}`),
        ...(out.resources.length === 0 ? [] : [""]),
        out.ids.length === 0 ? "        return {};" : `        return { ${out.ids.join(", ")} };`,
        "    })",
        "        // Adopt what already exists instead of failing on it: the in-program `alchemy deploy --adopt`.",
        "        .pipe(AdoptPolicy.adopt(true)),",
        ");",
        "",
    ].join("\n");

/**
 * Translate a parsed `wrangler.jsonc` into an Alchemy 2 program.
 *
 * Pure: it reads nothing and writes nothing, so the caller decides where the
 * source lands and the whole thing stays testable as a string comparison.
 * @param input The parsed `wrangler.jsonc`.
 * @param options `resourcesOnly` declares the D1, R2, KV, queue and Vectorize resources and returns the ids `wrangler.jsonc` needs
 * back, leaving out the Worker and the queue consumers: `lunora deploy` keeps shipping the Worker.
 * @returns the program source, plus whatever could not be carried over.
 */
const wranglerToAlchemy = (input: WranglerConfigShape, options: AlchemyOptions = {}): AlchemyTranslation => {
    const claimed = new Set(PROGRAM_NAMES);
    const out: Emission = {
        claim: (base) => {
            let name = base;
            let suffix = 1;

            while (claimed.has(name)) {
                suffix += 1;
                name = `${base}_${String(suffix)}`;
            }

            claimed.add(name);

            return name;
        },
        d1Ids: [],
        env: [],
        ids: [],
        post: [],
        resources: [],
        unsupported: [],
    };
    const config = readableConfig(input, out);
    const workerName = config.name ?? "worker";

    const queueConsts = emitProvisioned(config, out);

    if (options.resourcesOnly === true) {
        // The Worker-only sections are not listed as dropped here, since no Worker is emitted.
        const omitted = RESOURCE_ONLY_OMISSIONS.filter((field) => isPresent(Reflect.get(config, field)));

        return {
            d1Ids: out.d1Ids,
            source: resourcesOnlySource(workerName, out),
            unsupported: [
                ...out.unsupported,
                ...consumerOnlyQueues(config).map(
                    (queue) => `queues.consumers ${JSON.stringify(queue)} (a queue only a consumer names is not declared here, so create it yourself)`,
                ),
                ...omitted.map((field) => UNSUPPORTED_REASONS[field] ?? field),
            ],
        };
    }

    emitBindingOnly(config, out);
    emitDurableObjects(config, out);
    emitWorkflows(config, out);

    for (const [key, value] of Object.entries(config.vars ?? {})) {
        // The program is committed and read by people, so a credential stays out of it. The report carries the name only: it reaches
        // CLI output, JSON and the eject README.
        if (isSecretKeyName(key)) {
            // A secret is text: a JSON var that becomes one has to be parsed by the Worker.
            const textNote = typeof value === "string" ? "" : " (a secret is text and this var is JSON, so the Worker must parse it)";

            out.unsupported.push(
                `vars ${JSON.stringify(key)} (credential-shaped name: its value is left out of the program, so set it as a secret${textNote}, and take it out of wrangler.jsonc, since setting a secret rewrites neither file)`,
            );
            out.env.push(`// ${literal(key)} is credential-shaped, so its value is not written here: set it as a secret.`);

            continue;
        }

        // `literal(value)`, not `literal(String(value))`: wrangler `vars` are
        // JSON, and Alchemy binds a non-string literal as a `json` binding, so a
        // numeric `"MAX": 5` stays a number on the deployed worker.
        out.env.push(envEntry(key, literal(value)));
    }

    emitConsumers(config, queueConsts, out);
    collectUnsupported(config, out);

    const observability = emitObservability(config.observability, out);
    const tailConsumers = emitTailConsumers(config, out);

    const indent = (lines: ReadonlyArray<string>): string[] => lines.map((line) => `        ${line}`);

    const source = [
        "// GENERATED by @lunora/config from wrangler.jsonc — edit wrangler.jsonc and regenerate instead.",
        "//",
        "// Deploy with Alchemy 2. Pinned to the set Lunora's own Alchemy deploys run on: alchemy@2.0.0-beta.88,",
        "// @alchemy.run/cloudflare@2.0.0-beta.88, effect@4.2.1. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN from a file or your",
        "// secret store, not typed on the command line, so the token stays out of shell history. Then run:",
        "//   npx alchemy deploy alchemy.run.ts --stage production",
        "// State is kept locally in .alchemy/ (localState); swap in Cloudflare.state() to keep it in your account.",
        "// Existing resources are adopted by name, never re-created (see AdoptPolicy.adopt below).",
        "",
        `import { AdoptPolicy, Stack } from "alchemy";`,
        `import { localState } from "alchemy/State";`,
        `import * as Cloudflare from "@alchemy.run/cloudflare";`,
        `import { Effect } from "effect";`,
        "",
        "export default Stack(",
        `    ${literal(workerName)},`,
        "    { providers: Cloudflare.providers(), state: localState() },",
        "    Effect.gen(function* () {",
        ...indent(out.resources),
        ...(out.resources.length === 0 ? [] : [""]),
        `        const worker = yield* Cloudflare.Workers.Worker("Worker", {`,
        ...workerProps(config, workerName, out.env, observability, tailConsumers).map((line) => `            ${line}`),
        "        });",
        ...(out.post.length === 0 ? [] : ["", ...indent(out.post)]),
        "",
        "        return { url: worker.url };",
        "    })",
        "        // Adopt what already exists instead of failing on it: the in-program `alchemy deploy --adopt`.",
        "        .pipe(AdoptPolicy.adopt(true)),",
        ");",
        "",
    ].join("\n");

    return { d1Ids: [], source, unsupported: out.unsupported };
};

export type { AlchemyOptions, AlchemyTranslation, WranglerConfigShape };
export { sqliteClasses, wranglerToAlchemy };
