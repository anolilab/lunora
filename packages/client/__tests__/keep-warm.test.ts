import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LunoraClient } from "../src/lunora-client";
import type { FunctionReference, LunoraClientOptions, QueryProvenance } from "../src/types";
import type { ProvenanceFixture } from "./lib/provenance-fixture";
import { createProvenanceFixture, QUERY } from "./lib/provenance-fixture";

/**
 * A live query kept warm after its last consumer leaves: the subscription and its value survive a
 * window, so coming back inside it reads the held value as `complete` with no new `subscribe` frame.
 * Every window below is run on fake timers, never a real wait.
 */

const WINDOW_MS = 4321;

let fixture: ProvenanceFixture;

const makeClient = (client: Partial<LunoraClientOptions> = {}): LunoraClient => fixture.makeClient(undefined, { client });

const framesOf = (type: string): Record<string, unknown>[] => (fixture.socket()?.frames() ?? []).filter((message) => message.type === type);

/** The id the newest `subscribe` frame for `args` carries, so a test answers one query among several. */
const argsOfFrame = (frame: Record<string, unknown>): string => JSON.stringify((frame.query as { args?: unknown } | undefined)?.args);

const idOf = (args: Record<string, unknown>): unknown => framesOf("subscribe").findLast((frame) => argsOfFrame(frame) === JSON.stringify(args))?.id;

const attach = (
    client: LunoraClient,
    args: Record<string, unknown> = {},
    options: { keepWarmMs?: number; ref?: FunctionReference } = {},
): { provenance: () => QueryProvenance | undefined; stop: () => void; values: unknown[] } => {
    const values: unknown[] = [];
    let latest: QueryProvenance | undefined;
    const stop = client.subscribe(options.ref ?? QUERY, args, (value) => values.push(value), {
        keepWarmMs: options.keepWarmMs,
        onProvenance: (provenance) => {
            latest = provenance;
        },
    });

    return { provenance: () => latest, stop, values };
};

describe("keeping a live query warm", () => {
    beforeEach(() => {
        fixture = createProvenanceFixture();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("hands a re-attach inside the window the held value as complete, without a second subscribe frame", () => {
        expect.hasAssertions();

        const client = makeClient({ keepWarmMs: WINDOW_MS });
        const first = attach(client);

        fixture.open();
        fixture.answer(["row"]);
        first.stop();

        vi.advanceTimersByTime(WINDOW_MS - 1);

        expect(framesOf("unsubscribe")).toHaveLength(0);

        const second = attach(client);

        expect(second.values).toStrictEqual([["row"]]);
        expect(second.provenance()).toStrictEqual({ status: "complete" });
        expect(framesOf("subscribe")).toHaveLength(1);

        // Taken back by a consumer, the window no longer applies.
        vi.advanceTimersByTime(WINDOW_MS * 2);

        expect(framesOf("unsubscribe")).toHaveLength(0);

        client.close();
    });

    it("unsubscribes when the window runs out, and a later attach asks again and reads loading", () => {
        expect.hasAssertions();

        const client = makeClient({ keepWarmMs: WINDOW_MS });
        const first = attach(client);

        fixture.open();
        fixture.answer(["row"]);

        const id = idOf({});

        first.stop();
        vi.advanceTimersByTime(WINDOW_MS);

        expect(framesOf("unsubscribe")).toStrictEqual([{ id, type: "unsubscribe" }]);

        const again = attach(client);

        expect(again.values).toStrictEqual([]);
        expect(again.provenance()).toStrictEqual({ status: "loading" });
        expect(framesOf("subscribe")).toHaveLength(2);

        client.close();
    });

    it("unsubscribes at once by default, as it always did", () => {
        expect.hasAssertions();

        const client = makeClient();
        const watched = attach(client);

        fixture.open();
        fixture.answer(["row"]);
        watched.stop();

        expect(framesOf("unsubscribe")).toHaveLength(1);

        client.close();
    });

    it("lets a call opt in, and opt out, of the client's window", () => {
        expect.hasAssertions();

        const optedIn = makeClient();
        const warm = attach(optedIn, {}, { keepWarmMs: WINDOW_MS });

        fixture.open();
        warm.stop();

        expect(framesOf("unsubscribe")).toHaveLength(0);

        optedIn.close();

        const optedOut = makeClient({ keepWarmMs: WINDOW_MS });
        const cold = attach(optedOut, {}, { keepWarmMs: 0 });

        fixture.open();
        cold.stop();

        expect(framesOf("unsubscribe")).toHaveLength(1);

        optedOut.close();
    });

    it("keeps the longest window any consumer of the query asked for", () => {
        expect.hasAssertions();

        const client = makeClient();
        const long = attach(client, {}, { keepWarmMs: WINDOW_MS });
        const short = attach(client, {}, { keepWarmMs: 100 });

        fixture.open();
        short.stop();
        long.stop();
        vi.advanceTimersByTime(WINDOW_MS - 1);

        expect(framesOf("unsubscribe")).toHaveLength(0);

        vi.advanceTimersByTime(1);

        expect(framesOf("unsubscribe")).toHaveLength(1);

        client.close();
    });

    it("holds a window longer than a timer can, not none", () => {
        expect.hasAssertions();

        const client = makeClient({ keepWarmMs: 3_000_000_000 });

        attach(client, {}).stop();
        fixture.open();
        vi.advanceTimersByTime(WINDOW_MS);

        expect(framesOf("unsubscribe")).toHaveLength(0);

        client.close();
    });

    it("bounds the warm queries even when maxWarmQueries is not a number", () => {
        expect.hasAssertions();

        const client = makeClient({ keepWarmMs: WINDOW_MS, maxWarmQueries: Number.NaN });

        const handles = Array.from({ length: 12 }, (_, index) => attach(client, { n: index }));

        fixture.open();

        for (const handle of handles) {
            handle.stop();
        }

        expect(framesOf("unsubscribe")).toHaveLength(4);

        client.close();
    });

    it("evicts the query that has been warm the longest once the socket holds too many", () => {
        expect.hasAssertions();

        const client = makeClient({ keepWarmMs: WINDOW_MS, maxWarmQueries: 2 });
        const handles = [1, 2, 3].map((n) => attach(client, { n }));

        fixture.open();

        const [first, second, third] = handles;

        first?.stop();
        second?.stop();

        expect(framesOf("unsubscribe")).toHaveLength(0);

        third?.stop();

        // Past the bound, the oldest goes at once and the others stay.
        expect(framesOf("unsubscribe")).toStrictEqual([{ id: idOf({ n: 1 }), type: "unsubscribe" }]);

        vi.advanceTimersByTime(WINDOW_MS);

        expect(framesOf("unsubscribe")).toHaveLength(3);

        client.close();
    });

    it("gives a warm slot up before a new subscribe would take the socket past its cap", () => {
        expect.hasAssertions();

        const client = makeClient({ keepWarmMs: WINDOW_MS, maxWarmQueries: 8 });
        const warm = Array.from({ length: 8 }, (_, n) => attach(client, { warm: n }));

        fixture.open();

        for (const handle of warm) {
            handle.stop();
        }

        // 8 warm + 24 mounted fills the socket's 32 slots.
        for (let n = 0; n < 24; n += 1) {
            attach(client, { mounted: n });
        }

        expect(framesOf("unsubscribe")).toHaveLength(0);

        attach(client, { mounted: 24 });

        const frames = fixture.socket()?.frames() ?? [];
        const evicted = frames.findIndex((frame) => frame.type === "unsubscribe");
        const created = frames.findIndex((frame) => frame.type === "subscribe" && argsOfFrame(frame) === JSON.stringify({ mounted: 24 }));

        expect(frames[evicted]?.id).toBe(idOf({ warm: 0 }));
        // The unsubscribe goes out first, so the server never counts both.
        expect(evicted).toBeGreaterThan(-1);
        expect(evicted).toBeLessThan(created);

        client.close();
    });

    it("does not keep a refused subscription warm", () => {
        expect.hasAssertions();

        const client = makeClient({ keepWarmMs: WINDOW_MS });
        const refused = attach(client);

        fixture.open();
        fixture.socket()?.receive({ error: { code: "FORBIDDEN", message: "no" }, id: idOf({}), type: "error" });
        refused.stop();

        expect(framesOf("unsubscribe")).toHaveLength(1);

        client.close();
    });

    it("does not count a warm query as one the client is still waiting on", () => {
        expect.hasAssertions();

        const client = makeClient({ keepWarmMs: WINDOW_MS });
        const watched = attach(client);

        fixture.open();

        expect(client.syncStatus().pendingSubscriptions).toBe(1);

        watched.stop();

        expect(client.syncStatus().pendingSubscriptions).toBe(0);

        client.close();
    });

    describe("identity", () => {
        it("drops a warm query when another user signs in, so the next attach is cold", () => {
            expect.hasAssertions();

            const client = makeClient({ keepWarmMs: WINDOW_MS });

            client.setAuthToken("token-a", "user-a");

            const first = attach(client);

            fixture.open();
            fixture.answer(["a's row"]);
            first.stop();

            expect(framesOf("unsubscribe")).toHaveLength(0);

            client.setAuthToken("token-b", "user-b");

            // Gone from the registry, not merely blanked: nothing is left to resubscribe or hand to the new user.
            expect(client.debug().subscriptions).toHaveLength(0);

            const second = attach(client);

            expect(second.values).toStrictEqual([]);
            expect(second.provenance()).toStrictEqual({ status: "loading" });
            expect(fixture.sockets.flatMap((socket) => socket.frames()).filter((frame) => frame.type === "subscribe")).toHaveLength(2);

            client.close();
        });

        it("drops a warm query when a user signs in from signed-out", () => {
            expect.hasAssertions();

            const client = makeClient({ keepWarmMs: WINDOW_MS });
            const first = attach(client);

            fixture.open();
            fixture.answer(["anonymous row"]);
            first.stop();

            client.setAuthToken("token-a", "user-a");

            expect(client.debug().subscriptions).toHaveLength(0);

            const second = attach(client);

            expect(second.values).toStrictEqual([]);
            expect(second.provenance()).toStrictEqual({ status: "loading" });

            client.close();
        });

        it("keeps a warm query across a token refresh for the same user", () => {
            expect.hasAssertions();

            const client = makeClient({ keepWarmMs: WINDOW_MS });

            client.setAuthToken("token-a", "user-a");

            const first = attach(client);

            fixture.open();
            fixture.answer(["row"]);
            first.stop();
            client.setAuthToken("token-a2", "user-a");

            const second = attach(client);

            expect(second.values).toStrictEqual([["row"]]);

            client.close();
        });
    });

    describe("preload", () => {
        it("warms a query with no consumer, then expires it", () => {
            expect.hasAssertions();

            const client = makeClient({ keepWarmMs: WINDOW_MS });

            client.preload(QUERY, {});
            fixture.open();
            fixture.answer(["row"]);

            expect(framesOf("subscribe")).toHaveLength(1);

            vi.advanceTimersByTime(WINDOW_MS);

            expect(framesOf("unsubscribe")).toHaveLength(1);

            client.close();
        });

        it("hands the first consumer inside the window the held value as complete", () => {
            expect.hasAssertions();

            const client = makeClient();

            client.preload(QUERY, {}, { keepWarmMs: WINDOW_MS });
            fixture.open();
            fixture.answer(["row"]);

            const consumer = attach(client);

            expect(consumer.values).toStrictEqual([["row"]]);
            expect(consumer.provenance()).toStrictEqual({ status: "complete" });
            expect(framesOf("subscribe")).toHaveLength(1);

            client.close();
        });

        it("reads loading for a consumer that arrives before the server has answered", () => {
            expect.hasAssertions();

            const client = makeClient();

            client.preload(QUERY, {}, { keepWarmMs: WINDOW_MS });
            fixture.open();

            const consumer = attach(client);

            expect(consumer.values).toStrictEqual([]);
            expect(consumer.provenance()).toStrictEqual({ status: "loading" });

            client.close();
        });

        it("defaults to 30 seconds when neither the call nor the client set a window", () => {
            expect.hasAssertions();

            const client = makeClient();

            client.preload(QUERY, {});
            fixture.open();
            vi.advanceTimersByTime(29_999);

            expect(framesOf("unsubscribe")).toHaveLength(0);

            vi.advanceTimersByTime(1);

            expect(framesOf("unsubscribe")).toHaveLength(1);

            client.close();
        });

        it("drops the query early when the returned function is called, and leaves a taken one alone", () => {
            expect.hasAssertions();

            const client = makeClient();
            const cancel = client.preload(QUERY, {}, { keepWarmMs: WINDOW_MS });

            fixture.open();
            cancel();

            expect(framesOf("unsubscribe")).toHaveLength(1);

            const taken = client.preload(QUERY, { n: 2 }, { keepWarmMs: WINDOW_MS });
            const consumer = attach(client, { n: 2 });

            taken();

            expect(framesOf("unsubscribe")).toHaveLength(1);
            expect(consumer.provenance()).toStrictEqual({ status: "loading" });

            client.close();
        });

        it("leaves a query that already had a consumer alone when its preload is cancelled", () => {
            expect.hasAssertions();

            const client = makeClient();
            const consumer = attach(client, {}, { keepWarmMs: WINDOW_MS });

            fixture.open();

            const cancel = client.preload(QUERY, {}, { keepWarmMs: WINDOW_MS * 2 });

            consumer.stop();
            cancel();

            expect(framesOf("unsubscribe")).toHaveLength(0);

            client.close();
        });

        it("leaves the longer window a consumer set after the preload", () => {
            expect.hasAssertions();

            const client = makeClient();
            const cancel = client.preload(QUERY, {}, { keepWarmMs: WINDOW_MS });

            fixture.open();
            attach(client, {}, { keepWarmMs: WINDOW_MS * 4 }).stop();
            cancel();

            expect(framesOf("unsubscribe")).toHaveLength(0);

            vi.advanceTimersByTime(WINDOW_MS * 4);

            expect(framesOf("unsubscribe")).toHaveLength(1);

            client.close();
        });

        it("lengthens the window a query in use leaves behind", () => {
            expect.hasAssertions();

            const client = makeClient();
            const consumer = attach(client);

            fixture.open();
            client.preload(QUERY, {}, { keepWarmMs: WINDOW_MS });
            consumer.stop();
            vi.advanceTimersByTime(WINDOW_MS - 1);

            expect(framesOf("unsubscribe")).toHaveLength(0);

            vi.advanceTimersByTime(1);

            expect(framesOf("unsubscribe")).toHaveLength(1);

            client.close();
        });
    });

    it("clears every retention timer when the client closes", () => {
        expect.hasAssertions();

        // The retention timers are the ones armed with the window's length; anything else is the client's own.
        const armed = new Set<unknown>();
        const cleared = new Set<unknown>();
        const realSet = globalThis.setTimeout;
        const realClear = globalThis.clearTimeout;

        globalThis.setTimeout = ((handler: () => void, ms?: number) => {
            const id = realSet(handler, ms);

            if (ms === WINDOW_MS) {
                armed.add(id);
            }

            return id;
        }) as typeof setTimeout;
        globalThis.clearTimeout = ((id: Parameters<typeof clearTimeout>[0]) => {
            cleared.add(id);
            realClear(id);
        }) as typeof clearTimeout;

        try {
            const client = makeClient({ keepWarmMs: WINDOW_MS });

            attach(client, { n: 1 }).stop();
            attach(client, { n: 2 }).stop();

            expect(armed.size).toBe(2);

            client.close();
        } finally {
            globalThis.setTimeout = realSet;
            globalThis.clearTimeout = realClear;
        }

        expect([...armed].every((id) => cleared.has(id))).toBe(true);
    });

    it("stops a leader-answer wait armed while a query was warm once the query is dropped", () => {
        expect.hasAssertions();

        const client = makeClient({ keepWarmMs: WINDOW_MS });
        const internals = client as unknown as {
            awaitingAnswer: Set<unknown>;
            awaitLeaderAnswer: (state: unknown) => void;
            leaderAnswerTimers: Map<unknown, unknown>;
            subscriptions: { all: () => unknown[] };
        };

        attach(client).stop();

        const [warm] = internals.subscriptions.all();

        // What a reconnect or a leader change does to every registered subscription, a warm one included.
        internals.awaitLeaderAnswer(warm);
        vi.advanceTimersByTime(WINDOW_MS);

        expect(internals.awaitingAnswer.has(warm)).toBe(false);
        expect(internals.leaderAnswerTimers.has(warm)).toBe(false);

        client.close();
    });

    it("gives a warm slot up before a shape would take the socket past its cap", () => {
        expect.hasAssertions();

        const client = makeClient({ keepWarmMs: WINDOW_MS, maxWarmQueries: 8 });
        const warm = Array.from({ length: 8 }, (_, n) => attach(client, { warm: n }));

        fixture.open();

        for (const handle of warm) {
            handle.stop();
        }

        for (let n = 0; n < 24; n += 1) {
            attach(client, { mounted: n });
        }

        expect(framesOf("unsubscribe")).toHaveLength(0);

        client.subscribeShape({ name: "todos" }, () => undefined);

        expect(framesOf("unsubscribe")).toStrictEqual([{ id: idOf({ warm: 0 }), type: "unsubscribe" }]);

        client.close();
    });
});
