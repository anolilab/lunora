import type { FunctionReference } from "../../../shared/function-reference";

export type { ArgsOf, FunctionReference, ReturnOf } from "../../../shared/function-reference";

/**
 * The `onlineOnly` option a call to the function reference `F` may take. A
 * function with a `v.sensitive` argument is emitted as `… & { readonly sensitive:
 * true }`, and is always online-only: its arguments never reach the offline queue,
 * the outbox or a persistence adapter. For it the option may be omitted or `true`;
 * `false` is a type error. Every other reference is unchanged.
 */
export type OnlineOnlyOption<F> = F extends { readonly sensitive: true } ? { onlineOnly?: true } : unknown;

/**
 * Typed reference to an HTTP-SSE stream route (`httpRoute.<verb>(path).stream()`)
 * emitted by `@lunora/codegen` as `httpStreams.<namespace>.<name>`.
 *
 * Distinct from {@link FunctionReference}: this is the **HTTP-SSE route stream**
 * (opened with `fetch` + `ReadableStream` against the route's own URL), not the
 * WS procedure stream (`kind: "stream"`). At runtime it carries the HTTP verb
 * and the route path; the phantom marker carries the chunk / searchParams /
 * params types so `httpStream` (and the framework hooks over it) infer the
 * chunk type end-to-end.
 */

/**
 * A typed reference to a `defineRoom` room, as the generated `rooms` object carries
 * it. At runtime it is the room's name; the phantom marker carries its message type,
 * so `connectRoom(rooms.chat, …)` types `onMessage` and `send` from the room itself.
 */
export interface RoomRef<Message = unknown> {
    /**
     * Phantom marker carrying the room's message type for inference. Never present
     * at runtime.
     */
    readonly __lunoraRoomMessage?: Message;
    /** The room's name, which the shard routes on (`room:<name>`). */
    readonly name: string;
}

export interface HttpStreamRef<Chunk = unknown, SearchParams = unknown, Params = unknown> {
    /**
     * Phantom marker carrying the `Chunk`/`SearchParams`/`Params` type
     * parameters for inference. Never present at runtime; declared in a
     * covariant (output) position so a concrete reference stays assignable to
     * a widened one.
     */
    readonly __lunoraHttpStream?: { chunk: Chunk; params: Params; searchParams: SearchParams };
    /** HTTP verb the route binds to (uppercased), e.g. `"GET"`. */
    readonly method: string;
    /** The route path as declared, e.g. `/api/tokens/:id` — `:name` segments are filled from `params`. */
    readonly path: string;
}

/**
 * The call-side args of an HTTP-SSE stream route: `:name` path params plus URL query params.
 */
export interface HttpStreamCallArgs<SearchParams = unknown, Params = unknown> {
    /** Values for the route path's `:name` segments. */
    params?: Params;
    /** URL query params, appended to the request URL (undefined entries are skipped). */
    searchParams?: SearchParams;
}

/**
 * Extract the chunk type from a {@link HttpStreamRef}.
 */
export type HttpStreamChunkOf<R> = R extends HttpStreamRef<infer Chunk, infer _S, infer _P> ? Chunk : never;

/**
 * Extract the call-side args type from a {@link HttpStreamRef}.
 */
export type HttpStreamArgsOf<R> = R extends HttpStreamRef<infer _C, infer S, infer P> ? HttpStreamCallArgs<S, P> : never;

export type Unsubscribe = () => void;

/**
 * Serializable result of `preloadQuery`. Produced on the server during SSR,
 * embedded in the rendered HTML, then handed to `usePreloadedQuery` on the
 * client so the first render shows the server value with no loading flash
 * before a live subscription attaches. Every field survives `JSON.stringify`.
 */
export interface Preloaded<T = unknown> {
    readonly __lunoraPreloaded: true;
    readonly args: Record<string, unknown>;
    readonly functionPath: string;
    readonly shardKey?: string;
    readonly value: T;
}

/**
 * Pluggable storage for the `x-d1-bookmark` value used to provide
 * read-your-writes between a mutation and subsequent queries.
 */
export interface BookmarkStorage {
    get: () => string | null;
    set: (value: string | null) => void;
}

export interface ReconnectOptions {
    initialDelayMs?: number;
    jitter?: boolean;
    maxDelayMs?: number;
}

/** Which durable-storage operation failed, passed to {@link OfflineQueueOptions.onPersistenceError}. */
export type PersistenceOperation = "append" | "clear" | "load" | "remove" | "replace";

/** Context handed to a persistence-error handler. */
export interface PersistenceErrorContext {
    readonly error: unknown;
    /** The mutation id involved, when the failing op was scoped to one (`append`/`remove`). */
    readonly mutationId?: string;
    readonly operation: PersistenceOperation;
}

export interface OfflineQueueOptions {
    maxItems?: number;

    /**
     * Invoked when a {@link PersistenceAdapter} call rejects (e.g. IndexedDB quota
     * exceeded). Without a handler, failures are logged via `console.warn` so they
     * are never fully silent. Note: a failed `append` means the write is queued in
     * memory but NOT durable — it will not survive a reload.
     */
    onPersistenceError?: (context: PersistenceErrorContext) => void;

    /**
     * Queue mutations issued before a shard's first successful WebSocket
     * connect (defaults to `false`). The standard behaviour (`LunoraClient`'s
     * `mutation()`) queues only when the targeted shard has been connected at
     * least once (`wasEverConnected`), so the registry / resubscribe handshake
     * has run. Set this to `true` for offline-first apps that want to enqueue
     * writes on the very first session before the WS is up.
     */
    queueBeforeFirstConnect?: boolean;
}

/**
 * Encryption for persisted records ({@link LunoraClientOptions.encryption}). The app owns the key:
 * where it comes from (a passkey-wrapped key, a platform keystore, a key derived from a user secret)
 * is its decision, and so is rotating or discarding it.
 */
export interface PersistenceEncryption {
    /**
     * Resolve the AES-GCM `CryptoKey` (usages `encrypt` and `decrypt`). Called once per hydrate and once
     * per persisted write, never cached by the client, so a rotated key takes effect on the next write.
     * A rejection, or a key that does not open a stored record, drops that record. Return a key that is
     * specific to the signed-in user when several people share a device profile, so a previous user's
     * leftovers fail to open.
     */
    getKey: () => CryptoKey | Promise<CryptoKey>;
}

/**
 * One AES-GCM sealed record. The ciphertext is bound, through the authenticated data, to its storage
 * key, its store and its `persistenceVersion`, so it opens only where and as it was written.
 */
export interface SealedEnvelope {
    /** Ciphertext with the 128-bit tag appended, base64. */
    ct: string;
    /** Format marker, `lunora.enc.v1`. */
    fmt: string;
    /** The fresh random 96-bit IV of this write, base64. */
    iv: string;
}

/**
 * Serializable shape of an offline mutation, durably stored by a
 * {@link PersistenceAdapter} so queued writes survive a reload/crash. The live
 * `resolve`/`reject` callbacks of an in-flight `QueuedMutation` are *not*
 * persisted — a restored mutation is replayed with no original awaiter.
 */
export interface PersistedMutation {
    args: Record<string, unknown>;

    /**
     * The CDC cursor this write was composed against, persisted so a replay —
     * including one after a reload, days later — is still judged against what its
     * author could actually see. Consumed only by `.dropStalePatches()` tables.
     *
     * Persisting it is the entire point of the feature. Re-deriving a baseline at
     * replay time would read the cursor the client has ADVANCED to while the write
     * sat in the queue, which is the newer state the write must be compared
     * against — so the stale write would always look fresh and always clobber.
     *
     * Absent on records written by older client versions, and on a client with no
     * live subscription to take a cursor from; both replay with no baseline, which
     * applies the write unchanged.
     */
    baselineSeq?: number;

    /**
     * The client id that queued this write, persisted so a replay after a reload
     * lands in the SAME server-side dedup namespace it was issued under. The
     * standalone client's own `clientId` is minted per session, so replaying under
     * the live one would miss the `__idempotency` row for an anonymous caller and
     * re-run a write the server already committed. Absent on records written by
     * older client versions, which replay under the live id.
     */
    clientId?: string;
    functionPath: string;
    id: string;

    /**
     * Issuing identity fingerprint, persisted so a hydrated write replays only
     * under the identity that queued it (`null` = queued while signed out).
     * Absent on records written by older client versions, which replay under
     * the ambient identity for back-compat.
     */
    identity?: string | null;

    /**
     * Where this write falls in the order it was issued, persisted so a reload replays by
     * issue order and not by the order the appends landed: an append that was rejected and
     * retried lands behind writes issued after it, and replaying it last would let it
     * overwrite them. An adapter stores it verbatim; one that drops unknown fields falls
     * back to the order `load()` returns. Absent on records written by older client
     * versions, which are restored first, in the order `load()` returned them.
     */
    issueSeq?: number;

    /**
     * Set only by the encryption layer ({@link LunoraClientOptions.encryption}). The sensitive fields
     * (function path, arguments, shard key, identity, client id, baseline) are inside it, and
     * `functionPath` / `args` here are empty placeholders. An adapter stores it verbatim and keeps
     * `id` and `version` readable.
     */
    sealed?: SealedEnvelope;
    shardKey?: string;

    /**
     * App/schema version stamped at enqueue (from `LunoraClientOptions.persistenceVersion`).
     * On hydrate, a record whose `version` doesn't match the current one is dropped
     * and purged rather than replayed — so a write persisted by an older deploy
     * (with a now-changed function signature) can't replay against the new schema.
     * Absent when no `persistenceVersion` is configured (no version gating).
     */
    version?: string;
}

/**
 * Durable store for the offline mutation queue. The default client keeps the
 * queue in memory; supplying an adapter (e.g. `createIndexedDbPersistence`)
 * makes queued writes survive a page reload. Implementations must preserve FIFO
 * (enqueue) order in `PersistenceAdapter.load`.
 *
 * Replay semantics are at-least-once: a mutation is removed only after the
 * server confirms (or rejects) it, so a crash between commit and `remove` can
 * replay it again on the next load.
 */
export interface PersistenceAdapter {
    /** Append a mutation to durable storage (called on enqueue). */
    append: (mutation: PersistedMutation) => Promise<void>;
    /** Drop every persisted mutation (e.g. on logout). */
    clear: () => Promise<void>;
    /** Load all persisted mutations in the order they were appended — called once at startup. The queue re-orders them by `issueSeq`. */
    load: () => Promise<PersistedMutation[]>;
    /** Remove a mutation by id once it has been replayed (resolved or rejected). */
    remove: (id: string) => Promise<void>;

    /**
     * Overwrite an already-persisted mutation IN PLACE, keeping its position in
     * FIFO order. Used when a queued write's identity stamp is rewritten after a
     * sign-in / sign-out.
     *
     * Must be atomic: a `remove` + `append` pair has a window where a process
     * stop leaves the mutation in no durable store at all, and the in-memory
     * entry has already advanced, so a reload loses the write outright. It also
     * moved the record to the BACK of the queue, replaying it out of the order
     * it was issued in. Implementations do the whole swap under one transaction
     * (or one serialized blob write).
     *
     * A mutation whose id is not present is left alone — the record was drained
     * concurrently and re-inserting it would replay a settled write.
     */
    replace: (mutation: PersistedMutation) => Promise<void>;
}

/**
 * One write handed to an {@link OutboxSink}. Mirrors {@link PersistedMutation}
 * plus the custom-mutator identity (`clientId`/`mutationId`/`idempotencyKey`)
 * the durable outbox needs to dedupe and watermark replays.
 */
export interface OutboxMutation {
    args: Record<string, unknown>;

    /**
     * The CDC cursor this write was composed against — see
     * {@link PersistedMutation.baselineSeq}, whose contract this mirrors.
     *
     * A sink MUST persist it and hand it back unchanged on replay. This is the
     * canonical statement of that rule for the durable path; every other site
     * that carries the field points here. Re-deriving one at replay time reads
     * the cursor the client has since advanced to — the newer state the write is
     * supposed to be judged against — so a stale write always looks fresh and
     * always clobbers.
     *
     * `undefined` when the client has no live subscription to take a cursor from,
     * which replays the write unchanged.
     */
    baselineSeq?: number;

    /** The id of the client that queued the write; its replay is sent under it, not under the replaying client's. */
    clientId: string;
    functionPath: string;

    /**
     * `${clientId}:${randomId}`, or the caller's own `mutationId` when it passed
     * one (an `importRows` chunk) — sent as `x-lunora-mutation-id` so a replay is
     * server-idempotent. Random rather than counted: a stable `clientId` recurs
     * across reloads and tabs, and a counted key would recur with it.
     */
    idempotencyKey: string;
    /** Issuing identity fingerprint (`null` = signed out); drives the sink's identity guard. */
    identity: string | null;
    /** Monotonic per-client mutation id, backing the server `__client_watermark`. */
    mutationId: number;

    /**
     * Roll this write's optimistic patch back. The sink's owner invokes it when
     * the replay reaches a PERMANENT verdict (a coded rejection, an identity
     * drop) — never on a transient failure it will retry, and never on success.
     *
     * Without it a rejected replay leaves its predicted value on screen until an
     * unrelated frame or a reload: the client drops the layer when it hands the
     * write over (it cannot cursor-confirm through this path) and has no other
     * signal that the write died. Absent when the write carried no optimistic
     * update, and safe to ignore — a sink that never calls it behaves as before.
     */
    onRejected?: () => void;
    shardKey?: string;

    /**
     * The client's `persistenceVersion` when the write was queued; a sink MUST persist it beside the
     * write. Replaying a record whose version no longer matches (see
     * `LunoraClient.isPersistedVersionStale`) would send it against a schema it was not written for,
     * so the sink drops it and reports `OFFLINE_VERSION_STALE` instead. Absent when the client does
     * not gate by version.
     */
    version?: string;
}

/**
 * Pluggable durable outbox seam. When set on {@link LunoraClientOptions.outbox},
 * the client delegates offline write durability + at-least-once replay to this
 * sink instead of its built-in {@link PersistenceAdapter}-backed `OfflineQueue`.
 * `@lunora/db` supplies the blessed implementation (`createExecutorOutboxSink`,
 * backed by the TanStack `OfflineExecutor`); the interface itself is
 * dependency-free so `@lunora/client` stays TanStack-free.
 */
export interface OutboxSink {
    /**
     * Persist and schedule a write for replay. Rejects with an
     * `OFFLINE_QUEUE_OVERFLOW`-coded error when the sink's cap is exceeded, so
     * the caller can surface back-pressure to the issuing mutation, and with an
     * `OutboxDeclinedError` when it cannot store the write durably right now, in
     * which case the client keeps the write in its built-in offline queue.
     */
    enqueue: (mutation: OutboxMutation) => Promise<void>;

    /**
     * Whether the sink still holds writes that have not replayed. The client
     * consults this before sending a fresh mutation live, so a new write can
     * never overtake an older one the sink is still holding (a write deferred
     * because its identity isn't re-confirmed yet is held indefinitely, with
     * nothing for the client's flush barrier to wait on).
     *
     * Optional: a sink that cannot answer never engages the ordering gate, so
     * such a sink behaves exactly as before.
     */
    pending?: () => boolean;
}

/**
 * One persisted query result in the durable read cache (Pillar 2). Keyed in the
 * store by `shardKey + functionPath + argsKey`; the record carries everything
 * needed to render offline on reload and to resume the live subscription.
 */
export interface CachedQuery {
    /** Fingerprint of the claims the value was read under (see `SubscriptionState.serverClaims`), replayed as `sinceClaims`. */
    claims?: string;

    /**
     * Token-hash fingerprint of the bearer the value was cached under, when the
     * entry was written by the identity the client currently advertises.
     *
     * The second half of the identity gate, and the half that makes the cache
     * usable at all for a bearer-token app. `identity` settles on the resolved
     * subject (`subj:<id>`) once the session resolves, but on the NEXT reload
     * every adapter can only offer the stored token first — the subject arrives
     * a round trip later, and offline it never arrives at all. Matching the
     * credential the entry was written under is what lets the seed happen before
     * (or without) that round trip. Absent when signed out, or when the value
     * arrived over a socket authenticated as someone else.
     */
    credential?: string;

    /**
     * Issuing identity fingerprint (same shape the offline queue stamps). A
     * cached value only hydrates when it matches the current identity, so a
     * signed-out cache never leaks into a new session.
     *
     * `null` = cached by a client that had no subject to name — an app with no
     * auth at all, or one the server answered "no session" to. It is never
     * written while a session resolve is in flight, because a `null` written
     * there belongs to a user the client was about to name, and every
     * unidentified session would match it.
     */
    identity: string | null;

    /**
     * Set only by the encryption layer ({@link LunoraClientOptions.encryption}): the whole entry is
     * inside it, and `identity` / `value` here are placeholders. `ts` and `version` stay readable for
     * the LRU index and the version gate.
     */
    sealed?: SealedEnvelope;

    /**
     * The `cursor` high-watermark this value reflects, replayed as `sinceSeq`
     * on reconnect so the server can resume instead of re-snapshotting. Absent
     * when the value predates CDC / no cursor was advertised.
     */
    serverCursor?: number;

    /**
     * The CDC `epoch` the `serverCursor` belongs to, replayed as `sinceEpoch`
     * on reconnect so the server only resumes when the client is still on the
     * same changelog timeline. Absent when no epoch was advertised.
     */
    serverEpoch?: string;

    /** Wall-clock millis the value was written — drives LRU eviction. */
    ts: number;

    /** The full query result last seen from the server. */
    value: unknown;

    /**
     * App/schema version stamped when persisted (from `LunoraClientOptions.persistenceVersion`).
     * A cached value whose `version` doesn't match the current one is not hydrated —
     * so a result of a now-changed shape from an older deploy can't render. Absent
     * when no `persistenceVersion` is configured (no version gating).
     */
    version?: string;
}

/**
 * Where a live query's current value came from.
 *
 * `loading`: no value held yet. `cached`: a value from the durable read cache (an earlier
 * session) that no server frame has confirmed since; `cachedAt` is when that entry was written,
 * in epoch millis. `complete`: a server frame answered the query this session.
 *
 * The status describes the value, not the link: it stays `complete` across a plain reconnect
 * (read `connectionStatus` / `syncStatus` for liveness) and goes back to `loading` only when the
 * value is dropped (a credential change). A reload starts over at `cached`.
 */
export type QueryProvenance = { readonly status: "loading" } | { readonly cachedAt?: number; readonly status: "cached" } | { readonly status: "complete" };

/** A stored read-cache row: the {@link CachedQuery} plus the key it is stored under. */
export interface StoredQuery extends CachedQuery {
    key: string;
}

/**
 * Durable store for the client read cache (Pillar 2): query results survive a
 * reload so reads hydrate from disk and render immediately while the socket
 * reconnects. Opt-in via {@link LunoraClientOptions.queryCache}; omit to keep
 * reads in memory only (today's behaviour). Mirrors {@link PersistenceAdapter}'s
 * shape over the same IndexedDB plumbing.
 */
export interface QueryCacheAdapter {
    /** Drop every cached query (e.g. on logout / identity change). */
    clear: () => Promise<void>;
    /** Load every cached query — called once at startup to hydrate reads. */
    load: () => Promise<StoredQuery[]>;
    /** Upsert one cached query by key (called when a subscription value advances). */
    put: (key: string, entry: CachedQuery) => Promise<void>;
    /** Remove one cached query by key. */
    remove: (key: string) => Promise<void>;
}

/**
 * Resolves a WebSocket credential (`wsToken` or `wsTicket`) fresh at every
 * (re)connect, so a short-lived credential is re-minted rather than held.
 * May return the value synchronously or as a Promise; returning `undefined`
 * connects without one. A thrown error / rejected Promise fails that connect
 * attempt, and the client retries with its normal reconnect backoff.
 */
export type WsTokenProvider = () => Promise<string | undefined> | string | undefined;

/** What the client lends a local replica: the identity it advertises and whether this tab persists. */
export interface LocalReplicaHost {
    /** The identity the client holds now: a fingerprint, or `null` for signed out. */
    fingerprint: () => string | null;
    /** Whether this tab writes the replica back: the cross-tab leader, or any tab when tabs are not coordinated. */
    isWriter: () => boolean;
    /** Whether the identity may still change by an answer in flight: a `null` fingerprint is then not yet "signed out". */
    unresolved: () => boolean;
}

/**
 * The client's end of a local replica, returned by {@link LocalReplicaStorage.connect}. Declared structurally so
 * `@lunora/client` never imports `@lunora/replica`, whose `ClientReplica` fits it.
 *
 * `reconcile` is required: the client calls it when an identity settles without a token change (a session probe, a
 * named subject), and a port that lacks it is refused with a `TypeError` when the client is constructed. A custom
 * port written before it existed must add it; there is no fallback.
 */
export interface LocalReplicaPort {
    /** Persist what is pending and close; the file is kept. The client does not wait for it. */
    close: () => void;
    /** The server confirmed `value` as the full result of `key`. `undefined` withdraws it: the replica then holds no rows for `key`. */
    confirmed: (key: string, value: unknown) => void;
    /** The identity the client held was retired (sign-out, user switch, or a claims change): erase its replica and open the next. */
    identityRetired: () => void;
    query: <T = Record<string, unknown>>(sql: string, params?: ReadonlyArray<unknown>) => T[];
    /** The identity the client holds may have settled (a session probe answered, a subject was named): open its replica. */
    reconcile: () => void;
    /** Opt `key` in; throws when it would share a table with a different argument set. `confirmedValue` is the value the query already holds. */
    register: (key: string, functionRef: { __lunoraRef: string }, confirmedValue?: unknown) => void;
    release: (key: string) => void;
    /** The rows confirmed for exactly the query `key` (a function plus its arguments and shard), or `undefined` when the replica holds none for it. */
    rows: (key: string, functionRef: { __lunoraRef: string }) => unknown[] | undefined;
    subscribe: (listener: () => void) => () => void;
    whenReady: () => Promise<void>;
}

/** Durable storage for the local replica, partitioned by identity: what `createSnapshotStorage` from `@lunora/replica/storage` returns. */
export interface LocalReplicaStorage {
    connect: (host: LocalReplicaHost, options?: { tables?: Record<string, { primaryKey?: string }>; version?: string }) => LocalReplicaPort;
}

/** {@link LunoraClientOptions.localReplica}. */
export interface LocalReplicaOptions {
    /** Where the replica lives: a `createSnapshotStorage(...)` from `@lunora/replica/storage`. */
    storage: LocalReplicaStorage;

    /** Primary-key column of a mirrored table, when it is not `id`. Keys are the `fn_<function>` table names. */
    tables?: Record<string, { primaryKey?: string }>;
}

export interface LunoraClientOptions {
    /**
     * Base path the worker mounts better-auth at, used by the client's
     * `getCurrentUser()` to reach the `get-session` route. Defaults to
     * `/api/auth` (matching `@lunora/auth`'s `DEFAULT_AUTH_BASE_PATH`).
     */
    authBasePath?: string;

    /**
     * Whether sockets present the `setAuthToken` bearer on the upgrade. Turn it on
     * when the session is a bearer and not a cookie on the API's origin — an
     * external identity provider's JWT (Clerk, WorkOS, …) or a cross-origin API.
     *
     * A browser cannot set `Authorization` on a WebSocket, so the bearer is
     * offered as a `Sec-WebSocket-Protocol` entry (`lunora.bearer.<base64url>`),
     * never in the URL; the worker reads it for `resolveIdentity` only.
     * `@lunora/react-native` turns this on by default on native, where the bearer
     * also rides an `Authorization` header (the header wins).
     *
     * A sign-in from signed-out then reconnects the shard sockets cold. A
     * refreshed bearer for the same user is handed to the open shard sockets in
     * place (`POST /_lunora/ws/reauth`); one the server will not take bounces them
     * warm, so the server sees the current token either way.
     * The default `false` keeps cookie-session sockets (and their live values)
     * alone.
     */
    authTokenOnUpgrade?: boolean;
    bookmarkStorage?: BookmarkStorage;

    /**
     * Stable per-client id backing the custom-mutator watermark. Sent on the
     * `connect` envelope (so the server can scope this client's
     * `__client_watermark`) and stamped onto every {@link OutboxMutation} the
     * {@link LunoraClientOptions.outbox} sink persists, where it prefixes the
     * idempotency key and names the client a replay is sent as. The `@lunora/db` path
     * persists a stable id alongside the outbox and passes it here; omit for the
     * standalone client, which generates an ephemeral per-session id.
     */
    clientId?: string;

    /**
     * Default app context sent in the `connect` envelope right after each socket
     * opens, forwarded to the server's `onConnect`/`onDisconnect` lifecycle hooks
     * as `event.context`. A per-shard context registered via
     * `setConnectionContext` overrides this for that shard. Omit when no lifecycle
     * hook needs connection context.
     */
    connectionContext?: Record<string, unknown>;

    /**
     * Fail-fast timeout (ms) for opening a subscription WebSocket. If the
     * handshake doesn't complete within this window — a hung dev proxy or a cold
     * worker that never upgrades — the client force-closes the socket and routes
     * through its normal reconnect/backoff (surfacing `offline` status) instead
     * of leaving the live channel silently stuck on the browser's much longer
     * default. Does not affect HTTP queries/mutations (those never ride the WS).
     * Defaults to 10000 (10s); set to `0` (or negative) to disable.
     */
    connectTimeoutMs?: number;

    /**
     * When `true`, tabs sharing the same origin (and the same signed-in identity)
     * coordinate via BroadcastChannel so only one tab — the "leader" — opens
     * WebSocket connections to the server. Reduces simultaneous WS connections,
     * bandwidth, and cross-tab state drift. Requires `BroadcastChannel`
     * (browser-only); silently ignored otherwise. Defaults to `false`.
     *
     * **The channel is one-directional: leader → follower.** The leader
     * broadcasts the values, errors, checkpoints and connection status of the
     * subscriptions *it* holds; there is no frame with which a follower can ask
     * the leader for anything.
     *
     * `subscribe` works on a follower and is how the relay delivers: the
     * registration is what the leader's broadcast key is matched against, so a
     * follower sees a value while the leader independently holds the same
     * `(fn, args, shardKey)`.
     *
     * Nothing else is served, because the leader broadcasts nothing for it and a
     * follower cannot ask. `subscribeShape` and `acquireConnectionContext` are
     * inert on a follower — framework code (`@lunora/db`'s shape sync, every
     * `usePresence` adapter) calls them from an effect the app cannot opt out
     * of, so throwing would unwind the tab rather than degrade one feature.
     * `whisper`, `whisperSubscribe`, `setConnectionContext` and `stream` are
     * only ever called by app code, which can handle a failure, so those throw
     * `NOT_IMPLEMENTED` rather than returning a handle that never fires. (The
     * brief window every tab spends claiming leadership at startup is not a
     * follower state: a lone tab self-promotes and its registered subscriptions
     * are sent then.) HTTP surfaces — `query`, `mutation`, `action`, the offline
     * queue's replay — are unaffected on every tab.
     *
     * So: enable this when your tabs run the SAME app views over plain
     * `subscribe`, and leave it off if tabs can sit on different routes or you
     * use shapes, whispers, streams, or connection context.
     */
    crossTabSync?: boolean;

    /**
     * Encrypt what the client persists: the offline write queue, the read cache, and the
     * `@lunora/db` outbox when `defineCollections` is given this client. Opt-in; omitted, records
     * are stored as before.
     *
     * The app supplies the key (see {@link PersistenceEncryption}); the framework never generates,
     * stores or derives one. With it set, a record that cannot be decrypted (a rotated key, another
     * user's key, tampering) or that was written before encryption was on is dropped, never replayed,
     * and a queued write settles as `rejected` with the code `OFFLINE_DECRYPT_FAILED` on
     * `onMutationSettled` (and on `onWriteRejected` for the `@lunora/db` outbox); a cached read is
     * not hydrated, and `onQueryCacheUnreadable` hears of its removal. A write the key cannot seal is not written at all.
     *
     * Protects against reading the device profile off disk. It does not protect against code running
     * in the page or app, which can call `getKey` itself. The replica SQLite mirror is not encrypted.
     * Needs `crypto.subtle` with AES-GCM and SHA-256, which React Native's Hermes does not ship.
     */
    encryption?: PersistenceEncryption;

    fetch?: typeof fetch;

    /**
     * Interval (ms) between keepalive pings sent on each open subscription
     * socket. The server answers them via the Durable Object's hibernation
     * auto-response WITHOUT waking the DO, so an idle socket stays alive across
     * hibernation without a billable wakeup. Defaults to 30000 (30s); set to
     * `0` (or a negative value) to disable the heartbeat entirely.
     */
    heartbeatIntervalMs?: number;

    /**
     * When `true` and a `queryCache` is active, React's `useQuery` holds its
     * TanStack query disabled until the durable cache has finished loading
     * (`whenReady()`), so its first enabled render can seed the cached value
     * instead of issuing an HTTP read that the cache would immediately
     * overwrite. Defaults to `false`.
     *
     * It is ONLY React's `useQuery` that defers — the Vue, Svelte, Solid and
     * Angular hooks subscribe at mount regardless of this flag, and so does
     * React's own subscription registry. They do not need the gate: a
     * subscription opened before the load completes is seeded by the load
     * itself, so a cached value reaches the first subscriber either way.
     *
     * Requires `queryCache` to be set (not `false`); silently ignored otherwise.
     */
    hydrateOnStart?: boolean;

    /**
     * How long (ms) a live query stays subscribed, holding its latest value, after its last
     * consumer detaches, before the client sends `unsubscribe`. A consumer that attaches again
     * inside the window is handed the held value at once, with provenance `complete`, and no new
     * `subscribe` frame goes out: leaving a screen and coming back no longer shows `loading` or
     * `cached` and no longer re-seeds from the network. A per-call `keepWarmMs` on `subscribe`
     * (and on each framework hook) overrides it, and the longest window any consumer asked for wins.
     *
     * Defaults to `0`, which unsubscribes at once. Each warm query keeps one of its socket's
     * subscription slots, so the window is bounded by {@link LunoraClientOptions.maxWarmQueries}
     * per socket, and a warm query yields its slot to a new subscribe once the socket is full.
     * A warm query is dropped when the identity changes and when the client closes.
     *
     * Roughly 30000 suits an app whose users move between a few screens; it is not the default
     * because a held subscription keeps its server work running, and an app that mounts many
     * distinct queries should size it with that in mind.
     */
    keepWarmMs?: number;

    /**
     * A local SQLite replica of the queries that opt in with `subscribe(..., { mirror: true })`, kept per
     * signed-in identity and readable with `LunoraClient.localQuery` while offline. Omit it and the
     * client behaves as before, and imports nothing of the replica.
     *
     * The replica shows **confirmed server state only**: an optimistic write appears in it after the
     * server frame that confirms it, so a write lags in `localQuery` by a round trip (and, offline, until
     * reconnect). It is plain SQLite on the device and is not encrypted. The option is rejected inside a
     * Cloudflare Worker, which is not a client target.
     * @experimental
     */
    localReplica?: LocalReplicaOptions;

    /**
     * How many warm queries ({@link LunoraClientOptions.keepWarmMs}) one shard socket holds. A
     * query warmed past it evicts the one that has been warm the longest. Defaults to `8`; the
     * socket allows 32 subscriptions in all, so this leaves the rest to mounted queries.
     */
    maxWarmQueries?: number;

    offlineQueue?: OfflineQueueOptions;

    /**
     * Called once for each read-cache row that was removed because it could not be used under
     * {@link LunoraClientOptions.encryption}: `"plaintext"` for a row that is not a sealed record (written
     * before encryption was on) and `"undecryptable"` for a sealed one that does not open (rotated or
     * another user's key, tampering, a `getKey` that rejects). It carries the reason only, never the row's
     * key or value. Runs while the cache loads (with `hydrateOnStart`, before `whenReady()` resolves), and a throw is swallowed.
     * A row the store refuses to delete is reported again on the next load. Never called without
     * `encryption`, or when nothing was removed. A dropped offline write is reported through
     * `onMutationSettled` instead.
     */
    onQueryCacheUnreadable?: (event: { reason: "plaintext" | "undecryptable" }) => void;

    /**
     * Durable outbox seam for offline writes. When supplied (the `@lunora/db`
     * path wires `createExecutorOutboxSink`), offline mutations are delegated to
     * the sink and the built-in {@link PersistenceAdapter}-backed `OfflineQueue`
     * is bypassed, so a db app has exactly one durable write path. Omit for the
     * standalone client, which keeps using {@link LunoraClientOptions.persistence}.
     */
    outbox?: OutboxSink;

    /**
     * Durable store for the offline mutation queue. Tri-state — an explicit
     * {@link PersistenceAdapter} is used as-is; `false` opts out (the queue stays
     * in memory, lost on reload); omitted (the default) auto-probes a durable
     * IndexedDB store when the `indexedDB` global is present (browsers), otherwise
     * in-memory, so SSR/Node/React-Native keep the in-memory behaviour and only
     * environments that can persist do. Pass `createAsyncStoragePersistence()` on
     * React Native.
     */
    persistence?: false | PersistenceAdapter;

    /**
     * App/schema version stamped onto every persisted queued write and cached
     * read. Bump it on a breaking change to a function signature or query shape:
     * on the next boot, persisted writes / cached reads stamped with a different
     * version are dropped (and purged) rather than replayed / hydrated against the
     * new schema. Omit to disable version gating (records are never invalidated by
     * version).
     *
     * **Adoption is itself an invalidation event:** records written before you set
     * `persistenceVersion` carry no version, so the first boot after enabling it
     * purges all currently-queued offline writes (and cached reads) as stale. Adopt
     * it on a build where that clean slate is acceptable — typically the same
     * breaking deploy you're protecting against — not purely speculatively.
     *
     * Each dropped queued write settles as `rejected` with the code `OFFLINE_VERSION_STALE` on
     * `onMutationSettled` (and on `@lunora/db`'s `onWriteRejected` for its outbox), so the app can
     * tell the user. Hydrate starts as soon as the client is constructed, so these events can come before
     * any listener exists: the first `onMutationSettled` listener the client keeps is handed them, a turn after it
     * registers (up to the first hundred), so a listener added in a framework effect after the first render still hears
     * them. A `@lunora/db` outbox write is not held this way. A downgrade drops writes too — any difference counts.
     */
    persistenceVersion?: string;

    /**
     * HTTP polling fallback for live queries on a network that refuses WebSocket
     * upgrades (a corporate proxy, a captive portal).
     *
     * One-shot `query`/`mutation`/`action` calls already ride HTTP POST, so such a
     * network does not break them — it breaks reactivity, and only that. After a
     * run of connect attempts that never reach `open`, the client re-runs each
     * subscribed query over the batch-RPC endpoint on an interval and reports
     * `"polling"` from the client's `connectionStatus()`.
     *
     * It is a degradation, not a second transport: shapes (`@lunora/db`
     * collections), durable streams and whispers have no request/response form to
     * re-run and stay unavailable until a socket opens. Freshness is bounded by
     * the interval, and each tick costs a full re-run of every subscribed query.
     *
     * Defaults to polling every 5s after 3 consecutive failed opens. Set
     * `intervalMs: 0` to disable it and keep the historical behaviour (live
     * queries simply stop moving).
     */
    pollingFallback?: {
        /** Consecutive connect attempts that must fail to reach `open` first. Default 3; `0` disables. */
        afterFailedAttempts?: number;
        /** Poll cadence in ms. Default 5000; `0` disables. */
        intervalMs?: number;
    };

    /**
     * Durable store for the read cache (Pillar 2). When active, query results
     * are persisted as their subscriptions advance and hydrated on construction
     * so a reload renders cached data before the socket reconnects, then resumes
     * the live subscription from the persisted cursor. Tri-state — an explicit
     * {@link QueryCacheAdapter} is used as-is; `false` opts out (reads stay in
     * memory only); omitted (the default) auto-probes IndexedDB exactly like
     * {@link LunoraClientOptions.persistence}.
     */
    queryCache?: QueryCacheAdapter | false;
    reconnect?: ReconnectOptions;

    /**
     * Close the subscription sockets once the tab has been hidden this many milliseconds, and reopen them
     * the moment it is visible again. Off by default: a hidden tab keeps receiving, which is what unread
     * counts and notifications rely on. Turn it on for a dashboard or an admin view nobody watches in the
     * background, where an idle socket per tab is the cost.
     *
     * While released, a subscription keeps its place: its cursor survives, so the return resumes where it
     * stopped when the server can, and re-seeds when it cannot. Writes go over HTTP and
     * `connectionStatus()` reads `"idle"`, not `"offline"`. A socket is kept open while a stream, a room,
     * a whisper topic, presence (`connectionContext`) or a queued write needs it, and always when
     * `crossTabSync` is on, since another tab may be reading through this one. A new subscription, stream
     * or queued write on a released socket reopens it at once. Browser tabs only; a no-op without a `document`.
     * A value above 2_147_483_647 (the longest a timer holds) is read as off.
     */
    releaseHiddenAfterMs?: number;

    /**
     * Deadline (ms) for one HTTP RPC round trip (`query`, `mutation`, a replayed
     * write), covering the response body as well as the connection. A request
     * that stalls past it fails with a retryable `TransportError` — and a durable
     * write is re-queued under the same `mutationId` — instead of freezing every
     * write queued behind it on the shard. `action` is exempt: it may legitimately
     * run for longer. Defaults to 30000 (30s); set to `0` (or negative) to disable.
     */
    rpcTimeoutMs?: number;
    url: string;

    /**
     * How long (ms) `client.wake()` waits for any frame from an open socket before it gives that socket up and
     * opens a new one. The browser's `online` event runs the same probe. Defaults to 5000 (5s); set to `0` (or
     * negative) to make `wake()` only cut short the reconnect delay of a socket that is waiting to retry.
     */
    wakeProbeTimeoutMs?: number;
    WebSocket?: typeof WebSocket;

    /**
     * The short-lived ticket appended to the WebSocket URL as `?token=…`. Only
     * an ephemeral admin sub-token belongs here, minted by
     * `POST /_lunora/admin/ws-token`; the server authorizes `__lunora_admin__:*`
     * subscriptions from it. A ticket lapses after its TTL, so a static master
     * token must never be used here: the server refuses it in the URL.
     *
     * Pass a {@link WsTokenProvider} to re-mint on every (re)connect, including
     * the one that follows a lapsed ticket.
     */
    wsTicket?: string | WsTokenProvider;

    /**
     * The session credential. It is sent in the `connect` frame of every shard
     * socket and never in the WebSocket URL, because a URL is logged by every
     * proxy and edge on the way (protocol §6). The server matches it against
     * `LUNORA_WS_BEARER`; a socket that does not present a match is closed.
     *
     * Pass a {@link WsTokenProvider} to resolve it fresh at every (re)connect, so
     * a rotated session is picked up on the next connect.
     */
    wsToken?: string | WsTokenProvider;
    wsUrl?: string;
}

/** Wire envelope sent on `POST /_lunora/rpc`. */
export interface RpcEnvelope {
    args?: Record<string, unknown>;

    /**
     * Stable per-client identifier (custom-mutator push path). Pairs with
     * {@link RpcEnvelope.mutationId} to form `idempotencyKey` and scope the
     * server `__client_watermark`. Absent on plain `client.mutation` calls.
     */
    clientId?: string;
    functionPath: string;

    /**
     * Idempotency key (`${clientId}:${mutationId}`) for the custom-mutator push
     * path, mirrored into the `x-lunora-mutation-id` header. Absent on plain
     * `client.mutation` calls.
     */
    idempotencyKey?: string;

    /**
     * Monotonic per-client mutation id (custom-mutator push path), backing the
     * server-side per-client watermark: `id <= watermark` is a replay (skipped),
     * `id == watermark + 1` runs authoritatively, `id > watermark + 1` halts the
     * batch so the client resends from `watermark + 1`. Absent on plain
     * `client.mutation` calls.
     */
    mutationId?: number;
    shardKey?: string;
}

/**
 * Wire response from the shard's `/rpc` endpoint (forwarded by the runtime). A
 * watermarked custom-mutator push additionally carries `lastMutationId` — the
 * highest per-client sequence the DO has applied — which the client uses to keep
 * its `clientSeq` generator monotonic across reloads (see `LunoraClient.callMutator`).
 * A plain mutation on a CDC shard carries `commitCursor` — the cursor the write
 * committed at — which gates the drop of a per-call optimistic layer.
 */
export type RpcResponseBody =
    | { error: { code: string; data?: unknown; message: string } }
    | { commitCursor?: number; lastMutationId?: number; result: unknown };

/** Subscription protocol — client → server. */
export interface ClientSubscribeMessage {
    id: string;

    /**
     * `sinceSeq` is the persisted `cursor` high-watermark the client last saw
     * for this shard (Pillar 1b resume). Present only when a durable
     * {@link QueryCacheAdapter} restored a cached value with a cursor; the
     * server replies with a lightweight `resume` frame instead of a full
     * snapshot when nothing the query reads changed since it. Absent on a
     * first-time subscribe.
     */
    query: { args?: Record<string, unknown>; functionPath?: string; sinceClaims?: string; sinceEpoch?: string; sinceSeq?: number; table?: string };
    type: "subscribe";
}

export interface ClientUnsubscribeMessage {
    id: string;
    type: "unsubscribe";
}

/**
 * One-shot control frame sent right after the socket opens. Registers the
 * connection's app `context` (e.g. `{ roomId, sessionId }`) with the server and
 * fires the `onConnect` lifecycle hooks; the same context is replayed to
 * `onDisconnect` when the socket drops.
 */
export interface ClientConnectMessage {
    /**
     * Wire behaviours this client can handle that an older one cannot, so the
     * server can use them without breaking clients that can't. The client sends
     * its `CLIENT_CAPABILITIES`; see `shared/page-result.ts` for why one must be
     * announced rather than assumed. Omitting it is always safe.
     */
    caps?: ReadonlyArray<string>;

    /**
     * Stable per-client id (persisted alongside the outbox). Lets the server
     * scope this connection's `__client_watermark` so custom-mutator pokes can
     * echo the right per-client `lastMutationId`. Omitted by clients that don't
     * use custom mutators.
     */
    clientId?: string;
    context?: Record<string, unknown>;
    id: string;

    /**
     * The session credential (protocol §6). A gated server checks it against
     * `LUNORA_WS_BEARER`. Set from the client's `wsToken` and never placed in the
     * socket URL.
     */
    token?: string;
    type: "connect";
}

/**
 * Subscribe to a declarative **shape** — server-side partial replication scoped
 * by `shardBy` + the shape's predicate + RLS. The client sends the shape *name*
 * + validated `args`; the server resolves the trusted `where` (identity/RLS
 * `baseWhere` the client can't forge) and streams the matching rowset, then live
 * {@link ServerPokePartMessage} diffs. `id` namespaces the subscription and is
 * echoed as `shapeId` on every poke part.
 */
export interface ClientShapeSubscribeMessage {
    id: string;
    shape: { args?: Record<string, unknown>; name: string };

    /**
     * Resume from this checkpoint (the `__cdc_log` cursor the client last
     * applied for this shape). When absent or below the server's retained floor
     * (`minCdcSeq`), the server re-seeds with a full insert-poke instead of a
     * delta.
     */
    sinceCheckpoint?: number;

    /**
     * The {@link ServerPokePartMessage.checkpointSig} the shard sent with the checkpoint, echoed unchanged. The shard
     * resumes only from a checkpoint whose signature verifies for this socket's claims and this shape; without one it
     * sends the full membership.
     */
    sinceCheckpointSig?: string;

    /**
     * The CDC epoch {@link ClientShapeSubscribeMessage.sinceCheckpoint} belongs
     * to. A mismatch (forked changelog timeline) forces a full re-seed even when
     * the cursor is numerically in range.
     */
    sinceEpoch?: string;
    type: "shape_subscribe";
}

/** Cancel a shape subscription started with the same `id`. */
export interface ClientShapeUnsubscribeMessage {
    id: string;
    type: "shape_unsubscribe";
}

export interface ClientAckMessage {
    id: string;
    type: "ack";
}

/**
 * Start a streaming query. The id namespaces a fresh stream and is echoed on
 * every {@link ServerChunkMessage} the server pushes back. Cancel a running
 * stream by sending a {@link ClientUnsubscribeMessage} with the same id —
 * subscription and stream id-spaces share the cancel channel; the prefix
 * (`sub_*` vs `stream_*`) keeps the local registries searchable.
 */
export interface ClientStreamMessage {
    /**
     * Run generation the {@link ClientStreamMessage.sinceChunk} watermark
     * belongs to: the `generation` stamp carried by the chunk frames this
     * client already received, echoed back on a resume. The server refuses to
     * splice a different run's tail onto the held prefix — a mismatch fails
     * with `STREAM_INTERRUPTED` instead. Omitted on a first attach.
     */
    generation?: number;
    id: string;
    query: { args?: Record<string, unknown>; functionPath: string; shardKey?: string };

    /**
     * Resume watermark: the highest chunk `seq` this client already received.
     * Only meaningful for a stream the server declared `durable` — the run
     * replays everything after it and then continues live, which is what turns
     * a reconnect into a resume instead of a lost generation. Omitted on a
     * first attach.
     *
     * Named `sinceChunk`, not `sinceSeq`, because a subscribe envelope already
     * carries a `query.sinceSeq` meaning the CDC cursor.
     */
    sinceChunk?: number;
    type: "stream";
}

/**
 * Join or leave a whisper `topic` — an app-chosen ephemeral channel scoped to a
 * shard. While joined, the client receives every {@link ServerWhisperMessage}
 * other members broadcast to the topic.
 */
export interface ClientWhisperSubscribeMessage {
    topic: string;
    type: "whisper_subscribe" | "whisper_unsubscribe";
}

/**
 * Broadcast ephemeral `data` to the topic's other members on the shard. The
 * payload is relayed verbatim with no server-side persistence (no SQLite/CDC
 * write) — for typing indicators, live cursors, presence pings. The sender does
 * not receive its own whisper.
 */
export interface ClientWhisperMessage {
    data?: unknown;
    topic: string;
    type: "whisper";
}

export type ClientMessage =
    | ClientAckMessage
    | ClientConnectMessage
    | ClientShapeSubscribeMessage
    | ClientShapeUnsubscribeMessage
    | ClientStreamMessage
    | ClientSubscribeMessage
    | ClientUnsubscribeMessage
    | ClientWhisperMessage
    | ClientWhisperSubscribeMessage;

/** Subscription protocol — server → client. */
export interface ServerDataMessage {
    /**
     * The `__cdc_log` high-watermark covered by this frame (Pillar 1b). The
     * client persists it as the query's `serverCursor` and replays it as
     * `sinceSeq` on the next reconnect. Absent on shards that never enabled CDC.
     */
    cursor?: number;
    data?: unknown;
    delta?: unknown;

    /**
     * On the last frame of a delta run, the fields beside `page` of a paginated value (`isDone`, `continueCursor`), when
     * the change moved any. They replace the held ones as a whole. Sent only to a client that announced `pageEnvelope`.
     */
    envelope?: unknown;
    /** The CDC epoch this frame's cursor belongs to (see {@link CachedQuery.serverEpoch}). */
    epoch?: string;

    id: string;

    /**
     * The highest custom-mutator `mutationId` from this client the server has
     * now applied (the per-client `__client_watermark`). Echoed so the client's
     * outbox can drop confirmed pending mutations and let TanStack DB collapse
     * the matching optimistic overlay. Absent on shards without custom mutators.
     */
    lastMutationId?: number;

    /** Set on every frame of a delta run except its last; the client holds those until the run ends. */
    more?: boolean;
    type: "data" | "delta";
}

/**
 * Lightweight resume acknowledgement (Pillar 1b): the server determined that
 * nothing the subscription reads changed since the client's `sinceSeq`, so it
 * skips re-sending the snapshot. The client keeps its cached value and only
 * advances `serverCursor` to `cursor`.
 */
export interface ServerResumeMessage {
    cursor?: number;
    /** The CDC epoch this resume's cursor belongs to (see {@link CachedQuery.serverEpoch}). */
    epoch?: string;
    id: string;
    /** Per-client custom-mutator watermark (see {@link ServerDataMessage.lastMutationId}). */
    lastMutationId?: number;
    type: "resume";
}

/**
 * Settled acknowledgement for a **list** subscription: a write touched one of
 * the subscription's read tables but produced a byte-identical result, so the
 * server suppressed the data frame. Sent ONLY to a `@lunora/db` custom-mutator
 * client (one that announced a `clientId`, hence has a server-side
 * `__client_watermark`) so its optimistic list overlay drops even when no data
 * frame arrives. Plain `useQuery` subscribers never receive it, and an older
 * client safely ignores the unknown frame.
 */
export interface ServerSettledMessage {
    cursor?: number;
    /** The CDC epoch this settled frame's cursor belongs to (see {@link CachedQuery.serverEpoch}). */
    epoch?: string;
    id: string;

    /**
     * The highest custom-mutator `mutationId` from this client the server has
     * now applied (the per-client `__client_watermark`). Forwarded to a
     * collection's `onCheckpoint` so it can drop the overlay for the confirmed
     * write whose result didn't change this list.
     */
    lastMutationId?: number;
    type: "settled";
}

export interface ServerErrorMessage {
    error?: unknown;
    id?: string;
    message?: string;
    /** The whisper topic a refusal is about; whisper frames carry no id. */
    topic?: string;
    type: "error";
}

export interface ServerAckMessage {
    id: string;
    type: "ack";
}

export interface ServerCompleteMessage {
    id: string;
    type: "complete";
}

/** One frame of a streaming query — `data` carries the user-yielded chunk. */
export interface ServerChunkMessage {
    data: unknown;

    /**
     * Generation stamp of the **durable** run this chunk belongs to. The client
     * stores it beside {@link ServerChunkMessage.seq} and echoes it as
     * {@link ClientStreamMessage.generation} on a resume, so the server can
     * tell a genuine resume from an attempt to splice onto a different run
     * under the same key. Absent on an ephemeral stream.
     */
    generation?: number;
    id: string;

    /**
     * Monotonic position of this chunk within a **durable** run, starting at 1.
     * The client stores the last one it saw and replays it as
     * {@link ClientStreamMessage.sinceChunk} when the socket comes back. Absent
     * on an ephemeral stream, which has nothing to resume from.
     */
    seq?: number;
    type: "chunk";
}

/**
 * An ephemeral whisper relayed from another member of `topic` on the same shard
 * (AnyCable-style whispering). `data` is the sender's payload verbatim; `from`
 * is the sender's verified user id when known (absent for an anonymous sender).
 * Never persisted server-side.
 */
export interface ServerWhisperMessage {
    data: unknown;
    from?: string;
    topic: string;
    type: "whisper";
}

/**
 * The shard processed a `whisper_subscribe` for a live (non-room) `topic` on this socket. It is sent
 * whether or not the join was admitted, so it carries no authorization signal. A client that must
 * publish or receive only once its membership took effect waits for it. A room join gets no ack.
 */
export interface ServerWhisperSubscribedMessage {
    topic: string;
    type: "whisper_subscribed";
}

/**
 * A server live publish to a WebSocket member granted `stream` on `topic`. Server-only:
 * a peer's whisper never carries this type, so a `live` frame is always the server's.
 * `data` is the published payload, the same as the SSE `live` event.
 */
export interface ServerLiveMessage {
    data: unknown;
    stream: string;
    topic: string;
    type: "live";
}

/**
 * The error a WebSocket live subscription's `onError` receives: a grant the shard refused (`status` 403, 409, 429…) or ended
 * (`code` `"REVOKED"`), or a topic that keeps its recent messages (`code` `"LIVE_RETENTION_SSE_ONLY"`).
 */
export interface LiveSocketSubscribeError {
    /**
     * `"REVOKED"` when the server ended a grant that was open (`ctx.live.revoke`), with `status` `403`.
     * `"LIVE_RETENTION_SSE_ONLY"` when the topic keeps its recent messages, which an SSE connection replays and a socket cannot, with `status` `400`.
     * Absent on any other refusal at subscribe time.
     */
    code?: "LIVE_RETENTION_SSE_ONLY" | "REVOKED";
    /** The reason the server gave for a revocation, or what to follow a retained topic with instead, when it gave one. */
    message?: string;
    status: number;
    topic: string;
}

/**
 * The shard ended some of this socket's live grants (`ctx.live.revoke`). Server-only, like
 * {@link ServerLiveMessage}. `subscriptionIds` are the ids the client posted its grants under; a
 * client matches them by id, stream and topic. An older client drops the unknown frame, and its
 * next reconnect re-asks `onSubscribe`.
 */
export interface ServerLiveRevokedMessage {
    reason?: string;
    stream: string;
    subscriptionIds: string[];
    topic: string;
    type: "live_revoked";
}

/**
 * The user the shard authenticated this socket as, sent in reply to every
 * `connect` frame. `subject` is the resolved user id, or `null` when the socket
 * is anonymous. A cookie-session client reads it to learn who it is — a
 * sign-out or another user's sign-in changes nothing else it can see.
 *
 * `connectionId` names this socket to the live-stream control route, which grants
 * it live topics (see `LunoraClient.subscribeLiveTopic`). `whisperAck` is `true` when the
 * shard answers every live join with `whisper_subscribed`; a client waits for that answer
 * before it posts a grant, and posts at once when the flag is absent.
 */
export interface ServerIdentityMessage {
    /**
     * Fingerprint of the verified claims the socket is authenticated with. Opaque to the client, which only
     * hands it back as `sinceClaims` when it resubscribes from a cursor read under these claims.
     */
    claims?: string;
    connectionId?: string;

    /**
     * Milliseconds within which the socket must be re-authenticated through
     * `POST /_lunora/ws/reauth`, or the server closes it with `4005`. Present only
     * for an authenticated subscription socket.
     */
    revalidateMs?: number;

    subject: null | string;
    type: "identity";
    whisperAck?: boolean;
}

/**
 * One row-level change in a shape's replication stream — the wire form of the
 * DO's `__cdc_log` `CdcChange`. `insert`/`update` carry the post-image in
 * `value` (projected to the shape's `columns`); `delete` omits it, identifying
 * the removed row by `key` alone. The client applies these to its local
 * collection; an unknown `key` on a `delete` is a safe no-op (a row the client
 * never had in this shape).
 */
export interface RowOp {
    /** Row primary key (`_id`). */
    key: string;
    op: "delete" | "insert" | "update";
    /** Logical table the row belongs to. */
    table: string;
    /** Post-image document for insert/update; absent on delete. */
    value?: Record<string, unknown>;
}

/**
 * Opens a **poke** — an atomically-applied batch of shape diffs (Zero's poke
 * protocol). A `pokeStart` is followed by zero or more {@link ServerPokePartMessage}
 * frames and closed by exactly one {@link ServerPokeEndMessage}; the client
 * buffers every part and applies them in a single transaction at `pokeEnd`, so a
 * socket that drops mid-poke simply re-seeds on reconnect (no torn view).
 */
export interface ServerPokeStartMessage {
    /**
     * Poke-level fallback base, stamped by single-part senders. Per-shape
     * {@link ServerPokePartMessage.baseCheckpoint} takes precedence; this is what
     * a part without its own base falls back to.
     */
    baseCheckpoint?: number;
    /** CDC epoch this poke belongs to; a mismatch forces the client to re-seed rather than apply. */
    epoch?: string;
    /** Correlates this poke's `pokeStart`/`pokePart`/`pokeEnd` frames. */
    pokeId: string;
    type: "pokeStart";
}

/** One shape's slice of an in-flight poke: the row-ops to apply for `shapeId`. */
export interface ServerPokePartMessage {
    /**
     * The checkpoint this shape's view must be at for `rowsPatch` to splice on
     * cleanly. Per shape, because every shape on a socket has its own
     * delivered-through cursor. Absent when the server cannot name a base — the
     * gap check is then disarmed for this part, never guessed at.
     */
    baseCheckpoint?: number;

    /**
     * The shard's signature over the checkpoint this part's poke ends at, bound to the claims of the socket it went to
     * and to this shape. Opaque: store it beside the checkpoint and send it back as
     * {@link ClientShapeSubscribeMessage.sinceCheckpointSig}. Absent when the sender holds no signing key.
     */
    checkpointSig?: string;
    /** Per-client custom-mutator watermark carried with this slice (see {@link ServerSettledMessage.lastMutationId}). */
    lastMutationId?: number;
    pokeId: string;

    /**
     * `true` when `rowsPatch` is the shape's COMPLETE membership, not a diff (a
     * full seed or re-seed). The client MUST drop its current view for this shape
     * before applying: a seed is inserts-only, so merging it leaves any row that
     * left the shape while the client was disconnected on screen forever.
     *
     * Never inferred from an absent {@link ServerPokePartMessage.baseCheckpoint} —
     * most live poke paths legitimately carry no base.
     */
    reset?: boolean;
    /** Ordered row-level changes for this shape, applied in sequence at `pokeEnd`. */
    rowsPatch: RowOp[];
    /** The {@link ClientShapeSubscribeMessage.id} these row-ops belong to. */
    shapeId: string;
    type: "pokePart";
}

/**
 * Closes a poke: the client commits the buffered parts atomically and advances
 * its checkpoint to {@link ServerPokeEndMessage.checkpoint} (the `__cdc_log`
 * cursor high-watermark the view now reflects), replayed as `sinceCheckpoint` on
 * the next reconnect.
 */
export interface ServerPokeEndMessage {
    /** The `__cdc_log` cursor the view is at after applying this poke. */
    checkpoint?: number;
    /** CDC epoch the {@link ServerPokeEndMessage.checkpoint} belongs to. */
    epoch?: string;
    pokeId: string;
    type: "pokeEnd";
}

/**
 * Brackets the frames one write sends to this socket (`batchStart` … `batchEnd`).
 * Sent only to a client that announced `refreshBatch` on `connect`; the frames
 * between the two are applied together and their listeners notified once.
 */
export interface ServerBatchMessage {
    type: "batchEnd" | "batchStart";
}

export type ServerMessage =
    | ServerAckMessage
    | ServerBatchMessage
    | ServerChunkMessage
    | ServerCompleteMessage
    | ServerDataMessage
    | ServerErrorMessage
    | ServerIdentityMessage
    | ServerLiveMessage
    | ServerLiveRevokedMessage
    | ServerPokeEndMessage
    | ServerPokePartMessage
    | ServerPokeStartMessage
    | ServerResumeMessage
    | ServerSettledMessage
    | ServerWhisperMessage
    | ServerWhisperSubscribedMessage;

/**
 * The authenticated user as exposed client-side, mirroring better-auth's
 * `user` row (the `user` field of the `get-session` response). Kept minimal
 * and structural — only `id` is guaranteed; the rest are the common better-auth
 * fields, and the index signature carries any plugin-contributed extras.
 */
export interface User {
    readonly createdAt?: NullableTimestamp;
    readonly email?: null | string;
    readonly emailVerified?: boolean | null;
    readonly id: string;
    readonly image?: null | string;
    readonly name?: null | string;
    readonly [key: string]: unknown;
    readonly updatedAt?: NullableTimestamp;
}

/**
 * Per-job retry policy carried on a {@link ScheduleRecord}. Mirrors
 * `@lunora/scheduler`'s `RetryPolicy`; absent means the scheduler's defaults.
 */
export interface ScheduleRetryPolicy {
    /** Backoff growth across attempts. Default `"exponential"`. */
    backoff?: "exponential" | "linear";
    /** Base delay in milliseconds for the first retry. Default `30_000`. */
    baseMs?: number;
    /** Keep retrying instead of dead-lettering; the delay between attempts is clamped to 1 second .. 30 minutes. */
    forever?: boolean;
    /** Maximum number of dispatch attempts before dead-lettering. Default `5`. */
    maxAttempts?: number;
    /** Optional ceiling clamping the computed backoff delay. */
    maxMs?: number;
}

/**
 * One pending scheduled function, as returned by the worker's
 * `GET /_lunora/admin/scheduled` endpoint. The route is a byte-for-byte proxy of
 * the SchedulerDO's own `/list`, so this mirrors `@lunora/scheduler`'s
 * `ScheduleRecord` field-for-field — structurally, so the client carries no
 * dependency on it. `packages/client/__tests__/structural-mirrors.test.ts` fails
 * when the two drift.
 */
export interface ScheduleRecord {
    args: Record<string, unknown>;

    /**
     * Dispatch attempts already made. Absent (treated as 0) until the first
     * failure; on a dead-letter record it is the exhausted count (> the retry
     * budget). Surfaced so the studio can show how hard a job tried before it
     * was parked.
     */
    attempts?: number;

    /** The key every dispatch of this job is deduped on at its receiver (absent on a record scheduled before it was stored). */
    dedupKey?: string;

    /**
     * The scheduling user's dedup scope: 32 hex characters of an unsalted SHA-256 over their user id.
     * Not a secret: a reader who knows a user id can recompute it. Absent when no user scheduled the job.
     */
    dedupScope?: string;
    enqueuedAt: number;
    /** Why the job was dead-lettered. Set on a parked record. */
    error?: string;

    /** The due time a pooled job had before its full pool first re-armed it; `scheduledFor` then moves with each re-arm. */
    firstDueAt?: number;

    /**
     * The `ns:fn` path dispatched on fire. Absent when the job targets a durable
     * workflow/agent instead — exactly one of `functionPath` /
     * {@link ScheduleRecord.workflow} is set, so a view rendering a job's target
     * must fall back to `workflow` rather than assuming a path.
     */
    functionPath?: string;
    id: string;
    /** Scheduler/workpool instance the job was enqueued through. Absent for the default instance. */
    instanceName?: string;
    /** Logical workpool the job is routed to (concurrency-gated), when any. */
    pool?: string;
    /** Per-job retry policy; absent means the scheduler's built-in defaults. */
    retry?: ScheduleRetryPolicy;
    /** Never present here: the SchedulerDO strips it from every record it answers, since only its dispatch reads it. Kept so this full mirror matches the scheduler's type. */
    runOwner?: string;
    scheduledFor: number;

    /** Set when the job's args hold `v.sensitive` values: the scheduler answers them as `"[redacted]"`. */
    sensitive?: true;
    shardKey?: string;

    /**
     * The workflow/agent class name (its `ctx.exports` key) a fresh durable instance is started from
     * on fire (the {@link ScheduleRecord.args} become its `params`). Set instead
     * of {@link ScheduleRecord.functionPath}.
     */
    workflow?: string;
}

/**
 * Where a scheduled job is in its life. `succeeded` means its dispatch answered
 * 2xx (for a workflow/agent target: its instance started); `failed`, that it
 * exhausted its retry budget; `canceled`, that it was cancelled. Mirrors
 * `@lunora/scheduler`'s `ScheduledJobState`.
 */
export type ScheduledJobState = "canceled" | "failed" | "pending" | "running" | "succeeded";

/** A scheduled job with its lifecycle state, as `getScheduledJob` / `listScheduledHistory` return it. */
export interface ScheduledJobView extends ScheduleRecord {
    /** When the job reached its terminal state (epoch ms). Absent while `pending`/`running`. */
    completedAt?: number;
    state: ScheduledJobState;
}

/** Which scheduler instance an admin call addresses. */
export interface SchedulerInstanceOptions {
    /** A name from `listSchedulerInstances`. Omitted, the primary instance. */
    instance?: string;
}

/** One page of finished jobs, newest first, plus the cursor to the next older page, if any. */
export interface ScheduledHistoryPage {
    cursor?: string;
    records: ScheduledJobView[];
}

/** How one cron fire ended; `skipped` is a tick that did not run because the previous run was still going or the deployment was paused. Mirrors `@lunora/scheduler`'s `CronRunStatus`. */
export type CronRunStatus = "failed" | "skipped" | "succeeded";

/** One recorded fire of a code-defined cron job. Mirrors `@lunora/scheduler`'s `CronRunRecord`. */
export interface CronRunRecord {
    /** Run time in ms; `0` for a skipped tick. */
    durationMs: number;
    /** When the run finished, or when the tick was skipped (epoch ms). */
    endedAt: number;
    /** The thrown message of a `failed` run. */
    error?: string;
    /** The `cronJobs()` name. */
    name: string;
    /** Why a tick was `skipped`: the previous run still held the lease, or the deployment was paused. */
    reason?: "in-flight" | "paused";
    runId: string;
    /** Ticks of the same cron skipped while this run held the lease. */
    skipped: number;
    startedAt: number;
    status: CronRunStatus;
}

/** A cron run that holds its lease right now. Mirrors `@lunora/scheduler`'s `CronRunInFlight`. */
export interface CronRunInFlight {
    name: string;
    /** When the run last said it was still alive; the lease lapses fifteen minutes after this, or after `startedAt` when it never did. */
    renewedAt?: number;
    runId: string;
    /** Ticks skipped so far because this run was still going. */
    skipped: number;
    startedAt: number;
}

/** What `listCronRuns` returns: the runs in flight, and every recorded run newest first per job. */
export interface CronRunsResult {
    inFlight: CronRunInFlight[];
    runs: CronRunRecord[];
}

/** Whether the deployment is paused, as `getDeploymentPause` / `setDeploymentPause` return it. */
export interface DeploymentPauseStatus {
    paused: boolean;
    /** When the pause began (epoch ms). */
    pausedAt?: number;
    /** The operator's note. */
    reason?: string;
    /** `false` on a worker without a `schedulerDO`, which cannot be paused. */
    supported: boolean;
}

/**
 * One workpool's live backlog, as returned by the worker's
 * `GET /_lunora/admin/scheduled/status` endpoint. Mirrors `@lunora/scheduler`'s
 * `SchedulerPoolStatus` structurally so the client carries no dependency on it.
 */
export interface SchedulerPoolStatus {
    /** Jobs currently dispatched-but-not-yet-completed (the held concurrency slots). */
    inFlight: number;
    /** The pool's concurrency cap. */
    maxConcurrency: number;
    /** The logical workpool name. */
    name: string;
    /** Pending jobs routed to this pool but not yet dispatched. */
    queued: number;
}

/**
 * The app-level scheduler backlog, as returned by the worker's
 * `GET /_lunora/admin/scheduled/status` endpoint. `pools` is the per-pool
 * breakdown; `backlog` and `inFlight` are the app-wide sums of `queued` and
 * `inFlight` across every pool — the headline numbers for the studio SLO
 * view. Mirrors `@lunora/scheduler`'s `SchedulerStatus` structurally.
 */
export interface SchedulerStatus {
    /** Sum of every pool's `queued` count — the total pending backlog. */
    backlog: number;
    /** Sum of every pool's `inFlight` count — the total held concurrency slots. */
    inFlight: number;
    /** Per-pool backlog breakdown. */
    pools: SchedulerPoolStatus[];
}

/**
 * One shard's request volume, as returned by the worker's
 * `POST /_lunora/admin/shard-traffic` endpoint. The cross-shard traffic feed
 * the studio's `hot_shard` advisor lint consumes: `requests` is the shard's
 * lifetime dispatch total, `shardKey` the DO id name (`""` for the root shard).
 */
export interface ShardTrafficEntry {
    requests: number;
    shardKey: string;
}

/**
 * The whole-shard-set traffic distribution returned by the worker's
 * `POST /_lunora/admin/shard-traffic` endpoint. `shards` is one entry per live
 * shard (a failed shard surfaces with `requests: 0`); `ok`/`failed` count the
 * shards that returned vs. errored. Shaped to feed the advisor's `hot_shard`
 * lint after the studio tags each entry with its sharded function `group`.
 */
export interface ShardTrafficResult {
    failed: number;
    ok: number;
    shards: ShardTrafficEntry[];
}

/**
 * One object in the storage bucket, as returned by the worker's
 * `GET /_lunora/admin/storage` endpoint. Mirrors `@lunora/storage`'s
 * `R2ObjectLike` structurally.
 */
export interface StorageObject {
    customMetadata?: Record<string, string>;
    etag: string;
    httpMetadata?: { contentType?: string };
    key: string;
    size: number;

    /**
     * When the object was stored. R2 emits a `Date`, which JSON-serializes to an
     * ISO string over the wire; a mock may supply epoch ms — so consumers should
     * normalise via `new Date(uploaded)`. Absent if the backend didn't report it.
     */
    uploaded?: number | string;
}

/** One page of {@link StorageObject}s plus the cursor to fetch the next, if any. */
export interface StorageListPage {
    cursor?: string;
    objects: StorageObject[];
}

/**
 * One argument of a registered function, derived from its `v.*` validator by the
 * worker. A compact signature shape — enough to render a function's API without
 * the build-time codegen types.
 */
export interface FunctionArgumentDescriptor {
    /** Element validator kind for an `array` arg (one level), e.g. `string`. */
    element?: string;
    /** The (optional-unwrapped) validator kind, e.g. `string`, `id`, `object`. */
    kind: string;
    /** The argument name. */
    name: string;
    /** True when the arg is wrapped in `v.optional(...)`. */
    optional: boolean;
    /** True when the arg is marked `v.sensitive` — a secret the caller supplies, never queued offline. */
    sensitive?: true;
    /** Target table for an `id` arg (`v.id("table")`). */
    table?: string;
}

/**
 * One registered function, as returned by the worker's
 * `GET /_lunora/admin/functions` endpoint: its `<file>:<function>` path, which
 * client method (`query` / `mutation` / `action`) invokes it, and its argument
 * signature. `args` is absent on responses from an older worker.
 */
export interface FunctionDescriptor {
    args?: FunctionArgumentDescriptor[];
    kind: "action" | "mutation" | "query";
    /** The function's `.meta(...)`, wire-encoded (`decodeWire` restores it). Absent when it declares none, or from an older worker. */
    meta?: unknown;
    /** Set instead of `meta` when the declaration holds a value the wire codec cannot encode (a `RegExp`, a cycle). */
    metaUnencodable?: true;
    /** Set instead of `meta` when the function is registered lazily and only its loaded module can supply it. */
    metaUnloaded?: true;
    path: string;
}

// The admin wire-shape types `CronJobInfo` (cron-triggers tab), `VectorIndexSummary`
// + `VectorQueryMatch` (vector browser), and the KV browser types are owned by the
// runtime contract (`@lunora/runtime`, which defines the `/_lunora/admin/*` endpoints)
// and re-exported here for SDK consumers — a single source of truth, no hand-kept
// copies to drift. Type-only re-export, so no worker code reaches the browser SDK.
export type {
    AdminTokenIdentity,
    AdminTokenSummary,
    CreatedAdminToken,
    CronJobInfo,
    KvKeyEntry,
    KvKeyListResult,
    KvNamespaceSummary,
    KvValueResult,
    VectorIndexSummary,
    VectorQueryMatch,
} from "@lunora/runtime";
// The durable log-archive wire types, owned by `@lunora/runtime` (the reader) and
// re-exported here so the studio's `queryLogArchive` shares one source of truth.
export type { PipelineLogColumnMap, PipelineLogCursor, PipelineLogField, PipelineLogPage, PipelineLogQuery, PipelineLogRow } from "@lunora/runtime";

/** A `.global()` (D1-backed) table plus its row count, from `/_lunora/admin/global/tables`. */
export interface GlobalTableInfo {
    name: string;
    rowCount: number;
}

/** A window of rows from one global table, from `/_lunora/admin/global/table`. */
export interface GlobalTablePage {
    columns: string[];
    /** FK columns (local column → referenced table) for external tables with real `REFERENCES` constraints, from `PRAGMA foreign_key_list`. */
    refs?: Record<string, string>;
    rows: Record<string, unknown>[];
    total: number;
}

/**
 * One equality constraint a facet-value click adds to the global browser's view
 * (`column = value`). `value` is the raw stored scalar the facet returned, sent
 * as-is and bound server-side, so it never injects SQL. The server accepts only
 * `eq` on a top-level column and rejects `operator` or `path` values it cannot
 * compile, so the browser never silently gets an equality it did not ask for.
 */
export interface GlobalFilterClause {
    column: string;
    /** Must be absent or `"eq"`; the server rejects any other operator. */
    operator?: string;
    /** Must be absent or empty; the server rejects a nested path. */
    path?: string[];
    value: unknown;
}

/** One distinct value of a faceted global column with its row count, from `/_lunora/admin/global/facet`. */
export interface GlobalFacetValue {
    count: number;
    value: unknown;
}

/** Per-column distinct-value summary for the global browser, from `/_lunora/admin/global/facet`. */
export interface GlobalFacetResult {
    truncated: boolean;
    values: GlobalFacetValue[];
}

/** A nullable timestamp field as better-auth serializes it: epoch-ms, ISO string, or null. */
export type NullableTimestamp = null | number | string;

// --- Cloudflare Workflows observability (the `/_lunora/admin/workflows*` proxy) ---
// Wire shapes for the studio's workflow views. Mirror `@lunora/workflow`'s REST
// shapes (kept local like `ScheduleRecord`, so the browser SDK pulls in no
// worker/REST code); the proxy already normalizes Cloudflare's snake_case.

/** A workflow instance's lifecycle status. Mirrors Cloudflare's `InstanceStatus`. */
export type WorkflowInstanceStatus =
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

/** The lifecycle mutations the status endpoint accepts. */
export type WorkflowInstanceAction = "pause" | "restart" | "resume" | "terminate";

/** The instance a create call started: its id and the status it begins in. */
export interface WorkflowInstanceCreated {
    id: string;
    status: WorkflowInstanceStatus;
}

/** One row of the workflow-instances list. */
export interface WorkflowInstanceSummary {
    createdOn?: string;
    endedOn?: string;
    id: string;
    startedOn?: string;
    status: WorkflowInstanceStatus;
}

/** One durable step of an instance's execution timeline. */
export interface WorkflowStepDetail {
    /** 1-based attempt count (`> 1` means the step retried). */
    attempts?: number;
    end?: string;
    error?: unknown;
    name: string;
    output?: unknown;
    start?: string;
    success?: boolean;
    /** `step` / `sleep` / `waitForEvent` / … (Cloudflare's step `type`). */
    type?: string;
}

/** A workflow instance's full detail: summary plus params/output/error and the step timeline. */
export interface WorkflowInstanceDetail extends WorkflowInstanceSummary {
    error?: unknown;
    output?: unknown;
    params?: unknown;
    steps: WorkflowStepDetail[];
}

/** A page of workflow instances. */
export interface WorkflowInstancePage {
    /**
     * Whether workflow inspection is configured on the worker (a Cloudflare
     * account id + API token). `false` when the admin proxy reports it can't
     * inspect instances; omitted (treated as configured) otherwise. Lets a
     * caller render a "set credentials" state without a failed request.
     */
    configured?: boolean;
    instances: WorkflowInstanceSummary[];
    page: number;
    perPage: number;
    totalCount?: number;
}

// The auth wire-shape types (`AuthUser`/`AuthSession`/`AuthPage`/`AuthImpersonation`/
// `AuthCapabilities`) are owned by the runtime contract (`@lunora/runtime`, the
// package that defines the `/_lunora/admin/auth/*` endpoints) and re-exported here
// for SDK consumers — a single source of truth, no hand-kept copies. This is a
// type-only re-export, so no runtime/worker code is pulled into the browser SDK.
export type { AuthCapabilities, AuthConfigInfo, AuthImpersonation, AuthPage, AuthSession, AuthUser, AuthUserFieldSpec } from "@lunora/runtime";
