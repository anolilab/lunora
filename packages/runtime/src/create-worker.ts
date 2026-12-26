import { isLunoraError, resolveDocumentationUrl, toErrorBody } from "@lunora/errors";
import type { HttpCacheLike, R2MultipartUploadLike } from "@lunora/platform";
import { decodeWire, encodeArgsOrThrow, encodeWire } from "@lunora/wire";

import { ADMIN_SIGNAL_HEADER, ADMIN_SIGNAL_MIN_TTL_MS, mintAdminSignal, parseAdminTokenHeader } from "../../../shared/admin-token";
import type { AdminTokenScope } from "../../../shared/admin-token-scope";
import { isAdminTokenScope } from "../../../shared/admin-token-scope";
import type { AiRunBinding } from "../../../shared/ai-chat";
import type { AiOptInLevel } from "../../../shared/ai-opt-in";
import { asOptInLevel } from "../../../shared/ai-opt-in";
import { asBucketStorage } from "../../../shared/as-bucket-storage";
import type { BatchEntry } from "../../../shared/batch-wire";
import { BRANCH_MARKER_REJECTION, hasBranchMarker } from "../../../shared/branch-marker";
import { claimsFingerprint } from "../../../shared/claims-fingerprint";
import { collectPages } from "../../../shared/collect-pages";
import { DEDUP_KEY_GRAMMAR_MESSAGE, isDedupKey } from "../../../shared/dedup-key";
import { DISPATCH_CLAIM_CEILING_MS, DISPATCH_DECLINED_HEADER } from "../../../shared/dispatch-claim";
import { isDuplicateInstanceError } from "../../../shared/duplicate-instance";
import { decodeErrorDetail, describeError, describeInternal, ERROR_DETAIL_HEADER, WANT_ERROR_DETAIL_HEADER } from "../../../shared/error-detail";
import { evictOldestEntry } from "../../../shared/evict-oldest";
import type { ExecutionContextLike, WorkersCacheLike } from "../../../shared/execution-context";
import { NOOP_EXECUTION_CONTEXT } from "../../../shared/execution-context";
import {
    decodeExpectedSubjectHeader,
    decodeIdentityHeader,
    decodeUserIdHeader,
    encodeUserIdHeader,
    EXPECT_SUBJECT_HEADER,
    isIdentityExpired,
} from "../../../shared/identity-header";
import { recordRuntimeEnvironment, resolveJurisdiction } from "../../../shared/jurisdiction-pin";
import { LIVE_PUBLISH_PATH, LIVE_REVOKE_PATH } from "../../../shared/live-stream";
import { ORIGIN_PAYWALL_APPLIED, ORIGIN_PAYWALL_HEADER } from "../../../shared/origin-paywall";
import { buildTraceparent, otlpRandomHex } from "../../../shared/otlp";
import { CF_RAY_HEADER, parseRayId } from "../../../shared/ray-id";
import type { RegionHint } from "../../../shared/region-hint";
import { regionHintFromRequest } from "../../../shared/region-hint";
import { RELATION_HOP_HEADER, relationHopSecret, verifyRelationHop } from "../../../shared/relation-hop";
import { RELAY_NAME_INFIX, relayName } from "../../../shared/relay-name";
import { parseMinSeq, REPLICA_NAME_INFIX, replicaName } from "../../../shared/replica-name";
import type { RestExposure } from "../../../shared/rest-surface";
import { CREDENTIAL_HEADERS } from "../../../shared/rest-surface";
import { withRunOwner, withRunShard } from "../../../shared/run-shard";
import type { TraceSamplingConfig } from "../../../shared/sampling";
import { SAMPLE_ERRORS_HEADER } from "../../../shared/sampling";
import { DEDUP_SCOPE_GRAMMAR_MESSAGE, dedupScopeOf, isDedupScope, scheduledMutationId } from "../../../shared/scheduled-mutation-id";
import {
    AGENT_RUN_FUNCTION_PATH,
    AGENT_RUN_OFF_DEFAULT_SHARD_MESSAGE,
    checkBearerToken,
    isAgentRunOffDefaultShard,
    isReservedRelationFunctionPath,
    SCHEDULER_DISPATCH_PATH,
    verifySchedulerDispatch,
} from "../../../shared/scheduler-dispatch";
import { ensureSchedulerInstance } from "../../../shared/scheduler-instance";
import type { ServiceCaller } from "../../../shared/service-call-token";
import { CALL_TOKEN_HEADER, CALLER_HEADER, encodeCallerHeader } from "../../../shared/service-call-token";
import { CLAIMS_FINGERPRINT_PATH, SOCKET_REAUTH_PATH } from "../../../shared/socket-reauth";
import { buildSystemDispatchHeaders, readForwardedDispatchIdentity } from "../../../shared/system-dispatch-headers";
import { resolveWorkflowHandle } from "../../../shared/workflow-binding";
import {
    isNamedWsAdminToken,
    mintNamedWsAdminToken,
    mintWsAdminToken,
    NAMED_WS_ADMIN_SOCKET_WINDOW_MS,
    verifyNamedWsAdminToken,
    verifyWsAdminToken,
} from "../../../shared/ws-admin-token";
import { createAdminRevocations, earlierExpiry } from "./admin-revocations";
import { buildAdminTokenRoutes } from "./admin-token-routes";
import { createAdminTokenVerifier } from "./admin-token-verifier";
import type { AiChatRpcDeps } from "./ai-chat-rpc";
import { AI_AVAILABLE_OP, AI_CHAT_OP, buildAiAvailable, buildAiChat, buildAiOneShotGate } from "./ai-chat-rpc";
import { assertArgsObject } from "./assert-args-object";
import type { AuthAdmin } from "./auth-admin-routes";
import { buildAuthAdminRoutes } from "./auth-admin-routes";
import type { AuthAuditReader, AuthAuditWriter } from "./auth-audit-rpc";
import { buildGetAuthAuditLog, GET_AUTH_AUDIT_LOG_OP } from "./auth-audit-rpc";
import type { AuthJurisdictionMove } from "./auth-jurisdiction-move-rpc";
import { buildAuthJurisdictionMoveRpc } from "./auth-jurisdiction-move-rpc";
import type { AuthorizeImport } from "./auth-table-gate";
import { createAuthTableGate } from "./auth-table-gate";
import { buildBackupAdminRoutes } from "./backup-admin-routes";
import { groupBatchCallsByShard } from "./batch";
import { MAX_BODY_BYTES, readBodyBytesWithLimit, readBodyTextWithLimit, readJsonBodyWithLimit, withBodyLimit } from "./body-readers";
import { beginCronRun, endCronRun } from "./cron-runs";
import { buildDataMovementAdminRoutes } from "./data-movement-admin-routes";
import { createDeploymentPause, PAUSE_PATH, PAUSED_QUEUE_RETRY_SECONDS } from "./deployment-pause";
import type { FunctionArgumentDescriptor } from "./describe-args";
import { LunoraError, toErrorResponse } from "./errors";
import type { ExplainableFunction } from "./explain-access-rpc";
import { buildExplainAccess, EXPLAIN_ACCESS_OP } from "./explain-access-rpc";
import type { AuthDataPort } from "./export-sections";
import { exportSectionRows } from "./export-sections";
import { exportReadsTable, prepareExportRows } from "./export-stream";
import type { ExportCursorStore, ExportSink } from "./export-tap";
import type { HealthProbe } from "./health-routes";
import { buildHealthRoutes, d1Probe, durableObjectProbe, presenceProbe } from "./health-routes";
import type { IdentityContractLike, ResolvedIdentity } from "./identity-resolvers";
import { resolveIdentityOrUnavailable, wrapResolverWithContract } from "./identity-resolvers";
import type { ImportSessionContext } from "./import-session";
import { abortImport, commitImport, replaceImport, stageImport } from "./import-session";
import type { RecordImportAudit } from "./import-stream";
import { streamingImport } from "./import-stream";
import type { CallTokenPolicy, IncomingCallsOptions, VerifiedCall } from "./incoming-calls";
import { verifyIncomingCall } from "./incoming-calls";
import { buildIntrospectionAdminRoutes } from "./introspection-admin-routes";
import type { KvIntrospector } from "./kv-admin-routes";
import { buildKvAdminRoutes, KV_VALUE_MAX_BODY_BYTES, KV_VALUE_PATH } from "./kv-admin-routes";
import liveRetentionSignatureHeaders from "./live-control-signature";
import type { LogArchiveConfig } from "./log-archive-admin-routes";
import { buildLogArchiveAdminRoutes } from "./log-archive-admin-routes";
import { memoizedIdentityHeader } from "./memoize-identity";
import { assertMethod } from "./method-guard";
import type { ObservabilityEvent, ObservabilitySink, ObservabilitySinkContext } from "./observability";
import { emitRpcEvent, flushSink } from "./observability";
import { buildOrchestrationAdminRoutes } from "./orchestration-admin-routes";
import type { DispatchTraceContext } from "./otel-trace";
import { beginDispatchTrace, injectTraceContext } from "./otel-trace";
import type PROCEDURE_META from "./procedure-meta-key";
import type { FanOutSpec, QueryCoordinator } from "./query-coordinator";
import { createDefaultShardRegistry, createQueryCoordinator, refreshedShardHeaders, refreshShardHeadersPerCall } from "./query-coordinator";
import { isRefusal, logRefusal, reportShardRefusal } from "./refusal-log";
import { resolveRelationHopKey } from "./relation-hop-key";
import type { DurableObjectJurisdiction, ResolvedShard, ShardNamespaceLike } from "./resolve-shard";
import { pinNamespace, resolveShard } from "./resolve-shard";
import { createResourceAttributeResolver } from "./resource-detect";
import type { RestInvoke, RestRateLimit } from "./rest-routes";
import { buildRestRoutes } from "./rest-routes";
import { buildScheduledAdminRoutes } from "./scheduled-admin-routes";
import { runScheduledBackup } from "./scheduled-backup";
import type { SecurityOptions } from "./security-headers";
import { decorateResponse, enforceOrigin, enforceWebSocketOrigin, handleCorsPreflight, resolveSecurity } from "./security-headers";
import type { AssetsFetcherLike } from "./spa-assets";
import { serveSpaAsset, serveSpaShell } from "./spa-assets";
import type { SqlMigrationApplier } from "./sql-migration-admin-routes";
import { buildSqlMigrationAdminRoutes, SQL_MIGRATION_BODY_BYTES, SQL_MIGRATIONS_PATH } from "./sql-migration-admin-routes";
import { buildStorageAdminRoutes, STORAGE_PATH, STORAGE_UPLOAD_MAX_BODY_BYTES } from "./storage-admin-routes";
import { buildTenantFanoutRoutes, QUEUE_DISPATCH_MAX_BODY_BYTES, QUEUE_DISPATCH_PATH } from "./tenant-fanout-routes";
import type { TrustInboundTraceContext } from "./trace-trust";
import { createDroppedTraceNotice, resolveTraceTrust } from "./trace-trust";
import { trustedClientIp } from "./trusted-client-ip";
import { buildVectorAdminRoutes } from "./vector-admin-routes";
import type { WorkerRuntimeContext } from "./worker/context";
import { assertShardAuthorized as assertShardAuthorizedFor, authorizeRpcEnvelope as authorizeRpcEnvelopeFor, grants } from "./worker/shard-authorization";
import type { WorkflowsRestClient } from "./workflows-admin-routes";
import { buildWorkflowsAdminRoutes } from "./workflows-admin-routes";
import { bearerUpgrade, identityRequestForUpgrade, selectLunoraProtocol, withoutBearerProtocol } from "./ws-bearer-protocol";

/**
 * Wire-format RPC envelope. Posted to `POST /_lunora/rpc`.
 *
 * `functionPath` is the `<file>:<function>` identifier emitted by codegen,
 * e.g. `"messages:list"`. `shardKey` is optional — when omitted the runtime
 * routes to {@link WorkerOptions.defaultShardKey} (default `"__root__"`).
 *
 * `fanOut` opts the envelope into cross-shard routing via the
 * {@link WorkerOptions.queryCoordinator}; mutually exclusive with
 * `shardKey` (specifying both is a 400 — fan-out *is* the shard choice).
 */
interface RpcEnvelope {
    args?: Record<string, unknown>;
    fanOut?: FanOutSpec;
    functionPath: string;
    shardKey?: string;
}

type Route = (request: Request, env: unknown, context: ExecutionContextLike) => Promise<Response> | Response;

/**
 * Routes whose reader declares a body budget above the shared {@link MAX_BODY_BYTES}
 * JSON cap. The entry-point `Content-Length` fast-reject reads this table so the
 * header check agrees with the reader that actually enforces the limit.
 */
const ROUTE_BODY_BUDGETS: Record<string, number> = {
    [KV_VALUE_PATH]: KV_VALUE_MAX_BODY_BYTES,
    [QUEUE_DISPATCH_PATH]: QUEUE_DISPATCH_MAX_BODY_BYTES,
    [SQL_MIGRATIONS_PATH]: SQL_MIGRATION_BODY_BYTES,
    [STORAGE_PATH]: STORAGE_UPLOAD_MAX_BODY_BYTES,
};

/**
 * Context handed to HTTP-action handlers. Built per request by the worker; its
 * `run*` methods forward an RPC envelope to the shard, so handlers reach
 * queries/mutations/actions without a direct DB binding.
 *
 * `reference` is typed `unknown` so this structural contract stays free of a
 * `@lunora/server` dependency while remaining assignable from the fully-typed
 * `HttpActionCtx` on the server side (`{ __lunoraRef }` is read at runtime).
 */
interface HttpActionContext {
    auth: { getIdentity: () => Promise<Record<string, unknown> | null>; userId: null | string };
    cache?: WorkersCacheLike;
    /** The calling app a verified service-call token named; `null` on every other request. Mirrors `HttpActionCtx.caller`. */
    caller: null | ServiceCaller;
    fetch: typeof globalThis.fetch;

    /**
     * Forward a server-to-server request to a shard DO, carrying the caller's
     * resolved identity headers. Structural mirror of `@lunora/server`'s
     * `ShardFetch` — kept structural so the runtime stays free of a
     * `@lunora/server` dependency. The live-stream primitive uses it to reach
     * the shard's SSE + subscriber-registry endpoints.
     */
    fetchShard: (shardKey: string | undefined, path: string, init?: { body?: string; headers?: Record<string, string>; method?: string }) => Promise<Response>;

    /**
     * The same `run*` trio bound to a named shard, mirroring
     * `createShardClient(...).forShard(key)`.
     *
     * An HTTP action runs in the WORKER, not inside a shard, so — unlike a
     * query/mutation ctx, whose `run*` is already inside the owning DO — it has
     * to be told which shard to talk to. `ctx.run*` alone targets the default
     * shard, which on a `.shardBy(...)` app is the root DO: a webhook that read
     * `ctx.runQuery(api.messages.list, { channelId })` got the root shard's rows
     * (usually none) with no error and no way to say otherwise.
     */
    forShard: (shardKey: string) => Pick<HttpActionContext, "runAction" | "runMutation" | "runQuery">;

    /**
     * Publish an arbitrary event to a live topic on a stream. Structural mirror of
     * `@lunora/server`'s `LivePublisher`. Present on every worker; built with
     * `liveStreams: false` (a target that does not serve live streams), its `publish` rejects.
     */
    live?: QueueLivePublisherLike;

    runAction: <R>(reference: unknown, args?: Record<string, unknown>) => Promise<R>;
    runMutation: <R>(reference: unknown, args?: Record<string, unknown>) => Promise<R>;
    runQuery: <R>(reference: unknown, args?: Record<string, unknown>) => Promise<R>;

    /**
     * Deferred dispatch, present only when the worker declares a `schedulerDO`.
     *
     * "Receive webhook → enqueue the real work → return 200 immediately" is the
     * most common HTTP-action shape there is, and without this every app
     * hand-rolled a hop through a mutation. That hop is not a one-liner: a
     * function reference cannot cross the RPC boundary, so targets had to be
     * named by string and resolved shard-side — and on an endpoint reachable
     * unauthenticated (a platform-signed webhook) a free-form target string is a
     * "call any internal function" primitive, forcing a closed allow-list that
     * needs an entry per target.
     *
     * Talking to the scheduler DO directly avoids all of it. This is no more
     * privileged than the `run*` members beside it: the reference is a literal
     * from the app's own source, never caller-supplied.
     */
    scheduler?: SchedulerContext;

    /**
     * Object storage, present only when the app declared a `.storage(...)`.
     *
     * R2 is a worker binding, so an HTTP handler reaches it in the same place an
     * action does — the previous omission was incidental rather than principled.
     * (`db` stays absent, which is not the same category: an HTTP handler is not
     * transactional.)
     *
     * Typed `unknown` so the runtime stays free of a `@lunora/storage`
     * dependency; the server side narrows it to the real `Storage`.
     */
    storage?: unknown;

    /**
     * The request's `ExecutionContext.waitUntil`, forwarded so a handler can
     * keep work alive past the returned `Response` — the shape an HTTP action
     * exists for ("ack the webhook now, finish the work after"). Optional
     * because {@link ExecutionContextLike.waitUntil} is: a framework mount seam
     * or a unit test may hand over a partial context, and this is absent rather
     * than a throwing stub so a caller can tell "no deferral available here"
     * from "deferred". Mirrors `HttpActionCtx.waitUntil` on the server side.
     */
    waitUntil?: (promise: Promise<unknown>) => void;
}

/** `@lunora/server`'s `ScheduleRunOptions`, restated structurally like {@link SchedulerContext}. */
interface SchedulerRunOptions {
    dedupKey?: string;
    retry?: {
        backoff?: "exponential" | "linear";
        baseMs?: number;
        forever?: boolean;
        maxAttempts?: number;
        maxMs?: number;
    };
    sensitive?: boolean;
    shardKey?: string | null;
}

/**
 * The scheduler surface on an HTTP action context. Mirrors `@lunora/server`'s
 * `Scheduler` so `HttpActionCtx` can `Pick` it straight off `ActionContext`;
 * kept structural here so the runtime stays free of a `@lunora/scheduler`
 * dependency.
 */
interface SchedulerContext {
    cancel: (id: string) => Promise<{ cancelled: boolean }>;
    get: (id: string) => Promise<Record<string, unknown> | null>;
    list: () => Promise<Record<string, unknown>[]>;
    runAfter: (delayMs: number, target: unknown, args?: Record<string, unknown>, options?: SchedulerRunOptions) => Promise<string>;
    runAt: (timestampMs: number, target: unknown, args?: Record<string, unknown>, options?: SchedulerRunOptions) => Promise<string>;
}

interface HttpActionLike {
    handler: (context: HttpActionContext, request: Request) => Promise<Response> | Response;
}

/**
 * Structural view of `@lunora/server`'s `httpRouter()`. The worker dispatches by
 * calling `fetch` — the same shape as a hono app's `app.fetch` — so the runtime
 * stays free of a hard dependency on the server package (and on hono). The
 * per-request {@link HttpActionContext} is injected on the `__lunoraCtx` env
 * binding; the router lifts it into the handler's context.
 */
interface HttpRouterLike {
    // A method signature (not an arrow property) so parameters are compared
    // bivariantly — this lets a real hono app, whose `fetch` is typed against its
    // own `Bindings`/`ExecutionContext` (which carries a required `props`), assign
    // structurally here; an arrow property would reject it under strict variance.
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- bivariant params are load-bearing for hono compatibility
    fetch(request: Request, env?: unknown, context?: ExecutionContextLike): Promise<Response> | Response;
}

/**
 * Per-table sharding metadata the admin import endpoint needs to route rows.
 * Structural so this package stays free of `@lunora/server`. The codegen-
 * generated worker entry passes a thin projection of the user's schema.
 */
interface ShardingInfo {
    /** `global` when the table lives in D1; `shardBy` when keyed by a field; `root` (or absent) otherwise. */
    mode: { field?: string; kind: "global" | "root" | "shardBy" };
}

/**
 * Lookup the runtime uses to bucket an import row to its owning shard. Returns
 * `undefined` for unknown tables — the row is reported as a hard error.
 */
type AdminTableResolver = (table: string) => ShardingInfo | undefined;

/**
 * Streamed bulk export of `.global()` tables, materialised as an async iterable
 * of `{table, doc}` rows. The runtime concatenates this stream after the
 * shard-local stream so the receiver sees a single NDJSON body.
 */
type GlobalExportFunction = (request: { tables: ReadonlyArray<string> }) => AsyncIterable<{ doc: Record<string, unknown>; table: string }>;

/**
 * Read a page of the `.global()` (D1) change-data-capture log past `sinceSeq`
 * for the admin sync endpoint. Wire it to `@lunora/d1`'s `readD1CdcChanges`.
 * When omitted, the sync endpoint returns only shard-local changes.
 */
type GlobalCdcSyncFunction = (request: { limit?: number; sinceSeq: number }) => Promise<{ changes: ReadonlyArray<Record<string, unknown>>; cursor: number }>;

/**
 * Replay a batch of `.global()` (D1) CDC changes for the admin apply endpoint
 * (point-in-time recovery). Wire it to `applyCdcChanges` on a D1 writer;
 * returns the number applied. When omitted, the apply endpoint replays only
 * shard-local changes.
 */
type GlobalCdcApplyFunction = (request: { changes: ReadonlyArray<Record<string, unknown>> }) => Promise<number>;

/**
 * Bulk import of `.global()` rows. Returns insert counts + errors merged across
 * tables.
 *
 * Each row carries its true physical source `line` so error attribution stays
 * accurate even when global rows are interspersed with shard rows or blank lines
 * in the NDJSON (a single `startLine` can't describe non-contiguous rows). The
 * `startLine` field is the line of the FIRST global row, retained only as a
 * backward-compatible fallback for importers that haven't adopted per-row lines.
 */
type GlobalImportFunction = (request: {
    /** Check the rows and return their shape errors without writing. */
    dryRun?: boolean;
    /** `"replace"` overwrites a row whose `_id` already exists; `"skip"` (the default) reports it as a conflict and leaves it unchanged. */
    onConflict?: "replace" | "skip";
    /** `op: "delete"` removes the stored row whose `_id` the doc carries; see {@link WorkerOptions.importGlobalsSupportsDelete}. */
    rows: ReadonlyArray<{ doc: Record<string, unknown>; line: number; op?: "delete"; table: string }>;
    startLine?: number;
}) => Promise<{
    conflicts: number;
    /** Stored rows removed by `op: "delete"` rows. */
    deleted?: number;
    errors: ReadonlyArray<{ code: string; line: number; message: string; table: string }>;
    inserted: Record<string, number>;
    /** Existing rows overwritten under `onConflict: "replace"`. */
    replaced?: number;
}>;

/**
 * The `.global()` half of a staged replace import (`/_lunora/admin/import?mode=replace`),
 * over `@lunora/d1`'s `stageGlobalRows` / `commitStagedGlobalRows` /
 * `abortStagedGlobalRows`. A failure that carries a string `code`
 * (`IMPORT_SESSION_EXPIRED`, `IMPORT_SESSION_STALE`, …) is answered with it.
 * Every call names the session's `generation`; rows of another are refused.
 */
interface GlobalImportStaging {
    /** Forget a session's staged rows (of that generation only). */
    abort: (request: { generation: string; session: string }) => Promise<void>;

    /**
     * Refuse a replace whose `.global()` tables this staging cannot commit as one unit (tables of more than one database),
     * by throwing a coded error. Called with the session's whole global scope before anything is written, whether or not
     * the stream carries a global row: a refusal at commit would leave the shards already replaced.
     */
    assertScope?: (tables: ReadonlyArray<string>) => void;
    /** Swap the staged rows in for `tables` (writes, then prune); `staged` says whether the session staged any row here. */
    commit: (request: { generation: string; session: string; staged: boolean; tables: ReadonlyArray<string> }) => Promise<{
        conflicts: number;
        deleted?: Record<string, number>;
        errors: ReadonlyArray<{ code: string; line: number; message: string; table: string }>;
        inserted: Record<string, number>;
    }>;
    /** Validate and stage one request's rows; any refused row stages none. */
    stage: (request: {
        generation: string;
        rows: ReadonlyArray<{ doc: Record<string, unknown>; line: number; table: string }>;
        session: string;
        tables: ReadonlyArray<string>;
    }) => Promise<{ errors: ReadonlyArray<{ code: string; line: number; message: string; table: string }>; staged: Record<string, number> }>;
}

/** One R2 object as the storage browser surfaces it. Mirrors `@lunora/storage`'s `R2ObjectLike`. */
interface StorageObject {
    customMetadata?: Record<string, string>;
    etag: string;
    httpMetadata?: { contentType?: string };
    key: string;

    /**
     * Lowercase-hex SHA-256, when the object was written with one. R2 reports a
     * checksum only if the writer supplied it, so this is absent for objects
     * uploaded before that was wired up — consumers must treat "absent" as "not
     * reported", never as "does not match".
     */
    sha256?: string;
    size: number;
}

/**
 * One registered function, as the discovery endpoint surfaces it. Structurally
 * a subset of codegen's `RegisteredLunoraFunction` — only `kind` and
 * `visibility` matter here, so the generated `LUNORA_FUNCTIONS` map satisfies
 * the {@link FunctionRegistryLike} value shape.
 */
interface FunctionDescriptor {
    /** The function's declared argument schema, derived from its `v.*` validators. */
    args: FunctionArgumentDescriptor[];
    kind: "action" | "mutation" | "query";

    /**
     * The function's `.meta(...)` declaration, wire-encoded (`decodeWire` from
     * `@lunora/wire` restores a `Map`/`Set` inside it). Absent when it declares none.
     */
    meta?: unknown;
    /** Set instead of `meta` when the declaration holds a value the wire codec cannot encode (a `RegExp`, a cycle). */
    metaUnencodable?: true;
    /** Set instead of `meta` for a lazily registered function whose meta is only readable once its module loads. */
    metaUnloaded?: true;
    /** The `<file>:<function>` identifier, e.g. `messages:list`. */
    path: string;
    /** `"internal"` functions are never exposed by the discovery endpoint; absence === public. */
    visibility?: "internal" | "public";
}

/** One value in {@link FunctionRegistryLike} — the bits of a registered function the discovery endpoint reads. */
interface FunctionRegistryEntry {
    /** The function's `v.*` args validator map; read structurally for the signature view. */
    args?: unknown;

    /** Codegen's lazy registry supplies these without loading validators from the handler module. */
    argumentDescriptors?: Readonly<FunctionDescriptor["args"]>;

    /**
     * Opt-in public-surface tag set by the `.expose({ rest: true })` builder
     * modifier (plan 167). Present only on procedures deliberately published over
     * REST; the runtime builds a `/_lunora/rest/<namespace>/<fn>` route for each,
     * routing THROUGH the procedure so auth/RLS/validators are enforced. Rides
     * along on the registered function's identity (like `fn.x402` / `fn.rls`), so
     * reading it needs no change to the generated registry shape.
     *
     * `cache` is the optional response-caching policy the REST router turns into
     * `Cache-Control` / `Cache-Tag` / `Vary` headers (see `rest-cache`).
     */
    expose?: RestExposure;

    /**
     * The generated registry carries `"stream"` alongside query/mutation/action;
     * the discovery endpoint surfaces the latter three only (a `stream` function
     * isn't runnable from the function runner), but accepting the kind here lets
     * callers pass the generated `LUNORA_FUNCTIONS` map without a cast.
     */
    kind: "action" | "mutation" | "query" | "stream";

    /**
     * The lifecycle moment a registration fires on, when it is a lifecycle hook,
     * a `defineRoom` registration, or a `defineWebSocket` route. Present on the
     * generated `LUNORA_FUNCTIONS` values (they are the live runtime objects);
     * the worker reads `"socket"` entries to recognise a route's path as a
     * WebSocket-upgrade endpoint rather than an unknown app route.
     */
    lifecycle?: "connect" | "disconnect" | "init" | "reactor" | "room" | "socket" | "whisper";

    /** The function's `.meta(...)` (or `"unloaded"`), under `@lunora/server`'s `PROCEDURE_META` key. */
    readonly [PROCEDURE_META]?: unknown;

    /**
     * Hoisted by the builder from the chain's `.use(rls(...))` steps; its `explain`
     * serves `__lunora_admin__:explainAccess` without this package importing
     * `@lunora/server`. Absent on a function with no `rls()` step, and on a lazy
     * registry's stub until its module loads (see {@link WorkerOptions.loadFunction}).
     */
    rls?: ExplainableFunction["rls"];

    /**
     * Set on a `defineWebSocket` route: the URL path it serves. The worker
     * forwards an upgrade at this path to the shard Durable Object, which
     * resolves the registration through its generated socket map.
     */
    socketPath?: string;
    visibility?: "internal" | "public";

    /**
     * x402 payment tag set by the `.x402({ price })` builder modifier. Present
     * only on paid public procedures; the origin worker answers an unpaid RPC
     * for such a function with a real `402` challenge (via the injected
     * {@link WorkerOptions.x402Charge} gate) before dispatching, then verifies +
     * settles at the origin boundary so the shard never sees payment state.
     * Rides along on the registered function object's identity — codegen casts
     * the real `fn` into `LUNORA_FUNCTIONS`, so reading it needs no change to the
     * generated shape (same as `fn.rls`).
     */
    x402?: { readonly price: number | string };
}

/**
 * The generated `LUNORA_FUNCTIONS` dispatch table, narrowed to what the
 * discovery endpoint reads. Pass the map straight from `_generated/functions.ts`.
 */
type FunctionRegistryLike = Record<string, FunctionRegistryEntry>;

/**
 * Injected x402 charge gate — the seam that paywalls a `.x402({ price })`-tagged
 * procedure at the origin worker without the runtime importing `@lunora/x402`
 * (which would pull viem/solana into every worker bundle). Build it with
 * `createProcedureChargeGate(config)` from `@lunora/x402/charge` and pass it as
 * {@link WorkerOptions.x402Charge}.
 *
 * Given the inbound `request`, the paid procedure's `spec` (its `functionPath` —
 * used as the x402 challenge `resource` — and USD `price`), and a `dispatch`
 * that runs the real shard forward, it returns a real `402` + `PAYMENT-REQUIRED`
 * challenge when the request is unpaid, or the dispatched response (with
 * `PAYMENT-RESPONSE` attached) once the client's `PAYMENT-SIGNATURE` is verified and
 * settled. `dispatch` runs only after payment is verified — an unpaid or
 * invalid request never reaches the shard.
 */
type X402ChargeGate = (
    request: Request,
    spec: { functionPath: string; price: number | string },
    dispatch: () => Promise<Response>,
    // Mirrors `@lunora/x402`'s `ChargeHandlerDeps` structurally — the runtime
    // deliberately doesn't import `@lunora/x402` (the gate is injected). The
    // request's `ctx.waitUntil`, forwarded so the settlement-receipt sink
    // survives past the response instead of being cancelled when the request ends.
    deps?: { waitUntil?: (promise: Promise<unknown>) => void },
) => Promise<Response>;

/**
 * Lists objects in the storage bucket for the admin file browser. Structurally
 * compatible with `@lunora/storage`'s `Storage["list"]` — the runtime stays free
 * of a hard dependency on the storage package.
 */
type StorageListFunction = (
    prefix?: string,
    options?: { bucket?: string; cursor?: string; limit?: number },
) => Promise<{ cursor?: string; objects: StorageObject[]; truncated?: boolean }>;

/**
 * Deletes one object from a storage bucket for the admin file browser.
 * Structurally compatible with `@lunora/storage`'s `Storage["delete"]`, so
 * passing `createStorage(...).delete` satisfies it. The optional `bucket` selects
 * a named bucket for a multi-bucket deployment (ignored by single-bucket hosts).
 */
type StorageDeleteFunction = (key: string, options?: { bucket?: string }) => Promise<void> | void;

/**
 * Uploads one object to a storage bucket for the admin file browser. Mirrors
 * `@lunora/storage`'s `Storage["upload"]` (only the bits the admin endpoint
 * needs): the key, the raw bytes, an optional content-type, and an optional
 * target `bucket` for multi-bucket deployments.
 */
type StorageUploadFunction = (
    key: string,
    body: ArrayBuffer,
    options?: { bucket?: string; contentType?: string; customMetadata?: Record<string, string>; sha256?: string },
) => Promise<{ etag?: string; key: string }> | { etag?: string; key: string };

/**
 * Begins a multipart upload of one object. Structurally `@lunora/storage`'s
 * `Storage["createMultipartUpload"]` with the target `bucket` added; the
 * import assembles a restored object over 32 MiB through it.
 */
type StorageMultipartUploadFunction = (
    key: string,
    options?: { bucket?: string; contentType?: string; customMetadata?: Record<string, string> },
) => Promise<R2MultipartUploadLike>;

/**
 * Reads one object's bytes back out of a storage bucket. Structurally the part
 * of `@lunora/storage`'s `Storage["download"]` the admin endpoint needs — the
 * body stream plus enough metadata to set the response headers. `null` means
 * "no such object", which the route turns into a 404.
 *
 * This is the read half of {@link StorageUploadFunction}: `lunora backup
 * restore --bucket` pulls a snapshot back through it under the same admin
 * bearer that wrote it, so restoring from a bucket does not depend on signed
 * URLs (which need a signing secret the deployment may not have configured).
 */
type StorageDownloadFunction = (
    key: string,
    options?: { bucket?: string },
) => Promise<{ body: ReadableStream | null; httpMetadata?: { contentType?: string }; size?: number } | null>;

/**
 * Mints a (signed or public) URL for one object so the admin file browser can
 * offer a "copy URL" action. The optional `expiresInSeconds` lets the caller pick
 * a share-link lifetime (the host clamps it); `bucket` selects a named bucket.
 * `method` and `contentType` are forwarded to the underlying signer and let the
 * caller mint a presigned PUT URL for large-blob uploads that bypass the
 * worker's body-size cap (the importer uses this for Convex storage blobs
 * above the 1 MiB limit). `origin` is the origin the admin request reached
 * the worker on — the base to sign against when no `publicBaseUrl` is set.
 * Structurally compatible with `@lunora/storage`'s `Storage["getSignedUrl"]`.
 */
type StorageSignedUrlFunction = (
    key: string,
    options?: { bucket?: string; contentType?: string; expiresInSeconds?: number; method?: "GET" | "PUT"; origin?: string },
) => Promise<string> | string;

/** One `.global()` table plus its row count. Mirrors `@lunora/d1`'s `GlobalTableInfo`. */
interface GlobalTableInfo {
    /** The database the table is in, set when the app names more than one with `.global({ database })`. */
    database?: string;
    name: string;
    rowCount: number;
}

/** A window of rows from one global table. Mirrors `@lunora/d1`'s `GlobalTablePage`. */
interface GlobalTablePage {
    columns: string[];
    /** FK columns (local column → referenced table) for external tables with real `REFERENCES` constraints. */
    refs?: Record<string, string>;
    rows: Record<string, unknown>[];
    total: number;
}

/** One eq constraint a facet-value click adds to the global browser's view. Mirrors `@lunora/d1`'s `GlobalFilterClause`. */
interface GlobalFilterClause {
    column: string;
    operator?: string;
    path?: string[];
    value: unknown;
}

/** Per-column distinct-value summary for the global browser. Mirrors `@lunora/d1`'s `GlobalFacetResult`. */
interface GlobalFacetResult {
    truncated: boolean;
    values: { count: number; value: unknown }[];
}

/**
 * Introspect `.global()` (D1-backed) tables for the data browser. Structurally
 * compatible with `@lunora/d1`'s `listGlobalTables` / `readGlobalTablePage` /
 * `facetGlobalColumn` (curried with the D1 exec + schema) — the runtime stays
 * free of a hard dependency on the D1 package.
 */
interface GlobalIntrospector {
    facetColumn: (options: { column: string; filters?: GlobalFilterClause[]; limit?: number; table: string }) => Promise<GlobalFacetResult>;
    listTables: () => Promise<GlobalTableInfo[]>;
    readTablePage: (options: { filters?: GlobalFilterClause[]; limit?: number; offset?: number; table: string }) => Promise<GlobalTablePage>;
}

/**
 * One vector index as the studio's vector browser lists it: the static schema
 * metadata (name/table/field/dimensions/metric/metadata) merged with the live
 * Vectorize `describe()` stats (`vectorsCount`, processing watermark) when the
 * binding is reachable. The live fields are optional so a never-bound index
 * still lists with its declared shape.
 */
interface VectorIndexSummary {
    dimensions?: number;
    field?: string;
    metadata?: ReadonlyArray<string>;
    metric?: "cosine" | "dot-product" | "euclidean";
    name: string;
    /** Most recent mutation Vectorize has finished indexing, from `describe()`. */
    processedUpToMutation?: string;
    table: string;
    /** Live vector count from `describe()`; absent when the binding is unreachable. */
    vectorsCount?: number;
}

/** One nearest-neighbour hit from a vector-index similarity query. */
interface VectorQueryMatch {
    id: string;
    metadata?: Record<string, unknown>;
    score: number;
}

/**
 * Introspect Vectorize indexes for the studio's vector browser. Built in the
 * worker entry from the generated `LUNORA_VECTOR_INDEXES` registry (Vectorize
 * cannot enumerate indexes at runtime) paired with the env bindings + the
 * schema's per-index embedders. `queryIndex` is optional: an index with no
 * embedder (a `select`-derived Shape B index, or a deployment that withholds the
 * embedder) lists but cannot be similarity-queried from the studio.
 */
interface VectorIntrospector {
    listIndexes: () => Promise<VectorIndexSummary[]>;
    queryIndex?: (options: { name: string; text: string; topK?: number }) => Promise<{ matches: VectorQueryMatch[] }>;
}

// The auth-admin contract (`AuthAdmin`, the wire-shape rows, capabilities) and
// its `/_lunora/admin/auth/*` routes live in `./auth-admin-routes`, keeping the
// whole user-management plane out of this file. Types are imported at the top
// and re-exported from the module's export block below.

/**
 * Cron controller handed to the worker's `scheduled()` entry by the Workers
 * runtime. `cron` is the exact trigger expression that fired (matched against
 * {@link WorkerOptions.crons} keys and {@link WorkerOptions.backupCron});
 * `scheduledTime` is the firing time in epoch-ms, used as the backup id so the
 * snapshot is named after the moment it represents rather than wall-clock skew.
 */
interface ScheduledControllerLike {
    cron: string;
    noRetry?: () => void;
    scheduledTime: number;
}

/**
 * A cron-trigger handler registered on {@link WorkerOptions.crons}. The worker's
 * `scheduled()` entry invokes the handler whose map key equals the firing
 * trigger's `cron` expression. Runs server-side with no end-user identity.
 */
type CronHandler = (controller: ScheduledControllerLike, env: unknown, context: ExecutionContextLike) => Promise<void> | void;

/** One forwarded queue message: the platform's opaque `body` plus its id. */
interface QueueForwardMessage {
    /** The platform's delivery attempt of the message, which a retry policy needs to see a last delivery. */
    attempts?: number;
    body: unknown;
    id: string;
}

/** A batch of queue messages forwarded to a tenant via `POST /_lunora/queue`. */
interface QueueForwardBatch {
    messages: ReadonlyArray<QueueForwardMessage>;
    queue: string;
}

/** Outcome of a forwarded batch: the ids to retry (everything else is acked). */
interface QueueForwardResult {
    retry?: ReadonlyArray<string>;
    /** The delay, in seconds, each retried id asked for; one absent here is retried at once. */
    retryDelays?: Readonly<Record<string, number>>;
}

/**
 * Process a batch of queue messages forwarded by the platform. WfP namespaced
 * Workers can't be queue consumers, so a platform-owned consumer fans batches in
 * here; return the ids to retry. Env-driven side effects
 * (sending mail, etc.) belong in the app's handler.
 *
 * `hold.holdSeconds` is set while the deployment is paused, and only for a
 * handler whose `WorkerOptions.queueHandlerHolds` is `true`, as
 * {@link TriggerTrace.holdSeconds} is for the native `queue()` entry: the handler
 * holds each message back that long instead of running it — a fresh delayed copy
 * sent through its own producer binding, then acked, so a long pause spends none
 * of the platform's delivery attempts.
 */
type QueueForwardHandler = (
    batch: QueueForwardBatch,
    env: unknown,
    context: ExecutionContextLike,
    hold?: { holdSeconds: number },
) => Promise<QueueForwardResult | undefined> | QueueForwardResult | undefined;

/**
 * The trigger's own trace, handed to a consumer so every function it dispatches
 * is a child of the trigger span instead of an unrelated root trace.
 */
interface TriggerTrace {
    /** Set while the deployment is paused: the consumer holds each message back this many seconds instead of running it. */
    holdSeconds?: number;

    /** W3C `traceparent` naming the trigger's SERVER span. */
    traceparent: string;
}

/**
 * A Cloudflare Queues push-consumer handler — the worker's `queue()` entry
 * forwards each delivered `MessageBatch` (typed `unknown` here to keep the
 * runtime decoupled from `@lunora/queue`'s structural batch type) along with the
 * invocation's own {@link TriggerTrace}.
 */
type QueueConsumerHandler = (
    batch: unknown,
    env: unknown,
    context: ExecutionContextLike,
    trigger: TriggerTrace,
    live: QueueLivePublisherLike,
    fetchImpl: typeof fetch | undefined,
) => Promise<void>;

/**
 * The publisher a queue consumer's `ctx.live` is. The Worker forwards it to the
 * shard (a consumer runs in the Worker, not in a shard); codegen passes it on only
 * for an app whose target serves live streams. Structural, so `@lunora/queue` types
 * its own copy and this package stays decoupled from it.
 */
interface QueueLivePublisherLike {
    publish: (topic: LiveTopicRefLike, payload: unknown, options?: { shardKey?: string }) => Promise<void>;
    revoke: (topic: LiveTopicRefLike, options: { reason?: string; shardKey?: string; userId: string }) => Promise<number>;
}

/** The live topic reference a publish is addressed with: `_generated/live.ts` hands it out, and the stream id rides in it. */
interface LiveTopicRefLike {
    readonly __lunoraLive: string;
    readonly topic: string;
}

/**
 * The origin a queue consumer's live publish is addressed to. A queue has no
 * request, so there is no origin to derive one from; the shard reads only the
 * pathname, so any fixed internal origin is correct.
 */
const QUEUE_LIVE_ORIGIN = "https://queue.lunora.internal";

/**
 * The publisher a worker built with `liveStreams: false` hands out where a working one would go. The shape is kept, so a handler that
 * calls `publish` still type-checks and runs, and the call rejects with a clear error instead of forwarding to a shard this target does
 * not serve.
 */
const unsupportedLivePublisher = (): { publish: () => Promise<never>; revoke: () => Promise<never> } => {
    const unsupported = (method: string) => () =>
        Promise.reject(
            new LunoraError(`ctx.live.${method} is unavailable: this worker does not serve live streams`, {
                code: "LIVE_STREAMS_UNSUPPORTED",
                status: 501,
            }),
        );

    return { publish: unsupported("publish"), revoke: unsupported("revoke") };
};

/**
 * The error a shard's live publish route refused with. The shard answers
 * `{ error: { code, message } }` at the status it chose (`FORBIDDEN_TOPIC` 403,
 * `BAD_REQUEST` 400, `PAYLOAD_TOO_LARGE` 413), so the Worker rethrows that code,
 * message and status rather than flattening them to `INTERNAL`. A body that is
 * not the shard's error shape keeps `INTERNAL`, but at the HTTP status when that
 * is an error (a platform 413 or 429 HTML page), else 500.
 */
const shardPublishRefusal = async (response: Response, topic: string, method: "publish" | "revoke" = "publish"): Promise<LunoraError> => {
    const fallback = new LunoraError(`ctx.live.${method} to "${topic}" failed with HTTP ${String(response.status)}`, {
        code: "INTERNAL",
        status: response.status >= 400 ? response.status : 500,
    });

    let body: { error?: { code?: unknown; message?: unknown } } | null;

    try {
        body = await response.json();
    } catch {
        return fallback;
    }

    const error = body?.error;

    if (typeof error?.code !== "string" || response.status < 400) {
        return fallback;
    }

    return new LunoraError(typeof error.message === "string" ? error.message : `ctx.live.${method} to "${topic}" was refused`, {
        code: error.code,
        status: response.status,
    });
};

/**
 * A single code-defined cron job, shaped like an entry of the generated
 * `LUNORA_CRONS` map. `functionPath` is the `"namespace:fn"` to run, `args` its
 * bound arguments, and `name` the human label from the `cronJobs()` builder.
 * Pass the whole `LUNORA_CRONS` map as {@link WorkerOptions.cronJobs}; the worker
 * dispatches each job on its firing trigger via the same authorized shard path
 * as the scheduler.
 */
interface CronJobDispatch {
    args?: Record<string, unknown>;
    functionPath?: string;
    name: string;
    shardKey?: string;

    /**
     * Set when the job targets a durable workflow instead of a function: the
     * workflow's export key (its generated class name), resolved off the Worker's
     * `ctx.exports` or `env`. On a firing trigger the worker starts a
     * NEW workflow instance (the {@link CronJobDispatch.args} become its
     * `params`) rather than dispatching {@link CronJobDispatch.functionPath} to a
     * shard. Mutually exclusive with `functionPath`.
     */
    workflow?: string;
}

/**
 * Structural view of a Cloudflare `Workflow` binding — just the `create` the
 * cron dispatcher needs to start an instance. Kept structural so the runtime
 * stays free of a hard dependency on `@lunora/workflow` / workers-types.
 */
interface WorkflowBindingLike {
    create: (options?: { id?: string; params?: Record<string, unknown> }) => Promise<unknown>;
}

/**
 * One scheduled cron invocation as the discovery endpoint surfaces it: a
 * {@link CronJobDispatch} flattened together with the `cron` expression that
 * fires it. Cloudflare exposes no runtime cron introspection, so the injected
 * `cronJobs` map is the only source of truth; the studio renders these read-only.
 */
interface CronJobInfo {
    args?: Record<string, unknown>;
    /** The compiled cron expression, e.g. `"0 9 * * *"`. */
    cron: string;
    functionPath?: string;
    name: string;
    shardKey?: string;
    /** The workflow's export key (its generated class name) when the job starts a durable workflow instead of a function. */
    workflow?: string;
}

/**
 * R2-like sink for scheduled backups. Structurally a subset of `@lunora/storage`'s
 * `R2BucketLike` (and of the raw R2 binding), so passing `env.BACKUPS` straight
 * through satisfies it. `put` writes the NDJSON snapshot and its manifest
 * sidecar; `list`/`delete` drive retention pruning when
 * {@link WorkerOptions.backupRetain} is set.
 */
interface BackupStore {
    delete: (key: string) => Promise<unknown>;

    /**
     * List objects under a prefix. `include: ["customMetadata"]` is how
     * retention tells its own snapshots from an operator's without a request
     * per object — R2 returns custom metadata on a listing only when asked, and
     * may return fewer than `limit` results when it is, which the cursor loop
     * already handles.
     */
    list: (options?: { cursor?: string; include?: ("customMetadata" | "httpMetadata")[]; limit?: number; prefix?: string }) => Promise<{
        cursor?: string;
        objects: ReadonlyArray<{ customMetadata?: Record<string, string>; key: string }>;
        truncated?: boolean;
    }>;
    put: (
        key: string,
        body: ArrayBuffer | ArrayBufferView | Blob | null | ReadableStream | string,
        // `sha256` (hex or bytes) is what makes R2 record a checksum for the
        // object; without it `list()`/`head()` report none and every later
        // integrity check degrades to comparing sizes. `customMetadata` carries
        // the marker retention prunes on.
        options?: { customMetadata?: Record<string, string>; httpMetadata?: { contentType?: string }; sha256?: ArrayBuffer | string },
    ) => Promise<unknown>;
}

/**
 * Health / readiness probe configuration (plan 177). Everything is optional; the
 * runtime always registers its default binding probes, so the endpoints work
 * with `health: {}` (or the field omitted). Nothing here is a secret — `appName`
 * / `appVersion` are the only strings echoed in the body, and per-check messages
 * are surfaced only under the `"admin"` posture.
 */
interface HealthOptions {
    /** Application name surfaced in the health body. Defaults to `"lunora"`. */
    appName?: string;
    /** Application version surfaced in the health body. Defaults to `"0.0.0"`. */
    appVersion?: string;

    /**
     * Auth posture. `"public"` (default) serves the probe unauthenticated with
     * per-check messages redacted; `"admin"` requires a valid admin bearer and
     * includes the (runtime-authored) messages.
     */
    auth?: "admin" | "public";
    /** Cache the computed report for this many ms so a frequent poller (or an unauthenticated flood) does not re-run every probe. Defaults to `5000` for the public posture and `0` (no cache) for the bearer-gated admin posture. */
    cacheTtlMs?: number;
    /** Skip the auto-registered D1 / R2 / queue / Hyperdrive binding probes (keep only the DO probe + `probes`). Defaults to `false`. */
    disableBindingProbes?: boolean;
    /** Extra bespoke probes appended to the auto-registered set (e.g. a downstream API reachability check). */
    probes?: ReadonlyArray<HealthProbe>;
}

/**
 * One registered device subscription as surfaced by the gated
 * `__lunora_admin__:listPushSubscriptions` admin RPC (backing the Studio
 * Notifications page). Structurally mirrors `@lunora/notify`'s
 * `PushSubscriptionDevice` — the runtime carries NO `@lunora/notify` dependency,
 * so the shape is declared here and matched by duck typing (the studio reuses the
 * canonical `@lunora/notify` type). Delivery secrets (Web Push `keys`, FCM
 * `token`) are never part of this shape.
 */
interface NotifySubscriptionDevice {
    /** Unix-ms creation time. */
    createdAt: number;
    /** Web Push service endpoint URL (web-push only). */
    endpoint?: string;
    /** Stable identifier used as the store key. */
    id: string;
    /** The delivery channel this subscription targets (`"web-push"` / `"fcm"`). */
    kind: string;
    /** Last delivery error message, when `lastStatus` is `failed`/`expired`. */
    lastError?: string;
    /** Unix-ms time of the most recent register/send touch. */
    lastSeenAt: number;
    /** Last-known delivery outcome (`"ok"` / `"failed"` / `"expired"`). */
    lastStatus?: string;
    /** Arbitrary app metadata (device name, locale, topics, …). */
    metadata?: Record<string, unknown>;
    /** Owning user id, or `null`/absent when anonymous. */
    userId?: null | string;
}

/**
 * The minimal read surface the worker needs off an `@lunora/notify` subscription
 * store to serve `__lunora_admin__:listPushSubscriptions`: just `list`. Codegen
 * binds this from the app's `defineNotify({ store })` (`store(env)`), so the
 * worker reads registered devices through the very store the handlers write to.
 * Structural (not a `@lunora/notify` import) to keep the runtime dependency-free.
 */
interface NotifySubscriptionStoreLike {
    /**
     * List stored subscriptions, optionally narrowed by `filter`. The parameter
     * type EXACTLY MIRRORS `@lunora/notify`'s `SubscriptionFilter` (the runtime
     * carries no `@lunora/notify` dependency, so it is re-declared structurally):
     * an identical shape keeps a concrete `SubscriptionStore` assignable here under
     * `strictFunctionTypes` (contravariant parameter), while letting the RPC push
     * `{ kind, userId, limit }` DOWN to the store so a large device table is
     * filtered + bounded server-side (indexed in the D1 store) instead of
     * list-all-then-filter-in-memory. `filter` is optional, so an existing caller
     * that lists everything is unaffected.
     */
    list: (filter?: NotifySubscriptionFilter) => Promise<ReadonlyArray<NotifySubscriptionDevice & { keys?: unknown; token?: unknown }>>;
}

/**
 * Structural mirror of `@lunora/notify`'s `SubscriptionFilter` — kept byte-for-byte
 * compatible (same optional fields, same `kind` union) so threading it through
 * {@link NotifySubscriptionStoreLike} does NOT change that cross-package contract's
 * assignability. See the note on {@link NotifySubscriptionStoreLike.list}.
 */
interface NotifySubscriptionFilter {
    /** Restrict to a delivery kind. */
    kind?: "fcm" | "web-push";
    /** Cap the number of rows returned (a server-side `LIMIT`). */
    limit?: number;
    /** Restrict to a single owning user. */
    userId?: null | string;
}

/**
 * The caller a {@link WorkerOptions.authorizeShard} decision is made for.
 *
 * Every value that reaches this gate originates OUTSIDE the trust boundary — an
 * RPC, a REST call, a WebSocket upgrade, an in-process `serverQuery`. Dispatch
 * that originates INSIDE it (a firing cron, a scheduler job) never reaches the
 * gate at all, so `identity: null` means exactly one thing here: an
 * unauthenticated end user.
 */
interface ShardCaller {
    /**
     * The app a verified service-call token named, when the request arrived over a service binding from an app listed
     * in `incomingCalls`; unset on every other request. Such a call has no end user, so `identity` is `null`: an
     * `authorizeShard` that wants to admit a named app to a named shard reads this.
     */
    caller?: ServiceCaller;

    /**
     * The function being called, where the transport names one: the RPC envelope
     * (single, batch, REST, `serverQuery`), the scheduler's target and a `ctx.run*`
     * on a named shard. Unset on a path that names none (a WebSocket upgrade, a live
     * publish, `fetchShard`), so a gate keyed on it must refuse those callers.
     */
    functionPath?: string;
    /** The identity `resolveIdentity` produced for this request, or `null` when the caller is unauthenticated. */
    identity: ResolvedIdentity | null;
    /** The shard the caller named (when the request named none, the one {@link WorkerOptions.shardForCaller} gives, else the default shard). */
    shardKey: string;
}

/** The caller {@link WorkerOptions.shardForCaller} picks a shard for: {@link ShardCaller} without the call itself. */
type ShardOwner = Pick<ShardCaller, "caller" | "identity">;

interface WorkerOptions {
    /**
     * An additional, async authorization gate for the `/_lunora/admin/*` plane
     * (the Studio's HTTP + WS endpoints), OR-ed with the static {@link WorkerOptions.adminToken}
     * bearer. When it resolves `true` for a request, that request is treated as
     * admin-authorized even without the bearer; when it resolves `false` (or is
     * unset) the bearer remains the only path. Evaluated once per admin request
     * and never on the RPC/WebSocket data hot path.
     *
     * The intended producer is `@lunora/cloudflare-access`'s `accessAdminGate(...)`,
     * which verifies the request's `Cf-Access-Jwt-Assertion` JWT and applies an
     * `isAdmin(claims)` predicate — so the Studio can sit behind Cloudflare Access
     * instead of (or alongside) a shared admin token. It needs no `env` binding
     * (verification is static team-domain/aud config + the remote JWKS), so it
     * composes without threading async through every admin route.
     *
     * The second argument is the request's `ExecutionContext`, carrying
     * `context.access` when the Access policy is attached to the Worker rather
     * than to a hostname. It is `undefined` when the host supplied no context.
     */
    adminGate?: (request: Request, context?: ExecutionContextLike) => boolean | Promise<boolean>;

    /**
     * The `AdminRevocationDO` namespace (`env.ADMIN_REVOCATIONS`). Records which named admin tokens
     * were revoked outside the default shard's database, so a point-in-time restore of that shard
     * cannot bring a revoked token back. Codegen binds it for every app; without it no named admin
     * token can be created and any that exist are refused.
     */
    adminRevocations?: ShardNamespaceLike;

    /**
     * Admin bearer token expected by the export/import endpoints. When unset,
     * the endpoints respond with `ADMIN_FORBIDDEN` — the same posture the
     * per-shard admin gate uses.
     */
    adminToken?: string;

    /**
     * The generated class names of the app's agent workflows (`SupportAgentWorkflow`).
     * Codegen wires it. A scheduled job that starts one of them gets its run shard and owner
     * (`AgentRunInput.shardKey` / `owner`) from the scheduler record, never from the job's
     * args: the record's `shardKey` and `runOwner` are stamped server-side from the scheduling
     * shard and user and signed with the dispatch, while the args may carry a public
     * mutation's client input. A plain workflow's params are passed through untouched.
     */
    agentWorkflows?: ReadonlyArray<string>;

    /**
     * The Workers `AI` binding backing the studio's chat assistant (the
     * `__lunora_admin__:aiChat` admin RPC). Served HERE at the worker rather than
     * on a shard because the DO's admin dispatch is single-threaded and a
     * conversation would hold it open — see `ai-chat-rpc.ts`. Pass `env.AI`; left
     * unset it falls back to the request's `env.AI`. With neither, a turn degrades
     * with reason `no-ai-binding`, which hides the panel;
     * a caller without a valid admin bearer always gets `ADMIN_FORBIDDEN` first
     * (default-closed).
     *
     * The one-shot assistant RPCs stay on the shard, reading the binding and
     * level from `env` there; only `aiOptInLevel: "disabled"` is applied to them
     * at the worker, so turning the assistant off in code turns them off too.
     */
    aiChatBinding?: AiRunBinding;

    /**
     * How much of this deployment the studio's chat assistant may read.
     *
     * `"schema"` (the default) lets it read table and column NAMES; `"schema_and_log"`
     * adds recent log lines; `"schema_and_log_and_data"` adds reading rows with
     * `runSql`; `"disabled"` turns the assistant off entirely. Codegen passes
     * `env.LUNORA_AI_OPT_IN` (and so does the worker, when this is left unset), so
     * this is a wrangler var rather than a code change.
     *
     * Deliberately server-side: a level the browser could pick would not be a gate,
     * so nothing about it is read off the request. `DEFAULT_AI_OPT_IN_LEVEL` in
     * `shared/ai-chat.ts` states why the default is the conservative one.
     *
     * Typed as the closed union so a hand-written typo is a compile error. The
     * runtime still validates: codegen passes `env.LUNORA_AI_OPT_IN`, which is
     * genuinely `unknown`, and anything unrecognised falls back to the default
     * rather than the top tier — so a typo in the var fails closed too.
     */
    aiOptInLevel?: AiOptInLevel;

    /**
     * Opt into an authorization-open posture for sharded and fan-out access.
     *
     * By default (this flag unset/`false`) the runtime FAILS CLOSED per
     * operation: naming a non-default shard (a potential cross-tenant hop) is
     * rejected with a `403` (`FORBIDDEN_SHARD`) unless
     * {@link WorkerOptions.authorizeShard} is configured, and a fan-out
     * envelope is rejected (`FORBIDDEN_FANOUT`) unless
     * {@link WorkerOptions.authorizeFanOut} is. Set this to `true` to allow
     * such requests from any caller (including unauthenticated ones) —
     * appropriate only when every table is protected by per-row RLS. The
     * runtime then emits a single `console.warn` so the open posture stays
     * visible in logs. The flag is consulted per operation: it has no effect
     * on an operation whose own `authorize*` callback is configured (that
     * callback gates directly), but configuring only one of the two callbacks
     * does NOT cover the other operation.
     *
     * NOTE: this is a behaviour change from earlier alphas, where the same
     * situation was warn-once-then-allow. Apps that relied on client-chosen
     * shard keys without an `authorize*` callback must set this flag explicitly.
     */
    allowUnauthenticatedShardAccess?: boolean;

    /**
     * Replay `.global()` (D1) CDC changes for the admin apply endpoint
     * (point-in-time recovery). When omitted, apply covers only shard-local tables.
     */
    applyGlobals?: GlobalCdcApplyFunction;

    /**
     * Runs the SQL migration files `lunora migrate apply` sends (`POST /_lunora/admin/sql-migrations`). Codegen sets it
     * for a D1 global plane. Absent, the route refuses, since a file that drops a table has no binding to run against.
     */
    applySqlMigrations?: SqlMigrationApplier;

    /**
     * Loads the generated architecture manifest (module catalog + static call
     * graph). Codegen emits `_generated/architecture.ts` once the app declares a
     * module (`lunora/<dir>/module.ts`) and the generated app passes
     * `() => import("./architecture.js").then((m) => m.architecture)`. Served
     * verbatim at the admin-gated `GET /_lunora/admin/architecture` for the
     * studio's Architecture view; omitted, the route answers an empty manifest.
     *
     * A loader, not the document: the manifest grows with the app, and only that
     * route reads it. The worker calls it on the route's first authorized request
     * and keeps the result, so no other request evaluates the module.
     */
    architecture?: () => Promise<unknown>;

    /**
     * The auth user-management plane backing the studio's users dashboard:
     * browse via `GET /_lunora/admin/auth/users` + `/sessions`, and (when the
     * implementation provides the optional mutations) create/ban/role/revoke/
     * delete/impersonate via the matching admin-gated `POST /_lunora/admin/auth/*`
     * routes. Wire it with `@lunora/auth`'s `createAuthAdmin(auth)`. Omit it and
     * every `/auth/*` endpoint responds `AUTH_NOT_CONFIGURED`.
     */
    authAdmin?: AuthAdmin;

    /**
     * The auth/security audit read plane backing the studio's "Security / audit"
     * page (the `__lunora_admin__:getAuthAuditLog` admin RPC). The audit trail
     * lives in the auth D1 database (via `@lunora/auth`'s `SqlExecutor`), not in a
     * shard's DO SQLite, so — unlike the other `__lunora_admin__:*` ops — the RPC
     * is served here at the worker, admin-gated, through this reader. Wire it with
     * `@lunora/auth`'s `createAuthAuditReader(d1Executor(env.DB))`. Omit it and the
     * RPC responds `AUTH_AUDIT_NOT_CONFIGURED`; a caller without a valid admin
     * bearer always gets `ADMIN_FORBIDDEN` first (default-closed).
     */
    authAuditReader?: AuthAuditReader;

    /**
     * Where the `/_lunora/admin/auth/*` mutations are recorded: each successful one writes a row to the same
     * "Security / audit" trail {@link WorkerOptions.authAuditReader} serves, naming the acting admin token
     * (`admin:root`, or `admin:token:<tokenName>` for a named token). The admin plane calls better-auth's adapter
     * directly, so the better-auth audit hook never sees these operations. Wire it with `@lunora/auth`'s
     * `createAuthAuditWriter(d1Executor(env.DB), auth)`, which also applies the audit hook's `retention` and
     * `onRecord`. Omit it and the admin plane records nothing; a failed write is logged and does not fail the operation.
     * A revoke or delete of one row answers 404 when nothing matches and records nothing; revoking all of a user's
     * sessions is recorded even when there were none.
     */
    authAuditWriter?: AuthAuditWriter;

    /**
     * Base path the auth routes are mounted under (default `/api/auth`). Used
     * to classify which inbound paths are auth ATTEMPTS for the app-level
     * auth-failure SLO signal (PLAN3 §2.3) — see {@link WorkerOptions.authHandler}.
     * Only meaningful alongside `authHandler`.
     */
    authBasePath?: string;

    /**
     * The auth tables that live outside the schema (better-auth's tables in the auth
     * D1 database, or the DO-backed auth object's), read and written by the admin
     * export / import as the `$auth` section — so a backup, restore and eject carry
     * users and accounts with the app's own tables. Never signed-in sessions,
     * one-time tokens or the auth audit log: users sign in again after a restore,
     * and a replace clears the sessions and tokens. Codegen wires it for
     * both auth modes. Omit it and the export has no auth section, and an import's
     * `$auth` rows are reported as `AUTH_NOT_CONFIGURED`.
     */
    authData?: AuthDataPort;

    /**
     * Optional prebound `@lunora/auth` handler for the OAuth discovery documents
     * that live OUTSIDE the auth base path — the RFC 9728 protected-resource
     * metadata of an `mcp({ resource })` and the RFC 8414 authorization-server
     * metadata of the issuer (`handleAuthDiscoveryRequest(auth, …)`, or
     * `createDoAuthWiring(...).discoveryHandler` for DO-backed auth). It returns a
     * `Response` for one of the exact paths it derives and `undefined` otherwise.
     *
     * Unlike {@link WorkerOptions.authHandler} it is the LAST matcher, consulted
     * only for a request every other route missed: no explicit route, no
     * reserved endpoint, and either no {@link WorkerOptions.httpRouter} or a
     * router answer of 404. So an app that already serves these paths itself keeps
     * serving them, and the documents never shadow an app route. Which methods it
     * answers is the handler's call (`@lunora/auth`'s answers `GET`/`HEAD` only).
     */
    authDiscoveryHandler?: (request: Request) => Promise<Response | undefined>;

    /**
     * Optional prebound `@lunora/auth` handler (`handleAuthRequest(auth, …)`
     * with its `auth` argument already bound) the worker dispatches BEFORE its
     * own routing — auth runs as a top-level `/api/auth/*` route, not through
     * lunora functions. It returns a `Response` for an auth route and
     * `undefined` to let the request fall through to the worker.
     *
     * Wiring it here (rather than in the host entry) lets the runtime instrument
     * it for the app-level auth-failure SLO (PLAN3 §2.3): after the handler
     * answers a genuine auth ATTEMPT route (sign-in / sign-up / callback under
     * {@link WorkerOptions.authBasePath}), the worker fires a fire-and-forget
     * `recordAuthEvent` against the root shard via `ctx.waitUntil` — classifying
     * the outcome by status (`≥ 400` ⇒ `fail`). The recording never blocks or
     * fails the auth response, and is skipped silently when no admin token or
     * shard namespace is configured (the SLO signal is simply absent).
     *
     * Omit it and the host keeps calling `handleAuthRequest` itself; the SLO
     * signal is then absent but auth behaves identically.
     */
    authHandler?: (request: Request, context: ExecutionContextLike) => Promise<Response | undefined>;

    /**
     * Copies DO-backed auth from its un-pinned object into the jurisdiction-pinned
     * one, and later purges the un-pinned copy. Serves the admin-gated
     * `copyAuthToJurisdiction` and `purgeUnpinnedAuth` admin RPCs at the worker (the
     * auth objects are not shards). Codegen wires `@lunora/auth`'s
     * `createDoAuthWiring(...).jurisdictionMove`, which exists only once the app pins
     * auth to a jurisdiction. Omit it and both RPCs respond `AUTH_MOVE_NOT_CONFIGURED`.
     */
    authJurisdictionMove?: AuthJurisdictionMove;

    /**
     * Optional table-level authorization callback for fan-out RPC envelopes.
     * Called after `resolveIdentity` and before `coordinator.fanOut` walks
     * the registry. Returning `false` rejects the request with 403
     * `FORBIDDEN_FANOUT`. When unset, fan-out is denied by default
     * whenever {@link WorkerOptions.authorizeShard} is configured — fan-out is a
     * privileged operation (it dispatches the caller's function across
     * every live shard for the table) and a per-shard gate is not
     * sufficient to authorize it. Apps that need client-driven fan-out
     * must opt in explicitly via this callback.
     *
     * SCOPE: this gate is TABLE-granular — it decides whether the caller may fan
     * this function out over this table at all, never which ROWS come back. Row
     * filtering is RLS's job and stays RLS's job on the fan-out path too: the
     * reserved `__lunora_relation__:read` hop carries the child's read policy as
     * data (`where` + `relationPolicies`) so each shard applies it. Do not read
     * an `authorizeFanOut: () => true` as "this caller may see every row".
     *
     * The reserved `__lunora_relation__:*` paths (a `.global()` parent loading a
     * shard-local child) never reach this callback. The app's own shard signs that
     * hop (with `LUNORA_SCHEDULER_SECRET` when set, else a key the deployment mints
     * for itself) and the worker serves only a body so signed; a client-built envelope is refused with 403
     * whatever this returns. So reverse relations need no anonymous-caller
     * allowance here, and a generic gate cannot admit a forged one.
     */
    authorizeFanOut?: (identity: ResolvedIdentity | null, table: string, functionPath: string, caller?: ServiceCaller) => boolean | Promise<boolean>;

    /**
     * Optional per-shard authorization callback for CLIENT-ORIGINATED access.
     * Called from the RPC, REST, in-process `serverQuery`, and WebSocket-upgrade
     * paths after `resolveIdentity` has produced an identity but before the
     * request is forwarded to the named shard. Returning `false` (or a promise
     * resolving to `false`) rejects the request with a 403 `FORBIDDEN_SHARD`.
     * When unset, naming a non-default shard is default-denied unless the worker
     * opts into open access with `allowUnauthenticatedShardAccess: true`.
     *
     * SCOPE — this is a gate on CALLERS, so it only ever runs where there is one.
     * Server-initiated dispatch (a firing cron, a scheduler job) does NOT pass
     * through it: those originate inside the trust boundary (the worker's own
     * `scheduled()` handler, or the HMAC/admin-bearer-gated scheduler endpoint,
     * which authenticates first), and they carry no end-user identity to judge.
     * The reserved `__lunora_admin__:*` RPCs are exempt for the same reason.
     * A gate that sees `identity: null` is therefore always looking at an
     * anonymous END USER, and `({ identity }) => identity?.userId !== undefined`
     * is a correct, complete gate — it cannot starve the scheduler.
     *
     * Note: this callback does NOT gate fan-out envelopes — fan-out
     * targets every live shard for a table and must be authorized at the
     * table level via {@link WorkerOptions.authorizeFanOut}. Configuring this callback
     * without `authorizeFanOut` causes fan-out envelopes to be denied by
     * default.
     */
    authorizeShard?: (caller: ShardCaller) => boolean | Promise<boolean>;

    /**
     * Cron expression that triggers the built-in backup. When set alongside
     * {@link WorkerOptions.backupStore} and {@link WorkerOptions.adminToken}, the
     * worker's `scheduled()` entry runs a full export and writes an NDJSON
     * snapshot + manifest sidecar to the backup store whenever a cron trigger
     * with this exact expression fires. Must match an entry in the worker's
     * wrangler `triggers.crons` (and the string is compared verbatim). Omit it
     * and no automatic backup runs.
     *
     * A **string literal** here is discovered by codegen and written into
     * `triggers.crons` by `lunora deploy` / the dev server. A value it cannot
     * read statically — a variable, or one supplied through `.extend((env) => ({
     * … }))` — needs the trigger entry added by hand; it will not be removed,
     * because the reconciler only clears entries it recorded as its own.
     */
    backupCron?: string;

    /**
     * Key prefix the scheduled backup writes under (default `"backups/"`). The
     * NDJSON object lands at `<prefix>lunora-backup-<id>.ndjson` and its manifest
     * at the same key plus `.manifest.json`.
     */
    backupPrefix?: string;

    /**
     * Retention window for scheduled backups: the newest N snapshots under
     * {@link WorkerOptions.backupPrefix} are the ones considered current. Omit
     * (or `0`) to treat every backup as current.
     *
     * **Reporting only — this never deletes.** Each run logs how many snapshots
     * sit past the window and points at `lunora backup prune`, which is the only
     * thing that removes one (and which confirms first). A bucket therefore
     * grows until someone prunes it. Said explicitly because the name reads like
     * the opposite, and because a backup deleted by a cron nobody was watching
     * is not a failure mode this should ever have.
     */
    backupRetain?: number;

    /**
     * R2-like store the scheduled backup writes snapshots to. Pass the bound R2
     * bucket (`env.BACKUPS`) directly — its shape satisfies {@link BackupStore}.
     * Without it (or without {@link WorkerOptions.backupCron}) no automatic
     * backup runs.
     */
    backupStore?: BackupStore;

    /**
     * Table allowlist for the scheduled backup. Omit to back up every table
     * (shard-local + `.global()`). Mirrors the export endpoint's `tables`.
     *
     * "Every table" needs {@link WorkerOptions.listSchemaTables}; without it the
     * backup reaches only the default shard. Export warns when that happens.
     */
    backupTables?: ReadonlyArray<string>;

    /**
     * Code-defined cron jobs keyed by cron expression — pass the generated
     * `LUNORA_CRONS` map directly. On a firing trigger the worker runs every job
     * listed under the matching expression by dispatching its `functionPath`/`args`
     * to the shard, server-side, through the same authorization as the scheduler.
     * Runs alongside any {@link WorkerOptions.crons} handler and the backup.
     */
    cronJobs?: Record<string, ReadonlyArray<CronJobDispatch>>;

    /**
     * Cron-trigger handlers keyed by their exact cron expression. The worker's
     * `scheduled()` entry dispatches the handler whose key equals the firing
     * trigger's `cron`. Independent of the built-in backup — a handler keyed on
     * the same expression as {@link WorkerOptions.backupCron} runs alongside it.
     *
     * Quoted keys of an object literal here are discovered by codegen and
     * written into wrangler's `triggers.crons`; a computed key (`[env.SWEEP]:`)
     * or a spread map needs its trigger entry by hand, on the same terms as
     * {@link WorkerOptions.backupCron}.
     */
    crons?: Record<string, CronHandler>;

    /**
     * Default shard key used when an envelope omits one. For an app that keeps
     * each caller's rows on a shard of their own, see {@link WorkerOptions.shardForCaller}.
     */
    defaultShardKey?: string;

    /**
     * The Worker's `env` these options were built from. Read only to decide
     * whether a jurisdiction pin the runtime cannot honour may be skipped: it can
     * be in a development environment (`WORKER_ENV=development`, which `lunora dev`
     * and the Vite plugin set), never in a deployed one. Codegen passes it whenever
     * the schema declares a jurisdiction. Without it the pin is strict.
     */
    env?: unknown;

    /**
     * Durable per-shard cursor store for the continuous CDC export tap (plan 170),
     * mirroring the CDC-in `__lunora_source_cursor` watermark. Build a KV-backed
     * one with `createKvCursorStore(env.CDC_CURSORS)`. Required (alongside
     * {@link WorkerOptions.exportSinks}) for the `POST /_lunora/admin/export-tap/run`
     * drain route; absent → the route reports `EXPORT_TAP_NOT_CONFIGURED`.
     */
    exportCursorStore?: ExportCursorStore;

    /**
     * Stream `.global()` rows for the admin export endpoint. When omitted,
     * the export endpoint covers only shard-local tables.
     */
    exportGlobals?: GlobalExportFunction;

    /**
     * Named continuous-export sinks (plan 170) the CDC tap drains the op-log change
     * feed to. Build with `webhookSink({...})`, `r2Sink({...})`, or a custom
     * `defineExportSink({...})`. Paired with {@link WorkerOptions.exportCursorStore}
     * to enable the `POST /_lunora/admin/export-tap/run` drain route (at-least-once,
     * ordered per shard, resumable). Absent / empty → the route reports not-configured.
     */
    exportSinks?: Record<string, ExportSink>;

    /**
     * The generated `LUNORA_FUNCTIONS` map (from `_generated/functions.ts`). When
     * set, the worker exposes the admin-gated `GET /_lunora/admin/functions`
     * endpoint the studio uses to auto-discover queries/mutations/actions
     * (internal functions are filtered out). Omit it and the endpoint responds
     * `FUNCTIONS_NOT_CONFIGURED`.
     */
    functions?: FunctionRegistryLike;

    /**
     * The `.global()` tables of the schema that hold auth data (better-auth's tables, declared with
     * `authTables(...)` or by hand), with any former name a `.renamedFrom()` gives them. They travel through the
     * admin export, import, change feeds, apply and table browser as ordinary rows, so a named admin token is
     * refused them there, as it is the `$auth` section. Codegen wires it; a hand-written worker that declares
     * auth tables sets it from `declaredAuthTables` (`@lunora/auth`). Omitted, no table is treated as auth data.
     */
    globalAuthTables?: ReadonlyArray<string>;

    /**
     * Read-only introspector for `.global()` (D1) tables, backing the data
     * browser's global mode via `GET /_lunora/admin/global/tables` and
     * `/_lunora/admin/global/table`. Build it from `@lunora/d1`'s
     * `listGlobalTables` / `readGlobalTablePage`. Omit it and those endpoints
     * respond `GLOBALS_NOT_CONFIGURED`.
     */
    globalIntrospector?: GlobalIntrospector;

    /**
     * Health / readiness probe configuration (plan 177). When present (or left as
     * the default — probes are always registered), the worker serves
     * `GET /_lunora/health` (aggregate; `503` when a critical dependency is down)
     * and `GET /_lunora/health/ready` (readiness gate). The runtime auto-registers
     * probes for the shard Durable Object (reachability, critical), any D1 binding
     * (`SELECT 1`, critical), and R2 / queue / Hyperdrive bindings (presence,
     * non-critical); `probes` adds bespoke checks. The body never leaks secrets —
     * see {@link HealthOptions}.
     */
    health?: HealthOptions;

    /**
     * Router for HTTP actions (`httpRouter()` from `@lunora/server`, a hono app).
     * Consulted for requests that miss the explicit {@link WorkerOptions.routes}
     * map and the internal `/_lunora/*` endpoints. The runtime builds the action
     * context, injects it on the `__lunoraCtx` env binding, and dispatches via
     * `httpRouter.fetch`; matched handlers reach the data layer through
     * `ctx.run*`, which forward to the shard. An unmatched request returns hono's
     * own 404 (a path-match with the wrong verb is a 404, not a 405).
     */
    httpRouter?: HttpRouterLike;

    /**
     * The declared identity claim contract (`defineIdentity(...)` from
     * `@lunora/server`), passed by the generated worker entry. When present, the
     * worker validates every `resolveIdentity` result against it at the trust
     * boundary (on the public data paths — RPC / WebSocket / HTTP-action /
     * server-query, never the admin path) *before* the claims become `ctx.auth`.
     * A resolver output that violates the contract is downgraded to anonymous or
     * rejected with a `401`, per the contract's `onInvalid`. Omitted → no
     * validation, and the identity stays the historical untyped claim bag.
     */
    identity?: IdentityContractLike;

    /**
     * Insert `.global()` rows for the admin import endpoint. When omitted,
     * rows targeting global tables are reported as hard errors.
     */
    importGlobals?: GlobalImportFunction;

    /**
     * Stage and commit `.global()` rows for a replace import. When omitted, a
     * replace import whose scope holds a `.global()` table is refused.
     */
    importGlobalsStaging?: GlobalImportStaging;

    /**
     * Set when `importGlobals` honours a row's `op: "delete"`. An import that
     * carries global delete rows is refused unless this is set: an importer that
     * ignores the op would read the row as an insert, report its `_id` as a
     * conflict and keep the row the caller asked to remove.
     */
    importGlobalsSupportsDelete?: boolean;

    /**
     * Set when `importGlobals` honours `dryRun` and writes nothing for it. A dry
     * run (`?dryRun=true`) that targets global rows is refused unless this is
     * set, because an importer written before the flag existed would ignore it
     * and insert the rows.
     */
    importGlobalsSupportsDryRun?: boolean;

    /**
     * Set when `importGlobals` honours `onConflict: "replace"`. A replace import
     * (`?onConflict=replace`) that targets global rows is refused unless this is
     * set: an importer that ignores the mode would report every existing row as
     * a conflict and leave it unchanged, which is the rollback the caller asked
     * to undo.
     */
    importGlobalsSupportsReplace?: boolean;

    /**
     * Which apps may call this one over a service binding. When set, a request carrying a valid signed call token
     * (`x-lunora-call-token`) from a listed app is served with `ctx.caller` set to that app, and never with a user:
     * the token's `authorization` and `cookie` siblings are dropped and the identity resolver is not run. A token
     * that does not verify, or names an app not listed, refuses the whole request. Unset (the default), the header
     * is not read at all.
     *
     * The accepted apps' public keys come from the `LUNORA_SERVICE_CALLER_KEYS` variable; with none, every token is
     * refused. Emitted by codegen from `incomingCalls` in `lunora.config`.
     */
    incomingCalls?: IncomingCallsOptions;

    /**
     * Restrict every Durable Object this worker reaches — shard DOs, the
     * scheduler DO, the fan-out coordinator, subscriptions — to a Cloudflare
     * data-residency jurisdiction (`"eu"`, `"us"`, `"fedramp"`). The runtime
     * derives a jurisdiction-pinned subnamespace from {@link WorkerOptions.shardDO},
     * {@link WorkerOptions.schedulerDO}, and each {@link WorkerOptions.voiceAgents}
     * namespace once, so all routing inherits it.
     *
     * Fail-closed: if the bound namespace does not expose `.jurisdiction()`
     * (an older `@cloudflare/workers-types`), the worker throws rather than
     * silently routing to the un-pinned global namespace.
     *
     * Omit it to follow the jurisdiction the app declared on its schema
     * (`declareAppJurisdiction`, which the generated worker calls): a hand-written
     * worker then reaches the same objects as the generated one. With none declared,
     * the namespaces are used un-pinned. Pass `false` to keep the un-pinned
     * namespaces even though the app declared a jurisdiction.
     *
     * ⚠️ Set once, before the first deploy — changing it strands data. A DO name
     * maps to a *different* ID per jurisdiction, so toggling this on an existing
     * deployment makes every shard/scheduler call resolve to a new, empty DO; the
     * prior data stays in the old jurisdiction and is unreachable (no in-place
     * migration). Usually set via the schema's `.jurisdiction(...)`, which codegen
     * threads here.
     *
     * The one exception is development. The local runtime (workerd) throws "not
     * implemented" from `.jurisdiction()`; when that happens and {@link WorkerOptions.env}
     * names a development environment, the worker runs un-pinned and logs one line per isolate.
     * A deployed worker never does: the same error there propagates. Set
     * `LUNORA_JURISDICTION_STRICT=1` on `env` to fail in development too.
     * @see https://developers.cloudflare.com/durable-objects/reference/data-location/
     */
    jurisdiction?: DurableObjectJurisdiction | false;

    /**
     * Introspector for Workers KV namespaces, backing the studio's KV browser
     * via `GET /_lunora/admin/kv/namespaces`, `GET /_lunora/admin/kv/keys`,
     * `GET|PUT|DELETE /_lunora/admin/kv/value`. Build it from the env's bound
     * KV namespaces with `createKvIntrospector` from `@lunora/bindings/kv`.
     * Omit it and those endpoints respond `KV_NOT_CONFIGURED`.
     */
    kvIntrospector?: KvIntrospector;

    /**
     * Every table the schema declares, in no particular order. Codegen fills this
     * in from the same generated `schema` object that backs
     * {@link WorkerOptions.resolveTableSharding}.
     *
     * Export uses it to answer "every table" with a real list. Shard discovery is
     * driven by the table list — the coordinator unions each named table's live
     * shard keys — so an export that names no tables discovers no shards. Before
     * this existed, `lunora export` with no `--tables`, and the scheduled backup
     * with `backupTables` omitted (documented as "back up every table"), wrote a
     * file containing only `.global()` D1 rows and no shard-local rows at all.
     *
     * Optional so a hand-written worker still runs; absent, export falls back to
     * the default shard, which covers a single-DO deployment but cannot reach the
     * other DOs of a `.shardBy(...)` one.
     */
    listSchemaTables?: () => ReadonlyArray<string>;

    /**
     * The `"METHOD path"` keys of the declared live-stream routes served by `httpRouter`. They are dispatched ahead of
     * {@link WorkerOptions.routes}, so an explicit route at one of those keys can not shadow a declared stream.
     */
    liveStreamRoutes?: ReadonlyArray<string>;

    /**
     * Whether the target serves live topic streams. Defaults to `true`. `false` keeps
     * `ctx.live` on the HTTP action context and on a direct queue consumer, but its `publish`
     * rejects with `LIVE_STREAMS_UNSUPPORTED`, so no publish reaches a shard with no subscriber
     * to reach. Codegen sets it from the target's capability matrix.
     */
    liveStreams?: boolean;

    /**
     * Codegen's lazy-registry loader: resolves a `functions` stub to the live
     * registered function. Only an op that reads what the module itself carries
     * (`fn.rls` for `__lunora_admin__:explainAccess`) needs it; without it the
     * entry in `functions` is read as it is.
     */
    loadFunction?: (functionPath: string) => Promise<FunctionRegistryEntry | undefined>;

    /**
     * The durable log archive's read config — the R2 Data Catalog (Iceberg)
     * table `pipelineLogSink` writes to, so the studio Logs panel's Archive feed
     * (and the `/_lunora/admin/logs/archive` route) can read it back via R2 SQL.
     * The R2 SQL credentials come from `env` (`R2_SQL_ACCOUNT_ID` / `R2_SQL_TOKEN`
     * / `R2_SQL_BUCKET`); this only names the table (+ optional namespace / column
     * overrides). Absent → the Archive feed reports "not configured".
     */
    logArchive?: LogArchiveConfig;

    /**
     * The `@lunora/notify` device-subscription store, bound from the request
     * `env` by codegen from the app's `lunora/notify.ts` `defineNotify({ store })`.
     * Backs the gated `__lunora_admin__:listPushSubscriptions` admin RPC (the
     * Studio Notifications page): the worker reads registered devices — endpoint /
     * kind / last-send status / delivery errors — through the SAME store the
     * handlers register into. Delivery secrets (Web Push keys, FCM token) are
     * stripped before the devices leave the worker. Absent (no store configured)
     * ⇒ the RPC returns an empty device list rather than erroring.
     */
    notifySubscriptionStore?: NotifySubscriptionStoreLike;

    /**
     * Optional telemetry sink. When supplied, the worker emits one
     * `onRpc` event per dispatched RPC (single-shard forward or fan-out)
     * with duration / ok / error / shardKey or fanOut metadata. Sink
     * throws are swallowed so a faulty adapter cannot break user-facing
     * dispatch. See {@link ObservabilitySink}.
     */
    observability?: ObservabilitySink;

    /**
     * Loads the generated OpenAPI 3.1 document from the codegen-emitted module:
     * `() => import("./lunora/_generated/openapi").then((m) => m.openApiSpec)`.
     * A Worker can't read the `_generated/openapi.json` file at runtime, so
     * codegen also emits `openapi.ts` (the same document inlined as
     * `export const openApiSpec`) for exactly this wiring — it regenerates on
     * every `lunora/` change so the spec stays live.
     *
     * A loader, not the document: the spec grows with the app (hundreds of KiB in
     * a large one), and only the admin route reads it. Pass a dynamic `import()`
     * so the bundler keeps it out of the entry chunk. The worker calls it on the
     * route's first authorized request and keeps the result.
     *
     * When set, the worker exposes the admin-gated `GET /_lunora/admin/openapi`
     * endpoint the studio's API-reference view renders. The runtime does
     * NOT assemble or validate the spec — it serves what the host injects verbatim.
     * Omit it and the endpoint returns an empty-but-valid OpenAPI 3.1 document
     * (no paths), so the studio shows a "not configured" state rather than erroring.
     */
    openApiSpec?: () => Promise<unknown>;

    /**
     * Loads the generated OpenRPC 1.x document from the codegen-emitted module:
     * `() => import("./lunora/_generated/openrpc").then((m) => m.openRpcSpec)`
     * (only emitted when the project opts into `apiSpec: "openrpc"` or
     * `"both"`). Like `openApiSpec`, codegen inlines the document into
     * `openrpc.ts` because a Worker can't read the `.json` at runtime; both
     * regenerate together, and both are loaded only by their admin route.
     *
     * When set, the worker exposes the admin-gated `GET /_lunora/admin/openrpc`
     * endpoint the studio's API-reference view can render. OpenRPC is the
     * RPC-native spec (a `methods` array over the JSON-RPC-shaped
     * `POST /_lunora/rpc` transport); it covers only the RPC functions, not
     * `httpRouter()` REST routes. The runtime does NOT assemble or validate the
     * spec — it serves what the host injects verbatim. Omit it and the endpoint
     * returns an empty-but-valid OpenRPC 1.x document (no methods), so the studio
     * shows a "not configured" state rather than erroring.
     */
    openRpcSpec?: () => Promise<unknown>;

    /**
     * When true, the runtime calls `ctx.passThroughOnException()` at the top
     * of the fetch handler. Forwards uncaught exceptions to the origin
     * instead of returning a synthetic 500.
     */
    passThroughOnException?: boolean;

    /**
     * Coordinator for cross-shard RPCs and the admin fan-outs. Construct via
     * `createQueryCoordinator({ registry })`. When absent, the worker uses one
     * whose registry covers root and `.global()` tables and rejects a
     * `.shardBy()` table with a 400, since only a real registry knows its keys.
     */
    queryCoordinator?: QueryCoordinator;

    /**
     * Cloudflare Queues push-consumer handler — the worker's `queue(batch, …)`
     * entry forwards every delivered `MessageBatch` here. Built by codegen from
     * `lunora/queues.ts` (via `@lunora/queue`'s `dispatchQueueBatch`, which routes
     * by `batch.queue` to the matching `defineQueue` handler), so the runtime
     * stays decoupled from the queue package. Omitted when no push queues exist.
     */
    queue?: QueueConsumerHandler;

    /**
     * The `fetch` a queue consumer's `ctx.run` / `message.run` dispatches through.
     * Omitted, the dispatcher uses global `fetch` against `LUNORA_ORIGIN_URL`, which
     * is right on Cloudflare. A host with no origin to answer that URL (Node) passes
     * its own dispatch here, e.g. `platform.dispatch` wrapped as a `fetch`.
     */
    queueFetchImpl?: typeof fetch;

    /**
     * Queue-batch handler. WfP namespaced Workers can't be
     * queue consumers, so a platform-owned consumer forwards batches to the
     * admin-gated `POST /_lunora/queue` endpoint, which invokes this. Return the
     * message ids to retry; the rest are acked. Omit if the app has no queues.
     */
    queueHandler?: QueueForwardHandler;

    /**
     * Whether {@link WorkerOptions.queueHandler} honours its `hold` argument. Set,
     * a paused deployment calls the handler with `hold` and it holds the batch
     * itself. Unset, a paused deployment never calls the handler and answers every
     * message as a delayed retry instead: a handler that ignored `hold` would run
     * and ack work the pause was meant to stop. Codegen's handler sets it.
     */
    queueHandlerHolds?: boolean;

    /**
     * Serve one-shot **queries** from a read replica placed in the caller's
     * region instead of from the shard owner. Off by default.
     *
     * What it buys: a query answered near the reader rather than across an
     * ocean. What it costs: a query that names no bookmark may be up to
     * `LUNORA_REPLICA_MAX_STALENESS_MS` (default 1000) behind the owner, and
     * every replica is a second Durable Object holding a copy of the shard.
     *
     * Read-your-writes is preserved for callers that pass the `commitCursor`
     * their last write returned back as `x-lunora-min-seq`: the replica catches
     * up to at least that cursor or the read falls back to the owner. Mutations,
     * actions, streams, subscriptions, and fan-outs are never replica-routed.
     *
     * Requires CDC to be enabled on the schema — the changelog IS the
     * replication feed. Without it a replica has nothing to follow, reports
     * itself unavailable, and every read falls back to the owner (correct, and
     * one wasted hop per read).
     */
    replicaReads?: boolean;

    /**
     * Resolve the calling identity from the inbound RPC request. Called once
     * per RPC (and per fan-out) before the request is forwarded to the
     * shard. The returned `userId` becomes `ctx.auth.userId` on the shard
     * side; remaining keys (`email`, role flags, etc.) are JSON-encoded and
     * forwarded as `x-lunora-identity` so `ctx.auth.getIdentity()` can
     * return them. Returning `null` (or omitting this option) means
     * anonymous — no identity headers are injected.
     *
     * A throw means "could not tell, retry", which is not the same as
     * anonymous: the worker answers it `IDENTITY_UNAVAILABLE` / 503, runs
     * nothing, and logs the resolver's own error on the server only. A client
     * keeps a queued write and sends it again on that code. Throw a
     * `LunoraError` with a 4xx status (`UNAUTHORIZED`, `TOKEN_EXPIRED`) to give
     * a verdict instead; it reaches the caller as thrown.
     *
     * The third argument is the request's `ExecutionContext`, forwarded so a
     * resolver can read identity the platform supplies out-of-band rather than
     * off the request — `context.access` on a Worker protected by Cloudflare
     * Access is the one that exists today. It is `undefined` on the paths that
     * have no context to give (a direct {@link LunoraWorker.serverQuery} call, a
     * host that mounts the worker without one), so a resolver that uses it must
     * still handle its absence.
     */
    resolveIdentity?: (request: Request, env: unknown, context?: ExecutionContextLike) => Promise<ResolvedIdentity | null> | ResolvedIdentity | null;

    /**
     * Resolve a table's sharding metadata. Required by the import endpoint to
     * bucket rows; when omitted, every row routes to the default shard.
     */
    resolveTableSharding?: AdminTableResolver;

    /**
     * The shared HTTP cache a REST `cache` policy is stored in and served from.
     *
     * Defaults to the host's own (`caches.default` on Cloudflare), which is what
     * makes `.expose({ rest: true, cache })` store anything at all. Pass `null` to
     * keep the surface headers-only — the declared `Cache-Control` still goes out,
     * but nothing is written to the colo. A host with no cache needs no opt-out:
     * `rest-edge-cache` finds none and degrades to the same behaviour.
     */
    restEdgeCache?: HttpCacheLike | null;

    /**
     * Optional per-request rate-limit gate for the opt-in public REST surface
     * (plan 167). Invoked with the inbound request + the target `functionPath`
     * BEFORE the procedure is dispatched; return a `429` `Response` to reject
     * (returned verbatim, `Retry-After` included) or `undefined` to allow. Build it
     * over `@lunora/ratelimit` in the worker entry — the runtime stays free of a
     * hard `@lunora/ratelimit` dependency. Only consulted for REST calls; typed RPC
     * is unaffected.
     */
    restRateLimit?: RestRateLimit;

    /**
     * The tables an `.rls("required")` schema protects (every table not `.public()`), as codegen
     * emits them. The worker has no schema of its own; `__lunora_admin__:explainAccess` reads this
     * so it refuses what the guarded `ctx.db` refuses. Absent for a schema without the mode.
     */
    rlsProtectedTables?: ReadonlyArray<string>;

    /**
     * Map of routes for custom HTTP handlers (auth callbacks etc.). Keys can
     * be either `"METHOD path"` (e.g. `"GET /healthz"`) or just `"path"`
     * (e.g. `"/healthz"`) — the runtime will match the more specific form
     * first.
     */
    routes?: Record<string, Route>;

    /**
     * Trace-sampling policy for the observability pipeline, mirroring Cloudflare
     * Workers' `head_sampling_rate`. Governs only trace spans (the per-dispatch
     * SERVER span and the `ctx.trace` INTERNAL spans beneath it) — never metrics
     * or `ctx.log` lines.
     *
     * The decision is deterministic per trace: a stable value derived from the
     * `traceId` is compared to `headRate`, so the same trace is kept or dropped
     * as a whole on the worker and on every shard/container it fans out to (no
     * half traces). The head decision is propagated to shards via the
     * `traceparent` sampled flag, so they drop the matching `ctx.trace` spans
     * coherently. Both dispatch paths settle it once and propagate it the same
     * way: a single `/_lunora/rpc` call, and a `/_lunora/rpc-batch` whose entries
     * all ride the batch's one verdict.
     *
     * With `alwaysSampleErrors` (default `true`), a trace that produced an error
     * span is kept whole regardless of the head decision — the tail bias, so
     * failures are never sampled away even at an aggressive `headRate`. Omit the
     * option (or leave `headRate` at its default `1`) to keep every trace.
     */
    sampling?: TraceSamplingConfig;

    /**
     * Namespace binding for the `SchedulerDO` (typically `env.SCHEDULER`). When
     * set, the worker exposes the admin-gated `/_lunora/admin/scheduled`
     * endpoints used by the studio to list and cancel `runAfter` / `runAt`
     * jobs. Omit it and those endpoints respond `SCHEDULER_NOT_CONFIGURED`.
     */
    schedulerDO?: ShardNamespaceLike;

    /**
     * Which `SchedulerDO` instance a shard schedules through. An HTTP action has no shard of its
     * own, so its `ctx.scheduler` uses the default shard's. Omitted, that is
     * {@link WorkerOptions.schedulerInstanceName}.
     */
    schedulerInstanceForShard?: (shardKey: string) => string;

    /**
     * The primary `SchedulerDO` instance: it holds the cron leases, the pause flag and the registry
     * of the other instances, and the admin endpoints target it when a request names none. Must match
     * the `primaryInstanceName` passed to `createScheduler` (both default to `default`).
     */
    schedulerInstanceName?: string;

    /**
     * Secure-by-default HTTP edge applied to every response the worker emits
     * (RPC, auth, admin, `httpRoute` handlers, SSR fallback): baseline security
     * headers, deny-by-default CORS, and a CSRF/origin guard. Every layer is on
     * by default and individually opt-out — see {@link SecurityOptions}. Omit it
     * to take the hardened defaults; set a field to `false` to relax that layer
     * (e.g. `security: { cors: { allowedOrigins: ["https://app.example.com"] } }`).
     */
    security?: SecurityOptions;

    /** Namespace binding for the shard Durable Object (typically `env.SHARD`). */
    shardDO: ShardNamespaceLike;

    /**
     * The shard a client's call goes to when it names none. For an app that shards per user or tenant, where that is
     * the caller's own shard for almost every call: without this each client has to name it every time, and one that
     * forgets reads or writes {@link WorkerOptions.defaultShardKey} without an error.
     *
     * Called with the verified identity for the RPC, batch, REST, `serverQuery` and WebSocket paths. Return `undefined`
     * for the default shard, for example for an anonymous caller. It gets no function name, because one socket carries
     * every subscription of a client that names no shard: a function that lives on another shard is called with its
     * `shardKey`. `authorizeShard` runs on the result; without one, a caller may use the shard chosen for them.
     *
     * Not used for the admin plane, for server-side dispatch (crons, scheduled jobs), or for an HTTP action's `ctx.run*`.
     * @example
     * ```ts
     * shardForCaller: ({ identity }) => identity?.userId ?? undefined,
     * ```
     */
    shardForCaller?: (owner: ShardOwner) => Promise<string | undefined> | string | undefined;

    /**
     * Where a shard should be created, by shard key — a per-tenant placement
     * policy (`(key) => "weur"` for a European tenant, say).
     *
     * The platform already creates a shard near whichever request first touches
     * it, so this exists for the cases where that request is the wrong signal:
     * a shard first materialized by a cron fire, a migration fan-out, a seeding
     * run, or the Studio lands wherever that ran, and stays there for life. A
     * key whose region is not known yet returns `undefined`, which restores the
     * default (place near the first request).
     *
     * Advisory in both directions: the hint is honoured only by the resolution
     * that CREATES the object — changing this callback later does not move a
     * shard that already exists — and even then the platform places near the
     * hinted region rather than exactly in it.
     */
    shardRegion?: (shardKey: string) => RegionHint | undefined;

    /**
     * The Workers Static Assets binding of a single-page app
     * (`not_found_handling: "single-page-application"`), whose `run_worker_first`
     * sends every path to the Worker first. Codegen wires it from wrangler's
     * `assets.binding` when the fallback is the SPA one.
     *
     * A `GET` / `HEAD` no route answered is passed to it unchanged: a real
     * static file comes back as is, a page navigation gets the app shell, and
     * anything else (a `fetch` to a path nothing serves) keeps the 404, since the
     * binding answers a miss with the shell too. "No route answered" means no
     * `httpRouter` at all, or its own not-found handler ran (see `httpRouter()`
     * in `@lunora/server`), never a handler's 404 or 403. `undefined` keeps every
     * miss a 404.
     */
    spaAssets?: AssetsFetcherLike;

    /**
     * Resolve the app-facing storage capability from the worker `env` — the same
     * `createStorage(...)` / `createBucketStorage(...)` result the shard DO
     * receives, built over the same R2 bindings.
     *
     * This is what backs `ctx.storage` on an HTTP action. R2 is a worker binding,
     * so an HTTP handler can reach it directly and needs no shard hop; omitting
     * it left `HttpActionCtx` without storage, so a handler could not store an
     * upload or mint a presigned URL. The requirement then propagated outward:
     * any helper the ctx was threaded into had to be typed for the worst case,
     * which barred every HTTP caller from the helper entirely — even on the
     * branches that never touch storage.
     *
     * Distinct from the `storage*` options below, which are the admin-gated
     * studio file-browser ops, not the app surface.
     *
     * `origin` is the origin the request reached the worker on — the fallback
     * base for signed object URLs when no `publicBaseUrl` is configured.
     */
    storage?: (env: unknown, origin?: string) => unknown;

    /**
     * Names of the storage buckets the studio's file browser offers in its bucket
     * picker, backing `GET /_lunora/admin/storage/buckets`. Supply the keys of a
     * multi-bucket `createBucketStorage({...})` so the operator can switch buckets;
     * the selected name is forwarded to the storage ops as `options.bucket`. Omit
     * it (single-bucket deployments) and the picker is hidden — the ops target the
     * default bucket.
     */
    storageBuckets?: string[];

    /**
     * Deletes one object, backing the admin-gated `DELETE /_lunora/admin/storage`
     * endpoint the studio's file browser calls. Passing
     * `createStorage(...).delete` satisfies it. Omit it and the endpoint responds
     * `STORAGE_DELETE_NOT_CONFIGURED` — the studio surfaces a clear inline error.
     */
    storageDelete?: StorageDeleteFunction;

    /**
     * Reads one object back, backing the admin-gated
     * `GET /_lunora/admin/storage/object` endpoint that `lunora backup restore
     * --bucket` pulls snapshots through. Wrap the storage call — the generated
     * app worker emits
     * `(key, opts) => pick(opts?.bucket).download(key)` — rather than passing
     * `createStorage(...).download` itself, whose second parameter is a byte
     * range, not a bucket. Omit it and the endpoint responds
     * `STORAGE_DOWNLOAD_NOT_CONFIGURED`.
     */
    storageDownload?: StorageDownloadFunction;

    /**
     * Storage lister backing the admin-gated `GET /_lunora/admin/storage`
     * endpoint the studio's file browser calls. The structural shape matches
     * `@lunora/storage`'s `Storage["list"]`, so passing `createStorage(...).list`
     * (or the raw R2 bucket's `list`) satisfies it. Omit it and the endpoint
     * responds `STORAGE_NOT_CONFIGURED`.
     */
    storageList?: StorageListFunction;

    /**
     * Begins a multipart upload, which the admin import uses to assemble a
     * restored storage object over 32 MiB from its staged chunks (in parts of
     * at least 5 MiB, one held at a time). The generated app worker emits
     * `(key, opts) => pick(opts?.bucket).createMultipartUpload(key, opts)`.
     * Omit it, or run on a bucket without multipart uploads, and such an
     * object is reported (`STORAGE_OBJECT_TOO_LARGE` / `STORAGE_IMPORT_FAILED`)
     * instead of restored; smaller ones are unaffected.
     */
    storageMultipartUpload?: StorageMultipartUploadFunction;

    /**
     * Mints a (signed or public) URL for one object, backing the admin-gated
     * `GET /_lunora/admin/storage/url` endpoint the studio's "copy URL" action
     * calls. Passing `createStorage(...).getSignedUrl` (or `.getUrl`) satisfies
     * it. Omit it and the endpoint responds `STORAGE_URL_NOT_CONFIGURED` — the
     * studio surfaces a clear inline error.
     */
    storageSignedUrl?: StorageSignedUrlFunction;

    /**
     * Uploads one object, backing the admin-gated `PUT /_lunora/admin/storage`
     * endpoint the studio's file browser calls. Passing `createStorage(...).upload`
     * satisfies it. Omit it and the endpoint responds
     * `STORAGE_UPLOAD_NOT_CONFIGURED` — the studio surfaces a clear inline error.
     */
    storageUpload?: StorageUploadFunction;

    /**
     * Page the `.global()` (D1) change-data-capture log for the admin sync
     * endpoint. When omitted, the sync feed covers only shard-local tables.
     */
    syncGlobals?: GlobalCdcSyncFunction;

    /**
     * The header carrying the caller's IP, for an origin that is fronted by a
     * proxy. **Default: unset**, and unset is the safe answer — leave it alone
     * unless the paragraph below describes your deployment exactly.
     *
     * On Cloudflare the runtime already reads `CF-Connecting-IP`, which the edge
     * stamps over anything the client sent, and this option is ignored. Anywhere
     * else (`target: "node"`, a container, a bare process) nothing overwrites
     * that header, so the runtime resolves no IP at all: `ctx.ip` is `undefined`
     * and the REST limiter's default key resolves to nothing, so every request it
     * gates is refused with a `500` rather than pooled behind one bucket a single
     * caller could drain for everybody. Naming the header restores per-IP
     * limiting:
     *
     * ```ts
     * trustedClientIpHeader: "cf-connecting-ip"   // origin behind Cloudflare
     * ```
     *
     * ## What you are asserting
     *
     * That the named header is set by infrastructure **you control**, on every
     * request, replacing whatever the caller sent — and therefore that no caller
     * can choose its value. A proxy that only _forwards_ or _appends_ to a
     * client-supplied header is not such a thing, and neither is one the origin
     * can be reached around: if any route bypasses the proxy (a `*.workers.dev`
     * route left enabled, a load-balancer health port, the origin's own IP
     * reachable from the internet), a caller reaches this worker with the header
     * they typed.
     *
     * If that assertion is untrue, this is worse than leaving it unset: an
     * attacker rotates the header for a fresh rate-limit bucket per request — so
     * the limit stops applying to exactly the traffic it exists to stop, while
     * still reading as enforced — and forges the `ctx.ip` every procedure keys
     * on and every audit row records. Lock the origin to the proxy first.
     *
     * A value containing a comma is refused rather than read, because that is an
     * appended forwarding chain (`x-forwarded-for: <client>, <hop>`) whose
     * leftmost entry is client-written. Declare a header your proxy replaces.
     *
     * This governs `ctx.ip` only. `createRestRateLimit` takes the same option for
     * the REST limiter's default key; set both, or the two disagree about who a
     * request came from.
     */
    trustedClientIpHeader?: string;

    /**
     * Who may hand this worker a trace to join. Controls whether an inbound W3C
     * `traceparent` is continued — adopting its trace id, parenting this
     * dispatch's span under the upstream span, and carrying its `tracestate` to
     * the shard. **Default: off.**
     *
     * ```ts
     * trustInboundTraceContext: true             // nothing untrusted can reach this worker
     * trustInboundTraceContext: "mtls"           // only edge-verified client certificates
     * trustInboundTraceContext: (request) => …   // anything else
     * ```
     *
     * Off by default because the header is caller-supplied: on a worker an
     * untrusted client can reach directly, trusting it lets anyone choose which
     * trace their spans and `ctx.log` lines join — grafting entries into another
     * tenant's waterfall in a shared collector — and, because the head-sampling
     * verdict is derived from the trace id, choose their own sampling outcome.
     * (Error traces are unaffected either way: the tail bias is evaluated from
     * the worker's own decision, never the caller's.)
     *
     * Turn it on when something you control — a gateway, service mesh, or
     * Cloudflare Access — sets `traceparent` itself; a proxy that only _forwards_
     * the client's header is not such a thing. Behind a front door like that,
     * `true` is the answer, because every caller has already passed it. Confirm
     * the worker really is unreachable otherwise — a `*.workers.dev` route left
     * enabled is a second front door with no gate on it.
     *
     * Leaving this unset logs a one-time hint if an inbound trace is actually
     * dropped; setting it explicitly to `false` keeps the behaviour and silences
     * that.
     * @see {@link TrustInboundTraceContext} for what each signal proves.
     */
    trustInboundTraceContext?: TrustInboundTraceContext;

    /**
     * Read-only introspector for Vectorize indexes, backing the studio's vector
     * browser via `GET /_lunora/admin/vector/indexes` and
     * `POST /_lunora/admin/vector/query`. Build it from the generated
     * `LUNORA_VECTOR_INDEXES` registry plus the env Vectorize bindings (and the
     * schema's embedders, to enable similarity queries). Omit it and those
     * endpoints respond `VECTORS_NOT_CONFIGURED`.
     */
    vectorIntrospector?: VectorIntrospector;

    /**
     * Voice-session Durable Object namespaces, keyed by the agent's
     * `lunora/agents.ts` export name (e.g. `{ support: env.VOICE_SUPPORT }`).
     * Codegen wires this for every voice-enabled agent. When set, the worker
     * exposes `/_lunora/voice/<agentExportName>` — a WebSocket upgrade that
     * resolves the caller's identity, forwards it on the server-minted
     * `x-lunora-userid` / `x-lunora-identity` headers, and hands the socket to
     * the agent's `VoiceSessionDO`. Omit it (voice-free apps) and the route does
     * not exist.
     */
    voiceAgents?: Record<string, ShardNamespaceLike>;

    /**
     * Resolver for the Cloudflare Workflows REST client, built from the
     * deployment `env` (its `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN`).
     * Set by the codegen-emitted worker entry (which depends on
     * `@lunora/workflow`); when omitted, the `/_lunora/admin/workflows*` proxy
     * reports "not configured" and the studio shows the credentials empty state.
     */
    workflowsClient?: (env: unknown) => undefined | WorkflowsRestClient;

    /**
     * Injected x402 charge gate for paid (`.x402({ price })`) procedures. Build
     * it with `createProcedureChargeGate(config)` from `@lunora/x402/charge` and
     * pass it here; the runtime stays free of a hard `@lunora/x402` dependency
     * (and its viem/solana deps).
     *
     * **Required whenever any registered function is `.x402()`-tagged.** The
     * origin worker refuses to dispatch a paid procedure with a config error
     * (`500`) when this is absent, rather than serving it free — the paywall is
     * fail-closed by construction. See {@link X402ChargeGate}.
     *
     * The converse also holds: setting this without {@link WorkerOptions.functions}
     * throws at construction. The `.x402` tags are read off that registry, so a
     * gate with no registry would paywall nothing.
     */
    x402Charge?: X402ChargeGate;
}

interface RpcContext {
    ctx: ExecutionContextLike;
    env: unknown;
    request: Request;
    shardKey: string;
}

const RPC_PATH = "/_lunora/rpc";
const RPC_BATCH_PATH = "/_lunora/rpc-batch";
const WS_PATH = "/_lunora/ws";

/** The reserved paths that run app functions, and so answer `503 DEPLOYMENT_PAUSED` while the deployment is paused. */
const FUNCTION_CALL_PATHS: ReadonlySet<string> = new Set([RPC_BATCH_PATH, RPC_PATH, WS_PATH]);

/** HTTP metadata extracted safely from an inbound request for observability. */
interface RequestTelemetryMeta {
    host?: string;
    method: string;
    path?: string;
    port?: number;
    /** Cloudflare Ray ID, parsed once here and handed to `beginDispatchTrace`; absent off the edge. See {@link parseRayId}. */
    rayId?: string;
    scheme?: string;
    userAgent?: string;
}

/**
 * Build the per-request context handed to every observability sink.
 *
 * `waitUntil` is the only conditional part — it needs an `ExecutionContext`, which
 * some entry points (an in-process `serverQuery`) may not have. Resource
 * detection is not gated on it: `env` and `request` are available on every path,
 * and gating them on an unrelated capability was silently blanking resource
 * attributes on the paths that lacked one.
 *
 * What crosses this boundary is deliberately narrow — a `waitUntil` and a thunk
 * that resolves a small allowlisted attribute bag. Sinks are user-extensible and
 * this context is fanned out to all of them, so raw `env` (every secret binding)
 * and the raw `Request` (its `Authorization`/`Cookie`) must not be reachable here.
 */
const buildSinkContext = (environment: unknown, request: Request, waitUntil?: (promise: Promise<unknown>) => void): ObservabilitySinkContext => {
    return {
        resourceAttributes: createResourceAttributeResolver(environment, request),
        ...(waitUntil === undefined ? {} : { waitUntil }),
    };
};

/**
 * Normalize a `waitUntil`-bearing source — an `ExecutionContext` (RPC), or an
 * SSR host's `{ waitUntil }` (REST) — into the `{ waitUntil? }` deps shape the
 * x402 gate expects. Both gate sites forward through this one helper so they
 * pass an identically-shaped `deps`. Forwarding through the source (rather than
 * extracting the method) preserves its receiver, and a source without a
 * `waitUntil` yields `{}` so the gate falls back to fire-and-forget.
 */
const forwardWaitUntil = (source?: { waitUntil?: (promise: Promise<unknown>) => void }): { waitUntil?: (promise: Promise<unknown>) => void } =>
    source?.waitUntil ? { waitUntil: (promise): void => source.waitUntil?.(promise) } : {};

/**
 * Project a dispatch's trace context onto the `ObservabilityEvent` fields that
 * carry it. One helper so the success and failure emits at every dispatch site
 * cannot drift on which of the four they set — the previous hand-copied spreads
 * had already diverged.
 */
const traceEventFields = (trace: DispatchTraceContext): Pick<ObservabilityEvent, "parentSpanId" | "spanId" | "traceFlags" | "traceId"> => {
    return {
        spanId: trace.spanId,
        traceFlags: trace.traceFlags,
        traceId: trace.traceId,
        ...(trace.parentSpanId === undefined ? {} : { parentSpanId: trace.parentSpanId }),
    };
};

/** Extract HTTP semantic metadata from a request without throwing on bad URLs. */
const requestTelemetryMeta = (request: Request, parsedUrl?: URL): RequestTelemetryMeta => {
    const { method } = request;
    const userAgent = request.headers.get("user-agent") ?? undefined;
    // Cross-navigation key into Cloudflare Traces / Workers Logs. Every request
    // event carries it — fan-out and REST included — so any Lunora log line can be
    // looked up on the Cloudflare side. Parsed ONCE per request, here; the
    // dispatch trace takes this value rather than re-reading the header.
    const rayId = parseRayId(request.headers.get(CF_RAY_HEADER));
    const rayField = rayId === undefined ? {} : { rayId };
    let url: URL;

    try {
        url = parsedUrl ?? new URL(request.url);
    } catch {
        return { method, ...rayField, userAgent };
    }

    const port = url.port === "" ? undefined : Number(url.port);

    return {
        host: url.hostname,
        method,
        path: url.pathname,
        port: Number.isNaN(port) ? undefined : port,
        ...rayField,
        scheme: url.protocol.replace(":", ""),
        userAgent,
    };
};
/** Prefix for a voice-enabled agent's real-time session upgrade — `/_lunora/voice/<agentExportName>` (dynamic, so matched by prefix not the exact-path table). */
const VOICE_PATH_PREFIX = "/_lunora/voice/";
/** Admin-gated POST that manually fires one code-defined cron job by name (studio "Run now"). */
const CRON_JOBS_RUN_PATH = "/_lunora/admin/cron-jobs/run";

/**
 * Admin-gated POST minting a short-lived HMAC-signed WS admin sub-token (plan
 * 095). Authenticated by the master admin bearer in the `Authorization` header;
 * returns `{ token, expiresAtMs }`. The studio sends the minted token — never
 * the master token — in the WS `?token=` query string, so the master credential
 * stays out of URLs/logs.
 */
const ADMIN_WS_TOKEN_PATH = "/_lunora/admin/ws-token";

const VERIFY_ADMIN_TOKEN_OP = "__lunora_admin__:verifyAdminToken";
const LIST_ADMIN_TOKENS_OP = "__lunora_admin__:listAdminTokens";
/** Prefix shared by every Studio admin route (`/_lunora/admin/*`). */
const ADMIN_PATH_PREFIX = "/_lunora/admin/";
/** Prefix shared by the whole reserved plane the worker owns — everything else on the origin belongs to the app. */
const RESERVED_PATH_PREFIX = "/_lunora/";
/** The lone cross-shard admin route that sits outside {@link ADMIN_PATH_PREFIX}. */
const MIGRATE_PATH = "/_lunora/migrate";

/**
 * Public, unauthenticated health probe (`GET /_lunora/status`). Dev tooling and
 * AI agents poll it to confirm the worker is up and routing (the CLI's
 * `lunora dev --background` blocks on it before detaching). Deliberately
 * static and secret-free, and the body is a bare `{"ok":true}` — no framework
 * name or version — so a production deployment doesn't hand scanners a
 * stronger fingerprint than the path shape already implies.
 */
const STATUS_PATH = "/_lunora/status";

/**
 * Hosted Studio's advisor-procedure list. The generated companion Worker (`@lunora/codegen` `emit/companion.ts`) serves the same
 * path, so the main Worker forwards it unchanged; a codegen test pins the two strings together.
 */
const ADVISOR_PROCEDURES_PATH = "/__lunora/advisor-procedures";

interface ServiceBindingLike {
    fetch: (request: Request) => Promise<Response>;
}

const isServiceBinding = (value: unknown): value is ServiceBindingLike =>
    typeof value === "object" && value !== null && "fetch" in value && typeof value.fetch === "function";

/** The reserved prefix every worker- and shard-served admin op shares. */
const ADMIN_FUNCTION_PREFIX = "__lunora_admin__";

// The advisor route is outside both prefixes but is admin-only, so it takes the same async gate: without it a named admin token or
// Cloudflare Access caller is refused here while every other admin call works.
const isAdminPath = (pathname: string): boolean => pathname.startsWith(ADMIN_PATH_PREFIX) || pathname === MIGRATE_PATH || pathname === ADVISOR_PROCEDURES_PATH;

/**
 * The `x-lunora-mutation-id` a scheduled function dispatch carries: derived from the function, the
 * scheduling user's scope and the key, because every scheduled dispatch reaches the shard in the
 * one `"system:"` idempotency namespace, where the bare key would let another user's job, or another
 * function's, under the same fixed key be answered from this one's replay row. A scope the
 * SchedulerDO would not have written is a forged or hand-built body, refused like a bad key.
 */
const scheduledDispatchMutationId = async (functionPath: string, dedupScope: unknown, dedupKey: string | undefined): Promise<string | undefined> => {
    if (dedupScope !== undefined && !isDedupScope(dedupScope)) {
        throw new LunoraError(`Scheduler dispatch: ${DEDUP_SCOPE_GRAMMAR_MESSAGE}`, { code: "INVALID_INPUT", status: 400 });
    }

    return dedupKey === undefined ? undefined : await scheduledMutationId(functionPath, dedupScope, dedupKey);
};

/**
 * Refuse a `__lunora_relation__:*` dispatch that is NOT a fan-out.
 *
 * SECURITY: the reserved relation reader answers with RAW, RLS-blind rows for
 * whatever `args.table` names, and the confused-deputy binding that pins
 * `args.table` to the AUTHORIZED `fanOut.table` lives in `parseEnvelope` and runs
 * only when a `fanOut` is present. So on a single-shard dispatch `args.table` is
 * entirely free, and the `authorizeFanOut` gate — the only thing that authorizes
 * this reader — is never consulted.
 *
 * Every surface that turns a function reference into a shard dispatch calls this,
 * not just the RPC edge: the shard applies NO gate of its own and its comment
 * names this refusal as the reason ("worker refuses this prefix on a single-shard
 * envelope, so it's only reachable through the authorizeFanOut-gated fan-out
 * path"). A surface that skips it is not a weaker check, it is no check.
 */
const assertNotReservedRelationPath = (functionPath: string): void => {
    if (isReservedRelationFunctionPath(functionPath)) {
        throw new LunoraError("`__lunora_relation__:*` is a fan-out-only reserved RPC and cannot be dispatched to a single shard", {
            code: "FORBIDDEN",
            status: 403,
        });
    }
};

/**
 * Refuse a replayed write whose request resolves to a different user than the
 * one that queued it.
 *
 * A cookie-session client replays its offline queue on whatever cookie the
 * browser holds at reconnect, and nothing tells it that the user signed out or
 * that someone else signed in meanwhile. It therefore names the subject each
 * replay was queued under ({@link EXPECT_SUBJECT_HEADER}, `null` for "signed
 * out"), and this is the check that makes the name binding: it runs after
 * identity resolution and before dispatch, so a mismatched write never reaches
 * a shard. A request without the header is unaffected.
 */
const assertExpectedSubject = (request: Request, identity: ResolvedIdentity | null): void => {
    const raw = request.headers.get(EXPECT_SUBJECT_HEADER);

    if (raw === null) {
        return;
    }

    const expected = decodeExpectedSubjectHeader(raw);

    if (expected === undefined) {
        throw new LunoraError(`malformed ${EXPECT_SUBJECT_HEADER} header`, { code: "BAD_REQUEST", status: 400 });
    }

    // eslint-disable-next-line unicorn/no-null -- `null` is the header's "signed out" value
    if (expected.subject !== (identity?.userId ?? null)) {
        throw new LunoraError("the session changed since this write was queued", { code: "IDENTITY_MISMATCH", status: 409 });
    }
};

// The cross-shard orchestration (`migrate` / `rank` / `rankpage` / `shard-traffic`)
// + `pitr`, data-movement (`export` / `import` / `sync` / `connector/sync` /
// `apply`), static-introspection (`functions` / `cron-jobs` / `openapi` /
// `openrpc` / `global/*`), `/_lunora/admin/storage/*`, `/_lunora/admin/vector/*`,
// `/_lunora/admin/scheduled*`, and `/_lunora/admin/auth/*` paths + handlers live
// in their sibling route modules.

/**
 * Default base path the `@lunora/auth` handler mounts under, mirroring
 * `@lunora/auth`'s `DEFAULT_AUTH_BASE_PATH`. Inlined (not imported) so the
 * runtime stays free of a hard dependency on `@lunora/auth`.
 */
const DEFAULT_AUTH_BASE_PATH = "/api/auth";

/**
 * Reserved admin RPC the worker fires (fire-and-forget) to record one auth
 * attempt for the app-level auth-failure SLO (PLAN3 §2.3). Spelled out inline,
 * like the other admin-op sets, to avoid importing `@lunora/do`.
 */
const RECORD_AUTH_EVENT_OP = "__lunora_admin__:recordAuthEvent";

/**
 * Reserved admin RPC the worker sends to the default shard to audit the halves
 * of an admin import no shard sees — the `.global()` rows and the format-2
 * sections — so they land in the same audit log the Studio Audit tab reads.
 */
const RECORD_IMPORT_AUDIT_OP = "__lunora_admin__:recordImportAudit";

/** Reserved admin RPC that runs one function as the system on one shard, so an operator can reach an `internal` one. */
const RUN_INTERNAL_OP = "__lunora_admin__:runInternal";

/**
 * Reserved admin RPC the worker (NOT the DO) serves to list the app's registered
 * `@lunora/notify` device subscriptions for the Studio Notifications page. Unlike
 * the DO-served admin RPCs, the subscription store is a WORKER option (built from
 * `env` via `defineNotify({ store })`), so this op is intercepted in `handleRpc`
 * ahead of the shard forward and gated by the worker's admin bearer. Spelled out
 * inline, like the other admin-op constants, to avoid importing `@lunora/notify`.
 */
const LIST_PUSH_SUBSCRIPTIONS_OP = "__lunora_admin__:listPushSubscriptions";

/**
 * Sub-paths under the auth basePath that represent a genuine auth ATTEMPT — a
 * sign-in / sign-up / OAuth-callback exchange whose success or failure is the
 * SLO signal. Reads (`get-session`, `list-sessions`), sign-out, and other
 * better-auth endpoints are deliberately excluded: they aren't attempts, so
 * counting them would skew the failure rate. Matched as a substring of the
 * pathname suffix after the basePath (better-auth nests, e.g.
 * `/api/auth/sign-in/email`, `/api/auth/callback/github`).
 */
const AUTH_ATTEMPT_SEGMENTS = ["/sign-in", "/sign-up", "/callback"] as const;

/**
 * Classify whether `pathname` (under `basePath`) is an auth ATTEMPT route worth
 * recording for the SLO. Returns `false` for the basePath root and any non-
 * attempt endpoint. The match is on the leading segment after the basePath so a
 * nested route like `/api/auth/sign-in/email` counts while `/api/auth/get-session`
 * does not.
 */
const isAuthAttemptPath = (pathname: string, basePath: string): boolean => {
    const base = basePath.endsWith("/") ? basePath.slice(0, -1) : basePath;

    if (!pathname.startsWith(`${base}/`)) {
        return false;
    }

    const suffix = pathname.slice(base.length);

    return AUTH_ATTEMPT_SEGMENTS.some((segment) => suffix === segment || suffix.startsWith(`${segment}/`));
};

/** `true` iff `pathname` is the auth plane's root or nested under it (`/api/auth`, `/api/auth/sign-in/email`). */
const isUnderAuthBasePath = (pathname: string, basePath: string): boolean => {
    const base = basePath.endsWith("/") ? basePath.slice(0, -1) : basePath;

    return pathname === base || pathname.startsWith(`${base}/`);
};

interface ForwardContext {
    /** The calling app a verified service-call token named, or `null` on a request that carried none. Never an identity: `identity` stays anonymous for a service call. */
    caller: null | ServiceCaller;
    /** Identity claims minus `userId`, or `null` when anonymous / no extra claims. */
    claims: Record<string, unknown> | null;
    /** Headers to forward to the shard (`content-type` + auth/cookie/bookmark/identity). */
    headers: Record<string, string>;
    /** Full identity object returned by `resolveIdentity`, or `null` when anonymous. */
    identity: ResolvedIdentity | null;
    /** Resolved stable user id, or `null` when anonymous. */
    userId: null | string;
}

/**
 * Build an `ObservabilityEvent` for a failed RPC dispatch. Extracts code /
 * status / message from any transport-mappable error (a {@link LunoraError} or
 * a structural `LunoraError`/`ConflictError` from a downstream package, the
 * same set `toErrorResponse` maps); otherwise reports `INTERNAL_SERVER_ERROR` /
 * 500 with the thrown value's message. Used by both the single-shard and
 * fan-out error branches so they emit a uniform shape — and so a `ConflictError`
 * is reported with its real code/status instead of a generic 500.
 */
const buildErrorEvent = (
    functionPath: string,
    durationMs: number,
    error: unknown,
    extra: { fanOut?: { table: string }; shardKey?: string },
): ObservabilityEvent => {
    const mappable = isLunoraError(error);
    const code = mappable ? error.code : "INTERNAL_SERVER_ERROR";
    const status = mappable ? error.status : 500;
    const { message, name, stack } = describeError(error);
    const internal = describeInternal(error, { capped: false });

    return {
        durationMs,
        error: { code, message, name, status, ...(stack === undefined ? {} : { stack }), ...(internal === undefined ? {} : { internal }) },
        functionPath,
        ok: false,
        ...(extra.fanOut ? { fanOut: { failed: 0, shards: 0, table: extra.fanOut.table } } : {}),
        ...(extra.shardKey ? { shardKey: extra.shardKey } : {}),
    };
};

/**
 * Extract a token-expiry (epoch ms) from a resolved identity, or `undefined`
 * when none is declared. Prefers an explicit `expiresAtMs` (epoch ms); falls
 * back to the JWT-standard `exp` (epoch SECONDS, scaled to ms). Non-finite /
 * non-numeric values are ignored so a malformed claim never expires a socket.
 * @returns epoch ms expiry, or `undefined` when no expiry claim is present.
 */
const identityExpiryMs = (identity: ResolvedIdentity): number | undefined => {
    const { exp, expiresAtMs } = identity;

    if (typeof expiresAtMs === "number" && Number.isFinite(expiresAtMs)) {
        return expiresAtMs;
    }

    if (typeof exp === "number" && Number.isFinite(exp)) {
        return exp * 1000;
    }

    return undefined;
};

/** Whether the resolved caller's credential declares an expiry that has already passed. */
const hasLapsedCredential = ({ identity }: ForwardContext): boolean => identity !== null && isIdentityExpired(identityExpiryMs(identity));

/**
 * Refuse a caller whose credential has lapsed, the HTTP counterpart of the
 * shard's `TOKEN_EXPIRED` / 4001 socket drop. Without it an identity whose
 * `exp` / `expiresAtMs` is already past was forwarded and ran as authenticated,
 * and a client could never tell "refresh your token" from "this write was
 * refused": the offline queue holds a write on `TOKEN_EXPIRED` and re-sends it
 * after `setAuthToken`, which only works if the server answers with that code.
 */
const assertLiveCredential = (resolved: ForwardContext): ForwardContext => {
    if (hasLapsedCredential(resolved)) {
        throw new LunoraError("authentication token expired", { code: "TOKEN_EXPIRED", status: 401 });
    }

    return resolved;
};

/**
 * The anonymous view of a forward context whose credential has lapsed: the
 * identity headers are dropped so nothing downstream runs as that caller.
 */
const withoutLapsedCredential = (resolved: ForwardContext): ForwardContext => {
    if (!hasLapsedCredential(resolved)) {
        return resolved;
    }

    const headers = { ...resolved.headers };

    delete headers["x-lunora-identity"];
    delete headers["x-lunora-identity-exp"];
    delete headers["x-lunora-userid"];

    // eslint-disable-next-line unicorn/no-null -- the public HttpActionContext anonymous sentinel is `null`
    return { caller: resolved.caller, claims: null, headers, identity: null, userId: null };
};

/**
 * Build the headers forwarded to the shard and the resolved identity, shared by
 * the RPC path and HTTP-action context. `userId` and `claims` mirror what the
 * DO reconstructs from the `x-lunora-userid` / `x-lunora-identity` headers.
 */

/**
 * The per-event sink context for an invocation, or `undefined` when the platform
 * exposes no `waitUntil` (where a network sink falls back to fire-and-forget).
 *
 * One helper because both invocation boundaries — the `fetch` flush and
 * `instrumentTrigger` — need the identical shape, and a divergence would
 * silently downgrade one of them.
 */
const sinkContextFor = (context: ExecutionContextLike): ObservabilitySinkContext | undefined =>
    context.waitUntil
        ? {
              waitUntil: (promise) => {
                  context.waitUntil?.(promise);
              },
          }
        : undefined;

/**
 * Name of the queue a consumer batch came from, for the trigger's span name.
 *
 * The batch is typed `unknown` at this boundary (the consumer handler is
 * codegen-built and the worker deliberately doesn't depend on `@lunora/queue`'s
 * types), so the name is read defensively: a batch without a string `queue`
 * falls back to a constant rather than stringifying `undefined` into the span
 * name, which would show up in a collector as a literal `queue:undefined` group.
 */
const queueNameOf = (batch: unknown): string => {
    const name = (batch as { queue?: unknown } | null | undefined)?.queue;

    return typeof name === "string" && name.length > 0 ? name : "unknown";
};

/**
 * The `ExecutionContext` of the request currently in flight, so the many places
 * that resolve identity can hand it to `resolveIdentity` without every one of
 * them (including the extracted admin-route modules, which take
 * `resolveForwardContext` as an injected dep) having to thread a fourth argument
 * through its own signature.
 *
 * Recorded once, at the single `fetch` funnel in `handle`, and keyed on the
 * `Request` object — so an entry cannot outlive its request, cannot be read by a
 * different one, and needs no eviction policy.
 *
 * Unlike the per-worker `adminGrants` WeakMap, this lives at **module**
 * scope, because `resolveForwardContext` does. That is safe for the same reason
 * the WeakMap is — the key is a `Request` identity, which no two isolated
 * requests share — but it does mean two composed workers in one isolate write to
 * the same map. The only way that matters is a re-entrant mount (an inner
 * `lunoraHandler` invoked without a context, for a request an outer worker
 * already recorded) overwriting the entry mid-flight; nothing re-resolves
 * identity after dispatch today, so it cannot bite yet. A path that resolves
 * identity for a `Request` this never saw — notably a caller that rebuilds the
 * request object before calling `serverQuery` — reads `undefined`, which is why
 * `serverQuery` also accepts the context explicitly.
 */
const executionContextByRequest = new WeakMap<Request, ExecutionContextLike>();

/** A shard name is any string, but a header value is ASCII: the client decodes this back to the name. */
const encodeShardHeader = (name: string): string => encodeURIComponent(name.toWellFormed());

/** The client's direct-mutation ordering headers, forwarded verbatim to the shard that holds the stream. */
const CLIENT_ORDER_HEADERS = ["x-lunora-client-order", "x-lunora-client-order-base", "x-lunora-client-order-incarnation"] as const;

const clientOrderHeadersOf = (request: Request): Record<string, string> => {
    const forwarded: Record<string, string> = {};

    for (const name of CLIENT_ORDER_HEADERS) {
        const value = request.headers.get(name);

        if (value) {
            forwarded[name] = value;
        }
    }

    return forwarded;
};

/**
 * The platform's context minus the Cloudflare Access identity it carries, which `resolveIdentity` reads as a credential. The
 * methods keep the real context as `this`, since a platform `waitUntil` refuses another receiver.
 */
const withoutAccess = (context: ExecutionContextLike): ExecutionContextLike => {
    return {
        cache: context.cache,
        exports: context.exports,
        passThroughOnException: context.passThroughOnException?.bind(context),
        waitUntil: context.waitUntil?.bind(context),
    };
};

/**
 * The request without its service-call token: a credential, so no route handler or app hook is handed it. `"consume"` moves
 * the body to the new request (the original is not read again); `"copy"` leaves the original readable, and a body already
 * read is not carried over.
 */
const withoutCallToken = (request: Request, body: "consume" | "copy" = "consume", credentials: "drop" | "keep" = "keep"): Request => {
    const headers = new Headers(request.headers);

    headers.delete(CALL_TOKEN_HEADER);

    // A verified service request is the caller app's alone: its user's cookie or bearer, forwarded with it, must not let a
    // handler that hands this request to `serverQuery` resolve a user the context itself does not have.
    if (credentials === "drop") {
        for (const name of CREDENTIAL_HEADERS) {
            headers.delete(name);
        }
    }

    let stripped: Request;

    if (body === "consume") {
        stripped = new Request(request, { headers });
    } else if (request.bodyUsed || request.body === null) {
        stripped = new Request(request.url, { headers, method: request.method });
    } else {
        stripped = new Request(request.clone() as unknown as RequestInfo, { headers });
    }

    const context = executionContextByRequest.get(request);

    if (context !== undefined) {
        executionContextByRequest.set(stripped, credentials === "drop" ? withoutAccess(context) : context);
    }

    return stripped;
};

/** Every header that names one dispatch: the replay key, and a write's place in its client's stream. */
const REPLAY_HEADERS = new Set<string>([
    "x-lunora-base-seq",
    "x-lunora-client-id",
    "x-lunora-client-seq",
    "x-lunora-client-watermark",
    "x-lunora-mutation-id",
    ...CLIENT_ORDER_HEADERS,
]);

/**
 * `headers` without the caller's replay state, for a request that composes its own dispatches (an `httpRouter` route, an
 * SSR `serverQuery`). The shard stores a result under the replay key alone, so a key shared by two calls answers the
 * second from the first without running it.
 */
const withoutReplayState = (headers: Record<string, string>): Record<string, string> =>
    Object.fromEntries(Object.entries(headers).filter(([name]) => !REPLAY_HEADERS.has(name)));

/**
 * The caller's own credential and replay headers, forwarded to the shard for an ordinary request. A service call
 * (a verified call token) forwards none of them.
 */
const clientHeadersOf = (request: Request): Record<string, string> => {
    const headers: Record<string, string> = {};
    const authorization = request.headers.get("authorization");
    const cookie = request.headers.get("cookie");
    const bookmark = request.headers.get("x-d1-bookmark");
    // Client-supplied mutation-replay idempotency key. Safe to forward verbatim:
    // the DO namespaces the dedup record by the server-minted identity, so a
    // forged id can only ever collide with the same caller's own mutations.
    const mutationId = request.headers.get("x-lunora-mutation-id");
    // Custom-mutator push identity: a stable per-device client id + a monotonic
    // per-client sequence. Forwarded verbatim — the DO classifies the sequence
    // against its `__client_watermark` (already-applied / next / out-of-order),
    // so a forged value can only reorder a caller's own mutator stream.
    const clientId = request.headers.get("x-lunora-client-id");
    const clientSeq = request.headers.get("x-lunora-client-seq");
    // The watermark the client last saw confirmed. Forwarded verbatim: the DO
    // only acts on it above its own stored watermark, and then only for the
    // caller's own stream, so a forged value can only move that stream forward.
    const clientWatermark = request.headers.get("x-lunora-client-watermark");
    // The position of a mutation in its client's stream to this shard, and the lowest position that client still has in
    // flight. Forwarded verbatim: the shard only ever orders the caller's own stream, and drops a stream it cannot read.
    // The caller's CDC baseline — the changelog cursor its view of the data was at
    // when it composed this write. Forwarded verbatim, and safe to: a
    // `.dropStalePatches()` table only ever uses it to DISCARD the caller's own
    // write, so the worst a forged value buys is losing your own edit (or, at the
    // other extreme, the behaviour every table already has without the flag).
    const baseSeq = request.headers.get("x-lunora-base-seq");

    if (authorization) {
        headers["authorization"] = authorization;
    }

    if (cookie) {
        headers["cookie"] = cookie;
    }

    if (bookmark) {
        headers["x-d1-bookmark"] = bookmark;
    }

    if (mutationId) {
        headers["x-lunora-mutation-id"] = mutationId;
    }

    if (clientId) {
        headers["x-lunora-client-id"] = clientId;
    }

    if (clientSeq) {
        headers["x-lunora-client-seq"] = clientSeq;
    }

    if (clientWatermark) {
        headers["x-lunora-client-watermark"] = clientWatermark;
    }

    Object.assign(headers, clientOrderHeadersOf(request));

    if (baseSeq) {
        headers["x-lunora-base-seq"] = baseSeq;
    }

    return headers;
};

const resolveForwardContext = async (
    request: Request,
    env: unknown,
    resolveIdentity: WorkerOptions["resolveIdentity"],
    // Deliberately required rather than optional-with-a-default: every call site
    // is inside `createWorker` with `options` in scope, and an omitted argument
    // here would silently drop a deployment's declared header on one route while
    // the others honoured it.
    trustedClientIpHeader: WorkerOptions["trustedClientIpHeader"],
    // Defaults to the in-flight context recorded by `handle`. Passed explicitly
    // only by callers that did not reach here through the `fetch` funnel.
    context: ExecutionContextLike | undefined = executionContextByRequest.get(request),
    // Passed by a caller that already parsed the request URL, so it is not parsed twice.
    requestOrigin: string = new URL(request.url).origin,
    // Set when a service-call token verified. The request is then the calling app's, not an end user's: nothing the
    // caller sent as a credential or as replay state is forwarded, and the identity resolver is never consulted.
    serviceCall?: { replayKey?: string; verified: VerifiedCall },
): Promise<ForwardContext> => {
    // A service call forwards none of the caller's credentials or replay state: only the verified token speaks for it.
    const headers: Record<string, string> = { "content-type": "application/json", ...(serviceCall === undefined ? clientHeadersOf(request) : {}) };

    // Forward the caller's IP, but only where one can be believed: ON Cloudflare
    // the edge sets `CF-Connecting-IP` itself, overwriting any client-supplied
    // value. On any other host nothing overwrites it, so it is a header the
    // caller typed — forwarding it there would let an attacker choose the `ctx.ip`
    // every procedure rate-limits on. `x-forwarded-for` is client-spoofable in
    // both cases and deliberately NOT read by default. Off the edge the header is
    // simply not forwarded and `ctx.ip` reads `undefined`, which it is already
    // documented to do — unless a fronted origin declared its own trustworthy
    // header via `trustedClientIpHeader`. See `./trusted-client-ip.ts`.
    const clientIp = trustedClientIp(request.headers, trustedClientIpHeader);

    if (clientIp) {
        headers["x-lunora-client-ip"] = clientIp;
    }

    // The origin this request reached the worker on, read off the request URL
    // (never a client header). A `.storage()` with no `publicBaseUrl` signs
    // object URLs against it, so an action's URLs point back at the host that
    // asked for them — in dev, in a preview and in production alike.
    headers["x-lunora-origin"] = requestOrigin;

    if (serviceCall !== undefined) {
        // Only the verified token names the caller; this header is never copied off a request. The replay key is the
        // token id, set over whatever the caller sent, so a re-delivered dispatch is answered from its stored result.
        headers[CALLER_HEADER] = encodeCallerHeader(serviceCall.verified.caller);

        if (serviceCall.replayKey !== undefined) {
            headers["x-lunora-mutation-id"] = serviceCall.replayKey;
        }

        // eslint-disable-next-line unicorn/no-null -- `claims`/`identity`/`userId` feed the public HttpActionContext + authorize* callback contracts, whose anonymous sentinel is `null`
        return { caller: serviceCall.verified.caller, claims: null, headers, identity: null, userId: null };
    }

    if (!resolveIdentity) {
        // eslint-disable-next-line unicorn/no-null -- `claims`/`identity`/`userId` feed the public HttpActionContext + authorize* callback contracts, whose anonymous sentinel is `null`
        return { caller: null, claims: null, headers, identity: null, userId: null };
    }

    const identity = await resolveIdentityOrUnavailable(resolveIdentity, request, env, context);

    if (!identity || typeof identity.userId !== "string" || identity.userId.length === 0) {
        // eslint-disable-next-line unicorn/no-null -- `claims`/`identity`/`userId` feed the public HttpActionContext + authorize* callback contracts, whose anonymous sentinel is `null`
        return { caller: null, claims: null, headers, identity: null, userId: null };
    }

    // Base64url-encoded when `userId` has any non-Latin-1 code unit — otherwise
    // forwarded unchanged. HTTP header values are WebIDL `ByteString`s, so a raw
    // id containing e.g. a CJK/emoji character would throw on `new Request(...)`
    // at the shard fetch below; see shared/identity-header.ts.
    headers["x-lunora-userid"] = encodeUserIdHeader(identity.userId);

    // Forward an optional token-expiry so the DO can drop a socket whose
    // credential has lapsed (the client then reconnects, re-resolving identity).
    // Accept either `expiresAtMs` (epoch ms) or the JWT-standard `exp` (epoch
    // seconds); the DO reads `x-lunora-identity-exp` as epoch ms.
    const expiresAtMs = identityExpiryMs(identity);

    if (expiresAtMs !== undefined) {
        headers["x-lunora-identity-exp"] = String(expiresAtMs);
    }

    // Strip `userId` so the DO doesn't see it twice. The rest of the identity
    // (claims like email/name/roles) is JSON-encoded so handlers can read it
    // via `ctx.auth.getIdentity()`.
    const { userId, ...extra } = identity;
    // eslint-disable-next-line unicorn/no-null -- `claims` is surfaced via the public HttpActionContext `getIdentity()` whose empty sentinel is `null`
    const claims = Object.keys(extra).length > 0 ? extra : null;

    if (claims) {
        // UTF-8 -> base64url so any non-Latin-1 claim (a CJK/Cyrillic/Arabic name,
        // an emoji, …) stays a valid WebIDL `ByteString` header value. Decoded on
        // the shard side by `parseIdentityHeader` (delegates to
        // `decodeIdentityHeader`, which also still accepts a legacy raw-JSON
        // value). See shared/identity-header.ts.
        headers["x-lunora-identity"] = memoizedIdentityHeader(claims);
    }

    // eslint-disable-next-line unicorn/no-null -- `caller` is null on a request that carried no service-call token
    return { caller: null, claims, headers, identity, userId };
};

/** Merge `kind`s the coordinator understands; anything else is rejected at the edge. */
const KNOWN_MERGE_KINDS = new Set(["concat", "first", "groupBy", "max", "min", "rank", "sum", "topK"]);

/** The per-key reducers a `groupBy` merge implements in the coordinator. */
const KNOWN_GROUP_BY_OPS = new Set(["max", "min", "sum"]);

/**
 * Validate the client-supplied fan-out spec on the public RPC path. `fanOut`
 * arrives fully untrusted and flows to `coordinator.fanOut`; `authorizeFanOut`
 * only gates `table` + `functionPath`, not the merge shape. Unvalidated, a
 * missing/negative `topK.k` reaches `collected.slice(0, k)` (returning every
 * row across all shards, or dropping the tail) and an unknown `kind` falls
 * through to the raw per-shard values — both untrusted-input footguns.
 * @returns the validated spec, or `undefined` when `fanOut` is absent.
 */
const validateFanOut = (fanOut: unknown): FanOutSpec | undefined => {
    if (fanOut === undefined) {
        return undefined;
    }

    if (!fanOut || typeof fanOut !== "object") {
        throw new LunoraError("RPC `fanOut` must be an object", { code: "BAD_REQUEST", status: 400 });
    }

    const spec = fanOut as { merge?: unknown; table?: unknown };

    if (typeof spec.table !== "string" || spec.table.length === 0) {
        throw new LunoraError("RPC `fanOut.table` must be a non-empty string", { code: "BAD_REQUEST", status: 400 });
    }

    if (!spec.merge || typeof spec.merge !== "object") {
        throw new LunoraError("RPC `fanOut.merge` must be an object", { code: "BAD_REQUEST", status: 400 });
    }

    const merge = spec.merge as { by?: unknown; k?: unknown; kind?: unknown };

    if (typeof merge.kind !== "string" || !KNOWN_MERGE_KINDS.has(merge.kind)) {
        throw new LunoraError("RPC `fanOut.merge.kind` is not a recognized merge strategy", { code: "BAD_REQUEST", status: 400 });
    }

    if (merge.kind === "topK") {
        if (typeof merge.k !== "number" || !Number.isInteger(merge.k) || merge.k < 0) {
            throw new LunoraError("RPC `fanOut.merge.k` must be a non-negative integer", { code: "BAD_REQUEST", status: 400 });
        }

        if (typeof merge.by !== "string" || merge.by.length === 0) {
            throw new LunoraError("RPC `fanOut.merge.by` must be a non-empty string", { code: "BAD_REQUEST", status: 400 });
        }
    }

    if (merge.kind === "groupBy" && (merge as { op?: unknown }).op !== undefined && !KNOWN_GROUP_BY_OPS.has((merge as { op?: unknown }).op as string)) {
        throw new LunoraError("RPC `fanOut.merge.op` is not a recognized groupBy operation", { code: "BAD_REQUEST", status: 400 });
    }

    return spec as FanOutSpec;
};

/**
 * A public fan-out dispatches to every shard of a table, and `authorizeFanOut` gates the table, not the
 * function. Without this a caller admitted to read a table could name a mutation or action and run it on
 * every tenant's shard. The reserved `__lunora_admin__:*` and relation-hop paths are not registry entries:
 * the admin gate and the signed hop authorize them.
 * @throws {LunoraError} BAD_REQUEST when the path is not a registered public query.
 */
const assertFanOutTargetsQuery = (functions: FunctionRegistryLike | undefined, functionPath: string): void => {
    if (functionPath.startsWith("__lunora_admin__:") || isReservedRelationFunctionPath(functionPath)) {
        return;
    }

    const entry = functions !== undefined && Object.hasOwn(functions, functionPath) ? functions[functionPath] : undefined;

    if (entry?.kind !== "query" || entry.visibility === "internal") {
        throw new LunoraError("RPC `fanOut` must name a public query", { code: "BAD_REQUEST", status: 400 });
    }
};

/**
 * The fan-out result as sent to a public caller. A per-shard error names its shard, which on a fan-out the
 * caller did not choose would list other tenants' shard keys, so each error is identified by position and
 * the key is scrubbed from its message.
 */
const redactFanOutErrors = <T extends { errors: ReadonlyArray<{ code: string; message: string; shardKey: string; timedOut: boolean }> }>(
    result: T,
): Omit<T, "errors"> & { errors: ReadonlyArray<{ code: string; message: string; shard: number; timedOut: boolean }> } => {
    return {
        ...result,
        errors: result.errors.map(({ code, message, shardKey, timedOut }, shard) => {
            return { code, message: message.split(shardKey).join(`#${String(shard)}`), shard, timedOut };
        }),
    };
};

/** One binding or var off a request's env, which is `unknown` until a handler narrows it. */
const envVariable = (env: unknown, name: string): unknown => (env as Record<string, unknown> | undefined)?.[name];

/**
 * Dev request-loop diagnostic. With `LUNORA_DEBUG_RPC` set on the worker env
 * (e.g. in `.dev.vars`), emit one line per RPC so a client-side request loop
 * shows up as a wall of identical entries in the dev server (vite / wrangler)
 * terminal — immediately naming the runaway function + shard. Off by default, so
 * it never adds noise in production unless the flag is explicitly set. Extracted
 * from `handleRpc` so the guard doesn't inflate that hot path's complexity.
 */
const logRpcDebug = (env: unknown, envelope: RpcEnvelope): void => {
    if (!(env as { LUNORA_DEBUG_RPC?: unknown } | undefined)?.LUNORA_DEBUG_RPC) {
        return;
    }

    // eslint-disable-next-line no-console -- intentional, flag-gated dev request-loop diagnostic
    console.warn(`[lunora:rpc] ${envelope.fanOut ? "fan-out" : `shard=${envelope.shardKey ?? "(root)"}`} ${envelope.functionPath}`);
};

/**
 * Resolve (and validate) the x402 charge tag for a single RPC: returns the paid
 * function's `.x402({ price })` tag, or `undefined` when the function is free.
 *
 * Fail-closed for everything this function can see — a paid function that is
 * fanned out, or one with no `x402Charge` gate configured on the worker, throws
 * here rather than being dispatched free. Extracted from `handleRpc` so the
 * paid-procedure guard doesn't inflate that hot path's cognitive complexity.
 *
 * With NO `functions` registry it can see nothing: the `.x402` tags live on that
 * registry, so there is no tag to read and every call looks free. That is not a
 * state this function can refuse (it would have to refuse every dispatch), and
 * {@link assertX402Configurable} catches only the converse — a gate configured
 * without a registry. The shard closes it instead: the origin marks each dispatch
 * whose paywall decision it could actually make (`ORIGIN_PAYWALL_HEADER`, stamped
 * by `forwardContext`), and the shard's `isPaidFunction` backstop refuses a paid
 * procedure that arrives unmarked. So a registry-less worker cannot serve a paid
 * procedure free; it fails the call.
 */
const resolveX402Charge = (envelope: RpcEnvelope, options: WorkerOptions): FunctionRegistryEntry["x402"] => {
    if (options.functions === undefined) {
        return undefined;
    }

    const x402Tag = options.functions[envelope.functionPath]?.x402;

    if (!x402Tag) {
        return undefined;
    }

    // Paid fan-out is unsupported: a challenge/settlement is one payment for one
    // resource, not N shards. Refuse rather than charge once and fan out.
    if (envelope.fanOut) {
        throw new LunoraError("a paid (`.x402`) function cannot be fanned out", { code: "BAD_REQUEST", status: 400 });
    }

    // Fail-closed: a paid function with no charge gate configured must NOT be
    // served free. Refuse with a config error rather than dispatch.
    if (!options.x402Charge) {
        throw new LunoraError(`function "${envelope.functionPath}" is marked paid (.x402) but no x402Charge gate is configured on the worker`, {
            code: "MISCONFIGURED",
            status: 500,
        });
    }

    return x402Tag;
};

/** The envelope keys whose original text may be forwarded to the shard verbatim (see {@link forwardsVerbatim}). */
const FORWARDABLE_ENVELOPE_KEYS = new Set(["args", "functionPath", "shardKey"]);

/**
 * Whether the request text can go to the shard as it arrived. The shard reads
 * `args` and `functionPath`, ignores `shardKey`, and parses with the same
 * `JSON.parse`, so it sees exactly the values validated here. Skipping the
 * re-stringify lets `-0` and an out-of-range numeral (`Infinity`) through
 * unnormalised — as a socket frame already delivers them. Any other key, and any
 * fan-out, takes the re-stringified body, so a key outside that set never
 * reaches the shard.
 */
const forwardsVerbatim = (body: object, fanOut: FanOutSpec | undefined): boolean =>
    fanOut === undefined && Object.keys(body).every((key) => FORWARDABLE_ENVELOPE_KEYS.has(key));

interface ParsedRpcEnvelope extends RpcEnvelope {
    /** The request body exactly as received: the bytes a relation hop's signature covers. */
    bodyText: string;
    /** The request body as received, when it is safe to forward unchanged; otherwise `undefined`. */
    forwardBody: string | undefined;
}

const parseEnvelope = async (request: Request): Promise<ParsedRpcEnvelope> => {
    // Read with a byte budget so a chunked / Content-Length-stripped body can't
    // bypass the size cap the header fast-path only loosely enforces.
    const text = await readBodyTextWithLimit(request);

    let body: unknown;

    try {
        body = JSON.parse(text);
    } catch {
        throw new LunoraError("RPC body must be valid JSON", { code: "BAD_REQUEST", status: 400 });
    }

    if (!body || typeof body !== "object" || typeof (body as { functionPath?: unknown }).functionPath !== "string") {
        throw new LunoraError("RPC envelope is missing `functionPath`", { code: "BAD_REQUEST", status: 400 });
    }

    // Read the untrusted fields off the raw parsed body (not the `RpcEnvelope`
    // cast) so these boundary checks narrow real `unknown` values rather than the
    // already-typed envelope shape.
    const raw = body as { args?: unknown; shardKey?: unknown };

    // `args` flows untrusted to `JSON.stringify` + the shard RPC body; reject a
    // non-object (`args: "x"` / `args: 5`) at the edge rather than forwarding a
    // malformed envelope the shard then has to defend against. Absent → `{}`.
    // Same guard the public REST surface applies (`assertArgsObject`) — one
    // check, so the two entry points can't drift.
    if (raw.args !== undefined) {
        assertArgsObject(raw.args, "RPC");
    }

    // `shardKey` flows to `resolveShard` → `idFromName(shardKey)`, which expects a
    // string; a non-string (`shardKey: 123`) would otherwise reach the DO
    // namespace untyped. Validate the type at the boundary (an empty string is a
    // valid named shard, so only the type is enforced).
    if (raw.shardKey !== undefined && typeof raw.shardKey !== "string") {
        throw new LunoraError("RPC `shardKey` must be a string", { code: "BAD_REQUEST", status: 400 });
    }

    const envelope = body as RpcEnvelope;

    const fanOut = validateFanOut(envelope.fanOut);
    const args = envelope.args ?? {};

    // SECURITY (confused-deputy): for the reserved `__lunora_relation__:*` fan-out,
    // `authorizeFanOut` is gated on `fanOut.table`, but the shard read uses
    // `args.table` (relation-fanout.ts). Left unreconciled, a client could
    // authorize a decoy table via `fanOut.table` and read a different, sensitive
    // table via `args.table` — a raw, RLS-blind cross-tenant dump. Bind the read
    // table to the authorized table (and reject an explicit mismatch) so the
    // authorized table is provably the table read. The legitimate reverse-relation
    // caller always sets both to the same value, so this is transparent to it.
    if (fanOut && envelope.functionPath.startsWith("__lunora_relation__:")) {
        const requestedTable = (args as { table?: unknown }).table;

        if (typeof requestedTable === "string" && requestedTable !== fanOut.table) {
            throw new LunoraError("RPC `args.table` must match the authorized `fanOut.table` for a relation fan-out", { code: "BAD_REQUEST", status: 400 });
        }

        (args as { table?: unknown }).table = fanOut.table;
    }

    return {
        args,
        bodyText: text,
        fanOut,
        forwardBody: forwardsVerbatim(body, fanOut) ? text : undefined,
        functionPath: envelope.functionPath,
        shardKey: envelope.shardKey,
    };
};

/** Per-isolate cache of a shard's relay count (the promotion probe), TTL-bounded so a promoted shard doesn't add a round-trip to every WS upgrade. */
interface RelayProbeEntry {
    expiresMs: number;
    relayCount: number;
}

const relayProbeCache = new Map<string, RelayProbeEntry>();

/** How long a relay-count probe is cached per isolate before the runtime re-asks the owner. */
const RELAY_PROBE_TTL_MS = 5000;

/**
 * Cap on the relay-probe cache. `shardKey` comes from the client-chosen `?shard=`
 * WS-upgrade param, so a client cycling distinct shard values would otherwise grow
 * this map monotonically for the isolate's lifetime. Bounded (oldest-out) so the
 * cache can't be turned into an unbounded memory sink.
 */
const RELAY_PROBE_MAX_ENTRIES = 4096;

/**
 * Ask the owner how many relays to spread new connections across for `shardKey`
 * (plan 075 Phase 2), cached per isolate so a promoted shard doesn't add a
 * round-trip to every WS upgrade. Fails closed to `0` (owner-served) on any error,
 * so a relay-probe hiccup can never break a connection.
 */
const probeRelayCount = async (namespace: ShardNamespaceLike, shardKey: string): Promise<number> => {
    const now = Date.now();
    const cached = relayProbeCache.get(shardKey);

    if (cached !== undefined && cached.expiresMs > now) {
        return cached.relayCount;
    }

    // Drop the stale entry on a read-miss so an expired, never-re-probed key can't
    // linger for the isolate's lifetime.
    if (cached !== undefined) {
        relayProbeCache.delete(shardKey);
    }

    let relayCount = 0;

    try {
        const response = await resolveShard(namespace, shardKey).fetch(new Request("https://shard.internal/_lunora/route"));

        if (response.ok) {
            const body: { relayCount?: unknown } = await response.json();

            if (typeof body.relayCount === "number" && body.relayCount > 0) {
                relayCount = Math.floor(body.relayCount);
            }
        }
    } catch {
        relayCount = 0;
    }

    // Bound the cache before inserting so a high-cardinality shard set can't grow
    // the map without limit.
    evictOldestEntry(relayProbeCache, RELAY_PROBE_MAX_ENTRIES);
    relayProbeCache.set(shardKey, { expiresMs: now + RELAY_PROBE_TTL_MS, relayCount });

    return relayCount;
};

/**
 * Find the env binding name holding the shard DO namespace, so the runtime can tell
 * each DO how to address its siblings for the relay hub (`x-lunora-shard-binding`).
 * Matched by identity against the un-jurisdictioned `options.shardDO`.
 * @returns the binding key (e.g. `"SHARD"`), or `undefined` when it can't be found (relay tier stays inert)
 */
const resolveShardBindingName = (env: unknown, namespace: ShardNamespaceLike): string | undefined => {
    if (env === null || typeof env !== "object") {
        return undefined;
    }

    return Object.entries(env).find(([, value]) => value === namespace)?.[0];
};

/**
 * What a caller already holds for one inbound call, handed down so the helpers
 * neither re-parse its URL nor re-serialize its envelope. Every field is
 * optional: absent, each helper derives it from the request as it would anyway.
 */
interface InboundCall {
    /** What this route does with a service-call token. Only the paths that resolve a caller's identity (`forwardContext`) read it. */
    callToken?: CallTokenPolicy;
    executionContext?: ExecutionContextLike;
    /** The envelope text {@link forwardsVerbatim} cleared for the shard. */
    forwardBody?: string;
    url?: URL;
}

/** An inbound call that states what its route does with a service-call token: every route that resolves an identity must say. */
type TokenPolicyCall = InboundCall & { callToken: CallTokenPolicy };

/** Build the POST the shard's `/rpc` route expects: `{ args, functionPath }` under the caller's headers, or `body` when the caller already holds that text. */
const shardRpcRequest = (
    functionPath: string,
    args: Record<string, unknown>,
    headers: Record<string, string>,
    body: string = JSON.stringify({ args, functionPath }),
    signal?: AbortSignal,
): Request => new Request("https://shard.internal/rpc", { body, headers, method: "POST", ...(signal === undefined ? {} : { signal }) });

/**
 * The server-minted `x-lunora-*` values the DOs trust verbatim on an upgrade: the
 * identity trio, plus the resolved client address.
 *
 * `x-lunora-client-ip` belongs here for the same reason the trio does — it is
 * stamped by `resolveForwardContext`, only where an address can be believed, and
 * never copied off the caller. Leaving it out did not merely drop the client's
 * forgery (correct) but the SERVER's own resolved value (not), so `ctx.ip` read
 * `undefined` for every subscription and stream query while the same procedure
 * over `/_lunora/rpc` saw a real address — silently pooling every socket into one
 * bucket under `rateLimit(…, { key: (ctx) => ctx.ip ?? "anonymous" })`.
 */
const SERVER_MINTED_HEADER_NAMES = ["x-lunora-userid", "x-lunora-identity", "x-lunora-identity-exp", "x-lunora-client-ip"] as const;

/**
 * SECURITY: strip any client-supplied copy of the server-minted headers from an
 * upgrade clone, then re-set the server's own values off
 * `resolveForwardContext`'s headers — an absent resolved value stays stripped, so
 * an anonymous caller can never smuggle a forged `x-lunora-userid` (or a chosen
 * `x-lunora-client-ip`) through to the DO.
 */
const setIdentityHeaders = (headers: Headers, forwardedHeaders: Record<string, string>): void => {
    for (const name of SERVER_MINTED_HEADER_NAMES) {
        headers.delete(name);

        const value = forwardedHeaders[name];

        if (value !== undefined) {
            headers.set(name, value);
        }
    }
};

/**
 * `Upgrade` is a case-insensitive token (RFC 9110 §7.8), so `WebSocket` and
 * `websocket` name the same upgrade. Every socket path checks through here.
 */
const isWebSocketUpgrade = (request: Request): boolean => request.headers.get("Upgrade")?.toLowerCase() === "websocket";

/**
 * Whether the request's bearer is a named admin token. A root token that happens
 * to have the same shape is not: it is forwarded as the root bearer it is.
 */
const isNamedAdminBearer = (request: Request, rootToken: string | undefined): boolean =>
    parseAdminTokenHeader(request.headers.get("authorization")) !== undefined && !checkBearerToken(request, rootToken);

/**
 * Clone an upgrade request's headers with EVERY client-supplied `x-lunora-*`
 * header stripped, then the server-minted identity trio re-set.
 *
 * SECURITY: the DOs trust `x-lunora-*` verbatim (identity trio;
 * `x-lunora-shard-binding`, used to address relay siblings via `env[binding]`;
 * `x-lunora-system` / `-client-ip` on the RPC path), so a forged copy that
 * survives the strip is a privilege escalation. Every upgrade path shares this
 * one implementation — two hand-rolled copies had already diverged, one of them
 * deleting from a LIVE `Headers` iterator, which skips entries and left forged
 * headers standing. The keys are snapshotted before deleting for exactly that
 * reason. Non-`x-lunora-` headers (crucially `Upgrade: websocket`) are preserved.
 */
const buildUpgradeHeaders = (request: Request, forwardedHeaders: Record<string, string>, rootToken: string | undefined): Headers => {
    const headers = new Headers(request.headers);

    // NOTE: the snapshot must stay in its own binding. Spreading inline in the
    // `for…of` trips `unicorn/no-useless-spread`, whose autofix drops the spread
    // and restores the live-iterator bug.
    const clientHeaderNames = [...headers.keys()];

    for (const name of clientHeaderNames) {
        if (name.startsWith("x-lunora-")) {
            headers.delete(name);
        }
    }

    // A named admin token's secret stays at the worker; shards learn of it only through a signed signal.
    if (isNamedAdminBearer(request, rootToken)) {
        headers.delete("authorization");
    }

    setIdentityHeaders(headers, forwardedHeaders);

    return headers;
};

/**
 * Constant-time-ish bearer check used by the admin endpoints. We accept the
 * token as a verbatim string match because the worker's existing
 * `Authorization` header handling is also plain — the per-shard gate is what
 * provides the constant-time check downstream.
 */

/**
 * Admin check for a browser WebSocket upgrade, which can't set an
 * `Authorization` header — so the token rides in the `?token=` query parameter
 * instead. Accepts only a short-lived sub-token minted by
 * `POST /_lunora/admin/ws-token`. The master admin token is never accepted in
 * the query string: it would land in access logs, browser history and `Referer`.
 * The `Authorization` header path (`requestIsAdmin`) is the only place the
 * master token authorizes a WS upgrade.
 */
const checkAdminWsToken = async (request: Request, expected: string | undefined): Promise<boolean> => {
    if (!expected || expected.length === 0) {
        return false;
    }

    const supplied = new URL(request.url).searchParams.get("token");

    if (supplied === null) {
        return false;
    }

    return verifyWsAdminToken(expected, supplied);
};

/**
 * The composed Lunora worker. `fetch` / `scheduled` are the standard Cloudflare
 * module-worker entrypoints (so the object can be re-exported directly as
 * `export default createWorker(...)`). `serverQuery` is the in-process fast-path
 * (PLAN4 §2.2) an SSR loader running inside the same worker calls to reach a
 * Lunora query without a self-`fetch` to `/_lunora/rpc`, with identity / RLS /
 * auth semantics identical to the HTTP path.
 */
interface LunoraWorker {
    /**
     * Cloudflare Email Routing entry. Lunora never serves one itself — it is here
     * so {@link withFrameworkWorker} can hand a framework host's own `email` back
     * out of the composed worker instead of dropping it.
     */
    email?: (message: unknown, env: unknown, context: ExecutionContextLike) => Promise<void>;
    fetch: (request: Request, env: unknown, context: ExecutionContextLike) => Promise<Response>;

    /**
     * Cloudflare Queues consumer entry — present only when the app declares push
     * queues. Forwards each delivered `MessageBatch` to the configured
     * {@link WorkerOptions.queue} handler; a no-op when none is set.
     */
    queue?: (batch: unknown, env: unknown, context: ExecutionContextLike) => Promise<void>;
    scheduled: (controller: ScheduledControllerLike, env: unknown, context: ExecutionContextLike) => Promise<void>;

    /**
     * In-process query/mutation dispatch for SSR loaders co-located in this
     * worker. Resolves identity off `request` (cookies / bearer / bookmark) and
     * runs the per-shard authorization gate exactly like `POST /_lunora/rpc`,
     * then dispatches to the owning shard — no network self-fetch. Returns the
     * raw shard {@link Response}, byte-identical to the HTTP path's, so callers
     * can `.json()` it (`{ result }` / `{ error }`) or forward it verbatim. Like
     * the worker's `fetch`, it never throws on a request fault: a denied auth
     * gate, a bad reference, or a downstream error comes back as the SAME JSON
     * error `Response` (`toErrorResponse`) the HTTP path returns.
     * @param request The inbound SSR request — its `cookie` / `authorization`
     * / `x-d1-bookmark` headers drive identity, exactly as the
     * HTTP RPC path reads them.
     * @param env The worker `env`, forwarded to `resolveIdentity`.
     * @param reference A generated function reference (`api.foo.bar`); its
     * `__lunoraRef` is the `"namespace:fn"` dispatched.
     * @param args The function arguments.
     * @param options Call options mirroring the RPC envelope.
     * @param options.context The host's `ExecutionContext`. Required to reach an
     * identity the platform supplies out-of-band rather than on the
     * request — `context.access` under a Worker-scoped Cloudflare
     * Access policy. Omit it there and the call resolves anonymous
     * while the same user's `/_lunora/rpc` traffic is authenticated.
     * @param options.shardKey Routes to a specific shard (omitted → the worker's
     * `defaultShardKey`).
     * @param options.waitUntil The host's `waitUntil`, so dispatch telemetry
     * whose export is deferred (a gzipped OTLP body) survives isolate teardown.
     */
    serverQuery: (
        request: Request,
        env: unknown,
        reference: unknown,
        args?: Record<string, unknown>,
        options?: { context?: ExecutionContextLike; shardKey?: string; waitUntil?: (promise: Promise<unknown>) => void },
    ) => Promise<Response>;
}

/**
 * Structurally detect a health probe for one `env` binding (plan 177). Auto-detection
 * is binding-name-agnostic and cheap: a D1 database (`.prepare`/`.batch`/`.dump`) gets
 * an active `SELECT 1` probe (critical); R2 / queue / Hyperdrive bindings get a
 * presence-only probe (non-critical, no billable remote op). Returns `undefined` for
 * a value that matches no known binding shape.
 */
const detectBindingProbe = (key: string, value: unknown): HealthProbe | undefined => {
    if (value === null || (typeof value !== "object" && typeof value !== "function")) {
        return undefined;
    }

    const shape = value as Record<string, unknown>;

    // D1Database: `.prepare` + `.batch` + `.dump`. Active `SELECT 1`.
    if (typeof shape["prepare"] === "function" && typeof shape["batch"] === "function" && typeof shape["dump"] === "function") {
        return d1Probe(`d1:${key}`, value as { prepare: (sql: string) => { first: () => Promise<unknown> } });
    }

    // R2Bucket: `.list` + `.head` + `.createMultipartUpload`. Presence only.
    if (typeof shape["list"] === "function" && typeof shape["head"] === "function" && typeof shape["createMultipartUpload"] === "function") {
        return presenceProbe(`r2:${key}`, true);
    }

    // Queue: `.send` + `.sendBatch`, no `.get`. Presence only.
    if (typeof shape["send"] === "function" && typeof shape["sendBatch"] === "function" && typeof shape["get"] !== "function") {
        return presenceProbe(`queue:${key}`, true);
    }

    // Hyperdrive: exposes a `connectionString` string. Presence only.
    if (typeof shape["connectionString"] === "string") {
        return presenceProbe(`hyperdrive:${key}`, true);
    }

    return undefined;
};

/**
 * Refuse to build a worker whose app routes shadow the reserved `/_lunora/*`
 * plane.
 *
 * The request handler consults `routes` BEFORE the internal table, and the admin
 * gate runs only on the internal branch — so a key like
 * `"/_lunora/admin/functions"` answers on the admin plane with no bearer check
 * and no `adminGate` evaluation, on every method (keys are pathname-only). That
 * is operator-authored rather than a remote attack, but it is the one way to wire
 * a handler onto the admin plane gate-free, and nothing about it reads as
 * dangerous at the call site. Accepts both key forms — `"/path"` and
 * `"METHOD /path"` — because both reach the same lookup.
 */
const assertNoReservedRoutes = (routes: Readonly<Record<string, unknown>> | undefined): void => {
    for (const key of Object.keys(routes ?? {})) {
        // `"METHOD /path"` keys carry the pathname after the first space; a bare
        // key IS the pathname.
        const pathname = key.slice(key.indexOf(" ") + 1);

        if (pathname === ADVISOR_PROCEDURES_PATH) {
            throw new LunoraError(`route "${key}" is the framework's advisor endpoint, which carries its own admin gate — pick a different path.`, {
                code: "MISCONFIGURED",
                status: 500,
            });
        }

        if (pathname.startsWith(RESERVED_PATH_PREFIX)) {
            throw new LunoraError(
                `route "${key}" is under the reserved ${RESERVED_PATH_PREFIX} prefix, which the framework owns. App routes registered there shadow the internal endpoint AND its admin gate — pick a path outside the prefix.`,
                { code: "MISCONFIGURED", status: 500 },
            );
        }
    }
};

/**
 * Refuse to build a worker whose paywall cannot see the functions it is meant to
 * charge for.
 *
 * `.x402({ price })` tags live on the `functions` registry, so with no registry
 * there is nothing to read them off: every paid procedure would dispatch FREE —
 * no 402, no settlement, no diagnostic — under a docblock promising the paywall
 * is fail-closed by construction. `defineApp()` always supplies the registry, so
 * only a hand-rolled `createWorker({ shardDO, x402Charge })` can land here, and
 * that is a configuration mistake with exactly one honest moment to report it:
 * when the worker is built. Warning per isolate while paid dispatches sail
 * through trades a revenue/authorization hole for a log line nobody reads.
 */
const assertX402Configurable = (options: WorkerOptions): void => {
    if (options.x402Charge !== undefined && options.functions === undefined) {
        throw new LunoraError(
            "`x402Charge` requires `functions`: paid (.x402) procedures are read from the function registry, so without it every paid procedure would dispatch FREE. Build the worker with `defineApp()` (which supplies the registry) or pass `functions` explicitly.",
            { code: "MISCONFIGURED", status: 500 },
        );
    }
};

/** A decline from the shard's claim path: the header only that path sets, so a handler's own 409 is not one. */
const isClaimDecline = (response: Response): boolean => response.status === 409 && response.headers.get(DISPATCH_DECLINED_HEADER) === "1";

/**
 * `createWorker` with the request `env` a worker built from a request (`createLunoraHandler`) falls back to when its
 * options carry none. Passed beside the options rather than written into them: the options object is the app's own (it
 * may be frozen, read through getters, or have its auth callbacks swapped later), so it is neither copied nor wrapped.
 * A bare `createWorker` passes none and stays strict.
 */
const buildWorker = (options: WorkerOptions, requestEnv?: unknown): LunoraWorker => {
    assertX402Configurable(options);

    // Resolved once here rather than per request: the trust policy is fixed for
    // the worker's lifetime, so a dispatch pays a single predicate call.
    const isTrustedUpstream = resolveTraceTrust(options.trustInboundTraceContext);
    const noticeDroppedTrace = createDroppedTraceNotice(options.trustInboundTraceContext);
    const defaultShard = options.defaultShardKey ?? "__root__";
    const defaultShardHeader = encodeShardHeader(defaultShard);

    // The worker knows `defaultShardKey`; the shard DO does not (see shared/scheduler-dispatch).
    const assertAgentRunOnDefaultShard = (functionPath: string, shardKey: string | undefined): void => {
        if (isAgentRunOffDefaultShard(functionPath, shardKey, defaultShard)) {
            throw new LunoraError(AGENT_RUN_OFF_DEFAULT_SHARD_MESSAGE, { code: "BAD_REQUEST", status: 400 });
        }
    };

    // Every admin fan-out (export, sync, apply, migrate, backup) goes through the
    // coordinator, so a worker configured without one gets a default whose
    // registry serves root and `.global()` tables and refuses to guess at a
    // `.shardBy()` table's keys (see `createDefaultShardRegistry`).
    const queryCoordinator =
        options.queryCoordinator ?? createQueryCoordinator({ registry: createDefaultShardRegistry(options.resolveTableSharding, defaultShard) });

    // The trust-boundary identity gate: only the PUBLIC data paths (RPC /
    // WebSocket / HTTP-action / server-query) use this wrapped resolver, which
    // validates every resolved identity against the `defineIdentity(...)` contract
    // (when configured) before it becomes `ctx.auth`. The admin forward path keeps
    // the raw `options.resolveIdentity` — admin is gated by the bearer / Access,
    // not the app's identity contract. See `wrapResolverWithContract`.
    const publicResolveIdentity: WorkerOptions["resolveIdentity"] = wrapResolverWithContract(options.resolveIdentity, options.identity);

    // Pin every DO this worker reaches to the configured jurisdiction exactly
    // once, here at the boundary. Downstream routing (`forwardToShard`,
    // `coordinator.fanOut`, the scheduler stubs) reads these derived namespaces
    // instead of `options.shardDO`/`options.schedulerDO`, so the residency
    // constraint flows everywhere without threading it through each call.
    // When `options.jurisdiction` is unset these are the bindings unchanged.
    //
    // `options.env` is how the pin tells a development runtime (which cannot pin,
    // and runs un-pinned with one logged line) from a deployed one (which must pin
    // or fail). It is also recorded for the call sites downstream that have no `env`.
    // A worker built from a request falls back to that request's `env`; a bare `createWorker` has none.
    // Only an absent `env` falls back: an explicit `null` keeps the pin strict.
    const optionsEnvironment = options.env;
    const workerEnvironment = optionsEnvironment === undefined ? requestEnv : optionsEnvironment;

    recordRuntimeEnvironment(workerEnvironment);

    // The declared one when the options carry none: a hand-written worker reaches the same objects as
    // the generated one, and `jurisdiction: false` keeps the un-pinned namespace. The generated worker
    // always passes its own, so nothing changes for it.
    const jurisdiction = resolveJurisdiction(options.jurisdiction);
    // Already resolved: `false` stops the pin from resolving "none" back into the declared one.
    const pinned = jurisdiction ?? false;

    // A worker that was given no `env` is judged strict, as `WorkerOptions.env` says. Passing `undefined` would let the pin
    // fall back to the isolate's record, so a worker built earlier in the same isolate with a development `env` could
    // make this one skip a pin it was never told it may skip. An empty `env` names no environment, which is strict.
    const pinEnvironment = workerEnvironment ?? {};

    // Whether the shard pin was skipped (the local runtime cannot pin): then nothing is pinned, so placement hints apply.
    let shardPinSkipped = false;

    const shardDO = pinNamespace(options.shardDO, pinned, pinEnvironment, "shard", () => {
        shardPinSkipped = true;
    });
    const schedulerDO = options.schedulerDO === undefined ? undefined : pinNamespace(options.schedulerDO, pinned, pinEnvironment, "scheduler");
    const primarySchedulerInstance = options.schedulerInstanceName ?? "default";
    /** The named scheduler instances this isolate has registered with the primary one. Registering is idempotent, so a cold isolate only repeats it. */
    const registeredSchedulerInstances = new Set<string>();
    // Each voice agent is its own `VoiceSessionDO` namespace, and its thread
    // transcript lives in that object's storage — it needs the same pin.
    const voiceAgents =
        options.voiceAgents === undefined
            ? undefined
            : Object.fromEntries(
                  Object.entries(options.voiceAgents).map(([name, namespace]) => [
                      name,
                      pinNamespace(namespace, pinned, pinEnvironment, `voice agent ${name}`),
                  ]),
              );

    /** One log line per isolate when a residency pin makes the placement hints inert. */
    let warnedPlacementUnderResidency = false;

    /**
     * Drop a region hint when the deployment is pinned to a jurisdiction.
     *
     * A jurisdiction is a hard residency constraint; a region is an advisory
     * hint. Composing them would mean asking the platform to honour both, and
     * that pairing is not something any runtime available here can answer:
     * workerd rejects `.jurisdiction()` outright ("Jurisdiction restrictions are
     * not implemented in workerd" — see `placement.workerd.test.ts`), so the
     * combination is unreachable in dev, in CI, and in every test, and would
     * first execute in production on exactly the deployments that chose
     * residency because correctness matters most to them.
     *
     * Shipping the untested pairing risks failing every dispatch to buy a
     * placement refinement; dropping the hint costs only the refinement, and the
     * jurisdiction already constrains placement to the region that matters. So
     * residency wins, and the operator is told once rather than left to wonder
     * why `shardRegion` reads as ignored.
     *
     * The exception is a development runtime that skipped the pin: nothing is
     * pinned there, a plain namespace accepts a hint (see `placement.workerd.test.ts`),
     * and claiming a residency pin would be false, so the hint goes through.
     */
    const placementUnderResidency = (locationHint: RegionHint | undefined): RegionHint | undefined => {
        if (locationHint === undefined || jurisdiction === undefined || shardPinSkipped) {
            return locationHint;
        }

        if (!warnedPlacementUnderResidency) {
            warnedPlacementUnderResidency = true;

            // eslint-disable-next-line no-console -- a silently ignored placement policy is worse than a log line
            console.warn(
                `[lunora] jurisdiction "${jurisdiction}" pins placement, so region hints (\`shardRegion\`, replica and relay placement) are not sent. Residency wins.`,
            );
        }

        return undefined;
    };

    /**
     * Every worker→shard hop, with the app's placement policy applied in one
     * place. A shard that already exists ignores the hint, so this is safe to
     * call on the hot path; a shard being created for the first time lands
     * where `options.shardRegion` says instead of wherever the creating request
     * happened to run.
     */
    const forwardToShard = async (
        namespace: ShardNamespaceLike,
        shardKey: string,
        request: Request,
        locationHint: RegionHint | undefined = options.shardRegion?.(shardKey),
    ): Promise<Response> => resolveShard(namespace, shardKey, placementUnderResidency(locationHint)).fetch(request);

    // Effective admin bearer for the request-time `/_lunora/admin/*` gates: the
    // explicit `options.adminToken`, or — when unset (the `composeWorker` default,
    // since the generated worker entry doesn't thread it) — `env.LUNORA_ADMIN_TOKEN`.
    // Resolved once per isolate from the first request's env (env is constant
    // within an isolate, so no cross-request race), mirroring `ensureSecurityResolved`.
    // Without this, the local Studio's admin calls would 403 even though both it
    // and the worker read the same `LUNORA_ADMIN_TOKEN` from `.dev.vars`.
    let envAdminToken: string | undefined;
    const effectiveAdminToken = (): string | undefined => options.adminToken ?? envAdminToken;

    // The env binding name holding the shard namespace, resolved once per isolate
    // from the first request's env (same env-is-constant reasoning as the admin
    // token). A replica needs it to address its owner — it is the only way a DO
    // learns how to reach a sibling — so a replica-routed read carries it the way
    // the WS-upgrade path already does for the relay tier.
    let shardBindingName: string | undefined;

    /**
     * Capture everything the worker derives from `env` once per isolate, on the
     * first request (env is constant within an isolate): the admin bearer and the
     * shard namespace binding name.
     */
    const captureEnvDerivedConfig = (env: unknown): void => {
        const record = (env ?? {}) as Record<string, unknown>;

        shardBindingName ??= resolveShardBindingName(env, options.shardDO);

        if (envAdminToken !== undefined || options.adminToken !== undefined) {
            return;
        }

        const value = record["LUNORA_ADMIN_TOKEN"];

        if (typeof value === "string" && value.length > 0) {
            envAdminToken = value;
        }
    };

    // Per-request admin grants from `options.adminGate` (e.g. a verified Cloudflare
    // Access identity). `handle` evaluates the async gate once for `/_lunora/admin/*`
    // requests and records the granted request here; the per-route gates consult it
    // through `requestIsAdmin`, so an Access-authorized request passes the same SYNC
    // gates the static bearer does — without threading async verification through
    // every extracted admin-route builder. A `WeakMap` keyed by the request lets the
    // entry be collected with the request, and concurrent requests never alias.
    // A named-token grant carries the token's name; an `adminGate` grant carries none.
    const adminGrants = new WeakMap<Request, { createdAt?: number; expiresAt?: number; scopes?: ReadonlyArray<AdminTokenScope>; tokenName?: string }>();

    // The unified admin predicate every `/_lunora/admin/*` gate routes through: the
    // static bearer, OR a grant `handle` recorded from `options.adminGate` or a
    // named admin token.
    const requestIsAdmin = (request: Request): boolean => checkBearerToken(request, effectiveAdminToken()) || adminGrants.has(request);

    // Root authority: everything `requestIsAdmin` admits except a named token. Gates
    // token management and the root admin sockets. A named token opens its own socket
    // through `resolveWsAdminAccess`, which checks its revocation on every upgrade and
    // ends the socket's authority within `NAMED_WS_ADMIN_SOCKET_WINDOW_MS`.
    const requestIsRootAdmin = (request: Request): boolean => {
        const grant = adminGrants.get(request);

        return checkBearerToken(request, effectiveAdminToken()) || (grant !== undefined && grant.tokenName === undefined);
    };

    // The SQL migration route's gate: the root token, or a named token minted with the `migrations` scope. The route
    // then runs only additive statements for a scoped caller (see `isRootAdmin` on the route). Anything else is refused
    // by name, so the caller knows which token to mint.
    const assertMigrationsAdmin = (request: Request): void => {
        if (requestIsRootAdmin(request) || (adminGrants.get(request)?.scopes ?? []).includes("migrations")) {
            return;
        }

        if (!requestIsAdmin(request)) {
            throw new LunoraError("admin endpoint requires a valid admin bearer", { code: "ADMIN_FORBIDDEN", status: 403 });
        }

        throw new LunoraError(
            "this named admin token has no `migrations` scope, so it cannot run SQL migrations. Mint one with `lunora admin-token create <name> --scope migrations`.",
            { code: "ADMIN_SCOPE_REQUIRED", status: 403 },
        );
    };

    // The named-token store lives on the default shard; the worker asks it under
    // the root token, which only the worker and the shards hold.
    const callTokenStore = async (functionPath: string, args: Record<string, unknown>): Promise<unknown> => {
        const root = effectiveAdminToken();

        if (root === undefined) {
            throw new LunoraError("named admin tokens require a configured LUNORA_ADMIN_TOKEN, which signs them", {
                code: "ADMIN_TOKEN_NOT_CONFIGURED",
                status: 400,
            });
        }

        const response = await forwardToShard(
            shardDO,
            defaultShard,
            shardRpcRequest(functionPath, args, { authorization: `Bearer ${root}`, "content-type": "application/json" }),
        );
        const body: { error?: { code?: string; message?: string }; result?: unknown } = await response.json();

        if (!response.ok || body.error !== undefined) {
            throw new LunoraError(body.error?.message ?? "admin token store unavailable", {
                code: body.error?.code ?? "SHARD_UNAVAILABLE",
                status: response.status,
            });
        }

        return body.result;
    };

    // Revocations are recorded outside the default shard's database, which a point-in-time
    // restore rewinds along with the token rows.
    // Pinned like every other Durable Object this worker reaches: a revocation names a token and
    // belongs inside the residency boundary the app asked for.
    const adminRevocations =
        options.adminRevocations === undefined
            ? undefined
            : createAdminRevocations(pinNamespace(options.adminRevocations, pinned, pinEnvironment, "admin revocations"), effectiveAdminToken);

    const adminTokenVerifier = createAdminTokenVerifier({
        listNames: async () => {
            const { tokens } = (await callTokenStore(LIST_ADMIN_TOKENS_OP, {})) as { tokens: { name: string }[] };

            return tokens.map((token) => token.name);
        },
        lookup: async (name, digest) => {
            try {
                const answer = (await callTokenStore(VERIFY_ADMIN_TOKEN_OP, { digest, name })) as {
                    createdAt?: unknown;
                    expiresAt?: unknown;
                    known?: unknown;
                    ok?: unknown;
                    scopes?: unknown;
                };

                if (answer.ok !== true) {
                    return { live: false, nameKnown: answer.known !== false };
                }

                // Either store saying "revoked" wins, and the earlier expiry, so a restored row cannot revive a token.
                // Without the outside store, or its answer, a named token fails closed.
                if (adminRevocations === undefined || typeof answer.createdAt !== "number") {
                    throw new LunoraError("the admin revocation store is not available", { code: "ADMIN_TOKEN_NOT_CONFIGURED", status: 400 });
                }

                const recorded = await adminRevocations.lookup(name, answer.createdAt);
                const expiresAt = earlierExpiry(typeof answer.expiresAt === "number" ? answer.expiresAt : undefined, recorded.expiresAt);

                if (recorded.revoked || (expiresAt !== undefined && expiresAt <= Date.now())) {
                    return { live: false, nameKnown: true };
                }

                // Scopes are read from the store's answer and kept only if recognised, so an unknown one grants nothing.
                const scopes = Array.isArray(answer.scopes) ? answer.scopes.filter(isAdminTokenScope) : [];

                return expiresAt === undefined
                    ? { createdAt: answer.createdAt, live: true, scopes }
                    : { createdAt: answer.createdAt, expiresAt, live: true, scopes };
            } catch (error) {
                // An unreachable store refuses rather than 500s (the root token still
                // works), uncached so the token recovers with the store. Logged, or an
                // outage reads exactly like a revoked token. Name and code only: the
                // secret never reaches this function and the digest stays out of logs.
                // eslint-disable-next-line no-console -- server-side diagnostic for a token-store outage
                console.error(`[lunora] admin token store lookup for "${name}" failed: ${isLunoraError(error) ? error.code : String(error)}`);

                return { live: false, nameKnown: true, transient: true };
            }
        },
    });

    /**
     * What an upgrade's `?token=` ticket proves. `root`: the root credential's own ticket (or bearer). `named`: a ticket
     * minted for a named admin token, whose token is still live; `until` is when the socket's authority ends. `refused`:
     * a named ticket whose token was revoked, expired or cannot be checked: unlike an unrecognised ticket it must not fall
     * through to an ordinary socket. `none`: no admin ticket at all.
     */
    type WsAdminAccess = { kind: "named"; name: string; scopes: AdminTokenScope[]; until: number } | { kind: "none" } | { kind: "refused" } | { kind: "root" };

    /**
     * Decide an upgrade's admin standing. A named ticket is stateless and signed, so it is only half the answer: the
     * revocation store is asked about its exact issuance on every upgrade (not the 30 s grant cache), failing closed
     * when it cannot answer.
     */
    const resolveWsAdminAccess = async (request: Request): Promise<WsAdminAccess> => {
        const secret = effectiveAdminToken();

        if (requestIsRootAdmin(request) || (await checkAdminWsToken(request, secret))) {
            return { kind: "root" };
        }

        const supplied = new URL(request.url).searchParams.get("token");

        if (secret === undefined || supplied === null || !isNamedWsAdminToken(supplied)) {
            return { kind: "none" };
        }

        const ticket = await verifyNamedWsAdminToken(secret, supplied);

        // Not a ticket this worker signed: an ordinary socket, which the shard does not read as admin whatever its URL says.
        if (ticket === undefined) {
            return { kind: "none" };
        }

        const now = Date.now();

        // From here the ticket is genuine, so a lapsed, revoked or unverifiable one is refused rather than opened as a plain socket.
        if (ticket.expiresAtMs <= now || adminRevocations === undefined) {
            return { kind: "refused" };
        }

        try {
            const recorded = await adminRevocations.lookup(ticket.name, ticket.createdAt);
            const expiresAt = earlierExpiry(ticket.tokenExpiresAt, recorded.expiresAt);
            const until = Math.min(now + NAMED_WS_ADMIN_SOCKET_WINDOW_MS, expiresAt ?? Number.POSITIVE_INFINITY);

            // Too little left to carry the upgrade to the shard: refuse rather than open a socket the shard would not admit.
            if (recorded.revoked || until - now < ADMIN_SIGNAL_MIN_TTL_MS) {
                return { kind: "refused" };
            }

            return { kind: "named", name: ticket.name, scopes: ticket.scopes, until };
        } catch {
            return { kind: "refused" };
        }
    };

    /**
     * Evaluate `options.adminGate` once for this request and record the grant
     * `requestIsAdmin` consults. A gate that throws degrades to "no grant" — fail
     * closed for the gate, open for the static bearer — so a request carrying a
     * valid admin token is never locked out and the throw never 500s the request.
     *
     * Callers decide WHERE it is worth paying for: `applyAdminGate` runs it for
     * `/_lunora/admin/*` (so the async verification never touches the `/_lunora/rpc`
     * + `/_lunora/ws` data hot path), and `serveReservedWorkerRpc` runs it for the
     * two admin RPCs the worker serves at `/_lunora/rpc`, after the envelope has
     * already named one of them.
     */
    const recordAdminGrant = async (request: Request): Promise<void> => {
        if (adminGrants.has(request)) {
            return;
        }

        const grant = isNamedAdminBearer(request, effectiveAdminToken()) ? await adminTokenVerifier.verify(request.headers.get("authorization")) : undefined;

        if (grant !== undefined) {
            adminGrants.set(request, { createdAt: grant.createdAt, expiresAt: grant.expiresAt, scopes: grant.scopes, tokenName: grant.name });

            return;
        }

        if (options.adminGate === undefined) {
            return;
        }

        try {
            // Polarity here is INVERTED — truthy GRANTS admin — so an unnarrowed
            // verdict is the worst of the three: a gate returning a claims object,
            // a `Response`, or `{ ok: false }` would unlock every `/_lunora/admin/*`
            // route. `grants` requires the exact `true`.
            if (await grants(options.adminGate(request, executionContextByRequest.get(request)))) {
                adminGrants.set(request, {});
            }
        } catch {
            // No grant recorded; `requestIsAdmin` still honours the static admin token.
        }
    };

    /**
     * Every forwarded header set this worker sends a shard, with the x402 paywall
     * marker stamped on.
     *
     * The marker says "this origin was able to decide whether the call is paid",
     * which is true exactly when it holds a `functions` registry to read the
     * `.x402({ price })` tag off. A worker built without one — `createLunoraHandler()`,
     * a hand-rolled `createWorker({ shardDO })` — cannot see the tag and would
     * dispatch every paid procedure FREE, under a paywall documented as fail-closed
     * by construction; unmarked, the shard refuses it instead (see
     * {@link resolveX402Charge} and the shard's `isPaidFunction` backstop).
     *
     * Stamped HERE rather than at each dispatch so no path can be added that
     * forgets it, and set on a record the origin builds from a fixed whitelist —
     * never copied off the caller — so it cannot be forged into a registry-less
     * worker.
     */
    // What an app hook (`x402Charge`, the REST rate limiter) is handed: the request, minus a service-call token it has no use for.
    const forHook = (request: Request): Request =>
        options.incomingCalls !== undefined && request.headers.has(CALL_TOKEN_HEADER) ? withoutCallToken(request, "copy") : request;

    const forwardContext = async (
        request: Request,
        env: unknown,
        resolveIdentity: WorkerOptions["resolveIdentity"],
        call: TokenPolicyCall,
    ): Promise<ForwardContext> => {
        // Before the identity resolver and independent of it, so an app with no `resolveIdentity` still verifies a
        // token, and a verified one never reaches the resolver's `authorization` + `cookie` memo.
        const verified = options.incomingCalls === undefined ? undefined : await verifyIncomingCall(request, env, options.incomingCalls, call.callToken);
        const resolved = await resolveForwardContext(
            request,
            env,
            resolveIdentity,
            options.trustedClientIpHeader,
            call.executionContext,
            call.url?.origin,
            verified === undefined ? undefined : { ...(call.callToken === "dispatch" ? { replayKey: verified.replayKey } : {}), verified },
        );

        if (options.functions !== undefined) {
            resolved.headers[ORIGIN_PAYWALL_HEADER] = ORIGIN_PAYWALL_APPLIED;
        }

        // A named admin token's secret never leaves the worker. A verified one is
        // replaced by a short-lived signal the shard checks with the root token;
        // an unverified one is simply dropped, so the shard refuses it as it would
        // any foreign bearer.
        if (resolved.headers["authorization"] !== undefined && isNamedAdminBearer(request, effectiveAdminToken())) {
            delete resolved.headers["authorization"];

            const tokenName = adminGrants.get(request)?.tokenName;

            if (tokenName !== undefined) {
                // Every signal re-verifies the token first, so a revoke that landed
                // since the grant (or between fan-out calls) stops it, and caps the
                // signal at the token's validity. A token that no longer verifies
                // gets no signal, and the shard refuses the call.
                const authorization = request.headers.get("authorization");
                const signal = async (): Promise<string | undefined> => {
                    const key = effectiveAdminToken();
                    const grant = key === undefined ? undefined : await adminTokenVerifier.verify(authorization);

                    if (key === undefined || grant?.name !== tokenName) {
                        return undefined;
                    }

                    // Not `grant.until` alone: that is the cache window's end, which a late hit
                    // leaves too little of for the shard hop. The token's own expiry still caps it.
                    const now = Date.now();

                    return mintAdminSignal(
                        key,
                        tokenName,
                        now,
                        Math.min(Math.max(grant.until, now + ADMIN_SIGNAL_MIN_TTL_MS), grant.expiresAt ?? Number.POSITIVE_INFINITY),
                        // The shard checks a scope-gated op (`commitRemoteWrites`) itself, so the scopes ride the signal.
                        grant.scopes,
                    );
                };
                const first = await signal();

                if (first !== undefined) {
                    resolved.headers[ADMIN_SIGNAL_HEADER] = first;
                }

                // A fan-out can outlive one signal, so each shard call gets a fresh one.
                refreshShardHeadersPerCall(resolved.headers, async ({ [ADMIN_SIGNAL_HEADER]: _stale, ...headers }) => {
                    const fresh = await signal();

                    return fresh === undefined ? headers : { ...headers, [ADMIN_SIGNAL_HEADER]: fresh };
                });
            }
        }

        return resolved;
    };

    /**
     * The {@link forwardContext} of a caller invoking a function over HTTP — the
     * RPC route, batch RPC, the REST surface and `serverQuery` — refusing a
     * lapsed credential with `TOKEN_EXPIRED` / 401 before anything runs.
     *
     * The WebSocket upgrades keep the plain {@link forwardContext}: the shard
     * stamps the expiry on the socket and drops it with the same code (4001) once
     * it passes, which is the only refusal a browser can read off a socket. The
     * admin routes keep it too — their authority is the admin credential, not
     * whichever session cookie rode along.
     */
    const forwardCallerContext = async (
        request: Request,
        env: unknown,
        resolveIdentity: WorkerOptions["resolveIdentity"],
        call: TokenPolicyCall,
    ): Promise<ForwardContext> => assertLiveCredential(await forwardContext(request, env, resolveIdentity, call));

    // Forward-context for the cross-shard admin orchestrators (migrate / rank /
    // pitr / export / import / …). They authorize fanned-out per-shard RPCs by
    // forwarding the inbound `Authorization` bearer, which an Access-authorized
    // admin request never carries — it presented a `Cf-Access-Jwt-Assertion`,
    // consumed by the edge `adminGate`. So an Access-only admin would clear the
    // edge gate yet have every downstream shard admin gate reject the fan-out.
    // When the request holds a recorded Access grant and brings no bearer of its
    // own, mint the worker's own configured admin token into the forwarded
    // headers, so the per-shard gates (which trust only the static bearer) accept
    // the orchestrated calls. No static token configured → nothing to mint, and
    // the operation fails closed downstream exactly as before.
    const resolveAdminForwardContext = async (request: Request, env: unknown): Promise<ForwardContext> => {
        // An admin route's authority is the admin credential: a service-call token elevates nothing there, and is not read.
        const context = await forwardContext(request, env, options.resolveIdentity, { callToken: "ignore" });

        const grant = adminGrants.get(request);

        if (grant !== undefined && grant.tokenName === undefined && context.headers["authorization"] === undefined) {
            const token = effectiveAdminToken();

            if (token !== undefined) {
                context.headers["authorization"] = `Bearer ${token}`;
            }
        }

        return context;
    };

    /**
     * The shard a client-originated call that names none goes to. The admin plane and the agent runs keep the fixed
     * default: an operator's session is not the tenant they look at, and the agent threads live on that one shard.
     */
    const omittedShardFor = async (owner: ShardOwner, functionPath?: string): Promise<string> => {
        if (options.shardForCaller === undefined || functionPath === AGENT_RUN_FUNCTION_PATH || functionPath?.startsWith("__lunora_admin__:") === true) {
            return defaultShard;
        }

        const chosen = await options.shardForCaller(owner);

        return chosen === undefined || chosen === "" ? defaultShard : chosen;
    };

    const shardOwner = (identity: ResolvedIdentity | null, caller: ServiceCaller | null): ShardOwner => (caller === null ? { identity } : { caller, identity });

    /** The shard a socket lives on. An upgrade and a re-authentication resolve it alike, so the second finds the first. */
    const socketShardFor = async (url: URL, identity: ResolvedIdentity | null, isAdmin: boolean): Promise<string> =>
        url.searchParams.get("shard") ?? (isAdmin ? defaultShard : omittedShardFor({ identity }));

    /** `envelope` with the shard it runs on filled in; a fan-out names none. */
    const withResolvedShard = async (envelope: RpcEnvelope, owner: ShardOwner): Promise<RpcEnvelope> =>
        envelope.fanOut || envelope.shardKey !== undefined ? envelope : { ...envelope, shardKey: await omittedShardFor(owner, envelope.functionPath) };

    // Fan-out and non-default shard routing are privileged: without an
    // `authorize*` callback a client-named non-default shard (potential
    // cross-tenant access) or a cross-shard fan-out is DEFAULT-DENIED. The
    // operator can restore the open posture explicitly with
    // `allowUnauthenticatedShardAccess: true` (e.g. a single-tenant app that
    // relies entirely on per-row RLS), which allows it and warns once so the
    // gap stays visible in logs. This fails closed by default — previously the
    // posture was warn-once-then-allow, which meant a production misconfig was
    // silent after the first request per isolate.
    let warnedUnauthenticatedShardAccess = false;

    /** One log line per isolate for a `replicaReads` that cannot take effect (see {@link replicaTargetFor}). */
    let warnedReplicaReadsWithoutRegistry = false;
    const warnReplicaReadsWithoutRegistry = (): void => {
        if (warnedReplicaReadsWithoutRegistry) {
            return;
        }

        warnedReplicaReadsWithoutRegistry = true;

        // eslint-disable-next-line no-console -- a silently inert feature flag is worse than a log line
        console.warn("[lunora] `replicaReads: true` has no effect without `functions` — read eligibility is decided from the function registry.");
    };

    const guardUnauthenticatedShardAccess = (kind: "fan-out" | "shard"): void => {
        if (!options.allowUnauthenticatedShardAccess) {
            const callback = kind === "fan-out" ? "authorizeFanOut" : "authorizeShard";

            throw new LunoraError(
                `${kind} access is default-denied: configure \`${callback}\` on the worker, or set \`allowUnauthenticatedShardAccess: true\` to explicitly allow unauthenticated ${kind} access (relying solely on per-row RLS).`,
                { code: kind === "fan-out" ? "FORBIDDEN_FANOUT" : "FORBIDDEN_SHARD", status: 403 },
            );
        }

        if (warnedUnauthenticatedShardAccess) {
            return;
        }

        warnedUnauthenticatedShardAccess = true;

        // eslint-disable-next-line no-console -- surface the acknowledged open authorization posture in logs
        console.warn(
            [
                `[lunora] SECURITY: serving ${kind} access with \`allowUnauthenticatedShardAccess: true\` and no \`authorizeShard\`/\`authorizeFanOut\` — `,
                `any caller (including unauthenticated ones) can target any shard / fan out across the table. `,
                `This is safe only if every table is protected by per-row RLS. Configure \`authorizeShard\`/\`authorizeFanOut\` to gate it.`,
            ].join(""),
        );
    };

    const workerContext: WorkerRuntimeContext = {
        assertAgentRunOnDefaultShard,
        // Getters calling through `options`, as the gates did before they moved out: a callback the
        // app swaps on its options object takes effect on the next request, and a method that reads
        // its policy through `this` still gets the options object.
        get authorizeFanOut() {
            return options.authorizeFanOut === undefined
                ? undefined
                : (identity: ResolvedIdentity | null, table: string, functionPath: string, caller?: ServiceCaller) =>
                      options.authorizeFanOut?.(identity, table, functionPath, caller) ?? false;
        },
        get authorizeShard() {
            return options.authorizeShard === undefined
                ? undefined
                : (caller: Parameters<NonNullable<WorkerOptions["authorizeShard"]>>[0]) => options.authorizeShard?.(caller) ?? false;
        },
        defaultShard,
        guardUnauthenticatedShardAccess,
        omittedShardFor,
    };

    const assertShardAuthorized = (
        identity: ResolvedIdentity | null,
        shardKey: string,
        isAdmin = false,
        functionPath?: string,
        caller?: ServiceCaller,
    ): Promise<void> => assertShardAuthorizedFor(workerContext, identity, shardKey, isAdmin, functionPath, caller);

    // The cross-shard orchestration (`migrate` / `rank` / `rankpage` /
    // `shard-traffic`) + single-shard `pitr` handlers live in a sibling module;
    // they reach the admin gate, coordinator, shard namespace, and forward
    // helpers through injected deps (mirroring the other extracted clusters).
    const orchestrationAdminRoutes = buildOrchestrationAdminRoutes({
        defaultShard,
        forwardToShard,
        isAdmin: requestIsAdmin,
        queryCoordinator,
        resolveForwardContext: resolveAdminForwardContext,
        shardDO,
        shardedTables: () => (options.listSchemaTables?.() ?? []).filter((table) => options.resolveTableSharding?.(table)?.mode.kind === "shardBy"),
    });

    /**
     * `ctx.live.publish` as the Worker forwards it to a shard: the HTTP action's
     * context and a queue consumer's both call this, so the wire encoding and the
     * refusal mapping cannot drift between them. `origin` only supplies the URL the
     * shard reads the pathname from; a queue has no request, so it passes a fixed
     * internal origin.
     *
     * `caller` decides the shard authorization. An HTTP action names its shard from
     * the request, so it passes the resolved identity and calling app and is gated exactly as
     * `fetchShard` / `forShard` gate the same shard (the default shard is exempt, as
     * there). A queue consumer or scheduled job passes `"trusted"`: it runs as worker
     * code with no HTTP caller, its shard comes from app code rather than a client,
     * and the scheduler dispatch path is trusted for the same reason (see
     * {@link dispatchToShard}). The reserved-name refusal applies to every caller.
     *
     * Wire-encode the payload once so bytes/bigint survive the hop; the shard embeds
     * it verbatim into the SSE frames. A topic with no subscribers is a no-op. A
     * refused or failed forward throws, so the caller sees the error rather than a
     * silent drop.
     */
    const forwardLiveToShard = async (
        origin: string,
        path: string,
        body: Record<string, unknown>,
        shardKey: string,
        caller: "trusted" | Pick<ShardCaller, "caller" | "identity">,
    ): Promise<Response> => {
        if (caller === "trusted") {
            // eslint-disable-next-line unicorn/no-null -- the anonymous identity sentinel is `null`, matching the identity contract
            await assertShardAuthorized(null, shardKey, true);
        } else if (shardKey !== defaultShard) {
            await assertShardAuthorized(caller.identity, shardKey, false, undefined, caller.caller);
        }

        return forwardToShard(
            shardDO,
            shardKey,
            new Request(new URL(path, origin), { body: JSON.stringify(body), headers: { "content-type": "application/json" }, method: "POST" }),
        );
    };

    const publishLiveToShard = async (
        origin: string,
        ref: LiveTopicRefLike,
        payload: unknown,
        publishOptions: { shardKey?: string } | undefined,
        caller: "trusted" | Pick<ShardCaller, "caller" | "identity">,
    ): Promise<void> => {
        const { __lunoraLive: stream, topic } = ref;
        const response = await forwardLiveToShard(
            origin,
            LIVE_PUBLISH_PATH,
            // eslint-disable-next-line unicorn/no-null -- an omitted publish payload is delivered as an explicit JSON null
            { data: encodeWire(payload ?? null), stream, topic },
            publishOptions?.shardKey ?? defaultShard,
            caller,
        );

        if (!response.ok) {
            throw await shardPublishRefusal(response, topic);
        }
    };

    /**
     * `ctx.live.revoke` as the Worker forwards it to a shard: the same shard authorization as a publish
     * (see {@link publishLiveToShard}), then the shard ends `userId`'s subscriptions to the topic. A
     * refused or failed forward throws, so the caller never takes a dropped revoke for a done one.
     * @returns the number of subscriptions the shard ended
     */
    const revokeLiveOnShard = async (
        origin: string,
        ref: LiveTopicRefLike,
        revokeOptions: { reason?: string; shardKey?: string; userId: string },
        caller: "trusted" | Pick<ShardCaller, "caller" | "identity">,
    ): Promise<number> => {
        const { __lunoraLive: stream, topic } = ref;
        const { reason, shardKey, userId } = revokeOptions;
        const response = await forwardLiveToShard(
            origin,
            LIVE_REVOKE_PATH,
            { ...(reason === undefined ? {} : { reason }), stream, topic, userId },
            shardKey ?? defaultShard,
            caller,
        );

        if (!response.ok) {
            throw await shardPublishRefusal(response, topic, "revoke");
        }

        const answer: { revoked?: unknown } = await response.json();

        return typeof answer.revoked === "number" ? answer.revoked : 0;
    };

    /**
     * Forward a server-initiated function call (a scheduler dispatch or a firing
     * cron job) to its shard: POST `{ functionPath, args }` to the shard's RPC.
     *
     * The app's `authorizeShard` gate is deliberately NOT applied here. It is a
     * gate on callers, and this dispatch has none: both entry points are already
     * inside the trust boundary (the worker's own `scheduled()` handler, and
     * `handleSchedulerDispatch`, which verifies an HMAC signature or admin bearer
     * before it gets here). Running the gate anyway meant passing a `null`
     * identity that the app could not distinguish from an anonymous end user, so
     * the natural gate (`identity?.userId !== undefined`) 403'd every cron and
     * scheduled job — with the DO retrying forever and nothing in the app's logs
     * naming the cause. The reserved `__lunora_admin__:*` RPCs are exempted from
     * the same gate for the same reason.
     */
    const dispatchToShard = async (
        functionPath: string,
        args: Record<string, unknown>,
        shardKey: string,
        mutationId?: string,
        forwardedIdentity?: { identity?: string; userId?: string },
        traceparent?: string,
        scheduledFor?: number,
    ): Promise<Response> => {
        // The scheduler-dispatch endpoint takes `functionPath` off a request body and a
        // cron target is app-authored — neither can legitimately be the reserved
        // fan-out-only reader, and this path stamps the system flag below.
        assertNotReservedRelationPath(functionPath);
        assertAgentRunOnDefaultShard(functionPath, shardKey);

        // `x-lunora-system` marks this as a trusted server-initiated dispatch so the
        // shard may run `internal` functions (scheduled/cron jobs are typically
        // internal). Authorization was already enforced above; this header is set
        // only here, never on the client RPC path.
        //
        // The paywall marker rides along for the same reason: a scheduler/cron fire
        // has no HTTP caller to charge, so running a `.x402`-tagged target unpaid is
        // the deliberate answer, not an origin that failed to look. Without it the
        // shard's paid backstop would refuse every cron-scheduled paid procedure.
        // This path is already admin/HMAC-gated and may call any `internal`
        // function, so it is strictly more privileged than the paywall it passes.
        // The shared builder carries the trust-boundary headers; see `shared/system-dispatch-headers`.
        const headers = buildSystemDispatchHeaders({ forwardedIdentity, mutationId, scheduledFor, traceparent });

        return forwardToShard(shardDO, shardKey, shardRpcRequest(functionPath, args, headers));
    };

    /**
     * Start a durable-workflow instance: resolve `binding` off `env` and
     * `create()` it with `args` as its `params`. A missing/malformed binding is a
     * hard failure (the job can't run) surfaced as a 500, so the caller's
     * invocation fails rather than silently no-op'ing. Shared by cron-fire
     * ({@link runOneCronJob}) and one-shot scheduler dispatch
     * ({@link handleSchedulerDispatch}); `label` names the caller in the error.
     *
     * `instanceId` is the idempotency key, and the two callers answer it
     * differently on purpose.
     *
     * **Scheduler dispatch passes the record's dedup key.** That path is at-least-once: a
     * DO eviction, an edge 502 or a transport blip after this origin already
     * started the workflow makes `SchedulerDO.dispatch()` report failure, and
     * `recordRetry` re-fires the SAME record up to `MAX_RETRY_ATTEMPTS` times
     * (`reindexOrphanedRecords` and `drainRecord`'s swallowed post-success cleanup
     * re-fire it too). Without an id Cloudflare mints a fresh random instance for
     * each of those, so one scheduled job runs its whole pipeline up to five times
     * — while two scheduler docblocks justify the retry loop with "idempotent
     * dispatch keyed by record id". The SchedulerDO keeps the key inside the
     * engine's own `^[a-zA-Z0-9_][a-zA-Z0-9-_]*$` (and well inside its 100-char
     * ceiling) — so `create({ id })` accepts it. That containment is the whole
     * reason the leading character is constrained at all: base64url mints `-` as
     * often as any other character, and a leading one is a VALIDATION rejection
     * here, which {@link isDuplicateInstanceError} does not match and the
     * scheduler therefore retries to `dead:` five attempts later. A sender without a
     * key falls back to the bare record id. The key differs per scheduling, which is
     * what keeps a job scheduled under a reused id from being taken for the
     * previous job's instance.
     *
     * **The cron path passes nothing.** There is no record id there, every
     * scheduled fire of an expression is a distinct run, and the admin "Run now"
     * trigger has to be repeatable on demand — a stable per-job key would make the
     * second fire a duplicate and silently never run again. Cron has no re-fire
     * loop to dedupe against, so a fresh instance per fire is the correct
     * semantics rather than a gap.
     *
     * A duplicate-instance rejection is therefore SUCCESS: it is the proof that a
     * previous attempt's create already landed. Every other rejection propagates,
     * so the record stays retryable.
     */
    const startWorkflowInstance = async (
        binding: string,
        args: Record<string, unknown>,
        source: { context?: ExecutionContextLike; env: unknown },
        label: string,
        instanceId?: string,
    ): Promise<void> => {
        const candidate = resolveWorkflowHandle<WorkflowBindingLike>(source.env, source.context?.exports, binding, ["create"]);

        if (candidate === undefined) {
            throw new LunoraError(`${label} targets workflow "${binding}", which is on neither ctx.exports nor env`, {
                code: "CRON_JOB_FAILED",
                status: 500,
            });
        }

        // `args` may carry app-forwarded, user-derived input (e.g. a public
        // mutation's `ctx.scheduler.runAfter(workflowRef, args)`) — reject the
        // reserved workflow branch-marker key at this trust boundary the same as
        // every other create surface, or a forged marker could reach a child's
        // `event.payload` and spoof events into an arbitrary workflow instance.
        if (hasBranchMarker(args)) {
            throw new LunoraError(`${label} params ${BRANCH_MARKER_REJECTION}`, {
                code: "BAD_REQUEST",
                status: 400,
            });
        }

        try {
            await candidate.create(instanceId === undefined ? { params: args } : { id: instanceId, params: args });
        } catch (error: unknown) {
            if (!isDuplicateInstanceError(error)) {
                throw error;
            }
        }
    };

    /**
     * A scheduled agent run's shard and owner are the record's, which the scheduling side
     * stamped (the shard it ran on, the user it ran for) and the dispatch signature covers; a
     * `shardKey` or `owner` in the args may be a client's (see {@link WorkerOptions.agentWorkflows}).
     * A declared list says which workflows are agents, and a plain workflow's params are its
     * own. Without a list, any scheduled workflow may be an agent run, so neither key in the
     * args is ever trusted: only the record's are kept.
     */
    const scheduledWorkflowParams = (
        workflow: string,
        args: Record<string, unknown>,
        record: { runOwner?: unknown; shardKey?: unknown },
    ): Record<string, unknown> => {
        const runShard = typeof record.shardKey === "string" && record.shardKey.length > 0 ? record.shardKey : undefined;
        const runOwner = typeof record.runOwner === "string" && record.runOwner.length > 0 ? record.runOwner : undefined;

        if (options.agentWorkflows !== undefined && !options.agentWorkflows.includes(workflow)) {
            return args;
        }

        return withRunOwner(withRunShard(args, runShard), runOwner);
    };

    /**
     * Run one code-defined cron job: start its durable workflow instance, or
     * dispatch its function to the shard (a non-2xx response is a failure).
     * Throws a {@link LunoraError} on failure so both the scheduled-fire loop and
     * the manual `/cron-jobs/run` trigger surface the same error shape.
     */
    const runOneCronJob = async (
        job: CronJobDispatch,
        env: unknown,
        context: ExecutionContextLike | undefined,
        traceparent?: string,
        scheduledFor?: number,
    ): Promise<void> => {
        if (job.workflow) {
            // Cron args are app-authored, not client input, so a `shardKey` in them is the run's shard (see the AgentRunInput docs).
            await startWorkflowInstance(job.workflow, job.args ?? {}, { context, env }, `cron job "${job.name}"`);

            return;
        }

        if (job.functionPath === undefined) {
            throw new LunoraError(`cron job "${job.name}" has neither a function target nor a workflow target`, {
                code: "CRON_JOB_FAILED",
                status: 500,
            });
        }

        // The tick's planned time rides along so the shard records the job's start lag, as a scheduled job's does.
        const response = await dispatchToShard(job.functionPath, job.args ?? {}, job.shardKey ?? defaultShard, undefined, undefined, traceparent, scheduledFor);

        if (!response.ok) {
            // A failed background job is operationally a 500-class "didn't run",
            // not a client error — keep the shard's transport status in the
            // message rather than overloading the error `status`.
            throw new LunoraError(`cron job "${job.name}" (${job.functionPath}) failed with shard status ${String(response.status)}`, {
                code: "CRON_JOB_FAILED",
                status: 500,
            });
        }
    };

    /** The `<CODE>_NOT_CONFIGURED` 400 a guarded admin route throws when its backing option is absent. */
    interface NotConfiguredError {
        code: string;
        message: string;
    }

    // --- Shared admin-endpoint helpers --------------------------------------
    // Every admin route shares the same "valid bearer, else 403; required option
    // configured, else <CODE>_NOT_CONFIGURED 400" preamble. Centralizing it keeps
    // the gate uniform — a change to the auth posture touches one place.

    /** Throw 403 unless the request carries a valid admin bearer. */
    const assertAdminAuthorized = (request: Request): void => {
        if (!requestIsAdmin(request)) {
            throw new LunoraError("admin endpoint requires a valid admin bearer", { code: "ADMIN_FORBIDDEN", status: 403 });
        }
    };

    const assertRootAdmin = (request: Request): void => {
        assertAdminAuthorized(request);

        if (!requestIsRootAdmin(request)) {
            throw new LunoraError("this admin endpoint requires the root admin token; named admin tokens cannot use it", {
                code: "ADMIN_ROOT_REQUIRED",
                status: 403,
            });
        }
    };

    // The live-connection mint's gate: root authority, or a named token granted `studio:live`. A named token is refused by
    // scope rather than as "root only", so the caller knows which token to mint.
    const assertWsTokenMinter = (request: Request): void => {
        assertAdminAuthorized(request);

        if (requestIsRootAdmin(request) || (adminGrants.get(request)?.scopes ?? []).includes("studio:live")) {
            return;
        }

        throw new LunoraError(
            "this named admin token has no `studio:live` scope, so it cannot open the Studio console's live connection. Mint one with `lunora admin-token create <name> --scope studio:live`.",
            { code: "ADMIN_SCOPE_REQUIRED", status: 403 },
        );
    };

    /** Assert admin auth, then assert a worker option is configured; return it (narrowed non-undefined). */
    const requireAdminOption = <T>(request: Request, value: T | undefined, notConfigured: NotConfiguredError): T => {
        assertAdminAuthorized(request);

        if (value === undefined) {
            throw new LunoraError(notConfigured.message, { code: notConfigured.code, status: 400 });
        }

        return value;
    };

    /** The scheduler instance holding cron leases, run history and the pause flag, or `undefined` when the worker has none. */
    const cronRunStub = (): ResolvedShard | undefined => (schedulerDO === undefined ? undefined : resolveShard(schedulerDO, primarySchedulerInstance));

    const deploymentPause = createDeploymentPause({
        assertAdmin: assertAdminAuthorized,
        // The WS ticket too: Studio's live views upgrade `/_lunora/ws` with `?token=`, since a browser socket cannot carry the bearer header.
        // The `adminGate` grant is recorded here because `applyAdminGate` only covers `/_lunora/admin/*`: an Access-only operator's
        // RPCs carry no bearer and would otherwise be refused.
        isAdmin: async (request) => {
            await recordAdminGrant(request);

            // The ticket is for the upgrade it was minted for: on any other request a
            // ticket lifted from a socket URL would lift the pause for that call.
            const isUpgrade = request.headers.get("upgrade")?.toLowerCase() === "websocket";

            if (requestIsAdmin(request)) {
                return true;
            }

            if (!isUpgrade) {
                return false;
            }

            const { kind } = await resolveWsAdminAccess(request);

            // A named ticket lifts the pause for the Studio's socket only, not for every upgrade a caller could aim it at.
            return kind === "root" || (kind === "named" && new URL(request.url).pathname === WS_PATH);
        },
        instanceStub: (name) => (schedulerDO === undefined ? undefined : resolveShard(schedulerDO, name)),
        stub: cronRunStub,
    });

    const isPaused = async (): Promise<boolean> => {
        const state = await deploymentPause.read();

        return state.paused;
    };

    /**
     * Dispatch every code-defined cron job declared under the firing expression,
     * collecting per-job failures into `errors` so one failing job neither aborts
     * the others nor is swallowed. Each job runs under its own overlap lease: a
     * tick that lands while the previous run of the same job is still going is
     * skipped (and recorded as such) rather than run concurrently with it.
     * @returns how many jobs were declared under `cron` — 0 means the expression
     * matched nothing, which the caller reports rather than treating as success.
     */
    const runCronJobs = async (
        cron: string,
        env: unknown,
        context: ExecutionContextLike,
        errors: Error[],
        toError: (error: unknown) => Error,
        traceparent?: string,
        scheduledTime?: number,
    ): Promise<number> => {
        const cronJobs = options.cronJobs?.[cron];

        if (!cronJobs) {
            return 0;
        }

        const stub = cronRunStub();

        for (const job of cronJobs) {
            // eslint-disable-next-line no-await-in-loop -- intentional: jobs on one expression run sequentially for deterministic order and to avoid a concurrent-RPC herd against a single shard
            const gate = await beginCronRun(stub, job.name);

            if (gate.skip) {
                continue;
            }

            try {
                // eslint-disable-next-line no-await-in-loop -- see above
                await runOneCronJob(job, env, context, traceparent, scheduledTime);
                // eslint-disable-next-line no-await-in-loop -- see above
                await endCronRun(stub, job.name, gate);
            } catch (error: unknown) {
                errors.push(toError(error));
                // eslint-disable-next-line no-await-in-loop -- see above
                await endCronRun(stub, job.name, gate, error);
            }
        }

        return cronJobs.length;
    };

    /**
     * Manually trigger one code-defined cron job by name — the same dispatch the
     * scheduled fire uses, on demand from the studio's "Run now" action. Looks the
     * job up across every cron expression (names are unique project-wide), runs it
     * once, and reports success or the dispatch error. Admin-gated like the other
     * `/_lunora/admin/*` mutations.
     */
    const handleRunCronJob = async (request: Request, env: unknown, context?: ExecutionContextLike): Promise<Response> => {
        assertAdminAuthorized(request);

        assertMethod(request, "POST", "cron-jobs run");

        if (!options.cronJobs) {
            throw new LunoraError("cron-jobs run endpoint requires a `cronJobs` map on the worker", { code: "CRON_JOBS_NOT_CONFIGURED", status: 400 });
        }

        const body = (await readJsonBodyWithLimit(request)) as { name?: unknown };
        const name = typeof body.name === "string" ? body.name : "";

        if (name === "") {
            throw new LunoraError("cron-jobs run endpoint requires a job `name`", { code: "BAD_REQUEST", status: 400 });
        }

        const job = Object.values(options.cronJobs)
            .flat()
            .find((candidate) => candidate.name === name);

        if (!job) {
            throw new LunoraError(`no cron job named "${name}" is registered`, { code: "CRON_JOB_NOT_FOUND", status: 404 });
        }

        const stub = cronRunStub();
        const gate = await beginCronRun(stub, job.name);

        if (gate.skip && gate.reason === "paused") {
            throw new LunoraError(`cron job "${name}" was not run: the deployment is paused`, { code: "DEPLOYMENT_PAUSED", status: 503 });
        }

        if (gate.skip) {
            throw new LunoraError(`cron job "${name}" is already running`, { code: "CRON_JOB_IN_FLIGHT", status: 409 });
        }

        try {
            await runOneCronJob(job, env, context);
        } catch (error: unknown) {
            await endCronRun(stub, job.name, gate, error);

            throw error;
        }

        await endCronRun(stub, job.name, gate);

        return Response.json({ name, ran: true }, { status: 200 });
    };

    /**
     * Renew the pool slot of the attempt `candidate` names while its handler runs, every third of
     * the scheduler's claim ceiling (`DISPATCH_CLAIM_CEILING_MS`, which its slots lapse at), so two
     * renewals can fail before the slot does. Without it a job outliving the ceiling loses its slot and another
     * pooled job runs beside it past `maxConcurrency`. Returns the function that stops it.
     *
     * A renewal that fails is only logged: the slot then lapses at the ceiling, as it would have.
     * `renewed: false` means the slot no longer lists this attempt, so the timer stops.
     */
    const keepPoolSlotAlive = (candidate: { attempt?: unknown; dedupKey?: unknown; id?: unknown; instanceName?: unknown; pool?: unknown }): (() => void) => {
        const { attempt, dedupKey, id, pool } = candidate;

        if (!schedulerDO || typeof pool !== "string" || typeof attempt !== "string" || typeof dedupKey !== "string" || typeof id !== "string") {
            return () => {};
        }

        const instanceName = typeof candidate.instanceName === "string" && candidate.instanceName.length > 0 ? candidate.instanceName : "default";
        const body = JSON.stringify({ attempt, dedupKey, id, pool });
        const timer: ReturnType<typeof setInterval> = setInterval(() => {
            resolveShard(schedulerDO, instanceName)
                .fetch(new Request("https://scheduler.internal/pool/renew", { body, headers: { "content-type": "application/json" }, method: "POST" }))
                .then(async (response) => {
                    if (!response.ok) {
                        // A 4xx (a body the scheduler refuses, a scheduler without the route) never
                        // succeeds on a retry; a 5xx may.
                        if (response.status < 500) {
                            clearInterval(timer);
                        }

                        throw new Error(`SchedulerDO /pool/renew answered ${String(response.status)}`);
                    }

                    const answer: { renewed?: unknown } = await response.json();

                    if (answer.renewed === false) {
                        clearInterval(timer);
                    }

                    return undefined;
                })
                .catch((error: unknown) => {
                    // eslint-disable-next-line no-console -- the dispatch handler has no request-scoped logger; the host captures console
                    console.warn(
                        `[lunora] pooled job "${id}" could not renew its slot in pool "${pool}": ${error instanceof Error ? error.message : String(error)}`,
                    );
                });
        }, DISPATCH_CLAIM_CEILING_MS / 3);

        return () => {
            clearInterval(timer);
        };
    };

    /**
     * Release a workpool job's concurrency slot after its action settles, by
     * calling the SAME SchedulerDO instance's `/complete` (routed via the echoed
     * `instanceName`). No-op for non-pooled jobs.
     *
     * Best-effort in the sense that a failure must not fail the dispatch the
     * scheduler awaits — but understand what that costs: `reservePoolSlot` holds a
     * durable slot for the scheduling, and without a `/complete` naming it the slot
     * is held until the scheduler's claim ceiling (`DISPATCH_LEASE_MS`, fifteen
     * minutes from the attempt's start or last renewal) reclaims it. At the default
     * `maxConcurrency: 1` every later job waits that long. Every early return from a dispatch
     * that reserved a slot must reach this call — except a claim decline, whose
     * slot belongs to the attempt still running (see {@link handleSchedulerDispatch}).
     */
    const releasePoolSlot = async (candidate: {
        attempt?: unknown;
        dedupKey?: unknown;
        id?: unknown;
        instanceName?: unknown;
        pool?: unknown;
    }): Promise<void> => {
        const pool = typeof candidate.pool === "string" && candidate.pool.length > 0 ? candidate.pool : undefined;

        if (!pool || !schedulerDO || typeof candidate.id !== "string") {
            return;
        }

        const instanceName = typeof candidate.instanceName === "string" && candidate.instanceName.length > 0 ? candidate.instanceName : "default";

        try {
            await resolveShard(schedulerDO, instanceName).fetch(
                new Request("https://scheduler.internal/complete", {
                    // The key names the scheduling that owns the slot; the id alone may since belong
                    // to a new job holding a slot of its own. `attempt` names this attempt's share of
                    // it, so a re-fire sharing the slot keeps it held until it settles too. Both
                    // callers run after the dispatch handler checked the key.
                    body: JSON.stringify({ attempt: candidate.attempt, dedupKey: candidate.dedupKey, id: candidate.id, pool }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
            );
        } catch {
            // Swallowed so a release failure can't fail the dispatch the scheduler
            // awaits; the slot is then held until the scheduler's claim ceiling (see above).
        }
    };

    /**
     * Receiver for the `SchedulerDO`'s scheduled-job dispatch. The scheduler DO
     * POSTs `{ functionPath, args, shardKey, scheduledFor, id }` as raw JSON,
     * authenticated by an HMAC-SHA-256 (base64url) signature in the
     * `x-lunora-scheduler-signature` header. The signature covers the
     * `x-lunora-scheduler-timestamp` header, the forwarded identity headers and the
     * exact body, and it is refused outside a five-minute window (secret in
     * `env.LUNORA_SCHEDULER_SECRET`), or — when no HMAC secret is configured on
     * the scheduler — an `authorization: Bearer <admin token>` fallback. An
     * unsigned/forged request is rejected with 403; we never run a job we can't
     * authenticate.
     *
     * On success the job is dispatched through the SAME shard-forward path as
     * `/_lunora/rpc` and the shard's response is propagated. This request's own
     * signature/bearer check IS the authorization — the app's `authorizeShard`
     * gate judges end-user callers and does not run here (see
     * {@link WorkerOptions.authorizeShard}).
     */
    const handleSchedulerDispatch = async (request: Request, env: unknown, context?: ExecutionContextLike): Promise<Response> => {
        assertMethod(request, "POST", "Scheduler dispatch");

        // Read the raw body verbatim (byte-budgeted) — the HMAC is computed over
        // these exact bytes, so we must verify before re-encoding/parsing.
        const rawBody = await readBodyTextWithLimit(request);

        const envRecord = (env ?? {}) as Record<string, unknown>;
        const schedulerSecret = typeof envRecord["LUNORA_SCHEDULER_SECRET"] === "string" ? envRecord["LUNORA_SCHEDULER_SECRET"] : undefined;
        const adminBearer = options.adminToken ?? (typeof envRecord["LUNORA_ADMIN_TOKEN"] === "string" ? envRecord["LUNORA_ADMIN_TOKEN"] : undefined);

        // A signature wins when both sides hold the secret; otherwise the admin bearer
        // is the credential. The rules are shared with the Node dispatch route.
        const authenticated = await verifySchedulerDispatch(request, rawBody, { adminToken: adminBearer, schedulerSecret });

        if (!authenticated) {
            // `DISPATCH_UNAUTHENTICATED`, never a plain `FORBIDDEN`: this refusal
            // is about the CALLER's credentials, not about the function it asked
            // for. Dispatch consumers (`@lunora/queue`, `@lunora/workflow`) treat
            // a 403 as deterministic and ack the message instead of retrying — so
            // a rotated secret would silently drain the queue one message per
            // delivery. The distinct code is what keeps this retryable.
            throw new LunoraError("Scheduler dispatch requires a valid signature or admin bearer", { code: "DISPATCH_UNAUTHENTICATED", status: 403 });
        }

        let body: unknown;

        try {
            body = JSON.parse(rawBody);
        } catch {
            throw new LunoraError("Scheduler dispatch body must be valid JSON", { code: "BAD_REQUEST", status: 400 });
        }

        const candidate = (body ?? {}) as {
            args?: unknown;
            attempt?: unknown;
            dedupKey?: unknown;
            dedupScope?: unknown;
            functionPath?: unknown;
            id?: unknown;
            instanceName?: unknown;
            pool?: unknown;
            runOwner?: unknown;
            scheduledFor?: unknown;
            shardKey?: unknown;
            workflow?: unknown;
        };

        const args = (candidate.args ?? {}) as Record<string, unknown>;

        // The scheduler's per-record `dedupKey` is the idempotency key, so an at-least-once
        // re-fire (a retry after the origin response was lost but the side effect already
        // committed) is deduped rather than double-applying the job, while a NEW job scheduled
        // under a reused caller id is not answered from the previous one's result. The bare
        // record id is the fallback for a body that carries no key. Derived BEFORE the workflow
        // branch below, which returns: that branch is exactly the one the scheduler's retry loop
        // re-fires, and leaving it without an id let one scheduled workflow run its whole
        // pipeline once per retry attempt. The key also names the pool slot this job owns.
        const recordId = typeof candidate.id === "string" && candidate.id.length > 0 ? candidate.id : undefined;
        // A supplied key the SchedulerDO would have refused is a forged or hand-built body: refuse
        // it here, or a header-illegal character makes the shard forward's `new Request` throw.
        if (candidate.dedupKey !== undefined && !isDedupKey(candidate.dedupKey)) {
            throw new LunoraError(`Scheduler dispatch: ${DEDUP_KEY_GRAMMAR_MESSAGE}`, { code: "INVALID_INPUT", status: 400 });
        }

        const dedupKey = candidate.dedupKey ?? recordId;

        // A workflow/agent target starts a durable instance (the args become its
        // `params`) rather than dispatching a function to a shard — the
        // workflow/agent is reached off the Worker's `ctx.exports` (or `env`), not the DO.
        // The dedup key becomes the INSTANCE id, so a re-fire attaches to the
        // running instance instead of starting a second one. An instance id is
        // already per workflow class, so the bare key is enough here; the function
        // path below scopes it by function and scheduling user instead.
        //
        // It still releases its pool slot. `Scheduler.runAt` accepts a
        // `WorkflowReference` alongside `RunOptions.pool`, and `reservePoolSlot`
        // reserves for ANY record carrying `pool` — so a pooled workflow job DOES
        // hold a slot, and returning before the release below wedged the pool for
        // good at the default `maxConcurrency: 1`.
        if (typeof candidate.workflow === "string" && candidate.workflow.length > 0) {
            // Deliberately NOT decoded here. A function target's args are decoded by
            // the shard, but a workflow target's become Workflow `params`, which
            // Cloudflare serialises as JSON into durable storage — so a decoded
            // `bigint` fails creation outright and a decoded `Date` silently arrives
            // as a string. The wire form IS JSON-safe, so it travels intact and
            // `@lunora/workflow`'s `createWorkflowRunContext` decodes it where the
            // handler reads `params`.
            await startWorkflowInstance(
                candidate.workflow,
                scheduledWorkflowParams(candidate.workflow, args, candidate),
                { context, env },
                "scheduled workflow",
                dedupKey,
            );

            await releasePoolSlot(candidate);

            return Response.json({ ok: true }, { status: 200 });
        }

        if (typeof candidate.functionPath !== "string" || candidate.functionPath.length === 0) {
            throw new LunoraError("Scheduler dispatch is missing `functionPath`", { code: "BAD_REQUEST", status: 400 });
        }

        const shardKey = typeof candidate.shardKey === "string" && candidate.shardKey.length > 0 ? candidate.shardKey : defaultShard;

        // A server-initiated dispatch may forward a verified caller identity on the
        // `x-lunora-userid` / `x-lunora-identity` headers (e.g. a voice session
        // attributing its `agents:*` thread writes to the socket's user). This
        // endpoint is admin-bearer/HMAC gated, so the caller is already trusted; the
        // headers pass through to the shard alongside the system flag for RLS.
        const identity = readForwardedDispatchIdentity(request);

        // The caller (a trigger's `ctx.run`, the scheduler DO) already opened a
        // trace and named it on the request; forward it so the dispatched function
        // is a CHILD of the work that asked for it rather than its own trace.
        // The job's due time rides along so the shard can record how late it started;
        // a sender predating the field simply leaves the metric unrecorded.
        const scheduledFor = typeof candidate.scheduledFor === "number" ? candidate.scheduledFor : undefined;
        // The pool slot keeps the body's own key; only the shard's replay id is scoped.
        const mutationId = await scheduledDispatchMutationId(candidate.functionPath, candidate.dedupScope, dedupKey);
        const stopRenewing = keepPoolSlotAlive(candidate);
        const response = await dispatchToShard(
            candidate.functionPath,
            args,
            shardKey,
            mutationId,
            identity,
            request.headers.get("traceparent") ?? undefined,
            scheduledFor,
        ).finally(stopRenewing);

        // A claim decline (the header only the shard's claim path sets) means this record's first
        // attempt is still running: its own dispatch releases the slot when it settles, or the
        // scheduler's claim ceiling does if that one was cut off. Releasing here
        // would let another pooled job run beside it past `maxConcurrency`.
        if (isClaimDecline(response)) {
            return response;
        }

        // Workpool jobs hold a concurrency slot until the action settles; release
        // it. Best-effort only in that a failure can't fail this dispatch — a
        // missed release holds the slot until the scheduler's claim ceiling (see
        // `releasePoolSlot`).
        await releasePoolSlot(candidate);

        return response;
    };

    // The `__lunora_admin__:getAuthAuditLog` handler. Unlike the shard-forwarded
    // `__lunora_admin__:*` ops, the auth audit trail is D1-backed (via
    // `@lunora/auth`'s `SqlExecutor`), so it is intercepted in `handleRpc` and
    // served HERE — admin-gated (`assertAdminAuthorized`, default-closed) through
    // the injected `authAuditReader`.
    const getAuthAuditLog = buildGetAuthAuditLog({
        assertAdmin: assertAdminAuthorized,
        getReader: () => options.authAuditReader,
    });

    // Admin-gated like the audit read: it explains, for any caller the admin names, what the
    // app's policies would decide.
    const explainAccess = buildExplainAccess({
        assertAdmin: assertAdminAuthorized,
        // Own entries only: an inherited key such as `constructor` names no registered function.
        getFunction: (functionPath) => {
            if (options.functions === undefined || !Object.hasOwn(options.functions, functionPath)) {
                return undefined;
            }

            return options.loadFunction === undefined ? options.functions[functionPath] : options.loadFunction(functionPath);
        },
        identityContract: options.identity,
        knownTables: options.listSchemaTables,
        rlsProtectedTables: options.rlsProtectedTables,
    });

    // The auth jurisdiction-move ops (copy, purge): worker-served for the same reason —
    // the auth objects are reached through the injected move, not a shard. Root-only:
    // a forced copy overwrites pinned auth rows and a purge drops auth tables, writes
    // the named-token auth policy refuses everywhere else.
    const authJurisdictionMove = buildAuthJurisdictionMoveRpc({
        assertAdmin: assertRootAdmin,
        getMove: () => options.authJurisdictionMove,
    });

    // The `__lunora_admin__:aiChat` handler. Worker-served for a different reason
    // than its auth-audit sibling: not because its data lives elsewhere, but
    // because a multi-turn exchange must not occupy the DO's single-threaded
    // admin dispatch. See `ai-chat-rpc.ts`.
    const aiRpcDeps: AiChatRpcDeps = {
        assertAdmin: assertAdminAuthorized,
        resolveToolHeaders: refreshedShardHeaders,
        defaultShardKey: () => defaultShard,

        /*
         * `resolveAdminForwardContext`, not the raw `authorization` header: an
         * Access-authorized admin presents `Cf-Access-Jwt-Assertion` and never a
         * bearer, and the DO's own gate trusts only the static bearer — so that
         * deployment class had every tool call answered 403 by the shard.
         */
        forwardToShard: async (request, env) => {
            const context = await resolveAdminForwardContext(request, env);
            const token = effectiveAdminToken();

            /*
             * Whether tools are offered keys on a CONFIGURED admin token, not on
             * whatever `authorization` the caller sent: the shard trusts only the
             * static bearer, so an unrelated bearer from an Access-only admin would
             * otherwise be forwarded, read as "tools available", and refused 403
             * on every call. The caller already cleared the admin gate, so the
             * configured token is the credential to present; none configured means
             * nothing to present, and the header is dropped (fail closed).
             */
            if (adminGrants.get(request)?.tokenName !== undefined) {
                // A named token's calls keep exactly what `forwardContext` gave them: no bearer, and a
                // signal that vouches for that token alone. Presenting the root bearer here would let a
                // named token's tool calls pass every root-only gate on the shard.
            } else if (token === undefined) {
                delete context.headers["authorization"];
            } else {
                context.headers["authorization"] = `Bearer ${token}`;
            }

            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- defined further down this closure and only ever read per request; the same exception this file already takes for `resolvedSecurity`
            return { forward: forwardRpcToShard, headers: context.headers };
        },
        // Fall back to the request's env so a hand-wired worker (`createLunoraHandler`,
        // a hand-written `createWorker`) matches the shard's one-shot ops, which read
        // `env.AI` and `env.LUNORA_AI_OPT_IN` directly. Codegen sets the options
        // from the same two vars, so it behaves identically.
        getBinding: (env) => options.aiChatBinding ?? (envVariable(env, "AI") as AiRunBinding | undefined),
        optInLevel: (env) => asOptInLevel(options.aiOptInLevel ?? envVariable(env, "LUNORA_AI_OPT_IN")),
        approvalSecret: (env) => {
            const secret = envVariable(env, "LUNORA_AI_APPROVAL_SECRET");

            return typeof secret === "string" ? secret : undefined;
        },
    };

    const aiChat = buildAiChat(aiRpcDeps);

    /*
     * `__lunora_admin__:aiAvailable`, built from the SAME deps object as the chat
     * op above — which is the whole point of it being worker-served. It used to be
     * a shard handler narrowing `env.LUNORA_AI_OPT_IN` for itself, so the level the
     * Studio displayed was a second answer rather than a report of the one the
     * chat gate enforces.
     */
    const aiAvailable = buildAiAvailable(aiRpcDeps);
    const aiOneShotGate = buildAiOneShotGate(aiRpcDeps);

    /**
     * Serve the gated `__lunora_admin__:listPushSubscriptions` admin RPC — the
     * Studio Notifications page's read of registered `@lunora/notify` devices.
     * Default-closed (non-admin bearer → 403 FORBIDDEN); a `{ kind?, userId?,
     * limit? }` filter is pushed DOWN to the store (indexed + bounded server-side,
     * default cap 1000). Reads through `options.notifySubscriptionStore`
     * (bound by codegen from `defineNotify({ store })`); when absent — no notify
     * store configured — returns an empty device list rather than erroring. Every
     * device is projected to strip the Web Push `keys` and FCM `token` delivery
     * secrets so they never leave the worker.
     */
    const listPushSubscriptions = async (request: Request, args: Record<string, unknown> | undefined): Promise<Response> => {
        assertAdminAuthorized(request);

        const store = options.notifySubscriptionStore;

        if (store === undefined) {
            return Response.json({ result: encodeWire({ subscriptions: [] }) }, { headers: { "content-type": "application/json" }, status: 200 });
        }

        const rawKind = args?.["kind"];
        const rawUserId = args?.["userId"];
        const rawLimit = args?.["limit"];
        // Narrow `kind` to the store's union so the typed filter crosses the
        // structural boundary; a stray value simply means "no kind filter".
        const kindFilter = rawKind === "fcm" || rawKind === "web-push" ? rawKind : undefined;
        const userIdFilter = typeof rawUserId === "string" && rawUserId !== "" ? rawUserId : undefined;
        // Default a bound so the admin page never ships an unbounded table; a client
        // may request a smaller page but not an unbounded one. TRUNCATE FIRST, then
        // test `> 0`: a fractional request in (0, 1) truncates to 0, which the store
        // reads as "no LIMIT" (unbounded) — so a truncated-to-nothing limit must fall
        // back to the default cap, never collapse to 0 and leak the full table.
        const truncatedLimit = typeof rawLimit === "number" && Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 0;
        const limit = truncatedLimit > 0 ? Math.min(truncatedLimit, 1000) : 1000;

        // Push `{ kind, userId, limit }` DOWN to the store — filtered + bounded
        // server-side (indexed in the D1 store), not list-all-then-filter-in-memory.
        const stored = await store.list({ kind: kindFilter, limit, userId: userIdFilter });

        const subscriptions: NotifySubscriptionDevice[] = stored
            // Defense-in-depth: `{ kind, userId }` are pushed DOWN to `store.list`
            // above for the indexed perf win, but a store that ignores the filter (a
            // non-filtering `SubscriptionStore` implementation, or a test double) would
            // otherwise return everything. Re-apply the same predicate in memory so the
            // RPC is correct regardless of the store — `null` and absent `userId` both
            // read as anonymous, matching the store's `userId IS NULL` semantics.
            .filter((device) => {
                if (kindFilter !== undefined && device.kind !== kindFilter) {
                    return false;
                }

                // `null` and absent `userId` both read as anonymous, matching the
                // store's `userId IS NULL` semantics (and `userIdFilter`, which is
                // `null | string`) — a legitimate null site.
                // eslint-disable-next-line unicorn/no-null -- comparison mirrors the store's `userId IS NULL`
                return userIdFilter === undefined || (device.userId ?? null) === userIdFilter;
            })
            // Strip delivery secrets (`keys`, `token`) — the browser only needs the
            // endpoint / kind / owner / timestamps + last-send status.
            .map(({ keys: _keys, token: _token, ...device }) => device);

        // Same envelope as the shard-forwarded admin ops — see the note on
        // `getAuthAuditLog`. `client.query()` reads `decodeWire(body.result)`.
        return Response.json({ result: encodeWire({ subscriptions }) }, { headers: { "content-type": "application/json" }, status: 200 });
    };

    /**
     * Handle the reserved single-shard RPCs the worker serves itself rather than
     * forwarding to a shard: the D1-backed auth-audit read, the notify
     * device-list read, the RLS `explainAccess` op, and the two assistant ops (`aiChat` and the `aiAvailable`
     * probe that reports the level `aiChat` gates on) — all admin-gated and
     * default-closed. Returns a `Response`
     * to short-circuit `handleRpc`, or `undefined` to let normal shard dispatch
     * proceed. A fan-out envelope is never worker-served. The fan-out-only
     * relation-prefix guard lives in `assertDispatchableEnvelope`, which runs first.
     */
    const serveReservedWorkerRpc = async (request: Request, envelope: RpcEnvelope, env: unknown): Promise<Response | undefined> => {
        if (envelope.fanOut) {
            return undefined;
        }

        /*
         * Give an Access-authorized admin a grant for THIS request before any
         * worker-served admin op checks for one.
         *
         * `applyAdminGate` deliberately skips `/_lunora/rpc` so the gate never runs
         * on the data hot path — but every op below is admin-gated and reached over
         * exactly that path, so no grant was ever recorded for them. An operator
         * whose only credential is Access (no static bearer) got `ADMIN_FORBIDDEN`
         * from all three, however well their gate was configured.
         *
         * Keyed on the ENVELOPE, not the path: the hot path is ordinary function
         * calls, and they do not start with the admin prefix, so they still never
         * pay for the gate.
         */
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- `applyAdminGate` is defined further down this closure and only ever called per request; the same exception this file already takes for `forwardRpcToShard`
        await (envelope.functionPath.startsWith(ADMIN_FUNCTION_PREFIX) ? applyAdminGate(request, ADMIN_PATH_PREFIX) : Promise.resolve());

        if (envelope.functionPath === GET_AUTH_AUDIT_LOG_OP) {
            return getAuthAuditLog(request, envelope.args ?? {});
        }

        if (envelope.functionPath === LIST_PUSH_SUBSCRIPTIONS_OP) {
            return listPushSubscriptions(request, envelope.args);
        }

        if (envelope.functionPath === EXPLAIN_ACCESS_OP) {
            return explainAccess(request, envelope.args ?? {});
        }

        if (envelope.functionPath === AI_CHAT_OP) {
            const args = envelope.args ?? {};

            // `LunoraClient.streamRpc` documents `shardKey` as an option and puts it
            // on the envelope; the tools read it from the args. The args win, so the
            // Studio (which sends both) is unchanged.
            return aiChat(request, args["shardKey"] === undefined && envelope.shardKey !== undefined ? { ...args, shardKey: envelope.shardKey } : args, env);
        }

        if (envelope.functionPath === AI_AVAILABLE_OP) {
            return aiAvailable(request, envelope.args ?? {}, env);
        }

        const disabledOneShot = aiOneShotGate(request, envelope.functionPath, env);

        if (disabledOneShot !== undefined) {
            return disabledOneShot;
        }

        return authJurisdictionMove(request, envelope.functionPath, envelope.args ?? {});
    };

    // The data-movement admin routes (export / sync / connector-sync / apply /
    // import) live in a sibling module; the export/import row producers are
    // injected because they close over the worker options and are shared with
    // the scheduled R2 backup (mirroring the other extracted clusters).
    /** Audit an import half no shard records itself, on the default shard, under the importer's own headers. */
    const recordImportAudit =
        (headers: Record<string, string>): RecordImportAudit =>
        async (args) => {
            const response = await forwardToShard(shardDO, defaultShard, shardRpcRequest(RECORD_IMPORT_AUDIT_OP, args, headers));

            if (!response.ok) {
                throw new LunoraError(`the default shard answered HTTP ${String(response.status)}`, { code: "INTERNAL", status: 500 });
            }
        };

    /** A staged import's context: the effective admin token seals its staged chunks, and its global / section halves are audited. */
    const importSessionContext = (headers: Record<string, string>, authorizeImport: AuthorizeImport): ImportSessionContext => {
        return {
            authorizeImport,
            coordinator: queryCoordinator,
            headers,
            namespace: shardDO,
            options: { ...options, adminToken: effectiveAdminToken() },
            recordAudit: recordImportAudit(headers),
        };
    };

    const authTableGate = createAuthTableGate(options.globalAuthTables ?? [], requestIsRootAdmin);

    const dataMovementAdminRoutes = buildDataMovementAdminRoutes({
        applyGlobals: options.applyGlobals,
        assertAdmin: assertAdminAuthorized,
        assertRootAdmin,
        authTableGate,
        exportCursorStore: options.exportCursorStore,
        exportReadsTable: (table) => exportReadsTable(options, table),
        exportSinks: options.exportSinks,
        defaultShardKey: defaultShard,
        // Codegen supplies the schema's table list, so "every table" is a real list
        // rather than an empty one. It used to be hardcoded empty with a note that
        // the seam "stays for a host that can" enumerate — `listSchemaTables` is
        // that host, and leaving this blind kept CDC sync and the export tap
        // discovering no shards at all.
        knownTables: () => [...(options.listSchemaTables?.() ?? [])],
        queryCoordinator,
        resolveForwardContext: resolveAdminForwardContext,
        shardDO,
        exportSectionRows: (sections) => exportSectionRows(options, sections),
        prepareExportRows: async (headers, tables) => prepareExportRows(options, queryCoordinator, headers, tables, shardDO),
        importSession: {
            // An abort only drops staged rows, so it needs no auth-section check.
            abort: async (headers, session) =>
                abortImport(
                    importSessionContext(headers, () => undefined),
                    session,
                ),
            commit: async (headers, session, authorizeImport) => commitImport(importSessionContext(headers, authorizeImport), session),
            replace: async (request, headers, tables, authorizeImport) => replaceImport(request, importSessionContext(headers, authorizeImport), tables),
            stage: async (request, headers, session, tables, authorizeImport) =>
                stageImport(request, importSessionContext(headers, authorizeImport), session, tables),
        },
        streamingImport: async (request, resolveHeaders, dryRun, onConflict, authorizeImport) =>
            // The effective admin token (option or env): restore staging seals its chunks under it. Headers resolve late, at the
            // shard fan-out and again per audit entry, so a slow upload cannot outlive a named token's short-lived shard signal.
            streamingImport(
                request,
                { ...options, adminToken: effectiveAdminToken() },
                queryCoordinator,
                resolveHeaders,
                shardDO,
                dryRun,
                onConflict,
                async (args) => recordImportAudit(await resolveHeaders())(args),
                authorizeImport,
            ),
        syncGlobals: options.syncGlobals,
    });

    // `lunora migrate apply`: the generated SQL files, run against the D1 global plane. A named token needs the
    // `migrations` scope, and a scoped caller runs additive statements only; the root token runs anything.
    const sqlMigrationAdminRoutes = buildSqlMigrationAdminRoutes({
        applySqlMigrations: options.applySqlMigrations,
        assertAdmin: assertMigrationsAdmin,
        isAdmin: requestIsAdmin,
        isRootAdmin: requestIsRootAdmin,
    });

    /** Read a query param, collapsing missing (`null`) and empty (`""`) to `undefined`. */
    const queryParameter = (url: URL, name: string): string | undefined => {
        const value = url.searchParams.get(name);

        return value === null || value === "" ? undefined : value;
    };

    /**
     * Parse the shared `limit` / `offset` paging params off an admin GET request.
     * Negative values are clamped to `undefined` (limit) / `0` (offset) so a
     * `?limit=-5` or `?offset=-1` never reaches the introspectors as a malformed
     * SQL `LIMIT`/`OFFSET`.
     */
    const parsePaging = (request: Request): { limit?: number; offset?: number } => {
        const url = new URL(request.url);
        const limitParameter = url.searchParams.get("limit");
        const offsetParameter = url.searchParams.get("offset");
        const limit = limitParameter === null ? undefined : Number.parseInt(limitParameter, 10);
        const offset = offsetParameter === null ? undefined : Number.parseInt(offsetParameter, 10);

        return {
            limit: limit !== undefined && Number.isFinite(limit) && limit >= 0 ? limit : undefined,
            offset: offset !== undefined && Number.isFinite(offset) && offset >= 0 ? offset : undefined,
        };
    };

    const requireSchedulerNamespace = (): ShardNamespaceLike => {
        if (schedulerDO === undefined) {
            throw new LunoraError("scheduled endpoints require a `schedulerDO` namespace on the worker", { code: "SCHEDULER_NOT_CONFIGURED", status: 400 });
        }

        return schedulerDO;
    };

    const authorizeSchedulerNamespace = (request: Request): ShardNamespaceLike => {
        assertAdminAuthorized(request);

        return requireSchedulerNamespace();
    };

    // The `/_lunora/admin/scheduled*` handlers live in a sibling module; they reach
    // the admin gate, scheduler-namespace requirement, and resolved stub through
    // injected deps (mirroring the other extracted clusters below).
    const scheduledAdminRoutes = buildScheduledAdminRoutes({
        checkWsAdmin: async (request) => requestIsRootAdmin(request) || checkAdminWsToken(request, effectiveAdminToken()),
        authorizeSchedulerNamespace,
        primaryInstanceName: primarySchedulerInstance,
        requireSchedulerNamespace,
    });

    // `/_lunora/admin/workflows*` — the studio's window onto Cloudflare Workflows
    // execution state. The REST client is built outside this package (by the
    // codegen worker entry, via `options.workflowsClient`); `@lunora/workflow` is a
    // devDep whose types are bundled by packem, so the published runtime carries no
    // `@lunora/workflow` runtime dep. Absent the client, the proxy reports "not configured".
    const workflowsAdminRoutes = buildWorkflowsAdminRoutes({
        assertAdmin: assertAdminAuthorized,
        resolveWorkflowsClient: options.workflowsClient ?? (() => undefined),
    });

    // The `/_lunora/admin/storage/*` + `/_lunora/admin/vector/*` handlers live in
    // sibling modules (mirroring `./auth-admin-routes`); they reach the admin gate,
    // option registry, and request helpers through injected deps.
    const storageAdminRoutes = buildStorageAdminRoutes({
        assertAdmin: assertAdminAuthorized,
        assertRootAdmin,
        parsePaging,
        queryParameter,
        readBodyBytes: readBodyBytesWithLimit,
        requireAdminOption,
        storage: {
            storageBuckets: options.storageBuckets,
            storageDelete: options.storageDelete,
            storageDownload: options.storageDownload,
            storageList: options.storageList,
            storageSignedUrl: options.storageSignedUrl,
            storageUpload: options.storageUpload,
        },
    });

    // The `/_lunora/admin/backup/*` handlers live in a sibling module; they reach
    // the admin gate, the worker options and the body reader through injected deps.
    const backupAdminRoutes = buildBackupAdminRoutes({
        options,
        readJsonBody: readJsonBodyWithLimit,
        requireAdminOption,
    });

    const vectorAdminRoutes = buildVectorAdminRoutes({
        readJsonBody: readJsonBodyWithLimit,
        requireAdminOption,
        vectorIntrospector: options.vectorIntrospector,
    });

    const adminTokenRoutes = buildAdminTokenRoutes({
        assertAdmin: assertAdminAuthorized,
        assertRootAdmin,
        callStore: callTokenStore,
        evict: adminTokenVerifier.evict,
        identify: (request) => {
            const grant = adminGrants.get(request);

            if (grant?.tokenName !== undefined) {
                return { expiresAt: grant.expiresAt, kind: "named", name: grant.tokenName, scopes: [...(grant.scopes ?? [])] };
            }

            return { kind: checkBearerToken(request, effectiveAdminToken()) ? "root" : "gate" };
        },
        revocations: adminRevocations,
        readJsonBody: readJsonBodyWithLimit,
    });

    const kvAdminRoutes = buildKvAdminRoutes({
        kvIntrospector: options.kvIntrospector,
        readJsonBody: readJsonBodyWithLimit,
        requireAdminOption,
    });

    const logArchiveAdminRoutes = buildLogArchiveAdminRoutes({
        logArchive: options.logArchive,
        readJsonBody: readJsonBodyWithLimit,
        requireAdminOption,
    });

    const introspectionAdminRoutes = buildIntrospectionAdminRoutes({
        assertAdmin: assertAdminAuthorized,
        authTableGate,
        options: {
            cronJobs: options.cronJobs,
            functions: options.functions,
            globalIntrospector: options.globalIntrospector,
            architecture: options.architecture,
            openApiSpec: options.openApiSpec,
            openRpcSpec: options.openRpcSpec,
        },
        parsePaging,
        queryParameter,
        requireAdminOption,
    });

    // Health / readiness probes (plan 177). Probes are resolved per-request from
    // the invocation `env` — Cloudflare bindings only exist at request time — so a
    // fresh registry always reflects the live deployment. Auto-detection is
    // structural (no static binding-name knowledge) and deliberately cheap: the
    // DO probe issues one reachability request, D1 runs `SELECT 1`, and R2 / queue
    // / Hyperdrive are presence-only (never a billable remote op).
    const resolveHealthProbes = (env: unknown): ReadonlyArray<HealthProbe> => {
        const probes: HealthProbe[] = [];

        // Durable Object reachability — the one dependency every deployment has.
        // Prefer the runtime's own shard namespace, falling back to `env.SHARD`.
        const namespace = (shardDO as ShardNamespaceLike | undefined) ?? (env as { SHARD?: ShardNamespaceLike } | undefined)?.SHARD;

        if (namespace !== undefined) {
            // `durable-object:default` follows the same `kind:key` shape as the
            // binding probes (`d1:…`, `r2:…`) so the public posture reduces it to
            // the safe kind `durable-object` via the shared colon rule — the `key`
            // is the fixed literal `default`, never the operator's `defaultShard`.
            probes.push(durableObjectProbe("durable-object:default", namespace, defaultShard));
        }

        if (options.health?.disableBindingProbes !== true) {
            for (const [key, value] of Object.entries((env ?? {}) as Record<string, unknown>)) {
                const probe = detectBindingProbe(key, value);

                if (probe !== undefined) {
                    probes.push(probe);
                }
            }
        }

        for (const probe of options.health?.probes ?? []) {
            probes.push(probe);
        }

        return probes;
    };

    const healthRoutes = buildHealthRoutes({
        appName: options.health?.appName,
        appVersion: options.health?.appVersion,
        auth: options.health?.auth ?? "public",
        cacheTtlMs: options.health?.cacheTtlMs,
        isAdmin: requestIsAdmin,
        resolveProbes: resolveHealthProbes,
    });

    /**
     * `ctx.scheduler` for an HTTP action — a thin RPC wrapper over the scheduler
     * DO, mirroring what `@lunora/scheduler`'s `createScheduler` does from a
     * shard. The two write to and read from the SAME records, so they must agree
     * on the envelope: both wire-encode `args` on the way in and decode a record
     * on the way out (see `create-dispatch-runner.ts` for why the hop needs
     * bracketing).
     *
     * The scheduler DO takes its callback origin from `env.LUNORA_ORIGIN_URL`
     * at both schedule and fire time — deliberately, so a request cannot steer
     * the dispatch — and answers `ORIGIN_NOT_CONFIGURED` when it is unset. So
     * nothing origin-shaped is sent from here.
     */
    const buildHttpScheduler = (namespace: ShardNamespaceLike, { caller, identity }: Pick<ShardCaller, "caller" | "identity">): SchedulerContext => {
        /** Undo `schedule`'s encode on a record read back out of the DO — the mirror of `@lunora/scheduler`'s `decodeRecordArgs`. Identity for pure-JSON args. */
        const decodeRecordArgs = (record: Record<string, unknown>): Record<string, unknown> =>
            "args" in record ? { ...record, args: decodeWire(record["args"]) } : record;

        const instanceName = options.schedulerInstanceForShard?.(defaultShard) ?? primarySchedulerInstance;

        const callInstance = async <R>(instance: string, path: string, init: RequestInit): Promise<R> => {
            const response = await resolveShard(namespace, instance).fetch(new Request(`https://scheduler.internal${path}`, init));

            if (!response.ok) {
                throw new LunoraError(`ctx.scheduler: SchedulerDO ${path} failed (${String(response.status)}): ${await response.text()}`, {
                    code: "INTERNAL",
                    status: 500,
                });
            }

            return await response.json();
        };

        const jsonPost = (body: unknown): RequestInit => {
            return { body: JSON.stringify(body), headers: { "content-type": "application/json" }, method: "POST" };
        };

        const call = async <R>(path: string, init: RequestInit): Promise<R> => {
            // As `@lunora/scheduler`'s client does, so a pause and Studio reach the instance.
            await ensureSchedulerInstance(
                async (instance, route, body) => callInstance(instance, route, jsonPost(body)),
                primarySchedulerInstance,
                instanceName,
                registeredSchedulerInstances,
            );

            return await callInstance<R>(instanceName, path, init);
        };

        const post = async <R>(path: string, body: unknown): Promise<R> => await call<R>(path, jsonPost(body));

        // A generated `workflows.<name>` / `agents.<name>` reference carries a
        // `binding` and starts a durable instance per fire; a function reference
        // carries `__lunoraRef`; a bare string is already a `"ns:fn"` path.
        const targetFields = (target: unknown): Record<string, unknown> => {
            // Deliberately NO bare-string branch, unlike the shard-side
            // `createScheduler`. These endpoints are reachable unauthenticated
            // (platform-signed webhooks), so accepting a caller-shaped
            // `"ns:fn"` would be the "call any internal function" primitive
            // this surface exists to avoid — and `run()` beside it rejects
            // anything without `__lunoraRef` for the same reason. A reference
            // from the generated `internal` / `workflows` / `agents` is a
            // literal in the app's own source and cannot come off a request.
            const candidate = target as { __lunoraRef?: unknown; binding?: unknown } | null | undefined;

            if (candidate === null || candidate === undefined) {
                throw new LunoraError("ctx.scheduler: target is required — pass a reference from the generated `internal` / `workflows` / `agents`", {
                    code: "BAD_REQUEST",
                    status: 400,
                });
            }

            if (typeof candidate.binding === "string" && candidate.binding.length > 0) {
                return { workflow: candidate.binding };
            }

            if (typeof candidate.__lunoraRef === "string") {
                return { functionPath: candidate.__lunoraRef };
            }

            throw new LunoraError(
                "ctx.scheduler: expected a reference from the generated `internal` / `workflows` / `agents` — a bare function-path string is refused here, because an HTTP action can be reached unauthenticated",
                {
                    code: "BAD_REQUEST",
                    status: 400,
                },
            );
        };

        /**
         * Walk every page of the DO's `/list` and return the records.
         *
         * The DO answers ONE bounded page (`{ records, truncated, cursor }`), so
         * handing the raw body back both breaks the declared
         * `Record<string, unknown>[]` contract and silently drops every job past
         * the page size. The walk itself is `shared/collect-pages.ts`, which
         * `@lunora/scheduler`'s `createScheduler.list()` — the shard-side client
         * of the same route — also uses, so the two cannot drift apart.
         */
        const listAll = async (): Promise<Record<string, unknown>[]> => {
            const records = await collectPages<Record<string, unknown>>(async (cursor) =>
                call<{ cursor?: string; records?: Record<string, unknown>[]; truncated?: boolean }>(
                    cursor === undefined ? "/list" : `/list?cursor=${encodeURIComponent(cursor)}`,
                    { method: "GET" },
                ),
            );

            return records.map((record) => decodeRecordArgs(record));
        };

        const schedule = async (
            scheduledFor: number,
            target: unknown,
            args: Record<string, unknown> = {},
            runOptions?: SchedulerRunOptions,
        ): Promise<string> => {
            const fields = targetFields(target);

            // The record names the shard its job runs on, and the dispatch that fires it trusts
            // the record's HMAC rather than a caller, so the tenant check has to run here, while
            // the caller's identity is still known. The gate also gets the job's function, so a
            // policy that admits a shard only for a named function sees the function being scheduled.
            const jobShardKey = runOptions?.shardKey ?? undefined;

            if (jobShardKey !== undefined && jobShardKey.length > 0 && jobShardKey !== defaultShard) {
                const jobFunctionPath = typeof fields["functionPath"] === "string" ? fields["functionPath"] : undefined;

                await assertShardAuthorized(identity, jobShardKey, false, jobFunctionPath, caller);
            }

            const { id } = await post<{ id: string }>("/schedule", {
                args: encodeArgsOrThrow("ctx.scheduler", String(fields["functionPath"] ?? fields["workflow"]), args),
                // Validated by the SchedulerDO, which refuses a key the receivers cannot carry (400).
                dedupKey: runOptions?.dedupKey,
                // The key is deduped per scheduling user; only the digest leaves this Worker, except
                // for a workflow target, whose agent run is owned by (and dispatches as) that user.
                ...(identity?.userId === undefined || identity.userId.length === 0
                    ? {}
                    : { dedupScope: await dedupScopeOf(identity.userId), ...(fields["workflow"] === undefined ? {} : { runOwner: identity.userId }) }),
                // Whole milliseconds, rounded up: the SchedulerDO refuses a
                // fractional instant (`runAfter(1500.5)`), as `@lunora/scheduler`'s
                // `runAt` also rounds.
                scheduledFor: Math.ceil(scheduledFor),
                // The SchedulerDO sanitizes the policy (`normalizeRetry`), so it is forwarded as given.
                retry: runOptions?.retry,
                ...(runOptions?.sensitive === true ? { sensitive: true } : {}),
                shardKey: jobShardKey,
                ...(instanceName === primarySchedulerInstance ? {} : { instanceName }),
                ...fields,
            });

            return id;
        };

        return {
            cancel: async (id) => await post<{ cancelled: boolean }>("/cancel", { id }),
            // The DO answers `{ record }` — or `{}` for an id that matched
            // nothing — never the bare record, so handing its body back broke the
            // declared `Record<string, unknown> | null` and gave a caller
            // `{ record: … }` where `createScheduler.get()` gives the record.
            get: async (id) => {
                const body = await call<{ record?: Record<string, unknown> }>(`/get?id=${encodeURIComponent(id)}`, { method: "GET" });

                // eslint-disable-next-line unicorn/no-null -- public contract returns `Record<string, unknown> | null`, mirroring `createScheduler.get`
                return body.record === undefined ? null : decodeRecordArgs(body.record);
            },
            list: listAll,
            runAfter: async (delayMs, target, args, runOptions) => {
                // `@lunora/scheduler`'s `assertScheduleDelay`, restated: this
                // package does not depend on `@lunora/scheduler` (it speaks to the
                // SchedulerDO over HTTP), and pulling it in for one guard would
                // add `@visulima/cron-parser` to the worker entry. The CODE is kept in step
                // by hand — a caller's bad argument, never `INTERNAL`.
                if (!Number.isFinite(delayMs) || delayMs < 0) {
                    throw new LunoraError("ctx.scheduler.runAfter: `delayMs` must be a non-negative finite number", { code: "INVALID_INPUT", status: 400 });
                }

                return await schedule(Date.now() + delayMs, target, args, runOptions);
            },
            runAt: async (timestampMs, target, args, runOptions) => {
                // `@lunora/scheduler`'s `assertScheduleInstant`, restated for the
                // same reason `runAfter` restates its guard above — and to the same
                // CODE and MESSAGE, byte for byte. An unchecked NaN/Infinity
                // serializes to `null` through JSON and reaches the DO as a
                // malformed `scheduledFor`; an instant already in the past is an
                // overdue job, not a bad argument, so it passes.
                if (!Number.isFinite(timestampMs)) {
                    throw new LunoraError("ctx.scheduler.runAt: `date` must be a non-negative finite number", { code: "INVALID_INPUT", status: 400 });
                }

                return await schedule(timestampMs, target, args, runOptions);
            },
        };
    };

    const buildHttpActionContext = async (request: Request, env: unknown, context: ExecutionContextLike): Promise<HttpActionContext> => {
        // A lapsed credential reads as anonymous here rather than being refused:
        // this context is built for EVERY `httpRouter` request — SSR pages, the
        // sign-in page, webhooks — before any route matched, so a refusal would
        // lock a user with a stale cookie out of the very page that refreshes it.
        // A route that needs a caller answers its own 401 off `auth.userId`.
        const resolved = withoutLapsedCredential(await forwardContext(request, env, publicResolveIdentity, { callToken: "route" }));
        const { caller, claims, identity, userId } = resolved;
        // A route makes any number of `ctx.run*` calls, so none of them may carry the caller's replay key.
        const headers = withoutReplayState(resolved.headers);

        const shardCaller = { caller: caller ?? undefined, identity };

        const sinkContext = buildSinkContext(env, request, (promise) => context.waitUntil?.(promise));

        const runOn =
            (shardKey: string) =>
            async <R>(reference: unknown, args: Record<string, unknown> = {}): Promise<R> => {
                const functionPath = (reference as { __lunoraRef?: unknown }).__lunoraRef;

                if (typeof functionPath !== "string") {
                    throw new LunoraError("ctx.run*: expected a function reference from the generated `api`", { code: "BAD_REQUEST", status: 400 });
                }

                // This path stamps `x-lunora-system: "1"` below, so an unguarded relation
                // dispatch here would read raw rows as a TRUSTED caller. The stricter
                // posture already exists one function over (`buildHttpScheduler`'s
                // `targetFields` refuses a bare `"ns:fn"` string because an HTTP action
                // can be reached unauthenticated) — same reasoning, same surface.
                assertNotReservedRelationPath(functionPath);
                // The agent's run-start check reads the default shard's thread table; a `forShard` run on another
                // shard would miss it and start a second run for the same thread.
                assertAgentRunOnDefaultShard(functionPath, shardKey);

                // Every non-default shard a run names is refused here, before the
                // system-trusted dispatch below can read it. That covers `forShard` from
                // a webhook or REST route as well as the live subscribe, whose verdict is
                // built from a client-supplied `shardKey`. The default shard is the app's
                // own and is not gated.
                if (shardKey !== defaultShard) {
                    await assertShardAuthorized(identity, shardKey, false, functionPath, caller ?? undefined);
                }

                // Through the SAME dispatcher the `/_lunora/rpc` and `serverQuery` paths
                // use, rather than a bare `forwardToShard`: that is what puts this call
                // in the RPC event stream and under a `traceparent`-parented span, which
                // a hand-rolled forward silently left out — a webhook route's work was
                // absent from observability while the docs promised every dispatch is a
                // span.
                //
                // Wire-bracketed in both directions, as every dispatch hop is; see
                // `create-dispatch-runner.ts`.
                //
                // eslint-disable-next-line @typescript-eslint/no-use-before-define -- `dispatchSingleShard` is a closure-captured const declared below; this arrow only ever runs per request, long after construction
                const response = await dispatchSingleShard(
                    request,
                    functionPath,
                    encodeWire(args) as Record<string, unknown>,
                    shardKey,
                    // `x-lunora-system` marks this a trusted server-initiated dispatch, so
                    // the shard will run `internal` functions — exactly as on the
                    // scheduler path above, and for the same reason.
                    //
                    // An `httpRouter` handler is app-authored worker code, not a client:
                    // the reference it passes is a literal `internal.foo.bar` from the
                    // app's own source, never a caller-supplied string, and the handler
                    // has already run whatever authorization it requires (the operator
                    // bearer on a cell-register route, a deploy-key lookup on an ingest
                    // route). Without this the route's `ctx.run*` reached the shard as an
                    // ordinary *client* RPC, and `handleRpc` — which refuses internals to
                    // anything lacking this flag — answered FUNCTION_NOT_FOUND, so every
                    // route delegating to an `internal*` function failed with a 500 that
                    // named a function the registry demonstrably contained.
                    //
                    // This widens visibility only. The shard reconstructs identity from
                    // the `x-lunora-*` headers independently of the flag, so the call
                    // still runs under the caller's RLS/ownership context; `headers` is
                    // minted by `resolveForwardContext` from a fixed allowlist that never
                    // copies `x-lunora-system` off the inbound request, so a client cannot
                    // forge it. The external client path (`/_lunora/rpc`, and SSR loaders
                    // that go through it) never passes here and stays gated.
                    { ...headers, "x-lunora-system": "1" },
                    sinkContext,
                );

                const payload: { error?: { code?: string; committed?: boolean; docsUrl?: string; message?: string }; result?: unknown } = await response.json();

                if (payload.error) {
                    // The link rides along so a route that rethrows keeps the shard's custom one.
                    const error = new LunoraError(payload.error.message ?? "shard RPC failed", {
                        code: payload.error.code ?? "INTERNAL",
                        ...(typeof payload.error.docsUrl === "string" ? { docsUrl: payload.error.docsUrl } : {}),
                        status: response.status,
                    });

                    // The mutation's writes are durable: the route must see that too, or it may run them again.
                    throw payload.error.committed === true ? Object.assign(error, { committed: true }) : error;
                }

                return decodeWire(payload.result) as R;
            };

        const run = runOn(defaultShard);

        // Forward a server-to-server request to a shard DO under the caller's
        // resolved identity headers. The live-stream primitive (`defineLiveStream`)
        // uses this to reach the shard's subscriber registry: the SSE stream is
        // served by the DO, so the worker-side route forwards to it rather than
        // holding a connection-scoped subscription it could not keep.
        const fetchShard: HttpActionContext["fetchShard"] = async (shardKey, path, init = {}) => {
            // A shard the caller names is client-addressable (`?shard=` on a live
            // connect), so it passes the same gate the REST path applies. The
            // default shard is the app's own and is not gated here.
            if (shardKey !== undefined && shardKey !== defaultShard) {
                await assertShardAuthorized(identity, shardKey, false, undefined, caller ?? undefined);
            }

            const forwardedHeaders = new Headers();

            // Only the caller's ordinary headers pass. Every `x-lunora-*` header is the
            // runtime's to set: an anonymous caller must not be able to forge identity
            // through a header the resolved context does not carry.
            for (const [name, value] of Object.entries(init.headers ?? {})) {
                if (!name.toLowerCase().startsWith("x-lunora-")) {
                    forwardedHeaders.set(name, value);
                }
            }

            for (const [name, value] of Object.entries(headers)) {
                forwardedHeaders.set(name, value);
            }

            // Set last, so nothing the caller or the resolved context carried can stand in for the Worker's own signature.
            for (const [name, value] of Object.entries(await liveRetentionSignatureHeaders(env, path, init))) {
                forwardedHeaders.set(name, value);
            }

            return forwardToShard(
                shardDO,
                shardKey ?? defaultShard,
                new Request(new URL(path, request.url), {
                    headers: forwardedHeaders,
                    method: init.method ?? "GET",
                    ...(init.body === undefined ? {} : { body: init.body }),
                }),
            );
        };

        return {
            auth: {
                getIdentity: () => Promise.resolve(claims),
                userId,
            },
            cache: context.cache,
            caller,
            fetch: globalThis.fetch.bind(globalThis),
            fetchShard,
            forShard: (shardKey: string) => {
                const scoped = runOn(shardKey);

                return { runAction: scoped, runMutation: scoped, runQuery: scoped };
            },
            live:
                options.liveStreams === false
                    ? unsupportedLivePublisher()
                    : {
                          publish: (topic: LiveTopicRefLike, payload: unknown, publishOptions?: { shardKey?: string }) =>
                              publishLiveToShard(request.url, topic, payload, publishOptions, shardCaller),
                          revoke: (topic: LiveTopicRefLike, revokeOptions: { reason?: string; shardKey?: string; userId: string }) =>
                              revokeLiveOnShard(request.url, topic, revokeOptions, shardCaller),
                      },
            runAction: run,
            runMutation: run,
            runQuery: run,
            ...(schedulerDO === undefined ? {} : { scheduler: buildHttpScheduler(schedulerDO, shardCaller) }),
            // Bound to the execution context so a handler — or a wrapper reading
            // it structurally, e.g. `@lunora/x402`'s `withX402` receipt sink —
            // can outlive the response. Omitted entirely when the host supplied
            // no `waitUntil`, so the optional member stays honest.
            ...(context.waitUntil === undefined ? {} : { waitUntil: context.waitUntil.bind(context) }),
            // Built over the worker's own R2 bindings — an HTTP handler runs
            // where an action does, so this needs no shard hop. Absent (rather
            // than a throwing stub) when the app declared no `.storage()`, which
            // is what makes the optional `storage` on `HttpActionCtx` honest.
            ...(options.storage === undefined ? {} : { storage: asBucketStorage(options.storage(env, new URL(request.url).origin)) }),
        };
    };

    /** Responses {@link answerMiss} took from the assets binding, which `fetch` decorates as static files. */
    const servedAssets = new WeakSet<Response>();

    /**
     * The 404 for a request nothing answered, unless a single-page app's assets
     * serve it (see {@link WorkerOptions.spaAssets}). Only when no route matched:
     * a 404 a handler returned stays its own.
     */
    const answerMiss = async (request: Request, notFound: Response, unrouted: boolean): Promise<Response> => {
        const assetResponse = options.spaAssets === undefined || !unrouted ? undefined : await serveSpaAsset(options.spaAssets, request);

        if (assetResponse === undefined) {
            return notFound;
        }

        await notFound.body?.cancel();
        servedAssets.add(assetResponse);

        return assetResponse;
    };

    /**
     * What a request the router answered with a 404 (or no router at all) gets: the auth discovery documents, else
     * the shell read up front when no route matched, else {@link answerMiss}.
     */
    const answerRouterMiss = async (
        request: Request,
        routerResponse: Response | undefined,
        unrouted: boolean,
        shell: Response | undefined,
    ): Promise<Response> => {
        // Only a 404 — the router's own, or none at all — leaves room for the auth
        // discovery documents, so an app route at the same path always wins.
        const discoveryResponse = await options.authDiscoveryHandler?.(request);

        if (discoveryResponse) {
            await Promise.all([routerResponse?.body?.cancel(), shell?.body?.cancel()]);

            return discoveryResponse;
        }

        if (shell !== undefined && unrouted) {
            await routerResponse?.body?.cancel();
            servedAssets.add(shell);

            return shell;
        }

        await shell?.body?.cancel();

        return answerMiss(request, routerResponse ?? new Response("Not found", { status: 404 }), unrouted);
    };

    /**
     * The router's answer, and whether no route matched: no router at all, or its own not-found handler ran.
     * `shellFirst` lets an `httpRouter()` skip the app's middleware for a path no route matches; pass it only when the
     * assets binding answers the request with the app shell.
     */
    const dispatchHttpRoute = async (
        request: Request,
        env: unknown,
        context: ExecutionContextLike,
        shellFirst: boolean,
    ): Promise<{ response: Response | undefined; unrouted: boolean }> => {
        if (!options.httpRouter) {
            return { response: undefined, unrouted: true };
        }

        let unrouted = false;
        const markUnrouted = (): void => {
            unrouted = true;
        };

        // Build the action context up front and inject it on a private env
        // binding; the router's middleware lifts it into the handler's context.
        // hono then matches/dispatches and returns its own response (incl. 404).
        const httpContext = await buildHttpActionContext(request, env, context);
        // The token is a credential: a route handler that logs or forwards its request must not be handed it. A verified
        // request is app-only, so it also carries none of the user credentials the context ignored.
        const routedRequest = httpContext.caller === null ? request : withoutCallToken(request, "consume", "drop");

        // In-process serverQuery fast-path (PLAN4 §2.2 / §5.3): an SSR loader
        // running inside this worker can call `worker.serverQuery(request, env,
        // api.foo.bar, args, { shardKey })` to reach a Lunora query without a
        // self-`fetch` to `/_lunora/rpc`. It resolves identity + runs the
        // per-shard authorization gate identically to `handleRpc`, then
        // dispatches to the owning shard (the worker→DO hop is itself in-process
        // — not a network self-fetch). `ctx.run*` now shares that dispatcher; what
        // still separates them is the authorization gate, which `serverQuery` runs
        // and `ctx.run*` deliberately does not (it dispatches as `x-lunora-system`
        // on behalf of app-authored route code). `serverQuery` stays the
        // identity-parity-guaranteed entrypoint for loaders.

        // Error isolation (PLAN4 §1, §2.2): the `httpRouter` is the meta-framework
        // SSR handler, the LOWEST-priority matcher — it only runs after auth,
        // explicit routes, and the reserved `/_lunora/*` endpoints have all
        // declined. A framework SSR render that THROWS must not propagate past
        // this seam: containing it here (rather than letting it bubble to the
        // top-level fetch catch) keeps a render fault framed as a plain 500 from
        // the SSR plane and guarantees it can never interfere with the realtime
        // plane. Reserved `/_lunora/*` requests are dispatched ahead of this call
        // and on independent fetch invocations, so a single failed SSR render
        // leaves queries / mutations / subscriptions (`/_lunora/rpc`, `/_lunora/ws`)
        // fully serviceable.
        try {
            const response = await options.httpRouter.fetch(
                routedRequest,
                { ...(env as object), __lunoraCtx: httpContext, __lunoraShellFirst: shellFirst, __lunoraUnrouted: markUnrouted },
                context,
            );

            return { response, unrouted };
        } catch (error: unknown) {
            // eslint-disable-next-line no-console -- surface the SSR render fault server-side; the client gets a generic 500, never the raw message
            console.error("[lunora] httpRouter (SSR) handler threw:", error);

            return { response: new Response("Internal Server Error", { status: 500 }), unrouted: false };
        }
    };

    // The declared `defineWebSocket` route paths, read off the generated
    // `LUNORA_FUNCTIONS` registry the worker already carries. An upgrade at one
    // of these paths is the SAME forward as `/_lunora/ws`: the shard DO resolves
    // the route from the request path. Derived here (not threaded as a new
    // option) so a route-free worker's construction is unchanged, and resolving
    // it once keeps the per-request check a single Set lookup.
    const socketRoutePaths = new Set(
        Object.values(options.functions ?? {}).flatMap((registered) =>
            registered.lifecycle === "socket" && typeof registered.socketPath === "string" ? [registered.socketPath] : [],
        ),
    );

    /**
     * Relay tier (plan 075 Phase 2): when the shard is promoted, route this NEW connection to one of its relays so the
     * owner sheds connection + fan-out load — invisible to the client (same socket, same whispers). Returns the shard
     * namespace binding the DO needs to address siblings for the hub (`undefined` when the worker has none), the shard
     * to forward to, and the region hint a new relay is created near.
     */
    const routeSocketUpgrade = async (
        request: Request,
        env: unknown,
        url: URL,
        shardKey: string,
    ): Promise<{ binding: string | undefined; regionHint: RegionHint | undefined; target: string }> => {
        const binding = resolveShardBindingName(env, options.shardDO);

        if (binding === undefined) {
            return { binding, regionHint: undefined, target: shardKey };
        }

        // A route socket runs its handler on the shard that accepted it, so a relay would write through its own
        // storage. A route upgrade therefore stays on the owner; only the shared subscription socket spreads to relays.
        const relayCount = socketRoutePaths.has(url.pathname) ? 0 : await probeRelayCount(shardDO, shardKey);

        if (relayCount <= 0) {
            return { binding, regionHint: undefined, target: shardKey };
        }

        // Spread connections across the relay set at random, and hint
        // the client's region so a relay is CREATED near real traffic.
        //
        // The spread is load-levelling and stays random on purpose: the
        // relay tier exists because per-flush fan-out on one DO becomes
        // the bottleneck at ~8k sockets, so routing a whole region to
        // `hash(region) % relayCount` would pile a single-region app —
        // the common case — back onto one relay and re-create the exact
        // wall promotion was meant to escape. Locality rides on the hint
        // instead: each relay lands in the region of whichever client
        // first drew it, so a single-region app gets every relay in its
        // own region, and a multi-region one spreads them across the
        // regions actually generating load.
        // eslint-disable-next-line sonarjs/pseudo-random -- load distribution across relays, not a security-sensitive value
        return { binding, regionHint: regionHintFromRequest(request), target: relayName(shardKey, Math.floor(Math.random() * relayCount)) };
    };

    const handleWebSocketUpgrade = async (request: Request, env: unknown, url: URL): Promise<Response> => {
        if (!isWebSocketUpgrade(request)) {
            throw new LunoraError("WebSocket upgrade header missing", { code: "BAD_REQUEST", status: 426 });
        }

        // CSRF / Cross-Site WebSocket Hijacking guard. The WS handshake is a GET,
        // so the HTTP `enforceOrigin` (safe-method-exempt) never covers it, yet
        // the browser auto-attaches the session cookie here and WS is not bound
        // by CORS/SOP. Reject cross-origin cookie-bearing upgrades before we
        // resolve/forward identity — otherwise any page could open the socket as
        // the logged-in victim and read/write as them. Same-origin, token/bearer
        // (no cookie), and `csrf.trustedOrigins` upgrades pass.
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- `resolvedSecurity` is a closure-captured `let` assigned at construction and re-resolved per request in `fetch()` before routing ever reaches this handler
        const blockedUpgrade = enforceWebSocketOrigin(request, resolvedSecurity);

        if (blockedUpgrade) {
            logRefusal({ code: "FORBIDDEN_ORIGIN", shardKey: url.searchParams.get("shard") ?? defaultShard, transport: "ws" });

            return blockedUpgrade;
        }

        // Resolve the calling identity once: it both gates the shard and is
        // forwarded to the DO so the socket carries a verified userId (the basis
        // for trusted `onConnect`/`onDisconnect` lifecycle hooks). Mirrors the
        // RPC path's `resolveForwardContext` → `authorize*` ordering.
        // A browser offers its bearer as a `lunora.bearer.*` subprotocol (it cannot set
        // `Authorization` on an upgrade); only the identity lookup sees it as a header.
        // The clone is a new `Request`, so the in-flight execution context recorded
        // for the original is passed explicitly (`context.access`, `waitUntil`).
        const upgrade = bearerUpgrade(request);
        const { headers: forwardedHeaders, identity } = await forwardContext(identityRequestForUpgrade(request, upgrade), env, publicResolveIdentity, {
            callToken: "refuse",
            executionContext: executionContextByRequest.get(request),
        });

        // The same admin exemption the RPC path applies to `__lunora_admin__:*`
        // (see `authorizeRpcEnvelope`), and the one
        // {@link WorkerOptions.authorizeShard} documents. Without it every app
        // deploying the recommended gate 403s the studio's live panels: the
        // upgrade presents an admin credential, not a session, so `identity` is
        // `null` and the gate denies. The predicate is the one
        // `scheduledAdminRoutes.checkWsAdmin` already uses — a browser cannot set
        // `Authorization` on an upgrade, so the studio's short-lived sub-token
        // rides `?token=`. Nothing is widened past the worker: the DO re-derives
        // the credential per socket at upgrade AND on every write flush, so an
        // admin subscription dies with a rotated token, and the only other
        // admin-prefixed socket surface (`stream`) is refused outright there.
        const access = await resolveWsAdminAccess(request);

        // A named ticket whose token is revoked or expired is refused outright. Falling through would open an ordinary socket
        // on the default shard with the ticket still in its URL, which says nothing to the console about why it is not live.
        if (access.kind === "refused") {
            throw new LunoraError("the admin ticket is no longer valid: its token was revoked or has expired, or cannot be checked", {
                code: "ADMIN_FORBIDDEN",
                status: 403,
            });
        }

        // A route socket (`defineWebSocket`) runs the app's own handlers, which an admin ticket would otherwise let past the
        // session credential. A named token's socket is for the console's reads only.
        if (access.kind === "named" && socketRoutePaths.has(url.pathname)) {
            throw new LunoraError("a named admin token's ticket opens the Studio console's socket only, not an app WebSocket route", {
                code: "ADMIN_FORBIDDEN",
                status: 403,
            });
        }

        const adminUpgrade = access.kind === "root" || access.kind === "named";
        const shardKey = await socketShardFor(url, identity, adminUpgrade);

        try {
            await assertShardAuthorized(identity, shardKey, adminUpgrade);
        } catch (error) {
            if (isRefusal(error)) {
                // An anonymous caller is the common, expected cause; name it apart
                // from a resolved identity that simply doesn't own the shard.
                logRefusal({ code: identity === null ? "WS_NO_IDENTITY" : error.code, hasIdentity: identity !== null, shardKey, transport: "ws" }, error);
            }

            throw error;
        }

        // Clone the upgrade request, attaching only the resolved identity headers.
        // The original headers — crucially `Upgrade: websocket` — are preserved so
        // the DO still performs the handshake; the DO reads `x-lunora-userid` /
        // `x-lunora-identity` at upgrade and stashes them on the socket attachment.
        //
        // SECURITY: `x-lunora-userid` / `x-lunora-identity` are server-minted and
        // trusted verbatim by the DO. Strip any client-supplied copies from the
        // clone *unconditionally* before re-setting the resolved values — otherwise
        // an anonymous caller could forge `x-lunora-userid` and, because the
        // resolved-anonymous path never overwrites it, spoof a verified identity on
        // the socket. Only an authenticated `resolveForwardContext` result may set them.
        const upgradeHeaders = withoutBearerProtocol(buildUpgradeHeaders(request, forwardedHeaders, effectiveAdminToken()), upgrade);

        // A named token's socket is admitted by a signal the shard checks with the root token, set here and nowhere else
        // (`buildUpgradeHeaders` stripped any the client sent). Its expiry is when the socket's authority ends, and the shard
        // drops the socket then; the ticket in the URL alone admits nothing there.
        if (access.kind === "named") {
            const root = effectiveAdminToken();

            if (root === undefined) {
                throw new LunoraError("the admin ticket is no longer valid: no admin token is configured", { code: "ADMIN_FORBIDDEN", status: 403 });
            }

            upgradeHeaders.set(
                ADMIN_SIGNAL_HEADER,
                await mintAdminSignal(root, access.name, Date.now(), access.until, access.scopes, NAMED_WS_ADMIN_SOCKET_WINDOW_MS),
            );
        }

        const { binding, regionHint, target } = await routeSocketUpgrade(request, env, url, shardKey);

        // Tell the DO its namespace binding so it can address siblings for the relay hub.
        if (binding !== undefined) {
            upgradeHeaders.set("x-lunora-shard-binding", binding);
        }

        const response = await forwardToShard(shardDO, target, new Request(request, { headers: upgradeHeaders }), regionHint);

        return selectLunoraProtocol(upgrade, reportShardRefusal(response, { hasIdentity: identity !== null, shardKey }));
    };

    /**
     * Refresh an open socket's credential without reconnecting it. A socket's frames
     * reach only its shard, which cannot run `resolveIdentity`, so the client posts
     * the refreshed credential here instead; it is resolved like any HTTP call
     * (a lapsed one is refused with `TOKEN_EXPIRED`) and like the upgrade it
     * refreshes, then forwarded to the shard with the server-minted identity headers
     * only. The shard checks the socket belongs to the same subject and carries the
     * same claims before it moves the expiry.
     */
    const handleSocketReauth = async (request: Request, env: unknown, context: ExecutionContextLike | undefined, url: URL): Promise<Response> => {
        assertMethod(request, "POST", "ws reauth");

        const body = await readJsonBodyWithLimit(request);

        if (typeof body["connectionId"] !== "string" || body["connectionId"].length === 0) {
            throw new LunoraError("connectionId is required", { code: "BAD_REQUEST", status: 400 });
        }

        // The admin credential an admin socket upgraded with, checked exactly as the upgrade checks it (the master
        // bearer, or the short-lived sub-token in `?token=`, whose verify is constant-time). A rotated one fails here.
        const adminReauth = requestIsAdmin(request) || (await checkAdminWsToken(request, effectiveAdminToken()));
        const resolved = await forwardContext(request, env, publicResolveIdentity, {
            callToken: "refuse",
            executionContext: context ?? executionContextByRequest.get(request),
            url,
        });
        // A lapsed session beside a valid admin credential is ignored, as on the admin upgrade; without one it is refused.
        const { headers: forwardedHeaders, identity } = adminReauth ? withoutLapsedCredential(resolved) : assertLiveCredential(resolved);

        if (identity === null && !adminReauth) {
            throw new LunoraError("re-authenticating a socket requires a credential", { code: "UNAUTHENTICATED", status: 401 });
        }

        // Another subject's shard does not know the socket and refuses it, as this one would.
        const shardKey = await socketShardFor(url, identity, adminReauth);

        await assertShardAuthorized(identity, shardKey, adminReauth);

        // A fresh request carrying nothing of the caller's but the body: the shard trusts these headers verbatim.
        const headers = new Headers({ "content-type": "application/json" });

        setIdentityHeaders(headers, forwardedHeaders);

        // Set here and nowhere else, so only a credential this request proved can make the shard keep an admin socket.
        if (adminReauth) {
            headers.set("x-lunora-admin-reauth", "1");
        }

        // An owner woken by this call learns its namespace from it, as from an upgrade: without it the relay holding the socket is unreachable.
        const binding = resolveShardBindingName(env, options.shardDO);

        if (binding !== undefined) {
            headers.set("x-lunora-shard-binding", binding);
        }

        return forwardToShard(
            shardDO,
            shardKey,
            new Request(new URL(SOCKET_REAUTH_PATH, url.origin), { body: JSON.stringify({ connectionId: body["connectionId"] }), headers, method: "POST" }),
        );
    };

    /**
     * Answer a caller with the fingerprint of its own verified claims, computed from the same forwarded headers and by the
     * same function the shard uses for a socket's `identity` frame, so the two agree. It resolves the caller exactly as a
     * re-auth does (a lapsed or missing credential is refused) and returns nothing but that one value: there is no way to
     * ask about another credential.
     */
    const handleClaimsFingerprint = async (request: Request, env: unknown, context: ExecutionContextLike | undefined, url: URL): Promise<Response> => {
        assertMethod(request, "POST", "claims fingerprint");

        const { headers, identity } = await forwardCallerContext(request, env, publicResolveIdentity, {
            callToken: "refuse",
            executionContext: context ?? executionContextByRequest.get(request),
            url,
        });

        if (identity === null) {
            throw new LunoraError("a claims fingerprint requires a credential", { code: "UNAUTHENTICATED", status: 401 });
        }

        return Response.json(
            { claims: claimsFingerprint(decodeUserIdHeader(headers["x-lunora-userid"]), decodeIdentityHeader(headers["x-lunora-identity"])) },
            { headers: { "cache-control": "no-store" } },
        );
    };

    /**
     * Handle a voice-session WebSocket upgrade for `/_lunora/voice/<agentExportName>`.
     * Only registered when `options.voiceAgents` is provided (a voice-free app has
     * no route). Mirrors {@link handleWebSocketUpgrade}: enforce the WS origin
     * guard, resolve the caller's identity once, and forward the socket to the
     * agent's `VoiceSessionDO` keyed by `threadKey`, carrying the server-minted
     * `x-lunora-userid` / `x-lunora-identity` headers so the voice turn attributes
     * its thread writes to the caller. Returns 404 for an unknown agent and 400 for
     * a missing `threadKey`; never throws (a thrown upgrade handler 500s a socket).
     */
    const handleVoiceUpgrade = async (request: Request, env: unknown, url: URL): Promise<Response> => {
        if (voiceAgents === undefined) {
            return new Response("Not found", { status: 404 });
        }

        if (!isWebSocketUpgrade(request)) {
            return new Response("Expected a WebSocket upgrade", { headers: { allow: "GET" }, status: 426 });
        }

        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- `resolvedSecurity` is a closure-captured `let` assigned at construction and re-resolved per request in `fetch()` before routing reaches this handler
        const blockedUpgrade = enforceWebSocketOrigin(request, resolvedSecurity);

        if (blockedUpgrade) {
            return blockedUpgrade;
        }

        let agentName: string;

        try {
            agentName = decodeURIComponent(url.pathname.slice(VOICE_PATH_PREFIX.length));
        } catch {
            // A malformed percent-encoding (e.g. `/_lunora/voice/%`) makes
            // `decodeURIComponent` throw `URIError` — treat an undecodable agent
            // name as an unknown agent (404) rather than a 500.
            return new Response("Unknown voice agent", { status: 404 });
        }

        const namespace = Object.hasOwn(voiceAgents, agentName) ? voiceAgents[agentName] : undefined;

        if (namespace === undefined) {
            return new Response("Unknown voice agent", { status: 404 });
        }

        const threadKey = url.searchParams.get("threadKey");

        if (threadKey === null || threadKey.length === 0) {
            return new Response("Missing threadKey", { status: 400 });
        }

        // Resolve the caller's identity once and forward it to the voice DO so the
        // session's `agents:*` thread writes are attributed to the caller (RLS /
        // ownership). Same shape/authorization ordering as the RPC/WS paths, and the
        // same `lunora.bearer.*` handling as `handleWebSocketUpgrade`.
        const upgrade = bearerUpgrade(request);
        const { headers: forwardedHeaders, identity } = await forwardContext(identityRequestForUpgrade(request, upgrade), env, publicResolveIdentity, {
            callToken: "refuse",
            executionContext: executionContextByRequest.get(request),
        });

        // Deliberately NOT `assertShardAuthorized`, and the difference is the
        // `else`: that helper default-denies only a NON-default shard, because its
        // callers have a default shard a caller may legitimately land on. There is
        // no default voice shard — every `threadKey` is client-supplied — so this
        // path default-denies unconditionally. Routing it through the helper would
        // admit a caller who names the default shard as their `threadKey`.
        if (options.authorizeShard) {
            const allowed = await grants(options.authorizeShard({ identity, shardKey: threadKey }));

            if (!allowed) {
                // The same typed error the helper throws, so a denied voice caller
                // gets `FORBIDDEN_SHARD` like every other path rather than an
                // untyped 403 a client cannot branch on.
                throw new LunoraError("Forbidden shard", { code: "FORBIDDEN_SHARD", status: 403 });
            }
        } else {
            // Every voice `threadKey` is client-supplied and there is no default
            // voice shard, so — like the RPC/WS non-default-shard paths — this is
            // default-denied without an `authorizeShard`: an unauthenticated caller
            // must not be able to name an arbitrary threadKey and reach another
            // tenant's shared agent thread. Throws a 403 `LunoraError` (rendered by
            // the outer handler's `toErrorResponse`), overridable by
            // `allowUnauthenticatedShardAccess: true` for RLS-only single-tenant apps.
            guardUnauthenticatedShardAccess("shard");
        }

        const upgradeHeaders = withoutBearerProtocol(buildUpgradeHeaders(request, forwardedHeaders, effectiveAdminToken()), upgrade);

        return selectLunoraProtocol(upgrade, await forwardToShard(namespace, threadKey, new Request(request, { headers: upgradeHeaders })));
    };

    const authorizeRpcEnvelope = (envelope: RpcEnvelope, identity: ResolvedIdentity | null, caller?: ServiceCaller): Promise<void> =>
        authorizeRpcEnvelopeFor(workerContext, envelope, identity, caller);

    /**
     * The region-local replica that should answer this read, or `undefined` when
     * the read belongs on the owner.
     *
     * Deliberately narrow. Only a **query** is eligible: a mutation or action
     * has to run where the single writer is, and a `stream` is a long-lived
     * dispatch a follower has no business serving. Only a request Cloudflare
     * could geolocate is eligible, because the replica's whole point is being
     * near *this* caller. And a shard key that already carries a reserved role
     * infix is never re-targeted — that would build a replica of a replay of a
     * relay, addressing a DO nobody follows.
     */
    const replicaTargetFor = (request: Request, functionPath: string, shardKey: string): undefined | { name: string; region: RegionHint } => {
        if (options.replicaReads !== true) {
            return undefined;
        }

        // Eligibility is decided from the function registry, so a worker that
        // enables the feature without threading `functions` would get it
        // silently disabled — every read quietly owner-served, indistinguishable
        // from a replica tier that is simply cold. Say so once.
        if (options.functions === undefined) {
            warnReplicaReadsWithoutRegistry();

            return undefined;
        }

        if (options.functions[functionPath]?.kind !== "query") {
            return undefined;
        }

        if (shardKey.includes(REPLICA_NAME_INFIX) || shardKey.includes(RELAY_NAME_INFIX)) {
            return undefined;
        }

        const region = regionHintFromRequest(request);

        return region === undefined ? undefined : { name: replicaName(shardKey, region), region };
    };

    /**
     * Send one RPC to the shard that should serve it: a region-local replica for
     * an eligible read, the owner for everything else.
     *
     * A replica answers `421` when it cannot serve the read at the required
     * freshness (behind the caller's bookmark, or unable to follow its owner at
     * all). That is a routing answer, not a failure: the read is retried once
     * against the owner, which always can. There is exactly one retry — the
     * owner is the terminal target, so a second hop could only loop.
     */
    const forwardRpcToShard = async (
        request: Request,
        functionPath: string,
        args: Record<string, unknown>,
        shardKey: string,
        outgoingHeaders: Record<string, string>,
        forwardBody: string | undefined,
        signal?: AbortSignal,
    ): Promise<Response> => {
        const replica = replicaTargetFor(request, functionPath, shardKey);

        if (replica !== undefined) {
            const replicaHeaders: Record<string, string> = {
                ...outgoingHeaders,
                "x-lunora-replica-read": "1",
                ...(shardBindingName === undefined ? {} : { "x-lunora-shard-binding": shardBindingName }),
            };

            // The caller's read-your-writes bookmark: the `commitCursor` its last
            // write returned. Client-supplied, and safe to trust because it can
            // only ever make this read STRICTER — an inflated value costs the
            // caller a fallback to the owner, it never surfaces older data.
            const minSeq = parseMinSeq(request.headers.get("x-lunora-min-seq"));

            if (minSeq !== undefined) {
                replicaHeaders["x-lunora-min-seq"] = String(minSeq);
            }

            const fromReplica = await forwardToShard(
                shardDO,
                replica.name,
                shardRpcRequest(functionPath, args, replicaHeaders, forwardBody, signal),
                replica.region,
            );

            if (fromReplica.status !== 421) {
                return fromReplica;
            }
        }

        return forwardToShard(shardDO, shardKey, shardRpcRequest(functionPath, args, outgoingHeaders, forwardBody, signal));
    };

    /**
     * Dispatch a single-shard RPC envelope to its owning shard and return the
     * shard's `Response` (with the `x-d1-bookmark` propagated). Extracted from
     * {@link handleRpc} so the in-process `serverQuery` fast-path (PLAN4 §2.2 /
     * §5.3) runs the IDENTICAL shard dispatch + observability + bookmark logic
     * as the HTTP `/_lunora/rpc` path — same `forwardToShard`, same shard
     * routing, same error shape. The caller is responsible for having already
     * resolved identity (`resolveForwardContext`) and run the authorization gate
     * (`authorizeRpcEnvelope`); this helper performs neither, so both call sites
     * keep those security steps explicit and in the same order.
     */
    const dispatchSingleShard = async (
        request: Request,
        functionPath: string,
        args: Record<string, unknown>,
        shardKey: string,
        forwardedHeaders: Record<string, string>,
        sinkContext?: ObservabilitySinkContext,
        call: InboundCall = {},
    ): Promise<Response> => {
        const rpcStartedAt = Date.now();
        const { observability, sampling } = options;
        const requestMeta = requestTelemetryMeta(request, call.url);

        // Open this dispatch's trace. `beginDispatchTrace` applies the inbound-trust
        // policy, mints the span, and settles the sampled verdict in one place, so
        // the span's `flags`, the `traceparent` we forward, and the export gate can
        // never disagree about whether this trace is sampled.
        const { decision, ignoredUpstream, trace } = beginDispatchTrace(request, {
            ...(requestMeta.rayId === undefined ? {} : { rayId: requestMeta.rayId }),
            ...(sampling === undefined ? {} : { sampling }),
            trustInbound: isTrustedUpstream(request),
        });

        if (ignoredUpstream) {
            noticeDroppedTrace(request);
        }

        // `x-lunora-sample-errors` carries the tail-bias toggle alongside the
        // `traceparent` sampled flag, so a sampled-out trace that errors is still
        // kept whole on both the worker and the shard.
        const outgoingHeaders: Record<string, string> = {
            ...forwardedHeaders,
            [SAMPLE_ERRORS_HEADER]: decision.keepErrors ? "1" : "0",
            [WANT_ERROR_DETAIL_HEADER]: "1",
        };

        injectTraceContext(trace, outgoingHeaders);

        try {
            // Re-emit the RPC body at the shard's `/rpc` route — on a region-local
            // replica when this read is eligible for one, else on the owner.
            const response = await forwardRpcToShard(request, functionPath, args, shardKey, outgoingHeaders, call.forwardBody);
            const detail = decodeErrorDetail(response.headers.get(ERROR_DETAIL_HEADER));

            // A non-2xx from the shard is reported as ok=false even though no
            // exception was thrown — the user-visible result is still an error
            // surface, just one the shard chose to encode in the status code.
            emitRpcEvent(
                observability,
                {
                    ...requestMeta,
                    ...traceEventFields(trace),
                    durationMs: Date.now() - rpcStartedAt,
                    functionPath,
                    ok: response.ok,
                    shardKey,
                    ...(response.ok
                        ? {}
                        : {
                              error: {
                                  ...detail,
                                  code: detail?.code ?? "SHARD_ERROR",
                                  message: detail?.message ?? `shard returned ${String(response.status)}`,
                                  status: response.status,
                              },
                          }),
                },
                sinkContext,
                // No `sampling` fallback: `emitRpcEvent` ignores it whenever a
                // settled `decision` is passed, so passing it here would only
                // mislead a reader into thinking both are live.
                undefined,
                // The verdict `beginDispatchTrace` already settled — `trace.sampled`
                // is the propagated bit (honoring a trusted upstream's sampled-out
                // `00`), NOT `decision.isTraced`, so the export gate can never
                // disagree with the `traceparent` we forwarded.
                { isTraced: trace.sampled, keepErrors: decision.keepErrors },
            );

            // The DO's `x-d1-bookmark` header (which lets the client pin reads
            // after a write) is already on the shard `response`. The one thing
            // the shard cannot know is which key the WORKER resolved it under:
            // a caller that omits `shardKey` and one that spells out the
            // configured default reach the same shard, and only this side knows
            // they are the same. Stamping it lets the client file its
            // read-your-writes cursor under one canonical key instead of two —
            // which is the difference between a bookmark that constrains the
            // next read and one that quietly does not.
            //
            // `response.headers` is immutable on a `fetch` result, so this is
            // the one place a rebuild is warranted; `statusText` is carried over
            // explicitly because a bare `Response(body, { status })` drops it.
            const stamped = new Response(response.body, { headers: response.headers, status: response.status, statusText: response.statusText });

            stamped.headers.set("x-lunora-shard-key", encodeShardHeader(shardKey));
            // The name the worker treats as the default shard, on every response. A client learns it from the first answer
            // it gets, including one to a call that named a shard, so it can order named calls from then on.
            stamped.headers.set("x-lunora-default-shard", defaultShardHeader);
            // The unredacted error is for the sinks above, never the client.
            stamped.headers.delete(ERROR_DETAIL_HEADER);

            return stamped;
        } catch (error) {
            emitRpcEvent(
                observability,
                {
                    ...requestMeta,
                    ...traceEventFields(trace),
                    ...buildErrorEvent(functionPath, Date.now() - rpcStartedAt, error, { shardKey }),
                },
                sinkContext,
                // See the success path above: `sampling` is dead once a settled
                // `decision` is passed, so it is omitted here too.
                undefined,
                { isTraced: trace.sampled, keepErrors: decision.keepErrors },
            );
            throw error;
        }
    };

    /**
     * The pre-dispatch envelope-shape guards, hoisted out of {@link handleRpc}
     * so the hot path stays flat: (1) `fanOut` + `shardKey` are mutually exclusive;
     * (2) a `__lunora_relation__:*` single-shard envelope would bypass the
     * `authorizeFanOut` gate and read raw rows, so it is refused (the literal prefix
     * is inlined to keep the runtime free of a `@lunora/do` dependency); (3) a
     * `runInternal` fan-out would run one operator call as a system mutation on
     * every live shard, so that op names its shard or takes the default one, and
     * its target obeys the same agent-run shard rule a scheduled call does.
     */
    const assertDispatchableEnvelope = (envelope: RpcEnvelope): void => {
        if (envelope.fanOut && envelope.shardKey) {
            throw new LunoraError("RPC envelope cannot set both `shardKey` and `fanOut`", { code: "BAD_REQUEST", status: 400 });
        }

        if (!envelope.fanOut) {
            assertNotReservedRelationPath(envelope.functionPath);
        }

        if (envelope.functionPath === RUN_INTERNAL_OP) {
            if (envelope.fanOut) {
                throw new LunoraError("runInternal runs on one shard; it cannot fan out", { code: "BAD_REQUEST", status: 400 });
            }

            const target = envelope.args?.["functionPath"];

            // Its target is nested, so the envelope's own agent-run check never sees it. The shard refuses a malformed one.
            if (typeof target === "string") {
                assertAgentRunOnDefaultShard(target, envelope.shardKey ?? defaultShard);
            }
        }
    };

    const handleRpc = async (request: Request, env: unknown, context: ExecutionContextLike | undefined, url: URL): Promise<Response> => {
        assertMethod(request, "POST", "RPC");

        const envelope = await parseEnvelope(request);
        const call: TokenPolicyCall = { callToken: "dispatch", forwardBody: envelope.forwardBody, url };

        // Dev diagnostic (opt-in via `LUNORA_DEBUG_RPC`): one line per RPC so a
        // client-side request loop shows up as a wall of identical entries in the
        // dev server terminal. Logged before validation so even rejected floods
        // are visible; off by default.
        logRpcDebug(env, envelope);

        // Throwing envelope guards: fan-out+shardKey and the fan-out-only relation
        // prefix (checked BEFORE `resolveIdentity` so a doomed request never
        // triggers the identity hook's DB/IO).
        assertDispatchableEnvelope(envelope);

        // SECURITY: the reserved relation read applies only the policy its body carries, so
        // it is served solely for a hop this app's own shard signed. Checked before identity
        // resolution and instead of `authorizeFanOut`, which an app writes for client
        // callers and which must not be able to admit a client-built envelope.
        const relationHop = isReservedRelationFunctionPath(envelope.functionPath);

        if (relationHop) {
            const header = request.headers.get(RELATION_HOP_HEADER);
            // No header: refuse before any key lookup, so a forged call costs no Durable Object I/O.
            const secret =
                header === null ? undefined : (relationHopSecret(env as Record<string, unknown> | undefined) ?? (await resolveRelationHopKey(options.shardDO)));

            if (!(await verifyRelationHop(secret, header, envelope.bodyText))) {
                throw new LunoraError("`__lunora_relation__:*` is reserved for the app's own shards", { code: "FORBIDDEN", status: 403 });
            }
        }

        // Reserved single-shard RPCs served at the worker boundary instead of being
        // forwarded to a shard: the D1-backed auth-audit read and the notify
        // device-list read (both admin-gated). A returned Response short-circuits
        // dispatch; `undefined` continues normal routing.
        const reservedResponse = await serveReservedWorkerRpc(request, envelope, env);

        if (reservedResponse !== undefined) {
            return reservedResponse;
        }

        // A named admin token is verified HERE, at the worker, so the shard is
        // handed a signal rather than the secret. Only for an admin envelope,
        // single-shard or fan-out: ordinary RPC traffic never pays for the lookup.
        if (envelope.functionPath.startsWith("__lunora_admin__:")) {
            await recordAdminGrant(request);
        }

        // Forward selected headers from the inbound request so the DO can
        // honour auth, sessions, and D1 read-your-writes consistency.
        const { caller, headers: forwardedHeaders, identity } = await forwardCallerContext(request, env, publicResolveIdentity, call);

        assertExpectedSubject(request, identity);

        const routed = await withResolvedShard(envelope, shardOwner(identity, caller));

        if (!relationHop) {
            await authorizeRpcEnvelope(routed, identity, caller ?? undefined);
        }

        // After the gate, so a caller it refuses learns nothing about which paths are queries.
        if (envelope.fanOut) {
            assertFanOutTargetsQuery(options.functions, envelope.functionPath);
        }

        // x402 paid-procedure gate. A `.x402({ price })`-tagged function is
        // paywalled at the origin worker: an unpaid RPC gets a real 402 +
        // PAYMENT-REQUIRED challenge; a verified + settled `PAYMENT-SIGNATURE` dispatches
        // as normal. Verify/settle stay HERE, at the origin boundary — the shard
        // never sees payment state (plan 134 §Phase 2.4). Resolved off the
        // registered function's identity (`fn.x402`), like `fn.rls`; the helper
        // fail-closes on paid fan-out or a missing charge gate.
        const x402Tag = resolveX402Charge(envelope, options);

        {
            // Timing wraps the dispatch only — envelope parse + envelope
            // guards + identity resolution happen above and are not part of
            // the user-observable RPC duration we report.
            const rpcStartedAt = Date.now();
            const { observability } = options;

            // Hand the request's `ctx.waitUntil` to sinks so a network sink's
            // POST survives isolate teardown after the response returns.
            const sinkContext = buildSinkContext(env, request, context && ((promise) => context.waitUntil?.(promise)));

            if (envelope.fanOut) {
                // Built here, not above: the single-shard path builds its own in `dispatchSingleShard`.
                const requestMeta = requestTelemetryMeta(request, url);

                try {
                    const result = await queryCoordinator.fanOut(shardDO, {
                        args: envelope.args ?? {},
                        fanOut: envelope.fanOut,
                        functionPath: envelope.functionPath,
                        headers: forwardedHeaders,
                    });

                    emitRpcEvent(
                        observability,
                        {
                            durationMs: Date.now() - rpcStartedAt,
                            fanOut: {
                                failed: result.failed,
                                shards: result.ok + result.failed,
                                table: envelope.fanOut.table,
                            },
                            functionPath: envelope.functionPath,
                            ...requestMeta,
                            ok: true,
                        },
                        sinkContext,
                    );

                    return Response.json(redactFanOutErrors(result), {
                        headers: { "content-type": "application/json" },
                        status: 200,
                    });
                } catch (error) {
                    emitRpcEvent(
                        observability,
                        {
                            ...buildErrorEvent(envelope.functionPath, Date.now() - rpcStartedAt, error, { fanOut: { table: envelope.fanOut.table } }),
                            ...requestMeta,
                        },
                        sinkContext,
                    );
                    throw error;
                }
            }

            const shardKey = routed.shardKey ?? defaultShard;

            const dispatch = (): Promise<Response> =>
                dispatchSingleShard(request, envelope.functionPath, envelope.args ?? {}, shardKey, forwardedHeaders, sinkContext, call);

            // Paid procedure: run the injected x402 gate around the shard
            // dispatch (challenge / verify / dispatch / settle). The gate's
            // presence was already asserted above when `x402Tag` is set, so the
            // `x402Charge` re-check here is only for the type system.
            if (x402Tag && options.x402Charge) {
                return options.x402Charge(forHook(request), { functionPath: envelope.functionPath, price: x402Tag.price }, dispatch, forwardWaitUntil(context));
            }

            return dispatch();
        }
    };

    /**
     * Batch RPC transport (plan 088). Accepts `{ calls: [{ id, functionPath, args,
     * shardKey?, mutationId?, clientId?, clientSeq? }] }`, resolves identity ONCE,
     * runs the per-shard `authorizeShard` gate on every entry (identical to
     * `handleRpc`), groups entries by `shardKey`, and forwards one `/rpc-batch`
     * sub-request per shard DO — so a batch spanning many shards is split and
     * each DO applies its slice sequentially (preserving per-client watermark
     * ordering + idempotency). Per-entry results are reassembled by `id`; the
     * response is `{ results: [{ id, status, body }] }`, each `body` the untouched
     * single-call envelope. Capabilities/pipelining are explicitly NOT supported
     * (see plan 088 §fence — incompatible with DO hibernation).
     */
    const handleBatchRpc = async (request: Request, env: unknown, context?: ExecutionContextLike): Promise<Response> => {
        assertMethod(request, "POST", "RPC batch");

        // `readJsonBodyWithLimit` now rejects a non-object body (`null` / an array /
        // a bare scalar) itself, matching what this handler used to check by hand.
        const body = await readJsonBodyWithLimit(request);
        const { calls } = body as { calls?: unknown };

        if (!Array.isArray(calls)) {
            throw new LunoraError("RPC batch `calls` must be an array", { code: "BAD_REQUEST", status: 400 });
        }

        // Identity is resolved ONCE for the batch (one authenticated request); the
        // per-shard gate below still runs for every entry, exactly as `handleRpc`.
        // Use `publicResolveIdentity` (the contract-wrapped resolver) so this public
        // data path enforces `defineIdentity(...)` exactly like `handleRpc` — the raw
        // resolver would let contract-violating claims through to the shard verbatim.
        const { caller, headers: forwardedHeaders, identity } = await forwardCallerContext(request, env, publicResolveIdentity, { callToken: "route" });

        // One identity per batch, so one expectation covers every entry.
        assertExpectedSubject(request, identity);

        // Validate + group by target shard (throws on a malformed/reserved/oversized batch).
        const omittedShard = await omittedShardFor(shardOwner(identity, caller));
        const groups = groupBatchCallsByShard(calls, (functionPath) => (functionPath === AGENT_RUN_FUNCTION_PATH ? defaultShard : omittedShard));

        // Paid (`.x402`) procedures are not allowed in a batch: one POST carries
        // one `PAYMENT-SIGNATURE`, so a batch mixing free + paid (or several paid) calls
        // can't be gated per-entry with a single 402 challenge. Refuse the whole
        // batch if any entry is paid — callers dispatch paid functions
        // individually over `/_lunora/rpc` (plan 134 §Phase 2.3).
        for (const entries of groups.values()) {
            for (const entry of entries) {
                if (options.functions?.[entry.functionPath]?.x402) {
                    throw new LunoraError(
                        `paid (\`.x402\`) function "${entry.functionPath}" cannot be called in a batch; dispatch it individually over ${RPC_PATH}`,
                        {
                            code: "BAD_REQUEST",
                            status: 400,
                        },
                    );
                }
            }
        }

        // Per-shard authorization for every entry — same gate as the single-call
        // path — run in parallel (they share the resolved identity).
        await Promise.all(
            [...groups.entries()].flatMap(([shardKey, entries]) =>
                entries.map((entry) => authorizeRpcEnvelope({ args: entry.args, functionPath: entry.functionPath, shardKey }, identity, caller ?? undefined)),
            ),
        );

        const { observability, sampling } = options;
        const sinkContext = buildSinkContext(env, request, context && ((promise) => context.waitUntil?.(promise)));
        const requestMeta = requestTelemetryMeta(request);

        // ONE trace for the whole batch, opened exactly as `dispatchSingleShard`
        // opens one for a single call: the head verdict is settled here and then
        // propagated, so the batch is kept or dropped whole rather than having
        // each sub-batch re-decide. Without this the export gate below never
        // fired (no settled decision to hand it) and the shard minted a fresh,
        // unrelated trace for every sub-request it received.
        const { decision, ignoredUpstream, trace } = beginDispatchTrace(request, {
            ...(requestMeta.rayId === undefined ? {} : { rayId: requestMeta.rayId }),
            ...(sampling === undefined ? {} : { sampling }),
            trustInbound: isTrustedUpstream(request),
        });

        if (ignoredUpstream) {
            noticeDroppedTrace(request);
        }

        // The verdict every `emitRpcEvent` below is gated on. `trace.sampled` is
        // the propagated bit (honoring a trusted upstream's sampled-out `00`),
        // not the raw head verdict, so the gate cannot disagree with the
        // `traceparent` the shard received.
        const verdict = { isTraced: trace.sampled, keepErrors: decision.keepErrors };

        // One sub-request's header bag: the caller's forwarded context, the
        // tail-bias toggle, and a `traceparent` naming a span id MINTED PER
        // SHARD — never one shared by the whole fan-out.
        //
        // Each shard runs its own dispatch and adopts the id it is handed as
        // that dispatch's root (`resolveTraceAnchor` takes the inbound
        // `parentSpanId`), then stamps it onto its `lunora.dispatch` wide event,
        // its `ctx.log` records and the parent of every `ctx.trace` child. Hand
        // two shards the same id and their unrelated work arrives at the
        // collector under one `(traceId, spanId)` — the same rule the per-entry
        // ids below follow, one level up and across processes.
        const subRequestHeaders = (shardSpanId: string): Record<string, string> => {
            const headers: Record<string, string> = {
                ...forwardedHeaders,
                "content-type": "application/json",
                [SAMPLE_ERRORS_HEADER]: decision.keepErrors ? "1" : "0",
                [WANT_ERROR_DETAIL_HEADER]: "1",
            };

            injectTraceContext({ ...trace, spanId: shardSpanId }, headers);

            return headers;
        };

        // Trace fields for one entry's event: its own span, beneath the span its
        // OWN shard was told to use. That groups a batch by the hop that
        // actually carried each entry, and keeps every id on the wire distinct.
        const entryTraceFields = (shardSpanId: string): Pick<ObservabilityEvent, "parentSpanId" | "spanId" | "traceFlags" | "traceId"> => {
            return { parentSpanId: shardSpanId, spanId: otlpRandomHex(8), traceFlags: trace.traceFlags, traceId: trace.traceId };
        };

        const results: unknown[] = [];
        // Each shard is a distinct source whose `x-d1-bookmark` values are not
        // comparable across shards, so we cannot pick a "latest" when a batch spans
        // shards. Collect the per-shard bookmarks and only echo one back when a
        // single shard produced one (the read-your-writes case: one mutation +
        // reads that touch no other bookmarked source) — pinning the client to an
        // arbitrary shard's (possibly older) bookmark would silently break RYOW.
        const bookmarks: string[] = [];

        // A slot-level error envelope for an entry whose shard sub-batch never
        // produced a per-call result (forward failure, non-JSON, non-2xx, or an
        // omitted id). Containing it to the entry's own slot keeps a single
        // unhealthy shard from discarding the results of the healthy shards that
        // rode the same batch — the demux contract is "every slot gets a body".
        const slotError = (
            entry: BatchEntry,
            status: number,
            code: string,
            message: string,
            documentationUrl: string | undefined = resolveDocumentationUrl({ code }),
        ): { body: unknown; id: unknown; status: number } => {
            return { body: { error: { code, ...(documentationUrl === undefined ? {} : { docsUrl: documentationUrl }), message } }, id: entry.id, status };
        };

        // Fail a whole sub-batch to its own slots: emit one observability event per
        // entry (built by `eventFor` so the forward vs. non-JSON paths keep their
        // own error mapping) and push a slot-level error for each, so an unhealthy
        // shard never throws away the results of the healthy shards in the batch.
        const failSubBatch = (
            entries: BatchEntry[],
            status: number,
            code: string,
            message: string,
            documentationUrl: string | undefined,
            eventFor: (entry: BatchEntry) => ObservabilityEvent,
        ): void => {
            for (const entry of entries) {
                emitRpcEvent(observability, eventFor(entry), sinkContext, undefined, verdict);
                results.push(slotError(entry, status, code, message, documentationUrl));
            }
        };

        // Single-call parity: emit one observability event per delivered entry. The
        // sub-batch wall-clock is shared across its entries (one DO round-trip), so
        // the per-entry `durationMs` is an honest approximation.
        const emitEntryEvents = (
            entries: BatchEntry[],
            shardKey: string,
            shardSpanId: string,
            durationMs: number,
            resultById: Map<unknown, { errorDetail?: string; status?: number }>,
            fallbackStatus: number,
        ): void => {
            for (const entry of entries) {
                const result = resultById.get(entry.id);
                const status = result?.status ?? fallbackStatus;
                const ok = status < 400;
                const detail = ok ? undefined : decodeErrorDetail(result?.errorDetail);

                emitRpcEvent(
                    observability,
                    {
                        durationMs,
                        functionPath: entry.functionPath,
                        ...requestMeta,
                        ...entryTraceFields(shardSpanId),
                        ok,
                        shardKey,
                        ...(ok
                            ? {}
                            : {
                                  error: {
                                      ...detail,
                                      code: detail?.code ?? "SHARD_ERROR",
                                      message: detail?.message ?? `batched call returned ${String(status)}`,
                                      status,
                                  },
                              }),
                    },
                    sinkContext,
                    // No `sampling` fallback: `emitRpcEvent` ignores it whenever a
                    // settled `decision` is passed — see `dispatchSingleShard`.
                    undefined,
                    verdict,
                );
            }
        };

        // Fan the per-shard sub-batches out in parallel (different DOs, independent
        // watermarks); entries WITHIN a shard stay ordered by the DO's sequential loop.
        await Promise.all(
            [...groups.entries()].map(async ([shardKey, entries]) => {
                // This sub-request's own span, distinct per shard — see
                // `subRequestHeaders`.
                const shardSpanId = otlpRandomHex(8);
                const subRequest = new Request("https://shard.internal/rpc-batch", {
                    body: JSON.stringify({ calls: entries }),
                    headers: new Headers(subRequestHeaders(shardSpanId)),
                    method: "POST",
                });
                const subStartedAt = Date.now();
                let response: Response;

                try {
                    response = await forwardToShard(shardDO, shardKey, subRequest);
                } catch (error) {
                    // The whole sub-batch failed to reach the shard — slot-error every
                    // entry it carried instead of throwing the batch. The failure is
                    // always reported as 502 (a protocol-level "shard unreachable"
                    // decision, independent of what actually threw); `toErrorBody`
                    // only supplies the code/message, redacting the raw (likely
                    // infra-internal) error text unless it's a recognized, non-internal
                    // `LunoraError`.
                    const durationMs = Date.now() - subStartedAt;
                    const { body: errorBody } = toErrorBody(error, { fallbackCode: "SHARD_UNAVAILABLE", redactedMessage: "shard unavailable" });

                    failSubBatch(
                        entries,
                        502,
                        errorBody.code,
                        errorBody.message,
                        errorBody.docsUrl ?? resolveDocumentationUrl({ code: errorBody.code }),
                        (entry) => {
                            return {
                                ...buildErrorEvent(entry.functionPath, durationMs, error, { shardKey }),
                                ...requestMeta,
                                ...entryTraceFields(shardSpanId),
                            };
                        },
                    );

                    return;
                }

                const durationMs = Date.now() - subStartedAt;
                const bookmark = response.headers.get("x-d1-bookmark");

                if (bookmark) {
                    bookmarks.push(bookmark);
                }

                let parsed: { results?: { body?: unknown; errorDetail?: string; id?: number; status?: number }[] };

                try {
                    parsed = await response.json();
                } catch {
                    // Malformed shard response — fail every entry to its own slot
                    // rather than dropping them silently into "no result". Coded
                    // `SHARD_UNAVAILABLE`, not `SHARD_ERROR`: a shard that could not
                    // answer at all says nothing about any write in the batch, and
                    // the client re-queues that code instead of settling the write.
                    const message = `shard batch returned a non-JSON response (${String(response.status)})`;

                    failSubBatch(entries, response.status, "SHARD_UNAVAILABLE", message, undefined, (entry) => {
                        return {
                            durationMs,
                            error: { code: "SHARD_UNAVAILABLE", message, status: response.status },
                            functionPath: entry.functionPath,
                            ...requestMeta,
                            ...entryTraceFields(shardSpanId),
                            ok: false,
                            shardKey,
                        };
                    });

                    return;
                }

                const entryResults = Array.isArray(parsed.results) ? parsed.results : [];
                const seenIds = new Set(entryResults.map((entry) => entry.id));

                emitEntryEvents(entries, shardKey, shardSpanId, durationMs, new Map(entryResults.map((entry) => [entry.id, entry])), response.status);
                // The unredacted `errorDetail` was for the sinks above, never the client.
                results.push(...entryResults.map(({ errorDetail: _detail, ...slot }) => slot));

                // Any entry the shard omitted (short/partial response) gets an
                // explicit slot error rather than a silent "no result" client-side.
                // `SHARD_UNAVAILABLE` for the same reason as the non-JSON case above.
                for (const entry of entries) {
                    if (!seenIds.has(entry.id)) {
                        results.push(slotError(entry, response.status, "SHARD_UNAVAILABLE", `shard batch omitted result for call ${String(entry.id)}`));
                    }
                }
            }),
        );

        const responseHeaders: Record<string, string> = { "content-type": "application/json" };
        const [onlyBookmark] = bookmarks;

        if (bookmarks.length === 1 && onlyBookmark !== undefined) {
            responseHeaders["x-d1-bookmark"] = onlyBookmark;
        }

        return Response.json({ results }, { headers: responseHeaders, status: 200 });
    };

    /**
     * In-process server-query fast-path (PLAN4 §2.2 bullet 3 / §5.3 / risk #3).
     *
     * An SSR loader running INSIDE this same worker (the `httpRouter` seam) can
     * call a Lunora query without a self-`fetch` to `/_lunora/rpc`. Skipping the
     * loopback avoids re-entering `fetch()` — URL parse, the route table, and the
     * `/api/auth/*` dispatch chain — for a request whose destination is already
     * known. The worker→ShardDO hop (`forwardToShard` → `stub.fetch`) is *not* a
     * network self-fetch; it is the same in-process Durable Object dispatch the
     * HTTP path performs, and is unavoidable because the data lives in the DO and
     * the worker holds no DB handle.
     *
     * IDENTITY / RLS / AUTH PARITY (the load-bearing contract). This runs the
     * EXACT same security steps as {@link handleRpc}, in the same order, off the
     * SAME inbound `request`:
     *
     * 1. `forwardContext(request, env, publicResolveIdentity)` — the
     * identical identity resolution (`resolveIdentity` behind the same
     * contract-validation gate as the HTTP path, cookie / authorization /
     * `x-d1-bookmark` forwarding, `x-lunora-userid` / `x-lunora-identity` header
     * derivation). Same per-request auth context, byte-for-byte.
     * 2. `authorizeRpcEnvelope({ functionPath, shardKey }, identity)` — the
     * identical per-shard authorization gate (`authorizeShard`), so an
     * unauthenticated / unauthorized call to an auth-gated function is rejected
     * here exactly as it is on `/_lunora/rpc` (same `FORBIDDEN_SHARD` 403).
     * 3. `resolveX402Charge(...)` — the identical paid-procedure gate, so a
     * `.x402({ price })` function is paywalled here (402 challenge, verify,
     * settle) exactly as it is on `/_lunora/rpc` and the REST surface.
     * 4. `dispatchSingleShard(...)` — the identical shard routing, observability
     * event, bookmark propagation, and `Response` shape.
     *
     * Result: byte-identical to what `POST /_lunora/rpc` returns for the same
     * function reference, args, `shardKey`, and inbound request, except that the
     * request's replay headers are not forwarded, so it never answers from a stored
     * result. It returns the
     * raw shard {@link Response} (the same object `handleRpc` returns) so callers
     * and tests can compare it byte-for-byte against the HTTP path.
     *
     * ONE THING THE CALLER MUST SUPPLY. An identity that the platform provides
     * out-of-band rather than on the request — `context.access` under a
     * Worker-scoped Cloudflare Access policy — is not reachable from `request`
     * alone. The HTTP path picks it up from the `fetch` funnel; a direct
     * `serverQuery` has no funnel, so pass `callOptions.context`. Omit it under
     * such a policy and this call resolves ANONYMOUS while the same user's
     * `/_lunora/rpc` traffic is authenticated — an SSR loader renders empty (or
     * 403s) and then hydrates fine, which is a miserable thing to debug.
     *
     * Fan-out is intentionally NOT reachable here: it is the cross-shard,
     * coordinator-gated, privileged path. An SSR loader that needs fan-out uses
     * the HTTP `/_lunora/rpc` envelope (with `authorizeFanOut`); this fast-path
     * stays single-shard so the simpler, stricter `authorizeShard` parity holds.
     */
    const serverQuery = async (
        request: Request,
        env: unknown,
        reference: unknown,
        args: Record<string, unknown> = {},
        callOptions: { context?: ExecutionContextLike; shardKey?: string; waitUntil?: (promise: Promise<unknown>) => void } = {},
    ): Promise<Response> => {
        // Error mapping mirrors the top-level `fetch` catch (`toErrorResponse`)
        // EXACTLY: a thrown `LunoraError` (bad reference, a denied `authorizeShard`
        // gate, a 404 from the shard) becomes the same JSON error `Response` the
        // HTTP `/_lunora/rpc` path returns — so an auth-gated rejection is
        // byte-identical on both paths rather than surfacing as a thrown value on
        // one and a 403 `Response` on the other.
        try {
            const functionPath = (reference as { __lunoraRef?: unknown }).__lunoraRef;

            if (typeof functionPath !== "string") {
                throw new LunoraError("serverQuery: expected a function reference from the generated `api`", { code: "BAD_REQUEST", status: 400 });
            }

            // Fan-out is not reachable here (see the docblock), so this dispatch is
            // always single-shard — which is exactly the envelope shape the reserved
            // relation reader must never be reached through. Checked BEFORE
            // `resolveForwardContext` so a doomed call triggers no identity IO,
            // mirroring `handleRpc`'s ordering and keeping the byte-identical-result
            // contract honest (`/_lunora/rpc` answers 403 FORBIDDEN for this input).
            assertNotReservedRelationPath(functionPath);

            // Resolve identity off the SAME inbound request the HTTP path uses, so
            // cookies / bearer / bookmark and the derived `x-lunora-*` headers are
            // byte-identical to `handleRpc`'s. The context is passed explicitly
            // because this path has no `fetch` funnel to have recorded it, and an
            // SSR host may well hand us a rebuilt `Request` object.
            // `serverQuery` is the SSR host's in-process call with the PAGE request, not a service call: a call token on that
            // request was meant for the page route (which has already consumed it), so it is not read here and names no caller.
            const { headers: forwardedHeaders, identity } = await forwardCallerContext(request, env, publicResolveIdentity, {
                callToken: "ignore",
                executionContext: callOptions.context,
            });

            // Run the IDENTICAL per-shard authorization gate, on the shard the
            // dispatch goes to: a `shardKey` of `undefined` resolves as in `handleRpc`.
            const shardKey = callOptions.shardKey ?? (await omittedShardFor({ identity }, functionPath));
            const envelope: RpcEnvelope = { args, functionPath, shardKey };

            await authorizeRpcEnvelope(envelope, identity);

            // Pass the caller's `waitUntil` when the SSR host has one: an OTLP body
            // past the gzip threshold is exported asynchronously, so without it an
            // error span can be dropped when the isolate tears down.
            const serverSinkContext = buildSinkContext(env, request, callOptions.waitUntil);
            // An SSR loader calls this once per query with the same page request.
            const headers = withoutReplayState(forwardedHeaders);
            const dispatch = (): Promise<Response> => dispatchSingleShard(request, functionPath, args, shardKey, headers, serverSinkContext);

            // Step 4 of the parity contract: a `.x402({ price })` procedure is
            // paywalled here exactly as on `/_lunora/rpc` and the REST surface
            // (challenge / verify / dispatch / settle around the shard call). This
            // transport used to dispatch straight through, so an SSR loader served
            // every paid result free — no 402, no settlement — while the option's
            // own JSDoc promised the paywall was fail-closed by construction.
            const x402Tag = resolveX402Charge(envelope, options);

            if (x402Tag && options.x402Charge) {
                return await options.x402Charge(
                    request,
                    { functionPath, price: x402Tag.price },
                    dispatch,
                    forwardWaitUntil(callOptions.waitUntil ? { waitUntil: callOptions.waitUntil } : callOptions.context),
                );
            }

            return await dispatch();
        } catch (error: unknown) {
            return toErrorResponse(error);
        }
    };

    /**
     * The worker's `scheduled()` entry: dispatch the firing cron trigger to the
     * matching {@link WorkerOptions.crons} handler (if any) and run the built-in
     * backup when the trigger matches {@link WorkerOptions.backupCron}. Both run
     * when a user handler shares the backup's expression. Errors from each are
     * collected and rethrown together so one failure neither masks the other nor
     * is silently swallowed — the platform sees the cron invocation fail.
     */

    /**
     * Wrap a NON-`fetch` worker trigger — a queue batch, a cron fire — in the same
     * telemetry the RPC path gets: its own trace, one SERVER span, and a flush of
     * the batching sink at the invocation boundary.
     *
     * Without this, everything a queue consumer or cron job does is invisible:
     * `ctx.log`/`ctx.trace` inside the dispatched function still fire, but they
     * hang off a trace with no root, so a collector shows orphan spans and no
     * "this cron took 40s" bar to hang them under. Background work is exactly
     * where you least want a blind spot, since nobody is watching a response time.
     *
     * Trigger events are exported WITHOUT the head-sampling ratio. A ratio tuned
     * for request traffic would hide most fires of a once-an-hour cron — the exact
     * blind spot this wrapper exists to close — and trigger volume is inherently
     * low enough that keeping all of them costs nothing.
     *
     * The trace is always minted here rather than adopted: a queue message or a
     * cron controller carries no `traceparent`. Linking a consumer span back to
     * the producing request is instead the job of `span.addLink`, since parenting
     * would be wrong — the producer's request is long over by then.
     */
    const instrumentTrigger = async <T>(functionPath: string, context: ExecutionContextLike, run: (traceparent: string) => Promise<T>): Promise<T> => {
        const { observability } = options;
        const startedAt = Date.now();
        const traceId = otlpRandomHex(16);
        const spanId = otlpRandomHex(8);
        const sinkContext = sinkContextFor(context);
        // Handed to the work this trigger drives so its dispatches JOIN this trace.
        // Always sampled: trigger events deliberately bypass the head ratio (see
        // above), and announcing a verdict we did not apply is how a downstream tier
        // drops the children of a span we kept.
        const triggerTraceparent = buildTraceparent(traceId, spanId, true);

        try {
            const result = await run(triggerTraceparent);

            emitRpcEvent(observability, { durationMs: Date.now() - startedAt, functionPath, ok: true, spanId, traceId }, sinkContext);

            return result;
        } catch (error) {
            emitRpcEvent(observability, { ...buildErrorEvent(functionPath, Date.now() - startedAt, error, {}), spanId, traceId }, sinkContext);

            throw error;
        } finally {
            // The invocation boundary. A Workers isolate can be frozen the moment
            // this returns, so a batching sink that has not been told to ship
            // would simply lose everything it buffered.
            flushSink(observability, sinkContext);
        }
    };

    /**
     * Run the app's raw `crons` handler for one tick. Paused, it is skipped: it is
     * user code with no lease of its own (`cronJobs()` skip through `beginCronRun`,
     * which records the paused tick). The built-in backup is not routed here and
     * keeps running — it executes no app code, and an operator mid-incident wants
     * the snapshot more than ever.
     */
    const runUserCron = async (
        handler: CronHandler,
        controller: ScheduledControllerLike,
        env: unknown,
        context: ExecutionContextLike,
        errors: Error[],
        toError: (error: unknown) => Error,
    ): Promise<void> => {
        if (await isPaused()) {
            // eslint-disable-next-line no-console -- the scheduled() entry point has no request-scoped logger; the host captures console
            console.warn(`[lunora] scheduled("${controller.cron}") skipped its crons handler: the deployment is paused.`);

            return;
        }

        try {
            await handler(controller, env, context);
        } catch (error: unknown) {
            errors.push(toError(error));
        }
    };

    const handleScheduled = async (controller: ScheduledControllerLike, env: unknown, context: ExecutionContextLike, traceparent?: string): Promise<void> => {
        // A cron can fire on an isolate that never served a `fetch`, so resolve
        // `env.LUNORA_ADMIN_TOKEN` here too — the built-in backup authenticates its
        // per-shard export fan-out with `effectiveAdminToken()`.
        captureEnvDerivedConfig(env);

        const errors: Error[] = [];
        const toError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)));

        const userHandler = options.crons?.[controller.cron];

        if (userHandler) {
            await runUserCron(userHandler, controller, env, context, errors, toError);
        }

        // Code-defined crons: run every job declared under the firing expression.
        // Failures join `errors` for the combined rethrow below. A workflow-targeting
        // job starts its instance off the Worker's `ctx.exports` (or `env`).
        const ranJobs = await runCronJobs(controller.cron, env, context, errors, toError, traceparent, controller.scheduledTime);
        const isBackupCron = Boolean(options.backupStore) && options.backupCron !== undefined && options.backupCron === controller.cron;

        if (isBackupCron) {
            try {
                await runScheduledBackup(options, queryCoordinator, shardDO, effectiveAdminToken(), controller);
            } catch (error: unknown) {
                errors.push(toError(error));
            }
        }

        if (!userHandler && ranJobs === 0 && !isBackupCron) {
            // Cloudflare fired an expression nothing is registered under — almost
            // always `triggers.crons` in wrangler.jsonc drifting from the
            // generated cron map. Returning quietly makes that a green invocation
            // that ran nothing, which is indistinguishable from a working cron
            // until someone notices the work never happened.
            const registered = [...new Set([...Object.keys(options.crons ?? {}), ...Object.keys(options.cronJobs ?? {})])];

            // eslint-disable-next-line no-console -- the scheduled() entry point has no request-scoped logger; the host captures console
            console.warn(
                `[lunora] scheduled("${controller.cron}") fired but no cron handler is registered for that expression. Registered: ${registered.length === 0 ? "(none)" : registered.join(", ")}. Check that \`triggers.crons\` in wrangler.jsonc matches the app's cron definitions.`,
            );
        }

        const [first] = errors;

        if (errors.length === 1 && first) {
            throw first;
        }

        if (errors.length > 1) {
            throw new AggregateError(errors, `scheduled("${controller.cron}") had ${String(errors.length)} failure(s)`);
        }
    };

    // The reserved WfP fan-out entrypoints (`/_lunora/scheduled`,
    // `/_lunora/queue`). Kept out of the internal route table below because both
    // need the execution `context` — the cron tick for user-cron `waitUntil`,
    // the queue batch to hand to the app's handler — which the table-shaped
    // routes don't receive.
    const tenantFanoutRoutes = buildTenantFanoutRoutes({
        assertAdmin: assertAdminAuthorized,
        dispatchScheduled: handleScheduled,
        isPaused,
        queueHandler: options.queueHandler,
        queueHandlerHolds: options.queueHandlerHolds === true,
    });

    // Internal endpoint dispatch table. Keyed by pathname; each handler takes
    // the request (and, where needed, env/url) and returns the response.
    type InternalRoute = (request: Request, env: unknown, url: URL, context: ExecutionContextLike) => Promise<Response> | Response;

    /**
     * Record one app-level auth attempt for the auth-failure SLO (PLAN3 §2.3).
     * Fire-and-forget against the ROOT shard — the same namespace + default
     * shard key function dispatch uses — via its `/rpc` endpoint with the
     * reserved `recordAuthEvent` admin op and the admin bearer.
     *
     * Best-effort end to end: resolves the admin token from
     * `options.adminToken` / `LUNORA_ADMIN_TOKEN`, skips silently when no token
     * (or, implicitly, no shard namespace) is configured, and swallows any error
     * so a recording failure NEVER surfaces. Designed to be handed to
     * `ctx.waitUntil`, so it can't block or fail the auth response it follows.
     */
    const recordAuthAttempt = async (env: unknown, outcome: "fail" | "ok"): Promise<void> => {
        try {
            const envRecord = (env ?? {}) as Record<string, unknown>;
            const adminBearer = options.adminToken ?? (typeof envRecord["LUNORA_ADMIN_TOKEN"] === "string" ? envRecord["LUNORA_ADMIN_TOKEN"] : undefined);

            // No admin token ⇒ the per-shard admin gate would reject the write;
            // skip silently so the SLO signal is simply absent.
            if (!adminBearer || adminBearer.length === 0) {
                return;
            }

            await forwardToShard(
                shardDO,
                defaultShard,
                shardRpcRequest(RECORD_AUTH_EVENT_OP, { outcome }, { authorization: `Bearer ${adminBearer}`, "content-type": "application/json" }),
            );
        } catch {
            // Best-effort: a recording failure must be silent and must never
            // affect the auth response that already went out.
        }
    };

    /**
     * Run the top-level `@lunora/auth` handler (when configured) ahead of the
     * worker's own routing, and instrument it for the app-level auth-failure SLO
     * (PLAN3 §2.3). When the handler answers a genuine auth ATTEMPT route
     * (sign-in / sign-up / callback under {@link WorkerOptions.authBasePath}),
     * classify the outcome by status (`≥ 400` ⇒ `fail`) and record it
     * fire-and-forget via `ctx.waitUntil`, so the recording never blocks or
     * fails the auth response. Returns the auth `Response`, or `undefined` when
     * no handler is configured or the path isn't an auth route (fall through).
     *
     * Under the auth base path the handler gets the request with its body
     * streamed through the shared {@link MAX_BODY_BYTES} budget: the entry-point
     * `Content-Length` check is forgeable (a chunked body omits the header), and
     * the handler reads the body itself, so the cap has to travel with the body.
     * A body past the cap answers 413 whatever the handler made of the error.
     */
    const dispatchAuth = async (request: Request, env: unknown, url: URL, context: ExecutionContextLike): Promise<Response | undefined> => {
        if (!options.authHandler) {
            return undefined;
        }

        const basePath = options.authBasePath ?? DEFAULT_AUTH_BASE_PATH;
        const capped = isUnderAuthBasePath(url.pathname, basePath) ? withBodyLimit(request) : undefined;
        let authResponse: Response | undefined;

        try {
            authResponse = await options.authHandler(capped?.request ?? request, context);
        } catch (error) {
            if (capped?.overflowed()) {
                throw new LunoraError("Body too large", { code: "PAYLOAD_TOO_LARGE", status: 413 });
            }

            throw error;
        }

        if (capped?.overflowed()) {
            throw new LunoraError("Body too large", { code: "PAYLOAD_TOO_LARGE", status: 413 });
        }

        if (!authResponse) {
            return undefined;
        }

        if (isAuthAttemptPath(url.pathname, basePath)) {
            context.waitUntil?.(recordAuthAttempt(env, authResponse.status >= 400 ? "fail" : "ok"));
        }

        return authResponse;
    };

    // Opt-in public REST surface (plan 167). A REST call is routed THROUGH the
    // procedure via the exact same steps as `handleRpc` — identity resolution,
    // the `authorizeRpcEnvelope` gate, then `dispatchSingleShard` (or the
    // coordinator fan-out) — so auth, RLS, and the `v.*` validators are enforced at
    // the shard identically to typed RPC. The router is built from the registry, so
    // a non-exposed procedure has no route (default-closed).
    const invokeExposed: RestInvoke = async ({ args, env, functionPath, request, shardKey, waitUntil }) => {
        // `invokeExposed` builds the envelope directly rather than routing through
        // `parseEnvelope`, so it needs its own call to the shared guard — same
        // check the RPC edge applies, so a REST-only bypass can't reappear.
        assertArgsObject(args, "REST");

        const { caller, headers: forwardedHeaders, identity } = await forwardCallerContext(request, env, publicResolveIdentity, { callToken: "dispatch" });
        const resolvedShardKey = shardKey ?? (await omittedShardFor(shardOwner(identity, caller), functionPath));
        const envelope: RpcEnvelope = { args, functionPath, shardKey: resolvedShardKey };

        await authorizeRpcEnvelope(envelope, identity, caller ?? undefined);

        // See `serverQuery`: the public REST surface must keep its telemetry alive
        // past the response too, or gzipped error spans are lost.
        const restSinkContext = buildSinkContext(env, request, waitUntil);
        const dispatch = (): Promise<Response> => dispatchSingleShard(request, functionPath, args, resolvedShardKey, forwardedHeaders, restSinkContext);

        // A `.x402({ price })`-tagged procedure exposed over REST is paywalled at
        // the origin exactly as over RPC (challenge / verify / settle around the
        // shard dispatch); the gate's presence is re-checked for the type system.
        const x402Tag = resolveX402Charge(envelope, options);

        if (x402Tag && options.x402Charge) {
            return options.x402Charge(forHook(request), { functionPath, price: x402Tag.price }, dispatch, forwardWaitUntil({ waitUntil }));
        }

        return dispatch();
    };

    const { restRateLimit } = options;
    const restRoutes = buildRestRoutes({
        functions: options.functions ?? {},
        invoke: invokeExposed,
        readJsonBody: readJsonBodyWithLimit,
        // `null` is a meaningful value here (the explicit opt-out) and `undefined`
        // means "whatever the host has", so the option is forwarded as-is rather
        // than spread when truthy.
        edgeCache: options.restEdgeCache,
        ...(restRateLimit ? { rateLimit: (request: Request, functionPath: string) => restRateLimit(forHook(request), functionPath) } : {}),
    });

    // Resolved once at construction so the per-request handler can skip the custom-route
    // lookup entirely when there are none. Treat an empty object as "no routes": the
    // generated composed/app workers always pass a literal `routes: {}` (never `undefined`),
    // so a truthiness check alone would never actually skip the work it claims to. Holding
    // the narrowed map (not just a boolean) lets the handler index it without a non-null
    // assertion.
    const customRoutes = options.routes !== undefined && Object.keys(options.routes).length > 0 ? options.routes : undefined;
    const liveStreamRouteKeys = new Set(options.liveStreamRoutes);

    // The explicit `routes` entry for a request, if any. A declared live-stream route has none here: it goes straight to the
    // router. Resolved in one place so the dispatch below stays a single lookup.
    const explicitRouteFor = (request: Request, url: URL): Route | undefined => {
        if (!customRoutes) {
            return undefined;
        }

        const methodAndPath = `${request.method} ${url.pathname}`;

        if (liveStreamRouteKeys.has(methodAndPath)) {
            return undefined;
        }

        return customRoutes[methodAndPath] ?? customRoutes[url.pathname];
    };

    assertNoReservedRoutes(customRoutes);

    const internalRoutes: Record<string, InternalRoute> = {
        [STATUS_PATH]: (request) => {
            // Health probes are reads; anything else on this path is a scanner
            // or a mistake — refuse rather than answer 200 to arbitrary verbs.
            if (request.method !== "GET" && request.method !== "HEAD") {
                return new Response(undefined, { headers: { allow: "GET, HEAD" }, status: 405 });
            }

            return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
        },
        // Forwarded to the companion Worker over its service binding, which holds the embedded procedure list. Method and admin
        // auth come first so an unauthenticated caller cannot tell from the answer whether a companion is bound; an absent binding
        // is then a 404 and the hosted Studio shows its notice. The companion gets a bare GET: it checks nothing, so the caller's
        // credentials have no reason to reach a second Worker's logs.
        [ADVISOR_PROCEDURES_PATH]: async (request, env) => {
            assertMethod(request, "GET", "Advisor procedures");

            assertAdminAuthorized(request);

            const companion: unknown = typeof env === "object" && env !== null ? Reflect.get(env, "ADVISOR_COMPANION") : undefined;

            if (!isServiceBinding(companion)) {
                return Response.json({ error: "not found" }, { headers: { "cache-control": "no-store" }, status: 404 });
            }

            // Rebuilt rather than mutated: a service-binding response can have immutable headers.
            const forwarded = await companion.fetch(new Request(new URL(ADVISOR_PROCEDURES_PATH, request.url), { method: "GET" }));
            const headers = new Headers(forwarded.headers);

            headers.set("cache-control", "no-store");

            return new Response(forwarded.body, { headers, status: forwarded.status, statusText: forwarded.statusText });
        },
        [WS_PATH]: (request, env, url) => handleWebSocketUpgrade(request, env, url),
        [SOCKET_REAUTH_PATH]: (request, env, url, context) => handleSocketReauth(request, env, context, url),
        [CLAIMS_FINGERPRINT_PATH]: (request, env, url, context) => handleClaimsFingerprint(request, env, context, url),
        [RPC_PATH]: (request, env, url, context) => handleRpc(request, env, context, url),
        [RPC_BATCH_PATH]: (request, env, _url, context) => handleBatchRpc(request, env, context),
        [SCHEDULER_DISPATCH_PATH]: (request, env, _url, context) => handleSchedulerDispatch(request, env, context),
        [CRON_JOBS_RUN_PATH]: (request, env, _url, context) => handleRunCronJob(request, env, context),
        [PAUSE_PATH]: async (request) => deploymentPause.handleRoute(request),
        // Mint a short-lived HMAC-signed WS admin sub-token. Gated by the master
        // admin bearer (header) / `adminGate`, or by a named admin token holding the
        // `studio:live` scope; the studio then sends the minted
        // token — not the credential — in the WS `?token=`
        // query string. Signed with the master token itself, so both isolates
        // verify statelessly and rotating `LUNORA_ADMIN_TOKEN` invalidates every
        // outstanding sub-token. A named token's ticket is capped by that token's
        // expiry and carries its issuance and scopes, so the upgrade can check the
        // token is still live. `no-store` keeps the token out of caches.
        [ADMIN_WS_TOKEN_PATH]: async (request) => {
            assertMethod(request, "POST", "ws-token");

            assertWsTokenMinter(request);

            const signingSecret = effectiveAdminToken();

            if (signingSecret === undefined) {
                // Reachable only via an `adminGate` grant with no static token
                // configured — there is no key to sign with, so minting is off.
                throw new LunoraError("ws-token minting requires a configured admin token", { code: "ADMIN_TOKEN_NOT_CONFIGURED", status: 400 });
            }

            const named = adminGrants.get(request);
            let minted: Awaited<ReturnType<typeof mintWsAdminToken>>;

            if (named?.tokenName === undefined) {
                minted = await mintWsAdminToken(signingSecret);
            } else {
                // A ticket without its issuance could not be checked for revocation at the upgrade, so none is minted.
                if (named.createdAt === undefined) {
                    throw new LunoraError("the admin token store did not report this token's issuance", { code: "SHARD_UNAVAILABLE", status: 503 });
                }

                minted = await mintNamedWsAdminToken(signingSecret, {
                    createdAt: named.createdAt,
                    expiresAt: named.expiresAt,
                    name: named.tokenName,
                    scopes: named.scopes ?? [],
                });
            }

            return Response.json(minted, { headers: { "cache-control": "no-store" } });
        },

        // Extracted handler clusters built above, merged in (mirroring the auth
        // plane below): orchestration (migrate / rank / rankpage / shard-traffic /
        // pitr), data-movement (export / import / sync / connector-sync / apply),
        // scheduled, storage, vector, and the static-introspection reads
        // (functions / cron-jobs / openapi / openrpc / global tables).
        ...orchestrationAdminRoutes,
        ...dataMovementAdminRoutes,
        ...sqlMigrationAdminRoutes,
        ...scheduledAdminRoutes,
        ...workflowsAdminRoutes,
        ...storageAdminRoutes,
        ...backupAdminRoutes,
        ...vectorAdminRoutes,
        ...kvAdminRoutes,
        ...adminTokenRoutes,
        ...logArchiveAdminRoutes,
        ...introspectionAdminRoutes,
        // `/_lunora/health` + `/_lunora/health/ready` — public (or admin-gated)
        // liveness/readiness probes; not under the admin prefix, so `applyAdminGate`
        // never runs on them (the handler self-gates when `auth: "admin"`).
        ...healthRoutes,
        // `/_lunora/rest/<namespace>/<fn>` — the opt-in public REST surface, one
        // route per `.expose({ rest: true })` procedure (default-closed). Routes
        // THROUGH the procedure, so auth/RLS/validators are enforced at the shard.
        ...restRoutes,
        // `/_lunora/admin/auth/*` — the whole user-management plane, one route per
        // `AuthAdmin` op, dispatched by the descriptor table in `./auth-admin-routes`.
        ...buildAuthAdminRoutes({
            // Root authority (the static bearer or an `adminGate` grant) carries no name to record.
            adminActor: (request) => {
                const tokenName = adminGrants.get(request)?.tokenName;

                // Named tokens get their own prefix: a token may be named `root`, and must not read as the root credential.
                return tokenName === undefined ? "admin:root" : `admin:token:${tokenName}`;
            },
            assertAdmin: assertAdminAuthorized,
            assertRootAdmin,
            clientIp: (request) => trustedClientIp(request.headers, options.trustedClientIpHeader),
            getAuditWriter: () => options.authAuditWriter,
            getAuthAdmin: () => options.authAdmin,
            parsePaging,
            queryParameter,
            readJsonBody: readJsonBodyWithLimit,
        }),
    };

    // Resolve the secure-by-default HTTP edge once at construction. Throws here
    // (rather than per request) on an unenforceable combination such as a
    // wildcard CORS origin paired with credentials. The `env`-aware re-resolve
    // (honoring the `LUNORA_SECURITY_*` opt-out vars) happens lazily on the first
    // request — env is per-invocation, but deployment-stable, so it is memoized.
    let resolvedSecurity = resolveSecurity(options.security);

    /**
     * A file the assets binding served carries the CSP `_headers` gives the same
     * file on a direct asset hit, the HTML policy, whatever its type: the strict
     * `default-src 'none'` would stop a service worker script (which runs under
     * its own response's CSP) from fetching or importing anything.
     */
    const asStaticAsset = (response: Response): Response => {
        const policy = resolvedSecurity.headers.enabled ? resolvedSecurity.headers.csp?.htmlValue : undefined;

        if (policy === undefined || response.headers.has("content-security-policy")) {
            return response;
        }

        const headers = new Headers(response.headers);

        headers.set("content-security-policy", policy);

        return new Response(response.body, { headers, status: response.status, statusText: response.statusText });
    };
    let securityEnvResolved = false;

    // Fold the deployment env into the resolved security config once, on the
    // first request. `env` isn't available at construction, so the eager resolve
    // above sees only code config; this picks up the `LUNORA_SECURITY_*` /
    // `LUNORA_ALLOWED_ORIGINS` env knobs. Must run before the preflight/CSRF
    // guards in `fetch` (not just inside `handle`), or the very first request per
    // cold isolate would evaluate them against the env-less config.
    const ensureSecurityResolved = (env: unknown): void => {
        if (!securityEnvResolved) {
            securityEnvResolved = true;
            resolvedSecurity = resolveSecurity(options.security, (env ?? {}) as Record<string, unknown>);
        }
    };

    // The path-scoped half of the Access admin gate: verify {@link recordAdminGrant}
    // ONCE per `/_lunora/admin/*` request. Restricted to `isAdminPath` so the async
    // verification never runs on the `/_lunora/rpc` + `/_lunora/ws` data hot path —
    // the two admin RPCs served AT `/_lunora/rpc` call `recordAdminGrant` themselves,
    // after the envelope has named one of them.
    const applyAdminGate = async (request: Request, pathname: string): Promise<void> => {
        if (!isAdminPath(pathname)) {
            return;
        }

        await recordAdminGrant(request);
    };

    /**
     * Fast-path reject on a declared `Content-Length` over the cap — cheap (a
     * header read, no body materialization) but NOT authoritative:
     * `Content-Length` is forgeable. A chunked body omits it and a non-numeric
     * value parses to `NaN`, so a missing/unparseable length is treated as
     * "unknown" (let the request through here) — the real enforcement happens in
     * `readBodyTextWithLimit` / the streaming import reader, which abort with 413
     * once cumulative bytes exceed the cap.
     *
     * Scoped to the planes the FRAMEWORK dispatches — the reserved `/_lunora/*`
     * surface (what `MAX_BODY_BYTES` documents itself as capping) and the auth
     * plane it mounts. Unscoped, it also pre-rejected the app's own `httpRouter`
     * routes: an upload route 413'd a 2 MiB POST before the router ever ran,
     * while the identical 2 MiB sent chunked sailed straight through, so on that
     * plane it was neither a cap the app could rely on nor one it could raise.
     * A typed `httpRoute` body is capped where it is read, in `@lunora/server`,
     * with a per-route budget; a handler that reads its own body bounds it itself.
     * @throws LunoraError `PAYLOAD_TOO_LARGE` when the declared length exceeds the route's cap
     */
    const enforceDeclaredBodyLimit = (request: Request, url: URL): void => {
        const onFrameworkPlane =
            url.pathname.startsWith(RESERVED_PATH_PREFIX) ||
            (options.authHandler !== undefined && isUnderAuthBasePath(url.pathname, options.authBasePath ?? DEFAULT_AUTH_BASE_PATH));

        if (!onFrameworkPlane || (request.method !== "POST" && request.method !== "PUT")) {
            return;
        }

        const contentLength = Number(request.headers.get("content-length") ?? "");
        // Routes that declare their own larger body budget (the KV value PUT,
        // which reads under `KV_VALUE_MAX_BODY_BYTES` to allow a 25 MiB KV value;
        // the storage object upload, which moves real files; and the queue
        // fan-out, which takes a full 100 × 128 KiB forwarded batch) must not be
        // pre-rejected by the shared 1 MiB cap — else the per-route cap is dead
        // code for any client that sends a `Content-Length`. Pick the route's cap
        // so the header check matches the reader's cap.
        const maxBodyBytes = ROUTE_BODY_BUDGETS[url.pathname] ?? MAX_BODY_BYTES;

        if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
            throw new LunoraError("Body too large", { code: "PAYLOAD_TOO_LARGE", status: 413 });
        }
    };

    const handle = async (request: Request, env: unknown, context: ExecutionContextLike): Promise<Response> => {
        // Record the context for this request before anything resolves identity:
        // `resolveIdentity` / `adminGate` read it back through
        // `executionContextByRequest` to reach platform-supplied identity
        // (`context.access` under Worker-scoped Cloudflare Access).
        executionContextByRequest.set(request, context);

        const url = new URL(request.url);

        enforceDeclaredBodyLimit(request, url);

        // Top-level `@lunora/auth` dispatch (+ SLO instrumentation). Auth runs as
        // a `/api/auth/*` route, ahead of the worker's own routing, so a sign-in
        // never reaches function dispatch. Returns the auth `Response` when the
        // handler owns the path, else `undefined` to fall through.
        const authResponse = await dispatchAuth(request, env, url, context);

        if (authResponse) {
            return authResponse;
        }

        // A declared `defineWebSocket` route upgrades and forwards to the shard
        // DO, exactly like `/_lunora/ws` — the DO resolves the registration from
        // the request path. Checked ahead of the custom HTTP routes so a custom
        // handler at the same path never intercepts the upgrade, and ahead of the
        // app router so a declared route wins over an SSR page. Only an actual
        // upgrade is the route's: a plain GET or POST to the same path falls
        // through to the router rather than failing with a 426. The handshake is
        // always a GET (RFC 6455 §4.1), so a POST carrying the header is not one.
        if (socketRoutePaths.has(url.pathname) && request.method === "GET" && isWebSocketUpgrade(request)) {
            return (await deploymentPause.refusal(request)) ?? handleWebSocketUpgrade(request, env, url);
        }

        // Auth providers register routes as `"METHOD path"` (e.g. `"GET /auth/signin"`).
        // We also accept legacy pathname-only keys for ad-hoc handlers. Guard the
        // whole lookup behind `customRoutes` (resolved once at construction) so the
        // common composed-worker path (no custom routes) skips the `"METHOD path"`
        // string allocation and the two object reads on every request.
        const route = explicitRouteFor(request, url);

        if (route) {
            return route(request, env, context);
        }

        // The WfP fan-out entrypoints need the execution `context`, which the
        // table-shaped routes below don't receive — dispatch them here while
        // `context` is in scope.
        const fanoutRoute = tenantFanoutRoutes[url.pathname];

        if (fanoutRoute) {
            return fanoutRoute(request, env, context);
        }

        // Internal `/_lunora/*` endpoints, keyed by pathname. Each entry adapts
        // to the shared `(request, env, url) => Promise<Response>` shape so the
        // dispatch stays a single table lookup rather than a long if-chain.
        const internalRoute = internalRoutes[url.pathname];

        if (internalRoute) {
            await applyAdminGate(request, url.pathname);

            const isFunctionCall = FUNCTION_CALL_PATHS.has(url.pathname) || Object.hasOwn(restRoutes, url.pathname);

            return (isFunctionCall ? await deploymentPause.refusal(request) : undefined) ?? internalRoute(request, env, url, context);
        }

        // Voice sessions live under a DYNAMIC prefix (`/_lunora/voice/<agent>`), so
        // they can't ride the exact-path `internalRoutes` table. Only reachable when
        // the app wired `voiceAgents` (a voice-enabled agent) — otherwise it falls
        // through to the 404 below.
        if (options.voiceAgents !== undefined && url.pathname.startsWith(VOICE_PATH_PREFIX)) {
            return (await deploymentPause.refusal(request)) ?? handleVoiceUpgrade(request, env, url);
        }

        // The reserved prefix is reserved even where nothing matched. The internal
        // table is keyed on the EXACT pathname, so `/_lunora/rpc/` and
        // `/_lunora/%61dmin/functions` both miss it — and without this they fell
        // through to the app's own router, which is how a framework path becomes an
        // app path by adding a slash. A miss here is a 404, never the app.
        if (url.pathname.startsWith(RESERVED_PATH_PREFIX)) {
            return new Response("Not found", { status: 404 });
        }

        // HTTP actions are the lowest-priority app matcher: explicit routes and the
        // internal `/_lunora/*` endpoints above always win. Once the request
        // reaches the router, hono owns routing.
        // A single-page app's shell is read first for a page load, so the router may skip the app's middleware only
        // for a path the binding answers with the shell, never for a real file the middleware guards.
        const shell = options.spaAssets === undefined || !options.httpRouter ? undefined : await serveSpaShell(options.spaAssets, request);
        const { response: httpRouteResponse, unrouted } = await dispatchHttpRoute(request, env, context, shell !== undefined);

        if (httpRouteResponse && httpRouteResponse.status !== 404) {
            await shell?.body?.cancel();

            return httpRouteResponse;
        }

        return answerRouterMiss(request, httpRouteResponse, unrouted, shell);
    };

    return {
        async fetch(request, env, context) {
            if (options.passThroughOnException) {
                context.passThroughOnException?.();
            }

            // Resolve env-driven security knobs before the preflight/CSRF guards
            // below read `resolvedSecurity`, so opt-outs and env CORS apply from
            // the first request per isolate (not just the second onward).
            ensureSecurityResolved(env);

            // Pick up `env.LUNORA_ADMIN_TOKEN` for the admin gates (see top of
            // createWorker), so the Studio's admin calls authenticate when the
            // token lives only in env (the composed-worker default).
            captureEnvDerivedConfig(env);

            // CORS preflight is answered up front for allowlisted origins; its
            // own response already carries the `Access-Control-Allow-*` headers,
            // so it skips the security-header decoration below.
            const preflight = handleCorsPreflight(request, resolvedSecurity);

            if (preflight) {
                return preflight;
            }

            // CSRF/origin guard: reject unsafe cross-origin cookie requests
            // before any handler (and thus any state change) runs.
            const blocked = enforceOrigin(request, resolvedSecurity);

            if (blocked) {
                logRefusal({ code: "FORBIDDEN_ORIGIN", method: request.method, path: new URL(request.url).pathname, transport: "csrf" });

                return decorateResponse(blocked, request, resolvedSecurity);
            }

            try {
                const response = await handle(request, env, context);

                return decorateResponse(servedAssets.has(response) ? asStaticAsset(response) : response, request, resolvedSecurity);
            } catch (error: unknown) {
                // Admin-bearer, scheduler-signature and every other `403` the runtime raises come from
                // many handlers; the ones that have a shard or table to name are logged where they are
                // thrown, the rest here, once, where the error becomes a response.
                if (isRefusal(error)) {
                    logRefusal({ code: error.code, method: request.method, path: new URL(request.url).pathname, transport: "http" }, error);
                }

                return decorateResponse(toErrorResponse(error), request, resolvedSecurity);
            } finally {
                // Invocation boundary: ship whatever the (batching) sink buffered
                // during this request. Registered through `waitUntil` so the export
                // outlives the response instead of racing isolate teardown.
                flushSink(options.observability, sinkContextFor(context));
            }
        },
        async queue(batch, env, context) {
            // Paused: the consumer holds each message back instead of running it
            // (`holdSeconds`), re-enqueued with a fresh budget so no pause length can
            // dead-letter work that never ran.
            const pause = await deploymentPause.read();

            // Forward to the codegen-built push-consumer handler (which routes by
            // `batch.queue` via `@lunora/queue`). A no-op when the app declares no
            // push queues, so re-exporting `queue` unconditionally is harmless.
            //
            // Named after the queue so a collector groups consumer invocations per
            // queue rather than lumping every batch under one span name.
            await instrumentTrigger(`queue:${queueNameOf(batch)}`, context, async (traceparent) => {
                // The consumer's publish is `"trusted"`: no caller is checked against the `shardKey` it names. A `shardKey` taken from a
                // client-supplied message body must be checked by the consumer before it is passed, or any message can publish into any shard.
                const live: QueueLivePublisherLike =
                    options.liveStreams === false
                        ? unsupportedLivePublisher()
                        : {
                              publish: (topic, payload, publishOptions) => publishLiveToShard(QUEUE_LIVE_ORIGIN, topic, payload, publishOptions, "trusted"),
                              revoke: (topic, revokeOptions) => revokeLiveOnShard(QUEUE_LIVE_ORIGIN, topic, revokeOptions, "trusted"),
                          };

                await options.queue?.(
                    batch,
                    env,
                    context,
                    pause.paused ? { holdSeconds: PAUSED_QUEUE_RETRY_SECONDS, traceparent } : { traceparent },
                    live,
                    options.queueFetchImpl,
                );
            });
        },
        async scheduled(controller, env, context) {
            // Named after the cron EXPRESSION, which is the stable identity of a
            // trigger — `scheduledTime` varies per fire and would make every run
            // its own group in a collector.
            await instrumentTrigger(`cron:${controller.cron}`, context, async (traceparent) => {
                await handleScheduled(controller, env, context, traceparent);
            });
        },
        serverQuery,
    };
};

/**
 * Build a Cloudflare Worker entry. Returns an object with `fetch` so it can
 * be re-exported directly as `export default createWorker(...)`.
 */
const createWorker = (options: WorkerOptions): LunoraWorker => buildWorker(options);

/**
 * Compose a meta-framework SSR handler and Lunora into a single Cloudflare
 * Worker (PLAN4 §1, §2.2). Thin sugar over {@link createWorker} — a
 * near-pass-through whose value is naming and a documented, framework-neutral
 * entrypoint, so a template reads cleanly:
 *
 * ```ts
 * import { composeWorker } from "@lunora/runtime";
 *
 * export default composeWorker({
 *   httpRouter: ssrHandler, // TanStack Start / React Router / SolidStart / …
 *   shardDO: env.SHARD,
 *   auth,
 * });
 * ```
 *
 * `httpRouter` is *any* meta-framework SSR handler — structurally an
 * {@link HttpRouterLike} (`{ fetch(request, env?, ctx?) }`). It is the
 * lowest-priority matcher: the worker dispatches auth (`/api/auth/*`), explicit
 * {@link WorkerOptions.routes}, and the reserved realtime endpoints
 * (`/_lunora/rpc`, `/_lunora/ws`, `/_lunora/admin/*`) first, then falls through
 * to `httpRouter.fetch` for everything else. An SSR render that throws is
 * contained at that seam and surfaced as a plain 500 — it can never take down
 * the realtime plane (see `dispatchHttpRoute`). The two flows share one worker
 * but never collide.
 *
 * The signature is identical to {@link createWorker}; pass exactly the same
 * options. Prefer this name in framework templates to make the composition
 * intent explicit.
 */
const composeWorker = (options: WorkerOptions): LunoraWorker => createWorker(options);

/**
 * The three Cloudflare dispatches a module worker can export beside `fetch`,
 * named once because {@link FrameworkHostHandler} and {@link hostTriggers} both
 * have to agree on the exact member list — a copy that drifts is a trigger
 * {@link withFrameworkWorker} silently drops.
 *
 * `Promise<void> | void` because these describe what a framework adapter emits,
 * not what Lunora returns (see {@link LunoraWorker}, whose own entries always
 * hand back a promise).
 */
interface FrameworkTriggers {
    email: (message: unknown, env: unknown, context: ExecutionContextLike) => Promise<void> | void;
    queue: (batch: unknown, env: unknown, context: ExecutionContextLike) => Promise<void> | void;
    scheduled: (controller: ScheduledControllerLike, env: unknown, context: ExecutionContextLike) => Promise<void> | void;
}

/**
 * A meta-framework's emitted Cloudflare handler: either a bare `fetch` function
 * or a `{ fetch }` module object, optionally carrying its own trigger entries.
 * Every class-B adapter output (`@sveltejs/adapter-cloudflare`, Nitro's
 * `cloudflare-module`, `@astrojs/cloudflare`) is structurally one of these.
 *
 * The trigger entries are all three Cloudflare dispatches a module worker can
 * export beside `fetch`, not just `scheduled`: Nitro's `cloudflare-module` preset
 * emits `queue` and `email` too, and a shape that models only `scheduled` lets
 * {@link withFrameworkWorker} drop them with the type checker's blessing.
 */
type FrameworkHostHandler =
    | ((request: Request, env?: unknown, context?: ExecutionContextLike) => Promise<Response> | Response)
    | (HttpRouterLike & Partial<FrameworkTriggers>);

/** Lunora worker options for {@link withFrameworkWorker} — everything except `httpRouter` (supplied from the framework host). */
type FrameworkWorkerOptions = Omit<WorkerOptions, "httpRouter">;

/**
 * Either fixed {@link FrameworkWorkerOptions}, or a factory deriving them from the
 * per-request `env` — for bindings (like `env.SHARD` → `shardDO`) that only exist
 * at request time.
 */
type FrameworkWorkerOptionsInput = ((env: unknown) => FrameworkWorkerOptions) | FrameworkWorkerOptions;

const toHttpRouter = (handler: FrameworkHostHandler): HttpRouterLike => (typeof handler === "function" ? { fetch: handler } : handler);

/**
 * Whether the Lunora options configure any cron surface (so Lunora owns
 * `scheduled` rather than the framework host).
 *
 * EMPTINESS, not presence. Codegen emits `cronJobs: LUNORA_CRONS` unconditionally
 * and `LUNORA_CRONS` is `{}` for a cron-free app, so a presence check (`??` stops
 * at the first non-nullish value) is `true` for every app built through
 * `defineApp().buildFrameworkWorker(host)` — which made the preservation branch
 * below unreachable and dropped the framework host's own `scheduled` in every one
 * of them.
 */
const hasLunoraCrons = (options: FrameworkWorkerOptions): boolean =>
    Boolean(options.backupCron) || Object.keys(options.crons ?? {}).length > 0 || Object.keys(options.cronJobs ?? {}).length > 0;

/**
 * The framework host's own trigger entries, if it is a module object.
 *
 * Bound once outside the per-request build so the factory form reads them off the
 * host rather than off whatever `composeWorker` happened to return. Each entry is
 * checked to actually BE a function: the host is an adapter-emitted `_worker.js`,
 * so the declared type is a description of what those adapters emit, not a
 * guarantee the value satisfies it.
 */
const hostTriggers = (host: FrameworkHostHandler): Partial<FrameworkTriggers> => {
    if (typeof host !== "object") {
        return {};
    }

    return {
        ...(typeof host.email === "function" ? { email: host.email } : {}),
        ...(typeof host.queue === "function" ? { queue: host.queue } : {}),
        ...(typeof host.scheduled === "function" ? { scheduled: host.scheduled } : {}),
    };
};

/**
 * Build a worker once per `env` object and reuse it. Composing one costs more
 * than dispatching a request through it, and a fresh worker starts with every
 * per-isolate cache and memo empty. Workers hands the same `env` to every
 * invocation in an isolate, so the build runs once there; a non-object `env`
 * cannot key the cache and is built per call.
 */
const workerPerEnv = (make: (env: unknown) => LunoraWorker): ((env: unknown) => LunoraWorker) => {
    const built = new WeakMap<object, LunoraWorker>();

    return (env) => {
        if (env === null || typeof env !== "object") {
            return make(env);
        }

        let worker = built.get(env);

        if (worker === undefined) {
            worker = make(env);
            built.set(env, worker);
        }

        return worker;
    };
};

/**
 * Compose a meta-framework's Cloudflare Worker handler with Lunora's realtime
 * plane into one `{ fetch, scheduled }` Worker — the **single, shared** class-B
 * (own-CF-adapter, hook-injection) composer behind `@lunora/astro`'s
 * `withLunora` and codegen's `buildFrameworkWorker` (PLAN4 §3). It wraps
 * the framework handler as {@link composeWorker}'s `httpRouter`, so the reserved
 * realtime endpoints (`/_lunora/rpc`, `/_lunora/ws`, `/_lunora/admin/*`) plus
 * auth/explicit `routes` go to Lunora and **everything else** delegates to the
 * framework. A framework render that throws is contained at the seam and
 * surfaced as a plain 500 — it can never take down the realtime plane.
 *
 * Owns the three behaviors the adapters otherwise each re-implemented (and
 * diverged on): (1) the host may be a bare `fetch` fn or a `{ fetch }` object;
 * (2) options may be a fixed object or an `(env) => options` factory, called once
 * per `env` object so its bindings wire in; (3) **trigger preservation** — a
 * dispatch Lunora does not own goes to the framework host rather than being
 * silently dropped. `scheduled` is Lunora's only when it configures a cron
 * surface; `queue` only when the app declares a push consumer; `email` never.
 *
 * The queue case is the one that loses data rather than work: on workerd a
 * consumer that returns without throwing IMPLICITLY ACKS the batch, so Lunora's
 * own `queue` — which calls `options.queue?.()`, gets `undefined` and returns
 * cleanly — acknowledged and destroyed every message a host consumer was meant to
 * process, with no error anywhere.
 * @param host The framework's emitted Cloudflare handler.
 * @param optionsInput Lunora options minus `httpRouter`, or an `(env) => options` factory.
 */
const withFrameworkWorker = (host: FrameworkHostHandler, optionsInput: FrameworkWorkerOptionsInput): LunoraWorker => {
    const httpRouter = toHttpRouter(host);
    const { email: hostEmail, queue: hostQueue, scheduled: hostScheduled } = hostTriggers(host);

    // `requestEnv` is the env a factory was called with: the worker falls back to it when the options carry none.
    const build = (options: FrameworkWorkerOptions, requestEnv?: unknown): LunoraWorker => {
        const lunora = composeWorker({ ...options, ...(options.env === undefined && requestEnv !== undefined ? { env: requestEnv } : {}), httpRouter });

        // Spread `lunora` so `fetch`/`serverQuery` are kept and only the triggers
        // it does not own are handed back to the host.
        const composed: LunoraWorker = { ...lunora };

        if (hostScheduled !== undefined && !hasLunoraCrons(options)) {
            composed.scheduled = async (controller, env, context): Promise<void> => {
                await hostScheduled(controller, env, context);
            };
        }

        if (hostQueue !== undefined && options.queue === undefined) {
            composed.queue = async (batch, env, context): Promise<void> => {
                await hostQueue(batch, env, context);
            };
        }

        if (hostEmail !== undefined) {
            composed.email = async (message, env, context): Promise<void> => {
                await hostEmail(message, env, context);
            };
        }

        return composed;
    };

    if (typeof optionsInput !== "function") {
        return build(optionsInput);
    }

    const workerFor = workerPerEnv((env) => build(optionsInput(env), env));

    return {
        fetch: (request, env, context) => workerFor(env).fetch(request, env, context),
        queue: (batch, env, context) => workerFor(env).queue?.(batch, env, context) ?? Promise.resolve(),
        scheduled: (controller, env, context) => workerFor(env).scheduled(controller, env, context),
        serverQuery: (request, env, reference, args, options) => workerFor(env).serverQuery(request, env, reference, args, options),
        // `email` is the only trigger declared conditionally, and the asymmetry
        // with `queue` above is deliberate: Lunora always exports a `queue`
        // (`createWorker`'s consumer, a no-op when the app declares no push
        // queues), so that export always resolves to something that can serve a
        // batch. Lunora has no `email` implementation at all, so without a host
        // entry the export would be a module shape wrangler reads as a capability
        // the deployment cannot actually serve.
        ...(hostEmail === undefined
            ? {}
            : {
                  email: (message: unknown, env: unknown, context: ExecutionContextLike) => workerFor(env).email?.(message, env, context) ?? Promise.resolve(),
              }),
    };
};

/**
 * Options for {@link createLunoraHandler}. Either an `(env) => options` factory
 * (full control — for bindings that only exist at request time), or a partial
 * {@link FrameworkWorkerOptions} object whose `shardDO` defaults to the
 * conventional `env.SHARD` binding. Pass nothing for the common case.
 */
type LunoraHandlerOptions = ((env: unknown) => FrameworkWorkerOptions) | Partial<FrameworkWorkerOptions>;

/**
 * Resolve per-request Lunora worker options. A factory is called with the
 * request `env`; a partial object has its `shardDO` defaulted to `env.SHARD` so
 * the common case needs no configuration. Throws a clear error when no shard
 * namespace can be found — a wiring mistake, not a runtime condition to swallow.
 */
const resolveLunoraOptions = (options: LunoraHandlerOptions, env: unknown): FrameworkWorkerOptions => {
    if (typeof options === "function") {
        return options(env);
    }

    const shardDO = options.shardDO ?? (env as { SHARD?: ShardNamespaceLike } | undefined)?.SHARD;

    if (!shardDO) {
        throw new LunoraError(
            "@lunora/runtime: no shard Durable Object namespace found. Bind `SHARD` in wrangler.jsonc, or pass `createLunoraHandler({ shardDO: env.MY_SHARD })`.",
        );
    }

    return { ...options, shardDO };
};

/**
 * Build a framework-neutral request handler for Lunora's realtime plane
 * (`/_lunora/rpc`, `/_lunora/ws`, `/_lunora/admin/*`). This is the **one shared
 * seam** every web-standard framework integration mounts — Hono, Nitro/h3,
 * Elysia, or any WinterCG host running on Cloudflare Workers — so each is a
 * 1–2 line bridge (`(request, env, ctx) => Response`) rather than a bespoke
 * adapter package.
 *
 * Mount it under `/_lunora/*` (or whatever path you reserve) inside your app's
 * router; everything else stays your framework's. The host supplies, per
 * request: a Web `Request`, the Cloudflare `env` (carrying the `SHARD` Durable
 * Object namespace), and — when available — the `ExecutionContext`. The
 * `101 Switching Protocols` WebSocket-upgrade `Response` (with its `webSocket`)
 * is returned verbatim, so the framework streams the socket through unchanged.
 *
 * ```ts
 * // Hono
 * const lunora = createLunoraHandler();
 * app.use("/_lunora/*", (c) => lunora(c.req.raw, c.env, c.executionCtx));
 *
 * // Nitro / h3
 * const lunora = createLunoraHandler();
 * export default defineEventHandler((event) => {
 *   const { ctx, env } = event.context.cloudflare;
 *   return lunora(toWebRequest(event), env, ctx);
 * });
 * ```
 *
 * `shardDO` defaults to `env.SHARD`; pass `options` (or an `(env) => options`
 * factory) to add `auth`, `crons`, a `security` posture, or a custom namespace.
 * The worker is composed on the first request for each `env` object, because the
 * options (and the `SHARD` binding they default from) are only known once `env`
 * arrives, and reused for every later request carrying that `env`.
 * @param options Partial worker options (default `shardDO: env.SHARD`), or an `(env) => options` factory.
 */
const createLunoraHandler = (options: LunoraHandlerOptions = {}): ((request: Request, env: unknown, context?: ExecutionContextLike) => Promise<Response>) => {
    const workerFor = workerPerEnv((env) => buildWorker(resolveLunoraOptions(options, env), env));

    return (request, env, context) => workerFor(env).fetch(request, env, context ?? NOOP_EXECUTION_CONTEXT);
};

/** Re-exported helper so callers can roundtrip envelopes in tests. */
const defineRpcEnvelope = (envelope: RpcEnvelope): RpcEnvelope => envelope;

export { composeWorker, createLunoraHandler, createWorker, defineRpcEnvelope, probeRelayCount, resolveLunoraOptions, withFrameworkWorker };
export { type AiRunBinding } from "../../../shared/ai-chat";
export { type AccessContextLike, type AccessIdentityLike, type ExecutionContextLike, NOOP_EXECUTION_CONTEXT } from "../../../shared/execution-context";
export type { AdminTokenIdentity, AdminTokenSummary, CreatedAdminToken } from "./admin-token-routes";
export type {
    AuthAdmin,
    AuthCapabilities,
    AuthConfigInfo,
    AuthImpersonation,
    AuthPage,
    AuthSession,
    AuthUser,
    AuthUserFieldSpec,
    ListAuthUsersOptions,
} from "./auth-admin-routes";
// `AiRunBinding` names `WorkerOptions.aiChatBinding`. Re-exported LOCALLY rather
// than with `export … from`, which packem inlines into an unexported interface —
// leaving a consumer unable to write the type of the value they must pass.

export type { AuthAuditEntry, AuthAuditReader, AuthAuditWrite, AuthAuditWriter } from "./auth-audit-rpc";
export { GET_AUTH_AUDIT_LOG_OP } from "./auth-audit-rpc";
export type { AuthJurisdictionMove } from "./auth-jurisdiction-move-rpc";
export { COPY_AUTH_TO_JURISDICTION_OP, PURGE_UNPINNED_AUTH_OP } from "./auth-jurisdiction-move-rpc";
export type {
    AdminTableResolver,
    BackupStore,
    CronHandler,
    CronJobDispatch,
    CronJobInfo,
    FrameworkHostHandler,
    FrameworkWorkerOptions,
    FrameworkWorkerOptionsInput,
    FunctionDescriptor,
    FunctionRegistryEntry,
    FunctionRegistryLike,
    GlobalExportFunction as GlobalExportFn,
    GlobalFacetResult,
    GlobalFilterClause,
    GlobalImportFunction as GlobalImportFn,
    GlobalImportStaging,
    GlobalIntrospector,
    GlobalTableInfo,
    GlobalTablePage,
    HttpActionContext,
    HttpActionLike,
    HttpRouterLike,
    LunoraHandlerOptions,
    LunoraWorker,
    NotifySubscriptionDevice,
    NotifySubscriptionStoreLike,
    QueueConsumerHandler,
    QueueForwardBatch,
    QueueForwardHandler,
    QueueForwardMessage,
    QueueForwardResult,
    Route,
    RpcContext,
    RpcEnvelope,
    ScheduledControllerLike,
    ShardCaller,
    ShardingInfo,
    StorageDeleteFunction as StorageDeleteFn,
    StorageDownloadFunction as StorageDownloadFn,
    StorageListFunction as StorageListFn,
    StorageMultipartUploadFunction as StorageMultipartUploadFn,
    StorageObject,
    StorageSignedUrlFunction as StorageSignedUrlFn,
    StorageUploadFunction as StorageUploadFn,
    TriggerTrace,
    VectorIndexSummary,
    VectorIntrospector,
    VectorQueryMatch,
    WorkerOptions,
};

// Identity-resolver layer lives in its own module; re-export the public names
// here so `@lunora/runtime`'s import surface is unchanged.
export type {
    ComposeIdentityResolversErrorMode,
    ComposeIdentityResolversOptions,
    IdentityContractLike,
    IdentityResolver,
    IdentityValidation,
    ResolvedIdentity,
} from "./identity-resolvers";
export { composeIdentityResolvers, routeIdentityResolvers } from "./identity-resolvers";
export type { KvIntrospector, KvKeyEntry, KvKeyListResult, KvNamespaceSummary, KvValueResult } from "./kv-admin-routes";
export type { BackupManifest } from "./scheduled-backup";
