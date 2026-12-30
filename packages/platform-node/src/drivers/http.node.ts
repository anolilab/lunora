/**
 * The Node listener, over `node:http` and `ws`: an `IncomingMessage` becomes a `Request`, and the `Response` is written back chunk
 * by chunk. The body is never buffered, so a live SSE response reaches the client as the shard produces each frame.
 */

import { once } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";

import { WebSocketServer } from "ws";

import type { DrainOptions, DrainResult } from "../drain-deadline";
import { settlesBefore, startDrainDeadline } from "../drain-deadline";
import {
    describeRequest,
    drainTimedOut,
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
import IncomingRequest from "./incoming-request";

/**
 * The request body as a web stream, pulled chunk by chunk. Not `Readable.toWeb`, which the supported Node range does not yet ship.
 * Cancelling the stream discards the rest of the body, up to a byte and a time ceiling, rather than destroying the socket at once: the
 * worker answers a cancelled over-cap body with a 413, and that response must still reach a client that is still uploading.
 */
const bodyStream = (incoming: IncomingMessage, outgoing: ServerResponse): ReadableStream<Uint8Array> => {
    const chunks = (incoming as AsyncIterable<Buffer>)[Symbol.asyncIterator]();

    return new ReadableStream<Uint8Array>({
        cancel() {
            if (outgoing.headersSent) {
                incoming.destroy();

                return;
            }

            // The whole body has already arrived: nothing is left to cut off, and the keep-alive socket stays usable. What is still
            // buffered is read out, so the request ends and the connection can parse the next one.
            if (incoming.complete) {
                incoming.resume();

                return;
            }

            // The body is read and dropped only up to a byte or time ceiling. Hitting one marks the drain over, and the socket is
            // destroyed once the 413 has finished, so the response is never cut short. A body that ends first keeps its socket.
            let drained = 0;
            let overCeiling = false;

            const ceilingHit = (): void => {
                // A body that finished arriving meanwhile has nothing left to cut off.
                if (incoming.complete) {
                    return;
                }

                overCeiling = true;

                if (outgoing.writableFinished) {
                    incoming.destroy();

                    return;
                }

                // The response is still owed, so the socket stays, but nothing more of the body is read: an upload past the ceiling
                // is held back by the transport instead of being consumed for as long as the handler takes.
                incoming.removeAllListeners("readable");
                incoming.pause();
            };
            const timer = setTimeout(ceilingHit, REFUSED_BODY_DRAIN_MS);
            const stopTimer = (): void => {
                clearTimeout(timer);
            };

            outgoing.once("finish", () => {
                if (overCeiling) {
                    incoming.destroy();
                }
            });
            incoming.once("end", stopTimer);
            incoming.once("close", stopTimer);

            incoming.removeAllListeners("readable");
            incoming.on("readable", () => {
                let chunk = incoming.read() as Buffer | null;

                while (chunk !== null) {
                    drained += chunk.byteLength;

                    if (drained > REFUSED_BODY_DRAIN_BYTES) {
                        ceilingHit();

                        return;
                    }

                    chunk = incoming.read() as Buffer | null;
                }
            });
        },
        async pull(controller) {
            const next = await chunks.next();

            if (next.done) {
                controller.close();
            } else {
                controller.enqueue(next.value);
            }
        },
    });
};

// The body is streamed through, not buffered: the worker's own per-route body caps (`@lunora/runtime`) decide what is refused, so a
// route with a larger budget than the framework default is not cut off here.
// `outgoing` is the response a refused body's drain watches. An upgrade has none, and a WebSocket handshake is a GET with no body.
const toRequest = (incoming: IncomingMessage, origin: string, outgoing?: ServerResponse): IncomingRequest => {
    const headers = new Headers();

    for (const [name, value] of Object.entries(incoming.headers)) {
        if (Array.isArray(value)) {
            for (const item of value) {
                headers.append(name, item);
            }
        } else if (value !== undefined) {
            headers.set(name, value);
        }
    }

    const method = incoming.method ?? "GET";
    // `duplex` is required by the Fetch spec for a streamed request body; it is not in the DOM `RequestInit` type.
    const init: RequestInit & { duplex?: "half" } = { headers, method };

    if (method !== "GET" && method !== "HEAD" && outgoing !== undefined) {
        init.body = bodyStream(incoming, outgoing);
        init.duplex = "half";
    }

    return new IncomingRequest(requestUrl(incoming.url, origin), init);
};

// A helper rather than an inline `outgoing.destroyed` check: TypeScript would narrow that property after an early return and then flag the loop's later re-check as always truthy.
const isDisconnected = (outgoing: ServerResponse): boolean => outgoing.destroyed;

const labelOf = (incoming: IncomingMessage): string => describeRequest(incoming.method ?? "GET", incoming.url ?? "/");

/** How many turns of the microtask queue a body gets to show that its first chunk was all of it. One built from a string needs a few. */
const END_OF_BODY_TURNS = 8;

const microtaskTurns = async (turns: number): Promise<undefined> => {
    for (let turn = 0; turn < turns; turn += 1) {
        // eslint-disable-next-line no-await-in-loop -- each await is one turn
        await Promise.resolve();
    }

    return undefined;
};

/** Whether `next`, the read after the first chunk, finds the end of the body without waiting for anything outside the process. */
const endsHere = async (next: Promise<ReadableStreamReadResult<Uint8Array>>): Promise<boolean> => {
    // A failed read is awaited again by the caller, which is where it counts.
    const result = await Promise.race([next.catch(() => undefined), microtaskTurns(END_OF_BODY_TURNS)]);

    return result?.done === true;
};

const writeResponse = async (response: Response, outgoing: ServerResponse, onEventStream: () => void): Promise<void> => {
    // An unhandled 'error' event throws, and a socket write error must not take the process down. Destroying the response is what
    // fires 'close', which cancels the body and ends any wait for drain below.
    outgoing.on("error", () => {
        outgoing.destroy();
    });

    // A client that disconnected while fetch was pending fired 'close' before the listener below existed, so nothing else will free
    // the body. Cancel it now, which is what releases the shard's subscriber slot.
    if (isDisconnected(outgoing)) {
        await response.body?.cancel().catch(() => undefined);

        return;
    }

    const headers: Record<string, string | string[]> = {};

    response.headers.forEach((value, name) => {
        if (name !== "set-cookie") {
            headers[name] = value;
        }
    });

    const cookies = response.headers.getSetCookie();

    if (cookies.length > 0) {
        headers["set-cookie"] = cookies;
    }

    if (isEventStream(response)) {
        onEventStream();
    }

    if (response.body === null) {
        outgoing.writeHead(response.status, headers);
        outgoing.end();

        return;
    }

    const reader = response.body.getReader();

    // The client going away must end the body, so the shard's `cancel` hook
    // deregisters the subscriber rather than queueing frames nobody reads.
    outgoing.once("close", () => {
        reader.cancel().catch(() => undefined);
    });

    let next = await reader.read();
    /** The read after the first, started early to see whether there is a second chunk at all. */
    let ahead = next.done ? undefined : reader.read();

    // One packet, with its length, where a head, a chunk and the end of the chunks would be two.
    if (!next.done && ahead !== undefined && (await endsHere(ahead))) {
        if (headers["transfer-encoding"] === undefined) {
            headers["content-length"] ??= String(next.value.byteLength);
        }

        outgoing.writeHead(response.status, headers);
        outgoing.end(next.value);

        return;
    }

    outgoing.writeHead(response.status, headers);

    // Each chunk must be written before the next is read: this loop is the
    // backpressure, so the reads cannot run ahead of the socket.
    while (!next.done && !outgoing.destroyed) {
        if (!outgoing.write(next.value)) {
            // eslint-disable-next-line no-await-in-loop -- waiting for the socket to drain is the point
            await new Promise<void>((resolve) => {
                // Whichever of drain or close fires first ends the wait, and takes the other listener with it.
                const settle = (): void => {
                    outgoing.off("drain", settle);
                    outgoing.off("close", settle);
                    resolve();
                };

                outgoing.on("drain", settle);
                outgoing.on("close", settle);
            });
        }

        // eslint-disable-next-line no-await-in-loop -- sequential by design, see above
        next = await (ahead ?? reader.read());
        ahead = undefined;
    }

    outgoing.end();
};

/**
 * Answer a refused upgrade with the response the worker chose: its status, its
 * headers, and its body. The socket is closed afterwards, because a refused
 * handshake has no connection to keep.
 */
const writeRefusal = async (response: Response, socket: Duplex, signal: AbortSignal): Promise<void> => {
    const body = await readRefusal(response, signal);

    // A client that left has nothing to receive the refusal.
    if (!socket.writable) {
        return;
    }

    const lines = [
        `HTTP/1.1 ${String(response.status)} ${response.statusText || "Refused"}`,
        "connection: close",
        `content-length: ${String(body.byteLength)}`,
    ];

    response.headers.forEach((value, name) => {
        if (name !== "content-length" && name !== "connection") {
            lines.push(`${name}: ${value}`);
        }
    });

    socket.end(Buffer.concat([Buffer.from(`${lines.join("\r\n")}\r\n\r\n`), body]));
};

/** Serve `options.fetch` over `node:http`. Resolves once the server is listening. */
const startHttpListener: StartHttpListener = async (options) => {
    const { host, origin: configured, takeUpgradeClient } = options;

    // `noServer`: the HTTP listener owns the upgrade, so the worker's own checks run before any handshake is written.
    const webSockets = new WebSocketServer({ maxPayload: MAX_INBOUND_FRAME_BYTES, noServer: true });
    // Raw sockets whose upgrade is still awaiting the worker. They are not in `webSockets.clients` yet, so `close` reaches them here.
    const pendingUpgrades = new Set<Duplex>();
    const server = createServer();
    /** Every response still being produced or written, with its log label; see `drain`. */
    const responses = new Map<Promise<void>, string>();
    /** Set by `drain`: a request that arrives on a kept-alive connection afterwards is served, not waited for. */
    let draining = false;
    let stopped: Promise<void> | undefined;

    // `server.close()` stops the listener at once but calls back only when every connection has ended, and a second call
    // fails, so `drain` and `close` share the one call.
    const stopListening = async (): Promise<void> => {
        stopped ??= new Promise<void>((resolve, reject) => {
            server.close((error) => {
                if (error === undefined) {
                    resolve();
                } else {
                    reject(error);
                }
            });
        });

        return stopped;
    };
    // The origin every request URL is built on, for plain requests and upgrades alike. The client's Host header is never read:
    // the configured public origin, or else the bound address.
    // The port is read once listening and kept: `server.address()` is null once `drain()` has stopped the listener, and a
    // request still arriving on an open connection then must not crash building its URL.
    let boundPort = 0;
    const requestOrigin = (): string => configured ?? `http://${urlHost(host)}:${String(boundPort)}`;

    server.on("request", (incoming, outgoing) => {
        const origin = requestOrigin();
        // Settles once the response is fully written or the connection is gone, or once it turns out to be an event stream.
        let settle: () => void = () => {};
        const settled = new Promise<void>((resolve) => {
            settle = resolve;
        });

        if (draining) {
            // Answered, then the connection closes, so no kept-alive connection keeps bringing traffic to a draining server.
            outgoing.setHeader("connection", "close");
        } else {
            responses.set(settled, labelOf(incoming));
            settled.then(() => responses.delete(settled)).catch(() => undefined);
        }

        // `finish` is the response flushed to the socket; `close` alone can wait for the connection to end when a pipelined
        // request follows on it, and fires by itself when the client goes away first.
        outgoing.once("finish", settle);
        outgoing.once("close", settle);

        // The only way toRequest throws is a request target the URL parser rejects, which is the client's fault, not the handler's.
        let request: IncomingRequest;

        try {
            request = toRequest(incoming, origin, outgoing);
        } catch {
            outgoing.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
            outgoing.end("Bad Request");

            return;
        }

        // A client that disconnects before the response is complete will never read it, so the handler's signal fires
        // and the shard can stop work for it. A finished response is not an abort.
        outgoing.once("close", () => {
            if (!outgoing.writableFinished) {
                request.disconnect();
            }
        });

        Promise.resolve()
            .then(() => options.fetch(request))
            .then(
                (response) => writeResponse(response, outgoing, settle),
                (error: unknown) => {
                    logHandlerFailure(labelOf(incoming), error);

                    if (!outgoing.headersSent) {
                        outgoing.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
                    }

                    outgoing.end("Internal Server Error");
                },
            )
            .catch(() => {
                outgoing.destroy();
            });
    });

    const upgrade = async (incoming: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> => {
        // A client that drops the socket before the handshake completes gets no answer: abort the request so the shard stops.
        const request = toRequest(incoming, requestOrigin());
        // The shard can accept the server end while `fetch` is still running a route's `onOpen`, so a close during the fetch is
        // remembered and acted on once the client end is known.
        // An object, not a `let`: the close fires during the awaited fetch, which control-flow narrowing cannot see.
        const socketState = { closed: false };

        pendingUpgrades.add(socket);
        // The socket has no other 'error' listener until `ws` attaches one. A reset during the fetch, or while a refusal is
        // written, would otherwise be an unhandled 'error' that ends the process. The close that follows does the cleanup.
        socket.on("error", () => {
            socket.destroy();
        });
        socket.once("close", () => {
            socketState.closed = true;
            pendingUpgrades.delete(socket);
            request.disconnect();
        });

        const response = await options.fetch(request);
        const client = takeUpgradeClient(response);

        if (client === undefined) {
            // Not an accepted upgrade: the worker refused it (401, 403, 426, 404), so that response is the answer.
            await writeRefusal(response, socket, request.signal);

            return;
        }

        // The shard has accepted the server end. If the socket has gone, or goes before the handshake does, the shard must hear the close.
        if (socketState.closed) {
            client.abandon();

            return;
        }

        socket.once("close", () => {
            client.abandon();
        });

        webSockets.handleUpgrade(incoming, socket, head, (ws) => {
            client.attach(ws);
        });
    };

    server.on("upgrade", (incoming, socket, head) => {
        upgrade(incoming, socket, head).catch(() => {
            socket.destroy();
        });
    });

    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen({ host, port: options.port, reusePort: options.reusePort }, () => {
            server.off("error", reject);
            resolve();
        });
    });

    const { port } = server.address() as AddressInfo;

    boundPort = port;

    return {
        close: async () => {
            // Each socket's close event is what starts the shard's close handler, so `close` settles only after
            // every one has fired: a caller that then closes the registry finds those handlers already tracked.
            const socketsClosed = [...webSockets.clients].map(async (ws) => once(ws, "close"));

            // Upgraded sockets are not HTTP connections, so `closeAllConnections` does not reach them.
            for (const ws of webSockets.clients) {
                ws.terminate();
            }

            // A pending upgrade's fetch may never settle, so its raw socket is destroyed rather than waited for.
            for (const socket of pendingUpgrades) {
                socket.destroy();
            }

            webSockets.close();

            const listenerStopped = stopListening();

            server.closeAllConnections();
            await listenerStopped;
            await Promise.all(socketsClosed);
        },
        drain: async (drainOptions?: DrainOptions): Promise<DrainResult> => {
            // First, so an invalid timeout throws before anything changes: the listener still open, keep-alive still on.
            const deadline = startDrainDeadline(drainOptions);

            draining = true;
            // Stop accepting connections now; its callback waits for every connection, which `close()` ends later.
            stopListening().catch(() => undefined);
            server.closeIdleConnections();

            // Only what was in flight when the drain began: traffic that keeps arriving on open connections cannot extend it.
            const inFlight = new Map(responses);
            const settled = await settlesBefore(Promise.all(inFlight.keys()), deadline);

            deadline.cancel();

            if (settled) {
                return { failed: [], pending: [], timedOut: false };
            }

            const pending = [...inFlight].filter(([response]) => responses.has(response)).map(([, label]) => label);

            return drainTimedOut(pending);
        },
        origin: `http://${urlHost(host)}:${String(port)}`,
    };
};

export default startHttpListener;
