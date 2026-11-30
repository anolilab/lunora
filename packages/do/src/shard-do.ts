import type { DurableObjectStorage } from "@cloudflare/workers-types";
import type { ErrorBody } from "@lunora/errors";
import { isLunoraError, LunoraError, toErrorBody } from "@lunora/errors";
import type {
    AppendRequestLogEntry,
    ContextFetch,
    ContextLogLevel,
    ContextMetrics,
    ContextTracer,
    DatabaseInstrumentation,
    DatabaseTally,
    DatabaseTelemetryDeps,
    FunctionMetricBucket,
    FunctionMetricIndexHit,
    HostTracingLike,
    IssueState,
    IssueStatePatch,
    LogEventInput,
    MetricHistoryOptions,
    QueryStatEntry,
    RequestLogRowValues,
    RequestLogWriteOptions,
    SpanCollection,
    SpanCollector,
    SqlClientLike,
    TallySurface,
    TraceAnchor,
} from "@lunora/observability";
import {
    appendRequestLogRows,
    applyHostRootSpan,
    buildRequestLogRow,
    buildSecurityAudit,
    createDatabaseTally,
    createMetrics,
    createSensitiveScope,
    createSpanCollector,
    createTracedFetch,
    createTracer,
    dispatchRootSpan,
    emitLogEvent,
    emitRequestLogEvent,
    explainIssue,
    foldTraces,
    formatTally,
    instrumentDatabase,
    instrumentSqlClient,
    ISSUE_STATE_TABLE,
    LogBuffer,
    maskSensitiveArgs,
    MetricBuffer,
    NO_SENSITIVE_SCOPE,
    parseLogArgs,
    readErrorIssues,
    readFunctionMetricBuckets,
    readFunctionMetricIndexHits,
    readFunctionMetricsTotals,
    readMetricHistory,
    readQueryMetrics,
    recordAuthEvent,
    recordMetricHistory,
    redactArgs,
    REQUEST_LOG_TABLE,
    resolveTraceAnchor,
    sensitiveNames,
    sensitiveValues,
    SpanBuffer,
    upsertIssueState,
} from "@lunora/observability";
import type { SecretValueHost, ShardHost, SocketHost } from "@lunora/platform";
import { createSecretValueHost, createShardHost, createSocketHost } from "@lunora/platform-cloudflare";
import type {
    AdvisoryFinding,
    CdcChange,
    CdcChangeKey,
    ColumnMeta,
    CreateWorkflowInstanceResult,
    DependencyTracker,
    DurableStreamSink,
    ExportRow,
    FanoutMetricsResult,
    FlagsResult,
    FunctionCallStat,
    GlobalPollCounters,
    ImportShardResult,
    IndexKeyEntry,
    KeyRange,
    LifecycleDispatchInfo,
    LifecycleEvent,
    LiveSocketControlCall,
    MaskPoliciesResult,
    MigrationRunResult,
    MutationDelta,
    QueueMetadata,
    QueuesResult,
    ReactiveCacheOptions,
    ReactorMetadata,
    ReactorState,
    ReadFootprint,
    RelatedPage,
    RelayHost,
    RelayRoomEvent,
    RelayRoomVerdict,
    ReplicaOwnerHost,
    ResolvedShape,
    RlsPoliciesResult,
    RpcRequest,
    ScheduleOutbox,
    SchedulerLike,
    SearchBackfillProgress,
    ShapeDiffCache,
    ShapePokeCursorRow,
    ShapePokePart,
    ShapeProbeCounters,
    ShapeRow,
    ShapeRowOp,
    ShapeSubscriptionQuery,
    ShardRankPageResult,
    ShardSiblingHost,
    ShardSocketLike,
    SocketAttachment,
    SqlExec,
    StorageRulesResult,
    StudioFeaturesResult,
    SubscriptionEnvelope,
    SubscriptionIdentity,
    SubscriptionQuery,
    SubscriptionsResult,
    TableIndexInfo,
    TransactionLimits,
    TransactionLimitWarning,
    TransactionSqlLike,
    TtlSweepSpec,
    VectorBackfillProgress,
    WorkflowInstanceStatusResult,
    WorkflowsResult,
} from "@lunora/shard-engine";
import {
    ADMIN_FUNCTION_PREFIX,
    ADMIN_FUNCTIONS,
    adminTokenExists,
    advanceClientWatermark,
    appendAuditEntry,
    armRestore,
    awaitWsDrain,
    buildPokeFrames,
    buildSettings,
    buildShapeDiff,
    cdcCanVouchFor,
    cdcForkedError,
    cdcTouchesTables,
    cdcTrimmedError,
    clearCapturedMail,
    clearCompanionSignatures,
    clearQueueMessages,
    CompanionMemo,
    ConflictError,
    createAdminTokenRecord,
    createDependencyTracker,
    createFanoutCounters,
    createGlobalPollCounters,
    createReadFootprint,
    createRelayLink,
    createReplicaLink,
    createShapeDiffCache,
    createShapeProbeCounters,
    cursorBelowRetainedFloor,
    DATA_MIGRATION_STATE_TABLE,
    DEFAULT_MAX_RELAYS,
    deleteGlobalShapeSnapshot,
    deleteGlobalShapeSnapshotsForConnection,
    deleteShapePokeCursor,
    deleteShapePokeCursorsForConnection,
    deltaTableFor,
    diffGlobalMembership,
    DurableStreamRunner,
    envOptionalPositiveInt,
    envPositiveInt,
    FLAGS_FUNCTION_PREFIX,
    gateReplicaDispatch,
    GlobalPollTick,
    globalShapeReadKey,
    handleReplicaControl,
    isDevEnvironment,
    isLossyBody,
    isTtlExpired,
    listAdminTokens,
    listReactorStates,
    listTables,
    MAX_PAGE_SIZE,
    mergeChangedKeys,
    migrateClientWatermark,
    minCdcReplayableSeq,
    minCdcSeq,
    minShapePokeCursor,
    nextTtlExpiry,
    OwnerRelay,
    parseExportShardArgs,
    parseImportShardArgs,
    projectColumns,
    quoteIdentifier,
    ReactiveCache,
    reactiveCacheKey,
    reactorNeedsRun,
    readBookmark,
    readCdcChangeKeys,
    readCdcChanges,
    readCdcCursor,
    readClientWatermark,
    readDeployInfo,
    readGlobalShapeSnapshot,
    readIdempotent,
    readMigrationStatus,
    readQueueMessageById,
    readReactorState,
    readShapePokeCursor,
    readTablePage,
    recordCapturedMail,
    recordChangedKeys,
    recordFanoutPass,
    recordGlobalPollPass,
    recordQueueMessages,
    recordShapeProbePass,
    RELATION_FUNCTION_PREFIX,
    RELAY_SIGNATURE_HEADER,
    RelayMember,
    revokeAdminTokenRecord,
    runSocketPool,
    SCAN_DEP,
    selectExpiredIds,
    selectMatchingIds,
    selectShapeRows,
    ShardRunner,
    siblingSecretOf,
    stableStringify,
    stableWireKey,
    subscriptionFrames,
    summarizeFanoutTopics,
    summarizeSubscriptions,
    TransactionHeadroomTracker,
    trimIdempotent,
    trySendFrame,
    UNVOUCHABLE_DEP,
    VECTOR_BACKFILL_MAX_PAGES,
    verifyAdminTokenDigest,
    verifySiblingBody,
    writeGlobalShapeSnapshot,
    writeIdempotent,
    writeReactorState,
    writeShapePokeCursor,
    writeShapePokeCursors,
    writeTouchesMemo,
} from "@lunora/shard-engine";
import { decodeWire, encodeWire, isPlainObject, needsWireEncoding } from "@lunora/wire";
import type { DrizzleSqliteDODatabase } from "drizzle-orm/durable-sqlite";
import { drizzle as drizzleDO } from "drizzle-orm/durable-sqlite";

import { ADMIN_SIGNAL_HEADER, isValidAdminTokenName, verifyAdminSignal } from "../../../shared/admin-token";
import { ADMIN_TOKEN_SCOPES, isAdminTokenScope } from "../../../shared/admin-token-scope";
import type { BatchEntry } from "../../../shared/batch-wire";
import { MAX_BATCH_ENTRIES } from "../../../shared/batch-wire";
import { canonicalClaims, claimsFingerprint } from "../../../shared/claims-fingerprint";
import { constantTimeEqual } from "../../../shared/constant-time-equal";
import { DISPATCH_DECLINED_HEADER, DISPATCH_IN_PROGRESS } from "../../../shared/dispatch-claim";
import type { ErrorDetail } from "../../../shared/error-detail";
import {
    describeError,
    describeInternal,
    encodeErrorDetail,
    ERROR_DETAIL_HEADER,
    findLoggedError,
    WANT_ERROR_DETAIL_HEADER,
} from "../../../shared/error-detail";
import { evictOldestEntry } from "../../../shared/evict-oldest";
import { decodeIdentityExpiryHeader, decodeUserIdHeader, dropExpiredCredentialSocket, isIdentityExpired } from "../../../shared/identity-header";
import { jsonResponse } from "../../../shared/json-response";
import {
    encodeLiveFrame,
    LIVE_CONNECT_PATH,
    LIVE_CONNECTION_HEADER,
    LIVE_CONTROL_PATH,
    LIVE_PUBLISH_PATH,
    LIVE_SSE_HEADERS,
    liveSubscriptionKey,
    MAX_LIVE_CONTROL_KEY_LENGTH,
    ROOM_TOPIC_PREFIX,
    SOCKET_TOPIC_PREFIX,
} from "../../../shared/live-stream";
import type { LogSinkContext } from "../../../shared/log-event";
import type { LogFields } from "../../../shared/log-fields";
import type { MetricEvent } from "../../../shared/metric-event";
import { ORIGIN_PAYWALL_APPLIED, ORIGIN_PAYWALL_HEADER } from "../../../shared/origin-paywall";
import { buildTraceparent, LUNORA_ATTR, parseTraceparent } from "../../../shared/otlp";
import { PAGE_DELTA_CAPABILITY } from "../../../shared/page-result";
import { RAY_ID_HEADER } from "../../../shared/ray-id";
import { BATCH_END_FRAME, BATCH_START_FRAME, REFRESH_BATCH_CAPABILITY } from "../../../shared/refresh-batch";
import { holderConnectionId, parseRelayName } from "../../../shared/relay-name";
import { parseReplicaName } from "../../../shared/replica-name";
import { SAMPLE_ERRORS_HEADER } from "../../../shared/sampling";
import { IDENTITY_CHANGED_CLOSE_REASON, IDENTITY_STALE_CLOSE_CODE, SOCKET_REAUTH_PATH, SOCKET_REVALIDATE_MS } from "../../../shared/socket-reauth";
import type { SpanEvent, SpanHandle } from "../../../shared/span-event";
import { SCHEDULED_FOR_HEADER } from "../../../shared/system-dispatch-headers";
import { resolveWorkflowHandle } from "../../../shared/workflow-binding";
import { adminSocketBinding, verifyWsAdminToken } from "../../../shared/ws-admin-token";
import {
    ADMIN_WILDCARD,
    batchedTableLookup,
    readAdminAuditLog,
    readAdminDurableSignal,
    readAdminFacetColumn,
    readAdminIssues,
    readAdminRequestLog,
    readAdminRunSql,
    readAdminStorageOrphans,
    readAdminStorageReferences,
} from "./admin-readers";
import type {
    QueueBindingHandle,
    RunShardApplyCdcArgs,
    RunShardApplyCdcResult,
    RunShardBulkRowArgs,
    RunShardBulkRowResult,
    RunShardCdcSyncArgs,
    RunShardExportArgs,
    RunShardFindRelatedArgs,
    RunShardImportArgs,
    RunShardMigrationArgs,
    RunShardRankBeforeArgs,
    RunShardRankPageArgs,
    RunShardWriteArgs,
    RunShardWriteResult,
    WorkflowBindingHandle,
} from "./admin-rpc-args";
import {
    bookmarkHeaders,
    buildTestMailInput,
    cdcSuffix,
    dispatchSpanKey,
    extractBearerToken,
    parseApplyCdcArgs,
    parseAssigneeArgument,
    parseBaselineSeqHeader,
    parseBulkDeleteArgs,
    parseBulkPatchArgs,
    parseCdcSyncArgs,
    parseClearTableArgs,
    parseClientSeqHeader,
    parseCreateWorkflowInstanceArgs,
    parseEmit,
    parseFindRelatedArgs,
    parseGetWorkflowInstanceStatusArgs,
    parseIdentityHeader,
    parseIssueHash,
    parsePositiveInt,
    parseRankBeforeArgs,
    parseRankPageArgs,
    parseRecordAuthEventArgs,
    parseRecordContainerEventArgs,
    parseRecordImportAuditArgs,
    parseRecordMailArgs,
    parseRecordQueueMessageArgs,
    parseReleaseShardRegistrationArgs,
    parseReplayQueueMessageArgs,
    parseRunAsArgs,
    parseRunMigrationArgs,
    parseSampleErrorsHeader,
    parseSampleRate,
    parseScheduleOutboxEntryArgs,
    parseSendQueueMessageArgs,
    parseSendWorkflowEventArgs,
    parseSeverityArgument,
    parseTablePageFilters,
    parseTablePageOrderBy,
    parseWriteRowArgs,
    sampleHit,
    setsIntersect,
    tablesFromDeps,
    toWorkflowInstanceError,
    toWorkflowInstanceState,
} from "./admin-rpc-args";
import type { RearmAdmission } from "./alarm-rearm-breaker";
import {
    admitRearm,
    ALARM_REARM_WINDOW_MS,
    alarmRearmLimitFrom,
    ensureRearmWindowTable,
    estimateRearms,
    peekRearms,
    readRearmWindow,
    recoveryWakeAt,
    writeRearmWindow,
} from "./alarm-rearm-breaker";
import { buildBatchEntryRequest } from "./batch";
import CdcMeta from "./cdc-meta";
import { CdcRetentionRunner } from "./cdc-retention";
import { deliveryAccessDenied, isDeliveryAccessDenied } from "./delivery-access-denied";
import type { DeliveryAuthorization, DeliveryAuthorizationRequest, DeliveryPermit } from "./delivery-authorization";
import { DeliveryFence, validDeliveryPermit } from "./delivery-authorization";
import type { StmtSample } from "./function-metrics";
import { FunctionMetrics, MAX_STMT_SAMPLES_PER_DISPATCH } from "./function-metrics";
import { handleImportSessionRpc } from "./import-session-rpc";
import type { InFlightClaim } from "./in-flight-claims";
import { InFlightClaims } from "./in-flight-claims";
import ScheduleOutboxRunner from "./schedule-outbox";
import { ensureScheduleRateTable, readScheduleRateWindow, scheduleRateLimitFrom, writeScheduleRateWindow } from "./schedule-rate-breaker";
import { resolveSchemaHistoryRead } from "./schema-history-reads";
import ShardRegistration from "./shard-registration";
import type { SubscriptionMemo } from "./socket-table-index";
import { SocketTableIndex } from "./socket-table-index";
import SubscriptionFailureLatch from "./subscription-backoff";
import watchPendingWork from "./unawaited-work";

/**
 * A named admin token cannot manage tokens (or it could mint its own successor),
 * rewind a shard to before its revocation, or act as an arbitrary user. The
 * `record*` ops are the framework's own telemetry sinks, called under the root
 * token; a named token could only use them to forge auth or delivery history.
 * Its writes cannot reach the token table either way: every admin write goes
 * through the schema-aware writer, and a `__` table can never be declared.
 */
const ROOT_ONLY_ADMIN_OPS: ReadonlySet<string> = new Set([
    ADMIN_FUNCTIONS.createAdminToken,
    ADMIN_FUNCTIONS.listAdminTokens,
    ADMIN_FUNCTIONS.pitrRestore,
    ADMIN_FUNCTIONS.recordAuthEvent,
    ADMIN_FUNCTIONS.recordContainerEvent,
    ADMIN_FUNCTIONS.recordMail,
    ADMIN_FUNCTIONS.recordQueueMessage,
    ADMIN_FUNCTIONS.revokeAdminToken,
    ADMIN_FUNCTIONS.runAs,
    ADMIN_FUNCTIONS.verifyAdminToken,
]);

const SHA256_HEX_RE = /^[0-9a-f]{64}$/u;

/**
 * Client→server text frame the runtime answers with {@link WS_KEEPALIVE_PONG}
 * via the DO Hibernation API's auto-response — see {@link ShardDO.armWebSocketKeepalive}.
 * The exchange never wakes the Durable Object, so an idle subscription socket
 * stays alive across hibernation without a billable request. Clients send this
 * payload on their heartbeat instead of an app-level ping.
 */

/**
 * The success envelope for every admin RPC.
 *
 * `jsonResponse` is plain `Response.json`, and admin handlers return values read
 * straight out of the row store — `decodeDocJson` hands back a real `bigint` for
 * a `v.bigint()` column and a real `ArrayBuffer` for `v.bytes()`. Uncoded, the
 * first throws `TypeError: Do not know how to serialize a BigInt` (a whole shard
 * export 500s) and the second flattens to `{}` in a consumer's backup. Wrapping
 * the envelope once here covers every handler rather than leaving each to
 * remember; `createShardClient` already runs `decodeWire(body.result)` on every
 * admin call (`@lunora/runtime`'s `shard-client`), and both codecs are the
 * identity on pure-JSON payloads, so nothing else changes shape.
 */
const adminResponse = (result: unknown): Response => jsonResponse({ result: encodeWire(result) }, 200);

const wireEncodeFailure = (error: unknown): LunoraError =>
    new LunoraError("WIRE_ENCODE_FAILED", error instanceof Error ? error.message : String(error), { cause: error });

/**
 * Wire-encode a dispatch's return value, turning the codec's refusal into a
 * coded, non-redacted `WIRE_ENCODE_FAILED` so the handler author sees WHICH
 * value it choked on.
 *
 * `encodeWire` rejects any non-plain object (a `Decimal`, an ORM entity, a
 * `Temporal.*`, `RegExp`, `Headers`) and anything nested past its depth cap. Left
 * as the bare `TypeError`/`RangeError` it raises, the dispatch mapper classes it
 * as an unrecognized throw and answers a redacted `RPC_FAILED` 500 — the message
 * naming the offending constructor reaching nobody.
 *
 * A mutation calls this from INSIDE its transaction (see
 * {@link ShardDO.commitMutationBookkeeping}), which is the load-bearing part. The
 * encode used to happen only in the dedup write, wrapped in that method's
 * best-effort `catch`, and then again on the response AFTER the transaction had
 * committed — so an unencodable return committed its writes, wrote no dedup row,
 * and answered 500. `RPC_FAILED` is not a transient code, so the client dropped
 * the write as failed while the effect stood, and a retry re-applied it.
 *
 * It always takes a copy: a mutation's response is serialized AFTER the commit,
 * where the live object would read its getters a second time, and a value that
 * has since turned unencodable (a bigint) would fail the reply of a write that
 * already stands.
 */
/** Whether a re-subscribe asks for the subscription already registered. Args are wire-decoded (bigint, Date, bytes), which `stableStringify` refuses. */
const isSameSubscription = (previous: SubscriptionQuery | undefined, query: SubscriptionQuery): boolean =>
    previous !== undefined && previous.functionPath === query.functionPath && stableWireKey(previous.args ?? {}) === stableWireKey(query.args ?? {});

const encodeDispatchResult = (result: unknown): unknown => {
    try {
        return encodeWire(result);
    } catch (error: unknown) {
        throw wireEncodeFailure(error);
    }
};

/**
 * The query and action form of {@link encodeDispatchResult}. Every consumer
 * stringifies the result straight away, and for a value `needsWireEncoding`
 * clears that string is the same either way, so the deep copy `encodeWire` would
 * build only to be serialized is skipped.
 */
const encodeReadResult = (result: unknown): unknown => {
    try {
        return needsWireEncoding(result) ? encodeWire(result) : result;
    } catch (error: unknown) {
        throw wireEncodeFailure(error);
    }
};

/**
 * The ingress half of {@link adminResponse}, so a payload this shard exported
 * can be handed straight back — `cdcSync` → `applyCdc`, `exportShard` →
 * `importShard` — with its `bigint`/bytes intact. Identity for pure-JSON args,
 * so every other op is unaffected.
 * @throws LunoraError `BAD_REQUEST` when the args are malformed — `decodeWire` raises a bare `RangeError` past its depth / bigint-digit bounds, and these are caller-supplied, so that is a 400 rather than the unmapped 500 it would otherwise become
 */
const decodeAdminArgs = (rawArgs: Record<string, unknown>): Record<string, unknown> => {
    let decoded: unknown;

    try {
        decoded = decodeWire(rawArgs);
    } catch {
        throw new LunoraError("BAD_REQUEST", "malformed admin RPC arguments");
    }

    // Decoding can change the SHAPE, not just the leaves: a top-level tagged
    // `undefined` decodes to a primitive and a root array stays an array.
    // Handlers index `args` before validating it, so the object-ness has to be
    // re-established here rather than assumed from the parameter type.
    if (decoded === null || typeof decoded !== "object" || Array.isArray(decoded)) {
        throw new LunoraError("BAD_REQUEST", "malformed admin RPC arguments");
    }

    return decoded as Record<string, unknown>;
};

/*
 * The admin-only AI code is imported on first use. A shard pays to parse every
 * module it imports on cold start, and most shards never serve these RPCs.
 */
const loadSqlAssistant = () => import("../../../shared/sql-assistant");
const loadAiOptIn = () => import("../../../shared/ai-opt-in");

/** The empty answer of {@link ShardDO.sensitiveArgNames}: a function with no `v.sensitive` argument. */
const NO_SENSITIVE_ARGS: ReadonlySet<string> = new Set<string>();

/**
 * The scrub scope of one invocation: the structural projection of
 * `@lunora/observability`'s `SensitiveScope`, declared here so generated code can
 * name it without depending on observability (see {@link ShardDO.openSensitiveScope}).
 */
interface SensitiveScope {
    /** Admit more values and marked property names into the invocation (a composed call's marked arguments). */
    add: (values: ReadonlyArray<string>, names?: ReadonlyArray<string>) => void;
    /** Mark the dispatch settled; the values outlive it only while a record opened under the scope is still held. */
    clear: () => void;
    /** Scrub a field bag; `undefined` passes through. */
    fields: <T extends Record<string, unknown> | undefined>(bag: T) => T;
    /** Keep the values for a record opened under the scope and not yet written. Returns the release. */
    hold: () => () => void;

    /**
     * Scrub a telemetry name (an event, span or metric name, or a plain log message). A name that is exactly a
     * marked property name masks whole; any other name is scrubbed as free text.
     */
    name: (name: string) => string;
    /** Scrub a free-text string. */
    text: (text: string) => string;
    /** Scrub one structured value. */
    value: <T>(value: T) => T;
}

const WS_KEEPALIVE_PING = "lunora-ping";
/** Canned reply the runtime returns for {@link WS_KEEPALIVE_PING}; never reaches a message handler. */
const WS_KEEPALIVE_PONG = "lunora-pong";

/**
 * The outbound frame a `defineWebSocket` handler's `send`/`broadcast` writes:
 * the route's wire-encoded message tagged with the reserved route topic. The
 * client's `connectWebSocket` decodes it back to the typed message. Module-level
 * (not a method) because it holds no DO state.
 */
const socketFrame = (topic: string, data: unknown): string => {
    // eslint-disable-next-line unicorn/no-null -- an undefined payload is delivered as an explicit JSON `null`, mirroring `broadcastWhisper`
    const dataJson = JSON.stringify(encodeWire(data ?? null));

    return `{"type":"message","topic":${JSON.stringify(topic)},"data":${dataJson}}`;
};

/**
 * Hard ceiling on a single inbound WS frame — 1Mi UTF-16 code units for a text
 * frame, 1 MiB for a binary one. Every subscription envelope the protocol defines
 * (`connect` / `subscribe` / `unsubscribe` / a mutator push) is kilobytes at most;
 * without an explicit cap the only bound is the platform's own per-message limit,
 * which is orders of magnitude larger than anything legitimate and leaves a decode
 * + `JSON.parse` of that size reachable per frame.
 *
 * Named UNITS, not BYTES: a text frame is measured with `String.length`, so an
 * all-astral-plane payload is up to ~4x this in bytes. That is the intended
 * trade — counting real bytes means encoding the string first, which is the exact
 * work the cap exists to avoid. It bounds the parse, not the wire.
 */
const MAX_WS_FRAME_UNITS = 1024 * 1024;

/** Abort can arrive from unsubscribe or socket close while a stream awaits its next chunk. */
const isStreamCancelled = (controller: AbortController): boolean => controller.signal.aborted;

/**
 * Ceiling on sockets that upgraded without a credential and have not sent `connect`.
 * Sized for a reconnect storm after a deploy, when every client on a gated shard is
 * pending at once; past it an unauthenticated upgrade is refused with 503.
 */
const MAX_PENDING_SOCKETS = 1024;

/**
 * How long a pending socket may go without its `connect` frame. Enforced when the next
 * unauthenticated upgrade arrives, or when a late `connect` frame does, not by a timer: a
 * hibernating shard runs no timers, and a quiet shard has no capacity to relieve.
 * ponytail: a pending socket on a quiet shard lingers until the next upgrade; it holds a slot, not work.
 */
const PENDING_CONNECT_DEADLINE_MS = 10_000;

/** `authenticated: false` only on a pending socket, so the attachment budget is spent only when the flag matters. */
const pendingAttachment = (authenticated: boolean, now: number): { authenticated?: false; pendingSince?: number } =>
    authenticated ? {} : { authenticated: false, pendingSince: now };

/**
 * Close a socket that failed the credential gate: an `UNAUTHENTICATED` error
 * frame, then `4003`. The close is server-initiated, so the runtime runs no
 * `webSocketClose`; the caller drops the socket's live-socket entry first
 * (see `refusePendingSocket`).
 */
const refuseUnauthenticatedSocket = (ws: ShardSocketLike): void => {
    try {
        ws.send(
            JSON.stringify({
                error: { code: "UNAUTHENTICATED", message: "session token required in the connect frame" },
                type: "error",
            }),
        );
        ws.close?.(4003, "unauthenticated");
    } catch {
        /* socket already gone */
    }
};

/** The client-visible `why`/`hint` of a non-redacted error body (a redacted body carries neither), for an error frame. */
type ErrorBodyDetail = Pick<ErrorBody, "hint" | "why">;

const errorBodyDetail = ({ hint, why }: ErrorBodyDetail): ErrorBodyDetail => {
    return {
        ...(why === undefined ? {} : { why }),
        ...(hint === undefined ? {} : { hint }),
    };
};

const reportStreamError = (ws: ShardSocketLike, id: string, error: unknown, logMessage: string): void => {
    // Keep developer-facing non-internal errors; redact unexpected errors.
    const { body, redacted } = toErrorBody(error, { fallbackCode: "INTERNAL_SERVER_ERROR", redactedMessage: "internal error" });

    if (redacted) {
        // eslint-disable-next-line no-console -- server-side diagnostic for an internal/unhandled stream error
        console.error(`[@lunora/do] ${logMessage}:`, error);
    }

    trySendFrame(ws, JSON.stringify({ error: { code: body.code, message: body.message, ...errorBodyDetail(body) }, id, type: "error" }));
};

/** Get the per-socket `Map` stored under `ws` in `store`, creating it on first use. */
const socketMap = <V>(store: WeakMap<ShardSocketLike, Map<string, V>>, ws: ShardSocketLike): Map<string, V> => {
    let map = store.get(ws);

    if (!map) {
        map = new Map<string, V>();
        store.set(ws, map);
    }

    return map;
};

/**
 * The sink surface the DO hands its three signals to: `ctx.log` lines, `ctx.trace`
 * spans, and `ctx.metrics` measurements. Structurally compatible with
 * `@lunora/runtime`'s `ObservabilitySink` without taking a dependency on it.
 */
interface TelemetrySink {
    /**
     * Ship anything the sink has buffered, now. Called at the end of every
     * dispatch (and of an alarm / socket message), so a batching sink — which
     * exports one request per invocation instead of one per event — is never left
     * holding telemetry a quiet shard would sit on indefinitely. Optional: a
     * non-buffering sink simply omits it. Mirror of `@lunora/runtime`'s
     * `ObservabilitySink.flush`.
     */
    flush?: (context?: LogSinkContext) => void;

    /**
     * **Opt-in, EXPERIMENTAL, default off.** When `true`, each `ctx.trace` span is
     * ALSO emitted as a Cloudflare **custom span** (`tracing.enterSpan` from
     * `cloudflare:workers`, GA 2026-06-16) so it nests inside CF's native trace
     * tree on the hosted path — capability-probed, and a safe no-op off-CF / on an
     * older compat date / when unsampled. This only ADDS a CF-side span; the
     * `onSpan` event below (our `SpanBuffer`/`otlpSink`) is unchanged and stays the
     * source of truth. Where the runtime has them, failures also get a native
     * `recordException` and the `ctx.span` wide event is mirrored onto
     * `tracing.getActiveSpan()` (the invocation root). The bridge is now
     * workerd-validated as available and side-effect-free inside a real DO (our
     * recorded spans stay intact); CF's
     * exported parent-linking under sampling is still unverified, so it stays
     * EXPERIMENTAL. Mirror of `@lunora/runtime`'s `ObservabilitySink`
     * `fuseCloudflareTraces`; see {@link createTracer} for the double-export caveat.
     */
    fuseCloudflareTraces?: boolean;

    /**
     * Detail level for automatic `ctx.db` instrumentation — and for the
     * action-only `ctx.sql` (Hyperdrive), which rides the same knob with its own
     * `sql.*` tally. Default `"summary"` —
     * aggregate counters folded onto the dispatch's root span when one is recorded,
     * so cost does not grow with call count and an uninstrumented handler still
     * emits nothing extra. Mirror of `@lunora/runtime`'s `ObservabilitySink`.
     */
    instrumentDatabase?: DatabaseInstrumentation;

    /**
     * **Opt-in, default off.** Durable per-minute `ctx.metrics.*` rollups written to
     * the reserved per-shard SQLite table (the Studio's local trend chart). Off by
     * default because every measurement then costs a durable SQLite write on the
     * request path — the live cross-instance path is `onMetric`, this is only the
     * local convenience. An object tunes the caps (`maxSeries` / `retentionBuckets`);
     * `true` uses the built-in defaults. Mirror of `@lunora/runtime`'s
     * `ObservabilitySink`.
     */
    metricHistory?: boolean | MetricHistoryOptions;
    onLog?: (event: LogEventInput, context?: LogSinkContext) => void;
    onMetric?: (event: MetricEvent, context?: LogSinkContext) => void;
    onSpan?: (event: SpanEvent, context?: LogSinkContext) => void;

    /**
     * Whether `ctx.fetch` is instrumented — a CLIENT span per outbound call plus
     * W3C `traceparent` propagation to the callee. Default on; set `false` to get
     * the bare platform `fetch`, or an object to control which destinations
     * receive trace context. Mirror of `@lunora/runtime`'s `ObservabilitySink`.
     */
    traceFetch?: boolean | { propagate?: ((url: URL) => boolean) | boolean };
}

/**
 * Memoized resolution of CF's `tracing` namespace, or `undefined` when custom
 * spans are unavailable. Backs the opt-in `makeTracer` Cloudflare custom-spans
 * bridge (see {@link createTracer}).
 *
 * Deliberately a guarded DYNAMIC import, not a top-level
 * `import { tracing } from "cloudflare:workers"`. A static named import of
 * `tracing` would be a module link-time dependency — on a compat date predating
 * custom spans the binding may not exist, and `@lunora/do` is also imported in
 * plain Node (the `@lunora/testing` harness), where `cloudflare:workers` cannot
 * resolve at all. The dynamic import runs ONLY when the bridge is enabled
 * (default off), and its `catch` turns any absence into a safe `undefined`.
 * `enterSpan` is additionally feature-probed (`typeof … === "function"`) so an
 * older runtime exposing a partial `tracing` still no-ops rather than throwing.
 *
 * Resolved at most once per isolate and cached (including the "unavailable"
 * verdict), so the import cost is paid a single time.
 */
let cloudflareTracingResolved = false;

let cloudflareTracing: HostTracingLike | undefined;

const resolveHostTracing = async (): Promise<HostTracingLike | undefined> => {
    if (!cloudflareTracingResolved) {
        cloudflareTracingResolved = true;

        try {
            const cloudflareModule = (await import("cloudflare:workers")) as { tracing?: unknown };
            const candidate = cloudflareModule.tracing;

            cloudflareTracing =
                candidate !== null && typeof candidate === "object" && typeof (candidate as HostTracingLike).enterSpan === "function"
                    ? (candidate as HostTracingLike)
                    : undefined;
        } catch {
            // Off-Cloudflare (e.g. the Node test harness) or a runtime without the
            // module — custom spans simply aren't available. A safe no-op.
            cloudflareTracing = undefined;
        }
    }

    return cloudflareTracing;
};

/**
 * Structural shape of the `ctx.log` logger the DO builds (see the server
 * `LunoraLogger`). Declared locally so `@lunora/do` takes no dependency on
 * `@lunora/server`; the overloaded public method type lives there.
 */
interface ContextLogger {
    debug: (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;

    /**
     * Emit a **structured event** — OTel's Events API — rather than a log line.
     *
     * The difference is what carries the meaning. A log line's payload is its
     * message: prose, written for a human, free to be reworded next week. An
     * event's payload is its `fields` under a stable `name`, written for a query.
     * Only the second can answer "how many checkouts failed, by plan, this hour"
     * without a substring search over English.
     *
     * On the wire this sets OTel's `LogRecord.eventName` (plus the `event.name`
     * attribute for collectors predating that field), so any OTLP backend
     * recognises it without Lunora-specific configuration.
     */
    event: (name: string, fields?: LogFields) => void;
    fatal: (...args: unknown[]) => void;
    info: (...args: unknown[]) => void;
    log: (...args: unknown[]) => void;
    trace: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
    with: (fields: LogFields) => ContextLogger;
}

/**
 * The only part of a trace anchor an alarm-path log site needs: the id it files
 * the line under.
 *
 * Declared here as a structural projection rather than re-exporting
 * `@lunora/observability`'s `TraceAnchor`, because `@lunora/do` deliberately
 * does not re-export observability (see this package's index) and the generated
 * shard — which forwards this value into `recordExternalSourceError` — must be
 * able to name the type without taking on that dependency. A real `TraceAnchor`
 * satisfies it, so internal callers pass theirs unchanged.
 */
interface TraceRefLike {
    traceId: string;
}

/**
 * Minimal projection of `DurableObjectState` that the ShardDO base requires.
 * Declared structurally so unit tests can pass in plain object doubles
 * without depending on the workers runtime.
 *
 * NOTE on hibernation attachments: the Workers runtime exposes
 * `serializeAttachment(value)` and `deserializeAttachment()` as methods on
 * the **WebSocket itself**, not on the DO state. The mock-based test suite
 * historically modeled them on the state — that has been corrected; the
 * production code now matches the workerd shape.
 */
interface ShardDOState {
    /** Abort + restart the DO — used to apply a native PITR restore immediately (`ctx.abort()`). */
    abort?: (reason?: string) => void;

    acceptWebSocket: (ws: WebSocket, tags?: string[]) => void;

    /**
     * Concurrency-blocking gate — `state.blockConcurrencyWhile(fn)` delays
     * the next fetch dispatch until `fn` resolves. Used by
     * {@link ShardDO.runInTransaction} to serialize the whole transaction span
     * against concurrent RPCs, so the handler's reads and writes are isolated
     * from other in-flight handlers on the same DO.
     */
    blockConcurrencyWhile?: <T>(callback: () => Promise<T>) => Promise<T>;

    /**
     * Loopback bindings to the Worker's own top-level exports (`ctx.exports`) —
     * where Cloudflare exposes the workflows and agents declared in wrangler
     * `exports`, keyed by class name. Absent off Cloudflare.
     */
    exports?: unknown;
    getWebSockets: (tag?: string) => WebSocket[];

    /**
     * Optional pointer to the DO instance id so we can detect `__root__`.
     *
     * `jurisdiction` is the Cloudflare data-residency the id was minted under
     * (`env.SHARD.jurisdiction("eu").idFromName(...)`), preserved on the id
     * itself. It is the ONLY place a DO can learn its own residency, and the
     * DO→DO tiers need it: a sibling resolved off the raw namespace binding is
     * a different object entirely.
     */
    id?: { jurisdiction?: string; name?: string };

    /**
     * Register a constant ping/pong auto-response so the runtime answers a
     * known keepalive frame on a hibernated socket WITHOUT waking this DO (no
     * billable request, no dispatch). Optional: absent in the unit harness and
     * older runtimes, present on the real `DurableObjectState`.
     */
    setWebSocketAutoResponse?: (pair: WebSocketRequestResponsePair) => void;
    storage: {
        /** Native PITR (≤30 days): bookmark for a past `time`. Absent in local dev. */
        getBookmarkForTime?: (time: Date | number) => Promise<string>;
        /** Native PITR: bookmark for the object's current state. Absent in local dev. */
        getCurrentBookmark?: () => Promise<string>;
        /** Native PITR: arm a restore to `bookmark` on next restart; returns the undo bookmark. */
        onNextSessionRestoreBookmark?: (bookmark: string) => Promise<string>;

        /**
         * Arm the DO's single alarm to fire at `scheduledTime` (ms epoch),
         * waking {@link ShardDO.alarm}. Used by the global-shape poll loop.
         * Optional: present on the real runtime, absent in the unit harness
         * (where the poll loop degrades to seed-only).
         */
        setAlarm?: (scheduledTime: Date | number) => Promise<void>;
        sql: {
            [key: string]: unknown;

            /**
             * Current size of the SQLite database in bytes. Backed by a real
             * getter on the runtime — read on every access.
             */
            readonly databaseSize?: number;

            /**
             * Run a SQL statement without parameters. The runtime exposes this as
             * `state.storage.sql.exec(...)`; {@link ShardDO.runInTransaction} also
             * probes for it to confirm the handler will have a SQL connection.
             */
            exec?: (query: string) => unknown;
        };
    };
    /** Defer work past the response — used by `flushChangedTables` to keep the response path snappy. */
    waitUntil?: (promise: Promise<unknown>) => void;
}

/**
 * Subset of the Workers `WebSocket` interface that exposes the hibernation
 * attachment methods. We type these structurally so the unit tests can pass
 * a plain object that satisfies the same contract — the real runtime adds
 * them to every socket returned via the Hibernation API.
 *
 * Note: `WebSocket` in `@cloudflare/workers-types` already declares these
 * methods as required. We deliberately do NOT extend that type — at runtime
 * inside `workerd` they're always present, but the unit tests pass plain
 * `WebSocket`-shaped objects that may not have them. The intersection here
 * is informational; the runtime calls are guarded with optional chaining.
 */
interface HibernatableWebSocket {
    deserializeAttachment?: () => unknown;
    serializeAttachment?: (value: unknown) => void;
}

/**
 * Result of re-running a subscription's query. `tables` is the set of tables
 * the query touched (discovered at runtime via the db adapter's `onRead`
 * hook) — the shard uses it to decide which writes should trigger a re-run.
 */
interface SubscriptionOutcome {
    /**
     * Set only by an executor whose ctx routes every caller read through
     * {@link ShardDO.noteIdentityRead}. Absent, the run is assumed to depend on
     * the caller, so its path never shares a run across identities.
     */
    identityTracked?: boolean;

    /**
     * Index slices the run was provably confined to, per table — see
     * {@link SubscriptionMemo.ranges}. Absent when the run reported no
     * narrowable read.
     */
    ranges?: Map<string, KeyRange[]>;
    result: unknown;
    tables: Set<string>;
}

/** One in-flight reactive run other sockets may join; `leader` is the starting socket's full identity key when the run was keyed without it. */
interface SharedReactiveRun {
    leader?: string;
    pending: Promise<SubscriptionOutcome | null>;
}

/**
 * `record[key]` only when `record` holds it itself. Keys are client-chosen subscription ids, and
 * a plain read of `constructor` or `toString` answers with an inherited function.
 */
const ownEntry = <T>(record: Record<string, T> | undefined, key: string): T | undefined =>
    record !== undefined && Object.hasOwn(record, key) ? record[key] : undefined;

/** Store `value` as `record`'s own `key`: assigning to a `__proto__` key would replace the record's prototype instead. */
const setEntry = <T>(record: Record<string, T>, key: string, value: T): void => {
    Object.defineProperty(record, key, { configurable: true, enumerable: true, value, writable: true });
};

/** Remove `key` from an optional attachment record, returning what it held so a failed write can put it back. */
const takeEntry = <T>(record: Record<string, T> | undefined, key: string): T | undefined => {
    const value = ownEntry(record, key);

    if (record !== undefined && value !== undefined) {
        Reflect.deleteProperty(record, key);
    }

    return value;
};

/** Undo {@link takeEntry} after the attachment write it prepared failed. */
const restoreEntry = <T>(record: Record<string, T> | undefined, key: string, value: T | undefined): void => {
    if (record !== undefined && value !== undefined) {
        setEntry(record, key, value);
    }
};

/** The run key's identity slot for a path proven not to read its caller; a bare string never collides with an encoded identity object. */
const IDENTITY_FREE_RUN = "identity-free";

/**
 * What one reactor dispatch reports back to {@link ShardDO.dispatchReactors}.
 *
 * `digest` becomes the reactor's new baseline; `tables` is the read footprint
 * that decides whether a later flush needs to re-run it at all. The shard cannot
 * derive either without running the reactor, which is why the generated
 * `runReactor` override returns both rather than the base computing them.
 */
interface ReactorRunOutcome {
    digest: string;
    ran: boolean;
    tables: ReadonlyArray<string>;
}

/** Per-socket, per-shape poke baseline: the `__cdc_log` cursor this shape's view has been poked through. */
interface ShapeMemo {
    cursor: number;

    /**
     * The cursor of the last poke that actually carried ROWS for this shape —
     * i.e. what the client's own cursor for it is, since a client advances only
     * on a part it receives. Distinct from `cursor`, which also advances on an
     * empty diff (nothing to deliver, but the op range is covered); stamping
     * `cursor` as the client's expected base would fire a spurious gap on every
     * shape that had ever seen an empty flush.
     *
     * In-memory only, and `undefined` until this wake has delivered a part: a
     * hibernation eviction simply leaves the next part's base unstamped, which
     * disarms the gap check for one poke rather than guessing at it.
     *
     * Only `cursor` is written durably, and {@link ShardDO.retentionFloor} reads
     * that column — so the retention sweep trims against a value that can sit
     * above where the client actually is. See that method for why the gap it
     * opens is always empty.
     */
    delivered?: number;

    /**
     * This shape computed rows that were never handed to the socket — the send
     * threw mid-poke, or the resolve/diff itself threw before one could be built.
     * `cursor` is left where it was in that case, so the range is still owed.
     *
     * It exists because leaving `cursor` alone is not enough on its own: the very
     * next flush on an UNRELATED table finds the shape absent from `changed` and
     * force-advances `cursor` straight past the owed range, while `delivered`
     * stays behind — so the re-poke never happens AND the poke after it stamps a
     * `baseCheckpoint` the client agrees with, passing its gap check over a view
     * that is permanently missing rows. While this is set,
     * {@link ShardDO.collectShapePokeParts} diffs the shape unconditionally
     * instead, the op-log equivalent of the `.global()` poll loop's
     * `tick.requestResync()`. Cleared by {@link ShardDO.recordShapeMemo}, i.e. by
     * any advance — a delivered poke, or a diff that came back genuinely empty.
     */
    owed?: boolean;
}

/**
 * Classification of a watermarked custom-mutator push against the shard's
 * `__client_watermark`: `expected` is the next in-order sequence, `kind`
 * whether the push is a replay (`"already"`), the next one (`"next"`), or an
 * out-of-order arrival (`"gap"`).
 */
type ClientMutationClass = { expected: number; kind: "already" | "gap" | "next" };

/**
 * The per-request identity/replay fields a dispatch must run under. Captured
 * before the mutation-replay gate and re-pinned inside it, because the gate only
 * delays ENTRY: a sibling `fetch()`'s prologue can overwrite the shared
 * `currentRequest*` fields while this dispatch waits its turn. Kept as one named
 * shape so the capture list lives in exactly one place instead of being an
 * unenforced "remember to add the next field here too" invariant.
 *
 * It stays a hand-written LIST rather than "snapshot every `currentRequest*`
 * field", because membership is a judgement, not a category: `currentRequestTrace`
 * is ALSO threaded by value as `dispatchTrace` (it is here too only because the
 * outbound-container traceparent reads the shared field),
 * `currentResponseBookmark` is PRODUCED by the dispatch (the restore
 * clears it on purpose), and `mutationBookkeeping` is written DURING the handler
 * — re-pinning the captured `undefined` at the tail would wipe the handshake the
 * post-dispatch bookkeeping reads next. A mechanism that cannot forget a field
 * would still have to be told which of those three answers each new field wants,
 * so it would relocate the judgement rather than remove it. What the shape does
 * buy is that adding a field here is a compile error in
 * {@link ShardDO.captureRequestScope}'s object literal until it is captured —
 * the answer stays a judgement, but a half-made one cannot compile.
 */
interface RequestScope {
    /**
     * The inbound `x-d1-bookmark`. In the scope for the same reason `userId` is:
     * a queued mutation admitted after a sibling's prologue would otherwise have
     * `getInboundBookmark()` hand its `.global()` reads ANOTHER request's D1
     * session pin, which is read-your-writes reading someone else's.
     */
    /** The caller's CDC baseline (`x-lunora-base-seq`); see {@link ShardDO.currentRequestBaselineSeq}. */
    baselineSeq: number | undefined;
    bookmark: string | undefined;
    clientId: string | undefined;
    clientSeq: number | undefined;
    deliveryPermit: DeliveryPermit | undefined;

    /**
     * The caller's CLAIMS — active org, role, tenant. Distinct from `userId` and
     * far more load-bearing than the pairing suggests: RLS grants roles from this
     * object (`readIdentityRoles`), and it is what `ctx.auth.getIdentity()`
     * returns. Left out of the scope, a mutation admitted at the gate ran under
     * its own `userId` and the SIBLING's role and tenant — an admin sibling
     * handed it admin RLS; a finished one handed it no claims at all.
     */
    identity: Record<string, unknown> | undefined;

    /**
     * The caller's IP. In the scope for the same reason `userId` is: a nested
     * call that re-pins the identity fields but not this one leaves `ctx.ip`
     * reading whatever the guest left behind.
     */
    ip: string | undefined;
    mutationId: string | undefined;
    mutatorClass: ClientMutationClass | undefined;

    /** The request's origin; in the scope for the same reason `ip` is. */
    origin: string | undefined;

    /**
     * The propagated tail-bias toggle, travelling with `traceparent` below for
     * the same reason and with the same hazard: `buildCtx` hands both to
     * `createContainerContext`, so a guest dispatch that re-pinned one but not
     * the other would send a parked request's verdict to the container.
     */
    sampleErrors: boolean | undefined;

    system: boolean;

    /**
     * The dispatch's own trace anchor, minted when the request carried no
     * `traceparent`. `getCurrentTraceparent` falls back to it for outbound
     * container calls, so it travels with `traceparent` for the same reason:
     * a queued mutation admitted after a sibling's prologue would otherwise
     * forward the sibling's trace.
     */
    trace: TraceAnchor | undefined;

    /**
     * The inbound W3C `traceparent`, which `buildCtx` hands to
     * `createContainerContext` so an outbound container fetch joins the caller's
     * trace. Telemetry rather than authorization, but the same shared field with
     * the same interleaving — a guest dispatch that did not re-pin it filed its
     * container spans under a parked request's trace.
     */
    traceparent: string | undefined;
    userId: string | undefined;
}

/**
 * The read-set / cache-hit attribution for ONE `/rpc` dispatch, filled in by
 * {@link ShardDO.runCachedQuery} and read back by {@link ShardDO.recordRequestLog}.
 *
 * A mutable object THREADED BY VALUE rather than a `currentRequest*` field on
 * the instance, for the same reason `dispatchHeadroom` and `dispatchTrace`
 * already are: a Durable Object serves concurrent `/rpc` dispatches, and every
 * one of these values is written after the handler's awaits. Off a shared field
 * they were whatever the LAST dispatch to resolve wrote — so the request log
 * filed one request's cache hit and read tables under another's, and a sibling's
 * prologue/epilogue could blank them out entirely. Both fields stay `undefined`
 * when the dispatch never reached the cache (a write/action, a cache-less shard,
 * or a query that fell through the re-entry guard) — the request log renders
 * that as "unknown" rather than asserting a read set.
 */
interface QueryAttribution {
    cacheHit?: boolean;
    readTables?: Set<string>;
}

/**
 * The reactive-cache read capture for ONE query dispatch: the dependency
 * tracker the cache indexes the entry by, plus the range footprint its
 * range-precise invalidation reads.
 *
 * Minted by {@link ShardDO.runCachedQuery} and threaded BY VALUE — handed to
 * its `run` callback, on through `handleRpc`'s fourth parameter, and into the
 * generated `buildCtx`, which binds it into the ctx-db read hooks via
 * {@link ShardDO.getCtxDbReadHook} / {@link ShardDO.getCtxDbReadRangeHook}. It
 * is NOT an instance field: a Durable Object serves concurrent `/rpc`
 * dispatches, and a shared field holds one capture for all of them — the second
 * query's reads would land in the first one's dep set and the second would be
 * skipped by the re-entry guard entirely (never read from the cache, never
 * stored).
 *
 * `AsyncLocalStorage` would carry it implicitly, but workerd only enables ALS
 * under `nodejs_compat` and shard DOs run the slimmer `sqlite_compat` profile —
 * see the header of `@lunora/shard-engine`'s `dependency-tracker.ts`.
 */
interface QueryReadScope {
    /** Range footprint for this dispatch — the `onReadRange` channel. */
    footprint: ReadFootprint;

    /**
     * Record that this dispatch's handler read `ctx.ip` — the ambient-read
     * channel, and the reason the generated `buildCtx` exposes `ip` as a getter
     * rather than a plain field.
     *
     * `ctx.ip` is per-request state of exactly the kind the cache's identity
     * discriminator exists to separate, but unlike userId/claims it cannot be
     * folded in blind: keying every entry by caller address would shard the
     * cache per client for the overwhelming majority of queries that never read
     * it. So {@link ShardDO.runCachedQuery} keys on it only for a `functionPath`
     * some dispatch has been observed reading it through — this mark is that
     * observation.
     */
    markIpRead: () => void;
    /** Dependency tracker for this dispatch — the `onRead` channel. */
    tracker: DependencyTracker;
}

/**
 * The outbound D1 Sessions bookmark ONE dispatch's `.global()` writes produced —
 * the value echoed back as `x-d1-bookmark` so the caller's next global read pins
 * a replica that has seen them.
 *
 * Threaded BY VALUE exactly like {@link QueryReadScope}: minted per dispatch by
 * `beginDispatch`, handed to `handleRpc`'s fifth parameter, and bound into the
 * generated `buildCtx`'s `onBookmark` callback. A shared instance field cannot
 * carry it. A MUTATION is input-gated, so nothing interleaves, but an ACTION is
 * not — it writes a global row, `await`s a third party, and every other dispatch
 * on the DO runs inside that window. A sibling's `beginDispatch`/`endDispatch`
 * cleared the field, so the action answered with no `x-d1-bookmark` at all and
 * the client's next global read went unpinned: read-your-writes silently lost on
 * a replica, which is the one thing the bookmark exists to prevent.
 *
 * `undefined` where there is no HTTP response to carry it (an alarm tick, a
 * lifecycle dispatch, `runAs`); the bookmark is then simply dropped, which is
 * what those paths did before.
 */
interface DispatchBookmark {
    /** The bookmark this dispatch's last global write reported. */
    value: string | undefined;
}

/**
 * The scan / index-hit / statement collectors `beginDispatch` mints for one
 * dispatch. The tail of the dispatch reads these, not the `current*` fields,
 * because a concurrent dispatch replaces the fields across an `await`.
 */
interface DispatchCollectors {
    indexHits: Set<string>;
    scannedTables: Set<string>;
    stmtSamples: Map<string, StmtSample>;
}

/**
 * How an RPC dispatch resolved: the handler ran (`"ran"`), or the mutation-replay
 * cache already held this `(identity, mutationId)`'s result (`"cached"`).
 * Tagged rather than inferred from which half is `undefined`, so a `"cached"`
 * outcome whose stored value happens to BE `undefined` cannot be misread as a
 * fresh run.
 */
type DispatchOutcome = { cached: { value: unknown }; kind: "cached" } | { kind: "ran"; result: unknown };

/**
 * Shard-level configuration passed through `super(state, env, …)` by the
 * generated subclass, which sources every key from the app's
 * `createShardDO(config)` argument. A bag rather than positional args so
 * subclasses don't break when a knob lands.
 */
interface ShardDOOptions {
    /**
     * Whether every writer this shard builds spreads {@link ShardDO.ctxDbTuning}.
     * The emitter sets it, because it is the only thing that can see inside the
     * generated `buildCtx` and the admin/maintenance writers to know.
     *
     * Left unset (a hand-written subclass), {@link ShardDO.recordChangedTable}
     * keeps its coarse per-table invalidation backstop, so a writer that never
     * received the cache cannot serve a pre-write read. Set wrongly, it would
     * disable that backstop — which is why it is declared rather than inferred
     * from a call to the accessor.
     */
    ctxDbCacheWired?: boolean;

    /** Current authority for ordinary subscriptions and RPC responses. Other live delivery modes are refused. */
    deliveryAuthorization?: DeliveryAuthorization;

    /**
     * Ceiling on the join keys one relation-crossing `where` predicate may pull
     * back via semijoin pre-resolution before failing closed. Reaches
     * `createShardCtxDb` through {@link ShardDO.ctxDbTuning}; `undefined` keeps
     * the engine default (`DEFAULT_MAX_RELATION_KEYS`).
     */
    maxRelationKeys?: number;

    /**
     * Enable the per-shard reactive query cache. When provided, the dispatch
     * path routes every registered `query` through {@link ShardDO.runCachedQuery},
     * memoizing results by `(identity, functionPath, stable-stringified args)`.
     * Omit for the zero-overhead default (every dispatch re-runs the handler).
     *
     * The cache is invisible to the WS subscription bridge: invalidations land
     * via the ctx-db write hooks (the `cache` option {@link ShardDO.ctxDbTuning}
     * supplies) BEFORE the broadcast goes out, so subscribers that re-run their
     * queries in response always observe the post-write state.
     */
    reactiveCache?: ReactiveCacheOptions;

    /**
     * Resolution policy for relation-crossing `where` predicates whose child is
     * co-located in this shard — `"auto"` (cost-based, the engine default),
     * `"always"` (inline correlated EXISTS) or `"never"` (universal semijoin).
     * All three return identical rows. Reaches `createShardCtxDb` through
     * {@link ShardDO.ctxDbTuning}.
     */
    relationExistsPushDown?: "always" | "auto" | "never";

    /**
     * Resolves the app's configured telemetry sink (`config.observability`)
     * without a ctx. The constructor seeds {@link ShardDO.lastTelemetrySink} from
     * it, so a trigger that fails before any ctx is built — an alarm on a fresh
     * Durable Object — still flushes and still reaches `fuseCloudflareTraces`.
     * The emitter wires it; a hand-written subclass leaves it unset.
     */
    telemetrySink?: () => TelemetrySink | undefined;
}

/**
 * The per-SOCKET facts a subscription push needs, resolved once per socket per
 * write-flush rather than once per subscription.
 *
 * Both depend only on the socket, never on the subscription being pushed, and a
 * single flush pushes many subscriptions down one socket — so recomputing them
 * inside {@link ShardDO.pushSubscriptionData} would repeat a
 * `__client_watermark` SELECT and an attachment read per subscription.
 */
type SubscriptionDeliveryPermit = DeliveryPermit & { readonly registration: symbol };

interface SocketDelivery {
    /** This socket's custom-mutator watermark, stamped on every outgoing frame. */
    clientWatermark: number | undefined;

    /** Whether this socket announced {@link PAGE_DELTA_CAPABILITY} on `connect`. */
    pageDeltas: boolean;
}

/**
 * Sentinel diff baseline meaning "no value has ever been delivered to this
 * socket for this subscription". Stored as a memo's `lastJson` when the very
 * first push to a socket fails to leave the outbound buffer. It can never equal
 * `JSON.stringify(value)` (which always yields valid JSON) and is not itself
 * valid JSON, so `subscriptionListDeltas` rejects it — the next write-flush
 * always re-sends a full snapshot rather than a delta against a value the client
 * never saw. See {@link ShardDO.pushSubscriptionData}.
 */

/**
 * Run every side effect a committed transaction queued, in order.
 *
 * Sequential, because the queue is one row's history: an update queued after an
 * insert of the same id must apply after it, and a parallel fan-out has no
 * ordering to give.
 *
 * Never throws. The transaction has already committed — the rows are durable and,
 * for a mutation dispatch, so is the replay-dedup row that answers the client's
 * retry from cache. Rejecting here would report a write that DID happen as
 * failed, and a caller acting on that error by retrying a non-idempotent insert
 * writes the row twice. So a failure is a reported divergence, not a failed
 * response: the row exists, its external projection does not, and re-running the
 * (idempotent) write converges.
 *
 * Containing every failure per item is also what keeps the shard's hook chain
 * alive: {@link ShardDO.runInTransaction} links these flushes into one promise
 * tail to hold them in commit order, and a tail that ever latched rejected would
 * make every LATER transaction on this shard skip its hooks, silently and for
 * the life of the instance.
 */
const flushAfterCommit = async (queued: (() => Promise<void> | void)[]): Promise<void> => {
    for (const work of queued) {
        try {
            // eslint-disable-next-line no-await-in-loop -- ordered replay of one row's history; see the docblock
            await work();
        } catch (error) {
            // eslint-disable-next-line no-console -- server-side diagnostic for a committed write whose external projection diverged
            console.error("[@lunora/do] after-commit write hook failed; the write committed and its external projection did not:", error);
        }
    }
};

/**
 * How long a dispatch waits for its own after-commit hooks before answering
 * without them.
 *
 * A healthy hook is a remote embed plus a Vectorize upsert — hundreds of
 * milliseconds — so it is always awaited and the response keeps meaning "this
 * write's external projection was attempted". The case this bounds is an
 * embedder that never settles: its link on the shard's hook chain stays pending
 * forever, and since every later transaction links behind it and awaits its own
 * link, one stuck remote call otherwise hangs every subsequent mutation response
 * on the shard — including mutations that queue no hooks at all.
 */
const AFTER_COMMIT_WAIT_MS = 15_000;

/**
 * Longest a buffered successful request-log row waits before it is written. The
 * count trigger alone never fired on a quiet shard (most shards of a
 * `.shardBy(user)` app serve fewer than one batch before they go idle), so
 * without this bound such a shard lost every success row on eviction.
 */
const REQUEST_LOG_FLUSH_DELAY_MS = 1000;

/**
 * Ceiling on one request-log batch, whatever the metrics flush interval says, so
 * a large interval cannot grow the buffer or make one write long.
 */
const REQUEST_LOG_MAX_BATCH = 64;

/** A buffered request-log row; `retried` once the host refused it and it was put back. */
interface PendingRequestLogRow {
    isError: boolean;
    retried?: boolean;
    values: RequestLogRowValues;
}

/**
 * Wait for `work`, at most `ms`. `true` when it settled in time, `false` when the
 * deadline won. The work is left RUNNING when the deadline wins (the post still
 * lands or fails on its own), and a rejection that arrives after it is swallowed
 * rather than surfacing as an unhandled one.
 */
const settleWithin = async (work: Promise<unknown>, ms: number): Promise<boolean> => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const deadline = new Promise<boolean>((resolve) => {
        timer = setTimeout(resolve, ms, false);
    });

    try {
        return await Promise.race([work.then(() => true), deadline]);
    } finally {
        if (timer !== undefined) {
            clearTimeout(timer);
        }
    }
};

/**
 * Wait for `link`, at most {@link AFTER_COMMIT_WAIT_MS}. `true` when it settled
 * in time, `false` when the deadline won.
 *
 * `link` is left RUNNING and in place on the chain either way — the bound is on
 * the wait, never on the chain. Racing the chain itself would advance it past a
 * hook that is still going to write, and the stalled hook's upsert would then
 * land after the one that overwrote it: the row at `"v2"` with its vector at
 * `"v1"`, which is exactly the reordering the chain exists to prevent. Nothing
 * here can make the timed-out work unable to write — the queued closures reach
 * Vectorize through `@lunora/bindings` (and, for a hand-rolled `onWrite`,
 * through application code), and no signal this side of them can recall a remote
 * call that is already in flight. So the ordering obligation is kept and only the
 * dispatch stops waiting.
 */
const waitForAfterCommit = (link: Promise<void>): Promise<boolean> => settleWithin(link, AFTER_COMMIT_WAIT_MS);

/**
 * How long socket teardown waits on a sibling DO's answer to a relay release or
 * drain. Both are fire-and-forget control frames, so the answer carries nothing
 * teardown needs; waiting longer only holds the close open (and the rest of its
 * cleanup behind it) on a sibling that has stopped answering.
 */
const RELAY_CLOSE_WAIT_MS = 2000;

const DIGITS = /^\d+$/u;

/**
 * Read a backfill admin op's `maxPages`: absent when the caller gave none (each
 * op picks its own default), a 400 `rejection` for anything that is not a whole
 * number in `[1, ceiling]` — given as an integer or as a string of digits, nothing
 * else (`true`, `[5]`, `" 5 "`, `2.5`). Strict because a lenient read of an
 * operator's typo does the expensive thing quietly — `{"maxPages":"20 pages"}`,
 * `0` and `-1` used to read as "run to completion" on exactly the tables that
 * cannot be walked in one request. Same reason the retention knobs parse strictly
 * (`env-int.ts`).
 */
const parseMaxPages = (args: Record<string, unknown>, op: string, ceiling: number): { maxPages?: number } | { rejection: Response } => {
    const raw = args["maxPages"];

    if (raw === undefined) {
        return {};
    }

    let parsed = Number.NaN;

    if (typeof raw === "number") {
        parsed = raw;
    } else if (typeof raw === "string" && DIGITS.test(raw)) {
        parsed = Number(raw);
    }

    if (!Number.isInteger(parsed) || parsed < 1 || parsed > ceiling) {
        const range = Number.isFinite(ceiling) ? `an integer from 1 to ${String(ceiling)}` : "a positive integer";

        return { rejection: jsonResponse({ error: { code: "BAD_REQUEST", message: `${op}: maxPages must be ${range}, or omitted` } }, 400) };
    }

    return { maxPages: parsed };
};

const UNDELIVERED_BASELINE = "<undelivered>";

/**
 * Largest subscription result (its wire-encoded JSON, measured in characters — UTF-16
 * code units, i.e. `string.length`, not UTF-8 bytes) one frame may carry. A result past
 * it is refused with `SUBSCRIPTION_RESULT_TOO_LARGE` instead of being sent: the frame,
 * the encoded copy and the diff baseline all live in the isolate's memory at once.
 * Per-deployment via `LUNORA_SUBSCRIPTION_MAX_RESULT_CHARS`.
 */
const DEFAULT_SUBSCRIPTION_MAX_RESULT_CHARS = 8 * 1024 * 1024;

/**
 * Most diff-baseline text one socket's subscriptions may hold between them. Past it a
 * subscription keeps no baseline ({@link UNDELIVERED_BASELINE}) and its next result is
 * re-sent in full, which costs bandwidth but not memory. Per-deployment via
 * `LUNORA_SUBSCRIPTION_MEMO_MAX_CHARS`.
 */
const DEFAULT_SUBSCRIPTION_MEMO_MAX_CHARS = 32 * 1024 * 1024;

/** Refusal text for a delivery mode that cannot be fenced while delivery authorization is enabled. */
const DELIVERY_MODE_UNSUPPORTED = "delivery mode unsupported with delivery authorization";

/** Error envelope for a response the fence withheld; the operation may already have committed. */
const DELIVERY_FENCED_ERROR = Object.freeze({ code: "DELIVERY_FENCED", message: "Delivery fenced; operation may have committed" });

/**
 * Threshold at which a `__root__` DO triggers the size warning. 1 GiB —
 * exactly 10% of the 10 GiB per-DO SQLite ceiling, leaving plenty of runway
 * to plan a `.shardBy()` migration before the wall hits.
 */
const ROOT_DO_SIZE_WARN_BYTES = 1_073_741_824;

/**
 * Retention window for mutation-replay dedup rows. A `(identity, mutationId)`
 * older than this is past any realistic offline-replay window, so pruning it
 * can only ever re-run a mutation the client long since saw acked.
 */
const IDEMPOTENCY_RETENTION_MS = 86_400_000;

/**
 * Minimum spacing between throttled, in-line GC sweeps of the dedup table —
 * at most one sweep an hour per warm instance, amortized onto a mutation
 * dispatch rather than a timer.
 */
const IDEMPOTENCY_GC_INTERVAL_MS = 3_600_000;

/**
 * The encoded caller context of a plain anonymous request: no userId, no identity
 * claims, no address in the key, and not a trusted system dispatch. The one
 * context {@link ShardDO.runCachedQuery} maps onto `reactiveCacheKey`'s documented
 * `null` bucket.
 *
 * Written as the encoding of a whole caller object rather than as a conjunction
 * of field tests, so that a member added to the caller context and not mirrored
 * here fails by no longer matching — every caller then gets its own bucket,
 * which costs hit rate and leaks nothing.
 */
// eslint-disable-next-line unicorn/no-null -- mirrors the caller object `runCachedQuery` encodes, where absent fields serialize as null
const ANONYMOUS_CALLER = stableStringify({ claims: null, ip: null, system: false, userId: null });

/**
 * The refusal a paid (`.x402`) procedure gets on a socket. The paywall lives at
 * the origin worker (`/_lunora/rpc`, REST, `serverQuery`), which a WebSocket
 * never crosses — and neither a live subscription (seed plus every poke) nor a
 * stream (one ack plus N chunks) is the one call one payment buys. Shared by the
 * `subscribe` gate, the `stream` gate and the refresh sweep so the three cannot
 * drift apart.
 */
const paidSocketRefusal = (functionPath: string, verb: "streamed" | "subscribed"): string =>
    `paid (\`.x402\`) function "${functionPath}" cannot be ${verb}; call it individually over /_lunora/rpc`;

/**
 * The refusal a query with per-dispatch middleware (`rateLimit(...)`, Turnstile)
 * gets on `subscribe`. A live query re-runs its whole `.use()` chain on the seed
 * and on every refresh, including refreshes caused by someone else's write, so
 * each one would charge the subscriber's limiter budget or replay a single-use
 * token. Shared by the `subscribe` gate and the refresh sweep.
 */
const perDispatchSubscriptionRefusal = (functionPath: string): string =>
    `query "${functionPath}" runs per-dispatch middleware (rate limit, Turnstile), so it cannot be subscribed to; call it as a one-off query, or move the check to a mutation`;

/**
 * What the client is told when a socket cannot take another registration.
 *
 * Both refusals name the limit AND a way around it. An app only ever meets one
 * of them at runtime, in production, on the connection it was relying on — so
 * "cap reached" without a number to design against and a remedy to reach for is
 * a wall, not a diagnostic. The queries and shapes share one budget, which is
 * the part nobody guesses.
 */
const subscriptionRefusal = (kind: "count" | "size", cap: number, bytes: number): string =>
    kind === "count"
        ? `subscription cap of ${String(cap)} reached on this socket (live queries and shapes share it); unsubscribe an idle one, or open a second socket`
        : `failed to persist the socket attachment, which must stay under the ${String(bytes)}-byte hibernation limit (live queries and shapes share it); shrink the subscription's arguments, unsubscribe an idle one, or open a second socket`;

/**
 * The run-key component for a caller with no verified identity.
 *
 * Anonymous callers must not share a transcript with each other — collapsing
 * them onto a constant hands the second caller the first one's answer without
 * ever running the handler. But they should still resume their OWN run across a
 * reload, which is the whole point of a durable stream, so the key has to be
 * something stable across sockets.
 *
 * The client's own `clientId` (the stable id it sends on `connect`, already
 * trusted for the mutation watermark) is that. It is client-supplied, so it
 * separates honest callers rather than defending against a hostile one — which
 * is the right bar here: `userId` takes precedence whenever the socket has an
 * identity to check, so this path only ever governs anonymous traffic sharing
 * its own answers. A client that sent none falls back to its connection, which
 * isolates correctly and simply cannot resume.
 */
const anonymousStreamCaller = (attachment: SocketAttachment, streamId: string): string =>
    attachment.clientId === undefined ? `conn:${attachment.connectionId ?? streamId}` : `client:${attachment.clientId}`;

/**
 * The stream wire vocabulary, bound to one socket + stream id.
 *
 * Both stream paths — the ephemeral per-socket iterator and the durable
 * runner's sink — speak the same four frames. Building them in one place keeps
 * the two from drifting (they already had, on canceller cleanup), and keeps the
 * shape of an `error` frame in a single spot, which matters because the durable
 * path PERSISTS the message it sends and replays it to every later attach.
 */
const streamFrames = (
    ws: ShardSocketLike,
    id: string,
): {
    ack: () => void;
    chunk: (data: unknown, seq?: number, generation?: number) => boolean;
    complete: () => boolean;
    fail: (failure: { code: string; message: string }) => boolean;
} => {
    return {
        ack: () => {
            trySendFrame(ws, JSON.stringify({ id, type: "ack" }));
        },
        // `generation` rides only durable chunks (an `undefined` key is dropped
        // by JSON.stringify) — the client echoes it on resume so the server can
        // refuse to splice a different run's tail onto the prefix it holds.
        chunk: (data, seq, generation) =>
            trySendFrame(ws, JSON.stringify(seq === undefined ? { data, id, type: "chunk" } : { data, generation, id, seq, type: "chunk" })),
        complete: () => trySendFrame(ws, JSON.stringify({ id, type: "complete" })),
        fail: (failure) => trySendFrame(ws, JSON.stringify({ error: failure, id, type: "error" })),
    };
};

/**
 * Reserved shard name for the fallback Durable Object that hosts every
 * table without an explicit `.shardBy()` or `.global()` modifier.
 */

const ROOT_SHARD_NAME = "__root__";

/**
 * Whether a subscription's memo proves this write cannot have changed its
 * result — the skip `refreshSubscriptions` applies before re-running a query.
 *
 * A MISSING memo means "unknown deps" and never skips. A memo carrying the
 * admin wildcard always re-runs: its value is not bound to any single table.
 * Otherwise the write is irrelevant either because none of the tables the memo
 * recorded changed at all, or because they did but every one of them was read
 * through a narrowed index slice and no written position falls inside one — any
 * table the memo did not narrow, or any write whose position was unknown, makes
 * `writeTouchesMemo` answer true and the re-run proceeds.
 */
const memoProvesUnchanged = (
    memo: SubscriptionMemo | undefined,
    changed: Set<string>,
    changedKeys: Map<string, IndexKeyEntry[] | undefined> | undefined,
): boolean =>
    memo !== undefined &&
    !memo.retryData &&
    !memo.tables.has(ADMIN_WILDCARD) &&
    (!setsIntersect(memo.tables, changed) || !writeTouchesMemo(memo, changed, changedKeys));

/**
 * The caller context a socket's DEFERRED work runs under, read off its
 * hibernation attachment and passed BY VALUE.
 *
 * One place, not six: every socket-driven read — the subscription seed, a
 * write-flush re-run, a stream pull, a shape seed/poke/global-poll — runs
 * outside the dispatch that triggered it, so each must take the socket's own
 * identity AND ip from here rather than from the shared per-request fields a
 * concurrent `/rpc` owns. Adding a field to {@link SubscriptionIdentity} and
 * missing one call site is exactly how `ip` came to be read from the shared
 * field on every one of them.
 */

/**
 * The owner's stand-in for a socket a relay hosts: it carries the forwarded identity and its own
 * room membership, and nothing is ever sent to it (the relay delivers the frames).
 */
const relayRoomProxy = (identity: RelayRoomEvent["attachment"]): ShardSocketLike => {
    let attachment: SocketAttachment = { subs: {}, ...identity };

    return {
        deserializeAttachment: (): SocketAttachment => attachment,
        send: (): void => undefined,
        serializeAttachment: (value: SocketAttachment): void => {
            attachment = value;
        },
    } as unknown as ShardSocketLike;
};

/**
 * Live connections held by the caller opening a new one. `callerConnections` counts the caller's
 * user-id bucket; `ipConnections` counts anonymous connections from `anonymousIp` only, so a
 * signed-in connection never uses up an anonymous client's IP allowance.
 */
const countLiveConnections = (
    subscribers: Iterable<LiveSubscriber>,
    userBucket: string | undefined,
    anonymousIp: string | undefined,
): { callerConnections: number; ipConnections: number } => {
    let callerConnections = 0;
    let ipConnections = 0;

    for (const existing of subscribers) {
        if (existing.userId === userBucket) {
            callerConnections += 1;
        }

        if (anonymousIp !== undefined && existing.userId === "" && existing.ip === anonymousIp) {
            ipConnections += 1;
        }
    }

    return { callerConnections, ipConnections };
};

/**
 * The revalidation deadline a newly accepted socket is held to: any non-route socket carrying a user identity,
 * admin or not. Admin authority (revoked by an admin-token rotation) says nothing about the user identity riding
 * beside it, so exempting admin sockets would let a removed user keep its user subscriptions on one. A route socket
 * is the app's own protocol with no re-auth channel; an anonymous socket has no identity to go stale.
 */
const revalidationStamp = (route: unknown, userId: string | undefined, acceptedAt: number): Pick<SocketAttachment, "revalidateAt"> =>
    route === undefined && userId !== undefined ? { revalidateAt: acceptedAt + SOCKET_REVALIDATE_MS } : {};

/** The claims a re-auth must leave unchanged, as one comparable key (`""` for none). */
const credentialClaimsKey = canonicalClaims;

/** Whether the socket carries a user or claims, as opposed to being anonymous. */
const socketHasClaims = (attachment: SocketAttachment): boolean => attachment.userId !== undefined || canonicalClaims(attachment.identity) !== "";

const socketIdentity = (attachment: SocketAttachment): SubscriptionIdentity => {
    // A copy: the attachment is shared with the socket cache, and user code receives this object.
    return { identity: attachment.identity === undefined ? undefined : structuredClone(attachment.identity), ip: attachment.ip, userId: attachment.userId };
};

/**
 * A thunk returning one `structuredClone(args)`, made on its first call. User
 * code must not reach a socket's stored args, and a refresh that never runs
 * user code (backoff, a memo skip, a shared run) skips the clone.
 */
const cloneArgsOnFirstUse = (args: Record<string, unknown>): (() => Record<string, unknown>) => {
    let copy: Record<string, unknown> | undefined;

    return () => {
        copy ??= structuredClone(args);

        return copy;
    };
};

/** The D1 Sessions constraint passed in a bookmark's place: the session's first read goes to the primary. */
const D1_PRIMARY_CONSTRAINT = "first-primary";

/** {@link ShardDO.polledGlobalTables} of a shard without a global changelog. */
const NO_POLLED_GLOBAL_TABLES: ReadonlySet<string> = new Set<string>();

/**
 * One poll tick's changelog answer. `visible` is false when the backend could not say what moved
 * (no changelog, or the read failed); `tables` is `undefined` on a visible full pass (a cold cursor, a
 * resync, a trimmed log), where every polled table must be treated as changed.
 */
interface GlobalPollRead {
    bookmark: string | undefined;
    tables: ReadonlySet<string> | undefined;
    tick: GlobalPollTick;
    visible: boolean;
}

/**
 * The bookmark a refresh batch's `.global()` reads start at. One write's bookmark is read at directly. D1
 * bookmarks are opaque, so of two or more no newest can be chosen: the batch reads at the primary, which has
 * seen every one of them. None (no global write, or a Hyperdrive backend, which reports none) leaves the
 * reader as it was.
 */
const refreshReadBookmark = (bookmarks: ReadonlySet<string> | undefined): string | undefined => {
    if (bookmarks === undefined || bookmarks.size === 0) {
        return undefined;
    }

    return bookmarks.size === 1 ? [...bookmarks][0] : D1_PRIMARY_CONSTRAINT;
};

/** Canonical string of EVERY {@link SubscriptionIdentity} field: sockets share a live-query run only when it is equal. */
const subscriptionIdentityKey = (identity: SubscriptionIdentity): string =>
    // eslint-disable-next-line unicorn/no-null -- stableStringify folds absent fields to an explicit null
    stableStringify({ claims: identity.identity ?? null, ip: identity.ip ?? null, system: false, userId: identity.userId ?? null });

/**
 * Hard server-side ceiling on rows written per bulk admin call — `deleteRows`,
 * `clearTable`, `patchRows`. The op never touches more than this in one
 * round-trip; the result's `hasMore` tells the caller to loop. Bound TO
 * `readTablePage`'s `MAX_PAGE_SIZE` (not just documented as matching it) so one
 * "delete matching" / "set matching" batch drains exactly one full preview
 * page's worth of rows and the two can't silently drift apart.
 */
const SHARD_BULK_ROW_CAP = MAX_PAGE_SIZE;

/** Rows swept per TTL batch, and the max batches drained per alarm tick (bounds one sweep's work so it can't stall the shard). */
const TTL_SWEEP_BATCH = 200;
const TTL_SWEEP_MAX_BATCHES = 20;
/** The soonest the TTL sweep re-arms its shared-alarm tier after a pass or a write — a coarse, bounded expiry window. */
const TTL_SWEEP_INTERVAL_MS = 30_000;

/**
 * FIFO bound on {@link ShardDO.dispatchSpans}. A dispatch deletes its own entry
 * in the `finally`, so this only matters for ctxs built outside one (an alarm, a
 * subscription re-run) which mint an anchor and never reach that boundary. Sized
 * well above any realistic interleave depth — it is a leak backstop, not a
 * working set.
 */
const MAX_TRACKED_DISPATCH_SPANS = 256;

/**
 * Bound on the per-trace held-span array a sampled-out dispatch accumulates for
 * the tail-bias flush (see {@link ShardDO.recordSpan}). Matches the span ring's
 * capacity — a trace holding more spans than the whole ring could retain is
 * already pathological, and the array is dropped wholesale when the dispatch
 * `finally` deletes the `traceSampling` entry, so this is a backstop against a
 * runaway single trace, not a working set.
 */
const MAX_HELD_SPANS_PER_TRACE = 500;

/**
 * `event.name` of the per-dispatch wide event. Namespaced so it never collides
 * with an application's own `ctx.log.event(...)` names, and stable because
 * dashboards and alerts will filter on it.
 */
const WIDE_EVENT_NAME = "lunora.dispatch";

/**
 * Flatten a {@link ReadFootprint.ranges} snapshot into the flat array
 * `ReactiveCache.run`'s `ranges` thunk expects. `undefined` (nothing
 * narrowable) becomes `[]` — the thunk's own default — rather than a special
 * case the caller has to know about.
 */
const flattenReadRanges = (byTable: Map<string, KeyRange[]> | undefined): KeyRange[] => (byTable ? [...byTable.values()].flat() : []);

/** One dispatch's telemetry side-channel: the `ctx.span` wide event, the `ctx.db` / `ctx.sql` tallies, and the sink they go to. */
interface DispatchSpanEntry {
    collector?: SpanCollector;
    sink?: TelemetrySink;
    /** One auto-instrumentation tally per surface, kept apart and folded under its own prefix (`db.*`, `sql.*`). */
    tallies?: Partial<Record<TallySurface, DatabaseTally>>;
}

/** The dispatch's tallies that counted at least one call, by surface. */
const nonEmptyTallies = (entry: DispatchSpanEntry | undefined): [TallySurface, DatabaseTally][] =>
    (Object.entries(entry?.tallies ?? {}) as [TallySurface, DatabaseTally | undefined][]).filter(
        (pair): pair is [TallySurface, DatabaseTally] => pair[1] !== undefined && pair[1].calls > 0,
    );

/**
 * Whether a finished dispatch produced anything the synthetic root span would
 * carry — so the caller can skip minting a bar for a dispatch that recorded
 * nothing rather than filling the bounded ring with empty traces.
 *
 * A wide event counts: it is the span its attributes live on, so skipping the
 * span would discard everything the handler attached. **So does a non-empty
 * `ctx.db` tally** — `instrumentDatabase: "summary"` exists to answer "was this
 * request database-bound", and a handler that only reads `ctx.db` (the common
 * shape) has no other way to say so. Counting it here is what makes those
 * counters reach a reader instead of being tallied on the hot path and dropped.
 * A non-empty `ctx.sql` tally counts for the same reason.
 */
const hasRootSpanContent = (entry: DispatchSpanEntry | undefined): boolean =>
    entry !== undefined && (entry.collector !== undefined || nonEmptyTallies(entry).length > 0);

/**
 * Whether a mutation's failure happened after its writes committed. The generated dispatcher
 * marks such an error `committed`, because the rows it failed to follow up on are already durable.
 */
const isCommittedFailure = (error: unknown): boolean => typeof error === "object" && error !== null && (error as { committed?: unknown }).committed === true;

/** The room handler events a socket's membership change or message dispatches. */
type RoomEventKind = "join" | "leave" | "message";

/**
 * Take one token from a socket's bucket, refilling from elapsed wall-clock time up to
 * `burst`. `false` when the bucket is empty; the bucket is updated either way.
 */
const takeToken = (ws: ShardSocketLike, buckets: WeakMap<ShardSocketLike, { last: number; tokens: number }>, burst: number, perSecond: number): boolean => {
    const now = Date.now();
    const bucket = buckets.get(ws) ?? { last: now, tokens: burst };
    const refilled = Math.min(burst, bucket.tokens + ((now - bucket.last) / 1000) * perSecond);

    if (refilled < 1) {
        buckets.set(ws, { last: now, tokens: refilled });

        return false;
    }

    buckets.set(ws, { last: now, tokens: refilled - 1 });

    return true;
};

/**
 * One live-topic SSE connection held by the shard. The `enqueue` callback is
 * captured by the connect handler and driven by
 * {@link ShardDO.broadcastLiveTopic}; `subscriptions` maps the caller's
 * subscription id to its topic, so a re-subscribe is idempotent and two
 * subscriptions can share a topic without one unsubscribe evicting the other.
 */
/** What the shard needs of a declared live stream: the publish check `defineLiveStream` exposes. */
interface LiveStreamDeclaration {
    validatePublish: (topic: string, payload: unknown) => unknown;
}

interface LiveSubscriber {
    /** Ends the SSE response; used when the identity behind the connection expires. */
    close: () => void;
    enqueue: (chunk: Uint8Array) => void;
    /** Epoch ms after which the connection's credential has lapsed, if it carries one. */
    expiresAt?: number;
    /** The client IP the runtime minted for this connection, when it had one; keys the per-client limit. */
    ip?: string;
    subscriptions: Map<string, string>;
    /** The caller's user id, or `""` for an anonymous connection; keys the per-caller limit. */
    userId: string;
}

/** A validated live control request, or the 400/404 response that refuses it. */
type LiveControlRead = { response: Response } | { action: unknown; connectionId: string; key: string; subscriptionId: string };

/**
 * Read and validate a live subscribe/unsubscribe body. The connection lookup is
 * left to the caller; an absent id comes back as `""`, which matches no connection.
 */
const readLiveControl = async (request: Request): Promise<LiveControlRead> => {
    let body: { action?: unknown; connectionId?: unknown; stream?: unknown; subscriptionId?: unknown; topic?: unknown };

    try {
        body = await request.json();
    } catch {
        return { response: jsonResponse({ error: { code: "BAD_REQUEST", message: "invalid JSON body" } }, 400) };
    }

    const topic = typeof body.topic === "string" && body.topic.length > 0 ? body.topic : undefined;

    if (topic === undefined) {
        return { response: jsonResponse({ error: { code: "BAD_REQUEST", message: "topic is required" } }, 400) };
    }

    const stream = typeof body.stream === "string" && body.stream.length > 0 ? body.stream : undefined;

    if (stream === undefined) {
        return { response: jsonResponse({ error: { code: "BAD_REQUEST", message: "stream is required" } }, 400) };
    }

    const subscriptionId = typeof body.subscriptionId === "string" && body.subscriptionId.length > 0 ? body.subscriptionId : undefined;

    if (subscriptionId === undefined) {
        return { response: jsonResponse({ error: { code: "BAD_REQUEST", message: "subscriptionId is required" } }, 400) };
    }

    if (topic.length > MAX_LIVE_CONTROL_KEY_LENGTH || subscriptionId.length > MAX_LIVE_CONTROL_KEY_LENGTH) {
        return {
            response: jsonResponse(
                { error: { code: "BAD_REQUEST", message: `topic and subscriptionId may be at most ${String(MAX_LIVE_CONTROL_KEY_LENGTH)} characters` } },
                400,
            ),
        };
    }

    return {
        action: body.action,
        connectionId: typeof body.connectionId === "string" ? body.connectionId : "",
        key: liveSubscriptionKey(stream, topic),
        subscriptionId,
    };
};

/**
 * Why a live subscribe is refused, or `undefined` when it may be granted. Checks the
 * connection's credential and the caller's own, the id/topic binding, and the topic cap.
 */
const refuseLiveSubscribe = (
    subscriber: Pick<LiveSubscriber, "expiresAt" | "subscriptions">,
    subscriptionId: string,
    key: string,
    callerExpiry: number | undefined,
    maxTopics: number,
): Response | undefined => {
    const now = Date.now();

    if ((subscriber.expiresAt !== undefined && subscriber.expiresAt <= now) || (callerExpiry !== undefined && callerExpiry <= now)) {
        return jsonResponse({ error: { code: "TOKEN_EXPIRED", message: "the credential for this live connection has expired" } }, 401);
    }

    // A subscription id names one (stream, topic) on this connection. Re-using it for a
    // different one would silently replace another stream's grant, so refuse it.
    const existingKey = subscriber.subscriptions.get(subscriptionId);

    if (existingKey !== undefined && existingKey !== key) {
        return jsonResponse({ error: { code: "CONFLICT", message: "subscriptionId is already in use for another topic" } }, 409);
    }

    if (!subscriber.subscriptions.has(subscriptionId) && subscriber.subscriptions.size >= maxTopics) {
        return jsonResponse(
            {
                error: {
                    code: "TOO_MANY_LIVE_TOPICS",
                    message: `a live connection may follow at most ${String(maxTopics)} topics`,
                },
            },
            429,
        );
    }

    return undefined;
};

/**
 * The refusals a live publish needs nothing but the topic for, so they run before a lazy shard loads a stream's module.
 * @throws LunoraError `FORBIDDEN_TOPIC` (403) for a room or route topic, `BAD_REQUEST` (400) for a topic over the control bound
 */
const assertLiveTopicPublishable = (topic: string): void => {
    // A room or route topic is reserved for its own dispatch; a live publish must not forge into it.
    if (topic.startsWith(ROOM_TOPIC_PREFIX) || topic.startsWith(SOCKET_TOPIC_PREFIX)) {
        throw new LunoraError("FORBIDDEN_TOPIC", "a room or route topic cannot be published to", { status: 403 });
    }

    // The same bound a control call applies: a topic is held in memory and framed to every subscriber, so an unbounded one is wasted work.
    if (topic.length > MAX_LIVE_CONTROL_KEY_LENGTH) {
        throw new LunoraError("BAD_REQUEST", `topic may be at most ${String(MAX_LIVE_CONTROL_KEY_LENGTH)} characters`, { status: 400 });
    }
};

/** The staged-import session RPCs, served by {@link handleImportSessionRpc}. */
const IMPORT_SESSION_FUNCTIONS: ReadonlySet<string> = new Set([
    ADMIN_FUNCTIONS.importAbort,
    ADMIN_FUNCTIONS.importCommit,
    ADMIN_FUNCTIONS.importManifest,
    ADMIN_FUNCTIONS.importStage,
    ADMIN_FUNCTIONS.importStagedRows,
]);

/**
 * Base class for shard Durable Objects.
 *
 * Concrete subclasses implement `handleRpc` and may emit deltas via
 * `broadcastDelta`. Subscriptions are stored on each WebSocket via
 * `serializeAttachment` so they survive hibernation.
 */

abstract class ShardDO {
    /**
     * Per-socket cap on concurrent stream iterators. Each in-flight stream
     * pins an `AbortController` + the user's async generator + any buffered
     * chunks on the WS — letting a client open hundreds of streams in
     * parallel would let it pin DO memory without ever sending a message.
     * 8 is generous for legitimate clients (the studio rarely opens more
     * than 2-3 simultaneously) and small enough that the worst-case memory
     * footprint stays bounded.
     */
    protected static readonly MAX_STREAMS_PER_SOCKET = 8;

    /**
     * The runtime's hard ceiling on one hibernation attachment.
     *
     * MEASURED against workerd rather than taken from a doc page: a
     * `serializeAttachment` of 16385 bytes throws
     * `A WebSocket 'attachment' cannot be larger than 16384 bytes.`, and 8192
     * succeeds. The measurement lives in
     * `__tests__/shard-do.subscription-cap.test.ts`; the workerd half is
     * `__tests__/workerd/shard-do.workerd.test.ts`.
     *
     * This is the bound that actually binds, and the runtime is the only thing
     * that enforces it — deliberately. A pre-flight size check here would need a
     * second size model, and `JSON.stringify` is not it: an attachment
     * legitimately holds the decoded wire types (`bigint`, `Date`, bytes), and
     * stringifying a `bigint` throws. So `subscribe`/`shapeSubscribe` let the
     * runtime refuse, roll the registry back, and spend this constant on saying
     * WHY — the hibernation API makes them swallow the throw itself, and
     * "failed to persist subscription attachment" is not something an app can
     * act on.
     */
    protected static readonly MAX_ATTACHMENT_BYTES = 16_384;

    /**
     * Per-socket cap on `subs` + `shapes` together — a coarse backstop on
     * per-poke fan-out work, NOT the storage bound.
     *
     * The storage bound is {@link ShardDO.MAX_ATTACHMENT_BYTES}, and it is the
     * one that can actually stop a legitimate app: every registration is
     * persisted in the hibernation attachment as `{functionPath, table, args,
     * sinceSeq, sinceEpoch}` beside `connectionId`/`userId`/`identity`/
     * `clientId`/`context`/`whispers`, and `args` is the client's to choose, so
     * no fixed count can bound it.
     *
     * 32 against the measured numbers: a realistic registration (a function
     * path, one id argument, a limit, a cursor and an epoch uuid) costs ~218
     * bytes, and a fully decorated socket's fixed fields — identity claims, app
     * `context`, whisper topics — about 550. 32 of them is ~7.5 KB, under half
     * the 16384-byte ceiling, so the count cap never fires before the byte
     * budget for a record of that shape. It fires only for registrations small
     * enough that 32 of them are cheap, which is where a fan-out backstop
     * belongs.
     *
     * This was briefly 8, derived from a 2048-byte attachment budget that the
     * runtime does not impose — 8× too small, and low enough to break an app
     * holding a dozen live queries on one socket at runtime, which is the
     * failure this number exists to avoid.
     *
     * Both numbers are asserted in `__tests__/shard-do.subscription-cap.test.ts`.
     */
    protected static readonly MAX_SUBSCRIPTIONS_PER_SOCKET = 32;

    /**
     * How many times one `onQueryChange` reactor may run within a single refresh
     * drain before it is treated as non-converging and dropped for the rest of
     * that drain.
     *
     * This is a correctness backstop, not a performance knob. A reactor's handler
     * writes, those writes flush, and that flush re-evaluates reactors — so a
     * handler that always changes what its own `select` returns never settles and
     * would spin the shard indefinitely. 8 is generously above any legitimate
     * cascade: an actor advancing a state machine converges in a handful of steps
     * (each one removing rows from the set it watched), and anything needing more
     * than 8 rounds off a single mutation is describing a loop, not a workflow.
     *
     * Scoped per DRAIN, so sustained legitimate write load is never throttled —
     * each new drain restarts every reactor's budget. Only a cascade WITHIN one
     * drain, which is exactly the non-convergence signature, can exhaust it.
     */
    protected static readonly MAX_REACTOR_RUNS_PER_DRAIN = 8;

    /**
     * Poll interval (ms) for `.global()`-table shapes. A global table lives in
     * D1 with no per-DO op-log, so its shapes can't be poke-live; the DO re-reads
     * each subscribed global shape's membership from D1 on an alarm every
     * `GLOBAL_SHAPE_POLL_INTERVAL_MS` and pokes only the diff. This is the
     * latency floor for a global-shape update — deliberately coarse (seconds, not
     * the sub-millisecond poke-live path) since the D1 read fans out per tick.
     */
    protected static readonly GLOBAL_SHAPE_POLL_INTERVAL_MS = 2000;

    /**
     * Upper bound on a `.global()`-shape's materialized membership. Each global
     * shape keeps its ENTIRE current membership as a per-socket snapshot
     * (`Map<rowKey, hash>`) so the poll loop can diff it; that snapshot — and the
     * read buffer feeding it — scale with the membership size, multiplied by every
     * subscribed socket. An unbounded membership (a global table with no narrowing
     * shape predicate or RLS read scope) would grow them without limit and evict
     * the DO. A shape whose membership exceeds this cap is failed closed (left
     * empty, logged) rather than retained — the developer must narrow it. Sized
     * well above any reasonable per-identity replicated set so legitimate shapes
     * never trip it.
     */
    protected static readonly GLOBAL_SHAPE_MAX_ROWS = 50_000;

    /**
     * How long a `.global()` poll may go without an unconditional membership
     * pass. Between resyncs the poll trusts the global changelog and skips
     * unchanged tables; a resync re-reads regardless, so a write that left no
     * changelog row (another system writing the same database) still surfaces
     * within this window instead of never.
     */
    protected static readonly GLOBAL_SHAPE_RESYNC_MS = 30_000;

    /**
     * Per-socket whisper-topic cap. Topic membership rides the same hibernation
     * attachment as `subs`, so bound it for the same reason — a runaway
     * `whisper_subscribe` loop must not wedge the attachment past the runtime's
     * size budget. Over-cap joins are silently ignored (whispering is
     * best-effort, never acked).
     */
    protected static readonly MAX_WHISPER_TOPICS_PER_SOCKET = 64;

    /**
     * Cap on the number of distinct `(action, topic)` pairs one socket may have
     * an `onWhisper` verdict decided for — enforced BEFORE the authorizer runs,
     * in {@link ShardDO.authorizeWhisper}.
     *
     * {@link ShardDO.MAX_WHISPER_TOPICS_PER_SOCKET} does not bound this: a join
     * is authorized before membership is recorded, and a `whisper` send is
     * authorized whether or not the sender is a member, so neither over-cap
     * joins nor non-member sends are stopped by the membership cap. Without this
     * ceiling a socket that names a fresh topic per frame grows
     * {@link ShardDO.whisperVerdicts} without bound AND re-runs the authorizer —
     * which is a database query — once per new name.
     *
     * The check alone would not hold it: the dispatch it guards yields, and
     * frames delivered during that yield would all read the same pre-dispatch
     * size. It binds because each pair's slot is reserved with its in-flight
     * verdict promise before the first await — see
     * {@link ShardDO.authorizeWhisper}.
     *
     * Sized against what a legitimate client can reach rather than against the
     * membership cap: a socket at full membership that also broadcasts on every
     * topic it joined legitimately decides 2 × 64 = 128 pairs, so this leaves
     * one whole membership's worth of headroom for a session that rotates
     * topics (opening documents one after another). The memo is in-memory, so
     * the ceiling is per warm instance, not per session — a hibernation clears
     * it, as does a reconnect.
     */
    protected static readonly MAX_WHISPER_VERDICTS_PER_SOCKET = 256;

    /**
     * Cap on the serialized size (bytes) of a whisper `data` payload. Whispers
     * carry small awareness blobs (cursor, typing flag); bounding the payload
     * stops a client from turning the fan-out into a bandwidth-amplification
     * vector. An over-limit whisper is dropped (best-effort, never acked).
     */
    protected static readonly MAX_WHISPER_BYTES = 4096;

    /** Room events one socket may have queued at once; past it the next event is refused. */
    protected static readonly MAX_QUEUED_ROOM_EVENTS = 64;

    /** Route events a socket may queue. Past this a frame is refused; an open or a close always runs. */
    protected static readonly MAX_QUEUED_SOCKET_EVENTS = 64;

    /**
     * Per-connection cap on live SSE topics. A live connection is one SSE stream
     * multiplexing many topics, so this bounds how many a single browser can
     * follow before the connection is refused a further join. Like the whisper
     * membership cap, an over-cap join is refused rather than evicting an earlier
     * one.
     */
    protected static readonly MAX_LIVE_TOPICS_PER_CONNECTION = 64;

    /**
     * Per-WebSocket cap on live grants. A grant is a `liveGrants` entry in the 16 KiB
     * hibernation attachment (subscription id and stream-scoped topic key), so this sits far
     * below {@link ShardDO.MAX_LIVE_TOPICS_PER_CONNECTION}. A grant past it is refused.
     */
    protected static readonly MAX_LIVE_TOPICS_PER_SOCKET = 8;

    /**
     * Ceiling on live SSE connections one shard DO holds. Each open connection is
     * a pinned stream the publish scan visits, and the connect route is reachable
     * before any topic is authorized, so an unbounded count is a memory and CPU
     * denial of service.
     */
    protected static readonly MAX_LIVE_CONNECTIONS = 1024;

    /**
     * How often an open live stream is sent a comment frame. A proxy or load balancer that idles out a
     * silent connection would otherwise close a quiet stream, and the client would reconnect and
     * resubscribe for no reason.
     */
    protected static readonly LIVE_KEEPALIVE_MS = 25_000;

    /**
     * Live SSE connections one caller may hold on a shard: one user id, or, for an anonymous
     * caller with an IP (the `x-lunora-client-ip` the runtime mints), one client IP. A signed-in
     * caller is never capped by its IP, so a shared IP cannot lock out its users.
     */
    protected static readonly MAX_LIVE_CONNECTIONS_PER_CALLER = 32;

    /**
     * Live SSE connections all anonymous callers with no IP share. Without an IP there is no per-client
     * bucket, so this is the only bound: a single no-IP client can take this many slots, and no more.
     * Set `trustedClientIpHeader` so anonymous clients get their own bucket.
     */
    protected static readonly MAX_LIVE_CONNECTIONS_ANONYMOUS_SHARED = 256;

    /**
     * Bytes a live SSE connection may hold queued unread. A reader that falls this far behind
     * is dropped rather than letting its response queue grow with every publish.
     */
    protected static readonly MAX_LIVE_QUEUED_BYTES: number = 256 * 1024;

    /**
     * Whisper-rate token bucket: each socket may burst {@link ShardDO.WHISPER_RATE_BURST}
     * whispers, refilling at {@link ShardDO.WHISPER_RATE_PER_SEC}/s. Without this a single
     * client could loop `whisper` frames, each costing O(connections) to fan out
     * — an O(N) CPU + egress amplification the per-message byte cap alone doesn't
     * close. In-memory (resets to full burst on hibernation, which is the
     * conservative direction).
     */
    protected static readonly WHISPER_RATE_BURST = 50;

    protected static readonly WHISPER_RATE_PER_SEC = 25;

    /**
     * Set once the very first `__root__` warning has been emitted. Static so
     * a hot DO cannot spam the log on every write; the v0.1 lifetime of a DO
     * exceeds any reasonable cooldown so a single warning is sufficient. The
     * test suite resets this via `resetRootSizeWarning` for isolation.
     */
    private static rootSizeWarned = false;

    /** Test-only: reset the static "warned once" flag. */
    public static resetRootSizeWarning(): void {
        ShardDO.rootSizeWarned = false;
    }

    /**
     * Compute the shared poll alarm's next wake time from both tiers' signals.
     * Global shapes need the fixed `GLOBAL_SHAPE_POLL_INTERVAL_MS` floor whenever
     * any are subscribed (a global table has no per-DO op-log, so it can only be
     * polled). External-source ingest instead reports the earliest NEXT-DUE
     * timestamp across its non-manual sources (or `undefined` when none exist) —
     * a source with a large `refresh.everyMs` must sleep until it's actually due,
     * not spin at the global-shape floor. The TTL sweep and the deferred-schedule
     * outbox report the same way; the outbox is `undefined` in the steady state,
     * since an entry exists only between a mutation's COMMIT and the moment the
     * scheduler accepts its job. Returns `undefined` when NO tier has pending
     * work, so the DO can go fully idle instead of re-arming for no reason;
     * otherwise the earliest candidate time (never later than `nowMs`, so a tier
     * that's already due arms essentially immediately).
     */
    private static nextPollAlarmTarget(
        globalShapesRemaining: number,
        nextSourceDueAt: number | undefined,
        nextTtlDueAt: number | undefined,
        nextOutboxDueAt: number | undefined,
        nowMs: number,
    ): number | undefined {
        const globalTarget = globalShapesRemaining > 0 ? nowMs + ShardDO.GLOBAL_SHAPE_POLL_INTERVAL_MS : undefined;

        // The earliest of the tiers that report a pending time; a tier that's
        // already due (past timestamp) is floored to `nowMs` so it arms promptly.
        const candidates = [globalTarget, nextSourceDueAt, nextTtlDueAt, nextOutboxDueAt]
            .filter((value): value is number => value !== undefined)
            .map((value) => Math.max(value, nowMs));

        return candidates.length > 0 ? Math.min(...candidates) : undefined;
    }

    protected state: ShardDOState;

    protected env: unknown;

    /**
     * Opt-in per-shard reactive query cache. Instantiated when the generated
     * subclass passes `reactiveCache` through
     * `super(state, env, { reactiveCache: { … } })`; otherwise undefined and the
     * dispatch path runs with zero cache overhead.
     *
     * The cache is per-shard and in-memory only — it is lost on DO restart and
     * on workerd hibernation. That's fine: a cold shard simply re-runs the query
     * on the first call.
     */
    protected readonly reactiveCache: ReactiveCache | undefined;

    /**
     * Function paths a dispatch has been observed reading `ctx.ip` through, and
     * whose reactive-cache entries are therefore keyed by the caller's address
     * as well as by identity — see the discriminator {@link ShardDO.runCachedQuery}
     * builds.
     *
     * Learned at runtime rather than declared, because the honest signal is the
     * property read itself: a handler may reach `ctx.ip` through a helper, and a
     * source scan that missed one would leave the cache serving one caller's
     * address to another. Marking is monotone and per-path, so it can only ever
     * over-key. Its lifetime is the instance's, the same as the cache it guards,
     * so a restart clears both together.
     */
    protected readonly ipKeyedFunctionPaths: Set<string> = new Set<string>();

    /**
     * Running read tallies for the shape-poke path, surfaced next to
     * {@link ShardDO.fanout} on `getFanoutMetrics`. `run` counts the reads this
     * instance issued to SQLite; `served` counts the ones the per-flush
     * {@link ShapeDiffCache} answered because another socket had already asked the
     * identical question. BOTH halves of the diff are counted — the changed-key
     * scan keyed by `(table, op range)` and the membership probe keyed by
     * `(effectiveWhere, that same range)` — so the reported sharing rate covers
     * the work the cache actually does rather than half of it.
     *
     * Without the split the sharing is invisible: a flush that collapsed a
     * hundred reads into one looks exactly like a flush that only ever had one
     * shape.
     */
    protected shapeProbe: ShapeProbeCounters = createShapeProbeCounters();

    /**
     * Running `.global()` poll tallies, reported alongside {@link ShardDO.shapeProbe}.
     * `run` counts membership drains actually issued to the global backend;
     * `served` counts the (socket, shape) pairs a tick skipped because the global
     * changelog proved their table had not moved.
     */
    protected globalPoll: GlobalPollCounters = createGlobalPollCounters();

    /**
     * Human-supplied secret values for durable steps, over the same
     * `state.storage` as {@link ShardDO.shardHost}. Protected so an agent-layer
     * subclass can reach it; nothing in this class calls it.
     */
    protected readonly secretValues: SecretValueHost;

    /** Companions the per-dispatch ctx-db has verified, shared across dispatches through {@link ShardDO.ctxDbTuning}. */
    private readonly companionMemo = new CompanionMemo();

    private readonly deliveryAuthorization: DeliveryAuthorization | undefined;
    private readonly deliveryFence = new DeliveryFence(() => this.shardHost.sql);
    private readonly deliveryResponsePermits = new WeakMap<Response, DeliveryPermit>();
    private readonly deliveryRequestPermits = new WeakMap<Request, DeliveryPermit>();
    private currentDeliveryPermit: DeliveryPermit | undefined;
    private transactionRequestScope: RequestScope | undefined;

    /**
     * Per socket, the identity of each subscription id's current registration: `subscribe` mints a
     * new one when it (re)registers an id, `unsubscribe` drops it. A path that awaits between reading
     * a subscription and acting on it compares identities so it never acts on a replacement. Memory
     * only, so a subscription restored from hibernation gets one lazily — see
     * {@link ShardDO.subscriptionRegistration}.
     */
    private readonly subscriptionRegistrations = new WeakMap<ShardSocketLike, Map<string, symbol>>();

    /** ctx-db relation knobs from {@link ShardDOOptions}, handed on by {@link ShardDO.ctxDbTuning}. */
    private readonly ctxDbRelationOptions: Pick<ShardDOOptions, "maxRelationKeys" | "relationExistsPushDown">;

    /**
     * Whether {@link ShardDO.ctxDbTuning} has been consulted, i.e. whether the
     * subclass's `createShardCtxDb` call is wired to the precise, per-row
     * invalidation half of the cache contract.
     *
     * It gates a coarse fallback in {@link ShardDO.recordChangedTable}: a shard
     * whose writer never received the cache would otherwise keep serving
     * memoized results across writes — stale reads, silently. The fallback drops
     * every entry on a written table, which is strictly more invalidation than
     * the wired path does, so the two never disagree about correctness; only
     * about hit rate.
     */
    private readonly ctxDbCacheWired: boolean;

    /**
     * The host-neutral engine runner. `fetch` and `alarm` delegate through it, so
     * the dispatch entry points name a platform contract rather than a Durable
     * Object. While the engine extraction is in progress the runner forwards back
     * to the Cloudflare implementations below through its `handlers` seam.
     */
    private readonly runner: ShardRunner;

    /**
     * This shard's storage/execution slot. Replaces direct `state.storage` reach-
     * through, so the SQL hot path and the transaction boundary are expressed
     * against a contract any host can satisfy.
     */
    private readonly shardHost: ShardHost;

    /**
     * Hibernated socket accept/enumerate/tag, alongside {@link ShardDO.shardHost}.
     * Enumeration yields handles rather than raw sockets, which is what lets the
     * per-socket memo maps key identically on the event and fan-out paths.
     */
    private readonly socketHost: SocketHost;

    /**
     * Lazily-built drizzle handle over `state.storage`. Memoised so a single
     * DO instance reuses the same dialect across handler calls. The drizzle
     * DO driver only touches `storage.sql`, so test doubles only need to
     * supply that field — see {@link ShardDOState}.
     */
    private drizzleHandle: DrizzleSqliteDODatabase | undefined;

    /**
     * Tracks transaction nesting so we can reject nested transactions —
     * SQLite-in-DO does not support them and the runtime would crash with
     * "cannot start a transaction within a transaction".
     */

    /**
     * The once-per-instance shard-init run, memoized. Absent until the first
     * dispatch on this instance; absent again after an eviction drops the heap,
     * which is precisely when init has to happen. See
     * {@link ShardDO.ensureShardInit}.
     */
    private shardInitOnce?: Promise<void>;

    private transactionDepth: number = 0;

    /**
     * Side effects queued by {@link ShardDO.deferAfterCommit} while a transaction
     * is open, in the order they were queued. Present only for the span of
     * {@link ShardDO.runInTransaction}; `undefined` means "nothing to wait for,
     * run it now".
     */
    private afterCommitQueue?: (() => Promise<void> | void)[];

    /**
     * Chain that holds every committed transaction's after-commit side effects
     * in commit order. Each link is one transaction's `flushAfterCommit`, joined
     * inside the single-writer gate so the chain order IS the commit order; see
     * {@link ShardDO.runInTransaction}. Never rejects — `flushAfterCommit` does
     * not throw.
     */
    private afterCommitTail: Promise<void> = Promise.resolve();

    /** Links on {@link ShardDO.afterCommitTail} not yet settled. See {@link ShardDO.hasUnfinishedWork}. */
    private unfinishedAfterCommitLinks = 0;

    /**
     * True once a dispatch's bounded wait for its link on
     * {@link ShardDO.afterCommitTail} expired — i.e. a hook is stuck on a remote
     * call that is not coming back.
     *
     * Later transactions then still LINK onto the chain (commit order is never
     * given up) but stop waiting for it, so a stuck embedder costs
     * {@link AFTER_COMMIT_WAIT_MS} once rather than on every mutation behind it.
     * Cleared when the chain drains back to its newest link.
     */
    private afterCommitStalled: boolean = false;

    /**
     * True while a `backfillVectors` call runs on this shard. A second call would
     * read the same cursor before the first records progress and embed the same
     * page again, so it is refused instead. `backfillSearch` needs no guard: it
     * runs synchronously, so two calls cannot interleave.
     */
    private vectorBackfillRunning: boolean = false;

    /**
     * Per-request D1 Sessions API bookmark, read from the inbound
     * `x-d1-bookmark` header at the top of `fetch` and exposed to handlers
     * via `getInboundBookmark`. Cleared between requests so a stale
     * bookmark from a previous client never leaks into the next session.
     */
    private currentRequestBookmark: string | undefined;

    /**
     * The D1 bookmark to echo on the outbound response, so the client can pin
     * subsequent reads on a replica that has seen its own write.
     *
     * Assigned ONLY by the dispatch tail, from that dispatch's own
     * {@link DispatchBookmark} sink, at a point where nothing else can be
     * mid-handler on this instance. Handlers write `sink.value`, never this
     * field: an action holds its bookmark across `await`s a sibling dispatch runs
     * inside, and a shared field loses it there.
     */
    private currentResponseBookmark: string | undefined;

    /**
     * Per-request userId forwarded from the runtime via the
     * `x-lunora-userid` header. Surfaced to handlers via
     * `getCurrentUserId`. Cleared in the `finally` block of `fetch`
     * so a stale identity from a previous client never leaks into the
     * next request.
     */
    private currentRequestUserId: string | undefined;

    /**
     * The named token each in-flight admin call was authorized with, keyed by the
     * call's own decoded `args` object — fresh per request, so concurrent calls
     * interleaving at awaits can never read each other's. A shared field cannot
     * be used here: the admin plane never re-pins its scope after an await.
     */
    private readonly adminCallTokens = new WeakMap<Record<string, unknown>, string>();

    /**
     * Per-request caller IP forwarded from the runtime via the
     * `x-lunora-client-ip` header. The runtime sources it from Cloudflare's
     * `CF-Connecting-IP` and only while running ON Cloudflare, where the edge
     * stamps that header itself; off the edge it forwards nothing rather than a
     * value the caller typed, so this stays `undefined`. Surfaced to handlers as
     * `ctx.ip` via `getCurrentIp`; cleared in the `finally` block of `fetch` like
     * the other per-request fields.
     */
    private currentRequestIp: string | undefined;

    /**
     * The origin the current `/rpc` request reached the worker on, forwarded by
     * the runtime as `x-lunora-origin` (read off the request URL there, never a
     * client header). `buildCtx` hands it to the storage factory as the fallback
     * base for signed object URLs, so a `.storage()` with no `publicBaseUrl`
     * signs against the host that asked. Cleared with the other per-request
     * fields.
     */
    private currentRequestOrigin: string | undefined;

    /**
     * The caller's CDC baseline — the changelog cursor its view of the data was at
     * when it composed this write — forwarded by the runtime as
     * `x-lunora-base-seq`. Read only by `.dropStalePatches()` tables, which
     * compare a patch's fields against the row as it stood at this cursor.
     *
     * In the request scope like `userId` and for the same reason: a queued
     * mutation admitted after a sibling's prologue would otherwise be judged
     * against ANOTHER caller's baseline, which is the exact clobber this exists to
     * prevent, inverted.
     */
    private currentRequestBaselineSeq: number | undefined;

    /** The runtime's propagated tail-bias toggle (`x-lunora-sample-errors`); `undefined` when none was sent. */
    private currentRequestSampleErrors: boolean | undefined;

    /** W3C `traceparent` of the inbound RPC; forwarded onto outbound container fetches. */
    private currentRequestTraceparent: string | undefined;

    /**
     * Trace ids for the in-flight dispatch, resolved once at entry (see
     * {@link resolveTraceAnchor}). Shared by `ctx.trace` and by the synthetic
     * root span recorded on the way out so both agree even with no inbound
     * `traceparent`. Cleared in the same `finally` as the other per-request
     * fields.
     */
    private currentRequestTrace: TraceAnchor | undefined;

    /**
     * Anchor of the in-flight trigger (`withTriggerTrace`), handed across the
     * `runner.handleAlarm()` boundary that stops the alarm handler from just
     * taking it as an argument.
     *
     * A field only because of that indirection, and read under one rule: capture
     * it into a local SYNCHRONOUSLY at the top of the handler, before any `await`.
     * Read later it is no safer than `currentRequestTrace` — a socket frame
     * interleaving at an await point would pick up the alarm's trace and file its
     * own failure under it. Everything downstream takes the captured value as a
     * parameter for exactly that reason.
     */
    private currentTriggerTrace: TraceAnchor | undefined;

    /**
     * Per-trace head-sampling state, keyed by `traceId` so concurrent dispatches on
     * the same DO instance can't clobber each other's decision. A DO interleaves
     * dispatches across `await` points, and the span-recording and error-flush
     * choke points run after a span body (or the whole dispatch) settles — by which
     * point a flat per-instance field could have been overwritten by a sibling
     * dispatch (the same hazard `dispatchTrace` guards against for the trace anchor).
     * Each entry holds `sampled` (the inbound `traceparent` flag; absent means keep,
     * so alarms, subscription re-runs and non-Lunora callers export exactly as
     * before — when false, `ctx.trace` INTERNAL spans are held out of the live export
     * and re-decided in the dispatch `finally` as a tail bias), `keepErrors` (the
     * runtime's `x-lunora-sample-errors` / `alwaysSampleErrors` toggle — a sampled-out
     * trace that errored is still exported whole unless off), `sink` (captured
     * when a sampled-out span is first held, so the `finally` can flush the trace's
     * held spans), and `held` (the sampled-out spans themselves, buffered ON THIS
     * ENTRY rather than read back from the shared span ring — the ring is bounded and
     * a concurrent trace could evict this trace's error spans before the flush, which
     * would silently defeat `alwaysSampleErrors`; bounded by
     * {@link MAX_HELD_SPANS_PER_TRACE}). Registered at dispatch entry by the
     * dispatch's own `traceId`, read by `span.traceId`, and deleted in the `finally`
     * (which drops `held` with it, so no spans leak past the dispatch).
     */
    private traceSampling = new Map<string, { held?: SpanEvent[]; keepErrors: boolean; sampled: boolean; sink?: TelemetrySink }>();

    /**
     * The per-dispatch **wide event** — everything a handler attached through
     * `ctx.span` — keyed by `traceId` for exactly the reason `traceSampling`
     * is: a DO interleaves dispatches across `await` points, and a flat field
     * would let a sibling dispatch's attributes land on this one's span.
     *
     * A wide event is the answer to "monitor everything without drowning in
     * logs": rather than a dozen `ctx.log.info` lines whose only readers are
     * humans grepping, a handler accumulates its facts onto the ONE span the
     * dispatch already emits, and the collector gets a single richly-attributed
     * record it can group and aggregate. Cost is flat — one span per request,
     * however much you attach.
     *
     * Keyed by {@link dispatchSpanKey} (trace id AND root span id) rather than
     * `traceId` alone — see there for the concurrent-dispatch collision that
     * distinction prevents.
     *
     * Bounded by {@link MAX_TRACKED_DISPATCH_SPANS}: the dispatch `finally`
     * deletes its own entry, but a ctx built outside a dispatch (an alarm, a
     * subscription re-run) mints its own anchor and has no such boundary, so the
     * map is FIFO-capped rather than trusted to drain.
     */
    private dispatchSpans = new Map<string, DispatchSpanEntry>();

    /**
     * Wire-encoded JSON of a subscription outcome's result, memoised per outcome
     * object: sockets that shared one run (see {@link ShardDO.resolveReactiveOutcomeDeduped})
     * encode it once. Weak, so it dies with the flush that produced the outcome.
     */
    private encodedOutcomes = new WeakMap<SubscriptionOutcome, string>();

    /**
     * The most recent telemetry sink seen while building a ctx — the flush handle
     * for paths that have no ctx of their own (see `flushTelemetry`). Seeded at
     * construction from {@link ShardDOOptions.telemetrySink}, so it is set before
     * the first ctx is.
     */
    private lastTelemetrySink: TelemetrySink | undefined;

    /**
     * `functionPath` + limit kind of every live-query re-run that already warned
     * near a limit. Each re-run gets a fresh tracker, so without this a query that
     * sits past 80% would warn once per subscriber per write. Bounded by the
     * app's query paths; it clears when the instance hibernates, so a query that
     * stays near a limit warns again after a wake.
     */
    private readonly rerunNearLimitWarned = new Set<string>();

    /** One-shot warning for subscriptions `broadcastDelta` skips because re-execution serves them. */
    private broadcastSkipWarned = false;

    /**
     * Client-issued idempotency key for the in-flight mutation, forwarded via the
     * `x-lunora-mutation-id` header. When set, the dispatch path dedups the call
     * by `(currentRequestUserId, mutationId)`: a replay short-circuits to the
     * cached result, and `persistIdempotentResult` records the result right
     * after the handler's writes commit so the dedup row is durable iff the
     * writes are. Absent on queries and legacy clients. Cleared in the `fetch`
     * `finally` block.
     */
    private currentRequestMutationId: string | undefined;

    /**
     * Stable per-device client id for the in-flight custom-mutator push,
     * forwarded via the `x-lunora-client-id` header. Backs the
     * `__client_watermark` table: the dispatch path classifies the paired
     * `currentRequestClientSeq` against the stored high-watermark (already
     * processed / next / out-of-order gap). Absent on legacy mutations and
     * queries (those keep the `__idempotency` path). Cleared in `fetch`'s
     * `finally`.
     */
    private currentRequestClientId: string | undefined;

    /**
     * Monotonic per-client mutation sequence for the in-flight custom-mutator
     * push, forwarded via the `x-lunora-client-seq` header (numeric). Paired
     * with `currentRequestClientId` to drive the watermark classification.
     * `undefined` when absent or non-numeric.
     */
    private currentRequestClientSeq: number | undefined;

    /**
     * The in-flight push's custom-mutator classification, stashed by `fetch`
     * before `handleRpc` so the in-transaction bookkeeping ({@link
     * ShardDO.commitMutationBookkeeping}) can advance the `__client_watermark` for
     * a `"next"` push inside the same commit as the writes. `undefined` for an
     * ordinary mutation / non-mutator push. Cleared per request.
     */
    private currentMutatorClass: ClientMutationClass | undefined;

    /**
     * Set once a mutation's replay bookkeeping (idempotency row + watermark
     * advance) has committed INSIDE the handler transaction, so the post-dispatch
     * path skips the now-redundant best-effort writes. Cleared per request; stays
     * `undefined` for actions/queries (no transaction wrapper) so their
     * dispatch-level idempotency persist still runs.
     *
     * It carries the committing dispatch's `x-lunora-mutation-id` rather than being
     * a bare boolean, because this is a SHARED field on an instance that serves
     * concurrent dispatches — see {@link ShardDO.recordPostDispatchBookkeeping} for
     * what a bare boolean let a concurrent mutation do to an action's replay guard.
     * A mutation carrying no id records `{ mutationId: undefined }`, which is still
     * distinguishable from "nothing committed".
     */
    private mutationBookkeeping: { mutationId: string | undefined } | undefined;

    /**
     * Wall-clock millis of the last `__idempotency` GC sweep on this warm
     * instance. The dedup write throttles `trimIdempotent` to at most once an
     * hour off this field (in-memory, so a fresh instance just sweeps on its
     * first mutation) — keeping the 24h-retention cleanup off the per-mutation
     * hot path without needing a separate alarm/cron.
     */
    private lastIdempotencyTrimAt = 0;

    /**
     * Claims on idempotency ids whose handler is running on the UNGATED
     * dispatch path right now. See {@link InFlightClaims} for the whole
     * at-least-once argument, the staleness ceiling, and the single-live-instance
     * requirement it places on the `ShardHost`.
     */
    private readonly inFlightClaims = new InFlightClaims();

    /**
     * The CDC presence and epoch memos, and the once-per-wake fork seal. Built
     * from a `sql` thunk, so this field initializer can run before the
     * constructor assigns the storage it reads.
     */
    private readonly cdcMeta = new CdcMeta({ sql: () => this.sql as SqlExec });

    /**
     * Changelog retention: the throttled sweep that bounds `__cdc_log` and the
     * archive-backed read that serves a consumer once it can no longer be
     * answered from the live log.
     *
     * Every input is a thunk, so this field initializer can run before the
     * constructor has assigned `env` — and so `sql` and the retention floor are
     * read at the moment the sweep uses them rather than the moment this was
     * built, which is the property the deferred destructive step depends on.
     */
    private readonly cdcRetention = new CdcRetentionRunner({
        enabled: () => this.cdcMeta.cdcEnabled(),
        env: () => this.env,
        epoch: () => this.currentCdcEpoch(),
        recordError: (scope, error) => {
            this.recordShapeError(scope, error);
        },
        retentionFloor: (sql) => this.retentionFloor(sql),
        sealTimeline: () => {
            this.sealForkedTimeline();
        },
        shardKey: () => this.currentShardKey(),
        sql: () => this.sql as SqlExec,
        waitUntil: (promise) => this.shardHost.waitUntil?.(promise),
    });

    /**
     * Per-request identity envelope forwarded from the runtime via the
     * `x-lunora-identity` JSON header. Stores claims like `email`,
     * `name`, or custom roles populated by `resolveIdentity` on the
     * worker. Surfaced to handlers via `getCurrentIdentity`.
     */
    private currentRequestIdentity: Record<string, unknown> | undefined;

    /**
     * Whether the in-flight `/rpc` call is a trusted server-initiated dispatch
     * (scheduler/cron), signalled by the `x-lunora-system` header that only the
     * worker's authorized dispatch path sets. When true, `handleRpc` may invoke
     * `internal` functions; client RPCs never carry it, so internals stay
     * unreachable across the external boundary. Cleared in `fetch`'s `finally`.
     */
    private currentRequestSystem = false;

    /**
     * Tables written during the in-flight RPC, accumulated by
     * `recordChangedTable`. Drained after `handleRpc` returns to drive
     * `refreshSubscriptions`. `null` when no write has happened yet so
     * the common read-only path allocates nothing.
     */
    private pendingChangedTables: Set<string> | undefined = undefined;

    /**
     * Index positions written during the current RPC, keyed by table. A value of
     * `undefined` means at least one write to that table had no derivable
     * position, so the table cannot be narrowed for this batch. Drained
     * alongside {@link ShardDO.pendingChangedTables}.
     */
    private pendingChangedKeys: Map<string, IndexKeyEntry[] | undefined> | undefined = undefined;

    /**
     * D1 bookmarks the `.global()` writes behind {@link ShardDO.pendingChangedTables} reported, recorded with
     * their tables by {@link ShardDO.recordGlobalWrite} so they travel with them however dispatches interleave.
     * Keyed by the writer that reported each, which keeps only its latest: one session's bookmark only
     * moves forward, so the last covers every earlier write of that writer.
     */
    private pendingChangedBookmarks: Map<object, string> | undefined = undefined;

    /**
     * The `.global()` tables behind {@link ShardDO.pendingChangedTables}. A write the writer announced
     * before its transaction committed invalidated the reactive cache too early to cover a read made
     * during that transaction, so the flush, which runs after the commit, invalidates them again.
     */
    private pendingGlobalWriteTables: Set<string> | undefined = undefined;

    /** Live queries a refresh ran that recorded no result, so the poll cannot learn what they read. */
    private readonly unrecordedQueries = new WeakMap<object, Set<string>>();

    /** Whether this instance has warned that a live query reads a `.global()` table nothing polls for. */
    private warnedUnpolledGlobalRead = false;

    /** When the poll last re-ran global live queries without a changelog answer; see {@link ShardDO.refreshFromGlobalPoll}. */
    private lastBlindRefreshAt: number | undefined;

    /** Coalesced twin of {@link ShardDO.pendingChangedBookmarks}; see {@link refreshReadBookmark}. */
    private pendingRefreshBookmarks: Set<string> | undefined = undefined;

    /** Coalesced twin of {@link ShardDO.pendingChangedKeys} for the in-flight refresh pass. */
    private pendingRefreshKeys: Map<string, IndexKeyEntry[] | undefined> | undefined = undefined;

    /**
     * Coalesced set of tables awaiting a subscription-refresh pass, merged
     * across every {@link ShardDO.flushChangedTables} call that lands while a
     * pass is already draining. The single drain loop
     * ({@link ShardDO.drainSubscriptionRefreshes}) owns this set; a burst of N
     * writes to the same table therefore collapses into one (or two) refresh
     * passes instead of N, so each affected subscription's handler re-runs once
     * per burst rather than once per write. `undefined` when nothing is pending.
     */
    private pendingRefreshTables: Set<string> | undefined = undefined;

    /** True while {@link ShardDO.drainSubscriptionRefreshes} is running; the single-waiter gate that coalesces concurrent flushes. */
    private refreshInFlight = false;

    /**
     * Sockets inside a bracketed refresh visit (see {@link ShardDO.inRefreshBatch}):
     * `false` until the visit sends its first frame, which opens the bracket.
     */
    private readonly refreshBatches = new WeakMap<ShardSocketLike, boolean>();

    /** Subscription memos and the socket table index the write-flush fan-outs filter on. */
    private readonly socketIndex = new SocketTableIndex();

    /**
     * Decoded socket attachments, so a write flush's two fan-out passes do not each
     * `deserializeAttachment` (a structured-clone decode of up to 16 KiB) on every
     * socket. Filled on first read and replaced by every write through
     * {@link ShardDO.writeAttachment}. In memory only: after hibernation the new
     * instance starts empty and decodes each socket once. Entries are shared, so a
     * reader never mutates one; a writer edits {@link ShardDO.readAttachmentCopy}.
     */
    private readonly attachmentCache = new WeakMap<ShardSocketLike, SocketAttachment>();

    /** Sockets whose `serializeAttachment` already reports into {@link ShardDO.attachmentCache}. */
    private readonly cacheWiredSockets = new WeakSet<ShardSocketLike>();

    /**
     * Sockets whose attachment the runtime refused to grow by a table set: the sets were shed for a
     * registration, or a widening write threw. Near the size limit every push would otherwise retry a
     * refused serialize; the mark lifts when an unsubscribe makes the attachment smaller, and a wake
     * clears it, which costs one more attempt.
     */
    private readonly tableSetsRefused = new WeakSet<ShardSocketLike>();

    /** One-shot warning for the first socket that could not hold its table sets. */
    private tableSetsRefusedWarned = false;

    /**
     * Subscriptions whose refresh keeps throwing, so a deterministic failure is
     * not re-run (and re-announced) on every write flush. In memory only, like
     * the subscription memos: a cold DO forgets and simply retries.
     */
    private readonly subscriptionFailures = new SubscriptionFailureLatch();

    /**
     * Count of committed write batches handed to {@link ShardDO.flushChangedTables}.
     * A subscription run captures it BEFORE it reads, and the value lands on the
     * memo it produces ({@link SubscriptionMemo.generation}), so a run that parked
     * on non-storage I/O (the input gate is open there) while a write committed
     * and a newer run pushed cannot overwrite that newer value with its own.
     * In-memory only, like the memos it orders.
     */
    private writeGeneration = 0;

    /** In-flight subscription seeds by stamp and run key; see {@link ShardDO.resolveSeedOutcome}. */
    private readonly seedRuns = new Map<string, SharedReactiveRun>();

    /**
     * Function paths a ctx has been seen reading its caller through (`ctx.auth`,
     * `ctx.ip`, or any facade built from them). Sticky for the instance's
     * lifetime: once a path reads identity, its live runs are never shared across
     * callers again.
     */
    private readonly identityReadPaths: Set<string> = new Set<string>();

    /**
     * Function paths a vouched live run completed without reading its caller, and
     * not in {@link ShardDO.identityReadPaths}: their runs are shared across
     * subscribers whatever their identity. A path starts outside this set, so its
     * first run is always keyed by caller.
     */
    private readonly identityFreePaths: Set<string> = new Set<string>();

    /**
     * Per-socket poke baseline for shape subscriptions: maps each shape's
     * subscription id to the `__cdc_log` cursor it has been poked through.
     * `pokeShapeSubscribers` reads each op page since this cursor and advances
     * it to the flush watermark.
     *
     * This is a hot in-memory **cache** over the durable `__shape_poke_cursor`
     * table (keyed by the socket's `connectionId` + subId), mirroring
     * {@link ShardDO.globalShapeSnapshots}: a hibernation eviction clears the
     * WeakMap, so on the next wake {@link ShardDO.readShapeMemoCursor} misses
     * and falls back to the stored cursor, then the shape's subscribe-time
     * `sinceSeq` off the attachment, and finally `0` — without the durable
     * fallback, every wake's first write would rescan the entire retained
     * `__cdc_log` for that table from `0` instead of resuming where the
     * socket left off.
     */
    private readonly shapeMemos = new WeakMap<ShardSocketLike, Map<string, ShapeMemo>>();

    /**
     * Per-socket, per-**global**-shape membership snapshot: maps each global
     * shape's subscription id to a `key → projected-value JSON` map of the rows
     * last poked to that socket. A `.global()` (D1) table has no op-log to diff,
     * so {@link ShardDO.refreshGlobalShape} re-reads the full membership on each
     * alarm tick and diffs it against this snapshot to compute the poke. Parallel
     * to {@link ShardDO.shapeMemos} (the cursor baseline for poke-live shapes).
     *
     * This is a hot in-memory **cache** over the durable `__global_shape_snapshot`
     * table (keyed by the socket's `connectionId` + subId): a hibernation eviction
     * clears the WeakMap, so on the next alarm wake {@link ShardDO.readGlobalSnapshot}
     * misses and re-loads the baseline from SQLite — without it, the diff would run
     * against an empty baseline and a row deleted from D1 while the DO slept would
     * never be poked as a `delete`, lingering on the client as a phantom row.
     */
    private readonly globalShapeSnapshots = new WeakMap<ShardSocketLike, Map<string, Map<string, string>>>();

    /**
     * Whether the `__global_shape_snapshot` table has actually answered a read on
     * this instance.
     *
     * Separates "the durable row is missing" from "there is no durable store at
     * all". A unit harness passes a stub `sql` handle, so every snapshot read and
     * write throws and the baseline lives only in
     * {@link ShardDO.globalShapeSnapshots} — the documented pre-durable behaviour,
     * and not something to log or to treat as a lost baseline. On a real shard the
     * table is created by migration, so the first read sets this and a missing row
     * from then on means exactly what it says.
     */
    private durableSnapshotStoreAvailable = false;

    /**
     * When the currently armed poll alarm is due, or `undefined` when none is.
     * Guards {@link ShardDO.scheduleGlobalPoll} from re-arming on every seed;
     * cleared in {@link ShardDO.alarm} before the poll so a still-subscribed shape
     * re-arms.
     *
     * The TIME, not a bare boolean. The alarm is shared by three tiers, and the
     * one an alarm tick re-arms is the EARLIEST due across them — with no global
     * subscribers that is a `.source()` refresh which can be hours out. A bare
     * flag made every later caller a no-op, so a fresh `.global()` shape seed
     * (which wants the 2 s floor) waited out that pending alarm on every warm
     * instance until eviction. Comparing targets re-arms whenever an EARLIER wake
     * is asked for, and stays a no-op otherwise — a DO has one alarm, and
     * `setAlarm` replaces it.
     */
    private globalPollArmedAt: number | undefined;

    /**
     * Whether this instance has already logged the current breaker trip. Reset when
     * a re-arm is admitted again. In-memory on purpose: a new instance logs once more,
     * which is the right amount of noise for a trip that outlives an eviction.
     */
    private alarmRearmTripLogged = false;

    /**
     * When each schedule-rate target's trip was last logged on this instance (see
     * schedule-rate-breaker.ts). A target logs at most once per window. Steady load sitting
     * at the limit alternates admits and refusals, so a flag cleared on admit would log on
     * every refusal. In-memory on purpose, like the alarm breaker's trip flag.
     */
    private readonly scheduleRateTripLoggedAt = new Map<string, number>();

    /** Monotonic per-DO poke id source; correlates a poke's `pokeStart`/`pokePart`/`pokeEnd` frames. */
    private pokeSequence = 0;

    /** Per-socket whisper-rate token bucket (see {@link ShardDO.WHISPER_RATE_BURST}). In-memory; resets on hibernation. */
    private readonly whisperBuckets = new WeakMap<ShardSocketLike, { last: number; tokens: number }>();

    /** The room-join admission bucket, kept apart from `whisperBuckets` so message traffic cannot starve joins. */
    private readonly roomJoinBuckets = new WeakMap<ShardSocketLike, { last: number; tokens: number }>();

    /** Per-socket, per-topic membership change counter; see `membershipEpoch`. */
    private readonly membershipEpochs = new WeakMap<ShardSocketLike, Map<string, number>>();

    /**
     * Topics whose join is recorded but whose `onJoin` has not settled. Room broadcasts skip
     * them, so a socket never receives room traffic before its join committed.
     */
    private readonly pendingRoomJoins = new WeakMap<ShardSocketLike, Map<string, number>>();

    /**
     * Cleared once a complete sweep finds no retained shapes (or rooms) left on any socket. Delivery
     * authorization refuses new ones at the envelope gate, so nothing re-arms a flag within an
     * instance; a new instance starts true and sweeps once.
     */
    private retainedRoomsNeedCleanup = true;
    private retainedShapesNeedCleanup = true;

    /**
     * Topics whose join was refused. A leave queued behind a refused join pairs with no
     * committed join, so it must not run `onLeave`.
     */
    private readonly failedRoomJoins = new WeakMap<ShardSocketLike, Set<string>>();

    /** Room events queued on each socket and not yet run; bounded by `MAX_QUEUED_ROOM_EVENTS`. */
    private readonly queuedRoomEvents = new WeakMap<ShardSocketLike, number>();

    /** Route events queued on each socket and not yet run; bounded by `MAX_QUEUED_SOCKET_EVENTS` for frames. */
    private readonly queuedSocketEvents = new WeakMap<ShardSocketLike, number>();

    /** Sockets whose close is in progress: their room membership is being torn down, so nothing new may join or leave. */
    private readonly closingSockets = new WeakSet<ShardSocketLike>();

    /** Per socket, the subscribe ids waiting on their function's load; see {@link ShardDO.subscribeOutlivedLoad}. */
    private readonly loadingSubscribes = new WeakMap<ShardSocketLike, Map<string, symbol>>();

    /**
     * Sockets holding at least one live grant, so a publish visits only grant holders. Kept as a
     * superset of the truth: `deliverLiveLocal` re-checks each socket's attachment, and drops an
     * entry whose grants are gone. In-memory, so a hibernation wake empties it;
     * {@link ShardDO.ensureLiveSocketIndex} rebuilds it with one scan the first time it is needed.
     */
    private readonly liveGrantSockets = new Set<ShardSocketLike>();

    /** Sockets by the `connectionId` stamped at accept, so a control call finds its socket without a scan. Maintained like {@link ShardDO.liveGrantSockets}. */
    private readonly liveSocketsByConnection = new Map<string, ShardSocketLike>();
    private liveSocketIndexBuilt = false;

    /** Tail of each socket's queued room-handler events; see `dispatchRoomEvent`. */
    private readonly roomChains = new WeakMap<ShardSocketLike, Promise<void>>();

    /** Route sockets whose `onClose` has been queued. A close the server starts is queued at the drop, so the later close the host delivers does not run it again. */
    private readonly routeCloseSent = new WeakSet<ShardSocketLike>();

    /**
     * Memoised `onWhisper` verdicts for this socket, keyed `"<action>:<topic>"`
     * (see {@link ShardDO.authorizeWhisper}). In-memory and deliberately so: a
     * cursor stream whispers many times a second and the authorizer is a database
     * query, so re-running it per frame would make the cheap primitive expensive.
     * Resetting on hibernation is the fail-safe direction — the next frame after a
     * wake re-checks. Bounded by
     * {@link ShardDO.MAX_WHISPER_VERDICTS_PER_SOCKET}.
     *
     * An entry is a `Promise<boolean>` while its authorizer is in flight and the
     * settled verdict afterwards. The pending form is what makes the bound hold:
     * it occupies the slot from before the first await, so concurrent frames see
     * the pair as taken rather than all passing an unchanged size check.
     */
    private readonly whisperVerdicts = new WeakMap<ShardSocketLike, Map<string, Promise<boolean> | boolean>>();

    /**
     * Live-topic SSE subscribers, keyed by the server-minted connection id
     * returned on the connect response (`LIVE_CONNECTION_HEADER`). Each entry
     * holds the topic set the connection is subscribed to and the stream
     * controller frames are written into.
     *
     * In-memory on purpose and unlike whisper membership this is NOT on a
     * hibernation attachment: an SSE response is an in-flight DO request, so the
     * subscriber cannot outlive the instance that owns the stream — losing the
     * map means the stream is gone too. That is also the hot-shard ceiling: the
     * registry is a single shard object per shard key, so a very busy topic is a
     * hot object; shard by `?shard=<key>` when throughput matters.
     */
    private readonly liveSubscribers = new Map<string, LiveSubscriber>();

    /** The keepalive timer for open live streams. Runs only while at least one is open. */
    private liveKeepalive: ReturnType<typeof setInterval> | undefined;

    /** SSE response bodies this instance created that are neither closed nor cancelled. See {@link ShardDO.hasUnfinishedWork}. */
    private openLiveStreams = 0;

    /**
     * Per-socket {@link AbortController} map keyed by stream id, used to
     * propagate a client unsubscribe (or a socket close) into the user
     * handler. In-memory only: a hibernation drops the controllers, which is
     * fine because the corresponding socket is gone too — the iterator
     * pumping into it would have nowhere to write.
     */
    private readonly streamCancellers = new WeakMap<ShardSocketLike, Map<string, AbortController>>();

    /**
     * Live producers for durable streams, keyed by run key. In-memory on
     * purpose: it tracks who is *currently* producing, while the transcript
     * itself lives in SQLite. A run whose entry is missing but whose row still
     * says `running` was interrupted by an eviction — see
     * {@link ShardDO.attachDurableStream}.
     */

    /**
     * Durable-stream runs for this shard. The engine owns the state machine and
     * the producer; this class only adapts sockets onto it.
     */
    private readonly durableStreams = new DurableStreamRunner({ sql: () => this.sql as SqlExec, waitUntil: (promise) => this.shardHost.waitUntil?.(promise) });

    /**
     * Lifetime request counters surfaced by the `__lunora_admin__:getMetrics`
     * RPC. In-memory only — they reset when the DO hibernates or restarts, which
     * is the right granularity for a "since this instance woke" health readout
     * (durable aggregation would be a separate, heavier feature).
     *
     * `subscriptionRefreshErrors` (DO-01) rides along the same lifetime/in-memory
     * shape: incremented, alongside a structured log, wherever a live-query
     * refresh or shape poke swallows a per-subscription/per-socket error so its
     * siblings can keep flushing (`refreshSubscriptions`, `pokeShapeSubscribers`
     * via `recordSubscriptionRefreshError`). It IS on the `getMetrics` wire
     * response (`collectMetrics`); a studio panel charting it is a follow-up.
     */
    private readonly metrics = { errors: 0, requests: 0, sinceMs: Date.now(), subscriptionRefreshErrors: 0 };

    /**
     * Running fan-out cost counters surfaced by the
     * `__lunora_admin__:getFanoutMetrics` RPC — one tally for the reactive
     * shape-poke path (`pokeShapeSubscribers`) and one for the whisper broadcast
     * path (`broadcastWhisper`). Each pass records the sockets it iterated (the
     * O(subscribers) cost) and delivered to. In-memory and reset on
     * hibernation/restart, sharing `metrics.sinceMs` as the "since this instance
     * woke" epoch. This is the observability half of plan 075's auto-elastic
     * relay tier (Phase 1): measure the per-flush fan-out cost so the promotion
     * threshold is grounded in real numbers, with no behavior change.
     */
    private readonly fanout = { shapePoke: createFanoutCounters(), whisper: createFanoutCounters() };

    /**
     * The `.global()` changelog position the last poll tick observed, or
     * `undefined` on a cold instance. In-memory on purpose: losing it costs one
     * full re-read pass, which is the safe direction — a stale persisted cursor
     * would let a tick skip a table that HAD changed.
     */
    private globalPollCursor: number | undefined;

    /**
     * Set when a shape failed to settle in the last poll tick, forcing the next one
     * to read every shape unconditionally. See {@link GlobalPollTick.resyncRequested}
     * for why a shared cursor leaves no cheaper recovery.
     */
    private globalResyncRequested = false;

    /**
     * Wall-clock millis of the last unconditional `.global()` membership pass.
     * Bounds how long a write this deployment cannot see in its own changelog —
     * an out-of-band writer against the global database — can go unnoticed.
     */
    private lastGlobalResyncAt = 0;

    /**
     * The runtime's Durable Object namespace binding name (e.g. `"SHARD"`),
     * learned from `x-lunora-shard-binding` so a DO can address its siblings
     * (`this.env[binding].getByName(...)`) for the relay hub. Absent in single-DO
     * mode / the unit harness — when absent, the relay tier is inert and whispers
     * stay shard-local (no behavior change).
     *
     * NOT sent on every inbound request: the worker stamps it on the WebSocket
     * upgrade and on a replica-routed RPC, and a sibling DO stamps it on the
     * relay/replica POSTs — the owner `/rpc` path does not. So this field is
     * "whatever the last request that carried one said", which is why it is kept
     * across requests rather than re-read per request, and why `OwnerRelay`
     * persists the learned value in SQLite instead of trusting it to be live.
     */
    private shardBinding: string | undefined;

    /**
     * This shard's registrations with the shard registry. Built from thunks, so
     * this field initializer can run before the constructor assigns `state` and
     * `env`, and `shardRegistry` stays the subclass's hook, asked per write.
     */
    private readonly shardRegistration = new ShardRegistration({
        env: () => this.env,
        jurisdiction: () => this.state.id?.jurisdiction,
        registry: () => this.shardRegistry(),
        shardKey: () => this.currentShardKey(),
        sql: () => this.sql as SqlExec,
    });

    /**
     * Memoised {@link ShardDO.currentAdminBinding} result, keyed by the token it
     * was derived from so a rotation within one isolate re-derives rather than
     * serving the old fingerprint.
     */
    private adminBindingMemo: { binding: Promise<string>; token: string } | undefined;

    /**
     * The auto-elastic fan-out relay collaborator (plan 075) — an {@link OwnerRelay}
     * or {@link RelayMember} chosen ONCE from this DO's name, or `undefined` for an
     * unnamed (single-DO) DO where the relay tier is inert. All relay state +
     * transport lives on it, reached back through the {@link RelayHost} adapter, so
     * owner-only state can never sit next to relay-only state on this class.
     */
    private readonly relay: OwnerRelay | RelayMember | undefined;

    /**
     * The read-replica collaborator — set only on a DO whose name marks it as a
     * replica of another shard, `undefined` on an owner (and on an unnamed
     * single-DO shard, where there is nothing to replicate from).
     */
    private readonly replica: ReturnType<typeof createReplicaLink>;

    /**
     * The owner half of the replica seam — what answers `/_lunora/replica` for
     * the replicas following this shard. Present on every DO, because a DO
     * cannot know whether anything follows it until something asks.
     */
    private readonly replicaOwnerHost: ReplicaOwnerHost;

    /**
     * Declared indexes (`table:index`) a query has exercised since this instance
     * woke, stamped by `getCtxDbIndexUseHook`. In-memory and reset on
     * hibernation/restart — drives the `unused_index` runtime advisory.
     */
    private readonly usedIndexes = new Set<string>();

    /**
     * Successful request-log rows not yet written, in dispatch order, each already
     * deploy-attributed and timestamped at its dispatch. Written as one batch once it
     * holds `min(metricsFlushEvery(), REQUEST_LOG_MAX_BATCH)` entries or
     * {@link REQUEST_LOG_FLUSH_DELAY_MS} after the first entry arrived, whichever
     * comes first, and before any error or container row and every read of
     * `__lunora_reqlog__` (see {@link ShardDO.flushRequestLog}). So a success row is
     * written at most one batch or one second after its dispatch; an instance that
     * dies inside that window loses those SUCCESSFUL rows. Errors are never buffered.
     *
     * A live Logs/Issues view in production catches up on the next write-flush or
     * error, as it always has (a success never marked the table changed); a
     * success it re-reads may still sit here until its batch is written. Writing
     * through while such a view is open would need to know one is: the socket
     * table index keeps no per-table count, and those views are admin-wildcard
     * memos that match every table, so finding one is a scan over every socket
     * per dispatch.
     */
    private readonly pendingRequestLog: PendingRequestLogRow[] = [];

    /** Armed when the first entry enters an empty {@link ShardDO.pendingRequestLog}; any write of the buffer clears it. */
    private requestLogTimer: ReturnType<typeof setTimeout> | undefined;

    /**
     * Per-function counters and the coalesced durable delta. Built from thunks,
     * so this field initializer can run before the constructor assigns `env`
     * and `shardHost`.
     */
    private readonly functionMetrics = new FunctionMetrics({
        env: () => this.env,
        sql: () => this.shardHost.sql,
    });

    /**
     * Recent RPC errors on this shard instance, surfaced by the
     * `__lunora_admin__:getLogs` RPC. In-memory only and bounded — like
     * `metrics`, it resets on hibernation/restart. We only capture RPC
     * dispatch failures here (path + error message), not user `console.*` output:
     * intercepting the console cheaply isn't possible, so this is honestly a
     * "recent RPC errors on this instance" feed, not a general application log.
     */
    private readonly logs = new LogBuffer();

    /**
     * Custody for deferred `ctx.scheduler` calls. Built from thunks, so this field
     * initializer can run before the constructor assigns the hosts, and the
     * `scheduleOutboxScheduler` hook stays the subclass's, asked per attempt.
     */
    private readonly scheduleOutboxRunner = new ScheduleOutboxRunner({
        admitScheduleRate: (target) => this.admitScheduleRate(target),
        logs: () => this.logs,
        recordAudit: (call, op, fields) => {
            this.recordAudit(call, op, fields);
        },
        scheduleGlobalPoll: async (atMs, rethrow) => this.scheduleGlobalPoll(atMs, rethrow),
        scheduler: () => this.scheduleOutboxScheduler(),
        sql: () => this.sql as SqlExec,
    });

    /**
     * Recent `ctx.trace` spans (plus the synthetic per-dispatch root), powering
     * the studio's Traces panel. In-memory and hibernation-volatile like
     * `logs` — production tracing ships to a collector via `otlpSink`.
     */
    private readonly spans = new SpanBuffer();

    /**
     * Running aggregates of `ctx.metrics.*` measurements, powering the studio's
     * Metrics panel. In-memory and hibernation-volatile like `logs` and
     * `spans`, but folds samples into per-series totals rather than ringing
     * raw events — production aggregation ships to a collector via the sink.
     */
    private readonly metricSeries = new MetricBuffer();

    /**
     * Tables the in-flight dispatch full-scanned (read via `SCAN_DEP`, no index
     * / point lookup). Allocated at the top of each `/rpc` dispatch and drained
     * into `recordFunctionCall` once the handler returns, so the durable
     * `__lunora_metrics_scans` attribution can pin a slow function to the
     * table(s) it scanned. Independent of the per-dispatch
     * {@link QueryReadScope} (which only exists when the reactive cache is
     * enabled), so the causal signal is collected even on a cache-less shard.
     * Stamped by `getCtxDbReadHook`.
     */
    private currentScannedTables: Set<string> | undefined;

    /**
     * Declared indexes the in-flight dispatch exercised (used to narrow a read,
     * via `onIndexUse`), keyed by `JSON.stringify([table, index])`. Allocated at the top of each
     * `/rpc` dispatch and drained into `recordFunctionCall` once the handler
     * returns, so the durable `__lunora_metrics_index` hit counter — the producer
     * behind the advisor dead-index lint — records on the same dispatch path as
     * the scan attribution. Stamped by `getCtxDbIndexUseHook`.
     */
    private currentIndexHits: Set<string> | undefined;

    /**
     * Per-DISTINCT-statement SQL samples collected during the current `/rpc`
     * dispatch by the instrumented `sql` getter, keyed by the raw query text.
     * Drained into the durable `__lunora_metrics_queries` table after the
     * handler returns (same pattern as `currentScannedTables` /
     * `currentIndexHits`). `undefined` when no dispatch is in flight; allocated
     * fresh per dispatch so a previous request's samples never leak into the
     * next one.
     *
     * Keyed by the raw query string rather than a growing array: a handler
     * that queries in a loop reuses the SAME prepared-statement text on every
     * iteration (bind parameters travel separately via `...params`, never
     * inlined into `query`), so folding each call into its entry as it lands
     * collapses the loop to one entry — {@link FunctionMetrics.foldStmtSamples} then
     * pays one upsert per DISTINCT statement instead of one per raw execution.
     * Bounded at {@link MAX_STMT_SAMPLES_PER_DISPATCH} distinct entries; past
     * that, a brand-new statement shape (ad-hoc SQL built per iteration) is
     * dropped and `currentStmtSamplesTruncated` is set — already-tracked
     * statements keep folding regardless.
     *
     * `rowsRead`/`rowsWritten` come from the cursor's own counters — rows
     * SCANNED and WRITTEN, which is what storage bills — falling back to the
     * result-set size only on a host that doesn't expose them.
     */
    private currentStmtSamples: Map<string, StmtSample> | undefined;

    /**
     * The instrumented `sql` proxy built for {@link ShardDO.currentStmtSamples},
     * and the samples map it was built for.
     *
     * `get sql()` is read on essentially every storage call, and a fresh `Proxy`
     * per read is not only an allocation: the resume path memoizes this shard's
     * table catalog in a `WeakMap` keyed by the handle, so a new object each read
     * meant that memo never once hit during a dispatch — it re-scanned
     * `sqlite_master` every time, which is the 18% of `evaluateResume` the memo
     * exists to remove.
     */
    private instrumentedSql: undefined | { proxy: unknown; samples: Map<string, StmtSample> };

    /**
     * Set when `currentStmtSamples` hit {@link MAX_STMT_SAMPLES_PER_DISPATCH}
     * distinct statements and a brand-new shape was dropped this dispatch.
     * Folded onto the dispatch's wide event as `db.stmt_samples_truncated`
     * (mirrors `database-telemetry.ts`'s `db.spans_truncated`) so a truncated
     * leaderboard contribution reads as partial rather than complete.
     */
    private currentStmtSamplesTruncated: boolean | undefined;

    public constructor(state: ShardDOState, env: unknown, options: ShardDOOptions = {}) {
        this.state = state;
        this.env = env;
        this.deliveryAuthorization = options.deliveryAuthorization;

        // Settle the host-tracing probe before the first dispatch, so every
        // dispatch — including the isolate's first — reads it synchronously (the
        // root-span mirror in `recordDispatchRootSpan` has no await to wait on).
        // Memoized and self-catching, so the gate costs one dynamic import once.
        state
            .blockConcurrencyWhile?.(async () => {
                await resolveHostTracing();
            })
            .catch(() => {
                /* unreachable: the probe catches its own failures */
            });

        // Build the provider-neutral Cloudflare host adapters and mount the
        // host-neutral shard engine runner. The runner owns the platform contract
        // seam; `fetch`/`alarm` delegate through it. First slice: the runner
        // forwards back to the existing Cloudflare-specific implementations so
        // tests and public API stay stable.
        this.shardHost = createShardHost(state as never);
        this.socketHost = createSocketHost(state as never);
        this.secretValues = createSecretValueHost(state.storage as never, env);
        this.runner = new ShardRunner(this.shardHost, this.socketHost, {
            handlers: {
                handleAlarm: () => this.handleAlarmCloudflare(),
                handleFetch: (request) => this.handleFetchCloudflare(request),
            },
        });

        if (options.reactiveCache) {
            this.reactiveCache = new ReactiveCache(options.reactiveCache);
        }

        this.ctxDbCacheWired = options.ctxDbCacheWired ?? false;

        try {
            this.lastTelemetrySink = options.telemetrySink?.();
        } catch {
            // Best-effort — a throwing sink factory must not stop the Durable
            // Object from constructing; the first ctx resolves it again.
        }
        this.ctxDbRelationOptions = {
            ...(options.maxRelationKeys === undefined ? {} : { maxRelationKeys: options.maxRelationKeys }),
            ...(options.relationExistsPushDown === undefined ? {} : { relationExistsPushDown: options.relationExistsPushDown }),
        };

        // What every internal tier needs from this DO: its own name (the role
        // signal), the env, the namespace binding, and SQLite. Built once and
        // spread into each tier's host so the four can never drift apart.
        const sibling: ShardSiblingHost = {
            doName: () => this.runner.shardKey,
            env: () => this.env,
            shardBinding: () => this.shardBinding,
            // Read off THIS DO's own id, not off config or a request header: the
            // id carries the jurisdiction it was minted under, so a shard always
            // resolves siblings through the same subnamespace it lives in — with
            // nothing to configure, nothing to transport, and no way for a
            // request to claim a different one.
            shardJurisdiction: () => this.state.id?.jurisdiction,
            sql: () => this.sql as SqlExec,
        };

        // The relay tier reaches this DO back through a narrow adapter; the role-typed
        // collaborator (owner vs relay) is fixed once from the DO name (plan 075).
        const host: RelayHost = {
            ...sibling,
            buildShapeDiff: (resolved, fromCursor, toCursor) => this.diffRelayedShape(resolved, fromCursor, toCursor),
            relayRoomEvent: (event) => this.relayRoomEvent(event),
            computeOpLogShapeSeed: (shape, resolved) => this.computeOpLogShapeSeed(shape, resolved),
            currentCdcEpoch: () => this.currentCdcEpoch(),
            deliverWhisperLocal: (topic, frame, exclude) => this.deliverWhisperLocal(topic, frame, exclude),
            deliverLiveLocal: (topic, key, frame) => this.deliverLiveLocal(topic, key, frame),
            dropIfLapsed: (ws) => this.dropIfLapsed(ws),
            liveControl: (control) => this.handleLiveSocketControl(control),
            getWebSockets: () => this.runner.sockets(),
            maskMetadata: () => this.maskMetadata(),
            nextPokeId: () => {
                this.pokeSequence += 1;

                return `poke-${String(this.pokeSequence)}`;
            },
            readAttachment: (ws) => this.readAttachment(ws),
            recordShapePokeFanout: (iterated, delivered, elapsedMs) => {
                this.fanout.shapePoke = recordFanoutPass(this.fanout.shapePoke, iterated, delivered, elapsedMs);
            },
            resolveShape: (name, args, identity) => this.resolveShape(name, args, identity),
            rlsMetadata: () => this.rlsMetadata(),
        };

        this.relay = this.deliveryAuthorization ? undefined : createRelayLink(host);

        // Region-local read replicas. Same rule as the relay tier: the role is
        // fixed once from the DO name. The owner half is what SERVES
        // `/_lunora/replica`; `this.replica` is set only on a DO that follows one.
        //
        // The three CDC readers pass `undefined` straight through — it means
        // "this shard has no changelog", and the replica tier refuses to
        // replicate a shard that cannot be followed rather than inventing a
        // timeline out of a sentinel.
        this.replicaOwnerHost = {
            ...sibling,
            exportRows: async () => this.runShardExport({}),
            ownerCursor: () => this.currentCdcCursor(),
            ownerEpoch: () => this.currentCdcEpoch(),
            // The PAYLOAD floor, not the key floor. A replica replays post-images,
            // and payload compaction keeps keys while dropping documents — so
            // `minCdcSeq` would advertise a position from which replay is
            // impossible, and the follower would sit below the real floor forever
            // without ever being told to bootstrap.
            ownerFloor: () => (this.cdcMeta.cdcEnabled() ? minCdcReplayableSeq(this.sql as SqlExec) : undefined),
            readChanges: (sinceSeq, limit) => this.runShardCdcSync({ limit, sinceSeq }),
            // `COUNT(*)` per user table — cheap next to building the snapshot,
            // which is the whole point: the bootstrap cap has to be decided
            // before the rows are materialized, not after. Only the tables the
            // export ships count: a schema table has declared columns, while the
            // CDC log, index companions and any non-schema table on this shard do
            // not — counted, they made a modest shard refuse every replica.
            rowCount: () =>
                listTables(this.sql as SqlExec)
                    .filter((table) => this.tableColumns(table.name).length > 0)
                    .reduce((total, table) => total + table.rowCount, 0),
        };
        this.replica = createReplicaLink({
            ...sibling,
            applyChanges: async (changes) => {
                // One storage transaction per page: the follow cursor only moves past a
                // whole page, so a change that throws midway must not leave the rows
                // before it applied behind a cursor that says they were not.
                // Independent: waits for the writer gate rather than failing the page when another
                // transaction happens to be open on this DO.
                const { applied } = await this.runInTransaction(() => this.runShardApplyCdc({ changes }), { independent: true });

                // Same post-replay step the `applyCdc` admin RPC takes: replayed
                // rows are real writes, so any live subscriber on this DO has to
                // see them. The page has committed by now, so a failing refresh is
                // reported but must not reject: the follower reads a rejection as
                // "the page was not applied" and would leave its cursor behind rows
                // that are already there.
                try {
                    await this.flushChangedTables();
                } catch (error) {
                    this.recordShapeError("replica.flush", error);
                }

                return applied;
            },
            exportRows: async () => this.runShardExport({}),
            importRows: async (rows) => this.runShardImport({ rows }),
            reportError: (scope, error) => {
                this.recordShapeError(scope, error);
            },
            transactionLimits: () => this.transactionLimits(),
        });

        this.armWebSocketKeepalive();
    }

    /**
     * Worker-side fetch entry point. Delegates to the host-neutral
     * {@link ShardRunner}, which forwards to the Cloudflare implementation below.
     * With delivery authorization enabled it first serves the signed fence install
     * and guarded RPC paths itself, and refuses the delivery modes it cannot fence.
     */
    public async fetch(request: Request): Promise<Response> {
        await this.ensureShardInit();

        if (!this.deliveryAuthorization) {
            return this.runner.handleFetch(request);
        }
        const url = new URL(request.url);
        if (url.pathname === "/_lunora/delivery-fence") {
            return this.installDeliveryFence(request);
        }
        if (!this.deliveryRoleSupported()) {
            if (this.runner.shardKey !== undefined && parseReplicaName(this.runner.shardKey) !== undefined) {
                return new Response("replica does not support delivery authorization; route to owner", { status: 421 });
            }
            return jsonResponse({ error: { code: "NOT_IMPLEMENTED", message: DELIVERY_MODE_UNSUPPORTED } }, 501);
        }
        if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
            // A `defineWebSocket` route runs its mutations per frame, which delivery authorization does not cover: its
            // broadcasts would be dropped while the handler still ran. Refused, as the other unsupported modes are.
            if (this.socketRoute(url.pathname) !== undefined) {
                return jsonResponse({ error: { code: "NOT_IMPLEMENTED", message: DELIVERY_MODE_UNSUPPORTED } }, 501);
            }
            return this.runner.handleFetch(request);
        }
        if (url.pathname === "/rpc-batch" && request.method === "POST") {
            return this.runner.handleFetch(request);
        }
        if (url.pathname === "/_lunora/route") {
            return jsonResponse({ relayCount: 0 });
        }
        // The socket's scheduled re-auth: it moves a deadline and compares claims, and delivers nothing, so it is not
        // a mode the authorization hook has to cover. Refusing it would reconnect every socket each half window.
        if (url.pathname === SOCKET_REAUTH_PATH && request.method === "POST") {
            return this.runner.handleFetch(request);
        }
        if (url.pathname !== "/rpc" || request.method !== "POST") {
            return jsonResponse({ error: { code: "NOT_IMPLEMENTED", message: DELIVERY_MODE_UNSUPPORTED } }, 501);
        }
        return this.fetchAuthorizedRpc(request);
    }

    /**
     * Hibernation API: invoked by the runtime when a message arrives on a
     * hibernated socket. Subclasses can override this to intercept; the
     * default decodes a {@link SubscriptionEnvelope} and updates the registry.
     *
     * Deliberately NOT wrapped in {@link withTriggerTrace}, unlike `alarm`. Frame
     * rate here is unbounded — a whisper fan-out or presence stream drives many
     * per second — and minting a trace anchor per frame costs two `crypto`
     * draws plus hex encoding, which measurably regressed the fan-out benchmark
     * (~30% on `broadcastWhisper` to 128 members). The trade is also worse than it
     * looks: a frame's work is a subscription re-evaluation whose data flow is
     * already attributable to the RPC that wrote the data, so the root span buys
     * little. An alarm is the opposite — low frequency, and genuinely
     * un-attributable background work — which is why that one keeps the wrapper.
     *
     * `ctx.trace`/`ctx.span` inside a frame still record; they just anchor to the
     * ctx's own trace rather than a per-frame root.
     */
    public async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
        // Map the runtime socket to the handle enumeration also yields, so
        // per-socket memo state is keyed identically on both paths. Falls back to
        // the raw socket only when the host cannot map it — in which case
        // enumeration cannot see it either, so the two stay consistent.
        const socket = this.runner.socketFor(ws);

        // Sampled before the init await. A frame delivered after the socket's close was delivered is for a connection
        // being torn down; one delivered before it still runs ahead of the close on the socket's event chain.
        const deliveredAfterClose = this.closingSockets.has(socket);

        await this.ensureShardInit();

        return this.handleWebSocketMessage(socket, message, deliveredAfterClose);
    }

    /**
     * Hibernation API: invoked on socket close. The runtime has already
     * closed the socket by the time we're called — calling `ws.close()`
     * again would throw "WebSocket has been closed" in the Workers runtime.
     */
    public async webSocketClose(rawSocket: WebSocket, _code: number, _reason: string, _wasClean: boolean): Promise<void> {
        // Same boundary conversion as `webSocketMessage`: per-socket state is keyed
        // on the handle, so the close path must resolve the same identity or it
        // would tear down nothing.
        const ws = this.runner.socketFor(rawSocket);

        // A socket is torn down once. An expired-credential drop runs this itself because the runtime does not
        // deliver a close for a close the server started; if it ever does, that second call must not repeat the hooks.
        if (this.closingSockets.has(ws)) {
            return;
        }

        // Marked before the first await, including the shard-init one below: a subscribe or
        // unsubscribe that interleaves with this close must not change membership it tears down.
        this.closingSockets.add(ws);

        await this.ensureShardInit();

        this.rejectRetainedRooms(ws);

        // Fire `onDisconnect` lifecycle hooks the instant the socket drops —
        // replaying the identity + context recorded at connect — so presence and
        // other cleanup happen immediately, not after a TTL. Only a socket that
        // recorded a `connectionId` (went through the lifecycle-aware upgrade)
        // dispatches; the hooks run under the connecting user's identity.
        const attachment = this.readAttachment(ws);

        // The hooks deliberately run before any teardown so they observe
        // pre-cleanup state; the `finally` guarantees the deterministic
        // teardown below still runs when the dispatch machinery itself throws
        // (e.g. a malformed attachment in `lifecycleInfo`). The failure is held
        // rather than left in flight so a teardown step can't displace it, and
        // rethrown once cleanup is done.
        //
        // The two relay posts below are NOT held that way: they are logged and
        // swallowed. They are fire-and-forget control frames by contract
        // (`RelayHub.releaseRelayShapes` / `announceDrain`), so a dropped one
        // leaves the registration to the coarser detach/full-drain reclamation
        // — while a throw out of `webSocketClose` is a Durable Object close
        // handler failing, which the runtime can only answer by breaking the
        // actor, taking every OTHER live socket on this shard down with it.
        // Trading a transient cross-DO post failure for that is a bad deal, and
        // there is nobody to hand the rejection to anyway: the socket is
        // already gone and nothing retries a close. The `webSocketMessage`
        // sibling that releases a single shape reasons identically. A lifecycle
        // hook throwing is a different class — that is the app's own code
        // failing, and it still propagates.
        let dispatchError: { error: unknown } | undefined;

        try {
            try {
                await this.dispatchCloseHooks(ws, attachment);
            } finally {
                // A closed socket leaves every room it still holds, so `onLeave` runs
                // for a dropped tab or network loss too, not only an explicit unsubscribe.
                // In `finally` so a throwing disconnect hook cannot skip them.
                // Not awaited: a room's `onLeave` can be slow, and teardown must not wait on it. The
                // room queues each leave on this socket, so they still run in order behind the close.
                for (const topic of attachment.whispers ?? []) {
                    if (this.roomHandlerPath(topic) !== undefined) {
                        // Carries the identity read now: the queued leave runs after cleanup clears the socket.
                        const leave = this.dispatchRoomEvent(ws, topic, "leave", undefined, undefined, { ...attachment });

                        this.shardHost.waitUntil?.(leave);
                    }
                }
            }
        } catch (error) {
            dispatchError = { error };
        } finally {
            // Abort in-flight stream iterators bound to this socket so user
            // handlers stop pumping into a closed channel rather than discovering
            // it on the next yield.
            const cancellers = this.streamCancellers.get(ws);

            if (cancellers) {
                for (const controller of cancellers.values()) {
                    controller.abort();
                }

                this.streamCancellers.delete(ws);
            }

            // Drop the per-socket subscription memo too — leaving it would pin
            // the socket in the WeakMap until GC and (more importantly) keep the
            // stale memo set around if the same socket id is reused after a
            // bounce. Cheap to recompute on the next subscribe.
            this.socketIndex.forgetSocket(ws);
            this.subscriptionFailures.clearSocket(ws);
            this.shapeMemos.delete(ws);
            this.globalShapeSnapshots.delete(ws);
            this.liveGrantSockets.delete(ws);

            if (attachment.connectionId !== undefined && this.liveSocketsByConnection.get(attachment.connectionId) === ws) {
                this.liveSocketsByConnection.delete(attachment.connectionId);
            }

            this.purgeDurableSocketBaselines(attachment.connectionId);

            // Release this socket's owner-side relayed-shape registrations
            // BEFORE the attachment is cleared — the relay reads `connectionId`
            // off it to address the release. Per-socket, so it covers the far
            // more common case than the detach below: a relay that keeps other
            // sockets never detaches, and each of its retired connections would
            // otherwise leave a permanent row pinning op-log retention.
            try {
                await settleWithin(Promise.resolve(this.relay?.releaseRelayShapes(ws)), RELAY_CLOSE_WAIT_MS);
            } catch (error) {
                // eslint-disable-next-line no-console -- server-side diagnostic for a dropped relay-shape release; a close handler must not reject (see above)
                console.error("[@lunora/do] relay shape release failed during socket close:", error);
            }

            // Clear the attachment so a future reconnection starts clean.
            this.writeAttachment(ws, undefined);

            // Relay tier collapse (plan 075 Phase 2): a relay that just lost its last
            // socket detaches from its owner, so the owner stops forwarding to it.
            // The detach is a network post, so it can reject — logged like the
            // release above rather than escaping the `finally`, where it would
            // both break the actor and displace a dispatch failure the caller
            // still has to see.
            try {
                await settleWithin(Promise.resolve(this.relay?.announceDrain(ws)), RELAY_CLOSE_WAIT_MS);
            } catch (error) {
                // eslint-disable-next-line no-console -- server-side diagnostic for a dropped relay detach; a close handler must not reject (see above)
                console.error("[@lunora/do] relay drain failed during socket close:", error);
            }
        }

        // Rethrown outside the `finally` so no teardown step can displace it.
        if (dispatchError !== undefined) {
            throw dispatchError.error;
        }
    }

    /**
     * Hibernation API: invoked on socket error — and, for an error-terminated
     * socket, invoked INSTEAD OF {@link ShardDO.webSocketClose}, not before it.
     *
     * workerd's hibernation manager dispatches exactly one termination event per
     * socket (`legacy-hibernation-manager.c++`, `handleSocketTermination`): a
     * premature `DISCONNECTED` becomes a synthetic 1006 close event, and EVERY
     * other exception — a protocol error, an event timeout, a `webSocketMessage`
     * handler that threw — becomes an error event with no close to follow. So
     * the teardown `webSocketClose` owns (the `onDisconnect` dispatch, the
     * per-socket memos, and the durable `__shape_poke_cursor` /
     * `__lunora_global_shape_snapshot` rows keyed by a `connectionId` that can
     * never reconnect) has to run from here too. One orphaned poke-cursor row
     * pins `minShapePokeCursor` — a `SELECT MIN(cursor)` over the whole table —
     * and with it the CDC log's retention floor, permanently.
     *
     * Delegating is safe to run twice: `webSocketClose` clears the attachment,
     * so a second pass finds no `connectionId` and does nothing.
     *
     * The error handler must not throw (the runtime is already tearing the
     * socket down and there is nothing left to retry), so a teardown failure is
     * logged rather than propagated. Subclasses overriding this for logging must
     * call `super.webSocketError(...)` or the rows above leak.
     */
    public async webSocketError(rawSocket: WebSocket, error: unknown): Promise<void> {
        try {
            // 1006 / `wasClean: false` — the same shape workerd synthesizes for
            // the disconnect half of this branch.
            await this.webSocketClose(rawSocket, 1006, "websocket error", false);
        } catch (teardownError) {
            // eslint-disable-next-line no-console -- server-side diagnostic: the socket is already gone, so there is nothing to propagate a teardown failure to
            console.error("[@lunora/do] socket error teardown failed:", teardownError, "(original socket error:", error, ")");
        }
    }

    /**
     * Durable Object alarm handler — the heartbeat for `.global()`-table shapes
     * AND external-source (`.source(...)`) ingest, which share one alarm. The
     * runtime wakes this when the poll alarm armed by `scheduleGlobalPoll` fires;
     * it refreshes every subscribed global shape (diff-poke from the global
     * backend), materializes any due sourced tables, and re-arms at
     * {@link ShardDO.nextPollAlarmTarget} — the fixed floor while global shapes
     * are subscribed, or the earliest source next-due time when only ingest
     * remains (so a 1-hour-`refresh` source sleeps ~1 hour instead of waking
     * every 2 s). With neither tier pending, the alarm is not re-armed and the DO
     * goes idle. A base-only / global-free / source-free DO never arms it, so
     * this stays dormant there.
     */
    public async alarm(): Promise<void> {
        await this.ensureShardInit();

        return this.withTriggerTrace("alarm", async () => this.runner.handleAlarm());
    }

    /**
     * Subclasses implement function dispatch.
     *
     * `headroom` is an optional BY-VALUE override, mirroring
     * {@link ShardDO.runShardWrite}'s pattern: the main `/rpc` dispatch
     * (`handleFetchCloudflare`) captures its freshly-minted tracker in a LOCAL and
     * passes it here explicitly, so the ctx this dispatch builds is metered
     * against ITS OWN tracker however the (possibly `await`-interleaved) handler
     * interleaves with a concurrent one. Callers that dispatch
     * through here without minting their own tracker (`dispatchLifecycle`,
     * `handleRunAs`) omit it and the codegen subclass falls back to
     * `this.transactionHeadroom()`, which mints a FRESH per-ctx budget — never
     * the in-flight dispatch's.
     *
     * `scope` is the same shape of BY-VALUE thread for the reactive cache: the
     * `/rpc` query path routes through {@link ShardDO.runCachedQuery}, which
     * mints a {@link QueryReadScope} per dispatch and passes it here so the ctx
     * this dispatch builds stamps reads into ITS OWN tracker and footprint.
     * Implementations must hand it to `getCtxDbReadHook(scope)` /
     * `getCtxDbReadRangeHook(scope)` on the `createShardCtxDb(...)` call that
     * builds the ctx; both factories return unbound (tracker-less) hooks when it
     * is omitted, which is what every non-cached dispatch passes.
     *
     * `bookmarks` is the third such thread — see {@link DispatchBookmark}.
     * Implementations must record the bookmark on it from the global database's
     * `onBookmark` callback so the bookmark a `.global()` write produced reaches
     * THIS dispatch's response rather than a shared field a concurrent action can
     * clear.
     */
    public abstract handleRpc(
        functionPath: string,
        args: Record<string, unknown>,
        headroom?: TransactionHeadroomTracker,
        scope?: QueryReadScope,
        bookmarks?: DispatchBookmark,
        sensitive?: SensitiveScope,
    ): Promise<unknown>;

    /**
     * Write everything this instance holds in memory for its tables: the coalesced
     * function-metric delta and the buffered successful request-log rows. Called by
     * a host about to close this shard's storage; synchronous, so it runs before the
     * database handle goes. Anything else an instance buffers belongs here too.
     *
     * Node: the host calls this when it closes a shard. Cloudflare has no eviction
     * callback, so nothing calls it there, and an eviction loses at most one batch
     * or one second of successful request-log rows.
     */
    public flushBeforeClose(): void {
        this.functionMetrics.flushUnwrittenMetrics();
        this.flushRequestLog();
    }

    /**
     * Whether this instance holds work in memory that a close would lose: a response body it created is still streaming
     * (its subscribers live only here), or an after-commit link is unfinished. A bounded wait can return with a hook still
     * running on the chain; an instance dropped then would let a later write on a fresh instance start a new chain that
     * overtakes it, so an external projection would see writes out of commit order.
     *
     * Node: the host keeps a shard open while this answers true. Cloudflare keeps the instance alive for an open response
     * body and pending work on its own and never calls it.
     */
    public hasUnfinishedWork(): boolean {
        return this.openLiveStreams > 0 || this.unfinishedAfterCommitLinks > 0;
    }

    /**
     * Whether an upgrade may take a pending slot; an authenticated one always may. Closes
     * the pending sockets past their connect deadline first, so the count is of live ones.
     * Reads every socket's attachment, O(sockets) per pending upgrade. ponytail: a counter
     * kept beside the attachment would make this O(1), but it resets on hibernation.
     */
    protected admitPendingSocket(now: number, authenticated: boolean): boolean {
        if (authenticated) {
            return true;
        }

        let pending = 0;

        for (const handle of this.socketHost.getSockets()) {
            const attachment = handle.deserializeAttachment() as { authenticated?: boolean; connectionId?: string; pendingSince?: number } | undefined;

            if (attachment?.authenticated !== false) {
                continue;
            }

            if ((attachment.pendingSince ?? now) + PENDING_CONNECT_DEADLINE_MS <= now) {
                this.dropLiveSocket(attachment.connectionId);

                // A socket the peer has half-closed can still be listed and refuse a second close.
                try {
                    handle.close(4003, "connect deadline");
                } catch {
                    /* socket already gone */
                }

                continue;
            }

            pending += 1;
        }

        return pending < MAX_PENDING_SOCKETS;
    }

    /**
     * Close a pending socket the shard refuses. The close is server-initiated, so the
     * runtime does not run `webSocketClose` for it and the live-socket entry would
     * outlive the socket; this drops that entry too.
     */
    protected refusePendingSocket(ws: ShardSocketLike): void {
        this.dropLiveSocket(this.readAttachment(ws).connectionId);
        refuseUnauthenticatedSocket(ws);
    }

    /** Forget a socket by its connection id. Keyed by id, not by object: a host may wrap the same socket in a different handle. */
    protected dropLiveSocket(connectionId: string | undefined): void {
        if (connectionId !== undefined) {
            this.liveSocketsByConnection.delete(connectionId);
        }
    }

    /**
     * The registered function paths to dispatch on a lifecycle moment —
     * `connect`/`disconnect` per socket, `init` once per Durable Object instance,
     * `reactor` after each write flush, `whisper` before a topic join or
     * broadcast.
     * Base default is empty; the codegen subclass overrides it to return the
     * generated lifecycle manifest keyed by `event`. Kept as a data hook (like
     * `tableRefs`/`rlsMetadata`) so the security-load-bearing dispatch — running
     * each hook under the verified identity + system dispatch — stays here in the
     * base and can't be mis-wired by generated code.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass returns the generated lifecycle manifest
    protected lifecycleHookPaths(_event: "connect" | "disconnect" | "init" | "reactor" | "whisper"): ReadonlyArray<string> {
        return [];
    }

    /**
     * The registered `defineRoom` function path a room whisper `topic` resolves
     * to, or `undefined` when the topic is an ordinary ephemeral whisper topic
     * (cursor, typing indicator). Base default is `undefined`, so every whisper
     * topic behaves exactly as before on a shard with no rooms; the codegen
     * subclass overrides it with the generated `LUNORA_ROOMS` map.
     *
     * A room is a TYPED LAYER over the whisper channel — this is the one seam
     * that turns a whisper topic into a server-dispatched room, so no new DO, no
     * new upgrade route, and no second socket registry are introduced.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass returns the generated room map
    protected roomHandlerPath(_topic: string): string | undefined {
        return undefined;
    }

    /**
     * The registered `defineWebSocket` route a socket-upgrade `path` resolves
     * to — its function path plus whether the route requires a verified session
     * — or `undefined` when `path` is not a declared route (which is every
     * ordinary `/_lunora/ws` subscription upgrade). Base default is
     * `undefined`, so a shard with no routes behaves exactly as before; the
     * codegen subclass overrides it with the generated `LUNORA_SOCKETS` map.
     *
     * A socket route is a TYPED LAYER over the shard's existing socket
     * transport: this is the one seam that turns a bare upgrade at a custom path
     * into a server-dispatched channel, so no new Durable Object and no new
     * token scheme are introduced.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass returns the generated socket map
    protected socketRoute(_path: string): { auth: boolean; functionPath: string } | undefined {
        return undefined;
    }

    /**
     * Run every registered `connect`/`disconnect` hook for a socket, each under
     * the connecting user's verified identity and a trusted system dispatch (so
     * the internal hooks are permitted). A hook that throws is swallowed (logged)
     * — a disconnect must never fail the hibernation close path, and one hook's
     * failure must not skip the rest. Hooks run sequentially so they share the
     * DO's single-threaded write snapshot deterministically.
     */
    protected async dispatchLifecycle(event: "connect" | "disconnect", info: LifecycleDispatchInfo): Promise<void> {
        for (const functionPath of this.lifecycleHookPaths(event)) {
            // The event is passed as the handler's `args`; the lifecycle
            // wrapper forwards it verbatim. `handleRpc` builds the ctx and
            // enforces the internal-visibility gate, which the system flag
            // satisfies.
            const hookArgs = info.event as unknown as Record<string, unknown>;

            // eslint-disable-next-line no-await-in-loop -- sequential by design: hooks share the DO's single-threaded write snapshot deterministically, and a throwing hook must not skip the rest
            await this.withSensitiveScope(functionPath, hookArgs, async (sensitive) => {
                try {
                    await this.withRequestIdentity(info.userId, info.identity, info.ip, () =>
                        this.withSystemDispatch(() => this.handleRpc(functionPath, hookArgs, undefined, undefined, undefined, sensitive)),
                    );
                } catch (error: unknown) {
                    // Written while the scope is still open: it holds the values the hook's validator admitted.
                    this.logs.push({
                        functionPath,
                        level: "error",
                        message: sensitive.text(error instanceof Error ? error.message : String(error)),
                        timestamp: Date.now(),
                    });
                }
            });
        }

        await this.flushAfterDispatch(`lifecycle:${event}:flush`);
    }

    /**
     * Re-evaluate every registered `onQueryChange` reactor after a write flush,
     * and run the ones whose watched read actually changed.
     *
     * The cheap gate first: a reactor whose stored footprint is disjoint from
     * `changed` cannot have had its result altered by this flush, so its `select`
     * is not even re-run. An unknown footprint (never run, or an unparseable row)
     * counts as "touches everything" — the same degradation direction the rest of
     * the reactive layer takes, where a redundant run is acceptable and a missed
     * one is not.
     *
     * Then the real test, which is what separates a reactor from a trigger: the
     * dispatch re-runs `select`, digests the result, and invokes the app's handler
     * ONLY when that digest differs from the stored baseline. A write that touched
     * a watched table but did not change what the read returns costs one query and
     * stops there.
     *
     * `runs` is the drain-scoped convergence bound. A reactor's handler writes;
     * those writes flush; that flush re-enters this method. That cascade is the
     * feature — it is how an actor advances a state machine a step at a time — and
     * a reactor whose handler always changes its own read never settles. Rather
     * than trust every app to converge, a reactor that exceeds
     * {@link ShardDO.MAX_REACTOR_RUNS_PER_DRAIN} within one drain is dropped for
     * the rest of that drain and the failure is logged. The shard stays
     * responsive and the broken reactor is named.
     *
     * A throwing reactor is contained per reactor, like every other background
     * dispatch here: its baseline is left untouched, so it is retried on the next
     * flush rather than being silently skipped forever.
     */
    protected async dispatchReactors(changed: Set<string>, runs: Map<string, number>): Promise<void> {
        const paths = this.lifecycleHookPaths("reactor");

        if (paths.length === 0) {
            return;
        }

        const sqlHandle = this.sql as SqlExec;

        for (const path of paths) {
            // Reading the baseline is itself a SQL call, and the storage failure
            // that breaks a reactor breaks this too. Unguarded it would abort the
            // whole drain — stranding every table merged into the pending set and
            // every live subscriber waiting on it — for one reactor's bad read.
            // An unreadable baseline degrades to `undefined`, which
            // `reactorNeedsRun` treats as "must run": the same direction every
            // other unknown in this feature takes.
            let state: ReactorState | undefined;

            try {
                state = readReactorState(sqlHandle, path);
            } catch (error: unknown) {
                this.recordReactorError(path, error);
            }

            if (!reactorNeedsRun(state, changed)) {
                continue;
            }

            if (!this.claimReactorBudget(path, runs)) {
                continue;
            }

            // eslint-disable-next-line no-await-in-loop -- reactors run sequentially by design: each observes the writes the previous one committed, and one throwing reactor must not skip the rest
            await this.dispatchOneReactor(sqlHandle, path, state?.digest);
        }
    }

    /**
     * Run one reactor dispatch and report what it saw.
     *
     * A no-op seam here; the generated subclass overrides it, because running a
     * reactor needs two things the base cannot build — a ctx (for `select` and the
     * handler) and a read footprint around it. Mirrors `executeSubscription`, which
     * has the identical shape for the socket-terminated side of reactivity.
     * @returns the run's digest and read footprint, or `undefined` when the path
     * resolves to nothing (a manifest naming a function this build does not have).
     */
    // eslint-disable-next-line class-methods-use-this -- a seam: the base cannot build a ctx, the generated subclass overrides
    protected async runReactor(_path: string, _previousDigest?: string): Promise<ReactorRunOutcome | undefined> {
        await Promise.resolve();

        return undefined;
    }

    /**
     * Record a contained reactor failure into the log ring. Mirrors
     * {@link ShardDO.recordExternalSourceError}: the dispatch loop needs to write
     * this line and the log ring is private.
     */
    protected recordReactorError(path: string, error: unknown, trace?: TraceRefLike): void {
        this.recordShapeError(`reactor:${path}`, error, trace);
    }

    /**
     * Run every registered `onShardInit` hook, once, on a freshly-constructed
     * instance. Called by the generated {@link ShardDO.runShardInit} override
     * AFTER it has cleared the schema's `.memory()` tables — that order is the
     * contract: a hook exists to refill what the clear emptied.
     *
     * Dispatched with NO request identity, under the system flag (which satisfies
     * the internal-visibility gate). There is genuinely no caller here — the
     * instance was constructed because the runtime needed it, not because a user
     * asked — so `ctx.auth` is anonymous and RLS does not apply, exactly as for a
     * cron tick. `withRequestIdentity` is deliberately NOT used: inheriting
     * whatever identity happens to be on the instance would run a rebuild as an
     * arbitrary user.
     *
     * Sequential, and a throw is contained per hook: one hook that cannot rebuild
     * its slice must not skip the others, and none of them may fail the dispatch
     * that woke the shard (see {@link ShardDO.ensureShardInit}).
     */
    protected async dispatchShardInit(): Promise<void> {
        const event = { shardKey: this.currentShardKey() };

        for (const functionPath of this.lifecycleHookPaths("init")) {
            try {
                // eslint-disable-next-line no-await-in-loop -- sequential by design: a later hook may depend on state an earlier one rebuilt, and a throwing hook must not skip the rest
                await this.withSensitiveScope(functionPath, event, (sensitive) =>
                    this.withSystemDispatch(() => this.handleRpc(functionPath, event, undefined, undefined, undefined, sensitive)),
                );
            } catch (error: unknown) {
                this.recordShardInitError(functionPath, error);
            }
        }

        await this.flushAfterDispatch("shardInit:flush");
    }

    /**
     * Serve a reserved {@link RELATION_FUNCTION_PREFIX} fan-out read/count for
     * reverse cross-backend relations (a `.global()` parent loading a
     * shard-local child that spans every shard). Returns a BARE value — the
     * child-row array for `__lunora_relation__:read`, a number for
     * `__lunora_relation__:count` — so the coordinator's `concat`/`sum` merge
     * composes the per-shard results. Runs under the forwarded caller identity
     * (the `x-lunora-userid` / `x-lunora-identity` headers stashed for the
     * request), never the admin token.
     *
     * The base class is schema-agnostic, so it cannot build the ctx-db needed to
     * read the child table; the codegen subclass overrides this with a
     * schema-aware implementation. Reaching the base default means the prefix was
     * dispatched against a ShardDO with no generated schema bound.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with a schema-aware reader that uses `this`
    protected runRelationFanoutRead(_functionPath: string, _args: Record<string, unknown>): Promise<unknown> {
        throw new LunoraError("NOT_IMPLEMENTED", "__lunora_relation__: no schema bound — the base ShardDO cannot serve cross-shard relation reads", {
            status: 500,
        });
    }

    /**
     * Instrumented SQL handle. Wraps `state.storage.sql` so that every `exec`
     * call during a user RPC dispatch is timed and its result size folded into
     * `currentStmtSamples`. The samples are flushed to the durable
     * `__lunora_metrics_queries` table after the handler returns (same lifecycle
     * as `currentScannedTables`/`currentIndexHits`).
     *
     * The wrapper is only active when `currentStmtSamples` is defined (i.e.
     * during a live user RPC dispatch). Admin ops, subscription re-runs, and
     * any other path that doesn't allocate `currentStmtSamples` pass through to
     * the raw handle unchanged — recording there would skew leaderboard totals
     * with internal housekeeping queries.
     *
     * IMPORTANT: the instrumented wrapper must NOT call any SQL itself (e.g. to
     * flush metrics) — it is invoked synchronously inside an `exec` call and
     * the SQLite connection is not re-entrant in workerd. Samples are flushed
     * after the handler fully resolves.
     */
    protected get sql(): unknown {
        const rawSql = this.shardHost.sql;
        const samples = this.currentStmtSamples;

        // Only instrument during a live user dispatch.
        if (samples === undefined) {
            return rawSql;
        }

        if (this.instrumentedSql?.samples === samples) {
            return this.instrumentedSql.proxy;
        }

        const rawExec = (rawSql as { exec?: unknown }).exec;

        if (typeof rawExec !== "function") {
            return rawSql;
        }

        // Fold one execution's timing/result-size into its statement's running
        // entry (keyed by the raw query text — see `currentStmtSamples`), rather
        // than appending a new array entry per execution. A handler that queries
        // in a loop reuses the same prepared-statement text every iteration, so
        // this collapses the loop to one entry that `foldStmtSamples` drains
        // with a single upsert. Bounded at `MAX_STMT_SAMPLES_PER_DISPATCH`
        // DISTINCT entries; a brand-new statement shape past that cap is
        // dropped and `currentStmtSamplesTruncated` is set — already-tracked
        // statements keep folding regardless of the cap.
        const foldSample = (query: string, durationMs: number, rowsRead: number, rowsWritten: number): void => {
            const existing = samples.get(query);

            if (existing !== undefined) {
                existing.count += 1;
                existing.totalDurationMs += durationMs;
                existing.rowsRead += rowsRead;
                existing.rowsWritten += rowsWritten;

                return;
            }

            if (samples.size >= MAX_STMT_SAMPLES_PER_DISPATCH) {
                this.currentStmtSamplesTruncated = true;

                return;
            }

            samples.set(query, { count: 1, rowsRead, rowsWritten, totalDurationMs: durationMs });
        };

        const instrumentedExec = (query: string, ...params: unknown[]): unknown => {
            const start = Date.now();
            const cursor = (rawExec as (...args: unknown[]) => unknown).call(rawSql, query, ...params);
            // We wrap `.toArray()` and `.one()` on the cursor to capture result
            // sizes synchronously without buffering the rows ourselves.
            let wrapped = false;

            if (cursor !== null && typeof cursor === "object") {
                const c = cursor as Record<string, unknown>;

                /**
                 * Rows the statement SCANNED and WROTE, read off the cursor
                 * after iteration. This is the number SQLite actually did work
                 * for and the one storage bills — a query filtering on an
                 * unindexed column scans the whole table to return three rows,
                 * so the result-set size reports 3 while the real cost grows
                 * with the table. Reading the result array instead would make
                 * the leaderboard understate exactly the queries it exists to
                 * surface.
                 *
                 * Falls back to the result-set size when the host doesn't
                 * expose the counters (test doubles, non-workerd hosts), which
                 * is the previous behaviour and still orders a leaderboard
                 * sensibly — just without the scan/return distinction.
                 */
                const counterOf = (key: "rowsRead" | "rowsWritten"): number | undefined => {
                    const value = c[key];

                    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
                };

                const wrap = (name: "one" | "toArray", rowsOf: (value: unknown) => number): boolean => {
                    const method = c[name];

                    if (typeof method !== "function") {
                        return false;
                    }

                    const original = method.bind(c) as () => unknown;

                    c[name] = () => {
                        const value = original();

                        foldSample(query, Date.now() - start, counterOf("rowsRead") ?? rowsOf(value), counterOf("rowsWritten") ?? 0);

                        return value;
                    };

                    return true;
                };

                const wrappedToArray = wrap("toArray", (rows) => (rows as unknown[]).length);
                const wrappedOne = wrap("one", () => 1);

                wrapped = wrappedToArray || wrappedOne;
            }

            // When neither `.toArray()` nor `.one()` will fold a sample — DDL /
            // DML the caller discards without iterating, or a defensive guard
            // against a non-object return — record a zero-rows sample immediately
            // so the statement still appears in the leaderboard. The wrapped
            // methods take priority when they are used: they fold their own
            // samples and this fallback never fires for the same execution.
            if (!wrapped) {
                foldSample(query, Date.now() - start, 0, 0);
            }

            return cursor;
        };

        // A structural proxy that looks like the real sql handle to the callers
        // that cast it to `SqlExec`, with our instrumented `exec`. Cached against
        // the samples map it folds into, so it is one object for the whole
        // dispatch and identity-keyed memos downstream keep working.
        const proxy = new Proxy(rawSql, {
            get(target, prop) {
                if (prop === "exec") {
                    return instrumentedExec;
                }

                // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- Reflect.get returns any; this is the standard proxy passthrough pattern
                return Reflect.get(target, prop, target);
            },
        });

        this.instrumentedSql = { proxy, samples };

        return proxy;
    }

    /**
     * Drizzle handle scoped to this Durable Object's SQLite storage. Use this
     * for typed queries against generated `sqliteTable` schemas. The handle
     * participates in `runInTransaction` via drizzle's own `transaction`
     * helper — there is no need to call `db.transaction(...)` directly from
     * subclasses; wrap your work in `runInTransaction` and use `this.db`
     * inside the handler instead.
     */
    protected get db(): DrizzleSqliteDODatabase {
        if (this.drizzleHandle) {
            return this.drizzleHandle;
        }

        // The drizzle DO driver introspects `storage.sql` only; the structural
        // projection here matches what tests already supply.
        this.drizzleHandle = drizzleDO(this.state.storage as unknown as DurableObjectStorage, { logger: false });

        return this.drizzleHandle;
    }

    /**
     * Run `handler` inside a SQLite transaction. Commits if it resolves;
     * rolls back if it throws. The `ConflictError` re-throw lets the
     * runtime translate optimistic-concurrency failures into a 409 response.
     *
     * Nested calls are refused with a `LunoraError`-shaped object — SQLite
     * in Durable Objects does not support nested transactions, so we fail
     * loudly rather than silently flattening them.
     *
     * Drizzle queries issued via `db` inside the handler participate
     * in this transaction implicitly — drizzle writes through the same
     * `state.storage.sql` handle the transaction below is opened on, and that
     * transaction is connection-scoped, so the boundary is shared without any
     * handle being threaded through. Do **not** call `this.db.transaction(...)`
     * from inside a handler; that would attempt a nested SQLite transaction.
     *
     * Why `state.storage.transaction(closure)` and not raw BEGIN/COMMIT SQL, and
     * not `this.db.transaction(handler)` either:
     *
     * 1. workerd FORBIDS raw `BEGIN`/`COMMIT`/`SAVEPOINT` inside a Durable Object
     * — it answers "please use the state.storage.transaction() … APIs
     * instead", so issuing them fails every transactional mutation. (An
     * earlier revision of this method did use raw SQL; do not go back.)
     *
     * 2. `transactionSync` is synchronous: it invokes the callback and does not
     * await its return value, so an async handler would let the transaction
     * commit before the handler resolves. Drizzle's `db.transaction()` has the
     * same shape and the same problem.
     *
     * The async `state.storage.transaction(closure)` is the platform primitive
     * that fits: atomic, rolled back automatically when the closure throws, and
     * isolated from concurrent dispatch.
     */

    /**
     * Is an atomic write boundary open on this instance right now?
     *
     * Exposed for the generated `ctx.db`, whose `_commitSeq` allocation is only
     * allowed to reuse one sequence across writes that commit together. A
     * mutation dispatch runs inside {@link ShardDO.runInTransaction}; an action
     * deliberately does not (its external I/O cannot be rolled back), so its
     * writes commit independently and each needs its own sequence.
     *
     * A live predicate rather than a flag threaded at ctx-construction time: the
     * boundary opens AFTER `buildCtx` has already run, and a flag would have to be
     * passed correctly at every one of the many `buildCtx` call sites — a
     * requirement that fails silently when missed.
     * @returns `true` while a storage transaction is open.
     */
    protected isInTransaction(): boolean {
        return this.transactionDepth > 0;
    }

    /**
     * Let `work` outlive this dispatch where the host supports it.
     *
     * The generated dispatches use this to flush `ctx.storage`'s deferred object
     * deletes once their writes have committed — cleanup that is already durable
     * on the row side and so must not hold up the response.
     *
     * Falls back to awaiting inline when the host has no `waitUntil`, so the work
     * still happens — dropping it there would make a leaked object look like
     * passing behaviour. On such a host the caller DOES wait for the work.
     * @param work already-started work; a rejection is the caller's to contain
     */
    protected async deferPastResponse(work: Promise<unknown>): Promise<void> {
        if (this.runner.background(work)) {
            return;
        }

        await work;
    }

    /**
     * Run `work` once the open transaction has COMMITTED — or right now when
     * none is open.
     *
     * For the side effects a transaction cannot roll back: the write-through
     * vector sync (`ctx.db`'s `onWrite`) upserts into Vectorize, which lives
     * outside this shard's SQLite. Run inline, such a side effect survives a
     * rollback that takes its row away, leaving a vector that points at a
     * document which does not exist — and a search surfaces it. The mirror image
     * is worse on the delete path: the vector is gone and the row is back.
     *
     * Queued work that never commits is DROPPED, which is the point. The trade
     * is the opposite failure: work queued for a commit that did happen can
     * still fail on its own (Vectorize unreachable), and then the row exists
     * with no vector. See `flushAfterCommit` for why that is reported rather
     * than thrown.
     *
     * Ordering: queued work runs in the order it was queued, and one
     * transaction's queue drains entirely before the next transaction's — see
     * the hook chain in {@link ShardDO.runInTransaction}. Two writes to the same
     * row therefore reach the external index in commit order.
     *
     * With no transaction open — an action's `ctx.db` write, already committed —
     * the work joins that same chain as its own link and this waits for it, so
     * the caller still sees the work done (and its error) before it returns, as
     * when it ran inline. Running it loose instead let it land before a hook, or
     * a vector backfill page, that the chain was still holding, and that older
     * work then overwrote it. The cost is the chain's: the action now also waits
     * for work committed before it, bounded like a mutation by
     * {@link AFTER_COMMIT_WAIT_MS} — past that it returns without waiting, the
     * work stays linked, and a later failure is logged rather than thrown.
     *
     * Code already RUNNING on the chain must not write through a hook-carrying
     * `ctx.db` outside a transaction: its work would queue behind itself, and the
     * bounded wait turns that into a stall rather than a deadlock.
     * @param work the side effect to hold until the commit lands
     */
    protected async deferAfterCommit(work: () => Promise<void> | void): Promise<void> {
        if (this.afterCommitQueue) {
            this.afterCommitQueue.push(work);

            return;
        }

        let waiting = true;
        let failure: { error: unknown } | undefined;
        const link = this.linkAfterCommit(async () => {
            try {
                await work();
            } catch (error) {
                if (waiting) {
                    failure = { error };
                } else {
                    // eslint-disable-next-line no-console -- server-side diagnostic for a committed write whose external projection diverged
                    console.error("[@lunora/do] after-commit write hook failed; the write committed and its external projection did not:", error);
                }
            }
        });

        if (this.afterCommitStalled || !(await waitForAfterCommit(link))) {
            waiting = false;
            this.afterCommitStalled = true;

            return;
        }

        if (failure) {
            throw failure.error;
        }
    }

    protected async runInTransaction<T>(handler: () => Promise<T> | T, options?: { independent: true }): Promise<T> {
        // Generated dispatch tracks nesting by caller context. An independent
        // caller must wait on the writer gate even if another transaction is open.
        if (this.transactionDepth > 0 && !options?.independent) {
            throw new LunoraError("NESTED_TRANSACTION", "nested transactions are not supported in SQLite-in-DO", { status: 500 });
        }

        const sqlHandle = this.shardHost.sql as TransactionSqlLike | undefined;

        if (!sqlHandle || typeof sqlHandle.exec !== "function") {
            throw new LunoraError("SQL_UNAVAILABLE", "storage.sql is not available on this ShardDO state", { status: 500 });
        }

        // workerd FORBIDS raw `BEGIN`/`COMMIT`/`SAVEPOINT` SQL inside a Durable
        // Object ("please use the state.storage.transaction() ... APIs instead")
        // — issuing them throws and fails every transactional mutation. Both
        // guarantees the handler needs are contract primitives:
        // `ShardHost.runSerialized` is the single-writer gate and
        // `ShardHost.transaction` the atomic, auto-rolling-back boundary, and
        // `ShardRunner.runInTransaction` composes them in that order. The
        // `storage.sql` guard above still ensures the handler's SQL has a
        // connection.
        //
        // Only the depth bookkeeping stays here: it is `ShardDO` state, and the
        // nested-transaction error above reads it.
        // Opened INSIDE the gate, next to `transactionDepth`, so a dispatch still
        // waiting on `runSerialized` cannot install its queue over the one the
        // running transaction is filling. `queued` escapes to the flush below;
        // when the transaction throws we never reach it and the work is dropped.
        const requestScope = this.captureRequestScope();
        let queued: (() => Promise<void> | void)[] = [];
        // This transaction's link in the shard-wide hook chain. Assigned by
        // `onCommitted` below, which the runner calls before it releases the gate.
        let flushed: Promise<void> = Promise.resolve();

        let result: T;

        try {
            result = await this.runner.runInTransaction(
                async () => {
                    // Reached only once the gate admits this call, so a queued independent caller sees
                    // 0 here. A call that re-entered the gate from inside an open transaction sees 1
                    // and must fail before touching the outer transaction's bookkeeping, which its
                    // `finally` below would otherwise clear while that transaction is still running.
                    // The Node host never reaches this for a re-entrant call: its lock is re-entrant, so the
                    // nested `BEGIN` fails in SQLite first, which is just as loud.
                    if (this.transactionDepth > 0) {
                        throw new LunoraError("NESTED_TRANSACTION", "nested transactions are not supported in SQLite-in-DO", { status: 500 });
                    }

                    // Another dispatch may have run while this caller waited on the gate, leaving its
                    // identity in the shared per-request fields; pin this caller's back before its handler.
                    this.restoreRequestScope(requestScope);
                    this.transactionDepth = 1;
                    this.transactionRequestScope = requestScope;
                    queued = [];
                    this.afterCommitQueue = queued;

                    try {
                        return await handler();
                    } finally {
                        this.transactionDepth = 0;
                        this.transactionRequestScope = undefined;
                        this.afterCommitQueue = undefined;
                    }
                },
                () => {
                    // The hooks themselves must NOT run under the gate — one is a
                    // remote embed plus a Vectorize upsert, and holding the gate for
                    // that stalls every dispatch on the shard. But run loose, two of
                    // them race: the gate admits the next mutation the moment this
                    // one commits, so a slow hook for `body: "v1"` can land AFTER the
                    // fast hook for the `"v2"` that overwrote it — and the row then
                    // says "v2" while its vector says "v1", permanently, until the
                    // next write to that row. Insert-then-delete is the worse shape:
                    // the delete's hook lands first, the insert's upsert after it,
                    // and the vector outlives the row it points at.
                    //
                    // So only the LINKING happens here, inside the gate, where commit
                    // order is the one thing that is knowable; the work itself runs
                    // on the chain, outside it. Ordered, not serialized: the next
                    // transaction still commits while this hook is in flight.
                    // A transaction that queued nothing has no hooks to order, so it
                    // takes no link: an empty one would grow the chain on every
                    // mutation of a shard that has no hooks at all, and — the reason
                    // it matters here — would make such a mutation inherit the wait
                    // of a stalled hook it has nothing to do with.
                    if (queued.length === 0) {
                        return;
                    }

                    // Stall recovery rides on the link itself — see `linkAfterCommit`.
                    flushed = this.linkAfterCommit(async () => flushAfterCommit(queued));
                },
            );
        } catch (error) {
            // The rollback undid any companion marker this transaction verified; a memo
            // that still held it would skip the re-check on the next write. Here rather
            // than in the RPC catch, so every caller (reactors included) is covered.
            this.invalidateCompanionMemo();
            // Same for an epoch minted or bumped, or a `__cdc_log` migrated, inside it.
            this.cdcMeta.invalidateCdcMetaCache();

            throw error;
        }

        // Wait for THIS transaction's link (and, transitively, every earlier one)
        // rather than for `afterCommitTail`, which a later transaction may have
        // already extended. The dispatch's response still implies its own hooks
        // were attempted, as it did before the chain.
        //
        // Bounded, and bounded on the WAIT rather than on the chain — see
        // {@link waitForAfterCommit} for why the distinction is the whole fix.
        // A transaction that queued no hooks has no link and skips this outright;
        // one arriving at an already-stalled chain links and skips it too.
        if (queued.length === 0 || this.afterCommitStalled) {
            return result;
        }

        this.afterCommitStalled = !(await waitForAfterCommit(flushed));

        return result;
    }

    /**
     * Returns the D1 Sessions API bookmark forwarded by the client on this
     * request, or `undefined` when none was supplied. Handlers pass this
     * into `db.withSession(bookmark)` to opt into read-your-writes
     * consistency across replicas.
     */
    protected getInboundBookmark(): string | undefined {
        return this.currentRequestBookmark;
    }

    /**
     * The userId forwarded by the runtime's `resolveIdentity` hook for the
     * current request, or `undefined` when the request is anonymous. Use
     * this to populate `ctx.auth.userId` inside `buildCtx`.
     */
    protected getCurrentUserId(): string | undefined {
        return this.currentRequestUserId;
    }

    /**
     * The caller's IP for the current request (Cloudflare's `CF-Connecting-IP`,
     * forwarded server-side by the runtime, and only while running on Cloudflare
     * — off the edge that header is client-written, so the runtime forwards
     * nothing), or `undefined` when nothing trustworthy says. Use this to populate
     * `ctx.ip` inside `buildCtx` on the SYNCHRONOUS `/rpc` dispatch path only.
     *
     * A deferred caller must NOT read it: subscription seeds and refreshes,
     * stream pulls and shape reads all run outside the dispatch that owns this
     * field — a refresh in particular runs inside the writing dispatch's own
     * `flushChangedTables`, before its `endDispatch`, so it would read the
     * MUTATING caller's IP and hand it to every subscriber. Those paths take the
     * socket's own IP by value instead, via {@link SubscriptionIdentity.ip}.
     *
     * Under `.reactiveCache(true)` the memo is keyed by the caller's address as
     * well as by identity, but only for function paths a dispatch has been seen
     * reading `ctx.ip` through. That observation is the generated `buildCtx`'s
     * `ip` GETTER calling {@link QueryReadScope.markIpRead} — so a subclass that
     * surfaces this value to handlers by some other route, bypassing that
     * getter, gets no mark and no address in the key, and two anonymous callers
     * would share one entry again.
     */
    protected getCurrentIp(): string | undefined {
        return this.currentRequestIp;
    }

    /**
     * Record that a ctx built for `functionPath` handed its caller (identity,
     * userId or ip) to code. The generated `buildCtx` calls it from every
     * accessor that exposes the caller, synchronously at the read, so the mark
     * lands before the run that made it settles and a socket joining that run
     * sees it. See {@link ShardDO.joinReactiveRun}.
     */
    protected noteIdentityRead(functionPath: string): void {
        this.identityReadPaths.add(functionPath);
        this.identityFreePaths.delete(functionPath);
    }

    /**
     * The origin the current request reached the worker on, or `undefined` when
     * none was forwarded (an alarm, a subscription re-run, a server-side
     * `createShardClient` call). Like {@link ShardDO.getCurrentIp} it is
     * per-dispatch state, so only the synchronous `/rpc` path may read it.
     */
    protected getCurrentOrigin(): string | undefined {
        return this.currentRequestOrigin;
    }

    /**
     * The caller's CDC baseline for this dispatch, handed to `ctx.db` so
     * `.dropStalePatches()` tables can judge a patch against the row as the caller
     * last saw it. `undefined` when the client sent none.
     */
    protected getCurrentBaselineSeq(): number | undefined {
        return this.currentRequestBaselineSeq;
    }

    /**
     * Record a patch `.dropStalePatches()` discarded.
     *
     * The drop is invisible everywhere else by design — no row change, no CDC
     * entry, no broadcast — and a silent data loss with no trace is the worst of
     * both worlds. This is the trace: table, row and the fields the caller tried
     * to write, on the request log the studio and `ctx.log` readers already show.
     */
    protected recordStalePatchDropped(event: { fields: string[]; id: string; table: string }): void {
        this.logs.push({
            level: "warn",
            message: `dropStalePatches: discarded a stale patch on "${event.table}" row ${event.id} (fields: ${event.fields.join(", ")}) — those fields changed after the caller's baseline`,
            timestamp: Date.now(),
        });
    }

    /**
     * W3C `traceparent` for outbound container fetches: the inbound RPC's
     * (forwarded by the runtime) or, when the dispatch carried none, this
     * dispatch's own minted anchor under its root span. `buildCtx` passes it to
     * `createContainerContext` so the container's spans join the shard's trace
     * rather than each starting a disconnected one. `undefined` only outside a
     * dispatch.
     *
     * Both fields are re-pinned with the rest of the request scope, so a
     * gate-queued mutation forwards its own trace. Known limit: an RPC dispatch
     * that begins while an ALARM is in flight still overwrites
     * `currentRequestTrace`, so a ctx the alarm builds after that point
     * forwards the RPC's trace (and vice versa) — the same trade
     * `withTriggerTrace` documents for inner spans. Fixing it means passing the
     * dispatch's anchor into `buildCtx` by value.
     */
    protected getCurrentTraceparent(): string | undefined {
        const trace = this.currentRequestTrace;

        return this.currentRequestTraceparent ?? (trace === undefined ? undefined : buildTraceparent(trace.traceId, trace.rootSpanId));
    }

    /**
     * The tail-bias toggle the runtime propagated for this dispatch
     * (`x-lunora-sample-errors`), or `undefined` when none was sent.
     *
     * `buildCtx` hands it to `createContainerContext` alongside the
     * `traceparent`, so a container decides what to export from the verdict this
     * dispatch settled rather than from its own environment. `undefined` leaves
     * the container on its own configuration, which is right for the callers
     * that propagate nothing: an alarm, a subscription re-run, a non-Lunora
     * caller.
     */
    protected getCurrentSampleErrors(): boolean | undefined {
        return this.currentRequestSampleErrors;
    }

    /**
     * The in-flight dispatch's trace ids, for the generated `buildCtx` to hand to
     * {@link makeTracer}. `undefined` outside a dispatch (an alarm, a lifecycle
     * hook), where the tracer mints its own anchor.
     */
    protected getCurrentTrace(): TraceAnchor | undefined {
        return this.currentRequestTrace;
    }

    /**
     * Identity claims (email, name, roles, …) forwarded by the runtime's
     * `resolveIdentity` hook. Returns `undefined` for anonymous requests
     * or when no extra claims were attached. Use this to populate the
     * value returned by `ctx.auth.getIdentity()` inside `buildCtx`.
     */
    protected getCurrentIdentity(): Record<string, unknown> | undefined {
        return this.currentRequestIdentity;
    }

    /**
     * The replay key the caller sent (`x-lunora-mutation-id`) for this dispatch, or
     * `undefined`. `ctx.newId()` derives its ids from it, so only the top-level
     * dispatch may read it: a nested call shares the request and must not.
     */
    protected getCurrentMutationId(): string | undefined {
        return this.currentRequestMutationId;
    }

    /**
     * Whether the in-flight `/rpc` call is a trusted server-initiated dispatch
     * (scheduler/cron). A concrete `handleRpc` consults this to decide whether
     * `internal` functions may run — they may for system dispatch, never for a
     * client RPC (which never carries the `x-lunora-system` header).
     */
    protected isSystemDispatch(): boolean {
        return this.currentRequestSystem;
    }

    /**
     * Run a data migration by id against this shard, returning the runner's
     * result. The base class can't reach the project's generated
     * `LUNORA_MIGRATIONS` registry or build a schema-aware writer, so it reports
     * the migration as unknown; the codegen-generated subclass overrides this to
     * look the migration up and invoke `runDataMigration`.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to reach the generated migration registry
    protected runShardDataMigration(args: RunShardMigrationArgs): Promise<MigrationRunResult> {
        return Promise.reject(new LunoraError("MIGRATION_NOT_FOUND", `data migration "${args.id}" is not registered`, { status: 404 }));
    }

    /**
     * Index the rows that predate a `.searchIndex()` into its companion, a
     * bounded number of pages per call, and report whether anything is left.
     *
     * This is the exit from `staged: true`. A staged index is skipped by every
     * migration pass by design — the option exists for tables too large to walk
     * during a cold start — so without an explicit run its pre-existing rows are
     * unsearchable forever. The base class can't reach the project's generated
     * `schema`, so it reports the op unsupported; the codegen subclass overrides
     * it to call `backfillSearchIndexes`.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to reach the generated schema
    protected runShardSearchBackfill(_options: { maxPages?: number }): SearchBackfillProgress {
        // `NOT_IMPLEMENTED`, not `INTERNAL`: the latter is catalogued `internal`, so
        // `errorToResponse` would replace this message with "internal error" and the
        // caller would get a bare 501 with nothing actionable in it.
        throw new LunoraError("NOT_IMPLEMENTED", "search backfill is unavailable: this shard was built without a generated schema");
    }

    /**
     * Embed the rows that predate a vector index — or a change to one — into
     * Vectorize, `maxPages` pages per call. The write-through sync hook only sees
     * rows written after the index existed; without this those rows are never
     * findable. The base class has no schema or vector bindings, so it reports the
     * op unsupported; the codegen subclass overrides it (only when the schema
     * declares a vector index and the target has a vector store) to call
     * the shard engine's vector backfill with the same sync hook `ctx.db` uses.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to reach the generated schema and vector bindings
    protected runShardVectorBackfill(_options: { maxPages?: number; restart?: boolean }): Promise<VectorBackfillProgress> {
        return Promise.reject(
            new LunoraError("NOT_IMPLEMENTED", "vector backfill is unavailable: this shard declares no vector index, or its host has no vector store"),
        );
    }

    /**
     * `read` inside the single-writer gate, then `work` on its result as a link of
     * the commit-ordered after-commit chain — so `work` runs after the hooks of
     * every write committed before `read` and before the hooks of every write
     * committed after it. Resolves with `work`'s result once it has finished,
     * rejecting with its error.
     *
     * This is what lets a backfill write to an external index without racing live
     * writes: its snapshot and its position on the chain are taken at the same
     * instant, so a newer write's hook always lands after it.
     *
     * The wait is bounded by {@link AFTER_COMMIT_WAIT_MS} from the call, like a
     * mutation's: behind a stalled earlier link `work` may not start for as long
     * as that link hangs. Past the bound this rejects with a retryable
     * `SERVICE_UNAVAILABLE`, and `work` stays queued, so ordering is kept. A
     * caller that records progress only after `work` resolves (the vector
     * backfill's cursor) therefore retries the same snapshot next time.
     */
    protected async runOrderedAfterWrites<T, U>(read: () => T, work: (value: T) => Promise<U>): Promise<U> {
        // Settles with the error rather than rejecting: nothing awaits it until the
        // transaction below returns, and a rejection in between would be reported
        // as unhandled.
        type Outcome = { error: unknown; ok: false } | { ok: true; value: U };

        let settle = (_outcome: Outcome): void => undefined;
        const outcome = new Promise<Outcome>((resolve) => {
            settle = resolve;
        });
        // Armed before the transaction, so a wait `runInTransaction` already
        // spent on a stalled chain counts toward this one bound, not a second.
        const finished = waitForAfterCommit(outcome.then(() => undefined));

        try {
            await this.runInTransaction(async () => {
                const value = read();

                // Inside the transaction this only queues the work; it runs once the
                // transaction commits, as this transaction's link on the chain.
                await this.deferAfterCommit(async () => {
                    try {
                        settle({ ok: true, value: await work(value) });
                    } catch (error) {
                        settle({ error, ok: false });
                    }
                });
            });
        } catch (error) {
            // Rolled back: the work was dropped with the queue, so nothing else settles it.
            settle({ error, ok: false });

            throw error;
        }

        if (!(await finished)) {
            throw new LunoraError("SERVICE_UNAVAILABLE", "ordered work did not finish in time: an earlier after-commit hook is stalled; retry later");
        }

        const settled = await outcome;

        if (!settled.ok) {
            throw settled.error;
        }

        return settled.value;
    }

    /**
     * Lazily provision the shard's physical tables before an operation that
     * depends on them existing. The base class has no `schema.ts`, so it does
     * nothing; the codegen subclass overrides this to run `runShardMigrations`
     * once (guarded by an idempotent `migrated` flag). Kept here so base-class
     * paths — notably admin introspection — can materialise tables on demand
     * without knowing the schema, which is what keeps the data browser from
     * showing an empty shard on first load.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to run the generated schema's migrations
    protected ensureMigrated(): void {}

    /**
     * Foreign-key map for `table`: doc field → target table, for every field
     * declared `v.id("target")` in the schema, so the data browser can render
     * those cells as links. The base class can't see the user's `schema.ts`, so
     * it returns `undefined` (no links); the codegen subclass overrides this with
     * the schema-derived map.
     */

    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to read the generated schema's foreign keys
    protected tableRefs(_table: string): Record<string, string> | undefined {
        return undefined;
    }

    /**
     * Declared indexes for `table` (secondary, search, rank, vector), surfaced by
     * the schema viewer via `__lunora_admin__:listTableIndexes`. Like
     * {@link tableRefs}, the base class can't see the user's `schema.ts`, so it
     * reports none; the codegen subclass overrides this with the schema-derived
     * list. Schema-sourced rather than read from SQLite because lunora's physical
     * indexes are `json_extract` expressions whose field names PRAGMA can't recover.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to read the generated schema's index metadata
    protected tableIndexes(_table: string): TableIndexInfo[] {
        return [];
    }

    /**
     * Typed columns for `table` (name, validator-IR type, PK/FK/storage role),
     * surfaced by the schema viewer's diagram via `__lunora_admin__:describeTable`.
     * Like {@link tableRefs}/{@link tableIndexes}, the base class can't see the
     * user's `schema.ts`, so it reports none; the codegen subclass overrides this
     * with the schema-derived list. Schema-sourced rather than read from SQLite
     * because lunora stores rows in a `__doc__` JSON blob, so PRAGMA recovers
     * neither declared types nor PK/FK roles.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with the generated schema's column metadata
    protected tableColumns(_table: string): ColumnMeta[] {
        return [];
    }

    /**
     * Storage-key columns per table (`{ table: [field, …] }`) — every field
     * declared `v.storage(...)` in the schema, so the admin `storageReferences`
     * read can join R2 objects back to the rows that own them (and flag orphans).
     * Like {@link tableRefs}, the base class can't see the user's `schema.ts`, so
     * it reports none; the codegen subclass overrides this with the schema-derived
     * map.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with the generated storage-column map
    protected storageColumns(): Record<string, string[]> {
        return {};
    }

    /**
     * Static schema advisories for this deployment, surfaced via
     * `__lunora_admin__:getAdvisories`. Computed by `@lunora/advisor` at codegen
     * time (the only place the schema + query reads are both available) and
     * emitted into the generated subclass, which overrides this. The base class
     * can't see the user's `schema.ts`, so it reports none.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with the generated advisory list
    protected advisories(): AdvisoryFinding[] {
        return [];
    }

    /**
     * Row-level-security metadata for this deployment, surfaced via
     * `__lunora_admin__:rlsPolicies` to the studio's read-only RLS inspector:
     * which `definePolicy`s guard which `(table, on)` and which `defineRole`s
     * are registered. Statically discovered by `@lunora/codegen` at codegen
     * time (the only place every `.use(rls(...))` chain is visible) and emitted
     * into the generated subclass, which overrides this. The base class can't
     * see the user's `lunora/` sources, so it reports none. Never includes the
     * `when` predicate — that's an opaque closure whose logic stays in code.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with the generated RLS policy + role metadata
    protected rlsMetadata(): RlsPoliciesResult {
        return { policies: [], roles: [] };
    }

    /**
     * Masking metadata for this deployment, surfaced via
     * `__lunora_admin__:maskPolicies` to the studio's data-browser mask preview:
     * which `(table, column)` pairs a `.use(mask(...))` chain redacts and the
     * declared strategy. Statically discovered by `@lunora/codegen` (the only
     * place every `.use(mask(...))` chain is visible) and emitted into the
     * generated subclass, which overrides this. The base class can't see the
     * user's `lunora/` sources, so it reports none. Never includes the masking
     * closure — only the column + strategy descriptor.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with the generated mask column metadata
    protected maskMetadata(): MaskPoliciesResult {
        return { columns: [] };
    }

    /**
     * Storage access-rule metadata for this deployment, surfaced via
     * `__lunora_admin__:storageRules` to the studio's read-only access-rules
     * view: which `defineStorageRule`s gate which `(bucket, on, prefix)`.
     * Statically discovered by `@lunora/codegen` from every
     * `.use(storageRules(...))` chain and emitted into the generated subclass,
     * which overrides this. The base class can't see the user's `lunora/`
     * sources, so it reports none. Never includes the `when` predicate.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with the generated storage-rule metadata
    protected storageRulesMetadata(): StorageRulesResult {
        return { rules: [] };
    }

    /**
     * Which optional, package-backed features this deployment wires up, surfaced
     * via `__lunora_admin__:studioFeatures` so the studio hides nav pages whose
     * backing package isn't enabled (mirroring how auth panels gate on
     * capabilities). Statically discovered by `@lunora/codegen` from the app's
     * `lunora/` sources + schema and emitted into the generated subclass, which
     * overrides this. The base class can't see the user's project, so it reports
     * every flag `false` — an un-generated `ShardDO` shows no optional pages.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with the statically-discovered feature flags
    protected studioFeatures(): StudioFeaturesResult {
        return {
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
    }

    /**
     * Evaluate every statically-discovered feature flag under `context` for the
     * studio's read-only Flags page (`__lunora_admin__:listFlags`). The flag keys
     * + value types are discovered by `@lunora/codegen` from the app's
     * `ctx.flags.<type>("key", …)` reads and evaluated through the configured
     * `@lunora/flags` provider — work only the codegen subclass can do, so it
     * overrides this. The base class wires no provider and reports
     * `configured: false` with zero flags (an un-generated `ShardDO` has none).
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with live OpenFeature evaluation over the discovered flag keys
    protected evaluateFlags(_context?: Record<string, unknown>): Promise<FlagsResult> {
        return Promise.resolve({ configured: false, flags: [] });
    }

    /**
     * Serve one reserved {@link FLAGS_FUNCTION_PREFIX} live flag read for the
     * React client's `useFlag`/`useFlags`. `functionPath` carries the flag key +
     * type and `args` the per-subscriber targeting context; the codegen subclass
     * overrides this to evaluate the flag through the app's `@lunora/flags`
     * provider under `identity` and return the resolved value. The base class
     * wires no provider, so it returns `null` — `resolveReactiveOutcome` reads
     * `null` as "nothing to deliver" and the subscriber keeps its default.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to evaluate the flag through the configured provider
    protected runFlagSubscriptionRead(_functionPath: string, _arguments: Record<string, unknown>, _identity?: SubscriptionIdentity): Promise<unknown> {
        // eslint-disable-next-line unicorn/no-null -- the "nothing to deliver" sentinel resolveReactiveOutcome reads
        return Promise.resolve(null);
    }

    /**
     * The Cloudflare Queues declared by this app, surfaced via
     * `__lunora_admin__:listQueues` for the studio's Queues page. Queues are NOT
     * Durable Objects and hold no shard state, so this is pure declaration
     * metadata statically discovered by `@lunora/codegen` from `lunora/queues.ts`
     * and emitted into the generated subclass, which overrides this. The base
     * class can't see the user's project, so it reports none.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with the statically-discovered queue metadata
    protected queuesMetadata(): QueuesResult {
        return { queues: [] };
    }

    /**
     * The Cloudflare Workflows declared by this app, surfaced via
     * `__lunora_admin__:listWorkflows` for the studio's Workflows page. Workflows
     * are NOT Durable Objects and hold no shard state, so this is pure
     * declaration metadata statically discovered by `@lunora/codegen` from
     * `lunora/workflows.ts` and emitted into the generated subclass, which
     * overrides this. The base class can't see the user's project, so it reports
     * none — an un-generated `ShardDO` lists zero workflows.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this with the statically-discovered workflow metadata
    protected workflowsMetadata(): WorkflowsResult {
        return { workflows: [] };
    }

    /**
     * The `defineWorkflowEvent` definition declared for `type`, which the admin
     * `sendWorkflowEvent` RPC parses a payload with before sending — the
     * receiving `ctx.waitForEvent` fails its instance for good on a payload that
     * does not parse. The codegen subclass overrides this with the app's
     * discovered events; the base declares none, so it refuses every type.
     */
    // eslint-disable-next-line class-methods-use-this, @typescript-eslint/require-await -- base-class override hook: the codegen subclass loads the discovered event definitions
    protected async workflowEvent(_type: string): Promise<{ payload: { parse: (value: unknown) => unknown } } | undefined> {
        return undefined;
    }

    /**
     * Runtime advisories derived from observed signal — currently `unused_index`:
     * a declared index a query has never exercised since this instance woke. To
     * keep noise down it only inspects tables that have used *some* index (so a
     * never-queried table never spams findings; a table queried only via full
     * scan is the `filter_without_index` lint's concern, not this one). The
     * "since this instance woke" caveat rides in the detail — like the other
     * in-memory counters, the signal resets on hibernation.
     */
    protected runtimeAdvisories(): AdvisoryFinding[] {
        const usedTables = new Set([...this.usedIndexes].map((key) => key.slice(0, key.indexOf(":"))));
        const findings: AdvisoryFinding[] = [];

        for (const table of usedTables) {
            for (const index of this.tableIndexes(table)) {
                // Only the kinds a query names explicitly (and that this hook
                // stamps): secondary, search, rank. Vector indexes use a separate
                // API not tracked here.
                if (index.type === "vector" || this.usedIndexes.has(`${table}:${index.name}`)) {
                    continue;
                }

                findings.push({
                    cacheKey: `unused_index:${table}:${index.name}`,
                    categories: ["PERFORMANCE"],
                    description:
                        "A declared index has not been exercised by any query since this shard instance started. An unused index costs storage and is maintained on every write for no read benefit.",
                    detail: `Index "${index.name}" on table "${table}" has not been used since this instance woke, though other indexes on "${table}" have — it may be redundant.`,
                    facing: "INTERNAL",
                    level: "INFO",
                    metadata: { index: index.name, indexKind: index.type, since: "instance-woke", table },
                    name: "unused_index",
                    remediation: "Confirm over a representative window, then drop the index if no query needs it.",
                    title: "Unused index",
                });
            }
        }

        return findings;
    }

    /**
     * Export every row this shard owns across the requested tables (or every
     * shard-local user table when none are specified) as `{table, doc}` records.
     * Globals are not the DO's concern; the worker reads those from D1.
     *
     * The base class can't build a schema-aware writer without seeing the user's
     * `schema.ts`, so it returns an empty list; the codegen-generated subclass
     * overrides this with `exportShardRows(...)` against the live writer.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to build a schema-aware writer
    protected runShardExport(_args: RunShardExportArgs): Promise<ExportRow[]> {
        return Promise.resolve([]);
    }

    /**
     * Re-insert a batch of `{table, doc}` rows on this shard, returning the
     * per-table insert counts and a per-row error array. Schema-failed rows do
     * not abort the batch — they're surfaced in `errors` and the rest land.
     *
     * The base class can't build a writer; the codegen subclass overrides this
     * to call `importShardRows(...)` inside one transaction per batch.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to build a schema-aware writer
    protected runShardImport(_args: RunShardImportArgs): Promise<ImportShardResult> {
        return Promise.resolve({ conflicts: 0, deleted: 0, errors: [], inserted: {}, replaced: 0 });
    }

    /**
     * Apply a single-row insert/patch/replace/delete through the schema-aware
     * writer. The base class can't build a writer without the user's `schema.ts`,
     * so it reports the table as unknown; the codegen-generated subclass overrides
     * this to run the op against a live `createShardCtxDb(...)` writer (which
     * maintains the FTS/aggregate/rank shadow tables and runs validators).
     *
     * The single seam every writer-routed single-row write goes through — a studio
     * row edit, a bulk row op, a TTL expiry. `headroom` is an optional BY-VALUE
     * meter: an admin caller omits it and the override falls back to
     * `this.transactionHeadroom()`, which mints a fresh per-call budget, while
     * {@link ShardDO.pollTtlSweeps} (an alarm work item draining many rows under
     * ONE ceiling) passes its own tracker explicitly.
     *
     * An override must reach the writer's row read without an `await`: the TTL
     * sweep rechecks expiry synchronously just before calling this, and an
     * interleaved write in between would let it delete a refreshed row.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to build a schema-aware writer
    protected runShardWrite(args: RunShardWriteArgs, _headroom?: TransactionHeadroomTracker): Promise<RunShardWriteResult> {
        return Promise.reject(new LunoraError("UNKNOWN_TABLE", `unknown table: ${args.table}`, { status: 404 }));
    }

    /**
     * The engine behind every writer-routed BULK row op — `deleteRows`,
     * `clearTable`, `patchRows`. Collects one bounded batch of matching ids with
     * the same predicate {@link readTablePage} previews, then hands each to
     * `apply` ONE AT A TIME so the FTS / aggregate / rank shadow tables stay
     * correct. Bounded to {@link SHARD_BULK_ROW_CAP} per call; `hasMore` tells
     * the caller to loop rather than writing an unbounded set at once.
     *
     * The three ops differ only in the per-row call and in what they name the
     * count, so they share this and rename `count` at the wire boundary.
     *
     * `after` is the KEYSET CURSOR, passed explicitly rather than read off `args`
     * so that "this scan was ordered" and "a cursor may be returned" cannot drift
     * apart: a cursor comes back only when one went in. The last id of an
     * UNORDERED scan is an arbitrary point in id space, and a caller resuming from
     * it would skip every matching row sorting below it — silently.
     *
     * Applications are sequential by design — parallel writes to one DO would
     * contend on OCC — so the per-row `await` is intentional. That also makes each
     * row an interleaving point, so a mid-batch throw is reachable (an OCC
     * conflict, or a `.unique()` column patched to a constant across two rows).
     * Rows applied before it are ALREADY COMMITTED — the writer commits per row —
     * so the caller must flush on the failure path too; {@link handleBulkRowOp}
     * owns that, alongside every other admin arm's flush.
     *
     * `apply` resolves `false` for a row it skipped (one that vanished between the
     * scan and its turn); `count` reports written rows only, while the cursor and
     * `hasMore` still follow the scanned ids.
     */
    protected async runShardBulkRowOp(args: RunShardBulkRowArgs, apply: (id: string) => Promise<boolean>, after?: string): Promise<RunShardBulkRowResult> {
        const limit = Math.min(Math.max(Math.trunc(args.limit ?? SHARD_BULK_ROW_CAP), 1), SHARD_BULK_ROW_CAP);

        // Collect this batch's ids first (a read; raw SQL is fine), then write
        // each through the writer.
        const { hasMore, ids } = selectMatchingIds(this.sql as SqlExec, {
            after,
            columnKinds: this.columnKinds(args.table),
            filters: args.filters,
            limit,
            search: args.search,
            table: args.table,
        });

        let count = 0;

        for (const id of ids) {
            // eslint-disable-next-line no-await-in-loop -- see the note above: per-row writer calls must serialise to avoid OCC contention on the shard DO
            if (await apply(id)) {
                count += 1;
            }
        }

        // Only an ordered scan yields a resumable boundary — see the note above.
        return { count, cursor: after === undefined ? undefined : ids.at(-1), hasMore };
    }

    /**
     * Count, for the row identified by `rowId`, how many rows precede it under
     * `index` within `partitionKey` on this shard (`before`) and the partition's
     * total (`total`). The cross-shard coordinator fans this out to every shard
     * and sums the results into a global rank.
     *
     * The base class can't build a schema-aware writer without the user's
     * `schema.ts`, so it has no rank shadow tables to count against; the
     * codegen-generated subclass overrides this to call `rankBefore(...)` on a
     * live `createShardCtxDb(...)` writer.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to build a schema-aware writer
    protected runShardRankBefore(_args: RunShardRankBeforeArgs): Promise<{ before: number; total: number }> {
        return Promise.reject(new LunoraError("NOT_IMPLEMENTED", "rankBefore is not implemented in base ShardDO", { status: 500 }));
    }

    /**
     * Walk this shard's relation graph out of `{ table, id }` — the read-only
     * `ctx.db.related(...)` traversal behind `__lunora_admin__:findRelated`, so
     * an agent can follow the schema's foreign keys without the app having to
     * write a query for it.
     *
     * Same base/codegen split as {@link runShardRankBefore}, and for the same
     * reason: the edge set is derived from the user's `schema.ts`, which the
     * base class cannot see, so the codegen subclass overrides this to call
     * `related(...)` on a live `createShardCtxDb(...)` writer.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to build a schema-aware writer
    protected runShardFindRelated(_args: RunShardFindRelatedArgs): Promise<RelatedPage> {
        return Promise.reject(new LunoraError("NOT_IMPLEMENTED", "findRelated is not implemented in base ShardDO", { status: 500 }));
    }

    /**
     * Page this shard's local ranked slice under `index`, each row tagged with
     * its rank-key tuple (`partitionKey`, `sortValues`, `rowId`). The cross-shard
     * coordinator (`orchestrateRankPage`) fans this out to every live shard and
     * k-way merges the slices into one globally-ranked page.
     *
     * Same base/codegen split as {@link runShardRankBefore}: the base class has
     * no schema-aware writer, so the codegen subclass overrides this to call
     * `rankPageRows(...)` on a live `createShardCtxDb(...)` writer.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to build a schema-aware writer
    protected runShardRankPage(_args: RunShardRankPageArgs): Promise<ShardRankPageResult> {
        return Promise.reject(new LunoraError("NOT_IMPLEMENTED", "rankPage is not implemented in base ShardDO", { status: 500 }));
    }

    /**
     * Page this shard's change-data-capture log past `sinceSeq`. Read-only and
     * schema-free — it only touches the `__cdc_log` table — so the base class
     * implements it directly (no codegen override needed). Returns an empty
     * page that leaves the cursor untouched when CDC was never enabled on this
     * shard, so the coordinator tolerates shards that predate CDC.
     *
     * Every served page carries the `epoch` the `cursor` beside it belongs to,
     * and a consumer MAY echo it back as `args.sinceEpoch` on the next call.
     * Both halves are additive: a consumer that ignores the field behaves
     * exactly as it did before, and one that never echoes keeps exactly the
     * guarantee it had (the high-watermark proof below, and nothing more).
     *
     * The field exists because the watermark proof is perishable and this plane
     * has an unattended detector that outlives it. `cdcArchiveRewound` seals a
     * fork during a retention sweep with no consumer present at all, and every
     * other epoch-carrying consumer — subscriber frames, replica pulls —
     * inherits that seal. This path had no field to inherit it through, so a
     * connector sailed past a sealed fork the moment post-restore writes carried
     * the AUTOINCREMENT back over its cursor. The epoch is the fan-out of that
     * detection, never a detection of its own.
     */
    protected runShardCdcSync(args: RunShardCdcSyncArgs): { changes: CdcChange[]; cursor: number; epoch?: string } {
        const sql = this.sql as SqlExec;

        if (!this.cdcMeta.cdcEnabled()) {
            // No changelog, so no timeline to name. The field is omitted rather
            // than guessed, matching {@link ShardDO.currentCdcEpoch} — and a
            // `sinceEpoch` cannot be judged against a shard that has never had
            // one, so it is ignored here rather than refused.
            return { changes: [], cursor: args.sinceSeq };
        }

        // Rollback guard, ahead of both retention levels because it is the only
        // one that says the cursor itself is meaningless rather than merely out
        // of range.
        //
        // A consumer cannot legitimately hold a `seq` above the high-watermark:
        // it is monotonic and outlives a trim (`readCdcCursor` reads
        // `sqlite_sequence`). A cursor above it is therefore proof that the log
        // rolled back under the consumer — a native point-in-time restore, which
        // reverts this shard's whole SQLite database and with it every durable
        // record of the pre-restore timeline, the `__cdc_meta` epoch included.
        //
        // Returning the empty page this read would otherwise produce tells that
        // consumer it is caught up, and the shard's post-restore writes then
        // climb back through seqs the consumer has already passed — skipped one
        // by one, permanently, with nothing anywhere reporting it. So refuse,
        // and seal the fork for everyone else at the same time: the subscription
        // path already treats exactly this proof this way (see
        // {@link ShardDO.sealForkedTimeline} and {@link ShardDO.evaluateResume}),
        // and this path — the one warehouse connectors and `cdcSync` use — did
        // not. The freshly minted epoch also re-prefixes the changelog archive,
        // so the rewound timeline stops writing segments over the old one's.
        const cursor = readCdcCursor(sql);
        // Read once: it gates the echo guard below AND is stamped on the page
        // this returns, so a served consumer never costs a second read.
        const epoch = this.cdcMeta.cachedCdcEpoch();

        // Echo guard, ahead of the watermark one because it answers a strictly
        // longer-lived question. The watermark proof expires — a rewound log
        // re-issues the seqs it lost, and once post-restore writes have carried
        // it back past this consumer's cursor there is nothing left to refuse
        // it with. A mismatched epoch does not expire: it says the shard sealed
        // a fork at some point after the page this consumer last read, whoever
        // presented the proof.
        //
        // So this one does NOT seal. An epoch mismatch is not evidence of a new
        // fork — it is evidence of one already detected and already sealed, and
        // re-minting on it would invalidate every other consumer's resume for a
        // fork they have already been told about. Only the watermark proof
        // below is a fresh detection, and only it seals.
        //
        // A consumer echoing the CURRENT epoch with a cursor above the
        // watermark falls through to that guard and seals there — the same
        // ordering, and the same verdict, `evaluateResume` already applies to
        // the same pair of claims.
        if (args.sinceEpoch !== undefined && args.sinceEpoch !== epoch) {
            throw new LunoraError(
                "CDC_TIMELINE_FORKED",
                `cdc epoch ${args.sinceEpoch} is not this shard's current epoch ${epoch}; the changelog forked after the page you last read (a point-in-time restore, or a rolled-back archive) and an incremental cursor cannot cross a fork — re-seed from a snapshot and resume at epoch ${epoch}`,
                { data: { cursor, epoch }, status: 409 },
            );
        }

        if (args.sinceSeq > cursor) {
            throw cdcForkedError(cursor, args.sinceSeq, "shard", this.sealForkedTimeline());
        }

        // Retention-gap guard, and it comes first of the two retention levels
        // because it is the more destructive of them. `trimCdcChanges` DELETES rows, so a
        // consumer resuming below the retained floor would be handed the surviving
        // tail with an advanced cursor and no indication that anything was
        // skipped — a warehouse table permanently missing the trimmed range, and
        // nothing anywhere reporting it. The resume and shape-seed paths already
        // gate on this floor (they re-seed instead); this path, the one warehouse
        // connectors and `cdcSync` use, did not. `+ 1` because a consumer sitting
        // exactly at `floor - 1` has seen everything below the floor.
        const floor = minCdcSeq(sql);

        if (floor !== undefined && cursorBelowRetainedFloor(floor, args.sinceSeq)) {
            throw cdcTrimmedError(floor, args.sinceSeq, "shard");
        }

        const page = readCdcChanges(sql, { limit: args.limit, sinceSeq: args.sinceSeq });

        // Payload-compaction guard. A compacted row keeps its key and loses its
        // `doc`, which is exactly what a shape diff wants and exactly what a
        // change-feed consumer must never be handed silently: a doc-less
        // insert/update is indistinguishable on the wire from a delete, so
        // serving one would corrupt a warehouse table rather than fail. A
        // consumer whose page contains one is told so, and re-syncs from a
        // snapshot.
        //
        // The test is "a row that SHOULD carry a post-image and doesn't", not
        // "the oldest row that carries one": a `delete` stores a NULL doc by
        // design, so a log whose retained prefix opens with deletes — a fresh
        // changelog, or one this sweep trimmed to a delete boundary — is
        // perfectly serveable and must not be refused. Compaction only ever
        // clears a PREFIX of the log, so a compacted row in the requested range
        // always lands in this first page.
        const compacted = page.changes.find((change) => change.op !== "delete" && change.doc === undefined);

        if (compacted !== undefined) {
            throw new LunoraError(
                "CDC_PAYLOAD_COMPACTED",
                `cdc payloads at or before seq ${String(compacted.seq)} have been compacted; resume from a snapshot (sinceSeq ${String(args.sinceSeq)} is below the retained payload window)`,
                { status: 409 },
            );
        }

        return { ...page, epoch };
    }

    /**
     * Page the changelog the way {@link ShardDO.runShardCdcSync} does, with the
     * R2 cold tier behind it — see {@link CdcRetentionRunner.syncPage}.
     *
     * Deliberately layered around the sync method rather than folded into it,
     * and the reason is latency, not signatures. `runShardCdcSync` is also the
     * replica link's `readChanges`; that path is sync only as far as
     * `servePull`, whose own caller is already async, so threading a promise
     * through it would cost one `await` in one function. What it would also cost
     * is an R2 round trip on the replica pull path, which runs per follower per
     * poll — and `servePull` gates on the floor before it reads, so it would
     * have to be restructured to reach the fallback at all rather than merely
     * awaited.
     *
     * The consequence is real and not merely theoretical: a follower below the
     * floor still pays a full bootstrap where a connector no longer does. It is
     * tracked as a follow-up, not absorbed silently here.
     */
    protected cdcSyncPage(args: RunShardCdcSyncArgs): Promise<{ changes: CdcChange[]; cursor: number; epoch?: string }> {
        return this.cdcRetention.syncPage(() => this.runShardCdcSync(args), args);
    }

    /**
     * The `__cdc_log` high-watermark stamped on outbound `data`/`delta` frames
     * as their `cursor`, letting a client persist its resume position (Pillar
     * 1b). Returns `undefined` when CDC was never enabled on this shard — there
     * is no monotonic cursor to advertise, and the frame omits the field so the
     * wire stays byte-identical to the pre-cursor format for non-CDC apps.
     */
    protected currentCdcCursor(): number | undefined {
        return this.cdcMeta.cdcEnabled() ? readCdcCursor(this.sql as SqlExec) : undefined;
    }

    /**
     * This shard's current CDC epoch, stamped on `data`/`delta`/`resume` frames
     * next to the cursor so a reconnecting client can prove it is resuming the
     * same changelog timeline it cached (see {@link evaluateResume}). Returns
     * `undefined` when CDC was never enabled — the frame omits the field, keeping
     * the wire byte-identical to the pre-epoch format for non-CDC apps.
     */
    protected currentCdcEpoch(): string | undefined {
        return this.cdcMeta.cdcEnabled() ? this.cdcMeta.cachedCdcEpoch() : undefined;
    }

    /**
     * Mint a fresh CDC epoch because a resume claim just proved this shard's
     * changelog forked under it, and return the new value for the outgoing frame.
     * At most once per wake; see {@link CdcMeta.sealForkedTimeline} for why.
     */
    protected sealForkedTimeline(): string {
        return this.cdcMeta.sealForkedTimeline();
    }

    /**
     * Decide whether a reconnecting subscription can resume from `sinceSeq`
     * without a full snapshot. Returns the current high-watermark `cursor` plus
     * a `resumable` verdict.
     *
     * `resumable: true` means `sinceSeq` is within the CDC retention window,
     * every entry in the query's `readSet` is one the changelog can speak for,
     * and none of them changed in `(sinceSeq, cursor]` — the client's cached
     * value is still current, so the caller emits a lightweight `resume` frame
     * instead of re-shipping the snapshot.
     *
     * `resumable: false` means the log was compacted past `sinceSeq` (a
     * retention gap), a read table changed (the client needs the fresh value),
     * the read-set contains something the changelog cannot vouch for (see
     * {@link cdcCanVouchFor}), or CDC is off — the caller falls back to the
     * full-snapshot seed.
     */
    protected evaluateResume(
        sinceSeq: number,
        readSet: Set<string>,
        sinceEpoch?: string,
    ): { cursor: number | undefined; epoch: string | undefined; resumable: boolean } {
        const sql = this.sql as SqlExec;

        if (!this.cdcMeta.cdcEnabled()) {
            // Stub `sql` handle or a pre-CDC shard: can't prove the client is
            // current, so fall back to a full snapshot.
            return { cursor: undefined, epoch: undefined, resumable: false };
        }

        const cursor = readCdcCursor(sql);
        // Read the epoch once: it gates the resume verdict AND is returned so the
        // caller (`seedSubscription`) can stamp the frame without a second read.
        const epoch = this.cdcMeta.cachedCdcEpoch();

        // Timeline fork: the client cached against a different epoch (a reset, or
        // a recycled DO id), so its `sinceSeq` indexes an unrelated changelog.
        // Re-snapshot regardless of the seq comparison. A client that supplies a
        // `sinceSeq` but no epoch (pre-epoch client) is treated the same — we
        // can't prove it shares this timeline.
        if (sinceEpoch !== epoch) {
            return { cursor, epoch, resumable: false };
        }

        // Rollback guard: a legitimate `sinceSeq` can never exceed the current
        // high-watermark (the cursor is monotonic and survives trims). A client
        // claiming to have seen MORE than the shard holds, on THIS epoch, is
        // proof the log rolled back under it — one of the few such proofs that
        // survive a restore at all (see {@link sealForkedTimeline}). Refuse this
        // client, and seal the fork for every other one.
        if (sinceSeq > cursor) {
            return { cursor, epoch: this.sealForkedTimeline(), resumable: false };
        }

        // Everything below this line reasons from `__cdc_log`, so first ask
        // whether the log is entitled to speak for what this query read at all
        // — a `.global()` table, the `"*"` flags/admin wildcard, or any other
        // dependency it never records makes "nothing changed" a claim it cannot
        // support. See {@link cdcCanVouchFor}; an unrecorded (empty) read-set is
        // an instance of the same rule, not a separate case.
        //
        // This gate sits BEFORE the at-the-high-watermark fast path deliberately:
        // a `.global()` write bumps no cursor on this shard, so `sinceSeq ===
        // cursor` is exactly the state a client that missed one arrives in.
        if (!cdcCanVouchFor(sql, readSet)) {
            return { cursor, epoch, resumable: false };
        }

        // Client already at the high-watermark: nothing newer exists, so it is
        // trivially current — the read-set is vouchable, so no unlogged source
        // can have moved under it.
        if (sinceSeq === cursor) {
            return { cursor, epoch, resumable: true };
        }

        // Retention gap: the log no longer covers `(sinceSeq, cursor]`, so we
        // can't prove what the client missed and must re-snapshot. Two cases:
        //   - `floor === undefined`: the log was fully compacted yet
        //     `sinceSeq < cursor` (the watermark lives on past a total trim via
        //     `sqlite_sequence`), so every missed change is gone.
        //   - `floor > sinceSeq + 1`: the oldest retained change is newer than
        //     the client's next-expected seq, so `(sinceSeq, floor)` was
        //     compacted away.
        const floor = minCdcSeq(sql);

        // The `floor === undefined` half is this path's own, not the shared
        // predicate's: an empty log with `sinceSeq < cursor` means the log was
        // fully trimmed while the watermark lived on through `sqlite_sequence`,
        // so every missed change is gone.
        if (floor === undefined || cursorBelowRetainedFloor(floor, sinceSeq)) {
            return { cursor, epoch, resumable: false };
        }

        // Resumable iff no table the query reads changed since `sinceSeq`. That
        // is a metadata question — which TABLES appear in `(sinceSeq, cursor]` —
        // so it is answered by an existence probe against the `("table", seq)`
        // index rather than by materializing the changes. The scan this replaced
        // read a bounded page of changes WITH their post-images and, past that
        // page, gave up and re-snapshotted: a client offline long enough to
        // accumulate the cap was the one guaranteed to be re-sent its whole
        // query result, precisely when the delta was worth the most.
        return { cursor, epoch, resumable: !cdcTouchesTables(sql, sinceSeq, readSet) };
    }

    /**
     * The `__idempotency` namespace for the in-flight request, or `undefined` when
     * the mutation must not be deduped at all.
     *
     * An authenticated caller namespaces by its server-minted user id, so a forged
     * `mutation_id` can only ever collide with that caller's own mutations. An
     * ANONYMOUS caller has no such id: namespacing every one of them under `""`
     * puts distinct clients in ONE key space, where a reused or guessable
     * `mutation_id` makes one client's mutation short-circuit to another's cached
     * result — suppressed without ever running. So an anonymous caller namespaces
     * by its `x-lunora-client-id` instead (minted client-side — stable per device
     * for an app with a durable outbox, which persists the id alongside each
     * queued write; per session otherwise, so a reload widens the dedup window
     * rather than defeating it); one that sends none gets `undefined` and simply
     * skips the cache, which fails
     * OPEN (the handler re-runs, the pre-idempotency behaviour) rather than
     * risking another client's mutation.
     *
     * A server-initiated dispatch (`x-lunora-system`, e.g. a queue/scheduler
     * retry) shares one namespace even when it carries no identity: it originates
     * INSIDE the trust boundary and its `mutationId` is server-minted, so there is
     * no untrusted party to collide with — and it is exactly the caller that needs
     * dedup most.
     */
    protected idempotencyNamespace(): string | undefined {
        const userId = this.currentRequestUserId;

        if (userId !== undefined && userId.length > 0) {
            return userId;
        }

        if (this.currentRequestSystem) {
            return "system:";
        }

        const clientId = this.currentRequestClientId;

        return clientId !== undefined && clientId.length > 0 ? `anon:${clientId}` : undefined;
    }

    /**
     * Look up a previously-committed mutation for the in-flight request's
     * `(identity, mutationId)`. Returns `{ value }` (the cached, JSON-decoded
     * handler result) on a hit so the dispatch path can short-circuit, or
     * `undefined` when `mutationId` is absent (queries / legacy clients), the
     * caller has no dedup namespace (see {@link idempotencyNamespace}), or the
     * mutation has not run yet. Tolerates a stub `sql` handle without the dedup
     * table (returns a miss) so unit harnesses that skip migrations still work.
     * @returns the cached result box on a hit, or `undefined` for a miss or absent mutationId
     */
    protected readIdempotentResult(mutationId: string | undefined): { value: unknown } | undefined {
        const namespace = this.idempotencyNamespace();

        if (mutationId === undefined || namespace === undefined) {
            return undefined;
        }

        let cached: { value: unknown } | undefined;
        try {
            const record = readIdempotent(this.sql as SqlExec, namespace, mutationId);
            cached = record === undefined ? undefined : { value: JSON.parse(record.resultJson) };
        } catch (error) {
            if (this.deliveryAuthorization) {
                throw error;
            }
            // Preserve the legacy missing-table fallback outside guarded namespaces.
            return undefined;
        }
        if (cached !== undefined && this.deliveryAuthorization) {
            this.deliveryFence.assertReceipt(namespace, mutationId, this.currentDeliveryPermit);
        }
        return cached;
    }

    /**
     * Record the in-flight mutation's result against its `(identity, mutationId)`
     * so a later replay of the same id short-circuits through
     * {@link readIdempotentResult} instead of re-running the handler. A no-op
     * unless the request carried an `x-lunora-mutation-id` header (queries and
     * legacy clients leave `currentRequestMutationId` undefined) AND the caller
     * has a dedup namespace — the read side skips the same two cases, so the two
     * never disagree about whether a key exists.
     *
     * For a mutation this runs INSIDE the handler's transaction (via
     * {@link ShardDO.commitMutationBookkeeping}, which `handleRpc` invokes before
     * the transaction commits), so the dedup row is durable iff the writes are —
     * closing the crash window where the writes commit but the replay guard does
     * not. Actions/queries aren't transaction-wrapped, so they call this on the
     * live dispatch path right after the handler resolves, through the same
     * `this.sql` handle. `INSERT OR IGNORE` keeps a concurrent double-dispatch (or
     * the now-skipped post-dispatch call) of the same id idempotent. Also runs the
     * throttled dedup-table GC.
     *
     * `encodedResult` has ALREADY been through {@link encodeDispatchResult}, so
     * the cache holds JSON-safe wire bytes (a raw `bigint` result would otherwise
     * throw `JSON.stringify`) and a replay answers byte-identical wire form
     * without a second `encodeWire`. Encoding is the caller's job precisely so it
     * happens OUTSIDE the swallow below: that `catch` is for a missing dedup table
     * (pre-migration shard / test stub), not for a return value the codec refuses,
     * and swallowing the latter is what let an unencodable mutation commit its
     * writes with no replay guard.
     */
    protected persistIdempotentResult(encodedResult: unknown): void {
        const namespace = this.idempotencyNamespace();

        if (this.currentRequestMutationId === undefined || namespace === undefined) {
            return;
        }

        const now = Date.now();
        // Stringified outside the try for the same reason: this can only fail on a
        // value `encodeDispatchResult` already vouched for, so a throw here is a
        // codec bug worth surfacing, not bookkeeping to swallow. `encodeWire` maps
        // a void mutation's `undefined` to a tagged array, so the result is always
        // a real string.
        const resultJson = JSON.stringify(encodedResult);

        try {
            const previousResult = this.deliveryAuthorization ? readIdempotent(this.sql as SqlExec, namespace, this.currentRequestMutationId) : undefined;
            writeIdempotent(this.sql as SqlExec, namespace, this.currentRequestMutationId, resultJson, now);
            // An existing row may outlive its receipt if receipt GC committed before
            // native-row GC failed. Never recertify those old bytes from an equal
            // result produced by a stale in-flight claim.
            if (
                this.deliveryAuthorization &&
                previousResult === undefined &&
                readIdempotent(this.sql as SqlExec, namespace, this.currentRequestMutationId)?.resultJson === resultJson
            ) {
                this.deliveryFence.recordReceipt(namespace, this.currentRequestMutationId, this.currentDeliveryPermit, now);
            }

            // Throttled GC: drop dedup rows past the retention window at most once
            // per interval per warm instance.
            if (now - this.lastIdempotencyTrimAt > IDEMPOTENCY_GC_INTERVAL_MS) {
                // Stamp BEFORE the sweep, not after: the throttle guard is the
                // only thing that stops this running again, so a trim that
                // throws must still push the next attempt out by a full
                // interval. Stamping after left a persistently failing
                // full-scan DELETE re-running inside every subsequent
                // mutation's write transaction, swallowed by the catch below
                // and getting more expensive each time. Both siblings
                // (`durable-stream-runner.trim`, `cdc-retention`) stamp first.
                this.lastIdempotencyTrimAt = now;
                try {
                    if (this.deliveryAuthorization) {
                        this.deliveryFence.trimReceipts(now - IDEMPOTENCY_RETENTION_MS);
                    }
                    // Keep the authority marker and native result in lockstep: a
                    // failed receipt delete must leave the corresponding result row.
                    trimIdempotent(this.sql as SqlExec, now - IDEMPOTENCY_RETENTION_MS);
                } catch {
                    // Retention is best-effort; receipt writes above still fail the mutation atomically.
                }
            }
        } catch (error) {
            if (this.deliveryAuthorization) {
                throw error;
            }
            // Missing dedup table (pre-migration shard / test stub) or a stub
            // `sql` handle — best-effort bookkeeping must never fail a mutation
            // whose writes already committed. The replay just re-runs (the read
            // side also treats a missing row as a miss).
        }
    }

    /**
     * Whether `functionPath` names a registered custom mutator (a `defineMutator`
     * declaration) rather than an ordinary `mutation`. The base class knows of no
     * mutators, so the default is `false`; the codegen-generated subclass
     * overrides this to consult its mutator registry. When `true` (and the push
     * carries a `clientId`/`clientSeq`), the dispatch path applies the
     * `__client_watermark` ordering semantics instead of the legacy idempotency
     * dedup.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to consult its mutator registry
    protected isCustomMutator(_functionPath: string): boolean {
        return false;
    }

    /**
     * Prepare a codegen-lazy procedure only after the caller's purpose is known.
     *
     * Return `undefined` when the procedure is already loaded: a warm call must not yield, nor hold the
     * shard. A cold load must run through {@link ShardDO.holdShardWhileLoading}.
     */
    // eslint-disable-next-line class-methods-use-this -- the generated subclass overrides this for lazy function registries
    protected prepareFunction(_functionPath: string, _reason: "rpc" | "subscription" | "stream" | "reactor"): void | Promise<void> {}

    /**
     * Hold every other event on this shard back until a cold procedure module has loaded.
     *
     * workerd returns to its event loop on every dynamic `import()`, even of a bundled module that is already
     * evaluated, and the next queued request runs in that gap. Without the hold a request that arrived later
     * on a warm procedure overtakes the cold one: a client's pipelined query misses its own write, and two
     * mutations from one client can commit in the reverse order. The hold restores the order an eager
     * registry has, at the cost of stalling the shard for one module evaluation per isolate.
     *
     * `load` is a thunk because workerd only lets through I/O begun INSIDE the hold: an import started
     * before it, or by another request, is never delivered, and the hold times out and resets the object.
     * `runSerialized` rather than `blockConcurrencyWhile` directly, because a module that fails to evaluate
     * rejects here, and a rejecting `blockConcurrencyWhile` resets the whole Durable Object.
     */
    protected holdShardWhileLoading(load: () => Promise<unknown>): Promise<void> {
        return this.shardHost.runSerialized(async () => {
            await load();
        });
    }

    /**
     * Whether `functionPath` names a registered `mutation` — the only function
     * kind whose dispatch may enter the single-writer gate.
     *
     * The gate is `ShardHost.runSerialized`, which on Cloudflare is
     * `state.blockConcurrencyWhile`: it stalls EVERY other dispatch on the
     * shard (queries, WebSocket frames, alarms) for as long as the closure
     * runs. A mutation already ran inside it — `runInTransaction` composes the
     * same gate — so wrapping its dedup check costs nothing extra. An action
     * does not: it is dispatched straight off `handleRpc` and routinely awaits
     * seconds of outbound I/O (an LLM call, a payment round-trip). Gating one
     * would let any caller freeze the whole shard for that long, repeatedly and
     * cheaply, just by attaching an `x-lunora-mutation-id` header — which the
     * runtime forwards verbatim for every kind. Queries are the same story with
     * a smaller constant.
     *
     * A non-mutation DOES still dedup: it takes the same cache read, and
     * {@link ShardDO.recordPostDispatchBookkeeping} writes its row once the
     * handler resolves. Only the GATE is skipped — and the concurrency that
     * skipping it admits is handled by {@link ShardDO.inFlightClaims} instead,
     * which is one in-memory claim rather than a shard-wide stall.
     *
     * The base class has no function registry, so the default is `true` — the
     * conservative answer, preserving the gate wherever the kind is unknown.
     * The codegen-generated subclass overrides it with the real
     * `LUNORA_FUNCTIONS` lookup, which is what production dispatch uses.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to consult `LUNORA_FUNCTIONS`
    protected isMutationFunction(_functionPath: string): boolean {
        return true;
    }

    /**
     * Whether `functionPath` names a registered `query`, whose dispatch runs
     * through the host's read gate ({@link ShardHost.runShared}): on a host
     * without an input gate (Node) it then waits for an open mutation instead of
     * being refused by it, and a mutation waits for it.
     *
     * The base class has no function registry, so the default is `false`: an
     * unknown function is never gated, which keeps a subclass without the
     * registry dispatching exactly as it did. Gating an action by mistake would
     * hold every mutation on the shard for the length of its outbound I/O. The
     * codegen-generated subclass overrides it with the `LUNORA_FUNCTIONS` lookup.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to consult `LUNORA_FUNCTIONS`
    protected isQueryFunction(_functionPath: string): boolean {
        return false;
    }

    /**
     * Classify an in-flight custom-mutator push against the shard's stored
     * high-watermark for `currentRequestClientId`. The watermark is the highest
     * per-client sequence the DO has applied, so the push is exactly one of:
     *
     * - `"already"` — `seq <= watermark`: a replay of a confirmed (or in-flight,
     * now-resent) mutation. The handler must NOT re-run; the dispatch path returns
     * a benign ack so the client drops the pending overlay.
     * - `"next"` — `seq == watermark + 1`: the next mutation in order. Run the
     * authoritative `server` impl and advance the watermark in the same commit.
     * - `"gap"` — `seq > watermark + 1`: an out-of-order arrival (an earlier push
     * was lost). Halt: the client must resend from `watermark + 1`.
     *
     * Returns `undefined` when the push is not a watermarked custom mutator
     * (missing client id/seq, or a stub `sql` handle without the table) so the
     * caller falls through to the legacy idempotency path.
     */
    protected classifyClientMutation(): ClientMutationClass | undefined {
        const clientId = this.currentRequestClientId;
        const seq = this.currentRequestClientSeq;

        if (clientId === undefined || seq === undefined) {
            return undefined;
        }

        // Scope the watermark to the authenticated identity (as `__idempotency`
        // does), so a reused/spoofed `clientId` under a different user can't
        // suppress the real owner's sequence.
        const identity = this.currentRequestUserId ?? "";

        let watermark: number;

        try {
            watermark = readClientWatermark(this.sql as SqlExec, identity, clientId);
        } catch {
            // The `__client_watermark` table is missing. Rather than silently
            // downgrade a mutator-enabled push to the legacy path (which never
            // emits `lastMutationId`), try to create it and re-read so the shard
            // self-heals. A genuine stub `sql` handle (unit harness) throws on
            // the DDL too — only then do we fall back to the legacy path.
            try {
                migrateClientWatermark(this.sql as SqlExec);
                watermark = readClientWatermark(this.sql as SqlExec, identity, clientId);
            } catch {
                return undefined;
            }
        }

        const expected = watermark + 1;

        if (seq <= watermark) {
            return { expected, kind: "already" };
        }

        return seq === expected ? { expected, kind: "next" } : { expected, kind: "gap" };
    }

    /**
     * Terminal response for a watermarked custom-mutator push that is NOT the
     * next-in-order mutation — an idempotent replay ack (`"already"`) or an
     * out-of-order halt (`"gap"`). Returns `undefined` for an ordinary mutation
     * or a `"next"` push so `fetch` proceeds to the authoritative handler. Records
     * the function call on the short-circuit paths so metrics stay attributed.
     */
    protected rejectNonNextMutation(
        functionPath: string,
        mutatorClass: ClientMutationClass | undefined,
        dispatchStartedAt: number,
        dispatchCollectors: { indexHits: Set<string>; scannedTables: Set<string> },
    ): Response | undefined {
        if (mutatorClass === undefined || mutatorClass.kind === "next") {
            return undefined;
        }

        this.functionMetrics.recordFunctionCall(
            functionPath,
            Date.now() - dispatchStartedAt,
            undefined,
            dispatchCollectors.scannedTables,
            dispatchCollectors.indexHits,
        );
        this.functionMetrics.maybeFlushMetrics();

        if (mutatorClass.kind === "already") {
            // Replay of a confirmed (or now-resent) mutation — ack without
            // re-running, echoing the watermark so the client can drop the
            // pending optimistic overlay.
            // eslint-disable-next-line unicorn/no-null -- `result: null` is the explicit on-the-wire "no fresh result" sentinel for a replay ack; `undefined` would be dropped by JSON serialization.
            return jsonResponse({ lastMutationId: mutatorClass.expected - 1, result: null }, 200, bookmarkHeaders(this.currentResponseBookmark));
        }

        // Out-of-order gap — an earlier push was lost. Halt the batch so the
        // client resends from `expected`; never apply out of order.
        return jsonResponse(
            {
                error: {
                    code: "OUT_OF_ORDER",
                    expectedMutationId: mutatorClass.expected,
                    message: `out-of-order mutation; expected sequence ${String(mutatorClass.expected)}`,
                },
            },
            409,
            bookmarkHeaders(this.currentResponseBookmark),
        );
    }

    /**
     * Respond to a dispatch that hit the `(identity, mutationId)` idempotency
     * cache. Records the (zero-work) function call, then: for a `"next"` custom
     * mutator whose handler already committed but whose watermark advance was
     * lost to a crash in between, re-advance and echo `lastMutationId` exactly as
     * the post-commit path does (otherwise the cached branch returns a bare
     * result with a stale watermark and the client reports every later seq as a
     * gap forever); for everything else, return the bare cached `{ result }`.
     */
    protected respondFromIdempotencyCache(
        functionPath: string,
        dispatchStartedAt: number,
        mutatorClass: ClientMutationClass | undefined,
        cachedValue: unknown,
        dispatchCollectors: { indexHits: Set<string>; scannedTables: Set<string> },
    ): Response {
        this.functionMetrics.recordFunctionCall(
            functionPath,
            Date.now() - dispatchStartedAt,
            undefined,
            dispatchCollectors.scannedTables,
            dispatchCollectors.indexHits,
        );
        this.functionMetrics.maybeFlushMetrics();

        if (mutatorClass?.kind === "next") {
            this.advanceClientMutationWatermark();

            return this.buildDispatchResponse(mutatorClass, cachedValue);
        }

        // A replayed plain mutation already committed in a prior dispatch, so its
        // real commit cursor is in the past; the current high-watermark is a safe
        // conservative bound (CDC only grows, so a frame at `>= ` it is also `>= `
        // the original), letting an in-session requeue still drop its optimistic
        // overlay. {@link mutationCommitCursor} applies the same mutation/CDC scope.
        const commitCursor = this.mutationCommitCursor();

        return jsonResponse(
            commitCursor === undefined ? { result: cachedValue } : { commitCursor, result: cachedValue },
            200,
            bookmarkHeaders(this.currentResponseBookmark),
        );
    }

    /**
     * The CDC cursor a just-committed plain mutation landed at — the post-write
     * high-watermark, on the same scale as the `cursor` on `data`/`delta` frames.
     * The client drops a pending per-call optimistic overlay once it sees a frame
     * with `cursor >= commitCursor` (gapless reconciliation that keeps mutations
     * concurrent, without the serialized custom-mutator watermark). Scoped to a
     * mutation (carries an `x-lunora-mutation-id`) on a CDC-enabled shard;
     * `undefined` otherwise, leaving the wire byte-identical for queries/actions
     * and CDC-off shards.
     */
    protected mutationCommitCursor(): number | undefined {
        return this.currentRequestMutationId === undefined ? undefined : this.currentCdcCursor();
    }

    /**
     * Build the success response for a dispatched RPC. A `"next"` custom-mutator
     * push echoes the applied `lastMutationId` so the client drops the pending
     * optimistic overlay as soon as the ack lands; a plain mutation echoes
     * `commitCursor` (see {@link mutationCommitCursor}); other calls return the
     * bare `{ result }` envelope unchanged.
     */
    protected buildDispatchResponse(mutatorClass: ClientMutationClass | undefined, result: unknown): Response {
        if (mutatorClass?.kind === "next") {
            return jsonResponse({ lastMutationId: this.currentRequestClientSeq, result }, 200, bookmarkHeaders(this.currentResponseBookmark));
        }

        const commitCursor = this.mutationCommitCursor();

        return jsonResponse(commitCursor === undefined ? { result } : { commitCursor, result }, 200, bookmarkHeaders(this.currentResponseBookmark));
    }

    /**
     * Commit a mutation's replay bookkeeping — the `(identity, mutationId)`
     * idempotency dedup row and, for a `"next"` custom-mutator push, the
     * `__client_watermark` advance — INSIDE the handler's transaction. Called by
     * the generated `handleRpc` mutation branch after the user handler resolves
     * but before the transaction commits, so the writes, the dedup row, and the
     * watermark land in one atomic commit: a crash can't leave the writes durable
     * without the replay guard (which a re-dispatch would otherwise re-run) nor
     * without the watermark. Records {@link ShardDO.mutationBookkeeping} under this
     * dispatch's mutation id so `fetch` skips the redundant post-dispatch persist.
     *
     * The wire encode of `result` happens HERE, first, so a return value the codec
     * refuses (a class instance, nesting past its depth cap) throws while the
     * transaction is still open and rolls the whole mutation back. It runs
     * unconditionally — a request carrying no `x-lunora-mutation-id` writes no
     * dedup row but must still not commit writes behind a response that cannot be
     * serialized.
     */
    protected commitMutationBookkeeping(result: unknown): void {
        // An already-running action can resume while this transaction awaits its handler.
        if (this.transactionRequestScope !== undefined) {
            this.restoreRequestScope(this.transactionRequestScope);
        }

        this.persistIdempotentResult(encodeDispatchResult(result));

        // Strict: a watermark write that throws here rolls the whole mutation back
        // rather than committing writes whose watermark was never advanced.
        if (this.currentMutatorClass?.kind === "next") {
            this.advanceClientMutationWatermark({ strict: true });
        }

        this.mutationBookkeeping = { mutationId: this.currentRequestMutationId };
    }

    /**
     * Best-effort replay bookkeeping for the live dispatch path, run after
     * `handleRpc` returns. A generated mutation already committed it atomically
     * inside its transaction (via {@link ShardDO.commitMutationBookkeeping}, which
     * sets the flag), so this skips. Actions/queries aren't transaction-wrapped,
     * so they record their dedup row here (a no-op without an `x-lunora-mutation-id`),
     * and a `"next"` push advances its watermark (the gap self-heals on replay).
     *
     * The skip is matched on the MUTATION ID, not on a bare "someone committed"
     * flag. A Durable Object serves concurrent `fetch`es over one instance, and
     * only mutation FUNCTIONS take the `runSerialized` gate — an action carrying an
     * `x-lunora-mutation-id` dispatches straight through. So a mutation could
     * commit its bookkeeping while such an action sat on an await, and the action's
     * tail then read the shared flag as its own, skipped its `__idempotency` write,
     * and left a client retry free to re-run the handler (a second charge, a second
     * outbound call). `currentRequestMutationId` is re-pinned from this dispatch's
     * `RequestScope` immediately above the call, so comparing against it asks the
     * question that actually matters: did MY dispatch already commit?
     *
     * The comparison can only ever be wrong in the safe direction. A sibling
     * dispatch's prologue clearing the record makes this re-run a write that is
     * idempotent by construction; nothing makes it skip a write it owes.
     */
    protected recordPostDispatchBookkeeping(result: unknown, mutatorClass: ClientMutationClass | undefined): void {
        if (this.mutationBookkeeping !== undefined && this.mutationBookkeeping.mutationId === this.currentRequestMutationId) {
            return;
        }

        this.persistIdempotentResult(encodeDispatchResult(result));

        if (mutatorClass?.kind === "next") {
            this.advanceClientMutationWatermark();
        }
    }

    /**
     * Advance the stored high-watermark for the in-flight custom mutator to
     * `currentRequestClientSeq` through the same `this.sql` handle. On the
     * transactional path ({@link ShardDO.commitMutationBookkeeping}, `strict`) it
     * runs inside the handler's commit, so the watermark is durable iff the writes
     * are; a failure rethrows to roll the mutation back. On the best-effort
     * cache-hit recovery path (`strict` omitted) a missing table is swallowed —
     * the replay re-runs and re-advances (the read side treats a missing row as
     * watermark 0), so the gap self-heals.
     */
    protected advanceClientMutationWatermark(options?: { strict?: boolean }): void {
        const clientId = this.currentRequestClientId;
        const seq = this.currentRequestClientSeq;

        if (clientId === undefined || seq === undefined) {
            return;
        }

        try {
            advanceClientWatermark(this.sql as SqlExec, this.currentRequestUserId ?? "", clientId, seq);
        } catch (error) {
            // On the strict (in-transaction) path, fail loudly so the mutation
            // rolls back instead of committing without its watermark.
            if (options?.strict) {
                throw error;
            }

            // Best-effort cache-hit recovery: a missing table / stub handle is
            // tolerated — the replay re-runs and re-advances.
        }
    }

    /**
     * Replay a batch of CDC changes into this shard (point-in-time recovery).
     * Schema-aware — it builds a `createShardCtxDb` writer — so the base class
     * can't implement it; the codegen-generated subclass overrides this to call
     * `applyCdcChanges(writer, args.changes)`.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to build a schema-aware writer
    protected runShardApplyCdc(_args: RunShardApplyCdcArgs): Promise<RunShardApplyCdcResult> {
        return Promise.reject(new LunoraError("NOT_IMPLEMENTED", "applyCdc is not implemented in base ShardDO", { status: 500 }));
    }

    /**
     * Whether `functionPath` is a paid (`.x402({ price })`) procedure. The paywall
     * lives at the origin worker (`/_lunora/rpc`, REST, `serverQuery`), which a
     * WebSocket subscription never crosses — so the shard must refuse to seed or
     * poke a paid query itself, or it is served free. The base class has no
     * function registry, so the default is `false`; the codegen-generated
     * subclass overrides it with the real `LUNORA_FUNCTIONS` lookup.
     *
     * Also backs the `/rpc` backstop: an origin built without a `functions`
     * registry cannot read the tag at all, so it charges nothing and marks
     * nothing — and this is the only place left that still knows the call is paid.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to consult `LUNORA_FUNCTIONS`
    protected isPaidFunction(_functionPath: string): boolean {
        return false;
    }

    /**
     * Whether `functionPath`'s `.use()` chain carries a per-dispatch middleware
     * (`perDispatch` on the registered function). `subscribe` refuses such a
     * query: a live query re-runs the chain on every refresh, and the effect —
     * limiter budget, a single-use token — must happen once per request. The
     * base class has no function registry, so the default is `false`; the
     * codegen-generated subclass answers from `LUNORA_FUNCTIONS`.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to consult `LUNORA_FUNCTIONS`
    protected isPerDispatchFunction(_functionPath: string): boolean {
        return false;
    }

    /**
     * The argument names of `functionPath` whose validators carry a `v.sensitive`
     * marker. The request log replaces them before anything is persisted, logged or
     * shipped, so a marked value survives neither the durable row nor a dev
     * `captureRaw` capture. The base class has no function registry and marks
     * nothing; the codegen-generated subclass answers from `LUNORA_FUNCTIONS`.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to consult `LUNORA_FUNCTIONS`
    protected sensitiveArgNames(_functionPath: string): ReadonlySet<string> {
        return NO_SENSITIVE_ARGS;
    }

    /**
     * The scrub scope for ONE invocation: every free-text and structured record it
     * writes (logs, spans, the wide event, metrics, the root span's error) has the
     * values of its marked arguments replaced. The single place those values are
     * read. Built from the DECODED args, because a wire-encoded bigint or byte
     * string would not match the text the handler actually sees. The caller owns
     * the scope and clears it once the dispatch's records are written.
     */
    protected openSensitiveScope(functionPath: string, args: Record<string, unknown>): SensitiveScope {
        const sensitive = this.sensitiveArgNames(functionPath);

        return createSensitiveScope(sensitiveValues(args, sensitive), sensitiveNames(args, sensitive));
    }

    /**
     * Run a dispatch outside `/rpc` under the sensitive scope its arguments open, so a
     * `v.sensitive` argument is masked in the records it writes, as it is on `/rpc`. The
     * scope is released once the dispatch and its records are done.
     */
    protected async withSensitiveScope<T>(functionPath: string, args: Record<string, unknown>, run: (sensitive: SensitiveScope) => Promise<T>): Promise<T> {
        const sensitive = this.openSensitiveScope(functionPath, args);

        try {
            return await run(sensitive);
        } finally {
            sensitive.clear();
        }
    }

    /**
     * The error a shape resolve throws, with its message and stack scrubbed through the scope the
     * resolve ran under. The scope has admitted the validator's output, which a re-open from the raw
     * args would miss, so the scrub must happen before the scope is cleared, at the throw site.
     */
    // eslint-disable-next-line class-methods-use-this -- the scope is passed in: the generated resolve closes over one per call
    protected maskSensitiveError(error: unknown, scope: SensitiveScope): unknown {
        if (!(error instanceof Error)) {
            return new Error(scope.text(String(error)));
        }

        // Scrubbed on the same object, not a copy: the caller reads `code` and `status` off it to answer the socket.
        // eslint-disable-next-line no-param-reassign -- see above
        error.message = scope.text(error.message);

        if (error.stack !== undefined) {
            // eslint-disable-next-line no-param-reassign -- see above
            error.stack = scope.text(error.stack);
        }

        return error;
    }

    /**
     * Admit a composed call's marked arguments into the invocation that makes the
     * call. The callee runs inside that invocation, so its own `v.sensitive` values
     * are scrubbed from its records too, not only the caller's.
     */
    protected admitSensitiveArgs(scope: SensitiveScope | undefined, functionPath: string, args: Record<string, unknown>): void {
        this.admitSensitiveValues(scope, args, this.sensitiveArgNames(functionPath));
    }

    /**
     * Admit the marked values of one function's arguments into a dispatch's scope,
     * with the names its validators declared. The validator may transform a marked
     * value (trim, decode, parse), so the value the handler logs is not the one the
     * scope opened from the raw args holds; the generated ctx calls this with the
     * parsed args. Names are taken as given, not looked up by path: a composed
     * call's ctx carries the caller's path, which would name the wrong arguments.
     */
    // eslint-disable-next-line class-methods-use-this -- the scope is passed in: the generated ctx closes over one per dispatch
    protected admitSensitiveValues(scope: SensitiveScope | undefined, args: Record<string, unknown>, names: ReadonlySet<string>): void {
        scope?.add(sensitiveValues(args, names), sensitiveNames(args, names));
    }

    /**
     * Register a subscription on the given socket. Stored via
     * `ws.serializeAttachment` so it survives hibernation.
     *
     * Returns a status so the caller can surface a structured error frame
     * when the query is paid, the cap is hit or the attachment fails to
     * serialize. We never throw out of this path — the WS hibernation API
     * treats a thrown `webSocketMessage` as a fatal-channel error.
     *
     * The `paid` and `per_dispatch` refusals sit here rather than at the
     * envelope so every registration path — not only the `subscribe` frame —
     * goes through them.
     */
    protected subscribe(ws: ShardSocketLike, subId: string, query: SubscriptionQuery): "ok" | "paid" | "per_dispatch" | "serialize_failed" | "too_many" {
        const refusal = query.functionPath === undefined ? undefined : this.liveQueryRefusal(query.functionPath);

        if (refusal !== undefined) {
            return refusal.status;
        }

        const attachment = this.readAttachmentCopy(ws);
        // A `subscribe` for an id this socket already holds REPLACES it — the
        // client's re-snapshot request after a delta it could not merge is
        // exactly that. It adds nothing to the count, so it must not be refused
        // at the cap.
        const previous = Object.hasOwn(attachment.subs, subId) ? attachment.subs[subId] : undefined;

        // Counts BOTH registries, exactly as `shapeSubscribe` does: the cap
        // bounds what one socket's attachment holds, and subs and shapes share
        // that attachment. Counting only `subs` here let a socket that
        // registered shapes first hold up to twice the ceiling.
        if (
            previous === undefined &&
            Object.keys(attachment.subs).length + Object.keys(attachment.shapes ?? {}).length >= ShardDO.MAX_SUBSCRIPTIONS_PER_SOCKET
        ) {
            return "too_many";
        }

        setEntry(attachment.subs, subId, query);
        // A replaced subscription is re-seeded, and that seed decides afresh whether it is left to broadcast.
        const previousBroadcast = takeEntry(attachment.broadcastSubs, subId);
        // The replaced query's tables say nothing about the new one, which is unknown until its seed records them.
        const previousTables = takeEntry(attachment.subTables, subId);
        const restoreRefusedMark = this.liftRefusedMark(ws, previous !== undefined);
        const previousPermit = attachment.deliveryPermits?.[subId];
        if (this.deliveryAuthorization && attachment.deliveryPermits !== undefined) {
            Reflect.deleteProperty(attachment.deliveryPermits, subId);
        }

        try {
            this.writeAttachment(ws, attachment);
        } catch {
            // The attachment can fail to serialize if the JSON body grows
            // past the runtime's per-socket limit. Roll back the in-memory
            // mutation so a retry has a chance to land and surface a
            // structured error to the caller.
            if (previous === undefined) {
                // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- `subs` is a Record keyed by dynamic subscription id; removal is the intended rollback
                delete attachment.subs[subId];
            } else {
                setEntry(attachment.subs, subId, previous);
            }

            restoreEntry(attachment.broadcastSubs, subId, previousBroadcast);
            restoreEntry(attachment.subTables, subId, previousTables);

            restoreRefusedMark();

            if (previousPermit !== undefined && attachment.deliveryPermits !== undefined) {
                attachment.deliveryPermits[subId] = previousPermit;
            }
            return "serialize_failed";
        }

        socketMap(this.subscriptionRegistrations, ws).set(subId, Symbol("subscription registration"));
        // Drop the diff baseline. A (re)subscribe asks for the current value, so
        // the seed must go out as a full snapshot; diffed against the old memo it
        // is answered `settled` (or a delta against a value the client just
        // discarded) and the client never gets the snapshot it asked for. The new
        // subscription has no memo yet, so the socket is visited on every flush until one indexes it.
        this.socketIndex.resubscribed(ws, subId);
        // What the replaced query recorded says nothing about the new one, which the poll must count until it is run.
        this.unrecordedQueries.get(ws)?.delete(subId);
        this.restartFailureStreakUnlessRetry(ws, subId, previous, query);

        return "ok";
    }

    protected unsubscribe(ws: ShardSocketLike, subId: string): void {
        const attachment = this.readAttachmentCopy(ws);

        // Capture the current query so we can roll back on serialization failure.
        const captured = attachment.subs[subId];
        const capturedPermit = attachment.deliveryPermits?.[subId];
        if (attachment.deliveryPermits !== undefined) {
            Reflect.deleteProperty(attachment.deliveryPermits, subId);
        }
        const capturedBroadcast = takeEntry(attachment.broadcastSubs, subId);
        const capturedTables = takeEntry(attachment.subTables, subId);

        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- `subs` is a Record keyed by dynamic subscription id; removal is the intended unsubscribe
        delete attachment.subs[subId];

        try {
            this.writeAttachment(ws, attachment);
        } catch {
            // Roll back the in-memory deletion so the subscription remains
            // intact — mirrors the subscribe() rollback path. We never throw
            // out of this path; the WS hibernation API treats a thrown
            // webSocketMessage as a fatal-channel error.
            if (captured !== undefined) {
                setEntry(attachment.subs, subId, captured);
            }
            restoreEntry(attachment.broadcastSubs, subId, capturedBroadcast);
            restoreEntry(attachment.subTables, subId, capturedTables);
            if (capturedPermit !== undefined && attachment.deliveryPermits !== undefined) {
                attachment.deliveryPermits[subId] = capturedPermit;
            }

            return;
        }

        this.socketIndex.forgetMemo(ws, subId);
        this.tableSetsRefused.delete(ws);
        this.unrecordedQueries.get(ws)?.delete(subId);
        this.subscriptionFailures.clear(ws, subId);
        this.subscriptionRegistrations.get(ws)?.delete(subId);
    }

    /**
     * Register a live shape subscription on a socket — the partial-replication
     * parallel to {@link ShardDO.subscribe}. Stores the descriptor in the
     * attachment's `shapes` registry (created lazily) so it survives
     * hibernation, sharing the per-socket cap with `subs`. Returns a status the
     * caller surfaces as a structured error frame; never throws (a thrown
     * `webSocketMessage` is a fatal-channel error under the hibernation API).
     */
    protected shapeSubscribe(ws: ShardSocketLike, subId: string, shape: ShapeSubscriptionQuery): "ok" | "serialize_failed" | "too_many" {
        const attachment = this.readAttachmentCopy(ws);
        const shapes = attachment.shapes ?? {};
        // Re-subscribing a held shape id (the client's re-seed on a diverged
        // base) replaces it and adds nothing to the count — see `subscribe`.
        const previous = Object.hasOwn(shapes, subId) ? shapes[subId] : undefined;

        if (previous === undefined && Object.keys(attachment.subs).length + Object.keys(shapes).length >= ShardDO.MAX_SUBSCRIPTIONS_PER_SOCKET) {
            return "too_many";
        }

        shapes[subId] = shape;
        attachment.shapes = shapes;

        try {
            this.writeAttachment(ws, attachment);
        } catch {
            if (previous === undefined) {
                // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- `shapes` is a Record keyed by dynamic subscription id; removal is the intended rollback
                delete attachment.shapes[subId];
            } else {
                attachment.shapes[subId] = previous;
            }

            return "serialize_failed";
        }

        this.socketIndex.markHoldsShapes(ws);

        return "ok";
    }

    /** Remove a shape subscription and its poke baseline. Mirrors {@link ShardDO.unsubscribe}'s rollback-on-serialize-failure contract. */
    protected shapeUnsubscribe(ws: ShardSocketLike, subId: string): void {
        const attachment = this.readAttachmentCopy(ws);
        const { shapes } = attachment;

        if (!shapes) {
            return;
        }

        const captured = shapes[subId];

        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- `shapes` is a Record keyed by dynamic subscription id; removal is the intended unsubscribe
        delete shapes[subId];

        try {
            this.writeAttachment(ws, attachment);
        } catch {
            if (captured !== undefined) {
                shapes[subId] = captured;
            }

            return;
        }

        this.shapeMemos.get(ws)?.delete(subId);
        this.globalShapeSnapshots.get(ws)?.delete(subId);
        this.tableSetsRefused.delete(ws);

        // Drop the durable baselines for this shape too (no-op for a
        // connection-id-less socket), so an unsubscribe doesn't leave a stale
        // snapshot/cursor a later resubscribe would diff/resume against.
        if (attachment.connectionId !== undefined) {
            try {
                deleteGlobalShapeSnapshot(this.sql as SqlExec, attachment.connectionId, subId);
            } catch {
                /* stub sql / missing table — nothing durable to clean up */
            }

            try {
                deleteShapePokeCursor(this.sql as SqlExec, attachment.connectionId, subId);
            } catch {
                /* stub sql / missing table — nothing durable to clean up */
            }
        }

        // The relayed twin of those two deletes. A socket on a RELAY registers
        // its shape in the OWNER's `__lunora_relay_shapes`, which this DO cannot
        // reach with a local DELETE — and nothing else reclaims that row until
        // the whole relay detaches, while every surviving row pins the op-log
        // retention floor (`OwnerRelay.minShapeCursor`). Fire-and-forget through
        // `waitUntil`: it is a cross-DO post, the unsubscribe must not block on
        // it, and it is a no-op on an owner.
        const released = this.relay?.releaseRelayShapes(ws, subId).catch((error: unknown) => {
            // Never reject out of here: this runs under `webSocketMessage`,
            // where a throw is a fatal-channel error. The release is
            // best-effort anyway — a dropped frame leaves the registration to
            // the coarser detach/full-drain reclamation.
            // eslint-disable-next-line no-console -- server-side diagnostic for a dropped relay-shape release
            console.error("[@lunora/do] relay shape release failed:", error);
        });

        if (released !== undefined) {
            this.shardHost.waitUntil?.(released);
        }
    }

    /**
     * Decide whether a single subscription is interested in a mutation
     * delta. The default implementation checks the table name, then runs a
     * shallow-equality predicate over `query.args` against `delta.row`. A
     * subscription with no `args` matches every row in the table.
     *
     * `query.table` is whatever the CLIENT registered, compared verbatim — no
     * table-dependency analysis stands behind it. `@lunora/client` has no table
     * name to give (a function reference carries only its `namespace:fn` id) and
     * registers the function path there, so a shard that broadcasts real table
     * names reaches none of its subscriptions. That is not a gap to close here:
     * re-execution (`recordChangedTable` → `refreshSubscriptions`) is the routing
     * every generated app uses, and it keys off read tables properly.
     *
     * Subclasses can override this to implement range queries, joins, or
     * full-text matching — anything more elaborate than equality. When
     * `delta.row` is undefined (delete events without row data) we fall back
     * to a broadcast so subscribers know to refetch; trying to filter
     * against missing data would silently drop legitimate notifications.
     */
    // eslint-disable-next-line class-methods-use-this -- protected matching hook kept non-static so subclasses can refine subscription/delta matching
    protected matchesSubscription(query: SubscriptionQuery, delta: MutationDelta): boolean {
        if (query.table !== delta.table) {
            return false;
        }

        const { args } = query;

        if (!args) {
            return true;
        }

        const { row } = delta;

        if (!row) {
            return true;
        }

        for (const [key, expected] of Object.entries(args)) {
            if (row[key] !== expected) {
                return false;
            }
        }

        return true;
    }

    /**
     * Broadcast a mutation delta to every subscriber whose registered query
     * targets the affected table _and_ matches its args. Subscriptions this
     * shard serves by re-execution (see `servedByReexecution`) are skipped: the
     * row sent is the written row, not filtered by RLS, masks or the
     * subscriber's query, and `matchesSubscription` is its only filter. The wire
     * payload includes the per-socket subscription id, so we serialise once per
     * `(socket, sub)` pair — but the structural delta body itself is
     * identical, so we build a payload keyed by `subId` lazily.
     */
    protected broadcastDelta(delta: MutationDelta): void {
        if (this.deliveryAuthorization) {
            throw new LunoraError("NOT_IMPLEMENTED", "broadcastDelta is unsupported with delivery authorization");
        }
        const sockets = this.runner.sockets();
        // Pre-stringify the immutable portion. The only per-message variation
        // is `id`, which we splice in below — cheaper than calling
        // JSON.stringify(...) for every (socket, sub) pair.
        //
        // Wire-encode first, matching every sibling outbound path
        // (`pushSubscriptionData`, poke frames, whisper, stream chunks):
        // `delta.row` is the fully-decoded document a write just applied, which
        // can carry `bigint`/`Date`/`ArrayBuffer` — a raw `JSON.stringify` drops
        // an `ArrayBuffer` to `{}` and throws outright on a `bigint`.
        //
        // `encodeWire` is STRICT where the old raw `JSON.stringify` was lossy: a
        // value the wire refuses (a `RegExp`, a class instance) used to broadcast
        // as `{}` and now throws here. That is deliberate — a subscriber silently
        // receiving `{}` for a row field is corruption it cannot detect — but it
        // IS a behaviour change for a subclass or trigger that puts such a value
        // in a row, and this runs after the write committed, so the throw
        // surfaces on an otherwise-successful mutation. Keep rows to values the
        // wire round-trips; every other outbound path already requires that.
        const deltaJson = JSON.stringify(encodeWire(delta));

        // One clock read for the whole fan-out, shared by every socket's lapse check.
        const now = Date.now();
        for (const ws of sockets) {
            const attachment = this.readAttachment(ws);

            // Same outbound token-expiry rule every other fan-out applies: a
            // socket whose credential lapsed must not keep receiving its user's
            // rows. This path is subclass-driven (see the README's `broadcast`
            // hook), so nothing upstream of it has already checked.
            if (this.dropIfLapsed(ws, attachment, now)) {
                continue;
            }

            // `Object.keys`, not `Object.entries`: this runs once per socket for
            // every mutation, and `entries` allocates a pair array per socket
            // before any subscription has been tested — so sockets that match
            // nothing pay the same as sockets that do.
            //
            // NOT `for...in`: it walks inherited enumerable keys, where
            // `Object.entries` was own-only. See the "never inherited ones" test.
            const { subs } = attachment;
            const claimed = socketHasClaims(attachment);

            for (const subId of Object.keys(subs)) {
                const query = subs[subId];

                if (query === undefined || !this.matchesSubscription(query, delta) || this.skipsForReexecution(ws, subId, query, attachment)) {
                    continue;
                }

                // A table-only subscription (no function) is refused on an authenticated socket now, but one persisted
                // before that stays in the attachment: raw table deltas are not claim-scoped, so it is not served.
                if (claimed && !query.functionPath) {
                    continue;
                }

                // Delivery is best-effort here (legacy broadcast path has no diff
                // baseline to protect), so the boolean is intentionally ignored.
                this.sendFrame(ws, `{"type":"delta","id":${JSON.stringify(subId)},"delta":${deltaJson}}`);
            }
        }
    }

    /**
     * Re-run a subscription's query and return its current result alongside
     * the set of tables it read. The base class can't dispatch user functions,
     * so it returns `null` — the codegen-generated subclass overrides this to
     * run the handler from the project's function registry. Returning `null`
     * from the seed disables server re-execution for that subscription and
     * leaves the legacy `broadcastDelta` path as its only live-update
     * mechanism; a subscription whose seed returned a result never receives a
     * broadcast. Refuse a subscriber by throwing, never by returning `null`:
     * `null` opts the subscription into raw, unfiltered broadcast rows.
     *
     * `identity` is the EXPLICIT subscriber context the query runs under —
     * identity claims, userId, and the socket's own `ip`. It is passed by value
     * (anonymous by default — see {@link SubscriptionIdentity}) and forwarded
     * straight into the codegen subclass's `buildCtx`, so a subscription re-run
     * never reads the shared, per-request
     * `currentRequestUserId`/`currentRequestIdentity`/`currentRequestIp` instance
     * fields from a deferred (`waitUntil`) or concurrently-interleaved context.
     * A refresh runs while the write that triggered it still owns those fields,
     * so reading `ip` there would hand every subscriber the MUTATING caller's IP.
     *
     * `refreshBookmark` is the D1 bookmark a refresh's `.global()` reads must start at,
     * threaded by value for the same reason (see {@link refreshReadBookmark}). The
     * inbound bookmark on the instance belongs to whichever dispatch holds it now,
     * not to the write that scheduled this run. `undefined` keeps the reader's own
     * choice.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to dispatch via the generated function map
    protected executeSubscription(
        _functionPath: string,
        _args: Record<string, unknown>,
        _identity?: SubscriptionIdentity,
        _refreshBookmark?: string,
    ): Promise<SubscriptionOutcome | null> {
        // eslint-disable-next-line unicorn/no-null -- base default: `null` = "no such subscription"; the codegen subclass overrides and also returns null
        return Promise.resolve(null);
    }

    /**
     * Resolve a named shape to its concrete query plan for `identity`. The base
     * class has no shape registry, so it returns `undefined` — partial
     * replication is disabled and a `shape_subscribe` is rejected. The
     * codegen-generated subclass overrides this to look the shape up in the
     * project's `defineShape` registry, evaluate its `where(ctx, args)` under the
     * subscriber's verified identity, and AND-compose it with the table's RLS
     * read base-where into {@link ResolvedShape.effectiveWhere}.
     *
     * `identity` is the socket's OWN verified identity (the same unforgeable
     * value `refreshSubscriptions` threads), passed by value so this never reads
     * the mutable per-request identity fields. Returning `undefined` is the
     * fail-closed signal — an unknown shape, or an RLS-required table with no
     * policy resolving for this identity, yields no subscription rather than
     * leaking rows.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to dispatch via the generated shape registry
    protected resolveShape(_name: string, _args: Record<string, unknown>, _identity?: SubscriptionIdentity): ResolvedShape | undefined {
        return undefined;
    }

    /**
     * The RLS-uniform gate (plan 075 Phase 3): whether a reactive shape may be
     * relay-multicast — i.e. one delta is correct for **every** subscriber. The owner
     * decides it (see {@link OwnerRelay.isShapeRelayUniform} — a static RLS read-policy
     * guard plus claim-exhaustive `Proxy` probes, fail-closed); this thin delegation
     * is the seam the gate test exercises. A non-owner DO is never relay-uniform.
     */
    protected isShapeRelayUniform(name: string, args: Record<string, unknown>): boolean {
        return this.relay?.isShapeRelayUniform(name, args) ?? false;
    }

    /**
     * Read the FULL current membership of a `.global()`-table shape from its D1
     * (or Hyperdrive) backend — the seed/poll source for the latency-tiered
     * global shape path. A `.global()` table lives in another store with no
     * per-DO op-log, so this is the only way to learn its rows from inside the
     * shard DO; {@link ShardDO.seedGlobalShape} calls it once on subscribe and
     * {@link ShardDO.refreshGlobalShape} on every alarm tick, diffing the result
     * against the per-socket snapshot to compute the poke.
     *
     * The base class has no global backend, so it returns `[]` (a base-only DO,
     * or a project with no global tables, never resolves a global shape). The
     * codegen subclass overrides it to drain `globalDb.findMany(table, { where:
     * effectiveWhere })` under the socket's verified `identity` — the same
     * unforgeable value `resolveShape` composed the RLS predicate with, so the
     * D1 read is identity-scoped exactly like the poke-live path.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to read the global (D1) backend; the base has none
    protected readGlobalShapeRows(_resolved: ResolvedShape, _identity?: SubscriptionIdentity): Promise<ShapeRow[]> {
        return Promise.resolve([]);
    }

    /**
     * Poll external-source (`.source(...)`) tables once (plan 077): materialize
     * each sourced table's freshly-pulled tenant slice into this DO's SQLite. The
     * base `ShardDO` has no sourced tables, so it returns `undefined` and the
     * ingest tier stays dormant — zero behavior change for every existing DO. The
     * codegen subclass overrides it to, per sourced table, build a
     * `createShardCtxDb` writer, read the tenant slice from Hyperdrive under this
     * DO's shard key, and run `runExternalSourceTick` (read local baseline → diff
     * → apply via the validated CDC writer).
     *
     * Returns the EARLIEST next-due timestamp (absolute epoch ms) across every
     * non-manual sourced table — `polledAt.get(table) ?? now` plus that source's
     * `refresh.everyMs` — or `undefined` when every sourced table is
     * `refresh: "manual"` (or there are none). NOT a bare active count: the
     * shared poll alarm ({@link ShardDO.alarm}) uses this to re-arm at the exact
     * next time ingest needs to run, instead of spinning at the fixed
     * `GLOBAL_SHAPE_POLL_INTERVAL_MS` floor for a source whose `refresh.everyMs`
     * is, say, an hour away.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass implements the real Hyperdrive-backed poll, and is the only consumer of `_trace`
    protected pollExternalSources(_trace?: TraceRefLike): Promise<number | undefined> {
        return Promise.resolve(undefined);
    }

    /**
     * Arm the shared poll alarm for external-source ingest (plan 077). The alarm is
     * shared with the global-shape poll tier; the codegen subclass calls this once
     * (on construction / first sourced write) so a sourced DO starts its ingest
     * loop, after which {@link ShardDO.alarm} re-arms itself while
     * {@link ShardDO.pollExternalSources} reports remaining work. Idempotent; a
     * no-op when the runtime exposes no `setAlarm` (unit harness).
     */
    protected scheduleSourcePoll(): Promise<void> {
        return this.scheduleBootstrapPoll();
    }

    /**
     * The resolved TTL policies (`.ttl(field, { after })`) for this DO's schema —
     * one {@link TtlSweepSpec} per table that declares a TTL. The base `ShardDO`
     * has no schema, so it returns `[]` and the TTL tier stays dormant. The
     * codegen subclass overrides it to read each table's `ttlPolicy` (+ its
     * `.softDelete()` marker) off the imported schema.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass reads the imported schema
    protected ttlSweeps(): ReadonlyArray<TtlSweepSpec> {
        return [];
    }

    /**
     * Sweep every `.ttl()` table once: page the rows past their expiry and remove
     * each THROUGH the schema-aware writer (`runShardWrite`) so companions
     * / CDC / live subscriptions stay correct and a `.softDelete()` table soft-deletes
     * instead of physically removing the row. Work is bounded per tick
     * ({@link TTL_SWEEP_BATCH} × {@link TTL_SWEEP_MAX_BATCHES}) so a large backlog
     * drains across several alarms without stalling the shard.
     *
     * Returns the next-due timestamp from {@link ShardDO.nextTtlWake} — just past
     * the earliest remaining expiry, never sooner than the coarse
     * {@link TTL_SWEEP_INTERVAL_MS} cadence — or `undefined` when no row carries a
     * TTL, so an idle TTL table does not wake the shard. A write that adds an
     * expiring row re-arms through {@link ShardDO.armTtlSweepAfterWrite}.
     *
     * One tracker (built like {@link ShardDO.alarmHeadroom}, minus its warning) covers the WHOLE sweep pass (every
     * spec, every batch) — not per-row or per-spec — because the ceiling exists to
     * bound one alarm tick's total isolate cost, not any single table's. A
     * `TRANSACTION_LIMIT_EXCEEDED` mid-batch is "batch full", not a genuine
     * failure: `selectExpiredIds` never re-selects an already-deleted row, so
     * deletion IS the resumable checkpoint here — no separate cursor is needed.
     * The sweep stops immediately, logs a `warn` (not `recordShapeError`, which
     * would surface as a genuine failure), and returns `Date.now()` so the shared
     * alarm re-arms promptly via `nextPollAlarmTarget`'s existing due-now floor,
     * rather than waiting out the full `TTL_SWEEP_INTERVAL_MS` cadence.
     */
    protected async pollTtlSweeps(trace?: TraceRefLike): Promise<number | undefined> {
        const specs = this.ttlSweeps();

        if (specs.length === 0) {
            return undefined;
        }

        const sql = this.sql as SqlExec;
        const now = Date.now();
        // No near-limit callback: a sweep runs until the meter fills by design, so "the transaction will fail" would be false.
        const headroom = new TransactionHeadroomTracker(this.transactionLimits());

        for (const spec of specs) {
            let batches = 0;
            let hasMore = true;

            while (hasMore && batches < TTL_SWEEP_MAX_BATCHES) {
                const page = selectExpiredIds(sql, spec, now, TTL_SWEEP_BATCH);

                for (const id of page.ids) {
                    // eslint-disable-next-line no-await-in-loop -- per-row writer deletes must serialise to avoid OCC contention on the shard DO (same reasoning as `runShardBulkRowOp`)
                    const limitHit = await this.deleteExpiredTtlRow(spec, id, now, headroom, trace);

                    if (limitHit) {
                        return Date.now();
                    }
                }

                hasMore = page.hasMore;
                batches += 1;
            }
        }

        return this.nextTtlWake(specs, now);
    }

    /**
     * Arm the shared poll alarm for the TTL sweep. Mirrors {@link scheduleSourcePoll};
     * the codegen subclass calls it once on construction when the schema declares a
     * `.ttl()` table so the sweep loop starts, after which {@link ShardDO.alarm}
     * re-arms itself. Idempotent; a no-op when the runtime exposes no `setAlarm`.
     */
    protected scheduleTtlSweep(): Promise<void> {
        return this.scheduleBootstrapPoll();
    }

    /**
     * Durable custody for this shard's deferred `ctx.scheduler` calls — the
     * `ScheduleOutbox` the generated `buildCtx` hands to `withDeferredSchedules`.
     * See {@link ScheduleOutboxRunner.scheduleOutbox} for why `record` and
     * `forget` land on opposite sides of the COMMIT.
     */
    protected scheduleOutbox(): ScheduleOutbox {
        return this.scheduleOutboxRunner.scheduleOutbox();
    }

    /**
     * The scheduler the outbox retry loop dispatches through.
     *
     * A seam, like {@link ShardDO.ttlSweeps}: the base has no `createShardDO`
     * config to read, so it reports `undefined` and the tier stays dormant. The
     * generated subclass overrides it with the app's configured scheduler —
     * and only when one is configured, so a shard whose `ctx.scheduler` is the
     * throwing stub does not retry against a stub eight times before parking. A
     * `retry.forever` entry stays in custody with backoff while no scheduler is
     * configured, so a deploy that restores one picks it up.
     * @returns the scheduler to retry through, or `undefined` when this shard has none
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the generated subclass returns `config.scheduler?.(env)`
    protected scheduleOutboxScheduler(): SchedulerLike | undefined {
        return undefined;
    }

    /**
     * Re-offer the deferred schedules that were promised to a caller and never
     * reached the scheduler; see {@link ScheduleOutboxRunner.pollScheduleOutbox}.
     * Reports the earliest next-due time, like the other poll tiers.
     */
    protected async pollScheduleOutbox(trace?: TraceRefLike): Promise<number | undefined> {
        return this.scheduleOutboxRunner.pollScheduleOutbox(trace);
    }

    /** This DO's shard key (its DO name), or `__root__` for the single-DO default. The `tenantBy` mapper binds it into the source query. */
    protected currentShardKey(): string {
        return this.runner.shardKey ?? ROOT_SHARD_NAME;
    }

    /**
     * The one validated publish path for a server-side live event. The HTTP route
     * (`ctx.live.publish` from an HTTP action, forwarded by the Worker) and an
     * in-shard action (see publishLiveFromAction) both land here, so
     * the room refusal and the byte cap cannot drift between them. `wireData` is
     * already wire-encoded.
     * @throws LunoraError `FORBIDDEN_TOPIC` (403) for a room or route topic, `BAD_REQUEST` (400) for a topic over the control bound,
     * `PAYLOAD_TOO_LARGE` (413) past the cap
     * @returns the number of LOCAL SSE connections the frame was written to
     */
    protected publishLiveEvent(stream: string, topic: string, wireData: unknown): number {
        assertLiveTopicPublishable(topic);

        // eslint-disable-next-line unicorn/no-null -- JSON payload: an undefined publish body serializes to null so the frame carries an explicit value
        const dataJson = JSON.stringify(this.declaredLivePayload(stream, topic, wireData) ?? null);

        // Measured in UTF-8 bytes like the room broadcast: `.length` counts UTF-16 units, so
        // multibyte text would pass the cap at several times its byte size.
        const { byteLength } = new TextEncoder().encode(dataJson);

        if (byteLength > ShardDO.MAX_WHISPER_BYTES) {
            throw new LunoraError("PAYLOAD_TOO_LARGE", `a publish may be at most ${String(ShardDO.MAX_WHISPER_BYTES)} bytes`, { status: 413 });
        }

        return this.broadcastLiveTopic(stream, topic, dataJson);
    }

    /**
     * Make `stream`'s declaration available to {@link liveStreams} before a publish checks it. The default has nothing to load. A
     * shard that does not hold its streams' modules at start (the generated lazy shard) imports the stream's module here, and
     * answers `undefined` once it has, or for a stream it does not know, so a warm or eager publish never yields.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the lazy generated subclass loads the stream's module
    protected loadLiveStream(_stream: string): Promise<void> | undefined {
        return undefined;
    }

    /**
     * The live streams the app declares, by stream id, or `undefined` when this shard does not
     * know them (a shard built without codegen). The generated subclass returns its declared
     * `defineLiveStream` values, which is what lets a publish be checked against the topics and
     * payload validators the app wrote.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass returns the declared streams
    protected liveStreams(): Readonly<Record<string, LiveStreamDeclaration>> | undefined {
        return undefined;
    }

    /**
     * Refuse a publish the app never declared: an unknown stream, an undeclared or non-canonical
     * topic, or a payload its validator rejects. Skipped when the shard knows no declarations.
     * @returns the wire payload to deliver: the validator's parsed result, re-encoded
     * @throws LunoraError `BAD_REQUEST` (400)
     */
    protected declaredLivePayload(stream: string, topic: string, wireData: unknown): unknown {
        const declared = this.liveStreams();

        if (declared === undefined) {
            return wireData;
        }

        const declaration = Object.hasOwn(declared, stream) ? declared[stream] : undefined;

        if (declaration === undefined) {
            throw new LunoraError("BAD_REQUEST", `"${stream}" is not a declared live stream`, { status: 400 });
        }

        try {
            // Deliver what the validator parsed, not what the publisher sent: a stripped field or a coerced value must not reach subscribers.
            return encodeWire(declaration.validatePublish(topic, decodeWire(wireData)));
        } catch (error) {
            if (isLunoraError(error)) {
                throw error;
            }

            throw new LunoraError("BAD_REQUEST", `publish to "${topic}" was refused: ${error instanceof Error ? error.message : String(error)}`, {
                status: 400,
            });
        }
    }

    /**
     * `ctx.live.publish` from an action that runs on THIS shard — a scheduled job's
     * action, or any action the shard executes. It is a local call, not an RPC hop:
     * the action already runs inside the Durable Object that owns the subscribers.
     *
     * An absent `shardKey` means this shard. Unlike the HTTP route, which defaults to
     * the root shard, an action has no request to route from, so it publishes where
     * it runs. A `shardKey` naming another shard is refused rather than delivered to
     * zero subscribers: there is no cross-shard live fan-out to forward it through.
     * @returns the number of LOCAL SSE connections the frame was written to
     */
    protected publishLiveFromAction(topic: string, payload: unknown, options: { shardKey?: string; stream: string }): Promise<number> {
        if (options.shardKey !== undefined && options.shardKey !== this.currentShardKey()) {
            return Promise.reject(
                new LunoraError(
                    "BAD_REQUEST",
                    `ctx.live.publish from an action runs on shard "${this.currentShardKey()}"; "${options.shardKey}" is another shard. Publish from a route or an action on that shard`,
                    {
                        status: 400,
                    },
                ),
            );
        }

        try {
            // eslint-disable-next-line unicorn/no-null -- an omitted publish payload is delivered as an explicit JSON null
            return Promise.resolve(this.publishLiveWhenLoaded(options.stream, topic, encodeWire(payload ?? null)));
        } catch (error) {
            return Promise.reject(error instanceof Error ? error : new LunoraError("INTERNAL", String(error), { status: 500 }));
        }
    }

    /**
     * The `ShardRegistryDO` namespace this shard reports to, and which of its
     * tables are `.shardBy()`. The generated subclass overrides it for a schema
     * with `.shardBy()` tables and answers `undefined` until the app declares
     * `.shardRegistry(...)`; the default registers nothing.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass returns the registry binding and its sharded tables
    protected shardRegistry(): undefined | { namespace: unknown; shardedTables: ReadonlySet<string> } {
        return undefined;
    }

    /**
     * Run the once-per-instance shard init — clear `.memory()` tables, then fire
     * every `onShardInit` hook — before the caller's dispatch proceeds.
     *
     * **Why this lives in the base class and is awaited at every entry point.**
     * A memory table is emptied by the eviction that dropped this instance's
     * heap, and the init hooks are what refill it. Any dispatch that reached user
     * code before they finished would read a silently empty table — not an error,
     * just wrong data — which is the single hazard `.memory()` carries. Putting
     * the gate on `fetch` / `webSocketMessage` / `webSocketClose` / `alarm`
     * means a new dispatch path cannot forget it: there is no fifth way into this
     * object from the runtime.
     *
     * Memoized as a PROMISE, not a boolean: concurrent entries (an alarm racing
     * an RPC on a freshly-woken shard) must all wait on the same run rather than
     * each starting their own. The field lives on the instance, so it is absent
     * exactly when the heap was dropped — the same signal `ensureMigrated` uses.
     *
     * A failure is absorbed here, deliberately: an init hook that cannot rebuild
     * presence must not take down the request that woke the shard. Absorbing also
     * keeps the memo from caching a rejected promise, which would turn one bad
     * init into a permanently broken instance.
     *
     * What the shard is left holding depends on WHERE it failed, and neither state
     * is "empty" by default — a memory table's rows sit in SQLite until
     * `clearMemoryTables` deletes them, so an eviction alone does not remove them:
     *
     * - **After the clear** (a hook threw) — the tables are cleared but not
     * refilled, so reads see nothing. The safe direction.
     * - **Before or during the clear** (`ensureMigrated` or `clearMemoryTables`
     * itself threw) — the PREVIOUS instance's rows are still there, so reads see
     * stale presence rather than none. The worse of the two, and the reason the
     * error is recorded rather than swallowed.
     */
    protected async ensureShardInit(): Promise<void> {
        this.shardInitOnce ??= (async (): Promise<void> => {
            try {
                await this.runShardInit();
            } catch (error: unknown) {
                this.recordShardInitError("__shard_init__", error);
            }

            // After init, not instead of it: the probe is a read, and a shard whose
            // init failed is exactly one that may be holding custody.
            this.scheduleOutboxRunner.armScheduleOutboxRetry();
        })();

        await this.shardInitOnce;
    }

    /**
     * The shard-init body. A no-op here; the generated subclass overrides it to
     * clear the schema's `.memory()` tables and dispatch the `onShardInit`
     * manifest. Kept as a seam (rather than the base reaching for a schema it
     * does not have) for the same reason `pollExternalSources` is one.
     * @returns a promise that settles when init is complete.
     */
    // eslint-disable-next-line class-methods-use-this -- a seam: the base has no schema to clear, the generated subclass overrides
    protected async runShardInit(): Promise<void> {
        await Promise.resolve();
    }

    /**
     * Record a contained `onShardInit` failure into the log ring. Mirrors
     * {@link ShardDO.recordExternalSourceError}: the generated override needs to
     * write this line and the log ring is private, so the seam keeps the buffer
     * encapsulated. `hookPath` is the failing hook's function path, or
     * `__shard_init__` when the failure was outside any single hook.
     */
    protected recordShardInitError(hookPath: string, error: unknown, trace?: TraceRefLike): void {
        this.recordShapeError(`init:${hookPath}`, error, trace);
    }

    /**
     * Record a contained external-source ingest failure (one sourced table's
     * poll) into the log ring without aborting the others.
     *
     * `trace` is the alarm's anchor, forwarded by the generated
     * `pollExternalSources` override from the value it was handed. Optional so a
     * subclass generated before this parameter existed still compiles and simply
     * records an uncorrelated line.
     */
    protected recordExternalSourceError(table: string, error: unknown, trace?: TraceRefLike): void {
        this.recordShapeError(`source:${table}`, error, trace);
    }

    /**
     * Record a contained external-source BACK-OFF — a transaction-limit hit
     * mid-batch, which is "batch full" rather than a failure, so it lands at
     * `warn` and does NOT group as an Issue the way
     * {@link ShardDO.recordExternalSourceError} does.
     *
     * Exists because the generated poll loop needs to write this line and the log
     * ring is private: emitting `this.logs.push(...)` into the subclass does not
     * compile, which went unnoticed only because no fixture or example declares a
     * `.source()` table. A protected seam keeps the buffer encapsulated and gives
     * the line the same trace correlation as its sibling above.
     */
    protected recordExternalSourceWarning(table: string, message: string, trace?: TraceRefLike): void {
        this.logs.push({
            functionPath: `source:${table}`,
            level: "warn",
            message,
            timestamp: Date.now(),
            traceId: trace?.traceId,
        });
    }

    /* eslint-disable no-secrets/no-secrets -- JSDoc names the `AsyncIterable<unknown>` type, not a credential */

    /**
     * Look up a streaming-query function and return a thunk that produces the
     * `AsyncIterable<unknown>` when handed an {@link AbortSignal}. The codegen
     * subclass overrides this to dispatch via `LUNORA_FUNCTIONS`; the base
     * default returns `null`, which surfaces as `{type:"error", code:"NOT_FOUND"}`
     * to the client.
     *
     * The deferred-iterator shape (`(signal) => AsyncIterable<unknown>`) keeps
     * the cancel signal pluggable per-call without coupling this signature to
     * the wire-frame loop in `handleStream`.
     *
     * `identity` is the socket's verified identity plus its `ip`, threaded BY
     * VALUE exactly as {@link ShardDO.executeSubscription} threads it and for the
     * same reason: a `stream` frame is dispatched fire-and-forget and its
     * iterator is pulled long after, interleaved with unrelated `/rpc`
     * dispatches, so reading the shared per-request fields instead would run an
     * `rls()` / `ctx.auth`-scoped stream as nobody (and report no `ctx.ip`) while
     * the shard is idle — and as whoever else is mid-flight while it is not.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this and uses `this` to dispatch via the generated function map
    protected executeStream(
        _functionPath: string,
        _args: Record<string, unknown>,
        _identity?: SubscriptionIdentity,
    ): null | { durable?: { ttlMs?: number }; iterator: (signal: AbortSignal) => AsyncIterable<unknown> } {
        // eslint-disable-next-line unicorn/no-null -- base default: `null` = "no such streaming function"; the codegen subclass overrides and also returns null
        return null;
    }

    /* eslint-enable no-secrets/no-secrets */

    /**
     * Wrap a query handler in the reactive cache. The `/rpc` dispatch path calls
     * this for every path {@link ShardDO.isCacheableQuery} admits, so a
     * subclass does NOT wrap its own `handleRpc` — see the re-entry guard below
     * for why doing both would be worse than doing neither. When the cache is
     * configured we key by `(identity, functionPath, stable-stringified args)`,
     * mint a fresh {@link QueryReadScope} (dep tracker + read footprint) and
     * hand it to `run` — which threads it through `handleRpc` into the ctx the
     * handler reads through, so this dispatch's reads stamp THIS dispatch's
     * tracker even while a sibling dispatch is parked on an await. When the
     * cache is absent we just call `run()` with no scope — same shape, zero
     * overhead.
     *
     * Subclasses must ALSO pass `getCtxDbReadHook(scope)` as the `onRead`
     * option on their `createShardCtxDb(...)` call so the tracker actually
     * collects deps. Without that wiring the cache memoizes results with empty
     * dep sets, so the write hooks never invalidate them — the
     * {@link ReactiveCache} class is contract-neutral about who fills `deps`,
     * and dep-less entries survive `invalidate` AND `invalidateTable` alike, so
     * neither the ctx-db hooks nor the {@link ShardDO.recordChangedTable}
     * backstop can rescue that omission.
     *
     * The scope's {@link ReadFootprint} is the ranges channel:
     * `getCtxDbReadRangeHook(scope)` — and the range-marking half of
     * `getCtxDbReadHook(scope)` — stamp it. Its
     * `ranges()` is handed to `reactiveCache.run` as a LAZY 4th argument (a
     * thunk, evaluated only after `run()` resolves), the same deferral
     * `deps` already relies on: the footprint is only complete once the
     * handler has actually run. Subclasses that also want range-precise
     * invalidation should pass `getCtxDbReadRangeHook(scope)` as `onReadRange`
     * on the same `createShardCtxDb(...)` call — mirroring `onRead` above. A
     * subclass that only wires `onRead` still works: `ranges()` degrades to
     * `undefined` and every read is treated as a whole-table dependency, per
     * `ReactiveCache.run`'s own default. When `onReadRange` IS wired, a table
     * `footprint.ranges()` could not narrow (any by-id/scan read, or a
     * provable range mixed with one) still falls back to a whole-table
     * `SCAN_DEP`, stamped after `run()` resolves — see the fallback in this
     * method's body. Only a table read EXCLUSIVELY through provable ranges
     * gets range-precise invalidation instead.
     */
    protected async runCachedQuery<R>(
        functionPath: string,
        args: Record<string, unknown>,
        run: (scope?: QueryReadScope) => Promise<R>,
        attribution?: QueryAttribution,
        outer?: QueryReadScope,
    ): Promise<R> {
        // An external authority epoch is not part of the native query-cache key.
        if (this.deliveryAuthorization) {
            return run(outer);
        }
        if (!this.reactiveCache) {
            return run();
        }

        // Already inside a cached query — a nested `ctx.runQuery`, or a subclass
        // that wraps its own dispatch under the base one. Such a caller threads
        // the scope it was handed as `outer`, and we pass straight through ON
        // THAT SCOPE. Memoizing here would be actively wrong, not merely
        // redundant: the inner call would build its own ctx off its own scope, so
        // every read the handler makes from that point lands in the INNER dep set
        // and the outer entry is stored with no deps at all — permanently
        // un-invalidatable stale data. Passing `outer` back keeps the reads
        // landing where they belong.
        //
        // Note this is a per-CALL signal, not instance state: two independent
        // concurrent dispatches each mint their own scope below and neither sees
        // the other, which is the whole point of threading it.
        if (outer) {
            return run(outer);
        }

        const tracker = createDependencyTracker();
        const footprint = createReadFootprint();
        let ipRead = false;
        const scope: QueryReadScope = {
            footprint,
            markIpRead: () => {
                ipRead = true;
            },
            tracker,
        };

        // Detect a cache hit cheaply by diffing the cache's lifetime hit
        // counter across the `run` call — a hit means the callback (and thus
        // the dep stamps) never ran, so the read set comes from the cached
        // entry's own deps, not this tracker. The request log reads both fields
        // afterwards; capturing them here keeps the dispatch site oblivious to
        // whether the cache is even enabled.
        const hitsBefore = this.reactiveCache.stats().hits;

        // Scope the cache entry to the caller's FULL context, resolved as ONE
        // object on one pass over the per-request state. Everything a cache HIT
        // would skip has to be in here, because a hit returns the stored result
        // without ever running the callback: not just what the handler reads
        // (userId, the RLS-keyable claims, the address) but what the GATES
        // around it branch on. The emitted `handleRpc` refuses an `internal`
        // function to a caller without the trusted-dispatch flag — and that
        // check lives inside the callback, so leaving the flag out of the key
        // let a cron-primed `internalQuery` entry be handed to an anonymous
        // client verbatim.
        //
        // One object rather than a field-per-expression for the same reason the
        // emitted `buildCtx` resolves its caller on a single discriminant:
        // parallel per-field expressions are how a field comes to be forgotten.
        // A fifth field belongs here and nowhere else.
        //
        // `ip` is the one member NOT read unconditionally. Folding the address
        // in always would key every entry by caller, collapsing the hit rate for
        // the overwhelming majority of queries that never touch `ctx.ip`: on the
        // default single-`__root__`-DO topology one public list read by N
        // anonymous visitors would become N entries instead of one. So it joins
        // only for a `functionPath` some dispatch has been OBSERVED reading
        // `ctx.ip` through — the generated `buildCtx` exposes `ip` as a getter
        // that calls `scope.markIpRead`, recorded below once the handler ran.
        //
        // The dispatch that DISCOVERS the read is the one case the mark cannot
        // precede: its own key was already computed without the address. It is
        // still safe, because the mark lands before its entry is stored (the
        // range fallback below runs inside `ReactiveCache.run`'s callback, and
        // the store happens after that resolves), while every later dispatch
        // computes its key and probes the cache in one synchronous stretch. A
        // dispatch that can see the discovering entry therefore keyed on the
        // address and cannot be looking under the key that entry sits at: the
        // orphan is unreachable and simply ages out.
        const caller = {
            // eslint-disable-next-line unicorn/no-null -- absent fields serialize as null so the encoded shape stays canonical
            claims: this.getCurrentIdentity() ?? null,
            // eslint-disable-next-line unicorn/no-null -- as above
            ip: (this.ipKeyedFunctionPaths.has(functionPath) ? this.getCurrentIp() : undefined) ?? null,
            system: this.isSystemDispatch(),
            // eslint-disable-next-line unicorn/no-null -- as above
            userId: this.getCurrentUserId() ?? null,
        };
        // `stableStringify` canonicalizes key order, so equal contexts yield
        // equal discriminators (the same guarantee the args encoding relies on).
        // The plain anonymous caller keeps `reactiveCacheKey`'s documented `null`
        // bucket — matched on the ENCODED string rather than field by field, so a
        // member added above that nobody mirrors in `ANONYMOUS_CALLER` simply
        // stops matching and every caller gets its own bucket: a hit-rate
        // regression the tests catch, never a shared entry.
        const encoded = stableStringify(caller);
        const identity =
            encoded === ANONYMOUS_CALLER
                ? // eslint-disable-next-line unicorn/no-null -- reactiveCacheKey's identity arg is `null | string`; null is the documented "anonymous caller" discriminator
                  null
                : encoded;

        // Wraps `run` so that, once the handler has actually executed and the
        // footprint is final, every table it touched that `footprint.ranges()`
        // could NOT narrow gets a whole-table `SCAN_DEP` stamped into the same
        // tracker `deps` set the cache indexes by — mirroring the whole-table
        // fallback `executeSubscription` gets for free from `footprint.tables`
        // (see `writeTouchesMemo` in `subscription-range-gate.ts`, which treats
        // any table in a subscription's memo without a narrowed range as
        // "assume touched"). Two reads land here: a table read only through an
        // unprovable path (scan / by-id), which the tracker already deps via
        // `getCtxDbReadHook`, and — the gap this closes — a table read through
        // BOTH a provable range (`onReadRange`, deps nothing on its own) AND a
        // by-id read (`onRead`, which marks the table unnarrowable so
        // `ReadFootprint.ranges()` drops its slices). That mix used to leave
        // the cache entry with deps `{table:id}` and ranges `[]`: an insert of
        // a NEW row into the range matched neither and the stale entry
        // survived. A table `ranges()` DID narrow is deliberately left alone —
        // adding a fallback there would defeat the range-precise invalidation
        // this cache exists to provide. This does not touch `ReadFootprint`'s
        // unnarrowable semantics (which subscriptions also rely on); it only
        // changes what `runCachedQuery` derives FROM that footprint.
        //
        // Ordering relies on `ReactiveCache.run`'s own contract: it awaits
        // `run()` in full, THEN calls the `ranges` thunk, and only THEN reads
        // `deps` to index the entry. `tracker.collect()` below hands the cache
        // a live `Set` reference, so stamping it here — after the real
        // handler resolved but before either later step — lands in time.
        const runWithRangeFallback = async (): Promise<R> => {
            const result = await run(scope);

            // Before the entry is stored, so the key every LATER dispatch of
            // this path computes already carries the caller's address. See the
            // discriminator comment above for why that ordering is what makes
            // the discovering dispatch's own ip-less entry unreachable rather
            // than servable.
            if (ipRead) {
                this.ipKeyedFunctionPaths.add(functionPath);
            }

            const narrowed = footprint.ranges();

            for (const table of footprint.tables) {
                if (!narrowed?.has(table)) {
                    tracker.recordRead(table, SCAN_DEP);
                }
            }

            return result;
        };

        const result = await this.reactiveCache.run(reactiveCacheKey(functionPath, args, identity), tracker.collect(), runWithRangeFallback, () =>
            flattenReadRanges(footprint.ranges()),
        );

        if (attribution) {
            // `attribution` is an out-parameter by design — the per-dispatch
            // sink `beginDispatch` minted and the dispatch tail reads back.
            Object.assign(attribution, { cacheHit: this.reactiveCache.stats().hits > hitsBefore, readTables: tablesFromDeps(tracker.collect()) });
        }

        return result;
    }

    /**
     * Returns an `onRead` callback suitable to hand to `createShardCtxDb`'s
     * `onRead` option, BOUND to the dispatch whose {@link QueryReadScope} is
     * passed in. `runCachedQuery` mints that scope and threads it through
     * `handleRpc`; a dispatch with no cache scope (a mutation, an action, a
     * cache-less shard) passes nothing and gets a hook that stamps no deps — so
     * subclasses can wire this hook unconditionally without checking whether
     * the cache is enabled.
     *
     * It ALSO records the table into {@link currentScannedTables} whenever the
     * read was a full-table scan (the `SCAN_DEP` sentinel), scope or no scope.
     * That set is drained into `recordFunctionCall` after dispatch to build the
     * durable per-function full-scan attribution — unlike the tracker, it's
     * collected even when the reactive cache is off, since the causal signal is
     * independent of caching.
     *
     * It ALSO forwards the read to the scope's `footprint`, which marks the
     * table unnarrowable unless the reader flagged a point read (`exact`),
     * mirroring `executeSubscription`'s wiring (which hands a single
     * `ReadFootprint`'s `onRead`/`onReadRange` pair straight to `buildCtx`).
     * `ctx-db.ts`'s reader calls this `onRead` and `onReadRange` mutually
     * exclusively per read — a provable index slice fires ONLY `onReadRange`,
     * everything else (by-id, scan, an unprovable slice) fires ONLY this
     * `onRead` — so folding the footprint's `onRead` in here is exactly the
     * "read this table outside a range" signal {@link ReadFootprint.ranges}
     * needs to drop that table from the narrowed set.
     */
    protected getCtxDbReadHook(scope?: QueryReadScope): (table: string, idOrScan?: string, exact?: boolean) => void {
        return (table, idOrScan, exact) => {
            scope?.tracker.recordRead(table, idOrScan ?? SCAN_DEP);
            scope?.footprint.onRead(table, idOrScan ?? SCAN_DEP, exact);

            // Attribute a scan ONLY on the explicit `SCAN_DEP` sentinel. A
            // predicated (indexed) `findMany` calls `onRead(table)` with no id
            // marker BEFORE stamping its matched rows (see `ctx-db.ts`), so
            // counting `undefined` here would mis-attribute every indexed query
            // as a full scan and fabricate "missing index" insights. The cache
            // tracker above still coalesces `undefined` to `SCAN_DEP` — that is
            // a deliberately conservative invalidation choice, independent of
            // this causal signal.
            if (idOrScan === SCAN_DEP) {
                this.currentScannedTables?.add(table);
            }
        };
    }

    /**
     * Returns an `onReadRange` callback suitable to hand to
     * `createShardCtxDb`'s `onReadRange` option, alongside
     * `getCtxDbReadHook(scope)` as `onRead` on the same call — the pairing
     * `executeSubscription` already uses via `ReadFootprint`. Stamps the
     * footprint of the {@link QueryReadScope} passed in and is a no-op when
     * none is, so subclasses can wire this hook unconditionally regardless of
     * whether the cache is enabled. Without this wiring `runCachedQuery`'s
     * ranges thunk always observes an empty footprint and every cached query
     * degrades to the prior whole-table dependency — safe, just not
     * range-precise.
     */
    // eslint-disable-next-line class-methods-use-this -- symmetry with `getCtxDbReadHook`: both are the scope-binding factories a generated `buildCtx` calls
    protected getCtxDbReadRangeHook(scope?: QueryReadScope): (range: KeyRange) => void {
        return (range) => {
            scope?.footprint.onReadRange(range);
        };
    }

    /**
     * Read hook recording which declared indexes a query actually exercises.
     * Two destinations, both stamped here so a single hook serves the live and
     * durable signals. First, the in-memory `usedIndexes` set behind the
     * `unused_index` runtime advisory (reset on hibernation/restart — a "since
     * this instance woke" readout, like the function/scan counters), keyed
     * `table:index`. Second, the per-dispatch `currentIndexHits` set, drained
     * into `recordFunctionCall` so the DURABLE `__lunora_metrics_index` hit
     * counter (the advisor dead-index lint's producer) records one read per
     * distinct `(table, index)` this dispatch exercised. Passed as `onIndexUse`
     * to `createShardCtxDb` by the generated subclass.
     */
    protected getCtxDbIndexUseHook(): (table: string, indexName: string) => void {
        return (table, indexName) => {
            this.usedIndexes.add(`${table}:${indexName}`);
            // JSON-keyed so a table or index name can never alias a different
            // pair when the set is unpacked back into `{table, index}` in
            // recordFunctionCall, matching the durable __lunora_metrics_index key.
            this.currentIndexHits?.add(JSON.stringify([table, indexName]));
        };
    }

    /**
     * The `createShardCtxDb` options this DO's configuration decides, as one
     * spreadable slice: the reactive cache (invalidation half of the contract)
     * plus the two relation-resolution knobs from {@link ShardDOOptions}.
     *
     * The generated `buildCtx` spreads this FIRST into its `createShardCtxDb`
     * call, so a per-request option it sets afterwards still wins:
     *
     * ```ts
     * createShardCtxDb({ ...this.ctxDbTuning(), auth: …, schema, sql, … })
     * ```
     *
     * One accessor rather than three, because it is one decision — "how this
     * deployment configured its ctx-db" — and the emitter should not have to
     * grow a line per knob. Only keys the app actually set are present, so
     * spreading never overwrites an engine default with `undefined`.
     *
     * Handing over `cache` is what makes writes invalidate at row + index-range
     * precision (`ctx-db.ts` calls `cache.invalidate(table, id, indexKeys)` on
     * every `insert`/`patch`/`replace`/`delete`). EVERY writer the emitter builds
     * spreads this — the user-facing ctx and all three admin/maintenance writers —
     * because a writer that skips it leaves post-write reads answering from the
     * pre-write snapshot.
     *
     * Pure: it reports the slice and records nothing. Whether the emitter actually
     * wired it is a fact the emitter knows statically and declares through
     * {@link ShardDOOptions.ctxDbCacheWired}; inferring it from a call to this
     * accessor made reading the slice — in a test, or to log it — silently disarm
     * the invalidation backstop in {@link ShardDO.recordChangedTable}.
     */
    protected ctxDbTuning(): {
        cache?: ReactiveCache;
        companionMemo: CompanionMemo;
        maxRelationKeys?: number;
        relationExistsPushDown?: "always" | "auto" | "never";
    } {
        return {
            ...this.ctxDbRelationOptions,
            companionMemo: this.companionMemo,
            ...(this.reactiveCache === undefined ? {} : { cache: this.reactiveCache }),
        };
    }

    /**
     * Forget every companion the ctx-db memo holds as verified, so the next write
     * re-checks each against its durable marker. Called wherever a marker or a
     * companion can change behind the memo: a migration (the generated
     * `ensureMigrated`), a rolled-back transaction, and the `rebuildCompanions`
     * admin op.
     */
    protected invalidateCompanionMemo(): void {
        this.companionMemo.invalidate();
    }

    /**
     * Drop every memo a migration pass can make stale: the verified companions,
     * and the CDC presence answer, since a pass with CDC on creates `__cdc_log`
     * on a shard that may already have cached "no changelog". The generated
     * `ensureMigrated` calls this after each `runShardMigrations`.
     */
    protected migrationPassRan(): void {
        this.invalidateCompanionMemo();
        this.cdcMeta.invalidateCdcMetaCache();
    }

    /**
     * Whether `functionPath` may have its result memoized by the reactive cache.
     *
     * Named for the decision rather than for the `kind` lookup that mostly
     * answers it, because the `kind` is not the whole test. A cache HIT returns
     * the stored result without running the dispatch callback, so every gate
     * inside that callback is skipped — including the emitted `handleRpc`'s
     * refusal of an `internal` function to an untrusted caller. An
     * `internalQuery` is a registered `query`, and classifying on kind alone let
     * a cron-primed entry be served to an anonymous client. So a function the
     * gate can refuse is not cacheable, whatever its kind.
     *
     * The same holds for a gate the APP author wrote. A procedure's `.use()`
     * chain is part of the registered function's handler, so it too runs inside
     * the callback: a `.use(rateLimit(...))` query was charged on its first
     * dispatch and on none of the ones the memo answered — while every one of
     * those still arrived at this Durable Object and still cost it a dispatch,
     * so only the accounting was skipped. The builder marks such a chain
     * (`perDispatch`) and the generated override refuses it here. Metering and
     * memoizing are mutually exclusive: the memo's whole value is not running
     * the thing again.
     *
     * The base class has no function registry, so the default is `false`: the
     * conservative answer, since caching an `action` would skip its outbound
     * side effects on a hit and caching a `mutation` is meaningless. The
     * codegen-generated subclass overrides it with the real `LUNORA_FUNCTIONS`
     * lookup, which is what production dispatch uses.
     */
    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the codegen subclass overrides this to consult `LUNORA_FUNCTIONS`
    protected isCacheableQuery(_functionPath: string): boolean {
        return false;
    }

    /**
     * Ceilings for one transaction. The base class uses the engine defaults
     * (sized for a 128 MiB Durable Object isolate); a subclass overrides this
     * to raise them for a deployment that genuinely needs bigger transactions.
     */
    // eslint-disable-next-line class-methods-use-this -- override seam; the base answer is deliberately constant
    protected transactionLimits(): Partial<TransactionLimits> {
        return {};
    }

    /**
     * A fresh budget for a dispatch that brought none of its own.
     *
     * This used to hand back an INSTANCE FIELD stamped by `beginDispatch` — "the
     * meter of whichever `/rpc` is in flight". Nothing that reaches it is that
     * dispatch: the `/rpc` path value-threads its own tracker into `handleRpc`
     * and never consults this. What reached it were the out-of-band callers —
     * `dispatchLifecycle`'s `onConnect`/`onDisconnect` hooks, `handleRunAs`, the
     * admin `runShardWrite` behind the studio's row editor — which either
     * charged their writes to an unrelated in-flight mutation's budget (failing
     * one of the two with a ceiling neither caused) or, with no dispatch in
     * flight, ran completely unmetered.
     *
     * So: mint one, the same by-value answer {@link ShardDO.subscriptionHeadroom}
     * and {@link ShardDO.alarmHeadroom} give their own out-of-band callers, and
     * for the same reason — an ambient field says "a dispatch is in flight", not
     * "this caller is that dispatch".
     */
    protected transactionHeadroom(functionPath = "transaction"): TransactionHeadroomTracker {
        return this.mintHeadroom(functionPath, { trace: this.currentRequestTrace, userId: this.getCurrentUserId() });
    }

    /**
     * A fresh budget for one deferred subscription re-run.
     *
     * The re-run is dispatched from inside the WRITING request's `try` and may
     * outlive it via `waitUntil`, so it must not spend the mutation's budget:
     * metering reader work against writer budget would trip the ceiling and
     * surface as `refreshOne`'s swallowed catch, silently dropping a live
     * update.
     *
     * Handed to `buildCtx` BY VALUE from the generated `executeSubscription`,
     * the same way {@link SubscriptionIdentity} is threaded — deliberately not
     * signalled through an instance flag. A flag would say "a refresh is in
     * flight", not "this caller is the refresh", and the drain runs in the
     * background: a concurrent `/rpc` dispatch building its `ctx.db` during the
     * drain would take the refresh branch and lose its own ceiling entirely.
     */
    protected subscriptionHeadroom(functionPath: string, identity?: SubscriptionIdentity): TransactionHeadroomTracker {
        // A re-run has no dispatch of its own; the shared trace belongs to whichever
        // write triggered it, so its warning carries the subscriber and no trace.
        return this.mintHeadroom(functionPath, { trace: undefined, userId: identity?.userId }, this.rerunNearLimitWarned);
    }

    /**
     * A stream's budget, held for its whole life. Rows stay capped over the life,
     * as before; bytes are capped per frame by {@link ShardDO.windowStreamReads}.
     */
    protected streamHeadroom(functionPath: string, identity?: SubscriptionIdentity): TransactionHeadroomTracker {
        // Not the shared re-run set: that would silence every later stream of this function. The tracker
        // itself warns once per limit for the stream's life, windows included.
        return this.mintHeadroom(functionPath, { trace: undefined, userId: identity?.userId });
    }

    /** Pass `frames` through, opening a fresh read-byte window after each one. */
    // eslint-disable-next-line class-methods-use-this, generator-star-spacing -- a hook the generated executeStream calls through `this`; prettier owns the `async *` spacing
    protected async *windowStreamReads(headroom: TransactionHeadroomTracker, frames: AsyncIterable<unknown>): AsyncIterable<unknown> {
        for await (const frame of frames) {
            yield frame;
            headroom.beginReadWindow();
        }
    }

    /**
     * A fresh budget for one alarm-driven work item — one external-source
     * table's tick.
     *
     * Alarm work runs with no client waiting and no `/rpc` dispatch in flight,
     * so `transactionHeadroom()`'s per-dispatch tracker is `undefined` there —
     * leaving external-source ingest completely unmetered, the exact
     * isolate-exhaustion class the meter exists to bound. Handed to the
     * writer BY VALUE, the same pattern as `subscriptionHeadroom()` and for the
     * same reason: an ambient instance-field flag would race a concurrently
     * in-flight `/rpc` dispatch, or a sibling alarm work item, clearing or
     * substituting the wrong tracker mid-flight. A TTL sweep builds its own
     * tracker instead, without the near-limit warning (see `pollTtlSweeps`).
     */
    protected alarmHeadroom(): TransactionHeadroomTracker {
        return this.mintHeadroom("alarm", { trace: undefined, userId: undefined });
    }

    /**
     * Record that `table` was written during the current RPC. Wired into the
     * db adapter's `broadcast` callback by the generated subclass so that
     * `flushChangedTables` can re-run only the affected subscriptions.
     */
    protected recordChangedTable(table: string, indexKeys?: ReadonlyArray<IndexKeyEntry>): void {
        this.pendingChangedTables ??= new Set<string>();
        this.pendingChangedTables.add(table);
        this.pendingChangedKeys = recordChangedKeys(this.pendingChangedKeys, table, indexKeys);

        // Backstop for a subclass whose `createShardCtxDb` call never took
        // `ctxDbTuning()`'s `cache`: without it nothing would invalidate, and the
        // reactive cache would answer post-write reads from the pre-write
        // snapshot. This signal has no row id, so it can only be table-wide —
        // coarser than the wired path, never wronger. Runs before the delta
        // broadcast (this IS the broadcast hook), so a subscriber re-running its
        // query already sees the post-write state.
        if (!this.ctxDbCacheWired) {
            this.reactiveCache?.invalidateTable(table);
        }
    }

    /**
     * A row the `.global()` writer stored, reported by the writer itself (its `onWrite`), so a write a
     * trigger made inside it is announced too: the shard engine's broadcast only sees the writes it issued.
     * `bookmark` is the D1 bookmark the writer's session held after the write; the refresh reads at it.
     * `writer` identifies the session that reported it: a later report from the same writer replaces
     * the earlier one, so one dispatch's writes contribute one bookmark. Omitted, each call counts as a
     * writer of its own.
     */
    protected recordGlobalWrite(table: string, bookmark: string | undefined, writer: object = {}): void {
        // The engine's cache invalidation runs only for the writes it issued; a trigger's is invisible to it.
        this.reactiveCache?.invalidateTable(table);
        this.recordChangedTable(table);
        this.pendingGlobalWriteTables ??= new Set<string>();
        this.pendingGlobalWriteTables.add(table);

        if (bookmark !== undefined) {
            this.pendingChangedBookmarks ??= new Map<object, string>();
            this.pendingChangedBookmarks.set(writer, bookmark);
        }
    }

    /**
     * A `.global()` write the writer could only announce once its statement settled past its deadline,
     * after the dispatch that issued it had already flushed. Nothing else would flush it, so this does,
     * reading at the primary: the session's bookmark for an abandoned statement is unknown.
     */
    protected recordLateGlobalWrite(table: string): void {
        this.recordGlobalWrite(table, D1_PRIMARY_CONSTRAINT);
        // The result is ignored on purpose: the response this would outlive has already ended, so there is
        // nothing to await it on. A host without `waitUntil` keeps no per-request lifetime to cut it short.
        this.runner.background(
            this.flushChangedTables().catch((error: unknown) => {
                this.recordShapeError("global:late-write", error);
            }),
        );
    }

    /**
     * Per-batch progress hook for the codegen subclass's data-migration runner
     * (wired via `runDataMigration`'s `onBatch`). The runner persists progress to
     * the reserved {@link DATA_MIGRATION_STATE_TABLE} through raw SQL the
     * change-tracker can't observe, so record that table here and flush — that's
     * what re-runs live `migrationStatus` subscribers mid-run. Centralised in the
     * base class so subclasses don't have to remember the record-then-flush dance.
     */
    protected async flushMigrationProgress(): Promise<void> {
        this.recordChangedTable(DATA_MIGRATION_STATE_TABLE);
        await this.flushChangedTables();
    }

    /**
     * Record one `ctx.log.*` call from a handler. Invoked by the generated
     * `buildCtx` logger closure, which supplies the executing `functionPath` and
     * the sink resolved from `createShardDO({ observability })` (if any).
     *
     * Three destinations, each best-effort so a logging call can NEVER turn a
     * served request into a failed one. First, the in-memory {@link LogBuffer}
     * that powers the studio's live Logs panel (it resets on hibernation, like
     * the metrics counters). Second, a structured `{ source: "lunora", type:
     * "log" }` console event that rides CF Workers Logs / Logpush to prod sinks
     * and is pretty-printed by the CLI / Vite dev-server formatter in the
     * terminal. Third, the optional programmatic `sink.onLog` — the in-process
     * hook for users who route logs themselves (webhook/Sentry/etc.), mirroring
     * `onRpc`.
     *
     * Unlike request-log args, `ctx.log` args are NOT redacted: the developer
     * chose to log them, exactly like a raw `console.log`.
     */
    protected recordUserLog(
        functionPath: string,
        level: ContextLogLevel,
        args: unknown[],
        message: string,
        fields: Record<string, unknown> | undefined,
        sink?: TelemetrySink,
        eventName?: string,
        anchor?: TraceAnchor,
        // The `Error` the line logged. Searched in `fields` too, which covers
        // `ctx.log.event(name, { err })`; `makeLogger` passes it explicitly when
        // the Error sat in a `with()` bound field, which `fields` has already
        // stringified by the time it gets here.
        error: ErrorDetail | undefined = findLoggedError(fields === undefined ? args : [...args, fields]),
        // Trace AND user pinned by a caller that runs after the handler's awaits,
        // for the same reason as `anchor`. Taken as given — an absent trace or
        // user stays absent rather than falling back to the shared fields.
        pinned?: { trace: TraceAnchor | undefined; userId: string | undefined },
    ): void {
        // Correlate the line to its dispatch span. Read from the resolved anchor
        // rather than re-parsing the inbound `traceparent`, so a dispatch that
        // MINTED its ids (no inbound context — a subscription re-run, an alarm, a
        // server-initiated call) still correlates: re-parsing would yield
        // `undefined` there and silently split a handler's logs from its spans,
        // which is exactly what the docs promise doesn't happen.
        //
        // An explicit `anchor` pins the trace for a caller that runs AFTER the
        // handler's awaits — the dispatch `finally` emitting the wide event —
        // where the shared field may already belong to an interleaved dispatch.
        const trace = pinned === undefined ? (anchor ?? this.currentRequestTrace) : pinned.trace;

        // One canonical event built once, fed to all three destinations. Only the
        // console event drops raw `args` (see emitLogEvent); the buffer and sink
        // get the full payload. Structured `fields` DO ride every destination.
        const event: LogEventInput = {
            args,
            ...(error === undefined ? {} : { error }),
            ...(eventName === undefined ? {} : { eventName }),
            fields,
            functionPath,
            level,
            message,
            ...(trace?.rayId === undefined ? {} : { rayId: trace.rayId }),
            shardKey: this.runner.shardKey,
            spanId: trace?.rootSpanId,
            traceId: trace?.traceId,
            ts: Date.now(),
            userId: pinned === undefined ? this.getCurrentUserId() : pinned.userId,
        };

        this.logs.push({ fields, functionPath, level, message, timestamp: event.ts, traceId: event.traceId });

        try {
            emitLogEvent(event);
        } catch {
            // Best-effort: never let log emission fail the handler.
        }

        if (sink?.onLog) {
            try {
                // Thread the DO's `waitUntil` so a durable sink (e.g. a
                // Pipeline → R2 log sink) can keep its send alive past the
                // response; `undefined` when the state doesn't expose it, where
                // the sink falls back to fire-and-forget.
                sink.onLog(event, { waitUntil: this.shardHost.waitUntil });
            } catch {
                // A buggy log sink must not break the handler — see emitLogEvent.
            }
        }
    }

    /**
     * Build the `ctx.log` logger for one dispatched function. Each severity method
     * accepts either the structured form (`(message, fields)`) or console-style
     * varargs (see {@link parseLogArgs}); `with(fields)` returns a child that
     * stamps `fields` onto every line. The generated `buildCtx` calls this once
     * per dispatch and assigns the result to `ctx.log`.
     */
    protected makeLogger(
        functionPath: string,
        sink?: TelemetrySink,
        boundFields?: Record<string, unknown>,
        scope: SensitiveScope = NO_SENSITIVE_SCOPE,
    ): ContextLogger {
        // A handler may keep its logger and write through it after it has returned. The hold is
        // never released on purpose: a late write that found the values already dropped would be
        // recorded raw, and dropping the write instead would lose the line without a trace. The
        // values therefore live as long as the logger, whose closures keep the scope reachable.
        scope.hold();

        // Every part of the line is scrubbed before it is recorded: the arguments
        // reach the buffer and the sink raw, and the message, fields and error do too.
        const at =
            (level: ContextLogLevel) =>
            (...args: unknown[]): void => {
                // A string argument that is exactly a marked property name is masked before the message is
                // rendered from it: the message joins the arguments, so masking only the finished message
                // would miss a key that sits beside other words. Every other argument is scrubbed before it
                // renders too: a byte value renders as its numeric indices, which no text match can find.
                const masked = args.map((argument) => (typeof argument === "string" ? scope.name(argument) : scope.value(argument)));
                const { fields, message } = parseLogArgs(masked, boundFields === undefined ? undefined : scope.value(boundFields));
                // Searched before `parseLogArgs` stringified any Error in the fields.
                const error = findLoggedError(boundFields === undefined ? args : [...args, boundFields]);

                this.recordUserLog(
                    functionPath,
                    level,
                    scope.value(masked),
                    scope.text(message),
                    scope.fields(fields),
                    sink,
                    undefined,
                    undefined,
                    error === undefined ? undefined : scope.value(error),
                );
            };

        return {
            debug: at("debug"),
            error: at("error"),
            event: (name: string, fields?: LogFields) => {
                // The event NAME is the record's message, so a plain-text log
                // viewer still shows something meaningful; the structured payload
                // is `fields`, and `eventName` is what makes a collector treat the
                // record as a queryable event rather than prose.
                const eventName = scope.name(name);

                this.recordUserLog(
                    functionPath,
                    "info",
                    [eventName],
                    eventName,
                    scope.fields(boundFields ? { ...boundFields, ...fields } : fields),
                    sink,
                    eventName,
                );
            },
            fatal: at("fatal"),
            info: at("info"),
            log: at("log"),
            trace: at("trace"),
            warn: at("warn"),
            with: (fields: Record<string, unknown>) => this.makeLogger(functionPath, sink, boundFields ? { ...boundFields, ...fields } : fields, scope),
        };
    }

    /**
     * Build the `ctx.trace` span factory for one dispatched function. The
     * generated `buildCtx` calls this once per dispatch and assigns the result to
     * `ctx.trace`.
     *
     * Thin wiring over {@link createTracer}, which owns the span semantics (see
     * there for why nesting is explicit rather than ambient). Everything it needs
     * from the shard is passed explicitly.
     *
     * `anchor` is the trace this ctx's spans belong to; omit it for a ctx with no
     * owning dispatch (an alarm, a subscription re-run) to mint a fresh anchor, so
     * `ctx.trace` still yields a coherent self-contained trace there.
     *
     * The Cloudflare custom-spans bridge is threaded here but stays off unless the
     * resolved sink sets `fuseCloudflareTraces` (see {@link resolveHostTracing}).
     */
    protected makeTracer(functionPath: string, sink?: TelemetrySink, anchor?: TraceAnchor, scope: SensitiveScope = NO_SENSITIVE_SCOPE): ContextTracer {
        // Resolve the anchor once so its `sampled` verdict is snapshotted for every
        // span this tracer records — carried to `recordSpan` rather than re-looked-up
        // from `traceSampling` at span-close time, so a span that ends AFTER the
        // dispatch tore its entry down still honours the trace's sampling decision.
        const resolvedAnchor = anchor ?? resolveTraceAnchor(undefined);

        return createTracer({
            anchor: resolvedAnchor,
            // Raw span error messages/stacktraces in dev only — production
            // defaults to the same redacted posture as the request log and
            // function-metrics sinks (see `context-telemetry.ts`'s `captureRaw`).
            captureRaw: isDevEnvironment(this.env),
            fuseHostSpans: sink?.fuseCloudflareTraces === true,
            functionPath,
            record: (span) => {
                this.recordSpan(span, sink, resolvedAnchor.sampled);
            },
            resolveHostTracing,
            scope,
            shardKey: this.runner.shardKey,
            userId: () => this.getCurrentUserId(),
        });
    }

    /**
     * The trace anchor a ctx's `trace` and `span` both hang off.
     *
     * Resolved once per `buildCtx` and shared, so `ctx.trace` spans and the
     * `ctx.span` wide event land in the SAME trace. Previously each consumer
     * minted its own fallback when there was no current trace, which was fine
     * while `ctx.trace` was the only consumer and silently splits the two now
     * that there are two.
     *
     * `identityScoped` marks a deferred/interleaved caller (a subscription seed
     * or refresh): those must NOT inherit the shared per-request trace, which a
     * concurrent RPC may have re-set, so they mint their own self-contained one.
     */
    protected resolveDispatchAnchor(identityScoped: boolean): TraceAnchor {
        return (identityScoped ? undefined : this.getCurrentTrace()) ?? resolveTraceAnchor(undefined);
    }

    /**
     * Wrap `ctx.db` in automatic instrumentation — see {@link instrumentDatabase}
     * for why the default is aggregate counters rather than a span per call.
     *
     * A no-op (returning the database untouched) with no sink configured or with
     * `instrumentDatabase: "off"`, so a deployment that collects nothing pays
     * nothing.
     */
    protected instrumentDb<T extends object>(
        database: T,
        functionPath: string,
        anchor: TraceAnchor,
        sink?: TelemetrySink,
        scope: SensitiveScope = NO_SENSITIVE_SCOPE,
    ): T {
        const deps = this.databaseTelemetryDeps("db", functionPath, anchor, sink, scope);

        return deps === undefined ? database : instrumentDatabase(database, deps);
    }

    /**
     * Wrap the action-only `ctx.sql` (Hyperdrive) client in the same automatic
     * instrumentation as `ctx.db` — see {@link instrumentSqlClient}. Same knob
     * (`instrumentDatabase`), same levels, same span cap; its own tally, folded
     * onto the dispatch root span as `sql.*` so external-database time stays
     * distinguishable from the shard's own SQLite. The generated `buildCtx`
     * calls this for a configured `sql` thunk (never for the throwing stub).
     *
     * `fuseCloudflareTraces` applies exactly as it does to `ctx.db`: per-call
     * spans go to the sink, and the folded counters reach the host invocation
     * span through the root-span mirroring in `recordDispatchRootSpan`.
     */
    protected instrumentSql<T extends SqlClientLike>(
        client: T,
        functionPath: string,
        anchor: TraceAnchor,
        sink?: TelemetrySink,
        scope: SensitiveScope = NO_SENSITIVE_SCOPE,
    ): T {
        const deps = this.databaseTelemetryDeps("sql", functionPath, anchor, sink, scope);

        return deps === undefined ? client : instrumentSqlClient(client, deps);
    }

    /**
     * Count the I/O an action starts through `ctx`. The returned function, called
     * once the handler has returned, restores `ctx` and logs one `warn` line
     * naming every call still in flight. On Workers that work can be cancelled
     * silently after the response; the line is how a developer finds out before
     * production does. Nothing is awaited on the handler's behalf.
     */
    protected watchActionWork(functionPath: string, context: unknown): () => void {
        const finish = watchPendingWork(context as Record<string, unknown>);
        // Pinned now: `finish` runs after the handler's awaits, when the shared fields
        // may already belong to an interleaved dispatch.
        const pinned = { trace: this.currentRequestTrace, userId: this.getCurrentUserId() };
        // `buildCtx` has just registered this dispatch's sink; read later, the field may hold another's.
        const { lastTelemetrySink: sink } = this;

        return () => {
            const pending = finish();

            if (pending.length > 0) {
                this.recordUserLog(
                    functionPath,
                    "warn",
                    [],
                    `action returned while ${pending.join(", ")} was still running; await it, or it may be cancelled once the response is sent`,
                    { pending },
                    sink,
                    "lunora.action.unawaited_work",
                    undefined,
                    undefined,
                    pinned,
                );
            }
        };
    }

    /**
     * Build `ctx.fetch` — the platform `fetch`, instrumented.
     *
     * Every outbound call becomes a CLIENT span and carries a `traceparent` to
     * the callee, so time spent waiting on someone else's service stops being an
     * unexplained gap in the waterfall and the callee's spans join this trace
     * instead of starting an unrelated one.
     *
     * Falls back to the bare global `fetch` when no sink is configured or the
     * sink opted out via `traceFetch: false` — there is no point paying for spans
     * nobody collects, and an app calling a third party it would rather not send
     * trace ids to needs a way to say so.
     */
    protected makeFetch(functionPath: string, anchor: TraceAnchor, sink?: TelemetrySink, scope: SensitiveScope = NO_SENSITIVE_SCOPE): ContextFetch {
        const base: ContextFetch = (input, init) => globalThis.fetch(input, init);

        if (sink === undefined || sink.traceFetch === false) {
            return base;
        }

        // Captured now, not read when the span is built: that happens after the
        // network await, and `currentRequestUserId` is per-instance state a
        // concurrent request may have re-set by then.
        const userId = this.getCurrentUserId();

        return createTracedFetch(
            {
                anchor,
                // Raw fetch error messages in dev only. A failed `ctx.fetch` throws
                // a message that embeds the request URL, query string included, and
                // spans fan out to third-party collectors — so production takes the
                // same redacted posture as `makeTracer` (see `context-telemetry.ts`).
                captureRaw: isDevEnvironment(this.env),
                functionPath,
                ...(typeof sink.traceFetch === "object" && sink.traceFetch.propagate !== undefined ? { propagate: sink.traceFetch.propagate } : {}),
                record: (span) => {
                    this.recordSpan(span, sink, anchor.sampled);
                },
                scope,
                shardKey: this.runner.shardKey,
                userId: () => userId,
            },
            base,
        );
    }

    /**
     * Build `ctx.span` — the handle onto the **dispatch's own span**, and with it
     * the wide-event surface.
     *
     * `ctx.trace(...)` creates a *new* child span for a sub-operation; this
     * attaches to the one that already exists for the request. That is the
     * distinction between "time this thing" and "record a fact about this
     * request", and conflating them is why instrumentation usually degrades into
     * log spam: with nowhere to put a fact, people reach for `ctx.log.info`.
     *
     * Attributes accumulate across the whole dispatch and are folded into the
     * root span in `recordDispatchRootSpan` — the OTel-native form of a
     * wide event, needing no non-standard "canonical log line" convention on the
     * collector side.
     *
     * Keyed by `dispatchSpanKey` — trace id AND root span id — so two concurrent
     * dispatches forwarded under the same client trace accumulate separately.
     */
    protected makeDispatchSpan(anchor: TraceAnchor, sink?: TelemetrySink, scope: SensitiveScope = NO_SENSITIVE_SCOPE): SpanHandle {
        const spanKey = dispatchSpanKey(anchor);

        /**
         * The collector is LAZY on purpose. `buildCtx` builds `ctx.span` for every
         * dispatch, but most handlers never touch it — allocating a collector and a
         * Map entry per request for them would put pure waste on the hot path, and
         * would make `dispatchSpans.has(...)` useless as the "did this dispatch
         * record a wide event?" signal the root-span gate depends on.
         *
         * The sink IS registered eagerly (when there is one — with no sink there is
         * nothing to remember, and a dispatch that collects nothing should pay
         * nothing; this was a measured hot-path cost). It is captured here rather
         * than looked up at flush time because the dispatch `finally` that flushes
         * a batching sink has no ctx and so no way back to `config.observability`.
         */
        this.lastTelemetrySink = sink ?? this.lastTelemetrySink;

        if (sink !== undefined) {
            evictOldestEntry(this.dispatchSpans, MAX_TRACKED_DISPATCH_SPANS);
            this.dispatchSpans.set(spanKey, this.dispatchSpans.get(spanKey) ?? { sink });
        }

        const collector = (): SpanCollector => {
            evictOldestEntry(this.dispatchSpans, MAX_TRACKED_DISPATCH_SPANS);

            const entry = this.dispatchSpans.get(spanKey) ?? { sink };

            // Raw `recordException` stacktraces/messages in dev only — matches
            // `makeTracer`'s `captureRaw` posture for the wide event's collector.
            entry.collector ??= createSpanCollector(
                { ...(anchor.sampled === undefined ? {} : { sampled: anchor.sampled }), spanId: anchor.rootSpanId, traceId: anchor.traceId },
                isDevEnvironment(this.env),
                scope,
            );
            this.dispatchSpans.set(spanKey, entry);

            return entry.collector;
        };

        return {
            addEvent: (name, attributes) => {
                collector().handle.addEvent(name, attributes);
            },
            // Answerable without materializing a collector — the ids come from the
            // anchor, not from anything the handler recorded. Reading the dispatch's
            // trace id must not itself count as "this dispatch produced a wide event".
            spanContext: () => {
                // `sampled` rides along so anything that ANNOUNCES this dispatch
                // downstream from the ids alone — a hand-built `traceparent`, the
                // `@opentelemetry/api` bridge's `SpanContext` — carries the settled
                // verdict instead of claiming SAMPLED on a trace that was dropped.
                return { ...(anchor.sampled === undefined ? {} : { sampled: anchor.sampled }), spanId: anchor.rootSpanId, traceId: anchor.traceId };
            },
            addLink: (link) => {
                collector().handle.addLink(link);
            },
            recordEvaluation: (evaluation) => {
                collector().handle.recordEvaluation(evaluation);
            },
            recordException: (error) => {
                collector().handle.recordException(error);
            },
            setAttribute: (key, value) => {
                collector().handle.setAttribute(key, value);
            },
            setAttributes: (fields) => {
                collector().handle.setAttributes(fields);
            },
        };
    }

    /**
     * Build the `ctx.metrics` recorder for one dispatched function. Thin wiring
     * over {@link createMetrics}, which owns the instrument semantics.
     */
    protected makeMetrics(functionPath: string, sink?: TelemetrySink, scope: SensitiveScope = NO_SENSITIVE_SCOPE): ContextMetrics {
        return createMetrics({
            functionPath,
            record: (event) => {
                this.recordMetric(event, sink);
            },
            scope,
            shardKey: this.runner.shardKey,
        });
    }

    /**
     * Fold one measurement into the in-memory {@link metricSeries} readout and
     * hand it to the optional `sink.onMetric`. Best-effort like
     * {@link recordUserLog} and {@link recordSpan}: recording a measurement must
     * never break the handler that recorded it.
     *
     * The buffer folds rather than rings: a measurement's value is in its
     * aggregate over a window, which a bounded ring of raw samples can't represent
     * (it evicts the oldest samples, the ones a running total needs). So the
     * buffer keeps one running aggregate per series and resets on hibernation like
     * logs and spans — a "recent metrics on this instance" dev readout. Durable,
     * cross-instance aggregation is still the sink's job.
     */
    protected recordMetric(event: MetricEvent, sink?: TelemetrySink): void {
        // Stamp the exemplar: the measurement inherits the recording dispatch's
        // trace id (when it ran inside one), so a metric point can link to a trace.
        // Owned here, not by `createMetrics` — the shard is what knows the current
        // request's trace context.
        const exemplarTraceId = this.currentRequestTrace?.traceId;
        const stamped: MetricEvent = exemplarTraceId === undefined ? event : { ...event, traceId: exemplarTraceId };

        // Every target is best-effort: recording a measurement must never break the
        // handler that recorded it (a malformed event, a SQLite write failure, a
        // buggy sink). One swallow so the policy is stated once, not per target.
        const bestEffort = (run: () => void): void => {
            try {
                run();
            } catch {
                // Telemetry is best-effort — see above.
            }
        };

        // Live in-memory fold (the "recent on this instance" readout).
        bestEffort(() => {
            this.metricSeries.push(stamped);
        });

        // Durable per-minute rollups — OPT-IN (default off). Every measurement
        // otherwise pays a billed, rate-limited SQLite write on the request path,
        // competing with app data for the shard's write budget; the payoff is only
        // the Studio's 24h local trend chart. The live cross-instance path is
        // `sink.onMetric` below. Gated BEFORE touching `rawSql` so a disabled sink
        // allocates nothing and runs no SQL.
        const metricHistory = sink?.metricHistory;

        if (metricHistory !== undefined && metricHistory !== false) {
            // Use the RAW storage handle, NOT `this.sql`: the getter instruments
            // statements into the Query Insights leaderboard during a dispatch, and
            // these housekeeping writes would be misattributed to the user function
            // that recorded the metric (matching recordFunctionMetric et al., which
            // all write through the raw handle for the same reason).
            const rawSql = this.shardHost.sql as unknown as SqlExec;
            // Pass the tune object straight through: `recordMetricHistory` already
            // coalesces every field with `?? DEFAULT`, so stripping `undefined`
            // keys here bought nothing. `true` (no tuning) becomes `{}`.
            const historyOptions: MetricHistoryOptions = typeof metricHistory === "object" ? metricHistory : {};

            bestEffort(() => {
                recordMetricHistory(rawSql, stamped, exemplarTraceId, historyOptions);
            });
        }

        // Optional export sink (the durable, cross-instance path).
        if (sink?.onMetric) {
            bestEffort(() => sink.onMetric?.(stamped, { waitUntil: this.shardHost.waitUntil }));
        }
    }

    /** The decode + route body of {@link webSocketMessage}, split out so the trace wrapper stays a one-liner. */
    // eslint-disable-next-line sonarjs/cognitive-complexity -- the ordered admission gate every frame passes (lapse, size cap, route socket, parse, pending credential, server-only types, delivery mode) before the per-type handler; each gate can end the frame
    protected async handleWebSocketMessage(ws: ShardSocketLike, message: string | ArrayBuffer, deliveredAfterClose = false): Promise<void> {
        // Token-expiry: a socket whose credential lapsed is dropped before its
        // frame is processed, so the client reconnects and re-resolves identity.
        // This is the inbound-activity check; the load-bearing one is in
        // `refreshSubscriptions`, which drops an expired socket BEFORE pushing it
        // the user's live data (a passive subscriber sends no frames — its
        // keepalive pings auto-respond and never reach here — so inbound checks
        // alone would never fire for the common case).
        if (this.deliveryAuthorization && !this.deliveryRoleSupported()) {
            this.sendSubscriptionError(ws, "", "NOT_IMPLEMENTED", DELIVERY_MODE_UNSUPPORTED);
            return;
        }

        // Read once here and reused for the route check below.
        const inboundAttachment = this.readAttachment(ws);

        if (this.dropIfLapsed(ws, inboundAttachment)) {
            return;
        }

        // Frame-size cap BEFORE the decode+parse: without it the only bound on an
        // inbound frame is the platform's own per-message limit, so a client can
        // make the DO decode and `JSON.parse` a multi-megabyte body per frame.
        // Byte length for a binary frame, UTF-16 code units for a text one (see
        // the constant). An over-cap frame is refused, never truncated.
        const rawSize = typeof message === "string" ? message.length : message.byteLength;

        if (rawSize > MAX_WS_FRAME_UNITS) {
            if (inboundAttachment.authenticated === false) {
                this.refusePendingSocket(ws);

                return;
            }

            this.sendFrame(ws, JSON.stringify({ message: "frame too large", type: "error" }), "control");

            return;
        }

        const text = typeof message === "string" ? message : new TextDecoder().decode(message);

        // A `defineWebSocket` route socket carries typed messages, not
        // subscription envelopes: every frame is the route's wire-encoded message,
        // dispatched to its registered handler under the socket's verified
        // identity. Its route path was stamped on the attachment at upgrade, so a
        // hibernated socket that wakes here still resolves the handler.
        if (inboundAttachment.socketPath !== undefined) {
            // Refused once the close was delivered: its event is already queued, and teardown clears the identity the
            // handler would read. Frames delivered before the close are queued ahead of it and run first.
            if (!deliveredAfterClose) {
                await this.handleSocketRouteFrame(ws, inboundAttachment, text);
            }

            return;
        }

        let envelope: SubscriptionEnvelope;

        try {
            envelope = JSON.parse(text) as SubscriptionEnvelope;
        } catch {
            if (inboundAttachment.authenticated === false) {
                this.refusePendingSocket(ws);

                return;
            }

            this.sendFrame(ws, JSON.stringify({ message: "invalid envelope", type: "error" }), "control");

            return;
        }

        // An unauthenticated socket (see `isUpgradeAuthenticated`) may send only
        // `connect`, which is checked in its branch. Refusing every other frame here
        // means nothing is dispatched on a socket that has not proved its credential.
        if (inboundAttachment.authenticated === false && envelope.type !== "connect") {
            this.refusePendingSocket(ws);

            return;
        }

        // `live` is server-to-client only (see `deliverLiveLocal`). Refuse a client-sent one so a
        // peer cannot forge a live publish to other members of a topic.
        const clientFrameType: string = envelope.type;

        if (clientFrameType === "live") {
            this.sendFrame(ws, JSON.stringify({ message: "live frames are server-only", type: "error" }), "control");

            return;
        }

        // A pending socket's connect runs this cleanup only after its credential is verified (see the connect
        // branch): otherwise an unauthenticated peer could retire rooms for every socket on the shard.
        if (
            (envelope.type === "connect" && inboundAttachment.authenticated !== false) ||
            envelope.type === "whisper" ||
            envelope.type === "whisper_subscribe" ||
            envelope.type === "whisper_unsubscribe"
        ) {
            this.rejectRetainedRooms(ws);
        }

        if (
            this.deliveryAuthorization &&
            !(
                envelope.type === "connect" ||
                envelope.type === "unsubscribe" ||
                envelope.type === "shape_unsubscribe" ||
                envelope.type === "whisper_unsubscribe" ||
                (envelope.type === "subscribe" && typeof envelope.query?.functionPath === "string")
            )
        ) {
            this.sendSubscriptionError(ws, (envelope as { id?: string }).id ?? "", "NOT_IMPLEMENTED", DELIVERY_MODE_UNSUPPORTED);
            return;
        }

        if (envelope.type === "connect") {
            await this.handleConnectFrame(ws, envelope);

            return;
        }

        if (envelope.type === "subscribe" && envelope.query) {
            await this.handleSubscribeFrame(ws, envelope, envelope.query);

            return;
        }

        if (envelope.type === "shape_subscribe" && envelope.shape) {
            await this.handleShapeSubscribeFrame(ws, envelope, envelope.shape);

            return;
        }

        if (envelope.type === "shape_unsubscribe") {
            this.handleShapeUnsubscribeFrame(ws, envelope);

            return;
        }

        if (envelope.type === "stream" && envelope.query?.functionPath) {
            this.handleStreamFrame(ws, envelope, envelope.query, envelope.query.functionPath);

            return;
        }

        if (envelope.type === "whisper_subscribe" || envelope.type === "whisper_unsubscribe") {
            await this.handleWhisperMembershipFrame(ws, envelope);

            return;
        }

        if (envelope.type === "whisper") {
            await this.handleWhisperFrame(ws, envelope);

            return;
        }

        if (envelope.type === "unsubscribe") {
            this.handleUnsubscribeFrame(ws, envelope);
        }
    }

    /**
     * Cloudflare-specific fetch implementation — WebSocket upgrades and the RPC
     * routes. Injected into {@link ShardRunner} as the host-specific handler while
     * the engine is progressively extracted.
     */
    // eslint-disable-next-line sonarjs/cognitive-complexity -- the DO's central request router; the branching IS the route table, and splitting the request lifecycle across helpers would hurt readability more than the score costs
    protected async handleFetchCloudflare(request: Request): Promise<Response> {
        const url = new URL(request.url);

        // Learn the DO namespace binding the runtime routes through, so this DO can
        // address its siblings for the relay hub (plan 075 Phase 2). Only SOME
        // inbound requests carry it (the WS upgrade, a replica-routed RPC, and a
        // sibling DO's relay/replica POST — not the owner `/rpc` path), so it is
        // kept across requests once known rather than expected on each one.
        //
        // An EMPTY header is treated as "not supplied", not as a value. A sibling
        // POST stamps `shardBinding() ?? ""` (see `relay-hub.ts`), so a peer that
        // does not yet know its own binding sends the empty string — and `??`
        // alone would let that overwrite a binding this DO already knew, because
        // `headers.get` returns `""` rather than `null`. `siblingStub` then
        // resolves `env[""]` to nothing and the whole relay tier goes silently
        // dark until some later request happens to carry a real value.
        const suppliedBinding = request.headers.get("x-lunora-shard-binding");

        this.shardBinding = suppliedBinding === null || suppliedBinding === "" ? this.shardBinding : suppliedBinding;

        // The non-RPC routes (WS upgrade + the internal owner↔relay control channel)
        // are handled up front; everything past here is the shard-local RPC endpoint.
        const early = await this.routeNonRpc(url, request);

        if (early !== undefined) {
            return early;
        }

        if (url.pathname !== "/rpc" || request.method !== "POST") {
            return new Response("Not found", { status: 404 });
        }

        let payload: RpcRequest;

        try {
            payload = await request.json();
        } catch {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "invalid JSON body" } }, 400);
        }

        // A replica serves ONLY the reads the runtime explicitly routed to it,
        // and only once it has caught up far enough to answer them.
        if (this.replica !== undefined) {
            const refusal = await gateReplicaDispatch(this.replica, request, payload.functionPath);

            if (refusal !== undefined) {
                return refusal;
            }
        }

        const answered = this.preDispatchAnswer(request, payload);

        if (answered !== undefined) {
            return await answered;
        }

        // Stash the inbound D1 bookmark and identity headers for the
        // duration of the handler call so getters return the right
        // values. Cleared on exit so the next request starts fresh.
        const { dispatchAttribution, dispatchBookmark, dispatchCollectors, dispatchHeadroom, dispatchStartedAt, dispatchTrace } = this.beginDispatch(
            request,
            payload.functionPath,
        );

        this.recordSchedulerLag(request, payload.functionPath, dispatchStartedAt);

        // Outcome of the dispatch, for the synthetic root span recorded in the
        // `finally` below. A sentinel rather than a boolean so the `catch` can
        // hand the thrown value straight through to the span's error classifier.
        let dispatchError: { thrown: unknown } | undefined;
        // Whether that failure is the server's, read off the Response actually
        // sent (see the `catch`) — for the host invocation span's status.
        let dispatchServerFault = false;

        // The {@link ShardDO.inFlightClaims} claim this dispatch holds, if any.
        // Hoisted so the `finally` releases it — after the tail's dedup row.
        let heldClaim: InFlightClaim | undefined;

        // Hoisted for the `catch` in the same way and for the same reason: the
        // error path files a durable `__lunora_reqlog__` row (and a Logpush/SIEM
        // event with it) that reads the caller off `this`, after every await this
        // dispatch took — so without a re-pin a failed request is attributed to
        // whichever sibling's prologue ran last.
        //
        // Captured TWICE, deliberately, and this first one has to be here rather
        // than at the second site: the relation fan-out branch below awaits a
        // whole schema-aware child-table read before that site is reached, and a
        // throw from inside it would otherwise find nothing to restore. Taken
        // straight after `beginDispatch`, so it is exactly the prologue's own
        // values (`mutatorClass` included — still `undefined` here, which is the
        // truthful answer for a dispatch that has not been classified yet).
        //
        // The second capture, after the classification is stamped, is the one the
        // replay gate and the tail re-pin: it is the only one that carries a real
        // `currentMutatorClass`, so hoisting it in place of this would re-pin a
        // blank classification over the real one and break the in-transaction
        // watermark handshake.
        let dispatchScope: RequestScope = this.captureRequestScope();
        // Declared out here so the `finally` can release it: the dispatch's records
        // (root span, wide event, request log) are written after the handler returns.
        let sensitive: SensitiveScope | undefined;

        try {
            // Decoded once for the whole dispatch: the scrub scope and the handler both
            // read these, so a value the handler sees is the value the scope masks.
            const handlerArgs = decodeWire(payload.args ?? {}) as Record<string, unknown>;

            sensitive = this.openSensitiveScope(payload.functionPath, handlerArgs);

            // Reserved cross-shard relation read/count (reverse cross-backend
            // relations). Served BEFORE user dispatch and returned BARE (row
            // array / number) — never `{ result }`-wrapped — so the Query
            // Coordinator's `concat`/`sum` merge composes the per-shard
            // values. Runs under the forwarded identity stashed above; the
            // worker refuses this prefix on a single-shard envelope, so it's
            // only reachable through the authorizeFanOut-gated fan-out path.
            //
            // BARE but still WIRE-ENCODED, for the reason {@link adminResponse}
            // spells out: these rows come straight out of the row store, where
            // `decodeDocJson` has already restored a real `bigint` for a
            // `v.int64()` column and a real `ArrayBuffer` for `v.bytes()`.
            // Uncoded, the first makes `Response.json` throw
            // `TypeError: Do not know how to serialize a BigInt` (the whole
            // fan-out 500s) and the second flattens to `{}` — a silently emptied
            // column in the parent's `with:` result. The consumer half is
            // `decodeWire` in `@lunora/runtime`'s `cross-shard-relations`; both
            // codecs are the identity on pure-JSON payloads, so a relation with
            // no exotic columns is byte-identical to before.
            if (payload.functionPath.startsWith(RELATION_FUNCTION_PREFIX)) {
                const value = await this.runRelationFanoutRead(payload.functionPath, handlerArgs);

                // THIS dispatch's own by-value sink, never the shared field: a
                // fan-out read performs no `.global()` write, so the sink is
                // `undefined` and no bookmark is echoed — which is the honest
                // answer. Read off `this` instead, the header could only ever
                // carry a bookmark a sibling wrote during the await above, i.e. a
                // stranger's D1 write position reported as this caller's.
                return jsonResponse(encodeWire(value), 200, bookmarkHeaders(dispatchBookmark.value));
            }

            // Custom-mutator ordering: a watermarked push (`clientId` +
            // numeric `clientSeq`) on a registered mutator is classified against
            // `__client_watermark` BEFORE the handler runs, so out-of-order and
            // replayed pushes never reach the authoritative impl. Ordinary
            // mutations (and pushes without the headers) get `undefined` here and
            // ride the idempotency path below unchanged.
            const mutatorClass = this.isCustomMutator(payload.functionPath) ? this.classifyClientMutation() : undefined;

            // Stash it so the in-transaction bookkeeping (run from `handleRpc`'s
            // mutation transaction) advances the watermark for a `"next"` push in
            // the same commit as the writes.
            this.currentMutatorClass = mutatorClass;

            const watermarkShortCircuit = this.rejectNonNextMutation(payload.functionPath, mutatorClass, dispatchStartedAt, dispatchCollectors);

            if (watermarkShortCircuit !== undefined) {
                return watermarkShortCircuit;
            }

            // Mutation-replay dedup: if this `(identity, mutationId)` already
            // committed, return its cached result without re-running the
            // handler (so a client that replays an unacked write — same id —
            // sees exactly-once semantics). The id rides the
            // `x-lunora-mutation-id` header (stashed into `currentRequestMutationId`
            // above), the same source `persistIdempotentResult` reads when it
            // records the row after the handler commits.
            //
            // For a MUTATION the read and the `handleRpc` call run inside ONE
            // `ShardHost.runSerialized` span — the same single-writer gate
            // `ShardRunner.runInTransaction` composes with `transaction` — so two
            // concurrent dispatches carrying the same `mutationId` can't both
            // observe a cache miss and both run the handler. A mutation was
            // already going to hold that gate, so the widened span costs it
            // nothing.
            //
            // An action or query takes the SAME dedup read WITHOUT the gate. The
            // gate is `blockConcurrencyWhile`: it stalls every other dispatch on
            // the shard, and an action routinely awaits seconds of outbound I/O
            // it can never roll back. Gating one would let any caller freeze the
            // whole shard for that long — repeatedly, and for free — by attaching
            // an `x-lunora-mutation-id` header the runtime forwards verbatim for
            // every kind. See {@link isMutationFunction}. What an action gets
            // instead is {@link ShardDO.inFlightClaims}: the ungated branch
            // below claims the key before running and declines a second delivery
            // of a live key, without holding anything the rest of the shard
            // waits on.
            //
            // `(identity, mutationId)` is captured into a LOCAL scope here and
            // re-pinned onto the instance fields as the FIRST statement inside
            // the gated closure. The gate itself only delays entry — while THIS
            // dispatch waits its turn, another dispatch's prologue (a sibling
            // `fetch()`, same "concurrent fetches" characteristic the gate exists
            // to guard against) can run and overwrite these same shared fields
            // before this closure is admitted. `readIdempotentResult`, and the
            // write-side calls `handleRpc` makes via `commitMutationBookkeeping`
            // (persisting the result, advancing the client watermark), all read
            // them straight off `this`, so without the re-pin a dedup check (or
            // its commit) could silently run under ANOTHER dispatch's identity —
            // exactly the kind of corruption this fix exists to close, just moved
            // one field over. (`dispatchTrace`/`dispatchHeadroom` above capture
            // the same way, for the same reason, on the other side of `handleRpc`.)
            const requestScope = this.captureRequestScope();

            dispatchScope = requestScope;

            // Module evaluation is shared across dispatches, but the fields it
            // temporarily yields through are not. Prepare before entering the
            // shard-wide mutation gate; this remains after the synchronous
            // preDispatchAnswer above.
            const preparation = this.prepareFunction(payload.functionPath, "rpc");

            if (preparation !== undefined) {
                try {
                    await preparation;
                } finally {
                    this.restoreRequestScope(requestScope);
                }
            }

            // Decode the wire codec (`bytes`/`bigint`/typed-array/±Infinity
            // leaves) ONLY for the handler, so `validateArgs` sees real
            // `ArrayBuffer`/`bigint` values. `payload.args` stays in wire form for
            // the request log/metrics below (JSON-safe — a raw `bigint` there
            // would throw `JSON.stringify`).
            const invokeHandler = async (): Promise<unknown> =>
                // A registered `query` goes through the reactive cache when one
                // is configured; every other kind dispatches straight through. The
                // decoded args are what get keyed (`stableWireKey` handles the
                // `bigint`/bytes leaves), so two calls that differ only in wire
                // encoding still share an entry. `runCachedQuery` is a pass-through
                // when `reactiveCache` is undefined, but the cacheability lookup is
                // skipped in that case so a cache-less shard pays nothing.
                this.reactiveCache !== undefined && this.isCacheableQuery(payload.functionPath)
                    ? this.runCachedQuery(
                          payload.functionPath,
                          handlerArgs,
                          // The scope is threaded BY VALUE into the handler's ctx
                          // (see `handleRpc`), so this dispatch's reads stamp its
                          // own tracker even while a sibling is mid-await.
                          (scope) => this.handleRpc(payload.functionPath, handlerArgs, dispatchHeadroom, scope, dispatchBookmark, sensitive),
                          dispatchAttribution,
                      )
                    : this.handleRpc(payload.functionPath, handlerArgs, dispatchHeadroom, undefined, dispatchBookmark, sensitive);
            // Only the handler run takes the read gate: `prepareFunction` above may take the write gate, and a read
            // already holding the read gate would have to upgrade for it.
            const runHandler = this.isQueryFunction(payload.functionPath) ? async (): Promise<unknown> => this.runShared(invokeHandler) : invokeHandler;

            const dedupMutationId = requestScope.mutationId;

            const dedupedDispatch = async (cacheKey: string): Promise<DispatchOutcome> => {
                const cached = this.readIdempotentResult(cacheKey);

                return cached === undefined ? { kind: "ran", result: await runHandler() } : { cached, kind: "cached" };
            };

            let dispatchOutcome: DispatchOutcome;

            if (dedupMutationId === undefined) {
                dispatchOutcome = { kind: "ran", result: await runHandler() };
            } else if (this.isMutationFunction(payload.functionPath)) {
                dispatchOutcome = await this.shardHost.runSerialized(async () => {
                    this.restoreRequestScope(requestScope);

                    return await dedupedDispatch(dedupMutationId);
                });
            } else {
                // The UNGATED path: an action or query carrying an
                // `x-lunora-mutation-id`. The cache read, the claim and the
                // handler start are synchronous with no `await` between them, so
                // they are atomic against every sibling dispatch.
                const cached = this.readIdempotentResult(dedupMutationId);

                if (cached === undefined) {
                    const claim = this.inFlightClaims.claim(this.idempotencyNamespace(), dedupMutationId);

                    if (claim === "declined") {
                        // Returned, not thrown: an expected at-least-once
                        // re-delivery is not a failed call, so it must skip the
                        // `catch` (error metrics, an error reqlog row, the
                        // Issues view). Temporary by construction — a 409 is not
                        // 2xx, so every caller keeps the work and retries.
                        //
                        // Marked with a header only this path sets: the code
                        // alone is forgeable, since a handler-thrown error's
                        // code is echoed as-is (see shared/dispatch-claim.ts).
                        const declined = this.errorToResponse(
                            new LunoraError(
                                DISPATCH_IN_PROGRESS,
                                `A dispatch of "${payload.functionPath}" carrying this idempotency id is already running on this shard`,
                            ),
                        );

                        declined.headers.set(DISPATCH_DECLINED_HEADER, "1");

                        return declined;
                    }

                    heldClaim = claim;

                    dispatchOutcome = { kind: "ran", result: await runHandler() };
                } else {
                    dispatchOutcome = { cached, kind: "cached" };
                }
            }

            // Re-pin for the TAIL, for the same reason the gated closure re-pins
            // on the way in: the post-dispatch bookkeeping below (the dedup row
            // for a non-transactional dispatch, the client-watermark advance)
            // reads `currentRequest*` straight off `this`, and every await
            // since the prologue — the handler's own, and the gate's queueing
            // time — is a window for a sibling `fetch()`'s prologue to have
            // overwritten them. Without this the tail could commit under another
            // dispatch's identity.
            this.restoreRequestScope(requestScope);

            // AFTER the restore, which clears the field on purpose. The value
            // comes from THIS dispatch's own sink (see {@link DispatchBookmark}),
            // so a sibling that ran inside the handler's awaits cannot have
            // cleared or replaced it. A cached outcome never ran a handler, so
            // its sink is still `undefined` — the right answer: it performed no
            // `.global()` write to report.
            this.currentResponseBookmark = dispatchBookmark.value;

            if (dispatchOutcome.kind === "cached") {
                return this.respondFromIdempotencyCache(
                    payload.functionPath,
                    dispatchStartedAt,
                    mutatorClass,
                    dispatchOutcome.cached.value,
                    dispatchCollectors,
                );
            }

            const { result } = dispatchOutcome;

            this.recordPostDispatchBookkeeping(result, mutatorClass);

            // Custom-mutator watermark WRITE: advance the per-client high-water
            // mark to this sequence now that the authoritative writes committed.
            // No-op unless this dispatch was classified `"next"` above.
            //
            // NOT atomic with the handler: the handler's writes auto-commit per
            // statement, then `persistIdempotentResult` and this advance run as
            // two further separate writes. A crash after the handler commits but
            // before this advance leaves the watermark behind — the client's
            // unacked replay re-classifies as `"next"` (the read side treats a
            // missing/lower row as already-processed) and re-runs idempotently,
            // re-advancing. So the gap self-heals; it never drops or double-applies
            // the write. The advance helper below documents the same
            // replay-recovery contract for a failed watermark write.
            if (mutatorClass?.kind === "next") {
                this.advanceClientMutationWatermark();
            }

            const durationMs = Date.now() - dispatchStartedAt;

            // Record the handler's own latency (before the subscription
            // write-flush below) against the per-function counters, along
            // with any tables it full-scanned (causal attribution).
            this.functionMetrics.recordFunctionCall(
                payload.functionPath,
                durationMs,
                undefined,
                dispatchCollectors.scannedTables,
                dispatchCollectors.indexHits,
            );

            // Fold the per-statement SQL samples accumulated during dispatch into
            // the pending delta, then write it if this dispatch is due. Best-effort:
            // a failure (e.g. no sql handle in tests) must never fail the response.
            this.functionMetrics.foldStmtSamples(dispatchCollectors.stmtSamples);
            this.functionMetrics.maybeFlushMetrics();

            // Snapshot the written-table set BEFORE `flushChangedTables`
            // drains it — afterwards `pendingChangedTables` is `undefined`,
            // so the request log would record an empty write set.
            const tablesWritten = [...(this.pendingChangedTables ?? [])];

            this.recordRequestLog(payload.functionPath, payload.args ?? {}, durationMs, "ok", tablesWritten, dispatchTrace, dispatchAttribution);

            // Inspect the post-write size before responding. SQLite-in-DO
            // exposes `databaseSize` as a real getter; reading it is a
            // cheap stat call, not a full table scan.
            this.maybeWarnRootSize();

            // Snapshot the response before re-running subscriptions so the
            // bookmark captured by the handler is preserved verbatim. A custom
            // mutator echoes the applied `lastMutationId` so the client can drop
            // the pending optimistic overlay as soon as the ack lands (the poke
            // frame carries the same watermark for passive subscribers).
            // Encode the result to wire form exactly here (the fresh path). The
            // idempotency cache also stores the encoded form (see
            // `persistIdempotentResult`), so `respondFromIdempotencyCache` /
            // `buildDispatchResponse` never re-encode — no double-encoding.
            //
            // A MUTATION has already encoded this exact value inside its
            // transaction (`commitMutationBookkeeping`), so this pass is a pure
            // re-derivation that cannot fail: an unencodable return rolled back
            // and never reached here. An action/query encodes for the first time
            // here, which is fine — it committed nothing transactionally, and the
            // coded error names the value either way.
            const response = this.buildDispatchResponse(
                mutatorClass,
                this.isMutationFunction(payload.functionPath) ? encodeDispatchResult(result) : encodeReadResult(result),
            );

            await this.flushChangedTables();

            return response;
        } catch (error: unknown) {
            // Re-pin before anything below attributes the failure, exactly as the
            // ok path does before ITS `recordRequestLog`. `recordRequestLog` reads
            // `currentRequestIdentity` and `getCurrentUserId()` straight off
            // `this`, and the throw can come from any await in the dispatch — by
            // which point a sibling `fetch()`'s prologue may own those fields. The
            // row it writes is durable and ships to Logpush/SIEM, so a mis-pinned
            // one blames a principal that never made the call.
            this.restoreRequestScope(dispatchScope);

            this.metrics.errors += 1;
            dispatchError = { thrown: error };
            const durationMs = Date.now() - dispatchStartedAt;
            // A handler's own message can quote a `v.sensitive` argument it rejected;
            // the free-text sinks below (metrics, request log, dev log) get it scrubbed.
            const thrownText = error instanceof Error ? error.message : String(error);
            const message = sensitive?.text(thrownText) ?? thrownText;
            // Count only OCC conflicts as write contention — a unique-index
            // breach / onDelete-restrict / trigger-overflow also surfaces as a
            // 409 ConflictError but is a constraint failure, not contention, and
            // would mis-fire the write-contention advisor.
            const conflicted = error instanceof ConflictError && error.kind === "occ";

            // Do NOT record per-function metrics for an unregistered/`FUNCTION_NOT_FOUND`
            // dispatch: `functionPath` is caller-controlled and the runtime forwards it
            // without checking it against the registry, so recording here would let a
            // flood of random paths grow both the durable `__lunora_metrics` table and the
            // in-memory `functionStats` map without bound (the Map's "bounded by the app's
            // finite registered-function set" assumption only holds for real functions).
            // The request log + error buffer below still capture the failure, and both are
            // bounded (retention / fixed buffer).
            const code = (error as { code?: unknown } | null)?.code;

            if (code !== "FUNCTION_NOT_FOUND") {
                // Redact BEFORE either function-metrics sink sees it: `recordFunctionCall`
                // feeds this same string into both the durable `__lunora_metrics.last_error_message`
                // column and the in-memory `functionStats` cache served by
                // `__lunora_admin__:getFunctionStats`, so redacting once here — with the
                // same `standardRules` treatment and `captureRaw` dev escape hatch the
                // request-log sinks use — keeps every error-message sink consistent. The
                // RAW `message` still goes to `recordRequestLog` below (which redacts
                // internally, at the durable-row/Logpush boundary) and the in-memory
                // `this.logs` dev buffer, unaffected by this local redaction.
                const redactedErrorMessage = redactArgs(message, isDevEnvironment(this.env)) as string;

                this.functionMetrics.recordFunctionCall(
                    payload.functionPath,
                    durationMs,
                    redactedErrorMessage,
                    dispatchCollectors.scannedTables,
                    dispatchCollectors.indexHits,
                    conflicted,
                );
            }
            // Fold statement samples even on error paths — partial sampling
            // is better than losing the timing signal entirely. An errored dispatch
            // forces the write, so the delta lands with its error counted.
            this.functionMetrics.foldStmtSamples(dispatchCollectors.stmtSamples);
            this.functionMetrics.maybeFlushMetrics();
            const deferred = this.recordRequestLog(
                payload.functionPath,
                payload.args ?? {},
                durationMs,
                "error",
                [...(this.pendingChangedTables ?? [])],
                dispatchTrace,
                dispatchAttribution,
                message,
            );
            this.logs.push({
                functionPath: payload.functionPath,
                level: "error",
                message,
                timestamp: Date.now(),
                // The local, not the shared field: this runs after the handler's
                // awaits, where an interleaved dispatch may have re-set it.
                traceId: dispatchTrace.traceId,
            });

            // A fresh error row landed, but the failed dispatch's own writes (if
            // any) rolled back, so nothing else drives a refresh. Mark the reqlog
            // table changed and flush so the live `getLogs`/`getIssues`
            // admin-wildcard subscriptions re-run and surface the throw in real
            // time — the ok path flushes here too. Any rolled-back data tables
            // still in the pending set re-read committed state, so no stale push.
            // Not marked when the host refused the row and it was put back: there is
            // nothing new to show yet, and the retry that writes it refreshes then.
            if (!deferred) {
                this.recordChangedTable(REQUEST_LOG_TABLE);
            }

            await this.flushChangedTables();

            const errorResponse = this.errorToResponse(error);

            // Read off the Response actually sent, not re-derived from `error`:
            // `errorToResponse` is overridable, and the host span must agree with
            // what the caller saw.
            dispatchServerFault = errorResponse.status >= 500;

            // The body is redacted for the client; the worker that asked gets the
            // real error (stack included) for its `onRpc` sinks, and strips it.
            if (request.headers.get(WANT_ERROR_DETAIL_HEADER) === "1") {
                // `internal` is attached HERE and nowhere else: `describeError` also feeds
                // the log-event `error`, which the client-visible log surfaces would read.
                const internal = describeInternal(error);

                errorResponse.headers.set(ERROR_DETAIL_HEADER, encodeErrorDetail({ ...describeError(error), ...(internal === undefined ? {} : { internal }) }));
            }

            return errorResponse;
        } finally {
            // Guard hoisted to the call site so the common case — a handler that
            // produced no telemetry at all — is visibly a no-op here.
            const dispatchSpan = this.dispatchSpans.get(dispatchSpanKey(dispatchTrace));
            const rootSpan =
                this.spans.hasTrace(dispatchTrace.traceId) || hasRootSpanContent(dispatchSpan)
                    ? this.recordDispatchRootSpan(payload.functionPath, dispatchStartedAt, dispatchError, dispatchTrace, sensitive)
                    : undefined;

            // Outside that gate: a handler that threw before recording anything
            // is the most common server fault, and its invocation span must still
            // read as failed. The sink was registered eagerly by `makeDispatchSpan`.
            this.mirrorHostRootSpan(dispatchSpan?.sink, rootSpan, dispatchError, dispatchServerFault, sensitive);

            this.dispatchSpans.delete(dispatchSpanKey(dispatchTrace));

            // Invocation boundary for the shard, mirroring the worker's: a batching
            // sink is told to ship what this dispatch produced. Without it the DO's
            // spans and logs would sit in a buffer until the next dispatch happened
            // to fill it — arbitrarily late, or never on a quiet shard.
            if (dispatchSpan?.sink?.flush) {
                try {
                    dispatchSpan.sink.flush({ waitUntil: this.shardHost.waitUntil });
                } catch {
                    // Best-effort — a telemetry flush must never fail a served request.
                }
            }
            // Export boundary for a sampled-out trace: now that the dispatch has
            // settled we know whether it errored, so flush its held `ctx.trace`
            // spans (tail bias) or drop them. A no-op for sampled-in traces (their
            // spans already streamed live).
            this.flushSampledOutTrace(dispatchTrace, dispatchError !== undefined);
            this.traceSampling.delete(dispatchTrace.traceId);
            // Released LAST, after the tail has written the dedup row (or the
            // `catch` has decided there is none). A handler that threw leaves
            // neither, so the next delivery runs it — at-least-once.
            if (heldClaim !== undefined) {
                this.inFlightClaims.release(heldClaim);
            }

            // Every record this dispatch makes is written by now, except a span or
            // fetch a handler left open: the scope keeps the values until that
            // record is written (see `SensitiveScope.hold`).
            sensitive?.clear();
            this.endDispatch(dispatchCollectors);
        }
    }

    /**
     * Cloudflare-specific alarm implementation, injected into {@link ShardRunner}
     * as the host-specific handler while the engine is progressively extracted.
     */
    protected async handleAlarmCloudflare(): Promise<void> {
        // A replica runs the owner's class, so every background tier the schema
        // arms — external-source polling, TTL sweeps, global-shape polls — would
        // otherwise fire here too, against a COPY. The damage is not theoretical:
        // an external source resolves its tenant from `currentShardKey()`, which
        // on a replica is the replica's own name, so a full pull would match
        // nothing and diff every replicated row into a delete. Background work
        // belongs to the single writer; a follower only ever replays.
        if (this.replica !== undefined) {
            return;
        }

        // Captured before the first `await`, then passed by value everywhere below:
        // this handler is the alarm's own scope, so nothing has interleaved yet.
        // `undefined` when the alarm ran outside `withTriggerTrace` (a direct call
        // in a test), which simply leaves these log lines uncorrelated.
        const trace = this.currentTriggerTrace;

        // The pacing anchor for the re-arm breaker: every tier computes its next-due from a
        // time at or after this one, so a re-arm at or beyond the floor from here is floor-paced.
        const tickStartedAt = Date.now();

        this.globalPollArmedAt = undefined;

        let globalShapesRemaining: number;

        try {
            globalShapesRemaining = await this.pollGlobalShapes(trace);
        } catch (error) {
            // `pollGlobalShapes` already contains per-socket/per-shape failures;
            // this guards a catastrophic failure (e.g. `getWebSockets` throwing)
            // so the poll heartbeat re-arms and retries next tick instead of
            // dying permanently and silently dropping every global subscriber.
            this.recordShapeError("shape:poll", error, trace);
            globalShapesRemaining = 1;
        }

        // A contained tier failure re-arms at the fixed floor (a conservative
        // retry) rather than stranding its loop or spinning immediately.
        const pollTier = async (tag: string, run: () => Promise<number | undefined>): Promise<number | undefined> => {
            try {
                return await run();
            } catch (error) {
                this.recordShapeError(tag, error, trace);

                return Date.now() + ShardDO.GLOBAL_SHAPE_POLL_INTERVAL_MS;
            }
        };

        // External-source (`.source(...)`) ingest shares this alarm (plan 077). The
        // base hook returns `undefined` (dormant); the codegen subclass overrides
        // it to materialize each sourced table and report the earliest NEXT-DUE
        // timestamp across every non-manual source.
        const nextSourceDueAt = await pollTier("source:poll", async () => this.pollExternalSources(trace));

        // Declarative TTL expiry (`.ttl(...)`) shares this alarm too. The base hook
        // returns `undefined` (no TTL tables); the codegen subclass overrides
        // `ttlSweeps()` from the schema so the sweep pages + removes expired rows and
        // reports its next-due.
        const nextTtlDueAt = await pollTier("ttl:sweep", async () => this.pollTtlSweeps(trace));

        // Deferred-schedule custody shares this alarm too. Entries exist only
        // between a mutation's COMMIT and the scheduler accepting its job, so in
        // the steady state this reports `undefined` and arms nothing; when a
        // dispatch failed (or never ran) it is what stops the job being lost.
        const nextOutboxDueAt = await pollTier("scheduler:outbox", async () => this.pollScheduleOutbox(trace));

        // Drain the tables the ingest poll just wrote: a sourced table is local, so
        // its `defineShape` subscribers are poked through the standard
        // changed-table → `pokeShapeSubscribers` path (the same one a mutation
        // uses), NOT the global-shape poke path. Without this, materialized rows land
        // in SQLite but live subscribers never see the incremental update. A no-op
        // when nothing was queued (non-sourced DOs, or a steady-state tick).
        await this.flushChangedTables();

        const nextAlarmAt = ShardDO.nextPollAlarmTarget(globalShapesRemaining, nextSourceDueAt, nextTtlDueAt, nextOutboxDueAt, Date.now());

        // The runaway breaker (see alarm-rearm-breaker.ts). A pending outbox entry is
        // exempt: it is a user job the scheduler has not accepted, and refusing its
        // re-arm would strand that job until some unrelated trigger.
        if (nextAlarmAt !== undefined) {
            await (this.admitAlarmRearm(nextAlarmAt, tickStartedAt, nextOutboxDueAt !== undefined)
                ? this.scheduleGlobalPoll(nextAlarmAt)
                : this.armRecoveryWake());
        }
    }

    /**
     * Snapshot the per-request identity/replay fields into a {@link RequestScope}.
     * Paired with {@link ShardDO.restoreRequestScope}; see that type's docstring
     * for why the dispatch path needs it.
     */
    protected captureRequestScope(): RequestScope {
        return {
            baselineSeq: this.currentRequestBaselineSeq,
            bookmark: this.currentRequestBookmark,
            clientId: this.currentRequestClientId,
            clientSeq: this.currentRequestClientSeq,
            deliveryPermit: this.currentDeliveryPermit,
            identity: this.currentRequestIdentity,
            ip: this.currentRequestIp,
            mutationId: this.currentRequestMutationId,
            mutatorClass: this.currentMutatorClass,
            origin: this.currentRequestOrigin,
            sampleErrors: this.currentRequestSampleErrors,
            system: this.currentRequestSystem,
            trace: this.currentRequestTrace,
            traceparent: this.currentRequestTraceparent,
            userId: this.currentRequestUserId,
        };
    }

    /**
     * Re-pin a {@link RequestScope} captured by {@link ShardDO.captureRequestScope}.
     *
     * Also clears the OUTBOUND bookmark, which is produced rather than captured:
     * whatever sits in the field on the way in belongs to whichever dispatch ran
     * during the wait, and echoing it would report a stranger's D1 write position
     * as this request's. The dispatch path re-pins its own afterwards.
     */
    protected restoreRequestScope(scope: RequestScope): void {
        this.currentRequestBaselineSeq = scope.baselineSeq;
        this.currentRequestBookmark = scope.bookmark;
        this.currentResponseBookmark = undefined;
        this.currentRequestClientId = scope.clientId;
        this.currentRequestClientSeq = scope.clientSeq;
        this.currentDeliveryPermit = scope.deliveryPermit;
        this.currentRequestIdentity = scope.identity;
        this.currentRequestIp = scope.ip;
        this.currentRequestOrigin = scope.origin;
        this.currentRequestMutationId = scope.mutationId;
        this.currentMutatorClass = scope.mutatorClass;
        this.currentRequestSampleErrors = scope.sampleErrors;
        this.currentRequestSystem = scope.system;
        this.currentRequestTrace = scope.trace;
        this.currentRequestTraceparent = scope.traceparent;
        this.currentRequestUserId = scope.userId;
    }

    /**
     * Write the buffered successful rows so a read of `__lunora_reqlog__` is never
     * stale: every reader of the table calls this first, as `flushUnwrittenMetrics`
     * does for the metric tables. Like every success write it does not mark the
     * table changed; other live views catch up on the next write-flush.
     */
    protected flushRequestLog(): void {
        const config = this.requestLogConfig();

        this.writePendingRequestLog(config.retention);
    }

    /** The `connect` control frame: verify a pending socket, send its identity, and fire `onConnect` once. */
    // eslint-disable-next-line sonarjs/cognitive-complexity -- the `connect` handshake: pending-credential check, identity frame, then the persisted-once `onConnect`; the steps share one attachment copy and must stay in order
    private async handleConnectFrame(ws: ShardSocketLike, envelope: SubscriptionEnvelope): Promise<void> {
        // One-shot control frame the client sends right after the socket
        // opens: record its connection `context` on the attachment (so it
        // survives hibernation and can be replayed at close) and fire the
        // `onConnect` lifecycle hooks under the socket's verified identity.
        let attachment = this.readAttachmentCopy(ws);

        // Verified before `identity` is sent, so a refused socket learns nothing
        // about who it is. Only an unauthenticated socket reaches this check.
        if (attachment.authenticated === false) {
            // A connect past the deadline closes with the deadline reason, not the refusal: the sweep
            // would have closed this socket, and the client reads only the reason to tell them apart.
            if (attachment.pendingSince !== undefined && attachment.pendingSince + PENDING_CONNECT_DEADLINE_MS <= Date.now()) {
                this.dropLiveSocket(attachment.connectionId);

                // A half-closed peer can make close throw; that must not escape as a socket error.
                try {
                    ws.close?.(4003, "connect deadline");
                } catch {
                    /* socket already gone */
                }

                return;
            }

            const expectedBearer = ((this.env ?? {}) as { LUNORA_WS_BEARER?: string }).LUNORA_WS_BEARER;

            if (expectedBearer === undefined || typeof envelope.token !== "string" || !constantTimeEqual(envelope.token, expectedBearer)) {
                this.refusePendingSocket(ws);

                return;
            }

            this.rejectRetainedRooms(ws);
            attachment.authenticated = true;
            delete attachment.pendingSince;

            // Persisted before the relay announce and the identity frame below: a subscribe
            // handled during the announce await reads the stored flag, not this local copy.
            try {
                (ws as HibernatableWebSocket).serializeAttachment?.(attachment);
            } catch {
                this.refusePendingSocket(ws);

                return;
            }
        }

        // Tell the client which user this socket was authenticated as, and
        // "nobody" as an explicit `null`. A cookie-session client holds no
        // token, so this answer is the only way it can tell a sign-out or a
        // different user's sign-in from the session it already shows. Sent
        // on every `connect`, including a re-sent one: the answer is the
        // socket's, and repeating it costs one small frame.

        // Relay tier: a relay announces itself before the identity frame. The client names this
        // socket in a live subscribe as soon as it has the connection id, and the owner can only
        // forward that grant to a relay it already knows. A no-op on an owner.
        //
        // A failed attach leaves the relay unannounced, so the socket is still served; the next shape subscribe or whisper join retries it.
        await this.relay?.announce();

        // A socket that closed meanwhile has had its attachment torn down: there is no identity to
        // send and no connect to run, and `webSocketClose` already ran the hooks it owes.
        if (this.closingSockets.has(ws)) {
            return;
        }

        // Re-read after the await: a subscribe handled meanwhile persisted its entry, and the
        // whole-attachment write below would otherwise put the copy from before it back.
        attachment = this.readAttachmentCopy(ws);

        // The connection id rides here so the client can name this socket in a live
        // subscribe (`POST` to the stream's control route); the frame goes only to this socket.
        // `whisperAck` advertises that every live join is answered with `whisper_subscribed`, so a
        // client can hold a live grant until its join is acknowledged. An older shard omits it.
        // `revalidateMs` is the window a client re-auths the socket within to keep it open; a relative
        // duration, so the client's clock never has to agree with this one.
        this.sendFrame(
            ws,
            JSON.stringify({
                claims: claimsFingerprint(attachment.userId, attachment.identity),
                connectionId: attachment.connectionId,
                ...(attachment.revalidateAt === undefined ? {} : { revalidateMs: SOCKET_REVALIDATE_MS }),
                // eslint-disable-next-line unicorn/no-null -- `null` is the wire's "no user" value
                subject: attachment.userId ?? null,
                type: "identity",
                whisperAck: true,
            }),
            "control",
        );

        // Idempotent: a socket announces `connect` exactly once. A re-sent
        // (or duplicate) frame must not re-fire `onConnect`, or it would
        // out-number the single `onDisconnect` at close.
        if (attachment.connected === true) {
            return;
        }

        if (envelope.context !== undefined) {
            attachment.context = envelope.context;
        }

        // Record the client's stable id so shape pokes to this socket can
        // echo its `__client_watermark` as `lastMutationId` (overlay-drop).
        if (envelope.clientId !== undefined) {
            attachment.clientId = envelope.clientId;
        }

        // Resolve the announced capabilities to the decisions they gate,
        // rather than persisting the raw tokens. `caps` is client-supplied
        // and otherwise unbounded — the sibling attachment arrays (`subs`,
        // `whispers`) are both explicitly capped for exactly that reason,
        // and an over-large one here would either starve `subs` or make
        // `serializeAttachment` throw, dropping the whole attachment. A
        // fixed set of booleans is bounded by construction, and nothing
        // reads an unrecognised token back: the server can only act on ones
        // it understands, so keeping them would store input with no reader.
        if (Array.isArray(envelope.caps)) {
            attachment.pageDeltas = envelope.caps.includes(PAGE_DELTA_CAPABILITY);
            attachment.refreshBatch = envelope.caps.includes(REFRESH_BATCH_CAPABILITY);
        }

        attachment.connected = true;

        // `connected` lives on the SAME object the `try` below persists —
        // if `context` is what made it too large and the whole attachment
        // fails to serialize, `connected` doesn't survive either, even
        // though only `context` was ever documented as at-risk. A resent
        // `connect` (the `identity` reply above is no ack — an older server
        // sends none — so a client may legitimately retry after a
        // timeout) would then re-enter this
        // branch and re-fire `onConnect` — `webSocketClose` still only fires
        // `onDisconnect` once, breaking the symmetry the `connected === true`
        // check above exists to guarantee.
        //
        // Retry once with `context` omitted so `connected`/`clientId`/
        // `pageDeltas` still persist even when `context` alone is what
        // doesn't fit. Only if THAT also fails is nothing here persistable;
        // in that case, don't fire `onConnect` at all — an unpersisted
        // `connected` flag means the next `deserializeAttachment` read sees
        // `connected: false`, so a resent `connect` frame correctly re-enters
        // this branch and retries, rather than silently never firing again.
        let persisted = true;

        try {
            this.writeAttachment(ws, attachment);
        } catch {
            const withoutContext: SocketAttachment = { ...attachment };

            delete withoutContext.context;

            try {
                this.writeAttachment(ws, withoutContext);
            } catch {
                // Neither attempt persisted. Roll back the in-memory flip so
                // this local `attachment` object agrees with what's actually
                // in storage — the same defensive move `subscribe`/
                // `unsubscribe` above make on their own serialize failure.
                attachment.connected = false;
                persisted = false;
            }
        }

        // The in-memory `attachment` still carries `context` regardless of
        // which serialize attempt (if any) succeeded, so a persisted-retry
        // still fires the hook with the caller's supplied context THIS turn
        // — it just won't survive to `onDisconnect` at close.
        if (persisted) {
            await this.dispatchLifecycle("connect", this.lifecycleInfo(attachment));
        }
    }

    /** A live-query `subscribe` frame: gate it, register it on the socket, and seed it. */
    private async handleSubscribeFrame(ws: ShardSocketLike, envelope: SubscriptionEnvelope, requested: SubscriptionQuery): Promise<void> {
        const { functionPath } = requested;
        const isAdmin = functionPath?.startsWith(ADMIN_FUNCTION_PREFIX) === true;

        // A table-only subscribe (no function path) is fed raw table deltas that no claim scopes, and nothing can
        // seed or reset its rows when the socket's claims change. Refused as soon as the socket's claims are
        // known, before anything is stored or sent; a socket with none (anonymous) has nothing to leak.
        if (!functionPath && socketHasClaims(this.readAttachment(ws))) {
            this.sendSubscriptionError(
                ws,
                envelope.id,
                "SUBSCRIPTION_FUNCTION_REQUIRED",
                "a subscription on an authenticated socket must name a function (functionPath)",
            );

            return;
        }

        // Admin introspection subscriptions read shard internals (raw rows,
        // metrics, logs), so they are gated by the same `LUNORA_ADMIN_TOKEN`
        // as the HTTP admin RPCs — recorded on the socket at upgrade and
        // re-derived from `env` here, so a rotation revokes the socket rather
        // than only the HTTP plane. A socket that only cleared the
        // user-subscription gate must never be able to read admin data by
        // naming a reserved functionPath.
        if (isAdmin && !(await this.attachmentAdminAuthorized(this.readAttachment(ws)))) {
            this.sendFrame(ws, JSON.stringify({ id: envelope.id, message: "admin subscription requires admin authorization", type: "error" }), "control");

            return;
        }

        // Decode the wire-encoded subscription args ONCE, at the entry point —
        // BEFORE the attachment store and the seed — so every downstream
        // consumer (re-execution on poke, `reactiveCacheKey`, RLS predicate
        // eval) sees REAL values (`bigint`/`Date`/bytes), and the
        // structured-clone attachment carries them through hibernation.
        // `decodeWire` is identity for pure-JSON args (legacy frames included).
        let query: SubscriptionQuery;

        try {
            query = requested.args === undefined ? requested : { ...requested, args: decodeWire(requested.args) as Record<string, unknown> };
        } catch {
            // A malformed tagged payload (over-long bigint, over-deep nesting)
            // must not throw out of `webSocketMessage` — surface a structured
            // error frame instead, mirroring the persist-failure path.
            this.sendFrame(
                ws,
                JSON.stringify({
                    code: "BAD_SUBSCRIPTION_ARGS",
                    error: { code: "BAD_SUBSCRIPTION_ARGS", message: "subscription args failed wire decoding" },
                    id: envelope.id,
                    type: "error",
                }),
                "control",
            );

            return;
        }

        // A cursor is honoured only under the claims it was read under; otherwise this is a first subscribe.
        {
            const { sinceClaims, ...held } = query;

            query = held;

            if (held.sinceSeq !== undefined && !this.resumesUnderCurrentClaims(ws, sinceClaims, held.functionPath)) {
                query = { ...held, sinceEpoch: undefined, sinceSeq: undefined };
            }
        }

        const preparation = functionPath === undefined || isAdmin ? undefined : this.prepareForLiveQueryGate(functionPath);

        if (preparation === undefined) {
            // This subscribe is the newest for its id, so one still waiting on a load must not register over it.
            this.loadingSubscribes.get(ws)?.delete(envelope.id);
        } else if (!(await this.subscribeOutlivedLoad(ws, envelope.id, preparation))) {
            return;
        }

        const registered = this.readAttachment(ws).subs;
        const isRetry = Object.hasOwn(registered, envelope.id) && isSameSubscription(registered[envelope.id], query);
        const status = this.subscribe(ws, envelope.id, query);

        if (status !== "ok") {
            // The `paid` refusal mirrors the origin's batch gate (`BAD_REQUEST`):
            // a paid query is one payment for one call, which a live
            // subscription (seed + every poke) cannot be.
            const { code, message: errorMessage } = {
                paid: { code: "BAD_REQUEST", message: paidSocketRefusal(String(functionPath), "subscribed") },
                per_dispatch: { code: "BAD_REQUEST", message: perDispatchSubscriptionRefusal(String(functionPath)) },
                serialize_failed: {
                    code: "SUBSCRIPTION_PERSIST_FAILED",
                    message: subscriptionRefusal("size", ShardDO.MAX_SUBSCRIPTIONS_PER_SOCKET, ShardDO.MAX_ATTACHMENT_BYTES),
                },
                too_many: {
                    code: "TOO_MANY_SUBSCRIPTIONS",
                    message: subscriptionRefusal("count", ShardDO.MAX_SUBSCRIPTIONS_PER_SOCKET, ShardDO.MAX_ATTACHMENT_BYTES),
                },
            }[status];

            this.sendFrame(ws, JSON.stringify({ code, error: { code, message: errorMessage }, id: envelope.id, type: "error" }), "control");

            return;
        }

        this.sendFrame(ws, JSON.stringify({ id: envelope.id, type: "ack" }), "control");

        // Seed the subscriber with the query's current result so the first
        // value arrives over the same channel as later updates. When the
        // subclass doesn't support re-execution (base default), this is a
        // no-op and the subscriber relies on its initial HTTP query.
        if (functionPath) {
            await this.seedSubscriptionGuarded(ws, envelope.id, query, functionPath, isAdmin, isRetry);
        }
    }

    /** A `shape_subscribe` frame: decode its args and hand it to {@link ShardDO.handleShapeSubscribe}. */
    private async handleShapeSubscribeFrame(
        ws: ShardSocketLike,
        envelope: SubscriptionEnvelope,
        shape: NonNullable<SubscriptionEnvelope["shape"]>,
    ): Promise<void> {
        // Decode-at-entry, mirroring the `subscribe` branch above: the stored
        // descriptor and every `resolveShape` see real values.
        let shapeArgs: Record<string, unknown> | undefined;

        try {
            shapeArgs = shape.args === undefined ? undefined : (decodeWire(shape.args) as Record<string, unknown>);
        } catch {
            this.sendSubscriptionError(ws, envelope.id, "BAD_SUBSCRIPTION_ARGS", "shape args failed wire decoding");

            return;
        }

        await this.handleShapeSubscribe(ws, envelope.id, {
            args: shapeArgs,
            name: shape.name,
            // As for a query: a checkpoint is honoured only under the claims it was read under.
            ...(envelope.sinceCheckpoint === undefined || this.resumesUnderCurrentClaims(ws, envelope.sinceClaims, shape.name)
                ? { sinceEpoch: envelope.sinceEpoch, sinceSeq: envelope.sinceCheckpoint }
                : {}),
        });
    }

    /** A `shape_unsubscribe` frame. */
    private handleShapeUnsubscribeFrame(ws: ShardSocketLike, envelope: SubscriptionEnvelope): void {
        this.shapeUnsubscribe(ws, envelope.id);
        this.sendFrame(ws, JSON.stringify({ id: envelope.id, type: "ack" }), "control");
    }

    /** A `stream` frame: refuse admin and paid functions, decode the args, and start the stream without awaiting it. */
    private handleStreamFrame(ws: ShardSocketLike, envelope: SubscriptionEnvelope, query: SubscriptionQuery, functionPath: string): void {
        // Streams are public-only: there is no admin-streaming surface, so
        // anything matching the admin prefix is rejected up front rather
        // than allowed to slip through executeStream().
        if (functionPath.startsWith(ADMIN_FUNCTION_PREFIX)) {
            this.sendFrame(ws, JSON.stringify({ id: envelope.id, message: "streams must be public", type: "error" }), "control");

            return;
        }

        // `.x402({ price }).stream(...)` carries the price tag into
        // `LUNORA_FUNCTIONS` like any other paid procedure, but this frame
        // never crosses the origin's paywall — so a paid stream served here
        // is served free. Refuse it the same way `subscribe` refuses a paid
        // live query.
        if (this.isPaidFunction(functionPath)) {
            this.sendSubscriptionError(ws, envelope.id, "BAD_REQUEST", paidSocketRefusal(functionPath, "streamed"));

            return;
        }

        // Decode the wire-encoded stream args (bigint/bytes survive the WS hop)
        // before handing them to the stream handler — mirrors the `/rpc` path,
        // and the `subscribe` / `shape_subscribe` branches above.
        //
        // Decoded into a local FIRST, not inline in the call below. `decodeWire`
        // throws a `RangeError` on an over-long bigint or past its 64-level
        // nesting cap, and inline it threw during ARGUMENT EVALUATION — before
        // `handleStream` had returned a promise, so the trailing `.catch()`
        // could not see it. Neither `handleWebSocketMessage` nor
        // `webSocketMessage` wraps this, so under the hibernation API one
        // malformed frame killed the whole socket instead of failing one stream.
        let streamArgs: Record<string, unknown>;

        try {
            streamArgs = decodeWire(query.args ?? {}) as Record<string, unknown>;
        } catch {
            this.sendFrame(
                ws,
                JSON.stringify({
                    error: { code: "BAD_SUBSCRIPTION_ARGS", message: "stream args failed wire decoding" },
                    id: envelope.id,
                    type: "error",
                }),
                "control",
            );

            return;
        }

        // Fire-and-forget: handleStream owns its own error reporting (it
        // sends `type:"error"` frames to the socket). The trailing no-op
        // catch only guards the rare pre-try throw path (e.g. ws.send on a
        // socket the runtime already tore down) so a dead socket can't
        // surface as an unhandled rejection.
        this.handleStream(
            ws,
            envelope.id,
            functionPath,
            streamArgs,
            // Client input: a non-integer or negative watermark would seed
            // `delivered` past real chunks and silently truncate the stream,
            // so it is normalised here rather than trusted.
            Number.isInteger(envelope.sinceChunk) && (envelope.sinceChunk as number) > 0 ? (envelope.sinceChunk as number) : 0,
            // Same trust boundary for the resume generation: only a positive
            // integer counts; anything else behaves like an older client
            // that never sent one.
            Number.isInteger(envelope.generation) && (envelope.generation as number) > 0 ? (envelope.generation as number) : undefined,
        ).catch(() => {
            /* socket already gone; nothing to report */
        });
    }

    /** A `whisper_subscribe` / `whisper_unsubscribe` frame: join or leave a topic, running a room's `onJoin` / `onLeave`. */
    // eslint-disable-next-line sonarjs/cognitive-complexity -- join/leave admission is an ordered gate (route topic, authorizer, closing socket, room-join budget, membership change, ack, room dispatch); each step can end the frame
    private async handleWhisperMembershipFrame(ws: ShardSocketLike, envelope: SubscriptionEnvelope): Promise<void> {
        const { topic } = envelope;

        // A `defineWebSocket` route's reserved topic is never joinable by a
        // client: route membership is established only at upgrade, so a
        // foreign socket can neither read nor inject on a route channel.
        if (typeof topic === "string" && topic.startsWith(SOCKET_TOPIC_PREFIX)) {
            return;
        }

        if (typeof topic === "string" && topic.length > 0) {
            const join = envelope.type === "whisper_subscribe";

            // Only a JOIN is authorized. Leaving a topic is always permitted —
            // an app that revokes access mid-session must not also strand the
            // client subscribed to something it can no longer leave.
            if (join && !(await this.authorizeWhisper(ws, topic, "subscribe"))) {
                this.acknowledgeLiveJoin(ws, topic);

                return;
            }

            // A room join runs the room's mutation, so it takes the same admission as
            // a room message; otherwise a join loop is an unbounded write stream. A
            // leave is not throttled: it only runs `onLeave` for a membership a
            // (throttled) join created, so it cannot be used to flood, and a throttled
            // socket must still be able to leave.
            // A socket whose close is in flight changes no membership: the close tears it down.
            if (this.closingSockets.has(ws)) {
                return;
            }

            if (join && this.roomHandlerPath(topic) !== undefined && !this.allowRoomJoin(ws)) {
                return;
            }

            // Only a real membership change fires the room handler: a duplicate
            // join, a join refused at the topic cap, or a leave of a topic the
            // socket never held must not run `onJoin` / `onLeave`.
            if (!this.setWhisperMembership(ws, topic, join)) {
                if (join) {
                    this.acknowledgeLiveJoin(ws, topic);
                }

                return;
            }

            const joinEpoch = join ? this.membershipEpoch(ws, topic) : undefined;

            // The ack follows the membership decision and precedes the room dispatch and the relay
            // announce. It is not sent from a `finally`: an error from unrelated work must not be
            // answered as a processed join.
            if (join) {
                this.acknowledgeLiveJoin(ws, topic);
            }

            // A `defineRoom` topic ALSO dispatches the room's server handler:
            // `onJoin` after the authorized join is recorded, `onLeave` on
            // every unsubscribe (never authorization-gated). An ordinary
            // whisper topic resolves to no room and dispatches nothing. The
            // dispatch is queued on this socket before any await, so a later
            // leave cannot run its `onLeave` ahead of this `onJoin`.
            const admitted = await this.dispatchSettlingJoin(ws, topic, join, joinEpoch);

            // A join whose `onJoin` rejected was already undone in the queued handler,
            // so the socket holds no membership and gets no relayed frames for it.
            if (join && !admitted) {
                return;
            }

            // Relay tier (plan 075 Phase 2): once a relay holds a subscriber, it
            // announces itself so the owner forwards whisper frames to it. The connect-time
            // announce already covers grant routing; this one retries a failed attach.
            if (join) {
                await this.relay?.announce();
            }
        }
    }

    /** A `whisper` frame: relay it to the topic, or dispatch a room's `onMessage`. */
    private async handleWhisperFrame(ws: ShardSocketLike, envelope: SubscriptionEnvelope): Promise<void> {
        // A route channel is not reachable through a whisper frame: a route's
        // messages arrive only on its dedicated socket. Dropping the raw relay
        // keeps a foreign socket from injecting into a route.
        if (typeof envelope.topic === "string" && envelope.topic.startsWith(SOCKET_TOPIC_PREFIX)) {
            return;
        }

        if (typeof envelope.topic === "string" && envelope.topic.length > 0 && (await this.authorizeWhisper(ws, envelope.topic, "send"))) {
            // The authorizer's await can outlast the sender's credential or window; the frame carries its user id.
            if (this.dropIfLapsed(ws)) {
                return;
            }

            // A room topic is handled server-side rather than blindly relayed:
            // the shard decodes the client's typed message, dispatches the
            // room's `onMessage` (which decides what, if anything, members
            // see via `socket.broadcast`), and does NOT relay the raw frame.
            // An ordinary whisper topic keeps the direct peer relay.
            // Reuse the whisper rate bucket: a room's fan-out is the same
            // O(members) cost a whisper is, so it gets the same admission. The
            // client wire-encoded `data`; decode it back to real values
            // (`bigint`/`Date`/bytes) before it reaches the handler, mirroring
            // the `subscribe`/`stream` branches.
            if (this.roomHandlerPath(envelope.topic) === undefined) {
                await this.broadcastWhisper(ws, envelope.topic, envelope.data);
            } else if (
                !this.closingSockets.has(ws) &&
                this.isWhisperMember(ws, envelope.topic) &&
                this.allowWhisper(ws) &&
                this.fitsWhisperCap(envelope.data)
            ) {
                // The same 4 KiB cap an ordinary whisper carries: a room message is
                // decoded, validated and run as a write, so it must not be unbounded.
                // The membership epoch at receive travels with the message: if the socket
                // leaves and rejoins before this runs, the message was sent under the old membership.
                await this.dispatchRoomEvent(ws, envelope.topic, "message", envelope.data, this.membershipEpoch(ws, envelope.topic));
            }
        }
    }

    /** An `unsubscribe` frame: cancel a stream with that id, if any, and drop the subscription. */
    private handleUnsubscribeFrame(ws: ShardSocketLike, envelope: SubscriptionEnvelope): void {
        // Stream cancel: abort the in-flight iterator (if any) before
        // touching the subscription registry. unsubscribe() on a non-sub
        // id is a no-op, so this stays safe even when id namespaces overlap.
        const cancellers = this.streamCancellers.get(ws);
        const controller = cancellers?.get(envelope.id);

        if (controller) {
            controller.abort();
            cancellers?.delete(envelope.id);
        }

        // A subscribe still waiting on its function's load must not register after this.
        this.loadingSubscribes.get(ws)?.delete(envelope.id);
        this.unsubscribe(ws, envelope.id);
        this.sendFrame(ws, JSON.stringify({ id: envelope.id, type: "ack" }), "control");
    }

    /**
     * Load `functionPath`'s module before a live-query gate reads its registry entry: a lazy
     * registry's stub carries no `perDispatch` until then, so the gate would wave a cold per-dispatch
     * query through and run it once. A failed load is left to the run that follows, which reports it.
     *
     * The per-request fields are left alone: a socket path pins its identity around each run it
     * makes, so it holds no scope here, and putting a snapshot back after the wait would overwrite
     * those of a dispatch that ran meanwhile.
     */
    //
    // `undefined` when there is nothing to wait for (a warm function, or an admin path, which has no
    // module): the gate then stays synchronous, as a warm `prepareFunction` promises.
    private prepareForLiveQueryGate(functionPath: string): Promise<void> | undefined {
        if (functionPath.startsWith(ADMIN_FUNCTION_PREFIX)) {
            return undefined;
        }

        try {
            return this.prepareFunction(functionPath, "subscription")?.catch(() => undefined);
        } catch {
            // Reported by the run that follows: see above.
            return undefined;
        }
    }

    /**
     * Wait out a subscribe's function load, answering whether the subscribe may still register: an
     * unsubscribe for the same id, or the socket closing, during the wait makes it moot.
     */
    private async subscribeOutlivedLoad(ws: ShardSocketLike, subId: string, preparation: Promise<void>): Promise<boolean> {
        const token = Symbol(subId);
        const loading = this.loadingSubscribes.get(ws) ?? new Map<string, symbol>();

        loading.set(subId, token);
        this.loadingSubscribes.set(ws, loading);

        await preparation;

        // An unsubscribe deletes the entry; a newer subscribe for the same id replaces it.
        const stillWanted = loading.get(subId) === token;

        if (stillWanted) {
            loading.delete(subId);
        }

        return stillWanted && !this.closingSockets.has(ws);
    }

    /** The identity of `subId`'s current registration on `ws`, minted for one restored from hibernation. */
    private subscriptionRegistration(ws: ShardSocketLike, subId: string): symbol {
        const registrations = socketMap(this.subscriptionRegistrations, ws);
        const registration = registrations.get(subId) ?? Symbol("subscription registration");

        registrations.set(subId, registration);

        return registration;
    }

    /** Whether `subId` on `ws` is still the registration a caller read before awaiting. */
    private holdsRegistration(ws: ShardSocketLike, subId: string, registration: symbol): boolean {
        return this.subscriptionRegistrations.get(ws)?.get(subId) === registration;
    }

    /**
     * The refresh sweep's gate: drop `subId` (and tell the client) when its function may not be held
     * live, once that function is loaded. `undefined` keeps it, decided without a yield; a promise
     * answers whether the sweep must skip it — dropped, or replaced or unsubscribed during the load,
     * in which case `functionPath` names a query the id no longer holds — and is only pending while
     * a cold function loads.
     */
    private dropIfNotLive(
        ws: ShardSocketLike,
        subId: string,
        functionPath: string,
        adminAuthorized: boolean,
        registration: symbol,
    ): Promise<boolean> | undefined {
        // Same drift as the paywall below, on the credential rather than the price: an admin
        // subscription registered under a token since rotated or cleared would otherwise keep being
        // re-run and pushed — arbitrary read-only SQL over the shard — for the life of the socket.
        // The token is checked at upgrade and never again.
        if (functionPath.startsWith(ADMIN_FUNCTION_PREFIX) && !adminAuthorized) {
            this.unsubscribe(ws, subId);
            this.sendSubscriptionError(ws, subId, "FORBIDDEN", "admin authorization for this socket is no longer valid");

            return Promise.resolve(true);
        }

        const drop = (): boolean => {
            if (!this.holdsRegistration(ws, subId, registration)) {
                return true;
            }

            const refusal = this.liveQueryRefusal(functionPath);

            if (refusal === undefined) {
                return false;
            }

            this.unsubscribe(ws, subId);
            this.sendSubscriptionError(ws, subId, "BAD_REQUEST", refusal.message);

            return true;
        };
        const preparation = this.prepareForLiveQueryGate(functionPath);

        if (preparation !== undefined) {
            return preparation.then(drop);
        }

        // Warm: decided now, so a kept subscription costs the sweep no yield.
        return drop() ? Promise.resolve(true) : undefined;
    }

    /** Why `functionPath` may not be held as a live subscription, or `undefined` when it may; shared by `subscribe` and the refresh sweep. */
    private liveQueryRefusal(functionPath: string): { message: string; status: "paid" | "per_dispatch" } | undefined {
        if (this.isPaidFunction(functionPath)) {
            return { message: paidSocketRefusal(functionPath, "subscribed"), status: "paid" };
        }

        if (this.isPerDispatchFunction(functionPath)) {
            return { message: perDispatchSubscriptionRefusal(functionPath), status: "per_dispatch" };
        }

        return undefined;
    }

    /**
     * Whether a subscription gets its updates by re-execution, which diffs the
     * query's own result. A broadcast row would bypass that diff baseline (no
     * later delta removes it) and the subscriber's RLS, masks and query filter,
     * so `broadcastDelta` must not reach such a subscription.
     *
     * Decided per subscription. On a shard that overrides `executeSubscription`,
     * only a subscription whose seed resolved to `null` (recorded in
     * `broadcastSubs`) and that has no diff baseline is left to broadcast. Fails
     * closed: a seed still in flight, one that threw (an auth refusal unsubscribes
     * it), and one that returned a result are all served by re-execution.
     * @returns `true` when the shard re-runs this subscription's query
     */
    private servedByReexecution(ws: ShardSocketLike, subId: string, functionPath: string | undefined, attachment: SocketAttachment): boolean {
        if (!functionPath) {
            return false;
        }

        if (functionPath.startsWith(ADMIN_FUNCTION_PREFIX) || functionPath.startsWith(FLAGS_FUNCTION_PREFIX)) {
            return true;
        }

        if (this.executeSubscription === ShardDO.prototype.executeSubscription) {
            return false;
        }

        return attachment.broadcastSubs?.[subId] !== functionPath || this.socketIndex.memo(ws, subId) !== undefined;
    }

    /**
     * `broadcastDelta`'s skip for a subscription the shard re-runs, logging the
     * one-time warning the first time it fires.
     * @returns `true` when `broadcastDelta` must not send this subscription the delta
     */
    private skipsForReexecution(ws: ShardSocketLike, subId: string, query: SubscriptionQuery, attachment: SocketAttachment): boolean {
        if (!this.servedByReexecution(ws, subId, query.functionPath, attachment)) {
            return false;
        }

        if (!this.broadcastSkipWarned) {
            this.broadcastSkipWarned = true;
            // eslint-disable-next-line no-console -- a shard that mixes the two delivery mechanisms must hear about it once
            console.warn(
                "[@lunora/do] broadcastDelta skipped a subscription this shard serves by re-execution; re-execution delivers its updates. Broadcast reaches only subscriptions the shard does not re-run.",
            );
        }

        return true;
    }

    /**
     * Record that `subId`'s seed resolved to `null` through an overridden
     * `executeSubscription`, which leaves it to `broadcastDelta`. Skipped while
     * the subscription is gone or now names another function, so a seed that
     * outlived its subscription cannot mark the one that replaced it.
     */
    private markBroadcastSubscription(ws: ShardSocketLike, subId: string, functionPath: string): void {
        if (this.executeSubscription === ShardDO.prototype.executeSubscription) {
            return;
        }

        const current = this.readAttachment(ws);

        if (current.subs[subId]?.functionPath !== functionPath || current.broadcastSubs?.[subId] === functionPath) {
            return;
        }

        const attachment = this.readAttachmentCopy(ws);

        attachment.broadcastSubs = { ...attachment.broadcastSubs, [subId]: functionPath };

        try {
            this.writeAttachment(ws, attachment);
        } catch {
            // Unmarked, the subscription stays served by re-execution and gets no broadcast: the fail-closed side.
        }
    }

    private unmarkBroadcastSubscription(ws: ShardSocketLike, subId: string): void {
        if (this.readAttachment(ws).broadcastSubs?.[subId] === undefined) {
            return;
        }

        const attachment = this.readAttachmentCopy(ws);

        takeEntry(attachment.broadcastSubs, subId);

        try {
            this.writeAttachment(ws, attachment);
        } catch {
            // Still marked, the subscription is kept off broadcasts by its diff baseline until the shard hibernates.
        }
    }

    private deliveryRoleSupported(): boolean {
        const key = this.runner.shardKey;
        return key === undefined || (parseRelayName(key) === undefined && parseReplicaName(key) === undefined);
    }

    private revokeSubscription(ws: ShardSocketLike, subId: string): void {
        if (!Object.hasOwn(this.readAttachment(ws).subs, subId)) {
            return;
        }
        this.unsubscribe(ws, subId);
        this.socketIndex.forgetMemo(ws, subId);
        this.subscriptionRegistrations.get(ws)?.delete(subId);
        this.sendSubscriptionError(ws, subId, "FORBIDDEN", "AccessDenied");
    }

    private sendFrame(ws: ShardSocketLike, frame: string, delivery?: "control" | { permit: SubscriptionDeliveryPermit | undefined; subId: string }): boolean {
        if (this.deliveryAuthorization && delivery !== "control") {
            if (delivery === undefined) {
                return false;
            }
            const { permit, subId } = delivery;
            if (permit === undefined || this.subscriptionRegistrations.get(ws)?.get(subId) !== permit.registration) {
                return false;
            }
            if (!this.deliveryRoleSupported() || !this.deliveryFence.allows(permit)) {
                this.revokeSubscription(ws, subId);
                return false;
            }
        }
        // Opened lazily, so a visit that sends nothing costs the socket nothing.
        if (this.refreshBatches.get(ws) === false) {
            this.refreshBatches.set(ws, true);
            trySendFrame(ws, BATCH_START_FRAME);
        }
        return trySendFrame(ws, frame);
    }

    /**
     * Run one socket's refresh visit inside a `batchStart`/`batchEnd` bracket, so a
     * write that changes two of its subscriptions (a count and the list it counts)
     * reaches the client as one atomic update instead of one render per frame.
     *
     * Brackets rather than one combined message: every frame keeps its own send
     * verdict, which is what advances (or holds) that subscription's diff baseline,
     * and no combined message can outgrow the platform's per-message cap.
     *
     * Only for a socket that announced {@link REFRESH_BATCH_CAPABILITY} and holds more
     * than one subscription — a single frame is already atomic. A frame another path
     * sends to the socket while the bracket is open (a seed) lands inside it, which
     * the client applies with the rest. Passes never overlap (`refreshInFlight`), so
     * one socket has at most one bracket open.
     */
    private async inRefreshBatch(ws: ShardSocketLike, visit: () => Promise<void>): Promise<void> {
        const attachment = this.readAttachment(ws);

        if (attachment.refreshBatch !== true || Object.keys(attachment.subs).length < 2) {
            await visit();

            return;
        }

        this.refreshBatches.set(ws, false);

        try {
            await visit();
        } finally {
            if (this.refreshBatches.get(ws) === true) {
                trySendFrame(ws, BATCH_END_FRAME);
            }

            this.refreshBatches.delete(ws);
        }
    }

    private async authorizeSubscription(
        ws: ShardSocketLike,
        subId: string,
        identity: SubscriptionIdentity,
        functionPath: string,
        args: Record<string, unknown>,
    ): Promise<SubscriptionDeliveryPermit | undefined> {
        if (!this.deliveryAuthorization) {
            return undefined;
        }
        const query = this.readAttachment(ws).subs[subId];
        if (query?.functionPath !== functionPath || stableWireKey(query.args ?? {}) !== stableWireKey(args)) {
            return undefined;
        }
        const registrations = socketMap(this.subscriptionRegistrations, ws);
        const registration = this.subscriptionRegistration(ws, subId);
        let permit: DeliveryPermit | undefined;
        try {
            permit = await this.authorizeDelivery(identity, functionPath, args, "subscription", { admin: false, system: false });
        } catch (error) {
            if (registrations.get(subId) !== registration) {
                return undefined;
            }
            if (this.endSubscriptionOnAuthorityFailure(ws, subId, functionPath, error)) {
                return undefined;
            }
            throw error;
        }
        if (registrations.get(subId) !== registration || permit === undefined) {
            return undefined;
        }
        if (!this.deliveryRoleSupported() || !this.deliveryFence.allows(permit)) {
            throw deliveryAccessDenied();
        }
        const attachment = this.readAttachment(ws);
        if (!Object.hasOwn(attachment.subs, subId)) {
            return undefined;
        }
        const existing = attachment.deliveryPermits?.[subId];
        if (existing?.scope !== permit.scope || existing.epoch !== permit.epoch) {
            const next = { ...attachment, deliveryPermits: { ...attachment.deliveryPermits, [subId]: permit } };
            try {
                // The host's structured-clone budget includes the permit and decoded query arguments.
                this.writeAttachment(ws, next);
                const memo = this.socketIndex.memo(ws, subId);
                if (memo !== undefined) {
                    memo.lastJson = UNDELIVERED_BASELINE;
                }
            } catch {
                throw new LunoraError("SUBSCRIPTION_PERSIST_FAILED", `subscription attachment exceeds the ${String(ShardDO.MAX_ATTACHMENT_BYTES)}-byte limit`);
            }
        }
        return { ...permit, registration };
    }

    private endSubscriptionOnAuthorityFailure(ws: ShardSocketLike, subId: string, functionPath: string, error: unknown): boolean {
        if (isDeliveryAccessDenied(error)) {
            this.revokeSubscription(ws, subId);
            return true;
        }
        // Called only around authority resolution; a query throwing the same code keeps its existing recovery behavior.
        if (!isLunoraError(error) || !["FORBIDDEN", "INTERNAL"].includes(error.code)) {
            return false;
        }
        this.unsubscribe(ws, subId);
        const { body } = toErrorBody(error, { redactedMessage: "internal error" });
        this.sendSubscriptionError(ws, subId, body.code, body.message, body);
        this.recordSubscriptionRefreshError(functionPath, error, { subId });
        return true;
    }

    private async authorizeDelivery(
        identity: SubscriptionIdentity,
        functionPath: string,
        args: Record<string, unknown>,
        transport: "subscription" | "rpc",
        flags: Pick<DeliveryAuthorizationRequest, "admin" | "system">,
    ): Promise<DeliveryPermit | undefined> {
        if (!this.deliveryAuthorization) {
            return undefined;
        }
        const permit = await this.deliveryAuthorization({ identity, functionPath, args, shardKey: this.runner.shardKey, transport, ...flags });
        if (permit === undefined) {
            throw deliveryAccessDenied();
        }
        if (!validDeliveryPermit(permit)) {
            throw new LunoraError("INTERNAL", "delivery authority returned an invalid permit");
        }
        if (!this.deliveryFence.allows(permit)) {
            throw deliveryAccessDenied();
        }
        return { scope: permit.scope, epoch: permit.epoch };
    }

    private async installDeliveryFence(request: Request): Promise<Response> {
        const raw = await request.text();
        if (
            !this.deliveryAuthorization ||
            request.method !== "POST" ||
            !siblingSecretOf(this.env) ||
            !(await verifySiblingBody(this.env, request.headers.get(RELAY_SIGNATURE_HEADER), raw))
        ) {
            return new Response("Forbidden", { status: 403 });
        }
        let body: unknown;
        try {
            body = JSON.parse(raw);
        } catch {
            return new Response("Bad request", { status: 400 });
        }
        const control = body as { fence?: unknown; shardKey?: unknown; type?: unknown } | null;
        if (control?.type !== "delivery-fence" || control.shardKey !== this.runner.shardKey || !validDeliveryPermit(control.fence)) {
            return new Response("Bad request", { status: 400 });
        }
        this.deliveryFence.install(control.fence);
        for (const socket of this.runner.sockets()) {
            const attachment = this.readAttachment(socket);
            for (const subId of Object.keys(attachment.subs)) {
                const permit = attachment.deliveryPermits?.[subId];
                if (permit !== undefined && !this.deliveryFence.allows(permit)) {
                    this.revokeSubscription(socket, subId);
                }
            }
        }
        return new Response(undefined, { status: 204 });
    }

    private async fetchAuthorizedRpc(request: Request): Promise<Response> {
        let payload: unknown;
        try {
            payload = await request.clone().json();
        } catch {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "invalid JSON body" } }, 400);
        }
        if (!isPlainObject(payload) || typeof payload.functionPath !== "string") {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "invalid RPC request" } }, 400);
        }
        const { functionPath } = payload;
        const identity: SubscriptionIdentity = {
            identity: parseIdentityHeader(request.headers.get("x-lunora-identity")),
            userId: decodeUserIdHeader(request.headers.get("x-lunora-userid")),
            ip: request.headers.get("x-lunora-client-ip") ?? undefined,
        };
        let decodedArgs: unknown;
        try {
            decodedArgs = decodeWire(payload.args === undefined ? {} : payload.args);
        } catch {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "invalid wire arguments" } }, 400);
        }
        if (!isPlainObject(decodedArgs)) {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "invalid wire arguments" } }, 400);
        }
        const args = decodedArgs;
        let permit: DeliveryPermit | undefined;
        try {
            permit = await this.authorizeDelivery(identity, functionPath, args, "rpc", {
                admin: functionPath.startsWith(ADMIN_FUNCTION_PREFIX) && (await this.adminCaller(request)) !== undefined,
                system: request.headers.get("x-lunora-system") === "1",
            });
        } catch (error) {
            if (isLunoraError(error)) {
                return this.errorToResponse(error);
            }
            return jsonResponse({ error: { code: "SHARD_UNAVAILABLE", message: "delivery authority unavailable" } }, 503);
        }
        if (permit !== undefined) {
            this.deliveryRequestPermits.set(request, permit);
        }
        const response = await this.runner.handleFetch(request);
        // Fully consume the body before checking: a deferred response stream must not outlive its permit.
        const body = await response.arrayBuffer();
        if (!this.deliveryFence.allows(permit)) {
            return jsonResponse({ error: DELIVERY_FENCED_ERROR }, 409);
        }
        const delivered = new Response(body, response);
        if (permit !== undefined) {
            this.deliveryResponsePermits.set(delivered, permit);
        }
        return delivered;
    }

    /**
     * What `instrumentDb` / `instrumentSql` hand their instrumenter, or
     * `undefined` when nothing collects (no sink, or `instrumentDatabase: "off"`).
     */
    private databaseTelemetryDeps(
        surface: TallySurface,
        functionPath: string,
        anchor: TraceAnchor,
        sink: TelemetrySink | undefined,
        scope: SensitiveScope,
    ): DatabaseTelemetryDeps | undefined {
        const mode = sink === undefined ? "off" : (sink.instrumentDatabase ?? "summary");

        if (mode === "off") {
            // Bail before touching `dispatchSpans`: with nothing collecting, the
            // tally allocation and its map insert would be per-dispatch waste on
            // the hot path (it showed up as a benchmark regression).
            return undefined;
        }

        // Captured now, not read when a span is built: that happens after the
        // call's await, and `currentRequestUserId` is per-instance state a
        // concurrent request may have re-set by then.
        const userId = this.getCurrentUserId();

        return {
            anchor,
            // Raw driver/constraint error messages in dev only — matches
            // `makeTracer`'s `captureRaw` posture.
            captureRaw: isDevEnvironment(this.env),
            functionPath,
            mode,
            record: (recorded) => {
                this.recordSpan(recorded, sink, anchor.sampled);
            },
            scope,
            shardKey: this.runner.shardKey,
            // Parked on the dispatch entry rather than written through `ctx.span`:
            // a query pays only integer increments, and the tally is read ONCE in
            // `recordDispatchRootSpan`. A non-empty tally IS reason enough to
            // record that root span (see `hasRootSpanContent`) — otherwise the
            // counters were computed on the hot path of every db-touching
            // dispatch and discarded, which is the common shape.
            tally: this.dispatchTally(anchor, surface),
            userId: () => userId,
        };
    }

    /**
     * The dispatch entry's tally for one surface, created on first use. Shares
     * the entry with `ctx.span`'s collector but is deliberately a separate slot
     * per surface — see `instrumentDb` / `instrumentSql`.
     */
    private dispatchTally(anchor: TraceAnchor, surface: TallySurface): DatabaseTally {
        evictOldestEntry(this.dispatchSpans, MAX_TRACKED_DISPATCH_SPANS);

        const key = dispatchSpanKey(anchor);
        const entry = this.dispatchSpans.get(key) ?? {};
        const tallies = entry.tallies ?? {};
        const tally = tallies[surface] ?? createDatabaseTally();

        tallies[surface] = tally;
        entry.tallies = tallies;
        this.dispatchSpans.set(key, entry);

        return tally;
    }

    /**
     * Give a NON-`fetch` Durable Object trigger — an alarm, an inbound socket
     * frame — the same telemetry an RPC dispatch gets: its own trace anchor, a
     * dispatch root span, and a flush of the batching sink when it finishes.
     *
     * These paths were previously invisible. An alarm can drive `.global()` shape
     * refreshes and external-source ingest, and a socket frame can run a whole
     * subscription re-evaluation, but neither produced a root span — so any
     * `ctx.trace` span they created hung off a freshly-minted anchor with nothing
     * above it, and a collector showed orphans with no bar explaining what caused
     * them. Alarms are also precisely where a silent failure hides longest,
     * because no client is waiting on a response to notice.
     *
     * The anchor is published on `currentRequestTrace` ONLY when nothing else has
     * claimed it, and restored afterwards, so a concurrently-interleaved RPC
     * dispatch (which captured its own anchor in a local at entry) keeps its
     * attribution. Worst case under interleaving is a mis-attributed inner span —
     * the same trade the surrounding code already makes with this field — never a
     * corrupted or lost one.
     */
    private async withTriggerTrace<T>(name: string, run: () => Promise<T>): Promise<T> {
        const anchor = resolveTraceAnchor(undefined);
        const startedAt = Date.now();
        const claimed = this.currentRequestTrace === undefined;

        if (claimed) {
            this.currentRequestTrace = anchor;
        }

        // Published unconditionally, unlike the shared dispatch field above: this
        // one is written only here, and a trigger is the only thing that reads it
        // (synchronously, at entry — see the field's docstring).
        const previousTrigger = this.currentTriggerTrace;

        this.currentTriggerTrace = anchor;

        let failure: { thrown: unknown } | undefined;

        try {
            return await run();
        } catch (error) {
            failure = { thrown: error };

            throw error;
        } finally {
            this.currentTriggerTrace = previousTrigger;

            if (claimed && this.currentRequestTrace === anchor) {
                this.currentRequestTrace = undefined;
            }

            // Only when the trigger actually produced telemetry — an idle alarm
            // that did nothing should not mint a bar in the studio waterfall and
            // evict a real trace from the bounded ring.
            const triggerSpan = this.dispatchSpans.get(dispatchSpanKey(anchor));
            const rootSpan =
                this.spans.hasTrace(anchor.traceId) || hasRootSpanContent(triggerSpan)
                    ? this.recordDispatchRootSpan(name, startedAt, failure, anchor)
                    : undefined;

            // A trigger re-throws, so any failure is a real one — a 4xx-coded
            // `LunoraError` included; there is no client response to classify.
            // No ctx may have registered a sink, so fall back to the last seen.
            this.mirrorHostRootSpan(triggerSpan?.sink ?? this.lastTelemetrySink, rootSpan, failure, true);

            this.dispatchSpans.delete(dispatchSpanKey(anchor));
            this.flushTelemetry();
        }
    }

    /**
     * Ask the last-seen telemetry sink to ship what it has buffered.
     *
     * Used by the trigger paths ({@link withTriggerTrace}), which have no `ctx`
     * and therefore no direct handle on `config.observability`. The sink is a
     * per-worker singleton in every real configuration, so remembering the most
     * recent one is exact in practice and harmless otherwise: a flush is
     * idempotent and a sink with an empty buffer is a no-op.
     */
    private flushTelemetry(): void {
        try {
            this.lastTelemetrySink?.flush?.({ waitUntil: this.shardHost.waitUntil });
        } catch {
            // Best-effort — a telemetry flush must never fail the trigger.
        }
    }

    /**
     * Buffer the synthetic root span for a finished dispatch. The caller gates
     * this on the dispatch having actually produced spans (the `hasTrace` check at
     * the call site): every request minting a root would fill the bounded ring
     * with single-bar traces from uninstrumented handlers and evict the
     * instrumented ones the panel exists to show.
     *
     * `anchor` carries the dispatch's trace ids, captured at entry rather than
     * read from `this` here — this runs after the handler's awaits, where the
     * shared field may already belong to an interleaved dispatch.
     *
     * When the handler attached a **wide event** through `ctx.span`, this also
     * exports it — see {@link exportWideEvent} for why it goes out as an OTel
     * Event record rather than on the span itself.
     */
    private recordDispatchRootSpan(
        functionPath: string,
        startedAt: number,
        failure: { thrown: unknown } | undefined,
        anchor: TraceAnchor,
        sensitive?: SensitiveScope,
    ): SpanEvent | undefined {
        const wide = this.dispatchSpans.get(dispatchSpanKey(anchor));
        const durationMs = Date.now() - startedAt;
        // Auto-instrumentation counters ride whatever root span is being recorded,
        // each surface under its own prefix (`db.*`, `sql.*`).
        const tallyAttributes: LogFields = {};

        for (const [surface, tally] of nonEmptyTallies(wide)) {
            Object.assign(tallyAttributes, formatTally(tally, surface));
        }

        // Mirrors `db.spans_truncated`: the per-dispatch statement-sample buffer
        // (see `currentStmtSamples`) hit its distinct-statement cap, so the
        // query-metrics leaderboard's contribution from this dispatch is partial.
        const stmtSamplesAttributes: LogFields | undefined = this.currentStmtSamplesTruncated ? { "db.stmt_samples_truncated": true } : undefined;
        const attributes = { ...tallyAttributes, ...stmtSamplesAttributes, ...wide?.collector?.collected.attributes };
        // Built whenever there is anything to carry, not only when the handler
        // opened a `ctx.span` — the auto-instrumentation counters are attributes
        // in their own right, and gating them on the wide event's collector is
        // what dropped them for every handler that only read `ctx.db`.
        // With no `ctx.span` there are no `events`/`links` — those come from the
        // wide-event collector alone — so an attribute-only collection is the
        // whole of it, and an empty one is nothing worth carrying.
        const withoutWideEvent = Object.keys(attributes).length === 0 ? undefined : { attributes, events: [], links: [] };
        const collected = wide?.collector === undefined ? withoutWideEvent : { ...wide.collector.collected, attributes };

        let rootSpan: SpanEvent | undefined;

        try {
            rootSpan = dispatchRootSpan({
                anchor,
                // Raw failure messages in dev only — matches `makeTracer`'s
                // `captureRaw` posture for this synthetic root span.
                captureRaw: isDevEnvironment(this.env),
                // The wide event, if the handler attached one through `ctx.span`.
                ...(collected === undefined ? {} : { collected }),
                durationMs,
                failure,
                functionPath,
                scope: sensitive,
                shardKey: this.runner.shardKey,
                startTs: startedAt,
                userId: this.getCurrentUserId(),
            });

            this.spans.push(rootSpan);
        } catch {
            // Best-effort — span capture must never fail a served request.
        }

        if (wide?.collector !== undefined) {
            this.exportWideEvent(functionPath, durationMs, failure, anchor, { collected: collected ?? wide.collector.collected, sink: wide.sink });
        }

        return rootSpan;
    }

    /**
     * Mirror a finished dispatch or trigger onto the host's invocation span, for
     * a sink with `fuseCloudflareTraces`: the root span's (already redacted)
     * wide-event attributes when one was recorded, and error status for a server
     * fault. `serverFault` is the caller's verdict — the sent Response's status
     * for an RPC (which never throws out of the DO, so the host would see a
     * served request), `true` for a trigger. The policy lives in
     * `applyHostRootSpan`; the probe verdict settled at construction.
     */
    private mirrorHostRootSpan(
        sink: TelemetrySink | undefined,
        rootSpan: SpanEvent | undefined,
        failure: { thrown: unknown } | undefined,
        serverFault: boolean,
        scope: SensitiveScope = NO_SENSITIVE_SCOPE,
    ): void {
        if (sink?.fuseCloudflareTraces !== true) {
            return;
        }

        try {
            applyHostRootSpan(cloudflareTracing, {
                ...(rootSpan?.attributes === undefined ? {} : { attributes: rootSpan.attributes }),
                ...(failure === undefined
                    ? {}
                    : {
                          error: {
                              // Redacted exactly as the root span's own error message.
                              message: redactArgs(
                                  scope.text(failure.thrown instanceof Error ? failure.thrown.message : String(failure.thrown)),
                                  isDevEnvironment(this.env),
                              ) as string,
                              serverFault,
                          },
                      }),
            });
        } catch {
            // Best-effort — the host mirror must never fail a served request.
        }
    }

    /**
     * Export a dispatch's wide event as a standard OTel **Event** log record
     * (`lunora.dispatch`), correlated to the dispatch's trace and span.
     *
     * **Why a log record rather than the span's attributes.** The local dispatch
     * root span shares its `spanId` with the SERVER span `@lunora/runtime` emits
     * for the same dispatch — they are the same logical span, seen from the two
     * sides of the shard hop. Exporting our copy too would put two partial spans
     * with identical `trace_id`/`span_id` on the wire, which collectors resolve
     * inconsistently (merge, last-write, or duplicate). An Event record carrying
     * `traceId`/`spanId` is unambiguous, is the OTel-sanctioned shape for exactly
     * this ("a named, structured occurrence"), and every OTLP backend can group
     * and aggregate it with no Lunora-specific configuration.
     *
     * The span still carries the attributes LOCALLY, which is what the Studio
     * waterfall renders — so the wide event is visible in both places, exported
     * exactly once.
     */
    private exportWideEvent(
        functionPath: string,
        durationMs: number,
        failure: { thrown: unknown } | undefined,
        anchor: TraceAnchor,
        wide: { collected: SpanCollection; sink?: TelemetrySink },
    ): void {
        try {
            const { attributes } = wide.collected;

            this.recordUserLog(
                functionPath,
                // An errored dispatch's wide event is an error record, so severity
                // routing/alerting works on it without inspecting attributes.
                failure === undefined ? "info" : "error",
                [WIDE_EVENT_NAME],
                WIDE_EVENT_NAME,
                {
                    ...attributes,
                    // The always-present skeleton, under OTel-ish names so the
                    // record is useful even from a handler that attached nothing
                    // but a couple of business fields.
                    [LUNORA_ATTR.durationMs]: durationMs,
                    [LUNORA_ATTR.functionPath]: functionPath,
                    [LUNORA_ATTR.ok]: failure === undefined,
                },
                wide.sink,
                WIDE_EVENT_NAME,
                anchor,
            );
        } catch {
            // Best-effort — see recordUserLog.
        }
    }

    /**
     * Buffer one span for the studio Traces panel and hand it to the optional
     * `sink.onSpan`. Best-effort throughout, exactly like {@link recordUserLog}:
     * a span is recorded *after* its body already settled, so letting a telemetry
     * failure escape here would turn a succeeded operation into a failed request.
     *
     * The span is ALWAYS buffered locally (the Studio Traces panel is a full
     * "recent traces on this instance" readout, unaffected by sampling). Only the
     * export to the sink is sampled: when the active dispatch's trace was sampled
     * OUT (its inbound `traceparent` flag was `00`), the span is held back rather
     * than streamed — the dispatch `finally` re-decides once the trace's error
     * status is known ({@link flushSampledOutTrace}), so an errored trace is still
     * exported whole (tail bias). Spans from a sampled-in dispatch, or from another
     * trace (a subscription re-run mints its own anchor), stream immediately.
     */
    // eslint-disable-next-line @typescript-eslint/member-ordering -- kept in the span-recording cluster (next to recordDispatchRootSpan) for cohesion rather than hoisted above every private member
    protected recordSpan(span: SpanEvent, sink?: TelemetrySink, sampledSnapshot?: boolean): void {
        try {
            this.spans.push(span);
        } catch {
            // Best-effort — never let span capture fail the handler.
        }

        if (!sink?.onSpan) {
            return;
        }

        // Look the live verdict up by the SPAN's own `traceId` (not the shared
        // `currentRequestTrace`, which a sibling dispatch may have overwritten by now).
        const sampling = this.traceSampling.get(span.traceId);

        if (sampling !== undefined) {
            if (!sampling.sampled) {
                // Sampled out, dispatch still in flight: hold this span back and
                // remember the sink so the `finally` can flush the trace's held
                // spans if it turns out to error. Held ON THIS PER-TRACE ENTRY —
                // NOT re-read from the shared span ring at flush time, where a
                // concurrent trace could have evicted these error spans first.
                sampling.sink = sink;

                // The synthetic dispatch root never goes to `onSpan`, so it is not
                // held either — flushSampledOutTrace only ever emits `ctx.trace` spans.
                if (span.dispatch !== true) {
                    const held = sampling.held ?? (sampling.held = []);

                    held.push(span);

                    if (held.length > MAX_HELD_SPANS_PER_TRACE) {
                        held.shift();
                    }
                }

                return;
            }

            this.emitSpan(span, sink, true);

            return;
        }

        // No LIVE `traceSampling` entry. Either a span from a self-anchored trace
        // (an alarm or subscription re-run mints its own anchor and never registers
        // one — those must export) or a LATE span whose dispatch already tore its
        // entry down in the `finally` (a streaming AI-SDK span, a detached hook).
        // Decide from the verdict snapshotted onto the span when it OPENED (the
        // `createTracedFetch`/`anchor.sampled` pattern) rather than the deleted
        // entry: a sampled-OUT late span is dropped (previously it fell through and
        // exported unconditionally, leaking an orphan child of a sampled-out trace),
        // a sampled-in one still exports.
        if (sampledSnapshot === false) {
            return;
        }

        this.emitSpan(span, sink, true);
    }

    /**
     * Hand one span to `sink.onSpan`, swallowing sink throws. The DO's `waitUntil`
     * is threaded so a network sink (otlpSink) can keep its export alive past the
     * response, matching the log path. Extracted so both the live-stream path in
     * {@link recordSpan} and the deferred error-keep flush in
     * {@link flushSampledOutTrace} share one guarded emit.
     */
    private emitSpan(span: SpanEvent, sink: TelemetrySink, sampled: boolean): void {
        if (!sink.onSpan) {
            return;
        }

        try {
            // Stamp the verdict here, at the single funnel every exported span
            // passes through, rather than on each of the three builders. The OTLP
            // encoder writes it into the span's `flags`; a span shipped without
            // one reads as UNSAMPLED at the collector. The two call sites are
            // exactly the two states: streamed live (kept) and flushed by the
            // tail bias (head-sampled out, rescued because the trace errored).
            sink.onSpan({ ...span, sampled }, { waitUntil: this.shardHost.waitUntil });
        } catch {
            // A buggy span sink must not break the handler.
        }
    }

    /**
     * Export-boundary decision for a sampled-out trace, run from the dispatch
     * `finally` once the error status is known. A sampled-in trace already
     * streamed live, so this returns early for it; a sampled-out trace exports its
     * held `ctx.trace` spans only when `alwaysSampleErrors` is set AND the trace
     * errored (the dispatch threw, or a held span settled `ok: false`) — the tail
     * bias — and otherwise drops them. Held spans are drained from the per-trace
     * `held` array `recordSpan` accumulated (the synthetic dispatch root is never
     * held, since it never goes to `onSpan`) — NOT re-read from the shared span
     * ring, whose bound a concurrent trace could have used to evict these very
     * error spans before this flush ran.
     */
    private flushSampledOutTrace(trace: { traceId: string }, dispatchFailed: boolean): void {
        // Read THIS trace's own verdict + held sink (keyed by traceId), so an
        // interleaved sibling dispatch's state can't drop this trace's error spans.
        const sampling = this.traceSampling.get(trace.traceId);

        if (!sampling || sampling.sampled || !sampling.keepErrors) {
            return;
        }

        const { held, sink } = sampling;

        // Allocation-free short-circuit for the common sampled-out dispatch: no
        // sink, or nothing was held (a handler that never touched `ctx.trace`).
        if (!sink?.onSpan || held === undefined || held.length === 0) {
            return;
        }

        const traceHasError = dispatchFailed || held.some((span) => !span.ok);

        if (!traceHasError) {
            return;
        }

        for (const span of held) {
            // `false`: the head decision dropped this trace and only the tail
            // bias is exporting it, which is exactly what the cleared flag says.
            this.emitSpan(span, sink, false);
        }
    }

    /**
     * Assemble the per-socket {@link LifecycleDispatchInfo} from its attachment:
     * the verified identity to replay and the {@link LifecycleEvent} the hooks
     * receive as their argument. `shardKey` is this DO's shard name.
     */
    private lifecycleInfo(attachment: SocketAttachment): LifecycleDispatchInfo {
        const event: LifecycleEvent = {
            connectionId: attachment.connectionId ?? "",
            shardKey: this.runner.shardKey ?? ROOT_SHARD_NAME,
            // eslint-disable-next-line unicorn/no-null -- LifecycleEvent.userId is `string | null`; null is the contractual anonymous sentinel mirrored on ctx.auth
            userId: attachment.userId ?? null,
            ...(attachment.context === undefined ? {} : { context: structuredClone(attachment.context) }),
        };

        return { event, ...socketIdentity(attachment) };
    }

    /**
     * Run `fn` with the trusted-system flag set (restored afterwards), so an
     * internal function dispatched through `handleRpc` is permitted. Mirrors the
     * header-driven flag the worker's authorized path sets, without forging a
     * header. The single toggle primitive for lifecycle-hook dispatch.
     */
    private async withSystemDispatch<R>(run: () => Promise<R> | R): Promise<R> {
        const previous = this.currentRequestSystem;

        this.currentRequestSystem = true;

        try {
            return await run();
        } finally {
            this.currentRequestSystem = previous;
        }
    }

    /**
     * Emit a one-shot console warning when the `__root__` DO's SQLite file
     * crosses {@link ROOT_DO_SIZE_WARN_BYTES} (1 GiB = 10% of the per-DO
     * ceiling). We deliberately avoid throwing — apps should keep working;
     * the warning is the migration signal.
     */

    /**
     * Assemble the health snapshot served by `__lunora_admin__:getMetrics`:
     * lifetime request/error counts, the live SQLite size, and (when an opt-in
     * reactive cache is configured) its hit/miss stats.
     *
     * `requests`/`errors` now report the **durable** lifetime totals from the
     * `__lunora_metrics` table (source of truth) so they survive
     * hibernation/restart; the in-memory counters are used only as a fallback
     * when the durable read throws. The response is extended additively with
     * `functions` (per-function persisted rows), `history` (the coarse
     * time-series buckets), and `indexHits` (the per-`(table, index)` hit
     * counts) so the studio can read durable per-function metrics, chart
     * history, and feed the advisor dead-index lint without breaking existing
     * fields. `indexHits` is shaped exactly as the advisor's `AdvisorIndexHit`
     * (`{ table, index, reads }`), so the studio passes it straight to
     * `runLints({ ..., indexHits })` after summing the per-shard arrays.
     *
     * `subscriptionRefreshErrors` (DO-01) rides along the same way: an
     * in-memory-only lifetime count (no durable table, unlike `requests`/
     * `errors`), incremented by `recordSubscriptionRefreshError` whenever a live
     * query refresh or shape poke swallows a per-subscription error to protect
     * its siblings. The field is on the wire so it is queryable/testable now;
     * charting it in the studio's metrics panel is a follow-up.
     */
    private collectMetrics(): {
        cache: null | { bytes: number; entries: number; evictions: number; hits: number; misses: number };
        databaseSize: null | number;
        errors: number;
        functions: FunctionCallStat[];
        history: (FunctionMetricBucket & { path: string })[];

        /**
         * True when the durable bucket table held more rows than
         * {@link readFunctionMetricBuckets}'s read limit could return, so
         * `history` is a partial (newest) window rather than the app's full
         * retained history. Additive — absent on a worker predating the signal,
         * so an older studio build simply never renders the notice.
         */
        historyTruncated: boolean;
        indexHits: FunctionMetricIndexHit[];
        queryStats: QueryStatEntry[];
        requests: number;
        shard: string;
        sinceMs: number;
        subscriptionRefreshErrors: number;
        uptimeMs: number;
    } {
        this.functionMetrics.flushUnwrittenMetrics();

        const size = this.shardHost.sql.databaseSize;

        // Durable totals are the source of truth; fall back to the in-memory
        // counters only if the persisted read is unavailable.
        let { requests } = this.metrics;
        let { errors } = this.metrics;

        try {
            const totals = readFunctionMetricsTotals(this.shardHost.sql);

            requests = totals.requests;
            errors = totals.errors;
        } catch {
            // Keep the in-memory fallback already assigned above.
        }

        // Durable per-(table, index) hit counts for the dead-index lint.
        // Best-effort: a missing/unmigrated sql handle yields an empty feed
        // rather than failing the metrics read.
        let indexHits: FunctionMetricIndexHit[] = [];

        try {
            indexHits = readFunctionMetricIndexHits(this.shardHost.sql);
        } catch {
            // No durable index-hit table yet — report an empty feed.
        }

        // Per-statement query aggregates for the slow-query leaderboard.
        // Best-effort: a missing/unmigrated sql handle yields an empty feed
        // rather than failing the metrics read.
        let queryStats: QueryStatEntry[] = [];

        try {
            queryStats = readQueryMetrics(this.shardHost.sql);
        } catch {
            // No durable query-metrics table yet — report an empty feed.
        }

        const historyResult = this.functionMetrics.collectFunctionMetricBuckets();

        return {
            // eslint-disable-next-line unicorn/no-null -- metrics wire shape: `cache` is `null | {...}`, null reported when the reactive cache is disabled
            cache: this.reactiveCache ? this.reactiveCache.stats() : null,
            // eslint-disable-next-line unicorn/no-null -- metrics wire shape: `databaseSize` is `null | number`, null when the runtime doesn't expose a size
            databaseSize: typeof size === "number" ? size : null,
            errors,
            functions: this.functionMetrics.collectFunctionStats(this.metrics.sinceMs).functions,
            history: historyResult.buckets,
            historyTruncated: historyResult.truncated,
            indexHits,
            queryStats,
            requests,
            shard: this.runner.shardKey ?? ROOT_SHARD_NAME,
            sinceMs: this.metrics.sinceMs,
            subscriptionRefreshErrors: this.metrics.subscriptionRefreshErrors,
            uptimeMs: Date.now() - this.metrics.sinceMs,
        };
    }

    /**
     * Drop the durable global-shape and shape-poke-cursor baselines a closing
     * socket leaves behind. Leaving them orphans rows under a `connectionId`
     * that can never reconnect (a fresh upgrade mints a new id), slowly leaking
     * both tables — and an orphaned poke cursor also pins `minShapePokeCursor`,
     * and with it the CDC log's retention floor. No-op for a socket that never
     * recorded a connection id (it wrote no rows to begin with).
     *
     * Each delete is swallowed on its own: a stub `sql` handle or a
     * pre-migration shard has nothing durable to clean up, and neither may fail
     * the close path.
     */
    private purgeDurableSocketBaselines(connectionId: string | undefined): void {
        if (connectionId === undefined) {
            return;
        }

        try {
            deleteGlobalShapeSnapshotsForConnection(this.sql as SqlExec, connectionId);
        } catch {
            /* stub sql / missing table — nothing durable to clean up */
        }

        try {
            deleteShapePokeCursorsForConnection(this.sql as SqlExec, connectionId);
        } catch {
            /* stub sql / missing table — nothing durable to clean up */
        }
    }

    private maybeWarnRootSize(): void {
        if (ShardDO.rootSizeWarned) {
            return;
        }

        const idName = this.runner.shardKey;

        if (idName !== ROOT_SHARD_NAME) {
            return;
        }

        const size = this.shardHost.sql.databaseSize;

        if (typeof size !== "number" || size < ROOT_DO_SIZE_WARN_BYTES) {
            return;
        }

        ShardDO.rootSizeWarned = true;
        // eslint-disable-next-line no-console -- intentional one-shot operational warning surfacing the __root__ DO approaching the 10 GiB ceiling
        console.warn(
            `[@lunora/do] __root__ Durable Object SQLite size is ${String(size)} bytes (>= 1 GiB, 10% of the 10 GiB per-DO ceiling). Plan a \`.shardBy()\` migration before you hit the wall. See https://lunora.sh/docs/concepts/sharding for guidance.`,
        );
    }

    /**
     * Map a thrown value to a JSON response. `ValidationError` from
     * `@lunora/values` becomes a 400 with code `VALIDATION_ERROR`. A
     * `LunoraError` keeps its declared status/code. Everything else becomes
     * a 500 with code `RPC_FAILED`.
     */
    // eslint-disable-next-line class-methods-use-this -- cohesive DO instance method (groups with the request handlers); kept non-static so subclasses can override the error mapping
    private errorToResponse(error: unknown): Response {
        // Delegate the envelope + redaction to the shared `toErrorBody` so this
        // edge applies the identical "internal-coded errors never echo their
        // message" invariant as the runtime/streaming edges. A non-internal
        // `LunoraError` (`ConflictError`, `NotFoundError`, `@lunora/server`'s
        // `LunoraError`, …) is echoed with its hint/docsUrl + wire-encoded data;
        // `isLunoraError` is structural, so this package takes no hard dep on the
        // packages that throw these.
        const { body, redacted, status } = toErrorBody(error, { encodeData: encodeWire, fallbackCode: "RPC_FAILED", redactedMessage: "internal error" });

        if (redacted) {
            // eslint-disable-next-line no-console -- server-side diagnostic for an internal/unhandled error
            console.error("[@lunora/do] internal error:", error);
        }

        return jsonResponse({ error: body }, status);
    }

    /**
     * Batch dispatch (plan 088). Applies each `calls[]` entry through the SAME
     * single-call `/rpc` path (via a nested `this.fetch`), **sequentially**, so
     * the per-`(identity, mutationId)` idempotency dedup and the per-client
     * `__client_watermark` ordering are enforced entry-by-entry exactly as for an
     * individual call — no duplication of the dispatch core, no reordering.
     *
     * Failures are **per-slot, not fail-fast**: an entry that throws (or a
     * custom-mutator `OUT_OF_ORDER` gap) is captured in its own result slot and
     * later entries still run. Ordering is still safe — a later same-client
     * mutator after a gap re-classifies as a gap too (the watermark never
     * advanced), so it cannot apply out of order; unrelated entries/queries are
     * independent. The response is `{ results: [{ id, status, body }] }` in
     * request order; each `body` is the untouched single-call envelope (its
     * `result` already wire-encoded), so the client demuxes + decodes each
     * exactly as one call.
     */
    private async handleBatchRpc(request: Request): Promise<Response> {
        let payload: { calls?: unknown };

        try {
            payload = await request.json();
        } catch {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "invalid JSON body" } }, 400);
        }

        if (!Array.isArray(payload.calls)) {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "batch `calls` must be an array" } }, 400);
        }

        // Defense-in-depth against a single request pinning this single-threaded
        // DO with a huge sequential loop (the worker caps this too).
        if (payload.calls.length > MAX_BATCH_ENTRIES) {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: `batch exceeds the ${String(MAX_BATCH_ENTRIES)}-call limit` } }, 400);
        }

        const results: { body: unknown; errorDetail?: string; id: unknown; status: number }[] = [];
        const deliveries: { bookmark: string | undefined; permit: DeliveryPermit | undefined }[] = [];
        let latestBookmark: string | undefined;

        for (const raw of payload.calls) {
            // eslint-disable-next-line no-await-in-loop -- sequential BY DESIGN: preserves per-client watermark ordering + idempotency across the batch
            const outcome = await this.dispatchBatchEntry(request, raw as BatchEntry);

            deliveries.push({ bookmark: outcome.bookmark, permit: outcome.permit });

            // `errorDetail` is the per-slot form of the single call's
            // `ERROR_DETAIL_HEADER`; the worker reads it and drops it before replying.
            results.push({
                body: outcome.body,
                ...(outcome.errorDetail === undefined ? {} : { errorDetail: outcome.errorDetail }),
                id: outcome.id,
                status: outcome.status,
            });
        }

        // Earlier slots can be fenced while later slots await their handlers.
        const delivered = results.map((result, index) => {
            const delivery = deliveries[index];
            if (this.deliveryAuthorization && delivery?.permit !== undefined && !this.deliveryFence.allows(delivery.permit)) {
                return { id: result.id, status: 409, body: { error: DELIVERY_FENCED_ERROR } };
            }
            if (delivery?.bookmark !== undefined) {
                latestBookmark = delivery.bookmark;
            }
            return result;
        });
        return jsonResponse({ results: delivered }, 200, bookmarkHeaders(latestBookmark));
    }

    /** Dispatch one batch entry through the single-call `/rpc` path and capture its envelope (plan 088). */
    private async dispatchBatchEntry(
        batchRequest: Request,
        entry: BatchEntry,
    ): Promise<{ body: unknown; bookmark: string | undefined; errorDetail?: string; id: unknown; permit?: DeliveryPermit; status: number }> {
        try {
            const response = await this.fetch(buildBatchEntryRequest(batchRequest, entry));

            return {
                body: await response.json(),
                permit: this.deliveryResponsePermits.get(response),
                bookmark: response.headers.get("x-d1-bookmark") ?? undefined,
                errorDetail: response.headers.get(ERROR_DETAIL_HEADER) ?? undefined,
                id: entry.id,
                status: response.status,
            };
        } catch (error: unknown) {
            // A malformed entry (non-object, or missing `functionPath`) makes the
            // per-entry request builder / the nested `/rpc` dispatch throw *before*
            // the single-call path's own try/catch. Contain it to this slot so one
            // bad entry can't 500 the whole batch (per-slot isolation is the contract).
            // Routed through `toErrorBody` so a genuine `LunoraError` still surfaces
            // its real code/status/message, while any other throw is redacted behind
            // the generic `BATCH_ENTRY_FAILED`/500 this slot always returned before.
            const { body, status } = toErrorBody(error, { fallbackCode: "BATCH_ENTRY_FAILED" });

            return {
                body: { error: body },
                bookmark: undefined,
                id: (entry as BatchEntry | null | undefined)?.id,
                status,
            };
        }
    }

    /**
     * Serve the writer-routed BULK row ops — `deleteRows`, `clearTable`,
     * `patchRows`. One seam rather than three arms of {@link handleAdminRpc}'s
     * dispatch chain, because all three share the same shape: parse a predicate,
     * run a bounded batch THROUGH the schema-aware writer, flush the touched
     * tables so live subscribers re-run, and audit the counts.
     *
     * The caller checks the three paths before calling, so this always answers.
     */
    private async handleBulkRowOp(functionPath: string, args: Record<string, unknown>): Promise<Response> {
        let applied = 0;
        let failedRow: string | undefined;

        // ONE meter for the whole batch, threaded by value into every per-row
        // `runShardWrite` — the same shape {@link ShardDO.pollTtlSweeps} uses for
        // its own many-rows-under-one-ceiling pass, and for the same reason.
        //
        // Letting each row fall through to the override's
        // `headroom ?? this.transactionHeadroom()` fallback minted a FRESH
        // tracker per row: up to {@link SHARD_BULK_ROW_CAP} allocations and, more
        // to the point, a ceiling that resets every row and therefore bounds
        // nothing. A bulk op is precisely the unbounded-work case the meter
        // exists for — 500 rows is where a clear-table can actually exhaust the
        // isolate — so it gets one budget, charged across the batch.
        const headroom = this.transactionHeadroom();

        try {
            // `clearTable` is `deleteRows` with no predicate — the same
            // writer-routed bounded loop, matching every row — so the two share an
            // arm and differ only in which parser reads the args and which verb the
            // audit carries. Neither resumes, so neither passes a cursor.
            const isClear = functionPath === ADMIN_FUNCTIONS.clearTable;

            if (isClear || functionPath === ADMIN_FUNCTIONS.deleteRows) {
                const parsed = isClear ? parseClearTableArgs(args) : parseBulkDeleteArgs(args);
                // `hard: true` — the admin bulk delete REMOVES rows, on a
                // `.softDelete()` table too.
                //
                // Two reasons, and they agree. The first is that the whole
                // cursorless delete path is built on "its own writes take the rows
                // out of the match set" (see `selectMatchingIds` and `drainBulkOp`):
                // a soft delete leaves the tombstone in the physical table the next
                // batch's raw scan re-reads, so the scan re-matched what it had just
                // stamped, every `apply` after the first page no-opped, `hasMore`
                // never dropped, and the drain spun to its batch ceiling reporting
                // rows it had not removed. The second is that this is the posture
                // the rest of the admin plane already takes: `readTablePage` scans
                // the physical table with no soft-delete scope (so the operator is
                // looking at tombstones, marker column and all), `exportShardRows`
                // passes `includeDeleted: true` because a snapshot is not a
                // user-facing list read, and `wipeShard` — the whole-table erasure
                // primitive — sweeps with `{ hard: true }`.
                //
                // The single-row `writeRow` delete is deliberately NOT changed: one
                // row neither has a scan to converge nor a count to overstate, and
                // it is the path that should keep a table's declared `.softDelete()`
                // behaviour. The studio's confirm dialogs say which is which.
                const result = await this.runShardBulkRowOp(parsed, async (id) => {
                    await this.runShardWrite({ hard: true, id, op: "delete", table: parsed.table }, headroom);
                    applied += 1;

                    return true;
                });

                this.recordAudit(args, isClear ? "clearTable" : "deleteRows", {
                    table: parsed.table,
                    detail: { deleted: result.count, hasMore: result.hasMore },
                });

                return adminResponse(result);
            }

            const parsed = parseBulkPatchArgs(args);
            // Each row goes through `runShardWrite` — the same single-row seam the
            // studio's row editor uses — so the `.global()` guard, the validators
            // and the reactive invalidation apply unchanged and codegen needs no
            // second writer override.
            //
            // A row that vanished between the id scan and here is SKIPPED, not
            // fatal: the scan and the write are separated by an `await` per row, so
            // a concurrent client mutation, another operator, or this table's own
            // `.ttl()` sweep can remove one mid-batch. The delete arm is already
            // silent on a missing row (`writer.delete` is idempotent); this makes
            // the patch arm match rather than 500 on a routine race.
            const result = await this.runShardBulkRowOp(
                parsed,
                async (id) => {
                    // Probed right before the write, which reaches its own row read without an
                    // `await` (see `runShardWrite`), so nothing lands between the two: a row that is
                    // there now is the write's to fail on, and any error after this — a trigger's
                    // `NOT_FOUND` included, even one that removed this row first — is reported. A
                    // probe that cannot run is not an absence, so the write goes ahead.
                    if (this.shardRowExists(parsed.table, id) === false) {
                        return false;
                    }

                    try {
                        await this.runShardWrite({ doc: parsed.doc, id, op: "patch", table: parsed.table }, headroom);
                        applied += 1;

                        return true;
                    } catch (error) {
                        failedRow = id;

                        throw error;
                    }
                },
                parsed.after,
            );

            // Field NAMES only — the patched values are operator data.
            this.recordAudit(args, "patchRows", {
                table: parsed.table,
                detail: { fields: Object.keys(parsed.doc), hasMore: result.hasMore, patched: result.count },
            });

            return adminResponse(result);
        } catch (error) {
            // Rows applied before the throw are ALREADY COMMITTED (the writer
            // commits per row), so a privileged partial write still gets an audit
            // record — otherwise a batch that wrote 200 rows and then failed leaves
            // no trace at all.
            //
            // `failedRow` is the row whose own write raised. No transaction wraps a row's write and its
            // triggers, so it may already be written though it is not counted: named, so it can be checked.
            if (applied > 0 || failedRow !== undefined) {
                this.recordAudit(args, "bulkRowOpFailed", {
                    table: typeof args["table"] === "string" ? args["table"] : undefined,
                    detail: { applied, ...(failedRow === undefined ? {} : { failedRow }) },
                });
            }

            throw error;
        } finally {
            // Flushed here, alongside every other admin arm's flush, and on the
            // failure path too: without it the tables a partial batch touched stay
            // un-drained and live subscribers keep serving pre-write values until
            // some unrelated later write happens to flush them.
            //
            // Swallowed rather than awaited bare: a flush rejection would REPLACE
            // the per-row error above, losing which row actually failed.
            await this.flushChangedTables().catch((flushError: unknown) => {
                this.recordShapeError("bulkRowOp:flush", flushError);
            });
        }
    }

    /**
     * The `importShard` admin op: a dry run is answered without touching storage,
     * a real import flushes live subscribers and is audited.
     */
    /** The import RPCs — the append `importShard` and the staged-session ones — or `undefined` for any other admin call. */
    private importAdminRpc(functionPath: string, args: Record<string, unknown>): Promise<Response> | undefined {
        if (functionPath === ADMIN_FUNCTIONS.importShard) {
            return this.importAdminShard(args);
        }

        return IMPORT_SESSION_FUNCTIONS.has(functionPath) ? this.importSessionAdmin(functionPath, args) : undefined;
    }

    /** Serve one staged-import session RPC (`importStage` / `importCommit` / …), see `./import-session-rpc`. */
    private async importSessionAdmin(functionPath: string, args: Record<string, unknown>): Promise<Response> {
        const result = await handleImportSessionRpc(
            {
                recordAudit: (op, fields) => {
                    this.recordAudit(args, op, fields);
                },
                runInTransaction: async (handler) => this.runInTransaction(handler),
                runShardImport: async (importArgs) => this.runShardImport(importArgs),
                sql: this.shardHost.sql,
            },
            functionPath,
            args,
        );

        // A commit swaps rows through the writer; flush so live subscribers re-run.
        await this.flushChangedTables();

        return adminResponse(result);
    }

    private async importAdminShard(args: Record<string, unknown>): Promise<Response> {
        const parsed = parseImportShardArgs(args);
        const result = await this.runShardImport({
            deletes: parsed.deletes,
            dryRun: parsed.dryRun,
            onConflict: parsed.onConflict,
            rows: parsed.rows,
            startLine: parsed.startLine,
        });

        // A dry run writes nothing, so there is no table to flush and no change to audit. The echo is how a client tells a shard that
        // honoured the flag from one built before it existed, which ignores the flag, writes the rows and answers the same body.
        if (parsed.dryRun) {
            return adminResponse({ ...result, dryRun: true });
        }

        // The import inserts rows through the writer, which records touched tables;
        // flush so live subscribers re-run.
        await this.flushChangedTables();

        // `mode: "append"` tells this apart from a staged replace, audited as `importStage` / `importCommit` with `mode: "replace"`.
        this.recordAudit(args, "importShard", {
            detail: {
                conflicts: result.conflicts,
                deleted: result.deleted,
                errors: result.errors.length,
                inserted: result.inserted,
                mode: "append",
                replaced: result.replaced,
            },
        });

        return adminResponse(result);
    }

    /** Admit an admin call (its caller) or answer its 403. Root-only ops refuse a named token. */
    private async authorizeAdminCall(request: Request, functionPath: string): Promise<Response | { tokenName?: string }> {
        const caller = await this.adminCaller(request);

        if (caller === undefined) {
            return jsonResponse({ error: { code: "ADMIN_FORBIDDEN", message: "admin introspection is disabled or the bearer token is invalid" } }, 403);
        }

        if (caller.tokenName !== undefined && ROOT_ONLY_ADMIN_OPS.has(functionPath)) {
            return jsonResponse({ error: { code: "ADMIN_ROOT_REQUIRED", message: `${functionPath} requires the root admin token` } }, 403);
        }

        return caller;
    }

    /**
     * Serve a reserved admin-introspection RPC (`__lunora_admin__:*`) for the
     * data browser. Gated by `env.LUNORA_ADMIN_TOKEN`: introspection is
     * **disabled unless the token is configured**, and when it is, the request
     * must present a matching `Authorization: Bearer` header. The blast radius
     * is raw table contents, so the default is closed — unlike the WebSocket
     * upgrade gate, which defaults open for local dev.
     */
    private async handleAdminRpc(request: Request, functionPath: string, rawArgs: Record<string, unknown>): Promise<Response> {
        const caller = await this.authorizeAdminCall(request, functionPath);

        if (caller instanceof Response) {
            return caller;
        }

        try {
            const args = decodeAdminArgs(rawArgs);

            if (caller.tokenName !== undefined) {
                this.adminCallTokens.set(args, caller.tokenName);
            }

            // Read-only introspection ops share their logic with the WS
            // subscription bridge (see readAdminOp / executeAdminSubscription),
            // so a live subscriber and a one-shot POST observe the same shape.
            const read = this.readAdminOp(functionPath, args);

            if (read) {
                return adminResponse(read.result);
            }

            if (functionPath === ADMIN_FUNCTIONS.runMigration) {
                const parsed = parseRunMigrationArgs(args);
                const result = await this.runShardDataMigration(parsed);

                // The migration rewrites rows through the writer, which records
                // the touched tables; flush so live subscribers re-run against
                // the new values. No-op on a dryRun (nothing was written).
                await this.flushChangedTables();

                this.recordAudit(args, "runMigration", {
                    id: parsed.id,
                    detail: { changed: result.changed, direction: result.direction, dryRun: result.dryRun, processed: result.processed },
                });

                return adminResponse(result);
            }

            if (functionPath === ADMIN_FUNCTIONS.exportShard) {
                const parsed = parseExportShardArgs(args);

                // The export reads through the writer; producing a streaming
                // body would require coordinating with the worker's
                // `ReadableStream`. We instead materialize the rows here and
                // let the worker stitch shard responses into one NDJSON stream
                // — each shard's JSON envelope is small (bounded by
                // `batchSize` × tables) and the worker pipes them serially.
                const rows = await this.runShardExport({ batchSize: parsed.batchSize, tables: parsed.tables });

                return adminResponse({ rows });
            }

            const importing = this.importAdminRpc(functionPath, args);

            if (importing !== undefined) {
                // Awaited so a rejected import reaches the catch below and answers with the structured error envelope.
                return await importing;
            }

            if (functionPath === ADMIN_FUNCTIONS.writeRow) {
                const parsed = parseWriteRowArgs(args);
                const result = await this.runShardWrite(parsed);

                // The write went through the writer, which records the touched
                // table; flush so live subscribers re-run against the new value.
                await this.flushChangedTables();

                this.recordAudit(args, "writeRow", { table: parsed.table, id: result.id ?? parsed.id, detail: { op: result.op } });

                return adminResponse(result);
            }

            if (functionPath === ADMIN_FUNCTIONS.deleteRows || functionPath === ADMIN_FUNCTIONS.clearTable || functionPath === ADMIN_FUNCTIONS.patchRows) {
                return await this.handleBulkRowOp(functionPath, args);
            }

            if (functionPath === ADMIN_FUNCTIONS.rankBefore) {
                // Read-only: counts rows preceding `rowId` in the partition. No
                // writer mutation, so nothing to flush — the cross-shard
                // coordinator sums the `{before, total}` from every shard.
                const result = await this.runShardRankBefore(parseRankBeforeArgs(args));

                return adminResponse(result);
            }

            if (functionPath === ADMIN_FUNCTIONS.rankPage) {
                // Read-only: this shard's local ranked slice, each row tagged
                // with its rank-key tuple. No writer mutation, so nothing to
                // flush — the cross-shard coordinator k-way merges the
                // `{ rows, hasMore }` slices from every shard into one page.
                const result = await this.runShardRankPage(parseRankPageArgs(args));

                return adminResponse(result);
            }

            if (functionPath === ADMIN_FUNCTIONS.cdcSync) {
                // Read-only: page this shard's change-data-capture log past the
                // caller's per-shard cursor. The coordinator collects each
                // shard's `{ changes, cursor }` into one streaming-export batch.
                const result = await this.cdcSyncPage(parseCdcSyncArgs(args));

                return adminResponse(result);
            }

            if (functionPath === ADMIN_FUNCTIONS.applyCdc) {
                // Replay a CDC batch into this shard (point-in-time recovery).
                // The writer mutates rows, so flush touched tables afterward.
                const result = await this.runShardApplyCdc(parseApplyCdcArgs(args));

                await this.flushChangedTables();

                this.recordAudit(args, "applyCdc", { detail: { applied: result.applied } });

                return adminResponse(result);
            }

            if (functionPath === ADMIN_FUNCTIONS.runAs) {
                return this.handleRunAs(args);
            }

            const handled = await this.handleExtraAdminOp(functionPath, args);

            if (handled) {
                return handled;
            }

            return jsonResponse({ error: { code: "UNKNOWN_ADMIN_OP", message: `unknown admin op: ${functionPath}` } }, 404);
        } catch (error: unknown) {
            return this.errorToResponse(error);
        }
    }

    /**
     * Dispatch the side-effecting / non-read admin ops that `handleAdminRpc`
     * doesn't handle inline: the auth-event + mail-capture writes, the search
     * backfill, and the native PITR ops. Returns the op's `Response`, or `undefined` when `functionPath`
     * isn't one of these (so the caller answers 404). Kept out of
     * `handleAdminRpc` to hold that dispatcher under the complexity budget,
     * mirroring `handlePitrAdminOp`.
     */
    private async handleExtraAdminOp(functionPath: string, args: Record<string, unknown>): Promise<Response | undefined> {
        // One `path → handler` lookup rather than an arm per op: each of these is
        // the same shape (take the decoded args, answer a Response), and growing
        // the chain by one `if` per new op is what pushed this dispatcher past
        // its complexity budget.
        const handler = this.simpleAdminHandlers()[functionPath];

        if (handler !== undefined) {
            return handler(args);
        }

        // The three AI-assistant writes share one shape (parse → call → audit →
        // respond), so they dispatch from a map rather than three more arms.
        const aiHandler = this.aiAdminHandlers()[functionPath];

        if (aiHandler !== undefined) {
            return aiHandler(args);
        }

        const triaged = await this.handleIssueTriageOp(functionPath, args);

        if (triaged !== undefined) {
            return triaged;
        }

        // `??` rather than another `if` arm: this method is a long dispatch chain
        // held deliberately at the complexity budget, and each additional arm costs
        // against it (which is why `handleIssueTriageOp` / `handleInspectAdminOp` /
        // `handlePitrAdminOp` exist at all).
        return this.handleInspectAdminOp(functionPath) ?? this.handlePitrAdminOp(functionPath, args);
    }

    /**
     * Serve the argument-free, read-only inspection reads. A sibling of
     * {@link ShardDO.handleIssueTriageOp} / {@link ShardDO.handlePitrAdminOp} for
     * the same reason they exist: `handleExtraAdminOp` is a long `functionPath`
     * chain, and every arm added to it costs a point of cognitive complexity
     * against that method's budget.
     *
     * Synchronous, unlike its siblings — nothing here awaits, because these reads
     * touch only this shard's own SQLite. Returns `undefined` for any path it does
     * not own so the caller keeps walking the chain.
     */
    private handleInspectAdminOp(functionPath: string): Response | undefined {
        if (functionPath === ADMIN_FUNCTIONS.listReactors) {
            return this.handleListReactors();
        }

        return undefined;
    }

    /**
     * Serve the four Issue-triage admin writes — `resolveIssue` / `ignoreIssue`
     * (a status change), `assignIssue` (set/clear an owner), `setIssueSeverity`
     * (tag/clear severity). Each upserts one row in the reserved
     * `__lunora_issue_state__` side table keyed by the Issue's fingerprint
     * `hash`, then re-derives at read time in {@link readErrorIssues}. Returns
     * `undefined` for any path it doesn't own so `handleExtraAdminOp` falls
     * through. Admin-gated by `handleAdminRpc`'s caller (the `LUNORA_ADMIN_TOKEN`
     * bearer); a bad/missing `hash` (or a bad status/severity value) is a 400.
     *
     * The write lands through raw SQL the change-tracker can't observe, so it
     * marks {@link ISSUE_STATE_TABLE} changed and flushes — the live Issues
     * subscription is an admin-wildcard memo that re-runs whenever a flush finds
     * a changed table, so the triage shows up without an unrelated write.
     */
    private async handleIssueTriageOp(functionPath: string, args: Record<string, unknown>): Promise<Response | undefined> {
        const patch = this.parseIssueTriagePatch(functionPath, args);

        if (patch === undefined) {
            return undefined;
        }

        const hash = parseIssueHash(args);
        const updatedBy = typeof args["updatedBy"] === "string" ? args["updatedBy"] : undefined;
        const sql = this.shardHost.sql as unknown as SqlExec;
        const state: IssueState = upsertIssueState(sql, hash, patch, Date.now(), updatedBy);

        this.recordChangedTable(ISSUE_STATE_TABLE);
        await this.flushChangedTables();

        this.recordAudit(args, functionPath.slice(ADMIN_FUNCTION_PREFIX.length), { detail: { ...patch, hash } });

        return adminResponse({ state });
    }

    /**
     * Map an Issue-triage admin path to the `IssueStatePatch` it applies, or
     * `undefined` when the path isn't a triage write. `assignIssue`/
     * `setIssueSeverity` accept an explicit `null` to CLEAR the field (unassign /
     * untag); a missing or malformed value is a 400 rather than a silent no-op.
     */
    // eslint-disable-next-line class-methods-use-this -- kept an instance method for symmetry with the other `parse*`/handler seams
    private parseIssueTriagePatch(functionPath: string, args: Record<string, unknown>): IssueStatePatch | undefined {
        if (functionPath === ADMIN_FUNCTIONS.resolveIssue) {
            return { status: "resolved" };
        }

        if (functionPath === ADMIN_FUNCTIONS.ignoreIssue) {
            return { status: "ignored" };
        }

        if (functionPath === ADMIN_FUNCTIONS.assignIssue) {
            // Assigning implicitly reopens (someone owns it now); the two moves stay one round-trip.
            return { assignee: parseAssigneeArgument(args), status: "open" };
        }

        if (functionPath === ADMIN_FUNCTIONS.setIssueSeverity) {
            return { severity: parseSeverityArgument(args) };
        }

        return undefined;
    }

    /**
     * `__lunora_admin__:backfillSearch` — index the rows that predate this
     * shard's `.searchIndex()` declarations, `maxPages` pages at a time.
     *
     * Bounded rather than run-to-completion because a DO request has a CPU and
     * wall-clock budget, and the tables `staged: true` exists for are precisely
     * the ones a single unbounded walk cannot finish. Progress is durable, so an
     * operator drives it with repeated calls until `done` — `lunora run
     * '__lunora_admin__:backfillSearch' --args '{"maxPages":20}'` needs no new
     * CLI surface. Admin-gated by `handleAdminRpc`'s caller.
     */
    private handleBackfillSearch(args: Record<string, unknown>): Response {
        // ABSENT means "no cap" for search — a small shard finishes in one call.
        // (`backfillVectors` defaults to ONE page instead: each of its rows is a
        // remote call.)
        const budget = parseMaxPages(args, "backfillSearch", Number.POSITIVE_INFINITY);

        if ("rejection" in budget) {
            return budget.rejection;
        }

        const result = this.runShardSearchBackfill(budget);

        this.recordAudit(args, "backfillSearch", { detail: { done: result.done, pages: result.pages } });

        return adminResponse(result);
    }

    /**
     * Append `task` to the after-commit chain and return its link. The link never
     * rejects (`task` must not), and clears {@link ShardDO.afterCommitStalled}
     * once the chain has drained to it with nothing queued behind.
     */
    private linkAfterCommit(task: () => Promise<void>): Promise<void> {
        const link: Promise<void> = this.afterCommitTail.then(async () =>
            task().finally(() => {
                if (this.afterCommitTail === link) {
                    this.afterCommitStalled = false;
                }
            }),
        );

        this.afterCommitTail = link;
        this.unfinishedAfterCommitLinks += 1;

        const finished = (): void => {
            this.unfinishedAfterCommitLinks -= 1;
        };

        // Observed here only to count; every caller still gets `link` and its outcome.
        link.finally(finished).catch(() => undefined);

        return link;
    }

    /**
     * `__lunora_admin__:backfillVectors` — embed the rows that predate this
     * shard's vector indexes (or a change to one) into Vectorize.
     *
     * Bounded by default, unlike `backfillSearch`: every row is a remote embed plus
     * a Vectorize upsert per index, so even a modest table cannot be embedded in
     * one request. Absent `maxPages` runs ONE page, and more than the engine's
     * per-call page ceiling is refused; the caller repeats until `done` —
     * `lunora run '__lunora_admin__:backfillVectors' --args '{"maxPages":5}'`. `restart: true` re-embeds every vectorized table from the
     * top, for a change the recorded profile cannot see (an `embed` swap with no
     * declared `model`, a Shape B `select`/`metadata` edit). Admin-gated by
     * `handleAdminRpc`'s caller.
     */
    private async handleBackfillVectors(args: Record<string, unknown>): Promise<Response> {
        const rawRestart = args["restart"];
        const budget = parseMaxPages(args, "backfillVectors", VECTOR_BACKFILL_MAX_PAGES);

        if ("rejection" in budget) {
            return budget.rejection;
        }

        // Strict for the same reason as `maxPages`: `restart` re-embeds whole
        // tables, so `"false"` must not read as yes.
        if (rawRestart !== undefined && typeof rawRestart !== "boolean") {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "backfillVectors: restart must be a boolean" } }, 400);
        }

        if (this.vectorBackfillRunning) {
            return jsonResponse(
                { error: { code: "CONFLICT", message: "backfillVectors: a backfill is already running on this shard; retry once it returns" } },
                409,
            );
        }

        this.vectorBackfillRunning = true;

        let result: VectorBackfillProgress;

        try {
            result = await this.runShardVectorBackfill({ ...budget, ...(rawRestart === true ? { restart: true } : {}) });
        } finally {
            this.vectorBackfillRunning = false;
        }

        this.recordAudit(args, "backfillVectors", {
            detail: { done: result.done, error: result.error, failed: result.failed, pages: result.pages, restart: rawRestart === true, rows: result.rows },
        });

        // A page that failed as a whole (embedder or Vectorize unreachable) is a
        // 503 the caller retries — but the progress made before it still counts,
        // so it rides along instead of being thrown away.
        if (result.error !== undefined) {
            return jsonResponse({ error: { code: "SERVICE_UNAVAILABLE", message: `backfillVectors: ${result.error}` }, result }, 503);
        }

        return adminResponse(result);
    }

    /**
     * Record one app-level auth attempt for the auth-failure SLO (PLAN3 §2.3).
     * The worker calls this fire-and-forget (via `waitUntil`) after a top-level
     * `/api/auth/*` ATTEMPT route returns, so it never blocks or fails the auth
     * response. `outcome` is validated up front (400 `BAD_REQUEST` on a bad
     * value); the durable upsert itself is best-effort — a SQL failure is
     * swallowed so the SLO signal is simply absent rather than turning the
     * recording call into an error. Admin-gated by `handleAdminRpc`'s caller.
     */
    private handleRecordAuthEvent(args: Record<string, unknown>): Response {
        const parsed = parseRecordAuthEventArgs(args);

        try {
            recordAuthEvent(this.shardHost.sql, { outcome: parsed.outcome, ts: Date.now() });
        } catch {
            // Best-effort: a metrics write must never fail the call.
        }

        return adminResponse({ recorded: true });
    }

    /**
     * Audit the halves of an admin import that never reach a shard — the
     * `.global()` rows and the `$auth`/`$kv`/`$storage` sections — into this
     * shard's log. The worker sends them to the default shard under the
     * importer's own headers, so the entry sits beside that shard's
     * `importShard` entry, attributed to the same user, in the Studio Audit tab.
     */
    private handleRecordImportAudit(args: Record<string, unknown>): Response {
        const parsed = parseRecordImportAuditArgs(args);

        this.recordAudit(args, parsed.op, { detail: parsed.detail });

        return adminResponse({ recorded: true });
    }

    /**
     * Append one container lifecycle event to the in-memory {@link LogBuffer}
     * the `getLogs` admin RPC reads, so a start/stop/error on a Container DO
     * surfaces in the Studio Logs panel — not just the dev terminal. The
     * Container DO pushes this best-effort (its `console` print stays the source
     * of truth), so a missing/garbage envelope is rejected up front (400) rather
     * than corrupting the buffer. Mapped to `functionPath: "container:<name>"` so
     * the panel renders it alongside `ctx.log` lines. Admin-gated by
     * `handleAdminRpc`'s caller (the same `LUNORA_ADMIN_TOKEN` bearer as every
     * other admin write).
     *
     * An `error`-level lifecycle event (a crash/`onError`, or a non-zero-exit
     * `stop`) is ALSO appended as an `error`-outcome row to the durable
     * `__lunora_reqlog__` — the same readout `getIssues` groups over — so a
     * crash-looping container folds into the Issues list right beside Worker
     * errors (they share the `fingerprintError` hash over `functionPath ::
     * bucket(message)`). The in-memory buffer stays the live Logs feed; the
     * durable row is what survives hibernation for triage.
     */
    private async handleRecordContainerEvent(args: Record<string, unknown>): Promise<Response> {
        const entry = parseRecordContainerEventArgs(args);

        this.logs.push(entry);

        // A crash is either an explicit `error`-level event (an `onError`) OR a
        // `stop` that exited non-zero — the normal crash-loop signal. The exit
        // code rides the `stop` message as `(exit <n>)` and is parsed onto
        // `entry.exitCode`; a `stop` is always `level: "info"`, so without the
        // exit-code arm the common crash path would never fold into Issues (only
        // `onError` would), contradicting this method's contract.
        const crashed = entry.level === "error" || (entry.exitCode !== undefined && entry.exitCode !== 0);

        if (crashed) {
            const logEntry: AppendRequestLogEntry = {
                durationMs: 0,
                errorMessage: entry.message,
                functionPath: entry.functionPath,
                outcome: "error",
                shardKey: this.runner.shardKey,
                ts: entry.timestamp,
            };

            // Shared seam with `recordRequestLog` — persists the durable row AND
            // streams the Logpush event, so a container crash reaches external
            // sinks like every other error (best-effort throughout).
            const deferred = this.persistRequestLog(logEntry, this.requestLogConfig());

            // The row lands through raw SQL the change-tracker can't observe, and
            // a container push carries no other write — so without this the live
            // `getIssues`/`getLogs` subscriptions (admin-wildcard memos, re-run
            // only when a flush finds a changed table) would show the crash only
            // once some unrelated write happened to flush. A row the host refused
            // and put back is marked by the retry that writes it instead.
            if (!deferred) {
                this.recordChangedTable(REQUEST_LOG_TABLE);
            }
            await this.flushChangedTables();
        }

        return adminResponse({ recorded: true });
    }

    /**
     * Serve the `__lunora_admin__:runAs` admin RPC — the studio's "Run as
     * identity" tool. Dispatches the target `functionPath` through the normal
     * `handleRpc` path while the per-request identity is forged to the supplied
     * `userId`/`identity`, so the function (and any RLS middleware it uses)
     * observes that user instead of the admin caller.
     *
     * SECURITY. This op is reachable only after `handleAdminRpc`'s
     * `adminCaller` bearer check (the `LUNORA_ADMIN_TOKEN` gate), so an
     * unauthenticated caller can never forge an identity. The inbound
     * `x-lunora-userid`/`x-lunora-identity` headers the runtime sets are
     * overwritten here for the duration of the dispatch and restored after, so
     * the forge can't leak into a later request. The target path is validated to
     * be a non-admin function, so it can't be used to re-enter the admin plane.
     * And the dispatch runs under the admin plane's own request scope
     * ({@link ShardDO.withAdminRequestScope}) — the identity is the only thing
     * forged here, never the system flag or the mutation-replay fields, which
     * would otherwise be whatever a concurrent `/rpc` happened to leave behind.
     *
     * Callers: the studio surfaces it behind a loopback-dev gate (`runAsIdentity`),
     * and `lunora run --as` dispatches through it from the CLI. That gate was
     * always UI-only — the server-side authority is, and remains, the admin
     * bearer check above.
     */
    private async handleRunAs(args: Record<string, unknown>): Promise<Response> {
        const parsed = parseRunAsArgs(args);

        // No IP, deliberately. The admin branch of `fetch` answers before
        // `beginDispatch`, so `x-lunora-client-ip` is never read on this path and
        // `currentRequestIp` holds either nothing or a concurrently-parked
        // `/rpc`'s address — the admin request scope clears it for exactly that
        // reason. The identity is forged here; an IP would be borrowed.
        const result = await this.withSensitiveScope(parsed.functionPath, parsed.args, (sensitive) =>
            this.withRequestIdentity(parsed.userId, parsed.identity, undefined, () =>
                this.handleRpc(parsed.functionPath, parsed.args, undefined, undefined, undefined, sensitive),
            ),
        ).catch(async (error: unknown) => {
            await this.flushAfterDispatch("runAs:flush");

            throw error;
        });

        // The forged dispatch may have written through the writer (a mutation run
        // as the user); flush touched tables so live subscribers re-run, matching
        // the normal `/rpc` dispatch path.
        await this.flushChangedTables();

        this.recordAudit(args, "runAs", { detail: { functionPath: parsed.functionPath, runAsUserId: parsed.userId } });

        return adminResponse(result);
    }

    /**
     * Drain the tables a dispatch outside `/rpc` recorded, however it ended: a `.global()` write
     * reached D1 before the throw and is not undone by the Durable Object's rollback, and a
     * rolled-back table only costs a re-read of committed state. A flush failure is recorded,
     * never thrown, so it cannot replace the dispatch's own outcome.
     */
    private async flushAfterDispatch(tag: string): Promise<void> {
        await this.flushChangedTables().catch((error: unknown) => {
            this.recordShapeError(tag, error);
        });
    }

    /* eslint-disable no-secrets/no-secrets -- reserved admin RPC names are framework constants, not credentials */

    /**
     * Resolve a declared workflow's runtime binding handle. Looks the
     * `exportName` up in {@link workflowsMetadata} (the codegen subclass's
     * statically-discovered list) to find its export key (the generated class
     * name), then reads it off this shard's `ctx.exports` — or `env`, on a host
     * without workflow exports — and validates it carries the `create`/`get`
     * methods. A bad export name or a missing/malformed binding throws a 400
     * `LunoraError` so the studio surfaces an actionable message instead of a
     * generic 500.
     */
    private declaredWorkflowHandle(exportName: string): WorkflowBindingHandle {
        const metadata = this.workflowsMetadata().workflows.find((workflow) => workflow.exportName === exportName);

        if (!metadata) {
            throw new LunoraError("BAD_REQUEST", `workflow "${exportName}" is not declared`);
        }

        const binding = resolveWorkflowHandle<WorkflowBindingHandle>(this.env, this.state.exports, metadata.className, ["create", "get"]);

        if (binding === undefined) {
            throw new LunoraError("BAD_REQUEST", `workflow "${metadata.className}" is not available on this deployment`);
        }

        return binding;
    }

    /**
     * Serve `__lunora_admin__:createWorkflowInstance` — the studio's "Start
     * instance" button. Resolves the declared workflow's binding and
     * calls `.create({ id?, params })`, returning the new instance's id and initial
     * status. No SQLite write happens (workflows are not Durable Objects and hold
     * no shard state), so this only records an audit entry — there's nothing to
     * flush. Admin-gated by `handleAdminRpc`'s caller.
     */
    private async handleCreateWorkflowInstance(args: Record<string, unknown>): Promise<Response> {
        const parsed = parseCreateWorkflowInstanceArgs(args);
        const binding = this.declaredWorkflowHandle(parsed.exportName);

        const instance = await binding.create({ id: parsed.id, params: parsed.params });
        const snapshot = await instance.status();
        const result: CreateWorkflowInstanceResult = { id: instance.id, status: toWorkflowInstanceState(snapshot.status) };

        this.recordAudit(args, "createWorkflowInstance", { id: instance.id, detail: { exportName: parsed.exportName } });

        return adminResponse(result);
    }

    /**
     * Serve `__lunora_admin__:getWorkflowInstanceStatus` — the studio's instance
     * observer. Resolves the workflow binding, fetches the instance handle by id,
     * and reports its current status plus output/error when present. Read-only:
     * inspecting an instance mutates no shard state, so nothing is flushed or
     * audited. Admin-gated by `handleAdminRpc`'s caller.
     */
    private async handleGetWorkflowInstanceStatus(args: Record<string, unknown>): Promise<Response> {
        const parsed = parseGetWorkflowInstanceStatusArgs(args);
        const binding = this.declaredWorkflowHandle(parsed.exportName);

        const instance = await binding.get(parsed.id);
        const snapshot = await instance.status();
        const result: WorkflowInstanceStatusResult = {
            error: toWorkflowInstanceError(snapshot.error),
            id: parsed.id,
            output: snapshot.output,
            status: toWorkflowInstanceState(snapshot.status),
        };

        return adminResponse(result);
    }

    /**
     * Serve `__lunora_admin__:sendWorkflowEvent` — the studio's "Send event"
     * form: deliver `{ type, payload }` to a waiting instance through the
     * binding's `instance.sendEvent`, parsing the payload with the declared
     * definition first, as `ctx.workflows.sendEvent` does: the receiver has
     * already consumed the event when its parse fails, so an unparsed payload
     * would fail the instance permanently. Audited, since it moves a running
     * workflow forward. Admin-gated by `handleAdminRpc`'s caller.
     */
    private async handleSendWorkflowEvent(args: Record<string, unknown>): Promise<Response> {
        const parsed = parseSendWorkflowEventArgs(args);
        const binding = this.declaredWorkflowHandle(parsed.exportName);
        const definition = await this.workflowEvent(parsed.type);

        if (definition === undefined) {
            const known = this.workflowsMetadata().eventTypes ?? [];
            const suffix = known.length === 0 ? "no events are declared" : `known types: ${known.map((type) => JSON.stringify(type)).join(", ")}`;

            throw new LunoraError(
                "BAD_REQUEST",
                `sendWorkflowEvent: no \`defineWorkflowEvent\` export declares type ${JSON.stringify(parsed.type)} (${suffix})`,
            );
        }

        let payload: unknown;

        try {
            payload = definition.payload.parse(parsed.payload);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);

            throw new LunoraError("BAD_REQUEST", `sendWorkflowEvent: event ${JSON.stringify(parsed.type)} payload validation failed: ${message}`);
        }

        const instance = await binding.get(parsed.id);

        if (typeof instance.sendEvent !== "function") {
            throw new LunoraError("BAD_REQUEST", `workflow "${parsed.exportName}" instances do not accept events on this deployment`);
        }

        await instance.sendEvent({ payload, type: parsed.type });

        // The event is already delivered; a failed audit write must not read as a failed send, or a retry would deliver it twice.
        try {
            this.recordAudit(args, "sendWorkflowEvent", { id: parsed.id, detail: { exportName: parsed.exportName, type: parsed.type } });
        } catch (error: unknown) {
            // eslint-disable-next-line no-console -- server-side diagnostic: the event was delivered, only its audit entry was lost
            console.error("[@lunora/do] sendWorkflowEvent audit write failed; the event was delivered:", error);
        }

        return adminResponse({ sent: true });
    }
    /* eslint-enable no-secrets/no-secrets */

    /**
     * Run one reactor dispatch and record what it did.
     *
     * Split out of {@link ShardDO.dispatchReactors} so that loop stays inside the
     * complexity budget. The three-way split is the contract: a successful
     * dispatch advances the baseline AND a counter, a failure advances only the
     * counter (its baseline must stay put so the next flush retries it), and BOTH
     * flush afterwards.
     */
    private async dispatchOneReactor(sqlHandle: SqlExec, path: string, previousDigest: string | undefined): Promise<void> {
        try {
            const outcome = await this.runReactor(path, previousDigest);

            if (outcome !== undefined) {
                writeReactorState(sqlHandle, path, {
                    digest: outcome.digest,
                    now: Date.now(),
                    // `ran` distinguishes the two non-failure outcomes an operator
                    // needs to tell apart: the handler fired, or `select` re-ran and
                    // the digest matched so it did not. A high suppressed:runs ratio
                    // is the signal that a reactor is watching more than it needs to.
                    result: outcome.ran ? "ran" : "suppressed",
                    // The sentinel is stripped for the same reason the delta frame
                    // strips it (see `pushSubscriptionData`): `tables` is persisted
                    // in `__reactor_state` and rendered as the reactor's watched-table
                    // list in the Studio, so a reactor that read `ctx.kv` would show an
                    // internal marker to an operator. Inert either way —
                    // `reactorNeedsRun` intersects against a changed-table set the
                    // sentinel can never be in — but it is not a name to publish.
                    tables: outcome.tables.filter((dep) => dep !== UNVOUCHABLE_DEP),
                });
            }
        } catch (error: unknown) {
            // Report FIRST. The counter write below goes through `runDrizzle` and
            // throws on a SQL failure — and a reactor that threw because storage is
            // unhealthy is exactly the condition that makes this bookkeeping write
            // fail too. Ordered the other way, that second throw would swallow the
            // reason the reactor failed, escape `dispatchReactors`, and abort the
            // whole refresh drain mid-loop.
            this.recordReactorError(path, error);

            // Baseline deliberately NOT advanced — a reactor that threw has not
            // observed this result, so the next flush must offer it again — but the
            // counter and message ARE recorded, which is the whole reason
            // `writeReactorState` takes an outcome rather than a row.
            //
            // Best-effort, like every other durable bookkeeping write on a
            // background path here (`persistIdempotentResult`, `saveShapePokeCursor`,
            // `saveGlobalSnapshot`): losing a counter is not worth failing the drain
            // that other reactors and every live subscriber are waiting on.
            try {
                writeReactorState(sqlHandle, path, {
                    error: error instanceof Error ? error.message : String(error),
                    now: Date.now(),
                    result: "error",
                });
            } catch (writeError: unknown) {
                this.recordReactorError(path, writeError);
            }
        } finally {
            // A reactor's handler writes through `ctx.db`, which only STAGES the
            // touched tables (`recordChangedTable`) — the request path is what
            // normally flushes them, and a reactor has no request. Without this, a
            // reactor's writes would sit unflushed until some unrelated RPC came
            // along: no subscriber would see them, and the cascade that lets an
            // actor advance a state machine would never happen.
            //
            // Safe inside the drain: `flushChangedTables` sees `refreshInFlight` and
            // merges into THIS drain's pending set rather than starting a second one,
            // so the loop simply gets another pass. In the `catch` case the reactor's
            // transaction already rolled back, so at worst this stages a table whose
            // re-run finds nothing changed — the same outcome a failed RPC mutation
            // produces today.
            await this.flushChangedTables();
        }
    }

    /**
     * Claim one run against a reactor's per-drain convergence budget.
     *
     * Split out of {@link ShardDO.dispatchReactors} so that loop stays inside the
     * complexity budget, and because the "log exactly once" bookkeeping is fiddly
     * enough to deserve naming: the counter is advanced one step PAST the ceiling
     * on the first refusal, so the error is recorded once per drain rather than on
     * every subsequent pass — a non-converging reactor would otherwise flood the
     * very log ring that reports it.
     * @returns `true` when the reactor may run; `false` when its budget is spent.
     */
    private claimReactorBudget(path: string, runs: Map<string, number>): boolean {
        const used = runs.get(path) ?? 0;

        if (used < ShardDO.MAX_REACTOR_RUNS_PER_DRAIN) {
            runs.set(path, used + 1);

            return true;
        }

        if (used === ShardDO.MAX_REACTOR_RUNS_PER_DRAIN) {
            runs.set(path, used + 1);
            this.recordReactorError(
                path,
                new Error(
                    `reactor did not converge: ran ${String(ShardDO.MAX_REACTOR_RUNS_PER_DRAIN)} times in one refresh drain and its watched read kept changing. Its handler is rewriting what its own select observes; stopped for this drain.`,
                ),
            );
        }

        return false;
    }

    /**
     * Serve `__lunora_admin__:listReactors` — the studio's read-only Reactors
     * panel.
     *
     * Joins the generated manifest against `__reactor_state` rather than reading
     * either alone. The manifest alone cannot say whether a reactor is doing
     * anything; the state table alone cannot show a reactor that has been
     * declared but never dispatched — and "declared, never run" is exactly the
     * state an operator is looking for when a reactor appears not to work. The
     * join makes both visible, with the manifest as the authoritative roster.
     *
     * Read-only: a reactor listing mutates no shard state, so nothing is flushed
     * or audited. Admin-gated by `handleAdminRpc`'s caller.
     */
    private handleListReactors(): Response {
        const states = new Map<string, ReactorState>(listReactorStates(this.sql as SqlExec).map((entry) => [entry.path, entry.state] as const));

        // Named `stored` rather than `state` because `ShardDO.state` is the Durable
        // Object handle, and the row also carries a `state` FIELD in the response.
        const reactors: ReactorMetadata[] = this.lifecycleHookPaths("reactor").map((path) => {
            const stored = states.get(path);

            if (stored === undefined) {
                return { errors: 0, path, runs: 0, state: "idle", suppressed: 0 };
            }

            return {
                errors: stored.stats.errors,
                ...(stored.lastError === undefined ? {} : { lastError: stored.lastError }),
                ...(stored.lastRanAt === 0 ? {} : { lastRanAt: stored.lastRanAt }),
                path,
                runs: stored.stats.runs,
                // `failing` reads the LAST dispatch, not the lifetime count: a
                // reactor that failed once a week ago and has run cleanly since is
                // active, not failing. `lastError` is retained either way so the
                // panel can still show what went wrong.
                state: stored.lastError === undefined ? "active" : "failing",
                suppressed: stored.stats.suppressed,
                ...(stored.tables === undefined ? {} : { tables: stored.tables }),
            };
        });

        return adminResponse({ reactors });
    }

    /**
     * Serve `__lunora_admin__:listFlags` — the studio's read-only Flags page.
     * Evaluates every statically-discovered feature flag under an optional
     * `args.context` targeting context (the studio's editable context editor)
     * via the {@link evaluateFlags} hook, which the codegen subclass overrides
     * with live OpenFeature evaluation. Read-only: a flag lookup mutates no shard
     * state, so nothing is flushed or audited. Admin-gated by `handleAdminRpc`'s
     * caller.
     */
    private async handleListFlags(args: Record<string, unknown>): Promise<Response> {
        const rawContext = args.context;
        const context =
            typeof rawContext === "object" && rawContext !== null && !Array.isArray(rawContext) ? (rawContext as Record<string, unknown>) : undefined;
        const result = await this.evaluateFlags(context);

        return adminResponse(result);
    }

    /**
     * Run the admin plane's `run()` under its OWN per-request scope, restoring
     * whatever was there on the way out.
     *
     * The admin branch of `fetch` returns before `beginDispatch`, so every field
     * that call would have stamped is left holding the last `/rpc`'s values. Two
     * of them are load-bearing. `currentRequestSystem` is the flag the generated
     * `handleRpc` gates `internal` functions on (`registered.visibility ===
     * "internal" && !this.isSystemDispatch()`), and `runAs` dispatches straight
     * through that gate — so an `x-lunora-system: 1` request that is parked on an
     * await while an admin call arrives lends it the system bit. The replay fields
     * (`currentRequestMutationId` / `currentRequestClientId` / `currentMutatorClass`)
     * are the other: `commitMutationBookkeeping` reads them off `this`, so a
     * mutation dispatched through `runAs` could commit a dedup row and advance a
     * client watermark under the parked request's identity.
     *
     * `currentRequestIdentity` is the third, and the sharpest: it is the claims
     * object RLS grants roles from, so a `runAs` dispatch that inherited a parked
     * `/rpc`'s claims would evaluate row policies as that caller's role and tenant.
     *
     * `currentRequestIp` and `currentRequestTraceparent` are the remainder, and
     * are cleared rather than carried for the same reason: the admin plane
     * genuinely has neither to offer (nothing on this branch reads either header),
     * so leaving them alone would let a `runAs` dispatch run — and log, and
     * rate-limit — under a parked `/rpc`'s address, and file its container spans
     * under that request's trace. `undefined` is the honest answer for both.
     *
     * Restoring rather than clearing on exit is deliberate: an admin call is a
     * guest on a thread another dispatch may own, and clearing would take that
     * dispatch's scope with it. (The `/rpc` tail re-pins its own scope after every
     * await regardless — see `captureRequestScope`'s call site.)
     *
     * The gate is the admin bearer token either way, which already permits
     * `runSql`/`writeRow`/`clearTable`; this closes a gate that does not hold, not
     * a path past the trust boundary.
     */
    private async withAdminRequestScope<R>(run: () => Promise<R>): Promise<R> {
        const previousScope = this.captureRequestScope();
        const previousBookkeeping = this.mutationBookkeeping;

        this.currentRequestBookmark = undefined;
        this.currentResponseBookmark = undefined;
        this.currentRequestUserId = undefined;
        this.currentRequestIdentity = undefined;
        this.currentRequestClientId = undefined;
        this.currentRequestClientSeq = undefined;
        this.currentRequestBaselineSeq = undefined;
        this.currentRequestIp = undefined;
        this.currentRequestOrigin = undefined;
        this.currentRequestMutationId = undefined;
        this.currentMutatorClass = undefined;
        this.mutationBookkeeping = undefined;
        this.currentRequestSampleErrors = undefined;
        this.currentRequestSystem = false;
        this.currentRequestTraceparent = undefined;

        try {
            return await run();
        } finally {
            this.restoreRequestScope(previousScope);
            this.mutationBookkeeping = previousBookkeeping;
        }
    }

    /**
     * Run `run()` with the per-request identity pinned to (`userId`, `identity`),
     * then restore the prior values in a `finally` (even if `run()` throws), so the
     * forced identity can never leak into a later dispatch on this DO instance. The
     * generated `buildCtx` reads identity via `getCurrentUserId`/`getCurrentIdentity`,
     * so pinning the fields around the call makes the dispatched function observe the
     * chosen identity without threading it through the generated signature.
     *
     * Two callers, and they do NOT share a safety argument.
     *
     * {@link handleRunAs} (pins a forged user — the dev "Run as identity" tool)
     * runs synchronously on the request thread with no intervening concurrent
     * dispatch, so the shared field is uncontended for its whole window.
     *
     * {@link dispatchLifecycle} runs from `webSocketClose` (a hibernation close
     * handler that carries no request of its own) and from the `connect`
     * envelope — exactly the deferred/interleaved contexts where a concurrent
     * `/rpc` CAN interleave. What keeps it correct today is downstream, not here:
     * the generated `buildCtx` reads `getCurrentUserId`/`getCurrentIdentity`
     * synchronously when it constructs the ctx, and the `/rpc` tail re-pins the
     * request scope after its own await. A hook path that read the field back
     * after an await would observe the other dispatch's identity, and the
     * `finally` here would then restore values captured before that interleaving.
     *
     * `ip` is scoped here on the same terms as `userId`/`identity`, and inherits
     * the same accepted limitation rather than a new one: for the width of a
     * lifecycle hook the shared field holds the SOCKET's address, so a concurrent
     * `/rpc` whose `buildCtx` runs inside that window reads it as its own. Stated
     * rather than closed, because closing it is not an `ip` change — it means
     * threading the whole caller context into `handleRpc` so the hook's ctx never
     * touches the shared fields at all, which is a signature change across
     * codegen and moves all three fields at once. The `/rpc` tail re-pins its own
     * scope (`ip` and the claims included, since {@link RequestScope} carries
     * both) after every await, so the exposure is bounded by that window and does
     * not survive it.
     *
     * Subscriptions deliberately do NOT use this primitive at all: they thread an
     * explicit {@link SubscriptionIdentity} into `executeSubscription` by value,
     * which is the pattern to reach for when a new deferred caller appears — and
     * the pattern to convert lifecycle dispatch to, when someone does.
     */
    private async withRequestIdentity<R>(
        userId: string | undefined,
        identity: Record<string, unknown> | undefined,
        ip: string | undefined,
        run: () => Promise<R> | R,
    ): Promise<R> {
        const previousUserId = this.currentRequestUserId;
        const previousIdentity = this.currentRequestIdentity;
        const previousIp = this.currentRequestIp;

        this.currentRequestUserId = userId;
        this.currentRequestIdentity = identity;
        this.currentRequestIp = ip;

        try {
            return await run();
        } finally {
            this.currentRequestUserId = previousUserId;
            this.currentRequestIdentity = previousIdentity;
            this.currentRequestIp = previousIp;
        }
    }

    /**
     * Capture one outbound message into the dev mail catcher (`mail-catcher.ts`).
     * `@lunora/mail`'s capture transport POSTs each rendered, validated send here
     * (fire-and-forget) so the studio's Mail inbox shows it. Admin-gated by
     * `handleAdminRpc`'s caller, so only a request bearing `LUNORA_ADMIN_TOKEN`
     * can record — and the worker only ever calls this when the capture transport
     * is wired (dev). Validates the payload (400 on a bad shape) and returns the
     * generated id.
     *
     * Note: the gate is the admin token alone — the same trust boundary that
     * already protects every other admin write (`writeRow`, `clearTable`,
     * `deleteRows`, `runSql`). A token holder can already mutate the shard
     * arbitrarily, so a token-gated mailbox insert adds no new privilege; the DO
     * has no signal for "capture is active", so an inert-unless-capture guard
     * isn't enforced here (an accepted relaxation of plan 011's STOP condition).
     */
    private handleRecordMail(args: Record<string, unknown>): Response {
        const parsed = parseRecordMailArgs(args);
        const result = recordCapturedMail(this.shardHost.sql, parsed, Date.now());

        return adminResponse(result);
    }

    /** Empty the dev mail-catcher inbox (studio "clear inbox" action). Admin-gated by the caller. */
    private handleClearCapturedMail(): Response {
        const result = clearCapturedMail(this.shardHost.sql);

        return adminResponse(result);
    }

    /**
     * Populate the dev mail-catcher inbox with one synthetic message (studio
     * "Send test" button) so the inbox can be exercised in one click. Builds the
     * message via {@link buildTestMailInput} (validating the optional `to`) and
     * records it through the same `recordCapturedMail` path as a real capture.
     * Admin-gated by `handleAdminRpc`'s caller.
     */
    private handleSendTestMail(args: Record<string, unknown>): Response {
        const input = buildTestMailInput(args);
        const result = recordCapturedMail(this.shardHost.sql, input, Date.now());

        return adminResponse(result);
    }

    /**
     * Serve `__lunora_admin__:recordQueueMessage` — the capture sink the generated
     * worker `queue()` handler (via `@lunora/queue`'s `dispatchQueueBatch`) posts
     * every consumed message batch to. Records it into the reserved
     * `__lunora_queue_messages` table (bounded, auto-trimmed) so the studio Queues
     * panel shows one unified consumed-message log across every push consumer. Like
     * the mail catcher, the gate is the admin token alone — a token holder can
     * already mutate the shard, so a token-gated capture insert adds no privilege.
     */
    private handleRecordQueueMessage(args: Record<string, unknown>): Response {
        const messages = parseRecordQueueMessageArgs(args);
        const result = recordQueueMessages(this.shardHost.sql, messages, Date.now());

        return adminResponse(result);
    }

    /**
     * Serve `dropOutboxEntry` — cancel a deferred schedule the scheduler never
     * confirmed; see {@link ScheduleOutboxRunner.drop}. Admin-gated by the caller.
     */
    private async handleDropOutboxEntry(args: Record<string, unknown>): Promise<Response> {
        const { id } = parseScheduleOutboxEntryArgs("dropOutboxEntry", args);

        return adminResponse(await this.scheduleOutboxRunner.drop(args, id));
    }

    /**
     * Serve `retryOutboxEntry` — put an entry back on the retry ladder, due now
     * (see {@link ScheduleOutboxRunner.retry}), and arm the poll alarm for now,
     * because nothing else is due to wake a shard whose entries were all parked.
     * Admin-gated by the caller.
     */
    private async handleRetryOutboxEntry(args: Record<string, unknown>): Promise<Response> {
        const { id } = parseScheduleOutboxEntryArgs("retryOutboxEntry", args);
        const now = Date.now();
        const outcome = this.scheduleOutboxRunner.retry(id, now);

        // Not `retried: false`: Studio reads that as "no such entry", and this one exists and is
        // retryable as soon as the cancel at the scheduler settles.
        if (outcome === "cancelling") {
            this.recordAudit(args, "retryOutboxEntry", { id, detail: { outcome: "refused" } });

            throw new LunoraError("CONFLICT", `retryOutboxEntry: a cancel of "${id}" at the scheduler is still in flight; retry once it settles`, {
                status: 409,
            });
        }

        const retried = outcome === "retried";

        if (retried) {
            // The in-memory alarm time may name a wake the host never delivered (an init
            // that kept failing before the alarm handler cleared it), and `scheduleGlobalPoll`
            // would then skip arming. This wake is the one the row now depends on.
            this.globalPollArmedAt = undefined;
            // Armed before the audit write and rethrown: the row is due now, and if no alarm
            // is armed nothing runs it until the next cold start while "retried" claims otherwise.
            try {
                await this.scheduleGlobalPoll(now, true);
            } catch (error) {
                // The row is already requeued, so the action changed the outbox: audit it as such.
                this.recordAudit(args, "retryOutboxEntry", { id, detail: { outcome: "failed" } });

                throw error;
            }

            this.recordAudit(args, "retryOutboxEntry", { id, detail: { outcome: "applied" } });
        }

        return adminResponse({ retried });
    }

    /** Empty the dev queue consumed-message log (studio "clear log" action). Admin-gated by the caller. */
    private handleClearQueueMessages(): Response {
        const result = clearQueueMessages(this.shardHost.sql);

        return adminResponse(result);
    }

    /**
     * `__lunora_admin__:rebuildCompanions` — forget every aggregate/rank
     * companion's durable rebuild marker, so each one is rebuilt from its source
     * table on its next touch. The way out of a companion that drifted while
     * nothing maintained it: a `wrangler rollback` to a build that predates the
     * marker, with the index undeclared or declared differently there, leaves a
     * marker that still matches on roll-forward. Admin-gated by the caller.
     */
    private handleRebuildCompanions(args: Record<string, unknown>): Response {
        clearCompanionSignatures(this.shardHost.sql);
        this.invalidateCompanionMemo();
        this.recordAudit(args, "rebuildCompanions");

        return adminResponse({ ok: true });
    }

    /**
     * Serve `__lunora_admin__:sendQueueMessage` — the studio's "Send test message"
     * button. Resolves the declared queue's `QUEUE_*` producer binding and calls
     * `.send(body, { delaySeconds?, contentType? })`, or `.sendBatch(...)` when a
     * `batch` array is supplied. No SQLite write happens here (the message is only
     * captured once a consumer processes it), so this only records an audit entry.
     * Admin-gated by `handleAdminRpc`'s caller.
     */
    private async handleSendQueueMessage(args: Record<string, unknown>): Promise<Response> {
        const parsed = parseSendQueueMessageArgs(args);
        const { binding } = this.resolveQueueBinding(parsed.exportName);

        let sent: number;

        if (parsed.batch === undefined) {
            await binding.send(parsed.body, { contentType: parsed.contentType, delaySeconds: parsed.delaySeconds });
            sent = 1;
        } else {
            await binding.sendBatch(
                parsed.batch.map((body) => {
                    return { body, contentType: parsed.contentType, delaySeconds: parsed.delaySeconds };
                }),
            );
            sent = parsed.batch.length;
        }

        this.recordAudit(args, "sendQueueMessage", { detail: { count: sent, exportName: parsed.exportName } });

        return adminResponse({ sent });
    }

    /**
     * Serve `__lunora_admin__:explainIssue` — the Studio Issues panel's opt-in
     * "Explain in plain language" action. The flow itself lives in
     * {@link explainIssue} (`./issue-explainer`); this method only supplies the
     * deployment's `env.AI` binding and records the audit entry. A one-shot async
     * action (never a subscription read) so the model call fires once per click,
     * not on every write-flush. Admin-gated by `handleAdminRpc`'s caller.
     *
     * Audited whenever the model was actually invoked — including the `ai-error`
     * and `empty-response` outcomes, which are the ones that matter for spend and
     * abuse accountability on a billed external call. Only `no-ai-binding` reached
     * no binding at all and so records nothing.
     */
    private async handleExplainIssue(args: Record<string, unknown>): Promise<Response> {
        const result = await explainIssue(await this.aiBinding(), args);

        if (!result.degraded) {
            this.recordAudit(args, "explainIssue", { detail: { groundedId: result.groundedId, model: result.model } });
        } else if (result.reason !== "no-ai-binding") {
            this.recordAudit(args, "explainIssue", { detail: { groundedId: result.groundedId, reason: result.reason } });
        }

        return adminResponse(result);
    }

    /**
     * Serve `__lunora_admin__:aiGenerateSql` — the SQL editor's opt-in
     * natural-language draft / repair.
     *
     * Grounds the prompt in this shard's REAL tables and columns, so the model
     * names things that exist rather than plausible fiction. The engine validates
     * its own output against the same read-only gate `runSql` enforces, so what
     * comes back here is already safe to hand the editor — and is handed over
     * UNEXECUTED regardless.
     *
     * Audited like every other privileged admin action: an AI-drafted statement
     * is still an operator asking the database a question.
     */
    private async handleGenerateSql(args: Record<string, unknown>): Promise<Response> {
        this.ensureMigrated();

        const sql = this.state.storage.sql as unknown as SqlExec;
        // Reuse the same column reader `describeTables` serves the Studio from —
        // a second schema path would be a second thing to keep in step.
        const schema = listTables(sql).map((table) => {
            return { columns: this.tableColumns(table.name).map((column) => column.name), table: table.name };
        });
        const { generateSql } = await loadSqlAssistant();
        const result = await generateSql(await this.aiBinding(), args, schema);

        if (result.degraded) {
            if (result.reason !== "no-ai-binding") {
                this.recordAudit(args, "aiGenerateSql", { detail: { reason: result.reason } });
            }
        } else {
            // The statement itself is recorded: it is what the operator is about
            // to be handed, and an audit trail that omits it explains nothing.
            this.recordAudit(args, "aiGenerateSql", { detail: { sql: result.sql } });
        }

        return adminResponse(result);
    }

    /**
     * Serve `__lunora_admin__:findRelated` — a read-only relation-graph
     * traversal. No `flushChangedTables()`: it writes nothing, so there is
     * nothing for live subscribers to re-run against. Admin-gated by
     * `handleAdminRpc`'s caller.
     */
    private async handleFindRelated(args: Record<string, unknown>): Promise<Response> {
        return adminResponse(await this.runShardFindRelated(parseFindRelatedArgs(args)));
    }

    /**
     * The single-shape admin ops (decode args → Response), keyed by function
     * path. Mostly writes; a read belongs here too when it needs an async,
     * schema-aware writer — `readAdminOp` is synchronous and shared with the
     * live-subscription bridge, so it cannot serve one.
     */
    private simpleAdminHandlers(): Record<string, (args: Record<string, unknown>) => Promise<Response> | Response> {
        return {
            [ADMIN_FUNCTIONS.backfillSearch]: (args) => this.handleBackfillSearch(args),
            [ADMIN_FUNCTIONS.backfillVectors]: (args) => this.handleBackfillVectors(args),
            [ADMIN_FUNCTIONS.findRelated]: (args) => this.handleFindRelated(args),
            [ADMIN_FUNCTIONS.clearCapturedMail]: () => this.handleClearCapturedMail(),
            [ADMIN_FUNCTIONS.clearQueueMessages]: () => this.handleClearQueueMessages(),
            [ADMIN_FUNCTIONS.createAdminToken]: (args) => this.handleCreateAdminToken(args),
            [ADMIN_FUNCTIONS.createWorkflowInstance]: (args) => this.handleCreateWorkflowInstance(args),
            [ADMIN_FUNCTIONS.dropOutboxEntry]: (args) => this.handleDropOutboxEntry(args),
            [ADMIN_FUNCTIONS.explainIssue]: (args) => this.handleExplainIssue(args),
            [ADMIN_FUNCTIONS.getWorkflowInstanceStatus]: (args) => this.handleGetWorkflowInstanceStatus(args),
            [ADMIN_FUNCTIONS.listAdminTokens]: () => adminResponse({ tokens: listAdminTokens(this.shardHost.sql) }),
            [ADMIN_FUNCTIONS.listFlags]: (args) => this.handleListFlags(args),
            [ADMIN_FUNCTIONS.rebuildCompanions]: (args) => this.handleRebuildCompanions(args),
            [ADMIN_FUNCTIONS.recordAuthEvent]: (args) => this.handleRecordAuthEvent(args),
            [ADMIN_FUNCTIONS.recordContainerEvent]: (args) => this.handleRecordContainerEvent(args),
            [ADMIN_FUNCTIONS.recordImportAudit]: (args) => this.handleRecordImportAudit(args),
            [ADMIN_FUNCTIONS.recordMail]: (args) => this.handleRecordMail(args),
            [ADMIN_FUNCTIONS.recordQueueMessage]: (args) => this.handleRecordQueueMessage(args),
            [ADMIN_FUNCTIONS.releaseShardRegistration]: (args) => this.handleReleaseShardRegistration(args),
            [ADMIN_FUNCTIONS.replayQueueMessage]: (args) => this.handleReplayQueueMessage(args),
            [ADMIN_FUNCTIONS.retryOutboxEntry]: (args) => this.handleRetryOutboxEntry(args),
            [ADMIN_FUNCTIONS.revokeAdminToken]: (args) => this.handleRevokeAdminToken(args),
            [ADMIN_FUNCTIONS.sendQueueMessage]: (args) => this.handleSendQueueMessage(args),
            [ADMIN_FUNCTIONS.sendTestMail]: (args) => this.handleSendTestMail(args),
            [ADMIN_FUNCTIONS.sendWorkflowEvent]: (args) => this.handleSendWorkflowEvent(args),
            [ADMIN_FUNCTIONS.verifyAdminToken]: (args) => this.handleVerifyAdminToken(args),
        };
    }

    /** Store a named token's digest. The worker generated the secret; it never reaches this shard. */
    private handleCreateAdminToken(args: Record<string, unknown>): Response {
        const { digest, expiresAt, name } = args;

        if (typeof name !== "string" || !isValidAdminTokenName(name) || typeof digest !== "string" || !SHA256_HEX_RE.test(digest)) {
            throw new LunoraError("BAD_REQUEST", "createAdminToken: expected { name: /^[a-z0-9][a-z0-9_-]{0,63}$/, digest: <sha-256 hex> }", { status: 400 });
        }

        if (expiresAt !== undefined && (typeof expiresAt !== "number" || !Number.isFinite(expiresAt))) {
            throw new LunoraError("BAD_REQUEST", "createAdminToken: `expiresAt` must be an epoch-ms number", { status: 400 });
        }

        if (args.scopes !== undefined && (!Array.isArray(args.scopes) || !args.scopes.every(isAdminTokenScope))) {
            throw new LunoraError("BAD_REQUEST", `createAdminToken: \`scopes\` must be a list of ${ADMIN_TOKEN_SCOPES.join(", ")}`, { status: 400 });
        }

        const scopes = Array.isArray(args.scopes) ? args.scopes : [];

        // The worker picks the issuance's identity so it can place it past every revoked one; a direct
        // root call without one is stamped now.
        const createdAt = typeof args.createdAt === "number" && Number.isSafeInteger(args.createdAt) ? args.createdAt : Date.now();

        if (!createAdminTokenRecord(this.shardHost.sql, { createdAt, digest, expiresAt, name, scopes })) {
            throw new LunoraError("ADMIN_TOKEN_EXISTS", `an admin token named "${name}" already exists — revoke it first`, { status: 409 });
        }

        this.recordAuditAfterTokenChange(args, "createAdminToken", name);

        return adminResponse({ createdAt, name, scopes, ...(expiresAt === undefined ? {} : { expiresAt }) });
    }

    /**
     * The token row is already written when this runs. Failing the call now would
     * lose a new token's only copy of its secret (and its name stays taken), or
     * skip the worker's cache eviction for a revoke, so a lost audit row is logged
     * instead.
     */
    private recordAuditAfterTokenChange(args: Record<string, unknown>, op: string, name: string): void {
        try {
            this.recordAudit(args, op, { id: name });
        } catch (error: unknown) {
            // eslint-disable-next-line no-console -- server-side diagnostic: the token change committed, only its audit entry was lost
            console.error(`[@lunora/do] ${op} audit write failed for "${name}"; the change was applied:`, error);
        }
    }

    private handleRevokeAdminToken(args: Record<string, unknown>): Response {
        if (typeof args.name !== "string" || typeof args.createdAt !== "number") {
            throw new LunoraError("BAD_REQUEST", "revokeAdminToken: expected { name, createdAt }", { status: 400 });
        }

        const revoked = revokeAdminTokenRecord(this.shardHost.sql, args.name, args.createdAt);

        if (revoked) {
            this.recordAuditAfterTokenChange(args, "revokeAdminToken", args.name);
        }

        return adminResponse({ revoked });
    }

    private handleVerifyAdminToken(args: Record<string, unknown>): Response {
        const { digest, name } = args;
        const live = typeof name === "string" && typeof digest === "string" ? verifyAdminTokenDigest(this.shardHost.sql, name, digest, Date.now()) : undefined;

        if (live !== undefined) {
            return adminResponse({ ok: true, ...live });
        }

        return adminResponse({ known: typeof name === "string" && adminTokenExists(this.shardHost.sql, name), ok: false });
    }

    /** The AI-assistant admin writes, keyed by function path. */
    private aiAdminHandlers(): Record<string, (args: Record<string, unknown>) => Promise<Response>> {
        return {
            [ADMIN_FUNCTIONS.aiChartConfig]: async (args) => this.handleAiChartConfig(args),
            [ADMIN_FUNCTIONS.aiCronExpression]: async (args) => this.handleAiCronExpression(args),
            [ADMIN_FUNCTIONS.aiGenerateSql]: async (args) => this.handleGenerateSql(args),
            [ADMIN_FUNCTIONS.aiNameQuery]: async (args) => this.handleAiNameQuery(args),
            [ADMIN_FUNCTIONS.aiTableFilter]: async (args) => this.handleAiTableFilter(args),
        };
    }

    /**
     * Serve `__lunora_admin__:aiNameQuery` — a title and one-line description for
     * a saved SQL query, drafted from the statement itself.
     *
     * A DEFAULT the operator edits and accepts; the studio's query library is
     * browser-local, so nothing here writes anything. Grounded in the statement
     * alone — it already names every table and column it touches.
     */
    private async handleAiNameQuery(args: Record<string, unknown>): Promise<Response> {
        const { generateQueryName } = await loadSqlAssistant();
        const result = await generateQueryName(await this.aiBinding(), args);

        if (result.degraded && result.reason !== "no-ai-binding") {
            this.recordAudit(args, "aiNameQuery", { detail: { reason: result.reason } });
        }

        return adminResponse(result);
    }

    /**
     * Serve `__lunora_admin__:aiCronExpression` — a Cloudflare Cron Trigger
     * expression from a described schedule.
     *
     * The engine validates the answer against the deployable 5-field grammar
     * before returning it, so an expression `wrangler deploy` would reject never
     * reaches the operator. Read-only in every sense: cron triggers are compiled
     * into the worker, and the studio only offers the expression to copy.
     */
    private async handleAiCronExpression(args: Record<string, unknown>): Promise<Response> {
        const { generateCron } = await loadSqlAssistant();
        const result = await generateCron(await this.aiBinding(), args);

        if (result.degraded && result.reason !== "no-ai-binding") {
            this.recordAudit(args, "aiCronExpression", { detail: { reason: result.reason } });
        }

        return adminResponse(result);
    }

    /**
     * Serve `__lunora_admin__:aiTableFilter` — a natural-language filter for the
     * data browser, grounded in the browsed table's real columns.
     *
     * Returns STRUCTURED clauses, never SQL, so the browser's existing filter
     * validation and parameter binding apply unchanged.
     */
    private async handleAiTableFilter(args: Record<string, unknown>): Promise<Response> {
        this.ensureMigrated();

        const table = typeof args["table"] === "string" ? args["table"] : "";
        const columns = table === "" ? [] : this.tableColumns(table).map((column) => column.name);
        // The storage-level names, which the filter compiler treats as physical; the
        // suggestion is validated against the same set it will be compiled against.
        const physical =
            columns.length === 0
                ? []
                : (this.sql as SqlExec)
                      .exec<{ name: string }>(`PRAGMA table_info(${quoteIdentifier(table)})`)
                      .toArray()
                      .map((column) => column.name);
        // The declared kinds the filter compiler binds through, so a suggestion it would refuse is never offered.
        const kinds = this.columnKinds(table) ?? {};
        const { generateFilter } = await loadSqlAssistant();
        const result = await generateFilter(await this.aiBinding(), args, columns, physical, kinds);

        if (result.degraded && result.reason !== "no-ai-binding") {
            this.recordAudit(args, "aiTableFilter", { detail: { reason: result.reason, table } });
        }

        return adminResponse(result);
    }

    /**
     * The `AI` binding this shard may use, or `undefined`.
     *
     * `undefined` for two different deployments — one with no binding, and one
     * whose operator disabled the assistant through its opt-in var — because every
     * surface treats them identically: degrade, latch, hide the affordance.
     *
     * Read HERE rather than at each of the four call sites so `disabled` cannot
     * mean "the chat assistant is off, but Draft SQL, the filter bar, chart
     * inference and issue explanation still call the provider".
     *
     * A READER of `LUNORA_AI_OPT_IN`, through the shared `asOptInLevel`, never a
     * second decision about what the level is. The one surface that REPORTS the
     * level to the operator — `__lunora_admin__:aiAvailable` — is served at the
     * worker (`@lunora/runtime`'s `ai-chat-rpc.ts`) off the same deps the chat gate
     * reads, precisely so the readout cannot disagree with the gate. It used to be
     * served here, narrowing `env` a second time.
     */
    private async aiBinding(): Promise<unknown> {
        const { asOptInLevel } = await loadAiOptIn();
        const env = this.env as Record<string, unknown> | undefined;

        return asOptInLevel(env?.["LUNORA_AI_OPT_IN"]) === "disabled" ? undefined : env?.["AI"];
    }

    /**
     * Serve `__lunora_admin__:aiChartConfig` — infer a chart for a result set.
     *
     * The caller sends the result's SHAPE (column names, inferred types, row
     * count), never its values: per plan 202's Phase 0, inference running on the
     * user's own account is not the same as the operator expecting a model to
     * read their rows, and the shape is enough to choose an axis.
     */
    private async handleAiChartConfig(args: Record<string, unknown>): Promise<Response> {
        // Bounded at the boundary: these names are CALLER-supplied (a result set
        // the studio just rendered), and every other input on this surface is
        // capped. An uncapped list is an unbounded prompt, twice over with the retry.
        const columns = Array.isArray(args["columns"])
            ? (args["columns"] as unknown[]).filter((name): name is string => typeof name === "string").slice(0, 64)
            : [];
        const rawTypes = typeof args["types"] === "object" && args["types"] !== null ? (args["types"] as Record<string, unknown>) : undefined;
        const types =
            rawTypes === undefined
                ? undefined
                : Object.fromEntries(Object.entries(rawTypes).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
        const rowCount = typeof args["rowCount"] === "number" ? args["rowCount"] : 0;
        const { generateChart } = await loadSqlAssistant();
        const result = await generateChart(await this.aiBinding(), args, { columns, rowCount, types });

        if (result.degraded && result.reason !== "no-ai-binding") {
            this.recordAudit(args, "aiChartConfig", { detail: { reason: result.reason } });
        }

        return adminResponse(result);
    }

    /**
     * Serve `__lunora_admin__:replayQueueMessage` — the studio's one-click replay /
     * DLQ redrive. Looks the captured row up by id, resolves the destination export
     * (explicit `target` → the parent queue when the message was captured off a
     * dead-letter queue → the queue it was consumed from), and re-enqueues the
     * stored body onto that producer. Records an audit entry; no SQLite write beyond
     * that (the replayed message is re-captured when a consumer processes it).
     * Admin-gated by `handleAdminRpc`'s caller.
     */
    private async handleReplayQueueMessage(args: Record<string, unknown>): Promise<Response> {
        const parsed = parseReplayQueueMessageArgs(args);
        const row = readQueueMessageById(this.shardHost.sql, parsed.id);

        if (row === undefined) {
            throw new LunoraError("BAD_REQUEST", `replayQueueMessage: captured message "${parsed.id}" was not found`, { status: 404 });
        }

        // The catcher caps oversized bodies and stands in a marker for unserializable
        // ones (see `queue-catcher.ts`), so the stored body isn't always the original.
        // Refuse to replay a lossy body rather than deliver a corrupted message the
        // producer never sent.
        if (isLossyBody(row.body)) {
            throw new LunoraError(
                "BAD_REQUEST",
                `replayQueueMessage: captured message "${parsed.id}" has a truncated or unserializable body and can't be replayed faithfully`,
                { status: 422 },
            );
        }

        const target = parsed.target ?? this.resolveReplayTarget(row.queue) ?? row.exportName;

        if (typeof target !== "string" || target === "") {
            throw new LunoraError(
                "BAD_REQUEST",
                `replayQueueMessage: captured message "${parsed.id}" has no declared producer to replay onto (pass \`target\`)`,
            );
        }

        const { binding } = this.resolveQueueBinding(target);

        await binding.send(row.body);

        this.recordAudit(args, "replayQueueMessage", { detail: { messageId: row.messageId, target }, id: parsed.id });

        return adminResponse({ sent: 1, target });
    }

    /**
     * Resolve a declared queue's runtime producer binding from this shard's `env`.
     * Looks the `exportName` up in {@link queuesMetadata} (the codegen subclass's
     * statically-discovered list) to find its generated `QUEUE_*` binding, then
     * reads `env[binding]` and validates it carries `send`/`sendBatch`. A bad export
     * name or a missing/malformed binding throws a 400 `LunoraError` so the studio
     * surfaces an actionable message. Mirrors {@link declaredWorkflowHandle}.
     */
    private resolveQueueBinding(exportName: string): { binding: QueueBindingHandle; metadata: QueueMetadata } {
        const metadata = this.queuesMetadata().queues.find((queue) => queue.exportName === exportName);

        if (!metadata) {
            throw new LunoraError("BAD_REQUEST", `queue "${exportName}" is not declared`);
        }

        const binding = (this.env as Record<string, unknown> | undefined)?.[metadata.binding];

        if (typeof binding !== "object" || binding === null || typeof (binding as QueueBindingHandle).send !== "function") {
            throw new LunoraError("BAD_REQUEST", `queue binding "${metadata.binding}" is not available on this deployment`);
        }

        return { binding: binding as QueueBindingHandle, metadata };
    }

    /**
     * Pick the replay destination export for a captured message's origin queue.
     * When the message was consumed off a queue that is another queue's dead-letter
     * queue, prefer that PARENT queue's producer (a DLQ usually has no producer of
     * its own) so replay redrives onto the original; otherwise re-enqueue onto the
     * queue the message came from. Returns `undefined` when neither is declared.
     */
    private resolveReplayTarget(queueName: string): string | undefined {
        const { queues } = this.queuesMetadata();
        const parent = queues.find((queue) => queue.deadLetterQueue === queueName);

        if (parent !== undefined) {
            return parent.exportName;
        }

        return queues.find((queue) => queue.name === queueName)?.exportName;
    }

    /**
     * Append one durable audit entry for a state-changing admin op that just
     * succeeded, folding the acting user (from `getCurrentUserId`) and the named
     * admin token the call (`call` is its decoded args) was authorized with into
     * `detail`.
     * Called only on the success path, so a rejected/validated op leaves no
     * trace. Best-effort: the write happens after the op's own commit, so it
     * never blocks or fails the response.
     */
    private recordAudit(call: Record<string, unknown>, op: string, fields: { detail?: Record<string, unknown>; id?: string; table?: string } = {}): void {
        const sql = this.shardHost.sql as unknown as SqlExec;
        const userId = this.getCurrentUserId();
        const adminToken = this.adminCallTokens.get(call);
        const detail =
            userId === undefined && adminToken === undefined
                ? fields.detail
                : { ...fields.detail, ...(userId === undefined ? {} : { userId }), ...(adminToken === undefined ? {} : { adminToken }) };

        appendAuditEntry(sql, { detail, id: fields.id, op, table: fields.table, ts: Date.now() });
    }

    /**
     * Append one structured entry to the durable request log (`request-log.ts`)
     * for a `/rpc` dispatch that just completed — the per-request readout
     * (`<file>:<function>`, shard key, acting user/identity, redacted args,
     * outcome, duration, tables read/written, cache hit) that Cloudflare cannot
     * attribute (PLAN3 §1.1). When `LUNORA_REQUEST_LOG_EMIT` is set, the same
     * entry is ALSO emitted as a structured console event for CF Workers Logs /
     * Logpush to ship to external SIEMs (PLAN3 §3.3) — see `requestLogConfig`.
     *
     * Volume is bounded by two knobs (`requestLogConfig`): SUCCESSFUL dispatches
     * are sampled at `LUNORA_REQUEST_LOG_SAMPLE` (errors always recorded) and the
     * durable rows are trimmed to `LUNORA_REQUEST_LOG_RETENTION`. Args/identity
     * are redacted by default and captured raw only in a dev environment.
     *
     * Best-effort, exactly like `recordFunctionCall`'s durable upsert: a SQL
     * failure (e.g. a test double without a `sql` handle) must NEVER turn a
     * served request into a failed one, so it is swallowed. Args are redacted
     * inside `buildRequestLogRow` so a raw value never reaches the table.
     *
     * The correlated fields all come from data the dispatch already holds, with
     * no extra hot-path bookkeeping. `tablesWritten` is snapshotted from
     * `pendingChangedTables` by the caller before `flushChangedTables` drains it.
     * `tablesRead` and `cacheHit` arrive in `attribution`, the per-dispatch
     * object `beginDispatch` minted and `runCachedQuery` filled in — passed BY
     * VALUE for the same reason `trace` is, since both are read here, after the
     * handler's awaits, where a shared field belongs to whichever concurrent
     * dispatch resolved last. They are present only for cached query paths — a
     * write/action doesn't run through the cache, an instance with the reactive
     * cache disabled never captures them, and a query that hit the re-entry
     * guard passed through uncached — and are left empty/`undefined` rather
     * than recomputed here.
     * `subscriptionsReRun` is left `0`: the write-driven subscription refresh
     * runs off the response path via `waitUntil` (see `flushChangedTables`), so a
     * per-request count isn't available synchronously at this site, and threading
     * one back would add bookkeeping to the deferred fan-out for no correctness
     * benefit — recorded as `0` with this note rather than faked.
     */
    private recordRequestLog(
        functionPath: string,
        args: Record<string, unknown>,
        durationMs: number,
        outcome: "error" | "ok",
        tablesWritten: string[],
        trace: TraceAnchor,
        attribution: QueryAttribution,
        errorMessage?: string,
    ): boolean {
        const config = this.requestLogConfig();

        // Sampling: ALWAYS record errors (rare, high-value); sample successful
        // dispatches at `sampleRate` so a hot shard doesn't write+emit on literally
        // every request. One decision governs both sinks, so a sampled-out request
        // is simply not observed — durable row and Logpush event stay consistent.
        if (outcome === "ok" && !sampleHit(config.sampleRate)) {
            return false;
        }

        // Build the structured entry once and feed it to BOTH sinks: the durable
        // `__lunora_reqlog__` row (the queryable readout) and — when enabled — a
        // console event CF's Workers Logs / Logpush pipeline ships to external
        // SIEMs (PLAN3 §3.3). Both redact args/identity from this same raw entry
        // (unless `captureRaw` in dev), so the two stay byte-consistent.
        const entry: AppendRequestLogEntry = {
            cacheHit: attribution.cacheHit,
            durationMs,
            errorMessage,
            functionPath,
            identity: this.currentRequestIdentity,
            outcome,
            // Same by-value capture as `traceId` below.
            ...(trace.rayId === undefined ? {} : { rayId: trace.rayId }),
            // Masked here, before `redactArgs` and before the dev `captureRaw` branch
            // either of them takes, so no sink can see a marked value.
            redactedArgs: Object.keys(args).length === 0 ? undefined : maskSensitiveArgs(args, this.sensitiveArgNames(functionPath)),
            shardKey: this.runner.shardKey,
            tablesRead: attribution.readTables === undefined ? [] : [...attribution.readTables],
            tablesWritten,
            // Passed BY VALUE, never read off `currentRequestTrace` here: this
            // method runs after the handler's awaits, by which point an
            // interleaved dispatch may have re-set (or cleared) that shared
            // field — which would file this row, and the Logpush event carrying
            // it, under another request's trace. Same hazard, and same fix, as
            // the dispatch root span's `dispatchTrace` capture.
            traceId: trace.traceId,
            ts: Date.now(),
            userId: this.getCurrentUserId(),
        };

        // Dev writes through so a developer's live Logs view never lags; in
        // production a success waits for its batch.
        return this.persistRequestLog(entry, config, outcome === "ok" && !isDevEnvironment(this.env));
    }

    /**
     * The single durable-row + Logpush write seam for `__lunora_reqlog__`. Both
     * the per-dispatch {@link recordRequestLog} and the container-crash path
     * ({@link handleRecordContainerEvent}) funnel through here so they can't
     * drift — before this was extracted the container writer persisted the row
     * but silently skipped the Logpush emit every other error got.
     *
     * Best-effort by contract: a SQL failure (e.g. a test double with no `sql`
     * handle) or a serialization hiccup in the emit must NEVER turn a served
     * request — or a container event push — into a failed one, so each half is
     * swallowed independently.
     *
     * Errors are always streamed to `console` (rare, high-value — they ride CF
     * Workers Logs at error level and the dev-server formats them in the
     * terminal), redacted in prod like any other event. The full per-dispatch
     * summary stream (successful OKs too) stays opt-in behind
     * `LUNORA_REQUEST_LOG_EMIT` so a hot shard doesn't emit a line per call.
     */
    private persistRequestLog(
        entry: AppendRequestLogEntry,
        config: { captureRaw: boolean; emit: boolean; retention: number | undefined },
        buffered = false,
    ): boolean {
        const writeOptions: RequestLogWriteOptions = { captureRaw: config.captureRaw, retention: config.retention };
        // Attributed now, not at flush: a deploy landing mid-batch must not relabel
        // rows that ran on the previous version.
        const attributed = this.attributeToDeploy(entry);

        // The row is built here, at dispatch, into primitives (redacted JSON, encoded
        // table lists, fingerprint). Buffering the entry instead held the dispatch's
        // args and identity objects by reference, and a handler's later mutation of
        // them reached the stored row. `captureRaw` applies here; retention at the write.
        try {
            this.pendingRequestLog.push({ isError: attributed.outcome === "error", values: buildRequestLogRow(attributed, config.captureRaw) });
        } catch {
            // Best-effort: an unserialisable entry is skipped, never fails the caller.
        }

        // An unbuffered row carries the buffered ones ahead of it, so `seq` keeps
        // dispatch order. A batch of successes is not marked changed, exactly as a
        // single success never was: marking would turn read-only traffic into
        // subscription-refresh passes. The error and container callers mark after
        // their own write, which carries the batch with it.
        let deferred = false;

        if (!buffered || this.pendingRequestLog.length >= Math.min(this.functionMetrics.metricsFlushEvery(), REQUEST_LOG_MAX_BATCH)) {
            deferred = this.writePendingRequestLog(config.retention);
        } else if (this.pendingRequestLog.length > 0) {
            this.armRequestLogTimer();
        }

        if (config.emit || attributed.outcome === "error") {
            try {
                emitRequestLogEvent(attributed, writeOptions);
            } catch {
                // Best-effort: never let event emission fail the caller.
            }
        }

        return !buffered && deferred;
    }

    /**
     * Write every buffered request-log row. Best-effort and never retried: the
     * buffer is emptied before the write, so a failing SQL handle drops the batch
     * instead of failing the request or growing the buffer forever. The exception is
     * a host refusal, see {@link ShardDO.keepRefusedRequestLogRows}.
     * @returns whether refused rows were put back; the newest row is then among them
     */
    private writePendingRequestLog(retention: number | undefined): boolean {
        if (this.requestLogTimer !== undefined) {
            clearTimeout(this.requestLogTimer);
            this.requestLogTimer = undefined;
        }

        if (this.pendingRequestLog.length === 0) {
            return false;
        }

        const batch = this.pendingRequestLog.splice(0);
        let consumed = batch.length;

        try {
            consumed = appendRequestLogRows(
                this.shardHost.sql,
                batch.map((row) => row.values),
                { retention },
            );
        } catch {
            // Best-effort: never let request-log persistence fail the caller.
        }

        // An error row the host refused earlier missed the mark its dispatch would
        // have made, so the write that finally lands it delivers that refresh.
        if (batch.slice(0, consumed).some((row) => row.isError && row.retried)) {
            this.refreshForRetriedErrorRows();
        }

        if (consumed < batch.length) {
            this.keepRefusedRequestLogRows(batch.slice(consumed));

            return true;
        }

        return false;
    }

    /**
     * Re-run the live Logs/Issues subscriptions after a retried error row landed.
     * Merged straight into the refresh state, as the global poll tick does, rather
     * than through `recordChangedTable` + `flushChangedTables`: this can run from the
     * timer or inside another dispatch, and draining the shared changed-table set
     * there would take an in-flight dispatch's writes from it. Never throws.
     */
    private refreshForRetriedErrorRows(): void {
        this.mergeSubscriptionRefresh(new Set([REQUEST_LOG_TABLE]), undefined, undefined);
        this.startSubscriptionRefresh().catch((error: unknown) => {
            this.recordShapeError("reqlog:refresh", error);
        });
    }

    /**
     * Put rows the host refused with `SHARD_UNAVAILABLE` back at the front of the
     * buffer and retry them on the timer. The Node host refuses SQL from any task but
     * the one holding an open transaction, so a flush that lands while a mutation
     * awaits (the timer, a query's count flush, a read) would otherwise lose the
     * batch. Nothing of a refused row was written, so retrying it cannot duplicate.
     *
     * The buffer stays bounded at {@link REQUEST_LOG_MAX_BATCH}: past it, the oldest
     * rows are dropped, successes before errors, and an error row is never dropped
     * while a success remains. The retry runs only while rows are buffered, and any
     * dispatch arriving meanwhile flushes as usual.
     */
    private keepRefusedRequestLogRows(rows: PendingRequestLogRow[]): void {
        this.pendingRequestLog.unshift(
            ...rows.map((row) => {
                return { ...row, retried: true };
            }),
        );

        while (this.pendingRequestLog.length > REQUEST_LOG_MAX_BATCH) {
            const oldestSuccess = this.pendingRequestLog.findIndex((row) => !row.isError);

            this.pendingRequestLog.splice(oldestSuccess === -1 ? 0 : oldestSuccess, 1);
        }

        this.armRequestLogTimer();
    }

    /**
     * Arm the one-shot {@link REQUEST_LOG_FLUSH_DELAY_MS} write of the buffer, unless
     * one is already pending: a burst arms one timer, never one per dispatch. The
     * write runs outside any request, so it swallows everything rather than throw
     * into the event loop. Like every success write it does not mark the table
     * changed; only landing an error row the host refused earlier refreshes (see
     * {@link ShardDO.refreshForRetriedErrorRows}). On Cloudflare a pending timer keeps the instance from hibernating
     * until it fires, at most this one delay per burst.
     */
    private armRequestLogTimer(): void {
        if (this.requestLogTimer !== undefined) {
            return;
        }

        this.requestLogTimer = setTimeout(() => {
            this.requestLogTimer = undefined;

            try {
                this.flushRequestLog();
            } catch {
                // Best-effort: a background flush has no caller to fail.
            }
        }, REQUEST_LOG_FLUSH_DELAY_MS);

        // On Node, do not hold a shutting-down process open for a write of successes:
        // the host calls flushBeforeClose before it closes the database, which writes them.
        // An error or container row put back after a refusal keeps the timer referenced,
        // so the process stays up to retry it. Rows are put back only after the write
        // cleared the previous timer, so this check runs on every re-arm. workerd
        // returns a number, which has no `unref`.
        const timer = this.requestLogTimer as { unref?: () => void } | number | undefined;

        if (typeof timer === "object" && this.pendingRequestLog.every((row) => !row.isError)) {
            timer.unref?.();
        }
    }

    /**
     * Stamp the deploying Worker's version onto a request-log entry, so the
     * durable row AND the emitted Workers-Logs event both carry it.
     *
     * This is the attribution half of request logging: an alert tells you the
     * error rate moved, but only a version on the event itself turns "did this
     * start with a deploy?" into a group-by. Doing it at deploy time (here) is
     * the point — correlating a spike against a deploy timeline after the fact
     * is the archaeology this avoids.
     *
     * Reads the `CF_VERSION_METADATA` binding via the shared
     * {@link readDeployInfo}, which returns an empty object when the binding
     * isn't declared — so an app that hasn't added it logs exactly as before.
     * Resolved per call rather than cached: `this.env` is the DO's own env and a
     * new version gets a new isolate, but re-reading two fields off a bound
     * object costs nothing and removes the staleness question entirely.
     */
    private attributeToDeploy(entry: AppendRequestLogEntry): AppendRequestLogEntry {
        const { deploymentId, versionTag } = readDeployInfo(this.env);

        if (deploymentId === undefined && versionTag === undefined) {
            return entry;
        }

        return { ...entry, ...(deploymentId === undefined ? {} : { deploymentId }), ...(versionTag === undefined ? {} : { versionTag }) };
    }

    /**
     * Resolve the request-log knobs from the Worker `env`, all PLAN3 §3.3 decisions.
     *
     * `captureRaw`: raw (un-redacted) args/identity in a dev environment, redacted
     * in production (`isDevEnvironment`) — default redacted.
     *
     * `emit`: also stream each entry as a console event for CF Workers Logs /
     * Logpush (and the dev-server terminal). Explicit `LUNORA_REQUEST_LOG_EMIT`
     * (`"1"`/`"true"` vs `"0"`/`"false"`) always wins; unset, it defaults to
     * `isDevEnvironment` — ON in dev so a developer sees every dispatch, OFF in
     * production where a line per dispatch is log volume an operator opts into.
     * Errors stream regardless (see `recordRequestLog`).
     *
     * `retention`: durable-row cap override (`LUNORA_REQUEST_LOG_RETENTION`);
     * `undefined` falls back to the module default.
     *
     * `sampleRate`: fraction of SUCCESSFUL dispatches recorded
     * (`LUNORA_REQUEST_LOG_SAMPLE`, 0..1, default 1.0 = all); errors always record.
     */
    private requestLogConfig(): { captureRaw: boolean; emit: boolean; retention: number | undefined; sampleRate: number } {
        const env = (this.env ?? {}) as { LUNORA_REQUEST_LOG_EMIT?: string; LUNORA_REQUEST_LOG_RETENTION?: string; LUNORA_REQUEST_LOG_SAMPLE?: string };

        return {
            captureRaw: isDevEnvironment(this.env),
            emit: parseEmit(env.LUNORA_REQUEST_LOG_EMIT, isDevEnvironment(this.env)),
            retention: parsePositiveInt(env.LUNORA_REQUEST_LOG_RETENTION),
            sampleRate: parseSampleRate(env.LUNORA_REQUEST_LOG_SAMPLE),
        };
    }

    /**
     * Native Durable-Object PITR ops (the ≤30-day in-place tier). `getPitrBookmark`
     * reads the current/for-time bookmark; `pitrRestore` arms a restore to a
     * bookmark/time (auditing the target + undo bookmark before any restart, so the
     * undo point survives even if `abort()` drops the response). Returns `null` when
     * `functionPath` isn't a PITR op so the caller falls through. Kept out of
     * `handleAdminRpc` to hold that dispatcher under the complexity budget.
     */
    private async handlePitrAdminOp(functionPath: string, args: Record<string, unknown>): Promise<Response | undefined> {
        const time = typeof args.time === "number" || typeof args.time === "string" ? args.time : undefined;

        if (functionPath === ADMIN_FUNCTIONS.getPitrBookmark) {
            // Read-only — native ≤30-day tier, no write, nothing to flush.
            return adminResponse(await readBookmark(this.state.storage, time));
        }

        if (functionPath !== ADMIN_FUNCTIONS.pitrRestore) {
            return undefined;
        }

        // Destructive: arm a native restore to a bookmark/time.
        const restart = args.restart === true;
        const bookmark = typeof args.bookmark === "string" ? args.bookmark : undefined;
        const armed = await armRestore(this.state.storage, { bookmark, time });

        // Roll the CDC epoch so live subscribers re-snapshot rather than try to
        // resume across the timeline fork a restore introduces. This bump is the
        // proactive half only, and it is genuinely half: the native restore
        // reverts all of SQLite — this epoch row with it — so a deferred restore
        // (`restart: false`) that applies on some later eviction lands on a shard
        // whose epoch is back to its pre-bump value. The window this half does
        // cover is the one between arming and the restart.
        //
        // The other half is reactive and lives in
        // {@link ShardDO.sealForkedTimeline}: the first witness from OUTSIDE
        // SQLite — a subscriber's cursor, a `cdcSync` consumer's, a replica
        // follower's, or the changelog archive's own segments — proves the fork
        // and re-mints the epoch for everyone. Read that comment for what the
        // pair can and cannot detect.
        //
        // Best-effort: `cdcEnabled()` is false on a stub `sql` handle or a
        // pre-CDC shard, so the bump simply no-ops there.
        if (this.cdcMeta.cdcEnabled()) {
            this.cdcMeta.bumpCdcEpochUncached();
        }

        this.recordAudit(args, "pitrRestore", { detail: { restart, restoredTo: armed.restoredTo, undoBookmark: armed.undoBookmark } });

        const response = adminResponse({ ...armed, restarted: restart });

        if (restart) {
            // Apply now: restart the DO so it reopens at the armed bookmark.
            // Deliberately WITHOUT `{ retryAlarm: false }`: this is an admin
            // request, not the alarm, and an in-flight alarm it interrupts (the
            // scheduler / poll tick that re-arms itself) must retry against the
            // restored state, or the self-re-arming chain could stop for good.
            this.state.abort?.("lunora PITR restore");
        }

        return response;
    }

    /**
     * Run a single read-only admin introspection op, returning its result plus
     * the table-dependency set the subscription bridge uses to decide when to
     * re-run it. Write/migration/export ops are NOT handled here — they stay in
     * `handleAdminRpc` because they mutate state and can't be safely
     * re-executed on every write-flush. Returns `null` for any non-read op.
     *
     * `readTablePage` depends on exactly the table it reads, so a write to an
     * unrelated table never re-runs it. The counter/log ops (`getMetrics`,
     * `getLogs`, `listTables`, `migrationStatus`) aren't bound to a single
     * table; they carry the {@link ADMIN_WILDCARD} sentinel so
     * `refreshSubscriptions` re-runs them on every write-flush. The
     * per-socket JSON memo in `pushSubscriptionData` still suppresses
     * pushes when the recomputed value is byte-identical.
     * @returns the result and table-dependency set for a read op, or `null` for a write/migration op
     */
    private readAdminOp(functionPath: string, args: Record<string, unknown>): { result: unknown; tables: Set<string> } | null {
        // Materialise the shard's tables before any introspection read, so the
        // data browser sees a freshly-provisioned shard instead of an empty one.
        this.ensureMigrated();

        const sql = this.shardHost.sql as unknown as SqlExec;

        // The wildcard-bound counter/config reads aren't tied to a single table,
        // so they share one branch and the {@link ADMIN_WILDCARD} sentinel; a
        // live subscription on any of them re-runs on every write-flush (the
        // per-socket JSON memo still suppresses byte-identical pushes).
        const wildcardRead = this.readAdminWildcardOp(functionPath);

        if (wildcardRead !== undefined) {
            return { result: wildcardRead, tables: new Set([ADMIN_WILDCARD]) };
        }

        if (functionPath === ADMIN_FUNCTIONS.getAuditLog) {
            return readAdminAuditLog(sql, args);
        }

        if (functionPath === ADMIN_FUNCTIONS.getRequestLog) {
            this.flushRequestLog();

            return readAdminRequestLog(sql, args);
        }

        if (functionPath === ADMIN_FUNCTIONS.getIssues) {
            this.flushRequestLog();

            return readAdminIssues(sql, args);
        }

        const durable = readAdminDurableSignal(functionPath, sql, args);

        if (durable) {
            return durable;
        }

        if (functionPath === ADMIN_FUNCTIONS.readTablePage) {
            return this.readAdminTablePage(sql, args);
        }

        if (functionPath === ADMIN_FUNCTIONS.facetColumn) {
            return readAdminFacetColumn(sql, args, this.columnKinds(typeof args["table"] === "string" ? args["table"] : ""));
        }

        if (functionPath === ADMIN_FUNCTIONS.runSql) {
            // The console can query the internal metric and request-log tables directly.
            this.functionMetrics.flushUnwrittenMetrics();
            this.flushRequestLog();

            return readAdminRunSql(sql, args);
        }

        // Query insights read the durable statement tables, so the pending delta lands first; the
        // other schema-history reads never touch the metric tables and must not force a write.
        if (functionPath === ADMIN_FUNCTIONS.getQueryInsights) {
            this.functionMetrics.flushUnwrittenMetrics();
        }

        // The SQL linter + schema-version ledger reads live in their own module
        // and register through a lookup, so this chain does not grow an arm per
        // resolver — see `schema-history-reads.ts`.
        const schemaHistoryRead = resolveSchemaHistoryRead(functionPath, ADMIN_FUNCTION_PREFIX, sql, args, ADMIN_WILDCARD);

        if (schemaHistoryRead !== undefined) {
            return schemaHistoryRead;
        }

        const tableSignal = this.readAdminTableSignal(functionPath, sql, args);

        if (tableSignal) {
            return tableSignal;
        }

        const storage = this.readAdminStorageSignal(functionPath, sql, args);

        if (storage) {
            return storage;
        }

        // eslint-disable-next-line unicorn/no-null -- `null` signals "not a recognized admin read", matching the subscription-outcome contract codegen subclasses implement
        return null;
    }

    /**
     * Resolve the table-scoped introspection reads whose payload is a single
     * `this.*()` lookup keyed by an optional `table` arg — `listTableIndexes`
     * (declared indexes), `describeTable` (declared columns) and `migrationStatus`
     * (the migration ledger); plus their batched siblings `describeTables` and
     * `listTablesIndexes` (one RPC for N tables via {@link batchedTableLookup}).
     * The single-table pair carries its `table` (or the {@link ADMIN_WILDCARD}
     * sentinel when unscoped); `migrationStatus` is deployment-wide, so it always
     * carries the wildcard. Returns `undefined` for any other path so
     * {@link readAdminOp} falls through; folded into one helper to keep that
     * dispatcher under its complexity budget.
     * @returns the read result and its table-dependency set, or `undefined` when the path is not owned by this resolver
     */
    private readAdminTableSignal(functionPath: string, sql: SqlExec, args: Record<string, unknown>): undefined | { result: unknown; tables: Set<string> } {
        if (functionPath === ADMIN_FUNCTIONS.listTableIndexes || functionPath === ADMIN_FUNCTIONS.describeTable) {
            const table = typeof args["table"] === "string" ? args["table"] : "";
            const result = functionPath === ADMIN_FUNCTIONS.describeTable ? { columns: this.tableColumns(table) } : { indexes: this.tableIndexes(table) };

            return { result, tables: new Set([table === "" ? ADMIN_WILDCARD : table]) };
        }

        if (functionPath === ADMIN_FUNCTIONS.describeTables) {
            const { byTable: columnsByTable, tables } = batchedTableLookup(args, (table) => this.tableColumns(table));

            return { result: { columnsByTable }, tables };
        }

        // Batched sibling of `listTableIndexes` — one admin RPC for N tables
        // instead of N, following `describeTables`'s exact shape: the fan-out
        // this collapses used to cost a full admin RPC PER table.
        if (functionPath === ADMIN_FUNCTIONS.listTablesIndexes) {
            const { byTable: indexesByTable, tables } = batchedTableLookup(args, (table) => this.tableIndexes(table));

            return { result: { indexesByTable }, tables };
        }

        if (functionPath === ADMIN_FUNCTIONS.migrationStatus) {
            const id = typeof args["id"] === "string" ? args["id"] : undefined;

            return { result: { migrations: readMigrationStatus(sql, id) }, tables: new Set([ADMIN_WILDCARD]) };
        }

        return undefined;
    }

    /**
     * Resolve the storage↔schema correlation admin reads — the file browser's
     * records↔files join (`storageReferences`, object→owning-record + per-key
     * orphans) and its inverse (`storageOrphans`, dangling references: records
     * pointing at a missing object). Both scan only the schema's declared
     * `v.storage()` columns. Returns `undefined` for any other path so
     * {@link readAdminOp} falls through; folded into one helper to keep that
     * dispatcher under its complexity budget.
     * @returns the read result and its table-dependency set, or `undefined` when the path is not owned by this resolver
     */
    private readAdminStorageSignal(functionPath: string, sql: SqlExec, args: Record<string, unknown>): undefined | { result: unknown; tables: Set<string> } {
        if (functionPath === ADMIN_FUNCTIONS.storageReferences) {
            return readAdminStorageReferences(sql, args, this.storageColumns());
        }

        if (functionPath === ADMIN_FUNCTIONS.storageOrphans) {
            return readAdminStorageOrphans(sql, args, this.storageColumns());
        }

        return undefined;
    }

    /**
     * Resolve the read-only admin ops whose result isn't bound to a single table
     * — the in-memory counters (`getMetrics`, `getFunctionStats`), the table list
     * (`listTables`), the in-memory error buffer (`getLogs`) and the masked
     * deployment config (`getSettings`). Returns the result value, or `undefined`
     * for any path it doesn't own (so `readAdminOp` falls through). The caller
     * wraps each in the {@link ADMIN_WILDCARD} sentinel, keeping that one fact in
     * a single place and `readAdminOp` under its complexity budget.
     */
    // eslint-disable-next-line sonarjs/cognitive-complexity -- a flat admin-RPC dispatch chain (one trivial branch per function); #149 added the getTraces/getMetrics branches. A lookup table would obscure the 1:1 path→reader mapping this deliberately keeps.
    private readAdminWildcardOp(functionPath: string): unknown {
        if (functionPath === ADMIN_FUNCTIONS.listTables) {
            return listTables(this.shardHost.sql);
        }

        if (functionPath === ADMIN_FUNCTIONS.getMetrics) {
            return this.collectMetrics();
        }

        if (functionPath === ADMIN_FUNCTIONS.getFunctionStats) {
            return this.functionMetrics.collectFunctionStats(this.metrics.sinceMs);
        }

        if (functionPath === ADMIN_FUNCTIONS.listSubscriptions) {
            return this.collectSubscriptions();
        }

        if (functionPath === ADMIN_FUNCTIONS.getFanoutMetrics) {
            // Per-topic subscriber counts + running fan-out cost counters (plan
            // 075 Phase 1 observability). Deployment-wide live state, so it carries
            // the wildcard like the other read-only admin reads.
            return this.collectFanoutMetrics();
        }

        if (functionPath === ADMIN_FUNCTIONS.getLogs) {
            // `dropped` rides along so the panel can say "newest 500 of N" — a
            // full ring is otherwise indistinguishable from an instance that
            // logged exactly 500 lines.
            return { dropped: this.logs.dropped, entries: this.logs.entries() };
        }

        if (functionPath === ADMIN_FUNCTIONS.getTraces) {
            // Recent `ctx.trace` waterfalls from the in-memory span ring, folded
            // per trace (newest first) with depth/offset precomputed so the panel
            // renders rows without re-deriving the tree. `total` reports the
            // distinct traces available so the panel can flag when the newest
            // `DEFAULT_TRACE_LIMIT` shown is only part of the ring.
            const folded = foldTraces(this.spans.entries());

            // `dropped` counts spans the ring evicted before this read, so a
            // truncated waterfall reads as truncated rather than as complete.
            return { dropped: this.spans.dropped, total: folded.total, traces: folded.traces };
        }

        if (functionPath === ADMIN_FUNCTIONS.getMetricSeries) {
            // Running aggregates of `ctx.metrics.*` measurements from the in-memory
            // fold, most-recently-updated first. The counterpart to getLogs/getTraces
            // for the third signal — a "recent metrics on this instance" readout that
            // resets on hibernation; durable aggregation is the sink's job.
            return { series: this.metricSeries.entries() };
        }

        if (functionPath === ADMIN_FUNCTIONS.getMetricHistory) {
            // Durable per-minute rollups of `ctx.metrics.*` from the shard's SQLite,
            // grouped per series with buckets oldest-first — the trend counterpart to
            // getMetricSeries' live snapshot. Survives hibernation; each bucket carries
            // an exemplar traceId so the panel can link a point to a trace. Read whole
            // (clamped by the module's row limit) and windowed client-side, like the
            // getMetrics history the metrics panel already charts.
            return readMetricHistory(this.sql as SqlExec);
        }

        if (functionPath === ADMIN_FUNCTIONS.getSettings) {
            // Read-only deployment config derived from the Worker `env`; string
            // values are masked server-side, so no raw secret crosses the wire.
            return buildSettings(this.env);
        }

        if (functionPath === ADMIN_FUNCTIONS.getSecurityAudit) {
            // Deployment-level security findings derived from the Worker `env`
            // (admin-token strength, WS gate, request-log redaction) — the
            // Security Advisor's signal. No raw secret crosses the wire.
            return buildSecurityAudit(this.env, { dev: isDevEnvironment(this.env) });
        }

        if (functionPath === ADMIN_FUNCTIONS.getAdvisories) {
            // Static schema advisories (codegen-emitted, via `advisories()`) plus
            // runtime ones derived from observed signal (`unused_index`).
            // Deployment-wide, so it carries the wildcard like the other reads.
            return { advisories: [...this.advisories(), ...this.runtimeAdvisories()] };
        }

        if (functionPath === ADMIN_FUNCTIONS.rlsPolicies) {
            // Read-only RLS metadata (codegen-emitted, via `rlsMetadata()`): the
            // policies + roles the studio's inspector lists. Schema-wide, so it
            // carries the wildcard like the other static-introspection reads.
            return this.rlsMetadata();
        }

        if (functionPath === ADMIN_FUNCTIONS.maskPolicies) {
            // Read-only masking metadata (codegen-emitted, via `maskMetadata()`):
            // the (table, column, strategy) entries the studio's data-browser mask
            // preview reads. Schema-wide, like the other static-introspection reads.
            return this.maskMetadata();
        }

        if (functionPath === ADMIN_FUNCTIONS.storageRules) {
            // Read-only storage access-rule metadata (codegen-emitted, via
            // `storageRulesMetadata()`): the rules the studio's access-rules view
            // lists. Schema-wide, like the other static-introspection reads.
            return this.storageRulesMetadata();
        }

        if (functionPath === ADMIN_FUNCTIONS.studioFeatures) {
            // Read-only optional-feature flags (codegen-emitted, via
            // `studioFeatures()`): which package-backed nav pages the studio
            // should show. Deployment-wide, like the other static reads.
            return this.studioFeatures();
        }

        if (functionPath === ADMIN_FUNCTIONS.listWorkflows) {
            // Read-only declared-workflow metadata (codegen-emitted, via
            // `workflowsMetadata()`): the Cloudflare Workflows the studio's
            // Workflows page lists. Deployment-wide static declaration data,
            // like the other static reads (workflows hold no shard state).
            return this.workflowsMetadata();
        }

        if (functionPath === ADMIN_FUNCTIONS.listQueues) {
            // Read-only declared-queue metadata (codegen-emitted, via
            // `queuesMetadata()`): the Cloudflare Queues the studio's Queues page
            // lists. Deployment-wide static declaration data (queues hold no
            // shard state).
            return this.queuesMetadata();
        }

        return undefined;
    }

    /**
     * Enumerate every connected WebSocket and the subscriptions it tracks for
     * the `__lunora_admin__:listSubscriptions` realtime inspector. Reads each
     * socket's hibernation attachment (admin flag + live `subs` map) and folds
     * them into a {@link SubscriptionsResult} via {@link summarizeSubscriptions}.
     * Read-only: it touches no SQLite and mutates no socket state.
     */
    private collectSubscriptions(): SubscriptionsResult {
        return summarizeSubscriptions(this.runner.sockets().map((ws) => this.readAttachment(ws)));
    }

    /**
     * Assemble the `__lunora_admin__:getFanoutMetrics` payload for the Studio
     * fan-out observability panel (plan 075 Phase 1). The point-in-time topic
     * subscriber counts are folded live from each socket's attachment via
     * {@link summarizeFanoutTopics}; the running per-path cost counters are the
     * in-memory {@link ShardDO.fanout} tallies, sharing `metrics.sinceMs` as the
     * "since this instance woke" epoch. Touches no SQLite and mutates no socket
     * state; it does call `relay.relayCount()`, which advances the promotion
     * latch — safe here because that transition is a pure, monotonic function of
     * the live socket count (DOs are single-threaded), so a metrics poll only ever
     * drives the latch to the same state the routing path would compute for the
     * same count, never a divergent one.
     */
    private collectFanoutMetrics(): FanoutMetricsResult {
        const summary = summarizeFanoutTopics(this.runner.sockets().map((ws) => this.readAttachment(ws)));
        const relayCount = this.relay?.relayCount() ?? 0;

        return {
            ...summary,
            globalPoll: this.globalPoll,
            maxRelays: this.relay?.maxRelays() ?? DEFAULT_MAX_RELAYS,
            promoted: relayCount > 0,
            relayCount,
            shapePoke: this.fanout.shapePoke,
            shapeProbe: this.shapeProbe,
            sinceMs: this.metrics.sinceMs,
            whisper: this.fanout.whisper,
        };
    }

    /**
     * Declared kind per field of `table` (`{ amountMinor: "bigint" }`), from
     * {@link tableColumns}. The admin filter/facet/bulk paths need it to bind a
     * filter value in the projected form a `v.bigint()`/`v.bytes()` field is
     * stored in; `undefined` on the schema-free base class.
     */
    private columnKinds(table: string): Record<string, string> | undefined {
        const columns = this.tableColumns(table);

        return columns.length === 0 ? undefined : Object.fromEntries(columns.map((column) => [column.name, column.type]));
    }

    /** Resolve a `readTablePage` admin read, parsing the loosely-typed args into the reader's options. */
    private readAdminTablePage(sql: SqlExec, args: Record<string, unknown>): { result: unknown; tables: Set<string> } {
        const table = typeof args["table"] === "string" ? args["table"] : "";
        const page = readTablePage(sql, {
            filters: parseTablePageFilters(args["filters"]),
            limit: typeof args["limit"] === "number" ? args["limit"] : undefined,
            offset: typeof args["offset"] === "number" ? args["offset"] : undefined,
            orderBy: parseTablePageOrderBy(args["orderBy"]),
            columnKinds: this.columnKinds(table),
            refs: this.tableRefs(table),
            search: typeof args["search"] === "string" ? args["search"] : undefined,
            skipCount: typeof args["skipCount"] === "boolean" ? args["skipCount"] : undefined,
            table,
        });

        // An empty table name can't bind to a real dependency, so fall back
        // to the wildcard rather than a set that never intersects a write.
        return { result: page, tables: new Set([table === "" ? ADMIN_WILDCARD : table]) };
    }

    /**
     * Seed/refresh hook for `__lunora_admin__:*` subscriptions, mirroring
     * `executeSubscription` for user functions. Returns `null` for any
     * path that isn't a read-only admin op so the caller can fall through.
     * Synchronous — admin reads hit raw SQLite directly, no async dispatch.
     */
    private executeAdminSubscription(functionPath: string, args: Record<string, unknown>): SubscriptionOutcome | null {
        const read = this.readAdminOp(functionPath, args);

        // eslint-disable-next-line unicorn/no-null -- mirrors the SubscriptionOutcome contract (`| null`) codegen subclasses override against
        return read ? { result: read.result, tables: read.tables } : null;
    }

    /**
     * Resolve one subscription (seed or refresh) to its {@link SubscriptionOutcome}
     * by routing the `functionPath` to the right read path — shared by
     * {@link seedSubscription} and {@link refreshSubscriptions} so both branch
     * identically:
     * - `__lunora_admin__:*` → {@link executeAdminSubscription} (raw SQLite read).
     * - {@link FLAGS_FUNCTION_PREFIX} → {@link runFlagSubscriptionRead} (the codegen subclass evaluates the flag through the configured provider). The value isn't bound to any table, so it is tagged with the {@link ADMIN_WILDCARD} dep — re-evaluated on every write-flush so a live `useFlag` stays current within a session. A `null` read means "nothing to deliver" (no provider, or a flag that resolved to `null`).
     * - everything else → {@link executeSubscription} (the user query, under the socket's own by-value identity).
     */
    private async resolveReactiveOutcome(
        functionPath: string,
        args: Record<string, unknown>,
        isAdmin: boolean,
        identity: SubscriptionIdentity,
        refreshBookmark?: string,
    ): Promise<SubscriptionOutcome | null> {
        if (isAdmin) {
            return this.executeAdminSubscription(functionPath, args);
        }

        if (functionPath.startsWith(FLAGS_FUNCTION_PREFIX)) {
            const result = await this.runFlagSubscriptionRead(functionPath, args, identity);

            // eslint-disable-next-line unicorn/no-null -- matches the flag-read "nothing to deliver" sentinel
            return result === null ? null : { result, tables: new Set([ADMIN_WILDCARD]) };
        }

        // Ranges ride on the outcome, reported by the subscription's OWN read
        // (the generated `executeSubscription` collects them through a
        // `ReadFootprint`). They deliberately do NOT come from a per-request
        // field on `this`: a deferred subscription re-run interleaves with
        // unrelated RPC dispatches, so a shared field would stamp one request's
        // slices onto another subscriber's memo and suppress its invalidations.
        const outcome = await this.executeSubscription(functionPath, args, identity, refreshBookmark);

        if (outcome?.identityTracked === true) {
            this.settleIdentityUse(functionPath, outcome);
        }

        return outcome;
    }

    /**
     * Promote `functionPath` to identity-free once a tracked run of it finished
     * without reading its caller. The result is encoded first, because encoding
     * runs any getter the handler left on it, and such a getter may read the
     * caller too; it is the same encoding (cached per outcome) every delivery
     * reuses. A result that fails to encode proves nothing and promotes nothing.
     * A path already marked can never be promoted (marks are never cleared), so
     * it skips the encode, which no delivery may need.
     */
    private settleIdentityUse(functionPath: string, outcome: SubscriptionOutcome): void {
        if (this.identityReadPaths.has(functionPath)) {
            return;
        }

        try {
            this.encodeOutcome(outcome);
        } catch {
            return;
        }

        if (!this.identityReadPaths.has(functionPath)) {
            this.identityFreePaths.add(functionPath);
        }
    }

    /**
     * SECURITY BOUNDARY for cross-socket reactive dedup. A read is
     * identity-INDEPENDENT only when its result cannot vary by the caller's
     * verified identity — i.e. the admin/reserved introspection reads, which
     * route to {@link executeAdminSubscription} and ignore the
     * {@link SubscriptionIdentity} entirely. Those share one result across ALL
     * sockets (the null-identity bucket of {@link resolveReactiveOutcomeDeduped}).
     *
     * Everything else is identity-DEPENDENT until proven otherwise: a user query
     * may be `rls()` / `ctx.auth`-scoped and a flag read ({@link FLAGS_FUNCTION_PREFIX})
     * evaluates with the subscriber's identity. Those share between sockets whose
     * FULL identity (claims, ip, userId) is equal — see {@link subscriptionIdentityKey} —
     * unless the path has been observed never reading its caller; see
     * {@link ShardDO.reactiveRunKey}.
     */
    // eslint-disable-next-line class-methods-use-this, @typescript-eslint/member-ordering -- pure predicate over the function path; a protected method so the security boundary lives in one named place (and tests can probe it), co-located with the reactive dedup it gates rather than hoisted away from its only caller
    protected isIdentityIndependent(functionPath: string): boolean {
        return functionPath.startsWith(ADMIN_FUNCTION_PREFIX);
    }

    /**
     * Memoizing wrapper over {@link resolveReactiveOutcome}: flush-local sharing across sockets.
     * Within a single {@link refreshSubscriptions} pass, sockets subscribed to the
     * SAME `(functionPath, args)` under the same {@link ShardDO.reactiveRunKey} run
     * the query once: the first run is cached (by its in-flight Promise, since the
     * bounded worker pool runs sockets in parallel) and shared with the rest, through
     * {@link ShardDO.joinReactiveRun}. The `cache` is created fresh per flush by the
     * caller, so a result is never reused across passes (it would go stale after the
     * next write).
     *
     * `args` and `attachment` are the socket's own stored values and are only READ
     * here, to build the key. What the handler receives is a copy — `handedArgs()`
     * and a fresh {@link socketIdentity} — made only when the query actually runs,
     * so every socket that shares a run skips both deep clones.
     */
    private resolveReactiveOutcomeDeduped(
        functionPath: string,
        args: Record<string, unknown>,
        handedArgs: () => Record<string, unknown>,
        isAdmin: boolean,
        attachment: SocketAttachment,
        cache: Map<string, SharedReactiveRun>,
        refreshBookmark: string | undefined,
    ): Promise<SubscriptionOutcome | null> {
        if (this.deliveryAuthorization) {
            return this.resolveReactiveOutcome(functionPath, handedArgs(), isAdmin, socketIdentity(attachment), refreshBookmark);
        }
        const { key, leader } = this.reactiveRunKey(functionPath, args, attachment);
        const cached = cache.get(key);

        if (cached !== undefined) {
            return this.joinReactiveRun(cached, functionPath, handedArgs, isAdmin, attachment, refreshBookmark);
        }

        const pending = this.resolveReactiveOutcome(functionPath, handedArgs(), isAdmin, socketIdentity(attachment), refreshBookmark);

        cache.set(key, { leader, pending });

        return pending;
    }

    /**
     * The key two reactive runs share under, and — when it leaves the caller out —
     * the full identity key of the socket that starts the run.
     *
     * Admin/reserved reads (see {@link isIdentityIndependent}) never carry the
     * caller. A user query carries it unless its path is in
     * {@link ShardDO.identityFreePaths}: a tracked run of it already finished
     * without reading identity, and none has read it since. A path's first run is
     * therefore always keyed, and the moment any run reads identity the path is
     * keyed again for good.
     */
    private reactiveRunKey(functionPath: string, args: Record<string, unknown>, attachment: SocketAttachment): { key: string; leader?: string } {
        if (this.isIdentityIndependent(functionPath)) {
            // eslint-disable-next-line unicorn/no-null -- reactiveCacheKey's identity arg is `null | string`; null = the identity-independent bucket
            return { key: reactiveCacheKey(functionPath, args, null) };
        }

        // The key reads the identity, never keeps it, so the stored one serves without a copy.
        const caller = subscriptionIdentityKey(attachment);

        return this.identityFreePaths.has(functionPath)
            ? { key: reactiveCacheKey(functionPath, args, IDENTITY_FREE_RUN), leader: caller }
            : { key: reactiveCacheKey(functionPath, args, caller) };
    }

    /**
     * Join a run another socket started. A run keyed by caller is joined as is.
     * One keyed without it was started on the strength of earlier runs, and the
     * handler may still read the caller on a branch none of them took — so a
     * socket with a different identity only takes the result if the path is still
     * unmarked once the run has settled (every accessor marks synchronously, and
     * the result is encoded before the run settles, see
     * {@link ShardDO.settleIdentityUse}), and that encoding succeeded. Otherwise,
     * and on a rejection whose message may carry the leader's data, it runs the
     * query under its own identity.
     */
    private joinReactiveRun(
        run: SharedReactiveRun,
        functionPath: string,
        handedArgs: () => Record<string, unknown>,
        isAdmin: boolean,
        attachment: SocketAttachment,
        refreshBookmark?: string,
        gateOwnRun = false,
    ): Promise<SubscriptionOutcome | null> {
        if (run.leader === undefined || run.leader === subscriptionIdentityKey(attachment)) {
            return run.pending;
        }

        // Only the joiner's own run takes the read gate, never the wait on the leader: see resolveSeedOutcome.
        const ownRun = (): Promise<SubscriptionOutcome | null> => {
            const resolve = async (): Promise<SubscriptionOutcome | null> =>
                this.resolveReactiveOutcome(functionPath, handedArgs(), isAdmin, socketIdentity(attachment), refreshBookmark);

            return gateOwnRun ? this.runShared(resolve) : resolve();
        };

        // An unmarked path's outcome is encoded in settle, so a missing encoding means it failed.
        return run.pending.then(
            (outcome) =>
                outcome?.identityTracked === true && !this.identityReadPaths.has(functionPath) && this.encodedOutcomes.has(outcome) ? outcome : ownRun(),
            ownRun,
        );
    }

    /**
     * Run a read-only dispatch under the host's read gate, or directly on a host
     * with an input gate, which has none.
     *
     * The gated read must never wait on same-shard work that needs the write
     * gate (a self-fetch to a mutation on this shard, say): that work waits for
     * the read to finish, and the two deadlock. The host lets a read upgrade
     * only for work in its own async chain.
     */
    private runShared<T>(function_: () => Promise<T>): Promise<T> {
        return this.shardHost.runShared?.(function_) ?? function_();
    }

    /**
     * Single-flight for subscription seeds: identical seeds (same key as the
     * refresh dedup) that start while one is in flight join it, so a reconnect
     * storm runs each distinct query once instead of once per socket.
     *
     * `stamp` is the write generation AND the CDC cursor/epoch the seed read
     * before running. A joiner stamps the shared result with its OWN cursor, so
     * it may only join a run that started at the same one — otherwise a pre-write
     * result could go out under a post-write cursor and a later reconnect would
     * be told to `resume` on it. The generation alone is not enough: it is bumped
     * in `flushChangedTables` after awaits, while the cursor has already moved.
     *
     * In flight only: an entry is dropped when its run settles. A finished result
     * cannot be retained, because a query may read `.global()`, KV or vector data
     * that changes without any local write to bump either stamp.
     */
    private resolveSeedOutcome(
        functionPath: string,
        args: Record<string, unknown>,
        handedArgs: () => Record<string, unknown>,
        isAdmin: boolean,
        attachment: SocketAttachment,
        stamp: string,
    ): Promise<SubscriptionOutcome | null> {
        // A seed only ever runs a query, so its run takes the host's read gate (see {@link ShardDO.isQueryFunction}).
        // The module load goes first and outside it: a load takes the write gate, and a read asking for that has to
        // wait until it is the only reader. A joiner waits on the leader's run outside the gate for the same reason:
        // holding a read slot while the leader waits to be the only reader would leave both waiting forever.
        const runSeed = async (): Promise<SubscriptionOutcome | null> => {
            const preparation = isAdmin ? undefined : this.prepareForLiveQueryGate(functionPath);

            if (preparation !== undefined) {
                await preparation;
            }

            return this.runShared(async () => this.resolveReactiveOutcome(functionPath, handedArgs(), isAdmin, socketIdentity(attachment)));
        };

        if (this.deliveryAuthorization) {
            return runSeed();
        }

        // Keyed by stamp too rather than one map per stamp: admin seeds stamp no
        // epoch, so interleaved admin and user seeds would keep evicting each other.
        const { key: runKey, leader } = this.reactiveRunKey(functionPath, args, attachment);
        const key = `${stamp}\u0000${runKey}`;
        const inFlight = this.seedRuns.get(key);

        if (inFlight !== undefined) {
            return this.joinReactiveRun(inFlight, functionPath, handedArgs, isAdmin, attachment, undefined, true);
        }

        // Every caller, leader included, awaits the `finally` chain, so a rejection reaches each of them and none dangles.
        const shared: Promise<SubscriptionOutcome | null> = runSeed().finally(() => {
            if (this.seedRuns.get(key)?.pending === shared) {
                this.seedRuns.delete(key);
            }
        });

        this.seedRuns.set(key, { leader, pending: shared });

        return shared;
    }

    /**
     * Who is calling the admin plane: the root `env.LUNORA_ADMIN_TOKEN` bearer
     * (constant-time compared) yields `{}`, a worker-minted admin signal yields
     * the named token it vouches for, anything else `undefined`. Closed when the
     * root token is unset, so admin introspection is opt-in rather than exposed
     * by default — and the root token is also the signal's key, so named tokens
     * go dark with it.
     */
    private async adminCaller(request: Request): Promise<undefined | { tokenName?: string }> {
        const token = ((this.env ?? {}) as { LUNORA_ADMIN_TOKEN?: string }).LUNORA_ADMIN_TOKEN;

        if (!token || token.length === 0) {
            return undefined;
        }

        const supplied = extractBearerToken(request.headers.get("authorization"));

        if (supplied !== undefined && constantTimeEqual(supplied, token)) {
            return {};
        }

        const signal = request.headers.get(ADMIN_SIGNAL_HEADER);
        const tokenName = signal === null ? undefined : await verifyAdminSignal(token, signal);

        return tokenName === undefined ? undefined : { tokenName };
    }

    /**
     * Drive a streaming-query iterator end-to-end:
     * 1. Allocate a per-id {@link AbortController} so a later `unsubscribe`
     * (or socket close) tears the user iterator down.
     * 2. Send a `{type:"ack"}` so the client knows the stream started before
     * any chunks land.
     * 3. Pump every yielded chunk through a `{type:"chunk"}` frame.
     * 4. On normal completion send `{type:"complete"}`; on throw send
     * `{type:"error"}`. Either way drop the controller.
     */

    private async handleStream(
        ws: ShardSocketLike,
        id: string,
        functionPath: string,
        args: Record<string, unknown>,
        sinceSeq = 0,
        generation?: number,
    ): Promise<void> {
        // Read once, up front: the identity the handler runs under must be
        // captured BEFORE the first await and passed by value, because the
        // iterator is pulled long after this frame was dispatched.
        const attachment = this.readAttachment(ws);
        if (this.deliveryAuthorization) {
            this.sendSubscriptionError(ws, id, "NOT_IMPLEMENTED", DELIVERY_MODE_UNSUPPORTED);
            return;
        }

        const reservation = this.reserveStream(ws, id);

        if (reservation === undefined) {
            return;
        }

        let durableAttached = false;

        try {
            durableAttached = await this.startStream(ws, id, functionPath, args, attachment, reservation.controller, sinceSeq, generation);
        } catch (error: unknown) {
            if (!isStreamCancelled(reservation.controller)) {
                reportStreamError(ws, id, error, "unhandled stream error");
            }
        } finally {
            this.releaseStream(ws, id, reservation.cancellers, reservation.controller, durableAttached);
        }
    }

    private reserveStream(ws: ShardSocketLike, id: string): { cancellers: Map<string, AbortController>; controller: AbortController } | undefined {
        const existingCancellers = this.streamCancellers.get(ws);

        // One live stream per `id`, refused rather than silently replacing the
        // incumbent. `id` is client-chosen (straight off the frame) and the cap
        // below reads `cancellers.size`, so re-sending one id used to defeat the
        // cap outright: N pumps ran under a single map entry, the second `set`
        // orphaned the first `AbortController` (so neither `unsubscribe` nor
        // `webSocketClose` could reach it), and whichever pump finished first
        // deleted the entry its siblings were still cancelled through.
        if (existingCancellers?.has(id)) {
            this.sendFrame(
                ws,
                JSON.stringify({
                    error: { code: "STREAM_ID_IN_USE", message: `stream id ${JSON.stringify(id)} is already live on this socket` },
                    id,
                    type: "error",
                }),
                "control",
            );

            return undefined;
        }

        // Enforce the per-socket in-flight cap before allocating any state
        // for the new stream. A rejected stream never lands in the
        // canceller map, so a flurry of rejections can't push the count
        // past the cap.
        if ((existingCancellers?.size ?? 0) >= ShardDO.MAX_STREAMS_PER_SOCKET) {
            this.sendFrame(
                ws,
                JSON.stringify({
                    error: { code: "TOO_MANY_STREAMS", message: `stream cap of ${String(ShardDO.MAX_STREAMS_PER_SOCKET)} reached on this socket` },
                    id,
                    type: "error",
                }),
                "control",
            );

            return undefined;
        }

        const cancellers = existingCancellers ?? socketMap(this.streamCancellers, ws);
        const controller = new AbortController();
        cancellers.set(id, controller);
        return { cancellers, controller };
    }

    private async startStream(
        ws: ShardSocketLike,
        id: string,
        functionPath: string,
        args: Record<string, unknown>,
        attachment: SocketAttachment,
        controller: AbortController,
        sinceSeq: number,
        generation?: number,
    ): Promise<boolean> {
        const preparation = this.prepareFunction(functionPath, "stream");

        if (preparation !== undefined) {
            try {
                await preparation;
            } catch (error: unknown) {
                if (!isStreamCancelled(controller)) {
                    reportStreamError(ws, id, error, "stream preparation failed");
                }

                return false;
            }
        }

        // An unsubscribe or close can land while a cold module is loading.
        // The reservation makes either one visible before a pump exists.
        if (this.isStreamStopped(ws, controller)) {
            return false;
        }

        const iterable = this.executeStream(functionPath, args, socketIdentity(attachment));

        if (!iterable) {
            trySendFrame(ws, JSON.stringify({ error: { code: "NOT_FOUND", message: `stream not registered: ${functionPath}` }, id, type: "error" }));

            return false;
        }

        if (iterable.durable) {
            await this.attachDurableStream(
                ws,
                id,
                functionPath,
                args,
                { durable: iterable.durable, iterator: iterable.iterator },
                controller,
                sinceSeq,
                generation,
            );

            return true;
        }

        await this.pumpStream(ws, id, iterable.iterator, controller);

        return false;
    }

    private async pumpStream(
        ws: ShardSocketLike,
        id: string,
        iterator: NonNullable<ReturnType<ShardDO["executeStream"]>>["iterator"],
        controller: AbortController,
    ): Promise<void> {
        trySendFrame(ws, JSON.stringify({ id, type: "ack" }));

        for await (const chunk of iterator(controller.signal)) {
            if (isStreamCancelled(controller)) {
                break;
            }

            // A credential can lapse mid-stream: the inbound check ran once,
            // on the frame that STARTED this stream, and a pump can outlive
            // it indefinitely. Tear the iterator down rather than keep
            // pushing the user's data at an expired socket.
            if (this.dropIfLapsed(ws)) {
                controller.abort();

                break;
            }

            // Defensive backpressure: when the runtime surfaces
            // `bufferedAmount`, pause iteration if the socket already
            // has > 1 MiB queued. Without this, a slow consumer can
            // make the runtime's outbound buffer grow without bound
            // while we keep pumping `ws.send` calls.
            await awaitWsDrain(ws);

            // Unsubscribe can release this id while this pump is waiting for
            // backpressure. Do not let its pending chunk land on a new stream
            // that has since reused the same id.
            if (isStreamCancelled(controller)) {
                break;
            }

            // The drain can outlast the credential or the revalidation window.
            if (this.dropIfLapsed(ws)) {
                controller.abort();

                break;
            }

            ws.send(JSON.stringify({ data: encodeWire(chunk), id, type: "chunk" }));
        }

        if (!isStreamCancelled(controller)) {
            ws.send(JSON.stringify({ id, type: "complete" }));
        }
    }

    private isStreamStopped(ws: ShardSocketLike, controller: AbortController): boolean {
        return isStreamCancelled(controller) || this.closingSockets.has(ws);
    }

    private releaseStream(
        ws: ShardSocketLike,
        id: string,
        cancellers: Map<string, AbortController>,
        controller: AbortController,
        durableAttached: boolean,
    ): void {
        if (durableAttached || cancellers.get(id) !== controller) {
            return;
        }

        cancellers.delete(id);

        // Drop the now-empty per-socket canceller map so a socket that churns
        // through many short-lived streams doesn't accumulate empty `Map`s.
        if (cancellers.size === 0) {
            this.streamCancellers.delete(ws);
        }
    }

    /**
     * Attach a socket to a **durable** stream run.
     *
     * Everything about the run's lifecycle — who may attach to a stored
     * transcript, when a dead run is reclaimed, driving the producer — lives in
     * `@lunora/shard-engine`'s {@link DurableStreamRunner}, because none of it is
     * Cloudflare-specific. This method is the socket adapter: it derives the run
     * key, turns the WebSocket into a sink, and wires the client's cancel.
     *
     * The run key folds in the socket's **verified identity**. Sharing a live run
     * is the feature — a second tab of the same user watches one generation
     * instead of paying for two — but an attach never drives the handler, so a
     * run shared across identities would also skip the procedure's RLS
     * middleware. Identity-scoping the key is what keeps that impossible.
     */
    private async attachDurableStream(
        ws: ShardSocketLike,
        id: string,
        functionPath: string,
        args: Record<string, unknown>,
        registration: { durable: { ttlMs?: number }; iterator: (signal: AbortSignal) => AsyncIterable<unknown> },
        controller: AbortController,
        sinceChunk: number,
        generation?: number,
    ): Promise<void> {
        const attachment = this.readAttachment(ws);
        // An ANONYMOUS caller shares nothing. Falling back to a constant here
        // collapsed every anonymous caller onto one key, so the second caller
        // read the first one's transcript and the handler never ran for them —
        // the same cross-caller leak the identity scope closes for signed-in
        // users, on the path where there is no identity to check. The socket's
        // connection id keeps each one to its own run; the cost is that an
        // anonymous reload starts over, which is the honest answer when nothing
        // durable identifies the caller.
        const caller = attachment.userId ?? anonymousStreamCaller(attachment, id);
        // The claims are part of the key: a run produced under one tenant's claims is never attached to the same user's
        // socket after a claims change, which starts a run of its own, as a cold resume would.
        const runKey = `${caller}\u0000${claimsFingerprint(attachment.userId, attachment.identity)}\u0000${functionPath}:${stableWireKey(args)}`;
        const cancellers = socketMap(this.streamCancellers, ws);
        const frames = streamFrames(ws, id);

        frames.ack();

        const detach = (): void => {
            if (cancellers.get(id) === controller) {
                cancellers.delete(id);
            }

            // Drop the now-empty per-socket canceller map so a socket that churns
            // through many short-lived streams doesn't accumulate empty `Map`s.
            if (cancellers.size === 0) {
                this.streamCancellers.delete(ws);
            }
        };

        let delivered = 0;

        const sink: DurableStreamSink = {
            chunk: (chunk) => {
                if (chunk.seq <= delivered) {
                    return true;
                }

                // Same mid-run expiry rule as the ephemeral pump. `false` is the
                // sink contract's "this consumer is gone", so the runner drops it
                // and the transcript keeps producing for whoever else is attached.
                if (this.dropIfLapsed(ws)) {
                    detach();

                    return false;
                }

                delivered = chunk.seq;

                return frames.chunk(chunk.data, chunk.seq, chunk.generation);
            },
            complete: () => {
                frames.complete();
                detach();
            },
            fail: (failure) => {
                frames.fail(failure);
                detach();
            },
        };

        // Cancelling a durable stream detaches this consumer; the producer keeps
        // going so the transcript completes for whoever attaches next. That is
        // the whole point of declaring it durable.
        controller.signal.addEventListener("abort", () => {
            this.durableStreams.detach(runKey, sink);
            detach();
        });

        await this.durableStreams.attach({
            ...(generation === undefined ? {} : { generation }),
            iterator: registration.iterator,
            runKey,
            sinceChunk,
            sink,
            ...(registration.durable.ttlMs === undefined ? {} : { ttlMs: registration.durable.ttlMs }),
        });
    }

    /**
     * `__lunora_admin__:releaseShardRegistration`: drop this shard from the
     * registry for each named table it holds no rows of, and keep it for the rest.
     * See {@link ShardRegistration.release} for why the shard, not the caller,
     * decides.
     */
    private async handleReleaseShardRegistration(args: Record<string, unknown>): Promise<Response> {
        const { dryRun, tables } = parseReleaseShardRegistrationArgs(args);

        const result = await this.shardRegistration.release(tables, dryRun);

        if (!dryRun && result.released.length > 0) {
            this.recordAudit(args, "releaseShardRegistration", { detail: { released: result.released } });
        }

        return adminResponse(result);
    }

    /**
     * Drain the tables written during the in-flight RPC and re-run every
     * subscription that depends on one of them. Called after `handleRpc`
     * resolves, and per-batch during a data migration via
     * `flushMigrationProgress`. No-op when nothing was written.
     *
     * When the DO state exposes `waitUntil`, the refresh runs off the
     * response path so the client doesn't block on subscription fan-out —
     * a wide subscription set on a hot DO could otherwise add tens of ms
     * to every write's tail latency. The user-facing write is already
     * durable by the time we return; subscribers observe the change
     * shortly after.
     */
    private async flushChangedTables(): Promise<void> {
        const changed = this.pendingChangedTables;
        const changedKeys = this.pendingChangedKeys;
        const changedBookmarks = this.pendingChangedBookmarks;
        const globalWrites = this.pendingGlobalWriteTables;

        this.pendingChangedTables = undefined;
        this.pendingChangedKeys = undefined;
        this.pendingChangedBookmarks = undefined;
        this.pendingGlobalWriteTables = undefined;

        if (!changed || changed.size === 0) {
            return;
        }

        // Past the commit: a read cached while a global write's transaction was open holds the old row.
        for (const table of globalWrites ?? []) {
            this.reactiveCache?.invalidateTable(table);
        }

        // Merged before the awaits below, in the order the writes committed: a later write whose flush
        // got past them first would otherwise take the lower generation, and this one's refresh, read at
        // its older bookmark, could replace the newer value. Merged together, the batch reads at both.
        this.mergeSubscriptionRefresh(new Set(changed), changedKeys, changedBookmarks === undefined ? undefined : new Set(changedBookmarks.values()));

        // A failed arm must not fail a write that already committed; the next
        // cold start's bootstrap sweep re-derives the alarm from the table.
        await this.armTtlSweepAfterWrite(changed).catch((error: unknown) => {
            this.recordShapeError("ttl:arm", error);
        });

        // Past the response: the write is durable and nothing below depends on
        // the registry having heard about it. Checked here first so a shard with
        // no registry pays nothing on the write path.
        if (this.shardRegistry() !== undefined) {
            await this.deferPastResponse(this.shardRegistration.register(changed));
        }

        await this.startSubscriptionRefresh();
    }

    /**
     * Merge `changed` into the coalesced refresh state. Shared by a local write's flush and the global
     * poll tick, which learns of another shard's `.global()` write, so both coalesce into one pass.
     */
    private mergeSubscriptionRefresh(
        changed: Set<string>,
        changedKeys: Map<string, IndexKeyEntry[] | undefined> | undefined,
        changedBookmarks: ReadonlySet<string> | undefined,
    ): void {
        this.writeGeneration += 1;

        // Merge the written tables into the coalesced refresh set.
        if (this.pendingRefreshTables) {
            for (const table of changed) {
                this.pendingRefreshTables.add(table);
            }
        } else {
            this.pendingRefreshTables = changed;
        }

        this.pendingRefreshKeys = mergeChangedKeys(this.pendingRefreshKeys, changedKeys, changed);

        for (const bookmark of changedBookmarks ?? []) {
            this.pendingRefreshBookmarks ??= new Set<string>();
            this.pendingRefreshBookmarks.add(bookmark);
        }
    }

    /** Start the drain of the merged refresh state, unless one is running or nothing is pending. */
    private async startSubscriptionRefresh(): Promise<void> {
        if (this.pendingRefreshTables === undefined) {
            return;
        }

        // Single-waiter coalescing: if a refresh pass is already draining, it
        // will observe the tables we just merged before it finishes, so a burst
        // of mutations collapses into one extra pass instead of one pass each.
        // This mirrors the in-flight evaluation lock that keeps a hot shard from
        // re-running every live query once per write.
        if (this.refreshInFlight) {
            return;
        }

        // The drain loop re-runs each subscription under the socket's OWN
        // verified identity (stamped on the attachment at upgrade), threaded as
        // an explicit `SubscriptionIdentity` by value — so the deferred re-run
        // neither reads nor mutates the shared per-request identity fields.
        // Crucial here because this refresh is dispatched via `waitUntil` (a
        // LATER macrotask), where a concurrent in-flight RPC owns
        // `currentRequestUserId`. See {@link SubscriptionIdentity}.

        // Two independent fan-outs share the post-write watermark: the legacy
        // subscription re-execution path and the shape poke protocol (poke
        // subscribers only exist on shape-aware shards, so the poke arm is a
        // no-op there). Both run inside the coalescing drain loop so a burst of
        // writes collapses into one extra pass, and both defer off the response
        // path when `waitUntil` is available so the write's tail latency stays
        // flat.
        // `background` returns false when the host cannot outlive the response,
        // in which case the drain has to be awaited inline. Built once and passed
        // in, NOT called twice: `drainSubscriptionRefreshes()` starts the drain,
        // so evaluating it in both arms would start a second one.
        const drain = this.drainSubscriptionRefreshes();

        if (this.runner.background(drain)) {
            return;
        }

        await drain;
    }

    /**
     * Drain {@link ShardDO.pendingRefreshTables} one coalesced batch at a time
     * until it is empty, then release the {@link ShardDO.refreshInFlight} gate.
     * Tables merged by a `flushChangedTables` that lands mid-pass are picked up
     * by the next loop iteration, so every committed write is observed by a
     * refresh that runs after it — bursts simply share a pass. The post-write
     * high-watermark and live-socket set are re-read inside each
     * `refreshSubscriptions` / `pokeShapeSubscribers` call, so a later batch
     * always reflects the latest committed state.
     */
    private async drainSubscriptionRefreshes(): Promise<void> {
        // Defensive re-entry guard: the real coalescing gate lives in the sole
        // caller (`flushChangedTables` returns early when a drain is in flight),
        // so this should never fire. It is belt-and-suspenders against a future
        // direct caller — not the load-bearing coalescer.
        if (this.refreshInFlight) {
            return;
        }

        this.refreshInFlight = true;

        // Per-DRAIN run counter, keyed by reactor path — the convergence bound.
        // Scoped to the drain rather than to the instance so an app under
        // sustained legitimate write load is never throttled: a new drain starts
        // every reactor's budget over. What it does catch is the reactor whose own
        // writes keep changing its own read, which cascades within ONE drain and
        // would otherwise spin the shard forever.
        const reactorRuns = new Map<string, number>();

        try {
            let batch = this.pendingRefreshTables;
            let batchKeys = this.pendingRefreshKeys;
            let batchBookmarks = this.pendingRefreshBookmarks;

            while (batch && batch.size > 0) {
                this.pendingRefreshTables = undefined;
                this.pendingRefreshKeys = undefined;
                this.pendingRefreshBookmarks = undefined;

                // Resolve the post-write cut once per coalesced batch; it covers
                // every write merged into this batch. Run the legacy refresh and
                // the shape poke fan-out together off the same watermark.
                const frameCursor = this.currentCdcCursor();
                const frameEpoch = this.currentCdcEpoch();

                // eslint-disable-next-line no-await-in-loop -- passes are intentionally sequential: each observes the prior pass's committed state and the tables merged while it ran
                await Promise.all([
                    this.refreshSubscriptions(batch, frameCursor, frameEpoch, batchKeys, refreshReadBookmark(batchBookmarks)),
                    this.pokeShapeSubscribers(batch, frameCursor, frameEpoch),
                    this.relay?.onFlush(batch, frameCursor ?? 0),
                ]);

                // Reactors run AFTER the read fan-out, not alongside it. Two
                // reasons: subscribers should observe the state the mutation
                // committed before a reactor mutates it further (the reactor's own
                // writes re-enter this loop and push again), and a reactor opens a
                // write transaction — which has no business racing the read
                // fan-out inside one `Promise.all`.
                // eslint-disable-next-line no-await-in-loop -- same sequencing contract as the fan-out above
                await this.dispatchReactors(batch, reactorRuns);

                batch = this.pendingRefreshTables;
                batchKeys = this.pendingRefreshKeys;
                batchBookmarks = this.pendingRefreshBookmarks;
            }

            // Every consumer that was going to advance its durable cursor for
            // these writes has done so, so this is the point at which the
            // retention floor is highest and a sweep reclaims the most. Throttled
            // internally, and a no-op unless retention is configured.
            this.cdcRetention.sweep();
        } finally {
            this.refreshInFlight = false;
        }
    }

    /**
     * For every live subscription whose query reads one of `changed`, re-run
     * the query and push a fresh `{ type: "data" }` frame when the result
     * differs from the last one sent. Subscriptions with no `functionPath`
     * (legacy delta-only) are left to `broadcastDelta`.
     *
     * The per-socket loop runs in parallel across sockets, bounded so a
     * shard with thousands of live subscribers doesn't spin up thousands
     * of `executeSubscription` calls in lockstep and saturate the DO
     * isolate. Within a single socket we stay sequential — the same
     * subscription set is small (cap of {@link ShardDO.MAX_SUBSCRIPTIONS_PER_SOCKET}).
     *
     * ----------------------------------------------------------------------
     * Sockets on the same `(functionPath, args)` share ONE run per flush.
     * ----------------------------------------------------------------------
     * Only the run and its outcome (value AND `tables`/`ranges` footprint) are
     * shared, through {@link ShardDO.resolveReactiveOutcomeDeduped}; the frame is
     * still built per socket (`pushSubscriptionData`), since each socket's memo
     * decides between a delta, a snapshot and nothing. Sharing is bounded by
     * {@link ShardDO.reactiveRunKey}: equal identity, or a path observed never
     * reading its caller.
     *
     * Two consequences are deliberate. A shared run records its function metrics,
     * scan attribution and `ctx.log` lines once, not once per subscriber. And a
     * shared run that throws fails every socket sharing it under the same key; a
     * socket of another identity that joined an identity-free run re-runs on its
     * own instead (see {@link ShardDO.joinReactiveRun}). Either way the memo is
     * left untouched, so the subscription re-runs next flush.
     *
     * The opt-in {@link ReactiveCache} (`ShardDOOptions.reactiveCache`) does NOT
     * cover this, despite the shared key shape: it wraps `/rpc` query dispatch
     * (see {@link ShardDO.runCachedQuery}), while a refresh runs through
     * `executeSubscription`, which never consults it. It cannot, either — a cache
     * hit produces a value with no footprint, so routing refreshes through it
     * would quietly empty every memo's dependency set and stop the subscription
     * updating at all.
     */

    /**
     * Count and log a subscription-delivery error that its caller is about to
     * swallow (DO-01) — `refreshSubscriptions`' per-`(socket, sub)` catch and
     * `pokeShapeSubscribers`' per-socket catch both call this instead of a bare
     * `catch { continue; }`, so a live query or shape poke that throws
     * DETERMINISTICALLY on every flush is counted on `metrics.subscriptionRefreshErrors`
     * and shows up in the studio's Live Logs, rather than repeating silently for
     * the life of the socket. Factored out because both call sites need the
     * identical counter-then-best-effort-log shape, and duplicating it inline
     * pushed each closure over the file's cognitive-complexity budget.
     *
     * `lastTelemetrySink` (not a threaded `sink`) because both flush workers run
     * with no `ctx` — the same stand-in `flushTelemetry` uses.
     *
     * `error` is a caught INTERNAL failure surfaced from a background
     * refresh/poke pass, not a value a developer chose to log via `ctx.log` —
     * so `recordUserLog`'s "args are not redacted" contract (see its
     * docstring) does not apply here: a thrown value can carry an arbitrary
     * `cause`, stack, or custom own property (a handler can `throw
     * Object.assign(new Error(...), { row })`), and `args` rides raw into any
     * `sink.onLog` an operator has configured. Route it through the same
     * `toErrorBody` envelope every other error-crossing boundary in this file
     * uses (see `errorToResponse`, the shape-seed catches above) so only a
     * bounded `{ code, message }` — not the raw error — reaches the sink.
     */
    private recordSubscriptionRefreshError(functionPath: string, error: unknown, fields: Record<string, unknown>): void {
        this.metrics.subscriptionRefreshErrors += 1;

        try {
            const { body } = toErrorBody(error, { fallbackCode: "SUBSCRIPTION_REFRESH_FAILED", redactedMessage: "subscription refresh failed" });

            this.recordUserLog(functionPath, "error", [body], body.message, fields, this.lastTelemetrySink, "subscriptionRefreshError");
        } catch {
            // Best-effort, matching every other telemetry call on this path.
        }
    }

    /** The caller identity a failing subscription is latched under; `""` (matching nothing) when the socket has no failure streak to look up. */
    private failureIdentityKey(ws: ShardSocketLike, attachment: SocketAttachment): string {
        return this.subscriptionFailures.hasFailures(ws) ? subscriptionIdentityKey(socketIdentity(attachment)) : "";
    }

    /** A same-args re-subscribe is the client's retry at the hint and keeps the streak; new args start afresh. */
    private restartFailureStreakUnlessRetry(ws: ShardSocketLike, subId: string, previous: SubscriptionQuery | undefined, query: SubscriptionQuery): void {
        if (!isSameSubscription(previous, query)) {
            this.subscriptionFailures.clear(ws, subId);
        }
    }

    /**
     * A failure no retry can change: an access denial (revoked), a result past the size cap, and on a guarded socket a
     * persist failure. A subscription hitting one ends rather than latching for backoff.
     */
    private isDeterministicSubscriptionFailure(error: unknown): boolean {
        return (
            isDeliveryAccessDenied(error) ||
            (isLunoraError(error) &&
                (error.code === "SUBSCRIPTION_RESULT_TOO_LARGE" || (this.deliveryAuthorization !== undefined && error.code === "SUBSCRIPTION_PERSIST_FAILED")))
        );
    }

    /** The refresh sweep's answer to a subscription run that threw. */
    private failRefresh(ws: ShardSocketLike, subId: string, functionPath: string, error: unknown, attachment: SocketAttachment): void {
        // A memo restored after a wake has never produced a result here. Kept, it would skip every later write to
        // another table even after the backoff; forgotten with its persisted set, any write retries the subscription
        // and its next successful run records the set again.
        if (this.socketIndex.forgetRestoredMemo(ws, subId)) {
            this.persistSubscriptionTables(ws, subId);
        }

        // A throwing subscription must not abort the refresh of its
        // siblings, nor fail the mutation that triggered it. The memo
        // is left untouched ("unknown deps"), so the subscription is
        // retried — but not on every flush: a failure that repeats
        // (a bad handler cast, say) is latched with a growing backoff
        // and announced to the client once. See `noteFailingSubscription`.
        // Errors a retry cannot fix end the subscription rather than latch it.
        if (this.isDeterministicSubscriptionFailure(error)) {
            if (isDeliveryAccessDenied(error)) {
                this.revokeSubscription(ws, subId);
                return;
            }
            this.unsubscribe(ws, subId);
            // `toErrorBody` resolves the catalog hint (and redacts as the other paths do); the client no longer
            // falls back to one when it rebuilds the error.
            const { body } = toErrorBody(error);

            this.sendSubscriptionError(ws, subId, body.code, body.message, body);
            this.recordSubscriptionRefreshError(functionPath, error, { subId });
            return;
        }
        this.noteFailingSubscription(ws, subId, functionPath, error, attachment);
    }

    /**
     * A subscription's refresh threw: count and log it, latch it for backoff, and
     * tell the client the first time of a streak. The subscription stays
     * registered, so it recovers by itself once a retry succeeds.
     */
    private noteFailingSubscription(ws: ShardSocketLike, subId: string, functionPath: string, error: unknown, attachment: SocketAttachment): void {
        this.recordSubscriptionRefreshError(functionPath, error, { subId });

        const startsStreak = this.subscriptionFailures.recordFailure(ws, subId, subscriptionIdentityKey(socketIdentity(attachment)), Date.now());

        // A guarded socket is told nothing: its delivered view stays until the authority answers again, and a
        // refresh failure's message is not something that mode surfaces to the client.
        if (!startsStreak || this.deliveryAuthorization) {
            return;
        }

        const { body } = toErrorBody(error, { fallbackCode: "SUBSCRIPTION_REFRESH_FAILED", redactedMessage: "subscription refresh failed" });

        // The hint tells a client that honours it when to re-subscribe; a client that ignores it sees the frame it always did.
        this.sendSubscriptionError(ws, subId, body.code, body.message, body, this.subscriptionFailures.retryHintMs(ws, subId));
    }

    /**
     * Whether the subscription's memo proves its result unchanged by this flush, so
     * an authorized run can settle from the memo instead of re-running the query.
     */
    private memoSkipsRun(ws: ShardSocketLike, subId: string, changed: Set<string>, changedKeys?: Map<string, IndexKeyEntry[] | undefined>): boolean {
        const memo = this.socketIndex.memo(ws, subId);

        return (
            this.deliveryAuthorization !== undefined &&
            memo !== undefined &&
            memo.lastJson !== UNDELIVERED_BASELINE &&
            memoProvesUnchanged(memo, changed, changedKeys)
        );
    }

    /**
     * `frameCursor` / `frameEpoch` are the pass's post-write high-watermark, the
     * same for every sub it flushes, stamped on every frame as the cursor each
     * subscriber advances to.
     */
    private async refreshSubscriptions(
        changed: Set<string>,
        frameCursor: number | undefined,
        frameEpoch: string | undefined,
        changedKeys?: Map<string, IndexKeyEntry[] | undefined>,
        refreshBookmark?: string,
    ): Promise<void> {
        // Delivery authorization settles every subscription on every flush, so it never skips a socket.
        const sockets = [...this.runner.sockets()].filter((ws) => this.deliveryAuthorization !== undefined || this.socketIndex.mayCare(ws, changed));

        const generation = this.writeGeneration;

        // Flush-local dedup of reactive runs: sockets on the same
        // `(functionPath, args)` share ONE query run this pass under the key
        // `reactiveRunKey` gives them. Created fresh per flush so a result is never
        // reused across writes (see resolveReactiveOutcomeDeduped).
        const reactiveRunCache = new Map<string, SharedReactiveRun>();

        const refreshOne = async (ws: ShardSocketLike): Promise<void> => {
            // Claimed before the first await; see `SocketTableIndex.beginVisit`.
            const finishIndexVisit = this.socketIndex.beginVisit(ws);

            // Enforce token-expiry on the OUTBOUND path: a lapsed socket must not
            // keep receiving its user's live (RLS/`ctx.auth`-scoped) data. This is
            // the load-bearing check — a passive subscriber never sends an inbound
            // frame, so `webSocketMessage`'s check would never fire for it. Drop
            // the socket and skip its push.
            const attachment = this.readAttachment(ws);

            if (this.dropIfLapsed(ws, attachment)) {
                return;
            }

            // Resolved once per socket per flush, not once per affected
            // subscription below — both depend only on this socket, and are
            // identical for every subscription on it. See {@link SocketDelivery}.
            const delivery = this.socketDelivery(attachment);
            // Resolved once per socket per flush for the same reason: an admin
            // subscription's authorization is REVOCABLE, and the loop below
            // re-derives `isAdmin` from the function path alone.
            const adminAuthorized = await this.attachmentAdminAuthorized(attachment);

            // Only derived for a socket with a subscription in a failure streak: the
            // identity decides whether a backed-off subscription may run again.
            const identityKey = this.failureIdentityKey(ws, attachment);

            // `Object.keys` for the same reason as `broadcastDelta` — see there.
            const { subs } = attachment;

            const refreshQuery = async (
                subId: string,
                registration: symbol,
                functionPath: string,
                args: Record<string, unknown>,
                isAdmin: boolean,
                backingOff: boolean,
            ): Promise<void> => {
                // Every await below lets a `subscribe` replace `subId` (or an `unsubscribe` end it); from then on
                // `functionPath`/`args` name the old query, whose result or error must not reach the id.
                const current = (): boolean => this.holdsRegistration(ws, subId, registration);

                try {
                    // Re-run under the socket's OWN verified identity (stamped on the
                    // attachment at upgrade, unforgeable by the client) — passed BY
                    // VALUE, so this deferred re-run never reads or mutates the shared
                    // per-request identity fields. Without it an `rls()` / `ctx.auth`
                    // scoped live query would evaluate anonymous and return zero rows.
                    // (Admin + reserved flag reads ignore the identity payload.)
                    //
                    // `args` is the attachment's stored value; the authorization and the
                    // run share one copy of it.
                    const handedArgs = cloneArgsOnFirstUse(args);
                    let permit: SubscriptionDeliveryPermit | undefined;
                    if (this.deliveryAuthorization) {
                        permit = await this.authorizeSubscription(ws, subId, socketIdentity(attachment), functionPath, handedArgs());
                    }
                    if (this.deliveryAuthorization && permit === undefined) {
                        return;
                    }
                    // Backoff skips only the failing query's execution: the authorization above has already run, so a
                    // revocation during the window ends the subscription at once instead of at the next retry.
                    if (backingOff) {
                        return;
                    }
                    if (this.memoSkipsRun(ws, subId, changed, changedKeys)) {
                        this.sendSubscriptionSettlement(ws, subId, { cursor: frameCursor, epoch: frameEpoch, generation }, delivery, permit, true);
                        return;
                    }
                    const outcome = await this.resolveReactiveOutcomeDeduped(
                        functionPath,
                        args,
                        handedArgs,
                        isAdmin,
                        attachment,
                        reactiveRunCache,
                        refreshBookmark,
                    );

                    if (!current()) {
                        return;
                    }

                    if (!outcome) {
                        // A clean resolve to "nothing to deliver" still ends the failure streak.
                        this.subscriptionFailures.clear(ws, subId);
                        this.noteUnrecordedQuery(ws, subId);
                        // Says nothing about what the query read: the warm memo stays as it is, but neither a restored
                        // memo nor the persisted set may keep skipping writes outside the tables an earlier run read.
                        this.socketIndex.forgetRestoredMemo(ws, subId);
                        this.dropSubscriptionTables(ws, subId);

                        return;
                    }

                    // Backpressure: a write storm fanning out to a slow consumer
                    // would otherwise grow this socket's outbound buffer without
                    // bound (the runtime queues every `ws.send`). Pause this
                    // socket's fan-out until its buffer drains — the per-socket
                    // workers run in parallel, so one backed-up socket never
                    // stalls the others. Mirrors the `handleStream` gate.
                    await awaitWsDrain(ws);

                    if (!current()) {
                        return;
                    }

                    // A result moves a broadcast subscription to re-execution for good; this push is its full snapshot.
                    this.unmarkBroadcastSubscription(ws, subId);
                    this.pushSubscriptionData(ws, subId, outcome, { cursor: frameCursor, epoch: frameEpoch, generation }, delivery, permit);
                    this.subscriptionFailures.clear(ws, subId);
                } catch (error) {
                    if (current()) {
                        this.failRefresh(ws, subId, functionPath, error, attachment);
                    }
                }
            };

            for (const subId of Object.keys(subs)) {
                const query = subs[subId];

                // One guard, not two: a truthy `functionPath` already proves
                // `query` is present, and splitting them pushed this function
                // past the cognitive-complexity ceiling for no benefit.
                if (!query?.functionPath) {
                    continue;
                }

                const { functionPath } = query;

                // A subscription registered BEFORE the procedure was paywalled,
                // or gained a `rateLimit(...)` / Turnstile step, is still sitting
                // in this socket's hibernated attachment, and the
                // registration-time gate in `subscribe` can no longer see it.
                // Without this it keeps being re-run on every write for the life
                // of the socket — the paid result served free, or the
                // subscriber charged for writes it did not make.
                const registration = this.subscriptionRegistration(ws, subId);
                const dropped = this.dropIfNotLive(ws, subId, functionPath, adminAuthorized, registration);

                // Only a cold function is waited for; a warm one keeps the sweep synchronous.
                // eslint-disable-next-line no-await-in-loop -- subscriptions on one socket are refreshed in order
                if (dropped !== undefined && (await dropped)) {
                    continue;
                }

                const isAdmin = functionPath.startsWith(ADMIN_FUNCTION_PREFIX);

                // Read live, not from `subs`' snapshot: a `subscribe` replacing `subId` meanwhile took the entry out.
                const persistedTables = ownEntry(this.readAttachment(ws).subTables, subId);

                // A memo lost to hibernation comes back from the persisted table set, so a write to none of
                // those tables skips the run here and the socket is indexed again at the end of this visit.
                if (persistedTables !== undefined) {
                    this.socketIndex.restoreMemo(ws, subId, persistedTables, UNDELIVERED_BASELINE);
                }

                const memo = this.socketIndex.memo(ws, subId);

                if (!this.deliveryAuthorization && memoProvesUnchanged(memo, changed, changedKeys)) {
                    continue;
                }

                const backingOff = this.subscriptionFailures.isBackingOff(ws, subId, identityKey, Date.now());

                // An unguarded socket has no authorization to re-check, so a backed-off subscription is skipped outright.
                if (backingOff && !this.deliveryAuthorization) {
                    continue;
                }

                // eslint-disable-next-line no-await-in-loop -- subscriptions on one socket share its SQLite connection
                await refreshQuery(subId, registration, functionPath, query.args ?? {}, isAdmin, backingOff);
            }

            finishIndexVisit(subs);
        };

        // Bounded fan-out (default 8 in flight): each worker drains its sockets
        // one at a time so the per-subscription `awaitWsDrain` gate above paces a
        // slow consumer. See {@link runSocketPool}.
        await runSocketPool(sockets, (ws) => this.inRefreshBatch(ws, () => refreshOne(ws)));
    }

    /** A retried seed that failed again: the subscription stays registered and is answered with the next hint. */
    private retryFailedSeed(ws: ShardSocketLike, subId: string, functionPath: string, error: unknown): void {
        this.recordSubscriptionRefreshError(functionPath, error, { subId });
        this.subscriptionFailures.recordFailure(ws, subId, subscriptionIdentityKey(socketIdentity(this.readAttachment(ws))), Date.now());

        const { body } = toErrorBody(error, { fallbackCode: "SUBSCRIPTION_REFRESH_FAILED", redactedMessage: "subscription refresh failed" });

        this.sendSubscriptionError(ws, subId, body.code, body.message, body, this.subscriptionFailures.retryHintMs(ws, subId));
    }

    /**
     * Run {@link ShardDO.seedSubscription} and fail the ONE subscription — never
     * the socket — when its handler throws.
     *
     * The seed dispatches the user's query: it re-validates the args and runs
     * the procedure's auth/RLS middleware, so an anonymous socket subscribing to
     * an `authQuery`, a bad argument, or a handler `NOT_FOUND` rejects here.
     * Under the WS hibernation API a throw out of `webSocketMessage` is a
     * FATAL-CHANNEL error (see the analysis on `webSocketError`): the runtime
     * tears the socket down, taking every OTHER live subscription on it with
     * it — and the client already saw this subscribe's `ack`, which resets its
     * reconnect backoff, so it reconnects, resubscribes, throws again, and
     * spins at the initial delay for the life of the page.
     *
     * So: drop the just-registered subscription from the attachment and answer
     * with a structured `error` frame carrying the thrown error's code. The one
     * exception is a retry on an unguarded socket: a same-args re-subscribe of an
     * already-registered subscription stays registered and is answered with the
     * next retry hint (see {@link ShardDO.retryFailedSeed}). Mirrors
     * `refreshSubscriptions`' per-`(socket, sub)` catch on the write-flush half
     * of the same path, and `handleShapeSubscribe`'s rollback-then-error on a
     * failed shape seed.
     */
    private async seedSubscriptionGuarded(
        ws: ShardSocketLike,
        subId: string,
        query: SubscriptionQuery,
        functionPath: string,
        isAdmin: boolean,
        isRetry: boolean,
    ): Promise<void> {
        // A failure recorded while this seed ran (a flush, or a newer retry of the same id) is newer than its success.
        const streakAtStart = this.subscriptionFailures.streakMark(ws, subId);
        const registration = this.subscriptionRegistration(ws, subId);

        try {
            await this.seedSubscription(ws, subId, query, functionPath, isAdmin);
            this.subscriptionFailures.clearIfUnchanged(ws, subId, streakAtStart);
        } catch (error: unknown) {
            // A `subscribe` that replaced `subId` while this seed ran owns the id: the old query's failure is still
            // counted against its function, but must neither unsubscribe the replacement nor answer it with an error.
            if (!this.holdsRegistration(ws, subId, registration)) {
                this.recordSubscriptionRefreshError(functionPath, error, {});

                return;
            }

            // A same-args re-subscribe of a registered subscription is the client's retry at the hint (or a delta-merge
            // re-snapshot): it stays registered and answers with the next hint. The registration, not the in-memory
            // streak, is what marks it, because the registration survives hibernation and the streak does not; after a
            // wake the backoff restarts at its base delay rather than ending. Only a first seed is refused.
            // A guarded socket is never sent a hint, so its re-subscribe is refused as a first seed is, never left unanswered.
            if (isRetry) {
                if (this.deliveryAuthorization === undefined && !this.isDeterministicSubscriptionFailure(error)) {
                    this.retryFailedSeed(ws, subId, functionPath, error);

                    return;
                }

                // A retry cannot fix this error (or no hint can be sent), so the streak ends here and the seed is refused.
                this.subscriptionFailures.clear(ws, subId);

                if (isDeliveryAccessDenied(error)) {
                    this.revokeSubscription(ws, subId);

                    return;
                }
            }

            // Deregister first: a subscription that never seeded must not be
            // refreshed by the next write flush either.
            this.unsubscribe(ws, subId);
            this.recordSubscriptionRefreshError(functionPath, error, { subId });

            // Same redaction envelope as every other error-crossing boundary in
            // this file: a deliberate `LunoraError` keeps its code and message
            // (`UNAUTHORIZED`, `NOT_FOUND`, a validator's `BAD_REQUEST`), an
            // internal or bare throw is redacted.
            const { body, redacted } = toErrorBody(error, { fallbackCode: "SUBSCRIPTION_SEED_FAILED", redactedMessage: "subscription seed failed" });

            if (redacted) {
                // eslint-disable-next-line no-console -- server-side diagnostic: the client and the user log only see the redacted body
                console.error(`[@lunora/do] subscription seed failed for ${functionPath}:`, error);
            }

            this.sendSubscriptionError(ws, subId, body.code, body.message, body);
        }
    }

    /**
     * Seed a freshly-registered subscription with its first value. Runs the
     * query once, then takes one of two paths.
     *
     * The default path ships the full snapshot via {@link pushSubscriptionData}
     * — a first-time subscribe, an admin sub, or a reconnect whose read-set
     * changed (or fell outside the CDC retention window) since its cursor.
     *
     * The resume path sends a lightweight `resume` frame — a reconnecting client
     * that supplied `sinceSeq` and is still current keeps its cached value and
     * only advances its cursor, saving the full-snapshot round-trip.
     *
     * Either way the fresh result memoises this socket's diff baseline so later
     * write-flushes ({@link refreshSubscriptions}) can emit incremental deltas.
     *
     * MAY THROW: it runs the real handler (arg re-validation plus the whole
     * auth/RLS middleware chain). Every caller goes through
     * {@link ShardDO.seedSubscriptionGuarded}, which owns that failure.
     */
    private async seedSubscription(ws: ShardSocketLike, subId: string, query: SubscriptionQuery, functionPath: string, isAdmin: boolean): Promise<void> {
        const storedArgs = query.args ?? {};
        const seedArgs = cloneArgsOnFirstUse(storedArgs);
        // Seed under the socket's OWN verified identity (stamped on the attachment
        // at upgrade, unforgeable by the client) — read here and passed BY VALUE,
        // so even though a subscribe envelope can interleave with an in-flight RPC
        // (the seed parks at the handler's first non-storage await), we never read
        // the shared per-request identity field that RPC might be mutating. This is
        // what makes an `rls()` / `ctx.auth`-scoped live query return the
        // subscriber's own rows instead of evaluating anonymous.
        const attachment = this.readAttachment(ws);
        // The cursor, epoch and write generation are read BEFORE the run, and
        // that order is the point. The run may park on non-storage I/O (a
        // `.global()` D1 read, vectors, R2), which opens the input gate: a write
        // can commit there and its refresh push the post-write value. A cursor
        // read afterwards would stamp this pre-write result as covering that
        // write, and a reconnect presenting it would be answered `resume` and
        // keep the stale value until some later write. Stamped before, the
        // cursor can only under-claim, which costs a reconnect one snapshot.
        const readCursor = this.currentCdcCursor();
        const readEpoch = isAdmin ? undefined : this.currentCdcEpoch();
        const generation = this.writeGeneration;
        const registration = this.subscriptionRegistration(ws, subId);
        const permit = this.deliveryAuthorization
            ? await this.authorizeSubscription(ws, subId, socketIdentity(attachment), functionPath, seedArgs())
            : undefined;
        if (this.deliveryAuthorization && permit === undefined) {
            return;
        }
        const outcome = await this.resolveSeedOutcome(
            functionPath,
            storedArgs,
            seedArgs,
            isAdmin,
            attachment,
            `${String(generation)}|${String(readCursor)}|${String(readEpoch)}`,
        );

        if (!outcome) {
            if (!isAdmin && !functionPath.startsWith(FLAGS_FUNCTION_PREFIX)) {
                this.markBroadcastSubscription(ws, subId, functionPath);
            }

            return;
        }

        await this.watchGlobalReads(functionPath, outcome.tables);

        // A `subscribe` that replaced `subId` during the awaits above owns it now: this run's result, baseline and tables
        // belong to the old query, and recording them would answer, and later skip, the new one by the old one's reads.
        if (!this.holdsRegistration(ws, subId, registration)) {
            return;
        }

        const { sinceEpoch, sinceSeq } = query;
        // CDC cursors cannot prove that the client's value used the current authority epoch.
        const resume = this.deliveryAuthorization || isAdmin || sinceSeq === undefined ? undefined : this.evaluateResume(sinceSeq, outcome.tables, sinceEpoch);
        // A resume that sealed a forked timeline hands back the NEW epoch, which
        // the client must receive; otherwise the pre-run epoch pairs with the
        // pre-run cursor.
        const epoch = isAdmin ? undefined : (resume?.epoch ?? readEpoch);

        // The authorization and the query above yield; a socket whose window passed meanwhile gets neither a resume nor rows.
        if (this.dropIfLapsed(ws)) {
            return;
        }

        if (resume?.resumable) {
            // Never reached under delivery authorization: `resume` is forced to
            // `undefined` above, so a guarded socket always takes the permit-checked
            // path below. Do not let this branch send or seed without that check.
            //
            // Keep the per-socket baseline current (so the next change diffs
            // cleanly) but send only the cursor + epoch — the client already
            // holds an equivalent value at `sinceSeq`.
            this.seedSubscriptionMemo(ws, subId, outcome, generation);

            try {
                trySendFrame(ws, `{"type":"resume","id":${JSON.stringify(subId)}${cdcSuffix(resume.cursor ?? 0, epoch)}}`);
            } catch {
                /* socket may have closed between the ack and this seed */
            }

            return;
        }

        // A FRESH attachment read, not the one captured above: that one predates
        // the `resolveReactiveOutcome` await, and a `connect` envelope can land
        // during it. The identity above is deliberately by-value (see there);
        // the delivery facts are not, and reading them stale would drop a
        // `clientId`/capability this socket has since announced.
        this.pushSubscriptionData(ws, subId, outcome, { cursor: readCursor, epoch, generation }, this.socketDelivery(this.readAttachment(ws)), permit);
    }

    /**
     * Resolve the per-socket delivery facts a subscription push needs, from the
     * attachment the caller already holds.
     *
     * Takes the attachment rather than the socket deliberately: neither field
     * needs anything else from `ws`, and every caller has just read one. An
     * earlier shape took `ws` with the attachment as an optional hint, which
     * did not do what it claimed — `socketClientWatermark` read the attachment
     * again internally, so the "already read it" fast path still deserialized
     * twice on the refresh path and three times on the seed path.
     */
    private socketDelivery(attachment: SocketAttachment): SocketDelivery {
        return {
            clientWatermark: this.socketClientWatermark(attachment),
            pageDeltas: attachment.pageDeltas === true,
        };
    }

    /**
     * Drive the full `shape_subscribe` flow as one failure-aware unit: persist the
     * attachment, seed the shape, and ack ONLY once both succeed. A persist
     * rejection (`too_many`/`serialize_failed`) or a seed that can't resolve the
     * shape (unknown / RLS-denied / cross-shard-invalid) rolls the attachment back
     * and sends an `error` frame instead of acking — so a client is never left
     * acked but subscribed to a shape that will never deliver. Never throws (a
     * thrown `webSocketMessage` is fatal to the hibernating socket).
     */
    private async handleShapeSubscribe(ws: ShardSocketLike, subId: string, shape: ShapeSubscriptionQuery): Promise<void> {
        const status = this.shapeSubscribe(ws, subId, shape);

        if (status !== "ok") {
            const code = status === "too_many" ? "TOO_MANY_SUBSCRIPTIONS" : "SUBSCRIPTION_PERSIST_FAILED";
            const message = subscriptionRefusal(status === "too_many" ? "count" : "size", ShardDO.MAX_SUBSCRIPTIONS_PER_SOCKET, ShardDO.MAX_ATTACHMENT_BYTES);

            this.sendSubscriptionError(ws, subId, code, message);

            return;
        }

        // Seed the fresh shape with its initial membership as one insert-poke (or a
        // catch-up diff when the client is still current). On a resolve failure,
        // roll back the just-persisted attachment and error instead of acking.
        const seed = await this.seedShapeSubscription(ws, subId, shape);

        if (seed !== "ok") {
            this.shapeUnsubscribe(ws, subId);
            this.sendSubscriptionError(ws, subId, seed.code, seed.message, seed);

            return;
        }

        // Both persistence and seeding succeeded — ack last (the client keys pokes
        // by shape id, not the ack, so the seed poke arriving first is fine).
        try {
            this.sendFrame(ws, JSON.stringify({ id: subId, type: "ack" }), "control");
        } catch {
            /* socket may already be closed; never throw out of webSocketMessage */
        }
    }

    /** Send a structured `error` frame for a failed `subscribe`/`shape_subscribe`, swallowing a send on an already-closed socket. */
    private sendSubscriptionError(
        ws: ShardSocketLike,
        subId: string,
        code: string,
        message: string,
        detail: ErrorBodyDetail = {},
        retryAfterMs?: number,
    ): void {
        const retry = retryAfterMs === undefined ? {} : { retryAfterMs };

        try {
            this.sendFrame(ws, JSON.stringify({ code, error: { code, message, ...errorBodyDetail(detail), ...retry }, id: subId, type: "error" }), "control");
        } catch {
            /* socket may already be closed; never throw out of webSocketMessage */
        }
    }

    /**
     * Seed a freshly-registered shape subscription. Resolves the shape under the
     * socket's verified identity, then ships either:
     *
     * - a **catch-up** poke (the membership diff in `(sinceCheckpoint, cursor]`)
     * when the client supplied a still-current checkpoint within the CDC retention
     * window and on this epoch — the cheap reconnect path; or
     * - a **full** insert-poke of the shape's entire current membership — a
     * first-time subscribe, or a reconnect that fell outside retention / forked
     * epoch.
     *
     * Either way the per-socket shape memo advances to the flush watermark so
     * later `pokeShapeSubscribers` passes diff from the right point.
     *
     * Returns `"ok"` once the shape resolved and its seed poke was attempted, or a
     * `{ code, message }` failure when the shape can't be resolved — an unknown /
     * RLS-denied shape (a base class with no registry resolves nothing), or a
     * `resolveShape` that threw (e.g. a cross-shard-join guard). The caller rolls
     * back the persisted attachment and errors instead of acking, so a client is
     * never left subscribed to a shape that will never deliver.
     */
    private async seedShapeSubscription(
        ws: ShardSocketLike,
        subId: string,
        shape: ShapeSubscriptionQuery,
    ): Promise<"ok" | (ErrorBodyDetail & { code: string; message: string })> {
        const attachment = this.readAttachment(ws);
        const identity = socketIdentity(attachment);

        // Relay tier (plan 075 Phase 3): a relay holds no op-log, so it forwards the
        // seed to the owner — the only DO that can resolve the shape against real
        // data, under this socket's verified identity (RLS-correct) — and delivers
        // the owner-computed frames. A non-relay DO returns `undefined` here, falling
        // through to the owner-served path (unchanged).
        const relayed = await this.relay?.seedRelayShape(ws, subId, shape, identity);

        if (relayed !== undefined) {
            return relayed;
        }

        let resolved: ResolvedShape | undefined;

        try {
            resolved = this.resolveShape(shape.name, structuredClone(shape.args ?? {}), identity);
        } catch (error) {
            // A throwing `resolveShape` must not reject the whole `shape_subscribe`
            // (and with it the socket's message handling). Surface it for diagnosis
            // and report a failure so the caller errors instead of acking. Preserve
            // a structured error's `code` (e.g. the cross-shard-join guard).
            this.recordShapeError(`shape:seed:${subId}`, error);

            const { body } = toErrorBody(error, { fallbackCode: "SHAPE_RESOLVE_FAILED", redactedMessage: "shape resolution failed" });

            return { code: body.code, message: body.message, ...errorBodyDetail(body) };
        }

        if (!resolved) {
            return { code: "SHAPE_NOT_FOUND", message: `shape "${shape.name}" not found or not permitted` };
        }

        // A shard-local shape is replicated FROM the changelog: `pokeShapeSubscribers`
        // diffs it out of `__cdc_log` on every flush. With CDC off that table does
        // not exist, so the seed below succeeds (it reads the table, not the log)
        // and every later diff throws `no such table` into a per-shape catch — the
        // client renders its initial snapshot and is then never told about another
        // row, for the life of the socket, with nothing but a
        // `subscriptionRefreshErrors` counter to say so.
        //
        // Refused at subscribe time instead, naming the switch. `.global()` shapes
        // are driven by the poll loop rather than this log and are unaffected.
        if (!resolved.global && !this.cdcMeta.cdcEnabled()) {
            return {
                code: "SHAPE_REQUIRES_CDC",
                message: `shape "${shape.name}" replicates from the changelog, which this app has not enabled — call .cdc() on defineApp()`,
            };
        }

        // Everything past resolution — the global D1 read, the op-log diff/seed
        // build, and the membership probes inside them — can throw (a missing
        // backend, a stub `sql` handle, an over-cap global membership). Wrap the
        // whole seed so any failure becomes a structured `{ code, message }` the
        // caller rolls back and errors on, rather than rejecting `webSocketMessage`
        // and tearing down the socket's message handling.
        try {
            // A `.global()`-table shape has no op-log to resume/diff: seed it from D1
            // and let the alarm poll loop drive updates (latency-tiered, not poke-live).
            if (resolved.global) {
                return await this.seedGlobalShape(ws, subId, resolved, identity, attachment.connectionId ?? "");
            }

            return await this.seedOpLogShape(ws, attachment.connectionId ?? "", subId, shape, resolved);
        } catch (error) {
            this.recordShapeError(`shape:seed:${subId}`, error);

            const { body } = toErrorBody(error, { fallbackCode: "SHAPE_SEED_FAILED", redactedMessage: "shape seed failed" });

            return { code: body.code, message: body.message, ...errorBodyDetail(body) };
        }
    }

    /**
     * Seed a non-`.global()` (op-log-backed) shape: either a catch-up diff over
     * `(sinceSeq, cursor]` when the client supplied a still-current checkpoint on
     * this epoch within the CDC retention window, or a full membership insert-poke
     * otherwise. The memo advances to `cursor` only once the poke is delivered, so
     * a failed send re-diffs from the prior point rather than skipping rows. May
     * throw (a stub `sql` handle, a membership probe failure); the caller converts
     * it to a structured `shape_subscribe` error.
     */
    private async seedOpLogShape(
        ws: ShardSocketLike,
        connectionId: string,
        subId: string,
        shape: ShapeSubscriptionQuery,
        resolved: ResolvedShape,
    ): Promise<"ok"> {
        // Await drain before the (potentially large) seed poke so a slow consumer
        // can't grow this socket's outbound buffer without bound. BEFORE the
        // compute, not between it and the send: the drain wait is timer I/O, a
        // write can commit and poke this shape during it, and a seed computed
        // earlier would then land after that poke and roll the client back.
        await awaitWsDrain(ws);

        const { baseCheckpoint, cursor, epoch, reset, rowsPatch } = this.computeOpLogShapeSeed(shape, resolved);

        // `reset` marks the full-membership branch so the client REPLACES its view
        // instead of splicing onto it. A seed is inserts-only, so without the flag a
        // row deleted while the client was away is never removed on reconnect.
        if (this.sendPoke(ws, [{ baseCheckpoint, reset, rowsPatch, shapeId: subId }], cursor, epoch, baseCheckpoint)) {
            this.recordShapeMemo(ws, connectionId, subId, cursor, { carriedRows: true });
        }

        return "ok";
    }

    /**
     * Compute an op-log shape seed (cursor, epoch, the resume base, and the
     * membership `rowsPatch`) WITHOUT sending — the shared core of
     * {@link ShardDO.seedOpLogShape} (sends to a local socket) and the owner relay's
     * `buildShapeSeedFrames` (serializes the frames for a relay to deliver, plan 075
     * Phase 3, via the {@link RelayHost} seam). Resume only when CDC is on, the client is on this
     * epoch, its checkpoint doesn't run ahead of ours, and the log still covers it;
     * else a full re-seed. A fully-compacted log only proves "nothing missed" when
     * the client is already at `cursor`.
     *
     * `reset` is the inverse of the resume decision and MUST ride the wire: the
     * re-seed branch returns the whole membership as inserts, which can only ever
     * add rows, so a client that splices it onto a stale view keeps every row that
     * left the shape while it was disconnected. Callers stamp it on the poke part.
     * @returns the cursor/epoch, the resume base (`baseCheckpoint`), whether this is a full re-seed, and the membership patch
     */
    private computeOpLogShapeSeed(
        shape: ShapeSubscriptionQuery,
        resolved: ResolvedShape,
    ): { baseCheckpoint: number | undefined; cursor: number; epoch: string | undefined; reset: boolean; rowsPatch: ShapeRowOp[] } {
        const sql = this.sql as SqlExec;
        const cursor = this.currentCdcCursor() ?? 0;
        const currentEpoch = this.currentCdcEpoch();
        const floor = this.cdcMeta.cdcEnabled() ? minCdcSeq(sql) : undefined;
        const onThisTimeline = currentEpoch !== undefined && shape.sinceEpoch === currentEpoch;

        // Same rollback proof the subscription path acts on, and for the same
        // reason: a checkpoint ahead of our cursor on OUR epoch is the only
        // evidence of a PITR restore that the restore itself cannot revert. Seal
        // the fork here too, or a shape client that reconnects while the rewound
        // cursor is still low would re-seed correctly while every LATER one — by
        // then back inside the range — resumes across it. See
        // {@link ShardDO.sealForkedTimeline}.
        const rolledBack = this.cdcMeta.cdcEnabled() && shape.sinceSeq !== undefined && onThisTimeline && shape.sinceSeq > cursor;
        const epoch = rolledBack ? this.sealForkedTimeline() : currentEpoch;

        const canResume =
            this.cdcMeta.cdcEnabled() &&
            shape.sinceSeq !== undefined &&
            onThisTimeline &&
            shape.sinceSeq <= cursor &&
            // Not simply `!cursorBelowRetainedFloor(...)`: that is true for an
            // empty log too, and an empty log cannot vouch for the range.
            (shape.sinceSeq === cursor || (floor !== undefined && !cursorBelowRetainedFloor(floor, shape.sinceSeq)));

        const rowsPatch =
            canResume && shape.sinceSeq !== undefined
                ? this.diffShape(sql, resolved, shape.sinceSeq, cursor, createShapeDiffCache())
                : this.buildShapeSeed(sql, resolved);

        return { baseCheckpoint: canResume ? shape.sinceSeq : undefined, cursor, epoch, reset: !canResume, rowsPatch };
    }

    /** Attachments can retain unsupported subscriptions when a deployment enables delivery authorization. */
    private rejectRetainedShapesAndRooms(): number {
        return this.rejectRetainedRooms() + this.rejectRetainedShapes();
    }

    /** Retiring an unsupported shape refuses it and drops the registration; a failed attachment write keeps it counted. */
    private rejectRetainedShapes(): number {
        if (!this.deliveryAuthorization || !this.retainedShapesNeedCleanup) {
            return 0;
        }

        let remaining = 0;

        for (const ws of this.runner.sockets()) {
            for (const subId of Object.keys(this.readAttachment(ws).shapes ?? {})) {
                this.sendSubscriptionError(ws, subId, "NOT_IMPLEMENTED", DELIVERY_MODE_UNSUPPORTED);
                this.shapeUnsubscribe(ws, subId);
            }

            // Failed attachment writes retain the registration; keep the alarm retry alive.
            remaining += Object.keys(this.readAttachment(ws).shapes ?? {}).length;
        }

        this.retainedShapesNeedCleanup = remaining > 0;

        return remaining;
    }

    /**
     * Fan the membership diff of every shape affected by this flush to its
     * subscribers — the partial-replication parallel to
     * {@link ShardDO.refreshSubscriptions}, called alongside it from
     * {@link ShardDO.flushChangedTables}. For each socket (bounded fan-out, same
     * concurrency + `awaitWsDrain` backpressure as the subscription path) it
     * resolves each shape under the socket's identity, diffs the shapes whose
     * table changed in `(memoCursor, frameCursor]` — plus any still owing rows an
     * earlier flush failed to deliver — and emits one poke carrying a part per
     * changed shape. No-op when no socket holds a shape.
     */
    private async pokeShapeSubscribers(changed: Set<string>, frameCursor: number | undefined, frameEpoch: string | undefined): Promise<void> {
        if (this.deliveryAuthorization) {
            this.rejectRetainedShapesAndRooms();
            return;
        }
        const sockets = [...this.runner.sockets()].filter((ws) => !this.socketIndex.isShapeFree(ws));
        const checkpoint = frameCursor ?? this.currentCdcCursor() ?? 0;
        const sql = this.sql as SqlExec;

        // Flush-local diff cache: shapes over the same op range share ONE changed-key
        // scan, and shapes resolving to the same predicate share ONE membership
        // probe, however many sockets hold them. Created fresh per flush so neither
        // is ever reused across writes (both would go stale). See {@link ShapeDiffCache}.
        const diffCache = createShapeDiffCache();

        // Observability (plan 075 Phase 1): count sockets this flush actually
        // poked so `getFanoutMetrics` can report the delivered-vs-iterated split.
        // Pure measurement — it never alters which sockets are poked.
        let delivered = 0;

        // Durable poke baselines for this whole fan-out, flushed in batches once
        // every socket has been visited. The in-memory memo is still set per
        // socket inside `recordShapeMemo`, so a read during this same flush sees
        // the new value without touching SQLite.
        const pendingCursors: ShapePokeCursorRow[] = [];

        const pokeOne = async (ws: ShardSocketLike): Promise<void> => {
            const attachment = this.readAttachment(ws);

            if (this.dropIfLapsed(ws, attachment)) {
                return;
            }
            const { shapes } = attachment;

            if (!shapes || Object.keys(shapes).length === 0) {
                this.socketIndex.markShapeFree(ws);

                return;
            }

            const connectionId = attachment.connectionId ?? "";

            try {
                const identity = socketIdentity(attachment);
                const { emptyAdvanced, partAdvanced, parts } = this.collectShapePokeParts(
                    ws,
                    connectionId,
                    shapes,
                    identity,
                    changed,
                    checkpoint,
                    sql,
                    diffCache,
                );

                // Empty-diff shapes advance regardless (nothing to deliver for them),
                // so the next flush doesn't re-scan the same op range.
                for (const subId of emptyAdvanced) {
                    this.recordShapeMemo(ws, connectionId, subId, checkpoint, { carriedRows: false, pending: pendingCursors });
                }

                // Await drain before the (potentially large) poke so a slow consumer
                // can't grow this socket's outbound buffer without bound — the same
                // backpressure the seed/refresh paths apply. Part-bearing shapes
                // advance only after the poke lands; a failed send leaves their memos
                // so the next flush re-emits the rows.
                if (parts.length > 0) {
                    // Marked owed BEFORE the send, not after a failure: `awaitWsDrain`
                    // and `sendPoke` can both throw out to the socket-level catch
                    // below, and a shape that owes rows must not be left looking
                    // settled on the way out. `recordShapeMemo` clears it on delivery.
                    for (const subId of partAdvanced) {
                        this.markShapeOwed(ws, subId);
                    }

                    await awaitWsDrain(ws);

                    if (this.sendPoke(ws, parts, checkpoint, frameEpoch, undefined)) {
                        delivered += 1;

                        for (const subId of partAdvanced) {
                            this.recordShapeMemo(ws, connectionId, subId, checkpoint, { carriedRows: true, pending: pendingCursors });
                        }
                    }
                }
            } catch (error) {
                // A throwing socket (e.g. awaitWsDrain/sendPoke rejecting on a dead
                // connection) must not abort the poke fan-out to its siblings — the
                // bounded pool runs sockets in parallel and one bad socket would
                // otherwise reject the whole Promise.all. Memos are left untouched,
                // so the next flush re-pokes this socket. Mirrors refreshSubscriptions,
                // including the DO-01 fix — see `recordSubscriptionRefreshError`. No
                // single `functionPath` applies to a shape poke (one socket can hold
                // several shapes), so the log is tagged with the admin-namespaced
                // pseudo-path below and the live shape ids.
                this.recordSubscriptionRefreshError(`${ADMIN_FUNCTION_PREFIX}pokeShapeSubscribers`, error, { shapeIds: Object.keys(shapes) });
            }
        };

        // Bounded fan-out matching `refreshSubscriptions`: each worker drains its
        // sockets one at a time so the per-send `awaitWsDrain` gate above applies
        // backpressure on a slow consumer. See {@link runSocketPool}.
        const startMs = Date.now();

        await runSocketPool(sockets, pokeOne);

        // One batched upsert per ~33 baselines instead of one statement per
        // delivered poke. Flushed after the pool rather than inside it so a socket
        // that threw (caught above) does not take its siblings' baselines with it.
        if (pendingCursors.length > 0) {
            try {
                writeShapePokeCursors(this.sql as SqlExec, pendingCursors);
            } catch {
                // Degrade to in-memory-only, exactly as the per-row write did: a
                // stub sql handle or a missing table must not fail the poke. The
                // baseline then falls back to the durable/sinceSeq chain, which
                // only ever degrades DOWNWARD (a re-scan, never a skipped row).
            }
        }

        // Record the fan-out cost of this flush (plan 075 Phase 1). `startMs` wraps
        // the whole pool, so the elapsed time captures the awaited drain/send I/O
        // across every socket; it is coarse (a DO clock advances only on I/O) but
        // the socket counts are exact. Recorded even for a zero-delivery flush so
        // the iterated-vs-delivered ratio reflects wasted work honestly.
        this.fanout.shapePoke = recordFanoutPass(this.fanout.shapePoke, sockets.length, delivered, Date.now() - startMs);
        this.shapeProbe = recordShapeProbePass(this.shapeProbe, diffCache.probesRun, diffCache.probesServed);
    }

    /**
     * The highest `seq` this sweep may compact or delete through without stranding
     * an in-shard consumer: the lowest cursor any durable local consumer has
     * durably reached, or the log's head when there is none.
     *
     * The direction is what matters. Every input can only pull the floor DOWN, and
     * a consumer whose cursor cannot be read contributes nothing rather than a
     * guess — a floor that is too low leaves rows around for one more sweep, while
     * a floor that is too high deletes a range a live subscription still has to be
     * told about.
     *
     * Two in-shard consumers, and they are tracked in different places. Local
     * sockets record `__shape_poke_cursor` per `(connection, subscription)` on
     * every delivered poke, so that table carries their position. **Relayed
     * subscribers are not in it**: a relay's cohort frontier and its per-socket
     * proxies are the owner's shape registry (`__lunora_relay_shapes`, read back
     * through `RelayLink.minShapeCursor`). Reading only the local table would
     * therefore see a fully relayed shard — the high-fan-out case, i.e. exactly
     * the shard an operator turns retention on for — as having no subscribers,
     * and delete the rows the next relayed diff had to read. Both are folded in
     * here.
     *
     * **The floor is each consumer's `cursor`, not its `delivered`** (see
     * {@link ShapeMemo.delivered}), and the two differ: a client's own position is
     * `delivered`, which can sit BELOW the `cursor` this floor is computed from.
     * Trimming to the higher of the two is nonetheless safe, and only for one
     * reason: `cursor` runs ahead of `delivered` exclusively across ranges where
     * that shape's table saw no change at all — that is what an empty diff means,
     * and empty diffs are the only thing that advances `cursor` alone. So the rows
     * this deletes in `(delivered, cursor]` are never rows that shape still owes
     * its client. Change what advances `cursor` and this stops holding.
     *
     * **Known ceiling: a relayed cohort on a quiet table pins this floor.** A
     * scalar MIN over every consumer is only as good as the slowest consumer's
     * ability to advance, and the relay tier's cannot: `OwnerRelay.buildShapePoke`
     * must leave a cohort's cursor where the last DELIVERED poke reached, because
     * advancing it without a poke puts every relay socket's memo below the next
     * poke's `fromCursor` and freezes them (the failure `relay-hub.test.ts` pins).
     * Local sockets have no such constraint — the shard computes their diffs from
     * its own memo — so `collectShapePokeParts` advances them on every flush. The
     * asymmetry means a shard whose shapes are all relayed can still see retention
     * do nothing.
     *
     * The upgrade is a floor PER TABLE rather than one scalar: `readCdcChangeKeys`
     * already filters by table, so a cohort watching a quiet table never needs the
     * busy table's rows and should not be holding them. That is a real change to
     * how the sweep is expressed, not a tweak here, so it waits for a deployment
     * that needs it.
     */
    private retentionFloor(sql: SqlExec): number {
        const head = this.currentCdcCursor() ?? 0;
        const floors = [minShapePokeCursor(sql), this.relay?.minShapeCursor()].filter((cursor): cursor is number => cursor !== undefined);

        return Math.max(0, floors.length === 0 ? head : Math.min(head, ...floors));
    }

    /**
     * Diff every op-log-backed shape a socket holds against this flush, splitting
     * the results into the poke parts to send and the per-shape memo advances. A
     * `.global()` shape (driven by the alarm poll loop, not this flush) and a shape
     * whose table didn't change are skipped; a shape whose resolve/diff throws is
     * counted and logged via `recordSubscriptionRefreshError` (DO-01) and marked
     * owed with its memo unadvanced so a later flush retries. Empty diffs advance
     * unconditionally; part-bearing shapes advance only once the caller confirms
     * the poke was delivered.
     *
     * A shape that owes rows — or whose memo this wake has not established at all
     * — is diffed even when its table is absent from `changed`. That is the op-log
     * counterpart of `tick.requestResync()` on the `.global()` poll path, and
     * without it an undelivered range is skipped rather than retried; see
     * {@link ShapeMemo.owed}.
     */
    private collectShapePokeParts(
        ws: ShardSocketLike,
        connectionId: string,
        shapes: Record<string, ShapeSubscriptionQuery>,
        identity: SubscriptionIdentity,
        changed: Set<string>,
        checkpoint: number,
        sql: SqlExec,
        diffCache: ShapeDiffCache,
    ): { emptyAdvanced: string[]; partAdvanced: string[]; parts: ShapePokePart[] } {
        const parts: ShapePokePart[] = [];
        const emptyAdvanced: string[] = [];
        const partAdvanced: string[] = [];

        for (const [subId, shape] of Object.entries(shapes)) {
            try {
                const resolved = this.resolveShape(shape.name, structuredClone(shape.args ?? {}), identity);

                // Unresolvable, or driven by the `.global()` poll loop rather than
                // this flush: nothing this pass can say about it.
                if (!resolved || resolved.global) {
                    continue;
                }

                // The shape's table saw no write in this flush, so its diff over
                // `(memo, checkpoint]` is empty WITHOUT reading the log. Advance
                // it anyway rather than skipping outright.
                //
                // That is not a micro-optimisation, it is what makes retention
                // work at all. `retentionFloor` is a MIN over every
                // `__shape_poke_cursor` row, so one subscriber to a quiet table —
                // a profile shape on a tab left open overnight — used to hold the
                // whole log's floor at its seed cursor forever, and an operator
                // who set `LUNORA_CDC_LOG_RETENTION` watched the log keep growing
                // with no error, no metric, and nothing to grep. Every flush
                // advances every shape now, so a cursor lags only by the flushes
                // that genuinely could not settle.
                // …with one exception, and it is the whole reason this is a
                // condition rather than a plain `changed.has`. "Empty WITHOUT
                // reading the log" only holds while the memo is known to cover
                // everything before this flush. It does not when the shape still
                // owes rows a previous flush computed but never delivered
                // ({@link ShapeMemo.owed}), and it cannot be known at all when
                // there is no in-memory memo yet — a hibernation eviction drops
                // `owed` with the rest of the map, and the durable cursor alone
                // cannot say whether the wake before it settled. Either way, take
                // one unconditional diff pass instead of advancing: a re-scan of a
                // range the client already has costs a probe, while skipping one it
                // does not is a silently incomplete view for the life of the socket.
                const memo = this.shapeMemos.get(ws)?.get(subId);

                if (memo !== undefined && memo.owed !== true && !changed.has(resolved.table)) {
                    emptyAdvanced.push(subId);

                    continue;
                }

                const memoCursor = this.readShapeMemoCursor(ws, connectionId, subId, shape.sinceSeq);
                const rowsPatch = this.diffShape(sql, resolved, memoCursor, checkpoint, diffCache);

                if (rowsPatch.length > 0) {
                    // Stamp the base the client is ACTUALLY at for this shape — the
                    // cursor of the last poke that carried rows for it, not
                    // `memoCursor` (which also advances on an empty diff and would
                    // read as a gap the client never had). Absent on the first
                    // delivery of a wake; the check is simply disarmed then.
                    const baseCheckpoint = this.shapeMemos.get(ws)?.get(subId)?.delivered;

                    parts.push({ baseCheckpoint, rowsPatch, shapeId: subId });
                    partAdvanced.push(subId);
                } else {
                    emptyAdvanced.push(subId);
                }
            } catch (error) {
                // Counted and logged like the socket-level catch in the caller
                // (see `recordSubscriptionRefreshError`) so a resolve/diff
                // failure contained to one shape still shows up on
                // `metrics.subscriptionRefreshErrors` and the structured
                // telemetry event — not just the socket-level failures that
                // escape this loop entirely.
                //
                // Marked owed for the same reason a failed send is: the memo did
                // not advance, so the range this pass gave up on is unscanned, and
                // the next flush on another table would otherwise advance straight
                // over it. A shape that keeps throwing now retries every flush
                // rather than only the ones touching its table — louder, but a
                // shape that cannot resolve is already an error on every flush that
                // does touch it.
                this.markShapeOwed(ws, subId);
                this.recordSubscriptionRefreshError(`${ADMIN_FUNCTION_PREFIX}pokeShapeSubscribers`, error, { subId });
            }
        }

        return { emptyAdvanced, partAdvanced, parts };
    }

    /**
     * Read the changed row keys for a shape diff. A thin protected seam over
     * {@link readCdcChangeKeys}, kept for the one thing nothing else observes:
     * the `sinceSeq` each diff resumed FROM. Which baseline a poke picked — the
     * durable memo, the attachment's subscribe-time cursor, or a clamped one
     * after a PITR rollback — is the assertion in three tests, and it is not
     * recoverable from the outside.
     *
     * It is NOT the read counter. `ShapeDiffCache.probesRun`/`probesServed` count
     * the reads the per-flush memo collapses, and that is what the sharing tests
     * assert against.
     */
    // eslint-disable-next-line class-methods-use-this, @typescript-eslint/member-ordering -- thin pass-through seam over the module-level reader; a protected method so the per-flush cache + tests share one read point, co-located with the poke path it serves rather than hoisted away from its only caller
    protected readShapeCdcKeys(sql: SqlExec, table: string, sinceSeq: number, upTo: number): CdcChangeKey[] {
        return readCdcChangeKeys(sql, table, sinceSeq, upTo);
    }

    /**
     * One relayed shape's diff, on its own cache.
     *
     * The relay tier computes one delta per cohort or proxy rather than per
     * socket, so there is nothing to share WITHIN a call — the cache exists
     * because the pipeline requires one. Its counters are still folded back into
     * {@link ShardDO.shapeProbe}, because they are reads this instance issued:
     * discarding them would under-report exactly the shards the fan-out panel
     * exists for, since a shard is relayed precisely when its fan-out is large.
     */
    private diffRelayedShape(resolved: ResolvedShape, fromCursor: number, toCursor: number): ShapeRowOp[] {
        const cache = createShapeDiffCache();
        const ops = this.diffShape(this.sql as SqlExec, resolved, fromCursor, toCursor, cache);

        this.shapeProbe = recordShapeProbePass(this.shapeProbe, cache.probesRun, cache.probesServed);

        return ops;
    }

    /**
     * This shard's shape diff: {@link buildShapeDiff} with the changelog read
     * routed through {@link ShardDO.readShapeCdcKeys}, so the DO's one seam over
     * that read stays the DO's.
     *
     * The pipeline itself is host-neutral and lives in `@lunora/shard-engine` —
     * it reads through the `sql` handle and touches no instance state.
     */
    private diffShape(sql: SqlExec, resolved: ResolvedShape, sinceSeq: number, upTo: number, cache: ShapeDiffCache): ShapeRowOp[] {
        return buildShapeDiff(sql, resolved, sinceSeq, upTo, cache, (handle, table, from, to) => this.readShapeCdcKeys(handle, table, from, to));
    }

    /** Build the full insert-poke of a shape's current membership — the first-seed/full-reseed rowset. */
    // eslint-disable-next-line class-methods-use-this -- instance method for symmetry with `buildShapeDiff`; reads via the passed `sql` handle
    private buildShapeSeed(sql: SqlExec, resolved: ResolvedShape): ShapeRowOp[] {
        return selectShapeRows(sql, resolved.table, resolved.effectiveWhere).map((row) => {
            return {
                key: row.id,
                op: "insert" as const,
                table: resolved.table,
                value: projectColumns(row.doc, resolved.columns),
            };
        });
    }

    /**
     * Seed a `.global()`-table shape: read its full membership from D1, ship it
     * as one insert-poke, record the membership snapshot the alarm poll loop will
     * diff against, and arm the poll alarm. A global shape has no op-log cursor,
     * so the poke is stamped at this DO's current cursor (informational only) and
     * carries no resume base — a reconnect always re-seeds full.
     */
    private async seedGlobalShape(
        ws: ShardSocketLike,
        subId: string,
        resolved: ResolvedShape,
        identity: SubscriptionIdentity,
        connectionId: string,
    ): Promise<"ok" | (ErrorBodyDetail & { code: string; message: string })> {
        const rows = await this.readGlobalShapeRows(resolved, identity);

        // Refuse to materialize an unbounded membership into a per-socket snapshot
        // (and never arm the poll loop for it) — fail this one shape closed. Report
        // the over-cap as a structured error so the caller errors the subscribe
        // instead of acking "ok" without ever delivering data.
        if (!this.withinGlobalShapeBound(rows.length, `shape:seed:${subId}`, resolved.table)) {
            return {
                code: "SHAPE_GLOBAL_TOO_LARGE",
                message: `global shape membership for "${resolved.table}" exceeds the ${String(ShardDO.GLOBAL_SHAPE_MAX_ROWS)}-row cap; narrow it with a shape predicate or an RLS read policy`,
            };
        }

        // Seeding is a diff against an empty baseline — every surviving row an insert.
        const { next: snapshot, rowsPatch } = diffGlobalMembership(rows, new Map<string, string>(), { columns: resolved.columns, table: resolved.table });

        // Advance the baseline only after the seed poke lands; a failed send leaves
        // the snapshot empty so the next poll re-diffs the full membership and
        // re-seeds rather than skipping the rows this poke carried.
        await awaitWsDrain(ws);

        // `reset` — a global shape re-seeds in full on EVERY (re)subscribe, and the
        // seed is inserts-only. Without the flag a reconnecting client merges the
        // fresh membership into whatever it still holds and keeps rendering rows
        // that were deleted while it was away, for the life of the tab.
        if (this.sendPoke(ws, [{ reset: true, rowsPatch, shapeId: subId }], this.currentCdcCursor() ?? 0, this.currentCdcEpoch(), undefined)) {
            this.recordGlobalSnapshot(ws, subId, snapshot);
            this.saveGlobalSnapshot(connectionId, subId, snapshot);
        }

        await this.scheduleGlobalPoll();

        return "ok";
    }

    /**
     * Re-read a global shape's membership from D1 and poke only the diff against
     * the socket's last snapshot: a new key → `insert`, a changed projected value
     * → `update`, a vanished key → `delete`. The snapshot advances to the fresh
     * membership even when the diff is empty, so the next tick compares from here.
     * No frame is sent when nothing changed (the common steady-state tick).
     */
    private async refreshGlobalShape(
        ws: ShardSocketLike,
        subId: string,
        resolved: ResolvedShape,
        identity: SubscriptionIdentity,
        connectionId: string,
        tick: GlobalPollTick,
    ): Promise<void> {
        const rows = await this.readGlobalShapeRowsCached(resolved, identity, tick);

        // An over-cap membership: leave the prior snapshot untouched (so the diff
        // recovers if it later shrinks) and skip this tick rather than retaining it.
        // Like a thrown failure, this leaves the socket un-settled against a cursor
        // that has already advanced, so the next tick must not skip the table.
        if (!this.withinGlobalShapeBound(rows.length, `shape:poll:${subId}`, resolved.table)) {
            tick.requestResync();

            return;
        }

        const { lost, snapshot: previous } = this.readGlobalSnapshot(ws, subId, connectionId);
        const { next, rowsPatch } = diffGlobalMembership(rows, previous, { columns: resolved.columns, table: resolved.table });

        // A lost baseline (see `readGlobalSnapshot`) makes the diff a fiction: it
        // is computed against an empty map, so it can emit an `insert` for every
        // surviving row and a `delete` for none — and a row that left the shape
        // while this DO slept would stay on the client for the life of the tab.
        // Send the membership as a full `reset` instead, which is the one frame
        // that drops what the client still holds. Same shape the seed uses.
        if (lost) {
            await awaitWsDrain(ws);

            if (this.sendPoke(ws, [{ reset: true, rowsPatch, shapeId: subId }], this.currentCdcCursor() ?? 0, this.currentCdcEpoch(), undefined)) {
                this.recordGlobalSnapshot(ws, subId, next);
                this.saveGlobalSnapshot(connectionId, subId, next);

                return;
            }

            tick.requestResync();

            return;
        }

        if (rowsPatch.length === 0) {
            // Unchanged tick: membership equals `previous`, so refreshing the
            // in-memory cache to `next` is a no-op-equivalent and never strands
            // rows. Skip the SQLite write (the common steady-state path).
            this.recordGlobalSnapshot(ws, subId, next);

            return;
        }

        // Membership changed: poke the diff, and advance the baseline (in-memory +
        // durable) only once the poke lands. A failed send leaves the prior
        // snapshot so the next tick re-diffs and re-pokes the change rather than
        // losing it.
        await awaitWsDrain(ws);

        if (this.sendPoke(ws, [{ rowsPatch, shapeId: subId }], this.currentCdcCursor() ?? 0, this.currentCdcEpoch(), undefined)) {
            this.recordGlobalSnapshot(ws, subId, next);
            this.saveGlobalSnapshot(connectionId, subId, next);

            return;
        }

        // The poke did not land, so the baseline still predates this diff — and the
        // tick's cursor has moved past the changes it was built from. Ask for an
        // unconditional pass so the next tick rebuilds it rather than skipping.
        tick.requestResync();
    }

    /**
     * Read a socket's global-shape baseline, preferring the hot in-memory cache
     * and falling back to the durable `__global_shape_snapshot` table on a miss (a
     * cold socket after a hibernation eviction). The loaded baseline repopulates
     * the cache so subsequent ticks in this wake hit memory. An empty
     * `connectionId` (a socket that never went through the lifecycle-aware upgrade,
     * e.g. a unit harness) skips the durable read and behaves as in-memory-only.
     */
    private readGlobalSnapshot(ws: ShardSocketLike, subId: string, connectionId: string): { lost: boolean; snapshot: Map<string, string> } {
        const cached = this.globalShapeSnapshots.get(ws)?.get(subId);

        if (cached) {
            return { lost: false, snapshot: cached };
        }

        const stored = this.loadGlobalSnapshot(connectionId, subId);
        const snapshot = stored ?? new Map<string, string>();

        this.recordGlobalSnapshot(ws, subId, snapshot);

        // `lost` = both copies of this subscription's baseline are gone: the
        // in-memory one to a hibernation eviction, the durable one because the
        // read found no row (a persist that failed, or a socket evicted before
        // its first save). Only a poll tick that KNOWS its baseline is missing
        // can avoid diffing against a fabricated empty one — see
        // `refreshGlobalShape`. `undefined` from `loadGlobalSnapshot` means the
        // durable path itself is unavailable (a stub `sql`, a connection-id-less
        // harness socket), which is in-memory-only mode, not a lost baseline.
        return { lost: stored === undefined && this.durableSnapshotStoreAvailable, snapshot };
    }

    /** Record a socket's latest global-shape membership snapshot in the in-memory cache (creating the per-socket map lazily). */
    private recordGlobalSnapshot(ws: ShardSocketLike, subId: string, snapshot: Map<string, string>): void {
        socketMap(this.globalShapeSnapshots, ws).set(subId, snapshot);
    }

    /**
     * Load a durable global-shape baseline from SQLite, or `undefined` when no row
     * is stored / the durable path is unavailable. A stub `sql` handle (unit
     * harness) or a missing table degrades to in-memory-only behavior rather than
     * failing the poll tick — and marks the durable store unavailable, so
     * {@link ShardDO.readGlobalSnapshot} does not mistake it for a lost baseline.
     */
    private loadGlobalSnapshot(connectionId: string, subId: string): Map<string, string> | undefined {
        if (connectionId === "") {
            return undefined;
        }

        try {
            const stored = readGlobalShapeSnapshot(this.sql as SqlExec, connectionId, subId);

            this.durableSnapshotStoreAvailable = true;

            return stored;
        } catch {
            this.durableSnapshotStoreAvailable = false;

            return undefined;
        }
    }

    /**
     * Persist a socket's global-shape baseline to SQLite so the poll-loop diff
     * survives hibernation. A no-op for a connection-id-less socket (the in-memory
     * cache then carries the baseline for the DO's lifetime, matching the
     * pre-durable behavior).
     *
     * A failure is LOGGED rather than swallowed, and the in-memory cache has
     * already advanced past it, so an unreported one would only surface as lost
     * deletes after a hibernation eviction — arbitrarily later and nowhere near
     * the write that failed. The over-cap refusal from `writeGlobalShapeSnapshot`
     * names the subscription to narrow, and is reported unconditionally because
     * it is raised before `sql` is touched at all.
     */
    private saveGlobalSnapshot(connectionId: string, subId: string, snapshot: Map<string, string>): void {
        if (connectionId === "") {
            return;
        }

        try {
            writeGlobalShapeSnapshot(this.sql as SqlExec, connectionId, subId, snapshot);
            this.durableSnapshotStoreAvailable = true;
        } catch (error: unknown) {
            // The over-cap refusal is raised by `writeGlobalShapeSnapshot` BEFORE
            // it touches `sql`, so it can never be a stub-handle artifact — it is
            // always a real, actionable failure and is always reported. Gating it
            // on the availability flag hid it on exactly the path it was written
            // for: an over-wide shape throws on its very first write, so the flag
            // had never been set true and the message naming the subscription was
            // swallowed until some later hibernation eviction happened to flip it.
            //
            // An untyped throw is the other case: a stub `sql` handle (unit
            // harness) has no durable store at all, which is in-memory-only mode
            // rather than a failure worth logging.
            if (isLunoraError(error) || this.durableSnapshotStoreAvailable) {
                this.recordShapeError(`shape:snapshot:${subId}`, error);
            }
        }
    }

    /**
     * Arm the poll alarm if one isn't already pending. Idempotent — every
     * global-shape seed calls it, but only the first arms the alarm. Degrades to
     * a no-op when the runtime exposes no `setAlarm` (the unit harness): a global
     * shape is then seed-only, which the poll-loop tests assert by driving
     * {@link ShardDO.alarm} directly.
     *
     * `atMs` lets {@link ShardDO.alarm} re-arm at a computed target — the
     * earlier of the fixed global-shape floor and the earliest external-source
     * next-due time — instead of always the fixed floor. Every OTHER caller
     * (a fresh global-shape seed, {@link ShardDO.scheduleSourcePoll}'s initial
     * kick) omits it and gets the original `GLOBAL_SHAPE_POLL_INTERVAL_MS`
     * default, since neither knows a more precise due time yet.
     *
     * "Already pending" is decided against {@link ShardDO.globalPollArmedAt}'s
     * TIME: an alarm due later than the requested target is replaced, one due at
     * or before it is left alone. Only ever moves the wake EARLIER, so repeated
     * seeds cannot walk the alarm out.
     */
    private async scheduleGlobalPoll(atMs?: number, rethrow = false): Promise<void> {
        const target = atMs ?? Date.now() + ShardDO.GLOBAL_SHAPE_POLL_INTERVAL_MS;
        const pendingAt = this.globalPollArmedAt;

        if (pendingAt !== undefined && pendingAt <= target) {
            return;
        }

        this.globalPollArmedAt = target;

        try {
            // `ShardHost.alarms` owns the "host cannot arm" case: it resolves
            // silently rather than throwing, which is the same outcome the
            // previous `if (!setAlarm) return` produced — no alarm, no crash.
            await this.shardHost.alarms.set(target);
        } catch (error) {
            // A failed arm restores the previous pending time (not `undefined`)
            // so a later seed/tick retries without forgetting an alarm that is
            // still armed at the older, later target — but only while this call
            // still owns the field. Fetches and alarm ticks interleave across
            // the `await`, so another `scheduleGlobalPoll` may have armed an
            // EARLIER target meanwhile (or the alarm may have fired and cleared
            // it); writing the older `pendingAt` back over that makes every
            // later caller compare against an alarm that is not the one armed,
            // and delays the next poll.
            if (this.globalPollArmedAt === target) {
                this.globalPollArmedAt = pendingAt;
            }

            if (rethrow) {
                throw error;
            }
        }
    }

    /**
     * The cold-start arm behind {@link ShardDO.scheduleSourcePoll} and
     * {@link ShardDO.scheduleTtlSweep}. The codegen constructor calls those on every
     * instance, including the one an alarm wakes after an eviction, so an ungated
     * arm here would re-arm a tripped loop at the global floor forever. It is
     * floor-paced, so it is checked against the window read-only and not recorded: a
     * healthy evicted shard writes no window row for it. A refusal arms the recovery
     * wake instead, so an idle tripped shard still polls and sweeps once the window drains.
     *
     * A call that would arm nothing is not a re-arm and is not counted:
     * {@link ShardDO.scheduleGlobalPoll} leaves an alarm that is already due at or
     * before the default target alone, and the generated callers invoke this after every
     * sourced write, so counting those would spend the budget with no alarm armed.
     * `globalPollArmedAt` lives in memory, so an eviction-driven cold start still counts.
     */
    private scheduleBootstrapPoll(atMs?: number): Promise<void> {
        const pendingAt = this.globalPollArmedAt;
        const now = Date.now();
        const target = atMs ?? now + ShardDO.GLOBAL_SHAPE_POLL_INTERVAL_MS;

        if (pendingAt !== undefined && pendingAt <= target) {
            return this.scheduleGlobalPoll(target);
        }

        // Floor-paced: checked against the window, never recorded. A tripped window still
        // refuses it, which is what stops an eviction-driven loop from re-arming through a
        // fresh instance. A TTL re-arm passes its own target and is paced the same way.
        if (!this.admitAlarmRearm(target, now, false)) {
            return this.armRecoveryWake();
        }

        return this.scheduleGlobalPoll(target);
    }

    /**
     * Arm the one recovery wake a refused re-arm owes: a single alarm one window out
     * (see {@link recoveryWakeAt}). It is not counted against the budget, because it
     * arms a wake rather than a re-arm; the tick it wakes is counted when that tick
     * re-arms.
     *
     * It reads the host's own alarm slot first and does nothing when an earlier alarm
     * is still ahead. A fresh instance has no memo of the platform's alarm, so
     * without this a burst of refused cold starts would push the recovery later on
     * every request, and a steady trickle of traffic could postpone it indefinitely.
     * A slot time that is already past is the alarm that just fired, not a pending
     * one, so it does not count: skipping on it would leave the shard idle.
     */
    private async armRecoveryWake(): Promise<void> {
        const now = Date.now();
        const target = recoveryWakeAt(now);
        const pending = await Promise.resolve(this.shardHost.alarms.get()).catch((): undefined => undefined);

        if (typeof pending === "number" && pending > now && pending <= target) {
            return;
        }

        await this.scheduleGlobalPoll(target);
    }

    /**
     * Whether a poll re-arm to `targetAt` may proceed — the runaway breaker (see
     * alarm-rearm-breaker.ts). `exempt` admits regardless.
     *
     * `tickStartedAt` anchors the pacing. A target at or beyond the floor from it is
     * floor-paced: it is checked against the window read-only and never recorded, so a
     * healthy poll writes no window row. A target sooner than the floor is counted and
     * written when admitted. The anchor is the tick's start, not `Date.now()` here,
     * because a tier computes its next-due during the tick and I/O moves the clock.
     *
     * Fails open on any storage fault: a breaker that cannot read its window must
     * not stall a shard, and the worst case is one unthrottled tick.
     */
    private admitAlarmRearm(targetAt: number, tickStartedAt: number, exempt: boolean): boolean {
        const limit = alarmRearmLimitFrom(this.env);

        if (limit === undefined) {
            return true;
        }

        const now = Date.now();
        const floorPaced = targetAt - tickStartedAt >= ShardDO.GLOBAL_SHAPE_POLL_INTERVAL_MS;
        const { sql } = this.shardHost;
        let admitted: boolean;
        let rearms: number;

        try {
            ensureRearmWindowTable(sql);

            if (floorPaced) {
                rearms = peekRearms(readRearmWindow(sql), now);
                admitted = exempt || rearms < limit;
            } else {
                const admission: RearmAdmission = admitRearm(readRearmWindow(sql), now, exempt ? Number.POSITIVE_INFINITY : limit);

                writeRearmWindow(sql, admission.window);
                admitted = admission.admitted;
                rearms = estimateRearms(admission.window, now);
            }
        } catch {
            return true;
        }

        if (admitted) {
            this.alarmRearmTripLogged = false;
        } else if (!this.alarmRearmTripLogged) {
            this.alarmRearmTripLogged = true;
            this.recordAlarmRearmTrip(limit, rearms);
        }

        return admitted;
    }

    /**
     * Surface one breaker trip: a single `error` log through the same path as
     * `ctx.log` (buffer, structured console event, `sink.onLog`) and one counter.
     * Logged once per instance per trip, so a burst of refusals does not flood the
     * log. The first refusal of a trip arms the recovery wake, which is what keeps
     * the shard polling after the window drains.
     */
    private recordAlarmRearmTrip(limit: number, rearms: number): void {
        const message = `alarm re-arm breaker tripped: ${String(rearms)} re-arms in the last ${String(ALARM_REARM_WINDOW_MS)} ms (limit ${String(limit)}). Re-arms are refused until the window drains, and a recovery wake is armed one window out. Tune with LUNORA_ALARM_REARM_LIMIT, or set it to 0 to disable.`;

        try {
            this.recordUserLog(
                "alarm:rearm",
                "error",
                [message],
                message,
                { limit, rearms, windowMs: ALARM_REARM_WINDOW_MS },
                this.lastTelemetrySink,
                "alarmRearmBreakerTripped",
            );
            this.recordMetric(
                { functionPath: "alarm:rearm", kind: "counter", name: "shard.alarm_rearm.refused", ts: Date.now(), value: 1 },
                this.lastTelemetrySink,
            );
        } catch {
            // Best-effort, like every other telemetry call on the alarm path.
        }
    }

    /**
     * The schedule-rate budget for `target` (schedule-rate-breaker.ts). The facade asks once
     * per target per dispatch, so this counts invocations, not schedules. Returns the instant
     * a schedule to `target` may not fire before, or `undefined` when it is within budget.
     *
     * Fails open on any storage fault: a breaker that cannot read its window admits the
     * schedule rather than failing the invocation that made it.
     */
    private admitScheduleRate(target: string): number | undefined {
        const limit = scheduleRateLimitFrom(this.env);

        if (limit === undefined) {
            return undefined;
        }

        const { sql } = this.shardHost;
        let admission: RearmAdmission;

        try {
            ensureScheduleRateTable(sql);
            admission = admitRearm(readScheduleRateWindow(sql, target), Date.now(), limit);
            writeScheduleRateWindow(sql, target, admission.window);
        } catch {
            return undefined;
        }

        if (admission.admitted) {
            return undefined;
        }

        const now = Date.now();

        this.recordScheduleRateDeferral(target, limit, estimateRearms(admission.window, now));

        return recoveryWakeAt(now);
    }

    /**
     * Count one deferred schedule, and log the trip at most once per window per target. The
     * deferral itself is the caller's job: this only reports it.
     */
    private recordScheduleRateDeferral(target: string, limit: number, invocations: number): void {
        try {
            const now = Date.now();

            this.recordMetric(
                { functionPath: "schedule:rate", kind: "counter", name: "shard.schedule_rate.deferred", ts: now, value: 1 },
                this.lastTelemetrySink,
            );

            const loggedAt = this.scheduleRateTripLoggedAt.get(target);

            if (loggedAt !== undefined && now - loggedAt < ALARM_REARM_WINDOW_MS) {
                return;
            }

            this.scheduleRateTripLoggedAt.set(target, now);

            const message = `schedule rate breaker tripped: ${target} was scheduled by ${String(invocations)} invocations in the last ${String(ALARM_REARM_WINDOW_MS)} ms (limit ${String(limit)}). Its schedules are deferred one window, not dropped. Tune with LUNORA_SCHEDULE_RATE_LIMIT, or set it to 0 to disable.`;

            this.recordUserLog(
                "schedule:rate",
                "error",
                [message],
                message,
                { invocations, limit, target, windowMs: ALARM_REARM_WINDOW_MS },
                this.lastTelemetrySink,
                "scheduleRateBreakerTripped",
            );
        } catch {
            // Best-effort, like every other telemetry call on the schedule path.
        }
    }

    /**
     * When the TTL tier should next wake for `specs`: 1 ms past the earliest live
     * expiry (the sweep's `expiry < now` is strict), but never before `now +`
     * {@link TTL_SWEEP_INTERVAL_MS}. The floor bounds wakes to one per interval, so a
     * row is swept within one interval of expiring. It also covers a row already past
     * due (a backlog the pass left, or one written expired) without a due-now loop.
     * `undefined` when no row carries a TTL.
     */
    private nextTtlWake(specs: ReadonlyArray<TtlSweepSpec>, now: number): number | undefined {
        const sql = this.sql as SqlExec;
        let earliest: number | undefined;

        for (const spec of specs) {
            const expiry = nextTtlExpiry(sql, spec);

            if (expiry !== undefined && (earliest === undefined || expiry < earliest)) {
                earliest = expiry;
            }
        }

        return earliest === undefined ? undefined : Math.max(earliest + 1, now + TTL_SWEEP_INTERVAL_MS);
    }

    /**
     * Re-arm the TTL tier after a write to a `.ttl()` table. The sweep sleeps
     * until the earliest expiry, or indefinitely when no row has one, so a write
     * that adds an earlier-expiring row must pull the alarm in. Every user-table
     * write reaches here: the ctx-db writer reports each one through
     * `recordChangedTable`, and {@link ShardDO.flushChangedTables} drains them.
     * Only ever moves the alarm earlier, and is a no-op (one index seek) when the
     * pending alarm is already due first. A replica runs no background tiers.
     */
    private async armTtlSweepAfterWrite(changed: ReadonlySet<string>): Promise<void> {
        if (this.replica !== undefined) {
            return;
        }

        const specs = this.ttlSweeps().filter((spec) => changed.has(spec.table));

        if (specs.length === 0) {
            return;
        }

        const target = this.nextTtlWake(specs, Date.now());

        if (target === undefined) {
            return;
        }

        await this.scheduleBootstrapPoll(target);
    }

    /**
     * Delete one expired row through {@link ShardDO.runShardWrite}, passing this
     * sweep's own by-value meter (the override's `this.transactionHeadroom()`
     * fallback would mint a fresh budget per row, bounding nothing),
     * absorbing a `TRANSACTION_LIMIT_EXCEEDED` as "batch full" rather than
     * letting it propagate — split out of {@link ShardDO.pollTtlSweeps} to keep
     * that method's own complexity down. Returns `true` when the limit was hit
     * (the caller must stop the sweep pass) and logs a `warn` recording it; `false`
     * on an ordinary successful delete, or on a row that is no longer expired.
     * Any OTHER thrown error still propagates — only the meter's own signal is
     * contained here.
     */
    private async deleteExpiredTtlRow(
        spec: TtlSweepSpec,
        id: string,
        now: number,
        headroom: TransactionHeadroomTracker,
        trace?: TraceRefLike,
    ): Promise<boolean> {
        const { table } = spec;

        // The page was selected before the earlier rows' deletes were awaited, and
        // a delete doing real I/O (a trigger, a `.global()` cascade) lets another
        // request refresh a later row's TTL field. This recheck and the writer's
        // own row read in `runShardWrite` run in one synchronous span — no `await`
        // may sit between them — and the writer's delete CASes on that read, so a
        // row seen expired here is the row that gets deleted.
        if (!isTtlExpired(this.sql as SqlExec, spec, id, now)) {
            return false;
        }

        try {
            await this.runShardWrite({ id, op: "delete", table }, headroom);

            return false;
        } catch (error) {
            if (error instanceof LunoraError && error.code === "TRANSACTION_LIMIT_EXCEEDED") {
                this.logs.push({
                    functionPath: "ttl:sweep",
                    level: "warn",
                    message: `TTL sweep for "${table}" hit the transaction limit mid-batch; resuming next tick: ${error.message}`,
                    timestamp: Date.now(),
                    traceId: trace?.traceId,
                });

                return true;
            }

            throw error;
        }
    }

    /**
     * Record a contained shape-tier error (poll / poke / seed) into the DO's log
     * ring without aborting the rest of the pass. The shape pipeline is a
     * best-effort fan-out: one socket's read or one shape's resolve failing must
     * never take down the others — so callers swallow the throw and surface it
     * here for diagnosis. `context` is a synthetic `shape:phase:subId` path.
     *
     * `trace` is passed by the alarm path, which has an anchor to attribute the
     * failure to; the socket-frame callers omit it because their path is
     * deliberately untraced (see `webSocketMessage`). It is a parameter rather
     * than a field read so an alarm interleaving with a socket frame cannot file
     * one path's failure under the other's trace.
     */
    private recordShapeError(context: string, error: unknown, trace?: TraceRefLike): void {
        this.logs.push({
            functionPath: context,
            level: "error",
            message: error instanceof Error ? error.message : String(error),
            timestamp: Date.now(),
            traceId: trace?.traceId,
        });
    }

    /**
     * Guard a global shape's materialized membership against {@link
     * ShardDO.GLOBAL_SHAPE_MAX_ROWS}. Returns `true` when the row count is within
     * the cap; otherwise records a diagnosable error and returns `false` so the
     * caller fails the shape closed (no snapshot retained, no poke sent) rather
     * than risking a DO eviction on an unbounded global table. The transient read
     * buffer is bounded by the same gate — an over-cap membership is dropped, not
     * snapshotted per socket.
     */
    private withinGlobalShapeBound(rowCount: number, context: string, table: string): boolean {
        if (rowCount <= ShardDO.GLOBAL_SHAPE_MAX_ROWS) {
            return true;
        }

        this.recordShapeError(
            context,
            new Error(
                `global shape membership for "${table}" (${String(rowCount)} rows) exceeds the ${String(ShardDO.GLOBAL_SHAPE_MAX_ROWS)}-row cap; narrow it with a shape predicate or an RLS read policy`,
            ),
        );

        return false;
    }

    /**
     * The changelog settings the generated code hands to the `.global()` writer.
     *
     * `cdc` is the app's own opt-in, forwarded from the shard config so the two
     * logs are governed by ONE switch: a deployment that turns CDC on gets a
     * changelog on both tiers, and one that leaves it off pays for neither. Until
     * this was threaded, the global writer was built without it unconditionally —
     * so the global `__cdc_log` was never written, and the poll's
     * changed-tables fast path was unreachable in every generated app while
     * looking, from the shard side, exactly like a backend that had CDC disabled.
     *
     * `cdcRetentionMs` is read here rather than in the generated factory so every
     * deployment knob goes through one strict parser (see
     * {@link CdcRetentionRunner.sweep} for why lenient parsing on a delete path
     * is a footgun). Absent means the global log is never trimmed.
     */
    // eslint-disable-next-line @typescript-eslint/member-ordering -- co-located with `readGlobalChangedTables` and the poll tick they both serve, rather than hoisted to the protected block away from its only callers
    protected globalCdcOptions(cdc: boolean): { cdc: boolean; cdcRetentionMs?: number } {
        const retentionMs = envOptionalPositiveInt(this.env, "LUNORA_GLOBAL_CDC_RETENTION_MS");

        return { cdc, ...(retentionMs === undefined ? {} : { cdcRetentionMs: retentionMs }) };
    }

    /**
     * Ask the `.global()` backend which tables it recorded a write to after
     * `sinceSeq`. The base class has no global backend, so it reports no
     * visibility (`undefined`) and every poll tick falls back to re-reading
     * membership; the codegen-generated subclass overrides this to forward the
     * question to the global store's changelog. Emitted only for a project that
     * has both shapes and `.global()` tables.
     *
     * `cursorOnly` says the caller has already committed to reading everything
     * this pass and wants only the cursor — see the contract on
     * `DatabaseWriterLike.cdcChangedTables`.
     *
     * `bookmark` is the D1 bookmark the changelog read's session held: a read at
     * it sees every write the answer reports, so the subscription refresh the
     * answer schedules reads at it. Absent on a backend that reports none.
     */
    // eslint-disable-next-line class-methods-use-this, @typescript-eslint/member-ordering -- base-class override hook (the codegen subclass overrides it and uses `this` to build the global writer), co-located with the poll tick it opens rather than hoisted away from its only caller
    protected readGlobalChangedTables(
        _sinceSeq: number,
        _cursorOnly?: boolean,
    ): Promise<{ bookmark?: string; cursor: number; floor?: number; tables: string[] } | undefined> {
        return Promise.resolve(undefined);
    }

    /**
     * Whether `table` holds a row with `id`: `true`/`false` when the probe runs,
     * `undefined` when it cannot (a missing table included) — unknown, not absent.
     */
    private shardRowExists(table: string, id: string): boolean | undefined {
        try {
            return (this.sql as SqlExec).exec(`SELECT 1 FROM ${quoteIdentifier(table)} WHERE "id" = ? LIMIT 1`, id).toArray().length > 0;
        } catch {
            // Unknown, not absent: a caller must not read a failed probe as the row being gone.
            return undefined;
        }
    }

    /**
     * The `.global()` tables whose writes by other shards this one learns of from the global
     * changelog on its poll tick. Empty without a changelog (CDC off): there is then nothing a tick
     * could narrow by, and re-running every global-reading live query each tick is not paid for
     * silently, so such a query sees another shard's write only when its own shard writes the
     * table or the socket resubscribes. The codegen subclass overrides it for an app with
     * `.global()` tables.
     */
    // eslint-disable-next-line class-methods-use-this, @typescript-eslint/member-ordering -- base-class override hook (the codegen subclass names the schema's global tables), co-located with the changelog read it pairs with
    protected polledGlobalTables(): ReadonlySet<string> {
        return NO_POLLED_GLOBAL_TABLES;
    }

    /**
     * Every `.global()` table of the schema, changelog or not, so a shard can tell its operator that a
     * live query reads one nothing polls for. The codegen subclass overrides it.
     */
    // eslint-disable-next-line class-methods-use-this, @typescript-eslint/member-ordering -- base-class override hook (the codegen subclass names the schema's global tables), co-located with the changelog read it pairs with
    protected globalTables(): ReadonlySet<string> {
        return NO_POLLED_GLOBAL_TABLES;
    }

    /**
     * The two answers a `/rpc` can earn between the replica gate and
     * `beginDispatch`: a reserved admin RPC (served under its own scope and
     * bearer gate) and the paid-procedure backstop.
     *
     * Split out of {@link ShardDO.handleFetchCloudflare} because both are the same
     * shape — request in, response out, no dispatch bookkeeping in scope — while
     * everything after them shares eight dispatch locals. `undefined` means
     * "nothing answered it here; go dispatch".
     *
     * Deliberately NOT `async`: the admin branch is the only one that awaits, and
     * an `async` wrapper would spend a microtask on the common path where this
     * returns `undefined` — which is enough to move `beginDispatch` after a
     * concurrent admin request that overlaps it (see
     * `__tests__/shard-do.system-dispatch.test.ts`).
     * @param request The inbound `/rpc` request.
     * @param payload Its parsed body.
     * @returns The response to return, or `undefined` to continue into dispatch.
     */
    private preDispatchAnswer(request: Request, payload: RpcRequest): Promise<Response> | Response | undefined {
        // Reserved admin-introspection RPCs are intercepted before user
        // dispatch — they read raw SQLite directly rather than running a
        // registered function, and carry their own bearer-token gate. Run under
        // their own request scope: this branch returns before `beginDispatch`, so
        // without it the admin plane inherits whatever a concurrent `/rpc` left on
        // `this`. See {@link ShardDO.withAdminRequestScope}.
        if (payload.functionPath.startsWith(ADMIN_FUNCTION_PREFIX)) {
            return this.withAdminRequestScope(async () => await this.handleAdminRpc(request, payload.functionPath, payload.args ?? {}));
        }

        // Paid (`.x402`) backstop. The paywall itself lives at the origin worker,
        // which reads the price off the `functions` registry it was built with — so
        // a worker built WITHOUT one (`createLunoraHandler()`, a hand-rolled
        // `createWorker({ shardDO })`) cannot see the tag and would dispatch every
        // paid procedure free. The shard always knows: the generated subclass
        // overrides `isPaidFunction` from `LUNORA_FUNCTIONS`. So an unmarked paid
        // dispatch is refused here rather than served.
        //
        // Placed after the admin branch and before `beginDispatch` so a refusal
        // costs no dispatch bookkeeping. The batch transport replays each entry
        // through this same `/rpc` path, so it is covered by this one guard.
        if (request.headers.get(ORIGIN_PAYWALL_HEADER) !== ORIGIN_PAYWALL_APPLIED && this.isPaidFunction(payload.functionPath)) {
            return jsonResponse(
                {
                    error: {
                        code: "MISCONFIGURED",
                        message: `paid (\`.x402\`) function "${payload.functionPath}" reached the shard without passing the origin paywall, so nothing charged for it; an origin worker must be built with \`defineApp()\` (or passed \`functions\`) to read the \`.x402\` tag, and a server-side \`createShardClient\` caller must keep its default system privilege`,
                    },
                },
                500,
            );
        }

        return undefined;
    }

    /**
     * Record how late a scheduled job started: `scheduler.lag_ms` is the gap
     * between its due time and this dispatch. A queue that cannot keep up shows
     * as a climbing lag long before jobs fail, and nothing else measures it.
     * Only a system dispatch may carry the due time; a client-sent header is
     * ignored rather than trusted to write the operator's metrics.
     */
    private recordSchedulerLag(request: Request, functionPath: string, startedAt: number): void {
        const header = request.headers.get(SCHEDULED_FOR_HEADER);
        const scheduledFor = header === null ? Number.NaN : Number(header);

        if (!this.currentRequestSystem || !Number.isFinite(scheduledFor)) {
            return;
        }

        this.recordMetric(
            {
                // The series folds on (name, kind, attributes), so the job's path is
                // an attribute: without it every job would share one series.
                attributes: { function: functionPath },
                functionPath,
                kind: "histogram",
                name: "scheduler.lag_ms",
                shardKey: this.runner.shardKey,
                ts: startedAt,
                value: Math.max(0, startedAt - scheduledFor),
            },
            this.lastTelemetrySink,
        );
    }

    /**
     * A fresh budget that reports crossing 80% of any ceiling as a `warn` line.
     * Local data is usually a fraction of production's, so the transaction that
     * fails after deploy is the one that only ever got close here — the line is
     * how a developer sees it coming. `functionPath` names the work; callers
     * without one pass the kind of work instead.
     *
     * The warning fires mid-handler, after awaits an interleaved dispatch can
     * use to re-set the shared trace and user, so both are pinned here. A `trace` of `undefined` files the line under no trace rather than
     * borrowing an unrelated one.
     */
    private mintHeadroom(
        functionPath: string,
        pin: { trace: TraceAnchor | undefined; userId: string | undefined },
        warnedBefore?: Set<string>,
    ): TransactionHeadroomTracker {
        return new TransactionHeadroomTracker(this.transactionLimits(), (warning: TransactionLimitWarning) => {
            const key = `${functionPath}\u0000${warning.kind}`;

            if (warnedBefore?.has(key)) {
                return;
            }

            warnedBefore?.add(key);
            this.recordUserLog(
                functionPath,
                "warn",
                [],
                `transaction reached ${String(Math.round((warning.used / warning.limit) * 100))}% of its ${warning.kind} limit (${String(warning.used)} of ${String(warning.limit)}); past it the transaction fails with TRANSACTION_LIMIT_EXCEEDED`,
                { ...warning },
                this.lastTelemetrySink,
                "lunora.transaction.near_limit",
                undefined,
                undefined,
                pin,
            );
        });
    }

    /**
     * Stamp everything one RPC dispatch needs off its request, and reset every
     * per-request capture the handler will fill.
     *
     * Split from {@link ShardDO.handleFetchCloudflare} together with
     * {@link ShardDO.endDispatch}, and the pairing is the point: these two own
     * the same set of fields, and the whole correctness story for them is that
     * every field one sets, the other clears. Spread across a 479-line method
     * the two ends were 350 lines apart, so a newly-added per-request field
     * stamped here and forgotten there leaks into the NEXT request on the same
     * DO instance — a cross-request identity bleed with no local symptom.
     * `__tests__/dispatch-lifecycle.test.ts` asserts the symmetry directly.
     *
     * Returns the two values the caller must hold in locals rather than read
     * back off `this`: an `await`-interleaved concurrent dispatch can re-set the
     * shared fields, and the `finally` would then file this dispatch's telemetry
     * under another request's trace (see the comments inside).
     * @returns this dispatch's trace anchor and its transaction-headroom tracker
     */
    private beginDispatch(
        request: Request,
        functionPath: string,
    ): {
        dispatchAttribution: QueryAttribution;
        dispatchBookmark: DispatchBookmark;
        dispatchCollectors: DispatchCollectors;
        dispatchHeadroom: TransactionHeadroomTracker;
        dispatchStartedAt: number;
        dispatchTrace: TraceAnchor;
    } {
        this.currentDeliveryPermit = this.deliveryRequestPermits.get(request);
        this.currentRequestBookmark = request.headers.get("x-d1-bookmark") ?? undefined;
        this.currentResponseBookmark = undefined;
        // `decodeUserIdHeader` inverts the runtime's `encodeUserIdHeader`: a
        // Latin-1-safe id is forwarded unchanged, a non-Latin-1 one arrives
        // base64url-encoded behind a leading `=` sentinel. See shared/identity-header.ts.
        this.currentRequestUserId = decodeUserIdHeader(request.headers.get("x-lunora-userid"));
        this.currentRequestMutationId = request.headers.get("x-lunora-mutation-id") ?? undefined;
        // Custom-mutator push identity: a stable per-device client id plus a
        // monotonic per-client sequence. Present only on custom-mutator pushes;
        // the watermark dispatch below classifies the sequence against the
        // shard's `__client_watermark`. A non-numeric/absent seq disables the
        // watermark path (the call falls back to the legacy idempotency dedup).
        this.currentRequestClientId = request.headers.get("x-lunora-client-id") ?? undefined;
        this.currentRequestClientSeq = parseClientSeqHeader(request.headers.get("x-lunora-client-seq"));
        // Its OWN parser, not the client-sequence one: a baseline of `0` is valid
        // ("had seen nothing") where a mutation sequence starts at 1. An absent or
        // malformed baseline degrades to "absent", which applies the write unchanged.
        this.currentRequestBaselineSeq = parseBaselineSeqHeader(request.headers.get("x-lunora-base-seq"));
        // Reset the in-transaction bookkeeping handshake: `handleRpc` sets the
        // classification + flag for a mutation push so the writes, dedup row, and
        // watermark advance all commit atomically (see `commitMutationBookkeeping`).
        this.currentMutatorClass = undefined;
        this.mutationBookkeeping = undefined;
        this.currentRequestIdentity = parseIdentityHeader(request.headers.get("x-lunora-identity"));
        // The caller's IP, forwarded server-side from Cloudflare's
        // `CF-Connecting-IP` — and only on Cloudflare, where the edge stamps that
        // header itself. Off the edge the runtime forwards nothing rather than a
        // client-written value, so this is absent. Surfaced as `ctx.ip` so
        // handlers/middleware can key on it (e.g. rate-limit unauthenticated
        // traffic by IP).
        this.currentRequestIp = request.headers.get("x-lunora-client-ip") ?? undefined;
        this.currentRequestOrigin = request.headers.get("x-lunora-origin") ?? undefined;
        this.currentRequestSystem = request.headers.get("x-lunora-system") === "1";
        this.currentRequestTraceparent = request.headers.get("traceparent") ?? undefined;
        // The runtime's tail-bias toggle, read ONCE here. Two consumers: the
        // export gate below, and `buildCtx`, which forwards it to an outbound
        // container so that tier is TOLD the verdict rather than falling back to
        // its own configuration and agreeing by coincidence. `undefined` means
        // no verdict was propagated (an alarm, a subscription re-run, a
        // non-Lunora caller), which every tier reads as keep.
        this.currentRequestSampleErrors = parseSampleErrorsHeader(request.headers.get(SAMPLE_ERRORS_HEADER));
        // Resolve the dispatch's trace anchor once, here, so `ctx.trace` spans and
        // the synthetic root span recorded on the way out agree on the ids even
        // when there is no inbound `traceparent` to derive them from.
        // The Cloudflare Ray ID rides the anchor too, forwarded by the runtime next
        // to `traceparent`, so this dispatch's logs and spans carry it. Telemetry
        // only — nothing on the shard ever branches on it.
        this.currentRequestTrace = resolveTraceAnchor(this.currentRequestTraceparent, request.headers.get(RAY_ID_HEADER));
        // Captured into a local as well: the `finally` below runs after the
        // handler's awaits, by which point an interleaved dispatch may have
        // re-set the shared field — reading it there would file this dispatch's
        // root span under another request's trace (and leave that one rootless).
        const dispatchTrace = this.currentRequestTrace;
        // Trace-sampling verdict propagated by the runtime: the `traceparent`
        // sampled flag carries the head decision (absent → keep, so this path is
        // unchanged for alarms / subscription re-runs / non-Lunora callers) and
        // `x-lunora-sample-errors` carries the tail-bias toggle. Registered keyed by
        // THIS dispatch's `traceId` (not a flat field) so a concurrent dispatch's
        // `recordSpan` / `finally` reads its own verdict — see `traceSampling`.
        this.traceSampling.set(dispatchTrace.traceId, {
            keepErrors: this.currentRequestSampleErrors ?? true,
            sampled: parseTraceparent(this.currentRequestTraceparent)?.sampled ?? true,
        });
        this.metrics.requests += 1;
        const dispatchStartedAt = Date.now();

        // Collect the tables this dispatch full-scans (stamped by the
        // ctx-db read hook) so `recordFunctionCall` can persist the causal
        // attribution. Fresh per request; drained below.
        const scannedTables = new Set<string>();

        this.currentScannedTables = scannedTables;

        // A LOCAL, never an instance field: `handleRpc` below receives it BY
        // VALUE (see its docstring), so this dispatch's ctx-build never depends
        // on a shared field still pointing at THIS tracker by the time an
        // `await`-interleaved concurrent dispatch's `finally` runs.
        const dispatchHeadroom = this.mintHeadroom(functionPath, { trace: dispatchTrace, userId: this.getCurrentUserId() });

        // Collect the declared indexes this dispatch exercises (stamped by
        // the ctx-db index-use hook) so `recordFunctionCall` can persist the
        // per-index hit counter behind the dead-index lint. Fresh per
        // request; drained below.
        const indexHits = new Set<string>();

        this.currentIndexHits = indexHits;

        // Collect per-statement SQL samples from the instrumented `sql`
        // getter so `foldStmtSamples` can fold them toward the durable
        // `__lunora_metrics_queries` table after the handler resolves.
        // Allocating a fresh map here activates the instrumentation (the
        // `sql` getter only wraps when this field is defined).
        const stmtSamples = new Map<string, StmtSample>();

        this.currentStmtSamples = stmtSamples;
        this.currentStmtSamplesTruncated = undefined;

        // The per-request read/cache capture `runCachedQuery` fills in for a
        // cached query path. Handed BACK to the caller, never parked on `this`:
        // it is written and read on both sides of the handler's awaits, so a
        // shared field would attribute it to whichever concurrent dispatch
        // happened to resolve last. See {@link QueryAttribution}.
        //
        // `dispatchBookmark` is the same story on the write side, and for the
        // same reason: see {@link DispatchBookmark}.
        //
        // `dispatchCollectors` is the same story for the scan / index-hit / statement
        // collectors: the tail of this dispatch reads its own objects, never the
        // fields a concurrent dispatch may since have replaced.
        return {
            dispatchAttribution: {},
            dispatchBookmark: { value: undefined },
            dispatchCollectors: { indexHits, scannedTables, stmtSamples },
            dispatchHeadroom,
            dispatchStartedAt,
            dispatchTrace,
        };
    }

    /**
     * Clear every per-request field {@link ShardDO.beginDispatch} stamped. The
     * collector fields are cleared only while they still point at THIS dispatch's
     * objects: a concurrent dispatch that began meanwhile owns them now, and
     * clearing would silently stop its collection.
     */
    private endDispatch(collectors: DispatchCollectors): void {
        this.currentDeliveryPermit = undefined;
        this.currentRequestTrace = undefined;
        this.currentRequestBookmark = undefined;
        this.currentResponseBookmark = undefined;
        this.currentRequestUserId = undefined;
        this.currentRequestMutationId = undefined;
        this.currentRequestClientId = undefined;
        this.currentRequestClientSeq = undefined;
        this.currentRequestBaselineSeq = undefined;
        this.currentMutatorClass = undefined;
        this.mutationBookkeeping = undefined;
        this.currentRequestIdentity = undefined;
        this.currentRequestIp = undefined;
        this.currentRequestOrigin = undefined;
        this.currentRequestSampleErrors = undefined;
        this.currentRequestSystem = false;
        this.currentRequestTraceparent = undefined;
        if (this.currentScannedTables === collectors.scannedTables) {
            this.currentScannedTables = undefined;
        }

        if (this.currentIndexHits === collectors.indexHits) {
            this.currentIndexHits = undefined;
        }

        if (this.currentStmtSamples === collectors.stmtSamples) {
            this.currentStmtSamples = undefined;
            this.currentStmtSamplesTruncated = undefined;
        }

        // Drop the cached proxy with the samples map it folds into, so the
        // finished dispatch's map is not held alive by it.
        if (this.instrumentedSql?.samples === collectors.stmtSamples) {
            this.instrumentedSql = undefined;
        }
    }

    /**
     * Open one `.global()` poll tick: ask the global changelog what moved since
     * the last tick, and decide whether this tick may use that answer to skip
     * membership reads.
     *
     * Two things force a full pass regardless of what the changelog says. The
     * first is having no cursor to compare against — a cold instance, or a
     * backend with CDC disabled, has no basis for "unchanged" and must read. The
     * second is the resync interval, and it is the honest part of this design: a
     * `.global()` table can be written by something that is not this deployment,
     * and such a write leaves no row in our changelog. Trusting the changelog
     * forever would mean a shape silently frozen against an out-of-band writer,
     * so the fast path is a bounded skip — at worst {@link ShardDO.GLOBAL_SHAPE_RESYNC_MS}
     * of staleness for a change we could not see, against the full membership
     * re-read of every shape on every socket every two seconds that it replaces.
     *
     * That same bound now covers a second case worth naming: a shape whose
     * membership moves WITHOUT a write — a predicate over wall-clock, like
     * `_creationTime > now - 1h`. It used to converge on the poll interval
     * because every tick re-read it; it now converges on the resync interval,
     * because no changelog row marks its table as having moved. Bounded and
     * intended, but a different guarantee than the one this path used to give.
     */
    private async openGlobalPollTick(trace?: TraceRefLike): Promise<GlobalPollRead> {
        const now = Date.now();
        // A shape that failed to settle last tick asks for an unconditional pass
        // regardless of how recently the interval elapsed — see `resyncRequested`.
        const dueForResync = this.globalResyncRequested || now - this.lastGlobalResyncAt >= ShardDO.GLOBAL_SHAPE_RESYNC_MS;

        this.globalResyncRequested = false;

        if (dueForResync) {
            this.lastGlobalResyncAt = now;
        }

        // A cold instance has no cursor to compare against and a resync pass
        // deliberately ignores one, so in both cases the changelog cannot narrow
        // this tick — and asking it would bill a `.global()` round trip for an
        // answer that is discarded. Adopt the cursor without the table list.
        const cursorOnly = this.globalPollCursor === undefined || dueForResync;

        try {
            const changed = await this.readGlobalChangedTables(this.globalPollCursor ?? 0, cursorOnly);

            if (changed === undefined) {
                return { bookmark: undefined, tables: undefined, tick: new GlobalPollTick(), visible: false };
            }

            // The changelog was trimmed past this instance's cursor, so the rows
            // that would have named the tables it needs are gone and `tables`
            // under-reports. That is indistinguishable from "nothing changed"
            // unless the floor is checked, and acting on it would freeze every
            // shape whose table moved inside the swept range. Degrade to the
            // full pass — the same answer a changelog error already produces,
            // and self-healing rather than merely bounded.
            //
            // `+ 1` because a cursor sitting exactly at `floor - 1` has seen
            // everything below the floor.
            const trimmedPastUs = cursorBelowRetainedFloor(changed.floor, this.globalPollCursor ?? 0);

            this.globalPollCursor = changed.cursor;

            const tables = cursorOnly || trimmedPastUs ? undefined : new Set(changed.tables);

            return { bookmark: changed.bookmark, tables, tick: new GlobalPollTick(tables), visible: true };
        } catch (error) {
            // No visibility is always a safe answer — it degrades this tick to the
            // full re-read every tick used to do.
            this.recordShapeError("shape:poll:cdc", error, trace);

            return { bookmark: undefined, tables: undefined, tick: new GlobalPollTick(), visible: false };
        }
    }

    /**
     * Read a `.global()` shape's membership through this tick's cache.
     *
     * The key is the resolved predicate **and the caller's identity**, and the
     * second half is not redundant with the first. The op-log path can share a
     * probe on the predicate alone because it reads this shard's own SQLite with
     * nothing but that predicate — identity has no other channel into the query.
     * A `.global()` read does not have that property: the backend writer is built
     * per request from `{ identity, userId }`, so an application's own `d1` /
     * `hyperdriveGlobal` factory may scope rows by the caller before this code
     * ever sees them. Two sockets with equal predicates and different identities
     * can therefore be entitled to different rows, and sharing one read between
     * them would hand one user the other's.
     *
     * What remains shareable is what is genuinely identical: every socket of the
     * same user (tabs, devices, reconnects), and every socket of an anonymous or
     * public shape — which is where the fan-out that made this path expensive
     * lives. An identity or predicate that cannot be stably keyed falls back to
     * an un-shared read.
     */
    private async readGlobalShapeRowsCached(resolved: ResolvedShape, identity: SubscriptionIdentity, tick: GlobalPollTick): Promise<ShapeRow[]> {
        return tick.rows(globalShapeReadKey(resolved, identity), async () => this.readGlobalShapeRows(resolved, identity));
    }

    /**
     * Refresh every `.global()`-table shape held across all live sockets, one
     * diff-poke per (socket, shape). Returns the number of global shapes still
     * subscribed so {@link ShardDO.alarm} knows whether to re-arm. Expired sockets
     * are dropped in passing (mirrors {@link ShardDO.pokeShapeSubscribers}).
     */
    private async pollGlobalShapes(trace?: TraceRefLike): Promise<number> {
        const readers = this.countGlobalQueryReaders();

        if (this.deliveryAuthorization) {
            const retained = this.rejectRetainedShapesAndRooms();

            if (readers > 0) {
                await this.refreshFromGlobalPoll(await this.openGlobalPollTick(trace));
            }

            return retained + readers;
        }

        const sockets = [...this.runner.sockets()];
        let remaining = 0;

        // Resolve who this tick has work for BEFORE opening it. The tick's own
        // changelog probe is a read against the global backend, and this alarm is
        // shared with the TTL and external-source tiers — so opening it up front
        // would bill a `.global()` round-trip on every tick of a shard whose
        // alarm is armed for something else entirely, which is the cost this
        // whole path exists to remove.
        const pending: { attachment: SocketAttachment; ws: ShardSocketLike }[] = [];

        for (const ws of sockets) {
            const attachment = this.readAttachment(ws);

            if (this.dropIfLapsed(ws, attachment)) {
                continue;
            }

            if (attachment.shapes) {
                pending.push({ attachment, ws });
            }
        }

        if (pending.length === 0 && readers === 0) {
            return 0;
        }

        // One changelog read per tick serves shapes and live queries alike: the cursor it advances is shared.
        const poll = await this.openGlobalPollTick(trace);
        const { tick } = poll;

        for (const { attachment, ws } of pending) {
            const identity = socketIdentity(attachment);

            // eslint-disable-next-line no-await-in-loop -- per-socket reads are intentionally serialized to bound concurrent global reads per tick
            remaining += await this.pollSocketGlobalShapes(ws, attachment.shapes ?? {}, identity, attachment.connectionId ?? "", tick, trace);
        }

        this.globalPoll = recordGlobalPollPass(this.globalPoll, tick.readCount, tick.skipped);
        this.globalResyncRequested = tick.resyncRequested;

        if (readers > 0) {
            await this.refreshFromGlobalPoll(poll);
        }

        return remaining + readers;
    }

    /**
     * How many live queries on `sockets` read a polled `.global()` table, which is what keeps the poll
     * armed for them. A subscription with no memo counts: after hibernation nothing records what it
     * read, and the next tick's refresh re-runs it and records that, so a shard holding only local
     * queries stops polling one tick after waking.
     */
    private countGlobalQueryReaders(): number {
        const polled = this.polledGlobalTables();

        // Checked first: without polled tables an alarm tick must not walk the sockets at all.
        if (polled.size === 0) {
            return 0;
        }

        let readers = 0;

        for (const ws of this.runner.sockets()) {
            const unrecorded = this.unrecordedQueries.get(ws);

            for (const [subId, query] of Object.entries(this.readAttachment(ws).subs)) {
                // A flag read is tied to no table at all.
                if (!query.functionPath || query.functionPath.startsWith(ADMIN_FUNCTION_PREFIX) || query.functionPath.startsWith(FLAGS_FUNCTION_PREFIX)) {
                    continue;
                }

                const memo = this.socketIndex.memo(ws, subId);

                // Without a memo it counts until one refresh has run it and it still recorded nothing.
                if (memo === undefined ? unrecorded?.has(subId) !== true : setsIntersect(memo.tables, polled)) {
                    readers += 1;
                }
            }
        }

        return readers;
    }

    /**
     * Another shard's write to a global table a live query read reaches it only through the poll tick, so
     * reading a polled table arms the tick; reading one nothing polls for is warned about instead.
     */
    private async watchGlobalReads(functionPath: string, tables: ReadonlySet<string>): Promise<void> {
        if (setsIntersect(tables, this.polledGlobalTables())) {
            await this.scheduleGlobalPoll();

            return;
        }

        this.warnIfGlobalReadUnpolled(functionPath, tables);
    }

    /** Record that a refresh ran `subId` and it recorded no result to learn its tables from. */
    private noteUnrecordedQuery(ws: ShardSocketLike, subId: string): void {
        let unrecorded = this.unrecordedQueries.get(ws);

        if (unrecorded === undefined) {
            unrecorded = new Set<string>();
            this.unrecordedQueries.set(ws, unrecorded);
        }

        unrecorded.add(subId);
    }

    /**
     * Warn once per instance that a live query reads a `.global()` table this shard cannot poll for:
     * without the global changelog (`.cdc()` on the app), another shard's write to it never reaches
     * this query, and nothing else would say so.
     */
    private warnIfGlobalReadUnpolled(functionPath: string, tables: ReadonlySet<string>): void {
        if (this.warnedUnpolledGlobalRead || this.polledGlobalTables().size > 0) {
            return;
        }

        const read = [...tables].filter((table) => this.globalTables().has(table));

        if (read.length === 0) {
            return;
        }

        this.warnedUnpolledGlobalRead = true;
        this.logs.push({
            functionPath,
            level: "warn",
            message: `live query reads .global() table(s) ${read.join(", ")}, but CDC is off: a write to them on another shard will not refresh it. Call .cdc() on the app to turn on the global changelog.`,
            timestamp: Date.now(),
        });
    }

    /**
     * Re-run the live queries that read a `.global()` table the changelog says another writer moved,
     * through the same coalesced refresh a local write schedules. A full pass treats every polled
     * table as moved. The run reads at the changelog read's own bookmark, which covers every write it
     * reported; without one it reads at the primary. This shard's own writes come back here too (the
     * changelog does not name the writer), so each costs its subscribers one more run, whose unchanged
     * result is not pushed again.
     */
    private async refreshFromGlobalPoll(poll: GlobalPollRead): Promise<void> {
        // A changelog that cannot be read often stays that way (a table never migrated), and a rerun of every global
        // live query at the primary on each tick would bill it every time, so a blind pass runs at most once per
        // resync interval, as a shape's unconditional re-read does, and says why.
        if (!poll.visible) {
            const now = Date.now();

            if (this.lastBlindRefreshAt !== undefined && now - this.lastBlindRefreshAt < ShardDO.GLOBAL_SHAPE_RESYNC_MS) {
                return;
            }

            this.lastBlindRefreshAt = now;
            this.logs.push({
                functionPath: "global:poll",
                level: "warn",
                message:
                    "the global changelog could not be read, so live queries on .global() tables re-run at the primary once per resync interval until it can",
                timestamp: now,
            });
        }

        const polled = this.polledGlobalTables();
        // A changelog read that failed says nothing about what moved, so everything polled may have. A
        // store that is down fails those reruns too, and each failing query then backs off on its own.
        const moved = new Set([...(poll.visible ? (poll.tables ?? polled) : polled)].filter((table) => polled.has(table)));

        if (moved.size === 0) {
            return;
        }

        // Written elsewhere, so no write hook of this shard invalidated its cached reads of them.
        for (const table of moved) {
            this.reactiveCache?.invalidateTable(table);
        }

        this.mergeSubscriptionRefresh(moved, undefined, new Set([poll.bookmark ?? D1_PRIMARY_CONSTRAINT]));
        await this.startSubscriptionRefresh();
    }

    /**
     * Refresh one socket's `.global()`-table shapes, containing per-shape
     * failures so a single throw never aborts the poll tick (and with it the
     * re-arm). Returns the count of global shapes still subscribed on this socket
     * — a failed `resolveShape`/read keeps its shape counted so the alarm keeps
     * polling and retries next tick.
     */
    private async pollSocketGlobalShapes(
        ws: ShardSocketLike,
        shapes: Record<string, ShapeSubscriptionQuery>,
        identity: SubscriptionIdentity,
        connectionId: string,
        tick: GlobalPollTick,
        trace?: TraceRefLike,
    ): Promise<number> {
        let count = 0;

        for (const [subId, shape] of Object.entries(shapes)) {
            let resolved: ResolvedShape | undefined;

            try {
                resolved = this.resolveShape(shape.name, structuredClone(shape.args ?? {}), identity);
            } catch (error) {
                count += 1;
                this.recordShapeError(`shape:poll:${subId}`, error, trace);

                continue;
            }

            if (!resolved?.global) {
                continue;
            }

            count += 1;

            // Nothing wrote to this shape's table since the last tick, and this
            // tick is not a resync — so its membership cannot have moved and the
            // diff would be empty. Skipping is the whole point: the steady state
            // of a `.global()` shape is "unchanged", and it used to cost a full
            // membership drain per socket to establish that.
            if (!tick.shouldRead(resolved.table)) {
                continue;
            }

            try {
                // eslint-disable-next-line no-await-in-loop -- per-shape D1 reads serialized within a socket to bound concurrency
                await this.refreshGlobalShape(ws, subId, resolved, identity, connectionId, tick);
            } catch (error) {
                // This tick's cursor has already moved past the rows that marked
                // the table changed, so a later tick would skip this shape rather
                // than retry it. Ask for one unconditional pass instead.
                tick.requestResync();
                this.recordShapeError(`shape:poll:${subId}`, error, trace);
            }
        }

        return count;
    }

    /**
     * Send one poke (`pokeStart` → `pokePart` per shape → `pokeEnd`) to a socket.
     * All parts apply atomically at `pokeEnd`. Returns `true` when every frame was
     * handed to the socket, `false` when a send threw mid-poke (the socket closed)
     * — callers must NOT advance their shape baselines on a `false` so the client
     * re-receives the rows on its next flush/reconnect instead of losing them.
     *
     * A `false` can leave a `pokeStart` on the wire with no `pokeEnd` behind it
     * (the throw is per frame). That is safe by construction on the client: parts
     * are buffered and applied only at `pokeEnd`, so an abandoned poke leaves the
     * view untouched, and `PokeAssembler.start` (packages/client/src/shape-state.ts) evicts the oldest buffer once the map
     * exceeds its cap — the abandoned ones are always the oldest.
     */
    private sendPoke(
        ws: ShardSocketLike,
        parts: ReadonlyArray<ShapePokePart>,
        checkpoint: number,
        epoch: string | undefined,
        baseCheckpoint: number | undefined,
    ): boolean {
        // The one send for every shape frame (seed, poke, global poll): checked here, after the awaits that built it.
        if (this.dropIfLapsed(ws)) {
            return false;
        }

        this.pokeSequence += 1;
        const pokeId = `poke-${String(this.pokeSequence)}`;
        const frames = buildPokeFrames(parts, {
            baseCheckpoint,
            checkpoint,
            epoch,
            lastMutationId: this.socketClientWatermark(this.readAttachment(ws)),
            pokeId,
        });

        try {
            for (const frame of frames) {
                if (!this.sendFrame(ws, frame)) {
                    return false;
                }
            }

            return true;
        } catch {
            /* socket may have closed mid-poke; the client re-seeds on reconnect */
            return false;
        }
    }

    /**
     * The recipient client's `__client_watermark` for stamping a poke's
     * `lastMutationId`, or `undefined` when the socket announced no `clientId`
     * (a client that doesn't use custom mutators — nothing to drop an overlay
     * for). Read off the attachment so it survives hibernation.
     */
    private socketClientWatermark(attachment: SocketAttachment): number | undefined {
        const { clientId } = attachment;

        if (clientId === undefined) {
            return undefined;
        }

        // Scope by the socket's verified identity, matching how the dispatch path
        // advanced the watermark (`currentRequestUserId`); the upgrade resolves
        // both from the same `x-lunora-userid`.
        try {
            return readClientWatermark(this.sql as SqlExec, attachment.userId ?? "", clientId);
        } catch {
            // Missing table / stub handle — no watermark to echo.
            return undefined;
        }
    }

    /**
     * Record a shape's poke baseline cursor on a socket (creating the
     * per-socket map lazily), and write it through to the durable
     * `__shape_poke_cursor` table so it survives hibernation. Called only on
     * a delivered/advanced poke (never on a computed-but-unsent diff) — see
     * the call sites in {@link ShardDO.pokeShapeSubscribers}. Takes
     * `connectionId` from the caller, which already holds the attachment from
     * resolving the socket's shapes.
     */
    private recordShapeMemo(
        ws: ShardSocketLike,
        connectionId: string,
        subId: string,
        cursor: number,
        options: { carriedRows: boolean; pending?: ShapePokeCursorRow[] },
    ): void {
        const { carriedRows } = options;
        const memos = socketMap(this.shapeMemos, ws);
        // `delivered` only moves when this poke actually put rows on the wire for
        // the shape — that, not `cursor`, is where the client's own cursor sits.
        // See {@link ShapeMemo.delivered}.
        const delivered = carriedRows ? cursor : memos.get(subId)?.delivered;

        // The replacement drops `owed` (see {@link ShapeMemo.owed}), which is the
        // point: both callers advance `cursor` past the range that was owed, either
        // by delivering it or by finding it genuinely empty.
        memos.set(subId, { cursor, ...(delivered === undefined ? {} : { delivered }) });
        // A fan-out passes `pending` so one flush upserts every socket's baseline
        // instead of each poke issuing its own statement. Everything else writes
        // straight through: making buffering the default would mean every future
        // caller has to remember to flush, and a forgotten flush loses the
        // hibernation baseline silently.
        if (options.pending === undefined) {
            this.saveShapePokeCursor(connectionId, subId, cursor);
        } else if (connectionId !== "") {
            options.pending.push({ connectionId, cursor, subId });
        }
    }

    /**
     * Flag a shape as owing rows it computed but never delivered, so the next
     * flush diffs it unconditionally instead of force-advancing its cursor past
     * the range. See {@link ShapeMemo.owed}.
     *
     * Deliberately does NOT create a memo entry when there is none: a missing
     * entry already forces the same unconditional pass in
     * {@link ShardDO.collectShapePokeParts}, and inventing a cursor here would be
     * guessing at a baseline the durable row can answer for real.
     */
    private markShapeOwed(ws: ShardSocketLike, subId: string): void {
        const memo = this.shapeMemos.get(ws)?.get(subId);

        if (memo !== undefined) {
            memo.owed = true;
        }
    }

    /**
     * Read a socket's poke baseline cursor for a shape: the hot in-memory
     * {@link ShardDO.shapeMemos} cache, falling back to the durable
     * `__shape_poke_cursor` row on a miss (a cold socket after a hibernation
     * eviction), then the shape's subscribe-time `sinceSeq` (passed in by the
     * caller, which already holds the attachment this came from — see
     * {@link ShardDO.recordShapeMemo}), and finally `0`. Every fallback
     * degrades DOWNWARD only — a baseline that is too high would silently
     * skip rows a client never saw, while too low is merely a wasted rescan
     * of a range the client already has. The `sinceSeq` rung is a raw
     * client-supplied wire value (unlike `stored`, which this shard wrote
     * itself), so it is clamped against the current high-watermark: after a
     * PITR restore — the same rollback {@link ShardDO.evaluateResume} guards
     * against — a `sinceSeq` above the cursor must degrade to `0`, not be
     * trusted as a baseline. A durable/`sinceSeq` hit repopulates the
     * in-memory cache so later reads this wake hit memory.
     */
    private readShapeMemoCursor(ws: ShardSocketLike, connectionId: string, subId: string, sinceSeq: number | undefined): number {
        const cached = this.shapeMemos.get(ws)?.get(subId)?.cursor;

        if (cached !== undefined) {
            return cached;
        }

        const stored = this.loadShapePokeCursor(connectionId, subId);
        const fallback = stored ?? sinceSeq ?? 0;
        const baseline = fallback > (this.currentCdcCursor() ?? 0) ? 0 : fallback;

        socketMap(this.shapeMemos, ws).set(subId, { cursor: baseline });

        return baseline;
    }

    /**
     * Load a durable shape poke-baseline cursor from SQLite, or `undefined`
     * when none is stored / the durable path is unavailable. A stub `sql`
     * handle (unit harness), a missing table, or a connection-id-less socket
     * degrades to "nothing stored" rather than throwing.
     */
    private loadShapePokeCursor(connectionId: string, subId: string): number | undefined {
        if (connectionId === "") {
            return undefined;
        }

        try {
            return readShapePokeCursor(this.sql as SqlExec, connectionId, subId);
        } catch {
            return undefined;
        }
    }

    /**
     * Persist a socket's shape poke-baseline cursor to SQLite so it survives
     * hibernation. A no-op for a connection-id-less socket (never went
     * through the lifecycle-aware upgrade, e.g. a unit harness) or a stub
     * `sql` handle / missing table — degrades to in-memory-only behavior
     * rather than failing the poke.
     */
    private saveShapePokeCursor(connectionId: string, subId: string, cursor: number): void {
        if (connectionId === "") {
            return;
        }

        try {
            writeShapePokeCursor(this.sql as SqlExec, connectionId, subId, cursor);
        } catch {
            /* stub sql / missing table — degrade to in-memory cache only */
        }
    }

    /** The wire-encoded JSON of `outcome`'s result, encoded once per outcome (sockets sharing a run share it). */
    private encodeOutcome(outcome: SubscriptionOutcome): string {
        let json = this.encodedOutcomes.get(outcome);

        if (json === undefined) {
            // eslint-disable-next-line unicorn/no-null -- WS frame payload: an undefined result serializes to JSON null so the delta frame carries an explicit value
            json = JSON.stringify(encodeWire(outcome.result ?? null));
            this.encodedOutcomes.set(outcome, json);
        }

        return json;
    }

    /** Refuse a result too large to send as one frame. */
    private assertResultWithinLimit(json: string): void {
        const limit = envPositiveInt(this.env, "LUNORA_SUBSCRIPTION_MAX_RESULT_CHARS", DEFAULT_SUBSCRIPTION_MAX_RESULT_CHARS);

        if (json.length > limit) {
            throw new LunoraError(
                "SUBSCRIPTION_RESULT_TOO_LARGE",
                `subscription result is ${String(json.length)} characters, over the ${String(limit)}-character limit; narrow or paginate the query`,
                { status: 413 },
            );
        }
    }

    /**
     * The diff baseline to remember for `subId`: `json` while this socket's baselines
     * stay within {@link DEFAULT_SUBSCRIPTION_MEMO_MAX_CHARS}, else
     * {@link UNDELIVERED_BASELINE} — only the baseline is dropped, so the subscription
     * keeps its dependency tracking (and its skip of unrelated writes) and just re-sends
     * its next result in full. Summed on demand over a socket's few memos (the
     * per-socket subscription cap), so there is nothing to keep in step.
     */
    private boundedBaseline(memos: ReadonlyMap<string, SubscriptionMemo> | undefined, subId: string, json: string): string {
        let held = json.length;

        for (const [id, memo] of memos ?? []) {
            if (id !== subId && memo.lastJson !== UNDELIVERED_BASELINE) {
                held += memo.lastJson.length;
            }
        }

        return held > envPositiveInt(this.env, "LUNORA_SUBSCRIPTION_MEMO_MAX_CHARS", DEFAULT_SUBSCRIPTION_MEMO_MAX_CHARS) ? UNDELIVERED_BASELINE : json;
    }

    /**
     * Record `outcome` as this socket's diff baseline for `subId` without
     * sending a frame. Used by the resume fast-path, where the client keeps its
     * cached value but the server still needs a baseline so the next
     * write-flush can diff against it.
     */
    private seedSubscriptionMemo(ws: ShardSocketLike, subId: string, outcome: SubscriptionOutcome, generation: number): void {
        const memos = this.socketIndex.socketMemos(ws);

        // A refresh that started after this seed already recorded a newer baseline. Checked BEFORE the size cap: a stale
        // oversized result must not throw and unsubscribe a query whose newer, smaller result was already delivered.
        if ((memos?.get(subId)?.generation ?? -1) > generation) {
            return;
        }

        const json = this.encodeOutcome(outcome);

        // A resume acknowledges a value the client already holds, but the server still retains it as the diff baseline,
        // so it answers to the same per-result cap as a full seed.
        this.assertResultWithinLimit(json);

        this.socketIndex.setMemo(ws, subId, {
            generation,
            lastJson: this.boundedBaseline(memos, subId, json),
            ranges: outcome.ranges,
            tables: outcome.tables,
        });
        this.persistSubscriptionTables(ws, subId);
    }

    /**
     * Lift `ws`'s `tableSetsRefused` mark ahead of a subscribe that replaces an id, which can shrink the
     * attachment enough to fit table sets again. Lifted before the write, so a write that has to shed the
     * sets marks the socket again; the returned call puts the mark back when that write fails and rolls back.
     */
    private liftRefusedMark(ws: ShardSocketLike, replacing: boolean): () => void {
        if (!replacing || !this.tableSetsRefused.delete(ws)) {
            return () => undefined;
        }

        return () => {
            this.tableSetsRefused.add(ws);
        };
    }

    private markTableSetsRefused(ws: ShardSocketLike): void {
        this.tableSetsRefused.add(ws);

        if (!this.tableSetsRefusedWarned) {
            this.tableSetsRefusedWarned = true;
            // eslint-disable-next-line no-console -- losing the wake-time skip is otherwise silent; one notice per shard instance is enough
            console.warn(
                `[@lunora/do] a socket's attachment is at the ${String(ShardDO.MAX_ATTACHMENT_BYTES)}-byte limit and cannot hold its live queries' table sets; they will re-run after each hibernation wake until it holds fewer or smaller subscriptions.`,
            );
        }
    }

    /**
     * Remove `subId`'s persisted table set, if it has one, so after a wake it counts as unknown and
     * re-runs. The attachment without the entry is smaller than the one the runtime holds, so it fits.
     */
    private dropSubscriptionTables(ws: ShardSocketLike, subId: string): void {
        if (ownEntry(this.readAttachment(ws).subTables, subId) === undefined) {
            return;
        }

        const next = this.readAttachmentCopy(ws);

        takeEntry(next.subTables, subId);

        try {
            this.writeAttachment(ws, next);
        } catch {
            /* the socket is gone; nothing will wake it */
        }
    }

    /**
     * Fold the tables `subId`'s memo just recorded into the attachment's `subTables`, the
     * copy of its dependency set that outlives hibernation. Every memo table write goes
     * through here: the persisted set may over-cover a cold memo, never under-cover it.
     * Writes only when the set grows, so a steady subscription costs no attachment write.
     *
     * A memo that re-runs on every write (admin wildcard, `retryData`) leaves no entry, and
     * so does a widened set the runtime refuses to store: keeping the older, smaller set
     * would let a write to the newly read table skip the subscription after a wake. The
     * attachment without the entry is smaller than the one the runtime already holds, so
     * it fits. A socket the runtime refused once is not widened again until an unsubscribe
     * frees room (see `tableSetsRefused`). Never throws: a lost entry only costs a re-run
     * after the next wake.
     */
    private persistSubscriptionTables(ws: ShardSocketLike, subId: string): void {
        const attachment = this.readAttachment(ws);

        // An unsubscribed (or closed) socket must not regain an entry for a query it no longer holds.
        if (!Object.hasOwn(attachment.subs, subId)) {
            return;
        }

        const persisted = ownEntry(attachment.subTables, subId);
        const memo = this.socketIndex.memo(ws, subId);

        if (memo === undefined || memo.retryData === true || memo.tables.has(ADMIN_WILDCARD)) {
            this.dropSubscriptionTables(ws, subId);

            return;
        }

        if (persisted !== undefined && [...memo.tables].every((table) => persisted.includes(table))) {
            return;
        }

        // The memo outgrew its entry, which would now under-cover it, so the entry goes even when no widening is tried.
        if (this.tableSetsRefused.has(ws)) {
            this.dropSubscriptionTables(ws, subId);

            return;
        }

        const next = this.readAttachmentCopy(ws);

        next.subTables = { ...next.subTables, [subId]: [...new Set([...(persisted ?? []), ...memo.tables])] };

        try {
            // Shedding every set to fit this one optional entry would cost the other subscriptions theirs, and
            // near the limit the next widening would shed them again.
            this.writeAttachment(ws, next, { shedTableSets: false });
        } catch {
            this.markTableSetsRefused(ws);

            this.dropSubscriptionTables(ws, subId);
        }
    }

    /**
     * Memoise `outcome` for `(ws, subId)` and push it to the socket, unless an
     * identical result was already sent. Always refreshes the memo's table set
     * so dependency tracking stays current even when the value is unchanged.
     *
     * When the result is a diffable list (Convex-parity live-pagination, gap
     * #20), the push can go out as one `{type:"delta"}` frame per changed row
     * instead of a full `{type:"data"}` snapshot. Which of the two is sent is
     * `subscriptionFrames`' call, made by rendering both and measuring them —
     * this method just sends what it is handed. A fenced delivery leaves the
     * previous memo and cursor intact.
     *
     * `cursor` (when supplied) is the `__cdc_log` high-watermark this frame
     * covers; it is appended to the emitted `data`/`delta` JSON so a client can
     * persist its resume position and replay it as `sinceSeq` on reconnect
     * (Pillar 1b). Omitted on shards without CDC, keeping the wire byte-identical
     * to the pre-cursor format.
     *
     * `delivery` carries the facts that depend on the SOCKET and not on the
     * subscription — read once by the caller and passed in, never recomputed
     * here. A single write-flush calls this method many times for one socket
     * (once per affected subscription — see `refreshOne`), and both fields are
     * identical across those calls: `clientWatermark` would otherwise be a
     * redundant `SELECT … FROM __client_watermark` per subscription, and
     * `pageDeltas` a redundant attachment read.
     */
    private pushSubscriptionData(
        ws: ShardSocketLike,
        subId: string,
        outcome: SubscriptionOutcome,
        stamp: { cursor: number | undefined; epoch: string | undefined; generation: number },
        delivery: SocketDelivery,
        permit?: SubscriptionDeliveryPermit,
    ): void {
        // Every row-bearing subscription frame (seed, refresh, resume) passes here after its awaited query and drain,
        // so checking at the send is what keeps a socket that lapsed meanwhile from receiving the rows in hand.
        if (this.dropIfLapsed(ws) || !this.allowsSubscriptionOutcome(ws, subId, permit, stamp.generation)) {
            return;
        }
        const existing = this.socketIndex.memo(ws, subId);

        const { cursor, epoch, generation } = stamp;
        const cursorSuffix = cdcSuffix(cursor, epoch);
        const { clientWatermark, pageDeltas } = delivery;

        // Wire-encode the result so a `bytes`/`bigint` column survives the frame
        // (raw `JSON.stringify` drops a buffer to `{}` / throws on a bigint). A
        // pure-JSON result encodes byte-identically, so this baseline + `data`
        // frame stay unchanged for the common case, and the delta path (which
        // encodes its next rows too) diffs against a consistently-encoded baseline.
        const json = this.encodeOutcome(outcome);

        this.assertResultWithinLimit(json);

        if (existing?.lastJson === json) {
            // An unchanged result still settles optimistic overlays at this cursor.
            // Keep its baseline intact when the control frame cannot be delivered.
            if (!this.sendSubscriptionSettlement(ws, subId, stamp, delivery, permit) && this.deliveryAuthorization) {
                return;
            }

            existing.generation = generation;
            existing.retryData = false;
            this.socketIndex.retable(ws, subId, outcome.tables);
            this.persistSubscriptionTables(ws, subId);
            // `ranges` legitimately shifts run-to-run even when the result is
            // byte-identical (a recency-windowed query is the obvious case) — it's
            // recomputed per execution from the index slices actually touched, not
            // derived from the result. Leaving it stale here would violate
            // `subscription-range-gate`'s "assume touched on any uncertainty" law:
            // a later write landing in the REFRESHED range but outside the STALE
            // one would never re-trigger this subscription. Refresh it every run,
            // suppressed or not — matches the non-suppressed branch below.
            existing.ranges = outcome.ranges;

            return;
        }

        // Row deltas or the full snapshot — `subscriptionFrames` renders both and
        // returns whichever is smaller on the wire, so the frame layout and the
        // choice between the two stay in one place (this method has no business
        // re-deriving the delta envelope just to size it). `existing?.lastJson`
        // is the last value that actually LEFT the socket, so a first send — or
        // one whose predecessor was dropped — has no baseline and gets the
        // snapshot. `clientWatermark` rides on every frame either way, so the
        // client's checkpoint gate can trust what THIS frame's rows reflect
        // instead of a provisional RPC-ack that can race ahead of it (plan 266
        // finding d).
        const frames = subscriptionFrames({
            cursorSuffix,
            // New on every run, and shared by the sockets one run serves.
            diffKey: outcome,
            lastMutationId: clientWatermark,
            nextResult: outcome.result,
            pageDeltas,
            previousJson: existing?.lastJson,
            snapshotJson: json,
            subId,
            // One table read → its name; several or none → a placeholder.
            // A result row has no provenance, so naming the first of several
            // tables would mislabel rows from the others (protocol §5.1.1).
            table: deltaTableFor(outcome.tables),
        });

        // At-least-once delivery: advance the diff BASELINE (`lastJson`) only once
        // EVERY frame for this value has left the socket. `ws.send` throws when the
        // socket has closed or its outbound buffer is gone, and a partial delta run
        // must keep the baseline at the last fully-delivered value so the next flush
        // re-diffs the whole change (keyed list deltas are idempotent on replay, so
        // re-sending an already-applied row is harmless). Advancing unconditionally
        // would diff the NEXT value against one the client never received, silently
        // losing that update until it reconnected. `.map` before `.every` on purpose:
        // every frame is attempted, and only then is the verdict taken. `tables`
        // normally advances so dependency tracking stays accurate even on failure.
        // A guarded failure preserves the delivered baseline and requires a fresh read before settlement.
        const delivered = frames.map((frame) => this.sendFrame(ws, frame, { subId, permit })).every(Boolean);

        const guardedFailure = this.deliveryAuthorization !== undefined && !delivered;
        if (guardedFailure && existing !== undefined && this.socketIndex.memo(ws, subId) === existing) {
            existing.retryData = true;
            this.persistSubscriptionTables(ws, subId);
        }
        if (guardedFailure) {
            return;
        }
        this.socketIndex.setMemo(ws, subId, {
            cursor: delivered ? cursor : existing?.cursor,
            epoch: delivered ? epoch : existing?.epoch,
            clientWatermark: delivered ? clientWatermark : existing?.clientWatermark,
            // Tracks `lastJson`: an undelivered value leaves the baseline, and so
            // its generation, where the last delivered one put it.
            generation: delivered ? generation : (existing?.generation ?? generation),
            lastJson: delivered ? this.boundedBaseline(this.socketIndex.socketMemos(ws), subId, json) : (existing?.lastJson ?? UNDELIVERED_BASELINE),
            ranges: outcome.ranges,
            tables: outcome.tables,
        });
        this.persistSubscriptionTables(ws, subId);
    }

    private sendSubscriptionSettlement(
        ws: ShardSocketLike,
        subId: string,
        stamp: { cursor: number | undefined; epoch: string | undefined; generation: number },
        delivery: SocketDelivery,
        permit: SubscriptionDeliveryPermit | undefined,
        advanceOnly = false,
    ): boolean {
        const memo = this.socketIndex.memo(ws, subId);
        if (memo === undefined || !this.allowsSubscriptionOutcome(ws, subId, permit, stamp.generation)) {
            return false;
        }
        // A settlement moves the client's cursor and watermark, so a socket that lapsed during the awaited
        // authorization gets none, as it would get no rows.
        if (this.dropIfLapsed(ws)) {
            return false;
        }
        if (
            advanceOnly &&
            (stamp.cursor === undefined || (stamp.cursor === memo.cursor && stamp.epoch === memo.epoch)) &&
            (delivery.clientWatermark === undefined || delivery.clientWatermark <= (memo.clientWatermark ?? 0))
        ) {
            return false;
        }
        const watermarkField = delivery.clientWatermark === undefined ? "" : `,"lastMutationId":${String(delivery.clientWatermark)}`;
        const frame = `{"type":"settled","id":${JSON.stringify(subId)}${watermarkField}${cdcSuffix(stamp.cursor, stamp.epoch)}}`;
        if (!this.sendFrame(ws, frame, { subId, permit })) {
            return false;
        }
        memo.cursor = stamp.cursor;
        memo.epoch = stamp.epoch;
        memo.clientWatermark = delivery.clientWatermark;
        memo.generation = stamp.generation;
        return true;
    }

    private allowsSubscriptionOutcome(ws: ShardSocketLike, subId: string, permit: SubscriptionDeliveryPermit | undefined, generation: number): boolean {
        if (this.deliveryAuthorization && permit !== undefined && this.subscriptionRegistrations.get(ws)?.get(subId) !== permit.registration) {
            return false;
        }
        if (this.deliveryAuthorization && !this.deliveryFence.allows(permit)) {
            this.revokeSubscription(ws, subId);
            return false;
        }
        // Newer value wins. A run that began before the write that produced the
        // current baseline read older state; sending it would roll the client
        // back to a value a later write already replaced (and stamp a cursor on
        // it). The baseline's own run already delivered the newer value.
        const existing = this.socketIndex.memo(ws, subId);
        return existing === undefined || generation >= existing.generation;
    }

    /**
     * Gate the upgrade request against two complementary controls:
     *
     * 1. Origin allowlist via `env.LUNORA_ALLOWED_ORIGINS` (comma-separated,
     * a single `*` permitting any origin). When unset, any origin is
     * accepted — convenient for local dev, not suitable for production.
     * The wildcard must be honoured here because the worker's CORS layer
     * honours it (`@lunora/runtime`'s `parseEnvCors`): reading the same
     * variable more strictly took every WebSocket upgrade down with a bare
     * 403 on a configuration the CORS side documents as supported, and a
     * browser sends its real `Origin`, never `*`, so nothing else matched.
     * 2. Bearer token via `env.LUNORA_WS_BEARER`. The upgrade is not refused for
     * lacking it: a socket with no header bearer and no admin ticket is accepted
     * UNAUTHENTICATED and must present `connect.token` as its first frame (see
     * {@link isUpgradeAuthenticated} and the `connect` branch). The session
     * credential never rides the URL, so a raw `LUNORA_WS_BEARER` or
     * `LUNORA_ADMIN_TOKEN` in `?token=` is refused outright, valid or not — the
     * query string is where it leaks. `?token=` carries only an ephemeral admin
     * sub-token (`POST /_lunora/admin/ws-token`).
     *
     * Takes the verdict of {@link isUpgradeAuthenticated} rather than re-reading the
     * credential, so the route gate and the attachment stamp cannot disagree.
     */
    private isUpgradeAllowed(request: Request, isRouteSocket: boolean, authenticated: boolean): boolean {
        const env = (this.env ?? {}) as { LUNORA_ADMIN_TOKEN?: string; LUNORA_ALLOWED_ORIGINS?: string; LUNORA_WS_BEARER?: string };
        const allowedOrigins = env.LUNORA_ALLOWED_ORIGINS;

        if (allowedOrigins && allowedOrigins.trim() !== "") {
            const origin = request.headers.get("origin");

            if (!origin) {
                return false;
            }

            const list = new Set(
                allowedOrigins
                    .split(",")
                    .map((entry) => entry.trim())
                    .filter((entry) => entry.length > 0),
            );

            if (!list.has("*") && !list.has(origin)) {
                return false;
            }
        }

        // Neither raw credential may ride the query string, even with no bearer gate
        // configured: the URL is the leak this gate exists to close.
        const queryTokens = new URL(request.url).searchParams.getAll("token");
        const rawCredentials = [env.LUNORA_ADMIN_TOKEN, env.LUNORA_WS_BEARER];
        const rawInQuery = queryTokens.some((queryToken) =>
            rawCredentials.some((raw) => raw !== undefined && raw.length > 0 && constantTimeEqual(queryToken, raw)),
        );

        // A route socket has no `connect` frame to present the session credential in,
        // so the upgrade itself must authenticate it.
        return !rawInQuery && (!isRouteSocket || authenticated);
    }

    /**
     * Whether the upgrade itself proves the session credential. A header bearer
     * matching `LUNORA_WS_BEARER`, or an admin credential, does; the socket is then
     * authenticated without a `connect.token`. Anything else is accepted
     * unauthenticated and held until its `connect` frame (see the `connect` branch).
     * With no bearer gate configured, every socket is authenticated.
     */
    private async isUpgradeAuthenticated(request: Request): Promise<boolean> {
        const expectedBearer = ((this.env ?? {}) as { LUNORA_WS_BEARER?: string }).LUNORA_WS_BEARER;

        if (expectedBearer === undefined || expectedBearer.length === 0) {
            return true;
        }

        const headerBearer = extractBearerToken(request.headers.get("authorization"));

        if (headerBearer !== undefined && constantTimeEqual(headerBearer, expectedBearer)) {
            return true;
        }

        return this.isAdminSocket(request);
    }

    /**
     * Whether the upgrade presented an admin credential. Two shapes are admitted:
     * a short-lived sub-token the worker minted (`POST /_lunora/admin/ws-token`)
     * from either the `Authorization` header or the `?token=` query parameter
     * (HMAC-verified statelessly here, since both isolates hold the master token
     * in `env`), and the master `LUNORA_ADMIN_TOKEN` from the `Authorization`
     * header only (constant-time compared). Browsers can't set that header on a
     * WS upgrade, so the master token never rides a URL.
     *
     * The master token in `?token=` is never admitted: the query string is exactly
     * where it leaks (access logs / history / `Referer`). Closed (resolves `false`)
     * when the admin token is unset, mirroring `adminCaller` for the HTTP
     * path so admin streaming is opt-in rather than exposed by default.
     */
    private async isAdminSocket(request: Request): Promise<boolean> {
        const adminToken = ((this.env ?? {}) as { LUNORA_ADMIN_TOKEN?: string }).LUNORA_ADMIN_TOKEN;

        if (!adminToken || adminToken.length === 0) {
            return false;
        }

        // Each channel is checked for a minted sub-token on its own, as the worker
        // does: a native client carries its session bearer in the header and an
        // admin ticket in `?token=`, and the header must not shadow the ticket.
        // The header is the only place the master token is admitted from.
        const headerBearer = extractBearerToken(request.headers.get("authorization"));
        const queryToken = new URL(request.url).searchParams.get("token") ?? undefined;

        for (const supplied of [headerBearer, queryToken]) {
            // eslint-disable-next-line no-await-in-loop -- at most two candidates, checked in order
            if (supplied !== undefined && (await verifyWsAdminToken(adminToken, supplied))) {
                return true;
            }
        }

        return headerBearer !== undefined && constantTimeEqual(headerBearer, adminToken);
    }

    /**
     * Fingerprint of the admin token this DO holds RIGHT NOW, or `undefined`
     * when none is configured. Memoised per token value: the derivation is an
     * HMAC and this is consulted once per socket per write flush.
     */
    private async currentAdminBinding(): Promise<string | undefined> {
        const token = (this.env as { LUNORA_ADMIN_TOKEN?: string } | undefined)?.LUNORA_ADMIN_TOKEN;

        if (token === undefined || token.length === 0) {
            return undefined;
        }

        if (this.adminBindingMemo?.token !== token) {
            this.adminBindingMemo = { binding: adminSocketBinding(token), token };
        }

        return this.adminBindingMemo.binding;
    }

    /**
     * Whether `attachment` still carries a LIVE admin authorization.
     *
     * The upgrade gate runs once and the socket then lives for hours, so the
     * stamped `admin` flag alone is an authorization that can never be revoked:
     * clearing or rotating `LUNORA_ADMIN_TOKEN` shuts the HTTP admin plane on
     * the next request (`adminCaller` fails closed) and used to shut
     * nothing here — a 60-second sub-token bought 60 seconds to OPEN a socket
     * that then served `runSql`/`readTablePage`/`getLogs` output for its whole
     * life. Re-deriving the fingerprint from `env` makes rotation a revocation
     * on this plane too.
     *
     * Fails closed on every uncertain input: no configured token, no stamped
     * binding, or a mismatch. Both sides are server-derived (the client supplies
     * neither), so an exact comparison is the right one.
     */
    private async attachmentAdminAuthorized(attachment: SocketAttachment): Promise<boolean> {
        if (attachment.admin !== true) {
            return false;
        }

        const current = await this.currentAdminBinding();

        return current !== undefined && attachment.adminBinding === current;
    }

    /**
     * Register the hibernation-safe ping/pong keepalive. The runtime answers a
     * {@link WS_KEEPALIVE_PING} text frame with {@link WS_KEEPALIVE_PONG}
     * WITHOUT waking this Durable Object, keeping idle subscription sockets
     * alive across hibernation with no billable wakeup and no dispatch. The
     * auto-response is per-instance, so this re-runs on every construction
     * (including a post-hibernation wake). Guarded: the API and the
     * `WebSocketRequestResponsePair` global are absent in the unit harness and
     * on older runtimes, where it degrades to a no-op.
     */
    private armWebSocketKeepalive(): void {
        const setter = this.state.setWebSocketAutoResponse;

        if (typeof setter !== "function" || typeof WebSocketRequestResponsePair === "undefined") {
            return;
        }

        setter.call(this.state, new WebSocketRequestResponsePair(WS_KEEPALIVE_PING, WS_KEEPALIVE_PONG));
    }

    /**
     * Route the non-RPC requests `fetch` handles before the shard-local RPC
     * endpoint: a WebSocket upgrade, and the internal `/_lunora/relay` owner↔relay
     * control channel (never reachable by a client — the runtime forwards only
     * worker-internal traffic there). Returns `undefined` for an RPC request, which
     * `fetch` then dispatches.
     * @returns the routed response, or `undefined` when this is an RPC request
     */
    /** The three live-stream endpoints, or `undefined` when the request is not one of them. */
    private async routeLive(url: URL, request: Request): Promise<Response | undefined> {
        if (url.pathname === LIVE_CONNECT_PATH && request.method === "GET") {
            return this.handleLiveConnect(request);
        }

        if (url.pathname === LIVE_CONTROL_PATH && request.method === "POST") {
            return this.handleLiveControl(request);
        }

        if (url.pathname === LIVE_PUBLISH_PATH && request.method === "POST") {
            return this.handleLivePublish(request);
        }

        if (url.pathname === SOCKET_REAUTH_PATH && request.method === "POST") {
            return this.handleSocketReauth(request);
        }

        return undefined;
    }

    /**
     * A refreshed credential for one of this shard's sockets, verified by the worker
     * (the shard cannot run the app's identity resolver, so it never sees the token).
     * Rides the live-control path so a socket held by a relay is reached through the
     * owner the same way a live grant is.
     */
    private async handleSocketReauth(request: Request): Promise<Response> {
        let body: { connectionId?: unknown } | null;

        try {
            body = await request.json();
        } catch {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "invalid JSON body" } }, 400);
        }

        if (typeof body?.connectionId !== "string" || body.connectionId.length === 0 || body.connectionId.length > MAX_LIVE_CONTROL_KEY_LENGTH) {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "connectionId is required" } }, 400);
        }

        const identity = parseIdentityHeader(request.headers.get("x-lunora-identity"));
        const identityExpiry = decodeIdentityExpiryHeader(request.headers.get("x-lunora-identity-exp"));

        return this.handleLiveSocketControl({
            action: "reauth",
            ...(request.headers.get("x-lunora-admin-reauth") === "1" ? { adminReauth: true as const } : {}),
            callerId: decodeUserIdHeader(request.headers.get("x-lunora-userid")) ?? "",
            connectionId: body.connectionId,
            ...(identity === undefined ? {} : { identity }),
            ...(identityExpiry === undefined ? {} : { identityExpiry }),
            key: "",
            subscriptionId: "",
        });
    }

    /**
     * Re-authenticate a socket that was admitted as admin. The admin credential it was admitted with must still hold
     * (the shard's own binding check, as on every admin read, so a rotated token fails here) and the worker must have
     * verified an admin credential on this very request. Failing either closes the socket: a user identity riding
     * beside it is not enough to keep the socket, since the user may be the one that was revoked. A user who is gone
     * or changed closes it too, so it reconnects holding only what the admin credential grants; one that is unchanged
     * is re-authenticated as any user socket.
     */
    private async reauthenticateAdminSocket(ws: ShardSocketLike, call: LiveSocketControlCall): Promise<Response> {
        const attachment = this.readAttachment(ws);

        if (call.adminReauth !== true || !(await this.attachmentAdminAuthorized(attachment))) {
            this.dropLapsedSocket(ws, IDENTITY_STALE_CLOSE_CODE, "identity_stale");

            return jsonResponse({ error: { code: "IDENTITY_STALE", message: "the admin credential no longer holds; reconnect" } }, 409);
        }

        if (attachment.userId === undefined) {
            return jsonResponse({ ok: true });
        }

        if ((attachment.userId ?? "") !== call.callerId || credentialClaimsKey(attachment.identity) !== credentialClaimsKey(call.identity)) {
            this.dropLapsedSocket(ws, IDENTITY_STALE_CLOSE_CODE, IDENTITY_CHANGED_CLOSE_REASON);

            return jsonResponse({ error: { code: "IDENTITY_CHANGED", message: "the user on this admin socket changed; reconnect" } }, 409);
        }

        return this.reauthenticateSocket(ws, call);
    }

    /**
     * Move a socket's credential expiry to the refreshed one and restart its
     * revalidation window, keeping its subscriptions and memos. Refused — and the
     * socket left to lapse at its old expiry or window — when the credential is
     * anonymous, already expired, or older than the one the socket holds (a replay).
     * Different claims close the socket at once with `4005`: the caller's identity
     * has changed (a role, an `orgId`), so the socket must not deliver another
     * moment under the old one. The client reconnects and re-seeds under the new one.
     */
    private reauthenticateSocket(ws: ShardSocketLike, call: LiveSocketControlCall): Response {
        const attachment = this.readAttachment(ws);
        const { identity, identityExpiry } = call;

        // A socket already past its window is closed, not revived: a late re-auth must not keep what its lapse ended.
        // Only the window: a credential expiry that has passed is what this call exists to move forward.
        if (isIdentityExpired(attachment.revalidateAt)) {
            this.dropLapsedSocket(ws, IDENTITY_STALE_CLOSE_CODE, "identity_stale");

            return jsonResponse({ error: { code: "IDENTITY_STALE", message: "the socket's revalidation window passed; reconnect" } }, 409);
        }

        if (call.callerId === "") {
            return jsonResponse({ error: { code: "UNAUTHENTICATED", message: "an anonymous socket has no credential to refresh" } }, 401);
        }

        if (isIdentityExpired(identityExpiry)) {
            return jsonResponse({ error: { code: "TOKEN_EXPIRED", message: "authentication token expired" } }, 401);
        }

        if (credentialClaimsKey(attachment.identity) !== credentialClaimsKey(identity)) {
            this.dropLapsedSocket(ws, IDENTITY_STALE_CLOSE_CODE, IDENTITY_CHANGED_CLOSE_REASON);

            return jsonResponse({ error: { code: "IDENTITY_CHANGED", message: "the credential's claims differ from the socket's; reconnect" } }, 409);
        }

        // A credential without an expiry (a cookie session, say) cannot lift the one the socket holds: the socket
        // would outlive both its bearer and the session.
        if (attachment.expiresAt !== undefined && (identityExpiry === undefined || identityExpiry < attachment.expiresAt)) {
            return jsonResponse({ error: { code: "STALE_CREDENTIAL", message: "the socket already holds a later credential" } }, 409);
        }

        const next: SocketAttachment = { ...attachment };

        if (identityExpiry === undefined) {
            delete next.expiresAt;
        } else {
            next.expiresAt = identityExpiry;
        }

        if (identity === undefined) {
            delete next.identity;
        } else {
            next.identity = identity;
        }

        if (attachment.revalidateAt !== undefined) {
            next.revalidateAt = Date.now() + SOCKET_REVALIDATE_MS;
        }

        try {
            this.writeAttachment(ws, next);
        } catch {
            return jsonResponse({ error: { code: "SUBSCRIPTION_PERSIST_FAILED", message: "the socket attachment could not be updated; reconnect" } }, 409);
        }

        return jsonResponse({ ok: true });
    }

    private async routeNonRpc(url: URL, request: Request): Promise<Response | undefined> {
        if (url.pathname === "/_lunora/relay" && request.method === "POST") {
            // The relay tier is inert on an unnamed (single-DO) DO — nothing forwards
            // control frames there, so a 404 is the honest answer.
            return this.relay ? await this.relay.handleControl(request) : new Response("relay tier inactive", { status: 404 });
        }

        // The replica follow channel: a replica pulls its owner's changelog (or
        // takes a bootstrap snapshot) here. Authenticated by the same
        // `LUNORA_RELAY_SECRET` HMAC as the relay channel, and refused by a DO
        // that is itself a replica.
        if (url.pathname === "/_lunora/replica" && request.method === "POST") {
            return handleReplicaControl(this.replicaOwnerHost, request);
        }

        // Promotion probe (plan 075 Phase 2): the runtime asks the owner how many
        // relays to spread new connections across before a WS upgrade. Internal —
        // reachable only via the runtime's worker-side forward, returns just a count.
        if (url.pathname === "/_lunora/route" && request.method === "GET") {
            return jsonResponse({ relayCount: this.relay?.relayCount() ?? 0 });
        }

        // Batch dispatch (plan 088): each entry replays through the single-call
        // `/rpc` path (see `handleBatchRpc`), so idempotency + watermark ordering
        // are preserved without duplicating the dispatch core.
        if (url.pathname === "/rpc-batch" && request.method === "POST") {
            return this.handleBatchRpc(request);
        }

        // `Upgrade` is a case-insensitive token (RFC 9110 §7.8), matching the worker's own check.
        if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
            return this.handleWebSocketUpgrade(request);
        }

        // Live topic streams: an SSE connection the runtime forwards here, and
        // the control channel (subscribe / unsubscribe / publish) scoped to one
        // connection id. Reachable only through the runtime's shard forward — a
        // DO is never directly addressable — so the endpoints trust their caller
        // for *authorization*: the `defineLiveStream` primitive runs the app's
        // `onSubscribe` in the worker before it forwards. This side owns the
        // subscriber registry and the fan-out, not the policy.
        const live = await this.routeLive(url, request);

        if (live !== undefined) {
            return live;
        }

        return undefined;
    }

    private async handleWebSocketUpgrade(request: Request): Promise<Response> {
        // A replica has no live pipeline: its rows advance only when a READ
        // happens to trigger a catch-up, so a subscription served from here
        // would be a live query that mostly is not. Nothing routes an upgrade to
        // a replica name — only a hand-written `?shard=` can reach this — and it
        // is refused for the same reason the dispatch gate refuses writes.
        if (this.replica !== undefined) {
            return new Response("replica does not serve subscriptions", { status: 421 });
        }

        // A `defineWebSocket` route is an upgrade at a declared custom path; the
        // ordinary subscription socket upgrades at the reserved `/_lunora/ws`
        // path and resolves to no route. The route carries the registered
        // function path the shard dispatches `onOpen`/`onMessage`/`onClose`
        // through, and whether a verified session is required.
        const url = new URL(request.url);
        const route = this.socketRoute(url.pathname);

        // One verdict for the whole upgrade. A ticket that lapses between two reads would pass the
        // route gate and then be stamped unauthenticated. A socket the upgrade cannot authenticate
        // waits for `connect.token`, except a route socket, which has no `connect` frame and is refused here.
        const authenticated = await this.isUpgradeAuthenticated(request);

        if (!this.isUpgradeAllowed(request, route !== undefined, authenticated)) {
            return new Response("Forbidden", { status: 403 });
        }

        // Capture the verified identity the runtime forwarded on the upgrade
        // (`resolveIdentity` wired into the WS upgrade) and mint a stable
        // per-socket id. Both are stashed on the attachment so they survive
        // hibernation and can be replayed to the connection-lifecycle hooks at
        // connect/close — including `webSocketClose`, when the socket carries no
        // request of its own.
        const userId = decodeUserIdHeader(request.headers.get("x-lunora-userid"));
        const identity = parseIdentityHeader(request.headers.get("x-lunora-identity"));
        const expiresAt = decodeIdentityExpiryHeader(request.headers.get("x-lunora-identity-exp"));
        // The subscriber's IP, forwarded on the upgrade exactly as it is on
        // `/rpc`. Captured HERE and nowhere else: the upgrade is the only request
        // this socket ever makes, and every read it later drives is deferred, so
        // the shared per-request field is either empty (a `subscribe` frame
        // carries no request) or belongs to a concurrent writer. An IP is tens of
        // bytes against the attachment's 16 KiB ceiling.
        const ip = request.headers.get("x-lunora-client-ip") ?? undefined;

        const routeRefusal = route === undefined ? undefined : this.refuseRouteUpgrade(route, userId, expiresAt);

        if (routeRefusal !== undefined) {
            return routeRefusal;
        }

        // Resolve the admin flag BEFORE accepting the socket: the (async)
        // sub-token HMAC verify must not sit between `acceptWebSocket` and the
        // attachment stamp, or an early frame could race an unstamped socket.
        const admin = await this.isAdminSocket(request);

        const acceptedAt = Date.now();

        if (!this.admitPendingSocket(acceptedAt, authenticated)) {
            return new Response("Service Unavailable", { status: 503 });
        }

        // The pair and the 101 come from the socket host: Cloudflare's `WebSocketPair` and response, or a host without them.
        const { client, server } = this.socketHost.newPair();

        // Fingerprint of the token that authorized this socket, so a later
        // rotation of `LUNORA_ADMIN_TOKEN` revokes it rather than leaving a
        // socket whose one-shot upgrade check can never be re-run. Only for an
        // admin socket: an ordinary one has nothing to revoke, and the
        // attachment is a scarce 16 KiB budget.
        const adminBinding = admin ? await this.currentAdminBinding() : undefined;

        // A route socket records the URL path it upgraded on so a hibernated
        // socket that wakes on a frame still resolves its handler, and joins the
        // route's reserved whisper topic so `socket.broadcast` fans out over the
        // existing local fan-out + cross-DO relay. Both are set only for a route
        // socket; the ordinary subscription socket keeps its attachment as-is.
        const routeTopic = route === undefined ? undefined : `${SOCKET_TOPIC_PREFIX}${route.functionPath}`;

        // Stamp admin authorization onto the socket at upgrade so later
        // `__lunora_admin__:*` subscribe envelopes (which carry no credential of
        // their own) can be gated without re-verifying a presented token per
        // message — `attachmentAdminAuthorized` compares the fingerprint above
        // instead, so the flag is re-checked but the credential is not replayed.
        //
        // Accepted through `SocketHost`, not `state.acceptWebSocket` directly, so
        // the socket carries the host's accept-time id tag. That tag is what makes
        // `SocketHost.idFor` durable across hibernation and what lets `handleFor`
        // answer in O(1) after a wake instead of scanning the socket set —
        // accepting behind the host's back would leave both to fall back.
        //
        // Accept and stamp are one call for the same reason they were adjacent
        // before: the runtime only tracks attachments for sockets it has accepted,
        // and no frame can arrive against an unstamped socket in between.
        // Named for the relay that holds it, so a re-auth can go straight there; see `holderConnectionId`.
        const connectionId = holderConnectionId(crypto.randomUUID(), parseRelayName(this.runner.shardKey ?? "")?.relayIndex);
        const accepted = this.socketHost.accept(server, {
            admin,
            connectionId,
            subs: {},
            ...pendingAttachment(authenticated, acceptedAt),
            ...(adminBinding === undefined ? {} : { adminBinding }),
            ...(expiresAt === undefined ? {} : { expiresAt }),
            ...(identity === undefined ? {} : { identity }),
            ...(ip === undefined ? {} : { ip }),
            ...revalidationStamp(route, userId, acceptedAt),
            ...(route === undefined ? {} : { socketFunction: route.functionPath, socketPath: url.pathname }),
            ...(routeTopic === undefined ? {} : { whispers: [routeTopic] }),
            ...(userId === undefined ? {} : { userId }),
        } satisfies SocketAttachment);

        this.liveSocketsByConnection.set(connectionId, accepted);

        // Fire the route's `onOpen` under the socket's verified identity, exactly as `onConnect` fires for the
        // subscription socket. Not awaited: a slow or stuck handler must not hold the handshake, and the per-socket
        // chain in `dispatchSocketEvent` still runs it before any frame the socket sends. A throwing handler is
        // logged and swallowed there. Handed to the host's `waitUntil`, so an eviction cannot cut the handler's mutation off.
        if (route !== undefined) {
            // Created before the hand-off: `waitUntil?.(…)` would skip evaluating its argument on a host without one.
            const opened = this.dispatchSocketEvent(accepted, { functionPath: route.functionPath, path: url.pathname }, "open").catch(() => undefined);

            this.shardHost.waitUntil?.(opened);
            // A route socket joins its reserved topic here and sends no `connect` frame, so on a relay this is where
            // the relay announces itself. Without it the owner never forwards route broadcasts to this relay.
            this.relay?.announce().catch(() => undefined);
        }

        return this.socketHost.upgradeResponse(client);
    }

    /**
     * A route upgrade refused before anything it would run is registered. A route that requires a verified session
     * refuses an anonymous caller with a plain 401 (the default route allows anonymous sockets, like every other
     * surface). A credential that had already lapsed (an expired-but-genuine JWT forwarded to signal a refresh) would
     * otherwise run the route's `onOpen` as its user, since that fires straight from the upgrade, before any frame the
     * per-frame expiry check sees. A browser cannot read a failed handshake's status, so that socket is accepted and
     * closed at once with the `TOKEN_EXPIRED` / 4001 every other expired socket gets, which is what makes the client
     * refresh its token.
     */
    private refuseRouteUpgrade(route: { auth: boolean }, userId: string | undefined, expiresAt: number | undefined): Response | undefined {
        if (route.auth && userId === undefined) {
            return new Response("Unauthorized", { status: 401 });
        }

        if (userId === undefined || !isIdentityExpired(expiresAt)) {
            return undefined;
        }

        const { client, server } = this.socketHost.newPair();

        dropExpiredCredentialSocket(this.socketHost.accept(server, { ...(expiresAt === undefined ? {} : { expiresAt }), subs: {} } satisfies SocketAttachment));

        return this.socketHost.upgradeResponse(client);
    }

    /**
     * Drop `ws` when it may no longer receive: its credential lapsed (`TOKEN_EXPIRED` / `4001`, through the
     * helper `@lunora/agent`'s voice DO shares) or its identity went unrevalidated past its window (`4005`, see
     * `SocketAttachment.revalidateAt`).
     * @returns whether the socket was dropped
     */
    private dropIfLapsed(ws: ShardSocketLike, attachment: SocketAttachment = this.readAttachment(ws), now: number = Date.now()): boolean {
        const { expiresAt, revalidateAt } = attachment;

        // No expiry, no window, no user to give one: nothing here can lapse (an anonymous socket, a user-less admin socket).
        if (expiresAt === undefined && revalidateAt === undefined && attachment.userId === undefined) {
            return false;
        }

        // `now` is read once by a fan-out for all its sockets; the comparison is `isIdentityExpired`'s.
        if (typeof expiresAt === "number" && now >= expiresAt) {
            this.dropLapsedSocket(ws, 4001, "token_expired");

            return true;
        }

        if (typeof revalidateAt === "number" && now >= revalidateAt) {
            this.dropLapsedSocket(ws, IDENTITY_STALE_CLOSE_CODE, "identity_stale");

            return true;
        }

        // A hibernated socket accepted before the window existed carries a user and no deadline, and would keep
        // that identity until it happened to reconnect. It gets one window from the first time it is seen.
        if (
            attachment.revalidateAt === undefined &&
            attachment.userId !== undefined &&
            attachment.socketPath === undefined &&
            attachment.socketFunction === undefined
        ) {
            // Mutated in place too: a caller that writes its own copy back must not erase the deadline, which
            // the next call would then grant afresh.
            Object.assign(attachment, revalidationStamp(undefined, attachment.userId, now));

            try {
                this.writeAttachment(ws, attachment);
            } catch {
                // A deadline that cannot be stored would be granted afresh on every check: fail closed instead.
                this.dropLapsedSocket(ws, IDENTITY_STALE_CLOSE_CODE, "identity_stale");

                return true;
            }
        }

        return false;
    }

    /**
     * Whether a cursor read under the claims fingerprinted `presented` may be resumed from on this socket: only when
     * that is the fingerprint of the socket's claims now. A missing fingerprint (an older client) is a mismatch,
     * so the default is the cold seed.
     */
    private resumesUnderCurrentClaims(ws: ShardSocketLike, presented: string | undefined, name: string | undefined): boolean {
        const { identity, userId } = this.readAttachment(ws);

        // The address is not in the fingerprint, since a reconnect from a new network would then always seed cold. A
        // function seen reading `ctx.ip` is the exception: its rows may belong to the address the cursor was read at.
        return presented !== undefined && presented === claimsFingerprint(userId, identity) && (name === undefined || !this.ipKeyedFunctionPaths.has(name));
    }

    private dropLapsedSocket(ws: ShardSocketLike, code: number, reason: string): void {
        // The close this drop starts is not delivered back to `webSocketClose` (the runtime dispatches that event
        // for a peer's close, not a server-initiated one), so the whole teardown runs here instead: the route's
        // `onClose` or the connection's `onDisconnect`, the room leaves, the per-socket memos and the durable
        // shape-poke rows. Started before the close, so it reads the attachment first. `webSocketClose` runs at most
        // once per socket, so a runtime that does deliver a close finds nothing left to repeat.
        const teardown = this.webSocketClose(ws as unknown as WebSocket, code, reason, true).catch((error: unknown) => {
            // eslint-disable-next-line no-console -- server-side diagnostic: the socket is already closed, so there is nothing to propagate a teardown failure to
            console.error("[@lunora/do] lapsed-socket teardown failed:", error);
        });

        this.shardHost.waitUntil?.(teardown);

        if (code === 4001) {
            dropExpiredCredentialSocket(ws);

            return;
        }

        try {
            ws.close?.(code, reason);
        } catch {
            /* socket already gone */
        }
    }

    /**
     * The route a route socket was accepted on, when its registration still serves that path under the same function.
     * A socket is bound to the function that accepted it: after a deployment reassigns the path, the socket resolves
     * to nothing rather than to the replacement handler. Fails closed for a socket with no recorded function.
     */
    private routeOfSocket(attachment: SocketAttachment): undefined | { auth: boolean; functionPath: string; path: string } {
        if (attachment.socketPath === undefined) {
            return undefined;
        }

        const route = this.socketRoute(attachment.socketPath);

        if (route === undefined || route.functionPath !== attachment.socketFunction) {
            return undefined;
        }

        return { auth: route.auth, functionPath: route.functionPath, path: attachment.socketPath };
    }

    /**
     * Decide whether this socket may join (`"subscribe"`) or broadcast to
     * (`"send"`) a whisper `topic`, by running every registered `onWhisper`
     * authorizer under the socket's own verified identity.
     *
     * **No registered authorizer allows everything.** That is the historical
     * behaviour — a whisper topic's only boundary was the shard — and it is kept
     * as the default so an app that never declared one is unaffected. Declaring
     * one governs every topic on the shard; route on the topic name inside the
     * handler if some namespaces should stay open.
     *
     * **It fails closed.** Every authorizer must return a literal `true`; the
     * first that does not — or that throws — denies, and a throw is logged with
     * the authorizer's path. A broken check must not open a topic.
     *
     * **The verdict is memoised per (socket, action, topic)** in
     * {@link ShardDO.whisperVerdicts}, because the authorizer is a database query
     * and a live-cursor stream would otherwise run one per frame. The ceiling: a
     * membership revoked after the join does not evict the socket — it keeps
     * receiving until the socket closes or the DO hibernates. Whispers carry
     * transient awareness and leave no durable trace; anything that must stop the
     * instant access is revoked belongs behind a query with RLS, not on a topic.
     *
     * **Distinct pairs are capped** at
     * {@link ShardDO.MAX_WHISPER_VERDICTS_PER_SOCKET}, checked before the
     * dispatch. Past the cap the socket is refused with a `TOO_MANY_WHISPER_TOPICS`
     * error frame and the authorizer does not run — otherwise a socket naming a
     * fresh topic per frame would grow the memo and re-enter the authorizer's
     * query without bound.
     * @returns `true` when the socket may proceed
     */
    private async authorizeWhisper(ws: ShardSocketLike, topic: string, action: "send" | "subscribe"): Promise<boolean> {
        // A relay-hosted room is authorized by the owner, which holds its data; the relay
        // would otherwise run the authorizer against its own SQLite.
        if (this.relay instanceof RelayMember && this.roomHandlerPath(topic) !== undefined) {
            return true;
        }

        const paths = this.lifecycleHookPaths("whisper");

        if (paths.length === 0) {
            return true;
        }

        // A room send is authorised on every message. A verdict remembered for the socket must not
        // outlive a revocation, so the next message from a revoked member runs the authorizer again.
        if (action === "send" && this.roomHandlerPath(topic) !== undefined) {
            return this.runWhisperAuthorizers(paths, ws, topic, action);
        }

        const memoKey = `${action}:${topic}`;
        let memo = this.whisperVerdicts.get(ws);
        const cached = memo?.get(memoKey);

        if (cached !== undefined) {
            // A pending entry is this same pair's dispatch, still in flight —
            // awaiting it collapses a burst of frames naming one topic onto a
            // single authorizer run instead of one run per frame.
            return await cached;
        }

        // Cap the DISTINCT pairs before dispatching, not after memoising: the
        // authorizer is a database query, so an uncapped socket buys one query
        // per never-seen topic name as well as one memo entry. Refused pairs are
        // deliberately NOT memoised — recording them would let the refusal path
        // grow the very map it exists to bound.
        if (memo !== undefined && memo.size >= ShardDO.MAX_WHISPER_VERDICTS_PER_SOCKET) {
            // Typed and actionable, unlike an ordinary denial (which stays silent
            // so an error frame can't be used to probe topic existence). This
            // message names only the socket's own ceiling — it says nothing about
            // the topic or about what the authorizer would have answered.
            const message = `whisper authorization cap of ${String(ShardDO.MAX_WHISPER_VERDICTS_PER_SOCKET)} distinct topics reached on this socket; reconnect to reset it`;

            this.sendFrame(
                ws,
                JSON.stringify({ code: "TOO_MANY_WHISPER_TOPICS", error: { code: "TOO_MANY_WHISPER_TOPICS", message }, type: "error" }),
                "control",
            );

            return false;
        }

        if (!memo) {
            memo = new Map();
            this.whisperVerdicts.set(ws, memo);
        }

        // Reserve the pair's slot BEFORE the first await. An authorizer that does
        // any non-storage async work yields, and a Durable Object keeps delivering
        // socket frames across a non-storage yield — so without the reservation
        // every frame of a burst clears the size check above while the map is
        // still short, and the cap bounds neither the authorizer dispatches nor
        // the entries the map ends up holding. The reservation is the verdict
        // promise itself, so a burst naming ONE pair also collapses onto one run.
        const pending = this.runWhisperAuthorizers(paths, ws, topic, action);

        memo.set(memoKey, pending);

        let allowed: boolean;

        try {
            allowed = await pending;
        } catch (error: unknown) {
            // Nothing in the run path rejects today — an authorizer's failure is
            // caught there and read as a denial — but a reservation must never
            // outlive its dispatch: a rejected promise left in the map would
            // re-throw for every later frame naming this pair, and hold the slot
            // until the socket closes.
            memo.delete(memoKey);

            throw error;
        }

        memo.set(memoKey, allowed);

        return allowed;
    }

    /**
     * Run every registered `onWhisper` authorizer for one `(action, topic)` pair
     * as a sequential AND, under the socket's own verified identity.
     *
     * Split out of {@link ShardDO.authorizeWhisper} for one reason: the verdict
     * promise has to exist before the first await so it can be memoised as the
     * pair's reservation.
     */
    private async runWhisperAuthorizers(paths: ReadonlyArray<string>, ws: ShardSocketLike, topic: string, action: "send" | "subscribe"): Promise<boolean> {
        const info = this.lifecycleInfo(this.readAttachment(ws));
        const event = { ...info.event, action, topic };
        let allowed = true;

        for (const functionPath of paths) {
            const authorizerArgs = event as unknown as Record<string, unknown>;

            // Same dispatch shape as `dispatchLifecycle`: the socket's verified
            // identity replayed (so `ctx.auth` is the asking user and `ctx.db`
            // is RLS-scoped to them) under a trusted system dispatch (so the
            // internal-visibility gate lets it through). The registration is a
            // QUERY, so `handleRpc` runs it without a write span.
            //
            // eslint-disable-next-line no-await-in-loop -- sequential AND: the first denial stops the rest, and one authorizer's read may depend on the shard's single-threaded snapshot
            const verdict = await this.withSensitiveScope(functionPath, authorizerArgs, async (sensitive) => {
                try {
                    return await this.withRequestIdentity(info.userId, info.identity, info.ip, () =>
                        this.withSystemDispatch(() => this.handleRpc(functionPath, authorizerArgs, undefined, undefined, undefined, sensitive)),
                    );
                } catch (error: unknown) {
                    // Unlike a lifecycle hook — whose failure is logged and otherwise
                    // ignored — a failed authorizer is a DENIAL. There is no safe way to
                    // read "the check crashed" as permission. Written while the scope is
                    // still open, so the message masks the values the validator admitted.
                    this.logs.push({
                        functionPath,
                        level: "error",
                        message: sensitive.text(error instanceof Error ? error.message : String(error)),
                        timestamp: Date.now(),
                    });

                    return false;
                }
            });

            if (verdict !== true) {
                allowed = false;

                break;
            }
        }

        // An authorizer is registered as a query and typed with a read-only `ctx.db`, but the ctx it
        // runs on carries the shard's writer at runtime, so a handler that casts past the type can write.
        await this.flushAfterDispatch("whisper:flush");

        return allowed;
    }

    /** Retiring an unsupported room must not invoke its application mutations or broadcasts. */
    private rejectRetainedRooms(socket?: ShardSocketLike): number {
        if (!this.deliveryAuthorization || !this.retainedRoomsNeedCleanup) {
            return 0;
        }
        const sockets = new Set<ShardSocketLike>(this.runner.sockets());
        if (socket !== undefined) {
            sockets.add(socket);
        }
        let remaining = 0;
        for (const ws of sockets) {
            for (const topic of this.readAttachment(ws).whispers ?? []) {
                const message = DELIVERY_MODE_UNSUPPORTED;
                this.sendFrame(ws, JSON.stringify({ type: "error", code: "NOT_IMPLEMENTED", error: { code: "NOT_IMPLEMENTED", message }, topic }), "control");
                if (this.setWhisperMembership(ws, topic, false)) {
                    this.whisperVerdicts.get(ws)?.delete(`subscribe:${topic}`);
                    this.whisperVerdicts.get(ws)?.delete(`send:${topic}`);
                }
            }
            remaining += this.readAttachment(ws).whispers?.length ?? 0;
        }
        this.retainedRoomsNeedCleanup = remaining > 0;
        return remaining;
    }

    /**
     * Join (`join = true`) or leave a whisper `topic` on this socket. Membership rides
     * the hibernation attachment, bounded by
     * {@link ShardDO.MAX_WHISPER_TOPICS_PER_SOCKET}. Best-effort and silent:
     * whispering is never acked, and an over-cap join or a serialize failure is
     * simply dropped (the join just doesn't take).
     */
    private setWhisperMembership(ws: ShardSocketLike, topic: string, join: boolean): boolean {
        const attachment = this.readAttachmentCopy(ws);
        const topics = attachment.whispers ?? [];
        const has = topics.includes(topic);

        if (join) {
            if (has || topics.length >= ShardDO.MAX_WHISPER_TOPICS_PER_SOCKET) {
                return false;
            }

            attachment.whispers = [...topics, topic];
        } else {
            if (!has) {
                return false;
            }

            const next = topics.filter((entry) => entry !== topic);

            if (next.length === 0) {
                delete attachment.whispers;
            } else {
                attachment.whispers = next;
            }
        }

        try {
            this.writeAttachment(ws, attachment);
        } catch {
            /* over-large attachment — the membership change didn't persist, so report no change */
            return false;
        }

        const epochs = this.membershipEpochs.get(ws) ?? new Map<string, number>();

        epochs.set(topic, this.membershipEpoch(ws, topic) + 1);
        this.membershipEpochs.set(ws, epochs);

        return true;
    }

    /** Whether `ws` currently holds membership of `topic` (the join recorded on its attachment). */
    private isWhisperMember(ws: ShardSocketLike, topic: string): boolean {
        return (this.readAttachment(ws).whispers ?? []).includes(topic);
    }

    /**
     * Token-bucket admission for a sender's whisper. Refills lazily from elapsed
     * wall-clock at {@link ShardDO.WHISPER_RATE_PER_SEC}/s up to a burst of
     * {@link ShardDO.WHISPER_RATE_BURST}; returns `false` (drop the whisper) when
     * the bucket is empty. Per-socket, in-memory — a hibernation resets it to a
     * full burst, which is the safe direction (never under-counts into a denial).
     */
    private allowWhisper(ws: ShardSocketLike): boolean {
        return takeToken(ws, this.whisperBuckets, ShardDO.WHISPER_RATE_BURST, ShardDO.WHISPER_RATE_PER_SEC);
    }

    /**
     * Admission for a room join. Its own bucket, so a socket that has spent its
     * message budget can still join; a join is not refused by the traffic before it.
     */
    private allowRoomJoin(ws: ShardSocketLike): boolean {
        return takeToken(ws, this.roomJoinBuckets, ShardDO.WHISPER_RATE_BURST, ShardDO.WHISPER_RATE_PER_SEC);
    }

    /** Whether a client's wire-encoded payload is within the whisper size cap, in UTF-8 bytes. */
    // eslint-disable-next-line class-methods-use-this -- reads the class-level cap; kept beside the whisper limits it enforces
    private fitsWhisperCap(data: unknown): boolean {
        // eslint-disable-next-line unicorn/no-null -- an omitted body is delivered as an explicit JSON `null`, as a whisper is
        const json = JSON.stringify(data ?? null);

        return new TextEncoder().encode(json).byteLength <= ShardDO.MAX_WHISPER_BYTES;
    }

    /**
     * How many membership changes (joins and leaves) this socket has made on `topic`.
     * A failed join rolls back only if no later change has happened, so it cannot
     * erase a rejoin that followed it.
     */
    private membershipEpoch(ws: ShardSocketLike, topic: string): number {
        return this.membershipEpochs.get(ws)?.get(topic) ?? 0;
    }

    /**
     * Fan an ephemeral whisper out to every OTHER socket on this shard that
     * joined `topic`. No SQLite write, no CDC entry, no query re-run — the
     * payload is relayed verbatim, so it never touches durable state (the
     * AnyCable "whisper" primitive: typing indicators, live cursors). The sender
     * is excluded; an over-limit or over-rate whisper is dropped.
     *
     * Authorization happened before this point, in
     * {@link ShardDO.authorizeWhisper}: with no `onWhisper` authorizer declared a
     * topic's only boundary is the shard (the AnyCable model — any socket here can
     * join and inject on any topic name), and with one declared, both the join and
     * this send were checked under the socket's verified identity. `from` is
     * unforgeable either way.
     */
    private async broadcastWhisper(sender: ShardSocketLike, topic: string, data: unknown): Promise<void> {
        if (this.deliveryAuthorization) {
            this.rejectRetainedRooms();
            return;
        }
        // Rate-limit first — cheapest rejection, and it bounds the O(connections)
        // fan-out cost a tight whisper loop would otherwise impose.
        if (!this.allowWhisper(sender)) {
            return;
        }

        // The client already wire-encoded `data` before sending, and the receiving
        // client `decodeWire`s it — so relay the encoded value verbatim rather than
        // re-encoding it (a second `encodeWire` pass would double-tag it). An older
        // client that sent raw JSON-safe data is unaffected: `encodeWire` was
        // identity for that data, so the passthrough form is byte-identical.
        // eslint-disable-next-line unicorn/no-null -- JSON payload: an undefined whisper body serializes to null so the frame carries an explicit value
        const dataJson = JSON.stringify(data ?? null);

        if (dataJson.length > ShardDO.MAX_WHISPER_BYTES) {
            return;
        }

        // Surface the sender's verified userId so receivers can attribute the
        // whisper (omitted for an anonymous socket). Unforgeable — it comes off
        // the sender's own attachment, stamped at upgrade.
        const from = this.readAttachment(sender).userId;
        const fromSuffix = from === undefined ? "" : `,"from":${JSON.stringify(from)}`;
        const frame = `{"type":"whisper","topic":${JSON.stringify(topic)},"data":${dataJson}${fromSuffix}}`;

        // Deliver to THIS DO's sockets (excluding the sender), then — when the shard
        // is promoted (plan 075 Phase 2) — forward the opaque frame through the relay
        // hub so it reaches the sockets on every other DO serving the shard.
        this.deliverWhisperLocal(topic, frame, sender);
        await this.relay?.forwardWhisper(topic, frame);
    }

    /**
     * Whether a socket still belongs to a route topic. The socket must have upgraded on a path that
     * resolves today to the route the topic names, and a route that requires auth needs a verified user.
     * Other topics are unaffected.
     */
    private socketMayReceiveRouteTopic(attachment: Pick<SocketAttachment, "socketPath" | "userId">, topic: string): boolean {
        if (!topic.startsWith(SOCKET_TOPIC_PREFIX)) {
            return true;
        }

        if (attachment.socketPath === undefined) {
            return false;
        }

        const route = this.socketRoute(attachment.socketPath);

        if (route === undefined || `${SOCKET_TOPIC_PREFIX}${route.functionPath}` !== topic) {
            return false;
        }

        return !route.auth || attachment.userId !== undefined;
    }

    /**
     * Deliver an already-serialized whisper `frame` to every local socket joined to
     * `topic`, excluding `exclude` (the sender, or `undefined` for a frame the relay
     * hub forwarded in — its sender lives on another DO). Records the fan-out pass
     * for `getFanoutMetrics` (plan 075 Phase 1). Pure delivery — no SQLite, no CDC.
     * @returns the number of sockets the frame was sent to
     */
    private deliverWhisperLocal(topic: string, frame: string, exclude: undefined | ShardSocketLike): number {
        if (this.deliveryAuthorization) {
            this.rejectRetainedRooms();
            return 0;
        }
        let scanned = 0;
        let delivered = 0;
        // Only a route topic needs the per-socket route re-check; decided once, so an ordinary whisper adds no call per member.
        const routeTopic = topic.startsWith(SOCKET_TOPIC_PREFIX);

        // One clock read for the whole fan-out, shared by every socket's lapse check.
        const now = Date.now();
        for (const ws of this.runner.sockets()) {
            scanned += 1;

            if (ws === exclude) {
                continue;
            }

            const attachment = this.readAttachment(ws);

            if (attachment.whispers?.includes(topic) !== true) {
                continue;
            }

            // A route topic's membership outlives the deployment that granted it. Re-check the socket's
            // route against the current one, so a route that now requires auth stops feeding an anonymous socket.
            if (routeTopic && !this.socketMayReceiveRouteTopic(attachment, topic)) {
                continue;
            }

            // A join still settling delivers nothing: the member sees room traffic only once it committed.
            if ((this.pendingRoomJoins.get(ws)?.get(topic) ?? 0) > 0) {
                continue;
            }

            // Enforce token-expiry on THIS outbound path too. It is not
            // redundant with the other four checks — on the canonical whisper
            // workload (presence, cursors, typing indicators) none of them ever
            // runs: `broadcastWhisper` does no SQLite write, so there is no
            // refresh flush, no shape poke and no global poll, and a passive
            // receiver sends no inbound frame for `handleWebSocketMessage` to
            // check. Without this a lapsed socket keeps receiving every whisper
            // on its joined topics — including the sender's `from` userId — for
            // the rest of its life.
            if (this.dropIfLapsed(ws, attachment, now)) {
                continue;
            }

            // Best-effort fan-out; a closed socket is simply skipped.
            if (this.sendFrame(ws, frame)) {
                delivered += 1;
            }
        }

        this.fanout.whisper = recordFanoutPass(this.fanout.whisper, scanned, delivered, 0);

        return delivered;
    }

    /**
     * Decode one inbound frame from a `defineWebSocket` route socket and dispatch
     * the route's `onMessage`. The frame is the route's wire-encoded message
     * (mirroring a whisper's `data`), so it is `decodeWire`d back to real values
     * (`bigint`/`Date`/bytes) before the handler sees it. A frame that is not
     * valid JSON, or whose path no longer resolves to a route, is dropped — a
     * malformed frame must not take the socket down.
     */
    private async handleSocketRouteFrame(ws: ShardSocketLike, attachment: SocketAttachment, text: string): Promise<void> {
        const route = this.routeOfSocket(attachment);

        if (route === undefined) {
            return;
        }

        // A route that requires a session can be declared over a socket that opened before it did, so the upgrade check
        // alone is not enough: an anonymous socket is refused every frame, as `socketMayReceiveRouteTopic` refuses it
        // every broadcast.
        if (route.auth && attachment.userId === undefined) {
            return;
        }

        // A route's handler runs a mutation per frame, so it takes the whisper
        // admission a room message does: an unthrottled sender would otherwise
        // starve every other socket on the shard.
        if (!this.allowWhisper(ws)) {
            return;
        }

        let raw: unknown;

        try {
            raw = JSON.parse(text);
        } catch (error) {
            // Dropped, but recorded: a client sending malformed frames is otherwise invisible.
            this.logs.push({
                functionPath: route.functionPath,
                level: "error",
                message: `socket frame dropped: invalid JSON (${error instanceof Error ? error.message : String(error)})`,
                timestamp: Date.now(),
            });

            return;
        }

        await this.dispatchSocketEvent(ws, { functionPath: route.functionPath, path: route.path }, "message", raw);
    }

    /**
     * Fire a closing socket's own hooks. A `defineWebSocket` route socket fires its route's `onClose`;
     * the shared-socket `onDisconnect` hooks are a different surface and do not run for it. An ordinary
     * socket that went through the lifecycle-aware upgrade keeps the disconnect dispatch.
     */
    private async dispatchCloseHooks(ws: ShardSocketLike, attachment: SocketAttachment): Promise<void> {
        if (attachment.socketPath !== undefined) {
            const route = this.routeOfSocket(attachment);

            if (route !== undefined && !this.routeCloseSent.has(ws)) {
                this.routeCloseSent.add(ws);
                await this.dispatchSocketEvent(ws, { functionPath: route.functionPath, path: route.path }, "close");
            }
        } else if (attachment.connectionId !== undefined && attachment.authenticated !== false) {
            // A socket refused at the credential gate never ran `onConnect`, so there is nothing to disconnect from.
            await this.dispatchLifecycle("disconnect", this.lifecycleInfo(attachment));
        }
    }

    /**
     * Dispatch a `defineWebSocket` lifecycle moment — `open` right after the
     * upgrade is accepted, `message` for each inbound frame, `close` when the
     * socket drops.
     *
     * The registration is an internal mutation, dispatched through `handleRpc`
     * under the socket's verified identity + a trusted system dispatch — exactly
     * as `dispatchRoomEvent` and `dispatchLifecycle` do — so `ctx.auth` is the
     * connecting user and `ctx.db` is RLS-scoped to them. The `socket` handle's
     * `send`/`broadcast` close over this DO's socket + the route's reserved
     * whisper topic, so a handler can reach the one socket or the whole channel
     * without a per-connection registry.
     *
     * A handler that throws is logged and swallowed: a broken route handler must
     * not take the socket (or the shard) down, mirroring the lifecycle-hook and
     * room contracts.
     */
    private dispatchSocketEvent(
        ws: ShardSocketLike,
        route: { functionPath: string; path: string },
        kind: "close" | "message" | "open",
        message?: unknown,
    ): Promise<void> {
        // With delivery authorization on, a route runs no mutation: its upgrade is refused, and a route socket that
        // predates the mode is dropped here. That includes its close, which would otherwise run the route's `onClose`
        // mutation; a close is only kept for the ordinary case below.
        if (this.deliveryAuthorization) {
            return Promise.resolve();
        }

        // A slow route handler must not let one socket queue frames without bound: past the cap a
        // frame is refused. An open or a close is always queued, so the handler sees the lifecycle.
        const queued = this.queuedSocketEvents.get(ws) ?? 0;

        if (kind === "message" && queued >= ShardDO.MAX_QUEUED_SOCKET_EVENTS) {
            this.logs.push({
                functionPath: route.functionPath,
                level: "error",
                message: "socket frame refused: this socket already has the maximum number of frames queued",
                timestamp: Date.now(),
            });

            return Promise.resolve();
        }

        this.queuedSocketEvents.set(ws, queued + 1);

        // The identity is read now, while the socket still carries it: a queued event runs after the close that
        // may clear the attachment, and must not see a cleared identity.
        const info = this.lifecycleInfo(this.readAttachment(ws));

        // Queued on the same per-socket chain as room events (see `roomChains`): a frame
        // waits for the one before it, and a close never overtakes a message still running.
        const previous = this.roomChains.get(ws) ?? Promise.resolve();
        const run = previous.then(() => this.runSocketEvent(ws, route, kind, info, message));
        const settled = (): void => {
            this.queuedSocketEvents.set(ws, (this.queuedSocketEvents.get(ws) ?? 1) - 1);
        };

        this.roomChains.set(
            ws,
            run.finally(settled).then(
                () => undefined,
                () => undefined,
            ),
        );

        return run;
    }

    /** Run one route event now. See {@link dispatchSocketEvent}, which queues it. */
    private async runSocketEvent(
        ws: ShardSocketLike,
        route: { functionPath: string; path: string },
        kind: "close" | "message" | "open",
        info: LifecycleDispatchInfo,
        message?: unknown,
    ): Promise<void> {
        const topic = `${SOCKET_TOPIC_PREFIX}${route.functionPath}`;
        // `send` and `broadcast` only queue: frames go out after the handler's
        // mutation has committed, so no client sees a write that was rolled back.
        const pending: (() => void)[] = [];
        const socket = {
            broadcast: (payload: unknown): void => {
                // Encoded at the call: the frame carries the payload as it was then, and a value the wire encoder
                // refuses throws here, inside the handler, rather than after it commits.
                const frame = socketFrame(topic, payload);

                pending.push(() => {
                    this.broadcastSocketMessage(topic, frame);
                });
            },
            connectionId: info.event.connectionId,
            path: route.path,
            send: (payload: unknown): void => {
                const frame = socketFrame(topic, payload);

                pending.push(() => {
                    trySendFrame(ws, frame);
                });
            },
            shardKey: info.event.shardKey,
            userId: info.event.userId,
        };

        // Declared out here so the `catch` scrubs with it and the `finally` releases it.
        let sensitive: SensitiveScope | undefined;

        try {
            // The inbound frame is wire-encoded; decoding it here keeps a malformed
            // payload inside the logged dispatch instead of throwing out of the socket handler.
            const args = { kind, socket, ...(kind === "message" ? { message: decodeWire(message) } : {}) };

            sensitive = this.openSensitiveScope(route.functionPath, args);

            const scope = sensitive;

            await this.withRequestIdentity(info.userId, info.identity, info.ip, () =>
                this.withSystemDispatch(() => this.handleRpc(route.functionPath, args, undefined, undefined, undefined, scope)),
            );
        } catch (error: unknown) {
            // A failure after the handler's writes committed (a deferred step that would not run) leaves those
            // writes durable, so the frames announcing them are still owed, as for a room. Only a failure before
            // the commit drops them.
            if (!this.absorbCommittedFailure(route.functionPath, error, sensitive)) {
                const thrownText = error instanceof Error ? error.message : String(error);

                this.logs.push({
                    functionPath: route.functionPath,
                    level: "error",
                    // A handler's own message can quote a `v.sensitive` argument it rejected.
                    message: sensitive?.text(thrownText) ?? thrownText,
                    timestamp: Date.now(),
                });
                sensitive?.clear();
                await this.flushAfterDispatch(`socket:${route.functionPath}:flush`);

                return;
            }
        } finally {
            sensitive?.clear();
        }

        // The mutation has committed, so every queued frame is still owed. One that cannot
        // be sent (over the cap) is logged on its own rather than dropping the frames after it.
        for (const emit of pending) {
            try {
                emit();
            } catch (error: unknown) {
                this.logs.push({
                    functionPath: route.functionPath,
                    level: "error",
                    message: error instanceof Error ? error.message : String(error),
                    timestamp: Date.now(),
                });
            }
        }

        await this.flushAfterDispatch(`socket:${route.functionPath}:flush`);
    }

    /**
     * Fan a route handler's `socket.broadcast(message)` out to EVERY socket on
     * the route — the sender included, since the server handler's payload is
     * authoritative. Reuses {@link ShardDO.deliverWhisperLocal} for local fan-out
     * (route sockets joined the reserved topic at upgrade) and the relay hub for
     * the cross-DO hop, so a broadcast reaches the route's sockets on every DO
     * serving the shard exactly like a room broadcast. Fire-and-forget:
     * `broadcast` is a synchronous callback.
     */
    private broadcastSocketMessage(topic: string, frame: string): void {
        // The same cap a room broadcast carries, measured in UTF-8 bytes (`.length` counts
        // UTF-16 units, so multibyte text would slip past it). Thrown so the dispatch logs
        // it against the route instead of fanning out an unbounded frame.
        const { byteLength } = new TextEncoder().encode(frame);

        if (byteLength > ShardDO.MAX_WHISPER_BYTES) {
            throw new LunoraError(
                "PAYLOAD_TOO_LARGE",
                `route broadcast is ${String(byteLength)} bytes, over the ${String(ShardDO.MAX_WHISPER_BYTES)}-byte limit`,
            );
        }

        this.deliverWhisperLocal(topic, frame, undefined);

        const { relay } = this;

        if (relay) {
            relay.forwardWhisper(topic, frame).catch((error: unknown) => {
                // eslint-disable-next-line no-console -- server-side diagnostic for a dropped relayed route broadcast; `broadcast` cannot reject
                console.error("[@lunora/do] socket route broadcast relay failed:", error);
            });
        }
    }

    /**
     * Dispatch a `defineRoom` lifecycle moment — `join` on an authorized
     * `whisper_subscribe`, `leave` on a `whisper_unsubscribe`, `message` for each
     * authorized `whisper` frame whose `data` is the room's typed message.
     *
     * The registration is an internal mutation, dispatched through `handleRpc`
     * under the socket's verified identity + a trusted system dispatch — exactly
     * as `dispatchLifecycle` and `runWhisperAuthorizers` dispatch theirs — so
     * `ctx.auth` is the connecting user and `ctx.db` is RLS-scoped to them.
     * `ctx.db` is the shard's SQLite, so room state written here is durable and
     * survives hibernation without a per-room Durable Object.
     *
     * A handler that throws is logged and swallowed: a broken room handler must
     * not take the socket (or the shard) down, mirroring the lifecycle-hook
     * contract. `onLeave` is never authorization-gated, so a revoked member can
     * always leave.
     *
     * Resolves `true` when the handler accepted the event (or the topic is not a
     * room), `false` when it threw. Events for one socket run strictly in the order
     * they were dispatched: a leave queued behind a join never overtakes it.
     */
    private dispatchRoomEvent(
        ws: ShardSocketLike,
        topic: string,
        kind: RoomEventKind,
        message?: unknown,
        joinEpoch?: number,
        identity?: SocketAttachment,
    ): Promise<boolean> {
        const functionPath = this.roomHandlerPath(topic);

        if (functionPath === undefined) {
            return Promise.resolve(true);
        }

        // A slow room handler must not let one socket queue events without bound: past the cap the
        // event is refused. A refused join is undone, so the socket is not a member without an onJoin.
        const queued = this.queuedRoomEvents.get(ws) ?? 0;

        // Only a join or a message is refused at the cap. A leave is always queued: refusing it
        // would leave membership removed with no onLeave ever run.
        if (kind !== "leave" && queued >= ShardDO.MAX_QUEUED_ROOM_EVENTS) {
            this.logs.push({
                functionPath,
                level: "error",
                message: "room event refused: this socket already has the maximum number of room events queued",
                timestamp: Date.now(),
            });

            if (kind === "join") {
                this.rollBackJoin(ws, topic, joinEpoch);
            }

            return Promise.resolve(false);
        }

        this.queuedRoomEvents.set(ws, queued + 1);

        const previous = this.roomChains.get(ws) ?? Promise.resolve();
        // A failure before the handler runs (an unreadable attachment, say) is refused the
        // same way as a handler error, so a join it was establishing is still undone.
        const run = previous
            .then(() => this.runRoomHandler(ws, topic, functionPath, kind, message, joinEpoch, identity))
            .catch((error: unknown) => this.refuseRoomEvent(ws, topic, functionPath, kind, joinEpoch, error));
        const settled = (): void => {
            this.queuedRoomEvents.set(ws, (this.queuedRoomEvents.get(ws) ?? 1) - 1);
        };

        this.roomChains.set(
            ws,
            run.finally(settled).then(
                () => undefined,
                () => undefined,
            ),
        );

        return run;
    }

    /**
     * Acknowledge a processed `whisper_subscribe` to a live (non-room) topic, whatever its outcome,
     * so the ack carries no authorization signal (see protocol/README.md). A room join is never
     * acknowledged: its own history frame answers it, and its `onJoin` can outlast the client's grant
     * timer, which would make the ack reveal admit against deny.
     */
    private acknowledgeLiveJoin(ws: ShardSocketLike, topic: string): void {
        if (this.roomHandlerPath(topic) === undefined) {
            trySendFrame(ws, JSON.stringify({ topic, type: "whisper_subscribed" }));
        }
    }

    /**
     * Dispatch one membership change's room handler. A join stays pending (see
     * `pendingRoomJoins`) until its `onJoin` settles, so broadcasts skip the socket meanwhile.
     */
    private async dispatchSettlingJoin(ws: ShardSocketLike, topic: string, join: boolean, joinEpoch: number | undefined): Promise<boolean> {
        // Only a room join holds broadcasts. An ordinary whisper topic has no handler to settle, so
        // holding it would silently drop frames for a subscriber that is already a member.
        if (!join || this.roomHandlerPath(topic) === undefined) {
            return this.dispatchRoomEvent(ws, topic, join ? "join" : "leave", undefined, joinEpoch);
        }

        // A count, not a flag: a leave and rejoin can leave two joins settling at once, and the
        // older one settling must not clear the newer one's hold on the broadcasts.
        const pending = this.pendingRoomJoins.get(ws) ?? new Map<string, number>();

        this.pendingRoomJoins.set(ws, pending);
        pending.set(topic, (pending.get(topic) ?? 0) + 1);

        try {
            return await this.dispatchRoomEvent(ws, topic, "join", undefined, joinEpoch);
        } finally {
            const remaining = (pending.get(topic) ?? 1) - 1;

            if (remaining > 0) {
                pending.set(topic, remaining);
            } else {
                pending.delete(topic);
            }
        }
    }

    /**
     * Whether a failure is one the room event survives: a post-commit step after durable writes.
     * It is logged, and the event's broadcasts and membership stand.
     */
    private absorbCommittedFailure(functionPath: string, error: unknown, sensitive?: SensitiveScope): boolean {
        if (!isCommittedFailure(error)) {
            return false;
        }

        const text = error instanceof Error ? error.message : String(error);

        this.logs.push({
            functionPath,
            level: "error",
            message: sensitive?.text(text) ?? text,
            timestamp: Date.now(),
        });

        return true;
    }

    /**
     * Refuse a room event that failed or could not run: log it, and if it was a join,
     * undo the membership it created and remember the refusal for the leave queued behind it.
     * `sensitive` is the event's dispatch scope, still open where the handler failed; a refusal
     * raised before any dispatch has none.
     */
    private refuseRoomEvent(
        ws: ShardSocketLike,
        topic: string,
        functionPath: string,
        kind: RoomEventKind,
        joinEpoch: number | undefined,
        error: unknown,
        sensitive?: SensitiveScope,
    ): false {
        const text = error instanceof Error ? error.message : String(error);

        this.logs.push({
            functionPath,
            level: "error",
            message: sensitive?.text(text) ?? text,
            timestamp: Date.now(),
        });

        if (kind === "join") {
            this.rollBackJoin(ws, topic, joinEpoch);
            const failed = this.failedRoomJoins.get(ws) ?? new Set<string>();

            failed.add(topic);
            this.failedRoomJoins.set(ws, failed);
        }

        return false;
    }

    /**
     * Undo the membership a refused join created. Only if no later change happened:
     * a leave and a rejoin since then own the current membership, and it stays.
     */
    private rollBackJoin(ws: ShardSocketLike, topic: string, joinEpoch: number | undefined): void {
        if (joinEpoch === this.membershipEpoch(ws, topic)) {
            this.setWhisperMembership(ws, topic, false);
        }
    }

    /**
     * Whether a queued room event must run nothing. A message needs the membership it was
     * sent under to still hold; a leave queued behind a refused join undoes no committed
     * membership, so it must not reach `onLeave`.
     */
    private skipsQueuedRoomEvent(ws: ShardSocketLike, topic: string, kind: RoomEventKind, epoch: number | undefined): boolean {
        if (kind === "message") {
            return !this.isWhisperMember(ws, topic) || this.membershipEpoch(ws, topic) !== epoch;
        }

        return kind === "leave" && this.failedRoomJoins.get(ws)?.delete(topic) === true;
    }

    /**
     * A relay holds no room state, so the owner runs the handler for a relay-hosted socket. A
     * refusal there is handled exactly like a local handler failure.
     */
    private async runRelayedRoomEvent(
        ws: ShardSocketLike,
        topic: string,
        functionPath: string,
        kind: RoomEventKind,
        message: unknown,
        joinEpoch: number | undefined,
        identity: SocketAttachment | undefined,
    ): Promise<boolean> {
        const admitted = await this.forwardRoomEvent(ws, topic, kind, message, identity);

        if (!admitted) {
            return this.refuseRoomEvent(ws, topic, functionPath, kind, joinEpoch, new LunoraError("INTERNAL", "the shard owner refused the room event"));
        }

        if (kind === "join") {
            this.failedRoomJoins.get(ws)?.delete(topic);
        }

        return true;
    }

    /** Run one room handler event now. See {@link dispatchRoomEvent}, which queues it. */
    private async runRoomHandler(
        ws: ShardSocketLike,
        topic: string,
        functionPath: string,
        kind: "join" | "leave" | "message",
        message: unknown,
        joinEpoch: number | undefined,
        identity: SocketAttachment | undefined,
    ): Promise<boolean> {
        if (this.deliveryAuthorization) {
            this.rejectRetainedRooms(ws);
            return false;
        }

        // The receive-time check ran when the frame arrived; the event may have waited since for its authorization or
        // the events ahead of it. A lapsed identity runs no handler. A leave still runs: its cleanup must not be skipped.
        if (kind !== "leave" && this.roomSenderLapsed(ws)) {
            return false;
        }

        // Checked here, not at receive: a queued event runs only once the events ahead of it have settled.
        if (this.skipsQueuedRoomEvent(ws, topic, kind, joinEpoch)) {
            return true;
        }

        // A relay holds no room state: the owner runs the handler for this socket, and a
        // refusal there is handled exactly like a local handler failure.
        if (this.relay instanceof RelayMember) {
            return this.runRelayedRoomEvent(ws, topic, functionPath, kind, message, joinEpoch, identity);
        }

        const info = this.lifecycleInfo(identity ?? this.readAttachment(ws));
        // `socket.broadcast` only queues: the frame goes out after the handler's
        // mutation has committed, so members never see a message whose writes were
        // rolled back.
        const pending: unknown[] = [];
        const socket = {
            broadcast: (payload: unknown): void => {
                pending.push(payload);
            },
            connectionId: info.event.connectionId,
            ...(info.event.context === undefined ? {} : { context: info.event.context }),
            shardKey: info.event.shardKey,
            userId: info.event.userId,
        };
        // The client wire-encoded `message`; decode it back to real values here so a malformed
        // payload is refused by the caller's catch, not thrown out of the socket handler.
        const args = { kind, socket, ...(kind === "message" ? { message: decodeWire(message) } : {}) };

        // The refusal is written inside the dispatch's scope: a validator-transformed marked value the
        // handler threw is masked only by the scope the handler admitted it into.
        const admitted = await this.withSensitiveScope(functionPath, args, async (sensitive) => {
            try {
                await this.withRequestIdentity(info.userId, info.identity, info.ip, () =>
                    this.withSystemDispatch(() => this.handleRpc(functionPath, args, undefined, undefined, undefined, sensitive)),
                );

                return true;
            } catch (error: unknown) {
                // A failure after the write committed (a deferred schedule that would not enqueue) leaves
                // the room's writes durable. Members must still hear them and a join keeps its membership,
                // so only a failure before the commit is refused.
                if (this.absorbCommittedFailure(functionPath, error, sensitive)) {
                    return true;
                }

                return this.refuseRoomEvent(ws, topic, functionPath, kind, joinEpoch, error, sensitive);
            }
        });

        await this.flushAfterDispatch(`room:${functionPath}:flush`);

        if (!admitted) {
            return false;
        }

        // A join that committed clears any earlier refusal of the same topic.
        if (kind === "join") {
            this.failedRoomJoins.get(ws)?.delete(topic);
        }

        // The handler awaited: the sender's deadline may have passed meanwhile. What it committed stays, but a
        // lapsed identity does not reach the other members. A leave is cleanup and still tells them.
        if (kind !== "leave" && this.roomSenderLapsed(ws)) {
            return false;
        }

        this.broadcastPending(ws, topic, functionPath, kind, pending);

        return true;
    }

    /** Whether the sender's credential has lapsed. A local socket is dropped; a relayed event's stand-in has none to close. */
    private roomSenderLapsed(ws: ShardSocketLike): boolean {
        const current = this.readAttachment(ws);

        if (!isIdentityExpired(current.expiresAt) && !isIdentityExpired(current.revalidateAt)) {
            return false;
        }

        if (typeof (ws as { close?: unknown }).close === "function") {
            this.dropIfLapsed(ws, current);
        }

        return true;
    }

    /**
     * Send a handler's queued broadcasts. A payload that cannot be broadcast (over the cap) is
     * logged on its own, so it neither drops the payloads queued after it nor fails the mutation.
     */
    private broadcastPending(ws: ShardSocketLike, topic: string, functionPath: string, kind: RoomEventKind, pending: unknown[]): void {
        for (const payload of pending) {
            try {
                this.broadcastRoomMessage(topic, payload, kind === "join" ? ws : undefined);
            } catch (error: unknown) {
                this.logs.push({
                    functionPath,
                    level: "error",
                    message: error instanceof Error ? error.message : String(error),
                    timestamp: Date.now(),
                });
            }
        }
    }

    /**
     * Fan a room handler's `socket.broadcast(message)` out to every socket joined
     * to the room `topic`. The sender of a message is included, since the server
     * handler's payload is authoritative. A join's own broadcasts skip the joining
     * socket (`joiner`), wherever it is served: it receives them as a member only
     * after the join. Reuses {@link ShardDO.deliverWhisperLocal} for
     * local fan-out and the relay hub for the cross-DO hop, so a room broadcast
     * reaches members on every DO serving the shard exactly like a client
     * whisper does. The payload is `encodeWire`-tagged before it leaves, so
     * `bigint`/bytes survive the hop and the receiving client's `decodeWire`
     * restores them. Fire-and-forget: `broadcast` is a synchronous callback.
     */
    private broadcastRoomMessage(topic: string, data: unknown, joiner?: ShardSocketLike): void {
        if (this.deliveryAuthorization) {
            this.rejectRetainedRooms();
            return;
        }
        // eslint-disable-next-line unicorn/no-null -- an undefined broadcast body is delivered as an explicit JSON `null`, mirroring `broadcastWhisper`
        const dataJson = JSON.stringify(encodeWire(data ?? null));

        // The same cap a client whisper and a live publish carry, measured in UTF-8
        // bytes (`.length` counts UTF-16 units, so multibyte text would slip past it).
        // Thrown so the dispatch logs it against the room instead of fanning out an unbounded frame.
        const { byteLength } = new TextEncoder().encode(dataJson);

        if (byteLength > ShardDO.MAX_WHISPER_BYTES) {
            throw new LunoraError(
                "PAYLOAD_TOO_LARGE",
                `room broadcast is ${String(byteLength)} bytes, over the ${String(ShardDO.MAX_WHISPER_BYTES)}-byte limit`,
            );
        }

        const frame = `{"type":"whisper","topic":${JSON.stringify(topic)},"data":${dataJson}}`;

        this.deliverWhisperLocal(topic, frame, joiner);

        const { relay } = this;

        if (relay) {
            // A relay-hosted joiner is skipped by connection id on the relay that holds it.
            const exceptConnectionId = joiner === undefined ? undefined : this.readAttachment(joiner).connectionId;

            relay.forwardWhisper(topic, frame, exceptConnectionId).catch((error: unknown) => {
                // eslint-disable-next-line no-console -- server-side diagnostic for a dropped relayed room broadcast; `broadcast` cannot reject
                console.error("[@lunora/do] room broadcast relay failed:", error);
            });
        }
    }

    /**
     * A relay's side of a room event: hand it to the owner under this socket's identity. The
     * owner trusts that identity as it does a relayed shape subscribe. A socket without a
     * connection id cannot be keyed on the owner, so it is refused.
     */
    private forwardRoomEvent(
        ws: ShardSocketLike,
        topic: string,
        kind: RoomEventKind,
        message: unknown,
        identity: SocketAttachment | undefined,
    ): Promise<boolean> {
        const attachment = identity ?? this.readAttachment(ws);
        const { connectionId } = attachment;

        if (connectionId === undefined || !(this.relay instanceof RelayMember)) {
            return Promise.resolve(false);
        }

        return this.relay.forwardRoomEvent({
            attachment: {
                connectionId,
                context: attachment.context,
                expiresAt: attachment.expiresAt,
                identity: attachment.identity,
                ip: attachment.ip,
                revalidateAt: attachment.revalidateAt,
                userId: attachment.userId,
            },
            connectionId,
            data: kind === "message" ? message : undefined,
            kind,
            topic,
        });
    }

    /**
     * The owner's side of a room event a relay forwarded: it runs the room's join, leave or
     * message against that socket's stand-in, through the same path a socket the owner holds
     * takes. The relay has already checked rate and size, and it undoes a join the owner refuses.
     */
    private async relayRoomEvent(event: RelayRoomEvent): Promise<RelayRoomVerdict> {
        const { topic } = event;

        if (this.roomHandlerPath(topic) === undefined) {
            return { admitted: false };
        }

        // Built per event and kept nowhere: the relay holds the membership and serialises its
        // socket's events, so the owner has no per-socket state to leave behind when a relay
        // socket vanishes without a close.
        const proxy = relayRoomProxy(event.attachment);

        if (event.kind === "join") {
            if (!(await this.authorizeWhisper(proxy, topic, "subscribe")) || !this.setWhisperMembership(proxy, topic, true)) {
                return { admitted: false };
            }

            return { admitted: await this.dispatchSettlingJoin(proxy, topic, true, this.membershipEpoch(proxy, topic)) };
        }

        if (event.kind === "leave") {
            await this.dispatchRoomEvent(proxy, topic, "leave");

            return { admitted: true };
        }

        // The relay has checked membership; the stand-in records it so the handler's queue check
        // holds. The authorizer runs again on every message.
        if (!(await this.authorizeWhisper(proxy, topic, "send")) || !this.setWhisperMembership(proxy, topic, true)) {
            return { admitted: false };
        }

        return { admitted: await this.dispatchRoomEvent(proxy, topic, "message", event.data, this.membershipEpoch(proxy, topic)) };
    }

    /** Start the keepalive when the first live stream opens. The timer stops itself once none remain. */
    private startLiveKeepalive(): void {
        if (this.liveKeepalive !== undefined) {
            return;
        }

        const keepalive = new TextEncoder().encode(":ka\n\n");

        this.liveKeepalive = setInterval(() => {
            if (this.liveSubscribers.size === 0) {
                clearInterval(this.liveKeepalive);
                this.liveKeepalive = undefined;

                return;
            }

            // A quiet stream sees no publish that would reveal its credential lapsing, so the tick checks it too.
            const now = Date.now();

            for (const [connectionId, subscriber] of this.liveSubscribers) {
                if (!this.endExpiredLiveSubscriber(connectionId, subscriber, now)) {
                    subscriber.enqueue(keepalive);
                }
            }
        }, ShardDO.LIVE_KEEPALIVE_MS);
    }

    /**
     * End and deregister a live connection whose credential has lapsed, so the client reconnects and
     * re-authenticates. Run by the keepalive tick and by each publish.
     * @returns whether the connection was ended
     */
    private endExpiredLiveSubscriber(connectionId: string, subscriber: LiveSubscriber, now: number): boolean {
        if (subscriber.expiresAt === undefined || subscriber.expiresAt > now) {
            return false;
        }

        this.liveSubscribers.delete(connectionId);
        subscriber.close();

        return true;
    }

    /**
     * Open a live SSE connection. The stream is registered in
     * {@link ShardDO.liveSubscribers} under a fresh connection id, which is
     * returned in the `LIVE_CONNECTION_HEADER` response header so the client can
     * scope later control calls to THIS connection.
     *
     * Opening a connection grants nothing: each topic is authorized on its own
     * subscribe through the worker's `defineLiveStream`.
     */
    private handleLiveConnect(request: Request): Response {
        if (this.liveSubscribers.size >= ShardDO.MAX_LIVE_CONNECTIONS) {
            return jsonResponse({ error: { code: "LIVE_CONNECTION_LIMIT", message: "this shard holds the maximum number of live connections" } }, 503);
        }

        // One caller may not fill the shard: a per-caller bucket (anonymous callers share one)
        // keeps a single client from locking every other reader out of live streams. The
        // client IP is a second bucket, because a user id is free to mint and the connect route
        // is reachable before any topic is authorized.
        const userId = decodeUserIdHeader(request.headers.get("x-lunora-userid")) ?? "";
        const ip = request.headers.get("x-lunora-client-ip") ?? undefined;
        // An anonymous caller with an IP is bucketed by that IP alone. The shared "" bucket
        // would let one anonymous client hold every other anonymous client out of live streams.
        const userBucket = userId === "" && ip !== undefined ? undefined : userId;
        // The IP bucket is for anonymous callers only. Signed-in callers behind a shared IP (an
        // office, a carrier NAT) are bounded by their user id alone, so one IP cannot cap them.
        const anonymousIp = userBucket === undefined ? ip : undefined;
        const { callerConnections, ipConnections } = countLiveConnections(this.liveSubscribers.values(), userBucket, anonymousIp);

        const callerCap = userBucket === "" ? ShardDO.MAX_LIVE_CONNECTIONS_ANONYMOUS_SHARED : ShardDO.MAX_LIVE_CONNECTIONS_PER_CALLER;

        if (userBucket !== undefined && callerConnections >= callerCap) {
            return jsonResponse({ error: { code: "LIVE_CONNECTION_LIMIT", message: "this caller holds the maximum number of live connections" } }, 503);
        }

        if (anonymousIp !== undefined && ipConnections >= ShardDO.MAX_LIVE_CONNECTIONS_PER_CALLER) {
            return jsonResponse({ error: { code: "LIVE_CONNECTION_LIMIT", message: "this client holds the maximum number of live connections" } }, 503);
        }

        const expiresAt = decodeIdentityExpiryHeader(request.headers.get("x-lunora-identity-exp"));
        const encoder = new TextEncoder();
        const connectionId = crypto.randomUUID();
        const subscriber: LiveSubscriber = {
            close: () => {
                /* replaced below once the stream controller exists */
            },
            enqueue: () => {
                /* replaced below once the stream controller exists */
            },
            ...(expiresAt === undefined ? {} : { expiresAt }),
            ...(ip === undefined ? {} : { ip }),
            subscriptions: new Map<string, string>(),
            userId,
        };

        // Every end of the stream passes through `cancel` or `subscriber.close`, and both may run for one stream.
        let streamOpen = true;
        const endStream = (): void => {
            if (streamOpen) {
                streamOpen = false;
                this.openLiveStreams -= 1;
            }
        };

        const stream = new ReadableStream<Uint8Array>(
            {
                cancel: () => {
                    // The client dropped the stream (a browser tab closed, a network
                    // drop). Deregister so a later publish stops scanning it.
                    this.liveSubscribers.delete(connectionId);
                    endStream();
                },
                start: (controller) => {
                    subscriber.close = () => {
                        try {
                            controller.close();
                        } catch {
                            // Already closed by a concurrent disconnect.
                        }

                        endStream();
                    };
                    subscriber.enqueue = (chunk) => {
                        // A reader that stopped draining while publishes continue would grow the queue
                        // without bound. Past the byte bound, end the stream and deregister it: the
                        // client reconnects and re-registers its subscriptions.
                        if (controller.desiredSize !== null && controller.desiredSize < chunk.byteLength) {
                            this.liveSubscribers.delete(connectionId);
                            subscriber.close();

                            return;
                        }

                        try {
                            controller.enqueue(chunk);
                        } catch {
                            // Stream already closed by a concurrent disconnect.
                        }
                    };
                    // An initial comment flushes the response headers (including the
                    // connection id) to the client immediately rather than on the
                    // first publish, so `connectLiveStream` can start subscribing.
                    controller.enqueue(encoder.encode(":ok\n\n"));
                },
            },
            { highWaterMark: ShardDO.MAX_LIVE_QUEUED_BYTES, size: (chunk) => chunk.byteLength },
        );

        this.openLiveStreams += 1;
        this.liveSubscribers.set(connectionId, subscriber);
        this.startLiveKeepalive();

        // An abrupt disconnect reaches the request's signal even when nothing cancels the body, so
        // listen to both: the stream's own `cancel` covers a reader that went away, this covers a peer that did.
        const forget = (): void => {
            this.liveSubscribers.delete(connectionId);
            subscriber.close();
        };

        if (request.signal.aborted) {
            forget();
        } else {
            request.signal.addEventListener("abort", forget, { once: true });
        }

        return new Response(stream, { headers: { ...LIVE_SSE_HEADERS, [LIVE_CONNECTION_HEADER]: connectionId } });
    }

    /**
     * Subscribe or unsubscribe on a live connection. Both are scoped to the
     * connection named in the body, and the worker's `defineLiveStream` has
     * already authorized the topic (see {@link ShardDO.handleLiveConnect}). The
     * subscription is keyed by the stream that granted it, so a topic authorized
     * by one stream is never delivered to a subscriber of another.
     */
    private async handleLiveControl(request: Request): Promise<Response> {
        const parsed = await readLiveControl(request);

        if ("response" in parsed) {
            return parsed.response;
        }

        const { action, connectionId, key, subscriptionId } = parsed;

        // `reauth` reaches the socket path only from the worker's re-auth route, which forwards the verified claims.
        if (action === "reauth") {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "action must be subscribe or unsubscribe" } }, 400);
        }
        // Connection ids are random per DO instance, and the grant lands only in the map or socket
        // list of the DO that receives the call. The server routes connect and control to the same
        // shard (`shard` query param and `shardKey` body field both feed `fetchShard`). If a control
        // call ever reached a different DO, it would find no connection and return 404: it fails closed.
        const subscriber = this.liveSubscribers.get(connectionId);

        // A connection answers only to the caller that opened it: a control call naming another
        // caller's connection id is refused as if the connection did not exist.
        const callerId = decodeUserIdHeader(request.headers.get("x-lunora-userid")) ?? "";

        if (subscriber === undefined) {
            const identityExpiry = decodeIdentityExpiryHeader(request.headers.get("x-lunora-identity-exp"));

            return this.handleLiveSocketControl({ action, callerId, connectionId, identityExpiry, key, subscriptionId });
        }

        if (subscriber.userId !== callerId) {
            return jsonResponse({ error: { code: "LIVE_CONNECTION_NOT_FOUND", message: "no such live connection" } }, 404);
        }

        if (action === "subscribe") {
            const refusal = refuseLiveSubscribe(
                subscriber,
                subscriptionId,
                key,
                decodeIdentityExpiryHeader(request.headers.get("x-lunora-identity-exp")),
                ShardDO.MAX_LIVE_TOPICS_PER_CONNECTION,
            );

            if (refusal !== undefined) {
                return refusal;
            }

            subscriber.subscriptions.set(subscriptionId, key);

            return jsonResponse({ ok: true });
        }

        if (action === "unsubscribe") {
            // Only the stream and topic that granted the subscription may remove it: a control
            // call through another stream's route must not cancel it.
            if (subscriber.subscriptions.get(subscriptionId) === key) {
                subscriber.subscriptions.delete(subscriptionId);
            }

            return jsonResponse({ ok: true });
        }

        return jsonResponse({ error: { code: "BAD_REQUEST", message: "action must be subscribe or unsubscribe" } }, 400);
    }

    /**
     * Subscribe or unsubscribe a live grant on a WebSocket. The control route reaches this only
     * when no SSE connection holds `connectionId`, and the worker has already run `onSubscribe`
     * for the call. The grant is written to the socket's hibernation attachment so it survives
     * a hibernation; an in-memory grant would be silently lost on wake.
     *
     * A socket is held by one DO. On the shard owner, a socket this DO does not hold is forwarded
     * to the relays (the owner gets the control call, the relay holds the connection). A relay
     * never forwards, so the owner is the only hop.
     *
     * The socket is found through {@link ShardDO.liveSocketsByConnection}, so a control call does not
     * read every socket's attachment.
     */
    private async handleLiveSocketControl(call: LiveSocketControlCall): Promise<Response> {
        const { action, callerId, connectionId, identityExpiry, key, subscriptionId } = call;
        const ws = this.findLiveSocket(connectionId);

        if (ws === undefined && this.relay instanceof OwnerRelay) {
            const relayed = await this.relay.forwardLiveControl(call);

            if (relayed !== undefined) {
                return relayed;
            }
        }

        // Closing a socket is for its owner, or for a request the worker proved carries an admin credential: anyone else gets
        // the answer for a socket they do not own.
        if (
            ws !== undefined &&
            action === "reauth" &&
            this.readAttachment(ws).admin === true &&
            (call.adminReauth === true || (this.readAttachment(ws).userId ?? "") === callerId)
        ) {
            return this.reauthenticateAdminSocket(ws, call);
        }

        // Same owner rule as an SSE connection: another caller's socket is refused as absent.
        if (ws === undefined || (this.readAttachment(ws).userId ?? "") !== callerId) {
            return jsonResponse({ error: { code: "LIVE_CONNECTION_NOT_FOUND", message: "no such live connection" } }, 404);
        }

        if (action === "reauth") {
            return this.reauthenticateSocket(ws, call);
        }

        const attachment = this.readAttachment(ws);
        const grants = attachment.liveGrants ?? {};

        if (action === "subscribe") {
            const refusal = refuseLiveSubscribe(
                { expiresAt: attachment.expiresAt, subscriptions: new Map(Object.entries(grants)) },
                subscriptionId,
                key,
                identityExpiry,
                ShardDO.MAX_LIVE_TOPICS_PER_SOCKET,
            );

            if (refusal !== undefined) {
                return refusal;
            }

            return this.persistSocketGrants(ws, attachment, { ...grants, [subscriptionId]: key });
        }

        if (action === "unsubscribe") {
            // As for SSE, only the stream and topic that granted the subscription may remove it.
            if (grants[subscriptionId] !== key) {
                return jsonResponse({ ok: true });
            }

            return this.persistSocketGrants(ws, attachment, Object.fromEntries(Object.entries(grants).filter(([id]) => id !== subscriptionId)));
        }

        return jsonResponse({ error: { code: "BAD_REQUEST", message: "action must be subscribe or unsubscribe" } }, 400);
    }

    /**
     * Publish once the stream's declaration is available: the entry both async publishers (the HTTP route and an in-shard action)
     * go through. {@link loadLiveStream} yields a promise only when something must load first, so an eager shard publishes without
     * yielding, in the same turn as before.
     * @returns the number of LOCAL SSE connections the frame was written to, or a promise of it
     */
    private publishLiveWhenLoaded(stream: string, topic: string, wireData: unknown): number | Promise<number> {
        // Refused before anything loads, so a forged topic cannot make a lazy shard import a module.
        assertLiveTopicPublishable(topic);

        const loading = this.loadLiveStream(stream);

        return loading === undefined ? this.publishLiveEvent(stream, topic, wireData) : loading.then(() => this.publishLiveEvent(stream, topic, wireData));
    }

    /**
     * Server-side publish: the worker's `ctx.live.publish` lands here, on an
     * endpoint no browser can reach through `defineLiveStream`'s control route.
     * Fans the event out via {@link ShardDO.broadcastLiveTopic}.
     */
    private async handleLivePublish(request: Request): Promise<Response> {
        let body: { data?: unknown; stream?: unknown; topic?: unknown };

        try {
            body = await request.json();
        } catch {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "invalid JSON body" } }, 400);
        }

        const topic = typeof body.topic === "string" ? body.topic : undefined;
        const stream = typeof body.stream === "string" && body.stream.length > 0 ? body.stream : undefined;

        if (topic === undefined || topic.length === 0 || stream === undefined) {
            return jsonResponse({ error: { code: "BAD_REQUEST", message: "topic and stream are required" } }, 400);
        }

        try {
            return jsonResponse({ delivered: await this.publishLiveWhenLoaded(stream, topic, body.data) });
        } catch (error) {
            if (isLunoraError(error)) {
                return jsonResponse({ error: { code: error.code, message: error.message } }, error.status);
            }

            throw error;
        }
    }

    /**
     * Fan a server-published event out to every live subscriber of `topic` on `stream` on
     * THIS DO (see {@link liveSubscriptionKey}): the SSE connections that subscribed through
     * that stream, and the WebSocket whisper members that were granted it (see
     * {@link ShardDO.deliverLiveLocal}). A grant only exists because the worker's
     * `onSubscribe` admitted the caller for this stream and topic, so the bare-topic whisper
     * channel carries no event a member was not admitted for. SSE connections are local to the
     * DO they connected to. A WebSocket can sit on a relay, so the owner also forwards the frame
     * and the grant control calls through the relay hub (see {@link OwnerRelay.forwardLiveFrame}
     * and {@link OwnerRelay.forwardLiveControl}); each relay delivers only to its own grant holders.
     *
     * `dataJson` is the already-serialized, wire-encoded payload (the producer
     * encodes once so a `bigint`/`Uint8Array` survives the hop). The caller has
     * checked the size bound.
     * @returns the number of LOCAL SSE connections and WebSocket members the frame was written to
     */
    private broadcastLiveTopic(stream: string, topic: string, dataJson: string): number {
        const liveFrame = encodeLiveFrame(topic, dataJson);
        const key = liveSubscriptionKey(stream, topic);
        const bytes = new TextEncoder().encode(liveFrame);
        let delivered = 0;

        const now = Date.now();

        for (const [connectionId, subscriber] of this.liveSubscribers) {
            // A lapsed credential gets no further events, private or otherwise.
            if (this.endExpiredLiveSubscriber(connectionId, subscriber, now)) {
                continue;
            }

            let subscribes = false;

            for (const subscribedKey of subscriber.subscriptions.values()) {
                if (subscribedKey === key) {
                    subscribes = true;

                    break;
                }
            }

            if (!subscribes) {
                continue;
            }

            subscriber.enqueue(bytes);
            delivered += 1;
        }

        // A `live` frame, not a whisper: a peer's whisper on the same topic is a `whisper` frame, so a
        // client that follows a live topic can tell a server publish from a peer's spoofed payload.
        const liveSocketFrame = `{"type":"live","stream":${JSON.stringify(stream)},"topic":${JSON.stringify(topic)},"data":${dataJson}}`;

        // The owner's relays hold the rest of the grants (see handleLiveSocketControl). Best-effort,
        // like a relayed whisper: the relays' deliveries are not counted in the result.
        if (this.relay instanceof OwnerRelay) {
            this.relay.forwardLiveFrame(topic, key, liveSocketFrame).catch((error: unknown) => {
                // eslint-disable-next-line no-console -- server-side diagnostic for a dropped relayed live publish; `publish` cannot reject
                console.error("[@lunora/do] live publish relay failed:", error);
            });
        }

        return delivered + this.deliverLiveLocal(topic, key, liveSocketFrame);
    }

    /**
     * Deliver a live publish to the WebSocket whisper members of `topic` on this DO that hold the
     * live grant `key`. Both must hold: membership alone does not admit a stream's event, and a
     * grant alone does not join the socket to the topic's whisper channel. Expiry and the pending
     * room-join skip match {@link ShardDO.deliverWhisperLocal}.
     * @returns the number of sockets the frame was sent to
     */
    private deliverLiveLocal(topic: string, key: string, frame: string): number {
        this.ensureLiveSocketIndex();

        let delivered = 0;

        // One clock read for the whole fan-out, shared by every socket's lapse check.
        const now = Date.now();
        for (const ws of this.liveGrantSockets) {
            const attachment = this.readAttachment(ws);
            const grants = Object.values(attachment.liveGrants ?? {});

            if (grants.length === 0) {
                this.liveGrantSockets.delete(ws);

                continue;
            }

            if (attachment.whispers?.includes(topic) !== true || !grants.includes(key)) {
                continue;
            }

            if ((this.pendingRoomJoins.get(ws)?.get(topic) ?? 0) > 0) {
                continue;
            }

            if (this.dropIfLapsed(ws, attachment, now)) {
                continue;
            }

            trySendFrame(ws, frame);
            delivered += 1;
        }

        return delivered;
    }

    /**
     * Build the live-socket indexes from the hibernated sockets, once per instance. Sockets accepted
     * or grant-changed since the build are already in the index, and the scan is idempotent, so the
     * build order does not matter.
     */
    private ensureLiveSocketIndex(): void {
        if (this.liveSocketIndexBuilt) {
            return;
        }

        for (const ws of this.runner.sockets()) {
            const attachment = this.readAttachment(ws);

            if (attachment.connectionId !== undefined) {
                this.liveSocketsByConnection.set(attachment.connectionId, ws);
            }

            if (Object.keys(attachment.liveGrants ?? {}).length > 0) {
                this.liveGrantSockets.add(ws);
            }
        }

        this.liveSocketIndexBuilt = true;
    }

    /** The socket this DO holds for `connectionId`, or `undefined`. Builds the index on first use after a wake. */
    private findLiveSocket(connectionId: string): ShardSocketLike | undefined {
        this.ensureLiveSocketIndex();

        const ws = this.liveSocketsByConnection.get(connectionId);

        // An entry the attachment no longer backs is a stale socket: drop it and answer as a miss.
        if (ws !== undefined && this.readAttachment(ws).connectionId !== connectionId) {
            this.liveSocketsByConnection.delete(connectionId);

            return undefined;
        }

        return ws;
    }

    /**
     * Write a socket's live grants to its attachment and keep the grant-holder index in step. The
     * index moves only when the write persisted, so it never claims a grant the attachment lacks.
     */
    private persistSocketGrants(ws: ShardSocketLike, attachment: SocketAttachment, grants: Record<string, string>): Response {
        const next: SocketAttachment = { ...attachment, liveGrants: grants };

        if (Object.keys(grants).length === 0) {
            delete next.liveGrants;
        }

        // Refuse rather than acknowledge when the runtime will not hold the attachment: an
        // acknowledged grant that never persisted would stop delivering silently after the
        // next hibernation. The grant-holder index moves only once the write persisted.
        try {
            this.writeAttachment(ws, next);
        } catch {
            return jsonResponse(
                { error: { code: "TOO_MANY_LIVE_TOPICS", message: "this socket's live subscriptions no longer fit its attachment; unsubscribe a topic" } },
                429,
            );
        }

        if (Object.keys(grants).length > 0) {
            this.liveGrantSockets.add(ws);
        } else {
            this.liveGrantSockets.delete(ws);
        }

        return jsonResponse({ ok: true });
    }

    /**
     * The socket's attachment, shared with the cache: read it, never mutate it. Every write
     * goes through the socket's `serializeAttachment`, which {@link ShardDO.wireAttachmentCache}
     * wraps, so a subclass that writes an attachment directly still keeps the cache current.
     */
    private readAttachment(ws: ShardSocketLike): SocketAttachment {
        const cached = this.attachmentCache.get(ws);

        if (cached !== undefined) {
            return cached;
        }

        const socket = ws as HibernatableWebSocket;
        const raw = socket.deserializeAttachment?.();

        if (raw && typeof raw === "object" && "subs" in raw && (raw as { subs?: unknown }).subs) {
            // Only a socket whose writes can be seen can be cached.
            if (this.wireAttachmentCache(ws, socket)) {
                this.attachmentCache.set(ws, raw as SocketAttachment);
            }

            return raw as SocketAttachment;
        }

        return { subs: {} };
    }

    /**
     * Route every `serializeAttachment` call on this socket into the cache, once per socket
     * object. Returns `false` when the host does not let the method be replaced; that socket is
     * then read from storage on every access rather than cached.
     */
    private wireAttachmentCache(ws: ShardSocketLike, socket: HibernatableWebSocket): boolean {
        if (this.cacheWiredSockets.has(ws)) {
            return true;
        }

        const serialize = socket.serializeAttachment;

        if (serialize === undefined) {
            return false;
        }

        try {
            // eslint-disable-next-line no-param-reassign -- the host socket is the one object that reports its own writes
            socket.serializeAttachment = (value: unknown): void => {
                serialize.call(socket, value);

                if (value === undefined) {
                    this.attachmentCache.delete(ws);
                } else {
                    this.attachmentCache.set(ws, value as SocketAttachment);
                }
            };
        } catch {
            return false;
        }

        this.cacheWiredSockets.add(ws);

        return true;
    }

    /** A private copy of the socket's attachment for a writer to edit and hand to {@link ShardDO.writeAttachment}. */
    private readAttachmentCopy(ws: ShardSocketLike): SocketAttachment {
        return structuredClone(this.readAttachment(ws));
    }

    /**
     * Persist `value` as the socket's attachment and cache it; `undefined` clears
     * both. The caller must not mutate `value` afterwards.
     *
     * The table sets in `subTables` are optional and share the size limit with
     * everything a socket must hold, so a write the runtime refuses is retried
     * once as a copy without them: a registration never fails for
     * their sake, and their subscriptions re-run after a wake until a run records
     * them again. `shedTableSets: false` refuses that retry, for the write that
     * only widens one set. A write that still fails drops the cache entry and
     * rethrows, so the next read decodes what storage actually holds.
     */
    private writeAttachment(ws: ShardSocketLike, value: SocketAttachment | undefined, options: { shedTableSets?: boolean } = {}): void {
        const socket = ws as HibernatableWebSocket;

        if (socket.serializeAttachment === undefined) {
            return;
        }

        let stored = value;

        try {
            socket.serializeAttachment(stored);
        } catch (error) {
            if (options.shedTableSets === false || value?.subTables === undefined || Object.keys(value.subTables).length === 0) {
                this.attachmentCache.delete(ws);

                throw error;
            }

            stored = { ...value };
            delete stored.subTables;

            try {
                socket.serializeAttachment(stored);
            } catch (retryError) {
                this.attachmentCache.delete(ws);

                throw retryError;
            }

            this.markTableSetsRefused(ws);
        }

        if (stored === undefined) {
            this.attachmentCache.delete(ws);
        } else {
            this.attachmentCache.set(ws, stored);
        }
    }
}

export { ROOT_DO_SIZE_WARN_BYTES, ROOT_SHARD_NAME, ShardDO, TTL_SWEEP_INTERVAL_MS };
export type {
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
} from "./admin-rpc-args";

// Re-exported so existing import sites (`./index`, tests) keep their path; the
// canonical home is `./subscription-delivery`.
export { subscriptionListDeltas } from "@lunora/shard-engine";

export type {
    DispatchBookmark,
    HibernatableWebSocket,
    LiveStreamDeclaration,
    QueryReadScope,
    SensitiveScope,
    ShardDOOptions,
    ShardDOState,
    SubscriptionOutcome,
    TelemetrySink,
    TraceRefLike,
};
