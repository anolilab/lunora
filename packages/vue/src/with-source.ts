import type { FunctionReference, LunoraClient } from "@lunora/client";
import { stableWireKey } from "@lunora/wire";
import type { MaybeRefOrGetter, Ref } from "vue";
import { computed, shallowRef, toValue, watch } from "vue";

import { isBrowser } from "../../../shared/is-browser";
import { resolveSourceValue, watchLocalRows } from "../../../shared/local-source";
import type { UseQuerySourceOptions } from "./types";

/**
 * Layer a query's `source` over its network ref. `"network"` (the default) hands the ref back untouched, so the
 * default path allocates nothing and the composable behaves exactly as it did. The local modes add a second ref fed
 * by the client's local replica and a computed that picks between the two; `source` is read once, in `setup()`.
 *
 * The network subscription stays as it was in every mode: it feeds the replica, and it is where a server error for
 * the query is reported, so the local read opts into the replica without reporting those errors a second time.
 */
const withSource = (
    client: LunoraClient,
    function_: FunctionReference,
    args: MaybeRefOrGetter<unknown>,
    options: UseQuerySourceOptions,
    network: Ref<unknown>,
): Ref<unknown> => {
    const { onError, shardKey, source = "network" } = options;

    if (source === "network") {
        return network;
    }

    const local = shallowRef<unknown[] | undefined>(undefined);

    // Keyed on the args' content like the network watch: an equal-but-new args object keeps the opt-in.
    watch(
        () => stableWireKey(toValue(args)),
        (_key, _previousKey, onCleanup) => {
            const current = toValue(args) as Record<string, unknown> | "skip";

            local.value = undefined;

            // Client-only, like the network subscription: a server render has no replica to read and nothing to tear down.
            if (current !== "skip" && isBrowser()) {
                onCleanup(
                    watchLocalRows(client, { args: current, fn: function_, onError, shardKey }, (rows) => {
                        local.value = rows;
                    }),
                );
            }
        },
        { immediate: true },
    );

    // Read-only by construction; typed as the `Ref` the composable has always returned.
    return computed(() => resolveSourceValue(source, network.value, local.value));
};

export default withSource;
