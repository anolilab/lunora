import type { ArgsOf, FunctionReference, ReturnOf } from "@lunora/client";
import type { QuerySource, QueryValue } from "@lunora/client/query";
import { createQuerySubscription } from "@lunora/client/query";
import { getCatalogEntry, LunoraError } from "@lunora/errors";
import { stableWireKey } from "@lunora/wire";
import type { MaybeRefOrGetter, Ref } from "vue";
import { onScopeDispose, ref, shallowRef, toValue, watch } from "vue";

import { isBrowser } from "../../../shared/is-browser";
import { useLunora } from "./lunora-provider";
import type { UseQuerySourceOptions } from "./types";
import withSource from "./with-source";

interface UseSubscriptionResult<T> {
    data: Ref<T | undefined>;
    error: Ref<Error | undefined>;
}

/**
 * Subscribe to a reactive server push stream. Returns `{ data, error }` refs
 * that update whenever the server emits a new value. Passing `"skip"` as `args`
 * (or a ref/getter that resolves to `"skip"`) tears down the subscription
 * without unmounting.
 *
 * Unlike `useQuery`, which tracks the full reactive cache, `useSubscription`
 * owns a single lightweight subscription and is suitable for ephemeral,
 * high-frequency streams.
 *
 * `source` is `"network"` (the default), `"local"` or `"local-then-network"`, with the semantics documented on
 * `useQuery`: `data` is then the client's local replica rows for the query, or those rows until the network value
 * arrives. `error` is always the subscription's. A subscription error clears the network value, not the replica's rows:
 * with a local source `data` keeps showing the rows the server last confirmed, as `useQuery` keeps its last value.
 */
const useSubscription = <F extends FunctionReference, S extends QuerySource = "network">(
    function_: F,
    args: MaybeRefOrGetter<ArgsOf<F> | "skip">,
    options: UseQuerySourceOptions<S> = {},
): UseSubscriptionResult<QueryValue<ReturnOf<F>, S>> => {
    const client = useLunora();
    // `shallowRef`: every push replaces the value wholesale, and a deep `ref`
    // would proxy the payload so each nested read in a render pays a proxy trap.
    const data = shallowRef<ReturnOf<F> | undefined>(undefined) as Ref<ReturnOf<F> | undefined>;
    const error = ref<Error | undefined>(undefined);
    const sourced = withSource(client, function_, options, data);

    // Keyed on the args' CONTENT (`stableWireKey`), not object identity — a
    // getter that re-runs and produces equal args must not tear the live
    // subscription down and re-snapshot. See `use-query`.
    watch(
        () => stableWireKey(toValue(args)),
        (_key, _previousKey, onCleanup) => {
            const currentArgs = toValue(args);

            // Each args generation starts clean: the previous args' value must not
            // render under the new args until the new subscription's first frame.
            data.value = undefined;
            error.value = undefined;

            if (currentArgs === "skip") {
                // Reads nothing: the mirror's rows reset and nothing opts in.
                onCleanup(sourced.watch("skip", {}));

                return;
            }

            // Client-only: an `immediate: true` watcher fires once during
            // `renderToString` with no unmount to run `onCleanup` (see
            // `use-presence.ts`'s guard rationale) — skip the subscription
            // server-side and leave `data`/`error` at their inert initial values.
            if (!isBrowser()) {
                return;
            }

            const attachment = { keepWarmMs: options.keepWarmMs, shardKey: options.shardKey };
            const unsubscribe = createQuerySubscription(
                client,
                function_,
                currentArgs,
                {
                    onAnswered: options.onAnswered,
                    onData: (value: ReturnOf<F>) => {
                        data.value = value;
                        error.value = undefined;
                    },
                    onError: (subscriptionError) => {
                        // Preserve the server-supplied `code` so consumers of the
                        // `error` ref can branch on the error kind (UNAUTHORIZED
                        // vs NOT_FOUND, …) instead of only seeing a flat message.
                        // The wire carries no status; passing one keeps this rebuild from warning about the code.
                        error.value = Object.assign(
                            subscriptionError.code === undefined
                                ? new Error(subscriptionError.message)
                                : new LunoraError(subscriptionError.code, subscriptionError.message, {
                                      status: getCatalogEntry(subscriptionError.code)?.status ?? 500,
                                  }),
                            subscriptionError.why === undefined ? {} : { why: subscriptionError.why },
                        );
                        data.value = undefined;
                        // `UseQueryOptions.onError` is part of this composable's
                        // surface; forward the raw wire error (code included) so a
                        // caller that only passes a handler still sees the failure.
                        options.onError?.(subscriptionError);
                    },
                    onReset: () => {
                        data.value = undefined;
                    },
                },
                attachment,
            );

            onCleanup(unsubscribe);
            // The mirror opts in after the network subscription and is told the same resolved args.
            onCleanup(sourced.watch(currentArgs as Record<string, unknown>, attachment));
        },
        { immediate: true },
    );

    onScopeDispose(() => {
        data.value = undefined;
        error.value = undefined;
    });

    return { data: sourced.read as Ref<QueryValue<ReturnOf<F>, S> | undefined>, error };
};

export type { UseSubscriptionResult };
export { useSubscription };
