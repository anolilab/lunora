import { afterEach, describe, expect, it, vi } from "vitest";

import type { RelayStreamOpen } from "../src/relay";
import { pumpRelayStream, RELAY_STREAM_WINDOW_BYTES, RelayStreamSocket } from "../src/relay-stream";

const request: RelayStreamOpen = { args: {}, functionPath: "items:tail", socket: {}, streamId: "s1", type: "relay_stream_open" };

const bodyOf = (...pieces: Uint8Array[]): ReadableStream<Uint8Array> =>
    new ReadableStream({
        start: (controller) => {
            for (const piece of pieces) {
                controller.enqueue(piece);
            }

            controller.close();
        },
    });

const encode = (...frames: Record<string, unknown>[]): Uint8Array => new TextEncoder().encode(frames.map((frame) => `${JSON.stringify(frame)}\n`).join(""));

/** Pump `bodies` in the order they are opened; past the last one the owner does not answer. */
const pump = (bodies: ReadableStream<Uint8Array>[], start: Partial<RelayStreamOpen> = {}) => {
    const sent: string[] = [];
    const opened: RelayStreamOpen[] = [];
    const controller = new AbortController();
    const settled = pumpRelayStream({
        controller,
        dropIfLapsed: () => false,
        open: async (message) => {
            opened.push(message);

            return bodies.shift();
        },
        request: { ...request, ...start },
        ws: { send: (frame) => sent.push(frame) },
    });

    return { controller, opened, sent, settled };
};

describe("pumpRelayStream", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("puts frames back together wherever the body was split, inside a character too", async () => {
        expect.assertions(2);

        const frames = [{ type: "ack" }, { data: "grüße 👋", type: "chunk" }, { type: "complete" }];
        const { sent, settled } = pump([bodyOf(...Array.from(encode(...frames), (byte) => Uint8Array.of(byte)))]);

        await expect(settled).resolves.toBe(true);
        expect(sent).toStrictEqual(frames.map((frame) => JSON.stringify(frame)));
    });

    it("gives up on a durable run after three opens in a row that bring no chunk", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const { opened, settled } = pump([bodyOf(encode({ type: "durable" }, { type: "ack" }, { generation: 9, seq: 4, type: "chunk" }))]);

        await vi.runAllTimersAsync();

        await expect(settled).resolves.toBe(false);
        expect(opened).toHaveLength(4);
        expect(opened.at(-1)).toMatchObject({ generation: 9, sinceChunk: 4 });
    });

    it("asks again for a resume the owner did not answer, from the position the client gave", async () => {
        expect.assertions(2);

        const { opened, settled, sent } = pump([], { generation: 9, sinceChunk: 2 });

        vi.useFakeTimers();
        await vi.runAllTimersAsync();
        await settled;

        expect(opened.map(({ generation, sinceChunk }) => [generation, sinceChunk])).toStrictEqual(Array.from({ length: 4 }, () => [9, 2]));
        expect(sent).toStrictEqual([]);
    });

    it("opens a durable run again from the start when it was cut before its first chunk, and keeps the marker to itself", async () => {
        expect.assertions(3);

        const { opened, sent, settled } = pump([
            bodyOf(encode({ type: "durable" }, { type: "ack" })),
            bodyOf(encode({ type: "durable" }, { type: "ack" }, { generation: 9, seq: 1, type: "chunk" }, { type: "complete" })),
        ]);

        await expect(settled).resolves.toBe(true);
        expect(opened.map(({ sinceChunk }) => sinceChunk)).toStrictEqual([undefined, undefined]);
        expect(sent.map((frame) => (JSON.parse(frame) as { type: string }).type)).toStrictEqual(["ack", "chunk", "complete"]);
    });

    it("does not open an ephemeral stream again", async () => {
        expect.assertions(2);

        const { opened, settled } = pump([bodyOf(encode({ type: "ack" }, { data: 1, type: "chunk" }))]);

        await expect(settled).resolves.toBe(false);
        expect(opened).toHaveLength(1);
    });

    it("cancels a quiet body when the client cancelled as the owner answered", async () => {
        expect.assertions(1);

        const cancelled = Promise.withResolvers<string>();
        const controller = new AbortController();

        await pumpRelayStream({
            controller,
            dropIfLapsed: () => false,
            open: async () => {
                controller.abort();

                return new ReadableStream<Uint8Array>({
                    cancel: () => {
                        cancelled.resolve("cancelled");
                    },
                });
            },
            request,
            ws: { send: () => undefined },
        });

        await expect(cancelled.promise).resolves.toBe("cancelled");
    });

    it("names the run it was given when it opens it again before the first chunk", async () => {
        expect.assertions(2);

        const { opened, settled } = pump([
            bodyOf(encode({ type: "durable" }, { type: "ack" }, { generation: 9, type: "durable" })),
            bodyOf(encode({ type: "durable" }, { type: "ack" }, { type: "complete" })),
        ]);

        await expect(settled).resolves.toBe(true);
        expect(opened.at(-1)).toMatchObject({ generation: 9, sinceChunk: undefined });
    });

    it("does not open a stream again for a socket whose credential lapsed meanwhile", async () => {
        expect.assertions(2);

        const opened: RelayStreamOpen[] = [];
        let lapsed = false;
        const settled = pumpRelayStream({
            controller: new AbortController(),
            dropIfLapsed: () => lapsed,
            open: async (message) => {
                opened.push(message);
                lapsed = true;

                return bodyOf(encode({ type: "durable" }));
            },
            request: { ...request, generation: 9, sinceChunk: 2 },
            ws: { send: () => undefined },
        });

        await expect(settled).resolves.toBe(true);
        expect(opened).toHaveLength(1);
    });

    it("stops waiting to open again when the client cancels", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const { controller, opened, settled } = pump([], { generation: 9, sinceChunk: 2 });

        // Past the immediate second open, into the pause before the third.
        await vi.advanceTimersByTimeAsync(0);
        controller.abort();

        await expect(settled).resolves.toBe(true);
        expect(opened).toHaveLength(2);
    });

    it("does not wait out the pause when the client already cancelled", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const controller = new AbortController();
        const opened: RelayStreamOpen[] = [];
        const settled = pumpRelayStream({
            controller,
            dropIfLapsed: () => false,
            open: async (message) => {
                opened.push(message);

                if (opened.length === 2) {
                    controller.abort();
                }

                return undefined;
            },
            request: { ...request, generation: 9, sinceChunk: 2 },
            ws: { send: () => {} },
        });

        await vi.advanceTimersByTimeAsync(0);

        await expect(settled).resolves.toBe(true);
        expect(opened).toHaveLength(2);
    });
});

describe("pumpRelayStream on a slow socket", () => {
    it.each(["lapse", "cancel"] as const)("sends nothing after a %s that happens while it waits for the socket to drain", async (how) => {
        expect.assertions(3);

        const waiting = Promise.withResolvers<undefined>();
        const room = Promise.withResolvers<undefined>();
        const controller = new AbortController();
        const sent: string[] = [];
        const ws = {
            drained: async () => {
                waiting.resolve(undefined);
                await room.promise;
            },
            send: (frame: string) => sent.push(frame),
        };
        let lapsed = false;
        const happens = {
            cancel: () => {
                controller.abort();
            },
            lapse: () => {
                lapsed = true;
            },
        };
        const settled = pumpRelayStream({
            controller,
            dropIfLapsed: () => lapsed,
            open: async () => bodyOf(encode({ data: 1, type: "chunk" }, { type: "complete" })),
            request,
            ws,
        });

        await waiting.promise;

        happens[how]();
        room.resolve(undefined);

        await expect(settled).resolves.toBe(true);
        expect(sent).toStrictEqual([]);
        expect(controller.signal.aborted).toBe(true);
    });
});

describe("relayStreamSocket", () => {
    it("is backlogged at the window, and drained once the relay has read below it", async () => {
        expect.assertions(4);

        const socket = new RelayStreamSocket({ subs: {} }, () => undefined);
        const reader = socket.body.getReader();
        // Half the window with its newline.
        const half = "x".repeat(RELAY_STREAM_WINDOW_BYTES / 2 - 1);

        socket.send(half);

        expect(socket.backlogged).toBe(false);

        socket.send(half);

        expect(socket.backlogged).toBe(true);

        let drained = false;
        const wait = (async () => {
            await socket.drained();
            drained = true;
        })();

        await Promise.resolve();

        expect(drained).toBe(false);

        await reader.read();
        await wait;

        expect(socket.backlogged).toBe(false);
    });

    it("does not wake a producer until half the window is free", async () => {
        expect.assertions(2);

        const socket = new RelayStreamSocket({ subs: {} }, () => undefined);
        const reader = socket.body.getReader();

        for (let index = 0; index < 8; index += 1) {
            socket.send("x".repeat(RELAY_STREAM_WINDOW_BYTES / 8 - 1));
        }

        const woken = vi.fn<() => void>();
        const wait = socket.drained().then(woken);

        await reader.read();
        await reader.read();
        await new Promise<void>((resolve) => {
            setImmediate(resolve);
        });

        expect(woken).not.toHaveBeenCalled();

        await reader.read();
        await reader.read();
        await wait;

        expect(woken).toHaveBeenCalledTimes(1);
    });

    it("releases a waiting producer and closes once, whichever side ends it", async () => {
        expect.assertions(3);

        const onClosed = vi.fn<() => void>();
        const socket = new RelayStreamSocket({ subs: {} }, onClosed);

        socket.send("x".repeat(RELAY_STREAM_WINDOW_BYTES));

        const wait = socket.drained();

        await socket.body.cancel();
        await wait;
        socket.close();

        expect(onClosed).toHaveBeenCalledTimes(1);
        expect(() => {
            socket.send("late");
        }).toThrow(TypeError);
        expect(socket.backlogged).toBe(false);
    });

    it("delivers what was sent before it closed", async () => {
        expect.assertions(1);

        const socket = new RelayStreamSocket({ subs: {} }, () => undefined);

        socket.send("one");
        socket.send("two");
        socket.close();

        await expect(new Response(socket.body).text()).resolves.toBe("one\ntwo\n");
    });
});
