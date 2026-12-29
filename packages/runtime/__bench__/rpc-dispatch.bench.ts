import { describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import type { ExecutionContextLike } from "../src/create-worker";
import { createLunoraHandler, createWorker, withFrameworkWorker } from "../src/create-worker";
import type { ShardNamespaceLike } from "../src/resolve-shard";

/**
 * `POST /_lunora/rpc` is the hot path for every dispatched query/mutation.
 * The bench measures the worker.fetch chain from envelope parse →
 * resolveForwardContext → forwardToShard against an in-process shard stub
 * that returns instantly. What we're isolating is the orchestration cost
 * (header build, RPC re-emit, shard lookup, response stitch) — not the
 * handler runtime, which is the DO's domain.
 *
 * - **no auth** — bare envelope, no `resolveIdentity`. The dispatch floor.
 * - **+ resolveIdentity (userId only)** — adds the auth claim resolution
 * pass that builds `x-lunora-userid`. One extra await + header set.
 * - **+ resolveIdentity (userId + claims)** — same path but with richer
 * claims that JSON-encode into `x-lunora-identity`.
 * - **with shardKey** — envelope picks a specific shard rather than
 * the default `__root__`. Same path; different shard lookup.
 * - **createLunoraHandler / withFrameworkWorker factory** — the two composers
 * that derive options from `env`. With one `env` per isolate, as on Workers,
 * these should cost what a reused `createWorker` costs, not a worker build.
 */

const fakeContext: ExecutionContextLike = {
    passThroughOnException: () => undefined,
    waitUntil: () => undefined,
};

const makeShard = (): ShardNamespaceLike => {
    const stub = {
        fetch: async (_request: Request): Promise<Response> => Response.json({ result: { ok: true } }, { status: 200 }),
    };

    return {
        get: () => stub,
        getByName: () => stub,
        idFromName: (name) => {
            return { __name: name };
        },
    };
};

const buildRequest = (body: Record<string, unknown>): Request =>
    new Request("https://app.example/_lunora/rpc", {
        body: JSON.stringify(body),
        method: "POST",
    });

const noAuthWorker = createWorker({ shardDO: makeShard() });
const useridWorker = createWorker({
    resolveIdentity: () => {
        return { userId: "user_42" };
    },
    shardDO: makeShard(),
});
const claimsWorker = createWorker({
    resolveIdentity: () => {
        return { email: "u@example.com", roles: ["admin"], userId: "user_42" };
    },
    shardDO: makeShard(),
});

const bareEnvelope = { args: { limit: 5 }, functionPath: "messages:list" };
const shardEnvelope = { args: { limit: 5 }, functionPath: "messages:list", shardKey: "channel-7" };

describe("worker.fetch — RPC dispatch through forwardToShard", () => {
    test("no auth: bare envelope to __root__ ×100", async ({ bench }) => {
        await bench(
            "no auth: bare envelope to __root__ ×100",
            batchedAsync(100, async () => {
                await noAuthWorker.fetch(buildRequest(bareEnvelope), {}, fakeContext);
            }),
        ).run();
    });

    test("+ resolveIdentity (userId only) ×100", async ({ bench }) => {
        await bench(
            "+ resolveIdentity (userId only) ×100",
            batchedAsync(100, async () => {
                await useridWorker.fetch(buildRequest(bareEnvelope), {}, fakeContext);
            }),
        ).run();
    });

    test("+ resolveIdentity (userId + claims → x-lunora-identity) ×100", async ({ bench }) => {
        await bench(
            "+ resolveIdentity (userId + claims → x-lunora-identity) ×100",
            batchedAsync(100, async () => {
                await claimsWorker.fetch(buildRequest(bareEnvelope), {}, fakeContext);
            }),
        ).run();
    });

    test("with shardKey: explicit shard selection ×100", async ({ bench }) => {
        await bench(
            "with shardKey: explicit shard selection ×100",
            batchedAsync(100, async () => {
                await noAuthWorker.fetch(buildRequest(shardEnvelope), {}, fakeContext);
            }),
        ).run();
    });
});

const composedEnv = { SHARD: makeShard() };
const lunoraHandler = createLunoraHandler();
const frameworkWorker = withFrameworkWorker({ fetch: async () => new Response("ssr") }, (env) => {
    return { shardDO: (env as typeof composedEnv).SHARD };
});

describe("composed workers — options derived from env", () => {
    test("createLunoraHandler() ×100", async ({ bench }) => {
        await bench(
            "createLunoraHandler() ×100",
            batchedAsync(100, async () => {
                await lunoraHandler(buildRequest(bareEnvelope), composedEnv, fakeContext);
            }),
        ).run();
    });

    test("withFrameworkWorker(host, (env) => options) ×100", async ({ bench }) => {
        await bench(
            "withFrameworkWorker(host, (env) => options) ×100",
            batchedAsync(100, async () => {
                await frameworkWorker.fetch(buildRequest(bareEnvelope), composedEnv, fakeContext);
            }),
        ).run();
    });
});
