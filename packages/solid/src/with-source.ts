import type { FunctionReference, LunoraClient } from "@lunora/client";
import type { Accessor } from "solid-js";
import { createSignal } from "solid-js";

import { resolveSourceValue, watchLocalRows } from "../../../shared/local-source";
import type { CreateQuerySourceOptions } from "./create-query";
import { trackedArgsEffect } from "./reactive-args";

/**
 * Layer a query's `source` over its network accessor. `"network"` (the default) hands the accessor back untouched, so
 * the default path allocates nothing and the primitive behaves exactly as it did. The local modes add a signal fed by
 * the client's local replica and an accessor that picks between the two; `source` is read once, when the primitive is created.
 *
 * The network subscription stays as it was in every mode: it feeds the replica, and it is where a server error for
 * the query is reported, so the local read opts into the replica without reporting those errors a second time.
 */
const withSource = (
    client: LunoraClient,
    function_: FunctionReference,
    args: unknown,
    options: CreateQuerySourceOptions,
    network: Accessor<unknown>,
): Accessor<unknown> => {
    const { onError, shardKey, source = "network" } = options;

    if (source === "network") {
        return network;
    }

    const [local, setLocal] = createSignal<unknown[] | undefined>(undefined);

    // Content-keyed like the network subscription, and idle during SSR: there is no replica on a server to read.
    trackedArgsEffect(
        () => (typeof args === "function" ? (args as Accessor<Record<string, unknown> | "skip">)() : (args as Record<string, unknown> | "skip")),
        (current) => {
            setLocal(() => undefined);

            return current === "skip"
                ? undefined
                : watchLocalRows(client, { args: current, fn: function_, onError, shardKey }, (rows) => {
                      setLocal(() => rows);
                  });
        },
    );

    return () => resolveSourceValue(source, network(), local());
};

export default withSource;
