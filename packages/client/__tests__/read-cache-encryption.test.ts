import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QUERY_CACHE_DEBOUNCE_MS } from "../src/client-tuning";
import { LunoraClient } from "../src/lunora-client";
import { createInMemoryQueryCache } from "../src/query-cache";
import type { PersistenceEncryption, QueryCacheAdapter } from "../src/types";
import { createSocketHarness, fnRef } from "./lib/harness";

/**
 * `LunoraClient` seals its read cache through the `encryption` option. The adapter-level cases live in
 * `persistence-encryption.test.ts`; these go through the client, so a regression in how it wires the
 * wrapper (or reads the cache back) cannot hide behind them.
 */

const generateKey = async (): Promise<CryptoKey> => crypto.subtle.generateKey({ length: 256, name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

const encryptionWith = (key: CryptoKey): PersistenceEncryption => {
    return { getKey: async () => key };
};

const { sockets, WebSocket } = createSocketHarness();

const makeClient = (queryCache: QueryCacheAdapter, encryption: PersistenceEncryption | undefined): LunoraClient =>
    new LunoraClient({
        encryption,
        fetch: async () => Response.json({}),
        heartbeatIntervalMs: 0,
        hydrateOnStart: true,
        persistence: false,
        queryCache,
        url: "http://app.test",
        WebSocket,
    });

/** Session 1: a client that subscribed and cached a server frame under `encryption`. */
const writeCache = async (inner: QueryCacheAdapter, encryption: PersistenceEncryption | undefined): Promise<void> => {
    sockets.length = 0;

    const put = vi.spyOn(inner, "put");
    const client = makeClient(inner, encryption);

    await client.whenReady();
    client.subscribe(fnRef("todos.list"), {}, () => {});

    const socket = sockets.at(-1);

    socket?.open();

    const subscribeId = socket?.frames().find((message) => message.type === "subscribe")?.id;

    socket?.receive({ cursor: 7, data: [{ _id: "t1", text: "cached row" }], id: subscribeId, type: "data" });

    // Sealing is async, so the debounce firing is not the write landing: wait for the put itself.
    await vi.advanceTimersByTimeAsync(QUERY_CACHE_DEBOUNCE_MS);
    await vi.waitFor(() => {
        expect(put).toHaveBeenCalledTimes(1);
    });
    await Promise.all(put.mock.results.map(async (result) => result.value));

    client.close();
};

const seededValue = async (inner: QueryCacheAdapter, encryption: PersistenceEncryption | undefined): Promise<unknown> => {
    sockets.length = 0;

    const client = makeClient(inner, encryption);

    await client.whenReady();

    let seeded: unknown;

    client.subscribe(fnRef("todos.list"), {}, (value) => {
        seeded = value;
    });
    client.close();

    return seeded;
};

describe("durable read cache under encryption", () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("stores a sealed row under a digest key, and a later session with the same key seeds from it", async () => {
        expect.hasAssertions();

        const key = await generateKey();
        const inner = createInMemoryQueryCache();

        await writeCache(inner, encryptionWith(key));

        const stored = await inner.load();

        expect(stored).toHaveLength(1);
        expect(stored[0]?.key).toMatch(/^[0-9a-f]{64}$/u);
        expect(stored[0]?.sealed).toBeDefined();
        expect(JSON.stringify(stored)).not.toMatch(/cached row|todos\.list/u);

        await expect(seededValue(inner, encryptionWith(key))).resolves.toStrictEqual([{ _id: "t1", text: "cached row" }]);
    });

    it("does not seed from a row sealed under another key, and purges it", async () => {
        expect.hasAssertions();

        const inner = createInMemoryQueryCache();

        await writeCache(inner, encryptionWith(await generateKey()));

        await expect(seededValue(inner, encryptionWith(await generateKey()))).resolves.toBeUndefined();

        await vi.waitFor(async () => {
            await expect(inner.load()).resolves.toStrictEqual([]);
        });
    });

    it("reports the rows it purged through onQueryCacheUnreadable, before whenReady resolves under hydrateOnStart", async () => {
        expect.assertions(3);

        const inner = createInMemoryQueryCache();

        await writeCache(inner, undefined);

        const onQueryCacheUnreadable = vi.fn<(event: { reason: "plaintext" | "undecryptable" }) => void>();
        const client = new LunoraClient({
            encryption: encryptionWith(await generateKey()),
            fetch: async () => Response.json({}),
            heartbeatIntervalMs: 0,
            hydrateOnStart: true,
            onQueryCacheUnreadable,
            persistence: false,
            queryCache: inner,
            url: "http://app.test",
            WebSocket,
        });

        await client.whenReady();
        client.close();

        expect(onQueryCacheUnreadable.mock.calls).toStrictEqual([[{ reason: "plaintext" }]]);
        await expect(inner.load()).resolves.toStrictEqual([]);
    });

    it("stores the value in the clear when no key is configured, as before", async () => {
        expect.hasAssertions();

        const inner = createInMemoryQueryCache();

        await writeCache(inner, undefined);

        const [row] = await inner.load();

        expect(row?.key).toBe("todos.list::{}::");
        expect(row?.sealed).toBeUndefined();
        expect(row?.value).toStrictEqual([{ _id: "t1", text: "cached row" }]);
    });
});
