/**
 * The vector sync record against a real Durable Object: its SQL on workerd's
 * SQLite, its rollback with `storage.transaction`, and the retry through the
 * platform's own alarm.
 */
import type { CtxDbOptions, SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, readVectorSyncQueue, requeueVectorSync, runShardMigrations } from "@lunora/shard-engine";
import { env, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

const schema = { tables: { posts: { indexes: [], shape: { body: { kind: "string" } } } } } as const;

/** The protected surface the generated subclass uses. */
interface ShardInternals {
    runInTransaction: <T>(handler: () => Promise<T>) => Promise<T>;
    vectorSyncTarget: () => { onWrite: (event: { id: string; op: string }) => Promise<void>; tables: ReadonlySet<string> };
    vectorSyncWriter: (target: unknown) => Pick<CtxDbOptions, "onRowStored" | "onWrite">;
}

describe("vector sync on workerd", () => {
    it("keeps the record of a failed sync, drops a rolled-back one, and syncs from the alarm", async () => {
        expect.assertions(5);

        const stub = env.SHARD.get(env.SHARD.idFromName("vector-sync"));
        const synced: string[] = [];
        let reachable = false;

        const id = await runInDurableObject(stub, async (instance, state) => {
            // The bound class wraps the shard it forwards to.
            const { shard } = instance as unknown as { shard: ShardInternals };
            const sql = state.storage.sql as unknown as SqlExec;
            const target = {
                onWrite: async (event: { id: string; op: string }): Promise<void> => {
                    if (!reachable) {
                        throw new Error("vectorize unreachable");
                    }

                    synced.push(`${event.op} ${event.id}`);
                },
                tables: new Set(["posts"]),
            };

            shard.vectorSyncTarget = () => target;
            runShardMigrations(sql, schema);

            const db = createShardCtxDb({ ...shard.vectorSyncWriter(target), schema, sql });

            await expect(
                shard.runInTransaction(async () => {
                    await db.insert("posts", { body: "doomed" });

                    throw new Error("boom");
                }),
            ).rejects.toThrow("boom");

            const kept = await shard.runInTransaction(async () => db.insert("posts", { body: "kept" }));

            expect(readVectorSyncQueue(sql, 10).entries).toMatchObject([{ attempts: 1, error: "vectorize unreachable", id: kept, parked: false }]);

            reachable = true;
            // The operator's path: due now, whatever rung it was on.
            requeueVectorSync(sql, Date.now());

            return kept;
        });

        // Armed by the commit and the failure, on the platform's alarm.
        await expect(runDurableObjectAlarm(stub)).resolves.toBe(true);

        expect(synced).toStrictEqual([`update ${id}`]);

        await runInDurableObject(stub, async (_instance, state) => {
            expect(readVectorSyncQueue(state.storage.sql as unknown as SqlExec, 10)).toStrictEqual({ entries: [], nextCursor: undefined });
        });
    });
});
