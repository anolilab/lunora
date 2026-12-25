import { decodeWire, encodeWire } from "@lunora/wire";

import { randomId } from "../../../shared/uuid";
import isStaleVersion from "./persisted-version";
import { createRecordOpener, resolveEncryptionKey, sealText } from "./record-cipher";
import type { OfflineQueueOptions, PersistedMutation, PersistenceAdapter, PersistenceEncryption, PersistenceErrorContext, PersistenceOperation } from "./types";

interface QueuedMutation<T = unknown> {
    /**
     * Set on a write that was queued because its direct send failed in a way that
     * says nothing about its fate (see `LunoraClient.mutation`). Its caller is still
     * waiting and was never told it failed, so the replay counts its transient
     * failures and rejects it after a few, rather than retrying for ever.
     */
    readonly ambiguousSend?: boolean;
    readonly args: Record<string, unknown>;

    /**
     * CDC cursor this write was composed against (see
     * {@link PersistedMutation.baselineSeq}). Persisted and restored so a replay is
     * judged against what its author could see, not against what the client has
     * since caught up to.
     */
    readonly baselineSeq?: number;

    /**
     * The client id that queued this write (see {@link PersistedMutation.clientId}).
     * Persisted and restored, so a replay namespaces by the id that issued the
     * write rather than whatever the current session minted.
     */
    clientId?: string;
    readonly functionPath: string;

    /** Stable id used to remove the entry from durable storage once replayed; assigned by the queue when absent. */
    id?: string;

    /**
     * Issuing identity fingerprint carried through to durable storage (`null` =
     * signed out). Absent on hydrated legacy records, which replay ambiently.
     *
     * Mutable so {@link OfflineQueue.restampIdentity} can relabel a still-queued
     * write when the identity's LABEL changes but the credential does not (the
     * `setAuthToken(token, userId)` case where the subject resolves a tick after
     * the token). The value is re-persisted alongside, so the new label survives
     * a reload and a requeue.
     */
    identity?: string | null;

    /**
     * Position in the order this write was ISSUED, taken from {@link OfflineQueue.nextIssueSeq} before the
     * first send. A write whose direct send failed ambiguously is queued only once that send gives up,
     * behind writes issued (and queued) while it was in flight; this puts it back ahead of them. It is
     * persisted (see {@link PersistedMutation.issueSeq}) and restored, so a reload replays by issue order
     * rather than by the order the appends happened to land. Absent only on a record an older build wrote.
     */
    readonly issueSeq?: number;

    /**
     * `true` when a live caller is still awaiting this write's `mutation()`
     * Promise; `false`/absent for a write restored from durable storage after a
     * reload (its original awaiter is gone). Carried so terminal-verdict
     * observers can distinguish "the caller already saw this" from "nothing else
     * will report this". Maps to the public `MutationSettledEvent.hadAwaiter`.
     */
    liveAwaiter?: boolean;

    /**
     * Invoked on a successful replay with the server's echoed commit CDC cursor,
     * so a live per-call optimistic layer drops gaplessly once a frame reaches it.
     * Absent on hydrated records (the optimistic write lived in a prior session).
     */
    readonly onCommit?: (commitCursor: number | undefined) => void;

    /**
     * Optional sync predicate evaluated just before replay. When it returns
     * `false` the write is dropped instead of replaying, handling the case
     * where the mutation's preconditions are no longer valid (e.g. the
     * document it referred to was deleted while offline). Absent or `true`
     * means "ok to replay".
     */
    readonly precondition?: () => boolean;
    /** Rejects if the mutation can no longer be replayed. */
    readonly reject: (error: unknown) => void;
    /** Resolves once the mutation has been replayed against the server. */
    readonly resolve: (value: T) => void;
    readonly shardKey?: string;
}

/**
 * Invoked when the queue itself discards an entry — on capacity overflow
 * (`OFFLINE_QUEUE_OVERFLOW`), when hydrate purges a record persisted under a
 * different `persistenceVersion` (`OFFLINE_VERSION_STALE`) or one it cannot
 * decrypt (`OFFLINE_DECRYPT_FAILED`; a sealed record's function path and args are
 * then empty, as they are unreadable) — so the client can
 * surface the dropped write on its terminal-verdict observer even when the entry
 * has no live awaiter (a hydrated record). The `error` carries the code, and
 * `droppedOnHydrate` is set for those two purges: the app cannot have a listener yet, so
 * the client holds them for its first one.
 *
 * The `sdks/*` ports deliberately do NOT mirror this shape — they return the
 * discarded entry from `enqueue`/`hydrate`/`drainConflict`/`clear` instead,
 * because they call the queue with a real lock held and settling a write needs
 * that same lock, which self-deadlocks a non-reentrant one. Keep the callback
 * here: this client is single-threaded, so the hazard does not exist, and an
 * observer the queue fires itself is what covers the case a return value's
 * consumer can quietly miss — a hydrated entry whose `reject` is a no-op.
 */
type EvictHandler = (entry: QueuedMutation, error: Error & { code?: string }, droppedOnHydrate?: boolean) => void;

/** Injected dependencies for {@link OfflineQueue} (kept off the user-facing {@link OfflineQueueOptions}). */
interface OfflineQueueDeps {
    /** Seals every persisted record; a record that cannot be opened on hydrate is dropped with `OFFLINE_DECRYPT_FAILED`. */
    encryption?: PersistenceEncryption;
    /** Invoked when the queue discards an entry itself: capacity overflow, or a stale-version purge on hydrate. See {@link EvictHandler}. */
    onEvict?: EvictHandler;
    /** Invoked when a write that was out for replay settles, which `onSizeChange` does not cover: the queue was already shorter. */
    onReplayingChange?: () => void;

    /** Invoked with the new depth after any size change (drives the client's pending-sync count). */
    onSizeChange?: (size: number) => void;
    /** Durable store; when present, writes are mirrored and restored across reloads. */
    persistence?: PersistenceAdapter;
    /** App/schema version stamped on persisted writes; mismatched records are purged on hydrate. */
    version?: string;
}

/**
 * A process-unique id, used both per-mutation and as the fallback `clientId`. It
 * MUST be globally unique: the server scopes a custom mutator's replay watermark
 * by `(verifiedIdentity, clientId)`, and an anonymous push has no verified
 * identity — so two anonymous clients that collide on `clientId` would share one
 * watermark namespace, letting one stall/suppress the other's ordered mutations.
 *
 * The generator lives in `shared/uuid.ts` (a bundler-inlined, zero-dep helper)
 * so this file and `@lunora/replica`'s diff-id minting share ONE guarded
 * implementation instead of drifting copies. `randomId` prefers
 * `crypto.randomUUID`; its fallback mixes crypto-quality (or `Math.random`)
 * entropy with a timestamp + counter so it can't collide across two clients
 * started in the same millisecond. Re-exported under the historical `nextId`
 * name for existing importers.
 */
const nextId: () => string = randomId;

/**
 * Report a swallowed persistence rejection: hand it to the caller's handler if
 * one is configured, else `console.warn` so it is never fully silent.
 *
 * The handler is app-supplied, so it can throw — and every call site here is
 * either a `.catch()` on a floating promise (where a rethrow becomes an
 * unhandled rejection) or a compensating cleanup path whose remaining steps
 * would be skipped (see {@link OfflineQueue.rewriteStamp}, where skipping them
 * loses the mutation outright). A reporting call must therefore never be able
 * to change control flow: a throwing handler is contained here and falls back
 * to the same `console.warn` as no handler at all, so the failure it was meant
 * to report is still visible.
 */
const reportPersistenceError = (
    handler: ((context: PersistenceErrorContext) => void) | undefined,
    operation: PersistenceOperation,
    error: unknown,
    mutationId?: string,
): void => {
    if (handler) {
        try {
            handler({ error, mutationId, operation });

            return;
        } catch {
            /* fall through to the console warning below */
        }
    }

    // eslint-disable-next-line no-console -- last-resort visibility for a swallowed durable-write failure
    console.warn(`[lunora] offline-queue persistence ${operation} failed`, error);
};

/**
 * The form a record is stored in under a key provider: a stub that keeps the id and the version stamp
 * readable and everything else inside the ciphertext. Rejects, so the caller treats it like a failed
 * append, when the key cannot be had: a configured key never falls back to plaintext.
 */
const sealMutation = async (record: PersistedMutation, encryption: PersistenceEncryption): Promise<PersistedMutation> => {
    const { args, id, version, ...rest } = record;
    const key = await resolveEncryptionKey(encryption);
    // `args` is encoded as a tree of its own, at the depth the call wire encodes it at: nested under the
    // record it would sit one level deeper, and a write the wire accepts could not be stored.
    const sensitive = JSON.stringify({ ...(encodeWire(rest) as object), args: encodeWire(args) });

    return {
        args: {},
        functionPath: "",
        id,
        sealed: await sealText(key, sensitive, "mutation", id, version),
        ...(version === undefined ? {} : { version }),
    };
};

/**
 * Bounded FIFO queue. Mutations issued while the client is offline are
 * enqueued and replayed in the order they were submitted once the WS
 * reconnects and identifies. If the queue exceeds `maxItems` the oldest
 * entry is rejected with `OFFLINE_QUEUE_OVERFLOW`.
 *
 * When a {@link PersistenceAdapter} is supplied, enqueued mutations are mirrored
 * to durable storage so they survive a reload — {@link OfflineQueue.hydrate} restores them on
 * the next startup and the client replays them on reconnect. Durable removal is
 * the caller's responsibility *after* a successful replay (see `LunoraClient`);
 * the queue only persists on enqueue and un-persists on overflow.
 */
class OfflineQueue {
    /** Opt-in to queueing mutations before the targeted shard's first connect. */
    public readonly queueBeforeFirstConnect: boolean;

    private readonly maxItems: number;

    private readonly onPersistenceError: ((context: PersistenceErrorContext) => void) | undefined;

    private readonly persistence: PersistenceAdapter | undefined;

    private readonly encryption: PersistenceEncryption | undefined;

    private readonly onEvict: EvictHandler | undefined;

    private readonly onSizeChange: ((size: number) => void) | undefined;

    private readonly onReplayingChange: (() => void) | undefined;

    /** App/schema version stamped on persisted writes; mismatched records are purged on hydrate. */
    private readonly version: string | undefined;

    private readonly items: QueuedMutation[] = [];

    /**
     * Writes a flush has {@link OfflineQueue.drain}ed and neither requeued nor discarded yet, by id, which are on the wire or about
     * to be. The objects are kept so a restamp can reach them: a replay that fails transiently requeues these same objects.
     */
    private readonly replayingIds = new Map<string, QueuedMutation>();

    /** Appends still in flight, by write id, each resolving to whether the record landed. Anything that touches a record durably waits on its append first. */
    private readonly appending = new Map<string, Promise<boolean>>();

    /**
     * Tail of the sealed writes. Sealing is async and its duration varies with the record's size and the key
     * provider, so unchained writes land in whatever order they finish, and hydrate replays the store in the
     * order it holds. Only used with a key provider; without one the append starts in the same tick as `enqueue`.
     */
    private sealTurn: Promise<unknown> = Promise.resolve();

    /**
     * Writes enqueued this session and not yet settled (see {@link OfflineQueue.discard}). Unlike `items`
     * this survives a replay temporarily draining the queue, so a failed append is tracked for as long as
     * the write is unsettled, and a retry derives its record from the entry as it is NOW.
     */
    private readonly unsettled = new Map<string, QueuedMutation>();

    /** Ids whose append was rejected (a quota error, a closed connection), kept to be tried again — see {@link OfflineQueue.flushUnpersisted}. */
    private readonly unpersisted = new Set<string>();

    private lastIssueSeq = 0;

    public constructor(options: OfflineQueueOptions = {}, deps: OfflineQueueDeps = {}) {
        this.maxItems = options.maxItems ?? 1000;
        this.queueBeforeFirstConnect = options.queueBeforeFirstConnect ?? false;
        this.onPersistenceError = options.onPersistenceError;
        this.persistence = deps.persistence;
        this.encryption = deps.encryption;
        this.onEvict = deps.onEvict;
        this.onSizeChange = deps.onSizeChange;
        this.onReplayingChange = deps.onReplayingChange;
        this.version = deps.version;
    }

    public get size(): number {
        return this.items.length;
    }

    /** Writes drained for replay and not yet settled or requeued: out of {@link OfflineQueue.size}, but still unsettled. */
    public get replaying(): number {
        return this.replayingIds.size;
    }

    /**
     * The next write's place in issue order. It is persisted, so it has to keep ordering across reloads
     * and tabs, which a per-session counter does not: a fresh session would restart at 1 and sort its
     * writes ahead of an earlier session's. The wall clock keeps sessions (and tabs, to clock accuracy)
     * apart, `+ 1` keeps two writes in one millisecond distinct, and {@link OfflineQueue.hydrate} lifts
     * the floor to the highest restored value, so a write issued after it resolves cannot sort behind
     * a restored one when the clock stepped backwards. A write issued before it resolves has no such
     * floor yet and is numbered by the clock alone.
     */
    public nextIssueSeq(): number {
        this.lastIssueSeq = Math.max(Date.now(), this.lastIssueSeq + 1);

        return this.lastIssueSeq;
    }

    public enqueue<T>(entry: QueuedMutation<T>): void {
        const item = entry as QueuedMutation;

        item.id ??= nextId();

        this.items.splice(this.slotOf(item), 0, item);
        this.unsettled.set(item.id, item);

        this.persist(this.recordOf(item, item.id));

        this.evictOverflow();

        this.notifySize();
    }

    /**
     * Remove a settled write's durable record — after its append, if that is
     * still in flight. A write that replays quickly can settle before its append
     * has landed; a `remove` that overtook it found nothing, and the record then
     * landed behind it and replayed in the next session.
     */
    public discard(id: string): void {
        this.unsettled.delete(id);
        this.unpersisted.delete(id);

        if (this.replayingIds.delete(id)) {
            this.onReplayingChange?.();
        }

        const { persistence } = this;

        if (!persistence) {
            return;
        }

        (this.appending.get(id) ?? Promise.resolve())
            .then(async () => persistence.remove(id))
            .catch((error: unknown) => {
                reportPersistenceError(this.onPersistenceError, "remove", error, id);
            });
    }

    /**
     * Try again to persist every write whose append was rejected. Called when the
     * page is being hidden: the last chance to get a still-queued write into
     * durable storage before a reload or a discard of the tab loses it.
     *
     * A write whose append is still in flight is skipped: `visibilitychange` and `pagehide` fire
     * back to back, and a second append for the same id would hit a unique-id constraint (or store
     * the record twice) and leave the write wrongly tracked as unpersisted.
     */
    public flushUnpersisted(): void {
        for (const id of this.unpersisted) {
            const item = this.unsettled.get(id);

            if (item && !this.appending.has(id)) {
                this.persist(this.recordOf(item, id));
            }
        }
    }

    /**
     * Restore mutations persisted in a prior session and re-queue them in issue
     * order. Restored entries already live in durable storage, so they are not
     * re-appended; they carry no-op `resolve`/`reject` (the original awaiter is
     * gone after a reload). No-op when no persistence adapter is configured.
     * Returns the distinct shard keys of the restored writes so the caller can
     * open their sockets to trigger a flush.
     *
     * `hydrate()` runs post-construction (the caller awaits an async durable-store
     * load), so a mutation issued while offline during that boot window is
     * enqueued into `items` *before* this method's `await` resolves. Restored
     * records are therefore `unshift`-ed ahead of whatever is already queued
     * rather than `push`-ed to the end: a prior-session write is always older
     * than anything from this session, so replaying a same-session boot-time
     * write before an older restored write on the same document would let
     * last-writer-wins silently clobber the newer data with the stale one.
     *
     * Restored records are ordered by their persisted `issueSeq`, not by the
     * store: a write whose append was rejected and retried later lands behind
     * writes issued after it. A record an older build wrote carries none; those
     * keep store order and go ahead of the numbered ones, as they predate them.
     */
    public async hydrate(): Promise<(string | undefined)[]> {
        if (!this.persistence) {
            return [];
        }

        let persisted: PersistedMutation[];

        try {
            persisted = await this.persistence.load();
        } catch (error) {
            reportPersistenceError(this.onPersistenceError, "load", error);
            throw error;
        }

        const restored: QueuedMutation[] = [];
        const dropped: { code: string; entry: QueuedMutation; message: string }[] = [];
        const droppedIds = new Set<string>();
        const drop = (mutation: PersistedMutation, code: string, message: string): void => {
            const { persistence } = this;

            // The async wrapper turns a synchronous throw from a custom adapter into a rejection,
            // so a failed purge cannot abort the pass before this write is reported.
            (async () => persistence?.remove(mutation.id))().catch((error: unknown) => {
                reportPersistenceError(this.onPersistenceError, "remove", error, mutation.id);
            });

            // A store holding the same id twice is one write, reported once.
            if (!droppedIds.has(mutation.id)) {
                droppedIds.add(mutation.id);
                dropped.push({
                    code,
                    entry: {
                        args: mutation.args,
                        clientId: mutation.clientId,
                        functionPath: mutation.functionPath,
                        id: mutation.id,
                        reject: () => undefined,
                        resolve: () => undefined,
                        shardKey: mutation.shardKey,
                    },
                    message,
                });
            }
        };

        const queuedBefore = this.items.map((item) => item.id);
        const unsealed = await this.unseal(persisted);
        // Ids this session already holds, read only now: a write enqueued while the key was resolving is
        // among them, and so is one a flush has since drained into `replayingIds`. A Set keeps the dedupe
        // O(n) over durable stores that legitimately exceed `maxItems`.
        const seen = new Set([...queuedBefore, ...this.items.map((item) => item.id), ...this.replayingIds.keys(), ...this.unsettled.keys()]);

        for (const { mutation, readable } of unsealed) {
            if (seen.has(mutation.id)) {
                continue;
            }

            // A sealed record that will not open (wrong or rotated key, tampering), a record written
            // before encryption was on, and a sealed record found with no key configured: none can be
            // trusted to replay, and a sealed stub has no function to replay at all.
            if (!readable) {
                drop(mutation, "OFFLINE_DECRYPT_FAILED", "offline write dropped: its stored record could not be decrypted");

                continue;
            }

            // Version gate: a write persisted by a different app/schema version is
            // dropped and purged rather than replayed against the current schema.
            if (isStaleVersion(this.version, mutation.version)) {
                drop(mutation, "OFFLINE_VERSION_STALE", "offline write dropped: it was persisted under a different persistenceVersion");

                continue;
            }

            // Added only on push — a version-gated record was never in
            // `restored`, so a later duplicate of it must not be deduped.
            seen.add(mutation.id);

            // A store is outside the type system: anything but a finite number would poison the sort and the clock.
            const issueSeq = Number.isFinite(mutation.issueSeq) ? mutation.issueSeq : undefined;

            restored.push({
                args: mutation.args,
                baselineSeq: mutation.baselineSeq,
                clientId: mutation.clientId,
                functionPath: mutation.functionPath,
                id: mutation.id,
                identity: mutation.identity,
                issueSeq,
                reject: () => undefined,
                resolve: () => undefined,
                shardKey: mutation.shardKey,
            });
            this.lastIssueSeq = Math.max(this.lastIssueSeq, issueSeq ?? 0);
        }

        // Stable, so records without a number keep their store order.
        restored.sort((left, right) => (left.issueSeq ?? -1) - (right.issueSeq ?? -1));
        this.items.unshift(...restored);

        // Reported after the survivors are queued, so an observer that throws cannot cost them.
        for (const { code, entry, message } of dropped) {
            const error = new Error(message);

            (error as Error & { code?: string }).code = code;
            this.onEvict?.(entry, error, true);
        }

        // A durable store holding more than `maxItems` records (e.g. `maxItems`
        // was lowered between sessions, or writes piled up while the app was
        // fully offline across restarts) must not bypass the cap — evict from
        // the front (the oldest restored entries) exactly as `enqueue` does, so
        // the in-memory queue never exceeds `maxItems` regardless of how it got
        // there (CLIENT-03).
        this.evictOverflow();

        this.notifySize();

        // Compute shard keys AFTER eviction, from whichever restored entries
        // actually survived: `evictOverflow` drops from the front of `items`
        // (the oldest restored entries first), so a shard key gathered before
        // eviction can point at a mutation that no longer exists — the caller
        // would then call `ensureSocket()` for a shard with nothing queued.
        const survivingItems = new Set(this.items);
        const shardKeys = new Set<string | undefined>();

        for (const mutation of restored) {
            if (survivingItems.has(mutation)) {
                shardKeys.add(mutation.shardKey);
            }
        }

        return [...shardKeys];
    }

    /**
     * Relabel every queued write stamped `from` to `to`, in memory AND in durable
     * storage.
     *
     * Used when the auth identity's LABEL changes while the credential does not —
     * `setAuthToken(token, userId)` where the user id resolves a tick after the
     * token was set. `setAuthToken` documents that this re-stamps in-flight
     * queued writes rather than dropping them, and that promise only held for the
     * caller's live in-memory stamp map, which is consumed and deleted on the
     * first flush attempt. Everything durable still carried the old token hash,
     * so a reload — or a transient-failure requeue after the token had since been
     * refreshed — fell back to it, failed the replay identity gate, and rejected
     * the SAME user's offline write with `OFFLINE_IDENTITY_CHANGED`.
     *
     * The durable rewrite goes through `PersistenceAdapter.replace`, the one
     * operation on the contract that is required to be atomic — see
     * {@link OfflineQueue.rewriteStamp}.
     */
    public restampIdentity(from: string | null, to: string | null): void {
        for (const item of [...this.items, ...this.replayingIds.values()]) {
            if (item.identity !== from) {
                continue;
            }

            item.identity = to;

            const { id } = item;

            if (!this.persistence || id === undefined) {
                continue;
            }

            // A retry of an append that fails later derives its record from `item`, so it carries this stamp too.
            this.rewriteStamp(id, this.recordOf(item, id)).catch((error: unknown) => {
                // `rewriteStamp` reports and contains every failure of the durable
                // write itself; what reaches here is a failure of the REPORTING (an
                // `onPersistenceError` handler that throws and a `console.warn` that
                // throws after it), plus whatever future edit adds a throw outside
                // that try. Either way it keeps the fire-and-forget call from
                // floating — and the operation named is still `replace`, the one
                // this method performs: an app that routes on `context.operation`
                // must not be told a write it never issued has failed.
                reportPersistenceError(this.onPersistenceError, "replace", error, id);
            });
        }
    }

    /**
     * Whether any queued mutation matches — the cheap "is there a write ahead of
     * me on this shard?" question, answered without draining. A write held at
     * flush time (an identity not yet re-confirmed) sits here with no barrier
     * published for a later `mutation()` to wait on, so this is what keeps a
     * live write from overtaking it.
     */
    public hasPending(predicate: (item: QueuedMutation) => boolean): boolean {
        return this.items.some((item) => predicate(item));
    }

    /**
     * Remove and return queued mutations. With no `predicate`, drains the whole
     * queue. With one, drains only matching entries (preserving FIFO order) and
     * leaves the rest queued — used to flush a single shard's writes when its
     * socket reconnects while other shards are still down.
     */
    public drain(predicate?: (item: QueuedMutation) => boolean): QueuedMutation[] {
        if (!predicate) {
            const drained = [...this.items];

            this.items.length = 0;
            this.markReplaying(drained);
            this.notifySize();

            return drained;
        }

        const drained: QueuedMutation[] = [];
        const kept: QueuedMutation[] = [];

        for (const item of this.items) {
            (predicate(item) ? drained : kept).push(item);
        }

        this.items.length = 0;
        this.items.push(...kept);
        this.markReplaying(drained);
        this.notifySize();

        return drained;
    }

    /**
     * Return previously-drained mutations to the queue in issue order, preserving
     * their FIFO order, without re-persisting them — they were never unpersisted,
     * so durable storage still holds them. Used when a flush aborts on a transient
     * transport failure: the unreplayed writes stay queued for the next reconnect.
     */
    public requeue(items: QueuedMutation[]): void {
        if (items.length === 0) {
            return;
        }

        for (const item of items) {
            if (item.id !== undefined) {
                this.replayingIds.delete(item.id);
            }
        }

        // Merged by issue number, as `enqueue` slots: a write queued while these were out for replay may be
        // older than some of them, and the next flush would otherwise send the later write first.
        // An unnumbered record (one an older build persisted) is older than any numbered write, so these keep the
        // front, as they always did; the numbered ones slot by issue number like a fresh enqueue.
        this.items.unshift(...items.filter((item) => item.issueSeq === undefined));

        for (const item of items) {
            if (item.issueSeq !== undefined) {
                this.items.splice(this.slotOf(item), 0, item);
            }
        }

        this.notifySize();
    }

    /**
     * Remove mutations whose precondition evaluates to `false` (stale/dirty
     * writes that should not replay) and reject each with an
     * `OFFLINE_PRECONDITION_FAILED` error. The valid (admitted) mutations stay
     * queued in FIFO order. Returns the drained stale entries.
     *
     * Called during reconnect before the flush cycle to weed out writes whose
     * assumptions no longer hold (e.g. a document was deleted by another client).
     */
    public drainConflict(): QueuedMutation[] {
        const conflicted: QueuedMutation[] = [];
        const kept: QueuedMutation[] = [];

        for (const item of this.items) {
            let holds = true;
            let cause: unknown;

            if (item.precondition !== undefined) {
                try {
                    holds = item.precondition();
                } catch (error: unknown) {
                    holds = false;
                    cause = error;
                }
            }

            if (holds) {
                kept.push(item);
            } else {
                const error = new Error("offline mutation skipped: precondition failed before replay", cause === undefined ? undefined : { cause });

                (error as Error & { code?: string }).code = "OFFLINE_PRECONDITION_FAILED";
                item.reject(error);
                conflicted.push(item);
            }
        }

        if (conflicted.length > 0) {
            this.items.length = 0;
            this.items.push(...kept);
            this.notifySize();
        }

        return conflicted;
    }

    public clear(): void {
        // Reject every pending mutation so awaiting callers don't hang
        // forever when the client is closed mid-flight. Durable storage is left
        // intact on purpose — closing a tab must not discard writes a future
        // session will restore via `hydrate`; use the adapter's `clear()` to
        // purge them (e.g. on logout).
        // A write a replay has drained is out of `items` but still unsettled: its caller is still waiting too.
        for (const item of new Set([...this.items, ...this.unsettled.values()])) {
            const error = new Error("CLIENT_CLOSED");
            const id = item.id ?? "";
            const reject = (persisted: boolean): void => {
                (error as Error & { code?: string }).code = "CLIENT_CLOSED";
                // The record outlives this client and replays in the next session: the
                // write is not lost, whatever the rejection suggests.
                (error as Error & { persisted?: boolean }).persisted = persisted;
                item.reject(error);
            };
            const landing = this.appending.get(id);

            if (this.replayingIds.has(id)) {
                // The in-flight replay can still settle the write and `discard` its record, and the server may commit it
                // meanwhile: its fate is the replay's (and the idempotent mutation id's), so promise nothing.
                reject(false);
            } else if (landing === undefined) {
                reject(this.persistence !== undefined && !this.unpersisted.has(id));
            } else {
                // An append in flight is in neither `unpersisted` nor storage yet, so the only honest
                // answer is what the append turns out to be; a failure after this point has nobody
                // left to retry it.
                landing
                    .catch(() => false)
                    .then(reject)
                    .catch(() => undefined);
            }
        }

        this.items.length = 0;
        this.replayingIds.clear();
        // Nobody is left to retry these appends, and their closures must not outlive the client.
        this.unsettled.clear();
        this.unpersisted.clear();
        this.notifySize();
    }

    /**
     * Behind everything issued before it, ahead of anything issued after it; a record without an
     * issue number (one an older build persisted) is older than any numbered write.
     */
    private slotOf(item: QueuedMutation): number {
        let index = this.items.length;

        while (item.issueSeq !== undefined && index > 0 && (this.items[index - 1]?.issueSeq ?? -1) > item.issueSeq) {
            index -= 1;
        }

        return index;
    }

    /** The durable form of a queued write. */
    private recordOf(item: QueuedMutation, id: string): PersistedMutation {
        return {
            args: item.args,
            ...(item.baselineSeq === undefined ? {} : { baselineSeq: item.baselineSeq }),
            clientId: item.clientId,
            functionPath: item.functionPath,
            id,
            identity: item.identity,
            ...(item.issueSeq === undefined ? {} : { issueSeq: item.issueSeq }),
            shardKey: item.shardKey,
            ...(this.version === undefined ? {} : { version: this.version }),
        };
    }

    /**
     * Open what {@link sealMutation} wrote, in the order the store returned it. `readable: false`
     * marks a record to drop: it does not open, it predates encryption, or it is sealed and no key is
     * configured. The key is asked for once per hydrate, and only when a sealed record needs it.
     */
    private async unseal(persisted: PersistedMutation[]): Promise<{ mutation: PersistedMutation; readable: boolean }[]> {
        const opener = this.encryption === undefined ? undefined : createRecordOpener(this.encryption);

        return Promise.all(
            persisted.map(async (mutation) => {
                const { sealed } = mutation;

                if (sealed === undefined && opener === undefined) {
                    return { mutation, readable: true };
                }

                if (opener === undefined) {
                    return { mutation, readable: false };
                }

                try {
                    // The mirror of `sealMutation`: `args` is decoded from depth 0, as the call wire decodes it.
                    const { args, ...rest } = JSON.parse(await opener(sealed, "mutation", mutation.id, mutation.version)) as Record<string, unknown>;
                    const sensitive = { ...(decodeWire(rest) as object), args: decodeWire(args) } as PersistedMutation;

                    return {
                        mutation: { ...sensitive, id: mutation.id, ...(mutation.version === undefined ? {} : { version: mutation.version }) },
                        readable: true,
                    };
                } catch {
                    return { mutation, readable: false };
                }
            }),
        );
    }

    /** Append `record`, remembering it as unpersisted if the append is rejected. */
    private persist(record: PersistedMutation): void {
        const { persistence } = this;

        if (!persistence) {
            return;
        }

        const landing = this.sealed(async (): Promise<boolean> => {
            try {
                await persistence.append(this.encryption ? await sealMutation(record, this.encryption) : record);
                this.unpersisted.delete(record.id);

                return true;
            } catch (error: unknown) {
                // Only an unsettled write is worth retrying; one settled meanwhile is gone for good. It stays
                // so while a replay holds it out of `items`.
                if (this.unsettled.has(record.id)) {
                    this.unpersisted.add(record.id);
                }

                reportPersistenceError(this.onPersistenceError, "append", error, record.id);

                return false;
            }
        });

        this.appending.set(record.id, landing);
        landing
            .finally(() => {
                if (this.appending.get(record.id) === landing) {
                    this.appending.delete(record.id);
                }
            })
            .catch(() => undefined);
    }

    /**
     * The durable half of {@link OfflineQueue.restampIdentity}: rewrite the
     * persisted record under the new identity stamp.
     *
     * This used to be `remove` then `append` (because `append` is an insert, not
     * an upsert) with a compensating re-append on failure, and no arrangement of
     * those two calls is safe. A process stop between a committed `remove` and
     * the `append` leaves the mutation in NO durable store while the in-memory
     * entry has already advanced, so a reload loses the write outright — and
     * compensation cannot cover a crash, only a rejection. The re-append also
     * moved the record to the tail, replaying it out of issue order.
     *
     * `PersistenceAdapter.replace` is the single atomic operation that removes
     * both: the swap lands whole or not at all, and the record keeps its place
     * in FIFO order. A rejection means nothing changed durably — the record
     * stands under its OLD stamp, which is the documented outcome (a replay
     * under a stale stamp is refused with `OFFLINE_IDENTITY_CHANGED`, visible
     * and recoverable, unlike a silent loss) — so there is nothing to
     * compensate, only to report.
     */
    private async rewriteStamp(id: string, record: PersistedMutation): Promise<void> {
        const store = this.persistence;

        if (!store) {
            return;
        }

        const { encryption } = this;
        // Taken before `sealed` yields: a retry of a failed append that starts while this waits queues behind
        // this rewrite on `sealTurn`, so reading it afterwards would wait on a write that waits on this one.
        const appended = this.appending.get(id);

        await this.sealed(async () => {
            try {
                // A `replace` of a record that has not landed is a no-op, which
                // would leave the old stamp behind when the append does land.
                await appended;
                await store.replace(encryption ? await sealMutation(record, encryption) : record);
            } catch (error: unknown) {
                reportPersistenceError(this.onPersistenceError, "replace", error, id);
            }
        });
    }

    /**
     * Run a durable write in the order it was issued. With a key provider it starts behind the sealed
     * writes already in flight and ahead of any later one, so a stamp never lands over a newer write;
     * without one there is no chain and `task` starts at once.
     *
     * `task` reports its own failures. Should one reject anyway, the caller sees it, and the next write still runs.
     */
    private sealed<T>(task: () => Promise<T>): Promise<T> {
        if (!this.encryption) {
            return task();
        }

        const turn = this.sealTurn;
        const run = (async (): Promise<T> => {
            await turn;

            return task();
        })();

        // Not `run` itself: a rejected tail would reject the `await turn` of every later write before its task started.
        this.sealTurn = run.catch(() => undefined);

        return run;
    }

    /**
     * Evict entries from the FRONT of `items` (the oldest — FIFO order) until
     * the queue is at or under `maxItems`, rejecting each with
     * `OFFLINE_QUEUE_OVERFLOW`, un-persisting it, and firing `onEvict`. Shared
     * by `enqueue` (a live write pushes past capacity) and `hydrate` (a durable
     * store restored more than `maxItems` records — CLIENT-03) so an overflow
     * always drops the same way regardless of which caller triggered it.
     */
    private evictOverflow(): void {
        while (this.items.length > this.maxItems) {
            const dropped = this.items.shift();

            if (dropped) {
                if (dropped.id) {
                    this.discard(dropped.id);
                }

                const error = new Error("offline queue overflow");

                (error as Error & { code?: string }).code = "OFFLINE_QUEUE_OVERFLOW";
                dropped.reject(error);
                // Also surface on the client's terminal-verdict observer: a
                // hydrated entry's `reject` is a no-op, so without this an
                // overflow eviction would silently drop a durable write.
                this.onEvict?.(dropped, error);
            }
        }
    }

    private markReplaying(drained: QueuedMutation[]): void {
        for (const item of drained) {
            if (item.id !== undefined) {
                this.replayingIds.set(item.id, item);
            }
        }
    }

    /** Notify the size observer (the client's pending-sync count) after any change. */
    private notifySize(): void {
        this.onSizeChange?.(this.items.length);
    }
}

export { nextId, OfflineQueue, reportPersistenceError };
export type { QueuedMutation };
