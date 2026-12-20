"use client";

import type { FunctionReference, LunoraClient, SubscriptionErrorCallback } from "@lunora/client";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";

import type { QuerySource } from "../../../shared/local-source";
import { createLocalRows, INERT_LOCAL_ROWS } from "../../../shared/local-source";

interface LocalRowsHookInput {
    args: Record<string, unknown>;
    /** `stableWireKey(args)`, which the caller has already computed for the query key. */
    argsKey: string;
    client: LunoraClient;
    function_: FunctionReference;
    onError: SubscriptionErrorCallback | undefined;
    shardKey: string | undefined;
    skipped: boolean;
    source: QuerySource;
}

const NO_ROWS = (): undefined => undefined;

/**
 * The rows of a query's local-replica table, for `useQuery`'s `"local"` and `"local-then-network"` sources, or
 * `undefined` while they cannot be read. `"network"` and a skipped query bind to an inert store, so the hook count
 * of the caller never depends on `source`.
 *
 * Opting the query into the replica is the store's `subscribe`, which `useSyncExternalStore` calls on mount and
 * undoes on unmount: a strict-mode double mount, a concurrent render that never commits, and a change of args each
 * leave exactly the opt-ins of the components that are mounted. A render never reads the replica on the server:
 * the server snapshot is `undefined`, which is also what the first client render of a hydration sees.
 */
const useLocalRows = ({ args, argsKey, client, function_, onError, shardKey, skipped, source }: LocalRowsHookInput): unknown[] | undefined => {
    const onErrorRef = useRef(onError);

    useEffect(() => {
        onErrorRef.current = onError;
    });

    const active = source !== "network" && !skipped;
    // Content hash of the query identity, as `useQuerySubscription` keys its subscription: a fresh `args` object does not rebuild the store.
    const identity = `${function_.__lunoraRef}\u0000${argsKey}\u0000${shardKey ?? "\u0001"}\u0000${source}`;

    // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional: the store is rebuilt when the serialized query identity (a stable content hash), the client, or the active flag changes — not on every fresh `function_`/`args`/`shardKey` object identity. `onError` is read through a ref.
    const store = useMemo(
        () =>
            active
                ? createLocalRows(client, {
                      args,
                      functionRef: function_,
                      onError: (error) => {
                          onErrorRef.current?.(error);
                      },
                      // The network hook of `"local-then-network"` already reports the server's errors for the query.
                      reportSubscriptionErrors: source === "local",
                      shardKey,
                  })
                : INERT_LOCAL_ROWS,
        [client, identity, active],
    );

    return useSyncExternalStore(store.subscribe, store.getSnapshot, NO_ROWS);
};

export default useLocalRows;
