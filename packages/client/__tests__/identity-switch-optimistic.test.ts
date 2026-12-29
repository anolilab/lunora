import { describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef } from "./lib/harness";

/**
 * An account switch on one client (sign-out, then a different sign-in, no page
 * reload) must not show the incoming user anything the outgoing one produced.
 * The server values are blanked on the switch; these cover the optimistic
 * layers a still-pending write of the outgoing user left on the subscription,
 * which a blanked base was otherwise folded through straight back on screen.
 */

/** A mutation endpoint that never answers, so the outgoing user's write stays pending across the switch. */
const pendingMutationFetch = (): ReturnType<typeof vi.fn<typeof fetch>> =>
    vi.fn<typeof fetch>(
        async () =>
            await new Promise<Response>(() => {
                /* never settles */
            }),
    );

const signedInWithRow = (): { client: LunoraClient; seen: unknown[]; socket: HarnessSocket | undefined } => {
    const { sockets, WebSocket } = createSocketHarness({ emitCloseOnClose: true });
    const client = new LunoraClient({
        fetch: pendingMutationFetch(),
        heartbeatIntervalMs: 0,
        persistence: false,
        url: "http://app.test",
        WebSocket,
    });

    client.setAuthToken("tok-a", "user-a");

    const seen: unknown[] = [];

    client.subscribe(fnRef("messages.list"), { channelId: "c1" }, (value) => seen.push(value), { shardKey: "c1" });

    const socket = sockets.at(-1);

    socket?.open();

    const subscribeId = socket?.frames().find((message) => message.type === "subscribe")?.id;

    socket?.receive({ cursor: 4, data: ["A: private"], id: subscribeId, type: "data" });

    return { client, seen, socket };
};

describe("an account switch and the outgoing user's pending optimistic writes", () => {
    it("does not show the previous user's pending optimistic message to the user who signs in next", () => {
        expect.hasAssertions();

        const { client, seen, socket } = signedInWithRow();

        // A's send never answers, so its optimistic layer is still pending at the switch.
        client
            .mutation(
                fnRef("messages.send"),
                { channelId: "c1", text: "A: draft" },
                {
                    optimisticUpdate: (store) => {
                        store.setQuery(fnRef("messages.list"), { channelId: "c1" }, ["A: private", "A: draft"]);
                    },
                    shardKey: "c1",
                },
            )
            .catch(() => undefined);

        expect(seen.at(-1)).toStrictEqual(["A: private", "A: draft"]);

        client.setAuthToken("tok-b", "user-b");

        expect(socket?.readyState).toBe(3);
        expect(seen.at(-1)).toBeUndefined();

        let replayed: unknown = "not-called";

        client.subscribe(
            fnRef("messages.list"),
            { channelId: "c1" },
            (value) => {
                replayed = value;
            },
            { shardKey: "c1" },
        );

        expect(replayed).toBe("not-called");

        client.close();
    });

    it("refuses the rest of an optimistic update once a subscriber switches users partway through it", () => {
        expect.hasAssertions();

        const { client, socket } = signedInWithRow();
        const counts: unknown[] = [];

        client.subscribe(fnRef("messages.count"), { channelId: "c1" }, (value) => counts.push(value), { shardKey: "c1" });

        const countId = socket?.frames().findLast((message) => message.type === "subscribe")?.id;

        socket?.receive({ cursor: 4, data: 1, id: countId, type: "data" });

        // Notified synchronously by the first setQuery, before the second one runs.
        client.subscribe(
            fnRef("messages.list"),
            { channelId: "c1" },
            (value) => {
                if (Array.isArray(value) && value.includes("A: draft")) {
                    client.setAuthToken("tok-b", "user-b");
                }
            },
            { shardKey: "c1" },
        );

        client
            .mutation(
                fnRef("messages.send"),
                { channelId: "c1", text: "A: draft" },
                {
                    optimisticUpdate: (store) => {
                        store.setQuery(fnRef("messages.list"), { channelId: "c1" }, ["A: private", "A: draft"]);
                        store.setQuery(fnRef("messages.count"), { channelId: "c1" }, 2);
                    },
                    shardKey: "c1",
                },
            )
            .catch(() => undefined);

        expect(socket?.readyState).toBe(3);
        expect(counts).toStrictEqual([1, undefined]);

        client.close();
    });

    it("keeps a write the incoming user starts while the outgoing user's queued writes are rejected", () => {
        expect.hasAssertions();

        const { WebSocket } = createSocketHarness({ emitCloseOnClose: true });
        const client = new LunoraClient({
            fetch: pendingMutationFetch(),
            heartbeatIntervalMs: 0,
            offlineQueue: { queueBeforeFirstConnect: true },
            persistence: false,
            url: "http://app.test",
            WebSocket,
        });

        client.setAuthToken("tok-a", "user-a");

        const seen: unknown[] = [];

        client.subscribe(fnRef("messages.list"), { channelId: "c1" }, (value) => seen.push(value), { shardKey: "c1" });

        // The socket never opens, so A's write is queued rather than sent.
        client
            .mutation(
                fnRef("messages.send"),
                { channelId: "c1", text: "A: draft" },
                {
                    optimisticUpdate: (store) => {
                        store.setQuery(fnRef("messages.list"), { channelId: "c1" }, ["A: draft"]);
                    },
                    shardKey: "c1",
                },
            )
            .catch(() => undefined);

        let startedB = false;

        // Rejecting A's queued write rolls its prediction back; B writes from that notification.
        client.subscribe(
            fnRef("messages.list"),
            { channelId: "c1" },
            (value) => {
                if (value === undefined && !startedB) {
                    startedB = true;
                    client
                        .mutation(
                            fnRef("messages.send"),
                            { channelId: "c1", text: "B: draft" },
                            {
                                optimisticUpdate: (store) => {
                                    store.setQuery(fnRef("messages.list"), { channelId: "c1" }, ["B: draft"]);
                                },
                                shardKey: "c1",
                            },
                        )
                        .catch(() => undefined);
                }
            },
            { shardKey: "c1" },
        );

        expect(seen).toStrictEqual([["A: draft"]]);

        client.setAuthToken("tok-b", "user-b");

        expect(seen.at(-1)).toStrictEqual(["B: draft"]);

        client.close();
    });

    it("does not hand the outgoing user's prediction to a callback after an earlier one switched users", () => {
        expect.hasAssertions();

        const { client } = signedInWithRow();
        const later: unknown[] = [];

        client.subscribe(
            fnRef("messages.list"),
            { channelId: "c1" },
            (value) => {
                if (Array.isArray(value) && value.includes("A: draft")) {
                    client.setAuthToken("tok-b", "user-b");
                }
            },
            { shardKey: "c1" },
        );
        client.subscribe(fnRef("messages.list"), { channelId: "c1" }, (value) => later.push(value), { shardKey: "c1" });

        client
            .mutation(
                fnRef("messages.send"),
                { channelId: "c1", text: "A: draft" },
                {
                    optimisticUpdate: (store) => {
                        store.setQuery(fnRef("messages.list"), { channelId: "c1" }, ["A: private", "A: draft"]);
                    },
                    shardKey: "c1",
                },
            )
            .catch(() => undefined);

        expect(later.at(-1)).toBeUndefined();

        client.close();
    });
});
