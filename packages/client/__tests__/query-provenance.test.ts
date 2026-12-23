import { stableWireKey } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LunoraClient } from "../src/lunora-client";
import { notifyProvenance, refoldSubscription, withDeferredNotifications } from "../src/optimistic-layers";
import { createInMemoryQueryCache, queryCacheKey } from "../src/query-cache";
import { attachProvenance, provenanceOf } from "../src/query-provenance";
import type { SubscriptionCallback, SubscriptionState } from "../src/subscription";
import { commitDataFrame } from "../src/subscription-frames";
import type { QueryCacheAdapter, QueryProvenance } from "../src/types";
import type { ProvenanceFixture } from "./lib/provenance-fixture";
import { createProvenanceFixture, QUERY, SAVED_AT, SAVED_ROWS } from "./lib/provenance-fixture";

/**
 * Where a live query's value came from: `loading` (nothing held), `cached` (a value the durable
 * read cache restored that no server frame has confirmed) and `complete` (a server frame answered).
 */

let fixture: ProvenanceFixture;

const makeClient = (queryCache?: QueryCacheAdapter): LunoraClient => fixture.makeClient(queryCache);
const savedCache = async (value?: unknown): Promise<QueryCacheAdapter> => fixture.savedCache(value);
const subscribeIdOf = (): unknown => fixture.subscribeId();

/** Subscribes with both channels recording into one ordered log. */
const watch = (client: LunoraClient): { log: (QueryProvenance | { value: unknown })[]; provenance: () => QueryProvenance | undefined; stop: () => void } => {
    const log: (QueryProvenance | { value: unknown })[] = [];
    let latest: QueryProvenance | undefined;

    const stop = client.subscribe(
        QUERY,
        {},
        (value) => {
            log.push({ value });
        },
        {
            onProvenance: (provenance) => {
                latest = provenance;
                log.push(provenance);
            },
        },
    );

    return { log, provenance: () => latest, stop };
};

describe("live query provenance", () => {
    beforeEach(() => {
        fixture = createProvenanceFixture();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("is loading with nothing held, then complete once a server frame answers", () => {
        expect.hasAssertions();

        const client = makeClient();
        const { log } = watch(client);

        expect(log).toStrictEqual([{ status: "loading" }]);

        const socket = fixture.socket();

        socket?.open();
        socket?.receive({ cursor: 1, data: ["fresh"], id: subscribeIdOf(), type: "data" });

        // The value lands before the status that says it is the server's.
        expect(log).toStrictEqual([{ status: "loading" }, { value: ["fresh"] }, { status: "complete" }]);

        client.close();
    });

    it("is cached, with the entry's timestamp, for a value the read cache restored, then complete after a frame", async () => {
        expect.hasAssertions();

        const client = makeClient(await savedCache());

        await client.whenReady();

        const { log, provenance } = watch(client);

        expect(log).toStrictEqual([{ value: SAVED_ROWS }, { cachedAt: SAVED_AT, status: "cached" }]);

        const socket = fixture.socket();

        socket?.open();
        socket?.receive({ cursor: 5, data: [{ _id: "t1", text: "server row" }], id: subscribeIdOf(), type: "data" });

        expect(provenance()).toStrictEqual({ status: "complete" });

        client.close();
    });

    it("seeds a subscription opened before the read cache finished loading", async () => {
        expect.hasAssertions();

        const client = makeClient(await savedCache());
        const { provenance } = watch(client);

        expect(provenance()).toStrictEqual({ status: "loading" });

        await client.whenReady();

        expect(provenance()).toStrictEqual({ cachedAt: SAVED_AT, status: "cached" });

        client.close();
    });

    it("completes on a resume, which proves the cached value current without sending it", async () => {
        expect.hasAssertions();

        const client = makeClient(await savedCache());

        await client.whenReady();

        const { log } = watch(client);
        const socket = fixture.socket();

        socket?.open();
        socket?.receive({ cursor: 4, epoch: "e1", id: subscribeIdOf(), type: "resume" });

        // No second value: the resume changed nothing the screen shows, only where it came from.
        expect(log).toStrictEqual([{ value: SAVED_ROWS }, { cachedAt: SAVED_AT, status: "cached" }, { status: "complete" }]);

        client.close();
    });

    it("completes on a frame equal to the cached value, which fires no value callback", async () => {
        expect.hasAssertions();

        const client = makeClient(await savedCache(5));

        await client.whenReady();

        const { log } = watch(client);
        const socket = fixture.socket();

        socket?.open();
        socket?.receive({ cursor: 5, data: 5, id: subscribeIdOf(), type: "data" });

        expect(log).toStrictEqual([{ value: 5 }, { cachedAt: SAVED_AT, status: "cached" }, { status: "complete" }]);

        client.close();
    });

    it("completes on a snapshot of rows equal to the cached rows, keeping the cached value and firing no value callback", async () => {
        expect.hasAssertions();

        const rows = [
            { _id: "a", tags: ["x"], text: "first" },
            { _id: "b", tags: ["y"], text: "second" },
        ];
        const client = makeClient(await savedCache(rows));

        await client.whenReady();

        const { log } = watch(client);
        const socket = fixture.socket();

        socket?.open();
        socket?.receive({ cursor: 5, data: structuredClone(rows), id: subscribeIdOf(), type: "data" });

        expect(log).toStrictEqual([{ value: rows }, { cachedAt: SAVED_AT, status: "cached" }, { status: "complete" }]);

        // A subscriber joining now is handed the value the cache seeded, not a decoded copy of it.
        const late: unknown[] = [];

        client.subscribe(QUERY, {}, (value) => {
            late.push(value);
        });

        expect(late).toHaveLength(1);
        expect(late[0]).toBe((log[0] as { value: unknown }).value);

        client.close();
    });

    it("stays cached on a bare ack, which carries no value", async () => {
        expect.hasAssertions();

        const client = makeClient(await savedCache());

        await client.whenReady();

        const { provenance } = watch(client);
        const socket = fixture.socket();

        socket?.open();
        socket?.receive({ id: subscribeIdOf(), type: "ack" });

        expect(provenance()).toStrictEqual({ cachedAt: SAVED_AT, status: "cached" });

        client.close();
    });

    it("tells a subscriber that joins late where the value it is handed came from", async () => {
        expect.hasAssertions();

        const client = makeClient();

        watch(client);

        const socket = fixture.socket();

        socket?.open();
        socket?.receive({ cursor: 1, data: ["fresh"], id: subscribeIdOf(), type: "data" });

        const late = watch(client);

        expect(late.log).toStrictEqual([{ value: ["fresh"] }, { status: "complete" }]);

        client.close();
    });

    it("stays complete across a plain reconnect", async () => {
        expect.hasAssertions();

        const client = makeClient();
        const { log, provenance } = watch(client);
        const first = fixture.socket();

        first?.open();
        first?.receive({ cursor: 1, data: ["fresh"], id: subscribeIdOf(), type: "data" });
        first?.triggerClose({ code: 1006 });

        await vi.advanceTimersByTimeAsync(120_000);

        const second = fixture.socket();

        expect(second).not.toBe(first);

        second?.open();

        // The value in hand is still the one the server confirmed; liveness is `connectionStatus`'s to report.
        expect(provenance()).toStrictEqual({ status: "complete" });
        // Said once each: the reconnect did not announce the same answer again.
        expect(log.filter((entry) => "status" in entry)).toStrictEqual([{ status: "loading" }, { status: "complete" }]);

        client.close();
    });

    it("returns to loading when the value is dropped for another identity", async () => {
        expect.hasAssertions();

        const queryCache = createInMemoryQueryCache();

        await queryCache.put(queryCacheKey("todos.list", stableWireKey({})), {
            identity: "subj:user-1",
            serverCursor: 4,
            ts: SAVED_AT,
            value: SAVED_ROWS,
        });

        const client = makeClient(queryCache);

        await client.whenReady();
        client.setAuthToken("tok-abc", "user-1");

        const { provenance } = watch(client);

        expect(provenance()).toStrictEqual({ cachedAt: SAVED_AT, status: "cached" });

        client.setAuthToken("tok-second-account", "tok-second-account");

        expect(provenance()).toStrictEqual({ status: "loading" });

        client.close();
    });

    it("peeks the provenance of a query nobody has subscribed to", async () => {
        expect.hasAssertions();

        const client = makeClient(await savedCache());

        expect(client.peekQueryProvenance("todos.list", {})).toStrictEqual({ status: "loading" });

        await client.whenReady();

        expect(client.peekQueryProvenance("todos.list", {})).toStrictEqual({ cachedAt: SAVED_AT, status: "cached" });
        expect(client.peekQueryProvenance("todos.other", {})).toStrictEqual({ status: "loading" });

        const { stop } = watch(client);
        const socket = fixture.socket();

        socket?.open();
        socket?.receive({ cursor: 5, data: ["fresh"], id: subscribeIdOf(), type: "data" });

        expect(client.peekQueryProvenance("todos.list", {})).toStrictEqual({ status: "complete" });

        stop();
        client.close();
    });
});

/** A subscription state with every field set, as the frame handlers see one. */
const stateOf = (overrides: Partial<SubscriptionState> = {}): SubscriptionState => {
    return {
        ack: "idle",
        args: {},
        argsKey: "{}",
        callbacks: new Set<SubscriptionCallback>(),
        answerCallbacks: new Set(),
        checkpointCallbacks: new Set(),
        errorCallbacks: new Set(),
        fn: { __lunoraRef: "todos:list" },
        id: "s1",
        lastValue: undefined,
        optimisticLayers: [],
        provenanceCallbacks: new Map(),
        serverBase: undefined,
        valueReceived: false,
        wireArgs: {},
        ...overrides,
    };
};

describe("provenance on the paths a socket frame does not take", () => {
    it("completes once a frame is committed and the value refolded, whatever delivered it", () => {
        expect.hasAssertions();

        const seen: QueryProvenance[] = [];
        const state = stateOf({ cachedAt: SAVED_AT, serverBase: SAVED_ROWS, lastValue: SAVED_ROWS });

        state.provenanceCallbacks.set((provenance) => {
            seen.push(provenance);
        }, undefined);

        refoldSubscription(state, SAVED_ROWS);
        commitDataFrame(state, ["relayed"], {});
        refoldSubscription(state, ["relayed"]);

        expect(seen.map((entry) => entry.status)).toStrictEqual(["cached", "complete"]);
    });

    it("holds the status back with the value notifications of a batch, so it never beats the value it describes", () => {
        expect.hasAssertions();

        const order: string[] = [];
        const state = stateOf({ cachedAt: SAVED_AT, lastValue: SAVED_ROWS, serverBase: SAVED_ROWS });

        state.callbacks.add(() => {
            order.push("value");
        });
        state.provenanceCallbacks.set((provenance) => {
            order.push(provenance.status);
        }, undefined);
        refoldSubscription(state, SAVED_ROWS);
        order.length = 0;

        withDeferredNotifications(() => {
            commitDataFrame(state, ["fresh"], {});
            refoldSubscription(state, ["fresh"]);

            expect(order).toStrictEqual([]);
        });

        expect(order).toStrictEqual(["value", "complete"]);
    });

    it("reads a committed server result that is itself undefined as complete, not as nothing held", () => {
        expect.hasAssertions();

        const seen: QueryProvenance[] = [];
        const state = stateOf();

        state.provenanceCallbacks.set((provenance) => {
            seen.push(provenance);
        }, undefined);

        commitDataFrame(state, undefined, {});
        refoldSubscription(state, undefined);

        expect(seen).toStrictEqual([{ status: "complete" }]);
    });

    it("reuses one object while the answer is unchanged, so a consumer can compare by identity", () => {
        expect.hasAssertions();

        const seen: QueryProvenance[] = [];
        const state = stateOf({ cachedAt: SAVED_AT, serverBase: SAVED_ROWS, lastValue: SAVED_ROWS });

        state.provenanceCallbacks.set((provenance) => {
            seen.push(provenance);
        }, undefined);

        // A refold that moves nothing, as an optimistic layer applied to or rolled back from a cached value does.
        refoldSubscription(state, SAVED_ROWS);
        refoldSubscription(state, SAVED_ROWS);

        expect(seen).toHaveLength(1);
        expect(provenanceOf(state)).toBe(seen[0]);
    });

    it("tells the listeners already there about a change a late joiner raced past", () => {
        expect.hasAssertions();

        const first: string[] = [];
        const joiner: string[] = [];
        const state = stateOf();

        attachProvenance(state, (provenance) => {
            first.push(provenance.status);
        });

        // A frame committed, its status not yet emitted, when another subscriber attaches (from a value callback).
        commitDataFrame(state, ["fresh"], {});
        attachProvenance(state, (provenance) => {
            joiner.push(provenance.status);
        });
        notifyProvenance(state);

        expect(first).toStrictEqual(["loading", "complete"]);
        expect(joiner).toStrictEqual(["complete"]);
    });

    it("tells a listener that joins from a value callback during the transition once, and the ones already there still hear it", () => {
        expect.hasAssertions();

        const first: string[] = [];
        const joiner: string[] = [];
        const state = stateOf({ cachedAt: SAVED_AT, lastValue: SAVED_ROWS, serverBase: SAVED_ROWS });

        attachProvenance(state, (provenance) => {
            first.push(provenance.status);
        });
        state.callbacks.add(() => {
            attachProvenance(state, (provenance) => {
                joiner.push(provenance.status);
            });
        });

        commitDataFrame(state, ["fresh"], {});
        refoldSubscription(state, ["fresh"]);

        expect(first).toStrictEqual(["cached", "complete"]);
        expect(joiner).toStrictEqual(["complete"]);
    });

    it("tells a listener that joins while a late cache seed lands once, though the seed's status is a new object", () => {
        expect.hasAssertions();

        const first: string[] = [];
        const joiner: string[] = [];
        const state = stateOf();

        attachProvenance(state, (provenance) => {
            first.push(provenance.status);
        });
        state.callbacks.add(() => {
            attachProvenance(state, (provenance) => {
                joiner.push(provenance.status);
            });
        });

        // The read cache answers after the subscription opened, so nothing held becomes a saved copy.
        Object.assign(state, { cachedAt: SAVED_AT, serverBase: SAVED_ROWS });
        refoldSubscription(state, SAVED_ROWS);

        expect(first).toStrictEqual(["loading", "cached"]);
        expect(joiner).toStrictEqual(["cached"]);
    });

    it("tells a listener that subscribes again from inside a notification once, not again from the same fan-out", () => {
        expect.hasAssertions();

        const nested: string[] = [];
        const state = stateOf();
        let joined = false;

        attachProvenance(state, (provenance) => {
            if (provenance.status === "complete" && !joined) {
                joined = true;
                attachProvenance(state, (inner) => {
                    nested.push(inner.status);
                });
            }
        });

        commitDataFrame(state, ["fresh"], {});
        notifyProvenance(state);

        expect(nested).toStrictEqual(["complete"]);
    });
});
