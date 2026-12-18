import type { KvGetOptions, KVNamespaceLike, KvValueType } from "../../src/kv/types";

/**
 * Builds a `KVNamespaceLike["get"]` from a single-key reader. Like the real binding, an array of keys
 * resolves to a `Map` holding every requested key, with the reader's answer (`null` when absent) per key.
 */
const kvGet = (read: (key: string, options?: KvGetOptions | KvValueType) => Promise<unknown>): KVNamespaceLike["get"] => {
    const get = async (key: string | string[], options?: KvGetOptions | KvValueType): Promise<unknown> => {
        if (typeof key === "string") {
            return read(key, options);
        }

        return new Map(await Promise.all(key.map(async (single) => [single, await read(single, options)] as const)));
    };

    // The overloaded signature cannot be written as one arrow; the body above satisfies both arms.
    return get as KVNamespaceLike["get"];
};

export default kvGet;
