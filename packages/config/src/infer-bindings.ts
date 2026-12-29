/**
 * Zero-config binding inference for Lunora.
 *
 * Mirrors the technique voidzero's `void` plugin uses for Cloudflare apps:
 * detect from code which resources a project uses, then reconcile the implied
 * bindings into `wrangler.jsonc` instead of making the user hand-write them.
 *
 * For Lunora the authoritative, *safe* signal is the worker entry's Durable
 * Object **exports**. wrangler refuses to deploy a `durable_objects` binding
 * whose `class_name` is not exported by the worker, so binding provisioning is
 * driven strictly by which DO classes the entry actually exports — write
 * `export const ShardDO = …` and the binding appears. Capability imports
 * (`@lunora/auth`, `@lunora/scheduler`, `@lunora/storage`, `@lunora/payment`)
 * are softer signals: a project can import `@lunora/auth` with D1-backed
 * sessions and never wire a `SessionDO`, so those drive *hints*, not writes.
 * `@lunora/payment` is softer still — it has no binding at all (payment state
 * rides the app's existing `ShardDO` via `ctx.db`), so its only config need is
 * the provider secret pair the user must put in `.dev.vars`, which the
 * scaffolder can't fabricate; we surface that as a hint. `.global()` schemas
 * drive the `DB` D1 binding (D1 is not a Durable Object, so it has no class).
 */
import type { Dirent } from "node:fs";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import type { CapabilityKey, CodegenResult, NotifyChannels, ServiceBindingIR, SourceCapabilitySignals } from "@lunora/codegen";
import {
    ALL_NOTIFY_CHANNELS,
    capabilitiesUsedBy,
    CAPABILITY_PROBES,
    COMPANION_BINDING,
    createTargetScope,
    DEFAULT_TARGET,
    discoverHttpRoutes,
    discoverLiveStreams,
    discoverNotifyChannels,
    foldCapabilitySignals,
    mayReadCapabilityContext,
    NOTIFY_FILENAME,
    readBoundServiceBindings,
    readProjectConfigLiterals,
    readProjectTarget,
    sourceCapabilitySignals,
} from "@lunora/codegen";
// `worker-entry.ts` lexes the entry's exports; the lexer's wasm must be initialised first.
import { init as initLexer } from "es-module-lexer";
import type { SourceFile, ts } from "ts-morph";
import { Project } from "ts-morph";

import { AUTHORIZATION_SERVER_PREFIX, DEFAULT_AUTH_BASE_PATH, PROTECTED_RESOURCE_PREFIX } from "../../../shared/auth-base-path";
import { withoutComments } from "../../../shared/code-only";
import { compareCodeUnits } from "../../../shared/compare-code-units";
import type { AgentIR } from "./agent-info";
import { discoverAgentInfo } from "./agent-info";
import { readSendEmailBindings } from "./app-secrets";
import type { AuthEnvKeys } from "./auth-env-keys";
import { authEnvKeys } from "./auth-env-keys";
import { importsPackage, mailDeliveryBindings, usesAdapter } from "./configured-secret-sources";
import type { ContainerIR } from "./container-info";
import { discoverContainerInfo } from "./container-info";
import { escapeRegExp } from "./dev-variables-format";
import { discoverIr } from "./discover-info";
import type { DiscoveryCache } from "./discovery-cache";
import { discoverFlagsInfo } from "./flags-info";
import isWithinDirectory from "./is-within-directory";
import { describePaymentProviders, PACKAGE_SECRETS_REGISTRY, renameSource } from "./package-secrets-registry";
import type { QueueIR } from "./queue-info";
import { discoverQueueInfo } from "./queue-info";
import {
    COMPONENT_FILE,
    constructsEventLogClient,
    EVENT_LOG_CLIENT,
    EVENT_LOG_PACKAGE,
    forwardsReplicaExport,
    isUnfollowedSource,
    loadsUnnamedModule,
    parseModule,
    releaseParsedModules,
    resolveModule,
    runtimeSpecifiersOf,
    withModuleResolutionCache,
} from "./replica-export-graph";
import type { SchemaInfo } from "./schema-info";
import { discoverSchemaInfo } from "./schema-info";
import type { DurableObjectSpec } from "./worker-entry";
import {
    composedEntryDurableObjects,
    detectClassExports,
    detectExportedDurableObjects,
    DURABLE_OBJECT_BINDINGS,
    GENERATED_DIRECTORY,
    isMergedProject,
    resolveWorkerEntry,
} from "./worker-entry";
import type { WorkflowIR } from "./workflow-info";
import { discoverWorkflowInfo } from "./workflow-info";

/** Source file extensions worth scanning for capability signals. */
const SOURCE_EXTENSIONS = new Set([".cjs", ".cts", ".js", ".jsx", ".mjs", ".mts", ".ts", ".tsx"]);

/** Directories never worth descending into during a capability scan. */
const IGNORED_DIRECTORIES = new Set([".git", ".lunora-cache", ".wrangler", "dist", GENERATED_DIRECTORY, "node_modules"]);

/** Directories scanned for capability signals when the caller does not override. */
const DEFAULT_SCAN_DIRECTORIES = ["lunora", "src"] as const;

/**
 * Where Next, Nuxt and vinext look for server code beside `src/`. The framework loads these files by their path, so no
 * import leads to them. Read only to decide whether a secret may be dropped.
 */
const FRAMEWORK_DIRECTORIES = ["app", "pages", "plugins", "server"] as const;

const FRAMEWORK_ROOT_FILE = /^(?:(?:instrumentation|middleware|proxy)\.[cm]?[jt]s|(?:app|error)\.vue)$/u;

/** Single-file components, which the capability scan does not read. */
const COMPONENT_EXTENSIONS = new Set([".astro", ".svelte", ".vue"]);

const SECRET_PACKAGE_PATTERN = /["'](?:@lunora|lunorash)\/(?:mail|payment)["'/]/u;

/** Tests sit beside the code they cover and are never deployed. */
const TEST_FILE = /(?:\.(?:spec|test)\.[cm]?[jt]sx?|\/__tests__\/.*)$/u;

const ENV_DB_PATTERN = /\benv\s*\.\s*DB\b/;
const ENV_AI_PATTERN = /\benv\s*\.\s*AI\b/;

// Provisioning behaviour per capability (see plans 027/028/031/032/035/036):
//   kv          → kv_namespaces             → written without an id (wrangler creates the namespace on deploy)
//   hyperdrive  → hyperdrive                → written with a placeholder id (`lunora deploy` creates the config from a connection string)
//   browser     → browser                   → self-describing (binding name only)
//   images      → images                    → self-describing (binding name only)
//   analytics   → analytics_engine_datasets → self-describing (dataset == binding name)
//   pipelines   → pipelines                 → hint (un-mintable remote pipeline name)
//   artifacts   → artifacts                 → written with the Worker's name as namespace (a logged-out dev session leaves it out; deploy creates a pinned one)
//   aiSearch    → ai_search_namespaces      → self-describing (namespace "default" always exists; wrangler creates a missing one)
//   analyticsSql → analytics                → self-describing (binding name only; wrangler >= 4.145.0)

/**
 * Codegen's capabilities config reports, each as the flag `uses<Key>`. What marks
 * one used is not restated here: config folds the same per-file signals codegen
 * reads ({@link sourceCapabilitySignals}) and asks codegen's one matcher
 * ({@link capabilitiesUsedBy}), so a handler that makes codegen wire `ctx.kv`
 * always makes config add or hint the KV binding too. The package
 * {@link secretSourcesFromBindings} reports, and the wording of each hint, are read
 * off the row's probe ({@link CAPABILITY_PROBES}).
 */
const CODEGEN_CAPABILITIES = [
    "ai",
    "aiSearch",
    "analytics",
    "analyticsSql",
    "artifacts",
    "browser",
    "hyperdrive",
    "images",
    "kv",
    "mail",
    // No Cloudflare binding and no secrets of its own: each push channel's secrets
    // are keyed by the channel `lunora/notify.ts` configures — see SECRET_SOURCE_FLAGS.
    "notify",
    "payments",
    "pipelines",
    // Its three `R2_SQL_*` secrets are the whole config need (no binding).
    "r2sql",
    "scheduler",
    "storage",
    "x402",
] as const satisfies ReadonlyArray<CapabilityKey>;

type CodegenCapability = (typeof CODEGEN_CAPABILITIES)[number];

/** The flag a codegen capability is reported under: `kv` → `usesKv`. */
const flagOf = <K extends CodegenCapability>(key: K): `uses${Capitalize<K>}` =>
    // The one cast: TypeScript cannot follow `toUpperCase` into `Capitalize<K>`.
    `uses${key.charAt(0).toUpperCase()}${key.slice(1)}` as `uses${Capitalize<K>}`;

/**
 * The config-only flags: packages codegen wires no `ctx.*` helper for, so they
 * have no row in its table — the package's import is the whole signal.
 */
const CONFIG_ONLY_SOURCES = [
    // Usually imported statically, but a lazy `import("@lunora/auth")` where the
    // auth instance is first built needs the same hint — see FLAG_PACKAGES. The
    // `./worker` subpath exports the same `createAuth`, so it is the same signal.
    ["usesAuth", "@lunora/auth"],
    ["usesAuth", "@lunora/auth/worker"],
    // The Workers CIMD transport (plan 461). No binding and no signal: it needs a
    // compatibility flag, which `lunora doctor` checks against the wrangler config
    // this inference never reads.
    ["usesCimdWorkers", "@lunora/auth/cimd/workers"],
    // The x402 charge rail is an opt-in add-on subpath (not part of the `lunorash`
    // umbrella). It implies no `.dev.vars` secret: the charge recipient is a
    // user-named `[vars]` entry — hint-only. Often loaded lazily on the paid route
    // alone, which still needs the hint — see FLAG_PACKAGES.
    ["usesX402Charge", "@lunora/x402/charge"],
    // Each `@lunora/payment` adapter is its own subpath, and its import is what
    // tells which provider's secrets belong in `.dev.vars.example` — the root
    // import alone cannot say.
    ["usesPaymentAutumn", "@lunora/payment/autumn"],
    ["usesPaymentCreem", "@lunora/payment/creem"],
    ["usesPaymentDev", "@lunora/payment/dev"],
    ["usesPaymentDodopayments", "@lunora/payment/dodopayments"],
    ["usesPaymentPolar", "@lunora/payment/polar"],
    ["usesPaymentStripe", "@lunora/payment/stripe"],
] as const;

/** The import-driven capability flag names. */
type CapabilityFlag = (typeof CONFIG_ONLY_SOURCES)[number][0] | `uses${Capitalize<CodegenCapability>}`;

/**
 * Every flag → the package it reports, sorted by flag so
 * {@link secretSourcesFromBindings} lists sources in a stable order.
 *
 * Every row counts a dynamic `import("…")` of its package as well as a static
 * one — deliberately, for all of them: a lazily loaded package needs its binding
 * or secret just the same. Codegen ignores dynamic imports (it wires a helper off
 * a static one), so config detects a superset of codegen here — harmless for a
 * binding or a secret, where the opposite would build green and throw at runtime.
 */
const FLAG_PACKAGES: ReadonlyArray<readonly [CapabilityFlag, string]> = [
    ...CODEGEN_CAPABILITIES.map((key) => [flagOf(key), CAPABILITY_PROBES[key].moduleSpecifier] as const),
    ...CONFIG_ONLY_SOURCES,
].toSorted(([left], [right]) => compareCodeUnits(left, right));

/**
 * The `@lunora/notify` push channels → the secrets-registry key their secrets are
 * listed under. Like a payment adapter's subpath (#1022), the channel — not the
 * package — says which secrets an app needs, so a `webPush`-only app is not told
 * to set `FCM_*`. Read from `defineNotify({...})` in `lunora/notify.ts`.
 */
const SECRET_SOURCE_FLAGS = [
    ["usesNotifyFcm", "@lunora/notify:fcm"],
    ["usesNotifyFcmTokenSource", "@lunora/notify:fcmTokenSource"],
    ["usesNotifyWebPush", "@lunora/notify:webPush"],
    // `ShardRegistryDO` refuses unsigned requests, so an app with a registry needs
    // `LUNORA_RELAY_SECRET` in `.dev.vars` and on deploy, with no package import to say so.
    ["hostsShardRegistry", "@lunora/do:shardRegistry"],
    // The shard refuses a live subscribe the worker did not sign, with a key derived from this secret.
    ["usesLiveStreams", "@lunora/do:liveStreams"],
    // `EventLogDO` refuses every request without the same secret, and the app that exports it hosts the log.
    ["hostsEventLog", "@lunora/replica:eventLog"],
    // A worker that only constructs `EventLogDOClient` takes the host's value, so its line is a template, never minted.
    ["usesEventLogClient", "@lunora/replica:eventLogClient"],
    // The secret store behind `requestSecretTool`. The tool's own import is the
    // signal, not `@lunora/agent`: an app that imports the package for something
    // else needs no key.
    ["usesRequestSecretTool", "@lunora/agent:requestSecretTool"],
    // Declared in `lunora.config`, not imported: a service with `identity` signs with this app's key, and `incomingCalls`
    // verifies with the callers' public keys.
    ["callsWithIdentity", "@lunora/server:serviceIdentity"],
    ["acceptsServiceCalls", "@lunora/runtime:incomingCalls"],
] as const;

/** The payment flags: each reports one adapter, whose secrets are needed only by an app that builds a provider with it. */
const PAYMENT_ADAPTERS = CONFIG_ONLY_SOURCES.filter((row): row is Extract<(typeof CONFIG_ONLY_SOURCES)[number], readonly [`usesPayment${string}`, string]> =>
    row[0].startsWith("usesPayment"),
);

/** The packages whose sandbox tools (`browserTool`, `jsCodeTool`) provision `BROWSER` / `LOADER` when imported under `lunora/`. */
const SANDBOX_PACKAGES = ["@lunora/agent", "@lunora/agent/sandbox"] as const;

/**
 * The parse prefilter: a file naming no capability package in quotes — the form
 * every static import, re-export and literal dynamic `import()` takes — and
 * reading no `ctx` helper ({@link mayReadCapabilityContext}) is never handed to
 * the TypeScript parser. Plain text, so it also holds for a file a module lexer
 * rejects (JSX, a mid-edit syntax error).
 */
const CAPABILITY_PACKAGE_PATTERN = new RegExp(
    String.raw`["'\x60](?:${[...FLAG_PACKAGES.map(([, source]) => source), ...SANDBOX_PACKAGES, EVENT_LOG_PACKAGE].map((source) => escapeRegExp(source)).join("|")})["'\x60]`,
    "u",
);

/** The hint clause naming what marks a codegen capability used, read off its probe — `@lunora/bindings/kv is imported or ctx.kv is read`. */
const usageOf = (key: CodegenCapability): string => {
    const { contextProperty, moduleSpecifier } = CAPABILITY_PROBES[key];

    return contextProperty === undefined ? `${moduleSpecifier} is imported` : `${moduleSpecifier} is imported or ctx.${contextProperty} is read`;
};

/**
 * A `defineContainer` declaration plus whether its generated DO class is
 * exported by the worker entry. Only exported containers are safe to
 * provision — wrangler rejects a `containers[].class_name` (and its Durable
 * Object binding) that the worker doesn't export.
 */
type InferredContainer = ContainerIR & {
    exported: boolean;
};

/**
 * A `defineWorkflow` declaration plus whether its generated
 * `WorkflowEntrypoint` class is exported by the worker entry. Only exported
 * workflows are safe to provision — wrangler rejects an `exports.<Class>`
 * workflow the worker doesn't export. Workflows are NOT Durable Objects, so this never
 * implies a `durable_objects` binding or migration.
 */
interface InferredWorkflow extends WorkflowIR {
    exported: boolean;
}

/**
 * A `defineAgent` declaration plus whether its generated agent
 * `WorkflowEntrypoint` class (e.g. `SupportAgentWorkflow`) is exported by the
 * worker entry. An agent compiles onto a Cloudflare Workflow, so — exactly like
 * {@link InferredWorkflow} — only exported agents are safe to provision
 * (wrangler rejects an `exports.<Class>` workflow the worker doesn't export), and
 * an agent is NOT a Durable Object (no `durable_objects` binding or migration).
 */
interface InferredAgent extends AgentIR {
    exported: boolean;
}

/**
 * A queue declared in `lunora/queues.ts`. Unlike workflows, a queue needs no
 * worker-entry class export (its `queue()` handler rides `createWorker`), so
 * there is no `exported` flag — every declared queue is reconcilable into the
 * wrangler `queues.producers[]` / `queues.consumers[]`.
 */
type InferredQueue = QueueIR;

interface InferredBindings {
    /** `lunora.config` declares `incomingCalls` → `LUNORA_SERVICE_CALLER_KEYS` (the callers' public keys) in `.dev.vars` (no binding). */
    acceptsServiceCalls: boolean;

    /** Agents declared in `lunora/agents.ts` (exported or not — see {@link InferredAgent.exported}); reconciled into wrangler `exports`. */
    agents: InferredAgent[];

    /**
     * The env names the app passes to `createAuth` as `secret` and `baseURL` when they are not the registry's `AUTH_SECRET` and
     * `AUTH_URL`: the keys the app actually reads. Empty when the source is ambiguous (see {@link authEnvKeys}).
     */
    authEnvKeys?: AuthEnvKeys;

    /** A `lunora.config` service declares `identity` → `LUNORA_SERVICE_SIGNING_KEY` and `LUNORA_SERVICE_KEY_ID` in `.dev.vars` (no binding). */
    callsWithIdentity: boolean;

    /** Containers declared in `lunora/containers.ts` (exported or not — see {@link InferredContainer.exported}). */
    containers: InferredContainer[];

    /** Durable Objects the worker entry exports → safe to bind. */
    durableObjects: DurableObjectSpec[];

    /**
     * The wrangler `flagship[].binding` name implied by `lunora/flags.ts` when it
     * uses the Flagship provider in binding mode — `undefined` for HTTP-mode
     * Flagship, a custom OpenFeature provider, or no flags. The binding needs an
     * un-mintable `app_id`, so it is reconciled as a hint, not auto-written.
     */
    flagshipBinding?: string;

    /** The worker entry exports `EventLogDO`, so the app mints the `LUNORA_RELAY_SECRET` the event log checks on every request. */
    hostsEventLog: boolean;

    /** The app hosts the registry (exports or binds `ShardRegistryDO`, or is merged with its module), so it mints the `LUNORA_RELAY_SECRET` its registry checks. */
    hostsShardRegistry: boolean;

    /**
     * The schema's `.jurisdiction("…")`, when it declares one. Read by the binding
     * hints whose resource takes its residency at creation (Artifacts), so the
     * hint can name the jurisdiction to create it in.
     */
    jurisdiction?: SchemaInfo["jurisdiction"];

    /** The named `.global({ database })` databases the schema uses → each needs its own `DB_<NAME>` D1 binding. */
    namedD1Databases: ReadonlyArray<string>;

    /** Schema declares a `.global()` table → needs the `DB` D1 binding. */
    needsD1: boolean;

    /** Queues declared in `lunora/queues.ts` → reconciled into `queues.producers[]` / `queues.consumers[]`. */
    queues: InferredQueue[];

    /**
     * Sibling Workers declared in `lunora.config` `services` → reconciled into
     * `services[]` (plan 457). `undefined` when the declaration is unreadable, so
     * reconcile leaves every entry alone rather than removing the owned ones.
     */
    services: ServiceBindingIR[] | undefined;
    /** Human-readable provenance for each inferred binding / hint, for logging. */
    signals: string[];
    /** `@lunora/ai` is imported, `ctx.ai` read, or `env.AI` used → needs the `ai` Workers AI binding. */
    usesAi: boolean;
    /** `@lunora/bindings/ai-search` is value-imported or `ctx.aiSearch` read → self-describing `ai_search_namespaces` binding (`AI_SEARCH` on namespace `default`; auto-writeable). */
    usesAiSearch: boolean;

    /** `@lunora/bindings/analytics` is imported or `ctx.analytics` read → self-describing `analytics_engine_datasets` binding (auto-writeable). */
    usesAnalytics: boolean;

    /** `@lunora/bindings/analytics-sql` is value-imported or `ctx.analyticsSql` read → self-describing `analytics` binding (`{ binding: ANALYTICS_SQL }`; auto-writeable, wrangler >= 4.145.0). */
    usesAnalyticsSql: boolean;

    /**
     * `ctx.artifacts` is read or `@lunora/bindings/artifacts` value-imported.
     * Reconcile writes the binding with the Worker's name as its namespace. The first repo
     * `create()` against a missing namespace creates it UNRESTRICTED and the jurisdiction can
     * never change after that, so `lunora deploy` creates a pinned schema's namespace in its
     * jurisdiction, and stops when it can't.
     */
    usesArtifacts: boolean;
    /** `@lunora/auth` is imported (sessions may be D1- or `SessionDO`-backed). */
    usesAuth: boolean;
    /** `@lunora/browser` is imported or `ctx.browser` read → self-describing `browser` binding (auto-writeable). */
    usesBrowser: boolean;
    /** `@lunora/auth/cimd/workers` is imported → needs the `global_fetch_strictly_public` compatibility flag (no binding; `lunora doctor` checks it). */
    usesCimdWorkers: boolean;
    /** The app constructs an `EventLogDOClient`, so it needs the `LUNORA_RELAY_SECRET` its host minted, hosting the log or not. */
    usesEventLogClient: boolean;
    /** `lunora/flags.ts` declares a feature-flag provider (any OpenFeature provider — Flagship or custom). */
    usesFlags: boolean;
    /** `@lunora/hyperdrive` is imported or `ctx.sql` read (reconcile writes `{ binding: "HYPERDRIVE" }` with a placeholder `id`; `lunora deploy` swaps in the created config's). */
    usesHyperdrive: boolean;
    /** `@lunora/bindings/images` is imported or `ctx.images` read → self-describing `images` binding (auto-writeable). */
    usesImages: boolean;
    /** `@lunora/bindings/kv` is imported or `ctx.kv` read (reconcile writes `{ binding: "KV" }` without an id and wrangler creates the namespace on deploy, unless the schema pins a jurisdiction). */
    usesKv: boolean;
    /** The app declares a `defineLiveStream`, so its worker signs every subscribe with a key derived from `LUNORA_RELAY_SECRET`, which its shard checks. */
    usesLiveStreams: boolean;
    /** `@lunora/mail` is imported (no binding is written for it; see {@link InferredBindings.usesResend} for its key). No `ctx.mail` helper exists, so only the import counts. */
    usesMail: boolean;
    /** `@lunora/notify` is imported or `ctx.notify` read (no binding; channel secrets ride the `usesNotifyFcm*` / `usesNotifyWebPush` flags). */
    usesNotify: boolean;
    /** `lunora/notify.ts` configures the `fcm` channel and leaves its token to `fcmFromEnv` → `FCM_SERVICE_ACCOUNT` in `.dev.vars`. */
    usesNotifyFcm: boolean;
    /** The `fcm` channel passes its own `getAccessToken` but takes its project from env → `FCM_PROJECT_ID`. */
    usesNotifyFcmTokenSource: boolean;
    /** `lunora/notify.ts` configures the `webPush` channel → the `VAPID_*` secrets in `.dev.vars`. */
    usesNotifyWebPush: boolean;
    /** `@lunora/payment/autumn` is imported and used → the Autumn secrets in `.dev.vars` (no binding). */
    usesPaymentAutumn: boolean;
    /** `@lunora/payment/creem` is imported and used → the Creem secrets in `.dev.vars` (no binding). */
    usesPaymentCreem: boolean;
    /** `@lunora/payment/dev` is imported and used → the dev provider's webhook secret in `.dev.vars` (no binding). */
    usesPaymentDev: boolean;
    /** `@lunora/payment/dodopayments` is imported and used → the Dodo Payments secrets in `.dev.vars` (no binding). */
    usesPaymentDodopayments: boolean;
    /** `@lunora/payment/polar` is imported and used → the Polar secrets in `.dev.vars` (no binding). */
    usesPaymentPolar: boolean;
    /** `@lunora/payment` is imported or `ctx.payments` read (provider secrets must be set in `.dev.vars`; no binding). */
    usesPayments: boolean;
    /** `@lunora/payment/stripe` is imported and used → the Stripe secrets in `.dev.vars` (no binding). */
    usesPaymentStripe: boolean;
    /** `@lunora/bindings/pipelines` is value-imported or `ctx.pipelines` read (binding needs an un-mintable remote pipeline name; hint-only). */
    usesPipelines: boolean;
    /** `@lunora/bindings/r2sql` is value-imported or `ctx.r2sql` read (needs the `R2_SQL_*` secrets in `.dev.vars`; no binding). */
    usesR2sql: boolean;
    /** `lunora/` value-imports `requestSecretTool` from `@lunora/agent` → the `LUNORA_SECRET_VALUE_KEY` secret in `.dev.vars` (no binding). Read off the same rule codegen gates on. */
    usesRequestSecretTool: boolean;

    /**
     * A mailer may deliver through Resend → `RESEND_API_KEY`. False when no mail is sent, and when every mailer the code builds hands
     * mail to a `send_email` binding the active wrangler scope has.
     */
    usesResend: boolean;
    /** `@lunora/scheduler` is imported or `ctx.scheduler` read. */
    usesScheduler: boolean;
    /** `@lunora/storage` is imported or `ctx.storage` read under `lunora/` (R2 bucket binding name is user-defined). */
    usesStorage: boolean;
    /** `jsCodeTool` is imported from `@lunora/agent` in `lunora/` → self-describing `worker_loaders` binding (`LOADER`). */
    usesWorkerLoader: boolean;
    /** `@lunora/x402/pay` is imported or `ctx.x402` read — the agent-wallet pay rail signs from a Secrets Store binding paired with a spend policy (ActionCtx-only; hint-only). */
    usesX402: boolean;
    /** `@lunora/x402/charge` is imported — the charge rail settles USDC to a recipient address (a public `[vars]` entry, user-named; hint-only). */
    usesX402Charge: boolean;

    /**
     * Paths the Worker serves outside its reserved `/_lunora/*` plane, as written:
     * each `httpRoute.<verb>(path)` route under `lunora/`, plus, when auth is
     * imported, its base path (a literal `basePath` / `authBasePath` option, else
     * `/api/auth`) and the two OAuth discovery prefixes under `/.well-known/`.
     * Reconcile widens them into `assets.run_worker_first` rules. A computed
     * `basePath` and routes added to a Hono `httpRouter` directly are not visible
     * here. `undefined` when the files under `lunora/` could not be parsed.
     */
    workerRoutes: string[] | undefined;
    /** Workflows declared in `lunora/workflows.ts` (exported or not — see {@link InferredWorkflow.exported}). */
    workflows: InferredWorkflow[];
}

/** A `basePath:` or `authBasePath:` option written as a string literal holding an absolute path. */
const AUTH_BASE_PATH_OPTION = /\b(authBasePath|basePath):\s*(["'`])(\/[^"'`$\s]*)\2/gu;

/** A value import of `@lunora/auth` or one of its subpaths. */
const AUTH_IMPORT = /["']@lunora\/auth(?:\/[^"']*)?["']/u;

/** Cheap pre-filter for {@link AUTH_BASE_PATH_OPTION}: `basePath` or `authBasePath` anywhere in the file. */
const BASE_PATH_KEY = /[Bb]asePath/u;

/**
 * Where the app mounts its auth routes: each literal `authBasePath` (the Worker
 * option) in a scanned file, and each literal `basePath` in a file that imports
 * `@lunora/auth` (the `createAuth` option), else the default. A computed value is
 * not seen, so the default stands for it.
 */
const authBasePaths = (scannedFiles: ReadonlySet<string>): string[] => {
    const found = new Set<string>();

    for (const file of scannedFiles) {
        const code = readFileSync(file, "utf8");

        if (!BASE_PATH_KEY.test(code)) {
            continue;
        }

        const source = withoutComments(code);
        const importsAuth = AUTH_IMPORT.test(source);

        for (const [, key, , path] of source.matchAll(AUTH_BASE_PATH_OPTION)) {
            // Trimmed the way the runtime trims `authBasePath`.
            const base = path?.endsWith("/") === true ? path.slice(0, -1) : (path ?? "");

            if (base !== "" && (key === "authBasePath" || importsAuth)) {
                found.add(base);
            }
        }
    }

    return found.size === 0 ? [DEFAULT_AUTH_BASE_PATH] : [...found].toSorted(compareCodeUnits);
};

/**
 * See {@link InferredBindings.workerRoutes}: `undefined` when `lunora/` cannot be
 * parsed, so reconcile leaves `run_worker_first` alone rather than narrowing it
 * to the reserved paths. Codegen reports the same file.
 */
const discoverWorkerRoutes = (projectRoot: string, schemaDirectory: string, usesAuth: boolean, scannedFiles: ReadonlySet<string>): string[] | undefined => {
    const { error, value } = discoverIr(projectRoot, schemaDirectory, undefined, discoverHttpRoutes);

    if (error !== undefined) {
        return undefined;
    }

    const authRoutes = usesAuth ? [...authBasePaths(scannedFiles), PROTECTED_RESOURCE_PREFIX, AUTHORIZATION_SERVER_PREFIX].map((path) => `${path}/*`) : [];

    return [...(value ?? []).map((route) => route.path), ...authRoutes];
};

/**
 * Which capabilities the scanned project uses. A plain value built once from the
 * folded signals: the import-driven flags are {@link FLAG_PACKAGES}'s; `needsD1`
 * (an `env.DB` read) and `usesWorkerLoader` (a sandbox `jsCodeTool` import) are
 * the two not driven by a package import, so they are added explicitly. A `Pick`
 * of {@link InferredBindings}, so a flag the result does not declare fails to compile.
 */
type Capabilities = Pick<
    InferredBindings,
    | CapabilityFlag
    | "acceptsServiceCalls"
    | "callsWithIdentity"
    | "needsD1"
    | "usesEventLogClient"
    | "usesRequestSecretTool"
    | "usesResend"
    | "usesWorkerLoader"
>;

/** A capability scan and every file it read, so a later walk from the worker entry leaves those files alone. */
type CapabilityScan = Omit<Capabilities, "usesResend"> & { scannedFiles: ReadonlySet<string> };

/** A relative module specifier in an import or re-export: `from "./x"`, `from "../y"`. */
const RELATIVE_IMPORT_PATTERN = /\bfrom\s+["']\.{1,2}\//u;

/** Recursively collect the files under `directory` with one of `extensions`. */
const collectSourceFiles = (directory: string, accumulator: string[], extensions: ReadonlySet<string> = SOURCE_EXTENSIONS): void => {
    let entries: Dirent[];

    try {
        entries = readdirSync(directory, { withFileTypes: true });
    } catch (error) {
        const { code } = error as NodeJS.ErrnoException;

        if (code === "ENOENT" || code === "ENOTDIR") {
            return;
        }

        // The code in a directory that cannot be read may need a binding or a secret, so the scan fails as it does for a file.
        throw error;
    }

    for (const entry of entries) {
        if (entry.isDirectory()) {
            if (!IGNORED_DIRECTORIES.has(entry.name)) {
                collectSourceFiles(join(directory, entry.name), accumulator, extensions);
            }

            continue;
        }

        const dotIndex = entry.name.lastIndexOf(".");

        if (dotIndex !== -1 && extensions.has(entry.name.slice(dotIndex))) {
            accumulator.push(join(directory, entry.name));
        }
    }
};

interface InferOptions {
    /** Memoises the source scans, so one CLI invocation parses the project once. */
    cache?: DiscoveryCache;
    /** The wrangler environment whose `send_email` bindings decide whether mail needs Resend. Defaults to the top level. */
    environment?: string;
    projectRoot: string;
    /** Directories (relative to root) to scan. Defaults to `lunora` + `src`. */
    scanDirs?: ReadonlyArray<string>;
    /** Lunora source directory holding `schema.ts`. Defaults to `lunora`. */
    schemaDir?: string;
    /** Leave the `studio.companion` Worker out of the inferred services, for a run that does not deploy it. */
    skipCompanion?: boolean;
    /** The deploy target of the run, when a flag overrides the one `lunora.config.*` names. */
    target?: string;
}

/** The service bindings to reconcile; `skipCompanion` drops the companion for a run that does not deploy it. */
const readInferredServiceBindings = (projectRoot: string, schemaDirectory: string, skipCompanion: boolean): ReturnType<typeof readBoundServiceBindings> => {
    const bound = readBoundServiceBindings(projectRoot, schemaDirectory);

    return skipCompanion ? { ...bound, services: bound.services.filter((service) => service.binding !== COMPANION_BINDING) } : bound;
};

/** The schema facts binding inference reads. */
interface SchemaFacts {
    /** The schema's `.jurisdiction("…")`, for the creation-time hints. */
    jurisdiction: SchemaInfo["jurisdiction"];
    /** The named `.global({ database })` databases, each needing its own `DB_<NAME>` D1 binding. */
    namedD1Databases: ReadonlyArray<string>;
    /** A `.global()` table needs the `DB` D1 binding. */
    needsD1: boolean;
}

/**
 * The schema-derived signals. Delegates to the shared `discoverSchemaInfo` so
 * inference and the wrangler validator read the exact same facts. A missing or
 * unparseable schema yields no D1 need and no jurisdiction — codegen surfaces the
 * actionable error elsewhere.
 */
const schemaFacts = (projectRoot: string, schemaDirectory: string, cache?: DiscoveryCache): SchemaFacts => {
    const { info } = discoverSchemaInfo(projectRoot, schemaDirectory, cache);

    return { jurisdiction: info?.jurisdiction, namedD1Databases: info?.namedD1Databases ?? [], needsD1: info?.hasD1GlobalTable ?? false };
};

/**
 * The parse the last {@link scanCapabilities} left, for the project it scanned. A
 * watch session scans on every codegen pass, and re-parsing every candidate file
 * each time was most of the scan; a file is re-parsed only when its text changed,
 * so nothing stale is ever read. Only the latest project is kept: a host scans one,
 * and one that alternates re-parses on each switch, no worse than not caching.
 */
let lastScan: { project: Project; root: string } | undefined;

/** The project {@link lastScan} keeps for `projectRoot`, replacing another root's. */
const scanProjectOf = (projectRoot: string): Project => {
    const root = resolve(projectRoot);

    if (lastScan?.root !== root) {
        lastScan = { project: new Project({ compilerOptions: { allowJs: true }, skipAddingFilesFromTsConfig: true }), root };
    }

    return lastScan.project;
};

/**
 * Drop the parse {@link lastScan} keeps, and those of the modules its imports led to. That parse is worth keeping only for a host that
 * scans again (a Vite or Rspack dev server, on every codegen pass); a command that scans once
 * calls this, because on a large backend the parse is gigabytes that would otherwise stay in
 * the same process as its codegen run and push both past the default V8 heap.
 */
const releaseBindingScan = (): void => {
    lastScan = undefined;
    releaseParsedModules();
};

/** Parse `code` into `project` as `file`, unless the file is already there with exactly this text. */
const parseIfChanged = (project: Project, file: string, code: string): void => {
    if (project.getSourceFile(file)?.getFullText() !== code) {
        project.createSourceFile(file, code, { overwrite: true });
    }
};

/** Drop every file the last scan parsed and this one did not — a deleted file, or one no longer worth parsing. */
const forgetUnscanned = (project: Project, scanned: ReadonlySet<SourceFile>): void => {
    for (const sourceFile of project.getSourceFiles()) {
        if (!scanned.has(sourceFile)) {
            project.removeSourceFile(sourceFile);
        }
    }
};

/**
 * Scan every source file under `scanDirectories` and decide the capabilities.
 *
 * Each file worth parsing (see {@link CAPABILITY_PACKAGE_PATTERN}) contributes
 * its signals, and the signals are folded ONCE, per file set, before a single
 * call to codegen's matcher. Two of them count only under `lunoraDirectory`, the
 * file set codegen probes: `ctx.<property>` reads — that is the only place a read
 * gets the helper wired, and a hand-written Durable Object in `src/` reading its
 * own `ctx.storage` (the `DurableObjectState`) must not hint an R2 bucket — and
 * sandbox-tool imports, since `discoverSandboxUsage` only reads `lunora/`, so a
 * `src/`-only `browserTool` never registers the dispatcher and a `src/`-only
 * `jsCodeTool` never reaches the `workerLoaders` gate.
 */
const scanCapabilities = (projectRoot: string, scanDirectories: ReadonlyArray<string>, lunoraDirectory: string): CapabilityScan => {
    const lunoraRoot = join(projectRoot, lunoraDirectory);
    const project = scanProjectOf(projectRoot);
    const candidates: { file: string; inLunora: boolean }[] = [];
    const scannedFiles = new Set<string>();
    const lunoraFiles: SourceCapabilitySignals[] = [];
    const otherFiles: SourceCapabilitySignals[] = [];
    // One scope for the whole scan: a target a barrel reaches from several files is parsed once.
    const targets = createTargetScope();
    let usesEnvAi = false;
    let usesEnvDatabase = false;

    for (const relativeDirectory of scanDirectories) {
        const absolute = join(projectRoot, relativeDirectory);

        if (!existsSync(absolute) || !statSync(absolute).isDirectory()) {
            continue;
        }

        const files: string[] = [];

        collectSourceFiles(absolute, files);

        for (const file of files) {
            scannedFiles.add(file);

            const code = readFileSync(file, "utf8");
            const inLunora = isWithinDirectory(file, lunoraRoot);

            usesEnvAi ||= ENV_AI_PATTERN.test(code);
            usesEnvDatabase ||= ENV_DB_PATTERN.test(code);

            // A `lunora/` file that imports a relative module can reach a capability through that module (a barrel that
            // re-exports the agent package's tool), so it is parsed even without a package name or context read there.
            // A file that names the client may import it from a barrel that is not a candidate, so it is parsed for that import too.
            if (
                CAPABILITY_PACKAGE_PATTERN.test(code) ||
                code.includes(EVENT_LOG_CLIENT) ||
                (inLunora && (mayReadCapabilityContext(code) || RELATIVE_IMPORT_PATTERN.test(code)))
            ) {
                // Registered now, while the program is not built, so the text is not kept for the signal pass. A file
                // whose text is unchanged since the last scan keeps its parse — and with it codegen's per-file caches.
                parseIfChanged(project, file, code);

                candidates.push({ file, inLunora });
            }
        }
    }

    // Forget what the last scan parsed and this one did not (a deleted file, or one no longer worth parsing), before any
    // signal is read, so the project holds exactly this scan's file set.
    // By identity, not by path string: ts-morph stores a standardized absolute path, which a relative root or a
    // Windows spelling of `file` would never equal.
    forgetUnscanned(project, new Set(candidates.map(({ file }) => project.getSourceFileOrThrow(file))));

    // Each file's signals come from `@lunora/codegen`'s own per-file probe over a parsed AST, so a type-only import, or a
    // `ctx.kv` inside a comment or a string, implies nothing here, exactly as it implies nothing to codegen. Every candidate
    // is in the project before any is read: removing a file after its own read made the next relative import re-resolve
    // against a rebuilt program, which took minutes on a backend with a few hundred files.
    for (const { file, inLunora } of candidates) {
        (inLunora ? lunoraFiles : otherFiles).push(sourceCapabilitySignals(project.getSourceFileOrThrow(file), targets));
    }

    const lunora = foldCapabilitySignals(lunoraFiles);
    const everywhere = foldCapabilitySignals([lunora, ...otherFiles]);
    // Config counts a dynamic `import()` like a static one (see FLAG_PACKAGES).
    const imports = new Set([...everywhere.valueImports, ...everywhere.dynamicImports]);
    const used = capabilitiesUsedBy({ contextReads: lunora.contextReads, valueImports: imports });
    // A flag may name several sources (`usesAuth`): it is set when any of them is imported.
    const configOnly = new Map<CapabilityFlag, boolean>();

    for (const [flag, source] of CONFIG_ONLY_SOURCES) {
        configOnly.set(flag, (configOnly.get(flag) ?? false) || imports.has(source));
    }

    // The one widening `Object.fromEntries` forces: its keys are exactly the `CapabilityFlag`s.
    const flags = Object.fromEntries([...CODEGEN_CAPABILITIES.map((key) => [flagOf(key), used.has(key)] as const), ...configOnly]) as Record<
        CapabilityFlag,
        boolean
    >;

    // Read off `lunora.config` by parsing it (the same reader codegen uses), not by running it.
    const { incomingCalls, services } = readProjectConfigLiterals(projectRoot);

    return {
        ...flags,
        acceptsServiceCalls: incomingCalls !== undefined,
        callsWithIdentity: Object.values(services?.declared ?? {}).some((service) => service.identity !== undefined),
        needsD1: usesEnvDatabase,
        usesEventLogClient: candidates.some(({ file }) => constructsEventLogClient(project.getSourceFileOrThrow(file))),
        usesRequestSecretTool: lunora.requestSecretTool,
        usesAi: used.has("ai") || usesEnvAi,
        // A sandbox `browserTool` provisions BROWSER even without a direct
        // `@lunora/browser` import: the browser op runs on the dispatcher's ctx.
        usesBrowser: used.has("browser") || lunora.sandboxTools.usesSandboxBrowser,
        usesWorkerLoader: lunora.sandboxTools.usesSandboxLoader,
        scannedFiles,
    };
};

/** Provenance lines for declared DO containers / workflows / agents. */
const describeDeclaredExports = (
    containers: ReadonlyArray<InferredContainer>,
    workflows: ReadonlyArray<InferredWorkflow>,
    agents: ReadonlyArray<InferredAgent>,
): string[] => [
    ...containers.map((container) =>
        container.exported
            ? `${container.bindingName}/${container.className} (container "${container.exportName}" declared and exported)`
            : `hint: container "${container.exportName}" is declared but ${container.className} is not exported by the worker entry — add \`export * from "./lunora/_generated/containers"\``,
    ),
    ...workflows.map((workflow) =>
        workflow.exported
            ? `exports.${workflow.className} (workflow "${workflow.exportName}" declared and exported)`
            : `hint: workflow "${workflow.exportName}" is declared but ${workflow.className} is not exported by the worker entry — add \`export * from "./lunora/_generated/workflows"\``,
    ),
    ...agents.map((agent) =>
        agent.exported
            ? `exports.${agent.className} (agent "${agent.exportName}" declared and exported)`
            : `hint: agent "${agent.exportName}" is declared but ${agent.className} is not exported by the worker entry — add \`export * from "./lunora/_generated/agents"\``,
    ),
];

/**
 * Provenance lines implied by capability imports. Each entry is a predicate on
 * the scanned capabilities plus the signal it contributes when true; `schema`
 * supplies the facts a hint needs to name where to create a resource.
 */
const describeCapabilitySignals = (capabilities: Capabilities, exported: ReadonlySet<string>, schema: SchemaFacts): string[] => {
    const rules: ReadonlyArray<[boolean, string]> = [
        [capabilities.usesAi, `AI (${usageOf("ai")}, env.AI is used, or an agent is declared)`],
        [
            capabilities.usesAuth && !exported.has("SessionDO"),
            "hint: @lunora/auth is imported; its tables are D1-backed by default. For DO-backed auth (what @better-auth/scim needs), pass `namespace` to .auth() and export the generated auth DO class",
        ],
        [capabilities.usesScheduler && !exported.has("SchedulerDO"), `hint: ${usageOf("scheduler")}, but no SchedulerDO is exported by the worker entry`],
        [capabilities.usesStorage, `hint: ${usageOf("storage")}; add an r2_buckets binding (bucket binding names are user-defined)`],
        [capabilities.usesResend, `hint: ${usageOf("mail")}; set RESEND_API_KEY in .dev.vars (obtain at https://resend.com/api-keys)`],
        [capabilities.usesPayments, `hint: ${usageOf("payments")}; set the provider secrets in .dev.vars — ${describePaymentProviders()}`],
        // Self-describing bindings: the binding name is the whole config (no remote
        // id to mint), so reconcile auto-writes them like the DO/D1 bindings.
        [capabilities.usesBrowser, `browser (${usageOf("browser")}, or a sandbox browserTool imported in lunora/) — self-describing { binding: BROWSER }`],
        [capabilities.usesImages, `images (${usageOf("images")}) — self-describing { binding: IMAGES }`],
        [capabilities.usesAnalytics, `analytics_engine_datasets (${usageOf("analytics")}) — self-describing { binding: ANALYTICS, dataset }`],
        [capabilities.usesWorkerLoader, "worker_loaders (jsCodeTool imported in lunora/) — self-describing { binding: LOADER }"],
        [
            capabilities.usesAiSearch,
            `ai_search_namespaces (${usageOf("aiSearch")}) — self-describing { binding: AI_SEARCH, namespace: "default" }; remote-only, so \`lunora dev\` reaches the deployed AI Search service`,
        ],
        [
            capabilities.usesAnalyticsSql,
            `analytics (${usageOf("analyticsSql")}) — self-describing { binding: ANALYTICS_SQL }; needs wrangler >= 4.145.0, and is remote-only, so \`lunora dev\` queries the account's live analytics`,
        ],
        // Hint bindings: each needs a remote resource Lunora can't fabricate (a
        // Pipelines pipeline name), so they surface as hints — never an
        // auto-write — exactly like R2's user-defined bucket name.
        [
            capabilities.usesKv,
            schema.jurisdiction === undefined
                ? `kv_namespaces (${usageOf("kv")}) — { binding: KV } with no id; wrangler creates the namespace on the first deploy`
                : `hint: ${usageOf("kv")} and the schema pins "${schema.jurisdiction}"; create the namespace with --jurisdiction ${schema.jurisdiction} and add a kv_namespaces binding ({ binding, id })`,
        ],
        [
            capabilities.usesHyperdrive,
            `hyperdrive (${usageOf("hyperdrive")}) — { binding: HYPERDRIVE } with a placeholder id; dev uses an embedded Postgres and \`lunora deploy\` creates the config`,
        ],
        [
            capabilities.usesPipelines,
            `hint: ${usageOf("pipelines")}; run 'wrangler pipelines create <name>' and add a 'pipelines' binding ({ binding, stream }) — the pipeline resource can't be auto-provisioned`,
        ],
        [
            capabilities.usesArtifacts,
            schema.jurisdiction === undefined
                ? `artifacts (${usageOf("artifacts")}) — { binding: ARTIFACTS, namespace }`
                : `hint: ${usageOf("artifacts")}; the schema pins data to "${schema.jurisdiction}", so create the namespace in that jurisdiction first and add { binding: ARTIFACTS, namespace } yourself — \`lunora deploy\` then checks it (a first create() in dev would make it unrestricted)`,
        ],
        [
            capabilities.usesX402Charge,
            "hint: @lunora/x402/charge is imported; set the recipient wallet address as a [vars] entry (the var name is yours to choose) and pass it to the charge config — the x402 facilitator settles USDC to that address",
        ],
        [
            capabilities.usesX402,
            `hint: ${usageOf("x402")} (ActionCtx-only, spends real funds); add a secrets_store_secrets[] binding for the agent wallet key (name it to match signer.secretName) and pair the pay rail with a spend policy — ctx.secrets reads a Secrets Store binding, not .dev.vars, so the key can't be auto-provisioned`,
        ],
    ];

    return rules.filter(([active]) => active).map(([, signal]) => signal);
};

/** Build the human-readable provenance list. */
const describeSignals = (
    durableObjects: DurableObjectSpec[],
    schema: SchemaFacts,
    capabilities: Capabilities,
    containers: ReadonlyArray<InferredContainer> = [],
    workflows: ReadonlyArray<InferredWorkflow> = [],
    agents: ReadonlyArray<InferredAgent> = [],
): string[] => {
    const exported = new Set(durableObjects.map((object) => object.className));
    const signals = durableObjects.map((object) => `${object.binding}/${object.className} (exported by worker entry)`);

    if (schema.needsD1) {
        signals.push("DB (.global() table declared)");
    }

    signals.push(...describeDeclaredExports(containers, workflows, agents), ...describeCapabilitySignals(capabilities, exported, schema));

    return signals;
};

/** Whether the app declares a `defineLiveStream`, which needs the relay secret its shard checks every subscribe against. */
const declaresLiveStreams = (projectRoot: string, schemaDirectory: string): boolean => {
    const { error, value } = discoverIr(projectRoot, schemaDirectory, undefined, discoverLiveStreams);

    // A declaration codegen cannot read still declares a stream, and codegen reports why.
    return error !== undefined || (value ?? []).length > 0;
};

/**
 * Whether the app hosts `ShardRegistryDO`: it exports or binds the class, or a merged app carries the
 * registry in `LunoraDO`. codegen writes `shardRegistry.ts` for every `.shardBy()` schema, so the file's
 * presence alone does not host the registry.
 */
const hostsShardRegistry = (durableObjects: ReadonlyArray<DurableObjectSpec>, generatedDirectory: string): boolean =>
    durableObjects.some((object) => object.binding === "SHARD_REGISTRY") ||
    (isMergedProject(generatedDirectory) && existsSync(join(generatedDirectory, "shardRegistry.ts")));

/**
 * The modules `roots` reach through local imports, themselves included. A module in `leaves` is not entered, and neither is a generated
 * one, since codegen writes neither a client construction nor a mailer. Imports are read from the TypeScript parse of each module. Lazy, so a
 * caller that has its answer reads no further.
 */
// eslint-disable-next-line func-style -- a generator has no arrow form
function* reachableModules(roots: Iterable<string>, leaves: ReadonlySet<string>, generatedRoot: string): Generator<ts.SourceFile> {
    const pending = [...roots];
    const visited = new Set<string>();

    for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
        if (visited.has(file)) {
            continue;
        }

        visited.add(file);

        const source = parseModule(file);

        yield source;

        for (const specifier of runtimeSpecifiersOf(source)) {
            const target = resolveModule(file, specifier);

            if (target !== undefined && !leaves.has(target) && !isWithinDirectory(target, generatedRoot)) {
                pending.push(target);
            }
        }
    }
}

/**
 * Whether the worker entry constructs `EventLogDOClient`, in its own file or in a module it reaches that {@link scanCapabilities} did not read:
 * construction needs the secret wherever it is. A file only reaches the ts-morph parse when its text names the client or a capability package.
 */
const entryConstructsEventLogClient = (modules: Iterable<ts.SourceFile>): boolean => {
    const project = new Project({ compilerOptions: { allowJs: true }, skipAddingFilesFromTsConfig: true });

    for (const { fileName, text } of modules) {
        if (
            (CAPABILITY_PACKAGE_PATTERN.test(text) || text.includes(EVENT_LOG_CLIENT)) &&
            constructsEventLogClient(project.createSourceFile(fileName, text, { overwrite: true }))
        ) {
            return true;
        }
    }

    return false;
};

/** Whether a component names the mail or the payment package. Its template may use what the script imports, so what it does with it cannot be told. */
const isSecretComponent = ({ fileName }: ts.SourceFile): boolean =>
    COMPONENT_FILE.test(fileName) && SECRET_PACKAGE_PATTERN.test(readFileSync(fileName, "utf8"));

/** Whether `modules` are all the code the Worker may load, and this can read every one of them. */
const isWholeApp = (modules: ReadonlyArray<ts.SourceFile>): boolean => {
    const inspected = new Set<string>();

    return !modules.some(
        (source) =>
            isSecretComponent(source) ||
            loadsUnnamedModule(source) ||
            runtimeSpecifiersOf(source).some((specifier) => isUnfollowedSource(source.fileName, specifier, inspected)),
    );
};

/** The files a framework loads by their path: those outside the scanned directories, and every component. */
const frameworkFiles = (projectRoot: string, scanDirectories: ReadonlyArray<string>): string[] => {
    const files = readdirSync(projectRoot)
        .filter((name) => FRAMEWORK_ROOT_FILE.test(name))
        .map((name) => join(projectRoot, name));

    for (const directory of FRAMEWORK_DIRECTORIES) {
        collectSourceFiles(join(projectRoot, directory), files);
    }

    for (const directory of new Set([...scanDirectories, ...FRAMEWORK_DIRECTORIES])) {
        collectSourceFiles(join(projectRoot, directory), files, COMPONENT_EXTENSIONS);
    }

    return files;
};

/** The flags for the secrets an import alone does not settle, from the code the app deploys and the wrangler config of this run. */
const configuredSecretFlags = (
    scanned: Omit<CapabilityScan, "scannedFiles">,
    roots: ReadonlyArray<string>,
    generatedRoot: string,
    options: InferOptions,
): Pick<Capabilities, "usesResend" | (typeof PAYMENT_ADAPTERS)[number][0]> => {
    const { projectRoot } = options;
    const framework = frameworkFiles(projectRoot, options.scanDirs ?? DEFAULT_SCAN_DIRECTORIES);
    // Walked only for an app with a key to drop, or with files the scan did not read.
    const modules =
        framework.length > 0 || scanned.usesMail || PAYMENT_ADAPTERS.some(([flag]) => scanned[flag])
            ? [
                  ...reachableModules(
                      [...roots, ...framework].filter((file) => !TEST_FILE.test(file.slice(projectRoot.length))),
                      new Set(),
                      generatedRoot,
                  ),
              ]
            : [];
    const adapters = new Set(PAYMENT_ADAPTERS.map(([, source]) => source).filter((source) => importsPackage(modules, source)));
    const usesMail = importsPackage(modules, "@lunora/mail");
    // Only Cloudflare has `send_email` bindings: on any other host a mailer falls back to Resend whatever the config lists.
    const onCloudflare = (options.target ?? readProjectTarget(projectRoot) ?? DEFAULT_TARGET) === "cloudflare";
    const configured = usesMail && onCloudflare ? readSendEmailBindings(projectRoot, options.environment) : new Set<string>();
    // Inspects the installed packages too, so only for an app with a key to drop.
    const wholeApp = (adapters.size > 0 || configured.size > 0) && isWholeApp(modules);
    const needed = configured.size > 0 && wholeApp ? mailDeliveryBindings(modules) : undefined;

    return {
        ...(Object.fromEntries(PAYMENT_ADAPTERS.map(([flag, source]) => [flag, adapters.has(source) && (!wholeApp || usesAdapter(modules, source))])) as Pick<
            Capabilities,
            (typeof PAYMENT_ADAPTERS)[number][0]
        >),
        usesResend: usesMail && !(needed !== undefined && [...needed].every((name) => configured.has(name))),
    };
};

/**
 * Whether the worker entry hosts `EventLogDO`. A composed entry star-re-exports only the generated
 * modules, so it never hosts the log by itself. A hand-written entry can reach the class through a
 * barrel, so star re-exports are followed rather than reading only the entry's own export list.
 */
const hostsEventLog = (entry: ReturnType<typeof resolveWorkerEntry>): boolean =>
    !entry.composed && entry.path !== undefined && forwardsReplicaExport(entry.path, "EventLogDO", undefined, new Set());

/** The notify channel flags behind the channels' secret sources; `ownCredentials` FCM needs none. */
const notifyChannelFlags = (
    channels: NotifyChannels | undefined,
): Pick<InferredBindings, "usesNotifyFcm" | "usesNotifyFcmTokenSource" | "usesNotifyWebPush"> => {
    return {
        usesNotifyFcm: channels?.fcm === "env",
        usesNotifyFcmTokenSource: channels?.fcm === "ownToken",
        usesNotifyWebPush: channels?.hasWebPush ?? false,
    };
};

/** The generated classes wrangler binds by `class_name`, so each must be exported by the worker entry. */
type ExportedClasses = Pick<InferredBindings, "agents" | "containers" | "workflows">;

/** The declared classes as codegen reports them. */
type DeclaredClasses = Pick<CodegenResult, "agents" | "containers" | "workflows">;

interface ExportedClassesOptions extends Pick<InferOptions, "cache" | "projectRoot" | "schemaDir"> {
    /** What a caller that just ran codegen already has, used instead of discovering each kind again in a ts-morph program of its own. */
    declared?: DeclaredClasses;
}

const detectGeneratedClassExports = (
    projectRoot: string,
    schemaDirectory: string,
    entry: ReturnType<typeof resolveWorkerEntry>,
    cache: DiscoveryCache | undefined,
    declared?: DeclaredClasses,
): ExportedClasses => {
    const classes = declared ?? {
        agents: discoverAgentInfo(projectRoot, schemaDirectory).agents,
        containers: discoverContainerInfo(projectRoot, schemaDirectory, cache).containers,
        workflows: discoverWorkflowInfo(projectRoot, schemaDirectory).workflows,
    };

    return {
        // Agents compile onto Cloudflare Workflows, so — like workflows — only an
        // exported agent WorkflowEntrypoint class is safe to reconcile into `exports`.
        agents: detectClassExports(entry, classes.agents, "agents"),
        containers: detectClassExports(entry, classes.containers, "containers"),
        workflows: detectClassExports(entry, classes.workflows, "workflows"),
    };
};

/**
 * The declared containers, workflows and agents and whether the worker entry exports each: the part of
 * {@link inferLunoraBindings} an export-gap check needs, without the capability scan that parses every
 * source file under the scan directories.
 */
const inferExportedClasses = async (options: ExportedClassesOptions): Promise<ExportedClasses> => {
    await initLexer();

    return detectGeneratedClassExports(
        options.projectRoot,
        options.schemaDir ?? "lunora",
        resolveWorkerEntry(options.projectRoot),
        options.cache,
        options.declared,
    );
};

const inferBindings = (options: InferOptions): InferredBindings => {
    const schemaDirectory = options.schemaDir ?? "lunora";
    const scanDirectories = options.scanDirs ?? DEFAULT_SCAN_DIRECTORIES;

    const scan = (): CapabilityScan => scanCapabilities(options.projectRoot, scanDirectories, schemaDirectory);
    const { scannedFiles, ...scannedCapabilities } =
        options.cache === undefined ? scan() : options.cache.memo(`capabilities:${options.projectRoot}:${schemaDirectory}:${scanDirectories.join(",")}`, scan);
    const entry = resolveWorkerEntry(options.projectRoot);
    let durableObjects: DurableObjectSpec[];

    if (entry.composed) {
        // The composed entry star-re-exports the generated `SchedulerDO` / `ShardRegistryDO`
        // modules codegen wrote, so those classes count as exported. A merging app exports
        // `LunoraDO` instead.
        const composedClasses = composedEntryDurableObjects(join(options.projectRoot, schemaDirectory, GENERATED_DIRECTORY));

        durableObjects = composedClasses.map((className) => {
            return { binding: DURABLE_OBJECT_BINDINGS[className], className };
        });
    } else {
        durableObjects = entry.path === undefined ? [] : detectExportedDurableObjects(entry.path);
    }

    const discoveredSchema = schemaFacts(options.projectRoot, schemaDirectory, options.cache);
    const schema: SchemaFacts = { ...discoveredSchema, needsD1: scannedCapabilities.needsD1 || discoveredSchema.needsD1 };
    const { agents, containers, workflows } = detectGeneratedClassExports(options.projectRoot, schemaDirectory, entry, options.cache);
    const generatedRoot = join(options.projectRoot, schemaDirectory, GENERATED_DIRECTORY);
    const entryRoots = entry.composed || entry.path === undefined ? [] : [entry.path];
    const capabilities = {
        ...scannedCapabilities,
        ...configuredSecretFlags(scannedCapabilities, [...scannedFiles, ...entryRoots], generatedRoot, options),
        // An agent calls Workers AI through `env.AI` (a `@cf/...` model, voice, memory
        // extraction) without the app importing `@lunora/ai` or reading `ctx.ai`, so a
        // declared agent needs the binding on its own.
        usesAi: scannedCapabilities.usesAi || agents.length > 0,
    };
    // Queues need no worker-entry export (their `queue()` handler rides
    // `createWorker`), so the discovered list is reconcilable as-is.
    const queues = [...discoverQueueInfo(options.projectRoot, schemaDirectory).queues];
    // Feature flags are declared in `lunora/flags.ts` (any OpenFeature provider).
    // Only a Flagship binding-mode provider implies a wrangler `flagship` binding
    // (its `app_id` is un-mintable → reconciled as a hint, never auto-written).
    const { flags } = discoverFlagsInfo(options.projectRoot, schemaDirectory);
    const notifyIr = discoverIr(options.projectRoot, schemaDirectory, NOTIFY_FILENAME, discoverNotifyChannels);
    const flagshipBinding = flags?.provider === "flagship" && flags.mode === "binding" ? flags.bindingName : undefined;

    const hostsRegistry = hostsShardRegistry(durableObjects, generatedRoot);
    const hostsLog = hostsEventLog(entry);
    const entryUsesClient = entryConstructsEventLogClient(reachableModules(entryRoots, scannedFiles, generatedRoot));

    const signals = describeSignals(durableObjects, schema, capabilities, containers, workflows, agents);

    // A hand-written entry opts in by exporting `LunoraDO` itself; with the merge
    // module written and no such export, `durableObjects.merge` changed nothing.
    if (
        !entry.composed &&
        isMergedProject(join(options.projectRoot, schemaDirectory, GENERATED_DIRECTORY)) &&
        !durableObjects.some((object) => object.className === "LunoraDO")
    ) {
        signals.push(
            "hint: durableObjects.merge is set, but the worker entry exports no LunoraDO — export one built with mergeDurableObjects, or the classes stay separate",
        );
    }

    if (flagshipBinding !== undefined) {
        signals.push(
            `hint: lunora/flags.ts uses Flagship in binding mode; add a flagship binding ({ binding: "${flagshipBinding}", app_id }) — the app_id can't be auto-provisioned`,
        );
    }

    // Codegen throws, naming the entry, on a declaration it cannot wire; that
    // error surfaces there, so inference only reconciles what resolves.
    const resolved = readInferredServiceBindings(options.projectRoot, schemaDirectory, options.skipCompanion === true);
    const services = resolved.error === undefined ? resolved.services : undefined;

    if (resolved.error !== undefined) {
        signals.push(`hint: lunora.config \`services\` not reconciled — ${resolved.error}`);
    }

    signals.push(
        ...resolved.services.map((service) =>
            // The companion is Lunora's own Worker, enabled by `studio.companion`, not a `services` declaration.
            service.binding === COMPANION_BINDING
                ? `${service.binding} → ${service.worker} (studio.companion)`
                : `${service.binding} → ${service.worker} (lunora.config services.${service.name})`,
        ),
    );

    const workerRoutes = discoverWorkerRoutes(options.projectRoot, schemaDirectory, capabilities.usesAuth, scannedFiles);

    return {
        // The scanned flags first: `needsD1` below replaces the raw `env.DB` flag
        // with the schema-augmented value computed above.
        ...capabilities,
        usesEventLogClient: capabilities.usesEventLogClient || entryUsesClient,
        agents,
        authEnvKeys: authEnvKeys(scannedFiles, capabilities.usesAuth),
        containers,
        durableObjects,
        flagshipBinding,
        ...(schema.jurisdiction === undefined ? {} : { jurisdiction: schema.jurisdiction }),
        namedD1Databases: schema.namedD1Databases,
        needsD1: schema.needsD1,
        queues,
        services,
        signals,
        usesFlags: flags !== undefined,
        // An unreadable `lunora/notify.ts` still declares notify: both channels are reported so
        // their secrets are scaffolded and preflighted rather than silently dropped.
        ...notifyChannelFlags(notifyIr.error === undefined ? notifyIr.value : ALL_NOTIFY_CHANNELS),
        usesLiveStreams: declaresLiveStreams(options.projectRoot, schemaDirectory),
        hostsEventLog: hostsLog,
        hostsShardRegistry: hostsRegistry,
        workerRoutes,
        workflows,
    };
};

/**
 * The secret sources a project uses — the {@link PACKAGE_SECRETS_REGISTRY} keys
 * whose secrets it needs, derived from its already-resolved {@link InferredBindings}.
 *
 * This is the canonical bridge between binding inference and the
 * `.dev.vars.example` scaffolding in `scaffold-dev-variables.ts`. The result is
 * {@link FLAG_PACKAGES}' sources whose flag is `true` in `bindings` (for mail, `usesResend`) — in
 * flag-name order — followed by the configured `@lunora/notify` channels
 * ({@link SECRET_SOURCE_FLAGS}), keeping only sources that carry secrets.
 */
const secretSourcesFromBindings = (bindings: InferredBindings): string[] => [
    ...[...FLAG_PACKAGES, ...SECRET_SOURCE_FLAGS]
        // `@lunora/mail`'s one secret is Resend's key, which a mailer on a `send_email` binding never reads.
        .filter(([flag, source]) => bindings[flag === "usesMail" ? "usesResend" : flag] && PACKAGE_SECRETS_REGISTRY[source] !== undefined)
        .map(([, source]) => source),
    ...(bindings.authEnvKeys?.secret === undefined ? [] : [renameSource("@lunora/auth", "AUTH_SECRET", bindings.authEnvKeys.secret)]),
    ...(bindings.authEnvKeys?.url === undefined ? [] : [renameSource("@lunora/auth", "AUTH_URL", bindings.authEnvKeys.url)]),
];

/**
 * Scan a Lunora project and report which Cloudflare bindings its code implies.
 * Read-only: performs no writes. Binding provisioning is driven by the worker
 * entry's Durable Object exports plus the schema's D1 need; capability imports
 * surface as hints.
 */
const inferLunoraBindings = async (options: InferOptions): Promise<InferredBindings> => {
    await initLexer();

    return withModuleResolutionCache(() => inferBindings(options));
};

/**
 * The project's secret sources, read with the schema directory a dev plugin was given. When its bindings cannot be read, `undefined`
 * is returned (and `info` told why) so every dev secret is generated, and a broken tsconfig or barrel does not stop dev startup.
 */
const secretSourcesOrUndefined = async (projectRoot: string, schemaDirectory: string, info: (message: string) => void): Promise<string[] | undefined> => {
    try {
        return secretSourcesFromBindings(await inferLunoraBindings({ projectRoot, schemaDir: schemaDirectory }));
    } catch (error) {
        info(`could not read the project's bindings, so every dev secret is generated: ${error instanceof Error ? error.message : String(error)}`);

        return undefined;
    }
};

export type { AuthEnvKeys } from "./auth-env-keys";
export type {
    DeclaredClasses,
    ExportedClasses,
    ExportedClassesOptions,
    InferOptions,
    InferredAgent,
    InferredBindings,
    InferredContainer,
    InferredQueue,
    InferredWorkflow,
};
export { inferExportedClasses, inferLunoraBindings, releaseBindingScan, secretSourcesFromBindings, secretSourcesOrUndefined };
