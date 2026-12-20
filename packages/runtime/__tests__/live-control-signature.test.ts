import { describe, expect, it } from "vitest";

import { LIVE_RETENTION_SIGNATURE_HEADER, verifyLiveRetention } from "../../../shared/live-retention-signature";
import type { ExecutionContextLike, HttpActionContext } from "../src/create-worker";
import { createWorker } from "../src/create-worker";

/** What the Worker's live control forward sends the shard: a subscribe signed over the retention the Worker resolved. */

const SECRET = "worker-and-shard-share-this";

const context: ExecutionContextLike = { passThroughOnException: () => undefined, waitUntil: () => undefined };

interface Forward {
    request: Request;
}

/** A worker whose only route forwards `path` to the shard with `init`, recording what reaches the shard. */
const forwardingWorker = (path: string, init: { body?: string; headers?: Record<string, string>; method: string }) => {
    const forwards: Forward[] = [];
    const worker = createWorker({
        httpRouter: {
            fetch: async (_request: Request, env: { __lunoraCtx: HttpActionContext }) => env.__lunoraCtx.fetchShard(undefined, path, init),
        },
        shardDO: {
            get: () => {
                return {
                    fetch: (request: Request) => {
                        forwards.push({ request });

                        return Promise.resolve(new Response("{}", { status: 200 }));
                    },
                };
            },
            idFromName: (name: string) => name,
        },
    });

    return {
        forwards,
        send: (env: Record<string, unknown>) => worker.fetch(new Request("https://app.example/anything", { method: "POST" }), env, context),
    };
};

const subscribeBody = (overrides: Record<string, unknown> = {}): string =>
    JSON.stringify({
        action: "subscribe",
        connectionId: "c1",
        retention: { maxAgeMs: 60_000, maxMessages: 10 },
        stream: "feed",
        subscriptionId: "sub-1",
        topic: "kept",
        ...overrides,
    });

describe("the worker's live control forward", () => {
    it("signs a subscribe over the retention it carries, with the secret the shard shares", async () => {
        expect.assertions(2);

        const { forwards, send } = forwardingWorker("/_lunora/live/control", { body: subscribeBody(), method: "POST" });

        await send({ LUNORA_RELAY_SECRET: SECRET });

        const signature = forwards[0]?.request.headers.get(LIVE_RETENTION_SIGNATURE_HEADER);

        expect(signature).not.toBeNull();
        await expect(
            verifyLiveRetention(SECRET, signature, {
                connectionId: "c1",
                retention: { maxAgeMs: 60_000, maxMessages: 10 },
                stream: "feed",
                subscriptionId: "sub-1",
                topic: "kept",
            }),
        ).resolves.toBe(true);
    });

    it("signs a topic that keeps nothing, which is a different claim from any retention", async () => {
        expect.assertions(2);

        const { forwards, send } = forwardingWorker("/_lunora/live/control", { body: subscribeBody({ retention: null }), method: "POST" });

        await send({ LUNORA_RELAY_SECRET: SECRET });

        const signature = forwards[0]?.request.headers.get(LIVE_RETENTION_SIGNATURE_HEADER);
        const claim = { connectionId: "c1", stream: "feed", subscriptionId: "sub-1", topic: "kept" };

        await expect(verifyLiveRetention(SECRET, signature, { ...claim, retention: null })).resolves.toBe(true);
        await expect(verifyLiveRetention(SECRET, signature, { ...claim, retention: { maxAgeMs: 1, maxMessages: 1 } })).resolves.toBe(false);
    });

    it("never lets the caller supply the signature", async () => {
        expect.assertions(1);

        const { forwards, send } = forwardingWorker("/_lunora/live/control", {
            body: subscribeBody(),
            headers: { [LIVE_RETENTION_SIGNATURE_HEADER]: "forged" },
            method: "POST",
        });

        // No secret: nothing signs, and the caller's own header is stripped with every other `x-lunora-*` one.
        await send({});

        expect(forwards[0]?.request.headers.get(LIVE_RETENTION_SIGNATURE_HEADER)).toBeNull();
    });

    it.each([
        [
            "an unsubscribe",
            "/_lunora/live/control",
            { body: JSON.stringify({ action: "unsubscribe", connectionId: "c1", stream: "feed", subscriptionId: "sub-1", topic: "kept" }), method: "POST" },
        ],
        ["a publish", "/_lunora/live/publish", { body: subscribeBody(), method: "POST" }],
        ["a connect", "/_lunora/live/connect", { method: "GET" }],
    ])("does not sign %s", async (_name, path, init) => {
        expect.assertions(1);

        const { forwards, send } = forwardingWorker(path, init);

        await send({ LUNORA_RELAY_SECRET: SECRET });

        expect(forwards[0]?.request.headers.get(LIVE_RETENTION_SIGNATURE_HEADER)).toBeNull();
    });
});
