import { afterEach, describe, expect, it, vi } from "vitest";

import { SSE_IDLE_TIMEOUT_MS, SSE_KEEPALIVE_FRAME, SSE_KEEPALIVE_MS } from "../../../shared/sse";
import { httpStream } from "../src/http-stream";
import { connectLiveStream } from "../src/live-stream";
import { LunoraClient } from "../src/lunora-client";
import type { HttpStreamRef } from "../src/types";

const encoder = new TextEncoder();

/** A response whose body the test feeds by hand. */
const openResponse = (headers: Record<string, string> = {}): { end: () => void; push: (text: string) => void; response: Response } => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
        start: (c) => {
            controller = c;
        },
    });

    return {
        end: () => {
            controller.close();
        },
        push: (text) => {
            controller.enqueue(encoder.encode(text));
        },
        response: new Response(body, { headers }),
    };
};

describe("live stream idle watchdog", () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("reconnects when the connection goes quiet past the idle bound", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const fetchImpl = vi.fn<typeof fetch>(async () => openResponse({ "x-lunora-live-connection": "c" }).response);
        const live = connectLiveStream("/live/posts/connect", { fetch: fetchImpl, idleTimeoutMs: 1000, retryDelay: 100 });

        await vi.advanceTimersByTimeAsync(500);

        expect(fetchImpl).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(2000);

        expect(fetchImpl.mock.calls.length).toBeGreaterThan(1);

        live.close();
    });

    it("stays connected while keepalive comments keep arriving", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        const stream = openResponse({ "x-lunora-live-connection": "c" });
        const fetchImpl = vi.fn<typeof fetch>(async () => stream.response);
        const live = connectLiveStream("/live/posts/connect", { fetch: fetchImpl, idleTimeoutMs: 1000, retryDelay: 100 });

        for (let tick = 0; tick < 8; tick += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential ticks of fake time
            await vi.advanceTimersByTimeAsync(500);
            stream.push(":ka\n\n");
        }

        expect(fetchImpl).toHaveBeenCalledTimes(1);

        live.close();
    });

    it("keeps backing off when the server accepts the connection and drops it at once", async () => {
        expect.assertions(1);

        vi.useFakeTimers();
        vi.spyOn(Math, "random").mockReturnValue(1);

        const fetchImpl = vi.fn<typeof fetch>(async () => {
            const stream = openResponse({ "x-lunora-live-connection": "c" });

            stream.end();

            return stream.response;
        });
        const live = connectLiveStream("/live/posts/connect", { fetch: fetchImpl, idleTimeoutMs: 0, retryDelay: 1000 });

        await vi.advanceTimersByTimeAsync(5000);

        // 1s, 2s, 4s between attempts: attempts at 0s, 1s and 3s. A backoff reset on every 2xx would retry each second.
        expect(fetchImpl).toHaveBeenCalledTimes(3);

        live.close();
    });
});

describe("http stream idle watchdog", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    const route = { method: "GET", path: "/tokens" } as unknown as HttpStreamRef;

    it("reconnects a quiet stream when asked to bound idleness", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        const fetchImpl = vi.fn<typeof fetch>(async () => openResponse().response);
        const stream = httpStream(route, undefined, { fetch: fetchImpl, idleTimeoutMs: 1000, reconnect: true });
        const iterator = stream[Symbol.asyncIterator]();

        iterator.next().catch(() => undefined);

        await vi.advanceTimersByTimeAsync(5000);

        expect(fetchImpl.mock.calls.length).toBeGreaterThan(1);

        stream.cancel();
    });

    it("fails a quiet stream that did not ask to reconnect", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        const fetchImpl = vi.fn<typeof fetch>(async () => openResponse().response);
        const stream = httpStream(route, undefined, { fetch: fetchImpl, idleTimeoutMs: 1000 });
        const outcome = stream[Symbol.asyncIterator]()
            .next()
            .then(
                () => "value",
                (error: unknown) => (error as { code?: string }).code,
            );

        await vi.advanceTimersByTimeAsync(1500);

        await expect(outcome).resolves.toBe("STREAM_IDLE");
    });

    it("fails a silent stream with a retryable STREAM_IDLE after three keepalive intervals by default", async () => {
        expect.assertions(4);

        vi.useFakeTimers();

        const fetchImpl = vi.fn<typeof fetch>(async () => openResponse().response);
        const stream = httpStream(route, undefined, { fetch: fetchImpl });
        let failure: { code?: string; data?: unknown } | undefined;

        stream[Symbol.asyncIterator]()
            .next()
            .catch((error: unknown) => {
                failure = error as { code?: string; data?: unknown };
            });

        await vi.advanceTimersByTimeAsync(SSE_IDLE_TIMEOUT_MS - 1000);

        expect(failure).toBeUndefined();

        await vi.advanceTimersByTimeAsync(2000);

        expect(failure?.code).toBe("STREAM_IDLE");
        expect(failure?.data).toStrictEqual({ retryable: true });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it("stays open past the idle bound while keepalive comments keep arriving", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const body = openResponse();
        const fetchImpl = vi.fn<typeof fetch>(async () => body.response);
        const stream = httpStream(route, undefined, { fetch: fetchImpl });
        let failure: unknown;

        stream[Symbol.asyncIterator]()
            .next()
            .catch((error: unknown) => {
                failure = error;
            });

        // Ten minutes of a handler that never yields: only the server's comment frames cross the wire,
        // each one a full keepalive interval apart, which the default bound must outlast.
        for (let tick = 0; tick < 24; tick += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential ticks of fake time
            await vi.advanceTimersByTimeAsync(SSE_KEEPALIVE_MS);
            body.push(SSE_KEEPALIVE_FRAME);
        }

        expect(failure).toBeUndefined();
        expect(fetchImpl).toHaveBeenCalledTimes(1);

        stream.cancel();
    });

    it("leaves a quiet stream alone when the bound is switched off", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        const fetchImpl = vi.fn<typeof fetch>(async () => openResponse().response);
        const stream = httpStream(route, undefined, { fetch: fetchImpl, idleTimeoutMs: 0, reconnect: true });

        stream[Symbol.asyncIterator]()
            .next()
            .catch(() => undefined);

        await vi.advanceTimersByTimeAsync(600_000);

        expect(fetchImpl).toHaveBeenCalledTimes(1);

        stream.cancel();
    });

    it("forwards idleTimeoutMs from LunoraClient.httpStream", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const fetchImpl = vi.fn<typeof fetch>(async () => openResponse().response);
        const client = new LunoraClient({ fetch: fetchImpl, url: "https://app.example" });
        let failure: { code?: string } | undefined;

        const stream = client.httpStream(route, undefined, { idleTimeoutMs: 1000 });

        stream[Symbol.asyncIterator]()
            .next()
            .catch((error: unknown) => {
                failure = error as { code?: string };
            });

        await vi.advanceTimersByTimeAsync(1500);

        // Well inside the 75s default, so only the forwarded option can have tripped it.
        expect(failure?.code).toBe("STREAM_IDLE");
        expect(fetchImpl).toHaveBeenCalledTimes(1);

        client.close();
    });

    it("reopens a silent stream under the default bound when it asked to reconnect", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        const fetchImpl = vi.fn<typeof fetch>(async () => openResponse().response);
        const stream = httpStream(route, undefined, { fetch: fetchImpl, reconnect: true });

        stream[Symbol.asyncIterator]()
            .next()
            .catch(() => undefined);

        await vi.advanceTimersByTimeAsync(120_000);

        expect(fetchImpl.mock.calls.length).toBeGreaterThan(1);

        stream.cancel();
    });
});
