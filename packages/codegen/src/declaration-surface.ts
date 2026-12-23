/**
 * The first phase of a codegen run: everything that must be known — and
 * rendered — before a single handler's type is inferred.
 *
 * # Why this is a phase and not just the top of `runCodegen`
 *
 * `discoverFunctions` reads each handler's return type out of the ts-morph
 * `Project` as it stands at that moment. Every type a handler can name resolves
 * through `dataModel.ts` (`Doc`/`Id`) or `server.ts` (the schema-typed `ctx.db`
 * and its paginated results), so whichever version of those two files the
 * project happens to hold is what inference sees. Render them late and pass 1
 * infers against the PREVIOUS run's declarations — a table added this run has no
 * `Doc`, the return collapses to `unknown`, and the collapse is written into
 * `api.ts`. The tree then only converges on a second `lunora codegen`, which is
 * what pushes projects into wrapping the CLI in a
 * run-until-the-hash-stops-changing loop (issue #283).
 *
 * So the ordering constraint is real and load-bearing, and it is why this
 * boundary exists: everything here happens strictly before inference, and
 * nothing here may depend on it. That second half is what makes the split safe —
 * none of `emitServer`'s inputs was ever derived from the discovered functions,
 * they were merely computed further down the file.
 *
 * # What it deliberately does not do
 *
 * It does not WRITE. The rendered files reach the ts-morph project in memory and
 * nothing else, because a run can still throw between here and the write phase
 * (`assertNoMaskedShapeTable`, a parse error in a handler) — and a new
 * `dataModel.ts` committed beside a stale `api.ts` is worse than no output,
 * especially on a table removal, where `Doc_x` disappears while every file
 * referencing it stays.
 */
import { join } from "node:path";

import { LunoraError } from "@lunora/errors";
import type { Project } from "ts-morph";

import { assertRequiredPackages } from "./assert-required-packages";
import type { CapabilityKey } from "./capabilities";
import { usedCapabilities } from "./capabilities";
import { discoverAgents } from "./discover/agents";
import { declaresAlerts } from "./discover/alerts";
import { declaresRootModule, defaultExportDeclaration } from "./discover/ast";
import type { AuthClaim } from "./discover/auth-claims";
import discoverAuthClaims from "./discover/auth-claims";
import { discoverCloudflareModuleImports } from "./discover/cloudflare-modules";
import { discoverContainers } from "./discover/containers";
import discoverCrons from "./discover/crons";
import { discoverEnv } from "./discover/env";
import type { FeatureUsage } from "./discover/feature-usage";
import { discoverCapabilitySignals, featureUsageOf } from "./discover/feature-usage";
import { isEventCatalogDeclaration } from "./discover/functions/internal/event-catalog";
import { discoverIdentity } from "./discover/identity";
import readPackageDependencies from "./discover/package-dependencies";
import { discoverPlatformSignals } from "./discover/platform-signals";
import { discoverQueueDeclarations } from "./discover/queues";
import { discoverSandboxUsage } from "./discover/sandbox";
import discoverSecretValueToolUsage from "./discover/secret-value-tool";
import { resolveServiceBindings, resolveServiceIdentity } from "./discover/service-bindings";
import discoverStorageRulesMetadata from "./discover/storage-rules";
import discoverWorkerEntryCrons from "./discover/worker-entry-crons";
import { discoverWorkflows } from "./discover/workflows";
import { buildStorageColumns, emitDataModel, emitServer } from "./emit";
import { namedGlobalDatabases } from "./global-backend";
import type {
    AgentIR,
    ContainerIR,
    CronJobIR,
    EnvIR,
    IdentityIR,
    QueueIR,
    SchemaIR,
    ServiceBindingIR,
    ServiceIdentityIR,
    StorageRulesMetadataIR,
    TopicIR,
    WorkflowIR,
} from "./ir";
import { isShardByTable } from "./ir";
import type { PlatformGateResult } from "./platform-target";
import {
    browserNotConfiguredDiagnostic,
    gatePlatformFeatures,
    liveStreamsDeliveryAuthorizationDiagnostic,
    needsCloudflareModuleWalk,
    readTargetDiagnostics,
    resolveCodegenTarget,
    socketRoutesDeliveryAuthorizationDiagnostic,
    vectorizeDimensionDiagnostics,
} from "./platform-target";
import { findProjectConfigFile } from "./project-config-path";
import schemaDeclaresRelationGraph from "./relation-graph";
import type { WorkerEntryCron } from "./run-codegen-types";

/**
 * Reject a workflow and an agent that share a deployed `name` or generated
 * `className`. `discoverWorkflows`/`discoverAgents` each guard
 * uniqueness WITHIN their own kind, but both kinds land in the exact same
 * wrangler `exports` map (keyed by the generated class) — an
 * agent named like a workflow (or vice versa) passes both discoverers silently
 * and either fails late in wrangler or clobbers a binding at reconcile time.
 * The `className` check catches the case where the deployed `name`s differ but
 * the derived generated class collides — two implementations would
 * then compete for one worker export/`class_name`. Runs after both are
 * discovered, before reconcile ever sees them.
 */
const assertNoWorkflowAgentCollision = (workflows: ReadonlyArray<WorkflowIR>, agents: ReadonlyArray<AgentIR>): void => {
    const namesByLabel = new Map<string, string>();
    const classesByLabel = new Map<string, string>();

    for (const workflow of workflows) {
        namesByLabel.set(workflow.name, `workflow "${workflow.exportName}"`);
        classesByLabel.set(workflow.className, `workflow "${workflow.exportName}"`);
    }

    for (const agent of agents) {
        const priorName = namesByLabel.get(agent.name);

        if (priorName !== undefined) {
            throw new LunoraError(
                // eslint-disable-next-line no-secrets/no-secrets -- an error code, not a secret
                "DUPLICATE_WORKFLOW_NAME",
                `Duplicate deployed name "${agent.name}": produced by both ${priorName} and agent "${agent.exportName}". Workflow and agent names share one account-wide namespace and must be unique together.`,
                { status: 500 },
            );
        }

        const priorClass = classesByLabel.get(agent.className);

        if (priorClass !== undefined) {
            throw new LunoraError(
                "DUPLICATE_WORKFLOW_CLASS",
                `Duplicate generated class "${agent.className}": produced by both ${priorClass} and agent "${agent.exportName}". Workflow and agent export names must yield unique generated class names.`,
                { status: 500 },
            );
        }
    }
};

/**
 * Everything the phase resolved, for the rest of the run to read.
 *
 * The per-capability booleans that used to sit here — `hasAi`, `hasKv`,
 * `hasPayments`, and nine more — are gone: each was a verbatim restatement of
 * `featureUsage` keyed by capability, so call sites read that map directly. Only the two
 * whose value is NOT a plain capability read survive as their own fields, and
 * each says why below. `hasBrowser` was a third until `browserTool` usage moved
 * INTO the gate's input, where it belongs — it is `featureUsage.browser` now.
 */
interface DeclarationSurface {
    agents: ReadonlyArray<AgentIR>;
    /** App-declared user columns the session forwards as claims (`user.additionalFields` of `.auth()`), typed onto `ctx.auth`. */
    authClaims: ReadonlyArray<AuthClaim>;
    /** {@link DeclarationSurface.featureUsage} as the capability set every emitter takes — derived once, here. */
    capabilities: ReadonlySet<CapabilityKey>;
    containers: ReadonlyArray<ContainerIR>;
    /** Cron jobs discovered from `cronJobs()` registrations — read by the platform gate here, emitted downstream. */
    crons: ReadonlyArray<CronJobIR>;
    /** `_generated/dataModel.ts`, rendered. Not written — see the module docblock. */
    dataModelContent: string;
    /** Declared dependency names, or `undefined` when the manifest is absent/unreadable. */
    declaredDependencies: ReadonlySet<string> | undefined;
    /** `lunora/events.ts` exists, default-exports a catalog and is not excluded, whatever the target's verdict. */
    declaresEvents: boolean;

    /** The same names with the absent case flattened to an empty set. */
    dependencies: ReadonlySet<string>;

    /**
     * Cron expressions the worker entry pins outside `lunora/crons.ts` —
     * `createWorker({ backupCron })` and the keys of `createWorker({ crons })`.
     * Not jobs (`createWorker` dispatches them itself), only schedules that must
     * reach wrangler's `triggers.crons`.
     */
    entryCronTriggers: ReadonlyArray<string>;

    env: EnvIR | undefined;

    /**
     * Code-usage flags, already intersected with the deploy target's capability
     * matrix. Read the capability off this map at the point of use rather than
     * through a local alias — the alias layer was pure restatement.
     */
    featureUsage: FeatureUsage;

    /**
     * Alert rules. Gated on the project declaring `lunora/alerts.ts`: the ShardDO imports its default
     * export (`defineAlerts(...)`) to evaluate the rules on its alarm. No `ctx` surface rides on it, and
     * delivery goes through `ctx.notify`'s `lunora/notify.ts` when that exists.
     */
    hasAlerts: boolean;

    /**
     * `ctx.events` and the typed `defineListener`. Gated on the project declaring
     * `lunora/events.ts`, whose default export the generated ShardDO imports to
     * validate payloads, and on the target's `events` rating.
     */
    hasEvents: boolean;

    /**
     * `ctx.flags`. Gated on the project declaring `lunora/flags.ts`, NOT on
     * `featureUsage.flags`: the generated ShardDO imports that module's default
     * export for its OpenFeature provider, so wiring the ctx without the module
     * present would emit a broken import. (A handler reading `ctx.flags` without
     * it is a compile error — the field is only typed when the module exists.)
     */
    hasFlags: boolean;

    /**
     * `ctx.notify` and its `ctx.push` alias. Gated on `lunora/notify.ts` for the
     * same reason `hasFlags` is — the ShardDO imports the module's default
     * export to build both facades via `createNotify(notifyConfig, env)`. Notify
     * rides EVERY ctx; the `notify_send_outside_action` lint, not the type, keeps
     * non-deterministic sends out of query/mutation handlers.
     */
    hasNotify: boolean;

    identity: IdentityIR | undefined;
    /** Carries the portability diagnostics; `usage` is already unpacked as the `featureUsage` field. */
    platformGate: PlatformGateResult;
    queues: ReadonlyArray<QueueIR>;
    /** `_generated/server.ts`, rendered. Not written — see the module docblock. */
    serverContent: string;
    /** This app's part in service-call identity; `undefined` when it declares none, or when the target rates it unsupported. */
    serviceIdentity: ServiceIdentityIR | undefined;
    /** Sibling Workers from `lunora.config.*` `services`, empty on a target that rates `services` unsupported. */
    services: ReadonlyArray<ServiceBindingIR>;
    storageRulesMetadata: StorageRulesMetadataIR;
    topics: ReadonlyArray<TopicIR>;
    /** Either sandbox tool registers the `sandbox:invoke` dispatcher via `emitFunctions`. */
    usesSandbox: boolean;
    /** The project depends on the `lunorash` umbrella, so generated files import through its subpaths. */
    useUmbrella: boolean;
    /** {@link DeclarationSurface.entryCronTriggers} with the `createWorker` option behind each schedule. */
    workerEntryCrons: ReadonlyArray<WorkerEntryCron>;
    workflows: ReadonlyArray<WorkflowIR>;
}

interface DeclarationSurfaceOptions {
    lunoraDirectory: string;
    project: Project;
    projectRoot: string;
    schema: SchemaIR;
    /** The deploy target the emitted `ctx.*` surface is tailored to. */
    target?: string;
    /** A worker entry outside the conventional places; see `RunCodegenOptions.workerEntry`. */
    workerEntry?: string;
}

/**
 * Discover and render the declaration surface.
 *
 * Order within the phase matters in two places and nowhere else: workflows and
 * agents are discovered before {@link assertNoWorkflowAgentCollision} rejects a
 * name they share, and `assertRequiredPackages` runs before either file is
 * rendered so a missing add-on fails as an actionable error rather than as `tsc`
 * output inside a generated file.
 * @param options The project to read and the schema already discovered from it.
 * @returns the resolved facts plus the two rendered files.
 */
const buildDeclarationSurface = (options: DeclarationSurfaceOptions): DeclarationSurface => {
    const { lunoraDirectory, project, projectRoot, schema } = options;

    const identity = discoverIdentity(project, lunoraDirectory);
    const authClaimDiscovery = discoverAuthClaims(project, lunoraDirectory);
    const authClaims = authClaimDiscovery.claims;

    // A column left out must say so: the typed claims would otherwise silently lack it.
    for (const diagnostic of authClaimDiscovery.diagnostics) {
        // eslint-disable-next-line no-console -- matches the other skip warnings in this package; there is no diagnostic sink here.
        console.warn(`@lunora/codegen: ${diagnostic}.`);
    }
    const env = discoverEnv(project, lunoraDirectory);

    // Workflows before agents before the collision guard: each discoverer dedups
    // only within its own kind, but both land in one wrangler `workflows[]`.
    const workflows = discoverWorkflows(project, lunoraDirectory);
    const { queues, topics } = discoverQueueDeclarations(project, lunoraDirectory);
    const services = resolveServiceBindings(projectRoot);
    const serviceIdentity = resolveServiceIdentity(projectRoot, services);
    const agents = discoverAgents(project, lunoraDirectory);

    assertNoWorkflowAgentCollision(workflows, agents);

    const containers = discoverContainers(project, lunoraDirectory);
    const eventsFile = join(lunoraDirectory, "events.ts");
    // A module that only shares the name (plain functions, a default export that is no catalog) is
    // not wired: the shard imports the default export as the catalog and asks for a scheduler.
    const eventsDefault = declaresRootModule(lunoraDirectory, "events.ts")
        ? defaultExportDeclaration(project.getSourceFile(eventsFile) ?? project.addSourceFileAtPath(eventsFile))
        : undefined;
    const declaresEvents = eventsDefault !== undefined && isEventCatalogDeclaration(eventsDefault);
    const storageRulesMetadata = discoverStorageRulesMetadata(project, lunoraDirectory);

    // Crons are discovered here, beside the workflows and agents they resolve
    // their targets against, rather than after inference: the platform gate below
    // has to see a declared cron, and it runs in this phase. Resolution is purely
    // syntactic (`internal.file.fn` / `workflows.NAME` / `agents.NAME`) and reads
    // nothing from `_generated/`, which `listLunoraSourceFiles` skips, so moving
    // it earlier cannot change what it finds.
    const crons = discoverCrons(project, lunoraDirectory, workflows, agents);

    // The other two cron surfaces, which are configured on `createWorker` rather
    // than registered through `cronJobs()` and so are invisible to the discoverer
    // above. They produce no job — only schedules the wrangler reconciler has to
    // know it generated. Read beside the crons for that reason alone; nothing in
    // this phase consumes them.
    const workerEntryCrons = discoverWorkerEntryCrons(project, lunoraDirectory);
    const entryCronTriggers = [...new Set(workerEntryCrons.map((entry) => entry.cron))];

    // Intersect what the app uses with what the deploy target supports. For the
    // default Cloudflare target the matrix marks nothing unsupported, so the gate
    // is the identity and the emitted surface (and goldens) is unchanged; a target
    // that lacks a used feature omits its `ctx.*` surface and reports a
    // `platform_unsupported_feature` diagnostic.
    //
    // The target is resolved here rather than demanded of every caller: a call
    // site that omits it would emit the DEFAULT surface with no diagnostic, so the
    // mismatch would stay invisible until the deployed app failed.
    //
    // Beyond the `ctx.*` capability keys, the gate also takes the app-declarable
    // features that have no capability row — a `.global()` table, a
    // `defineQueue`, a `.shardBy(...)` schema, a durable `.stream()`, a
    // `ctx.secrets` read, a declared cron, a `.vectorize()` index, a
    // `defineAgent` export. Those are rated in every capability matrix and were
    // consulted by nothing, so e.g. a durable stream on `target: "node"` emitted
    // its full surface and silently behaved as ephemeral, and a declared cron
    // built green on a host where no runtime dispatches one.
    const codeSignals = discoverPlatformSignals(project, lunoraDirectory, findProjectConfigFile(projectRoot), options.workerEntry);
    const sandboxUsage = discoverSandboxUsage(project, lunoraDirectory);
    const secretValueToolUsed = discoverSecretValueToolUsage(project, lunoraDirectory);
    const capabilitySignals = discoverCapabilitySignals(project, lunoraDirectory);
    const usage = featureUsageOf(capabilitySignals);
    // What `.browser(...)` configures is the `ctx.browser` helper, read directly or through the agent's browser
    // tool. An app that builds its own browser with `createBrowser` imports `@lunora/browser` without needing it.
    const browserHelperUsed = capabilitySignals.contextReads.has("browser") || sandboxUsage.usesSandboxBrowser;

    // `@lunora/agent`'s `browserTool` drives `ctx.browser` too, so it is browser
    // USAGE and has to enter the gate as such. Folded in here rather than OR'd
    // onto the gate's output downstream, which is where it used to live: that OR
    // ran after the gate had already turned `browser` off, so importing the tool
    // both suppressed the diagnostic and re-emitted the surface — and provisioned
    // the BROWSER binding — on a target with no headless browser at all.
    usage.browser = usage.browser || sandboxUsage.usesSandboxBrowser;

    const target = resolveCodegenTarget(projectRoot, options.target);
    const platformGate = gatePlatformFeatures(usage, target, {
        // An agent needs both a workflow engine to mount its generated class and
        // model inference to run its loop, which is why it is rated on its own
        // key rather than inherited from `workflows`.
        agents: agents.length > 0,
        cloudflareModuleImports: needsCloudflareModuleWalk(target) ? discoverCloudflareModuleImports(project, lunoraDirectory, options.workerEntry) : [],
        // Read off the SAME IR as `globalTables` below. Until this was wired, a
        // target whose matrix rates `commitOrderedTables` as `unsupported` emitted
        // the full surface and silently dropped the ordering guarantee.
        commitOrderedTables: schema.tables.some((table) => table.commitOrdered === true),
        // Declared crons, not `ctx.scheduler` usage: `cronJobs` is imported from
        // `@lunora/server`, so the `featureUsage` arm (which keys `scheduler` on
        // a `@lunora/scheduler` import) cannot see one.
        cronTriggers: crons.length > 0,
        // Apart from `cronTriggers`: a host can fire function crons and still
        // have nothing that starts a workflow instance from a tick.
        cronWorkflowTriggers: crons.some((job) => job.workflow !== undefined),
        crossShardFanout: schema.tables.some((table) => isShardByTable(table)),
        containerEgressPolicy: codeSignals.containerEgressPolicy,
        // Read off the container IR: the policy is deploy configuration codegen
        // already lifts statically, so no separate AST signal is needed.
        containerRuntimeScheduling: containers.some((container) => container.schedulingPolicy === "durable_object"),
        containerSandboxTools: containers.some((container) => container.sandbox === true),
        deliveryAuthorization: codeSignals.deliveryAuthorization,
        schedulerInstances: codeSignals.schedulerInstances,
        durableStreams: codeSignals.durableStreams,
        events: declaresEvents,
        globalDatabases: namedGlobalDatabases(schema.tables).length > 0,
        globalTables: schema.tables.some((table) => table.shardMode === "global"),
        liveContext: codeSignals.liveContext,
        liveStreams: codeSignals.liveStreams,
        typedWebSockets: codeSignals.typedWebSockets,
        queues: queues.length > 0,
        // Read off the schema like `globalTables`: `ctx.db.related` is a core
        // `ctx.db` method with no capability row to notice, and the thing that
        // makes it meaningful — a `v.id("target")` column — is a schema
        // declaration. A schema with no foreign key declares no graph, so a host
        // that cannot serve the traversal only refuses apps that would use one.
        relationGraph: schemaDeclaresRelationGraph(schema),
        secretValues: secretValueToolUsed,
        secrets: codeSignals.secrets,
        serviceIdentity: serviceIdentity !== undefined,
        services: services.length > 0,
        topics: topics.length > 0,
        // Read off the schema for the same reason `globalTables` is — and it has
        // to be, because `ctx.vectors` is emitted off `schema.vectorIndexes`
        // while the `vectors` capability only flips on an import or a literal
        // `ctx.vectors` read, neither of which a `.vectorize()` declaration is.
        vectorStore: schema.vectorIndexes.length > 0,
        workerLoaders: sandboxUsage.usesSandboxLoader,
        workflowRollback: codeSignals.workflowRollback,
        // Read off the workflow IR like `cronTriggers` off the crons: the cron
        // list is deploy configuration a host either turns into instances or
        // silently ignores, and ignoring it means the workflow never runs.
        workflowSchedules: workflows.some((workflow) => workflow.schedules !== undefined),
    });
    const featureUsage = platformGate.usage;
    const capabilities = usedCapabilities(featureUsage);
    // The gate's `vectorStore` verdict, named once for both consumers below.
    // `undefined` means the app never declared a vector index, which must not
    // withhold anything; only an explicit `false` is a rejection.
    const vectorStoreSupported = platformGate.signals.vectorStore !== false;
    // Same for `services`: a target rating them unsupported gets no `ctx.services`.
    // A target that rates `serviceIdentity` unsupported drops every service that declared `identity`, not just the identity: without
    // the signing wrapper the action's own headers, a user's cookie among them, would go to the service. A call to it is then a
    // type error and an undefined `ctx.services.<name>`, never an unsigned call that looks signed. The gate has already said why.
    // (`signals` echoes an input of `false` too, so a rejection only counts when the app declared the feature.)
    const identityRejected = serviceIdentity !== undefined && platformGate.signals.serviceIdentity === false;
    const supportedServiceIdentity = identityRejected ? undefined : serviceIdentity;
    const supportedServices = (platformGate.signals.services === false ? [] : services).filter(
        (service) => !identityRejected || service.identity === undefined,
    );

    const hasEvents = declaresEvents && platformGate.signals.events !== false;
    const declaredDependencies = readPackageDependencies(projectRoot);
    const dependencies = declaredDependencies ?? new Set<string>();
    const useUmbrella = dependencies.has("lunorash");

    // Before either render: a schema needing an uninstalled add-on must fail as an
    // actionable error naming the package, not as a `tsc` failure reported inside
    // a generated file the user did not write.
    //
    // The two signal-driven entries mirror how `run-codegen` builds the app
    // emitter's `hasScheduler` / `hasStorage` — minus its `dependencies.has(...)`
    // arm, which is the very question being asked here.
    assertRequiredPackages(schema, declaredDependencies, {
        agents: agents.length > 0,
        hasVectors: vectorStoreSupported,
        scheduler: featureUsage.scheduler || crons.length > 0 || hasEvents,
        storage: featureUsage.storage || storageRulesMetadata.rules.length > 0 || Object.keys(buildStorageColumns(schema)).length > 0,
        // The POST-gate usage, the same record the emitters read: a bare
        // `ctx.kv` / `ctx.ai` read pulls that capability's package into
        // `_generated/` with nothing else declaring it, and a target that rates
        // the capability unsupported withholds the surface and must not be told
        // to install a package for it.
        usage: featureUsage,
    });

    const hasAlerts = declaresAlerts(project, lunoraDirectory);
    const hasFlags = declaresRootModule(lunoraDirectory, "flags.ts");
    const hasNotify = declaresRootModule(lunoraDirectory, "notify.ts");

    return {
        agents,
        capabilities,
        containers,
        crons,
        dataModelContent: emitDataModel(schema),
        declaredDependencies,
        dependencies,
        entryCronTriggers,
        workerEntryCrons,
        env,
        declaresEvents,
        featureUsage,
        hasAlerts,
        hasEvents,
        hasFlags,
        hasNotify,
        authClaims,
        identity,
        platformGate: {
            ...platformGate,
            // Prepended, not appended: "your target was not read" explains every
            // feature diagnostic that follows it, so it has to be read first.
            diagnostics: [
                ...readTargetDiagnostics(projectRoot, options.target),
                ...platformGate.diagnostics,
                ...vectorizeDimensionDiagnostics(target, schema.vectorIndexes),
                ...(featureUsage.browser && browserHelperUsed && !codeSignals.browserConfigured ? [browserNotConfiguredDiagnostic(target)] : []),
                ...(codeSignals.liveStreams && codeSignals.deliveryAuthorization ? [liveStreamsDeliveryAuthorizationDiagnostic(target)] : []),
                ...(codeSignals.socketRoutes && codeSignals.deliveryAuthorization ? [socketRoutesDeliveryAuthorizationDiagnostic(target)] : []),
            ],
        },
        queues,
        serverContent: emitServer({
            agents,
            capabilities,
            containers,
            env,
            // The gate's verdict, not the raw declaration: a `.vectorize()` column
            // declares the feature without importing anything, so `featureUsage`
            // never sees it. The emitter AND's it with `schema.vectorIndexes`.
            hasVectors: vectorStoreSupported,
            hasEvents,
            hasFlags,
            authClaims,
            hasNotify,
            identity,
            queues,
            schema,
            serviceIdentity: supportedServiceIdentity,
            services: supportedServices,
            storageRuleBuckets: storageRulesMetadata.rules.map((rule) => rule.bucket),
            topics,
            useUmbrella,
            workflows,
        }),
        serviceIdentity: supportedServiceIdentity,
        services: supportedServices,
        storageRulesMetadata,
        topics,
        // ANY sandbox tool needs the `sandbox:invoke` dispatcher registered — the
        // receiver's `fs` arm is as unreachable without it as the browser one.
        usesSandbox: sandboxUsage.usesSandboxBrowser || sandboxUsage.usesSandboxContainer || sandboxUsage.usesSandboxFs,
        useUmbrella,
        workflows,
    };
};

export { buildDeclarationSurface };
export type { DeclarationSurface, DeclarationSurfaceOptions };
