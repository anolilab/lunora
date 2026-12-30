/**
 * One end of the connection between two threads of a server whose shards are spread over its cores.
 *
 * A shard lives in one thread, and a request for it can arrive in any other. The worker reaches a shard only by handing it a
 * request and reading the response, so that is what crosses here: calls, streamed bodies in either direction, and the frames of
 * a WebSocket whose shard and whose network connection are in different threads. Neither side can tell the shard is elsewhere.
 */

import { LunoraError } from "@lunora/errors";
import type { ShardStub } from "@lunora/platform";

import type { NodeSocketTransport, OutboundFrame } from "./node-socket-pair";
import { frameBytes, NodeClientEnd, takeUpgradeClient, UPGRADE_TOKEN_HEADER, upgradeMarkerFor } from "./node-socket-pair";
import { createShardRequest, shardRequestParts } from "./shard-request";
import type { BodyReceiver, BodySender } from "./thread-body";
import { receiveBody, sendBody } from "./thread-body";
import type { Body, Message } from "./thread-messages";
import { describeError, rebuildError } from "./thread-messages";
import { RemoteTransport, UNCONFIRMED_BYTES } from "./thread-socket";
import { toArrayBuffer } from "./to-array-buffer";

/** The part of a `MessagePort` this uses, the same on Node and Bun. */
interface ThreadPort {
    close: () => void;
    on: ((event: "close", listener: () => void) => unknown) & ((event: "message", listener: (batch: Message[]) => void) => unknown);
    postMessage: (batch: Message[]) => void;
}

/**
 * Whether a response is complete as it stands, so it can cross as one string. Every JSON answer of a shard is; anything else
 * can be a stream that never ends.
 */
const isWhole = (headers: Headers): boolean => (headers.get("content-type") ?? "").toLowerCase().startsWith("application/json");

/** What a channel does with what the other thread sends it. */
interface ThreadChannelOptions {
    /** A message sent with {@link ThreadChannel.control} at the other end. */
    onControl: (data: unknown) => void;
    /** Hand a request to a shard of this thread. */
    onRequest: (binding: string, key: string, request: Request) => Promise<Response>;
}

const textDecoder = new TextDecoder();

const threadGone = (): LunoraError => new LunoraError("SHARD_UNAVAILABLE", "@lunora/platform-node: the thread that holds this shard has stopped");

class ThreadChannel {
    /** Messages sent and received, `control` aside: equal totals over all threads mean nothing is on its way. */
    public received = 0;

    public sent = 0;

    /** Calls made to the other thread that have no answer yet. */
    readonly #calls = new Map<number, { reject: (error: Error) => void; resolve: (response: Response) => void }>();

    #closed = false;

    #lastFrame: { bytes: number; frame: OutboundFrame | undefined } = { bytes: 0, frame: undefined };

    #nextId = 0;

    readonly #options: ThreadChannelOptions;

    #outbox: Message[] = [];

    readonly #port: ThreadPort;

    /** Network connections here whose shard is in the other thread, by the id that thread gave them. */
    readonly #connections = new Map<number, NodeSocketTransport>();

    /** Bodies this thread reads. */
    readonly #receivers = new Map<number, BodyReceiver>();

    /** Bodies this thread sends. */
    readonly #senders = new Map<number, BodySender>();

    /** Calls this thread is answering, so the caller can abort them. */
    readonly #serving = new Map<number, AbortController>();

    /** Sockets of shards here whose network connection is, or is about to be, in the other thread. */
    readonly #sockets = new Map<number, { client: NodeClientEnd; transport: RemoteTransport }>();

    /** Bytes the network took that the shard has not been told of, by socket. */
    readonly #written = new Map<number, number>();

    public constructor(port: ThreadPort, options: ThreadChannelOptions) {
        this.#port = port;
        this.#options = options;
    }

    /** End the connection. Whatever still waits on the other thread fails as it does when that thread is gone. */
    public close(): void {
        this.#port.close();
        this.#disconnected();
    }

    /** Send `data` to the other thread's `onControl`, at once: a thread's last message comes right before it exits. */
    public control(data: unknown): void {
        this.#post({ data, kind: "control" });
        this.#flush();
    }

    /** A stub for a shard that lives in the other thread. */
    public stub(binding: string, key: string): ShardStub {
        return {
            fetch: async (request) => this.#call(binding, key, request),
            takesShardRequest: true,
        };
    }

    /** Start taking messages. Until then they wait in the port, so a thread that is still starting misses none. */
    public start(): void {
        this.#port.on("message", (batch) => {
            for (const message of batch) {
                if (message.kind === "control") {
                    this.#options.onControl(message.data);
                } else {
                    this.received += 1;

                    // One message at a time: what one of them throws belongs to its own call or socket, not to the rest or the server.
                    try {
                        this.#receive(message);
                    } catch (error) {
                        // eslint-disable-next-line no-console -- no caller is left to throw to
                        console.error("[@lunora/platform-node] a message from another thread failed:", error);
                    }
                }
            }
        });
        this.#port.on("close", () => {
            this.#disconnected();
        });
    }

    async #call(binding: string, key: string, request: Request): Promise<Response> {
        if (this.#closed) {
            throw threadGone();
        }

        const { body, headers, method, signal, url } = shardRequestParts(request);

        signal?.throwIfAborted();

        this.#nextId += 1;

        const id = this.#nextId;
        const response = new Promise<Response>((resolve, reject) => {
            this.#calls.set(id, { reject, resolve });
        });

        this.#post({ binding, body: this.#sendBody(body), headers, id, key, kind: "call", method, url }, true);
        signal?.addEventListener(
            "abort",
            () => {
                this.#post({ id, kind: "abort" }, true);
            },
            { once: true },
        );

        return response;
    }

    #disconnected(): void {
        if (this.#closed) {
            return;
        }

        this.#closed = true;

        for (const { reject } of this.#calls.values()) {
            reject(threadGone());
        }

        for (const receiver of this.#receivers.values()) {
            receiver.end(threadGone());
        }

        for (const sender of this.#senders.values()) {
            sender.cancel();
        }

        for (const controller of this.#serving.values()) {
            controller.abort();
        }

        for (const connection of this.#connections.values()) {
            connection.terminate();
        }

        for (const { client, transport } of this.#sockets.values()) {
            client.abandon();
            transport.closed(1006, "");
        }
    }

    /** Post everything queued as one batch. */
    #flush(): void {
        const batch = this.#outbox;

        if (batch.length === 0 || this.#closed) {
            return;
        }

        this.#outbox = [];
        this.#port.postMessage(batch);
    }

    /**
     * Queue a message. An `urgent` one (someone waits for it) takes the queue with it at the end of this task; the rest go once
     * the event loop turns, so the frames of an update sent to many sockets cross together.
     */
    #post(message: Message, urgent = false): void {
        if (this.#closed) {
            return;
        }

        if (message.kind !== "control") {
            const last = this.#outbox.at(-1);

            // One update sent to many sockets: the same bytes cross once.
            if (message.kind === "frame" && last?.kind === "frame" && typeof message.data === "string" && last.data === message.data) {
                last.sockets.push(...message.sockets);

                return;
            }

            this.sent += 1;
        }

        this.#outbox.push(message);

        if (urgent) {
            queueMicrotask(() => {
                this.#flush();
            });
        } else if (this.#outbox.length === 1) {
            setImmediate(() => {
                this.#flush();
            });
        }
    }

    #receive(message: Exclude<Message, { kind: "control" }>): void {
        switch (message.kind) {
            case "abandon": {
                this.#sockets.get(message.socket)?.client.abandon();
                this.#sockets.delete(message.socket);
                break;
            }
            case "abort": {
                this.#serving.get(message.id)?.abort();
                break;
            }
            case "attached": {
                const socket = this.#sockets.get(message.socket);

                socket?.client.attach(socket.transport);
                break;
            }
            case "call": {
                this.#serve(message).catch(() => undefined);
                break;
            }
            case "cancel": {
                this.#senders.get(message.stream)?.cancel();
                break;
            }
            case "chunk": {
                this.#receivers.get(message.stream)?.chunk(message.bytes);
                break;
            }
            case "close": {
                this.#connections.get(message.socket)?.close(message.code, message.reason);
                break;
            }
            case "closed": {
                const socket = this.#sockets.get(message.socket);

                this.#sockets.delete(message.socket);
                socket?.transport.closed(message.code, message.reason);
                break;
            }
            case "end": {
                this.#receivers.get(message.stream)?.end(message.error === undefined ? undefined : rebuildError(message.error));
                this.#receivers.delete(message.stream);
                break;
            }
            case "fail": {
                this.#calls.get(message.id)?.reject(rebuildError(message.error));
                this.#calls.delete(message.id);
                break;
            }
            case "frame": {
                const bytes = frameBytes(message.data);

                for (const socket of message.sockets) {
                    this.#sendFrame(socket, message.data, bytes);
                }

                break;
            }
            case "head": {
                this.#calls.get(message.id)?.resolve(this.#toResponse(message));
                this.#calls.delete(message.id);
                break;
            }
            case "read": {
                this.#senders.get(message.stream)?.read(message.bytes);
                break;
            }
            case "received": {
                this.#sockets.get(message.socket)?.transport.received(message.data);
                break;
            }
            case "terminate": {
                this.#connections.get(message.socket)?.terminate();
                break;
            }
            default: {
                this.#sockets.get(message.socket)?.transport.written(message.bytes);
            }
        }
    }

    /** `body` as it crosses: whole when it is text already, else streamed under an id of its own. */
    #sendBody(body: ReadableStream<Uint8Array> | string | undefined): Body | undefined {
        if (body === undefined || typeof body === "string") {
            return body === undefined ? undefined : { whole: body };
        }

        this.#nextId += 1;

        const stream = this.#nextId;
        const sender = sendBody(stream, body, (message) => {
            this.#post(message, true);
        });

        this.#senders.set(stream, sender);
        sender.done.finally(() => this.#senders.delete(stream)).catch(() => undefined);

        return { stream };
    }

    /** Write a frame to a connection here, and tell its shard now and then how much the network has taken. */
    #sendFrame(socket: number, data: OutboundFrame, bytes: number): void {
        this.#connections.get(socket)?.send(data, () => {
            if (!this.#connections.has(socket)) {
                return;
            }

            const written = (this.#written.get(socket) ?? 0) + bytes;

            if (written < UNCONFIRMED_BYTES) {
                this.#written.set(socket, written);
            } else {
                this.#written.delete(socket);
                this.#post({ bytes: written, kind: "written", socket });
            }
        });
    }

    /** `frameBytes`, remembered for the last text: an update to many sockets is the same one each time. */
    #sizeOf(frame: OutboundFrame): number {
        if (frame !== this.#lastFrame.frame) {
            this.#lastFrame = { bytes: frameBytes(frame), frame };
        }

        return this.#lastFrame.bytes;
    }

    /** Answer a call from the other thread. */
    async #serve(call: Extract<Message, { kind: "call" }>): Promise<void> {
        const controller = new AbortController();
        const headers = Object.fromEntries(call.headers);
        const { body, id, method } = call;

        this.#serving.set(id, controller);

        try {
            const request =
                body !== undefined && "whole" in body
                    ? createShardRequest(call.url, { body: body.whole, headers, method, signal: controller.signal })
                    : new Request(call.url, {
                          ...(body === undefined ? {} : { body: this.#receiveBody(body.stream), duplex: "half" }),
                          headers: call.headers,
                          method,
                          signal: controller.signal,
                      });
            const response = await this.#options.onRequest(call.binding, call.key, request);
            const client = takeUpgradeClient(response);
            let answer: ReadableStream<Uint8Array> | string | undefined;

            if (client === undefined && response.body !== null) {
                answer = isWhole(response.headers) ? await response.text() : response.body;
            }

            const sent = this.#sendBody(answer);

            this.#post(
                {
                    body: sent,
                    headers: [...response.headers].filter(([name]) => name !== UPGRADE_TOKEN_HEADER),
                    id,
                    kind: "head",
                    socket: client === undefined ? undefined : this.#shareSocket(client),
                    status: response.status,
                    statusText: response.statusText,
                },
                true,
            );

            if (sent !== undefined && "stream" in sent) {
                await this.#senders.get(sent.stream)?.done;
            }
        } catch (error) {
            this.#post({ error: describeError(error), id, kind: "fail" }, true);
        } finally {
            this.#serving.delete(id);

            // Answered, so nobody reads the rest of an upload the shard left: the other thread must not hold on to it.
            if (body !== undefined && "stream" in body) {
                this.#receivers.get(body.stream)?.discard();
            }
        }
    }

    #receiveBody(stream: number): ReadableStream<Uint8Array> {
        const receiver = receiveBody(
            stream,
            (message) => {
                this.#post(message, true);
            },
            () => {
                this.#receivers.delete(stream);
            },
        );

        this.#receivers.set(stream, receiver);

        return receiver.body;
    }

    /** Give a socket a shard here accepted an id, under which its network connection attaches from the other thread. */
    #shareSocket(client: NodeClientEnd): number {
        this.#nextId += 1;

        const socket = this.#nextId;

        this.#sockets.set(socket, {
            client,
            transport: new RemoteTransport(
                socket,
                (message) => {
                    this.#post(message);
                },
                (frame) => this.#sizeOf(frame),
            ),
        });

        return socket;
    }

    #toResponse({ body, headers, socket, status, statusText }: Extract<Message, { kind: "head" }>): Response {
        if (socket !== undefined) {
            const response = upgradeMarkerFor(this.#connect(socket));

            for (const [name, value] of headers) {
                response.headers.append(name, value);
            }

            return response;
        }

        const init = { headers, status, statusText };

        if (body === undefined) {
            // eslint-disable-next-line unicorn/no-null -- `Response` spells an absent body null, and refuses any other for a 204
            return new Response(null, init);
        }

        return new Response("whole" in body ? body.whole : this.#receiveBody(body.stream), init);
    }

    /** The client end of a socket whose shard is in the other thread. */
    #connect(socket: number): NodeClientEnd {
        let attached = false;

        return new NodeClientEnd(
            (transport) => {
                attached = true;
                this.#connections.set(socket, transport);
                transport.on("message", (data, isBinary) => {
                    if (!Array.isArray(data)) {
                        const text = typeof data === "string" || isBinary ? data : textDecoder.decode(data);

                        this.#post({ data: typeof text === "string" ? text : toArrayBuffer(text), kind: "received", socket }, true);
                    }
                });
                transport.on("error", () => undefined);
                transport.on("close", (code, reason) => {
                    this.#connections.delete(socket);
                    this.#written.delete(socket);
                    this.#post({ code, kind: "closed", reason: reason.toString("utf8"), socket }, true);
                });
                this.#post({ kind: "attached", socket }, true);

                if (this.#closed) {
                    transport.terminate();
                }
            },
            () => {
                if (!attached) {
                    this.#post({ kind: "abandon", socket }, true);
                }
            },
        );
    }
}

export type { ThreadPort };
export { ThreadChannel };
