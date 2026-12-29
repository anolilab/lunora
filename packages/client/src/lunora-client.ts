import { LunoraError, OFFLINE_NOT_QUEUED_HINT } from "@lunora/errors";
import { decodeWire, encodeWire, stableWireKey } from "@lunora/wire";

import { MAX_BATCH_ENTRIES } from "../../../shared/batch-wire";
import { evictOldestEntry } from "../../../shared/evict-oldest";
import { encodeExpectedSubjectHeader, EXPECT_SUBJECT_HEADER } from "../../../shared/identity-header";
import { LIVE_RETENTION_SSE_ONLY_CODE, LIVE_REVOKED_CODE } from "../../../shared/live-stream";
import { PAGE_DELTA_CAPABILITY } from "../../../shared/page-result";
import { REFRESH_BATCH_CAPABILITY } from "../../../shared/refresh-batch";
import { onSessionChanged, sessionSourceDeclared } from "../../../shared/session-change";
import { CLAIMS_FINGERPRINT_PATH, IDENTITY_CHANGED_CLOSE_REASON, IDENTITY_STALE_CLOSE_CODE, SOCKET_REAUTH_PATH } from "../../../shared/socket-reauth";
import { randomId } from "../../../shared/uuid";
import { encodeBearerProtocol, LUNORA_WS_PROTOCOL } from "../../../shared/ws-bearer-protocol";
import type { AdminHost } from "./admin/host";
import { decodeRecordArgs } from "./admin/scheduler";
import createInMemoryBookmarkStorage from "./bookmark";
import type { BatchSlot } from "./call-wire";
import { demuxBatchResults, encodeCallArgs, isEncodable, replayExpectation } from "./call-wire";
import { DEFAULT_AUTH_BASE_PATH, GET_SESSION_PATH, RPC_BATCH_PATH, RPC_PATH, SCHEDULED_WS_PATH, WS_PATH } from "./client-paths";
import type { ClientQueryRef } from "./client-query-store";
import { ClientQueryStore } from "./client-query-store";
import {
    DEFAULT_CONNECT_TIMEOUT_MS,
    DEFAULT_HEARTBEAT_INTERVAL_MS,
    DEFAULT_POLLING_FALLBACK_AFTER_FAILED_ATTEMPTS,
    DEFAULT_POLLING_FALLBACK_INTERVAL_MS,
    DEFAULT_PRELOAD_KEEP_WARM_MS,
    DEFAULT_RPC_TIMEOUT_MS,
    IDLE_SHARD_CLOSE_MS,
    MAX_AMBIGUOUS_SEND_ATTEMPTS,
    MAX_PENDING_STREAMS,
    MAX_WATERMARK_IDENTITIES,
    QUERY_CACHE_DEBOUNCE_MS,
    RESUBSCRIBE_ACK_TIMEOUT_MS,
    RESUBSCRIBE_CONCURRENCY,
    SOCKET_STABLE_MS,
} from "./client-tuning";
import { deriveWsUrl, joinUrl, parseSocketUrl, serializeSocketUrl, withQuery } from "./client-urls";
import type { ConnectionStatus, ManagedSocketState, ShardConnection, WSState } from "./connection-state";
import {
    AGGREGATE_STATUS_ORDER,
    connectionKey,
    connectionStatusOf,
    decodeServerFrame,
    flushPendingStreams,
    isLiveStatus,
    sameShardStatuses,
    sendOn,
} from "./connection-state";
import { TabCoordinator } from "./cross-tab";
import { resolveDataPayload, UNMERGEABLE_DELTA } from "./delta-merge";
import { isAuthReplayFailure, TransportError } from "./errors";
import { FrameRetries, isUsableHint } from "./frame-retries";
import { httpStream, pumpSseBody } from "./http-stream";
import Listeners from "./listeners";
import type { OptimisticUpdate } from "./local-store";
import { createLocalStore } from "./local-store";
import type { ManagedSocketOptions } from "./managed-socket";
import { openManagedSocket, stopHeartbeat } from "./managed-socket";
import onNetworkWake from "./network-wake";
import type { QueuedMutation } from "./offline-queue";
import { nextId, OfflineQueue } from "./offline-queue";
import type { OptimisticLayerHandle } from "./optimistic-layers";
import {
    acknowledgementMark,
    applyOptimisticLayer,
    dropAcknowledgedLayers,
    dropConfirmedLayers,
    notifyProvenance,
    refoldSubscription,
    rollbackOptimistic,
    withDeferredNotifications,
} from "./optimistic-layers";
import OutboxDeclinedError from "./outbox-declined-error";
import isStaleVersion from "./persisted-version";
import { resolvePersistenceAdapter } from "./persistence";
import { createPollingFallback, withinPollTimeout } from "./polling-fallback";
import { queryCacheKey, resolveQueryCacheAdapter } from "./query-cache";
import { attachProvenance, cachedProvenance, LOADING, provenanceOf } from "./query-provenance";
import { createReconnect } from "./reconnect";
import { assertEncryptionSupported } from "./record-cipher";
import type { RpcEnvelopeBody } from "./replay";
import {
    defaultReplayRetryDelayMs,
    indexReplaySlots,
    isTransientReplayFailure,
    isUndecodableResult,
    MAX_BATCH_BODY_BYTES,
    replayRetryDelayMs,
    replaySlotVerdict,
    undecodableResultError,
    unparseableResponseError,
    unreadableSlotError,
    utf8ByteLength,
} from "./replay";
import { abortReason, raceAbort, withinRpcDeadline } from "./rpc-deadline";
import sealQueryCache from "./sealed-query-cache";
import type { PokeBuffer, ShapeCallback, ShapeSubscriptionState } from "./shape-state";
import { commitPokeSlice, emitShapeRows, failUndecodableShapes, PokeAssembler } from "./shape-state";
import { isOrdered, ShardOrderStreams } from "./shard-order-streams";
import createSnapshotPrecondition from "./snapshot-precondition";
import { registerSnapshotSource, snapshotSourceOf } from "./snapshot-precondition-source";
import type { StreamHandle, StreamIterable } from "./stream";
import { createStream } from "./stream";
import type { SubscriptionAnswerCallback, SubscriptionCallback, SubscriptionErrorCallback, SubscriptionState, SyncWatermark } from "./subscription";
import {
    failSubscription,
    fanSubscriptionError,
    owesValue,
    releaseSubscribeFrame,
    replaySubscriptionRefusal,
    setSubscriptionAck,
    settleOwedValue,
    SubscriptionRegistry,
    wrapSubscriber,
} from "./subscription";
import { attachAnswer, awaitAnswer, beginAnswer } from "./subscription-answer";
import {
    advanceWatermark,
    commitDataFrame,
    fanCheckpoints,
    isNonFinalRunFrame,
    isStaleDataFrame,
    missedValue,
    redeliverHeldValue,
    replayableValue,
    settledOwesValue,
    withdrawBase,
} from "./subscription-frames";
import type { LeaderMirror, TabLeadershipHost } from "./tab-leadership";
import {
    onBecomeLeader,
    onFollowerClaimsRetired,
    onFollowerSubscriptionData,
    onFollowerSubscriptionError,
    onFollowerSubscriptionSettled,
    onLeaderClaimAnswered,
    onLeaderStatus,
    onStopBeingLeader,
} from "./tab-leadership";
import type {
    ArgsOf,
    BookmarkStorage,
    CachedQuery,
    ClientMessage,
    FunctionReference,
    HttpStreamArgsOf,
    HttpStreamChunkOf,
    HttpStreamRef,
    LiveSocketSubscribeError,
    LocalReplicaOptions,
    LocalReplicaPort,
    LunoraClientOptions,
    OnlineOnlyOption,
    OutboxSink,
    PersistenceAdapter,
    PersistenceEncryption,
    QueryCacheAdapter,
    QueryProvenance,
    ReconnectOptions,
    ReturnOf,
    RoomRef,
    ScheduleRecord,
    SchedulerInstanceOptions,
    ServerDataMessage,
    ServerErrorMessage,
    ServerIdentityMessage,
    ServerLiveMessage,
    ServerLiveRevokedMessage,
    ServerMessage,
    ServerPokeEndMessage,
    ServerResumeMessage,
    ServerSettledMessage,
    ServerWhisperMessage,
    Unsubscribe,
    User,
    WsTokenProvider,
} from "./types";
import { onSameSocket, WarmQueries, warmQueryCap, warmWindow } from "./warm-queries";
import type { ErrorFrame } from "./wire-errors";
import {
    buildStreamError,
    buildSubscriptionError,
    errorEnvelopeOf,
    parseErrorFrame,
    reconstructError,
    reconstructErrorWithRetryAfter,
    withResponseHeaders,
} from "./wire-errors";

/**
 * Whether an identity change leaves a session behind that must be retired: a
 * previous identity, or a cookie session the server had answered "nobody" for
 * that a user is now signing in on (see `LunoraClient.setAuthToken`).
 */
const leavesSessionBehind = (previousIdentity: string | null, wasKnownNobody: boolean, token: string | null): boolean =>
    previousIdentity !== null || (wasKnownNobody && token === null);

/** One shard's socket + watermark state in a {@link LunoraClient.debug} snapshot. */
interface ClientDebugShard {
    /**
     * Highest custom-mutator watermark the server has echoed for this client on this
     * shard. A write whose `clientSeq` is above this has been sent but not confirmed
     * — the first thing to check when an optimistic overlay won't clear.
     */
    confirmedMutationWatermark: number;
    /** Whether a `WebSocket` object currently exists (distinct from it being open). */
    hasSocket: boolean;
    /** `undefined` for the default (unsharded) connection. */
    shardKey: string | undefined;

    /** Whether this shard's socket has ever completed a handshake — gates offline queueing. */
    wasEverConnected: boolean;
    wsState: WSState;
}

/** One live query or shape subscription in a {@link LunoraClient.debug} snapshot. */
interface ClientDebugSubscription {
    /** Whether the server has acknowledged the subscription on the current socket. */
    acked: boolean;
    /** `namespace:fn` for a query, `shape:<name>` for a replication shape. */
    functionPath: string;
    id: string;
    kind: "query" | "shape";
    /** Highest custom-mutator watermark echoed on THIS subscription (absent until a `settled`/poke frame arrives). */
    lastMutationId?: number;
    /** Per-call optimistic layers still folded onto this subscription's value — a non-zero count with no pending write is a leak. */
    pendingOptimisticLayers: number;
    /** Replicated rowset size (shapes only). */
    rowCount?: number;
    /** The `__cdc_log` cursor the current value reflects. */
    serverCursor?: number;
    shardKey: string | undefined;
    /** How many callers share this subscription (subscriptions are deduped by `(fn, args, shard)`). */
    subscriberCount: number;
}

/**
 * Everything the sync engine believes at one instant — see
 * {@link LunoraClient.debug} for why this exists.
 */
interface ClientDebugSnapshot {
    /** The watermark key the server's custom-mutator protocol advances per `clientSeq`. */
    clientId: string;
    closed: boolean;
    connectionStatus: ConnectionStatus;
    /** Writes waiting in the built-in offline queue (not the `@lunora/db` outbox). */
    pendingWrites: number;
    shards: ClientDebugShard[];
    subscriptions: ClientDebugSubscription[];
}

/**
 * Whether the client is actually caught up, which `connectionStatus()` alone cannot
 * say: it reads `"connected"` as soon as any socket is open, though a subscription
 * on it may not have been acknowledged yet (it has no data) and writes may still be
 * waiting in the offline queue. See {@link LunoraClient.syncStatus}.
 */
interface SyncStatus {
    /** The aggregate socket status, as {@link LunoraClient.connectionStatus} reports it. */
    connection: ConnectionStatus;
    /** Live queries and shapes the server has not answered yet on the current connection. */
    pendingSubscriptions: number;
    /** Writes queued or being replayed from the built-in offline queue (not the `@lunora/db` outbox). */
    pendingWrites: number;
    /** `true` only on a live connection with every subscription answered and no write queued. */
    synced: boolean;
}

/** How many hydrate drops are held for a listener that has not attached yet: a persisted store can hold far more writes than anyone lists. */
const MAX_HELD_SETTLED = 100;

/** One stream the client has started and not seen end. */
interface StreamRecord {
    durable: boolean;
    generation: number | undefined;
    handle: StreamHandle;
    lastSeq: number;
    message: ClientMessage;
    shardKey: string | undefined;
}

/** The key a pending re-send of a refused `connect` is tracked under: no subscription or stream id can spell it. */
const connectRetryKey = (shardKey: string | undefined): string => `connect:${connectionKey(shardKey)}`;

/**
 * Terminal verdict for a mutation that passed through the offline queue,
 * delivered to {@link LunoraClient.onMutationSettled}.
 *
 * Unlike the Promise returned by {@link LunoraClient.mutation} — which only the
 * original caller can await, and which no longer exists after a reload — this
 * fires for *every* queued write the server (or the queue) reaches a verdict on,
 * including writes restored from durable storage in a later session. It is the
 * channel a UI uses to tell the user "your queued change couldn't be saved"
 * instead of silently dropping a rolled-back optimistic row.
 *
 * `status: "rejected"` carries the failure `code` (e.g. `CONFLICT`,
 * `OFFLINE_QUEUE_OVERFLOW`, `OFFLINE_IDENTITY_CHANGED`, `OFFLINE_VERSION_STALE`, `OFFLINE_DECRYPT_FAILED`) and
 * the `error`. A write dropped as `OFFLINE_DECRYPT_FAILED` has an empty `functionPath` and `args`: they were
 * inside the ciphertext that would not open (a plaintext leftover from before encryption keeps its own).
 * `hadAwaiter` is `false` for a write whose original `mutation()` Promise is
 * gone (a hydrated/post-reload replay or an eviction), so a listener can tell
 * "the caller already saw this" apart from "nothing else will report this".
 */
interface MutationSettledEvent {
    /** The write's args, so a listener can describe or re-offer the change. */
    readonly args: Record<string, unknown>;

    /**
     * Server/queue error code on `rejected` (e.g. `CONFLICT`), when present —
     * or `WIRE_DECODE_FAILED` on a `committed` write whose result could not be
     * decoded.
     */
    readonly code?: string;
    /** The rejection error on `status: "rejected"`, or the decode error of a `committed` write whose result could not be read. */
    readonly error?: unknown;
    /** The `<file>:<function>` reference of the mutation. */
    readonly functionPath: string;
    /** Whether a live caller was still awaiting this write's `mutation()` Promise. */
    readonly hadAwaiter: boolean;
    /** The write's stable id (idempotency key / queue id). */
    readonly id: string;
    /** Shard the write targeted, if any. */
    readonly shardKey?: string;
    /** Terminal outcome. */
    readonly status: "committed" | "rejected";
}

/**
 * Per-call options for {@link LunoraClient.action} — just `shardKey`, since an
 * action is not a write and carries none of the optimistic machinery. Exported
 * (at the end of this file) for the same reason {@link MutationCallOptions} is:
 * so the framework adapters (`@lunora/react`, `/solid`, `/svelte`, `/vue`,
 * `/angular`) type their `call(args, options?)` against one canonical
 * definition. Add an option here and every adapter forwards it; re-declare it
 * per adapter and they silently cannot.
 */
interface ActionCallOptions {
    /** Route the call to a specific shard. */
    shardKey?: string;

    /**
     * Abort the call. The request is cancelled and the promise rejects with the
     * signal's reason (an `AbortError` by default). The server may already have
     * started — or finished — the action, which is not transactional, so an abort
     * releases the caller; it does not undo the work.
     */
    signal?: AbortSignal;
}

/**
 * True when `function_` is a reference to a function with a `v.sensitive`
 * argument: the generated `api` types it `& { readonly sensitive: true }` and emits
 * the same flag at runtime.
 */
const isSensitiveReference = (function_: FunctionReference): boolean => (function_ as { sensitive?: unknown }).sensitive === true;

/**
 * The options a call really runs under. A sensitive function is always
 * online-only, so its arguments are never queued; an explicit `onlineOnly: false`
 * is refused rather than quietly overridden, because it can only be a mistake.
 */
const forceOnlineOnlyWhenSensitive = <O extends { onlineOnly?: boolean }>(function_: FunctionReference, options: O): O => {
    if (!isSensitiveReference(function_)) {
        return options;
    }

    if (options.onlineOnly === false) {
        throw new LunoraError(
            "BAD_REQUEST",
            `'${function_.__lunoraRef}' takes a sensitive argument and is always online-only; onlineOnly: false is not allowed`,
        );
    }

    return { ...options, onlineOnly: true };
};

/**
 * Per-call options for {@link LunoraClient.mutation} — the optimistic-update
 * machinery plus `shardKey`. Exported (at the end of this file) so the framework
 * adapters (`@lunora/react`, `/solid`, `/svelte`, `/vue`) can type their
 * `mutate(args, options?)` against one canonical definition instead of
 * re-declaring it.
 */
interface MutationCallOptions<TCurrent = unknown, TValue = unknown, TArgs = unknown> {
    /**
     * Override the auto-generated idempotency key (`x-lunora-mutation-id`). Lets a
     * durable outbox replay a committed-but-unacked write under its *original* key
     * so the server dedups it instead of applying it twice. Omit for normal calls —
     * each then gets a fresh key.
     */
    mutationId?: string;

    /**
     * Never queue, persist or replay this write. When the shard's connection is
     * down or reconnecting — the states in which a normal write is queued — the
     * call rejects at once with `OFFLINE_NOT_QUEUED`, and its args never reach the
     * offline queue, the persistence adapter or the outbox. Use it for a write whose
     * arguments must not sit on disk: a credential a person typed in, a one-time
     * token. A function with a `v.sensitive` argument is always online-only, whatever
     * this option says: the client forces it on, and `false` is refused.
     *
     * Ordering: an online-only call neither waits for a queue flush nor queues
     * behind writes already queued for its shard. When it is sent it can overtake
     * them, so it may land on the server before an older queued write to the same
     * document. Optimistic layers are in-memory and are not applied to a refused call.
     *
     * Omit for normal calls, which queue as usual.
     */
    onlineOnly?: boolean;

    /**
     * Single-query shortcut: the transform is layered onto the subscription
     * registered under **this write's own** `(functionPath, args, shardKey)`, and
     * nothing else. A client cannot know which queries a write affects, so the
     * targeting rule is "same reference, same args" — which makes this the
     * shorthand for a query and a mutation that share a path (a counter, a
     * document by id), and a silent no-op for anything else.
     *
     * **The general case — a `messages:send` mutation patching a `messages:list`
     * query — is {@link MutationCallOptions.optimisticUpdate}**, whose store names
     * its targets. Reach for that whenever the mutation and the query are
     * different functions, which is nearly always.
     *
     * The transform must be pure: it re-runs on every server frame while the write
     * is pending, so derive from `current` rather than closing over a value.
     */
    optimistic?: (current: TCurrent | undefined) => TValue;

    /**
     * Convex-parity multi-query optimistic update. Receives an
     * `OptimisticLocalStore` over the live subscription cache plus the
     * mutation's args, so one mutation can patch many subscribed queries at
     * once; every write is rolled back atomically if the mutation fails.
     */
    optimisticUpdate?: OptimisticUpdate<TArgs>;

    /**
     * Sync predicate evaluated just before the offline queue replays this
     * write on reconnect. When it returns `false` the mutation is dropped
     * instead of replayed — use it to guard against replaying writes whose
     * assumptions are no longer valid (e.g. the document it referred to was
     * deleted by another client while this tab was offline).
     */
    precondition?: () => boolean;

    /**
     * Pin this call's `.dropStalePatches()` baseline instead of sampling the
     * client's current view — the durable-replay counterpart to
     * {@link MutationCallOptions.mutationId}. See
     * {@link import("./types").OutboxMutation.baselineSeq} for why a replay must
     * hand back the cursor it was composed at.
     *
     * Tri-state, the same shape (and for the same reason) as the `identity` stamp
     * a queued write carries: `undefined` samples the current cursor, `null` pins
     * "composed with no baseline", and a number pins that cursor. A plain
     * `number | undefined` could not express the middle case, so every write
     * queued without a live subscription would have re-derived.
     *
     * Omit for normal calls.
     */
    replayBaseline?: null | number;

    /**
     * The client id a durable replay was queued under, sent in place of this
     * client's own. An anonymous caller's server-side dedup rows are keyed by
     * client id, and a client constructed without a stable `clientId` mints a
     * new one per session: a write that committed before a reload but was never
     * acknowledged would otherwise run again under the new id. The built-in
     * offline queue does the same with the id it persisted beside each write.
     *
     * Omit for normal calls, which send this client's own id.
     */
    replayClientId?: string;

    /**
     * The credential a durable replay was judged under — the one
     * {@link LunoraClient.replayIdentityVerdict} returns with a `"match"`. The
     * request is sent with exactly the bearer that verdict was judged against,
     * never the live one: a `setAuthToken` landing between the verdict and the
     * send would otherwise put a write judged as one user's on the next user's
     * bearer, and a bearer request carries no subject for the worker to refuse it
     * on. Under a cookie session the request also names the user the write was
     * queued by, and the worker refuses it with `IDENTITY_MISMATCH` when the
     * cookie now belongs to someone else — the check the client cannot make,
     * because it cannot see the cookie.
     *
     * Single use, and only valid on the client that issued it. A replay refused
     * for its credential (`UNAUTHENTICATED` / `TOKEN_EXPIRED`) fires {@link LunoraClient.onTokenExpired} once per credential, and only
     * while that credential is still the current one. Omit for normal calls,
     * which always send the live token.
     */
    replayCredential?: ReplayCredential;
    shardKey?: string;

    /**
     * Stop waiting for the mutation. The promise rejects with the signal's reason
     * (an `AbortError` by default), and nothing is sent when the signal is already
     * aborted. A write already on the wire or in the offline queue is NOT
     * retracted: it still commits or replays on its own, and its optimistic patch
     * is settled by that outcome — an abort releases the caller, not the write.
     */
    signal?: AbortSignal;
}

/**
 * Namespace of {@link LunoraClient.writeIdentityStamp}'s provisional stamp,
 * distinct from a token hash (`<len>:<hash>`) and a subject (`subj:<id>`).
 */
const PROVISIONAL_STAMP_PREFIX = "prov:";

declare const replayCredentialBrand: unique symbol;

/**
 * Opaque proof that a durable write was judged replayable, bound to the
 * credential it was judged under. Issued only by
 * {@link LunoraClient.replayIdentityVerdict}; pass it to
 * {@link MutationCallOptions.replayCredential}.
 */
interface ReplayCredential {
    readonly [replayCredentialBrand]: true;
}

/** {@link LunoraClient.replayIdentityVerdict}'s answer: a `"match"` carries the credential the replay must be sent with. */
type ReplayIdentityVerdict = { credential: ReplayCredential; verdict: "match" } | { verdict: "mismatch" } | { verdict: "unknown" };

/**
 * Capability tokens this client announces on its `connect` frame — wire
 * behaviours it can handle that an older client cannot.
 *
 * `PAGE_DELTA_CAPABILITY` says `applyDelta` can merge a row delta into the
 * `page` of a `.paginate()` result, so the server may answer a paginated live
 * query with row deltas instead of re-sending the whole page on every write.
 *
 * Strictly additive: a server that does not recognise a token ignores it and
 * keeps sending what it always did. `REFRESH_BATCH_CAPABILITY` says the client
 * holds a `batchStart` … `batchEnd` bracket and applies it as one update.
 *
 * The tokens come from `shared/` rather than
 * being retyped here, so a mismatch with the server's gate is impossible.
 */
const CLIENT_CAPABILITIES = [PAGE_DELTA_CAPABILITY, REFRESH_BATCH_CAPABILITY] as const;

/**
 * Whether a frame arriving inside a `batchStart` bracket waits for its `batchEnd`:
 * every frame that moves a subscription's value or position. The rest (pokes, rooms,
 * streams, identity) is not part of a refresh and is handled as it lands. An `error`
 * without an id is the socket's own (`TOKEN_EXPIRED` before a close), never held.
 */
const isHeldInBatch = (message: ServerMessage): boolean =>
    message.type === "data" ||
    message.type === "delta" ||
    message.type === "settled" ||
    message.type === "resume" ||
    (message.type === "error" && typeof message.id === "string");

/** Room sends held before the socket opens; past this a `send` is refused rather than queued without bound. */
const ROOM_PENDING_LIMIT = 100;

/** Longest a live-grant control POST may take, headers and body. Past it the POST is aborted so the chain behind it moves on. */
const LIVE_CONTROL_TIMEOUT_MS = 10_000;

/** Retries of a failed claims request while frames wait on it, and the first delay; each doubles the last. */
const OWN_CLAIMS_MAX_RETRIES = 5;
const OWN_CLAIMS_RETRY_BASE_MS = 500;

/**
 * Delay before re-asking a declared-session probe that failed on a live connection: the
 * first, doubling up to the cap. Capped rather than counted — early writes wait on the
 * answer, so the client keeps asking until the endpoint recovers.
 */
const DECLARED_SESSION_RETRY_BASE_MS = 1000;
const DECLARED_SESSION_RETRY_MAX_MS = 30_000;

/** The wait before the `failures + 1`th re-ask of a session probe (or the re-send held for one): doubling, capped. */
const sessionProbeBackoffMs = (failures: number): number => Math.min(DECLARED_SESSION_RETRY_BASE_MS * 2 ** failures, DECLARED_SESSION_RETRY_MAX_MS);

/**
 * How long a `/get-session` probe may take, request and body together. Every identity
 * gate holds while one is outstanding, and `fetch` has no deadline of its own: a stalled
 * proxy or a dead keep-alive would otherwise hold early writes and cached reads for the
 * life of the page.
 */
const SESSION_PROBE_TIMEOUT_MS = 10_000;

/** Longest a supplementary socket waits on a ticket provider before it mints again: a provider that never settles must not stall the channel. */
const WS_TICKET_MINT_TIMEOUT_MS = 10_000;

/**
 * Resolve a ticket provider, or reject once `ms` passes. A timed-out provider is abandoned, not cancelled: its result is dropped by the caller.
 */
const mintWithin = (provider: WsTokenProvider, ms: number): Promise<string | undefined> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
            reject(new Error("ws ticket mint timed out"));
        }, ms);
    });

    // An async call runs the provider synchronously and turns a synchronous throw into a rejection.
    const minting = (async (): Promise<string | undefined> => provider())();

    return Promise.race([minting, deadline]).finally(() => {
        clearTimeout(timer);
    });
};

/** One `whisperSubscribe` call's callbacks. */
interface WhisperRegistration {
    handler: (data: unknown, from?: string) => void;
    onError: SubscriptionErrorCallback | undefined;
}

/**
 * A whisper topic's join on one socket. The shard acknowledges each `whisper_subscribe` once, and a
 * leave does not change the count: `pending` is the number of joins sent for the topic whose ack is
 * still outstanding, and `joined` is set once it reaches zero. `waiters` run when the topic is
 * joined, or on timeout.
 */
interface WhisperJoin {
    joined: boolean;
    pending: number;

    /**
     * The shard's refusal of this topic, for listeners that join after it: they send no join of their own. It holds
     * only while `socket`, the socket it came on, is still the connection's.
     */
    refusal: undefined | { frame: ErrorFrame; socket: WebSocket };
    waiters: WhisperWaiter[];
}

/** A grant waiting on a join: `run` once the topic is joined, or when `timer` fires first. */
interface WhisperWaiter {
    run: () => void;
    timer: ReturnType<typeof setTimeout> | undefined;
}

/** The two WebSocket credentials a shard socket opens under: the session (`connect` frame) and the URL ticket. */
interface ShardSocketCredentials {
    session: string | undefined;
    ticket: string | undefined;
}

/** A WebSocket credential as configured: a static value, a provider, or unset. */
type WsCredentialSource = string | undefined | WsTokenProvider;

/** The re-auth route for a shard (`shard=` kept even when empty, as on the upgrade URL), with the admin ticket in `token=` as the upgrade carries it. */
const reauthPath = (shardKey: string | undefined, ticket: string | undefined): string => {
    const query = [shardKey === undefined ? "" : `shard=${encodeURIComponent(shardKey)}`, ticket === undefined ? "" : `token=${encodeURIComponent(ticket)}`]
        .filter(Boolean)
        .join("&");

    return query === "" ? SOCKET_REAUTH_PATH : `${SOCKET_REAUTH_PATH}?${query}`;
};

/** Resolve a static credential or a {@link WsTokenProvider}; a provider is called fresh on every connect. */
const resolveWsCredential = async (credential: WsCredentialSource): Promise<string | undefined> =>
    typeof credential === "function" ? await credential() : credential;

/** The `code` and `message` a control refusal's JSON body carries, or nothing when it is not one the shard writes. */
const controlRefusalOf = (text: string): { code?: string; message?: string } => {
    try {
        const { error } = JSON.parse(text) as { error?: { code?: unknown; message?: unknown } };

        return {
            ...(typeof error?.code === "string" ? { code: error.code } : {}),
            ...(typeof error?.message === "string" ? { message: error.message } : {}),
        };
    } catch {
        return {};
    }
};

/** Decode one stream chunk for its consumer. One that does not decode fails the stream: skipping it would hide the gap. */
const pushStreamChunk = (handle: StreamHandle, data: unknown): void => {
    let chunk: unknown;

    try {
        chunk = decodeWire(data);
    } catch (error) {
        handle.fail(
            new LunoraError("WIRE_DECODE_FAILED", `could not decode a stream chunk — ${error instanceof Error ? error.message : String(error)}`, {
                cause: error,
            }),
        );

        return;
    }

    handle.push(chunk);
};

/**
 * One control POST (a live grant, a socket re-auth), bounded by {@link LIVE_CONTROL_TIMEOUT_MS}.
 * The clock starts when the POST is sent, not when it was queued, and covers the body read too: a
 * stalled response must not hold the chain behind it, nor keep a re-auth from falling back.
 */
const sendControl = async (fetchImpl: typeof fetch, url: string, body: string, headers: Record<string, string>): Promise<{ status: number; text: string }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
        controller.abort();
    }, LIVE_CONTROL_TIMEOUT_MS);

    try {
        const response = await fetchImpl(url, { body, credentials: "include", headers, method: "POST", signal: controller.signal });

        return { status: response.status, text: await response.text() };
    } finally {
        clearTimeout(timer);
    }
};

/**
 * The refusal of an `onlineOnly` mutation whose connection is not live. `cause`
 * is set when the request was attempted and failed on the wire.
 */
const offlineNotQueuedError = (functionPath: string, cause?: unknown): LunoraError =>
    new LunoraError("OFFLINE_NOT_QUEUED", `'${functionPath}' is online-only and the connection is not live, so it was not queued`, {
        cause,
        hint: OFFLINE_NOT_QUEUED_HINT,
    });

/**
 * A durable replay refused because the connection is down. Deliberately code-less,
 * with no HTTP status in its fixed message: the outbox retries an error without a
 * `code` and drops one that has one, or whose message names 400/401/403/422.
 */
const durableReplayNotSentError = (): Error => new Error("LunoraClient: the connection is not live, so the durable replay was not sent; it stays queued");

/**
 * A request that failed on the wire: fetch rejects with a `TypeError`, and the args
 * encode, so the codec did not reject them. Anything else is the server's answer.
 */
const isWireFailure = (error: unknown, args: Record<string, unknown>): boolean => error instanceof TypeError && isEncodable(args);

/**
 * Whether the browser reports the device as offline. Only then is a network failure no verdict on the write: an online device
 * with a closed socket (a CORS or TLS failure, a blocked request, or a follower tab, whose own socket is never open) still counts.
 */
const deviceOffline = (): boolean => (globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine === false;

/**
 * Whether a failed direct send is refused as `OFFLINE_NOT_QUEUED`: a write that would have been queued,
 * or an online-only write whose transport failed while no socket was open. An online-only write is
 * never queued, so a refusal before the first connect is the same refusal.
 */
const refusesAsNotQueued = (onlineOnly: boolean | undefined, networkDown: boolean, wireFailure: boolean, socketOpen: boolean): boolean =>
    networkDown || (onlineOnly === true && wireFailure && !socketOpen);

/**
 * @internal
 */
const RESOLVED_PROMISE = Promise.resolve();

/**
 * Pump a `streamRpc` body to its terminal frame. The pump runs off its own controller, tied here to the caller's
 * signal: one read can carry several frames, so a cancel can land between frames already buffered, and nothing
 * after it may be delivered. An aborted call rejects with the signal's reason rather than resolving.
 */
const pumpStreamRpcBody = async (
    body: ReadableStream<Uint8Array>,
    signal: AbortSignal | undefined,
    onFrame: ((frame: unknown) => void) | undefined,
): Promise<{ failure: Error | undefined; terminal: string | undefined }> => {
    let terminal: string | undefined;
    let failure: Error | undefined;
    const pumpAbort = new AbortController();
    const forwardAbort = (): void => {
        pumpAbort.abort(signal?.reason);
    };

    signal?.addEventListener("abort", forwardAbort, { once: true });

    try {
        // No resume state to track on a one-shot call, so the pump's observers are empty.
        await pumpSseBody(
            body,
            {
                complete: (data: string) => {
                    if (signal?.aborted !== true) {
                        terminal = data;
                    }
                },
                fail: (error: Error) => {
                    failure = error;
                },
                push: (frame: unknown) => {
                    if (signal?.aborted !== true) {
                        onFrame?.(frame);
                    }
                },
            },
            {},
            pumpAbort,
        );
    } finally {
        signal?.removeEventListener("abort", forwardAbort);
    }

    if (signal?.aborted === true) {
        throw signal.reason instanceof Error ? signal.reason : new DOMException("The operation was aborted.", "AbortError");
    }

    return { failure, terminal };
};

/** A failed poll slot's refusal for its subscribers, with the docs link the slot carried. */
const slotRefusal = (error: Extract<BatchSlot, { ok: false }>["error"]): NonNullable<SubscriptionState["refusal"]> => {
    return { code: error.code, ...(typeof error.docsUrl === "string" ? { docsUrl: error.docsUrl } : {}), message: error.message };
};

/**
 * Lunora browser/edge client. Talks RPC over HTTP and real-time deltas over
 * a single multiplexed WebSocket.
 *
 * Reconnect, offline queueing, and optimistic updates are all handled here;
 * see the package README for the wire protocol.
 */

/**
 * `setAuthToken`'s subject rule, checked for a caller the types do not hold to it: the subject is a user id, `null` when signed
 * out, and a token always names its user. A token without one is refused, since an unnamed refresh would start a new ordering
 * counter that the shard cannot match.
 */
const refuseUnnamedToken = (token: unknown, subject: unknown): void => {
    if (typeof subject !== "string" && subject !== undefined && subject !== null) {
        throw new TypeError("LunoraClient: setAuthToken needs the subject, the user id, or null when signed out");
    }

    if (subject === undefined) {
        throw new TypeError("LunoraClient: setAuthToken needs the subject, the user id, or null when signed out");
    }

    if (token !== null && subject === null) {
        throw new TypeError("LunoraClient: a token needs its subject, the user id it belongs to; pass null as the token when signed out");
    }
};

/** The longest delay `setTimeout` holds: a larger one overflows and fires at once, so such an option is read as off. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

/** The durable read cache, sealed when `encryption` is set; an unsupported runtime is refused before the cache is touched. */
const openQueryCache = (
    option: LunoraClientOptions["queryCache"],
    encryption: PersistenceEncryption | undefined,
    onUnreadable: LunoraClientOptions["onQueryCacheUnreadable"],
): QueryCacheAdapter | undefined => {
    if (encryption) {
        assertEncryptionSupported(encryption);
    }

    const durable = resolveQueryCacheAdapter(option);

    return durable && sealQueryCache(durable, encryption, onUnreadable);
};

/** Whether the tab is hidden. `false` where there is no page (SSR, workers, React Native). */
const isPageHidden = (): boolean => (globalThis as { document?: { visibilityState?: string } }).document?.visibilityState === "hidden";

type QueueableSend = Pick<MutationCallOptions, "onlineOnly" | "replayBaseline" | "shardKey"> & { shouldQueueOffline: boolean };

class LunoraClient {
    /** Hard cap on concurrently-buffered pokes — a backstop that reclaims buffers abandoned by a mid-poke disconnect (no `pokeEnd`). Far above any real concurrent-in-flight count. */
    private static readonly MAX_POKE_BUFFERS = 256;

    /**
     * Create a typed {@link ClientQueryRef}. Convenience wrapper around
     * {@link createClientQuery} so you don't need a separate import.
     * @example
     * ```ts
     * const sidebarOpen = LunoraClient.createClientQuery("sidebarOpen", true);
     * ```
     */
    public static createClientQuery<T>(key: string, defaultValue: T): ClientQueryRef<T> {
        return { defaultValue, key };
    }

    /** The `fetch` the app passed in `options.fetch`, never the global default. Live topic streams read it so a streaming-capable fetch reaches them. */
    public readonly configuredFetch: typeof fetch | undefined;

    public readonly url: string;

    public readonly wsUrl: string;
    /** The admin modules reach the client only through this host. The arrows read `this` when called, so spies and overrides installed after construction still take effect. */
    protected readonly adminHost: AdminHost = {
        adminFetch: (...args) => this.adminFetch(...args),
        assertOpen: () => {
            this.assertOpen();
        },
    };
    /** Local reactive store for {@link ClientQueryRef} values — no server round-trip. Private; reach it via `getClientQuery` / `setClientQuery` / `subscribeClientQuery`. */
    private readonly clientQueryStore: ClientQueryStore;

    /** The session credential, sent in the `connect` frame and never in the URL (protocol §6). */
    private wsToken: WsCredentialSource;
    /** The short-lived ticket appended to the upgrade URL as `?token=` (protocol §6). */
    private wsTicket: WsCredentialSource;
    /** Bumped on every `setWsToken` / `setWsTicket` change: a provider request started under an older value is superseded. */
    private wsCredentialGeneration = 0;
    /** The credential generation the server last refused with 4003, so that refusal notifies once. */
    private refusedCredentialGeneration: number | undefined;

    /** Better-auth base path (trailing slash stripped) for the `get-session` lookup. */
    private readonly authBasePath: string;

    private readonly fetchImpl: typeof fetch | undefined;

    private readonly WebSocketImpl: typeof WebSocket | undefined;

    private readonly bookmark: BookmarkStorage;

    private readonly reconnectOptions: ReconnectOptions | undefined;

    /** WS connect timeout (ms); `0` disables it. See {@link LunoraClientOptions.connectTimeoutMs}. */
    private readonly connectTimeoutMs: number;
    /** Keepalive cadence (ms); `0` disables the heartbeat. See {@link LunoraClientOptions.heartbeatIntervalMs}. */
    private readonly heartbeatIntervalMs: number;
    /** Deadline (ms) for one HTTP RPC round trip; `0` disables it. See {@link LunoraClientOptions.rpcTimeoutMs}. */
    private readonly rpcTimeoutMs: number;
    /** The socket-lifecycle inputs, built once after the constructor assigns them (none is reassigned later). */
    private readonly managedSocketOptions: ManagedSocketOptions;

    /** Failed-open run that engages the HTTP polling fallback; `0` disables it. */
    private readonly pollingFallbackAfterFailedAttempts: number;

    /** Polling-fallback cadence (ms); `0` disables it. See {@link LunoraClientOptions.pollingFallback}. */
    private readonly pollingFallbackIntervalMs: number;

    /** This tab's own claims fingerprint, fetched from the worker; `undefined` until known and again after any credential change, `null` once the server is known to announce none. */
    private ownClaimsValue: null | string | undefined;

    /** Frames a follower held for want of `ownClaimsValue`, one per subscription, applied once it is known. */
    private readonly heldLeaderFrames = new Map<string, () => void>();

    private ownClaimsFetch: Promise<unknown> | undefined;

    /** Leader fingerprints this tab already re-verified its own against, so a tab that truly differs asks once, not per frame. */
    private readonly claimsVerifiedAgainst = new Set<string>();

    /** The claims request failed while frames were held: its retry timer and how many have failed in a row. */
    private ownClaimsRetryTimer: ReturnType<typeof setTimeout> | undefined;

    private ownClaimsFailures = 0;

    /** What a reset hid from a follower's subscriptions, put back if the answer shows the same claims. */
    private readonly suspendedFollowerValues = new Map<
        SubscriptionState,
        { base: unknown; claims: string; cursor: number | undefined; epoch: string | undefined }
    >();

    /**
     * The claims fingerprint of the socket whose `data`, `delta`, `resume` or poke frame is being applied, set only
     * for the synchronous span of that handler. A value and its cursor are stamped with it as they are committed.
     */
    private frameClaims: string | undefined;

    /** See {@link LunoraClientOptions.authTokenOnUpgrade}. */
    private readonly authTokenOnUpgrade: boolean;

    private readonly offlineQueue: OfflineQueue;

    /**
     * Durable outbox seam (the `@lunora/db` `createExecutorOutboxSink`). When
     * set, offline writes are delegated here and the built-in {@link OfflineQueue}
     * is bypassed, so a db app has exactly one durable write path.
     */
    private readonly outbox: OutboxSink | undefined;

    /** Stable per-client id stamped onto every `OutboxMutation` (custom-mutator watermark). */
    private readonly clientId: string;

    /**
     * Highest CDC cursor this client has seen a write commit at, per shard key
     * (`""` for the default shard) — the read-your-writes bookmark sent as
     * `x-lunora-min-seq`.
     *
     * In memory only, and deliberately: it exists to keep THIS session's reads
     * behind THIS session's writes. Persisting it across reloads would pin a
     * fresh page to a cursor it has no reason to require and force needless
     * fallbacks to the owner.
     */
    private readonly shardCursors = new Map<string, number>();

    /**
     * The server's own name for the default shard (`defaultShardKey`), learned
     * from the first response that carries it. `undefined` until
     * then, which is why `cursorKeyFor` falls back to a placeholder entry that
     * `learnDefaultShardKey` folds in once the name arrives.
     */
    private defaultShardKey: string | undefined;

    /**
     * The shard the last call that named none reached, once an app was seen to send such calls somewhere other than the
     * default, as one that gives each user a shard does. Undefined while they reach the default. It holds for the session
     * (`epoch`) that saw it: another user's calls may go elsewhere. `varies` says this session saw more than one.
     */
    private rerouted: { epoch: number; shard: string; varies: boolean } | undefined;

    /** Direct mutations sent without a shard name that have not answered yet; a probe waits for them. */
    private readonly omittedSends = new Set<Promise<unknown>>();

    /** The probe that asks for the default's name, while it is out, and the shard it was sent to. */
    private defaultShardProbe: { shard: string } | undefined;

    /** Direct mutations held behind the probe, resumed in the order they were issued once it answers. */
    private readonly heldBehindProbe: { resume: () => Promise<void>; shard: string | undefined }[] = [];

    /**
     * `true` when the constructor's hydration microtask has finished loading the
     * durable read cache (Pillar 2) into `hydratedQueryCache`. Signals that
     * the cache is ready for synchronous `peekHydratedQuery` reads.
     */
    private readyResolved = false;

    /** Resolvers for `whenReady()` — called once hydration completes. */
    private readyResolve: (() => void) | undefined;

    /**
     * Promise that resolves once the durable read cache has been loaded. When
     * `hydrateOnStart` is not set or no query cache is configured, resolves
     * immediately (the constructor creates an already-resolved promise).
     */
    private readonly readyPromise: Promise<void>;

    /**
     * Highest custom-mutator watermark the server has echoed for this client,
     * nested by identity fingerprint (`identityFingerprint() ?? ""`) then shard
     * bucket (`shardKey ?? ""`) — the DO tracks one `__client_watermark` per
     * `(identity, clientId)` pair, not per bucket alone, so a bucket-only key
     * would let a user switch claim the previous identity's sequence and wedge
     * every push on `OUT_OF_ORDER` until a reload (plan 316). A nested map
     * (rather than a single map composite-keyed by a joined string) is what a
     * previous fix here tried and got wrong: an identity fingerprint or a
     * `shardKey` is an arbitrary string, so any string delimiter — even one as
     * exotic as U+FFFD — can appear in one operand and collide with the other
     * (a fingerprint of `a<SEP>x` + bucket `y` joins to the same string as
     * a fingerprint of `a` + bucket `x<SEP>y`), mixing two identities' watermarks.
     * The nested map has no join step, so there is no delimiter to collide.
     * `callMutator` bumps it from every ack; the `@lunora/db` mutator runtime
     * seeds its `clientSeq` generator from it so a reload (which resets the
     * in-memory counter) never reissues a stale sequence the server would
     * silently swallow as a replay.
     */
    private readonly clientWatermarks = new Map<string, Map<string, number>>();

    /** Monotonic per-client mutation counter backing the server `__client_watermark`. */
    private outboxMutationCounter = 0;

    /**
     * This client's direct mutations to each shard and client id, by position in
     * that shard's stream, and the positions it has not heard back on. The server
     * holds a mutation until every earlier position has settled; see `ClientOrder`
     * in `@lunora/do`. The positions still in flight are kept under the identity
     * they were issued under.
     */
    private readonly shardOrder = new ShardOrderStreams();

    /** Bumped each time an identity's optimistic layers are dropped, so a mutation can tell its user was signed out mid-update. */
    private identityRetirements = 0;

    /**
     * Counts the identity changes that retire `retirePreviousIdentity` handles, including a first sign-in on an anonymous
     * session, which leaves `identityRetirements` where it was. A held write issued before a change is refused, not sent.
     */
    private orderEpoch = 0;

    /**
     * Names this client instance's ordering streams. A reload is a new instance and gets a new one, so its counter from 1
     * is not held behind the position the last instance left on the shard's stream.
     */
    private readonly orderIncarnation = randomId();

    private readonly persistence: PersistenceAdapter | undefined;

    /** App/schema version stamped on persisted writes + cached reads; mismatches are purged. */
    private readonly persistenceVersion: string | undefined;

    private readonly encryption: PersistenceEncryption | undefined;

    /** Removes the page-hide flush listeners on close (see `installPageHideFlush`). */
    private releasePageHideFlush: (() => void) | undefined;

    /** Armed while the tab is hidden; fires `parkHiddenSockets`. See `releaseHiddenAfterMs`. */
    private hiddenReleaseTimer: ReturnType<typeof setTimeout> | undefined;

    /** Removes the visibility listener on close (see `installHiddenRelease`). */
    private releaseHiddenListener: (() => void) | undefined;

    /** Removes the `online` / visible listeners on close (see `installWakeListeners`). */
    private releaseWakeListeners: (() => void) | undefined;

    /** `releaseHiddenAfterMs`: how long a tab stays hidden before its sockets are released; `undefined` = never. */
    private readonly releaseHiddenAfterMs: number | undefined;

    /** Releases the multi-tab outbox-leader Web Lock on close (see `hydrateAsOutboxLeader`). */
    private outboxLeaderRelease: (() => void) | undefined;

    /** Durable read cache (Pillar 2); `undefined` when `queryCache` is omitted or `false`. */
    private readonly queryCache: QueryCacheAdapter | undefined;

    /**
     * Counts the clears of the read cache. A load or a write batch begun before a clear belongs to the identity
     * the clear retired, so it is dropped when its epoch no longer matches.
     */
    private queryCacheEpoch = 0;

    /** Durable cache writes and clears, run in order so a clear cannot finish over a later write. */
    private queryCacheChain: Promise<unknown> = Promise.resolve();

    /**
     * Values restored from the `queryCache` at construction, keyed by the
     * read-cache key, awaiting the `subscribe()` that will consume them. A
     * key is consumed (deleted) the first time its subscription is created, so
     * the cache only ever seeds the initial value — live frames take over after.
     */
    private readonly hydratedQueryCache = new Map<string, CachedQuery>();

    /**
     * The read-cache entries currently ON DISPLAY in a live subscription, by the
     * same key — every entry consumed out of `hydratedQueryCache` and not yet
     * overwritten by a server frame.
     *
     * Gating the cache at read time only protects a value not handed over YET.
     * A credential can change while a cached value is already on screen (the
     * account-switch shape: an established subject, a token it was never checked
     * against), and the fingerprint does not move with it — so nothing else
     * would notice. `revokeCacheSeededValues` takes those values back off
     * screen and returns the entries to `hydratedQueryCache`, where the ordinary
     * identity gate decides whether they may ever be shown again.
     */
    private readonly cacheSeededQueries = new Map<string, CachedQuery>();

    /**
     * Coalesced read-cache writes: the latest value per key, flushed to
     * the `queryCache` on a short debounce so a burst of deltas persists once.
     */
    private readonly pendingCacheWrites = new Map<string, CachedQuery>();

    private cacheFlushTimer: ReturnType<typeof setTimeout> | undefined;

    private readonly subscriptions = new SubscriptionRegistry();

    /**
     * Subscriptions held open past their last consumer (see {@link LunoraClientOptions.keepWarmMs}).
     * Each is still in `subscriptions`, so it keeps receiving frames and resubscribing on a
     * reconnect; the timers are cleared by {@link close} and every one is dropped on an identity change.
     */
    private readonly warmQueries: WarmQueries;

    /** Default window (ms) a query stays warm after its last consumer; `0` unsubscribes at once. */
    private readonly keepWarmMs: number;

    /** The re-sends a server retry hint asked for, per frame id, until any frame for it shows the server has answered. */
    private readonly frameRetries = new FrameRetries(() => this.closed);

    /**
     * Cross-tab coordinator; created only when `crossTabSync: true`. When the
     * client is not the elected leader, all WebSocket operations are skipped.
     * Not `readonly` — `close()` clears it (mirrors `outboxLeaderRelease`).
     */
    private tabCoordinator: TabCoordinator | undefined;

    /**
     * The leader's last-broadcast aggregate {@link ConnectionStatus} and per-shard map, mirrored
     * on a follower tab — which owns no `ShardConnection` of its own to
     * compute a status from (see `computeStatus`). `undefined` until the
     * leader's first broadcast (falls back to `"idle"`), and reset back to
     * `undefined` whenever this tab stops being a follower of the CURRENT
     * leader (becomes leader itself, or the leader changes), so a stale
     * mirror from a previous leader never survives a leadership change.
     */
    private readonly leader: LeaderMirror = { shards: new Map(), status: undefined, wasEverConnected: false };

    /** One {@link ShardConnection} per shard key (keyed by `shardKey ?? ""`). */
    private readonly connections = new Map<string, ShardConnection>();

    /**
     * Shards whose socket was closed for being idle after it had connected (see
     * {@link LunoraClient.releaseIdleShard}). The connection record is gone, but the write
     * gate still needs to know the shard was reached — see `connectionGateState`.
     * Consumed when the shard's connection is recreated.
     */
    private readonly idleClosedShards = new Set<string>();

    /** Default `connect`-envelope context applied to a shard with no explicit override. */
    private readonly defaultConnectionContext: Record<string, unknown> | undefined;

    /**
     * Per-shard `connect`-envelope context registered via `setConnectionContext`
     * (keyed by `shardKey ?? ""`), overriding `defaultConnectionContext`. Sent
     * on every socket open so it replays across reconnects, and forwarded to the
     * server's `onConnect`/`onDisconnect` lifecycle hooks. This holds only the
     * imperative (last-writer-wins) override; refcounted holders registered via
     * `acquireConnectionContext` live in `connectionContextHolders` and take
     * precedence — see `effectiveConnectionContext`.
     */
    private readonly connectionContexts = new Map<string, Record<string, unknown>>();

    /**
     * Per-shard stack of refcounted connection-context holders (keyed by
     * `shardKey ?? ""`), registered via `acquireConnectionContext`. Each holder
     * is an opaque token carrying its `context`; the most-recently acquired
     * holder wins (last-writer-wins among live holders), and the context is only
     * cleared for a shard once its last holder releases — so two concurrently
     * mounted presence hooks on the same shard can't stomp each other's context
     * on cleanup. A holder is identified by reference identity so a release
     * removes exactly the right one regardless of stack position.
     */
    private readonly connectionContextHolders = new Map<string, { context: Record<string, unknown> }[]>();

    // `null` is the public sentinel for "signed out" across getAuthToken /
    // setAuthToken / onAuthTokenChange — part of the exported API contract.
    // eslint-disable-next-line unicorn/no-null -- public auth-token contract sentinel
    private authToken: string | null = null;

    /** Hash of the current bearer, keyed on the token so a new token misses once. `setAuthToken` drops it on every change, so a replaced or signed-out bearer is not retained. */

    /**
     * Optional STABLE identity subject (a user id), the basis of the offline-queue
     * identity stamp when supplied. Keeps a same-user token *refresh* from looking
     * like an identity change (which would discard queued writes). `undefined` =
     * not supplied, so identity falls back to a hash of the raw token. See
     * `setAuthToken` / `identityFingerprint`.
     */
    private authSubject: string | null | undefined = undefined;

    /** The subject the caller named with the current bearer; `undefined` when the install named none. */
    private bearerSubject: string | undefined = undefined;

    /**
     * How many `getCurrentUser()` round trips are in flight.
     *
     * The identity gates need to tell two `null` fingerprints apart. For an app
     * with no auth at all, and for a client the server has answered "no
     * session" to, `null` is a real and stable identity — nobody else holds it,
     * so a `null`-stamped queued write or cached read is this client's own and
     * may be used. While a resolve is IN FLIGHT it is neither: the fingerprint
     * may be one round trip away from `subj:<id>`, which is the window a cookie
     * app spends every page load in, and where `null === null` handed one
     * browser user's durable state to the next. Counted rather than flagged so
     * two overlapping resolves (a token change during a probe) both have to
     * finish before the gates reopen.
     */
    private sessionProbesInFlight = 0;

    /**
     * Monotonic id stamped on each `/get-session` round trip, so only the
     * NEWEST one may write the shared identity.
     *
     * `adoptResolvedSubject`'s token check asks whether the credential the
     * answer is about is still the one in hand. On a cookie app there is no
     * credential to ask about: every probe captures `requestToken === null`, so
     * two overlapping probes both pass it and whichever lands LAST wins —
     * including an older one, which then replaces the subject a newer answer
     * already established. Comparing the generation instead asks the question
     * the token cannot: is this still the current question?
     */
    private sessionProbeGeneration = 0;

    /**
     * Monotonic id of every question this client asks the server about who it
     * is: each `/get-session` probe, and each cookie-authenticated socket upgrade
     * (answered by the `identity` frame the shard sends on `connect`). Probes
     * take their `sessionProbeGeneration` from it, so both kinds of
     * answer share one order.
     */
    private identityQuestions = 0;

    /**
     * The `identityQuestions` id of the newest answer adopted so far. A
     * cookie-session answer older than it describes an older cookie — a socket
     * upgraded before a probe that has since answered — and may not move the
     * identity back. See `adoptCookieSubject`.
     */
    private identityAnsweredAt = 0;

    /** Unregisters this client from the page's session-change signal (`shared/session-change.ts`); set in the constructor. */
    private releaseSessionChangeListener: (() => void) | undefined;

    /** Whether the one-time `IDENTITY_MISMATCH` configuration warning has been logged (see `noteIdentityMismatch`). */
    private warnedIdentityDisagreement = false;

    /**
     * Whether anything resolves this client's identity at all.
     *
     * The gates need to tell an app with NO AUTH — whose `null` fingerprint is
     * settled forever and shared with nobody — from a cookie app that simply
     * has not asked yet. Nothing in the client's own configuration says which
     * it is (`authBasePath` has a default), so the answer is declared: a
     * `getCurrentUser()` call, `@lunora/client/auth`'s identity store attaching
     * itself, or — page-wide — `lunoraSessionSync()` being built is what makes
     * `null` provisional. An app that does none of these keeps its read cache
     * and its offline queue exactly as before.
     */
    private identityResolutionExpected = false;

    /**
     * Whether a `/get-session` round trip has ever produced an ANSWER — a user,
     * or an explicit "no session". Distinct from `sessionProbesInFlight`, which
     * only covers the request's own lifetime and so reopened the gates both
     * before the first probe started and after one failed to answer, leaving a
     * `null` fingerprint free to match the previous cookie user's cached rows
     * and queued writes in exactly the window the probe count was added to
     * close. A transport or parse failure never sets this: it learned nothing.
     */
    private identitySettled = false;

    /**
     * Identity stamp recorded against each queued offline mutation, keyed by
     * the queue-assigned mutation id. Captured at enqueue from the auth token
     * in effect at the time, and re-checked at flush so a queued write can
     * never replay under a different identity than the one that issued it.
     * See `identityFingerprint` for the fingerprint shape.
     */
    private readonly queuedIdentities = new Map<string, string | null>();

    /**
     * What a write composed before this client's identity first settled is
     * stamped with — see `writeIdentityStamp`. Random per instance, so a
     * write persisted by an earlier page can never claim this page's binding.
     */
    private provisionalStamp = `${PROVISIONAL_STAMP_PREFIX}${nextId()}`;

    /**
     * Provisional stamps retired by a session change before anything was bound
     * — see `retireProvisionalStamp`. A write carrying one was composed under a
     * session that is gone, so it never replays.
     */
    private readonly retiredProvisionalStamps = new Set<string>();

    /**
     * The `identityQuestions` count when the current provisional stamp was minted. An
     * answer to a question asked before then — a socket upgraded under the session a
     * change replaced — describes that session, so it may not bind the stamp.
     */
    private provisionalStampQuestion = 0;

    /** The identity this client settled on first, which `provisionalStamp` stands for; `undefined` until then. */
    private provisionalBinding: { identity: string | null } | undefined;

    /** Set once this client asks `/get-session` on the page-wide declaration alone — see `resolveDeclaredSession`. */
    private resolvesDeclaredSession = false;

    /** Timed re-asks of a declared-session probe that failed while the connection stayed live, and the pending one. */
    private declaredSessionFailures = 0;

    private declaredSessionRetryTimer: ReturnType<typeof setTimeout> | undefined;

    /**
     * The held re-send of writes a replay got `IDENTITY_MISMATCH` for, while asking who is signed in changes nothing
     * (the probe failed, or answered with the identity this client already had): how many times that has repeated, and
     * the pending timer. See `noteIdentityMismatch`.
     */
    private mismatchRetryFailures = 0;

    private mismatchRetryTimer: ReturnType<typeof setTimeout> | undefined;

    /**
     * Distinct shard keys with a mutation currently sitting in `offlineQueue`
     * — fresh writes queued this session (`enqueueOfflineMutation`) or writes
     * restored from durable storage (`hydratePersistedQueue`). A follower tab
     * has no per-shard `ShardConnection` to iterate when its mirrored leader
     * status turns `"connected"` (see the `onConnectionStatus` coordinator
     * option), so this is what that flush walks instead. Entries are never
     * removed — flushing an already-empty shard is a cheap no-op, and the set
     * is bounded by the app's own distinct shard-key cardinality.
     */
    private readonly queuedOfflineShardKeys = new Set<string | undefined>();

    private closed = false;

    /** Subscribers to auth-token changes (see `onAuthTokenChange`). */
    private readonly authTokenListeners = new Listeners<string | null>();

    /** Subscribers to aggregate connection-status changes (see `onConnectionStatus`). */
    private readonly statusListeners = new Listeners<ConnectionStatus>();

    /** Subscribers to one shard's connection status, keyed by `shardKey ?? ""` (see `onShardConnectionStatus`). */
    private readonly shardStatusListeners = new Map<string, Listeners<ConnectionStatus>>();

    /** The status each listened-to shard last reported, so a socket transition on another shard notifies nobody here. */
    private readonly lastShardStatus = new Map<string, ConnectionStatus>();

    /**
     * The per-shard map this tab last sent its followers. A shard can reconnect while another shard's socket keeps the
     * aggregate `"connected"`, so the leader re-broadcasts on a change of this map as well as of the aggregate.
     */
    private lastBroadcastShards: Readonly<Record<string, ConnectionStatus>> = {};

    /** Room handles' held-send flushers, keyed by the shard connection they send on. */
    private readonly roomFlushes = new Map<string, Set<() => void>>();

    /** Room handles' pending-send resets, run when the identity changes so queued sends never cross identities. */
    private readonly roomIdentityResets = new Set<() => void>();

    /** Subscribers notified when the server drops a socket for an expired token (see `onTokenExpired`). */
    private readonly tokenExpiredListeners = new Listeners();

    /** Subscribers notified when the previous identity's session is retired (see `onIdentityChange`). */
    private readonly identityChangeListeners = new Listeners();

    /** How many identities this client has retired (see `identityEpoch`). */
    private retiredIdentities = 0;

    /** Token hash the last durable-replay auth refusal fired `onTokenExpired` for — see `noteReplayAuthRefusal`. */
    private authRefusalNotifiedFor: string | undefined;

    /** What each outstanding {@link ReplayCredential} was judged against — see `replayIdentityVerdict`. */
    private readonly replayCredentials = new WeakMap<ReplayCredential, { authToken: string | null; stamp: null | string | undefined }>();

    /** Subscribers to offline-queued mutation verdicts (see `onMutationSettled`). */
    private readonly mutationSettledListeners = new Listeners<MutationSettledEvent>();

    /**
     * Writes the queue dropped while it hydrated: nobody awaits them and nothing reports them again, and the app can only add a
     * listener after the client is built. Held for the first one; `undefined` once it has attached.
     */
    private heldSettled: MutationSettledEvent[] | undefined = [];

    /** The local SQLite replica; `undefined` unless `localReplica` was passed. */
    private replica: LocalReplicaPort | undefined;

    /** Subscribers to the offline-queue pending-count (see `onPendingChange`). */
    private readonly pendingChangeListeners = new Listeners<number>();

    private readonly syncStatusListeners = new Listeners<SyncStatus>();

    /** The last value `syncStatusListeners` was told, to emit only on a real change. */
    private lastSyncStatus: SyncStatus | undefined;

    /**
     * Whisper-topic handlers, keyed by `connectionKey(shardKey)` → topic → set
     * of callbacks. Membership doubles as the resubscribe set replayed on every
     * (re)connect so a topic survives a socket bounce.
     */
    private readonly whisperHandlers = new Map<string, Map<string, Set<WhisperRegistration>>>();

    /**
     * Live-topic grants this client asked for over a WebSocket, keyed `connectionKey(shardKey)` →
     * subscription id → the stream and topic, and `release`, which leaves the topic's whisper membership once. Replayed on every
     * `identity` frame: each socket is a new connection id with no grants, so a bounce would otherwise stop delivery silently.
     */
    private readonly liveSocketGrants = new Map<
        string,
        Map<
            string,
            {
                onError?: (error: LiveSocketSubscribeError) => void;
                onEvent: (payload: unknown) => void;
                release: () => void;
                stream: string;
                topic: string;
            }
        >
    >();

    /** Tail of the live-grant control posts. One chain keeps a subscribe and its unsubscribe in order. */
    private liveControlChain: Promise<unknown> = Promise.resolve();

    /** Join state of each whisper topic, per `connectionKey(shardKey)`, on the current socket. Reset on every open. */
    private readonly whisperJoins = new Map<string, Map<string, WhisperJoin>>();

    private nextLiveSocketId = 0;

    /** Last status broadcast, so we only notify listeners on an actual change. */
    private lastStatus: ConnectionStatus = "idle";

    private nextSubId = 0;

    private nextStreamId = 0;

    /**
     * In-flight client-side stream readers, keyed by the stream id sent on the
     * wire. The handle drives the underlying iterator queue and `shardKey`
     * tells us which socket to push the cancel frame onto when the consumer
     * calls `.cancel()` or the iterator is garbage-collected.
     */
    private readonly streams = new Map<string, StreamRecord>();

    /** Live shape subscriptions (partial replication), keyed by their wire id. */

    /* eslint-disable jsdoc/check-indentation -- intentional numbered list */

    /**
     * Teardown callbacks for the admin sockets {@link LunoraClient.subscribeScheduledJobs}
     * opens. Those run their own reconnect loop off a closure-local `closed`
     * flag rather than `this.closed` (they predate `ensureSocket`'s guard), so
     * without this registry a `close()` left every one of them reconnecting on
     * its backoff forever — re-minting an ephemeral admin sub-token on each
     * attempt when a `WsTokenProvider` is wired.
     */
    private readonly adminSocketTeardowns = new Set<() => void>();

    /**
     * Per-channel hooks that drop a supplementary (route / scheduled) socket so it
     * reconnects under the current credential. Run when the credential changes.
     */
    private readonly supplementaryBounces = new Set<() => void>();

    /** Cuts short the pending reconnect of each supplementary socket; see `wakeConnections`. */
    private readonly supplementaryWakes = new Set<() => void>();

    /**
     * The in-flight offline-queue replay per shard (`connectionKey`), while one
     * is running. Two jobs:
     *
     * 1. It serializes overlapping flushes for the same shard — two reconnect
     *    events in quick succession used to drain and replay concurrently.
     * 2. It is the barrier {@link LunoraClient.mutation} waits on before sending a FRESH
     *    write directly. The socket's `open` handler flips `wsState` to `"open"`
     *    first and calls the flush last, so from that instant `mutation()`'s
     *    offline gate is false and a new write raced straight to `/rpc` against
     *    the replay of the older, queued write for the same document — the newer
     *    one could land first and then be overwritten by the older. Ordering
     *    inside the replay (`replaySequential`) never covered this, because the
     *    racing write was never in the queue.
     */
    private readonly offlineFlushes = new Map<string, Promise<void>>();
    /** Direct sends in flight per connection key, from just before the rpc to the settle of its ambiguous-failure queueing. */
    private readonly directSends = new Map<string, Set<Promise<void>>>();
    /* eslint-enable jsdoc/check-indentation */

    /**
     * Subscriptions a socket `open` un-answered that no value-bearing frame has
     * answered since. What they hold is the previous socket's value, or a blank
     * after a cold reconnect, and the server acks a `subscribe` before it seeds
     * it, so neither `lastValue` nor `ack` says the value is current. A queued
     * write whose snapshot precondition reads one of them is not evaluated yet:
     * see {@link LunoraClient.snapshotAnswer}. On a follower the open is the
     * leader's, see {@link LunoraClient.awaitLeaderAnswers}.
     */
    private readonly awaitingAnswer = new WeakSet<SubscriptionState>();

    /**
     * Subscriptions whose wait ended without a value to read: the seed was
     * refused or undecodable, or the resubscribe was given up on. Still acked and
     * blank after a cold reconnect, so a snapshot comparison would read the blank
     * as a change; a guard over one of them is no evidence either way.
     */
    private readonly answeredUnreadable = new WeakSet<SubscriptionState>();

    /** Connection keys whose last flush left a write waiting on {@link LunoraClient.awaitingAnswer}; an answer there flushes again. */
    private readonly answerHeldShards = new Set<string>();

    /** Gives up on the leader relaying an answer, one per subscription, see {@link LunoraClient.awaitLeaderAnswer}. */
    private readonly leaderAnswerTimers = new Map<SubscriptionState, ReturnType<typeof setTimeout>>();

    /**
     * Per-shard replay backoff, keyed by {@link connectionKey} exactly as the
     * flushes and their timers are: `delayMs` is the longest hint the CURRENT
     * flush of that key was given (written by
     * {@link LunoraClient.noteReplayRetryDelay}, consumed once by
     * {@link LunoraClient.scheduleRateLimitedRetry} at the end of the drain), and
     * `attempts` counts its consecutive failed flushes, which is what the
     * hintless backoff ramps on.
     *
     * Keyed, not a single field: flushes are per shard key and run concurrently,
     * so one field means one limited shard sets the wait for every other shard
     * and two flushes overwrite — then consume — each other's delay, leaving one
     * of them with nothing scheduled at all. Evicted by
     * {@link LunoraClient.scheduleRateLimitedRetry} the moment a key has nothing
     * left to retry, so an app that shards per document does not accumulate an
     * entry per document it ever wrote.
     */
    private readonly replayRetryState = new Map<string, { attempts: number; delayMs: number | undefined }>();

    /** Failed replay attempts collected so far, per ambiguous-send write id (see `spendsLastReplayAttempt`); cleared when the write settles. */
    private readonly replayAttempts = new Map<string, number>();

    /** Pending rate-limit retry flushes, keyed by {@link connectionKey}, so `close()` can cancel them. */
    private readonly replayRetryTimers = new Map<string, ReturnType<typeof setTimeout>>();

    private readonly shapeSubscriptions = new Map<string, ShapeSubscriptionState>();

    /** In-flight pokes, keyed by connection and `pokeId`. The key rule is in shape-state.ts. */
    private readonly pokeAssembler = new PokeAssembler(LunoraClient.MAX_POKE_BUFFERS);

    private nextShapeId = 0;

    public constructor(options: LunoraClientOptions) {
        this.url = options.url;
        this.wsUrl = options.wsUrl ?? joinUrl(deriveWsUrl(options.url), WS_PATH);
        this.wsToken = options.wsToken;
        this.wsTicket = options.wsTicket;
        const authBase = options.authBasePath ?? DEFAULT_AUTH_BASE_PATH;

        this.authBasePath = authBase.endsWith("/") ? authBase.slice(0, -1) : authBase;
        this.configuredFetch = options.fetch;
        this.fetchImpl = options.fetch ?? (typeof fetch === "function" ? fetch.bind(globalThis) : undefined);
        this.WebSocketImpl = options.WebSocket ?? (typeof WebSocket === "function" ? WebSocket : undefined);
        this.bookmark = options.bookmarkStorage ?? createInMemoryBookmarkStorage();
        this.reconnectOptions = options.reconnect;
        this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
        this.connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
        this.rpcTimeoutMs = options.rpcTimeoutMs ?? DEFAULT_RPC_TIMEOUT_MS;
        this.keepWarmMs = warmWindow(options.keepWarmMs);
        this.warmQueries = new WarmQueries({
            maxPerSocket: warmQueryCap(options.maxWarmQueries),
            changed: () => {
                this.emitSyncStatus();
            },
            defaultMs: this.keepWarmMs,
            isClosed: () => this.closed,
            retire: (state) => {
                this.dropSubscription(state);
            },
        });
        this.managedSocketOptions = {
            connectTimeoutMs: this.connectTimeoutMs,
            heartbeatIntervalMs: this.heartbeatIntervalMs,
            WebSocketImpl: this.WebSocketImpl,
        };
        this.pollingFallbackIntervalMs = options.pollingFallback?.intervalMs ?? DEFAULT_POLLING_FALLBACK_INTERVAL_MS;
        this.authTokenOnUpgrade = options.authTokenOnUpgrade ?? false;
        this.releaseHiddenAfterMs =
            options.releaseHiddenAfterMs !== undefined && options.releaseHiddenAfterMs > 0 && options.releaseHiddenAfterMs <= MAX_TIMER_DELAY_MS
                ? options.releaseHiddenAfterMs
                : undefined;
        this.pollingFallbackAfterFailedAttempts = options.pollingFallback?.afterFailedAttempts ?? DEFAULT_POLLING_FALLBACK_AFTER_FAILED_ATTEMPTS;
        this.defaultConnectionContext = options.connectionContext;
        // Auto-probe durable stores: an omitted option defaults to IndexedDB when
        // the environment supports it (browsers), so the bare client is local-first
        // out of the box; `false` opts out, an explicit adapter is used as-is. The
        // write-queue auto-default is suppressed when an outbox (the `@lunora/db`
        // path) owns the durable write path, so we never persist a second copy.
        this.persistence = resolvePersistenceAdapter(options.persistence, options.outbox === undefined);
        this.persistenceVersion = options.persistenceVersion;

        this.encryption = options.encryption;
        this.queryCache = openQueryCache(options.queryCache, options.encryption, options.onQueryCacheUnreadable);
        this.clientQueryStore = new ClientQueryStore();

        // Before the tab coordinator starts: a port that is refused below must leave nothing running.
        if (options.localReplica) {
            this.replica = this.connectReplica(options.localReplica, options.persistenceVersion);
        }

        // Cross-tab coordinator: when `crossTabSync` is set, tabs coordinate
        // via BroadcastChannel so only one tab (the leader) opens WS sockets.
        if (options.crossTabSync) {
            this.tabCoordinator = this.createTabCoordinator();
            this.tabCoordinator.start();
        } else {
            this.tabCoordinator = undefined;
        }

        // `whenReady()` resolved immediately when no durable cache needs loading
        // or the caller opted out of hydration-gated rendering.
        if (options.hydrateOnStart && this.queryCache) {
            this.readyPromise = new Promise<void>((resolve) => {
                this.readyResolve = resolve;
            });
        } else {
            this.readyResolved = true;
            this.readyPromise = RESOLVED_PROMISE;
        }
        this.offlineQueue = new OfflineQueue(options.offlineQueue, {
            encryption: options.encryption,
            onEvict: (entry, error, droppedOnHydrate) => {
                this.emitItemSettled(entry, "rejected", error, droppedOnHydrate);
                // The evicted write may have been what held its shard's socket open.
                this.releaseIdleShard(entry.shardKey);
            },
            onReplayingChange: () => {
                this.emitSyncStatus();
            },
            onSizeChange: (size) => {
                this.pendingChangeListeners.emit(size);
                this.emitSyncStatus();
            },
            persistence: this.persistence,
            version: options.persistenceVersion,
        });
        this.outbox = options.outbox;
        // A db app persists a stable id alongside the outbox and passes it in; the
        // standalone client gets an ephemeral per-session id, fine because it only
        // matters when a durable outbox (which supplies its own) is wired.
        this.clientId = options.clientId ?? `client-${nextId()}`;

        if (this.persistence) {
            // Deferred to a microtask so the constructor itself stays
            // synchronous; hydration then opens sockets for any restored writes
            // so they flush once the WS connects. Gated behind a Web Lock so only
            // ONE tab re-queues the shared durable writes (see the method).
            queueMicrotask((): void => {
                this.hydrateAsOutboxLeader();
            });
        }

        this.installPageHideFlush();
        this.installHiddenRelease();
        this.installWakeListeners();

        if (this.queryCache) {
            // Load the durable read cache into `hydratedQueryCache` so the first
            // `subscribe()` for each key seeds its value before any socket opens.
            // Best-effort and identity-gated at seed time.
            queueMicrotask((): void => {
                const hydration = async (): Promise<void> => {
                    try {
                        await this.hydrateQueryCache();
                    } catch {
                        // Cache hydration failed — proceed without cache.
                    } finally {
                        this.readyResolved = true;
                        this.readyResolve?.();
                    }
                };

                hydration().catch(() => {
                    // Cache hydration is best-effort; failures are already
                    // handled inside the hydration function.
                });
            });
        }

        // A cookie sign-in or sign-out happens in a request this client never
        // sees. Whoever makes it (the better-auth plugin in
        // `@lunora/auth/plugins/client`, `@lunora/auth-ui`) says so here — in
        // this tab or another one, which shares the cookie — and this client
        // asks who is signed in now. Browser only: a server-side
        // client has no cookie of its own and would leak its registration.
        if ("document" in globalThis) {
            // Returns the probe, so a caller of the signal can wait until this
            // client knows who is signed in (`@lunora/auth-ui` does).
            this.releaseSessionChangeListener = onSessionChanged(async () => {
                this.retireProvisionalStamp();

                if (!this.closed && this.authToken === null) {
                    await this.getCurrentUser().catch(() => undefined);
                }
            });

            // The identity store's recovery, for a client that resolves the
            // declared session itself: a probe that could not reach the endpoint
            // is asked again once the socket or the polling fallback is live.
            this.statusListeners.add((status) => {
                if (this.resolvesDeclaredSession && !this.identitySettled && isLiveStatus(status)) {
                    this.declaredSessionFailures = 0;
                    this.resolveDeclaredSession();
                }
            });
        }
    }

    // --- Auth helpers -------------------------------------------------------

    /**
     * Set (or clear) the bearer token sent on every HTTP RPC. Notifies any
     * {@link onAuthTokenChange} listeners so React hooks like `useAuth` stay in
     * sync across all mounted instances.
     *
     * Every token comes with its subject, the user id it belongs to, and `null` as
     * the token when signed out (the subject is then `null` too). The subject keys
     * the ordering and offline-queue identity, so a token *refresh* for the same
     * user keeps queued writes and their positions, and a switch to another user
     * drops the previous user's. A token without a subject is refused: an unnamed
     * refresh would otherwise start a new ordering counter that the shard cannot
     * match.
     *
     * Writes still held for an identity check are never sent as another user; see
     * {@link replayIdentityVerdict}.
     *
     * Does NOT update the WebSocket auth — a socket keeps the session credential
     * it connected with for its life. To refresh live WS auth, call
     * {@link setWsToken} explicitly, which closes existing shard sockets to
     * force a reconnect with the new credential. With
     * {@link LunoraClientOptions.authTokenOnUpgrade} (React Native's
     * `Authorization` header), a sign-in from signed-out (a token where there was
     * none) reconnects the sockets, cold, so the upgrade presents it.
     */
    public setAuthToken(token: string | null, subject: string | null): void {
        refuseUnnamedToken(token, subject);

        const tokenChanged = this.authToken !== token;

        if (tokenChanged) {
            this.resetOwnClaims();
        }

        // Compare the IDENTITY (subject when supplied, else token hash), not the
        // raw token, so a same-subject refresh doesn't trip the identity-change
        // drain. Capture the old fingerprint before mutating the inputs.
        const previousIdentity = this.identityFingerprint();
        // A cookie session the server has answered "nobody" for — see
        // `adoptCookieSubject`. Distinct from a subject not known YET
        // (`undefined`): leaving "nobody" for a user is a change of session.
        const wasKnownNobody = this.isKnownNobody();
        const previousToken = this.authToken;

        this.authToken = token;
        // The subject the caller named with this token, and only that: an install without one must not inherit the previous
        // subject, or a write would look same-user when the account may have changed.
        this.bearerSubject = typeof subject === "string" ? subject : undefined;

        this.applySubject(subject);

        const newIdentity = this.identityFingerprint();

        // Before any verdict below, so the flush this call ends with judges the
        // stamp by the identity it stands for.
        this.bindBearerProvisionalStamp(token, newIdentity);

        // "The same credential" needs a credential. `!tokenChanged` proves one
        // only when there IS a token: on a cookie app every identity — the
        // outgoing user's included — sits at `authToken === null`, so treating
        // two absent tokens as one hands the outgoing user's queued writes to
        // the incoming one, relabelled as theirs.
        const sameCredential = !tokenChanged && token !== null;
        // The one null-token relabel that carries no authorship: a cookie
        // session being NAMED for the first time. `adoptResolvedSubject` lands
        // here as `setAuthToken(null, id)` with nothing established before it,
        // and the naming came from `/get-session` answering under the live
        // cookie — so the open socket and this client's own watermarks provably
        // belong to that subject, and the read cache it stamped may be handed
        // over. Queued writes are NOT relabelled: a `null` stamp is evidence of
        // nobody, and the replay gate settles those on its own terms.
        //
        // Only out of NOT KNOWN: a session the server already said is nobody's
        // was that — its socket and rows are anonymous, and a user signing in
        // on it is a new session, not the same one getting a name.
        const subjectFirstNamed = !tokenChanged && token === null && previousIdentity === null && !wasKnownNobody;

        const identityChanged = newIdentity !== previousIdentity;
        let evicted = false;

        if (identityChanged) {
            if (sameCredential) {
                // The token is unchanged (same credential) — the identity label
                // just got more stable (a subject resolved). Migrate queued writes
                // AND cached watermarks to the new fingerprint instead of dropping
                // them — losing the watermark here would re-derive `stale + 1`
                // against the same server-side identity and reintroduce the exact
                // OUT_OF_ORDER wedge composite-keying `clientWatermarks` fixes, in
                // reverse (contract §3.2, plan 316). The still-open sockets carry
                // the same credential too, so their stamp moves with it — without
                // that, every read cached for the rest of the session is filed
                // under a fingerprint the next session can no longer match.
                this.restampQueuedIdentity(previousIdentity, newIdentity);
                this.restampWatermarks(previousIdentity, newIdentity);
                this.restampConnectionIdentity(previousIdentity, newIdentity);
                this.shardOrder.relabel(JSON.stringify(previousIdentity), JSON.stringify(newIdentity));
                // The read cache is the other side of the same relabel: an entry
                // stamped `subj:<id>` in a previous session could not be matched
                // against the raw token this one started with, and the
                // subscription that would have consumed it is already open.
                this.reseedFromHydratedCache();
            } else if (subjectFirstNamed) {
                // A cookie session naming itself. Nothing is reassigned: the
                // socket and the watermarks were always this subject's, and the
                // read cache reseed is gated per entry by
                // `cachedQueryMatchesIdentity`, which only now has a subject to
                // match `subj:<id>` entries against. This is the moment the
                // durable read cache becomes usable for a cookie app at all.
                this.restampWatermarks(previousIdentity, newIdentity);
                this.restampConnectionIdentity(previousIdentity, newIdentity);
                this.shardOrder.relabel(JSON.stringify(previousIdentity), JSON.stringify(newIdentity));
                this.reseedFromHydratedCache();
            } else {
                evicted = this.retirePreviousIdentity(previousIdentity, wasKnownNobody, previousToken, token);
            }
        }

        // An eviction already reconnected every socket cold.
        if (!evicted) {
            this.applyUpgradeBearer(this.reconcileUpgradeBearer(previousToken, token, identityChanged));
        }

        if (identityChanged) {
            // Last, so drained/restamped writes settle before the new group's
            // leader election begins.
            this.restartTabCoordinatorForIdentity();
        }

        // A subject named for the first time retires nothing, and the replica of the identity it names opens here.
        this.replica?.reconcile();

        // Notify token listeners only on an actual token change (useAuth refetch).
        if (tokenChanged) {
            this.authTokenListeners.emit(token);
        }

        // A write held because nobody was signed in yet — the normal state of
        // every reload until the app's token read resolves — becomes replayable
        // the moment an identity is established. Nothing else re-runs the flush:
        // the socket's `open` already fired, and only a reconnect fires it
        // again. Gated on being connected so this stays a re-flush of an
        // already-live connection, never a reason to start replaying a queue
        // the client deliberately holds while offline.
        //
        // Only when something the replay gate reads changed: the identity, the
        // credential. A re-assertion of the same
        // subject changes no verdict — and re-flushing on it looped: a write
        // the worker refuses (`IDENTITY_MISMATCH`) probes the session, whose
        // unchanged answer landed here and replayed the write straight into
        // the same refusal.
        const verdictInputsChanged = newIdentity !== previousIdentity || tokenChanged;

        if (verdictInputsChanged && this.offlineQueue.size > 0 && isLiveStatus(this.computeStatus())) {
            this.flushAllOfflineQueues();
        }
    }

    public getAuthToken(): string | null {
        return this.authToken;
    }

    /**
     * The `persistenceVersion` this client was built with, for a durable store that keeps its own
     * records (the `@lunora/db` outbox) to stamp each write with. `undefined` = gating is off.
     */
    public writeVersionStamp(): string | undefined {
        return this.persistenceVersion;
    }

    /**
     * The `encryption` option this client was built with, for a durable store that keeps its own
     * records (the `@lunora/db` outbox) to seal them with the same key provider. `undefined` = not
     * encrypted.
     */
    public persistenceEncryption(): PersistenceEncryption | undefined {
        return this.encryption;
    }

    /**
     * Whether a durable record stamped `stamped` was written under a different `persistenceVersion`
     * and so must be dropped, not replayed. The same rule the built-in queue and read cache apply on
     * hydrate: with gating off nothing is stale, and an unstamped record is stale once it is on.
     */
    public isPersistedVersionStale(stamped: string | undefined): boolean {
        return isStaleVersion(this.persistenceVersion, stamped);
    }

    /**
     * The current identity fingerprint: a `subj:` label, a token hash, or `null`
     * for nobody. Key per-identity state on it. To stamp a durable write for a
     * later {@link replayIdentityVerdict}, use {@link writeIdentityStamp}, which
     * differs from this before the identity first settles.
     */
    public currentIdentity(): string | null {
        return this.identityFingerprint();
    }

    /**
     * The identity stamp for a write composed now: what a durable
     * {@link OutboxSink} stores beside the write and later hands to
     * {@link replayIdentityVerdict}.
     *
     * The same as {@link currentIdentity}, except before this client's identity
     * first settles. There the fingerprint is a provisional `null` that the
     * session resolve in progress is about to name, and a `null` stamp reads as
     * anonymous: once the user's own session answered, the replay judged `null`
     * against `subj:<id>` as a different user and dropped the write, so a click
     * on page load, before `/get-session` returned, was lost. The provisional
     * stamp stands for whichever identity this client settles on first. Any
     * other client (a reload) reads it as the `null` it replaces, because it
     * cannot know which session minted it.
     */
    public writeIdentityStamp(): string | null {
        const current = this.identityFingerprint();

        // Never once bound: a write composed after a bearer named someone and then
        // signed out is anonymous, and must not inherit that binding.
        return current === null && this.provisionalBinding === undefined && !this.identitySettled && this.identityUnresolved()
            ? this.provisionalStamp
            : current;
    }

    /**
     * Declare that this client's identity is resolved by something — call it
     * before the first `getCurrentUser()`, not after.
     *
     * `@lunora/client/auth`'s identity store calls this when it attaches, which
     * is the moment an app becomes one that HAS auth. Until something says so,
     * a `null` fingerprint is taken to be the settled, unshared identity of an
     * app with no auth at all, because nothing else distinguishes the two: both
     * hold no token, both have never been answered, and `authBasePath` has a
     * default. That reading is right for the no-auth app and wrong for a cookie
     * app whose first `/get-session` has not started — the window where
     * `null === null` matched the PREVIOUS browser user's cached rows and
     * queued writes, before any probe was in flight to mark the fingerprint
     * provisional.
     *
     * Idempotent, and one-way: a client that resolves an identity keeps its
     * gates armed until a probe actually answers.
     */
    public expectIdentityResolution(): void {
        this.identityResolutionExpected = true;
    }

    /**
     * This client's current CDC baseline for `shardKey` — the cursor its live
     * queries have reached, which is what a write composed right now should be
     * judged against.
     *
     * Exposed for the same reason {@link currentIdentity} is: a durable
     * {@link OutboxSink} owns its own at-least-once replay outside the built-in
     * `OfflineQueue`, so it has to capture this at COMPOSE time and hand it back
     * through {@link MutationCallOptions.replayBaseline}. Sampling it inside the
     * replay instead reads the cursor this client has advanced to in the
     * meantime, which is the newer state the write must be judged against.
     *
     * `undefined` when no subscription on the shard carries a cursor yet.
     */
    public currentBaseline(shardKey?: string): number | undefined {
        return this.baselineCursorFor(shardKey);
    }

    /**
     * Verdict on whether a durable write stamped with `stamped` may be replayed
     * now. The comparison a replay handler must NOT hand-roll.
     *
     * `"match"` is the same identity, or the same credential under a token hash
     * — which a late-resolving subject would otherwise make look different.
     *
     * `"unknown"` is nobody signed in *yet*. A durable replay starts when the
     * executor is constructed, before the app has resolved its session and
     * called {@link setAuthToken}, so this is the normal state on every reload.
     * There is no other identity to replay as, so such a write must be HELD,
     * never dropped — dropping here destroys the queuing user's own offline
     * writes. It is indistinguishable from an explicit sign-out (the fingerprint
     * is `null` for both), which is the safe conflation: holding a write for a
     * signed-out app costs a retry, dropping it costs the write.
     *
     * It also covers a `null` stamp against a `null` fingerprint — but only
     * while {@link identityUnresolved} says a session resolve is in flight.
     * Two `null`s are the same identity for an app with no auth at all (nobody
     * else shares that fingerprint, because nobody else exists) and for a
     * client the server has told there is no session; they are NOT the same
     * identity in the window where the fingerprint is about to become
     * `subj:<id>`, which is where one browser user's queued write went out on
     * the next one's cookie.
     *
     * A held write is not stranded: the hold ends when the resolve settles, and
     * both {@link setAuthToken} and {@link getCurrentUser} re-flush there. If
     * the identity that arrives is not the one that queued the write, the
     * verdict is then `"mismatch"` and the write is settled terminally.
     *
     * A sticky subject carried across a token change is `"unknown"` for the same
     * reason: the label says user A, the credential in hand has not been checked
     * against it, and the two answers (a refresh vs an account switch) call for
     * opposite verdicts. Hold until the next session resolve settles it.
     *
     * `"mismatch"` is a different identity signed in, and is the one that must be
     * terminal: replaying would attribute one user's write to another and pass
     * THEIR row-level security.
     *
     * A `"match"` carries the {@link ReplayCredential} the replay must be sent
     * with ({@link MutationCallOptions.replayCredential}): the bearer held right
     * now, which is the one this verdict judged. The replay goes out with it even
     * if the token changes before the send, and the outbox's next attempt judges
     * again against whatever is current then.
     */
    public replayIdentityVerdict(stamped: null | string | undefined): ReplayIdentityVerdict {
        const verdict = this.identityVerdict(stamped);

        if (verdict !== "match") {
            return { verdict };
        }

        const credential = Object.freeze({}) as ReplayCredential;

        // Resolved, so the worker's `expectSubject` check names the user a provisional stamp stands for.
        this.replayCredentials.set(credential, { authToken: this.authToken, stamp: this.stampedIdentity(stamped) });

        return { credential, verdict };
    }

    /** This client's stable identifier — the watermark key the server's custom-mutator protocol advances per `clientSeq`. */
    public clientIdentifier(): string {
        return this.clientId;
    }

    /**
     * The highest custom-mutator watermark the server has echoed for this client
     * on the given shard (0 if none yet). The `@lunora/db` mutator runtime seeds
     * its `clientSeq` generator from this so a reload never reissues a sequence
     * the server has already applied (which it would swallow as a replay, silently
     * dropping the write).
     */
    public confirmedMutationWatermark(shardKey?: string): number {
        return this.clientWatermarks.get(this.identityFingerprint() ?? "")?.get(shardKey ?? "") ?? 0;
    }

    /**
     * Push a custom mutator to its authoritative server impl over the watermark
     * protocol (Phase 4): the request carries `x-lunora-client-id` + a monotonic
     * `x-lunora-client-seq`, so the DO runs it exactly once and advances this
     * client's `__client_watermark`.
     *
     * Returns the server `result` plus `applied`: `true` when the DO ran this push
     * as the next-in-order mutation, `false` when it was a replay ack (`clientSeq`
     * was at or below the stored watermark — e.g. a stale sequence after a reload).
     * A `false` verdict tells the caller to reissue above the now-known watermark
     * (echoed into {@link confirmedMutationWatermark}) rather than treat the benign
     * ack as a confirmed write. Every ack — applied or not — bumps the watermark.
     *
     * This is the online transport for `@lunora/db`'s client-mutator runtime; the
     * optimistic overlay + durable-outbox concerns live in that runtime, not here.
     */
    public async callMutator(
        functionPath: string,
        args: Record<string, unknown>,
        options?: { clientSeq?: number; shardKey?: string },
    ): Promise<{ applied: boolean; result: unknown }> {
        // An omitted `clientSeq` must stay `undefined` — NOT default to 0. A seq of
        // 0 is `<=` the initial watermark, so the DO classifies the push as an
        // already-applied replay and acks it WITHOUT running the handler — a silent
        // dropped write that still reports `applied: true`. Passing `undefined`
        // sends no `x-lunora-client-seq` header, so the server rides the idempotency
        // path and runs the mutation exactly once. The `@lunora/db` runtime always
        // supplies a monotonic seq (≥1); this guards direct callers of the raw API.
        const clientSeq = options?.clientSeq;

        // A supplied seq must be a positive integer: 0 / negatives are `<=` the
        // initial watermark and would be acked as replays (silent dropped write),
        // and a fractional seq can never equal the integer watermark. Reject
        // rather than send a poisoned header. `undefined` is the valid "no seq"
        // signal (rides the idempotency path) and is left untouched.
        if (clientSeq !== undefined && (!Number.isInteger(clientSeq) || clientSeq <= 0)) {
            throw new LunoraError("INTERNAL", `callMutator: clientSeq must be a positive integer, got ${String(clientSeq)}`);
        }

        const bucket = options?.shardKey ?? "";
        // Capture the watermark key for the identity in effect when this call
        // was INITIATED, before the RPC's await — not after. `setAuthToken`
        // can switch identity while the RPC is in flight; deriving it after the
        // await would file the ack under the NEW identity's bucket even though
        // the request was authenticated (and the ack earned) as the old one.
        // `define-mutators.ts` then derives the new identity's next sequence
        // from a watermark it never advanced, and the shard rejects it as
        // OUT_OF_ORDER — the exact wedge plan 316 exists to fix, reintroduced
        // through this door instead.
        const identity = this.identityFingerprint();
        // Sent so a shard that no longer has this client's row (swept after a long
        // silence) can tell a returning client from one that skipped a sequence,
        // and carry on from here instead of halting every push as OUT_OF_ORDER.
        const clientWatermark = clientSeq === undefined ? undefined : (this.clientWatermarks.get(identity ?? "")?.get(bucket) ?? 0);
        let ackWatermark: number | undefined;
        let result: unknown;
        // The shard applied the push even when its result does not decode, so the
        // watermark it acknowledged is recorded before that error propagates —
        // otherwise the next mutator derives its seq from stale state and the
        // shard swallows it as a replay.
        let undecodable: LunoraError | undefined;

        try {
            result = await this.rpc(functionPath, args, options?.shardKey, {
                captureBookmark: true,
                clientId: this.clientId,
                clientSeq,
                clientWatermark,
                onMutationAck: (lastMutationId) => {
                    ackWatermark = lastMutationId;
                },
            });
        } catch (error) {
            if (!isUndecodableResult(error)) {
                throw error;
            }

            undecodable = error;
        }

        if (ackWatermark !== undefined && ackWatermark > (this.clientWatermarks.get(identity ?? "")?.get(bucket) ?? 0)) {
            let bucketWatermarks = this.clientWatermarks.get(identity ?? "");

            if (bucketWatermarks === undefined) {
                // Bound the identity dimension: nothing reclaims an identity's
                // bucket map on a real sign-out/sign-in, so an unbounded map would
                // grow one entry per identity for the process lifetime.
                evictOldestEntry(this.clientWatermarks, MAX_WATERMARK_IDENTITIES);
                bucketWatermarks = new Map();
                this.clientWatermarks.set(identity ?? "", bucketWatermarks);
            }

            bucketWatermarks.set(bucket, ackWatermark);
        }

        if (undecodable !== undefined) {
            throw undecodable;
        }

        // The DO echoes `lastMutationId === clientSeq` only when it ran this push
        // as the next-in-order mutation; a replay ack echoes the (higher) stored
        // watermark. An absent echo (non-watermarked call) is treated as applied.
        const applied = ackWatermark === undefined || ackWatermark === clientSeq;

        return { applied, result };
    }

    /**
     * Subscribe to auth-token changes. Returns an unsubscribe function. The
     * listener is NOT invoked on registration — use {@link getAuthToken} for
     * the current value.
     */
    public onAuthTokenChange(listener: (token: string | null) => void): Unsubscribe {
        return this.authTokenListeners.add(listener);
    }

    /**
     * Subscribe to a user switch or sign-out: fired after {@link setAuthToken}
     * retires the previous identity's session, i.e. every live subscription has
     * just been blanked to `undefined` and its socket closed. Not fired when a
     * bearer identity is first established from signed-out (nothing is
     * retired), nor when a subject is attached to the same credential, nor on
     * a cookie session's first answer after page load.
     *
     * A cookie session fires it on every change the server reports — sign-out,
     * a sign-in after a known sign-out, a different user — whether the answer
     * came from {@link getCurrentUser} or from a socket's `identity` frame. Its
     * sign-out changes nothing the client can observe on its own; in a browser
     * the client also re-resolves whenever `@lunora/auth-ui` or the
     * `lunoraSessionSync()` better-auth plugin reports a session change.
     *
     * For caches layered on top of the client. A subscriber only hears the
     * blank for queries it still subscribes to, so a cache that keeps values for
     * unmounted queries must drop them here, or the next user can read the
     * previous user's rows from it.
     */
    public onIdentityChange(listener: () => void): Unsubscribe {
        return this.identityChangeListeners.add(listener);
    }

    /**
     * How many identities this client has retired since it was constructed —
     * the number of times {@link onIdentityChange} has fired. Already moved when
     * those listeners run.
     *
     * A value rendered on the server (a `Preloaded` token) was read for whoever
     * was signed in when the page loaded, so it is only safe to show while this
     * is `0`: once a sign-out or user switch has retired that identity, a
     * component mounting later must not seed the previous user's rows.
     */
    public identityEpoch(): number {
        return this.retiredIdentities;
    }

    /**
     * Fetch the currently authenticated user from better-auth's `get-session`
     * endpoint, returning the `user` record or `null` when signed out. Sends
     * the stored bearer token (if any) and `credentials: "include"` so a
     * cookie-session is also honoured.
     *
     * `null` means the **server answered** that there is no session — an empty
     * body, no `user` field, or a non-OK status such as 401. A network or parse
     * failure **rejects** instead, because "the endpoint was unreachable" is not
     * the same answer as "you are signed out": collapsing the two made an
     * offline reload with a valid stored token read as a sign-out in every
     * adapter's auth gate. Callers that cannot act on the difference can still
     * `.catch(() => null)`; `@lunora/client/auth`'s identity store maps the
     * rejection to the `"unreachable"` status instead.
     *
     * Framework-agnostic: pair it with {@link onAuthTokenChange} to refetch when
     * the token changes (that's what `@lunora/react`'s `useAuth` does).
     *
     * A resolved user also ESTABLISHES the identity subject for the credential
     * that resolved it ({@link setAuthToken}'s second argument). This is the one
     * call every adapter's identity store already makes, and the only place that
     * knows the answer — leaving it to each adapter is what left the sticky-subject
     * contract unreached in every shipped one, so a routine JWT refresh read as a
     * user switch and discarded the user's own queued writes and read cache.
     *
     * Under a cookie session (no token held) the answer is adopted whatever it
     * is, "no session" included, and a change from the identity already known
     * retires the previous session — see {@link onIdentityChange}.
     */
    public async getCurrentUser(): Promise<User | null> {
        return this.askSession(true);
    }

    /**
     * Replace the session credential sent in the `connect` frame, and close
     * every open shard socket so the reconnect presents the new value. The
     * credential never rides the WebSocket URL. Call this when the user's session
     * changes (sign-in, sign-out, switching workspaces). Accepts a static string
     * or a {@link WsTokenProvider} resolved fresh at every (re)connect. Bearer
     * tokens for HTTP RPC are independent — see {@link setAuthToken}.
     */
    public setWsToken(token: string | undefined | WsTokenProvider): void {
        if (this.wsToken === token) {
            return;
        }

        this.wsToken = token;
        this.applyWsCredentialChange();
    }

    /**
     * Replace the short-lived ticket appended to WS upgrade URLs as `?token=…`,
     * and close every open shard socket so the reconnect picks up the new value.
     * Only an ephemeral admin sub-token belongs here (minted by
     * `POST /_lunora/admin/ws-token`): a URL is logged by every proxy on the way,
     * so a session credential never goes here — see {@link setWsToken}. Accepts a
     * static string or a {@link WsTokenProvider} resolved fresh at every (re)connect.
     */
    public setWsTicket(ticket: string | undefined | WsTokenProvider): void {
        if (this.wsTicket === ticket) {
            return;
        }

        this.wsTicket = ticket;
        this.applyWsCredentialChange();
    }

    /**
     * Register (or clear, with `undefined`) the app context sent in the `connect`
     * envelope for a shard's socket, overriding the client-wide
     * {@link LunoraClientOptions.connectionContext}. The server forwards it to the
     * `onConnect`/`onDisconnect` lifecycle hooks as `event.context` — e.g.
     * `@lunora/react`'s `usePresence` registers `{ roomId, sessionId }` so the
     * presence row is removed the instant the socket drops, with no TTL lag.
     *
     * Stored per shard and replayed on every (re)connect. When a socket for the
     * shard is already open, a fresh `connect` envelope is sent immediately so the
     * server sees the new context without waiting for a reconnect.
     *
     * Not available on a `crossTabSync` FOLLOWER tab — the context rides the
     * `connect` envelope of a socket a follower does not own, so it would be
     * stored and never sent. Throws `NOT_IMPLEMENTED` there.
     */
    public setConnectionContext(context: Record<string, unknown> | undefined, options: { shardKey?: string } = {}): void {
        this.assertLeaderOwnedSurface("setConnectionContext");

        const key = connectionKey(options.shardKey);

        if (context === undefined) {
            this.connectionContexts.delete(key);
        } else {
            this.connectionContexts.set(key, context);
        }

        this.refreshConnectionContext(key);

        if (context === undefined) {
            this.releaseIdleShard(options.shardKey);
        }
    }

    /**
     * Refcounted variant of {@link setConnectionContext}: register a connection
     * `context` for a shard and get back a release function. Unlike the imperative
     * setter, the context is only cleared once the *last* acquired holder releases
     * it — so two components (e.g. two mounted `usePresence` hooks) on the same
     * shard no longer clobber each other's context when one of them unmounts. The
     * most-recently acquired live holder wins (last-writer-wins), and releasing
     * the top holder falls back to the previous one rather than clearing.
     *
     * With a single holder the behaviour is identical to a
     * `setConnectionContext(context)` / `setConnectionContext(undefined)` pair.
     * Releasing more than once is a no-op (the holder is matched by reference, so
     * a double release can't drop a different holder).
     */
    public acquireConnectionContext(context: Record<string, unknown>, options: { shardKey?: string } = {}): Unsubscribe {
        // Inert on a follower, NOT a throw. Every `usePresence` /
        // `createPresence` / `presence` adapter in the repo calls this from a
        // component effect the app cannot opt out of, so throwing unwinds the
        // whole tab (a React error boundary, a failed Svelte/Solid/Vue setup)
        // rather than degrading presence. The call could never reach the server
        // from a follower anyway — the cross-tab channel is leader-to-follower
        // only — so an inert release is the honest result. `whisper*` and
        // `setConnectionContext` still throw: those are only ever called by app
        // code, which can handle it.
        if (this.followsAnotherTab()) {
            return () => undefined;
        }

        const key = connectionKey(options.shardKey);
        const holder = { context };
        const holders = this.connectionContextHolders.get(key);

        if (holders) {
            holders.push(holder);
        } else {
            this.connectionContextHolders.set(key, [holder]);
        }

        this.refreshConnectionContext(key);

        let released = false;

        return () => {
            if (released) {
                return;
            }

            released = true;

            const live = this.connectionContextHolders.get(key);

            if (!live) {
                return;
            }

            const index = live.indexOf(holder);

            if (index !== -1) {
                live.splice(index, 1);
            }

            if (live.length === 0) {
                this.connectionContextHolders.delete(key);
            }

            this.refreshConnectionContext(key);
            this.releaseIdleShard(options.shardKey);
        };
    }

    // --- Whispering ---------------------------------------------------------

    /**
     * Join a whisper `topic` and receive every ephemeral message other members
     * broadcast to it on the same shard (typing indicators, live cursors,
     * presence pings). Whispers never touch the server's durable state — there's
     * no query, no row, no CDC entry. Returns an unsubscribe function; the topic
     * is left on the server once its last local handler unsubscribes.
     *
     * `handler` receives the raw `data` and the sender's verified `from` user id
     * (omitted for an anonymous sender). The topic is scoped to `options.shardKey`
     * (the default shard when omitted) — use the same shard you target with the
     * matching queries/mutations so members land on the same Durable Object.
     *
     * Security: a whisper topic is access-controlled only if the app declares an
     * `onWhisper` authorizer server-side (`@lunora/server`). Without one, the
     * topic's only boundary is the shard — any client that can open a socket to it
     * can join, read, and inject on any topic name. `from` is server-stamped and
     * unforgeable either way, but never trust a whisper's `data` as authorization,
     * and remember that even an authorized topic is transient awareness with no
     * durable trace: anything privileged belongs behind a query/mutation with RLS.
     *
     * A denied join is silent — whispers are never acked, so nothing distinguishes
     * "denied" from "nobody is whispering". Gate the UI on a query you can read a
     * verdict from, not on whether whispers arrive. `options.onError` receives the
     * refusals the shard does report: `NOT_IMPLEMENTED` for a topic its delivery
     * mode cannot serve, also handed to a listener that joins the topic after it, and
     * `TOO_MANY_WHISPER_TOPICS` when an `onWhisper` authorizer is declared and the
     * socket has used its 256 whisper authorizations (one per distinct topic joined and per distinct non-room topic
     * sent to; a room send is authorized on each message and takes none; a reconnect
     * resets them), which every topic on that shard receives. Joins past the 64-topic
     * membership limit are dropped without an error.
     *
     * Not available on a `crossTabSync` FOLLOWER tab — whisper frames are not
     * relayed over the cross-tab channel, so this throws `NOT_IMPLEMENTED`
     * there rather than registering a handler nothing can ever reach. See
     * {@link LunoraClientOptions.crossTabSync}.
     */
    public whisperSubscribe(
        topic: string,
        handler: (data: unknown, from?: string) => void,
        options: { onError?: SubscriptionErrorCallback; shardKey?: string } = {},
    ): Unsubscribe {
        this.assertLeaderOwnedSurface("whisperSubscribe");

        const key = connectionKey(options.shardKey);
        let byTopic = this.whisperHandlers.get(key);

        if (!byTopic) {
            byTopic = new Map();
            this.whisperHandlers.set(key, byTopic);
        }

        let registrations = byTopic.get(topic);
        const first = registrations === undefined;

        if (!registrations) {
            registrations = new Set();
            byTopic.set(topic, registrations);
        }

        // One record per call, so an unsubscribe removes only its own callbacks even when another
        // call on the topic passed the same handler or onError.
        const registration: WhisperRegistration = { handler, onError: options.onError };

        registrations.add(registration);

        this.ensureSocket(options.shardKey);

        // Only the first local handler for a topic sends the server join — later
        // handlers piggyback on the existing membership.
        if (first) {
            const conn = this.getConnection(options.shardKey);

            if (conn) {
                this.sendWhisperJoin(conn, key, topic);
            }
        } else {
            this.replayWhisperRefusal(key, topic, registration);
        }

        return () => {
            const stillByTopic = this.whisperHandlers.get(key);
            const stillRegistrations = stillByTopic?.get(topic);

            if (!stillRegistrations?.delete(registration) || stillRegistrations.size > 0) {
                return;
            }

            // Last handler for this topic on this shard: leave the topic and
            // prune the empty maps so the resubscribe set stays accurate.
            stillByTopic?.delete(topic);

            if (stillByTopic?.size === 0) {
                this.whisperHandlers.delete(key);
            }

            const conn = this.getConnection(options.shardKey);

            if (conn) {
                sendOn(conn, { topic, type: "whisper_unsubscribe" });
            }

            this.releaseWhisperJoin(key, topic);
            this.releaseIdleShard(options.shardKey);
        };
    }

    /**
     * Follow a live topic of a `defineLiveStream` stream over this client's WebSocket, instead of
     * an SSE connection (`connectLiveStream`). Joins the bare topic as a whisper member, then asks
     * the stream's control route (`/live/<stream>/control`) to grant this socket the topic, naming
     * the socket's connection id. A live publish reaches the socket only with both in place.
     *
     * The join needs the app's `onWhisper` approval, the same as any whisper join. The shard runs
     * the authorizer with `action: "subscribe"` on the bare topic, and a denied join is silent:
     * the shard acknowledges every join once processed, admitted or not, so the client cannot tell
     * a denial from a quiet topic. The grant is posted only after that acknowledgement (or after
     * `LIVE_CONTROL_TIMEOUT_MS` if it never arrives), so a publish cannot outrun the membership it
     * needs. A grant posted for a denied join still has no membership, so the shard relays no
     * `live` frame and `onEvent` never fires. An app that streams private data here must declare an
     * `onWhisper` that allows the topic; without one the join is open to any socket on the shard.
     *
     * Grants are re-issued on every reconnect, because each socket gets a new connection id.
     * A control call that fails is not retried here, so a failed grant delivers nothing. A refusal
     * (a 4xx other than 404 and 401) is final: the local grant is dropped, so a later subscribe can
     * be tried again, and `onError` is called with the status. A transient failure keeps the grant.
     *
     * The server can also end an open grant (`ctx.live.revoke`): the shard sends a `live_revoked`
     * frame, the grant and its join are dropped, and `onError` is called once with status `403` and
     * `code: "REVOKED"`. The grant is not re-issued on a reconnect.
     * @returns an unsubscribe function that revokes the grant and leaves the topic
     */
    public subscribeLiveTopic(options: {
        onError?: (error: LiveSocketSubscribeError) => void;
        onEvent: (payload: unknown) => void;
        shardKey?: string;
        stream: string;
        topic: string;
    }): Unsubscribe {
        const { onError, onEvent, shardKey, stream, topic } = options;

        // Refused before the join: an empty topic is never acknowledged, so its grant would wait out the timer.
        if (topic.length === 0) {
            throw new LunoraError("INTERNAL", "LunoraClient: subscribeLiveTopic needs a non-empty topic");
        }

        this.nextLiveSocketId += 1;

        const subscriptionId = `ws-live-${String(this.nextLiveSocketId)}`;
        const key = connectionKey(shardKey);
        const controlPath = `/live/${stream}/control`;
        // The membership join only: a live publish arrives as a `live` frame (see `dispatchLive`),
        // so a peer's whisper on this topic reaches no handler here.
        const leaveTopic = this.whisperSubscribe(topic, () => undefined, { shardKey });

        // Leaves the membership at most once, whether the grant is refused or its handle is released.
        let membership: (() => void) | undefined = leaveTopic;
        const release = (): void => {
            const leave = membership;

            membership = undefined;
            leave?.();
        };

        let grants = this.liveSocketGrants.get(key);

        if (grants === undefined) {
            grants = new Map();
            this.liveSocketGrants.set(key, grants);
        }

        grants.set(subscriptionId, { onError, onEvent, release, stream, topic });

        const connectionId = this.getConnection(shardKey)?.connectionId;

        if (connectionId !== undefined) {
            this.grantWhenJoined(shardKey, subscriptionId, connectionId);
        }

        let released = false;

        return () => {
            if (released) {
                return;
            }

            released = true;

            const current = this.liveSocketGrants.get(key);
            // A grant the shard refused was already dropped locally, so there is nothing to revoke.
            const wasGranted = current?.delete(subscriptionId) === true;

            if (current?.size === 0) {
                this.liveSocketGrants.delete(key);
            }

            const liveConnectionId = this.getConnection(shardKey)?.connectionId;

            if (wasGranted && liveConnectionId !== undefined) {
                this.postLiveControl(controlPath, shardKey, { action: "unsubscribe", connectionId: liveConnectionId, stream, subscriptionId, topic });
            }

            release();
        };
    }

    /**
     * Broadcast an ephemeral `data` payload to the other members of a whisper
     * `topic` on `options.shardKey`'s shard. Fire-and-forget: the frame is
     * dropped when the shard socket isn't open (whispers are transient, never
     * queued), and the server silently drops it if the sender exceeds its
     * whisper rate budget. The sender never receives its own whisper. Omitting
     * `data` delivers JSON `null` to receivers (not `undefined`).
     *
     * Returns `true` when the frame was handed to an open socket, `false` when it
     * was dropped, so a caller that must not lose a message (one sent right after
     * connecting, before the socket opens) can detect the drop and retry.
     *
     * That best-effort drop is for a socket that is momentarily down. A
     * `crossTabSync` FOLLOWER tab has no socket and never will (see
     * {@link LunoraClientOptions.crossTabSync}), so every whisper from it would
     * be dropped forever — it throws `NOT_IMPLEMENTED` instead.
     *
     * A send the app's `onWhisper` authorizer denies is dropped the same silent
     * way, for the same reason: there is no ack frame to report it on. See
     * {@link whisperSubscribe} for the security model.
     */
    public whisper(topic: string, data?: unknown, options: { shardKey?: string } = {}): boolean {
        this.assertLeaderOwnedSurface("whisper");

        // Wire-encode before send so `bigint`/bytes payloads survive (raw
        // `JSON.stringify` would throw on a bigint). The shard relays the
        // encoded value verbatim and the receiving client `decodeWire`s it —
        // `encodeWire` is identity for JSON-safe data, so this stays
        // backward-compatible with older shards/clients. Omitted `data`
        // becomes an explicit `null` (the documented receiver contract).
        // eslint-disable-next-line unicorn/no-null -- an omitted whisper body is delivered as an explicit JSON `null`, never `undefined`
        return this.sendEncodedWhisper(topic, encodeCallArgs(data ?? null, `whisper data for topic '${topic}'`), options);
    }

    /**
     * Join a `defineRoom` room from the client: subscribe to the room's server
     * dispatches and send typed messages to it. A thin, typed wrapper over
     * {@link whisperSubscribe} / {@link whisper} on the room's topic
     * (`room:<name>`, the topic the shard resolves to the room's handler).
     *
     * The room is passed as its generated reference, so `onMessage` and `send` are
     * typed from the room's own message validator:
     *
     * ```ts
     * import { rooms } from "./_generated/api";
     *
     * const chat = client.connectRoom(rooms.chat, {
     *     onMessage: (message) => append(message.text),
     * });
     * chat.send({ text: "hello" });
     * chat.close();
     * ```
     *
     * `onMessage` receives what the room's server handler broadcasts (via its
     * `socket.broadcast`), NOT the sender's own raw send — the handler is
     * authoritative. Returns a handle with `send` and `close`.
     */
    public connectRoom<Message>(
        room: RoomRef<Message>,
        handlers: { onError?: SubscriptionErrorCallback; onMessage: (message: Message) => void },
        options: { shardKey?: string } = {},
    ): { close: () => void; send: (message: Message) => boolean } {
        const topic = `room:${room.name}`;
        const unsubscribe = this.whisperSubscribe(
            topic,
            (data) => {
                handlers.onMessage(data as Message);
            },
            { onError: handlers.onError, shardKey: options.shardKey },
        );
        let closed = false;
        // Sends made before the socket is open are held here and flushed, in order, when
        // the connection reports connected. Bounded: past the cap a send is refused.
        // Held as encoded snapshots, taken at send time: a later mutation of the caller's object
        // cannot change what goes out, and an unencodable payload was refused to the caller already.
        const pending: unknown[] = [];
        const reset = (): void => {
            pending.length = 0;
        };
        const flush = (): void => {
            // Nothing is sent until the socket is admitted: confirmed, and rejoined.
            while (pending.length > 0 && this.roomSendsAdmitted(options.shardKey)) {
                if (!this.sendEncodedWhisper(topic, pending[0], options)) {
                    return;
                }

                pending.shift();
            }
        };
        // Flushed from the shard's own open handler, which runs after the room is rejoined: a
        // send can never reach the server ahead of its `whisper_subscribe`. The aggregate
        // connection status is not used, since it can change before that rejoin is sent.
        const flushKey = connectionKey(options.shardKey);
        const flushers = this.roomFlushes.get(flushKey) ?? new Set<() => void>();

        flushers.add(flush);
        this.roomFlushes.set(flushKey, flushers);
        // A change of identity drops what was queued under the previous one.
        this.roomIdentityResets.add(reset);

        return {
            close: () => {
                closed = true;
                pending.length = 0;
                flushers.delete(flush);

                if (flushers.size === 0) {
                    this.roomFlushes.delete(flushKey);
                }

                this.roomIdentityResets.delete(reset);
                unsubscribe();
            },
            // `true` when the message was sent now or queued for the connection; `false`
            // when the handle is closed or the queue is full.
            send: (message: Message) => {
                // A closed handle, or a closed client (whose sockets never reopen), accepts nothing.
                // Without a WebSocket implementation no socket can ever open, so nothing is queued.
                if (closed || this.closed || this.WebSocketImpl === undefined) {
                    return false;
                }

                // Encode now, to the caller: an unencodable payload throws here instead of being
                // accepted, and the held copy is a snapshot the caller can no longer change.
                const wire: unknown = encodeCallArgs(message, `room message for '${topic}'`);
                // `structuredClone` is absent on some runtimes (React Native/Hermes). The wire value is
                // JSON-safe by construction, so a JSON round-trip is an exact copy there.
                const encoded: unknown =
                    typeof structuredClone === "function"
                        ? structuredClone(wire)
                        : // eslint-disable-next-line unicorn/prefer-structured-clone -- fallback for runtimes without structuredClone; the input is JSON-safe
                          JSON.parse(JSON.stringify(wire));

                flush();

                if (pending.length === 0 && this.roomSendsAdmitted(options.shardKey) && this.sendEncodedWhisper(topic, encoded, options)) {
                    return true;
                }

                if (pending.length >= ROOM_PENDING_LIMIT) {
                    return false;
                }

                pending.push(encoded);

                return true;
            },
        };
    }

    /**
     * Open a `defineWebSocket` route: a dedicated socket at the route's declared
     * `path`, typed `send`/`onMessage` like a query's args/result. `path` is the
     * exact path the server declared (`defineWebSocket({ path: "/chat", … })`).
     *
     * `Message` is the route's message type. Codegen does NOT yet infer it from
     * the route's validator, so pass it explicitly (or rely on a route-typed
     * wrapper in your app):
     *
     * ```ts
     * const chat = client.connectWebSocket<{ text: string }>("/chat", {
     *     onMessage: (message) => append(message.text),
     *     onOpen: () => chat.send({ text: "hello" }),
     * });
     * // …once the view goes away:
     * chat.close();
     * ```
     *
     * Send from `onOpen` (or later): a `send` made before the socket opens is dropped.
     *
     * The socket carries the browser's session cookie, or an `Authorization` header
     * where the client can set one, and either establishes a user. A route declared `auth: true` on
     * the server refuses a socket with no verified session. The `wsToken` is
     * sent only on shard sockets, in their first `connect` frame; a route socket
     * has no `connect` frame, so `wsToken` does not authenticate it. The `wsTicket`
     * (`?token=`, see {@link setWsTicket}) is an ephemeral admin credential
     * appended to the URL, and it does not sign a user in to a route, so a
     * private route needs a verified session from the cookie or an `Authorization`
     * header. Reconnects with the
     * client's configured backoff. `onMessage` receives what the route's server
     * handler sent (via its `socket.send`/`socket.broadcast`), never the sender's
     * own raw frame — the handler is authoritative. Returns a handle with `send`
     * and `close`; a `send` while the socket is not open is dropped (the channel
     * is transient, like a whisper).
     */
    public connectWebSocket<Message>(
        path: string,
        handlers: { onClose?: () => void; onMessage: (message: Message) => void; onOpen?: () => void },
        options: { shardKey?: string } = {},
    ): { close: () => void; send: (message: Message) => void } {
        this.assertLeaderOwnedSurface("connectWebSocket");

        if (this.WebSocketImpl === undefined || this.closed) {
            return { close: () => undefined, send: () => undefined };
        }

        const notify = (callback: (() => void) | undefined): void => {
            try {
                callback?.();
            } catch (error) {
                // eslint-disable-next-line no-console -- a route callback throwing must not unwind into the host's event loop
                console.error("[lunora] socket route handler threw", error);
            }
        };

        // An accepted upgrade is not yet proof of a usable socket: the shard can still drop it (an expired identity) right after.
        // The backoff resets only once the socket has stayed open for the stability window, as the main connection does.
        let stableTimer: ReturnType<typeof setTimeout> | undefined;

        const channel = this.openSupplementarySocket(this.supplementaryUrl(path), {
            offerBearer: true,
            onClose: () => {
                clearTimeout(stableTimer);
                notify(handlers.onClose);
            },
            onMessage: (event: MessageEvent) => {
                let frame: { data?: unknown; type?: string };

                try {
                    frame = JSON.parse(typeof event.data === "string" ? event.data : "") as { data?: unknown; type?: string };
                } catch {
                    // A non-JSON frame (the keepalive pong, for one) is dropped.
                    return;
                }

                if (frame.type === "message") {
                    // A payload frame is proof of a live, ACCEPTED socket —
                    // reset the backoff so a rejected `auth: true` upgrade
                    // backs off instead of reconnecting at the initial delay
                    // forever.
                    channel.resetBackoff();
                    notify(() => {
                        handlers.onMessage(decodeWire(frame.data) as Message);
                    });
                }
            },
            onOpen: () => {
                // A route that stays open but quiet must not keep doubling its reconnect delay, so a stable socket
                // restarts the backoff even with no payload frame.
                clearTimeout(stableTimer);

                const opened = channel.socket();

                stableTimer = setTimeout(() => {
                    if (channel.socket() === opened) {
                        channel.resetBackoff();
                    }
                }, SOCKET_STABLE_MS);
                notify(handlers.onOpen);
            },
            shardKey: options.shardKey,
        });

        return {
            close: () => {
                clearTimeout(stableTimer);
                channel.close();
            },
            send: (message: Message) => {
                // Encoding runs outside the send guard: an unencodable payload is the caller's
                // error and must surface, not vanish as if the socket had dropped.
                const payload = JSON.stringify(encodeCallArgs(message, `socket message for '${path}'`));
                const socket = channel.socket();

                if (socket === undefined) {
                    return;
                }

                try {
                    socket.send(payload);
                } catch {
                    // A send race against a closing socket is harmless — the close
                    // handler tears the connection down and reconnects.
                }
            },
        };
    }

    /**
     * Subscribe to token-expiry events: invoked whenever the server drops a
     * shard socket because the connection's credential lapsed (close code
     * `4001`) or the server refused the session credential (close code `4003`,
     * notified once per credential). The client already reconnects automatically
     * (re-resolving identity from the cookie/token in effect); use this to refresh a
     * short-lived token first — e.g. call {@link setWsToken} / {@link setAuthToken}
     * with a freshly minted one. Returns an unsubscribe function.
     *
     * Also fired, once per credential, when a queued write's replay is refused
     * `TOKEN_EXPIRED` / `UNAUTHENTICATED`. The write is held for the refresh, and
     * survives it only if the identity is keyed on a `subject`: pass the same user
     * id with the new token, `setAuthToken(freshToken, user.id)` (or have passed
     * it before — the subject is sticky). With no subject the identity is the
     * token hash, so a refresh cannot be told from an account switch and the held
     * writes are rejected `OFFLINE_IDENTITY_CHANGED`. A cookie session has no
     * token to replace: renew the cookie, and the held write is re-sent on a
     * backoff with it.
     */
    public onTokenExpired(listener: () => void): Unsubscribe {
        return this.tokenExpiredListeners.add(listener);
    }

    // --- Connection status --------------------------------------------------

    /**
     * Current aggregate live-socket status across all shard connections. See
     * {@link ConnectionStatus}.
     */
    public connectionStatus(): ConnectionStatus {
        return this.computeStatus();
    }

    /**
     * Subscribe to aggregate connection-status changes. Invokes `listener`
     * immediately with the current status, then on every transition. Returns an
     * unsubscribe function.
     */
    public onConnectionStatus(listener: (status: ConnectionStatus) => void): Unsubscribe {
        const unsubscribe = this.statusListeners.add(listener);

        listener(this.computeStatus());

        return unsubscribe;
    }

    /**
     * Current status of the one socket for `shardKey` (`undefined` and `""` are the same shard). `"idle"` when
     * the client holds no connection for it, or released it for a hidden tab (`releaseHiddenAfterMs`). Unlike
     * {@link connectionStatus}, a drop on this shard shows here even while another shard's socket stays open.
     */
    public shardConnectionStatus(shardKey?: string): ConnectionStatus {
        return this.computeShardStatus(shardKey ?? "");
    }

    /**
     * Subscribe to one shard's connection-status changes (see {@link shardConnectionStatus}). Invokes `listener`
     * immediately with the current status, then on every transition of that shard only. Returns an unsubscribe
     * function.
     */
    public onShardConnectionStatus(shardKey: string | undefined, listener: (status: ConnectionStatus) => void): Unsubscribe {
        const key = shardKey ?? "";
        let listeners = this.shardStatusListeners.get(key);

        if (listeners === undefined) {
            listeners = new Listeners<ConnectionStatus>();
            this.shardStatusListeners.set(key, listeners);
            this.lastShardStatus.set(key, this.computeShardStatus(key));
        }

        const remove = listeners.add(listener);
        const registry = listeners;

        listener(this.computeShardStatus(key));

        return () => {
            remove();

            if (registry.size === 0 && this.shardStatusListeners.get(key) === registry) {
                this.shardStatusListeners.delete(key);
                this.lastShardStatus.delete(key);
            }
        };
    }

    /**
     * Whether the client is caught up: a live connection, every subscription
     * answered by the server, and no write waiting in the offline queue. Use this
     * rather than `connectionStatus() === "connected"` for a "synced" indicator —
     * that reads `"connected"` the moment a socket opens, while subscriptions still
     * have no data and queued writes are still waiting to go out.
     *
     * Over the HTTP polling fallback (judged per shard, so one polling shard does
     * not wait on an ack while another holds an open socket), and on a cross-tab
     * follower (neither sees server acknowledgements), a subscription counts as
     * answered once the current connection has delivered a value for it; a
     * hydrated cache does not.
     * A write counts as pending from the moment it is queued until the server
     * settles it, including while its replay request is on the wire.
     */
    public syncStatus(): SyncStatus {
        const connection = this.computeStatus();
        const follower = this.tabCoordinator !== undefined && !this.tabCoordinator.isLeader();
        let pendingSubscriptions = 0;

        for (const state of this.subscriptions.all()) {
            // Nobody waits on a warm query's answer.
            if (this.warmQueries.has(state)) {
                continue;
            }

            // Neither the polling fallback nor a follower tab sees a server `ack`; a delivered value is the evidence
            // there is. Judged per shard: one shard may poll while another holds an open socket.
            const ackless = follower || this.connectionGateState(state.shardKey).polling;

            // `acked` is no evidence there: a mirrored `settled` frame sets it without delivering a value.
            if (!(ackless ? state.valueReceived : state.ack === "acked")) {
                pendingSubscriptions += 1;
            }
        }

        for (const state of this.shapeSubscriptions.values()) {
            if (!state.answered) {
                pendingSubscriptions += 1;
            }
        }

        // A write the flush has sent and not yet settled is still on the wire; `size` alone reads 0 for the whole round trip.
        const pendingWrites = this.offlineQueue.size + this.offlineQueue.replaying;

        return { connection, pendingSubscriptions, pendingWrites, synced: isLiveStatus(connection) && pendingSubscriptions === 0 && pendingWrites === 0 };
    }

    /**
     * Subscribe to {@link syncStatus} changes. Invokes `listener` immediately with
     * the current value, then whenever the connection status, the number of
     * unanswered subscriptions or the number of unsettled writes (queued, or
     * being replayed) changes. Returns an unsubscribe function.
     */
    public onSyncStatus(listener: (status: SyncStatus) => void): Unsubscribe {
        const unsubscribe = this.syncStatusListeners.add(listener);
        const status = this.syncStatus();

        // `emitSyncStatus` computes nothing while nobody listens, so what it remembered may be stale.
        this.lastSyncStatus = status;
        listener(status);

        return unsubscribe;
    }

    /**
     * Number of offline writes waiting in the built-in queue to be sent — the
     * depth for a "N changes waiting to sync" indicator. Counts writes that are
     * queued (offline / mid-reconnect), not ones already in flight on the wire.
     * A `@lunora/db` app whose writes ride the unified outbox should read
     * `LunoraDb.pendingCount()` instead (this counts only the built-in queue).
     */
    public pendingCount(): number {
        return this.offlineQueue.size;
    }

    /**
     * A point-in-time snapshot of everything the sync engine believes right now:
     * per-shard sockets and watermarks, every live query and shape subscription with
     * its cursor and ack state, and the offline-queue depth.
     *
     * This exists because the alternative is `console.log`. When an optimistic
     * overlay doesn't clear, the questions are always the same — *is the socket open?
     * what watermark has the server confirmed for this shard? has this shape been
     * poked since my write? is anything stuck in the queue?* — and none of them were
     * answerable from outside the client, so every adopter ends up instrumenting the
     * library by hand or building a bespoke policy layer around a symptom.
     *
     * Read it from a devtools console, log it next to a bug report, or render it in a
     * debug panel. Pull-only and allocation-cheap; nothing here is reactive, so poll
     * it or read it on demand.
     *
     * ```ts
     * const { shards, subscriptions } = client.debug();
     * // shards: [{ shardKey: "user-1", wsState: "open", confirmedMutationWatermark: 42, … }]
     * ```
     */
    public debug(): ClientDebugSnapshot {
        const shards: ClientDebugShard[] = [];
        // `clientWatermarks` is nested by identity then bucket — only surface the
        // CURRENT identity's bucket map, never another identity's cached
        // watermarks (a previous identity's watermark leaking into this
        // snapshot would be a correctness regression, not a cosmetic one).
        const currentWatermarks = this.clientWatermarks.get(this.identityFingerprint() ?? "");
        const shardKeys = new Set<string>([...this.connections.keys(), ...(currentWatermarks?.keys() ?? [])]);

        for (const key of shardKeys) {
            const conn = this.connections.get(key);

            shards.push({
                confirmedMutationWatermark: currentWatermarks?.get(key) ?? 0,
                hasSocket: conn?.socket !== undefined,
                shardKey: key === "" ? undefined : key,
                wasEverConnected: conn?.wasEverConnected ?? false,
                wsState: conn?.wsState ?? "idle",
            });
        }

        const subscriptions: ClientDebugSubscription[] = this.subscriptions.all().map((state) => {
            return {
                acked: state.ack === "acked",
                functionPath: state.fn.__lunoraRef,
                id: state.id,
                kind: "query",
                lastMutationId: state.lastMutationId,
                // A non-empty layer stack IS the "why is my optimistic row still here"
                // answer, so it is the one count worth surfacing per subscription.
                pendingOptimisticLayers: state.optimisticLayers.length,
                serverCursor: state.serverCursor,
                shardKey: state.shardKey,
                subscriberCount: state.callbacks.size,
            };
        });

        for (const state of this.shapeSubscriptions.values()) {
            subscriptions.push({
                // A shape has no separate ack frame; the first poke applied on this
                // connection means the server has served it.
                acked: state.answered,
                functionPath: `shape:${state.name}`,
                id: state.id,
                kind: "shape",
                lastMutationId: state.lastMutationId,
                pendingOptimisticLayers: 0,
                rowCount: state.rows.size,
                serverCursor: state.serverCursor,
                shardKey: state.shardKey,
                subscriberCount: state.callbacks.size,
            });
        }

        return {
            clientId: this.clientId,
            closed: this.closed,
            connectionStatus: this.computeStatus(),
            pendingWrites: this.offlineQueue.size,
            shards: shards.toSorted((a, b) => (a.shardKey ?? "").localeCompare(b.shardKey ?? "")),
            subscriptions: subscriptions.toSorted((a, b) => a.functionPath.localeCompare(b.functionPath)),
        };
    }

    /**
     * Subscribe to changes in {@link pendingCount}. Invokes `listener` immediately
     * with the current count, then whenever the queue depth changes (a write is
     * enqueued, flushed, or discarded). Returns an unsubscribe function.
     */
    public onPendingChange(listener: (pending: number) => void): Unsubscribe {
        const unsubscribe = this.pendingChangeListeners.add(listener);

        listener(this.offlineQueue.size);

        return unsubscribe;
    }

    /**
     * Subscribe to terminal verdicts for offline-queued mutations. The listener
     * fires once per queued write that commits or is rejected — including a write
     * restored from durable storage after a reload, whose original `mutation()`
     * Promise no longer exists (`hadAwaiter: false`), and a write the queue
     * evicts on overflow or discards on an identity change. This is the durable
     * channel for surfacing a rolled-back optimistic write to the UI; an online
     * mutation that never queued still surfaces through the Promise `mutation()`
     * returns. The listener is NOT invoked on registration, with one exception: the
     * first listener that is still registered a turn later is handed the writes dropped while the
     * queue hydrated (`OFFLINE_VERSION_STALE`, `OFFLINE_DECRYPT_FAILED`) before any listener was,
     * the first hundred of them. Returns an unsubscribe function. See {@link MutationSettledEvent}.
     */
    public onMutationSettled(listener: (event: MutationSettledEvent) => void): Unsubscribe {
        const remove = this.mutationSettledListeners.add(listener);
        let active = true;

        // A turn later, so a listener that unsubscribes itself already has the function to do so, and one that is gone
        // by then (a strict-mode effect mounts, cleans up and mounts again in one task) leaves them for the next.
        queueMicrotask(() => {
            const held = this.heldSettled;

            if (active && held !== undefined) {
                this.heldSettled = undefined;

                for (const event of held) {
                    try {
                        listener(event);
                    } catch {
                        /* listener threw — ignore */
                    }
                }
            }
        });

        return () => {
            active = false;
            remove();
        };
    }

    /**
     * The `WebSocket` implementation this client was constructed with (an
     * explicit `options.WebSocket`, or the ambient global on platforms that have
     * one) — `undefined` if neither is available. This is the seam a feature
     * that opens its OWN socket outside the client's multiplexed connection
     * (e.g. a voice-agent hook) should default to, instead of reaching for
     * `globalThis.WebSocket` directly: on React Native the client wraps this
     * constructor to inject the auth-headers factory's credential onto the
     * upgrade request (`createLunoraClient`'s `withAuthWebSocket`), which a raw
     * `new globalThis.WebSocket(url)` would silently bypass.
     *
     * A socket to this client's own WebSocket host over the same transport
     * security, constructed without its own subprotocols, offers this client's
     * bearer the way the client's sockets do (see `authTokenOnUpgrade`), read at
     * construction so it is the token current when the socket opens. Any other
     * host, or a plaintext `ws:` socket beside a `wss:` endpoint, gets its
     * arguments untouched: the bearer is a Lunora credential.
     */
    public getWebSocketImpl(): typeof WebSocket | undefined {
        const { WebSocketImpl } = this;

        if (WebSocketImpl === undefined) {
            return undefined;
        }

        const isSecure = (url: URL): boolean => url.protocol === "wss:" || url.protocol === "https:";
        const own = parseSocketUrl(this.wsUrl);
        const isOwnEndpoint = (url: string | URL): boolean => {
            const target = parseSocketUrl(String(url));

            return target.host === own.host && isSecure(target) === isSecure(own);
        };
        // React Native's constructor takes a third `{ headers }` argument, forwarded as given.
        const Construct = WebSocketImpl as unknown as new (url: string | URL, protocols?: string | string[], ...rest: unknown[]) => WebSocket;

        return new Proxy(WebSocketImpl, {
            construct: (_target, [url, protocols, ...rest]: [string | URL, (string | string[])?, ...unknown[]]) =>
                new Construct(url, protocols ?? (isOwnEndpoint(url) ? this.upgradeProtocols() : undefined), ...rest),
        });
    }

    /**
     * `true` while {@link LunoraClientOptions.crossTabSync} is on and this tab
     * is not the elected leader, including the election window before it knows
     * whether another tab leads. Such a tab holds no socket: its subscriptions
     * see only the frames the leader relays for queries the leader holds too,
     * so a read that must resolve goes over HTTP instead of waiting on a push.
     */
    public isCrossTabFollower(): boolean {
        return this.tabCoordinator !== undefined && !this.tabCoordinator.isLeader();
    }

    /**
     * Whether a live query on `shardKey` can expect its value to be pushed: by a
     * socket that is open or still on its first connect attempt, or by the
     * polling fallback. `false` once a connect attempt has failed to reach `open`
     * since the socket last did and polling is not delivering instead, where a
     * read that must resolve should go over HTTP rather than wait on a push. A
     * shard with no connection yet expects one: subscribing opens it.
     */
    public expectsPush(options: { shardKey?: string } = {}): boolean {
        const conn = this.getConnection(options.shardKey);

        if (conn === undefined || conn.wsState === "open") {
            return true;
        }

        // Released for a hidden tab: no socket and no reconnect is coming, so nothing will be pushed until it reopens.
        if (conn.parked === true) {
            return false;
        }

        return conn.polling.isPolling() || !conn.polling.hasFailedOpen();
    }

    // --- Client Query (local state) ----------------------------------------

    /**
     * Read the current value for a {@link ClientQueryRef}. Returns
     * `ref.defaultValue` when no value has been explicitly set.
     */
    public getClientQuery<T>(ref: ClientQueryRef<T>): T {
        return this.clientQueryStore.get(ref);
    }

    /**
     * Set a new value for `ref` and notify every subscriber. Pass `undefined`
     * to reset the slot to `ref.defaultValue`.
     */
    public setClientQuery<T>(ref: ClientQueryRef<T>, value: T): void {
        this.clientQueryStore.set(ref, value);
    }

    /**
     * Subscribe to changes for `ref`. The callback is NOT invoked on
     * registration — call {@link getClientQuery} for the current value.
     * Returns an unsubscribe function.
     */
    public subscribeClientQuery(ref: ClientQueryRef, callback: (value: unknown) => void): Unsubscribe {
        return this.clientQueryStore.subscribe(ref, callback);
    }

    /**
     * Reset a {@link ClientQueryRef} to its default value, notifying every
     * subscriber. Equivalent to `setClientQuery(ref, ref.defaultValue)` but
     * removes the stored entry so a future {@link getClientQuery} returns
     * the default rather than an explicitly-set value.
     */
    public resetClientQuery(ref: ClientQueryRef): void {
        this.clientQueryStore.reset(ref);
    }

    /**
     * Capture a snapshot of the current live query value at call time and
     * produce a `() => boolean` precondition that compares it against the
     * value at replay time (on queue drain / reconnect).
     *
     * Delegates to {@link createSnapshotPrecondition} with this client bound —
     * no need to pass `client` explicitly. The comparison semantics (including
     * how an absent subscription is treated) live there, in one place.
     * @example
     * ```ts
     * client.mutation(api.todos.update, { id, text }, {
     *   precondition: client.snapshotPrecondition(api.todos.list, { userId }),
     * });
     * ```
     */
    public snapshotPrecondition(functionRef: FunctionReference, args: Record<string, unknown>, shardKey?: string): () => boolean {
        return createSnapshotPrecondition(this, functionRef, args, shardKey);
    }

    // --- Hydration helpers --------------------------------------------------

    /**
     * Resolves once the durable read cache has been loaded into memory. When
     * `hydrateOnStart` is not configured or no query cache adapter is active,
     * returns an already-resolved promise so callers can always await it
     * unconditionally.
     *
     * Framework adapters (React, Vue, etc.) use this to gate the first
     * (enabled) render of a live query behind hydration, so the user sees
     * cached data instead of an undefined flash before the socket round-trip.
     */
    public whenReady(options: { signal?: AbortSignal } = {}): Promise<void> {
        // The shared promise itself when there is nothing to abort: a caller may rely on its identity.
        return options.signal === undefined ? this.readyPromise : raceAbort(this.readyPromise, options.signal);
    }

    /**
     * Synchronously reports whether {@link whenReady} has already resolved (the
     * durable read cache is loaded, or none is configured). Framework adapters
     * read this to seed the hydration-gate state on the first render without
     * awaiting, then subscribe via {@link whenReady} for the pending case.
     */
    public get isReady(): boolean {
        return this.readyResolved;
    }

    /**
     * Synchronously peek at a value the durable read cache loaded for the given
     * function path + args + shard key. Returns `undefined` when:
     *
     * - No query cache adapter is configured.
     * - Hydration hasn't completed yet (race — await {@link whenReady} first).
     * - The cached value's identity fingerprint doesn't match the current auth.
     *
     * Unlike the internal {@link takeHydratedCache}, this is a READ-ONLY peek:
     * the cached entry stays in `hydratedQueryCache` so the subscription created
     * later by {@link subscribe} consumes it normally.
     */
    public peekHydratedQuery(functionPath: string, args: Record<string, unknown>, shardKey?: string): unknown {
        return this.peekHydratedQueryByKey(functionPath, stableWireKey(args), shardKey);
    }

    /**
     * Same lookup as {@link peekHydratedQuery} for a caller that already holds the
     * `stableWireKey`-encoded args string, so the args are not canonicalised again.
     */
    public peekHydratedQueryByKey(functionPath: string, argsKey: string, shardKey?: string): unknown {
        return this.peekHydratedEntry(functionPath, argsKey, shardKey)?.value;
    }

    /**
     * Peek at the **current live value** of an active subscription, reporting
     * whether one exists at all rather than just its value. `present` is `false`
     * when no subscription is open for the given `(functionPath, args, shardKey)`;
     * `value` is the subscription's `lastValue`, which includes any optimistic
     * overlay. `answered` is `false` while an open subscription holds no answer
     * (never answered, or blanked by a cold reconnect), when `value` is absence
     * rather than evidence.
     *
     * The two are separate because a caller like the snapshot precondition has to
     * tell "no subscription is active, so this read knows nothing" apart from
     * "the subscription is active and its value is `undefined`" — collapsing both
     * into a bare `undefined` return makes an unmounted component look like a
     * changed value, and drops the queued write.
     *
     * Unlike {@link peekHydratedQuery} (which reads from the durable read cache
     * and is independent of active subscriptions), this reflects the current
     * in-memory state of an already-opened subscription.
     */
    public peekActiveQuerySnapshot(
        functionPath: string,
        args: Record<string, unknown>,
        shardKey?: string,
    ): { answered: boolean; awaitingSnapshot: boolean; present: boolean; value: unknown } {
        const key = SubscriptionRegistry.key(functionPath, args, shardKey);
        const state = this.subscriptions.get(key);

        return {
            // False for a subscription holding no answer: never answered, or blanked by a cold reconnect. Its `value` is then absence, not evidence.
            answered: state !== undefined && (state.lastValue !== undefined || state.ack === "acked" || state.valueReceived),
            // A `resnapshot` marked `value` stale: a new consumer is not handed it (see `replayableValue`), but a write precondition still compares against it.
            awaitingSnapshot: state?.awaitingSnapshot === true,
            present: state !== undefined,
            value: state?.lastValue,
        };
    }

    /**
     * Where the value of a live query comes from, read without subscribing: the open
     * subscription's own provenance, else `cached` for a value the read cache holds under
     * the current identity, else `loading`. For a framework adapter that learns its value
     * only after it has rendered once and would otherwise flash `loading` over a cached one.
     */
    public peekQueryProvenance(functionPath: string, args: Record<string, unknown>, shardKey?: string): QueryProvenance {
        const argsKey = stableWireKey(args);
        const state = this.subscriptions.get(SubscriptionRegistry.key(functionPath, args, shardKey));

        if (state !== undefined) {
            return provenanceOf(state);
        }

        const entry = this.peekHydratedEntry(functionPath, argsKey, shardKey);

        return entry === undefined ? LOADING : cachedProvenance(entry.ts);
    }

    // --- RPC ---------------------------------------------------------------

    public async query<F extends FunctionReference>(
        function_: F,
        args: ArgsOf<F>,
        options: { shardKey?: string; signal?: AbortSignal } = {},
    ): Promise<ReturnOf<F>> {
        this.assertOpen();

        return (await this.rpc(function_.__lunoraRef, args as Record<string, unknown>, options.shardKey, {
            attachBookmark: true,
            signal: options.signal,
        })) as ReturnOf<F>;
    }

    /**
     * Batch several independent calls into ONE round trip (plan 088). Each call is
     * dispatched server-side exactly as an individual RPC — per-shard
     * authorization, `(identity, mutationId)` idempotency, and custom-mutator
     * watermark ordering are all preserved — and the worker splits the batch by
     * shard so calls to different shards fan out to their own DOs. Results are
     * demuxed back in input order; a failing call does NOT fail the batch (its
     * slot carries `{ ok: false, error }`, with `.code`/`.data` reconstructed like
     * a single call). Args/results ride the value codec (bytes/bigint survive).
     *
     * No promise pipelining and no capability passing — a call's args cannot
     * reference another call's result (see plan 088 §fence; capabilities are
     * incompatible with DO hibernation).
     *
     * The whole exchange, response body included, is bounded by
     * {@link LunoraClientOptions.rpcTimeoutMs}, rejecting with a retryable
     * {@link TransportError}. A function's kind is a type-level phantom with no
     * runtime marker, so unlike {@link action} a batched call cannot be exempted:
     * call a long-running action through `action()` instead.
     */
    public async batch(calls: ReadonlyArray<{ args?: Record<string, unknown>; fn: FunctionReference; shardKey?: string }>): Promise<BatchSlot[]> {
        return withinRpcDeadline(this.rpcTimeoutMs, undefined, async (signal) => this.sendBatch(calls, signal));
    }

    /* eslint-disable jsdoc/check-indentation, no-secrets/no-secrets -- intentional bullet list; the back-ticked `Promise<ReturnOf<F>>` type is prose, not a credential */

    /**
     * Invoke a mutation. Errors propagate as rejections.
     *
     * Offline-queue semantics: a mutation is queued (and replayed on reconnect)
     * only when the targeted shard's socket was open at least once already
     * (`wasEverConnected`), so the registry / resubscribe handshake has run.
     * Mutations issued before the very first WS connect to a shard fail fast.
     * Opt into queueing-before-first-connect via
     * `OfflineQueueOptions.queueBeforeFirstConnect`. Pass `onlineOnly: true` to
     * refuse a write instead of queueing it — see {@link MutationCallOptions.onlineOnly}.
     *
     * **Return-value caveat — the queued paths do not carry the server's result.**
     * The declared `Promise<ReturnOf<F>>` only holds when the write goes straight
     * to the server. Once a write is queued:
     *
     * - with a durable `outbox` configured, this resolves **immediately with
     *   `undefined`** (typed as `ReturnOf<F>`) the moment the write is handed to
     *   the outbox — the replay happens later, out of band, with no awaiter;
     * - with the built-in offline queue, it stays pending until the replay lands
     *   and then resolves with the replayed call's value.
     *
     * So `const id = await client.mutation(api.todos.create, …)` is `undefined`
     * for every write issued while offline under an outbox. Generate ids
     * client-side (or read them back from a subscription) rather than depending
     * on a mutation's return value in an offline-capable app —
     * {@link LunoraClient.importRows} documents the same caveat for its counts.
     */
    /* eslint-enable jsdoc/check-indentation, no-secrets/no-secrets */
    public async mutation<F extends FunctionReference>(
        function_: F,
        args: ArgsOf<F>,
        options: MutationCallOptions<unknown, unknown, ArgsOf<F>> & OnlineOnlyOption<F> = {},
    ): Promise<ReturnOf<F>> {
        // Checked before anything starts: an aborted call applies no optimistic patch and sends nothing.
        if (options.signal?.aborted) {
            throw abortReason(options.signal);
        }

        const { value } = await raceAbort(this.runMutation(function_, args, options), options.signal);

        return value;
    }

    /**
     * Whether a {@link mutation} on `shardKey` would be queued (offline queue or
     * durable outbox) rather than fail when the network is down. `false` before
     * the shard's first connect (unless `queueBeforeFirstConnect` is set) and on
     * a client with no WebSocket. A caller that wants to hold a write until the
     * network returns must do so itself when this is `false`.
     */
    public canQueueOffline(shardKey?: string): boolean {
        const { wasEverConnected } = this.connectionGateState(shardKey);

        return this.WebSocketImpl !== undefined && (wasEverConnected || this.offlineQueue.queueBeforeFirstConnect);
    }

    public async action<F extends FunctionReference>(function_: F, args: ArgsOf<F>, options: ActionCallOptions = {}): Promise<ReturnOf<F>> {
        this.assertOpen();

        // Both flags, because an action is the one entry point that does both
        // jobs: it reads through `ctx.runQuery` and writes through
        // `ctx.runMutation`. `query()` attaches and `mutation()` captures; this
        // passed neither, so an action writing through a `.global()` / D1 table
        // left `this.bookmark` untouched and the very next `query()` attached a
        // pre-action bookmark — answerable by a replica that predates the write.
        // The worker forwards an inbound `x-d1-bookmark` and returns one on this
        // route, so nothing upstream was compensating.
        return (await this.rpc(function_.__lunoraRef, args as Record<string, unknown>, options.shardKey, {
            attachBookmark: true,
            captureBookmark: true,
            signal: options.signal,
            unbounded: true,
        })) as ReturnOf<F>;
    }

    /**
     * Bulk-import `rows` through a mutation that accepts a batch, chunked so a large
     * dataset lands in a bounded number of round-trips.
     *
     * **Queued chunks:** `imported` counts only rows the server committed. A chunk a
     * durable outbox took instead (offline, or behind older queued writes) is counted
     * in `queued`; the outbox replays it later under the same key. The built-in
     * offline queue holds the call until each chunk commits, so its rows land in
     * `imported`. Report "migration complete" only when `queued` is `0`.
     *
     * This is the one-shot migration / seed path: "I have 20k rows client-side and a
     * server mutation that inserts many at once". Doing it by hand goes wrong in two
     * predictable ways — a serial per-row loop pays one round-trip *and* one watermark
     * wait per row (a 200-row import becomes 200 sequential hops), while a single
     * giant call blows the DO's batch limit. So: chunk, send sequentially, and give
     * each chunk a stable idempotency key derived from `importId` + its index, so a
     * resumed or retried import doesn't double-insert the chunks that already landed
     * (for an anonymous caller only while the `clientId` is the same; see `importId`).
     *
     * The server mutation is yours (Lunora can't guess the table or the row shape);
     * back it with `ctx.db.insertMany(...)`, or `insertManyUnsafe(...)` for data you
     * vouch for. `chunkSize` defaults to 500, matching the DO's default batch cap.
     *
     * ```ts
     * await client.importRows(api.migrate.importNodes, nodes, {
     *     importId: `migrate-${userId}`,
     *     onProgress: ({ done, total }) => setProgress(done / total),
     *     shardKey: userId,
     *     toArgs: (chunk) => ({ nodes: chunk }),
     * });
     * ```
     */
    public async importRows(
        function_: FunctionReference,
        rows: ReadonlyArray<unknown>,
        options: {
            /** Rows per call. Defaults to 500 — the DO's default batch cap. */
            chunkSize?: number;

            /**
             * Stable id for this import run. Each chunk is sent under
             * `${importId}:${chunkIndex}` as its mutation id, so re-running an import
             * that uses the SAME `chunkSize` re-sends each chunk under its prior key
             * and the server dedupes it instead of inserting twice.
             *
             * CAVEAT — the key is POSITIONAL, not content-based: it pins on the chunk
             * INDEX, not on the rows inside it. Resume or retry with a DIFFERENT
             * `chunkSize` (or a changed row ordering) and index N now covers different
             * rows than the first run's index N; the server sees a duplicate key and
             * SILENTLY DROPS those rows. Keep `chunkSize` (and the row order) identical
             * across resumes of the same `importId`. Omit `importId` only for a
             * throwaway import where double-insertion is acceptable.
             *
             * CAVEAT — anonymous callers: the server scopes the key to the signed-in
             * user, or to the client's `clientId` when nobody is signed in. A
             * `LunoraClient` mints a fresh `clientId` on every construction, so an
             * anonymous import resumed after a reload is not deduped and inserts the
             * landed chunks again. Pass a persisted `clientId` to the constructor to
             * resume anonymously, or run the import signed in.
             */
            importId?: string;

            /**
             * Called after each chunk is accepted — for a progress bar. `done` counts
             * committed and queued rows alike; the result separates them.
             */
            onProgress?: (progress: { done: number; total: number }) => void;
            /** Routes every chunk to one shard's DO. */
            shardKey?: string;
            /** Build the mutation args for one chunk. Defaults to `{ rows: chunk }`. */
            toArgs?: (chunk: ReadonlyArray<unknown>) => Record<string, unknown>;
        } = {},
    ): Promise<{ chunks: number; imported: number; queued: number }> {
        this.assertOpen();

        const chunkSize = Math.max(1, Math.trunc(options.chunkSize ?? 500));
        const toArgs =
            options.toArgs ??
            ((chunk: ReadonlyArray<unknown>) => {
                return { rows: chunk };
            });
        const total = rows.length;
        let done = 0;
        let imported = 0;
        let chunks = 0;

        for (let offset = 0; offset < total; offset += chunkSize) {
            const chunk = rows.slice(offset, offset + chunkSize);
            const chunkIndex = chunks;

            // Sequential on purpose: concurrent chunks would race the shard's write
            // path and give up the deterministic resume point the idempotency key buys.
            // eslint-disable-next-line no-await-in-loop -- chunked import is sequential by design (see comment)
            const { committed } = await this.runMutation(function_, toArgs(chunk), {
                ...(options.importId === undefined ? {} : { mutationId: `${options.importId}:${String(chunkIndex)}` }),
                shardKey: options.shardKey,
            });

            chunks += 1;
            done += chunk.length;

            if (committed) {
                imported += chunk.length;
            }

            options.onProgress?.({ done, total });
        }

        return { chunks, imported, queued: done - imported };
    }

    /**
     * Subscribe to the live scheduled-jobs list over the SchedulerDO's admin
     * WebSocket. `onJobs` fires with the full list on connect and on every
     * change (schedule / cancel / alarm-fire). Reconnects with the client's
     * configured backoff. Requires `wsTicket` to be set to an admin credential
     * (the browser can't send an `Authorization` header on a WS) — a
     * {@link WsTokenProvider} minting the ephemeral sub-token, so the master
     * credential stays out of the URL. `instance` picks a scheduler instance, as on
     * `listScheduledJobs`. Returns an unsubscribe function that closes the socket
     * and stops reconnecting.
     */
    public subscribeScheduledJobs(onJobs: (jobs: ScheduleRecord[]) => void, { instance }: SchedulerInstanceOptions = {}): Unsubscribe {
        this.assertOpen();

        if (this.WebSocketImpl === undefined) {
            return () => undefined;
        }

        // The admin socket lives on the shard's own origin, as it always has: a custom `wsUrl` (a proxy, a query) does not move it.
        const channel = this.openSupplementarySocket(joinUrl(deriveWsUrl(this.url), withQuery(SCHEDULED_WS_PATH, { instance })), {
            onMessage: (event: MessageEvent) => {
                // `lastFrameAt` is stamped by `openManagedSocket` itself (its
                // `message` listener) for every caller — nothing to do here
                // beyond parsing.
                let message: { records?: ScheduleRecord[]; type?: string };

                try {
                    message = JSON.parse(typeof event.data === "string" ? event.data : "") as { records?: ScheduleRecord[]; type?: string };
                } catch {
                    // A non-JSON frame, and the ONLY thing this catch ever
                    // meant. It used to wrap the decode and the consumer
                    // callback as well, so a `decodeWire` throw on a
                    // malformed tag — or anything `onJobs` itself raised —
                    // was discarded under a comment about JSON, and the
                    // operator's live job list silently stopped updating
                    // with no error reported anywhere.
                    return;
                }

                if (message.type === "jobs" && Array.isArray(message.records)) {
                    // A payload frame is the proof of a live, ACCEPTED socket
                    // that `open` alone never was: the upgrade succeeds before
                    // the admin credential is checked, so resetting on `open`
                    // made a rejected token reconnect at the initial delay
                    // forever instead of backing off (mirrors the shard
                    // socket's fix).
                    channel.resetBackoff();
                    onJobs(message.records.map((record) => decodeRecordArgs(record)));
                }
            },
        });

        return channel.close;
    }

    // --- Subscriptions ------------------------------------------------------

    /**
     * Ask the server for a fresh, full snapshot of a live subscription, for when the value it
     * holds is known to be stale: a paginated feed restarting after `INVALID_CURSOR` resnapshots
     * its head page, whose `continueCursor` came from the same build as the cursor just refused.
     *
     * The subscription's resume position is dropped, so the server answers with a snapshot
     * rather than a `resume`. Subscribers already holding the value keep it until the snapshot
     * lands; one that joins meanwhile is not handed the stale value and waits for the fresh
     * one. A no-op when nothing subscribes to `(function_, args, shardKey)`. Without an open
     * socket (a cross-tab follower, or a dropped connection) the snapshot is taken when one
     * opens, and joiners are handed the held value meanwhile, since nothing else is coming.
     */
    public resnapshot<F extends FunctionReference>(function_: F, args: ArgsOf<F>, options: { shardKey?: string } = {}): void {
        this.assertOpen();

        const state = this.subscriptions.get(SubscriptionRegistry.key(function_.__lunoraRef, args ?? {}, options.shardKey));

        if (state === undefined) {
            return;
        }

        // Only a snapshot actually asked for may hold joiners off the stale value. Without an open
        // socket (a cross-tab follower, or a dropped connection) nothing is coming to replace it.
        // This subscribe supersedes a pending hinted retry; left armed, the timer would send a second one.
        this.frameRetries.cancel(state.id);

        if (this.resnapshotSubscription(state)) {
            state.awaitingSnapshot = true;
        }
    }

    /**
     * Subscribe to a live query. The callback fires with the current value (from
     * the durable read cache, when one is hydrated) and again whenever a server
     * frame changes it; the returned function unsubscribes.
     *
     * Subscriptions are deduped by `(functionPath, args, shardKey)` — a second
     * `subscribe` for the same triple joins the existing registration and shares
     * its value, cursor and optimistic layers.
     *
     * Available on a `crossTabSync` FOLLOWER tab, unlike the other socket-backed
     * surfaces: registering here is exactly what lets the cross-tab relay deliver
     * the leader's broadcasts (see the note in the body). The caveat is that the
     * channel only carries the LEADER's own subscriptions outward, so a follower
     * sees this query's frames only while the leader holds it too — see
     * {@link LunoraClientOptions.crossTabSync}.
     */
    public subscribe<F extends FunctionReference>(
        function_: F,
        args: ArgsOf<F>,
        callback: (data: ReturnOf<F>) => void,
        options: {
            /** See {@link LunoraClientOptions.keepWarmMs}. The longest window any consumer of this query asked for wins. */
            keepWarmMs?: number;

            /**
             * Mirror this query's confirmed result into the local replica (`localReplica` option) so `localQuery` can
             * read it with SQL. One argument set per function: the replica keeps one table per function.
             */
            mirror?: boolean;

            /**
             * Called each time the server answers this query: a value (`data`), `resume` or `settled` for a value that
             * did not change, or a refusal (`ok: false`). Use it to clear a per-query "may be out of date" mark after a
             * reconnect. A subscriber that joins a query already answered on this connection is told that answer at once.
             */
            onAnswered?: SubscriptionAnswerCallback;
            onCheckpoint?: (watermark: SyncWatermark) => void;
            onError?: SubscriptionErrorCallback;
            onProvenance?: (provenance: QueryProvenance) => void;
            shardKey?: string;
            signal?: AbortSignal;
        } = {},
    ): Unsubscribe {
        this.assertOpen();

        // Aborted before it started: nothing is registered.
        if (options.signal?.aborted) {
            return () => undefined;
        }

        // NOT guarded by `assertLeaderOwnedSurface`, unlike the other
        // socket-backed surfaces: a follower's `subscribe` is exactly how the
        // cross-tab relay works. The registration below is what puts a
        // `SubscriptionState` in `this.subscriptions`, and the follower data handler
        // drops any broadcast whose key it cannot find there — so refusing a
        // follower's `subscribe` would not merely fail that call, it would make
        // the leader's entire broadcast path dead code and break every
        // `useQuery` in every non-leader tab.
        const argsRecord = (args ?? {}) as Record<string, unknown>;
        const key = SubscriptionRegistry.key(function_.__lunoraRef, argsRecord, options.shardKey);

        let state = this.warmQueries.claim(this.subscriptions.get(key));

        this.mirrorSubscription(options.mirror, key, function_, state);

        // Wrap, never register the caller's own function: `callbacks` is a Set,
        // so two consumers that pass the SAME reference (a module-level handler,
        // a `useCallback`-stable one) would collapse to one entry and the first
        // unsubscribe would tear the registration out from under the second.
        // A fresh closure per `subscribe()` call gives each consumer its own
        // slot, its own delivery, and its own unsubscribe. Mirrored below for
        // `onError`/`onCheckpoint`, which have the same shape.
        const subscriptionCallback: SubscriptionCallback = wrapSubscriber(callback as SubscriptionCallback);
        const errorCallback = wrapSubscriber(options.onError);
        const checkpointCallback = wrapSubscriber(options.onCheckpoint);
        const provenanceCallback = wrapSubscriber(options.onProvenance);
        const answerCallback = wrapSubscriber(options.onAnswered);

        if (!state) {
            this.nextSubId += 1;
            const id = `sub_${this.nextSubId.toString()}`;
            const argsKey = stableWireKey(argsRecord);
            const cached = this.takeHydratedCache(function_.__lunoraRef, argsKey, options.shardKey);

            state = {
                ack: "idle",
                answerCallbacks: new Set(),
                args: argsRecord,
                argsKey,
                cachedAt: cached?.ts,
                callbacks: new Set<SubscriptionCallback>(),
                checkpointCallbacks: new Set(),
                errorCallbacks: new Set<SubscriptionErrorCallback>(),
                fn: function_,
                id,
                lastValue: cached?.value,
                optimisticLayers: [],
                provenanceCallbacks: new Map(),
                serverBase: cached?.value,
                serverCursor: cached?.serverCursor,
                serverClaims: cached?.claims,
                shardKey: options.shardKey,
                valueReceived: false,
                // Encode ONCE, here, so an unsupported arg value throws at this
                // call site instead of inside a reconnect's open handler — and
                // so a caller mutating its own `args` object afterwards cannot
                // poison the resubscribe (see `SubscriptionState.wireArgs`).
                wireArgs: encodeCallArgs(argsRecord, `args for '${function_.__lunoraRef}'`) as Record<string, unknown>,
                ...(cached?.serverEpoch === undefined ? {} : { serverEpoch: cached.serverEpoch }),
            };
            this.makeRoomOnSocket(options.shardKey);
            this.subscriptions.add(state);
            this.emitSyncStatus();

            // Opened while the leader is live, after the transition that armed `awaitLeaderAnswers` for the subscriptions
            // then open. A hydrated value would otherwise read as answered, and a write guarded by it would be judged
            // against that value before the leader's relay.
            if (this.isCrossTabFollower() && isLiveStatus(this.computeStatus())) {
                this.awaitLeaderAnswer(state);
            }

            if (cached !== undefined) {
                this.cacheSeededQueries.set(key, cached);
            }
        }

        state.callbacks.add(subscriptionCallback);
        this.warmQueries.extend(state, options.keepWarmMs);
        this.countMirror(state, options.mirror, 1);

        if (errorCallback) {
            state.errorCallbacks.add(errorCallback);
        }

        // Register this subscriber's checkpoint callback on the SHARED state, so a
        // `@lunora/db` collection still receives `settled` fan-out even when it
        // joins a query a plain `useQuery` opened first (the state already existed
        // above). One slot would drop every subscriber but the state's creator.
        if (checkpointCallback) {
            state.checkpointCallbacks.add(checkpointCallback);
        }

        // Replay last value to new subscriber synchronously if available.
        const replay = replayableValue(state);

        if (replay !== undefined) {
            try {
                subscriptionCallback(replay);
            } catch {
                /* user callback threw — ignore */
            }
        }

        // After the value, as a frame is: the listener hears the value, then where it came from.
        attachProvenance(state, provenanceCallback);

        replaySubscriptionRefusal(state, errorCallback);

        attachAnswer(state, answerCallback, isLiveStatus(this.shardConnectionStatus(options.shardKey)));

        this.ensureSocket(options.shardKey);
        this.sendSubscribeIfOpen(state);

        const subscriptionState = state;
        let unsubscribed = false;

        const unsubscribe = (): void => {
            // Once: the signal and a hand-called unsubscribe must not both tear the registration down.
            if (unsubscribed) {
                return;
            }

            unsubscribed = true;
            options.signal?.removeEventListener("abort", unsubscribe);
            subscriptionState.callbacks.delete(subscriptionCallback);

            if (errorCallback) {
                subscriptionState.errorCallbacks.delete(errorCallback);
            }

            if (checkpointCallback) {
                subscriptionState.checkpointCallbacks.delete(checkpointCallback);
            }

            if (provenanceCallback) {
                subscriptionState.provenanceCallbacks.delete(provenanceCallback);
            }

            if (answerCallback) {
                subscriptionState.answerCallbacks.delete(answerCallback);
            }

            this.countMirror(subscriptionState, options.mirror, -1);

            if (subscriptionState.callbacks.size === 0) {
                this.warmQueries.release(subscriptionState);
                // Unwatched, a guard has no subscription to wait for.
                this.settleAwaitedAnswer(subscriptionState, true);
            }
        };

        options.signal?.addEventListener("abort", unsubscribe, { once: true });

        // A callback may abort during the synchronous replay above, before the listener existed: `abort` never fires again.
        if (options.signal?.aborted) {
            unsubscribe();
        }

        return unsubscribe;
    }

    /**
     * Subscribe to a live query with no consumer and hold it warm, so the screen that reads it
     * later finds the value already there: a route warms its data on hover or intent. The first
     * consumer to attach within the window is handed the held value at once, with provenance
     * `complete`; until the server has answered, one that attaches meanwhile reads `loading`.
     *
     * The window is `options.keepWarmMs`, else the client's {@link LunoraClientOptions.keepWarmMs}
     * when that is set, else 30 seconds. On a query that already has consumers it only lengthens the
     * window they leave behind; on one already warm it restarts it. The returned function drops a
     * query this call opened that is still waiting with no consumer; it does nothing once a consumer has attached,
     * and on a query that already existed.
     *
     * It is a live subscription, unlike the one-shot `preloadQuery` an SSR render embeds, and it
     * is subject to the same warm bound ({@link LunoraClientOptions.maxWarmQueries}).
     */
    public preload<F extends FunctionReference>(function_: F, args: ArgsOf<F>, options: { keepWarmMs?: number; shardKey?: string } = {}): Unsubscribe {
        this.assertOpen();

        const ms = warmWindow(options.keepWarmMs ?? (this.keepWarmMs > 0 ? this.keepWarmMs : DEFAULT_PRELOAD_KEEP_WARM_MS));

        if (ms === 0) {
            return () => undefined;
        }

        const key = SubscriptionRegistry.key(function_.__lunoraRef, args ?? {}, options.shardKey);
        let state = this.subscriptions.get(key);

        if (state === undefined) {
            // Attach and let go at once: the same path a consumer leaving takes, so it parks warm.
            this.subscribe(function_, args, () => undefined, { keepWarmMs: ms, shardKey: options.shardKey })();
            state = this.subscriptions.get(key);

            if (state !== undefined) {
                this.warmQueries.adoptPreload(state);
            }
        } else {
            this.warmQueries.extend(state, ms);

            if (this.warmQueries.has(state)) {
                this.warmQueries.park(state);
            }
        }

        const preloaded = state;

        return () => {
            if (preloaded !== undefined) {
                this.warmQueries.cancelPreload(preloaded);
            }
        };
    }

    /**
     * Subscribe to a declarative **shape** — server-side partial replication
     * scoped by `shardBy` + the shape's predicate + RLS. The parallel to
     * {@link subscribe} for the poke protocol: the client sends the shape *name* +
     * validated `args` (never a `where` the client could forge), the server seeds
     * the current membership as an insert-poke and streams live membership diffs.
     * Each applied poke materializes the shape's rowset and invokes `callback`.
     *
     * Unlike {@link subscribe}, shape subscriptions are NOT deduped by
     * (name, args): the server resolves them under the socket's verified identity,
     * so every call gets its own id + view. The returned function unsubscribes.
     *
     * Not available on a `crossTabSync` FOLLOWER tab: shape pokes are not part of
     * the leader→follower broadcast set, so a follower's shape could never
     * resolve. The returned handle is inert there, and `options.onError` is
     * invoked with `NOT_IMPLEMENTED` — see
     * {@link LunoraClientOptions.crossTabSync}. Reporting rather than throwing is
     * deliberate: `@lunora/db`'s shape-backed `createCollection` calls this from
     * its sync path, where a throw takes the collection out entirely, while
     * `onError` is the seam it already routes to `markReady()`.
     */
    public subscribeShape(
        shape: { args?: Record<string, unknown>; name: string },
        callback: ShapeCallback,
        options: { onCheckpoint?: (watermark: SyncWatermark) => void; onError?: SubscriptionErrorCallback; shardKey?: string } = {},
    ): Unsubscribe {
        this.assertOpen();

        // Inert on a follower, for the same reason as
        // `acquireConnectionContext`: `@lunora/db`'s shape-backed
        // `createCollection` calls this from its sync path, so a throw takes out
        // the collection rather than degrading it. The leader broadcasts nothing
        // for shapes, so a follower's handle can only ever be inert.
        //
        // But inert must not mean SILENT. `onRows` is a subscriber's only route
        // out of "loading" (`@lunora/db` reaches `writer.markReady()` from
        // `onRows` and `onError`, nowhere else), so a handle that fires neither
        // hangs a shape-backed collection in a permanent spinner with no rows
        // and no error. Report the reason instead — asynchronously, so a caller
        // that registers state off the return value has finished doing so.
        if (this.followsAnotherTab()) {
            const { onError } = options;

            if (onError !== undefined) {
                queueMicrotask((): void => {
                    onError({
                        code: "NOT_IMPLEMENTED",
                        message:
                            `LunoraClient: \`subscribeShape\` is unavailable on a cross-tab follower tab. ` +
                            `The \`crossTabSync\` channel only carries data from the leader tab outward and shape pokes are not part of that broadcast set, ` +
                            `so this subscription could never resolve. Turn off \`crossTabSync\`, or use a \`list\`-backed collection, which IS relayed.`,
                    });
                });
            }

            return () => undefined;
        }

        this.nextShapeId += 1;
        const id = `shape_${this.nextShapeId.toString()}`;
        const state: ShapeSubscriptionState = {
            answered: false,
            args: shape.args,
            callbacks: new Set([callback]),
            errorCallbacks: options.onError ? new Set([options.onError]) : new Set(),
            id,
            name: shape.name,
            onCheckpoint: options.onCheckpoint,
            rows: new Map(),
            shardKey: options.shardKey,
            // Encode ONCE, here, so an unsupported arg value throws at this call
            // site instead of inside a reconnect's open handler.
            wireArgs: shape.args === undefined ? undefined : (encodeCallArgs(shape.args, `shape args for '${shape.name}'`) as Record<string, unknown>),
        };

        this.makeRoomOnSocket(options.shardKey);
        this.shapeSubscriptions.set(id, state);
        this.emitSyncStatus();
        this.ensureSocket(options.shardKey);
        this.sendShapeSubscribeIfOpen(state);

        return () => {
            this.shapeSubscriptions.delete(id);
            this.frameRetries.cancel(id);
            this.sendOrQueueUnsubscribe(state.shardKey, id, "shape_unsubscribe");
            this.releaseIdleShard(state.shardKey);
            this.emitSyncStatus();
        };
    }

    /**
     * Open a streaming query. The function reference must be a
     * `kind:"stream"` registration (built with `c.query.input(...).stream(...)`);
     * the type constraint catches accidental use of a query/mutation/action
     * reference at compile time. The returned iterable yields one element per
     * chunk frame the server pushes, terminating when the server sends
     * `complete` or the consumer calls `.cancel()`. Errors arrive as a
     * rejection on the next `next()`.
     *
     * Streams ride the same WS as subscriptions and share the unsubscribe
     * channel: cancelling sends `{type:"unsubscribe", id}` with the stream id on
     * the socket the stream runs over. For an ephemeral stream the DO aborts the
     * in-flight iterator. For a `durable` stream, cancelling detaches this
     * consumer and the run keeps going: it finishes and stays readable for the
     * next attach. A cancel made while the socket is down is dropped rather
     * than queued, because the server already detached every consumer on that
     * socket when it closed.
     *
     * Stream-start frames buffered while the socket is (re)connecting are
     * capped at {@link MAX_PENDING_STREAMS} per connection — overflowing the
     * cap drops the oldest queued frame (and fails its consumer) so a stuck
     * reconnect can't OOM the page.
     */
    public stream<F extends FunctionReference<"stream">>(
        function_: F,
        args: ArgsOf<F>,
        options: { durable?: boolean; maxBuffer?: number; shardKey?: string } = {},
    ): StreamIterable<ReturnOf<F>> {
        this.assertOpen();

        if (this.WebSocketImpl === undefined) {
            throw new LunoraError("INTERNAL", "LunoraClient: streams require a WebSocket implementation");
        }

        this.nextStreamId += 1;
        const id = `stream_${this.nextStreamId.toString()}`;
        const { shardKey } = options;
        const argsRecord = (args ?? {}) as Record<string, unknown>;

        const { handle, iterable } = createStream<ReturnOf<F>>({
            maxBuffer: options.maxBuffer,
            onCancel: () => {
                this.cancelStream(id, shardKey);
            },
            // A failure raised on this side, such as a buffer overflow: the server still runs the stream. Every
            // other failure forgets the stream first, since the server ended it or its socket is gone.
            onFail: () => {
                if (this.streams.has(id)) {
                    this.cancelStream(id, shardKey);
                }
            },
        });

        this.ensureSocket(shardKey);

        const conn = this.getConnection(shardKey);
        const message: ClientMessage = {
            id,
            // Wire-encode the stream args so `bigint`/bytes survive the send (raw
            // `JSON.stringify` throws on a bigint); the shard `decodeWire`s them
            // before invoking the stream handler.
            query: {
                args: encodeCallArgs(argsRecord, `stream args for '${function_.__lunoraRef}'`) as Record<string, unknown>,
                functionPath: function_.__lunoraRef,
                shardKey,
            },
            type: "stream",
        };

        // Record before sending so an immediate ack/chunk reaching the dispatch
        // path before we return finds its target. The start frame is kept so a
        // durable stream can be re-sent verbatim (plus its resume watermark)
        // when the socket comes back.
        // `durable` starts from the caller's intent and is corrected by the first
        // `seq`-bearing chunk; a server that did not declare the procedure durable
        // never sends one, so the stream stays non-resumable.
        const record = {
            durable: options.durable === true,
            generation: undefined as number | undefined,
            handle: handle as StreamHandle,
            lastSeq: 0,
            message,
            shardKey,
        };

        this.streams.set(id, record);

        // Fast path: socket is open, try to send immediately. `sendOn` can still
        // return `false` if the socket closed between the `wsState` check and the
        // `.send()` call (or `.send()` threw) — in that race the frame was never
        // delivered, so fall through to the bounded pending-queue path below so it
        // rides the next reconnect instead of leaking a forever-hanging consumer.
        const sentImmediately = conn?.wsState === "open" && sendOn(conn, message);

        if (!sentImmediately && conn === undefined) {
            // No connection at all, so there is nothing to send on AND nothing to
            // queue against. `ensureSocket` returns before creating one whenever
            // this tab is not the cross-tab leader — which includes the window
            // every `crossTabSync` client spends as a follower before it
            // self-promotes — and cross-tab relays only subscription frames, so a
            // follower has no stream path.
            //
            // Both branches below used to be guarded on `conn`, so this case fell
            // off the end: the stream was recorded and its iterable returned
            // having sent nothing and queued nothing, and the consumer's
            // `for await` hung forever with no error and no completion. Failing
            // it names the limitation instead.
            this.forgetStream(id);
            handle.fail(
                new LunoraError(
                    "STREAM_DISCONNECTED",
                    "stream unavailable: this tab is not the cross-tab WebSocket leader, so it holds no socket to stream over",
                ),
            );

            return iterable;
        }

        // `conn` is provably present here — the branch above returned for its
        // absence, which is the case that used to fall through both guards.
        if (!sentImmediately) {
            // Defer the send to the open handler — the existing pending logic
            // is for unsubscribes, so stash the stream-start frame separately.
            conn.pendingStreams = conn.pendingStreams ?? [];

            // Bounded queue: an unreachable server would otherwise let
            // `pendingStreams` grow without limit if the caller keeps opening
            // streams. Drop the oldest (also failing its consumer) so the
            // newest request always wins.
            while (conn.pendingStreams.length >= MAX_PENDING_STREAMS) {
                const dropped = conn.pendingStreams.shift();
                const droppedId = (dropped as { id?: string } | undefined)?.id;
                const droppedStream = droppedId ? this.streams.get(droppedId) : undefined;

                if (droppedStream) {
                    this.forgetStream(droppedId as string);
                    droppedStream.handle.fail(new LunoraError("STREAM_QUEUE_OVERFLOW", "stream-start frame evicted while socket was unreachable"));
                }
            }

            conn.pendingStreams.push(message);
        }

        return iterable;
    }

    /**
     * Open a typed **HTTP-SSE route stream** (`httpRoute.<verb>(path).stream()`).
     * Distinct from {@link LunoraClient.stream}, which consumes the WS procedure
     * stream (`kind: "stream"`): this one opens the route's own URL with `fetch`
     * and parses the Server-Sent Events framing the route pump writes (`data:`
     * chunks, a final `event: complete`, an `event: error` on throw).
     *
     * The reference comes from the generated `httpStreams.*` registry, so the
     * yielded chunk type is the route handler's yielded type. Cancelling the
     * returned iterable (or aborting `options.signal`) aborts the fetch, which
     * the server handler observes via its `signal`. The client's bearer token
     * (when set) rides as an `authorization` header.
     *
     * A connection that delivers nothing, keepalive comments included, for
     * `options.idleTimeoutMs` (default 75s) fails with a retryable `STREAM_IDLE`;
     * `0` disables the bound.
     */
    public httpStream<Ref extends HttpStreamRef>(
        route: Ref,
        args?: HttpStreamArgsOf<Ref>,
        options: { headers?: Record<string, string>; idleTimeoutMs?: number; maxBuffer?: number; signal?: AbortSignal } = {},
    ): StreamIterable<HttpStreamChunkOf<Ref>> {
        if (this.closed) {
            throw new LunoraError("CLIENT_CLOSED", "LunoraClient is closed");
        }

        if (!this.fetchImpl) {
            throw new LunoraError("INTERNAL", "LunoraClient: no `fetch` implementation available");
        }

        const headers: Record<string, string> = {
            ...(this.authToken ? { authorization: `Bearer ${this.authToken}` } : {}),
            ...options.headers,
        };

        return httpStream(route, args, {
            baseUrl: this.url,
            fetch: this.fetchImpl,
            headers,
            idleTimeoutMs: options.idleTimeoutMs,
            maxBuffer: options.maxBuffer,
            signal: options.signal,
        });
    }

    /**
     * Call a worker-served RPC that answers **Server-Sent Events** instead of one
     * JSON body, reporting each frame as it arrives and resolving with the result
     * the terminal frame carries.
     *
     * The request is the ordinary `/_lunora/rpc` envelope — same path, same
     * headers, same admin bearer — so authorization, the reserved-op interception
     * and the operation tape are unchanged; only the RESPONSE is framed
     * differently. The only op that answers this way today is the Studio's
     * assistant turn (`__lunora_admin__:aiChat`), which is served at the worker
     * rather than a shard precisely so a multi-turn exchange cannot occupy a
     * Durable Object's single-threaded admin dispatch. {@link LunoraClient.stream}
     * cannot serve it for exactly that reason: it rides the subscription socket
     * and is answered by the DO.
     *
     * **A frame is narration; the resolved value is the answer.** `onFrame`
     * receives every intermediate `data:` frame verbatim, and a caller that
     * ignores them all is still correct. That asymmetry is deliberate: it is what
     * lets a consumer treat an interrupted stream as having produced nothing. A
     * body that ends without its terminal frame REJECTS
     * (`HTTP_STREAM_INTERRUPTED`) rather than resolving with whatever arrived, so
     * a half-finished call can never be mistaken for a finished one.
     *
     * A non-2xx response is surfaced as the coded error its JSON envelope
     * describes, exactly as {@link LunoraClient.query} would — an admin refusal
     * reads the same on both.
     * @experimental Ships for the assistant turn; the shape may change if a second op needs it.
     */
    public async streamRpc(
        function_: FunctionReference,
        args: Record<string, unknown> = {},
        options: { onFrame?: (frame: unknown) => void; shardKey?: string; signal?: AbortSignal } = {},
    ): Promise<unknown> {
        if (this.closed) {
            throw new LunoraError("CLIENT_CLOSED", "LunoraClient is closed");
        }

        if (!this.fetchImpl) {
            throw new LunoraError("INTERNAL", "LunoraClient: no `fetch` implementation available");
        }

        const functionPath = function_.__lunoraRef;
        const response = await this.fetchImpl(joinUrl(this.url, RPC_PATH), {
            body: JSON.stringify({ args: encodeCallArgs(args, `args for '${functionPath}'`), functionPath, shardKey: options.shardKey }),
            // `accept` states what this reader can parse. Nothing negotiates on it
            // — the op answers one way — but a proxy or a future second reader
            // should not have to guess.
            headers: { accept: "text/event-stream", ...this.rpcRequestHeaders({}, options.shardKey) },
            method: "POST",
            ...(options.signal ? { signal: options.signal } : {}),
        });

        if (!response.ok) {
            const body: unknown = await response.json().catch(() => undefined);
            const envelope = body as { error?: { code?: string; message?: string } } | undefined;

            if (envelope?.error) {
                throw reconstructError(envelope.error);
            }

            const statusText = response.statusText ? ` ${response.statusText}` : "";

            throw new LunoraError("INTERNAL", `LunoraClient: request failed (status ${response.status.toString()}${statusText})`);
        }

        if (!response.body) {
            throw new LunoraError("HTTP_STREAM_NO_BODY", "LunoraClient: streaming response has no body");
        }

        const { failure, terminal } = await pumpStreamRpcBody(response.body, options.signal, options.onFrame);

        if (failure !== undefined) {
            throw failure;
        }

        // `pumpSseBody` reports a bare EOF as `false` rather than throwing, so no
        // terminal frame reaching this point means the body ended early.
        if (terminal === undefined) {
            throw new LunoraError("HTTP_STREAM_INTERRUPTED", "LunoraClient: stream ended without a complete frame");
        }

        let parsed: unknown;

        try {
            parsed = JSON.parse(terminal);
        } catch {
            throw new LunoraError("HTTP_STREAM_BAD_CHUNK", "LunoraClient: streaming result is not valid JSON");
        }

        // Fail closed: a terminal frame that is not an envelope carrying a `result`
        // (`{}`, `null`, a bare string) is a malformed or truncated answer, not a
        // success whose value happens to be `undefined`. `{ result: null }` is a
        // real answer and passes.
        if (typeof parsed !== "object" || parsed === null || !("result" in parsed)) {
            throw new LunoraError("HTTP_STREAM_INTERRUPTED", "LunoraClient: stream ended without a result");
        }

        // The same envelope every other worker-served op answers with, so the
        // wire codec's bigint/bytes sentinels survive a streamed result too.
        return decodeWire(parsed.result);
    }

    /**
     * Run one read-only statement (`SELECT`, `WITH` or `VALUES`) against the local replica (see
     * {@link LunoraClientOptions.localReplica}) and return the rows, synchronously. Anything else is refused: the replica
     * changes only with the server's confirmed frames. Rows are what the server has **confirmed** for the queries opted in with
     * `subscribe(..., { mirror: true })`: an optimistic write shows up after the frame that confirms it,
     * and a write made offline not until reconnect.
     *
     * Throws `LocalReplicaNotReadyError` (from `@lunora/replica/storage`) until the replica for the current identity is open (await
     * {@link whenLocalReady}), and again between a sign-out and the next identity settling, so a user
     * never reads another user's rows. Tables are named `fn_<function path with / : . as _>`.
     * @experimental
     */
    public localQuery<T = Record<string, unknown>>(sql: string, params?: ReadonlyArray<unknown>): T[] {
        return this.replicaPort().query<T>(sql, params);
    }

    /**
     * The rows the local replica holds for exactly this query (function, arguments and shard), or `undefined` when it holds
     * none for it: a function keeps one table, so the rows retained from another argument set are not this query's. Throws
     * like {@link localQuery} while the replica cannot be read. This is what a hook's `source: "local"` reads.
     * @experimental
     */
    public localRows(function_: FunctionReference, args: Record<string, unknown>, shardKey?: string): unknown[] | undefined {
        return this.replicaPort().rows(SubscriptionRegistry.key(function_.__lunoraRef, args, shardKey), function_);
    }

    /**
     * Run `listener` after every change to the local replica's rows and when the replica opens or closes;
     * re-read with {@link localQuery}. Returns an unsubscribe function.
     * @experimental
     */
    public subscribeLocal(listener: () => void): Unsubscribe {
        return this.replicaPort().subscribe(listener);
    }

    /**
     * Resolves once the local replica for the current identity is open and holds what an earlier session
     * persisted, so {@link localQuery} answers from a cold start with no network. Rejects when storage fails
     * to open or the client closes. Waits while the identity is still unknown (a cookie session that has
     * not been resolved, with no network): a replica cannot be opened for nobody in particular.
     * @experimental
     */
    public whenLocalReady(): Promise<void> {
        return this.replicaPort().whenReady();
    }

    public close(): void {
        this.closed = true;

        this.frameRetries.clear();

        for (const key of this.whisperJoins.keys()) {
            this.dropWhisperJoinWaiters(key);
        }

        this.releaseSessionChangeListener?.();
        this.releaseSessionChangeListener = undefined;

        this.replica?.close();

        this.releasePageHideFlush?.();
        this.releasePageHideFlush = undefined;

        this.releaseHiddenListener?.();
        this.releaseHiddenListener = undefined;

        this.releaseWakeListeners?.();
        this.releaseWakeListeners = undefined;

        // Release multi-tab outbox leadership so another tab can take over.
        this.outboxLeaderRelease?.();
        this.outboxLeaderRelease = undefined;

        // Fail any in-flight streams so consumers see a deterministic
        // termination instead of an iterator that hangs forever after the
        // underlying socket goes away.
        for (const [id, stream] of this.streams) {
            this.streams.delete(id);
            stream.handle.fail(new LunoraError("CLIENT_CLOSED", "LunoraClient closed"));
        }

        for (const conn of this.connections.values()) {
            this.teardownConnection(conn);
        }

        // Admin sockets (`subscribeScheduledJobs`) are not in `connections` and
        // run their own reconnect loop — stop each one explicitly.
        for (const teardown of this.adminSocketTeardowns) {
            teardown();
        }

        this.adminSocketTeardowns.clear();
        this.supplementaryBounces.clear();
        this.supplementaryWakes.clear();

        // Rate-limit retry flushes are the one timer that outlives the socket
        // teardown above (they fire against an open connection, not a reconnect).
        for (const timer of this.replayRetryTimers.values()) {
            clearTimeout(timer);
        }

        this.replayRetryTimers.clear();
        this.replayRetryState.clear();

        this.stopOwnClaimsRetry();
        clearTimeout(this.declaredSessionRetryTimer);
        this.declaredSessionRetryTimer = undefined;
        clearTimeout(this.mismatchRetryTimer);
        this.mismatchRetryTimer = undefined;
        this.suspendedFollowerValues.clear();

        for (const timer of this.leaderAnswerTimers.values()) {
            clearTimeout(timer);
        }

        this.leaderAnswerTimers.clear();

        this.offlineQueue.clear();
        this.queuedIdentities.clear();

        // Persist any debounced read-cache writes still pending so the last
        // values survive the reload, then drop the timer.
        if (this.cacheFlushTimer !== undefined) {
            clearTimeout(this.cacheFlushTimer);
            this.cacheFlushTimer = undefined;
        }

        if (this.pendingCacheWrites.size > 0) {
            this.flushQueryCacheWrites().catch(() => undefined);
        }

        // Release client-held listener registries so callback closures (React
        // state setters, framework refs, user data) don't outlive the client.
        // The client is terminal after close(), so nothing should fire these.
        this.authTokenListeners.clear();
        this.statusListeners.clear();
        this.shardStatusListeners.clear();
        this.lastShardStatus.clear();
        this.tokenExpiredListeners.clear();
        this.identityChangeListeners.clear();
        this.mutationSettledListeners.clear();
        this.pendingChangeListeners.clear();
        this.syncStatusListeners.clear();
        this.whisperHandlers.clear();
        this.liveSocketGrants.clear();
        // Room handles still open keep their held-send closures reachable through these; a closed client drops them.
        this.roomFlushes.clear();
        this.roomIdentityResets.clear();

        // Shape subscriptions retain user row/error callbacks and replicated
        // rows; poke buffers hold partially-assembled membership. Neither is
        // touched by the registries above, so drop them too — otherwise the UI
        // closures they close over outlive the terminal client.
        this.shapeSubscriptions.clear();
        this.pokeAssembler.clear();

        // The three registries the comment above always claimed to cover but
        // never did. Each `SubscriptionState` holds three callback sets
        // (`callbacks`, `errorCallbacks`, `checkpointCallbacks` — React state
        // setters and `@lunora/db` collection closures); `clientQueryStore`
        // holds a subscriber set per client-query ref; `hydratedQueryCache`
        // holds the whole restored read cache. All three survived `close()`
        // for as long as the client object stayed reachable — which, for a
        // client held in a module-level singleton or a React context, is the
        // lifetime of the page.
        this.warmQueries.drain();
        this.subscriptions.clear();
        this.clientQueryStore.clear();
        this.hydratedQueryCache.clear();
        this.cacheSeededQueries.clear();

        // Stop cross-tab coordination and release the BroadcastChannel.
        this.tabCoordinator?.stop();
        this.tabCoordinator = undefined;
    }

    /**
     * A genuine credential change: reject the queued writes that can no longer
     * replay as the incoming identity, and evict the session the previous one
     * left live. `true` when it evicted, which reconnects every socket cold.
     */
    private retirePreviousIdentity(previousIdentity: string | null, wasKnownNobody: boolean, previousToken: string | null, token: string | null): boolean {
        // Every identity change reaches here except a same-credential relabel.
        this.orderEpoch += 1;

        // Before anything else, and whether or not a session is left behind: what a warm query holds was read as the
        // outgoing identity, and a sign-in from signed-out must not be handed the anonymous session's value as `complete`.
        this.warmQueries.retireAll();

        const leaving = leavesSessionBehind(previousIdentity, wasKnownNobody, token);

        // Before the rejections below: each rolls back synchronously, and a
        // subscriber it notifies may already write as the incoming user,
        // whose layer must survive.
        if (leaving) {
            this.discardOptimisticLayers();
        }

        // Writes whose stamp still matches (or is still undecidable) are
        // kept: this path is reached on a plain sign-in too, where the
        // queue belongs to the very user who just signed in.
        this.rejectQueuedForIdentityChange(previousIdentity);
        this.warnRefreshWithoutSubject(previousToken, token);

        // And evict what the PREVIOUS identity left live. A socket pins
        // its credential in the upgrade URL and cannot be rotated in
        // place, so without this it keeps delivering the previous user's
        // rows (see `ShardConnection.identity`), and every subscription
        // keeps replaying the last of them to each new subscriber.
        // Sign-out under an upgrade bearer lands here too: it leaves the
        // previous identity behind.
        //
        // Only when there WAS a previous identity, the same test
        // `rejectQueuedForIdentityChange` applies to the read cache: a
        // sign-in from signed-out has no other user's session to retire,
        // so nothing is evicted there (a bearer sign-in still reconnects,
        // see `reconcileUpgradeBearer`).
        //
        // Except under a cookie session the server said was nobody's:
        // its socket is authenticated by the cookie as it was at the
        // upgrade — anonymous — and keeps serving that, never the user
        // who signed in since, until it is replaced.
        if (!leaving) {
            return false;
        }

        this.evictPreviousIdentitySession();

        return true;
    }

    /**
     * How the open sockets must follow a bearer change when the transport
     * presents the bearer on the upgrade (React Native's `Authorization`
     * header). An open upgrade keeps the token it was made with for its whole
     * life, and a browser socket never carries it, so without
     * `authTokenOnUpgrade` nothing reconnects.
     *
     * A sign-in from signed-out is `"cold"`: the sockets upgraded anonymously,
     * and no view may resume from an anonymous cursor. A refreshed bearer under
     * an unchanged identity is `"warm"`: it is handed to the open sockets in
     * place, and a socket that refuses it reconnects and resumes from its cursors.
     *
     * A sign-out or an account switch leaves a previous identity behind and is
     * evicted by `setAuthToken` before this is asked.
     */
    private reconcileUpgradeBearer(previousToken: string | null, token: string | null, identityChanged: boolean): "cold" | "none" | "warm" {
        if (!this.authTokenOnUpgrade || token === null || previousToken === token) {
            return "none";
        }

        if (identityChanged) {
            return previousToken === null ? "cold" : "none";
        }

        return previousToken === null ? "none" : "warm";
    }

    /**
     * The subprotocols a socket the worker authenticates offers on its upgrade.
     * With {@link LunoraClientOptions.authTokenOnUpgrade} and a bearer set, the
     * bearer rides `Sec-WebSocket-Protocol` (see `shared/ws-bearer-protocol.ts`),
     * the one handshake header a browser can set, and never the URL.
     */
    private upgradeProtocols(): string[] | undefined {
        return this.authTokenOnUpgrade && this.authToken ? [LUNORA_WS_PROTOCOL, encodeBearerProtocol(this.authToken)] : undefined;
    }

    private applyUpgradeBearer(reconnect: "cold" | "none" | "warm"): void {
        if (reconnect === "cold") {
            this.resetRoomSends();
            this.reconnectCold();
        } else if (reconnect === "warm") {
            this.bounceShardSockets(true);
        }
    }

    /** Guard shared by every public entry point: a closed client accepts no further calls. */
    private assertOpen(): void {
        if (this.closed) {
            throw new LunoraError("CLIENT_CLOSED", "LunoraClient is closed");
        }
    }

    /**
     * `true` when this tab is a cross-tab FOLLOWER of a live leader — i.e. it
     * will not open a socket of its own and another tab is known to hold one.
     *
     * Deliberately NOT just `!isLeader()`. Every `crossTabSync` client is a
     * non-leader for the first `leaderTimeout` of its life, while its
     * claim-leadership probe is outstanding; a lone tab self-promotes at the end
     * of that window and `onBecomeLeader` opens the sockets and replays every
     * registered subscription. That window is a legitimate, self-healing defer,
     * not a failure. A KNOWN leader on another tab is the state that never heals.
     */
    private followsAnotherTab(): boolean {
        const coordinator = this.tabCoordinator;

        if (coordinator === undefined || coordinator.isLeader()) {
            return false;
        }

        const leader = coordinator.leaderTabId;

        return leader !== undefined && leader !== coordinator.id;
    }

    /**
     * Reject a call that needs a socket this tab will never have.
     *
     * The cross-tab protocol is one-directional: a leader broadcasts
     * `subscription-data` / `-error` / `-settled` / `connection-status` to
     * followers, and a follower has no frame with which to tell the leader what
     * it needs (see `cross-tab.ts`'s `WsFollowerMessage`, which is exactly
     * heartbeat / claim-leadership / yield-leadership). `subscribeShape` /
     * `whisper*` / `setConnectionContext` / `acquireConnectionContext` — none of
     * which the leader broadcasts at all — therefore never worked on a follower
     * under any circumstances: each returned a handle that looked live, fired no
     * callback, raised no error, and reported `connectionStatus() ===
     * "connected"` (mirrored from the leader).
     *
     * `subscribe` is deliberately NOT in that set. A follower's `subscribe`
     * registers the key the leader's broadcast is matched against, so it is the
     * mechanism the relay is built on rather than a surface that silently fails.
     * A follower sees a query only while the leader holds the same
     * `(fn, args, shardKey)` — that is the documented shape of the option, not a
     * defect.
     *
     * `subscribeShape` and `stream()` reach the same outcome by a different
     * route: they fail the handle they return rather than throwing at the call,
     * because both are driven from a sync/render path where a throw destroys the
     * caller instead of degrading it. See
     * {@link LunoraClientOptions.crossTabSync} for what the option does and does
     * not cover.
     */
    private assertLeaderOwnedSurface(surface: string): void {
        if (!this.followsAnotherTab()) {
            return;
        }

        throw new LunoraError(
            "NOT_IMPLEMENTED",
            `LunoraClient: \`${surface}\` is unavailable on a cross-tab follower tab. ` +
                `The \`crossTabSync\` channel only carries data from the leader tab outward, so this call could never reach the server. ` +
                `Turn off \`crossTabSync\`, or keep \`${surface}\` on the leader tab.`,
        );
    }

    /**
     * Clear every timer a {@link ShardConnection} can have armed.
     *
     * One function because both teardown paths must clear all three and a fourth
     * timer would otherwise have to be remembered in two places — which is how a
     * leak gets added rather than written.
     */
    // eslint-disable-next-line class-methods-use-this -- cohesive connection helper; pairs with the teardown paths that call it
    private clearConnectionTimers(conn: ShardConnection): void {
        /* eslint-disable no-param-reassign -- mutate the shared ShardConnection state machine in place, as its callers do */
        clearTimeout(conn.reconnectTimer);
        clearTimeout(conn.connectTimer);
        clearTimeout(conn.stableTimer);
        clearTimeout(conn.revalidateTimer);
        conn.reconnectTimer = undefined;
        conn.connectTimer = undefined;
        conn.stableTimer = undefined;
        conn.revalidateTimer = undefined;
        /* eslint-enable no-param-reassign */
    }

    /**
     * Whether anything still needs `key`'s socket: a live or shape
     * subscription, a connection context held for it, or the work {@link shardHasLiveWork} names.
     */
    private shardInUse(key: string): boolean {
        const onShard = (shardKey: string | undefined): boolean => connectionKey(shardKey) === key;

        return (
            this.subscriptions.all().some((state) => onShard(state.shardKey)) ||
            [...this.shapeSubscriptions.values()].some((state) => onShard(state.shardKey)) ||
            this.connectionContexts.has(key) ||
            this.connectionContextHolders.has(key) ||
            this.shardHasLiveWork(key)
        );
    }

    /**
     * Whether `key`'s socket carries something a closed-and-resumed socket would break: a stream, a whisper
     * topic (rooms ride these), or a write queued for or flushing to it. A subscription is not listed: it
     * resumes from its cursor. A connection context is not either, because who counts as holding one differs:
     * an idle shard ignores the client-wide default, a hidden tab's release does not.
     */
    private shardHasLiveWork(key: string): boolean {
        return (
            [...this.streams.values()].some((stream) => connectionKey(stream.shardKey) === key) ||
            this.whisperHandlers.has(key) ||
            this.offlineFlushes.has(key) ||
            this.offlineQueue.hasPending((item) => connectionKey(item.shardKey) === key)
        );
    }

    /**
     * Release the shard sockets once the tab has been hidden `releaseHiddenAfterMs`, and reopen them when it is
     * visible again. Browser lifecycle events only: a runtime without a `document` installs nothing. Separate
     * from {@link installPageHideFlush}, which installs only when something is persisted.
     */
    private installHiddenRelease(): void {
        const target = globalThis as { document?: EventTarget & { visibilityState?: string } };
        const page = target.document;

        if (this.releaseHiddenAfterMs === undefined || page === undefined || typeof page.addEventListener !== "function") {
            return;
        }

        const onVisibilityChange = (): void => {
            if (isPageHidden()) {
                this.scheduleHiddenRelease();

                return;
            }

            clearTimeout(this.hiddenReleaseTimer);
            this.hiddenReleaseTimer = undefined;

            for (const conn of this.connections.values()) {
                conn.releaseOnOpen = false;
            }

            this.resumeParkedSockets();
        };

        page.addEventListener("visibilitychange", onVisibilityChange);

        this.releaseHiddenListener = (): void => {
            page.removeEventListener("visibilitychange", onVisibilityChange);
            clearTimeout(this.hiddenReleaseTimer);
            this.hiddenReleaseTimer = undefined;
        };

        this.scheduleHiddenRelease();
    }

    /**
     * Retry a shard socket that is waiting out its reconnect backoff as soon as the network returns (`online`) or the
     * tab becomes visible. The backoff grows to 30 s, and a laptop that was asleep or a phone that was offline comes
     * back to a timer armed against a connection that no longer says anything about the network now. Browser
     * lifecycle events only: a runtime without a `document` installs nothing.
     */
    private installWakeListeners(): void {
        this.releaseWakeListeners = onNetworkWake(() => {
            this.wakeConnections();
        });
    }

    /**
     * Cut short the backoff of every shard and supplementary socket that is waiting to reconnect, and start over from
     * the shortest delay. Only a connection with a timer armed is touched: an open or connecting socket is already doing what a
     * wake would ask for, and a parked one is reopened by {@link resumeParkedSockets}.
     */
    private wakeConnections(): void {
        if (this.closed) {
            return;
        }

        // A cross-tab follower owns no shard socket, but it can own a route or scheduled-jobs socket, so only the shard
        // loop is leader-only.
        if (this.tabCoordinator === undefined || this.tabCoordinator.isLeader()) {
            for (const conn of this.connections.values()) {
                // `ensureSocket` leaves an earlier timer armed, so a socket a subscribe has since started is `connecting`
                // with a timer still set: resetting its backoff would shorten the next retry for nothing.
                if (conn.wsState !== "idle" || conn.reconnectTimer === undefined || conn.parked === true) {
                    continue;
                }

                clearTimeout(conn.reconnectTimer);
                conn.reconnectTimer = undefined;
                conn.reconnect.reset();
                this.ensureSocket(conn.shardKey);
            }
        }

        for (const wake of this.supplementaryWakes) {
            wake();
        }
    }

    /** Arm the release for a hidden tab; a no-op when the option is off, the tab is visible, or one is armed. */
    private scheduleHiddenRelease(): void {
        if (this.releaseHiddenAfterMs === undefined || this.hiddenReleaseTimer !== undefined || this.closed || !isPageHidden()) {
            return;
        }

        this.hiddenReleaseTimer = setTimeout(() => {
            this.hiddenReleaseTimer = undefined;
            this.parkHiddenSockets();
        }, this.releaseHiddenAfterMs);
    }

    /**
     * Whether a hidden tab may give sockets back now. With cross-tab sync the leader's socket may be the only one
     * other tabs read through, and a hidden leader does not know that, so nothing is released.
     */
    private canReleaseHidden(): boolean {
        return !this.closed && this.tabCoordinator === undefined && isPageHidden();
    }

    /**
     * Park every open shard socket nothing holds live work on. A socket still connecting is left to release itself
     * when it opens, since the tab has been hidden for the whole delay by then. A socket kept for live work is
     * looked at again after another delay, since that work may have ended.
     */
    private parkHiddenSockets(): void {
        if (!this.canReleaseHidden()) {
            return;
        }

        let kept = false;

        for (const [key, conn] of this.connections) {
            if (conn.wsState === "connecting") {
                conn.releaseOnOpen = true;
            } else if (this.parkIdleShard(key, conn)) {
                kept = true;
            }
        }

        if (kept) {
            this.scheduleHiddenRelease();
        }
    }

    /** Park `conn`'s open socket unless live work needs it, or its own delay has not passed; whether it was kept. */
    private parkIdleShard(key: string, conn: ShardConnection): boolean {
        if (conn.wsState !== "open" || conn.parked === true) {
            return false;
        }

        if (this.shardHasLiveWork(key) || this.effectiveConnectionContext(key) !== undefined || Date.now() < (conn.releaseNotBefore ?? 0)) {
            return true;
        }

        this.parkShard(conn);

        return false;
    }

    /**
     * Close `conn`'s socket on purpose and leave the rest of the connection as a dropped one is: the
     * subscriptions keep their resume cursors and are marked unanswered, so the reopen resubscribes. No
     * reconnect is armed (see {@link handleDisconnect}).
     */
    private parkShard(conn: ShardConnection): void {
        /* eslint-disable no-param-reassign -- mutate the shared ShardConnection state machine in place, as `teardownConnection` does */
        conn.parked = true;

        const { socket } = conn;

        // Released BEFORE closing, so a `close` event dispatched synchronously trips the identity guard
        // instead of running a second disconnect.
        conn.socket = undefined;
        /* eslint-enable no-param-reassign */

        try {
            socket?.close();
        } catch {
            /* ignore */
        }

        this.handleDisconnect(conn);
    }

    /** Reopen every parked socket: the tab is visible again. */
    private resumeParkedSockets(): void {
        for (const conn of this.connections.values()) {
            if (conn.parked === true) {
                this.ensureSocket(conn.shardKey);
            }
        }
    }

    /**
     * Close a non-default shard's socket once nothing uses it, after
     * {@link IDLE_SHARD_CLOSE_MS} so a quick leave-and-return reuses it. The
     * connection record is dropped; the shard is remembered in
     * {@link idleClosedShards}, so writes to it keep the gating a connected shard
     * gets — sent over HTTP, and queued if the network is down (a queued write
     * reopens the socket to flush). A later subscription reconnects it.
     * Every release path calls this; the timer re-checks, so a shard picked up
     * again in the meantime stays open.
     */
    private releaseIdleShard(shardKey: string | undefined): void {
        const key = connectionKey(shardKey);
        const conn = this.connections.get(key);

        // The default shard is the client's home connection — never idled out.
        if (this.closed || key === "" || conn === undefined) {
            return;
        }

        clearTimeout(conn.idleTimer);

        conn.idleTimer = setTimeout(() => {
            conn.idleTimer = undefined;

            if (this.closed || this.connections.get(key) !== conn || this.shardInUse(key)) {
                return;
            }

            if (conn.wasEverConnected) {
                this.idleClosedShards.add(key);
            }

            this.teardownConnection(conn);
            this.connections.delete(key);
            this.emitConnectionStatus();
        }, IDLE_SHARD_CLOSE_MS);
    }

    /** Forget a finished or cancelled stream; it may have been what held its shard open. */
    private forgetStream(id: string): void {
        const stream = this.streams.get(id);

        this.streams.delete(id);
        this.frameRetries.cancel(id);

        if (stream) {
            this.releaseIdleShard(stream.shardKey);
        }
    }

    /**
     * Tear down one {@link ShardConnection}'s live state: clear its reconnect/
     * connect timers, stop its heartbeat, and close its socket (if any).
     * Shared by `close()` (terminal) and the cross-tab `onStopBeingLeader`
     * handler (demoted, but still alive) so a demoted leader can't leak a
     * pending `reconnectTimer` or an open socket's `heartbeatTimer` the way
     * an inline `conn.socket?.close()` — which skips both — used to.
     *
     * Settles this shard's in-flight streams first. The teardown clears
     * `conn.socket` BEFORE the real `close` event fires, so that event trips
     * `openManagedSocket`'s identity guard (`conn.socket !== socket`) and
     * returns — meaning `handleDisconnect`, the only other place that settles a
     * shard's streams, never runs for this connection again. `close()` already
     * failed and cleared `this.streams` before it gets here, so this is a no-op
     * on that path; the cross-tab demotion path is the one where a consumer's
     * `for await` used to block forever with no error and no completion.
     */
    private teardownConnection(conn: ShardConnection): void {
        /* eslint-disable no-param-reassign -- mutate the shared, long-lived ShardConnection record so every timer/socket field observes the same teardown (matches `handleDisconnect`'s established pattern in this file) */
        conn.polling.stop();

        const streamKey = connectionKey(conn.shardKey);

        for (const [id, stream] of this.streams) {
            if (connectionKey(stream.shardKey) !== streamKey) {
                continue;
            }

            this.streams.delete(id);
            stream.handle.fail(new LunoraError("STREAM_DISCONNECTED", "stream terminated: the connection carrying it was torn down"));
        }

        // Every consumer these frames belonged to was just failed above, and the
        // socket they were waiting on is going away — drop them rather than
        // leaving them attached to a connection record the caller may reuse.
        // Queued unsubscribes go the same way: when a socket closes the server
        // drops its live subscriptions and detaches its stream consumers, so
        // none of them needs a message.
        conn.pendingStreams = undefined;
        conn.pendingUnsubscribes = [];
        // `handleDisconnect` never runs for this socket (see above), so un-ack its
        // subscriptions here: a frame in flight on it will never be answered.
        this.markShardPendingAck(conn.shardKey);
        this.clearResubscribeQueue(conn);
        this.clearConnectionTimers(conn);
        clearTimeout(conn.idleTimer);
        conn.idleTimer = undefined;
        stopHeartbeat(conn);

        const { socket } = conn;

        if (socket) {
            // Released BEFORE closing, so a `close` event dispatched synchronously
            // trips the identity guard instead of arming a reconnect.
            conn.socket = undefined;

            try {
                socket.close();
            } catch {
                /* ignore */
            }
        }

        conn.wsState = "closed";
        /* eslint-enable no-param-reassign */
    }

    /**
     * Build (but do not start) this client's `TabCoordinator`. Extracted out of
     * the constructor so `setAuthToken` can rebuild it on an identity change —
     * the default channel name embeds the identity fingerprint (see below), so
     * a new identity needs a new coordinator on a new channel. The callback
     * bodies are the drift-sensitive region (a hand-merged identity guard on
     * the shard message listener sits ahead of an extracted `lastFrameAt`
     * stamp elsewhere in this file) — moved verbatim, not reflowed.
     */
    private createTabCoordinator(): TabCoordinator {
        // Scope the channel to this deployment + identity so two same-origin
        // tabs signed in as different users (or two different Lunora apps on
        // one origin) never share a leader or a query result — see the durable
        // read-cache identity gate this mirrors (`identityFingerprint()`'s
        // docblock, and the `entry.identity === this.identityFingerprint()`
        // check at the cache-peek/hydration-seed sites). `anon` is a stable,
        // non-secret label for "no identity yet" (signed-out or not-yet-resolved) —
        // distinct from the fingerprint's own `null` sentinel, which can't appear
        // in a channel-name string. The fingerprint itself is already a
        // non-reversible stamp (see its docblock), so this introduces no new
        // exposure class; `this.url` is not a secret to same-origin script either.
        const channelName = `lunora-bridge::${this.url}::${this.identityFingerprint() ?? "anon"}`;

        // The leader and follower hooks run against this host. It exposes operations on the
        // client, so the hooks reach no state of their own.
        const leadership: TabLeadershipHost = {
            activeShapes: () => [...this.shapeSubscriptions.values()],
            activeSubscriptions: () => this.subscriptions.all(),
            awaitLeaderAnswers: () => {
                this.awaitLeaderAnswers();
            },
            broadcastStatus: (status, identity) => {
                this.broadcastConnectionStatus(status, identity);
            },
            closeConnections: () => {
                for (const [key, conn] of this.connections) {
                    this.teardownConnection(conn);
                    this.connections.delete(key);
                }
            },
            claimsRetired: () => {
                // A warm query holds a value read under the claims just retired and has no consumer to withdraw it from; a remount reads it as complete.
                this.warmQueries.retireAll();
                // Dropping it handed its seed back here, and no blank can name an entry nothing subscribes to: what was read under the retired claims must not seed the next consumer.
                this.hydratedQueryCache.clear();
                this.replica?.identityRetired();
            },
            computeStatus: () => this.computeStatus(),
            emitConnectionStatus: () => {
                this.emitConnectionStatus();
            },
            ensureSocket: (shardKey) => {
                this.ensureSocket(shardKey);
            },
            flushOfflineQueues: () => {
                this.flushAllOfflineQueues();
            },
            identityFingerprint: () => this.identityFingerprint(),
            isLeader: () => this.tabCoordinator?.isLeader() === true,
            leader: this.leader,
            ownClaims: (key, retry, frameClaims) => this.followerClaims(key, retry, frameClaims),
            queueResubscribe: (state) => {
                this.queueResubscribe(state);
            },
            queuedShardKeys: () => this.queuedOfflineShardKeys,
            clientIdentifier: () => this.clientId,
            dropCacheSeed: (key) => {
                this.dropCacheSeed(key);
            },
            ackAndAdvanceCursor: (state, cursor, epoch) => {
                this.ackAndAdvanceCursor(state, cursor, epoch);
            },
            settleAwaitedAnswer: (state, readable) => {
                this.settleAwaitedAnswer(state, readable);
            },
            subscription: (key) => this.subscriptions.get(key),
            confirmed: (state) => this.mirrorBase(state),
        };

        return new TabCoordinator({
            channelName,
            onBecomeLeader: () => {
                onBecomeLeader(leadership);
            },
            onStopBeingLeader: () => {
                onStopBeingLeader(leadership);
            },
            onConnectionStatus: (status, identity, shards) => {
                onLeaderStatus(leadership, status, identity, shards);
            },
            onClaimsRetired: (identity) => {
                onFollowerClaimsRetired(leadership, identity);
            },
            onSubscriptionData: (key, data, cursor, epoch, identity, claims, blank) => {
                onFollowerSubscriptionData(leadership, key, data, cursor, epoch, identity, claims, blank);
            },
            onLeaderClaimAnswered: () => {
                onLeaderClaimAnswered(leadership);
            },
            onSubscriptionError: (key, error, identity, claims) => {
                onFollowerSubscriptionError(leadership, key, error, identity, claims);
            },
            onSubscriptionSettled: (key, cursor, epoch, lastMutationId, clientId, identity, claims) => {
                onFollowerSubscriptionSettled(leadership, key, cursor, epoch, lastMutationId, clientId, identity, claims);
            },
        });
    }

    // --- Internals ----------------------------------------------------------

    /** The body of {@link batch}, abortable by the caller's deadline (`batch`'s own, or the polling fallback's timeout). */
    private async sendBatch(
        calls: ReadonlyArray<{ args?: Record<string, unknown>; fn: FunctionReference; shardKey?: string }>,
        signal?: AbortSignal,
    ): Promise<BatchSlot[]> {
        this.assertOpen();

        if (!this.fetchImpl) {
            throw new LunoraError("INTERNAL", "LunoraClient: no `fetch` implementation available");
        }

        if (calls.length === 0) {
            return [];
        }

        const response = await this.fetchImpl(joinUrl(this.url, RPC_BATCH_PATH), {
            body: JSON.stringify({
                calls: calls.map((call, index) => {
                    return {
                        args: encodeCallArgs(call.args ?? {}, `args for batch call '${call.fn.__lunoraRef}'`),
                        functionPath: call.fn.__lunoraRef,
                        id: index,
                        shardKey: call.shardKey,
                    };
                }),
            }),
            headers: this.rpcRequestHeaders({ attachBookmark: true }),
            method: "POST",
            signal,
        });

        const bookmark = response.headers.get("x-d1-bookmark");

        if (bookmark) {
            this.bookmark.set(bookmark);
        }

        let body: { error?: unknown; results?: { body?: unknown; id?: number }[] };

        try {
            body = await response.json();
        } catch {
            throw withResponseHeaders(
                new LunoraError("INTERNAL", `LunoraClient: batch response was not JSON (status ${response.status.toString()})`),
                response.headers,
            );
        }

        const envelope = errorEnvelopeOf(body);

        // A whole-batch rejection (bad request, method, or a per-entry authorization
        // denial that fails the batch closed BEFORE any dispatch) comes back as a
        // non-2xx `{ error }` with no `results` — surface it like a single call
        // rather than reporting every slot as an opaque "no result". An `error`
        // slot with no envelope in it (a proxy's page) is classified by status
        // instead, per §4.2.
        if (!response.ok || (envelope !== undefined && !body.results)) {
            if (envelope !== undefined) {
                throw withResponseHeaders(reconstructError(envelope), response.headers);
            }

            throw withResponseHeaders(
                new LunoraError("INTERNAL", `LunoraClient: batch request failed (status ${response.status.toString()})`),
                response.headers,
            );
        }

        // Each entry is dispatched as an independent single call server-side, so
        // each carries its own commit cursor — recorded under its OWN shard, or a
        // batched write would leave no read-your-writes requirement behind at
        // all. Read off the raw envelopes because `demuxBatchResults` keeps only
        // the result value.
        //
        // No outbound `x-lunora-min-seq` per entry: the batch route forwards
        // straight to the owner shard and is never replica-served, so a
        // per-entry freshness requirement would constrain nothing. What these
        // cursors constrain is the SINGLE reads that follow.
        for (const entry of body.results ?? []) {
            const commitCursor = (entry.body as { commitCursor?: unknown } | undefined)?.commitCursor;

            if (typeof entry.id === "number" && typeof commitCursor === "number") {
                this.recordShardCursor(calls[entry.id]?.shardKey, commitCursor);
            }
        }

        return demuxBatchResults(body.results ?? [], calls.length, response.headers);
    }

    /**
     * The body of {@link mutation}, also saying whether the write committed. `committed` is
     * `false` only when a durable outbox took the write, which resolves at once
     * with no server result.
     */
    private async runMutation<F extends FunctionReference>(
        function_: F,
        args: ArgsOf<F>,
        callOptions: MutationCallOptions<unknown, unknown, ArgsOf<F>>,
    ): Promise<{ committed: boolean; value: ReturnOf<F> }> {
        this.assertOpen();

        // Forced here, where every mutation path converges, so no caller can route a
        // sensitive argument into the offline queue or the outbox.
        const options = forceOnlineOnlyWhenSensitive(function_, callOptions);

        const argsRecord = args as Record<string, unknown>;

        // One stable idempotency key per logical mutation, shared by the direct
        // send and any offline-queue replay of this write (the entry reuses it as
        // its `id`). Lets the server dedup a replayed-but-already-committed write.
        // A durable outbox replay passes the original key back via `mutationId` so
        // its retry stays server-idempotent instead of minting a fresh key.
        const mutationId = options.mutationId ?? nextId();

        // Taken before any await or send: a write that only reaches the queue after its direct send fails
        // must still replay ahead of the ones issued while that send was in flight.
        const issueSeq = this.offlineQueue.nextIssueSeq();

        // A durable replay's credential, redeemed before any await: the request
        // below is sent with the bearer its verdict judged, not the live one.
        const replay = this.takeReplayCredential(options.replayCredential);

        // Read BEFORE the first `await` below, and reused by every path out of this call. See `composedBaselineFor`.
        const composedBaselineSeq = this.composedBaselineFor(options.replayBaseline, options.shardKey);

        // Before any optimistic layer is applied and before anything can reach the
        // queue or a persistence adapter.
        this.refuseOnlineOnlyWhenDown(function_.__lunoraRef, options);

        const retirements = this.identityRetirements;

        // Apply optimistic updates to any subscriber listening on this fn. Both
        // APIs ride the same rebaseable, cursor-gated layer engine: the per-call
        // `optimistic` transform patches the matching (fn, args, shard)
        // subscription, and the Convex-parity `optimisticUpdate` callback patches
        // many queries at once via a localStore (each `setQuery` a constant layer).
        // Their `confirm`/`rollback` closures collect into shared lists — all
        // confirmed on success, all unwound (LIFO) on failure.
        const { confirms: optimisticConfirms, rollbacks: optimisticRollbacks } = this.applyOptimisticUpdates(
            function_.__lunoraRef,
            argsRecord,
            options.shardKey,
            options.optimistic,
        );

        this.applyOptionalOptimisticUpdate(
            options.optimisticUpdate,
            args,
            options.shardKey,
            optimisticRollbacks,
            optimisticConfirms,
            () => this.identityRetirements === retirements,
        );

        // Ordering barrier: a post-reconnect replay of THIS shard's queued writes
        // may be in flight. `onOpen` sets `wsState = "open"` before it starts the
        // flush, so without this the gate below is already false and a brand-new
        // write would race the replay of an older, queued write to the same
        // document — last-writer-wins then silently resurrects the older value.
        // Undefined (no replay running) is the overwhelmingly common case and
        // costs nothing; the gate is re-read AFTER the wait so a socket that
        // dropped again in the meantime queues this write instead of sending it.
        // An online-only write does not wait for the flush: it is sent or refused
        // now, never queued behind it (see `MutationCallOptions.onlineOnly`).
        const replaying = options.onlineOnly ? undefined : this.offlineFlushes.get(connectionKey(options.shardKey));

        if (replaying !== undefined) {
            await replaying;
        }

        // Queue while offline (only mutations — queries fail fast). The gate is
        // read after the wait above, so a socket that dropped meanwhile queues
        // this write instead of sending it.
        const { httpFirst, midReconnect, shouldQueueOffline, socketDown } = this.writeQueueGate(options.shardKey);

        // Second half of the ordering barrier above, for the case the barrier
        // cannot cover: a queued write can be HELD at flush time (its identity
        // isn't known yet — see `replayGateVerdict`), and a held queue
        // publishes no `offlineFlushes` entry to wait on. This write would then
        // go out live over the open socket and land BEFORE the older queued one;
        // last-writer-wins silently resurrects the older value. So while the
        // durable path still holds anything for this shard, go behind it.
        //
        // The durable path's OWN replay is the exception to this and to the two
        // offline gates below: it re-enters here carrying `replayBaseline` (every
        // durable replay pins one), is already persisted, and re-queueing it would
        // loop it back into the queue it is draining. A caller-supplied
        // `mutationId` alone is not a replay: `importRows` and app code pass one
        // for idempotency, and those writes must still go behind the queue.
        //
        // With a durable outbox this is process-wide, not per shard: the sink
        // reports only its total depth. Over-inclusion costs a write a trip
        // through the outbox, under its own `mutationId`, which is safe.
        // An online-only write is never queued behind the backlog: it goes out now.
        const queuedAhead = !options.onlineOnly && shouldQueueOffline && options.replayBaseline === undefined && this.hasPendingWriteAhead(options.shardKey);

        const enqueue = async (ambiguousSend = false): Promise<{ committed: boolean; value: ReturnOf<F> }> =>
            this.enqueueOfflineMutation(
                function_,
                argsRecord,
                options.shardKey,
                composedBaselineSeq,
                mutationId,
                optimisticRollbacks,
                optimisticConfirms,
                // Its precondition already held when the direct send went out. Re-running it before the retry
                // would fail on the very frame the write's own commit pushed, and reject a write that landed.
                ambiguousSend ? undefined : options.precondition,
                options.mutationId,
                replay?.stamp,
                ambiguousSend,
                issueSeq,
            );

        // The early refusal ran before the optimistic updates above, and those are
        // user code that can drop the shard, so the gate is read again here.
        this.refuseOnlineOnlyWhenDown(function_.__lunoraRef, options, optimisticRollbacks);

        // A durable replay that finds the connection down or reconnecting fails
        // instead: queued again, it would be persisted as a NEW write behind newer
        // ones while the outbox counted the original as committed, losing its FIFO
        // place and its rollback handle. The outbox keeps the original and retries.
        if (options.replayBaseline !== undefined && (socketDown || midReconnect)) {
            rollbackOptimistic(optimisticRollbacks);
            this.refuseDurableReplayNotSent(socketDown, options.shardKey);
        }

        if (socketDown || midReconnect || queuedAhead) {
            return enqueue();
        }

        // A shard's reconnect flush waits for this send (see `flushOfflineQueue`): when it fails ambiguously it
        // is queued from the catch below, and the flush must not drain a later write ahead of it. Registered only
        // here, after the barrier wait above, so the flush never waits on a send that is itself waiting for it.
        // Only a send the catch below can queue is tracked: waiting on any other would stall the flush behind a
        // hung request for nothing. A durable replay runs inside the flush and is not tracked.
        const queueable: QueueableSend = { ...options, shouldQueueOffline };
        const releaseDirectSend = this.trackQueueableSend(queueable);

        let commitCursor: number | undefined;
        try {
            const result = (await this.sendAfterDefaultShardProbe(
                options.shardKey,
                { bearer: this.authToken, cookieSubject: this.authSubject, epoch: this.orderEpoch, subject: this.bearerSubject },
                (answerProbe, bearer, expectSubject) => {
                    const order = this.takeOrder(options);

                    return this.rpc(function_.__lunoraRef, argsRecord, options.shardKey, {
                        authToken: bearer,
                        baselineSeq: composedBaselineSeq,
                        captureBookmark: true,
                        clientId: options.replayClientId,
                        expectSubject,
                        clientOrder: order.clientOrder,
                        ...replay?.flags,
                        mutationId,
                        onCommitCursor: (cursor) => {
                            commitCursor = cursor;
                        },
                    }).finally(() => {
                        answerProbe();
                        order.settle();
                    });
                },
            )) as ReturnOf<F>;

            // Confirm each per-call optimistic layer against the write's committed
            // CDC cursor: the layer drops gaplessly when (or once) a frame at that
            // cursor lands — never on this RPC-resolve timing, which races the WS
            // broadcast.
            for (const confirm of optimisticConfirms) {
                confirm(commitCursor);
            }

            return { committed: true, value: result };
        } catch (error) {
            // Polling (or an idle-closed shard) sent this write over HTTP instead
            // of queueing it, and the request never reached the origin: the
            // network is down. Queue it under the same key, as it would have been
            // had the drop been noticed first. A `TypeError` from an arg the codec cannot
            // encode is not a network failure, hence the re-check.
            // `httpFirst` is kept from the send: it says which transport the request
            // took, which does not change while it is in flight. The socket is read
            // live, because a socket that dropped during the request is the failure
            // an online-only write must be refused for.
            const wireFailure = isWireFailure(error, argsRecord);
            const networkDown = httpFirst && shouldQueueOffline && wireFailure;
            const socketOpenNow = this.ownSocketOpen(options.shardKey);

            //
            // The same holds for any failure that leaves the write's fate unknown — a
            // `fetch` that rejected after the request left, a request that timed out, an
            // edge page with no verdict in it. The server may well have committed, so
            // rolling back and rethrowing would show the user a write that is in fact
            // there (and invite a double submit). Retry it from the queue under the
            // same `mutationId`, which the server dedups. A coded server verdict is not
            // ambiguous and still rejects; a durable replay (it carries a baseline) is
            // already owned by a queue and reports to it.
            //
            // Not for an outbox app: its sink would accept the write and resolve `undefined`
            // where this used to reject, and it owns its own retry policy.
            if (
                // Not queued: an online-only write (refused, never retried from the queue), a send without a `fetch`
                // (nothing was sent and nothing ever will be: tell the caller now rather than retry to the cap), an
                // outbox app, or a durable replay.
                this.sendMayBeQueuedOnFailure(queueable) &&
                (error instanceof TypeError || error instanceof TransportError) &&
                isEncodable(argsRecord)
            ) {
                // A failed HTTP send may have committed before its response was lost, so the write is always queued as
                // ambiguous: it drops its precondition and replays under its mutation id, which the origin deduplicates.
                const queued = enqueue(true);

                // Over a socket that is still open nothing else will flush the queue.
                this.noteHeldRetryDelay(options.shardKey);
                this.scheduleRateLimitedRetry(options.shardKey);

                // Not awaited: `queued` settles only once a flush replays it, and that flush waits for the
                // `releaseDirectSend` in the `finally` below.
                return queued;
            }

            this.settleFailedDirectWrite(error, commitCursor, optimisticConfirms, optimisticRollbacks, replay?.flags.authToken);

            // An online-only write is never queued, so a transport failure with no open
            // socket is refused with the typed error whether or not the shard ever
            // connected: before the first connect nothing was queued either way. The
            // transport failure rides along as its `cause`.
            if (refusesAsNotQueued(options.onlineOnly, networkDown, wireFailure, socketOpenNow)) {
                throw offlineNotQueuedError(function_.__lunoraRef, error);
            }

            throw error;
        } finally {
            releaseDirectSend();
        }
    }

    /**
     * Refuses an `onlineOnly` write whose shard's connection is down or reconnecting,
     * the states in which a normal write is queued. Reads the gate synchronously, so
     * the refusal is immediate. Called again after the optimistic updates have been
     * applied, which is user code and may have dropped the shard: `optimisticRollbacks`
     * unwinds those layers before the refusal.
     */
    private refuseOnlineOnlyWhenDown(
        functionPath: string,
        options: Pick<MutationCallOptions, "onlineOnly" | "shardKey">,
        optimisticRollbacks: (() => void)[] = [],
    ): void {
        if (!options.onlineOnly) {
            return;
        }

        const gate = this.writeQueueGate(options.shardKey);

        if (gate.socketDown || gate.midReconnect) {
            rollbackOptimistic(optimisticRollbacks);

            throw offlineNotQueuedError(functionPath);
        }
    }

    /**
     * Whether this tab's own socket is open for the shard. A follower tab has no socket
     * of its own: the status it reads is the leader's, which carried no part of the
     * request that just failed, so it never counts as open.
     */
    private ownSocketOpen(shardKey: string | undefined): boolean {
        if (this.tabCoordinator !== undefined && !this.tabCoordinator.isLeader()) {
            return false;
        }

        return this.writeQueueGate(shardKey).socketOpen;
    }

    /**
     * Whether a write on `shardKey` would be queued if it failed right now, and
     * which gate would queue it. A follower tab has no `ShardConnection` of its own —
     * `connectionGateState` derives the same triple from the mirrored leader status.
     */
    private writeQueueGate(shardKey: string | undefined): {
        httpFirst: boolean;
        midReconnect: boolean;
        shouldQueueOffline: boolean;
        socketDown: boolean;
        socketOpen: boolean;
    } {
        const { hasSocket, idleClosed, polling, wasEverConnected, wsState } = this.connectionGateState(shardKey);
        const { queueBeforeFirstConnect } = this.offlineQueue;
        const connectedGate = wasEverConnected || queueBeforeFirstConnect;
        const shouldQueueOffline = this.WebSocketImpl !== undefined && connectedGate;
        // While polling reaches the origin, a reconnect attempt is always armed
        // behind it, so `wsState` reads `"connecting"` or `"idle"` for as long as
        // the upgrade is refused. HTTP works, so neither may queue the write. A
        // shard whose idle socket was closed is tried over HTTP first too: it is
        // not offline, it just has no socket (see `connectionGateState`).
        const httpFirst = polling || idleClosed;
        const midReconnect = wsState === "connecting" && connectedGate && !httpFirst;
        const socketDown = wsState !== "open" && !hasSocket && shouldQueueOffline && !httpFirst;

        return { httpFirst, midReconnect, shouldQueueOffline, socketDown, socketOpen: wsState === "open" };
    }

    /**
     * Unwind a direct write's optimistic layers after its RPC threw — or keep
     * them, when it threw only because a COMMITTED result did not decode: the
     * write happened, so its predicted value stays until the confirming frame
     * supersedes it.
     */
    private settleFailedDirectWrite(
        error: unknown,
        commitCursor: number | undefined,
        optimisticConfirms: ((commitCursor: number | undefined) => void)[],
        optimisticRollbacks: (() => void)[],
        replayAuthToken?: null | string,
    ): void {
        // A durable replay the worker refused for another user's cookie:
        // learn who that is, so the sink's next attempt is gated on it.
        this.noteIdentityMismatch(error);

        // A durable replay refused for the credential it was judged under.
        if (replayAuthToken !== undefined) {
            this.noteReplayAuthRefusal(error, replayAuthToken);
        }

        if (isUndecodableResult(error)) {
            for (const confirm of optimisticConfirms) {
                confirm(commitCursor);
            }

            return;
        }

        // LIFO rollback: see the offline-queue reject path above.
        rollbackOptimistic(optimisticRollbacks);
    }

    /**
     * Hand a write to the durable outbox. `false` when the sink declined it
     * (`OutboxDeclinedError`: it cannot store it durably in this tab right now),
     * leaving the write, and its optimistic layers, for the built-in queue.
     */
    private async delegateToOutbox(
        outbox: OutboxSink,
        functionPath: string,
        argsRecord: Record<string, unknown>,
        shardKey: string | undefined,
        baselineSeq: number | undefined,
        optimisticRollbacks: (() => void)[],
        callerMutationId: string | undefined,
        issuingIdentity: string | null,
    ): Promise<boolean> {
        this.outboxMutationCounter += 1;
        const outboxMutationId = this.outboxMutationCounter;

        try {
            await outbox.enqueue({
                args: argsRecord,
                // The view the caller composed against, handed over so the sink
                // can replay it verbatim — see `OutboxMutation.baselineSeq`.
                baselineSeq,
                clientId: this.clientId,
                functionPath,
                // The caller's own `mutationId` when it passed one (an
                // `importRows` chunk): its replay must dedup against the key a
                // resumed run sends again. Otherwise a random suffix, never the
                // counter: a stable `clientId` comes back after every reload and
                // in every tab, and the counter restarts at 1 each time, so a new
                // write would be answered from an old one's cached result.
                idempotencyKey: callerMutationId ?? `${this.clientId}:${nextId()}`,
                identity: issuingIdentity,
                mutationId: outboxMutationId,
                ...(this.persistenceVersion === undefined ? {} : { version: this.persistenceVersion }),
                // The only signal that can take this write's predicted value
                // back off the screen: the caller's drop leaves it displayed, and
                // the permanent verdict is reached out of band, in the sink's
                // replay. Omitted when there is nothing to roll back.
                ...(optimisticRollbacks.length > 0 && {
                    onRejected: () => {
                        rollbackOptimistic(optimisticRollbacks);
                    },
                }),
                shardKey,
            });
        } catch (error) {
            if (error instanceof OutboxDeclinedError) {
                return false;
            }

            rollbackOptimistic(optimisticRollbacks);

            throw error instanceof Error ? error : new Error(String(error));
        }

        return true;
    }

    /**
     * Persist a mutation that can't go out on the wire right now (offline, or
     * mid-reconnect after a prior connect). The optimistic update has already
     * been applied by `mutation`; this only chooses the durable write path and
     * rolls the optimistic write back if persistence is rejected.
     *
     * Two paths: when an `outbox` sink is wired (the `@lunora/db` executor) it
     * owns persistence + at-least-once replay, so we delegate and return
     * optimistically (confirmation rides the synced view). Otherwise, or when the
     * sink declines the write (it cannot store it in this tab right now), the
     * built-in `OfflineQueue` resolves/rejects the returned promise on replay.
     */
    private async enqueueOfflineMutation<F extends FunctionReference>(
        function_: F,
        argsRecord: Record<string, unknown>,
        shardKey: string | undefined,
        baselineSeq: number | undefined,
        mutationId: string,
        optimisticRollbacks: (() => void)[],
        optimisticConfirms: ((commitCursor: number | undefined) => void)[],
        precondition: (() => boolean) | undefined,
        callerMutationId: string | undefined,
        replayStamp: null | string | undefined,
        ambiguousSend: boolean,
        issueSeq: number,
    ): Promise<{ committed: boolean; value: ReturnOf<F> }> {
        // Bind the issuing identity at enqueue time so the write can only replay
        // under the same identity (see flushOfflineQueue). A durable replay going
        // back into the queue keeps the identity its verdict judged: whoever signed
        // in since must not inherit it as their own.
        const issuingIdentity = replayStamp === undefined ? this.writeIdentityStamp() : replayStamp;

        if (
            this.outbox &&
            (await this.delegateToOutbox(
                this.outbox,
                function_.__lunoraRef,
                argsRecord,
                shardKey,
                baselineSeq,
                optimisticRollbacks,
                callerMutationId,
                issuingIdentity,
            ))
        ) {
            // The unified outbox (a `@lunora/db` app) manages its own optimistic
            // overlays via the checkpoint watermark; a raw per-call optimistic layer
            // can't be cursor-confirmed through this path, so drop it now (confirm
            // with no cursor) rather than leak it onto every later frame. The value
            // stays on screen, as it should for a durably queued write — the
            // `onRejected` handle is what removes it if the replay dies.
            for (const confirm of optimisticConfirms) {
                confirm(undefined);
            }

            return { committed: false, value: undefined as ReturnOf<F> };
        }

        // The sink's decision is awaited, and `close()` may have cleared the queue meanwhile: a
        // write queued after that would never settle, since nothing flushes a closed client.
        if (this.closed) {
            rollbackOptimistic(optimisticRollbacks);

            throw new LunoraError("CLIENT_CLOSED", "LunoraClient closed");
        }

        const value = await new Promise<ReturnOf<F>>((resolve, reject) => {
            const entry: QueuedMutation<ReturnOf<F>> = {
                ambiguousSend,
                args: argsRecord,
                functionPath: function_.__lunoraRef,
                // A live caller is awaiting this Promise, so a terminal verdict
                // reaches them directly; the observer event carries
                // `hadAwaiter: true`. Hydrated replays leave this unset.
                liveAwaiter: true,
                // Sampled by `mutation` before it awaited anything, and replayed
                // verbatim — see `OutboxMutation.baselineSeq`.
                baselineSeq,
                // Reuse the call's idempotency key as the queue id so the replay
                // carries the same `x-lunora-mutation-id` the server dedups on.
                id: mutationId,
                issueSeq,
                // Persisted alongside the write so a replay (including one after a
                // reload) namespaces server-side under the id that ISSUED it — the
                // standalone client's own id is per-session, and an anonymous
                // caller's `__idempotency` row is keyed by it.
                clientId: this.clientId,
                // Persist the stamp alongside the record so a hydrated write can
                // only replay under the identity that queued it.
                identity: issuingIdentity,
                // Optional precondition checked before replay — see drainConflict.
                precondition: this.holdWhileUnanswered(precondition),
                // Confirm the per-call optimistic layer(s) against the commit cursor
                // the flush replay echoes (see flushOfflineQueue).
                onCommit: (commitCursor) => {
                    for (const confirm of optimisticConfirms) {
                        confirm(commitCursor);
                    }
                },
                reject: (error) => {
                    // Drop this write's identity stamp on any rejection (overflow
                    // eviction, identity change, close) so the `queuedIdentities`
                    // map can't leak entries for writes the queue has already
                    // discarded — `mutationId` is the entry's stable id.
                    this.queuedIdentities.delete(mutationId);

                    // A write that committed with an undecodable result was
                    // already confirmed through `onCommit`; only a write that
                    // did NOT happen takes its predicted value back.
                    if (!isUndecodableResult(error)) {
                        rollbackOptimistic(optimisticRollbacks);
                    }

                    reject(error instanceof Error ? error : new Error(String(error)));
                    // A dropped write may have been what held its shard's socket open.
                    this.releaseIdleShard(shardKey);
                },
                resolve,
                shardKey,
            };

            this.offlineQueue.enqueue<ReturnOf<F>>(entry);
            // Track the shard so a follower tab (no `ShardConnection` of its
            // own to iterate) knows to flush it once the mirrored leader
            // status turns `"connected"` — see `flushAllOfflineQueues`.
            this.queuedOfflineShardKeys.add(shardKey);
            // A queued write flushes when its shard's socket opens, so make sure
            // one is coming: a shard never subscribed to (or whose idle socket was
            // closed) has no connection that would ever reconnect on its own.
            this.ensureSocket(shardKey);

            // `enqueue` assigns `entry.id` when absent; stamp the captured
            // identity against it for the flush-time check.
            if (entry.id !== undefined) {
                this.queuedIdentities.set(entry.id, issuingIdentity);
            }

            // A write that went behind an outbox backlog the sink then declined is queued while
            // the socket is already open, after the open-time flush: nothing else would send it.
            // An ambiguous send is queued on an open socket on purpose, to retry on its backoff.
            if (this.outbox !== undefined && !ambiguousSend && isLiveStatus(this.computeStatus())) {
                this.flushOfflineQueue(shardKey).catch(() => undefined);
            }
        });

        return { committed: true, value };
    }

    /**
     * Is a write for this shard still sitting in the durable path, waiting to
     * replay? Drives the FIFO gate in {@link mutation}: a live write must never
     * overtake one that is queued (or held) ahead of it.
     *
     * Both durable paths answer: the built-in {@link OfflineQueue}
     * knows its entries' shard keys, while an {@link OutboxSink} reports only a
     * process-wide depth (the executor's pending count is not shard-scoped) —
     * over-inclusion there costs a write a trip through the outbox it could have
     * skipped, which is the same trip the writes ahead of it are taking anyway.
     * The built-in queue is asked even with a sink wired, because a write the
     * sink declined waits there.
     */
    private hasPendingWriteAhead(shardKey: string | undefined): boolean {
        const key = connectionKey(shardKey);

        return (this.outbox?.pending?.() ?? false) || this.offlineQueue.hasPending((item) => connectionKey(item.shardKey) === key);
    }

    /**
     * Restore offline mutations persisted in a prior session and open a socket
     * for each shard they target so they flush once the WS reconnects. Failures
     * are swallowed — a broken durable store must not stop the client booting.
     */
    private async hydratePersistedQueue(): Promise<void> {
        try {
            const shardKeys = await this.offlineQueue.hydrate();

            for (const shardKey of shardKeys) {
                // Track the shard even on a follower tab, where `ensureSocket`
                // is a no-op — `flushAllOfflineQueues` is what actually
                // replays a follower's restored writes, once the mirrored
                // leader status turns `"connected"`.
                this.queuedOfflineShardKeys.add(shardKey);
                this.ensureSocket(shardKey);
            }
        } catch {
            /* durable store unavailable — boot without restored writes */
        }
    }

    /**
     * Re-queue the durable offline writes — but only as the multi-tab LEADER. The
     * persisted queue is shared across a profile's tabs; without coordination
     * every tab would re-queue and replay the same writes (correct only because
     * the server dedups by idempotency key, but wasteful + racy). A Web Lock makes
     * exactly one tab hydrate; it holds the lock for its lifetime, so when it
     * closes another tab acquires the lock and takes over. Falls back to
     * unconditional hydration where Web Locks are unavailable (React Native, older
     * browsers, SSR) — single-context there, so no coordination is needed.
     */
    private hydrateAsOutboxLeader(): void {
        const hydrate = (): void => {
            this.hydratePersistedQueue().catch(() => undefined);
        };
        const locks = (globalThis as { navigator?: { locks?: LockManager } }).navigator?.locks;

        if (!locks) {
            // No Web Locks (React Native / older browser / SSR) — single context,
            // no coordination needed.
            hydrate();

            return;
        }

        locks
            // Lock request rejected/aborted → fall back to direct hydration.
            .request(`lunora:outbox-leader:${this.url}`, () => {
                // Leadership acquired. Hydrate once, then hold the lock (an
                // unresolved promise) until close() releases it — at which point
                // the next tab waiting on the lock becomes leader.
                if (!this.closed) {
                    hydrate();
                }

                return new Promise<void>((resolve) => {
                    if (this.closed) {
                        resolve();

                        return;
                    }

                    this.outboxLeaderRelease = resolve;
                });
            })
            .catch(hydrate);
    }

    /**
     * Load every cached query so a `subscribe()` for the key seeds its initial
     * value off disk.
     *
     * The load is asynchronous but every framework adapter subscribes
     * SYNCHRONOUSLY at mount, so the subscriptions that most want the cache
     * already exist by the time it lands. Those are seeded here and their entry
     * is dropped: an entry that stayed in {@link hydratedQueryCache} behind a
     * live subscription would be consumed by the NEXT subscribe of the same key
     * (a remount after navigating away) and replay the previous session's value
     * over whatever the socket had since delivered. A cache entry therefore
     * never outlives a live subscription for its key — it is either handed to
     * that subscription or discarded.
     *
     * Only keys with no live subscription are held for a later `subscribe()`;
     * the identity gate applies to both paths, so a signed-out cache never leaks
     * into a new session.
     */
    private async hydrateQueryCache(): Promise<void> {
        if (!this.queryCache) {
            return;
        }

        try {
            const epoch = this.queryCacheEpoch;
            const entries = await this.queryCache.load();

            // The identity this was loaded for was retired while it ran: none of it may seed anything.
            if (epoch !== this.queryCacheEpoch) {
                return;
            }

            // Index the already-open subscriptions by READ-CACHE key (the
            // registry keys on the raw args object, the cache on `argsKey`).
            const live = new Map<string, SubscriptionState>();

            for (const state of this.subscriptions.all()) {
                live.set(queryCacheKey(state.fn.__lunoraRef, state.argsKey, state.shardKey), state);
            }

            for (const { key, ...entry } of entries) {
                // A sealed row found with no key configured is a stub (placeholder identity and value),
                // not a value: hydrating it would seed `null` for an unauthenticated client.
                if (entry.sealed !== undefined) {
                    this.queryCache.remove(key).catch(() => undefined);

                    continue;
                }

                // Version gate: a value persisted under a different app/schema
                // version is dropped and purged rather than hydrated.
                if (isStaleVersion(this.persistenceVersion, entry.version)) {
                    this.queryCache.remove(key).catch(() => undefined);

                    continue;
                }

                const openSubscription = live.get(key);

                // Only an entry that can be handed over NOW is consumed here. An
                // identity that hasn't settled yet (the reload shape: token
                // restored, subject still a round trip away) is held instead, so
                // `reseedFromHydratedCache` can deliver it once it does.
                if (openSubscription && this.cachedQueryMatchesIdentity(entry)) {
                    this.seedSubscriptionFromCache(openSubscription, entry);

                    continue;
                }

                this.hydratedQueryCache.set(key, entry);
            }
        } catch {
            /* durable store unavailable — boot without restored reads */
        }
    }

    /** The hydrated read-cache entry for a query, if the cache has loaded and it was written under the current identity. */
    private peekHydratedEntry(functionPath: string, argsKey: string, shardKey?: string): CachedQuery | undefined {
        if (!this.readyResolved) {
            return undefined;
        }

        const entry = this.hydratedQueryCache.get(queryCacheKey(functionPath, argsKey, shardKey));

        return entry !== undefined && this.cachedQueryMatchesIdentity(entry) ? entry : undefined;
    }

    /**
     * Hand a loaded read-cache entry to a subscription that was opened before
     * the load resolved — the same value, cursor and epoch {@link subscribe}
     * would have taken from {@link takeHydratedCache} had the load finished
     * first, so the cursor still rides the `subscribe` frame as `sinceSeq` (that
     * frame only goes out once the socket opens, well after this microtask).
     *
     * A no-op once the socket has delivered anything for this key: a live value
     * always beats the cache. Identity-gated exactly like `takeHydratedCache`.
     */
    private seedSubscriptionFromCache(state: SubscriptionState, entry: CachedQuery): void {
        if (state.serverBase !== undefined || state.lastValue !== undefined || !this.cachedQueryMatchesIdentity(entry)) {
            return;
        }

        /* eslint-disable no-param-reassign -- in-place seed of the shared subscription state */
        state.serverBase = entry.value;
        state.serverCursor = entry.serverCursor;
        state.serverClaims = entry.claims;
        state.cachedAt = entry.ts;
        // A seed is a saved copy whatever the subscription held before it was blanked.
        state.confirmed = false;

        if (entry.serverEpoch !== undefined) {
            state.serverEpoch = entry.serverEpoch;
        }
        /* eslint-enable no-param-reassign */

        this.cacheSeededQueries.set(queryCacheKey(state.fn.__lunoraRef, state.argsKey, state.shardKey), entry);

        refoldSubscription(state, entry.value);
    }

    /**
     * A server frame owns this key now, so the read cache may neither take its
     * seeded value back ({@link revokeCacheSeededValues}) nor hold an entry for
     * a later `subscribe()` of the same key to replay a stale session over.
     */
    private dropCacheSeed(key: string): void {
        this.cacheSeededQueries.delete(key);
        this.hydratedQueryCache.delete(key);
    }

    /**
     * Hand a cache-seeded entry back to {@link hydratedQueryCache} when its last
     * subscriber detaches, so the NEXT `subscribe()` of the same key can seed
     * from it again.
     *
     * Without this the hydrated cache was one-shot per key: {@link takeHydratedCache}
     * consumes the entry, the final unsubscribe drops the state that held its
     * value, and nothing re-seeds. Navigating away from a route and back while
     * offline therefore rendered `undefined` for the rest of the offline
     * session even though the durable store still held the rows. React hid it
     * behind TanStack's `gcTime`; every other adapter showed it immediately.
     *
     * Only a seed still listed in {@link cacheSeededQueries} moves — a server
     * frame calls {@link dropCacheSeed}, which clears both maps, so an entry
     * that is still here has not been superseded and is the freshest value this
     * client has for the key. That is the same map-to-map move
     * {@link revokeCacheSeededValues} makes, and it keeps the two maps disjoint:
     * an entry is either on display or waiting, never both.
     */
    private returnCacheSeed(key: string): void {
        const entry = this.cacheSeededQueries.get(key);

        if (entry === undefined) {
            return;
        }

        this.cacheSeededQueries.delete(key);
        this.hydratedQueryCache.set(key, entry);
    }

    /**
     * Take every value the durable read cache is currently displaying back off
     * screen, and return its entry to {@link hydratedQueryCache} so the identity
     * gate — not this call — decides whether it is ever shown again. A
     * same-credential refresh gets its offline-first value back the moment the
     * next session resolve confirms the subject; a genuine account switch
     * never does, and {@link clearQueryCacheForIdentityChange} wipes it.
     *
     * Only cache-seeded values: a server frame has been delivered under a socket
     * whose own identity is pinned and checked ({@link persistQueryValue}), and
     * dropping those would blank a live query on every token refresh.
     */
    private revokeCacheSeededValues(): void {
        if (this.cacheSeededQueries.size === 0) {
            return;
        }

        for (const [key, entry] of this.cacheSeededQueries) {
            const state = this.subscriptions.get(key);

            if (state !== undefined) {
                withdrawBase(state);
                state.serverEpoch = undefined;
                state.cachedAt = undefined;
                refoldSubscription(state, undefined);
            }

            this.hydratedQueryCache.set(key, entry);
        }

        this.cacheSeededQueries.clear();
    }

    /**
     * Consume the hydrated read-cache entry for a key (if any), gated on
     * identity ({@link cachedQueryMatchesIdentity}). A mismatch yields
     * `undefined`, so a cache written under a different identity never leaks
     * into a new session.
     *
     * Only a MATCH is removed. The cache seeds a subscription's first value
     * once, so consuming a match is right — but destroying a mismatch is what
     * made a late-resolving identity unrecoverable: the subject typically lands
     * a `/get-session` after the first `subscribe()`, and by then the entry that
     * would have matched was gone. Left in place, {@link reseedFromHydratedCache}
     * can still hand it over when the identity settles.
     */
    private takeHydratedCache(functionPath: string, argsKey: string, shardKey?: string): CachedQuery | undefined {
        const key = queryCacheKey(functionPath, argsKey, shardKey);
        const entry = this.hydratedQueryCache.get(key);

        if (entry === undefined || !this.cachedQueryMatchesIdentity(entry)) {
            return undefined;
        }

        this.hydratedQueryCache.delete(key);

        return entry;
    }

    /**
     * Hand every still-held read-cache entry to the subscription that is open on
     * its key, now that the identity has settled onto a resolved subject.
     *
     * `subscribe()` runs long before `/get-session` answers, so on a reload the
     * gate is asked its question with only a raw token in hand. When the token
     * itself matches, {@link cachedQueryMatchesIdentity} already says yes there
     * and then; when it has been refreshed since the value was cached, the only
     * honest answer at that moment is "unknown" — and this is where it becomes
     * knowable. {@link seedSubscriptionFromCache} is a no-op for any subscription
     * the socket has already fed, so a live value always wins.
     */
    private reseedFromHydratedCache(): void {
        if (this.hydratedQueryCache.size === 0) {
            return;
        }

        for (const state of this.subscriptions.all()) {
            const key = queryCacheKey(state.fn.__lunoraRef, state.argsKey, state.shardKey);
            const entry = this.hydratedQueryCache.get(key);

            if (entry !== undefined && this.cachedQueryMatchesIdentity(entry)) {
                this.hydratedQueryCache.delete(key);
                this.seedSubscriptionFromCache(state, entry);
            }
        }
    }

    /**
     * Queue a coalesced read-cache write for a subscription's current value.
     * Latest-wins per key; flushed on a short debounce so a delta burst writes
     * once. No-op when the read cache is disabled or the value is undefined
     * (nothing to render offline).
     */
    private persistQueryValue(state: SubscriptionState): void {
        // Persist the authoritative server value (`serverBase`), never an optimistic
        // overlay, so a reload restores confirmed data (pending writes re-hydrate
        // from the durable outbox separately). `serverBase` tracks `lastValue` when
        // no optimistic layer is active.
        const authoritative = state.serverBase;

        if (!this.queryCache || authoritative === undefined) {
            return;
        }

        const key = queryCacheKey(state.fn.__lunoraRef, state.argsKey, state.shardKey);

        // Stamp the identity the delivering SOCKET is authenticated as, not the
        // one the client currently advertises — see `ShardConnection.identity`.
        // After a `setAuthToken` user switch the previous user's socket is still
        // open (nothing closes it: the socket keeps the credentials it connected with,
        // and only `setWsToken` / `setWsTicket` bounce it), so its frames would otherwise be
        // persisted under the NEW user's stamp and hydrate into their session on
        // the next reload. A follower tab holds no connection of its own; its
        // values arrive over the identity-checked cross-tab channel, so the live
        // fingerprint is the right stamp there.
        const socketIdentity = this.getConnection(state.shardKey)?.identity;
        const identity = socketIdentity === undefined ? this.identityFingerprint() : socketIdentity;

        // Refuse to file rows under an identity that is still resolving. The
        // durable store is IndexedDB — keyed by origin, outliving the session —
        // so a `null` stamp written in this window is a row belonging to a user
        // the client was about to name, left where the NEXT user of the browser
        // profile reads it back. The mirror of the read gate above: a signed-out
        // (or auth-less) client still caches, because `null` is a settled
        // identity there and nobody else's rows are behind it.
        if (identity === null && this.identityUnresolved()) {
            return;
        }

        this.pendingCacheWrites.set(key, {
            identity,
            serverCursor: state.serverCursor,
            ts: Date.now(),
            value: authoritative,
            ...(state.serverClaims === undefined ? {} : { claims: state.serverClaims }),
            // Only stamp the credential when the delivering identity IS the one
            // this client holds a token for — a frame from a previous user's
            // still-open socket must not be labelled with the current bearer.
            ...(identity === this.identityFingerprint() ? this.credentialStamp() : {}),
            ...(state.serverEpoch === undefined ? {} : { serverEpoch: state.serverEpoch }),
            ...(this.persistenceVersion === undefined ? {} : { version: this.persistenceVersion }),
        });

        this.cacheFlushTimer ??= setTimeout(() => {
            this.flushQueryCacheWrites().catch(() => undefined);
        }, QUERY_CACHE_DEBOUNCE_MS);
    }

    /** Drain {@link pendingCacheWrites} to the durable store. */
    private async flushQueryCacheWrites(): Promise<void> {
        this.cacheFlushTimer = undefined;

        const { queryCache } = this;

        if (!queryCache) {
            this.pendingCacheWrites.clear();

            return;
        }

        const batch = [...this.pendingCacheWrites.entries()];
        const { queryCacheEpoch: epoch } = this;

        this.pendingCacheWrites.clear();

        // Writes are independent; fire them together and swallow individual
        // failures (a quota error on one key must not drop the others). Each
        // `put` is deferred into promise-land so a synchronously-throwing
        // adapter is captured per-entry too, not allowed to escape `.map()`.
        // Queued behind any clear, and dropped if one began after this batch was taken.
        const written = this.queryCacheChain.then(async () =>
            epoch === this.queryCacheEpoch ? Promise.allSettled(batch.map(async ([key, entry]) => queryCache.put(key, entry))) : undefined,
        );

        this.queryCacheChain = written.catch(() => undefined);
        await written;
    }

    /**
     * Flush what is buffered for durable storage when the page is hidden or going
     * away: writes whose append was rejected get another try, and the debounced
     * read-cache writes (which would otherwise wait out their timer on a page
     * that never gets to run it) are written out. Browser lifecycle events only —
     * a runtime without them (SSR, workers, React Native) installs nothing.
     */
    private installPageHideFlush(): void {
        const target = globalThis as {
            addEventListener?: EventTarget["addEventListener"];
            document?: EventTarget & { visibilityState?: string };
            removeEventListener?: EventTarget["removeEventListener"];
        };

        // `document` is what tells a page from a worker, which also has `addEventListener` but no page lifecycle.
        if ((!this.persistence && !this.queryCache) || !("document" in globalThis) || typeof target.addEventListener !== "function") {
            return;
        }

        const flush = (): void => {
            this.offlineQueue.flushUnpersisted();

            if (this.cacheFlushTimer !== undefined) {
                clearTimeout(this.cacheFlushTimer);
                this.flushQueryCacheWrites().catch(() => undefined);
            }
        };
        const onVisibilityChange = (): void => {
            if (target.document?.visibilityState === "hidden") {
                flush();
            }
        };

        target.addEventListener("pagehide", flush);
        target.document?.addEventListener("visibilitychange", onVisibilityChange);

        this.releasePageHideFlush = (): void => {
            target.removeEventListener?.("pagehide", flush);
            target.document?.removeEventListener("visibilitychange", onVisibilityChange);
        };
    }

    /** Derive the aggregate status from the per-shard socket states. */
    private computeStatus(): ConnectionStatus {
        // A follower owns no `ShardConnection` of its own (that's the whole
        // point of cross-tab sync — see `ensureSocket`) — mirror whatever the
        // leader last broadcast instead of reading the (always-empty)
        // `connections` map, which would otherwise report `"idle"` forever
        // regardless of the leader's real socket state.
        if (this.tabCoordinator && !this.tabCoordinator.isLeader()) {
            return this.leader.status ?? "idle";
        }

        const statuses = new Set([...this.connections.values()].map((conn) => connectionStatusOf(conn)));

        if (statuses.size === 0) {
            return "idle";
        }

        const live = AGGREGATE_STATUS_ORDER.find((status) => statuses.has(status));

        if (live !== undefined) {
            return live;
        }

        // Only released sockets are left: closed on purpose while the tab is hidden, not down.
        if (statuses.size === 1 && statuses.has("idle")) {
            return "idle";
        }

        // Sockets exist but none is open, polling or actively connecting — i.e. all are
        // down between reconnect attempts.
        return "offline";
    }

    /** One shard's status: what {@link computeStatus} would report were this shard the client's only connection. */
    private computeShardStatus(key: string): ConnectionStatus {
        if (this.tabCoordinator && !this.tabCoordinator.isLeader()) {
            return this.leader.shards.get(key) ?? "idle";
        }

        const conn = this.connections.get(key);

        return conn === undefined ? "idle" : connectionStatusOf(conn);
    }

    /** Every connection's status, the per-shard map a leader sends its followers. */
    private shardStatuses(): Record<string, ConnectionStatus> {
        return Object.fromEntries([...this.connections].map(([key, conn]) => [key, connectionStatusOf(conn)]));
    }

    private broadcastConnectionStatus(status: ConnectionStatus, identity: string | null): void {
        if (!this.tabCoordinator?.isLeader()) {
            return;
        }

        const shards = this.shardStatuses();

        this.lastBroadcastShards = shards;
        this.tabCoordinator.broadcastConnectionStatus(status, shards, identity);
    }

    /**
     * The CDC cursor this client's view of `shardKey` is at — the highest
     * `serverCursor` any live subscription on that shard has advanced to.
     *
     * This is the baseline a `.dropStalePatches()` table judges a write against,
     * and the "highest" is what makes it sound: a cursor the client has reached on
     * ANY subscription means the shard's changelog up to that point has been
     * delivered here, so anything later is by definition something this client had
     * not seen when it composed the write.
     *
     * `undefined` when no subscription on the shard carries a cursor yet — a
     * client that has only ever issued one-shot RPCs, or a server with CDC off.
     * That is reported honestly rather than defaulted to `0`: a `0` baseline would
     * claim the client had seen NOTHING, which makes every field look changed and
     * would have the shard discard every patch it sends.
     */
    private baselineCursorFor(shardKey: string | undefined): number | undefined {
        const key = connectionKey(shardKey);
        let highest: number | undefined;

        for (const state of this.subscriptions.all()) {
            if (connectionKey(state.shardKey) !== key || state.serverCursor === undefined) {
                continue;
            }

            highest = highest === undefined ? state.serverCursor : Math.max(highest, state.serverCursor);
        }

        return highest;
    }

    /**
     * The baseline a mutation is composed against. A replay keeps the one it was
     * queued with. A fresh write takes the shard's cursor here, before the first
     * `await` in `runMutation`: frames landing during a queue flush advance
     * `serverCursor`, so a baseline sampled after the wait would claim the caller
     * had seen changes that arrived after the write was composed. See
     * `OutboxMutation.baselineSeq`.
     */
    private composedBaselineFor(replayBaseline: null | number | undefined, shardKey: string | undefined): number | undefined {
        return replayBaseline === undefined ? this.baselineCursorFor(shardKey) : (replayBaseline ?? undefined);
    }

    /**
     * One polling-fallback pass for a shard: re-run every live query bound to it
     * over the batch-RPC endpoint and feed each result into the same frame-apply
     * path a server `data` frame takes.
     *
     * Reusing {@link LunoraClient.batch} and {@link LunoraClient.handleDataMessage}
     * rather than forking either is the whole point. The apply path is where
     * optimistic layers rebase, the durable read cache is seeded, and subscriber
     * callbacks fan out; a second implementation of that would drift, and it would
     * drift into exactly the bugs the live path has already had fixed.
     *
     * The result is re-encoded on the way in because `batch` hands back a decoded
     * value while the frame path expects the wire form. `encodeWire` is identity
     * for JSON-safe data and lossless for the rest (that is the codec's contract),
     * so the round trip costs an allocation and changes nothing.
     *
     * **No cursor rides this path.** A poll is a full snapshot, so the frames it
     * synthesizes carry no `cursor`/`epoch` and cannot advance a subscription's
     * resume watermark — which is correct: the watermark describes what the CDC
     * log has delivered, and this delivered none of it. When the socket comes
     * back, the resubscribe resumes from the last cursor the SOCKET saw, and the
     * server re-snapshots whatever it needs to.
     *
     * A slot that failed is fanned to the subscription's error callbacks rather
     * than being swallowed: the whole point of the fallback is that the app keeps
     * working, and a query that is now failing (a permission change, a bad arg)
     * has to be visible.
     *
     * Resolves `false` when the request never reached the origin (`fetch` itself
     * rejected), which is how the fallback tells a device with no network from a
     * network that only refuses the upgrade. Any answer, an error envelope
     * included, resolves `true`.
     *
     * Optimistic layers need the same care without a cursor. The snapshot is taken
     * after the request is sent, so every write whose RPC had resolved before that
     * moment is already in it. Those layers are dropped against the acknowledgement
     * mark sampled before the send. A write acknowledged after the send may be
     * missing from the snapshot, so its layer stays.
     */
    private async pollSubscriptions(shardKey: string | undefined): Promise<boolean> {
        const key = connectionKey(shardKey);
        const states: SubscriptionState[] = [];

        for (const state of this.subscriptions.all()) {
            if (connectionKey(state.shardKey) !== key) {
                continue;
            }

            // An arg the codec cannot encode fails the whole batch with a
            // `TypeError`, which reads exactly like "the network is down". Keep
            // it out of the batch and tell only that subscription.
            if (isEncodable(state.args)) {
                states.push(state);
            } else {
                // A refusal answers the request, as for a refused slot below.
                this.markQueryRejected(state, true);
                state.refusal = { code: "WIRE_ENCODE_FAILED", message: "could not encode this subscription's args for a poll" };
                failSubscription(state, state.refusal);
            }
        }

        if (states.length === 0) {
            // Nothing to refresh, but the answer still gates `mutation()`: a live
            // fallback sends writes over HTTP instead of queueing them. So ask the
            // origin rather than assume it answers.
            return this.probeOrigin();
        }

        const snapshotMark = acknowledgementMark();
        // An identity change mid-flight retires everything this request was sent
        // for: it carries the previous credential, so its rows are not the new
        // identity's to see.
        const identity = this.identityFingerprint();
        let slots: BatchSlot[];

        try {
            slots = await withinPollTimeout(async (signal) =>
                this.sendBatch(
                    states.map((state) => {
                        return { args: state.args, fn: state.fn, shardKey: state.shardKey };
                    }),
                    signal,
                ),
            );
        } catch (error) {
            // `fetch` rejects with a `TypeError` when the request never reaches the
            // origin (browsers, undici, React Native alike), and so does the
            // timeout. Everything `sendBatch` throws after a response arrived is a
            // coded `Error` instead.
            return !(error instanceof TypeError);
        }

        if (this.identityFingerprint() !== identity) {
            return true;
        }

        for (const [index, state] of states.entries()) {
            const slot = slots[index];

            if (slot === undefined) {
                continue;
            }

            if (!slot.ok) {
                // A refusal answers the request: without this a denied query on a polling shard stays pending forever.
                this.markQueryRejected(state, true);
                state.refusal = slotRefusal(slot.error);
                failSubscription(state, state.refusal);

                continue;
            }

            // A subscription unsubscribed while the batch was in flight is gone
            // from the registry; `handleDataMessage` resolves by id and no-ops.
            this.handleDataMessage({ data: encodeWire(slot.value), id: state.id, type: "data" }, snapshotMark);
        }

        return true;
    }

    /**
     * Whether a request reaches the origin at all: an empty batch, whose answer
     * (even a refusal) is the proof. `false` only when `fetch` itself rejects.
     */
    private async probeOrigin(): Promise<boolean> {
        const { fetchImpl } = this;

        if (!fetchImpl) {
            return false;
        }

        try {
            await withinPollTimeout(async (signal) =>
                fetchImpl(joinUrl(this.url, RPC_BATCH_PATH), {
                    body: JSON.stringify({ calls: [] }),
                    headers: this.rpcRequestHeaders({}),
                    method: "POST",
                    signal,
                }),
            );

            return true;
        } catch {
            return false;
        }
    }

    /** Recompute {@link syncStatus} and notify its listeners if any field changed. */
    private emitSyncStatus(): void {
        // The common case, and a walk over every subscription: skip it when nobody can hear the answer.
        if (this.syncStatusListeners.size === 0) {
            return;
        }

        const next = this.syncStatus();
        const last = this.lastSyncStatus;

        if (
            last?.connection === next.connection &&
            last.pendingSubscriptions === next.pendingSubscriptions &&
            last.pendingWrites === next.pendingWrites &&
            last.synced === next.synced
        ) {
            return;
        }

        this.lastSyncStatus = next;
        this.syncStatusListeners.emit(next);
    }

    /** Recompute the aggregate status and notify listeners if it changed. */
    private emitConnectionStatus(): void {
        const next = this.computeStatus();

        // A reconnect un-acks subscriptions without necessarily moving the aggregate status.
        this.emitSyncStatus();

        // Before the aggregate's comparison: one shard can drop and reopen while another keeps it `"connected"`.
        for (const [key, listeners] of this.shardStatusListeners) {
            const shardNext = this.computeShardStatus(key);

            if (shardNext !== this.lastShardStatus.get(key)) {
                this.lastShardStatus.set(key, shardNext);
                listeners.emit(shardNext);
            }
        }

        const changed = next !== this.lastStatus;

        if (changed) {
            this.lastStatus = next;
            this.statusListeners.emit(next);
        }

        // Mirror our own status to follower tabs, which have no socket of their own
        // to compute it from (see `computeStatus`). A no-op on a follower or single-tab client.
        if (this.tabCoordinator?.isLeader() && (changed || !sameShardStatuses(this.shardStatuses(), this.lastBroadcastShards))) {
            this.broadcastConnectionStatus(next, this.identityFingerprint());
        }
    }

    /**
     * Build a {@link MutationSettledEvent} from a queued entry and emit it on the
     * {@link onMutationSettled} channel. `item.id` is always assigned by the time
     * a write settles (`enqueue`/`hydrate` guarantee it), so the `?? ""` fallback
     * is unreachable — present only to satisfy the optional queue-id type.
     */
    private emitItemSettled(item: QueuedMutation, status: "committed" | "rejected", error?: unknown, droppedOnHydrate = false): void {
        const event: MutationSettledEvent = {
            args: item.args,
            code: error === undefined ? undefined : (error as { code?: string }).code,
            error,
            functionPath: item.functionPath,
            hadAwaiter: item.liveAwaiter ?? false,
            id: item.id ?? "",
            shardKey: item.shardKey,
            status,
        };

        if (this.heldSettled !== undefined && droppedOnHydrate) {
            if (this.heldSettled.length < MAX_HELD_SETTLED) {
                this.heldSettled.push(event);
            }

            return;
        }

        this.mutationSettledListeners.emit(event);
    }

    /**
     * Apply an optimistic update to the subscription that matches the mutation's
     * `(functionRef, args, shardKey)` triple, returning the rollback callbacks to
     * invoke if the mutation later fails.
     *
     * The registry is already indexed by exactly this triple via
     * `SubscriptionRegistry.key`, so at most one subscription can match. A direct
     * O(1) keyed lookup replaces the former O(N) linear scan over all subscriptions.
     *
     * `shardKey` normalization: both `undefined` and `""` map to the empty string
     * inside `SubscriptionRegistry.key` (via `?? ""`), so a mutation fired without
     * a shardKey correctly matches a subscription registered without one regardless
     * of whether the caller passed `undefined` or omitted the field.
     */
    private applyOptimisticUpdates(
        functionRef: string,
        argsRecord: Record<string, unknown>,
        mutationShardKey: string | undefined,
        optimistic: ((current: unknown) => unknown) | undefined,
    ): { confirms: ((commitCursor: number | undefined) => void)[]; rollbacks: (() => void)[] } {
        const confirms: ((commitCursor: number | undefined) => void)[] = [];
        const rollbacks: (() => void)[] = [];

        if (!optimistic) {
            return { confirms, rollbacks };
        }

        // Build the same composite key the registry used when the subscription was
        // registered so we can retrieve the matching state in O(1) instead of
        // scanning all subscriptions.
        const matchKey = SubscriptionRegistry.key(functionRef, argsRecord, mutationShardKey);
        const state = this.subscriptions.get(matchKey);

        if (state) {
            const handle: OptimisticLayerHandle | undefined = applyOptimisticLayer(state, optimistic);

            if (handle) {
                confirms.push(handle.confirm);
                rollbacks.push(handle.rollback);
            }
        }

        return { confirms, rollbacks };
    }

    private applyOptionalOptimisticUpdate<F extends FunctionReference>(
        optimisticUpdate: OptimisticUpdate<ArgsOf<F>> | undefined,
        args: ArgsOf<F>,
        shardKey: string | undefined,
        optimisticRollbacks: (() => void)[],
        optimisticConfirms: ((commitCursor: number | undefined) => void)[],
        identityInForce: () => boolean,
    ): void {
        if (optimisticUpdate) {
            this.applyOptimisticUpdate(optimisticUpdate, args, shardKey, optimisticRollbacks, optimisticConfirms, identityInForce);
        }
    }

    /**
     * Run a Convex-parity `optimisticUpdate` callback against a localStore bound
     * to the live subscription registry. Each `setQuery` registers a constant
     * optimistic LAYER on its target subscription (via the same engine the
     * per-call `optimistic` path uses), so the multi-query patch rebases onto
     * incoming deltas and drops gaplessly on its commit cursor — its `confirm` /
     * `rollback` closures are appended to the mutation's settle lists. A throwing
     * callback unwinds its own partial writes — LIFO over just the rollbacks it
     * produced — and is swallowed, so a buggy optimistic update can never fail the
     * mutation or leave a partial patch live.
     */
    private applyOptimisticUpdate<F extends FunctionReference>(
        optimisticUpdate: OptimisticUpdate<ArgsOf<F>>,
        args: ArgsOf<F>,
        shardKey: string | undefined,
        optimisticRollbacks: (() => void)[],
        optimisticConfirms: ((commitCursor: number | undefined) => void)[],
        identityInForce: () => boolean,
    ): void {
        const { confirms, rollbacks, store } = createLocalStore(this.subscriptions, shardKey, identityInForce);

        try {
            optimisticUpdate(store, args);
        } catch {
            // Unwind only this callback's own writes, most-recent first, so a
            // throwing localStore update leaves the cache as it found it.
            rollbackOptimistic(rollbacks);

            return;
        }

        optimisticRollbacks.push(...rollbacks);
        optimisticConfirms.push(...confirms);
    }

    private getConnection(shardKey: string | undefined): ShardConnection | undefined {
        return this.connections.get(connectionKey(shardKey));
    }

    /** Free warm entries' slots when a new subscription or shape would take its socket past what the server allows. */
    private makeRoomOnSocket(shardKey: string | undefined): void {
        const onSocket = onSameSocket(shardKey);

        this.warmQueries.makeRoom(
            shardKey,
            this.subscriptions.all().filter((state) => onSocket(state)).length +
                [...this.shapeSubscriptions.values()].filter((state) => onSocket(state)).length,
        );
    }

    /**
     * Tell the server a query has no consumer left, and forget it. A subscription some consumer has
     * since taken back, or one already replaced under its key, is left alone: the expiry timer and the
     * eviction paths race with a re-attach.
     */
    private dropSubscription(state: SubscriptionState): void {
        if (this.subscriptions.getById(state.id) !== state || state.callbacks.size > 0) {
            return;
        }

        this.warmQueries.take(state);
        this.sendOrQueueUnsubscribe(state.shardKey, state.id, "unsubscribe");
        this.returnCacheSeed(SubscriptionRegistry.keyOf(state));
        // Only here, not when the last consumer detaches: a warm query keeps its replica table for the window.
        this.replica?.release(SubscriptionRegistry.keyOf(state));
        this.subscriptions.remove(state);
        this.frameRetries.cancel(state.id);

        // Its frame will never be answered now: stand the watchdog down and free the pacing slot it holds.
        const conn = this.getConnection(state.shardKey);

        if (conn) {
            this.settleSubscribeWatchdog(conn, state.id);
        }

        this.releaseIdleShard(state.shardKey);
        this.emitSyncStatus();
        // Nothing watches it now, so no answer is worth waiting for; a reconnect or a leader change may have armed the wait while it was warm.
        this.settleAwaitedAnswer(state, true);
    }

    /**
     * Send an unsubscribe frame (tagged with its wire type) on the shard's
     * socket, or queue it for the next reconnect when the send can't go out.
     */
    private sendOrQueueUnsubscribe(shardKey: string | undefined, id: string, type: "shape_unsubscribe" | "unsubscribe"): void {
        const conn = this.getConnection(shardKey);

        if (conn && !sendOn(conn, { id, type })) {
            conn.pendingUnsubscribes.push({ id, type });
        }
    }

    /**
     * The `(wsState, hasSocket, wasEverConnected, polling)` state `mutation()`'s
     * offline-queue gate reads. On the leader/single-tab path this is exactly
     * the real `ShardConnection`'s state (byte-identical to the pre-cross-tab
     * behavior). A follower has no `ShardConnection` of its own (see
     * `ensureSocket`), so it derives the same triple from the mirrored
     * `leader.status`/`leader.wasEverConnected` instead: `"connected"` maps to
     * `"open"` (queue-eligible once `wasEverConnected`), `"connecting"` stays
     * `"connecting"` (the mid-reconnect queue branch), anything else is
     * `"idle"`. `hasSocket` is always `false` for a follower — it never has
     * one.
     *
     * `polling` is `true` while the HTTP polling fallback is reaching the origin
     * (the leader's mirrored `"polling"` on a follower). Writes then go straight
     * over HTTP, as they do while connected, instead of queueing for a socket
     * that may never open.
     *
     * `idleClosed` is `true` for a shard whose socket this client closed because
     * nothing used it (see {@link releaseIdleShard}). It was connected, so it
     * stays queue-eligible (`wasEverConnected`), but its socket is not "down":
     * a write is tried over HTTP first, as it went while the socket was open,
     * and queued only if the network turns out to be unreachable.
     */
    private connectionGateState(shardKey: string | undefined): {
        hasSocket: boolean;
        idleClosed: boolean;
        polling: boolean;
        wasEverConnected: boolean;
        wsState: WSState;
    } {
        if (this.tabCoordinator && !this.tabCoordinator.isLeader()) {
            let wsState: WSState = "idle";

            if (this.leader.status === "connected") {
                wsState = "open";
            } else if (this.leader.status === "connecting") {
                wsState = "connecting";
            }

            return { hasSocket: false, idleClosed: false, polling: this.leader.status === "polling", wasEverConnected: this.leader.wasEverConnected, wsState };
        }

        const conn = this.getConnection(shardKey);
        // A parked socket is as deliberately closed as an idle shard's: a write is not "offline", it goes over HTTP.
        const idleClosed = (conn === undefined && this.idleClosedShards.has(connectionKey(shardKey))) || conn?.parked === true;

        return {
            hasSocket: conn?.socket !== undefined,
            idleClosed,
            polling: conn?.polling.isPolling() ?? false,
            wasEverConnected: conn?.wasEverConnected ?? idleClosed,
            wsState: conn?.wsState ?? "idle",
        };
    }

    private getOrCreateConnection(shardKey: string | undefined): ShardConnection {
        const key = connectionKey(shardKey);
        let conn = this.connections.get(key);

        if (!conn) {
            const created: ShardConnection = {
                connectTimer: undefined,
                heartbeatTimer: undefined,
                lastFrameAt: 0,
                pendingUnsubscribes: [],
                polling: createPollingFallback({
                    afterFailedAttempts: this.pollingFallbackAfterFailedAttempts,
                    intervalMs: this.pollingFallbackIntervalMs,
                    // HTTP reaches the origin, so queued writes need not wait for a
                    // socket that may never open: the ones queued before polling
                    // went live, and any a dropped request queued since. The flush
                    // applies the same identity gate and FIFO order a reconnect
                    // flush does, and costs nothing when the queue is empty.
                    onReachable: () => {
                        this.flushOfflineQueue(shardKey).catch(() => undefined);
                    },
                    onStateChange: () => {
                        this.emitConnectionStatus();
                    },
                    // Resolved through the map rather than captured, so the poll
                    // always reads the connection record the rest of the client
                    // is mutating.
                    poll: async () => this.pollSubscriptions(shardKey),
                }),
                reconnect: createReconnect(this.reconnectOptions),
                reconnectTimer: undefined,
                resubscribeQueue: [],
                resubscribeSlots: new Set(),
                shardKey,
                socket: undefined,
                stableTimer: undefined,
                unackedWatchdogs: new Map(),
                // A shard reopened after an idle close was connected before: its
                // writes stay queue-eligible while it reconnects.
                wasEverConnected: this.idleClosedShards.delete(key),
                wsState: "idle",
            };

            conn = created;
            this.connections.set(key, conn);
        }

        return conn;
    }

    /**
     * Open a managed WebSocket to a NON-shard endpoint and own its reconnect
     * loop + teardown. Two callers share it — {@link subscribeScheduledJobs}'s
     * admin socket and {@link connectWebSocket}'s `defineWebSocket` route — and
     * they must share it rather than each hand-roll it: the connect-timeout +
     * heartbeat/watchdog/identity-guard live in `openManagedSocket`, the backoff
     * policy in `createReconnect`, and reading `wsTicket` at connect time is what
     * lets a post-connect `setWsTicket()` rotation be picked up on the next
     * reconnect attempt instead of looping with a stale token. Registered on
     * {@link adminSocketTeardowns} so `close()` stops it too.
     *
     * `base` is the endpoint URL without `shard`/`token` params. `handlers`
     * parses the frames and observes the lifecycle; `handlers.shardKey` routes
     * the connection. The returned `resetBackoff` clears the reconnect backoff
     * once a payload frame proves the socket live, and `socket` is the current
     * transport (for a send), or `undefined` while it is not open.
     */
    private openSupplementarySocket(
        base: string,
        handlers: { offerBearer?: boolean; onClose?: () => void; onMessage: (event: MessageEvent) => void; onOpen?: () => void; shardKey?: string },
    ): { close: () => void; resetBackoff: () => void; socket: () => WebSocket | undefined } {
        // The callers all check this before calling, but the helper stays
        // self-contained: a no-op channel is the honest answer. A closed client
        // has already run its teardown sweep, so a channel opened now would never be closed.
        if (this.WebSocketImpl === undefined || this.closed) {
            return { close: () => undefined, resetBackoff: () => undefined, socket: () => undefined };
        }

        const reconnect = createReconnect(this.reconnectOptions);

        // This channel's own connection state — the identity-guard comparand
        // `openManagedSocket` re-checks before every action, exactly like the
        // shard socket's `ShardConnection`.
        const conn: ManagedSocketState = { connectTimer: undefined, heartbeatTimer: undefined, lastFrameAt: 0, socket: undefined };

        let timer: ReturnType<typeof setTimeout> | undefined;
        let closed = false;

        /** Arm the next reconnect attempt, unless `close()` — or the client's `close()` — already ran. */
        const scheduleReconnect = (): void => {
            if (closed || this.closed) {
                return;
            }

            timer = setTimeout(() => {
                timer = undefined;
                // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: the reconnect re-enters `connect`, declared just below with `openWith` in scope
                connect();
            }, reconnect.next());
        };

        const openWith = (token: string | undefined): void => {
            if (closed || this.WebSocketImpl === undefined) {
                return;
            }

            openManagedSocket(conn, this.wsUrlFor(handlers.shardKey, token, base), this.managedSocketOptions, {
                onClose: (event) => {
                    // A route socket opened on a lapsed credential is accepted and closed with 4001; telling the
                    // listener is what gets the token refreshed before the reconnect repeats the same bearer.
                    if (event?.code === 4001) {
                        this.notifyTokenExpired();
                    }

                    scheduleReconnect();
                    handlers.onClose?.();
                },
                onMessage: handlers.onMessage,
                ...(handlers.onOpen === undefined ? {} : { onOpen: handlers.onOpen }),
                // Only an upgrade the worker answers through its shard-socket handler selects `lunora`; the scheduled-jobs
                // socket's 101 selects none, and a browser aborts a handshake whose offer went unanswered.
                ...(handlers.offerBearer === true ? { protocols: this.upgradeProtocols() } : {}),
            });
        };

        // The newest mint, and the generation it started under while still unresolved. A bounce that finds
        // no socket uses the second to restart a mint that would otherwise never open the channel.
        let mintId = 0;
        let mintingGeneration: number | undefined;

        /** Resolve the provider-shaped token, then open; a failed or stalled mint re-arms the reconnect timer. */
        const connectWithProvider = async (provider: WsTokenProvider): Promise<void> => {
            const generation = this.wsCredentialGeneration;
            mintId += 1;
            const id = mintId;
            let token: string | undefined;

            mintingGeneration = generation;

            try {
                token = await mintWithin(provider, WS_TICKET_MINT_TIMEOUT_MS);
            } catch {
                if (id === mintId) {
                    mintingGeneration = undefined;
                    scheduleReconnect();
                }

                return;
            }

            // A newer mint started while this one was pending: its result is the one that opens.
            if (id !== mintId) {
                return;
            }

            mintingGeneration = undefined;

            // The credential was replaced while this one was minted: it is superseded, so the
            // channel must not open on it. Mint again under the current credential.
            if (generation !== this.wsCredentialGeneration) {
                // eslint-disable-next-line @typescript-eslint/no-use-before-define -- re-enters `connect`, declared just below with `openWith` in scope
                connect();

                return;
            }

            openWith(token);
        };

        // Read `this.wsTicket` at connect time (not once at open time) so a
        // post-open `setWsTicket()` rotation is picked up on the next reconnect
        // attempt. A provider-shaped ticket is resolved fresh per attempt; a
        // provider failure re-arms the reconnect timer so a broken mint
        // endpoint degrades to backoff retries.
        const connect = (): void => {
            if (closed || this.WebSocketImpl === undefined) {
                return;
            }

            const { wsTicket } = this;

            if (typeof wsTicket === "function") {
                // `connectWithProvider` never rejects (its awaits are try/caught),
                // so the fire-and-forget catch is belt-and-braces.
                connectWithProvider(wsTicket).catch(() => undefined);

                return;
            }

            openWith(wsTicket);
        };

        connect();

        const teardown = (): void => {
            closed = true;

            if (timer !== undefined) {
                clearTimeout(timer);
                timer = undefined;
            }

            if (conn.connectTimer !== undefined) {
                clearTimeout(conn.connectTimer);
                conn.connectTimer = undefined;
            }

            stopHeartbeat(conn);

            const { socket } = conn;

            conn.socket = undefined;

            // A socket can throw on close; this runs inside `close()`'s loop over every teardown, which must reach the rest.
            try {
                socket?.close();
            } catch {
                // Nothing to recover: the socket is already detached.
            }
        };

        this.adminSocketTeardowns.add(teardown);

        // Closing the live socket re-arms the reconnect (`onClose` → `scheduleReconnect`),
        // which opens again under whatever credential is current.
        const bounce = (): void => {
            const { socket } = conn;

            if (socket === undefined) {
                // A mint still pending under an older credential would never open the channel: mint again.
                if (mintingGeneration !== undefined && mintingGeneration !== this.wsCredentialGeneration) {
                    // Supersede the pending mint, so its late result is dropped rather than opening a second socket.
                    mintId += 1;
                    mintingGeneration = undefined;
                    connect();
                }

                return;
            }

            // Detach first: the identity guard in `openManagedSocket` then drops this socket's late frames, and its
            // close event no longer arms the reconnect, so the reconnect is armed here under the current credential.
            conn.socket = undefined;

            // The abandoned attempt's connect timeout would otherwise fire later and clear the replacement's handle.
            if (conn.connectTimer !== undefined) {
                clearTimeout(conn.connectTimer);
                conn.connectTimer = undefined;
            }

            stopHeartbeat(conn);

            // A throw here would skip this channel's reconnect and every bounce after it.
            try {
                socket.close();
            } catch {
                // The socket is already detached, so the reconnect below still replaces it.
            }

            handlers.onClose?.();
            scheduleReconnect();
        };

        // `timer` is set only while a reconnect waits, so an open or connecting channel is left alone.
        const wake = (): void => {
            if (closed || this.closed || timer === undefined) {
                return;
            }

            clearTimeout(timer);
            timer = undefined;
            reconnect.reset();
            connect();
        };

        this.supplementaryBounces.add(bounce);
        this.supplementaryWakes.add(wake);

        return {
            close: () => {
                teardown();
                this.adminSocketTeardowns.delete(teardown);
                this.supplementaryBounces.delete(bounce);
                this.supplementaryWakes.delete(wake);
            },
            resetBackoff: () => {
                reconnect.reset();
            },
            socket: () => conn.socket,
        };
    }

    /**
     * The URL a supplementary socket — route and scheduled — is reached on: the configured
     * socket URL with its shard path replaced by `path`. The origin, any path prefix, and
     * any query the configured URL carries are kept, so a custom `wsUrl` host or proxy
     * applies to them too and the path never lands inside a query string.
     */
    private supplementaryUrl(path: string): string {
        const url = parseSocketUrl(this.wsUrl);
        const prefix = url.pathname.endsWith(WS_PATH) ? url.pathname.slice(0, -WS_PATH.length) : url.pathname;

        url.pathname = joinUrl(prefix, path);

        return serializeSocketUrl(url, this.wsUrl);
    }

    private wsUrlFor(shardKey: string | undefined, token: string | undefined, base: string = this.wsUrl): string {
        const url = parseSocketUrl(base);

        if (shardKey === undefined && token === undefined && !url.searchParams.has("token")) {
            return base;
        }

        // The server reads the first value of a repeated parameter, so a copy already on the configured URL would
        // win over this connection's own. Set replaces it instead of appending after it. `token` is always replaced:
        // only the ticket may ride the URL, so a leftover `token` on the configured URL is dropped even when this
        // connection carries none.
        const replaced = new Set<string>([...(shardKey === undefined ? [] : ["shard"]), "token"]);
        const kept = [...url.searchParams]
            .filter(([name]) => !replaced.has(name))
            .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`);

        if (shardKey !== undefined) {
            kept.push(`shard=${encodeURIComponent(shardKey)}`);
        }

        if (token !== undefined) {
            kept.push(`token=${encodeURIComponent(token)}`);
        }

        url.search = kept.join("&");

        return serializeSocketUrl(url, base);
    }

    /**
     * Build the outbound RPC headers: JSON content type, optional bearer auth,
     * the optional mutation-replay idempotency key, and the D1 read-your-writes
     * bookmark when the caller opted into `attachBookmark`. The mutation id
     * rides both the direct send and any offline-queue replay of the same write,
     * so a mutation the server already committed returns its cached result
     * instead of running twice.
     */

    /**
     * Runs `send` at once, unless a probe for the default's name is out. A named mutation may be the default while the name is
     * unknown, so the first one asks for the name itself: it is the probe, and it is sent at once. Every other mutation waits
     * behind the probe while it is out, so their order holds.
     */
    private sendAfterDefaultShardProbe<T>(
        shardKey: string | undefined,
        issued: { bearer: null | string; cookieSubject: null | string | undefined; epoch: number; subject: string | undefined },
        send: (answerProbe: () => void, bearer: null | string, expectSubject: null | string | undefined) => Promise<T>,
    ): Promise<T> {
        // A send that waited may have been overtaken by `close()`, or by a session change: it is refused, and the caller
        // unwinds its optimistic layers through its error path.
        const dispatch = (answerProbe: () => void): Promise<T> => {
            this.assertOpen();

            // An identity change moved the ordering epoch. The write belongs to the identity it was issued under, so it is refused
            // rather than sent under the new one.
            if (this.orderEpoch !== issued.epoch) {
                throw new LunoraError("INTERNAL", "the session changed while this write waited, so it was not sent");
            }

            // A refreshed token for the same named subject sends with the live token, so an expired bearer does not fail
            // it. Otherwise the write goes out under the bearer it was issued under, as a replay does: a token installed
            // without a named subject cannot send it as another account.
            const sameSubject = issued.subject !== undefined && this.bearerSubject === issued.subject;
            const bearer = sameSubject ? this.authToken : issued.bearer;
            // A cookie session names the user the write was issued under, so the worker refuses it if another user holds the
            // cookie by the time it arrives. A held write may wait across that switch before this client hears of it.
            const expectSubject = bearer === null && issued.cookieSubject !== undefined ? issued.cookieSubject : undefined;

            const sent = send(answerProbe, bearer, expectSubject);

            if (shardKey === undefined) {
                this.trackOmittedSend(sent);
            }

            return sent;
        };

        const probe = this.defaultShardProbe;

        // While the name is unknown every send waits, since it may be the default. Once it is known, only a send to the probe's own
        // shard waits: the probe is unpositioned there, so a later write to that shard must not overtake it.
        if (probe !== undefined && (this.defaultShardKey === undefined || (shardKey ?? this.omittedShardKey()) === probe.shard)) {
            // Re-entered when released, so a send that finds the name still unknown asks for it rather than going out unordered.
            return this.holdBehindProbe(() => this.sendAfterDefaultShardProbe(shardKey, issued, send), shardKey);
        }

        if (shardKey === undefined || this.defaultShardKey !== undefined) {
            return dispatch(() => undefined);
        }

        const askedProbe = { shard: shardKey };
        const answerProbe = (): void => {
            if (this.defaultShardProbe === askedProbe) {
                this.settleDefaultShardProbe();
            }
        };

        this.defaultShardProbe = askedProbe;

        // The probe is an unpositioned write, so it waits for the omitted-shard writes already sent: it must not overtake them.
        return this.omittedSendsSettled()
            .then(() => dispatch(answerProbe))
            .catch((error: unknown) => {
                answerProbe();
                throw error;
            });
    }

    /** Records a direct mutation sent without a shard name, until its answer or failure. */
    private trackOmittedSend(sent: Promise<unknown>): void {
        const settle = (): void => {
            this.omittedSends.delete(sent);
        };

        this.omittedSends.add(sent);
        sent.finally(settle).catch(() => undefined);
    }

    /** Resolves once every direct mutation sent without a shard name so far has answered or failed. */
    private omittedSendsSettled(): Promise<void> {
        return Promise.allSettled(this.omittedSends).then(() => undefined);
    }

    /**
     * Holds a send until the probe for the default's name settles, and then resumes it. A resumed send runs synchronously, in
     * the order the sends were held, so none can be issued between them.
     */
    private holdBehindProbe<T>(resume: () => Promise<T>, shard: string | undefined): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            this.heldBehindProbe.push({
                resume: async () => {
                    // A refusal thrown on resume rejects this send, rather than escaping the loop that resumes the others.
                    try {
                        resolve(await resume());
                    } catch (error: unknown) {
                        reject(error instanceof Error ? error : new Error(String(error)));
                    }
                },
                shard,
            });
        });
    }

    /**
     * Resumes the held sends that no longer wait on the probe now that the name is known: every one except those to the probe's
     * own shard, which keep their place behind it until it answers. The rest stay in the order they were held.
     */
    private releaseHeldOffProbeShard(): void {
        const probe = this.defaultShardProbe;

        if (probe === undefined) {
            return;
        }

        const keep = this.heldBehindProbe.filter((entry) => (entry.shard ?? this.omittedShardKey()) === probe.shard);
        const release = this.heldBehindProbe.filter((entry) => !keep.includes(entry));

        this.heldBehindProbe.splice(0, this.heldBehindProbe.length, ...keep);

        for (const entry of release) {
            entry.resume().catch(() => undefined);
        }
    }

    /** Ends the probe and resumes the sends held behind it, in the order they were held. */
    private settleDefaultShardProbe(): void {
        this.defaultShardProbe = undefined;

        for (const entry of this.heldBehindProbe.splice(0)) {
            entry.resume().catch(() => undefined);
        }
    }

    /**
     * The position a direct mutation is sent under, and the call that releases it. A call that names a shard before the
     * default's name is known takes no position; see `isOrdered`.
     */
    private takeOrder(options: { replayClientId?: string; shardKey?: string }): {
        clientOrder: { base: number; incarnation: string; seq: number } | undefined;
        settle: () => void;
    } {
        const request = {
            clientId: options.replayClientId ?? this.clientId,
            identity: JSON.stringify(this.identityFingerprint()),
            incarnation: this.orderIncarnation,
            omittedShard: this.omittedShardKey(),
            shardKey: options.shardKey,
        };

        if (!isOrdered(options.shardKey, this.defaultShardKey)) {
            return { clientOrder: undefined, settle: () => {} };
        }

        const position = this.shardOrder.take(request);

        return { clientOrder: { base: position.base, incarnation: position.incarnation, seq: position.seq }, settle: position.settle };
    }

    private rpcRequestHeaders(
        flags: {
            attachBookmark?: boolean;
            /** A replay's bearer, snapshotted when its flush pass was gated; omitted, the live token is sent. */
            authToken?: null | string;
            baselineSeq?: number;
            clientId?: string;
            clientOrder?: { base: number; incarnation: string; seq: number };
            clientSeq?: number;
            clientWatermark?: number;
            expectSubject?: null | string;
            mutationId?: string;
        },
        shardKey?: string,
    ): Record<string, string> {
        const headers: Record<string, string> = { "content-type": "application/json" };

        // A replayed write names the user it was queued by, and the worker
        // refuses it if the cookie now belongs to someone else. See
        // `replayExpectation`.
        if (flags.expectSubject !== undefined) {
            headers[EXPECT_SUBJECT_HEADER] = encodeExpectedSubjectHeader(flags.expectSubject);
        }

        // Read-your-writes across region-local read replicas: the cursor this
        // client's last write to this shard committed at. A worker with
        // `replicaReads` on will only answer from a replica that has caught up
        // to it; everywhere else the header is inert. Sent on every call rather
        // than only on reads — a write is routed to the owner regardless, so
        // there is no branch here that could get the two out of step.
        const shardCursor = this.shardCursorFor(shardKey);

        if (shardCursor !== undefined) {
            headers["x-lunora-min-seq"] = shardCursor.toString();
        }

        const authToken = flags.authToken === undefined ? this.authToken : flags.authToken;

        if (authToken) {
            headers["authorization"] = `Bearer ${authToken}`;
        }

        if (flags.mutationId) {
            headers["x-lunora-mutation-id"] = flags.mutationId;
        }

        if (flags.clientOrder !== undefined) {
            headers["x-lunora-client-order"] = flags.clientOrder.seq.toString();
            headers["x-lunora-client-order-base"] = flags.clientOrder.base.toString();
            headers["x-lunora-client-order-incarnation"] = flags.clientOrder.incarnation;
        }

        // Custom-mutator push protocol (server reads these in `classifyClientMutation`):
        // the per-client identity + the monotonic per-client sequence that drives
        // the `__client_watermark` advance.
        //
        // Also sent alongside a bare `mutationId`: an ANONYMOUS caller has no
        // server-minted user id, so the shard namespaces its `__idempotency` rows
        // by this client id instead. Without it every anonymous client would share
        // one dedup key space and a colliding mutation id would suppress another
        // client's write (the shard skips the cache entirely rather than risk it).
        if (flags.clientId !== undefined || flags.mutationId !== undefined) {
            headers["x-lunora-client-id"] = flags.clientId ?? this.clientId;
        }

        if (flags.clientSeq !== undefined) {
            headers["x-lunora-client-seq"] = flags.clientSeq.toString();
        }

        if (flags.clientWatermark !== undefined) {
            headers["x-lunora-client-watermark"] = flags.clientWatermark.toString();
        }

        // The caller's CDC baseline for a `.dropStalePatches()` table — the cursor
        // this write was composed against. Stamped at CALL time and replayed
        // verbatim off the offline queue, which is the whole point: a write that
        // waited out a disconnect must still be judged against what its author
        // could see, not against whatever the shard has advanced to by the time it
        // finally lands.
        if (flags.baselineSeq !== undefined) {
            headers["x-lunora-base-seq"] = flags.baselineSeq.toString();
        }

        if (flags.attachBookmark) {
            const bookmark = this.bookmark.get();

            if (bookmark) {
                headers["x-d1-bookmark"] = bookmark;
            }
        }

        return headers;
    }

    private async rpc(
        functionPath: string,
        args: Record<string, unknown>,
        shardKey: string | undefined,
        flags: {
            attachBookmark?: boolean;
            /** A replay's bearer, snapshotted when its flush pass was gated; see `drainOfflineQueue`. */
            authToken?: null | string;
            /** CDC cursor this write was composed against; see `rpcRequestHeaders`. */
            baselineSeq?: number;
            captureBookmark?: boolean;
            clientId?: string;
            /** This write's position in its shard stream; see `ShardOrderStreams`. */
            clientOrder?: { base: number; incarnation: string; seq: number };
            clientSeq?: number;
            /** The watermark this client last saw the shard confirm; see `callMutator`. */
            clientWatermark?: number;
            /** The user a replayed write was queued by; see `replayExpectation`. */
            expectSubject?: null | string;
            mutationId?: string;
            /** Invoked on a successful response with the server's echoed commit CDC cursor (if any) — gates per-call optimistic-layer drops. */
            onCommitCursor?: (commitCursor: number | undefined) => void;
            /** Invoked on a successful response with the server's echoed custom-mutator watermark (if any). */
            onMutationAck?: (lastMutationId: number | undefined) => void;
            /** Cancels the request when it aborts; see `ActionCallOptions.signal`. */
            signal?: AbortSignal;
            /** Exempts the call from {@link LunoraClientOptions.rpcTimeoutMs} (an action may legitimately run long). */
            unbounded?: boolean;
        } = {},
    ): Promise<unknown> {
        const { fetchImpl } = this;

        if (!fetchImpl) {
            throw new TransportError("LunoraClient: no `fetch` implementation available");
        }

        const headers = this.rpcRequestHeaders(flags, shardKey);
        const sentToken = flags.authToken === undefined ? this.authToken : flags.authToken;
        // `encodeWire` tags leaves plain JSON can't carry (`bigint`,
        // `ArrayBuffer`/typed arrays, `NaN`/±Infinity); a pure-JSON `args`
        // encodes byte-identically, so a pre-codec server still interops.
        const requestBody = JSON.stringify({ args: encodeCallArgs(args, `args for '${functionPath}'`), functionPath, shardKey });
        const issuedEpoch = this.orderEpoch;

        // The deadline covers the body read as well as the connection: a stalled
        // response holds the shard's whole write chain just as a stalled connect does.
        const { body, response } = await withinRpcDeadline<{ body: RpcEnvelopeBody | undefined; response: Response }>(
            flags.unbounded ? 0 : this.rpcTimeoutMs,
            flags.signal,
            async (signal) => {
                const reply = await fetchImpl(joinUrl(this.url, RPC_PATH), { body: requestBody, headers, method: "POST", signal });

                try {
                    return { body: await reply.json(), response: reply };
                } catch {
                    return { body: undefined, response: reply };
                }
            },
        );

        // Read before any error is raised: a probe that fails with a coded error still teaches the default's name.
        const reachedShard = this.learnDefaultShardKey(response, shardKey, issuedEpoch);

        if (flags.captureBookmark) {
            const value = response.headers.get("x-d1-bookmark");

            if (value) {
                this.bookmark.set(value);
            }
        }

        if (body === undefined) {
            // Not a Lunora envelope at all — an edge's HTML page, a captive
            // portal, a truncated body. The HTTP status is the only verdict
            // there is, and `unparseableResponseError` is where the outbox's
            // "unknown fate, re-queue" / "refused, settle" split is decided.
            throw unparseableResponseError(response.status, response.statusText, response.headers);
        }

        // Valid JSON that is not an object (`null`, `[]`, a bare string) carries
        // no envelope and no result either — reading `.lastMutationId` off a
        // `null` below raised a raw `TypeError` past every handler written for
        // this client's errors. Classified by status like an unparseable body.
        const parsed: unknown = body;

        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
            throw unparseableResponseError(response.status, response.statusText, response.headers);
        }

        const envelope = errorEnvelopeOf(body);

        if (envelope !== undefined) {
            // Rebuilt with its `.code` and (for an app `LunoraError`) wire-decoded
            // `.data`, plus any `Retry-After` normalised into that `data` — the
            // one channel the hint travels on.
            throw reconstructErrorWithRetryAfter(envelope, response.headers);
        }

        // A non-2xx response whose body parsed as JSON but carried no READABLE
        // `error` envelope would otherwise be treated as a successful result —
        // a proxy's `{"error": "bad gateway"}` page reaches here alongside a body
        // with no `error` key at all (§4.2). Classified by status, exactly as an
        // unparseable body is: a 5xx re-queues a durable write rather than
        // dropping it over a gateway blip, a 4xx settles it rather than replaying
        // a refusal forever.
        if (!response.ok) {
            throw unparseableResponseError(response.status, response.statusText, response.headers);
        }

        flags.onMutationAck?.(body.lastMutationId);
        flags.onCommitCursor?.(body.commitCursor);

        this.noteCredentialAccepted(sentToken);

        // Remember how far this shard had committed, so a later read can demand
        // at least this much from a replica — filed under the shard the call
        // really reached, so a later read sees it however it names that shard.
        this.recordShardCursor(reachedShard, body.commitCursor);

        try {
            return decodeWire(body.result);
        } catch (error) {
            throw withResponseHeaders(undecodableResultError(error), response.headers);
        }
    }

    /**
     * Authenticated request to a non-RPC admin endpoint (the scheduler list /
     * cancel routes). Attaches the bearer token, parses JSON, and surfaces the
     * worker's `{ error: { code, message } }` envelope as a coded `Error` —
     * mirroring {@link rpc} so callers see the same failure shape.
     */
    private async adminFetch(
        path: string,
        method: "DELETE" | "GET" | "POST" | "PUT",
        payload?: ArrayBuffer | Blob | Record<string, unknown>,
        contentType?: string,
    ): Promise<unknown> {
        if (!this.fetchImpl) {
            throw new LunoraError("INTERNAL", "LunoraClient: no `fetch` implementation available");
        }

        const headers: Record<string, string> = {};

        if (this.authToken) {
            headers["authorization"] = `Bearer ${this.authToken}`;
        }

        // A raw binary payload (storage upload) rides as-is with the caller's
        // content-type; a plain-object payload is JSON-encoded. `undefined`
        // sends no body at all (GET/DELETE without a payload).
        const isBinary = payload instanceof ArrayBuffer || payload instanceof Blob;
        let requestBody: ArrayBuffer | Blob | string | undefined;

        if (payload === undefined) {
            requestBody = undefined;
        } else if (isBinary) {
            requestBody = payload;

            if (contentType !== undefined) {
                headers["content-type"] = contentType;
            }
        } else {
            requestBody = JSON.stringify(payload);
            headers["content-type"] = "application/json";
        }

        const response = await this.fetchImpl(joinUrl(this.url, path), {
            body: requestBody,
            headers,
            method,
        });

        let body: unknown;

        try {
            body = await response.json();
        } catch {
            const statusText = response.statusText ? ` ${response.statusText}` : "";

            throw new LunoraError("INTERNAL", `LunoraClient: response was not JSON (status ${response.status.toString()}${statusText})`);
        }

        // Untrusted server payload: the BODY was narrowed here and the `error`
        // SLOT inside it was not, so a proxy's `{"error": null}` page threw a
        // `TypeError` — and `{"error": "bad gateway"}` an `Error` with no
        // `code` — past every handler an admin caller wrote.
        const envelope = errorEnvelopeOf(body);

        if (envelope !== undefined) {
            // Built by the same path as an RPC rejection, so the server-verdict mark that tool results
            // trust is set here too; a bare `Error` with a `code` would be read as the caller's own text.
            throw reconstructError({ ...envelope, message: envelope.message ?? "admin request failed" });
        }

        // A non-2xx response with a JSON body but no READABLE `error` envelope
        // would otherwise be returned as a successful payload. Surface the HTTP
        // status, exactly as §4.2 does for the RPC path.
        if (!response.ok) {
            const statusText = response.statusText ? ` ${response.statusText}` : "";

            throw new LunoraError("INTERNAL", `LunoraClient: admin request failed (status ${response.status.toString()}${statusText})`);
        }

        return body;
    }

    /**
     * Resolve the effective connection context for a shard: the most-recently
     * acquired refcounted holder ({@link acquireConnectionContext}) wins, falling
     * back to the imperative {@link setConnectionContext} override, then the
     * client-wide default. Returns `undefined` when none apply.
     */
    private effectiveConnectionContext(key: string): Record<string, unknown> | undefined {
        const holders = this.connectionContextHolders.get(key);

        if (holders && holders.length > 0) {
            return holders[holders.length - 1]?.context;
        }

        return this.connectionContexts.get(key) ?? this.defaultConnectionContext;
    }

    /**
     * Re-send the `connect` envelope for a shard whose effective context just changed (if its socket is open). A
     * context on a shard released for a hidden tab needs its socket back: the server learns of it only over one.
     */
    private refreshConnectionContext(key: string): void {
        const conn = this.connections.get(key);

        if (conn?.wsState === "open") {
            this.sendConnectEnvelope(conn);
        } else if (conn?.parked === true && this.effectiveConnectionContext(key) !== undefined) {
            this.ensureSocket(conn.shardKey);
        }
    }

    /**
     * Send the one-shot `connect` envelope on an open shard socket. Always sent
     * once per socket open, so the server's `onConnect` hooks fire symmetrically
     * with `onDisconnect` (which the DO dispatches unconditionally at close for
     * every lifecycle-aware socket). The DO no-ops cheaply when no `onConnect`
     * hooks are registered, and answers with the socket's `identity` frame
     * (see `handleIdentityFrame`).
     *
     * The shard's registered context (or the client-wide default) rides along
     * when one is set — the DO records it on the attachment for replay to
     * `onDisconnect`. A socket with no registered context still announces itself;
     * the envelope simply omits `context`, which is optional on the wire.
     * Register a context — e.g. `setConnectionContext({})` — to attach app state
     * to the lifecycle dispatch.
     */
    private sendConnectEnvelope(conn: ShardConnection): void {
        const context = this.effectiveConnectionContext(connectionKey(conn.shardKey));

        sendOn(conn, {
            // See {@link CLIENT_CAPABILITIES}.
            caps: CLIENT_CAPABILITIES,
            // Lets the server scope this connection's `__client_watermark` so
            // custom-mutator pokes can echo this client's `lastMutationId`.
            clientId: this.clientId,
            id: "connect",
            type: "connect",
            ...(context === undefined ? {} : { context }),
            // The session credential travels here, never in the upgrade URL (protocol §6).
            ...(conn.sessionToken === undefined ? {} : { token: conn.sessionToken }),
        });
    }

    /**
     * Re-send every shape subscription bound to `shardKey` over its (now open)
     * socket. Each frame carries the shape's last applied checkpoint, so the
     * server resumes from it — or re-seeds when the cursor fell below CDC
     * retention or the epoch forked.
     */
    private resendShapeSubscriptions(shardKey: string | undefined): void {
        for (const state of this.shapeSubscriptions.values()) {
            if (connectionKey(state.shardKey) === connectionKey(shardKey)) {
                this.sendShapeSubscribeIfOpen(state);
            }
        }
    }

    /**
     * Refuse a durable replay the connection cannot carry now. The queued path opens a connection
     * for its shard; this one has to as well when none is up, or a shard nothing in this session
     * subscribed to is never connected and the outbox retries the same refusal forever. A
     * reconnect already in progress keeps its own backoff.
     */
    private refuseDurableReplayNotSent(socketDown: boolean, shardKey: string | undefined): never {
        if (socketDown) {
            this.ensureSocket(shardKey);
        }

        throw durableReplayNotSentError();
    }

    private ensureSocket(shardKey: string | undefined): void {
        if (this.closed || this.WebSocketImpl === undefined) {
            return;
        }

        // When cross-tab sync is active and this tab is not the WS leader, skip
        // opening sockets — the leader tab owns all connections. Every public
        // surface that needs one is gated by `assertLeaderOwnedSurface` ahead of
        // this point, so reaching here as a follower means the caller is one of
        // the paths that legitimately no-ops (a reconnect timer, a hydrated
        // queue's shard warm-up), or this tab is still inside its startup
        // leadership-claim window and `onBecomeLeader` will open the socket and
        // replay every registered subscription when it self-promotes.
        if (this.tabCoordinator && !this.tabCoordinator.isLeader()) {
            return;
        }

        const conn = this.getOrCreateConnection(shardKey);

        // Something needs this socket now (a subscription, a stream, a queued write), so a release made for a
        // hidden tab no longer holds; the timer parks it again once it is idle.
        if (conn.parked === true) {
            conn.parked = false;
            conn.reconnect.reset();
        }

        this.scheduleHiddenRelease();

        if (conn.wsState === "open" || conn.wsState === "connecting") {
            return;
        }

        conn.releaseNotBefore = this.releaseHiddenAfterMs === undefined ? undefined : Date.now() + this.releaseHiddenAfterMs;
        conn.wsState = "connecting";
        this.emitConnectionStatus();

        // A provider-shaped credential is resolved fresh per connect attempt (so a
        // short-lived one is re-minted on every reconnect, including the one after
        // a 4001 token-expired drop); static strings keep the fully synchronous
        // connect path callers and tests rely on.
        // A throw while opening (a refused URL, a socket constructor that throws) must fail the
        // attempt the way a socket error does, or the connection stays `connecting` with no
        // reconnect armed.
        this.startShardSocket(conn, shardKey).catch(() => {
            this.handleDisconnect(conn);
        });
    }

    /** Supersede any in-flight credential mint, drop held sends, and bounce the shard sockets onto the new credentials. */
    private applyWsCredentialChange(): void {
        this.wsCredentialGeneration += 1;

        // A send held under the previous credential must not reach the identity that replaced it.
        this.resetRoomSends();

        // Close every open/connecting socket so the reconnect uses the new
        // credentials. Don't tear down the connection record itself — pending
        // subscriptions/streams need to ride the next socket.
        this.bounceShardSockets();
    }

    /**
     * Open the shard socket now when both credentials are static, or after
     * resolving whichever is a {@link WsTokenProvider}. An async function runs
     * synchronously up to its first `await`, so the static path stays synchronous.
     */
    private async startShardSocket(conn: ShardConnection, shardKey: string | undefined): Promise<void> {
        const { wsToken, wsTicket } = this;

        if (typeof wsToken === "function" || typeof wsTicket === "function") {
            await this.openSocketWithProvidedCredentials(conn, shardKey);

            return;
        }

        this.openSocket(conn, shardKey, { session: wsToken, ticket: wsTicket });
    }

    /**
     * Resolve each {@link WsTokenProvider} and open the shard socket with the
     * minted credentials. The connection is already in the `connecting` state, so the
     * async gap is race-guarded: a client `close()`, a `setWsToken` / `setWsTicket` bounce, or a
     * competing connect that landed first all abandon this attempt. A provider
     * failure fails the attempt through {@link handleDisconnect}, which arms the
     * normal reconnect backoff — a broken mint endpoint degrades to retries, not
     * a silent tokenless socket the admin gate would reject.
     */
    private async openSocketWithProvidedCredentials(conn: ShardConnection, shardKey: string | undefined): Promise<void> {
        const generation = this.wsCredentialGeneration;
        const attempt = Symbol("ws-token-attempt");
        let credentials: ShardSocketCredentials;

        // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
        conn.providerAttempt = attempt;

        // A provider that never answers would hold the connection in `connecting`
        // forever — `ensureSocket` returns early while it is. Bound the wait by the
        // same budget as the socket handshake and fail the attempt the way a
        // provider rejection does, so the reconnect backoff re-mints.
        try {
            credentials = await withinRpcDeadline(
                this.connectTimeoutMs,
                undefined,
                async () => {
                    return { session: await resolveWsCredential(this.wsToken), ticket: await resolveWsCredential(this.wsTicket) };
                },
                () => new Error("LunoraClient: ws credential provider timed out"),
            );
        } catch {
            if (conn.providerAttempt === attempt) {
                // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
                conn.providerAttempt = undefined;
                this.handleDisconnect(conn);
            }

            return;
        }

        if (conn.providerAttempt !== attempt) {
            return;
        }

        // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
        conn.providerAttempt = undefined;

        if (this.closed || this.WebSocketImpl === undefined || conn.wsState !== "connecting" || conn.socket !== undefined) {
            return;
        }

        // A credential was replaced while these were being minted: they are superseded, so the
        // socket must not open on them. Mint again under the current credentials.
        if (generation !== this.wsCredentialGeneration) {
            await this.startShardSocket(conn, shardKey);

            return;
        }

        this.openSocket(conn, shardKey, credentials);
    }

    /** Construct the shard socket and wire its lifecycle handlers. The connection must already be in the `connecting` state. */
    private openSocket(conn: ShardConnection, shardKey: string | undefined, credentials: ShardSocketCredentials): void {
        if (this.WebSocketImpl === undefined) {
            return;
        }

        // A socket that opens now supersedes any mint still pending for this connection: its late result must not
        // touch the socket this call is about to open.
        // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
        conn.providerAttempt = undefined;

        // Pin the identity this socket is being upgraded under — see
        // `ShardConnection.identity`. Captured here (not at frame time) because
        // the credentials are what the server authenticates, and they can't change
        // for the life of the socket.
        // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
        conn.identity = this.identityFingerprint();
        // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
        conn.ticketed = credentials.ticket !== undefined;
        // The bearer the upgrade presents (`upgradeProtocols`), pinned for the socket's life; see `ShardConnection.upgradeBearer`.
        // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
        conn.upgradeBearer = this.authTokenOnUpgrade ? (this.authToken ?? undefined) : undefined;

        if (credentials.ticket === undefined && this.authToken === null) {
            this.identityQuestions += 1;
            // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
            conn.identityQuestion = this.identityQuestions;
        } else {
            // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
            conn.identityQuestion = undefined;
        }

        // Kept for the `connect` envelope, which is re-sent on every open and on a
        // context change: the value must be the one this socket was opened under.
        // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
        conn.sessionToken = credentials.session;

        // A fresh socket is nobody's leftover — see `ShardConnection.retired`.
        // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
        conn.retired = false;

        // The credential generation this socket opens under. A close from a socket a rotation has since
        // superseded reports on a credential that is no longer the one in force, so it notifies nothing.
        const openedUnder = this.wsCredentialGeneration;

        openManagedSocket(conn, this.wsUrlFor(shardKey, credentials.ticket), this.managedSocketOptions, {
            onClose: (event) => {
                // Close code 4001 is the server's `token_expired` signal: notify
                // listeners so the app can refresh its credential before the
                // (always-armed) reconnect re-resolves identity. The event is
                // optional — some WS doubles fire `close` without one, and a
                // synthesized disconnect (connect-timeout, watchdog, bare error)
                // never carries one either.
                // A socket refused at its connect frame opened and then closed without being admitted: count it as a failed open.
                if (event?.code === 4003) {
                    conn.polling.noteFailedOpen();
                }

                if (event?.code === IDENTITY_STALE_CLOSE_CODE && event.reason === IDENTITY_CHANGED_CLOSE_REASON) {
                    // The shard closes a socket whose claims changed before it answers the re-auth, so the 409 can
                    // arrive after this close has cleared the socket's id. Re-seeding on the close itself means
                    // the reconnect is never warm; a socket an eviction already retired has been handled by it.
                    if (conn.retired !== true && !this.closed) {
                        this.retireChangedClaims();
                    }
                } else if (event?.code === 4001) {
                    this.notifyTokenExpired();
                } else if (
                    event?.code === 4003 &&
                    event.reason !== "connect deadline" &&
                    openedUnder === this.wsCredentialGeneration &&
                    this.refusedCredentialGeneration !== openedUnder
                ) {
                    // 4003 is the session the server refused (see protocol §6). It repeats on every
                    // backoff retry, so the listener is told once per credential, not once per retry.
                    // The connect deadline also closes with 4003, but it refuses no credential.
                    this.refusedCredentialGeneration = openedUnder;
                    this.notifyTokenExpired();
                }

                this.handleDisconnect(conn);
            },
            onMessage: (event) => {
                // A frame from a socket an identity change already retired —
                // see `ShardConnection.retired`. Delivering it would put the
                // previous identity's rows back into the subscriptions the
                // eviction just cleared, under the new identity's subscribers.
                if (conn.retired === true) {
                    return;
                }

                this.handleServerMessage(event.data, shardKey);
            },
            onOpen: () => {
                // Intentional mutation of the shared, long-lived connection
                // record so the rest of the client observes the same state
                // machine (mirrors `handleDisconnect`).
                /* eslint-disable no-param-reassign -- mutate the shared ShardConnection state machine in place */
                conn.wsState = "open";
                conn.wasEverConnected = true;
                // A socket that was still connecting when the hidden timer fired was skipped, and nothing else would look at it
                // again; the tab has been hidden for the whole delay by now.
                if (conn.releaseOnOpen === true) {
                    conn.releaseOnOpen = false;
                    // This socket alone, after the rest of the open handler has run: a client-wide sweep would also take a
                    // shard that was reopened on demand a moment ago, before its subscriber has an answer.
                    setTimeout(() => {
                        if (this.canReleaseHidden() && this.parkIdleShard(connectionKey(conn.shardKey), conn)) {
                            this.scheduleHiddenRelease();
                        }
                    }, 0);
                }

                // A new socket has confirmed no identity and rejoined no room yet.
                conn.identityConfirmed = false;
                conn.connectionId = undefined;
                conn.reauthPending = false;
                conn.claims = undefined;
                conn.heldFrames = undefined;
                conn.roomsRejoined = false;

                // See `ShardConnection.stableTimer` for why `open` is not proof.
                clearTimeout(conn.stableTimer);
                conn.stableTimer = setTimeout(() => {
                    // Belt-and-braces: every transition out of `"open"` clears
                    // this timer first, so this cannot currently be false.
                    if (conn.wsState === "open") {
                        conn.reconnect.reset();
                    }
                }, SOCKET_STABLE_MS);
                /* eslint-enable no-param-reassign */
                // NOT `conn.reconnect.reset()` — an upgrade is not proof of a
                // usable connection. The server accepts the upgrade before it
                // ever looks at the credential and only drops an expired one on
                // the first frame that follows, so resetting here turns a lapsed
                // token into a fixed-interval reconnect storm at the INITIAL
                // delay that never backs off: open, `connect`, `TOKEN_EXPIRED`,
                // close 4001, repeat. The reset now happens in
                // `handleServerMessage` when a non-`error` frame proves the
                // socket is live (see there).
                //
                // Announce the connection (and its app context) before anything else on
                // this socket: the server refuses any frame that precedes `connect` on a
                // socket that has not proved its credential, and `emitConnectionStatus`
                // below lets listeners send frames of their own.
                this.frameRetries.cancel(connectRetryKey(shardKey));
                this.sendConnectEnvelope(conn);

                // Un-answer the shard's subscriptions FIRST: a listener told `"connected"` must not
                // also be told the previous socket's answers still stand.
                this.markShardPendingAck(shardKey, true);
                this.emitConnectionStatus();

                // Resubscribe everyone bound to this shard, a bounded few frames
                // at a time (see `queueResubscribe`) — every one of them runs its
                // query server-side to build a snapshot, and on the default shard
                // they all land on one Durable Object.
                this.clearResubscribeQueue(conn);

                for (const state of this.subscriptions.all()) {
                    if (connectionKey(state.shardKey) === connectionKey(shardKey)) {
                        this.queueResubscribe(state);
                    }
                }

                // Re-send shape subscriptions bound to this shard. Each carries its
                // last applied checkpoint, so the server resumes (or re-seeds when the
                // cursor fell below retention / the epoch forked).
                this.resendShapeSubscriptions(shardKey);

                // Flush any unsubscribes that piled up while the socket was down.
                if (conn.pendingUnsubscribes.length > 0) {
                    const pending = conn.pendingUnsubscribes;

                    // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
                    conn.pendingUnsubscribes = [];

                    for (const { id, type } of pending) {
                        sendOn(conn, { id, type });
                    }

                    // Delivering them may leave nothing holding the shard open.
                    this.releaseIdleShard(shardKey);
                }

                // Flush stream-start frames queued while we were (re)connecting.
                // Reconnect-after-close: in-flight streams have already torn down
                // on the server, so the only entries here are brand-new ones that
                // raced the connect.
                flushPendingStreams(conn);

                // Rejoin every whisper topic registered for this shard so ephemeral
                // channels survive a socket bounce.
                // A new socket has joined nothing yet, so every join state starts over.
                const key = connectionKey(shardKey);
                const byTopic = this.whisperHandlers.get(key);

                this.dropWhisperJoinWaiters(key);
                this.whisperJoins.set(key, new Map());

                if (byTopic) {
                    for (const topic of byTopic.keys()) {
                        this.sendWhisperJoin(conn, key, topic);
                    }
                }

                // The rejoins are on the wire: room sends on this socket may now go out, behind them.
                // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
                conn.roomsRejoined = true;
                this.releaseRoomSends(shardKey);

                this.flushOfflineQueue(shardKey).catch(() => undefined);
            },
            protocols: this.upgradeProtocols(),
        });
    }

    /**
     * Tear down a stream the consumer cancelled, telling the server when its
     * socket is up.
     */
    private cancelStream(id: string, shardKey: string | undefined): void {
        const conn = this.getConnection(shardKey);

        if (conn) {
            // Drop a start frame still waiting on the socket. Without this the
            // cancelled stream was sent anyway on the next open: the server opened
            // an iterator nobody consumes, its chunks arrived for an id no longer
            // in `this.streams` (a silent no-op), and no `unsubscribe` ever
            // followed because the consumer had already gone. `handleDisconnect`
            // knows to filter `pendingStreams` by id; that knowledge just never
            // reached the cancel path.
            conn.pendingStreams = conn.pendingStreams?.filter((pending) => (pending as { id?: string }).id !== id);

            // A cancel that can't be sent is dropped, durable or not. The server
            // only acts on an `unsubscribe` from the socket the stream is
            // attached to, and when that socket closed it already aborted an
            // ephemeral run and detached this consumer from a durable one — a
            // durable run keeps going either way. Sent on a later socket, the
            // frame would reach nothing.
            sendOn(conn, { id, type: "unsubscribe" });
        }

        this.forgetStream(id);
    }

    private handleDisconnect(conn: ShardConnection): void {
        if (this.closed) {
            return;
        }

        // Idempotent: if a prior `error`/`close` already tore down the socket,
        // a second invocation must not re-arm the reconnect timer.
        if (conn.wsState === "idle" || conn.wsState === "closed") {
            return;
        }

        // Read BEFORE the state machine is reset below: an attempt still in
        // `"connecting"` at close never reached `open`, which is the signature of
        // something refusing the upgrade rather than a flaky link. A socket that
        // opened and dropped resets nothing here — the reconnect backoff is the
        // right answer to that, and trading a self-healing channel for a
        // permanently slower one would be a bad deal.
        if (conn.wsState === "connecting") {
            conn.polling.noteFailedOpen();
        }

        // Intentional mutation of the shared, long-lived connection record so
        // the open/close/error handlers all observe the same state machine.
        /* eslint-disable no-param-reassign -- mutate the shared ShardConnection state machine in place */
        // The attempt a release was waiting on has ended: a socket opened for it later is a new demand with a delay of its own.
        conn.releaseOnOpen = false;
        stopHeartbeat(conn);

        // The connect timer's deadline has been overtaken by this close, and the
        // socket did not survive its stability window so it never earned a
        // backoff reset — that non-reset is the storm case the delay damps.
        // `reconnectTimer` is cleared here too and re-armed unconditionally at
        // the end of this method.
        this.clearConnectionTimers(conn);

        conn.socket = undefined;
        conn.wsState = "idle";
        // The socket's connection id names a socket that no longer exists: clear it so no grant
        // (or unsubscribe) posts against it, and drop the joins still waiting on its ack.
        conn.connectionId = undefined;
        conn.heldFrames = undefined;
        conn.whisperAck = undefined;
        this.dropWhisperJoinWaiters(connectionKey(conn.shardKey));
        // Before the emit, so a listener never sees the dead socket's answers still counted.
        this.markShardPendingAck(conn.shardKey);
        this.emitConnectionStatus();
        // Frames still queued (or in flight) belong to the socket that just
        // died; the `open` handler re-queues every subscription on this shard.
        this.clearResubscribeQueue(conn);

        // Settle every in-flight stream bound to this shard. An EPHEMERAL stream
        // whose start frame was already sent lost its server-side iterator when
        // the socket dropped and can't resume, so a consumer's `for await` would
        // otherwise hang forever on a next() that never settles (streams are
        // failed on close()/error/overflow but a socket bounce is the common
        // termination). A DURABLE stream is the opposite case: the run survives
        // the socket, so it is re-queued with a resume watermark instead.
        // Stream-start frames still queued in `pendingStreams` were never sent,
        // so they legitimately ride the next reconnect — exclude those ids.
        const pendingStreamIds = new Set((conn.pendingStreams ?? []).map((message) => (message as { id?: string }).id));

        for (const [id, stream] of this.streams) {
            if (connectionKey(stream.shardKey) !== connectionKey(conn.shardKey) || pendingStreamIds.has(id)) {
                continue;
            }

            if (stream.durable) {
                // A durable run outlives the socket: the server keeps producing
                // and persists every chunk, so re-send the start frame carrying
                // the last seq we saw and the reconnect replays the gap. The
                // consumer's `for await` never observes the interruption.
                // The stored `generation` (stamped on every durable chunk) rides
                // along so the server can tell "continuing this run" from
                // "splicing onto a different run under the same key".
                const resume = {
                    ...(stream.message as { id: string; type: "stream" }),
                    ...(stream.generation === undefined ? {} : { generation: stream.generation }),
                    sinceChunk: stream.lastSeq,
                } as ClientMessage;

                stream.message = resume;
                // Replace, don't append: repeated bounces before the socket comes
                // back would otherwise stack one frame per attempt for the same id.
                conn.pendingStreams = [...(conn.pendingStreams ?? []).filter((queued) => (queued as { id?: string }).id !== id), resume];

                continue;
            }

            this.forgetStream(id);
            stream.handle.fail(new LunoraError("STREAM_DISCONNECTED", "stream terminated: WebSocket disconnected"));
        }

        if (this.WebSocketImpl === undefined || conn.parked === true) {
            return;
        }

        const delay = conn.reconnect.next();

        conn.reconnectTimer = setTimeout(() => {
            conn.reconnectTimer = undefined;
            this.ensureSocket(conn.shardKey);
        }, delay);
        /* eslint-enable no-param-reassign */
    }

    /**
     * Mark every subscription and shape bound to `shardKey` as needing a fresh answer from the server.
     * `socketOpened` also forgets the values a poll delivered: the socket replaces that connection,
     * whereas a socket that merely failed to open (or dropped) leaves polling, and its answers, in place.
     */
    private markShardPendingAck(shardKey: string | undefined, socketOpened = false): void {
        const key = connectionKey(shardKey);

        for (const state of this.subscriptions.all()) {
            if (connectionKey(state.shardKey) === key) {
                this.frameRetries.cancel(state.id);
                setSubscriptionAck(state, "idle");
                // A delta run is one socket's stream: whatever of it arrived ends with that socket.
                state.pendingDeltaRun = undefined;

                if (socketOpened) {
                    state.valueReceived = false;
                    this.awaitingAnswer.add(state);
                    this.answeredUnreadable.delete(state);
                }
            }
        }

        for (const state of this.shapeSubscriptions.values()) {
            if (connectionKey(state.shardKey) === key) {
                state.answered = false;
            }
        }
    }

    /**
     * Re-send `state`'s `subscribe` frame, but only once fewer than
     * {@link RESUBSCRIBE_CONCURRENCY} frames on this shard are still awaiting a
     * reply. Used by every path that resends MANY subscriptions at once — the
     * socket-open resubscribe and the cross-tab leader handover, which replays
     * every tab's subscriptions combined. A first subscribe (one frame, caller
     * paced) still goes straight out through {@link sendSubscribeIfOpen}.
     */
    private queueResubscribe(state: SubscriptionState): void {
        const conn = this.getConnection(state.shardKey);

        if (!conn) {
            return;
        }

        conn.resubscribeQueue.push(state);
        this.drainResubscribeQueue(conn);
    }

    /**
     * Send queued `subscribe` frames until the in-flight window is full.
     *
     * Cannot wedge: a queued subscription whose frame does not actually go out
     * (socket closed, already acked, unsubscribed while queued) takes no slot,
     * every sent frame is released by the first server frame carrying its id
     * (see {@link handleServerMessage}) or by its watchdog, and a disconnect
     * drops the queue wholesale — the next `open` re-queues every subscription
     * on the shard, because `markShardPendingAck` un-acked them all.
     */
    private drainResubscribeQueue(conn: ShardConnection): void {
        while (conn.resubscribeSlots.size < RESUBSCRIBE_CONCURRENCY) {
            const state = conn.resubscribeQueue.shift();

            if (!state) {
                return;
            }

            // Dropped while it waited its turn: nothing to resubscribe.
            if (!this.subscriptions.getById(state.id)) {
                continue;
            }

            if (!this.sendSubscribeIfOpen(state)) {
                continue;
            }

            conn.resubscribeSlots.add(state.id);
        }
    }

    /**
     * Stand down `id`'s watchdog on `conn` — its `subscribe` frame was answered or the socket went
     * away — and, if it held a pacing slot, free it so the next queued subscribe goes out.
     */
    private settleSubscribeWatchdog(conn: ShardConnection, id: string): void {
        clearTimeout(conn.unackedWatchdogs.get(id));
        conn.unackedWatchdogs.delete(id);

        if (conn.resubscribeSlots.delete(id)) {
            this.drainResubscribeQueue(conn);
        }
    }

    /**
     * Abandon this connection's paced resubscribe: clear every watchdog and
     * forget both the in-flight and the waiting entries. Called wherever the
     * socket they were sent on goes away — the server drops that socket's
     * subscriptions anyway, and the next `open` re-queues all of them.
     */
    // eslint-disable-next-line class-methods-use-this -- cohesive connection helper; pairs with the teardown paths that call it
    private clearResubscribeQueue(conn: ShardConnection): void {
        for (const watchdog of conn.unackedWatchdogs.values()) {
            clearTimeout(watchdog);
        }

        conn.unackedWatchdogs.clear();
        conn.resubscribeSlots.clear();
        // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place, as its callers do
        conn.resubscribeQueue = [];
    }

    /** Send `state`'s `subscribe` frame when the shard's socket can carry it; `true` when a frame actually went out. */
    private sendSubscribeIfOpen(state: SubscriptionState, isRetry = false): boolean {
        const conn = this.getConnection(state.shardKey);

        // A retry replaces a frame presumed lost, so it may go out while one is in flight.
        if (conn?.wsState !== "open" || state.ack === "acked" || (!isRetry && state.ack === "inflight")) {
            return false;
        }

        // A resume position is only replayable with the VALUE it describes behind
        // it: the server answers a still-current `sinceSeq` with a bare `resume`
        // frame carrying no data, so asking to resume with nothing cached leaves
        // the subscription hanging empty forever. A cross-tab FOLLOWER is how a
        // cursor gets ahead of the value — a `settled` broadcast advances its
        // cursor even though the leader's `data` frames landed before it joined —
        // and promoting that tab to leader is what puts the frame on the wire.
        // Drop `sinceSeq` there and take the full snapshot.
        const resumable = state.serverCursor !== undefined && state.serverBase !== undefined;

        const sent = sendOn(conn, {
            id: state.id,
            // `sinceSeq` rides along when we hold a persisted cursor for this
            // sub (a hydrated read or an earlier frame), so the server can
            // resume instead of re-snapshotting. Omitted on a cold sub.
            query: {
                // `wireArgs` is the pre-encoded form of `args` (computed at
                // `subscribe` time) so a `bigint`/`Date`/bytes arg survives the
                // frame's `JSON.stringify`; the shard `decodeWire`s it at its
                // subscribe entry point. Identity for pure-JSON args. Encoding
                // HERE would run inside the reconnect's `open` handler, where a
                // caller's post-subscribe mutation of its own args object turns
                // into a throw that kills the whole resubscribe sequence.
                args: state.wireArgs,
                functionPath: state.fn.__lunoraRef,
                // `functionPath` drives server-side re-execution, which is how
                // every generated app delivers updates. `table` addresses the
                // legacy raw-delta fan-out (`ShardDO.broadcastDelta`), whose
                // `matchesSubscription` compares it to `delta.table` verbatim —
                // and this client has no table name to give it: a function
                // reference carries only `__lunoraRef`. So it sends the function
                // path, and only a shard that broadcasts deltas stamped with
                // that same path reaches these subscriptions. Non-JS SDKs take a
                // real table name here; see `protocol/README.md` §5.1.
                table: state.fn.__lunoraRef,
                ...(resumable ? { sinceSeq: state.serverCursor } : {}),
                ...(resumable && state.serverClaims !== undefined ? { sinceClaims: state.serverClaims } : {}),
                ...(resumable && state.serverEpoch !== undefined ? { sinceEpoch: state.serverEpoch } : {}),
            },
            type: "subscribe",
        });

        if (sent) {
            setSubscriptionAck(state, "inflight");
        }

        if (sent && !isRetry) {
            this.armUnackedWatchdog(conn, state);
        }

        return sent;
    }

    /**
     * Watch `state`'s `subscribe` frame: if no frame bearing its id arrives within
     * {@link RESUBSCRIBE_ACK_TIMEOUT_MS}, free the pacing slot it holds (if any) and
     * re-send the frame once. A server that drops the frame without replying (a
     * shard still waking, a swallowed message) would otherwise leave the
     * subscription un-acked on a perfectly live socket until the next reconnect.
     * One retry, not a loop: a query that is merely slow must not be re-run repeatedly.
     *
     * The retry gets one ack window of its own (`final`), after which the frame is
     * stood down so a later `subscribe()` can send again; otherwise a lost retry
     * refuses every send until the next reconnect. Kept in `unackedWatchdogs`, so
     * an ack or a teardown cancels either phase.
     */
    private armUnackedWatchdog(conn: ShardConnection, state: SubscriptionState, final = false): void {
        clearTimeout(conn.unackedWatchdogs.get(state.id));
        conn.unackedWatchdogs.set(
            state.id,
            setTimeout(() => {
                if (final) {
                    conn.unackedWatchdogs.delete(state.id);
                    releaseSubscribeFrame(state);
                    // Nothing is waiting for its answer any more, so neither may a write.
                    this.settleAwaitedAnswer(state, false);

                    return;
                }

                const retried = state.ack !== "acked" && this.subscriptions.getById(state.id) === state && this.sendSubscribeIfOpen(state, true);

                this.settleSubscribeWatchdog(conn, state.id);

                if (retried) {
                    this.armUnackedWatchdog(conn, state, true);
                } else {
                    // No retry went out, so no frame is outstanding: a `send` that threw on a
                    // socket still reading "open" would otherwise refuse every later send.
                    releaseSubscribeFrame(state);
                }
            }, RESUBSCRIBE_ACK_TIMEOUT_MS),
        );
    }

    private sendShapeSubscribeIfOpen(state: ShapeSubscriptionState): void {
        const conn = this.getConnection(state.shardKey);

        if (conn?.wsState !== "open") {
            return;
        }

        sendOn(conn, {
            id: state.id,
            // `wireArgs` is the pre-encoded form of `args` (computed at
            // `subscribeShape` time) so a `bigint`/`Date`/bytes arg survives the
            // frame's `JSON.stringify`; the shard `decodeWire`s it at its
            // `shape_subscribe` entry point. Identity for pure-JSON args.
            shape: { name: state.name, ...(state.wireArgs === undefined ? {} : { args: state.wireArgs }) },
            type: "shape_subscribe",
            // Resume from the last applied checkpoint when we hold one; a cold
            // subscribe omits it and the server seeds the full membership.
            ...(state.serverCursor === undefined ? {} : { sinceCheckpoint: state.serverCursor }),
            ...(state.serverCursor === undefined || state.serverCheckpointSig === undefined ? {} : { sinceCheckpointSig: state.serverCheckpointSig }),
            ...(state.serverEpoch === undefined ? {} : { sinceEpoch: state.serverEpoch }),
        });
    }

    private handleServerMessage(raw: unknown, shardKey?: string): void {
        // `lastFrameAt` is stamped by `openManagedSocket` itself (its `message`
        // listener) before this handler is ever invoked — nothing to do here
        // beyond parsing.
        const text = decodeServerFrame(raw);

        if (text === undefined) {
            return;
        }

        let message: ServerMessage;

        try {
            message = JSON.parse(text) as ServerMessage;
        } catch {
            return;
        }

        // A parsed frame that is not an `error` is the first hard proof that this
        // socket is both open AND accepted — the point where the reconnect
        // backoff may safely restart. An `error` frame is excluded on purpose:
        // the server's `TOKEN_EXPIRED` rejection arrives as one, immediately
        // before it closes with 4001, so counting it would restore the reconnect
        // storm this moved the reset out of `onOpen` to fix.
        const conn = this.getConnection(shardKey);

        if (message.type !== "error") {
            conn?.reconnect.reset();
        }

        // ANY frame bearing a subscription's id proves the server has taken that
        // resubscribe off its plate — `ack` on the happy path, but equally the
        // `error` that refuses it, or a `data`/`resume`/`settled` that overtakes
        // its own ack. Releasing here rather than in each handler is what keeps a
        // frame shape nobody anticipated from stalling the drain.
        if (conn && typeof (message as { id?: unknown }).id === "string") {
            this.settleSubscribeWatchdog(conn, (message as { id: string }).id);
        }

        if (message.type === "batchStart") {
            if (conn) {
                conn.heldFrames = [];
            }
        } else if (message.type === "batchEnd") {
            // Apply every frame held since `batchStart` in arrival order, then notify each
            // subscription they moved once: without the hold, a write that changed a count
            // and the list it counts rendered one of them a frame ahead of the other.
            const held = conn?.heldFrames;

            if (conn && held) {
                const { socket } = conn;

                conn.heldFrames = undefined;
                withDeferredNotifications(
                    () => {
                        for (const frame of held) {
                            // An `onError` that retired this socket (a sign-out, an account switch) ends the
                            // batch: what is left belongs to the old session, and the reconnect re-seeds.
                            if (conn.retired === true || conn.socket !== socket) {
                                break;
                            }

                            this.dispatchServerMessage(frame, shardKey);
                        }
                    },
                    () => !this.closed,
                );
            }
        } else if (conn?.heldFrames && isHeldInBatch(message)) {
            conn.heldFrames.push(message);
        } else {
            this.dispatchServerMessage(message, shardKey);
        }
    }

    private dispatchServerMessage(message: ServerMessage, shardKey: string | undefined): void {
        switch (message.type) {
            case "ack": {
                const state = this.subscriptions.getById(message.id);

                if (state) {
                    this.ackAndAdvanceCursor(state, undefined, undefined);
                }

                return;
            }
            case "chunk": {
                const { data, generation, id, seq } = message;
                const stream = this.streams.get(id);

                // The server is running the stream, so an earlier refusal's retries are owed afresh.
                this.frameRetries.resetCount(id);

                if (stream && typeof seq === "number") {
                    stream.lastSeq = seq;

                    if (typeof generation === "number") {
                        stream.generation = generation;
                    }
                    // `seq` rides only a DURABLE run, so the server's answer —
                    // not the caller's `durable` flag — decides whether this
                    // stream can resume. Trusting the caller meant a `durable:
                    // true` against an ephemeral procedure re-sent its start
                    // frame on a bounce and replayed the whole transcript into
                    // the same consumer.
                    stream.durable = true;
                }

                if (stream) {
                    pushStreamChunk(stream.handle, data);
                }

                return;
            }
            case "complete": {
                this.handleCompleteMessage(message.id);

                return;
            }
            case "data":
            case "delta": {
                this.withFrameClaims(shardKey, () => {
                    this.handleDataMessage(message);
                });

                return;
            }
            case "error": {
                this.handleErrorMessage(message, shardKey);

                break;
            }
            case "identity": {
                // The answer to `connect`: a refusal's retry, if one is pending, is no longer owed.
                this.frameRetries.cancel(connectRetryKey(shardKey));
                this.handleIdentityFrame(message, shardKey);
                this.adoptSocketConnectionId(message, shardKey);
                // The identity is confirmed only after the handler above has acted on it: an
                // identity change has already dropped any room sends queued under the old one.
                this.confirmShardIdentity(shardKey);

                break;
            }
            case "live": {
                this.dispatchLive(message, shardKey);

                break;
            }
            case "live_revoked": {
                this.dispatchLiveRevoked(message, shardKey);

                break;
            }
            case "pokeEnd": {
                this.withFrameClaims(shardKey, () => {
                    this.handlePokeEnd(message, shardKey);
                });

                break;
            }
            case "pokePart": {
                this.pokeAssembler.part(shardKey, message);

                break;
            }
            case "pokeStart": {
                this.pokeAssembler.start(shardKey, message);

                break;
            }
            case "resume": {
                this.withFrameClaims(shardKey, () => {
                    this.handleResumeMessage(message);
                });

                break;
            }
            case "settled": {
                this.handleSettledMessage(message);

                break;
            }
            case "whisper": {
                this.dispatchWhisper(message, shardKey);

                break;
            }
            case "whisper_subscribed": {
                this.acknowledgeWhisperJoin(connectionKey(shardKey), message.topic);

                break;
            }
            default: {
                break;
            }
        }
    }

    private handleErrorMessage(message: ServerErrorMessage, shardKey: string | undefined): void {
        // Token-expiry rejection (sent just before the server closes the socket
        // with code 4001). Surface it to listeners; the close handler also fires
        // and arms the reconnect, so nothing else to do here.
        const frame = parseErrorFrame(message);
        const errorCode = frame.details.code;

        if (errorCode === "TOKEN_EXPIRED") {
            this.notifyTokenExpired();

            return;
        }

        // The server keeps the incumbent stream when it refuses a duplicate
        // id. That refusal must not fail the client stream already using it.
        if (errorCode === "STREAM_ID_IN_USE") {
            return;
        }

        const { id } = message;

        // A refused `connect` carries the `"connect"` id this client sends it under: no subscription owns it.
        if (frame.rateLimited && id === "connect") {
            this.retryRefusedConnect(shardKey, frame.retryAfterMs);

            return;
        }

        // Stream-scoped errors arrive on the same `error` envelope as
        // subscription errors; dispatch by id-prefix lookup.
        const stream = id === undefined ? undefined : this.streams.get(id);

        if (stream && id !== undefined) {
            this.handleStreamError(id, stream, frame);

            return;
        }

        // A subscription-scoped rejection (e.g. an admin subscription on a
        // socket that didn't clear the admin gate). Surface it to the
        // subscriber's onError so the UI can react instead of silently
        // never receiving data; the registration is left in place so a
        // later reconnect with proper credentials can still succeed.
        const state = id === undefined ? undefined : this.subscriptions.getById(id);

        if (state) {
            this.handleSubscriptionError(state, frame, shardKey);

            return;
        }

        // A shape subscription is keyed in its own map (`shape_*` ids), so the
        // lookup above misses it. Without this a rejected `shape_subscribe`
        // (unknown shape, RLS-denied, cross-shard-invalid) would never reach the
        // subscriber's `onError` and the shape would silently hang with no data.
        const shapeState = id === undefined ? undefined : this.shapeSubscriptions.get(id);

        if (shapeState) {
            this.handleShapeError(shapeState, frame);

            return;
        }

        if (id === undefined) {
            this.failWhispers(message, frame, shardKey);
        }
    }

    /** A stream's refusal: a frame-budget one is re-sent after the server's hint, any other (or the last) fails the stream. */
    private handleStreamError(id: string, stream: StreamRecord, frame: ErrorFrame): void {
        const delay = frame.rateLimited ? this.frameRetries.take(id, frame.retryAfterMs) : undefined;

        if (delay !== undefined) {
            this.retryRefusedStream(id, stream, delay);

            return;
        }

        this.forgetStream(id);
        stream.handle.fail(buildStreamError(frame));
    }

    /** A query subscription's refusal, reported to its subscribers and, from the leader, to the follower tabs. */
    private handleSubscriptionError(state: SubscriptionState, frame: ErrorFrame, shardKey: string | undefined): void {
        const { rateLimited, retryAfterMs } = frame;

        // The server answered with a rejection, so the frame is no longer outstanding.
        releaseSubscribeFrame(state);

        const subscriptionError = buildSubscriptionError(frame);

        // Snapshot the identity and key BEFORE fanning. `fanSubscriptionError`
        // runs subscriber `onError` callbacks synchronously, and one of them
        // may call `setAuthToken` — signing out and back in is a natural
        // reaction to an auth-shaped rejection. Reading the fingerprint
        // afterwards stamps this frame with the identity that replaced the one
        // the error was raised under, and the `identity` field is exactly what
        // followers trust to decide the frame is theirs: tabs on the NEW
        // identity would accept a rejection belonging to the OLD session.
        //
        // Stamping the captured identity is the whole fix — followers still on
        // that identity accept it (correct) and everyone else drops it
        // (correct), so there is no need to also suppress the broadcast.
        const identity = this.identityFingerprint();
        const key = SubscriptionRegistry.keyOf(state);
        // The claims the refusal was decided under, so a follower holding others does not take it as its own answer.
        const claims = this.getConnection(shardKey)?.claims;

        // A rate-limited frame is re-sent through a bounded number of refusals; any other hint is the server's own call.
        const delay = rateLimited ? this.frameRetries.take(state.id, retryAfterMs) : undefined;

        if (delay !== undefined) {
            // The server did not register it, so it is not answered, let alone live: it waits for its retry, and
            // `inflight` keeps a joiner from sending a second frame into the same empty budget. Nobody is told yet: a
            // refusal that is about to be retried is not an error, and the hooks would blank their data for it.
            setSubscriptionAck(state, "inflight");
            this.scheduleSubscriptionRetry(state, delay);

            return;
        }

        // A refusal answers the request: the subscription stops counting as pending on this connection.
        // Marked before fanning, so a callback that resets the session (see above) is not undone by it.
        this.markQueryRejected(state);
        // After `markQueryRejected`, whose `"acked"` write clears the refusal.
        // eslint-disable-next-line no-param-reassign -- the shared subscription state is advanced in place
        state.refusal = subscriptionError;

        // Armed before fanning, so a callback that closes the client or drops the last subscriber cancels it. A
        // rate limit that stands has no retry left to arm, and cancels any that was.
        this.scheduleSubscriptionRetry(state, rateLimited ? undefined : retryAfterMs);
        failSubscription(state, subscriptionError);

        // Fan it to follower tabs too. `broadcastSubscriptionError` existed
        // with no caller, so the follower error handler wired to it
        // was unreachable: a `subscribe(..., { onError })` on a follower
        // never fired for a server-side rejection (an RLS denial, a failed
        // admin gate) and the query just sat empty. Guarded on leadership
        // like its `data` and `settled` siblings — only the leader holds the
        // socket that produced this frame.
        if (this.tabCoordinator?.isLeader()) {
            this.tabCoordinator.broadcastSubscriptionError(key, subscriptionError, identity, claims);
        }
    }

    /** A shape subscription's refusal, reported to its subscribers and re-sent after the server's hint. */
    private handleShapeError(shapeState: ShapeSubscriptionState, frame: ErrorFrame): void {
        const { rateLimited, retryAfterMs } = frame;
        const delay = rateLimited ? this.frameRetries.take(shapeState.id, retryAfterMs) : undefined;

        // A rate-limited shape that is to be re-sent is not answered, since the server did not register it, and
        // nobody is told yet, as for a query above.
        if (delay !== undefined) {
            this.scheduleShapeRetry(shapeState, delay);

            return;
        }

        // Answered by refusal, as for a query above: marked before the callbacks run.
        if (!shapeState.answered) {
            // eslint-disable-next-line no-param-reassign -- the flag is the shared shape subscription's own state
            shapeState.answered = true;
            this.emitSyncStatus();
        }

        // Armed before fanning, as for a query: a callback that unsubscribes the shape cancels it.
        this.scheduleShapeRetry(shapeState, rateLimited ? undefined : retryAfterMs);
        fanSubscriptionError(shapeState.errorCallbacks, buildSubscriptionError(frame));
    }

    /**
     * Hand a whisper refusal to the `onError` of `whisperSubscribe`. Whisper frames carry no
     * id: a `NOT_IMPLEMENTED` refusal names its `topic`, and the socket's topic cap reaches every
     * topic on the shard. Other id-less errors are not whisper verdicts, topic or not, and are left alone.
     */
    private failWhispers(message: ServerErrorMessage, frame: ErrorFrame, shardKey: string | undefined): void {
        const key = connectionKey(shardKey);
        const byTopic = this.whisperHandlers.get(key);

        if (byTopic === undefined) {
            return;
        }

        let registrations: (readonly [topic: string, registration: WhisperRegistration])[];

        if (frame.details.code === "TOO_MANY_WHISPER_TOPICS") {
            registrations = [...byTopic].flatMap(([topic, topicRegistrations]) =>
                [...topicRegistrations].map((registration) => [topic, registration] as const),
            );
        } else if (frame.details.code === "NOT_IMPLEMENTED" && typeof message.topic === "string") {
            const { topic } = message;

            registrations = [...(byTopic.get(topic) ?? [])].map((registration) => [topic, registration] as const);

            const source = this.connections.get(key)?.socket;

            if (registrations.length > 0 && source !== undefined) {
                this.whisperJoinState(key, topic).refusal = { frame, socket: source };
            }
        } else {
            return;
        }

        const conn = this.connections.get(key);
        const socket = conn?.socket;
        const error = buildSubscriptionError(frame);
        // A callback shared by several registrations is told once.
        const told = new Set<SubscriptionErrorCallback>();

        for (const [topic, registration] of registrations) {
            const { onError } = registration;

            // An earlier callback may have left this registration's topic or retired the socket the refusal came on.
            if (
                onError === undefined ||
                told.has(onError) ||
                conn?.socket !== socket ||
                conn?.retired === true ||
                this.whisperHandlers.get(key)?.get(topic)?.has(registration) !== true
            ) {
                continue;
            }

            told.add(onError);
            fanSubscriptionError([onError], error);
        }
    }

    /**
     * Tell a listener that joined an already-joined topic about the refusal the earlier join got, since
     * it sends no join to hear one itself. Deferred so the caller holds its unsubscribe handle first,
     * and skipped when that handle has run.
     */
    private replayWhisperRefusal(key: string, topic: string, registration: WhisperRegistration): void {
        const refusal = this.whisperJoins.get(key)?.get(topic)?.refusal;
        const { onError } = registration;

        if (refusal === undefined || onError === undefined) {
            return;
        }

        // Only the verdict of the socket still serving the topic: a demoted tab, a credential change or a reconnect
        // has dropped or replaced the one it came on, and the next socket's join answers for itself.
        const current = (): boolean => {
            const conn = this.connections.get(key);

            return conn?.socket === refusal.socket && conn.retired !== true;
        };

        if (!current()) {
            return;
        }

        queueMicrotask((): void => {
            // Re-checked: a close, a fresh join or a credential change may have come in between.
            if (
                current() &&
                this.whisperJoins.get(key)?.get(topic)?.refusal === refusal &&
                this.whisperHandlers.get(key)?.get(topic)?.has(registration) === true
            ) {
                fanSubscriptionError([onError], buildSubscriptionError(refusal.frame));
            }
        });
    }

    /** Count a query the server refused as answered, by the evidence {@link syncStatus} asks of it, emitting only on a change. */
    private markQueryRejected(
        state: SubscriptionState,
        // A poll's own refusal is ackless by construction, even on the pass that proves the origin reachable, before the gate reads `polling`.
        ackless = (this.tabCoordinator !== undefined && !this.tabCoordinator.isLeader()) || this.connectionGateState(state.shardKey).polling,
    ): void {
        // Before the early return: a refused seed arrives after the subscribe's own `ack`.
        this.settleAwaitedAnswer(state, false);

        if (ackless ? state.valueReceived : state.ack === "acked") {
            return;
        }

        if (ackless) {
            // eslint-disable-next-line no-param-reassign -- the shared subscription state is advanced in place, as `ackAndAdvanceCursor` does
            state.valueReceived = true;
        } else {
            setSubscriptionAck(state, "acked");
        }

        this.emitSyncStatus();
    }

    private handlePokeEnd(message: ServerPokeEndMessage, shardKey: string | undefined): void {
        const buffer = this.pokeAssembler.end(shardKey, message.pokeId);

        if (!buffer) {
            return;
        }

        // A shape whose slice the codec refused keeps its view and resume position.
        failUndecodableShapes(this.shapeSubscriptions, buffer);

        for (const shapeId of buffer.parts.keys()) {
            const state = this.shapeSubscriptions.get(shapeId);

            if (state && !buffer.undecodable.has(shapeId)) {
                this.applyPokePart(state, buffer, message);
            }
        }
    }

    /**
     * Commit one shape's slice of a poke. The decision and the state change live in
     * `commitPokeSlice`; this method only performs the I/O that follows it.
     */
    private applyPokePart(state: ShapeSubscriptionState, buffer: PokeBuffer, message: ServerPokeEndMessage): void {
        const wasAnswered = state.answered;
        const outcome = commitPokeSlice(state, buffer, message);

        // A poke proves the shape is registered: an earlier refusal's retries are owed afresh.
        this.frameRetries.resetCount(state.id);

        if (state.answered !== wasAnswered) {
            this.emitSyncStatus();
        }

        emitShapeRows(state);

        if (outcome === "reseed") {
            this.sendShapeSubscribeIfOpen(state);

            return;
        }

        // Fired after the emit, as before: `@lunora/db` drops its optimistic overlay on
        // this callback, so it must run once the rows have rendered.
        state.onCheckpoint?.({ checkpoint: state.serverCursor, mutationId: state.lastMutationId });
    }

    /**
     * Force the server to re-send a full snapshot for `state`, leaving the
     * currently displayed value alone until it lands. Used when a delta frame
     * cannot be applied: dropping the resume cursor is what makes the resubscribe
     * a snapshot rather than a `resume`, and un-acking is what lets
     * `sendSubscribeIfOpen` put the frame on the wire at all. Mirrors the shape
     * path's re-seed on a diverged base.
     */
    private resnapshotSubscription(state: SubscriptionState): boolean {
        /* eslint-disable no-param-reassign -- reset the shared subscription state in place, as the other recovery paths do */
        setSubscriptionAck(state, "idle");
        state.serverCursor = undefined;
        state.serverEpoch = undefined;
        state.pendingDeltaRun = undefined;
        /* eslint-enable no-param-reassign */
        this.emitSyncStatus();

        return this.sendSubscribeIfOpen(state);
    }

    /**
     * Re-subscribe once after the server's retry hint. The server keeps the failure streak across this re-subscribe, so
     * a re-run that fails again is answered with a longer hint rather than retried on every write. An error without a
     * usable hint cancels a pending retry: the server sends one when it has ended the subscription.
     */
    private scheduleSubscriptionRetry(state: SubscriptionState, retryAfterMs: number | undefined): void {
        this.frameRetries.clearTimer(state.id);

        if (this.closed || !isUsableHint(retryAfterMs)) {
            return;
        }

        this.frameRetries.after(state.id, retryAfterMs, () => {
            // A joiner waits for the retry's snapshot rather than taking the value the failure left behind.
            if (this.subscriptions.getById(state.id) === state && this.resnapshotSubscription(state)) {
                // eslint-disable-next-line no-param-reassign -- the flag is the shared subscription's own state
                state.awaitingSnapshot = true;
            }
        });
    }

    /**
     * Re-send a refused `shape_subscribe` once after the server's retry hint. A refused shape is not registered on
     * the server, so nothing there brings it back once the cause clears (a `--remote-data` follow that failed, say).
     * Shares the query retries' timer map: shape ids are `shape_*`, so the two never collide, and close clears both.
     */
    private scheduleShapeRetry(state: ShapeSubscriptionState, retryAfterMs: number | undefined): void {
        this.frameRetries.clearTimer(state.id);

        if (this.closed || !isUsableHint(retryAfterMs)) {
            return;
        }

        this.frameRetries.after(state.id, retryAfterMs, () => {
            if (this.shapeSubscriptions.get(state.id) === state) {
                // The refusal counted as an answer; the retry is a new subscribe, pending until the server answers it.
                // eslint-disable-next-line no-param-reassign -- the flag is the shared shape subscription's own state
                state.answered = false;
                this.emitSyncStatus();

                // A status listener runs synchronously and may have unsubscribed the shape; a close only stops the
                // send, which needs an open socket.
                if (this.shapeSubscriptions.get(state.id) === state) {
                    this.sendShapeSubscribeIfOpen(state);
                }
            }
        });
    }

    /** Send a refused `stream` frame again after `delay`, if the stream is still waiting on this socket. */
    private retryRefusedStream(id: string, stream: StreamRecord, delay: number): void {
        this.frameRetries.after(id, delay, () => {
            const conn = this.getConnection(stream.shardKey);

            if (this.streams.get(id) === stream && conn?.wsState === "open") {
                sendOn(conn, stream.message);
            }
        });
    }

    /**
     * Send `connect` again after the server's hint. The refused frame was not processed, so the socket has neither the
     * context nor the `identity` frame the client waits for; only a new socket or the answer ends the retries.
     */
    private retryRefusedConnect(shardKey: string | undefined, hint: number | undefined): void {
        const key = connectRetryKey(shardKey);
        const conn = this.getConnection(shardKey);
        const delay = conn?.wsState === "open" ? this.frameRetries.take(key, hint) : undefined;

        if (conn !== undefined && delay !== undefined) {
            this.frameRetries.after(key, delay, () => {
                if (this.getConnection(shardKey) === conn && conn.wsState === "open") {
                    this.sendConnectEnvelope(conn);
                }
            });
        }
    }

    /**
     * Discard a held delta run and ask for a full snapshot. The run's rows are lost, so the cursor
     * and epoch stay where the committed base left them: the snapshot request omits them, but a
     * reconnect before it lands still resumes from before the run. Deltas are refused until the
     * snapshot lands (see `handleDataMessage`).
     */
    private resnapshotDiscardedRun(state: SubscriptionState): void {
        const { serverCursor, serverEpoch } = state;

        // Set whether or not the snapshot request went out: a base missing rows stays refused until a
        // data frame commits, even if the send fails.
        // eslint-disable-next-line no-param-reassign -- the flag is the subscription's own state, read by the frame handlers
        state.baseIncomplete = true;

        if (this.resnapshotSubscription(state)) {
            // eslint-disable-next-line no-param-reassign -- the flag is the subscription's own state, read by handleDataMessage
            state.awaitingSnapshot = true;
        }

        // The snapshot request drops the resume position; put it back so a reconnect still resumes before the run.
        // eslint-disable-next-line no-param-reassign -- restores the cursor the snapshot request just dropped
        state.serverCursor = serverCursor;
        // eslint-disable-next-line no-param-reassign -- restores the epoch the snapshot request just dropped
        state.serverEpoch = serverEpoch;
    }

    /** Report one `WIRE_DECODE_FAILED` for a frame `decodeWire` refused, and re-snapshot when it cut a held run short. */
    private failUndecodableFrame(state: SubscriptionState, error: unknown, heldRun: boolean): void {
        failSubscription(state, {
            code: "WIRE_DECODE_FAILED",
            message: `could not decode a server frame for this subscription — ${error instanceof Error ? error.message : String(error)}`,
        });

        // The refused frame's rows never applied, so the rest of the run cannot either. The error
        // callback may have removed the last listener; a removed subscription has nothing to recover.
        if (heldRun && this.subscriptions.getById(state.id) === state) {
            this.resnapshotDiscardedRun(state);
        }

        // The answer arrived and cannot be read: waiting longer only wedges the shard's writes.
        this.settleAwaitedAnswer(state, false);
    }

    /**
     * Apply one `data` frame. `snapshotMark` is set only for a frame synthesized
     * by a poll, which carries no cursor: see {@link pollSubscriptions}.
     */
    private handleDataMessage(message: ServerDataMessage, snapshotMark?: number): void {
        const { id } = message;
        const state = id ? this.subscriptions.getById(id) : undefined;

        if (!state) {
            return;
        }

        // The older of two seeds from a re-sent `subscribe`, arriving last: it would roll the value and the resume cursor back.
        // It answers nothing, so a pending hinted retry stays armed.
        if (message.type === "data" && isStaleDataFrame(state, message)) {
            return;
        }

        // The base is known to be incomplete: a delta would merge onto it and advance the cursor past rows it lacks.
        if (message.type === "delta" && state.baseIncomplete === true) {
            return;
        }

        this.frameRetries.cancel(state.id);

        let payload: unknown;
        const pendingRun = state.pendingDeltaRun;

        try {
            // A run's later frames merge onto the frames before them, not onto the committed base.
            payload = resolveDataPayload(message, pendingRun === undefined ? state.serverBase : pendingRun.payload);
        } catch (error) {
            // The frame carried a value `decodeWire` refuses (an over-long
            // bigint, an over-depth tree, a malformed map entry). Left to throw
            // it escapes the WS `message` listener: `onError` never fires, the
            // cursor never advances, and every later frame carrying the same
            // value dies identically — the subscription frozen with the
            // indicator still reading `connected`. Surface it to the subscriber
            // instead and leave the cached value + cursor untouched.
            // A refused row change never reaches the base, so a later frame must not merge onto a base
            // missing it: drop any held run and recover. A refused `data` frame is not a row change
            // and stays a plain error.
            state.pendingDeltaRun = undefined;
            this.failUndecodableFrame(state, error, message.type === "delta");

            return;
        }

        if (payload === UNMERGEABLE_DELTA) {
            // eslint-disable-next-line no-console -- last-resort visibility: the client recovers on its own, but a frame it cannot apply is a protocol-level surprise worth surfacing.
            console.warn("[lunora] could not merge a row delta into the cached result; re-subscribing for a full snapshot");
            this.resnapshotSubscription(state);

            return;
        }

        // A non-final frame of a run (`more: true`) is held, so the run commits, notifies and
        // broadcasts once. Frames whose run never ends (a dropped socket) are discarded with the
        // socket, and the reconnect's snapshot or `resume` answers from the cursor before the run.
        // The server stamps `lastMutationId` on every frame of a run, so the final frame's
        // own watermark is the run's.
        if (isNonFinalRunFrame(message)) {
            state.pendingDeltaRun = { payload };

            return;
        }

        state.pendingDeltaRun = undefined;

        // Drop the cache seed before the value moves, then commit the payload and its
        // position. The watermark and the checkpoint fan-out follow the commit.
        this.dropCacheSeed(SubscriptionRegistry.keyOf(state));

        // Over the polling fallback a polled value is the only evidence a subscription was answered.
        const firstPolledValue = snapshotMark !== undefined && !state.valueReceived;
        // Read before the commit clears `awaitingSnapshot`.
        const owed = owesValue(state);

        commitDataFrame(state, payload, { claims: this.frameClaims, cursor: message.cursor, epoch: message.epoch });

        if (!this.mirrorBase(state)) {
            return;
        }

        // A value has landed, so the refusal a late subscriber would be handed is no longer the answer.
        state.refusal = undefined;

        const reportAnswer = beginAnswer(state, true);

        if (firstPolledValue) {
            state.valueReceived = true;
            this.emitSyncStatus();
        }

        if (message.lastMutationId !== undefined) {
            advanceWatermark(state, message.lastMutationId);
            fanCheckpoints(state, true);
        }

        // Persist the authoritative server value (never the optimistic overlay)
        // to the durable read cache (debounced).
        this.persistQueryValue(state);

        // Drop any optimistic layer the server has now confirmed (its commit cursor
        // is at/under this frame's cursor), then display `serverBase` re-folded
        // through whatever optimistic layers remain pending (rebasing).
        dropConfirmedLayers(state, state.serverCursor);

        if (snapshotMark !== undefined) {
            dropAcknowledgedLayers(state, snapshotMark);
        }

        settleOwedValue(state, owed);
        refoldSubscription(state, payload);

        // When cross-tab sync is active and we're the WS leader, broadcast
        // the new value to follower tabs so they stay in sync without their
        // own WS connections. Deliberately does NOT carry `lastMutationId` —
        // a follower gets the watermark only via the `settled` broadcast,
        // which is clientId-scoped (plan 266 S3); relaying a `data` frame's
        // watermark here would reintroduce the same cross-client leak S3 fixed.
        this.relayToFollowers(state, payload);

        this.settleAwaitedAnswer(state, true);
        reportAnswer();
    }

    /** The leader hands its follower tabs `value` as the confirmed result of `state`, with the cursor and claims it was read under. */
    private relayToFollowers(state: SubscriptionState, value: unknown): void {
        if (this.tabCoordinator?.isLeader()) {
            this.tabCoordinator.broadcastSubscriptionData(
                SubscriptionRegistry.keyOf(state),
                value,
                state.serverCursor,
                state.serverEpoch,
                this.identityFingerprint(),
                state.serverClaims,
            );
        }
    }

    private followerClaims(key: string, retry: () => void, frameClaims?: string): null | string | undefined {
        // No credential, nothing to differ from: an anonymous tab and its leader read under the same (no) claims.
        if (this.identityFingerprint() === null && !this.identityUnresolved()) {
            // eslint-disable-next-line unicorn/no-null -- `null` is the follower hook's "no claims of my own"
            return null;
        }

        // Rows with no claims stamp (`frameClaims === ""`): a server that announces fingerprints makes the frame an
        // anomaly, so it is held until the tab knows its own, verified once if it has one, and shown only to a tab the
        // server is known to give none.
        if (frameClaims === "") {
            if (this.ownClaimsValue === undefined || (this.ownClaimsValue !== null && !this.claimsVerifiedAgainst.has(""))) {
                this.claimsVerifiedAgainst.add("");
                this.heldLeaderFrames.set(key, retry);
                this.fetchOwnClaims();
            }

            return this.ownClaimsValue;
        }

        if (this.ownClaimsValue === undefined) {
            this.heldLeaderFrames.set(key, retry);
            this.fetchOwnClaims();
        } else if (frameClaims !== undefined && frameClaims !== this.ownClaimsValue && !this.claimsVerifiedAgainst.has(frameClaims)) {
            // The server may have changed this credential's claims (an org switch, a role change) without the tab's
            // credential changing, so the leader's new fingerprint is not proof of a different tab. Ask once per
            // fingerprint; the frame is held and judged against the answer.
            this.claimsVerifiedAgainst.add(frameClaims);
            this.heldLeaderFrames.set(key, retry);
            this.fetchOwnClaims();

            return undefined;
        }

        return this.ownClaimsValue;
    }

    private isFollowerTab(): boolean {
        return this.tabCoordinator !== undefined && !this.tabCoordinator.isLeader();
    }

    /** Forget this tab's own fingerprint: the credential it described may have changed. */
    private resetOwnClaims(): void {
        this.ownClaimsValue = undefined;
        this.ownClaimsFetch = undefined;
        this.claimsVerifiedAgainst.clear();
        this.stopOwnClaimsRetry();
        this.suspendFollowerValues();

        // Frames held for the discarded answer would otherwise wait for the next one.
        if (this.heldLeaderFrames.size > 0) {
            queueMicrotask(() => {
                this.fetchOwnClaims();
            });
        }
    }

    /**
     * A follower's claims-stamped values were read under claims this tab may no longer hold. They are taken off the
     * views and the caches until the tab knows its own fingerprint again; {@link applyOwnClaims} puts back those that
     * were read under the claims it finds, so a plain token refresh does not leave the tab blank.
     */
    private suspendFollowerValues(): void {
        if (!this.isFollowerTab()) {
            return;
        }

        for (const state of this.subscriptions.all()) {
            if (state.serverClaims !== undefined && state.serverBase !== undefined) {
                this.suspendedFollowerValues.set(state, {
                    base: state.serverBase,
                    claims: state.serverClaims,
                    cursor: state.serverCursor,
                    epoch: state.serverEpoch,
                });
            }

            if (state.serverClaims !== undefined) {
                withdrawBase(state);
                state.serverClaims = undefined;
                refoldSubscription(state, undefined);
                this.mirrorBase(state);
            }
        }
    }

    /** Take `claims` as this tab's own: drop what a leader committed under others, from memory and the restored cache, and run the held frames. */
    private applyOwnClaims(claims: string): void {
        if (claims !== this.ownClaimsValue) {
            this.claimsVerifiedAgainst.clear();
        }

        this.ownClaimsValue = claims;
        this.ownClaimsFailures = 0;

        for (const [state, suspended] of this.suspendedFollowerValues) {
            if (suspended.claims === claims && state.serverBase === undefined) {
                state.serverBase = suspended.base;
                state.serverCursor = suspended.cursor;
                state.serverEpoch = suspended.epoch;
                state.serverClaims = claims;
                refoldSubscription(state, suspended.base);
                this.mirrorBase(state);
            }
        }

        this.suspendedFollowerValues.clear();

        for (const state of this.subscriptions.all()) {
            if (state.serverClaims !== undefined && state.serverClaims !== claims) {
                withdrawBase(state);
                state.serverClaims = undefined;
                refoldSubscription(state, undefined);
                this.mirrorBase(state);
            }
        }

        this.dropClaimedEntries(claims);

        this.releaseHeldFrames();
    }

    private releaseHeldFrames(): void {
        const held = [...this.heldLeaderFrames.values()];

        this.heldLeaderFrames.clear();

        for (const apply of held) {
            apply();
        }
    }

    /** Remove what was read under claims other than `claims` from every cache a subscription could be seeded from. */
    private dropClaimedEntries(claims: string): void {
        // A seed handed to a subscription is handed back to the hydrated cache when it unsubscribes, so both go, with
        // the durable copy (removed in order behind any write already in flight) and any write still waiting.
        for (const cache of [this.hydratedQueryCache, this.cacheSeededQueries]) {
            for (const [key, entry] of cache) {
                if (entry.claims !== undefined && entry.claims !== claims) {
                    cache.delete(key);
                    this.pendingCacheWrites.delete(key);

                    const { queryCache } = this;

                    if (queryCache) {
                        this.queryCacheChain = this.queryCacheChain.then(async () => queryCache.remove(key)).catch(() => undefined);
                    }
                }
            }
        }
    }

    private fetchOwnClaims(): void {
        const { authToken, fetchImpl } = this;

        if (fetchImpl === undefined || this.ownClaimsFetch !== undefined) {
            return;
        }

        const fetching: Promise<unknown> = sendControl(
            fetchImpl,
            joinUrl(this.url, CLAIMS_FINGERPRINT_PATH),
            "{}",
            authToken === null || !this.authTokenOnUpgrade
                ? { "content-type": "application/json" }
                : { authorization: `Bearer ${authToken}`, "content-type": "application/json" },
        )
            .then(({ status, text }) => {
                const { claims } = JSON.parse(text) as { claims?: string };

                // A credential change since the request began makes the answer about another credential.
                if (this.ownClaimsFetch !== fetching) {
                    return undefined;
                }

                if (typeof claims === "string") {
                    this.applyOwnClaims(claims);
                } else if (status === 200) {
                    // An answer with no fingerprint: the server announces none, so frames without a stamp are its norm.
                    // eslint-disable-next-line unicorn/no-null -- `null` is "known to have no claims"
                    this.ownClaimsValue = null;
                    this.releaseHeldFrames();
                } else {
                    // A refusal the worker answered as a JSON error envelope is as unanswered as a request that never landed.
                    this.scheduleOwnClaimsRetry();
                }

                return undefined;
            })
            // Unanswered, the tab stays without claims and shows nothing claims-stamped; held frames ask again.
            .catch(() => {
                if (this.ownClaimsFetch === fetching) {
                    this.scheduleOwnClaimsRetry();
                }
            })
            .finally(() => {
                if (this.ownClaimsFetch === fetching) {
                    this.ownClaimsFetch = undefined;
                }
            });

        this.ownClaimsFetch = fetching;
    }

    /** Ask for the tab's claims again, with a growing delay and a bound, for as long as frames wait on the answer. */
    private scheduleOwnClaimsRetry(): void {
        if (this.closed || this.heldLeaderFrames.size === 0 || this.ownClaimsRetryTimer !== undefined || this.ownClaimsFailures >= OWN_CLAIMS_MAX_RETRIES) {
            return;
        }

        const delay = OWN_CLAIMS_RETRY_BASE_MS * 2 ** this.ownClaimsFailures;

        this.ownClaimsFailures += 1;
        this.ownClaimsRetryTimer = setTimeout(() => {
            this.ownClaimsRetryTimer = undefined;
            this.fetchOwnClaims();
        }, delay);
    }

    private stopOwnClaimsRetry(): void {
        clearTimeout(this.ownClaimsRetryTimer);
        this.ownClaimsRetryTimer = undefined;
        this.ownClaimsFailures = 0;
    }

    /** Run `apply` with the claims fingerprint of the socket that delivered the frame, for the values and cursors it commits. */
    private withFrameClaims(shardKey: string | undefined, apply: () => void): void {
        this.frameClaims = this.getConnection(shardKey)?.claims;

        try {
            apply();
        } finally {
            this.frameClaims = undefined;
        }
    }

    /**
     * Handle a `resume` frame (Pillar 1b): the server proved nothing the
     * subscription reads changed since our `sinceSeq`, so the cached value is
     * still current. We keep `lastValue` as-is, mark the sub acked, and advance
     * the cursor (re-persisting so the next reconnect resumes from the newer
     * watermark). No callback fires — the value didn't change, and `subscribe()`
     * already replayed the cached value to every consumer synchronously — unless the
     * subscribers are owed a value (see {@link owesValue}), which no other frame will bring.
     */
    private handleResumeMessage(message: ServerResumeMessage): void {
        const state = this.subscriptions.getById(message.id);

        if (!state) {
            return;
        }

        // The cached value is current as of the cursor it resumed from, so a run cut off before it is void.
        state.pendingDeltaRun = undefined;

        // Read before `awaitingSnapshot` is cleared.
        const owed = owesValue(state);
        const reportAnswer = beginAnswer(state, true);

        // A reconnect after a discarded run resumes from the cursor before it, which proves the base current.
        state.awaitingSnapshot = false;
        state.baseIncomplete = false;
        // A resume is only answered when the shard found these claims to be the ones the cursor was read under.
        state.serverClaims = this.frameClaims;
        // The server proved the value it holds current without sending it: no value callback fires, but the answer is in.
        state.confirmed = true;
        this.ackAndAdvanceCursor(state, message.cursor, message.epoch);
        // The value the cursor resumed from (a hydrated one) is confirmed now, and no data frame is coming to say so.
        // Only a value: a resume that proves nothing current must not read as a withdrawal.
        if (state.serverBase !== undefined && this.mirrorBase(state) && owed) {
            redeliverHeldValue(state);
        }

        notifyProvenance(state);

        // Relayed as a value, because a follower is answered only by one: its held writes are judged against the
        // value this resume just proved current. The base, never `lastValue`, which carries this tab's optimistic layers.
        if (state.serverBase !== undefined) {
            this.relayToFollowers(state, state.serverBase);
        }

        this.settleAwaitedAnswer(state, true);
        reportAnswer();
    }

    /**
     * Handle a `settled` frame: a write touched one of this subscription's read
     * tables but produced a byte-identical result, so the server suppressed the
     * data frame. Like {@link handleResumeMessage} the value didn't change — we
     * advance the resume position and re-persist — but we ALSO surface the echoed
     * custom-mutator watermark via `onCheckpoint` so a `@lunora/db` list
     * collection drops the optimistic overlay for the confirmed write (otherwise
     * its checkpoint gate, fed only by data frames, would hang forever). Sent
     * only to custom-mutator clients; plain `useQuery` subscribers leave
     * `onCheckpoint` unset and this is a near no-op.
     */
    private handleSettledMessage(message: ServerSettledMessage): void {
        const state = this.subscriptions.getById(message.id);

        if (!state) {
            return;
        }

        // A held run's rows, or a snapshot still on its way, mean this base is missing rows the server
        // has already confirmed. The settled cursor and watermark would resume after those rows and
        // confirm a write whose rows are absent, so they wait for the snapshot, which carries both.
        const runHeld = state.pendingDeltaRun !== undefined;

        if (runHeld) {
            state.pendingDeltaRun = undefined;
            this.resnapshotDiscardedRun(state);
        }

        if (runHeld || state.baseIncomplete === true) {
            return;
        }

        const owed = settledOwesValue(state);
        const missed = missedValue(state);
        // `missed`: "unchanged" from the server, but this base lacks the value it counts as delivered.
        const reportAnswer = beginAnswer(state, !missed);

        this.ackAndAdvanceCursor(state, missed ? undefined : message.cursor, missed ? undefined : message.epoch);

        if (owed) {
            redeliverHeldValue(state);
        }

        if (message.lastMutationId !== undefined) {
            // `Math.max`, like the `data`-frame and cross-tab `settled` siblings.
            // The server's watermark is monotonic in normal operation, but it
            // restarts from a lower value whenever the `__client_watermark` row
            // is reset (a recycled DO, a PITR restore, the shard's own watermark
            // recovery path) — a bare assignment would then walk this gate
            // BACKWARDS and re-open an overlay a later frame already confirmed.
            advanceWatermark(state, message.lastMutationId);
        }

        // Fan out to every registered subscriber (shared state — see
        // SubscriptionState.checkpointCallbacks). A snapshot isn't needed: a
        // checkpoint callback never (un)subscribes to this same state mid-flush.
        fanCheckpoints(state);

        // Cross-tab: propagate the checkpoint advance to follower tabs too, or a
        // `setQuery`/per-call optimistic overlay this byte-identical write just
        // confirmed would stay masked on a follower until the next VISIBLE data
        // frame (see `onFollowerSubscriptionSettled` in `tab-leadership.ts`).
        if (this.tabCoordinator?.isLeader()) {
            const key = SubscriptionRegistry.keyOf(state);

            this.tabCoordinator.broadcastSubscriptionSettled(
                key,
                state.serverCursor,
                state.serverEpoch,
                state.lastMutationId,
                this.clientId,
                this.identityFingerprint(),
                state.serverClaims,
            );
        }

        reportAnswer();
    }

    /**
     * Mark `state` acked and, when the frame carries a newer cursor/epoch than
     * the cached position, advance the resume watermark and re-persist. Shared by
     * the `ack`, `resume` and `settled` frame handlers — each acknowledges the
     * subscription ("nothing the client must re-render changed, but the resume
     * position may have moved"; an `ack` carries no position at all). The sync
     * status is only recomputed when this is the acknowledgement that changes it.
     */
    private ackAndAdvanceCursor(state: SubscriptionState, cursor: number | undefined, epoch: string | undefined): void {
        this.frameRetries.cancel(state.id);

        /* eslint-disable no-param-reassign -- advance the shared subscription state in place (same pattern as the optimistic-update path above) */
        const newlyAcked = state.ack !== "acked";

        setSubscriptionAck(state, "acked");

        if (newlyAcked) {
            this.emitSyncStatus();
        }

        if ((cursor !== undefined && cursor !== state.serverCursor) || (epoch !== undefined && epoch !== state.serverEpoch)) {
            if (cursor !== undefined) {
                state.serverCursor = cursor;
            }

            if (epoch !== undefined) {
                state.serverEpoch = epoch;
            }

            this.persistQueryValue(state);

            // A `resume`/`settled` frame advances the cursor without a value change
            // — but a write whose result was byte-identical for this query still
            // committed at/under this cursor, so its optimistic layer is now
            // confirmed. Sweep confirmed layers here too (not just on `data`
            // frames), or a no-visible-change write would leave its overlay stuck.
            if (dropConfirmedLayers(state, state.serverCursor)) {
                refoldSubscription(state, state.serverBase);
            }
        }
        /* eslint-enable no-param-reassign */
    }

    /**
     * Record the socket's connection id from its `identity` frame, then re-issue every live grant
     * this shard holds: a new socket starts with none.
     */
    private adoptSocketConnectionId(message: ServerIdentityMessage, shardKey: string | undefined): void {
        const conn = this.getConnection(shardKey);

        if (conn === undefined || typeof message.connectionId !== "string") {
            return;
        }

        // A re-sent `connect` (a context update) is answered with the same socket's identity again, which
        // does not move the server's deadline: re-arming on it would push the re-auth out past that deadline.
        const sameSocket = conn.connectionId === message.connectionId;

        conn.connectionId = message.connectionId;
        conn.claims = message.claims;
        conn.whisperAck = message.whisperAck === true;

        if (!sameSocket || (conn.revalidateTimer === undefined && conn.reauthPending !== true)) {
            this.armSocketRevalidation(conn, message.revalidateMs);
        }

        for (const subscriptionId of this.liveSocketGrants.get(connectionKey(shardKey))?.keys() ?? []) {
            this.grantWhenJoined(shardKey, subscriptionId, message.connectionId);
        }
    }

    /**
     * Post the live grant `subscriptionId` for the socket `connectionId`, once the socket has
     * acknowledged the join of the grant's topic. A publish reaches a member only with both in
     * place, so a grant that landed first would drop a publish made before the join took effect.
     * The post is skipped if the grant was released or refused meanwhile, or if the socket changed
     * since `connectionId` was read: the new socket's identity posts its own grants.
     */
    private grantWhenJoined(shardKey: string | undefined, subscriptionId: string, connectionId: string): void {
        const key = connectionKey(shardKey);
        const grant = this.liveSocketGrants.get(key)?.get(subscriptionId);

        if (grant === undefined) {
            return;
        }

        const { stream, topic } = grant;

        const post = (): void => {
            const current = this.liveSocketGrants.get(key)?.get(subscriptionId);

            if (current === undefined || this.getConnection(shardKey)?.connectionId !== connectionId) {
                return;
            }

            this.postLiveControl(`/live/${stream}/control`, shardKey, { action: "subscribe", connectionId, stream, subscriptionId, topic }, (status, reply) => {
                this.refuseLiveGrant(shardKey, subscriptionId, status, connectionId, reply);
            });
        };

        // A shard that does not advertise `whisperAck` never answers the join, so waiting would only
        // delay the grant by the fallback timer. Post it now, as before the ack existed.
        if (this.getConnection(shardKey)?.whisperAck === true) {
            this.whenWhisperJoined(key, topic, post);
        } else {
            post();
        }
    }

    /** Send a `whisper_subscribe` for `topic` on `conn`, and count it as pending until the shard acknowledges it. */
    private sendWhisperJoin(conn: ShardConnection, key: string, topic: string): void {
        const join = this.whisperJoinState(key, topic);

        join.pending += 1;
        join.joined = false;
        join.refusal = undefined;
        sendOn(conn, { topic, type: "whisper_subscribe" });
    }

    /** One `whisper_subscribed` frame arrived: the topic is joined once every join sent for it is acknowledged. */
    private acknowledgeWhisperJoin(key: string, topic: string): void {
        const join = this.whisperJoins.get(key)?.get(topic);

        if (join === undefined) {
            return;
        }

        join.pending = Math.max(0, join.pending - 1);

        if (join.pending > 0) {
            return;
        }

        join.joined = true;

        for (const waiter of join.waiters.splice(0)) {
            clearTimeout(waiter.timer);
            waiter.run();
        }

        this.releaseWhisperJoin(key, topic);
    }

    /**
     * Forget a topic's join state once no handler holds the topic and no join is still unacknowledged.
     * A join still in flight keeps its entry, and {@link acknowledgeWhisperJoin} drops it when the ack
     * lands: dropping it early would let that stale ack count toward a rejoin of the same topic.
     */
    private releaseWhisperJoin(key: string, topic: string): void {
        if (this.whisperHandlers.get(key)?.has(topic) === true) {
            return;
        }

        const byTopic = this.whisperJoins.get(key);
        const join = byTopic?.get(topic);

        if (byTopic === undefined || join === undefined) {
            return;
        }

        // An unsupported join is refused, never acknowledged, so the pending count below can hold the
        // entry for as long as the socket lives: the refusal goes with the last listener regardless.
        join.refusal = undefined;

        if (join.pending > 0) {
            return;
        }

        for (const waiter of join.waiters.splice(0)) {
            clearTimeout(waiter.timer);
        }

        byTopic.delete(topic);

        if (byTopic.size === 0) {
            this.whisperJoins.delete(key);
        }
    }

    /**
     * Run `run` once `topic` is joined on the current socket, or after {@link LIVE_CONTROL_TIMEOUT_MS}.
     * A lost ack must not hold a grant forever, so the timeout runs it anyway: an unacknowledged
     * join is not necessarily a failed one, and a grant for a join that never landed delivers nothing.
     */
    private whenWhisperJoined(key: string, topic: string, run: () => void): void {
        const join = this.whisperJoinState(key, topic);

        if (join.joined) {
            run();

            return;
        }

        const waiter: WhisperWaiter = { run, timer: undefined };

        waiter.timer = setTimeout(() => {
            join.waiters = join.waiters.filter((other) => other !== waiter);

            run();
        }, LIVE_CONTROL_TIMEOUT_MS);

        join.waiters.push(waiter);
    }

    /**
     * Forget the waiters of a socket that is going away, without running them: a grant for the old
     * socket's connection id is never valid, and the next socket's identity posts its own grants.
     * Its refusals go too, or a listener added while offline would hear them and then the next
     * socket's own answer.
     */
    private dropWhisperJoinWaiters(key: string): void {
        for (const join of this.whisperJoins.get(key)?.values() ?? []) {
            join.refusal = undefined;

            for (const waiter of join.waiters.splice(0)) {
                clearTimeout(waiter.timer);
            }
        }
    }

    private whisperJoinState(key: string, topic: string): WhisperJoin {
        let byTopic = this.whisperJoins.get(key);

        if (byTopic === undefined) {
            byTopic = new Map();
            this.whisperJoins.set(key, byTopic);
        }

        let join = byTopic.get(topic);

        if (join === undefined) {
            join = { joined: false, pending: 0, refusal: undefined, waiters: [] };
            byTopic.set(topic, join);
        }

        return join;
    }

    /**
     * Drop a live grant the shard refused for good, and tell its caller. A grant already released
     * by its unsubscribe handle is gone from the map, so a late refusal reports nothing. A refusal
     * for a socket that has since been replaced is ignored too: the new socket posts the grant
     * again and hears its own answer, and releasing now would strip the new socket's membership.
     */
    private refuseLiveGrant(
        shardKey: string | undefined,
        subscriptionId: string,
        status: number,
        connectionId: string,
        reply: { code?: string; message?: string } = {},
    ): void {
        const key = connectionKey(shardKey);
        const grants = this.liveSocketGrants.get(key);
        const grant = grants?.get(subscriptionId);

        if (grants === undefined || grant === undefined || this.getConnection(shardKey)?.connectionId !== connectionId) {
            return;
        }

        grants.delete(subscriptionId);

        if (grants.size === 0) {
            this.liveSocketGrants.delete(key);
        }

        // A refused grant is final, so its join goes too: an idle socket with a no-op membership would otherwise stay open.
        grant.release();

        // Only this refusal says more than its status: it names what to follow the topic with. Any other reply's text stays server-side.
        const retained = reply.code === LIVE_RETENTION_SSE_ONLY_CODE;

        grant.onError?.({
            ...(retained ? { code: LIVE_RETENTION_SSE_ONLY_CODE } : {}),
            ...(retained && reply.message !== undefined ? { message: reply.message } : {}),
            status,
            topic: grant.topic,
        });
    }

    /**
     * POST one live-grant control call, behind every earlier one. The body names the shard when
     * the socket is not the default one, as the SSE control call does. A refusal (a 4xx other
     * than 404 and 401) is handed to `onRefused`. Failures are swallowed: a denied grant must
     * never surface as an unhandled rejection.
     */
    private postLiveControl(
        controlPath: string,
        shardKey: string | undefined,
        body: Record<string, unknown>,
        onRefused?: (status: number, reply: { code?: string; message?: string }) => void,
    ): void {
        const { fetchImpl } = this;

        if (!fetchImpl) {
            return;
        }

        const payload = JSON.stringify(shardKey === undefined ? body : { ...body, shardKey });
        const headers = this.rpcRequestHeaders({}, shardKey);

        this.liveControlChain = this.liveControlChain
            .then(() => sendControl(fetchImpl, joinUrl(this.url, controlPath), payload, headers))
            .then(({ status, text }) => {
                // 404 and 401 are transient: a reconnect registers the grant again.
                if (status >= 400 && status < 500 && status !== 404 && status !== 401) {
                    onRefused?.(status, controlRefusalOf(text));
                }

                return undefined;
            })
            .catch(() => undefined);
    }

    /**
     * Route an inbound live publish to the grants on the originating shard whose stream and topic
     * match. A grant exists only for a subscribed stream and topic, so a frame naming another
     * stream reaches no handler.
     */
    private dispatchLive(message: ServerLiveMessage, shardKey?: string): void {
        const grants = this.liveSocketGrants.get(connectionKey(shardKey));

        if (!grants) {
            return;
        }

        const data = decodeWire(message.data);

        for (const grant of grants.values()) {
            if (grant.stream !== message.stream || grant.topic !== message.topic) {
                continue;
            }

            try {
                grant.onEvent(data);
            } catch {
                /* user callback threw — ignore */
            }
        }
    }

    /**
     * End the live grants the shard revoked, as a final 403 `REVOKED` refusal. Matched by id, stream and
     * topic, so an id the caller has since reused for another topic is left alone. The frame arrives on the
     * socket that holds the grant, so unlike {@link refuseLiveGrant} there is no connection id to compare.
     */
    private dispatchLiveRevoked(message: ServerLiveRevokedMessage, shardKey?: string): void {
        const key = connectionKey(shardKey);
        const grants = this.liveSocketGrants.get(key);

        if (grants === undefined || !Array.isArray(message.subscriptionIds)) {
            return;
        }

        for (const subscriptionId of message.subscriptionIds) {
            // An `onError` that closed the client has already ended every grant: the rest of this frame's callbacks stay silent.
            if (this.closed) {
                return;
            }

            const grant = grants.get(subscriptionId);

            if (grant?.stream !== message.stream || grant.topic !== message.topic) {
                continue;
            }

            grants.delete(subscriptionId);
            // The grant is final, so its join goes too: an idle socket with a no-op membership would otherwise stay open.
            grant.release();

            try {
                grant.onError?.({
                    code: LIVE_REVOKED_CODE,
                    ...(typeof message.reason === "string" ? { message: message.reason } : {}),
                    status: 403,
                    topic: grant.topic,
                });
            } catch {
                /* user callback threw — the other grants in this frame still end */
            }
        }

        // An `onError` that unsubscribed and followed another topic on this shard replaced the (then empty) map: that one stays.
        if (grants.size === 0 && this.liveSocketGrants.get(key) === grants) {
            this.liveSocketGrants.delete(key);
        }
    }

    /** Route an inbound whisper to the topic's handlers on the originating shard. */
    private dispatchWhisper(message: ServerWhisperMessage, shardKey?: string): void {
        const registrations = this.whisperHandlers.get(connectionKey(shardKey))?.get(message.topic);

        if (!registrations) {
            return;
        }

        const data = decodeWire(message.data);

        // Iterates the live set, so a registration removed by an earlier handler is skipped; a handler
        // passed by several subscribe calls runs once per whisper.
        const called = new Set<(data: unknown, from?: string) => void>();

        for (const { handler } of registrations) {
            if (called.has(handler)) {
                continue;
            }

            called.add(handler);

            try {
                handler(data, message.from);
            } catch {
                /* user callback threw — ignore */
            }
        }
    }

    /** Notify every {@link onTokenExpired} listener (best-effort, listener throws swallowed). */
    private notifyTokenExpired(): void {
        this.tokenExpiredListeners.emit();
    }

    /**
     * CLIENT-04: `type: "complete"` today is sent ONLY by `@lunora/do`'s
     * `handleStream` (see `shard-do.ts`), gated to the `stream` envelope type
     * and minting only `stream_*` ids — the `subscribe` path never sends it, so
     * a live SUBSCRIPTION provably never receives `complete` from the current
     * server. But `ServerCompleteMessage` is a generic `id`-keyed frame and
     * `ShardDO` is user-subclassable, so this stays defensive rather than
     * assuming a `sub_*` id can never reach here: unlike the historical
     * `subscriptions.remove(state)`, which dropped the state out of
     * `subscriptions.all()` — the set the reconnect resubscribe loop walks
     * (`ensureSocket`'s `open` handler) — and so froze the query forever across
     * every future reconnect, this fans a cancellation error to any listener
     * and marks the registration un-acked instead. Non-destructive: the state
     * stays in the registry, so the very next reconnect resubscribes it. The
     * two id-spaces don't overlap (`sub_*` vs `stream_*`), so the stream and
     * subscription lookups below are mutually exclusive.
     */
    private handleCompleteMessage(id: string): void {
        const stream = this.streams.get(id);

        if (stream) {
            stream.handle.complete();
            this.forgetStream(id);

            return;
        }

        const state = this.subscriptions.getById(id);

        if (state) {
            setSubscriptionAck(state, "idle");
            this.emitSyncStatus();
            failSubscription(state, { code: "SUBSCRIPTION_CANCELLED", message: "subscription was cancelled by the server" });
            // A joiner subscribes afresh, so the cancellation is not its answer.
            awaitAnswer(state);
        }
    }

    private unpersist(id: string | undefined): void {
        if (id) {
            this.replayAttempts.delete(id);
            this.offlineQueue.discard(id);
        }
    }

    /**
     * What `state` confirms now, for the replica: its server base, or nothing once the base was withdrawn (claims retired).
     * `false` when a listener the replica woke retired the identity or closed the client meanwhile: a caller still holding
     * the frame's payload must drop it, since refolding it would hand the previous identity's value back to the subscribers,
     * or deliver a frame to a client that is closed.
     */
    private mirrorBase(state: SubscriptionState): boolean {
        const epoch = this.retiredIdentities;

        this.replica?.confirmed(SubscriptionRegistry.keyOf(state), state.serverBase);

        return this.retiredIdentities === epoch && !this.closed;
    }

    /**
     * A mirrored subscriber joined (`1`) or left (`-1`). The replica's table follows the opt-ins, not the network callbacks:
     * when the last opt-in leaves it is released so another argument set may mirror, whether other subscribers stay, or
     * none does and the query parks warm (a hook that changed its arguments detaches its network subscription first, so
     * this runs with the state already parked). Its persisted rows stay, and a re-attach inside the window registers again
     * with the value the query holds.
     */
    private countMirror(state: SubscriptionState, mirror: boolean | undefined, change: 1 | -1): void {
        if (mirror) {
            const mirrors = (state.mirrors ?? 0) + change;

            // eslint-disable-next-line no-param-reassign -- the count lives on the shared subscription state, as its other fields do
            state.mirrors = mirrors;

            if (mirrors === 0) {
                this.replica?.release(SubscriptionRegistry.keyOf(state));
            }
        }
    }

    /** Connect the replica storage to this client, refusing a port that lacks `reconcile` now rather than at its first frame. */
    private connectReplica(replica: LocalReplicaOptions, version: string | undefined): LocalReplicaPort {
        const port = replica.storage.connect(
            {
                // A `null` fingerprint is an identity only once nothing can still name a user: the same gate the read cache uses.
                fingerprint: () => this.identityFingerprint(),
                unresolved: () => this.identityUnresolved(),
                isWriter: () => this.tabCoordinator?.isLeader() ?? true,
            },
            { tables: replica.tables, version },
        );

        if (typeof port.reconcile !== "function") {
            throw new TypeError("LunoraClient: the local replica port has no `reconcile`; update the storage package");
        }

        return port;
    }

    private replicaPort(): LocalReplicaPort {
        if (!this.replica) {
            throw new TypeError("no `localReplica` option");
        }

        return this.replica;
    }

    /**
     * `subscribe(..., { mirror: true })`: opt the query into the replica, which refuses it when the option is absent or the
     * function is already mirrored with other arguments. Run before the subscription is created, so a refusal changes nothing.
     * A query already holding a confirmed value hands it over now; a read-cache seed is a saved copy, not a confirmation,
     * so it never reaches the replica (the sealed cache's plaintext would otherwise land there unsealed).
     */
    private mirrorSubscription(mirror: boolean | undefined, key: string, functionRef: FunctionReference, state: SubscriptionState | undefined): void {
        if (mirror) {
            this.replicaPort().register(key, functionRef, state?.confirmed === true ? state.serverBase : undefined);
        }
    }

    /**
     * Stable, non-reversible fingerprint of the current auth identity used to
     * stamp queued offline writes.
     *
     * `null` never matches a bearer-token fingerprint — but it is only an
     * IDENTITY of its own once this client knows no subject is coming. An app
     * with no auth at all, and a client the server has answered "no session"
     * to, both hold a `null` nobody else shares. A client mid-`/get-session`
     * holds a `null` that may be one round trip from `subj:<id>`, which is
     * every cookie app's page load: ask {@link identityUnresolved} before
     * treating it as an identity, or `null === null` matches two different
     * people. The raw token is never stored;
     * a length-prefixed FNV-1a hash is enough to detect an identity *change*
     * without keeping the credential around in the queue map.
     */
    // `null` is the distinct "signed out" identity (separate from `undefined`,
    // which means "not stamped / hydrated"); the two must not be conflated.
    private identityFingerprint(): string | null {
        // The subject `setAuthToken` was given is the identity, so a same-user token refresh keeps the same fingerprint and
        // doesn't discard queued writes. `null` is the signed-out identity, and `undefined` (nothing set yet) reads the same.
        // eslint-disable-next-line unicorn/no-null -- signed-out identity sentinel, distinct from undefined
        return this.authSubject === null || this.authSubject === undefined ? null : `subj:${this.authSubject}`;
    }

    /**
     * Stable token-hash fingerprint of a bearer token (the `<len>:<fnv>:<djb2>`
     * format a token-stamped queued write carries). Extracted so the replay gate
     * can recompute the hash of the current credential and recognise a write
     * stamped under it — even after the fingerprint was relabelled to a subject.
     *
     * Two independent 32-bit passes (FNV-1a + djb2) give a ~64-bit digest, so
     * two distinct equal-length tokens are astronomically unlikely to share a
     * fingerprint. A single 32-bit hash collides ~1-in-4e9 per equal-length
     * pair — enough that, on a shared device, user B could hydrate A's cached
     * reads. Different algorithms (not the same FNV with a different seed, which
     * would be affine-related) keep the two passes genuinely independent.
     * Still synchronous (no crypto) and stable across surrogate pairs.
     */
    // eslint-disable-next-line class-methods-use-this -- pure helper; a method for locality with identityFingerprint, reads no shared state
    private hashToken(token: string): string {
        let fnv = 0x81_1c_9d_c5;
        let djb2 = 5381;

        for (let index = 0; index < token.length; index += 1) {
            // eslint-disable-next-line unicorn/prefer-code-point -- charCode keeps the digest stable across surrogate pairs
            const code = token.charCodeAt(index);

            // eslint-disable-next-line no-bitwise -- FNV-1a XOR step
            fnv ^= code;
            fnv = Math.imul(fnv, 0x01_00_01_93);
            djb2 = Math.imul(djb2, 33) + code;
        }

        // Delimit the two base36 digests so distinct (fnv, djb2) pairs can't
        // encode to the same string via variable-width concatenation.
        // eslint-disable-next-line no-bitwise -- coerce both accumulators to unsigned 32-bit integers
        return `${token.length.toString(36)}:${(fnv >>> 0).toString(36)}:${(djb2 >>> 0).toString(36)}`;
    }

    /**
     * The `credential` field a read-cache write carries: the token hash of the
     * bearer currently held, or nothing at all when signed out (there is no
     * credential to match against, and the `null` identity already covers it).
     */
    private credentialStamp(): { credential?: string } {
        const token = this.authToken;

        return token === null ? {} : { credential: this.hashToken(token) };
    }

    /**
     * Whether a read-cache entry belongs to the identity in effect right now —
     * the ONE gate the hydrated peek, the subscribe-time take and the late seed
     * all share.
     *
     * Three ways to be the same identity, because the label and the credential
     * resolve at different times:
     *
     * 1. The fingerprints are equal — the plain case.
     * 2. The entry is stamped under a token hash and the live identity has since
     * been relabelled to the subject that credential resolved to
     * ({@link isSameCredentialUnderTokenHash}).
     * 3. The entry is stamped under a subject and THIS session has only the raw
     * token so far, but it is byte-for-byte the credential the entry was written
     * under. This is the direction the strict comparison missed entirely, and it
     * is the normal shape of every reload: every adapter calls
     * `setAuthToken(token, subject)` from storage, with the subject it was stored
     * under — which offline is the only copy this client has.
     * Without it the durable read cache never seeded for a bearer-token app.
     *
     * All three want a credential this client actually HOLDS, which is why a
     * **cookie session seeds nothing on an offline cold start** — a documented
     * limitation, not a gap. The cookie is `HttpOnly`: the client can neither
     * read it nor prove it still has it, and offline the `/get-session` that
     * would resolve the subject never answers, so such entries (stamped
     * `subj:<id>`, no credential) have nothing to match. Seeding them on the
     * remembered subject LABEL would hand the rows to whoever opens the browser
     * profile with nothing evidencing they are that subject, and revoking on a
     * later mismatch does not repair it: that check can only run once
     * connectivity returns, which is exactly the state where the offline seed
     * was not needed. Offline-first reads require a bearer token.
     */
    private cachedQueryMatchesIdentity(entry: CachedQuery): boolean {
        // A `null` fingerprint with a session resolve still in flight is not an
        // identity yet — it may be one round trip from `subj:<id>`, which is
        // the window every cookie app spends its page load in. Matching an
        // entry against it there (`null === null`, case 1) seeded the PREVIOUS
        // browser user's rows into this one's first render, synchronously,
        // before any socket frame. Cases 2 and 3 need a credential this client
        // holds, which it does not have here either.
        if (this.identityFingerprint() === null && this.identityUnresolved()) {
            return false;
        }

        // Read under claims this tab has since found are not its own. A follower that does not know its own yet shows
        // none: it is fed by the leader, and the entry could come back after `applyOwnClaims` dropped it.
        if (entry.claims !== undefined && entry.claims !== this.ownClaimsValue && (this.ownClaimsValue !== undefined || this.isFollowerTab())) {
            return false;
        }

        if (entry.identity === this.identityFingerprint()) {
            return true;
        }

        if (this.isSameCredentialUnderTokenHash(entry.identity)) {
            return true;
        }

        return entry.credential !== undefined && entry.credential === this.credentialStamp().credential;
    }

    /**
     * True when `stamped` is a token-hash of the SAME credential still held now,
     * even though the live identity has since been relabelled to a subject. Covers
     * `setAuthToken(token, userId)` where the subject resolved a tick after the
     * token was set: a write persisted (or requeued) under the token hash must
     * still replay — the credential never changed, only its label — instead of
     * being dropped as an identity mismatch. This is the durable counterpart to
     * {@link restampQueuedIdentity}, which only relabels the in-memory live stamp
     * (consumed on the first flush) and never touches `item.identity` or the
     * persisted record, so a reload or a transient-failure requeue would otherwise
     * fall back to the stale token-hash and wrongly reject the same user's write.
     */
    private isSameCredentialUnderTokenHash(stamped: string | null): boolean {
        // Only a token-hash stamp qualifies — never a `subj:` label or the
        // signed-out `null` sentinel (a token can't alias either namespace).
        if (stamped === null || stamped.startsWith("subj:")) {
            return false;
        }

        const token = this.authToken;

        return token === null ? false : this.hashToken(token) === stamped;
    }

    /**
     * Fix what `provisionalStamp` stands for, once: the first identity this
     * client establishes. Only an identity actually established may bind it — a
     * response that names nobody (a 403, a superseded probe) binds nothing, or a
     * real answer after it could not rebind the stamp and would drop the write.
     */
    private bindProvisionalStamp(identity: string | null): void {
        this.provisionalBinding ??= { identity };
    }

    /**
     * Bind the provisional stamp to a bearer identity the app set itself. Bearer only:
     * a cookie answer arrives as `setAuthToken(null, subject)` and binds in
     * `adoptCookieSubject`, which can tell a stale answer from a current one; and
     * `null` names nobody, which only an adopted "no session" answer may bind.
     */
    private bindBearerProvisionalStamp(token: string | null, identity: string | null): void {
        if (token !== null && identity !== null) {
            this.bindProvisionalStamp(identity);
        }
    }

    /**
     * A session change reported before anything bound the provisional stamp —
     * a sign-in or sign-out here, or in another tab — means the cookie the
     * pending writes were composed under is gone. Binding them to the identity
     * that answers next would run one user's write as another's, so the stamp
     * is retired (its writes are rejected) and writes from now on get a new one.
     */
    private retireProvisionalStamp(): void {
        if (this.provisionalBinding !== undefined) {
            return;
        }

        this.retiredProvisionalStamps.add(this.provisionalStamp);
        this.provisionalStamp = `${PROVISIONAL_STAMP_PREFIX}${nextId()}`;
        this.provisionalStampQuestion = this.identityQuestions;
    }

    /**
     * One `/get-session` round trip. `flushOnRelease` is whether releasing the probe re-flushes the writes it
     * was holding. {@link noteIdentityMismatch} turns it off and paces the re-send itself, because a re-flush
     * from here is what made a refused replay ask again at once.
     */
    private async askSession(flushOnRelease: boolean): Promise<User | null> {
        // Asking IS the declaration that this client resolves an identity — see
        // `identityResolutionExpected`. Recorded before the early return so a
        // client that cannot ask is not mistaken for one that never would.
        this.identityResolutionExpected = true;

        if (this.closed || !this.fetchImpl) {
            // No transport to ask over, and none is coming: this is as settled
            // as the answer gets, so the gates must not hold on it forever.
            this.identitySettled = true;
            this.bindProvisionalStamp(this.identityFingerprint());
            this.replica?.reconcile();

            // eslint-disable-next-line unicorn/no-null -- signed-out / unavailable sentinel matches the User | null contract
            return null;
        }

        const headers: Record<string, string> = {};
        // The credential this answer is about. A token that rotates while the
        // request is in flight makes the answer stale — see `adoptResolvedSubject`.
        const requestToken = this.authToken;

        if (this.authToken) {
            headers["authorization"] = `Bearer ${this.authToken}`;
        }

        // Every identity gate holds while this is outstanding — see
        // `sessionProbesInFlight`. Incremented before the await and released in
        // `finally` so a rejection (offline) reopens the gates too: an endpoint
        // that cannot be reached is never going to name anyone.
        this.sessionProbesInFlight += 1;
        this.identityQuestions += 1;
        this.sessionProbeGeneration = this.identityQuestions;

        const requestGeneration = this.sessionProbeGeneration;
        // A probe past its deadline is a probe that got no answer: aborted, and rejected
        // like an unreachable endpoint. Nothing awaits it afterwards, so a late response
        // is never adopted.
        const abort = new AbortController();
        let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
        const deadline = new Promise<never>((_resolve, reject) => {
            deadlineTimer = setTimeout(() => {
                abort.abort();
                reject(new Error(`session probe timed out after ${String(SESSION_PROBE_TIMEOUT_MS)}ms`));
            }, SESSION_PROBE_TIMEOUT_MS);
        });

        try {
            // Deliberately un-caught: a rejection here means the endpoint was
            // unreachable, and nothing about the session is known — including for
            // `adoptResolvedSubject`, which must not run on a non-answer.
            const response = await Promise.race([
                this.fetchImpl(joinUrl(this.url, `${this.authBasePath}${GET_SESSION_PATH}`), {
                    credentials: "include",
                    headers,
                    method: "GET",
                    signal: abort.signal,
                }),
                deadline,
            ]);

            if (!response.ok) {
                // A response, and therefore an answer — see `identitySettled`.
                this.identitySettled = true;

                // 401 is the server saying "no session" — under a cookie
                // session, a sign-out, adopted like a `200 null`. A bearer
                // session ignores a null user inside `adoptResolvedSubject`.
                // Nothing else is a verdict on anyone: a 403 on this route is
                // as likely a WAF or bot challenge as the auth server, and
                // adopting it would wipe the screen and the durable read cache
                // of a user who is still signed in.
                if (response.status === 401) {
                    // eslint-disable-next-line unicorn/no-null -- the resolved "no session" answer
                    this.adoptResolvedSubject(requestToken, null, requestGeneration);
                }

                // eslint-disable-next-line unicorn/no-null -- non-OK (e.g. 401) means signed out
                return null;
            }

            // better-auth returns `{ user, session }` when authenticated and
            // `null` (or an empty body) when not. Narrow defensively.
            const body = (await Promise.race([response.json(), deadline])) as { user?: User } | null;
            // eslint-disable-next-line unicorn/no-null -- explicit signed-out sentinel
            const user = body?.user ?? null;

            // The body parsed into a verdict: either a named user, or the
            // server saying there is no session. Both settle the fingerprint.
            this.identitySettled = true;

            this.adoptResolvedSubject(requestToken, user, requestGeneration);

            return user;
        } finally {
            clearTimeout(deadlineTimer);
            this.releaseSessionProbe(flushOnRelease);
        }
    }

    /**
     * Ask `/get-session` for a client whose only reason to expect a session is
     * the page-wide declaration (`lunoraSessionSync()`). No identity store is
     * attached to ask for it, and a socket that authenticates with a ticket or a
     * token, or none opening at all, never delivers the cookie identity, so
     * without this its early writes were held and its read cache refused for the
     * life of the page. A probe that fails is asked again when the connection is
     * live again (see the constructor), or after a capped backoff for as long as it
     * keeps failing while the connection stays live and no transition is coming.
     */
    private resolveDeclaredSession(): void {
        if (this.closed || this.sessionProbesInFlight > 0) {
            return;
        }

        this.resolvesDeclaredSession = true;
        this.askDeclaredSession().catch(() => undefined);
    }

    /** One declared-session probe, then the retry it may need. */
    private async askDeclaredSession(): Promise<void> {
        await this.getCurrentUser().catch(() => undefined);
        this.retryDeclaredSession();
    }

    /** Re-ask a declared-session probe that got no answer while the connection stayed live, at a capped backoff. */
    private retryDeclaredSession(): void {
        if (this.closed || this.identitySettled || this.declaredSessionRetryTimer !== undefined || !isLiveStatus(this.computeStatus())) {
            return;
        }

        const delay = sessionProbeBackoffMs(this.declaredSessionFailures);

        // Stops growing once the delay is capped, so the exponent stays small.
        if (delay < DECLARED_SESSION_RETRY_MAX_MS) {
            this.declaredSessionFailures += 1;
        }

        this.declaredSessionRetryTimer = setTimeout(() => {
            this.declaredSessionRetryTimer = undefined;

            if (!this.identitySettled) {
                this.resolveDeclaredSession();
            }
        }, delay);
    }

    /**
     * The identity a write stamp stands for. This client's provisional stamp is
     * the identity it settled on first (`undefined` until then); another
     * client's reads as the `null` it replaced, since this one cannot know which
     * session minted it; any other stamp is itself.
     */
    private stampedIdentity(stamp: null | string | undefined): null | string | undefined {
        if (stamp === this.provisionalStamp) {
            // Unbound once the identity has settled (a 403 named nobody, say):
            // the anonymous `null` it replaced, which is how it was judged before.
            // eslint-disable-next-line unicorn/no-null -- the anonymous stamp a provisional one replaces
            return this.provisionalBinding === undefined ? null : this.provisionalBinding.identity;
        }

        // eslint-disable-next-line unicorn/no-null -- the anonymous stamp a provisional one replaces
        return stamp?.startsWith(PROVISIONAL_STAMP_PREFIX) === true ? null : stamp;
    }

    /**
     * Release one {@link sessionProbesInFlight} hold and re-flush the writes
     * that hold alone was holding.
     *
     * A resolve that names a user re-flushes through {@link setAuthToken} (the
     * identity changed). One that does not — signed out, or unreachable —
     * changes no identity and so fires no listener, and a write held only
     * because {@link identityUnresolved} said so would sit queued until the
     * next reconnect. Same connected-only gate as `setAuthToken`'s, so this
     * stays a re-flush of a live connection rather than a reason to replay an
     * offline queue.
     *
     * Only for a `null` fingerprint, which is the hold this probe owns:
     * {@link replayIdentityVerdict}'s unresolved-identity hold tests
     * `current === null`.
     *
     * Re-flushing it from here instead was an unbounded loop, not a slow
     * backoff: `drainOfflineQueue` answers a subject-awaiting hold by probing
     * `getCurrentUser()` itself, whose release re-flushed, which drained, which
     * probed again — hundreds of round trips without a millisecond passing,
     * until the heap gave out. Narrowing to the `null` fingerprint makes the
     * cycle unreachable rather than merely rare: the branch that starts a probe
     * cannot be entered by a flush this guard lets through.
     *
     * That holds for a probe a flush started. A probe a replay's `IDENTITY_MISMATCH`
     * started reaches it from the other side: the re-flush sent the same refused
     * write, which started the probe again, with nothing between them but the
     * network. That probe passes `flush: false` and is paced by
     * {@link noteIdentityMismatch}.
     */
    private releaseSessionProbe(flush: boolean): void {
        this.sessionProbesInFlight -= 1;
        // The answer (or the lack of one) may have settled who this client is, signed out included: a wait on the replica ends.
        this.replica?.reconcile();

        if (!flush || this.identityUnresolved() || this.identityFingerprint() !== null) {
            return;
        }

        if (!this.closed && this.offlineQueue.size > 0 && isLiveStatus(this.computeStatus())) {
            this.flushAllOfflineQueues();
        }
    }

    /**
     * Whether this client's `null` identity fingerprint is still provisional —
     * a {@link getCurrentUser} resolve is in flight and may be about to name a
     * subject. The one question every identity gate asks before it is willing
     * to treat `null` as an identity rather than as an absence of one.
     */
    private identityUnresolved(): boolean {
        if (this.sessionProbesInFlight > 0) {
            return true;
        }

        if (!this.identityResolutionExpected && !this.identitySettled && sessionSourceDeclared()) {
            this.resolveDeclaredSession();
        }

        // Outside the request itself the question is settlement, not traffic: a
        // client that resolves an identity but has not been ANSWERED yet holds
        // a `null` that may still become `subj:<id>` — before its first probe
        // starts, and after one failed to answer. A client that resolves no
        // identity at all never enters this branch, so its `null` stays the
        // stable, unshared identity it has always been.
        // `lunoraSessionSync()` declares the same thing page-wide, for an app that
        // reads its session through better-auth and never attaches the store.
        return (this.identityResolutionExpected || sessionSourceDeclared()) && !this.identitySettled;
    }

    /**
     * Key the offline-queue identity on the resolved user id rather than the
     * token bytes, so the NEXT token refresh keeps the same identity.
     *
     * Under a bearer token only a resolved user labels anything. A 401 or an
     * empty session resolves `null` for reasons that say nothing about who holds
     * the token, so the established label is left alone rather than cleared
     * (which would look like an identity change and drop the queue). A token
     * that rotated mid-flight belongs to a session this answer predates and is
     * ignored for the same reason.
     *
     * Under a cookie session (no token) the answer is the identity, `null`
     * included: nothing on the client changes when the user signs out, so "the
     * server found no session" is the only sign-out this client will ever see.
     * See {@link adoptCookieSubject}.
     *
     * A superseded probe is ignored too, and the token check cannot see it: on a
     * cookie app both `requestToken`s are `null`, so a slow answer from an OLDER
     * probe passed that check and overwrote the subject a newer one had already
     * established. `requestGeneration` is the question's id — it must still be
     * the current one at the moment of the write.
     */
    private adoptResolvedSubject(requestToken: string | null, user: User | null, requestGeneration: number): void {
        if (this.closed || this.authToken !== requestToken || requestGeneration !== this.sessionProbeGeneration) {
            return;
        }

        if (requestToken === null) {
            // eslint-disable-next-line unicorn/no-null -- `null` is the resolved "no session" subject
            this.adoptCookieSubject(user?.id ?? null, requestGeneration);

            return;
        }

        if (user !== null) {
            this.setAuthToken(requestToken, user.id);
        }
    }

    /**
     * Adopt the user a cookie session resolved to — `null` for nobody — as this
     * client's identity, from either source the server answers through: a
     * `/get-session` probe, or a socket's `identity` frame.
     *
     * Three states, told apart by `authSubject`: `undefined` is not known yet
     * (every page load until the first answer), `null` is known to be nobody,
     * and a string is that user. {@link setAuthToken} retires the previous
     * session on every change between two KNOWN states — `A → nobody`,
     * `nobody → B`, `A → B` — and on none out of `undefined`, so the first
     * answer after a page load never evicts what the page is already showing
     * for the session it was loaded under.
     *
     * `question` orders the answers: one older than the answer in force
     * describes an older cookie and is dropped. Returns whether it was adopted.
     */
    private adoptCookieSubject(subject: null | string, question: number): boolean {
        if (this.closed || this.authToken !== null || question < this.identityAnsweredAt) {
            return false;
        }

        const firstAnswer = this.provisionalBinding === undefined;

        this.identityAnsweredAt = question;
        this.identitySettled = true;
        // The answer's own fingerprint, bound before `setAuthToken` flushes — unless the
        // question predates the stamp: then it describes the session a change retired.
        if (question > this.provisionalStampQuestion) {
            // eslint-disable-next-line unicorn/no-null -- `null` is the fingerprint of nobody
            this.bindProvisionalStamp(subject === null ? null : `subj:${subject}`);
        }
        // eslint-disable-next-line unicorn/no-null -- a cookie session holds no token
        this.setAuthToken(null, subject);

        // Writes held for the first answer are replayable now. An answer of
        // nobody changes no identity, so `setAuthToken` did not re-flush them, and
        // a socket's `identity` frame is not a probe `releaseSessionProbe` would.
        if (firstAnswer && subject === null && this.offlineQueue.size > 0 && isLiveStatus(this.computeStatus())) {
            this.flushAllOfflineQueues();
        }

        return true;
    }

    /**
     * Frame an already-encoded whisper body onto the topic's shard socket. Returns `false`
     * when the socket is not open, so the caller can hold the body and send it later.
     */
    private sendEncodedWhisper(topic: string, encoded: unknown, options: { shardKey?: string }): boolean {
        this.ensureSocket(options.shardKey);

        const conn = this.getConnection(options.shardKey);
        const sent = conn !== undefined && sendOn(conn, { data: encoded, topic, type: "whisper" });

        // A send-only whisper may be all that opened this shard: let it idle out.
        this.releaseIdleShard(options.shardKey);

        return sent;
    }

    /**
     * Whether room sends on `shardKey` may go straight to its socket: the socket is open,
     * the server has confirmed its identity, and its room rejoins are on the wire.
     */
    private roomSendsAdmitted(shardKey: string | undefined): boolean {
        const conn = this.getConnection(shardKey);

        // A retired socket belongs to a session that was replaced: nothing is admitted on it.
        return conn?.wsState === "open" && conn.retired !== true && conn.identityConfirmed === true && conn.roomsRejoined === true;
    }

    /** Flush the held room sends on `shardKey`, once that socket is admitted. */
    private releaseRoomSends(shardKey: string | undefined): void {
        if (!this.roomSendsAdmitted(shardKey)) {
            return;
        }

        for (const flush of this.roomFlushes.get(connectionKey(shardKey)) ?? []) {
            flush();
        }
    }

    /** The server answered this socket's identity: record it, and release the sends that waited on it. */
    private confirmShardIdentity(shardKey: string | undefined): void {
        const conn = this.getConnection(shardKey);

        if (conn !== undefined) {
            conn.identityConfirmed = true;

            // Only an admitted socket proves the channel works. An upgrade the server then refuses at
            // its connect frame opens and closes, and must not reset the failed-open run that polling needs.
            // Stopping polling reports status, so it runs after the identity is recorded.
            conn.polling.noteOpen();
        }

        this.releaseRoomSends(shardKey);
    }

    /**
     * A cookie socket's `identity` frame: the user the shard authenticated this
     * socket as, sent in reply to every `connect`.
     *
     * Adopted like a probe's answer when it is the newest one
     * ({@link adoptCookieSubject}). An OLDER one that disagrees with the
     * identity in force means this socket was upgraded on a cookie that has
     * since changed hands, and is still delivering that user's rows: the
     * session it belongs to is retired, which replaces the socket.
     *
     * Ignored for a socket that authenticated with a ticket or an auth token rather
     * than the cookie (see `ShardConnection.identityQuestion`) — its answer is about
     * that credential, not about the cookie session this client's identity tracks.
     */
    private handleIdentityFrame(message: ServerIdentityMessage, shardKey: string | undefined): void {
        const question = this.getConnection(shardKey)?.identityQuestion;
        const { subject } = message;

        if (question === undefined || (subject !== null && typeof subject !== "string") || this.adoptCookieSubject(subject, question)) {
            return;
        }

        // eslint-disable-next-line unicorn/no-null -- `null` is the fingerprint of nobody
        if (!this.closed && this.authToken === null && (subject === null ? null : `subj:${subject}`) !== this.identityFingerprint()) {
            this.evictPreviousIdentitySession();
        }
    }

    /**
     * The subject half of {@link setAuthToken}: the subject the token belongs to.
     */
    private applySubject(subject: string | null): void {
        this.authSubject = subject;
    }

    /**
     * A cookie session the server has answered "nobody" for — see
     * {@link adoptCookieSubject}. Distinct from a subject not known YET
     * (`undefined`).
     */
    private isKnownNobody(): boolean {
        return this.authSubject === null && this.authToken === null;
    }

    /**
     * The identity a queued write is stamped with. The live `queuedIdentities`
     * map is the source of truth for this session; a hydrated write whose id
     * isn't in it falls back to the stamp persisted with the record. `Map.get`
     * returns `undefined` for unstamped/hydrated ids and `item.identity` is
     * `undefined` for legacy records (persisted before stamps were durable),
     * while a persisted `null` (queued while signed out) is a real value that
     * must not collapse into `undefined` — hence `=== undefined`, not `??`.
     */
    private stampOf(item: QueuedMutation): null | string | undefined {
        const liveStamp = item.id === undefined ? undefined : this.queuedIdentities.get(item.id);

        return liveStamp === undefined ? item.identity : liveStamp;
    }

    /**
     * Warn when a token refused for a queued write is replaced with no subject
     * keyed: the likely refresh reads as a user switch, so the writes it was
     * meant to rescue were just rejected `OFFLINE_IDENTITY_CHANGED`. Dropping is
     * the safe default — a refresh and an account switch look the same without
     * a subject — so this only says how to keep them.
     */
    private warnRefreshWithoutSubject(previousToken: null | string, token: null | string): void {
        if (previousToken === null || token === null || this.authSubject !== undefined || this.authRefusalNotifiedFor !== this.hashToken(previousToken)) {
            return;
        }

        // eslint-disable-next-line no-console -- the only signal that a refresh just discarded the writes it was meant to rescue
        console.warn(
            "[lunora] setAuthToken replaced a token that was just refused for a queued write, with no subject: without one a refresh reads as a user switch, " +
                "so the held writes were discarded (OFFLINE_IDENTITY_CHANGED). Pass the user id, e.g. setAuthToken(token, user.id), to keep them across a refresh.",
        );
    }

    /**
     * Reject the in-memory offline writes that can no longer replay under the
     * identity now signed in, dropping their durable records so a later
     * `hydrate` can't resurrect another user's writes.
     *
     * Per item, not wholesale: this runs on a plain sign-in too (`null` → a
     * signed-in identity is a credential change like any other), where the
     * queue is the *signing-in user's own* restored writes. Every stamp goes
     * through {@link replayIdentityVerdict}, the one comparison, and only
     * `"mismatch"` is terminal — `"match"` and `"unknown"` stay queued.
     *
     * The durable read cache is cleared only when there WAS a previous identity
     * to protect. Wiping it on a sign-in from signed-out would destroy the
     * offline-first cache on every cold boot, and buys nothing: cache entries
     * are identity-stamped and gated at every read.
     */
    private rejectQueuedForIdentityChange(previousIdentity: string | null): void {
        const drained = this.offlineQueue.drain();
        const held: QueuedMutation[] = [];

        for (const item of drained) {
            if (this.identityVerdict(this.stampOf(item)) !== "mismatch") {
                held.push(item);

                continue;
            }

            this.queuedIdentities.delete(item.id ?? "");
            this.unpersist(item.id);

            const error = new Error("offline mutation discarded: auth identity changed before replay");

            (error as Error & { code?: string }).code = "OFFLINE_IDENTITY_CHANGED";
            item.reject(error);
            this.emitItemSettled(item, "rejected", error);
        }

        this.offlineQueue.requeue(held);

        if (previousIdentity !== null) {
            this.clearQueryCacheForIdentityChange();
        }
    }

    /**
     * Move the identity stamp of every open shard socket from `from` to `to` —
     * the sibling of {@link restampQueuedIdentity} for the read cache. A socket
     * pins the identity it was upgraded under (see `ShardConnection.identity`)
     * and {@link persistQueryValue} stamps cached reads with it, deliberately,
     * so a still-open previous-user socket can't file frames under the new
     * user's stamp. A same-credential relabel is the one case where that pin is
     * stale rather than protective: without this, every read cached for the rest
     * of the session is filed under a fingerprint the next session's identity
     * gate rejects, and the durable read cache silently yields nothing.
     */
    private restampConnectionIdentity(from: string | null, to: string | null): void {
        for (const conn of this.connections.values()) {
            if (conn.identity === from) {
                conn.identity = to;
            }
        }
    }

    /* eslint-disable no-secrets/no-secrets -- the back-ticked method name in the prose below, not a credential */

    /**
     * Migrate every identity stamp from `from` to `to` — used when the auth
     * identity label changes but the underlying credential (token) does NOT, e.g.
     * the user id resolves a tick after the token was set. The in-memory
     * `queuedIdentities` map is the flush-time source of truth, so re-stamping it
     * keeps the in-flight writes replayable under the new (more stable) identity
     * instead of the flush guard discarding them as a mismatch.
     *
     * That map alone was not enough: it is consumed and DELETED on the first
     * flush attempt (`replayIdentityVerdict`), while the queue entry and its
     * persisted record keep the original stamp. So a reload, or a requeue after a
     * transient failure, fell back to the old token hash — and once the token had
     * been refreshed, `isSameCredentialUnderTokenHash` no longer recognised it
     * and the write was rejected `OFFLINE_IDENTITY_CHANGED` for the very user
     * `setAuthToken`'s sticky-`subject` contract promises to protect. The queue's
     * own re-stamp covers both the entry and its durable record.
     */
    /* eslint-enable no-secrets/no-secrets */
    private restampQueuedIdentity(from: string | null, to: string | null): void {
        for (const [id, stamp] of this.queuedIdentities) {
            if (stamp === from) {
                this.queuedIdentities.set(id, to);
            }
        }

        // The binding is a stamp too: left on the token hash, the next refresh
        // would reject the provisional writes the relabel just kept.
        if (this.provisionalBinding?.identity === from) {
            this.provisionalBinding = { identity: to };
        }

        this.offlineQueue.restampIdentity(from, to);
    }

    /**
     * Migrate the {@link clientWatermarks} bucket map nested under identity
     * `from` to identity `to` — the sibling of {@link restampQueuedIdentity},
     * for the same same-credential-subject-resolves case. Without this, a
     * bucket's watermark cached under the token-hash fingerprint would look
     * unset once the fingerprint relabels to `subj:…`, so the next push
     * re-derives `1` against a server watermark the DO already advanced — the
     * OUT_OF_ORDER wedge this cache-keying scheme exists to fix, reintroduced
     * by the fix itself. `to` may already hold a bucket map (switching back to
     * an identity that has its own cached watermarks); merge into it rather
     * than clobbering it, with `from`'s entries winning on a colliding bucket —
     * the same overwrite a plain `Map.set` would have done before this was a
     * nested map.
     */
    private restampWatermarks(from: string | null, to: string | null): void {
        const fromKey = from ?? "";
        const fromWatermarks = this.clientWatermarks.get(fromKey);

        if (fromWatermarks === undefined) {
            return;
        }

        this.clientWatermarks.delete(fromKey);

        const toKey = to ?? "";
        const toWatermarks = this.clientWatermarks.get(toKey);

        if (toWatermarks === undefined) {
            this.clientWatermarks.set(toKey, fromWatermarks);
        } else {
            for (const [bucket, watermark] of fromWatermarks) {
                toWatermarks.set(bucket, watermark);
            }
        }
    }

    /**
     * Drop the durable read cache on an identity change so a cached value stamped
     * under the previous identity can never hydrate into a new session. Clears
     * the in-flight write batch and the not-yet-consumed hydrated entries too;
     * the durable `clear()` is best-effort.
     */
    private clearQueryCacheForIdentityChange(): void {
        // Values ALREADY handed to a live subscription are part of that cache;
        // take them back first so the clear below covers them too.
        this.revokeCacheSeededValues();

        if (this.cacheFlushTimer !== undefined) {
            clearTimeout(this.cacheFlushTimer);
            this.cacheFlushTimer = undefined;
        }

        this.pendingCacheWrites.clear();
        this.hydratedQueryCache.clear();
        this.queryCacheEpoch += 1;

        const { queryCache } = this;

        if (queryCache) {
            this.queryCacheChain = this.queryCacheChain.then(async () => queryCache.clear()).catch(() => undefined);
        }
    }

    /**
     * Drop every pending optimistic layer, for a session that is changing hands.
     *
     * {@link evictPreviousIdentitySession} blanks each server base, but the
     * re-fold runs the base back through the layers, and a layer is the
     * outgoing user's predicted rows: a `setQuery` constant ignores the blank
     * base entirely, so the incoming user was shown the previous one's pending
     * message. The writes themselves are not settled here — a queued one is
     * judged by the replay gate and an in-flight one settles on its own — and
     * a later `confirm`/`rollback` on a dropped layer finds nothing to remove
     * and re-folds from the base the new identity was served.
     *
     * Only where the user changes. A claims change ({@link retireChangedClaims})
     * and a stale cookie socket retired by its `identity` frame keep the
     * identity in force, and the pending writes are that user's own.
     */
    private discardOptimisticLayers(): void {
        this.identityRetirements += 1;

        for (const state of this.subscriptions.all()) {
            state.optimisticLayers = [];
            state.retirements = (state.retirements ?? 0) + 1;
        }
    }

    /**
     * Retire everything the PREVIOUS identity left live on a genuine identity
     * change: the sockets it is authenticated on, and the rows they delivered.
     *
     * A WebSocket credential is pinned in its upgrade URL and cannot be rotated
     * in place, so `setAuthToken` alone left the previous user's socket open and
     * delivering — the consequence `ShardConnection.identity`'s docblock already
     * described, with "nothing" as the thing that closes it on a client without
     * `crossTabSync`. And each `SubscriptionState` keeps the last value that
     * socket delivered, which `subscribe()` replays synchronously to every new
     * subscriber, so the incoming user's first render was the outgoing user's
     * rows even after the socket did go.
     *
     * Both halves are needed: closing the socket without clearing the values
     * leaves them on screen until a frame replaces them (which never comes for a
     * query the new user cannot read), and clearing the values without closing
     * the socket lets the next frame put them straight back.
     */
    private evictPreviousIdentitySession(): void {
        this.resetOwnClaims();
        this.resetRoomSends();

        // Cache-seeded values go back to `hydratedQueryCache`, where the identity
        // gate decides whether they are ever shown again, rather than being
        // dropped outright — `revokeCacheSeededValues` also blanks their state.
        this.revokeCacheSeededValues();
        this.reconnectCold();

        // Last: a listener reads the retired state (every value blanked).
        this.retiredIdentities += 1;
        this.replica?.identityRetired();
        this.identityChangeListeners.emit();
    }

    /**
     * Move this tab's cross-tab coordinator onto the channel the new identity
     * derives, after an identity change.
     *
     * The channel name embeds the identity fingerprint (see
     * {@link createTabCoordinator}), so without this the tab keeps
     * leading/following the PREVIOUS identity's group. BroadcastChannel names
     * are immutable, so a stop-old+construct-new is the only way to move
     * channels — but that means the fresh coordinator would otherwise sit
     * through the full claim-then-`leaderTimeout` dance (3s default) before any
     * tab opens a socket again, freezing every live query for that long on
     * EVERY identity change (including a routine JWT refresh for an app that
     * doesn't pass a stable `subject` — the documented reason to pass one). If
     * this tab was already the leader, it's overwhelmingly likely to remain the
     * sole tab on the new channel too, so promote it immediately instead of
     * waiting — `promoteImmediately`'s docblock covers the (self-healing) rare
     * case where another tab does the same at once.
     */
    private restartTabCoordinatorForIdentity(): void {
        if (!this.tabCoordinator) {
            return;
        }

        const wasLeader = this.tabCoordinator.isLeader();

        this.tabCoordinator.stop();
        this.tabCoordinator = this.createTabCoordinator();
        this.tabCoordinator.start();

        if (wasLeader) {
            this.tabCoordinator.promoteImmediately();
        }
    }

    /** Drop every room send held before the socket opened: they were made under the identity that is now going away. */
    private resetRoomSends(): void {
        for (const reset of this.roomIdentityResets) {
            reset();
        }
    }

    /**
     * Blank every live subscription and shape, forget their resume cursors, and
     * reconnect every socket, so each resubscribe is a cold one the server
     * re-seeds for the identity the new socket carries. Used when the socket's
     * credential changes: resuming from a cursor taken under the previous one
     * would splice a diff onto rows that identity was never shown.
     */
    private reconnectCold(): void {
        // A warm query has no consumer to re-seed it, and its value was read under the credential this reconnect retires.
        this.warmQueries.retireAll();

        for (const state of this.subscriptions.all()) {
            withdrawBase(state);
            state.serverEpoch = undefined;
            state.pendingDeltaRun = undefined;
            // The resubscribe rides the next socket, so this one is no longer
            // acknowledged by anything.
            setSubscriptionAck(state, "idle");
            state.valueReceived = false;
            // The value goes with the answer: nothing held is nothing confirmed.
            state.confirmed = false;
            state.cachedAt = undefined;

            refoldSubscription(state, undefined);
        }

        // Shapes are the same rows by another protocol, and were left untouched
        // here: their `rows` map kept the previous user's membership (which
        // every shape callback goes on exposing) and their `serverCursor` /
        // `serverEpoch` kept that user's checkpoint, so the reconnect resumed
        // from it under the NEW identity — asking the server for the diff since
        // a cursor this view was never at, and splicing it onto rows that are
        // not this user's. Cleared, so the resubscribe below is a cold one and
        // the server re-seeds the membership the new identity can actually see.
        for (const shapeState of this.shapeSubscriptions.values()) {
            shapeState.rows.clear();
            shapeState.serverCursor = undefined;
            shapeState.serverCheckpointSig = undefined;
            shapeState.serverEpoch = undefined;
            shapeState.answered = false;
            emitShapeRows(shapeState);
        }

        // Every subscription above just lost its answer; an open socket would otherwise leave listeners counting it.
        this.emitSyncStatus();

        this.bounceShardSockets();
    }

    /**
     * Close every open shard socket so each reconnects carrying the credential
     * in effect now.
     *
     * Non-terminal, unlike {@link close}: the `ShardConnection` records and the
     * subscriptions riding them survive, and the registered `close` handler
     * (`handleDisconnect`) schedules the retry and replays the subscribes. A
     * credential rides the upgrade, so this is how a socket moves to a new
     * identity.
     *
     * `inPlace` is a refreshed bearer for the same user: it is handed to each open
     * shard socket (`SOCKET_REAUTH_PATH`), so a token lifetime no longer costs a
     * reconnect and a full re-seed. A socket the server will not re-authenticate —
     * not yet named by its `identity` frame, held under different claims, or behind a
     * server without the route — is bounced. Route and scheduled sockets carry their
     * bearer on the upgrade, so they are always bounced.
     */
    private bounceShardSockets(inPlace = false): void {
        const { authToken: token, fetchImpl } = this;

        for (const conn of this.connections.values()) {
            const { connectionId } = conn;

            if (inPlace && token !== null && fetchImpl !== undefined && conn.socket !== undefined && connectionId !== undefined && conn.retired !== true) {
                this.reauthenticateShardSocket(conn, connectionId, token);
            } else {
                this.bounceShardSocket(conn);
            }
        }

        // Route and scheduled sockets carry the same identity, so they reconnect too:
        // otherwise a signed-out user keeps receiving on them.
        for (const bounce of this.supplementaryBounces) {
            bounce();
        }
    }

    /**
     * The same user resolved under different claims. The identity fingerprint names the user, not the claims, so the
     * read cache's own gate would accept what was read under the old ones: drop it (hydrated, pending and durable) as
     * well as the views, so nothing read under the old claims is shown or resumed from. Queued offline mutations are
     * kept: they carry no read data, and the server authorizes each under the new claims when it replays.
     */
    private retireChangedClaims(): void {
        // Taken before the eviction, which retires the warm entries: a follower may hold or mirror a query the leader kept only warm.
        const held = this.tabCoordinator?.isLeader() ? this.subscriptions.all().map((state) => SubscriptionRegistry.keyOf(state)) : [];

        this.clearQueryCacheForIdentityChange();
        this.evictPreviousIdentitySession();

        // Follower tabs hold the values the leader relayed under the old claims, and a refused re-subscribe relays only
        // an error. A blank, marked as one, withdraws the value they hold without confirming it; the leader's reseed then refills it.
        if (this.tabCoordinator?.isLeader()) {
            // First, and whatever the leader still subscribes to: a follower's replica holds tables of queries the leader no longer has.
            this.tabCoordinator.broadcastClaimsRetired(this.identityFingerprint());

            for (const key of held) {
                this.tabCoordinator.broadcastSubscriptionData(key, undefined, undefined, undefined, this.identityFingerprint(), undefined, true);
            }
        }
    }

    /**
     * Post a credential for `conn`'s socket to {@link SOCKET_REAUTH_PATH} and bounce the socket
     * unless the server took it. `bearer` is `null` to present the cookie session alone, which
     * the request carries on its own (`credentials: "include"`).
     */
    private reauthenticateShardSocket(conn: ShardConnection, connectionId: string, bearer: null | string): void {
        const { authToken: heldToken, fetchImpl } = this;
        const { socket } = conn;

        if (fetchImpl === undefined) {
            return;
        }

        const attempt = (conn.reauthAttempt ?? 0) + 1;

        // The periodic timer must not fire over this request with an older credential; a success re-arms it.
        clearTimeout(conn.revalidateTimer);
        // eslint-disable-next-line no-param-reassign -- the shared ShardConnection record is advanced in place
        conn.revalidateTimer = undefined;

        // eslint-disable-next-line no-param-reassign -- the shared ShardConnection record is advanced in place
        conn.reauthAttempt = attempt;

        // eslint-disable-next-line no-param-reassign -- the shared ShardConnection record is advanced in place
        conn.reauthPending = true;

        // An admin socket presents a freshly minted ticket, as its upgrade did; a failed mint is a refusal.
        (conn.ticketed === true
            ? withinRpcDeadline(
                  this.connectTimeoutMs,
                  undefined,
                  async () => resolveWsCredential(this.wsTicket),
                  () => new Error("LunoraClient: ws ticket provider timed out"),
              ).catch(() => undefined)
            : Promise.resolve(undefined)
        )
            .then(async (ticket) =>
                sendControl(
                    fetchImpl,
                    joinUrl(this.url, reauthPath(conn.shardKey, ticket)),
                    JSON.stringify({ connectionId }),
                    bearer === null ? { "content-type": "application/json" } : { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
                ),
            )
            .then(({ text }): "changed" | "ok" | "refused" => {
                const body = JSON.parse(text) as { error?: { code?: unknown }; ok?: unknown } | null;

                // Only the route's own `{ ok: true }` counts: a catch-all 200 (an SPA fallback, a proxy) did not refresh anything.
                if (body?.ok === true) {
                    return "ok";
                }

                return body?.error?.code === "IDENTITY_CHANGED" ? "changed" : "refused";
            })
            .catch(() => "refused" as const)
            .then((outcome) => {
                // A newer token (for a request that presented one), or a socket that has since been replaced, is already handled by whatever replaced it.
                if (conn.reauthAttempt !== attempt) {
                    return undefined;
                }

                // eslint-disable-next-line no-param-reassign -- the shared ShardConnection record is advanced in place
                conn.reauthPending = false;

                // `retired` covers a socket another socket's claims change just re-seeded everything for.
                if (
                    this.closed ||
                    (bearer !== null && this.authToken !== heldToken) ||
                    conn.connectionId !== connectionId ||
                    conn.socket !== socket ||
                    conn.retired === true
                ) {
                    return undefined;
                }

                if (outcome === "ok") {
                    // The server now holds the refreshed bearer for this socket.
                    // eslint-disable-next-line no-param-reassign -- the shared ShardConnection record is advanced in place
                    conn.upgradeBearer = bearer ?? conn.upgradeBearer;
                    this.armSocketRevalidation(conn, conn.revalidateMs);
                } else if (outcome === "changed") {
                    // Same user, different claims (a role, an `orgId`): every value and shape row held was resolved
                    // under the old ones, and a warm resume would only diff on top of them. Re-seed cold, everywhere.
                    this.retireChangedClaims();
                } else {
                    this.bounceShardSocket(conn);
                }

                return undefined;
            })
            .catch(() => undefined);
    }

    /**
     * Re-auth `conn`'s socket at half its revalidation window, leaving the other half for a slow
     * worker before the server closes the socket with `4005`. A server that announced no window
     * holds the socket to nothing, so nothing is armed.
     */
    private armSocketRevalidation(conn: ShardConnection, windowMs: number | undefined): void {
        clearTimeout(conn.revalidateTimer);
        // eslint-disable-next-line no-param-reassign -- the shared ShardConnection record is advanced in place
        conn.revalidateTimer = undefined;
        // eslint-disable-next-line no-param-reassign -- the shared ShardConnection record is advanced in place
        conn.revalidateMs = typeof windowMs === "number" && windowMs > 0 ? windowMs : undefined;

        if (conn.revalidateMs === undefined) {
            return;
        }

        // eslint-disable-next-line no-param-reassign -- the shared ShardConnection record is advanced in place
        conn.revalidateTimer = setTimeout(() => {
            // eslint-disable-next-line no-param-reassign -- the shared ShardConnection record is advanced in place
            conn.revalidateTimer = undefined;

            // The credential the upgrade presented: a bearer only when it rode the handshake, else the cookie.
            // Presenting the other one could resolve different claims and close a socket nothing changed on.
            // A socket admitted by a single-use `wsToken` used no cookie, and the ticket cannot be replayed: it
            // re-auths with the bearer it was minted from, or not at all (the server then closes it at the window's
            // end and the reconnect mints again), never as a cookie socket.
            // eslint-disable-next-line unicorn/no-null -- `null` is `reauthenticateShardSocket`'s "cookie alone", mirroring `authToken`'s cleared value
            const bearer = conn.upgradeBearer ?? (conn.sessionToken === undefined ? null : (this.authToken ?? undefined));

            if (bearer !== undefined && conn.connectionId !== undefined && conn.socket !== undefined && conn.retired !== true) {
                this.reauthenticateShardSocket(conn, conn.connectionId, bearer);
            }
        }, conn.revalidateMs / 2);
    }

    private bounceShardSocket(conn: ShardConnection): void {
        if (conn.socket) {
            // Retired as of now, not as of the `close` event — the gap
            // between the two is where an already-queued frame lands with
            // `conn.socket` still pointing here. See `ShardConnection.retired`.
            // eslint-disable-next-line no-param-reassign -- the shared ShardConnection record is advanced in place
            conn.retired = true;

            try {
                conn.socket.close();
            } catch {
                /* ignore */
            }
        } else if (conn.providerAttempt !== undefined) {
            // A mint still pending under the old credential would never open the shard. Restarting claims the
            // attempt, so the superseded mint's late result returns early and only the restarted one opens.
            this.startShardSocket(conn, conn.shardKey).catch(() => {
                this.handleDisconnect(conn);
            });
        }
    }

    /**
     * Flush every shard with a mutation currently queued in `offlineQueue`
     * (see `queuedOfflineShardKeys`). Used on a FOLLOWER tab when the
     * mirrored leader status transitions to `"connected"` — a follower has no
     * per-shard `ShardConnection` reconnect event to hang the usual
     * single-shard `flushOfflineQueue(shardKey)` call off of (see the `onOpen`
     * callback that calls `flushOfflineQueue(shardKey)`), so this walks every
     * shard that might have something queued instead. Flushing an already-empty
     * shard is a cheap no-op (`flushOfflineQueue` returns immediately once
     * `drain` yields nothing), so over-inclusion here is harmless.
     */
    private flushAllOfflineQueues(): void {
        for (const shardKey of this.queuedOfflineShardKeys) {
            this.flushOfflineQueue(shardKey).catch(() => undefined);
        }
    }

    /**
     * Whether a direct write that fails ambiguously is queued for a retry, rather than rejected: not an
     * online-only write, an outbox app (it owns its retry policy), a durable replay (its queue owns it), or a
     * client without a `fetch` (nothing was sent and nothing ever will be).
     */
    private sendMayBeQueuedOnFailure(send: QueueableSend): boolean {
        return send.shouldQueueOffline && !send.onlineOnly && !this.outbox && this.fetchImpl !== undefined && send.replayBaseline === undefined;
    }

    /**
     * Without an RPC deadline (`rpcTimeoutMs: 0`) a hung send never settles, so a flush waiting on it would
     * stall the shard's queue for good: such a send is not waited for.
     */
    private trackQueueableSend(send: QueueableSend): () => void {
        return this.rpcTimeoutMs > 0 && this.sendMayBeQueuedOnFailure(send) ? this.trackDirectSend(send.shardKey) : () => undefined;
    }

    /**
     * Register a direct send in flight on a shard's connection; the returned function marks it settled.
     */
    private trackDirectSend(shardKey: string | undefined): () => void {
        const key = connectionKey(shardKey);
        let release!: () => void;
        const sent = new Promise<void>((resolve) => {
            release = resolve;
        });
        const sends = this.directSends.get(key) ?? new Set<Promise<void>>();

        sends.add(sent);
        this.directSends.set(key, sends);

        return () => {
            sends.delete(sent);

            if (sends.size === 0 && this.directSends.get(key) === sends) {
                this.directSends.delete(key);
            }

            release();
        };
    }

    /**
     * Replay a shard's queued writes, serialized per shard and published as
     * {@link offlineFlushes} so a concurrent `mutation()` can wait behind it.
     * Never rejects: every entry's outcome is settled individually inside
     * {@link drainOfflineQueue}, and a poisoned chain would strand every later
     * flush AND every write waiting on the barrier.
     */
    private async flushOfflineQueue(shardKey: string | undefined): Promise<void> {
        const key = connectionKey(shardKey);
        const previous = this.offlineFlushes.get(key);

        // Nothing queued at all (the overwhelmingly common reconnect) — both
        // drains below would yield nothing, so return without publishing a
        // barrier. Otherwise every `mutation()` issued right after a socket
        // opened would wait a turn on an empty replay.
        if (previous === undefined && this.offlineQueue.size === 0) {
            return;
        }

        // An async IIFE rather than `.then()`: this is a sequencing barrier with
        // no value to pass along, and chaining off `previous` is what serializes
        // overlapping flushes for the same shard.
        const flush = (async () => {
            await (previous ?? Promise.resolve());

            // An earlier-issued direct send still in flight may fail ambiguously and be queued; drain only after
            // it has settled or is back in the queue, or a later write would replay ahead of it.
            const inFlight = this.directSends.get(key);

            if (inFlight !== undefined) {
                await Promise.all(inFlight);
            }

            // The credential this pass gates on and sends with, pinned for the
            // whole pass: every replay awaits the network, so a `setAuthToken`
            // can land mid-pass, and reading the live token there would send
            // writes gated as one user under another user's bearer (a bearer
            // request carries no `expectSubject` for the worker to refuse it
            // on). No await separates this read from the gate in the drain.
            const { authToken } = this;

            try {
                await this.drainOfflineQueue(shardKey, authToken);
            } catch {
                /* per-item verdicts are settled inside the drain — never poison the chain */
            }

            // A token set mid-pass applies from the next pass, which re-gates
            // whatever this one left queued. `setAuthToken` cannot start that
            // pass itself: the queue was drained when it ran, so it saw nothing
            // to flush.
            if (!this.closed && this.authToken !== authToken && this.offlineQueue.size > 0 && isLiveStatus(this.computeStatus())) {
                this.flushOfflineQueue(shardKey).catch(() => undefined);
            }
        })();

        this.offlineFlushes.set(key, flush);

        await flush;

        // Only the newest chain link owns the slot: a flush queued behind this
        // one has already replaced it and must stay visible to the barrier.
        if (this.offlineFlushes.get(key) === flush) {
            this.offlineFlushes.delete(key);
            // A drained queue may have been the last thing holding the shard open.
            this.releaseIdleShard(shardKey);
        }
    }

    /**
     * Where a snapshot precondition's subscription stands on its socket, when
     * comparing would mislead: `"awaiting"` while a reconnect has un-answered it
     * and no value has answered since (the comparison would judge the previous
     * socket's value, or a blank), `"unreadable"` once that wait ended with no
     * value to read. `undefined` for any other precondition or subscription.
     */
    private snapshotAnswer(precondition: (() => boolean) | undefined): "awaiting" | "unreadable" | undefined {
        const source = snapshotSourceOf(precondition);
        const state = source && this.subscriptions.get(SubscriptionRegistry.key(source.functionPath, source.args, source.shardKey));

        if (state === undefined) {
            return undefined;
        }

        if (this.awaitingAnswer.has(state)) {
            return "awaiting";
        }

        return this.answeredUnreadable.has(state) ? "unreadable" : undefined;
    }

    /**
     * The precondition a queued write carries. A snapshot precondition reads as
     * holding while its subscription is awaited, so `drainConflict` keeps the
     * write rather than drop it on a blank the server acked but has not seeded
     * yet (the drain then holds it back, {@link drainOfflineQueue}), and once the
     * wait ended unreadable, which is no evidence the value changed.
     */
    private holdWhileUnanswered(precondition: (() => boolean) | undefined): (() => boolean) | undefined {
        const source = snapshotSourceOf(precondition);

        if (precondition === undefined || source === undefined) {
            return precondition;
        }

        const guarded = (): boolean => this.snapshotAnswer(precondition) !== undefined || precondition();

        registerSnapshotSource(guarded, source);

        return guarded;
    }

    /**
     * A follower's counterpart of a socket open in {@link markShardPendingAck}: every
     * subscription awaits the leader's next relay. A follower cannot ask the leader for
     * one, and the leader relays only the queries it holds itself, so the wait is bounded
     * by the leader's own (an ack window and one retry) and ends unreadable, as the
     * leader's does when it gives up.
     */
    private awaitLeaderAnswers(): void {
        for (const state of this.subscriptions.all()) {
            this.awaitLeaderAnswer(state);
        }
    }

    /**
     * Holds `state` for the leader's next relay. Its timer is its own, so settling
     * one subscription early never releases another.
     */
    private awaitLeaderAnswer(state: SubscriptionState): void {
        this.awaitingAnswer.add(state);
        this.answeredUnreadable.delete(state);

        clearTimeout(this.leaderAnswerTimers.get(state));
        this.leaderAnswerTimers.set(
            state,
            setTimeout(() => {
                this.leaderAnswerTimers.delete(state);

                // A tab promoted since is answered by its own socket, which bounds its own wait.
                if (this.isCrossTabFollower()) {
                    this.settleAwaitedAnswer(state, false);
                }
            }, 2 * RESUBSCRIBE_ACK_TIMEOUT_MS),
        );
    }

    /**
     * `state` has been answered on its socket (`readable`), or will not be: release
     * any write held for it. Not called for an `ack`, which the server sends
     * before the seed.
     */
    private settleAwaitedAnswer(state: SubscriptionState, readable: boolean): void {
        clearTimeout(this.leaderAnswerTimers.get(state));
        this.leaderAnswerTimers.delete(state);

        if (readable) {
            this.answeredUnreadable.delete(state);
        }

        if (!this.awaitingAnswer.delete(state)) {
            return;
        }

        if (!readable) {
            this.answeredUnreadable.add(state);
        }

        if (this.answerHeldShards.delete(connectionKey(state.shardKey))) {
            this.flushOfflineQueue(state.shardKey).catch(() => undefined);
        }
    }

    /**
     * Put back a drained write whose snapshot cannot be compared yet, and every
     * write behind it (replaying those first would reorder the shard), recording
     * the hold so the answer flushes again. Returns the writes that may go on.
     */
    private holdUndecidedWrites(key: string, drained: QueuedMutation[]): QueuedMutation[] {
        const undecidedAt = drained.findIndex((item) => this.snapshotAnswer(item.precondition) === "awaiting");

        if (undecidedAt === -1) {
            return drained;
        }

        this.offlineQueue.requeue(drained.slice(undecidedAt));
        this.answerHeldShards.add(key);

        return drained.slice(0, undecidedAt);
    }

    private async drainOfflineQueue(shardKey: string | undefined, authToken: null | string): Promise<void> {
        // Drop stale writes whose precondition no longer holds before draining
        // the remaining valid mutations for replay. Each conflicted entry is
        // rejected with `OFFLINE_PRECONDITION_FAILED` inline.
        const conflicted = this.offlineQueue.drainConflict();

        for (const item of conflicted) {
            this.unpersist(item.id);
            this.queuedIdentities.delete(item.id ?? "");
            // Stamp `.code` (not just `.message`) so `onMutationSettled` sees the
            // documented code — matches every other terminal path in this file.
            const error = new Error("offline mutation skipped: precondition failed before replay");
            (error as Error & { code?: string }).code = "OFFLINE_PRECONDITION_FAILED";
            this.emitItemSettled(item, "rejected", error);
        }

        const key = connectionKey(shardKey);
        const drained = this.holdUndecidedWrites(
            key,
            this.offlineQueue.drain((item) => connectionKey(item.shardKey) === key),
        );

        if (drained.length === 0) {
            return;
        }

        // Gate every drained write against the identity in effect right now. The
        // loop is synchronous — no `setAuthToken` / token rotation can slip in
        // between items — so every entry is judged against one identity, which a
        // batch (one authenticated request) requires. Mismatches are rejected
        // (not silently dropped) so awaiting callers see a deterministic failure;
        // writes whose identity is not yet KNOWN go back on the queue, in order,
        // for the flush that follows the session resolving.
        const sendable: QueuedMutation[] = [];
        const held: QueuedMutation[] = [];

        for (const item of drained) {
            const verdict = this.replayGateVerdict(item);

            if (verdict === "send") {
                sendable.push(item);
            } else if (verdict === "hold") {
                held.push(item);
            }
        }

        this.offlineQueue.requeue(held);

        if (sendable.length === 0) {
            this.scheduleRateLimitedRetry(shardKey);

            return;
        }

        const encodable = this.encodableOrSettleTerminal(sendable);

        if (encodable.length === 0) {
            this.scheduleRateLimitedRetry(shardKey);

            return;
        }

        // A lone write rides the proven single-call path; two or more coalesce
        // into `/_lunora/rpc-batch` round trips (plan 088 follow-on) — the
        // flaky-reconnect win (N queued writes → a handful of RTTs, not N).
        if (encodable.length === 1) {
            await this.replaySequential(encodable, shardKey, authToken);
            this.scheduleRateLimitedRetry(shardKey);

            return;
        }

        // Chunk to the worker's per-batch cap: a flush larger than
        // `MAX_BATCH_ENTRIES` would otherwise be one over-cap request the worker
        // rejects wholesale (dropping every durable write). Chunks replay
        // sequentially to preserve FIFO order across the flush; every write that
        // didn't durably settle is re-queued once, in order, for the next reconnect.
        const toRequeue: QueuedMutation[] = [];

        for (let start = 0; start < encodable.length; start += MAX_BATCH_ENTRIES) {
            const chunk = encodable.slice(start, start + MAX_BATCH_ENTRIES);
            // eslint-disable-next-line no-await-in-loop -- chunks replay sequentially to preserve FIFO ordering across the flush
            const outcome = await this.replayBatched(chunk, shardKey, authToken);

            toRequeue.push(...outcome.requeue);

            if (outcome.stop || outcome.requeue.length > 0) {
                // A whole-batch transport failure, or a write of this chunk the
                // server asked to retry — leave every not-yet-sent write queued (in
                // order) rather than sending on: a later chunk committing first
                // would put the retried write after writes issued behind it.
                toRequeue.push(...encodable.slice(start + MAX_BATCH_ENTRIES));

                break;
            }
        }

        if (toRequeue.length > 0) {
            this.offlineQueue.requeue(toRequeue);
        }

        this.scheduleRateLimitedRetry(shardKey);
    }

    /**
     * Ask for another flush of this shard after a backoff, because every entry it
     * drained was HELD for an identity that is not known yet.
     *
     * Same state and same timer as a rate-limited replay
     * ({@link LunoraClient.noteReplayRetryDelay}) — one pending flush per shard
     * key either way — only the reason differs: there is no error to read a
     * `Retry-After` off, so the hintless {@link defaultReplayRetryDelayMs} ramp
     * (1s doubling to a 60s ceiling, jittered) is the whole policy. It is a
     * ceiling on the rate, not a budget of attempts: a durable write is never
     * dropped for having waited too long, so a subject that never resolves leaves
     * the queue re-probing at ≤ 60s intervals with the writes intact and
     * {@link LunoraClient.pendingCount} non-zero for the app to surface. The
     * retries stop when the hold lifts (the queue drains), when the shard has
     * nothing queued, or at `close()`.
     *
     * Identity is re-read by the flush, never carried across the timer: the
     * retry re-enters {@link LunoraClient.drainOfflineQueue}, which re-runs
     * {@link LunoraClient.replayGateVerdict} per entry against the identity in
     * effect when it runs. A retry therefore cannot replay a write under an
     * identity that changed while the timer was pending — it re-holds it, or
     * rejects it as a mismatch, exactly as a reconnect-driven flush would.
     */
    private noteHeldRetryDelay(shardKey: string | undefined): void {
        const key = connectionKey(shardKey);
        const previous = this.replayRetryState.get(key);
        const attempts = (previous?.attempts ?? 0) + 1;

        this.replayRetryState.set(key, {
            attempts,
            delayMs: Math.max(previous?.delayMs ?? 0, defaultReplayRetryDelayMs(attempts)),
        });
    }

    /**
     * Remember the longest delay this shard's flush was told (or worked out) to
     * wait, so the drain can honour it before trying again
     * ({@link LunoraClient.replayRetryState}). Counts the attempt either way:
     * that is what a hintless refusal backs off on.
     *
     * A credential refused under a cookie session (`authToken === null`) backs
     * off on the hintless ramp too. A bearer refusal waits for `setAuthToken`,
     * which re-flushes; a cookie is renewed in the browser, invisibly to this
     * client, so the only way to learn it was is to send again.
     */
    private noteReplayRetryDelay(shardKey: string | undefined, error: unknown, authToken: null | string): void {
        const key = connectionKey(shardKey);
        const previous = this.replayRetryState.get(key);
        const attempts = (previous?.attempts ?? 0) + 1;
        const delay =
            replayRetryDelayMs(error, attempts) ?? (authToken === null && isAuthReplayFailure(error) ? defaultReplayRetryDelayMs(attempts) : undefined);

        this.replayRetryState.set(key, {
            attempts,
            delayMs: delay === undefined ? previous?.delayMs : Math.max(previous?.delayMs ?? 0, delay),
        });
    }

    /**
     * Consume this shard's retry delay and re-flush it once the delay has
     * elapsed.
     *
     * Two things record a delay for it to consume: a transient failure (a server
     * or edge answer, or a `fetch` that rejected; see {@link replayRetryDelayMs})
     * and a flush that HELD every entry it drained (see
     * {@link LunoraClient.noteHeldRetryDelay}). Both happen over a socket that
     * stays open, so without this the writes sit queued indefinitely. One pending
     * timer per shard; a second delay replaces it rather than stacking flushes.
     *
     * Nothing left to retry on this key (drained, closed, or no delay) drops its
     * backoff state, which is both the reset after progress and what bounds the
     * map.
     */
    private scheduleRateLimitedRetry(shardKey: string | undefined): void {
        const key = connectionKey(shardKey);
        const state = this.replayRetryState.get(key);
        const delay = state?.delayMs;

        if (state === undefined || delay === undefined || this.closed || this.offlineQueue.size === 0) {
            this.replayRetryState.delete(key);

            return;
        }

        state.delayMs = undefined;

        const existing = this.replayRetryTimers.get(key);

        if (existing !== undefined) {
            clearTimeout(existing);
        }

        this.replayRetryTimers.set(
            key,
            setTimeout(() => {
                this.replayRetryTimers.delete(key);
                this.flushOfflineQueue(shardKey).catch(() => undefined);
            }, delay),
        );
    }

    /**
     * Partition already-gated writes into the encodable ones (returned) and reject
     * the rest terminally. A write whose args can't be wire-encoded (e.g. a RegExp
     * or class instance in a `v.any()` field) can NEVER replay — the codec failure
     * is deterministic, not transient. Rejecting here is essential: otherwise
     * `encodeWire` throws mid-flush, is classified as transient (a codec error has
     * no `.code`), and re-queues forever — a silent hang where the caller's Promise
     * never settles and the optimistic write never rolls back. Encoding is cheap;
     * the flush is the slow reconnect path.
     */
    private encodableOrSettleTerminal(items: QueuedMutation[]): QueuedMutation[] {
        const encodable: QueuedMutation[] = [];

        for (const item of items) {
            try {
                encodeCallArgs(item.args, `args for '${item.functionPath}'`);
                encodable.push(item);
            } catch (error) {
                this.settleReplayTerminal(item, error instanceof Error ? error : new Error(String(error)));
            }
        }

        return encodable;
    }

    /**
     * The three-way comparison behind {@link replayIdentityVerdict} (documented
     * there), without a credential: the built-in queue sends with its own pinned token.
     */
    private identityVerdict(stamp: null | string | undefined): "match" | "mismatch" | "unknown" {
        if (stamp !== null && stamp !== undefined && this.retiredProvisionalStamps.has(stamp)) {
            return "mismatch";
        }

        // Not bound to anyone yet: the same hold as a `null` about to be named —
        // but only while it may still be named. Settled with nothing bound, it is
        // judged as the `null` it replaced (see `stampedIdentity`), never held.
        if (stamp === this.provisionalStamp && this.provisionalBinding === undefined && this.identityUnresolved()) {
            return "unknown";
        }

        const stamped = this.stampedIdentity(stamp);
        const current = this.identityFingerprint();

        // A `null` fingerprint that is about to become `subj:<id>` is not an
        // identity yet, so nothing may be matched against it — least of all
        // another `null`. This is the window the leak lived in: the socket's
        // `open` flush races `/get-session`, and `null === null` sent the
        // PREVIOUS browser user's queued write out on the CURRENT one's cookie,
        // with no `authorization` header for the server to disagree with.
        // Held, not dropped: the probe settles within the round trip and
        // re-flushes, and the verdict is then honest either way.
        if (current === null && this.identityUnresolved()) {
            return "unknown";
        }

        if (stamped === current) {
            return "match";
        }

        if (stamped !== undefined && this.isSameCredentialUnderTokenHash(stamped)) {
            return "match";
        }

        return current === null ? "unknown" : "mismatch";
    }

    /**
     * Identity gate for one queued write about to replay: a write stamped under
     * one identity must never replay under another, and must never be DESTROYED
     * because the identity isn't known yet.
     *
     * The three-way verdict is {@link replayIdentityVerdict}'s, not a second
     * hand-rolled comparison — `@lunora/db`'s durable outbox holds on `"unknown"`
     * through the same call, and this path (the default for the standalone
     * client) used to drop there instead, purging the queuing user's own write
     * on every reload that opened its socket before the session resolved.
     *
     * `"send"` replays it and consumes the live stamp. `"hold"` leaves it queued
     * and persisted, stamp intact, for a later flush once an identity is
     * established (see `setAuthToken`). `"reject"` means a different identity is
     * signed in: settle it terminally `OFFLINE_IDENTITY_CHANGED` and purge the
     * durable record.
     */
    private replayGateVerdict(item: QueuedMutation): "hold" | "reject" | "send" {
        const stamped = this.stampOf(item);

        // Legacy records — persisted before stamps were durable — carry no
        // stamp at all and replay under whatever identity is current. There is
        // nothing to hold FOR: waiting on an identity to match would strand
        // them forever.
        if (stamped === undefined) {
            this.queuedIdentities.delete(item.id ?? "");

            return "send";
        }

        const verdict = this.identityVerdict(stamped);

        if (verdict === "unknown") {
            return "hold";
        }

        this.queuedIdentities.delete(item.id ?? "");

        if (verdict === "match") {
            return "send";
        }

        this.unpersist(item.id);

        const error = new Error("offline mutation skipped: auth identity changed before replay");

        (error as Error & { code?: string }).code = "OFFLINE_IDENTITY_CHANGED";
        item.reject(error);
        this.emitItemSettled(item, "rejected", error);

        return "reject";
    }

    /** Settle a write that replayed successfully: confirm its optimistic layer against the echoed commit cursor BEFORE resolving, so the gapless drop is in place when the awaiter (and any confirming frame) observes the settle. */
    private settleReplaySuccess(item: QueuedMutation, value: unknown, commitCursor: number | undefined): void {
        // The worker took a write: whatever it refused before is settled, so the next refusal starts the backoff over.
        this.mismatchRetryFailures = 0;
        this.unpersist(item.id);
        // A replayed write commits like any other, so it advances this shard's
        // read-your-writes bookmark too. Recorded HERE rather than only in
        // `rpc()` because the batched replay never goes through it — and a
        // client flushing its queue after a reconnect, then reading, is exactly
        // the case the bookmark exists for.
        this.recordShardCursor(item.shardKey, commitCursor);
        item.onCommit?.(commitCursor);
        item.resolve(value);
        this.emitItemSettled(item, "committed");
    }

    /**
     * The entry a shard's cursor lives under.
     *
     * Only the server knows that an omitted `shardKey` and an explicit one
     * spelling out its configured default name are the same shard — the default
     * is server-side configuration the client never sees. Keying on what was
     * SENT would split one shard's cursor across two entries, so a write under
     * one spelling would stop constraining a read under the other. Resolving
     * `undefined` through the learned name is what keeps both spellings on one
     * entry.
     */
    private cursorKeyFor(shardKey: string | undefined): string {
        return shardKey ?? this.omittedShardKey() ?? "";
    }

    /**
     * The cursor a call to `shardKey` must see. Where a rerouted call that names no shard goes is unknown until this
     * session's first answer, so it asks for the highest cursor of any shard: the owner then answers, rather than a replica
     * that may be missing this client's write.
     */
    private shardCursorFor(shardKey: string | undefined): number | undefined {
        const destinationUnknown = this.rerouted !== undefined && (this.rerouted.varies || this.rerouted.epoch !== this.orderEpoch);

        if (shardKey === undefined && destinationUnknown) {
            return this.shardCursors.size === 0 ? undefined : Math.max(...this.shardCursors.values());
        }

        return this.shardCursors.get(this.cursorKeyFor(shardKey));
    }

    /** The shard a call that names none reaches, or undefined until an answer to this session has told it. */
    private omittedShardKey(): string | undefined {
        if (this.rerouted === undefined) {
            return this.defaultShardKey;
        }

        return this.rerouted.epoch === this.orderEpoch ? this.rerouted.shard : undefined;
    }

    /**
     * Learn the server's own name for the default shard from any answer that
     * carries `x-lunora-default-shard`. The worker percent-encodes both names
     * so any shard name fits a header value.
     *
     * The name is the worker's configured default. An app may reroute omitted
     * calls before the worker sees them; the answer to one then names another
     * shard in `x-lunora-shard-key`, and from there on the client treats that
     * shard, not the default, as the one omitted calls reach. Returns the shard
     * this call reached.
     *
     * Any cursor recorded before the name was known sits under the placeholder
     * entry, so it is folded in rather than stranded — otherwise the requirement
     * from a client's first write would be lost exactly once, which is the kind
     * of gap that only shows up as a stale read under load.
     */
    private learnDefaultShardKey(
        response: { headers: { get: (name: string) => null | string } },
        shardKey: string | undefined,
        issuedEpoch: number,
    ): string | undefined {
        const encoded = response.headers.get("x-lunora-default-shard");

        if (encoded === null) {
            return shardKey;
        }

        const canonical = decodeURIComponent(encoded);
        const reached = shardKey ?? decodeURIComponent(response.headers.get("x-lunora-shard-key") ?? encoded);

        // An answer to the previous session's call says nothing about where this session's calls go.
        if (shardKey === undefined && issuedEpoch === this.orderEpoch && (this.rerouted !== undefined || reached !== canonical)) {
            const seen = this.rerouted?.epoch === issuedEpoch ? this.rerouted : undefined;

            this.rerouted = { epoch: issuedEpoch, shard: reached, varies: seen !== undefined && (seen.varies || seen.shard !== reached) };
            this.foldPlaceholderCursor(reached);
        }

        if (this.defaultShardKey === canonical) {
            return reached;
        }

        this.defaultShardKey = canonical;

        // The name is known, so the sends held for other shards go out now, rather than when the probe that asked for it answers.
        this.releaseHeldOffProbeShard();

        if (this.rerouted === undefined) {
            this.foldPlaceholderCursor(canonical);
        }

        return reached;
    }

    /** Moves a cursor recorded before the shard of omitted calls was known to that shard. */
    private foldPlaceholderCursor(shard: string): void {
        const pending = this.shardCursors.get("");

        if (pending !== undefined && shard !== "") {
            this.shardCursors.delete("");
            this.recordShardCursor(shard, pending);
        }
    }

    /**
     * Record the cursor a write committed at as this shard's read-your-writes
     * requirement.
     *
     * Monotonic: responses can land out of order, and moving the requirement
     * BACKWARDS would let a later read be answered from a replica copy that
     * predates a write this client already saw.
     */
    private recordShardCursor(shardKey: string | undefined, commitCursor: number | undefined): void {
        if (typeof commitCursor !== "number") {
            return;
        }

        const key = this.cursorKeyFor(shardKey);

        this.shardCursors.set(key, Math.max(this.shardCursors.get(key) ?? 0, commitCursor));
    }

    /**
     * Whether a replay failure leaves the durable write queued rather than
     * settling it terminally — the ONE classification the single-call, per-slot
     * and whole-batch paths share, so a write's fate never depends on how many
     * siblings rode along.
     *
     * {@link isTransientReplayFailure} answers the "no verdict was reached" half.
     * The other half is a refused CREDENTIAL ({@link isAuthReplayFailure}): the
     * queue flushes on the shard's `open` handler with whatever bearer survived
     * the offline window, so an expired token is the expected outcome of a long
     * disconnect, not a verdict on the write. Notifying {@link onTokenExpired}
     * here is what closes the loop — the HTTP replay path has no equivalent of
     * the WS `4001` close frame, so without this nothing tells the app to
     * refresh, and `setAuthToken` (which re-flushes) is never called.
     *
     * Notified once per credential, not once per write: a flush of a hundred
     * queued writes earns a hundred identical refusals, and firing the hook for
     * each would put a hundred token refreshes on the app. The stamp re-arms as
     * soon as the credential moves, which is the only thing that can change the
     * answer.
     */
    private shouldRequeueReplayFailure(error: unknown, authToken: null | string): boolean {
        // The worker found a different user on the cookie than the one the
        // write was queued by. Not a verdict on the write: ask who is signed in
        // now, and let the replay gate settle it against the answer — terminal
        // for another user, held for nobody, sent again for the same one.
        if (this.noteIdentityMismatch(error)) {
            return true;
        }

        return this.noteReplayAuthRefusal(error, authToken) || isTransientReplayFailure(error);
    }

    /**
     * Whether `error` refused a replay's CREDENTIAL (`authToken`, the bearer it
     * was sent with), and if so tell {@link onTokenExpired} — once per
     * credential, and only while it is still the current one. A refusal of a
     * token the app has already replaced says nothing about the current one:
     * the next pass re-sends under it, so asking for another refresh would be
     * spurious.
     */
    private noteReplayAuthRefusal(error: unknown, authToken: null | string): boolean {
        if (!isAuthReplayFailure(error)) {
            return false;
        }

        const refusedCredential = this.hashToken(authToken ?? "");

        if (authToken === this.authToken && this.authRefusalNotifiedFor !== refusedCredential) {
            this.authRefusalNotifiedFor = refusedCredential;
            this.notifyTokenExpired();
        }

        return true;
    }

    /**
     * A request under `authToken` succeeded: if a refusal of that credential was
     * reported, its next refusal is news again. A bearer re-arms by changing; a
     * cookie session's `null` never does, so without this the app could be asked
     * to refresh a cookie only once per page.
     */
    private noteCredentialAccepted(authToken: null | string): void {
        if (this.authRefusalNotifiedFor !== undefined && this.authRefusalNotifiedFor === this.hashToken(authToken ?? "")) {
            this.authRefusalNotifiedFor = undefined;
        }
    }

    /**
     * Redeem a {@link ReplayCredential} (single use) into the request flags it
     * pins (the judged bearer, and the subject a cookie replay names) and the
     * identity stamp it was judged for. Throws for a credential this client did
     * not issue or already redeemed.
     */
    private takeReplayCredential(
        credential: ReplayCredential | undefined,
    ): { flags: { authToken: string | null; expectSubject?: null | string }; stamp: null | string | undefined } | undefined {
        if (credential === undefined) {
            return undefined;
        }

        const judged = this.replayCredentials.get(credential);

        if (judged === undefined) {
            throw new TypeError("LunoraClient: `replayCredential` must come from this client's `replayIdentityVerdict`, and is single use");
        }

        this.replayCredentials.delete(credential);

        return { flags: { authToken: judged.authToken, ...replayExpectation(judged.stamp, judged.authToken) }, stamp: judged.stamp };
    }

    /**
     * Whether `failure` is the worker's `IDENTITY_MISMATCH` refusal, and if so,
     * ask who is signed in now: the answer is what re-runs the replay gate
     * ({@link setAuthToken}), and nothing else would on a cookie session.
     *
     * An answer that changes who this client is re-flushes through that gate. For a
     * client that has named nobody, a probe that changes nothing (the endpoint is
     * missing, failing or unreachable, or it says nobody is signed in) leaves the same
     * write to be refused again, so the re-send waits out a capped backoff instead of
     * following the probe at once, and the write stays queued meanwhile. The re-sent
     * write asks again if it is refused again.
     */
    private noteIdentityMismatch(failure: unknown): boolean {
        if ((failure as { code?: unknown } | undefined)?.code !== "IDENTITY_MISMATCH") {
            return false;
        }

        this.askSessionAfterMismatch();

        return true;
    }

    /** The probe of {@link noteIdentityMismatch}, and what its answer leaves to do. */
    private askSessionAfterMismatch(): void {
        const before = this.identityFingerprint();

        this.askSession(false)
            // An unreachable endpoint rejects: it is as unanswered as a 503, and the write is held the same way.
            .catch(() => undefined)
            .then((user) => {
                if (this.identityFingerprint() !== before) {
                    this.mismatchRetryFailures = 0;

                    return undefined;
                }

                // Nothing learned. A client that has named nobody is the one `releaseSessionProbe` would have re-flushed at once;
                // one that has named a user keeps waiting for the next reconnect, as it always did.
                if (before === null) {
                    this.holdMismatchedWrites();
                }

                // The worker said the cookie is someone else's, and the probe
                // says it is still us: the two resolve different ids for one
                // session, and every replay will be refused until they agree.
                if (user && !this.warnedIdentityDisagreement) {
                    this.warnedIdentityDisagreement = true;
                    // eslint-disable-next-line no-console -- one-time configuration diagnostic
                    console.warn(
                        "[lunora] a replayed write was refused with IDENTITY_MISMATCH, but `/get-session` still names the same user. " +
                            "The worker's `resolveIdentity` must return the same `userId` as the better-auth `user.id`, " +
                            'and RPC requests must carry the session cookie (`credentials: "include"` on a cross-origin fetch).',
                    );
                }

                return undefined;
            })
            .catch(() => undefined);
    }

    /**
     * Try the held writes again after the next capped backoff step, one timer at a time.
     *
     * A probe that got no answer leaves the identity gate holding the writes without sending
     * anything, so nothing would refuse them again to start the next probe: the timer asks itself.
     * Otherwise the re-send is what is refused (or taken), and its refusal asks.
     */
    private holdMismatchedWrites(): void {
        if (this.closed || this.mismatchRetryTimer !== undefined) {
            return;
        }

        const delay = sessionProbeBackoffMs(this.mismatchRetryFailures);

        this.mismatchRetryFailures += 1;
        this.mismatchRetryTimer = setTimeout(() => {
            this.mismatchRetryTimer = undefined;

            if (this.closed || this.offlineQueue.size === 0 || !isLiveStatus(this.computeStatus())) {
                return;
            }

            if (this.sessionProbesInFlight > 0) {
                this.holdMismatchedWrites();
            } else if (this.identityUnresolved()) {
                this.askSessionAfterMismatch();
            } else {
                this.flushAllOfflineQueues();
            }
        }, delay);
    }

    /**
     * Settle a write the server COMMITTED whose result does not decode. It is
     * `committed` — its optimistic layer confirms against the echoed cursor like
     * any success — but there is no value to hand the caller, so the awaiter is
     * rejected with the decode error and the settled event carries it.
     */
    private settleReplayUndecodable(item: QueuedMutation, error: LunoraError, commitCursor: number | undefined): void {
        this.unpersist(item.id);
        this.recordShardCursor(item.shardKey, commitCursor);
        item.onCommit?.(commitCursor);
        item.reject(error);
        this.emitItemSettled(item, "committed", error);
    }

    /**
     * Count a failed replay attempt against `item` and report whether it was the
     * last attempt the write gets.
     *
     * Only a write queued after an ambiguous direct send is capped: its caller is
     * still waiting, so every transient failure of it except a rate limit, a
     * refused credential, or a network failure while the device is offline
     * (a `TypeError` or a transport error, which say nothing about the origin's verdict
     * and can last as long as the device is offline) counts against {@link MAX_AMBIGUOUS_SEND_ATTEMPTS}.
     * A timeout, `SHARD_UNAVAILABLE`, `IDENTITY_UNAVAILABLE`, or a network failure while the device is online still counts. Any other write is never
     * capped here: a write the shard fails deterministically arrives with a coded
     * verdict (the handler's own code, `RPC_FAILED`, `BATCH_ENTRY_FAILED`) that
     * {@link isTransientReplayFailure} settles terminally on the first attempt, and
     * a transient failure says nothing about the write itself.
     */
    private spendsLastReplayAttempt(item: QueuedMutation, error: unknown): boolean {
        if (item.id === undefined) {
            return false;
        }

        const code = (error as { code?: string } | null | undefined)?.code;

        if (
            item.ambiguousSend !== true ||
            isAuthReplayFailure(error) ||
            code === "TOO_MANY_REQUESTS" ||
            ((error instanceof TypeError || error instanceof TransportError) && deviceOffline()) ||
            !isTransientReplayFailure(error)
        ) {
            return false;
        }

        const attempts = (this.replayAttempts.get(item.id) ?? 0) + 1;

        this.replayAttempts.set(item.id, attempts);

        return attempts >= MAX_AMBIGUOUS_SEND_ATTEMPTS;
    }

    /** Settle, terminally, the ambiguous-send writes among `items` that `error` was the last attempt for; the rest stay queued. */
    private keepUnexhaustedAmbiguousWrites(items: QueuedMutation[], error: unknown): QueuedMutation[] {
        return items.filter((item) => {
            if (item.ambiguousSend === true && this.spendsLastReplayAttempt(item, error)) {
                this.settleReplayTerminal(item, error);

                return false;
            }

            return true;
        });
    }

    /** Settle a write the server reached a coded verdict on: replaying would re-trigger the same failure (a poison-message loop), so drop it. */
    private settleReplayTerminal(item: QueuedMutation, error: unknown): void {
        this.unpersist(item.id);
        item.reject(error);
        this.emitItemSettled(item, "rejected", error);
    }

    /**
     * Replay already-identity-gated writes one at a time on the single-call `/rpc`
     * path, preserving FIFO order (parallel `.then()` chains would race the
     * ordering callers depend on). Each replays under its stable `mutationId` so
     * the server dedups a write it already committed (exactly-once). A server verdict
     * drops the write; a transient failure ({@link isTransientReplayFailure} — a
     * transport error, a shard the worker couldn't reach, a rate-limit refusal, or a
     * non-2xx carrying no `{ error }` envelope) stops the flush and re-queues this
     * write and every unreplayed one for the next reconnect — their callers stay
     * pending, and the identity guard re-applies on retry via each record's persisted
     * stamp. The batch path classifies a slot by the same rule, so a durable write's
     * fate never depends on how many siblings happened to be queued alongside it.
     */
    private async replaySequential(items: QueuedMutation[], shardKey: string | undefined, authToken: null | string): Promise<void> {
        for (let index = 0; index < items.length; index += 1) {
            const item = items[index];

            if (!item) {
                continue;
            }

            let commitCursor: number | undefined;

            try {
                // eslint-disable-next-line no-await-in-loop -- sequential replay preserves the FIFO order callers depend on
                const value = await this.rpc(item.functionPath, item.args, item.shardKey, {
                    authToken,
                    // The cursor the write was COMPOSED at, carried through the
                    // queue — never re-derived here, which would hand the shard the
                    // newer state this write must be judged against.
                    baselineSeq: item.baselineSeq,
                    captureBookmark: true,
                    // The id that queued the write, not the live session's — see the
                    // `clientId` stamp in `enqueueOfflineMutation`.
                    clientId: item.clientId ?? this.clientId,
                    ...replayExpectation(this.stampedIdentity(item.identity), authToken),
                    mutationId: item.id,
                    onCommitCursor: (cursor) => {
                        commitCursor = cursor;
                    },
                });

                this.settleReplaySuccess(item, value, commitCursor);
            } catch (error) {
                // Committed, with a result nobody can read: replaying returns the
                // same reply, so settle it rather than classify it.
                if (isUndecodableResult(error)) {
                    this.settleReplayUndecodable(item, error, commitCursor);

                    continue;
                }

                if (!this.shouldRequeueReplayFailure(error, authToken) || this.spendsLastReplayAttempt(item, error)) {
                    this.settleReplayTerminal(item, error);

                    continue;
                }

                this.noteReplayRetryDelay(shardKey, error, authToken);
                this.offlineQueue.requeue(items.slice(index));

                return;
            }
        }
    }

    /**
     * Coalesce already-identity-gated writes for a single shard into ONE
     * `/_lunora/rpc-batch` round trip (plan 088 follow-on). The worker forwards
     * them to the shard DO, which replays each through its single-call dispatch, so
     * per-entry `mutationId` idempotency and in-order application are inherited from
     * the proven path. Per-slot demux mirrors {@link replaySequential}'s
     * classification: success confirms the optimistic layer against the echoed
     * `commitCursor`; a coded application verdict is terminal; a failure
     * {@link shouldRequeueReplayFailure} keeps, a missing slot, or a whole-batch
     * transport failure re-queues for the next reconnect (never dropping a durable
     * write). A whole-batch coded rejection (a bad request the server reached a
     * verdict on) is terminal for every entry.
     *
     * The body is also held under {@link MAX_BATCH_BODY_BYTES}: the worker caps a
     * batch body at 1 MiB and answers `413`, which is ONE refusal covering every
     * write in the chunk. An over-budget chunk is halved before it is sent, and a
     * `413` for a chunk of more than one write halves it and retries rather than
     * settling the whole chunk terminally — so a backlog of large writes still
     * commits, one bisection deeper.
     *
     * Returns the writes that must be re-queued and `stop` — `true` when the whole
     * chunk failed at the transport level, so the caller leaves later chunks queued
     * rather than sending on. The caller re-queues once, in order, so requeuing is
     * NOT done here.
     */
    private async replayBatched(
        items: QueuedMutation[],
        shardKey: string | undefined,
        authToken: null | string,
    ): Promise<{ requeue: QueuedMutation[]; stop: boolean }> {
        if (!this.fetchImpl) {
            return { requeue: items, stop: true };
        }

        const body = JSON.stringify({
            calls: items.map((item, index) => {
                return {
                    args: encodeCallArgs(item.args, `args for '${item.functionPath}'`),
                    // Per entry, not an outer header: this batch's writes were
                    // composed at different cursors, so one value cannot speak for
                    // all of them. See `OutboxMutation.baselineSeq`.
                    baselineSeq: item.baselineSeq,
                    functionPath: item.functionPath,
                    id: index,
                    // Stable per-write key so the DO dedups a write it already
                    // committed (exactly-once), exactly as the single-call replay.
                    // `clientId` rides with it: the DO namespaces an ANONYMOUS
                    // caller's dedup row by it, and without one the batch entry
                    // has no namespace and the write re-runs. Per entry, not on
                    // the outer request — a batch is one transport hop but its
                    // entries are dispatched as independent single calls.
                    clientId: item.clientId ?? this.clientId,
                    mutationId: item.id,
                    shardKey: item.shardKey,
                };
            }),
        });

        // Over the worker's body cap — sending it would earn one `413` covering
        // every write in the chunk. Halve and retry instead.
        if (items.length > 1 && utf8ByteLength(body) > MAX_BATCH_BODY_BYTES) {
            return await this.replayBatchedHalves(items, shardKey, authToken);
        }

        const { fetchImpl } = this;
        let response: Response;
        let payload: { error?: unknown; results?: { body?: RpcEnvelopeBody; id?: number }[] } | undefined;

        try {
            // The deadline covers the body read too: a batch that stalls mid-body
            // would otherwise hold this shard's replay chain, and every write
            // behind it, open for as long as the platform lets the request live.
            ({ payload, response } = await withinRpcDeadline(this.rpcTimeoutMs, undefined, async (signal) => {
                const reply = await fetchImpl(joinUrl(this.url, RPC_BATCH_PATH), {
                    body,
                    // No shard key: a batch's entries may target several shards, and
                    // one outbound `x-lunora-min-seq` cannot state a requirement for
                    // all of them. Writes go to the owner regardless, so omitting it
                    // costs nothing — the per-entry cursors are recorded on the way
                    // back out (`settleReplaySuccess`).
                    //
                    // One request, one identity: every write in the chunk passed the
                    // replay gate against the same one, so the first stamped write
                    // speaks for all of them (an unstamped legacy write has none).
                    headers: this.rpcRequestHeaders({
                        attachBookmark: true,
                        authToken,
                        ...replayExpectation(this.stampedIdentity(items.find((item) => item.identity !== undefined)?.identity), authToken),
                    }),
                    method: "POST",
                    signal,
                });

                // A `413` is not a batch reply; the halving below handles it.
                if (reply.status === 413 && items.length > 1) {
                    return { payload: undefined, response: reply };
                }

                try {
                    return { payload: await reply.json(), response: reply };
                } catch {
                    return { payload: undefined, response: reply };
                }
            }));
        } catch (error) {
            // Transport failure (a `fetch` that rejected, or the exchange timed out) —
            // nothing is known to have committed; retry all. The socket may well be
            // open, so no reconnect will re-flush: schedule one.
            this.noteReplayRetryDelay(shardKey, error, authToken);

            return { requeue: this.keepUnexhaustedAmbiguousWrites(items, error), stop: true };
        }

        const bookmark = response.headers.get("x-d1-bookmark");

        if (bookmark) {
            this.bookmark.set(bookmark);
        }

        // The body cap the client measured against is not the one that counts —
        // the header framing rides along, and a proxy may impose its own. A `413`
        // is a verdict on the REQUEST, not on the writes inside it, so halve and
        // retry; only a lone write that is itself over the cap falls through to
        // the terminal envelope below (replaying it can never succeed).
        if (response.status === 413 && items.length > 1) {
            return await this.replayBatchedHalves(items, shardKey, authToken);
        }

        // `null` parses as JSON but is no more an envelope than an HTML page is.
        if (!payload) {
            // Not a Lunora envelope at all (an edge's HTML page) — classified by
            // HTTP status, since re-queuing every such reply unconditionally
            // parks a chunk the edge REFUSED at the head of the outbox forever.
            return this.settleWholeBatchError(items, unparseableResponseError(response.status, response.statusText, response.headers), shardKey, authToken);
        }

        // Whole-batch rejection with no per-slot results: one outcome covering
        // every entry in the chunk — a coded `{ error }` the server sent, or the
        // status of a non-2xx that carried no READABLE envelope. This is the
        // sharpest edge of §4.2's rule: `settleWholeBatchError` below settles a
        // codeless failure terminally, so a proxy's `{"error": "bad gateway"}`
        // read as an envelope destroyed every durable write in the chunk, where
        // the same reply classified by its 502 re-queues them.
        if (!Array.isArray(payload.results)) {
            const whole = errorEnvelopeOf(payload);
            const error =
                whole === undefined
                    ? unparseableResponseError(response.status, response.statusText, response.headers)
                    : reconstructErrorWithRetryAfter(whole, response.headers);

            return this.settleWholeBatchError(items, error, shardKey, authToken);
        }

        return { requeue: this.settleReplayBatchSlots(items, payload.results, shardKey, authToken, response.headers), stop: false };
    }

    /**
     * Classify a `/_lunora/rpc-batch` reply that carried no per-slot results — one
     * outcome covering every entry in the chunk. A code
     * {@link shouldRequeueReplayFailure} keeps (an unreachable shard, a
     * rate-limit refusal, a refused credential) or a {@link TransportError} (an
     * edge reply with no verdict in it) leaves every write durable for the next
     * attempt; anything else is a verdict reached on the request itself, and
     * settles all of them.
     */
    private settleWholeBatchError(
        items: QueuedMutation[],
        error: Error & { code?: string },
        shardKey: string | undefined,
        authToken: null | string,
    ): { requeue: QueuedMutation[]; stop: boolean } {
        if (error instanceof TransportError || (error.code !== undefined && this.shouldRequeueReplayFailure(error, authToken))) {
            this.noteReplayRetryDelay(shardKey, error, authToken);

            return { requeue: this.keepUnexhaustedAmbiguousWrites(items, error), stop: true };
        }

        for (const item of items) {
            this.settleReplayTerminal(item, error);
        }

        return { requeue: [], stop: false };
    }

    /**
     * Split an over-large batch chunk in half and replay each half, preserving
     * FIFO order. Recurses through {@link replayBatched}, so a chunk keeps halving
     * until it fits (or reaches one write, which is then the server's verdict to
     * give). A `stop` on the first half leaves the second unsent and queued.
     */
    private async replayBatchedHalves(
        items: QueuedMutation[],
        shardKey: string | undefined,
        authToken: null | string,
    ): Promise<{ requeue: QueuedMutation[]; stop: boolean }> {
        const middle = Math.ceil(items.length / 2);
        const first = await this.replayBatched(items.slice(0, middle), shardKey, authToken);

        // A retried write in the first half holds the second back too, as between chunks:
        // sending on would let writes issued behind it commit first.
        if (first.stop || first.requeue.length > 0) {
            return { requeue: [...first.requeue, ...items.slice(middle)], stop: true };
        }

        const second = await this.replayBatched(items.slice(middle), shardKey, authToken);

        return { requeue: [...first.requeue, ...second.requeue], stop: second.stop };
    }

    /**
     * Demux a `/_lunora/rpc-batch` reply back onto the queued writes it replayed,
     * in input order. Each slot's envelope classifies its write the same way
     * {@link replaySequential} does: a success confirms the optimistic layer
     * against the echoed `commitCursor`; a coded application verdict is terminal;
     * a failure {@link shouldRequeueReplayFailure} keeps, or a slot the server
     * never returned, is returned for the caller to re-queue.
     *
     * A slot whose `error` key holds no readable envelope is in the same position
     * as one the server never returned — nothing came back about that entry that
     * can be read as a verdict — so it is kept, not settled.
     * @returns the writes that must be re-queued (kept slots), in input order
     */
    private settleReplayBatchSlots(
        items: QueuedMutation[],
        results: { body?: RpcEnvelopeBody; id?: number }[],
        shardKey: string | undefined,
        authToken: null | string,
        responseHeaders: Headers,
    ): QueuedMutation[] {
        const bySlot = indexReplaySlots(results);
        const requeue: QueuedMutation[] = [];
        let accepted = false;
        let refused = false;

        for (const [index, item] of items.entries()) {
            const verdict = replaySlotVerdict(bySlot.get(index), responseHeaders);

            switch (verdict.kind) {
                case "committed": {
                    accepted = true;
                    this.settleReplaySuccess(item, verdict.value, verdict.commitCursor);

                    break;
                }
                case "errored": {
                    refused ||= isAuthReplayFailure(verdict.error);

                    if (this.shouldRequeueReplayFailure(verdict.error, authToken) && !this.spendsLastReplayAttempt(item, verdict.error)) {
                        this.noteReplayRetryDelay(shardKey, verdict.error, authToken);
                        requeue.push(item);
                    } else {
                        this.settleReplayTerminal(item, verdict.error);
                    }

                    break;
                }
                case "unanswered": {
                    // The server never returned this slot. It may or may not have committed,
                    // so retry under the same `mutationId` (idempotent). Over a socket that
                    // stays open no reconnect will flush it, so schedule the retry here.
                    const unanswered = withResponseHeaders(unreadableSlotError(), responseHeaders);

                    if (this.spendsLastReplayAttempt(item, unanswered)) {
                        this.settleReplayTerminal(item, unanswered);

                        break;
                    }

                    this.noteReplayRetryDelay(shardKey, unanswered, authToken);
                    requeue.push(item);

                    break;
                }
                default: {
                    accepted = true;
                    this.settleReplayUndecodable(item, verdict.error, verdict.commitCursor);
                }
            }
        }

        // Re-armed once the whole batch is classified, and only if no slot was
        // refused: re-arming between slots would notify twice for one credential.
        if (accepted && !refused) {
            this.noteCredentialAccepted(authToken);
        }

        return requeue;
    }
}

export { LunoraClient };
export type {
    ActionCallOptions,
    ClientDebugShard,
    ClientDebugSnapshot,
    ClientDebugSubscription,
    MutationCallOptions,
    MutationSettledEvent,
    ReplayCredential,
    ReplayIdentityVerdict,
    SyncStatus,
};
