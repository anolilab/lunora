import { encodeWire } from "@lunora/wire";
import { describe, expect, it, vi } from "vitest";

import { RESUBSCRIBE_CONCURRENCY } from "../src/client-tuning";
import type { LiveStreamSubscribeError } from "../src/live-stream";
import { connectLiveStream } from "../src/live-stream";

/**
 * A controllable SSE response. `send` writes one raw SSE block; `end` closes the
 * stream so the transport schedules a reconnect.
 */
class FakeStream {
    public readonly response: Response;

    private controller!: ReadableStreamDefaultController<Uint8Array>;

    public constructor(connectionId: string) {
        const stream = new ReadableStream<Uint8Array>({
            start: (controller) => {
                this.controller = controller;
            },
        });

        this.response = new Response(stream, { headers: { "x-lunora-live-connection": connectionId } });
    }

    public end(): void {
        this.controller.close();
    }

    public error(): void {
        this.controller.error(new Error("stream dropped"));
    }

    public send(text: string): void {
        this.controller.enqueue(new TextEncoder().encode(text));
    }
}

interface ControlCall {
    action?: string;
    connectionId?: string;
    follow?: number;
    shardKey?: string;
    subscriptionId?: string;
    topic?: string;
}

const setup = (controlStatus?: (body: ControlCall) => number) => {
    const streams: FakeStream[] = [];
    const controls: ControlCall[] = [];
    const controlWaiters: { match: (call: ControlCall) => boolean; resolve: () => void }[] = [];

    /** Resolves once a control call matching `match` has been sent. */
    const untilControl = (match: (call: ControlCall) => boolean): Promise<void> =>
        new Promise((resolve) => {
            controlWaiters.push({ match, resolve });
        });

    const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        let url: string;

        if (typeof input === "string") {
            url = input;
        } else if (input instanceof URL) {
            url = input.href;
        } else {
            url = input.url;
        }

        if (/\/connect(?:\?|$)/u.test(url)) {
            const stream = new FakeStream(`c${String(streams.length + 1)}`);

            streams.push(stream);

            return Promise.resolve(stream.response);
        }

        const body = init?.body;

        const call = (typeof body === "string" ? JSON.parse(body) : {}) as ControlCall;

        controls.push(call);

        for (const waiter of controlWaiters.filter((entry) => entry.match(call))) {
            controlWaiters.splice(controlWaiters.indexOf(waiter), 1);
            waiter.resolve();
        }

        return Promise.resolve(Response.json({ ok: true }, { status: controlStatus?.(call) ?? 200 }));
    };

    return { controls, fetchImpl, streams, untilControl };
};

const liveFrame = (topic: string, payload: unknown): string => `event: live\ndata: ${JSON.stringify({ data: encodeWire(payload), topic })}\n\n`;

const flush = async (turns = 12): Promise<void> => {
    for (let index = 0; index < turns; index += 1) {
        // eslint-disable-next-line no-await-in-loop -- drain queued microtasks so the pump advances
        await Promise.resolve();
    }
};

describe("connectLiveStream", () => {
    it("refuses a re-subscribe made from an error callback on a later task, not in the same pass", async () => {
        expect.hasAssertions();

        let calls = 0;
        let firstPassOver = false;
        let secondCallAfterFirstPass: boolean | undefined;
        const bufferedFetch = (): Promise<Response> =>
            Promise.resolve({ body: undefined, headers: new Headers(), ok: true, status: 200 } as unknown as Response);
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: bufferedFetch });
        const resubscribe = (): void => {
            calls += 1;

            if (calls === 1) {
                queueMicrotask(() => {
                    firstPassOver = true;
                });
            }

            if (calls === 2) {
                secondCallAfterFirstPass = firstPassOver;
            }

            if (calls < 3) {
                live.subscribe({ id: "s1", onError: resubscribe, topic: "feed" });
            }
        };

        live.subscribe({ id: "s1", onError: resubscribe, topic: "feed" });
        await vi.waitFor(() => {
            expect(calls).toBe(3);
        });

        // Iterating the live map would have visited the re-subscribed entry again in the same pass, forever.
        expect(secondCallAfterFirstPass).toBe(true);

        live.close();
    });

    it("stops reconnecting and rejects ready once the runtime's fetch shows it cannot stream", async () => {
        expect.hasAssertions();

        let connects = 0;
        const bufferedFetch = (): Promise<Response> => {
            connects += 1;

            return Promise.resolve({ body: undefined, headers: new Headers(), ok: true, status: 200 } as unknown as Response);
        };
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: bufferedFetch, retryDelay: 1 });

        await expect(live.ready).rejects.toThrow(/streaming-capable fetch/u);

        // A subscriber arriving after the failure hears the same refusal instead of waiting forever.
        const late = await new Promise<LiveStreamSubscribeError>((resolve) => {
            live.subscribe({ id: "late", onError: resolve, topic: "feed" });
        });

        expect(late.message).toMatch(/streaming-capable fetch/u);
        expect(connects).toBe(1);

        live.close();
    });

    it("reconnects on a 204 instead of refusing the subscriptions", async () => {
        expect.hasAssertions();

        const errors: LiveStreamSubscribeError[] = [];
        let connects = 0;
        const noContentFetch = (): Promise<Response> => {
            connects += 1;

            return Promise.resolve(new Response(null, { status: 204 }));
        };
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: noContentFetch, retryDelay: 1 });

        live.subscribe({ id: "s1", onError: (error) => errors.push(error), topic: "feed" });
        await vi.waitFor(() => {
            expect(connects).toBeGreaterThan(1);
        });

        expect(errors).toStrictEqual([]);

        live.close();
    });

    it("tells a subscriber when the runtime's fetch returns no stream body", async () => {
        expect.hasAssertions();

        const errors: LiveStreamSubscribeError[] = [];
        // A buffering fetch (React Native's) hands back a response whose `body` is missing.
        const bufferedFetch = (): Promise<Response> =>
            Promise.resolve({ body: undefined, headers: new Headers(), ok: true, status: 200 } as unknown as Response);
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: bufferedFetch });

        live.subscribe({ id: "s1", onError: (error) => errors.push(error), topic: "feed" });
        await vi.waitFor(() => {
            expect(errors).toHaveLength(1);
        });

        expect(errors[0]?.status).toBe(0);
        expect(errors[0]?.message).toMatch(/streaming-capable fetch/u);

        live.close();
    });

    it("subscribes, delivers events, and unsubscribes over one connection", async () => {
        expect.assertions(5);

        const { controls, fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        expect(live.connectionId).toBe("c1");

        const received: unknown[] = [];
        const off = live.subscribe({ id: "s1", onEvent: (payload) => received.push(payload), topic: "feed" });

        await flush();

        // The subscribe went to the control endpoint, scoped to this connection.
        expect(controls).toEqual([{ action: "subscribe", connectionId: "c1", follow: 1, subscriptionId: "s1", topic: "feed" }]);

        streams[0]?.send(liveFrame("feed", { event: "new_post" }));

        await flush();

        expect(received).toEqual([{ event: "new_post" }]);

        off();

        await flush();

        expect(controls.at(-1)).toEqual({ action: "unsubscribe", connectionId: "c1", subscriptionId: "s1", topic: "feed" });

        // No delivery after the unsubscribe.
        streams[0]?.send(liveFrame("feed", { event: "after" }));

        await flush();

        expect(received).toEqual([{ event: "new_post" }]);

        live.close();
    });

    it("keeps the SSE control body to the connection and subscription, with no stream or shard key", async () => {
        expect.assertions(2);

        const { controls, fetchImpl } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        live.subscribe({ id: "s1", onEvent: () => undefined, topic: "feed" });

        await flush();

        // The WebSocket grant fields (`stream`, `shardKey`) must not leak into the SSE control call.
        expect(Object.keys(controls[0] ?? {})).toStrictEqual(["action", "connectionId", "subscriptionId", "topic", "follow"]);
        expect(controls[0]).toStrictEqual({ action: "subscribe", connectionId: "c1", follow: 1, subscriptionId: "s1", topic: "feed" });

        live.close();
    });

    it("reconnects and re-registers active subscriptions on the new connection", async () => {
        expect.assertions(2);

        const { controls, fetchImpl, streams, untilControl } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, maxDelayMs: 5, retryDelay: 5 });

        await live.ready;

        live.subscribe({ id: "s1", topic: "feed" });

        await flush();

        const reRegistered = untilControl((call) => call.action === "subscribe" && call.connectionId === "c2");

        // Drop the stream; the transport must reconnect and resubscribe.
        streams[0]?.end();

        await reRegistered;

        expect(live.connectionId).toBe("c2");
        expect(controls.filter((call) => call.action === "subscribe")).toEqual([
            { action: "subscribe", connectionId: "c1", follow: 1, subscriptionId: "s1", topic: "feed" },
            { action: "subscribe", connectionId: "c2", follow: 1, subscriptionId: "s1", topic: "feed" },
        ]);

        live.close();
    });

    it("registers a topic subscribed before the first connection, and delivers its events", async () => {
        expect.assertions(3);

        // Before the first connect the shard has no connection to name, so a control call without one is refused with 404.
        const { controls, fetchImpl, streams } = setup((call) => (call.connectionId === undefined ? 404 : 200));
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        const received: unknown[] = [];
        const errors: unknown[] = [];

        live.subscribe({ id: "s1", onError: (error) => errors.push(error), onEvent: (payload) => received.push(payload), topic: "feed" });

        await live.ready;
        await flush();

        // Only the registration on the live connection is sent; no connectionless call precedes it.
        expect(controls).toStrictEqual([{ action: "subscribe", connectionId: "c1", follow: 1, subscriptionId: "s1", topic: "feed" }]);

        streams[0]?.send(liveFrame("feed", { event: "after_connect" }));

        await flush();

        expect(received).toStrictEqual([{ event: "after_connect" }]);
        expect(errors).toStrictEqual([]);

        live.close();
    });

    it("sends the shard named on the connect url with every control call", async () => {
        expect.assertions(2);

        const { controls, fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect?shard=tenant-7", { fetch: fetchImpl });

        await live.ready;

        live.subscribe({ id: "s1", topic: "feed" });

        await flush();

        // Without the shard the control call would miss the connection on another DO.
        expect(controls).toEqual([{ action: "subscribe", connectionId: "c1", follow: 1, shardKey: "tenant-7", subscriptionId: "s1", topic: "feed" }]);
        expect(streams).toHaveLength(1);

        live.close();
    });

    it("refuses to re-use an active subscription id for a different topic", async () => {
        expect.assertions(2);

        const { fetchImpl } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        live.subscribe({ id: "s1", topic: "feed" });

        expect(() => live.subscribe({ id: "s1", topic: "other" })).toThrow(/already follows "feed"/u);

        // The same id for the same topic is a re-subscribe, not a conflict.
        expect(() => live.subscribe({ id: "s1", topic: "feed" })).not.toThrow();

        live.close();
    });

    it("rejects a url that is not a connect route", () => {
        expect.assertions(1);

        expect(() => connectLiveStream("https://x/live/posts")).toThrow(/connect URL/u);
    });

    it("derives the control url from the connect path, keeping the query string as written", async () => {
        expect.assertions(2);

        const { fetchImpl } = setup();
        const urls: string[] = [];
        const fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            if (typeof input === "string") {
                urls.push(input);
            } else {
                urls.push(input instanceof URL ? input.href : input.url);
            }

            return fetchImpl(input, init);
        };

        const live = connectLiveStream("https://x/app/connect/connect?note=/connect&shard=t", { fetch });

        await live.ready;

        live.subscribe({ id: "s1", topic: "feed" });

        await flush();

        // Only the final path segment is swapped; a `/connect` inside the query is left alone.
        expect(urls.at(-1)).toBe("https://x/app/connect/control?note=/connect&shard=t");
        expect(live.connectionId).toBe("c1");

        live.close();
    });

    it("routes a multiplexed frame to every subscription on its topic", async () => {
        expect.assertions(2);

        const { fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const first: unknown[] = [];
        const second: unknown[] = [];

        live.subscribe({ id: "a", onEvent: (payload) => first.push(payload), topic: "t" });
        live.subscribe({ id: "b", onEvent: (payload) => second.push(payload), topic: "t" });

        await flush();

        // A frame on another topic reaches neither.
        streams[0]?.send(liveFrame("other", 1));
        streams[0]?.send(liveFrame("t", 2));

        await flush();

        expect(first).toEqual([2]);
        expect(second).toEqual([2]);

        live.close();
    });

    it("notifies onEvent observers of every event", async () => {
        expect.assertions(1);

        const { fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });
        const seen: { payload: unknown; topic: string }[] = [];

        live.onEvent((event) => seen.push({ payload: event.payload, topic: event.topic }));

        await live.ready;

        streams[0]?.send(liveFrame("feed", "hello"));

        await flush();

        expect(seen).toEqual([{ payload: "hello", topic: "feed" }]);

        live.close();
    });

    it("delivers events framed with CRLF line endings", async () => {
        expect.assertions(1);

        const { fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const received: unknown[] = [];

        live.subscribe({ id: "s1", onEvent: (payload) => received.push(payload), topic: "feed" });

        await flush();

        streams[0]?.send(liveFrame("feed", "crlf").replaceAll("\n", "\r\n"));

        await flush();

        expect(received).toEqual(["crlf"]);

        live.close();
    });

    it("rejects ready when closed before the first connection", async () => {
        expect.assertions(1);

        const live = connectLiveStream("https://x/live/posts/connect", {
            fetch: () =>
                new Promise<Response>(() => {
                    /* never settles: the stream is closed before it connects */
                }),
        });

        live.close();

        await expect(live.ready).rejects.toThrow("closed before the first connection");
    });

    it("keeps the first handler when an active id is re-subscribed to the same topic", async () => {
        expect.assertions(5);

        const { controls, fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const first: unknown[] = [];
        const second: unknown[] = [];
        const offFirst = live.subscribe({ id: "s1", onEvent: (payload) => first.push(payload), topic: "feed" });
        const offSecond = live.subscribe({ id: "s1", onEvent: (payload) => second.push(payload), topic: "feed" });

        await flush();

        // One shard-side subscription serves both handlers.
        expect(controls).toEqual([{ action: "subscribe", connectionId: "c1", follow: 1, subscriptionId: "s1", topic: "feed" }]);

        streams[0]?.send(liveFrame("feed", { event: "one" }));

        await flush();

        expect(first).toEqual([{ event: "one" }]);
        expect(second).toEqual([{ event: "one" }]);

        // Releasing the first handle leaves the registration and the second handler in place.
        offFirst();
        offFirst();

        streams[0]?.send(liveFrame("feed", { event: "two" }));

        await flush();

        expect(second).toEqual([{ event: "one" }, { event: "two" }]);

        offSecond();

        await flush();

        expect(controls.at(-1)).toEqual({ action: "unsubscribe", connectionId: "c1", subscriptionId: "s1", topic: "feed" });

        live.close();
    });

    it("refuses subscribe after close without registering or sending a control call", async () => {
        expect.assertions(2);

        const { controls, fetchImpl } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        live.close();

        expect(() => live.subscribe({ id: "s1", topic: "feed" })).toThrow(/subscribe on a closed stream/u);

        await flush();

        expect(controls).toEqual([]);
    });

    it("delivers a frame whose lines end in a lone carriage return", async () => {
        expect.assertions(1);

        const { fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const received: unknown[] = [];

        live.subscribe({ id: "s1", onEvent: (payload) => received.push(payload), topic: "feed" });

        await flush();

        streams[0]?.send(liveFrame("feed", { event: "cr_only" }).replaceAll("\n", "\r"));
        // A trailing `\r` may be the first half of a `\r\n`, so the frame completes once the next chunk arrives.
        streams[0]?.send(":keepalive\n\n");

        await flush();

        expect(received).toEqual([{ event: "cr_only" }]);
    });

    it("keeps registering and resolves ready when a refusal callback throws", async () => {
        expect.assertions(1);

        const { fetchImpl } = setup((call) => (call.topic === "a" || call.topic === "b" ? 403 : 200));
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });
        const reported: string[] = [];

        // Subscribed before the stream connects, so both refusals arrive inside the registration task.
        live.subscribe({
            id: "a",
            onError: () => {
                throw new Error("listener failure");
            },
            topic: "a",
        });
        live.subscribe({ id: "b", onError: (error) => reported.push(error.topic), topic: "b" });

        await live.ready;

        expect(reported).toEqual(["b"]);
    });

    it("reports a refused subscribe to its onError, drops it, and accepts a later subscribe with the same id", async () => {
        expect.assertions(3);

        const { controls, fetchImpl } = setup((call) => (call.topic === "secret" ? 403 : 200));
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const errors: unknown[] = [];

        live.subscribe({ id: "s1", onError: (error) => errors.push(error), topic: "secret" });

        // The refusal arrives after the control reply, which takes a few turns on a loaded runner, so poll for it.
        await vi.waitFor(() => {
            if (errors.length === 0) {
                throw new Error("refusal not reported yet");
            }
        });

        expect(errors).toEqual([{ status: 403, subscriptionId: "s1", topic: "secret" }]);

        // The refused subscription is gone, so the same id can be reused for another topic.
        expect(() => live.subscribe({ id: "s1", topic: "open" })).not.toThrow();

        await vi.waitFor(() => {
            if (controls.filter((call) => call.topic === "open").length === 0) {
                throw new Error("re-subscribe not sent yet");
            }
        });

        expect(controls.filter((call) => call.topic === "open")).toHaveLength(1);
    });

    it("stops reporting a refusal to a handle that unsubscribed from a shared registration", async () => {
        expect.assertions(1);

        const { fetchImpl } = setup((call) => (call.action === "subscribe" ? 403 : 200));
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });
        const reported: string[] = [];

        // Two handles share one subscription id; the first releases before the connection registers it.
        const releaseFirst = live.subscribe({ id: "s1", onError: () => reported.push("first"), topic: "feed" });

        live.subscribe({ id: "s1", onError: () => reported.push("second"), topic: "feed" });
        releaseFirst();

        // The refusal lands inside the registration that `ready` waits for.
        await live.ready;

        expect(reported).toEqual(["second"]);
    });

    it("does not send a subscribe on the dropped connection while the reconnect is in flight", async () => {
        expect.assertions(3);

        const streams: FakeStream[] = [];
        const heldConnects: ((response: Response) => void)[] = [];
        const controls: ControlCall[] = [];
        const reconnecting = Promise.withResolvers<undefined>();
        const reRegistered = Promise.withResolvers<undefined>();
        let connects = 0;

        const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            const url = input instanceof Request ? input.url : String(input);

            if (/\/connect(?:\?|$)/u.test(url)) {
                connects += 1;

                // The first connection is served at once; the reconnect is held open until the test answers it.
                if (connects === 1) {
                    const stream = new FakeStream("c1");

                    streams.push(stream);

                    return Promise.resolve(stream.response);
                }

                return new Promise<Response>((resolve, reject) => {
                    init?.signal?.addEventListener("abort", () => {
                        reject(new DOMException("aborted", "AbortError"));
                    });
                    heldConnects.push(resolve);
                    reconnecting.resolve(undefined);
                });
            }

            const body = init?.body;
            const call = (typeof body === "string" ? JSON.parse(body) : {}) as ControlCall;

            controls.push(call);

            if (call.connectionId === "c2") {
                reRegistered.resolve(undefined);
            }

            // The shard no longer knows the dropped connection.
            return Promise.resolve(Response.json({ ok: true }, { status: call.connectionId === "c1" ? 404 : 200 }));
        };

        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, retryDelay: 1 });

        await live.ready;

        streams[0]?.end();

        await reconnecting.promise;

        live.subscribe({ id: "s1", topic: "feed" });

        // A control call goes out within a few microtasks of `subscribe`; one naming c1 would be
        // refused, and the refusal would abort the held reconnect.
        await flush();

        expect(controls).toStrictEqual([]);

        // The reconnect lands: the subscribe it held back registers on the new connection.
        heldConnects[0]?.(new FakeStream("c2").response);
        await reRegistered.promise;

        expect(connects).toBe(2);
        expect(controls).toStrictEqual([{ action: "subscribe", connectionId: "c2", follow: 1, subscriptionId: "s1", topic: "feed" }]);

        live.close();
    });

    it("does not let a stale subscribe reply drop the connection after its subscription was released", async () => {
        expect.assertions(2);

        const streams: FakeStream[] = [];
        const controls: ControlCall[] = [];
        const connectSignals: (AbortSignal | undefined)[] = [];
        const firstReplyHeld = Promise.withResolvers<(response: Response) => void>();
        const reSubscribed = Promise.withResolvers<undefined>();

        const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            const url = input instanceof Request ? input.url : String(input);

            if (/\/connect(?:\?|$)/u.test(url)) {
                const stream = new FakeStream(`c${String(streams.length + 1)}`);

                streams.push(stream);
                connectSignals.push(init?.signal ?? undefined);

                // A real fetch errors the body when its signal aborts; closing the stream stands in for that.
                init?.signal?.addEventListener("abort", () => {
                    stream.end();
                });

                return Promise.resolve(stream.response);
            }

            const body = init?.body;
            const call = (typeof body === "string" ? JSON.parse(body) : {}) as ControlCall;

            controls.push(call);

            // The first subscribe's reply is held, so it lands after the id has been released and re-used.
            if (controls.length === 1) {
                return new Promise<Response>((resolve) => {
                    firstReplyHeld.resolve(resolve);
                });
            }

            // The re-subscribe, queued behind the held reply and the release, goes last.
            if (controls.length === 3) {
                reSubscribed.resolve(undefined);
            }

            return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
        };

        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, retryDelay: 1 });

        await live.ready;

        const release = live.subscribe({ id: "s1", topic: "feed" });

        release();
        live.subscribe({ id: "s1", topic: "feed" });

        // The release and the re-subscribe queue behind the held reply, so only that reply is on the wire now.
        const holdFirstReply = await firstReplyHeld.promise;

        holdFirstReply(Response.json({ ok: false }, { status: 404 }));
        // The chain behind the stale reply has run, so the reply has been handled.
        await reSubscribed.promise;

        // Handled as a refusal, it would have aborted the connection and sent the client reconnecting.
        expect(connectSignals[0]?.aborted).toBe(false);
        expect(streams).toHaveLength(1);

        live.close();
    });

    it("does not send a control call that was queued behind one close() cancelled", async () => {
        expect.assertions(1);

        const controls: ControlCall[] = [];
        const subscribeSent = Promise.withResolvers<undefined>();

        const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            const url = input instanceof Request ? input.url : String(input);

            if (/\/connect(?:\?|$)/u.test(url)) {
                return Promise.resolve(new FakeStream("c1").response);
            }

            const body = init?.body;

            controls.push((typeof body === "string" ? JSON.parse(body) : {}) as ControlCall);
            subscribeSent.resolve(undefined);

            // Held until the signal aborts, as a real fetch is.
            return new Promise<Response>((_resolve, reject) => {
                init?.signal?.addEventListener("abort", () => {
                    reject(new DOMException("aborted", "AbortError"));
                });
            });
        };

        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const release = live.subscribe({ id: "s1", topic: "feed" });

        await subscribeSent.promise;

        // The unsubscribe queues behind the stalled subscribe; close() cancels that subscribe.
        release();
        live.close();

        // The cancelled subscribe settles, and the chain behind it runs, within a few microtasks.
        await flush();

        expect(controls.map((call) => call.action)).toEqual(["subscribe"]);
    });

    it("generates an id that skips one a caller already holds", async () => {
        expect.assertions(2);

        const { controls, fetchImpl } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        live.subscribe({ id: "live-1", topic: "A" });
        live.subscribe({ topic: "B" });

        await flush();

        expect(controls.filter((call) => call.topic === "B")).toEqual([
            { action: "subscribe", connectionId: "c1", follow: 2, subscriptionId: "live-2", topic: "B" },
        ]);
        expect(() => live.subscribe({ id: "live-2", topic: "C" })).toThrow("already follows");
    });

    it("sends the re-registration of a second subscription before the first one's reply", async () => {
        expect.assertions(2);

        const controls: ControlCall[] = [];
        let releaseFirst!: () => void;
        const firstReplyHeld = new Promise<void>((resolve) => {
            releaseFirst = resolve;
        });

        const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            const url = input instanceof Request ? input.url : String(input);

            if (/\/connect(?:\?|$)/u.test(url)) {
                return Promise.resolve(new FakeStream("c1").response);
            }

            const body = init?.body;
            const call = (typeof body === "string" ? JSON.parse(body) : {}) as ControlCall;

            controls.push(call);

            const reply = Response.json({ ok: true }, { status: 200 });

            // The first subscription's reply is held until the second request has been sent.
            if (call.subscriptionId === "s1") {
                return firstReplyHeld.then(() => reply);
            }

            return Promise.resolve(reply);
        };

        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        // Subscribed before the first connection, so the connect registers both.
        live.subscribe({ id: "s1", topic: "A" });
        live.subscribe({ id: "s2", topic: "B" });

        await vi.waitFor(() => {
            if (controls.length < 2) {
                throw new Error("second re-registration not sent while the first reply is held");
            }
        });

        releaseFirst();

        await live.ready;

        expect(controls.map((call) => call.subscriptionId)).toEqual(["s1", "s2"]);
        expect(live.connectionId).toBe("c1");

        live.close();
    });

    /**
     * An explicit milestone instead of a timed poll: `reached(n)` resolves as soon as `count()` is at least `n`,
     * checked each time the test calls `notify()` after the count changes.
     */
    const milestone = (count: () => number) => {
        let waiters: { resolve: () => void; target: number }[] = [];

        return {
            notify: (): void => {
                const current = count();
                const reached = waiters.filter((waiter) => current >= waiter.target);

                waiters = waiters.filter((waiter) => current < waiter.target);

                for (const waiter of reached) {
                    waiter.resolve();
                }
            },
            reached: (target: number): Promise<void> =>
                new Promise<void>((resolve) => {
                    if (count() >= target) {
                        resolve();

                        return;
                    }

                    waiters.push({ resolve, target });
                }),
        };
    };

    it("keeps at most RESUBSCRIBE_CONCURRENCY control calls in flight while re-registering", async () => {
        expect.assertions(3);

        const topics = 9;
        const held: (() => void)[] = [];
        const registered: string[] = [];
        const heldMarks = milestone(() => held.length);
        let inFlight = 0;
        let peak = 0;

        const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            const url = input instanceof Request ? input.url : String(input);

            if (/\/connect(?:\?|$)/u.test(url)) {
                return Promise.resolve(new FakeStream("c1").response);
            }

            const body = init?.body;
            const call = (typeof body === "string" ? JSON.parse(body) : {}) as ControlCall;

            inFlight += 1;
            peak = Math.max(peak, inFlight);

            // Each reply is held until the test releases it, so the in-flight count is observable.
            return new Promise<Response>((resolve) => {
                held.push(() => {
                    inFlight -= 1;
                    registered.push(call.subscriptionId ?? "");
                    resolve(Response.json({ ok: true }, { status: 200 }));
                });
                heldMarks.notify();
            });
        };

        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        for (let index = 1; index <= topics; index += 1) {
            live.subscribe({ id: `s${String(index)}`, topic: `T${String(index)}` });
        }

        for (let released = 0; released < topics; released += 1) {
            // eslint-disable-next-line no-await-in-loop -- one release per step, each waiting on the next held call
            await heldMarks.reached(released + 1);

            held[released]?.();
        }

        await live.ready;

        expect(peak).toBe(RESUBSCRIBE_CONCURRENCY);
        expect(registered).toHaveLength(topics);
        expect(live.connectionId).toBe("c1");

        live.close();
    });

    it("does not re-register a subscription that was unsubscribed while it waited for a slot", async () => {
        expect.assertions(2);

        const held: (() => void)[] = [];
        const subscribed: string[] = [];
        const heldMarks = milestone(() => held.length);

        const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            const url = input instanceof Request ? input.url : String(input);

            if (/\/connect(?:\?|$)/u.test(url)) {
                return Promise.resolve(new FakeStream("c1").response);
            }

            const body = init?.body;
            const call = (typeof body === "string" ? JSON.parse(body) : {}) as ControlCall;

            if (call.action !== "subscribe") {
                return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
            }

            subscribed.push(call.subscriptionId ?? "");

            // The first window's replies are held so the rest queue behind them; anything later answers at once.
            if (held.length >= RESUBSCRIBE_CONCURRENCY) {
                return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
            }

            return new Promise<Response>((resolve) => {
                held.push(() => {
                    resolve(Response.json({ ok: true }, { status: 200 }));
                });
                heldMarks.notify();
            });
        };

        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        for (let index = 1; index <= RESUBSCRIBE_CONCURRENCY; index += 1) {
            live.subscribe({ id: `s${String(index)}`, topic: `T${String(index)}` });
        }

        const unsubscribeQueued = live.subscribe({ id: "queued", topic: "Q" });

        await heldMarks.reached(RESUBSCRIBE_CONCURRENCY);

        unsubscribeQueued();

        for (const release of held) {
            release();
        }

        await live.ready;

        expect(subscribed).toStrictEqual(Array.from({ length: RESUBSCRIBE_CONCURRENCY }, (_, index) => `s${String(index + 1)}`));
        expect(live.connectionId).toBe("c1");

        live.close();
    });

    it("does not send a paced re-registration on the connection it replaced", async () => {
        expect.assertions(2);

        const streams: FakeStream[] = [];
        const held: (() => void)[] = [];
        const subscribes: ControlCall[] = [];
        const heldMarks = milestone(() => held.length);
        const streamMarks = milestone(() => streams.length);
        const onSecondMarks = milestone(() => subscribes.filter((call) => call.connectionId === "c2").length);

        const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            const url = input instanceof Request ? input.url : String(input);

            if (/\/connect(?:\?|$)/u.test(url)) {
                const stream = new FakeStream(`c${String(streams.length + 1)}`);

                streams.push(stream);
                streamMarks.notify();

                return Promise.resolve(stream.response);
            }

            const body = init?.body;
            const call = (typeof body === "string" ? JSON.parse(body) : {}) as ControlCall;

            if (call.action !== "subscribe") {
                return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
            }

            subscribes.push(call);
            onSecondMarks.notify();

            // Only the first connection's window is held, so its drain is still waiting for slots when the stream drops.
            if (call.connectionId !== "c1") {
                return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
            }

            return new Promise<Response>((resolve) => {
                held.push(() => {
                    resolve(Response.json({ ok: true }, { status: 200 }));
                });
                heldMarks.notify();
            });
        };

        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, retryDelay: 1 });

        for (let index = 1; index <= RESUBSCRIBE_CONCURRENCY + 1; index += 1) {
            live.subscribe({ id: `s${String(index)}`, topic: `T${String(index)}` });
        }

        await heldMarks.reached(RESUBSCRIBE_CONCURRENCY);

        streams[0]?.error();

        await streamMarks.reached(2);

        for (const release of held) {
            release();
        }

        // The second connection's registrations are the milestone: every topic re-registered there, once each.
        await onSecondMarks.reached(RESUBSCRIBE_CONCURRENCY + 1);
        await flush();

        const onSecond = subscribes.filter((call) => call.connectionId === "c2").map((call) => call.subscriptionId ?? "");
        const everyId = Array.from({ length: RESUBSCRIBE_CONCURRENCY + 1 }, (_, index) => `s${String(index + 1)}`);

        expect(subscribes.map((call) => call.connectionId).filter((id) => id !== "c1" && id !== "c2")).toStrictEqual([]);
        expect(onSecond.toSorted((left, right) => left.localeCompare(right))).toStrictEqual(everyId);

        live.close();
    });

    it("keeps ready pending until the replacement connection has registered what the cut-short drain did not", async () => {
        expect.assertions(4);

        const streams: FakeStream[] = [];
        const held: Record<string, (() => void)[]> = { c1: [], c2: [] };
        const subscribes: ControlCall[] = [];
        const heldFirstMarks = milestone(() => held.c1?.length ?? 0);
        const heldSecondMarks = milestone(() => held.c2?.length ?? 0);
        const streamMarks = milestone(() => streams.length);

        const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            const url = input instanceof Request ? input.url : String(input);

            if (/\/connect(?:\?|$)/u.test(url)) {
                const stream = new FakeStream(`c${String(streams.length + 1)}`);

                streams.push(stream);
                streamMarks.notify();

                return Promise.resolve(stream.response);
            }

            const body = init?.body;
            const call = (typeof body === "string" ? JSON.parse(body) : {}) as ControlCall;

            if (call.action !== "subscribe") {
                return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
            }

            subscribes.push(call);

            // Each connection holds only its first window, so its drain is still waiting when the next event happens.
            const holds = held[call.connectionId ?? ""];

            if (holds === undefined || holds.length >= RESUBSCRIBE_CONCURRENCY) {
                return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
            }

            return new Promise<Response>((resolve) => {
                holds.push(() => {
                    resolve(Response.json({ ok: true }, { status: 200 }));
                });
                heldFirstMarks.notify();
                heldSecondMarks.notify();
            });
        };

        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, retryDelay: 1 });

        for (let index = 1; index <= RESUBSCRIBE_CONCURRENCY + 1; index += 1) {
            live.subscribe({ id: `s${String(index)}`, topic: `T${String(index)}` });
        }

        await heldFirstMarks.reached(RESUBSCRIBE_CONCURRENCY);

        streams[0]?.error();

        await streamMarks.reached(2);
        await flush();

        const onReady = vi.fn<() => void>();

        live.ready.then(onReady).catch(() => undefined);

        // The old connection's replies arrive after the drop: its workers stop on the connection change.
        for (const release of held.c1 ?? []) {
            release();
        }

        // Calls for the same subscription wait for its earlier call, so the replacement's window is only sent now.
        await heldSecondMarks.reached(RESUBSCRIBE_CONCURRENCY);

        expect(held.c2).toHaveLength(RESUBSCRIBE_CONCURRENCY);

        // The cut-short drain must not report the stream ready while the new connection still has subscriptions to register.
        expect(onReady).not.toHaveBeenCalled();

        for (const release of held.c2 ?? []) {
            release();
        }

        await live.ready;

        expect(subscribes.filter((call) => call.connectionId === "c2")).toHaveLength(RESUBSCRIBE_CONCURRENCY + 1);
        expect(live.connectionId).toBe("c2");

        live.close();
    });

    it("does not abort the replacement connection on a refused reply from the connection it replaced", async () => {
        expect.assertions(4);

        const streams: FakeStream[] = [];
        const signals: (AbortSignal | null | undefined)[] = [];
        const held: Record<string, (() => void)[]> = { c1: [], c2: [] };
        const subscribes: ControlCall[] = [];
        const heldFirstMarks = milestone(() => held.c1?.length ?? 0);
        const heldSecondMarks = milestone(() => held.c2?.length ?? 0);
        const streamMarks = milestone(() => streams.length);

        const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            const url = input instanceof Request ? input.url : String(input);

            if (/\/connect(?:\?|$)/u.test(url)) {
                const stream = new FakeStream(`c${String(streams.length + 1)}`);

                streams.push(stream);
                signals.push(init?.signal);
                streamMarks.notify();

                return Promise.resolve(stream.response);
            }

            const body = init?.body;
            const call = (typeof body === "string" ? JSON.parse(body) : {}) as ControlCall;

            if (call.action !== "subscribe") {
                return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
            }

            subscribes.push(call);

            // Each connection holds only its first window, so its drain is still waiting when the next event happens.
            const holds = held[call.connectionId ?? ""];

            if (holds === undefined || holds.length >= RESUBSCRIBE_CONCURRENCY) {
                return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
            }

            return new Promise<Response>((resolve) => {
                holds.push(() => {
                    resolve(Response.json({ ok: true }, { status: call.connectionId === "c1" ? 401 : 200 }));
                });
                heldFirstMarks.notify();
                heldSecondMarks.notify();
            });
        };

        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, retryDelay: 1 });

        for (let index = 1; index <= RESUBSCRIBE_CONCURRENCY + 1; index += 1) {
            live.subscribe({ id: `s${String(index)}`, topic: `T${String(index)}` });
        }

        await heldFirstMarks.reached(RESUBSCRIBE_CONCURRENCY);

        streams[0]?.error();

        await streamMarks.reached(2);
        await flush();

        const onReady = vi.fn<() => void>();

        live.ready.then(onReady).catch(() => undefined);

        // The old connection's replies arrive after the drop: its workers stop on the connection change.
        for (const release of held.c1 ?? []) {
            release();
        }

        // Calls for the same subscription wait for its earlier call, so the replacement's window is only sent now.
        await heldSecondMarks.reached(RESUBSCRIBE_CONCURRENCY);

        expect(held.c2).toHaveLength(RESUBSCRIBE_CONCURRENCY);

        // The cut-short drain must not report the stream ready while the new connection still has subscriptions to register.
        expect(onReady).not.toHaveBeenCalled();

        for (const release of held.c2 ?? []) {
            release();
        }

        await live.ready;

        expect(signals[1]?.aborted).toBe(false);
        expect(subscribes.filter((call) => call.connectionId === "c2")).toHaveLength(RESUBSCRIBE_CONCURRENCY + 1);

        live.close();
    });

    it("reconnects without waiting for the registrations of a connection that ended normally", async () => {
        expect.assertions(3);

        const streams: FakeStream[] = [];
        const held: Record<string, (() => void)[]> = { c1: [] };
        const subscribes: ControlCall[] = [];
        const heldFirstMarks = milestone(() => held.c1?.length ?? 0);
        const streamMarks = milestone(() => streams.length);
        const onSecondMarks = milestone(() => subscribes.filter((call) => call.connectionId === "c2").length);

        const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            const url = input instanceof Request ? input.url : String(input);

            if (/\/connect(?:\?|$)/u.test(url)) {
                const stream = new FakeStream(`c${String(streams.length + 1)}`);

                streams.push(stream);
                streamMarks.notify();

                return Promise.resolve(stream.response);
            }

            const body = init?.body;
            const call = (typeof body === "string" ? JSON.parse(body) : {}) as ControlCall;

            if (call.action !== "subscribe") {
                return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
            }

            subscribes.push(call);
            onSecondMarks.notify();

            // The first connection's first window never answers: its calls stall until the test releases them.
            const holds = held[call.connectionId ?? ""];

            if (holds === undefined || holds.length >= RESUBSCRIBE_CONCURRENCY) {
                return Promise.resolve(Response.json({ ok: true }, { status: 200 }));
            }

            return new Promise<Response>((resolve) => {
                holds.push(() => {
                    resolve(Response.json({ ok: true }, { status: 200 }));
                });
                heldFirstMarks.notify();
            });
        };

        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, retryDelay: 1 });

        for (let index = 1; index <= RESUBSCRIBE_CONCURRENCY + 1; index += 1) {
            live.subscribe({ id: `s${String(index)}`, topic: `T${String(index)}` });
        }

        await heldFirstMarks.reached(RESUBSCRIBE_CONCURRENCY);

        // The stream ends normally while its registrations are still in flight.
        streams[0]?.end();

        // The replacement connection opens with those calls still held, so the reconnect is not waiting on them.
        await streamMarks.reached(2);

        expect(streams).toHaveLength(2);

        for (const release of held.c1 ?? []) {
            release();
        }

        await onSecondMarks.reached(RESUBSCRIBE_CONCURRENCY + 1);

        await live.ready;

        expect(subscribes.filter((call) => call.connectionId === "c2")).toHaveLength(RESUBSCRIBE_CONCURRENCY + 1);
        expect(live.connectionId).toBe("c2");

        live.close();
    });
});

const revokedFrame = (revocation: unknown): string => `event: revoked\ndata: ${JSON.stringify(revocation)}\n\n`;

describe("connectLiveStream revocation", () => {
    it("reports a revoked subscription once as a 403 REVOKED with the server's reason, and stops delivering to it", async () => {
        expect.assertions(3);

        const { fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const errors: LiveStreamSubscribeError[] = [];
        const received: unknown[] = [];

        live.subscribe({ id: "s1", onError: (error) => errors.push(error), onEvent: (payload) => received.push(payload), topic: "feed" });

        const [stream] = streams;

        stream?.send(revokedFrame({ reason: "removed from the project", subscriptionIds: ["s1"], topic: "feed" }));
        // A duplicate frame, and an event the subscription would have heard: both land after the revoke.
        stream?.send(revokedFrame({ reason: "removed from the project", subscriptionIds: ["s1"], topic: "feed" }));
        stream?.send(liveFrame("feed", { text: "late" }));

        await vi.waitFor(() => {
            if (errors.length === 0) {
                throw new Error("revocation not reported yet");
            }
        });
        await flush();

        expect(errors).toEqual([{ code: "REVOKED", message: "removed from the project", status: 403, subscriptionId: "s1", topic: "feed" }]);
        expect(received).toEqual([]);

        // A `LiveStreamSubscribeError` for a revocation has no `message` when the server gave no reason.
        live.subscribe({ id: "s2", onError: (error) => errors.push(error), topic: "other" });
        stream?.send(revokedFrame({ subscriptionIds: ["s2"], topic: "other" }));

        await vi.waitFor(() => {
            if (errors.length === 1) {
                throw new Error("second revocation not reported yet");
            }
        });

        expect(errors[1]).toEqual({ code: "REVOKED", status: 403, subscriptionId: "s2", topic: "other" });
    });

    it("leaves the connection's other subscriptions, and an id reused for another topic, alone", async () => {
        expect.assertions(3);

        const { fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const errors: LiveStreamSubscribeError[] = [];
        const received: unknown[] = [];

        live.subscribe({ id: "s1", onError: (error) => errors.push(error), topic: "feed" });
        live.subscribe({ id: "s2", onError: (error) => errors.push(error), onEvent: (payload) => received.push(payload), topic: "other" });

        const [stream] = streams;

        // `s2` follows `other`, not `feed`: a frame naming the wrong topic for an id must not end it.
        stream?.send(revokedFrame({ subscriptionIds: ["s1", "s2"], topic: "feed" }));
        stream?.send(liveFrame("other", { text: "kept" }));

        await vi.waitFor(() => {
            if (received.length === 0) {
                throw new Error("event not delivered yet");
            }
        });

        expect(errors.map((error) => error.subscriptionId)).toEqual(["s1"]);
        expect(received).toEqual([{ text: "kept" }]);
        expect(live.connectionId).toBe("c1");
    });

    it("ignores a malformed revoked frame", async () => {
        expect.assertions(2);

        const { fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const errors: LiveStreamSubscribeError[] = [];
        const received: unknown[] = [];

        live.subscribe({ id: "s1", onError: (error) => errors.push(error), onEvent: (payload) => received.push(payload), topic: "feed" });

        const [stream] = streams;

        stream?.send("event: revoked\ndata: not json\n\n");
        stream?.send(revokedFrame({ subscriptionIds: "s1", topic: "feed" }));
        stream?.send(revokedFrame({ subscriptionIds: ["s1"] }));
        stream?.send(liveFrame("feed", { text: "still-subscribed" }));

        await vi.waitFor(() => {
            if (received.length === 0) {
                throw new Error("event not delivered yet");
            }
        });

        expect(errors).toEqual([]);
        expect(received).toEqual([{ text: "still-subscribed" }]);
    });

    it("does not resubscribe a revoked topic when the stream reconnects, while the other topics are registered again", async () => {
        expect.assertions(2);

        const { controls, fetchImpl, streams, untilControl } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, retryDelay: 1 });

        await live.ready;

        const errors: LiveStreamSubscribeError[] = [];

        live.subscribe({ id: "s1", onError: (error) => errors.push(error), topic: "feed" });
        live.subscribe({ id: "s2", topic: "other" });

        const [first] = streams;

        first?.send(revokedFrame({ subscriptionIds: ["s1"], topic: "feed" }));

        await vi.waitFor(() => {
            if (errors.length === 0) {
                throw new Error("revocation not reported yet");
            }
        });

        const registeredAgain = untilControl((call) => call.connectionId === "c2" && call.topic === "other");

        first?.end();
        await registeredAgain;

        // The reconnect registered what is still followed, and nothing for the revoked topic: no loop of subscribe, revoke, subscribe.
        expect(controls.filter((call) => call.connectionId === "c2").map((call) => call.topic)).toEqual(["other"]);
        expect(errors).toHaveLength(1);

        live.close();
    });
});

describe("connectLiveStream retained topics", () => {
    const retainedFrame = (topic: string, seq: number, payload: unknown): string =>
        `event: live\ndata: ${JSON.stringify({ data: encodeWire(payload), seq, topic })}\n\n`;
    /** `follow` is the name the client gave the follow, which the shard echoes: the first follow a client makes is 1. */
    const positionFrame = (event: "gap" | "synced", topic: string, latest: number, follow = 1): string =>
        `event: ${event}\ndata: ${JSON.stringify({ follow, latest, topic })}\n\n`;

    /** Connect, follow `feed`, run `during` against the first stream, drop it, and return the control calls the second connection sent. */
    const resubscribed = async (during: (stream: FakeStream, received: unknown[], gaps: unknown[]) => Promise<void> | void) => {
        const { controls, fetchImpl, streams, untilControl } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, maxDelayMs: 5, retryDelay: 5 });

        await live.ready;

        const received: unknown[] = [];
        const gaps: unknown[] = [];

        live.subscribe({ id: "s1", onEvent: (payload) => received.push(payload), onGap: (gap) => gaps.push(gap), topic: "feed" });
        await flush();

        const [stream] = streams;

        await during(stream as FakeStream, received, gaps);
        await flush();

        const reRegistered = untilControl((call) => call.action === "subscribe" && call.connectionId === "c2");

        stream?.end();
        await reRegistered;
        live.close();

        return { gaps, received, resubscribe: controls.find((call) => call.connectionId === "c2") };
    };

    it("asks to resume from the newest message it was handed when it reconnects", async () => {
        expect.assertions(2);

        const { received, resubscribe } = await resubscribed((stream) => {
            stream.send(retainedFrame("feed", 5, { text: "a" }));
            stream.send(retainedFrame("feed", 6, { text: "b" }));
            stream.send(positionFrame("synced", "feed", 6));
        });

        expect(received).toEqual([{ text: "a" }, { text: "b" }]);
        expect(resubscribe).toEqual({ action: "subscribe", connectionId: "c2", follow: 1, since: 6, subscriptionId: "s1", topic: "feed" });
    });

    it("drops a message at or below its cursor, so the replay meeting the live stream delivers nothing twice", async () => {
        expect.assertions(1);

        const { received } = await resubscribed((stream) => {
            stream.send(retainedFrame("feed", 5, { text: "a" }));
            stream.send(retainedFrame("feed", 5, { text: "a again" }));
            stream.send(retainedFrame("feed", 4, { text: "older" }));
            stream.send(retainedFrame("feed", 6, { text: "b" }));
            stream.send(positionFrame("synced", "feed", 6));
        });

        expect(received).toEqual([{ text: "a" }, { text: "b" }]);
    });

    it("takes a quiet topic's position from the end of the replay, so a later drop is measured against it", async () => {
        expect.assertions(2);

        const { received, resubscribe } = await resubscribed((stream) => {
            stream.send(positionFrame("synced", "feed", 9));
        });

        expect(received).toEqual([]);
        expect(resubscribe).toMatchObject({ since: 9 });
    });

    it("reports a gap once to the subscription, then continues from the topic's newest message", async () => {
        expect.assertions(3);

        const { gaps, received, resubscribe } = await resubscribed((stream) => {
            stream.send(positionFrame("gap", "feed", 20));
            stream.send(retainedFrame("feed", 21, { text: "after" }));
        });

        expect(gaps).toEqual([{ topic: "feed" }]);
        expect(received).toEqual([{ text: "after" }]);
        expect(resubscribe).toMatchObject({ since: 21 });
    });

    it("moves its cursor back to where the topic stands when the shard reports a gap behind it", async () => {
        expect.assertions(2);

        const { controls, fetchImpl, streams, untilControl } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, maxDelayMs: 5, retryDelay: 5 });

        await live.ready;

        const gaps: unknown[] = [];

        live.subscribe({ id: "s1", onGap: (gap) => gaps.push(gap), topic: "feed" });
        await untilControl((call) => call.action === "subscribe" && call.connectionId === "c1");

        // The cursor stands at 30, then the shard answers that the topic is at 20: its log was reset behind the client. Raising
        // the cursor only when the new position is higher, as a `synced` does, would keep 30 and ask for nothing the topic holds.
        streams[0]?.send(positionFrame("synced", "feed", 30));
        streams[0]?.send(positionFrame("gap", "feed", 20));
        await vi.waitFor(() => {
            if (gaps.length === 0) {
                throw new Error("gap not reported yet");
            }
        });

        const again = untilControl((call) => call.action === "subscribe" && call.connectionId === "c2");

        streams[0]?.end();
        await again;

        expect(gaps).toEqual([{ topic: "feed" }]);
        expect(controls.find((call) => call.connectionId === "c2")).toMatchObject({ since: 20 });

        live.close();
    });

    it("forgets a topic's cursor once nothing follows it, so a later subscribe asks for the window and the map does not grow", async () => {
        expect.assertions(2);

        const { controls, fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const off = live.subscribe({ id: "s1", topic: "feed" });

        await flush();
        streams[0]?.send(retainedFrame("feed", 5, { text: "a" }));
        await flush();

        off();
        await flush();
        live.subscribe({ id: "s2", topic: "feed" });
        await flush();

        const subscribes = controls.filter((call) => call.action === "subscribe");

        expect(subscribes).toHaveLength(2);
        expect(subscribes[1]).toEqual({ action: "subscribe", connectionId: "c1", follow: 2, subscriptionId: "s2", topic: "feed" });

        live.close();
    });

    it("does not take a cursor from a frame that lands after the last handle released the topic", async () => {
        expect.assertions(2);

        const { controls, fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        const off = live.subscribe({ id: "s1", topic: "feed" });

        await flush();
        off();
        // Still in flight when the unsubscribe was sent: a live message, and the end of the replay of the subscribe just undone.
        streams[0]?.send(retainedFrame("feed", 5, { text: "late" }));
        streams[0]?.send(positionFrame("synced", "feed", 5));
        await flush();
        live.subscribe({ id: "s2", topic: "feed" });
        await flush();

        const subscribes = controls.filter((call) => call.action === "subscribe");

        expect(subscribes).toHaveLength(2);
        expect(subscribes[1]).toEqual({ action: "subscribe", connectionId: "c1", follow: 2, subscriptionId: "s2", topic: "feed" });

        live.close();
    });

    it("keeps the cursor while another subscription still follows the topic", async () => {
        expect.assertions(1);

        const { controls, fetchImpl, streams, untilControl } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, maxDelayMs: 5, retryDelay: 5 });

        await live.ready;

        const off = live.subscribe({ id: "s1", topic: "feed" });

        live.subscribe({ id: "s2", topic: "feed" });
        await flush();
        streams[0]?.send(retainedFrame("feed", 5, { text: "a" }));
        streams[0]?.send(positionFrame("synced", "feed", 5));
        await flush();

        off();
        await flush();

        const again = untilControl((call) => call.action === "subscribe" && call.connectionId === "c2" && call.subscriptionId === "s2");

        streams[0]?.end();
        await again;

        expect(controls.find((call) => call.connectionId === "c2" && call.subscriptionId === "s2")).toEqual({
            action: "subscribe",
            connectionId: "c2",
            follow: 1,
            since: 5,
            subscriptionId: "s2",
            topic: "feed",
        });

        live.close();
    });

    it("tells each gap listener once, even when one releases its handle and follows the topic again", async () => {
        expect.hasAssertions();

        const { controls, fetchImpl, streams } = setup();
        const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

        await live.ready;

        let calls = 0;
        let off = (): void => undefined;
        const follow = (): void => {
            off = live.subscribe({
                id: "s1",
                onGap: () => {
                    calls += 1;

                    // Bounded, so a loop that visits the new registration fails here instead of hanging the run.
                    if (calls < 5) {
                        off();
                        follow();
                    }
                },
                topic: "feed",
            });
        };

        follow();
        await flush();
        streams[0]?.send(positionFrame("gap", "feed", 20));

        // The re-follow is the milestone: how many microtask turns reach it differs between Node versions.
        await vi.waitFor(() => {
            expect(controls.filter((call) => call.action === "subscribe")).toHaveLength(2);
        });
        await flush();

        expect(calls).toBe(1);

        live.close();
    });

    it("keeps a position of zero, so a drop followed by expiry of the first missed messages still reports a gap", async () => {
        expect.assertions(1);

        const { resubscribe } = await resubscribed((stream) => {
            stream.send(positionFrame("synced", "feed", 0));
        });

        expect(resubscribe).toEqual({ action: "subscribe", connectionId: "c2", follow: 1, since: 0, subscriptionId: "s1", topic: "feed" });
    });

    it("keeps a gap's position of zero too", async () => {
        expect.assertions(1);

        const { resubscribe } = await resubscribed((stream) => {
            stream.send(positionFrame("gap", "feed", 0));
        });

        expect(resubscribe).toMatchObject({ since: 0 });
    });

    describe("a topic followed afresh while frames for its earlier follow are still in flight", () => {
        const followAgain = async () => {
            const { fetchImpl, streams } = setup();
            const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });

            await live.ready;

            const off = live.subscribe({ id: "s1", topic: "feed" });

            await flush();
            streams[0]?.send(retainedFrame("feed", 1, { text: "one" }));
            await flush();

            off();

            const received: unknown[] = [];
            const gaps: unknown[] = [];

            live.subscribe({ id: "s2", onEvent: (payload) => received.push(payload), onGap: (gap) => gaps.push(gap), topic: "feed" });

            return { gaps, live, received, stream: streams[0] as FakeStream };
        };

        it("reports a gap when the replay arrives behind a frame for the released follow, instead of dropping the older messages silently", async () => {
            expect.assertions(2);

            const { gaps, live, received, stream } = await followAgain();

            // The old follow's frame lands first; then the new follow's replay, which starts one earlier.
            stream.send(retainedFrame("feed", 2, { text: "two" }));
            stream.send(retainedFrame("feed", 1, { text: "one" }));
            stream.send(retainedFrame("feed", 2, { text: "two" }));
            stream.send(positionFrame("synced", "feed", 2));
            await flush(60);

            expect(gaps).toEqual([{ topic: "feed" }]);
            expect(received).toEqual([{ text: "two" }]);

            live.close();
        });

        it("ignores a synced queued for the released follow, so the new follow's replay is still delivered", async () => {
            expect.assertions(2);

            const { gaps, live, received, stream } = await followAgain();

            // The released follow's synced (follow 1) lands before anything of the new follow (follow 2): it must not move the cursor.
            stream.send(positionFrame("synced", "feed", 1, 1));
            stream.send(retainedFrame("feed", 1, { text: "one" }));
            stream.send(retainedFrame("feed", 2, { text: "two" }));
            stream.send(positionFrame("synced", "feed", 2, 2));
            await flush(60);

            expect(gaps).toEqual([]);
            expect(received).toEqual([{ text: "one" }, { text: "two" }]);

            live.close();
        });

        it("ignores a gap queued for the released follow, and still reports the new follow's own", async () => {
            expect.assertions(3);

            const { gaps, live, received, stream } = await followAgain();

            stream.send(positionFrame("gap", "feed", 9, 1));
            await flush(60);

            expect(gaps).toEqual([]);

            stream.send(positionFrame("gap", "feed", 9, 2));
            await flush(60);

            expect(gaps).toEqual([{ topic: "feed" }]);
            expect(received).toEqual([]);

            live.close();
        });

        it("reports nothing when the replay arrives in order, and delivers the live messages after it", async () => {
            expect.assertions(2);

            const { gaps, live, received, stream } = await followAgain();

            stream.send(retainedFrame("feed", 1, { text: "one" }));
            stream.send(retainedFrame("feed", 2, { text: "two" }));
            stream.send(positionFrame("synced", "feed", 2));
            stream.send(retainedFrame("feed", 3, { text: "three" }));
            await flush(60);

            expect(gaps).toEqual([]);
            expect(received).toEqual([{ text: "one" }, { text: "two" }, { text: "three" }]);

            live.close();
        });
    });

    describe("a connection that drops before a fresh follow's replay ended", () => {
        it("does not vouch for the cursor it took from a frame that may have been left over from the follow before", async () => {
            expect.assertions(1);

            // Message 2 reached the subscriber and its replay's message 1 did not: on reconnect "since 2" would be answered with an
            // empty replay and the message would be lost with no word.
            const { resubscribe } = await resubscribed((stream) => {
                stream.send(retainedFrame("feed", 2, { text: "two" }));
            });

            expect(resubscribe).toEqual({
                action: "subscribe",
                connectionId: "c2",
                follow: 1,
                since: Number.MAX_SAFE_INTEGER,
                subscriptionId: "s1",
                topic: "feed",
            });
        });

        it("keeps the cursor once the replay ended, however many messages followed", async () => {
            expect.assertions(1);

            const { resubscribe } = await resubscribed((stream) => {
                stream.send(retainedFrame("feed", 2, { text: "two" }));
                stream.send(positionFrame("synced", "feed", 2));
                stream.send(retainedFrame("feed", 3, { text: "three" }));
            });

            expect(resubscribe).toMatchObject({ since: 3 });
        });

        it("reports the gap the shard answers it with, and continues from the topic's newest message", async () => {
            expect.assertions(5);

            const { controls, fetchImpl, streams, untilControl } = setup();
            const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl, maxDelayMs: 5, retryDelay: 5 });

            await live.ready;

            const gaps: unknown[] = [];
            const received: unknown[] = [];

            live.subscribe({ id: "s1", onEvent: (payload) => received.push(payload), onGap: (gap) => gaps.push(gap), topic: "feed" });
            await flush();
            streams[0]?.send(retainedFrame("feed", 2, { text: "two" }));
            await flush();

            const reRegistered = untilControl((call) => call.action === "subscribe" && call.connectionId === "c2");

            streams[0]?.end();
            await reRegistered;
            await flush();

            // What the shard answers a cursor no topic has reached.
            streams[1]?.send(positionFrame("gap", "feed", 7));
            streams[1]?.send(retainedFrame("feed", 8, { text: "eight" }));
            await vi.waitFor(() => {
                if (received.length < 2) {
                    throw new Error("the message after the gap has not arrived yet");
                }
            });

            expect(gaps).toEqual([{ topic: "feed" }]);
            expect(received).toEqual([{ text: "two" }, { text: "eight" }]);

            const again = untilControl((call) => call.action === "subscribe" && call.connectionId === "c3");

            streams[1]?.end();
            await again;

            expect(streams).toHaveLength(3);
            expect(gaps).toEqual([{ topic: "feed" }]);
            // The third connection resumes from the message after the gap, not from the cursor the second one sent and not from none.
            expect(controls.find((call) => call.connectionId === "c3")).toMatchObject({ since: 8 });

            live.close();
        });
    });

    it("sends no cursor, and delivers as before, for a topic that keeps nothing", async () => {
        expect.assertions(3);

        const { gaps, received, resubscribe } = await resubscribed((stream) => {
            stream.send(liveFrame("feed", { text: "plain" }));
            stream.send(liveFrame("feed", { text: "plain" }));
        });

        expect(received).toEqual([{ text: "plain" }, { text: "plain" }]);
        expect(gaps).toEqual([]);
        expect(resubscribe).toEqual({ action: "subscribe", connectionId: "c2", follow: 1, subscriptionId: "s1", topic: "feed" });
    });

    describe("a handle added to a topic its connection already follows", () => {
        /**
         * Follow `feed` with a first handle, and settle its replay. `barrier` resolves once everything sent before it has been read:
         * it rides a topic that keeps nothing, on the same stream, so it is read after every block sent ahead of it.
         */
        const followed = async (controlStatus?: (call: ControlCall) => number) => {
            const harness = setup(controlStatus);
            const live = connectLiveStream("https://x/live/posts/connect", { fetch: harness.fetchImpl, maxDelayMs: 5, retryDelay: 5 });

            await live.ready;

            const first: unknown[] = [];
            const firstGaps: unknown[] = [];
            const firstErrors: LiveStreamSubscribeError[] = [];
            const probes: unknown[] = [];

            live.onEvent((event) => {
                if (event.topic === "probe") {
                    probes.push(event.payload);
                }
            });

            const stream = (): FakeStream => harness.streams.at(-1) as FakeStream;
            const barrier = async (): Promise<void> => {
                const mark = probes.length;

                stream().send(liveFrame("probe", mark));
                await vi.waitFor(() => {
                    if (probes.length <= mark) {
                        throw new Error("barrier not read yet");
                    }
                });
            };

            live.subscribe({
                id: "s1",
                onError: (error) => firstErrors.push(error),
                onEvent: (payload) => first.push(payload),
                onGap: (gap) => firstGaps.push(gap),
                topic: "feed",
            });
            stream().send(retainedFrame("feed", 1, { text: "one" }));
            stream().send(retainedFrame("feed", 2, { text: "two" }));
            stream().send(positionFrame("synced", "feed", 2));
            await barrier();

            return { ...harness, barrier, first, firstErrors, firstGaps, live, stream };
        };

        const feedSubscribes = (controls: ControlCall[]): ControlCall[] => controls.filter((call) => call.action === "subscribe" && call.topic === "feed");

        it("asks for its own window under its own follow, and receives it once, in order, beside a message published meanwhile", async () => {
            expect.assertions(5);

            const { barrier, controls, first, live, stream, untilControl } = await followed();
            const second: unknown[] = [];

            live.subscribe({ id: "s1", onEvent: (payload) => second.push(payload), topic: "feed" });
            await untilControl((call) => call.action === "subscribe" && call.follow === 2);

            // The same registration, a new name, and no position: the shard answers it with the window.
            expect(feedSubscribes(controls).at(-1)).toEqual({ action: "subscribe", connectionId: "c1", follow: 2, subscriptionId: "s1", topic: "feed" });

            // A message published just before the shard saw the request reaches both handles, and then comes again in the replay.
            stream().send(retainedFrame("feed", 3, { text: "three" }));
            stream().send(retainedFrame("feed", 1, { text: "one" }));
            stream().send(retainedFrame("feed", 2, { text: "two" }));
            stream().send(retainedFrame("feed", 3, { text: "three" }));
            stream().send(positionFrame("synced", "feed", 3, 2));
            stream().send(retainedFrame("feed", 4, { text: "four" }));
            await barrier();

            expect(second).toEqual([{ text: "one" }, { text: "two" }, { text: "three" }, { text: "four" }]);
            expect(first).toEqual([{ text: "one" }, { text: "two" }, { text: "three" }, { text: "four" }]);
            expect(feedSubscribes(controls)).toHaveLength(2);

            // The first handle's cursor is where the topic is, not where the second handle's replay began.
            const again = untilControl((call) => call.action === "subscribe" && call.connectionId === "c2" && call.topic === "feed");

            stream().end();
            await again;

            expect(feedSubscribes(controls).at(-1)).toMatchObject({ follow: 1, since: 4 });

            live.close();
        });

        it("gives a second subscription id for the topic its own window too", async () => {
            expect.assertions(3);

            const { barrier, controls, live, stream, untilControl } = await followed();
            const second: unknown[] = [];

            live.subscribe({ id: "s2", onEvent: (payload) => second.push(payload), topic: "feed" });
            await untilControl((call) => call.action === "subscribe" && call.subscriptionId === "s2");

            // Not the follow and cursor the first id carries: the shard would see that follow held and replay nothing.
            expect(feedSubscribes(controls).at(-1)).toEqual({ action: "subscribe", connectionId: "c1", follow: 2, subscriptionId: "s2", topic: "feed" });

            stream().send(retainedFrame("feed", 1, { text: "one" }));
            stream().send(retainedFrame("feed", 2, { text: "two" }));
            stream().send(positionFrame("synced", "feed", 2, 2));
            stream().send(retainedFrame("feed", 3, { text: "three" }));
            await barrier();

            expect(second).toEqual([{ text: "one" }, { text: "two" }, { text: "three" }]);
            expect(feedSubscribes(controls)).toHaveLength(2);

            live.close();
        });

        it("tells only that handle when the shard could not give the whole window", async () => {
            expect.assertions(3);

            const { barrier, first, firstGaps, live, stream, untilControl } = await followed();
            const second: unknown[] = [];
            const secondGaps: unknown[] = [];

            live.subscribe({ id: "s1", onEvent: (payload) => second.push(payload), onGap: (gap) => secondGaps.push(gap), topic: "feed" });
            await untilControl((call) => call.action === "subscribe" && call.follow === 2);
            stream().send(positionFrame("gap", "feed", 2, 2));
            stream().send(retainedFrame("feed", 3, { text: "three" }));
            await barrier();

            expect(secondGaps).toEqual([{ topic: "feed" }]);
            expect(firstGaps).toEqual([]);
            expect([first.length, second]).toEqual([3, [{ text: "three" }]]);

            live.close();
        });

        it("tells a handle whose connection dropped first with a gap, and keeps what had reached it", async () => {
            expect.assertions(2);

            const { barrier, first, live, stream, untilControl } = await followed();
            const second: unknown[] = [];
            const secondGaps: unknown[] = [];

            live.subscribe({ id: "s1", onEvent: (payload) => second.push(payload), onGap: (gap) => secondGaps.push(gap), topic: "feed" });
            await untilControl((call) => call.action === "subscribe" && call.follow === 2);
            stream().send(retainedFrame("feed", 3, { text: "three" }));
            await barrier();

            const again = untilControl((call) => call.action === "subscribe" && call.connectionId === "c2" && call.topic === "feed");

            stream().end();
            await again;

            expect(secondGaps).toEqual([{ topic: "feed" }]);
            expect([first.length, second]).toEqual([3, [{ text: "three" }]]);

            live.close();
        });

        it("hears nothing more from a handle released while it waited", async () => {
            expect.assertions(1);

            const { barrier, live, stream, untilControl } = await followed();
            const second: unknown[] = [];
            const off = live.subscribe({ id: "s1", onEvent: (payload) => second.push(payload), topic: "feed" });

            await untilControl((call) => call.action === "subscribe" && call.follow === 2);
            off();
            stream().send(retainedFrame("feed", 3, { text: "three" }));
            stream().send(positionFrame("synced", "feed", 3, 2));
            await barrier();

            expect(second).toEqual([]);

            live.close();
        });

        it("ends the registration for every handle when the shard refuses the request", async () => {
            expect.assertions(3);

            const { barrier, first, firstErrors, live, stream, untilControl } = await followed((call) => (call.follow === 2 ? 403 : 200));
            const second: unknown[] = [];
            const secondErrors: LiveStreamSubscribeError[] = [];

            live.subscribe({ id: "s1", onError: (error) => secondErrors.push(error), onEvent: (payload) => second.push(payload), topic: "feed" });
            await untilControl((call) => call.action === "subscribe" && call.follow === 2);
            await vi.waitFor(() => {
                if (secondErrors.length === 0) {
                    throw new Error("refusal not reported yet");
                }
            });
            stream().send(retainedFrame("feed", 3, { text: "three" }));
            await barrier();

            expect([firstErrors[0]?.status, secondErrors[0]?.status]).toEqual([403, 403]);
            expect(first).toEqual([{ text: "one" }, { text: "two" }]);
            expect(second).toEqual([]);

            live.close();
        });

        it("sends a handle added during the first replay its window once that replay has ended, not before", async () => {
            expect.assertions(4);

            const { controls, fetchImpl, streams, untilControl } = setup();
            const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });
            const probes: unknown[] = [];

            await live.ready;
            live.onEvent((event) => {
                if (event.topic === "probe") {
                    probes.push(event.payload);
                }
            });

            const first: unknown[] = [];

            live.subscribe({ id: "s1", onEvent: (payload) => first.push(payload), topic: "feed" });
            await untilControl((call) => call.action === "subscribe" && call.topic === "feed");
            streams[0]?.send(retainedFrame("feed", 1, { text: "one" }));
            await vi.waitFor(() => {
                if (first.length === 0) {
                    throw new Error("first frame not read yet");
                }
            });

            // The replay has handed over its first message and not its end: the new handle missed that message.
            const second: unknown[] = [];

            live.subscribe({ id: "s1", onEvent: (payload) => second.push(payload), topic: "feed" });

            expect(feedSubscribes(controls)).toHaveLength(1);

            const asked = untilControl((call) => call.action === "subscribe" && call.follow === 2);

            streams[0]?.send(retainedFrame("feed", 2, { text: "two" }));
            streams[0]?.send(positionFrame("synced", "feed", 2));
            await asked;

            expect(feedSubscribes(controls).at(-1)).toMatchObject({ follow: 2, subscriptionId: "s1" });

            streams[0]?.send(retainedFrame("feed", 1, { text: "one" }));
            streams[0]?.send(retainedFrame("feed", 2, { text: "two" }));
            streams[0]?.send(positionFrame("synced", "feed", 2, 2));
            streams[0]?.send(liveFrame("probe", 1));
            await vi.waitFor(() => {
                if (probes.length === 0) {
                    throw new Error("barrier not read yet");
                }
            });

            expect(second).toEqual([{ text: "one" }, { text: "two" }]);
            expect(first).toEqual([{ text: "one" }, { text: "two" }]);

            live.close();
        });

        it("sends nothing for a handle added to a topic that keeps no messages", async () => {
            expect.assertions(2);

            const { controls, fetchImpl, streams } = setup();
            const live = connectLiveStream("https://x/live/posts/connect", { fetch: fetchImpl });
            const plain: unknown[] = [];

            await live.ready;
            live.subscribe({ id: "s1", onEvent: (payload) => plain.push(payload), topic: "feed" });
            streams[0]?.send(liveFrame("feed", { text: "plain" }));
            await vi.waitFor(() => {
                if (plain.length === 0) {
                    throw new Error("frame not read yet");
                }
            });

            const second: unknown[] = [];

            live.subscribe({ id: "s1", onEvent: (payload) => second.push(payload), topic: "feed" });
            streams[0]?.send(liveFrame("feed", { text: "next" }));
            await vi.waitFor(() => {
                if (second.length === 0) {
                    throw new Error("frame not read yet");
                }
            });

            expect(feedSubscribes(controls)).toHaveLength(1);
            expect(second).toEqual([{ text: "next" }]);

            live.close();
        });
    });
});
