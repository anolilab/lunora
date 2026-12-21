import type { FunctionReference, LunoraClient } from "@lunora/client";
import { resolveSourceValue, watchLocalRows } from "@lunora/client/query";
import type { Ref } from "vue";
import { computed, shallowRef } from "vue";

import type { UseQuerySourceOptions } from "./types";

const noop = (): void => {};

/**
 * What one network attachment is made with, read once from the options when it is made: the mirror of the same attachment
 * is given this object, so the two cannot differ by an option changed in between.
 */
interface Attachment {
    keepWarmMs?: number;
    shardKey?: string;
}

/**
 * Layer a query's `source` over its network ref. `"network"` (the default) hands the ref back untouched, so the
 * default path allocates nothing and the composable behaves exactly as it did. The local modes add a second ref fed
 * by the client's local replica and a computed that picks between the two; `source` is read once, in `setup()`.
 *
 * `watch` opts one resolved args value into the replica and returns its teardown. The caller runs it from the same
 * watcher callback that opens the network subscription, so both read one resolution of the args: a getter that is not
 * a pure function of its sources would otherwise hand the mirror a different query than the one subscribed.
 *
 * The network subscription stays as it was in every mode: it feeds the replica, and it is where a server error for
 * the query is reported, so the local read opts into the replica without reporting those errors a second time.
 */
const withSource = (
    client: LunoraClient,
    function_: FunctionReference,
    options: UseQuerySourceOptions,
    network: Ref<unknown>,
): { read: Ref<unknown>; watch: (args: Record<string, unknown> | "skip", attachment: Attachment) => () => void } => {
    const { onError, source = "network" } = options;

    if (source === "network") {
        return { read: network, watch: () => noop };
    }

    const local = shallowRef<unknown[] | undefined>(undefined);

    return {
        // Read-only by construction; typed as the `Ref` the composable has always returned.
        read: computed(() => resolveSourceValue(source, network.value, local.value)),
        watch: (args, attachment) =>
            watchLocalRows(client, { args, fn: function_, onError, ...attachment }, (rows) => {
                local.value = rows;
            }),
    };
};

export default withSource;
