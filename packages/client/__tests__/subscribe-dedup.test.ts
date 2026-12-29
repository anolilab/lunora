import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef } from "./lib/harness";

/** A direct `client.subscribe` caller joining a still-un-acked subscription must not re-send its frame. */

const { sockets, WebSocket } = createSocketHarness({ emitCloseOnClose: true });

const latestSocket = (): HarnessSocket => {
    const last = sockets.at(-1);

    if (!last) {
        throw new Error("no socket created");
    }

    return last;
};

const subscribeFrames = (socket: HarnessSocket): { id?: string; type: string }[] => socket.frames().filter((frame) => frame.type === "subscribe");

describe("subscribe frame dedup", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        sockets.length = 0;
    });

    it("sends one subscribe frame when two subscribers join before the ack", () => {
        expect.assertions(1);

        const client = new LunoraClient({ url: "https://app.example", WebSocket });

        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        const socket = latestSocket();

        socket.open();
        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        expect(subscribeFrames(socket)).toHaveLength(1);
    });

    it("re-sends the frame once after the socket closes and reopens", () => {
        expect.assertions(2);

        const client = new LunoraClient({ url: "https://app.example", WebSocket });

        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        const first = latestSocket();

        first.open();
        client.subscribe(fnRef("todos.list"), {}, () => undefined);
        first.triggerClose();
        vi.runOnlyPendingTimers();

        const second = latestSocket();

        second.open();
        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        expect(second).not.toBe(first);
        expect(subscribeFrames(second)).toHaveLength(1);
    });

    it("re-sends the frame once on a new leader socket after a demotion before the ack", async () => {
        expect.assertions(2);

        const client = new LunoraClient({ crossTabSync: true, url: "https://app.example", WebSocket });
        const rogue = new BroadcastChannel(`lunora-bridge::https://app.example::${client.currentIdentity() ?? "anon"}`);

        try {
            // Solo self-promotion after the default leader-timeout window.
            await vi.advanceTimersByTimeAsync(3100);

            client.subscribe(fnRef("todos.list"), {}, () => undefined);

            const first = latestSocket();

            first.open();

            // A smaller tab id takes over before the ack arrives, then yields straight back.
            rogue.postMessage({ tabId: "aaa-earlier-tab", ts: Date.now(), type: "heartbeat" });
            await vi.advanceTimersByTimeAsync(20);
            rogue.postMessage({ tabId: "aaa-earlier-tab", type: "yield-leadership" });
            await vi.advanceTimersByTimeAsync(3100);

            const second = latestSocket();

            second.open();

            expect(second).not.toBe(first);
            expect(subscribeFrames(second)).toHaveLength(1);
        } finally {
            rogue.close();
            client.close();
        }
    });

    it("lets a later subscribe re-send a frame whose ack was lost once the pacing slot times out", () => {
        expect.assertions(2);

        const client = new LunoraClient({ url: "https://app.example", WebSocket });

        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        const socket = latestSocket();

        socket.open();

        expect(subscribeFrames(socket)).toHaveLength(1);

        // No ack ever arrives; the pacing watchdog gives up on the frame.
        vi.advanceTimersByTime(10_000);
        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        expect(subscribeFrames(socket)).toHaveLength(2);
    });

    it("lets a later subscribe re-send once the watchdog's retry was lost too", () => {
        expect.assertions(3);

        const client = new LunoraClient({ url: "https://app.example", WebSocket });

        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        const socket = latestSocket();

        socket.open();

        // The first frame and the watchdog's retry both go unanswered.
        vi.advanceTimersByTime(10_000);

        expect(subscribeFrames(socket)).toHaveLength(2);

        // Inside the retry's own ack window a join still dedupes onto it.
        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        expect(subscribeFrames(socket)).toHaveLength(2);

        vi.advanceTimersByTime(10_000);
        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        expect(subscribeFrames(socket)).toHaveLength(3);
    });

    it("lets a later subscribe send when the watchdog's retry could not go out", () => {
        expect.assertions(2);

        const client = new LunoraClient({ url: "https://app.example", WebSocket });

        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        const socket = latestSocket();

        socket.open();

        // The retry's `send` throws while the socket still reads open, and no close follows.
        const send = vi.spyOn(socket, "send").mockImplementation(() => {
            throw new Error("send failed");
        });

        vi.advanceTimersByTime(10_000);
        send.mockRestore();

        expect(subscribeFrames(socket)).toHaveLength(1);

        client.subscribe(fnRef("todos.list"), {}, () => undefined);

        expect(subscribeFrames(socket)).toHaveLength(2);
    });
});
