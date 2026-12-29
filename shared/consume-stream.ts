interface CancellableIterable<T> extends AsyncIterable<T> {
    cancel: () => void;
}

interface StreamConsumer<T> {
    onChunk: (chunk: T) => void;
    onComplete: () => void;
    onError: (error: Error) => void;
}

/**
 * Pump `iterable` into `consumer` until it completes, errors, or is cleaned up.
 * The loop runs in a background async IIFE so the calling effect stays
 * synchronous. `cancel` only cancels the iterable (the loop then reports
 * completion); `cleanup` also stops every callback, for a consumer that has gone away.
 *
 * A declaration, not a generic arrow: the React adapter's Babel pass reads `<T>(` in an inlined file as JSX.
 */
export function consumeStream<T>(iterable: CancellableIterable<T>, consumer: StreamConsumer<T>): { cancel: () => void; cleanup: () => void } {
    let active = true;
    let cancelled = false;

    const cancel = (): void => {
        if (cancelled) {
            return;
        }

        cancelled = true;
        iterable.cancel();
    };

    // eslint-disable-next-line no-void -- fire-and-forget: the try/catch inside routes every error into `onError`.
    void (async () => {
        try {
            for await (const chunk of iterable) {
                // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- `cleanup` flips `active` between awaits; TS's static flow analysis can't see the async mutation, so this guard is real, not dead.
                if (!active) {
                    return;
                }

                consumer.onChunk(chunk);
            }

            // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- `cleanup` may have flipped `active` while the iterator was awaiting; the guard is real, not dead.
            if (active) {
                consumer.onComplete();
            }
        } catch (error: unknown) {
            // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- `cleanup` may have flipped `active` while the iterator was awaiting; the guard is real, not dead.
            if (!active) {
                return;
            }

            consumer.onError(error instanceof Error ? error : new Error(String(error)));
        }
    })();

    return {
        cancel,
        cleanup: (): void => {
            active = false;
            cancel();
        },
    };
}
