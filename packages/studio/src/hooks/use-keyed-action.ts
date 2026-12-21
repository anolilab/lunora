import { useState } from "react";

import { errorMessage } from "../lib/internal";

/**
 * Track busy and error state per key (a row, an incident), so two overlapping writes disable only
 * their own row: the first to settle must not clear the other's busy flag or overwrite its error,
 * which a single flag does (it is last-writer-wins). Every mutation copies the previous Set or Map, so
 * a concurrent write for another key is untouched.
 *
 * `run` clears only its key's earlier error, marks only that key busy, awaits the action and turns a
 * rejection into that key's error rather than a throw (a failed write must not blank the panel).
 * `settled` runs once the action is over, before the busy flag clears, so a re-read it starts is
 * already under way when the row re-enables. There is no `finally`: the React compiler bails on it, so
 * the catch swallows and the trailing reset always runs.
 */
const useKeyedAction = (): {
    busyKeys: ReadonlySet<string>;
    errors: ReadonlyMap<string, string>;
    run: (key: string, action: () => Promise<void>, settled?: () => void) => Promise<void>;
} => {
    const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(() => new Set<string>());
    const [errors, setErrors] = useState<ReadonlyMap<string, string>>(() => new Map<string, string>());

    const run = async (key: string, action: () => Promise<void>, settled?: () => void): Promise<void> => {
        setErrors((previous) => {
            if (!previous.has(key)) {
                return previous;
            }

            const next = new Map(previous);

            next.delete(key);

            return next;
        });
        setBusyKeys((previous) => new Set(previous).add(key));

        try {
            await action();
        } catch (error_) {
            setErrors((previous) => new Map(previous).set(key, errorMessage(error_)));
        }

        settled?.();
        setBusyKeys((previous) => {
            const next = new Set(previous);

            next.delete(key);

            return next;
        });
    };

    return { busyKeys, errors, run };
};
export default useKeyedAction;
