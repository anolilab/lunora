import type { FunctionReference, LunoraClient } from "@lunora/client";
import type { QuerySource } from "@lunora/client/query";
import { resolveSourceValue, watchLocalRows } from "@lunora/client/query";
import type { Readable } from "svelte/store";
import { derived, writable } from "svelte/store";

import type { QueryStoreOptions } from "./query";

const noop = (): void => {};

/**
 * Layer a query's `source` over its network store. `"network"` (the default) hands the store back untouched, so the
 * default path allocates nothing and the primitive behaves exactly as it did. The local modes add a store fed by the
 * client's local replica and a derived store that picks between the two; `source` is read once, when the store is created.
 *
 * `watch` opts one resolved args value into the replica and returns its teardown. The caller runs it from the same
 * `open` that opens the network subscription, so both read one emission of the args store: a store that answers each
 * of its subscribers differently would otherwise hand the mirror a different query than the one subscribed.
 *
 * The network subscription stays as it was in every mode: it feeds the replica, and it is where a server error for
 * the query is reported, so the local read opts into the replica without reporting those errors a second time.
 */
const withSource = (
    client: LunoraClient,
    function_: FunctionReference,
    options: QueryStoreOptions<QuerySource>,
): { read: (network: Readable<unknown>) => Readable<unknown>; watch: (args: Record<string, unknown> | "skip") => () => void } => {
    const { keepWarmMs, onError, shardKey, source = "network" } = options;

    if (source === "network") {
        return { read: (network) => network, watch: () => noop };
    }

    const local = writable<unknown[] | undefined>();

    return {
        read: (network) => derived([network, local], ([value, rows]) => resolveSourceValue(source, value, rows)),
        watch: (args) =>
            watchLocalRows(client, { args, fn: function_, keepWarmMs, onError, shardKey }, (rows) => {
                local.set(rows);
            }),
    };
};

export default withSource;
