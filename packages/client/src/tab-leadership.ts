import type { ConnectionStatus } from "./connection-state";
import { connectionKey, isLiveStatus } from "./connection-state";
import { dropConfirmedLayers, refoldSubscription } from "./optimistic-layers";
import type { ShapeSubscriptionState } from "./shape-state";
import type { SubscriptionError, SubscriptionState } from "./subscription";
import { fanSubscriptionError, owesValue, setSubscriptionAck, settleOwedValue, SubscriptionRegistry } from "./subscription";
import { awaitAnswer, beginAnswer } from "./subscription-answer";
import {
    advanceWatermark,
    commitDataFrame,
    fanCheckpoints,
    isForeignStamp,
    isLiveTransition,
    missedValue,
    redeliverHeldValue,
    settledOwesValue,
} from "./subscription-frames";

/**
 * Whether a frame stamped `claims` was read under the claims this tab holds; if not yet known, `retry` replays the frame.
 * An unstamped frame carrying `rows` is asked about with `""`: only a tab with no fingerprint of its own accepts it.
 */
const claimsAllow = (host: TabLeadershipHost, holdKey: string, claims: string | undefined, retry: () => void, rows = false): boolean => {
    if (claims === undefined) {
        return !rows || host.ownClaims(holdKey, retry, "") === null;
    }

    const own = host.ownClaims(holdKey, retry, claims);

    return own !== undefined && (own === null || own === claims);
};

/**
 * The leader's last-reported status, as a follower mirrors it. The status is `undefined`
 * until the leader's first broadcast, and it is reset whenever this tab stops following
 * the current leader, so a stale mirror never survives a leadership change.
 */
export interface LeaderMirror {
    /** Each shard's status as the leader last reported it; a shard it did not report is `"idle"`. */
    shards: ReadonlyMap<string, ConnectionStatus>;

    status: ConnectionStatus | undefined;

    /**
     * Sticky: the mirrored status has ever reported `connected`. A follower has no socket
     * of its own, so this feeds the offline-queue gate the way a shard connection's flag
     * does on a leader.
     */
    wasEverConnected: boolean;
}

/**
 * The client operations the leader and follower hooks need. The client supplies each one
 * as a call into its own state, and the hooks own no state beyond the `leader` mirror.
 */
export interface TabLeadershipHost {
    /** Mark `state` acked and advance its resume position when the frame carries a newer one. */
    ackAndAdvanceCursor: (state: SubscriptionState, cursor: number | undefined, epoch: string | undefined) => void;

    /** Every shape subscription, which a socket answers and a mirror never does. */
    activeShapes: () => ShapeSubscriptionState[];

    /** Every subscription, snapshotted, so a resubscribe cannot change the set it walks. */
    activeSubscriptions: () => SubscriptionState[];

    /**
     * The leader's socket just came up, before it answered anything on it: what it relayed before is the previous
     * socket's value, so hold every write guarded by a snapshot of one until the leader relays again.
     */
    awaitLeaderAnswers: () => void;

    broadcastStatus: (status: ConnectionStatus, identity: string | null) => void;

    /** The leader withdrew the values it relayed (it retired the claims): the local replica holds nothing read under them, whatever this tab still subscribes to. */
    claimsRetired: () => void;

    /** This client's id, which a `settled` frame echoes so only its own watermark is advanced. */
    clientIdentifier: () => string;

    /** Tear down and forget every shard connection this tab holds. */
    closeConnections: () => void;

    computeStatus: () => ConnectionStatus;

    /**
     * `state` just committed a confirmed value: the local replica takes it if the query is mirrored. `false` when a
     * listener it woke retired the identity meanwhile, so the frame's value must not be shown.
     */
    confirmed: (state: SubscriptionState) => boolean;

    /** Forget the cached seed for `key`, since the frame about to land replaces it. */
    dropCacheSeed: (key: string) => void;

    emitConnectionStatus: () => void;
    ensureSocket: (shardKey: string | undefined) => void;
    flushOfflineQueues: () => void;
    identityFingerprint: () => string | null;
    isLeader: () => boolean;
    readonly leader: LeaderMirror;

    /**
     * This tab's own claims fingerprint, to compare with the one a leader stamped on data it relayed: the fingerprint
     * once known, `null` for a tab with no credential (nothing to differ from), `undefined` while it is being fetched.
     * In that case `retry` is called once it is known, so a held frame is applied or dropped then. `key` names the held
     * frame (a later one under the same name replaces it). `frameClaims` is the fingerprint the frame carries: when it
     * differs from a known own value the host verifies that value again, since the server may have changed it, and
     * `retry` runs with the answer.
     */
    ownClaims: (key: string, retry: () => void, frameClaims?: string) => null | string | undefined;

    /** Shards with a queued offline write, so their sockets open even with no subscription. */
    queuedShardKeys: () => Iterable<string | undefined>;

    queueResubscribe: (state: SubscriptionState) => void;

    /**
     * `state` has been answered (`readable`) or refused, so release any write held for its answer. A tab demoted
     * after its socket opened still waits on that socket's answer, and only the mirror can deliver it now.
     */
    settleAwaitedAnswer: (state: SubscriptionState, readable: boolean) => void;

    /** The subscription a frame addresses, or `undefined` when this tab holds none under `key`. */
    subscription: (key: string) => SubscriptionState | undefined;
}

/**
 * This tab just won leadership. Reopen the sockets for every subscription, every shape and every shard
 * with a queued write, then broadcast the status once so followers stop showing the
 * previous leader's value, and emit it locally: the status this tab reports moved from the
 * mirror to its own sockets, whether or not anything is subscribed.
 */
export const onBecomeLeader = (host: TabLeadershipHost): void => {
    for (const state of host.activeSubscriptions()) {
        // A leader is answered by `ack`; what the previous leader delivered, a mirrored `settled` ack included, no longer counts.
        setSubscriptionAck(state, "idle");
        state.valueReceived = false;
        host.ensureSocket(state.shardKey);
        host.queueResubscribe(state);
    }

    for (const shape of host.activeShapes()) {
        shape.answered = false;
        // A tab holding only a shape has no subscription to open this socket, and its open handler resends the shape.
        host.ensureSocket(shape.shardKey);
    }

    for (const shardKey of host.queuedShardKeys()) {
        host.ensureSocket(shardKey);
    }

    host.broadcastStatus(host.computeStatus(), host.identityFingerprint());
    host.emitConnectionStatus();
};

/**
 * Another tab now leads. Close this tab's sockets and clear the mirror of the previous leader,
 * along with the values it delivered, then emit locally: the status this tab reports moved from
 * its own sockets back to the (now empty) mirror.
 */
export const onStopBeingLeader = (host: TabLeadershipHost): void => {
    host.closeConnections();

    const mirror = host.leader;

    mirror.shards = new Map();
    mirror.status = undefined;
    mirror.wasEverConnected = false;

    // What this tab's own socket acknowledged ends with that socket. A follower is answered by the leader's
    // mirrored values (which set these again), so the demoted tab's old answers must not count towards sync.
    for (const state of host.activeSubscriptions()) {
        setSubscriptionAck(state, "idle");
        state.valueReceived = false;
    }

    for (const shape of host.activeShapes()) {
        shape.answered = false;
    }

    host.emitConnectionStatus();
};

/**
 * The leader reported its status. A frame stamped for another identity is dropped. The
 * mirror and the status emit always run. Offline writes flush when the leader becomes
 * reachable, because they replay over HTTP and need no socket of this tab; one guarded by a
 * snapshot waits for the leader's next relay, which is the answer its socket gives.
 */
export const onLeaderStatus = (
    host: TabLeadershipHost,
    status: ConnectionStatus,
    identity: string | null | undefined,
    shards?: Readonly<Record<string, ConnectionStatus>>,
): void => {
    if (isForeignStamp(identity, host.identityFingerprint())) {
        return;
    }

    const mirror = host.leader;
    const transitioned = isLiveTransition(mirror.status, status);

    mirror.shards = new Map(Object.entries(shards ?? {}));
    mirror.status = status;

    if (status === "connected") {
        mirror.wasEverConnected = true;
    }

    // This tab has no socket whose drop would say so: what the leader relayed over a connection it has lost is not the
    // answer it will get on the next one. Per shard, because one can be down while the aggregate stays `connected`.
    for (const state of host.activeSubscriptions()) {
        if (!isLiveStatus(shards === undefined ? status : (shards[connectionKey(state.shardKey)] ?? "idle"))) {
            awaitAnswer(state);
        }
    }

    host.emitConnectionStatus();

    if (transitioned) {
        host.awaitLeaderAnswers();
        host.flushOfflineQueues();
    }
};

/**
 * A new tab announced itself. The leader restates its status, per-shard map included, directly, because
 * `emitConnectionStatus` skips an unchanged value. Without this, a late follower would
 * sit on `undefined` and show `"idle"` while the app is live.
 */
export const onLeaderClaimAnswered = (host: TabLeadershipHost): void => {
    if (host.isLeader()) {
        host.broadcastStatus(host.computeStatus(), host.identityFingerprint());
    }
};

/**
 * The leader broadcast a value for `key`. The follower takes it as its own authoritative
 * base, releases any optimistic layer that the cursor now confirms, and re-folds what
 * remains. It does not persist the value, advance a watermark, or fan out checkpoints:
 * those belong to the leader, which owns the socket and the cache.
 *
 * The epoch rides only with a cursor. A cursor-less frame changes nothing but the value,
 * so it never drops layers against the old cursor.
 */
export const onFollowerSubscriptionData = (
    host: TabLeadershipHost,
    key: string,
    data: unknown,
    cursor: number | undefined,
    epoch: string | undefined,
    identity: string | null | undefined,
    claims?: string,
    blank?: boolean,
): void => {
    if (isForeignStamp(identity, host.identityFingerprint())) {
        return;
    }

    // Same user is not same claims (another scope or tenant): data read under claims this tab does not hold is not
    // shown, and nothing claims-stamped is shown until this tab knows its own. A frame with no claims is as before.
    if (
        !claimsAllow(
            host,
            key,
            claims,
            () => {
                onFollowerSubscriptionData(host, key, data, cursor, epoch, identity, claims, blank);
            },
            data !== undefined,
        )
    ) {
        return;
    }

    const state = host.subscription(key);

    if (!state) {
        return;
    }

    host.dropCacheSeed(key);

    // A follower sees no `ack`: the leader's first value is the evidence its subscription was answered.
    // `serverBase` is no evidence of that, a hydrated cache sets it before the leader has said anything.
    const firstValue = !state.valueReceived;

    state.valueReceived = true;

    // Read before the commit clears `awaitingSnapshot`.
    const owed = owesValue(state);

    commitDataFrame(state, data, cursor === undefined ? { blank, claims } : { claims, cursor, epoch });

    // A marked blank withdraws the value without confirming it, so the replica must not be handed it as one:
    // the retirement message already emptied the replica, and the leader's reseed refills it.
    if (blank !== true && !host.confirmed(state)) {
        return;
    }

    // A listener the replica woke may have suspended this tab's values (a credential refresh for the same subject), which
    // withdrew the base this frame committed: refolding `data` would show subscribers a value read under claims it no longer holds.
    // `Object.is`, not `!==`: an unchanged `NaN` (the wire codec carries it) is not equal to itself.
    if (!Object.is(state.serverBase, data)) {
        return;
    }

    state.refusal = undefined;

    // A withdrawal is the leader taking a value back, not the server answering.
    if (blank === true) {
        awaitAnswer(state);
    }

    const report = blank === true ? undefined : beginAnswer(state, true);

    if (cursor !== undefined) {
        dropConfirmedLayers(state, cursor);
    }

    // A withdrawal is no value to owe: settling it would leave a subscriber with no `onError` showing the old one.
    settleOwedValue(state, owed && data !== undefined);
    refoldSubscription(state, data);

    if (firstValue) {
        host.emitConnectionStatus();
    }

    // Last, so a held write is judged against the value just committed.
    host.settleAwaitedAnswer(state, true);
    report?.();
};

/** The leader reported an error for `key`. Fan it to this tab's subscribers. */
export const onFollowerSubscriptionError = (
    host: TabLeadershipHost,
    key: string,
    error: SubscriptionError,
    identity: string | null | undefined,
    claims?: string,
): void => {
    if (isForeignStamp(identity, host.identityFingerprint())) {
        return;
    }

    // A refusal is an answer about the claims it ran under: a tab holding other claims may be allowed the query.
    if (
        !claimsAllow(host, `error:${key}`, claims, () => {
            onFollowerSubscriptionError(host, key, error, identity, claims);
        })
    ) {
        return;
    }

    const state = host.subscription(key);

    if (state) {
        // The leader's refusal answers this tab's request, as its first value would.
        const firstAnswer = !state.valueReceived;

        state.valueReceived = true;
        // Held for a subscriber that joins this tab later: a follower sends no subscribe frame of its own.
        state.refusal = error;
        // Its subscribers drop their data on the error; the value is owed to them even if it comes back unchanged.
        state.redeliverValue = true;

        const report = beginAnswer(state, false);

        fanSubscriptionError(state.errorCallbacks, error);

        if (firstAnswer) {
            host.emitConnectionStatus();
        }

        host.settleAwaitedAnswer(state, false);
        report();
    }
};

/**
 * The leader's `settled` checkpoint advanced with no value change. Advance this tab's
 * resume position and release any layer a byte-identical write just confirmed, then fan
 * the checkpoint out so a `@lunora/db` gate on this tab does not hang.
 *
 * The echoed `lastMutationId` is the leader's own per-client watermark. It belongs to this
 * tab only when the two client ids match, because clientIds can be shared across tabs.
 * An absent `clientId` (a mixed-version leader) skips this half on purpose: the follower's
 * own RPC-ack watermark path and the `CheckpointRegistry` bounded fallback still resolve it.
 * Do not "fix" that skip. `Math.max` in `advanceWatermark` keeps the watermark from moving
 * backwards.
 */
export const onFollowerSubscriptionSettled = (
    host: TabLeadershipHost,
    key: string,
    cursor: number | undefined,
    epoch: string | undefined,
    lastMutationId: number | undefined,
    clientId: string | undefined,
    identity: string | null | undefined,
    claims?: string,
): void => {
    if (isForeignStamp(identity, host.identityFingerprint())) {
        return;
    }

    const state = host.subscription(key);

    if (!state) {
        return;
    }

    // A position read under claims this tab does not hold must not move the cursor it would resume from.
    if (
        !claimsAllow(host, `settled:${key}`, claims, () => {
            onFollowerSubscriptionSettled(host, key, cursor, epoch, lastMutationId, clientId, identity, claims);
        })
    ) {
        return;
    }

    const owed = settledOwesValue(state);
    const missed = missedValue(state);
    // Only for a value this tab was handed: "unchanged" says nothing to a follower that holds none.
    const report = state.valueReceived ? beginAnswer(state, !missed) : undefined;

    host.ackAndAdvanceCursor(state, missed ? undefined : cursor, missed ? undefined : epoch);

    if (owed) {
        redeliverHeldValue(state);
    }

    if (lastMutationId !== undefined && clientId === host.clientIdentifier()) {
        advanceWatermark(state, lastMutationId);
    }

    fanCheckpoints(state);
    report?.();
};

/**
 * The leader retired the claims, whether or not it still subscribes to anything. Rows this tab mirrored for a function
 * it has since dropped were read under those claims too, and no per-key blank would ever name their table.
 */
export const onFollowerClaimsRetired = (host: TabLeadershipHost, identity: string | null | undefined): void => {
    if (isForeignStamp(identity, host.identityFingerprint())) {
        return;
    }

    host.claimsRetired();

    // The leader names only the keys it still holds. A subscription it no longer holds keeps what it read under the retired claims, and nothing
    // would withdraw it: blank what is left, and the leader's reseed refills what it does hold.
    for (const state of host.activeSubscriptions()) {
        onFollowerSubscriptionData(host, SubscriptionRegistry.keyOf(state), undefined, undefined, undefined, identity, undefined, true);
    }
};
