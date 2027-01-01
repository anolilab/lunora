export { ADMIN_REVOCATION_DO_NAME, AdminRevocationDO } from "./admin-revocation-do";
export type { DeliveryAuthorization, DeliveryAuthorizationRequest, DeliveryPermit } from "./delivery-authorization";
export { installDeliveryFence } from "./delivery-authorization";
export type { DurableObjectHandlers, MergedDurableObject, MergedRole, MergedRoles, RoleClass, RoleNamespaceTarget } from "./merge-durable-objects";
export { MERGED_ROLES, mergeDurableObjects, roleNamespace } from "./merge-durable-objects";
// `external-source-cursor` is an internal ingest detail (the durable watermark
// codec + reserved-table helpers), consumed only by `external-source-pull` and its
// own tests — not re-exported, mirroring `external-source-diff`'s module-private
// `projectExternalSourceRow`.
export { serveRelationFanout } from "./relation-fanout";
export type { SessionRecord } from "./session-do";
export { SESSION_DO_TTL_DEFAULT, SessionDO } from "./session-do";
export type {
    DispatchBookmark,
    GuardedRun,
    HibernatableWebSocket,
    LiveStreamDeclaration,
    QueryReadScope,
    RunShardApplyCdcArgs,
    RunShardApplyCdcResult,
    RunShardBulkRowArgs,
    RunShardBulkRowResult,
    RunShardExportArgs,
    RunShardFindRelatedArgs,
    RunShardImportArgs,
    RunShardMigrationArgs,
    RunShardRankBeforeArgs,
    RunShardRankPageArgs,
    RunShardWriteArgs,
    RunShardWriteResult,
    SensitiveScope,
    ShardDOOptions,
    ShardDOState,
    SubscriptionOutcome,
    TelemetrySink,
    TraceRefLike,
    TransactionCaller,
} from "./shard-do";
export { ROOT_DO_SIZE_WARN_BYTES, ROOT_SHARD_NAME, ShardDO, subscriptionListDeltas } from "./shard-do";
export type { ShardRegistryRpc } from "./shard-registry-do";
export { hostedShardRegistry, SHARD_REGISTRY_DO_NAME, ShardRegistryDO } from "./shard-registry-do";
export { createStableIdFactory, createStableRandomFactory } from "./stable-id";
export type { VectorSyncTarget } from "./vector-sync-runner";
// Cloudflare implementations of the `@lunora/platform` host contracts. These
// are what `@lunora/platform-cloudflare` will re-export as the default host.
export { createShardAlarms, createShardDirectory, createShardHost, createShardKvStore, createSocketHost } from "@lunora/platform-cloudflare";
// The Cloudflare composition root: every `@lunora/platform` contract assembled
// from the two lifetimes a Worker has (DO state, worker env).
export type { ShardPlatform, WorkerPlatform, WorkerPlatformOptions } from "@lunora/platform-cloudflare";
export { createShardPlatform, createWorkerPlatform } from "@lunora/platform-cloudflare";
// Every re-export below must have a named consumer (the codegen emitter's
// import builders, or an import site in this repo). Additions require one;
// drive-by re-exports are how 230 unused names got frozen here (plan 286).
export type { ExportRow, ImportShardResult } from "@lunora/shard-engine";
export type { DataMigrationLike, MigrationRunResult } from "@lunora/shard-engine";
export type { KeyRange } from "@lunora/shard-engine";
// Named in the emitted shard's `executeSubscription` / `executeStream` /
// `resolveShape` / `readGlobalShapeRows` / `buildCtx` signatures, so adding a
// member to it is a compile error in every generated app rather than six inline
// copies that silently disagree.
export type { SubscriptionIdentity } from "@lunora/shard-engine";
export type { TransactionHeadroomTracker } from "@lunora/shard-engine";
export type { DatabaseWriterLike, SchemaLike, SqlExec, ValidatorLike, WriteHook } from "@lunora/shard-engine";
export type {
    AdvisorProcedure,
    AdvisoryFinding,
    FlagsResult,
    MaskPoliciesResult,
    QueuesResult,
    RlsPoliciesResult,
    StorageRulesResult,
    StudioFeaturesResult,
    WorkflowsResult,
} from "@lunora/shard-engine";
export type { SystemReaderStorageLike } from "@lunora/shard-engine";
export type { SchedulerLike } from "@lunora/shard-engine";
export type { AggregateIndexDefinitionLike } from "@lunora/shard-engine";
export type { RankIndexDefinitionLike, ShardRankPageResult } from "@lunora/shard-engine";
export type { RelatedPage } from "@lunora/shard-engine";
export type { MutationDelta } from "@lunora/shard-engine";
export type { SearchBackfillProgress, VectorBackfillProgress } from "@lunora/shard-engine";
export { createReadFootprint, defineReaders, guardVectors, markUnvouchableReads, UNVOUCHABLE_DEP } from "@lunora/shard-engine";
export { exportShardRows, importShardRows } from "@lunora/shard-engine";
export { runDataMigration } from "@lunora/shard-engine";
export { buildReprojectionMigration, countLegacyRows, REPROJECTION_MIGRATION_PREFIX, reprojectionMigrationId, reprojectionTables } from "@lunora/shard-engine";
export { isSourceDue, pullExternalSourceIncrementalTick, pullExternalSourceTick } from "@lunora/shard-engine";
export {
    applyCdcChanges,
    backfillSearchIndexes,
    backfillVectorIndexes,
    clearMemoryTables,
    createGlobalDatabaseRouter,
    createShardCtxDb,
    runShardMigrations,
} from "@lunora/shard-engine";
export { assertShapeShardable } from "@lunora/shard-engine";

// Emitter-conditional: the generated shard imports `WhereInput` when the project
// declares shapes and the two source `*Like`s when it declares `.source()` tables
// (`packages/codegen/src/emit/shard.ts`).
export type { ExternalSourceLike, SourceClientLike, WhereInput } from "@lunora/shard-engine";

// Observability is not re-exported: consumers import `@lunora/observability` directly, so its surface never widens
// this one. The reactive engine lives in `@lunora/shard-engine`; only the names codegen emits against are
// re-exported here.
