import type { ArgsOf, FunctionReference, LunoraClient, ReturnOf, SubscriptionAnswerCallback, SubscriptionErrorCallback, Unsubscribe } from "@lunora/client";
import type { QuerySource, QueryValue } from "@lunora/client/query";
import { createQuerySubscription } from "@lunora/client/query";
import { getCatalogEntry, LunoraError } from "@lunora/errors";
import type { Readable } from "svelte/store";
import { readable, writable } from "svelte/store";

import { isBrowser } from "../../../shared/is-browser";
import { getLunoraClient } from "./context";
import { isFunctionReference } from "./is-function-reference";
import type { ReactiveArgs } from "./query";
import { subscribeReactiveArgs } from "./subscribe-reactive-args";
import withSource from "./with-source";

interface SubscriptionStoreOptions<S extends QuerySource = "network"> {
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

    onError?: SubscriptionErrorCallback;
    shardKey?: string;

    /**
     * Where `data` reads its value from; see `QueryStoreOptions.source`. `error` is always the subscription's. A subscription error clears the network value, not the replica's rows: with a local source `data` keeps showing the rows the server last confirmed, as `useQuery` keeps its last value.
     */
    source?: S;
}

interface SubscriptionHandle<T> {
    /** Svelte readable store of the latest server-pushed value (`undefined` until the first push). */
    data: Readable<T | undefined>;
    /** Svelte readable store of the latest subscription error (`undefined` when healthy). */
    error: Readable<Error | undefined>;
}

/**
 * Create a pair of Svelte readable stores that open a live subscription
 * against the Lunora backend. `data` updates on every server push; `error`
 * captures the last subscription error. Both stores are lazy: the
 * subscription opens on the first browser-side subscriber to `data` and tears
 * down when it stops. A server render subscribes too (svelte resolves `{$store}`
 * that way) and opens nothing.
 *
 * Passing `"skip"` as `args` keeps the stores connected but the subscription
 * dormant (`data` stays `undefined`). Pass an explicit `client` as the first
 * argument to bypass the ambient context (useful in tests).
 *
 * `args` may also be a `Readable` store: each emission tears down the previous
 * subscription, resets `data` to `undefined`, and opens a fresh one; a `"skip"`
 * emission tears down without re-opening.
 */
function subscription<F extends FunctionReference, S extends QuerySource = "network">(
    function_: F,
    args: ReactiveArgs<F>,
    options?: SubscriptionStoreOptions<S>,
): SubscriptionHandle<QueryValue<ReturnOf<F>, S>>;
function subscription<F extends FunctionReference, S extends QuerySource = "network">(
    client: LunoraClient,
    function_: F,
    args: ReactiveArgs<F>,
    options?: SubscriptionStoreOptions<S>,
): SubscriptionHandle<QueryValue<ReturnOf<F>, S>>;
function subscription<F extends FunctionReference, S extends QuerySource = "network">(
    clientOrFunction: F | LunoraClient,
    functionOrArgs: F | ReactiveArgs<F>,
    argsOrOptions?: SubscriptionStoreOptions<S> | ReactiveArgs<F>,
    maybeOptions?: SubscriptionStoreOptions<S>,
): SubscriptionHandle<QueryValue<ReturnOf<F>, S>> {
    // Resolve overloads: when the second argument is a FunctionReference, the
    // first must be an explicit LunoraClient; otherwise use the ambient context.
    const hasExplicitClient = !isFunctionReference(clientOrFunction);
    const client = hasExplicitClient ? clientOrFunction : getLunoraClient();
    const functionRef = (hasExplicitClient ? functionOrArgs : clientOrFunction) as F;
    const args = (hasExplicitClient ? argsOrOptions : functionOrArgs) as ReactiveArgs<F>;
    const options = (hasExplicitClient ? maybeOptions : (argsOrOptions as SubscriptionStoreOptions<S> | undefined)) ?? {};

    const { onError } = options;

    // A writable error store that the data store's start/stop callback pushes into.
    const errorStore = writable<Error | undefined>();
    const sourced = withSource(client, functionRef, options);

    const data = readable<ReturnOf<F> | undefined>(undefined, (set) => {
        // Server-render guard: svelte's server runtime subscribes to `{$store}`
        // during `render()`, so this start callback runs on the server too. See
        // `query.ts` for why opening there is wrong (and, on a relative-URL
        // client, throws out of the render).
        if (!isBrowser()) {
            return () => {};
        }

        // `createQuerySubscription` owns the `"skip"` sentinel: on skip it fires
        // `onReset` (clearing `data`) and returns a no-op teardown without opening
        // a socket — so the reset path below is reachable, unlike a local early
        // return that would make it dead code.
        const open = (resolved: ArgsOf<F> | "skip"): Unsubscribe => {
            // Each emission starts from a clean slate: drop the value and error
            // the previous args produced before opening the new subscription.
            set(undefined);
            errorStore.set(undefined);

            // Read once per attachment: the network subscription and the mirror below are made with this object.
            const attachment = { keepWarmMs: options.keepWarmMs, shardKey: options.shardKey };
            const unsubscribe = createQuerySubscription(
                client,
                functionRef,
                resolved,
                {
                    onAnswered: options.onAnswered,
                    onData: (value: ReturnOf<F>) => {
                        set(value);
                        errorStore.set(undefined);
                    },
                    onError: (subscriptionError) => {
                        // Preserve the server-supplied `code` (matching Vue/Solid's
                        // subscription primitives) so consumers can branch on it.
                        // The wire carries no status; passing one keeps this rebuild from warning about the code.
                        const error = Object.assign(
                            subscriptionError.code === undefined
                                ? new Error(subscriptionError.message)
                                : new LunoraError(subscriptionError.code, subscriptionError.message, {
                                      status: getCatalogEntry(subscriptionError.code)?.status ?? 500,
                                  }),
                            subscriptionError.why === undefined ? {} : { why: subscriptionError.why },
                        );

                        // Rows of a refused subscription must not stay on screen; a local source falls back to the replica's.
                        set(undefined);
                        errorStore.set(error);
                        onError?.(subscriptionError);
                    },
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

        const stopArgs = subscribeReactiveArgs<ArgsOf<F> | "skip">(args, open);

        return () => {
            stopArgs();
            errorStore.set(undefined);
        };
    });

    return {
        data: sourced.read(data) as Readable<QueryValue<ReturnOf<F>, S> | undefined>,
        error: { subscribe: errorStore.subscribe },
    };
}

export type { SubscriptionHandle, SubscriptionStoreOptions };
export { subscription };
