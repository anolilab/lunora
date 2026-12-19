import type { QueryProvenance } from "./types";

/** Nothing held: never answered, or blanked by a cold reconnect, an identity change or a revoked cache seed. */
export const LOADING: QueryProvenance = Object.freeze({ status: "loading" });

/** Answered by a server frame this session. */
export const COMPLETE: QueryProvenance = Object.freeze({ status: "complete" });

/**
 * The slice of a subscription's state its provenance is derived from. Narrower than
 * `SubscriptionState` so the derivation needs no import of it, which would be a cycle.
 */
export interface ProvenanceSource {
    cachedAt?: number;
    confirmed?: boolean;
    provenance?: QueryProvenance;
    readonly provenanceCallbacks: Set<(provenance: QueryProvenance) => void>;
    serverBase: unknown;
    serverBaseCommitted?: boolean;
}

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

    state.provenanceCallbacks.add(callback);
    // eslint-disable-next-line no-param-reassign -- in-place update of the shared subscription state
    state.provenance = current;

    try {
        callback(current);
    } catch {
        /* user callback threw — ignore */
    }
};
