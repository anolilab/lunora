import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef, jsonResponse, settle } from "./lib/harness";

/**
 * `client.wake()` for an app that has reason to doubt its connections. A socket that is waiting for its next
 * attempt reconnects now; an open one is probed with a ping and replaced the way the heartbeat replaces a silent one
 * when no frame at all comes back. The fake socket withholds its `close` event when it is closed, as a browser does
 * for a peer that is gone, so a replacement here never leans on one. The heartbeat is off except where a test says
 * otherwise, so a replacement is the probe's doing.
 */

const PROBE_MS = 4000;
const BACKOFF_MS = 1000;
const list = fnRef("messages:list");
const other = fnRef("messages:other");

const documentStub = Object.assign(new EventTarget(), { visibilityState: "visible" });
const windowStub = new EventTarget();

const pingsOf = (socket: HarnessSocket | undefined): number => socket?.sent.filter((frame) => frame === "lunora-ping").length ?? 0;

const subscribeFrames = (socket: HarnessSocket | undefined): { id: string; query: { sinceSeq?: number }; type: string }[] =>
    (socket?.frames().filter((frame) => frame.type === "subscribe") ?? []) as { id: string; query: { sinceSeq?: number }; type: string }[];

describe("client.wake()", () => {
    let sockets: HarnessSocket[];
    let client: LunoraClient;

    const create = (options: { fetch?: typeof fetch; heartbeatIntervalMs?: number; wakeProbeTimeoutMs?: number } = {}): LunoraClient => {
        const harness = createSocketHarness();

        ({ sockets } = harness);

        return new LunoraClient({
            fetch: options.fetch ?? vi.fn<typeof fetch>(async () => jsonResponse({ result: { ok: true } })),
            heartbeatIntervalMs: options.heartbeatIntervalMs ?? 0,
            reconnect: { initialDelayMs: BACKOFF_MS, jitter: false, maxDelayMs: 8000 },
            url: "https://app.example",
            wakeProbeTimeoutMs: options.wakeProbeTimeoutMs ?? PROBE_MS,
            WebSocket: harness.WebSocket,
        });
    };

    /** A client with one subscription whose socket is open and has answered, so no resend of its subscribe is due. */
    const open = (options: Parameters<typeof create>[0] = {}): string => {
        client = create(options);
        client.subscribe(list, {}, () => undefined);
        sockets[0]?.open();

        const id = subscribeFrames(sockets[0])[0]?.id ?? "";

        sockets[0]?.receive({ cursor: 1, data: [], id, type: "data" });

        return id;
    };

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal("document", documentStub);
        vi.stubGlobal("addEventListener", windowStub.addEventListener.bind(windowStub));
        vi.stubGlobal("removeEventListener", windowStub.removeEventListener.bind(windowStub));
        documentStub.visibilityState = "visible";
    });

    afterEach(() => {
        client.close();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it("reconnects a socket that is waiting for its next attempt, from the shortest delay", () => {
        expect.assertions(4);

        open();
        sockets[0]?.triggerClose();
        vi.advanceTimersByTime(BACKOFF_MS);
        // The second attempt fails as well, so the next delay has doubled.
        sockets[1]?.triggerClose();
        vi.advanceTimersByTime(10);

        expect(sockets).toHaveLength(2);

        client.wake();

        expect(sockets).toHaveLength(3);

        sockets[2]?.triggerClose();
        vi.advanceTimersByTime(BACKOFF_MS - 1);

        expect(sockets).toHaveLength(3);

        vi.advanceTimersByTime(1);

        expect(sockets).toHaveLength(4);
    });

    it("pings an open socket and replaces it when nothing at all comes back, without waiting for a close event", () => {
        expect.assertions(8);

        open();
        client.wake();

        expect(pingsOf(sockets[0])).toBe(1);

        vi.advanceTimersByTime(PROBE_MS - 1);

        expect(sockets).toHaveLength(1);
        expect(client.connectionStatus()).toBe("connected");

        vi.advanceTimersByTime(1);

        // The peer never emitted `close`, and the replacement still opened, at once rather than after a backoff.
        expect(sockets).toHaveLength(2);
        expect(sockets[0]?.readyState).toBe(3);
        expect(client.connectionStatus()).toBe("connecting");

        sockets[1]?.open();

        expect(client.connectionStatus()).toBe("connected");
        expect(subscribeFrames(sockets[1])).toHaveLength(1);
    });

    it("replaces a silent socket with the default probe time-out when none is set", () => {
        expect.assertions(3);

        const harness = createSocketHarness();

        ({ sockets } = harness);
        client = new LunoraClient({ fetch: vi.fn<typeof fetch>(), heartbeatIntervalMs: 0, url: "https://app.example", WebSocket: harness.WebSocket });
        client.subscribe(list, {}, () => undefined);
        sockets[0]?.open();
        client.wake();
        vi.advanceTimersByTime(4999);

        expect(sockets).toHaveLength(1);

        vi.advanceTimersByTime(1);

        expect(sockets).toHaveLength(2);
        expect(sockets[0]?.readyState).toBe(3);
    });

    it("leaves a socket that is still connecting alone", () => {
        expect.assertions(3);

        client = create();
        client.subscribe(list, {}, () => undefined);
        client.wake();

        expect(sockets).toHaveLength(1);
        expect(pingsOf(sockets[0])).toBe(0);

        // The connect time-out the client already has is what ends an attempt that never opens.
        vi.advanceTimersByTime(PROBE_MS);

        expect(sockets).toHaveLength(1);
    });

    it("keeps a socket that answers just in time, with its subscriptions untouched", () => {
        expect.assertions(5);

        const id = open();

        client.wake();
        vi.advanceTimersByTime(PROBE_MS - 1);
        sockets[0]?.receive("lunora-pong");
        vi.advanceTimersByTime(PROBE_MS * 3);

        expect(sockets).toHaveLength(1);
        expect(sockets[0]?.readyState).toBe(1);
        expect(client.connectionStatus()).toBe("connected");
        expect(subscribeFrames(sockets[0])).toHaveLength(1);
        expect(sockets[0]?.frames().some((frame) => frame.type === "unsubscribe" && frame.id === id)).toBe(false);
    });

    it("counts any frame as proof of life, not only a pong", () => {
        expect.assertions(2);

        const id = open();

        client.wake();
        vi.advanceTimersByTime(PROBE_MS - 1);
        sockets[0]?.receive({ cursor: 1, data: [], id, type: "data" });
        vi.advanceTimersByTime(PROBE_MS * 3);

        expect(sockets).toHaveLength(1);
        expect(sockets[0]?.readyState).toBe(1);
    });

    it("shares one probe between repeated calls", () => {
        expect.assertions(5);

        open();

        for (let call = 0; call < 5; call += 1) {
            client.wake();
            vi.advanceTimersByTime(100);
        }

        expect(pingsOf(sockets[0])).toBe(1);

        // The probe started by the first call ends on its own clock, not the last call's: 500 ms have passed since it began.
        vi.advanceTimersByTime(PROBE_MS - 501);

        expect(sockets).toHaveLength(1);

        vi.advanceTimersByTime(1);

        expect(sockets).toHaveLength(2);

        // A call on a socket that is being replaced does nothing, and neither does one on its open successor before a new probe is due.
        client.wake();
        client.wake();

        expect(sockets).toHaveLength(2);

        sockets[1]?.open();
        client.wake();

        expect(pingsOf(sockets[1])).toBe(1);
    });

    it("starts a new probe once the last one was answered", () => {
        expect.assertions(2);

        open();
        client.wake();
        sockets[0]?.receive("lunora-pong");
        client.wake();

        expect(pingsOf(sockets[0])).toBe(2);

        vi.advanceTimersByTime(PROBE_MS);

        expect(sockets).toHaveLength(2);
    });

    it("leaves no probe behind when the client is closed during one", () => {
        expect.assertions(3);

        open();
        client.wake();
        client.close();

        expect(vi.getTimerCount()).toBe(0);

        vi.advanceTimersByTime(PROBE_MS * 3);

        expect(sockets).toHaveLength(1);

        client.wake();

        expect(pingsOf(sockets[0])).toBe(1);
    });

    it("does nothing when the client holds no socket", () => {
        expect.assertions(3);

        client = create();

        expect(() => {
            client.wake();
        }).not.toThrow();
        expect(sockets).toHaveLength(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it("can be switched off with a probe time-out of zero, leaving only the shorter wait", () => {
        expect.assertions(3);

        open({ wakeProbeTimeoutMs: 0 });
        client.wake();
        vi.advanceTimersByTime(PROBE_MS * 3);

        expect(pingsOf(sockets[0])).toBe(0);
        expect(sockets).toHaveLength(1);

        sockets[0]?.triggerClose();
        client.wake();

        expect(sockets).toHaveLength(2);
    });

    it("resumes a replaced socket from its last cursor without losing or repeating an update", () => {
        expect.assertions(5);

        client = create();

        const received: unknown[] = [];

        client.subscribe(list, {}, (value) => received.push(value));
        sockets[0]?.open();

        const id = subscribeFrames(sockets[0])[0]?.id ?? "";

        sockets[0]?.receive({ cursor: 10, data: [{ _id: "a" }, { _id: "b" }, { _id: "c" }], id, type: "data" });
        sockets[0]?.receive({ cursor: 11, delta: { key: "a", op: "delete", table: "messages" }, id, type: "delta" });
        client.wake();
        vi.advanceTimersByTime(PROBE_MS);
        sockets[1]?.open();

        expect(subscribeFrames(sockets[1])).toHaveLength(1);
        expect(subscribeFrames(sockets[1])[0]?.query.sinceSeq).toBe(11);

        sockets[1]?.receive({ cursor: 12, delta: { key: "b", op: "delete", table: "messages" }, id, type: "delta" });

        // Nothing the first socket delivered came twice: the snapshot, one delete, and the one the new socket sent.
        expect(received).toHaveLength(3);
        expect(received.at(-1)).toStrictEqual([{ _id: "c" }]);
        expect(received.map((value) => (value as unknown[]).length)).toStrictEqual([3, 2, 1]);
    });

    it("replaces only the dead shard socket when several are open", () => {
        expect.assertions(7);

        client = create();
        client.subscribe(list, {}, () => undefined, { shardKey: "a" });
        client.subscribe(other, {}, () => undefined, { shardKey: "b" });

        const [first, second] = sockets;

        first?.open();
        second?.open();
        client.wake();

        expect(pingsOf(first)).toBe(1);
        expect(pingsOf(second)).toBe(1);

        vi.advanceTimersByTime(PROBE_MS - 1);
        second?.receive("lunora-pong");
        vi.advanceTimersByTime(1);

        expect(sockets).toHaveLength(3);
        expect(sockets[2]?.url).toBe(first?.url);
        expect(first?.readyState).toBe(3);
        expect(second?.readyState).toBe(1);
        expect(subscribeFrames(second)).toHaveLength(1);
    });

    it("probes a route socket and replaces it when it is silent", () => {
        expect.assertions(4);

        client = create();
        client.connectWebSocket("/chat", { onMessage: () => undefined });
        sockets[0]?.open();
        client.wake();

        expect(pingsOf(sockets[0])).toBe(1);

        vi.advanceTimersByTime(PROBE_MS - 1);

        expect(sockets).toHaveLength(1);

        vi.advanceTimersByTime(1);

        expect(sockets).toHaveLength(2);
        expect(sockets[0]?.readyState).toBe(3);
    });

    it("starts the normal backoff from the first delay when the new attempt finds no network", () => {
        expect.assertions(5);

        open();
        client.wake();
        vi.advanceTimersByTime(PROBE_MS);

        expect(sockets).toHaveLength(2);

        // The replacement never opens: the network is not back yet.
        sockets[1]?.triggerClose();
        vi.advanceTimersByTime(BACKOFF_MS - 1);

        expect(sockets).toHaveLength(2);

        vi.advanceTimersByTime(1);

        expect(sockets).toHaveLength(3);

        sockets[2]?.triggerClose();
        vi.advanceTimersByTime(2 * BACKOFF_MS - 1);

        expect(sockets).toHaveLength(3);

        vi.advanceTimersByTime(1);

        expect(sockets).toHaveLength(4);
    });

    it("leaves a mutation in flight on its own HTTP request when it replaces the socket", async () => {
        expect.assertions(3);

        let answer: ((response: Response) => void) | undefined;
        const fetchImpl = vi.fn<typeof fetch>(
            async () =>
                new Promise<Response>((resolve) => {
                    answer = resolve;
                }),
        );

        open({ fetch: fetchImpl });

        const pending = client.mutation(fnRef("messages:send"), { text: "hi" });

        await settle();
        client.wake();
        vi.advanceTimersByTime(PROBE_MS);

        expect(sockets).toHaveLength(2);

        answer?.(jsonResponse({ result: { ok: true } }));

        await expect(pending).resolves.toStrictEqual({ ok: true });
        // The one request answered the call: it was neither repeated nor queued for the new socket.
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it("keeps `wakeConnections` working for an app that calls it by name", () => {
        expect.assertions(2);

        open();
        sockets[0]?.triggerClose();

        expect(sockets).toHaveLength(1);

        (client as unknown as { wakeConnections: () => void }).wakeConnections();

        expect(sockets).toHaveLength(2);
    });

    it("probes open sockets when the browser comes back online", () => {
        expect.assertions(3);

        open();
        windowStub.dispatchEvent(new Event("online"));

        expect(pingsOf(sockets[0])).toBe(1);

        vi.advanceTimersByTime(PROBE_MS);

        expect(sockets).toHaveLength(2);
        expect(sockets[0]?.readyState).toBe(3);
    });

    it("does not probe open sockets each time a tab is shown", () => {
        expect.assertions(2);

        open();
        documentStub.visibilityState = "hidden";
        documentStub.dispatchEvent(new Event("visibilitychange"));
        documentStub.visibilityState = "visible";
        documentStub.dispatchEvent(new Event("visibilitychange"));
        vi.advanceTimersByTime(PROBE_MS * 3);

        expect(pingsOf(sockets[0])).toBe(0);
        expect(sockets).toHaveLength(1);
    });

    it("does not touch the replacement of a socket that closed during its probe", () => {
        expect.assertions(3);

        open();
        client.wake();
        sockets[0]?.triggerClose();
        vi.advanceTimersByTime(BACKOFF_MS);

        expect(sockets).toHaveLength(2);

        sockets[1]?.open();
        vi.advanceTimersByTime(PROBE_MS * 2);

        expect(sockets).toHaveLength(2);
        expect(sockets[1]?.readyState).toBe(1);
    });
});
