/**
 * Virtual round-trip latency for benchmarks, paid in CPU.
 *
 * CodSpeed's simulation mode counts instructions and ignores time spent blocked, so a real `setTimeout` costs
 * nothing there and swings wildly in a local run. A fix that saves a round trip, or overlaps two, is then
 * invisible: the SQL behind the trip is microseconds on in-memory SQLite. This clock makes latency cost work
 * instead. A backend call awaits `delay(ticks)`; `run` drives the operation, and every tick of virtual time it
 * advances costs a fixed number of microtask turns. The work a bench measures is therefore proportional to the
 * virtual time the operation takes from start to settle:
 *
 * - serial round trips add up (two trips cost twice one), so a fix that drops a trip shows as a drop in work;
 * - overlapping trips share their ticks (two concurrent trips cost about one), so a fix that overlaps reads
 * shows too, which a per-call cost could not express.
 *
 * Everything is deterministic: no timers, no wall clock, the same number of turns on every run.
 */

/** Microtask turns each tick costs. Large enough that the continuation of a released call settles within its tick. */
const TURNS_PER_TICK = 32;

/**
 * `run` only yields to microtasks, so work that waits on a real timer or I/O would never settle and would starve the
 * event loop, the bench's own timeout included. Past this many ticks it fails instead; every bench stays far below.
 */
const MAX_TICKS = 1_000_000;

interface LatencyClock {
    /** Resolves after `ticks` of virtual time, as a backend round trip would. Only advances inside `run`. */
    delay: (ticks: number) => Promise<void>;
    /** Runs `work`, advancing virtual time one tick at a time until it settles. */
    run: <T>(work: () => Promise<T>) => Promise<T>;
}

const createLatencyClock = (): LatencyClock => {
    let now = 0;
    const due = new Map<number, (() => void)[]>();

    return {
        delay: async (ticks) =>
            new Promise<void>((resolve) => {
                const at = now + Math.max(1, ticks);
                const waiting = due.get(at);

                if (waiting === undefined) {
                    due.set(at, [resolve]);
                } else {
                    waiting.push(resolve);
                }
            }),
        run: async (work) => {
            const deadline = now + MAX_TICKS;
            let settled = false;
            const result = work().finally(() => {
                settled = true;
            });

            while (!settled) {
                if (now >= deadline) {
                    throw new Error(
                        `bench-latency: the work did not settle within ${String(MAX_TICKS)} ticks; it is waiting on something other than this clock`,
                    );
                }

                for (let turn = 0; turn < TURNS_PER_TICK; turn += 1) {
                    // eslint-disable-next-line no-await-in-loop -- each turn is the unit of work a tick of latency costs
                    await undefined;
                }

                now += 1;

                for (const resolve of due.get(now) ?? []) {
                    resolve();
                }

                due.delete(now);
            }

            return result;
        },
    };
};

export type { LatencyClock };
export { createLatencyClock };
