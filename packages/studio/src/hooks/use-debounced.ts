import { useEffect, useState } from "react";

/**
 * Debounced mirror of `value`: returns the latest value only after it has been
 * stable for `delayMs`. Used so a per-keystroke search box drives at most one
 * server round-trip per pause, instead of one request per character.
 *
 * With `resetKey`, a change to it snaps the mirror to `value` immediately, for a
 * caller that re-seeds `value` in the same render (a search box keyed to the open
 * table): otherwise the mirror trails the OLD value for up to `delayMs`. The
 * snap is a render-time state adjustment, so that render already reads the new
 * value. Without `resetKey` it is always trailing-debounced.
 */
const useDebounced = function <T>(value: T, delayMs = 300, resetKey?: unknown): T {
    const [debounced, setDebounced] = useState<T>(value);
    const [seededResetKey, setSeededResetKey] = useState<unknown>(resetKey);

    if (resetKey !== undefined && resetKey !== seededResetKey) {
        setSeededResetKey(resetKey);
        setDebounced(value);
    }

    useEffect(() => {
        const id = setTimeout(() => {
            setDebounced(value);
        }, delayMs);

        return () => {
            clearTimeout(id);
        };
    }, [value, delayMs]);

    return debounced;
};

export default useDebounced;
