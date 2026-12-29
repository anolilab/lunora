/**
 * Serialize async work per key inside one isolate. The caller must still hold a
 * durable guard (a unique index or compare-and-set) when two isolates can race.
 */
const createKeyedLock = () => {
    const keyedLocks = new Map<string, Promise<unknown>>();

    return async <T>(key: string, work: () => Promise<T>): Promise<T> => {
        const previous = keyedLocks.get(key) ?? Promise.resolve();
        const current = previous.catch(() => undefined).then(work);

        keyedLocks.set(key, current);

        try {
            return await current;
        } finally {
            if (keyedLocks.get(key) === current) {
                keyedLocks.delete(key);
            }
        }
    };
};

const withKeyLock = createKeyedLock();

export { createKeyedLock, withKeyLock };
