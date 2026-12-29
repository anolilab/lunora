import type { LunoraAdminClient } from "@lunora/client/admin";
import type { Dispatch, SetStateAction } from "react";
import { useEffect, useState } from "react";

import { errorMessage, fireAndForget } from "../lib/internal";
import useStudioClient from "./use-studio-client";

// eslint-disable-next-line unicorn/no-null -- the "not loaded" / "nothing selected" sentinel; consumers test `!== null`
const NONE = null;

interface SelectableList<T> {
    readonly error: null | string;
    /** `null` until the first load resolves, and again after a failed one. */
    readonly items: null | T[];
    readonly selected: null | string;
    readonly setSelected: Dispatch<SetStateAction<null | string>>;
}

/**
 * Load a list once per client and select its first item unless one is already selected.
 * `load` and `keyOf` are effect dependencies, so pass identities that are stable across renders.
 */
// eslint-disable-next-line func-style -- a generic arrow in a `.ts` file fails the build, see `use-mirrored-ref.ts`
function useSelectableList<T>(load: (client: LunoraAdminClient) => Promise<T[]>, keyOf: (item: T) => string): SelectableList<T> {
    const client = useStudioClient();
    const [items, setItems] = useState<null | T[]>(NONE);
    const [error, setError] = useState<null | string>(NONE);
    const [selected, setSelected] = useState<null | string>(NONE);

    useEffect(() => {
        const token = { cancelled: false };

        fireAndForget(
            (async (): Promise<void> => {
                try {
                    const result = await load(client);

                    if (!token.cancelled) {
                        setItems(result);
                        setError(NONE);
                        setSelected((current) => current ?? (result[0] === undefined ? NONE : keyOf(result[0])));
                    }
                } catch (error_) {
                    if (!token.cancelled) {
                        setItems(NONE);
                        setError(errorMessage(error_));
                    }
                }
            })(),
        );

        return () => {
            token.cancelled = true;
        };
    }, [client, load, keyOf]);

    return { error, items, selected, setSelected };
}

export default useSelectableList;
