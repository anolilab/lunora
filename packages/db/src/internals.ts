import type { OutboxMutation, OutboxSink } from "@lunora/client";
import { isAuthReplayFailure, OutboxDeclinedError } from "@lunora/client";
import type { Collection } from "@tanstack/db";
import { createCollection, safeRandomUUID } from "@tanstack/db";
import type { OnlineDetector } from "@tanstack/offline-transactions";
import { NonRetriableError } from "@tanstack/offline-transactions";

/** How often the optimistic detector nudges the executor to drain the outbox. */
const OUTBOX_DRAIN_INTERVAL_MS = 1000;

/**
 * Fail at setup when the runtime has no WebCrypto, naming the polyfill.
 *
 * Every write on this tier gets a client-generated id from `@tanstack/db`'s
 * `safeRandomUUID`, which needs `crypto.randomUUID` or, failing that,
 * `crypto.getRandomValues`. Hermes (React Native / Expo) ships **neither**, so
 * the first write throws `No secure random number generator available` — and it
 * throws from inside an optimistic transaction, where it surfaces as an
 * UNHANDLED promise rejection: no error reaches the UI, the row simply never
 * appears, and nothing points at the cause.
 *
 * Checked here instead, at the one moment the app is still being wired, so the
 * failure is loud, immediate, and names its own fix. That deliberately trips a
 * read-only app too: the polyfill is a prerequisite of the tier, not of any one
 * call, and an app that discovers it on its first write has already shipped. `globalThis.crypto` is
 * read through an optional chain rather than assumed: on Hermes the binding
 * exists but is missing these members, and on older runtimes it is absent
 * entirely.
 */
const assertSecureRandom = (entryPoint: string): void => {
    // eslint-disable-next-line n/no-unsupported-features/node-builtins -- this is the WEB Crypto global, and the whole point of the check is a runtime that lacks it; the rule is matching Node's unrelated experimental global of the same name.
    const webCrypto = globalThis.crypto as { getRandomValues?: unknown; randomUUID?: unknown } | undefined;

    if (typeof webCrypto?.randomUUID === "function" || typeof webCrypto?.getRandomValues === "function") {
        return;
    }

    throw new Error(
        `${entryPoint}: this runtime has no WebCrypto (\`crypto.randomUUID\` / \`crypto.getRandomValues\`), which every optimistic write needs to mint its client-side id. ` +
            "On React Native / Expo, install `expo-crypto` (or `react-native-get-random-values`) and import it ONCE at the top of your entry file, " +
            "before anything that reaches `@lunora/db` or `@tanstack/db`.",
    );
};

/**
 * Reserved `mutationFns` key the unified outbox routes raw `client.mutation`
 * offline writes through. `defineCollections` registers a handler under this
 * name that reads `transaction.metadata` (functionPath + args) and replays the
 * write, so a db app's direct mutations ride the same durable executor as its
 * collection inserts instead of the standalone {@link OutboxSink} fallback.
 */
const OUTBOX_MUTATION_FN_NAME = "__lunora_outbox__";

/**
 * Provenance stamped on a durable write at enqueue time: the two questions a
 * replay cannot answer from the persisted row once the write outlives the
 * session that made it — WHO queued it, and WHICH shard it belongs to.
 *
 * Shared so both replay paths (`db.actions.*` and the reserved
 * `__lunora_outbox__` handler) check the same fields; they drifted apart once
 * already, and only one of them had the identity guard.
 */
interface WriteProvenance extends Record<string, unknown> {
    /**
     * The CDC cursor the write was composed against, persisted so the replay can
     * hand it straight back to `client.mutation`.
     *
     * Persisting it is the whole point: the replay runs after a reconnect (or a
     * reload, days later), by which time this client has advanced to a NEWER
     * cursor — exactly the state a `.dropStalePatches()` table must judge the
     * write against. Letting `client.mutation` sample its own there makes every
     * stale write look fresh and clobber. Lives on the SHARED provenance type
     * because both replay paths need it, and they have drifted apart once before.
     *
     * Absent on transactions persisted by older versions, and on a client with no
     * live subscription to take a cursor from; both replay unchanged.
     */
    baselineSeq?: number;

    /** Issuing identity fingerprint; a replay drops the write when it no longer matches. */
    identity: string | null;

    /**
     * Set on a write the executor will run once and never store (this tab does
     * not lead the outbox, or leadership is not settled yet). Never persisted,
     * because such a transaction never is. Its one run is the write itself, not a
     * replay, so it is sent as a fresh write the client may queue.
     */
    oneShot?: true;
    /** Captured, not re-read at replay: a queued write follows the shard it was made against even if the app reboots pointed at another. */
    shardKey?: string;

    /**
     * The client's `persistenceVersion` when the write was composed. A replay under a different one
     * (or with none, once the client gates) is refused as `OFFLINE_VERSION_STALE`: the function it
     * names may have changed shape since. Absent when the client does not gate by version.
     */
    version?: string;
}

/** The metadata an outbox-routed transaction carries so its replay can call `client.mutation`. */
interface OutboxMutationMetadata extends WriteProvenance {
    args: Record<string, unknown>;
    clientId: string;
    functionPath: string;
    /** Unique-per-write replay key (see `OutboxMutation.idempotencyKey`); passed back as the mutation id so a committed-but-unacked replay is server-idempotent. */
    idempotencyKey: string;
    mutationId: number;
}

/** A committable outbox transaction handle (the `OfflineTransaction` the executor mints). */
interface OutboxTransaction {
    commit?: () => Promise<unknown>;
    mutate: (callback: () => void) => unknown;
}

/**
 * The slice of the TanStack `OfflineExecutor` the {@link createExecutorOutboxSink}
 * drives. Declared structurally so `@lunora/db`'s outbox glue doesn't widen its
 * coupling to the executor's full surface (and stays unit-testable with a fake).
 */
interface OutboxExecutor {
    createOfflineTransaction: (options: {
        autoCommit?: boolean;
        idempotencyKey?: string;
        metadata?: Record<string, unknown>;
        mutationFnName: string;
    }) => OutboxTransaction;
    getPendingCount: () => number;
    /** Whether `createOfflineTransaction` hands out a stored, retried transaction (this tab leads the outbox) or one that runs once, unstored. */
    readonly isOfflineEnabled: boolean;
    waitForInit: () => Promise<void>;
}

/**
 * Executor → its transport-carrier collection (see {@link createOutboxCarrier}).
 * Populated by `defineCollections` at wiring time; read by
 * {@link createExecutorOutboxSink} when it persists a raw write.
 */
const outboxCarriers = new WeakMap<OutboxExecutor, Collection<Row, string>>();

/**
 * Create the internal "carrier" collection outbox-routed transactions ride on.
 *
 * TanStack's `Transaction.commit()` short-circuits a transaction with zero
 * collection mutations — it completes WITHOUT invoking the mutationFn, so a
 * metadata-only "pure transport" transaction would never be persisted and never
 * replayed (the offline write silently vanishes). The sink therefore records one
 * synthetic row per raw write on this collection, which makes the transaction
 * real for the executor while staying invisible to the app: the row is
 * optimistic-only and is dropped as soon as the transaction settles (there is no
 * synced row to supersede it), and the collection is registered under the
 * reserved {@link OUTBOX_MUTATION_FN_NAME} key so persisted transactions
 * serialize/deserialize across reloads.
 *
 * The collection id carries a per-instance suffix (multiple data layers may
 * coexist in one process); the executor's registry key — what the serializer
 * persists — stays the stable reserved name.
 */
const createOutboxCarrier = (): Collection<Row, string> =>
    createCollection<Row, string>({
        getKey: (row) => row._id,
        id: `${OUTBOX_MUTATION_FN_NAME}:${safeRandomUUID()}`,
        startSync: true,
        sync: {
            // Nothing syncs into the carrier — mark it ready immediately.
            sync: (writer) => {
                writer.markReady();

                return () => undefined;
            },
        },
    });

/**
 * Executor → its `onWriteRejected` route, for a write the sink handed over but the
 * executor never stored. Registered by `defineCollections`, which owns the option.
 */
const outboxUnstoredReporters = new WeakMap<OutboxExecutor, (event: { collection: string; error: Error }) => void>();

/**
 * The metadata of every raw write whose replay handler has started. The executor
 * runs the handler only after it has stored the write, so a commit that fails for
 * a write NOT in here failed to store it. Keyed by the metadata object itself (the
 * executor hands the handler the one the sink created), so it dies with the write.
 */
const outboxReplaysStarted = new WeakSet<object>();

/**
 * Each raw write the sink stored, by idempotency key, until its transaction settles: sent, or given
 * up for good. A one-shot collection write that reaches the sink only after this tab won the outbox
 * is stored rather than sent, and waits on this so its row stays on screen until then.
 */
const outboxSettlements = new Map<string, Promise<void>>();

/**
 * Keys a one-shot collection write is sending under, and will wait on. A failure to store one is
 * reported by that wait, which knows the collection and row; and its settlement is kept until the
 * wait reads it, since a store failure can settle before the send returns.
 */
const outboxWaiters = new Set<string>();

/**
 * Run `send`, then wait until the raw write the sink stored for it under `idempotencyKey`, if any,
 * is sent or dropped. Rejects with the stored write's failure.
 */
const sendAndAwaitOutboxWrite = async (idempotencyKey: string, send: () => Promise<unknown>): Promise<void> => {
    outboxWaiters.add(idempotencyKey);

    try {
        await send();
        await outboxSettlements.get(idempotencyKey);
    } finally {
        outboxWaiters.delete(idempotencyKey);
        outboxSettlements.delete(idempotencyKey);
    }
};

/** Failures of stored writes whose rejection has already reached `onWriteRejected`. */
const reportedOutboxFailures = new WeakSet<Error>();

/** Whether `error` is a stored write's failure that was already reported, so a waiter must not report it again. */
const isReportedOutboxFailure = (error: unknown): boolean => error instanceof Error && reportedOutboxFailures.has(error);

/** Record that a raw write reached its replay handler (called by `defineCollections`). */
const noteOutboxReplayStarted = (metadata: OutboxMutationMetadata): void => {
    outboxReplaysStarted.add(metadata);
};

/** Associate an executor with the reporter for writes it failed to store (called by `defineCollections`). */
const registerOutboxUnstoredReporter = (executor: OutboxExecutor, report: (event: { collection: string; error: Error }) => void): void => {
    outboxUnstoredReporters.set(executor, report);
};

/** Associate an executor with its transport carrier (called by `defineCollections`). */
const registerOutboxCarrier = (executor: OutboxExecutor, carrier: Collection<Row, string>): void => {
    outboxCarriers.set(executor, carrier);
};

/** One-time dev signal when the sink runs against an executor without a carrier. */
let warnedMissingCarrier = false;

/**
 * `idempotencyKey` → the client's optimistic rollback for that write.
 *
 * Lives beside the sink rather than in the transaction metadata because it is a
 * closure over live subscription state: metadata is serialized to survive a
 * reload, and after a reload there is no optimistic layer left to roll back
 * anyway. Entries are taken (and dropped) by the replay handler the moment the
 * write reaches a terminal verdict, so nothing accumulates for writes that
 * commit.
 */
const outboxRejections = new Map<string, () => void>();

/** Register a write's rollback, if it carries one. Called by the sink on enqueue. */
const rememberOutboxRejection = (mutation: OutboxMutation): void => {
    if (mutation.onRejected) {
        outboxRejections.set(mutation.idempotencyKey, mutation.onRejected);
    }
};

/**
 * Take (and forget) a write's optimistic rollback. Call it on EVERY terminal
 * outcome — invoke the result on a permanent rejection, discard it on a commit —
 * so the map holds only writes still awaiting a verdict. `undefined` for a write
 * that carried no optimistic update, or one whose verdict already landed.
 */
const takeOutboxRejection = (idempotencyKey: string): (() => void) | undefined => {
    const onRejected = outboxRejections.get(idempotencyKey);

    outboxRejections.delete(idempotencyKey);

    return onRejected;
};

/** Tuning for {@link createExecutorOutboxSink}. */
interface ExecutorOutboxSinkOptions {
    /** Max persisted-but-unconfirmed writes before `enqueue` rejects with `OFFLINE_QUEUE_OVERFLOW` (default 1000, matching `OfflineQueue`). */
    maxItems?: number;
    /** `mutationFns` key the replay handler is registered under (default {@link OUTBOX_MUTATION_FN_NAME}). */
    mutationFnName?: string;
}

/**
 * The blessed {@link OutboxSink} over the TanStack `OfflineExecutor` — the single
 * durable write path for a `@lunora/db` app. It persists each offline write as an
 * executor transaction carrying the `client.mutation` target in `metadata`, then
 * ports the two semantics the executor lacks vs the built-in `OfflineQueue`.
 *
 * First: a `maxItems` cap that **rejects** a new write at capacity with an
 * `OFFLINE_QUEUE_OVERFLOW`-coded error — the {@link OutboxSink} contract, matching
 * `OfflineQueue`. Rejecting (rather than evicting the oldest) preserves the
 * at-least-once promise: an already-persisted write is never silently dropped, and
 * the caller surfaces back-pressure to the issuing mutation (which rolls its
 * optimistic write back).
 * Second: the identity guard lives in the replay handler (`defineCollections`), which drops a write whose captured `identity` no longer matches — see {@link OutboxMutationMetadata}.
 */
const createExecutorOutboxSink = (executor: OutboxExecutor, options: ExecutorOutboxSinkOptions = {}): OutboxSink => {
    const maxItems = options.maxItems ?? 1000;
    const mutationFunctionName = options.mutationFnName ?? OUTBOX_MUTATION_FN_NAME;

    return {
        /**
         * FIFO signal for the client's ordering gate: while the executor still
         * holds unreplayed transactions, a fresh `client.mutation` is routed
         * through this sink instead of going out live and landing first. Covers
         * a write the replay handler defers on an unconfirmed identity, which
         * stays pending until the session resolves.
         */
        pending: (): boolean => executor.getPendingCount() > 0,

        async enqueue(mutation: OutboxMutation): Promise<void> {
            // Leadership is only known once the executor has started. Until then,
            // and in a tab that does not lead, the executor would run the write
            // once, unstored, and lose it to the first transient failure: decline
            // it, and the client keeps it in its own queue. No await from here to
            // `createOfflineTransaction`, which branches on the same flag.
            const started = await executor.waitForInit().then(
                () => true,
                () => false,
            );

            if (!started || !executor.isOfflineEnabled) {
                throw new OutboxDeclinedError();
            }

            // Cap: reject at capacity before persisting, so an already-queued
            // durable write is never silently lost. Mirrors `OfflineQueue` and the
            // `OutboxSink` contract (`OFFLINE_QUEUE_OVERFLOW`).
            if (executor.getPendingCount() >= maxItems) {
                const error = new Error("offline outbox is full") as Error & { code?: string };

                error.code = "OFFLINE_QUEUE_OVERFLOW";

                throw error;
            }

            // Held in memory (not in `metadata`, which is serialized): the replay
            // handler invokes it if this write is ever permanently rejected, so the
            // optimistic value it painted doesn't outlive the write.
            rememberOutboxRejection(mutation);

            const metadata: OutboxMutationMetadata = {
                args: mutation.args,
                baselineSeq: mutation.baselineSeq,
                clientId: mutation.clientId,
                functionPath: mutation.functionPath,
                // Persist the stable replay key so a committed-but-unacked retry
                // resends the same `x-lunora-mutation-id` and the server dedups it.
                idempotencyKey: mutation.idempotencyKey,
                identity: mutation.identity,
                mutationId: mutation.mutationId,
                shardKey: mutation.shardKey,
                ...(mutation.version === undefined ? {} : { version: mutation.version }),
            };

            const carrier = outboxCarriers.get(executor);

            if (!carrier && !warnedMissingCarrier) {
                warnedMissingCarrier = true;

                // eslint-disable-next-line no-console -- a configuration warning for the developer, written once when no outbox carrier is registered
                console.warn(
                    "[@lunora/db] createExecutorOutboxSink: no outbox carrier is registered for this executor. " +
                        "On a TanStack OfflineExecutor a zero-mutation transaction is silently dropped, so offline " +
                        "writes may be lost — wire the sink to the executor returned by defineCollections().",
                );
            }

            // Persist + schedule replay. The transaction is pure transport — the
            // optimistic update already applied client-side — but it must not be
            // EMPTY: TanStack's `Transaction.commit()` completes a zero-mutation
            // transaction without ever invoking its mutationFn, which would drop
            // the write. The synthetic carrier row keeps the transaction real; it
            // is optimistic-only and vanishes once the transaction settles.
            const transaction = executor.createOfflineTransaction({
                autoCommit: false,
                idempotencyKey: mutation.idempotencyKey,
                metadata,
                mutationFnName: mutationFunctionName,
            });

            transaction.mutate(() => {
                carrier?.insert({ _id: mutation.idempotencyKey });
            });

            // Commit explicitly (not via `autoCommit`, whose upstream failure
            // handler rethrows inside its own .catch — every terminal verdict
            // would surface as an unhandled rejection). A failure of a write that
            // was STORED is swallowed: retries are the executor's job, and a
            // permanent drop is reported by the replay handler. A write the
            // executor failed to store (storage quota at write time) never reaches
            // that handler and nothing retries it, while the client has already
            // shown it as saved — so it is rolled back and reported here.
            const committed = transaction.commit?.();

            if (committed === undefined) {
                return;
            }

            // Runs after the `set` below: a promise reaction never runs synchronously.
            const forget = (): void => {
                outboxSettlements.delete(mutation.idempotencyKey);
            };
            // Rejects for a write that failed, so an action waiting on it (see `sendAndAwaitOutboxWrite`)
            // fails too. A stored write's failure was reported by the replay handler, so it is marked as
            // such; an unstored one is reported here, unless its waiter reports it with its collection
            // and row, and then it is kept for that waiter, which may not have asked for it yet.
            const settled = committed.then(forget, (error: unknown) => {
                const stored = outboxReplaysStarted.has(metadata);
                const waited = outboxWaiters.has(mutation.idempotencyKey);
                const unstored = new Error(`offline write could not be stored: ${error instanceof Error ? error.message : String(error)}`, { cause: error });

                if (!waited) {
                    forget();
                }

                if (!stored) {
                    takeOutboxRejection(mutation.idempotencyKey)?.();

                    if (!waited) {
                        outboxUnstoredReporters.get(executor)?.({ collection: mutation.functionPath, error: unstored });
                    }
                }

                const raw = error instanceof Error ? error : new Error(String(error));
                const failure = stored ? raw : unstored;

                if (stored || !waited) {
                    reportedOutboxFailures.add(failure);
                }

                throw failure;
            });

            // Nobody may be waiting; the failure is already reported, so an unheard rejection is noise.
            settled.catch(() => undefined);
            outboxSettlements.set(mutation.idempotencyKey, settled);
        },
    };
};

/** A row carrying the Lunora document id. */
type Row = Record<string, unknown> & { _id: string };

/** The subset of a TanStack DB sync write channel that {@link makeDiffEmit} drives. */
interface SyncWriter<T extends object> {
    begin: () => void;
    commit: () => void;
    write: (message: { type: "insert" | "update"; value: T } | { key: string; type: "delete" }) => void;
}

/** Index a row list into a keyed map. */
const toMap = <T extends object>(rows: ReadonlyArray<T>, getKey: (row: T) => string): Map<string, T> =>
    new Map(rows.map((row): [string, T] => [getKey(row), row]));

/**
 * Build an `emit(next)` that diffs a desired keyed snapshot into a collection's
 * sync channel — only changed rows are written, so a reconnect snapshot or a
 * scope change never churns the synced view out from under a pending optimistic
 * row. The last-synced base is tracked in `syncedJson`.
 *
 * Change detection compares rows by `JSON.stringify`, which is key-order
 * sensitive — safe here because server snapshots have stable column order
 * across reconnects (same query projection). A sync source with unstable key
 * ordering would need a structural compare instead.
 *
 * `syncedJson` holds the JSON-serialized form of each last-synced row, keyed
 * by row id. It is the **sole** synced-state map — no parallel row-object map
 * is kept. Each incoming value is serialized exactly once per tick (for both
 * comparison and cache update), so the previous value is never re-serialized.
 *
 * Lifecycle: `syncedJson` is owned by the caller at the same scope as any other
 * per-collection state (outside the `sync.sync` callback), so one map serves
 * every `makeDiffEmit` closure the collection creates and a *within-session*
 * re-delivery of an unchanged snapshot writes nothing.
 *
 * It does NOT survive a sync **restart**, and must not: TanStack drops its
 * synced store on gc cleanup, so the sole caller
 * ({@link file://./collection-options.ts}'s `sync.sync` teardown) clears the map
 * on the way out. A restart that kept the map would diff the server's
 * re-delivered snapshot against rows the store no longer holds, emit zero
 * writes, and leave the restarted collection permanently empty. The map's job is
 * incremental-diff state for one live session, not a durable cache.
 */
const makeDiffEmit =
    <T extends object>(syncedJson: Map<string, string>, writer: SyncWriter<T>) =>
    (next: Map<string, T>): void => {
        writer.begin();

        // Serialize each incoming row once; the string is used for both the
        // change comparison and to repopulate the cache after commit.
        const nextJson = new Map<string, string>();

        for (const [key, value] of next) {
            const valueJson = JSON.stringify(value);

            nextJson.set(key, valueJson);

            if (!syncedJson.has(key)) {
                writer.write({ type: "insert", value });
            } else if (syncedJson.get(key) !== valueJson) {
                writer.write({ type: "update", value });
            }
            // Unchanged row: no write. The cached string equality check replaces
            // the previous JSON.stringify(previous) call, halving serialization work.
        }

        for (const key of syncedJson.keys()) {
            if (!next.has(key)) {
                writer.write({ key, type: "delete" });
            }
        }

        writer.commit();

        // Replace the JSON cache atomically with the new snapshot.
        // All valueJson strings were already computed above — no extra serialization.
        syncedJson.clear();

        for (const [key, valueJson] of nextJson) {
            syncedJson.set(key, valueJson);
        }
    };

/**
 * `error` as the executor's terminal verdict. Carries the server's
 * machine-readable `code` through so an `onWriteRejected` consumer can branch
 * on it (CONFLICT vs FORBIDDEN vs …) exactly like the client's
 * `MutationSettledEvent`, rather than a message-only error.
 */
const toNonRetriable = (error: unknown): NonRetriableError => {
    if (error instanceof NonRetriableError) {
        return error;
    }

    const nonRetriable = new NonRetriableError(error instanceof Error ? error.message : String(error));
    const code = (error as { code?: unknown } | null | undefined)?.code;

    if (typeof code === "string") {
        (nonRetriable as Error & { code?: string }).code = code;
    }

    return nonRetriable;
};

/**
 * Run a Lunora mutation under the outbox's retry policy.
 *
 * The retryable/permanent split keys on whether the failure carries a server
 * application error `code` (set by `@lunora/client`'s rpc when the server returns
 * a `{ error: { code, … } }` envelope — validation, conflict, etc.). A coded
 * error is a definite verdict: surface it as a `NonRetriableError` so the executor
 * stops and TanStack DB rolls the optimistic insert back. Everything without a
 * code is transient — a `fetch` network failure (`TypeError`) or an HTTP/infra
 * blip the rpc surfaces as a code-less `Error` (a 5xx gateway page, a non-JSON
 * body) — so it's rethrown as-is and the durable outbox replays it. Keying on
 * `error instanceof TypeError` alone would wrongly drop the latter. Two coded
 * failures are not verdicts on the write and are rethrown as-is too: the worker's
 * `IDENTITY_MISMATCH`, and a refused credential ({@link isAuthReplayFailure}).
 * The caller decides what those mean: `defineCollections` holds the write for a
 * fresh credential, and a bound mutator (never retried) settles it.
 */
const runOutboxMutation = async (mutate: () => Promise<unknown>): Promise<void> => {
    try {
        await mutate();
    } catch (error) {
        // The worker found another user's cookie on the replay. Not a verdict on
        // the write: the client is re-resolving who is signed in, and the next
        // attempt's identity guard settles it against that answer — dropped for
        // another user, held for nobody, sent for the same one.
        if ((error as { code?: unknown } | null | undefined)?.code === "IDENTITY_MISMATCH") {
            throw error;
        }

        // The worker refused the replay's CREDENTIAL, not the write: a durable
        // write routinely outlives its token. The client has told the app to
        // refresh (`onTokenExpired`), and the next attempt is judged and sent
        // under whatever token is current then.
        if (isAuthReplayFailure(error)) {
            throw error;
        }

        if (typeof (error as { code?: unknown } | null | undefined)?.code === "string") {
            throw toNonRetriable(error);
        }

        throw error;
    }
};

/**
 * The terminal verdict the offline executor reaches on `error`, or `undefined`
 * for a failure it retries. Besides a `NonRetriableError`, the executor's own
 * retry policy gives up on an `AbortError` and on any message naming `400`,
 * `401`, `403` or `422` (an unreadable `401` body arrives as one), and drops the
 * write without a word. Mirrored here so every write it drops is reported and
 * rolled back like any other rejection.
 */
const terminalVerdict = (error: unknown): NonRetriableError | undefined => {
    if (error instanceof NonRetriableError) {
        return error;
    }

    const failure = error instanceof Error ? error : new Error(String(error));

    if (failure.name === "AbortError" || ["400", "401", "403", "422"].some((status) => failure.message.includes(status))) {
        return toNonRetriable(error);
    }

    return undefined;
};

/**
 * An "always attempt" online detector. We deliberately don't trust
 * `navigator.onLine`: some environments (and Playwright's `setOffline` under
 * Firefox) leave it stuck, which would freeze the outbox. Instead the executor
 * always tries the send and {@link runOutboxMutation}'s transient-error retry
 * handles real offline; the periodic tick nudges the executor to drain the outbox
 * so a queued write replays promptly once connectivity returns.
 *
 * `isOnline` is therefore intentionally always `true` — it gates the executor's
 * attempts, not a UI signal. A consumer that wants to show real connectivity
 * should read `navigator.onLine` itself, separately from this detector.
 */
const createOptimisticOnlineDetector = (): OnlineDetector => {
    const intervals = new Set<ReturnType<typeof setInterval>>();

    return {
        dispose: () => {
            for (const handle of intervals) {
                clearInterval(handle);
            }

            intervals.clear();
        },
        isOnline: () => true,
        notifyOnline: () => {
            /* no external online signal — see the comment above */
        },
        subscribe: (callback) => {
            const handle = setInterval(callback, OUTBOX_DRAIN_INTERVAL_MS);

            intervals.add(handle);

            return () => {
                clearInterval(handle);
                intervals.delete(handle);
            };
        },
    };
};

export type { ExecutorOutboxSinkOptions, OutboxExecutor, OutboxMutationMetadata, Row, SyncWriter, WriteProvenance };
export {
    assertSecureRandom,
    createExecutorOutboxSink,
    createOptimisticOnlineDetector,
    createOutboxCarrier,
    isReportedOutboxFailure,
    makeDiffEmit,
    noteOutboxReplayStarted,
    OUTBOX_MUTATION_FN_NAME,
    registerOutboxCarrier,
    registerOutboxUnstoredReporter,
    runOutboxMutation,
    sendAndAwaitOutboxWrite,
    takeOutboxRejection,
    terminalVerdict,
    toMap,
    toNonRetriable,
};
