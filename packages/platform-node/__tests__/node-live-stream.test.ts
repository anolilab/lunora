import { ShardDO } from "@lunora/do";
import { createWorker } from "@lunora/runtime";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LIVE_CONNECT_PATH, LIVE_CONTROL_PATH } from "../../../shared/live-stream";
import { createNodeHttpServer } from "../src/node-http-server";
import { createNodeShardNamespace } from "../src/node-shard-namespace";
import type { NodeShard } from "../src/node-shard-registry";
import { createNodeShardRegistry } from "../src/node-shard-registry";
import { createNodeShardState } from "../src/node-shard-state";

/**
 * A node app serving a live topic stream end to end, through the same HTTP
 * context path `defineLiveStream` takes: `ctx.fetchShard` reaches the real
 * `ShardDO` through the node shard registry, `ctx.live.publish` publishes into
 * it, and the SSE response is streamed back over a real HTTP listener.
 *
 * `@lunora/server` is not a dependency of this package, so the app's routes are
 * written against the injected `__lunoraCtx` directly. That is the object
 * `defineLiveStream`'s `connect` and `control` handlers call into.
 */

/** The declaration `defineLiveStream` would hand the shard: `kept` keeps its recent messages, every other topic nothing. */
const feedStream = {
    retention: (topic: string) => (topic === "kept" ? { maxAgeMs: 60_000, maxMessages: 10 } : undefined),
    validatePublish: (_topic: string, payload: unknown): unknown => payload,
};

/** The `ShardDO` subclass codegen would emit; only the dispatch table is stubbed. */
class LiveTestShardDO extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- a dispatch stub has no instance state to reach for
    public handleRpc(functionPath: string): Promise<unknown> {
        return Promise.resolve({ functionPath });
    }

    // eslint-disable-next-line class-methods-use-this -- base-class override hook: the generated subclass returns its declared streams
    protected override liveStreams() {
        return { feed: feedStream };
    }
}

/** The slice of the injected HTTP context these routes use. */
interface LiveHttpContext {
    fetchShard: (shardKey: string | undefined, path: string, init?: { body?: string; method?: string }) => Promise<Response>;
    live: {
        publish: (topic: { __lunoraLive: string; topic: string }, payload: unknown) => Promise<void>;
        revoke: (topic: { __lunoraLive: string; topic: string }, options: { reason?: string; userId: string }) => Promise<number>;
    };
}

/** The secret the worker signs a subscribe with and the shard checks it against. */
const shardEnv = { LUNORA_RELAY_SECRET: "node-live-test-relay-secret" };

const ctx = { passThroughOnException: () => undefined, waitUntil: () => undefined };

const startApp = async () => {
    // One ShardDO per shard, kept for the life of the process: a ShardDO built per
    // request would lose its `liveSubscribers` between connect and publish.
    const shardDos = new WeakMap<NodeShard, LiveTestShardDO>();
    const shardDoFor = (shard: NodeShard): LiveTestShardDO => {
        const existing = shardDos.get(shard);

        if (existing !== undefined) {
            return existing;
        }

        const created = new LiveTestShardDO(createNodeShardState(shard) as never, shardEnv);

        shardDos.set(shard, created);

        return created;
    };

    /** The shard hosts and the paths that have reached them, in order: what a test waits on instead of a clock. */
    const hosts: NodeShard["shard"][] = [];
    const arrivals: string[] = [];
    const registry = createNodeShardRegistry({
        onFetch: (request, shard) => {
            hosts[0] ??= shard.shard;
            arrivals.push(new URL(request.url).pathname);

            return shardDoFor(shard).fetch(request);
        },
    });
    const worker = createWorker({
        httpRouter: {
            fetch: async (request: Request, env: { __lunoraCtx: LiveHttpContext }): Promise<Response> => {
                const lunora = env.__lunoraCtx;
                const { pathname } = new URL(request.url);

                if (pathname === "/live/feed/connect" && request.method === "GET") {
                    return lunora.fetchShard(undefined, LIVE_CONNECT_PATH, { method: "GET" });
                }

                if (pathname === "/live/feed/control" && request.method === "POST") {
                    const body: Record<string, unknown> & { action?: unknown; topic?: unknown } = await request.json();
                    // As `defineLiveStream`'s control route does: the worker's declaration says what a subscribed topic keeps.

                    const retention = body.action === "subscribe" ? (feedStream.retention(String(body.topic)) ?? null) : undefined;

                    return lunora.fetchShard(undefined, LIVE_CONTROL_PATH, { body: JSON.stringify({ ...body, retention, stream: "feed" }), method: "POST" });
                }

                if (pathname === "/news/publish" && request.method === "POST") {
                    const body: { data: unknown; topic: string } = await request.json();

                    await lunora.live.publish({ __lunoraLive: "feed", topic: body.topic }, body.data);

                    return Response.json({ published: true });
                }

                if (pathname === "/news/revoke" && request.method === "POST") {
                    const body: { reason?: string; topic: string; userId: string } = await request.json();

                    return Response.json({
                        revoked: await lunora.live.revoke(
                            { __lunoraLive: "feed", topic: body.topic },
                            { ...(body.reason === undefined ? {} : { reason: body.reason }), userId: body.userId },
                        ),
                    });
                }

                return new Response("not found", { status: 404 });
            },
        },
        // The test names its caller in a header, since the app has no sign-in: a revoke needs a subscriber that has a user id.
        resolveIdentity: (request) => {
            const userId = request.headers.get("x-test-user");

            return userId === null ? null : { userId };
        },
        shardDO: createNodeShardNamespace(registry.directory),
    });

    const server = await createNodeHttpServer({
        fetch: (request) => worker.fetch(request, shardEnv, ctx),
    });

    return { arrivals, close: () => server.close(), host: () => hosts[0], origin: server.origin, registry };
};

describe("live topic streams on the node host", () => {
    let app: Awaited<ReturnType<typeof startApp>> | undefined;

    afterEach(async () => {
        await app?.close();
        app?.registry.close();
        app = undefined;
    });

    it("streams a published frame to the subscriber over SSE", async () => {
        expect.assertions(6);

        app = await startApp();

        const connect = await fetch(`${app.origin}/live/feed/connect`);

        expect(connect.status).toBe(200);
        expect(connect.headers.get("content-type")).toContain("text/event-stream");

        const connectionId = connect.headers.get("x-lunora-live-connection");

        expect(connectionId).toMatch(/^[0-9a-f-]{36}$/u);

        const reader = connect.body!.getReader();
        const decoder = new TextDecoder();
        let received = "";

        const subscribe = await fetch(`${app.origin}/live/feed/control`, {
            body: JSON.stringify({ action: "subscribe", connectionId, subscriptionId: "s1", topic: "news" }),
            headers: { "content-type": "application/json" },
            method: "POST",
        });

        expect(subscribe.status).toBe(200);

        const published = await fetch(`${app.origin}/news/publish`, {
            body: JSON.stringify({ data: { headline: "hi" }, topic: "news" }),
            headers: { "content-type": "application/json" },
            method: "POST",
        });

        expect(published.status).toBe(200);

        while (!received.includes("headline")) {
            // eslint-disable-next-line no-await-in-loop -- each frame is read before the next is awaited
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            received += decoder.decode(value, { stream: true });
        }

        expect(received).toContain('event: live\ndata: {"topic":"news","data":{"headline":"hi"}}');

        await reader.cancel();
    });

    it("replays a retained topic's messages, from this host's SQLite, to a subscriber that joins after they were published", async () => {
        expect.assertions(3);

        app = await startApp();

        // Published while nobody follows the topic: only a retained topic keeps these.
        for (const headline of ["first", "second"]) {
            // eslint-disable-next-line no-await-in-loop -- the order of the two publishes is what the replay must keep
            const published = await fetch(`${app.origin}/news/publish`, {
                body: JSON.stringify({ data: { headline }, topic: "kept" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            });

            expect(published.status).toBe(200);
        }

        const connect = await fetch(`${app.origin}/live/feed/connect`);
        const connectionId = connect.headers.get("x-lunora-live-connection");
        const reader = connect.body!.getReader();
        const decoder = new TextDecoder();
        let received = "";

        await fetch(`${app.origin}/live/feed/control`, {
            body: JSON.stringify({ action: "subscribe", connectionId, subscriptionId: "s1", topic: "kept" }),
            headers: { "content-type": "application/json" },
            method: "POST",
        });

        while (!received.includes("event: synced")) {
            // eslint-disable-next-line no-await-in-loop -- each frame is read before the next is awaited
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            received += decoder.decode(value, { stream: true });
        }

        const headlines = [...received.matchAll(/"headline":"(\w+)"/gu)].map((match) => match[1]);

        expect(headlines).toStrictEqual(["first", "second"]);

        await reader.cancel();
    });

    it("serves a retained publish and subscribe that arrive while another request's transaction is open, once it commits", async () => {
        expect.assertions(5);

        app = await startApp();

        const connect = await fetch(`${app.origin}/live/feed/connect`);
        const connectionId = connect.headers.get("x-lunora-live-connection");
        const reader = connect.body!.getReader();
        const decoder = new TextDecoder();
        // The host exists once the shard has served a request, which the connect was.
        const { host, arrivals } = app;
        let commit!: () => void;
        let opened!: () => void;
        const transactionOpen = new Promise<void>((resolve) => {
            opened = resolve;
        });
        const held = new Promise<void>((resolve) => {
            commit = resolve;
        });
        // Another request's mutation, awaiting I/O inside its transaction: on this host nothing else may touch the shard's SQL meanwhile.
        const mutation = host()!.transaction(async () => {
            opened();
            await held;
        });

        await transactionOpen;

        const reached = arrivals.length;
        const publishing = fetch(`${app.origin}/news/publish`, {
            body: JSON.stringify({ data: { headline: "during" }, topic: "kept" }),
            headers: { "content-type": "application/json" },
            method: "POST",
        });
        const subscribing = fetch(`${app.origin}/live/feed/control`, {
            body: JSON.stringify({ action: "subscribe", connectionId, subscriptionId: "s1", topic: "kept" }),
            headers: { "content-type": "application/json" },
            method: "POST",
        });

        // Both are at the shard, which has either refused them or parked them behind the transaction.
        await vi.waitFor(() => {
            expect(arrivals.slice(reached)).toHaveLength(2);
        });

        commit();
        await mutation;

        await expect(publishing.then(({ status }) => status)).resolves.toBe(200);
        await expect(subscribing.then(({ status }) => status)).resolves.toBe(200);

        let received = "";

        while (!received.includes("event: synced") || !received.includes("during")) {
            // eslint-disable-next-line no-await-in-loop -- each frame is read before the next is awaited
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            received += decoder.decode(value, { stream: true });
        }

        // Replayed or delivered live, never both: one copy of the message.
        expect(received.match(/"headline":"during"/gu)).toHaveLength(1);

        await reader.cancel();
    });

    it("ends a user's subscription on a revoke, tells the stream, and leaves it open for the user's other topics", async () => {
        expect.assertions(4);

        app = await startApp();

        const caller = { "x-test-user": "u1" };
        const connect = await fetch(`${app.origin}/live/feed/connect`, { headers: caller });
        const connectionId = connect.headers.get("x-lunora-live-connection");
        const reader = connect.body!.getReader();
        const decoder = new TextDecoder();
        let received = "";

        const post = async (path: string, body: Record<string, unknown>): Promise<Response> =>
            fetch(`${app!.origin}${path}`, { body: JSON.stringify(body), headers: { ...caller, "content-type": "application/json" }, method: "POST" });

        const readUntil = async (marker: string): Promise<void> => {
            while (!received.includes(marker)) {
                // eslint-disable-next-line no-await-in-loop -- each frame is read before the next is awaited
                const { done, value } = await reader.read();

                if (done) {
                    break;
                }

                received += decoder.decode(value, { stream: true });
            }
        };

        await post("/live/feed/control", { action: "subscribe", connectionId, subscriptionId: "s1", topic: "news" });
        await post("/live/feed/control", { action: "subscribe", connectionId, subscriptionId: "s2", topic: "sport" });

        const revoked = await post("/news/revoke", { reason: "removed", topic: "news", userId: "u1" });

        await expect(revoked.json()).resolves.toStrictEqual({ revoked: 1 });

        await readUntil('event: revoked\ndata: {"reason":"removed","subscriptionIds":["s1"],"topic":"news"}');

        expect(received).toContain('event: revoked\ndata: {"reason":"removed","subscriptionIds":["s1"],"topic":"news"}');

        // The sentinel on `sport` arrives after the publish to `news`, so its frame proves the revoked topic was dispatched and is absent.
        await post("/news/publish", { data: { headline: "late" }, topic: "news" });
        await post("/news/publish", { data: { headline: "kept" }, topic: "sport" });
        await readUntil("kept");

        expect(received).not.toContain("late");
        expect(received).toContain('event: live\ndata: {"topic":"sport","data":{"headline":"kept"}}');

        await reader.cancel();
    });
});
