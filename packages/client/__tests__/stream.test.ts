import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import { createStream, DEFAULT_MAX_BUFFER } from "../src/stream";
import type { FunctionReference } from "../src/types";

// --- Mock WebSocket ---------------------------------------------------------

interface MockSocket {
    addEventListener: (type: string, listener: (event?: unknown) => void) => void;
    close: () => void;
    onclose?: ((event?: unknown) => void) | null;
    onerror?: ((event?: unknown) => void) | null;
    onmessage?: ((event: { data: unknown }) => void) | null;
    onopen?: ((event?: unknown) => void) | null;
    open: () => void;
    readyState: number;
    receive: (payload: unknown) => void;
    send: (data: string) => void;
    sent: string[];
}

const sockets: MockSocket[] = [];

const createMockWebSocket = (): typeof WebSocket => {
    class WS {
        public readonly url: string;

        public readyState = 0;

        public sent: string[] = [];

        public onopen: ((event?: unknown) => void) | null = null;

        public onmessage: ((event: { data: unknown }) => void) | null = null;

        public onclose: ((event?: unknown) => void) | null = null;

        public onerror: ((event?: unknown) => void) | null = null;

        private readonly listeners = new Map<string, ((event?: unknown) => void)[]>();

        public constructor(url: string) {
            this.url = url;
            sockets.push(this);
        }

        public addEventListener(type: string, listener: (event?: unknown) => void): void {
            const existing = this.listeners.get(type) ?? [];

            existing.push(listener);
            this.listeners.set(type, existing);
        }

        public open(): void {
            this.readyState = 1;
            this.onopen?.();
            this.dispatch("open");
        }

        public receive(payload: unknown): void {
            const data = typeof payload === "string" ? payload : JSON.stringify(payload);

            this.onmessage?.({ data });
            this.dispatch("message", { data });
        }

        public send(data: string): void {
            this.sent.push(data);
        }

        public close(): void {
            this.readyState = 3;
            this.onclose?.();
            this.dispatch("close");
        }

        private dispatch(type: string, event?: unknown): void {
            for (const listener of this.listeners.get(type) ?? []) {
                listener(event);
            }
        }
    }

    return WS as unknown as typeof WebSocket;
};

const latestSocket = (): MockSocket => {
    const last = sockets.at(-1);

    if (!last) {
        throw new Error("no socket has been created yet");
    }

    return last;
};

const fnRef = <T = unknown>(reference: string): FunctionReference<"stream", Record<string, never>, T> => {
    return { __lunoraRef: reference };
};

describe("stream", () => {
    beforeEach(() => {
        sockets.length = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // --- createStream unit tests ------------------------------------------------

    describe("createStream", () => {
        it("delivers pushed values to consumers in order", async () => {
            expect.assertions(3);

            const { handle, iterable } = createStream<number>({ onCancel: () => {} });

            for (const value of [1, 2]) {
                handle.push(value);
            }

            const iter = iterable[Symbol.asyncIterator]();

            await expect(iter.next()).resolves.toEqual({ done: false, value: 1 });
            await expect(iter.next()).resolves.toEqual({ done: false, value: 2 });

            handle.complete();

            await expect(iter.next()).resolves.toEqual({ done: true, value: undefined });
        });

        it("pending consumer resolves when a value is pushed later", async () => {
            expect.assertions(1);

            const { handle, iterable } = createStream<string>({ onCancel: () => {} });
            const iter = iterable[Symbol.asyncIterator]();

            const promise = iter.next();

            // Resolve the pending next() with a delayed push.
            queueMicrotask(() => {
                handle.push("delivered");
            });

            await expect(promise).resolves.toEqual({ done: false, value: "delivered" });
        });

        it("error surfaces as a rejection on the next pull", async () => {
            expect.assertions(1);

            const { handle, iterable } = createStream<number>({ onCancel: () => {} });

            handle.fail(new Error("boom"));

            const iter = iterable[Symbol.asyncIterator]();

            await expect(iter.next()).rejects.toThrow("boom");
        });

        it("cancel() invokes onCancel exactly once and closes the iterator", async () => {
            expect.assertions(2);

            const onCancel = vi.fn<() => void>();
            const { iterable } = createStream<number>({ onCancel });

            iterable.cancel();
            iterable.cancel(); // idempotent

            expect(onCancel).toHaveBeenCalledTimes(1);

            const iter = iterable[Symbol.asyncIterator]();

            await expect(iter.next()).resolves.toEqual({ done: true, value: undefined });
        });

        it("backpressure overflow surfaces a STREAM_BACKPRESSURE error", async () => {
            expect.assertions(1);

            const { handle, iterable } = createStream<number>({ maxBuffer: 2, onCancel: () => {} });

            for (const value of [1, 2, 3]) {
                handle.push(value); // third triggers fail
            }

            const iter = iterable[Symbol.asyncIterator]();

            // The first two queued items get cleared on fail; consumer sees the error.
            await expect(iter.next()).rejects.toMatchObject({ code: "STREAM_BACKPRESSURE" });
        });

        it("default buffer is at least 64 chunks", () => {
            expect.assertions(1);

            expect(DEFAULT_MAX_BUFFER).toBeGreaterThanOrEqual(64);
        });

        it("delivers `undefined` chunks without dropping them", async () => {
            expect.assertions(4);

            const { handle, iterable } = createStream<undefined | { ok: boolean }>({ onCancel: () => {} });
            const iter = iterable[Symbol.asyncIterator]();

            // Pending-then-push path: schedule the next() first, then enqueue
            // undefined via the flushOne path.
            const pendingNext = iter.next();

            queueMicrotask(() => {
                handle.push(undefined);
            });

            await expect(pendingNext).resolves.toEqual({ done: false, value: undefined });

            // Buffer-then-shift path: enqueue undefined first, then read it.
            handle.push(undefined);

            await expect(iter.next()).resolves.toEqual({ done: false, value: undefined });

            // Real value after undefined still flows.
            handle.push({ ok: true });

            await expect(iter.next()).resolves.toEqual({ done: false, value: { ok: true } });

            handle.complete();

            await expect(iter.next()).resolves.toEqual({ done: true, value: undefined });
        });
    });

    // --- LunoraClient.stream() integration tests --------------------------------

    describe("lunoraClient.stream()", () => {
        it("fails fast on a tab that holds no socket instead of hanging forever", async () => {
            expect.assertions(1);

            // `ensureSocket` returns before creating a connection whenever this
            // tab is not the cross-tab leader — which includes the window every
            // `crossTabSync` client spends as a follower before it self-promotes.
            // Both send branches were guarded on a connection existing, so this
            // case fell off the end: the stream was recorded and its iterable
            // returned having sent nothing and queued nothing, and the consumer
            // never yielded, never errored and never completed. Cross-tab relays
            // only subscription frames, so a follower genuinely has no stream
            // path — the honest answer is a named failure, not a hang.
            const client = new LunoraClient({ crossTabSync: true, url: "https://app.example", WebSocket: createMockWebSocket() });

            const iterable = client.stream(fnRef<number>("metrics:tick"), {});

            await expect(iterable[Symbol.asyncIterator]().next()).rejects.toMatchObject({ code: "STREAM_DISCONNECTED" });

            client.close();
        });

        it("opens a WS, sends a stream frame, and yields chunks until complete", async () => {
            expect.assertions(3);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });

            const iterable = client.stream(fnRef<{ tick: number }>("metrics:tick"), {});

            // Drive the socket to "open" so the stream frame flushes.
            latestSocket().open();

            const sent = latestSocket().sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);
            const streamFrame = sent.find((f) => f.type === "stream");

            expect(streamFrame).toBeDefined();
            expect(streamFrame).toMatchObject({
                query: { args: {}, functionPath: "metrics:tick" },
                type: "stream",
            });

            const id = streamFrame?.id as string;

            // Server sends chunks.
            latestSocket().receive({ data: { tick: 1 }, id, type: "chunk" });
            latestSocket().receive({ data: { tick: 2 }, id, type: "chunk" });
            latestSocket().receive({ id, type: "complete" });

            const collected: { tick: number }[] = [];

            for await (const chunk of iterable) {
                collected.push(chunk);
            }

            expect(collected).toEqual([{ tick: 1 }, { tick: 2 }]);

            client.close();
        });

        it("cancel() sends an unsubscribe frame and resolves the iterator", async () => {
            expect.assertions(2);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });

            const iterable = client.stream(fnRef<number>("metrics:loop"), {});

            latestSocket().open();
            const sent = latestSocket().sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);
            const id = sent.find((f) => f.type === "stream")?.id as string;

            // Push a value, then cancel before consuming all.
            latestSocket().receive({ data: 1, id, type: "chunk" });

            iterable.cancel();

            const cancelFrame = latestSocket()
                .sent.map((raw) => JSON.parse(raw) as Record<string, unknown>)
                .find((f) => f.type === "unsubscribe" && f.id === id);

            expect(cancelFrame).toBeDefined();

            // The iterator resolves to done after cancel.
            const collected: number[] = [];

            for await (const chunk of iterable) {
                collected.push(chunk);
            }

            // Either we read the buffered chunk before cancel cleared it, or we saw nothing — both are valid termination states.
            expect(collected.length).toBeLessThanOrEqual(1);

            client.close();
        });

        it("a buffer overflow sends one unsubscribe frame, so the server stops the stream", async () => {
            expect.assertions(2);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });
            const iterable = client.stream(fnRef<number>("metrics:loop"), {}, { maxBuffer: 2 });
            const socket = latestSocket();

            socket.open();

            const frames = () => socket.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);
            const id = frames().find((frame) => frame.type === "stream")?.id as string;

            for (const data of [1, 2, 3, 4]) {
                socket.receive({ data, id, type: "chunk" });
            }

            expect(frames().filter((frame) => frame.type === "unsubscribe")).toStrictEqual([{ id, type: "unsubscribe" }]);
            await expect(iterable[Symbol.asyncIterator]().next()).rejects.toMatchObject({ code: "STREAM_BACKPRESSURE" });

            client.close();
        });

        it("sends no unsubscribe frame for a stream the server or the client itself ended", () => {
            expect.assertions(1);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });

            client.stream(fnRef<number>("metrics:boom"), {});
            client.stream(fnRef<number>("metrics:loop"), {});

            const socket = latestSocket();

            socket.open();
            socket.receive({ error: { code: "FORBIDDEN", message: "nope" }, id: "stream_1", type: "error" });
            client.close();

            expect(socket.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>).filter((frame) => frame.type === "unsubscribe")).toStrictEqual([]);
        });

        it("server-side error surfaces as a rejection on the consumer", async () => {
            expect.assertions(1);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });

            const iterable = client.stream(fnRef<number>("metrics:boom"), {});

            latestSocket().open();
            const id = latestSocket()
                .sent.map((raw) => JSON.parse(raw) as Record<string, unknown>)
                .find((f) => f.type === "stream")?.id as string;

            latestSocket().receive({ error: { code: "FORBIDDEN", message: "nope" }, id, type: "error" });

            const consumer = iterable[Symbol.asyncIterator]().next();

            await expect(consumer).rejects.toMatchObject({ code: "FORBIDDEN", message: "nope" });

            client.close();
        });

        it("keeps the server's why explanation on a stream rejection", async () => {
            expect.assertions(1);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });

            const iterable = client.stream(fnRef<number>("metrics:conflict"), {});

            latestSocket().open();
            const id = latestSocket()
                .sent.map((raw) => JSON.parse(raw) as Record<string, unknown>)
                .find((f) => f.type === "stream")?.id as string;

            latestSocket().receive({ error: { code: "CONFLICT", message: "stale", why: "row moved" }, id, type: "error" });

            await expect(iterable[Symbol.asyncIterator]().next()).rejects.toMatchObject({ code: "CONFLICT", why: "row moved" });

            client.close();
        });

        it("keeps the server's docsUrl on a stream rejection", async () => {
            expect.assertions(1);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });

            const iterable = client.stream(fnRef<number>("metrics:conflict"), {});

            latestSocket().open();
            const id = latestSocket()
                .sent.map((raw) => JSON.parse(raw) as Record<string, unknown>)
                .find((f) => f.type === "stream")?.id as string;

            latestSocket().receive({ error: { code: "CONFLICT", docsUrl: "https://lunora.sh/docs/errors#conflict", message: "stale" }, id, type: "error" });

            await expect(iterable[Symbol.asyncIterator]().next()).rejects.toMatchObject({ docsUrl: "https://lunora.sh/docs/errors#conflict" });

            client.close();
        });

        it("keeps the incumbent stream when the server refuses a duplicate id", async () => {
            expect.assertions(3);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });
            const iterable = client.stream(fnRef<number>("metrics:tick"), {});

            latestSocket().open();

            const id = latestSocket()
                .sent.map((raw) => JSON.parse(raw) as Record<string, unknown>)
                .find((frame) => frame.type === "stream")?.id as string;
            const iterator = iterable[Symbol.asyncIterator]();

            latestSocket().receive({ error: { code: "STREAM_ID_IN_USE", message: "duplicate stream id" }, id, type: "error" });
            latestSocket().receive({ data: 42, id, type: "chunk" });
            latestSocket().receive({ id, type: "complete" });

            expect(id).toBe("stream_1");
            await expect(iterator.next()).resolves.toEqual({ done: false, value: 42 });
            await expect(iterator.next()).resolves.toEqual({ done: true, value: undefined });

            client.close();
        });

        it("client.close() fails any in-flight streams", async () => {
            expect.assertions(1);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });

            const iterable = client.stream(fnRef<number>("metrics:keepalive"), {});

            latestSocket().open();

            client.close();

            const consumer = iterable[Symbol.asyncIterator]().next();

            await expect(consumer).rejects.toMatchObject({ code: "CLIENT_CLOSED" });
        });

        it("fails an in-flight stream when the socket disconnects instead of hanging forever", async () => {
            expect.assertions(1);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });

            const iterable = client.stream(fnRef<number>("metrics:tick"), {});

            // Open so the start frame is sent — the server now holds the iterator.
            latestSocket().open();

            const consumer = iterable[Symbol.asyncIterator]().next();

            // Socket bounces (flaky Wi-Fi): the server-side iterator is gone and
            // nothing will resume it. The consumer must see a deterministic
            // rejection rather than an unresolved next().
            latestSocket().close();

            await expect(consumer).rejects.toMatchObject({ code: "STREAM_DISCONNECTED" });

            client.close();
        });

        it("re-sends a durable start frame with the resume watermark and run generation after a bounce", async () => {
            expect.assertions(3);

            vi.useFakeTimers();

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });
            const iterable = client.stream(fnRef<number>("chat:answer"), {});

            const first = latestSocket();

            first.open();

            const { id } = first.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>).find((f) => f.type === "stream") as { id: string };

            // A seq-bearing chunk marks the stream durable; `generation` is the
            // server's stamp for the run these chunks belong to.
            first.receive({ data: 1, generation: 1234, id, seq: 1, type: "chunk" });
            first.receive({ data: 2, generation: 1234, id, seq: 2, type: "chunk" });

            // Socket bounces; the scheduled reconnect brings up a new socket.
            first.close();
            vi.runOnlyPendingTimers();

            const second = latestSocket();

            second.open();

            const resume = second.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>).find((f) => f.type === "stream" && f.id === id);

            expect(resume).toBeDefined();
            // The resume proves both WHERE it left off and WHICH run it left off
            // in, so the server never splices a different run's tail on.
            expect(resume?.sinceChunk).toBe(2);
            expect(resume?.generation).toBe(1234);

            iterable.cancel();
            client.close();
        });

        it("drops the cancel of a durable stream made while disconnected, and never resumes it", async () => {
            expect.assertions(2);

            vi.useFakeTimers();

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });
            const iterable = client.stream(fnRef<number>("chat:answer"), {});

            const first = latestSocket();

            first.open();

            const { id } = first.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>).find((f) => f.type === "stream") as { id: string };

            // A seq-bearing chunk marks the run durable — it outlives the socket.
            first.receive({ data: 1, generation: 1234, id, seq: 1, type: "chunk" });

            // Socket drops. The disconnect path queues a resume frame, and the
            // server detaches this consumer from the run as the socket closes.
            first.close();

            // Consumer gives up while still disconnected. There is nothing left
            // to tell the server: an `unsubscribe` on the next socket would reach
            // a socket the run was never attached to.
            iterable.cancel();

            vi.runOnlyPendingTimers();

            const second = latestSocket();

            second.open();

            const frames = second.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);

            expect(frames.some((f) => f.type === "unsubscribe" && f.id === id)).toBe(false);
            // And no resume may be sent for a run we just cancelled.
            expect(frames.some((f) => f.type === "stream" && f.id === id)).toBe(false);

            client.close();
        });

        it("buffers the start frame while the socket is connecting and flushes it on open", async () => {
            expect.assertions(2);

            const client = new LunoraClient({ url: "https://app.example", WebSocket: createMockWebSocket() });
            const iterable = client.stream(fnRef<number>("metrics:tick"), {});

            // Before open: nothing has gone over the wire yet.
            expect(latestSocket().sent).toHaveLength(0);

            latestSocket().open();

            const flushed = latestSocket().sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);

            expect(flushed.some((f) => f.type === "stream")).toBe(true);

            // Cleanly tear down so the iterator doesn't hang the test process.
            iterable.cancel();
            client.close();
        });
    });
});
