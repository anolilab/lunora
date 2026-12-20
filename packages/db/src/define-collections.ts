import type { FunctionReference, LunoraClient, ReplayCredential, SubscriptionError } from "@lunora/client";
import { isAuthReplayFailure } from "@lunora/client";
import type { Collection, Transaction } from "@tanstack/db";
import { createCollection, safeRandomUUID } from "@tanstack/db";
import type { OfflineConfig, OfflineExecutor, OfflineTransaction, StorageDiagnostic } from "@tanstack/offline-transactions";
import { NonRetriableError, startOfflineExecutor } from "@tanstack/offline-transactions";

import { lunoraCollectionOptions, scopedShardKey } from "./collection-options";
import createEncryptedOutboxStorage from "./encrypted-storage";
import type { OutboxMutationMetadata, Row, WriteProvenance } from "./internals";
import {
    assertSecureRandom,
    createOptimisticOnlineDetector,
    createOutboxCarrier,
    isReportedOutboxFailure,
    noteOutboxReplayStarted,
    OUTBOX_MUTATION_FN_NAME,
    registerOutboxCarrier,
    registerOutboxUnstoredReporter,
    runOutboxMutation,
    sendAndAwaitOutboxWrite,
    takeOutboxRejection,
    terminalVerdict,
    toNonRetriable,
} from "./internals";

/** Element type of an array (the row type a `list` query returns). */
type Element<T> = T extends ReadonlyArray<infer E> ? E : never;

/** `true` for the `any` type, `false` otherwise. */
type IsAny<T> = 0 extends 1 & T ? true : false;

/**
 * The row type a `list` query syncs. For `TList = any` (the heterogeneous-map
 * constraint) it resolves to the permissive {@link Row}, not `never` — otherwise
 * the constraint would force every `optimistic` to return `never`. For a concrete
 * `FunctionReference` it's the element type of the query's array return.
 */
type RowOfList<TList> = IsAny<TList> extends true ? Row : TList extends FunctionReference<infer _K, infer _A, infer R> ? Element<R> & Row : never;

/** Maps a write through the durable outbox: optimistic insert + a retried mutation. */
interface InsertBinding<TRow extends Row, TInput> {
    /** The Lunora mutation that persists the row. */
    mutation: FunctionReference;
    /** Build the optimistic row to insert from the action input + the generated client id. */
    optimistic: (input: TInput, id: string) => TRow;
    /** Build the mutation args from the persisted optimistic row (forward `_id` as the `clientId`). */
    toArgs: (row: TRow) => Record<string, unknown>;
}

/** Declarative binding of a Lunora table to a live collection (+ optional write action). */
// eslint-disable-next-line unicorn/prevent-abbreviations -- "Def" reads well for a declarative collection definition; "Definition" is noise
interface CollectionDef<TList extends FunctionReference, TInput = never> {
    /** Row key extractor — defaults to `row._id`. */
    getKey?: (row: RowOfList<TList>) => string;
    /** Optional write binding — present iff this collection is written through the outbox. */
    insert?: InsertBinding<RowOfList<TList>, TInput>;
    /** The Lunora query that lists the rows (the sync source). */
    list: TList;

    /**
     * When this collection starts syncing — `"lazy"` (default) on the first
     * `useLiveQuery` subscriber, or `"eager"` at creation, for small "instant"
     * reference data you want warm at boot. Pairs with `scopeBy` for partial
     * (per-scope) loading — together they give the full lazy/partial/eager
     * (Linear `lazy`/`partial`/`instant`) load taxonomy declaratively. No effect
     * on a `scopeBy` collection (nothing to sync until scoped).
     */
    load?: "eager" | "lazy";

    /**
     * Notified when the underlying `list` subscription errors (e.g. the server
     * rejects it). Without this the error would be swallowed and the collection
     * could hang in `loading`; the binding always moves the collection out of
     * `loading` on error, and forwards the error here if supplied.
     */
    onError?: (error: SubscriptionError) => void;

    /**
     * The table's `.shardBy(...)` column; makes the collection re-pointable via
     * `scope`. Unless `shardKey` pins a shard, its value is the shard key:
     * `scope({ channelId })` subscribes to that channel's shard, and each
     * `insert` goes to the shard its own row's value names, captured when queued
     * so an offline write replays there even after the app re-scopes. Scope args
     * or an inserted row without the field throw.
     */
    scopeBy?: string;

    /**
     * Pins the `list` subscription (and the confirmed-mutation watermark its
     * frames advance the checkpoint gate from) to one shard's DO — so a sharded
     * collection's overlay gate compares against that shard's mutator sequence
     * line, not the default ("") watermark bucket. `insert` writes are routed
     * with it too: subscriptions and the writes they observe have to land on the
     * same Durable Object, and the server derives no shard from a mutation's args.
     * Takes precedence over `scopeBy`; leave it unset when the shard should
     * follow the scope.
     */
    shardKey?: string;
}

// A collection def with its type params erased to `any` (not `FunctionReference`/
// `unknown`): pinning `TList` to the base `FunctionReference` collapses the row
// type to `never`, and `TInput` is contravariant. The precise per-entry types are
// recovered from each concrete `D[K]` via `RowOf` / `InputOf`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any, unicorn/prevent-abbreviations -- see comment above; "AnyDef" mirrors `CollectionDef`
type AnyDef = CollectionDef<any, any>;

/**
 * The public row type a collection exposes — the element type of its `list`
 * query's return, with no `& Row`: a `Collection<T>` is invariant in `T`, so the
 * exposed type must be exactly the document type, not a subtype.
 */
type RowOf<C extends AnyDef> = C["list"] extends FunctionReference<infer _K, infer _A, infer R> ? Element<R> : never;

/** The action input type, inferred structurally from the def's optimistic insert. */
type InputOf<C> = C extends { insert: { optimistic: (input: infer I, id: string) => unknown } } ? I : never;

/**
 * One-shot diagnostic for a table bound by more than one `defineCollections`
 * call on the same client. Each call mints its own live collection *and* its own
 * outbox for that table, so the copies can only drift — an optimistic write or
 * sync delta lands on one, and code that reads the other silently reads stale
 * rows (the quiet failure the "One source of truth per table" docs section warns
 * about). Keyed by client + table name, so a fresh client or a split into two
 * calls with *disjoint* tables is never penalised.
 */
const duplicateTableBindings = new WeakMap<LunoraClient, Map<string, number>>();

const warnDuplicateTable = (client: LunoraClient, name: string): void => {
    let bindings = duplicateTableBindings.get(client);

    if (bindings === undefined) {
        bindings = new Map();
        duplicateTableBindings.set(client, bindings);
    }

    const count = bindings.get(name) ?? 0;

    bindings.set(name, count + 1);

    // Warn exactly when the second binding happens (the first is legitimate).
    if (count !== 1) {
        return;
    }

    // eslint-disable-next-line no-console
    console.warn(
        `[@lunora/db] table "${name}" is bound by more than one defineCollections call on this client. Each call creates its ` +
            `own live collection and outbox for the table, so the two can drift and derived indexes built from one can silently ` +
            `read stale rows. Bind every table in a single defineCollections call (see the "One source of truth per table" docs section).`,
    );
};

/**
 * Hand a terminal write verdict to `onWriteRejected`, absorbing a throwing
 * listener. A listener that escaped here would replace the `NonRetriableError`
 * that caused it — turning a terminal verdict retriable (a poison-message loop)
 * and skipping the optimistic rollback.
 */
const reportWriteRejected = (options: DefineCollectionsOptions, event: WriteRejectedEvent): void => {
    try {
        options.onWriteRejected?.(event);
    } catch {
        // Deliberately swallowed — see above.
    }
};

/**
 * Refuse a persisted write that must not be replayed under the current identity.
 *
 * Identity is the trust boundary: a durable write outlives the session that
 * queued it (a reload, or a sign-out/sign-in in the same browser profile), so
 * replaying it under whoever holds the bearer now would attribute one user's
 * write to another and pass THEIR row-level security.
 *
 * The verdict is the client's to make, not this module's — see
 * `LunoraClient.replayIdentityVerdict`. A bare `!==` here would be wrong twice:
 * it would drop a write whose subject merely resolved late (same credential,
 * different-looking stamp), and — far worse — it would drop the queuing user's
 * OWN writes on every reload, because a durable replay begins when the executor
 * is constructed, before the app has resolved its session. Nobody signed in yet
 * is `"unknown"`: there is no other identity to replay as, so the write is held
 * (a retriable error keeps it in durable storage) rather than destroyed.
 *
 * An unstamped write — queued by an older build — has no provenance, so it is
 * held rather than dropped for the same reason.
 *
 * A pass returns the credential the verdict was judged under, and the replay is
 * sent with exactly that ({@link ReplayCredential}): the send is a separate call,
 * and a `setAuthToken` between the two must not put a write judged as one user's
 * on another user's bearer. The next attempt judges again against whatever
 * token is current then.
 */
const replayCredentialFor = (client: LunoraClient, meta: undefined | WriteProvenance): ReplayCredential => {
    const judged = client.replayIdentityVerdict(meta?.identity);

    if (judged.verdict === "mismatch") {
        throw new NonRetriableError("outbox write dropped: identity changed since it was queued");
    }

    if (judged.verdict === "unknown") {
        // Deliberately NOT a NonRetriableError: the executor's retry policy holds
        // the write and replays it once an identity is established.
        throw new Error("outbox write deferred: no identity established yet");
    }

    return judged.credential;
};

/**
 * The version-gating methods of a `@lunora/client`, which an older release lacks while this package's
 * declared range still admits it. Such a client does not gate by version: it stamps nothing and
 * nothing it persisted is stale, so a missing method answers that instead of throwing a `TypeError`
 * that the executor would retry forever.
 */
type VersionGating = Partial<Pick<LunoraClient, "isPersistedVersionStale" | "writeVersionStamp">>;

const writeVersionStamp = (client: LunoraClient): string | undefined => (client as VersionGating).writeVersionStamp?.();

const isPersistedVersionStale = (client: LunoraClient, stamped: string | undefined): boolean =>
    (client as VersionGating).isPersistedVersionStale?.(stamped) ?? false;

/**
 * Refuse a persisted write stamped under a different `persistenceVersion`.
 *
 * A durable write outlives the deploy that queued it, and the function it names may have changed
 * shape since: replaying it would send arguments the new schema never meant. It is dropped as a
 * terminal verdict, so it reaches `onWriteRejected` and the optimistic row rolls back. A write with
 * no stamp (queued by a build that did not stamp) counts as stale once the client gates by version.
 * Checked before the identity verdict so a stale write after a reload is dropped, not parked behind
 * "no identity yet".
 */
const assertVersionCurrent = (client: LunoraClient, meta: undefined | WriteProvenance): void => {
    if (!isPersistedVersionStale(client, meta?.version)) {
        return;
    }

    const error = new NonRetriableError("outbox write dropped: it was persisted under a different persistenceVersion");

    (error as Error & { code?: string }).code = "OFFLINE_VERSION_STALE";

    throw error;
};

/**
 * How long a write refused for its credential waits for a fresh token before it
 * is rejected. Long enough for an app to refresh when `onTokenExpired` fires;
 * short enough that an app which never refreshes learns the write failed, and
 * the writes queued behind it (held with it, in order) move on.
 */
const CREDENTIAL_HOLD_MS = 60_000;

/**
 * When, measured from the first refusal, a write refused under a cookie (or an
 * edge such as Cloudflare Access) is sent again. That credential lives in the
 * browser, not in `getAuthToken()`, so its refresh changes nothing this client
 * can watch: the only way to learn the session was renewed is to try. A handful
 * of attempts, never one per executor tick, so a session that stays expired
 * costs six requests over the whole hold rather than sixty.
 */
const COOKIE_RESEND_AFTER_MS = [2000, 5000, 10_000, 20_000, 40_000] as const;

/** A write the worker refused for its credential, parked until the token changes. */
interface CredentialHold {
    /** The refusal, reported if the hold ends in a rejection. */
    error: unknown;
    /** The token the refused replay was sent with; `null` for a cookie session. */
    refused: null | string;
    /** How many times a cookie hold has re-sent the write (see {@link COOKIE_RESEND_AFTER_MS}). */
    resends: number;
    since: number;
}

/**
 * What a held write does on this executor attempt: `send` once the credential it
 * was refused with changed, or a cookie hold's next {@link COOKIE_RESEND_AFTER_MS}
 * mark has passed; `expired` once {@link CREDENTIAL_HOLD_MS} ran out; else `wait`.
 */
const holdGate = (hold: CredentialHold, token: null | string, now: number): "expired" | "send" | "wait" => {
    if (token !== hold.refused) {
        return "send";
    }

    const waited = now - hold.since;

    if (waited >= CREDENTIAL_HOLD_MS) {
        return "expired";
    }

    const resendAt = hold.refused === null ? COOKIE_RESEND_AFTER_MS[hold.resends] : undefined;

    return resendAt !== undefined && waited >= resendAt ? "send" : "wait";
};

/** A queued write that was permanently dropped, passed to {@link DefineCollectionsOptions.onWriteRejected}. */
interface WriteRejectedEvent {
    /**
     * The machine-readable reason — the server's error `code` (e.g. `CONFLICT`,
     * `FORBIDDEN`), `UNKNOWN_MUTATION_FN` when the write referenced a collection
     * that no longer exists (removed in a deploy), or `OFFLINE_VERSION_STALE` when it was
     * queued under a different client `persistenceVersion` (an unstamped write counts, once
     * the client gates by version), or `OFFLINE_DECRYPT_FAILED` when a stored write could not be
     * decrypted with the client's `encryption` key (then `collection` is the storage key, `tx:<id>`,
     * since the name is unreadable, and `row` is absent). Mirrors the client's
     * `MutationSettledEvent.code` so a consumer can branch on the verdict.
     */
    code?: string;
    /** The collection/table name the write targeted. */
    collection: string;
    /** The error that dropped the write (message carried by the underlying `NonRetriableError`). */
    error: Error;

    /**
     * The optimistic row being rolled back (the rollback follows the callback).
     * Absent only if the dropped transaction carried no recoverable row (e.g. some
     * `UNKNOWN_MUTATION_FN` cases).
     */
    row?: Row;
}

/** Options for {@link defineCollections}. */
interface DefineCollectionsOptions {
    /**
     * Invoked when a leadership change occurs across tabs (only the leader tab
     * drains the durable outbox). Informational — useful for diagnostics; the
     * library handles the election itself.
     */
    onLeadershipChange?: (isLeader: boolean) => void;

    /**
     * Invoked when the durable outbox's storage layer fails — IndexedDB
     * unavailable (private mode), blocked, or quota exceeded. The standalone
     * client surfaces this via `offlineQueue.onPersistenceError`; this is the
     * collection-layer counterpart. A storage failure means a write is NOT durable
     * and won't survive a reload, so surface it (e.g. "your change may not be
     * saved if you close this tab").
     */
    onStorageFailure?: (diagnostic: StorageDiagnostic) => void;

    /**
     * Invoked as a queued write is permanently dropped: a coded application error
     * from the server (validation, RLS denial, conflict, surfaced as a
     * `NonRetriableError`), a write whose target collection no longer exists —
     * removed/renamed in a deploy (`code: "UNKNOWN_MUTATION_FN"`), OR a raw
     * `client.mutation` write the outbox could not store (storage quota at write
     * time; no `code`, an error message starting "offline write could not be
     * stored", and `collection` set to the function path). This is the
     * aggregate, fire-and-forget-safe channel: unlike awaiting the per-action
     * `transaction` returned by `actions[name](...)`, it fires even when the caller
     * never retained that handle, so a UI can surface "couldn't save" instead of a
     * silently vanishing row. Transient failures (offline, 5xx) are retried by the
     * outbox, not reported here.
     *
     * Timing: the callback runs at the point of rejection; the executor's
     * optimistic-row rollback follows immediately after. The event's `row` is the
     * (about-to-be-removed) optimistic row, so don't depend on the collection
     * already reflecting the removal from inside the handler — use `row`/`error`
     * directly (e.g. for a toast).
     */
    onWriteRejected?: (event: WriteRejectedEvent) => void;
}

/** The wired data layer `defineCollections` returns. */
// eslint-disable-next-line unicorn/prevent-abbreviations -- "Db" matches the package name `@lunora/db`
interface LunoraDb<D extends Record<string, AnyDef>> {
    /** Optimistic, durable, retried write actions — present for `insert` collections. */
    actions: { [K in keyof D]: D[K] extends { insert: object } ? (input: InputOf<D[K]>) => { id: string; transaction: Transaction } : never };
    /** The live, synced collections — feed these to `useLiveQuery`. */
    collections: { [K in keyof D]: Collection<RowOf<D[K]>, string> };
    /** The shared offline executor (the outbox). */
    executor: OfflineExecutor;

    /**
     * Number of writes still pending in the durable outbox — the depth for a
     * "N changes waiting to sync" indicator. A convenience over reaching through
     * `executor.getPendingCount()`. **Pull-only** (the underlying TanStack
     * executor exposes no change subscription): read it after a `db.actions.*`
     * call and on connection-status changes, or poll. The standalone
     * `LunoraClient` exposes the reactive `onPendingChange` for its built-in queue.
     */
    pendingCount: () => number;
    /** Re-point a `scopeBy` collection's subscription (omit `args` to detach) — present for scoped collections. */
    scope: { [K in keyof D]: D[K] extends { scopeBy: string } ? (args?: Record<string, unknown>) => void : never };
}

/**
 * Wire a set of Lunora tables into a TanStack DB data layer in one declaration:
 * each entry becomes a live, auto-indexed collection synced from its `list` query,
 * and `insert` entries get an optimistic write action backed by the
 * offline-transactions outbox (durable, retried, client-id-keyed). Scoped
 * (`scopeBy`) collections are re-pointable for sharded queries.
 *
 * This is the hand-written form; `@lunora/codegen` can emit a fully-typed call to
 * it from `schema.ts`, so an app writes nothing.
 *
 * Keep a single instance and treat the returned collections as the one source of
 * truth per table — do not mirror rows into a parallel store, or derived indexes
 * built from the copy can silently read stale data (see the `@lunora/db` docs,
 * "One source of truth per table").
 */
const defineCollections = <D extends Record<string, AnyDef>>(client: LunoraClient, defs: D, options: DefineCollectionsOptions = {}): LunoraDb<D> => {
    assertSecureRandom("defineCollections");

    const collections: Record<string, Collection<Row, string>> = {};

    // Per write (keyed by its replay id): a credential refusal parks it here.
    const credentialHolds = new Map<string, CredentialHold>();

    /**
     * Judge and send one durable write, holding it through a refused credential.
     *
     * A `TOKEN_EXPIRED` / `UNAUTHENTICATED` refusal is about the token, not the
     * write, so the write is parked on the token it was refused with: until that
     * token changes, each executor attempt defers without sending (the executor
     * re-runs every second, and re-sending a refused token can only earn the same
     * refusal). Once the token changes the write is judged and sent again. A
     * second refusal after the change, or no change within
     * {@link CREDENTIAL_HOLD_MS}, rejects it, so an app that never refreshes sees
     * `onWriteRejected` and the optimistic row rolls back.
     *
     * A write refused under a cookie session has no token to watch — it is
     * `null` before the refresh and after it — so it is re-sent on the
     * {@link COOKIE_RESEND_AFTER_MS} backoff instead, with whatever cookie the
     * browser holds by then. A refusal of a re-send keeps it held; only the
     * deadline rejects it, since nothing tells a renewed cookie from a stale one.
     */
    const replayHoldingCredential = async (key: string, meta: undefined | WriteProvenance, send: (replayCredential: ReplayCredential) => Promise<unknown>) => {
        const hold = credentialHolds.get(key);

        const gate = hold === undefined ? "send" : holdGate(hold, client.getAuthToken(), Date.now());

        if (gate === "expired") {
            credentialHolds.delete(key);

            throw toNonRetriable(hold?.error);
        }

        if (gate === "wait") {
            throw new Error("outbox write deferred: waiting for a fresh credential");
        }

        // Read with the verdict, no await between: the token the credential pins.
        const judgedToken = client.getAuthToken();
        const replayCredential = replayCredentialFor(client, meta);

        try {
            await runOutboxMutation(async () => send(replayCredential));
        } catch (error) {
            if (!isAuthReplayFailure(error)) {
                throw error;
            }

            const cookieResend = hold?.refused === null && judgedToken === null;

            if (hold !== undefined && !cookieResend) {
                credentialHolds.delete(key);

                throw toNonRetriable(error);
            }

            credentialHolds.set(key, { error, refused: judgedToken, resends: hold === undefined ? 0 : hold.resends + 1, since: hold?.since ?? Date.now() });

            // A message naming no status: the executor gives up on one that does.
            throw new Error("outbox write deferred: its credential was refused", { cause: error });
        }

        credentialHolds.delete(key);
    };

    /** The executor's terminal verdict on a failed replay, if it reached one; ends any hold. */
    const settleFailure = (key: string, error: unknown): NonRetriableError | undefined => {
        const terminal = terminalVerdict(error);

        if (terminal !== undefined) {
            credentialHolds.delete(key);
        }

        return terminal;
    };

    /**
     * The error a collection write's failure rethrows, reporting it when it is final. A stored write's
     * failure an early one-shot action waited on was already reported where it failed, so it is only
     * made final here; otherwise a one-shot write, which nothing retries, reports any failure.
     */
    const oneShotOrTerminalFailure = (mutationId: string, error: unknown, oneShot: boolean, report: (terminal: Error) => void): unknown => {
        if (oneShot && isReportedOutboxFailure(error)) {
            return toNonRetriable(error);
        }

        const terminal = settleFailure(mutationId, error) ?? (oneShot ? toNonRetriable(error) : undefined);

        if (terminal === undefined) {
            return error;
        }

        report(terminal);

        return terminal;
    };

    const scope: Record<string, (args?: Record<string, unknown>) => void> = {};
    const mutationFns: OfflineConfig["mutationFns"] = {};

    const entries = Object.entries(defs);

    for (const [name, definition] of entries) {
        const insert = definition.insert as InsertBinding<Row, unknown> | undefined;

        warnDuplicateTable(client, name);

        // Build the live-sync read path from the shared collection-options core
        // (same diff-into-channel + auto-index + scoped-resubscribe behavior).
        const { config, scope: scopeFunction } = lunoraCollectionOptions<Row>({
            client,
            getKey: definition.getKey,
            id: name,
            // `AnyDef` erases `list` to `any` (`TList = any`); it's a `FunctionReference` here.
            list: definition.list as FunctionReference,
            ...(definition.load === undefined ? {} : { load: definition.load }),
            onError: definition.onError,
            scopeBy: definition.scopeBy,
            shardKey: definition.shardKey,
        });

        collections[name] = createCollection<Row, string>(config);

        if (definition.scopeBy !== undefined) {
            scope[name] = scopeFunction;
        }

        if (insert) {
            mutationFns[name] = async ({ idempotencyKey, transaction }) => {
                const meta = transaction.metadata as WriteProvenance | undefined;
                // A scope-following write stamped with no shard was queued by an
                // older build, which sent every such write to the default shard.
                // Its row still names its real shard; its baseline, though, is the
                // default shard's cursor, which means nothing on that shard.
                const unrouted = meta !== undefined && meta.shardKey === undefined && definition.shardKey === undefined && definition.scopeBy !== undefined;

                for (const [mutationIndex, mutation] of transaction.mutations.entries()) {
                    const row = mutation.modified as unknown as Row;
                    // Replay under the executor's stable idempotency key (suffixed
                    // with the mutation's index so a batched transaction's writes
                    // stay distinct), NOT a fresh id minted per call: a
                    // committed-but-unacked write the outbox retries then resends the
                    // same `x-lunora-mutation-id` and the server dedupes it instead
                    // of inserting the row twice. Mirrors the reserved
                    // `__lunora_outbox__` handler, which replays under
                    // `meta.idempotencyKey`.
                    const mutationId = `${idempotencyKey}:${String(mutationIndex)}`;

                    // `shardKey` routes the write to the DO the collection's `list`
                    // subscription reads. The server derives no shard from args, so
                    // omitting it lands a `.shardBy()`'d collection's writes in the
                    // default shard — committed, ack'd, and invisible to the reader.
                    const shardKey = unrouted ? scopedShardKey(definition.scopeBy as string, row, "the queued row") : meta?.shardKey;

                    try {
                        if (meta?.oneShot) {
                            // Runs in the tick the action composed it, so the baseline the
                            // client samples now is the composing one, and the write is free
                            // to wait in the client's own queue while offline.
                            // eslint-disable-next-line no-await-in-loop -- sequential keeps the transaction's writes in order
                            await runOutboxMutation(async () =>
                                // Composed before this tab won the outbox, it can reach the sink after
                                // and be stored rather than sent: held until that write settles, or the
                                // transaction would complete and take its row off screen while offline.
                                sendAndAwaitOutboxWrite(mutationId, async () => client.mutation(insert.mutation, insert.toArgs(row), { mutationId, shardKey })),
                            );
                        } else {
                            assertVersionCurrent(client, meta);

                            // Re-checked per mutation, not once per transaction: a batched
                            // transaction awaits between its writes, which is exactly where a
                            // `setAuthToken` can slip in. Inside the try so the drop reaches
                            // `onWriteRejected` instead of rolling the row back in silence.
                            const send = async (replayCredential: ReplayCredential): Promise<unknown> =>
                                client.mutation(insert.mutation, insert.toArgs(row), {
                                    mutationId,
                                    // Pinned, never re-sampled — see `WriteProvenance.baselineSeq`.
                                    // `null` pins "composed with no baseline"; omitting the
                                    // option entirely would sample the current cursor instead.
                                    // eslint-disable-next-line unicorn/no-null -- `null` is the documented "pin no baseline" sentinel; `undefined` means "sample now"
                                    replayBaseline: unrouted ? null : (meta?.baselineSeq ?? null),
                                    // Sent with the bearer the verdict judged; under a cookie
                                    // session the worker also refuses the write if the cookie
                                    // now belongs to someone else.
                                    replayCredential,
                                    shardKey,
                                });

                            // eslint-disable-next-line no-await-in-loop -- sequential keeps the outbox's FIFO ordering
                            await replayHoldingCredential(mutationId, meta, send);
                        }
                    } catch (error) {
                        // A permanent rejection: the executor will roll the optimistic
                        // row back. Report it on the aggregate channel so a
                        // fire-and-forget caller still learns the write was dropped, then
                        // rethrow so the rollback proceeds. Transient errors retry, so
                        // only a terminal verdict is reported — except in a one-shot
                        // transaction, which nothing retries: its row is rolled back
                        // either way, so any failure is reported.
                        throw oneShotOrTerminalFailure(mutationId, error, meta?.oneShot === true, (terminal) => {
                            reportWriteRejected(options, { code: (terminal as Error & { code?: string }).code, collection: name, error: terminal, row });
                        });
                    }
                }
            };
        }
    }

    // Reserved replay handler for the unified outbox: a raw `client.mutation`
    // offline write delegated through `createExecutorOutboxSink` rides this
    // executor (one durable store) rather than the standalone `OfflineQueue`. It
    // carries no collection mutation — the target lives in `transaction.metadata`
    // — so we replay it by path and apply the same identity guard the queue path
    // uses: a write whose captured identity no longer matches the signed-in user
    // is dropped (NonRetriableError) instead of replaying as someone else.
    mutationFns[OUTBOX_MUTATION_FN_NAME] = async ({ transaction }) => {
        const meta = transaction.metadata as OutboxMutationMetadata | undefined;

        if (!meta) {
            return;
        }

        // The executor stored the write before running this; see `noteOutboxReplayStarted`.
        noteOutboxReplayStarted(meta);

        try {
            assertVersionCurrent(client, meta);

            // Replay under the *original* idempotency key (not a fresh one), so a
            // committed-but-unacked write that the executor retries is deduped by the
            // server instead of applied twice.
            const send = async (replayCredential: ReplayCredential): Promise<unknown> =>
                client.mutation({ __lunoraRef: meta.functionPath }, meta.args, {
                    mutationId: meta.idempotencyKey,
                    // Pinned, never re-sampled — see `WriteProvenance.baselineSeq`.
                    // eslint-disable-next-line unicorn/no-null -- `null` is the documented "pin no baseline" sentinel; `undefined` means "sample now"
                    replayBaseline: meta.baselineSeq ?? null,
                    // The id the write was queued under: an anonymous caller's dedup
                    // rows are keyed by it, and a per-session id changes on reload.
                    replayClientId: meta.clientId,
                    // Sent with the bearer the verdict above judged; under a cookie
                    // session the worker also refuses the write if the cookie now
                    // belongs to someone else.
                    replayCredential,
                    shardKey: meta.shardKey,
                });

            await replayHoldingCredential(meta.idempotencyKey, meta, send);

            // Committed: the predicted value it painted is now the server's, so
            // forget the rollback rather than leave it pinned for the session.
            takeOutboxRejection(meta.idempotencyKey);
        } catch (error) {
            // Covers the identity drop, a server-coded rejection from the replay, and
            // a failure the executor gives up on by itself: every terminal outcome is
            // rolled back and reported.
            const terminal = settleFailure(meta.idempotencyKey, error);

            if (terminal !== undefined) {
                // Permanent verdict — take the rejected write's optimistic value off
                // the screen. A transient failure falls through untouched: the
                // executor will retry it, and its prediction must survive until then.
                takeOutboxRejection(meta.idempotencyKey)?.();

                reportWriteRejected(options, {
                    code: (terminal as Error & { code?: string }).code,
                    // A raw outbox write targets a function, not a collection; the path
                    // is the only identifier it carries. No `row` — it rides the
                    // transport carrier, which holds no optimistic collection row.
                    collection: meta.functionPath,
                    error: terminal,
                });

                throw terminal;
            }

            throw error;
        }
    };

    // The transport carrier for outbox-routed raw writes (see
    // `createOutboxCarrier`): registered in the executor's collection registry
    // under the reserved key — so persisted transport transactions
    // serialize/deserialize across reloads — but NOT exposed on the returned
    // `collections` surface.
    const outboxCarrier = createOutboxCarrier();

    // With a key provider every persisted row is sealed. Without one `storage` stays unset, so the
    // executor keeps choosing and probing its own store exactly as before.
    const encryption = client.persistenceEncryption();
    const encryptedOutbox = encryption
        ? createEncryptedOutboxStorage({
              encryption,
              onStorageFailure: options.onStorageFailure,
              // The collection name is inside the ciphertext, so the storage key (`tx:<id>`) stands in for it.
              onUnreadable: (storageKey) => {
                  reportWriteRejected(options, {
                      code: "OFFLINE_DECRYPT_FAILED",
                      collection: storageKey,
                      error: new Error("offline write dropped: its stored record could not be decrypted"),
                  });
              },
          })
        : undefined;
    const executor = startOfflineExecutor({
        collections: { ...collections, [OUTBOX_MUTATION_FN_NAME]: outboxCarrier },
        mutationFns,
        onlineDetector: createOptimisticOnlineDetector(),
        ...encryptedOutbox,
        ...(options.onLeadershipChange ? { onLeadershipChange: options.onLeadershipChange } : {}),
        ...(options.onStorageFailure ? { onStorageFailure: options.onStorageFailure } : {}),
        // A persisted write whose target collection was removed/renamed in a deploy
        // hits an unregistered mutationFn. The executor drops it as a
        // NonRetriableError *before* our per-collection `mutationFns` catch runs, so
        // this hook is the only place to surface it on `onWriteRejected`.
        onUnknownMutationFn: (name: string, tx: OfflineTransaction) => {
            reportWriteRejected(options, {
                code: "UNKNOWN_MUTATION_FN",
                collection: name,
                error: new Error(`offline write dropped: mutation "${name}" no longer exists (removed or renamed in a deploy?)`),
                // Best-effort recovered row: the persisted `modified` shape isn't a
                // validated `Row`, and a batched transaction surfaces only its first
                // mutation's row. Enough to describe the dropped write to the user.
                row: tx.mutations[0]?.modified as Row | undefined,
            });
        },
    });

    // Let `createExecutorOutboxSink(executor)` find the carrier when it persists
    // a raw `client.mutation` offline write through this executor.
    registerOutboxCarrier(executor, outboxCarrier);
    registerOutboxUnstoredReporter(executor, (event) => {
        reportWriteRejected(options, event);
    });

    const actions: Record<string, (input: unknown) => { id: string; transaction: Transaction }> = {};

    for (const [name, definition] of entries) {
        const insert = definition.insert as InsertBinding<Row, unknown> | undefined;
        const collection = collections[name];

        if (!insert || !collection) {
            continue;
        }

        actions[name] = (input) => {
            // `safeRandomUUID` (from @tanstack/db) falls back to
            // `crypto.getRandomValues` when `crypto.randomUUID` is unavailable —
            // e.g. a plain-HTTP dev/LAN origin (non-secure context), where
            // `crypto.randomUUID` is undefined and a bare call would throw,
            // breaking every `db.actions.*` invocation.
            const id = safeRandomUUID();
            const row = insert.optimistic(input, id);
            // The shard the row lives in: an explicit `shardKey`, else — on a
            // `scopeBy` collection — the row's own scoped value (NOT the current
            // scope: a row for another channel belongs to that channel's shard).
            const shardKey =
                definition.shardKey ?? (definition.scopeBy === undefined ? undefined : scopedShardKey(definition.scopeBy, row, "the inserted row"));
            // Built from `createOfflineTransaction` rather than the executor's
            // `createOfflineAction`, which takes no `metadata`: the identity and
            // shard have to be captured HERE, while the issuing session is still
            // the current one. Both are persisted with the transaction and
            // restored with it, so a replay after a reload still knows them.
            // Captured HERE, with identity and shard, because this is the composing
            // moment — see `WriteProvenance.baselineSeq`.
            const version = writeVersionStamp(client);
            const metadata: WriteProvenance = {
                baselineSeq: client.currentBaseline(shardKey),
                identity: client.writeIdentityStamp(),
                // Read in the same tick as `createOfflineTransaction`, which branches on it.
                ...(executor.isOfflineEnabled ? {} : { oneShot: true }),
                shardKey,
                ...(version === undefined ? {} : { version }),
            };
            const offline = executor.createOfflineTransaction({ autoCommit: false, metadata, mutationFnName: name });
            const transaction = offline.mutate(() => {
                collection.insert(row);
            });

            // Commit explicitly (not via `autoCommit`, whose upstream failure
            // handler rethrows inside its own .catch — every terminal verdict
            // would surface as an unhandled rejection) and swallow the outcome:
            // retries are the executor's job, permanent drops are reported
            // through `onWriteRejected`, and the caller can still await the
            // returned `transaction`. Mirrors `createExecutorOutboxSink`.
            offline.commit().catch(() => undefined);

            return { id, transaction };
        };
    }

    return { actions, collections, executor, pendingCount: () => executor.getPendingCount(), scope } as unknown as LunoraDb<D>;
};

export type { CollectionDef, DefineCollectionsOptions, InsertBinding, LunoraDb, WriteRejectedEvent };
export { defineCollections };
