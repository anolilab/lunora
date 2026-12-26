/**
 * `ctx.scheduler.cancel` inside a transaction: held with the schedules it usually
 * comes with, so "replace the pending job" either happens whole or not at all.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { beginDeferredSchedules, withDeferredSchedules } from "../src/index";

type Outbox = NonNullable<Parameters<typeof withDeferredSchedules>[1]>;

interface FakeScheduler {
    cancel: (id: string) => Promise<{ cancelled: boolean }>;
    get: (id: string) => Promise<{ state: string } | null>;
    runAfter: (delayMs: number, target: string, args?: unknown, options?: { id?: string }) => Promise<string>;
    runAt: (timestampMs: number, target: string, args?: unknown, options?: { id?: string }) => Promise<string>;
}

/** Job id → state, as the SchedulerDO holds it. */
let jobs: Map<string, string>;
/** What custody holds, by outbox id. */
let custody: Map<string, unknown>;
let log: string[];

const schedule = (_when: number, target: string, _args?: unknown, options?: { id?: string }): Promise<string> => {
    const id = options?.id ?? "minted";

    jobs.set(id, "pending");
    log.push(`schedule:${target}`);

    return Promise.resolve(id);
};

const scheduler: FakeScheduler = {
    cancel: (id) => {
        log.push(`cancel:${id}`);

        return Promise.resolve({ cancelled: jobs.delete(id) });
    },
    get: (id) => {
        const state = jobs.get(id);

        return Promise.resolve(state === undefined ? null : { state });
    },
    runAfter: schedule,
    runAt: schedule,
};

const outbox: Outbox = {
    admit: () => undefined,
    forget: (id) => {
        custody.delete(id);
    },
    record: (id, envelope) => {
        custody.set(id, envelope);

        return undefined;
    },
    wake: () => {},
};

describe("ctx.scheduler.cancel in a transaction", () => {
    let context: { scheduler: FakeScheduler };

    beforeEach(() => {
        jobs = new Map([["old", "pending"]]);
        custody = new Map();
        log = [];
        context = { scheduler: withDeferredSchedules(scheduler as never, outbox) };
    });

    afterEach(() => {
        // Whatever a window did, it leaves nothing in custody once its calls landed or were dropped.
        if (custody.size > 0) {
            throw new Error(`still in custody: ${[...custody.keys()].join(", ")}`);
        }
    });

    it("goes straight through when no transaction is open", async () => {
        expect.assertions(2);

        await expect(context.scheduler.cancel("old")).resolves.toStrictEqual({ cancelled: true });
        expect(log).toStrictEqual(["cancel:old"]);
    });

    it("waits for the commit, ahead of the schedule that replaces the job", async () => {
        expect.assertions(5);

        const settle = beginDeferredSchedules(context);

        await expect(context.scheduler.cancel("old")).resolves.toStrictEqual({ cancelled: true });

        await context.scheduler.runAfter(1000, "jobs:new");

        expect(log).toStrictEqual([]);
        expect(custody.get("cancel:old")).toMatchObject({ target: "old" });

        await settle(true);

        expect(log).toStrictEqual(["cancel:old", "schedule:jobs:new"]);
        expect(jobs.has("old")).toBe(false);
    });

    it("leaves the job alone when the transaction rolls back", async () => {
        expect.assertions(2);

        const settle = beginDeferredSchedules(context);

        await context.scheduler.cancel("old");
        await context.scheduler.runAfter(1000, "jobs:new");
        await settle(false);

        expect(log).toStrictEqual([]);
        expect(jobs.get("old")).toBe("pending");
    });

    it("drops a job the same transaction scheduled, without asking the scheduler", async () => {
        expect.assertions(3);

        const settle = beginDeferredSchedules(context);
        const id = await context.scheduler.runAfter(1000, "jobs:new");

        await expect(context.scheduler.cancel(id)).resolves.toStrictEqual({ cancelled: true });
        await expect(context.scheduler.cancel(id)).resolves.toStrictEqual({ cancelled: false });

        await settle(true);

        expect(log).toStrictEqual([]);
    });

    it("answers false, and sends nothing, for a job that is gone, finished or already cancelled", async () => {
        expect.assertions(4);

        jobs.set("done", "succeeded");

        const settle = beginDeferredSchedules(context);

        await expect(context.scheduler.cancel("unknown")).resolves.toStrictEqual({ cancelled: false });
        await expect(context.scheduler.cancel("done")).resolves.toStrictEqual({ cancelled: false });

        await context.scheduler.cancel("old");

        await expect(context.scheduler.cancel("old")).resolves.toStrictEqual({ cancelled: false });

        await settle(true);

        expect(log).toStrictEqual(["cancel:old"]);
    });

    it("keeps an un-awaited cancel ahead of a schedule under the same id", async () => {
        expect.assertions(2);

        const settle = beginDeferredSchedules(context);
        const cancelled = context.scheduler.cancel("old");

        await context.scheduler.runAfter(1000, "jobs:new", {}, { id: "old" });
        await cancelled;
        await settle(true);

        expect(log).toStrictEqual(["cancel:old", "schedule:jobs:new"]);
        expect(jobs.get("old")).toBe("pending");
    });

    it("puts the enclosing transaction's job back when the nested one that cancelled it fails", async () => {
        expect.assertions(3);

        const outer = beginDeferredSchedules(context);
        const id = await context.scheduler.runAfter(1000, "jobs:outer");
        const inner = beginDeferredSchedules(context);

        await context.scheduler.cancel(id);

        expect(custody.has(id)).toBe(false);

        await inner(false);

        expect(custody.has(id)).toBe(true);

        await outer(true);

        expect(log).toStrictEqual(["schedule:jobs:outer"]);
    });

    it("does not bring that job back once the enclosing transaction rolled back too", async () => {
        expect.assertions(1);

        const outer = beginDeferredSchedules(context);
        const id = await context.scheduler.runAfter(1000, "jobs:outer");
        const middle = beginDeferredSchedules(context);
        const inner = beginDeferredSchedules(context);

        await context.scheduler.cancel(id);
        await inner(true);
        await middle(false);
        await outer(false);

        expect(log).toStrictEqual([]);
    });

    it("fails the transaction, holding nothing, when the scheduler cannot say whether the job is there", async () => {
        expect.assertions(2);

        context = { scheduler: withDeferredSchedules({ ...scheduler, get: () => Promise.reject(new Error("unreachable")) } as never, outbox) };

        const settle = beginDeferredSchedules(context);

        await expect(context.scheduler.cancel("old")).rejects.toThrow("unreachable");

        await settle(true);

        expect(log).toStrictEqual([]);
    });
});
