/**
 * Admits one client's mutations to a shard in the order the client sent them.
 *
 * A request carries its position in the client's stream, and the lowest position the client still has in flight. The
 * position that is next runs at once; a later one waits until every earlier position has finished. Positions below
 * the lowest in flight are finished or given up, so they are never waited for. A position that never arrives is also
 * given up after `waitMs`, and the stream goes on without it. A position already passed, a retry or a replay, is not
 * held: it runs at once and the idempotency record answers it.
 *
 * The streams live in the shard's memory. An evicted shard forgets them, and its next request from a client starts a
 * fresh stream at that request. A request that would wait past {@link MAX_WAITERS_PER_STREAM} or {@link MAX_WAITERS}
 * is not held at all: it runs at once, unordered, so a caller cannot make the shard keep unbounded state.
 */

type Release = () => void;

interface Waiter {
    forced: boolean;
    resolve: (release: Release) => void;
    seq: number;
    timer: unknown;
}

/** Idle streams kept before the oldest are dropped, so an anonymous client population cannot grow the maps without bound. */
const MAX_IDLE_STREAMS = 1024;

/** Requests that may wait on one stream at a time. */
const MAX_WAITERS_PER_STREAM = 256;

/** Requests that may wait across all streams of the shard at a time. */
const MAX_WAITERS = 4096;

const passed: Release = () => {};

/** The timers a shard uses: its own clock, which the tests replace with a manual one. */
const wallClockTimers: ClientOrderTimers = {
    cancel: (handle) => {
        clearTimeout(handle as ReturnType<typeof setTimeout>);
    },
    schedule: (run, ms) => setTimeout(run, ms),
};

export class ClientOrder {
    /** The position each stream runs next, once nothing is running on it. */
    private readonly next = new Map<string, number>();
    /** The lowest position still in flight learned while a position runs; applied to `next` once that position finishes. */
    private readonly floors = new Map<string, number>();
    /** The streams with a position running on them. */
    private readonly running = new Set<string>();
    private readonly waiters = new Map<string, Waiter[]>();
    /** Requests waiting across every stream, bounded by {@link MAX_WAITERS}. */
    private waiting = 0;

    public constructor(
        private readonly waitMs: number,
        private readonly timers: ClientOrderTimers = wallClockTimers,
    ) {}

    /** Resolves when `seq` may run for `key`, with the call to make once it has finished. */
    public admit(key: string, seq: number, lowestInFlight: number): Promise<Release> {
        if (!this.next.has(key)) {
            // Before the new stream is inserted, so its own first position cannot be the one dropped.
            this.dropIdle();
            this.next.set(key, lowestInFlight);
        }

        if (lowestInFlight > (this.next.get(key) ?? 0)) {
            this.raise(key, lowestInFlight);
        }

        if (seq < (this.next.get(key) ?? 0)) {
            return Promise.resolve(passed);
        }

        if (!this.running.has(key) && seq === this.next.get(key)) {
            return Promise.resolve(this.begin(key, seq));
        }

        if (this.waitersOf(key).length >= MAX_WAITERS_PER_STREAM || this.waiting >= MAX_WAITERS) {
            return Promise.resolve(passed);
        }

        return new Promise<Release>((resolve) => {
            const waiter: Waiter = { forced: false, resolve, seq, timer: undefined };

            waiter.timer = this.timers.schedule(() => {
                waiter.forced = true;
                this.wake(key);
            }, this.waitMs);
            this.waitersOf(key).push(waiter);
            this.waiting += 1;
        });
    }

    /**
     * Raises the lowest position still in flight to `lowestInFlight`: positions below it are finished or abandoned. While a
     * position runs the raise waits for it to finish, so the running position's own release cannot lower it again.
     */
    private raise(key: string, lowestInFlight: number): void {
        if (this.running.has(key)) {
            this.floors.set(key, Math.max(this.floors.get(key) ?? 0, lowestInFlight));

            return;
        }

        this.next.set(key, lowestInFlight);
        this.wake(key);
    }

    /** Marks `seq` as running on `key`, and returns the call that finishes it. */
    private begin(key: string, seq: number): Release {
        this.running.add(key);
        this.next.set(key, seq);

        let released = false;

        return () => {
            if (released) {
                return;
            }

            released = true;
            this.running.delete(key);

            const floor = this.floors.get(key) ?? 0;

            this.floors.delete(key);
            this.next.set(key, Math.max(this.next.get(key) ?? 0, seq + 1, floor));
            this.wake(key);
        };
    }

    /**
     * Releases every waiter that may now run: passed positions at once, then the lowest waiting one if it is next, or if a
     * waiter has given up on the position before it.
     */
    private wake(key: string): void {
        const next = this.next.get(key) ?? 0;

        for (const waiter of this.waitersOf(key).filter((w) => w.seq < next)) {
            this.settle(key, waiter, passed);
        }

        if (this.running.has(key)) {
            return;
        }

        const waiting = this.waitersOf(key);
        const lowest = waiting.toSorted((a, b) => a.seq - b.seq)[0];

        // Every waiter left is above `next`. One that has timed out means `next` is not coming, so the lowest waiter goes
        // ahead of it, not the one whose wait ended first.
        if (lowest !== undefined && (lowest.seq === next || waiting.some((w) => w.forced))) {
            this.settle(key, lowest, this.begin(key, lowest.seq));
        }
    }

    private settle(key: string, waiter: Waiter, release: Release): void {
        this.timers.cancel(waiter.timer);

        const waiting = this.waitersOf(key);
        const index = waiting.indexOf(waiter);

        if (index !== -1) {
            waiting.splice(index, 1);
            this.waiting -= 1;
        }

        waiter.resolve(release);
    }

    private waitersOf(key: string): Waiter[] {
        const existing = this.waiters.get(key);

        if (existing !== undefined) {
            return existing;
        }

        const created: Waiter[] = [];

        this.waiters.set(key, created);

        return created;
    }

    /** Drops the oldest streams with nothing running or waiting once there are more than `MAX_IDLE_STREAMS`. */
    private dropIdle(): void {
        if (this.next.size <= MAX_IDLE_STREAMS) {
            return;
        }

        for (const key of this.next.keys()) {
            if (this.next.size <= MAX_IDLE_STREAMS) {
                break;
            }

            if (!this.running.has(key) && (this.waiters.get(key)?.length ?? 0) === 0) {
                this.next.delete(key);
                this.waiters.delete(key);
                this.floors.delete(key);
            }
        }
    }
}

export interface ClientOrderTimers {
    cancel: (handle: unknown) => void;
    schedule: (run: () => void, ms: number) => unknown;
}

export { MAX_WAITERS, MAX_WAITERS_PER_STREAM };
