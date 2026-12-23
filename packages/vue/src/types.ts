import type { SubscriptionAnswerCallback, SubscriptionErrorCallback } from "@lunora/client";
import type { QuerySource } from "@lunora/client/query";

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
     * Called each time the server answers the query, a `resume` or `settled` that changes no value included, with
     * `ok: false` for a refusal. See the `onAnswered` option of `LunoraClient.subscribe`.
     */
    onAnswered?: SubscriptionAnswerCallback;

    /**
     * Called when the server pushes a subscription-scoped error (an RLS denial, a
     * query that starts failing server-side). Without a handler such an error has
     * nowhere to go and the ref simply freezes at its last good value.
     */
    onError?: SubscriptionErrorCallback;

    /** Route to a specific shard when the target function is `.shardBy(...)`-partitioned. */
    shardKey?: string;
}

/**
 * {@link UseQueryOptions} plus where the composable reads its value from.
 *
 * `source` is `"network"` (the default: unchanged), `"local"` or `"local-then-network"`, read once in `setup()`. The
 * local modes read the rows the client mirrored into its local replica (the `localReplica` client option) and show
 * **confirmed server state only**: an optimistic write appears after the frame that confirms it, and a write made
 * offline not until reconnect. The subscription stays open in both so the replica keeps up with the server, and the
 * rows come back in no guaranteed order, with a boolean as `0`/`1` and a nested object or array as JSON text (see
 * `LocalRowsOf`). A client without a replica, and every server render, read no local rows.
 */
export interface UseQuerySourceOptions<S extends QuerySource = QuerySource> extends UseQueryOptions {
    source?: S;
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
    type SubscriptionAnswer,
    type SubscriptionAnswerCallback,
    type SubscriptionError,
    type SubscriptionErrorCallback,
    type Unsubscribe,
    type User,
} from "@lunora/client";
export { type PaginationResult, type PaginationStatus } from "@lunora/client/pagination";
export type { LocalRow, LocalRowsOf, LocalValue, QuerySource, QueryValue } from "@lunora/client/query";
