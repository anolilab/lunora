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
    query: (table: string) => LockQuery;
}

/** The slice of a function context the lock needs — just its writer. */
interface LockContext {
    db: LockDatabase;
}

/** Options for one {@link LockComponent.run}. */
interface LockRunOptions {
    /**
     * How long (ms) the lease holds before another caller may take it over.
     * Bounds how long a crashed holder blocks the key, and must exceed the
     * longest `work` you expect: past it a second caller can run alongside.
     * Defaults to one minute.
     */
    ttlMs?: number;
}

/** What {@link LockComponent.run} resolves: `work`'s value when it ran, `{ ran: false }` when another caller held the key. */
type LockRunResult<T> = { ran: false } | { ran: true; value: T };

type LockComponent = ComponentWithExtension<{ [LOCK_BARE_TABLE]: ReturnType<typeof defineTable> }, typeof LOCK_KEY> & {
    /**
     * Run `work` while holding `key`, or resolve `{ ran: false }` at once when
     * another caller holds it. The lease is released when `work` settles, and
     * `work`'s rejection propagates after the release.
     */
    run: <T>(context: LockContext, key: string, work: () => Promise<T>, options?: LockRunOptions) => Promise<LockRunResult<T>>;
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
            // ships here — the rows are lock keys and expiry times. The internal
            // extension marks the table so the advisor does not count it as the app's RLS gap.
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
 * Take `key`, returning the lease row's id, or `undefined` when a live lease
 * holds it.
 *
 * The row id is the owner token. Release and takeover both delete BY ID, never
 * by key, so a holder that outlived its TTL deletes only its own (already
 * replaced) row and cannot free the lease its successor now holds.
 */
const acquire = async (context: LockContext, key: string, ttlMs: number): Promise<LeaseId | undefined> => {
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

    return lease.id;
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
    const run = async <T>(context: LockContext, key: string, work: () => Promise<T>, options: LockRunOptions = {}): Promise<LockRunResult<T>> => {
        if (typeof key !== "string" || key.length === 0) {
            throw new LunoraError("BAD_REQUEST", "lock.run: key must be a non-empty string");
        }

        const ttlMs = options.ttlMs ?? DEFAULT_LOCK_TTL_MS;

        // A NaN or non-positive TTL would write a lease that is expired on arrival,
        // so the "lock" would admit every caller — refused rather than defaulted.
        if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
            throw new LunoraError("BAD_REQUEST", `lock.run: ttlMs must be a positive finite number, received ${String(ttlMs)}`);
        }

        const lease = await acquire(context, key, ttlMs);

        if (lease === undefined) {
            return { ran: false };
        }

        try {
            return { ran: true, value: await work() };
        } finally {
            // Best effort on both paths: `work`'s value or error is what the caller
            // needs, and its side effects already happened. A lease whose release
            // failed expires on its own after `ttlMs`.
            await context.db.delete(LOCK_TABLE, lease).catch(() => undefined);
            await reapExpired(context).catch(() => undefined);
        }
    };

    const component = defineComponent(LOCK_KEY, { extension: lockExtension });

    return { ...component, run };
};

export type { LockComponent, LockContext, LockDatabase, LockRunOptions, LockRunResult };
export { defineLock, DEFAULT_LOCK_TTL_MS as LOCK_DEFAULT_TTL_MS, LOCK_TABLE, lockExtension };
