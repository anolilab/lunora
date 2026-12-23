"use client";

import type { ArgsOf, FunctionReference, ReturnOf } from "@lunora/client";
import { useSuspenseQuery as useTanStackSuspenseQuery } from "@tanstack/react-query";

import { getSubscriptionRegistry, keepClientSharing, lunoraQueryKeyFromArgsKey } from "./cache";
import { useLunora, useLunoraQueryClient } from "./lunora-provider";
import useQuerySubscription from "./query-core";
import { stableWireKey } from "./query-key";
import type { UseQueryOptions } from "./types";

/**
 * Subscribe to a server query inside a `<Suspense>` boundary.
 *
 * Unlike `useQuery` the value is never `undefined`: the component suspends
 * until the query's first value lands (the durable read cache when it already
 * holds one, otherwise the server's snapshot) and renders only with data. A
 * failed first fetch throws to the nearest error boundary.
 *
 * It shares `useQuery`'s TanStack cache entry and WebSocket subscription —
 * same query key, same registry — so mixing the two on one query costs one
 * subscription, and pushes keep the value current once it has rendered.
 *
 * There is no `"skip"`: a query that may not run is `useQuery`'s job, since a
 * suspending hook has no value to return for it.
 */
const useSuspenseQuery = <F extends FunctionReference>(function_: F, args: ArgsOf<F>, options: UseQueryOptions = {}): ReturnOf<F> => {
    const client = useLunora();
    const queryClient = useLunoraQueryClient();
    const { keepWarmMs, onAnswered, onError, shardKey } = options;
    const argsRecord = args as Record<string, unknown>;
    const argsKey = stableWireKey(argsRecord);
    const queryKey = lunoraQueryKeyFromArgsKey(function_.__lunoraRef, argsKey, shardKey);

    // The durable read cache loads asynchronously on construction, and a peek before it finishes
    // would miss a value it is about to hold. Until then the snapshot below waits for it instead.
    const hydratedData = client.isReady ? (client.peekHydratedQueryByKey(function_.__lunoraRef, argsKey, shardKey) as ReturnOf<F> | undefined) : undefined;

    // A warm or preloaded subscription holds the value in memory, and the hydrated entry was taken when it opened. Only an
    // answered one counts: an open subscription that holds nothing yet is not a value, and this component must still suspend.
    // Nor is one a `resnapshot` marked stale: a joining consumer waits for its replacement, as on the subscription path.
    const held = hydratedData === undefined ? client.peekActiveQuerySnapshot(function_.__lunoraRef, argsRecord, shardKey) : undefined;
    const cachedData = held?.answered === true && !held.awaitingSnapshot ? (held.value as ReturnOf<F> | undefined) : hydratedData;

    /* eslint-disable @tanstack/query/exhaustive-deps -- client and queryClient are provider-stable and not serializable, so neither can be a queryKey member; queryKey is this key */
    const { data } = useTanStackSuspenseQuery<ReturnOf<F>>(
        {
            initialData: cachedData,
            queryFn: async ({ signal }) => {
                await client.whenReady();

                // `initialData` above could not see the durable cache if it was still loading at first render.
                const hydrated = client.peekHydratedQueryByKey(function_.__lunoraRef, argsKey, shardKey) as ReturnOf<F> | undefined;

                // `waitForPush: false`: never wait for a push. This component's subscription attaches
                // in an effect, and a suspended component never commits one, so on a cold
                // mount nothing would push. A push that lands during the fetch still wins.
                return (
                    hydrated ??
                    getSubscriptionRegistry(client).liveValue(queryClient, queryKey, signal, {
                        fetch: async () => client.query<F>(function_, argsRecord as ArgsOf<F>, { shardKey }),
                        waitForPush: false,
                    })
                );
            },
            queryKey,
            // Lunora is push-driven: once the first value resolves, the WS owns freshness.
            staleTime: Number.POSITIVE_INFINITY,
            structuralSharing: keepClientSharing,
        },
        queryClient,
    );
    /* eslint-enable @tanstack/query/exhaustive-deps */

    useQuerySubscription({
        args: argsRecord,
        argsKey,
        client,
        function_,
        keepWarmMs,
        onAnswered,
        onError,
        queryClient,
        queryKey,
        shardKey,
        skipped: false,
    });

    return data;
};

export default useSuspenseQuery;
