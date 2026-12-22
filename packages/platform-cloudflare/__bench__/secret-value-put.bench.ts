import { beforeAll, describe, test } from "vitest";

import { createSecretValueStore } from "../src/cloudflare-host";

/**
 * `put` on the secret value store at a steady 500 live secrets, each put expiring about one old record. After
 * writing, `put` sweeps expired records, and the sweep must list only records already expired: refs lead with
 * their zero-padded expiry, so an `end` bound at "now" keeps live records out of the page. Listing from the start
 * of the prefix instead reads a full page of 32 records per put, 31 of them live, and this bench slows by several
 * times.
 *
 * The storage double behaves like Durable Object storage where it matters here: keys stay sorted by their bytes,
 * `list` honours `prefix`, `end` and `limit`, and every record it returns is a structured clone, as DO storage
 * deserializes each one. Reading a record therefore costs work, as it costs a billed row read in production.
 */

const LIVE = 500;
const PUTS = 50;
const STEP_MS = 1000;
const TTL_MS = LIVE * STEP_MS;
const SEALED = "x".repeat(256);

interface ListOptions {
    end?: string;
    limit?: number;
    prefix?: string;
}

const sortedStorage = () => {
    const keys: string[] = [];
    const values = new Map<string, unknown>();

    /** Index of the first key not below `key`. */
    const lowerBound = (key: string): number => {
        let low = 0;
        let high = keys.length;

        while (low < high) {
            const middle = Math.floor((low + high) / 2);

            if ((keys[middle] as string) < key) {
                low = middle + 1;
            } else {
                high = middle;
            }
        }

        return low;
    };

    const txn = {
        delete: async (key: string): Promise<boolean> => {
            const at = lowerBound(key);

            if (keys[at] !== key) {
                return false;
            }

            keys.splice(at, 1);

            return values.delete(key);
        },
        get: async <T>(key: string): Promise<T | undefined> => structuredClone(values.get(key)) as T | undefined,
        put: async (key: string, value: unknown): Promise<void> => {
            if (!values.has(key)) {
                keys.splice(lowerBound(key), 0, key);
            }

            values.set(key, structuredClone(value));
        },
    };

    return {
        ...txn,
        list: async <T>(options: ListOptions = {}): Promise<Map<string, T>> => {
            const listed = new Map<string, T>();

            for (let at = lowerBound(options.prefix ?? ""); at < keys.length && listed.size < (options.limit ?? Infinity); at += 1) {
                const key = keys[at] as string;

                if ((options.prefix !== undefined && !key.startsWith(options.prefix)) || (options.end !== undefined && key >= options.end)) {
                    break;
                }

                listed.set(key, structuredClone(values.get(key)) as T);
            }

            return listed;
        },
        size: (): number => keys.length,
        transaction: async <T>(closure: (t: typeof txn) => Promise<T>): Promise<T> => closure(txn),
    };
};

const storage = sortedStorage();
let now = 1_700_000_000_000;
const store = createSecretValueStore(storage, { now: () => now });

const putOne = async (): Promise<void> => {
    now += STEP_MS;
    await store.put(async () => SEALED, { scope: "session", ttlMs: TTL_MS });
};

// Fill to the steady state: from here every put adds one record and the sweep expires one.
beforeAll(async () => {
    for (let index = 0; index < LIVE; index += 1) {
        // eslint-disable-next-line no-await-in-loop -- sequential seed puts on one clock
        await putOne();
    }
});

describe("secret value put — 500 live secrets", () => {
    test("50 puts, each sweeping one expired record", async ({ bench }) => {
        await bench("50 puts, each sweeping one expired record", async () => {
            for (let index = 0; index < PUTS; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- sequential puts on one clock
                await putOne();
            }

            if (storage.size() > LIVE + 1) {
                throw new Error(`the sweep fell behind: ${String(storage.size())} records`);
            }
        }).run();
    });
});
