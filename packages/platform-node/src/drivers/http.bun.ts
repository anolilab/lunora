/**
 * The Bun listener, over `Bun.serve`. Bun itself cancels a response body and fires the request's signal when the client goes away,
 * and reads a streamed response only as fast as the socket takes it. What it leaves to this file:
 *
 * - A request's URL is built from the client's `Host` header.
 * - Its one idle timeout covers a silent connection and a handler at work alike.
 * - An upload the handler refused is read to its end, however long that is.
 * - Nothing reports that a response has been written, which a drain has to wait for.
 */

import type { ServerWebSocket } from "bun";
import { serve } from "bun";

import type { DrainOptions, DrainResult } from "../drain-deadline";
import { startDrainDeadline } from "../drain-deadline";
import type { NodeClientEnd, NodeSocketTransport, OutboundFrame } from "../node-socket-pair";
import {
    describeRequest,
    isEventStream,
    logHandlerFailure,
    MAX_INBOUND_FRAME_BYTES,
    readRefusal,
    REFUSED_BODY_DRAIN_BYTES,
    REFUSED_BODY_DRAIN_MS,
    requestUrl,
    urlHost,
} from "./http-shared";
import type { StartHttpListener } from "./http-types";
import { openRequest, OpenRequests } from "./open-requests.bun";

/**
 * A declared body up to this size is read before the handler runs. A larger one, or one that declares no size, goes through
 * {@link guardUpload}.
 */
const BUFFERED_BODY_BYTES = 1_048_576;

/** The largest value Bun takes. The ceiling on what a slow client may have waiting is the socket pair's, which closes with a reason. */
const NO_BACKPRESSURE_LIMIT = 2_147_483_647;

/** The statuses a response has no body for. */
const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([204, 205, 304]);

/** How long a connection may be silent between requests or part-way through one's headers, in seconds: what `node:http` allows. */
const IDLE_CONNECTION_S = 60;

/** How long an upload or a response may move nothing, in seconds. The most Bun takes. */
const STALLED_TRANSFER_S = 255;

const NO_TIMEOUT = 0;

/** The target of a URL Bun built: `http://<Host header><target>`, or the bare target when that header is missing or not a host. */
const targetOf = (url: string): string => (url.startsWith("/") ? url : url.slice(url.indexOf("/", url.indexOf("://") + 3)));

/**
 * Read and drop what still arrives on a refused upload, up to a byte and a time ceiling. Settles at the first of those, at the end
 * of the body, or when the client goes. Nothing more is read then, so the transport holds the client back.
 */
const drainRefused = async (reader: ReadableStreamDefaultReader<Uint8Array>): Promise<void> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<undefined>((resolve) => {
        timer = setTimeout(resolve, REFUSED_BODY_DRAIN_MS, undefined);
    });
    let drained = 0;

    try {
        while (drained <= REFUSED_BODY_DRAIN_BYTES) {
            // eslint-disable-next-line no-await-in-loop -- one read at a time, so the ceiling is checked between them
            const next = await Promise.race([reader.read(), expired]);

            if (next === undefined || next.done) {
                return;
            }

            drained += next.value.byteLength;
        }
    } catch {
        // The client went away mid-upload: nothing is left to drain.
    } finally {
        clearTimeout(timer);
    }
};

/**
 * The body of `incoming` for a handler that may refuse it. Cancelling the native stream makes Bun read and drop the rest of the
 * upload, however long that is. Cancelling this one drains a bounded part of it, and `onRefused` gets the end of that. `onEnd` is
 * called when the whole upload has arrived.
 */
const guardUpload = (body: ReadableStream<Uint8Array>, onRefused: (drained: Promise<void>) => void, onEnd: () => void): ReadableStream<Uint8Array> => {
    const reader = body.getReader();

    return new ReadableStream<Uint8Array>({
        cancel() {
            onRefused(drainRefused(reader));
        },
        async pull(controller) {
            const next = await reader.read();

            if (next.done) {
                onEnd();
                controller.close();
            } else {
                controller.enqueue(next.value);
            }
        },
    });
};

/** `response` with `connection: close`, so its connection ends once it is written. */
const lastOnConnection = (response: Response, body: ReadableStream<Uint8Array> | null = response.body): Response => {
    // A copy, because a response a `fetch` returned has immutable headers.
    const last = new Response(body, response);

    last.headers.set("connection", "close");

    return last;
};

/**
 * The answer to a refused upload: written at once, and ended with its connection only when `drained` settles. A connection closed
 * over unread data is reset, and a reset can reach a client that is still sending before it has read the answer.
 */
const afterRefusal = (response: Response, drained: Promise<void>): Response => {
    // Nothing can be held open for these, and `Response` refuses a body for them.
    if (NULL_BODY_STATUSES.has(response.status)) {
        return lastOnConnection(response);
    }

    const reader = response.body?.getReader();

    return lastOnConnection(
        response,
        new ReadableStream<Uint8Array>({
            async cancel(reason) {
                await reader?.cancel(reason);
            },
            async pull(controller) {
                const next = await reader?.read();

                if (next?.value === undefined) {
                    await drained;
                    controller.close();
                } else {
                    controller.enqueue(next.value);
                }
            },
        }),
    );
};

const fitsInMemory = (request: Request): boolean => {
    const declared = request.headers.get("content-length");

    return declared !== null && Number(declared) <= BUFFERED_BODY_BYTES;
};

/** The body of a refused upgrade is short, so it goes out whole. */
const refuseUpgrade = async (incoming: Request, response: Response): Promise<Response> =>
    lastOnConnection(new Response(await readRefusal(response, incoming.signal), response));

/** One upgraded connection, as the socket pair drives a transport. */
class BunSocketTransport implements NodeSocketTransport {
    /** Settles once the close has been reported. */
    public readonly ended: Promise<undefined>;

    readonly #client: NodeClientEnd;

    readonly #end: (value: undefined) => void;

    #onClose: ((code: number, reason: Buffer) => void) | undefined;

    #onMessage: ((data: Buffer | string, isBinary: boolean) => void) | undefined;

    #socket: ServerWebSocket<BunSocketTransport> | undefined;

    /** Told once Bun's buffer is empty: it reports that, not which frame has gone out. */
    #waiting: (() => void)[] = [];

    public constructor(client: NodeClientEnd) {
        const { promise, resolve } = Promise.withResolvers<undefined>();

        this.#client = client;
        this.#end = resolve;
        this.ended = promise;
    }

    public get bufferedAmount(): number {
        return this.#socket?.getBufferedAmount() ?? 0;
    }

    public close(code?: number, reason?: string): void {
        this.#socket?.close(code, reason);
    }

    public closed(code: number, reason: string): void {
        this.#onClose?.(code, Buffer.from(reason));
        this.#end(undefined);
        this.#written();
    }

    public drained(): void {
        if (this.bufferedAmount === 0) {
            this.#written();
        }
    }

    public on(event: "close" | "error" | "message", listener: (...parameters: never[]) => void): void {
        if (event === "close") {
            this.#onClose = listener as (code: number, reason: Buffer) => void;
        } else if (event === "message") {
            this.#onMessage = listener as (data: Buffer | string, isBinary: boolean) => void;
        }
        // Bun reports a transport error as the close it leads to.
    }

    public opened(socket: ServerWebSocket<BunSocketTransport>): void {
        this.#socket = socket;
        this.#client.attach(this);
    }

    public received(message: Buffer | string): void {
        this.#onMessage?.(message, typeof message !== "string");
    }

    public send(data: OutboundFrame, onWritten?: () => void): void {
        this.#socket?.send(data);

        if (onWritten !== undefined) {
            this.#waiting.push(onWritten);
            this.drained();
        }
    }

    public terminate(): void {
        this.#socket?.terminate();
    }

    #written(): void {
        for (const onWritten of this.#waiting.splice(0)) {
            onWritten();
        }
    }
}

// eslint-disable-next-line @typescript-eslint/require-await -- `Bun.serve` listens before it returns; the Node driver has to wait for that
const startHttpListener: StartHttpListener = async ({ fetch, host, origin: configured, port, reusePort, takeUpgradeClient }) => {
    const requests = new OpenRequests();
    let draining = false;
    let stopped: Promise<void> | undefined;
    const sockets = new Set<BunSocketTransport>();
    // Set once the port is known, before any request can arrive.
    let origin = configured ?? "";

    /**
     * `incoming` on the server's own origin, whatever `Host` or absolute target the client sent, with `onBody` called once its body
     * is here. Throws on a target no URL can hold, and when the client goes while a short body arrives.
     */
    const onOrigin = async (incoming: Request, onBody: () => void, onRefused: (drained: Promise<void>) => void): Promise<Request> => {
        const { body, url } = incoming;
        // A target of `//host/path` is protocol-relative, so it takes the slow path, which drops the authority.
        const trusted = url.startsWith(origin) && url.charAt(origin.length) === "/" && url.charAt(origin.length + 1) !== "/";

        if (trusted && body === null) {
            return incoming;
        }

        // Read only here: Bun makes the signal when it is asked for, and the common request above needs none of these.
        const { headers, method, signal } = incoming;
        const target = trusted ? url : requestUrl(targetOf(url), origin);

        if (body === null) {
            return new Request(target, { headers, method, signal });
        }

        if (fitsInMemory(incoming)) {
            const bytes = await incoming.arrayBuffer();

            onBody();

            return new Request(target, { body: bytes, headers, method, signal });
        }

        return new Request(target, { body: guardUpload(body, onRefused, onBody), duplex: "half", headers, method, signal } as RequestInit);
    };

    /**
     * The response as it goes out. It ends its connection when the upload on it was refused, so the rest is never read, and when
     * the server is draining, since Bun serves nothing more on the connection and a client that kept it would find that out late.
     */
    const answer = (response: Response, refused: Promise<void> | undefined): Response => {
        if (refused !== undefined) {
            return afterRefusal(response, refused);
        }

        return draining ? lastOnConnection(response) : response;
    };

    const server = serve<BunSocketTransport>({
        // Bun's own error page, on by default outside production, would show the client source and a stack.
        development: false,
        fetch: async (incoming, listener) => {
            const label = (): string => describeRequest(incoming.method, targetOf(incoming.url));
            const entry = openRequest(incoming, listener, label);
            const handling = (): void => {
                listener.timeout(incoming, NO_TIMEOUT);
            };

            requests.add(entry);

            // Bun's timeout counts a handler at work as silence, so it is off for that long and no longer.
            if (incoming.body === null) {
                handling();
            } else {
                listener.timeout(incoming, STALLED_TRANSFER_S);
            }

            let endless = false;

            try {
                let refused: Promise<void> | undefined;
                let request: Request;

                try {
                    request = await onOrigin(incoming, handling, (drained) => {
                        refused = drained;
                    });
                } catch {
                    return new Response("Bad Request", { headers: { "content-type": "text/plain; charset=utf-8" }, status: 400 });
                }

                let response: Response;

                try {
                    response = await fetch(request);
                } catch (error) {
                    logHandlerFailure(label(), error);

                    return answer(new Response("Internal Server Error", { headers: { "content-type": "text/plain; charset=utf-8" }, status: 500 }), refused);
                }

                if (incoming.headers.get("upgrade")?.toLowerCase() !== "websocket") {
                    endless = isEventStream(response);

                    if (!endless) {
                        return answer(response, refused);
                    }

                    // Still on when the handler left an upload unread.
                    listener.timeout(incoming, NO_TIMEOUT);

                    // Its connection ends with it, since the timeout stays off on that.
                    return answer(lastOnConnection(response), refused);
                }

                const client = takeUpgradeClient(response);

                if (client === undefined) {
                    // Not an accepted upgrade: the worker refused it (401, 403, 426, 404), so that response is the answer.
                    return await refuseUpgrade(incoming, response);
                }

                // The shard has accepted the server end. When the client has gone, or its handshake is not one, the shard must hear
                // the close. A completed handshake runs `open` before `upgrade` returns.
                if (incoming.signal.aborted || !listener.upgrade(incoming, { data: new BunSocketTransport(client) })) {
                    client.abandon();

                    return new Response("Bad Request", { headers: { connection: "close" }, status: 400 });
                }

                endless = true;

                return undefined;
            } finally {
                entry.answered();

                if (endless) {
                    requests.forget(entry);
                } else {
                    listener.timeout(incoming, STALLED_TRANSFER_S);
                }
            }
        },
        hostname: host,
        idleTimeout: IDLE_CONNECTION_S,
        // The worker's own per-route body caps (`@lunora/runtime`) decide what is refused.
        maxRequestBodySize: Number.MAX_SAFE_INTEGER,
        port,
        reusePort,
        websocket: {
            backpressureLimit: NO_BACKPRESSURE_LIMIT,
            close: (socket, code, reason) => {
                socket.data.closed(code, reason);
                sockets.delete(socket.data);
            },
            // The client's own keepalive decides when a silent socket is dead.
            idleTimeout: 0,
            maxPayloadLength: MAX_INBOUND_FRAME_BYTES,
            drain: (socket) => {
                socket.data.drained();
            },
            message: (socket, message) => {
                socket.data.received(message);
            },
            open: (socket) => {
                sockets.add(socket.data);
                socket.data.opened(socket);
            },
        },
    });

    if (configured === undefined) {
        origin = `http://${urlHost(host)}:${String(server.port)}`;
    }

    return {
        close: async () => {
            // Each socket's close event is what starts the shard's close handler, so `close` settles only after
            // every one has fired: a caller that then closes the registry finds those handlers already tracked.
            const socketsClosed = [...sockets].map(async (socket) => {
                socket.terminate();

                return socket.ended;
            });

            stopped = server.stop(true);
            await Promise.all([stopped, ...socketsClosed]);
        },
        drain: async (drainOptions?: DrainOptions): Promise<DrainResult> => {
            // First, so an invalid timeout throws before anything changes.
            const deadline = startDrainDeadline(drainOptions);

            draining = true;
            // Stops accepting connections now; it resolves only once every connection has ended, which `close()` sees to.
            stopped ??= server.stop();
            stopped.catch(() => undefined);

            return requests.drain(deadline);
        },
        origin: `http://${urlHost(host)}:${String(server.port)}`,
    };
};

export default startHttpListener;
