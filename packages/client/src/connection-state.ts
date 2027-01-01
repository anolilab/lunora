import type { PollingFallback } from "./polling-fallback";
import type { ReconnectCalculator } from "./reconnect";
import type { SubscriptionState } from "./subscription";
import type { ClientMessage, ServerMessage } from "./types";

type WSState = "idle" | "connecting" | "open" | "closed";

/** Whether writes reach the origin: over the socket, or over HTTP while polling. */
const isLiveStatus = (status: ConnectionStatus): boolean => status === "connected" || status === "polling";

/**
 * One WebSocket per shard key. Subscriptions and the writes they observe must
 * land on the same Durable Object, so each distinct `shardKey` gets its own
 * socket connected to `?shard=<key>` (the default shard uses no query param).
 * Reconnect backoff, offline-flush state, and the pending-unsubscribe buffer
 * are all per-connection so one shard dropping doesn't disturb the others.
 */
interface ShardConnection {
    /**
     * Fingerprint of the verified claims this socket is authenticated with, from its `identity` frame.
     * Stamped on a value read over it, so a later resume can say which claims the value was read under.
     */
    claims?: string;

    /**
     * The server-minted id of this socket, from its `identity` frame. Names the socket to the
     * live-stream control route. Reset on every new socket, like `identityConfirmed`.
     */
    connectionId?: string;

    /**
     * Fail-fast timer armed while the socket is `connecting`; cleared on `open`.
     * If the handshake doesn't complete within `connectTimeoutMs` (a hung proxy /
     * cold worker that never upgrades) it force-closes the socket and routes
     * through the normal disconnect/reconnect path, instead of leaving the live
     * channel silently stuck on the browser's much longer default WS timeout.
     */
    connectTimer: ReturnType<typeof setTimeout> | undefined;

    /** Active keepalive interval while the socket is open; cleared on disconnect/close. */
    heartbeatTimer: ReturnType<typeof setInterval> | undefined;

    /**
     * Frames held since this socket's `batchStart`, applied together at its `batchEnd`.
     * Dropped with the socket: nothing held was applied, so the reconnect's resume or
     * snapshot answers from the cursor before the batch.
     */
    heldFrames?: ServerMessage[];

    /**
     * The `LunoraClient.identityFingerprint` captured when this connection's
     * CURRENT socket was opened (`undefined` before the first attempt).
     *
     * A WebSocket credential is pinned in the upgrade URL and cannot be rotated
     * in place, so a `setAuthToken` that switches users leaves this socket
     * authenticated as the PREVIOUS one until `evictPreviousIdentitySession`
     * closes it. Frames can land in the gap before the close, or on a socket the
     * close could not reach.
     * Reading the live fingerprint when such a frame lands stamps the
     * previous user's data with the new user's identity; the durable read cache
     * (on by default in browsers) then hydrates it into the new session on the
     * next reload. Stamping what the SOCKET is authenticated as instead keeps
     * the cache's identity gate able to reject it.
     */
    identity?: string | null;

    /**
     * The server has answered this socket's `connect` with its identity (the user the
     * socket was authenticated as). Reset on every new socket: room sends wait for it.
     */
    identityConfirmed?: boolean;

    /**
     * The `LunoraClient.identityQuestions` id this connection's CURRENT
     * socket was upgraded under, when the cookie was its only subject (no ticket
     * or auth token held). The server takes the subject from the upgrade, and a
     * session credential sent in `connect` only clears the shared gate, so the
     * `identity` frame still describes the cookie session this client tracks.
     * `undefined` otherwise: the frame answers for the ticket or the auth token,
     * not for that cookie session, and is ignored.
     */
    identityQuestion?: number;

    /**
     * Armed (non-default shards only) when the last user of this shard lets go;
     * closes the connection if nothing has picked it up again by the time it
     * fires. See `LunoraClient.releaseIdleShard`.
     */
    idleTimer?: ReturnType<typeof setTimeout>;

    /**
     * Wall-clock time (`Date.now()`) of the most recently received frame on
     * this connection's socket — ANY frame, including the plain-string
     * `lunora-pong` keepalive reply, which never reaches `handleServerMessage`'s
     * JSON parsing. Reset on every `open` so a fresh (re)connect starts its
     * watchdog window clean. The heartbeat tick force-closes a socket that's
     * gone quiet for more than `heartbeatIntervalMs * 2.5` despite reporting
     * `wsState === "open"` — a half-open socket (a proxy that swallowed the
     * close, a hibernation edge case) that would otherwise never fire `close`
     * and silently stale every live query bound to it forever.
     */
    lastFrameAt: number;

    /**
     * Set while this tab is hidden and the client released the socket on purpose (see
     * `releaseHiddenAfterMs`). The connection record, its subscriptions and their resume cursors stay; no
     * reconnect is armed, and writes go over HTTP as they do for an idle-closed shard. Cleared when the tab
     * is visible again or anything needs the socket.
     */
    parked?: boolean;

    /** Stream-start frames buffered while the socket was (re)connecting. Flushed on `open`. */
    pendingStreams?: ClientMessage[];

    /** Unsubscribes that couldn't be sent while the socket was down, each tagged with its wire type so a shape sub is torn down as `shape_unsubscribe`, never the legacy `unsubscribe`. */
    pendingUnsubscribes: { id: string; type: "shape_unsubscribe" | "unsubscribe" }[];

    /** HTTP polling fallback for this shard's live queries (see `polling-fallback.ts`). */
    readonly polling: PollingFallback;

    /**
     * Names the connect attempt currently waiting on a credential provider. An
     * answer that arrives after its attempt timed out (or was superseded) no longer
     * holds this value and is dropped, instead of opening a socket on top of the
     * retry that replaced it.
     */
    providerAttempt?: symbol;

    /** Counts the socket's re-auth requests; only the latest one may act on its answer, so an older refusal cannot undo a newer success. */
    reauthAttempt?: number;
    /** A re-auth request is awaiting its answer: its answer re-arms the schedule, so a repeated identity frame must not. */
    reauthPending?: boolean;
    reconnect: ReconnectCalculator;

    reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    /**
     * The earliest time the hidden-tab release may take this socket: a delay of its own from the demand that
     * started it. The release timer is shared by every shard, so without it a socket opened on demand could be
     * released by a sweep that was armed for another shard, a fraction of its delay after it opened.
     */
    releaseNotBefore?: number;

    /**
     * Set when the hidden-tab release skipped this socket because it was still connecting. The tab has been
     * hidden for the whole delay by then, so the socket is released as soon as it opens. A socket opened later
     * on demand never carries it: it gets a delay of its own.
     */
    releaseOnOpen?: boolean;

    /** Subscriptions waiting their turn to be re-sent on this shard (see `RESUBSCRIBE_CONCURRENCY`). */
    resubscribeQueue: SubscriptionState[];

    /**
     * Subscription ids holding a pacing slot: their `subscribe` frame went out through the paced
     * resubscribe drain and nothing bearing the id has come back. Its size is the live concurrency
     * the drain meters against `RESUBSCRIBE_CONCURRENCY`. Each id's slot is freed by its watchdog in
     * `unackedWatchdogs`.
     */
    resubscribeSlots: Set<string>;

    /**
     * Set when the client's bounce-shard-sockets sweep retires this
     * connection's socket, and cleared when a new one is pinned in its place.
     *
     * `close()` returns before the `close` event fires, so for the rest of that
     * turn `conn.socket` still points at the retired socket and the
     * `conn.socket !== socket` guard every other late-frame check relies on
     * does not hold. A frame the previous identity's socket had already put on
     * the wire therefore reached `handleServerMessage` AFTER
     * `evictPreviousIdentitySession` had blanked the subscriptions, refilled
     * them and notified whoever was subscribed by then — the new user.
     *
     * Not `conn.identity !== identityFingerprint()`: that also fires on a plain
     * sign-in from signed-out, which deliberately leaves the socket open (no
     * previous identity to retire, and a reconnect on the most common auth
     * transition there is), and would then drop every frame on a live socket
     * nothing will ever replace.
     */
    retired?: boolean;

    /** The socket's revalidation window from its `identity` frame; `undefined` when it announced none. */
    revalidateMs?: number;

    /**
     * Re-auths the socket in place within the `revalidateMs` window its `identity` frame
     * announced; past that window the server closes it with `4005`. Cleared with the socket.
     */
    revalidateTimer?: ReturnType<typeof setTimeout>;

    /**
     * This socket has sent its room rejoins. Reset on every new socket: room sends wait for
     * it, so a send never reaches the server ahead of its `whisper_subscribe`.
     */
    roomsRejoined?: boolean;

    /**
     * The session credential this socket opened under, sent in its `connect` frame
     * (protocol §6) and never in the upgrade URL. Absent when the client holds none.
     */
    sessionToken?: string;

    /** `undefined` for the default shard (connects without a `shard` param). */
    readonly shardKey: string | undefined;
    socket: undefined | WebSocket;

    /**
     * Armed on `open`; resets the reconnect backoff if the socket is STILL open
     * when it fires. Cleared on disconnect/close.
     *
     * `open` is not proof — the upgrade is accepted before the credential is
     * read. The first inbound frame is not proof either for every client: a
     * server older than the `identity` reply sends nothing back for the
     * `connect` envelope, and the keepalive pong is
     * a plain string answered by the runtime without waking the DO, so a client
     * with no active subscription may receive no JSON frame at all.
     *
     * Surviving this window is the proof. A rejected credential arrives as a
     * `TOKEN_EXPIRED` frame and a 4001 close within a round trip, well inside
     * it, and that path clears this timer before it can fire.
     */
    stableTimer: ReturnType<typeof setTimeout> | undefined;

    /** The socket upgraded with an admin ticket, which its re-auth must present afresh: a ticket outlives the upgrade by a minute at most. */
    ticketed?: boolean;

    /**
     * Per subscription id, the one watchdog armed when its `subscribe` frame goes out. If the server
     * answers nothing for `RESUBSCRIBE_ACK_TIMEOUT_MS` it frees the id's pacing slot (if it holds one)
     * and re-sends the frame once, recovering a frame the server silently dropped. Cleared by the
     * first frame bearing the id and by every teardown of the socket.
     */
    unackedWatchdogs: Map<string, ReturnType<typeof setTimeout>>;

    /**
     * The bearer this socket is authenticated with, or `undefined` when it upgraded on the cookie session alone.
     * Pinned when the socket opens, and moved only when the server accepts a refreshed one in place: a later
     * bearer for the same subject does not reconnect it, so re-auth must present this, not the client's current one.
     */
    upgradeBearer?: string;

    wasEverConnected: boolean;

    /**
     * Whether this socket's `identity` frame advertised `whisperAck`: the shard answers every live
     * join with `whisper_subscribed`, so a live grant waits for that answer. An older shard omits it
     * and the grant is posted at once. Reset on every new socket, like `connectionId`.
     */
    whisperAck?: boolean;
    wsState: WSState;
}

/**
 * The subset of a connection's own state `openManagedSocket` (managed-socket.ts)
 * manages directly: the live socket (the identity-guard's comparand), the
 * fail-fast connect-timeout, and the keepalive heartbeat with its half-open
 * watchdog. `ShardConnection` satisfies this structurally, so the
 * shard socket passes itself straight through; `subscribeScheduledJobs`
 * constructs a small matching record so it inherits the same guarantees
 * instead of hand-rolling a second, divergent implementation.
 */
interface ManagedSocketState {
    connectTimer: ReturnType<typeof setTimeout> | undefined;

    /**
     * Ends the current socket the way the heartbeat does when it gives up on a silent one: the same teardown and
     * the same report to the owner, so its reconnect takes over. Set while the socket is open, so a probe has
     * nothing to act on before `open` or after the socket is gone.
     */
    giveUp?: () => void;
    heartbeatTimer: ReturnType<typeof setInterval> | undefined;
    lastFrameAt: number;

    /** The deadline of a running probe (see `probeManagedSocket`); cleared by the next frame and by every way the socket ends. */
    probeTimer?: ReturnType<typeof setTimeout>;
    socket: undefined | WebSocket;
}

/** Map a shard key to its connection-map key (the default shard uses `""`). */
const connectionKey = (shardKey: string | undefined): string => shardKey ?? "";

/**
 * Best-effort send over a shard's WS. Returns `true` when the message was
 * handed to the socket, `false` when the caller should queue it for the
 * next reconnect.
 */
const sendOn = (conn: ShardConnection, message: ClientMessage): boolean => {
    if (!conn.socket || conn.wsState !== "open") {
        return false;
    }

    try {
        conn.socket.send(JSON.stringify(message));

        return true;
    } catch {
        /* socket may have closed between checks; reconnect will handle it */
        return false;
    }
};

/** Send the stream-start frames queued while the socket was (re)connecting. */
const flushPendingStreams = (conn: ShardConnection): void => {
    if (!conn.pendingStreams || conn.pendingStreams.length === 0) {
        return;
    }

    const pending = conn.pendingStreams;

    // eslint-disable-next-line no-param-reassign -- mutate the shared ShardConnection state machine in place
    conn.pendingStreams = [];

    for (const message of pending) {
        sendOn(conn, message);
    }
};

/**
 * Aggregate live-socket health across every shard connection, for a UI status
 * indicator. `idle` = no socket opened yet, or every socket was released while the
 * tab is hidden (`releaseHiddenAfterMs`); `connecting` = at least one socket
 * is (re)connecting and none is open; `connected` = at least one socket is open;
 * `polling` = no socket would open, so live queries are being refreshed over HTTP
 * instead (see `polling-fallback.ts` — live but slower, and shapes
 * / streams / whispers are dark; mutations go over HTTP as they do while
 * connected); `offline` = sockets exist but all are down (between reconnect
 * attempts), and a poll could not reach the origin either.
 *
 * `polling` outranks `connecting`: while the fallback is running a reconnect is
 * still armed in the background, and reporting that attempt would flicker the
 * indicator between two states while data is in fact arriving on the slow path.
 *
 * One shard's status (`shardConnectionStatus`) uses the same values for that shard's
 * connection alone.
 */
type ConnectionStatus = "connected" | "connecting" | "idle" | "offline" | "polling";

/** One connection's {@link ConnectionStatus}, in the precedence the aggregate uses. */
const connectionStatusOf = (conn: ShardConnection): ConnectionStatus => {
    // A parked socket is closed on purpose, not down: `offline` would raise an app's connectivity banner.
    if (conn.parked === true) {
        return "idle";
    }

    if (conn.wsState === "open") {
        return "connected";
    }

    if (conn.polling.isPolling()) {
        return "polling";
    }

    return conn.wsState === "connecting" ? "connecting" : "offline";
};

/** The aggregate across connections: the first of these any connection reports, else `offline`. */
const AGGREGATE_STATUS_ORDER: ReadonlyArray<ConnectionStatus> = ["connected", "polling", "connecting"];

const sameShardStatuses = (a: Readonly<Record<string, ConnectionStatus>>, b: Readonly<Record<string, ConnectionStatus>>): boolean => {
    const keys = Object.keys(a);

    return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && a[key] === b[key]);
};

/**
 * Shared one-shot decoder for binary WS frames. `TextDecoder` is stateless for a
 * single `decode()` call, so a module-level singleton avoids allocating a fresh
 * decoder per inbound binary frame.
 */
const sharedDecoder: TextDecoder = new TextDecoder();

/** Decode a raw WS frame (string or binary) into text, or `undefined` if unsupported. */
const decodeServerFrame = (raw: unknown): string | undefined => {
    if (typeof raw === "string") {
        return raw;
    }

    if (raw instanceof ArrayBuffer) {
        return sharedDecoder.decode(raw);
    }

    return undefined;
};

export { AGGREGATE_STATUS_ORDER, connectionKey, connectionStatusOf, decodeServerFrame, flushPendingStreams, isLiveStatus, sameShardStatuses, sendOn };

export type { ConnectionStatus, ManagedSocketState, ShardConnection, WSState };
