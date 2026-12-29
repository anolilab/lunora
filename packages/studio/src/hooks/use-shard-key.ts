import { useEffect, useRef, useState } from "react";

interface UseShardKeyResult {
    /** The debounced shard key an admin read/subscription should key on. */
    queryShardKey: string;
    /** Update the raw input value (per keystroke). */
    setShardKey: (value: string) => void;
    /** The raw, un-debounced input value — bind this to the `ShardInput`. */
    shardKey: string;
}

/**
 * Shard-key input state for an admin panel: the raw (per-keystroke) `shardKey`
 * plus a `queryShardKey` debounced by `delayMs` (400ms by default) so a read
 * or live subscription does not re-fire on every keystroke.
 *
 * It owns its `setTimeout` rather than composing `useDebounced`, so the reset
 * below is atomic: `useDebounced`'s still-old internal value would otherwise win
 * a render over it.
 *
 * A change to the caller's `initial` (the operator switches table/tab) is a reset,
 * not a keystroke: `queryShardKey` snaps to it during render, so no read stays
 * keyed on the previous shard while the debounce runs.
 */
const useShardKey = (initial: string | undefined, delayMs = 400): UseShardKeyResult => {
    const seed = (initial ?? "").trim();

    const [shardKey, setShardKeyState] = useState<string>(seed);
    const [queryShardKey, setQueryShardKey] = useState<string>(seed);

    // The `initial` this hook is seeded from. Setting state during render restarts
    // it at once, so the stale shard is never committed.
    const seededFromRef = useRef(initial);

    if (seededFromRef.current !== initial) {
        seededFromRef.current = initial;
        setShardKeyState(seed);
        setQueryShardKey(seed);
    }

    const trimmed = shardKey.trim();

    useEffect(() => {
        const id = setTimeout(() => {
            setQueryShardKey(trimmed);
        }, delayMs);

        return () => {
            clearTimeout(id);
        };
    }, [trimmed, delayMs]);

    return { queryShardKey, setShardKey: setShardKeyState, shardKey };
};

export { useShardKey };
export type { UseShardKeyResult };
