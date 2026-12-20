import { stableWireKey } from "@lunora/wire";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import { createInMemoryQueryCache, queryCacheKey } from "../src/query-cache";
import { SubscriptionRegistry } from "../src/subscription";
import type { QueryCacheAdapter, QueryProvenance } from "../src/types";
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

/** A follower whose leader is this test, speaking over the tab channel; signed in unless `anonymous`. */
const followerTab = (
    options: { anonymous?: boolean; claims?: string; queryCache?: QueryCacheAdapter } = {},
): { client: LunoraClient; key: string; leader: BroadcastChannel } => {
    const { WebSocket } = createSocketHarness();
    const client = new LunoraClient({
        crossTabSync: true,
        fetch: vi.fn<typeof fetch>(async () => jsonResponse(options.claims === undefined ? {} : { claims: options.claims })),
        heartbeatIntervalMs: 0,
        hydrateOnStart: options.queryCache !== undefined,
        keepWarmMs: WINDOW_MS,
        persistence: false,
        queryCache: options.queryCache ?? false,
        url: URL,
        WebSocket,
    });

    closers.push(() => {
        client.close();
    });

    if (options.anonymous !== true) {
        client.setAuthToken("tok-1", "user-a");
    }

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

    it("leaves no durable seed behind for a consumer that arrives after the leader retired the claims", async () => {
        expect.hasAssertions();

        const queryCache = createInMemoryQueryCache();

        // What an earlier session read under the claims the leader is about to retire.
        await queryCache.put(queryCacheKey(LIST.__lunoraRef, stableWireKey({})), {
            claims: "c1",
            identity: "subj:user-a",
            serverCursor: 4,
            serverEpoch: "e1",
            ts: Date.now(),
            value: ["old-claims-row"],
        });

        const { client, leader } = followerTab({ claims: "c1", queryCache });

        await client.whenReady();

        // A frame of another query, read under the same claims, makes the follower look up its own.
        client.subscribe(fnRef("other.list"), {}, () => undefined);
        leader.postMessage({
            claims: "c1",
            cursor: 1,
            data: [],
            identity: "subj:user-a",
            key: SubscriptionRegistry.key("other.list", {}),
            tabId: "leader-tab",
            type: "subscription-data",
        });
        await vi.waitFor(() => {
            expect(client.peekQueryProvenance(LIST.__lunoraRef, {}).status).toBe("cached");
        });

        const first = attach(client);

        // The follower holds the claims the seed was read under, so it is shown.
        await vi.waitFor(() => {
            expect(first.values).toStrictEqual([["old-claims-row"]]);
        });

        // Warm: the seed stays with the subscription for the window.
        first.stop();

        // The leader retires the claims. It names the key too, though a query it held only warm gets no blank.
        leader.postMessage({ identity: "subj:user-a", tabId: "leader-tab", type: "claims-retired" });
        leader.postMessage({
            blank: true,
            data: undefined,
            identity: "subj:user-a",
            key: SubscriptionRegistry.key("todos.list", {}),
            tabId: "leader-tab",
            type: "subscription-data",
        });

        await vi.waitFor(() => {
            expect(client.peekQueryProvenance(LIST.__lunoraRef, {})).toStrictEqual({ status: "loading" });
        });

        const second = attach(client);

        expect(second.values.flat()).not.toContain("old-claims-row");
        expect(second.provenance()).toStrictEqual({ status: "loading" });
    });

    it("withdraws the value a live follower subscription holds when the leader retires the claims", async () => {
        expect.hasAssertions();

        const { client, key, leader } = followerTab();
        const watcher = attach(client);

        leader.postMessage({ cursor: 1, data: ["old-claims-row"], identity: "subj:user-a", key, tabId: "leader-tab", type: "subscription-data" });
        await vi.waitFor(() => {
            expect(client.peekActiveQuerySnapshot(LIST.__lunoraRef, {}).answered).toBe(true);
        });

        // No blank for this key: the leader stopped holding it. Only the notice arrives.
        leader.postMessage({ identity: "subj:user-a", tabId: "leader-tab", type: "claims-retired" });

        await vi.waitFor(() => {
            expect(client.peekActiveQuerySnapshot(LIST.__lunoraRef, {})).toMatchObject({ value: undefined });
        });

        expect(watcher.provenance()).toStrictEqual({ status: "loading" });
    });
});
