import type { LunoraErrorCodeInput } from "@lunora/errors";
import { stableWireKey } from "@lunora/wire";

import { awaitAnswer, beginAnswer } from "./subscription-answer";
import type { FunctionReference, QueryProvenance } from "./types";

export type SubscriptionCallback = (data: unknown) => void;

/**
 * The high-water marks a shape poke has now synced to the client: `checkpoint`
 * is the op-log cursor and `mutationId` the highest custom-mutator id the server
 * echoed for this client. A `@lunora/db` collection feeds these into its
 * checkpoint registry to drop optimistic overlays once the server's authoritative
 * rows have landed.
 */
export interface SyncWatermark {
    checkpoint?: number;
    mutationId?: number;

    /**
     * `true` only on the checkpoint a `data`/`delta` frame fires immediately
     * before that same frame's rowset callback — i.e. the one checkpoint whose
     * `mutationId` describes rows that are about to arrive.
     *
     * A `settled` frame (and a cross-tab `subscription-settled` relay) fires a
     * checkpoint with NO matching rowset, because the server suppressed a data
     * frame whose value didn't change. A consumer that stashes `mutationId` for
     * the next rowset to consume — `@lunora/db`'s `pendingFrameWatermark` — must
     * not stash those, or the value sits until some later unstamped frame eats
     * it and the checkpoint gate resolves at a stale watermark instead of
     * falling back to the RPC-ack compensator.
     */
    rowsFollow?: boolean;
}

/** A subscription-scoped error the server pushed for this subscription id. */
export interface SubscriptionError {
    /**
     * The coded reason, when the frame carried one. `LunoraErrorCodeInput`, not
     * `LunoraErrorCode`: the catalog codes autocomplete for a consumer branching
     * on this (the shard sends `BAD_SUBSCRIPTION_ARGS`, `TOO_MANY_SUBSCRIPTIONS`,
     * `SUBSCRIPTION_PERSIST_FAILED`, …; the client itself adds
     * `WIRE_DECODE_FAILED` for a frame `decodeWire` refuses), but this value is
     * read verbatim off the wire and nothing validates it against the catalog,
     * so narrowing it to `LunoraErrorCode` would be a lie a newer server tells.
     */
    code?: LunoraErrorCodeInput;
    /** The error's structured `data` (a retry hint, the fields a form should flag), decoded, when the frame carried it. */
    data?: unknown;
    /** Link to the code's section of the error reference, when the frame carried one. */
    docsUrl?: string;
    /** The actionable fix text (Markdown), when the frame carried one. */
    hint?: string | string[];
    message: string;
    /** The client-visible explanation of the cause, when the frame carried one. */
    why?: string;
}

export type SubscriptionErrorCallback = (error: SubscriptionError) => void;

/** One server answer to a live query: `ok` is `false` for a refusal, or an answer this client could not apply. */
export interface SubscriptionAnswer {
    readonly ok: boolean;
}

export type SubscriptionAnswerCallback = (result: SubscriptionAnswer) => void;

/**
 * One active per-call optimistic transform layered onto a subscription. The
 * displayed value is the authoritative {@link SubscriptionState.serverBase}
 * folded through every layer's `transform`, in order — so an incoming server
 * frame re-folds the still-pending layers onto the new base (rebasing) instead
 * of clobbering them. A layer is dropped — gaplessly — once a `data`/`delta`
 * frame whose `cursor >= commitCursor` arrives (its write is now reflected in
 * `serverBase`); `commitCursor` is the CDC cursor the server echoed on the
 * mutation's response, and stays `undefined` while the write is still queued/
 * in-flight (so the overlay survives unrelated deltas until confirmed).
 */
export interface OptimisticLayer {
    /**
     * Where this write's RPC resolved in the process-wide acknowledgement order
     * (see `acknowledgementMark`); `undefined` until confirmed. A polled snapshot
     * carries no cursor, so this is what lets it drop the layer instead.
     */
    acknowledgedAt?: number;
    /** The committed CDC cursor (from the mutation response); `undefined` until confirmed. */
    commitCursor?: number;
    readonly id: symbol;
    readonly transform: (current: unknown) => unknown;
}

export interface SubscriptionState {
    /**
     * Where this subscription's `subscribe` frame stands on the current socket:
     * none outstanding (`"idle"`), sent and not yet answered (`"inflight"`, so a
     * second subscriber joins it instead of sending another), or acknowledged by
     * the server (`"acked"`). Written only through {@link setSubscriptionAck}.
     */
    ack: "acked" | "idle" | "inflight";
    /** Told of every server answer, a value that did not change included: see `beginAnswer`. */
    readonly answerCallbacks: Set<SubscriptionAnswerCallback>;

    readonly args: Record<string, unknown>;

    /**
     * Stable wire-key of `args` (`stableWireKey`), computed once at subscribe
     * time. Cached so the optimistic-update fan-out can compare against a
     * mutation's args key without re-serializing every subscription's args on
     * every mutation.
     */
    readonly argsKey: string;

    /**
     * Set by `LunoraClient.resnapshot` until the snapshot it asked for is committed: the
     * held `lastValue` is known to be stale, so a subscriber that joins meanwhile is not handed
     * it and waits for the fresh value. Subscribers already holding it keep it until then.
     */
    awaitingSnapshot?: boolean;

    /**
     * Set when the committed base is missing rows the server has confirmed: a held run was discarded
     * or a row change was refused. Deltas and settled frames wait until a `data` frame commits or a
     * `resume` from before the gap applies. Kept apart from `awaitingSnapshot`, which a failure clears
     * to release joiners, so a failure cannot reopen the gate.
     */
    baseIncomplete?: boolean;

    /**
     * When the read-cache entry that seeded `serverBase` was written (epoch millis). Meaningful
     * only while the value is unconfirmed; absent when nothing seeded it or the seed has no stamp.
     */
    cachedAt?: number;

    readonly callbacks: Set<SubscriptionCallback>;

    /**
     * Notified when a `settled` frame advances this subscription's watermark — a
     * write touched the subscription's tables but the result was byte-identical,
     * so the server suppressed the data frame. A `@lunora/db` list collection
     * uses this to drop the optimistic overlay for the confirmed write.
     *
     * A SET (not a single slot) because `SubscriptionState` is SHARED across
     * every subscriber to the same `(fn, args, shardKey)`: a `@lunora/db`
     * collection may subscribe to a query a plain `useQuery` already opened, so
     * each subscriber registers its own callback (mirroring `callbacks` /
     * `errorCallbacks`) and a `settled` frame fans out to all of them. Plain
     * `useQuery` consumers register nothing, leaving the set empty.
     */
    readonly checkpointCallbacks: Set<(watermark: SyncWatermark) => void>;

    /**
     * Whether a server frame has answered this subscription: a committed `data` frame (a polled
     * or leader-relayed one included) or a `resume`. `ack` is no evidence, a bare `ack` and a
     * mirrored `settled` set it without delivering anything. Not cleared by a plain reconnect,
     * which only re-arms the subscribe. Read only while a value is held (`serverBase` says whether
     * one is), so a blank need not clear it; a cache seed and a cold reconnect reset it.
     */
    confirmed?: boolean;
    /** Notified when the server rejects this subscription (e.g. admin auth). */
    readonly errorCallbacks: Set<SubscriptionErrorCallback>;

    readonly fn: FunctionReference;

    readonly id: string;

    /**
     * How long (ms) the subscription stays open after its last consumer detaches: the longest window
     * any consumer asked for, a consumer that named none counting as the client's default. Unset
     * until a consumer attaches.
     */
    keepWarmMs?: number;

    /**
     * The `ok` of the last answer on the query's current connection, for a subscriber that joins after it. Written by
     * `subscription-answer.ts` only.
     */
    lastAnswer?: boolean;

    /**
     * The highest custom-mutator `mutationId` from this client the server has
     * applied, captured from the last `settled` frame (the suppressed-list-frame
     * watermark). Forwarded to {@link SubscriptionState.checkpointCallbacks}.
     * Absent until a `settled` frame arrives.
     */
    lastMutationId?: number;

    /** Last known value, used to short-circuit `useQuery`-style consumers. */
    lastValue: unknown;

    /** How many of its subscribers opted into the local replica (`mirror`): the replica holds the query's table while any does. */
    mirrors?: number;

    /**
     * Active per-call optimistic layers, in application order (see
     * {@link OptimisticLayer}). Empty for subscriptions with no pending per-call
     * optimistic write — the common case, where `lastValue` tracks `serverBase`
     * exactly and behaviour is identical to a plain server-value assignment.
     */
    optimisticLayers: OptimisticLayer[];

    /**
     * The merged value of a delta run whose final, cursor-carrying frame has not
     * arrived yet. Held aside so a run of k frames commits, notifies and
     * broadcasts once. Dropped when a snapshot, a `resume`, or a new socket
     * supersedes the run.
     */
    pendingDeltaRun?: { payload: unknown };

    /** The last provenance emitted, so a listener hears only a change and a derivation can reuse the object. */
    provenance?: QueryProvenance;

    /** Listeners for {@link QueryProvenance}, one per `subscribe` that asked, each with the last status it was told. */
    readonly provenanceCallbacks: Map<(provenance: QueryProvenance) => void, QueryProvenance | undefined>;

    /**
     * Set when an error was fanned since the last value. The adapters drop their data on an error and
     * take it back only from a value callback, so the next snapshot is delivered even when it equals
     * `lastValue`, which structural sharing makes the same object.
     */
    redeliverValue?: boolean;

    /**
     * The refusal the server answered this subscription with, handed to a subscriber
     * that joins later: the state is already `"acked"`, so no frame goes out and no
     * value will come. Kept until the subscription is re-armed or a value lands.
     */
    refusal?: SubscriptionError;

    /**
     * Bumped each time the identity whose layers this subscription carried is
     * signed out, so a value fan already under way can stop handing out that
     * identity's value (see `notifySubscription`). Absent until the first one.
     */
    retirements?: number;

    /**
     * The authoritative server value the optimistic layers fold onto — the value
     * with NO optimistic overlay. Tracks `lastValue` exactly whenever no layers
     * are active; diverges only while a per-call optimistic write is pending. A
     * server frame updates this (and re-folds the layers); the durable read cache
     * persists this, never the optimistic overlay.
     */
    serverBase: unknown;

    /**
     * Set when a full data frame was committed, so a result that is itself `undefined` still counts as a value this
     * subscription holds. `serverBase` alone cannot say: `undefined` there also means nothing has arrived.
     */
    serverBaseCommitted?: boolean;

    /**
     * Fingerprint of the claims the value and cursor were read under, as the shard announced it; replayed
     * as `sinceClaims` so the server resumes only when the socket's claims are still those. Absent when the
     * shard announced none, which the server treats as a mismatch (a full snapshot).
     */
    serverClaims?: string;

    /**
     * The `__cdc_log` high-watermark (`cursor`) the `lastValue` reflects,
     * captured from the last `data`/`delta`/`resume` frame. Persisted to the
     * durable read cache and replayed as `sinceSeq` on reconnect so the server
     * can resume instead of re-snapshotting (Pillar 1b/2). Absent until the
     * first cursor-stamped frame arrives.
     */
    serverCursor?: number;

    /**
     * The CDC `epoch` token the `serverCursor` belongs to, captured from the
     * same frame. Replayed as `sinceEpoch` on reconnect so the server resumes
     * only when the client is still on the same changelog timeline — a reset or
     * recycled shard advertises a new epoch, forcing a fresh snapshot. Absent
     * until the first epoch-stamped frame arrives.
     */
    serverEpoch?: string;
    readonly shardKey?: string;

    /**
     * Whether a poll or the leader tab has delivered a value for this subscription on the
     * CURRENT connection. A polling connection and a follower tab see no server `ack`, so this
     * is their only evidence of an answer, and `serverBase` cannot stand in for it: a hydrated
     * cache sets that before anything has arrived. A WebSocket never sets it, `acked` is its
     * evidence.
     */
    valueReceived: boolean;

    /**
     * The wire-encoded form of `args`, computed once at `subscribe` time (so an
     * unsupported value fails loud at the call site, not inside a reconnect's
     * open handler). Sent on every `subscribe` frame — identical to `args` for
     * pure JSON, tagged tokens for `bigint`/`Date`/bytes/… (the shard
     * `decodeWire`s them at its subscribe entry point).
     *
     * A SNAPSHOT, not a view: `args` is the caller's own object, retained by
     * reference and never copied, so a caller that mutates it after subscribing
     * would otherwise poison every later resubscribe. `encodeWire` rebuilds
     * every container, so this copy is immune to that.
     */
    readonly wireArgs: Record<string, unknown>;
}

/**
 * Active subscription registry. The client keys subscriptions by
 * `(functionPath, stableWireKey(args), shardKey)` so duplicate calls share a
 * single server-side registration. Args are stably encoded (keys sorted at every
 * depth) so two structurally-equal arg records constructed with a different key
 * order (`{ a, b }` vs `{ b, a }`) collapse to the same key instead of leaking a
 * duplicate subscription. Encoding the args' **wire form** keeps the key
 * byte-identical for pure-JSON args while giving wire-typed args (`bigint`,
 * `Date`, bytes, …) distinct stable tokens instead of a throw.
 */
export class SubscriptionRegistry {
    public static key(functionPath: string, args: Record<string, unknown>, shardKey?: string): string {
        return `${functionPath}::${stableWireKey(args)}::${shardKey ?? ""}`;
    }

    /**
     * The registry key of an already-registered state, from its cached
     * {@link SubscriptionState.argsKey}. Re-deriving it from `state.args` would
     * re-read the caller's own (mutable) args object, so a caller that mutated
     * its args after subscribing would compute a DIFFERENT key on unsubscribe
     * and leak the registration forever.
     */
    public static keyOf(state: SubscriptionState): string {
        return `${state.fn.__lunoraRef}::${state.argsKey}::${state.shardKey ?? ""}`;
    }

    private readonly byKey = new Map<string, SubscriptionState>();

    private readonly byId = new Map<string, SubscriptionState>();

    public get(key: string): SubscriptionState | undefined {
        return this.byKey.get(key);
    }

    public getById(id: string): SubscriptionState | undefined {
        return this.byId.get(id);
    }

    public add(state: SubscriptionState): void {
        this.byKey.set(SubscriptionRegistry.keyOf(state), state);
        this.byId.set(state.id, state);
    }

    public remove(state: SubscriptionState): void {
        const key = SubscriptionRegistry.keyOf(state);

        // Identity-checked: only evict the `byKey` slot when it still maps to
        // THIS state. After a server `complete` removed S1, a fresh subscription
        // (S2) under the same (fn, args, shardKey) may have re-claimed the slot;
        // a late unsubscribe of S1 must not delete S2's slot (which would hide S2
        // from `subscribe()`'s dedup and the optimistic keyed lookup even though
        // it keeps receiving frames via `byId`).
        if (this.byKey.get(key) === state) {
            this.byKey.delete(key);
        }

        this.byId.delete(state.id);
    }

    public all(): SubscriptionState[] {
        return [...this.byKey.values()];
    }

    /**
     * Drop every registration. Terminal — used by `LunoraClient.close()`, whose
     * whole point is to release the callback closures each {@link SubscriptionState}
     * holds (`callbacks`, `errorCallbacks`, `checkpointCallbacks` — React state
     * setters and `@lunora/db` collection closures), which otherwise outlive the
     * closed client for as long as the client object is reachable. An answer still
     * being reported (its `onError` closed the client) reads `answerCallbacks`, so
     * that set is emptied too.
     */
    public clear(): void {
        for (const state of this.byId.values()) {
            state.answerCallbacks.clear();
        }

        this.byKey.clear();
        this.byId.clear();
    }
}

/**
 * Move `state`'s {@link SubscriptionState.ack} to `next`. The one writer of the
 * field, shared by the client and the cross-tab leadership hooks.
 */
export const setSubscriptionAck = (state: SubscriptionState, next: SubscriptionState["ack"]): void => {
    // eslint-disable-next-line no-param-reassign -- the shared subscription state is advanced in place
    state.ack = next;
    // eslint-disable-next-line no-param-reassign -- a re-armed subscription no longer holds the refusal it was answered with
    state.refusal = undefined;

    if (next !== "acked") {
        awaitAnswer(state);
    }
};

/**
 * Stand `state`'s outstanding `subscribe` frame down without an answer, so the
 * next `subscribe` may send again. An acknowledged subscription stays acknowledged.
 */
export const releaseSubscribeFrame = (state: SubscriptionState): void => {
    if (state.ack === "inflight") {
        setSubscriptionAck(state, "idle");
    }
};

/**
 * Wrap a subscriber's callback in a fresh closure, so registering it in a
 * `Set` gives THIS subscriber its own slot.
 *
 * Registering the caller's own function directly deduped two consumers that
 * passed the SAME reference — a module-level handler, a `useCallback`-stable
 * one — down to a single Set entry, so the first `unsubscribe()` emptied the
 * set and tore the shared registration out from under the second consumer.
 * Passes `undefined` through so an unset `onError`/`onCheckpoint` stays unset.
 */
export function wrapSubscriber<A>(callback: (argument: A) => void): (argument: A) => void;

export function wrapSubscriber<A>(callback: ((argument: A) => void) | undefined): ((argument: A) => void) | undefined;

export function wrapSubscriber<A>(callback: ((argument: A) => void) | undefined): ((argument: A) => void) | undefined {
    if (callback === undefined) {
        return undefined;
    }

    return (argument: A): void => {
        callback(argument);
    };
}

/** Fan an error out to every registered `onError` callback, swallowing throws so one bad listener can't starve the rest. */
export const fanSubscriptionError = (callbacks: Iterable<SubscriptionErrorCallback>, error: SubscriptionError): void => {
    // A copy: a callback that subscribes again joins the set and is handed the refusal on joining, not a second time here.
    const snapshot = [...callbacks];

    for (const errorCallback of snapshot) {
        try {
            errorCallback(error);
        } catch {
            /* user callback threw — ignore */
        }
    }
};

/**
 * Whether the next value is owed to every subscriber even when it equals `lastValue`: a joiner held off by
 * `awaitingSnapshot` has none yet, and a subscriber told of an error has dropped its own.
 */
export const owesValue = (state: SubscriptionState): boolean => state.awaitingSnapshot === true || state.redeliverValue === true;

/** When `owed`, forget the value the subscribers are known not to hold, so the next refold fans it to them again. */
export const settleOwedValue = (state: SubscriptionState, owed: boolean): void => {
    if (owed) {
        /* eslint-disable no-param-reassign -- the shared subscription's own state */
        state.redeliverValue = false;
        state.lastValue = undefined;
        /* eslint-enable no-param-reassign */
    }
};

/**
 * Report a subscription's failure to its subscribers. A snapshot `resnapshot` was waiting on
 * will not come now, so a subscriber that joins afterwards is handed the held value again
 * rather than waiting for nothing.
 */
export const failSubscription = (state: SubscriptionState, error: SubscriptionError): void => {
    // eslint-disable-next-line no-param-reassign -- the flag is the shared subscription's own state
    state.awaitingSnapshot = false;
    // eslint-disable-next-line no-param-reassign -- the flag is the shared subscription's own state
    state.redeliverValue = true;

    const report = beginAnswer(state, false);

    fanSubscriptionError(state.errorCallbacks, error);
    report();
};

/**
 * Hand a late subscriber the refusal the subscription was answered with: a refused query sends no
 * frame for a joiner, so this is the only answer it will get. A value held from before the refusal is
 * replayed too, as the subscribers already present saw it, and does not stand in for the refusal.
 */
export const replaySubscriptionRefusal = (state: SubscriptionState, errorCallback: SubscriptionErrorCallback | undefined): void => {
    if (errorCallback === undefined || state.refusal === undefined) {
        return;
    }

    try {
        errorCallback(state.refusal);
    } catch {
        /* user callback threw — ignore */
    }
};
