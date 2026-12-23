import { describe, expect, it, vi } from "vitest";

import type { ConnectionStatus } from "../src/connection-state";
import { provenanceOf } from "../src/query-provenance";
import type { ShapeSubscriptionState } from "../src/shape-state";
import type { SubscriptionCallback, SubscriptionState, SyncWatermark } from "../src/subscription";
import { owesValue, SubscriptionRegistry } from "../src/subscription";
import type { LeaderMirror, TabLeadershipHost } from "../src/tab-leadership";
import {
    onBecomeLeader,
    onFollowerClaimsRetired,
    onFollowerSubscriptionData,
    onFollowerSubscriptionError,
    onFollowerSubscriptionSettled,
    onLeaderClaimAnswered,
    onLeaderStatus,
    onStopBeingLeader,
} from "../src/tab-leadership";

/** A host whose every operation is a recorded fake, with a leader mirror the test can read. */
const fakeHost = (overrides: Partial<TabLeadershipHost> = {}, mirror: Partial<LeaderMirror> = {}) => {
    const leader: LeaderMirror = { shards: new Map(), status: undefined, wasEverConnected: false, ...mirror };
    const host: TabLeadershipHost = {
        ackAndAdvanceCursor: vi.fn<(state: SubscriptionState, cursor: number | undefined, epoch: string | undefined) => void>(),
        activeShapes: vi.fn<() => ShapeSubscriptionState[]>(() => []),
        activeSubscriptions: vi.fn<() => SubscriptionState[]>(() => []),
        awaitLeaderAnswers: vi.fn<() => void>(),
        broadcastStatus: vi.fn<(status: ConnectionStatus, identity: string | null) => void>(),
        claimsRetired: vi.fn<() => void>(),
        clientIdentifier: vi.fn<() => string>(() => "client-a"),
        closeConnections: vi.fn<() => void>(),
        computeStatus: vi.fn<() => ConnectionStatus>(() => "connected"),
        confirmed: vi.fn<(state: SubscriptionState) => boolean>(() => true),
        dropCacheSeed: vi.fn<(key: string) => void>(),
        emitConnectionStatus: vi.fn<() => void>(),
        ensureSocket: vi.fn<(shardKey: string | undefined) => void>(),
        flushOfflineQueues: vi.fn<() => void>(),
        identityFingerprint: vi.fn<() => string | null>(() => "subj:a"),
        isLeader: vi.fn<() => boolean>(() => false),
        leader,
        ownClaims: vi.fn<(key: string, retry: () => void) => null | string | undefined>(() => null),
        queueResubscribe: vi.fn<(state: SubscriptionState) => void>(),
        queuedShardKeys: vi.fn<() => Iterable<string | undefined>>(() => []),
        settleAwaitedAnswer: vi.fn<(state: SubscriptionState, readable: boolean) => void>(),
        subscription: vi.fn<(key: string) => SubscriptionState | undefined>(() => undefined),
        ...overrides,
    };

    return { host, leader };
};

const subscription = (id: string, shardKey: string | undefined): SubscriptionState => ({ id, shardKey }) as unknown as SubscriptionState;

/** A subscription in its just-opened state, with every field set so no cast is needed. */
const liveSubscription = (overrides: Partial<SubscriptionState> = {}): SubscriptionState => {
    return {
        ack: "idle",
        args: {},
        argsKey: "{}",
        callbacks: new Set<SubscriptionCallback>(),
        answerCallbacks: new Set(),
        checkpointCallbacks: new Set<(watermark: SyncWatermark) => void>(),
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

describe("onBecomeLeader", () => {
    it("reopens a socket and queues a resubscribe for every subscription, then broadcasts once", () => {
        expect.assertions(4);

        const a = subscription("a", undefined);
        const b = subscription("b", "tenant-b");
        const { host } = fakeHost({ activeSubscriptions: () => [a, b] });

        onBecomeLeader(host);

        expect(host.ensureSocket).toHaveBeenNthCalledWith(1, undefined);
        expect(host.queueResubscribe).toHaveBeenNthCalledWith(1, a);
        expect(host.queueResubscribe).toHaveBeenNthCalledWith(2, b);
        expect(host.broadcastStatus).toHaveBeenCalledTimes(1);
    });

    it("emits the status it now reports, even with nothing subscribed", () => {
        expect.assertions(2);

        const { host } = fakeHost();

        onBecomeLeader(host);

        expect(host.emitConnectionStatus).toHaveBeenCalledTimes(1);
        expect(host.broadcastStatus).toHaveBeenCalledTimes(1);
    });

    it("forgets the values the previous leader delivered", () => {
        expect.assertions(1);

        const state = liveSubscription({ valueReceived: true });
        const { host } = fakeHost({ activeSubscriptions: () => [state] });

        onBecomeLeader(host);

        expect(state.valueReceived).toBe(false);
    });

    it("forgets an ack a mirrored settled frame gave while this tab followed", () => {
        expect.assertions(1);

        const state = liveSubscription({ ack: "acked" });
        const { host } = fakeHost({ activeSubscriptions: () => [state] });

        onBecomeLeader(host);

        expect(state.ack).toBe("idle");
    });

    it("opens the socket of a shard with a queued write even when no subscription uses it", () => {
        expect.assertions(2);

        const { host } = fakeHost({ queuedShardKeys: () => ["tenant-q"] });

        onBecomeLeader(host);

        expect(host.ensureSocket).toHaveBeenCalledWith("tenant-q");
        expect(host.queueResubscribe).not.toHaveBeenCalled();
    });
});

describe("onBecomeLeader shapes", () => {
    it("treats a shape as unanswered until the new socket answers it", () => {
        expect.assertions(1);

        const shape = { answered: true } as unknown as ShapeSubscriptionState;
        const { host } = fakeHost({ activeShapes: () => [shape] });

        onBecomeLeader(host);

        expect(shape.answered).toBe(false);
    });

    it("reopens the socket of a shape's shard even when no query uses it", () => {
        expect.assertions(2);

        const shape = { answered: true, shardKey: "tenant-s" } as unknown as ShapeSubscriptionState;
        const { host } = fakeHost({ activeShapes: () => [shape] });

        onBecomeLeader(host);

        expect(host.ensureSocket).toHaveBeenCalledWith("tenant-s");
        expect(host.queueResubscribe).not.toHaveBeenCalled();
    });
});

describe("onStopBeingLeader", () => {
    it("closes every connection and clears the mirror of the previous leader", () => {
        expect.assertions(3);

        const { host, leader } = fakeHost({}, { status: "connected", wasEverConnected: true });

        onStopBeingLeader(host);

        expect(host.closeConnections).toHaveBeenCalledTimes(1);
        expect(leader.status).toBeUndefined();
        expect(leader.wasEverConnected).toBe(false);
    });

    it("emits the status it now reports, even with nothing subscribed, and forgets the values it had delivered", () => {
        expect.assertions(2);

        const state = liveSubscription({ valueReceived: true });
        const { host } = fakeHost({ activeSubscriptions: () => [state] });

        onStopBeingLeader(host);

        expect(host.emitConnectionStatus).toHaveBeenCalledTimes(1);
        expect(state.valueReceived).toBe(false);
    });

    it("forgets the answers its own socket gave, for shapes and acked queries", () => {
        expect.assertions(3);

        const state = liveSubscription({ ack: "acked" });
        const shape = { answered: true } as unknown as ShapeSubscriptionState;
        const { host } = fakeHost({ activeShapes: () => [shape], activeSubscriptions: () => [state] });

        onStopBeingLeader(host);

        expect(shape.answered).toBe(false);
        expect(state.ack).toBe("idle");
        expect(state.valueReceived).toBe(false);
    });
});

describe("onLeaderStatus", () => {
    it("mirrors the leader's status and marks it sticky once it reports connected", () => {
        expect.assertions(3);

        const { host, leader } = fakeHost();

        onLeaderStatus(host, "connected", "subj:a");

        expect(leader.status).toBe("connected");
        expect(leader.wasEverConnected).toBe(true);
        expect(host.emitConnectionStatus).toHaveBeenCalledTimes(1);
    });

    it("flushes queued offline writes on each transition into a live state, and not otherwise", () => {
        expect.assertions(4);

        const { host } = fakeHost({}, { status: "idle" });

        onLeaderStatus(host, "connected", undefined);

        expect(host.flushOfflineQueues).toHaveBeenCalledTimes(1);

        onLeaderStatus(host, "connected", undefined);

        expect(host.flushOfflineQueues).toHaveBeenCalledTimes(1);

        onLeaderStatus(host, "offline", undefined);

        expect(host.flushOfflineQueues).toHaveBeenCalledTimes(1);

        expect(host.emitConnectionStatus).toHaveBeenCalledTimes(3);
    });

    it("un-answers the relayed values before that flush, so a snapshot-guarded write waits for the next relay", () => {
        expect.assertions(2);

        const calls: string[] = [];
        const { host } = fakeHost(
            {
                awaitLeaderAnswers: vi.fn<() => void>(() => calls.push("await")),
                flushOfflineQueues: vi.fn<() => void>(() => calls.push("flush")),
            },
            { status: "offline" },
        );

        onLeaderStatus(host, "connected", undefined);
        onLeaderStatus(host, "connected", undefined);

        expect(calls).toStrictEqual(["await", "flush"]);

        onLeaderStatus(host, "offline", undefined);

        expect(host.awaitLeaderAnswers).toHaveBeenCalledTimes(1);
    });

    it("drops a status stamped for another identity, changing nothing", () => {
        expect.assertions(3);

        const { host, leader } = fakeHost({}, { status: "idle" });

        onLeaderStatus(host, "connected", "subj:b");

        expect(leader.status).toBe("idle");
        expect(host.emitConnectionStatus).not.toHaveBeenCalled();
        expect(host.flushOfflineQueues).not.toHaveBeenCalled();
    });

    it("accepts a status with no stamp, as a mixed-version leader sends", () => {
        expect.assertions(1);

        const { host, leader } = fakeHost();

        onLeaderStatus(host, "polling", undefined);

        expect(leader.status).toBe("polling");
    });
});

describe("onLeaderClaimAnswered", () => {
    it("restates the status only when this tab leads", () => {
        expect.assertions(2);

        const leading = fakeHost({ isLeader: () => true, computeStatus: () => "connected" });
        onLeaderClaimAnswered(leading.host);

        const following = fakeHost({ isLeader: () => false });
        onLeaderClaimAnswered(following.host);

        expect(leading.host.broadcastStatus).toHaveBeenCalledWith("connected", "subj:a");
        expect(following.host.broadcastStatus).not.toHaveBeenCalled();
    });
});

describe("a follower's onAnswered", () => {
    const answering = (overrides: Partial<SubscriptionState> = {}): { answers: boolean[]; host: TabLeadershipHost } => {
        const answers: boolean[] = [];
        const state = liveSubscription({
            answerCallbacks: new Set([
                ({ ok }: { ok: boolean }) => {
                    answers.push(ok);
                },
            ]),
            ...overrides,
        });
        const { host } = fakeHost({ confirmed: () => true, identityFingerprint: () => "subj:a", subscription: () => state });

        return { answers, host };
    };

    it("reports the leader's value and settled checkpoint as answers, and a withdrawal as none", () => {
        expect.assertions(1);

        const { answers, host } = answering();

        onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a");
        onFollowerSubscriptionSettled(host, "s1", 6, "e1", undefined, undefined, "subj:a");
        onFollowerSubscriptionData(host, "s1", undefined, undefined, undefined, "subj:a", undefined, true);

        expect(answers).toStrictEqual([true, true]);
    });

    it("reports nothing once an error callback has closed the client", () => {
        expect.assertions(2);

        const registry = new SubscriptionRegistry();
        const onError = vi.fn<() => void>(() => {
            registry.clear();
        });
        const onAnswered = vi.fn<() => void>();
        const state = liveSubscription({ answerCallbacks: new Set([onAnswered]), errorCallbacks: new Set([onError]) });
        const { host } = fakeHost({ subscription: () => state });

        registry.add(state);
        onFollowerSubscriptionError(host, "s1", { message: "no" }, undefined);

        expect(onError).toHaveBeenCalledTimes(1);
        expect(onAnswered).not.toHaveBeenCalled();
    });

    it("reports the leader's refusal as not ok", () => {
        expect.assertions(1);

        const { answers, host } = answering();

        onFollowerSubscriptionError(host, "s1", { message: "no" }, "subj:a");

        expect(answers).toStrictEqual([false]);
    });

    // A follower has no socket whose drop would say so: the leader's status is the only word it gets.
    it.each([
        ["the leader's connection dropped", "a", "offline", {}],
        ["its shard dropped while another keeps the aggregate connected", "a", "connected", { "": "connected", a: "offline" }],
        ["the default shard dropped while another keeps the aggregate connected", undefined, "connected", { "": "offline", a: "connected" }],
        ["a leader that sends no shard map lost its connection", "a", "connecting", undefined],
    ] as const)("holds no answer for a joiner once %s, nor after it is back until the leader relays again", (_name, shardKey, status, shards) => {
        expect.assertions(4);

        const state = liveSubscription({ shardKey });
        const { host } = fakeHost({ activeSubscriptions: () => [state], confirmed: () => true, subscription: () => state });

        onLeaderStatus(host, "connected", undefined, { "": "connected", a: "connected" });
        onFollowerSubscriptionData(host, "s1", ["one"], 5, "e1", undefined);

        expect(state.lastAnswer).toBe(true);

        onLeaderStatus(host, status, undefined, shards);

        expect(state.lastAnswer).toBeUndefined();

        onLeaderStatus(host, "connected", undefined, { "": "connected", a: "connected" });

        expect(state.lastAnswer).toBeUndefined();

        onFollowerSubscriptionData(host, "s1", ["one"], 6, "e1", undefined);

        expect(state.lastAnswer).toBe(true);
    });

    it("says nothing about a settled checkpoint for a value this tab never received", () => {
        expect.assertions(1);

        const { answers, host } = answering();

        onFollowerSubscriptionSettled(host, "s1", 6, "e1", undefined, undefined, "subj:a");

        expect(answers).toStrictEqual([]);
    });
});

describe("onFollowerSubscriptionData", () => {
    it("does not retire the replica for a query's value or blank", () => {
        expect.assertions(1);

        const { host } = fakeHost();

        onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a");
        onFollowerSubscriptionData(host, "s1", undefined, undefined, undefined, "subj:a");

        expect(host.claimsRetired).not.toHaveBeenCalled();
    });

    it("commits the leader's value, position and cache drop, then re-folds it to subscribers", () => {
        expect.assertions(4);

        const seen: unknown[] = [];
        const state = liveSubscription({ callbacks: new Set([(value: unknown) => seen.push(value)]), serverCursor: 1, serverEpoch: "e0" });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a");

        expect(host.dropCacheSeed).toHaveBeenCalledWith("s1");
        expect(state.serverBase).toStrictEqual([{ id: "a" }]);
        expect(state.serverCursor).toBe(5);
        expect(seen).toStrictEqual([[{ id: "a" }]]);
    });

    it("shows subscribers and settles the awaited answer for a relayed NaN, which the wire codec carries", () => {
        expect.assertions(3);

        const seen: unknown[] = [];
        const state = liveSubscription({ callbacks: new Set<SubscriptionCallback>([(value) => seen.push(value)]) });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", Number.NaN, 5, "e1", "subj:a");

        expect(seen).toStrictEqual([Number.NaN]);
        expect(host.settleAwaitedAnswer).toHaveBeenCalledWith(state, true);
        expect(host.emitConnectionStatus).toHaveBeenCalledTimes(1);
    });

    it("hands the value the leader relayed to the host as confirmed, so a follower's local replica can take it", () => {
        expect.assertions(2);

        const state = liveSubscription();
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a");

        expect(host.confirmed).toHaveBeenCalledTimes(1);
        // The host reads the committed base off the state, so the state must already hold the relayed value.
        expect(vi.mocked(host.confirmed).mock.calls[0]?.[0].serverBase).toStrictEqual([{ id: "a" }]);
    });

    it("stops at once when the host reports the identity was retired while it took the value, and shows the subscribers nothing", () => {
        expect.assertions(3);

        const seen: unknown[] = [];
        const state = liveSubscription({ callbacks: new Set<SubscriptionCallback>([(value) => seen.push(value)]) });
        const { host } = fakeHost({ confirmed: vi.fn<(state: SubscriptionState) => boolean>(() => false), subscription: () => state });

        onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a");

        expect(seen).toStrictEqual([]);
        expect(host.emitConnectionStatus).not.toHaveBeenCalled();
        expect(host.settleAwaitedAnswer).not.toHaveBeenCalled();
    });

    it("shows the subscribers nothing when a listener the replica woke withdrew the value this frame just committed", () => {
        expect.assertions(3);

        const seen: unknown[] = [];
        const state = liveSubscription({ callbacks: new Set<SubscriptionCallback>([(value) => seen.push(value)]) });
        // A credential refresh for the same subject suspends the follower's values: the base is gone before the frame is refolded.
        const { host } = fakeHost({
            confirmed: vi.fn<(state: SubscriptionState) => boolean>(() => {
                state.serverBase = undefined;
                state.serverClaims = undefined;

                return true;
            }),
            subscription: () => state,
        });

        onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a");

        expect(seen).toStrictEqual([]);
        expect(host.emitConnectionStatus).not.toHaveBeenCalled();
        expect(host.settleAwaitedAnswer).not.toHaveBeenCalled();
    });

    it("keeps the leader's claims fingerprint with the cursor it commits, so a promoted follower can still resume", () => {
        expect.assertions(2);

        const state = liveSubscription({ serverClaims: "fp-old" });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a", "fp-leader");

        expect(state.serverClaims).toBe("fp-leader");

        // A broadcast that carries no fingerprint says the position was read under unknown claims.
        onFollowerSubscriptionData(host, "s1", [{ id: "b" }], 6, "e1", "subj:a");

        expect(state.serverClaims).toBeUndefined();
    });

    it("does not confirm the blank a leader posts when it retires the claims its values were read under", () => {
        expect.assertions(3);

        const state = liveSubscription({ confirmed: true, serverBase: [{ id: "a" }], serverBaseCommitted: true });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", undefined, undefined, undefined, "subj:a", undefined, true);

        expect(provenanceOf(state)).toStrictEqual({ status: "loading" });
        expect(state.confirmed).toBe(false);
        expect(state.serverBase).toBeUndefined();
    });

    it("never hands the replica a marked blank as a confirmed value, and still withdraws the value the subscribers hold", () => {
        expect.assertions(4);

        const state = liveSubscription({ confirmed: true, serverBase: [{ id: "a" }], serverBaseCommitted: true });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", undefined, undefined, undefined, "subj:a", undefined, true);

        expect(host.confirmed).not.toHaveBeenCalled();
        expect(provenanceOf(state)).toStrictEqual({ status: "loading" });
        expect(state.serverBase).toBeUndefined();
        // The blank is still folded and the awaited answer judged, as before the replica was wired in.
        expect(host.settleAwaitedAnswer).toHaveBeenCalledWith(state, true);
    });

    it("hands the replica a query result that is itself undefined, which no marker withdraws", () => {
        expect.assertions(1);

        const state = liveSubscription();
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", undefined, undefined, undefined, "subj:a");

        expect(host.confirmed).toHaveBeenCalledTimes(1);
    });

    it("still confirms a query result that is itself undefined, with no cursor to tell it from a blank", () => {
        expect.assertions(1);

        const state = liveSubscription();
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", undefined, undefined, undefined, "subj:a");

        expect(provenanceOf(state)).toStrictEqual({ status: "complete" });
    });

    describe("a follower's own claims", () => {
        it("drops a leader's data read under other claims", () => {
            expect.assertions(2);

            const state = liveSubscription();
            const { host } = fakeHost({ ownClaims: () => "fp-mine", subscription: () => state });

            onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a", "fp-theirs");

            expect(state.serverBase).toBeUndefined();
            expect(host.dropCacheSeed).not.toHaveBeenCalled();
        });

        it("keeps sharing when the claims match", () => {
            expect.assertions(1);

            const state = liveSubscription();
            const { host } = fakeHost({ ownClaims: () => "fp-same", subscription: () => state });

            onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a", "fp-same");

            expect(state.serverBase).toStrictEqual([{ id: "a" }]);
        });

        it("shows nothing claims-stamped until its own fingerprint is known, then applies the held frame", () => {
            expect.assertions(3);

            const state = liveSubscription();
            let own: string | undefined;
            const retries: (() => void)[] = [];
            const { host } = fakeHost({
                ownClaims: (_key, retry) => {
                    retries.push(retry);

                    return own;
                },
                subscription: () => state,
            });

            onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a", "fp-leader");

            expect(state.serverBase).toBeUndefined();

            own = "fp-leader";
            retries[0]?.();

            expect(retries).toHaveLength(2);
            expect(state.serverBase).toStrictEqual([{ id: "a" }]);
        });

        it("replays a settled frame held for the claims lookup, with the same arguments", () => {
            expect.assertions(3);

            const state = liveSubscription();
            let own: string | undefined;
            const retries: (() => void)[] = [];
            const { host } = fakeHost({
                ownClaims: (_key, retry) => {
                    retries.push(retry);

                    return own;
                },
                subscription: () => state,
            });

            onFollowerSubscriptionSettled(host, "s1", 9, "e1", undefined, undefined, "subj:a", "fp-leader");

            expect(host.ackAndAdvanceCursor).not.toHaveBeenCalled();

            own = "fp-leader";
            retries[0]?.();

            expect(host.ackAndAdvanceCursor).toHaveBeenCalledTimes(1);
            expect(host.ackAndAdvanceCursor).toHaveBeenCalledWith(state, 9, "e1");
        });

        it("hands the frame's own fingerprint to the host so a changed one can be verified", () => {
            expect.assertions(1);

            const state = liveSubscription();
            const ownClaims = vi.fn<(key: string, retry: () => void, frameClaims?: string) => null | string | undefined>(() => "fp-mine");
            const { host } = fakeHost({ ownClaims, subscription: () => state });

            onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a", "fp-theirs");

            expect(ownClaims).toHaveBeenCalledWith("s1", expect.any(Function), "fp-theirs");
        });

        it("holds the leader's refusal for a later subscriber on this tab, until a value lands", () => {
            expect.assertions(2);

            const state = liveSubscription();
            const { host } = fakeHost({ subscription: () => state });

            onFollowerSubscriptionError(host, "s1", { code: "FORBIDDEN", message: "no" }, "subj:a");

            expect(state.refusal).toStrictEqual({ code: "FORBIDDEN", message: "no" });

            onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a");

            expect(state.refusal).toBeUndefined();
        });

        it("owes this tab's subscribers the next value after the leader's error, so an unchanged one still reaches them", () => {
            expect.assertions(2);

            const state = liveSubscription();
            const { host } = fakeHost({ subscription: () => state });

            expect(owesValue(state)).toBe(false);

            onFollowerSubscriptionError(host, "s1", { code: "FORBIDDEN", message: "no" }, "subj:a");

            expect(owesValue(state)).toBe(true);
        });

        it("hands an unchanged value to this tab's subscribers once more after the leader's error", () => {
            expect.assertions(1);

            const state = liveSubscription();
            const { host } = fakeHost({ subscription: () => state });
            const log: unknown[] = [];

            state.callbacks.add((value) => log.push(value));
            state.errorCallbacks.add((error) => log.push(error.code));

            onFollowerSubscriptionData(host, "s1", 5, 5, "e1", "subj:a");
            onFollowerSubscriptionError(host, "s1", { code: "INTERNAL", message: "no" }, "subj:a");
            onFollowerSubscriptionData(host, "s1", 5, 6, "e1", "subj:a");
            onFollowerSubscriptionData(host, "s1", 5, 7, "e1", "subj:a");

            expect(log).toStrictEqual([5, "INTERNAL", 5]);
        });

        it("hands the held value back when the leader's settled frame follows its error", () => {
            expect.assertions(1);

            const state = liveSubscription();
            const { host } = fakeHost({ subscription: () => state });
            const log: unknown[] = [];

            state.callbacks.add((value) => log.push(value));
            state.errorCallbacks.add((error) => log.push(error.code));

            onFollowerSubscriptionData(host, "s1", 5, 5, "e1", "subj:a");
            onFollowerSubscriptionError(host, "s1", { code: "INTERNAL", message: "no" }, "subj:a");
            onFollowerSubscriptionSettled(host, "s1", 6, "e1", undefined, undefined, "subj:a");

            expect(log).toStrictEqual([5, "INTERNAL", 5]);
        });

        it("still tells subscribers of a withdrawn value when the leader's error came first", () => {
            expect.assertions(1);

            const state = liveSubscription();
            const { host } = fakeHost({ subscription: () => state });
            const values: unknown[] = [];

            state.callbacks.add((value) => values.push(value));

            onFollowerSubscriptionData(host, "s1", 5, 5, "e1", "subj:a");
            onFollowerSubscriptionError(host, "s1", { code: "INTERNAL", message: "no" }, "subj:a");
            onFollowerSubscriptionData(host, "s1", undefined, undefined, undefined, "subj:a", undefined, true);

            expect(values).toStrictEqual([5, undefined]);
        });

        it("does not take an error the leader found under claims this tab does not hold", () => {
            expect.assertions(3);

            const state = liveSubscription();
            const { host } = fakeHost({ ownClaims: () => "fp-mine", subscription: () => state });
            const onError = vi.fn<(error: unknown) => void>();

            state.errorCallbacks.add(onError);
            onFollowerSubscriptionError(host, "s1", { code: "FORBIDDEN", message: "no" }, "subj:a", "fp-theirs");

            expect(onError).not.toHaveBeenCalled();
            expect(state.valueReceived).toBe(false);

            onFollowerSubscriptionError(host, "s1", { code: "FORBIDDEN", message: "no" }, "subj:a", "fp-mine");

            expect(onError).toHaveBeenCalledTimes(1);
        });

        it("holds an error until its own claims are known, then judges it", () => {
            expect.assertions(2);

            const state = liveSubscription();
            let own: string | undefined;
            const retries: (() => void)[] = [];
            const { host } = fakeHost({
                ownClaims: (_key, retry) => {
                    retries.push(retry);

                    return own;
                },
                subscription: () => state,
            });
            const onError = vi.fn<(error: unknown) => void>();

            state.errorCallbacks.add(onError);
            onFollowerSubscriptionError(host, "s1", { code: "FORBIDDEN", message: "no" }, "subj:a", "fp-theirs");

            expect(onError).not.toHaveBeenCalled();

            own = "fp-theirs";
            retries[0]?.();

            expect(onError).toHaveBeenCalledTimes(1);
        });

        it("does not advance a cursor on a settled frame read under other claims", () => {
            expect.assertions(2);

            const state = liveSubscription();
            const { host } = fakeHost({ ownClaims: () => "fp-mine", subscription: () => state });

            onFollowerSubscriptionSettled(host, "s1", 9, "e1", undefined, undefined, "subj:a", "fp-theirs");

            expect(host.ackAndAdvanceCursor).not.toHaveBeenCalled();

            onFollowerSubscriptionSettled(host, "s1", 9, "e1", undefined, undefined, "subj:a", "fp-mine");

            expect(host.ackAndAdvanceCursor).toHaveBeenCalledTimes(1);
        });

        it("keeps today's behaviour for a frame that carries no claims", () => {
            expect.assertions(1);

            const state = liveSubscription();
            const { host } = fakeHost({ ownClaims: () => null, subscription: () => state });

            onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a");

            expect(state.serverBase).toStrictEqual([{ id: "a" }]);
        });

        it("does not show rows with no claims stamp to a tab that holds a fingerprint, but still takes a blank reset", () => {
            expect.assertions(3);

            const state = liveSubscription();
            const { host } = fakeHost({ ownClaims: () => "fp-mine", subscription: () => state });

            onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a");

            expect(state.serverBase).toBeUndefined();

            onFollowerSubscriptionData(host, "s1", undefined, undefined, undefined, "subj:a");

            expect(host.dropCacheSeed).toHaveBeenCalledTimes(1);
            expect(state.valueReceived).toBe(true);
        });

        it("applies a claims-stamped frame to a tab that is anonymous, which has no claims to differ", () => {
            expect.assertions(1);

            const state = liveSubscription();
            const { host } = fakeHost({ ownClaims: () => null, subscription: () => state });

            onFollowerSubscriptionData(host, "s1", [{ id: "a" }], 5, "e1", "subj:a", "fp-leader");

            expect(state.serverBase).toStrictEqual([{ id: "a" }]);
        });
    });

    it("counts the leader's first value as the answer even over a hydrated cache, and only the first", () => {
        expect.assertions(4);

        const state = liveSubscription({ serverBase: { n: 0 } });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", { n: 1 }, undefined, undefined, undefined);

        expect(state.valueReceived).toBe(true);
        expect(host.emitConnectionStatus).toHaveBeenCalledTimes(1);

        onFollowerSubscriptionData(host, "s1", { n: 2 }, undefined, undefined, undefined);

        expect(host.emitConnectionStatus).toHaveBeenCalledTimes(1);
        expect(state.serverBase).toStrictEqual({ n: 2 });
    });

    it("releases an optimistic layer the frame's cursor confirms, and shows the base value", () => {
        expect.assertions(2);

        const seen: unknown[] = [];
        const confirmed = { commitCursor: 4, id: Symbol("write"), transform: () => "optimistic" };
        const state = liveSubscription({
            callbacks: new Set([(value: unknown) => seen.push(value)]),
            optimisticLayers: [confirmed],
            serverCursor: 1,
        });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", "server", 5, "e1", "subj:a");

        expect(state.optimisticLayers).toStrictEqual([]);
        expect(seen).toStrictEqual(["server"]);
    });

    it("keeps the cursor and epoch when the frame carries no cursor", () => {
        expect.assertions(2);

        const state = liveSubscription({ serverCursor: 1, serverEpoch: "e0" });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", "value", undefined, "e9", "subj:a");

        expect(state.serverCursor).toBe(1);
        expect(state.serverEpoch).toBe("e0");
    });

    it("settles the answer a write may be held on, after the value it is judged against is committed", () => {
        expect.assertions(2);

        const state = liveSubscription({ serverBase: "before" });
        const committedAtSettle: unknown[] = [];
        const { host } = fakeHost({
            settleAwaitedAnswer: vi.fn<(settled: SubscriptionState, readable: boolean) => void>((settled) => committedAtSettle.push(settled.serverBase)),
            subscription: () => state,
        });

        onFollowerSubscriptionData(host, "s1", "after", 5, "e1", "subj:a");

        expect(host.settleAwaitedAnswer).toHaveBeenCalledWith(state, true);
        expect(committedAtSettle).toStrictEqual(["after"]);
    });

    it("drops a frame stamped for another identity, changing nothing", () => {
        expect.assertions(2);

        const state = liveSubscription({ serverBase: "before" });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionData(host, "s1", "after", 5, "e1", "subj:b");

        expect(state.serverBase).toBe("before");
        expect(host.dropCacheSeed).not.toHaveBeenCalled();
    });

    it("does nothing for a key this tab does not hold", () => {
        expect.assertions(1);

        const { host } = fakeHost();

        onFollowerSubscriptionData(host, "missing", "value", 5, "e1", "subj:a");

        expect(host.dropCacheSeed).not.toHaveBeenCalled();
    });
});

describe("onFollowerSubscriptionError", () => {
    it("fans the leader's error to this tab's subscribers", () => {
        expect.assertions(1);

        const seen: unknown[] = [];
        const state = liveSubscription({ errorCallbacks: new Set([(error: unknown) => seen.push(error)]) });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionError(host, "s1", { code: "FORBIDDEN", message: "no" }, "subj:a");

        expect(seen).toStrictEqual([{ code: "FORBIDDEN", message: "no" }]);
    });

    it("settles a held write's wait as unreadable, as a refusal on this tab's own socket would", () => {
        expect.assertions(1);

        const state = liveSubscription();
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionError(host, "s1", { code: "FORBIDDEN", message: "no" }, "subj:a");

        expect(host.settleAwaitedAnswer).toHaveBeenCalledWith(state, false);
    });

    it("drops an error stamped for another identity", () => {
        expect.assertions(1);

        const seen: unknown[] = [];
        const state = liveSubscription({ errorCallbacks: new Set([(error: unknown) => seen.push(error)]) });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionError(host, "s1", { code: "FORBIDDEN", message: "no" }, "subj:b");

        expect(seen).toStrictEqual([]);
    });
});

describe("onFollowerSubscriptionSettled", () => {
    it("advances the resume position and fans the checkpoint out to this tab", () => {
        expect.assertions(2);

        const seen: SyncWatermark[] = [];
        const state = liveSubscription({ checkpointCallbacks: new Set([(watermark: SyncWatermark) => seen.push(watermark)]), serverCursor: 11 });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionSettled(host, "s1", 12, "e1", undefined, undefined, "subj:a");

        expect(host.ackAndAdvanceCursor).toHaveBeenCalledWith(state, 12, "e1");
        expect(seen).toHaveLength(1);
    });

    it("advances this tab's watermark only when the echoed client id is its own", () => {
        expect.assertions(2);

        const own = liveSubscription({ lastMutationId: 3 });
        const ownHost = fakeHost({ subscription: () => own });

        onFollowerSubscriptionSettled(ownHost.host, "s1", 12, "e1", 7, "client-a", "subj:a");

        const other = liveSubscription({ lastMutationId: 3 });
        const otherHost = fakeHost({ subscription: () => other });

        onFollowerSubscriptionSettled(otherHost.host, "s1", 12, "e1", 7, "client-b", "subj:a");

        expect(own.lastMutationId).toBe(7);
        expect(other.lastMutationId).toBe(3);
    });

    it("leaves the watermark alone when the frame carries no client id, as a mixed-version leader sends", () => {
        expect.assertions(1);

        const state = liveSubscription({ lastMutationId: 3 });
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionSettled(host, "s1", 12, "e1", 7, undefined, "subj:a");

        expect(state.lastMutationId).toBe(3);
    });

    it("drops a settled frame stamped for another identity", () => {
        expect.assertions(1);

        const state = liveSubscription();
        const { host } = fakeHost({ subscription: () => state });

        onFollowerSubscriptionSettled(host, "s1", 12, "e1", 7, "client-a", "subj:b");

        expect(host.ackAndAdvanceCursor).not.toHaveBeenCalled();
    });
});

describe("onFollowerClaimsRetired", () => {
    it("tells the replica the claims were retired, and nothing else", () => {
        expect.assertions(3);

        const { host } = fakeHost();

        onFollowerClaimsRetired(host, "subj:a");

        expect(host.claimsRetired).toHaveBeenCalledTimes(1);
        expect(host.confirmed).not.toHaveBeenCalled();
        expect(host.dropCacheSeed).not.toHaveBeenCalled();
    });

    it("ignores a retirement of another identity", () => {
        expect.assertions(1);

        const { host } = fakeHost();

        onFollowerClaimsRetired(host, "subj:other");

        expect(host.claimsRetired).not.toHaveBeenCalled();
    });
});
