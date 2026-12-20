import { afterEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import { SubscriptionRegistry } from "../src/subscription";
import type { QueryProvenance } from "../src/types";
import { createSocketHarness, fnRef, jsonResponse } from "./lib/harness";

/**
 * A warm query on a follower tab. The leader owns the socket and relays what it reads; a claims change it
 * retires reaches the follower as a message, and a query the leader held only warm gets no per-key blank.
 * Real timers with a window nothing here outlasts: the assertions wait on the client's own state.
 */

const URL = "https://app.example";
const WINDOW_MS = 600_000;
const LIST = fnRef("todos.list");

const closers: (() => void)[] = [];

/** A signed-in follower whose leader is this test, speaking over the tab channel. */
const followerTab = (): { client: LunoraClient; key: string; leader: BroadcastChannel } => {
    const { WebSocket } = createSocketHarness();
    const client = new LunoraClient({
        crossTabSync: true,
        fetch: vi.fn<typeof fetch>(async () => jsonResponse({})),
        heartbeatIntervalMs: 0,
        keepWarmMs: WINDOW_MS,
        persistence: false,
        queryCache: false,
        url: URL,
        WebSocket,
    });

    closers.push(() => {
        client.close();
    });
    client.setAuthToken("tok-1", "user-a");

    const leader = new BroadcastChannel(`lunora-bridge::${URL}::${client.currentIdentity() ?? "anon"}`);

    closers.push(() => {
        leader.close();
    });

    return { client, key: SubscriptionRegistry.key("todos.list", {}), leader };
};

const attach = (client: LunoraClient): { provenance: () => QueryProvenance | undefined; stop: () => void; values: unknown[] } => {
    const values: unknown[] = [];
    let latest: QueryProvenance | undefined;
    const stop = client.subscribe(LIST, {}, (value) => values.push(value), {
        onProvenance: (provenance) => {
            latest = provenance;
        },
    });

    return { provenance: () => latest, stop, values };
};

describe("a follower tab's warm query across a claims change", () => {
    afterEach(() => {
        for (const close of closers.splice(0)) {
            close();
        }
    });

    it("does not hand a value read under the old claims to a consumer that arrives after the leader retired them", async () => {
        expect.hasAssertions();

        const { client, key, leader } = followerTab();
        const first = attach(client);

        leader.postMessage({ cursor: 1, data: [{ id: "old-claims-row" }], identity: "subj:user-a", key, tabId: "leader-tab", type: "subscription-data" });
        await vi.waitFor(() => {
            expect(first.provenance()).toStrictEqual({ status: "complete" });
        });

        // Warm: no consumer, the subscription and its value held for the window.
        first.stop();

        expect(client.debug().subscriptions).toHaveLength(1);

        // The leader held this query only warm, so it names no key: the retirement message is all a follower hears.
        leader.postMessage({ identity: "subj:user-a", tabId: "leader-tab", type: "claims-retired" });
        await vi.waitFor(() => {
            expect(client.debug().subscriptions).toHaveLength(0);
        });

        const second = attach(client);

        // A fresh subscription: nothing held, nothing confirmed, and the old rows are not replayed.
        expect(second.values.flat()).not.toContainEqual({ id: "old-claims-row" });
    });
});
