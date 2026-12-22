import type { DatabaseWriterLike, SchemaLike, TransactionHeadroomTracker, TransactionLimits, TtlSweepSpec } from "@lunora/shard-engine";
import { ADMIN_FUNCTIONS, createShardCtxDb as createShardContextDatabase, runShardMigrations, selectExpiredIds } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { RunShardWriteArgs, RunShardWriteResult, ShardDOState } from "../src/shard-do";
import { ShardDO, TTL_SWEEP_INTERVAL_MS } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * Declarative table-level TTL (`.ttl(field, { after })`). Covers the pure
 * `selectExpiredIds` scan (expiry math, `after` offset, soft-delete exclusion)
 * and the DO alarm-driven sweep end to end: an expired row is physically removed
 * on a plain table and soft-deleted on a `.softDelete()` table, verified after
 * `alarm()` advances.
 */

const NOW = 1_700_000_000_000;
const HOUR = 3_600_000;

const ttlSchema: SchemaLike = {
    tables: {
        // Soft-delete + TTL: expiry flips the marker instead of removing the row.
        otps: {
            indexes: [],
            shape: { code: { kind: "string" }, deletedAt: { kind: "number" }, expiresAt: { kind: "number" } },
            softDeleteMode: { field: "deletedAt" },
            ttlPolicy: { field: "expiresAt" },
        },
        // Plain TTL: expiry physically removes the row.
        sessions: {
            indexes: [],
            shape: { expiresAt: { kind: "number" }, token: { kind: "string" } },
            ttlPolicy: { field: "expiresAt" },
        },
    },
};

/** A `ShardDO` whose TTL tier is driven off `ttlSchema` and whose per-row delete routes through a real writer. */
class TtlShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- override stub; RPCs never dispatch in this test
    public override handleRpc(): Promise<unknown> {
        return Promise.reject(new Error("handleRpc must not run"));
    }

    protected override async runShardWrite(args: RunShardWriteArgs): Promise<RunShardWriteResult> {
        const writer = createShardContextDatabase({
            broadcast: (delta) => {
                this.recordChangedTable(delta.table);
            },
            schema: ttlSchema,
            sql: this.sql as never,
        });

        await writer.delete(args.table, args.id ?? "");

        return { id: args.id ?? null, op: args.op };
    }

    // eslint-disable-next-line class-methods-use-this -- resolved TTL policies for this schema (the codegen subclass reads them off the imported schema)
    protected override ttlSweeps(): ReadonlyArray<TtlSweepSpec> {
        return [
            { field: "expiresAt", table: "sessions" },
            { field: "expiresAt", softDeleteField: "deletedAt", table: "otps" },
        ];
    }
}

let harness: ReturnType<typeof createSqliteExec>;

const setupWriter = (): DatabaseWriterLike => {
    runShardMigrations(harness.sql, ttlSchema);

    return createShardContextDatabase({ clock: () => NOW, schema: ttlSchema, sql: harness.sql });
};

describe("ttl sweep", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    describe("selectExpiredIds", () => {
        it("selects only rows whose expiry has passed", async () => {
            expect.assertions(1);

            const writer = setupWriter();

            await writer.insert("sessions", { _id: "s1", expiresAt: NOW - 1000, token: "past" }, { allowExplicitId: true });
            await writer.insert("sessions", { _id: "s2", expiresAt: NOW + HOUR, token: "future" }, { allowExplicitId: true });

            const { ids } = selectExpiredIds(harness.sql, { field: "expiresAt", table: "sessions" }, NOW, 100);

            expect(ids).toStrictEqual(["s1"]);
        });

        it("applies the `after` offset (expiry = field + after)", async () => {
            expect.assertions(2);

            const writer = setupWriter();

            // Base timestamp two hours ago; expires one hour after it — already past at NOW.
            await writer.insert("sessions", { _id: "old", expiresAt: NOW - 2 * HOUR, token: "old" }, { allowExplicitId: true });
            // Base timestamp one minute ago; +1h expiry is still in the future.
            await writer.insert("sessions", { _id: "fresh", expiresAt: NOW - 60_000, token: "fresh" }, { allowExplicitId: true });

            const withAfter = selectExpiredIds(harness.sql, { after: HOUR, field: "expiresAt", table: "sessions" }, NOW, 100);
            const withoutAfter = selectExpiredIds(harness.sql, { field: "expiresAt", table: "sessions" }, NOW, 100);

            expect(withAfter.ids).toStrictEqual(["old"]);
            // Without the offset both base timestamps are already past.
            expect(withoutAfter.ids.toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["fresh", "old"]);
        });

        it("excludes already soft-deleted rows", async () => {
            expect.assertions(1);

            const writer = setupWriter();

            await writer.insert("otps", { _id: "o1", code: "a", expiresAt: NOW - 1000 }, { allowExplicitId: true });
            await writer.insert("otps", { _id: "o2", code: "b", expiresAt: NOW - 1000 }, { allowExplicitId: true });
            // Soft-delete o1: it must NOT be re-selected by the sweep.
            await writer.delete("otps", "o1");

            const { ids } = selectExpiredIds(harness.sql, { field: "expiresAt", softDeleteField: "deletedAt", table: "otps" }, NOW, 100);

            expect(ids).toStrictEqual(["o2"]);
        });
    });

    describe("alarm-driven sweep", () => {
        it("physically deletes expired rows on a plain table and soft-deletes them on a soft-delete table", async () => {
            expect.assertions(4);

            const writer = setupWriter();

            const past = Date.now() - HOUR;
            const future = Date.now() + HOUR;

            await writer.insert("sessions", { _id: "s_past", expiresAt: past, token: "past" }, { allowExplicitId: true });
            await writer.insert("sessions", { _id: "s_future", expiresAt: future, token: "future" }, { allowExplicitId: true });
            await writer.insert("otps", { _id: "o_past", code: "past", expiresAt: past }, { allowExplicitId: true });
            await writer.insert("otps", { _id: "o_future", code: "future", expiresAt: future }, { allowExplicitId: true });

            const state: ShardDOState = {
                acceptWebSocket() {},
                getWebSockets() {
                    return [];
                },
                storage: { sql: harness.sql as unknown as ShardDOState["storage"]["sql"] },
            };
            const shard = new TtlShard(state, {});

            // Advance the alarm — the shared poll alarm runs the TTL tier.
            await shard.alarm();

            const sessions = await writer.query("sessions").collect();
            const liveOtps = await writer.query("otps").collect();

            // Plain table: the past session is gone, the future one remains.
            expect(sessions.map((row) => row["_id"])).toStrictEqual(["s_future"]);
            // Soft-delete table: list reads hide the expired (now soft-deleted) row.
            expect(liveOtps.map((row) => row["_id"])).toStrictEqual(["o_future"]);

            // …but the expired otp is only soft-deleted — still physically present with its marker set.
            const softDeleted = await writer.get("otps", "o_past");

            expect(softDeleted).not.toBeNull();
            expect(softDeleted?.["deletedAt"]).toStrictEqual(expect.any(Number));
        });
    });

    describe("alarm target", () => {
        /** `TtlShard` with its protected TTL tier and write flush reachable from the test. */
        class ArmingTtlShard extends TtlShard {
            public runPollTtlSweeps(): Promise<number | undefined> {
                return this.pollTtlSweeps();
            }

            /** What a committed write does: the writer reports the table, then the dispatch flushes. */
            public flushWrite(table: string): Promise<void> {
                this.recordChangedTable(table);

                return this.flushMigrationProgress();
            }
        }

        const makeShard = (armed: number[]): ArmingTtlShard =>
            new ArmingTtlShard(
                {
                    acceptWebSocket() {},
                    getWebSockets() {
                        return [];
                    },
                    storage: {
                        setAlarm(at: Date | number) {
                            armed.push(typeof at === "number" ? at : at.getTime());

                            return Promise.resolve();
                        },
                        sql: harness.sql as unknown as ShardDOState["storage"]["sql"],
                    },
                },
                {},
            );

        it("arms just past the earliest live expiry and goes idle once no row carries a ttl", async () => {
            expect.assertions(2);

            const writer = setupWriter();
            const soon = Date.now() + HOUR;

            await writer.insert("sessions", { _id: "s1", expiresAt: soon + HOUR, token: "later" }, { allowExplicitId: true });
            await writer.insert("otps", { _id: "o1", code: "a", expiresAt: soon }, { allowExplicitId: true });
            // A tombstone's earlier expiry is not live, so it must not pull the alarm in.
            await writer.insert("otps", { _id: "o2", code: "b", expiresAt: soon - 1000 }, { allowExplicitId: true });
            await writer.delete("otps", "o2");

            const shard = makeShard([]);

            await expect(shard.runPollTtlSweeps()).resolves.toBe(soon + 1);

            await writer.delete("sessions", "s1");
            await writer.delete("otps", "o1");

            await expect(shard.runPollTtlSweeps()).resolves.toBeUndefined();
        });

        it("re-arms from a write only when the new row expires before the pending alarm", async () => {
            expect.assertions(4);

            const writer = setupWriter();
            const armed: number[] = [];
            const shard = makeShard(armed);
            const later = Date.now() + 2 * HOUR;
            const sooner = Date.now() + HOUR;

            // Empty tables: the sweep arms nothing.
            await shard.alarm();

            expect(armed).toStrictEqual([]);

            await writer.insert("sessions", { _id: "s1", expiresAt: later, token: "a" }, { allowExplicitId: true });
            await shard.flushWrite("sessions");
            await writer.insert("sessions", { _id: "s2", expiresAt: later + HOUR, token: "b" }, { allowExplicitId: true });
            await shard.flushWrite("sessions");

            expect(armed).toStrictEqual([later + 1]);

            await writer.insert("otps", { _id: "o1", code: "c", expiresAt: sooner }, { allowExplicitId: true });
            await shard.flushWrite("otps");

            expect(armed).toStrictEqual([later + 1, sooner + 1]);

            // Already expired: swept on the coarse cadence, not in a due-now loop.
            const before = Date.now();

            await writer.insert("sessions", { _id: "s3", expiresAt: before - 1000, token: "d" }, { allowExplicitId: true });
            await shard.flushWrite("sessions");

            expect(armed.at(-1)).toBeGreaterThanOrEqual(before + TTL_SWEEP_INTERVAL_MS);
        });
    });

    describe("rows that cannot be deleted", () => {
        const ADMIN_TOKEN = "s3cret-admin";

        const schema: SchemaLike = {
            tables: {
                accounts: { indexes: [], shape: { expiresAt: { kind: "number" } }, ttlPolicy: { field: "expiresAt" } },
                // Holds an expired account in place: deleting that account throws a ConflictError.
                invoices: {
                    indexes: [{ fields: ["accountId"], name: "by_account" }],
                    relationMap: { account: { field: "accountId", kind: "one", onDelete: "restrict", references: "_id", table: "accounts" } },
                    shape: { accountId: { kind: "string" } },
                },
                sessions: { indexes: [], shape: { expiresAt: { kind: "number" } }, ttlPolicy: { field: "expiresAt" } },
            },
        };

        class BlockedShard extends ShardDO {
            public readonly attempts: string[] = [];

            // eslint-disable-next-line class-methods-use-this -- override stub; RPCs never dispatch in this test
            public override handleRpc(): Promise<unknown> {
                return Promise.reject(new Error("handleRpc must not run"));
            }

            public runPollTtlSweeps(): Promise<number | undefined> {
                return this.pollTtlSweeps();
            }

            protected override async runShardWrite(args: RunShardWriteArgs): Promise<RunShardWriteResult> {
                const id = args.id ?? "";

                this.attempts.push(id);
                await createShardContextDatabase({ schema, sql: this.sql as never }).delete(args.table, id);

                return { id, op: args.op };
            }

            // eslint-disable-next-line class-methods-use-this -- resolved TTL policies for this schema
            protected override ttlSweeps(): ReadonlyArray<TtlSweepSpec> {
                return [
                    { field: "expiresAt", table: "accounts" },
                    { field: "expiresAt", table: "sessions" },
                ];
            }
        }

        const setup = (): { shard: BlockedShard; writer: DatabaseWriterLike } => {
            runShardMigrations(harness.sql, schema);

            const state: ShardDOState = {
                acceptWebSocket() {},
                getWebSockets() {
                    return [];
                },
                storage: { sql: harness.sql as unknown as ShardDOState["storage"]["sql"] },
            };

            return {
                shard: new BlockedShard(state, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN }),
                writer: createShardContextDatabase({ clock: () => NOW, schema, sql: harness.sql }),
            };
        };

        const insertBlocked = async (writer: DatabaseWriterLike, id: string, expiresAt: number): Promise<void> => {
            await writer.insert("accounts", { _id: id, expiresAt }, { allowExplicitId: true });
            await writer.insert("invoices", { _id: `i_${id}`, accountId: id }, { allowExplicitId: true });
        };

        const remainingIds = async (writer: DatabaseWriterLike, table: string): Promise<unknown[]> => {
            const rows = await writer.query(table).collect();

            return rows.map((row) => row["_id"]);
        };

        it("expires the later rows and the next table, reports the failures once, and wakes at the interval", async () => {
            expect.assertions(5);

            const { shard, writer } = setup();

            await insertBlocked(writer, "blocked_1", NOW - 3000);
            await insertBlocked(writer, "blocked_2", NOW - 2000);
            await writer.insert("accounts", { _id: "free", expiresAt: NOW - 1000 }, { allowExplicitId: true });
            await writer.insert("sessions", { _id: "s1", expiresAt: NOW - 1000 }, { allowExplicitId: true });

            const before = Date.now();
            const nextDueAt = await shard.runPollTtlSweeps();

            await expect(remainingIds(writer, "accounts")).resolves.toStrictEqual(["blocked_1", "blocked_2"]);
            await expect(remainingIds(writer, "sessions")).resolves.toStrictEqual([]);
            expect(nextDueAt).toBeGreaterThanOrEqual(before + TTL_SWEEP_INTERVAL_MS);

            const response = await shard.fetch(
                new Request("https://shard.internal/rpc", {
                    body: JSON.stringify({ args: {}, functionPath: ADMIN_FUNCTIONS.getLogs }),
                    headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                    method: "POST",
                }),
            );
            const body = await response.json<{ result: { entries: { functionPath?: string; level: string; message: string }[] } }>();
            const reported = body.result.entries.filter((entry) => entry.functionPath === "ttl:sweep");

            expect(reported).toHaveLength(1);
            expect(reported[0]).toMatchObject({
                level: "error",
                message: expect.stringMatching(/could not delete 2 expired row\(s\) of "accounts", first "blocked_1": /u) as string,
            });
        });

        it("reaches a deletable row behind more blocked rows than one pass may touch, then retries the blocked ones", async () => {
            expect.assertions(5);

            // TTL_SWEEP_BATCH x TTL_SWEEP_MAX_BATCHES
            const budget = 4000;
            const { shard, writer } = setup();

            for (let index = 0; index < budget; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- deterministic seed order
                await insertBlocked(writer, `blocked_${String(index)}`, NOW - 2000);
            }

            await writer.insert("accounts", { _id: "free", expiresAt: NOW - 1000 }, { allowExplicitId: true });

            await shard.runPollTtlSweeps();

            expect(shard.attempts).toHaveLength(budget);
            await expect(writer.get("accounts", "free")).resolves.not.toBeNull();

            await shard.runPollTtlSweeps();

            expect(shard.attempts.slice(budget)).toStrictEqual(["free"]);
            await expect(writer.get("accounts", "free")).resolves.toBeNull();

            await shard.runPollTtlSweeps();

            expect(shard.attempts[budget + 1]).toBe("blocked_0");
        });
    });

    describe("a row refreshed while the sweep awaits an earlier delete", () => {
        /**
         * Two expired rows on a table whose delete trigger awaits a gate the test
         * holds — the stand-in for a trigger doing real I/O, the one place the
         * sweep yields to another request between paging the ids and deleting
         * them. While the first delete is parked, the "other" row's TTL field is
         * refreshed the way a presence heartbeat would.
         */
        const raceSchema = (onDeleteTrigger: (id: string) => Promise<void>): SchemaLike => {
            const triggerMap = {
                parkOnDelete: { handler: async (_context: unknown, event: { id: string }) => onDeleteTrigger(event.id), op: "delete", timing: "after" },
            } as const;

            return {
                tables: {
                    beats: { indexes: [], shape: { lastSeen: { kind: "number" } }, triggerMap, ttlPolicy: { after: 30_000, field: "lastSeen" } },
                    presence: {
                        indexes: [],
                        shape: { deletedAt: { kind: "number" }, lastSeen: { kind: "number" } },
                        softDeleteMode: { field: "deletedAt" },
                        triggerMap,
                        ttlPolicy: { after: 30_000, field: "lastSeen" },
                    },
                },
            };
        };

        class RaceShard extends ShardDO {
            public readonly broadcastKeys: string[] = [];

            public constructor(
                state: ShardDOState,
                private readonly schema: SchemaLike,
                private readonly spec: TtlSweepSpec,
            ) {
                super(state, {});
            }

            // eslint-disable-next-line class-methods-use-this -- override stub; RPCs never dispatch in this test
            public override handleRpc(): Promise<unknown> {
                return Promise.reject(new Error("handleRpc must not run"));
            }

            protected override async runShardWrite(args: RunShardWriteArgs): Promise<RunShardWriteResult> {
                const writer = createShardContextDatabase({
                    broadcast: (delta) => {
                        this.broadcastKeys.push(delta.key);
                        this.recordChangedTable(delta.table);
                    },
                    schema: this.schema,
                    sql: this.sql as never,
                });

                await writer.delete(args.table, args.id ?? "");

                return { id: args.id ?? null, op: args.op };
            }

            protected override ttlSweeps(): ReadonlyArray<TtlSweepSpec> {
                return [this.spec];
            }
        }

        it.each([
            { softDeleteField: undefined, table: "beats" },
            { softDeleteField: "deletedAt", table: "presence" },
        ])("keeps the refreshed row alive on $table", async ({ softDeleteField, table }) => {
            expect.assertions(4);

            const entered = Promise.withResolvers<string>();
            const gate = Promise.withResolvers<undefined>();
            let parked = false;
            const schema = raceSchema(async (id) => {
                // Park only the sweep's first delete; the refresh below is a patch, not a delete.
                if (!parked) {
                    parked = true;
                    entered.resolve(id);
                    await gate.promise;
                }
            });

            runShardMigrations(harness.sql, schema);

            const writer = createShardContextDatabase({ schema, sql: harness.sql });
            const stale = Date.now() - 60_000;

            await writer.insert(table, { _id: "a", lastSeen: stale }, { allowExplicitId: true });
            await writer.insert(table, { _id: "b", lastSeen: stale }, { allowExplicitId: true });

            const state: ShardDOState = {
                acceptWebSocket() {},
                getWebSockets() {
                    return [];
                },
                storage: { sql: harness.sql as unknown as ShardDOState["storage"]["sql"] },
            };
            const shard = new RaceShard(state, schema, { after: 30_000, field: "lastSeen", softDeleteField, table });
            const sweep = shard.alarm();

            const swept = await entered.promise;
            const refreshed = swept === "a" ? "b" : "a";

            await writer.patch(table, refreshed, { lastSeen: Date.now() });
            gate.resolve(undefined);
            await sweep;

            const survivor = await writer.get(table, refreshed);
            const remaining = await writer.query(table).collect();

            expect(survivor).not.toBeNull();
            expect(survivor?.["deletedAt"] ?? null).toBeNull();
            // The swept row went through the writer; the skipped one was never touched or announced.
            expect(shard.broadcastKeys).toStrictEqual([swept]);
            expect(remaining.map((row) => row["_id"])).toStrictEqual([refreshed]);
        });
    });

    describe("alarm-path headroom (plan 207 step 2)", () => {
        const ADMIN_TOKEN = "s3cret-admin";

        const adminRequest = (functionPath: string, args: Record<string, unknown>, token?: string): Request => {
            const headers: Record<string, string> = { "content-type": "application/json" };

            if (token !== undefined) {
                headers.authorization = `Bearer ${token}`;
            }

            return new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args, functionPath }),
                headers,
                method: "POST",
            });
        };

        /**
         * Unlike `TtlShard` above, this variant actually forwards the `headroom`
         * `pollTtlSweeps` threads through `runShardWrite` into a REAL metered
         * writer — proving the value-threading, not just the plumbing.
         * `transactionLimits()` is overridden tiny so a sweep can be driven past
         * it deterministically.
         */
        class MeteredTtlShard extends ShardDO {
            // eslint-disable-next-line class-methods-use-this -- override stub; RPCs never dispatch in this test
            public override handleRpc(): Promise<unknown> {
                return Promise.reject(new Error("handleRpc must not run"));
            }

            /** Test-only: `pollTtlSweeps` is protected; drive it directly rather than through the whole `alarm()` tick. */
            public runPollTtlSweeps(): Promise<number | undefined> {
                return this.pollTtlSweeps();
            }

            protected override async runShardWrite(args: RunShardWriteArgs, headroom?: TransactionHeadroomTracker): Promise<RunShardWriteResult> {
                const writer = createShardContextDatabase({
                    broadcast: (delta) => {
                        this.recordChangedTable(delta.table);
                    },
                    headroom,
                    schema: ttlSchema,
                    sql: this.sql as never,
                });

                await writer.delete(args.table, args.id ?? "");

                return { id: args.id ?? null, op: args.op };
            }

            // eslint-disable-next-line class-methods-use-this -- resolved TTL policies for this schema
            protected override ttlSweeps(): ReadonlyArray<TtlSweepSpec> {
                return [{ field: "expiresAt", table: "sessions" }];
            }

            // eslint-disable-next-line class-methods-use-this -- deliberately tiny so a sweep pass can be driven past the ceiling
            protected override transactionLimits(): Partial<TransactionLimits> {
                return { maxWrittenRows: 3 };
            }
        }

        it("stops a sweep pass at the transaction limit, keeps the rows it already deleted, and re-arms near-immediately instead of throwing", async () => {
            expect.assertions(6);

            const writer = setupWriter();
            const past = NOW - 1000;

            for (let index = 0; index < 10; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- deterministic seed order
                await writer.insert("sessions", { _id: `s${String(index)}`, expiresAt: past, token: `t${String(index)}` }, { allowExplicitId: true });
            }

            const state: ShardDOState = {
                acceptWebSocket() {},
                getWebSockets() {
                    return [];
                },
                storage: { sql: harness.sql as unknown as ShardDOState["storage"]["sql"] },
            };
            const shard = new MeteredTtlShard(state, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });

            const before = Date.now();

            // Must NOT throw — the limit is caught and handled inside pollTtlSweeps.
            const nextDueAt = await shard.runPollTtlSweeps();

            // Partial progress: the tiny ceiling stopped the pass well short of
            // all 10 rows, but the rows deleted before the trip STAY deleted —
            // `selectExpiredIds` never re-selects them, so that IS the resumable
            // checkpoint (no separate cursor needed).
            const remaining = await writer.query("sessions").collect();

            expect(remaining.length).toBeGreaterThan(0);
            expect(remaining.length).toBeLessThan(10);

            // Near-immediate re-arm — NOT the normal 30 s TTL_SWEEP_INTERVAL_MS
            // cadence a completed pass would report.
            expect(nextDueAt).toBeDefined();
            expect((nextDueAt ?? 0) - before).toBeLessThan(5000);

            // Warned (batch full), not recorded as a genuine shape/source failure.
            const response = await shard.fetch(adminRequest(ADMIN_FUNCTIONS.getLogs, {}, ADMIN_TOKEN));
            const body = await response.json<{ result: { entries: { functionPath?: string; level: string; message: string }[] } }>();

            expect(response.status).toBe(200);
            expect(body.result.entries).toContainEqual(expect.objectContaining({ functionPath: "ttl:sweep", level: "warn" }));
        });

        it("does not tell a sweep that fills its batch that the transaction will fail", async () => {
            expect.assertions(2);

            const writer = setupWriter();

            for (let index = 0; index < 10; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- deterministic seed order
                await writer.insert("sessions", { _id: `s${String(index)}`, expiresAt: NOW - 1000, token: `t${String(index)}` }, { allowExplicitId: true });
            }

            const shard = new MeteredTtlShard(
                {
                    acceptWebSocket() {},
                    getWebSockets() {
                        return [];
                    },
                    storage: { sql: harness.sql as unknown as ShardDOState["storage"]["sql"] },
                },
                { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN },
            );

            await shard.runPollTtlSweeps();

            const response = await shard.fetch(adminRequest(ADMIN_FUNCTIONS.getLogs, {}, ADMIN_TOKEN));
            const body = await response.json<{ result: { entries: { message: string }[] } }>();

            expect(response.status).toBe(200);
            expect(body.result.entries.filter((entry) => entry.message.startsWith("transaction reached"))).toStrictEqual([]);
        });
    });
});
