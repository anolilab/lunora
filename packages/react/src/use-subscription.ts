"use client";

import type { ArgsOf, FunctionReference, LunoraClient, ReturnOf } from "@lunora/client";
import type { QuerySource, QueryValue } from "@lunora/client/query";
import { createQuerySubscription, resolveSourceValue } from "@lunora/client/query";
import { getCatalogEntry, LunoraError } from "@lunora/errors";
import { useEffect, useMemo, useRef, useState } from "react";

import { useLunora } from "./lunora-provider";
import { stableWireKey } from "./query-key";
import type { UseQuerySourceOptions, UseSubscriptionResult } from "./types";
import useLatestCallback from "./use-latest-callback";
import useLocalRows from "./use-local-rows";

/** What a subscription holds: its result, and whether it ever pushed a value, which ends the replica's stand-in for good. */
interface Held<T> {
    client: LunoraClient;
    key: string;
    pushed: boolean;
    result: UseSubscriptionResult<T>;
}

/** The result before the current subscription has answered; one object so its identity is stable across renders. */
const EMPTY: UseSubscriptionResult<unknown> = Object.freeze({ data: undefined, error: undefined });

/**
 * Subscribe to a real-time stream from the server. Unlike `useQuery`, this
 * hook does not issue an initial HTTP fetch — it only delivers values that
 * the server pushes over the WS.
 *
 * A server-pushed error lands on `error` as a `LunoraError` carrying the
 * server's `code` (a bare `Error` only when the server sent no code), so
 * consumers can branch on the error kind; `onError` receives the raw
 * `SubscriptionError` in addition.
 *
 * `source` is as in `useQuery`: `"network"` (the default) delivers what the server pushes, `"local"` the rows the
 * client's local replica holds for the query (never the pushed value), and `"local-then-network"` those rows until the
 * first pushed value arrives. The subscription stays open in every mode, so the replica keeps up with the server and
 * its errors are still reported on `error`.
 */
const useSubscription = <F extends FunctionReference, S extends QuerySource = "network">(
    function_: F,
    args: ArgsOf<F> | "skip",
    options: UseQuerySourceOptions<S> = {},
): UseSubscriptionResult<QueryValue<ReturnOf<F>, S>> => {
    const client = useLunora();

    const skipped = args === "skip";
    const serialized = skipped ? "skip" : stableWireKey(args);

    // Each result is stored with the subscription it came from (client + fn +
    // args + shard) and returned only while that subscription is still the
    // current one. New args therefore read as "no data, no error" from their
    // first render instead of showing the previous args' result until the new
    // subscription answers, and no reset `setState` is needed.
    // `shardKey ?? ""`: the client routes an absent shard key and `""` to the same (root) shard.
    const key = JSON.stringify([function_.__lunoraRef, serialized, options.shardKey ?? ""]);
    // An error after a pushed value is the network's to report, and the rows of the replica, which are in another shape,
    // must not come back in its place.
    const [state, setState] = useState<Held<ReturnOf<F>> | undefined>(undefined);
    // Whether the current subscription has pushed: set by its first value, and cleared whenever the effect starts over.
    const pushedRef = useRef(false);

    // The subscribe effect keys off the serialized args, so an inline handler must not change its identity.
    const reportAnswer = useLatestCallback(options.onAnswered);
    const reportError = useLatestCallback(options.onError);

    // Latest subscribe inputs. The dependency array keys off `fn.__lunoraRef`
    // and the serialized args, which already capture every meaningful change;
    // reading `fn`/`args` from a ref keeps the dependency array honest without
    // re-subscribing whenever the consumer recreates them with the same value.
    // `keepWarmMs` rides along: it is the window the subscription is held for once this reader leaves, so a new value
    // applies at the next attach (as in `useQuery`) and never tears a live subscription down.
    // The ref is refreshed in an effect (not during render) so it stays a legal
    // write — the subscribe effect below reads `.current` at run time.
    const subscribeRef = useRef({ args, fn: function_, keepWarmMs: options.keepWarmMs });
    // The window this subscription last attached with: the mirror below reads it when it attaches, so this effect is declared before it.
    const attachedWindow = useRef<number | undefined>(undefined);

    useEffect(() => {
        subscribeRef.current = { args, fn: function_, keepWarmMs: options.keepWarmMs };
    });

    // react-doctor-disable-next-line react-doctor/no-cascading-set-state -- intentional: the `setState` calls here fire in mutually-exclusive callbacks (onData, deferred onError) across the subscription lifecycle, not as a synchronous cascade within one render.
    useEffect(() => {
        if (skipped) {
            // "skip" tears down any prior subscription (the previous effect's
            // cleanup); the render-time key check already reports no data.
            return () => {};
        }

        let cancelled = false;

        pushedRef.current = false;

        const { args: currentArgs, fn: currentFunction, keepWarmMs } = subscribeRef.current;

        attachedWindow.current = keepWarmMs;

        // The subscribe → snapshot → error → cleanup lifecycle lives in the shared
        // `@lunora/client/query` state machine; this hook only binds it to React
        // state. The error sink maps the client's `SubscriptionError` back to an
        // `Error` (the public `UseSubscriptionResult` shape) and is deferred out
        // of the synchronous effect body so it isn't a state adjustment made
        // directly in response to a prop change.
        const unsubscribe = createQuerySubscription(
            client,
            currentFunction,
            currentArgs as ArgsOf<F>,
            {
                onAnswered: reportAnswer,
                onData: (value: ReturnOf<F>) => {
                    if (cancelled) {
                        return;
                    }

                    pushedRef.current = true;
                    setState({ client, key, pushed: true, result: { data: value, error: undefined } });
                },
                onError: (error) => {
                    // Preserve the server-supplied `code` (matching Vue/Svelte's
                    // subscription primitives) so consumers can branch on the
                    // error kind instead of only seeing a flat message.
                    // The wire carries no status; passing one keeps this rebuild from warning about the code.
                    const normalized = Object.assign(
                        error.code === undefined
                            ? new Error(error.message)
                            : new LunoraError(error.code, error.message, { status: getCatalogEntry(error.code)?.status ?? 500 }),
                        error.why === undefined ? {} : { why: error.why },
                    );

                    reportError(error);

                    queueMicrotask(() => {
                        if (!cancelled) {
                            setState({ client, key, pushed: pushedRef.current, result: { data: undefined, error: normalized } });
                        }
                    });
                },
            },
            { keepWarmMs, shardKey: options.shardKey },
        );

        return () => {
            cancelled = true;
            unsubscribe();
            // A retired subscription's result must not come back: after a skip,
            // or a round trip through other args that never answered, the same
            // key would match it again (and it may predate a sign-out).
            setState(undefined);
        };
    }, [client, function_.__lunoraRef, key, reportAnswer, reportError, serialized, options.shardKey, skipped]);

    const current = state?.client === client && state.key === key ? state : undefined;
    const network = current?.result ?? (EMPTY as UseSubscriptionResult<ReturnOf<F>>);
    const source = options.source ?? "network";
    const localRows = useLocalRows({
        // A skipped subscription binds to the inert store, which never reads them.
        args: args as Record<string, unknown>,
        argsKey: serialized,
        client,
        function_,
        attachedWindow,
        onError: options.onError,
        shardKey: options.shardKey,
        skipped,
        source,
    });
    const handedOff = source === "local-then-network" && current?.pushed === true;
    // One object per change, so a consumer that depends on the result sees a new one only when a value moved.
    const sourced = useMemo(
        () => (source === "network" || handedOff ? network : { data: resolveSourceValue(source, network.data, localRows), error: network.error }),
        [handedOff, localRows, network, source],
    );

    return sourced as UseSubscriptionResult<QueryValue<ReturnOf<F>, S>>;
};

export default useSubscription;
