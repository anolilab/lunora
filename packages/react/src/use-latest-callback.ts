import { useCallback, useEffect, useRef } from "react";

/**
 * A callback whose identity never changes and that calls the latest one, so an inline `onError`/`onAnswered` does not
 * re-attach the effect that registers it. The ref is read only when the returned function runs, which is why it is
 * built here: handed on from a component body, the compiler would see a ref-reading function passed along during render.
 */
const useLatestCallback = function <A>(callback: ((argument: A) => void) | undefined): (argument: A) => void {
    const callbackRef = useRef(callback);

    useEffect(() => {
        callbackRef.current = callback;
    });

    return useCallback((argument: A): void => {
        callbackRef.current?.(argument);
    }, []);
};

export default useLatestCallback;
