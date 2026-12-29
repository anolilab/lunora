/**
 * Resolve after `ms`, or immediately when `signal` aborts first. An already-aborted
 * signal never fires `abort` again, so it is checked up front rather than waited on.
 * The abort listener is removed on either path so a long-lived signal does not
 * accumulate one closure per delay.
 */
export const abortableSleep = async (ms: number, signal: AbortSignal): Promise<void> => {
    if (signal.aborted) {
        return;
    }

    await new Promise<void>((resolve) => {
        let timer: ReturnType<typeof setTimeout> | undefined;

        const onAbort = (): void => {
            clearTimeout(timer);
            resolve();
        };

        timer = setTimeout(() => {
            signal.removeEventListener("abort", onAbort);
            resolve();
        }, ms);

        signal.addEventListener("abort", onAbort, { once: true });
    });
};
