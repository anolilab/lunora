import type { ArgsOf, FunctionReference, QueryProvenance } from "@lunora/client";
import { createProvenanceSubscription, LOADING } from "@lunora/client/query";
import type { Accessor } from "solid-js";
import { createSignal } from "solid-js";

import { useLunora } from "./context";
import { trackedArgsEffect } from "./reactive-args";

export interface CreateQueryProvenanceOptions {
    /** Route to a specific shard when the target function is `.shardBy(...)`-partitioned. */
    shardKey?: string;
}

/**
 * Where the value of a live query comes from, as an accessor: `loading` (nothing held yet),
 * `cached` (a value the durable read cache restored from an earlier session that no server frame
 * has confirmed yet, with `cachedAt` its write time in epoch millis) or `complete` (a server frame
 * answered this session).
 *
 * A sibling of `createQuery` for the same `(function, args, shardKey)`: the client keeps
 * one subscription per key, so mounting both adds no second one, and both read the client's own state.
 * `args` may be a plain value or an accessor, exactly as for
 * `createQuery`: new args reset it to `loading` until the client answers for them, and `"skip"`
 * keeps it `loading` with no subscription.
 *
 * The status describes the value, not the link: it stays `complete` across a reconnect, so read
 * `createConnectionStatus` for liveness.
 */
export const createQueryProvenance = <F extends FunctionReference>(
    function_: F,
    args: (ArgsOf<F> | "skip") | Accessor<ArgsOf<F> | "skip">,
    options: CreateQueryProvenanceOptions = {},
): Accessor<QueryProvenance> => {
    const client = useLunora();
    const [provenance, setProvenance] = createSignal<QueryProvenance>(LOADING);

    const resolveArgs = (): ArgsOf<F> | "skip" => (typeof args === "function" ? (args as Accessor<ArgsOf<F> | "skip">)() : args);

    // The `() => …` setter form keeps Solid from mistaking a function-valued answer for an updater.
    const onProvenance = (value: QueryProvenance): void => {
        setProvenance(() => value);
    };

    trackedArgsEffect(resolveArgs, (current) => createProvenanceSubscription<F>(client, function_, current, onProvenance, { shardKey: options.shardKey }));

    return provenance;
};
