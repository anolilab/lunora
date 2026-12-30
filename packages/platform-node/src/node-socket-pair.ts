/**
 * The two ends of one Node WebSocket connection.
 *
 * Cloudflare's `WebSocketPair` gives the shard a server end to accept and hands
 * the 101 response a client end. A Node process has neither, so this module
 * builds the pair. The server end is what the shard accepts. Its frames reach
 * the network once a `ws` socket is attached to the client end. Until then they
 * queue, bounded, because a route's `onOpen` can send before the handshake is
 * complete.
 *
 * The client end travels to the HTTP listener inside a marker `Response`. A
 * Node `Response` cannot carry status 101, so the marker is a 200 with a one-time
 * token header, which survives a worker rebuilding the response. The listener
 * looks the token up and replaces the marker with the real handshake.
 */

import { LunoraError } from "@lunora/errors";
import type { SocketHandle } from "@lunora/platform";

import { toArrayBuffer } from "./to-array-buffer";

/**
 * Unsent bytes a socket may accumulate, connected or still queued before its handshake: a send that
 * would take bytes already waiting past this cuts the socket off with 1013. Four maximum-size frames,
 * far above the engine's 1 MiB drain threshold, so a momentarily slow client is not cut off. The engine
 * waits for a backed-up socket only so long and then sends anyway, so without this a client that stops
 * reading grows the process without bound.
 */
const MAX_BUFFERED_BYTES = 16 * 1024 * 1024;

/** Frames a shard may queue on one connection before its handshake completes. Past this the connection is closed. */
const MAX_QUEUED_FRAMES = 256;

/**
 * The client's keepalive and its reply. The Cloudflare runtime answers these itself through
 * `setWebSocketAutoResponse`; Node has no such hook, so the pair answers them here. Same strings as
 * `@lunora/do`'s `WS_KEEPALIVE_PING` / `WS_KEEPALIVE_PONG`.
 */
const KEEPALIVE_PING = "lunora-ping";
const KEEPALIVE_PONG = "lunora-pong";

// Stateless between calls (no `stream` option), so one instance serves every connection.
const textDecoder = new TextDecoder();

/** Every frame type a `SocketHandle` may be handed. `ws` sends each of them, a Blob by its `size`. */
type OutboundFrame = Parameters<SocketHandle["send"]>[0];

const frameBytes = (frame: OutboundFrame): number => {
    if (typeof frame === "string") {
        return Buffer.byteLength(frame, "utf8");
    }

    return frame instanceof Blob ? frame.size : frame.byteLength;
};

/** The inbound events a socket host forwards to the shard that owns the connection. */
interface NodeSocketHub {
    close: (socket: NodeServerEnd, code: number, reason: string, wasClean: boolean) => void;
    message: (socket: NodeServerEnd, data: string | ArrayBuffer) => void;
}

/** The end a shard accepts. Its `send` and `close` are what the socket host calls through its handle. */
interface NodeServerEnd {
    /**
     * Outbound bytes not yet on the wire: the attached transport's own buffer, or before the handshake
     * the frames still queued. A getter, so the socket host's adopted handle (this very object) stays
     * live; the engine's drain wait reads it before each frame it streams.
     */
    readonly bufferedAmount: number;
    close: (code?: number, reason?: string) => void;
    send: (data: OutboundFrame) => void;
}

/**
 * The network side of an accepted socket: a `ws` socket on Node, and the Bun listener's wrapper over its own. The subset of `ws` the
 * pair uses. A text frame may arrive decoded already.
 */
interface NodeSocketTransport {
    /** Bytes accepted by `send` and not yet on the wire. */
    readonly bufferedAmount: number;
    close: (code?: number, reason?: string) => void;
    on: ((event: "close", listener: (code: number, reason: Buffer) => void) => unknown) &
        ((event: "error", listener: (error: Error) => void) => unknown) &
        ((event: "message", listener: (data: ArrayBuffer | Buffer | Buffer[] | string, isBinary: boolean) => void) => unknown);
    /** Send one frame. `onWritten`, when given, is called once the network has taken it, or never will. */
    send: (data: OutboundFrame, onWritten?: () => void) => void;
    /** Drop the connection at once, without a closing handshake. */
    terminate: () => void;
}

/** The end the upgrade response carries. Only the HTTP listener attaches to it. */
class NodeClientEnd {
    readonly #abandon: () => void;
    readonly #attach: (transport: NodeSocketTransport) => void;

    public constructor(attach: (transport: NodeSocketTransport) => void, abandon: () => void) {
        this.#attach = attach;
        this.#abandon = abandon;
    }

    /** Wire a completed handshake to the server end: outbound frames flow to `transport`, inbound frames and the close go to the hub. */
    public attach(transport: NodeSocketTransport): void {
        this.#attach(transport);
    }

    /**
     * End a pair whose handshake will not complete (the request was refused or the client went away
     * first). The shard accepted the server end, so it is told the socket closed. Idempotent.
     */
    public abandon(): void {
        this.#abandon();
    }
}

/** Build a connected pair whose inbound frames and close are delivered to `hub`. */
const createNodeSocketPair = (hub: NodeSocketHub): { client: NodeClientEnd; server: NodeServerEnd } => {
    let network: NodeSocketTransport | undefined;
    // Once the server end is closed nothing more is sent. The shard is still told the close exactly once, below.
    let closed = false;
    let notified = false;
    const queued: OutboundFrame[] = [];
    let queuedBytes = 0;

    // Exactly one close reaches the shard, whichever side closed first.
    const notifyClosed = (socket: NodeServerEnd, code: number, reason: string, wasClean: boolean): void => {
        if (notified) {
            return;
        }

        notified = true;
        hub.close(socket, code, reason, wasClean);
    };

    // The ceiling bounds data already waiting, not one frame: a frame always goes out on an empty buffer.
    const overCeiling = (waiting: number, frame: OutboundFrame): boolean => waiting > 0 && waiting + frameBytes(frame) > MAX_BUFFERED_BYTES;

    const server: NodeServerEnd = {
        get bufferedAmount(): number {
            // A closed end sends nothing more, so nothing it holds is worth a drain wait.
            if (closed) {
                return 0;
            }

            return network === undefined ? queuedBytes : network.bufferedAmount;
        },
        close: (code, reason) => {
            if (closed) {
                return;
            }

            closed = true;

            if (network === undefined) {
                notifyClosed(server, code ?? 1000, reason ?? "", true);
            } else {
                // The transport's own 'close' event notifies the shard.
                network.close(code, reason);
            }
        },
        send: (data) => {
            if (closed) {
                return;
            }

            if (network !== undefined) {
                if (overCeiling(network.bufferedAmount, data)) {
                    // A client that is not reading would not answer a closing handshake either, so the socket is
                    // destroyed at once. The shard hears 1013 first; the 1006 `terminate` reports is then dropped.
                    closed = true;
                    notifyClosed(server, 1013, "client is not reading", false);
                    network.terminate();

                    return;
                }

                network.send(data);

                return;
            }

            if (queued.length >= MAX_QUEUED_FRAMES) {
                // A handshake that stalls this long is not coming. The shard is told the socket is gone.
                closed = true;
                notifyClosed(server, 1011, "handshake stalled", false);

                return;
            }

            if (overCeiling(queuedBytes, data)) {
                // The connected path's ceiling applies here too: attaching would hand all of it to the transport at once.
                closed = true;
                notifyClosed(server, 1013, "too much queued before the handshake", false);

                return;
            }

            queued.push(data);
            queuedBytes += frameBytes(data);
        },
    };

    const client = new NodeClientEnd(
        (ws) => {
            if (closed) {
                // The shard closed the connection before the handshake finished, so the client is turned away.
                ws.close(1001, "connection closed before the handshake completed");

                return;
            }

            if (network !== undefined) {
                throw new LunoraError("INTERNAL", "a Node socket pair attaches to exactly one live transport");
            }

            network = ws;

            for (const frame of queued.splice(0)) {
                ws.send(frame);
            }

            queuedBytes = 0;

            ws.on("message", (data, isBinary) => {
                // `ws` reassembles fragments before emitting, so an array never reaches here with the default binary type.
                if (closed || Array.isArray(data)) {
                    return;
                }

                if (isBinary && typeof data !== "string") {
                    hub.message(server, toArrayBuffer(data));

                    return;
                }

                const text = typeof data === "string" ? data : textDecoder.decode(data);

                if (text === KEEPALIVE_PING) {
                    server.send(KEEPALIVE_PONG);

                    return;
                }

                hub.message(server, text);
            });

            // `ws` emits 'error' before 'close'; the close is what the shard hears, so the error itself has nothing to add.
            ws.on("error", () => undefined);

            ws.on("close", (code: number, reason: Buffer) => {
                closed = true;
                notifyClosed(server, code, reason.toString("utf8"), code === 1000 || code === 1005);
            });
        },
        () => {
            if (network === undefined) {
                closed = true;
                notifyClosed(server, 1006, "handshake did not complete", false);
            }
        },
    );

    return { client, server };
};

/** The header a marker carries its token in. A worker that rebuilds the response keeps its headers, not its identity. */
const UPGRADE_TOKEN_HEADER = "x-lunora-node-upgrade";

/** How long a marker waits for the HTTP listener. One it never sees, because the worker failed after the shard accepted, is dropped then. */
const UPGRADE_TOKEN_TTL_MS = 30_000;

/** Marker tokens, each mapped to the client end it carries until the HTTP listener takes it. */
const upgrades = new Map<string, NodeClientEnd>();

/** The marker `Response` a shard returns for an accepted upgrade. */
const upgradeMarkerFor = (client: NodeClientEnd): Response => {
    const token = crypto.randomUUID();

    upgrades.set(token, client);

    // ponytail: one timer per pending handshake, which is fine at handshake rates. An unclaimed marker's pair is
    // abandoned, so the shard hears the socket close instead of keeping it registered.
    setTimeout(() => {
        if (upgrades.delete(token)) {
            client.abandon();
        }
    }, UPGRADE_TOKEN_TTL_MS).unref();

    // eslint-disable-next-line unicorn/no-null -- a marker: its body is never read
    return new Response(null, { headers: { [UPGRADE_TOKEN_HEADER]: token }, status: 200 });
};

/** The client end a marker response carries, or `undefined` for any other response. A token is taken once. */
const takeUpgradeClient = (response: Response): NodeClientEnd | undefined => {
    const token = response.headers.get(UPGRADE_TOKEN_HEADER);

    if (token === null) {
        return undefined;
    }

    const client = upgrades.get(token);

    upgrades.delete(token);

    return client;
};

export type { NodeServerEnd, NodeSocketHub, NodeSocketTransport, OutboundFrame };
export { createNodeSocketPair, frameBytes, NodeClientEnd, takeUpgradeClient, UPGRADE_TOKEN_HEADER, upgradeMarkerFor };
