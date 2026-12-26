/**
 * Target-awareness for codegen (plan 114, §5.5).
 *
 * Codegen emits the same `ctx.*` surface regardless of where the app deploys.
 * That is correct for Cloudflare — the reference target, whose capability
 * matrix marks every feature `native` or `emulated` — but a different host may
 * not provide a given primitive at all. This module intersects what the app
 * uses (the {@link FeatureUsage} probe) with what the target supports (its
 * `@lunora/platform` {@link PlatformCapabilities} matrix): a feature the app
 * uses that the target marks `unsupported` is dropped from the emitted surface
 * and reported as a {@link PlatformDiagnostic}, so a portability gap is a
 * build-time signal rather than a runtime surprise. A feature the app uses
 * that the matrix does not rate AT ALL — every `features` key is optional —
 * is treated the same way (dropped, diagnosed) rather than left in: an
 * un-rated feature fails closed under its own `platform_undeclared_feature`
 * name, so a partial matrix from a WIP second host cannot silently emit a
 * surface for a primitive it never claimed to support.
 *
 * `native` and `emulated` both emit as-is — `emulated` means Lunora builds the
 * feature on lower-level primitives, which is still a working surface.
 *
 * Cloudflare, Node, and celld are registered (their matrices live in
 * `@lunora/platform` as `CLOUDFLARE_CAPABILITIES` / `NODE_CAPABILITIES` /
 * `CELLD_CAPABILITIES`); other hosts register their matrices as their
 * per-target `@lunora/platform-<target>` packages land.
 * An unregistered `target` is a configuration error, reported as
 * `platform_unknown_target` — and, crucially, the usage set is left untouched
 * so codegen never silently omits a surface against a matrix it does not have.
 *
 * `node` is registered here, and `@lunora/config`'s driver registry now
 * registers a `NODE_DRIVER` too — so `platformMatrixIds()` and
 * `deployTargetIds()` agree again. They are still not the SAME question:
 * "codegen can gate capabilities for this target" and "the CLI can deploy to
 * it" are answered by different registries, and a host can legitimately answer
 * the first before the second (which is what `node` did while its matrix landed
 * ahead of its driver). Asserting equality between the two id spaces would make
 * the next such host a test failure rather than a normal intermediate state,
 * which is why `project-config.test.ts` keeps the relaxed assertion.
 */

import type { PlatformCapabilities } from "@lunora/platform";
import { CELLD_CAPABILITIES, CLOUDFLARE_CAPABILITIES, NODE_CAPABILITIES } from "@lunora/platform";
import type { StudioFeaturesResult } from "@lunora/shard-engine";

import { compareCodeUnits } from "../../../shared/compare-code-units";
import type { CapabilityKey } from "./capabilities";
import type { CloudflareModuleImport } from "./discover/cloudflare-modules";
import type { FeatureUsage } from "./discover/feature-usage";
import type { VectorIndexIR } from "./ir";
import { readProjectConfigLiterals } from "./project-config-file";

/** The default codegen target — today's behavior, byte-identical goldens. */
const DEFAULT_TARGET = "cloudflare";

/**
 * Read `target` from the project's `lunora.config.*`.
 *
 * Read as a LITERAL rather than by evaluating the config: `runCodegen` is
 * synchronous and resolves the target inside itself, and `jiti`'s
 * non-deprecated entry point is async — see `project-config-file`'s header.
 * Best-effort and deliberately unvalidated: a missing file, a computed value, or
 * a non-string one all collapse to `undefined`, because those are shape errors
 * rather than a name the user meant. An unrecognized *name* is
 * returned as-is so the caller's registry lookup rejects it — swallowing a typo
 * into the default would ship an app to the wrong provider.
 * @param projectRoot Directory containing `lunora.config.*`.
 * @returns the declared target, or `undefined` when none is usable.
 */
const readProjectTarget = (projectRoot: string): string | undefined => {
    const { target } = readProjectConfigLiterals(projectRoot);

    return target !== undefined && target.length > 0 ? target : undefined;
};

/**
 * The target codegen should emit for: an explicit option wins, then
 * `lunora.config.*`, then the default.
 *
 * `runCodegen` applies this itself so a caller that forgets to pass a target
 * still emits the surface the project declared. That default matters more than
 * it looks: a call site that silently omits the target emits the *default*
 * surface with no diagnostic to notice, and the mismatch only shows up at
 * runtime on the deployed app.
 * @param projectRoot Directory containing `lunora.config.*`.
 * @param explicit A caller-supplied target, if any.
 * @returns the resolved target id — not guaranteed to be registered.
 */
const resolveCodegenTarget = (projectRoot: string, explicit?: string): string => explicit ?? readProjectTarget(projectRoot) ?? DEFAULT_TARGET;

/**
 * The diagnostic for a `lunora.config.*` whose `target` the synchronous reader
 * could not parse — a computed value, a getter, a spread, `module.exports`.
 *
 * Without it, "no `target` declared" and "a `target` I could not read" were the
 * same silence, and both fell through to `cloudflare`: codegen emits the
 * Cloudflare `ctx.*` surface and `lunora deploy` runs the wrangler toolchain for
 * a project that asked for something else. A WARNING, not an error, because the
 * config may legitimately declare no target at all and `--target` still wins —
 * but a silent wrong provider is exactly what this stack refuses elsewhere.
 *
 * Skipped when the caller passed `--target`: the file's value is then moot.
 */
const readTargetDiagnostics = (projectRoot: string, explicit?: string): PlatformDiagnostic[] => {
    if (explicit !== undefined) {
        return [];
    }

    const { target, unreadable } = readProjectConfigLiterals(projectRoot);

    if (unreadable !== true || target !== undefined) {
        return [];
    }

    return [
        {
            level: "warn",
            message: `lunora.config declares a \`target\` that codegen cannot read without evaluating it, so the "${DEFAULT_TARGET}" surface was emitted. \`runCodegen\` resolves the target synchronously, which means it reads literals only.`,
            name: "platform_unreadable_target",
            remediation: `Write \`target\` as a string literal on the config's default export (\`export default { target: "${DEFAULT_TARGET}" }\`), or pass \`--target\`.`,
            target: DEFAULT_TARGET,
        },
    ];
};

/** Cloudflare Vectorize's per-index dimension range; `@lunora/ai/rag`'s `maxDimensions` is the same 1536. */
const VECTORIZE_DIMENSIONS_RANGE = { max: 1536, min: 32 } as const;

/**
 * A vector index whose `dimensions` Cloudflare Vectorize would reject at index
 * creation (`IndexInvalidConfig`), which otherwise first surfaces at deploy,
 * after the Workers that depend on the index are already blocked.
 *
 * A warning, not an error: the schema does not say which store backs an index
 * (`config.vectors(env)` does), and a `cloudflare` app can back it with
 * pgvector, which accepts other widths. Silent off `cloudflare`: Vectorize is
 * the only vector store a registered target backs, and the other targets
 * already reject the index as `platform_unsupported_feature`.
 */
const vectorizeDimensionDiagnostics = (target: string, indexes: ReadonlyArray<Pick<VectorIndexIR, "dimensions" | "name">>): PlatformDiagnostic[] => {
    if (target !== "cloudflare") {
        return [];
    }

    const { max, min } = VECTORIZE_DIMENSIONS_RANGE;
    const range = `${String(min)}-${String(max)}`;

    return indexes
        .filter(({ dimensions }) => dimensions !== undefined && (!Number.isInteger(dimensions) || dimensions < min || dimensions > max))
        .map(({ dimensions, name }) => {
            return {
                level: "warn",
                message: `Vector index "${name}" declares ${String(dimensions)} dimensions; Cloudflare Vectorize accepts ${range}, so creating a Vectorize index for it fails at deploy.`,
                name: "platform_vector_dimensions_out_of_range",
                remediation: `If a Vectorize index backs "${name}", use ${range} dimensions (many embedding models can truncate output to fit). Ignore this if another store, such as pgvector, backs it.`,
                target,
            };
        });
};

/**
 * The capability matrices codegen can gate against, keyed by target id. One
 * entry per host package that ships a `PlatformCapabilities` — Cloudflare and
 * Node, plus celld (see `@lunora/platform-celld`); each also has a
 * `@lunora/config` deploy driver.
 */
const PLATFORM_MATRICES: Readonly<Record<string, PlatformCapabilities>> = {
    celld: CELLD_CAPABILITIES,
    cloudflare: CLOUDFLARE_CAPABILITIES,
    node: NODE_CAPABILITIES,
};

/**
 * Whether `target`'s matrix can serve `feature` at all, judged on the matrix
 * alone rather than on the app's declarations.
 *
 * The signals pass answers "does the app declare it and can the host serve
 * it", which is the right question for a declaration but the wrong one for a
 * builder method: that method is emitted whether or not the app calls it, so a
 * host that cannot back it must withhold it regardless. `false` for an
 * undeclared rating (fail closed, as {@link gatePlatformFeatures} does), and
 * `true` for an unregistered target, which is left un-gated.
 * @param target The resolved codegen target id.
 * @param feature The `PlatformCapabilities` feature to check.
 * @returns whether the target's matrix rates the feature `native` or `emulated`.
 */
const platformFeatureAvailable = (target: string, feature: PlatformFeatureKey): boolean => {
    const matrix = PLATFORM_MATRICES[target];

    if (matrix === undefined) {
        return true;
    }

    const level = matrix.features[feature]?.level;

    return level === "native" || level === "emulated";
};

/**
 * The target ids codegen can gate against.
 *
 * `@lunora/config`'s driver registry (`deployTargetIds`) used to assert
 * equality against this — "two id spaces for one concept" — on the theory that
 * a target with a matrix but no driver "gates a surface nothing can deploy."
 * Both registries list `cloudflare` and `node` today, so they happen to agree;
 * the assertion stays relaxed because agreement is a coincidence of timing, not
 * an invariant. "Codegen can gate capabilities for this target" and "the CLI can
 * deploy to it" are different questions, and a new host answers the first the
 * moment its capability matrix lands — before its deploy driver exists. See
 * `@lunora/config`'s `project-config.test.ts` for where that relaxed invariant
 * lives.
 * @returns the registered matrix ids, sorted.
 */
const platformMatrixIds = (): ReadonlyArray<string> => Object.keys(PLATFORM_MATRICES).toSorted(compareCodeUnits);

/** A platform feature key in the `@lunora/platform` capability matrix. */
type PlatformFeatureKey = keyof PlatformCapabilities["features"];

/**
 * Map a codegen {@link CapabilityKey} to the `@lunora/platform` feature that
 * decides whether a target supports it. The criterion for an entry is the
 * transport: a capability backed by a host **binding** is mapped and gated —
 * a target without the binding fails at runtime, so codegen must omit the
 * surface and emit `platform_unsupported_feature` instead. A key with no
 * entry is **credential-based** (genuinely target-agnostic): it works
 * anywhere `fetch` works, given an API token, so it is never gated and
 * always emitted, on every target — feature flags (`flags`), the
 * Cloudflare-Access identity facade (`access`) and payments (`payments`).
 * `r2sql` is deliberately unmapped for the same reason: the
 * R2 SQL client is a plain HTTP client over an API token, not a binding.
 * `notify` is unmapped on the same criterion, and the contrast with `mail` —
 * which IS mapped — is what makes the line concrete: `@lunora/mail` holds a
 * Queue binding itself (`createMailer({ queue })`, and `mailer.queue()`
 * throws without one), so a target without queues cannot serve its surface.
 * `@lunora/notify` holds nothing: Web Push and FCM delivery are `fetch` under
 * VAPID/FCM credentials, chat and webhook sends are `fetch` behind a guard that
 * resolves the host over DNS-over-HTTPS, the subscription store is a caller-supplied
 * `(env) => SubscriptionStore` that falls back to an in-memory one (and the
 * shipped D1 store is structurally typed, never a `D1Database` import), and
 * the fan-out seam takes the producer as an argument (`QueueProducerLike`) so
 * the queue belongs to the caller, not to `ctx.notify`.
 *
 * Credential-based is spelled `null`, not omission, and the map is TOTAL
 * (`Record`, not `Partial`). That is the whole enforcement: adding a member to
 * `CapabilityKey` without classifying it here fails `tsc`, at the moment it is
 * written, rather than defaulting silently to un-gated. An earlier revision kept
 * the unmapped keys in a second list with a test asserting the two partitioned
 * `CapabilityKey` — same guarantee, but deferred to CI and costing a list, two
 * exports and a test to say what the type already says.
 *
 * `access` stays unmapped even though the matrix now rates `identityProxy`,
 * and the distinction is the point: `identityProxy` records whether the *host*
 * can hand the runtime a pre-authenticated identity out-of-band, while the
 * `ctx.access` facade `access` gates works on any target, because
 * `@lunora/cloudflare-access` falls back to verifying the
 * `Cf-Access-Jwt-Assertion` header — a plain HTTP check needing no host
 * support. Gating the facade on the rating would drop a surface that still
 * functions.
 *
 * `x402` maps to `secrets`, though the x402 protocol itself is plain `fetch`.
 * The generated `ctx.x402` reads its wallet key through `ctx.secrets`
 * (`getSecret: secrets.get`), so a target rating `secrets` unsupported would
 * emit a rail whose raw-key and CDP custody fail on the first payment. Gating it
 * there says so at build time instead. The `{ type: "signer" }` custody needs no
 * secret and still works on such a target through `createX402Pay(config, deps)`
 * called directly; it is only the codegen-wired `ctx.x402` that is withheld.
 *
 * `shardAlarms` is deliberately unmapped here, and not because it was
 * forgotten: `CapabilityKey` is derived from `CAPABILITY_ROWS`, which
 * enumerates app-imported `ctx.*` add-on modules, and there is no such usage
 * key for alarms because they are an engine-internal contract member, never
 * something an app imports. There is nothing for this map to gate on. Its
 * `PlatformCapabilities` rating still matters for Studio parity reporting and
 * any future target-level check — see its `shardAlarms` entry in the Node
 * capability matrix (`NODE_CAPABILITIES` in `@lunora/platform`, plan 267).
 */
const CAPABILITY_TO_FEATURE: Record<CapabilityKey, PlatformFeatureKey | null> = {
    // eslint-disable-next-line unicorn/no-null -- null is the classification "credential-based"; undefined would be indistinguishable from an unclassified key, which is what this map exists to prevent
    access: null,
    ai: "ai",
    aiSearch: "aiSearch",
    analytics: "analytics",
    analyticsSql: "analyticsSql",
    artifacts: "artifacts",
    browser: "browser",
    container: "containers",
    // eslint-disable-next-line unicorn/no-null -- see `access`
    flags: null,
    hyperdrive: "hyperdrive",
    images: "images",
    kv: "keyValueStore",
    mail: "mail",
    // eslint-disable-next-line unicorn/no-null -- see `access`
    notify: null,
    // eslint-disable-next-line unicorn/no-null -- see `access`
    payments: null,
    pipelines: "pipelines",
    // eslint-disable-next-line unicorn/no-null -- see `access`
    r2sql: null,
    scheduler: "scheduler",
    storage: "objectStorage",
    vectors: "vectorStore",
    workflows: "workflows",
    x402: "secrets",
};

/**
 * The app-declarable platform features that have NO `ctx.*` capability row, and
 * so no {@link CAPABILITY_TO_FEATURE} entry to gate them.
 *
 * `CapabilityKey` is derived from `CAPABILITY_ROWS`, which enumerates
 * the app-imported `ctx.*` add-on modules. Everything an app declares some other
 * way — a `.global()` table, a `defineQueue`, a `.shardBy(...)` schema, a
 * `.stream(h, { durable: true })`, a `ctx.secrets` read, a `cronJobs()`
 * registration, a `.vectorize()` index, a `defineAgent` export — was rated in
 * every capability matrix and then consulted by nothing: on `target: "node"` a
 * durable stream emitted its full surface with no diagnostic and silently
 * behaved as ephemeral, and a declared cron deployed green and never fired.
 *
 * Two of these keys are ALSO reachable through a capability (`vectorStore` via
 * `ctx.vectors`, and `cronTriggers` sits beside — not under — `scheduler`,
 * which rates the imperative `ctx.scheduler` surface only). That is why the
 * second pass skips a feature the first already reported, and why declaring a
 * cron is rated separately from enqueueing a job: a host can dispatch what the
 * app enqueues at runtime and still walk nothing into its declared crons.
 *
 * Each key here IS the `PlatformCapabilities["features"]` key, because there is
 * no capability indirection to go through. Unset/`false` means "the app does not
 * declare it", which is never gated.
 */
interface PlatformSignals {
    /** A `defineAgent` export in `lunora/agents.ts`. */
    agents?: boolean;

    /**
     * The app modules under `lunora/` that load a `cloudflare:*` built-in. Not a
     * boolean, because the diagnostic names each module: judged after the
     * signal loop, against `cloudflareModules`, like `liveContext`.
     */
    cloudflareModuleImports?: ReadonlyArray<CloudflareModuleImport>;
    /** A `.commitOrdered()` table. */
    commitOrderedTables?: boolean;
    /** A `defineContainer({ allowedHosts | deniedHosts | interceptHttps })` egress policy. */
    containerEgressPolicy?: boolean;
    /** A `defineContainer({ schedulingPolicy: "durable_object" })` — runtime image/size choice and snapshots. */
    containerRuntimeScheduling?: boolean;
    /** A `defineContainer({ sandbox: true })` — the Sandbox SDK file, backup and bucket-mount helpers. */
    containerSandboxTools?: boolean;
    /** A `cronJobs()` registration. */
    cronTriggers?: boolean;
    /** A `cronJobs()` registration whose target is a workflow, not a function. */
    cronWorkflowTriggers?: boolean;
    /** A `.shardBy(...)` schema — clients can address non-default shards, so the coordinator can fan out across them. */
    crossShardFanout?: boolean;
    /** A `.deliveryAuthorization(...)` call on the app builder. */
    deliveryAuthorization?: boolean;
    /** A `.stream(handler, { durable: … })` registration. */
    durableStreams?: boolean;
    /** A `lunora/events.ts` declaration: `ctx.events` and its `defineListener` listeners. */
    events?: boolean;
    /** A `.global({ database })` table: the schema names a second D1 database. */
    globalDatabases?: boolean;
    /** A `.global()` table. */
    globalTables?: boolean;
    /** A `ctx.live` read in a handler. Judged against {@link PlatformGateResult.liveStreamsWithheld}, not a feature key of its own. */
    liveContext?: boolean;
    /** A `defineLiveStream` declaration: a topic SSE stream the shard serves. */
    liveStreams?: boolean;
    /** A `defineQueue` declaration. */
    queues?: boolean;
    /** At least one `v.id("target")` column — the schema declares a relation graph `ctx.db.related` can walk. */
    relationGraph?: boolean;
    /** A `.scheduler({ instanceName })` call on the app builder. */
    schedulerInstances?: boolean;
    /** A `ctx.secrets` read. */
    secrets?: boolean;

    /**
     * A `requestSecretTool` import from `@lunora/agent` in `lunora/` — the agent
     * tool that asks a human for a secret value and holds it for one step.
     */
    secretValues?: boolean;
    /** A service that declares `identity`, or an app that declares `incomingCalls` (a signed caller identity on service calls). */
    serviceIdentity?: boolean;
    /** A `lunora.config.*` `services` declaration (service bindings to sibling Workers). */
    services?: boolean;
    /** A `defineTopic` declaration. */
    topics?: boolean;
    /** A `defineWebSocket` route or `defineRoom` room — both ride hibernated shard sockets. */
    typedWebSockets?: boolean;
    /** A `.vectorize()` / `defineVectorIndex` declaration in the schema. */
    vectorStore?: boolean;
    /** A `jsCodeTool` import from `@lunora/agent` in `lunora/`. */
    workerLoaders?: boolean;
    /** A `defineStep({ rollback })` compensation. */
    workflowRollback?: boolean;
    /** A `defineWorkflow({ schedules })` cron list. */
    workflowSchedules?: boolean;
}

/** The {@link PlatformSignals} keys, for the second gate loop. */
const PLATFORM_SIGNAL_KEYS = [
    "agents",
    "commitOrderedTables",
    "containerEgressPolicy",
    "containerRuntimeScheduling",
    "containerSandboxTools",
    "cronTriggers",
    "cronWorkflowTriggers",
    "crossShardFanout",
    "deliveryAuthorization",
    "durableStreams",
    "events",
    "globalDatabases",
    "globalTables",
    "liveStreams",
    "queues",
    "relationGraph",
    "schedulerInstances",
    "secrets",
    "secretValues",
    "serviceIdentity",
    "services",
    "topics",
    "typedWebSockets",
    "vectorStore",
    "workerLoaders",
    "workflowRollback",
    "workflowSchedules",
] as const;

/** Human-readable name for each signal, for the diagnostic message. */
const PLATFORM_SIGNAL_LABELS: Readonly<Record<keyof PlatformSignals, string>> = {
    agents: "durable agents (`defineAgent`)",
    commitOrderedTables: "commit-ordered tables (`.commitOrdered()`)",
    containerEgressPolicy: "container egress policies (`defineContainer({ allowedHosts | deniedHosts | interceptHttps })`)",
    containerRuntimeScheduling: 'per-instance container images and snapshots (`defineContainer({ schedulingPolicy: "durable_object" })`)',
    containerSandboxTools: "container sandbox helpers — files, directory backups, bucket mounts (`defineContainer({ sandbox: true })`)",
    deliveryAuthorization: "delivery authorization (`.deliveryAuthorization(...)` on the app builder)",
    schedulerInstances: "a scheduler instance per shard (`.scheduler({ instanceName })` on the app builder)",
    cronTriggers: "declared cron triggers (`cronJobs()`)",
    cronWorkflowTriggers: "declared cron jobs that start a workflow (`cronJobs()` with a workflow target)",
    crossShardFanout: "cross-shard fan-out queries (a `.shardBy(...)` schema)",
    durableStreams: "durable streams (`.stream(handler, { durable: true })`)",
    events: "application events (`lunora/events.ts` / `defineListener`)",
    globalDatabases: "named global databases (`.global({ database })`)",
    globalTables: "global tables (`.global()`)",
    liveContext: "the live publisher (`ctx.live`)",
    cloudflareModuleImports: "imports of the Workers runtime's `cloudflare:*` built-in modules",
    liveStreams: "live topic streams (`defineLiveStream`)",
    queues: "queues (`defineQueue`)",
    relationGraph: "relation-graph traversal (`ctx.db.related`, derived from `v.id(...)` columns)",
    secrets: "the secrets store (`ctx.secrets`)",
    secretValues: "human-supplied secret values (`requestSecretTool`, held for one agent step)",
    serviceIdentity: "a signed caller identity on service calls (`identity` on a service, `incomingCalls`)",
    services: "service bindings to sibling Workers (`lunora.config` `services`)",
    topics: "pub/sub topics (`defineTopic` / `defineSubscription`)",
    typedWebSockets: "typed WebSocket routes and rooms (`defineWebSocket` / `defineRoom`)",
    vectorStore: "vector indexes (`.vectorize()`)",
    workerLoaders: "sandboxed agent scripts (`jsCodeTool`, on Worker Loaders)",
    workflowRollback: "workflow step rollback (`defineStep({ rollback })`)",
    workflowSchedules: "scheduled workflow instances (`defineWorkflow({ schedules })`)",
};

/** An advisor-style diagnostic about a target's platform capabilities. */
interface PlatformDiagnostic {
    /** The codegen capability this concerns, when it is feature-specific. */
    feature?: CapabilityKey;
    /** Severity. Error when the emitted surface would be wrong; warn when codegen fell back to a default or can only suspect a deploy failure. */
    level: "error" | "warn";
    /** Human-readable explanation of the gap. */
    message: string;
    /** The lint id: one of the `platform_*` names in the union below. */
    name:
        | "browser_not_configured"
        | "platform_live_stream_delivery_authorization"
        // eslint-disable-next-line no-secrets/no-secrets -- a diagnostic id, not a credential
        | "platform_socket_delivery_authorization"
        | "platform_undeclared_feature"
        | "platform_unknown_target"
        | "platform_unreadable_target"
        | "platform_unsupported_feature"
        | "platform_vector_dimensions_out_of_range";
    /** How to resolve it. */
    remediation: string;
    /** The requested deploy target. */
    target: string;
}

/** The gated usage set plus the diagnostics the gate produced. */
interface PlatformGateResult {
    /** The diagnostics — empty for a fully-supported app on a known target. */
    diagnostics: PlatformDiagnostic[];

    /**
     * The target's matrix withholds live streams: it rates `liveStreams` `unsupported`, or
     * not at all. Read by the emitter, which passes it to `createWorker` so the runtime
     * omits `ctx.live` from the HTTP context. Unlike `signals.liveStreams`, it does not
     * depend on the app declaring a `defineLiveStream`: the HTTP context has no such
     * declaration to hang off. An unknown target is emitted un-gated, so it is not withheld.
     */
    liveStreamsWithheld: boolean;

    /**
     * A copy of the {@link PlatformSignals} input with every rejected signal
     * flipped to `false` — declared, but on a target that rates it `unsupported`
     * or does not rate it at all.
     *
     * The signals pass cannot omit a surface the way the capability pass does
     * (the app's own declaration is the source, not a generated `ctx.*` field),
     * so this is how an emitter driven by an IR array — `ctx.vectors` off
     * `schema.vectorIndexes` is the standing example — can still consult the
     * gate instead of emitting a surface the host cannot back. An absent key
     * means the app never declared it, which is not the same as rejected.
     */
    signals: PlatformSignals;
    /** A copy of the usage set with unsupported features flipped off. */
    usage: FeatureUsage;
}

/** The app declares this feature and the target rates it `unsupported`. */
const unsupportedSignalDiagnostic = (key: keyof PlatformSignals, matrix: PlatformCapabilities, target: string): PlatformDiagnostic => {
    return {
        level: "error",
        message: `${matrix.name} does not support ${PLATFORM_SIGNAL_LABELS[key]}, which this app declares.`,
        name: "platform_unsupported_feature",
        remediation: `Remove the declaration, or deploy to a target whose capability matrix marks "${key}" as native or emulated.`,
        target,
    };
};

/**
 * App modules that load `cloudflare:*` built-ins on a target that has none.
 * Each module is named: the fix is in those files, and on a Node target the
 * usual one is the `mail` registry starter, which reads `env` from
 * `cloudflare:workers`. Rated through `cloudflareModules`, so celld, which
 * implements the Workers API, passes, and a new host decides in its own matrix.
 */
const cloudflareModulesDiagnostic = (
    matrix: PlatformCapabilities,
    target: string,
    imports: ReadonlyArray<CloudflareModuleImport>,
    level: "unsupported" | undefined,
): PlatformDiagnostic => {
    const listed = imports.map(({ module, specifiers }) => `${module} (${specifiers.join(", ")})`).join("; ");

    return level === undefined
        ? {
              level: "error",
              message: `${matrix.name}'s capability matrix does not declare whether its runtime provides the cloudflare:* built-in modules, and these app modules import them: ${listed}. Treated as unsupported.`,
              name: "platform_undeclared_feature",
              remediation: `Rate "cloudflareModules" in the ${matrix.name} capability matrix as "native", "emulated", or "unsupported".`,
              target,
          }
        : {
              level: "error",
              message: `${matrix.name} has no cloudflare:* built-in modules, so these app modules would fail to load on the "${target}" target: ${listed}.`,
              name: "platform_unsupported_feature",
              remediation: `Remove the cloudflare:* imports from those modules (an \`import type { … }\` declaration is fine; inline \`type\` specifiers still load the module), or deploy to a target whose capability matrix marks "cloudflareModules" as native or emulated. For mail on Node, send through platform.mail.mailer instead of the registry starter.`,
              target,
          };
};

/**
 * The app reads `ctx.live` and the target withholds live streams, so the
 * runtime never sets the publisher on the context: the read would throw a
 * TypeError on first use. Refused here rather than left to fail at runtime.
 */
const liveContextWithheldDiagnostic = (matrix: PlatformCapabilities, target: string): PlatformDiagnostic => {
    return {
        level: "error",
        message: `${matrix.name} withholds live streams, so ctx.live is not available on the "${target}" target, but this app reads ctx.live.`,
        name: "platform_unsupported_feature",
        remediation: `Remove the ctx.live usage, or deploy to a target whose capability matrix marks "liveStreams" as native or emulated.`,
        target,
    };
};

/**
 * The app declares `defineLiveStream` topics AND `.deliveryAuthorization(...)`.
 * The shard answers every `/_lunora/live/*` request 501 once delivery
 * authorization is on, so the topics could never be served and `ctx.live.publish`
 * would throw. Refused at build time on every target, not only the ones whose
 * matrix withholds live streams.
 */
const liveStreamsDeliveryAuthorizationDiagnostic = (target: string): PlatformDiagnostic => {
    return {
        level: "error",
        message: `This app declares defineLiveStream topics and enables delivery authorization. With delivery authorization on, the shard answers every /_lunora/live/* request with 501, so the live streams cannot be served.`,
        name: "platform_live_stream_delivery_authorization",
        remediation: `Remove the defineLiveStream declarations, or remove the .deliveryAuthorization(...) call. Live streams and delivery authorization cannot be combined.`,
        target,
    };
};

/**
 * The app uses `@lunora/browser` but never calls `.browser(...)` on the app builder. Unlike the
 * binding-backed capabilities `ctx.browser` is not auto-constructed (the Worker stays free of the
 * optional `@cloudflare/playwright` peer), so every method throws on first use.
 */
const browserNotConfiguredDiagnostic = (target: string): PlatformDiagnostic => {
    return {
        feature: "browser",
        level: "warn",
        message: "This app uses @lunora/browser (ctx.browser) but configures no `browser` helper, so every ctx.browser method throws at runtime.",
        name: "browser_not_configured",
        remediation:
            "Add `.browser((env) => createBrowser({ binding: env.BROWSER, playwright: () => import('@cloudflare/playwright') }))` to the defineApp() chain (or the lunora.config `app` hook).",
        target,
    };
};

/**
 * The app declares `defineWebSocket` routes AND `.deliveryAuthorization(...)`. The shard refuses a route's upgrade
 * under delivery authorization (501), so the route could never be reached. Refused at build time on every target.
 */
const socketRoutesDeliveryAuthorizationDiagnostic = (target: string): PlatformDiagnostic => {
    return {
        level: "error",
        message: `This app declares defineWebSocket routes and enables delivery authorization. With delivery authorization on, the shard answers every route upgrade with 501, so the routes cannot be served.`,
        // eslint-disable-next-line no-secrets/no-secrets -- a diagnostic id, not a credential
        name: "platform_socket_delivery_authorization",
        remediation: `Remove the defineWebSocket declarations, or remove the .deliveryAuthorization(...) call. Socket routes and delivery authorization cannot be combined.`,
        target,
    };
};

/** The app declares this feature and the target's matrix rates it not at all — the fail-closed arm. */
const undeclaredSignalDiagnostic = (key: keyof PlatformSignals, matrix: PlatformCapabilities, target: string): PlatformDiagnostic => {
    return {
        level: "error",
        message: `${matrix.name}'s capability matrix does not declare a support level for ${PLATFORM_SIGNAL_LABELS[key]}, which this app declares. Treated as unsupported.`,
        name: "platform_undeclared_feature",
        remediation: `Rate "${key}" in the ${matrix.name} capability matrix as "native", "emulated", or "unsupported" — an undeclared feature fails closed rather than letting the app deploy onto a primitive the host may not provide.`,
        target,
    };
};

/** Whether `matrix` refuses `cloudflare:*` imports: rated `unsupported`, or not rated at all (fail closed). */
const refusesCloudflareModules = (matrix: PlatformCapabilities): boolean => {
    const level = matrix.features.cloudflareModules?.level;

    return level === undefined || level === "unsupported";
};

/**
 * Whether codegen has to walk the app's imports for `cloudflare:*` built-ins on
 * `target`: only where the gate would refuse one. Everywhere else the walk's
 * result is never read, and it parses the whole worker graph on every run,
 * watch-mode rebuilds included.
 */
const needsCloudflareModuleWalk = (target: string): boolean => {
    const matrix = PLATFORM_MATRICES[target];

    return matrix !== undefined && refusesCloudflareModules(matrix);
};

/**
 * The second gate pass: features an app DECLARES in its schema or a declaration
 * file, which have no `ctx.*` capability row for the first pass to notice.
 *
 * Lifted out of `gateAgainstMatrix` so that function stays readable — the two
 * passes answer different questions off different inputs, and only the shared
 * `reported` set couples them.
 */
const gateSignalPass = (context: {
    diagnostics: PlatformDiagnostic[];
    gatedSignals: PlatformSignals;
    matrix: PlatformCapabilities;
    reported: Set<string>;
    signals: PlatformSignals;
    target: string;
}): void => {
    const { diagnostics, gatedSignals, matrix, reported, signals, target } = context;

    for (const key of PLATFORM_SIGNAL_KEYS) {
        if (signals[key] !== true) {
            continue;
        }

        const level = matrix.features[key]?.level;

        if (level !== "unsupported" && level !== undefined) {
            continue;
        }

        // Reject FIRST, then decide whether to say so. `reported` suppresses a
        // duplicate DIAGNOSTIC for a feature reachable both as a capability and
        // as a signal — it must never suppress the rejection itself. Skipping
        // the whole iteration left `gatedSignals[key]` at `true`, so an app that
        // BOTH declares `.vectorize()` AND reads `ctx.vectors` had the surface
        // emitted anyway: the capability pass reported it, the signal pass saw
        // `reported.has(key)` and bailed before recording the rejection, and
        // `hasVectors` read the stale `true`. That is the more common shape —
        // you rarely declare a vector index without querying it — so the gate
        // was off in exactly the case it exists for.
        gatedSignals[key] = false;

        if (reported.has(key)) {
            continue;
        }

        diagnostics.push(level === "unsupported" ? unsupportedSignalDiagnostic(key, matrix, target) : undeclaredSignalDiagnostic(key, matrix, target));
    }
};

/**
 * Gate `usage` against an explicit {@link PlatformCapabilities} matrix — the
 * core intersection {@link gatePlatformFeatures} runs once it has resolved the
 * target to a matrix. Split out so it can be exercised against any matrix
 * (including targets whose host packages don't exist yet) without reaching
 * through the registry.
 */
const gateAgainstMatrix = (usage: FeatureUsage, matrix: PlatformCapabilities, target: string, signals: PlatformSignals = {}): PlatformGateResult => {
    const gated: FeatureUsage = { ...usage };
    const gatedSignals: PlatformSignals = { ...signals };
    const diagnostics: PlatformDiagnostic[] = [];
    // Feature keys already reported by the capability pass. A key can be reached
    // BOTH ways — `vectorStore` is a capability (`ctx.vectors`) and a schema
    // signal (`.vectorize()`) — and one unsupported feature is one problem, so
    // the second pass stays quiet about what the first already said.
    const reported = new Set<PlatformFeatureKey>();

    for (const [capability, featureKey] of Object.entries(CAPABILITY_TO_FEATURE) as [CapabilityKey, PlatformFeatureKey | null][]) {
        // A `null` feature is the declared "credential-based" classification: the
        // surface works anywhere `fetch` does, so there is no host rating to gate on.
        if (featureKey === null || !usage[capability]) {
            continue;
        }

        const level = matrix.features[featureKey]?.level;

        if (level === "unsupported") {
            gated[capability] = false;
            reported.add(featureKey);
            diagnostics.push({
                feature: capability,
                level: "error",
                // Deliberately does NOT claim the surface was omitted. That was
                // true for the capabilities whose emission this gate's `usage`
                // drives, and false for the ones emitted off an IR array
                // instead (`container`, `workflows`, `vectors`, `storage`,
                // `scheduler`) — a diagnostic that describes an omission that
                // did not happen is worse than one that only states the gap.
                message: `${matrix.name} does not support "${capability}" (ctx.${capability}).`,
                name: "platform_unsupported_feature",
                remediation: `Remove the ctx.${capability} usage, or deploy to a target whose capability matrix marks "${featureKey}" as native or emulated.`,
                target,
            });
        } else if (level === undefined) {
            // Every `features` key is optional (`Capability | undefined`), so a
            // matrix that OMITS a key — the shape a WIP second host ships while its
            // capability matrix is still partial — would otherwise fall through
            // this `if` entirely and leave `gated` (and the emitted surface)
            // untouched: fail OPEN. An omitted rating is not evidence of support,
            // so it is treated the same as an explicit `"unsupported"` for gating
            // purposes, but reported under its own name — the fix is different
            // (rate the feature) from an explicit unsupported (remove the usage or
            // change target), and collapsing them would send the wrong remediation.
            gated[capability] = false;
            reported.add(featureKey);
            diagnostics.push({
                feature: capability,
                level: "error",
                message: `${matrix.name}'s capability matrix does not declare a support level for "${capability}" (ctx.${capability}). Treated as unsupported.`,
                name: "platform_undeclared_feature",
                remediation: `Rate "${featureKey}" in the ${matrix.name} capability matrix as "native", "emulated", or "unsupported" — an undeclared feature fails closed rather than shipping a surface the host may not provide.`,
                target,
            });
        }
    }

    // Second pass: the app-declarable features with no `ctx.*` capability row
    // (see {@link PlatformSignals}). There is no `usage` flag to flip — a
    // `.global()` table or a durable stream is the app's own declaration, not a
    // generated surface codegen can omit — so the diagnostic IS the whole
    // output. Same fail-closed treatment of an undeclared rating as above.
    gateSignalPass({ diagnostics, gatedSignals, matrix, reported, signals, target });

    const liveLevel = matrix.features.liveStreams?.level;
    const liveStreamsWithheld = liveLevel === undefined || liveLevel === "unsupported";

    if (signals.liveContext === true && liveStreamsWithheld) {
        diagnostics.push(liveContextWithheldDiagnostic(matrix, target));
    }

    const cloudflareImports = signals.cloudflareModuleImports ?? [];

    if (cloudflareImports.length > 0 && refusesCloudflareModules(matrix)) {
        // Refused means unrated or unsupported, so anything but `unsupported` here is the unrated case.
        const level = matrix.features.cloudflareModules?.level === "unsupported" ? "unsupported" : undefined;

        diagnostics.push(cloudflareModulesDiagnostic(matrix, target, cloudflareImports, level));
    }

    return { diagnostics, liveStreamsWithheld, signals: gatedSignals, usage: gated };
};

/**
 * Intersect the app's {@link FeatureUsage} with the target's capability matrix.
 *
 * For the default Cloudflare target — whose matrix marks nothing `unsupported`
 * — this returns the usage set unchanged and no diagnostics, so emission (and
 * therefore the golden fixtures) is byte-identical. For a target that marks a
 * used feature `unsupported`, that feature is flipped off in the returned usage
 * (so the downstream `has*` flags omit its `ctx.*` surface) and a
 * `platform_unsupported_feature` diagnostic is recorded. An unknown target has
 * no matrix to gate against, so the surface is left intact and a
 * `platform_unknown_target` diagnostic is the signal.
 */
const gatePlatformFeatures = (usage: FeatureUsage, target: string, signals: PlatformSignals = {}): PlatformGateResult => {
    const matrix = PLATFORM_MATRICES[target];

    if (matrix === undefined) {
        return {
            diagnostics: [
                {
                    level: "error",
                    message: `Unknown deploy target "${target}" — no capability matrix is registered for it. Codegen emitted the full Cloudflare surface un-gated.`,
                    name: "platform_unknown_target",
                    remediation: `Use a registered target (${Object.keys(PLATFORM_MATRICES).join(", ")}) or install the target's @lunora/platform-${target} package.`,
                    target,
                },
            ],
            liveStreamsWithheld: false,
            signals: { ...signals },
            usage: { ...usage },
        };
    }

    return gateAgainstMatrix(usage, matrix, target, signals);
};

/**
 * Whether the target backs named admin tokens' revocation store, which every app carries, so the
 * rating decides whether codegen emits the surface (`_generated/adminRevocations.ts` and the
 * builder's `.adminRevocations()`). Derived rather than declared by the app, so it sits beside the
 * gate instead of in its signal loop. A warning, not an error: the app runs without it and the root
 * admin token still works. An unrated key fails closed like every other; an unregistered target
 * keeps the full surface, as `gatePlatformFeatures` does.
 */
const gateAdminTokenRevocation = (target: string): { diagnostic?: PlatformDiagnostic; supported: boolean } => {
    const matrix = PLATFORM_MATRICES[target];

    if (matrix === undefined) {
        return { supported: true };
    }

    const level = matrix.features.adminTokenRevocation?.level;

    if (level !== undefined && level !== "unsupported") {
        return { supported: true };
    }

    return {
        diagnostic: {
            level: "warn",
            message: `${matrix.name} ${level === undefined ? "does not declare a support level for" : "does not support"} named admin tokens, so codegen omits the admin revocation store (\`_generated/adminRevocations.ts\` and the builder's \`.adminRevocations()\`). The root LUNORA_ADMIN_TOKEN is the only admin credential here.`,
            name: level === undefined ? "platform_undeclared_feature" : "platform_unsupported_feature",
            remediation: `Use the root admin token, or deploy to a target whose capability matrix marks "adminTokenRevocation" as native or emulated.`,
            target,
        },
        supported: false,
    };
};

/**
 * The target's identity plus the feature keys its matrix rates `unsupported`,
 * for the generated `studioFeatures()` payload — how a separately-hosted studio
 * learns which host it is talking to and which pages that host cannot serve.
 * `undefined` for an unregistered target: there is no matrix to report, and
 * the studio then gates on the usage flags alone, exactly as
 * `gatePlatformFeatures` leaves the surface un-gated.
 */
const studioPlatformFor = (target: string): StudioFeaturesResult["platform"] => {
    const matrix = PLATFORM_MATRICES[target];

    if (matrix === undefined) {
        return undefined;
    }

    const unsupported = Object.entries(matrix.features)
        .filter(([, capability]) => capability.level === "unsupported")
        .map(([key]) => key)
        .toSorted(compareCodeUnits);

    return { id: matrix.id, name: matrix.name, unsupported };
};

export type { PlatformDiagnostic, PlatformGateResult, PlatformSignals };
export {
    browserNotConfiguredDiagnostic,
    CAPABILITY_TO_FEATURE,
    DEFAULT_TARGET,
    gateAdminTokenRevocation,
    gateAgainstMatrix,
    gatePlatformFeatures,
    liveStreamsDeliveryAuthorizationDiagnostic,
    needsCloudflareModuleWalk,
    PLATFORM_SIGNAL_KEYS,
    platformFeatureAvailable,
    platformMatrixIds,
    readProjectTarget,
    readTargetDiagnostics,
    resolveCodegenTarget,
    socketRoutesDeliveryAuthorizationDiagnostic,
    studioPlatformFor,
    vectorizeDimensionDiagnostics,
};
