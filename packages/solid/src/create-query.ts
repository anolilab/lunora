import type { ArgsOf, FunctionReference, ReturnOf, SubscriptionAnswerCallback, SubscriptionErrorCallback } from "@lunora/client";
import type { QuerySource, QueryValue } from "@lunora/client/query";
import { createQuerySubscription } from "@lunora/client/query";
import type { Accessor } from "solid-js";
import { createSignal } from "solid-js";

import { useLunora } from "./context";
import { trackedArgsEffect } from "./reactive-args";
import withSource from "./with-source";

export interface CreateQueryOptions {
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
     * nowhere to go and the accessor simply freezes at its last good value.
     */
    onError?: SubscriptionErrorCallback;

    /** Route to a specific shard when the target function is `.shardBy(...)`-partitioned. */
    shardKey?: string;
}

/**
 * {@link CreateQueryOptions} plus where the primitive reads its value from.
 *
 * `source` is `"network"` (the default: unchanged), `"local"` or `"local-then-network"`, read once when the primitive
 * is created. The local modes read the rows the client mirrored into its local replica (the `localReplica` client
 * option) and show **confirmed server state only**: an optimistic write appears after the frame that confirms it, and
 * a write made offline not until reconnect. The subscription stays open in both so the replica keeps up with the
 * server, and the rows come back in no guaranteed order, with a boolean as `0`/`1` and a nested object or array as
 * JSON text (see `LocalRowsOf`). A client without a replica, and every server render, read no local rows.
 */
export interface CreateQuerySourceOptions<S extends QuerySource = QuerySource> extends CreateQueryOptions {
    source?: S;
}

/**
 * Subscribe to a server query and return a reactive accessor of its value.
 *
 * The accessor reads `undefined` until the first server frame lands, then
 * updates on every delta the WebSocket pushes — Solid's fine-grained signals
 * mean only the components that read the accessor re-render, which maps cleanly
 * onto Lunora's per-subscription delta model.
 *
 * `args` may be a plain value or an accessor; passing an accessor makes the
 * subscription reactive — when the args change the old subscription is torn down
 * (via `onCleanup`), the accessor resets to `undefined`, and a fresh one opens for
 * the new args. Pass `"skip"` (or an
 * accessor returning `"skip"`) to short-circuit: no network call, no socket.
 *
 * ```tsx
 * const messages = createQuery(api.messages.list, () => ({ channelId: channelId() }));
 * return <For each={messages()?.messages}>{(m) => <li>{m.text}</li>}</For>;
 * ```
 *
 * Pass `onError` to surface a subscription-scoped error the server pushes (an RLS
 * denial, a query that starts failing server-side). Without it such an error is
 * dropped and the accessor just freezes at its last good value.
 *
 * `source` picks where the value comes from: `"network"` (the default) is everything above; `"local"` returns the
 * rows the client's local replica holds for the query and never the network value; `"local-then-network"` returns
 * those rows until the network value arrives, then the network value. Both need the `localReplica` client option and
 * show **confirmed server state only** (a write appears after the frame that confirms it, offline not until
 * reconnect); without a replica, and during a server render, there are no local rows. The subscription stays open so
 * the replica keeps up with the server. The rows are typed as `LocalRowsOf` of the result: in no guaranteed order, a
 * boolean as `0`/`1`, a nested object or array as JSON text. The replica holds one argument set per function, and a
 * query that has only ever returned no rows has no table yet, which reads as `undefined`.
 */
export const createQuery = <F extends FunctionReference, S extends QuerySource = "network">(
    function_: F,
    args: (ArgsOf<F> | "skip") | Accessor<ArgsOf<F> | "skip">,
    options: CreateQuerySourceOptions<S> = {},
): Accessor<QueryValue<ReturnOf<F>, S> | undefined> => {
    const client = useLunora();
    const { onAnswered, onError } = options;

    const [value, setValue] = createSignal<ReturnOf<F> | undefined>(undefined);

    const resolveArgs = (): ArgsOf<F> | "skip" => (typeof args === "function" ? (args as Accessor<ArgsOf<F> | "skip">)() : args);

    const sourced = withSource(client, function_, options, value);

    // `trackedArgsEffect(resolveArgs, …)` re-runs the body whenever the args'
    // CONTENT changes, tearing down the previous subscription (the returned
    // disposer) before opening the next. A static (non-accessor) `args` resolves
    // once and never re-runs, and an accessor that re-runs but produces equal
    // args leaves the live subscription alone. The skip-handling, subscribe, and
    // cleanup are owned by the shared `@lunora/client/query` state machine; this
    // binds it to a Solid signal. The `() => …` setter forms keep Solid from
    // mistaking a function-valued server result for an updater.
    trackedArgsEffect(resolveArgs, (current) => {
        // The previous args' value must not render under the new args until the
        // new subscription's first frame lands.
        setValue(() => undefined as ReturnOf<F> | undefined);

        const attachment = { keepWarmMs: options.keepWarmMs, shardKey: options.shardKey };
        const unsubscribe = createQuerySubscription<F>(
            client,
            function_,
            current,
            {
                onAnswered,
                onData: (next) => {
                    setValue(() => next);
                },
                onError,
                onReset: () => {
                    setValue(() => undefined as ReturnOf<F> | undefined);
                },
            },
            attachment,
        );

        // The mirror opts in after the network subscription and is told the same resolved args.
        const stopLocal = sourced.watch(current as Record<string, unknown> | "skip", attachment);

        return () => {
            stopLocal();
            unsubscribe();
        };
    });

    return sourced.read as Accessor<QueryValue<ReturnOf<F>, S> | undefined>;
};
