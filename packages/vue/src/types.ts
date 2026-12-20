import type { SubscriptionErrorCallback } from "@lunora/client";

/** Options shared by the live-query composables. */
export interface UseQueryOptions {
    /**
     * How long (ms) the query stays subscribed, holding its latest value, after the last consumer of
     * it goes away. Attaching again inside the window shows the held value at once, as `complete`, with
     * no new subscribe. Overrides the client's `keepWarmMs`; the longest window any consumer of the
     * same query asked for wins. `0` unsubscribes at once.
     */
    keepWarmMs?: number;

    /**
     * Called when the server pushes a subscription-scoped error (an RLS denial, a
     * query that starts failing server-side). Without a handler such an error has
     * nowhere to go and the ref simply freezes at its last good value.
     */
    onError?: SubscriptionErrorCallback;

    /** Route to a specific shard when the target function is `.shardBy(...)`-partitioned. */
    shardKey?: string;
}

/** Options for `useQueryProvenance`. */
export interface UseQueryProvenanceOptions {
    /** Route to a specific shard when the target function is `.shardBy(...)`-partitioned. */
    shardKey?: string;
}

export {
    type ArgsOf,
    type FunctionReference,
    type LunoraClient,
    type MutationCallOptions,
    type OptimisticLocalStore,
    type OptimisticUpdate,
    type Preloaded,
    type QueryProvenance,
    type ReturnOf,
    type SubscriptionError,
    type SubscriptionErrorCallback,
    type Unsubscribe,
    type User,
} from "@lunora/client";
export { type PaginationResult, type PaginationStatus } from "@lunora/client/pagination";
