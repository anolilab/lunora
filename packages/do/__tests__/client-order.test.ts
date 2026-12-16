import { describe, expect, it } from "vitest";

import { ClientOrder } from "../src/client-order";

/** A timer that only fires when a test says so: the wait is a milestone, not a clock. */
const manualTimers = () => {
    const scheduled: { cancelled: boolean; run: () => void }[] = [];

    return {
        fire: (index: number) => {
            const handle = scheduled[index];

            if (handle !== undefined && !handle.cancelled) {
                handle.run();
            }
        },
        last: () => scheduled.length - 1,
        timers: {
            cancel: (handle: unknown) => {
                const cancelled = scheduled.find((entry) => entry === handle);

                if (cancelled !== undefined) {
                    cancelled.cancelled = true;
                }
            },
            schedule: (run: () => void) => {
                const handle = { cancelled: false, run };

                scheduled.push(handle);

                return handle;
            },
        },
    };
};

/**
 * Whether `promise` has settled once the work already queued has run. Every chain here is pure promise work, so a
 * macrotask boundary runs all of it; nothing waits on a clock.
 */
const settled = <T>(promise: Promise<T>): Promise<boolean> =>
    Promise.race([
        Promise.allSettled([promise]).then(() => true),
        new Promise<boolean>((resolve) => {
            setImmediate(() => {
                resolve(false);
            });
        }),
    ]);

describe("client order", () => {
    it("runs the first position of a stream at once", async () => {
        expect.hasAssertions();

        const order = new ClientOrder(1000, manualTimers().timers);

        await expect(settled(order.admit("client", 1, 1))).resolves.toBe(true);
    });

    it("holds a later position until the one before it is released", async () => {
        expect.hasAssertions();

        const order = new ClientOrder(1000, manualTimers().timers);
        const release = await order.admit("client", 1, 1);
        const second = order.admit("client", 2, 1);

        await expect(settled(second)).resolves.toBe(false);

        release();

        await expect(settled(second)).resolves.toBe(true);
    });

    it("runs requests that reached the shard out of order in send order", async () => {
        expect.hasAssertions();

        const order = new ClientOrder(1000, manualTimers().timers);
        const ran: number[] = [];
        const run = async (seq: number) => {
            const release = await order.admit("client", seq, 1);

            ran.push(seq);
            release();
        };

        await Promise.all([run(3), run(2), run(1)]);

        expect(ran).toEqual([1, 2, 3]);
    });

    it("passes a retry of a position already finished without holding the stream", async () => {
        expect.hasAssertions();

        const order = new ClientOrder(1000, manualTimers().timers);
        const release = await order.admit("client", 1, 1);

        release();

        await expect(settled(order.admit("client", 1, 1))).resolves.toBe(true);
    });

    it("holds a retry of the position that is running until it finishes, then passes it", async () => {
        expect.hasAssertions();

        const order = new ClientOrder(1000, manualTimers().timers);
        const release = await order.admit("client", 1, 1);
        const retry = order.admit("client", 1, 1);

        await expect(settled(retry)).resolves.toBe(false);

        release();

        await expect(settled(retry)).resolves.toBe(true);
    });

    it("does not wait for positions below the lowest one the client still has in flight", async () => {
        expect.hasAssertions();

        const order = new ClientOrder(1000, manualTimers().timers);

        await expect(settled(order.admit("client", 5, 4))).resolves.toBe(false);
        await expect(settled(order.admit("client", 4, 4))).resolves.toBe(true);
    });

    it("gives up a position that never arrives after the wait, and runs the ones behind it", async () => {
        expect.hasAssertions();

        const { fire, last, timers } = manualTimers();
        const order = new ClientOrder(1000, timers);

        const first = await order.admit("client", 1, 1);

        first();

        const third = order.admit("client", 3, 1);

        await expect(settled(third)).resolves.toBe(false);

        fire(last());

        await expect(settled(third)).resolves.toBe(true);
    });

    it("keeps separate streams for separate clients", async () => {
        expect.hasAssertions();

        const order = new ClientOrder(1000, manualTimers().timers);
        const release = await order.admit("first", 1, 1);

        await expect(settled(order.admit("second", 1, 1))).resolves.toBe(true);

        release();
    });
});
