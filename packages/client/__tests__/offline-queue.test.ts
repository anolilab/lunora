import { describe, expect, it, vi } from "vitest";

import { OfflineQueue } from "../src/offline-queue";
import { createInMemoryPersistence } from "../src/persistence";
import type { PersistenceAdapter, PersistenceErrorContext } from "../src/types";

describe("offlineQueue", () => {
    it("fIFO drain order", () => {
        expect.assertions(2);

        const queue = new OfflineQueue();
        const order: string[] = [];

        for (const path of ["a", "b", "c"]) {
            queue.enqueue({
                args: {},
                functionPath: path,
                reject: () => order.push(`fail:${path}`),
                resolve: () => order.push(`done:${path}`),
            });
        }

        const drained = queue.drain();

        expect(drained.map((d) => d.functionPath)).toEqual(["a", "b", "c"]);
        expect(queue.size).toBe(0);
    });

    it("bounded by maxItems — oldest entry is rejected on overflow", () => {
        expect.assertions(4);

        const queue = new OfflineQueue({ maxItems: 2 });
        const rejected = vi.fn<(error: unknown) => void>();

        queue.enqueue({
            args: {},
            functionPath: "old",
            reject: rejected,
            resolve: () => undefined,
        });
        queue.enqueue({ args: {}, functionPath: "mid", reject: () => undefined, resolve: () => undefined });
        queue.enqueue({ args: {}, functionPath: "new", reject: () => undefined, resolve: () => undefined });

        expect(queue.size).toBe(2);
        expect(rejected).toHaveBeenCalledTimes(1);

        const error = rejected.mock.calls[0]?.[0] as Error & { code?: string };

        expect(error.code).toBe("OFFLINE_QUEUE_OVERFLOW");

        const drained = queue.drain();

        expect(drained.map((d) => d.functionPath)).toEqual(["mid", "new"]);
    });

    it("invokes onEvict with the dropped entry and code on overflow", () => {
        expect.assertions(4);

        const onEvict = vi.fn<(entry: { functionPath: string; liveAwaiter?: boolean }, error: Error & { code?: string }) => void>();
        const queue = new OfflineQueue({ maxItems: 1 }, { onEvict });

        // A hydrated-style entry (no live awaiter) is evicted by a newer write.
        queue.enqueue({ args: {}, functionPath: "old", liveAwaiter: false, reject: () => undefined, resolve: () => undefined });
        queue.enqueue({ args: {}, functionPath: "new", liveAwaiter: true, reject: () => undefined, resolve: () => undefined });

        expect(onEvict).toHaveBeenCalledTimes(1);

        const [entry, error] = onEvict.mock.calls[0]!;

        expect(entry.functionPath).toBe("old");
        expect(entry.liveAwaiter).toBe(false);
        expect(error.code).toBe("OFFLINE_QUEUE_OVERFLOW");
    });

    it("requeue restores drained items to the front in FIFO order without re-persisting", async () => {
        expect.assertions(3);

        const persistence = createInMemoryPersistence();
        const queue = new OfflineQueue({}, { persistence });

        queue.enqueue({ args: {}, functionPath: "a", reject: () => undefined, resolve: () => undefined });
        queue.enqueue({ args: {}, functionPath: "b", reject: () => undefined, resolve: () => undefined });

        const drained = queue.drain();

        // A fresh write arrives while the drained pair is being replayed.
        queue.enqueue({ args: {}, functionPath: "c", reject: () => undefined, resolve: () => undefined });
        queue.requeue(drained);

        expect(queue.drain().map((d) => d.functionPath)).toEqual(["a", "b", "c"]);

        // requeue must not append again — the records were never unpersisted.
        const persisted = await persistence.load();

        expect(persisted.map((p) => p.functionPath)).toEqual(["a", "b", "c"]);
        expect(persisted).toHaveLength(3);
    });

    it("clear() rejects pending mutations with CLIENT_CLOSED and empties the queue", () => {
        expect.assertions(4);

        const queue = new OfflineQueue();
        const rejected = vi.fn<(error: unknown) => void>();

        queue.enqueue({ args: {}, functionPath: "a", reject: rejected, resolve: () => undefined });
        queue.clear();

        expect(queue.size).toBe(0);
        expect(rejected).toHaveBeenCalledTimes(1);

        const error = rejected.mock.calls[0]?.[0] as Error & { code?: string };

        expect(error.message).toBe("CLIENT_CLOSED");
        expect(error.code).toBe("CLIENT_CLOSED");
    });

    it("clear() rejects a write a replay has drained, once, without promising it will replay", async () => {
        expect.assertions(5);

        const persistence = createInMemoryPersistence();
        const queue = new OfflineQueue({}, { persistence });
        const rejected = vi.fn<(error: unknown) => void>();

        queue.enqueue({ args: {}, functionPath: "a", id: "w1", reject: rejected, resolve: () => undefined });
        await new Promise<void>((resolve) => {
            setTimeout(resolve, 0);
        });

        // The replay owns the write now: out of `size`, still waiting on the server.
        queue.drain();
        queue.clear();

        expect(rejected).toHaveBeenCalledTimes(1);

        const error = rejected.mock.calls[0]?.[0] as Error & { code?: string; persisted?: boolean };

        expect(error.code).toBe("CLIENT_CLOSED");
        // An in-flight replay may still settle it and remove the record, so the caller is not told it will replay.
        expect(error.persisted).toBe(false);
        expect(queue.replaying).toBe(0);
        // Closing does not remove the record itself.
        await expect(persistence.load()).resolves.toHaveLength(1);
    });
});

describe("offlineQueue — drainConflict", () => {
    it("settles an item whose precondition throws and keeps the rest queued in order", () => {
        expect.assertions(6);

        const queue = new OfflineQueue();
        const thrown = new Error("precondition blew up");
        const reject = vi.fn<(error: unknown) => void>();

        for (const path of ["a", "b", "c"]) {
            queue.enqueue({
                args: {},
                functionPath: path,
                ...(path === "b"
                    ? {
                          precondition: () => {
                              throw thrown;
                          },
                      }
                    : {}),
                reject: path === "b" ? reject : () => undefined,
                resolve: () => undefined,
            });
        }

        const conflicted = queue.drainConflict();

        expect(conflicted.map((item) => item.functionPath)).toEqual(["b"]);
        expect(reject).toHaveBeenCalledTimes(1);

        const error = reject.mock.calls[0]?.[0] as Error & { code?: string };

        expect(error.code).toBe("OFFLINE_PRECONDITION_FAILED");
        expect(error.cause).toBe(thrown);
        expect(queue.size).toBe(2);
        expect(queue.drain().map((item) => item.functionPath)).toEqual(["a", "c"]);
    });
});

describe("offlineQueue — persistence", () => {
    it("enqueue mirrors the mutation to durable storage with an assigned id", async () => {
        expect.assertions(4);

        const persistence = createInMemoryPersistence();
        const queue = new OfflineQueue({}, { persistence });

        queue.enqueue({ args: { title: "hi" }, functionPath: "posts:create", reject: () => undefined, resolve: () => undefined, shardKey: "room-1" });

        const persisted = await persistence.load();

        expect(persisted).toHaveLength(1);
        expect(persisted[0]).toMatchObject({ args: { title: "hi" }, functionPath: "posts:create", shardKey: "room-1" });
        // Runtime check that enqueue minted a non-empty string id. `toBeTypeOf`
        // (not `expectTypeOf`) is deliberate: the field is statically
        // `string | undefined`, so a compile-time type assertion would verify
        // nothing — we need to confirm an id was actually assigned at runtime.
        expect(persisted[0]?.id).toBeTypeOf("string");
        expect(persisted[0]?.id).not.toBe("");
    });

    it("enqueue persists the identity stamp alongside the record", async () => {
        expect.assertions(2);

        const persistence = createInMemoryPersistence();
        const append = vi.spyOn(persistence, "append");
        const queue = new OfflineQueue({}, { persistence });

        queue.enqueue({ args: {}, functionPath: "posts:create", identity: "1:abc", reject: () => undefined, resolve: () => undefined });

        expect(append).toHaveBeenCalledTimes(1);
        expect(append.mock.calls[0]?.[0]).toMatchObject({ functionPath: "posts:create", identity: "1:abc" });
    });

    it("hydrate restores the persisted identity stamp onto the queued item", async () => {
        expect.assertions(1);

        const persistence = createInMemoryPersistence();

        await persistence.append({ args: {}, functionPath: "a", identity: "1:abc", id: "1" });

        const queue = new OfflineQueue({}, { persistence });

        await queue.hydrate();

        const [restored] = queue.drain();

        expect(restored?.identity).toBe("1:abc");
    });

    it("hydrate reports each write dropped for a stale version once, with OFFLINE_VERSION_STALE, and keeps the rest", async () => {
        expect.assertions(8);

        const persistence = createInMemoryPersistence();

        await persistence.append({ args: { n: 1 }, clientId: "c1", functionPath: "a:one", id: "1", shardKey: "s1", version: "v1" });
        await persistence.append({ args: { n: 2 }, functionPath: "a:two", id: "2" });
        await persistence.append({ args: { n: 3 }, functionPath: "a:three", id: "3", version: "v2" });

        const onEvict =
            vi.fn<
                (
                    entry: { args: Record<string, unknown>; clientId?: string; functionPath: string; id?: string; liveAwaiter?: boolean; shardKey?: string },
                    error: Error & { code?: string },
                ) => void
            >();
        const queue = new OfflineQueue({}, { onEvict, persistence, version: "v2" });

        await queue.hydrate();

        expect(onEvict.mock.calls.map(([entry]) => entry.id)).toStrictEqual(["1", "2"]);
        expect(onEvict.mock.calls.map(([, error]) => error.code)).toStrictEqual(["OFFLINE_VERSION_STALE", "OFFLINE_VERSION_STALE"]);
        expect(onEvict.mock.calls[0]?.[0]).toMatchObject({ args: { n: 1 }, clientId: "c1", functionPath: "a:one", shardKey: "s1" });
        expect(onEvict.mock.calls[0]?.[0].liveAwaiter).toBeUndefined();
        expect(queue.drain().map((item) => item.functionPath)).toStrictEqual(["a:three"]);
        await expect(persistence.load()).resolves.toMatchObject([{ id: "3" }]);
        expect(queue.size).toBe(0);
        expect(onEvict).toHaveBeenCalledTimes(2);
    });

    it("hydrate still reports a stale write when the adapter's remove throws synchronously", async () => {
        expect.assertions(4);

        const inner = createInMemoryPersistence();

        await inner.append({ args: {}, functionPath: "a:stale", id: "1", version: "v1" });
        await inner.append({ args: {}, functionPath: "a:fresh", id: "2", version: "v2" });

        const persistence: PersistenceAdapter = {
            ...inner,
            remove: () => {
                throw new Error("remove blew up");
            },
        };
        const onEvict = vi.fn<(entry: { id?: string }, error: Error & { code?: string }) => void>();
        const onPersistenceError = vi.fn<(context: { mutationId?: string; operation: string }) => void>();
        const queue = new OfflineQueue({ onPersistenceError }, { onEvict, persistence, version: "v2" });

        await queue.hydrate();

        expect(onEvict.mock.calls.map(([entry, error]) => [entry.id, error.code])).toStrictEqual([["1", "OFFLINE_VERSION_STALE"]]);

        // The failed purge is reported from a rejection handler, a turn after `hydrate` returns.
        await vi.waitFor(() => {
            if (onPersistenceError.mock.calls.length === 0) {
                throw new Error("purge failure not reported yet");
            }
        });

        expect(onPersistenceError).toHaveBeenCalledTimes(1);
        expect(onPersistenceError.mock.calls[0]?.[0]).toMatchObject({ mutationId: "1", operation: "remove" });
        expect(queue.drain().map((item) => item.functionPath)).toStrictEqual(["a:fresh"]);
    });

    it("hydrate reports a stale id the store returns twice as one write", async () => {
        expect.assertions(1);

        const inner = createInMemoryPersistence();

        await inner.append({ args: {}, functionPath: "a", id: "1", version: "v1" });

        const persistence: PersistenceAdapter = {
            ...inner,
            load: async () => {
                const records = await inner.load();

                return [...records, ...records];
            },
        };
        const onEvict = vi.fn<() => void>();
        const queue = new OfflineQueue({}, { onEvict, persistence, version: "v2" });

        await queue.hydrate();

        expect(onEvict).toHaveBeenCalledTimes(1);
    });

    it("hydrate reports nothing and replays everything when the stored version matches or gating is off", async () => {
        expect.assertions(3);

        const persistence = createInMemoryPersistence();

        await persistence.append({ args: {}, functionPath: "a", id: "1", version: "v2" });

        const onEvict = vi.fn<() => void>();
        const gated = new OfflineQueue({}, { onEvict, persistence, version: "v2" });

        await gated.hydrate();

        expect(gated.drain().map((item) => item.functionPath)).toStrictEqual(["a"]);

        const ungated = new OfflineQueue({}, { onEvict, persistence });

        await ungated.hydrate();

        expect(ungated.size).toBe(1);
        expect(onEvict).not.toHaveBeenCalled();
    });

    it("a legacy record without an identity hydrates with identity === undefined", async () => {
        expect.assertions(1);

        const persistence = createInMemoryPersistence();

        await persistence.append({ args: {}, functionPath: "a", id: "1" });

        const queue = new OfflineQueue({}, { persistence });

        await queue.hydrate();

        const [restored] = queue.drain();

        expect(restored?.identity).toBeUndefined();
    });

    it("overflow un-persists the dropped (oldest) entry", async () => {
        expect.assertions(1);

        const persistence = createInMemoryPersistence();
        const queue = new OfflineQueue({ maxItems: 1 }, { persistence });

        queue.enqueue({ args: {}, functionPath: "old", reject: () => undefined, resolve: () => undefined });
        queue.enqueue({ args: {}, functionPath: "new", reject: () => undefined, resolve: () => undefined });

        // The removal follows the dropped entry's own append, so it lands a few turns later.
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });

        const persisted = await persistence.load();

        expect(persisted.map((m) => m.functionPath)).toEqual(["new"]);
    });

    it("hydrate restores persisted mutations in FIFO order and reports distinct shard keys", async () => {
        expect.assertions(3);

        const persistence = createInMemoryPersistence();

        await persistence.append({ args: {}, functionPath: "a", id: "1", shardKey: "room-1" });
        await persistence.append({ args: {}, functionPath: "b", id: "2", shardKey: "room-2" });
        await persistence.append({ args: {}, functionPath: "c", id: "3", shardKey: "room-1" });

        const queue = new OfflineQueue({}, { persistence });
        const shardKeys = await queue.hydrate();

        expect(queue.size).toBe(3);
        expect(shardKeys.toSorted((a, b) => String(a).localeCompare(String(b)))).toEqual(["room-1", "room-2"]);

        const drained = queue.drain();

        expect(drained.map((d) => d.functionPath)).toEqual(["a", "b", "c"]);
    });

    it("hydrate omits the shard key of a restored mutation that eviction dropped", async () => {
        expect.assertions(2);

        const persistence = createInMemoryPersistence();

        // Two shards, one restored mutation each — "room-1" is the older
        // (oldest-first) record, so it's the one `evictOverflow` drops once
        // `maxItems: 1` caps the restored set down to a single surviving entry.
        await persistence.append({ args: {}, functionPath: "a", id: "1", shardKey: "room-1" });
        await persistence.append({ args: {}, functionPath: "b", id: "2", shardKey: "room-2" });

        const queue = new OfflineQueue({ maxItems: 1 }, { persistence });
        const shardKeys = await queue.hydrate();

        // Without a shard key for "room-1" left in the queue, a caller that
        // called `ensureSocket()` for every returned shard key would open a
        // socket for a shard with nothing left to flush.
        expect(shardKeys).toEqual(["room-2"]);

        const drained = queue.drain();

        expect(drained.map((d) => d.functionPath)).toEqual(["b"]);
    });

    it("hydrate splices restored prior-session writes ahead of a mutation enqueued during boot-time hydration (CLIENT-03)", async () => {
        expect.assertions(1);

        const persistence = createInMemoryPersistence();

        await persistence.append({ args: {}, functionPath: "old-session-write", id: "1" });

        const queue = new OfflineQueue({}, { persistence });

        // `hydrate()` starts its async durable-store load here; the following
        // `enqueue` runs synchronously in the same tick, before that load's
        // `await` resolves — simulating a mutation issued while offline during
        // boot, which the client enqueues before hydration (an async
        // microtask-deferred persistence load) finishes restoring the prior
        // session's older writes.
        const hydratePromise = queue.hydrate();

        queue.enqueue({ args: {}, functionPath: "boot-time-write", reject: () => undefined, resolve: () => undefined });

        await hydratePromise;

        // The restored older write must replay BEFORE the boot-time write, or
        // last-writer-wins on the server would let this session's write
        // silently get clobbered by the (out-of-order-replayed) older one.
        const drained = queue.drain();

        expect(drained.map((d) => d.functionPath)).toEqual(["old-session-write", "boot-time-write"]);
    });

    it("hydrate respects maxItems — evicts the oldest restored entries down to the cap (CLIENT-03)", async () => {
        expect.assertions(4);

        const persistence = createInMemoryPersistence();

        // Persist maxItems(3) + 5 = 8 records, oldest ("m0") first.
        for (let index = 0; index < 8; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- deterministic FIFO persist order across records is the point of this fixture
            await persistence.append({ args: {}, functionPath: `m${String(index)}`, id: `id-${String(index)}` });
        }

        const onEvict = vi.fn<(entry: { functionPath: string }, error: Error & { code?: string }) => void>();
        const queue = new OfflineQueue({ maxItems: 3 }, { onEvict, persistence });

        await queue.hydrate();

        // The in-memory queue never exceeds maxItems, regardless of how many
        // records the durable store held.
        expect(queue.size).toBe(3);

        // The evicted ones are the OLDEST (m0..m4) — FIFO order preserved, the
        // newest 3 (m5, m6, m7) survive.
        const drained = queue.drain();

        expect(drained.map((d) => d.functionPath)).toEqual(["m5", "m6", "m7"]);

        // Each eviction fired onEvict with OFFLINE_QUEUE_OVERFLOW, oldest-first.
        expect(onEvict).toHaveBeenCalledTimes(5);
        expect(onEvict.mock.calls.map((call) => call[0].functionPath)).toEqual(["m0", "m1", "m2", "m3", "m4"]);
    });

    it("hydrate overflow un-persists the evicted entries, and a subsequent enqueue overflows exactly once more (CLIENT-03)", async () => {
        expect.assertions(4);

        const persistence = createInMemoryPersistence();

        for (let index = 0; index < 5; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- deterministic FIFO persist order across records is the point of this fixture
            await persistence.append({ args: {}, functionPath: `m${String(index)}`, id: `id-${String(index)}` });
        }

        const queue = new OfflineQueue({ maxItems: 2 }, { persistence });

        await queue.hydrate();

        expect(queue.size).toBe(2);

        // The 3 evicted records (m0, m1, m2) are gone from durable storage too —
        // only the surviving pair remains.
        const persisted = await persistence.load();

        expect(persisted.map((m) => m.functionPath).toSorted((a, b) => a.localeCompare(b))).toEqual(["m3", "m4"]);

        // A single live enqueue past the (already-at-cap) queue evicts exactly
        // one MORE entry (the oldest surviving one, "m3") — the cap holds going
        // forward, no double-counting or leftover slack from the hydrate-time
        // trim, and no spurious extra eviction beyond the one this enqueue causes.
        queue.enqueue({ args: {}, functionPath: "new", reject: () => undefined, resolve: () => undefined });

        expect(queue.size).toBe(2);

        const drained = queue.drain();

        expect(drained.map((d) => d.functionPath)).toEqual(["m4", "new"]);
    });

    it("hydrate re-appends nothing and skips ids already queued", async () => {
        expect.assertions(1);

        const persistence = createInMemoryPersistence();

        await persistence.append({ args: {}, functionPath: "a", id: "1" });

        const queue = new OfflineQueue({}, { persistence });

        await queue.hydrate();
        // A second hydrate (or one after the live enqueue assigned the same id)
        // must not duplicate the entry.
        await queue.hydrate();

        expect(queue.size).toBe(1);
    });

    it("hydrate restores a single copy when the durable store holds duplicate ids", async () => {
        expect.assertions(1);

        // The in-memory adapter keys by id, so a duplicate-bearing load needs a
        // hand-rolled stub (AsyncStorage's append-only log CAN hold duplicates).
        const persistence: PersistenceAdapter = {
            append: () => Promise.resolve(),
            clear: () => Promise.resolve(),
            load: () =>
                Promise.resolve([
                    { args: {}, functionPath: "a", id: "1" },
                    { args: {}, functionPath: "a", id: "1" },
                ]),
            remove: () => Promise.resolve(),
            replace: () => Promise.resolve(),
        };

        const queue = new OfflineQueue({}, { persistence });

        await queue.hydrate();

        expect(queue.size).toBe(1);
    });

    it("restored mutations carry no-op resolve/reject so replay can settle them", async () => {
        expect.assertions(1);

        const persistence = createInMemoryPersistence();

        await persistence.append({ args: {}, functionPath: "a", id: "1" });

        const queue = new OfflineQueue({}, { persistence });

        await queue.hydrate();

        const [restored] = queue.drain();

        expect(() => {
            restored?.resolve(undefined);
            restored?.reject(new Error("ignored"));
        }).not.toThrow();
    });

    it("clear() leaves durable storage intact so a future session can restore it", async () => {
        expect.assertions(2);

        const persistence = createInMemoryPersistence();
        const queue = new OfflineQueue({}, { persistence });

        queue.enqueue({ args: {}, functionPath: "a", reject: () => undefined, resolve: () => undefined });
        queue.clear();

        expect(queue.size).toBe(0);
        await expect(persistence.load()).resolves.toHaveLength(1);
    });
});

describe("offlineQueue — persistence error reporting", () => {
    it("restampIdentity rewrites the record atomically — the mutation is never absent from durable storage", async () => {
        expect.assertions(3);

        const base = createInMemoryPersistence();

        await base.append({ args: {}, functionPath: "posts:create", id: "1", identity: "old" });

        // This used to be `remove` then `append`, and the window between them is
        // not something compensation can close: a process stop after the remove
        // commits leaves the mutation in NO durable store, while the in-memory
        // entry has already advanced to the new stamp. A `remove` that never
        // happens is the only version of this that survives a crash.
        const removals: string[] = [];
        const persistence: PersistenceAdapter = {
            ...base,
            remove: async (id) => {
                removals.push(id);

                return base.remove(id);
            },
        };
        const queue = new OfflineQueue({}, { persistence });

        await queue.hydrate();

        queue.restampIdentity("old", "new");

        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });

        const persisted = await base.load();

        expect(removals).toStrictEqual([]);
        expect(persisted).toHaveLength(1);
        expect(persisted[0]?.identity).toBe("new");
    });

    it("restampIdentity relabels a write a flush has drained but not settled", async () => {
        expect.assertions(4);

        const base = createInMemoryPersistence();

        await base.append({ args: {}, functionPath: "posts:create", id: "1", identity: "old" });

        // `replace` is reached after `rewriteStamp` awaits the append, so the test waits on the call itself.
        let onReplace: ((call: { write: Promise<void> }) => void) | undefined;
        const replaceCalled = new Promise<{ write: Promise<void> }>((resolve) => {
            onReplace = resolve;
        });
        const persistence: PersistenceAdapter = {
            ...base,
            replace: (mutation) => {
                const write = base.replace(mutation);

                onReplace?.({ write });

                return write;
            },
        };
        const queue = new OfflineQueue({}, { persistence });

        await queue.hydrate();

        const drained = queue.drain();

        queue.restampIdentity("old", "new");

        expect(drained[0]?.identity).toBe("new");

        const call = await replaceCalled;

        await call.write;

        queue.requeue(drained);

        expect(drained[0]?.identity).toBe("new");

        const persisted = await base.load();

        expect(persisted[0]?.identity).toBe("new");
        expect(queue.drain()[0]?.identity).toBe("new");
    });

    it("restampIdentity leaves a drained write that was then discarded alone", async () => {
        expect.assertions(2);

        const base = createInMemoryPersistence();
        const replaced: string[] = [];
        let onReplace: ((call: { write: Promise<void> }) => void) | undefined;
        const firstReplaceCalled = new Promise<{ write: Promise<void> }>((resolve) => {
            onReplace = resolve;
        });
        const persistence: PersistenceAdapter = {
            ...base,
            replace: (mutation) => {
                replaced.push(mutation.id);

                const write = base.replace(mutation);

                onReplace?.({ write });

                return write;
            },
        };
        const queue = new OfflineQueue({}, { persistence });

        queue.enqueue({
            args: {},
            functionPath: "posts:create",
            id: "2",
            identity: "old",
            reject: () => undefined,
            resolve: () => undefined,
        });
        queue.enqueue({
            args: {},
            functionPath: "posts:create",
            id: "3",
            identity: "old",
            reject: () => undefined,
            resolve: () => undefined,
        });

        const [discarded] = queue.drain((item) => item.id === "2");

        queue.discard("2");
        queue.restampIdentity("old", "new");

        const call = await firstReplaceCalled;

        await call.write;

        expect(replaced).toStrictEqual(["3"]);
        expect(discarded?.identity).toBe("old");
    });

    it("restampIdentity keeps the record's place in FIFO order", async () => {
        expect.assertions(1);

        const persistence = createInMemoryPersistence();

        await persistence.append({ args: {}, functionPath: "posts:create", id: "1", identity: "old" });
        await persistence.append({ args: {}, functionPath: "posts:create", id: "2", identity: "other" });

        // Removing and re-appending put the restamped write at the BACK of the
        // queue, so a reload replayed it after writes it was issued before.
        const queue = new OfflineQueue({}, { persistence });

        await queue.hydrate();

        queue.restampIdentity("old", "new");

        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });

        await expect(persistence.load().then((loaded) => loaded.map((record) => record.id))).resolves.toStrictEqual(["1", "2"]);
    });

    it("restampIdentity leaves the record under its old stamp when the rewrite rejects, and reports it as 'replace'", async () => {
        expect.assertions(3);

        const base = createInMemoryPersistence();

        await base.append({ args: {}, functionPath: "posts:create", id: "1", identity: "old" });

        const replaceError = new Error("quota");
        // A rejected `replace` changed nothing durably: the record stands under
        // its old stamp, which a replay refuses with `OFFLINE_IDENTITY_CHANGED`
        // — visible and recoverable, unlike a silent loss. So there is nothing to
        // compensate, only to report, and it is reported under the op that failed.
        const persistence: PersistenceAdapter = { ...base, replace: () => Promise.reject(replaceError) };
        const handler = vi.fn<(context: PersistenceErrorContext) => void>();
        const queue = new OfflineQueue({ onPersistenceError: handler }, { persistence });

        await queue.hydrate();

        queue.restampIdentity("old", "new");

        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });

        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler.mock.calls[0]?.[0]).toMatchObject({ error: replaceError, operation: "replace" });

        const persisted = await base.load();

        expect(persisted[0]?.identity).toBe("old");
    });

    it("restampIdentity's backstop names 'replace' too — the op it performs, not the one it never issued", async () => {
        expect.assertions(2);

        const base = createInMemoryPersistence();

        await base.append({ args: {}, functionPath: "posts:create", id: "1", identity: "old" });

        // The only way past `rewriteStamp`'s own try/catch is for the REPORTING to
        // throw: a handler that throws falls through to `console.warn`, and a
        // `console.warn` that throws rejects the promise the backstop catches. The
        // backstop reported `"append"` — an operation `restampIdentity` never
        // performs, which an app routing on `context.operation` acts on as a lost
        // enqueue rather than a failed rewrite.
        const persistence: PersistenceAdapter = { ...base, replace: () => Promise.reject(new Error("quota")) };
        const handler = vi.fn<(context: PersistenceErrorContext) => void>(() => {
            throw new Error("the app's own reporter is down too");
        });
        const warnings: string[] = [];
        const warn = vi
            .spyOn(console, "warn")
            .mockImplementationOnce(() => {
                throw new Error("console is gone");
            })
            .mockImplementation((message: unknown) => {
                warnings.push(String(message));
            });
        const queue = new OfflineQueue({ onPersistenceError: handler }, { persistence });

        await queue.hydrate();

        queue.restampIdentity("old", "new");

        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });

        warn.mockRestore();

        expect(handler.mock.calls.map((call) => call[0].operation)).toStrictEqual(["replace", "replace"]);
        expect(warnings).toStrictEqual(["[lunora] offline-queue persistence replace failed"]);
    });

    it("append failure invokes onPersistenceError handler with operation 'append'", async () => {
        expect.assertions(3);

        const appendError = new Error("quota");
        const faultyPersistence = {
            ...createInMemoryPersistence(),
            append: () => Promise.reject(appendError),
        };
        const handler = vi.fn<(context: PersistenceErrorContext) => void>();
        const queue = new OfflineQueue({ onPersistenceError: handler }, { persistence: faultyPersistence });

        queue.enqueue({ args: {}, functionPath: "posts:create", reject: () => undefined, resolve: () => undefined });

        // Allow the rejected promise microtask to settle
        await Promise.resolve();

        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler.mock.calls[0]?.[0]?.operation).toBe("append");
        expect(handler.mock.calls[0]?.[0]?.error).toBe(appendError);
    });

    it("append failure passes the assigned mutationId to the handler", async () => {
        expect.assertions(2);

        const faultyPersistence = {
            ...createInMemoryPersistence(),
            append: () => Promise.reject(new Error("quota")),
        };
        const handler = vi.fn<(context: PersistenceErrorContext) => void>();
        const queue = new OfflineQueue({ onPersistenceError: handler }, { persistence: faultyPersistence });

        queue.enqueue({ args: {}, functionPath: "posts:create", reject: () => undefined, resolve: () => undefined });

        await Promise.resolve();

        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler.mock.calls[0]?.[0]?.mutationId).toBeTypeOf("string");
    });

    it("append failure falls back to console.warn when no handler is configured", async () => {
        expect.assertions(2);

        const appendError = new Error("quota");
        const faultyPersistence = {
            ...createInMemoryPersistence(),
            append: () => Promise.reject(appendError),
        };
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        try {
            const queue = new OfflineQueue({}, { persistence: faultyPersistence });

            queue.enqueue({ args: {}, functionPath: "posts:create", reject: () => undefined, resolve: () => undefined });

            await Promise.resolve();

            expect(warnSpy).toHaveBeenCalledTimes(1);
            expect(warnSpy.mock.calls[0]?.[0]).toContain("[lunora] offline-queue persistence append failed");
        } finally {
            warnSpy.mockRestore();
        }
    });

    it("happy path does not invoke the handler when append succeeds", async () => {
        expect.assertions(1);

        const persistence = createInMemoryPersistence();
        const handler = vi.fn<(context: PersistenceErrorContext) => void>();
        const queue = new OfflineQueue({ onPersistenceError: handler }, { persistence });

        queue.enqueue({ args: {}, functionPath: "posts:create", reject: () => undefined, resolve: () => undefined });

        await Promise.resolve();

        expect(handler).not.toHaveBeenCalled();
    });

    it("overflow remove failure invokes handler with operation 'remove'", async () => {
        expect.assertions(2);

        const removeError = new Error("remove failed");
        const faultyPersistence = {
            ...createInMemoryPersistence(),
            remove: () => Promise.reject(removeError),
        };
        const handler = vi.fn<(context: PersistenceErrorContext) => void>();
        const queue = new OfflineQueue({ maxItems: 1, onPersistenceError: handler }, { persistence: faultyPersistence });

        queue.enqueue({ args: {}, functionPath: "old", reject: () => undefined, resolve: () => undefined });
        queue.enqueue({ args: {}, functionPath: "new", reject: () => undefined, resolve: () => undefined });

        // Allow the append to land and the remove that follows it to be rejected
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });

        const removeCalls = handler.mock.calls.filter((call) => call[0]?.operation === "remove");

        expect(removeCalls).toHaveLength(1);
        expect(removeCalls[0]?.[0]?.error).toBe(removeError);
    });

    it("hydrate load failure invokes handler with operation 'load' and rejects", async () => {
        expect.assertions(4);

        const loadError = new Error("indexeddb unavailable");
        const faultyPersistence = {
            ...createInMemoryPersistence(),
            load: () => Promise.reject(loadError),
        };
        const handler = vi.fn<(context: PersistenceErrorContext) => void>();
        const queue = new OfflineQueue({ onPersistenceError: handler }, { persistence: faultyPersistence });

        await expect(queue.hydrate()).rejects.toBe(loadError);

        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler.mock.calls[0]?.[0]?.operation).toBe("load");
        expect(handler.mock.calls[0]?.[0]?.error).toBe(loadError);
    });
});
