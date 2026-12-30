import type { NodeSocketTransport, OutboundFrame } from "./node-socket-pair";
import type { Message } from "./thread-messages";

/**
 * How much of a socket's data may be on the network without its shard having heard so. Confirming each frame instead would
 * double the messages of an update.
 */
const UNCONFIRMED_BYTES = 64 * 1024;

/** What a close frame has room for beside its code (RFC 6455). */
const MAX_CLOSE_REASON_BYTES = 123;

const RESERVED_CLOSE_CODES = new Set([1004, 1005, 1006]);

/** Whether an application may close with `code` (RFC 6455, 7.4), as `ws` checks it. */
const isCloseCode = (code: number): boolean => (code >= 1000 && code <= 1014 && !RESERVED_CLOSE_CODES.has(code)) || (code >= 3000 && code <= 4999);

/** The network side of a socket as its shard sees it, when the connection is in the thread at the other end of the channel. */
class RemoteTransport implements NodeSocketTransport {
    #onClose: ((code: number, reason: Buffer) => void) | undefined;

    #onMessage: ((data: ArrayBuffer | string, isBinary: boolean) => void) | undefined;

    readonly #post: (message: Message) => void;

    readonly #sizeOf: (frame: OutboundFrame) => number;

    readonly #socket: number;

    /** Bytes sent and not yet confirmed to be on the network there. */
    #unconfirmed = 0;

    public constructor(socket: number, post: (message: Message) => void, sizeOf: (frame: OutboundFrame) => number) {
        this.#socket = socket;
        this.#post = post;
        this.#sizeOf = sizeOf;
    }

    /** What waits there for certain: up to {@link UNCONFIRMED_BYTES} can be on the network already without this side knowing. */
    public get bufferedAmount(): number {
        return Math.max(0, this.#unconfirmed - UNCONFIRMED_BYTES);
    }

    public close(code?: number, reason?: string): void {
        // Refused here, as a socket in this thread refuses it: in the other one nobody could be told.
        if (code !== undefined && !isCloseCode(code)) {
            throw new RangeError(`WebSocket close code ${String(code)} is not one an application may send`);
        }

        if (reason !== undefined && Buffer.byteLength(reason) > MAX_CLOSE_REASON_BYTES) {
            throw new RangeError(`a WebSocket close reason must not be longer than ${String(MAX_CLOSE_REASON_BYTES)} bytes`);
        }

        this.#post({ code, kind: "close", reason, socket: this.#socket });
    }

    public closed(code: number, reason: string): void {
        this.#unconfirmed = 0;
        this.#onClose?.(code, Buffer.from(reason));
    }

    public on(event: "close" | "error" | "message", listener: (...parameters: never[]) => void): void {
        if (event === "close") {
            this.#onClose = listener as (code: number, reason: Buffer) => void;
        } else if (event === "message") {
            this.#onMessage = listener as (data: ArrayBuffer | string, isBinary: boolean) => void;
        }
        // A transport error is followed by the close it leads to, which is what crosses.
    }

    public received(data: ArrayBuffer | string): void {
        this.#onMessage?.(data, typeof data !== "string");
    }

    public send(data: OutboundFrame): void {
        this.#unconfirmed += this.#sizeOf(data);
        this.#post({ data, kind: "frame", sockets: [this.#socket] });
    }

    public terminate(): void {
        this.#post({ kind: "terminate", socket: this.#socket });
    }

    public written(bytes: number): void {
        this.#unconfirmed = Math.max(0, this.#unconfirmed - bytes);
    }
}

export { RemoteTransport, UNCONFIRMED_BYTES };
