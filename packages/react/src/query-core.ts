"use client";

import type { FunctionReference, LunoraClient, SubscriptionAnswerCallback, SubscriptionErrorCallback } from "@lunora/client";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { RefObject } from "react";
import { useEffect, useRef } from "react";

import { getSubscriptionRegistry } from "./cache";
import useLatestCallback from "./use-latest-callback";

interface QuerySubscriptionInput {
    args: Record<string, unknown>;
    /** `stableWireKey(args)`, which the caller has already computed for the query key. */
    argsKey: string;
    client: LunoraClient;
    function_: FunctionReference;
    keepWarmMs: number | undefined;
    onAnswered: SubscriptionAnswerCallback | undefined;
    onError: SubscriptionErrorCallback | undefined;
    queryClient: QueryClient;
    queryKey: QueryKey;
    shardKey: string | undefined;
    skipped: boolean;
}

/**
 * Attach the shared WS subscription that pushes into a query's TanStack cache
 * entry, for as long as the calling component is mounted.
 *
 * The registry keys its attach on the serialized query key, so an inline
 * `onError`/`onAnswered` changing identity must not re-run the effect: a stable
 * wrapper is registered once and the latest handler is read through a ref.
 */
const useQuerySubscription = ({
    args,
    argsKey,
    client,
    function_,
    keepWarmMs,
    onAnswered,
    onError,
    queryClient,
    queryKey,
    shardKey,
    skipped,
}: QuerySubscriptionInput): RefObject<number | undefined> => {
    // The window each attach is made with, for the mirror of the same reader to attach with when it does.
    const attachedWindow = useRef<number | undefined>(undefined);
    // Content hash of the query identity: the effect re-attaches when it changes, not on a fresh
    // `function_`/`args` object. An absent shardKey stays distinct from every string, `""` included, as in the queryKey.
    const subscriptionKey = JSON.stringify([function_.__lunoraRef, argsKey, shardKey]);

    const stableOnAnswered = useLatestCallback(onAnswered);
    const stableOnError = useLatestCallback(onError);

    useEffect(() => {
        if (skipped) {
            return () => {};
        }

        attachedWindow.current = keepWarmMs;

        return getSubscriptionRegistry(client).attach(queryClient, queryKey, function_, args, shardKey, {
            keepWarmMs,
            onAnswered: stableOnAnswered,
            onError: stableOnError,
        });
        // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional: the WS subscription re-attaches only when the serialized query key (a stable content hash), the client, or the skip flag changes — not on every fresh `function_`/`args`/`shardKey` object identity. `stableOnAnswered` and `stableOnError` are ref-backed and never change. `client` is a dependency, so a provider `client` swap re-attaches to the new client.
    }, [client, queryClient, subscriptionKey, skipped, stableOnAnswered, stableOnError]);

    return attachedWindow;
};

export default useQuerySubscription;
