import type { Finding } from "@lunora/advisor";
import { LunoraError } from "@lunora/errors";
import type { AdvisoryFinding, MaskPoliciesResult, RlsPoliciesResult, StorageRulesResult, StudioFeaturesResult } from "@lunora/shard-engine";

import type { SchemaSnapshot } from "../../../../shared/schema-snapshot";
import { hashSchemaSnapshot, serializeSchemaSnapshot } from "../../../../shared/schema-snapshot";
import type { CapabilityKey } from "../capabilities";
import { isD1GlobalTable, isHyperdriveGlobalTable, namedGlobalDatabases } from "../global-backend";
import type {
    AgentIR,
    ContainerIR,
    EnvIR,
    LiveStreamIR,
    MaskMetadataIR,
    MutatorIR,
    QueueIR,
    RlsMetadataIR,
    SchemaIR,
    ServiceBindingIR,
    ServiceIdentityIR,
    ShapeIR,
    StorageRulesMetadataIR,
    TopicIR,
    WorkflowEventIR,
    WorkflowIR,
} from "../ir";
import { isShardByTable, plainQueues } from "../ir";
import renderJsonData from "../json-data";
import renderLazyJsonData from "../lazy-json-data";
import splitAdvisoryRules from "./advisory-rules";
import adminWriteMethods from "./shard-admin";
import {
    emitAlertsFragments,
    emitCapabilityShardWiring,
    emitEnvFragments,
    emitFlagsFragments,
    emitFlagsOverrides,
    emitNotifyFragments,
    emitRelationFanout,
    emitShardRegistryFragments,
    renderThrowingStub,
} from "./shard-bindings";
import renderBuildContext from "./shard-context";
import { dispatchMethods, dispatchRunSource, subscriptionMethods as renderSubscriptionMethods } from "./shard-dispatch";
import { buildStorageColumns, buildTableColumns, buildTableIndexes, buildTableReferences, buildTtlSweeps } from "./shard-metadata";
import {
    buildDoTypeImports,
    emitAgentFragments,
    emitContainerFragments,
    emitPaymentFragments,
    emitQueueFragments,
    emitQueuesMetadataFragments,
    emitServiceFragments,
    emitTopicFragments,
    emitWorkflowEventFragments,
    emitWorkflowFragments,
    emitWorkflowsMetadataFragments,
} from "./shard-runtime";
import { emitGlobalChangelogOverride, emitGlobalShapeReaderOverride, emitShapeFragments } from "./shard-shapes";
import emitExternalSourceFragments from "./shard-sources";
import emitVectorFragments from "./shard-vectors";
import {
    assertIdentifier,
    baseSpecifiers,
    GENERATED_HEADER,
    IMPORT_PATH_RE,
    renderObjectKey,
    renderPropertyKey,
    sensitiveArgNamesOf as sensitiveArgumentNamesOf,
} from "./shared";

interface EmitShardOptions {
    advisories?: ReadonlyArray<Finding>;
    /** Agents declared via `defineAgent` exports in `lunora/agents.ts` — wires the typed `ctx.agents` producers. */
    agents?: ReadonlyArray<AgentIR>;
    /** The package-backed capabilities the app uses (post platform gate) — each row of the `CAPABILITIES` table it names is wired per its `shardBinding` / `tier`. */
    capabilities?: ReadonlySet<CapabilityKey>;
    containers?: ReadonlyArray<ContainerIR>;

    /** The single `defineEnv(...)` contract declared in `lunora/env.ts` — applies the accessor to the worker `env` to populate `ctx.env`. */
    env?: EnvIR;

    /**
     * Event name → listener function paths, when the project declares `lunora/events.ts`
     * and the target supports events — wires `ctx.events` onto mutation and action ctx.
     */
    eventListeners?: Readonly<Record<string, ReadonlyArray<string>>>;
    /** Statically-discovered `ctx.flags.<type>("key")` reads — the studio Flags page iterates these; the public channel serves `defineFlags({ clientKeys })`. */
    flagKeys?: ReadonlyArray<{ key: string; type: "boolean" | "number" | "object" | "string" }>;
    /** The project declares `lunora/alerts.ts` — the shard evaluates its `defineAlerts` rules on the alarm. */
    hasAlerts?: boolean;
    /** The project declares `lunora/flags.ts` — wires `ctx.flags` (OpenFeature) onto every ctx. */
    hasFlags?: boolean;
    /** Whether some query may read `ctx.ip` (see `LUNORA_IP_READER_PATHS`), so the shard seeds its address-keyed set from it. */
    hasIpReaders?: boolean;
    /** The project declares `lunora/notify.ts` — wires `ctx.notify` + its `ctx.push` alias (`@lunora/notify`) onto every ctx. */
    hasNotify?: boolean;
    /** The project declares at least one `defineRoom` — wires the `LUNORA_ROOMS` topic→path resolution in the `roomHandlerPath` override. */
    hasRooms?: boolean;

    /**
     * The target can hold a human-supplied secret value AND the app imports
     * `requestSecretTool`. Wires `agentSecrets` onto the ctx alongside `agents`; with
     * no agents, or on a target that rates `secretValues` unsupported, nothing is wired.
     */
    hasSecretValues?: boolean;

    /** A function declares a `v.sensitive` argument — wires the `sensitiveArgNames` override so the request log masks it. */
    hasSensitiveArgs?: boolean;

    /** The project declares at least one `defineWebSocket` route — wires the `LUNORA_SOCKETS` path→registration resolution in the `socketRoute` override. */
    hasSockets?: boolean;

    /**
     * The target platform supports a vector store. `false` withholds the whole
     * Vectorize wiring — the `@lunora/bindings/vectors` imports, the
     * `createVectorSyncHook` write hook and `vectors` on the runtime ctx — even
     * when the schema declares an index, mirroring what `emitServer` and
     * `emitApp` withhold from the type surface for the same verdict.
     */
    hasVectors?: boolean;

    /** User function handlers are imported through generated per-module loaders. */
    lazyFunctions?: boolean;

    /**
     * The app declares a `defineLiveStream` that the target serves (post platform
     * gate) — wires `ctx.live.publish` onto the action ctx, so an action running on
     * this shard (a scheduled job) publishes to its own stream subscribers.
     */

    /**
     * The exported `defineLiveStream` declarations, read from their literals. The shard imports each stream and
     * checks every publish against it (`liveStreams()`), so a payload its topic's validator rejects is refused at
     * the one place all three publishers (HTTP, queue, action) arrive. Used only when `liveStreams` is set.
     */
    liveStreamDeclarations?: ReadonlyArray<LiveStreamIR>;
    liveStreams?: boolean;
    maskMetadata?: MaskMetadataIR;
    /** Custom mutators declared via `defineMutator` in `lunora/mutators.ts` — wires the `isCustomMutator` push-protocol override. */
    mutators?: ReadonlyArray<MutatorIR>;
    /** Queues declared via `defineQueue` / `defineSubscription` exports in `lunora/queues.ts` — wires the typed `ctx.queues` producers. */
    queues?: ReadonlyArray<QueueIR>;
    rlsMetadata?: RlsMetadataIR;

    schema: SchemaIR;

    /**
     * The structural snapshot the pre-deploy drift gate diffs against, threaded
     * in so the emitted DO records it in `__lunora_schema_history` on cold start
     * (plan 200 — the Studio's schema-version timeline). Optional so an emitter
     * caller that has no snapshot (tests, fixtures) emits the pre-ledger shape
     * unchanged.
     */
    schemaSnapshot?: SchemaSnapshot;
    /** This app's part in service-call identity: its app id for signed `ctx.services` calls, and `incomingCalls` for `ctx.caller`. */
    serviceIdentity?: ServiceIdentityIR;
    /** Sibling Workers declared in `lunora.config.*` `services` — wires `ctx.services` onto the action ctx (plan 457). */
    services?: ReadonlyArray<ServiceBindingIR>;
    /** Replication shapes declared via `defineShape` in `lunora/shapes.ts` — wires the `resolveShape` subscription override. */
    shapes?: ReadonlyArray<ShapeIR>;
    storageRules?: StorageRulesMetadataIR;
    studioFeatures?: StudioFeaturesResult;
    /** Topics declared via `defineTopic` exports in `lunora/queues.ts` — wires `ctx.topics` to each subscription's queue binding. */
    topics?: ReadonlyArray<TopicIR>;
    /** The project depends on the `lunora` umbrella — import base packages via its subpaths. */
    useUmbrella?: boolean;
    /** Exported `defineWorkflowEvent`s — the registry the admin `sendWorkflowEvent` RPC parses payloads against. */
    workflowEvents?: ReadonlyArray<WorkflowEventIR>;
    workflows?: ReadonlyArray<WorkflowIR>;
}

/**
 * The event → listener paths map as an object literal. A `"__proto__"` key is written computed:
 * as a plain literal key it would set the object's prototype and drop the event's listeners.
 */
const renderEventListeners = (eventListeners: Readonly<Record<string, ReadonlyArray<string>>>): string =>
    `{${Object.entries(eventListeners)
        .map(([event, paths]) => `${event === "__proto__" ? `[${JSON.stringify(event)}]` : JSON.stringify(event)}:${JSON.stringify(paths)}`)
        .join(",")}}`;

const emitShard = ({
    advisories = [],
    agents = [],
    capabilities = new Set(),
    containers = [],
    env,
    flagKeys = [],
    eventListeners,
    hasAlerts = false,
    hasFlags = false,
    hasNotify = false,
    hasRooms = false,
    hasSecretValues = false,
    hasSensitiveArgs = false,
    hasSockets = false,
    lazyFunctions = false,
    hasVectors = true,
    liveStreamDeclarations = [],
    liveStreams = false,
    maskMetadata,
    mutators = [],
    queues = [],
    rlsMetadata,
    schema,
    schemaSnapshot,
    shapes = [],
    storageRules,
    studioFeatures,
    hasIpReaders = false,
    serviceIdentity,
    services = [],
    topics = [],
    useUmbrella = false,
    workflowEvents = [],
    workflows = [],
    // eslint-disable-next-line sonarjs/cognitive-complexity -- emitter that gates each declaration-driven fragment behind its own flag/length check; the branching is the per-feature emission contract
}: EmitShardOptions): string => {
    const base = baseSpecifiers(useUmbrella);
    const hasMutators = mutators.length > 0;
    const hasShapes = shapes.length > 0;
    // A shape's `args` is lifted from its declaration, so this is known at build time. It turns on the
    // sensitive-args wiring below (admit hook, name lookup) even for an app whose functions are all unmarked.
    const hasSensitiveShapes = shapes.some((shape) => sensitiveArgumentNamesOf(shape.args).length > 0);
    const sensitiveArgs = hasSensitiveArgs || hasSensitiveShapes;
    // The schema-version ledger (plan 200). The snapshot the drift gate diffs is
    // embedded verbatim so the DO can append it to `__lunora_schema_history` on
    // cold start, keyed by its content hash — reverting a schema re-links to the
    // existing row instead of appending a duplicate. Embedding costs a few KB of
    // bundle for a typical schema; recomputing it in the DO instead would need a
    // SECOND snapshot builder over the runtime `SchemaLike`, and two builders
    // would eventually disagree with the gate. Omitted entirely when no snapshot
    // is supplied, so the generated output is byte-identical to before.
    const schemaSnapshotJson = schemaSnapshot === undefined ? "" : serializeSchemaSnapshot(schemaSnapshot);
    const schemaSnapshotConst =
        schemaSnapshot === undefined
            ? ""
            : `
/** Structural schema snapshot + its content hash, recorded in the shard's \`__lunora_schema_history\` ledger on cold start so the studio can show a schema-version timeline and diff any two versions. */
const LUNORA_SCHEMA_SNAPSHOT: { hash: string; json: string } = { hash: ${JSON.stringify(hashSchemaSnapshot(schemaSnapshot))}, json: ${JSON.stringify(schemaSnapshotJson)} };
`;
    const snapshotArgument = schemaSnapshot === undefined ? "" : ", schemaSnapshot: LUNORA_SCHEMA_SNAPSHOT";
    const eventListenersConst =
        eventListeners === undefined
            ? ""
            : `
/** Each declared event's \`defineListener\` function paths — what \`ctx.events.emit\` schedules, one job per listener. */
const LUNORA_EVENT_LISTENERS: Readonly<Record<string, readonly string[]>> = ${renderEventListeners(eventListeners)};
`;
    // The package-backed `ctx.*` helpers, wired off the CAPABILITIES table in
    // table order. Each row's `tier` places it: `"every"` (e.g. `kv`, `analytics`,
    // `access`) on every ctx, `"action"` (e.g. `ai`, `images`, `sql`, `browser`)
    // on the action ctx object only — see the `isAction` gate.
    const capabilityWiring = emitCapabilityShardWiring(capabilities);
    const flagsFragments = emitFlagsFragments(hasFlags, base.flags);
    const flagsOverrides = emitFlagsOverrides(flagKeys, hasFlags, base.flags);
    const notifyFragments = emitNotifyFragments(hasNotify);
    const alertsFragments = emitAlertsFragments(hasAlerts, hasNotify);
    const envFragments = emitEnvFragments(env);
    const { build: queuesBuild, contextField: queuesContextField, importLines: queueImportLines, specs: queueSpecs } = emitQueueFragments(plainQueues(queues));
    const { build: topicsBuild, contextField: topicsContextField, importLines: topicImportLines, specs: topicSpecs } = emitTopicFragments(topics, queues);
    const servicesFragments = emitServiceFragments(services, base.server, serviceIdentity);
    // A reactor has no request, so with `incomingCalls` its context is built with the request caller cleared: the shared field
    // belongs to whichever service call is parked on an await while a flush resumes.
    const reactorBuildContextCall =
        "this.buildCtx({ functionPath, headroom: this.subscriptionHeadroom(functionPath), onRead: footprint.onRead, onReadRange: footprint.onReadRange, replayKey: false, trusted: true })";
    const reactorBuildContext =
        serviceIdentity?.incomingCalls === undefined ? reactorBuildContextCall : `this.withoutRequestCaller(() => ${reactorBuildContextCall})`;
    const {
        build: containersBuild,
        contextField: containersContextField,
        importLines: containerImportLines,
        specs: containerSpecs,
    } = emitContainerFragments(containers, schema.jurisdiction);
    const {
        build: workflowsBuild,
        contextField: workflowsContextField,
        importLines: workflowImportLines,
        specs: workflowSpecs,
    } = emitWorkflowFragments(workflows);
    const {
        build: agentsBuild,
        contextField: agentsContextField,
        importLines: agentImportLines,
        specs: agentSpecs,
    } = emitAgentFragments(agents, hasSecretValues && agents.length > 0);
    const {
        build: paymentsBuild,
        configField: paymentsConfigField,
        contextField: paymentsContextField,
        imports: paymentsImports,
        stub: paymentStub,
    } = emitPaymentFragments(capabilities.has("payments"));
    // Drift guard + the data we emit: the advisor's `Finding`s must stay
    // assignable to the DO's `AdvisoryFinding` (the generated `LUNORA_ADVISORIES`
    // is typed against it). This assignment fails `tsc` if the two shapes drift —
    // `@lunora/do` hand-mirrors `Finding` to avoid depending on `@lunora/advisor`.
    const advisoryData: ReadonlyArray<AdvisoryFinding> = advisories;
    const { advisoryRules, advisoryRows } = splitAdvisoryRules(advisoryData);
    // Same drift guard for the RLS inspector's metadata: codegen's `RlsMetadataIR`
    // must stay assignable to the DO's `RlsPoliciesResult` (the generated
    // `LUNORA_RLS_METADATA` is typed against it and fed straight to the
    // `rlsMetadata()` override). `@lunora/do` hand-mirrors the shape to avoid
    // depending on `@lunora/codegen`.
    const rlsData: RlsPoliciesResult = rlsMetadata ?? { policies: [], roles: [] };
    // Same drift guard for the data-browser mask preview: codegen's
    // `MaskMetadataIR` must stay assignable to the DO's `MaskPoliciesResult` (the
    // generated `LUNORA_MASK_METADATA` is typed against it and fed straight to the
    // `maskMetadata()` override). `@lunora/do` hand-mirrors the shape to avoid
    // depending on `@lunora/codegen`.
    const maskData: MaskPoliciesResult = maskMetadata ?? { columns: [] };
    // Same drift guard for the storage access-rules view: codegen's
    // `StorageRulesMetadataIR` must stay assignable to the DO's
    // `StorageRulesResult` (the generated `LUNORA_STORAGE_RULES` is typed against
    // it and fed straight to the `storageRulesMetadata()` override).
    const storageRulesData: StorageRulesResult = storageRules ?? { rules: [] };
    // Which optional package-backed nav pages the studio should show, fed straight
    // to the generated `studioFeatures()` override. The default (all-false) hides
    // every optional page — matching the un-generated base-class behaviour.
    const studioFeaturesData: StudioFeaturesResult = studioFeatures ?? {
        analytics: false,
        auth: false,
        containers: false,
        flags: false,
        kv: false,
        mail: false,
        notifications: false,
        payments: false,
        privacy: false,
        queues: false,
        scheduler: false,
        storage: false,
        vectors: false,
        workflows: false,
    };
    // Read-only declared-workflow metadata fragments for the studio's workflows
    // view (the `LUNORA_WORKFLOWS_INFO` constant + the `workflowsMetadata()`
    // override), both empty unless the project declares workflows.
    const { constant: workflowsMetadataConst, override: workflowsMetadataOverride } = emitWorkflowsMetadataFragments(workflows, workflowEvents);
    const { constant: workflowEventsConst, override: workflowEventOverride } = emitWorkflowEventFragments(workflows, workflowEvents);
    const { constant: queuesMetadataConst, override: queuesMetadataOverride } = emitQueuesMetadataFragments(queues);
    // The platform gate's verdict AND the app's declaration — the same pairing
    // `emitServer` makes, and it has to be made here too: this emitter used to
    // recompute the flag from the raw schema, so a target rating `vectorStore`
    // as `unsupported` got a `shard.ts` byte-identical to the Cloudflare one
    // (imports, write hook, runtime ctx field and all) while `server.ts` and
    // `app.ts` correctly withheld theirs. Defaults to `true` so an emitter
    // caller that does not gate (tests, fixtures) is unchanged.
    const hasVectorIndexes = hasVectors && schema.vectorIndexes.length > 0;
    // Cross-tenant leak guard: Vectorize indexes are account-global, so a
    // vector index owned by a `.shardBy()`'d table must scope its auto-sync
    // upserts by the owning DO's shard key, or every tenant's vectors land in
    // one shared namespace. A vectorized table that stays `root`/`global` has
    // exactly one canonical copy — no shard key to scope by — so this must
    // stay `false` for those, keeping their emitted `shard.ts` (and goldens)
    // byte-identical to the namespace-less form.
    //
    // Gated on `schema.vectorIndexes` (not `table.vectorIndexes`) because only
    // inline `.vectorize()` (Shape A) indexes get hoisted onto their owning
    // `TableIR.vectorIndexes`; standalone `defineVectorIndex(...)` (Shape B —
    // the `defineSchema` 2nd-arg map, and extension-contributed ones) live
    // only in the schema-level `vectorIndexes` array, keyed back to their
    // owner via `VectorIndexIR.table`. Checking `table.vectorIndexes.length`
    // alone misses those and leaves a sharded Shape-B index syncing into one
    // unpartitioned namespace — the same cross-tenant leak this guard exists
    // to close.
    const shardedTableNames = new Set(schema.tables.filter((table) => isShardByTable(table)).map((table) => table.name));
    // `hasVectorIndexes &&`, not the raw scan: this also gates the `ROOT_SHARD_NAME`
    // import, which would otherwise be emitted (and unused) on a target whose
    // matrix withholds the vector wiring the sentinel is only read by.
    const hasShardedVectors = hasVectorIndexes && schema.vectorIndexes.some((index) => shardedTableNames.has(index.table));
    const hasGlobalTables = schema.tables.some((table) => table.shardMode === "global");
    const shardRegistryFragments = emitShardRegistryFragments(shardedTableNames);
    // Which `.global()` backend(s) the schema uses. A `.global()` table defaults
    // to D1; `.global({ backend: "hyperdrive" })` routes it to a Postgres/MySQL
    // database via Hyperdrive. Both stay reactive — the writer is injected as
    // `globalDb` and the broadcast hook drives live queries.
    const hasHyperdriveGlobal = schema.tables.some((table) => isHyperdriveGlobalTable(table));
    const hasD1Global = schema.tables.some((table) => isD1GlobalTable(table));
    // External-source ingest (plan 077): `.source(...)` tables are materialized from
    // Hyperdrive into this DO's SQLite by the poll alarm. Everything below is gated on
    // this, so a schema with no sourced table emits a byte-identical `shard.ts`.
    const hasSourcedTables = schema.tables.some((table) => table.externalSource !== undefined);
    const hasMemoryTables = schema.tables.some((table) => table.memory === true);
    // Shard-local search indexes are what the `__lunora_admin__:backfillSearch`
    // override serves; a schema with none leaves the base class's "unsupported"
    // hook in place rather than emitting a call that can only report zero pages.
    const hasShardSearchIndexes = schema.tables.some((table) => table.shardMode !== "global" && table.searchIndexes.length > 0);

    if (hasD1Global && hasHyperdriveGlobal) {
        // Mixing backends needs a per-table routing writer (id-addressed ops must
        // probe both stores) — not supported yet. Pick one backend per app.
        throw new LunoraError(
            "INTERNAL",
            'lunora codegen: mixing `.global()` (D1) and `.global({ backend: "hyperdrive" })` tables in one app is not supported yet — use a single global backend.',
        );
    }

    const hasTables = schema.tables.length > 0;
    const tableReferences = buildTableReferences(schema);
    const tableIndexes = buildTableIndexes(schema);
    const tableColumns = buildTableColumns(schema);
    const storageColumns = buildStorageColumns(schema);
    const ttlSweeps = buildTtlSweeps(schema);

    // The facade option types (AggregateOptions/QueryArgs/RestrictableQueryOptions/
    // SearchFilterBuilderLike/…) are no longer imported here — `bindTableFacade`
    // (from `@lunora/server`) now owns the per-table accessor binding.
    const doTypeImports = buildDoTypeImports(hasVectorIndexes, workflows.length > 0, queues.length > 0, hasFlags, hasShardSearchIndexes);

    // A shape's `resolveShape` override returns an `effectiveWhere: WhereInput`,
    // so the DO's `WhereInput` type is pulled in only when the project has shapes.
    if (hasShapes) {
        doTypeImports.push("WhereInput");
    }

    // Reverse cross-backend relation override + its `@lunora/do` import fragment
    // (both empty unless the project has `.global()` tables). See `emitRelationFanout`.
    const relationFanout = emitRelationFanout(hasGlobalTables);

    const { customMutatorOverride, shapeGuardImport, shapeReadPolicyAssertion, shapeReadPolicyImport, shapeResolveOverride } = emitShapeFragments({
        hasMutators,
        hasSensitiveShapes,
        hasShapes,
        rlsData,
    });

    const deferredSendsImport = queuesBuild === "" && topicsBuild === "" ? "" : "withDeferredQueueSends, ";

    // The declared streams the shard checks every publish against. Value imports (the validators run here), so this is
    // the server graph and not the client-safe `_generated/live.ts`. A lazy shard keeps that graph out of its startup, the
    // way it does for functions: each stream's module is imported on the first publish to it, through `loadLiveStream`.
    const declaredStreams = liveStreams ? liveStreamDeclarations : [];

    for (const stream of declaredStreams) {
        assertIdentifier(stream.exportName, "live stream export name");

        if (!IMPORT_PATH_RE.test(stream.filePath)) {
            throw new LunoraError("INTERNAL", `@lunora/codegen: refusing to emit import for unsafe live stream file path: ${JSON.stringify(stream.filePath)}`);
        }
    }

    const liveStreamImports = lazyFunctions
        ? []
        : declaredStreams.map((stream) => `import { ${stream.exportName} as liveStream_${stream.exportName} } from "../${stream.filePath}.js";`);
    const eagerLiveStreamsOverride = `        protected override liveStreams() {
            return { ${declaredStreams.map((stream) => `${renderObjectKey(stream.id)}: liveStream_${stream.exportName}`).join(", ")} };
        }
`;
    const lazyLiveStreamsOverride = `        private readonly liveStreamLoaders = new Map<string, () => Promise<LiveStreamDeclaration>>([
${declaredStreams.map((stream) => `            [${JSON.stringify(stream.id)}, () => import("../${stream.filePath}.js").then((module) => module.${stream.exportName})],`).join("\n")}
        ]);

        private readonly loadedLiveStreams = new Map<string, LiveStreamDeclaration>();

        protected override loadLiveStream(stream: string): Promise<void> | undefined {
            const load = this.loadedLiveStreams.has(stream) ? undefined : this.liveStreamLoaders.get(stream);

            return load === undefined
                ? undefined
                : load().then((declaration) => {
                      this.loadedLiveStreams.set(stream, declaration);
                  });
        }

        // Only the streams a publish has already loaded: a stream not yet loaded was either never published to or is
        // unknown, and either way \`declaredLivePayload\` refuses what this does not hold.
        protected override liveStreams() {
            return Object.fromEntries(this.loadedLiveStreams);
        }
`;
    let liveStreamsOverride = "";

    if (declaredStreams.length > 0) {
        liveStreamsOverride = lazyFunctions ? lazyLiveStreamsOverride : eagerLiveStreamsOverride;

        if (lazyFunctions) {
            doTypeImports.push("LiveStreamDeclaration");
        }
    }
    const importLines = [
        `import type { ${doTypeImports.join(", ")} } from "${base.do}";`,
        `import { applyCdcChanges, createStableIdFactory, createStableRandomFactory, ${hasShardSearchIndexes ? "backfillSearchIndexes, " : ""}${hasVectorIndexes ? "backfillVectorIndexes, " : ""}buildReprojectionMigration, ${hasMemoryTables ? "clearMemoryTables, " : ""}${shapeGuardImport}createReadFootprint, ${hasGlobalTables ? "createGlobalDatabaseRouter, " : ""}createShardCtxDb, exportShardRows, ${hasVectorIndexes ? "guardVectors, " : ""}importShardRows, ${hasSourcedTables ? "isSourceDue, pullExternalSourceIncrementalTick, pullExternalSourceTick, " : ""}markUnvouchableReads, ${hasShardedVectors ? "ROOT_SHARD_NAME, " : ""}runDataMigration, runShardMigrations, ${relationFanout.importFragment}ShardDO as ShardDOBase } from "${base.do}";`,
        // `TraceRefLike` rides along with the source imports: the poll override
        // takes the alarm's trace so its contained failures are correlated, and
        // `@lunora/do` projects it structurally rather than re-exporting the
        // observability type.
        ...(hasSourcedTables ? [`import type { ExternalSourceLike, SourceClientLike, TraceRefLike } from "${base.do}";`] : []),
        // `asBucketStorage` (the bucket-aware `ctx.storage` wrapper) and
        // `createSecrets` (the `ctx.secrets` core built-in) live in
        // `@lunora/server`, the single source — imported here rather than stamped
        // inline into every generated shard. With shapes, also pull the RLS
        // read-registry builder + `composeShapeReadWhere` so `resolveShape` can
        // AND-merge a shape's predicate with the table's read base-where.
        hasShapes
            ? `import { asBucketStorage, ${shapeReadPolicyImport}beginDeferredDeletes, beginDeferredSchedules, composeShapeReadWhere, createSecrets, flushDeferredDeletes, LunoraError, withDeferredDeletes, ${deferredSendsImport}withDeferredSchedules } from "${base.server}";`
            : `import { asBucketStorage, beginDeferredDeletes, beginDeferredSchedules, createSecrets, flushDeferredDeletes, LunoraError, withDeferredDeletes, ${deferredSendsImport}withDeferredSchedules } from "${base.server}";`,
    ];

    // The per-table facade binding lives in `@lunora/server` so codegen and the
    // RLS middleware share one implementation (no drift). Only needed when the
    // project declares tables (otherwise no facade is built).
    if (hasTables) {
        importLines.push(
            `import type { FacadeEntry } from "${base.server}";`,
            `import { bindOrm, installTableFacades, tableFacadeDescriptors } from "${base.server}";`,
        );
    }

    if (hasVectorIndexes) {
        importLines.push(
            `import type { SchemaLike as VectorSchemaLike, VectorBackfillSync, VectorizeIndexLike, VectorSearchLike } from "@lunora/bindings/vectors";`,
            `import { createContextVectors, createRowVectors, createVectorBackfillSync, createVectors, createVectorSyncHook, vectorBackfillTargets } from "@lunora/bindings/vectors";`,
        );
    }

    importLines.push(
        ...capabilityWiring.importLines,
        ...flagsFragments.importLines,
        ...(eventListeners === undefined ? [] : [`import { createEvents } from "${base.server}";`, `import eventCatalog from "../events.js";`]),
        ...notifyFragments.importLines,
        ...alertsFragments.importLines,
        ...envFragments.importLines,
        ...containerImportLines,
        ...workflowImportLines,
        ...queueImportLines,
        ...topicImportLines,
        ...servicesFragments.importLines,
        ...agentImportLines,
        ...paymentsImports,
        ...(sensitiveArgs ? [`import { sensitiveArgumentNames } from "${base.values}";`] : []),
        ``,
        `import schema from "../schema.js";`,
        ...liveStreamImports,
        // Local-first sync registries are pulled in alongside the function table
        // only when the project declares them, so the import list stays minimal.
        `import { ${["LUNORA_FUNCTIONS", "LUNORA_LIFECYCLE_HOOKS", "LUNORA_MIGRATIONS", ...(lazyFunctions ? ["getLoadedFunction", "loadFunction"] : []), ...(hasMutators ? ["LUNORA_MUTATOR_PATHS"] : []), ...(hasIpReaders ? ["LUNORA_IP_READER_PATHS"] : []), ...(hasRooms ? ["LUNORA_ROOMS"] : []), ...(hasSockets ? ["LUNORA_SOCKETS"] : []), ...(hasShapes ? ["LUNORA_SHAPES"] : [])].join(", ")} } from "./functions.js";`,
    );

    const vectorsConfigField = hasVectorIndexes ? `\n    vectors?: (env: Record<string, unknown>) => Record<string, VectorizeIndexLike>;` : "";

    // `.global()` tables live in D1, not the DO's SQLite. The runtime D1 binding
    // arrives via an optional `d1` config thunk; when omitted (or for projects
    // with no global tables), reads/writes to a global table hit `globalDbStub`
    // and throw a descriptive error.
    // `bookmark`/`onBookmark` are declared here, not just passed: the DO hands
    // every D1 thunk the widened `globalRequest` so a factory can pin reads to the
    // caller's prior writes (D1 Sessions) and report the bookmark a write produced.
    // Undeclared, a direct `createShardDO({ d1 })` integration cannot read either
    // field under `noImplicitAny`. The Hyperdrive thunk below stays narrow on
    // purpose — it is handed the same object and simply never reads the extras.
    const d1Thunk =
        "(env: Record<string, unknown>, request?: { bookmark?: string; cdc?: boolean; cdcRetentionMs?: number; identity?: Record<string, unknown> | undefined; onBookmark?: (bookmark: string | undefined) => void; onWrite?: (table: string, settledLate?: boolean) => void; shardKey?: string; userId?: string | undefined }) => DatabaseWriterLike | undefined";
    // A named database's writer comes from its own thunk: one binding per database, each its own provisioning scope.
    // The shard hands it a request with no bookmark callbacks, because a D1 bookmark names one database only.
    const namedDatabases = hasD1Global ? namedGlobalDatabases(schema.tables) : [];
    const d1DatabasesConfigField =
        namedDatabases.length === 0 ? "" : `\n    d1Databases?: { ${namedDatabases.map((name) => `${renderPropertyKey(name)}?: ${d1Thunk}`).join("; ")} };`;
    const d1ConfigField = hasD1Global ? `\n    d1?: ${d1Thunk};${d1DatabasesConfigField}` : "";

    // Hyperdrive-backed `.global()` tables receive their writer via an optional
    // `hyperdriveGlobal` thunk (mirrors `d1`); the host builds it with the global
    // writer factory from `@lunora/hyperdrive/global` over a Hyperdrive driver.
    const hyperdriveGlobalConfigField = hasHyperdriveGlobal
        ? `\n    hyperdriveGlobal?: (env: Record<string, unknown>, request?: { cdc?: boolean; cdcRetentionMs?: number; identity?: Record<string, unknown> | undefined; onWrite?: (table: string, settledLate?: boolean) => void; shardKey?: string; userId?: string | undefined }) => DatabaseWriterLike | undefined;`
        : "";

    // External-source ingest (plan 077): the host supplies one resolver that turns a
    // wrangler Hyperdrive binding into a SqlClient (build it with `@lunora/hyperdrive`'s
    // `createHyperdrive` + your driver adapter — the same one-liner as the docs recipe).
    // Called once per binding per DO lifetime (the poll loop memoizes it), so it need
    // not cache; identity-independent (it is just the tenant's connection).
    const sourceClientConfigField = hasSourcedTables
        ? `\n    sourceClient?: (env: Record<string, unknown>, binding: string) => { query: <Row = Record<string, unknown>>(text: string, params?: readonly unknown[]) => Promise<Row[]> } | undefined;`
        : "";

    const globalDatabaseMissing = "ctx.db.<globalTable>: no global backend configured. Pass `d1` or `hyperdriveGlobal` to createShardDO().";
    const schedulerMissing = "ctx.scheduler: no scheduler configured. Pass `scheduler` to createShardDO().";
    const storageMissing = "ctx.storage: no storage configured. Pass `storage` to createShardDO().";
    const globalDatabaseStub = hasGlobalTables
        ? renderThrowingStub(
              "globalDbStub: DatabaseWriterLike",
              globalDatabaseMissing,
              [
                  "aggregate",
                  "count",
                  "delete",
                  "explain",
                  "findFirst",
                  "findFirstOrThrow",
                  "findMany",
                  "get",
                  "groupBy",
                  "insert",
                  "normalizeId",
                  "patch",
                  "query",
                  "rank",
                  "rankPage",
                  "replace",
              ],
              { sync: ["normalizeId", "query"] },
          )
        : "";

    const { vectorSyncMethod, vectorsBuild, vectorsStub } = emitVectorFragments(
        hasVectorIndexes,
        hasShardedVectors ? schema.vectorIndexes.filter((index) => shardedTableNames.has(index.table)).map((index) => index.name) : [],
    );

    const globalDatabaseWriters = namedDatabases.length === 0 ? "{ default: globalDb }" : "{ default: globalDb, ...globalDatabases }";
    const globalDatabaseField = hasGlobalTables
        ? `\n                globalDb: createGlobalDatabaseRouter(schema as unknown as SchemaLike, ${globalDatabaseWriters}),`
        : "";
    // Resolved request auth handed to `.serverDefault(fn)` column factories so
    // server-trusted columns (owner/tenant ids) stamp from the verified caller,
    // never the client. Getters, so only a write that actually stamps such a
    // column counts as reading the caller (see `readIdentity` in `buildCtx`).
    const authField = `
                auth: {
                    get identity() {
                        return readIdentity() ?? null;
                    },
                    get userId() {
                        return readUserId() ?? null;
                    },
                },`;
    // `ctxDbTuning()` FIRST, so every per-request option below still wins. It
    // carries the reactive cache (row + index-range invalidation — without it a
    // write only invalidates table-wide) and the two relation knobs
    // (`maxRelationKeys` / `relationExistsPushDown`), which were unreachable in
    // every deployment while the RLS docs described `maxRelationKeys` as a cap
    // users could raise. Only keys the app set are present, so the spread never
    // clobbers an engine default with `undefined`.
    // With `.global()` tables, a global row's broadcast carries the bookmark its write left, as the
    // writer's `onWrite` does (see `globalDatabaseLine`). Recorded bare, the same table re-recorded
    // after a sibling already drained it would refresh again at no bookmark, after the run that read at it.
    // A global delta has no index keys to lose here: the engine sends none for a row stored elsewhere.
    // Both report under `globalWriteSession`, so this dispatch contributes only its latest bookmark.
    const broadcastBody = hasGlobalTables
        ? `                    if (writeBookmark !== undefined && (schema as unknown as SchemaLike).tables[delta.table]?.shardMode?.kind === "global") {
                        this.recordGlobalWrite(delta.table, writeBookmark, globalWriteSession);
                    } else {
                        this.recordChangedTable(delta.table, delta.indexKeys);
                    }`
        : "                    this.recordChangedTable(delta.table, delta.indexKeys);";
    // `recordRemoteWriteDelta` sees each insert and update before its `after` triggers run, a trigger's own included:
    // a `--allow-remote-writes` capture ships the image a handler call stored, and refuses a by-id write to a row a
    // trigger inserted and a `.memory()` write a trigger or cascade made.
    const databaseOptions = `{
                ...this.ctxDbTuning(),${authField}
                broadcast: (delta, write) => {
                    this.recordRemoteWriteDelta(delta, write);
${broadcastBody}
                },
                // Read at call time, not captured: the baseline belongs to the
                // dispatch in flight, and a queued mutation admitted after a
                // sibling's prologue must be judged against ITS caller's cursor.
                baselineSeq: () => this.getCurrentBaselineSeq(),
                cdc: config.cdc ?? false,
                // A dispatch with NO caller identity runs system-trusted: RLS scopes
                // rows to a user, and these have no user to scope to. This is the tier
                // migrations, imports and the external-source poll loop already run in
                // (see \`adminWriterPrelude\`). Only \`onShardInit\` and \`onQueryChange\`
                // reach it; \`onConnect\`/\`onDisconnect\` carry a verified identity and
                // stay guarded like any request.
                enforceRls: options.trusted !== true,
                headroom: options.headroom ?? this.transactionHeadroom(options.functionPath),
                // A live predicate, not a flag: the transaction opens AFTER this ctx
                // is built (a mutation dispatch wraps the handler), so only a call-time
                // read reports the truth. \`_commitSeq\` reuses one sequence across
                // writes only while they commit together — an action is not wrapped, so
                // each of its writes allocates its own.
                inTransaction: () => this.isInTransaction(),
                onIndexUse: this.getCtxDbIndexUseHook(),
                onStalePatchDropped: (event) => {
                    this.recordStalePatchDropped(event);
                },
                // Bound to THIS dispatch's reactive-cache read scope (\`handleRpc\`
                // threads it in), so two concurrent queries never stamp each
                // other's dep sets. \`executeSubscription\` overrides both with its
                // own \`ReadFootprint\` pair instead, and a dispatch with neither
                // gets an unbound hook that stamps no deps.
                onRead: options.onRead ?? this.getCtxDbReadHook(options.scope),
                // Omitted when there is no scope so \`createShardCtxDb\`
                // keeps its own "degrade a provable slice to a whole-table dep"
                // fallback rather than reporting into a no-op.
                ...(options.onReadRange !== undefined
                    ? { onReadRange: options.onReadRange }
                    : options.scope === undefined ? {} : { onReadRange: this.getCtxDbReadRangeHook(options.scope) }),${
                        hasVectorIndexes
                            ? `
                // Vectorize is outside this shard's SQLite and cannot roll back, so
                // the sync runs only once the write has COMMITTED. Until it succeeds a
                // record stored with the row keeps it listed, and the shard's alarm
                // retries it. An action's write has committed already and syncs at once.
                ...this.vectorSyncWriter(vectorSync),`
                            : ""
                    }
                scheduler,
                schema: schema as unknown as SchemaLike,
                sql: this.sql as SqlExec,
                storage,${globalDatabaseField}
            }`;

    const vectorsContextField = hasVectorIndexes ? `\n                vectors,` : "";

    // `ctx.orm` mirrors the per-table facade under a kitcn-style namespace; it
    // only exists when the project declares tables (otherwise `facade` is unbuilt).
    const ormContextField = hasTables ? `\n                orm: bindOrm(facade),` : "";

    // Build `globalDb` only when a `.global()` table exists; otherwise the
    // binding (and the stub it falls back to) would be unused.
    // Declared BEFORE `db` so it can be passed into `createShardCtxDb({ globalDb })`:
    // the generic `ctx.db.insert("<global>", …)`/`query`/… methods route through
    // it to D1 (matching the property-style `ctx.db.<global>` facade below).
    // Pass the per-request identity into the \`d1\` factory so a cross-backend
    // reader it builds (reverse relations) can forward \`x-lunora-userid\` /
    // \`x-lunora-identity\` on the fan-out — each shard then applies its own
    // identity-scoped read. Both are getters over \`buildCtx\`'s readers, so only a
    // handler whose global access actually reaches the caller marks its path; the
    // factory must keep them lazy too, or every live query of the app stays keyed.
    // Resolve `globalDb` from the active backend's thunk. A schema uses exactly
    // one global backend (mixed is rejected above), so this is a single writer —
    // D1 by default, or Hyperdrive when `.global({ backend: "hyperdrive" })`.
    const globalDatabaseThunk = hasHyperdriveGlobal ? "config.hyperdriveGlobal" : "config.d1";
    // The writers of the named databases, built beside the default one. Their request carries no bookmark callbacks
    // and pins reads to the primary: a D1 bookmark is meaningful for one database only, so the default database's
    // must never reach another binding, nor a named database's be echoed as the response's. It also carries no
    // changelog: a named database has none yet, so `cdc: false` here leaves the default database's (and every
    // shard's) governed by `.cdc()` as before.
    const namedGlobalWriters =
        namedDatabases.length === 0
            ? ""
            : `            const namedGlobalRequest = {
                bookmark: "first-primary",
                cdc: false,
                shardKey: this.currentShardKey(),
                get identity(): Record<string, unknown> | undefined {
                    return readIdentity();
                },
                onWrite: (table: string, settledLate?: boolean) => { if (settledLate === true) { this.recordLateGlobalWrite(table); } else { this.recordGlobalWrite(table, undefined, globalWriteSession); } },
                get userId(): string | undefined {
                    return readUserId();
                },
            };
            const globalDatabases: Record<string, DatabaseWriterLike> = {
${namedDatabases.map((name) => `                ${renderObjectKey(name)}: this.handlerGlobalDb(config.d1Databases?.[${JSON.stringify(name)}]?.(env, namedGlobalRequest) ?? globalDbStub),`).join("\n")}
            };
`;
    // Widen the per-request context handed to the global-database thunk with the
    // D1 Sessions API bookmark: `bookmark` lets a D1-backed factory pin reads to
    // the caller's own prior writes (read-your-writes across replicas), and
    // `onBookmark` lets it report back the bookmark a write produced so this DO
    // can record it on the dispatch's sink and echo it on the response.
    //
    // The bookmark lands in `options.bookmarks` — the DISPATCH's own sink,
    // value-threaded down from `handleRpc`, the way `headroom` and `scope` are.
    // It must not go on a shared field: a mutation is input-gated, but an ACTION
    // writes a global row and then `await`s a third party, and any sibling
    // dispatch running inside that window used to clear the field — so the action
    // answered with no `x-d1-bookmark` and the client's next global read went
    // unpinned. A non-`/rpc` caller (an alarm, a lifecycle dispatch) passes no
    // sink and the bookmark is dropped: there is no response to carry it.
    //
    // A refresh re-run is handed `readBookmark` by value: the bookmark of the writes that
    // scheduled it (see `refreshReadBookmark` in @lunora/do). The inbound bookmark on the
    // instance belongs to whichever dispatch holds it when the deferred refresh runs.
    //
    // `onWrite` reports every row the global writer stores, a trigger's included, with the
    // bookmark that write left in `writeBookmark`, so the refresh it schedules reads at it.
    //
    // Assigned to a named local (not passed as an inline object literal) so
    // handing it to the narrower Hyperdrive thunk's `request` parameter type —
    // which does not declare these fields — doesn't trip an excess-property
    // error; the Hyperdrive factory simply never reads the extra properties.
    const globalDatabaseLine = hasGlobalTables
        ? `            const bookmark = options.readBookmark ?? this.getInboundBookmark();
            let writeBookmark: string | undefined;
            const globalWriteSession = {};
            const globalRequest = {
                ...this.globalCdcOptions(config.cdc ?? false),
                ...(bookmark === undefined ? {} : { bookmark }),
                get identity(): Record<string, unknown> | undefined {
                    return readIdentity();
                },
                onBookmark: (bookmarkValue: string | undefined) => { writeBookmark = bookmarkValue; if (options.bookmarks !== undefined) { options.bookmarks.value = bookmarkValue; } },
                onWrite: (table: string, settledLate?: boolean) => { if (settledLate === true) { this.recordLateGlobalWrite(table); } else { this.recordGlobalWrite(table, writeBookmark, globalWriteSession); } },
                shardKey: this.currentShardKey(),
                get userId(): string | undefined {
                    return readUserId();
                },
            };\n            const globalDb: DatabaseWriterLike = this.handlerGlobalDb(${globalDatabaseThunk}?.(env, globalRequest) ?? globalDbStub);\n${namedGlobalWriters}`
        : "";

    const globalShapeReaderOverride =
        emitGlobalShapeReaderOverride(
            hasShapes && hasGlobalTables,
            globalDatabaseThunk,
            schema.tables.filter((table) => isD1GlobalTable(table) && table.globalDatabase !== undefined).map((table) => table.name),
        ) +
        emitGlobalChangelogOverride(
            schema.tables.filter((table) => table.shardMode === "global").map((table) => table.name),
            globalDatabaseThunk,
        );

    // `defineRoom` → the base's `roomHandlerPath` seam. Gated on a declared room
    // so a room-free project's ShardDO subclass is byte-identical (it inherits
    // the base's `undefined` default).
    const roomHandlerOverride = hasRooms
        ? `        protected override roomHandlerPath(topic: string): string | undefined {
            // Own properties only: a plain object would resolve \`toString\` and the like to inherited functions.
            return Object.hasOwn(LUNORA_ROOMS, topic) ? LUNORA_ROOMS[topic] : undefined;
        }
`
        : "";

    // `defineWebSocket` → the base's `socketRoute` seam. Gated on a declared
    // route so a socket-free project's ShardDO subclass is byte-identical (it
    // inherits the base's `undefined` default).
    const socketRouteOverride = hasSockets
        ? `        protected override socketRoute(path: string): { auth: boolean; functionPath: string } | undefined {
            return LUNORA_SOCKETS[path];
        }
`
        : "";

    const { externalSourceOverride, sourceBootstrap, sourceClientCacheConst } = emitExternalSourceFragments(hasSourcedTables);

    // Once-per-instance init: empty every `.memory()` table, then fire the
    // `onShardInit` manifest. The base awaits this at every runtime entry point
    // (fetch / webSocketMessage / webSocketClose / alarm) before user code runs,
    // so a handler can never observe a memory table between the eviction that
    // emptied it and the hooks that refill it.
    //
    // Always emitted, even with no hooks and no memory tables: `dispatchShardInit`
    // iterates an empty manifest and costs nothing, and gating it at emit time
    // would mean a project that adds its first `onShardInit` to a shard generated
    // before this flag existed silently never fires it. The `clearMemoryTables`
    // call IS gated — it is only meaningful with a memory table, and leaving it out
    // keeps the import off shards that have none.
    //
    // `ensureMigrated()` runs first because the clear is a `DELETE FROM` and the
    // table has to exist: on a cold start this is the earliest code to touch SQL,
    // ahead of the dispatch that would normally have migrated.
    //
    // While a UNIQUE index is blocked by duplicates every user dispatch is refused
    // (`ensureServable`), and an init hook is one — it would fail, and the base memoizes
    // `ensureShardInit` once per instance, so it would never be retried when the de-dup
    // unblocks the index and a cleared `.memory()` table would stay empty until eviction.
    // So the clear still runs, the hooks are deferred, and the `ensureShardInit` override
    // (awaited at every runtime entry point, like the base) runs them once the migration
    // finds nothing blocked, before that entry's own dispatch proceeds.
    // A remote write (`lunora dev --allow-remote-writes`) refuses a memory table: its writes skip the changelog, so a
    // deployed commit of one would never reach the local mirror.
    const memoryTablesOverride = hasMemoryTables
        ? `
        private readonly memoryTableSet: ReadonlySet<string> = new Set<string>(${JSON.stringify(schema.tables.filter((table) => table.memory === true).map((table) => table.name))});

        protected override memoryTables(): ReadonlySet<string> {
            return this.memoryTableSet;
        }
`
        : "";
    const shardInitOverride = `${memoryTablesOverride}
        private shardInitDeferred = false;
        private deferredShardInit?: Promise<void>;

        protected override async runShardInit(): Promise<void> {
            this.ensureMigrated();
${hasMemoryTables ? "            clearMemoryTables(this.sql as SqlExec, schema as unknown as SchemaLike);\n" : ""}
            if (this.blockedUniqueIndexes.length > 0) {
                this.shardInitDeferred = true;

                return;
            }

            await this.dispatchShardInit();
        }

        protected override async ensureShardInit(): Promise<void> {
            await super.ensureShardInit();

            if (!this.shardInitDeferred) {
                return;
            }

            try {
                this.ensureMigrated();
            } catch (error: unknown) {
                this.recordShardInitError("__shard_init__", error);

                return;
            }

            if (this.blockedUniqueIndexes.length > 0) {
                return;
            }

            this.deferredShardInit ??= (async (): Promise<void> => {
                try {
                    await this.dispatchShardInit();
                } finally {
                    this.shardInitDeferred = false;
                }
            })();

            await this.deferredShardInit;
        }
`;

    // A single constructor bootstraps every alarm tier the schema needs: the
    // external-source ingest poll (auto-refresh sources) and the declarative TTL
    // sweep. Emitted only when at least one tier is present, so a plain schema
    // still gets a byte-identical `shard.ts`.
    const hasTtlTables = ttlSweeps.length > 0;
    const ttlBootstrap = hasTtlTables
        ? `
            if (LUNORA_TTL_SWEEPS.length > 0) {
                void this.scheduleTtlSweep();
            }
`
        : "";
    // The constructor is UNCONDITIONAL, and that is the fix: without it the
    // emitted subclass never called `super(state, env, options)`, so
    // `ShardDOOptions` was always `{}` and the per-shard reactive query cache
    // (plus the two relation knobs) was unreachable no matter what the app
    // configured. The alarm bootstraps ride the same constructor rather than
    // minting a second one.
    //
    // `isCacheableQuery` rides with it, and is equally load-bearing: the base
    // class has no function registry, so its answer is a conservative `false`
    // and `runCachedQuery` returns early on EVERY call — a wired cache that
    // memoizes nothing. This override is the single point where that goes
    // silently inert, which is why `emit-shard-reactive-cache.test.ts` pins it.
    // The generated `handleRpc` deliberately does NOT wrap dispatch in
    // `runCachedQuery` itself: the base `/rpc` path already routes through it,
    // and a second wrap would mint a SECOND read scope, so every read would land
    // in the inner tracker and the outer entry would be stored with zero deps —
    // permanently stale. `handleRpc` forwards the scope it is handed instead.
    // The statically-found address readers are address-keyed from the first run, before any dispatch has taught the
    // base class; the runtime-learned set stays as the backstop for what the analysis cannot see.
    const ipReaderBootstrap = hasIpReaders
        ? `            for (const path of LUNORA_IP_READER_PATHS) {
                this.ipKeyedFunctionPaths.add(path);
            }
`
        : "";
    const constructorOverride = `
        public constructor(state: ShardDOState, env: unknown) {
            super(state, env, {
                // Every writer this file builds spreads the ctxDbTuning() slice —
                // the user-facing ctx and all three admin/maintenance writers — so
                // the base class can drop its coarse invalidation backstop. Only the
                // emitter can know that; a hand-written subclass leaves this unset
                // and keeps the backstop.
                ctxDbCacheWired: true,
                ...(config.deliveryAuthorization === undefined ? {} : { deliveryAuthorization: config.deliveryAuthorization((env ?? {}) as Record<string, unknown>) }),
                ...(config.maxRelationKeys === undefined ? {} : { maxRelationKeys: config.maxRelationKeys }),
                ...(config.reactiveCache ? { reactiveCache: config.reactiveCache === true ? {} : config.reactiveCache } : {}),
                ...(config.relationExistsPushDown === undefined ? {} : { relationExistsPushDown: config.relationExistsPushDown }),
                // The same sink \`buildCtx\` resolves, made reachable before any ctx
                // exists — a trigger that fails first still flushes and fuses.
                ...(config.observability === undefined ? {} : { telemetrySink: () => config.observability?.((env ?? {}) as Record<string, unknown>) }),
            });
${ipReaderBootstrap}${sourceBootstrap}${ttlBootstrap}        }

        protected override isCacheableQuery(functionPath: string): boolean {
            // NOT \`kind === "query"\` alone. A cache hit answers without running
            // \`handleRpc\`, so the \`internal\` refusal at the top of it is skipped —
            // and an \`internalQuery\` primed by a trusted system dispatch was then
            // served to an anonymous client that the refusal would have 404'd.
            //
            // \`perDispatch\` is the same argument one layer out: the procedure's
            // own \`.use()\` chain runs INSIDE \`handleRpc\`, so a hit skips it too.
            // A \`.use(rateLimit(...))\` query was therefore charged once and then
            // served from the memo to every later request — each of which still
            // reached this Durable Object and still cost it a dispatch, so only
            // the accounting was skipped. Metering and memoizing are mutually
            // exclusive; the author asking for the first is choosing against the
            // second.
            const registered = LUNORA_FUNCTIONS[functionPath];

            return registered?.kind === "query" && registered.visibility !== "internal" && registered.perDispatch !== true;
        }

        protected override isPaidFunction(functionPath: string): boolean {
            return LUNORA_FUNCTIONS[functionPath]?.x402 !== undefined;
        }

        protected override isPerDispatchFunction(functionPath: string): boolean {
            return LUNORA_FUNCTIONS[functionPath]?.perDispatch === true;
        }
`;
    const prepareFunctionOverride = lazyFunctions
        ? `
        protected override prepareFunction(functionPath: string, reason: "rpc" | "subscription" | "stream" | "reactor"): Promise<void> | undefined {
            const registered = LUNORA_FUNCTIONS[functionPath];
            const allowsInternal = reason === "reactor" || (reason === "rpc" && this.isSystemDispatch());

            if (registered?.visibility === "internal" && !allowsInternal) {
                return;
            }

            if (getLoadedFunction(functionPath) !== undefined) {
                return;
            }

            return this.holdShardWhileLoading(() => loadFunction(functionPath));
        }
`
        : "";
    const renderedPrepareFunctionOverride = prepareFunctionOverride === "" ? "\n\n" : `${prepareFunctionOverride}\n`;
    // Only emitted when some function declares a `v.sensitive` argument, so projects
    // without one keep their output byte-identical. The base class masks nothing.
    // A shape resolves its marked names through its own `__shape__:` path, so the shape registry is read only when one exists.
    const shapeLookup = `const shape = functionPath.startsWith("__shape__:") ? LUNORA_SHAPES[functionPath.slice("__shape__:".length)] : undefined;`;
    const shapeNamesLookup = hasSensitiveShapes ? `\n            ${shapeLookup}` : "";
    const shapeArgsFallback = hasSensitiveShapes ? "shape?.args ?? " : "";
    const registeredLookup = "const registered = LUNORA_FUNCTIONS[functionPath];";
    const sensitiveArgsOverride = sensitiveArgs
        ? `
        protected override sensitiveArgNames(functionPath: string): ReadonlySet<string> {
            ${registeredLookup}${shapeNamesLookup}
            const fromValidators = sensitiveArgumentNames(registered?.args ?? ${shapeArgsFallback}{});

            if (registered?.sensitiveArgs === undefined) {
                return fromValidators;
            }

            return new Set([...registered.sensitiveArgs, ...fromValidators]);
        }

`
        : "";
    const dispatchRun = dispatchRunSource(lazyFunctions);
    const prepareFunctionCall = lazyFunctions
        ? '            const preparation = this.prepareFunction(functionPath, "subscription");\n            if (preparation !== undefined) await preparation;\n'
        : "";
    const subscriptionMethods = renderSubscriptionMethods(sensitiveArgs).replace("__PREPARE_FUNCTION__", prepareFunctionCall);
    const shardDispatchMethods = dispatchMethods(lazyFunctions);

    // Always bind through `db` (the shard ctx-db) — even for `.global()`
    // tables. `createShardCtxDb` routes global ops to the D1 `globalDb`
    // internally AND stamps the read-dependency / change-broadcast hooks that
    // drive live subscriptions; binding a global facade straight to `globalDb`
    // would skip those, so a `ctx.db.<global>` read/write would never refresh
    // a subscriber of that table.
    //
    // Lazy: a bound facade is a few dozen closures and a handler typically
    // touches one or two tables, so each table's facade is built on first read.
    // The accessors themselves come from one descriptor map built at module
    // scope, so installing them on every dispatch's ctx is a single
    // `Object.defineProperties` rather than a closure pair per table.
    const tableFacadesConst = hasTables
        ? `
/** The lazy \`ctx.db.<table>\` accessors, built once and installed on every dispatch's ctx-db. */
const LUNORA_TABLE_FACADES = tableFacadeDescriptors([${schema.tables.map((table) => JSON.stringify(table.name)).join(", ")}]);
`
        : "";
    const facadeBlock = hasTables
        ? `\n            const facade = db as unknown as Record<string, FacadeEntry>;
            installTableFacades(db, LUNORA_TABLE_FACADES);
`
        : "";

    // The emitted `scheduler?:` field on the shard config below is `unknown`, and
    // the `as SchedulerLike` at each of its three remaining use sites is the cost
    // of that (the deferral facade's is gone: `withDeferredSchedules` is generic
    // and hands back the type it was given).
    // It is not laziness: `@lunora/scheduler`'s public `Scheduler.runAfter`/`runAt`
    // are generic with a REQUIRED `args` where `SchedulerLike` takes it optional,
    // so a function needing three parameters is not assignable to one callable
    // with two — typing the field `SchedulerLike` fails to compile in every app
    // that calls `createScheduler` directly. Reconciling those two signatures is
    // the real fix and is legal on a pre-release branch; until then the compiler
    // cannot guard this install, which is how the return type drifted from
    // `Promise<string>` across four gates without anything failing.
    // `ctx.kv` / `ctx.analytics` ride EVERY ctx: their builds run inline before
    // the ctx object literal and their props are spliced into it (like `ctx.ai`).
    // `ctx.secrets` is a CORE built-in — always present on every ctx (a lazy
    // Secrets Store reader over `env`), so its build/field are unconditional.
    const secretsBuild = `
            const secrets = createSecrets(env);
`;
    // NOTE: `notifyFragments.build` is intentionally NOT in `everyContextBuild` —
    // the notify facade needs `log`/`metrics`, which are built later in the context
    // builder, so its build is injected after them via `notifyBuild` below. Its
    // `contextField` (the `notify` / `push` ctx keys) still rides `everyContextField`.
    const everyContextBuild = `${capabilityWiring.everyBuild}${flagsFragments.build}${envFragments.build}${secretsBuild}`;
    const everyContextField = `${capabilityWiring.everyFields}${flagsFragments.contextField}${notifyFragments.contextField}${envFragments.contextField}\n                secrets,`;
    // The relocated notify build — emitted after `log`/`metrics` are in scope.
    const notifyBuild = notifyFragments.build;

    // The ActionCtx-ONLY helpers (`tier: "action"` capabilities, then services):
    // external, non-deterministic I/O the typed `ActionCtx` exposes but
    // `QueryCtx`/`MutationCtx` do not. We enforce that at
    // the VALUE level too — the binds run AND the props are attached only when the
    // executing function is an `action`, so a query/mutation handler never even
    // has `ctx.sql` on the object (its type already forbids it; this makes the
    // runtime match). Each helper's ctx field is named after its local, so one
    // list drives both the attach here and the strip from a composed query's view
    // of an action ctx.
    // `ctx.live.publish` is action-only: an action that runs on this shard hands the
    // event to the shard's own SSE subscribers in-process. Queries and mutations
    // never publish (non-deterministic fan-out), and an absent `shardKey` means this
    // shard — see the base class live publish method.
    const liveBuild = liveStreams
        ? `
            const live = {
                publish: async (ref: { __lunoraLive: string; topic: string }, payload: unknown, publishOptions?: { shardKey?: string }): Promise<void> => {
                    await this.publishLiveFromAction(ref.topic, payload, { ...publishOptions, stream: ref.__lunoraLive });
                },
                revoke: (ref: { __lunoraLive: string; topic: string }, revokeOptions: { reason?: string; shardKey?: string; userId: string }): Promise<number> =>
                    this.revokeLiveFromAction(ref.topic, { ...revokeOptions, stream: ref.__lunoraLive }),
            };
`
        : "";
    const actionOnlyFields = [...capabilityWiring.actionFields, ...(services.length > 0 ? ["services"] : []), ...(liveStreams ? ["live"] : [])];
    const actionOnlyBuild = `${capabilityWiring.actionBuild}${servicesFragments.build}${liveBuild}`;

    return `${GENERATED_HEADER}${importLines.join("\n")}

type FunctionKind = "action" | "mutation" | "query";

interface FunctionReference {
    __lunoraRef: string;
}

/** Foreign-key columns per table (\`v.id("target")\` fields) for the data browser. */
const LUNORA_TABLE_REFS = ${renderLazyJsonData(tableReferences, "Record<string, Record<string, string>>")};

/** Declared indexes per table (secondary, search, geo, rank, vector) for the schema viewer. */
const LUNORA_TABLE_INDEXES = ${renderLazyJsonData(tableIndexes, `Record<string, Array<{ fields: string[]; name: string; type: "geo" | "index" | "rank" | "search" | "vector"; unique?: boolean }>>`)};

/** Columns per table (typed, with PK/FK markers) for the studio's schema diagram, served via \`__lunora_admin__:describeTable\`. */
const LUNORA_TABLE_COLUMNS = ${renderLazyJsonData(
        tableColumns,
        `Record<
    string,
    Array<{
        bucket?: string;
        enumValues?: string[];
        isStorage?: boolean;
        name: string;
        nullable?: boolean;
        onDelete?: "cascade" | "restrict" | "set null";
        optional: boolean;
        pk?: boolean;
        ref?: string;
        type: string;
    }>
>`,
    )};

/** Storage-key columns per table (\`v.storage(...)\` fields) for the file browser's records↔files join. */
const LUNORA_STORAGE_COLUMNS = ${renderLazyJsonData(storageColumns, "Record<string, string[]>")};

/** Declarative TTL policies (\`.ttl(field, { after? })\`) the DO alarm sweep auto-expires rows for. */
const LUNORA_TTL_SWEEPS = ${renderJsonData(ttlSweeps, "Array<{ after?: number; field: string; softDeleteField?: string; table: string }>")};

/** Static schema advisories (computed by @lunora/advisor at codegen time) served via \`__lunora_admin__:getAdvisories\`. */
const LUNORA_ADVISORY_RULES = ${renderLazyJsonData(advisoryRules, "Record<string, Partial<AdvisoryFinding>>")};

/** Per-finding rows; rule-level text lives once in \`LUNORA_ADVISORY_RULES\` and is merged back on first read. */
const LUNORA_ADVISORY_ROWS = ${renderLazyJsonData(advisoryRows, "Array<Partial<AdvisoryFinding> & { name: string }>")};

const LUNORA_ADVISORIES = ((): (() => AdvisoryFinding[]) => {
    let cached: AdvisoryFinding[] | undefined;
    return () => (cached ??= LUNORA_ADVISORY_ROWS().map((row) => ({ ...LUNORA_ADVISORY_RULES()[row.name], ...row }) as AdvisoryFinding));
})();

/** Read-only RLS metadata (policies + roles discovered from \`.use(rls(...))\` chains) served via \`__lunora_admin__:rlsPolicies\` for the studio's RLS inspector. */
const LUNORA_RLS_METADATA = ${renderLazyJsonData(rlsData, "RlsPoliciesResult")};
${shapeReadPolicyAssertion}
/** Read-only masking metadata (table + column + strategy discovered from \`.use(mask(...))\` chains) served via \`__lunora_admin__:maskPolicies\` for the studio's data-browser mask preview. */
const LUNORA_MASK_METADATA = ${renderLazyJsonData(maskData, "MaskPoliciesResult")};

/** Read-only storage access-rule metadata (discovered from \`.use(storageRules(...))\` chains) served via \`__lunora_admin__:storageRules\` for the studio's access-rules view. */
const LUNORA_STORAGE_RULES = ${renderLazyJsonData(storageRulesData, "StorageRulesResult")};

/** Which optional package-backed features this app wires up (discovered from imports / \`ctx.*\` reads / schema signals) served via \`__lunora_admin__:studioFeatures\` so the studio hides nav pages whose package isn't enabled. */
const LUNORA_STUDIO_FEATURES = ${renderLazyJsonData(studioFeaturesData, "StudioFeaturesResult")};

/** How long a shard with a UNIQUE index blocked by duplicate rows serves the cached diagnostic before re-attempting the build. */
const BLOCKED_MIGRATION_RETRY_MS = 5000;
${tableFacadesConst}${eventListenersConst}${schemaSnapshotConst}${shardRegistryFragments.constant}${flagsOverrides.constant}${workflowsMetadataConst}${workflowEventsConst}${queuesMetadataConst}${containerSpecs}${workflowSpecs}${queueSpecs}${topicSpecs}${servicesFragments.specs}${agentSpecs}
export interface ShardDOConfig {
    /** Opt into change-data-capture: records a post-image to \`__cdc_log\` on every write (backs streaming export + replay-PITR). */
    cdc?: boolean;
    /** Current authority for RPC and ordinary subscription deliveries; other live delivery modes are refused. */
    deliveryAuthorization?: (env: Record<string, unknown>) => DeliveryAuthorization;
    /** Ceiling on the join keys one relation-crossing \`where\` predicate may pre-resolve via semijoin before failing closed. Omit for the engine default. */
    maxRelationKeys?: number;
    /** Enable the per-shard reactive query cache: \`true\` for the defaults, or an options object to tune the caps. Query results are memoized by \`(functionPath, args, identity)\` and invalidated by the ctx-db write hooks before the subscription broadcast, so subscribers never observe a pre-write value. Omitted (or \`false\`) keeps every dispatch re-running its handler. */
    reactiveCache?: boolean | { maxBytes?: number; maxEntries?: number };
    /** Resolution policy for a relation-crossing \`where\` whose child is co-located in this shard: \`"auto"\` (cost-based, the engine default), \`"always"\` (inline correlated EXISTS) or \`"never"\` (universal semijoin). All three return identical rows. */
    relationExistsPushDown?: "always" | "auto" | "never";
    /** Optional telemetry sink. When supplied, each \`ctx.log.*\` call is forwarded to \`sink.onLog\`. Pass the SAME sink you give \`createWorker({ observability })\` (which drives \`onRpc\`) to route both RPC and log events. */
    observability?: (env: Record<string, unknown>) => TelemetrySink | undefined;
    /** \`shardKey\` is the shard the scheduler is built for, to pick a \`SchedulerDO\` instance by. \`unknown\` because \`@lunora/scheduler\`'s \`Scheduler\` is not assignable to \`SchedulerLike\`; the shard casts it. */
    scheduler?: (env: Record<string, unknown>, shardKey: string) => unknown;
    /** \`origin\` is the origin the current \`/rpc\` request reached the worker on — the fallback base for signed object URLs when no \`publicBaseUrl\` is configured. \`undefined\` off the synchronous dispatch path. */
    storage?: (env: Record<string, unknown>, origin?: string) => unknown;${vectorsConfigField}${capabilityWiring.configFields}${flagsFragments.configField}${paymentsConfigField}${d1ConfigField}${hyperdriveGlobalConfigField}${sourceClientConfigField}${shardRegistryFragments.configField}
}
${renderThrowingStub("schedulerStub", schedulerMissing, ["cancel", "runAfter", "runAt"])}${renderThrowingStub("storageStub", storageMissing, ["createMultipartUpload", "delete", "download", "generateUploadUrl", "getMetadata", "getPresignedUrl", "getSignedUrl", "getUrl", "head", "list", "resumeMultipartUpload", "store", "upload"], { sync: ["getUrl", "resumeMultipartUpload"] })}${globalDatabaseStub}${sourceClientCacheConst}${vectorsStub}${capabilityWiring.stubs}${paymentStub}
// \`ctx.fetch\` is action-only. A query is re-run by every live subscription and a
// mutation may be replayed, so a network call in either returns a different answer
// on each run. Refused at runtime, not only linted: the advisor sees just the call
// sites it can read, and a call inside a dependency is invisible to it.
// Synchronous on purpose: an async refusal only rejects a promise the handler may
// discard, and the handler would then return normally. A sync throw surfaces at the call.
// Module scope: it captures nothing, so one instance serves every dispatch.
const refuseFetch = (): never => {
    throw new LunoraError("FORBIDDEN", "ctx.fetch is action-only: network I/O belongs in an action, not a query or mutation");
};

${dispatchRun}

/**
 * Build the project's shard Durable Object. Export the result as \`ShardDO\`
 * from the worker entry so wrangler binds it by name.
 */
export const createShardDO = (config: ShardDOConfig = {}): new (state: ShardDOState, env: unknown) => ShardDOBase =>
    class extends ShardDOBase {${constructorOverride}
        private blockedUniqueIndexes: readonly string[] = [];
        private migrated = false;
        private migrationRetryAt = 0;${renderedPrepareFunctionOverride}${sensitiveArgsOverride}${shardDispatchMethods}
${relationFanout.override}
${subscriptionMethods}
${customMutatorOverride}${shapeResolveOverride}${globalShapeReaderOverride}${externalSourceOverride}
        protected override lifecycleHookPaths(event: "connect" | "disconnect" | "init" | "reactor" | "whisper"): readonly string[] {
            return LUNORA_LIFECYCLE_HOOKS[event];
        }
${roomHandlerOverride}${socketRouteOverride}${liveStreamsOverride}${shardRegistryFragments.override}${shardInitOverride}
        // One \`onQueryChange\` dispatch. Mirrors \`executeSubscription\` — the
        // socket-terminated half of the same reactivity — and differs only in who
        // consumes the result: the base's \`dispatchReactors\` stores the digest as
        // the new baseline and the footprint as the "should I even re-run this"
        // gate, instead of pushing a frame down a socket.
        //
        // Dispatched through \`runMutationTransaction\` because a reactor handler is
        // a mutation: its writes must commit all-or-nothing, the jobs it schedules
        // must wait for that commit, and the objects its row deletes orphaned must
        // be flushed once it lands. Safe to open a span here: the refresh drain
        // runs OUTSIDE any dispatch transaction (it is post-flush background work),
        // so this never nests.
        //
        // NO identity is threaded, and the ctx is built \`trusted\`. A reactor fires
        // because data moved, not because anyone asked, so there is no user for RLS
        // to scope to — it runs in the same system tier as migrations and the
        // external-source poll loop. Inheriting the shared per-request identity
        // would instead run an app's reactor as whichever user happened to write
        // last, which is worse than running it as nobody.
        protected override async runReactor(functionPath: string, previousDigest?: string): Promise<{ digest: string; ran: boolean; tables: readonly string[] } | undefined> {
${lazyFunctions ? '            const requestScope = this.captureRequestScope();\n            const preparation = this.prepareFunction(functionPath, "reactor");\n\n            if (preparation !== undefined) {\n                try {\n                    await preparation;\n                } finally {\n                    this.restoreRequestScope(requestScope);\n                }\n            }\n\n' : ""}            const registered = LUNORA_FUNCTIONS[functionPath];

            if (!registered || registered.kind !== "mutation") {
                return undefined;
            }

            this.ensureServable();

            const footprint = createReadFootprint();
            const ctx = ${reactorBuildContext};
            const outcome = (await this.runMutationTransaction(ctx, async () =>
                registered.handler(ctx, { previousDigest } as unknown as Record<string, unknown>),
            )) as {
                digest: string;
                ran: boolean;
            };

            return { digest: outcome.digest, ran: outcome.ran, tables: [...footprint.tables] };
        }


        protected override tableRefs(table: string): Record<string, string> | undefined {
            return LUNORA_TABLE_REFS()[table];
        }

        protected override tableIndexes(table: string): Array<{ fields: string[]; name: string; type: "geo" | "index" | "rank" | "search" | "vector"; unique?: boolean }> {
            return LUNORA_TABLE_INDEXES()[table] ?? [];
        }

        protected override ttlSweeps(): ReadonlyArray<{ after?: number; field: string; softDeleteField?: string; table: string }> {
            return LUNORA_TTL_SWEEPS;
        }

        protected override tableColumns(table: string): Array<{
            bucket?: string;
            enumValues?: string[];
            isStorage?: boolean;
            name: string;
            nullable?: boolean;
            onDelete?: "cascade" | "restrict" | "set null";
            optional: boolean;
            pk?: boolean;
            ref?: string;
            type: string;
        }> {
            return LUNORA_TABLE_COLUMNS()[table] ?? [];
        }

        protected override storageColumns(): Record<string, string[]> {
            return LUNORA_STORAGE_COLUMNS();
        }

        protected override rlsMetadata(): RlsPoliciesResult {
            return LUNORA_RLS_METADATA();
        }

        protected override maskMetadata(): MaskPoliciesResult {
            return LUNORA_MASK_METADATA();
        }

        protected override storageRulesMetadata(): StorageRulesResult {
            return LUNORA_STORAGE_RULES();
        }

        protected override studioFeatures(): StudioFeaturesResult {
            return LUNORA_STUDIO_FEATURES();
        }
${alertsFragments.overrides}${flagsOverrides.evaluateOverride}${flagsOverrides.subscriptionOverride}${workflowsMetadataOverride}${workflowEventOverride}${queuesMetadataOverride}
        protected override advisories(): AdvisoryFinding[] {
            return LUNORA_ADVISORIES();
        }

${adminWriteMethods(
    hasVectorIndexes,
    hasGlobalTables
        ? {
              defaultThunk: globalDatabaseThunk,
              named: namedDatabases.map((name) => {
                  return { key: renderObjectKey(name), thunk: `config.d1Databases?.[${JSON.stringify(name)}]` };
              }),
          }
        : undefined,
)}

        /**
         * Migrate the base schema. A UNIQUE index that existing duplicate rows block
         * is deferred, not thrown: the rest of the pass completes so the admin path
         * (including the data migration that de-duplicates the table) keeps working.
         * User dispatch goes through \`ensureServable\`, which refuses until the
         * index exists. \`migrated\` stays false while one is outstanding, but the
         * retry (a schema-ledger write plus a full-table duplicate scan per blocked
         * index) runs at most once per \`BLOCKED_MIGRATION_RETRY_MS\`; in between,
         * callers see the cached diagnostics. The first call after a cold start
         * always migrates, and an admin data migration resets the clock so the
         * de-dup that unblocks the index takes effect on the next call.
         */
        protected override ensureMigrated(): void {
            if (this.migrated) {
                return;
            }

            const now = Date.now();

            if (this.blockedUniqueIndexes.length > 0 && now < this.migrationRetryAt) {
                return;
            }

            try {
                this.blockedUniqueIndexes = runShardMigrations(this.sql as SqlExec, schema as unknown as SchemaLike, { cdc: config.cdc ?? false, deferBlockedUniqueIndexes: true${snapshotArgument} });
            } finally {
                // A pass that fails partway may already have created \`__cdc_log\` or touched a companion.
                this.migrationPassRan();
            }

            this.migrated = this.blockedUniqueIndexes.length === 0;
            this.migrationRetryAt = now + BLOCKED_MIGRATION_RETRY_MS;

            if (this.blockedUniqueIndexes.length > 0) {
                // Once per retry window: the wire message only reaches the caller, and operators need it in the log.
                console.error(\`[lunora] unique index blocked by duplicate rows: \${this.blockedUniqueIndexes.join("; ")}\`);
            }
        }

        private ensureServable(): void {
            this.ensureMigrated();

            if (this.blockedUniqueIndexes.length > 0) {
                throw new LunoraError("UNIQUE_INDEX_DUPLICATES", this.blockedUniqueIndexes.join("; "));
            }
        }
${
    hasShardSearchIndexes
        ? `
        protected override runShardSearchBackfill(options: { maxPages?: number }): SearchBackfillProgress {
            // Migrations create the fts5 companions; without them every backfill
            // statement would raise "no such table" on a shard that has never
            // served a request.
            this.ensureMigrated();

            return backfillSearchIndexes(this.sql as SqlExec, schema as unknown as SchemaLike, options);
        }
`
        : ""
}${vectorSyncMethod}
${renderBuildContext({ hasEvents: eventListeners !== undefined, hasIncomingCalls: serviceIdentity?.incomingCalls !== undefined, hasSensitiveArgs: sensitiveArgs, lazyFunctions, actionOnlyFields, agentsBuild, agentsContextField, containersBuild, containersContextField, databaseOptions, everyContextBuild, everyContextField, facadeBlock, globalDatabaseLine, notifyBuild, ormContextField, paymentsBuild, paymentsContextField, queuesBuild, queuesContextField, topicsBuild, topicsContextField, vectorsBuild, vectorsContextField, workflowsBuild, workflowsContextField, actionOnlyBuild })}
    };
`;
};

export default emitShard;
