import type { SubscriptionState } from "./subscription";
import type { QueryProvenance } from "./types";

/** Nothing held: never answered, or blanked by a cold reconnect, an identity change or a revoked cache seed. */
export const LOADING: QueryProvenance = Object.freeze({ status: "loading" });

/** Answered by a server frame this session. */
export const COMPLETE: QueryProvenance = Object.freeze({ status: "complete" });

/** The slice of a subscription's state its provenance is derived from. */
export type ProvenanceSource = Pick<SubscriptionState, "cachedAt" | "confirmed" | "provenance" | "provenanceCallbacks" | "serverBase" | "serverBaseCommitted">;

/** Whether two provenances say the same thing: a derivation may return a fresh `cached` object for an unchanged answer. */
export const sameProvenance = (a: QueryProvenance | undefined, b: QueryProvenance): boolean =>
    a === b || (a?.status === b.status && (a.status !== "cached" || a.cachedAt === (b as { cachedAt?: number }).cachedAt));

/** A `cached` provenance for an entry with this timestamp, for a peek that has no subscription state to derive from. */
export const cachedProvenance = (cachedAt: number | undefined): QueryProvenance =>
    cachedAt === undefined ? { status: "cached" } : { cachedAt, status: "cached" };

/**
 * What `state` holds, and where it came from. The base, never `lastValue`: an optimistic overlay on a
 * subscription nothing has answered is not a value the server or the cache ever gave this client.
 * `serverBaseCommitted` keeps a server result that is itself `undefined` from reading as no value.
 *
 * Returns the previous object while the answer is unchanged, so a consumer can compare by identity.
 */
export const provenanceOf = (state: ProvenanceSource): QueryProvenance => {
    if (state.serverBase === undefined && state.serverBaseCommitted !== true) {
        return LOADING;
    }

    if (state.confirmed === true) {
        return COMPLETE;
    }

    const { cachedAt, provenance } = state;

    if (provenance?.status === "cached" && provenance.cachedAt === cachedAt) {
        return provenance;
    }

    return cachedProvenance(cachedAt);
};

/** Register `callback`, if there is one, on `state` and tell it, at once, where the value it was just handed came from. */
export const attachProvenance = (state: ProvenanceSource, callback: ((provenance: QueryProvenance) => void) | undefined): void => {
    if (callback === undefined) {
        return;
    }

    const current = provenanceOf(state);

    // The baseline is what the listeners already here last heard. A joiner moves it only when it is the
    // first: otherwise a change not yet emitted would find the baseline already at its value and never reach them.
    if (state.provenanceCallbacks.size === 0) {
        // eslint-disable-next-line no-param-reassign -- in-place update of the shared subscription state
        state.provenance = current;
    }

    state.provenanceCallbacks.set(callback, current);

    try {
        callback(current);
    } catch {
        /* user callback threw — ignore */
    }
};

/** Tell `state`'s provenance listeners where its value now comes from, if that moved since they last heard. */
export const emitProvenance = (state: ProvenanceSource): void => {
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
