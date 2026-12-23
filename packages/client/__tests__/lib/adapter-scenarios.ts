import { LunoraError } from "@lunora/errors";
import { expect, vi } from "vitest";

import type { Preloaded } from "../../src/types";
import { createProvenanceFixture, QUERY, SAVED_AT } from "./provenance-fixture";

/**
 * Behavioural parity across the six framework adapters (react, vue, solid,
 * svelte, angular, react-native). `adapter-export-parity.test.ts` proves every
 * adapter EXPORTS the same features; this proves they BEHAVE the same. Each
 * scenario drives one shared fake client through a thin per-adapter
 * {@link AdapterDriver} (in that adapter's `__tests__/parity.test.ts`) and
 * asserts only what a consumer can observe — so a guard or error shape that
 * exists in one adapter but not another is a red test, not an audit finding.
 *
 * Every adapter runs every scenario: none of the features driven here has
 * a `{ gap }` entry in the export-parity manifest. Add a scenario when a drift
 * escapes it; add a driver method only for a feature all six ship.
 *
 * Test-only and imported by relative path, so no adapter gains a runtime edge
 * on `@lunora/client`'s test tree.
 */

/** Structural stand-in for a `FunctionReference`. */
interface FakeRef {
    readonly __lunoraRef: string;
}

/** The raw, wire-shaped error a subscription reports (`SubscriptionError`). */
interface WireError {
    code?: string;
    message: string;
}

interface SubscribeCall {
    args: unknown;
    options: { keepWarmMs?: number; onError?: (error: WireError) => void; shardKey?: string } | undefined;
    ref: string;
    unsubscribed: boolean;
}

type MutationMock = ReturnType<typeof vi.fn<(ref: FakeRef, args: unknown, options?: unknown) => Promise<unknown>>>;

interface ParityClient {
    /** The fake, typed loosely — each driver casts it to `LunoraClient`. */
    client: unknown;
    /** Fire `onError` on every live subscription of `ref`. */
    emitError: (ref: string, error: WireError) => void;
    /** Pretend the client already holds `value` as the `lastValue` of the subscription `ref` + `args` (+ `shardKey`) names. */
    hold: (ref: string, value: unknown, args: Record<string, unknown>, shardKey?: string) => void;
    mutation: MutationMock;
    /** The `args` of the next `mutation` call on `ref`: a milestone to await. */
    nextMutation: (ref: string) => Promise<unknown>;
    /** Report a new status for one shard to its `onShardConnectionStatus` listeners; the aggregate stays `"connected"`. */
    setShardStatus: (shardKey: string | undefined, status: string) => void;
    subscribeCalls: SubscribeCall[];
}

/** A mounted primitive: read its current value, then tear it down the way the framework would. */
interface Mounted<T> {
    current: () => T;
    dispose: () => void;
}

/** The four features every adapter ships, behind one shape. Each driver mounts with its own framework's renderer. */
interface AdapterDriver {
    /** Run `fn` inside the framework's update batch (React's `act`); a plain call elsewhere. */
    act: (fn: () => Promise<void> | void) => Promise<void>;
    mutation: (client: unknown, ref: FakeRef) => Mounted<(args: Record<string, unknown>) => Promise<unknown>>;

    /** Mounts the adapter's `hydratePreloaded`. */
    preloaded: (client: unknown, preloaded: Preloaded, options: { onAnswered: (result: { ok: boolean }) => void }) => Mounted<unknown>;

    /**
     * Mounts presence on {@link PRESENCE}'s room, as {@link PRESENCE}'s session unless `sessionId` names another;
     * must throw synchronously when the adapter rejects `intervalMs`.
     */
    presence: (client: unknown, options: { intervalMs: number; leave?: FakeRef; sessionId?: string }) => Mounted<unknown>;

    /** Mounts the adapter's provenance primitive; the client here is a real one (see {@link createProvenanceFixture}), not the fake. */
    provenance: (client: unknown, ref: FakeRef, args: Record<string, unknown> | "skip") => Mounted<unknown>;
    query: (
        client: unknown,
        ref: FakeRef,
        args: Record<string, unknown>,
        options?: { keepWarmMs?: number; onAnswered?: (result: { ok: boolean }) => void; shardKey?: string },
    ) => Mounted<unknown>;
    subscription: (
        client: unknown,
        ref: FakeRef,
        args: Record<string, unknown>,
        options: { onAnswered?: (result: { ok: boolean }) => void; onError: (error: unknown) => void },
    ) => Mounted<unknown>;
}

const PRESENCE = {
    heartbeat: { __lunoraRef: "presence:heartbeat" } as FakeRef,
    leave: { __lunoraRef: "presence:leave" } as FakeRef,
    listPresent: { __lunoraRef: "presence:listPresent" } as FakeRef,
    roomId: "room-1",
    sessionId: "sess-fixed",
} as const;

const LIST: FakeRef = { __lunoraRef: "messages:list" };
const SEND: FakeRef = { __lunoraRef: "messages:send" };

/**
 * One fake `LunoraClient` for every adapter: the union of the surface their
 * providers and primitives touch. `subscribe` replays a held `lastValue`
 * synchronously, exactly as the real client does on attach.
 */
const createParityClient = (): ParityClient => {
    // Keyed like the real registry (path, args, shard): a value held for one channel or shard must not replay for another.
    const keyOf = (path: string, args: unknown, shardKey?: string): string => {
        const sorted = Object.fromEntries(Object.entries((args ?? {}) as Record<string, unknown>).toSorted(([a], [b]) => a.localeCompare(b)));

        return `${path}::${JSON.stringify(sorted)}::${shardKey ?? ""}`;
    };
    const held = new Map<string, unknown>();
    const subscribeCalls: SubscribeCall[] = [];
    const mutationWaiters: { ref: string; resolve: (args: unknown) => void }[] = [];
    const mutation: MutationMock = vi.fn<(ref: FakeRef, args: unknown, options?: unknown) => Promise<unknown>>(async (ref, args) => {
        for (const waiter of mutationWaiters.filter((entry) => entry.ref === ref.__lunoraRef)) {
            mutationWaiters.splice(mutationWaiters.indexOf(waiter), 1);
            waiter.resolve(args);
        }

        return undefined;
    });
    const shardStatusListeners = new Set<{ listener: (status: string) => void; shard: string }>();
    const shardStatuses = new Map<string, string>();

    const subscribe = (ref: FakeRef, args: unknown, callback: (value: unknown) => void, options?: SubscribeCall["options"]): (() => void) => {
        const call: SubscribeCall = { args, options, ref: ref.__lunoraRef, unsubscribed: false };

        subscribeCalls.push(call);

        const key = keyOf(call.ref, args, options?.shardKey);

        if (held.has(key)) {
            callback(held.get(key));
        }

        return () => {
            call.unsubscribed = true;
        };
    };

    const client = {
        acquireConnectionContext: () => () => undefined,
        action: async () => undefined,
        canQueueOffline: () => true,
        close: () => undefined,
        connectionStatus: () => "idle",
        currentIdentity: () => null,
        expectIdentityResolution: () => undefined,
        getAuthToken: () => null,
        getCurrentUser: async () => null,
        // No socket: a query with no held value takes the HTTP path, which this fake never settles.
        getWebSocketImpl: () => undefined,
        identityEpoch: () => 0,
        isReady: true,
        mutation,
        onAuthTokenChange: () => () => undefined,
        // Another shard's socket stays open throughout, so the aggregate never moves.
        onConnectionStatus: (listener: (next: string) => void) => {
            listener("connected");

            return () => undefined;
        },
        onIdentityChange: () => () => undefined,
        // Like the real client: the listener hears the shard's current status at once, then every change.
        onShardConnectionStatus: (shardKey: string | undefined, listener: (next: string) => void) => {
            const entry = { listener, shard: shardKey ?? "" };

            shardStatusListeners.add(entry);
            listener(shardStatuses.get(entry.shard) ?? "connected");

            return () => {
                shardStatusListeners.delete(entry);
            };
        },
        // A held value stands for an already-open subscription's `lastValue`.
        peekActiveQuerySnapshot: (functionPath: string, args?: unknown, shardKey?: string) => {
            const key = keyOf(functionPath, args, shardKey);

            return { answered: held.has(key), present: held.has(key), value: held.get(key) };
        },
        peekHydratedQuery: () => undefined,
        peekHydratedQueryByKey: () => undefined,
        query: async () =>
            new Promise<never>(() => {
                // Never settles: the scenarios exercise the live subscription, not the HTTP snapshot.
            }),
        setAuthToken: () => undefined,
        setConnectionContext: () => undefined,
        subscribe,
        whenReady: async () => undefined,
    };

    return {
        client,
        emitError: (ref, error) => {
            for (const call of subscribeCalls) {
                if (call.ref === ref && !call.unsubscribed) {
                    call.options?.onError?.(error);
                }
            }
        },
        hold: (ref, value, args, shardKey) => {
            held.set(keyOf(ref, args, shardKey), value);
        },
        mutation,
        nextMutation: async (ref) =>
            new Promise((resolve) => {
                mutationWaiters.push({ ref, resolve });
            }),
        setShardStatus: (shardKey, next) => {
            const shard = shardKey ?? "";

            shardStatuses.set(shard, next);

            for (const entry of shardStatusListeners) {
                if (entry.shard === shard) {
                    entry.listener(next);
                }
            }
        },
        subscribeCalls,
    };
};

interface Scenario {
    name: string;
    run: (driver: AdapterDriver) => Promise<void>;
}

// Each scenario is a named const so its `expect`s read as a helper's, run from the adapter's `it`.

// Svelte once handed `onError` a normalised `LunoraError`; every other adapter forwards the raw wire error.
const subscriptionOnErrorGetsRawWireError = async (driver: AdapterDriver): Promise<void> => {
    const fake = createParityClient();
    const onError = vi.fn<(error: unknown) => void>();
    const mounted = driver.subscription(fake.client, LIST, { channel: "c1" }, { onError });

    await driver.act(() => {
        fake.emitError(LIST.__lunoraRef, { code: "FORBIDDEN", message: "denied" });
    });

    expect(onError).toHaveBeenCalledTimes(1);
    // Strict: a plain `{ code, message }`, not an Error subclass that merely carries `.code`.
    expect(onError.mock.calls[0]?.[0]).toStrictEqual({ code: "FORBIDDEN", message: "denied" });

    mounted.dispose();
};

// `intervalMs` was once validated in Angular only.
const presenceRejectsBadInterval = async (driver: AdapterDriver): Promise<void> => {
    const fake = createParityClient();

    expect(() => driver.presence(fake.client, { intervalMs: 0 })).toThrow(RangeError);
    expect(() => driver.presence(fake.client, { intervalMs: Number.NaN })).toThrow(RangeError);
};

const queryReplaysHeldValueSynchronously = async (driver: AdapterDriver): Promise<void> => {
    const fake = createParityClient();

    fake.hold(LIST.__lunoraRef, ["held"], { channel: "c1" });

    const mounted = driver.query(fake.client, LIST, { channel: "c1" });

    // No await between mount and read: the replayed value must already be there.
    expect(mounted.current()).toStrictEqual(["held"]);

    mounted.dispose();
};

const disposeStopsPresence = async (driver: AdapterDriver): Promise<void> => {
    vi.useFakeTimers();

    let mounted: ReturnType<AdapterDriver["presence"]> | undefined;

    try {
        const fake = createParityClient();

        mounted = driver.presence(fake.client, { intervalMs: 1000 });

        vi.advanceTimersByTime(1000);

        // Mount heartbeat plus one tick: the interval is live before dispose.
        expect(fake.mutation).toHaveBeenCalledTimes(2);
        expect(fake.subscribeCalls.map((call) => call.ref)).toContain(PRESENCE.listPresent.__lunoraRef);

        mounted.dispose();
        mounted = undefined;

        const subscribesAtDispose = fake.subscribeCalls.length;

        vi.advanceTimersByTime(10_000);

        expect(fake.mutation).toHaveBeenCalledTimes(2);
        expect(fake.subscribeCalls).toHaveLength(subscribesAtDispose);
        expect(fake.subscribeCalls.every((call) => call.unsubscribed)).toBe(true);
    } finally {
        // A failed assertion above must not leave the mount live for later tests.
        mounted?.dispose();
        vi.useRealTimers();
    }
};

const mutationRejectionKeepsCode = async (driver: AdapterDriver): Promise<void> => {
    const fake = createParityClient();
    const mounted = driver.mutation(fake.client, SEND);

    fake.mutation.mockRejectedValueOnce(new LunoraError("CONFLICT", "write conflict"));

    let rejection: unknown;

    await driver.act(async () => {
        rejection = await mounted
            .current()({ text: "hi" })
            .then(
                () => undefined,
                (error: unknown) => error,
            );
    });

    expect(rejection).toMatchObject({ code: "CONFLICT", message: "write conflict" });

    mounted.dispose();
};

const queryForwardsShardKey = async (driver: AdapterDriver): Promise<void> => {
    const fake = createParityClient();
    const mounted = driver.query(fake.client, LIST, { channel: "c1" }, { shardKey: "room:7" });

    expect(fake.subscribeCalls).toHaveLength(1);
    expect(fake.subscribeCalls[0]?.options?.shardKey).toBe("room:7");

    mounted.dispose();
};

const queryForwardsKeepWarmMs = async (driver: AdapterDriver): Promise<void> => {
    const fake = createParityClient();
    const mounted = driver.query(fake.client, LIST, { channel: "c1" }, { keepWarmMs: 4000 });

    expect(fake.subscribeCalls).toHaveLength(1);
    expect(fake.subscribeCalls[0]?.options?.keepWarmMs).toBe(4000);

    mounted.dispose();
};

// A real client over a mock socket, because the status is the client's own account of its frames: a fake
// that replayed one would only prove the adapter agrees with the fake.
const provenanceStartsLoadingAndCompletesOnAnAnswer = async (driver: AdapterDriver): Promise<void> => {
    const fixture = createProvenanceFixture();
    const client = fixture.makeClient();
    const mounted = driver.provenance(client, QUERY, {});

    expect(mounted.current()).toStrictEqual({ status: "loading" });

    fixture.open();

    await driver.act(() => {
        fixture.answer(["server"]);
    });

    expect(mounted.current()).toStrictEqual({ status: "complete" });

    mounted.dispose();
    client.close();
};

const provenanceIsCachedFromTheReadCacheUntilAnAnswer = async (driver: AdapterDriver): Promise<void> => {
    const fixture = createProvenanceFixture();
    const client = fixture.makeClient(await fixture.savedCache());

    await client.whenReady();

    const mounted = driver.provenance(client, QUERY, {});

    // No await between mount and read: the replayed answer must already be there, as a value's is.
    expect(mounted.current()).toStrictEqual({ cachedAt: SAVED_AT, status: "cached" });

    fixture.open();

    await driver.act(() => {
        fixture.answer(["server"]);
    });

    expect(mounted.current()).toStrictEqual({ status: "complete" });

    mounted.dispose();
    client.close();
};

// The status describes the value, not the link: a dropped socket reopening does not make a confirmed value a saved copy.
const provenanceStaysCompleteAcrossAReconnect = async (driver: AdapterDriver): Promise<void> => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    let mounted: ReturnType<AdapterDriver["provenance"]> | undefined;

    try {
        const fixture = createProvenanceFixture();
        const client = fixture.makeClient();

        mounted = driver.provenance(client, QUERY, {});
        fixture.open();

        await driver.act(() => {
            fixture.answer(["server"]);
        });

        fixture.socket()?.triggerClose({ code: 1006 });

        await vi.advanceTimersByTimeAsync(120_000);

        // A new socket, opened and awaiting its answer: still the value the server confirmed.
        expect(fixture.sockets.length).toBeGreaterThan(1);

        fixture.open();

        expect(mounted.current()).toStrictEqual({ status: "complete" });

        await driver.act(() => {
            fixture.socket()?.receive({ cursor: 5, id: fixture.subscribeId(), type: "resume" });
        });

        expect(mounted.current()).toStrictEqual({ status: "complete" });

        client.close();
    } finally {
        mounted?.dispose();
        vi.useRealTimers();
    }
};

// The provenance primitive asks for no window, so beside a reader that opted out of keeping the query warm the
// shared subscription must end with the last of them: a provenance that counted the client's own window would
// hold the query for it.
const provenanceAsksForNoKeepWarmWindow = async (driver: AdapterDriver): Promise<void> => {
    const fixture = createProvenanceFixture();
    const client = fixture.makeClient(undefined, { client: { keepWarmMs: 600_000 } });
    const reader = driver.query(client, QUERY, {}, { keepWarmMs: 0 });
    const provenance = driver.provenance(client, QUERY, {});

    fixture.open();

    reader.dispose();
    provenance.dispose();

    expect((fixture.socket()?.frames() ?? []).filter((frame) => frame.type === "unsubscribe")).toHaveLength(1);

    client.close();
};

const provenanceOfSkipHoldsNothing = async (driver: AdapterDriver): Promise<void> => {
    const fixture = createProvenanceFixture();
    const client = fixture.makeClient(await fixture.savedCache());

    await client.whenReady();

    const mounted = driver.provenance(client, QUERY, "skip");

    expect(mounted.current()).toStrictEqual({ status: "loading" });
    expect(fixture.sockets).toHaveLength(0);

    mounted.dispose();
    client.close();
};

// A `resume` changes no value, so `onAnswered` is the only way a consumer hears that the query was confirmed.
const answersReachOnAnswered = async (driver: AdapterDriver): Promise<void> => {
    const mounts: ((client: unknown, onAnswered: (result: { ok: boolean }) => void) => Mounted<unknown>)[] = [
        (client, onAnswered) => driver.query(client, QUERY, {}, { onAnswered }),
        (client, onAnswered) => driver.subscription(client, QUERY, {}, { onAnswered, onError: () => undefined }),
        (client, onAnswered) =>
            driver.preloaded(client, { __lunoraPreloaded: true, args: {}, functionPath: QUERY.__lunoraRef, value: ["seed"] }, { onAnswered }),
    ];

    for (const mountOne of mounts) {
        const fixture = createProvenanceFixture();
        const client = fixture.makeClient();
        const first: boolean[] = [];
        const joined: boolean[] = [];
        const mounted = mountOne(client, ({ ok }) => {
            first.push(ok);
        });

        // eslint-disable-next-line no-await-in-loop -- one adapter primitive after the other, each on its own client
        await driver.act(() => {
            fixture.open();
            fixture.answer(["server"]);
        });
        // eslint-disable-next-line no-await-in-loop -- as above
        await driver.act(() => {
            fixture.socket()?.receive({ cursor: 5, id: fixture.subscribeId(), type: "resume" });
        });

        expect(first).toStrictEqual([true, true]);

        const joiner = mountOne(client, ({ ok }) => {
            joined.push(ok);
        });

        expect(joined).toStrictEqual([true]);

        // The reader that opened the subscription leaves: the one that joined it still hears, and it alone.
        mounted.dispose();
        // eslint-disable-next-line no-await-in-loop -- as above
        await driver.act(() => {
            fixture.socket()?.receive({ cursor: 6, id: fixture.subscribeId(), type: "resume" });
        });

        expect(first).toStrictEqual([true, true]);
        expect(joined).toStrictEqual([true, true]);

        joiner.dispose();
        client.close();
    }
};

const mutationsOf = (fake: ParityClient, ref: FakeRef): unknown[] =>
    fake.mutation.mock.calls.filter(([called]) => called.__lunoraRef === ref.__lunoraRef).map(([, args]) => args);

// The server keeps one row per room and session, so a view torn down while another still shows the same
// session must not remove it; only the last one's teardown sends `leave`.
const presenceLeavesWithItsLastHolder = async (driver: AdapterDriver): Promise<void> => {
    const fake = createParityClient();
    const options = { intervalMs: 60_000, leave: PRESENCE.leave };
    const first = driver.presence(fake.client, options);
    const second = driver.presence(fake.client, options);

    first.dispose();

    const left = fake.nextMutation(PRESENCE.leave.__lunoraRef);

    second.dispose();

    await driver.act(async () => {
        await left;
    });

    expect(mutationsOf(fake, PRESENCE.leave)).toStrictEqual([{ roomId: PRESENCE.roomId, sessionId: PRESENCE.sessionId }]);
};

const presenceSessionsLeaveIndependently = async (driver: AdapterDriver): Promise<void> => {
    const fake = createParityClient();
    const mine = driver.presence(fake.client, { intervalMs: 60_000, leave: PRESENCE.leave, sessionId: "sess-a" });
    const theirs = driver.presence(fake.client, { intervalMs: 60_000, leave: PRESENCE.leave, sessionId: "sess-b" });
    const left = fake.nextMutation(PRESENCE.leave.__lunoraRef);

    mine.dispose();

    await driver.act(async () => {
        await left;
    });

    expect(mutationsOf(fake, PRESENCE.leave)).toStrictEqual([{ roomId: PRESENCE.roomId, sessionId: "sess-a" }]);

    theirs.dispose();
};

// Heartbeats are online-only, so one due while the socket reconnects is dropped, and the server's disconnect
// hook has removed the row: the session must not stay missing until the next interval tick.
const presenceRejoinsOnReconnect = async (driver: AdapterDriver): Promise<void> => {
    const fake = createParityClient();
    const mounted = driver.presence(fake.client, { intervalMs: 60_000 });
    const beats = (): number => mutationsOf(fake, PRESENCE.heartbeat).length;
    const atMount = beats();
    const rejoined = fake.nextMutation(PRESENCE.heartbeat.__lunoraRef);

    // Another shard's reconnect leaves this room's row in place.
    fake.setShardStatus("other-shard", "connecting");
    fake.setShardStatus("other-shard", "connected");

    expect(beats()).toBe(atMount);

    fake.setShardStatus(undefined, "connecting");

    expect(beats()).toBe(atMount);

    fake.setShardStatus(undefined, "connected");

    // Sent in the listener's own tick, so a missing rejoin fails here rather than by timing out below.
    expect(beats()).toBe(atMount + 1);

    await driver.act(async () => {
        await rejoined;
    });

    mounted.dispose();

    fake.setShardStatus(undefined, "connecting");
    fake.setShardStatus(undefined, "connected");

    expect(beats()).toBe(atMount + 1);
};

/** Run from each adapter's `parity.test.ts` as `it.each(scenarios)("$name", ({ run }) => run(driver))`. */
const scenarios: Scenario[] = [
    { name: "subscription onError receives the raw wire error, code intact", run: subscriptionOnErrorGetsRawWireError },
    { name: "presence rejects a non-positive or non-finite intervalMs with a RangeError", run: presenceRejectsBadInterval },
    { name: "query delivers the client's held lastValue synchronously on mount", run: queryReplaysHeldValueSynchronously },
    { name: "dispose stops the presence heartbeat and unsubscribes", run: disposeStopsPresence },
    { name: "a rejected mutation surfaces the same LunoraError code", run: mutationRejectionKeepsCode },
    { name: "query forwards shardKey to client.subscribe unchanged", run: queryForwardsShardKey },
    { name: "query forwards keepWarmMs to client.subscribe unchanged", run: queryForwardsKeepWarmMs },
    { name: "presence sends leave only when the last holder of a room and session is torn down", run: presenceLeavesWithItsLastHolder },
    { name: "presence holders of different sessions leave independently", run: presenceSessionsLeaveIndependently },
    { name: "provenance is loading, then complete once a server frame answers", run: provenanceStartsLoadingAndCompletesOnAnAnswer },
    { name: "provenance is cached from a seeded read cache, then complete after a frame", run: provenanceIsCachedFromTheReadCacheUntilAnAnswer },
    { name: "provenance asks for no keep-warm window, so a reader that opted out unsubscribes at once", run: provenanceAsksForNoKeepWarmWindow },
    { name: "provenance of a skipped query is loading and opens no socket", run: provenanceOfSkipHoldsNothing },
    { name: "provenance stays complete when the socket drops and reconnects", run: provenanceStaysCompleteAcrossAReconnect },
    { name: "presence heartbeats once when its shard's connection is open again, and not after dispose", run: presenceRejoinsOnReconnect },
    { name: "onAnswered hears a resume that changes no value, and a later reader hears the answer it joined", run: answersReachOnAnswered },
];

export type { AdapterDriver, FakeRef, Mounted, ParityClient, Scenario, WireError };
export { createParityClient, PRESENCE, scenarios };
