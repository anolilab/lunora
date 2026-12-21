import { encodeWire } from "@lunora/wire";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";

import { createAsyncStorageQueryCache } from "../src/async-storage-query-cache";
import { createIndexedDbQueryCache, createInMemoryQueryCache } from "../src/query-cache";
import sealQueryCache from "../src/sealed-query-cache";
import type { CachedQuery } from "../src/types";
import { CACHE_KEY, encryptionWith, entry, generateKey } from "./encryption-fixtures";

describe("query cache encryption", () => {
    it("round trips an entry, and the stored row names neither the key nor the value", async () => {
        expect.assertions(6);

        const key = await generateKey();
        const inner = createInMemoryQueryCache();
        const cache = sealQueryCache(inner, encryptionWith(key));

        await cache.put(CACHE_KEY, entry());

        const rows = await inner.load();

        expect(rows).toHaveLength(1);
        expect(rows[0]?.key).toMatch(/^[0-9a-f]{64}$/u);
        expect(rows[0]?.ts).toBe(1000);
        expect(JSON.stringify(rows)).not.toMatch(/notes|private row|alice/u);

        const [restored] = await cache.load();

        expect(restored).toMatchObject({ identity: "subj:alice", key: CACHE_KEY, serverCursor: 7, ts: 1000 });
        expect((restored?.value as { rows: { when: Date }[] }).rows[0]?.when).toStrictEqual(new Date("2026-01-02T03:04:05Z"));
    });

    it("persists and restores a value nested as deep as the live read path accepts", async () => {
        expect.assertions(3);

        // The value sits 64 array levels down: a server frame's `data` is decoded from depth 0, so sealing the
        // whole entry (the value one level deeper) must not turn a readable result into one that is not stored.
        let deep: unknown = 7n;

        for (let level = 0; level < 64; level += 1) {
            deep = [deep];
        }

        expect(() => encodeWire(deep)).not.toThrow();

        const key = await generateKey();
        const cache = sealQueryCache(createInMemoryQueryCache(), encryptionWith(key));

        await cache.put(CACHE_KEY, entry({ value: deep }));

        const [restored] = await cache.load();
        let leaf: unknown = restored?.value;

        for (let level = 0; level < 64; level += 1) {
            [leaf] = leaf as unknown[];
        }

        expect(restored?.key).toBe(CACHE_KEY);
        expect(leaf).toBe(7n);
    });

    it("removes a plaintext row from before encryption, and retries the removal on the next boot when the store refused it", async () => {
        expect.assertions(4);

        const inner = createInMemoryQueryCache();
        const remove = vi.spyOn(inner, "remove").mockRejectedValueOnce(new Error("storage busy"));

        await inner.put("legacy::{}::", entry());

        const cache = sealQueryCache(inner, encryptionWith(await generateKey()));

        // Never served, even though it could not be deleted this time.
        await expect(cache.load()).resolves.toStrictEqual([]);
        await expect(inner.load()).resolves.toHaveLength(1);

        await expect(cache.load()).resolves.toStrictEqual([]);

        expect(remove).toHaveBeenCalledTimes(2);
    });

    it("reports a plaintext row once with its reason and nothing of the row, and again when the store refused the removal", async () => {
        expect.assertions(4);

        const inner = createInMemoryQueryCache();

        vi.spyOn(inner, "remove").mockRejectedValueOnce(new Error("storage busy"));
        await inner.put(CACHE_KEY, entry({ value: "private row" }));

        const onUnreadable = vi.fn<(event: { reason: "plaintext" | "undecryptable" }) => void>();
        const cache = sealQueryCache(inner, encryptionWith(await generateKey()), onUnreadable);

        await cache.load();

        expect(onUnreadable.mock.calls).toStrictEqual([[{ reason: "plaintext" }]]);
        expect(JSON.stringify(onUnreadable.mock.calls)).not.toMatch(/notes|private row|alice/u);

        await cache.load();

        expect(onUnreadable).toHaveBeenCalledTimes(2);

        await cache.load();

        // The second load removed it, so a clean load is silent.
        expect(onUnreadable).toHaveBeenCalledTimes(2);
    });

    it("reports a sealed row that does not open as undecryptable", async () => {
        expect.assertions(1);

        const inner = createInMemoryQueryCache();

        await sealQueryCache(inner, encryptionWith(await generateKey())).put(CACHE_KEY, entry());

        const onUnreadable = vi.fn<(event: { reason: "plaintext" | "undecryptable" }) => void>();

        await sealQueryCache(inner, encryptionWith(await generateKey()), onUnreadable).load();

        expect(onUnreadable.mock.calls).toStrictEqual([[{ reason: "undecryptable" }]]);
    });

    it("does not report a load that drops nothing", async () => {
        expect.assertions(2);

        const key = await generateKey();
        const inner = createInMemoryQueryCache();
        const onUnreadable = vi.fn<(event: { reason: "plaintext" | "undecryptable" }) => void>();
        const cache = sealQueryCache(inner, encryptionWith(key), onUnreadable);

        await cache.load();
        await cache.put(CACHE_KEY, entry());

        await expect(cache.load()).resolves.toHaveLength(1);
        expect(onUnreadable).not.toHaveBeenCalled();
    });

    it("loads the readable rows even when the hook throws", async () => {
        expect.assertions(3);

        const key = await generateKey();
        const inner = createInMemoryQueryCache();
        const onUnreadable = vi.fn<(event: { reason: "plaintext" | "undecryptable" }) => void>(() => {
            throw new Error("hook failed");
        });
        const cache = sealQueryCache(inner, encryptionWith(key), onUnreadable);

        await inner.put("legacy::{}::", entry());
        await cache.put(CACHE_KEY, entry());

        const rows = await cache.load();

        expect(rows.map((row) => row.key)).toStrictEqual([CACHE_KEY]);
        expect(onUnreadable).toHaveBeenCalledTimes(1);
        await expect(inner.load()).resolves.toHaveLength(1);
    });

    it("keeps a replacement written while load was still resolving the key for the row it replaced", async () => {
        expect.assertions(2);

        const oldKey = await generateKey();
        const newKey = await generateKey();
        const inner = createInMemoryQueryCache();

        await sealQueryCache(inner, encryptionWith(oldKey)).put(CACHE_KEY, entry({ value: "old" }));

        let release!: () => void;
        const slow = new Promise<void>((resolve) => {
            release = resolve;
        });
        let keyAsked!: () => void;
        const asked = new Promise<void>((resolve) => {
            keyAsked = resolve;
        });
        let calls = 0;
        const cache = sealQueryCache(inner, {
            getKey: async () => {
                calls += 1;

                // The load asks first and waits; the write that follows gets its key at once.
                if (calls === 1) {
                    keyAsked();
                    await slow;
                }

                return newKey;
            },
        });
        const loading = cache.load();

        await asked;
        await cache.put(CACHE_KEY, entry({ value: "new" }));
        release();

        await expect(loading).resolves.toStrictEqual([]);
        await expect(cache.load()).resolves.toMatchObject([{ key: CACHE_KEY, value: "new" }]);
    });

    it("removes an entry by its real key and clears the store", async () => {
        expect.assertions(3);

        const inner = createInMemoryQueryCache();
        const cache = sealQueryCache(inner, encryptionWith(await generateKey()));

        await cache.put(CACHE_KEY, entry());
        await cache.put("other::{}::", entry());
        await cache.remove(CACHE_KEY);

        const remaining = await cache.load();

        expect(remaining.map((row) => row.key)).toStrictEqual(["other::{}::"]);

        await cache.clear();

        await expect(inner.load()).resolves.toStrictEqual([]);
        await expect(cache.load()).resolves.toStrictEqual([]);
    });

    it.each([
        [
            "tampered ciphertext",
            (row: CachedQuery & { key: string }) => {
                const raw = atob(row.sealed?.ct ?? "");

                return { ...row, sealed: { ...row.sealed!, ct: btoa(String.fromCodePoint((raw.codePointAt(0)! + 1) % 256) + raw.slice(1)) } };
            },
        ],
        [
            "a row moved to another storage key",
            (row: CachedQuery & { key: string }) => {
                return { ...row, key: "f".repeat(64) };
            },
        ],
        [
            "a row relabelled with another version",
            (row: CachedQuery & { key: string }) => {
                return { ...row, version: "v9" };
            },
        ],
    ])("discards %s instead of hydrating it", async (_name, alter) => {
        expect.assertions(2);

        const key = await generateKey();
        const source = createInMemoryQueryCache();

        await sealQueryCache(source, encryptionWith(key)).put(CACHE_KEY, entry({ version: "v1" }));

        const [row] = await source.load();
        const inner = createInMemoryQueryCache();

        await inner.put(alter(row!).key, alter(row!));

        await expect(sealQueryCache(inner, encryptionWith(key)).load()).resolves.toStrictEqual([]);

        await vi.waitFor(async () => {
            await expect(inner.load()).resolves.toStrictEqual([]);
        });
    });

    it("discards a row sealed under another key, a plaintext row from before encryption, and everything when the provider rejects", async () => {
        expect.assertions(3);

        const source = createInMemoryQueryCache();

        await sealQueryCache(source, encryptionWith(await generateKey())).put(CACHE_KEY, entry());

        const [row] = await source.load();
        const inner = createInMemoryQueryCache();

        await inner.put(row!.key, row!);
        await inner.put("legacy::{}::", entry());

        await expect(sealQueryCache(inner, encryptionWith(await generateKey())).load()).resolves.toStrictEqual([]);

        await inner.put("legacy::{}::", entry());

        const rejecting = sealQueryCache(inner, {
            getKey: async () => {
                throw new Error("keystore locked");
            },
        });

        await expect(rejecting.load()).resolves.toStrictEqual([]);

        await vi.waitFor(async () => {
            await expect(inner.load()).resolves.toStrictEqual([]);
        });
    });

    it("refuses to write when the key cannot be had, leaving nothing in the store", async () => {
        expect.assertions(2);

        const inner = createInMemoryQueryCache();
        const cache = sealQueryCache(inner, {
            getKey: () => {
                throw new Error("no key");
            },
        });

        await expect(cache.put(CACHE_KEY, entry())).rejects.toThrow("no key");
        await expect(inner.load()).resolves.toStrictEqual([]);
    });

    it("round trips through the AsyncStorage cache, where the whole cache is one wire-encoded blob", async () => {
        expect.assertions(3);

        const items = new Map<string, string>();
        const inner = createAsyncStorageQueryCache({
            storage: {
                getItem: async (name) => items.get(name) ?? null,
                removeItem: async (name) => {
                    items.delete(name);
                },
                setItem: async (name, value) => {
                    items.set(name, value);
                },
            },
        });
        const cache = sealQueryCache(inner, encryptionWith(await generateKey()));

        await cache.put(CACHE_KEY, entry());

        const [restored] = await cache.load();

        expect(restored).toMatchObject({ key: CACHE_KEY, ts: 1000 });
        expect((restored?.value as { rows: { secret: string }[] }).rows[0]?.secret).toBe("private row");
        expect([...items.values()].join("")).not.toMatch(/private row|notes:list|alice/u);
    });

    it("is the adapter itself when no key is configured", () => {
        expect.assertions(1);

        const inner = createInMemoryQueryCache();

        expect(sealQueryCache(inner, undefined)).toBe(inner);
    });

    it("works over the IndexedDB adapter and keeps its LRU index on the readable timestamp", async () => {
        expect.assertions(2);

        const inner = createIndexedDbQueryCache({ indexedDB: new IDBFactory(), maxEntries: 2 });
        const cache = sealQueryCache(inner, encryptionWith(await generateKey()));

        await cache.put("a::{}::", entry({ ts: 1 }));
        await cache.put("b::{}::", entry({ ts: 2 }));
        await cache.put("c::{}::", entry({ ts: 3 }));

        const opened = await cache.load();
        const stored = await inner.load();

        expect(opened.map((row) => row.key).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["b::{}::", "c::{}::"]);
        expect(stored.every((row) => /^[0-9a-f]{64}$/u.test(row.key))).toBe(true);
    });
});
