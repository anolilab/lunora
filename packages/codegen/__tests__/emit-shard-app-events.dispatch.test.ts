/**
 * `ctx.events.emit` driven through the REAL emitted shard (`fixtures/app-events`):
 * the generated `buildCtx`, `runMutationTransaction` and the deferred-schedule facade,
 * on Node's own SQLite with a BEGIN/ROLLBACK `storage.transaction` (see
 * `emit-shard-schedule-outbox.dispatch.test.ts` for the harness). The only double is
 * the scheduler, which records what it was handed so each job can then be delivered
 * to the listener it names, the way the SchedulerDO's dispatch would.
 *
 * What it pins is the delivery contract the docs promise: an emit inside a mutation
 * reaches its listeners only when that mutation commits, including a mutation an
 * action composes, whose ctx is a copy of the action's with its own scheduler.
 */
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { createShardDO } from "./fixtures/app-events/lunora/_generated/shard";

interface ScheduledJob {
    args: Record<string, unknown>;
    target: unknown;
}

interface Shard {
    handleRpc: (path: string, args: Record<string, unknown>) => Promise<unknown>;
}

/** The shard's private ctx builder, reached for the paths no fixture function dispatches (a shape, an admin ctx). */
type BuildContext = (options: { functionPath?: string }) => Record<string, unknown> & {
    runMutation: (reference: { __lunoraRef: string }, args: Record<string, unknown>) => Promise<unknown>;
};

const buildContextOf = (shard: Shard): BuildContext => {
    const { buildCtx } = shard as unknown as { buildCtx: BuildContext };

    return buildCtx.bind(shard);
};

const createHarness = (): { scheduled: ScheduledJob[]; shard: Shard } => {
    const database = new DatabaseSync(":memory:");
    const run = (query: string, ...parameters: unknown[]): unknown => {
        const rows = database.prepare(query).all(...(parameters as never[])) as unknown[];

        return { one: () => rows[0], toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
    };
    const scheduled: ScheduledJob[] = [];
    const accept = async (target: unknown, args: Record<string, unknown>, options?: { id?: string }): Promise<string> => {
        scheduled.push({ args, target });

        return options?.id ?? "minted";
    };

    const ShardClass = createShardDO({
        scheduler: () => {
            return {
                cancel: async (): Promise<{ cancelled: boolean }> => {
                    return { cancelled: false };
                },
                runAfter: async (_delayMs: number, target: unknown, args: Record<string, unknown>, options?: { id?: string }) => accept(target, args, options),
                runAt: async (_at: number, target: unknown, args: Record<string, unknown>, options?: { id?: string }) => accept(target, args, options),
            };
        },
    });
    const state = {
        acceptWebSocket: () => undefined,
        getWebSockets: () => [],
        id: { name: "shard-a" },
        storage: {
            setAlarm: async (): Promise<void> => undefined,
            sql: { exec: run },
            transaction: async <R>(closure: () => Promise<R>): Promise<R> => {
                run("BEGIN");

                try {
                    const result = await closure();

                    run("COMMIT");

                    return result;
                } catch (error) {
                    run("ROLLBACK");

                    throw error;
                }
            },
        },
    };
    const shard = new (ShardClass as unknown as new (state: unknown, env: unknown) => Shard)(state, {});

    return {
        scheduled,
        shard,
    };
};

/**
 * Hand every recorded job to the listener it targets, as the scheduler's dispatch does. A
 * listener is internal, so the dispatch is marked system the way the scheduler's signed
 * request is.
 */
const deliver = async (harness: ReturnType<typeof createHarness>): Promise<void> => {
    Object.assign(harness.shard, { currentRequestSystem: true });

    for (const job of harness.scheduled) {
        // eslint-disable-next-line no-await-in-loop -- one dispatch at a time, as the scheduler delivers them
        await harness.shard.handleRpc(String(job.target), job.args);
    }
};

describe("ctx.events through the emitted shard", () => {
    it("schedules every listener when the mutation commits, and the listener runs", async () => {
        expect.assertions(3);

        const harness = createHarness();
        const userId = await harness.shard.handleRpc("users:signUp", { name: "Ada" });

        expect(harness.scheduled.map((job) => job.target)).toStrictEqual(["welcome:auditSignUp", "welcome:sendWelcome"]);
        expect(harness.scheduled.map((job) => job.args)).toStrictEqual([{ payload: { name: "Ada", userId } }, { payload: { name: "Ada", userId } }]);

        await deliver(harness);

        const welcomes = (await harness.shard.handleRpc("users:welcomes", {})) as { name: string; userId: string }[];

        expect(welcomes.map((row) => [row.name, row.userId])).toStrictEqual([["Ada", userId]]);
    });

    it("schedules nothing when the mutation rolls back after emitting", async () => {
        expect.assertions(3);

        const harness = createHarness();

        await expect(harness.shard.handleRpc("users:signUp", { fail: true, name: "Ada" })).rejects.toThrow("sign-up rolled back");
        expect(harness.scheduled).toStrictEqual([]);
        await expect(harness.shard.handleRpc("users:welcomes", {})).resolves.toStrictEqual([]);
    });

    it("ties an emit in a mutation an action composes to that mutation's commit", async () => {
        expect.assertions(3);

        const harness = createHarness();

        await expect(harness.shard.handleRpc("users:signUpFromAction", { fail: true, name: "Ada" })).rejects.toThrow("sign-up rolled back");
        expect(harness.scheduled).toStrictEqual([]);

        await harness.shard.handleRpc("users:signUpFromAction", { name: "Grace" });

        expect(harness.scheduled.map((job) => job.target)).toStrictEqual(["welcome:auditSignUp", "welcome:sendWelcome"]);
    });

    it("keeps ctx.events off a ctx that cannot write", () => {
        expect.assertions(3);

        const buildContext = buildContextOf(createHarness().shard);

        expect("events" in buildContext({ functionPath: "users:signUp" })).toBe(true);
        expect("events" in buildContext({ functionPath: "__shape__:users" })).toBe(false);
        expect("events" in buildContext({})).toBe(false);
    });

    it("lets a mutation composed from a ctx with no kind emit on its commit", async () => {
        expect.assertions(1);

        const harness = createHarness();

        // A first dispatch migrates the schema the composed insert writes to.
        await harness.shard.handleRpc("users:welcomes", {});
        await buildContextOf(harness.shard)({}).runMutation({ __lunoraRef: "users:signUpInternal" }, { name: "Ada" });

        expect(harness.scheduled.map((job) => job.target)).toStrictEqual(["welcome:auditSignUp", "welcome:sendWelcome"]);
    });
});
