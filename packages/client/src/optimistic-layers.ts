import { provenanceOf, sameProvenance } from "./query-provenance";
import type { OptimisticLayer, SubscriptionState } from "./subscription";

/**
 * The cursor-gated, rebaseable per-call optimistic-update engine.
 *
 * A per-call `optimistic` transform is recorded as a {@link OptimisticLayer} on
 * its subscription rather than written once and forgotten. The displayed value
 * is always `serverBase` folded through the active layers, so (1) an incoming
 * server frame re-folds the still-pending layers onto the new authoritative base
 * ("rebasing") instead of clobbering them — a queued offline write's optimistic
 * value survives an unrelated delta on the query; and (2) a layer is dropped
 * gaplessly the moment a frame whose `cursor` has reached the write's committed
 * `commitCursor` arrives (its effect is now in `serverBase`), so there is no
 * double-count on the confirming frame — and the drop is keyed on the
 * server-confirmed cursor, never on RPC-response timing (which races the
 * WebSocket broadcast).
 *
 * BOTH optimistic APIs route through this one engine: the single-query per-call
 * `optimistic` registers a TRANSFORM layer (`(current) => next`, which re-derives
 * from the new base on each delta — true rebasing), and the multi-query
 * Convex-parity `optimisticUpdate` registers a CONSTANT-value layer per `setQuery`
 * (see `createLocalStore`). They compose on a shared subscription by fold order
 * (a `setQuery` is an absolute override, so it supersedes earlier layers it folds
 * over), and both get the same gapless cursor-gated drop.
 *
 * Note the constant layer MASKS rather than merges: while pending, it re-clamps to
 * its predicted value and hides any concurrent server change to that query, until
 * the confirming (or `settled`/error) frame drops it. That's the intended absolute
 * -override semantics — and strictly better than the old one-shot model, which
 * the next unrelated frame clobbered outright.
 */

/**
 * How many optimistic writes have been acknowledged with a commit cursor in this
 * process. Only its order matters: a poll samples it before sending, and any
 * layer acknowledged at or below the sample is already in the snapshot the poll
 * returns. Module-wide rather than per client because an order shared by every
 * client is still an order.
 */
let acknowledgements = 0;

/**
 * What moved inside {@link withDeferredNotifications}, in order: a subscription whose value
 * moved (once, however often it moved) or another held notification, such as a checkpoint.
 */
let deferredNotifications: Set<SubscriptionState | (() => void)> | undefined;

/** Every callback gets `value`, the one that moved: a listener that writes optimistically must not change what the next one hears. */
const fanValue = (callbacks: Iterable<(value: unknown) => void>, value: unknown): void => {
    for (const callback of callbacks) {
        try {
            callback(value);
        } catch {
            /* user callback threw — ignore */
        }
    }
};

/**
 * A held value notification, its callbacks and value taken now: one an earlier callback subscribes
 * already has the value from the subscribe's replay, and one it unsubscribes must not hear it.
 * Each callback is checked as it comes: once an earlier one has moved the value on (an optimistic
 * write, a sign-out blanking it), the newer value has already reached every listener, and the
 * batch's would land after it as a stale one.
 */
const heldValueNotification = (state: SubscriptionState): (() => void) => {
    const callbacks = [...state.callbacks];
    const value = state.lastValue;

    return () => {
        for (const callback of callbacks) {
            if (state.lastValue !== value) {
                return;
            }

            if (state.callbacks.has(callback)) {
                fanValue([callback], value);
            }
        }
    };
};

/** Tell `state`'s provenance listeners where its value now comes from, if that moved since they last heard. */
const emitProvenance = (state: SubscriptionState): void => {
    const next = provenanceOf(state);

    if (next === state.provenance) {
        return;
    }

    // eslint-disable-next-line no-param-reassign -- in-place update of the shared subscription state
    state.provenance = next;

    // A copy: a listener that subscribes again joins the set and is told on joining, not a second time here.
    const listeners = [...state.provenanceCallbacks.keys()];

    for (const callback of listeners) {
        // A listener that moved it on has already told every listener, this one included.
        if (state.provenance !== next) {
            return;
        }

        // One that unsubscribed a sibling mid-fan-out is not called, nor is one that joined during this
        // transition: it was handed `next` on joining.
        if (!state.provenanceCallbacks.has(callback) || sameProvenance(state.provenanceCallbacks.get(callback), next)) {
            continue;
        }

        state.provenanceCallbacks.set(callback, next);

        try {
            callback(next);
        } catch {
            /* user callback threw — ignore */
        }
    }
};

/** Run `notify` now, or with the rest of the batch when inside {@link withDeferredNotifications}. */
export const deferNotification = (notify: () => void): void => {
    if (deferredNotifications === undefined) {
        notify();
    } else {
        deferredNotifications.add(notify);
    }
};

/**
 * Emit `state`'s provenance now, or after the value notifications of the batch when inside
 * {@link withDeferredNotifications}, so no listener sees `complete` beside the value that preceded it.
 */
export const notifyProvenance = (state: SubscriptionState): void => {
    deferNotification(() => {
        emitProvenance(state);
    });
};

/** The latest acknowledgement, sampled by a poll before it sends. */
export const acknowledgementMark = (): number => acknowledgements;

/**
 * Fold the authoritative `base` value through an ordered list of optimistic
 * layers, returning the displayed value. A layer whose transform throws is
 * skipped (its mutation surfaces the error on settle) rather than aborting the
 * fold — so one buggy optimistic write can't blank the whole query.
 */
export const foldOptimistic = (base: unknown, layers: ReadonlyArray<OptimisticLayer>): unknown => {
    let value = base;

    for (const layer of layers) {
        try {
            value = layer.transform(value);
        } catch {
            /* a throwing layer is skipped; the mutation reports the failure itself */
        }
    }

    return value;
};

/**
 * Set a subscription's displayed value and notify its callbacks (throws
 * swallowed). A no-op when `value` is identical to the current `lastValue` — so a
 * fold that re-derives the value already displayed (a confirmed layer dropping, a
 * server frame whose folded result is unchanged) fires no spurious callback.
 */
export const notifySubscription = (state: SubscriptionState, value: unknown): void => {
    if (value === state.lastValue) {
        return;
    }

    // eslint-disable-next-line no-param-reassign -- in-place update of the shared subscription state
    state.lastValue = value;

    if (deferredNotifications === undefined) {
        const { retirements } = state;

        for (const callback of state.callbacks) {
            // A callback that signed the user out has already fanned the
            // blanked value to every listener; the rest must not get this one after it.
            if (state.retirements !== retirements && state.lastValue !== value) {
                return;
            }

            fanValue([callback], value);
        }
    } else {
        deferredNotifications.add(state);
    }
};

/**
 * Run `apply` with value callbacks held, then notify each subscription whose value
 * moved — once, with its final value. Every value is committed before any callback
 * runs, so a listener reading a sibling query never sees it a frame behind.
 */
export const withDeferredNotifications = (apply: () => void, live: () => boolean = () => true): void => {
    const moved = new Set<SubscriptionState | (() => void)>();

    deferredNotifications = moved;

    try {
        apply();
    } finally {
        deferredNotifications = undefined;

        const pending = [...moved].map((item) => (typeof item === "function" ? item : heldValueNotification(item)));

        for (const notify of pending) {
            // A callback that closed the client ends the batch, as a closed socket ends a stream of frames.
            if (!live()) {
                break;
            }

            try {
                notify();
            } catch {
                /* user callback threw — ignore */
            }
        }
    }
};

/**
 * Display `base` through the subscription's pending optimistic layers. The caller names the
 * base, so a frame that has just committed its payload folds that payload, not whatever
 * `serverBase` holds now.
 */
export const refoldSubscription = (state: SubscriptionState, base: unknown): void => {
    notifySubscription(state, foldOptimistic(base, state.optimisticLayers));
    // After the value, and not conditional on it moving: a frame equal to the cached value changes where the value came from only.
    notifyProvenance(state);
};

/** The settle handle returned by {@link applyOptimisticLayer}. */
export interface OptimisticLayerHandle {
    /**
     * Success: record the CDC `commitCursor` the write landed at. If a server
     * frame has already advanced `serverCursor` to it, the layer is dropped now;
     * otherwise it is dropped when such a frame arrives ({@link dropConfirmedLayers}).
     * A `undefined` cursor (CDC-off shard / no echo) drops the layer immediately —
     * the degraded fallback to one-shot behaviour.
     */
    confirm: (commitCursor: number | undefined) => void;

    /**
     * Failure: remove the layer and re-fold the remainder so the bad value
     * disappears. Idempotent, and it re-folds even when the layer is already
     * gone — a write handed to a durable outbox has its layer dropped
     * (`confirm(undefined)`) at enqueue time while the value stays on screen, so
     * the later rejection has nothing left to remove and the re-fold is the only
     * thing that takes the rejected value off the screen.
     */
    rollback: () => void;
}

/**
 * Apply one per-call optimistic transform to a subscription as a rebaseable
 * layer, returning a settle handle (or `undefined` if the transform threw,
 * leaving the state untouched).
 */
export const applyOptimisticLayer = (state: SubscriptionState, optimistic: (current: unknown) => unknown): OptimisticLayerHandle | undefined => {
    let next: unknown;

    try {
        // Same input as the historical one-shot path: the current displayed value
        // (serverBase already folded through any prior layers).
        next = optimistic(state.lastValue);
    } catch {
        return undefined;
    }

    const layer: OptimisticLayer = { id: Symbol("optimistic"), transform: optimistic };
    let rolledBack = false;

    state.optimisticLayers.push(layer);
    notifySubscription(state, next);

    const remove = (): boolean => {
        const index = state.optimisticLayers.findIndex((entry) => entry.id === layer.id);

        if (index === -1) {
            return false;
        }

        state.optimisticLayers.splice(index, 1);

        return true;
    };

    const refold = (): void => {
        refoldSubscription(state, state.serverBase);
    };

    return {
        confirm: (commitCursor) => {
            if (commitCursor === undefined) {
                // No server cursor to gate on (CDC off): drop the layer but DON'T
                // re-fold. `confirm` runs on SUCCESS, so the displayed optimistic
                // value reflects the write that just committed — re-folding here
                // would revert it to the pre-write `serverBase` (a visible regress
                // of a successful write) until the authoritative frame, which
                // supersedes it shortly. The failure path (`rollback`) is the one
                // that re-folds to drop a bad value.
                remove();

                return;
            }

            layer.commitCursor = commitCursor;
            acknowledgements += 1;
            layer.acknowledgedAt = acknowledgements;

            // A confirming (or later) frame already advanced past the commit cursor,
            // so the write is already in `serverBase` — drop the overlay now.
            if (state.serverCursor !== undefined && state.serverCursor >= commitCursor && remove()) {
                refold();
            }
        },
        rollback: () => {
            if (rolledBack) {
                return;
            }

            rolledBack = true;
            remove();
            // Unconditional: `remove()` returning false means the layer was
            // already dropped (a confirming frame, or the outbox's enqueue-time
            // `confirm(undefined)`) while its value is still what the subscriber
            // sees. Re-folding from `serverBase` is what actually reverts it.
            refold();
        },
    };
};

/**
 * On a server `data`/`delta` frame at `cursor`, drop every optimistic layer whose
 * write has committed at or before it (its effect is now in `serverBase`).
 * Returns `true` if any layer was removed. Layers with no `commitCursor` yet
 * (still queued/in-flight) are kept so their overlay survives the frame.
 */
export const dropConfirmedLayers = (state: SubscriptionState, cursor: number | undefined): boolean => {
    if (cursor === undefined || state.optimisticLayers.length === 0) {
        return false;
    }

    const before = state.optimisticLayers.length;

    // eslint-disable-next-line no-param-reassign -- in-place update of the shared subscription state
    state.optimisticLayers = state.optimisticLayers.filter((layer) => layer.commitCursor === undefined || layer.commitCursor > cursor);

    return state.optimisticLayers.length !== before;
};

/**
 * On a polled snapshot, drop every layer whose write was acknowledged at or
 * before `mark`, the acknowledgement sampled before the poll was sent. A poll
 * carries no cursor for {@link dropConfirmedLayers} to compare, but a snapshot
 * read after the RPC resolved includes the write. A layer acknowledged after the
 * send is kept: the snapshot may predate its commit.
 */
export const dropAcknowledgedLayers = (state: SubscriptionState, mark: number): void => {
    if (state.optimisticLayers.length === 0) {
        return;
    }

    // eslint-disable-next-line no-param-reassign -- in-place update of the shared subscription state
    state.optimisticLayers = state.optimisticLayers.filter((layer) => layer.acknowledgedAt === undefined || layer.acknowledgedAt > mark);
};

/**
 * Unwind a LIFO stack of optimistic-update rollbacks, most-recent first, so a
 * stacked update on the same subscription restores the immediately-prior value
 * rather than clobbering a newer still-pending optimistic value.
 */
export const rollbackOptimistic = (optimisticRollbacks: (() => void)[]): void => {
    for (let index = optimisticRollbacks.length - 1; index >= 0; index -= 1) {
        optimisticRollbacks[index]?.();
    }
};
