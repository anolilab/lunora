import { LunoraError } from "@lunora/errors";
import { decodeWire, encodeWire, needsWireEncoding, WIRE_TAG } from "@lunora/wire";
// Aliased: this module already uses `sql` for the workerd `SqlExec`, so the drizzle tag is `dsql`.
import { sql as dsql } from "drizzle-orm";

import { isInternalTableName } from "../../../shared/internal-table-name";
import { jsonPathSegment } from "../../../shared/json-path-segment";
import { quoteIdentifier } from "../../../shared/quote-identifier";
import type { AuditEntry } from "./audit-log";
import type { SqlExec } from "./ctx-db";
import { DOC_ORIGINALS_KEY } from "./do-sql";
import { renderSql, sqliteInList } from "./drizzle";
import type { SortDirection } from "./schema-types";
import { serializeSqlValue } from "./serialize-sql";
import { decodeBigintSqlKey } from "./sql-projection";

/**
 * Reserved `functionPath` prefix for admin introspection RPCs. These travel
 * over the same `/_lunora/rpc` → shard `/rpc` path as ordinary functions, but
 * `ShardDO` intercepts them before user dispatch and serves them from the
 * helpers below. The `__lunora_` namespace is reserved (it also backs the FTS
 * capability probe), so a real generated `<file>:<function>` can never collide.
 */
const ADMIN_FUNCTION_PREFIX = "__lunora_admin__:";

/**
 * Reserved `functionPath` prefix for cross-shard relation reads. Backs reverse
 * cross-backend relations: a `.global()` (D1) parent loading a shard-local
 * child whose rows span every shard. Like {@link ADMIN_FUNCTION_PREFIX} these
 * travel the `/_lunora/rpc` → shard `/rpc` path and are intercepted before user
 * dispatch — but they are NOT admin-token-gated. Instead they run under the
 * forwarded caller identity and are reachable ONLY via the Query Coordinator's
 * fan-out (the worker refuses the prefix on a single-shard envelope), so a
 * direct client RPC can never reach them. `:read` returns the bare child-row
 * array, `:count` a bare number, so the coordinator's `concat`/`sum` merge
 * composes the per-shard results.
 */
const RELATION_FUNCTION_PREFIX = "__lunora_relation__:";

/**
 * Reserved `functionPath` prefix for live feature-flag reads. The React client's
 * `useFlag`/`useFlags` subscribe to `__lunora_flags__:eval` over the same WS
 * channel as a user query; `ShardDO` intercepts it before user dispatch and
 * serves it from the codegen-overridden flag-subscription read hook, which
 * evaluates the flag through the app's OpenFeature provider under the socket's
 * verified identity — the wire args carry the key, its kind and the fallback,
 * never a client-supplied targeting context. Like the other reserved prefixes it
 * is NOT admin-gated (a flag read is public, evaluated for the socket's own
 * identity and restricted to the keys in `defineFlags({ clientKeys })`), and
 * the `__lunora_` namespace is reserved so a real `<file>:<function>` can't
 * collide. Re-evaluated on every write-flush so values stay live within a
 * session (provider-side flips with no intervening write surface on reconnect).
 */
const FLAGS_FUNCTION_PREFIX = "__lunora_flags__:";

/**
 * Fully-qualified reserved paths the data browser invokes. The
 * `__lunora_admin__:` prefix is spelled out inline rather than interpolated so
 * the values stay emittable under `--isolatedDeclarations`.
 */
const ADMIN_FUNCTIONS = {
    applyCdc: "__lunora_admin__:applyCdc",
    aiAvailable: "__lunora_admin__:aiAvailable",
    aiChartConfig: "__lunora_admin__:aiChartConfig",
    aiCronExpression: "__lunora_admin__:aiCronExpression",
    aiGenerateSql: "__lunora_admin__:aiGenerateSql",
    aiNameQuery: "__lunora_admin__:aiNameQuery",
    aiTableFilter: "__lunora_admin__:aiTableFilter",
    assignIssue: "__lunora_admin__:assignIssue",
    backfillSearch: "__lunora_admin__:backfillSearch",
    backfillVectors: "__lunora_admin__:backfillVectors",
    backRelationCounts: "__lunora_admin__:backRelationCounts",
    cdcSync: "__lunora_admin__:cdcSync",
    clearCapturedMail: "__lunora_admin__:clearCapturedMail",
    clearQueueMessages: "__lunora_admin__:clearQueueMessages",
    clearTable: "__lunora_admin__:clearTable",
    commitRemoteWrites: "__lunora_admin__:commitRemoteWrites",
    createAdminToken: "__lunora_admin__:createAdminToken",
    createWorkflowInstance: "__lunora_admin__:createWorkflowInstance",
    deleteRows: "__lunora_admin__:deleteRows",
    describeTable: "__lunora_admin__:describeTable",
    describeTables: "__lunora_admin__:describeTables",
    dropOutboxEntry: "__lunora_admin__:dropOutboxEntry",
    expireAdminToken: "__lunora_admin__:expireAdminToken",
    explainAccess: "__lunora_admin__:explainAccess",
    explainIssue: "__lunora_admin__:explainIssue",
    exportShard: "__lunora_admin__:exportShard",
    facetColumn: "__lunora_admin__:facetColumn",
    findRelated: "__lunora_admin__:findRelated",
    getAdvisories: "__lunora_admin__:getAdvisories",
    getAlerts: "__lunora_admin__:getAlerts",
    getAuditLog: "__lunora_admin__:getAuditLog",
    getAuthMetrics: "__lunora_admin__:getAuthMetrics",
    getCapturedMail: "__lunora_admin__:getCapturedMail",
    getFanoutMetrics: "__lunora_admin__:getFanoutMetrics",
    getFunctionStats: "__lunora_admin__:getFunctionStats",
    getIssues: "__lunora_admin__:getIssues",
    getMetricHistory: "__lunora_admin__:getMetricHistory",
    getMetricSeries: "__lunora_admin__:getMetricSeries",
    getScheduleOutbox: "__lunora_admin__:getScheduleOutbox",
    listSubscriptions: "__lunora_admin__:listSubscriptions",
    listTableIndexes: "__lunora_admin__:listTableIndexes",
    listTablesIndexes: "__lunora_admin__:listTablesIndexes",
    getLogs: "__lunora_admin__:getLogs",
    getMetrics: "__lunora_admin__:getMetrics",
    getPitrBookmark: "__lunora_admin__:getPitrBookmark",
    getQueryInsights: "__lunora_admin__:getQueryInsights",
    getQueueMessages: "__lunora_admin__:getQueueMessages",
    getRequestLog: "__lunora_admin__:getRequestLog",
    getSecurityAudit: "__lunora_admin__:getSecurityAudit",
    getSettings: "__lunora_admin__:getSettings",
    getTraces: "__lunora_admin__:getTraces",
    getVectorSyncQueue: "__lunora_admin__:getVectorSyncQueue",
    // eslint-disable-next-line no-secrets/no-secrets -- reserved admin RPC path constant, not a credential
    getWorkflowInstanceStatus: "__lunora_admin__:getWorkflowInstanceStatus",
    ignoreIssue: "__lunora_admin__:ignoreIssue",
    importAbort: "__lunora_admin__:importAbort",
    importCommit: "__lunora_admin__:importCommit",
    importManifest: "__lunora_admin__:importManifest",
    importShard: "__lunora_admin__:importShard",
    importStage: "__lunora_admin__:importStage",
    importStagedRows: "__lunora_admin__:importStagedRows",
    listAdminTokens: "__lunora_admin__:listAdminTokens",
    listFlags: "__lunora_admin__:listFlags",
    listReactors: "__lunora_admin__:listReactors",
    listQueues: "__lunora_admin__:listQueues",
    lintSql: "__lunora_admin__:lintSql",
    listTables: "__lunora_admin__:listTables",
    listWorkflows: "__lunora_admin__:listWorkflows",
    maskPolicies: "__lunora_admin__:maskPolicies",
    migrationStatus: "__lunora_admin__:migrationStatus",
    patchRows: "__lunora_admin__:patchRows",
    pitrRestore: "__lunora_admin__:pitrRestore",
    rankBefore: "__lunora_admin__:rankBefore",
    rankPage: "__lunora_admin__:rankPage",
    readTablePage: "__lunora_admin__:readTablePage",
    rebuildCompanions: "__lunora_admin__:rebuildCompanions",
    recordAuthEvent: "__lunora_admin__:recordAuthEvent",
    recordContainerEvent: "__lunora_admin__:recordContainerEvent",
    recordImportAudit: "__lunora_admin__:recordImportAudit",
    recordMail: "__lunora_admin__:recordMail",
    recordQueueMessage: "__lunora_admin__:recordQueueMessage",
    releaseShardRegistration: "__lunora_admin__:releaseShardRegistration",
    replayQueueMessage: "__lunora_admin__:replayQueueMessage",
    replicaFrame: "__lunora_admin__:replicaFrame",
    requeueParkedAlerts: "__lunora_admin__:requeueParkedAlerts",
    retryOutboxEntry: "__lunora_admin__:retryOutboxEntry",
    retryVectorSync: "__lunora_admin__:retryVectorSync",
    resolveIssue: "__lunora_admin__:resolveIssue",
    revokeAdminToken: "__lunora_admin__:revokeAdminToken",
    rlsPolicies: "__lunora_admin__:rlsPolicies",
    schemaHistory: "__lunora_admin__:schemaHistory",
    schemaVersion: "__lunora_admin__:schemaVersion",
    runAs: "__lunora_admin__:runAs",
    runInternal: "__lunora_admin__:runInternal",
    runMigration: "__lunora_admin__:runMigration",
    runSql: "__lunora_admin__:runSql",
    sendQueueMessage: "__lunora_admin__:sendQueueMessage",
    sendTestMail: "__lunora_admin__:sendTestMail",
    sendWorkflowEvent: "__lunora_admin__:sendWorkflowEvent",
    setAlertState: "__lunora_admin__:setAlertState",
    setIssueSeverity: "__lunora_admin__:setIssueSeverity",
    storageOrphans: "__lunora_admin__:storageOrphans",
    storageReferences: "__lunora_admin__:storageReferences",
    storageRules: "__lunora_admin__:storageRules",
    studioFeatures: "__lunora_admin__:studioFeatures",
    verifyAdminToken: "__lunora_admin__:verifyAdminToken",
    writeRow: "__lunora_admin__:writeRow",
} as const;

/** A user table plus its current row count. */
interface TableInfo {
    name: string;
    rowCount: number;
}

/** Payload of a `__lunora_admin__:getAuditLog` call: the recorded entries, newest first. */
interface AuditLogResult {
    entries: AuditEntry[];
}

/**
 * One live subscription tracked on a shard's WebSocket, as surfaced by
 * `__lunora_admin__:listSubscriptions`. Mirrors the persisted `SubscriptionQuery`
 * attachment shape: `functionPath` is the `<file>:<function>` query re-run on a
 * matching write (absent on legacy delta-only subscriptions), `table` is the
 * table the raw-delta fan-out matches against, and `args` are the query args.
 */
interface SubscriptionInfo {
    args?: Record<string, unknown>;
    functionPath?: string;
    table?: string;
}

/**
 * One connected WebSocket on the shard and the subscriptions it tracks. `id` is
 * the socket's index in `getWebSockets()` order (a stable label within a single
 * read, not a durable identifier), `admin` is `true` when the socket upgraded
 * with the admin token, and `subscriptions` enumerates its live subscriptions.
 */
interface SubscriptionConnection {
    admin: boolean;
    id: number;
    subscriptions: SubscriptionInfo[];
}

/**
 * Payload of a `__lunora_admin__:listSubscriptions` call: a read-only snapshot of
 * every connected socket and its subscriptions, plus aggregate counts. Derived
 * live from `getWebSockets()` + each socket's attachment — nothing durable.
 */
interface SubscriptionsResult {
    connections: SubscriptionConnection[];
    totalConnections: number;
    totalSubscriptions: number;
}

/**
 * One full-scan attribution entry on a {@link FunctionCallStat}: how many times
 * the function full-scanned `table` (a read with no index / point lookup). This
 * is the causal evidence behind the Insights "missing index" / "full scan"
 * signal — it pins a slow function to the specific table it scanned, so the
 * studio can say "`feed:list` is slow BECAUSE it full-scanned `posts`" and
 * deep-link to add the index.
 */
interface FunctionScanAttribution {
    /** Total full-scans of `table` attributed to this function. */
    scans: number;
    /** The full-scanned table name. */
    table: string;
}

/**
 * Per-function execution counters served by `__lunora_admin__:getFunctionStats`,
 * one entry per `<file>:<function>` path dispatched since this DO instance woke.
 * Like `getMetrics`'s counters these are in-memory and reset on
 * hibernation/restart — a "since this instance woke" readout, not a durable
 * time series. Durations are wall-clock milliseconds of the handler call itself
 * (before the subscription write-flush), so `totalDurationMs / calls` is the
 * mean and `maxDurationMs` the slowest single call.
 *
 * `scans` and `scannedTables` carry the causal full-scan attribution (added by
 * PLAN3 1.2). They're additive: older consumers ignore them, and a worker that
 * predates the feature simply reports `scans: 0` / `scannedTables: []`.
 */
interface FunctionCallStat {
    /** Total dispatches, successful or failed. */
    calls: number;

    /**
     * Subset of `calls` that failed on an optimistic-concurrency (OCC) write
     * conflict — the true write-contention signal (a CAS that lost to a
     * concurrent commit). A conflicted dispatch also counts in `errors`, so
     * `conflicts` never exceeds `errors`. `0` on a function that never contended
     * or a worker predating the feed.
     */
    conflicts: number;
    /** Subset of `calls` that threw. */
    errors: number;
    /** Epoch-ms of the most recent dispatch. */
    lastCalledAt: number;
    /** Epoch-ms of the most recent failure, or `null` if none has thrown. */
    lastErrorAt: null | number;
    /** Message of the most recent failure, or `null` if none has thrown. */
    lastErrorMessage: null | string;
    /** Slowest single dispatch, in milliseconds. */
    maxDurationMs: number;
    /** The `<file>:<function>` identifier, e.g. `messages:list`. */
    path: string;

    /**
     * Per-table full-scan attribution, busiest scan first — the causal evidence
     * for the "missing index" insight. Empty when the function never
     * full-scanned a table (the indexed case) or on a worker predating 1.2.
     */
    scannedTables: FunctionScanAttribution[];
    /** Total full-table scans across every dispatch (sum of `scannedTables[].scans`). */
    scans: number;
    /** Summed handler wall-clock across every dispatch; divide by `calls` for the mean. */
    totalDurationMs: number;
}

/**
 * One declared index on a table, flattened across lunora's index kinds for the
 * schema viewer. `fields` is the indexed columns (a secondary index's columns,
 * a rank index's sort fields, a search index's text + filter fields, or a vector
 * index's source field). `unique` is set only for unique secondary indexes.
 * Sourced from the schema (the codegen subclass overrides the base hook), since
 * the physical SQLite indexes are `json_extract` expressions with no field names.
 */
interface TableIndexInfo {
    fields: string[];
    name: string;
    type: "geo" | "index" | "rank" | "search" | "vector";
    unique?: boolean;
}

/** Payload of a `__lunora_admin__:listTableIndexes` call: every declared index on the table. */
interface TableIndexesResult {
    indexes: TableIndexInfo[];
}

/**
 * Payload of a `__lunora_admin__:listTablesIndexes` call: declared indexes per
 * requested table, keyed by table name. The batched sibling of
 * {@link TableIndexesResult}, mirroring {@link TablesColumnsResult}'s relation
 * to {@link TableColumnsResult} — one admin RPC for N tables instead of N,
 * since `tableIndexes` is a cheap, synchronous, schema-sourced lookup (no SQL
 * query per table to amortize away).
 */
interface TablesIndexesResult {
    indexesByTable: Record<string, TableIndexInfo[]>;
}

/**
 * One column of a user table, surfaced by `__lunora_admin__:describeTable` for
 * the studio's schema diagram. Schema-sourced (the codegen subclass overrides
 * `tableColumns`) rather than read from SQLite, because lunora stores rows as a
 * `__doc__` JSON blob, so `PRAGMA table_info` carries neither the declared field
 * types nor the PK/FK roles. `type` is the validator IR kind (`string`,
 * `number`, `id`, `array`, …); `ref` names the target table of a `v.id("ref")`
 * foreign key; `pk` marks the runtime-minted `_id` primary key.
 */
interface ColumnMeta {
    /** The typed bucket a `v.storage(bucket)` column's key lives in, when one was named. */
    bucket?: string;
    /** Allowed values of a string-literal union column, when codegen could name them all. */
    enumValues?: string[];
    /** `v.storage(...)` column — the value is an R2 object key. */
    isStorage?: boolean;
    name: string;

    /**
     * The column accepts `null` (`.nullable()`). Distinct from `optional`, which
     * means "may be omitted on INSERT" and is also true of a `.default(...)`
     * column — one of those must not be offered a control that writes `null`.
     */
    nullable?: boolean;

    /**
     * The declared `onDelete` of the relation this foreign key belongs to —
     * what the writer actually does to this row when the referenced parent is
     * deleted. Absent when the column is not an FK, or when the schema declared
     * no action for it. Paired with {@link ColumnMeta.ref}, which names the
     * parent table.
     */
    onDelete?: "cascade" | "restrict" | "set null";
    /** Optional on insert (declared `v.optional(...)` or carrying a default). */
    optional: boolean;
    /** Primary key — the `_id` column. */
    pk?: boolean;
    /** Foreign-key target table for a `v.id("target")` column. */
    ref?: string;
    /** Display type: the validator IR kind. */
    type: string;
}

/** Payload of a `__lunora_admin__:describeTable` call: every column of the table, in schema order. */
interface TableColumnsResult {
    columns: ColumnMeta[];
}

/** Payload of a `__lunora_admin__:describeTables` call: columns per requested table, keyed by table name. */
interface TablesColumnsResult {
    columnsByTable: Record<string, ColumnMeta[]>;
}

/**
 * One static schema advisory, surfaced by `__lunora_admin__:getAdvisories`.
 * Structurally mirrors `@lunora/advisor`'s `Finding` (splinter-shaped) — the
 * codegen subclass emits these from the advisor's output, and the DO serves
 * them without depending on `@lunora/advisor` itself. Kept in lockstep with that
 * `Finding` shape; the generated `LUNORA_ADVISORIES` literal is typed against it.
 */
interface AdvisoryFinding {
    /** Stable id for dedup/dismissal across runs. */
    cacheKey: string;
    /** Concern buckets, e.g. `["PERFORMANCE"]`. */
    categories: string[];
    /** General description of the rule. */
    description: string;
    /** The specific violation message for this occurrence. */
    detail: string;
    /** Who the finding concerns. */
    facing: "EXTERNAL" | "INTERNAL";
    /** Severity. */
    level: "ERROR" | "INFO" | "WARN";
    /** Structured context (table, field, index, …). */
    metadata: Record<string, unknown>;
    /** The lint id that produced it, e.g. `unindexed_foreign_key`. */
    name: string;
    /** How to fix it. */
    remediation: string;
    /** Set when an inline `lunora-advisor-exempt` directive accepts this finding. */
    suppressed?: {
        /** The directive's site, relative to the project root. */
        file: string;
        /** 1-based line of the directive. */
        line: number;
        /** The directive's trimmed reason, required to be non-empty. */
        reason: string;
    };
    /** Short headline. */
    title: string;
}

/** Payload of a `__lunora_admin__:getAdvisories` call: the static schema advisories for this deployment. */
interface AdvisoriesResult {
    advisories: AdvisoryFinding[];
}

/**
 * One declared procedure, written to `_generated/advisor-procedures.json` for the studio's health map.
 *
 * Structurally mirrors `@lunora/advisor`'s `AdvisorProcedureProtection`, for the
 * same reason `AdvisoryFinding` mirrors `Finding`: the DO serves it without
 * depending on the advisor package. `@lunora/codegen` asserts the two are
 * assignable when it emits the list, so a field added there and forgotten here
 * fails codegen's own typecheck rather than the user's. This is the **denominator** the health map
 * needs — findings alone say what is wrong, but only the full procedure list
 * says how much is right, so without it a score cannot be computed at all.
 */
interface AdvisorProcedure {
    /** `true` when the feeder could read the handler body statically (inline, or a same-file identifier it resolved); `false` for a genuinely cross-file handler, in which case the behavioural facts below are absent. */
    analyzableBody?: boolean;
    callsMail?: boolean;
    emitsEvent?: boolean;
    exempt?: boolean;
    exemptReason?: string;
    exportName: string;
    fanOut?: boolean;
    file: string;
    handlesErrors?: boolean;
    hasEmailArg?: boolean;
    kind: "action" | "mutation" | "query";
    reachesOutbound?: boolean;
    runsAiGeneration?: boolean;
    throwsBareError?: boolean;
    unboundedAiGeneration?: boolean;
    usesAuthorize?: boolean;
    usesCaptcha: boolean;
    usesEmailGate: boolean;
    usesInsertManyUnsafe?: boolean;
    usesMask: boolean;
    usesRateLimit: boolean;
    usesRls: boolean;
    visibility: "internal" | "public";
    writesUserTable?: boolean;
}

/**
 * One row-level-security policy entry, surfaced by `__lunora_admin__:rlsPolicies`
 * to the studio's read-only RLS inspector. Mirrors `@lunora/codegen`'s
 * `RlsPolicyIR`: the policy's `table` + `on` operation and the procedure whose
 * `.use(rls(...))` chain declared it. Never the `when` predicate — that's an
 * opaque closure whose logic lives in code, so only its existence is reported.
 * The codegen subclass overrides the `rlsMetadata()` hook with these.
 */
interface RlsPolicyMetadata {
    /** Set for a `forbid(...)` policy, which refuses rows and grants none. */
    effect?: "forbid";
    /** Source file (relative to `lunora/`, without extension) the policy is declared in. */
    file: string;
    /** Operation gated: `read` covers get/query/findMany; the rest are writes. */
    on: "delete" | "insert" | "read" | "update";
    /** Export name of the procedure whose builder chain declared the policy. */
    procedure: string;
    /** Logical table the policy applies to. */
    table: string;
}

/**
 * One RLS role declaration, surfaced by `__lunora_admin__:rlsPolicies`. Mirrors
 * `@lunora/codegen`'s `RlsRoleIR`: the role `name`, optional `description`, and
 * the permission names it grants.
 */
interface RlsRoleMetadata {
    /** Optional human-readable description from `defineRole(name, { description })`. */
    description?: string;
    /** Role label attached to the request identity (e.g. `"admin"`). */
    name: string;
    /** Permission names this role grants. */
    permissions: string[];
}

/** Payload of a `__lunora_admin__:rlsPolicies` call: the schema's policy + role metadata for the RLS inspector. */
interface RlsPoliciesResult {
    policies: RlsPolicyMetadata[];
    roles: RlsRoleMetadata[];
}

/**
 * One masked column entry, surfaced by `__lunora_admin__:maskPolicies` to the
 * studio's data-browser mask preview. Mirrors `@lunora/codegen`'s
 * `MaskColumnMetadataIR`: the `(table, column)` pair plus the declared masking
 * `strategy`. `"custom"` stands in for any non-string `(value, ctx) => …`
 * strategy — its closure is opaque, so the preview renders a fixed sentinel. The
 * codegen subclass overrides the `maskMetadata()` hook with these.
 */
interface MaskColumnMetadata {
    /** Column the mask policy redacts. */
    column: string;
    /** Declared strategy: `"redact"`/`"hash"` string literals, else `"custom"` for a `MaskFn`. */
    strategy: "custom" | "hash" | "redact";
    /** Logical table the masked column belongs to. */
    table: string;
}

/** Payload of a `__lunora_admin__:maskPolicies` call: the schema's masked columns for the studio's data-browser mask preview. */
interface MaskPoliciesResult {
    columns: MaskColumnMetadata[];
}

/**
 * One storage access-rule entry, surfaced by `__lunora_admin__:storageRules` to
 * the studio's read-only access-rules view. Mirrors `@lunora/codegen`'s
 * `StorageRuleIR`: the rule's `bucket` + `on` operation + optional key `prefix`
 * and the procedure whose `.use(storageRules(...))` chain declared it. Never the
 * `when` predicate — only its existence is reported. The codegen subclass
 * overrides the `storageRulesMetadata()` hook with these.
 */
interface StorageRuleMetadata {
    /** Logical bucket the rule applies to. */
    bucket: string;
    /** Source file (relative to `lunora/`, without extension) the rule is declared in. */
    file: string;
    /** Operation gated: `read`/`write`/`delete`/`list`. */
    on: "delete" | "list" | "read" | "write";
    /** Optional key-prefix scope; absent ⇒ the whole bucket. */
    prefix?: string;
    /** Export name of the procedure whose builder chain declared the rule. */
    procedure: string;
}

/** Payload of a `__lunora_admin__:storageRules` call: the schema's storage access rules for the studio's inspector. */
interface StorageRulesResult {
    rules: StorageRuleMetadata[];
}

/**
 * Payload of a `__lunora_admin__:studioFeatures` call: which optional, package-
 * backed features this deployment actually wires up, so the studio can hide nav
 * pages whose backing package isn't enabled. Every flag is statically determined
 * at codegen time by OR-ing code usage (a `lunora/` source imports the package or
 * reads its `ctx.*` helper), the relevant schema signal (storage columns/rules,
 * crons, vector indexes), and the package being a declared project dependency —
 * so a package wired only in the worker entry still shows its page. A `false`
 * flag means the studio omits that page entirely rather than rendering it and
 * surfacing an "unknown table" error. The codegen subclass overrides the
 * `studioFeatures()` hook with these; the default (un-generated) `ShardDO`
 * reports every flag `false`.
 *
 * This shape is the wire contract codegen emits and `@lunora/studio` hand-mirrors
 * (it can't import `@lunora/do`). A key-exhaustiveness drift guard in this
 * package's tests and the studio's fails the build if the two key sets diverge.
 */
interface StudioFeaturesResult {
    /** `@lunora/bindings/analytics` / `ctx.analytics` is used, or it is a declared dependency. */
    analytics: boolean;
    /** `@lunora/auth` is a declared dependency (backs the Users / Sessions / Organizations / Configuration pages). */
    auth: boolean;
    /** `@lunora/container` / `ctx.containers` is used, the app declares containers, or it is a declared dependency. */
    containers: boolean;
    /** `@lunora/flags` / `ctx.flags` is used, or it is a declared dependency. */
    flags: boolean;
    /** `@lunora/bindings/kv` / `ctx.kv` is used, or it is a declared dependency. */
    kv: boolean;
    /** `@lunora/mail` is imported by a `lunora/` source or a declared dependency. */
    mail: boolean;
    /** `@lunora/notify` / `ctx.notify` is used (a `lunora/notify.ts` config counts), or it is a declared dependency. */
    notifications: boolean;

    /**
     * `@lunora/payment` is used (import or `ctx.payments`), or the app declares the store's
     * `subscriptions`/`events` tables that the Payments panel reads. Unlike the other flags this
     * has no declared-dependency arm: the panel queries those tables directly, so a bare dependency
     * (e.g. reusing the package's pure webhook helpers) must not show a page that would then error.
     */
    payments: boolean;

    /**
     * The deploy target this worker was generated for, and the
     * `@lunora/platform` capability keys (`PlatformCapabilities["features"]`)
     * its matrix rates `unsupported`. Studio can be hosted apart from the
     * worker, so this is how it learns the host: it marks a page backed by one
     * of these as unavailable, instead of rendering a panel whose admin ops
     * cannot answer there. Absent when codegen had no matrix for the target (or
     * from an un-generated `ShardDO`), in which case the studio gates on the
     * usage flags alone.
     */
    platform?: { id: string; name: string; unsupported: string[] };

    /** `@lunora/privacy` is a declared dependency. It backs the Privacy requests page, which reads the package's admin API. */
    privacy: boolean;
    /** `@lunora/queue` / `ctx.queues` is used, the app declares queues, or it is a declared dependency. */
    queues: boolean;
    /** `@lunora/scheduler` / `ctx.scheduler` is used, the app declares crons, or it is a declared dependency. */
    scheduler: boolean;
    /** `@lunora/storage` / `ctx.storage` is used, the schema declares storage columns/rules, or it is a declared dependency. */
    storage: boolean;
    /** The schema declares vector indexes, `@lunora/bindings/vectors` / `ctx.vectors` is used, or it is a declared dependency. */
    vectors: boolean;
    /** `@lunora/workflow` / `ctx.workflows` is used, the app declares workflows, or it is a declared dependency. */
    workflows: boolean;
}

/**
 * One feature flag evaluated under a supplied targeting context, surfaced by
 * `__lunora_admin__:listFlags` for the studio's read-only Flags page. The `key`
 * and `type` are statically discovered by `@lunora/codegen` from the app's
 * `ctx.flags.<type>("key", …)` reads; `value`/`reason`/`variant`/`errorCode`
 * come from the live OpenFeature evaluation (the codegen subclass overrides the
 * base `evaluateFlags` hook). `value` is the resolved flag value as JSON.
 */
interface FlagEvaluation {
    /** OpenFeature `errorCode` when the evaluation failed (the value falls back to the default). */
    errorCode?: string;
    /** The discovered flag key (the first argument of a `ctx.flags.<type>(...)` read). */
    key: string;
    /** OpenFeature `reason` for the resolution (`TARGETING_MATCH`, `DEFAULT`, `ERROR`, …). */
    reason?: string;
    /** The flag's value type, derived from which `ctx.flags.<type>` method read it. */
    type: "boolean" | "number" | "object" | "string";
    /** The resolved value (JSON), or the type default when unconfigured / on error. */
    value: unknown;
    /** OpenFeature `variant` identifier when the provider reports one. */
    variant?: string;
}

/**
 * Payload of a `__lunora_admin__:listFlags` call: every statically-discovered
 * flag evaluated under the supplied targeting context. `configured` is `false`
 * when the app wires no `@lunora/flags` provider (the base hook), so the studio
 * can distinguish "no flags configured" from "configured but zero flags read".
 * `clientKeys` is what the public `__lunora_flags__:` channel serves, which can
 * include keys no server code reads, so those have no row in `flags`.
 */
interface FlagsResult {
    /** The keys listed in `defineFlags({ clientKeys })`: any socket, signed in or not, can read these. */
    clientKeys: string[];
    /** `true` when an `@lunora/flags` provider is wired (the codegen override ran). */
    configured: boolean;
    /** Each discovered flag evaluated under the request's targeting context. */
    flags: FlagEvaluation[];
}

/**
 * One `onQueryChange` reactor, surfaced by `__lunora_admin__:listReactors` for
 * the studio's Reactors panel.
 *
 * Joined from two sources on purpose. `path` comes from the generated manifest,
 * so a reactor that has been declared but never dispatched still appears —
 * `state: "idle"` with zero counters, which is a materially different thing from
 * a reactor that runs and is quiet. Everything else comes from `__reactor_state`
 * and is therefore durable across hibernation, unlike the DO's in-memory metrics.
 */
interface ReactorMetadata {
    /**
     * Dispatches that ended in a contained throw. A non-zero count with a recent
     * `lastRanAt` means the reactor is failing every flush and its baseline is
     * deliberately frozen, so it is being retried rather than skipped.
     */
    errors: number;

    /** Redacted message of the most recent contained failure, when there is one. */
    lastError?: string;

    /** Wall-clock millis of the last dispatch, run or suppressed; absent when never dispatched. */
    lastRanAt?: number;

    /** The reactor's registered function path — its stable identity across deploys. */
    path: string;

    /** Dispatches where the digest changed and the app handler ran. */
    runs: number;

    /**
     * `"idle"` — declared, never dispatched. `"active"` — has run at least once.
     * `"failing"` — its most recent dispatch threw.
     */
    state: "active" | "failing" | "idle";

    /**
     * Dispatches where `select` re-ran but the digest matched, so the handler did
     * not. Read against `runs`: a high ratio means writes keep re-evaluating a
     * read they cannot change, and the `select` wants narrowing or an index.
     */
    suppressed: number;

    /**
     * The read footprint learned from the last dispatch — the tables whose writes
     * can wake this reactor. Absent when it has never run, which the engine reads
     * as "touches everything".
     */
    tables?: ReadonlyArray<string>;
}

/** Payload of a `__lunora_admin__:listReactors` call: every declared reactor, sorted by path. */
interface ReactorsResult {
    reactors: ReactorMetadata[];
}

/**
 * One declared Cloudflare Workflow, surfaced by `__lunora_admin__:listWorkflows`
 * for the studio's Workflows page. Statically discovered by `@lunora/codegen`
 * from `lunora/workflows.ts` (the codegen subclass overrides the base hook);
 * workflows are not Durable Objects and carry no runtime state in the shard, so
 * this is pure declaration metadata. `name` is the deployed workflow name,
 * `className` the generated `WorkflowEntrypoint` subclass (its `ctx.exports`
 * key), and `exportName` the `lunora/workflows.ts`
 * export the handle is addressed by (`ctx.workflows.get("exportName")`).
 */
interface WorkflowMetadata {
    className: string;
    exportName: string;
    name: string;
}

/** Payload of a `__lunora_admin__:listWorkflows` call: every declared workflow, sorted by export name. */
interface WorkflowsResult {
    /** The literal types of the app's exported `defineWorkflowEvent`s — the only ones `sendWorkflowEvent` accepts. Absent when none are declared. */
    eventTypes?: string[];
    workflows: WorkflowMetadata[];
}

/**
 * One declared Cloudflare Queue, surfaced by `__lunora_admin__:listQueues` for
 * the studio's Queues page. Statically discovered by `@lunora/codegen` from
 * `lunora/queues.ts` (the codegen subclass overrides the base hook); queues are
 * not Durable Objects and carry no runtime state in the shard, so this is pure
 * declaration metadata. `binding` is the generated `QUEUE_*` producer binding,
 * `name` the deployed `queues.producers[].queue`, `exportName` the
 * `lunora/queues.ts` export (`ctx.queues.<exportName>`), `mode` whether the
 * queue is consumed by a worker (`push`) or polled externally (`pull`), and
 * `deadLetterQueue` the optional DLQ a push consumer dead-letters to.
 */
interface QueueMetadata {
    binding: string;
    deadLetterQueue?: string;
    exportName: string;
    mode: "pull" | "push";
    name: string;
    /** Set for a `defineSubscription` queue: the topic export it consumes. */
    topic?: string;
}

/** Payload of a `__lunora_admin__:listQueues` call: every declared queue, sorted by export name. */
interface QueuesResult {
    queues: QueueMetadata[];
}

/**
 * Lifecycle state of a workflow instance, mirrored from `@lunora/workflow`'s
 * `WorkflowInstanceStatus` so `@lunora/do` carries no dependency on the workflow
 * package. Returned by the getWorkflowInstanceStatus and createWorkflowInstance RPCs.
 */
type WorkflowInstanceState =
    | "complete"
    | "errored"
    | "paused"
    | "queued"
    | "rollingBack"
    | "running"
    | "terminated"
    | "unknown"
    | "waiting"
    | "waitingForPause";

// eslint-disable-next-line no-secrets/no-secrets -- names a reserved admin RPC, a framework constant
/** Payload of a `__lunora_admin__:createWorkflowInstance` call: the freshly created instance id and its initial status. */
interface CreateWorkflowInstanceResult {
    id: string;
    status: WorkflowInstanceState;
}

// eslint-disable-next-line no-secrets/no-secrets -- names a reserved admin RPC, a framework constant
/** Payload of a `__lunora_admin__:getWorkflowInstanceStatus` call: the instance's current status plus output/error when present. */
interface WorkflowInstanceStatusResult {
    error?: { message: string; name: string };
    id: string;
    output?: unknown;
    status: WorkflowInstanceState;
}

/** Payload of a `__lunora_admin__:getFunctionStats` call. */
interface FunctionStatsResult {
    /** One entry per dispatched function path, newest-called first. */
    functions: FunctionCallStat[];
    /** Epoch-ms this instance began collecting (shared with `getMetrics`). */
    sinceMs: number;
}

/**
 * How a deployment binding/var classifies, served by `__lunora_admin__:getSettings`.
 *
 * - `var` — a plain-text Worker var (a non-secret-looking string from `[vars]`).
 * - `secret` — a string whose name/contents look sensitive (token/key/password/…); its value is always masked, never returned raw.
 * - `binding` — a non-string binding object (R2/KV/Durable Object/D1/queue/service/…); only the name and kind surface.
 */
type SettingKind = "binding" | "secret" | "var";

/**
 * One entry in the read-only deployment-settings view. `value` is a masked
 * preview for `var`/`secret` strings (never the raw secret) and `null` for
 * `binding` entries, where only the name and a coarse `bindingType` are known.
 * The Worker `env` is the single source of truth; everything is best-effort and
 * derived from what `env` actually exposes at runtime.
 */
interface SettingEntry {
    /**
     * For `binding` entries, a coarse runtime class derived from the object's
     * shape (`r2`, `kv`, `durable-object`, `d1`, `queue`, `service`, `object`),
     * so the UI can label it. Absent for `var`/`secret` string entries.
     */
    bindingType?: string;
    kind: SettingKind;
    name: string;
    /** Masked preview for string vars/secrets; `null` for non-string bindings. */
    value: null | string;
}

/**
 * Best-effort deploy metadata read from well-known vars in `env`, when present.
 * Every field is optional — Lunora reads what the runtime happens to expose
 * (e.g. a `CF_PAGES_URL`/`WORKER_URL` var, a `CF_VERSION_METADATA` binding) and
 * omits what it can't reach rather than guessing. Infra config is edited in
 * wrangler/Cloudflare, never here.
 */
interface DeployInfo {
    /** Deployment id from the `CF_VERSION_METADATA` binding, when bound. */
    deploymentId?: string;
    /** Cloudflare environment name, from a `CF_ENV`/`ENVIRONMENT`/`WORKER_ENV` var. */
    environment?: string;
    /** Deployment tag from the `CF_VERSION_METADATA` binding, when bound. */
    versionTag?: string;
    /** Public URL of the deployment, from a `CF_PAGES_URL`/`WORKER_URL` var. */
    workerUrl?: string;
}

/** Payload of a `__lunora_admin__:getSettings` call: the masked deployment config. */
interface SettingsResult {
    /** Best-effort deploy metadata; fields absent when not reachable from `env`. */
    deploy: DeployInfo;
    /** Every binding/var in `env`, sorted by name, with string values masked. */
    settings: SettingEntry[];
}

/** A window of rows from one table, plus the column list and total size. */
interface TablePage {
    columns: string[];

    /**
     * Map of column → target table for foreign-key columns (those declared
     * `v.id("target")` in the schema), so a UI can render them as links. Absent
     * when the caller passes no `refs` (the base, schema-free read).
     */
    refs?: Record<string, string>;
    rows: Record<string, unknown>[];

    /**
     * The table's PHYSICAL column names, straight from `PRAGMA table_info` — for
     * a canonical shard table, `id`, `_creationTime`, `__doc__`.
     *
     * `columns` is the DISPLAY list: {@link expandDocumentRows} lifts every
     * `__doc__` field to a top-level column so the browser shows fields rather
     * than one opaque blob. Those lifted names are not columns any SQL statement
     * can name, so a caller that feeds `columns` to something SQL-shaped (an
     * editor's completion list, a lint's column set, an `INSERT` dump) builds
     * statements SQLite rejects — or, on workerd, silently misreads: its SQLite
     * resolves a bare `"status"` that names nothing to the string literal
     * `'status'` instead of raising.
     *
     * So the two lists are reported separately and the caller picks the one that
     * matches its question. `columns` minus this list is exactly the set of
     * `__doc__` fields, which a SQL surface reaches with
     * `json_extract(__doc__, '$.field')`.
     */
    sqlColumns: string[];

    /**
     * Total rows matching the predicate. Absent when the read passed
     * `skipCount: true` (the caller sources the count from a separate,
     * predicate-keyed read instead of recomputing it per page).
     */
    total?: number;
}

/**
 * Declared validator kind per `__doc__` field (`{ amountMinor: "bigint" }`), from
 * the schema. A `v.bigint()` / `v.bytes()` field is stored at `$.field` as a
 * projected sort key rather than as its value, so a filter value has to be bound
 * in that same projected form and a facet value decoded out of it — which only a
 * caller that knows the column's kind can do. Absent (the schema-free base DO) →
 * values bind as they arrive, which is right for every other kind.
 */
type ColumnKinds = Readonly<Record<string, string>>;

/**
 * Comparison a {@link FilterClause} applies. `contains` is a case-insensitive substring test (see {@link containsSql}); `has` tests membership in a JSON array; the rest are direct SQL comparisons.
 */
type FilterOperator = "contains" | "eq" | "gt" | "gte" | "has" | "lt" | "lte" | "ne";

/**
 * One structured column filter — `column`, `operator`, `value` — AND-combined
 * with the substring `search` and every other clause. `column` is a displayed
 * column: a physical/meta column (compared directly) or a `__doc__` JSON field
 * (compared via `json_extract`, with the path bound as a parameter). `path` names
 * a field nested under that `__doc__` field (`{column: "address", path: ["city"]}`
 * addresses `address.city`); it is a list rather than a dotted string because a
 * dotted `column` is a literal flat key. The `value` is always a bound parameter,
 * so no clause can inject SQL.
 */
interface FilterClause {
    column: string;
    operator: FilterOperator;
    /** Field names nested under `column`, outermost first. Only a `__doc__` field has one. */
    path?: string[];
    value?: unknown;
}

/**
 * A server-side sort over one displayed column. `column` resolves the same way a
 * {@link FilterClause}'s does — a physical/meta column orders by its identifier, a
 * `__doc__` field orders by a bound `json_extract` path — so the whole table is
 * ordered before the page is windowed, not just the loaded rows. `direction` is a
 * fixed ASC/DESC keyword, so nothing here can inject SQL.
 */
interface OrderByClause {
    column: string;
    direction: SortDirection;
}

interface ReadTablePageOptions {
    /** Declared kind per doc field, so filter values bind in the stored projection — see {@link ColumnKinds}. */
    columnKinds?: ColumnKinds;

    /**
     * Structured column filters, AND-combined with each other and with `search`.
     * Each clause's value (and any `__doc__` path) is a bound parameter; the
     * column is matched against the table's displayed columns. `total` reflects
     * the filtered count so pagination stays honest.
     */
    filters?: FilterClause[];
    limit?: number;
    offset?: number;

    /**
     * Server-side sort over one displayed column. Applied to the whole filtered
     * table before windowing, so paging through a sorted view stays correct.
     * Omitted → natural (insertion) order.
     */
    orderBy?: OrderByClause;

    /**
     * Foreign-key map (doc field → target table) from the schema, echoed back on
     * the page so a UI can link `v.id("target")` cells. The base read has no
     * schema and passes nothing; the codegen subclass supplies it.
     */
    refs?: Record<string, string>;

    /**
     * Case-insensitive substring filter applied across every column server-side
     * (each column `CAST … AS TEXT LIKE`). When set, `total` reflects the
     * matching-row count so pagination stays correct over the filtered set.
     * Empty/whitespace is treated as no filter.
     */
    search?: string;

    /**
     * Skip the `SELECT COUNT(*)` and return the page with `total` absent. The
     * data browser splits the row count into a separate predicate-keyed read (one
     * that excludes `offset`), so paging never re-counts; the page read passes
     * this to avoid recomputing the same total per offset. Unset → the COUNT runs
     * (today's behavior) and `total` is populated.
     */
    skipCount?: boolean;
    table: string;
}

/**
 * Options for {@link selectMatchingIds} — the id-collection half of the
 * writer-routed bulk delete. Mirrors {@link ReadTablePageOptions}'s predicate
 * args (`filters` + `search`) so "delete matching" removes exactly the rows the
 * data browser previews; `limit` caps the ids returned per batch (clamped to
 * `[1, 500]`) so the delete can never run unbounded.
 */
interface SelectMatchingIdsOptions {
    /**
     * Keyset cursor. Present ⇒ the scan is ordered by primary key and returns only
     * ids strictly greater than this; absent ⇒ an unordered scan, as before. Open a
     * keyset drain with `""`, which sorts below every real id — NOT with `undefined`,
     * which turns the ordering off and makes the returned cursor meaningless.
     */
    after?: string;
    /** Declared kind per doc field, so filter values bind in the stored projection — see {@link ColumnKinds}. */
    columnKinds?: ColumnKinds;
    filters?: FilterClause[];
    limit?: number;
    search?: string;
    table: string;
}

/**
 * Options for {@link facetColumn} — the read-only "what values does this column
 * actually have?" summary. `column` is the displayed column to group by (a
 * physical/meta column or a `__doc__` field), validated against the table's known
 * columns and never interpolated. `filters` + `search` mirror
 * {@link ReadTablePageOptions}'s predicate args so the facet reflects the **active
 * view** (the same rows the data browser is previewing). `limit` caps the number
 * of distinct values returned (clamped); one extra is over-fetched to detect
 * truncation.
 */
interface FacetColumnOptions {
    column: string;
    /** Declared kind per doc field: filter values bind, and facet values decode, through the stored projection — see {@link ColumnKinds}. */
    columnKinds?: ColumnKinds;
    filters?: FilterClause[];
    limit?: number;
    search?: string;
    table: string;
}

/** One distinct value of a faceted column with its row count over the active view. */
interface FacetValue {
    count: number;
    value: unknown;
}

/**
 * Payload of a {@link facetColumn} call: the top-N distinct `values` (each with a
 * `count`) ordered by frequency, plus `truncated` — `true` when more distinct
 * values existed beyond the cap (so the UI can say so rather than imply the list
 * is exhaustive).
 */
interface FacetColumnResult {
    truncated: boolean;
    values: FacetValue[];
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 500;

/** Default cap on the number of distinct values a single facet returns. */
const DEFAULT_FACET_LIMIT = 30;

/** Hard cap on facet values, so a wide column can't return an unbounded group set. */
const MAX_FACET_LIMIT = 200;

/** The physical columns of a canonical Lunora shard table (user fields live in `__doc__`). */
const DOC_COLUMN = "__doc__";

/**
 * JSON-parse a stored `__doc__` blob to a plain object, or `undefined` when the
 * text isn't a JSON object.
 *
 * Parses only — no wire decode here, because `__doc__` is raw storage text and
 * this returns it as-is. {@link expandDocumentRows} is where the format is
 * interpreted, and it is where the decode happens.
 *
 * The admin RPC now wire-encodes every result on the way out (`adminResponse`
 * in `shard-do.ts`), matching what the WS subscription push has always done, so
 * a real `bigint`/`ArrayBuffer` reaching that boundary is encoded exactly once
 * and `LunoraClient`'s `decodeWire(body.result)` turns it back. That was NOT
 * true when this store first shipped — the admin POST was the one result path
 * that skipped `encodeWire`, so anything decoded here reached a bare
 * `JSON.stringify` and threw on a bigint. An earlier version of this comment
 * still described that world and said decoding here was forbidden; it is now the
 * opposite, and passing an ALREADY-tagged value through is the bug (the encoder
 * escapes it a second time and the grid renders the tag).
 * @returns the parsed object, or `undefined` when parsing fails or the result is not a plain object
 */
const safeParseObject = (text: string): Record<string, unknown> | undefined => {
    try {
        const value = JSON.parse(text) as unknown;

        return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
    } catch {
        return undefined;
    }
};

/**
 * Put a row's projected columns back to their real values for display.
 *
 * `encodeDocJson` stores a SORT KEY at `$.field` for `bigint`/bytes — a
 * zero-padded digit string, not the value — and parks the wire-tagged original
 * under the reserved key. The original is the only exact copy, so the grid
 * should show it, but it has to be DECODED first: the admin egress wire-encodes
 * whatever it is handed, and the codec escapes an array whose element 0 is its
 * own sentinel, so passing the tagged form straight through double-wraps it and
 * the grid renders `["$lunora.wire$","bigint","4200"]` instead of `4200n`.
 *
 * The plain-object test mirrors `decodeDocJson`'s: a scalar or array under this
 * name predates the write guard and belongs to the user, so it is left in place
 * as an ordinary field rather than spread across the row.
 * @returns the document's fields with any projected columns restored
 */
const restoreProjectedFields = (documentData: Record<string, unknown>): Record<string, unknown> => {
    const { [DOC_ORIGINALS_KEY]: originals, ...fields } = documentData;

    if (originals === undefined) {
        return fields;
    }

    if (originals === null || typeof originals !== "object" || Array.isArray(originals)) {
        return { [DOC_ORIGINALS_KEY]: originals, ...fields };
    }

    return { ...fields, ...(decodeWire(originals) as Record<string, unknown>) };
};

/**
 * Expand the JSON-blob storage into per-field columns for display. A canonical
 * Lunora shard table physically has `id`, `_creationTime` and a `__doc__` JSON
 * string holding every user field; raw, the data browser would show one opaque
 * blob cell. This parses each row's `__doc__` and lifts its keys to top-level
 * columns (meta columns first, then the page's union of doc keys in first-seen
 * order). Conservative: expands only when EVERY row's `__doc__` parses to an
 * object — otherwise (or for non-doc tables, e.g. the synthetic test fixtures)
 * it returns the rows untouched, so this is fully backward-compatible.
 */
const expandDocumentRows = (columns: string[], rows: Record<string, unknown>[]): { columns: string[]; rows: Record<string, unknown>[] } => {
    if (!columns.includes(DOC_COLUMN)) {
        return { columns, rows };
    }

    const parsed: Record<string, unknown>[] = [];

    for (const row of rows) {
        const raw = row[DOC_COLUMN];
        const documentData = typeof raw === "string" ? safeParseObject(raw) : undefined;

        if (documentData === undefined) {
            // A row whose doc isn't a JSON object — bail on expansion entirely
            // rather than emit a ragged, half-expanded page.
            return { columns, rows };
        }

        const meta = Object.fromEntries(Object.entries(row).filter(([column]) => column !== DOC_COLUMN));

        parsed.push({ ...meta, ...restoreProjectedFields(documentData) });
    }

    const metaColumns = columns.filter((name) => name !== DOC_COLUMN);
    const documentKeys: string[] = [];
    const seen = new Set<string>(metaColumns);

    for (const documentData of parsed) {
        for (const key of Object.keys(documentData)) {
            if (!seen.has(key)) {
                seen.add(key);
                documentKeys.push(key);
            }
        }
    }

    return { columns: [...metaColumns, ...documentKeys], rows: parsed };
};

/**
 * A case-insensitive substring test on `expression`, matching the bound term
 * literally.
 *
 * `instr` rather than `LIKE '%…%'` because Workerd caps
 * `SQLITE_LIMIT_LIKE_PATTERN_LENGTH` at 50 bytes — a data-browser filter or
 * search term longer than ~48 characters fails the whole query with "LIKE or
 * GLOB pattern too complex". It also drops the wildcard escaping the LIKE form
 * needed: the term is compared as text, so a typed `%` is just a `%`.
 */
const containsSql = (expression: string): string => `instr(lower(CAST(${expression} AS TEXT)), lower(?)) > 0`;

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

const countRows = (sql: SqlExec, quotedTable: string): number => {
    const row = sql.exec<{ c: number | bigint }>(`SELECT COUNT(*) AS c FROM ${quotedTable}`).one();

    return Number(row.c);
};

/**
 * List every user table in this shard's SQLite database with its row count,
 * ordered by name. Internal and FTS shadow tables are filtered out.
 */
const listTables = (sql: SqlExec): TableInfo[] => {
    const names = sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").toArray();

    const tables: TableInfo[] = [];

    for (const { name } of names) {
        if (isInternalTableName(name)) {
            continue;
        }

        tables.push({ name, rowCount: countRows(sql, quoteIdentifier(name)) });
    }

    return tables;
};

const tableExists = (sql: SqlExec, table: string): boolean =>
    sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1", table).toArray().length > 0;

/** Reject an internal or unknown table with the data browser's typed 404 before any SQL interpolation. */
const assertUserTable = (sql: SqlExec, table: string): void => {
    if (isInternalTableName(table) || !tableExists(sql, table)) {
        throw new LunoraError("UNKNOWN_TABLE", `unknown table: ${table}`, { status: 404 });
    }
};

/** Physical column names of `quotedTable`, from PRAGMA. */
const physicalColumnNames = (sql: SqlExec, quotedTable: string): string[] =>
    sql
        .exec<{ name: string }>(`PRAGMA table_info(${quotedTable})`)
        .toArray()
        .map((column) => column.name);

/** SQL operator per direct {@link FilterOperator} (`contains` uses {@link containsSql}, `has` uses {@link buildArrayContains}). */
const FILTER_SQL_OPERATOR: Record<Exclude<FilterOperator, "contains" | "has">, string> = { eq: "=", gt: ">", gte: ">=", lt: "<", lte: "<=", ne: "<>" };

/**
 * workerd's ceiling on bound parameters per statement. SQLite raises a bare
 * "too many SQL variables" over it, naming no filter, so the builder refuses
 * first and says which filters to drop.
 */
const MAX_BOUND_PARAMETERS = 100;

/**
 * Refuse a statement that would bind more parameters than workerd accepts.
 * @throws LunoraError `BAD_REQUEST` when `count` exceeds {@link MAX_BOUND_PARAMETERS}
 */
const assertParameterBudget = (table: string, count: number): void => {
    if (count > MAX_BOUND_PARAMETERS) {
        throw new LunoraError(
            "BAD_REQUEST",
            `the query over ${table} binds ${String(count)} parameters, and a statement takes at most ${String(MAX_BOUND_PARAMETERS)} — remove some filters or narrow the search`,
        );
    }
};

/** Coerce a filter value to its comparison text, treating non-primitives as empty (they can't meaningfully substring-match). */
const filterValueText = (value: unknown): string => {
    if (typeof value === "string") {
        return value;
    }

    return typeof value === "number" || typeof value === "boolean" ? String(value) : "";
};

const RANGE_OPERATORS: ReadonlySet<FilterOperator> = new Set<FilterOperator>(["gt", "gte", "lt", "lte"]);

/**
 * Whether `clause` is an unfilled input rather than a condition, so it is
 * dropped instead of compiled.
 *
 * `contains ""` compiled to `instr(x, '') > 0`, which holds for every row where
 * the column is non-NULL — in effect "field present", and for a required field
 * every row. Dropped, it constrains nothing.
 *
 * A range bound of `""` compared under SQLite's cross-type order, where every
 * number sorts below every text: `gt`/`gte ""` matched no number and every text
 * value, `lt`/`lte ""` matched every number and (for `lt`) no text. None of that
 * is what an empty box means. Dropped, it constrains nothing.
 *
 * `eq ""`/`ne ""` are kept: an empty string is a real value to compare against.
 *
 * Only a "delete matching" request carrying nothing but such a clause changes
 * outcome: it used to delete every row the clause happened to match while
 * passing the predicate-required guard; now the admin argument parser drops the
 * clause too, so the guard sees the missing predicate and refuses.
 * @returns `true` when the clause is an empty input the builder drops
 */
const isVacuousFilterClause = (clause: FilterClause): boolean =>
    clause.operator === "contains" ? filterValueText(clause.value) === "" : RANGE_OPERATORS.has(clause.operator) && clause.value === "";

/**
 * The `$`-rooted JSON path of a `__doc__` field, optionally nested under it. Every
 * segment goes through the shared quoter, which escapes `"` and `\` and quotes any
 * label SQLite would misread (one holding a `.`, `[`, `-` or a space), so a segment
 * always addresses the key it names. The path is returned to be bound, never
 * spliced into the SQL. An empty segment is refused: `$.""` is not a key a document
 * can be asked for, and an empty name is always a mistake in the caller.
 * @throws LunoraError `BAD_REQUEST` when a nested segment is empty
 */
const documentJsonPath = (field: string, path: ReadonlyArray<string>): string => {
    if (!path.every((segment) => typeof segment === "string" && segment !== "")) {
        throw new LunoraError("BAD_REQUEST", `nested path under ${field} must name each field with a non-empty string, got ${JSON.stringify(path)}`);
    }

    return `$.${[field, ...path].map((segment) => jsonPathSegment(segment)).join(".")}`;
};

/**
 * Resolve a displayed column (and an optional nested `path` under it) to its SQL
 * expression plus any bound path params — the single home for the injection-safe
 * allowlist + bound-path discipline shared by {@link buildFilterClause} and
 * {@link buildOrderBy}. A physical/meta column compiles to its quoted identifier
 * (no params, and no nested path); a `__doc__` field to `json_extract(__doc__, ?)`
 * with the JSON path **bound**, never interpolated. Returns `undefined` for an
 * unknown column on a non-doc table.
 * @returns the SQL expression and its bound params, or `undefined` for an unknown column on a non-doc table
 */
const resolveColumnExpression = (
    column: string,
    physicalColumns: string[],
    path: ReadonlyArray<string> = [],
): undefined | { expression: string; params: unknown[] } => {
    const isPhysical = physicalColumns.includes(column);
    const isDocumentStored = physicalColumns.includes(DOC_COLUMN);

    if (!isPhysical && !isDocumentStored) {
        return undefined;
    }

    if (isPhysical) {
        if (path.length > 0) {
            throw new LunoraError("BAD_REQUEST", `${column} is a physical column, so it has no nested path`);
        }

        return { expression: quoteIdentifier(column), params: [] };
    }

    return { expression: `json_extract(${quoteIdentifier(DOC_COLUMN)}, ?)`, params: [documentJsonPath(column, path)] };
};

/** An integer literal a `v.bigint()` filter accepts as typed text. */
const INTEGER_TEXT = /^-?\d+$/u;

/**
 * The bound form of a filter value: the writer's own {@link serializeSqlValue}
 * projection, so it compares against what is stored at `$.field`.
 *
 * A `v.bigint()` field stores a zero-padded TEXT sort key. A browser sends the
 * operator's `10` as a NUMBER (or, past 2^53, as the exact digit STRING), and
 * bound raw that compares against the key under SQLite's cross-type rules — TEXT
 * ranks above every INTEGER — so `= 10` matched nothing and `> 100` matched every
 * row, which "delete matching" then deleted. Integer input is parsed to a
 * `bigint` first so it projects to the key; anything else is refused rather than
 * compared against a key it can never be ordered against honestly.
 * @throws LunoraError `BAD_REQUEST` when a bigint column is filtered by a value that is not an integer
 */
const filterBindValue = (clause: FilterClause, kind: string | undefined): unknown => {
    const { value } = clause;

    if (kind === "bigint" && (typeof value === "number" || typeof value === "string")) {
        const text = typeof value === "number" && Number.isInteger(value) ? BigInt(value).toString() : String(value).trim();

        if (!INTEGER_TEXT.test(text)) {
            throw new LunoraError("BAD_REQUEST", `bigint column ${clause.column} can only be filtered by an integer, got ${JSON.stringify(value)}`);
        }

        return serializeSqlValue(BigInt(text));
    }

    // Any other value on a bigint column (a boolean, array, object) would bind as
    // INTEGER or JSON text against the TEXT sort key, where `gt`/`ne`/`lt` match
    // every row — and this clause also selects the rows a bulk delete removes.
    if (kind === "bigint" && typeof value !== "bigint") {
        throw new LunoraError("BAD_REQUEST", `bigint column ${clause.column} can only be filtered by an integer, got ${JSON.stringify(value)}`);
    }

    return serializeSqlValue(value);
};

/**
 * Reverse the stored sort key of a faceted `v.bigint()` value into the value
 * itself, so the facet reads `4200n` rather than 40 characters of padding — and a
 * click on it sends back a value {@link filterBindValue} re-projects to the same
 * key. Every other kind is returned as stored: a `v.bytes()` key is its base64
 * text, which is both readable and what a click binds straight back against.
 * @returns the decoded value, or `value` unchanged when it is not a bigint key
 */
const decodeFacetValue = (value: unknown, kind: string | undefined): unknown =>
    kind === "bigint" && typeof value === "string" ? (decodeBigintSqlKey(value) ?? value) : value;

/**
 * The element test a `has` scalar compiles to: a JSON type condition plus, for
 * strings and numbers, the bound value. `json_each` reports a JSON boolean as the
 * integer 1 or 0, so comparing values alone would make `has true` match a stored
 * `1` and `has 1` match a stored `true`. The type condition keeps each kind to its
 * own JSON type. The type fragments are fixed text chosen from the value's
 * JavaScript type, never from user input.
 * @throws LunoraError `BAD_REQUEST` when the value is null, an object, an array, or not finite
 */
const arrayElementMatch = (value: unknown): { params: (number | string)[]; sql: string } => {
    if (typeof value === "boolean") {
        return { params: [], sql: `j.type = '${value ? "true" : "false"}'` };
    }

    if (typeof value === "string") {
        return { params: [value], sql: "j.type = 'text' AND j.value = ?" };
    }

    if (typeof value === "number" && Number.isFinite(value)) {
        return { params: [value], sql: "j.type IN ('integer', 'real') AND j.value = ?" };
    }

    throw new LunoraError("BAD_REQUEST", '"has" needs a string, number or boolean value to look for in the array');
};

/**
 * Compile a `has` clause: the JSON array at the document field (or nested path)
 * contains `value`. `json_each(__doc__, ?)` walks the array at the bound path; the
 * `typeof(j.key) = 'integer'` guard keeps only array elements, since an object's
 * members carry text keys and a scalar yields a NULL key. Without it `has` would
 * match an object's values, and on a scalar field it would act as `eq`.
 *
 * A bigint, bytes, date, map or set is stored as a wire-tagged array
 * (`["$lunora.wire$","bigint","123"]`), which is also a JSON array to `json_each`:
 * `has "bigint"` would match the tag itself, and a bulk delete would remove that
 * row. The leading CASE reads element 0 of the same path and rejects any array
 * the wire codec produced. The one frame that IS a user array is the codec's
 * escape for an array that starts with the tag, `["$lunora.wire$","arr",[…]]`:
 * its elements sit at index 2, so that branch walks them instead.
 * @returns the SQL conjunct and bound params, or `undefined` for an unknown column on a non-doc table
 * @throws LunoraError `BAD_REQUEST` on a physical column, a bigint field, or a non-scalar value
 */
const buildArrayContains = (
    clause: FilterClause,
    physicalColumns: string[],
    kinds: ColumnKinds | undefined,
): { params: unknown[]; sql: string } | undefined => {
    if (physicalColumns.includes(clause.column)) {
        throw new LunoraError("BAD_REQUEST", `"has" needs an array-valued document field, but ${clause.column} is a physical column`);
    }

    if (!physicalColumns.includes(DOC_COLUMN)) {
        return undefined;
    }

    const path = clause.path ?? [];

    if (path.length === 0 && kinds?.[clause.column] === "bigint") {
        throw new LunoraError("BAD_REQUEST", `"has" is not supported on bigint column ${clause.column} — it stores a sort key, not an array`);
    }

    const element = arrayElementMatch(clause.value);

    const arrayPath = documentJsonPath(clause.column, path);
    const document = quoteIdentifier(DOC_COLUMN);
    const membership = `SELECT 1 FROM json_each(${document}, ?) AS j WHERE typeof(j.key) = 'integer' AND ${element.sql}`;

    return {
        params: [`${arrayPath}[0]`, arrayPath, ...element.params, `${arrayPath}[1]`, `${arrayPath}[2]`, ...element.params],
        sql: `CASE WHEN json_extract(${document}, ?) IS NOT '${WIRE_TAG}' THEN EXISTS (${membership}) WHEN json_extract(${document}, ?) IS 'arr' THEN EXISTS (${membership}) ELSE 0 END`,
    };
};

/**
 * The JSON text a nested leaf holding `value` is stored as, when `value` is not a
 * plain JSON scalar, array or object. The document writer stores
 * `JSON.stringify(encodeWire(…))`, so the same text compares equal to what
 * `json_extract` returns for the leaf. That covers a wire-typed value itself
 * (bigint, bytes, date, map, set …) and an object or array that holds one
 * anywhere inside: `{ n: 1n }` is stored as `{"n":["$lunora.wire$","bigint","1"]}`,
 * which neither `JSON.stringify` (it throws on a bigint) nor a plain projection
 * reproduces.
 * @returns the stored text, or `undefined` when the value is stored exactly as `JSON.stringify` would write it
 * @throws LunoraError `BAD_REQUEST` when the value cannot be stored at all
 */
const nestedStoredText = (value: unknown): string | undefined => {
    if (value === null || value === undefined || typeof value === "string" || typeof value === "boolean") {
        return undefined;
    }

    try {
        return needsWireEncoding(value) ? JSON.stringify(encodeWire(value)) : undefined;
    } catch (error: unknown) {
        // `encodeWire` throws a bare `TypeError` for a non-plain object and a
        // `RangeError` past its depth cap, which would reach the caller as an
        // opaque redacted failure.
        throw new LunoraError("BAD_REQUEST", `this filter value cannot be compared: ${error instanceof Error ? error.message : String(error)}`);
    }
};

/** The `json_type` names a leaf holding `value` has: a JSON boolean and a JSON number are distinct types, though both read back as 0/1. */
const jsonTypesOf = (value: boolean | number): string => {
    if (typeof value === "number") {
        return "'integer', 'real'";
    }

    return value ? "'true'" : "'false'";
};

/**
 * The comparison for a clause under a nested path whose value or operator needs more
 * than the plain `expr op ?` form, or `undefined` when the plain form is right.
 * @throws LunoraError `BAD_REQUEST` on a range comparison against a wire-framed value
 */
const buildNestedLeafClause = (clause: FilterClause, expression: string, pathParameters: unknown[]): { params: unknown[]; sql: string } | undefined => {
    // Under a nested path a bigint, bytes, date, map or set is not projected: it is
    // stored as the wire-tagged array, and `json_extract` hands that array back as
    // JSON text. The scalar `filterBindValue` produces for a top-level field never
    // equals it, so equality would miss the row and inequality would select it.
    // The same holds for an object or array that holds one of them.
    const frame = nestedStoredText(clause.value);

    if (frame !== undefined) {
        if (clause.operator !== "eq" && clause.operator !== "ne") {
            throw new LunoraError(
                "BAD_REQUEST",
                `a value nested under ${clause.column} that holds a bigint, bytes, date, map or set can only be compared with = or <>, got ${clause.operator}`,
            );
        }

        return { params: [...pathParameters, frame], sql: `${expression} ${FILTER_SQL_OPERATOR[clause.operator]} ?` };
    }

    // SQLite ranks every TEXT above every number, so a range over mixed leaves matches
    // by type rather than value: `> 5` would take a text leaf, and `< "m"` a number. A
    // range therefore compares only leaves of the bound's own JSON class. An array or
    // object leaf (a nested bigint or date among them) is never of either class.
    const { operator } = clause;

    if (operator === "gt" || operator === "gte" || operator === "lt" || operator === "lte") {
        // json_extract reads a boolean as 1 or 0, so a boolean bound must not take a number.
        let leafClass = "'integer', 'real'";

        if (typeof clause.value === "string") {
            leafClass = "'text'";
        } else if (typeof clause.value === "boolean") {
            leafClass = "'true', 'false'";
        }

        return {
            // A nested leaf has no declared kind, so the value binds unprojected.
            params: [...pathParameters, ...pathParameters, filterBindValue(clause, undefined)],
            sql: `(json_type(${quoteIdentifier(DOC_COLUMN)}, ?) IN (${leafClass}) AND ${expression} ${FILTER_SQL_OPERATOR[operator]} ?)`,
        };
    }

    // `json_extract` returns a JSON boolean as the integer 0 or 1, so `= 1` would
    // select a stored `true` and `= true` a stored 1. Equality therefore also checks
    // the leaf's JSON type. `ne` is the complement over the leaves that are present
    // and not null, which is the set `ne` already selects for every other value.
    if ((operator === "eq" || operator === "ne") && (typeof clause.value === "boolean" || typeof clause.value === "number")) {
        const sameType = `json_type(${quoteIdentifier(DOC_COLUMN)}, ?) IN (${jsonTypesOf(clause.value)}) AND ${expression} = ?`;
        const bind = filterBindValue(clause, undefined);

        if (operator === "eq") {
            return { params: [...pathParameters, ...pathParameters, bind], sql: `(${sameType})` };
        }

        return {
            params: [...pathParameters, ...pathParameters, ...pathParameters, bind],
            sql: `(${expression} IS NOT NULL AND NOT (${sameType}))`,
        };
    }

    return undefined;
};

/** A character `JSON.stringify` escapes, so it never appears literally in stored JSON text. */
// eslint-disable-next-line no-control-regex -- matching the control characters JSON escapes is the point
const JSON_ESCAPED_CHARACTER = /["\\\u0000-\u001F]/u;

/**
 * The term the raw-text pre-filter of {@link documentValuesContainSql} binds: the
 * search term itself, or `''` (which every row contains) when the term holds a
 * character the stored JSON only carries escaped.
 *
 * ponytail: a number SQLite renders differently from its JSON text (`1e+21` is
 * `1.0e+21` to `CAST`) can fail the pre-filter on the rendering-only characters;
 * searching those is not a real use.
 * @returns the pre-filter term
 */
const rawTextPrefilter = (needle: string): string => (JSON_ESCAPED_CHARACTER.test(needle) ? "" : needle);

/** A SQL fragment with the parameters its `?` placeholders bind, in order. */
type BoundSql = { params: unknown[]; sql: string };

/**
 * Whether a `__doc__` value matches a leaf predicate, with the codec's own elements excluded.
 * A wire frame such as `["$lunora.wire$","bigint","123"]` holds its tag and type name at
 * elements 0 and 1, and a search for `bigint` or `date` must not select the row, nor a bulk
 * delete remove it. The payload from element 2 on stays searchable: the digits of a bigint, the
 * epoch of a date.
 *
 * A user array that starts with the sentinel is stored as an `arr` escape frame,
 * `["$lunora.wire$","arr",payload]`, and its payload is a plain list of user data. Whether a
 * container is a frame or a payload depends on how many arr frames it is nested under at
 * element 2 in one unbroken run: an odd count is a payload, an even count a frame. The run is
 * computed top-down in one pass over the document, so the cost is linear in its size (#1343).
 *
 * Only a document that holds the tag, or a `\u` escape that may hide it, can hold a frame. Such
 * a document is classified by the set subquery, which is not correlated with the outer row, so
 * SQLite evaluates it at most once per statement, and only when a framed row is reached; a
 * correlated form would re-run the classification for every use of its CTEs, which grows
 * exponentially with the frame count. Every other document has no frame to exclude, so it is
 * walked once in place, streaming as it always has.
 *
 * Documents are keyed by their position `n` in the set rather than by a rowid, so a
 * `WITHOUT ROWID` table is covered too. The CTEs carry the `__wf_` prefix, which
 * {@link isInternalTableName} reserves, so no user table can shadow one.
 * @param document the quoted `__doc__` column of the outer row
 * @param table the quoted table name, scanned by the set subquery
 * @param leaf the predicate over the leaves, read through the alias `j`
 * @param scope where the walk starts
 * @param scope.prefilter a raw-text pre-filter over `__doc__`, applied before any walk
 * @param scope.root a JSON path the walk starts at, rather than the document's root
 * @returns the predicate and its bound parameters
 */
const documentMatchSql = (document: string, table: string, leaf: BoundSql, scope: { prefilter?: string; root?: unknown }): BoundSql => {
    const tag = `'${WIRE_TAG}'`;
    const isFramed = (column: string): string => `(instr(${column}, ${tag}) > 0 OR instr(${column}, ${String.raw`'\u'`}) > 0)`;
    const framed = isFramed(document);
    const prefilterParams = scope.prefilter === undefined ? [] : [scope.prefilter];
    const rootSql = scope.root === undefined ? "" : ", ?";
    const rootParams = scope.root === undefined ? [] : [scope.root];
    // A framed document is decided by the set, a plain one by walking it in place. The set is
    // only evaluated for a framed row, so a table without frames never scans for them.
    const walkConditions = [
        ...(scope.prefilter === undefined ? [] : [containsSql(document)]),
        `EXISTS (SELECT 1 FROM json_tree(${document}${rootSql}) AS j WHERE ${leaf.sql})`,
    ];
    const setConditions = [isFramed(`t.${document}`), ...(scope.prefilter === undefined ? [] : [containsSql(`t.${document}`)])];
    const walked = `(${walkConditions.join(" AND ")})`;

    return {
        params: [...prefilterParams, ...rootParams, ...leaf.params, ...prefilterParams, ...rootParams, ...leaf.params],
        sql: `CASE WHEN ${framed} THEN ${document} COLLATE BINARY IN (WITH RECURSIVE
        __wf_framed AS MATERIALIZED (SELECT DISTINCT t.${document} COLLATE BINARY AS doc FROM ${table} AS t WHERE ${setConditions.join(" AND ")}),
        __wf_docs AS MATERIALIZED (SELECT doc, row_number() OVER () AS n FROM __wf_framed),
        __wf_raw AS (SELECT d.n, j.id, j.parent, j.key, j.type, j.atom, j.value, j.fullkey FROM __wf_docs AS d, json_tree(d.doc${rootSql}) AS j),
        __wf_flags AS MATERIALIZED (SELECT n, parent AS id,
            max(CASE WHEN typeof(key) = 'integer' AND key = 0 AND type = 'text' AND atom = ${tag} THEN 1 ELSE 0 END) AS tagged,
            count(CASE WHEN typeof(key) = 'integer' AND ((key = 0 AND atom = ${tag}) OR (key = 1 AND atom = 'arr')) THEN 1 END) = 2 AS shaped
            FROM __wf_raw WHERE parent IS NOT NULL GROUP BY n, parent),
        __wf_tree AS MATERIALIZED (SELECT __wf_raw.*, coalesce(f.tagged, 0) AS tagged_parent, coalesce(f.shaped, 0) AS shaped_parent FROM __wf_raw LEFT JOIN __wf_flags AS f ON f.n = __wf_raw.n AND f.id = __wf_raw.parent),
        __wf_steps AS MATERIALIZED (SELECT n, id, parent FROM __wf_tree WHERE typeof(key) = 'integer' AND key = 2 AND shaped_parent),
        __wf_runs(n, id, k) AS MATERIALIZED (SELECT s.n, s.id, 1 FROM __wf_steps AS s LEFT JOIN __wf_steps AS p ON p.n = s.n AND p.id = s.parent WHERE p.id IS NULL UNION ALL SELECT c.n, c.id, r.k + 1 FROM __wf_runs AS r JOIN __wf_steps AS c ON c.n = r.n AND c.parent = r.id),
        __wf_excluded AS MATERIALIZED (SELECT j.n, j.id FROM __wf_tree AS j LEFT JOIN __wf_runs AS p ON p.n = j.n AND p.id = j.parent WHERE typeof(j.key) = 'integer' AND j.key IN (0, 1) AND j.tagged_parent AND coalesce(p.k, 0) % 2 = 0),
        __wf_framedMatches AS (SELECT d.doc FROM __wf_docs AS d JOIN (SELECT DISTINCT j.n FROM __wf_tree AS j LEFT JOIN __wf_excluded AS e ON e.n = j.n AND e.id = j.id WHERE ${leaf.sql} AND e.id IS NULL) AS m ON m.n = d.n)
        SELECT doc FROM __wf_framedMatches) ELSE ${walked} END`,
    };
};

/**
 * `contains` on a top-level `__doc__` field. A scalar text or number keeps the plain substring
 * test over `json_extract` (the common case, no tree walk). A scalar boolean is tested by its
 * type name, as the table-wide search tests a boolean, since `json_extract` would read it as 1
 * or 0. An array or object is walked with `json_tree`, and only its text, integer, real and
 * boolean leaves are tested, never its keys or JSON punctuation; a boolean leaf is tested by its
 * type name the same way. A Date, Map or Set is a wire-tagged array, so the tag and type name at
 * elements 0 and 1 are excluded ({@link documentMatchSql}): a search for `date` must not
 * select the row, and a bulk delete must not remove it. A missing field matches nothing.
 * @returns the SQL conjunct and bound params
 */
const buildTopLevelContains = (table: string, document: string, path: unknown, term: string): { params: unknown[]; sql: string } => {
    const leaf: BoundSql = {
        params: [term],
        sql: `j.type IN ('text', 'integer', 'real', 'true', 'false') AND ${containsSql("CASE WHEN j.type IN ('true', 'false') THEN j.type ELSE j.value END")}`,
    };
    const match = documentMatchSql(document, table, leaf, { prefilter: rawTextPrefilter(term), root: path });

    return {
        params: [path, path, term, path, path, term, path, ...match.params],
        sql: `CASE WHEN json_type(${document}, ?) IN ('text', 'integer', 'real') THEN ${containsSql(`json_extract(${document}, ?)`)} WHEN json_type(${document}, ?) IN ('true', 'false') THEN ${containsSql(`json_type(${document}, ?)`)} WHEN json_type(${document}, ?) IN ('array', 'object') THEN ${match.sql} ELSE 0 END`,
    };
};

/** Compile a `contains` clause; see the per-shape notes inline. */
const buildContainsClause = (
    clause: FilterClause,
    {
        expression,
        kind,
        pathParameters,
        physical,
        table,
    }: { expression: string; kind: string | undefined; pathParameters: unknown[]; physical: boolean; table: string },
): { params: unknown[]; sql: string } => {
    const path = clause.path ?? [];
    // The stored text of a bigint is a zero-padded sort key, so a substring
    // test over it matches on the padding: `contains 100` hits every value.
    if (kind === "bigint") {
        throw new LunoraError("BAD_REQUEST", `"contains" is not supported on bigint column ${clause.column} — use =, <, > instead`);
    }

    const term = filterValueText(clause.value);

    if (path.length === 0 && physical) {
        return { params: [term], sql: containsSql(expression) };
    }

    if (path.length === 0) {
        return buildTopLevelContains(table, quoteIdentifier(DOC_COLUMN), pathParameters[0], term);
    }

    // A nested leaf has no declared kind, so its stored shape is checked here: a
    // bigint, bytes, date, map or set sits as a wire-tagged array and an object or
    // array as JSON text, and `json_extract` returns either as text a search for
    // `bigint` or a field name would hit, then bulk delete would remove the row.
    // Only a text or numeric leaf holds a value the operator can have typed.
    return {
        params: [...pathParameters, ...pathParameters, term],
        sql: `(json_type(${quoteIdentifier(DOC_COLUMN)}, ?) IN ('text', 'integer', 'real') AND ${containsSql(expression)})`,
    };
};

/**
 * Compile one {@link FilterClause} into a parameterised SQL conjunct, or
 * `undefined` to skip it (an unknown column on a non-doc table). The compared
 * expression + bound path params come from {@link resolveColumnExpression}; the
 * value is always bound too, so a clause can never inject SQL.
 *
 * A `null` value on `eq`/`ne` compiles to `IS NULL` / `IS NOT NULL`, not to
 * `= ?` with NULL bound: SQL's three-valued logic makes `x = NULL` neither true
 * nor false, so the bound form matches nothing — including the rows that really
 * are NULL. A facet summarising a column reports its NULL group like any other
 * value ("∅ (2)"), and a caller that asks for that group back has to receive
 * those two rows, or the count and the grid contradict each other.
 *
 * NULL here means the column has no value: for a `__doc__` field,
 * `json_extract` returns NULL both when the key is absent and when it holds JSON
 * `null`, and the facet groups those together too — so the clause matches
 * exactly the rows the facet counted.
 *
 * Every other value binds through {@link filterBindValue}, the writer's own
 * projection, so it compares against the form actually stored at `$.field`.
 * @returns the SQL conjunct and bound params, or `undefined` for an unknown column on a non-doc table
 */
const buildFilterClause = (
    clause: FilterClause,
    physicalColumns: string[],
    kinds: ColumnKinds | undefined,
    table: string,
): { params: unknown[]; sql: string } | undefined => {
    if (clause.operator === "has") {
        return buildArrayContains(clause, physicalColumns, kinds);
    }

    const path = clause.path ?? [];
    const resolved = resolveColumnExpression(clause.column, physicalColumns, path);

    if (resolved === undefined || isVacuousFilterClause(clause)) {
        return undefined;
    }

    const { expression, params: pathParameters } = resolved;
    // A nested leaf has no declared kind of its own: the kinds map is keyed by the
    // top-level field, whose kind describes the parent object, not what is under it.
    const kind = physicalColumns.includes(clause.column) || path.length > 0 ? undefined : kinds?.[clause.column];

    if (clause.operator === "contains") {
        return buildContainsClause(clause, { expression, kind, pathParameters, physical: physicalColumns.includes(clause.column), table });
    }

    if (clause.value === null && (clause.operator === "eq" || clause.operator === "ne")) {
        return { params: pathParameters, sql: `${expression} IS ${clause.operator === "ne" ? "NOT " : ""}NULL` };
    }

    if (path.length > 0) {
        const nested = buildNestedLeafClause(clause, expression, pathParameters);

        if (nested !== undefined) {
            return nested;
        }
    }

    return { params: [...pathParameters, filterBindValue(clause, kind)], sql: `${expression} ${FILTER_SQL_OPERATOR[clause.operator]} ?` };
};

/** Declared kinds stored as epoch milliseconds, which a date-prefix search range-matches. */
const DATE_KINDS: ReadonlySet<string> = new Set(["date", "timestamp"]);

/**
 * Excludes the leaves under the {@link DOC_ORIGINALS_KEY} object. SQLite builds
 * disagree on whether `fullkey` quotes a key starting with `_` (`$."__originals__"`
 * vs `$.__originals__`), so both spellings are tested. A constant — no bound
 * parameter, and no `LIKE`, whose `_` is a wildcard.
 */
const ORIGINALS_SUBTREE_EXCLUSION = [`$.${DOC_ORIGINALS_KEY}`, `$."${DOC_ORIGINALS_KEY}"`]
    .map((prefix) => `substr(j.fullkey, 1, ${String(prefix.length + 1)}) NOT IN ('${prefix}.', '${prefix}[')`)
    .join(" AND ");

/**
 * A case-insensitive substring test over the VALUES of a `__doc__` JSON object,
 * at any depth — never its keys.
 *
 * Testing the raw JSON text matched field names too: searching `status` hit
 * every row with a `status` field, and "delete matching" then removed them all.
 * `json_tree` walks every leaf (nested objects and arrays included) and exposes
 * its value apart from its key; booleans are compared as `true`/`false`, the text
 * the raw JSON carried.
 *
 * The {@link DOC_ORIGINALS_KEY} object is skipped: it holds the wire-tagged
 * originals of projected `v.bigint()`/`v.bytes()` fields (`["$lunora.wire$",
 * "bigint", "123"]`), so without the skip `bigint` or `wire` matched every row
 * with such a field. Those fields are matched through their projected value at
 * `$.field` instead — the zero-padded sort key for a bigint (so `0000` still
 * matches small bigints), base64 text for bytes. A non-object value under that
 * key is a user field and is searched like any other.
 *
 * `json_tree` costs several times a plain `instr` over the text, so the raw text
 * is tested first as a cheap pre-filter, applied to each document before any walk:
 * a value containing the term makes the JSON text contain it too — unless the term
 * holds a character JSON escapes (`"`, `\`, a control character), for which
 * {@link rawTextPrefilter} binds `''` and the pre-filter passes every row. The set
 * binds the pre-filter term, then the term.
 */
const documentValuesContainSql = (table: string, needle: string): BoundSql => {
    const leaf: BoundSql = {
        params: [needle],
        sql: `j.type IN ('text', 'integer', 'real', 'true', 'false') AND ${containsSql("CASE WHEN j.type IN ('true', 'false') THEN j.type ELSE j.value END")} AND ${ORIGINALS_SUBTREE_EXCLUSION}`,
    };

    return documentMatchSql(quoteIdentifier(DOC_COLUMN), table, leaf, { prefilter: rawTextPrefilter(needle) });
};

/** `YYYY`, `YYYY-MM`, or `YYYY-MM-DD` — the prefixes worth treating as a range. */
const DATE_PREFIX = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/u;

/**
 * Epoch-millisecond half-open range `[from, to)` for a date-prefix term, or
 * `undefined` when the term is not one.
 *
 * Half-open on purpose: a closed upper bound would either miss the last
 * millisecond of the period or double-count the boundary between two periods.
 * Values are compared as epoch millis, which is how `_creationTime` and
 * `v.timestamp()` fields are stored.
 */
const datePrefixRange = (needle: string): undefined | { from: number; to: number } => {
    const match = DATE_PREFIX.exec(needle.trim());

    if (match === null) {
        return undefined;
    }

    const year = Number(match[1]);
    const month = match[2] === undefined ? undefined : Number(match[2]);
    const day = match[3] === undefined ? undefined : Number(match[3]);

    if (month !== undefined && (month < 1 || month > 12)) {
        return undefined;
    }

    if (day !== undefined && (day < 1 || day > 31)) {
        return undefined;
    }

    // `Date.UTC` remaps years 0-99 onto 1900+year, so `0026` would silently
    // become 1926. Reject them rather than answering with the wrong century.
    if (year < 100) {
        return undefined;
    }

    const from = Date.UTC(year, (month ?? 1) - 1, day ?? 1);

    // `Date.UTC` rolls an impossible day forward (2026-02-31 → 2026-03-03),
    // which would match real March rows for a date the operator cannot have
    // meant. Reject when the constructed date is not the one asked for.
    if (day !== undefined && new Date(from).getUTCDate() !== day) {
        return undefined;
    }
    let to: number;

    if (day !== undefined) {
        to = Date.UTC(year, (month ?? 1) - 1, day + 1);
    } else if (month === undefined) {
        to = Date.UTC(year + 1, 0, 1);
    } else {
        to = Date.UTC(year, month, 1);
    }

    return { from, to };
};

/**
 * The substring disjunct for each physical column: a `__doc__` column matches over its field
 * values ({@link documentValuesContainSql}), every other column over its text.
 * @returns the disjuncts, in column order
 */
const searchDisjuncts = (table: string, columns: string[], needle: string): BoundSql[] =>
    columns.map((name) => {
        if (name === DOC_COLUMN) {
            return documentValuesContainSql(table, needle);
        }

        return { params: [needle], sql: containsSql(quoteIdentifier(name)) };
    });

/**
 * The date-range disjuncts: each physical column, then the schema's `timestamp`/`date` fields
 * inside `__doc__`, which are epoch millis too. The field names ride as ONE JSON parameter, so
 * the document disjunct costs three bound parameters however many date fields the table declares.
 * @returns the disjuncts, in the order they are ANDed into the predicate
 */
const dateRangeDisjuncts = (columns: string[], kinds: ColumnKinds | undefined, range: { from: number; to: number }): BoundSql[] => {
    const disjuncts: BoundSql[] = columns.map((name) => {
        return { params: [range.from, range.to], sql: `(${quoteIdentifier(name)} >= ? AND ${quoteIdentifier(name)} < ?)` };
    });
    const dateFields = Object.keys(kinds ?? {}).filter((field) => !columns.includes(field) && DATE_KINDS.has(kinds?.[field] ?? ""));

    if (dateFields.length > 0 && columns.includes(DOC_COLUMN)) {
        disjuncts.push({
            params: [JSON.stringify(dateFields), range.from, range.to],
            sql: `EXISTS (SELECT 1 FROM json_each(${quoteIdentifier(DOC_COLUMN)}) AS j WHERE j.key IN (SELECT value FROM json_each(?)) AND j.type IN ('integer', 'real') AND j.value >= ? AND j.value < ?)`,
        });
    }

    return disjuncts;
};

/**
 * Compile the active substring `search` + structured `filters` into a single
 * AND-combined SQL predicate (or `undefined` when none apply). Shared by
 * {@link readTablePage} and {@link selectMatchingIds} so the "delete matching"
 * server op deletes EXACTLY the rows the data browser is previewing. Column
 * names come from PRAGMA (validated) and every value/path is a bound parameter,
 * so the assembled `where` can never inject SQL.
 *
 * The search conjunct is a case-insensitive substring test OR'd across every PHYSICAL
 * column — for `__doc__` over its field VALUES (see
 * {@link documentValuesContainSql}), so every user field is covered without its
 * name matching — plus, when the term parses as a date or a date-time prefix, a
 * typed RANGE predicate (see {@link datePrefixRange}) over the physical columns
 * and the doc fields `kinds` declares as `timestamp`/`date`.
 * Without the range half, searching `2026-07` only matches rows whose stored
 * text happens to contain that substring, which for an epoch-millis or ISO
 * timestamp is an accident rather than a month filter.
 */
const buildTablePredicate = (
    table: string,
    columns: string[],
    needle: string,
    filters: FilterClause[] | undefined,
    kinds?: ColumnKinds,
): undefined | { parameters: unknown[]; where: string } => {
    const conjuncts: string[] = [];
    const parameters: unknown[] = [];

    if (needle !== "" && columns.length > 0) {
        const disjuncts = searchDisjuncts(table, columns, needle);
        // A date-shaped term additionally matches timestamp columns by RANGE, so
        // `2026-07` finds July's rows rather than only those whose rendered text
        // literally contains "2026-07".
        const range = datePrefixRange(needle);

        if (range !== undefined) {
            disjuncts.push(...dateRangeDisjuncts(columns, kinds, range));
        }

        conjuncts.push(`(${disjuncts.map((disjunct) => disjunct.sql).join(" OR ")})`);
        parameters.push(...disjuncts.flatMap((disjunct) => disjunct.params));
    }

    for (const clause of filters ?? []) {
        const built = buildFilterClause(clause, columns, kinds, table);

        if (built !== undefined) {
            conjuncts.push(`(${built.sql})`);
            parameters.push(...built.params);
        }
    }

    return conjuncts.length === 0 ? undefined : { parameters, where: conjuncts.join(" AND ") };
};

/**
 * Build the `ORDER BY` fragment for a server-side sort. Resolves the displayed
 * column exactly as {@link buildFilterClause} does — a physical/meta column orders
 * by its quoted identifier, a `__doc__` field by a bound `json_extract` path
 * (never interpolated) — and appends a fixed ASC/DESC keyword. An unknown column
 * yields `undefined` (the read falls back to natural order). SQL-injection-safe by
 * the same allowlist + bound-path discipline as the filter builder.
 * @returns the ORDER BY SQL fragment and bound params, or `undefined` when no sort is requested or the column is unknown
 */
const buildOrderBy = (orderBy: OrderByClause | undefined, physicalColumns: string[]): undefined | { params: unknown[]; sql: string } => {
    if (orderBy === undefined) {
        return undefined;
    }

    const resolved = resolveColumnExpression(orderBy.column, physicalColumns);

    if (resolved === undefined) {
        return undefined;
    }

    const keyword = orderBy.direction === "desc" ? "DESC" : "ASC";

    return { params: resolved.params, sql: `${resolved.expression} ${keyword}` };
};

/**
 * Read a page of rows from one user table. The table name is validated against
 * the live `sqlite_master` allowlist (and rejected if it is internal or
 * unknown) before it is ever interpolated into SQL, so this cannot be coerced
 * into reading bookkeeping tables or injecting SQL. `limit` is clamped to
 * `[1, 500]`; `offset` floors at `0`.
 */
const readTablePage = (sql: SqlExec, options: ReadTablePageOptions): TablePage => {
    const { table } = options;

    assertUserTable(sql, table);

    const limit = clamp(Math.trunc(options.limit ?? DEFAULT_PAGE_SIZE), 1, MAX_PAGE_SIZE);
    const offset = Math.max(0, Math.trunc(options.offset ?? 0));
    const quoted = quoteIdentifier(table);
    const columns = physicalColumnNames(sql, quoted);

    const needle = options.search?.trim() ?? "";

    // Echo only the refs whose column actually surfaces (a UI links those cells).
    const withReferences = (page: TablePage): TablePage => {
        if (options.refs === undefined) {
            return page;
        }

        const references: Record<string, string> = {};

        for (const column of page.columns) {
            const target = options.refs[column];

            if (target !== undefined) {
                references[column] = target;
            }
        }

        return Object.keys(references).length > 0 ? { ...page, refs: references } : page;
    };

    const predicate = buildTablePredicate(quoted, columns, needle, options.filters, options.columnKinds);
    const order = buildOrderBy(options.orderBy, columns);

    // Assemble WHERE / ORDER BY fragments and their bound params in SQL order
    // (where params, then order-by path params, then limit/offset). The COUNT is
    // order-independent, so it omits the ORDER BY clause and its params.
    const whereSql = predicate === undefined ? "" : ` WHERE ${predicate.where}`;
    const orderSql = order === undefined ? "" : ` ORDER BY ${order.sql}`;
    const whereParams = predicate?.parameters ?? [];
    const orderParams = order?.params ?? [];

    // The page statement binds the WHERE and ORDER BY params plus LIMIT and OFFSET;
    // the COUNT binds a subset of that, so checking the page covers both.
    assertParameterBudget(table, whereParams.length + orderParams.length + 2);

    // `skipCount` omits the COUNT entirely (the caller sources `total` from a
    // separate, predicate-keyed read so paging never re-counts). Otherwise the
    // COUNT reflects the filtered set so pagination stays honest.
    let total: number | undefined;

    if (!options.skipCount) {
        total =
            predicate === undefined
                ? countRows(sql, quoted)
                : Number(sql.exec<{ c: number | bigint }>(`SELECT COUNT(*) AS c FROM ${quoted}${whereSql}`, ...whereParams).one().c);
    }

    const rawRows = sql.exec(`SELECT * FROM ${quoted}${whereSql}${orderSql} LIMIT ? OFFSET ?`, ...whereParams, ...orderParams, limit, offset).toArray();

    return withReferences({ ...expandDocumentRows(columns, rawRows), sqlColumns: columns, total });
};

/**
 * Select up to `limit + 1` primary keys of the rows in `table` matching the
 * active `search` + `filters` — the id set the writer-routed bulk-delete then
 * removes one row at a time (so FTS / aggregate / rank shadow tables stay in
 * sync). The same allowlist + bound-parameter discipline as {@link readTablePage}
 * applies; the table name is validated against `sqlite_master` before any
 * interpolation, so this can't be coerced into scanning bookkeeping tables.
 *
 * Returns the matched ids capped at `limit`, plus `hasMore` — `true` when a
 * `limit + 1`-th row existed — so the caller can loop bounded server calls
 * rather than deleting an unbounded set in one transaction. With no `search`
 * and no `filters` this matches the whole table (the `clearTable` path).
 *
 * **Passing `after` switches the read into keyset mode**: the scan is ordered by
 * primary key and resumes strictly after that id. A caller whose writes do NOT
 * remove the row from the match set (the bulk-PATCH path) needs this or it
 * re-reads its own first batch forever; it opens the drain with `after: ""`,
 * which sorts below every real id.
 *
 * Omitting `after` leaves the read exactly as it was — an UNORDERED scan. That
 * matters: the bulk-DELETE path does not need a cursor (its own deletes shrink
 * the match set), and ordering it would trade its sequential table scan for an
 * `id`-index walk plus a row seek per candidate, since the predicate reads
 * `__doc__`, which that index does not cover. Keeping the mode on the caller
 * keeps the delete's SQL byte-identical.
 */
const selectMatchingIds = (sql: SqlExec, options: SelectMatchingIdsOptions): { hasMore: boolean; ids: string[] } => {
    const { table } = options;

    assertUserTable(sql, table);

    const limit = clamp(Math.trunc(options.limit ?? MAX_PAGE_SIZE), 1, MAX_PAGE_SIZE);
    const quoted = quoteIdentifier(table);
    const columns = physicalColumnNames(sql, quoted);

    const needle = options.search?.trim() ?? "";

    // This scan selects the rows a bulk delete/patch then writes, so a clause the
    // builder would silently drop must fail the op instead: a filter on a column
    // the table does not have, or clauses that compile to nothing at all, would
    // otherwise leave the scan unfiltered — a whole-table write under the verb of
    // a filtered one.
    for (const clause of options.filters ?? []) {
        if (resolveColumnExpression(clause.column, columns, clause.path ?? []) === undefined) {
            throw new LunoraError("BAD_REQUEST", `unknown column: ${clause.column}`);
        }
    }

    const predicate = buildTablePredicate(quoted, columns, needle, options.filters, options.columnKinds);

    if (predicate === undefined && (options.filters?.length ?? 0) > 0) {
        throw new LunoraError("BAD_REQUEST", `the filters on ${table} are all empty, so the predicate constrains no rows — refusing to select the whole table`);
    }

    const conditions: string[] = [];
    const parameters: unknown[] = [];

    if (predicate !== undefined) {
        // Already parenthesised per conjunct by `buildTablePredicate`, so ANDing
        // the cursor on can't bind tighter than an inner OR.
        conditions.push(predicate.where);
        parameters.push(...predicate.parameters);
    }

    if (options.after !== undefined) {
        conditions.push("id > ?");
        parameters.push(options.after);
    }

    const whereSql = conditions.length === 0 ? "" : ` WHERE ${conditions.join(" AND ")}`;
    // Ordering rides with the cursor and only with it — see the module note above
    // on why the uncursored (delete) read must keep its unordered scan.
    const orderSql = options.after === undefined ? "" : " ORDER BY id";

    assertParameterBudget(table, parameters.length + 1);

    // Over-fetch by one: a returned `limit + 1`-th row means more matches remain
    // beyond this batch, surfaced as `hasMore` (the extra id is dropped).
    const fetched = sql.exec<{ id: string }>(`SELECT id FROM ${quoted}${whereSql}${orderSql} LIMIT ?`, ...parameters, limit + 1).toArray();

    const hasMore = fetched.length > limit;
    const ids = fetched.slice(0, limit).map((row) => row.id);

    return { hasMore, ids };
};

/**
 * The set of displayed columns the data browser would show for `table`, used to
 * validate a faceted column without trusting the caller. Physical/meta columns
 * come from PRAGMA; for a doc-stored table (`__doc__` present) the user fields are
 * the union of the JSON object keys across a bounded sample of rows — the same
 * keys {@link expandDocumentRows} lifts to top-level columns — plus every field the
 * schema declares (`kinds`), which the sample can miss. So a typo'd column
 * (e.g. a doc field that no row has) is rejected up front rather than silently
 * faceting a column of all-NULLs.
 */
const knownDisplayColumns = (sql: SqlExec, quotedTable: string, physicalColumns: string[], kinds: ColumnKinds | undefined): Set<string> => {
    const known = new Set(physicalColumns.filter((name) => name !== DOC_COLUMN));

    if (!physicalColumns.includes(DOC_COLUMN)) {
        return known;
    }

    // Every schema-declared field is a real column even when no sampled row
    // carries it yet — an optional field added after the first rows were written
    // lives only in newer rows, past the sample.
    for (const field of Object.keys(kinds ?? {})) {
        known.add(field);
    }

    const sample = sql.exec<{ doc: unknown }>(`SELECT ${quoteIdentifier(DOC_COLUMN)} AS doc FROM ${quotedTable} LIMIT ?`, MAX_PAGE_SIZE).toArray();

    for (const { doc } of sample) {
        const documentData = typeof doc === "string" ? safeParseObject(doc) : undefined;

        if (documentData !== undefined) {
            for (const key of Object.keys(documentData)) {
                known.add(key);
            }
        }
    }

    return known;
};

/**
 * Summarise the distinct values of one displayed column over the **active view** —
 * Datasette-style faceting. Read-only: a `SELECT <col> AS value, COUNT(*) AS count
 * … GROUP BY <col> ORDER BY count DESC LIMIT N+1` with every value and JSON path
 * bound, never interpolated. `column` is validated against the table's known
 * displayed columns (rejected with a typed 404 if unknown) and resolved through the
 * SAME {@link resolveColumnExpression} allowlist as filters/order-by, so a
 * physical column groups by its quoted identifier and a `__doc__` field by a bound
 * `json_extract` path. `filters` + `search` compile through the SAME
 * {@link buildTablePredicate} as {@link readTablePage}, so the facet reflects
 * exactly the rows the browser is previewing. The extra over-fetched row is dropped
 * and surfaced as `truncated`, so a capped facet never silently implies it is
 * exhaustive. The table name is validated against `sqlite_master` first, so this
 * can't be coerced into scanning bookkeeping tables.
 */
const facetColumn = (sql: SqlExec, options: FacetColumnOptions): FacetColumnResult => {
    const { column, table } = options;

    assertUserTable(sql, table);

    const quoted = quoteIdentifier(table);
    const physicalColumns = physicalColumnNames(sql, quoted);

    if (!knownDisplayColumns(sql, quoted, physicalColumns, options.columnKinds).has(column)) {
        throw new LunoraError("UNKNOWN_COLUMN", `unknown column: ${column}`, { status: 404 });
    }

    const resolved = resolveColumnExpression(column, physicalColumns);

    if (resolved === undefined) {
        // Defensive: a known column always resolves; if it somehow doesn't, fail
        // closed rather than build SQL without a bound expression.
        throw new LunoraError("UNKNOWN_COLUMN", `unknown column: ${column}`, { status: 404 });
    }

    const limit = clamp(Math.trunc(options.limit ?? DEFAULT_FACET_LIMIT), 1, MAX_FACET_LIMIT);
    const needle = options.search?.trim() ?? "";
    const predicate = buildTablePredicate(quoted, physicalColumns, needle, options.filters, options.columnKinds);

    const whereSql = predicate === undefined ? "" : ` WHERE ${predicate.where}`;
    const whereParams = predicate?.parameters ?? [];

    assertParameterBudget(table, resolved.params.length * 2 + whereParams.length + 1);

    // The grouped expression's bound path params appear twice (SELECT + GROUP BY),
    // so they bracket the WHERE params on each side in SQL order. Over-fetch one
    // row past the cap to detect (and report) truncation.
    const rows = sql
        .exec<{
            count: bigint | number;
            value: unknown;
        }>(
            `SELECT ${resolved.expression} AS value, COUNT(*) AS count FROM ${quoted}${whereSql} GROUP BY ${resolved.expression} ORDER BY count DESC LIMIT ?`,
            ...resolved.params,
            ...whereParams,
            ...resolved.params,
            limit + 1,
        )
        .toArray();

    const truncated = rows.length > limit;
    const kind = physicalColumns.includes(column) ? undefined : options.columnKinds?.[column];

    return {
        truncated,
        values: rows.slice(0, limit).map((row) => {
            return { count: Number(row.count), value: decodeFacetValue(row.value, kind) };
        }),
    };
};

/** One row that references a stored R2 object through a `v.storage()` column. */
interface StorageReference {
    /** The `v.storage()` column the key was found in. */
    column: string;
    /** Primary key (`id`) of the owning row. */
    id: string;
    /** The table the owning row lives in. */
    table: string;
}

/**
 * Result of {@link findStorageReferences}: the schema's declared storage columns
 * (so a UI can tell "the app models no storage refs" apart from "this object is
 * orphaned"), plus, for each requested key, the rows that reference it. A key
 * mapped to an empty array is an **orphan** on this shard — no row points at it.
 */
interface StorageReferenceResult {
    references: Record<string, StorageReference[]>;
    storageColumns: Record<string, string[]>;
}

/**
 * Build the reverse index from R2 object key → the rows that reference it, for the
 * file browser's records↔files join (PLAN3 §1.3). `storageColumns` is the
 * schema-derived `{ table: [field, …] }` map the codegen subclass supplies (empty
 * for the base, schema-free DO); `keys` are the object keys the caller is
 * displaying (a single page of the bucket). Every requested key is seeded to an
 * empty array, so a key that stays empty is an orphan (no owning row on this
 * shard). Scans only the declared storage columns — never the whole shard — and
 * resolves each column to its physical/`__doc__` expression with the same
 * injection-safe, bound-parameter discipline as {@link readTablePage}.
 */
const findStorageReferences = (sql: SqlExec, storageColumns: Record<string, string[]>, keys: string[]): StorageReferenceResult => {
    const references: Record<string, StorageReference[]> = {};

    // Seed every requested key so the caller can distinguish orphan (empty) from
    // not-requested (absent), and cap the list so a huge page can't bloat the
    // query — keys beyond the cap simply aren't resolved this call.
    const scanned = keys.slice(0, MAX_PAGE_SIZE);

    for (const key of scanned) {
        references[key] = [];
    }

    if (scanned.length === 0) {
        return { references, storageColumns };
    }

    for (const [table, columns] of Object.entries(storageColumns)) {
        if (isInternalTableName(table) || !tableExists(sql, table)) {
            continue;
        }

        const quoted = quoteIdentifier(table);
        const physicalColumns = physicalColumnNames(sql, quoted);

        for (const column of columns) {
            const resolved = resolveColumnExpression(column, physicalColumns);

            if (resolved === undefined) {
                continue;
            }

            // `sqliteInList` binds a list wider than its budget as ONE JSON
            // parameter — a placeholder per key put a 100-key page over workerd's
            // 100-bound-parameter cap. The column expression appears twice
            // (SELECT … AS ref, then WHERE … IN), so its bound path params are
            // supplied twice, ahead of the list's — matching the SQL textual order.
            const inList = renderSql("sqlite", sqliteInList(dsql.raw(resolved.expression), scanned, false));
            const rows = sql
                .exec<{
                    id: string;
                    ref: string;
                }>(`SELECT id, ${resolved.expression} AS ref FROM ${quoted} WHERE ${inList.sql}`, ...resolved.params, ...resolved.params, ...inList.params)
                .toArray();

            for (const row of rows) {
                references[row.ref]?.push({ column, id: row.id, table });
            }
        }
    }

    return { references, storageColumns };
};

/**
 * One socket's attachment as seen by {@link summarizeSubscriptions} — the same
 * shape `ShardDO.readAttachment` returns (`./types`' `SocketAttachment`),
 * narrowed here to just the fields the summary needs so this stays a pure,
 * harness-testable function with no dependency on the DO runtime.
 */
interface SocketAttachmentLike {
    admin?: boolean;
    authenticated?: boolean;
    subs?: Record<string, SubscriptionInfo>;
}

/**
 * Fold a per-socket list of attachments into the {@link SubscriptionsResult} the
 * data browser renders: one {@link SubscriptionConnection} per socket (index =
 * `id`, `admin` from the attachment, `subscriptions` = the attachment's `subs`
 * values), plus the socket count and the summed subscription count. Pure — the
 * DO method just feeds it `getWebSockets().map(readAttachment)`.
 */
const summarizeSubscriptions = (attachments: SocketAttachmentLike[]): SubscriptionsResult => {
    // A pending socket has not sent its `connect` frame, so it is not a live connection yet.
    const admitted = attachments.filter((attachment) => attachment.authenticated !== false);
    const connections: SubscriptionConnection[] = admitted.map((attachment, id) => {
        const subscriptions = Object.values(attachment.subs ?? {}).map((sub): SubscriptionInfo => {
            return { args: sub.args, functionPath: sub.functionPath, table: sub.table };
        });

        return { admin: attachment.admin === true, id, subscriptions };
    });

    const totalSubscriptions = connections.reduce((sum, connection) => sum + connection.subscriptions.length, 0);

    return { connections, totalConnections: connections.length, totalSubscriptions };
};

/**
 * One topic or shape with the number of sockets currently subscribed to it, as
 * surfaced by `__lunora_admin__:getFanoutMetrics`. `subscribers` is the fan-out
 * **width** one poke/broadcast incurs for this topic — the O(subscribers) cost
 * the auto-elastic relay tier (plan 075) targets — so a single hot topic is
 * visible here long before it becomes a bottleneck.
 */
interface FanoutTopicStat {
    /** `"shape"` = a reactive-query shape (poked from SQLite); `"whisper"` = an ephemeral whisper topic. */
    kind: "shape" | "whisper";
    /** Connected sockets currently subscribed — the fan-out width one flush/broadcast incurs for this topic. */
    subscribers: number;
    /** The shape name (the `defineShape` export) or the whisper topic string. */
    topic: string;
}

/**
 * Running fan-out counters for one delivery path (the reactive shape poke or the
 * whisper broadcast) since this DO instance woke. In-memory and reset on
 * hibernation/restart — the same "since this instance woke" granularity as
 * `getMetrics`/`getFunctionStats`.
 *
 * `socketsIterated` is the O(subscribers) loop cost the relay tier targets;
 * `socketsDelivered` is how many sends were successfully handed to those
 * iterated sockets (the rest were visited but had no matching shape, or were the
 * whisper sender). `totalMs`/`maxMs` are **coarse** wall-clock for the asynchronous
 * shape-poke path only: a Durable Object's clock advances only across I/O, so
 * treat them as directional, not exact. They stay `0` for the synchronous
 * whisper path, which performs no awaited I/O to time.
 */
interface FanoutPathCounters {
    /** Coarse slowest single pass, in ms (shape-poke path only; `0` for whisper). */
    maxMs: number;
    /** Fan-out passes that ran (shape-poke flushes / whisper broadcasts). */
    passes: number;
    /** Widest single pass — the most sockets iterated in one flush/broadcast. */
    peakSocketsIterated: number;

    /**
     * Successful sends to sockets, summed across every pass: one per whisper, and
     * one per shape poke (a poke is several frames, counted once, and only when
     * every frame's `sendFrame` reported success). That is a handoff, not a
     * receipt by the client. A relay counts one per socket-and-shape pair, so its
     * total can exceed its sockets.
     */
    socketsDelivered: number;
    /** Sockets visited, summed across every pass — the O(subscribers) iteration cost. */
    socketsIterated: number;
    /** Coarse summed wall-clock across every pass, in ms (shape-poke path only; `0` for whisper). */
    totalMs: number;
}

/**
 * How much of the shape-poke path's membership work the per-flush cache
 * collapsed. A probe is `(table, effectiveWhere, ids)` and names no socket, so
 * every subscriber whose shape resolves to the same predicate asks the identical
 * question — `served` is exactly the duplicate `SELECT`s the per-socket loop
 * would have issued, and `run / (run + served)` is the fan-out this path
 * actually pays. A deployment where `served` stays near zero has predicates that
 * genuinely vary per identity (RLS on the caller's own id), which is a real
 * answer and not a misconfiguration.
 */
interface ShapeProbeCounters {
    /** Membership probes issued to the store, summed across every flush. */
    run: number;

    /** Membership probes answered from the per-flush cache instead. */
    served: number;
}

/**
 * How much `.global()` shape polling the changelog probe let a tick avoid.
 *
 * Deliberately NOT {@link ShapeProbeCounters}, though both are two numbers: that
 * pair counts store reads against cache hits for ONE question, these count whole
 * membership drains against the `(socket, shape)` pairs a tick never asked about.
 * A shared shape would be structurally assignable in both directions, which is
 * how a panel ends up rendering one under the other's caption; distinct field
 * names make that a compile error rather than a caption to get right.
 */
interface GlobalPollCounters {
    /** Membership drains actually issued to the global backend, summed across every tick. */
    drains: number;

    /** `(socket, shape)` pairs a tick skipped because the global changelog proved their table had not moved. */
    pairsSkipped: number;
}

/**
 * Payload of a `__lunora_admin__:getFanoutMetrics` call: the current per-topic
 * subscriber counts plus the running fan-out counters for each delivery path.
 * The point-in-time `topics`/`peakSubscribers`/`totalConnections` are derived
 * live from `getWebSockets()` + each socket's attachment; the `shapePoke`/
 * `whisper` counters are the in-memory running tallies (reset on hibernation).
 * Feeds the Studio fan-out observability panel — the "you can see it scale"
 * half of plan 075 Phase 1, before any topology change exists.
 */
interface FanoutMetricsResult {
    /** Running `.global()` poll tallies — membership drains issued vs (socket, shape) pairs the changelog let a tick skip. */
    globalPoll: GlobalPollCounters;
    /** Cost ceiling — the hard cap on relays per shard (`LUNORA_MAX_RELAYS`); the relay tier never spawns more, even for a viral shard. */
    maxRelays: number;
    /** Highest current subscriber count across all topics/shapes — the widest single fan-out right now. */
    peakSubscribers: number;
    /** `true` once this shard crossed the promotion threshold and is spreading new connections across relays (plan 075 Phase 2). */
    promoted: boolean;
    /** How many relays new connections are currently spread across (`0` when owner-served). */
    relayCount: number;
    /** Running reactive-shape-poke fan-out counters since this instance woke. */
    shapePoke: FanoutPathCounters;
    /** Running membership-probe run/served tallies since this instance woke — how much the per-flush cache collapsed. */
    shapeProbe: ShapeProbeCounters;
    /** Epoch-ms this instance began collecting (shared with `getMetrics`/`getFunctionStats`). */
    sinceMs: number;
    /** Hottest topics/shapes by current subscriber count, busiest first (capped at {@link DEFAULT_FANOUT_TOPIC_LIMIT}). */
    topics: FanoutTopicStat[];
    /** Live socket count on this shard. */
    totalConnections: number;
    /** Running whisper-broadcast fan-out counters since this instance woke. */
    whisper: FanoutPathCounters;
}

/**
 * One socket's attachment as seen by {@link summarizeFanoutTopics} — the subset
 * of `./types`' `SocketAttachment` the fan-out summary reads (live `shapes` keyed
 * by subscription id, and the joined whisper `topics`). Narrowed so the summary
 * stays a pure, harness-testable function with no dependency on the DO runtime.
 */
interface FanoutAttachmentLike {
    authenticated?: boolean;
    shapes?: Record<string, { name?: string }>;
    whispers?: string[];
}

/** Default cap on the number of hot topics {@link summarizeFanoutTopics} returns, so a deployment with thousands of distinct shapes can't return an unbounded list. */
const DEFAULT_FANOUT_TOPIC_LIMIT = 20;

/** A freshly-zeroed {@link FanoutPathCounters}, for a DO instance waking up. */
const createFanoutCounters = (): FanoutPathCounters => {
    return { maxMs: 0, passes: 0, peakSocketsIterated: 0, socketsDelivered: 0, socketsIterated: 0, totalMs: 0 };
};

/** A freshly-zeroed {@link ShapeProbeCounters}, for a DO instance waking up. */
const createShapeProbeCounters = (): ShapeProbeCounters => {
    return { run: 0, served: 0 };
};

/** A freshly-zeroed {@link GlobalPollCounters}, for a DO instance waking up. */
const createGlobalPollCounters = (): GlobalPollCounters => {
    return { drains: 0, pairsSkipped: 0 };
};

/** Fold one `.global()` poll tick's tallies into the running {@link GlobalPollCounters}. Pure, like {@link recordShapeProbePass}. */
const recordGlobalPollPass = (counters: GlobalPollCounters, drains: number, pairsSkipped: number): GlobalPollCounters => {
    return { drains: counters.drains + drains, pairsSkipped: counters.pairsSkipped + pairsSkipped };
};

/**
 * Fold one flush's probe tallies into the running {@link ShapeProbeCounters}.
 * Pure (a new object, no mutation), like {@link recordFanoutPass}; the caller
 * swaps the stored counters for the result.
 */
const recordShapeProbePass = (counters: ShapeProbeCounters, run: number, served: number): ShapeProbeCounters => {
    return { run: counters.run + run, served: counters.served + served };
};

/**
 * Fold one fan-out pass into a running {@link FanoutPathCounters}, returning the
 * updated counters: bump the pass count, add the iterated/delivered socket
 * totals, and lift the peak-width and slowest-pass high-water marks. Pure (a new
 * object, no mutation) so it stays trivially testable; the caller swaps the
 * stored counters for the result. `ms` is `0` for the synchronous whisper path
 * (nothing awaited to time).
 */
const recordFanoutPass = (counters: FanoutPathCounters, iterated: number, delivered: number, ms: number): FanoutPathCounters => {
    return {
        maxMs: Math.max(counters.maxMs, ms),
        passes: counters.passes + 1,
        peakSocketsIterated: Math.max(counters.peakSocketsIterated, iterated),
        socketsDelivered: counters.socketsDelivered + delivered,
        socketsIterated: counters.socketsIterated + iterated,
        totalMs: counters.totalMs + ms,
    };
};

/**
 * Fold a per-socket list of attachments into the point-in-time half of a
 * {@link FanoutMetricsResult}: current subscriber count per shape (grouped by
 * `defineShape` name) and per whisper topic, the busiest `limit` of them, the
 * peak width across all of them, and the live socket count. Pure — the DO method
 * feeds it `getWebSockets().map(readAttachment)` and merges in the running
 * counters.
 */
const summarizeFanoutTopics = (
    attachments: FanoutAttachmentLike[],
    limit: number = DEFAULT_FANOUT_TOPIC_LIMIT,
): { peakSubscribers: number; topics: FanoutTopicStat[]; totalConnections: number } => {
    const shapeCounts = new Map<string, number>();
    const whisperCounts = new Map<string, number>();
    // Pending sockets carry no subscriptions yet, and they are not live connections either.
    const admitted = attachments.filter((attachment) => attachment.authenticated !== false);

    for (const attachment of admitted) {
        for (const shape of Object.values(attachment.shapes ?? {})) {
            const key = shape.name ?? "(unknown shape)";

            shapeCounts.set(key, (shapeCounts.get(key) ?? 0) + 1);
        }

        for (const topic of attachment.whispers ?? []) {
            whisperCounts.set(topic, (whisperCounts.get(topic) ?? 0) + 1);
        }
    }

    const topics: FanoutTopicStat[] = [
        ...[...shapeCounts].map(([topic, subscribers]): FanoutTopicStat => {
            return { kind: "shape", subscribers, topic };
        }),
        ...[...whisperCounts].map(([topic, subscribers]): FanoutTopicStat => {
            return { kind: "whisper", subscribers, topic };
        }),
    ];

    // Busiest first; ties broken by name so the order is stable across reads.
    topics.sort((a, b) => b.subscribers - a.subscribers || a.topic.localeCompare(b.topic));

    // The peak is the head of the busiest-first list — and it is the FULL list,
    // so the global max survives the `slice(0, limit)` truncation below.
    const peakSubscribers = topics[0]?.subscribers ?? 0;

    return { peakSubscribers, topics: topics.slice(0, limit), totalConnections: admitted.length };
};

export {
    ADMIN_FUNCTION_PREFIX,
    ADMIN_FUNCTIONS,
    createFanoutCounters,
    createGlobalPollCounters,
    createShapeProbeCounters,
    datePrefixRange,
    DEFAULT_FANOUT_TOPIC_LIMIT,
    facetColumn,
    findStorageReferences,
    FLAGS_FUNCTION_PREFIX,
    isVacuousFilterClause,
    listTables,
    MAX_PAGE_SIZE,
    readTablePage,
    recordFanoutPass,
    recordGlobalPollPass,
    recordShapeProbePass,
    RELATION_FUNCTION_PREFIX,
    selectMatchingIds,
    summarizeFanoutTopics,
    summarizeSubscriptions,
};
export type {
    AdvisoriesResult,
    AdvisorProcedure,
    AdvisoryFinding,
    AuditLogResult,
    ColumnMeta,
    CreateWorkflowInstanceResult,
    DeployInfo,
    FacetColumnOptions,
    FacetColumnResult,
    FacetValue,
    FanoutMetricsResult,
    FanoutPathCounters,
    FanoutTopicStat,
    FilterClause,
    FilterOperator,
    FlagEvaluation,
    FlagsResult,
    FunctionCallStat,
    FunctionScanAttribution,
    FunctionStatsResult,
    GlobalPollCounters,
    MaskColumnMetadata,
    MaskPoliciesResult,
    OrderByClause,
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
    ShapeProbeCounters,
    StorageReference,
    StorageReferenceResult,
    StorageRuleMetadata,
    StorageRulesResult,
    StudioFeaturesResult,
    SubscriptionConnection,
    SubscriptionInfo,
    SubscriptionsResult,
    TableColumnsResult,
    TableIndexesResult,
    TableIndexInfo,
    TableInfo,
    TablePage,
    TablesColumnsResult,
    TablesIndexesResult,
    WorkflowInstanceState,
    WorkflowInstanceStatusResult,
    WorkflowMetadata,
    WorkflowsResult,
};
export { isInternalTableName } from "../../../shared/internal-table-name";
