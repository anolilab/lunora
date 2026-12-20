import type { ArgsOf, FunctionReference, LunoraClient, QueryProvenance, Unsubscribe } from "@lunora/client";
import { createQuerySubscription } from "@lunora/client/query";
import type { Readable } from "svelte/store";
import { readable } from "svelte/store";

import { isBrowser } from "../../../shared/is-browser";
import { getLunoraClient } from "./context";
import { isFunctionReference } from "./is-function-reference";
import type { ReactiveArgs } from "./query";
import { subscribeReactiveArgs } from "./subscribe-reactive-args";

const LOADING: QueryProvenance = Object.freeze({ status: "loading" });

const ignore = (): void => {};

/** Options accepted by `queryProvenance`. */
export interface QueryProvenanceOptions {
    /** Route to a specific shard when the target function is `.shardBy(...)`-partitioned. */
    shardKey?: string;
}

/**
 * Where the value of a live query comes from, as a Svelte readable store: `loading` (nothing held
 * yet), `cached` (a value the durable read cache restored from an earlier session that no server
 * frame has confirmed yet, with `cachedAt` its write time in epoch millis) or `complete` (a
 * server frame answered this session).
 *
 * A sibling of `query` for the same `(function, args, shardKey)`: the client keeps
 * one subscription per key, so mounting both adds no second one, and both read the client's own state.
 * Like `query` it subscribes lazily, in the browser only, on
 * the first `$`-read, and takes the same arguments: pass `client` first or let the ambient one
 * resolve, and `args` may be a `Readable`, whose emissions reset it to `loading` until the client
 * answers for them. `"skip"` keeps it `loading` with no subscription.
 *
 * The status describes the value, not the link: it stays `complete` across a reconnect, so read
 * `connectionStatus` for liveness.
 */
export function queryProvenance<F extends FunctionReference>(function_: F, args: ReactiveArgs<F>, options?: QueryProvenanceOptions): Readable<QueryProvenance>;
export function queryProvenance<F extends FunctionReference>(
    client: LunoraClient,
    function_: F,
    args: ReactiveArgs<F>,
    options?: QueryProvenanceOptions,
): Readable<QueryProvenance>;
export function queryProvenance<F extends FunctionReference>(
    clientOrFunction: LunoraClient | F,
    functionOrArguments: F | ReactiveArgs<F>,
    argumentsOrOptions?: QueryProvenanceOptions | ReactiveArgs<F>,
    maybeOptions?: QueryProvenanceOptions,
): Readable<QueryProvenance> {
    const hasExplicitClient = !isFunctionReference(clientOrFunction);
    const client = hasExplicitClient ? clientOrFunction : getLunoraClient();
    const functionRef = (hasExplicitClient ? functionOrArguments : clientOrFunction) as F;
    const args = (hasExplicitClient ? argumentsOrOptions : functionOrArguments) as ReactiveArgs<F>;
    const options = (hasExplicitClient ? maybeOptions : (argumentsOrOptions as QueryProvenanceOptions | undefined)) ?? {};

    return readable<QueryProvenance>(LOADING, (set) => {
        // Server render guard, as in `query`: hold `loading` until hydration.
        if (!isBrowser()) {
            return () => {};
        }

        const open = (resolved: ArgsOf<F> | "skip"): Unsubscribe =>
            createQuerySubscription<F>(
                client,
                functionRef,
                resolved,
                {
                    onData: ignore,
                    onProvenance: (value) => {
                        set(value);
                    },
                    onReset: () => {
                        set(LOADING);
                    },
                },
                // `keepWarmMs: 0`: this sibling holds nothing a consumer would show, so it must not lengthen the window of the value hook it rides beside.
                { keepWarmMs: 0, shardKey: options.shardKey },
            );

        return subscribeReactiveArgs<ArgsOf<F> | "skip">(args, open);
    });
}
