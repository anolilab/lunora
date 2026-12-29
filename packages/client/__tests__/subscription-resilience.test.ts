import { decodeWire, encodeWire } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef } from "./lib/harness";

/**
 * Resilience of the socket-driven subscription paths: a single bad subscription, a frame the wire codec
 * refuses, and two consumers that happen to share one callback reference.
 */

const { sockets, WebSocket } = createSocketHarness({ emitCloseOnClose: true });

const latestSocket = (): HarnessSocket => {
    const last = sockets.at(-1);

    if (!last) {
        throw new Error("no socket created");
    }

    return last;
};

const makeClient = (): LunoraClient =>
    new LunoraClient({
        url: "https://app.example",
        WebSocket,
    });

/** A `bigint` token `encodeWire` will happily produce but `decodeWire` refuses (digit cap). */
const OVER_LONG_BIGINT = ["$lunora.wire$", "bigint", "9".repeat(2000)];

describe("subscription resilience", () => {
    beforeEach(() => {
        vi.useRealTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        sockets.length = 0;
    });

    it("resubscribes every subscription on reconnect even when one's args were mutated to something unencodable", () => {
        expect.assertions(4);

        vi.useFakeTimers();

        const client = makeClient();
        const mutableArgs: Record<string, unknown> = { q: "ok" };

        client.subscribe(fnRef("poisoned:one"), mutableArgs, () => undefined);
        client.subscribe(fnRef("healthy:two"), { q: "fine" }, () => undefined);

        const first = latestSocket();

        first.open();

        // The caller keeps its own reference to the args object and mutates it
        // after subscribing. The registration must not depend on that object
        // still being wire-encodable.
        mutableArgs.q = /boom/;

        first.triggerClose();
        vi.runOnlyPendingTimers();

        const second = latestSocket();

        expect(second).not.toBe(first);
        expect(() => {
            second.open();
        }).not.toThrow();

        const resent = second.frames().filter((frame) => frame.type === "subscribe");

        // Both legs of the resubscribe loop ran, and the poisoned one went out
        // with the args as they were at subscribe time.
        expect(resent.map((frame) => (frame.query as { functionPath: string }).functionPath)).toStrictEqual(["poisoned:one", "healthy:two"]);
        expect(decodeWire((resent[0]?.query as { args: unknown }).args)).toStrictEqual({ q: "ok" });

        client.close();
    });

    it("routes a frame the wire codec cannot decode to onError instead of throwing out of the message listener", () => {
        expect.assertions(4);

        const client = makeClient();
        const received: unknown[] = [];
        const errors: { code?: string; message: string }[] = [];

        client.subscribe(fnRef("messages:list"), {}, (data) => received.push(data), { onError: (error) => errors.push(error) });

        const socket = latestSocket();

        socket.open();

        const id = socket.frames().find((frame) => frame.type === "subscribe")?.id as string;

        socket.receive({ cursor: 1, data: [{ _id: "a", n: 1 }], id, type: "data" });

        expect(() => {
            socket.receive({ cursor: 2, data: { n: OVER_LONG_BIGINT }, id, type: "data" });
        }).not.toThrow();
        expect(errors).toHaveLength(1);

        // The undecodable frame neither advanced the resume cursor nor replaced
        // the value the subscriber is displaying.
        expect(client.debug().subscriptions[0]?.serverCursor).toBe(1);
        expect(received).toStrictEqual([[{ _id: "a", n: 1 }]]);

        client.close();
    });

    it("decodes a tagged data frame and refuses an over-deep tagless one", () => {
        expect.assertions(3);

        const client = makeClient();
        const received: unknown[] = [];
        const errors: unknown[] = [];

        client.subscribe(fnRef("messages:list"), {}, (data) => received.push(data), { onError: (error) => errors.push(error) });

        const socket = latestSocket();

        socket.open();

        const id = socket.frames().find((frame) => frame.type === "subscribe")?.id as string;
        let deep: unknown = 1;

        for (let level = 0; level < 80; level += 1) {
            deep = { a: deep };
        }

        socket.receive({ cursor: 1, data: encodeWire({ list: [7n], note: "$lunora.wire$" }), id, type: "data" });
        // Past the codec's 64-level cap: a peer-sent frame must hit the decode-failure path, tagged or not.
        socket.receive({ cursor: 2, data: deep, id, type: "data" });

        expect(received).toStrictEqual([{ list: [7n], note: "$lunora.wire$" }]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ code: "WIRE_DECODE_FAILED" });

        client.close();
    });

    it("fails a stream on a chunk the wire codec cannot decode, and stops it on the server", async () => {
        expect.assertions(3);

        const client = makeClient();
        const iterator = client.stream({ __lunoraRef: "chat:answer" }, {})[Symbol.asyncIterator]();
        const socket = latestSocket();

        socket.open();

        const id = socket.frames().find((frame) => frame.type === "stream")?.id as string;

        socket.receive({ data: "before", id, seq: 1, type: "chunk" });

        await expect(iterator.next()).resolves.toStrictEqual({ done: false, value: "before" });

        socket.receive({ data: OVER_LONG_BIGINT, id, seq: 2, type: "chunk" });
        socket.receive({ data: "after", id, seq: 3, type: "chunk" });
        socket.receive({ id, type: "complete" });

        await expect(iterator.next()).rejects.toMatchObject({ code: "WIRE_DECODE_FAILED" });
        expect(socket.frames().filter((frame) => frame.type === "unsubscribe")).toStrictEqual([{ id, type: "unsubscribe" }]);

        client.close();
    });

    it("does not let an undecodable whisper frame escape the message listener", () => {
        expect.assertions(2);

        const client = makeClient();
        const seen: unknown[] = [];

        client.whisperSubscribe("presence", (data) => seen.push(data));

        const socket = latestSocket();

        socket.open();

        expect(() => {
            socket.receive({ data: { n: OVER_LONG_BIGINT }, topic: "presence", type: "whisper" });
        }).not.toThrow();
        expect(seen).toStrictEqual([]);

        client.close();
    });

    it("keeps a shared registration alive for the second consumer when both passed the same callback reference", () => {
        expect.assertions(4);

        const client = makeClient();
        let hits = 0;
        const handler = (): void => {
            hits += 1;
        };

        const unsubscribeOne = client.subscribe(fnRef("messages:list"), {}, handler);
        const unsubscribeTwo = client.subscribe(fnRef("messages:list"), {}, handler);

        const socket = latestSocket();

        socket.open();

        const id = socket.frames().find((frame) => frame.type === "subscribe")?.id as string;

        socket.receive({ cursor: 1, data: [{ _id: "a" }], id, type: "data" });

        // Two consumers, two deliveries.
        expect(hits).toBe(2);

        unsubscribeOne();

        expect(socket.frames().some((frame) => frame.type === "unsubscribe")).toBe(false);

        socket.receive({ cursor: 2, data: [{ _id: "b" }], id, type: "data" });

        expect(hits).toBe(3);

        unsubscribeTwo();

        expect(socket.frames().some((frame) => frame.type === "unsubscribe")).toBe(true);

        client.close();
    });
});
