import type { ArgsOf, FunctionReference, LunoraClient, ReturnOf, SubscriptionAnswerCallback, SubscriptionErrorCallback, Unsubscribe } from "@lunora/client";
import type { QuerySource, QueryValue } from "@lunora/client/query";
import { createQuerySubscription } from "@lunora/client/query";
import type { Readable } from "svelte/store";
import { readable } from "svelte/store";

import { isBrowser } from "../../../shared/is-browser";
import { getLunoraClient } from "./context";
import { isFunctionReference } from "./is-function-reference";
import { subscribeReactiveArgs } from "./subscribe-reactive-args";
import withSource from "./with-source";

/** Query args, the skip sentinel, or a reactive (`Readable`) source of either. */
export type ReactiveArgs<F extends FunctionReference> = ArgsOf<F> | "skip" | Readable<ArgsOf<F> | "skip">;

/**
 * Options accepted by {@link query}.
 *
 * `source` is `"network"` (the default: unchanged), `"local"` or `"local-then-network"`, read once when the store is
 * created. The local modes read the rows the client mirrored into its local replica (the `localReplica` client option) and
 * show **confirmed server state only**: an optimistic write appears after the frame that confirms it, and a write made
 * offline not until reconnect. The subscription stays open in both so the replica keeps up with the server, and the rows
 * come back in no guaranteed order, with a boolean as `0`/`1` and a nested object or array as JSON text (see
 * `LocalRowsOf`). `"local"` never returns the network value and `"local-then-network"` returns the local rows until the
 * network value arrives. A client without a replica, and every server render, read no local rows. The replica holds one
 * argument set per function, and a query that has only ever returned no rows has no table yet, which reads as `undefined`.
 */
export interface QueryStoreOptions<S extends QuerySource = "network"> {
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

    /** Called when the underlying subscription reports an error. */
    onError?: SubscriptionErrorCallback;

    /** Route to a specific shard when the target function is `.shardBy(...)`-partitioned. */
    shardKey?: string;

    /** Where the store reads its value from. */
    source?: S;
}

/**
 * The shape held by a {@link query} store: the latest server value (`undefined`
 * until the first response lands, mirroring React's `useQuery`), or the local rows for `source`.
 */
export type QueryStore<F extends FunctionReference, S extends QuerySource = "network"> = Readable<QueryValue<ReturnOf<F>, S> | undefined>;

/**
 * Open a live query as a Svelte readable store. Read it with the `$store`
 * idiom in a component (`{$messages}`) and it stays current: a WS subscription
 * attaches the moment the store gains its first subscriber and the value
 * re-emits on every server delta — the Svelte equivalent of React's `useQuery`.
 *
 * The subscription is opened lazily (inside `readable`'s start callback, on the
 * first `$`-read / `.subscribe()`) and only in the browser — a server render
 * reads the store's `undefined` seed and opens nothing. It is torn down by the
 * returned stop function when the last subscriber goes away — so a store that's
 * never read opens no socket, and a component that unmounts releases its
 * subscription. Sharing one
 * store across several components shares a single underlying subscription
 * (the `LunoraClient` de-dupes by `(fn, args, shardKey)`).
 *
 * Pass `"skip"` as `args` to keep the store connected but the subscription
 * dormant (the value stays `undefined`, no socket opens) — useful for a query
 * gated on auth or a route param, matching React/Vue/Solid's `useQuery`.
 *
 * Pass `client` explicitly, or omit it to resolve the ambient client published
 * by `setLunoraClient` (which must therefore be called during component init,
 * before this runs).
 *
 * `args` may also be a `Readable` store (wrap runes state with `toStore` or
 * `derived`): each emission tears down the previous subscription, resets the
 * value to `undefined`, and opens a fresh one against the new args — the Svelte
 * counterpart of Vue's `MaybeRefOrGetter` args. An emission of `"skip"` tears down without
 * re-opening and resets the value to `undefined`.
 */
export function query<F extends FunctionReference, S extends QuerySource = "network">(
    function_: F,
    args: ReactiveArgs<F>,
    options?: QueryStoreOptions<S>,
): QueryStore<F, S>;
export function query<F extends FunctionReference, S extends QuerySource = "network">(
    client: LunoraClient,
    function_: F,
    args: ReactiveArgs<F>,
    options?: QueryStoreOptions<S>,
): QueryStore<F, S>;
export function query<F extends FunctionReference, S extends QuerySource = "network">(
    clientOrFunction: LunoraClient | F,
    functionOrArguments: F | ReactiveArgs<F>,
    argumentsOrOptions?: QueryStoreOptions<S> | ReactiveArgs<F>,
    maybeOptions?: QueryStoreOptions<S>,
): QueryStore<F, S> {
    // Resolve the overload: when the first arg is a function reference (carries
    // `__lunoraRef`), the ambient context client is used; otherwise the explicit
    // client was passed first.
    const hasExplicitClient = !isFunctionReference(clientOrFunction);
    const client = hasExplicitClient ? clientOrFunction : getLunoraClient();
    const functionRef = (hasExplicitClient ? functionOrArguments : clientOrFunction) as F;
    const args = (hasExplicitClient ? argumentsOrOptions : functionOrArguments) as ReactiveArgs<F>;
    const options = (hasExplicitClient ? maybeOptions : (argumentsOrOptions as QueryStoreOptions<S> | undefined)) ?? {};

    const sourced = withSource(client, functionRef, options);
    const network = readable<ReturnOf<F> | undefined>(undefined, (set) => {
        // Server-render guard. Svelte's server runtime resolves `{$store}` by
        // calling `subscribe_to_store`, so this start callback *does* run during
        // `render()` — the store is not inert on the server. Opening there is a
        // socket per rendered request against a client whose URL does not resolve
        // server-side, and with an empty/relative URL the very first subscribe
        // throws synchronously out of the render. Hold `undefined` until hydration.
        if (!isBrowser()) {
            return () => {};
        }

        // The shared `@lunora/client/query` state machine owns the subscribe +
        // cleanup: it replays the last value synchronously when one exists and
        // pushes every subsequent delta into the store, and its returned teardown
        // is the store's stop callback, so the WS subscription closes when the
        // last `$`-reader detaches.
        const open = (resolved: ArgsOf<F> | "skip"): Unsubscribe => {
            // The previous args' value must not render under the new args until
            // the new subscription's first frame lands.
            set(undefined);

            // Read once per attachment: the network subscription and the mirror below are made with this object.
            const attachment = { keepWarmMs: options.keepWarmMs, shardKey: options.shardKey };
            const unsubscribe = createQuerySubscription<F>(
                client,
                functionRef,
                resolved,
                {
                    onAnswered: options.onAnswered,
                    onData: (value: ReturnOf<F>) => {
                        set(value);
                    },
                    onError: options.onError,
                    // `args === "skip"` short-circuits inside the shared helper and
                    // fires this reset — clear any prior value so a store that flips
                    // to `"skip"` does not retain stale data.
                    onReset: () => {
                        set(undefined);
                    },
                },
                attachment,
            );
            // The mirror opts in after the network subscription, with the same resolved args and the same attachment.
            const stopLocal = sourced.watch(resolved as Record<string, unknown> | "skip", attachment);

            return () => {
                unsubscribe();
                stopLocal();
            };
        };

        return subscribeReactiveArgs<ArgsOf<F> | "skip">(args, open);
    });

    return sourced.read(network) as QueryStore<F, S>;
}
