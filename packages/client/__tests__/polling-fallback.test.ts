import { afterEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import { createPollingFallback } from "../src/polling-fallback";
import type { FunctionReference } from "../src/types";

/**
 * The HTTP polling fallback: what keeps live queries moving on a network that
 * refuses the WebSocket upgrade. Two layers are covered here — the state machine
 * on its own (thresholds, overlap, reset), and the client wiring that decides
 * when it engages and where the polled values land.
 */

// --- The state machine ------------------------------------------------------

describe("createPollingFallback", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("does not poll until the failed-open run reaches the threshold", () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const poll = vi.fn<() => Promise<boolean>>(async () => true);
        const fallback = createPollingFallback({ afterFailedAttempts: 3, intervalMs: 1000, onReachable: () => {}, onStateChange: () => {}, poll });

        fallback.noteFailedOpen();
        fallback.noteFailedOpen();
        vi.advanceTimersByTime(5000);

        expect(poll).not.toHaveBeenCalled();
        expect(fallback.isPolling()).toBe(false);
    });

    it("polls immediately at the threshold, then on the interval", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const poll = vi.fn<() => Promise<boolean>>(async () => true);
        const fallback = createPollingFallback({ afterFailedAttempts: 2, intervalMs: 1000, onReachable: () => {}, onStateChange: () => {}, poll });

        fallback.noteFailedOpen();
        fallback.noteFailedOpen();

        // Immediately, not after a full interval: by this point the subscriptions
        // have already been stale across every failed attempt.
        expect(poll).toHaveBeenCalledTimes(1);

        // `...Async` deliberately: each pass only clears its in-flight flag in a
        // `.finally()` microtask, so a synchronous advance would fire the next two
        // timers into the overlap guard and observe ONE call. That is the guard
        // working, but it is not what this test is about.
        await vi.advanceTimersByTimeAsync(2500);

        expect(poll).toHaveBeenCalledTimes(3);
        expect(fallback.isPolling()).toBe(true);
    });

    it("stops polling and forgets the run once a socket opens", () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const poll = vi.fn<() => Promise<boolean>>(async () => true);
        const fallback = createPollingFallback({ afterFailedAttempts: 2, intervalMs: 1000, onReachable: () => {}, onStateChange: () => {}, poll });

        fallback.noteFailedOpen();
        fallback.noteFailedOpen();
        fallback.noteOpen();

        expect(fallback.isPolling()).toBe(false);

        vi.advanceTimersByTime(5000);

        expect(poll).toHaveBeenCalledTimes(1);

        // The run was reset, so a single later failure does not re-engage it.
        fallback.noteFailedOpen();

        expect(fallback.isPolling()).toBe(false);
    });

    it("never overlaps two passes when a poll outlives the interval", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        let release = (): void => {};
        const poll = vi.fn<() => Promise<boolean>>(
            async () =>
                new Promise<boolean>((resolve) => {
                    release = () => {
                        resolve(true);
                    };
                }),
        );
        const fallback = createPollingFallback({ afterFailedAttempts: 1, intervalMs: 100, onReachable: () => {}, onStateChange: () => {}, poll });

        fallback.noteFailedOpen();
        vi.advanceTimersByTime(1000);

        // Ten ticks fired while the first pass was still in flight; stacking
        // requests on the link that is already the reason we are here is exactly
        // what must not happen.
        expect(poll).toHaveBeenCalledTimes(1);

        release();
        await vi.advanceTimersByTimeAsync(100);

        expect(poll).toHaveBeenCalledTimes(2);
    });

    it("stays inert when the interval is zero", () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const poll = vi.fn<() => Promise<boolean>>(async () => true);
        const fallback = createPollingFallback({ afterFailedAttempts: 1, intervalMs: 0, onReachable: () => {}, onStateChange: () => {}, poll });

        fallback.noteFailedOpen();
        fallback.noteFailedOpen();
        vi.advanceTimersByTime(10_000);

        expect(poll).not.toHaveBeenCalled();
        expect(fallback.isPolling()).toBe(false);
    });
});

// --- The client wiring ------------------------------------------------------

interface MockSocket {
    close: () => void;
    open: () => void;
    receive: (frame: unknown) => void;
    refuse: (code: number) => void;
    sent: string[];
    triggerClose: () => void;
}

const sockets: MockSocket[] = [];

/** A socket that only opens when a test says so, so a refused upgrade is modelled exactly. */
const createMockWebSocket = (): typeof WebSocket => {
    class WS {
        public readyState = 0;

        public sent: string[] = [];

        private readonly listeners = new Map<string, ((event?: unknown) => void)[]>();

        public constructor(public readonly url: string) {
            sockets.push(this);
        }

        public addEventListener(type: string, listener: (event?: unknown) => void): void {
            this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
        }

        public close(): void {
            this.readyState = 3;
        }

        public open(): void {
            this.readyState = 1;
            this.dispatch("open");
        }

        public send(data: string): void {
            this.sent.push(data);
        }

        public triggerClose(): void {
            this.readyState = 3;
            this.dispatch("close");
        }

        /** The server closes the socket with a code, as a refused connect frame does. */
        public refuse(code: number): void {
            this.readyState = 3;
            this.dispatch("close", { code, reason: "" });
        }

        /** A server frame, as the shard sends it. */
        public receive(frame: unknown): void {
            this.dispatch("message", { data: JSON.stringify(frame) });
        }

        private dispatch(type: string, event?: unknown): void {
            for (const listener of this.listeners.get(type) ?? []) {
                listener(event);
            }
        }
    }

    return WS as unknown as typeof WebSocket;
};

const fnRef = (ref: string): FunctionReference => {
    return { __lunoraRef: ref };
};

const jsonResponse = (body: unknown): Response => Response.json(body, { headers: { "content-type": "application/json" }, status: 200 });

/**
 * Reconnect settings that make an attempt deterministic and fast: no jitter and a
 * fixed 10ms backoff, so a test can step exactly one attempt at a time without
 * advancing far enough to trip the 10s connect timeout or a poll interval.
 */
const FAST_RECONNECT = { initialDelayMs: 10, jitter: false, maxDelayMs: 10 } as const;

/** One reconnect backoff step — long enough to arm the next socket, short enough to disturb nothing else. */
const STEP_MS = 20;

/** Drive `count` connect attempts that never reach `open`. */
const failOpens = async (count: number): Promise<void> => {
    for (let index = 0; index < count; index += 1) {
        sockets.at(-1)?.triggerClose();
        // eslint-disable-next-line no-await-in-loop -- each attempt must settle before the backoff timer for the next one is armed
        await vi.advanceTimersByTimeAsync(STEP_MS);
    }
};

describe("lunoraClient polling fallback", () => {
    afterEach(() => {
        vi.useRealTimers();
        sockets.length = 0;
    });

    it("refreshes a live query over batch RPC once the socket will not open", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse({ results: [{ body: { result: { count: 7 } }, id: 0, status: 200 }] }));
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        const received: unknown[] = [];

        client.subscribe(fnRef("messages:list"), {}, (value) => received.push(value));

        await failOpens(2);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock.mock.calls[0]?.[0] as string).toContain("/_lunora/rpc-batch");
        // The polled snapshot lands on the same path a server `data` frame takes.
        expect(received).toEqual([{ count: 7 }]);

        client.close();
    });

    it("reports `polling` so a UI can say live-but-degraded", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const client = new LunoraClient({
            fetch: vi.fn<typeof fetch>(async () => jsonResponse({ results: [] })),
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("messages:list"), {}, () => {});

        expect(client.connectionStatus()).toBe("connecting");

        await failOpens(2);

        expect(client.connectionStatus()).toBe("polling");

        client.close();
    });

    it("stops polling the moment a socket opens", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse({ results: [{ body: { result: 1 }, id: 0, status: 200 }] }));
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("messages:list"), {}, () => {});

        await failOpens(2);

        const polledWhileDown = fetchMock.mock.calls.length;

        expect(polledWhileDown).toBeGreaterThan(0);

        sockets.at(-1)?.open();
        // Polling stops once the server admits the socket, not when the upgrade opens.
        sockets.at(-1)?.receive({ subject: null, type: "identity" });
        await vi.advanceTimersByTimeAsync(5000);

        expect(client.connectionStatus()).toBe("connected");
        // Not one more poll after the live channel came back.
        expect(fetchMock).toHaveBeenCalledTimes(polledWhileDown);

        client.close();
    });

    it("sends connect first when a socket opens out of polling and a connected listener sends at once", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse({ results: [{ body: { result: 1 }, id: 0, status: 200 }] }));
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("messages:list"), {}, () => {});
        // A listener that answers `connected` with a frame of its own, as an app's subscribe would.
        client.onConnectionStatus((status) => {
            if (status === "connected") {
                client.subscribe(fnRef("messages:mine"), {}, () => {});
            }
        });

        await failOpens(2);
        sockets.at(-1)?.open();
        await vi.advanceTimersByTimeAsync(0);

        expect(JSON.parse(sockets.at(-1)?.sent[0] ?? "null")).toMatchObject({ type: "connect" });

        client.close();
    });

    it("engages polling when a gated shard refuses every connect frame, after the upgrade opens", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse({ results: [{ body: { result: 1 }, id: 0, status: 200 }] }));
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("messages:list"), {}, () => {});

        // Each upgrade opens, then the shard refuses its connect frame with 4003 and never sends identity.
        for (let attempt = 0; attempt < 2; attempt += 1) {
            sockets.at(-1)?.open();
            sockets.at(-1)?.refuse(4003);
            // eslint-disable-next-line no-await-in-loop -- each refused attempt must settle before the next reconnect is armed
            await vi.advanceTimersByTimeAsync(STEP_MS);
        }

        expect(fetchMock.mock.calls.length).toBeGreaterThan(0);

        client.close();
    });

    it("does not engage for a socket that opened and then dropped", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse({ results: [] }));
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("messages:list"), {}, () => {});

        // Open/drop three times — past the threshold, so only the "did it ever
        // open" test keeps polling off. A flaky link is the reconnect backoff's
        // job; trading a self-healing channel for a permanently slower one would
        // be a bad deal. The replacement socket is opened each round so no attempt
        // is left hanging in `connecting` (which WOULD be a failed open).
        for (let index = 0; index < 3; index += 1) {
            sockets.at(-1)?.open();
            sockets.at(-1)?.triggerClose();
            // eslint-disable-next-line no-await-in-loop -- each bounce must settle before the next backoff is armed
            await vi.advanceTimersByTimeAsync(STEP_MS);
        }

        sockets.at(-1)?.open();

        expect(client.connectionStatus()).not.toBe("polling");
        expect(fetchMock).not.toHaveBeenCalled();

        client.close();
    });

    // The fallback carries no admin exclusion, and that is the right answer: a
    // reserved `__lunora_admin__:*` subscription is an ordinary entry in the
    // subscription registry, and the batch RPC it is re-run over exempts the
    // admin prefix from `authorizeShard` and carries the client's auth token as
    // the bearer the DO's admin gate wants. So a studio panel whose socket is
    // refused degrades to a 5s poll rather than going dark — which is what makes
    // a refused admin upgrade a degradation, not an outage.
    it("polls a reserved admin subscription too, carrying the admin bearer", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse({ results: [{ body: { result: { rows: [] } }, id: 0, status: 200 }] }));
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.setAuthToken("admin-bear", "admin-bear");

        const received: unknown[] = [];

        client.subscribe(fnRef("__lunora_admin__:readTablePage"), { table: "messages" }, (value) => received.push(value));

        await failOpens(2);

        const init = fetchMock.mock.calls[0]?.[1];

        expect(fetchMock.mock.calls[0]?.[0] as string).toContain("/_lunora/rpc-batch");
        expect(new Headers(init?.headers).get("authorization")).toBe("Bearer admin-bear");
        expect(received).toStrictEqual([{ rows: [] }]);

        client.close();
    });

    it("reports the socket's status, not `polling`, while no poll can reach the origin", async () => {
        expect.assertions(4);

        vi.useFakeTimers();

        let online = false;
        const fetchMock = vi.fn<typeof fetch>(async () => {
            if (!online) {
                throw new TypeError("Failed to fetch");
            }

            return jsonResponse({ results: [{ body: { result: 1 }, id: 0, status: 200 }] });
        });
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });
        const statuses: string[] = [];

        client.onConnectionStatus((status) => statuses.push(status));
        client.subscribe(fnRef("messages:list"), {}, () => {});

        await failOpens(2);
        // Five poll intervals, all inside one pending connect attempt.
        await vi.advanceTimersByTimeAsync(5000);

        // One probe at the threshold, then nothing until the next failed open.
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(statuses).not.toContain("polling");

        // The network comes back, but the upgrade is still refused: the probe
        // armed by the next failed open reaches the origin and polling resumes.
        online = true;
        await failOpens(1);

        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(client.connectionStatus()).toBe("polling");

        client.close();
    });

    it("sends writes over HTTP while polling, after the ones queued before it", async () => {
        expect.assertions(4);

        vi.useFakeTimers();

        const writes: string[] = [];
        const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
            if ((input as string).includes("rpc-batch")) {
                return jsonResponse({ results: [{ body: { result: [] }, id: 0, status: 200 }] });
            }

            const { args } = JSON.parse(init?.body as string) as { args: { text: string } };

            writes.push(args.text);

            return jsonResponse({ result: args.text });
        });
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("todos:list"), {}, () => {});

        // Connected once, then moved onto a network that refuses the upgrade.
        sockets.at(-1)?.open();
        await vi.advanceTimersByTimeAsync(10);
        sockets.at(-1)?.triggerClose();
        await vi.advanceTimersByTimeAsync(STEP_MS);

        // Written before polling engages: nothing is known to reach the origin.
        const queued = client.mutation(fnRef("todos:add"), { text: "QUEUED" });

        await vi.advanceTimersByTimeAsync(0);

        expect(writes).toStrictEqual([]);

        await failOpens(2);

        expect(client.connectionStatus()).toBe("polling");

        const live = client.mutation(fnRef("todos:add"), { text: "LIVE" });

        await vi.advanceTimersByTimeAsync(0);

        await expect(Promise.all([queued, live])).resolves.toStrictEqual(["QUEUED", "LIVE"]);
        expect(writes).toStrictEqual(["QUEUED", "LIVE"]);

        client.close();
    });

    it("keeps a write queued past the ambiguous-send cap when its HTTP send never reached the origin", async () => {
        expect.assertions(3);

        vi.useFakeTimers();
        vi.stubGlobal("navigator", { onLine: false });

        let originReachable = false;
        const fetchMock = vi.fn<typeof fetch>(async (input) => {
            if ((input as string).includes("rpc-batch")) {
                return jsonResponse({ results: [{ body: { result: [] }, id: 0, status: 200 }] });
            }

            if (!originReachable) {
                throw new TypeError("Failed to fetch");
            }

            return jsonResponse({ result: "done" });
        });
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("todos:list"), {}, () => {});
        sockets.at(-1)?.open();
        await vi.advanceTimersByTimeAsync(10);
        sockets.at(-1)?.triggerClose();
        await vi.advanceTimersByTimeAsync(STEP_MS);
        await failOpens(2);

        expect(client.connectionStatus()).toBe("polling");

        let outcome = "pending";

        const written = client.mutation(fnRef("todos:add"), { text: "x" }).then(
            (value) => {
                outcome = String(value);

                return undefined;
            },
            () => {
                outcome = "rejected";
            },
        );

        // Far past the replay backoff schedule that exhausts the ambiguous-send cap.
        await vi.advanceTimersByTimeAsync(120_000);

        expect(outcome).toBe("pending");

        originReachable = true;
        await vi.advanceTimersByTimeAsync(120_000);
        await written;

        expect(outcome).toBe("done");

        client.close();
        vi.unstubAllGlobals();
    });

    it("settles the caller at the ambiguous-send cap when the device is online and the send keeps failing", async () => {
        expect.assertions(2);

        vi.useFakeTimers();
        vi.stubGlobal("navigator", { onLine: true });

        const originReachable = false;
        const fetchMock = vi.fn<typeof fetch>(async (input) => {
            if ((input as string).includes("rpc-batch")) {
                return jsonResponse({ results: [{ body: { result: [] }, id: 0, status: 200 }] });
            }

            if (!originReachable) {
                throw new TypeError("Failed to fetch");
            }

            return jsonResponse({ result: "done" });
        });
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("todos:list"), {}, () => {});
        sockets.at(-1)?.open();
        await vi.advanceTimersByTimeAsync(10);
        sockets.at(-1)?.triggerClose();
        await vi.advanceTimersByTimeAsync(STEP_MS);
        await failOpens(2);

        expect(client.connectionStatus()).toBe("polling");

        let outcome = "pending";

        const written = client.mutation(fnRef("todos:add"), { text: "x" }).then(
            (value) => {
                outcome = String(value);

                return undefined;
            },
            () => {
                outcome = "rejected";
            },
        );

        await vi.advanceTimersByTimeAsync(600_000);
        await written;

        expect(outcome).toBe("rejected");

        client.close();
        vi.unstubAllGlobals();
    });

    it("replays a write whose response was lost after it committed, without its precondition", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        // The origin commits the first send, then the response is lost on the way back.
        let committed = false;
        let firstWriteSent = false;
        const fetchMock = vi.fn<typeof fetch>(async (input) => {
            if ((input as string).includes("rpc-batch")) {
                return jsonResponse({ results: [{ body: { result: [] }, id: 0, status: 200 }] });
            }

            if (!firstWriteSent) {
                firstWriteSent = true;
                committed = true;

                throw new TypeError("Failed to fetch");
            }

            return jsonResponse({ result: "done" });
        });
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("todos:list"), {}, () => {});
        sockets.at(-1)?.open();
        await vi.advanceTimersByTimeAsync(10);
        sockets.at(-1)?.triggerClose();
        await vi.advanceTimersByTimeAsync(STEP_MS);
        await failOpens(2);

        let outcome = "pending";

        const written = client.mutation(fnRef("todos:add"), { text: "x" }, { precondition: () => !committed }).then(
            (value) => {
                outcome = String(value);

                return undefined;
            },
            (error: unknown) => {
                outcome = `rejected: ${String(error)}`;
            },
        );

        await vi.advanceTimersByTimeAsync(120_000);
        await written;

        // The commit is what the precondition now sees, so a precondition re-check would reject the write
        // before its replay can deduplicate under the same mutation id.
        expect(committed).toBe(true);
        expect(outcome).toBe("done");

        client.close();
    });

    it("drops a confirmed optimistic layer on a poll sent after the ack, never on one sent before", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        let serverCount = 0;
        let commit = (): void => {};
        const fetchMock = vi.fn<typeof fetch>(async (input) => {
            if ((input as string).includes("rpc-batch")) {
                return jsonResponse({ results: [{ body: { result: { count: serverCount } }, id: 0, status: 200 }] });
            }

            return new Promise<Response>((resolve) => {
                commit = () => {
                    serverCount = 1;
                    resolve(jsonResponse({ commitCursor: 42, result: null }));
                };
            });
        });
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });
        const counter = fnRef("counter:get");
        const seen: unknown[] = [];

        client.subscribe(counter, {}, (value) => seen.push(value));

        await failOpens(2);

        const written = client.mutation(
            fnRef("counter:inc"),
            {},
            {
                optimisticUpdate: (store) => {
                    const current = store.getQuery(counter, {}) as { count: number } | undefined;

                    store.setQuery(counter, {}, { count: (current?.count ?? 0) + 1 });
                },
            },
        );

        // A poll sent while the RPC is still in flight: its snapshot predates the
        // commit, so the prediction must survive it.
        await vi.advanceTimersByTimeAsync(1000);

        expect(seen).toStrictEqual([{ count: 0 }, { count: 1 }]);

        commit();
        await written;

        // Another user writes after this one committed.
        serverCount = 5;
        await vi.advanceTimersByTimeAsync(1000);

        expect(seen.at(-1)).toStrictEqual({ count: 5 });

        client.close();
    });

    it("queues a write on a shard with no live query while the origin is unreachable", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const fetchMock = vi.fn<typeof fetch>(async () => {
            throw new TypeError("Failed to fetch");
        });
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        // Connected once; then the only query goes away, so nothing is polled.
        const unsubscribe = client.subscribe(fnRef("todos:list"), {}, () => {});

        sockets.at(-1)?.open();
        await vi.advanceTimersByTimeAsync(10);
        unsubscribe();
        sockets.at(-1)?.triggerClose();
        await vi.advanceTimersByTimeAsync(STEP_MS);
        await failOpens(2);

        let outcome = "pending";

        client
            .mutation(fnRef("todos:add"), { text: "x" })
            .then(
                () => {
                    outcome = "resolved";

                    return undefined;
                },
                () => {
                    outcome = "rejected";
                },
            )
            .catch(() => undefined);
        await vi.advanceTimersByTimeAsync(0);

        expect(client.connectionStatus()).not.toBe("polling");
        expect(outcome).toBe("pending");
        expect(client.pendingCount()).toBe(1);

        client.close();
    });

    it("drops a poll answered after the identity it was sent for was retired", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        let answer = (): void => {};
        const fetchMock = vi.fn<typeof fetch>(
            async () =>
                new Promise<Response>((resolve) => {
                    answer = () => {
                        resolve(jsonResponse({ results: [{ body: { result: ["A-secret"] }, id: 0, status: 200 }] }));
                    };
                }),
        );
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 60_000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });
        const seen: unknown[] = [];

        client.setAuthToken("jwt-A", "user-A");
        client.subscribe(fnRef("messages:mine"), {}, (value) => seen.push(value));

        // The first poll goes out under user A and stays in flight.
        await failOpens(2);

        client.setAuthToken("jwt-B", "user-B");
        answer();
        await vi.advanceTimersByTimeAsync(0);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(seen).not.toContainEqual(["A-secret"]);

        client.close();
    });

    it("queues a write whose request fails after the network drops mid-polling, and sends it once polls answer again", async () => {
        expect.assertions(4);

        vi.useFakeTimers();

        let online = true;
        const writes: string[] = [];
        const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
            if (!online) {
                throw new TypeError("Failed to fetch");
            }

            if ((input as string).includes("rpc-batch")) {
                return jsonResponse({ results: [{ body: { result: [] }, id: 0, status: 200 }] });
            }

            const { args } = JSON.parse(init?.body as string) as { args: { text: string } };

            writes.push(args.text);

            return jsonResponse({ result: args.text });
        });
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("todos:list"), {}, () => {});
        sockets.at(-1)?.open();
        await vi.advanceTimersByTimeAsync(10);
        sockets.at(-1)?.triggerClose();
        await vi.advanceTimersByTimeAsync(STEP_MS);
        await failOpens(2);

        expect(client.connectionStatus()).toBe("polling");

        // The network drops between two polls: the fallback still reads live.
        online = false;

        let outcome = "pending";

        client
            .mutation(fnRef("todos:add"), { text: "DROPPED" })
            .then(
                (value) => {
                    outcome = `resolved:${String(value)}`;

                    return undefined;
                },
                () => {
                    outcome = "rejected";
                },
            )
            .catch(() => undefined);
        await vi.advanceTimersByTimeAsync(0);

        expect(client.pendingCount()).toBe(1);

        // Back online; the next poll that answers flushes the queue.
        online = true;
        await vi.advanceTimersByTimeAsync(1000);

        expect(writes).toStrictEqual(["DROPPED"]);
        expect(outcome).toBe("resolved:DROPPED");

        client.close();
    });

    it("stops reporting polling when a poll hangs instead of failing", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        let hang = false;
        const fetchMock = vi.fn<typeof fetch>(async () => {
            if (hang) {
                return new Promise<Response>(() => {});
            }

            return jsonResponse({ results: [{ body: { result: 1 }, id: 0, status: 200 }] });
        });
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: { initialDelayMs: 60_000, jitter: false, maxDelayMs: 60_000 },
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });

        client.subscribe(fnRef("messages:list"), {}, () => {});

        sockets.at(-1)?.triggerClose();
        await vi.advanceTimersByTimeAsync(60_000);
        sockets.at(-1)?.triggerClose();

        // "Wi-Fi without internet": the connection is accepted, nothing answers.
        hang = true;
        await vi.advanceTimersByTimeAsync(15_000);

        expect(client.connectionStatus()).not.toBe("polling");

        client.close();
    });

    it("keeps polling the other queries when one has args the codec cannot encode", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse({ results: [{ body: { result: ["ok"] }, id: 0, status: 200 }] }));
        const client = new LunoraClient({
            fetch: fetchMock,
            pollingFallback: { afterFailedAttempts: 2, intervalMs: 1000 },
            reconnect: FAST_RECONNECT,
            url: "https://app.example",
            WebSocket: createMockWebSocket(),
        });
        const good: unknown[] = [];
        const errors: unknown[] = [];

        client.subscribe(fnRef("messages:list"), {}, (value) => good.push(value));
        const args: Record<string, unknown> = { filter: {} };

        client.subscribe(fnRef("messages:search"), args, () => {}, {
            onError: (error) => errors.push(error.code),
        });
        // The caller mutates its args object after subscribing, to a value the
        // codec refuses. The registry holds the same reference.
        (args.filter as Record<string, unknown>).pattern = /x/u;

        await failOpens(2);

        expect(client.connectionStatus()).toBe("polling");
        expect(good).toStrictEqual([["ok"]]);
        expect(errors).toStrictEqual(["WIRE_ENCODE_FAILED"]);

        client.close();
    });
});
