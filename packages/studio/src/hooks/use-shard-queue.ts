import { useState } from "react";

import { useAdminQuery } from "./use-admin-query";
import { useAutoRefresh } from "./use-auto-refresh";
import { useShardKey } from "./use-shard-key";

interface QueuePage {
    entries: ReadonlyArray<unknown>;
    nextCursor?: string;
}

interface ShardQueueResult<TPage extends QueuePage> {
    /** The page on screen; `undefined` on the first one. */
    cursor: string | undefined;
    /** `undefined` until the shard named in the input has answered. */
    entries: TPage["entries"] | undefined;
    /** The read's error, or the last action's on this shard. */
    error: string | undefined;
    nextCursor: string | undefined;
    queryShardKey: string;
    refetch: () => void;
    setActionError: (message: string | undefined) => void;
    setCursor: (cursor: string | undefined) => void;
    setShardKey: (value: string) => void;
    shardKey: string;
}

/**
 * State of a panel that pages through a retry queue one shard keeps. The retry loop
 * writes the queue without a live push, so this polls on the shared auto-refresh
 * interval; call `refetch` after an action.
 */
const useShardQueue = <TPage extends QueuePage>(functionPath: string, initialShardKey: string | undefined): ShardQueueResult<TPage> => {
    const { queryShardKey, setShardKey, shardKey } = useShardKey(initialShardKey);

    // A cursor belongs to the shard it was read from. Adjusting state during render drops the
    // stored one the moment the shard changes, so returning to a shard opens on page one.
    const [page, setPage] = useState<{ cursor: string | undefined; shardKey: string }>({ cursor: undefined, shardKey: queryShardKey });

    if (page.shardKey !== queryShardKey) {
        setPage({ cursor: undefined, shardKey: queryShardKey });
    }

    const cursor = page.shardKey === queryShardKey ? page.cursor : undefined;
    // While the debounce settles the input names a shard the rows on screen do not belong to.
    const settling = shardKey.trim() !== queryShardKey;

    const { data, error, poll, refetch } = useAdminQuery<TPage>(functionPath, cursor === undefined ? {} : { cursor }, {
        shardKey: queryShardKey,
    });

    // Tagged with the shard it came from: a reply that lands after the operator moved on is not about the shard on screen.
    const [actionError, setActionError] = useState<{ message: string; shardKey: string } | undefined>(undefined);

    useAutoRefresh(poll, true);

    return {
        cursor,
        entries: settling ? undefined : data?.entries,
        error: error ?? (actionError?.shardKey === queryShardKey ? actionError.message : undefined),
        nextCursor: settling ? undefined : data?.nextCursor,
        queryShardKey,
        refetch,
        setActionError: (message) => {
            setActionError(message === undefined ? undefined : { message, shardKey: queryShardKey });
        },
        setCursor: (next) => {
            setPage({ cursor: next, shardKey: queryShardKey });
        },
        setShardKey,
        shardKey,
    };
};

export default useShardQueue;
