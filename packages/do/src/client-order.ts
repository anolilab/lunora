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
 * fresh stream at that request.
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

const passed: Release = () => {};

export class ClientOrder {
    /** The position each stream runs next, once nothing is running on it. */
    private readonly next = new Map<string, number>();
    /** The streams with a position running on them. */
    private readonly running = new Set<string>();
    private readonly waiters = new Map<string, Waiter[]>();

    public constructor(
        private readonly waitMs: number,
        private readonly timers: ClientOrderTimers = {
            cancel: (handle) => {
                clearTimeout(handle as ReturnType<typeof setTimeout>);
            },
            schedule: (run, ms) => setTimeout(run, ms),
        },
    ) {}

    /** Resolves when `seq` may run for `key`, with the call to make once it has finished. */
    public admit(key: string, seq: number, lowestInFlight: number): Promise<Release> {
        if (!this.next.has(key)) {
            this.next.set(key, lowestInFlight);
            this.dropIdle();
        }

        if (!this.running.has(key) && lowestInFlight > (this.next.get(key) ?? 0)) {
            this.next.set(key, lowestInFlight);
        }

        if (seq < (this.next.get(key) ?? 0)) {
            return Promise.resolve(passed);
        }

        if (!this.running.has(key) && seq === this.next.get(key)) {
            return Promise.resolve(this.begin(key, seq));
        }

        return new Promise<Release>((resolve) => {
            const waiter: Waiter = { forced: false, resolve, seq, timer: undefined };

            waiter.timer = this.timers.schedule(() => {
                waiter.forced = true;
                this.wake(key);
            }, this.waitMs);
            this.waitersOf(key).push(waiter);
        });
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
            this.next.set(key, Math.max(this.next.get(key) ?? 0, seq + 1));
            this.wake(key);
        };
    }

    /** Releases every waiter that may now run: passed positions at once, then the next in order, else a given-up one. */
    private wake(key: string): void {
        const next = this.next.get(key) ?? 0;
        const waiting = this.waitersOf(key);

        for (const waiter of waiting.filter((w) => w.seq < next)) {
            this.settle(key, waiter, passed);
        }

        if (this.running.has(key)) {
            return;
        }

        const inOrder = this.waitersOf(key).find((w) => w.seq === next);
        const given = this.waitersOf(key)
            .filter((w) => w.forced)
            .toSorted((a, b) => a.seq - b.seq)[0];
        const chosen = inOrder ?? given;

        if (chosen !== undefined) {
            this.settle(key, chosen, this.begin(key, chosen.seq));
        }
    }

    private settle(key: string, waiter: Waiter, release: Release): void {
        this.timers.cancel(waiter.timer);

        const waiting = this.waitersOf(key);
        const index = waiting.indexOf(waiter);

        if (index !== -1) {
            waiting.splice(index, 1);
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

            if (!this.running.has(key) && this.waitersOf(key).length === 0) {
                this.next.delete(key);
                this.waiters.delete(key);
            }
        }
    }
}

export interface ClientOrderTimers {
    cancel: (handle: unknown) => void;
    schedule: (run: () => void, ms: number) => unknown;
}
