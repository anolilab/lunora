"use client";

import type { FunctionReference, LunoraClient, SubscriptionErrorCallback } from "@lunora/client";
import type { LocalRowsStore, QuerySource } from "@lunora/client/query";
import { createLocalRows, INERT_LOCAL_ROWS } from "@lunora/client/query";
import type { QueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";

import useLatestCallback from "./use-latest-callback";

interface LocalRowsHookInput {
    args: Record<string, unknown>;
    /** `stableWireKey(args)`, which the caller has already computed for the query key. */
    argsKey: string;
    client: LunoraClient;
    function_: FunctionReference;
    keepWarmMs: number | undefined;
    onError: SubscriptionErrorCallback | undefined;
    /** The cache the network attachment pushes into, for the hook that has one: a new one is a new attachment. */
    queryClient?: QueryClient;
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
const useLocalRows = ({
    args,
    argsKey,
    client,
    function_,
    keepWarmMs,
    onError,
    queryClient,
    shardKey,
    skipped,
    source,
}: LocalRowsHookInput): unknown[] | undefined => {
    const reportError = useLatestCallback(onError);
    const active = source !== "network" && !skipped;
    // Content hash of the query identity, as `useQuerySubscription` keys its subscription: a fresh `args` object does not rebuild the store.
    // `\u0001` marks an absent shardKey so it stays distinct from `""`, as in the queryKey.
    const identity = `${function_.__lunoraRef}\u0000${argsKey}\u0000${shardKey ?? "\u0001"}`;
    const key = `${String(active)}\u0000${identity}`;
    // The window is the one the reader attached with: taken whenever the network attachment is made again, which is when it
    // takes its own. The inputs are the dependencies of that attach (`useQuerySubscription`'s effect, `useSubscription`'s): the
    // client, the cache, the identity and the skip flag. A reader that later switches to a replica source and names none still
    // holds the window it attached with. `skipped` is here because `useQuery` encodes a skipped query as `{}`, so its identity
    // does not change when it attaches. Keep this list the attach effect's.
    const [taken, setTaken] = useState<{
        client: LunoraClient;
        identity: string;
        keepWarmMs: number | undefined;
        queryClient: QueryClient | undefined;
        skipped: boolean;
    }>();
    let captured = taken;

    if (captured?.identity !== identity || captured.client !== client || captured.queryClient !== queryClient || captured.skipped !== skipped) {
        captured = { client, identity, keepWarmMs, queryClient, skipped };
        setTaken(captured);
    }

    const [held, setHeld] = useState<{ client: LunoraClient; key: string; store: LocalRowsStore; taken: unknown }>();
    let bound = held;

    // The store is rebuilt when the identity changes, and when the window is taken again (a new cache, for one) so the
    // mirror is attached with the window the network attachment has. Its creation is pure: opting in is its `subscribe`.
    if (bound?.key !== key || bound.client !== client || bound.taken !== captured) {
        bound = {
            client,
            key,
            taken: captured,
            store: active
                ? createLocalRows(client, { args, fn: function_, keepWarmMs: captured.keepWarmMs, onError: reportError, shardKey })
                : INERT_LOCAL_ROWS,
        };
        setHeld(bound);
    }

    return useSyncExternalStore(bound.store.subscribe, bound.store.getSnapshot, NO_ROWS);
};

export default useLocalRows;
