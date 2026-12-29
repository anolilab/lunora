import type { AsyncStorageLike } from "../../src/async-storage-persistence";

/** A `Map`-backed stand-in for React Native's async key/value store. Pass `store` to inspect every entry. */
export const createFakeAsyncStorage = (
    store = new Map<string, string>(),
): AsyncStorageLike & {
    raw: (key: string) => string | undefined;
    set: (key: string, value: string) => void;
    size: () => number;
} => {
    return {
        getItem: (key) => Promise.resolve(store.get(key) ?? null),
        raw: (key) => store.get(key),
        removeItem: (key) => {
            store.delete(key);

            return Promise.resolve();
        },
        set: (key, value) => {
            store.set(key, value);
        },
        setItem: (key, value) => {
            store.set(key, value);

            return Promise.resolve();
        },
        size: () => store.size,
    };
};
