/**
 * A `resolveIdentity` that throws has not said the caller is anonymous: it could not tell. The worker answers that
 * with the retryable `IDENTITY_UNAVAILABLE` (503), on every route that resolves a caller, so a client keeps a queued
 * write instead of settling it as failed. A `LunoraError` with a 4xx status is a verdict and stays as thrown.
 */
import { LunoraError as ServerLunoraError } from "@lunora/errors";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ExecutionContextLike } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import { LunoraError } from "../src/errors";
import type { ShardNamespaceLike } from "../src/resolve-shard";

const fakeContext: ExecutionContextLike = {
    passThroughOnException: () => undefined,
    waitUntil: () => undefined,
};

/** What the resolver's own error says; it must never reach a caller. */
const RESOLVER_SECRET = "D1_ERROR: auth-db-prod unreachable (key kid-7f3a)";

const createShardSpy = (): { namespace: ShardNamespaceLike; seen: Request[] } => {
    const seen: Request[] = [];

    return {
        namespace: {
            get: () => {
                return {
                    fetch: (request: Request) => {
                        seen.push(request);

                        return Promise.resolve(Response.json({ result: { ok: true } }));
                    },
                };
            },
            idFromName: (name) => name,
        },
        seen,
    };
};

const post = (path: string, body: unknown): Request =>
    new Request(`https://app.example${path}`, { body: JSON.stringify(body), headers: { authorization: "Bearer t" }, method: "POST" });

const ENTRY_POINTS: ReadonlyArray<readonly [string, (worker: ReturnType<typeof createWorker>) => Promise<Response>]> = [
    ["an RPC call", (worker) => worker.fetch(post("/_lunora/rpc", { args: {}, functionPath: "messages:send" }), {}, fakeContext)],
    ["a batch RPC call", (worker) => worker.fetch(post("/_lunora/rpc-batch", { calls: [{ args: {}, functionPath: "messages:send" }] }), {}, fakeContext)],
    [
        "a socket upgrade",
        (worker) =>
            worker.fetch(new Request("https://app.example/_lunora/ws", { headers: { Upgrade: "websocket", authorization: "Bearer t" } }), {}, fakeContext),
    ],
    ["a socket re-authentication", (worker) => worker.fetch(post("/_lunora/ws/reauth", { connectionId: "c1" }), {}, fakeContext)],
    ["a claims fingerprint", (worker) => worker.fetch(post("/_lunora/claims", {}), {}, fakeContext)],
    ["serverQuery", (worker) => worker.serverQuery(new Request("https://app.example/page"), {}, { __lunoraRef: "messages:list" }, {})],
    [
        "an httpRouter route",
        (worker) => worker.fetch(new Request("https://app.example/dashboard", { headers: { authorization: "Bearer t" } }), {}, fakeContext),
    ],
];

const workerThrowing = (error: unknown) => {
    const shard = createShardSpy();
    const worker = createWorker({
        allowUnauthenticatedShardAccess: true,
        httpRouter: { fetch: () => new Response("page") },
        resolveIdentity: () => {
            throw error;
        },
        shardDO: shard.namespace,
    });

    return { seen: shard.seen, worker };
};

describe("a resolver that throws", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each(ENTRY_POINTS)("answers %s with IDENTITY_UNAVAILABLE / 503, without the resolver's message, and runs nothing", async (_name, call) => {
        expect.assertions(6);

        const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const { seen, worker } = workerThrowing(new Error(RESOLVER_SECRET));
        const response = await call(worker);
        const text = await response.text();
        const body = JSON.parse(text) as { error: { code: string } };

        expect(response.status).toBe(503);
        expect(body.error.code).toBe("IDENTITY_UNAVAILABLE");
        expect(text).not.toContain("auth-db-prod");
        expect(seen).toHaveLength(0);
        // The server keeps what the caller is not told.
        expect(log).toHaveBeenCalledTimes(1);
        expect(log.mock.calls[0]?.[1]).toMatchObject({ message: RESOLVER_SECRET });
    });

    it("answers a deliberate 5xx LunoraError, such as SERVICE_UNAVAILABLE, with IDENTITY_UNAVAILABLE too", async () => {
        expect.assertions(2);

        vi.spyOn(console, "error").mockImplementation(() => undefined);

        const { worker } = workerThrowing(new ServerLunoraError("SERVICE_UNAVAILABLE", RESOLVER_SECRET, { status: 503 }));
        const [, call] = ENTRY_POINTS[0] ?? [];
        const response = await (call as (typeof ENTRY_POINTS)[number][1])(worker);
        const body: { error: { code: string } } = await response.json();

        expect(response.status).toBe(503);
        expect(body.error.code).toBe("IDENTITY_UNAVAILABLE");
    });

    it.each([
        ["TOKEN_EXPIRED", 401],
        ["UNAUTHORIZED", 401],
        ["FORBIDDEN", 403],
        ["TOO_MANY_REQUESTS", 429],
    ])("keeps a deliberate %s (%i) as the verdict it is", async (code, status) => {
        expect.assertions(4);

        const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
        // The class an app throws is `@lunora/server`'s, not the runtime's own.
        const { seen, worker } = workerThrowing(new ServerLunoraError(code, "verdict", { status }));
        const response = await worker.fetch(post("/_lunora/rpc", { args: {}, functionPath: "messages:send" }), {}, fakeContext);
        const body: { error: { code: string } } = await response.json();

        expect(response.status).toBe(status);
        expect(body.error.code).toBe(code);
        expect(seen).toHaveLength(0);
        expect(log).not.toHaveBeenCalled();
    });

    it("keeps the contract gate's UNAUTHENTICATED refusal", async () => {
        expect.assertions(2);

        const shard = createShardSpy();
        const worker = createWorker({
            identity: {
                onInvalid: "reject",
                validate: () => {
                    return { error: "role is required", ok: false };
                },
            },
            resolveIdentity: () => {
                return { userId: "u1" };
            },
            shardDO: shard.namespace,
        });
        const response = await worker.fetch(post("/_lunora/rpc", { args: {}, functionPath: "messages:send" }), {}, fakeContext);

        expect(response.status).toBe(401);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "UNAUTHENTICATED" } });
    });

    it("still resolves once the resolver recovers", async () => {
        expect.assertions(4);

        vi.spyOn(console, "error").mockImplementation(() => undefined);

        const shard = createShardSpy();
        let calls = 0;
        const worker = createWorker({
            resolveIdentity: () => {
                calls += 1;

                if (calls === 1) {
                    throw new LunoraError(RESOLVER_SECRET, { code: "SERVICE_UNAVAILABLE", status: 503 });
                }

                return { userId: "u1" };
            },
            shardDO: shard.namespace,
        });
        const first = await worker.fetch(post("/_lunora/rpc", { args: {}, functionPath: "messages:send" }), {}, fakeContext);
        const second = await worker.fetch(post("/_lunora/rpc", { args: {}, functionPath: "messages:send" }), {}, fakeContext);

        expect(first.status).toBe(503);
        await expect(first.json()).resolves.toMatchObject({ error: { code: "IDENTITY_UNAVAILABLE" } });
        expect(second.status).toBe(200);
        expect(shard.seen[0]?.headers.get("x-lunora-userid")).toBe("u1");
    });
});
