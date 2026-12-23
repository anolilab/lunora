/**
 * `withDeferredSchedules` / `beginDeferredSchedules` — the buffer that makes
 * `ctx.scheduler.runAfter(0, …)` behave like the `afterCommit` hook the docs
 * describe.
 *
 * The unit under test is ordering: a job must reach the scheduler strictly after
 * the commit, never before, and never at all when the span rolled back. The
 * harness suite (`@lunora/testing`) pins the same guarantees end to end; this
 * suite pins the ordering itself, which a row count cannot see.
 */
import { LunoraError } from "@lunora/errors";
import { createScheduler, SchedulerDO } from "@lunora/scheduler";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import type { ScheduleRunOptions } from "../src/index";
import { beginDeferredSchedules, withDeferredSchedules } from "../src/index";

interface RecordedCall {
    id?: string;
    target: string;
    when: number;
}

/** The signature `runAfter`/`runAt` share here; the 4th parameter is `RunOptions`, of which only `id` matters to this fake. */
type RecordCall = (when: number, target: string, args?: unknown, options?: { id?: string }) => Promise<string>;

/** A scheduler that records the calls it receives, in the order it receives them. */
const recordingScheduler = (
    log: string[],
): { calls: RecordedCall[]; scheduler: { cancel: (id: string) => Promise<unknown>; runAfter: RecordCall; runAt: RecordCall } } => {
    const calls: RecordedCall[] = [];
    let next = 0;

    const record = (when: number, target: string, _args: unknown, options?: { id?: string }): Promise<string> => {
        next += 1;

        const id = options?.id ?? `minted-${String(next)}`;

        calls.push({ id: options?.id, target, when });
        log.push(`schedule:${target}`);

        return Promise.resolve(id);
    };

    return {
        calls,
        scheduler: {
            cancel: (id: string) => Promise.resolve({ cancelled: true, id }),
            runAfter: record,
            runAt: record,
        },
    };
};

/** The same recording scheduler, with the named targets refused the way an unreachable SchedulerDO refuses them. */
const rejecting = <S extends { runAfter: RecordCall }>(scheduler: S, refuse: ReadonlyArray<string>): S => {
    return {
        ...scheduler,
        runAfter: async (when: number, target: string, args?: unknown, options?: { id?: string }): Promise<string> => {
            if (refuse.includes(target)) {
                throw new Error(`unreachable: ${target}`);
            }

            return await scheduler.runAfter(when, target, args, options);
        },
    };
};

describe("withDeferredSchedules — types", () => {
    it("hands back the scheduler type it was given", () => {
        expect.assertions(1);

        const scheduler = {
            cancel: (id: string): Promise<{ cancelled: boolean; id: string }> => Promise.resolve({ cancelled: true, id }),
            runAfter: (_delayMs: number, _target: string): Promise<string> => Promise.resolve("job-1"),
            runAt: (_timestampMs: number, _target: string): Promise<string> => Promise.resolve("job-1"),
        };

        // `unknown` in / `unknown` out discarded the contract the docblock
        // explains and forced every caller to cast the facade back — including
        // the generated shard, where the cast is emitted as source.
        expectTypeOf(withDeferredSchedules(scheduler)).toEqualTypeOf<typeof scheduler>();
        expectTypeOf(beginDeferredSchedules({ scheduler })).toEqualTypeOf<(committed: boolean) => Promise<void>>();

        expect(withDeferredSchedules(scheduler)).toHaveProperty("runAfter");
    });

    it("lets a ctx.scheduler caller name the dedup key the facade honours", () => {
        expect.assertions(1);

        expectTypeOf<ScheduleRunOptions>().toHaveProperty("dedupKey").toEqualTypeOf<string | undefined>();

        expect(true).toBe(true);
    });

    it("accepts a scheduler whose `args` is required — the shape `createScheduler()` actually returns", () => {
        expect.assertions(1);

        // `@lunora/scheduler`'s `Scheduler.runAfter`/`runAt` take `args` as a
        // REQUIRED third parameter. `SchedulerLike` declared it optional, which
        // widens the constraint's parameter to `undefined` — not assignable to a
        // required `args` — so the one scheduler this facade exists to wrap was
        // the one scheduler it would not accept, and every real call site had to
        // cast around the guard.
        const scheduler = {
            runAfter: (_delayMs: number, _target: string, _args: Record<string, unknown>, _options?: { id?: string }): Promise<string> =>
                Promise.resolve("job-1"),
            runAt: (_timestampMs: number, _target: string, _args: Record<string, unknown>, _options?: { id?: string }): Promise<string> =>
                Promise.resolve("job-1"),
        };

        expectTypeOf(withDeferredSchedules(scheduler)).toEqualTypeOf<typeof scheduler>();

        expect(withDeferredSchedules(scheduler)).toHaveProperty("runAt");
    });
});

describe("withDeferredSchedules", () => {
    it("passes calls straight through when no window is open", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);

        await facade.runAfter(0, "mail:send");

        // An action has no transaction to wait for, so its schedules are immediate.
        expect(calls).toHaveLength(1);
        expect(calls[0]?.id).toBeUndefined();
    });

    it("holds a call until the window settles, then dispatches it after the commit", async () => {
        expect.assertions(3);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);
        const settle = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "mail:send");

        expect(calls).toHaveLength(0);

        log.push("COMMIT");
        await settle(true);

        expect(calls).toHaveLength(1);
        // The ordering IS the guarantee: with a zero delay the job can otherwise
        // dispatch while the transaction is still open.
        expect(log).toStrictEqual(["COMMIT", "schedule:mail:send"]);
    });

    it("drops every buffered call when the window settles as rolled back", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);
        const settle = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "mail:send");
        await facade.runAt(1000, "mail:digest");
        await settle(false);

        expect(calls).toHaveLength(0);

        // Drained, not merely skipped: a later window must not resurrect them.
        const second = beginDeferredSchedules({ scheduler: facade });

        await second(true);

        expect(calls).toHaveLength(0);
    });

    it("hands the caller the id the job is finally stored under", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);
        const settle = beginDeferredSchedules({ scheduler: facade });

        // A handler routinely stores this on the row it just wrote so it can
        // `cancel` later, so it has to be the real id and it has to be synchronous.
        const id = await facade.runAfter(0, "mail:send");

        await settle(true);

        expect(id).toMatch(/\S/u);
        expect(calls[0]?.id).toBe(id);
    });

    it("preserves declaration order across the flush", async () => {
        expect.assertions(1);

        const log: string[] = [];
        const { scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);
        const settle = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "a");
        await facade.runAfter(0, "b");
        await facade.runAfter(0, "c");
        await settle(true);

        expect(log).toStrictEqual(["schedule:a", "schedule:b", "schedule:c"]);
    });

    it("lets only the outermost window settle, so a nested runMutation rides the enclosing commit", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);
        const outer = beginDeferredSchedules({ scheduler: facade });
        const inner = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "inner:job");
        await inner(true);

        // SQLite-in-DO has no savepoints: the inner dispatch shares the outer
        // BEGIN/COMMIT span, so it cannot commit — and must not schedule — alone.
        expect(calls).toHaveLength(0);

        await outer(true);

        expect(calls).toHaveLength(1);
    });

    it("rejects a negative delay at the call site rather than at the flush", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);
        const settle = beginDeferredSchedules({ scheduler: facade });

        // Buffered, the underlying guard would not fire until after the commit —
        // turning a caller's bad argument into a failure on a write that succeeded.
        expect(() => facade.runAfter(-1, "mail:send")).toThrow("non-negative finite number");

        await settle(true);

        expect(calls).toHaveLength(0);
    });

    it("keeps a committed window's jobs when another window rolls back", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);

        // One ctx, two transactions. An action need not await the mutation it
        // composes, so the windows opened on a shared context do not have to settle
        // in the order they opened.
        const first = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "first:job");

        const second = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "second:job");
        await first(true);
        await second(false);

        // `second` rolled back; `first` committed. A single shared buffer with a
        // depth counter answered that by discarding both.
        expect(calls.map((entry) => entry.target)).toStrictEqual(["first:job"]);
        expect(log).toStrictEqual(["schedule:first:job"]);
    });

    it("never lets a sibling's commit dispatch a rolled-back window's jobs", async () => {
        expect.assertions(1);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);
        const survivor = beginDeferredSchedules({ scheduler: facade });
        const doomed = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "doomed:job");
        // Rolled back while another window is open: the writes this job was to act
        // on are gone, so the job must go with them whoever settles next.
        await doomed(false);
        await survivor(true);

        expect(calls).toHaveLength(0);
    });

    it("attempts every buffered job even when the first dispatch throws", async () => {
        expect.assertions(3);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(rejecting(scheduler, ["a"]));
        const settle = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "a");
        await facade.runAfter(0, "b");
        await facade.runAfter(0, "c");

        // The flush runs AFTER the commit, so stopping at the first failure strands
        // jobs the handler was already handed ids for — and skips the post-commit
        // work behind the settle. One failure is rethrown as itself, so the DO's
        // coded refusal still decides the status and survives redaction.
        await expect(settle(true)).rejects.toThrow("unreachable: a");

        expect(calls.map((entry) => entry.target)).toStrictEqual(["b", "c"]);
        expect(log).toStrictEqual(["schedule:b", "schedule:c"]);
    });

    it("reports several failed dispatches together", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(rejecting(scheduler, ["a", "c"]));
        const settle = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "a");
        await facade.runAfter(0, "b");
        await facade.runAfter(0, "c");

        await expect(settle(true)).rejects.toThrow(AggregateError);

        expect(calls.map((entry) => entry.target)).toStrictEqual(["b"]);
    });

    it("honours a caller-supplied job id instead of replacing it", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);
        const settle = beginDeferredSchedules({ scheduler: facade });

        // Outside a mutation the same argument reaches the SchedulerDO untouched.
        // Replacing it inside one makes the id the caller chose — and stored, and
        // deduped on — belong to no job, and hides the DO's duplicate-id refusal.
        const id = await facade.runAfter(0, "mail:send", undefined, { id: "invoice-42" });

        await settle(true);

        expect(id).toBe("invoice-42");
        expect(calls[0]?.id).toBe("invoice-42");
    });

    it("rejects a non-finite runAt instant at the call site rather than at the flush", async () => {
        expect.assertions(3);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);
        const settle = beginDeferredSchedules({ scheduler: facade });

        // `runAfter` has always refused this; `runAt` took the same value through
        // the other door and stored a `scheduledFor` that JSON renders as `null`.
        expect(() => facade.runAt(Number.NaN, "mail:send")).toThrow("must be a non-negative finite number");
        // An instant already in the past is an OVERDUE job, not a bad argument.
        expect(() => facade.runAt(1000, "mail:digest")).not.toThrow();

        await settle(true);

        expect(calls).toHaveLength(1);
    });

    it("schedules the job whose id it handed out for a fractional delay", async () => {
        expect.assertions(3);

        // The real client over the real SchedulerDO, whose time index takes whole
        // milliseconds. A fractional delay used to pass the call-site guard, hand
        // the handler an id, and then be refused at the flush, after the commit.
        const storage = new Map<string, unknown>();
        let alarm: number | null = null;
        const durableObject = new SchedulerDO(
            {
                storage: {
                    delete: async (keys: string | string[]) => [keys].flat().filter((key) => storage.delete(key)).length,
                    deleteAlarm: () => {
                        alarm = null;
                    },
                    get: async <T>(key: string) => storage.get(key) as T | undefined,
                    getAlarm: async () => alarm,
                    list: async <T>(options: { limit?: number; prefix?: string } = {}) =>
                        new Map(
                            [...storage.entries()]
                                .filter(([key]) => key.startsWith(options.prefix ?? ""))
                                .toSorted(([left], [right]) => (left < right ? -1 : 1))
                                .slice(0, options.limit ?? storage.size) as [string, T][],
                        ),
                    put: async (entries: Record<string, unknown> | string, value?: unknown) => {
                        for (const [key, entry] of typeof entries === "string" ? [[entries, value] as const] : Object.entries(entries)) {
                            storage.set(key, entry);
                        }
                    },
                    setAlarm: (time: Date | number) => {
                        alarm = Number(time);
                    },
                },
            },
            // A dispatch credential: the SchedulerDO refuses a job it could never dispatch.
            { LUNORA_ADMIN_TOKEN: "test-token", LUNORA_ORIGIN_URL: "https://app.test" },
        );
        const client = createScheduler({
            namespace: {
                get: () => {
                    return { fetch: async (input: Request | string, init?: RequestInit) => durableObject.fetch(new Request(input, init)) };
                },
                idFromName: (name: string) => name,
            },
        });
        const facade = withDeferredSchedules(client);
        const settle = beginDeferredSchedules({ scheduler: facade });

        const id = await facade.runAfter(1500.5, { __lunoraRef: "mail:send" } as never, {} as never);

        await expect(settle(true)).resolves.toBeUndefined();
        await expect(client.list()).resolves.toHaveLength(1);
        await expect(client.get(id)).resolves.toMatchObject({ id });
    });

    it("rejects a delay past the latest schedulable instant at the call site rather than at the flush", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);
        const settle = beginDeferredSchedules({ scheduler: facade });

        expect(() => facade.runAfter(Number.MAX_SAFE_INTEGER, "mail:send")).toThrow("later than the latest schedulable instant");

        await settle(true);

        expect(calls).toHaveLength(0);
    });

    it("keeps the rest of the scheduler surface reachable", async () => {
        expect.assertions(1);

        const log: string[] = [];
        const { scheduler } = recordingScheduler(log);
        const facade = withDeferredSchedules(scheduler);

        await expect(facade.cancel("job-1")).resolves.toStrictEqual({ cancelled: true, id: "job-1" });
    });

    it("is inert for a context whose scheduler was never wrapped", async () => {
        expect.assertions(1);

        const log: string[] = [];
        const { calls, scheduler } = recordingScheduler(log);
        const settle = beginDeferredSchedules({ scheduler });

        await scheduler.runAfter(0, "mail:send");
        await settle(true);

        // A query ctx (or an admin dispatch) gets the bare scheduler; the settle a
        // caller holds must be a no-op rather than a crash.
        expect(calls).toHaveLength(1);
    });
});

/**
 * The shard's schedule-rate budget as the facade sees it (see schedule-rate-breaker.ts in
 * `@lunora/do`): `admit` answers `undefined` for the first `limit` targets it is asked
 * about, then `deferTo`. The shard's real window is covered by its own suite; this pins
 * what the facade does with the answer.
 */
const budgetOutbox = (limit: number, deferTo: number) => {
    let admitted = 0;

    return {
        admit: vi.fn<() => number | undefined>(() => {
            if (admitted < limit) {
                admitted += 1;

                return undefined;
            }

            return deferTo;
        }),
        forget: vi.fn<(id: string) => void>(),
        record: vi.fn<(id: string, envelope: { when: number }) => string | undefined>(),
        wake: vi.fn<() => void>(),
    };
};

describe("withDeferredSchedules — replay dedup key", () => {
    it("hands the live call and its custody record the same dedupKey, so a replay is deduped at the receiver", async () => {
        expect.assertions(3);

        const liveOptions: Record<string, unknown>[] = [];
        const record = async (_when: number, _target: unknown, _args: unknown, options?: Record<string, unknown>): Promise<string> => {
            liveOptions.push(options ?? {});

            return String(options?.["id"]);
        };
        const outbox = budgetOutbox(10, 0);
        const facade = withDeferredSchedules({ cancel: async () => undefined, runAfter: record, runAt: record } as never, outbox) as unknown as {
            runAfter: (delayMs: number, target: string) => Promise<string>;
        };
        const settle = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "jobs:send");
        await settle(true);

        const recorded = outbox.record.mock.calls[0]?.[1] as { options?: { dedupKey?: unknown } } | undefined;
        const live = liveOptions[0];

        expect(typeof live?.["dedupKey"]).toBe("string");
        // The replay runs from the recorded options, so it must carry the live call's key.
        expect(recorded?.options?.dedupKey).toBe(live?.["dedupKey"]);
        expect(String(live?.["dedupKey"]).startsWith(`${String(live?.["id"])}-`)).toBe(true);
    });

    it.each([[""], ["-leading-dash"], ["has:colon"]])("refuses a caller dedupKey %j before it takes custody, so the mutation rolls back", async (dedupKey) => {
        expect.assertions(2);

        const record = async (): Promise<string> => "never";
        const outbox = budgetOutbox(10, 0);
        const facade = withDeferredSchedules({ cancel: async () => undefined, runAfter: record, runAt: record } as never, outbox) as unknown as {
            runAfter: (delayMs: number, target: string, args?: Record<string, unknown>, options?: Record<string, unknown>) => Promise<string>;
        };

        beginDeferredSchedules({ scheduler: facade });

        // Thrown synchronously, like a refused id or args, so it unwinds the handler.
        expect(() => facade.runAfter(0, "jobs:send", {}, { dedupKey })).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
        expect(outbox.record).not.toHaveBeenCalled();
    });
});

describe("withDeferredSchedules — scheduling user", () => {
    type FacadeRunAfter = (delayMs: number, target: string, args?: Record<string, unknown>, options?: Record<string, unknown>) => Promise<string>;

    const build = (userId: () => string | undefined) => {
        const liveOptions: Record<string, unknown>[] = [];
        const record = async (_when: number, _target: unknown, _args: unknown, options?: Record<string, unknown>): Promise<string> => {
            liveOptions.push(options ?? {});

            return typeof options?.["id"] === "string" ? options["id"] : "immediate";
        };
        const outbox = budgetOutbox(10, 0);
        const facade = withDeferredSchedules({ cancel: async () => undefined, runAfter: record, runAt: record } as never, outbox, userId) as unknown as {
            runAfter: FacadeRunAfter;
        };

        return { facade, liveOptions, outbox };
    };

    it("fixes the user in the custody record and on the after-commit call, read when the call is made", async () => {
        expect.assertions(2);

        let current: string | undefined = "user-1";
        const { facade, liveOptions, outbox } = build(() => current);
        const settle = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "jobs:send", {}, { dedupKey: "daily" });
        // The replay may run with no identity: what was recorded is what it sends.
        current = undefined;
        await settle(true);

        const recorded = outbox.record.mock.calls[0]?.[1] as { options?: Record<string, unknown> } | undefined;

        expect(recorded?.options?.["dedupUserId"]).toBe("user-1");
        expect(liveOptions[0]?.["dedupUserId"]).toBe("user-1");
    });

    it("carries the user on the immediate call made outside a transaction", async () => {
        expect.assertions(1);

        const { facade, liveOptions } = build(() => "user-2");

        await facade.runAfter(0, "jobs:send", {}, { dedupKey: "daily" });

        expect(liveOptions[0]?.["dedupUserId"]).toBe("user-2");
    });

    it("drops a dedupUserId the caller passed when there is no user, so app code cannot pick its scope", async () => {
        expect.assertions(3);

        const { facade, liveOptions, outbox } = build(() => undefined);

        await facade.runAfter(0, "jobs:send", {}, { dedupKey: "daily", dedupUserId: "someone-else" });

        const settle = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "jobs:send", {}, { dedupKey: "daily", dedupUserId: "someone-else" });
        await settle(true);

        const recorded = outbox.record.mock.calls[0]?.[1] as { options?: Record<string, unknown> } | undefined;

        expect(liveOptions[0]).not.toHaveProperty("dedupUserId");
        expect(liveOptions[1]).not.toHaveProperty("dedupUserId");
        expect(recorded?.options).not.toHaveProperty("dedupUserId");
    });

    it("passes no inherited dedupUserId on when there is no user, on the immediate and the deferred path", async () => {
        expect.assertions(3);

        const { facade, liveOptions, outbox } = build(() => undefined);
        // An own copy would be dropped; one reached through the prototype must not get through either.
        const inherited = (): Record<string, unknown> =>
            Object.assign(Object.create({ dedupUserId: "someone-else" }) as Record<string, unknown>, { dedupKey: "daily" });

        await facade.runAfter(0, "jobs:send", {}, inherited());

        const settle = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "jobs:send", {}, inherited());
        await settle(true);

        const recorded = outbox.record.mock.calls[0]?.[1] as { options?: Record<string, unknown> } | undefined;

        expect(liveOptions.map((options) => options["dedupUserId"])).toStrictEqual([undefined, undefined]);
        expect(liveOptions[0]?.["dedupKey"]).toBe("daily");
        expect(recorded?.options?.["dedupUserId"]).toBeUndefined();
    });

    it("replaces a dedupUserId the caller passed with the real user", async () => {
        expect.assertions(1);

        const { facade, liveOptions } = build(() => "user-1");

        await facade.runAfter(0, "jobs:send", {}, { dedupKey: "daily", dedupUserId: "someone-else" });

        expect(liveOptions[0]?.["dedupUserId"]).toBe("user-1");
    });
});

describe("withDeferredSchedules — schedule-rate budget", () => {
    const NOW = 1_700_000_000_000;
    const WINDOW = 60_000;
    const DEFER_TO = NOW + WINDOW + 1;

    beforeEach(() => {
        vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("asks the budget once per target per dispatch, so one fan-out is one decision", async () => {
        expect.assertions(3);

        const { calls, scheduler } = recordingScheduler([]);
        const outbox = budgetOutbox(3, DEFER_TO);
        const facade = withDeferredSchedules(scheduler, outbox);

        // A fan-out of ten jobs to one target from one invocation, past a budget of three.
        for (let index = 0; index < 10; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- the fan-out is one invocation's calls in declaration order
            await facade.runAfter(0, "import:row");
        }

        expect(outbox.admit).toHaveBeenCalledTimes(1);
        expect(calls).toHaveLength(10);
        // Every job in the fan-out keeps its own due time: none of them is deferred piecemeal.
        expect(calls.every((call) => call.when === 0)).toBe(true);
    });

    it("defers a self-rescheduling loop's live call to the instant the budget gives, one dispatch at a time", async () => {
        expect.assertions(4);

        const { calls, scheduler } = recordingScheduler([]);
        const outbox = budgetOutbox(3, DEFER_TO);

        // Each run is its own dispatch, so each builds its own facade and asks once.
        for (let run = 0; run < 5; run += 1) {
            // eslint-disable-next-line no-await-in-loop -- each run schedules the next one, the chain being modelled
            await withDeferredSchedules(scheduler, outbox).runAfter(0, "loop:self");
        }

        expect(calls.slice(0, 3).map((call) => call.when)).toEqual([0, 0, 0]);
        // Past the budget the live call is a delay that lands on the deferred instant.
        expect(calls[3]?.when).toBe(DEFER_TO - NOW);
        expect(calls[4]?.when).toBe(DEFER_TO - NOW);
        expect(outbox.admit).toHaveBeenCalledTimes(5);
    });

    it("writes the deferred instant into custody and into the replayed call, for a mutation", async () => {
        expect.assertions(3);

        const { calls, scheduler } = recordingScheduler([]);
        const outbox = budgetOutbox(0, DEFER_TO);
        const context = { scheduler: withDeferredSchedules(scheduler, outbox) };

        const settle = beginDeferredSchedules(context);

        await context.scheduler.runAfter(0, "loop:self");
        await settle(true);

        expect(outbox.record).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ when: DEFER_TO }));
        expect(calls).toHaveLength(1);
        expect(calls[0]?.when).toBe(DEFER_TO - NOW);
    });

    it("never brings a job forward: a far-future instant keeps its time past the deferral", async () => {
        expect.assertions(1);

        const { calls, scheduler } = recordingScheduler([]);
        const facade = withDeferredSchedules(scheduler, budgetOutbox(0, DEFER_TO));
        const later = NOW + 10 * WINDOW;

        await facade.runAt(later, "reminder:send");

        expect(calls[0]?.when).toBe(later);
    });

    it("leaves every call alone when the outbox answers within budget", async () => {
        expect.assertions(1);

        const { calls, scheduler } = recordingScheduler([]);
        const facade = withDeferredSchedules(scheduler, budgetOutbox(Number.POSITIVE_INFINITY, DEFER_TO));

        await facade.runAfter(5000, "mail:send");

        expect(calls[0]?.when).toBe(5000);
    });
});

describe("deferred schedules — a hand-off that fails after the commit", () => {
    /** An outbox that keeps what it was given and answers `retryLater` as told. */
    const custody = (retries: boolean) => {
        const recorded: unknown[] = [];
        const retried: string[] = [];
        let woken = 0;

        return {
            outbox: {
                admit: () => undefined,
                forget: () => {},
                record: (_id: string, envelope: { args: unknown }) => {
                    recorded.push(envelope.args);

                    return undefined;
                },
                retryLater: (id: string) => {
                    retried.push(id);

                    return retries;
                },
                wake: () => {
                    woken += 1;
                },
            },
            recorded,
            retried,
            wakes: () => woken,
        };
    };

    /** A scheduler that refuses every job with `code`, or a transport failure without one. */
    const refusingWith = (code?: string) => {
        const refuse = (_when: number, _target: string, _args: unknown, _options?: { id?: string }): Promise<string> =>
            Promise.reject(code === undefined ? new Error("refused: unreachable") : new LunoraError(code, `refused: ${code}`));

        return { runAfter: refuse, runAt: refuse };
    };

    const settleOne = async (scheduler: ReturnType<typeof refusingWith>, outbox?: ReturnType<typeof custody>["outbox"]): Promise<void> => {
        const facade = withDeferredSchedules(scheduler, outbox);
        const settle = beginDeferredSchedules({ scheduler: facade });

        await facade.runAfter(0, "mail:send", {}, { id: "job-1" });
        await settle(true);
    };

    it.each([undefined, "ORIGIN_NOT_CONFIGURED"])("answers normally when custody will retry (%s)", async (code) => {
        expect.assertions(3);

        const { outbox, retried, wakes } = custody(true);

        await expect(settleOne(refusingWith(code), outbox)).resolves.toBeUndefined();

        expect(retried).toStrictEqual(["job-1"]);
        expect(wakes()).toBe(1);
    });

    it.each(["DUPLICATE_SCHEDULE_ID", "INVALID_INPUT", "INVALID_SCHEDULE_ID"])("raises %s, which no retry changes, marked committed", async (code) => {
        expect.assertions(2);

        const { outbox, wakes } = custody(true);

        await expect(settleOne(refusingWith(code), outbox)).rejects.toMatchObject({ code, committed: true });

        expect(wakes()).toBe(1);
    });

    it.each([
        ["custody will not retry", custody(false).outbox],
        ["there is no outbox", undefined],
    ])("raises the failure marked committed when %s", async (_label, outbox) => {
        expect.assertions(1);

        await expect(settleOne(refusingWith(), outbox)).rejects.toMatchObject({ committed: true, message: "refused: unreachable" });
    });

    it("records `{}` for a call with no args, so the retry loop can replay it", async () => {
        expect.assertions(1);

        const { outbox, recorded } = custody(true);
        const facade = withDeferredSchedules(refusingWith(), outbox);
        const settle = beginDeferredSchedules({ scheduler: facade });

        await (facade.runAfter as (delayMs: number, target: string) => Promise<string>)(0, "mail:send");
        await settle(false);

        expect(recorded).toStrictEqual([{}]);
    });
});

describe("deferred schedules — the shard a job runs on", () => {
    interface ShardOptions {
        shardKey?: string | null;
    }

    /** Schedule once from `tenant-a` and answer the options the scheduler and the custody record got. */
    const scheduleFromTenant = async (options: ShardOptions | undefined, target = "mail:send", inMutation = true) => {
        const sent: (ShardOptions | undefined)[] = [];
        const recorded: string[] = [];
        const schedule = async (_when: number, _target: string, _args?: unknown, given?: ShardOptions): Promise<string> => {
            sent.push(given);

            return "job";
        };
        const facade = withDeferredSchedules(
            { runAfter: schedule, runAt: schedule },
            {
                admit: () => undefined,
                forget: () => {},
                record: (_id, envelope) => {
                    // As the store keeps it: the replay reads the JSON, not this object.
                    recorded.push(JSON.stringify(envelope.options));

                    return undefined;
                },
                wake: () => {},
            },
            undefined,
            "tenant-a",
        );
        const settle = inMutation ? beginDeferredSchedules({ scheduler: facade }) : undefined;

        await facade.runAfter(0, target, {}, options);
        await settle?.(true);

        return { recorded: (JSON.parse(recorded[0] ?? "{}") as ShardOptions).shardKey, sent: sent[0]?.shardKey };
    };

    it.each([
        ["the scheduling shard when the call names none", undefined, "tenant-a"],
        ["the scheduling shard when only other options are given", {}, "tenant-a"],
        ["the shard the call names", { shardKey: "tenant-b" }, "tenant-b"],
        ["no shard, which is the default one, for `null`", { shardKey: null }, undefined],
    ])("sends %s, and records the same for a replay", async (_label, options, expected) => {
        expect.assertions(1);

        await expect(scheduleFromTenant(options)).resolves.toStrictEqual({ recorded: expected, sent: expected });
    });

    it("applies outside a mutation too, where nothing is buffered", async () => {
        expect.assertions(1);

        await expect(scheduleFromTenant(undefined, "mail:send", false)).resolves.toStrictEqual({ recorded: undefined, sent: "tenant-a" });
    });

    it("leaves the agent run-start mutation on the default shard, the only one that has the threads", async () => {
        expect.assertions(1);

        await expect(scheduleFromTenant(undefined, "agents:agentRun")).resolves.toStrictEqual({ recorded: undefined, sent: undefined });
    });
});
