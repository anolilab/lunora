/** Map `items` through `fn` with at most `concurrency` in flight, preserving order. */
const mapPooled = async <T, R>(items: ReadonlyArray<T>, concurrency: number, function_: (item: T) => Promise<R>): Promise<R[]> => {
    const results: R[] = [];
    let cursor = 0;
    const runWorker = async (): Promise<void> => {
        while (cursor < items.length) {
            const index = cursor;

            cursor += 1;
            // eslint-disable-next-line no-await-in-loop, @typescript-eslint/no-unnecessary-type-assertion -- a worker processes its share sequentially (`concurrency` run in parallel); the assertion is required under noUncheckedIndexedAccess
            results[index] = await function_(items[index] as T);
        }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, runWorker));

    return results;
};

export default mapPooled;
