import type { FunctionReference, LunoraClient } from "@lunora/client";
import { resolveSourceValue, watchLocalRows } from "@lunora/client/query";
import type { Accessor } from "solid-js";
import { createSignal } from "solid-js";

import type { CreateQuerySourceOptions } from "./create-query";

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
 * Layer a query's `source` over its network accessor. `"network"` (the default) hands the accessor back untouched, so
 * the default path allocates nothing and the primitive behaves exactly as it did. The local modes add a signal fed by
 * the client's local replica and an accessor that picks between the two; `source` is read once, when the primitive is created.
 *
 * `watch` opts one resolved args value into the replica and returns its teardown. The caller runs it from the same
 * `trackedArgsEffect` that opens the network subscription, so both read one resolution of the args accessor: an accessor
 * that is not a pure function of its signals would otherwise hand the mirror a different query than the one subscribed.
 *
 * The network subscription stays as it was in every mode: it feeds the replica, and it is where a server error for
 * the query is reported, so the local read opts into the replica without reporting those errors a second time.
 */
const withSource = (
    client: LunoraClient,
    function_: FunctionReference,
    options: CreateQuerySourceOptions,
    network: Accessor<unknown>,
): { read: Accessor<unknown>; watch: (args: Record<string, unknown> | "skip", attachment: Attachment) => () => void } => {
    const { onError, source = "network" } = options;

    if (source === "network") {
        return { read: network, watch: () => noop };
    }

    const [local, setLocal] = createSignal<unknown[] | undefined>(undefined);
    const onRows = (rows: unknown[] | undefined): void => {
        setLocal(() => rows);
    };

    return {
        read: () => resolveSourceValue(source, network(), local()),
        watch: (args, attachment) => watchLocalRows(client, { args, fn: function_, onError, ...attachment }, onRows),
    };
};

export default withSource;
