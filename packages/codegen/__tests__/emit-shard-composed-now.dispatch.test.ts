/**
 * `ctx.now` is the time the function began, driven through the REAL dispatch.
 *
 * An action can run for minutes before it composes a mutation that stamps its
 * result. That mutation begins when it is called, so it must not read the
 * action's start as its own; a query the action composes must not either. A
 * mutation is one instant: what it composes shares its `now`.
 */
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { sqliteExec } from "./_helpers/sqlite-host";
import { LUNORA_FUNCTIONS } from "./fixtures/delta-sync/lunora/_generated/functions";
import { createShardDO } from "./fixtures/delta-sync/lunora/_generated/shard";

interface TestCtx {
    now: number;
    runMutation: (reference: { __lunoraRef: string }, args: Record<string, unknown>) => Promise<unknown>;
    runQuery: (reference: { __lunoraRef: string }, args: Record<string, unknown>) => Promise<unknown>;
}

const START = 1_700_000_000_000;
const TEN_MINUTES = 600_000;

const createShard = (): { handleRpc: (path: string, args: Record<string, unknown>) => Promise<unknown> } => {
    const database = new DatabaseSync(":memory:");
    const ShardClass = createShardDO({});

    return new ShardClass(
        {
            acceptWebSocket: () => undefined,
            getWebSockets: () => [],
            id: { name: "shard-a" },
            storage: { sql: { exec: sqliteExec(database) } },
        },
        {},
    );
};

const register = (path: string, kind: "action" | "mutation" | "query", handler: (ctx: TestCtx) => unknown): void => {
    (LUNORA_FUNCTIONS as unknown as Record<string, unknown>)[path] = { args: {}, handler, kind };
};

const passTenMinutes = (): void => {
    vi.setSystemTime(Date.now() + TEN_MINUTES);
};

describe("emitted shard — ctx.now of a composed call", () => {
    beforeAll(() => {
        register("composedNow:query", "query", (ctx) => ctx.now);
        register("composedNow:queryOfQuery", "query", async (ctx) => ctx.runQuery({ __lunoraRef: "composedNow:query" }, {}));
        register("composedNow:mutation", "mutation", (ctx) => ctx.now);

        for (const [name, path] of [
            ["actionRunsMutation", "composedNow:mutation"],
            ["actionRunsQuery", "composedNow:query"],
            ["actionRunsNestedQuery", "composedNow:queryOfQuery"],
        ] as const) {
            const run = path === "composedNow:mutation" ? "runMutation" : "runQuery";

            register(`composedNow:${name}`, "action", async (ctx) => {
                const before = await ctx[run]({ __lunoraRef: path }, {});

                passTenMinutes();

                return { after: await ctx[run]({ __lunoraRef: path }, {}), before, own: ctx.now };
            });
        }

        register("composedNow:mutationRunsBoth", "mutation", async (ctx) => {
            passTenMinutes();

            return {
                mutation: await ctx.runMutation({ __lunoraRef: "composedNow:mutation" }, {}),
                own: ctx.now,
                query: await ctx.runQuery({ __lunoraRef: "composedNow:query" }, {}),
            };
        });
    });

    beforeEach(() => {
        vi.useFakeTimers({ now: START, toFake: ["Date"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it.each(["actionRunsMutation", "actionRunsQuery", "actionRunsNestedQuery"])(
        "begins when the action calls it, not when the action began: %s",
        async (name) => {
            expect.assertions(1);

            await expect(createShard().handleRpc(`composedNow:${name}`, {})).resolves.toStrictEqual({ after: START + TEN_MINUTES, before: START, own: START });
        },
    );

    it("stays the mutation's own instant for what the mutation composes", async () => {
        expect.assertions(1);

        await expect(createShard().handleRpc("composedNow:mutationRunsBoth", {})).resolves.toStrictEqual({ mutation: START, own: START, query: START });
    });
});
