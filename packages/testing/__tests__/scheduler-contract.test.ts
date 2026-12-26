import { LunoraError } from "@lunora/errors";
import type { SchedulerEnv } from "@lunora/scheduler";
import { createScheduler, SchedulerDO } from "@lunora/scheduler";
import { defineSchema, defineTable, initLunora, v } from "@lunora/server";
import { afterAll, describe, expect, it } from "vitest";

import { lunoraTest } from "../src/index";

/**
 * `lunoraTest`'s `ctx.scheduler` must take what production takes and refuse what production refuses.
 * One table of calls runs against the real client (`createScheduler`) talking to a real `SchedulerDO`,
 * and against the fake in both contexts a handler schedules from: a mutation, where `@lunora/server`'s
 * deferral facade checks the call first, and an action, where the call goes straight to the scheduler.
 * A row's verdict is declared once and has to hold for all three.
 */

const { internalMutation } = initLunora.dataModel().create();

const schema = defineSchema({ log: defineTable({ message: v.string() }) });

const appendLog = internalMutation.input({ message: v.string() }).mutation(async ({ args, ctx }) => ctx.db.insert("log", { message: args.message }));

interface ScheduleCalls {
    runAfter: (delayMs: number, target: string, args: Record<string, unknown>, options?: Record<string, unknown>) => Promise<string>;
    runAt: (instant: number | Date, target: string, args: Record<string, unknown>, options?: Record<string, unknown>) => Promise<string>;
}

interface Row {
    /** The call, made against a scheduler. */
    call: (scheduler: ScheduleCalls) => Promise<string>;
    name: string;
    /** `refused` rows name the error code every implementation answers with. */
    verdict: "accepted" | { refused: string };
}

const TARGET = "log:appendLog";
const ARGS = { message: "x" };
const INVALID_INPUT = { refused: "INVALID_INPUT" } as const;

const ROWS: ReadonlyArray<Row> = [
    { call: (s) => s.runAfter(0, TARGET, ARGS), name: "a zero delay", verdict: "accepted" },
    { call: (s) => s.runAfter(1500.5, TARGET, ARGS), name: "a fractional delay", verdict: "accepted" },
    { call: (s) => s.runAfter(-5, TARGET, ARGS), name: "a negative delay", verdict: INVALID_INPUT },
    { call: (s) => s.runAfter(Number.NaN, TARGET, ARGS), name: "a NaN delay", verdict: INVALID_INPUT },
    { call: (s) => s.runAfter(Number.POSITIVE_INFINITY, TARGET, ARGS), name: "an infinite delay", verdict: INVALID_INPUT },
    { call: (s) => s.runAt(1, TARGET, ARGS), name: "an overdue instant", verdict: "accepted" },
    { call: (s) => s.runAt(new Date(Date.now() + 60_000), TARGET, ARGS), name: "a Date in the future", verdict: "accepted" },
    { call: (s) => s.runAt(Number.NaN, TARGET, ARGS), name: "a NaN instant", verdict: INVALID_INPUT },
    { call: (s) => s.runAt(Number.POSITIVE_INFINITY, TARGET, ARGS), name: "an infinite instant", verdict: INVALID_INPUT },
    { call: (s) => s.runAt(new Date("not a date"), TARGET, ARGS), name: "an invalid Date", verdict: INVALID_INPUT },
    { call: (s) => s.runAfter(0, TARGET, ARGS, { dedupKey: "good_key-1" }), name: "a well-formed dedup key", verdict: "accepted" },
    { call: (s) => s.runAfter(0, TARGET, ARGS, { dedupKey: "-bad" }), name: "a dedup key that starts with a dash", verdict: INVALID_INPUT },
    { call: (s) => s.runAfter(0, TARGET, ARGS, { dedupKey: "" }), name: "an empty dedup key", verdict: INVALID_INPUT },
    { call: (s) => s.runAfter(0, TARGET, ARGS, { dedupKey: "has space" }), name: "a dedup key with a space", verdict: INVALID_INPUT },
    { call: (s) => s.runAfter(0, TARGET, ARGS, { dedupKey: "k".repeat(513) }), name: "a dedup key past the length bound", verdict: INVALID_INPUT },
    { call: (s) => s.runAfter(0, TARGET, ARGS, { dedupKey: 7 as unknown as string }), name: "a dedup key that is not a string", verdict: INVALID_INPUT },
    { call: (s) => s.runAfter(0, TARGET, { amount: 1n }), name: "a bigint argument", verdict: "accepted" },
    { call: (s) => s.runAfter(0, TARGET, { at: new Date(0) }), name: "a Date argument", verdict: "accepted" },
];

/** A Durable Object's storage in memory: ordered keys, with `list`'s prefix, `startAfter`, `end` and `limit`. */
const createState = (): ConstructorParameters<typeof SchedulerDO>[0] => {
    const entries = new Map<string, unknown>();
    let alarm: number | null = null;
    const byCodeUnit = (left: string, right: string): number => {
        if (left < right) {
            return -1;
        }

        return left > right ? 1 : 0;
    };

    return {
        storage: {
            delete: async (keyOrKeys: string | string[]) => {
                const keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];

                return keys.filter((key) => entries.delete(key)).length;
            },
            deleteAlarm: async () => {
                alarm = null;
            },
            get: async <T = unknown>(key: string) => entries.get(key) as T | undefined,
            getAlarm: async () => alarm,
            list: async <T = unknown>(options: { end?: string; limit?: number; prefix?: string; startAfter?: string } = {}) => {
                const { end, limit, prefix = "", startAfter } = options;
                const keys = [...entries.keys()]
                    .filter((key) => key.startsWith(prefix) && (startAfter === undefined || key > startAfter) && (end === undefined || key < end))
                    .toSorted(byCodeUnit);

                return new Map(keys.slice(0, limit ?? keys.length).map((key) => [key, entries.get(key) as T]));
            },
            put: async <T = unknown>(keyOrEntries: Record<string, T> | string, value?: T) => {
                if (typeof keyOrEntries === "string") {
                    entries.set(keyOrEntries, value);

                    return;
                }

                for (const [key, entry] of Object.entries(keyOrEntries)) {
                    entries.set(key, entry);
                }
            },
            setAlarm: async (time: number | Date) => {
                alarm = time instanceof Date ? time.getTime() : time;
            },
        },
    };
};

/** The production client over a real `SchedulerDO`: nothing is fired, so the job it accepts just sits pending. */
const createProduction = (): ScheduleCalls => {
    const durableObject = new SchedulerDO(createState(), { LUNORA_ADMIN_TOKEN: "test-token", LUNORA_ORIGIN_URL: "https://app.test" } satisfies SchedulerEnv);
    const scheduler = createScheduler({
        namespace: {
            get: () => {
                return { fetch: async (input: Request | string, init?: RequestInit) => durableObject.fetch(new Request(input, init)) };
            },
            idFromName: (name: string) => {
                return { toString: () => name };
            },
        },
    });

    return scheduler as unknown as ScheduleCalls;
};

/** What a call came to: its job id's presence, or the code of the error it threw. */
const outcomeOf = async (call: () => Promise<string>): Promise<{ accepted: true } | { refused: string }> => {
    try {
        await call();

        return { accepted: true };
    } catch (error: unknown) {
        return { refused: error instanceof LunoraError ? error.code : `not a LunoraError: ${String(error)}` };
    }
};

describe("ctx.scheduler in lunoraTest matches the production scheduler", () => {
    const harness = lunoraTest(schema, { functions: { "log:appendLog": appendLog } });
    const production = createProduction();

    afterAll(() => {
        harness.close();
    });

    const expected = (row: Row): { accepted: true } | { refused: string } => (row.verdict === "accepted" ? { accepted: true } : row.verdict);

    describe.each(ROWS)("$name", (row) => {
        it("is answered as declared by the production client", async () => {
            expect.assertions(1);

            await expect(outcomeOf(() => row.call(production))).resolves.toStrictEqual(expected(row));
        });

        it("is answered the same by a mutation of the harness", async () => {
            expect.assertions(1);

            await expect(outcomeOf(async () => harness.run(async (ctx) => row.call(ctx.scheduler as unknown as ScheduleCalls)))).resolves.toStrictEqual(
                expected(row),
            );
        });

        it("is answered the same by an action of the harness", async () => {
            expect.assertions(1);

            await expect(outcomeOf(async () => harness.action(async (ctx) => row.call(ctx.scheduler as unknown as ScheduleCalls)))).resolves.toStrictEqual(
                expected(row),
            );
        });
    });
});
