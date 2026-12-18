import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef, jsonResponse } from "./lib/harness";

/**
 * A socket waiting out its reconnect backoff retries at once when the network returns or the tab becomes visible.
 * The page is a fake `document` and `window`, and time is the fake clock; `jitter: false` makes the delay exact.
 */

const BACKOFF_MS = 10_000;

const documentStub = Object.assign(new EventTarget(), { visibilityState: "visible" });
const windowStub = new EventTarget();

const setVisibility = (state: "hidden" | "visible"): void => {
    documentStub.visibilityState = state;
    documentStub.dispatchEvent(new Event("visibilitychange"));
};

const list = fnRef("messages:list");

describe("reconnect wake", () => {
    let sockets: HarnessSocket[];
    let client: LunoraClient;

    /** A client whose socket opened and was then dropped, so the next attempt is armed for `BACKOFF_MS`. */
    const dropped = (): LunoraClient => {
        const harness = createSocketHarness();

        ({ sockets } = harness);

        const created = new LunoraClient({
            fetch: vi.fn<typeof fetch>(async () => jsonResponse({ result: { ok: true } })),
            // No heartbeat: the harness never answers a ping, so its watchdog would close a quiet socket on its own.
            heartbeatIntervalMs: 0,
            reconnect: { initialDelayMs: BACKOFF_MS, jitter: false, maxDelayMs: BACKOFF_MS },
            url: "https://app.example",
            WebSocket: harness.WebSocket,
        });

        created.subscribe(list, {}, () => undefined);
        sockets[0]?.open();
        sockets[0]?.triggerClose();

        return created;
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

    it("waits out the backoff when nothing wakes it", () => {
        expect.assertions(2);

        client = dropped();
        vi.advanceTimersByTime(BACKOFF_MS - 1);

        expect(sockets).toHaveLength(1);

        vi.advanceTimersByTime(1);

        expect(sockets).toHaveLength(2);
    });

    it("reconnects at once when the browser comes back online", () => {
        expect.assertions(2);

        client = dropped();
        vi.advanceTimersByTime(1000);

        expect(sockets).toHaveLength(1);

        windowStub.dispatchEvent(new Event("online"));

        expect(sockets).toHaveLength(2);
    });

    it("reconnects at once when a hidden tab becomes visible", () => {
        expect.assertions(3);

        client = dropped();
        setVisibility("hidden");

        expect(sockets).toHaveLength(1);

        setVisibility("visible");

        expect(sockets).toHaveLength(2);

        // The timer the wake replaced must not open a second socket when it would have fired.
        vi.advanceTimersByTime(BACKOFF_MS);

        expect(sockets).toHaveLength(2);
    });

    it("leaves an open socket alone", () => {
        expect.assertions(2);

        client = dropped();
        windowStub.dispatchEvent(new Event("online"));
        sockets[1]?.open();
        windowStub.dispatchEvent(new Event("online"));
        setVisibility("visible");

        expect(sockets).toHaveLength(2);
        expect(sockets[1]?.readyState).toBe(1);
    });

    it("stops listening once the client is closed", () => {
        expect.assertions(1);

        client = dropped();
        client.close();
        windowStub.dispatchEvent(new Event("online"));
        setVisibility("visible");

        expect(sockets).toHaveLength(1);
    });
});
