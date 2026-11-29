import { awaitWsDrain } from "@lunora/shard-engine";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebSocket } from "ws";

import { createNodeSocketHost } from "../src/node-socket-host";
import { createNodeSocketPair } from "../src/node-socket-pair";

/** A `ws` socket stand-in whose outbound buffer the test sets directly. Raises close, and text frames on request. */
class StubTransport {
    public bufferedAmount = 0;

    public readonly closes: number[] = [];

    public readonly sent: unknown[] = [];

    public terminated = 0;

    #onClose: ((code: number, reason: Buffer) => void) | undefined;

    #onMessage: ((data: Buffer, isBinary: boolean) => void) | undefined;

    public close(code = 1000, reason = ""): void {
        this.closes.push(code);
        this.#onClose?.(code, Buffer.from(reason));
    }

    public on(event: string, listener: unknown): this {
        if (event === "close") {
            this.#onClose = listener as (code: number, reason: Buffer) => void;
        }

        if (event === "message") {
            this.#onMessage = listener as (data: Buffer, isBinary: boolean) => void;
        }

        return this;
    }

    public receive(text: string): void {
        this.#onMessage?.(Buffer.from(text), false);
    }

    /** As `ws` does, a destroyed socket reports an abnormal 1006 close. */
    public terminate(): void {
        this.terminated += 1;
        this.#onClose?.(1006, Buffer.from(""));
    }

    public send(data: unknown): void {
        this.sent.push(data);
    }
}

const hub = { close: () => undefined, message: () => undefined };

describe("node socket backpressure", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("counts queued frames in UTF-8 bytes before the handshake, then reads the transport's buffer", () => {
        expect.assertions(5);

        const { client, server } = createNodeSocketPair(hub);

        expect(server.bufferedAmount).toBe(0);

        server.send("héllo");
        server.send(new ArrayBuffer(10));

        expect(server.bufferedAmount).toBe(16);

        const transport = new StubTransport();

        client.attach(transport as unknown as WebSocket);

        expect(transport.sent).toHaveLength(2);

        transport.bufferedAmount = 2_000_000;

        expect(server.bufferedAmount).toBe(2_000_000);

        transport.bufferedAmount = 0;

        expect(server.bufferedAmount).toBe(0);
    });

    it("counts every frame type a handle accepts, so the queued byte count stays finite", () => {
        expect.assertions(3);

        const { client, server } = createNodeSocketPair(hub);
        const frames = [
            "héllo",
            new ArrayBuffer(4),
            new SharedArrayBuffer(3),
            new Uint8Array(new ArrayBuffer(16), 2, 5),
            new DataView(new ArrayBuffer(8), 1, 6),
            new Blob(["blob", "s"]),
        ];

        for (const frame of frames) {
            server.send(frame);
        }

        expect(server.bufferedAmount).toBe(6 + 4 + 3 + 5 + 6 + 5);

        const transport = new StubTransport();

        client.attach(transport as unknown as WebSocket);

        expect(transport.sent).toStrictEqual(frames);
        expect(server.bufferedAmount).toBe(0);
    });

    it("closes a pending socket whose queued frames would pass the 16 MiB ceiling, and never flushes them", () => {
        expect.assertions(4);

        const closes: number[] = [];
        const { client, server } = createNodeSocketPair({
            close: (_socket, code) => {
                closes.push(code);
            },
            message: () => undefined,
        });

        for (let index = 0; index < 16; index += 1) {
            server.send(new ArrayBuffer(1024 * 1024));
        }

        expect(closes).toStrictEqual([]);

        server.send("one byte past the ceiling");
        server.send("after the close");

        expect(closes).toStrictEqual([1013]);

        const transport = new StubTransport();

        client.attach(transport as unknown as WebSocket);

        expect(transport.sent).toHaveLength(0);
        expect(transport.closes).toStrictEqual([1001]);
    });

    it("queues one frame of any size on an empty pending socket", () => {
        expect.assertions(3);

        const closes: number[] = [];
        const { client, server } = createNodeSocketPair({
            close: (_socket, code) => {
                closes.push(code);
            },
            message: () => undefined,
        });

        server.send(new ArrayBuffer(20 * 1024 * 1024));

        expect(server.bufferedAmount).toBe(20 * 1024 * 1024);

        const transport = new StubTransport();

        client.attach(transport as unknown as WebSocket);

        expect(transport.sent).toHaveLength(1);
        expect(closes).toStrictEqual([]);
    });

    it("keeps the reading live on the handle the socket host adopts", () => {
        expect.assertions(3);

        const database = new Database(":memory:");
        const host = createNodeSocketHost(database);
        const { client, server } = host.socket.newPair() as ReturnType<typeof createNodeSocketPair>;
        const handle = host.socket.accept(server, undefined, []);
        const transport = new StubTransport();

        client.attach(transport as unknown as WebSocket);
        transport.bufferedAmount = 3_000_000;

        expect(handle).toBe(server);
        expect(handle.bufferedAmount).toBe(3_000_000);

        transport.bufferedAmount = 0;

        expect(handle.bufferedAmount).toBe(0);

        database.close();
    });

    it("sends up to the 16 MiB ceiling and cuts off a client left above it with 1013, telling the shard once", async () => {
        expect.assertions(7);

        const database = new Database(":memory:");
        const host = createNodeSocketHost(database);
        const shardCloses: [number, string][] = [];

        host.onClose((_socket, code, reason) => {
            shardCloses.push([code, reason]);
        });

        const { client, server } = host.socket.newPair() as ReturnType<typeof createNodeSocketPair>;
        const handle = host.socket.accept(server, undefined, []);
        const transport = new StubTransport();

        client.attach(transport as unknown as WebSocket);
        // Bytes already waiting plus the frame: these 14 fill the buffer to exactly the ceiling.
        transport.bufferedAmount = 16 * 1024 * 1024 - 14;
        handle.send("at the ceiling");

        expect(transport.sent).toStrictEqual(["at the ceiling"]);

        handle.send("over the ceiling");
        handle.send("after the close");

        expect(transport.sent).toStrictEqual(["at the ceiling"]);
        // Destroyed at once, not asked for a closing handshake it would never answer; the 1006 `ws`
        // reports for that is not what the shard hears.
        expect(transport.terminated).toBe(1);
        expect(transport.closes).toStrictEqual([]);
        expect(shardCloses).toStrictEqual([[1013, "client is not reading"]]);

        // The registry drops a socket once the shard's close handler settles.
        await host.drain();

        expect(host.socket.getSockets()).toStrictEqual([]);
        // Nothing more goes out, so the engine's drain wait must not sleep on what the dead buffer holds.
        expect(handle.bufferedAmount).toBe(0);

        database.close();
    });

    it("cuts off a socket with any byte waiting when one frame would take it past the ceiling", () => {
        expect.assertions(3);

        const closes: number[] = [];
        const { client, server } = createNodeSocketPair({
            close: (_socket, code) => {
                closes.push(code);
            },
            message: () => undefined,
        });
        const transport = new StubTransport();

        client.attach(transport as unknown as WebSocket);
        transport.bufferedAmount = 1;
        server.send(new ArrayBuffer(16 * 1024 * 1024));

        // A length, not the frames: a failing diff of a 16 MiB buffer exhausts the worker's heap.
        expect(transport.sent).toHaveLength(0);
        expect(transport.terminated).toBe(1);
        expect(closes).toStrictEqual([1013]);
    });

    it("sends a frame larger than the ceiling on an empty socket", () => {
        expect.assertions(2);

        const closes: number[] = [];
        const { client, server } = createNodeSocketPair({
            close: (_socket, code) => {
                closes.push(code);
            },
            message: () => undefined,
        });
        const transport = new StubTransport();

        client.attach(transport as unknown as WebSocket);
        server.send(new ArrayBuffer(20 * 1024 * 1024));

        expect(transport.sent).toHaveLength(1);
        expect(closes).toStrictEqual([]);
    });

    it("answers a keepalive through the same ceiling as every other frame", () => {
        expect.assertions(3);

        const closes: number[] = [];
        const { client } = createNodeSocketPair({
            close: (_socket, code) => {
                closes.push(code);
            },
            message: () => undefined,
        });
        const transport = new StubTransport();

        client.attach(transport as unknown as WebSocket);
        transport.receive("lunora-ping");

        expect(transport.sent).toStrictEqual(["lunora-pong"]);

        transport.bufferedAmount = 16 * 1024 * 1024;
        transport.receive("lunora-ping");

        expect(transport.sent).toStrictEqual(["lunora-pong"]);
        expect(closes).toStrictEqual([1013]);
    });

    it("holds the engine's drain wait while the transport buffers more than 1 MiB", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const { client, server } = createNodeSocketPair(hub);
        const transport = new StubTransport();

        client.attach(transport as unknown as WebSocket);
        transport.bufferedAmount = 2 * 1024 * 1024;

        let drained = false;
        const wait = (async () => {
            await awaitWsDrain(server);
            drained = true;
        })();

        await vi.advanceTimersByTimeAsync(100);

        expect(drained).toBe(false);

        transport.bufferedAmount = 0;
        await vi.advanceTimersByTimeAsync(20);
        await wait;

        expect(drained).toBe(true);
    });
});
