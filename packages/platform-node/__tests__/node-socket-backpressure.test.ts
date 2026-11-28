import { awaitWsDrain } from "@lunora/shard-engine";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebSocket } from "ws";

import { createNodeSocketHost } from "../src/node-socket-host";
import { createNodeSocketPair } from "../src/node-socket-pair";

/** A `ws` socket stand-in whose outbound buffer the test sets directly. Inbound events are never raised. */
class StubTransport {
    public bufferedAmount = 0;

    public readonly sent: (string | ArrayBuffer)[] = [];

    public close(): void {
        this.bufferedAmount = 0;
    }

    public on(): this {
        return this;
    }

    public send(data: string | ArrayBuffer): void {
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
