import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getRetryAfterMs, isRateLimitedError } from "../src/errors";
import { LunoraClient } from "../src/lunora-client";
import type { FunctionReference } from "../src/types";

/**
 * The server meters `connect`, `subscribe`, `shape_subscribe` and `stream` frames per socket. A refused one is answered
 * with `TOO_MANY_FRAMES` and a `retryAfterMs`, carries no ack, identity or state, and is not processed.
 */

interface MockSocket {
    open: () => void;
    readyState: number;
    receive: (payload: unknown) => void;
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

const framesOf = (socket: MockSocket, type: string, id?: string): { id?: string; type: string }[] =>
    socket.sent
        .filter((frame) => frame !== "lunora-ping")
        .map((frame) => JSON.parse(frame) as { id?: string; type: string })
        .filter((frame) => frame.type === type && (id === undefined || frame.id === id));

const fnRef = (ref: string): FunctionReference => {
    return { __lunoraRef: ref };
};

const newClient = (): LunoraClient =>
    new LunoraClient({
        fetch: async () => Response.json({ result: null }),
        // Reconnects are pushed past every test's horizon: the only re-send a test can see is a retry's.
        reconnect: { initialDelayMs: 600_000, jitter: false, maxDelayMs: 600_000 },
        url: "https://app.example",
        WebSocket: createMockWebSocket(),
    });

/** What the server sends for a frame its per-socket budget refused. */
const refusal = (id: string | undefined, retryAfterMs = 1000): unknown => {
    return {
        code: "TOO_MANY_FRAMES",
        error: { code: "TOO_MANY_FRAMES", message: "this socket is sending frames too fast; retry shortly", retryAfterMs },
        ...(id === undefined ? {} : { id }),
        type: "error",
    };
};

/** One refusal per retry window, as many as `count`: the budget never refills in this socket. */
const refuseRepeatedly = (socket: MockSocket, id: string | undefined, count: number): void => {
    for (let round = 0; round < count; round += 1) {
        socket.receive(refusal(id));
        vi.advanceTimersByTime(1000);
    }
};

const MAX_RETRIES = 5;

describe("a refused subscribe", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        sockets.length = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const open = (onError: (error: { code?: string }) => void = () => undefined) => {
        const client = newClient();

        client.subscribe(fnRef("items:list"), {}, () => undefined, { onError });

        const socket = latestSocket();

        socket.open();

        const id = framesOf(socket, "subscribe")[0]?.id as string;

        return { client, id, socket };
    };

    it("is re-sent after the hint, and tells nobody meanwhile: a refusal about to be retried is not an error", () => {
        expect.assertions(4);

        const onError = vi.fn<(error: { code?: string }) => void>();
        const { id, socket } = open(onError);

        socket.receive(refusal(id));

        expect(onError).not.toHaveBeenCalled();
        expect(framesOf(socket, "subscribe", id)).toHaveLength(1);

        vi.advanceTimersByTime(999);

        expect(framesOf(socket, "subscribe", id)).toHaveLength(1);

        vi.advanceTimersByTime(1);

        expect(framesOf(socket, "subscribe", id)).toHaveLength(2);
    });

    it("still counts as waiting for the server while it is held back, not as answered", () => {
        expect.assertions(2);

        const { client, id, socket } = open();

        socket.receive(refusal(id));

        // The server did not register it: nothing is live until a retry is accepted.
        expect(client.syncStatus().pendingSubscriptions).toBe(1);

        vi.advanceTimersByTime(1000);
        socket.receive({ id, type: "ack" });

        expect(client.syncStatus().pendingSubscriptions).toBe(0);
    });

    it("gives up after a bounded number of refusals in a row, then reports the refusal once and counts as answered, as before", () => {
        expect.assertions(5);

        const onError = vi.fn<(error: { code?: string }) => void>();
        const { client, id, socket } = open(onError);

        refuseRepeatedly(socket, id, MAX_RETRIES);

        // The original frame plus one re-send per retry; the last refusal finds none left.
        expect(framesOf(socket, "subscribe", id)).toHaveLength(MAX_RETRIES + 1);
        expect(onError).not.toHaveBeenCalled();

        socket.receive(refusal(id));
        vi.advanceTimersByTime(60_000);

        expect(framesOf(socket, "subscribe", id)).toHaveLength(MAX_RETRIES + 1);
        expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: "TOO_MANY_FRAMES" }));
        expect(client.syncStatus().pendingSubscriptions).toBe(0);
    });

    it("is owed its retries afresh once a retry was accepted", () => {
        expect.assertions(2);

        const { id, socket } = open();

        refuseRepeatedly(socket, id, MAX_RETRIES - 1);
        socket.receive({ id, type: "ack" });

        const before = framesOf(socket, "subscribe", id).length;

        refuseRepeatedly(socket, id, MAX_RETRIES);

        expect(framesOf(socket, "subscribe", id).length - before).toBe(MAX_RETRIES);

        socket.receive(refusal(id));
        vi.advanceTimersByTime(60_000);

        expect(framesOf(socket, "subscribe", id).length - before).toBe(MAX_RETRIES);
    });
});

describe("a refused shape_subscribe", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        sockets.length = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const open = (onError: (error: { code?: string }) => void = () => undefined) => {
        const client = newClient();

        client.subscribeShape({ name: "items" }, () => undefined, { onError });

        const socket = latestSocket();

        socket.open();

        const id = framesOf(socket, "shape_subscribe")[0]?.id as string;

        return { client, id, socket };
    };

    it("is re-sent after the hint, stays pending and unreported meanwhile, and gives up after a bounded number of refusals", () => {
        expect.assertions(6);

        const onError = vi.fn<(error: { code?: string }) => void>();
        const { client, id, socket } = open(onError);

        socket.receive(refusal(id));

        expect(client.syncStatus().pendingSubscriptions).toBe(1);
        expect(onError).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1000);

        expect(framesOf(socket, "shape_subscribe", id)).toHaveLength(2);

        refuseRepeatedly(socket, id, MAX_RETRIES - 1);
        socket.receive(refusal(id));
        vi.advanceTimersByTime(60_000);

        expect(framesOf(socket, "shape_subscribe", id)).toHaveLength(MAX_RETRIES + 1);
        expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: "TOO_MANY_FRAMES" }));
        expect(client.syncStatus().pendingSubscriptions).toBe(0);
    });
});

describe("a refused stream", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        sockets.length = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const open = () => {
        const client = newClient();
        const iterator = client.stream(fnRef("items:feed") as FunctionReference<"stream">, {})[Symbol.asyncIterator]();
        const socket = latestSocket();

        socket.open();

        const id = framesOf(socket, "stream")[0]?.id as string;

        return { id, iterator, socket };
    };

    it("is re-sent after the hint, and the consumer keeps waiting for it", async () => {
        expect.assertions(3);

        const { id, iterator, socket } = open();
        const next = iterator.next();

        socket.receive(refusal(id));
        vi.advanceTimersByTime(1000);

        expect(framesOf(socket, "stream", id)).toHaveLength(2);

        socket.receive({ data: "first", id, type: "chunk" });

        await expect(next).resolves.toStrictEqual({ done: false, value: "first" });
        expect(framesOf(socket, "stream", id)).toHaveLength(2);
    });

    it("is owed its retries afresh once the server runs it: refusals on separate reconnects do not add up", async () => {
        expect.assertions(3);

        const { id, iterator, socket } = open();
        const first = iterator.next();

        refuseRepeatedly(socket, id, MAX_RETRIES - 2);
        socket.receive({ data: "a", id, type: "chunk" });

        await expect(first).resolves.toStrictEqual({ done: false, value: "a" });

        const second = iterator.next();

        // Together with the first three these are more refusals than the bound, but the stream ran in between.
        refuseRepeatedly(socket, id, MAX_RETRIES - 2);

        expect(framesOf(socket, "stream", id)).toHaveLength(2 * (MAX_RETRIES - 2) + 1);

        socket.receive({ data: "b", id, type: "chunk" });

        await expect(second).resolves.toStrictEqual({ done: false, value: "b" });
    });

    it("fails with the refusal, hint included, once its retries are used up", async () => {
        expect.assertions(4);

        const { id, iterator, socket } = open();
        const next = iterator.next();
        const settled = next.then(
            () => undefined,
            (error: unknown) => error,
        );

        refuseRepeatedly(socket, id, MAX_RETRIES);
        socket.receive(refusal(id, 1000));

        const error = await settled;

        expect(isRateLimitedError(error)).toBe(true);
        expect(getRetryAfterMs(error)).toBe(1000);
        expect(framesOf(socket, "stream", id)).toHaveLength(MAX_RETRIES + 1);

        vi.advanceTimersByTime(60_000);

        expect(framesOf(socket, "stream", id)).toHaveLength(MAX_RETRIES + 1);
    });

    it("fails at once, hint included, when the refusal names none", async () => {
        expect.assertions(3);

        const { id, iterator, socket } = open();
        const settled = iterator.next().then(
            () => undefined,
            (error: unknown) => error,
        );

        socket.receive({ code: "TOO_MANY_REQUESTS", error: { code: "TOO_MANY_REQUESTS", message: "slow down" }, id, type: "error" });

        const error = await settled;

        expect(isRateLimitedError(error)).toBe(true);
        expect(getRetryAfterMs(error)).toBeUndefined();
        expect(framesOf(socket, "stream", id)).toHaveLength(1);
    });
});

describe("a refused connect", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        sockets.length = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const open = () => {
        const client = newClient();

        client.subscribe(fnRef("items:list"), {}, () => undefined);

        const socket = latestSocket();

        socket.open();

        return { client, socket };
    };

    it("is re-sent after the hint", () => {
        expect.assertions(3);

        const { socket } = open();

        socket.receive(refusal("connect"));

        expect(framesOf(socket, "connect")).toHaveLength(1);

        vi.advanceTimersByTime(999);

        expect(framesOf(socket, "connect")).toHaveLength(1);

        vi.advanceTimersByTime(1);

        expect(framesOf(socket, "connect")).toHaveLength(2);
    });

    it("stops being re-sent after a bounded number of refusals in a row, and once the server answers with the identity", () => {
        expect.assertions(3);

        const { socket } = open();

        refuseRepeatedly(socket, "connect", MAX_RETRIES);
        socket.receive(refusal("connect"));
        vi.advanceTimersByTime(60_000);

        expect(framesOf(socket, "connect")).toHaveLength(MAX_RETRIES + 1);

        // A fresh socket answers with its identity: the next refusal is owed its retries again.
        socket.receive({ subject: null, type: "identity" });
        socket.receive(refusal("connect"));
        vi.advanceTimersByTime(1000);

        expect(framesOf(socket, "connect")).toHaveLength(MAX_RETRIES + 2);

        // The answer arrives while the next retry is still pending, and ends it.
        socket.receive(refusal("connect"));
        socket.receive({ subject: null, type: "identity" });
        vi.advanceTimersByTime(60_000);

        expect(framesOf(socket, "connect")).toHaveLength(MAX_RETRIES + 2);
    });

    it("is not mistaken for a refusal that names no frame of this client's", () => {
        expect.assertions(1);

        const { socket } = open();

        socket.receive(refusal(undefined));
        socket.receive(refusal(""));
        vi.advanceTimersByTime(60_000);

        expect(framesOf(socket, "connect")).toHaveLength(1);
    });

    it("is not re-sent once the client is closed", () => {
        expect.assertions(1);

        const { client, socket } = open();

        socket.receive(refusal("connect"));
        client.close();
        vi.advanceTimersByTime(60_000);

        expect(framesOf(socket, "connect")).toHaveLength(1);
    });
});

/**
 * A subscription the app's own limiter refused carries `TOO_MANY_REQUESTS` (the shard sends a refresh failure's own code,
 * with its refresh hint). It is the query's answer, not a frame the shard declined to process: the subscriber hears
 * it at once, every time, and the hint is the server's refresh retry, which this client's frame-retry bound does not cap.
 */
describe("an app-level TOO_MANY_REQUESTS", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        sockets.length = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const appRefusal = (id: string): unknown => {
        return {
            code: "TOO_MANY_REQUESTS",
            error: { code: "TOO_MANY_REQUESTS", message: "rate limit exceeded", retryAfterMs: 1000 },
            id,
            type: "error",
        };
    };

    it("is reported at once on every refusal of a subscribe, and its refresh retry is not capped", () => {
        expect.assertions(4);

        const onError = vi.fn<(error: { code?: string }) => void>();
        const client = newClient();

        client.subscribe(fnRef("items:list"), {}, () => undefined, { onError });

        const socket = latestSocket();

        socket.open();

        const id = framesOf(socket, "subscribe")[0]?.id as string;

        socket.receive(appRefusal(id));

        expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: "TOO_MANY_REQUESTS" }));
        expect(client.syncStatus().pendingSubscriptions).toBe(0);

        for (let round = 1; round <= MAX_RETRIES; round += 1) {
            vi.advanceTimersByTime(1000);
            socket.receive(appRefusal(id));
        }

        // Every refusal reached the subscriber the moment it arrived, past the frame-retry bound too.
        expect(onError).toHaveBeenCalledTimes(MAX_RETRIES + 1);

        const before = framesOf(socket, "subscribe", id).length;

        vi.advanceTimersByTime(1000);

        expect(framesOf(socket, "subscribe", id).length).toBeGreaterThan(before);
    });

    it("is reported once and never re-sent when it carries no hint, as a refused seed does", () => {
        expect.assertions(4);

        const onError = vi.fn<(error: { code?: string }) => void>();
        const client = newClient();

        client.subscribe(fnRef("items:list"), {}, () => undefined, { onError });

        const socket = latestSocket();

        socket.open();

        const id = framesOf(socket, "subscribe")[0]?.id as string;

        socket.receive({ code: "TOO_MANY_REQUESTS", error: { code: "TOO_MANY_REQUESTS", message: "rate limit exceeded" }, id, type: "error" });
        vi.advanceTimersByTime(60_000);

        expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: "TOO_MANY_REQUESTS" }));
        expect(framesOf(socket, "subscribe", id)).toHaveLength(1);
        expect(client.syncStatus().pendingSubscriptions).toBe(0);
        expect(onError).toHaveBeenCalledTimes(1);
    });

    it("is reported at once for a shape_subscribe", () => {
        expect.assertions(2);

        const onError = vi.fn<(error: { code?: string }) => void>();
        const client = newClient();

        client.subscribeShape({ name: "items" }, () => undefined, { onError });

        const socket = latestSocket();

        socket.open();

        const id = framesOf(socket, "shape_subscribe")[0]?.id as string;

        socket.receive(appRefusal(id));

        expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: "TOO_MANY_REQUESTS" }));
        expect(client.syncStatus().pendingSubscriptions).toBe(0);
    });

    it("fails a stream at once, and never re-sends it", async () => {
        expect.assertions(3);

        const client = newClient();
        const iterator = client.stream(fnRef("items:feed") as FunctionReference<"stream">, {})[Symbol.asyncIterator]();
        const socket = latestSocket();

        socket.open();

        const id = framesOf(socket, "stream")[0]?.id as string;
        const settled = iterator.next().then(
            () => undefined,
            (error: unknown) => error,
        );

        socket.receive(appRefusal(id));

        const error = await settled;

        expect((error as { code?: string }).code).toBe("TOO_MANY_REQUESTS");

        vi.advanceTimersByTime(60_000);

        expect(framesOf(socket, "stream", id)).toHaveLength(1);
        expect(isRateLimitedError(error)).toBe(true);
    });

    it("is not taken for a refused connect when it carries the connect id", () => {
        expect.assertions(1);

        const client = newClient();

        client.subscribe(fnRef("items:list"), {}, () => undefined);

        const socket = latestSocket();

        socket.open();
        socket.receive(appRefusal("connect"));
        vi.advanceTimersByTime(60_000);

        expect(framesOf(socket, "connect")).toHaveLength(1);
    });
});
