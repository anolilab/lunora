export type { ActionCacheComponent, ActionCacheContext, ActionCacheDatabase, ActionCacheFunctions, DefineActionCacheOptions } from "./action-cache";
export { ACTION_CACHE_DEFAULT_TTL_MS, ACTION_CACHE_TABLE, actionCacheExtension, cacheKeyFor, defineActionCache } from "./action-cache";
export { default as asBucketStorage } from "./as-bucket-storage";
export type { AuthorizeCheck } from "./authorize";
export { authorize } from "./authorize";
export type {
    ActionBuilder,
    DataModelInit,
    EmptyArgs,
    GrantOf,
    Guard,
    GuardedContext,
    GuardedQueryBuilder,
    GuardOptions,
    GuardResult,
    InternalActionBuilder,
    InternalGuardedQueryBuilder,
    InternalMutationBuilder,
    InternalQueryBuilder,
    LunoraBuilders,
    Middleware,
    MiddlewareContext,
    MiddlewareNext,
    MutationBuilder,
    PolicyMiddleware,
    QueryBuilder,
    TerminalKind,
} from "./builder/index";
export { initLunora } from "./builder/index";
export { isPerDispatchMiddleware, tagPerDispatchMiddleware } from "./builder/per-dispatch-tag";
export { createSecrets } from "./create-secrets";
export type { DeferredDeleteFlushResult } from "./deferred-deletes";
export { beginDeferredDeletes, flushDeferredDeletes, withDeferredDeletes } from "./deferred-deletes";
export { default as withDeferredQueueSends } from "./deferred-queue-sends";
export { beginDeferredSchedules, withDeferredSchedules } from "./deferred-schedules";
export type { DefineDocumentHistoryOptions, DocumentHistoryComponent, DocumentHistoryEntry, DocumentHistoryFunctions } from "./document-history";
export { defineDocumentHistory, DOCUMENT_HISTORY_REDACTED_FIELDS, DOCUMENT_HISTORY_TABLE, documentHistoryExtension } from "./document-history";
export type { EnvAccessor, EnvKeyFailure, EnvShape, InferEnv } from "./env";
export { defineEnv, LunoraEnvError, redactSecrets } from "./env";
export type {
    DefineListener,
    EventCatalog,
    EventDefinition,
    EventEmitter,
    EventPayload,
    EventPayloadInput,
    EventPayloadValidator,
    EventScheduler,
    ListenerConfig,
    ListenerInput,
    RegisteredListener,
} from "./events";
export { createEvents, defineEvents, defineListener } from "./events";
export type { FacadeEntry, FacadeWriterLike, OrmLike, TableFacades } from "./facade";
export { bindOrm, bindTableFacade, createTableFacades, installTableFacades } from "./facade";
export type {
    HttpActionCtx,
    HttpActionHandler,
    HttpMethod,
    HttpRoute,
    HttpRouteBodyOptions,
    HttpRouteBuilder,
    HttpRouteCacheOptions,
    HttpRouteFactory,
    HttpRouteHandlerOptions,
    HttpRunners,
    HttpStreamHandlerOptions,
    LivePublisher,
    LivePublishOptions,
    LiveRevokeOptions,
    LunoraHttpApp,
    LunoraHttpEnv,
    LunoraRouteHandler,
    ShardFetch,
    ShardFetchInit,
    SseEvent,
} from "./http";
export { httpAction, httpRoute, httpRouter, isSafeHeaderValue, lastEventId, sseEvent } from "./http";
export type { StorageServeAuthorizer, StorageServeAuthzContext } from "./http-storage";
export { serveStorageObject } from "./http-storage";
export type { DefineIdentityOptions, IdentityContract, IdentityRejectMode, IdentityValidation, InferIdentity } from "./identity";
export { defineIdentity } from "./identity";
export { default as defineIdentityGuard } from "./identity-guard";
export type { LifecycleHandler, ShardInitHandler } from "./lifecycle";
export { onConnect, onDisconnect, onShardInit } from "./lifecycle";
export type {
    DefineListArgsConfig,
    ListArgsSpec,
    ListArgsValidators,
    ListArgsValue,
    ListFilterOperators,
    ListOrderByEntry,
    ListWhere,
    ListWhereInput,
} from "./list-args";
export { clampLimit, DEFAULT_LIMIT, DEFAULT_MAX_LIMIT, defineListArgs } from "./list-args";
export type {
    LiveRouterApp,
    LiveRouterFallback,
    LiveStream,
    LiveStreamConfig,
    LiveStreamMount,
    LiveSubscribeHandler,
    LiveSubscribeOptions,
    LiveTopicDeclaration,
    LiveTopicKey,
    LiveTopicPayload,
    LiveTopicRef,
    LiveTopicRetention,
    LiveTopics,
} from "./live-stream";
export { defineLiveStream, liveStreamRouter } from "./live-stream";
export type { LockComponent, LockContext, LockDatabase, LockLease, LockRunOptions, LockRunResult } from "./lock";
export { defineLock, LOCK_DEFAULT_TTL_MS, LOCK_TABLE, lockExtension } from "./lock";
export type { MaskColumns, MaskContext, MaskFn, MaskOptions, MaskPolicies, MaskRegistry, MaskStrategy } from "./mask/index";
export { buildMaskRegistry, mask } from "./mask/index";
export type {
    MigrationCovers,
    MigrationCtx,
    MigrationDefinition,
    MigrationDocument,
    MigrationReader,
    MigrationTransform,
    RegisteredMigration,
} from "./migration";
export { defineMigration } from "./migration";
export type { ModuleConfig, ModuleDefinition } from "./module";
export { defineModule } from "./module";
export type { MutatorDefinition, RegisteredMutator } from "./mutators";
export { defineMutator } from "./mutators";
export type { PlatformAdminCheck } from "./platform-admin";
export { platformAdmin } from "./platform-admin";
export type {
    Component,
    ComponentFunctions,
    ComponentWithExtension,
    DefineComponentOptions,
    DefinePluginOptions,
    Plugin,
    PrefixedTables,
    SchemaExtension,
} from "./plugin";
export { composePluginMiddleware, defineComponent, definePlugin, defineSchemaExtension, installPlugins, mergeSchemaExtension } from "./plugin";
export type { DefinePresenceOptions, PresenceComponent, PresenceFunctions, PresenceMember } from "./presence";
export { definePresence, PRESENCE_DEFAULT_TTL_MS, PRESENCE_TABLE, presenceExtension } from "./presence";
export { PROCEDURE_META, procedureMeta, UNLOADED_META } from "./procedure-meta";
export type { ProtectPublicOptions } from "./protect-public";
export { protectPublic } from "./protect-public";
export type { ReactorHandler, ReactorOutcome, ReactorSelect, RegisteredReactor } from "./reactors";
export { onQueryChange } from "./reactors";
export type {
    AccessExplanation,
    AccessIdentity,
    DefinePolicyInput,
    ExplainAccessInput,
    ExplainProcedureAccessInput,
    ExplainSchema,
    Permission,
    Policy,
    PolicyContext,
    PolicyDecision,
    PolicyDecisionOf,
    PolicyEvaluation,
    PolicyOperation,
    ProcedureAccessExplanation,
    RlsContextIn,
    RlsOptions,
    RlsProcedure,
    RlsReadRegistry,
    RlsStep,
    Role,
    ShapeGuardDeclaration,
    ShapeReadWhereRequest,
    TypedDefinePolicyInput,
    TypedForbid,
    TypedForbidInput,
    WhereInput,
} from "./rls/index";
export {
    allowAll,
    assertShapesDeclareReadPolicies,
    buildRlsReadRegistry,
    composeShapeReadWhere,
    createPolicyDsl,
    definePermission,
    definePolicies,
    definePolicy,
    defineRole,
    deny,
    explainAccess,
    explainProcedureAccess,
    forbid,
    isDeny,
    rls,
    toWhereInput,
} from "./rls/index";
export type { DefineRoomOptions, RegisteredRoom, RoomJoinHandler, RoomLeaveHandler, RoomMessageHandler, RoomMessageOf, RoomSocket } from "./room";
export { defineRoom } from "./room";
export type {
    AggregateIndexOptions,
    ExtendableSchema,
    IndexFieldsByTable,
    InlineAggregateIndexOptions,
    InlineRankIndexOptions,
    ManyRelation,
    OneRelation,
    RankIndexOptions,
    RelationBuilder,
    SchemaColumns,
    TableBuilder,
    VectorIndexOptions,
    VectorizeOptions,
} from "./schema";
export { defineAggregateIndex, defineRankIndex, defineSchema, defineTable, defineVectorIndex, indexFieldsFromSchema } from "./schema";
export type { ServiceBindingSpec, ServiceCaller, ServiceFetcher, ServiceIdentityContext, ServiceIdentitySpec, ServiceRpc } from "./services";
export { createServices } from "./services";
export type { RegisteredShape, ShapeDefinition } from "./shapes";
export { defineShape } from "./shapes";
export type {
    DefineWebSocketOptions,
    RegisteredWebSocket,
    WebSocketCloseHandler,
    WebSocketHandle,
    WebSocketMessageHandler,
    WebSocketOpenHandler,
} from "./socket";
export { defineWebSocket } from "./socket";
export type { DefineStorageRuleInput, StorageOperation, StorageRule, StorageRuleContext, StorageRuleDecision, StorageRulesOptions } from "./storage/index";
export { defineStorageRule, defineStorageRules, storageRules } from "./storage/index";
export type {
    ActionCtx,
    AggregateIndexDefinition,
    AggregateOp,
    ArgsValidator,
    AuthState,
    CachePurge,
    CachePurgeOptions,
    DatabaseReader,
    DatabaseWriter,
    DurableObjectJurisdiction,
    DurableStreamOptions,
    ExposeConfig,
    FunctionKind,
    FunctionVisibility,
    GeoBoundingBox,
    GeoFilterBuilder,
    GeoIndexDefinition,
    GeoPointInput,
    GlobalSearchTableReader,
    GlobalTableReader,
    IndexDefinition,
    IndexRangeBuilder,
    InferArgs,
    InferArgsInput,
    LifecycleEvent,
    LifecycleEventKind,
    LogFields,
    LunoraLogger,
    LunoraLogMethod,
    LunoraMetrics,
    LunoraTracer,
    LunoraWideEvent,
    MutationCtx,
    MutationStorage,
    OnDeleteAction,
    PaginationOptions,
    PaginationResult,
    PatchIfResult,
    QueryCtx,
    RankIndexDefinition,
    RankSortKey,
    ReadOnlyStorage,
    RegisteredAction,
    RegisteredFunction,
    RegisteredInternalAction,
    RegisteredInternalMutation,
    RegisteredInternalQuery,
    RegisteredInternalStream,
    RegisteredLifecycleHook,
    RegisteredMutation,
    RegisteredQuery,
    RegisteredStream,
    RelatedDirection,
    RelatedNode,
    RelatedOptions,
    RelatedPage,
    RelatedStart,
    RelatedStartReference,
    RelationDefinition,
    RelationThrough,
    RestCacheConfig,
    RetryPolicy,
    RunQueryOptions,
    ScheduledFunctionDoc,
    ScheduledJob,
    ScheduledJobState,
    ScheduledJobView,
    Scheduler,
    ScheduleRunOptions,
    Schema,
    SearchFilterBuilder,
    SearchIndexDefinition,
    ShardInitEvent,
    ShardMode,
    SpanContextIds,
    SpanEvaluation,
    SpanHandle,
    SpanIdentity,
    SpanKind,
    SpanLink,
    SpanOptions,
    Storage,
    StorageListOptions,
    StorageListResult,
    StorageMetadata,
    StorageMultipartUpload,
    StorageMultipartUploadOptions,
    StorageObjectBody,
    StorageObjectHead,
    StorageRange,
    StorageUploadBody,
    StorageUploadedPart,
    StorageUploadOptions,
    StorageUploadResult,
    SystemDatabaseReader,
    SystemDoc,
    SystemQuery,
    SystemTableName,
    TableDefinition,
    TableReader,
    TableVectorIndex,
    TriggerAggregateOptions,
    TriggerBuilder,
    TriggerCtx,
    TriggerDatabase,
    TriggerDefinition,
    TriggerDeleteEvent,
    TriggerEvent,
    TriggerGroupByEntry,
    TriggerGroupByOptions,
    TriggerHandler,
    TriggerInsertEvent,
    TriggerOp,
    TriggerQueryArgs,
    TriggerQueryPage,
    TriggerRankOptions,
    TriggerRankPageOptions,
    TriggerRankResult,
    TriggerRow,
    TriggerTiming,
    TriggerUpdateEvent,
    TtlDefinition,
    VectorDeleteResult,
    VectorEmbedder,
    VectorIndexDefinition,
    VectorMatch,
    VectorMatches,
    VectorMetric,
    VectorQueryInput,
    VectorRecord,
    VectorSearch,
    VectorSearchReader,
    VectorUpsertInput,
    WhisperEvent,
    WorkflowCreateOptions,
    WorkflowEventDefinition,
    WorkflowHandle,
    WorkflowInstance,
    WorkflowInstanceEvent,
    WorkflowInstanceStatus,
    Workflows,
    WorkflowStatusResult,
} from "./types";
export type { RegisteredWhisperAuthorizer, WhisperAuthorizeHandler } from "./whisper";
export { onWhisper } from "./whisper";
// `LunoraError` is the ONE canonical error class, owned by `@lunora/errors` and
// re-exported here so handlers can throw it without a second dependency. The
// third argument is `LunoraErrorOptions` (`{ cause, data, status, … }`) — there
// is deliberately no server-local subclass reinterpreting it as `data`.
export type { LunoraErrorCode } from "@lunora/errors";
export { LunoraError } from "@lunora/errors";
// Re-export the code-first cron builder so users declare crons from the main
// package alongside query/mutation/action (it lives in @lunora/scheduler).
export type { CronJob, CronJobsBuilder, CronScheduleKind, DailySchedule, IntervalSchedule, MonthlySchedule, WeeklySchedule } from "@lunora/scheduler";
export { cronJobs } from "@lunora/scheduler";
// The term count `.searchIndex()` enforces, from the module both search engines count with.
export { MAX_SEARCH_TERMS, searchTerms } from "@lunora/shard-engine";
export type { ColumnValidator, GeoPoint, Id, Infer, Validator, ValidatorKind } from "@lunora/values";
export { v } from "@lunora/values";
export { ValidationError } from "@lunora/values";

export const VERSION = "0.0.0";
