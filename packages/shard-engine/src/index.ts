/**
 * `@lunora/shard-engine` — host-neutral reactive engine for Lunora.
 *
 * The engine consumes the provider-neutral contracts from `@lunora/platform`
 * (`ShardHost`, `SocketHost`, `ShardDirectory`, `SchedulerHost`) and implements
 * per-shard state, OCC, CDC, reactive subscriptions, and the poke protocol.
 */

export type { RangeOperandType } from "../../../shared/json-field-path";
// Relocated from `@lunora/do`: host-neutral admin/ops, external-source ingest and
// dev catchers — they touch only SQL and the schema, never a Durable Object.
// Exactly the names `@lunora/do` published, so its frozen surface is unchanged.
export type {
    ExportRow,
    ExportShardAdminArgs,
    ExportShardArgs,
    ImportConflictMode,
    ImportError,
    ImportRow,
    ImportShardAdminArgs,
    ImportShardArgs,
    ImportShardResult,
} from "./admin-export-import";
export {
    exportShardRows,
    importShardRows,
    parseExportShardArgs,
    parseImportShardArgs,
    replaceRefusal,
    selectExportTables,
    validateImportRow,
} from "./admin-export-import";
export type { AdminTokenSummary } from "./admin-tokens";
export {
    ADMIN_TOKEN_TABLE,
    adminTokenExists,
    createAdminTokenRecord,
    expireAdminTokenRecord,
    listAdminTokens,
    revokeAdminTokenRecord,
    verifyAdminTokenDigest,
} from "./admin-tokens";
export { AGGREGATE_SQL_FUNCTION, aggregateSqlFunction, matchesStaticWhere, normalizeCountArgument, throwingScheduler } from "./aggregate-sql";
export type { AggregateTally } from "./aggregate-tally";
export { aggregateTableName, coerceAggregateNumber, encodeAggregateKey, foldAggregateTally, readAggregateValue } from "./aggregate-tally";
export { CountRlsUnsupportedError, mergeWhere, planAggregateLookup, selectIndexForAggregate, selectIndexForCount, selectIndexForGroupBy } from "./aggregates";
// Reactive engine core, moved from `@lunora/do` (plan 114 §5.2). The export
// list mirrors what that package's barrel published, so its re-exports keep
// the same public surface.
export type { AuditEntry } from "./audit-log";
export type { AppendAuditEntry } from "./audit-log";
export { appendAuditEntry, AUDIT_LOG_TABLE, ensureAuditTable, readAuditLog } from "./audit-log";
export type {
    CdcChange,
    CdcChangeKey,
    Clock,
    CountArgs,
    CtxDbOptions,
    IdGenerator,
    SearchBackfillProgress,
    SqlCursor,
    SqlExec,
    WriteEvent,
    WriteHook,
} from "./ctx-db";
export {
    applyCdcChanges,
    assertNoExplicitUndefined,
    assertNoMarkerWrite,
    assertStorableRowId,
    assertValidClientId,
    backfillAggregateIndexes,
    backfillRankIndexes,
    backfillSearchIndexes,
    CDC_LOG_TABLE,
    cdcCanVouchFor,
    cdcForkedError,
    cdcSeqLeavingRows,
    cdcTouchesTables,
    cdcTrimmedError,
    compactCdcDocs,
    createShardCtxDb,
    cursorBelowRetainedFloor,
    minCdcReplayableSeq,
    normalizeIdStructurally,
    NotUniqueError,
    readCdcChangeKeys,
    readCdcChanges,
    runShardMigrations,
    stripReservedPatchFields,
    trimCdcChanges,
} from "./ctx-db";
export { backfillSearchIndexesForTable } from "./ctx-db-backfill";
export {
    appendCdcChange,
    bumpCdcEpoch,
    CDC_LOG_TABLE_SEQ_INDEX,
    CDC_META_TABLE,
    migrateCdcLog,
    migrateCdcMeta,
    minCdcSeq,
    readCdcCursor,
    readCdcEpoch,
} from "./ctx-db-cdc";
export type { CdcArchiveScope } from "./ctx-db-cdc-archive";
export { archiveCdcSegment, cdcArchiveRewound, readArchivedCdcChanges, readCdcArchivedThrough, writeCdcArchivedThrough } from "./ctx-db-cdc-archive";
export type { ClientWatermarkRow } from "./ctx-db-client-watermark";
export {
    advanceClientWatermark,
    CLIENT_WATERMARK_TABLE,
    migrateClientWatermark,
    readClientWatermark,
    readClientWatermarkRow,
    touchClientWatermark,
    trimClientWatermark,
} from "./ctx-db-client-watermark";
export { allocateCommitSeq, COMMIT_SEQ_FIELD, COMMIT_SEQ_TABLE, migrateCommitSeq, readCommitSeq } from "./ctx-db-commit-seq";
export { clearCompanionSignatures, CompanionMemo } from "./ctx-db-companion-state";
export type { CompanionSync, CompanionSyncDeps } from "./ctx-db-companions";
export { createCompanionSync } from "./ctx-db-companions";
export {
    deleteGlobalShapeSnapshot,
    deleteGlobalShapeSnapshotsForConnection,
    GLOBAL_SHAPE_SNAPSHOT_TABLE,
    migrateGlobalShapeSnapshot,
    readGlobalShapeSnapshot,
    writeGlobalShapeSnapshot,
} from "./ctx-db-global-shape-snapshot";
export type { IdempotentRecord } from "./ctx-db-idempotency";
export { IDEMPOTENCY_TABLE, migrateIdempotency, readIdempotent, trimIdempotent, writeIdempotent } from "./ctx-db-idempotency";
export { clearMemoryTables, isMemoryTable, memoryTableNames } from "./ctx-db-memory";
export type { RankPageComputation, RankPageDeps } from "./ctx-db-rank-page";
export { computeRankPage, resolveRankSeekTuple } from "./ctx-db-rank-page";
export type { ScheduleOutbox, ScheduleOutboxEntry, ScheduleOutboxEnvelope, ScheduleOutboxRow } from "./ctx-db-schedule-outbox";
export {
    deferScheduleOutbox,
    dropScheduleOutbox,
    forgetScheduleOutbox,
    hasScheduleOutboxEntry,
    migrateScheduleOutbox,
    parkScheduleOutbox,
    probeScheduleOutbox,
    readDueScheduleOutbox,
    readDueScheduleOutboxEntry,
    readScheduleOutbox,
    readScheduleOutboxState,
    recordScheduleOutbox,
    requeueScheduleOutbox,
    SCHEDULE_OUTBOX_TABLE,
    trimScheduleOutbox,
} from "./ctx-db-schedule-outbox";
export { migrateSearchState, readSearchBackfillState, SEARCH_STATE_TABLE, writeSearchBackfillState } from "./ctx-db-search-state";
export type { ShapePokeCursorRow } from "./ctx-db-shape-poke-cursor";
export {
    deleteShapePokeCursor,
    deleteShapePokeCursorsForConnection,
    migrateShapePokeCursor,
    minShapePokeCursor,
    readShapePokeCursor,
    SHAPE_POKE_CURSOR_TABLE,
    writeShapePokeCursor,
    writeShapePokeCursors,
} from "./ctx-db-shape-poke-cursor";
export type { ShapeRow } from "./ctx-db-shapes";
export { selectShapeMembers, selectShapeRows } from "./ctx-db-shapes";
export type { VectorSyncEntry, VectorSyncRecord } from "./ctx-db-vector-sync";
export {
    failVectorSync,
    forgetVectorSync,
    nextVectorSyncAt,
    readDueVectorSync,
    readVectorSync,
    readVectorSyncDocument,
    readVectorSyncQueue,
    recordVectorSync,
    requeueVectorSync,
    startVectorSync,
    VECTOR_SYNC_TABLE,
} from "./ctx-db-vector-sync";
export type {
    DataMigrationDocument,
    DataMigrationLike,
    DataMigrationTransform,
    MigrationDirection,
    MigrationRunResult,
    MigrationStatus,
    MigrationStatusRow,
    RunDataMigrationOptions,
} from "./data-migration";
export { DATA_MIGRATION_STATE_TABLE, readMigrationStatus, runDataMigration } from "./data-migration";
export type { DependencyTracker } from "./dependency-tracker";
export { createDependencyTracker, depKey, SCAN_DEP, tableFromDepKey } from "./dependency-tracker";
export {
    DOC_COLUMN,
    geoTableName,
    isFtsAvailable,
    jsonPath,
    qualifiedJsonPath,
    quoteIdentifier,
    rowToDocument,
    tableColumns,
    tryRowToDocument,
} from "./do-sql";
export type { DurableStreamFailure, DurableStreamRun } from "./durable-stream";
export {
    appendStreamChunk,
    claimStreamRun,
    deleteStreamRun,
    finishStreamRun,
    migrateDurableStreams,
    readStreamChunks,
    readStreamRun,
    trimStreamRuns,
} from "./durable-stream";
export type { DurableAttachDecision, DurableStreamAttach, DurableStreamSink } from "./durable-stream-runner";
export { decideDurableAttach, DurableStreamRunner, MAX_DURABLE_STREAM_BYTES, MAX_DURABLE_STREAM_CHUNKS } from "./durable-stream-runner";
export { envOptionalPositiveInt, envPositiveInt } from "./env-int";
export { encodeFrameErrorData, MAX_ERROR_DATA_BYTES } from "./error-data";
export type { ExternalSourceDiffResult } from "./external-source-diff";
export { diffExternalSource } from "./external-source-diff";
export { liftSourceId, normalizeSourceDocument, normalizeSourceValue } from "./external-source-lift";
export type { IncrementalMaterializeResult, MaterializeResult } from "./external-source-materialize";
export { materializeExternalRows, materializeExternalRowsIncremental, readExternalSourceBaseline, runExternalSourceTick } from "./external-source-materialize";
export type { ExternalSourceLike, SourceClientLike, SourceCursorLike, SourceRefresh } from "./external-source-pull";
export { isSoftDeleted, isSourceDue, pullExternalSourceIncrementalTick, pullExternalSourceTick } from "./external-source-pull";
export { ftsRowidMapName, groupUnmappedRows } from "./fts-rowid-map";
export type { GeoBoundingBox, GeoPoint } from "./geo";
export { boundingBoxCenter, boundingBoxGeohashes, coveringGeohashes, encodeGeohash, GEO_DEFAULT_PRECISION, haversineMeters, pointInBoundingBox } from "./geo";
export type { GlobalDatabaseRouter } from "./global-database";
export { createGlobalDatabaseRouter, DEFAULT_GLOBAL_DATABASE, globalDatabaseOf, holdsGlobalRows } from "./global-database";
export { default as GlobalPollTick } from "./global-poll-tick";
export type { ImportManifest, ImportStepResult, ManifestChange, ManifestTouch, StagedImportRow } from "./import-staging";
export {
    advanceImportManifest,
    assertImportSessionId,
    dropImportManifest,
    dropImportSession,
    IMPORT_MANIFEST_TTL_MS,
    IMPORT_STAGE_TTL_MS,
    markShardImportCommitted,
    readImportManifest,
    readShardImportSession,
    ROOT_IMPORT_OPENER,
    stagedImportIds,
    stagedImportPage,
    stageImportRows,
    sweepImportStaging,
    touchImportManifest,
    touchShardImportSession,
} from "./import-staging";
export type { IndexFieldsByTable, SchemaColumns } from "./index-fields";
export { describeIndexFields, describeSchemaColumns } from "./index-fields";
export type {
    AdvisoriesResult,
    AdvisorProcedure,
    AdvisoryFinding,
    AuditLogResult,
    ColumnMeta,
    DeployInfo,
    FacetColumnOptions,
    FacetColumnResult,
    FacetValue,
    FlagEvaluation,
    FlagsResult,
    FunctionCallStat,
    FunctionStatsResult,
    MaskColumnMetadata,
    MaskPoliciesResult,
    QueueMetadata,
    QueuesResult,
    ReactorMetadata,
    ReactorsResult,
    ReadTablePageOptions,
    RlsPoliciesResult,
    RlsPolicyMetadata,
    RlsRoleMetadata,
    SelectMatchingIdsOptions,
    SettingEntry,
    SettingKind,
    SettingsResult,
    StorageRuleMetadata,
    StorageRulesResult,
    StudioFeaturesResult,
    TableColumnsResult,
    TableIndexesResult,
    TableIndexInfo,
    TableInfo,
    TablePage,
    TablesColumnsResult,
    TablesIndexesResult,
    WorkflowMetadata,
    WorkflowsResult,
} from "./introspect";
export type {
    CreateWorkflowInstanceResult,
    FanoutMetricsResult,
    FanoutPathCounters,
    FanoutTopicStat,
    FilterClause,
    FilterOperator,
    FunctionScanAttribution,
    GlobalPollCounters,
    OrderByClause,
    ShapeProbeCounters,
    StorageReference,
    StorageReferenceResult,
    SubscriptionConnection,
    SubscriptionInfo,
    SubscriptionsResult,
    WorkflowInstanceState,
    WorkflowInstanceStatusResult,
} from "./introspect";
export {
    ADMIN_FUNCTION_PREFIX,
    ADMIN_FUNCTIONS,
    facetColumn,
    FLAGS_FUNCTION_PREFIX,
    isInternalTableName,
    isVacuousFilterClause,
    listTables,
    readTablePage,
    RELATION_FUNCTION_PREFIX,
    selectMatchingIds,
} from "./introspect";
export {
    createFanoutCounters,
    createGlobalPollCounters,
    createShapeProbeCounters,
    DEFAULT_FANOUT_TOPIC_LIMIT,
    findStorageReferences,
    MAX_PAGE_SIZE,
    recordFanoutPass,
    recordGlobalPollPass,
    recordShapeProbePass,
    summarizeFanoutTopics,
    summarizeSubscriptions,
} from "./introspect";
export type { LiveTopicMessage, LiveTopicReplay } from "./live-topic-log";
export { LiveTopicLog } from "./live-topic-log";
export type { CapturedMailRow, RecordMailInput } from "./mail-catcher";
export { clearCapturedMail, ensureMailTable, MAIL_RETENTION, MAIL_TABLE, readCapturedMail, recordCapturedMail } from "./mail-catcher";
export { NotFoundError } from "./not-found-error";
export { runPatchIf } from "./patch-if";
export { assertInsertAllowed, assertPatchAllowed, operatorFields, patchDependsOnRow, readPatchField, resolvePatch } from "./patch-operators";
export type { PitrBookmarkResult, PitrRestoreArgs, PitrRestoreResult, PitrStorage } from "./pitr";
export { armRestore, readBookmark } from "./pitr";
export {
    applySelect,
    buildSeekBeforeWhere,
    buildSeekWhere,
    CURSOR_PREFIX,
    decodeCursor,
    encodeCursor,
    equalityPinnedFields,
    isLiveForCompanion,
    normalizeOrderKeys,
    nullsFirstOf,
    nullsOrderSuffix,
    type OrderKeyConstraints,
    softDeleteScope,
    tiebreakDirectionFor,
    uniqueIndexFields,
} from "./query-args";
// Consumed by `@lunora/do` internals rather than by end users: these were
// module-private inside `@lunora/do` before the relocation, and are published
// here only because the import now crosses a package boundary. They are not
// part of `@lunora/do`'s frozen surface and it does not re-export them.
export type { QueueMessageOutcome, QueueMessageRow, RecordQueueMessageInput } from "./queue-catcher";
export { clearQueueMessages, isLossyBody, QUEUE_TABLE, readQueueMessageById, readQueueMessages, recordQueueMessages } from "./queue-catcher";
export { encodePartitionKey, matchesRankStaticWhere, RANK_TIEBREAK, rankKeyFromDoc, rankTableName, resolveRankPartition, sortColumnName } from "./rank";
export type { CacheEntry, ReactiveCacheOptions } from "./reactive-cache";
export { ReactiveCache, reactiveCacheKey, stableStringify, stableWireKey } from "./reactive-cache";
export type { ReactorDispatchResult, ReactorState, ReactorStats } from "./reactor-state";
export { listReactorStates, migrateReactorState, REACTOR_STATE_TABLE, reactorNeedsRun, readReactorState, writeReactorState } from "./reactor-state";
export type { ReadFootprint } from "./read-footprint";
export { ADMIN_WILDCARD, createReadFootprint, markUnvouchableReads, UNVOUCHABLE_DEP } from "./read-footprint";
export type { IndexKeyEntry, KeyRange } from "./read-write-set";
export { buildIndexRange, indexKeysForRow, keysTouchRanges } from "./read-write-set";
export type { WhereFilter } from "./reader-where-filter";
export { isPushableWhere, planWherePushdown, topLevelConjuncts, whereFilter, whereOfFilter, wherePrefilter } from "./reader-where-filter";
export type { RelationGraphReader } from "./relation-graph";
export { deriveRelationEdges, findRelated, RELATED_DEFAULT_LIMIT, RELATED_DEPTH_DECAY, RELATED_MAX_DEPTH, RELATED_MAX_LIMIT } from "./relation-graph";
export type { RelationExistsMarker, ResolveRelationPredicatesOptions } from "./relation-predicates";
export {
    assertFlatPredicate,
    assertShapeShardable,
    composeReadPredicate,
    containsRelationPredicate,
    DEFAULT_MAX_RELATION_KEYS,
    findManyPage,
    isRelationPredicate,
    resolveRelationPredicates,
} from "./relation-predicates";
export type { KeyedRelationWriteInfo, RelationWriteInfo, RelationWriteMap, ThroughRelationWriteInfo } from "./relation-writes";
export { describeRelationWrites } from "./relation-writes";
export type { ApplyOnDeleteOptions } from "./relations";
export {
    applyInsertDefaults,
    applyOnDelete,
    applySchemaDefaults,
    distinctValues,
    fanOutScalarCounts,
    relationHooks,
    resolveWith,
    runRowValidators,
} from "./relations";
export type {
    LiveRevokeCall,
    LiveSocketControlCall,
    OwnerRelayFrame,
    PromotionState,
    PromotionThresholds,
    RelayAttach,
    RelayDetach,
    RelayedSocket,
    RelayFrame,
    RelayQueryReply,
    RelayQueryRequest,
    RelayQueryResult,
    RelayQueryRun,
    RelayRoomEvent,
    RelayRoomVerdict,
    RelayShapePoke,
    RelayShapeSeed,
    RelayShapeSubscribe,
    RelayShapeUnsubscribe,
    RelayStreamOpen,
} from "./relay";
export { clampPromotionThresholds, DEFAULT_PROMOTION_THRESHOLDS, nextPromotionState, relayCountFor, shapeRoutingKey } from "./relay";
export type { RelayHost, RelayPokeDelivery } from "./relay-hub";
export { createRelayLink, DEFAULT_MAX_RELAYS, OwnerRelay, RelayMember } from "./relay-hub";
export type { RelayedOutcome, RelayedRun } from "./relay-query-batch";
export { RELAY_QUERY_BATCH } from "./relay-query-batch";
export { RelayStreamSocket } from "./relay-stream";
export type { RemoteCommitAnswer, RemoteDataLink, RemoteDataVerdict } from "./remote-data";
export {
    createRemoteDataLink,
    remoteDataPollIntervalMs,
    remoteDataReadOnlyError,
    remoteDataSideEffectError,
    remoteDataUnavailableError,
    remoteDataVerdict,
    remoteWriteRefusedError,
    remoteWriteRetries,
} from "./remote-data";
export type {
    RefusedCalls,
    RemoteWrite,
    RemoteWriteCaptureLike,
    RemoteWriteConflict,
    RemoteWriteHooks,
    RemoteWriteOwnerView,
    RemoteWriteSet,
    StoredUpdate,
} from "./remote-writes";
export {
    applicationRowChanges,
    parseRemoteWriteSet,
    recordRemoteWrites,
    refuseRemoteSideEffects,
    refuseRemoteWrites,
    REMOTE_WRITE_SIDE_EFFECTS,
    remoteWriteConflictError,
    remoteWriteRefusals,
    replayRemoteWrites,
    storedUpdateOf,
    triggerInsertedIdIn,
    validateRemoteWriteSet,
    VECTOR_WRITE_METHODS,
} from "./remote-writes";
export { default as declaredColumnRenames } from "./renames";
export type { ReplicaFollowerHost, ReplicaOwnerHost, ReplicaReadiness, ShardSiblingHost } from "./replica";
export { createReplicaLink, gateReplicaDispatch, handleReplicaControl, serveReplicaFrame } from "./replica";
export {
    buildReprojectionMigration,
    countLegacyRows,
    reprojectableFields,
    REPROJECTION_MIGRATION_PREFIX,
    reprojectionMigrationId,
    reprojectionTables,
} from "./reprojection-backfill";
export { guardWriter, RLS_UNWRAP_SYMBOL, RlsRequiredError } from "./rls-guard";
export { default as runSql } from "./run-sql";
export { readSchemaHistory, readSchemaVersion, recordSchemaVersion, SCHEMA_HISTORY_MAX_VERSIONS } from "./schema-history";
export type {
    AggregateIndexDefinitionLike,
    AggregateOp,
    AggregateOptions,
    AggregateResult,
    BroadcastDelta,
    CascadeVerifier,
    ColumnMetaLike,
    CrossShardCountArgs,
    CrossShardReadArgs,
    DatabaseWriterLike,
    DeleteOptions,
    DeleteVerifier,
    FanOutBudget,
    GeoFilterBuilderLike,
    GeoIndexDefinitionLike,
    GeoScoredDocument,
    GroupByEntry,
    GroupByOptions,
    GuardableSchema,
    IndexDefinitionLike,
    IndexRangeBuilderLike,
    InsertVerifier,
    NestedWith,
    NullPlacement,
    OnDeleteActionLike,
    OrderByInput,
    OrderKey,
    PaginationOptions,
    PatchVerifier,
    PatchWriteOptions,
    QueryArgs,
    QueryPage,
    QueryPlan,
    RankBeforeOptions,
    RankBeforeResult,
    RankDirection,
    RankIndexDefinitionLike,
    RankOptions,
    RankPage,
    RankPageOptions,
    RankPageRow,
    RankPageRowKey,
    RankResult,
    RankSortKeyLike,
    ReadHook,
    RelatedDirection,
    RelatedNode,
    RelatedOptions,
    RelatedPage,
    RelatedStart,
    RelatedStartReference,
    RelationDefinitionLike,
    RelationEdge,
    ReplaceOptions,
    ResolveWithOptions,
    ResolveWithResult,
    RestrictableQueryOptions,
    RowWriteDetail,
    SchedulableWorkflowReferenceLike,
    SchedulerLike,
    SchemaLike,
    ScoredDocument,
    SearchFilterBuilderLike,
    SearchIndexDefinitionLike,
    SearchScoredDocument,
    ServerDefaultContextLike,
    ShardRankPageResult,
    SortDirection,
    TableDefinitionLike,
    TableReaderLike,
    TriggerContextLike,
    TriggerDefinitionLike,
    TriggerEventLike,
    TriggerOpLike,
    TriggerTimingLike,
    ValidatorLike,
    WithInput,
} from "./schema-types";
export { serializeSqlValue } from "./serialize-sql";
export { buildSettings, isDevEnvironment, readDeployInfo } from "./settings";
export type { CheckpointSubject } from "./shape-checkpoint";
export { deriveShapeCheckpointKey, shapeCheckpointScope, signCheckpointFor, verifyCheckpointFor } from "./shape-checkpoint";
export { buildShapeDiff, ShapeDiffUnresolvableError } from "./shape-diff";
export { createShapeDiffCache, globalShapeReadKey, ShapeDiffCache } from "./shape-diff-cache";
export type { PokeFrameMeta, ShapePokePart, ShapeRowOp } from "./shape-global-diff";
export { buildPokeFrames, diffGlobalMembership, encodeRowsPatch, projectColumns } from "./shape-global-diff";
export type { ShardRunnerOptions } from "./shard-runner";
export { ShardRunner } from "./shard-runner";
export { stubByName } from "./sibling-channel";
export { RELAY_SIGNATURE_HEADER, siblingSecretOf, signSiblingBody, verifySiblingBody } from "./sibling-channel";
export { runSocketPool } from "./socket-pool";
export type { SqlConsoleResult } from "./sql-console";
export type { SqlLintResult } from "./sql-console";
export { assertReadonly, MAX_SQL_ROWS, runReadonlySql } from "./sql-console";
export { lintReadonlySql } from "./sql-console";
export type { RenderedSql, SqlEngine } from "./sql-engine";
export { WORKERD_SQLITE_LIMITS } from "./sql-engine";
// The canonical order-preserving bigint and float64 codecs. `@lunora/sql-store`
// builds and reverses the same keys for the `.global()` plane and the two are
// compared by a parity test, so there must be exactly one encoder and one
// decoder of each.
export { BIGINT_KEY_DIGITS, bigintSqlKey, decodeBigintSqlKey, decodeFloat64SqlKey, float64SqlKey } from "./sql-projection"; // secret-scanner:allow -- export list of codec names, not a credential
export {
    awaitStreamDelivery,
    awaitWsDrain,
    DELTA_PLACEHOLDER_TABLE,
    deltaTableFor,
    subscriptionFrames,
    subscriptionListDeltas,
    trySendFrame,
} from "./subscription-delivery";
export type { ChangedKeys, SubscriptionReadFootprint } from "./subscription-range-gate";
export { mergeChangedKeys, recordChangedKeys, writeTouchesMemo } from "./subscription-range-gate";
export type {
    ScheduledFunctionDoc,
    SystemDatabaseReader,
    SystemDoc,
    SystemQuery,
    SystemReaderOptions,
    SystemReaderSchedulerLike,
    SystemReaderStorageLike,
    SystemTableName,
} from "./system-reader";
export type { StorageMetadata } from "./system-reader";
export { createSystemReader } from "./system-reader";
export type { ConflictKind } from "./transaction";
export type { TransactionSqlLike } from "./transaction";
export { ConflictError } from "./transaction";
export type { TransactionHeadroom, TransactionLimitKind, TransactionLimits, TransactionLimitWarning } from "./transaction-headroom";
export { DEFAULT_TRANSACTION_LIMITS, TransactionHeadroomTracker } from "./transaction-headroom";
export type { RunTriggersOptions } from "./triggers";
export { hasTrigger, runTriggers } from "./triggers";
export type { TtlSweepCursor, TtlSweepSpec } from "./ttl-sweep";
export { isTtlExpired, nextTtlExpiry, selectExpiredIds } from "./ttl-sweep";
export type {
    LifecycleDispatchInfo,
    LifecycleEvent,
    MutationDelta,
    ResolvedShape,
    RpcRequest,
    ShapeSubscriptionQuery,
    ShardSocketLike,
    SocketAttachment,
    SubscriptionEnvelope,
    SubscriptionIdentity,
    SubscriptionQuery,
} from "./types";
export { nullMeansAbsent, removeUnsetColumns, unsetOnNullColumns } from "./unset-columns";
export type { VectorBackfillProgress } from "./vector-backfill";
export { backfillVectorIndexes, VECTOR_BACKFILL_MAX_PAGES } from "./vector-backfill";
export type { ScopableVectors, VectorSourceSchema } from "./vectors-scope";
export { guardVectors, scopeVectors } from "./vectors-scope";
export type { FieldOperators, WhereInput } from "./where-types";
export { RELATION_EXISTS_KEY } from "./where-types";
// The analyzer the `.searchIndex()` term limit counts with, for app code to stay under it (`@lunora/server` re-exports it).
export type { SearchLanguage } from "@lunora/search-core";
// eslint-disable-next-line import/no-extraneous-dependencies -- @lunora/search-core is a devDependency on purpose: packem inlines it into this bundle, so it is not a published runtime dep
export { MAX_SEARCH_TERMS, searchTerms } from "@lunora/search-core";
