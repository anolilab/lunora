/**
 * Mutual exclusion for actions — `lock.run(ctx, key, work)` runs `work` only when no
 * other caller holds `key`, and never waits for it.
 *
 * A mutation needs none of this: the shard already serializes mutations. The
 * gap is the work a mutation cannot do — an action that rebuilds an index,
 * imports a feed or calls a paid API, where two overlapping runs waste money or
 * corrupt something outside the database. The scheduler's cron leases only stop
 * a cron overlapping ITSELF, and a workpool's `maxConcurrency` queues the second
 * caller rather than telling it the work is already in hand.
 *
 * # Why a unique index and not a mutation
 *
 * The lease is one row in `lock_leases`, written through the action's own
 * `ctx.db`. An action's writes are not transactional, so a read-then-write
 * acquire could let two callers both see "free". Instead, acquiring IS the
 * insert: the UNIQUE index on `key` makes the storage engine pick exactly one
 * winner, on every target that has `ctx.db`, with no read in between. That is
 * also why no host contract or capability rating is involved — the lock is as
 * portable as the unique index it stands on.
 *
 * # Scope
 *
 * The table is shard-local, so the lock is per shard: two actions contend only
 * when they run on the same shard. With the default single shard that is the
 * whole app; a sharded app routes the guarded action to one shard on purpose.
 */

import { isLunoraError, LunoraError } from "@lunora/errors";
import type { Id } from "@lunora/values";
import { v } from "@lunora/values";

import type { ComponentWithExtension, SchemaExtension } from "./plugin";
import { defineComponent, defineInternalSchemaExtension } from "./plugin";
import { defineTable } from "./schema";

/**
 * Default lease lifetime: one minute. Long enough for an ordinary external
 * call, short enough that a crashed holder blocks the key only briefly. Work
 * that runs longer must pass its own `ttlMs`.
 */
const DEFAULT_LOCK_TTL_MS: number = 60 * 1000;

const LOCK_KEY = "lock";
const LOCK_BARE_TABLE = "leases";

/** The merged table name. The helpers read and write it directly so they always agree with the merged schema. */
const LOCK_TABLE: "lock_leases" = `${LOCK_KEY}_${LOCK_BARE_TABLE}`;

/** The index-range builder, in full: `withIndex`'s callback parameter is contravariant, so a narrower slice would reject the real `ctx.db`. */
interface LockIndexRange {
    eq: (field: string, value: unknown) => LockIndexRange;
    gt: (field: string, value: unknown) => LockIndexRange;
    gte: (field: string, value: unknown) => LockIndexRange;
    lt: (field: string, value: unknown) => LockIndexRange;
    lte: (field: string, value: unknown) => LockIndexRange;
}

/** The slice of a `ctx.db` table query the lock uses. */
interface LockQuery {
    first: () => Promise<Record<string, unknown> | null>;
    take: (limit: number) => Promise<Record<string, unknown>[]>;
    withIndex: (indexName: string, range?: (q: LockIndexRange) => LockIndexRange) => LockQuery;
}

/** The slice of the writer the lock needs. Pass the action's `ctx.db` directly. */
interface LockDatabase {
    delete: <T extends string>(table: T, id: Id<T>) => Promise<void>;
    insert: (table: string, document: Record<string, unknown>) => Promise<unknown>;
    patchIf: <T extends string>(table: T, id: Id<T>, args: { patch: Record<string, unknown>; where: Record<string, unknown> }) => Promise<{ applied: boolean }>;
    query: (table: string) => LockQuery;
}

/** The slice of a function context the lock needs — just its writer. */
interface LockContext {
    db: LockDatabase;
}

/** Options for one {@link LockComponent.run}. */
interface LockRunOptions {
    /**
     * How long (ms) the lease holds before another caller may take it over, and
     * the default for {@link LockLease.extend}. A crashed holder blocks the key
     * until its stored expiry: `ttlMs` from the start, or from its last extend
     * with that extend's own `ttlMs`, which may be shorter. Past it a second caller
     * can run alongside, so `work` that may run longer must call
     * {@link LockLease.extend} before each TTL runs out. Defaults to one minute.
     */
    ttlMs?: number;
}

/** The lease `work` holds, passed as its argument. */
interface LockLease {
    /**
     * Push this lease's expiry to `ttlMs` (default: the run's `ttlMs`) from now.
     * Resolves `true` while this run still holds the lease, and `false` once it
     * has lost it — expired, taken over, or released — after which `work` should
     * stop: another caller may already be running. A lost lease stays lost, and
     * an extend never writes to another holder's lease.
     */
    extend: (ttlMs?: number) => Promise<boolean>;
}

/** What {@link LockComponent.run} resolves: `work`'s value when it ran, `{ ran: false }` when another caller held the key. */
type LockRunResult<T> = { ran: false } | { ran: true; value: T };

type LockComponent = ComponentWithExtension<{ [LOCK_BARE_TABLE]: ReturnType<typeof defineTable> }, typeof LOCK_KEY> & {
    /**
     * Run `work` while holding `key`, or resolve `{ ran: false }` at once when
     * another caller holds it. `work` receives the {@link LockLease} to extend.
     * The lease is released when `work` settles, and `work`'s rejection
     * propagates after the release.
     */
    run: <T>(context: LockContext, key: string, work: (lease: LockLease) => Promise<T>, options?: LockRunOptions) => Promise<LockRunResult<T>>;
};

// Explicit type on this exported const (isolatedDeclarations can't infer it from
// the generic call), matching `actionCacheExtension`.
const lockExtension = defineInternalSchemaExtension(LOCK_KEY, {
    tables: {
        [LOCK_BARE_TABLE]: defineTable({
            expiresAt: v.number(),
            key: v.string(),
        })
            // UNIQUE is the lock: the insert that acquires a key fails for every
            // caller but one, decided by the storage engine rather than by a read.
            .index("byKey", ["key"], { unique: true })
            // Drives the reap of expired leases whose key is never taken again.
            .index("byExpiresAt", ["expiresAt"])
            // `run` writes through the caller's own `ctx.db`, which `.rls("required")`
            // guards: without the opt-out every `run` on such a schema fails before
            // `work`. Opting out exposes nothing to clients, who reach a table only
            // through the functions (and shapes) the app itself registers, and none
            // ships here — the rows are lock keys and expiry times.
            .public(),
    },
}) as unknown as SchemaExtension<{ [LOCK_BARE_TABLE]: ReturnType<typeof defineTable> }, typeof LOCK_KEY>;

type LeaseId = Id<typeof LOCK_TABLE>;

/** The guarded write's "row already changed or gone", which several lock paths expect under contention. */
const isConflict = (error: unknown): boolean => isLunoraError(error) && error.code === "CONFLICT";

/** Delete a lease row by id, treating "already gone" as done. */
const deleteLease = async (context: LockContext, id: LeaseId): Promise<void> => {
    try {
        await context.db.delete(LOCK_TABLE, id);
    } catch (error: unknown) {
        if (!isConflict(error)) {
            throw error;
        }
    }
};

/**
 * Leases each release inspects for reaping. Small for the same reason as the
 * action cache's: it rides every `run`, so it must stay O(1).
 */
const REAP_BATCH = 8;

/**
 * Delete up to {@link REAP_BATCH} expired leases of ANY key. A crashed holder's
 * row is otherwise replaced only when its key is taken again, so one-off keys
 * (`import:${userId}`) would stay forever. A live lease is never touched.
 */
const reapExpired = async (context: LockContext): Promise<void> => {
    const now = Date.now();
    // The range keeps live leases out of the read: every row read counts against the caller's budget.
    const expired = await context.db
        .query(LOCK_TABLE)
        .withIndex("byExpiresAt", (q) => q.lte("expiresAt", now))
        .take(REAP_BATCH);

    // allSettled, not all: `run` must not return while a sibling delete is still in flight.
    const results = await Promise.allSettled(expired.map(async (row) => deleteLease(context, row["_id"] as LeaseId)));
    const failure = results.find((result) => result.status === "rejected");

    if (failure) {
        throw failure.reason;
    }
};

/** Insert a lease, or `undefined` when the unique index says another row holds `key`. */
const insertLease = async (context: LockContext, key: string, ttlMs: number): Promise<{ expiresAt: number; id: LeaseId } | undefined> => {
    const expiresAt = Date.now() + ttlMs;

    try {
        return { expiresAt, id: (await context.db.insert(LOCK_TABLE, { expiresAt, key })) as LeaseId };
    } catch (error: unknown) {
        if (isConflict(error)) {
            return undefined;
        }

        throw error;
    }
};

/**
 * Take `key`, returning the lease row's id and expiry, or `undefined` when a
 * live lease holds it.
 *
 * The row id is the owner token. Release, takeover and extend all address the row
 * BY ID, never by key, so a holder that outlived its TTL touches only its own
 * (already replaced) row and cannot free or extend the lease its successor holds.
 */
const acquire = async (context: LockContext, key: string, ttlMs: number): Promise<{ expiresAt: number; id: LeaseId } | undefined> => {
    // Read before inserting so the common busy answer is not a failed write: the
    // database telemetry counts every rejected insert as an error. The read decides
    // nothing on its own; the unique index on the insert below still does.
    const holder = await context.db
        .query(LOCK_TABLE)
        .withIndex("byKey", (q) => q.eq("key", key))
        .first();

    const holderExpiresAt = holder?.["expiresAt"];

    // An expiry this caller cannot read (a masking rule redacted it) counts as
    // live: treating it as expired would delete a running holder's lease.
    if (holder && (typeof holderExpiresAt !== "number" || holderExpiresAt > Date.now())) {
        return undefined;
    }

    // An expired holder crashed or overran its TTL. Several callers can get here
    // at once and each deletes that same stale row by id; every one but the first
    // finds it gone, and the unique index still lets exactly one insert through.
    if (holder) {
        await deleteLease(context, holder["_id"] as LeaseId);
    }

    const lease = await insertLease(context, key, ttlMs);

    if (lease === undefined) {
        return undefined;
    }

    // A write that stalled past `ttlMs` (or a slow insert trigger) leaves a lease
    // another caller may already have taken over, so this one must not start.
    if (lease.expiresAt <= Date.now()) {
        // Best effort: `work` never started, so the answer is `ran: false` whatever
        // this delete does, and a row it leaves behind has already expired.
        await deleteLease(context, lease.id).catch(() => undefined);

        return undefined;
    }

    return lease;
};

/** A NaN or non-positive TTL would write a lease that is expired on arrival, so it is refused rather than defaulted. */
const assertTtl = (operation: string, ttlMs: number): void => {
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
        throw new LunoraError("BAD_REQUEST", `${operation}: ttlMs must be a positive finite number, received ${String(ttlMs)}`);
    }
};

/**
 * The {@link LockLease} for one held lease. `settled` reports whether `work` has
 * settled, after which the lease is released and must not be revived. `idle`
 * resolves once no extend is in flight.
 */
const createLease = (
    context: LockContext,
    held: { expiresAt: number; id: LeaseId },
    defaultTtlMs: number,
    settled: () => boolean,
): { idle: () => Promise<unknown>; lease: LockLease } => {
    let { expiresAt } = held;
    let lost = false;
    // Extends run one at a time: two in flight would both compare against the same
    // expiry, and the one that lost that race would report the lease as lost.
    let queue: Promise<unknown> = Promise.resolve();

    const extendOnce = async (ttlMs: number): Promise<boolean> => {
        // Once the expiry has passed another caller may be deleting the row to take
        // over, so pushing it out now could revive a row that is about to vanish.
        if (lost || settled() || expiresAt <= Date.now()) {
            lost = true;

            return false;
        }

        const next = Date.now() + ttlMs;
        let applied: boolean;

        try {
            // By id, and only while the row still carries the expiry this holder
            // wrote: a takeover deletes the row, so a successor's lease is never matched.
            ({ applied } = await context.db.patchIf(LOCK_TABLE, held.id, { patch: { expiresAt: next }, where: { expiresAt } }));
        } catch (error: unknown) {
            if (!isConflict(error)) {
                throw error;
            }

            applied = false;
        }

        // Same rule as `acquire`: a write that landed after an expiry, its own new
        // one or the one it replaced, may have raced a takeover that read the row as
        // expired and is deleting it. A write answered after `work` settled belongs to
        // a lease that is being released.
        if (!applied || settled() || expiresAt <= Date.now() || next <= Date.now()) {
            lost = true;

            // A late write that did land left the row looking live until `next`, so the next
            // caller would skip while this holder stops. Put back the expiry it replaced, which has
            // passed, so the key frees now. A `next` that has passed already frees it, and after
            // `work` settled the release deletes the row.
            if (applied && !settled() && next > Date.now()) {
                await context.db.patchIf(LOCK_TABLE, held.id, { patch: { expiresAt }, where: { expiresAt: next } }).catch(() => undefined);
            }

            return false;
        }

        expiresAt = next;

        return true;
    };

    return {
        idle: async () => queue,
        lease: {
            extend: async (ttlMs = defaultTtlMs) => {
                assertTtl("lease.extend", ttlMs);

                const result = queue.then(async () => extendOnce(ttlMs));

                queue = result.catch(() => undefined);

                return result;
            },
        },
    };
};

/**
 * Build a lock {@link ComponentWithExtension}: the `lock_leases` schema extension and the
 * `run` helper. Merge `lock.extension` into the schema; there are no functions
 * to re-export, because every lease is deleted by the call that took it, and a
 * crashed holder's row is replaced by the next caller for that key or reaped
 * by a later release.
 * @returns the component bundling the extension and `run`.
 */
const defineLock = (): LockComponent => {
    const run = async <T>(
        context: LockContext,
        key: string,
        work: (lease: LockLease) => Promise<T>,
        options: LockRunOptions = {},
    ): Promise<LockRunResult<T>> => {
        if (typeof key !== "string" || key.length === 0) {
            throw new LunoraError("BAD_REQUEST", "lock.run: key must be a non-empty string");
        }

        const ttlMs = options.ttlMs ?? DEFAULT_LOCK_TTL_MS;

        assertTtl("lock.run", ttlMs);

        const held = await acquire(context, key, ttlMs);

        if (held === undefined) {
            return { ran: false };
        }

        let settled = false;
        const { idle, lease } = createLease(context, held, ttlMs, () => settled);

        try {
            return { ran: true, value: await work(lease) };
        } finally {
            settled = true;
            // An extend `work` did not await may still be writing the row. The delete
            // is guarded on the row it read, so that write would fail it with CONFLICT
            // and leave the key blocked until the renewed expiry.
            await idle();
            // Best effort on both paths: `work`'s value or error is what the caller
            // needs, and its side effects already happened. A lease whose release
            // failed expires on its own at its stored expiry.
            await context.db.delete(LOCK_TABLE, held.id).catch(() => undefined);
            await reapExpired(context).catch(() => undefined);
        }
    };

    const component = defineComponent(LOCK_KEY, { extension: lockExtension });

    return { ...component, run };
};

export type { LockComponent, LockContext, LockDatabase, LockLease, LockRunOptions, LockRunResult };
export { defineLock, DEFAULT_LOCK_TTL_MS as LOCK_DEFAULT_TTL_MS, LOCK_TABLE, lockExtension };
