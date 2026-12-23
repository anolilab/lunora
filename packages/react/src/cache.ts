import type { FunctionReference, LunoraClient, SubscriptionAnswerCallback, SubscriptionErrorCallback, Unsubscribe } from "@lunora/client";
import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";
import { replaceEqualDeep } from "@tanstack/react-query";

import { isPlainObject } from "../../../shared/is-plain-object";
import { ID_FIELD } from "../../../shared/page-result";
import { keyHash } from "./query-key";

/**
 * Per-key bookkeeping: a single WS subscription is shared across every hook
 * that observes the same `queryKey`, and closed on the last `detach()`.
 */
interface RegistryEntry {
    /**
     * Every QueryClient attached to this key, counted by attach. A push lands in
     * each of them, and a client leaves the map when its count reaches zero, so
     * an empty map is the last detach.
     */
    clients: Map<QueryClient, number>;

    /**
     * Per-consumer error sinks. One shared subscription serves every hook on the
     * key, so a server-pushed subscription error fans out to whichever consumers
     * asked for one — read live at fire time, so a consumer that attached after
     * the subscription opened still hears about it.
     */
    errorCallbacks: Set<SubscriptionErrorCallback>;
    /** WS unsubscribe handle, set on first successful attach. */
    unsubscribe: Unsubscribe | undefined;
}

/**
 * Take a query's value off screen.
 *
 * `setQueryData(key, undefined)` cannot do this: TanStack v5 ignores an
 * `undefined` update, so the previous value stays cached, and with
 * `staleTime: Infinity` nothing refetches it. The client pushes `undefined` when
 * it blanks a subscription, most importantly when a sign-out or user switch
 * retires the previous user's session, so ignoring it kept that user's rows on
 * screen for the next one.
 *
 * Not `resetQueries` either: a reset restores the query's initial state, which
 * is the previous identity's hydrated cache value when `initialData` seeded it.
 * A snapshot still in flight is cancelled too: it was requested under the
 * credential that just went away.
 */
const blankQuery = (query: Query | undefined): void => {
    if (query === undefined) {
        return;
    }

    // Never rejects: `cancel` swallows the fetch's own cancellation error.
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- fire-and-forget: the promise only settles the cancelled fetch
    query.cancel({ silent: true });

    // eslint-disable-next-line unicorn/no-null -- TanStack's `QueryState.error` is `TError | null`; `null` is its "no error" value
    query.setState({ ...query.state, data: undefined, dataUpdatedAt: 0, error: null, fetchStatus: "idle", status: "pending" });
};

/**
 * What the subscription has delivered since it opened or last blanked.
 *
 * `pushed` carries the last defined push, which lets a client whose own cache
 * lost the entry be re-seeded without waiting for a push that may never come.
 * `errored` means it errored before its first defined value: a `queryFn` that
 * runs after that error (the hydration gate held it) has no settle left to wait
 * for, so it goes straight to HTTP.
 */
type LiveState = { readonly status: "errored" | "idle" } | { readonly status: "pushed"; readonly value: unknown };

const IDLE: LiveState = { status: "idle" };

/** A document row: compared whole, never merged field by field, so the query ends up holding the client's own row objects. */
const isRow = (value: unknown): boolean => isPlainObject(value) && typeof value[ID_FIELD] === "string";

/**
 * The `structuralSharing` of every Lunora live query.
 *
 * The client decodes each pushed snapshot against the one before it and keeps the object of every row that did not
 * change, even one that moved. TanStack's default pairs array items by position, so after a row was inserted ahead of
 * the others it compared each row with its predecessor and built a copy of every one, and each memoised row
 * re-rendered. This walks arrays and plain wrappers by position too, but takes a row as a whole: the previous row when
 * it is deep-equal to the one at the same position, otherwise the new row as it came, which is the client's object
 * when the client kept it. A value the client did not share (an HTTP snapshot, an optimistic overlay, a follower tab's
 * relayed copy) still keeps every row that did not change in place.
 */
const keepClientSharing = (previous: unknown, next: unknown): unknown => {
    if (previous === next) {
        return previous;
    }

    if (Array.isArray(previous) && Array.isArray(next)) {
        let unchanged = previous.length === next.length;
        const merged = next.map((item: unknown, index) => {
            const shared = keepClientSharing(previous[index], item);

            unchanged &&= shared === previous[index];

            return shared;
        });

        return unchanged ? previous : merged;
    }

    if (isPlainObject(previous) && isPlainObject(next) && !isRow(next)) {
        const keys = Object.keys(next);
        let unchanged = keys.length === Object.keys(previous).length;
        // `fromEntries` defines each key as a field, so a parsed `__proto__` key never becomes the prototype.
        const merged = Object.fromEntries(
            keys.map((key) => {
                const held = Object.hasOwn(previous, key);
                const shared = keepClientSharing(held ? previous[key] : undefined, next[key]);

                unchanged &&= held && shared === previous[key];

                return [key, shared];
            }),
        );

        return unchanged ? previous : merged;
    }

    return replaceEqualDeep(previous, next) === previous ? previous : next;
};

/**
 * A key's live state plus the `queryFn`s waiting for its first value. Created
 * on demand from either side: `useQuery` can attach (and even receive its first
 * push) before its `queryFn` runs while the hydration gate holds the fetch, and
 * the paginated core runs its `queryFn` before it attaches.
 */
interface LiveValue {
    state: LiveState;
    /** Settled with `true` on the first defined push, `false` when the subscription errors before one. */
    readonly waiters: Set<(pushed: boolean) => void>;
}

/** Settle every `queryFn` waiting on `live`'s first value. */
const settle = (live: LiveValue, pushed: boolean): void => {
    for (const waiter of live.waiters) {
        waiter(pushed);
    }

    live.waiters.clear();
};

interface LiveValueOptions<T> {
    /** The HTTP query, run when nothing can push or the push does not come. */
    fetch: () => Promise<T>;

    /** The shard the subscription lives on, whose socket decides whether a push can come. */
    shardKey?: string;

    /**
     * Whether to wait for the subscription's first push before fetching. `false`
     * where no subscription will attach in time, as for a suspended component,
     * which never commits the effect that attaches one.
     */
    waitForPush?: boolean;
}

/**
 * How long a `queryFn` waits for the subscription's first push before it fetches
 * over HTTP instead. Bounds the wait when the client cannot tell that nothing
 * will push, such as a socket that accepts the upgrade and then stays silent.
 */
const PUSH_WAIT_TIMEOUT_MS = 10_000;

/**
 * Wait for `live`'s next settle: `true` on a defined push, `false` when the
 * subscription errored first, nothing pushed within {@link PUSH_WAIT_TIMEOUT_MS},
 * or `watch` calls its `giveUp` (a push can no longer come). Rejects when
 * `signal` aborts, including one aborted before the call.
 */
const nextPush = async (live: LiveValue, signal: AbortSignal, watch: (giveUp: () => void) => Unsubscribe): Promise<boolean> =>
    new Promise<boolean>((resolve, reject) => {
        if (signal.aborted) {
            reject(signal.reason as Error);

            return;
        }

        let timer: ReturnType<typeof setTimeout> | undefined;
        let unwatch: Unsubscribe | undefined;
        const finish = (): void => {
            clearTimeout(timer);
            unwatch?.();
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- the waiter and the abort listener each remove the other
            live.waiters.delete(waiter);
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- the waiter and the abort listener each remove the other
            signal.removeEventListener("abort", onAbort);
        };
        const onAbort = (): void => {
            finish();
            reject(signal.reason as Error);
        };
        const waiter = (pushed: boolean): void => {
            finish();
            resolve(pushed);
        };

        timer = setTimeout(() => {
            waiter(false);
        }, PUSH_WAIT_TIMEOUT_MS);
        live.waiters.add(waiter);
        signal.addEventListener("abort", onAbort, { once: true });
        unwatch = watch(() => {
            waiter(false);
        });

        // `watch` may give up synchronously, before its unsubscribe existed to release.
        if (!live.waiters.has(waiter)) {
            unwatch();
        }
    });

/**
 * Per-client subscription dedup layer that sits *next to* TanStack Query.
 *
 * Where the old `QueryCache` owned both the data *and* the subscription
 * lifecycle, this adapter only owns the subscription side: data lives in the
 * TanStack {@link QueryClient}. The flow on every push is
 * `client.subscribe(fn, args, value => qc.setQueryData(queryKey, value))`.
 *
 * Every hook that mounts a `useQuery({queryKey: lunoraQueryKey(fn, args, shard)})`
 * also calls `registry.attach(qc, queryKey, fn, args, shardKey)`; the registry
 * dedupes by hashed queryKey so two components observing the same query open a
 * single WS subscription. On the last `detach()` the subscription is closed.
 *
 * `client.subscribe` is NOT caught here. A missing WebSocket does not throw —
 * `ensureSocket` returns silently and the subscription simply stays unfed — so
 * the only throws reachable are a closed client and args the wire codec cannot
 * encode. Both are programming errors that no amount of retrying fixes, and the
 * 5s `invalidateQueries` loop that used to swallow them just hid the stack
 * behind a silently-degraded query.
 */
class LunoraSubscriptionRegistry {
    private readonly entries = new Map<string, RegistryEntry>();

    /** Live state per key (see `liveValue`). */
    private readonly live = new Map<string, LiveValue>();

    /** Query clients cleared on each identity change (see `clearOnIdentityChange`). */
    private readonly identityWatched = new Set<QueryClient>();

    /** Whether the single `onIdentityChange` listener is registered. */
    private listening = false;

    public constructor(private readonly client: LunoraClient) {}

    /**
     * Whether any consumer still holds the subscription for `queryKey`.
     *
     * Read by {@link file://./use-paginated-core.ts} after its own `detach()`:
     * that hook owns its cache entries' whole lifecycle (it has no TanStack
     * observer, so it pins them against gc and removes them by hand), and it
     * must not remove an entry a sibling hook on the same page range is still
     * being fed through.
     */
    public hasConsumers(queryKey: QueryKey): boolean {
        return this.entries.has(keyHash(queryKey));
    }

    /**
     * The `queryFn` every hook here shares: resolve from the subscription that
     * feeds `queryKey` instead of running the query a second time over HTTP.
     * The server seeds a subscription with a full snapshot as its first frame,
     * so a mount pays for one execution, not an HTTP snapshot plus that seed —
     * and since the value IS the newest push, no older snapshot can land on top
     * of it.
     *
     * Returns the value already pushed when the subscription is live, else
     * waits for its first defined push. `fetch` (the HTTP query) runs instead
     * when nothing can push — no `WebSocket` implementation, server
     * rendering, where no effect ever attaches, or a `crossTabSync` tab that
     * is not the leader and so has no socket — or when the subscription
     * errors before its first value; a push that lands while that fallback is
     * in flight wins over its result.
     *
     * `signal` is TanStack's abort signal. Reading it makes TanStack cancel
     * (and revert) the fetch when the last observer unmounts rather than leave
     * it hanging on a push that may never come, so a remount waits afresh.
     */
    public async liveValue<T>(queryClient: QueryClient, queryKey: QueryKey, signal: AbortSignal, options: LiveValueOptions<T>): Promise<T> {
        const { fetch, shardKey, waitForPush = true } = options;

        if (!("window" in globalThis) || this.client.getWebSocketImpl() === undefined) {
            return fetch();
        }

        const key = keyHash(queryKey);
        const live = this.liveFor(key);
        // Read back, not handed through the waiter: a frame processed before this
        // continuation runs is newer still. And a push alone is not enough — an
        // identity change blanks the entry directly (`clearQueries`) ahead of the
        // client's own blank push, so a blank entry waits for the next push.
        const current = live.state.status === "pushed" ? (queryClient.getQueryData<T>(queryKey) ?? (live.state.value as T | undefined)) : undefined;

        if (current !== undefined) {
            return current;
        }

        // ponytail: a cross-tab follower cannot tell whether the leader holds this
        // query, so it pays one HTTP snapshot per mount, as does a lone tab still
        // inside its first `leaderTimeout`; a relayed push still wins below.
        // A socket that has already failed to open will not push either: on a blocked
        // network, waiting would hold every newly mounted key empty for the full bound.
        if (waitForPush && live.state.status !== "errored" && !this.client.isCrossTabFollower() && this.client.expectsPush({ shardKey })) {
            let pushed: boolean;

            try {
                pushed = await nextPush(live, signal, (giveUp) =>
                    this.client.onConnectionStatus(() => {
                        if (!this.client.expectsPush({ shardKey })) {
                            giveUp();
                        }
                    }),
                );
            } finally {
                // A wait for a key nothing subscribes to (it unmounted, or never
                // attached) would otherwise leave its state behind for good.
                this.forgetIdleLive(key);
            }

            if (pushed) {
                return this.liveValue(queryClient, queryKey, signal, options);
            }
        }

        // Every push replaces `live.state`, so a different object afterwards means one landed during the fetch.
        const stateBeforeFetch = live.state;
        let snapshot: T;

        try {
            snapshot = await fetch();
        } finally {
            // A render that suspended on this fetch may never commit, so no subscription attaches to
            // take the state over; dynamic keys would pile up here.
            this.forgetIdleLive(key);
        }

        // A push that landed during the fetch wins, `null` included: `??` would read a pushed null as missing.
        // It reaches `queryClient`'s cache only when `queryClient` is attached; a suspended fetch is not yet,
        // so the push fed to the clients that are is read from `live`.
        if (live.state !== stateBeforeFetch && live.state.status === "pushed") {
            const cached = queryClient.getQueryData<T>(queryKey);

            if (cached !== undefined) {
                return cached;
            }

            return live.state.value as T;
        }

        return snapshot;
    }

    /**
     * Clear `queryClient`'s `["lunora", …]` entries whenever the client retires
     * the previous identity's session (see `LunoraClient.onIdentityChange`).
     * Idempotent per `QueryClient`, and never unsubscribed: an app can keep its
     * `QueryClient` across an unmounted `LunoraProvider`, and a sign-out in that
     * window must still clear it. The listener lives as long as the client
     * (`close()` releases it).
     *
     * The client blanks only the subscriptions still open. An entry kept for an
     * unmounted query (the 5-minute `gcTime`) hears nothing, and a remount would
     * render it with no refetch (`staleTime: Infinity`), showing the previous
     * user's rows to the next one. Entries nothing uses are removed; entries
     * still in use (an observer, or a hook fed through this registry) are blanked
     * so their observers stay attached.
     */
    public clearOnIdentityChange(queryClient: QueryClient): void {
        this.listenForIdentityChange();
        this.identityWatched.add(queryClient);
    }

    /**
     * Stop clearing `queryClient` on this client's identity changes — for when
     * a provider hands `queryClient` to a different client, whose own identity
     * changes then govern it.
     */
    public stopClearingOnIdentityChange(queryClient: QueryClient): void {
        this.identityWatched.delete(queryClient);
    }

    /**
     * `useSyncExternalStore` subscribe for the client's `identityEpoch()`:
     * registers the clearing listener first, so the previous identity's cached
     * rows are gone by the time `onChange` re-renders.
     */
    public readonly subscribeIdentityEpoch = (onChange: () => void): Unsubscribe => {
        this.listenForIdentityChange();

        return this.client.onIdentityChange(onChange);
    };

    /**
     * Register the one `onIdentityChange` listener that clears every watched
     * `QueryClient`. Idempotent. Call it before registering any listener that
     * re-renders from the cache: listeners fire in insertion order, so this one
     * must run first.
     */
    public listenForIdentityChange(): void {
        if (this.listening) {
            return;
        }

        this.listening = true;

        this.client.onIdentityChange(() => {
            for (const queryClient of this.identityWatched) {
                this.clearQueries(queryClient);
            }
        });
    }

    /**
     * Take every `["lunora", …]` entry in `queryClient` off screen: entries
     * nothing uses are removed, entries still in use (an observer, or a hook fed
     * through this registry) are blanked so their observers stay attached.
     */
    public clearQueries(queryClient: QueryClient): void {
        const cache = queryClient.getQueryCache();

        for (const query of cache.findAll({ queryKey: ["lunora"] })) {
            // Blanked either way: an observer's `placeholderData` can still hold
            // a removed query, and must find nothing in it.
            blankQuery(query);

            if (query.getObserversCount() === 0 && !this.hasConsumers(query.queryKey)) {
                cache.remove(query);
            }
        }
    }

    /**
     * Attach a consumer to the live subscription for `queryKey`. The first
     * attach opens the underlying WS subscription; subsequent attaches reuse
     * it (refcount-bumped). Returns the detach function — call it exactly once
     * per attach.
     */
    public attach(
        queryClient: QueryClient,
        queryKey: QueryKey,
        function_: FunctionReference,
        args: Record<string, unknown>,
        shardKey: string | undefined,
        options: { keepWarmMs?: number; onAnswered?: SubscriptionAnswerCallback; onError?: SubscriptionErrorCallback } = {},
    ): () => void {
        const key = keyHash(queryKey);
        let entry = this.entries.get(key);
        const isOpening = entry === undefined;

        // Single-shot guard: a second call of THIS detach must be a genuine
        // no-op. Without it, a stale second call re-reads `entries.get(key)` and
        // would decrement whatever entry now lives under the hash — possibly a
        // DIFFERENT consumer's fresh entry (same key re-attached after this one
        // fully detached) — closing a live subscription that is still in use.
        let detached = false;

        if (!entry) {
            // Seeded before subscribing so a synchronous replay reaches this client; the count below is taken once, after.
            entry = { clients: new Map([[queryClient, 0]]), errorCallbacks: new Set(), unsubscribe: undefined };
            this.entries.set(key, entry);

            const opened = entry;

            try {
                entry.unsubscribe = this.client.subscribe(
                    function_,
                    args,
                    (value) => {
                        const live = this.liveFor(key);

                        if (value === undefined) {
                            // A blank is not a value: a refetch after a user switch must
                            // wait for the new identity's first push, not read this one.
                            live.state = IDLE;

                            for (const client of opened.clients.keys()) {
                                blankQuery(client.getQueryCache().find({ exact: true, queryKey }));
                            }

                            return;
                        }

                        for (const client of opened.clients.keys()) {
                            client.setQueryData(queryKey, value);
                        }

                        live.state = { status: "pushed", value };
                        settle(live, true);
                    },
                    {
                        // The opener's own. A joiner's rides its own subscription below, which outlives the opener's detach
                        // and hands it the answer it missed.
                        onAnswered: (result) => {
                            if (!detached) {
                                options.onAnswered?.(result);
                            }
                        },
                        onError: (error) => {
                            const live = this.liveFor(key);

                            if (live.state.status !== "pushed") {
                                live.state = { status: "errored" };
                                settle(live, false);
                            }

                            for (const callback of opened.errorCallbacks) {
                                callback(error);
                            }
                        },
                        keepWarmMs: options.keepWarmMs,
                        shardKey,
                    },
                );
            } catch (error) {
                // Leave no half-registered entry behind for the next attach of
                // this key to join, then let the programming error surface.
                this.entries.delete(key);
                this.dropLive(key);

                throw error;
            }
        }

        // A client joining an entry that already holds a value gets it now: the push
        // that produced it went only to the clients attached at the time.
        // Before the join below, which replays the answer to `onAnswered`: that handler may read this client's cache.
        const joinedLive = this.live.get(key);

        if (joinedLive?.state.status === "pushed") {
            queryClient.setQueryData(queryKey, joinedLive.state.value);
        }

        // The opener's subscription carries the pushes for every consumer of the key, so a later one's window cannot
        // reach the client through it. A joiner holds a subscription of its own that ignores the values, and the
        // client applies the one rule it applies to every adapter: the longest window asked for wins, and a consumer
        // that names none counts as the client's own, whichever mounted first. Taken before the count, so a refusal leaves none.
        const releaseJoin = isOpening
            ? undefined
            : this.client.subscribe(function_, args, () => {}, { keepWarmMs: options.keepWarmMs, onAnswered: options.onAnswered, shardKey });

        entry.clients.set(queryClient, (entry.clients.get(queryClient) ?? 0) + 1);

        const { onError } = options;

        if (onError) {
            entry.errorCallbacks.add(onError);
        }

        return () => {
            if (detached) {
                return;
            }

            detached = true;
            releaseJoin?.();

            // `entries.get(key)` is read again because a sibling detach may have
            // already torn the entry down.
            const current = this.entries.get(key);

            if (!current) {
                return;
            }

            const attachments = (current.clients.get(queryClient) ?? 1) - 1;

            if (attachments > 0) {
                current.clients.set(queryClient, attachments);
            } else {
                current.clients.delete(queryClient);
            }

            if (onError) {
                current.errorCallbacks.delete(onError);
            }

            if (current.clients.size === 0) {
                current.unsubscribe?.();
                this.entries.delete(key);
                this.dropLive(key);
            }
        };
    }

    /**
     * Make `queryKey`'s next {@link liveValue} wait for a fresh push instead of returning the one it
     * holds: for a value the caller knows is stale and has asked the client to replace with a new
     * snapshot (`LunoraClient.resnapshot`).
     */
    public awaitFreshPush(queryKey: QueryKey): void {
        const live = this.live.get(keyHash(queryKey));

        if (live?.state.status === "pushed") {
            live.state = IDLE;
        }
    }

    private liveFor(key: string): LiveValue {
        let live = this.live.get(key);

        if (!live) {
            live = { state: IDLE, waiters: new Set() };
            this.live.set(key, live);
        }

        return live;
    }

    /** Forget `key`'s live state once nothing subscribes to it and nothing waits on it. */
    private forgetIdleLive(key: string): void {
        if (!this.entries.has(key) && this.live.get(key)?.waiters.size === 0) {
            this.live.delete(key);
        }
    }

    /**
     * Forget a key nothing subscribes to any more. A fetch still waiting on its
     * first push keeps the state alive: the wait ends on a push, its signal or
     * its timeout, and then forgets the state itself (see `forgetIdleLive`).
     */
    private dropLive(key: string): void {
        const live = this.live.get(key);

        if (live === undefined) {
            return;
        }

        if (live.waiters.size === 0) {
            this.live.delete(key);
        } else {
            live.state = IDLE;
        }
    }
}

const registryByClient = new WeakMap<LunoraClient, LunoraSubscriptionRegistry>();

/** Returns the shared subscription registry for `client`, creating it on first access. */
const getSubscriptionRegistry = (client: LunoraClient): LunoraSubscriptionRegistry => {
    let registry = registryByClient.get(client);

    if (!registry) {
        registry = new LunoraSubscriptionRegistry(client);
        registryByClient.set(client, registry);
    }

    return registry;
};

export { getSubscriptionRegistry, keepClientSharing, LunoraSubscriptionRegistry };
export { lunoraQueryKey, lunoraQueryKeyFromArgsKey, serializeQueryKey } from "./query-key";
