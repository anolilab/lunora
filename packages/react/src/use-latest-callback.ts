import type { SubscriptionErrorCallback } from "@lunora/client";
import { useCallback, useEffect, useRef } from "react";

/**
 * `onError` as a function whose identity never changes and that calls the latest one, so an inline handler does not
 * re-attach the effect that registers it. The ref is read only when the returned function runs, which is why it is
 * built here: handed on from a component body, the compiler would see a ref-reading function passed along during render.
 */
const useLatestCallback = (onError: SubscriptionErrorCallback | undefined): SubscriptionErrorCallback => {
    const onErrorRef = useRef(onError);

    useEffect(() => {
        onErrorRef.current = onError;
    });

    return useCallback<SubscriptionErrorCallback>((error) => {
        onErrorRef.current?.(error);
    }, []);
};

export default useLatestCallback;
