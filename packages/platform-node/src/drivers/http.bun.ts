/**
 * The Bun listener, over `Bun.serve`. Bun itself cancels a response body and fires the request's signal when the client goes away,
 * and reads a streamed response only as fast as the socket takes it. What it leaves to this file:
 *
 * - A request's URL is built from the client's `Host` header.
 * - An upload the handler refused is read to its end, however long that is.
 * - Nothing reports that a response has been written, which a drain has to wait for.
 */

import type { Server, ServerWebSocket } from "bun";
import { serve } from "bun";

import type { DrainOptions, DrainResult } from "../drain-deadline";
import { settlesBefore, startDrainDeadline } from "../drain-deadline";
import type { NodeClientEnd, NodeSocketTransport, OutboundFrame } from "../node-socket-pair";
import {
    describeRequest,
    drainTimedOut,
    isEventStream,
    logHandlerFailure,
    MAX_INBOUND_FRAME_BYTES,
    readChunks,
    REFUSED_BODY_DRAIN_BYTES,
    REFUSED_BODY_DRAIN_MS,
    requestUrl,
    urlHost,
} from "./http-shared";
import type { StartHttpListener } from "./http-types";

/**
 * A declared body up to this size is handed to the handler as Bun gives it. One the handler refuses is then read out, which costs
 * at most this much. A larger one, or one that declares no size, goes through {@link guardUpload}.
 */
const UNGUARDED_BODY_BYTES = 1_048_576;

/** How often a drain looks whether the responses it waits for have left. Bun can be asked, and announces nothing. */
const FLUSH_POLL_MS = 5;

/** Answered requests are swept once this many are kept, then at twice what survived. Low, because each holds its request's body. */
const SWEEP_FLOOR = 16;

/** The largest value Bun takes. The ceiling on what a slow client may have waiting is the socket pair's, which closes with a reason. */
const NO_BACKPRESSURE_LIMIT = 2_147_483_647;

/** The statuses a response has no body for. */
const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([204, 205, 304]);

/** Splits a URL Bun built (`http://<Host header><target>`) after its authority. */
const targetOf = (url: string): string => url.slice(url.indexOf("/", url.indexOf("://") + 3));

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
 * upload, however long that is. Cancelling this one drains a bounded part of it, and `onRefused` gets the end of that.
 */
const guardUpload = (body: ReadableStream<Uint8Array>, onRefused: (drained: Promise<void>) => void): ReadableStream<Uint8Array> => {
    const reader = body.getReader();

    return new ReadableStream<Uint8Array>({
        cancel() {
            onRefused(drainRefused(reader));
        },
        async pull(controller) {
            const next = await reader.read();

            if (next.done) {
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

const hasOpenEndedBody = (request: Request): boolean => {
    if (request.body === null) {
        return false;
    }

    const declared = request.headers.get("content-length");

    return declared === null || Number(declared) > UNGUARDED_BODY_BYTES;
};

/** One upgraded connection, as the socket pair drives a transport. */
class BunSocketTransport implements NodeSocketTransport {
    readonly #client: NodeClientEnd;

    #onClose: ((code: number, reason: Buffer) => void) | undefined;

    #onMessage: ((data: Buffer | string, isBinary: boolean) => void) | undefined;

    #socket: ServerWebSocket<BunSocketTransport> | undefined;

    public constructor(client: NodeClientEnd) {
        this.#client = client;
    }

    public get bufferedAmount(): number {
        return this.#socket?.getBufferedAmount() ?? 0;
    }

    public close(code?: number, reason?: string): void {
        this.#socket?.close(code, reason);
    }

    public closed(code: number, reason: string): void {
        this.#onClose?.(code, Buffer.from(reason));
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

    public send(data: OutboundFrame): void {
        this.#socket?.send(data);
    }

    public terminate(): void {
        this.#socket?.terminate();
    }
}

/** A request whose handler is running, or whose response may still be on its way out. */
interface OpenRequest {
    answered: Promise<void>;
    /** Whether the client is still owed something. */
    isOpen: () => boolean;
    label: () => string;
}

// eslint-disable-next-line @typescript-eslint/require-await -- `Bun.serve` listens before it returns; the Node driver has to wait for that
const startHttpListener: StartHttpListener = async ({ fetch, host, origin: configured, port, takeUpgradeClient }) => {
    const requests = new Set<OpenRequest>();
    let sweepAt = SWEEP_FLOOR;
    let draining = false;
    let stopped: Promise<void> | undefined;
    const sockets = new Map<BunSocketTransport, () => void>();
    // Set once the port is known, before any request can arrive.
    let origin = configured ?? "";

    /** `incoming` on the server's own origin, whatever `Host` or absolute target the client sent. Throws on a target no URL can hold. */
    const onOrigin = (incoming: Request, onRefused: (drained: Promise<void>) => void): Request => {
        const { url } = incoming;
        const guarded = hasOpenEndedBody(incoming);
        // A target of `//host/path` is protocol-relative, so it takes the slow path, which drops the authority.
        const trusted = url.startsWith(origin) && url.charAt(origin.length) === "/" && url.charAt(origin.length + 1) !== "/";

        if (trusted && !guarded) {
            return incoming;
        }

        const init: RequestInit & { duplex?: "half" } = { headers: incoming.headers, method: incoming.method, signal: incoming.signal };

        if (incoming.body !== null) {
            init.body = guarded ? guardUpload(incoming.body, onRefused) : incoming.body;
            init.duplex = "half";
        }

        return new Request(trusted ? url : requestUrl(targetOf(url), origin), init);
    };

    const refuseUpgrade = async (incoming: Request, response: Response): Promise<Response> => {
        const reader = response.body?.getReader();
        const cancel = (): void => {
            reader?.cancel().catch(() => undefined);
        };

        // A client that has gone will never read the refusal, so its body is cancelled rather than read to the end.
        if (incoming.signal.aborted) {
            cancel();
        } else {
            incoming.signal.addEventListener("abort", cancel, { once: true });
        }

        const chunks = reader === undefined ? [] : await readChunks(reader, []);

        incoming.signal.removeEventListener("abort", cancel);

        return lastOnConnection(new Response(Buffer.concat(chunks), response));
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

    /** Track `incoming` until its response is written. Nothing reports that, so finished ones are dropped as others arrive. */
    const track = (incoming: Request, listener: Server<BunSocketTransport>): { answer: () => void; entry: OpenRequest } => {
        if (requests.size >= sweepAt) {
            for (const entry of requests) {
                if (!entry.isOpen()) {
                    requests.delete(entry);
                }
            }

            sweepAt = Math.max(SWEEP_FLOOR, requests.size * 2);
        }

        let running = true;
        let finish: () => void = () => {};
        const answered = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const entry: OpenRequest = {
            answered,
            // Bun forgets the address of a request once its response is written or its client is gone.
            isOpen: () => running || listener.requestIP(incoming) !== null,
            label: () => describeRequest(incoming.method, targetOf(incoming.url)),
        };

        requests.add(entry);

        return {
            answer: () => {
                running = false;
                finish();
            },
            entry,
        };
    };

    const server = serve<BunSocketTransport>({
        // Bun's own error page, on by default outside production, would show the client source and a stack.
        development: false,
        fetch: async (incoming, listener) => {
            const { answer: answered, entry } = track(incoming, listener);

            try {
                let refused: Promise<void> | undefined;
                let request: Request;

                try {
                    request = onOrigin(incoming, (drained) => {
                        refused = drained;
                    });
                } catch {
                    return new Response("Bad Request", { headers: { "content-type": "text/plain; charset=utf-8" }, status: 400 });
                }

                let response: Response;

                try {
                    response = await fetch(request);
                } catch (error) {
                    logHandlerFailure(entry.label(), error);

                    return answer(new Response("Internal Server Error", { headers: { "content-type": "text/plain; charset=utf-8" }, status: 500 }), refused);
                }

                if (incoming.headers.get("upgrade")?.toLowerCase() !== "websocket") {
                    // Endless by design, so a drain does not wait for one.
                    if (isEventStream(response)) {
                        requests.delete(entry);
                    }

                    return answer(response, refused);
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

                requests.delete(entry);

                return undefined;
            } finally {
                answered();
            }
        },
        hostname: host,
        // Never: an event stream may be silent for longer than any limit, and Bun's default ends one after 10 s.
        idleTimeout: 0,
        // The worker's own per-route body caps (`@lunora/runtime`) decide what is refused.
        maxRequestBodySize: Number.MAX_SAFE_INTEGER,
        port,
        websocket: {
            backpressureLimit: NO_BACKPRESSURE_LIMIT,
            close: (socket, code, reason) => {
                socket.data.closed(code, reason);
                sockets.get(socket.data)?.();
                sockets.delete(socket.data);
            },
            // The client's own keepalive decides when a silent socket is dead.
            idleTimeout: 0,
            maxPayloadLength: MAX_INBOUND_FRAME_BYTES,
            message: (socket, message) => {
                socket.data.received(message);
            },
            open: (socket) => {
                sockets.set(socket.data, () => undefined);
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
            const socketsClosed = [...sockets.keys()].map(
                async (socket) =>
                    new Promise<void>((resolve) => {
                        sockets.set(socket, resolve);
                        socket.terminate();
                    }),
            );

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

            // Only what was in flight when the drain began: traffic that keeps arriving on open connections cannot extend it.
            const inFlight = [...requests];
            // One that turned out to be an event stream or a socket is no longer tracked.
            const unfinished = (): OpenRequest[] => inFlight.filter((entry) => requests.has(entry) && entry.isOpen());
            let expired = false;

            const flushed = async (): Promise<void> => {
                await Promise.all(inFlight.map(async (entry) => entry.answered));

                while (!expired && unfinished().length > 0) {
                    // eslint-disable-next-line no-await-in-loop -- a poll
                    await new Promise((resolve) => {
                        setTimeout(resolve, FLUSH_POLL_MS);
                    });
                }
            };
            const settled = await settlesBefore(flushed(), deadline);

            expired = true;
            deadline.cancel();

            return settled ? { failed: [], pending: [], timedOut: false } : drainTimedOut(unfinished().map((entry) => entry.label()));
        },
        origin: `http://${urlHost(host)}:${String(server.port)}`,
    };
};

export default startHttpListener;
