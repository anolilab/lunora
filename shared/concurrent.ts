/**
 * Order-preserving bounded concurrent map: run `function_` over `items` with at
 * most `limit` in flight. Results land at their item's index.
 *
 * Failure semantics: on the first rejection this does NOT reject eagerly like
 * `Promise.all`. It records the first error, stops every worker from pulling any
 * NEW item, then waits for all already-in-flight calls to settle before
 * re-throwing that first error. Eager rejection would leave sibling calls running
 * past the caller's `catch`, and a retry could then race a call this invocation
 * already had in flight. Already-completed work is not rolled back.
 */
export const concurrentMap = async <T, R>(items: ReadonlyArray<T>, limit: number, function_: (item: T, index: number) => Promise<R>): Promise<R[]> => {
    if (!Number.isInteger(limit) || limit < 1) {
        throw new RangeError("concurrentMap: `limit` must be a positive integer");
    }

    if (items.length === 0) {
        return [];
    }

    const effectiveLimit = Math.min(limit, items.length);
    const results: R[] = Array.from({ length: items.length });
    let cursor = 0;
    let failed = false;
    let firstError: unknown;

    const worker = async (): Promise<void> => {
        for (;;) {
            // Calls already awaited below still settle (they are not cancelled),
            // which is what guarantees quiescence by the time this function throws.
            if (failed) {
                return;
            }

            const index = cursor;

            cursor += 1;

            if (index >= items.length) {
                return;
            }

            try {
                // eslint-disable-next-line no-await-in-loop -- serial await per worker IS the bounded-concurrency mechanism
                results[index] = await function_(items[index] as T, index);
            } catch (error) {
                // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- `failed` is set by other concurrent workers; not statically const
                if (!failed) {
                    failed = true;
                    firstError = error;
                }

                return;
            }
        }
    };

    await Promise.all(Array.from({ length: effectiveLimit }, () => worker()));

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- `failed` is set inside the worker callbacks; not statically const
    if (failed) {
        throw firstError;
    }

    return results;
};
