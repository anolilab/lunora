import { MAX_SUBSCRIPTIONS_PER_SOCKET } from "@lunora/wire";

import { DEFAULT_MAX_WARM_QUERIES } from "./client-tuning";
import { connectionKey } from "./connection-state";
import type { SubscriptionState } from "./subscription";

/** The longest delay `setTimeout` honours; a longer one fires at once, which would retain nothing. */
const MAX_TIMER_MS = 2_147_483_647;

/** A usable retention window: a finite, positive number of milliseconds, capped at what a timer can hold, else `0` (no retention). */
const warmWindow = (ms: number | undefined): number => (ms !== undefined && Number.isFinite(ms) && ms > 0 ? Math.min(ms, MAX_TIMER_MS) : 0);

/** How many queries may stay warm at once: a finite option rounded down to at least 1, else the default. */
const warmQueryCap = (max: number | undefined): number => (Number.isFinite(max) ? Math.max(1, Math.floor(max as number)) : DEFAULT_MAX_WARM_QUERIES);

/** Whether a subscription rides the same shard socket as `shardKey`. */
const onSameSocket = (shardKey: string | undefined): ((state: { shardKey?: string }) => boolean) => {
    const key = connectionKey(shardKey);

    return (state) => connectionKey(state.shardKey) === key;
};

interface WarmQueriesOptions {
    /** The warm list moved (an entry went to a consumer, or was parked): the sync status leaves warm entries out, so it moved. */
    changed: () => void;

    /** The window a consumer that names none counts for: the client's own `keepWarmMs`. */
    defaultMs: number;

    /** The client is closed: nothing is kept warm past its last consumer. */
    isClosed: () => boolean;

    /** How many entries one shard socket may keep warm; see {@link warmQueryCap}. */
    maxPerSocket: number;

    /** Tell the server nobody wants `state` any more and forget it. Called only for an entry already off the warm list. */
    retire: (state: SubscriptionState) => void;
}

/**
 * The subscriptions kept alive past their last consumer, with the timer that ends each one's
 * window, oldest first, and the rules that decide how long and how many.
 *
 * `Map` iterates in insertion order, so re-parking an entry moves it to the back and the front of
 * {@link WarmQueries.onSocket} is always the one that has been warm the longest: the one to give up
 * when the shard's socket is short of subscription slots.
 */
class WarmQueries {
    /** Entries a `preload` opened itself, so the function it returned can drop them; one a consumer claimed is no longer its to drop. */
    private readonly preloaded = new WeakSet<SubscriptionState>();

    private readonly entries = new Map<SubscriptionState, ReturnType<typeof setTimeout>>();

    private readonly options: WarmQueriesOptions;

    public constructor(options: WarmQueriesOptions) {
        this.options = options;
    }

    public has(state: SubscriptionState): boolean {
        return this.entries.has(state);
    }

    /** `state` was opened by a `preload`, which may drop it again until a consumer claims it. */
    public adoptPreload(state: SubscriptionState): void {
        this.preloaded.add(state);
    }

    /** Drop what a `preload` opened, unless a consumer has since claimed it or its window already ended. */
    public cancelPreload(state: SubscriptionState): void {
        if (this.preloaded.has(state) && this.has(state)) {
            this.evict(state);
        }
    }

    /**
     * Hold `state` for its window, restarting it when it is already warm, then retire the oldest warm entries
     * on its socket past the bound. The window ending retires it too.
     */
    public park(state: SubscriptionState): void {
        this.take(state);

        const timer = setTimeout(() => {
            this.entries.delete(state);
            this.options.retire(state);
        }, state.keepWarmMs ?? 0);

        this.entries.set(state, timer);

        const warm = this.onSocket(state.shardKey);

        for (const stale of warm.slice(0, Math.max(0, warm.length - this.options.maxPerSocket))) {
            this.evict(stale);
        }
    }

    /** Stop holding `state` without retiring it: the caller retires it or hands it to a consumer. */
    public take(state: SubscriptionState): void {
        clearTimeout(this.entries.get(state));
        this.entries.delete(state);
    }

    /** Stop holding `state` and retire it. */
    public evict(state: SubscriptionState): void {
        this.take(state);
        this.options.retire(state);
    }

    /** Every warm entry, taken off the list with its timer cleared and nothing retired. */
    public drain(): SubscriptionState[] {
        const states = [...this.entries.keys()];

        for (const state of states) {
            this.take(state);
        }

        return states;
    }

    /**
     * Free warm entries' slots when a new subscription or shape would take its socket past what the server
     * allows, `used` being what the socket holds now. The unsubscribe goes out before the new subscribe, so
     * the server never counts both.
     */
    public makeRoom(shardKey: string | undefined, used: number): void {
        for (const stale of this.onSocket(shardKey).slice(0, Math.max(0, used - MAX_SUBSCRIPTIONS_PER_SOCKET + 1))) {
            this.evict(stale);
        }
    }

    /**
     * A consumer is about to join `state`, which is returned for it to join. A warm one stops being warm. A
     * refused one is retired instead and `undefined` returned, because a refusal sends no frame for a joiner,
     * which would be replayed the refusal and never retry: the caller opens a fresh subscription, which asks
     * again, as a remount always has.
     */
    public claim(state: SubscriptionState | undefined): SubscriptionState | undefined {
        if (state === undefined || !this.has(state)) {
            return state;
        }

        if (state.refusal !== undefined) {
            this.evict(state);

            return undefined;
        }

        this.take(state);
        this.preloaded.delete(state);
        this.options.changed();

        return state;
    }

    /**
     * Lengthen the window `state` stays warm for to what a consumer asked for; one that named none counts as the
     * client's own. Only ever longer, so a consumer that asked for less cannot cut a sibling's short.
     */
    public extend(state: SubscriptionState, ms: number | undefined): void {
        // eslint-disable-next-line no-param-reassign -- the shared subscription state is advanced in place
        state.keepWarmMs = Math.max(state.keepWarmMs ?? 0, ms === undefined ? this.options.defaultMs : warmWindow(ms));
    }

    /**
     * What `state`'s last consumer leaving does: retire it at once, or, when a window was asked for, keep it registered
     * and warm. A refused subscription is never kept: it holds nothing worth reusing, and a re-attach must ask again.
     */
    public release(state: SubscriptionState): void {
        if (this.options.isClosed() || (state.keepWarmMs ?? 0) <= 0 || state.refusal !== undefined) {
            this.options.retire(state);

            return;
        }

        this.park(state);
        this.options.changed();
    }

    /** Retire every warm entry: its value belongs to the identity that is going away. */
    public retireAll(): void {
        for (const state of this.drain()) {
            this.options.retire(state);
        }
    }

    /** The warm entries on `shardKey`'s socket, the one that has been warm the longest first. */
    private onSocket(shardKey: string | undefined): SubscriptionState[] {
        const onSame = onSameSocket(shardKey);

        return [...this.entries.keys()].filter((entry) => onSame(entry));
    }
}

export { onSameSocket, WarmQueries, warmQueryCap, warmWindow };
