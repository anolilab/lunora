import type { ConnectionStatus } from "./connection-state";
import { deferNotification, refoldSubscription } from "./optimistic-layers";
import type { SubscriptionState } from "./subscription";
import { settleOwedValue } from "./subscription";
import { awaitAnswer } from "./subscription-answer";

/**
 * Advance a subscription's custom-mutator watermark. `Math.max`, never a bare
 * assignment: the server's watermark restarts from a lower value when its
 * `__client_watermark` row is reset (a recycled DO, a PITR restore), and a bare
 * assignment would walk the checkpoint gate backwards and re-open an overlay a
 * later frame had already confirmed.
 */
export const advanceWatermark = (state: SubscriptionState, mutationId: number): void => {
    // eslint-disable-next-line no-param-reassign -- the watermark is the subscription's own state
    state.lastMutationId = Math.max(state.lastMutationId ?? 0, mutationId);
};

/**
 * Fan the current checkpoint out to every subscriber of a shared state. A data
 * frame passes `rowsFollow`, because its rowset callback runs right after. A settled
 * frame does not: its value did not change, so no rows follow.
 */
export const fanCheckpoints = (state: SubscriptionState, rowsFollow = false): void => {
    const checkpoint = state.serverCursor;
    const mutationId = state.lastMutationId;

    // Held with the value inside a refresh batch, so a checkpoint listener never reads a
    // sibling query the batch has not committed yet. Captured now: the batch moves both on.
    deferNotification(() => {
        for (const onCheckpoint of state.checkpointCallbacks) {
            onCheckpoint({ checkpoint, mutationId, ...(rowsFollow && { rowsFollow: true }) });
        }
    });
};

/**
 * Record a data frame's authoritative payload and its position. The caller has already
 * resolved the payload, and runs the watermark, the fan-out and any layer drops itself,
 * so this has no effect on subscribers. A cross-tab follower passes the same position the
 * leader does, and it decides which parts apply.
 */
export const commitDataFrame = (
    state: SubscriptionState,
    payload: unknown,
    position: { blank?: boolean; claims?: string; cursor?: number; epoch?: string },
): void => {
    /* eslint-disable no-param-reassign -- commit the shared subscription state in place */
    state.serverBase = payload;
    // A blank withdraws the value rather than answering with one: nothing held, and nothing confirmed.
    state.serverBaseCommitted = position.blank !== true;
    state.confirmed = position.blank !== true;
    state.awaitingSnapshot = false;
    state.baseIncomplete = false;
    state.serverClaims = position.claims;

    if (position.cursor !== undefined) {
        state.serverCursor = position.cursor;
    }

    if (position.epoch !== undefined) {
        state.serverEpoch = position.epoch;
    }
    /* eslint-enable no-param-reassign */
};

/**
 * Take back the value a subscription holds as the server's: no base, nothing committed and no cursor
 * to resume from. The caller decides what else goes with it (claims, epoch, the answer's provenance),
 * because the sites differ: a suspended follower value comes back whole, a cold reconnect's does not.
 */
export const withdrawBase = (state: SubscriptionState): void => {
    /* eslint-disable no-param-reassign -- in-place update of the shared subscription state */
    state.serverBase = undefined;
    state.serverBaseCommitted = false;
    state.serverCursor = undefined;
    /* eslint-enable no-param-reassign */
    awaitAnswer(state);
};

/**
 * Hand the held value to the subscribers again, for a frame that proves it current without carrying
 * it while they are owed one: the adapters dropped theirs on an error, and no data frame is coming.
 */
export const redeliverHeldValue = (state: SubscriptionState): void => {
    if (state.serverBase !== undefined) {
        settleOwedValue(state, true);
        refoldSubscription(state, state.serverBase);
    }
};

/**
 * Whether a `settled` frame owes the subscribers their held value back. It must be read before the
 * frame is acknowledged, which clears the refusal. The refusal is what separates an error the server
 * answered with, which leaves the base as last sent, from a frame that could not be decoded, whose
 * value the server counts as delivered and this base lacks.
 */
export const settledOwesValue = (state: SubscriptionState): boolean => state.redeliverValue === true && state.refusal !== undefined;

/**
 * Whether the base lacks a value the server counts as delivered, because its frame could not be decoded.
 * The resume cursor then stays put: moved past that value, a reconnect would confirm the older base as current.
 */
export const missedValue = (state: SubscriptionState): boolean => state.redeliverValue === true && state.refusal === undefined;

/**
 * The value to replay to a subscriber that joins `state`: its last value, unless a
 * `resnapshot` marked that stale and the snapshot replacing it has not landed yet.
 */
export const replayableValue = (state: SubscriptionState): unknown => (state.awaitingSnapshot === true ? undefined : state.lastValue);

/**
 * Whether a full data frame is an older snapshot than the one already applied. A re-sent
 * `subscribe` can leave two seeds of one subscription running, and the older may land last.
 * Only the same epoch is comparable, and only against a value this subscription holds: a
 * cursor that a `settled` frame advanced before any value arrived says nothing about it.
 */
export const isStaleDataFrame = (state: SubscriptionState, position: { cursor?: number; epoch?: string }): boolean =>
    position.cursor !== undefined &&
    state.serverCursor !== undefined &&
    (state.serverBase !== undefined || state.serverBaseCommitted === true) &&
    position.epoch !== undefined &&
    position.epoch === state.serverEpoch &&
    position.cursor < state.serverCursor;

/**
 * Whether a frame is a non-final frame of a delta run. The server marks every frame of a run
 * but the last with `more: true`; the run is applied when its last frame arrives. A
 * standalone legacy `broadcastDelta` frame carries no flag, so it is applied on arrival.
 */
export const isNonFinalRunFrame = (message: { more?: boolean; type: string }): boolean => message.type === "delta" && message.more === true;

/**
 * Whether a cross-tab frame was stamped for another identity. A frame with no stamp
 * (a mixed-version leader) is accepted, as before.
 */
export const isForeignStamp = (identity: string | null | undefined, current: string | null): boolean => identity !== undefined && identity !== current;

/**
 * Whether a follower's view of its leader just moved to a state its queued writes can
 * ride. `polling` counts as live: the leader reaches the origin over HTTP, as the
 * follower's writes do.
 */
export const isLiveTransition = (previous: ConnectionStatus | undefined, next: ConnectionStatus): boolean =>
    (next === "connected" && previous !== "connected") || (next === "polling" && previous !== "connected" && previous !== "polling");
