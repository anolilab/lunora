/**
 * A query composed with `ctx.runQuery` from a mutation or action, driven through
 * the REAL dispatch (see `emit-shard-deferred-deletes.dispatch.test.ts` for the
 * harness and why it exists).
 *
 * The composed query must behave as it does when called directly or live: no
 * `ctx.origin`, no origin fallback in the storage facade, and a `run*` guard that
 * refuses a mutation — while the calling mutation keeps its own `ctx.origin`.
 */
import { DatabaseSync } from "node:sqlite";

import { beforeAll, describe, expect, it } from "vitest";

import { LUNORA_FUNCTIONS } from "./fixtures/delta-sync/lunora/_generated/functions";
import { createShardDO } from "./fixtures/delta-sync/lunora/_generated/shard";

interface TestCtx {
    origin?: string;
    runAction: (reference: { __lunoraRef: string }, args: Record<string, unknown>) => Promise<unknown>;
    runMutation: (reference: { __lunoraRef: string }, args: Record<string, unknown>) => Promise<unknown>;
    runQuery: (reference: { __lunoraRef: string }, args: Record<string, unknown>, options?: { untracked?: boolean }) => Promise<unknown>;
    storage: { getUrl: (key: string) => string };
}

const ORIGIN = "https://chat.example.com";

const createState = (): unknown => {
    const database = new DatabaseSync(":memory:");
    const run = (query: string, ...parameters: unknown[]): unknown => {
        const rows = database.prepare(query).all(...(parameters as never[])) as unknown[];

        return { one: () => rows[0], toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
    };

    return {
        acceptWebSocket: () => undefined,
        getWebSockets: () => [],
        id: { name: "shard-a" },
        storage: { sql: { exec: run } },
    };
};

/** A shard whose every dispatch arrived on {@link ORIGIN}, with storage that signs against the origin it was built with. */
const createShard = (): { handleRpc: (path: string, args: Record<string, unknown>) => Promise<unknown> } => {
    const ShardClass = createShardDO({
        storage: (_env, origin) => {
            return { getUrl: (key: string) => `${origin ?? "no-origin"}/${key}` };
        },
    });

    const shard = new ShardClass(createState() as never, {});

    // `getCurrentOrigin` is what `/rpc` sets from `x-lunora-origin`; the harness
    // calls `handleRpc` directly, so it is pinned here instead.
    Object.defineProperty(shard, "getCurrentOrigin", { value: () => ORIGIN });

    return shard;
};

const register = (path: string, kind: "action" | "mutation" | "query" | "stream", handler: (ctx: TestCtx) => unknown): void => {
    (LUNORA_FUNCTIONS as unknown as Record<string, unknown>)[path] = { args: {}, handler, kind };
};

/** The shard's protected stream entry point, as the harness reaches it. */
interface StreamHost {
    executeStream: (path: string, args: Record<string, unknown>) => { iterator: (signal: AbortSignal) => AsyncIterable<unknown> } | null;
}

/**
 * `executeStream` is protected: a WebSocket upgrade is not needed to test what a
 * stream's ctx may do, so the harness calls it directly.
 */
const streamOf = (shard: object): StreamHost => shard as StreamHost;

/** Every chunk a stream yields, or the error it throws, on a fresh shard. */
const collect = async (path: string): Promise<unknown[]> => {
    const chunks: unknown[] = [];
    const stream = streamOf(createShard()).executeStream(path, {});

    for await (const chunk of stream?.iterator(new AbortController().signal) ?? []) {
        chunks.push(chunk);
    }

    return chunks;
};

/** More parallel calls than `ctx.run*` may nest, summed over their results. */
const fanOut = async (ctx: TestCtx, path: string): Promise<number> => {
    const results = await Promise.all(Array.from({ length: 40 }, async () => ctx.runQuery({ __lunoraRef: path }, {})));

    return (results as number[]).reduce((sum, value) => sum + value, 0);
};

describe("emitted shard — composed ctx.runQuery", () => {
    /** One entry per call the counting functions below entered. */
    const entered: string[] = [];

    beforeAll(() => {
        register("composed:sign", "query", (ctx) => {
            return { origin: ctx.origin ?? null, url: ctx.storage.getUrl("a.png") };
        });

        register("composed:noop", "mutation", () => undefined);

        register("composed:tryMutate", "query", async (ctx) => ctx.runMutation({ __lunoraRef: "composed:noop" }, {}));

        register("composed:fromMutation", "mutation", async (ctx) => {
            return {
                own: { origin: ctx.origin ?? null, url: ctx.storage.getUrl("a.png") },
                tracked: await ctx.runQuery({ __lunoraRef: "composed:sign" }, {}),
                untracked: await ctx.runQuery({ __lunoraRef: "composed:sign" }, {}, { untracked: true }),
            };
        });

        register("composed:actionTryMutate", "action", async (ctx) => ctx.runQuery({ __lunoraRef: "composed:tryMutate" }, {}));

        register("composed:feed", "stream", async function* feed() {
            yield "chunk";
        });

        register("composed:feedWrites", "stream", async function* feedWrites(ctx) {
            yield await ctx.runMutation({ __lunoraRef: "composed:noop" }, {});
        });

        register("composed:slow", "query", async () => {
            await Promise.resolve();

            return 1;
        });

        // Two levels, each wider than the depth limit.
        register("composed:fanOutInner", "query", async (ctx) => fanOut(ctx, "composed:slow"));
        register("composed:fanOut", "query", async (ctx) => fanOut(ctx, "composed:fanOutInner"));
        register("composed:fanOutMutation", "mutation", async (ctx) => fanOut(ctx, "composed:slow"));

        // Twenty actions deep, then queries until something refuses.
        register("composed:actionsThenQueries", "action", async (ctx) => {
            entered.push("action");

            return entered.length < 20
                ? ctx.runAction({ __lunoraRef: "composed:actionsThenQueries" }, {})
                : ctx.runQuery({ __lunoraRef: "composed:countedCycle" }, {});
        });
        register("composed:countedCycle", "query", async (ctx) => {
            entered.push("query");

            return ctx.runQuery({ __lunoraRef: "composed:countedCycle" }, {});
        });

        // The inner action returns without awaiting the mutation it started.
        register("composed:never", "mutation", async () => new Promise(() => {}));
        register("composed:leavesWork", "action", (ctx) => {
            // eslint-disable-next-line no-void -- the call is left running on purpose
            void ctx.runMutation({ __lunoraRef: "composed:never" }, {});
        });
        register("composed:awaitsLeaver", "action", async (ctx) => ctx.runAction({ __lunoraRef: "composed:leavesWork" }, {}));

        register("composed:cycle", "query", async (ctx) => ctx.runQuery({ __lunoraRef: "composed:cycle" }, {}));
        register("composed:cycleUntracked", "query", async (ctx) => ctx.runQuery({ __lunoraRef: "composed:cycleUntracked" }, {}, { untracked: true }));
        register("composed:cycleMutation", "mutation", async (ctx) => ctx.runMutation({ __lunoraRef: "composed:cycleMutation" }, {}));
    });

    it("gives a query no request origin however it is reached, while the mutation keeps its own", async () => {
        expect.assertions(2);

        const shard = createShard();
        const direct = { origin: null, url: "no-origin/a.png" };

        await expect(shard.handleRpc("composed:sign", {})).resolves.toStrictEqual(direct);
        await expect(shard.handleRpc("composed:fromMutation", {})).resolves.toStrictEqual({
            own: { origin: ORIGIN, url: `${ORIGIN}/a.png` },
            tracked: direct,
            untracked: direct,
        });
    });

    it("refuses a mutation from a query composed by an action", async () => {
        expect.assertions(1);

        await expect(createShard().handleRpc("composed:actionTryMutate", {})).rejects.toThrow("a query may only compose other queries");
    });

    it("refuses a stream over RPC before its handler runs, since its iterator cannot be one result", async () => {
        expect.assertions(2);

        const shard = createShard();

        await expect(shard.handleRpc("composed:feed", {})).rejects.toThrow('"composed:feed" is a stream: open it over the WebSocket, not RPC');
        await expect(shard.handleRpc("composed:feed", {})).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("refuses a mutation composed from a stream, so a stream ctx cannot write", async () => {
        expect.assertions(1);

        await expect(collect("composed:feedWrites")).rejects.toThrow("a stream may only compose other queries");
    });

    it("still opens a stream over its own socket path", async () => {
        expect.assertions(1);

        await expect(collect("composed:feed")).resolves.toStrictEqual(["chunk"]);
    });

    it.each([
        ["composed:fanOut", 1600],
        ["composed:fanOutMutation", 40],
    ])("does not count parallel calls as nesting in %s", async (path, expected) => {
        expect.assertions(1);

        await expect(createShard().handleRpc(path, {})).resolves.toBe(expected);
    });

    it("does not add up the depth of concurrent requests", async () => {
        expect.assertions(1);

        const shard = createShard();
        const results = await Promise.all(Array.from({ length: 40 }, async () => shard.handleRpc("composed:fanOutInner", {})));

        expect(new Set(results)).toStrictEqual(new Set([40]));
    });

    it.each(["composed:cycle", "composed:cycleUntracked", "composed:cycleMutation"])("refuses the cycle in %s", async (path) => {
        expect.assertions(1);

        await expect(createShard().handleRpc(path, {})).rejects.toMatchObject({ code: "RUN_DEPTH_EXCEEDED" });
    });

    it("keeps counting when actions hand over to queries", async () => {
        expect.assertions(2);

        await expect(createShard().handleRpc("composed:actionsThenQueries", {})).rejects.toMatchObject({ code: "RUN_DEPTH_EXCEEDED" });
        // The outermost call and 32 nested ones, whatever their kind.
        expect(entered).toHaveLength(33);
    });

    it("warns about work a nested action left running", async () => {
        expect.assertions(1);

        const shard = createShard();
        const warnings: unknown[] = [];

        Object.defineProperty(shard, "recordUserLog", {
            value: (path: string, level: string, _args: unknown, message: string) => {
                warnings.push([path, level, message.includes("ctx.runMutation was still running")]);
            },
        });

        await shard.handleRpc("composed:awaitsLeaver", {});

        expect(warnings).toStrictEqual([["composed:awaitsLeaver", "warn", true]]);
    });
});
