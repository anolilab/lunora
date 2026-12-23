/**
 * Keeps a shard's vector indexes in step with its rows: records each write of a
 * vectorized table inside its transaction, syncs it after the commit, and retries
 * from the shard's alarm what failed or never ran.
 *
 * Every sync, live or retried, writes the row as it was read at a point where no
 * other write could interleave, and runs on the shard's after-commit chain in the
 * order of those reads. That is what keeps a late retry from overwriting a newer
 * value.
 */
import type { LogBuffer } from "@lunora/observability";
import type { CtxDbOptions, SqlExec, VectorSyncRecord, WriteHook } from "@lunora/shard-engine";
import {
    failVectorSync,
    forgetVectorSync,
    nextVectorSyncAt,
    readDueVectorSync,
    readVectorSync,
    readVectorSyncDocument,
    recordVectorSync,
    requeueVectorSync,
    startVectorSync,
} from "@lunora/shard-engine";

/** What the generated subclass supplies: the sync itself, and the tables that have a vector index. */
interface VectorSyncTarget {
    onWrite: WriteHook;
    tables: ReadonlySet<string>;
}

/**
 * How long a fresh record waits before the alarm takes it. The write's own sync is
 * normally done in well under a second; an earlier retry would embed the row twice.
 */
const VECTOR_SYNC_GRACE_MS = 60_000;

/** The wait after each sync that did not succeed. The one after the last wait parks the record: about eight hours in all. */
const VECTOR_SYNC_BACKOFF_MS: ReadonlyArray<number> = [30_000, 120_000, 600_000, 1_800_000, 3_600_000, 7_200_000, 14_400_000];

/**
 * Records one alarm tick takes. The tick holds the after-commit chain while it
 * syncs them, and a mutation that commits meanwhile waits behind it.
 */
const VECTOR_SYNC_BATCH = 16;

/**
 * How long to leave a chain that is stuck on work that never settles. Longer than an
 * idle instance is kept, because only its eviction clears the chain, and a wake
 * resets that clock. A drain that is merely slow wakes the shard itself when it ends.
 */
const VECTOR_SYNC_STALLED_MS = 600_000;

/** Rows of one batch synced at once. Each may call the embedder once per index. */
const VECTOR_SYNC_CONCURRENCY = 4;

interface VectorSyncHost {
    /** Queue work for after the open transaction's commit, or run it on the chain now; see `ShardDO.deferAfterCommit`. */
    deferAfterCommit: (work: () => Promise<void> | void) => Promise<void>;
    inTransaction: () => boolean;
    logs: () => LogBuffer;
    now: () => number;
    /** Strip credentials from an error message before it is stored or logged. */
    redact: (message: string) => string;
    /** An independent span on the shard's single-writer gate. */
    runInTransaction: (handler: () => Promise<void>) => Promise<void>;
    sql: () => SqlExec;
    /** The after-commit chain is stuck on work that does not settle, so anything queued now would only pile up. */
    stalled: () => boolean;
    target: () => VectorSyncTarget | undefined;
    /** Arm the shared poll alarm for `atMs`, keeping one that is due sooner. */
    wakeAt: (atMs: number) => Promise<void>;
}

/** What a record's row calls for, as read when its sync was queued. `unindexed`: the table has no vector index any more. */
type PlannedSync = ({ doc: Record<string, unknown>; kind: "upsert" } | { error: unknown; kind: "unreadable" } | { kind: "delete" } | { kind: "unindexed" }) & {
    record: VectorSyncRecord;
};

class VectorSyncRunner {
    private readonly host: VectorSyncHost;

    /** A drain is on the after-commit chain. It outlives the tick that started it when the chain is slow. */
    private draining = false;

    public constructor(host: VectorSyncHost) {
        this.host = host;
    }

    /** The writer options that keep `target`'s tables in sync; nothing when the app has no vectors configured. */
    public writerHooks(target: VectorSyncTarget | undefined): Pick<CtxDbOptions, "onRowStored" | "onWrite"> {
        if (target === undefined) {
            return {};
        }

        return {
            onRowStored: (table, id) => {
                if (target.tables.has(table)) {
                    this.record(table, id);
                }
            },
            onWrite: async (event) => {
                if (target.tables.has(event.table)) {
                    await this.syncWrite(target, event.table, event.id);
                }
            },
        };
    }

    /** The alarm tier: sync the records that are due, and report when the next one is. */
    public async poll(): Promise<number | undefined> {
        const dueAt = this.nextAt();

        if (dueAt === undefined || dueAt > this.host.now()) {
            return dueAt;
        }

        const target = this.host.target();

        if (target === undefined) {
            return undefined;
        }

        if (!this.draining && !this.host.stalled()) {
            await this.drain(target);
        }

        const next = this.nextAt();

        return next === undefined || !(this.draining || this.host.stalled()) ? next : Math.max(next, this.host.now() + VECTOR_SYNC_STALLED_MS);
    }

    /**
     * Wake the shard for records an earlier instance left behind. Called once per
     * instance. Without a configured index nothing can sync them, so they are kept, for
     * the deploy that brings it back, but wake nothing.
     */
    public armRetry(): void {
        const dueAt = this.nextAt();

        if (dueAt !== undefined && this.host.target() !== undefined) {
            this.wake(Math.max(dueAt, this.host.now()));
        }
    }

    /** Make records due now: every one, one table's, or one row's. Answers how many. */
    public requeue(target: { id?: string; table?: string }): number {
        return requeueVectorSync(this.host.sql(), this.host.now(), target);
    }

    private nextAt(): number | undefined {
        try {
            return nextVectorSyncAt(this.host.sql());
        } catch {
            // No table yet (a store that was never migrated) means no records.
            return undefined;
        }
    }

    private wake(atMs: number): void {
        this.host.wakeAt(atMs).catch(() => {
            /* the host could not arm; the next cold start looks again */
        });
    }

    /**
     * Runs in the same synchronous step as the row's write. Deliberately not caught:
     * a mutation whose record cannot be stored rolls back, because its row could go
     * stale unseen.
     */
    private record(table: string, id: string): void {
        const now = this.host.now();
        const dueAt = now + VECTOR_SYNC_GRACE_MS;

        recordVectorSync(this.host.sql(), { id, table, token: crypto.randomUUID() }, now, dueAt);

        // Armed only once the write has committed: an alarm set inside a transaction
        // that rolls back is gone, while the shard would still count on it.
        if (this.host.inTransaction()) {
            this.host
                .deferAfterCommit(() => {
                    this.wake(dueAt);
                })
                .catch(() => undefined);
        } else {
            this.wake(dueAt);
        }
    }

    /**
     * Queue the sync of a write that was just reported. The row is read here rather
     * than taken from the event: an `after` trigger that wrote the same row again
     * reports first, so the outer write's event carries the older document but its
     * sync runs last.
     */
    private async syncWrite(target: VectorSyncTarget, table: string, id: string): Promise<void> {
        const record = readVectorSync(this.host.sql(), table, id);

        if (record === undefined) {
            return;
        }

        const planned = this.plan(target, record);

        await this.host.deferAfterCommit(async () => this.sync(target, planned));
    }

    private plan(target: VectorSyncTarget, record: VectorSyncRecord): PlannedSync {
        // Checked first: a table that left the schema may have no storage to read.
        if (!target.tables.has(record.table)) {
            return { kind: "unindexed", record };
        }

        try {
            const stored = readVectorSyncDocument(this.host.sql(), record.table, record.id);

            return stored === undefined ? { kind: "delete", record } : { doc: stored, kind: "upsert", record };
        } catch (error) {
            return { error, kind: "unreadable", record };
        }
    }

    /** Count the retry and plan it, or park a record whose last retry never came back. */
    private startRetry(target: VectorSyncTarget, record: VectorSyncRecord): PlannedSync[] {
        if (record.attempts > VECTOR_SYNC_BACKOFF_MS.length) {
            this.fail(record, new Error("the last sync did not finish"));

            return [];
        }

        const wait = VECTOR_SYNC_BACKOFF_MS[record.attempts] ?? VECTOR_SYNC_BACKOFF_MS.at(-1) ?? 0;

        return [this.plan(target, startVectorSync(this.host.sql(), record, this.host.now() + wait))];
    }

    /**
     * Read the due records and their rows inside the single-writer gate and sync
     * them as one link of the after-commit chain. The wait for that link is bounded
     * by the shard; past it the link keeps running and `draining` stays set.
     */
    private async drain(target: VectorSyncTarget): Promise<void> {
        let awaited = true;

        try {
            await this.host.runInTransaction(async () => {
                const due = readDueVectorSync(this.host.sql(), this.host.now(), VECTOR_SYNC_BATCH);
                const batch = due.flatMap((record) => this.startRetry(target, record));

                if (batch.length === 0) {
                    return;
                }

                this.draining = true;

                await this.host.deferAfterCommit(async () => {
                    try {
                        await this.syncBatch(target, batch);
                    } finally {
                        this.draining = false;

                        // The tick gave up on this link and armed the long wait.
                        if (!awaited) {
                            this.armRetry();
                        }
                    }
                });
            });
        } catch (error) {
            // Rolled back, so the queued link was dropped and will not clear this itself.
            this.draining = false;

            throw error;
        } finally {
            awaited = false;
        }
    }

    private async syncBatch(target: VectorSyncTarget, batch: ReadonlyArray<PlannedSync>): Promise<void> {
        const queue = [...batch];
        const lane = async (): Promise<void> => {
            for (let planned = queue.shift(); planned !== undefined; planned = queue.shift()) {
                // eslint-disable-next-line no-await-in-loop -- one lane works its rows off one at a time; the lanes are the concurrency
                await this.sync(target, planned);
            }
        };

        await Promise.all(Array.from({ length: VECTOR_SYNC_CONCURRENCY }, lane));
    }

    /**
     * Sync one row and settle its record. Never throws: the write has committed, and
     * the record is what gets the index there.
     */
    private async sync(target: VectorSyncTarget, planned: PlannedSync): Promise<void> {
        const { record } = planned;
        const { id, table } = record;
        const sql = this.host.sql();

        try {
            // Settled while this waited on the chain, by a sync that ran before it.
            if (readVectorSync(sql, table, id) === undefined) {
                return;
            }

            if (planned.kind === "unreadable") {
                throw planned.error;
            }

            if (planned.kind === "upsert") {
                await target.onWrite({ doc: planned.doc, id, op: "update", table });
            } else if (planned.kind === "delete") {
                await target.onWrite({ id, op: "delete", table });
            }

            forgetVectorSync(sql, record);
        } catch (error) {
            this.fail(record, error);
        }
    }

    private fail(record: VectorSyncRecord, error: unknown): void {
        const reason = this.host.redact(error instanceof Error ? error.message : String(error));
        const now = this.host.now();
        const wait = VECTOR_SYNC_BACKOFF_MS[record.attempts - 1];
        const parked = wait === undefined;
        const at = parked ? now : now + wait;
        const row = `the vectors of "${record.table}" row ${record.id}`;
        const message = parked
            ? `${row} could not be synced and the retries ran out, so the index does not match the row: ${reason}. Re-sync it with retryVectorSync.`
            : `${row} could not be synced and will be retried: ${reason}`;

        this.host.logs().push({ functionPath: "vectors:sync", level: parked ? "error" : "warn", message, timestamp: now });

        // The ring above dies with the instance; this is what reaches the platform's own log.
        // eslint-disable-next-line no-console -- server-side diagnostic for a committed write whose index entry diverged
        console.error(`[@lunora/do] ${message}`);

        try {
            failVectorSync(this.host.sql(), record, { at, error: reason, parked });
        } catch (storageError) {
            // The record keeps its earlier due time, so the retry still happens.
            // eslint-disable-next-line no-console -- the only trace of a failure the store refused
            console.error("[@lunora/do] could not store a failed vector sync:", storageError);
        }

        if (!parked) {
            this.wake(at);
        }
    }
}

export type { VectorSyncTarget };
export { VECTOR_SYNC_BACKOFF_MS, VECTOR_SYNC_BATCH, VECTOR_SYNC_GRACE_MS, VECTOR_SYNC_STALLED_MS, VectorSyncRunner };
