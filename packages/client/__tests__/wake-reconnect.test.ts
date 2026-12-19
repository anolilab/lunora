import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LiveStream } from "../src/live-stream";
import { connectLiveStream } from "../src/live-stream";
import { LunoraClient } from "../src/lunora-client";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef, jsonResponse, settle } from "./lib/harness";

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

    it("keeps the grown backoff of a shard socket that a subscribe has since started connecting", () => {
        expect.assertions(3);

        const harness = createSocketHarness();

        ({ sockets } = harness);
        client = new LunoraClient({
            fetch: vi.fn<typeof fetch>(async () => jsonResponse({ result: { ok: true } })),
            heartbeatIntervalMs: 0,
            reconnect: { initialDelayMs: 1000, jitter: false, maxDelayMs: BACKOFF_MS },
            url: "https://app.example",
            WebSocket: harness.WebSocket,
        });
        client.subscribe(list, {}, () => undefined);
        sockets[0]?.open();
        // Arms a 1 s retry and leaves the next one at 2 s.
        sockets[0]?.triggerClose();
        // A second subscription starts a socket at once; the 1 s timer stays armed behind it.
        client.subscribe(fnRef("messages:other"), {}, () => undefined);

        expect(sockets).toHaveLength(2);

        windowStub.dispatchEvent(new Event("online"));
        sockets[1]?.triggerClose();
        vi.advanceTimersByTime(1000);

        // A reset by the wake would have retried at 1 s.
        expect(sockets).toHaveLength(2);

        vi.advanceTimersByTime(1000);

        expect(sockets).toHaveLength(3);
    });

    it("reconnects a route socket on a follower tab, which owns no shard socket", () => {
        expect.assertions(2);

        const harness = createSocketHarness();

        ({ sockets } = harness);
        client = new LunoraClient({
            heartbeatIntervalMs: 0,
            reconnect: { initialDelayMs: BACKOFF_MS, jitter: false, maxDelayMs: BACKOFF_MS },
            url: "https://app.example",
            WebSocket: harness.WebSocket,
        });
        client.connectWebSocket("/chat", { onMessage: () => undefined });
        sockets[0]?.open();
        sockets[0]?.triggerClose();

        const holder = client as unknown as { tabCoordinator: { isLeader: () => boolean } | undefined };

        holder.tabCoordinator = { isLeader: () => false };
        windowStub.dispatchEvent(new Event("online"));
        // Back to no coordinator, so the client's own `close()` has nothing of the stand-in to tear down.
        holder.tabCoordinator = undefined;

        expect(sockets).toHaveLength(2);

        vi.advanceTimersByTime(BACKOFF_MS);

        expect(sockets).toHaveLength(2);
    });

    it("reconnects a dropped route socket at once, and only one", () => {
        expect.assertions(4);

        const harness = createSocketHarness();

        ({ sockets } = harness);
        client = new LunoraClient({
            heartbeatIntervalMs: 0,
            reconnect: { initialDelayMs: BACKOFF_MS, jitter: false, maxDelayMs: BACKOFF_MS },
            url: "https://app.example",
            WebSocket: harness.WebSocket,
        });
        client.connectWebSocket("/chat", { onMessage: () => undefined });
        sockets[0]?.open();
        sockets[0]?.triggerClose();
        vi.advanceTimersByTime(1000);

        expect(sockets).toHaveLength(1);

        windowStub.dispatchEvent(new Event("online"));

        expect(sockets).toHaveLength(2);

        // A second wake while this socket is connecting must not open another.
        windowStub.dispatchEvent(new Event("online"));

        expect(sockets).toHaveLength(2);

        vi.advanceTimersByTime(BACKOFF_MS);

        expect(sockets).toHaveLength(2);
    });
});

describe("live stream wake", () => {
    const RETRY_MS = 10_000;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal("document", documentStub);
        vi.stubGlobal("addEventListener", windowStub.addEventListener.bind(windowStub));
        vi.stubGlobal("removeEventListener", windowStub.removeEventListener.bind(windowStub));
        documentStub.visibilityState = "visible";
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    /** A stream whose first connect fails and whose later ones never answer, so the loop sleeps once and then waits. */
    const sleeping = (): { fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>; stream: LiveStream } => {
        const fetchImpl = vi
            .fn<typeof fetch>()
            .mockRejectedValueOnce(new TypeError("offline"))
            .mockReturnValue(
                new Promise<Response>(() => {
                    // Never answers: the loop stays in this connect, so a wake that is not asleep has nothing to cut short.
                }),
            );

        return {
            fetchImpl,
            stream: connectLiveStream("https://app.example/live/posts/connect", { fetch: fetchImpl, maxDelayMs: RETRY_MS, retryDelay: RETRY_MS }),
        };
    };

    it("retries at once when the browser comes back online", async () => {
        expect.assertions(3);

        const { fetchImpl, stream } = sleeping();

        await settle();
        vi.advanceTimersByTime(1000);

        expect(fetchImpl).toHaveBeenCalledTimes(1);

        windowStub.dispatchEvent(new Event("online"));
        await settle();

        expect(fetchImpl).toHaveBeenCalledTimes(2);

        // The sleep the wake replaced must not start a third connect when it would have ended.
        await vi.advanceTimersByTimeAsync(RETRY_MS);

        expect(fetchImpl).toHaveBeenCalledTimes(2);

        stream.close();
    });

    it("retries when a hidden tab becomes visible", async () => {
        expect.assertions(2);

        const { fetchImpl, stream } = sleeping();

        await settle();
        setVisibility("hidden");

        expect(fetchImpl).toHaveBeenCalledTimes(1);

        setVisibility("visible");
        await settle();

        expect(fetchImpl).toHaveBeenCalledTimes(2);

        stream.close();
    });

    it("stops listening once the stream is closed", async () => {
        expect.assertions(1);

        const { fetchImpl, stream } = sleeping();

        await settle();
        stream.close();
        windowStub.dispatchEvent(new Event("online"));
        await settle();

        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
});
