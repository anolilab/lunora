import { LunoraError } from "@lunora/errors";

import { WS_KEEPALIVE_PING } from "./client-paths";
import type { ManagedSocketState } from "./connection-state";

/** Everything a connection attempt needs from the client, passed explicitly so the lifecycle has no hidden coupling to the class. */
interface ManagedSocketOptions {
    connectTimeoutMs: number;
    heartbeatIntervalMs: number;
    WebSocketImpl: typeof WebSocket | undefined;
}

/**
 * Clear a connection's keepalive timer and any running probe, if any. Every path that ends or replaces a socket
 * calls this, so a probe never outlives the socket it asks about. Safe to call repeatedly.
 */
const stopHeartbeat = (conn: ManagedSocketState): void => {
    if (conn.probeTimer !== undefined) {
        clearTimeout(conn.probeTimer);
        // eslint-disable-next-line no-param-reassign -- mutate the shared connection record to release the timer
        conn.probeTimer = undefined;
    }

    if (conn.heartbeatTimer !== undefined) {
        clearInterval(conn.heartbeatTimer);
        // eslint-disable-next-line no-param-reassign -- mutate the shared connection record to release the timer
        conn.heartbeatTimer = undefined;
    }
};

/**
 * Start the keepalive heartbeat on an open connection attempt. Each tick runs
 * the half-open watchdog: if no frame arrived within `heartbeatIntervalMs * 2.5`
 * (see {@link ManagedSocketState.lastFrameAt}) the socket is force-closed and
 * reported through `onWatchdogTrip`, so reconnect takes over instead of live
 * queries going stale. Otherwise it sends {@link WS_KEEPALIVE_PING}, which the
 * server auto-responds to without waking the DO. An interval of zero or less
 * disables it; an existing timer is cleared first so reconnects cannot leak.
 */
const startHeartbeat = (conn: ManagedSocketState, heartbeatIntervalMs: number, onWatchdogTrip: () => void): void => {
    stopHeartbeat(conn);

    if (heartbeatIntervalMs <= 0) {
        return;
    }

    // eslint-disable-next-line no-param-reassign -- store the timer on the shared connection record so stopHeartbeat can clear it
    conn.heartbeatTimer = setInterval(() => {
        if (!conn.socket) {
            return;
        }

        const { socket } = conn;

        // After a sleep this tick is overdue and the last frame looks ancient, whatever the peer is doing. A probe
        // started by `wake()` asks the peer itself, and its deadline ends it, so it decides.
        if (conn.probeTimer !== undefined) {
            return;
        }

        if (Date.now() - conn.lastFrameAt > heartbeatIntervalMs * 2.5) {
            try {
                socket.close();
            } catch {
                /* a stuck socket may throw on close — the report below still arms reconnect */
            }

            onWatchdogTrip();

            return;
        }

        try {
            socket.send(WS_KEEPALIVE_PING);
        } catch {
            // A send race against a closing socket is harmless — the close
            // handler will tear the heartbeat down.
        }
    }, heartbeatIntervalMs);
};

/**
 * Ask an open socket to prove it is alive now, rather than at the heartbeat's next tick: send a ping and, if no
 * frame of any kind arrives within `timeoutMs`, end the socket exactly as the heartbeat does when it gives up
 * (close it without waiting for a `close` event a dead peer may never send, and report through the same path).
 * `onGaveUp` runs after that report. A call while a probe runs shares it; one on a socket that is not open, or with
 * a timeout of zero or less, does nothing.
 */
const probeManagedSocket = (conn: ManagedSocketState, timeoutMs: number, onGaveUp: () => void): void => {
    const { giveUp, socket } = conn;

    if (timeoutMs <= 0 || socket === undefined || giveUp === undefined || conn.probeTimer !== undefined) {
        return;
    }

    try {
        socket.send(WS_KEEPALIVE_PING);
    } catch {
        // A send that throws means the socket is already going away; the deadline below ends it if it does not.
    }

    // eslint-disable-next-line no-param-reassign -- store the timer on the shared connection record so `stopHeartbeat` can clear it
    conn.probeTimer = setTimeout(() => {
        // eslint-disable-next-line no-param-reassign -- the deadline has passed, so the record holds no probe
        conn.probeTimer = undefined;

        if (conn.socket !== socket) {
            return;
        }

        try {
            socket.close();
        } catch {
            /* a stuck socket may throw on close — the report below still arms reconnect */
        }

        giveUp();
        onGaveUp();
    }, timeoutMs);
};

/**
 * Open ONE WebSocket connection attempt with a fail-fast connect timeout, an
 * identity guard and (once open) the keepalive heartbeat. The caller owns
 * reconnect scheduling from `onClose`.
 *
 * The identity guard is `conn.socket !== socket`, re-checked before every
 * action below. `conn.socket` is reassigned synchronously, before `open` can
 * fire, so a superseded attempt's late events are ignored. This ordering is
 * load-bearing.
 */
const openManagedSocket = (
    conn: ManagedSocketState,
    url: string,
    options: ManagedSocketOptions,
    handlers: {
        onClose: (event?: { code?: number; reason?: string }) => void;
        onMessage: (event: MessageEvent) => void;
        /** Optional: the scheduled-jobs socket has nothing to do on `open` (its backoff resets on the first payload frame, not here). */
        onOpen?: () => void;
        /** Subprotocols to offer on the handshake (the bearer-on-upgrade path). Omitted, the socket is built with the URL alone. */
        protocols?: string[];
    },
): void => {
    const { WebSocketImpl, connectTimeoutMs, heartbeatIntervalMs } = options;

    if (WebSocketImpl === undefined) {
        // Unreachable: every caller already checked `WebSocketImpl
        // !== undefined` before reaching here.
        throw new LunoraError("INTERNAL", "no WebSocket implementation available");
    }

    /* eslint-disable no-param-reassign -- mutate the shared connection state machine in place */
    const socket = handlers.protocols === undefined ? new WebSocketImpl(url) : new WebSocketImpl(url, handlers.protocols);

    conn.socket = socket;
    // A handle left by the previous socket must never be used on this one.
    conn.giveUp = undefined;

    /** Generic teardown shared by every disconnect trigger below (timeout, close, error): stop the heartbeat and release this attempt's identity slot so a later real event on this same socket is ignored. */
    const teardown = (): void => {
        stopHeartbeat(conn);
        conn.giveUp = undefined;

        if (conn.connectTimer !== undefined) {
            clearTimeout(conn.connectTimer);
            conn.connectTimer = undefined;
        }

        if (conn.socket === socket) {
            conn.socket = undefined;
        }
    };

    /** The two-step disconnect sequence every trigger below runs: tear down this attempt's bookkeeping, then hand the (optional) close event to the caller. */
    const disconnect = (event?: { code?: number; reason?: string }): void => {
        // A socket may fire `close` from inside the `close()` a give-up just made: that event reported the drop, so
        // the give-up's own report finds the attempt already released.
        if (conn.socket !== socket) {
            return;
        }

        teardown();
        handlers.onClose(event);
    };

    // Fail-fast connect timeout: a handshake that never reaches `open` (hung proxy,
    // cold worker) must not hang on the browser's much longer default.
    if (connectTimeoutMs > 0) {
        conn.connectTimer = setTimeout(() => {
            conn.connectTimer = undefined;

            // No `wsState` check needed: `open` clears this timer before it sets `wsState = "open"`.
            if (conn.socket !== socket) {
                return;
            }

            try {
                socket.close();
            } catch {
                /* a stuck socket may throw on close — onClose below still arms reconnect */
            }

            disconnect();
        }, connectTimeoutMs);
    }

    socket.addEventListener("open", (): void => {
        // Ignore a late event from a socket that's no longer the connection's
        // current one — a timed-out/closed socket must never resurrect itself
        // or stomp the state of the newer socket that replaced it.
        if (conn.socket !== socket) {
            return;
        }

        if (conn.connectTimer !== undefined) {
            clearTimeout(conn.connectTimer);
            conn.connectTimer = undefined;
        }

        // Fresh (re)connect — start the half-open watchdog window clean
        // rather than carrying over a stale timestamp from before a
        // disconnect/reconnect cycle.
        conn.lastFrameAt = Date.now();

        // A listener that throws unwinds into the host event loop: the rest of `onOpen`
        // (resubscribe, offline-queue flush) is skipped while the client still reports
        // `connected`. Same guard on `message` below.
        try {
            handlers.onOpen?.();
        } catch (error) {
            // eslint-disable-next-line no-console -- last-resort visibility for a throw that would otherwise vanish into the event loop
            console.error("[lunora] connection open handler threw", error);
        }

        // `onOpen` may have torn this connection down (a route handle closed from its own
        // open callback). Only a socket still owned by the connection gets a heartbeat,
        // so a timer never outlives the socket it watches.
        if (conn.socket === socket) {
            conn.giveUp = disconnect;
            startHeartbeat(conn, heartbeatIntervalMs, disconnect);
        }
    });

    socket.addEventListener("message", (event: MessageEvent): void => {
        // A stale socket's frame would stamp the newer socket's `lastFrameAt` and defeat the watchdog.
        if (conn.socket !== socket) {
            return;
        }

        // Any inbound frame, including the non-JSON `lunora-pong`, proves the socket is
        // alive: stamp before delegating, for the heartbeat watchdog.
        conn.lastFrameAt = Date.now();

        // The same proof answers a probe: it asked only whether anything arrives.
        if (conn.probeTimer !== undefined) {
            clearTimeout(conn.probeTimer);
            conn.probeTimer = undefined;
        }

        try {
            handlers.onMessage(event);
        } catch (error) {
            // See the `open` listener above. Frame handlers that can fail on
            // hostile/corrupt input route their own failure to the affected
            // subscriber (see `handleDataMessage`); this catches whatever is
            // left so one bad frame cannot take the socket's listener down.
            // eslint-disable-next-line no-console -- last-resort visibility for a throw that would otherwise vanish into the event loop
            console.error("[lunora] server frame handler threw", error);
        }
    });

    socket.addEventListener("close", (event?: { code?: number; reason?: string }): void => {
        // Ignore a late close from a socket the connection already moved past
        // (e.g. the fail-fast timeout force-closed it and a reconnect already
        // built a newer socket). Acting on it would tear down the live socket.
        if (conn.socket !== socket) {
            return;
        }

        disconnect(event);
    });

    socket.addEventListener("error", (): void => {
        // Ignore a late error from a superseded socket (see `close` above):
        // only the connection's current socket may drive a disconnect.
        if (conn.socket !== socket) {
            return;
        }

        // Some implementations (misbehaving proxies, test doubles) fire `error` without
        // `close`, so report it too; `onClose` is idempotent downstream.
        disconnect();
    });
    /* eslint-enable no-param-reassign */
};

export { openManagedSocket, probeManagedSocket, stopHeartbeat };
export type { ManagedSocketOptions };
