import type { SchemaLike as VectorSchemaLike } from "@lunora/bindings/vectors";
import { createVectorBackfillSync, createVectorSyncHook, vectorBackfillTargets } from "@lunora/bindings/vectors";
import type { SchemaLike, SqlExec, VectorBackfillProgress, VectorSyncEntry } from "@lunora/shard-engine";
import { ADMIN_FUNCTIONS, backfillVectorIndexes, createShardCtxDb, readVectorSyncQueue, runShardMigrations } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import type { VectorSyncTarget } from "../src/vector-sync-runner";
import { VECTOR_SYNC_BACKOFF_MS, VECTOR_SYNC_BATCH, VECTOR_SYNC_GRACE_MS, VECTOR_SYNC_STALLED_MS } from "../src/vector-sync-runner";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * A vector sync that fails, or never runs, after its write committed.
 *
 * Runs against the real single-writer gate, after-commit chain and alarm handler.
 * The index is a plain map that outlives a shard instance, as Vectorize does. The
 * clock is faked, so a backoff is stepped over instead of waited out.
 */

const ADMIN_TOKEN = "s3cret-admin";
const NOW = 1_700_000_000_000;

type Database = ReturnType<typeof createShardCtxDb>;

/** What the index holds, by row id: the text its vector was made from. */
let index: Map<string, string>;
let embed: (text: string) => Promise<void>;
let remove: (id: string) => Promise<void>;
let database: ReturnType<typeof createSqliteExec>;
let alarms: number[];
let errorLog: ReturnType<typeof vi.spyOn>;
/** The alarm the platform holds from before this instance, when a test needs one. */
let platformAlarm: number | undefined;
/** Called right after each `COMMIT`. */
let onCommit: () => void;
/** The `after` trigger of `posts`, when a test needs one. */
let afterWrite: ((db: Database, event: { id: string; op: string }) => Promise<void>) | undefined;

const trigger = (op: "insert" | "update"): unknown => {
    return {
        handler: async (context: { db: Database }, event: { id: string; op: string }) => afterWrite?.(context.db, event),
        op,
        timing: "after",
    };
};

const schema = {
    tables: {
        notes: { indexes: [], shape: { body: { kind: "string" } } },
        posts: {
            indexes: [],
            shape: { body: { kind: "string" } },
            triggerMap: { onInsert: trigger("insert"), onUpdate: trigger("update") },
            vectorIndexes: [{ embed: async () => [1], field: "body", name: "posts_body" }],
        },
    },
    vectorIndexes: {},
} as never as SchemaLike & VectorSchemaLike;

const put = async (_index: string, input: { id: string; input: string }): Promise<void> => {
    await embed(input.input);
    index.set(input.id, input.input);
};

const vectors = {
    deleteBareIds: async () => {},
    deleteRowVectors: async (_index: string, ids: ReadonlyArray<string>) => {
        for (const id of ids) {
            // eslint-disable-next-line no-await-in-loop -- one call deletes every id
            await remove(id);
            index.delete(id);
        }
    },
    upsertMany: async (name: string, inputs: ReadonlyArray<{ id: string; input: string }>) => {
        for (const input of inputs) {
            // eslint-disable-next-line no-await-in-loop -- one call writes every vector
            await put(name, input);
        }
    },
    upsertNow: put,
} as never;

const makeState = (): ShardDOState => {
    let gate: Promise<unknown> = Promise.resolve();

    return {
        acceptWebSocket: () => undefined,
        blockConcurrencyWhile: async <R>(callback: () => Promise<R>): Promise<R> => {
            const previous = gate;
            const { promise, resolve } = Promise.withResolvers<undefined>();

            gate = promise;
            await previous;

            try {
                return await callback();
            } finally {
                resolve(undefined);
            }
        },
        getWebSockets: () => [],
        id: { name: "shard-a" },
        storage: {
            getAlarm: async () => platformAlarm ?? null,
            setAlarm: async (at: Date | number) => {
                alarms.push(Number(at));
            },
            sql: database.sql as unknown as ShardDOState["storage"]["sql"],
            transaction: async <R>(closure: () => Promise<R>): Promise<R> => {
                database.raw("BEGIN");

                try {
                    const value = await closure();

                    database.raw("COMMIT");
                    onCommit();

                    return value;
                } catch (error) {
                    database.raw("ROLLBACK");

                    throw error;
                }
            },
        },
    } as unknown as ShardDOState;
};

class VectorShard extends ShardDO {
    public configured = true;

    public constructor() {
        super(makeState(), { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
    }

    // eslint-disable-next-line class-methods-use-this -- override stub; this suite writes directly
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve(null);
    }

    public db(): Database {
        return createShardCtxDb({
            ...this.vectorSyncWriter(this.vectorSyncTarget()),
            inTransaction: () => this.isInTransaction(),
            schema,
            sql: this.sql as SqlExec,
        });
    }

    public mutate<T>(write: (db: Database) => Promise<T>): Promise<T> {
        return this.runInTransaction(() => write(this.db()));
    }

    public async admin(functionPath: string, args: Record<string, unknown> = {}): Promise<{ body: unknown; status: number }> {
        const response = await this.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args, functionPath }),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
        );

        return { body: await response.json(), status: response.status };
    }

    protected override vectorSyncTarget(): VectorSyncTarget | undefined {
        return this.configured ? { onWrite: createVectorSyncHook({ allowSharedNamespace: true, schema, vectors }), tables: new Set(["posts"]) } : undefined;
    }

    protected override runShardVectorBackfill(options: { maxPages?: number; restart?: boolean }): Promise<VectorBackfillProgress> {
        return backfillVectorIndexes(
            this.sql as SqlExec,
            vectorBackfillTargets(schema),
            createVectorBackfillSync({ allowSharedNamespace: true, schema, vectors }),
            { ...options, ordered: async (read, work) => this.runOrderedAfterWrites(read, work) },
        );
    }
}

const queue = (): VectorSyncEntry[] => readVectorSyncQueue(database.sql, 100).entries;

/** Move the clock and run the alarm the shard armed for then. */
const tickAfter = async (shard: VectorShard, ms: number): Promise<void> => {
    vi.setSystemTime(Date.now() + ms);
    await shard.alarm();
};

const down = async (): Promise<void> => {
    throw new Error("vectorize unreachable");
};

describe("vector sync records and retries", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
        database = createSqliteExec();
        index = new Map();
        alarms = [];
        platformAlarm = undefined;
        errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
        afterWrite = undefined;
        onCommit = () => {};
        embed = async () => {};
        remove = async () => {};
        runShardMigrations(database.sql, schema);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        database.close();
    });

    it("leaves no record of a write whose sync succeeded, nor of a table without an index", async () => {
        expect.assertions(2);

        const shard = new VectorShard();
        const id = await shard.mutate(async (db) => {
            await db.insert("notes", { body: "plain" });

            return db.insert("posts", { body: "hello" });
        });

        expect(index).toStrictEqual(new Map([[id, "hello"]]));
        expect(queue()).toStrictEqual([]);
    });

    it("keeps a failed sync listed and retries it from the alarm until it lands", async () => {
        expect.assertions(6);

        embed = down;

        const shard = new VectorShard();
        const id = await shard.mutate(async (db) => db.insert("posts", { body: "hello" }));

        expect(queue()).toStrictEqual([
            {
                attempts: 1,
                error: "vectorize unreachable",
                id,
                nextAttemptAt: NOW + (VECTOR_SYNC_BACKOFF_MS[0] ?? 0),
                parked: false,
                table: "posts",
                writtenAt: NOW,
            },
        ]);
        expect(alarms).toContain(NOW + (VECTOR_SYNC_BACKOFF_MS[0] ?? 0));

        await tickAfter(shard, VECTOR_SYNC_BACKOFF_MS[0] ?? 0);

        expect(queue()[0]).toMatchObject({ attempts: 2, nextAttemptAt: Date.now() + (VECTOR_SYNC_BACKOFF_MS[1] ?? 0) });

        embed = async () => {};
        await tickAfter(shard, VECTOR_SYNC_BACKOFF_MS[1] ?? 0);

        expect(index.get(id)).toBe("hello");
        expect(queue()).toStrictEqual([]);

        const armed = alarms.length;

        await tickAfter(shard, 1);

        // Nothing waits any more, so the tier asks for no further wake.
        expect(alarms).toHaveLength(armed);
    });

    it("syncs a write whose instance died between the commit and the sync", async () => {
        expect.assertions(4);

        const embedding = Promise.withResolvers<undefined>();
        const never = Promise.withResolvers<undefined>();

        embed = async () => {
            embedding.resolve(undefined);
            await never.promise;
        };

        const dying = new VectorShard();

        dying.mutate(async (db) => db.insert("posts", { body: "hello" })).catch(() => undefined);
        await embedding.promise;

        // The commit armed the wake, so a shard nobody calls again still recovers.
        expect(alarms).toContain(NOW + VECTOR_SYNC_GRACE_MS);

        embed = async () => {};
        alarms = [];

        const next = new VectorShard();

        // Too early: for all this instance knows the write's own sync is still running.
        await next.alarm();

        expect(index.size).toBe(0);
        expect(alarms).toContain(NOW + VECTOR_SYNC_GRACE_MS);

        await tickAfter(next, VECTOR_SYNC_GRACE_MS);

        expect([[...index.values()], queue()]).toStrictEqual([["hello"], []]);
    });

    it("wakes for the records of an earlier instance, but never later than an alarm the platform already holds", async () => {
        expect.assertions(2);

        embed = down;
        await new VectorShard().mutate(async (db) => db.insert("posts", { body: "hello" }));

        const retryAt = NOW + (VECTOR_SYNC_BACKOFF_MS[0] ?? 0);

        alarms = [];
        await new VectorShard().admin(ADMIN_FUNCTIONS.getVectorSyncQueue);

        expect(alarms).toStrictEqual([retryAt]);

        alarms = [];
        platformAlarm = retryAt - 1;
        await new VectorShard().admin(ADMIN_FUNCTIONS.getVectorSyncQueue);

        expect(alarms).toStrictEqual([]);
    });

    it("keeps the records, without waking the shard for them, while no index is configured", async () => {
        expect.assertions(3);

        embed = down;
        await new VectorShard().mutate(async (db) => db.insert("posts", { body: "hello" }));
        alarms = [];

        const unconfigured = new VectorShard();

        unconfigured.configured = false;
        await unconfigured.admin(ADMIN_FUNCTIONS.getVectorSyncQueue);
        await tickAfter(unconfigured, VECTOR_SYNC_GRACE_MS);

        expect(alarms).toStrictEqual([]);
        expect(queue()).toHaveLength(1);

        embed = async () => {};
        await new VectorShard().alarm();

        expect(queue()).toStrictEqual([]);
    });

    describe("with a sync that never returns", () => {
        /** The shard's bound on waiting for the after-commit chain — not exported, so pinned here. */
        const AFTER_COMMIT_WAIT_MS = 15_000;
        let embedding: PromiseWithResolvers<undefined>;

        beforeEach(() => {
            vi.useFakeTimers({ now: NOW, toFake: ["Date", "setTimeout", "clearTimeout"] });
            embedding = Promise.withResolvers<undefined>();
            embed = async () => {
                embedding.resolve(undefined);
                await new Promise(() => {});
            };
        });

        it("counts a retry that took its instance down, and parks the row instead of looping", async () => {
            expect.assertions(3);

            new VectorShard().mutate(async (db) => db.insert("posts", { body: "hello" })).catch(() => undefined);
            await embedding.promise;

            for (const wait of VECTOR_SYNC_BACKOFF_MS) {
                embedding = Promise.withResolvers<undefined>();
                vi.setSystemTime(Date.now() + Math.max(wait, VECTOR_SYNC_GRACE_MS));
                // Each instance dies inside the sync, so nothing after the call is written.
                new VectorShard().alarm().catch(() => undefined);
                // eslint-disable-next-line no-await-in-loop -- one instance after another
                await embedding.promise;
            }

            expect(queue()[0]).toMatchObject({ attempts: VECTOR_SYNC_BACKOFF_MS.length + 1, parked: false });

            await tickAfter(new VectorShard(), VECTOR_SYNC_BACKOFF_MS.at(-1) ?? 0);

            expect(queue()[0]).toMatchObject({ error: "the last sync did not finish", parked: true });
            expect(index.size).toBe(0);
        });

        it("starts an operator's retry on the first rung", async () => {
            expect.assertions(1);

            const shard = new VectorShard();

            embed = down;
            await shard.mutate(async (db) => db.insert("posts", { body: "hello" }));
            await shard.admin(ADMIN_FUNCTIONS.retryVectorSync);
            embed = async () => {
                embedding.resolve(undefined);
                await new Promise(() => {});
            };
            shard.alarm().catch(() => undefined);
            await embedding.promise;

            expect(queue()[0]).toMatchObject({ attempts: 1, nextAttemptAt: NOW + (VECTOR_SYNC_BACKOFF_MS[0] ?? 0) });
        });

        it("leaves a stuck chain alone long enough for the instance to be evicted", async () => {
            expect.assertions(3);

            const shard = new VectorShard();
            const stuck = shard.mutate(async (db) => db.insert("posts", { body: "stuck" }));

            await vi.advanceTimersByTimeAsync(AFTER_COMMIT_WAIT_MS);
            await stuck;

            let embeds = 0;

            embed = async () => {
                embeds += 1;
            };
            alarms = [];
            await tickAfter(shard, VECTOR_SYNC_GRACE_MS);

            expect(embeds).toBe(0);
            expect(alarms).toStrictEqual([Date.now() + VECTOR_SYNC_STALLED_MS]);
            expect(queue()).toHaveLength(1);
        });
    });

    it("keeps credentials in an embedder's error out of the record and the logs", async () => {
        expect.assertions(3);

        const credential = `sk-live-${"ab12".repeat(8)}`;

        embed = async () => {
            throw new Error(`401 from the embedder: Authorization: Bearer ${credential}`);
        };

        await new VectorShard().mutate(async (db) => db.insert("posts", { body: "hello" }));

        expect(queue()[0]?.error).toContain("401 from the embedder");
        expect(queue()[0]?.error).not.toContain(credential);
        expect(errorLog.mock.calls).toStrictEqual([[expect.not.stringContaining(credential)]]);
    });

    it("retries a failed delete, so the vector does not outlive its row", async () => {
        expect.assertions(3);

        const shard = new VectorShard();
        const id = await shard.mutate(async (db) => db.insert("posts", { body: "hello" }));

        remove = down;
        await shard.mutate(async (db) => db.delete("posts", id));

        expect(index.has(id)).toBe(true);

        remove = async () => {};
        await tickAfter(shard, VECTOR_SYNC_BACKOFF_MS[0] ?? 0);

        expect(index.has(id)).toBe(false);
        expect(queue()).toStrictEqual([]);
    });

    it("lets a write that commits during a retry win over the retried value", async () => {
        expect.assertions(3);

        embed = down;

        const shard = new VectorShard();
        const id = await shard.mutate(async (db) => db.insert("posts", { body: "v1" }));
        const embedding = Promise.withResolvers<undefined>();
        const release = Promise.withResolvers<undefined>();
        const embedded: string[] = [];

        embed = async (text) => {
            embedded.push(text);

            if (text === "v1") {
                embedding.resolve(undefined);
                await release.promise;
            }
        };

        const tick = tickAfter(shard, VECTOR_SYNC_BACKOFF_MS[0] ?? 0);

        await embedding.promise;

        const patch = shard.mutate(async (db) => db.patch("posts", id, { body: "v2" }));

        release.resolve(undefined);
        await Promise.all([tick, patch]);

        expect(embedded).toStrictEqual(["v1", "v2"]);
        expect(index.get(id)).toBe("v2");
        expect(queue()).toStrictEqual([]);
    });

    it("does not let an older write's late success settle the record of a newer one that failed", async () => {
        expect.assertions(3);

        const embedding = Promise.withResolvers<undefined>();
        const release = Promise.withResolvers<undefined>();
        const shard = new VectorShard();
        const id = await shard.mutate(async (db) => db.insert("posts", { body: "v0" }));

        embed = async (text) => {
            if (text === "v2") {
                throw new Error("vectorize unreachable");
            }

            embedding.resolve(undefined);
            await release.promise;
        };

        const first = shard.mutate(async (db) => db.patch("posts", id, { body: "v1" }));

        await embedding.promise;

        const committed = Promise.withResolvers<undefined>();

        onCommit = () => {
            committed.resolve(undefined);
        };

        const second = shard.mutate(async (db) => db.patch("posts", id, { body: "v2" }));

        // `"v2"` is committed, its record in place, while `"v1"` still syncs.
        await committed.promise;
        release.resolve(undefined);
        await Promise.all([first, second]);

        expect(queue()).toHaveLength(1);

        embed = async () => {};
        await tickAfter(shard, VECTOR_SYNC_BACKOFF_MS[0] ?? 0);

        expect(index.get(id)).toBe("v2");
        expect(queue()).toStrictEqual([]);
    });

    it("rolls the record back with its write", async () => {
        expect.assertions(2);

        const shard = new VectorShard();

        await expect(
            shard.mutate(async (db) => {
                await db.insert("posts", { body: "doomed" });

                throw new Error("boom");
            }),
        ).rejects.toThrow("boom");

        expect(queue()).toStrictEqual([]);
    });

    it("does not fail an action whose write committed, and retries its sync", async () => {
        expect.assertions(3);

        embed = down;

        const shard = new VectorShard();
        const id = await shard.db().insert("posts", { body: "from an action" });

        expect(queue()).toHaveLength(1);

        embed = async () => {};
        await tickAfter(shard, VECTOR_SYNC_BACKOFF_MS[0] ?? 0);

        expect(index.get(id)).toBe("from an action");
        expect(queue()).toStrictEqual([]);
    });

    it("records an action's write even when an after trigger throws before the sync is queued", async () => {
        expect.assertions(4);

        afterWrite = async () => {
            throw new Error("trigger failed");
        };

        const shard = new VectorShard();

        await expect(shard.db().insert("posts", { body: "kept" })).rejects.toThrow("trigger failed");

        expect(queue()).toHaveLength(1);
        expect(alarms).toContain(NOW + VECTOR_SYNC_GRACE_MS);

        await tickAfter(shard, VECTOR_SYNC_GRACE_MS);

        expect([...index.values()]).toStrictEqual(["kept"]);
    });

    it("indexes the row as an after trigger left it, not as the outer write did", async () => {
        expect.assertions(2);

        afterWrite = async (db, event) => {
            if (event.op === "insert") {
                await db.patch("posts", event.id, { body: "from the trigger" });
            }
        };

        // The trigger's own sync runs first and fails, so the outer write's decides.
        embed = async () => {
            embed = async () => {};

            throw new Error("vectorize unreachable");
        };

        const shard = new VectorShard();
        const id = await shard.mutate(async (db) => db.insert("posts", { body: "from the insert" }));

        expect(index.get(id)).toBe("from the trigger");
        expect(queue()).toStrictEqual([]);
    });

    it("never takes an unreadable row for a deleted one", async () => {
        expect.assertions(3);

        const shard = new VectorShard();
        const id = await shard.mutate(async (db) => db.insert("posts", { body: "hello" }));

        embed = down;
        await shard.mutate(async (db) => db.patch("posts", id, { body: "newer" }));
        database.raw("UPDATE posts SET __doc__ = '{broken' WHERE id = ?", id);
        embed = async () => {};
        await tickAfter(shard, VECTOR_SYNC_BACKOFF_MS[0] ?? 0);

        expect(index.get(id)).toBe("hello");
        expect(queue()).toHaveLength(1);
        expect(queue()[0]?.error).toContain("cannot be parsed");
    });

    it("works a backlog off a bounded batch at a time", async () => {
        expect.assertions(2);

        embed = down;

        const shard = new VectorShard();

        await shard.mutate(async (db) => {
            for (let row = 0; row < VECTOR_SYNC_BATCH + 3; row += 1) {
                // eslint-disable-next-line no-await-in-loop -- one transaction, one write at a time
                await db.insert("posts", { body: `row ${String(row)}` });
            }
        });

        embed = async () => {};
        await tickAfter(shard, VECTOR_SYNC_BACKOFF_MS[0] ?? 0);

        expect(queue()).toHaveLength(3);

        await tickAfter(shard, 0);

        expect(queue()).toStrictEqual([]);
    });

    describe("operator", () => {
        /** A row whose retries ran out. */
        const park = async (shard: VectorShard): Promise<string> => {
            embed = down;

            const id = await shard.mutate(async (db) => db.insert("posts", { body: "hello" }));

            for (const wait of VECTOR_SYNC_BACKOFF_MS) {
                // eslint-disable-next-line no-await-in-loop -- one rung after another
                await tickAfter(shard, wait);
            }

            embed = async () => {};

            return id;
        };

        it("lists a row whose retries ran out, and stops retrying it", async () => {
            expect.assertions(3);

            const shard = new VectorShard();
            const id = await park(shard);

            await expect(shard.admin(ADMIN_FUNCTIONS.getVectorSyncQueue)).resolves.toMatchObject({
                body: { result: { entries: [{ attempts: VECTOR_SYNC_BACKOFF_MS.length + 1, id, parked: true, table: "posts" }] } },
                status: 200,
            });

            // No retention: a dropped record would be the silent divergence again.
            await tickAfter(shard, 365 * 24 * 3_600_000);

            expect(queue()).toHaveLength(1);
            expect(index.size).toBe(0);
        });

        it("re-syncs a parked row on request", async () => {
            expect.assertions(4);

            const shard = new VectorShard();
            const id = await park(shard);

            await expect(shard.admin(ADMIN_FUNCTIONS.retryVectorSync, { id, table: "posts" })).resolves.toMatchObject({ body: { result: { retried: 1 } } });

            expect(alarms.at(-1)).toBe(Date.now());

            await shard.alarm();

            expect(index.get(id)).toBe("hello");
            expect(queue()).toStrictEqual([]);
        });

        it("re-syncs only what was asked for", async () => {
            expect.assertions(4);

            const shard = new VectorShard();

            await park(shard);

            await expect(shard.admin(ADMIN_FUNCTIONS.retryVectorSync, { table: "notes" })).resolves.toMatchObject({ body: { result: { retried: 0 } } });
            await expect(shard.admin(ADMIN_FUNCTIONS.retryVectorSync, { id: "other", table: "posts" })).resolves.toMatchObject({
                body: { result: { retried: 0 } },
            });

            expect(queue()[0]?.parked).toBe(true);

            await expect(shard.admin(ADMIN_FUNCTIONS.retryVectorSync)).resolves.toMatchObject({ body: { result: { retried: 1 } } });
        });

        it("refuses a filter it cannot read, and a shard without vectors", async () => {
            expect.assertions(4);

            const shard = new VectorShard();
            const status = async (args: Record<string, unknown>): Promise<number> => {
                const reply = await shard.admin(ADMIN_FUNCTIONS.retryVectorSync, args);

                return reply.status;
            };

            await expect(status({ id: "p1" })).resolves.toBe(400);
            await expect(status({ table: 5 })).resolves.toBe(400);
            await expect(status({ table: "" })).resolves.toBe(400);

            shard.configured = false;

            await expect(status({})).resolves.toBe(501);
        });

        it("clears the record of a row a backfill indexed", async () => {
            expect.assertions(3);

            const shard = new VectorShard();
            const id = await park(shard);

            await expect(shard.admin(ADMIN_FUNCTIONS.backfillVectors)).resolves.toMatchObject({ body: { result: { done: true, failed: 0, rows: 1 } } });

            expect(index.get(id)).toBe("hello");
            expect(queue()).toStrictEqual([]);
        });

        it("starts over when the row is written again", async () => {
            expect.assertions(2);

            const shard = new VectorShard();
            const id = await park(shard);

            await shard.mutate(async (db) => db.patch("posts", id, { body: "again" }));

            expect(index.get(id)).toBe("again");
            expect(queue()).toStrictEqual([]);
        });
    });
});
