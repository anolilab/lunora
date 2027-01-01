import { describe, expect, it, vi } from "vitest";

import type { ExecutionContextLike, HttpActionContext } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import type { ShardNamespaceLike } from "../src/resolve-shard";

/**
 * The shard stores a result under `(identity, x-lunora-mutation-id)` alone, so a request that makes several dispatches
 * must not hand its own replay key to any of them: the second would be answered from the first and never run.
 */
const REPLAY_HEADERS = {
    "x-lunora-base-seq": "4",
    "x-lunora-client-id": "device-1",
    "x-lunora-client-order": "3",
    "x-lunora-client-order-base": "1",
    "x-lunora-client-order-incarnation": "i-1",
    "x-lunora-client-seq": "7",
    "x-lunora-client-watermark": "6",
    "x-lunora-mutation-id": "chosen-by-caller",
};

const context: ExecutionContextLike = { passThroughOnException: () => undefined, waitUntil: () => undefined };

const recordingShard = (): { forwarded: Headers[]; namespace: ShardNamespaceLike } => {
    const forwarded: Headers[] = [];

    return {
        forwarded,
        namespace: {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        forwarded.push(request.headers);

                        return Response.json({ result: "ok" });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        },
    };
};

const replayHeadersOn = (headers: Headers): string[] => Object.keys(REPLAY_HEADERS).filter((name) => headers.has(name));

const request = (path: string, init: RequestInit = {}): Request =>
    new Request(`https://app.example${path}`, {
        ...init,
        headers: { ...REPLAY_HEADERS, authorization: "Bearer t", cookie: "s=1", origin: "https://app.example" },
    });

describe("replay headers on a request that composes its own dispatches", () => {
    it("forwards none of them on an httpRouter route's ctx.run* or fetchShard calls, and keeps the credentials", async () => {
        expect.assertions(4);

        const shard = recordingShard();
        const worker = createWorker({
            httpRouter: {
                fetch: async (_request: Request, env: unknown) => {
                    const ctx = (env as { __lunoraCtx: HttpActionContext }).__lunoraCtx;

                    await ctx.runMutation({ __lunoraRef: "orders:create" });
                    await ctx.forShard("root").runMutation({ __lunoraRef: "stock:decrement" });
                    await ctx.fetchShard(undefined, "/rpc");

                    return new Response("ok");
                },
            },
            authorizeShard: () => true,
            shardDO: shard.namespace,
        });

        await worker.fetch(request("/checkout", { method: "POST" }), {}, context);

        expect(shard.forwarded).toHaveLength(3);
        expect(shard.forwarded.map((headers) => replayHeadersOn(headers))).toStrictEqual([[], [], []]);
        expect(shard.forwarded.map((headers) => headers.get("authorization"))).toStrictEqual(["Bearer t", "Bearer t", "Bearer t"]);
        expect(shard.forwarded.map((headers) => headers.get("cookie"))).toStrictEqual(["s=1", "s=1", "s=1"]);
    });

    it("builds a route's shard headers when it first calls a shard, and once", async () => {
        expect.assertions(3);

        const shard = recordingShard();
        const worker = createWorker({
            httpRouter: {
                fetch: async (incoming: Request, env: unknown) => {
                    const ctx = (env as { __lunoraCtx: HttpActionContext }).__lunoraCtx;

                    if (new URL(incoming.url).pathname === "/checkout") {
                        await ctx.runMutation({ __lunoraRef: "orders:create" });
                        await ctx.runMutation({ __lunoraRef: "stock:decrement" });
                    }

                    return new Response("ok");
                },
            },
            shardDO: shard.namespace,
        });
        const bookmarkReads = async (path: string): Promise<number> => {
            const incoming = request(path);
            const get = vi.spyOn(incoming.headers, "get");

            await worker.fetch(incoming, {}, context);

            return get.mock.calls.filter(([name]) => name === "x-d1-bookmark").length;
        };

        await expect(bookmarkReads("/health")).resolves.toBe(0);
        await expect(bookmarkReads("/checkout")).resolves.toBe(1);
        expect(shard.forwarded).toHaveLength(2);
    });

    it("forwards none of them on serverQuery, which an SSR loader calls repeatedly with one page request", async () => {
        expect.assertions(2);

        const shard = recordingShard();
        const worker = createWorker({ shardDO: shard.namespace });
        const page = request("/todos");

        await worker.serverQuery(page, {}, { __lunoraRef: "todos:list" });
        await worker.serverQuery(page, {}, { __lunoraRef: "users:me" });

        expect(shard.forwarded).toHaveLength(2);
        expect(shard.forwarded.map((headers) => replayHeadersOn(headers))).toStrictEqual([[], []]);
    });

    it("still forwards all of them on a client's own RPC, which is one dispatch", async () => {
        expect.assertions(1);

        const shard = recordingShard();
        const worker = createWorker({ shardDO: shard.namespace });

        await worker.fetch(request("/_lunora/rpc", { body: JSON.stringify({ args: {}, functionPath: "orders:create" }), method: "POST" }), {}, context);

        expect(replayHeadersOn(shard.forwarded[0] as Headers)).toStrictEqual(Object.keys(REPLAY_HEADERS));
    });
});
