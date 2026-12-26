import { afterEach, describe, expect, it, vi } from "vitest";

import { decodeIdentityHeader } from "../../../shared/identity-header";
import { LunoraClient } from "../src/lunora-client";
import { createInMemoryPersistence } from "../src/persistence";
import { createSocketHarness, fnRef, jsonResponse, settle } from "./lib/harness";

type SessionAnswer = "healthy" | "no-session" | "rejected" | 401 | 404 | 503;

/** A real round trip is never instant, and a loop with no wait in it is the thing under test. */
const NETWORK_MS = 5;

const delay = async (): Promise<void> =>
    new Promise((resolve) => {
        setTimeout(resolve, NETWORK_MS);
    });

/**
 * A worker whose cookie resolves to `u1` until the test clears it: a write queued before the client
 * knew who was signed in is refused with `IDENTITY_MISMATCH` while the cookie names someone.
 * `/get-session` answers however the test says. Counts what each route was asked.
 */
const createServer = (initial: SessionAnswer) => {
    const answer = { current: initial };
    const cookie: { user: null | string } = { user: "u1" };
    const requests = { rpc: 0, session: 0 };
    const delivered: string[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input: unknown, init?: RequestInit) => {
        await delay();

        if (String(input).includes("get-session")) {
            requests.session += 1;

            if (answer.current === "rejected") {
                throw new TypeError("fetch failed");
            }

            if (answer.current === "healthy") {
                return jsonResponse(cookie.user === null ? null : { user: { id: cookie.user } });
            }

            if (answer.current === "no-session") {
                return jsonResponse(null);
            }

            return new Response("no", { status: answer.current });
        }

        requests.rpc += 1;

        // A write queued as nobody names no subject; a refusal is the cookie naming someone else.
        if ((decodeIdentityHeader(new Headers(init?.headers).get("x-lunora-expect-subject") ?? "")?.subject ?? null) !== cookie.user) {
            return jsonResponse({ error: { code: "IDENTITY_MISMATCH", message: "session changed" } }, { status: 409 });
        }

        delivered.push("set");

        return jsonResponse({ result: { ok: true } });
    });

    return { answer, cookie, delivered, fetchImpl, requests };
};

/** A client with one write queued before its socket opens, as an app that writes on page load has. */
const connect = async (fetchImpl: typeof fetch) => {
    const { sockets, WebSocket } = createSocketHarness();
    const client = new LunoraClient({
        fetch: fetchImpl,
        heartbeatIntervalMs: 0,
        offlineQueue: { queueBeforeFirstConnect: true },
        persistence: createInMemoryPersistence(),
        url: "http://app.test",
        WebSocket,
    });

    client.subscribe(fnRef("todos.list"), {}, () => undefined);

    const write = client.mutation(fnRef("todos.set"), { text: "x" });

    await settle();
    sockets[0]?.open();

    return { client, write };
};

/** Move the fake clock to `ms` after the socket opened. */
const clock = () => {
    let at = 0;

    return async (ms: number): Promise<void> => {
        await vi.advanceTimersByTimeAsync(ms - at);
        at = ms;
    };
};

// A replay and then its probe take 10 ms. The waits are the declared-session probe's capped backoff, 1 s
// doubling to a 30 s cap, so the n-th replay starts at the sum of the waits before it.
const BACKOFF_CHECKPOINTS: ReadonlyArray<readonly [at: number, requests: number]> = [
    [500, 1],
    [1500, 2],
    [3500, 3],
    [7500, 4],
    [15_500, 5],
    [31_500, 6],
    [61_500, 7],
];

describe("a queued write refused with IDENTITY_MISMATCH while the session probe cannot say who is signed in", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    // An answer that settles who is signed in (`401`, or "nobody") re-runs the replay gate once at that moment,
    // so it costs one send more than a probe that said nothing; every send after it waits out the backoff.
    it.each<[string, SessionAnswer, number]>([
        ["answers 404", 404, 0],
        ["answers 503", 503, 0],
        ["answers 401", 401, 1],
        ["names nobody", "no-session", 1],
    ])("sends again on a capped backoff when the probe %s, and delivers the write once the worker stops refusing it", async (_name, status, extra) => {
        expect.assertions(20);

        vi.useFakeTimers();

        const server = createServer(status);
        const { client, write } = await connect(server.fetchImpl);
        const at = clock();

        for (const [ms, requests] of BACKOFF_CHECKPOINTS) {
            // eslint-disable-next-line no-await-in-loop -- the checkpoints are points on one clock
            await at(ms);

            // One replay and one probe per step, never a tight loop between them.
            expect(server.requests.rpc).toBe(requests + extra);
            expect(server.requests.session).toBe(requests + extra);
        }

        expect(client.pendingCount()).toBe(1);

        // The session that refused the write is gone: the next send is the one that goes through.
        server.cookie.user = null;
        await at(92_000);

        await expect(write).resolves.toStrictEqual({ ok: true });
        expect(server.delivered).toStrictEqual(["set"]);
        expect(client.pendingCount()).toBe(0);
        expect(server.requests.rpc).toBe(8 + extra);

        // Nothing is left asking once the write is out.
        const asked = server.fetchImpl.mock.calls.length;

        await at(400_000);

        expect(server.fetchImpl).toHaveBeenCalledTimes(asked);

        client.close();
    });

    it("leaves the write to the identity gate once the probe finally names the user, and stops asking", async () => {
        expect.assertions(6);

        vi.useFakeTimers();

        const server = createServer(503);
        const { client, write } = await connect(server.fetchImpl);
        const at = clock();
        const outcome = write.then(
            () => "delivered",
            (error: unknown) => (error as { code?: string }).code,
        );

        await at(3500);

        // Held, and asked on the backoff, until the route can say.
        expect([server.requests.rpc, server.requests.session]).toStrictEqual([3, 3]);
        expect(client.pendingCount()).toBe(1);

        server.answer.current = "healthy";
        await at(8000);

        // A write queued as nobody, now that `u1` is signed in, is settled by the gate rather than sent as them:
        // the same verdict it gives a write whose probe answered at once. It is not left queued and not asked again.
        await expect(outcome).resolves.toBe("OFFLINE_IDENTITY_CHANGED");
        expect(client.pendingCount()).toBe(0);

        const asked = server.fetchImpl.mock.calls.length;

        await at(400_000);

        expect(server.fetchImpl).toHaveBeenCalledTimes(asked);
        expect(server.delivered).toStrictEqual([]);

        client.close();
    });

    it("asks again on the backoff when the probe cannot be reached, and delivers the write once it can", async () => {
        expect.assertions(8);

        vi.useFakeTimers();

        const server = createServer("rejected");
        const { client, write } = await connect(server.fetchImpl);
        const at = clock();
        const asked = () => [server.requests.rpc, server.requests.session];

        await at(500);

        expect(asked()).toStrictEqual([1, 1]);

        // The identity gate holds the write while nobody has answered, so only the probe is asked again.
        await at(1500);

        expect(asked()).toStrictEqual([1, 2]);

        await at(3500);

        expect(asked()).toStrictEqual([1, 3]);

        await at(7500);

        expect(asked()).toStrictEqual([1, 4]);
        expect(client.pendingCount()).toBe(1);

        // The endpoint recovers and says nobody is signed in, as the worker now agrees.
        server.answer.current = "no-session";
        server.cookie.user = null;
        await at(30_000);

        await expect(write).resolves.toStrictEqual({ ok: true });
        expect(server.delivered).toStrictEqual(["set"]);
        expect(client.pendingCount()).toBe(0);

        client.close();
    });

    it("stops asking when the client closes", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        const server = createServer(503);
        const { client, write } = await connect(server.fetchImpl);

        write.catch(() => undefined);

        await vi.advanceTimersByTimeAsync(500);
        client.close();

        const asked = server.fetchImpl.mock.calls.length;

        await vi.advanceTimersByTimeAsync(120_000);

        expect(server.fetchImpl).toHaveBeenCalledTimes(asked);
    });
});

describe("a write held while the session probe is in flight", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("is still sent as soon as a probe that answers 404 is released, for a worker that never refuses it", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const delivered: string[] = [];
        const fetchImpl = vi.fn<typeof fetch>(async (input: unknown) => {
            await delay();

            if (String(input).includes("get-session")) {
                return new Response("no", { status: 404 });
            }

            delivered.push("set");

            return jsonResponse({ result: { ok: true } });
        });
        const { sockets, WebSocket } = createSocketHarness();
        const client = new LunoraClient({
            fetch: fetchImpl,
            heartbeatIntervalMs: 0,
            offlineQueue: { queueBeforeFirstConnect: true },
            persistence: createInMemoryPersistence(),
            url: "http://app.test",
            WebSocket,
        });

        client.subscribe(fnRef("todos.list"), {}, () => undefined);
        // An app that asks who is signed in on load, against an auth route its worker does not have.
        client.getCurrentUser().catch(() => undefined);

        const write = client.mutation(fnRef("todos.set"), { text: "x" });

        await settle();
        sockets[0]?.open();
        await vi.advanceTimersByTimeAsync(100);

        await expect(write).resolves.toStrictEqual({ ok: true });
        expect(delivered).toStrictEqual(["set"]);
        expect(client.pendingCount()).toBe(0);

        client.close();
    });
});
