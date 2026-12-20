"use client";

import type { ArgsOf, FunctionReference, QueryProvenance } from "@lunora/client";
import { createQuerySubscription } from "@lunora/client/query";
import { useEffect, useRef, useState } from "react";

import { useLunora } from "./lunora-provider";
import { stableWireKey } from "./query-key";
import type { UseQueryProvenanceOptions } from "./types";

const LOADING: QueryProvenance = Object.freeze({ status: "loading" });

const ignore = (): void => {};

/**
 * Where the value of a live query comes from: `loading` (nothing held yet), `cached` (a value the
 * durable read cache restored from an earlier session that no server frame has confirmed yet, with
 * `cachedAt` its write time in epoch millis) or `complete` (a server frame answered this session).
 *
 * A sibling of `useQuery` for the same `(function, args, shardKey)`: the client keeps one
 * subscription per key, so mounting both adds no second one. Use it to tell a saved copy from a
 * confirmed value:
 *
 * ```tsx
 * const messages = useQuery(api.messages.list, { channelId });
 * const provenance = useQueryProvenance(api.messages.list, { channelId });
 * const savedAt = provenance.status === "cached" ? provenance.cachedAt : undefined;
 * ```
 *
 * `cachedAt` exists on the `cached` status only, so narrow on `status` before reading it.
 *
 * The status is the client's own answer, not derived from `useQuery`'s data, and describes the
 * value, not the link: it stays `complete` across a reconnect, so read `useConnectionStatus` for
 * liveness. `useQuery`'s data comes through TanStack Query, so the two can disagree: data arrives a
 * tick after the client holds it; TanStack keeps data for five minutes after an unmount, so a
 * remount reads `loading` beside it until the client is answered again; and a value fetched over
 * HTTP (no WebSocket, or a cross-tab follower) never makes the status leave `loading`.
 *
 * Pass `"skip"` for `args` to short-circuit: no subscription, always `loading`. The first render
 * reads the client synchronously, so a cached value never flashes `loading`.
 */
const useQueryProvenance = <F extends FunctionReference>(function_: F, args: ArgsOf<F> | "skip", options: UseQueryProvenanceOptions = {}): QueryProvenance => {
    const client = useLunora();
    const skipped = args === "skip";
    // `shardKey ?? ""`: the client routes an absent shard key and `""` to the same (root) shard.
    const key = JSON.stringify([function_.__lunoraRef, skipped ? "skip" : stableWireKey(args), options.shardKey ?? ""]);

    // Stored with the subscription it came from, so new args read as the client's own answer for
    // them from their first render, never the previous args' status.
    const [state, setState] = useState<{ client: typeof client; key: string; value: QueryProvenance } | undefined>(undefined);

    // Read at effect time, so a caller that rebuilds equal args every render does not re-subscribe.
    const subscribeRef = useRef({ args, fn: function_, shardKey: options.shardKey });

    useEffect(() => {
        subscribeRef.current = { args, fn: function_, shardKey: options.shardKey };
    });

    useEffect(() => {
        if (skipped) {
            return () => {};
        }

        const { args: currentArgs, fn: currentFunction, shardKey } = subscribeRef.current;

        const unsubscribe = createQuerySubscription(
            client,
            currentFunction,
            currentArgs,
            {
                onData: ignore,
                onProvenance: (value) => {
                    setState((previous) =>
                        previous?.client === client && previous.key === key && previous.value === value ? previous : { client, key, value },
                    );
                },
            },
            // `keepWarmMs: 0`: this sibling holds nothing a consumer would show, so it must not lengthen the window of the value hook it rides beside.
            { keepWarmMs: 0, shardKey },
        );

        return () => {
            unsubscribe();
            // A retired subscription's answer must not come back: after a skip the same key would match it
            // again and show `complete` for a value the client may since have dropped (a sign-out).
            setState(undefined);
        };
    }, [client, key, skipped]);

    if (skipped) {
        return LOADING;
    }

    if (state?.client === client && state.key === key) {
        return state.value;
    }

    // `?? {}` as `subscribe` has it: a function with no args reaches here as `undefined`, and the registry keys that apart from `{}`.
    return client.peekQueryProvenance(function_.__lunoraRef, args ?? {}, options.shardKey);
};

export default useQueryProvenance;
