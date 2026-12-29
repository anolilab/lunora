/** Sends in flight on a broadcast page unless the app sets `concurrency`; always on a retry job and across the tokens of one FCM `send`. */
const DEFAULT_PUSH_CONCURRENCY = 10;

/**
 * Run `task` over `items` with at most `limit` in flight; results keep the order of `items`.
 * `task` must not reject: the first rejection rejects the whole call while the other workers keep running.
 */
const mapWithConcurrency = async <T, R>(items: ReadonlyArray<T>, limit: number, task: (item: T) => Promise<R>): Promise<R[]> => {
    const results: R[] = Array.from({ length: items.length });
    let cursor = 0;

    const worker = async (): Promise<void> => {
        while (cursor < items.length) {
            const index = cursor;

            cursor += 1;
            // eslint-disable-next-line no-await-in-loop -- worker drains a shared queue; concurrency is bounded by the pool
            results[index] = await task(items[index] as T);
        }
    };

    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));

    return results;
};

export { DEFAULT_PUSH_CONCURRENCY, mapWithConcurrency };
