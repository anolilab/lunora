import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef, jsonResponse } from "./lib/harness";

/**
 * After a long sleep the last frame is older than the heartbeat's limit, and its overdue tick runs right after the
 * machine wakes. The clock jumps here with `setSystemTime`, which moves `Date.now()` and leaves the timers where
 * they are, so the next tick falls `TICK_AFTER_WAKE_MS` after the wake. `wake()` started before that tick must be
 * decided by its probe: a frame keeps the socket, the probe's deadline replaces it at once. A tick that runs before
 * `wake()` has already closed the socket, and the wake then cuts the reconnect delay short.
 */

const HEARTBEAT_MS = 1000;
const BACKOFF_MS = 1000;
const PROBE_MS = 4000;
const SLEEP_MS = 120_000;
const OPENED_FOR_MS = 400;
const TICK_AFTER_WAKE_MS = HEARTBEAT_MS - OPENED_FOR_MS;

type Kind = "route" | "shard";

describe.each<Kind>(["shard", "route"])("the heartbeat and a wake probe on a %s socket", (kind) => {
    let sockets: HarnessSocket[];
    let client: LunoraClient;

    /** A client with one open socket and its heartbeat running. */
    const open = (): void => {
        const harness = createSocketHarness();

        ({ sockets } = harness);
        client = new LunoraClient({
            connectTimeoutMs: 0,
            fetch: vi.fn<typeof fetch>(async () => jsonResponse({ result: { ok: true } })),
            heartbeatIntervalMs: HEARTBEAT_MS,
            reconnect: { initialDelayMs: BACKOFF_MS, jitter: false, maxDelayMs: 8000 },
            url: "https://app.example",
            wakeProbeTimeoutMs: PROBE_MS,
            WebSocket: harness.WebSocket,
        });

        if (kind === "shard") {
            client.subscribe(fnRef("messages:list"), {}, () => undefined);
        } else {
            client.connectWebSocket("/chat", { onMessage: () => undefined });
        }

        sockets[0]?.open();
    };

    /** The socket went quiet while the machine slept: the clock has jumped, the next tick is near. */
    const slept = (): void => {
        open();
        vi.advanceTimersByTime(OPENED_FOR_MS);
        vi.setSystemTime(Date.now() + SLEEP_MS);
    };

    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        client.close();
        vi.useRealTimers();
    });

    it("keeps a live socket that answers the probe, although the overdue tick runs first", () => {
        expect.assertions(3);

        slept();
        client.wake();
        vi.advanceTimersByTime(TICK_AFTER_WAKE_MS);

        expect(sockets[0]?.readyState).toBe(1);

        sockets[0]?.receive("lunora-pong");
        // Still inside the limit of 2.5 intervals after that frame.
        vi.advanceTimersByTime(2 * HEARTBEAT_MS);

        expect(sockets).toHaveLength(1);
        expect(sockets[0]?.readyState).toBe(1);
    });

    it("replaces a dead socket when the probe's deadline passes, at once and not after the reconnect delay", () => {
        expect.assertions(3);

        slept();
        client.wake();
        vi.advanceTimersByTime(PROBE_MS - 1);

        expect(sockets).toHaveLength(1);

        vi.advanceTimersByTime(1);

        expect(sockets).toHaveLength(2);

        // The new socket is the probe's own replacement, so nothing else is armed behind it.
        sockets[1]?.open();
        vi.advanceTimersByTime(HEARTBEAT_MS / 2);

        expect(sockets).toHaveLength(2);
    });

    it("does not let repeated calls hold the heartbeat off beyond the first probe's deadline", () => {
        expect.assertions(2);

        const counts: number[] = [];

        slept();

        for (let call = 0; call < PROBE_MS / 500 - 1; call += 1) {
            client.wake();
            vi.advanceTimersByTime(500);
            counts.push(sockets.length);
        }

        // The last call comes 3.5 s into the probe; the probe still ends 4 s after the first.
        client.wake();
        vi.advanceTimersByTime(500);

        expect(counts.every((count) => count === 1)).toBe(true);
        expect(sockets).toHaveLength(2);
    });

    it("lets the heartbeat judge the socket again once the probe has been answered", () => {
        expect.assertions(2);

        slept();
        client.wake();
        vi.advanceTimersByTime(PROBE_MS / 2);
        sockets[0]?.receive("lunora-pong");

        // The peer then goes silent: the limit is 2.5 intervals after that frame.
        vi.advanceTimersByTime(2 * HEARTBEAT_MS);

        expect(sockets[0]?.readyState).toBe(1);

        vi.advanceTimersByTime(2 * HEARTBEAT_MS);

        expect(sockets[0]?.readyState).toBe(3);
    });

    it("reconnects at once when the overdue tick ran before the wake, whatever the socket was", () => {
        expect.assertions(4);

        slept();
        vi.advanceTimersByTime(TICK_AFTER_WAKE_MS);

        // Closed without a question, with a reconnect delay armed.
        expect(sockets[0]?.readyState).toBe(3);
        expect(sockets).toHaveLength(1);

        client.wake();

        expect(sockets).toHaveLength(2);

        // The delay the tick armed is gone: no third socket when it would have ended.
        sockets[1]?.open();
        vi.advanceTimersByTime(BACKOFF_MS);

        expect(sockets).toHaveLength(2);
    });

    it("still catches a silent socket with no wake at all", () => {
        expect.assertions(3);

        open();
        vi.advanceTimersByTime(2 * HEARTBEAT_MS);

        expect(sockets[0]?.readyState).toBe(1);

        vi.advanceTimersByTime(HEARTBEAT_MS);

        expect(sockets[0]?.readyState).toBe(3);

        vi.advanceTimersByTime(BACKOFF_MS);

        expect(sockets).toHaveLength(2);
    });
});
