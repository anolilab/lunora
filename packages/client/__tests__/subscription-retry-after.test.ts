import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { FunctionReference } from "../src/types";

// --- Test doubles -----------------------------------------------------------

interface MockSocket {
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
    triggerClose: () => void;
    url: string;
}

const sockets: MockSocket[] = [];

/** Browsers dispatch `close` on a later turn, so the mock does too. */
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

        public triggerClose(): void {
            this.readyState = 3;
            this.onclose?.();
            this.dispatch("close");
        }

        public send(data: string): void {
            this.sent.push(data);
        }

        public close(): void {
            this.readyState = 3;

            setTimeout(() => {
                this.triggerClose();
            }, 0);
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

/** The JSON control frames a socket sent, without the connect envelope and keepalive pings. */
const wireFrames = (socket: MockSocket) =>
    socket.sent
        .filter((frame) => frame !== "lunora-ping")
        .map((frame) => JSON.parse(frame))
        .filter((frame) => frame.type !== "connect");

const firstSub = (socket: MockSocket) => wireFrames(socket)[0];

/** Subscribe frames a socket sent for one subscription id. */
const subscribeFramesFor = (socket: MockSocket, id: string) =>
    wireFrames(socket).filter((frame: { id?: string; type: string }) => frame.type === "subscribe" && frame.id === id);

const fnRef = (ref: string): FunctionReference => {
    return { __lunoraRef: ref };
};

const jsonResponse = (body: unknown, init: ResponseInit = {}): Response =>
    Response.json(body, {
        headers: { "content-type": "application/json" },
        status: 200,
        ...init,
    });

// --- Tests ------------------------------------------------------------------

/**
 * A client with one live subscription on an open socket. Reconnects are pushed
 * past every test's horizon, so the only re-subscribe a test can observe is the
 * one a retry hint schedules.
 */
const openSubscription = (subscribers = 1) => {
    const client = new LunoraClient({
        fetch: async () => jsonResponse({ result: null }),
        reconnect: { initialDelayMs: 60_000, jitter: false, maxDelayMs: 60_000 },
        url: "https://app.example",
        WebSocket: createMockWebSocket(),
    });

    const unsubscribes = Array.from({ length: subscribers }, () => client.subscribe(fnRef("items:list"), { page: 1 }, () => undefined));

    const socket = latestSocket();

    socket.open();

    const id = firstSub(socket).id as string;

    return { client, id, socket, unsubscribes };
};

const refreshFailure = (id: string, retryAfterMs?: number) => {
    return {
        error: {
            code: "SUBSCRIPTION_REFRESH_FAILED",
            message: "x",
            ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
        },
        id,
        type: "error",
    };
};

describe("lunoraClient — retry hint on a failing subscription", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        sockets.length = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("re-subscribes once at the hint, not before", () => {
        expect.assertions(2);

        const { id, socket } = openSubscription(3);

        socket.receive(refreshFailure(id, 5000));

        vi.advanceTimersByTime(4999);

        expect(subscribeFramesFor(socket, id)).toHaveLength(1);

        vi.advanceTimersByTime(1);

        expect(subscribeFramesFor(socket, id)).toHaveLength(2);
    });

    it("does not re-subscribe once every subscriber has unsubscribed", () => {
        expect.assertions(1);

        const { id, socket, unsubscribes } = openSubscription(2);

        socket.receive(refreshFailure(id, 5000));

        for (const unsubscribe of unsubscribes) {
            unsubscribe();
        }

        vi.advanceTimersByTime(5000);

        expect(subscribeFramesFor(socket, id)).toHaveLength(1);
    });

    it("does not re-subscribe on a socket that closed before the hint elapsed", () => {
        expect.assertions(2);

        const { id, socket } = openSubscription();

        socket.receive(refreshFailure(id, 5000));
        socket.triggerClose();

        const sentBeforeHint = socket.sent.length;

        vi.advanceTimersByTime(5000);

        expect(socket.sent).toHaveLength(sentBeforeHint);
        expect(sockets).toHaveLength(1);
    });

    it("replaces a pending hint with a later one", () => {
        expect.assertions(2);

        const { id, socket } = openSubscription();

        socket.receive(refreshFailure(id, 5000));

        vi.advanceTimersByTime(1000);

        socket.receive(refreshFailure(id, 8000));

        vi.advanceTimersByTime(4000);

        expect(subscribeFramesFor(socket, id)).toHaveLength(1);

        vi.advanceTimersByTime(4000);

        expect(subscribeFramesFor(socket, id)).toHaveLength(2);
    });

    it("cancels the pending re-subscribe when the subscription receives data", () => {
        expect.assertions(1);

        const { id, socket } = openSubscription();

        socket.receive(refreshFailure(id, 5000));

        vi.advanceTimersByTime(1000);

        socket.receive({ cursor: 7, data: { ok: true }, id, type: "data" });

        vi.advanceTimersByTime(5000);

        expect(subscribeFramesFor(socket, id)).toHaveLength(1);
    });

    it("cancels the pending re-subscribe when a later error carries no hint", () => {
        expect.assertions(1);

        const { id, socket } = openSubscription();

        socket.receive(refreshFailure(id, 5000));

        vi.advanceTimersByTime(1000);

        socket.receive(refreshFailure(id));

        vi.advanceTimersByTime(5000);

        expect(subscribeFramesFor(socket, id)).toHaveLength(1);
    });

    it("keeps the pending re-subscribe when a stale seed arrives after the hint", () => {
        expect.assertions(1);

        const { id, socket } = openSubscription();

        socket.receive({ cursor: 7, data: { ok: true }, epoch: "e1", id, type: "data" });
        socket.receive(refreshFailure(id, 5000));
        socket.receive({ cursor: 3, data: { ok: false }, epoch: "e1", id, type: "data" });

        vi.advanceTimersByTime(5000);

        expect(subscribeFramesFor(socket, id)).toHaveLength(2);
    });

    it("leaves no retry timer behind when an error callback closes the client", () => {
        expect.assertions(1);

        const client = new LunoraClient({
            fetch: async () => jsonResponse({ result: null }),
            reconnect: { initialDelayMs: 60_000, jitter: false, maxDelayMs: 60_000 },
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("items:list"), { page: 1 }, () => undefined, {
            onError: () => {
                client.close();
            },
        });

        const socket = latestSocket();

        socket.open();
        socket.receive(refreshFailure(firstSub(socket).id as string, 5000));
        // Let the socket's deferred close event run.
        vi.advanceTimersByTime(1);

        expect(vi.getTimerCount()).toBe(0);
    });

    it("drops the pending re-subscribe when a manual resnapshot sends its own", () => {
        expect.assertions(2);

        const { client, id, socket } = openSubscription();

        socket.receive(refreshFailure(id, 5000));
        client.resnapshot(fnRef("items:list"), { page: 1 });

        expect(subscribeFramesFor(socket, id)).toHaveLength(2);

        vi.advanceTimersByTime(5000);

        expect(subscribeFramesFor(socket, id)).toHaveLength(2);
    });

    it("holds a joiner off the stale value while the hinted retry is in flight", () => {
        expect.assertions(1);

        const { client, id, socket } = openSubscription();

        socket.receive({ cursor: 7, data: { ok: true }, epoch: "e1", id, type: "data" });
        socket.receive(refreshFailure(id, 5000));

        vi.advanceTimersByTime(5000);

        const seen: unknown[] = [];

        client.subscribe(fnRef("items:list"), { page: 1 }, (value) => {
            seen.push(value);
        });

        expect(seen).toStrictEqual([]);
    });

    it("hands a joiner the retry's snapshot even when it equals the value held", () => {
        expect.assertions(1);

        const { client, id, socket } = openSubscription();

        socket.receive({ cursor: 7, data: [{ _id: "a", text: "x" }], epoch: "e1", id, type: "data" });
        socket.receive(refreshFailure(id, 5000));

        vi.advanceTimersByTime(5000);

        const seen: unknown[] = [];

        client.subscribe(fnRef("items:list"), { page: 1 }, (value) => {
            seen.push(value);
        });
        socket.receive({ cursor: 8, data: [{ _id: "a", text: "x" }], epoch: "e1", id, type: "data" });

        expect(seen).toStrictEqual([[{ _id: "a", text: "x" }]]);
    });

    it("hands a subscriber told of the error the retry's snapshot again, though it equals the value held", () => {
        expect.assertions(1);

        const client = new LunoraClient({
            fetch: async () => jsonResponse({ result: null }),
            reconnect: { initialDelayMs: 60_000, jitter: false, maxDelayMs: 60_000 },
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });
        const log: unknown[] = [];

        client.subscribe(
            fnRef("items:list"),
            { page: 1 },
            (value) => {
                log.push(value);
            },
            {
                onError: (error) => {
                    log.push(error.code);
                },
            },
        );

        const socket = latestSocket();

        socket.open();

        const id = firstSub(socket).id as string;

        socket.receive({ cursor: 7, data: [{ _id: "a", text: "x" }], epoch: "e1", id, type: "data" });
        socket.receive(refreshFailure(id, 5000));

        vi.advanceTimersByTime(5000);

        socket.receive({ cursor: 8, data: [{ _id: "a", text: "x" }], epoch: "e1", id, type: "data" });
        // Once it holds the value again, an equal snapshot is not news.
        socket.receive({ cursor: 9, data: [{ _id: "a", text: "x" }], epoch: "e1", id, type: "data" });

        expect(log).toStrictEqual([[{ _id: "a", text: "x" }], "SUBSCRIPTION_REFRESH_FAILED", [{ _id: "a", text: "x" }]]);
    });

    /** A client that logs each value and error code of one subscription holding the value sent at cursor 10. */
    const openLogged = () => {
        const client = new LunoraClient({
            fetch: async () => jsonResponse({ result: null }),
            reconnect: { initialDelayMs: 60_000, jitter: false, maxDelayMs: 60_000 },
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });
        const log: unknown[] = [];

        client.subscribe(
            fnRef("items:count"),
            {},
            (value) => {
                log.push(value);
            },
            {
                onError: (error) => {
                    log.push(error.code);
                },
            },
        );

        const socket = latestSocket();

        socket.open();

        const id = firstSub(socket).id as string;

        socket.receive({ cursor: 10, data: 5, epoch: "e1", id, type: "data" });

        return { client, id, log, socket };
    };

    const reopen = (socket: MockSocket): MockSocket => {
        socket.triggerClose();
        vi.advanceTimersByTime(60_000);

        const next = latestSocket();

        next.open();

        return next;
    };

    it("hands the held value back when a resume follows the error", () => {
        expect.assertions(2);

        const { client, id, log, socket } = openLogged();

        socket.receive(refreshFailure(id));

        const second = reopen(socket);

        expect(firstSub(second).query.sinceSeq).toBe(10);

        second.receive({ cursor: 12, epoch: "e1", id, type: "resume" });

        expect(log).toStrictEqual([5, "SUBSCRIPTION_REFRESH_FAILED", 5]);

        client.close();
    });

    it("fires no value callback for a resume when the subscribers still hold the value", () => {
        expect.assertions(1);

        const { client, id, log, socket } = openLogged();

        reopen(socket).receive({ cursor: 12, epoch: "e1", id, type: "resume" });

        expect(log).toStrictEqual([5]);

        client.close();
    });

    it("hands the held value back when a settled frame ends the failure and cancels the retry", () => {
        expect.assertions(2);

        const { client, id, log, socket } = openLogged();

        socket.receive(refreshFailure(id, 5000));
        socket.receive({ cursor: 12, epoch: "e1", id, type: "settled" });

        vi.advanceTimersByTime(5000);

        expect(subscribeFramesFor(socket, id)).toHaveLength(1);
        expect(log).toStrictEqual([5, "SUBSCRIPTION_REFRESH_FAILED", 5]);

        client.close();
    });

    it("does not pass off the held value as current when a settled frame follows one it could not decode", () => {
        expect.assertions(2);

        const { client, id, log, socket } = openLogged();

        socket.receive({ cursor: 11, data: ["$lunora.wire$", "bigint", "9".repeat(2000)], epoch: "e1", id, type: "data" });
        socket.receive({ cursor: 12, epoch: "e1", id, type: "settled" });

        expect(log).toStrictEqual([5, "WIRE_DECODE_FAILED"]);
        // Resuming from 12 would skip the value the client never got.
        expect(firstSub(reopen(socket)).query.sinceSeq).toBe(10);

        client.close();
    });

    it("never re-subscribes an error that carries no hint", () => {
        expect.assertions(1);

        const { id, socket } = openSubscription();

        socket.receive(refreshFailure(id));

        vi.advanceTimersByTime(5000);

        expect(subscribeFramesFor(socket, id)).toHaveLength(1);
    });
});

describe("lunoraClient — retry hint on a refused shape", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        sockets.length = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const openShape = () => {
        const client = new LunoraClient({
            fetch: async () => jsonResponse({ result: null }),
            reconnect: { initialDelayMs: 60_000, jitter: false, maxDelayMs: 60_000 },
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });
        const unsubscribe = client.subscribeShape({ name: "items" }, () => undefined, { onError: () => undefined });
        const socket = latestSocket();

        socket.open();

        const id = wireFrames(socket).find((frame: { type: string }) => frame.type === "shape_subscribe").id as string;
        const shapeSubscribes = () => wireFrames(socket).filter((frame: { id?: string; type: string }) => frame.type === "shape_subscribe" && frame.id === id);

        return { client, id, shapeSubscribes, socket, unsubscribe };
    };

    it("re-sends the shape subscribe once at the hint", () => {
        expect.assertions(2);

        const { id, shapeSubscribes, socket } = openShape();

        socket.receive({ error: { code: "REMOTE_DATA_UNAVAILABLE", message: "x", retryAfterMs: 1000 }, id, type: "error" });

        vi.advanceTimersByTime(999);

        expect(shapeSubscribes()).toHaveLength(1);

        vi.advanceTimersByTime(1);

        expect(shapeSubscribes()).toHaveLength(2);
    });

    it("counts the re-sent shape as pending until the server answers it", () => {
        expect.assertions(2);

        const { client, id, socket } = openShape();

        socket.receive({ error: { code: "REMOTE_DATA_UNAVAILABLE", message: "x", retryAfterMs: 1000 }, id, type: "error" });

        expect(client.syncStatus().pendingSubscriptions).toBe(0);

        vi.advanceTimersByTime(1000);

        expect(client.syncStatus().pendingSubscriptions).toBe(1);
    });

    it("does not re-send a shape a sync-status listener unsubscribes when the retry marks it pending", () => {
        expect.assertions(1);

        const { client, id, shapeSubscribes, socket, unsubscribe } = openShape();

        socket.receive({ error: { code: "REMOTE_DATA_UNAVAILABLE", message: "x", retryAfterMs: 1000 }, id, type: "error" });
        client.onSyncStatus((status) => {
            if (status.pendingSubscriptions > 0) {
                unsubscribe();
            }
        });
        vi.advanceTimersByTime(1000);

        expect(shapeSubscribes()).toHaveLength(1);
    });

    it("does not re-send a shape unsubscribed before the hint elapsed", () => {
        expect.assertions(1);

        const { id, shapeSubscribes, socket, unsubscribe } = openShape();

        socket.receive({ error: { code: "REMOTE_DATA_UNAVAILABLE", message: "x", retryAfterMs: 1000 }, id, type: "error" });
        unsubscribe();
        vi.advanceTimersByTime(1000);

        expect(shapeSubscribes()).toHaveLength(1);
    });
});
