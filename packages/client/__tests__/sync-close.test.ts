import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef, jsonResponse } from "./lib/harness";

/**
 * A WebSocket may fire `close` from inside `close()`. The client closes a socket it gives up on (a failed probe, the
 * heartbeat's watchdog, the connect time-out) and then reports the drop itself, so the same drop must not be
 * counted twice: a second report would arm a second reconnect and open an extra socket later.
 */

const BACKOFF_MS = 1000;
const HEARTBEAT_MS = 1000;
const CONNECT_TIMEOUT_MS = 1000;
const PROBE_MS = 4000;
const LONG_MS = 60_000;
/** Past the second backoff delay, and short of the replacement's own watchdog trip, which would open a socket honestly. */
const BEFORE_NEXT_WATCHDOG_MS = 2 * HEARTBEAT_MS;

describe("a socket that closes synchronously when closed", () => {
    let sockets: HarnessSocket[];
    let client: LunoraClient;

    const create = (options: { connectTimeoutMs?: number; heartbeatIntervalMs?: number } = {}): LunoraClient => {
        const harness = createSocketHarness({ emitCloseOnClose: true });

        ({ sockets } = harness);

        return new LunoraClient({
            connectTimeoutMs: options.connectTimeoutMs ?? 0,
            fetch: vi.fn<typeof fetch>(async () => jsonResponse({ result: { ok: true } })),
            heartbeatIntervalMs: options.heartbeatIntervalMs ?? 0,
            reconnect: { initialDelayMs: BACKOFF_MS, jitter: false, maxDelayMs: 8000 },
            url: "https://app.example",
            wakeProbeTimeoutMs: PROBE_MS,
            WebSocket: harness.WebSocket,
        });
    };

    /** A shard socket, opened or left connecting. */
    const shard = (options: Parameters<typeof create>[0], opened: boolean): void => {
        client = create(options);
        client.subscribe(fnRef("messages:list"), {}, () => undefined);

        if (opened) {
            sockets[0]?.open();
        }
    };

    /** A route socket, opened or left connecting; `closes` counts the drops its owner is told about. */
    const route = (options: Parameters<typeof create>[0], opened: boolean): { closes: () => number } => {
        let closes = 0;

        client = create(options);
        client.connectWebSocket("/chat", {
            onClose: () => {
                closes += 1;
            },
            onMessage: () => undefined,
        });

        if (opened) {
            sockets[0]?.open();
        }

        return { closes: () => closes };
    };

    /** Let the replacement open, then run past every backoff: a duplicate reconnect would have opened a third socket by now. */
    const settled = (forMs = LONG_MS): void => {
        sockets[1]?.open();
        vi.advanceTimersByTime(forMs);
    };

    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        client.close();
        vi.useRealTimers();
    });

    it("reports a failed probe of a route socket once and opens one new socket", () => {
        expect.assertions(3);

        const { closes } = route({}, true);

        client.wake();
        vi.advanceTimersByTime(PROBE_MS);

        expect(sockets).toHaveLength(2);

        settled();

        expect(sockets).toHaveLength(2);
        expect(closes()).toBe(1);
    });

    it("opens one new shard socket after a failed probe", () => {
        expect.assertions(2);

        shard({}, true);
        client.wake();
        vi.advanceTimersByTime(PROBE_MS);

        expect(sockets).toHaveLength(2);

        settled();

        expect(sockets).toHaveLength(2);
    });

    it("reports the heartbeat's watchdog giving up on a route socket once", () => {
        expect.assertions(3);

        const { closes } = route({ heartbeatIntervalMs: HEARTBEAT_MS }, true);

        // The first tick more than 2.5 intervals after the open closes the silent socket.
        vi.advanceTimersByTime(3 * HEARTBEAT_MS + BACKOFF_MS);

        expect(sockets).toHaveLength(2);

        settled(BEFORE_NEXT_WATCHDOG_MS);

        expect(sockets).toHaveLength(2);
        expect(closes()).toBe(1);
    });

    it("opens one new shard socket when the heartbeat's watchdog gives up", () => {
        expect.assertions(2);

        shard({ heartbeatIntervalMs: HEARTBEAT_MS }, true);
        vi.advanceTimersByTime(3 * HEARTBEAT_MS + BACKOFF_MS);

        expect(sockets).toHaveLength(2);

        settled(BEFORE_NEXT_WATCHDOG_MS);

        expect(sockets).toHaveLength(2);
    });

    it("reports a route socket that never connected once when the connect time-out ends it", () => {
        expect.assertions(3);

        const { closes } = route({ connectTimeoutMs: CONNECT_TIMEOUT_MS }, false);

        vi.advanceTimersByTime(CONNECT_TIMEOUT_MS + BACKOFF_MS);

        expect(sockets).toHaveLength(2);

        settled();

        expect(sockets).toHaveLength(2);
        expect(closes()).toBe(1);
    });

    it("opens one new shard socket when the connect time-out ends an attempt", () => {
        expect.assertions(2);

        shard({ connectTimeoutMs: CONNECT_TIMEOUT_MS }, false);
        vi.advanceTimersByTime(CONNECT_TIMEOUT_MS + BACKOFF_MS);

        expect(sockets).toHaveLength(2);

        settled();

        expect(sockets).toHaveLength(2);
    });
});
