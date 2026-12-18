import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { LunoraClientOptions } from "../src/types";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef, jsonResponse, settle } from "./lib/harness";

/**
 * `releaseHiddenAfterMs`: a tab that stays hidden gives its sockets back, and takes them again when it is
 * visible. The visibility of the tab is a fake `document` and time is the fake clock.
 */

const RELEASE_AFTER_MS = 30_000;

const documentStub = Object.assign(new EventTarget(), { visibilityState: "visible" });

const setVisibility = (state: "hidden" | "visible"): void => {
    documentStub.visibilityState = state;
    documentStub.dispatchEvent(new Event("visibilitychange"));
};

const list = fnRef("messages:list");

describe("releaseHiddenAfterMs", () => {
    let sockets: HarnessSocket[];
    let client: LunoraClient;
    let fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>;

    /** A client on the harness socket; its first socket is opened once a subscription asks for it, unless `open` is false. */
    const connect = (options: Partial<LunoraClientOptions> = {}, { open = true }: { open?: boolean } = {}): LunoraClient => {
        const harness = createSocketHarness();

        ({ sockets } = harness);
        fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse({ result: { ok: true } }));

        // No heartbeat: the harness never answers a ping, so its watchdog would close a quiet socket on its own
        // within the minutes these tests advance, which is a reconnect this suite is not about.
        const created = new LunoraClient({ fetch: fetchImpl, heartbeatIntervalMs: 0, url: "https://app.example", WebSocket: harness.WebSocket, ...options });

        created.subscribe(list, {}, () => undefined);

        if (open) {
            sockets[0]?.open();
        }

        return created;
    };

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal("document", documentStub);
        documentStub.visibilityState = "visible";
    });

    afterEach(() => {
        client.close();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it("leaves a hidden tab connected when the option is unset", () => {
        expect.assertions(3);

        client = connect();
        setVisibility("hidden");
        vi.advanceTimersByTime(60 * 60_000);

        expect(sockets).toHaveLength(1);
        expect(sockets[0]?.readyState).toBe(1);
        expect(client.connectionStatus()).toBe("connected");
    });

    it("closes the socket once the tab has been hidden for the delay, and does not reconnect it", () => {
        expect.assertions(5);

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });
        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS - 1);

        expect(sockets[0]?.readyState).toBe(1);

        vi.advanceTimersByTime(1);

        expect(sockets[0]?.readyState).toBe(3);

        // The browser's own `close` event arrives after the release; it must not read as a dropped link.
        sockets[0]?.triggerClose({ code: 1005 });
        vi.advanceTimersByTime(10 * 60_000);

        expect(sockets).toHaveLength(1);
        // Closed on purpose, so an app's connectivity banner stays down.
        expect(client.connectionStatus()).toBe("idle");
        expect(client.shardConnectionStatus()).toBe("idle");
    });

    it("reopens on return and resubscribes what was subscribed", () => {
        expect.assertions(4);

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });
        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS);
        setVisibility("visible");

        expect(sockets).toHaveLength(2);

        sockets[1]?.open();

        const subscribedOn = (socket: HarnessSocket | undefined): Set<string | undefined> =>
            new Set(
                socket
                    ?.frames()
                    .filter((frame) => frame.type === "subscribe")
                    .map((frame) => frame.id),
            );

        // The same subscription, not a new one: it kept its id across the release.
        expect(subscribedOn(sockets[1]).size).toBeGreaterThan(0);
        expect(subscribedOn(sockets[1])).toStrictEqual(subscribedOn(sockets[0]));
        expect(client.connectionStatus()).toBe("connected");
    });

    it("resumes a subscription from the cursor it had reached", () => {
        expect.assertions(1);

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });

        const subscribeId = sockets[0]?.frames().find((frame) => frame.type === "subscribe")?.id;

        sockets[0]?.receive({ cursor: 57, data: [], id: subscribeId, type: "data" });
        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS);
        setVisibility("visible");
        sockets[1]?.open();

        const resubscribe = sockets[1]?.frames().find((frame) => frame.type === "subscribe") as { query?: { sinceSeq?: number } } | undefined;

        expect(resubscribe?.query?.sinceSeq).toBe(57);
    });

    it("releases a socket that was still connecting when the delay passed, once it opens", () => {
        expect.assertions(3);

        client = connect({ releaseHiddenAfterMs: 1000 }, { open: false });
        setVisibility("hidden");
        vi.advanceTimersByTime(1000);

        // Nothing to release yet: the socket has not opened.
        expect(sockets[0]?.readyState).toBe(0);

        // The tab has already been hidden for the whole delay, so it goes as soon as it opens.
        sockets[0]?.open();
        vi.advanceTimersByTime(0);

        expect(sockets[0]?.readyState).toBe(3);
        expect(sockets).toHaveLength(1);
    });

    it("releases a socket that opens part-way through the delay once the rest of it has passed", () => {
        expect.assertions(3);

        client = connect({ releaseHiddenAfterMs: 1000 }, { open: false });
        setVisibility("hidden");
        vi.advanceTimersByTime(400);
        sockets[0]?.open();
        vi.advanceTimersByTime(599);

        expect(sockets[0]?.readyState).toBe(1);

        vi.advanceTimersByTime(1);

        expect(sockets[0]?.readyState).toBe(3);
        expect(sockets).toHaveLength(1);
    });

    it("releases a late-opening socket at once even while a retry for a busy shard is pending", () => {
        expect.assertions(3);

        client = connect({ releaseHiddenAfterMs: 1000 });
        client.whisperSubscribe("typing", () => undefined);
        client.subscribe(list, {}, () => undefined, { shardKey: "b" });
        setVisibility("hidden");
        // The first shard is kept for its whisper topic, so a retry is armed a full delay out; the second is still connecting.
        vi.advanceTimersByTime(1000);

        expect(sockets[0]?.readyState).toBe(1);

        vi.advanceTimersByTime(500);
        sockets[1]?.open();
        vi.advanceTimersByTime(0);

        expect(sockets[1]?.readyState).toBe(3);
        expect(sockets[0]?.readyState).toBe(1);
    });

    it("releases a late-opening shard alone, leaving a shard reopened on demand its own delay", () => {
        expect.assertions(5);

        // Shard A is still connecting when the tab's deadline passes, so it is released when it opens.
        client = connect({ releaseHiddenAfterMs: 1000 }, { open: false });
        client.subscribe(list, {}, () => undefined, { shardKey: "b" });
        sockets[1]?.open();
        setVisibility("hidden");
        vi.advanceTimersByTime(1000);

        // Shard B was released by the sweep; a new subscription reopens it with a delay of its own.
        client.subscribe(fnRef("messages:unread"), {}, () => undefined, { shardKey: "b" });
        sockets[2]?.open();
        vi.advanceTimersByTime(300);
        sockets[0]?.open();
        vi.advanceTimersByTime(0);

        expect(sockets[0]?.readyState).toBe(3);
        expect(sockets[2]?.readyState).toBe(1);

        vi.advanceTimersByTime(699);

        expect(sockets[2]?.readyState).toBe(1);

        vi.advanceTimersByTime(1);

        expect(sockets[2]?.readyState).toBe(3);
        expect(sockets).toHaveLength(3);
    });

    it("does not carry a late-open release over to a new socket after the connecting one failed", () => {
        expect.assertions(1);

        client = connect({ releaseHiddenAfterMs: 100_000 }, { open: false });
        setVisibility("hidden");
        vi.advanceTimersByTime(100_000);

        // Still connecting at the deadline, so it was flagged to release when it opens; it fails instead.
        const failed = sockets.length;

        sockets.at(-1)?.triggerClose();
        client.subscribe(fnRef("messages:unread"), {}, () => undefined);

        for (let step = 0; step < 100 && sockets.length === failed; step += 1) {
            vi.advanceTimersByTime(100);
        }

        const reopened = sockets.at(-1);

        reopened?.open();
        vi.advanceTimersByTime(0);

        // Asked for after the deadline, so it has a delay of its own and the subscriber is answered first.
        expect(reopened?.readyState).toBe(1);
    });

    it("expects no push from a shard released for a hidden tab", () => {
        expect.assertions(3);

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });

        expect(client.expectsPush()).toBe(true);

        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS);

        expect(client.expectsPush()).toBe(false);

        setVisibility("visible");

        expect(client.expectsPush()).toBe(true);
    });

    it("gives a shard reopened on demand its full delay even when a retry for a busy shard is pending", () => {
        expect.assertions(3);

        client = connect({ releaseHiddenAfterMs: 1000 });
        client.whisperSubscribe("typing", () => undefined);
        client.subscribe(list, {}, () => undefined, { shardKey: "b" });
        sockets[1]?.open();
        setVisibility("hidden");
        // The busy first shard is kept and a retry is armed for 2000; the second is released.
        vi.advanceTimersByTime(1000);

        expect(sockets[1]?.readyState).toBe(3);

        // Reopened at 1500, so it is owed a delay until 2500 and the retry at 2000 must leave it alone.
        vi.advanceTimersByTime(500);
        client.subscribe(fnRef("messages:unread"), {}, () => undefined, { shardKey: "b" });
        sockets[2]?.open();
        vi.advanceTimersByTime(500);

        expect(sockets[2]?.readyState).toBe(1);

        vi.advanceTimersByTime(1000);

        expect(sockets[2]?.readyState).toBe(3);
    });

    it("keeps a socket that carries the client's default connection context", () => {
        expect.assertions(1);

        client = connect({ connectionContext: { roomId: "r" }, releaseHiddenAfterMs: RELEASE_AFTER_MS });
        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS);

        expect(sockets[0]?.readyState).toBe(1);
    });

    it.each([Number.POSITIVE_INFINITY, 2_147_483_648])("never releases for a delay a timer cannot hold (%s)", (releaseHiddenAfterMs) => {
        expect.assertions(1);

        client = connect({ releaseHiddenAfterMs });
        setVisibility("hidden");
        vi.advanceTimersByTime(60_000);

        expect(sockets[0]?.readyState).toBe(1);
    });

    it("does nothing for a tab that comes back before the delay", () => {
        expect.assertions(2);

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });
        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS - 1);
        setVisibility("visible");
        vi.advanceTimersByTime(10 * RELEASE_AFTER_MS);

        expect(sockets).toHaveLength(1);
        expect(sockets[0]?.readyState).toBe(1);
    });

    it("keeps a socket a whisper topic needs, and releases it once the topic is left", () => {
        expect.assertions(3);

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });

        const leave = client.whisperSubscribe("typing", () => undefined);

        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS);

        expect(sockets[0]?.readyState).toBe(1);

        leave();
        vi.advanceTimersByTime(RELEASE_AFTER_MS);

        expect(sockets[0]?.readyState).toBe(3);
        expect(sockets).toHaveLength(1);
    });

    it("keeps a socket presence rides on", () => {
        expect.assertions(1);

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });
        client.acquireConnectionContext({ roomId: "r" });
        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS);

        expect(sockets[0]?.readyState).toBe(1);
    });

    it("sends a write over HTTP while released instead of queueing it", async () => {
        expect.assertions(3);

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });
        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS);

        const written = client.mutation(fnRef("messages:send"), { text: "hi" });

        await settle();

        await expect(written).resolves.toStrictEqual({ ok: true });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(client.pendingCount()).toBe(0);
    });

    it("reopens at once for a new subscription, then releases it again after the delay", () => {
        expect.assertions(5);

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });
        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS);
        client.subscribe(fnRef("messages:unread"), {}, () => undefined);

        expect(sockets).toHaveLength(2);

        sockets[1]?.open();
        // Asked for after the tab's deadline, so it gets a fresh delay of its own: the subscriber is answered first.
        vi.advanceTimersByTime(RELEASE_AFTER_MS - 1);

        expect(sockets[1]?.readyState).toBe(1);

        vi.advanceTimersByTime(1);

        expect(sockets[1]?.readyState).toBe(3);

        vi.advanceTimersByTime(10 * 60_000);

        expect(sockets).toHaveLength(2);
        expect(client.connectionStatus()).toBe("idle");
    });

    it("reopens a released shard for a connection context registered while it is released, and keeps it", () => {
        expect.assertions(3);

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });
        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS);

        expect(sockets[0]?.readyState).toBe(3);

        // The server's lifecycle hooks learn of the context only over a socket, so it needs one now.
        client.acquireConnectionContext({ roomId: "r" });
        sockets[1]?.open();
        vi.advanceTimersByTime(10 * RELEASE_AFTER_MS);

        expect(sockets).toHaveLength(2);
        expect(sockets[1]?.readyState).toBe(1);
    });

    it("never releases when tabs share a leader's socket", async () => {
        expect.assertions(3);

        client = connect({ crossTabSync: true, releaseHiddenAfterMs: RELEASE_AFTER_MS });

        // Leadership is claimed on a timer, and this tab's socket opens once it holds it.
        for (let step = 0; step < 100 && sockets.length === 0; step += 1) {
            // eslint-disable-next-line no-await-in-loop -- each step is one tick of the leadership claim
            await vi.advanceTimersByTimeAsync(100);
        }

        sockets[0]?.open();

        // The precondition: this tab did become the leader, so a release was possible.
        expect(sockets).toHaveLength(1);

        setVisibility("hidden");
        await vi.advanceTimersByTimeAsync(10 * RELEASE_AFTER_MS);

        expect(sockets[0]?.readyState).toBe(1);
        expect(sockets).toHaveLength(1);
    });

    it("stops listening once the client is closed", () => {
        expect.assertions(2);

        const remove = vi.spyOn(documentStub, "removeEventListener");

        client = connect({ releaseHiddenAfterMs: RELEASE_AFTER_MS });
        client.close();

        expect(remove).toHaveBeenCalledWith("visibilitychange", expect.any(Function));

        setVisibility("hidden");
        vi.advanceTimersByTime(RELEASE_AFTER_MS);

        expect(vi.getTimerCount()).toBe(0);
    });
});
