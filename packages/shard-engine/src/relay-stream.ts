/**
 * The transport of one stream a relay-held socket started: a request the owner answers with a body that stays open for the
 * stream's life, one client frame per line. The owner runs the stream against a {@link RelayStreamSocket}, so it takes the same
 * path as a stream on a socket the owner holds; the relay sends each line to its own socket through {@link pumpRelayStream}.
 *
 * Cancelling the body is the only signal that travels from the relay to the owner, and it ends the stream there.
 */

import type { RelayStreamOpen } from "./relay";
import { awaitStreamDelivery, trySendFrame } from "./subscription-delivery";
import type { ShardSocketLike, SocketAttachment } from "./types";

/**
 * How many bytes of one stream may wait on the owner for its relay to read them. A stream past it stops producing (ephemeral) or
 * is detached until the relay catches up (durable), so slow clients cost the owner at most this much each, plus one frame.
 */
const RELAY_STREAM_WINDOW_BYTES = 65_536;

/** How often in a row a relay opens a durable stream again without receiving a chunk before it reports the owner as unavailable. */
const RELAY_STREAM_REOPENS = 3;

/** How long a relay waits before it opens a durable stream again when the first try, made at once, brought no chunk either. */
const RELAY_STREAM_REOPEN_MS = 1000;

/** The owner's stand-in for the relay-held socket a stream belongs to: every frame sent to it becomes a line of the response body. */
class RelayStreamSocket implements ShardSocketLike {
    /** The response body the relay reads. */
    public readonly body: ReadableStream<Uint8Array>;

    private readonly encoder = new TextEncoder();

    private controller: ReadableStreamDefaultController<Uint8Array> | undefined;

    private readonly drainWaiters = new Set<() => void>();

    /** `onClosed` runs once, when the stream has ended here or the relay has cancelled it. */
    public constructor(
        private readonly attachment: SocketAttachment,
        private readonly onClosed: () => void,
    ) {
        this.body = new ReadableStream<Uint8Array>(
            {
                cancel: () => {
                    this.release();
                },
                pull: () => {
                    this.wake();
                },
                start: (controller) => {
                    this.controller = controller;
                },
            },
            { highWaterMark: RELAY_STREAM_WINDOW_BYTES, size: (chunk) => chunk.byteLength },
        );
    }

    /** Whether the relay has a full window of frames left to read. */
    public get backlogged(): boolean {
        return this.controller !== undefined && (this.controller.desiredSize ?? 0) <= 0;
    }

    public deserializeAttachment(): SocketAttachment {
        return this.attachment;
    }

    /** @throws once the stream has closed, as a closed socket does */
    public send(frame: string): void {
        if (this.controller === undefined) {
            throw new TypeError("the relayed stream is closed");
        }

        // `JSON.stringify` escapes a newline inside a string, so a frame is always one line.
        this.controller.enqueue(this.encoder.encode(`${frame}\n`));
    }

    /**
     * A line for the relay alone: this stream is durable, so it may be opened again when the link breaks. Sent ahead of the
     * acknowledgement, and once more with the run's `generation`, which finds the run again before the client has a chunk of it.
     */
    public markDurable(generation?: number): void {
        this.send(JSON.stringify({ generation, type: "durable" }));
    }

    /**
     * Resolves at once with room left. Otherwise it resolves once half the window is free, so a producer is not woken for every frame
     * read, or once the stream has closed.
     */
    public async drained(): Promise<void> {
        if (!this.backlogged) {
            return;
        }

        while (this.controller !== undefined && (this.controller.desiredSize ?? 0) < RELAY_STREAM_WINDOW_BYTES / 2) {
            // eslint-disable-next-line no-await-in-loop -- each read frees a little more
            await new Promise<void>((resolve) => {
                this.drainWaiters.add(resolve);
            });
        }
    }

    /** End the body after the frames already sent. */
    public close(): void {
        const { controller } = this;

        if (controller !== undefined) {
            this.release();
            controller.close();
        }
    }

    private release(): void {
        if (this.controller !== undefined) {
            this.controller = undefined;
            this.wake();
            this.onClosed();
        }
    }

    private wake(): void {
        for (const resolve of this.drainWaiters) {
            resolve();
        }

        this.drainWaiters.clear();
    }
}

/** The lines of `body` as they arrive. Cancels the body when the reader stops early or `signal` aborts, which also ends a pending read. */
const readLines = async function* (body: ReadableStream<Uint8Array>, signal: AbortSignal): AsyncGenerator<string> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const cancel = (): void => {
        // Rejects when the body has already failed: there is nothing left to cancel.
        reader.cancel().catch(() => undefined);
    };
    let partial = "";

    signal.addEventListener("abort", cancel, { once: true });

    try {
        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- a body is read in order
            const { done, value } = await reader.read();

            if (done) {
                return;
            }

            const text = decoder.decode(value, { stream: true });
            let start = 0;

            for (let end = text.indexOf("\n"); end !== -1; end = text.indexOf("\n", start)) {
                yield partial + text.slice(start, end);
                partial = "";
                start = end + 1;
            }

            partial += text.slice(start);
        }
    } finally {
        signal.removeEventListener("abort", cancel);
        cancel();
    }
};

/** Resolves after `ms`, or as soon as `signal` aborts. */
const pause = async (ms: number, signal: AbortSignal): Promise<void> => {
    const elapsed = Promise.withResolvers<undefined>();
    const finish = (): void => {
        elapsed.resolve(undefined);
    };
    const timer = setTimeout(finish, ms);

    signal.addEventListener("abort", finish, { once: true });
    await elapsed.promise;
    signal.removeEventListener("abort", finish);
    clearTimeout(timer);
};

/** What {@link pumpRelayStream} needs from the relay that holds the socket. */
interface RelayStreamPump {
    /** Aborted by an unsubscribe or the socket closing; the pump aborts it itself when the socket may no longer receive. */
    controller: AbortController;
    /** Close the socket when its credential has lapsed; `true` when it was dropped. */
    dropIfLapsed: () => boolean;
    /** Ask the owner to run the stream; `undefined` when it does not answer. */
    open: (request: RelayStreamOpen) => Promise<ReadableStream<Uint8Array> | undefined>;
    request: RelayStreamOpen;
    ws: ShardSocketLike;
}

/**
 * Deliver a stream the owner runs to the socket this relay holds.
 *
 * A body that ends without `complete` or `error` was cut: the owner restarted, or the link broke. A durable run is then opened again
 * after the last chunk the client has, or from the start when it has none, and the owner decides whether it can go on. An ephemeral
 * stream cannot be continued, and running it again would repeat its work, so it ends.
 * @returns `false` when the stream was cut for good, which the client has not been told
 */
const pumpRelayStream = async ({ controller, dropIfLapsed, open, request, ws }: RelayStreamPump): Promise<boolean> => {
    const { signal } = controller;
    /** Read anew each time: an unsubscribe or a close can land during any wait. */
    const isCancelled = (): boolean => signal.aborted;
    let { generation, sinceChunk } = request;
    // A client that asks to resume may be asked for again while the owner has not answered. Once it has, only its own word counts: the
    // function may have stopped being durable since the client got its position.
    let durable = sinceChunk !== undefined;
    let acknowledged = false;
    let cuts = 0;

    /** Deliver one body; `true` once the stream is over for this socket. */
    const deliver = async (body: ReadableStream<Uint8Array>): Promise<boolean> => {
        let marked = false;

        for await (const line of readLines(body, signal)) {
            const frame = JSON.parse(line) as { generation?: number; seq?: number; type: string };

            if (frame.type === "durable") {
                marked = true;
                generation = frame.generation ?? generation;
                continue;
            }

            // The owner acknowledges a stream before its first chunk, with the marker ahead of it when the run is durable.
            if (frame.type === "ack") {
                durable = marked;

                // The client has the acknowledgement of the first open.
                if (acknowledged) {
                    continue;
                }
            }

            if (!(await awaitStreamDelivery(ws, controller, dropIfLapsed)) || !trySendFrame(ws, line)) {
                controller.abort();

                return true;
            }

            if (frame.type === "ack") {
                acknowledged = true;
            } else if (frame.type === "chunk") {
                sinceChunk = frame.seq;
                generation = frame.generation;
                cuts = 0;
            } else {
                return true;
            }
        }

        return false;
    };

    for (;;) {
        // eslint-disable-next-line no-await-in-loop -- each open continues from what the one before delivered
        const body = await open({ ...request, generation, sinceChunk });

        try {
            // eslint-disable-next-line no-await-in-loop -- see above
            if (body !== undefined && (await deliver(body))) {
                return true;
            }
        } catch {
            // The owner went away mid-body: the same as a body that ended early.
        }

        cuts += 1;

        const reopens = durable && cuts <= RELAY_STREAM_REOPENS;

        if (reopens && cuts > 1) {
            // eslint-disable-next-line no-await-in-loop -- see above
            await pause(RELAY_STREAM_REOPEN_MS, signal);
        }

        // The owner starts work on an open, and does not judge the socket's credential.
        if (isCancelled() || dropIfLapsed()) {
            return true;
        }

        if (!reopens) {
            return false;
        }
    }
};

export { pumpRelayStream, RELAY_STREAM_WINDOW_BYTES, RelayStreamSocket };
