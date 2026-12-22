import type { RowVectorsLike, SchemaLike as VectorSchemaLike, VectorSearchLike } from "@lunora/bindings/vectors";
import { createVectorBackfillSync, createVectorSyncHook, vectorBackfillTargets } from "@lunora/bindings/vectors";
import type { SchemaLike, SqlExec, VectorBackfillProgress, WriteHook } from "@lunora/shard-engine";
import { ADMIN_FUNCTIONS, backfillVectorIndexes, createShardCtxDb, runShardMigrations, VECTOR_BACKFILL_MAX_PAGES } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";
import runBehindOpenTransaction from "./_helpers/open-transaction";

/**
 * `__lunora_admin__:backfillVectors` against the real single-writer gate and
 * after-commit chain.
 *
 * The property that matters is the race: a backfill page reads a row, then spends
 * a remote embed on it. A write committed in that window must win — its vector (or
 * its delete) has to be what the index ends up holding, not the page's stale
 * snapshot. The in-memory index is more permissive than Vectorize (no request
 * limits, writes visible at once); the ordering guarantee is the shard's own and
 * does not lean on either.
 */

const ADMIN_TOKEN = "s3cret-admin";

/** The engine's page size — not exported, so pinned here; the counts below fail loudly if it moves. */
const PAGE_ROWS = 50;

/** The shard's bound on waiting for the after-commit chain — not exported, so pinned here. */
const AFTER_COMMIT_WAIT_MS = 15_000;

type Ordered = <T, U>(read: () => T, work: (value: T) => Promise<U>) => Promise<U>;

/** Swapped per test: lets a test hold a page's embeds open while writes commit. */
let embedder: (text: string) => Promise<ReadonlyArray<number>>;

const schema = {
    tables: {
        posts: {
            indexes: [],
            shape: { body: { kind: "string" } },
            vectorIndexes: [{ embed: async (text: string) => embedder(text), field: "body", name: "posts_body" }],
        },
    },
    vectorIndexes: {},
} as never as SchemaLike & VectorSchemaLike;

let database: ReturnType<typeof createSqliteExec>;

const makeState = (): ShardDOState => {
    // The single-writer gate, for real (see `shard-do.write-hook-after-commit.test.ts`).
    let gate: Promise<void> = Promise.resolve();

    return {
        acceptWebSocket: () => undefined,
        blockConcurrencyWhile: async <R>(callback: () => Promise<R>): Promise<R> => {
            const previous = gate;
            let release = (): void => undefined;

            gate = new Promise<void>((resolve) => {
                release = resolve;
            });

            await previous;

            try {
                return await callback();
            } finally {
                release();
            }
        },
        getWebSockets: () => [],
        id: { name: "shard-a" },
        storage: {
            sql: database.sql as unknown as ShardDOState["storage"]["sql"],
            transaction: async <R>(closure: () => Promise<R>): Promise<R> => {
                database.raw("BEGIN");

                try {
                    const value = await closure();

                    database.raw("COMMIT");

                    return value;
                } catch (error) {
                    database.raw("ROLLBACK");

                    throw error;
                }
            },
        },
    } as unknown as ShardDOState;
};

const memoryVectors = (): RowVectorsLike & VectorSearchLike & { store: Map<string, string> } => {
    const store = new Map<string, string>();
    const put = async (_index: string, input: { embed: (text: string) => unknown; id: string; input: string }): Promise<void> => {
        await input.embed(input.input);
        store.set(input.id, input.input);
    };

    return {
        deleteBareIds: async () => {},
        deleteByIds: async () => {
            return { skipped: [] };
        },
        deleteRowVectors: async (_index, ids) => {
            for (const id of ids) {
                store.delete(id);
            }
        },
        getByIds: async () => [],
        query: async () => {
            return { count: store.size, matches: [] };
        },
        store,
        upsert: put,
        upsertMany: async (index, inputs) => {
            for (const input of inputs) {
                // eslint-disable-next-line no-await-in-loop -- mirrors the binding: one call, every vector
                await put(index, input);
            }
        },
        upsertNow: put,
    };
};

class VectorShard extends ShardDO {
    public readonly vectors = memoryVectors();

    public readonly hook: WriteHook = createVectorSyncHook({ allowSharedNamespace: true, schema, vectors: this.vectors });

    /** Swap in the unordered read-then-work to prove the race is real. */
    public ordered?: Ordered;

    public constructor(state: ShardDOState) {
        super(state, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
    }

    // eslint-disable-next-line class-methods-use-this -- override stub; admin RPCs never dispatch through it
    public override handleRpc(): Promise<unknown> {
        return Promise.reject(new Error("handleRpc must not run for admin RPCs"));
    }

    /** A mutation exactly as the emitter wires it: hook held until the commit. */
    public async mutate(write: (db: ReturnType<typeof createShardCtxDb>) => Promise<unknown>): Promise<void> {
        const db = createShardCtxDb({
            inTransaction: () => this.isInTransaction(),
            onWrite: (event) => this.deferAfterCommit(() => this.hook(event)),
            schema,
            sql: this.sql as SqlExec,
        });

        await this.runInTransaction(() => write(db));
    }

    /** An action's `ctx.db`: the same `onWrite` wiring, but no transaction around it. */
    public async act(write: (db: ReturnType<typeof createShardCtxDb>) => Promise<unknown>): Promise<void> {
        await write(
            createShardCtxDb({
                inTransaction: () => this.isInTransaction(),
                onWrite: (event) => this.deferAfterCommit(() => this.hook(event)),
                schema,
                sql: this.sql as SqlExec,
            }),
        );
    }

    /** Resolves once every after-commit link queued so far, a page held behind a stall included, has run. */
    public async drained(): Promise<void> {
        await this.runOrderedAfterWrites(
            () => undefined,
            async () => undefined,
        );
    }

    protected override runShardVectorBackfill(options: { maxPages?: number; restart?: boolean }): Promise<VectorBackfillProgress> {
        const sync = createVectorBackfillSync({ allowSharedNamespace: true, schema, vectors: this.vectors });

        return backfillVectorIndexes(this.sql as SqlExec, vectorBackfillTargets(schema), sync, {
            ...options,
            ordered: this.ordered ?? (async (read, work) => this.runOrderedAfterWrites(read, work)),
        });
    }
}

const adminRequest = (args: Record<string, unknown>, token: string | null = ADMIN_TOKEN): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args, functionPath: ADMIN_FUNCTIONS.backfillVectors }),
        headers: { "content-type": "application/json", ...(token === null ? {} : { authorization: `Bearer ${token}` }) },
        method: "POST",
    });

describe("backfillVectors admin RPC", () => {
    beforeEach(() => {
        database = createSqliteExec();
        embedder = async (text) => [text.length];
        runShardMigrations(database.sql, schema);
    });

    afterEach(() => {
        database.close();
    });

    const seed = async (count: number): Promise<void> => {
        let n = 0;
        const writer = createShardCtxDb({
            idGenerator: () => {
                n += 1;

                return `p_${String(n).padStart(4, "0")}`;
            },
            schema,
            sql: database.sql,
        });

        for (let index = 0; index < count; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential ids
            await writer.insert("posts", { body: `old ${String(index)}` });
        }
    };

    const status = async (shard: VectorShard, args: Record<string, unknown>, token?: string | null): Promise<number> => {
        const response = await shard.fetch(adminRequest(args, token));

        return response.status;
    };

    /**
     * Seed three rows, hold a backfill page open on its embeds (after it read its
     * snapshot), commit a patch of p_0001 and a delete of p_0002, then let the page
     * finish. Reports what the index ends up holding for those two rows.
     */
    const raceWritesAgainstPage = async (
        unordered: boolean,
        via: "action" | "mutation" = "mutation",
    ): Promise<{ deletedRowHasVector: boolean; patched: string | undefined }> => {
        await seed(3);

        const shard = new VectorShard(makeState());

        if (unordered) {
            shard.ordered = async (read, work) => work(read());
        }

        let release = (): void => undefined;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        let reached = (): void => undefined;
        const embedding = new Promise<void>((resolve) => {
            reached = resolve;
        });

        embedder = async (text) => {
            if (text.startsWith("old ")) {
                reached();
                await held;
            }

            return [text.length];
        };

        const backfill = shard.fetch(adminRequest({}));

        await embedding;

        const write = via === "action" ? shard.act.bind(shard) : shard.mutate.bind(shard);
        const patch = write(async (db) => db.patch("posts", "p_0001", { body: "new body" }));
        const remove = write(async (db) => db.delete("posts", "p_0002"));

        // Unordered, the writes' hooks do not wait for the page, so they land
        // first. (Ordered, awaiting them here would wait on the held page.)
        if (unordered) {
            await Promise.all([patch, remove]);
        }

        // Both rows are committed in SQLite while the page still holds its stale
        // snapshot of them — an action has no transaction to wait on. Everything
        // between the calls above and that commit is synchronous SQLite and
        // promise hops, so one macrotask turn drains it; the check below proves it.
        await new Promise((resolve) => {
            setImmediate(resolve);
        });

        const bodies = database.raw("SELECT id, json_extract(__doc__, '$.body') AS body FROM posts WHERE id IN ('p_0001', 'p_0002')");

        if (bodies.length !== 1 || bodies[0]?.body !== "new body") {
            throw new Error(`the writes had not committed before the page was released: ${JSON.stringify(bodies)}`);
        }

        release();
        await Promise.all([backfill, patch, remove]);

        return { deletedRowHasVector: shard.vectors.store.has("p_0002"), patched: shard.vectors.store.get("p_0001") };
    };

    it("is gated by the admin bearer and rejects a malformed budget", async () => {
        expect.assertions(5);

        const shard = new VectorShard(makeState());

        await expect(status(shard, {}, null)).resolves.toBe(403);
        await expect(status(shard, {}, "nope")).resolves.toBe(403);
        await expect(status(shard, { maxPages: 0 })).resolves.toBe(400);
        await expect(status(shard, { maxPages: VECTOR_BACKFILL_MAX_PAGES + 1 })).resolves.toBe(400);
        await expect(status(shard, { restart: "false" })).resolves.toBe(400);
    });

    it("refuses a maxPages that is not an integer or a string of digits, instead of coercing it", async () => {
        expect.assertions(7);

        await seed(1);

        const shard = new VectorShard(makeState());

        await expect(status(shard, { maxPages: true })).resolves.toBe(400);
        await expect(status(shard, { maxPages: [5] })).resolves.toBe(400);
        await expect(status(shard, { maxPages: " 5 " })).resolves.toBe(400);
        await expect(status(shard, { maxPages: 2.5 })).resolves.toBe(400);
        await expect(status(shard, { maxPages: "5e0" })).resolves.toBe(400);
        await expect(status(shard, { maxPages: "5" })).resolves.toBe(200);
        await expect(status(shard, { maxPages: 5 })).resolves.toBe(200);
    });

    it("queues a page behind a mutation that is mid-transaction instead of failing the backfill", async () => {
        expect.assertions(2);

        await seed(1);

        const shard = new VectorShard(makeState());

        await expect(runBehindOpenTransaction(shard, async () => status(shard, {}))).resolves.toBe(200);
        expect(shard.vectors.store.get("p_0001")).toBe("old 0");
    });

    it("answers a second concurrent call with 409 instead of embedding the same page twice", async () => {
        expect.assertions(3);

        await seed(3);

        const shard = new VectorShard(makeState());
        let embeds = 0;
        let release = (): void => undefined;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        let reached = (): void => undefined;
        const embedding = new Promise<void>((resolve) => {
            reached = resolve;
        });

        embedder = async (text) => {
            embeds += 1;
            reached();
            await held;

            return [text.length];
        };

        const first = shard.fetch(adminRequest({}));

        await embedding;

        // Answered while the first call is still held on its embeds: a call that
        // queued behind it instead would never settle, as nothing releases it first.
        const second = await shard.fetch(adminRequest({})).then((response) => response.status);

        release();

        expect(second).toBe(409);
        await expect(first.then((response) => response.status)).resolves.toBe(200);
        expect(embeds).toBe(3);
    });

    it("stops waiting on a stalled after-commit chain with a retryable 503, and keeps the page retryable", async () => {
        expect.assertions(4);

        await seed(3);

        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

        const shard = new VectorShard(makeState());
        let release = (): void => undefined;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });

        embedder = async (text) => {
            if (text === "stuck") {
                await held;
            }

            return [text.length];
        };

        try {
            // An earlier write whose hook never comes back: the chain is stalled behind it.
            const stuck = shard.mutate(async (db) => db.insert("posts", { body: "stuck" }));

            await vi.advanceTimersByTimeAsync(AFTER_COMMIT_WAIT_MS);
            await stuck;

            let answered: number | undefined;
            const backfill = shard.fetch(adminRequest({})).then((response) => {
                answered = response.status;

                return response;
            });

            await vi.advanceTimersByTimeAsync(2 * AFTER_COMMIT_WAIT_MS);

            expect(answered).toBe(503);

            await backfill;
        } finally {
            release();
            vi.useRealTimers();
        }

        // The queued page runs once the stall clears, but its cursor was never
        // written, so the next call walks the same page again — every row, from the top.
        await shard.drained();

        const response = await shard.fetch(adminRequest({}));
        const body = await response.json<{ result: VectorBackfillProgress }>();

        expect(response.status).toBe(200);
        expect(body.result).toStrictEqual({ done: true, failed: 0, failedIds: [], pages: 1, rows: 4 });
        expect(shard.vectors.store.size).toBe(4);
    });

    it("indexes pre-existing rows a page per call until done", async () => {
        expect.assertions(4);

        const rows = Math.floor(PAGE_ROWS * 2.5);

        await seed(rows);

        const shard = new VectorShard(makeState());
        const call = async (args: Record<string, unknown>): Promise<VectorBackfillProgress> => {
            const response = await shard.fetch(adminRequest(args));
            const body = await response.json<{ result: VectorBackfillProgress }>();

            return body.result;
        };

        const none = { failed: 0, failedIds: [] };

        await expect(call({})).resolves.toStrictEqual({ ...none, done: false, pages: 1, rows: PAGE_ROWS });
        await expect(call({ maxPages: 5 })).resolves.toStrictEqual({ ...none, done: true, pages: 2, rows: rows - PAGE_ROWS });
        await expect(call({ maxPages: 5 })).resolves.toStrictEqual({ ...none, done: true, pages: 0, rows: 0 });

        expect(shard.vectors.store.size).toBe(rows);
    });

    it("lets an ACTION's write that commits while a page is embedding win", async () => {
        expect.assertions(1);

        // An action runs no transaction, so its hook has nothing to be held
        // behind — it has to join the same chain the page is on.
        await expect(raceWritesAgainstPage(false, "action")).resolves.toStrictEqual({ deletedRowHasVector: false, patched: "new body" });
    });

    it("lets a write that commits while a page is embedding win", async () => {
        expect.assertions(1);

        // The patch re-embeds after the page, and the delete stays deleted.
        await expect(raceWritesAgainstPage(false)).resolves.toStrictEqual({ deletedRowHasVector: false, patched: "new body" });
    });

    it("loses those writes without the ordering — the race is real", async () => {
        expect.assertions(1);

        // The stale page lands last: the patched row keeps its old vector and the
        // deleted row gets one back.
        await expect(raceWritesAgainstPage(true)).resolves.toStrictEqual({ deletedRowHasVector: true, patched: "old 0" });
    });
});
