import { afterEach, describe, expect, it, vi } from "vitest";

import { createAsyncStoragePersistence } from "../src/async-storage-persistence";
import type { QueuedMutation } from "../src/offline-queue";
import { OfflineQueue } from "../src/offline-queue";
import { createInMemoryPersistence } from "../src/persistence";
import type { PersistedMutation, PersistenceAdapter } from "../src/types";
import { encryptionWith, generateKey } from "./encryption-fixtures";
import { createQueueingClient, fnRef } from "./lib/harness";

/**
 * Wraps `inner` so the first append of each id in `rejectOnce` fails, and reports each finished
 * append (landed or rejected) so a test waits on that milestone instead of a clock.
 */
const watched = (
    inner: PersistenceAdapter,
    rejectOnce: ReadonlyArray<string> = [],
): { adapter: PersistenceAdapter; ended: (count: number) => Promise<void> } => {
    const rejecting = new Set(rejectOnce);
    const waiters: { count: number; resolve: () => void }[] = [];
    let finished = 0;
    const note = (): void => {
        finished += 1;

        for (const waiter of waiters) {
            if (finished >= waiter.count) {
                waiter.resolve();
            }
        }
    };

    return {
        adapter: {
            ...inner,
            append: async (mutation) => {
                try {
                    if (rejecting.delete(mutation.id)) {
                        throw new Error("QuotaExceededError");
                    }

                    await inner.append(mutation);
                } finally {
                    note();
                }
            },
        },
        ended: async (count) =>
            finished >= count
                ? undefined
                : new Promise<void>((resolve) => {
                      waiters.push({ count, resolve });
                  }),
    };
};

const issued = (queue: OfflineQueue, id: string): QueuedMutation => {
    return { args: {}, functionPath: "todos.set", id, issueSeq: queue.nextIssueSeq(), reject: () => undefined, resolve: () => undefined };
};

const replayOrder = async (store: PersistenceAdapter, options: ConstructorParameters<typeof OfflineQueue>[1] = {}): Promise<(string | undefined)[]> => {
    const queue = new OfflineQueue({}, { ...options, persistence: store });

    await queue.hydrate();

    return queue.drain().map((item) => item.id);
};

const idsOf = (stored: PersistedMutation[]): string[] => stored.map((item) => item.id);

const record = (id: string, issueSeq?: number): PersistedMutation => {
    return { args: {}, functionPath: "todos.set", id, ...(issueSeq === undefined ? {} : { issueSeq }) };
};

describe("durable writes replay in the order they were issued", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("replays a write whose append was retried after a newer one landed ahead of it", async () => {
        expect.assertions(3);

        const inner = createInMemoryPersistence();
        const { adapter, ended } = watched(inner, ["a"]);
        const queue = new OfflineQueue({}, { persistence: adapter });

        queue.enqueue(issued(queue, "a"));
        queue.enqueue(issued(queue, "b"));
        await ended(2);

        // Only B is durable yet.
        expect(idsOf(await inner.load())).toStrictEqual(["b"]);

        queue.flushUnpersisted();
        await ended(3);

        // The retry landed behind B, which is the store order that used to decide the replay order.
        expect(idsOf(await inner.load())).toStrictEqual(["b", "a"]);
        await expect(replayOrder(inner)).resolves.toStrictEqual(["a", "b"]);
    });

    it("keeps that order when the records are sealed, and keeps the number out of the clear", async () => {
        expect.assertions(3);

        const key = await generateKey();
        const inner = createInMemoryPersistence();
        const { adapter, ended } = watched(inner, ["a"]);
        const encryption = encryptionWith(key);
        const queue = new OfflineQueue({}, { encryption, persistence: adapter });

        queue.enqueue(issued(queue, "a"));
        queue.enqueue(issued(queue, "b"));
        await ended(2);

        queue.flushUnpersisted();
        await ended(3);

        const stored = await inner.load();

        expect(idsOf(stored)).toStrictEqual(["b", "a"]);
        expect(JSON.stringify(stored)).not.toContain("issueSeq");
        await expect(replayOrder(inner, { encryption })).resolves.toStrictEqual(["a", "b"]);
    });

    it("persists the issue number of a write made through the client", async () => {
        expect.assertions(2);

        const inner = createInMemoryPersistence();
        const { adapter, ended } = watched(inner);
        const { client } = createQueueingClient(adapter);

        client.mutation(fnRef("todos.set"), { text: "a" }).catch(() => undefined);
        client.mutation(fnRef("todos.set"), { text: "b" }).catch(() => undefined);
        await ended(2);

        const stored = await inner.load();
        const numbers = stored.map((item) => item.issueSeq);

        expect(numbers.every((number) => typeof number === "number")).toBe(true);
        expect(numbers[0]).toBeLessThan(numbers[1] as number);

        client.close();
    });

    it("restores a store mixing records from before the number was persisted with numbered ones", async () => {
        expect.assertions(1);

        const store = createInMemoryPersistence();

        // Store order: numbered writes out of order, with unnumbered ones from an older build among them.
        await Promise.all([record("n3", 30), record("old1"), record("n1", 10), record("old2"), record("n2", 20)].map(async (stored) => store.append(stored)));

        // The unnumbered ones predate every numbered one and keep their own store order.
        await expect(replayOrder(store)).resolves.toStrictEqual(["old1", "old2", "n1", "n2", "n3"]);
    });

    it("treats a stored number that is not a finite number as absent", async () => {
        expect.assertions(1);

        const store = createInMemoryPersistence();

        await store.append(record("n2", 20));
        await store.append({ ...record("junk"), issueSeq: "9" as unknown as number });
        await store.append({ ...record("nan"), issueSeq: Number.NaN });
        await store.append(record("n1", 10));

        await expect(replayOrder(store)).resolves.toStrictEqual(["junk", "nan", "n1", "n2"]);
    });

    it("numbers a write issued after a reload after every restored one, even if the clock is behind them", async () => {
        expect.assertions(3);

        vi.useFakeTimers();
        vi.setSystemTime(1000);

        const store = createInMemoryPersistence();

        // A prior session on a clock that was ahead of this one.
        await store.append(record("old1", 5_000_000));
        await store.append(record("old2", 5_000_005));

        const { adapter, ended } = watched(store);
        const queue = new OfflineQueue({}, { persistence: adapter });

        await queue.hydrate();

        const written = issued(queue, "new");

        expect(written.issueSeq).toBe(5_000_006);

        queue.enqueue(written);
        await ended(1);

        // The restored writes are still in the store, so the next reload must put the new one last.
        queue.clear();

        await expect(replayOrder(store)).resolves.toStrictEqual(["old1", "old2", "new"]);

        vi.setSystemTime(10_000_000);

        // Once the clock is ahead again it leads, and two writes in one millisecond stay distinct.
        const first = queue.nextIssueSeq();

        expect(queue.nextIssueSeq()).toBe(first + 1);
    });

    it("keeps a write issued while the store was still loading after the restored ones on the next reload", async () => {
        expect.assertions(1);

        vi.useFakeTimers();
        vi.setSystemTime(1000);

        const inner = createInMemoryPersistence();
        const first = watched(inner);
        const earlier = new OfflineQueue({}, { persistence: first.adapter });

        for (const id of ["restored1", "restored2", "restored3"]) {
            earlier.enqueue(issued(earlier, id));
        }

        await first.ended(3);
        earlier.clear();

        vi.setSystemTime(2000);

        const second = watched(inner);
        const booting = new OfflineQueue({}, { persistence: second.adapter });
        const hydrating = booting.hydrate();

        // Issued and appended before `hydrate` has resolved.
        booting.enqueue(issued(booting, "boot"));
        await Promise.all([hydrating, second.ended(1)]);
        booting.clear();

        await expect(replayOrder(inner)).resolves.toStrictEqual(["restored1", "restored2", "restored3", "boot"]);
    });

    it("round trips the number through the async-storage adapter's wire codec", async () => {
        expect.assertions(1);

        const items = new Map<string, string>();
        const adapter = createAsyncStoragePersistence({
            storage: {
                getItem: async (key) => items.get(key) ?? null,
                removeItem: async (key) => {
                    items.delete(key);
                },
                setItem: async (key, value) => {
                    items.set(key, value);
                },
            },
        });

        await adapter.append(record("a", 1_766_000_000_000));

        await expect(adapter.load()).resolves.toMatchObject([{ id: "a", issueSeq: 1_766_000_000_000 }]);
    });

    it("keeps the number when a restored write is restamped", async () => {
        expect.assertions(1);

        const inner = createInMemoryPersistence();
        let replaced: () => void = () => undefined;
        const replacing = new Promise<void>((resolve) => {
            replaced = resolve;
        });
        const adapter: PersistenceAdapter = {
            ...inner,
            replace: async (mutation) => {
                await inner.replace(mutation);
                replaced();
            },
        };

        await inner.append({ ...record("a", 42), identity: "old" });

        const queue = new OfflineQueue({}, { persistence: adapter });

        await queue.hydrate();
        queue.restampIdentity("old", "new");
        await replacing;

        await expect(inner.load()).resolves.toMatchObject([{ id: "a", identity: "new", issueSeq: 42 }]);
    });
});
