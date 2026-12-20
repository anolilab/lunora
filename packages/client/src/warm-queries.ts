import { DEFAULT_MAX_WARM_QUERIES } from "./client-tuning";
import type { SubscriptionState } from "./subscription";

/** The longest delay `setTimeout` honours; a longer one fires at once, which would retain nothing. */
const MAX_TIMER_MS = 2_147_483_647;

/** A usable retention window: a finite, positive number of milliseconds, capped at what a timer can hold, else `0` (no retention). */
const warmWindow = (ms: number | undefined): number => (ms !== undefined && Number.isFinite(ms) && ms > 0 ? Math.min(ms, MAX_TIMER_MS) : 0);

/** How many queries may stay warm at once: a finite option rounded down to at least 1, else the default. */
const warmQueryCap = (max: number | undefined): number => (Number.isFinite(max) ? Math.max(1, Math.floor(max as number)) : DEFAULT_MAX_WARM_QUERIES);

/**
 * The subscriptions kept alive past their last consumer, with the timer that ends each one's
 * window, oldest first.
 *
 * `Map` iterates in insertion order, so re-parking an entry moves it to the back and the first
 * match of {@link WarmQueries.oldest} is always the one that has been warm the longest: the one
 * to give up when the shard's socket is short of subscription slots.
 */
class WarmQueries {
    private readonly entries = new Map<SubscriptionState, ReturnType<typeof setTimeout>>();

    public has(state: SubscriptionState): boolean {
        return this.entries.has(state);
    }

    /** Hold `state` for `ms`, restarting its window when it is already warm. `onExpire` runs once, when the window ends. */
    public park(state: SubscriptionState, ms: number, onExpire: () => void): void {
        this.take(state);

        const timer = setTimeout(() => {
            this.entries.delete(state);
            onExpire();
        }, ms);

        this.entries.set(state, timer);
    }

    /** Stop holding `state`; the caller retires it or hands it to a consumer. */
    public take(state: SubscriptionState): void {
        clearTimeout(this.entries.get(state));
        this.entries.delete(state);
    }

    /** The entry that has been warm the longest among those `match` accepts. */
    public oldest(match: (state: SubscriptionState) => boolean): SubscriptionState | undefined {
        for (const state of this.entries.keys()) {
            if (match(state)) {
                return state;
            }
        }

        return undefined;
    }

    public count(match: (state: SubscriptionState) => boolean): number {
        let count = 0;

        for (const state of this.entries.keys()) {
            if (match(state)) {
                count += 1;
            }
        }

        return count;
    }

    /** Every warm entry, taken off the list with its timer cleared. */
    public drain(): SubscriptionState[] {
        const states = [...this.entries.keys()];

        for (const state of states) {
            this.take(state);
        }

        return states;
    }
}

export { WarmQueries, warmQueryCap, warmWindow };
