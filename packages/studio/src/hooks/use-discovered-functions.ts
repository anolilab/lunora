import { useEffect, useState } from "react";

import { errorMessage } from "../lib/internal";
import type { FunctionDescriptor } from "../lib/types";
import useStudioClient from "./use-studio-client";

/**
 * The functions a panel offers: the host's list verbatim when given, otherwise whatever
 * `client.listFunctions()` has discovered (empty until it resolves).
 */
const useDiscoveredFunctions = (functionsProp: FunctionDescriptor[] | undefined): { discoverError: string | undefined; functions: FunctionDescriptor[] } => {
    const client = useStudioClient();
    const [discovered, setDiscovered] = useState<FunctionDescriptor[]>();
    const [discoverError, setDiscoverError] = useState<string>();

    useEffect(() => {
        if (functionsProp !== undefined) {
            return undefined;
        }

        let cancelled = false;

        client
            .listFunctions()
            .then((list) => {
                if (!cancelled) {
                    setDiscovered(list);
                }

                return list;
            })
            .catch((error_: unknown) => {
                if (!cancelled) {
                    setDiscoverError(errorMessage(error_));
                }
            });

        return () => {
            cancelled = true;
        };
    }, [client, functionsProp]);

    return { discoverError, functions: functionsProp ?? discovered ?? [] };
};

export default useDiscoveredFunctions;
