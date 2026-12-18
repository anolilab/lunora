import { DatabaseSync } from "node:sqlite";

import { LunoraError } from "@lunora/errors";
import type { SqlExec } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createInProcessRuntime, resolveInProcessIdentity } from "../src/in-process";
import type { LockContext, LockLease, LockRunResult } from "../src/lock";
import { defineLock, LOCK_TABLE } from "../src/lock";
import { defineSchemaExtension } from "../src/plugin";
import { defineSchema, defineTable } from "../src/schema";

const lock = defineLock();

const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

/**
 * An action's `ctx.db` over real SQLite: every write autocommits, as an action's
 * does, so the unique index — not a transaction — is what has to decide.
 */
const createActionContext = (options: { rlsRequired?: boolean } = {}): LockContext & { leases: () => Promise<unknown[]> } => {
    const base = defineSchema({ notes: defineTable({ body: v.string() }) }).extend(lock.extension);
    // The in-process writer applies the same secure-by-default guard production does.
    const schema = options.rlsRequired === true ? base.rls("required") : base;
    const runtime = createInProcessRuntime(schema, { sql: nodeSqlExec() });
    const { database } = runtime.createWriters(resolveInProcessIdentity(null));

    return {
        db: database,
        leases: async () => database.query(LOCK_TABLE).collect(),
    };
};

/** A promise the test settles by hand, so a holder stays inside `work` until the test says otherwise. */
const deferred = <T = void>() => {
    let settle!: (value: T) => void;
    const promise = new Promise<T>((resolve) => {
        settle = resolve;
    });

    return { promise, resolve: settle };
};

/** Start a `run` whose `work` parks until released, resolving `entered` once it holds the lease. */
const hold = (context: LockContext, key: string, ttlMs?: number) => {
    const entered = deferred();
    const release = deferred();
    const result = lock.run(
        context,
        key,
        async () => {
            entered.resolve();
            await release.promise;

            return key;
        },
        ttlMs === undefined ? {} : { ttlMs },
    );

    return { entered: entered.promise, release: release.resolve, result };
};

describe(defineLock, () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("runs work, returns its value, and deletes the lease once work resolves", async () => {
        expect.assertions(2);

        const context = createActionContext();

        await expect(lock.run(context, "reindex", async () => 42)).resolves.toStrictEqual({ ran: true, value: 42 });
        await expect(context.leases()).resolves.toHaveLength(0);
    });

    it("answers a second caller with ran: false at once while the key is held, without calling its work", async () => {
        expect.assertions(5);

        const context = createActionContext();
        const first = hold(context, "reindex");

        await first.entered;

        const second = vi.fn<() => Promise<string>>(async () => "second");

        await expect(lock.run(context, "reindex", second)).resolves.toStrictEqual({ ran: false });
        expect(second).not.toHaveBeenCalled();
        // Another key is a different lock.
        await expect(lock.run(context, "import", async () => "other")).resolves.toStrictEqual({ ran: true, value: "other" });

        first.release();

        await expect(first.result).resolves.toStrictEqual({ ran: true, value: "reindex" });
        await expect(lock.run(context, "reindex", async () => "third")).resolves.toStrictEqual({ ran: true, value: "third" });
    });

    it("releases the lease when work throws and rethrows work's error", async () => {
        expect.assertions(2);

        const context = createActionContext();

        await expect(
            lock.run(context, "reindex", async () => {
                throw new Error("boom");
            }),
        ).rejects.toThrow("boom");
        await expect(lock.run(context, "reindex", async () => "after")).resolves.toStrictEqual({ ran: true, value: "after" });
    });

    it("lets a caller take over an expired lease, and the stale holder's release cannot free it", async () => {
        expect.assertions(4);

        const context = createActionContext();
        const stale = hold(context, "reindex", 1000);

        await stale.entered;
        // The holder overran its TTL (or crashed): the key must not stay wedged.
        vi.setSystemTime(1_000_000 + 1001);

        const successor = hold(context, "reindex", 1000);

        await successor.entered;

        // The stale holder finishes and releases. It must delete its own lease
        // only — releasing by key would hand the lock to a third caller while
        // the successor is still running.
        stale.release();

        await expect(stale.result).resolves.toStrictEqual({ ran: true, value: "reindex" });
        await expect(lock.run(context, "reindex", async () => "third")).resolves.toStrictEqual({ ran: false });

        successor.release();

        await expect(successor.result).resolves.toStrictEqual({ ran: true, value: "reindex" });
        await expect(context.leases()).resolves.toHaveLength(0);
    });

    it("lets exactly one of many callers take over the same expired lease, and answers the rest ran: false", async () => {
        expect.assertions(3);

        const context = createActionContext();
        const stale = hold(context, "reindex", 1000);

        await stale.entered;
        vi.setSystemTime(1_000_000 + 1001);

        const gate = deferred();
        const callers = 10;
        const work = vi.fn<() => Promise<string>>(async () => {
            await gate.promise;

            return "successor";
        });
        const settled: LockRunResult<string>[] = [];
        // Every contender reads the same expired row and deletes it by id; the
        // losers' deletes find it gone, which must not reject them.
        const runs = Array.from({ length: callers }, async () =>
            lock.run(context, "reindex", work).then((result) => {
                settled.push(result);

                if (settled.length === callers - 1) {
                    gate.resolve();
                }

                return result;
            }),
        );

        const results = await Promise.all(runs);

        stale.release();

        expect(work).toHaveBeenCalledTimes(1);
        expect(results.filter((result) => result.ran)).toHaveLength(1);
        await expect(stale.result).resolves.toStrictEqual({ ran: true, value: "reindex" });
    });

    it("returns work's value when the release after it fails", async () => {
        expect.assertions(1);

        const context = createActionContext();
        // The work's side effects have happened; losing its value to a failed
        // release would send the caller down a retry of work already done.
        const failingRelease: LockContext = {
            db: {
                delete: async () => {
                    throw new Error("storage unavailable");
                },
                insert: async (table, document) => context.db.insert(table, document),
                patchIf: async (table, id, args) => context.db.patchIf(table, id, args),
                query: (table) => context.db.query(table),
            },
        };

        await expect(lock.run(failingRelease, "reindex", async () => "done")).resolves.toStrictEqual({ ran: true, value: "done" });
    });

    it("lets exactly one of many simultaneous callers run", async () => {
        expect.assertions(2);

        const context = createActionContext();
        const gate = deferred();
        const callers = 10;
        const work = vi.fn<() => Promise<string>>(async () => {
            await gate.promise;

            return "winner";
        });
        const settled: LockRunResult<string>[] = [];
        const runs = Array.from({ length: callers }, async () =>
            lock.run(context, "reindex", work).then((result) => {
                settled.push(result);

                // Every loser has answered while the winner still holds the
                // lease; only now may the winner finish.
                if (settled.length === callers - 1) {
                    gate.resolve();
                }

                return result;
            }),
        );

        const results = await Promise.all(runs);

        expect(work).toHaveBeenCalledTimes(1);
        expect(results.filter((result) => result.ran)).toHaveLength(1);
    });

    it("runs under a schema that requires RLS, with no policy on the lease table", async () => {
        expect.assertions(4);

        const context = createActionContext({ rlsRequired: true });

        await expect(lock.run(context, "reindex", async () => "first")).resolves.toStrictEqual({ ran: true, value: "first" });

        const holder = hold(context, "reindex");

        await holder.entered;

        await expect(lock.run(context, "reindex", async () => "second")).resolves.toStrictEqual({ ran: false });

        holder.release();

        await expect(holder.result).resolves.toStrictEqual({ ran: true, value: "reindex" });
        await expect(context.leases()).resolves.toHaveLength(0);
    });

    it("answers a busy key without attempting an insert", async () => {
        expect.assertions(2);

        const context = createActionContext();
        const holder = hold(context, "reindex");

        await holder.entered;

        // A rejected insert is counted as a database error by the telemetry
        // wrapper, so an ordinary busy answer must not come from one.
        const insert = vi.fn<LockContext["db"]["insert"]>(async (table, document) => context.db.insert(table, document));
        const watched: LockContext = {
            db: {
                delete: async (table, id) => context.db.delete(table, id),
                insert,
                patchIf: async (table, id, args) => context.db.patchIf(table, id, args),
                query: (table) => context.db.query(table),
            },
        };

        await expect(lock.run(watched, "reindex", async () => "second")).resolves.toStrictEqual({ ran: false });
        expect(insert).not.toHaveBeenCalled();

        holder.release();
        await holder.result;
    });

    it("does not start work when its lease expired while the insert was in flight", async () => {
        expect.assertions(3);

        const context = createActionContext();
        // The write lands, but only after the lease's TTL has passed: another
        // caller may already own the key.
        const stalled: LockContext = {
            db: {
                delete: async (table, id) => context.db.delete(table, id),
                insert: async (table, document) => {
                    const id = await context.db.insert(table, document);

                    vi.setSystemTime(Date.now() + 2000);

                    return id;
                },
                patchIf: async (table, id, args) => context.db.patchIf(table, id, args),
                query: (table) => context.db.query(table),
            },
        };
        const work = vi.fn<() => Promise<string>>(async () => "late");

        await expect(lock.run(stalled, "reindex", work, { ttlMs: 1000 })).resolves.toStrictEqual({ ran: false });
        expect(work).not.toHaveBeenCalled();
        await expect(context.leases()).resolves.toHaveLength(0);
    });

    it("answers ran: false when dropping its own expired lease fails", async () => {
        expect.assertions(2);

        const context = createActionContext();
        const stalled: LockContext = {
            db: {
                delete: async () => {
                    throw new Error("storage unavailable");
                },
                insert: async (table, document) => {
                    const id = await context.db.insert(table, document);

                    vi.setSystemTime(Date.now() + 2000);

                    return id;
                },
                patchIf: async (table, id, args) => context.db.patchIf(table, id, args),
                query: (table) => context.db.query(table),
            },
        };
        const work = vi.fn<() => Promise<string>>(async () => "late");

        await expect(lock.run(stalled, "reindex", work, { ttlMs: 1000 })).resolves.toStrictEqual({ ran: false });
        expect(work).not.toHaveBeenCalled();
    });

    it("reaps expired leases of other keys on release, and leaves live ones", async () => {
        expect.assertions(1);

        const context = createActionContext();
        const live = hold(context, "live");

        await live.entered;
        // Crashed holders of one-off keys nobody will take again.
        await context.db.insert(LOCK_TABLE, { expiresAt: Date.now() - 1, key: "import:ada" });
        await context.db.insert(LOCK_TABLE, { expiresAt: Date.now() - 1, key: "import:bob" });

        await lock.run(context, "reindex", async () => "done");

        await expect(context.leases()).resolves.toMatchObject([{ key: "live" }]);

        live.release();
        await live.result;
    });

    it("waits for every reap delete before returning, even when one fails", async () => {
        expect.assertions(2);

        const context = createActionContext();
        const failing = await context.db.insert(LOCK_TABLE, { expiresAt: Date.now() - 2, key: "import:ada" });

        const slow = await context.db.insert(LOCK_TABLE, { expiresAt: Date.now() - 1, key: "import:bob" });
        const gate = deferred();
        let slowDeleteDone = false;
        const flaky: LockContext = {
            db: {
                ...context.db,
                delete: async (table, id) => {
                    if (id === failing) {
                        // The sibling delete finishes only on a later macrotask, so a
                        // reap that stops at the first rejection returns before it.
                        setTimeout(gate.resolve, 0);

                        throw new Error("storage unavailable");
                    }

                    if (id === slow) {
                        await gate.promise;
                    }

                    await context.db.delete(table, id);

                    if (id === slow) {
                        slowDeleteDone = true;
                    }
                },
                insert: async (table, value) => context.db.insert(table, value),
                patchIf: async (table, id, args) => context.db.patchIf(table, id, args),
                query: (table) => context.db.query(table),
            },
        };

        await expect(lock.run(flaky, "reindex", async () => "done")).resolves.toStrictEqual({ ran: true, value: "done" });
        expect(slowDeleteDone).toBe(true);
    });

    it("treats a holder whose expiry it cannot read as live", async () => {
        expect.assertions(2);

        const context = createActionContext();

        await context.db.insert(LOCK_TABLE, { expiresAt: Date.now() + 60_000, key: "reindex" });

        // A masking rule that redacts `expiresAt` for this caller.
        const masked: LockContext = {
            db: {
                ...context.db,
                delete: async (table, id) => context.db.delete(table, id),
                insert: async (table, value) => context.db.insert(table, value),
                query: (table) => {
                    const mask = (query: ReturnType<LockContext["db"]["query"]>): ReturnType<LockContext["db"]["query"]> => {
                        return {
                            ...query,
                            first: async () => {
                                const row = await query.first();

                                return row === null ? row : { ...row, expiresAt: null };
                            },
                            withIndex: (name, range) => mask(query.withIndex(name, range)),
                        };
                    };

                    return mask(context.db.query(table));
                },
            },
        };
        const work = vi.fn<() => Promise<string>>(async () => "done");

        await expect(lock.run(masked, "reindex", work)).resolves.toStrictEqual({ ran: false });
        expect(work).not.toHaveBeenCalled();
    });

    it("refuses an empty key and a TTL that would expire on arrival", async () => {
        expect.assertions(3);

        const context = createActionContext();
        const work = async () => 1;

        await expect(lock.run(context, "", work)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(lock.run(context, "reindex", work, { ttlMs: 0 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(lock.run(context, "reindex", work, { ttlMs: Number.NaN })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
});

describe("lease.extend", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    /** Start a `run` whose `work` parks until released, exposing the lease it holds. */
    const holdLease = (context: LockContext, key: string, ttlMs: number) => {
        const entered = deferred<LockLease>();
        const release = deferred();
        const result = lock.run(
            context,
            key,
            async (lease) => {
                entered.resolve(lease);
                await release.promise;

                return key;
            },
            { ttlMs },
        );

        return { entered: entered.promise, release: release.resolve, result };
    };

    it("pushes the expiry forward so the key stays held past the original TTL", async () => {
        expect.assertions(6);

        const context = createActionContext();
        const holder = holdLease(context, "reindex", 1000);
        const lease = await holder.entered;

        vi.setSystemTime(1_000_000 + 900);

        await expect(lease.extend(5000)).resolves.toBe(true);
        await expect(context.leases()).resolves.toMatchObject([{ expiresAt: 1_000_000 + 900 + 5000, key: "reindex" }]);

        // Past the original TTL, but inside the extended one.
        vi.setSystemTime(1_000_000 + 3000);

        await expect(lock.run(context, "reindex", async () => "second")).resolves.toStrictEqual({ ran: false });
        // With no argument, an extend uses the run's own TTL, not the last override.
        await expect(lease.extend()).resolves.toBe(true);
        await expect(context.leases()).resolves.toMatchObject([{ expiresAt: 1_000_000 + 3000 + 1000 }]);

        holder.release();

        await expect(holder.result).resolves.toStrictEqual({ ran: true, value: "reindex" });
    });

    it("never overwrites an expiry it did not write on its own row", async () => {
        expect.assertions(2);

        const context = createActionContext();
        const holder = holdLease(context, "reindex", 60_000);
        const lease = await holder.entered;
        const [own] = (await context.leases()) as [{ _id: string; expiresAt: number }];

        // Another writer moved this row's expiry while the holder still thinks its own value is there.
        await context.db.patchIf(LOCK_TABLE, own._id as never, { patch: { expiresAt: own.expiresAt + 5000 }, where: {} });

        await expect(lease.extend(60_000)).resolves.toBe(false);
        await expect(context.leases()).resolves.toMatchObject([{ _id: own._id, expiresAt: own.expiresAt + 5000 }]);

        holder.release();
        await holder.result;
    });

    it("stays lost once it has answered false, even if the clock moves back before its expiry", async () => {
        expect.assertions(2);

        const context = createActionContext();
        const holder = holdLease(context, "reindex", 1000);
        const lease = await holder.entered;

        vi.setSystemTime(1_000_000 + 1001);

        await expect(lease.extend(60_000)).resolves.toBe(false);

        // The row still carries the expiry this holder wrote, so only the lost state refuses.
        vi.setSystemTime(1_000_000 + 500);

        await expect(lease.extend(60_000)).resolves.toBe(false);

        holder.release();
        await holder.result;
    });

    it("never revives a lease whose short renewal landed after its own new expiry", async () => {
        expect.assertions(2);

        const context = createActionContext();
        // The write lands after the shorter expiry it asked for, while the one it replaced is
        // still ahead: the row already looks expired, and must stay that way.
        const late: LockContext = {
            db: {
                ...context.db,
                delete: async (table, id) => context.db.delete(table, id),
                insert: async (table, document) => context.db.insert(table, document),
                patchIf: async (table, id, args) => {
                    vi.setSystemTime(1_000_000 + 300);

                    return context.db.patchIf(table, id, args);
                },
                query: (table) => context.db.query(table),
            },
        };
        const holder = holdLease(late, "reindex", 60_000);
        const lease = await holder.entered;

        await expect(lease.extend(100)).resolves.toBe(false);
        await expect(context.leases()).resolves.toMatchObject([{ expiresAt: 1_000_000 + 100 }]);

        holder.release();
        await holder.result;
    });

    it("answers false after losing the lease, and leaves the new holder's row untouched", async () => {
        expect.assertions(5);

        const context = createActionContext();
        const stale = holdLease(context, "reindex", 1000);
        const staleLease = await stale.entered;

        vi.setSystemTime(1_000_000 + 1001);

        const successor = holdLease(context, "reindex", 1000);

        await successor.entered;

        const successorRow = await context.leases();

        await expect(staleLease.extend(60_000)).resolves.toBe(false);
        // The successor's lease keeps its own id and expiry, so it still expires on time.
        await expect(context.leases()).resolves.toStrictEqual(successorRow);
        // Still false once lost, even before any other caller writes.
        await expect(staleLease.extend(60_000)).resolves.toBe(false);

        stale.release();
        successor.release();

        await expect(stale.result).resolves.toStrictEqual({ ran: true, value: "reindex" });
        await expect(successor.result).resolves.toStrictEqual({ ran: true, value: "reindex" });
    });

    it("never extends a lease that replaced its own row before its expiry", async () => {
        expect.assertions(3);

        const context = createActionContext();
        const holder = holdLease(context, "reindex", 60_000);
        const lease = await holder.entered;
        // Its row was replaced while this holder still thinks it is live: a takeover by a caller
        // whose clock runs ahead. Only the row id tells the two leases apart.
        const [own] = (await context.leases()) as [{ _id: string; expiresAt: number }];

        await context.db.delete(LOCK_TABLE, own._id as never);

        // The same expiry as its own row, so only the id can keep the extend off the successor.
        const successorId = await context.db.insert(LOCK_TABLE, { expiresAt: own.expiresAt, key: "reindex" });

        await expect(lease.extend(60_000)).resolves.toBe(false);
        await expect(context.leases()).resolves.toMatchObject([{ _id: successorId, expiresAt: own.expiresAt }]);

        holder.release();

        await expect(holder.result).resolves.toStrictEqual({ ran: true, value: "reindex" });
    });

    it("does not revive its own lease once it has expired, even before anyone takes it over", async () => {
        expect.assertions(2);

        const context = createActionContext();
        const holder = holdLease(context, "reindex", 1000);
        const lease = await holder.entered;

        // Another caller may be deleting this expired row right now to take over.
        vi.setSystemTime(1_000_000 + 1000);

        await expect(lease.extend(60_000)).resolves.toBe(false);
        await expect(context.leases()).resolves.toMatchObject([{ expiresAt: 1_000_000 + 1000 }]);

        holder.release();
        await holder.result;
    });

    it("answers true to concurrent extends from the same holder", async () => {
        expect.assertions(1);

        const context = createActionContext();
        const holder = holdLease(context, "reindex", 1000);
        const lease = await holder.entered;

        await expect(Promise.all([lease.extend(2000), lease.extend(3000)])).resolves.toStrictEqual([true, true]);

        holder.release();
        await holder.result;
    });

    it("answers false when its write lands after the old expiry", async () => {
        expect.assertions(2);

        const context = createActionContext();
        // The write lands after the expiry it replaces: a takeover may have read the row as
        // expired in between and be deleting it, renewed or not.
        const late: LockContext = {
            db: {
                ...context.db,
                delete: async (table, id) => context.db.delete(table, id),
                insert: async (table, document) => context.db.insert(table, document),
                patchIf: async (table, id, args) => {
                    vi.setSystemTime(1_000_000 + 1000);

                    return context.db.patchIf(table, id, args);
                },
                query: (table) => context.db.query(table),
            },
        };
        const holder = holdLease(late, "reindex", 1000);
        const lease = await holder.entered;

        vi.setSystemTime(1_000_000 + 900);

        await expect(lease.extend(5000)).resolves.toBe(false);
        // The renewal it reported as failed is undone, so the next caller is not locked out.
        await expect(context.leases()).resolves.toMatchObject([{ expiresAt: 1_000_000 + 1000 }]);

        holder.release();
        await holder.result;
    });

    it("answers false to an extend whose write was still in flight when work settled", async () => {
        expect.assertions(1);

        const context = createActionContext();
        const response = deferred();
        const workDone = deferred();
        // The write commits at once, but its answer arrives only after work has returned.
        const slow: LockContext = {
            db: {
                ...context.db,
                delete: async (table, id) => context.db.delete(table, id),
                insert: async (table, document) => context.db.insert(table, document),
                patchIf: async (table, id, args) => {
                    const result = await context.db.patchIf(table, id, args);

                    await response.promise;

                    return result;
                },
                query: (table) => context.db.query(table),
            },
        };
        let pending: Promise<boolean> | undefined;
        const result = lock.run(slow, "reindex", async (lease) => {
            pending = lease.extend();
            workDone.resolve();

            return "done";
        });

        await workDone.promise;
        response.resolve();

        await expect(pending).resolves.toBe(false);

        await result;
    });

    it("frees the key when an extend was in flight as work settled", async () => {
        expect.assertions(3);

        const context = createActionContext();
        const gate = deferred();
        const workDone = deferred();
        let inFlight: Promise<unknown> | undefined;
        // Models the engine's guarded delete: a patch that commits between the delete's
        // snapshot and its write makes the delete fail with CONFLICT.
        const racing: LockContext = {
            db: {
                ...context.db,
                delete: async (table, id) => {
                    if (inFlight !== undefined) {
                        gate.resolve();
                        await inFlight;

                        throw new LunoraError("CONFLICT", "row changed");
                    }

                    await context.db.delete(table, id);
                },
                insert: async (table, document) => context.db.insert(table, document),
                patchIf: async (table, id, args) => {
                    inFlight = gate.promise.then(async () => context.db.patchIf(table, id, args));

                    try {
                        return (await inFlight) as { applied: boolean };
                    } finally {
                        inFlight = undefined;
                    }
                },
                query: (table) => context.db.query(table),
            },
        };
        let extended: Promise<boolean> | undefined;
        const run = lock.run(racing, "reindex", async (lease) => {
            extended = lease.extend();
            workDone.resolve();

            return "done";
        });

        await workDone.promise;
        gate.resolve();

        await expect(run).resolves.toStrictEqual({ ran: true, value: "done" });
        await expect(extended).resolves.toBe(false);
        await expect(lock.run(context, "reindex", async () => "next")).resolves.toStrictEqual({ ran: true, value: "next" });
    });

    it("answers false once work has settled, and refuses a TTL that would expire on arrival", async () => {
        expect.assertions(3);

        const context = createActionContext();
        let kept: LockLease | undefined;

        await lock.run(context, "reindex", async (lease) => {
            await expect(lease.extend(0)).rejects.toMatchObject({ code: "BAD_REQUEST" });

            kept = lease;
        });

        await expect(kept?.extend(1000)).resolves.toBe(false);
        await expect(context.leases()).resolves.toHaveLength(0);
    });
});

describe("defineLock — advisor marker", () => {
    it("marks lock_leases as component-internal and leaves app and public-API extension tables unmarked", () => {
        expect.assertions(3);

        const appExtension = defineSchemaExtension("app", { tables: { rows: defineTable({ body: v.string() }).public() } });
        const schema = defineSchema({ notes: defineTable({ body: v.string() }) })
            .extend(lock.extension)
            .extend(appExtension);

        expect(schema.tables[LOCK_TABLE]?.isComponentInternal).toBe(true);
        expect(schema.tables["notes"]?.isComponentInternal).toBeUndefined();
        expect(schema.tables["app_rows"]?.isComponentInternal).toBeUndefined();
    });
});
