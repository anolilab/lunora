"use client";

import type { FunctionReference, LunoraClient, SubscriptionErrorCallback } from "@lunora/client";
import type { LocalQuery, LocalRowsStore, QuerySource } from "@lunora/client/query";
import { createLocalRows, INERT_LOCAL_ROWS } from "@lunora/client/query";
import type { QueryClient } from "@tanstack/react-query";
import type { RefObject } from "react";
import { useState, useSyncExternalStore } from "react";

import useLatestCallback from "./use-latest-callback";

interface LocalRowsHookInput {
    args: Record<string, unknown>;
    /** `stableWireKey(args)`, which the caller has already computed for the query key. */
    argsKey: string;
    /** The window the reader's network attachment was last made with; the mirror attaches with it, whenever it attaches. */
    attachedWindow: RefObject<number | undefined>;
    client: LunoraClient;
    function_: FunctionReference;
    onError: SubscriptionErrorCallback | undefined;
    /** The cache the network attachment pushes into, for the hook that has one: a new one is a new attachment. */
    queryClient?: QueryClient;
    shardKey: string | undefined;
    skipped: boolean;
    source: QuerySource;
}

const NO_ROWS = (): undefined => undefined;

/**
 * The query a mirror attaches with. Its window is a getter because the mirror reads `keepWarmMs` when it subscribes, which
 * is after this object is built. It is not written inline in the hook: the React Compiler cannot lower a getter in an object
 * literal, and would stop memoizing the component.
 */
const mirroredQuery = ({
    args,
    attachedWindow,
    fn,
    onError,
    shardKey,
}: Pick<LocalQuery, "args" | "fn" | "onError" | "shardKey"> & { attachedWindow: RefObject<number | undefined> }): LocalQuery => {
    return {
        args,
        fn,
        get keepWarmMs() {
            return attachedWindow.current;
        },
        onError,
        shardKey,
    };
};

/**
 * The rows of a query's local-replica table, for `useQuery`'s `"local"` and `"local-then-network"` sources, or
 * `undefined` while they cannot be read. `"network"` and a skipped query bind to an inert store, so the hook count
 * of the caller never depends on `source`.
 *
 * Opting the query into the replica is the store's `subscribe`, which `useSyncExternalStore` calls on mount and
 * undoes on unmount: a strict-mode double mount, a concurrent render that never commits, and a change of args each
 * leave exactly the opt-ins of the components that are mounted. A render never reads the replica on the server:
 * the server snapshot is `undefined`, which is also what the first client render of a hydration sees.
 *
 * The mirror's window is the one the network attachment of the same reader took, read when the mirror attaches: the
 * caller's attach effect writes `attachedWindow` and is declared before this hook, so on every commit it runs first, an
 * effect reconnecting after a hidden `Activity` included. A reader that later switches to a replica source and names no
 * window holds the one it attached with.
 */
const useLocalRows = ({
    args,
    argsKey,
    attachedWindow,
    client,
    function_,
    onError,
    queryClient,
    shardKey,
    skipped,
    source,
}: LocalRowsHookInput): unknown[] | undefined => {
    const reportError = useLatestCallback(onError);
    const active = source !== "network" && !skipped;
    // Content hash of the query identity, as `useQuerySubscription` keys its subscription: a fresh `args` object does not rebuild the store.
    // An absent shardKey stays distinct from every string, `""` included.
    const key = `${String(active)}\u0000${JSON.stringify([function_.__lunoraRef, argsKey, shardKey])}`;
    const [held, setHeld] = useState<{ client: LunoraClient; key: string; queryClient: QueryClient | undefined; store: LocalRowsStore }>();
    let bound = held;

    // The store is rebuilt when the identity changes, and with a new cache, which is a new network attachment: the mirror
    // attaches again with it. Its creation is pure: opting in is its `subscribe`.
    if (bound?.key !== key || bound.client !== client || bound.queryClient !== queryClient) {
        bound = {
            client,
            key,
            queryClient,
            store: active ? createLocalRows(client, mirroredQuery({ args, attachedWindow, fn: function_, onError: reportError, shardKey })) : INERT_LOCAL_ROWS,
        };
        setHeld(bound);
    }

    return useSyncExternalStore(bound.store.subscribe, bound.store.getSnapshot, NO_ROWS);
};

export default useLocalRows;
