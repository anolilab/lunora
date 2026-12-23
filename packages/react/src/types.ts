import type { OptimisticUpdate, SubscriptionAnswerCallback, SubscriptionError, SubscriptionErrorCallback, User } from "@lunora/client";
import type { AuthStatus } from "@lunora/client/auth";
import type { PaginationStatus } from "@lunora/client/pagination";
import type { QuerySource } from "@lunora/client/query";

export interface UseQueryOptions {
    /**
     * How long (ms) the query stays subscribed, holding its latest value, after the last component
     * reading it unmounts. Coming back inside the window shows the held value at once, as `complete`
     * for `useQueryProvenance`, with no new subscribe. Overrides the client's `keepWarmMs`; the
     * longest window any reader of the same query asked for wins. `0` unsubscribes at once. A reader's
     * window is taken when it attaches: changing it later does not re-subscribe, and applies to the
     * next reader that attaches.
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
     * nowhere to go and the hook's value simply freezes at its last good result.
     */
    onError?: SubscriptionErrorCallback;
    shardKey?: string;
}

export interface UseQueryProvenanceOptions {
    shardKey?: string;
}

/**
 * {@link UseQueryOptions} plus where `useQuery` reads its value from.
 *
 * `source` is `"network"` (the default: unchanged), `"local"` or `"local-then-network"`. The local modes read the
 * rows the client mirrored into its local replica (the `localReplica` client option), and show **confirmed
 * server state only**: an optimistic write appears after the frame that confirms it, and a write made offline not
 * until reconnect. The subscription stays open in both so the replica keeps up with the server, and the rows come
 * back in no guaranteed order, with a boolean as `0`/`1` and a nested object or array as JSON text (see `LocalRowsOf`).
 * A client without a replica, and every server render, read no local rows; neither does a query that has only ever returned no rows.
 */
export interface UseQuerySourceOptions<S extends QuerySource = QuerySource> extends UseQueryOptions {
    source?: S;
}

export interface UseMutationCallOptions<TCurrent = unknown, TValue = unknown, TArgs = unknown> {
    /**
     * Refuse rather than queue this write when the connection is down; see
     * `MutationCallOptions.onlineOnly`. For a function with a `v.sensitive` argument
     * the hook narrows this to `true`, since such a write is always online-only.
     */
    onlineOnly?: boolean;

    /**
     * Single-query shortcut forwarded to `client.mutation`: the transform is
     * layered onto the subscription registered under **this write's own**
     * `(reference, args, shardKey)` and nothing else. A `messages:send` mutation
     * and a `messages:list` query share neither, so for that shape — nearly every
     * shape — reach for {@link UseMutationCallOptions.optimisticUpdate}, whose
     * store names the query it patches.
     */
    optimistic?: (current: TCurrent | undefined) => TValue;

    /**
     * Convex-parity multi-query optimistic update forwarded to
     * `client.mutation`. Patches many subscribed queries at once via an
     * `OptimisticLocalStore`, rolled back atomically on failure.
     */
    optimisticUpdate?: OptimisticUpdate<TArgs>;
    shardKey?: string;
}

export interface UseSubscriptionResult<T> {
    data: T | undefined;
    error: Error | undefined;
}

export interface UsePaginatedQueryOptions {
    /** Page size for the first page (and the default for `loadMore`). */
    initialNumItems: number;

    /** Called when a page subscription (or its initial fetch) fails; also surfaced on `error`. */
    onError?: SubscriptionErrorCallback;
    shardKey?: string;
}

export interface UsePaginatedQueryResult<T> {
    /**
     * The last page failure, or `undefined`. A tail page that fails before its
     * first frame is dropped so `status` returns to `"CanLoadMore"` and
     * `loadMore` can retry it; the first page has nothing to fall back to and
     * stays `"LoadingFirstPage"` with this set. Cleared by the next successful
     * frame, by `loadMore`, or by an args change.
     */
    error: SubscriptionError | undefined;
    /** `true` while the first page or a `loadMore` page is in flight. */
    isLoading: boolean;
    /** Request the next page. A no-op unless `status === "CanLoadMore"`. */
    loadMore: (numberItems: number) => void;
    /** Flattened items across every loaded page, in order. */
    results: T[];
    status: PaginationStatus;
}

export interface UseInfiniteQueryOptions {
    /** Page size for the first page (and the default for `fetchNextPage`). */
    initialNumItems: number;

    /** Called when a page subscription (or its initial fetch) fails; also surfaced on `error`. */
    onError?: SubscriptionErrorCallback;
    shardKey?: string;
}

export interface UseInfiniteQueryResult<T> {
    /** The last page failure, or `undefined` — see `UsePaginatedQueryResult.error`. */
    error: SubscriptionError | undefined;
    /** Request the next page. A no-op unless `status === "CanLoadMore"`. */
    fetchNextPage: (numberItems?: number) => void;
    /** `true` when the loaded tail reports it can load another page. */
    hasNextPage: boolean;
    /** `true` while a `fetchNextPage` page (beyond the first) is in flight. */
    isFetchingNextPage: boolean;
    /** `true` while the first page is in flight. */
    isLoading: boolean;
    /** One inner array per loaded page, in order; unresolved pages are omitted. */
    pages: T[][];
    status: PaginationStatus;
}

export interface UseAuthResult {
    setToken: (token: string | null, subject: string | null) => void;

    /**
     * The resolved auth state. Branch on this, not on `user === null` — see the
     * contract in `@lunora/client/auth`; `user` is `null` both when signed out
     * and when a held credential's identity could not be resolved.
     */
    status: AuthStatus;
    token: string | null;
    user: User | null;
}

export {
    type ArgsOf,
    type AuthImpersonation,
    type AuthPage,
    type AuthSession,
    type AuthUser,
    type FunctionReference,
    type HttpStreamArgsOf,
    type HttpStreamChunkOf,
    type HttpStreamRef,
    type LunoraClient,
    type OptimisticLocalStore,
    type OptimisticUpdate,
    type Preloaded,
    type QueryProvenance,
    type ReturnOf,
    type SubscriptionAnswer,
    type SubscriptionAnswerCallback,
    type SubscriptionError,
    type SubscriptionErrorCallback,
    type User,
} from "@lunora/client";
export { type AuthStatus } from "@lunora/client/auth";
export { type PaginationResult, type PaginationStatus } from "@lunora/client/pagination";
export type { LocalRow, LocalRowsOf, LocalValue, QuerySource, QueryValue } from "@lunora/client/query";
