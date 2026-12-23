import type { ArgsOf, FunctionReference, ReturnOf } from "@lunora/client";
import type { QuerySource, QueryValue } from "@lunora/client/query";
import { createQuerySubscription } from "@lunora/client/query";
import { getCatalogEntry, LunoraError } from "@lunora/errors";
import type { Accessor } from "solid-js";
import { createSignal } from "solid-js";

import { useLunora } from "./context";
import type { CreateQuerySourceOptions } from "./create-query";
import { trackedArgsEffect } from "./reactive-args";
import withSource from "./with-source";

interface CreateSubscriptionResult<T> {
    data: Accessor<T | undefined>;
    error: Accessor<Error | undefined>;
}

/**
 * Subscribe to a reactive server push stream. Returns `{ data, error }`
 * accessors that update whenever the server emits. Passing `"skip"` as `args`
 * (or an accessor that resolves to `"skip"`) tears down the subscription.
 *
 * `onError` mirrors the other adapters' subscription primitives: it receives the
 * raw wire-level subscription error (code included) alongside the normalised
 * `error` accessor.
 *
 * `source` is `"network"` (the default), `"local"` or `"local-then-network"`, with the semantics documented on
 * `createQuery`: `data` is then the client's local replica rows for the query, or those rows until the network value
 * arrives. `error` is always the subscription's. A subscription error clears the network value, not the replica's rows:
 * with a local source `data` keeps showing the rows the server last confirmed, as `useQuery` keeps its last value.
 */
const createSubscription = <F extends FunctionReference, S extends QuerySource = "network">(
    function_: F,
    args: ArgsOf<F> | "skip" | Accessor<ArgsOf<F> | "skip">,
    options: CreateQuerySourceOptions<S> = {},
): CreateSubscriptionResult<QueryValue<ReturnOf<F>, S>> => {
    const client = useLunora();

    const [data, setData] = createSignal<ReturnOf<F> | undefined>(undefined);
    const [error, setError] = createSignal<Error | undefined>(undefined);

    const resolveArgs = typeof args === "function" ? (args as Accessor<ArgsOf<F> | "skip">) : () => args;
    const sourced = withSource(client, function_, options, data);

    trackedArgsEffect(resolveArgs, (currentArgs) => {
        // Each args generation starts clean: the previous args' value must not
        // render under the new args until the new subscription's first frame.
        setData(() => undefined);
        setError(() => undefined);

        if (currentArgs === "skip") {
            return sourced.watch("skip", {});
        }

        const attachment = { keepWarmMs: options.keepWarmMs, shardKey: options.shardKey };
        const unsubscribe = createQuerySubscription(
            client,
            function_,
            currentArgs,
            {
                onAnswered: options.onAnswered,
                onData: (value: ReturnOf<F>) => {
                    setData(() => value);
                    setError(() => undefined);
                },
                onError: (subscriptionError) => {
                    // Preserve the wire-level `code` the server attached (e.g.
                    // "auth-expired" vs "not-found") so callers can branch on it —
                    // a plain `new Error(message)` would discard it. When a code is
                    // present, surface a `LunoraError` (its `.code` is typed);
                    // otherwise fall back to a bare `Error`.
                    // The server's `why` explanation rides along the same way, as on the other adapters.
                    // The wire carries no status; passing one keeps this rebuild from warning about the code.
                    const normalized = Object.assign(
                        subscriptionError.code
                            ? new LunoraError(subscriptionError.code, subscriptionError.message, {
                                  status: getCatalogEntry(subscriptionError.code)?.status ?? 500,
                              })
                            : new Error(subscriptionError.message),
                        subscriptionError.why === undefined ? {} : { why: subscriptionError.why },
                    );

                    setError(() => normalized);
                    setData(() => undefined);
                    options.onError?.(subscriptionError);
                },
                onReset: () => {
                    setData(() => undefined);
                },
            },
            attachment,
        );

        // The mirror opts in after the network subscription and is told the same resolved args.
        const stopLocal = sourced.watch(currentArgs as Record<string, unknown>, attachment);

        return () => {
            stopLocal();
            unsubscribe();
        };
    });

    return { data: sourced.read as Accessor<QueryValue<ReturnOf<F>, S> | undefined>, error };
};

export type { CreateSubscriptionResult };
export { createSubscription };
