import type { FunctionReference, LunoraClient, SubscriptionErrorCallback } from "@lunora/client";
import type { Readable } from "svelte/store";
import { derived, readable } from "svelte/store";

import { isBrowser } from "../../../shared/is-browser";
import type { QuerySource } from "../../../shared/local-source";
import { resolveSourceValue, watchLocalRows } from "../../../shared/local-source";
import { subscribeReactiveArgs } from "./subscribe-reactive-args";

/**
 * Layer a query's `source` over its network store. `"network"` (the default) hands the store back untouched, so the
 * default path allocates nothing and the primitive behaves exactly as it did. The local modes add a store fed by the
 * client's local replica and a derived store that picks between the two; `source` is read once, when the store is created.
 *
 * The network subscription stays as it was in every mode: it feeds the replica, and it is where a server error for
 * the query is reported, so the local read opts into the replica without reporting those errors a second time.
 */
const withSource = (
    client: LunoraClient,
    function_: FunctionReference,
    args: unknown,
    options: { onError?: SubscriptionErrorCallback; shardKey?: string; source?: QuerySource },
    network: Readable<unknown>,
): Readable<unknown> => {
    const { onError, shardKey, source = "network" } = options;

    if (source === "network") {
        return network;
    }

    const local = readable<unknown[] | undefined>(undefined, (set) =>
        // Client-only, like the network subscription: svelte resolves `{$store}` during a server render, which has no
        // replica to read and nothing that would tear a subscription down.
        isBrowser()
            ? subscribeReactiveArgs<Record<string, unknown> | "skip">(args as Record<string, unknown> | "skip", (current) => {
                  set(undefined);

                  return current === "skip" ? () => {} : watchLocalRows(client, { args: current, fn: function_, onError, shardKey }, set);
              })
            : () => {},
    );

    return derived([network, local], ([value, rows]) => resolveSourceValue(source, value, rows));
};

export default withSource;
