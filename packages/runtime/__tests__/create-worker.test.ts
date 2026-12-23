import { LunoraError } from "@lunora/errors";
import { decodeWire, encodeWire } from "@lunora/wire";
import { Hono } from "hono";
import { beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";

import type { WorkersCacheLike } from "../../../shared/execution-context";
import { decodeIdentityHeader } from "../../../shared/identity-header";
import type { ExecutionContextLike, FrameworkWorkerOptions, HttpActionContext, HttpRouterLike, Route } from "../src/create-worker";
import { composeWorker, createLunoraHandler, createWorker, withFrameworkWorker } from "../src/create-worker";
import type { ObservabilityEvent } from "../src/observability";
import type { ShardNamespaceLike } from "../src/resolve-shard";

interface ShardSpy {
    /** Records the (shardKey, forwarded request) for each forward. */
    calls: { request: Request; shardKey: string }[];
    namespace: ShardNamespaceLike;
    /** Override the stub response for the next call. */
    response: Response;
}

const createShardSpy = (response = new Response("ok", { status: 200 })): ShardSpy => {
    const calls: { request: Request; shardKey: string }[] = [];

    const spy = { calls, response } as ShardSpy;

    spy.namespace = {
        get: (id) => {
            const shardKey = (id as { __name: string }).__name;

            return {
                fetch: async (request: Request) => {
                    calls.push({ request, shardKey });

                    return spy.response;
                },
            };
        },
        idFromName: (name) => {
            return { __name: name };
        },
    };

    return spy;
};

const fakeContext: ExecutionContextLike = {
    passThroughOnException: () => undefined,
    waitUntil: () => undefined,
};

describe("createWorker", () => {
    let shard: ShardSpy;

    beforeEach(() => {
        shard = createShardSpy();
    });

    it("returns 404 for unknown paths", async () => {
        expect.assertions(1);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/missing"), {}, fakeContext);

        expect(res.status).toBe(404);
    });

    it("answers GET /_lunora/status with an unauthenticated ok probe", async () => {
        expect.assertions(4);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/_lunora/status"), {}, fakeContext);

        expect(res.status).toBe(200);
        expect(res.headers.get("cache-control")).toBe("no-store");
        // Bare ok — no framework name/version, so production deployments don't
        // hand scanners a fingerprint.
        await expect(res.json()).resolves.toStrictEqual({ ok: true });
        // The probe never touches a shard.
        expect(shard.calls).toHaveLength(0);
    });

    it("rejects non-GET/HEAD on /_lunora/status with 405", async () => {
        expect.assertions(2);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/_lunora/status", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(405);
        expect(res.headers.get("allow")).toBe("GET, HEAD");
    });

    it("forwards POST /_lunora/rpc to the default __root__ shard", async () => {
        expect.assertions(4);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: { limit: 5 }, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(200);
        expect(shard.calls).toHaveLength(1);
        expect(shard.calls[0]!.shardKey).toBe("__root__");

        const body = await shard.calls[0]!.request.json();

        expect(body).toEqual({ args: { limit: 5 }, functionPath: "messages:list" });
    });

    const UPSTREAM_TRACEPARENT = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";

    /** Dispatch one RPC carrying an upstream trace context, and return what reached the shard. */
    const forwardWithUpstreamTrace = async (workerOptions: Parameters<typeof createWorker>[0]): Promise<Headers> => {
        const worker = createWorker(workerOptions);

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                headers: { traceparent: UPSTREAM_TRACEPARENT, tracestate: "congo=t61rcWkgMzE" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

        return shard.calls[0]!.request.headers;
    };

    // The inbound header is caller-controlled, and its trace id decides which
    // trace this request's spans and logs land in — so by default we mint our own
    // rather than let a client file entries into someone else's waterfall.
    it("does not adopt an untrusted inbound traceparent", async () => {
        expect.assertions(3);

        const headers = await forwardWithUpstreamTrace({ shardDO: shard.namespace });
        const forwarded = headers.get("traceparent");

        expect(forwarded).toMatch(/^00-[\da-f]{32}-[\da-f]{16}-01$/);
        expect(forwarded).not.toContain("0af7651916cd43dd8448eb211c80319c");
        // An untrusted `tracestate` is not echoed onward either.
        expect(headers.get("tracestate")).toBeNull();
    });

    // The per-request form is the point of the named signals: one worker serves
    // both a public browser request and a trusted internal caller, and only the
    // latter should be able to choose the trace.
    it("applies a named trust signal per request", async () => {
        expect.assertions(2);

        const worker = createWorker({ shardDO: shard.namespace, trustInboundTraceContext: "mtls" });

        const dispatch = async (cf?: unknown): Promise<null | string> => {
            shard.calls.length = 0;

            const request = new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                headers: { traceparent: UPSTREAM_TRACEPARENT },
                method: "POST",
            });

            if (cf !== undefined) {
                Object.defineProperty(request, "cf", { value: cf, writable: false });
            }

            await worker.fetch(request, {}, fakeContext);

            return shard.calls[0]!.request.headers.get("traceparent");
        };

        await expect(dispatch({ tlsClientAuth: { certVerified: "SUCCESS" } })).resolves.toContain("0af7651916cd43dd8448eb211c80319c");
        await expect(dispatch()).resolves.not.toContain("0af7651916cd43dd8448eb211c80319c");
    });

    it("continues the inbound trace when trustInboundTraceContext is set", async () => {
        expect.assertions(3);

        const headers = await forwardWithUpstreamTrace({ shardDO: shard.namespace, trustInboundTraceContext: true });
        const forwarded = headers.get("traceparent");

        expect(forwarded).not.toBe(UPSTREAM_TRACEPARENT);
        // Trace id inherited; span id freshly minted; sampled flag preserved.
        expect(forwarded).toMatch(/^00-0af7651916cd43dd8448eb211c80319c-[\da-f]{16}-01$/);
        expect(headers.get("tracestate")).toBe("congo=t61rcWkgMzE");
    });

    it("uses the envelope shardKey when provided", async () => {
        expect.assertions(1);

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace });

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "channel-42" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(shard.calls[0]!.shardKey).toBe("channel-42");
    });

    it("honors defaultShardKey override", async () => {
        expect.assertions(1);

        const worker = createWorker({ defaultShardKey: "tenant-1", shardDO: shard.namespace });

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "x:y" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(shard.calls[0]!.shardKey).toBe("tenant-1");
    });

    it("refuses agents:agentRun on a non-default shard before forwarding it", async () => {
        expect.assertions(3);

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, defaultShardKey: "tenant-1", shardDO: shard.namespace });
        const agentRun = async (shardKey?: string): Promise<Response> =>
            worker.fetch(
                new Request("https://app.example/_lunora/rpc", {
                    body: JSON.stringify({ args: { agent: "support", input: "hi", threadKey: "t" }, functionPath: "agents:agentRun", shardKey }),
                    method: "POST",
                }),
                {},
                fakeContext,
            );

        // The agent's thread rows live on the default shard; a run-start check anywhere
        // else reads an empty table.
        const refused = await agentRun("org-a");

        await agentRun();
        await agentRun("tenant-1");

        expect(refused.status).toBe(400);
        await expect(refused.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
        expect(shard.calls.map((call) => call.shardKey)).toStrictEqual(["tenant-1", "tenant-1"]);
    });

    it("refuses agents:agentRun sent as a fan-out, even when fan-out is authorized", async () => {
        expect.assertions(3);

        const fanOut = vi.fn<() => never>();
        const worker = createWorker({ authorizeFanOut: () => true, queryCoordinator: { fanOut } as never, shardDO: shard.namespace });

        // A fan-out reaches every shard, so it would run the in-flight check on each
        // shard's empty thread table and start a run per shard.
        const response = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({
                    args: { agent: "support", input: "hi", threadKey: "t" },
                    fanOut: { merge: { kind: "concat" }, table: "messages" },
                    functionPath: "agents:agentRun",
                }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
        expect(fanOut).not.toHaveBeenCalled();
    });

    it("rejects non-POST RPC requests with 405", async () => {
        expect.assertions(2);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/_lunora/rpc"), {}, fakeContext);

        expect(res.status).toBe(405);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "METHOD_NOT_ALLOWED" } });
    });

    it("maps malformed RPC JSON to 400", async () => {
        expect.assertions(2);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/_lunora/rpc", { body: "{not json", method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(400);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
    });

    it("rejects missing functionPath", async () => {
        expect.assertions(1);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ args: {} }), method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(400);
    });

    it("rejects a non-object `args` at the RPC boundary", async () => {
        expect.assertions(3);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ args: "nope", functionPath: "messages:list" }), method: "POST" }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(400);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
        // The malformed envelope is rejected at the edge, never forwarded to a shard.
        expect(shard.calls).toHaveLength(0);
    });

    it("rejects a non-string `shardKey` at the RPC boundary", async () => {
        expect.assertions(3);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: 123 }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(400);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
        // A non-string shardKey must never reach `idFromName` on the namespace.
        expect(shard.calls).toHaveLength(0);
    });

    it("rejects a client shard key carrying the reserved role prefix with a 400", async () => {
        expect.assertions(3);

        // In an app that merges its Durable Objects the scheduler lives at this
        // name in the shard namespace; a client must not be able to address it —
        // even where unauthenticated shard access is allowed.
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "__lunora_do__:scheduler:default" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(400);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
        expect(shard.calls).toHaveLength(0);
    });

    it("rejects a relation fan-out whose args.table differs from the authorized fanOut.table (confused-deputy regression)", async () => {
        expect.assertions(3);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({
                    args: { table: "secrets", where: {} },
                    fanOut: { merge: { kind: "concat" }, table: "posts" },
                    functionPath: "__lunora_relation__:read",
                }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(400);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
        // The mismatched envelope is rejected at the edge — the raw, RLS-blind
        // relation read of `secrets` (authorized only for `posts`) never reaches a shard.
        expect(shard.calls).toHaveLength(0);
    });

    it("forwards /_lunora/ws upgrades to the correct shard", async () => {
        expect.assertions(2);

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace });

        const upgrade = new Request("https://app.example/_lunora/ws?shard=channel-7", {
            headers: { Upgrade: "websocket" },
        });

        await worker.fetch(upgrade, {}, fakeContext);

        expect(shard.calls).toHaveLength(1);
        expect(shard.calls[0]!.shardKey).toBe("channel-7");
    });

    it("forwards a declared defineWebSocket route upgrade to the shard", async () => {
        expect.assertions(3);

        // The route path is read off the generated `LUNORA_FUNCTIONS` registry
        // the worker already carries (its live registration objects), so a
        // declared path upgrades and forwards exactly like `/_lunora/ws`, with
        // the request path preserved for the DO to resolve the route from.
        const worker = createWorker({
            allowUnauthenticatedShardAccess: true,
            functions: { "sockets:chat": { args: {}, kind: "mutation", lifecycle: "socket", socketPath: "/chat", visibility: "internal" } },
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/chat?shard=channel-7", { headers: { Upgrade: "websocket" } }), {}, fakeContext);

        expect(shard.calls).toHaveLength(1);
        expect(shard.calls[0]!.shardKey).toBe("channel-7");
        expect(new URL(shard.calls[0]!.request.url).pathname).toBe("/chat");
    });

    it("upgrades a declared socket path even when a custom HTTP route shares it", async () => {
        expect.assertions(2);

        const handler = vi.fn<() => Response>(() => new Response("handled over HTTP"));
        const worker = createWorker({
            allowUnauthenticatedShardAccess: true,
            functions: { "sockets:chat": { args: {}, kind: "mutation", lifecycle: "socket", socketPath: "/chat", visibility: "internal" } },
            routes: { "GET /chat": handler },
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/chat?shard=channel-7", { headers: { Upgrade: "websocket" } }), {}, fakeContext);

        expect(handler).not.toHaveBeenCalled();
        expect(shard.calls).toHaveLength(1);
    });

    it("lets a POST carrying an Upgrade header reach the same-path HTTP route", async () => {
        expect.assertions(2);

        const handler = vi.fn<() => Response>(() => new Response("posted", { status: 200 }));
        const worker = createWorker({
            allowUnauthenticatedShardAccess: true,
            functions: { "sockets:chat": { args: {}, kind: "mutation", lifecycle: "socket", socketPath: "/chat", visibility: "internal" } },
            routes: { "POST /chat": handler },
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/chat", { headers: { Upgrade: "websocket" }, method: "POST" }), {}, fakeContext);

        expect(handler).toHaveBeenCalledTimes(1);
        expect(shard.calls).toHaveLength(0);
    });

    it("treats a case-variant Upgrade header as the socket upgrade", async () => {
        expect.assertions(2);

        const worker = createWorker({
            allowUnauthenticatedShardAccess: true,
            functions: { "sockets:chat": { args: {}, kind: "mutation", lifecycle: "socket", socketPath: "/chat", visibility: "internal" } },
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/chat?shard=channel-7", { headers: { Upgrade: "WebSocket" } }), {}, fakeContext);

        expect(shard.calls).toHaveLength(1);
        expect(new URL(shard.calls[0]!.request.url).pathname).toBe("/chat");
    });

    it("does not treat an undeclared path as a socket route", async () => {
        expect.assertions(2);

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/chat", { headers: { Upgrade: "websocket" } }), {}, fakeContext);

        expect(res.status).toBe(404);
        expect(shard.calls).toHaveLength(0);
    });

    it("strips client-supplied identity headers from /_lunora/ws upgrades (anonymous spoof)", async () => {
        expect.assertions(3);

        // No resolveIdentity → every caller is anonymous. A forged x-lunora-userid /
        // x-lunora-identity on the upgrade must NOT reach the shard, else an anonymous
        // attacker could spoof a verified identity on the socket.
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace });

        const upgrade = new Request("https://app.example/_lunora/ws?shard=channel-7", {
            headers: { Upgrade: "websocket", "x-lunora-identity": '{"roles":["admin"]}', "x-lunora-userid": "victim" },
        });

        await worker.fetch(upgrade, {}, fakeContext);

        expect(shard.calls).toHaveLength(1);
        expect(shard.calls[0]!.request.headers.get("x-lunora-userid")).toBeNull();
        expect(shard.calls[0]!.request.headers.get("x-lunora-identity")).toBeNull();
    });

    it("overrides client-supplied identity headers on /_lunora/ws with the resolved identity", async () => {
        expect.assertions(2);

        // A forged x-lunora-userid must be replaced by the server-resolved one, never honoured.
        const worker = createWorker({
            allowUnauthenticatedShardAccess: true,
            resolveIdentity: () => {
                return { userId: "user_42" };
            },
            shardDO: shard.namespace,
        });

        const upgrade = new Request("https://app.example/_lunora/ws?shard=channel-7", {
            headers: { Upgrade: "websocket", "x-lunora-userid": "victim" },
        });

        await worker.fetch(upgrade, {}, fakeContext);

        expect(shard.calls[0]!.request.headers.get("x-lunora-userid")).toBe("user_42");
        expect(shard.calls[0]!.request.headers.get("x-lunora-identity")).toBeNull();
    });

    it("refuses a client-supplied shard key carrying a reserved relay/replica infix", async () => {
        expect.assertions(4);

        // `::relay::` / `::replica::` are minted by the runtime alone: a DO reads
        // its own name to learn its role, so forwarding a client-named
        // `<victim>::relay::0` hands traffic to a DO that believes it relays for
        // another shard. Only the replica ROUTING path checked the infixes; the
        // WS relay mint and every RPC forward did not.
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace });

        const upgrade = new Request(`https://app.example/_lunora/ws?shard=${encodeURIComponent("victim::relay::0")}`, {
            headers: { Upgrade: "websocket" },
        });

        const upgradeResponse = await worker.fetch(upgrade, {}, fakeContext);

        expect(upgradeResponse.status).toBe(403);

        const rpc = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "posts:list", shardKey: "victim::replica::weur" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(rpc.status).toBe(403);
        await expect(rpc.json()).resolves.toMatchObject({ error: { code: "FORBIDDEN_SHARD" } });
        expect(shard.calls).toHaveLength(0);
    });

    describe("refused-request log line", () => {
        const secrets = ["s3cret-bearer", "session=abc123", "user_secret_id", "claim-secret-value"];
        const resolved = { claims: { tenant: "claim-secret-value" }, userId: "user_secret_id" };

        const refusedLines = (warn: { mock: { calls: unknown[][] } }): unknown[][] => warn.mock.calls.filter((call) => call[0] === "[lunora:refused]");

        const upgradeRequest = (): Request =>
            new Request("https://app.example/_lunora/ws?shard=tenant-a&token=s3cret-bearer", {
                headers: { Authorization: "Bearer s3cret-bearer", Upgrade: "websocket" },
            });

        const rpcRequest = (body: Record<string, unknown>, headers: Record<string, string> = {}): Request =>
            new Request("https://app.example/_lunora/rpc?token=s3cret-bearer", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list", ...body }),
                headers: { Authorization: "Bearer s3cret-bearer", "content-type": "application/json", ...headers },
                method: "POST",
            });

        /** Run `request` against `worker` and return the response with the `[lunora:refused]` lines it logged. */
        const refused = async (worker: ReturnType<typeof createWorker>, request: Request): Promise<{ lines: unknown[][]; res: Response }> => {
            const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
            const res = await worker.fetch(request, {}, fakeContext);
            const lines = refusedLines(warn);

            warn.mockRestore();

            return { lines, res };
        };

        const expectNoSecrets = (lines: unknown[][]): void => {
            const serialized = JSON.stringify(lines);

            for (const secret of secrets) {
                expect(serialized).not.toContain(secret);
            }
        };

        it("logs WS_NO_IDENTITY for an anonymous caller refused by authorizeShard", async () => {
            expect.hasAssertions();

            const { lines, res } = await refused(createWorker({ authorizeShard: () => false, shardDO: shard.namespace }), upgradeRequest());

            expect(res.status).toBe(403);
            expect(lines).toStrictEqual([["[lunora:refused]", { code: "WS_NO_IDENTITY", hasIdentity: false, shardKey: "tenant-a", transport: "ws" }]]);
            expect(shard.calls).toHaveLength(0);

            expectNoSecrets(lines);
        });

        it("logs FORBIDDEN_SHARD with hasIdentity for a resolved caller on the wrong shard", async () => {
            expect.hasAssertions();

            const worker = createWorker({ authorizeShard: () => false, resolveIdentity: () => resolved, shardDO: shard.namespace });
            const { lines, res } = await refused(worker, upgradeRequest());

            expect(res.status).toBe(403);
            expect(lines).toStrictEqual([["[lunora:refused]", { code: "FORBIDDEN_SHARD", hasIdentity: true, shardKey: "tenant-a", transport: "ws" }]]);
            expect(shard.calls).toHaveLength(0);

            expectNoSecrets(lines);
        });

        it("logs the shard's refusal code for an upgrade it refuses and strips the header from the response", async () => {
            expect.hasAssertions();

            shard.response = new Response("Forbidden", { headers: { "x-lunora-ws-refusal": "WS_ORIGIN_REFUSED" }, status: 403 });

            const worker = createWorker({ allowUnauthenticatedShardAccess: true, resolveIdentity: () => resolved, shardDO: shard.namespace });
            const { lines, res } = await refused(worker, upgradeRequest());

            expect(res.status).toBe(403);
            expect(res.headers.get("x-lunora-ws-refusal")).toBeNull();
            expect(lines).toStrictEqual([["[lunora:refused]", { code: "WS_ORIGIN_REFUSED", hasIdentity: true, shardKey: "tenant-a", transport: "ws" }]]);

            expectNoSecrets(lines);
        });

        it("falls back to WS_UPGRADE_REFUSED when the shard gives no reason", async () => {
            expect.hasAssertions();

            shard.response = new Response("Forbidden", { status: 403 });

            const { lines } = await refused(createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace }), upgradeRequest());

            expect(lines).toStrictEqual([["[lunora:refused]", { code: "WS_UPGRADE_REFUSED", hasIdentity: false, shardKey: "tenant-a", transport: "ws" }]]);

            expectNoSecrets(lines);
        });

        it("logs FORBIDDEN_ORIGIN for a cross-origin cookie upgrade", async () => {
            expect.hasAssertions();

            const request = new Request("https://app.example/_lunora/ws?shard=tenant-a&token=s3cret-bearer", {
                headers: { Cookie: "session=abc123", Origin: "https://evil.example", Upgrade: "websocket" },
            });
            const { lines, res } = await refused(createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace }), request);

            expect(res.status).toBe(403);
            expect(lines).toStrictEqual([["[lunora:refused]", { code: "FORBIDDEN_ORIGIN", shardKey: "tenant-a", transport: "ws" }]]);

            expectNoSecrets(lines);
        });

        it("logs nothing for an accepted upgrade", async () => {
            expect.hasAssertions();

            const { lines } = await refused(createWorker({ authorizeShard: () => true, shardDO: shard.namespace }), upgradeRequest());

            expect(lines).toHaveLength(0);
        });

        it("logs the same line for a Forbidden shard on /_lunora/rpc", async () => {
            expect.hasAssertions();

            const { lines, res } = await refused(createWorker({ authorizeShard: () => false, shardDO: shard.namespace }), rpcRequest({ shardKey: "tenant-a" }));

            expect(res.status).toBe(403);
            expect(lines).toStrictEqual([["[lunora:refused]", { code: "FORBIDDEN_SHARD", hasIdentity: false, shardKey: "tenant-a", transport: "rpc" }]]);

            expectNoSecrets(lines);
        });

        it("logs FORBIDDEN_FANOUT with the table for a refused fan-out", async () => {
            expect.hasAssertions();

            const worker = createWorker({ authorizeFanOut: () => false, queryCoordinator: {} as never, shardDO: shard.namespace });
            const { lines, res } = await refused(worker, rpcRequest({ fanOut: { merge: { kind: "concat" }, table: "messages" } }));

            expect(res.status).toBe(403);
            expect(lines).toStrictEqual([["[lunora:refused]", { code: "FORBIDDEN_FANOUT", hasIdentity: false, table: "messages", transport: "rpc" }]]);

            expectNoSecrets(lines);
        });

        it("logs an admin refusal once, with the path and no query string", async () => {
            expect.hasAssertions();

            const request = new Request("https://app.example/_lunora/admin/cron-jobs/run?token=s3cret-bearer", {
                headers: { Authorization: "Bearer wrong" },
                method: "POST",
            });
            const { lines, res } = await refused(createWorker({ adminToken: "admin-secret", shardDO: shard.namespace }), request);

            expect(res.status).toBe(403);
            expect(lines).toStrictEqual([
                ["[lunora:refused]", { code: "ADMIN_FORBIDDEN", method: "POST", path: "/_lunora/admin/cron-jobs/run", transport: "http" }],
            ]);

            expectNoSecrets(lines);
        });

        it("logs FORBIDDEN_ORIGIN when the CSRF guard rejects a cookie request", async () => {
            expect.hasAssertions();

            const request = rpcRequest({}, { Cookie: "session=abc123", Origin: "https://evil.example" });
            const { lines, res } = await refused(createWorker({ shardDO: shard.namespace }), request);

            expect(res.status).toBe(403);
            expect(lines).toStrictEqual([["[lunora:refused]", { code: "FORBIDDEN_ORIGIN", method: "POST", path: "/_lunora/rpc", transport: "csrf" }]]);

            expectNoSecrets(lines);
        });
    });

    it("rejects /_lunora/ws without upgrade header", async () => {
        expect.assertions(1);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/_lunora/ws?shard=x"), {}, fakeContext);

        expect(res.status).toBe(426);
    });

    it("rejects a cross-origin cookie-bearing WS upgrade (CSWSH guard, H1)", async () => {
        expect.assertions(2);

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace });

        // A browser on evil.com auto-attaches the victim's cookie to the handshake;
        // the cross-origin `Origin` must be rejected before any forwarding.
        const upgrade = new Request("https://app.example/_lunora/ws", {
            headers: { cookie: "session=victim", Origin: "https://evil.com", Upgrade: "websocket" },
        });

        const res = await worker.fetch(upgrade, {}, fakeContext);

        expect(res.status).toBe(403);
        expect(shard.calls).toHaveLength(0);
    });

    it("allows a same-origin cookie-bearing WS upgrade", async () => {
        expect.assertions(1);

        const worker = createWorker({ shardDO: shard.namespace });

        const upgrade = new Request("https://app.example/_lunora/ws", {
            headers: { cookie: "session=me", Origin: "https://app.example", Upgrade: "websocket" },
        });

        await worker.fetch(upgrade, {}, fakeContext);

        expect(shard.calls).toHaveLength(1);
    });

    it("allows a token (no-cookie) cross-origin WS upgrade — CSWSH only rides cookies", async () => {
        expect.assertions(1);

        const worker = createWorker({ shardDO: shard.namespace });

        // No Cookie header → not a forgeable-by-a-browser credential, so the origin
        // guard is exempt (bearer/token/server-to-server clients keep working).
        const upgrade = new Request("https://app.example/_lunora/ws", {
            headers: { Origin: "https://evil.com", Upgrade: "websocket" },
        });

        await worker.fetch(upgrade, {}, fakeContext);

        expect(shard.calls).toHaveLength(1);
    });

    it("default-denies a non-default shard when no authorize callback is configured (M1)", async () => {
        expect.assertions(2);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "tenant-b" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(403);
        expect(shard.calls).toHaveLength(0);
    });

    it("default-denies a fan-out envelope when no authorize callback is configured (M2)", async () => {
        expect.assertions(1);

        const worker = createWorker({
            queryCoordinator: { fanOut: vi.fn<() => never>() } as never,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, fanOut: { merge: { kind: "concat" }, table: "messages" }, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(403);
    });

    it("invokes custom routes before default handlers", async () => {
        expect.assertions(3);

        const route = vi.fn<Route>(async () => new Response("hi", { status: 200 }));
        const worker = createWorker({ routes: { "/auth/callback": route }, shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/auth/callback"), {}, fakeContext);

        expect(route).toHaveBeenCalledTimes(1);
        expect(res.status).toBe(200);
        expect(shard.calls).toHaveLength(0);
    });

    it("with no `routes` key, an unmatched path reaches default dispatch and 404s", async () => {
        expect.assertions(1);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/nope"), {}, fakeContext);

        expect(res.status).toBe(404);
    });

    it("prefers getByName when the namespace exposes it", async () => {
        expect.assertions(3);

        const stub = { fetch: vi.fn<(request: Request) => Promise<Response>>(async () => new Response("via-getByName")) };
        const namespace: ShardNamespaceLike = {
            get: vi.fn<NonNullable<ShardNamespaceLike["get"]>>(),
            getByName: vi.fn<NonNullable<ShardNamespaceLike["getByName"]>>(() => stub),
            idFromName: vi.fn<NonNullable<ShardNamespaceLike["idFromName"]>>(),
        };

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: namespace });

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ functionPath: "x:y", shardKey: "a" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        // Second argument is the placement bag, absent here since no
        // `shardRegion` policy is configured.
        expect(namespace.getByName).toHaveBeenCalledWith("a", undefined);
        expect(namespace.idFromName).not.toHaveBeenCalled();
        // Confirms the stub returned by getByName received the forwarded RPC,
        // i.e. dispatch went through getByName rather than the idFromName + get fallback.
        expect(stub.fetch).toHaveBeenCalledWith(expect.any(Request));
    });

    describe("replica reads", () => {
        /** A namespace that records every resolved name + placement and answers with a per-name scripted stub. */
        const createReplicaNamespace = (
            respond: (name: string, request: Request) => Response,
        ): { calls: { name: string; options: unknown }[]; namespace: ShardNamespaceLike } => {
            const calls: { name: string; options: unknown }[] = [];

            return {
                calls,
                namespace: {
                    get: () => {
                        return { fetch: async () => new Response("unused") };
                    },
                    getByName: (name: string, options?: unknown) => {
                        calls.push({ name, options });

                        return {
                            fetch: async (request: Request) => respond(name, request),
                        };
                    },
                    idFromName: (name: string) => name,
                },
            };
        };

        /** An RPC request carrying edge geography, so the runtime can pick a region for it. */
        const geoRpc = (functionPath: string, headers: Record<string, string> = {}): Request =>
            Object.assign(
                new Request("https://app.example/_lunora/rpc", {
                    body: JSON.stringify({ functionPath, shardKey: "tenant-7" }),
                    headers,
                    method: "POST",
                }),
                { cf: { continent: "EU", longitude: "2.35" } },
            );

        const functions = { "posts:list": { kind: "query" as const }, "posts:add": { kind: "mutation" as const } };

        it("routes a query to a replica in the caller's region, and places it there", async () => {
            expect.assertions(5);

            let marker: null | string = null;
            let binding: null | string = null;
            const { calls, namespace } = createReplicaNamespace((_name, request) => {
                marker = request.headers.get("x-lunora-replica-read");
                binding = request.headers.get("x-lunora-shard-binding");

                return Response.json({ result: [] });
            });
            const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions, replicaReads: true, shardDO: namespace });

            const response = await worker.fetch(geoRpc("posts:list"), { SHARD: namespace }, fakeContext);

            expect(response.status).toBe(200);
            expect(calls[0]?.name).toBe("tenant-7::replica::weur");
            // The hint is what puts the replica near the reader; without it the
            // copy would be created wherever this request happened to run.
            expect(calls[0]?.options).toStrictEqual({ locationHint: "weur" });
            // The marker is the single thing the DO gate keys on: drop it and
            // every replica read 421s back to the owner — correct results, and a
            // feature that is silently dead with every test still green.
            expect(marker).toBe("1");
            // Without the binding the replica cannot address the owner it follows.
            expect(binding).toBe("SHARD");
        });

        it("sends writes to the owner even when replica reads are on", async () => {
            expect.assertions(1);

            const { calls, namespace } = createReplicaNamespace(() => Response.json({ result: null }));
            const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions, replicaReads: true, shardDO: namespace });

            await worker.fetch(geoRpc("posts:add"), {}, fakeContext);

            expect(calls.map((call) => call.name)).toStrictEqual(["tenant-7"]);
        });

        it("retries against the owner once when the replica cannot serve the read", async () => {
            expect.assertions(2);

            const { calls, namespace } = createReplicaNamespace((name) =>
                name.includes("::replica::")
                    ? Response.json(
                          { error: { code: "REPLICA_NOT_READY", message: "stale" } },
                          { headers: { "x-lunora-replica-fallback": "stale" }, status: 421 },
                      )
                    : Response.json({ result: ["from-owner"] }),
            );
            const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions, replicaReads: true, shardDO: namespace });

            const response = await worker.fetch(geoRpc("posts:list"), {}, fakeContext);

            expect(calls.map((call) => call.name)).toStrictEqual(["tenant-7::replica::weur", "tenant-7"]);
            await expect(response.json()).resolves.toStrictEqual({ result: ["from-owner"] });
        });

        it("forwards the caller's read-your-writes bookmark to the replica", async () => {
            expect.assertions(2);

            let seen: string | null = null;
            const { namespace } = createReplicaNamespace((_name, request) => {
                seen = request.headers.get("x-lunora-min-seq");

                return Response.json({ result: [] });
            });
            const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions, replicaReads: true, shardDO: namespace });

            await worker.fetch(geoRpc("posts:list", { "x-lunora-min-seq": "42" }), {}, fakeContext);

            expect(seen).toBe("42");

            // A non-numeric bookmark is dropped rather than forwarded: the header
            // reaches the replica's integer parse, and garbage there would read as
            // "no requirement" — the one reading that silently weakens the
            // guarantee the caller asked for.
            await worker.fetch(geoRpc("posts:list", { "x-lunora-min-seq": "not-a-number" }), {}, fakeContext);

            expect(seen).toBeNull();
        });

        it("keeps reads on the owner when the request has no geography", async () => {
            expect.assertions(1);

            const { calls, namespace } = createReplicaNamespace(() => Response.json({ result: [] }));
            const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions, replicaReads: true, shardDO: namespace });

            await worker.fetch(
                new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ functionPath: "posts:list", shardKey: "tenant-7" }), method: "POST" }),
                {},
                fakeContext,
            );

            expect(calls.map((call) => call.name)).toStrictEqual(["tenant-7"]);
        });

        it("never re-targets a shard key that already carries a reserved role infix", async () => {
            expect.assertions(2);

            const { calls, namespace } = createReplicaNamespace(() => Response.json({ result: [] }));
            const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions, replicaReads: true, shardDO: namespace });

            const response = await worker.fetch(
                Object.assign(
                    new Request("https://app.example/_lunora/rpc", {
                        body: JSON.stringify({ functionPath: "posts:list", shardKey: "tenant-7::replica::weur" }),
                        method: "POST",
                    }),
                    { cf: { continent: "EU", longitude: "2.35" } },
                ),
                {},
                fakeContext,
            );

            // `replicaTargetFor` refuses to mint a replica of a replica (which
            // would follow a DO nobody feeds) and still does so for the
            // server-initiated dispatch that never crosses the shard gate. A
            // CLIENT-supplied key never gets that far any more: the reserved
            // infix is refused outright, so the owner is not addressed either.
            expect(response.status).toBe(403);
            expect(calls).toHaveLength(0);
        });

        it("names the shard it resolved, so the client can key one cursor for it", async () => {
            expect.assertions(2);

            const { namespace } = createReplicaNamespace(() => Response.json({ commitCursor: 4, result: null }));
            const worker = createWorker({ allowUnauthenticatedShardAccess: true, defaultShardKey: "__root__", functions, shardDO: namespace });

            const response = await worker.fetch(
                new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ functionPath: "posts:add" }), method: "POST" }),
                {},
                fakeContext,
            );

            // The caller named no shard; the worker resolved its configured
            // default, and only the worker knows those are the same shard.
            expect(response.headers.get("x-lunora-shard-key")).toBe("__root__");
            // The shard's own response headers survive the stamp.
            await expect(response.json()).resolves.toStrictEqual({ commitCursor: 4, result: null });
        });

        it("percent-encodes the shard names it stamps, so a call to a shard with any name still answers", async () => {
            expect.assertions(3);

            const { namespace } = createReplicaNamespace(() => Response.json({ commitCursor: 4, result: null }));
            const worker = createWorker({ allowUnauthenticatedShardAccess: true, defaultShardKey: "東京", functions, shardDO: namespace });

            const response = await worker.fetch(
                new Request("https://app.example/_lunora/rpc", {
                    body: JSON.stringify({ functionPath: "posts:add", shardKey: "大阪" }),
                    method: "POST",
                }),
                {},
                fakeContext,
            );

            expect(response.headers.get("x-lunora-default-shard")).toBe(encodeURIComponent("東京"));
            expect(response.headers.get("x-lunora-shard-key")).toBe(encodeURIComponent("大阪"));
            await expect(response.json()).resolves.toStrictEqual({ commitCursor: 4, result: null });
        });

        it("does not send a region hint when the deployment is pinned to a jurisdiction", async () => {
            expect.assertions(2);

            const placements: unknown[] = [];
            const pinned: ShardNamespaceLike = {
                get: (_id, options) => {
                    placements.push(options);

                    return { fetch: async () => Response.json({ result: [] }) };
                },
                idFromName: (name: string) => name,
            };
            const namespace: ShardNamespaceLike = {
                get: () => {
                    return { fetch: async () => new Response("unused") };
                },
                idFromName: (name: string) => name,
                jurisdiction: () => pinned,
            };

            const worker = createWorker({
                allowUnauthenticatedShardAccess: true,
                functions,
                jurisdiction: "eu",
                shardDO: namespace,
                shardRegion: () => "weur",
            });

            await worker.fetch(geoRpc("posts:list"), {}, fakeContext);

            // Residency is a hard constraint and the region only a hint, and the
            // pairing cannot be exercised on any runtime available to us
            // (workerd does not implement jurisdictions at all). The hint is
            // dropped rather than shipped untested.
            expect(placements).toHaveLength(1);
            expect(placements[0]).toBeUndefined();
        });

        it("stays on the owner when replica reads are off", async () => {
            expect.assertions(1);

            const { calls, namespace } = createReplicaNamespace(() => Response.json({ result: [] }));
            const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions, shardDO: namespace });

            await worker.fetch(geoRpc("posts:list"), {}, fakeContext);

            expect(calls.map((call) => call.name)).toStrictEqual(["tenant-7"]);
        });
    });

    it("applies the `shardRegion` placement policy to the forward path", async () => {
        expect.assertions(2);

        const stub = { fetch: vi.fn<(request: Request) => Promise<Response>>(async () => new Response("ok")) };
        const namespace: ShardNamespaceLike = {
            get: vi.fn<NonNullable<ShardNamespaceLike["get"]>>(),
            getByName: vi.fn<NonNullable<ShardNamespaceLike["getByName"]>>(() => stub),
            idFromName: vi.fn<NonNullable<ShardNamespaceLike["idFromName"]>>(),
        };

        const worker = createWorker({
            allowUnauthenticatedShardAccess: true,
            shardDO: namespace,
            shardRegion: (shardKey) => (shardKey === "tenant-eu" ? "weur" : undefined),
        });

        const call = async (shardKey: string): Promise<void> => {
            await worker.fetch(
                new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ functionPath: "x:y", shardKey }), method: "POST" }),
                {},
                fakeContext,
            );
        };

        await call("tenant-eu");
        await call("tenant-unknown");

        expect(namespace.getByName).toHaveBeenNthCalledWith(1, "tenant-eu", { locationHint: "weur" });
        // A key the policy has no opinion about keeps the platform default
        // (create near the first request) rather than being pinned anywhere.
        expect(namespace.getByName).toHaveBeenNthCalledWith(2, "tenant-unknown", undefined);
    });

    it("forwards resolveIdentity userId on the x-lunora-userid header", async () => {
        expect.assertions(2);

        const worker = createWorker({
            resolveIdentity: () => {
                return { userId: "user_42" };
            },
            shardDO: shard.namespace,
        });

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(shard.calls[0]!.request.headers.get("x-lunora-userid")).toBe("user_42");
        expect(shard.calls[0]!.request.headers.get("x-lunora-identity")).toBeNull();
    });

    it("omits identity headers when resolveIdentity returns null", async () => {
        expect.assertions(2);

        const worker = createWorker({
            resolveIdentity: () => null,
            shardDO: shard.namespace,
        });

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(shard.calls[0]!.request.headers.get("x-lunora-userid")).toBeNull();
        expect(shard.calls[0]!.request.headers.get("x-lunora-identity")).toBeNull();
    });

    it("serialises extra identity claims as JSON on x-lunora-identity", async () => {
        expect.assertions(3);

        const worker = createWorker({
            resolveIdentity: () => {
                return { email: "u@example.com", roles: ["admin"], userId: "user_42" };
            },
            shardDO: shard.namespace,
        });

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(shard.calls[0]!.request.headers.get("x-lunora-userid")).toBe("user_42");

        const identityHeader = shard.calls[0]!.request.headers.get("x-lunora-identity");

        expect(identityHeader).not.toBeNull();
        expect(decodeIdentityHeader(identityHeader)).toEqual({ email: "u@example.com", roles: ["admin"] });
    });

    it("does not invoke resolveIdentity when fanOut request would 400 (no coordinator)", async () => {
        expect.assertions(2);

        const resolveIdentity = vi.fn<() => { userId: string }>(() => {
            return { userId: "user_42" };
        });
        const worker = createWorker({
            resolveIdentity,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, fanOut: { kind: "all" }, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(400);
        expect(resolveIdentity).not.toHaveBeenCalled();
    });

    it("propagates resolved identity headers through the fan-out coordinator", async () => {
        expect.assertions(3);

        const fanOut = vi.fn<(namespace: unknown, args: { headers: Record<string, string> }) => Promise<unknown>>(async (_namespace, args) => {
            return {
                received: args.headers,
            };
        });

        const worker = createWorker({
            allowUnauthenticatedShardAccess: true,
            functions: { "messages:list": { kind: "query" } } as never,
            queryCoordinator: {
                fanOut: fanOut as never,
                orchestrateExport: vi.fn<() => never>(),
                orchestrateApplyCdc: vi.fn<() => never>(),
                orchestrateCdcSync: vi.fn<() => never>(),
                orchestrateImport: vi.fn<() => never>(),
                orchestrateImportSession: vi.fn<() => never>(),
                orchestrateMigration: fanOut as never,
                orchestrateRank: vi.fn<() => never>(),
                orchestrateRankPage: vi.fn<() => never>(),
                orchestrateShardTraffic: vi.fn<() => never>(),
                registry: {} as never,
                shardKeysForTables: vi.fn<() => never>(),
            },
            resolveIdentity: () => {
                return { email: "u@example.com", userId: "user_42" };
            },
            shardDO: shard.namespace,
        });

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, fanOut: { merge: { kind: "concat" }, table: "messages" }, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(fanOut).toHaveBeenCalledTimes(1);

        const { headers } = fanOut.mock.calls[0]![1];

        expect(headers["x-lunora-userid"]).toBe("user_42");
        expect(decodeIdentityHeader(headers["x-lunora-identity"])).toEqual({ email: "u@example.com" });
    });

    it("denies fan-out by default when authorizeShard is set without authorizeFanOut", async () => {
        expect.assertions(4);

        const fanOut = vi.fn<() => never>();
        const worker = createWorker({
            authorizeShard: () => true,
            queryCoordinator: {
                fanOut,
                orchestrateExport: vi.fn<() => never>(),
                orchestrateApplyCdc: vi.fn<() => never>(),
                orchestrateCdcSync: vi.fn<() => never>(),
                orchestrateImport: vi.fn<() => never>(),
                orchestrateImportSession: vi.fn<() => never>(),
                orchestrateMigration: vi.fn<() => never>(),
                orchestrateRank: vi.fn<() => never>(),
                orchestrateRankPage: vi.fn<() => never>(),
                orchestrateShardTraffic: vi.fn<() => never>(),
                registry: {} as never,
                shardKeysForTables: vi.fn<() => never>(),
            },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, fanOut: { merge: { kind: "concat" }, table: "messages" }, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(403);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "FORBIDDEN_FANOUT" } });
        expect(fanOut).not.toHaveBeenCalled();
        // No per-shard dispatch either: the default-deny fires before any forward.
        expect(shard.calls).toHaveLength(0);
    });

    it("invokes authorizeFanOut with identity, table, functionPath, and no caller", async () => {
        expect.assertions(3);

        const fanOut = vi.fn<() => Promise<unknown>>(async () => {
            return { data: [], errors: [], failed: 0, ok: 0 };
        });
        const authorizeFanOut = vi.fn<() => boolean>(() => true);
        const worker = createWorker({
            authorizeFanOut,
            functions: { "messages:list": { kind: "query" } } as never,
            queryCoordinator: {
                fanOut: fanOut as never,
                orchestrateExport: vi.fn<() => never>(),
                orchestrateApplyCdc: vi.fn<() => never>(),
                orchestrateCdcSync: vi.fn<() => never>(),
                orchestrateImport: vi.fn<() => never>(),
                orchestrateImportSession: vi.fn<() => never>(),
                orchestrateMigration: vi.fn<() => never>(),
                orchestrateRank: vi.fn<() => never>(),
                orchestrateRankPage: vi.fn<() => never>(),
                orchestrateShardTraffic: vi.fn<() => never>(),
                registry: {} as never,
                shardKeysForTables: vi.fn<() => never>(),
            },
            resolveIdentity: () => {
                return { userId: "user_42" };
            },
            shardDO: shard.namespace,
        });

        await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, fanOut: { merge: { kind: "concat" }, table: "messages" }, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(authorizeFanOut).toHaveBeenCalledTimes(1);
        // The fourth argument is the verified service caller: absent here, since no token came with the request.
        expect(authorizeFanOut).toHaveBeenCalledWith({ userId: "user_42" }, "messages", "messages:list", undefined);
        expect(fanOut).toHaveBeenCalledTimes(1);
    });

    it("rejects fan-out when authorizeFanOut returns false", async () => {
        expect.assertions(4);

        const fanOut = vi.fn<() => never>();
        const worker = createWorker({
            authorizeFanOut: () => false,
            queryCoordinator: {
                fanOut,
                orchestrateExport: vi.fn<() => never>(),
                orchestrateApplyCdc: vi.fn<() => never>(),
                orchestrateCdcSync: vi.fn<() => never>(),
                orchestrateImport: vi.fn<() => never>(),
                orchestrateImportSession: vi.fn<() => never>(),
                orchestrateMigration: vi.fn<() => never>(),
                orchestrateRank: vi.fn<() => never>(),
                orchestrateRankPage: vi.fn<() => never>(),
                orchestrateShardTraffic: vi.fn<() => never>(),
                registry: {} as never,
                shardKeysForTables: vi.fn<() => never>(),
            },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, fanOut: { merge: { kind: "concat" }, table: "messages" }, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(403);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "FORBIDDEN_FANOUT" } });
        expect(fanOut).not.toHaveBeenCalled();
        // No per-shard dispatch either: the deny fires before any forward.
        expect(shard.calls).toHaveLength(0);
    });

    it("denies a single-shard RPC with 403 FORBIDDEN_SHARD when authorizeShard returns false", async () => {
        expect.assertions(3);

        const authorizeShard = vi.fn<() => boolean>(() => false);
        const worker = createWorker({
            authorizeShard,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "channel-42" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(403);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "FORBIDDEN_SHARD" } });
        // The gate must short-circuit before any shard dispatch happens.
        expect(shard.calls).toHaveLength(0);
    });

    it("reads authorizeShard off the options per request, with the options as its receiver", async () => {
        expect.assertions(2);

        const options = {
            allowed: new Set(["channel-42"]),
            authorizeShard(this: { allowed: Set<string> }, caller: { shardKey: string }): boolean {
                return this.allowed.has(caller.shardKey);
            },
            shardDO: shard.namespace,
        };
        const worker = createWorker(options);
        const call = async (): Promise<Response> =>
            worker.fetch(
                new Request("https://app.example/_lunora/rpc", {
                    body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "channel-42" }),
                    method: "POST",
                }),
                {},
                fakeContext,
            );

        await call();

        expect(shard.calls).toHaveLength(1);

        // A revoked policy takes effect on the next request.
        options.authorizeShard = () => false;

        const revoked = await call();

        expect(revoked.status).toBe(403);
    });

    it("denies a single-shard RPC when authorizeShard returns a truthy non-boolean", async () => {
        expect.assertions(2);

        // The gate is app code and untyped JS reaches it. The canonical slip is
        // returning the verifier's result object instead of its boolean field —
        // `{ valid: false }` is a DENIAL that reads TRUTHY. Only an exact `true`
        // may open a shard.
        const worker = createWorker({
            authorizeShard: () => ({ valid: false }) as unknown as boolean,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list", shardKey: "channel-42" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(403);
        expect(shard.calls).toHaveLength(0);
    });

    it("exempts a reserved `__lunora_admin__:*` RPC from authorizeShard (the DO's admin-bearer gate authorizes it)", async () => {
        expect.assertions(4);

        // Even with a fail-closed `authorizeShard`, a token-gated admin RPC must
        // reach the shard DO (the real admin authority) instead of being 403'd by
        // the per-tenant gate — an admin request carries an admin bearer, not an
        // end-user identity, so `authorizeShard(null, …)` would default-deny it.
        // Regression: this broke E2E mail-capture once the playground configured
        // `authorizeShard`.
        const authorizeShard = vi.fn<() => boolean>(() => false);
        const worker = createWorker({
            authorizeShard,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                // A real admin bearer rides the `authorization` header; this
                // worker-level test only proves the tenant gate is skipped, so the
                // mock shard (standing in for the DO's `isAdminAuthorized`) accepts
                // it unconditionally.
                body: JSON.stringify({ args: { limit: 50 }, functionPath: "__lunora_admin__:getCapturedMail" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(200);
        // The per-tenant gate must NOT be consulted for a reserved admin op…
        expect(authorizeShard).not.toHaveBeenCalled();
        // …and the request must be forwarded to the (default __root__) shard,
        // whose `isAdminAuthorized` bearer check is the real gate.
        expect(shard.calls).toHaveLength(1);
        expect(shard.calls[0]!.shardKey).toBe("__root__");
    });

    it.each([
        ["unknown merge kind", { merge: { kind: "bogus" }, table: "messages" }],
        ["negative topK.k", { merge: { by: "score", k: -1, kind: "topK" }, table: "messages" }],
        ["missing topK.k", { merge: { by: "score", kind: "topK" }, table: "messages" }],
        ["non-integer topK.k", { merge: { by: "score", k: 1.5, kind: "topK" }, table: "messages" }],
        ["missing topK.by", { merge: { k: 5, kind: "topK" }, table: "messages" }],
        ["missing table", { merge: { kind: "concat" } }],
        ["missing merge", { table: "messages" }],
    ])("rejects malformed fan-out merge shape (%s) with 400 before the coordinator", async (_label, fanOutSpec) => {
        expect.assertions(2);

        const fanOut = vi.fn<() => never>();
        const worker = createWorker({
            authorizeFanOut: () => true,
            queryCoordinator: {
                fanOut,
                orchestrateApplyCdc: vi.fn<() => never>(),
                orchestrateCdcSync: vi.fn<() => never>(),
                orchestrateExport: vi.fn<() => never>(),
                orchestrateImport: vi.fn<() => never>(),
                orchestrateImportSession: vi.fn<() => never>(),
                orchestrateMigration: vi.fn<() => never>(),
                orchestrateRank: vi.fn<() => never>(),
                orchestrateRankPage: vi.fn<() => never>(),
                orchestrateShardTraffic: vi.fn<() => never>(),
                registry: {} as never,
                shardKeysForTables: vi.fn<() => never>(),
            },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, fanOut: fanOutSpec, functionPath: "messages:list" }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(400);
        expect(fanOut).not.toHaveBeenCalled();
    });
});

describe("createWorker — RPC batch forward failure (Plan 118 toErrorBody migration)", () => {
    // Plan 118: the batch fan-out's per-sub-batch `forwardToShard` catch now
    // routes the caught error through `toErrorBody` instead of embedding its raw
    // `.message` directly into every entry's slot error. Pin both branches: an
    // unrecognized throw (e.g. a network failure reaching the shard) is redacted,
    // while a recognized `LunoraError` still surfaces its real code/message. The
    // slot status stays the protocol-level 502 regardless (independent of the
    // underlying error), per the existing "shard unreachable" contract.
    const unreachableNamespace = (thrown: Error): ShardNamespaceLike => {
        return {
            get: () => {
                return {
                    fetch: (): Promise<Response> => Promise.reject(thrown),
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
    };

    it("redacts an unrecognized shard-forward failure instead of leaking its raw message", async () => {
        expect.assertions(3);

        const worker = createWorker({ shardDO: unreachableNamespace(new Error("connect ECONNREFUSED 10.0.0.1:443")) });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc-batch", {
                body: JSON.stringify({ calls: [{ functionPath: "messages:list", id: 0 }] }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(200);

        const body = await res.json<{ results: { body: { error: { code: string; message: string } }; status: number }[] }>();

        expect(body.results).toHaveLength(1);
        expect(body.results[0]).toStrictEqual({
            body: { error: { code: "SHARD_UNAVAILABLE", docsUrl: "https://lunora.sh/docs/errors#shard_unavailable", message: "shard unavailable" } },
            id: 0,
            status: 502,
        });
    });

    it("still surfaces a recognized LunoraError's real code + message on a shard-forward failure", async () => {
        expect.assertions(2);

        const structured = new LunoraError("CONFLICT", "cross-shard join guard tripped", { status: 409 });
        const worker = createWorker({ shardDO: unreachableNamespace(structured) });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc-batch", {
                body: JSON.stringify({ calls: [{ functionPath: "messages:list", id: 0 }] }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        const body = await res.json<{ results: { body: { error: { code: string; docsUrl?: string; message: string } }; status: number }[] }>();

        expect(body.results).toHaveLength(1);
        expect(body.results[0]).toMatchObject({
            body: { error: { code: "CONFLICT", docsUrl: "https://lunora.sh/docs/errors#conflict", message: "cross-shard join guard tripped" } },
            status: 502,
        });
    });

    it("links the reference from the slot of a shard that answered with non-JSON", async () => {
        expect.assertions(1);

        const worker = createWorker({
            shardDO: {
                get: () => {
                    return { fetch: async (): Promise<Response> => new Response("<html>bad gateway</html>", { status: 502 }) };
                },
                idFromName: (name) => {
                    return { __name: name };
                },
            },
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc-batch", {
                body: JSON.stringify({ calls: [{ functionPath: "messages:list", id: 0 }] }),
                method: "POST",
            }),
            {},
            fakeContext,
        );
        const body = await res.json<{ results: { body: { error: { code: string; docsUrl?: string } } }[] }>();

        expect(body.results[0]?.body.error).toMatchObject({ code: "SHARD_UNAVAILABLE", docsUrl: "https://lunora.sh/docs/errors#shard_unavailable" });
    });
});

describe("createWorker — RPC batch cross-shard bookmark", () => {
    // A namespace whose per-shard `/rpc-batch` reply echoes the demux-shaped
    // `{ results }` and attaches an `x-d1-bookmark` only for the shard keys in
    // `bookmarks`. Lets a test span shards where only some produce a bookmark.
    const bookmarkingNamespace = (bookmarks: Record<string, string>): ShardNamespaceLike => {
        return {
            get: (id) => {
                const shardKey = (id as { __name: string }).__name;

                return {
                    fetch: async (request: Request): Promise<Response> => {
                        // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- request.json() is Promise<unknown> under the build tsconfig; the assertion is required there
                        const { calls } = (await request.json()) as { calls: { id: string }[] };
                        const results = calls.map((call) => {
                            return { body: { shardKey }, id: call.id, status: 200 };
                        });
                        const headers: Record<string, string> = { "content-type": "application/json" };
                        const bookmark = bookmarks[shardKey];

                        if (bookmark !== undefined) {
                            headers["x-d1-bookmark"] = bookmark;
                        }

                        return Response.json({ results }, { headers, status: 200 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
    };

    const batchRequest = (calls: unknown[]): Request =>
        new Request("https://app.example/_lunora/rpc-batch", { body: JSON.stringify({ calls }), method: "POST" });

    it("echoes the bookmark when exactly one shard in the batch produced one", async () => {
        expect.assertions(1);

        // Shard "a" (the mutation) emits a bookmark; shard "b" (a read) does not.
        // The single producer's bookmark is safe to pin the client's next read to.
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: bookmarkingNamespace({ a: "bm-a" }) });

        const res = await worker.fetch(
            batchRequest([
                { functionPath: "messages:send", id: 0, shardKey: "a" },
                { functionPath: "messages:list", id: 1, shardKey: "b" },
            ]),
            {},
            fakeContext,
        );

        expect(res.headers.get("x-d1-bookmark")).toBe("bm-a");
    });

    it("omits the bookmark when the batch spans shards that each produced one (not comparable across sources)", async () => {
        expect.assertions(1);

        // Two distinct shards each return a bookmark; their D1 bookmarks are from
        // different sources and aren't comparable, so pinning the client to an
        // arbitrary one would silently break read-your-writes — omit instead.
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: bookmarkingNamespace({ a: "bm-a", b: "bm-b" }) });

        const res = await worker.fetch(
            batchRequest([
                { functionPath: "messages:send", id: 0, shardKey: "a" },
                { functionPath: "messages:send", id: 1, shardKey: "b" },
            ]),
            {},
            fakeContext,
        );

        expect(res.headers.get("x-d1-bookmark")).toBeNull();
    });
});

describe("createWorker — RPC batch shard-level failures", () => {
    // A namespace whose per-shard `/rpc-batch` reply is whatever `reply` builds.
    const replyingNamespace = (reply: () => Response): ShardNamespaceLike => {
        return {
            get: () => {
                return {
                    fetch: async (): Promise<Response> => reply(),
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
    };

    // One call, id 0, so a reply can address its slot without reading the request back.
    const post = async (shardDO: ShardNamespaceLike): Promise<Response> => {
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO });

        return worker.fetch(
            new Request("https://app.example/_lunora/rpc-batch", {
                body: JSON.stringify({ calls: [{ functionPath: "messages:send", id: 0, shardKey: "a" }] }),
                method: "POST",
            }),
            {},
            fakeContext,
        );
    };

    // A shard that could not answer at all says nothing about any write, so it is reported with the
    // code the client re-queues, never as a verdict on the one write a slot names.
    it("reports a non-JSON shard reply as SHARD_UNAVAILABLE, not as a per-write SHARD_ERROR", async () => {
        expect.assertions(1);

        const res = await post(replyingNamespace(() => new Response("<html>bad gateway</html>", { status: 502 })));

        await expect(res.json()).resolves.toMatchObject({ results: [{ body: { error: { code: "SHARD_UNAVAILABLE" } } }] });
    });

    it("reports a result the shard left out as SHARD_UNAVAILABLE, not as a per-write SHARD_ERROR", async () => {
        expect.assertions(1);

        const res = await post(replyingNamespace(() => Response.json({ results: [] })));

        await expect(res.json()).resolves.toMatchObject({ results: [{ body: { error: { code: "SHARD_UNAVAILABLE" } } }] });
    });

    it("passes a per-write verdict through unchanged", async () => {
        expect.assertions(1);

        const res = await post(
            replyingNamespace(() => Response.json({ results: [{ body: { error: { code: "RPC_FAILED", message: "boom" } }, id: 0, status: 500 }] })),
        );

        await expect(res.json()).resolves.toMatchObject({ results: [{ body: { error: { code: "RPC_FAILED" } } }] });
    });
});

describe("createWorker — RPC batch body-shape guard (RUNTIME-04)", () => {
    // `handleBatchRpc` used to run its own `typeof body !== "object" || …` check
    // by hand after parsing; it now delegates to `readJsonBodyWithLimit`, which
    // applies the same guard for every caller. These pin the batch endpoint's
    // observable behavior (still 400, never forwarded) across that refactor.
    const shard = createShardSpy();

    it("rejects a literal `null` batch body with 400", async () => {
        expect.assertions(2);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/_lunora/rpc-batch", { body: "null", method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(400);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
    });

    it("rejects a batch body that parses to an array with 400", async () => {
        expect.assertions(1);

        const worker = createWorker({ shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/_lunora/rpc-batch", { body: "[1,2]", method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(400);
    });
});

describe("createWorker — x402 paid procedures", () => {
    let shard: ShardSpy;

    beforeEach(() => {
        shard = createShardSpy();
    });

    /** Structural shape of the injected `x402Charge` gate (the type is internal to create-worker). */
    type ChargeGateStub = (
        request: Request,
        spec: { functionPath: string; price: number | string },
        dispatch: () => Promise<Response>,
        deps?: { waitUntil?: (promise: Promise<unknown>) => void },
    ) => Promise<Response>;

    /** A registry with one paid `.x402({ price })`-tagged query. */
    const paidFunctions = { "reports:latest": { kind: "query", x402: { price: "$0.05" } } } as const;

    /** A single paid RPC POST for `functionPath`, merging any extra envelope fields (e.g. `fanOut`). */
    const paidRpc = (functionPath: string, extra: Record<string, unknown> = {}): Request =>
        new Request("https://app.example/_lunora/rpc", {
            body: JSON.stringify({ args: {}, functionPath, ...extra }),
            method: "POST",
        });

    it("fail-closes a paid function with no x402Charge gate: 500, never served free", async () => {
        expect.assertions(3);

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions: paidFunctions, shardDO: shard.namespace });

        const res = await worker.fetch(paidRpc("reports:latest"), {}, fakeContext);

        expect(res.status).toBe(500);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "MISCONFIGURED" } });
        // The crown jewel: a paid function without a paywall is refused, NOT dispatched free.
        expect(shard.calls).toHaveLength(0);
    });

    it("refuses to construct when an x402Charge gate is configured with no `functions` registry", () => {
        expect.assertions(3);

        // The third fail-closed condition, and the one that was silent: with no
        // registry there is nothing to read `.x402` off, so every paid procedure
        // dispatched FREE under a "fail-closed by construction" docblock. A paywall
        // that cannot see its paid functions is a misconfiguration, and the honest
        // time to say so is when the worker is built — not once per isolate in a log
        // line while paid dispatches sail through.
        const x402Charge = vi.fn<ChargeGateStub>(() => Promise.resolve(new Response(null, { status: 402 })));

        expect(() => createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace, x402Charge })).toThrow(
            /`x402Charge` requires `functions`/,
        );
        // Nothing was built, so nothing can dispatch free.
        expect(shard.calls).toHaveLength(0);
        expect(x402Charge).not.toHaveBeenCalled();
    });

    it("does not warn when no x402Charge gate is configured either", async () => {
        expect.assertions(1);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        try {
            const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace });

            await worker.fetch(paidRpc("reports:latest"), {}, fakeContext);

            expect(warn).not.toHaveBeenCalled();
        } finally {
            warn.mockRestore();
        }
    });

    it("runs the injected charge gate around dispatch and withholds the shard when unpaid", async () => {
        expect.assertions(4);

        // A gate that always challenges (unpaid): it must never invoke `dispatch`.
        const x402Charge = vi.fn<ChargeGateStub>(() => Promise.resolve(new Response(null, { status: 402 })));

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions: paidFunctions, shardDO: shard.namespace, x402Charge });

        const res = await worker.fetch(paidRpc("reports:latest"), {}, fakeContext);

        expect(res.status).toBe(402);
        expect(x402Charge).toHaveBeenCalledTimes(1);
        // The gate is handed the paid function's path + declared price as the charge spec.
        expect(x402Charge.mock.calls[0]![1]).toStrictEqual({ functionPath: "reports:latest", price: "$0.05" });
        // Unpaid: the gate never ran `dispatch`, so no shard was touched.
        expect(shard.calls).toHaveLength(0);
    });

    it("dispatches to the shard once the gate settles the payment", async () => {
        expect.assertions(2);

        // A gate that treats the request as paid: run the real dispatch.
        const x402Charge = vi.fn<ChargeGateStub>((_request, _spec, dispatch) => dispatch());

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions: paidFunctions, shardDO: shard.namespace, x402Charge });

        const res = await worker.fetch(paidRpc("reports:latest"), {}, fakeContext);

        expect(res.status).toBe(200);
        // Paid: the gate ran `dispatch`, forwarding to the shard exactly once.
        expect(shard.calls).toHaveLength(1);
    });

    it("threads ctx.waitUntil into the charge gate so the settlement receipt survives past the response", async () => {
        expect.assertions(4);

        // A paid gate that just dispatches — we only care about the `deps` (4th arg) it receives.
        const x402Charge = vi.fn<ChargeGateStub>((_request, _spec, dispatch) => dispatch());

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions: paidFunctions, shardDO: shard.namespace, x402Charge });

        // A spy `waitUntil` on the execution context: the gate's forwarded `waitUntil`
        // must be bound to *this*, not a bare no-op — a wrong binding silently drops the receipt.
        const waitUntil = vi.fn<(promise: Promise<unknown>) => void>();
        const ctx: ExecutionContextLike = { passThroughOnException: () => undefined, waitUntil };

        const res = await worker.fetch(paidRpc("reports:latest"), {}, ctx);

        expect(res.status).toBe(200);

        const deps = x402Charge.mock.calls[0]![3];

        expect(deps?.waitUntil).toBeTypeOf("function");

        // Invoking the forwarded `waitUntil` must reach the context's `waitUntil` with the same promise.
        const receipt = Promise.resolve();

        deps!.waitUntil!(receipt);

        expect(waitUntil).toHaveBeenCalledWith(receipt);
        expect(shard.calls).toHaveLength(1);
    });

    it("refuses to fan out a paid function: 400, gate never consulted, coordinator untouched", async () => {
        expect.assertions(3);

        const x402Charge = vi.fn<ChargeGateStub>((_request, _spec, dispatch) => dispatch());
        const fanOut = vi.fn<() => never>();

        const worker = createWorker({
            allowUnauthenticatedShardAccess: true,
            // Allow the fan-out past the authorization gate so the paid-fan-out refusal is what's under test.
            authorizeFanOut: () => true,
            functions: paidFunctions,
            queryCoordinator: { fanOut } as never,
            shardDO: shard.namespace,
            x402Charge,
        });

        const res = await worker.fetch(paidRpc("reports:latest", { fanOut: { merge: { kind: "concat" }, table: "reports" } }), {}, fakeContext);

        expect(res.status).toBe(400);
        // A paid fan-out is one payment fanned across N shards — refused before the gate or the coordinator runs.
        expect(x402Charge).not.toHaveBeenCalled();
        expect(fanOut).not.toHaveBeenCalled();
    });

    it("rejects a paid function inside a batch: 400 for the whole batch, no shard forward", async () => {
        expect.assertions(3);

        const x402Charge = vi.fn<ChargeGateStub>((_request, _spec, dispatch) => dispatch());

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions: paidFunctions, shardDO: shard.namespace, x402Charge });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc-batch", {
                body: JSON.stringify({
                    calls: [
                        { functionPath: "messages:list", id: 0 },
                        { functionPath: "reports:latest", id: 1 },
                    ],
                }),
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(400);
        await expect(res.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
        // The batch is refused whole — no entry (paid or free) reaches a shard, and the gate never runs.
        expect(shard.calls).toHaveLength(0);
    });
});

describe("createWorker — migration endpoint", () => {
    let shard: ShardSpy;

    beforeEach(() => {
        shard = createShardSpy();
    });

    const migrateRequest = (body: unknown, headers: Record<string, string> = {}): Request =>
        new Request("https://app.example/_lunora/migrate", { body: JSON.stringify(body), headers, method: "POST" });

    it("drives orchestrateMigration with the table, args and forwarded bearer", async () => {
        expect.assertions(5);

        const orchestrateMigration = vi.fn<
            (
                namespace: unknown,
                request: { args: Record<string, unknown>; functionPath: string; headers: Record<string, string>; table: string },
            ) => Promise<unknown>
        >(async (_namespace, _request) => {
            return {
                changed: 3,
                failed: 0,
                ok: 2,
                processed: 3,
                shards: [],
                status: "completed",
            };
        });

        const worker = createWorker({
            adminToken: "s3cret",
            queryCoordinator: {
                fanOut: vi.fn<() => never>(),
                orchestrateExport: vi.fn<() => never>(),
                orchestrateApplyCdc: vi.fn<() => never>(),
                orchestrateCdcSync: vi.fn<() => never>(),
                orchestrateImport: vi.fn<() => never>(),
                orchestrateImportSession: vi.fn<() => never>(),
                orchestrateMigration: orchestrateMigration as never,
                orchestrateRank: vi.fn<() => never>(),
                orchestrateRankPage: vi.fn<() => never>(),
                orchestrateShardTraffic: vi.fn<() => never>(),
                registry: {} as never,
                shardKeysForTables: vi.fn<() => never>(),
            },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            migrateRequest(
                { args: { direction: "up", id: "backfill" }, functionPath: "__lunora_admin__:runMigration", table: "messages" },
                { authorization: "Bearer s3cret" },
            ),
            {},
            fakeContext,
        );

        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toMatchObject({ changed: 3, ok: 2, status: "completed" });
        expect(orchestrateMigration).toHaveBeenCalledTimes(1);

        const request = orchestrateMigration.mock.calls[0]![1];

        expect(request).toMatchObject({ args: { direction: "up", id: "backfill" }, functionPath: "__lunora_admin__:runMigration", table: "messages" });
        expect(request.headers.authorization).toBe("Bearer s3cret");
    });

    it("400s when no queryCoordinator is configured", async () => {
        expect.assertions(1);

        const worker = createWorker({ adminToken: "s3cret", shardDO: shard.namespace });

        const res = await worker.fetch(
            migrateRequest({ functionPath: "__lunora_admin__:runMigration", table: "messages" }, { authorization: "Bearer s3cret" }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(400);
    });

    it("rejects a non-migration functionPath with 400", async () => {
        expect.assertions(1);

        const worker = createWorker({
            adminToken: "s3cret",
            queryCoordinator: {
                fanOut: vi.fn<() => never>(),
                orchestrateExport: vi.fn<() => never>(),
                orchestrateApplyCdc: vi.fn<() => never>(),
                orchestrateCdcSync: vi.fn<() => never>(),
                orchestrateImport: vi.fn<() => never>(),
                orchestrateImportSession: vi.fn<() => never>(),
                orchestrateMigration: vi.fn<() => never>(),
                orchestrateRank: vi.fn<() => never>(),
                orchestrateRankPage: vi.fn<() => never>(),
                orchestrateShardTraffic: vi.fn<() => never>(),
                registry: {} as never,
                shardKeysForTables: vi.fn<() => never>(),
            },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            migrateRequest({ functionPath: "messages:list", table: "messages" }, { authorization: "Bearer s3cret" }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(400);
    });

    it("rejects a missing table with 400", async () => {
        expect.assertions(1);

        const worker = createWorker({
            adminToken: "s3cret",
            queryCoordinator: {
                fanOut: vi.fn<() => never>(),
                orchestrateExport: vi.fn<() => never>(),
                orchestrateApplyCdc: vi.fn<() => never>(),
                orchestrateCdcSync: vi.fn<() => never>(),
                orchestrateImport: vi.fn<() => never>(),
                orchestrateImportSession: vi.fn<() => never>(),
                orchestrateMigration: vi.fn<() => never>(),
                orchestrateRank: vi.fn<() => never>(),
                orchestrateRankPage: vi.fn<() => never>(),
                orchestrateShardTraffic: vi.fn<() => never>(),
                registry: {} as never,
                shardKeysForTables: vi.fn<() => never>(),
            },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(migrateRequest({ functionPath: "__lunora_admin__:runMigration" }, { authorization: "Bearer s3cret" }), {}, fakeContext);

        expect(res.status).toBe(400);
    });

    it("rejects non-POST with 405", async () => {
        expect.assertions(1);

        const worker = createWorker({
            queryCoordinator: {
                fanOut: vi.fn<() => never>(),
                orchestrateExport: vi.fn<() => never>(),
                orchestrateApplyCdc: vi.fn<() => never>(),
                orchestrateCdcSync: vi.fn<() => never>(),
                orchestrateImport: vi.fn<() => never>(),
                orchestrateImportSession: vi.fn<() => never>(),
                orchestrateMigration: vi.fn<() => never>(),
                orchestrateRank: vi.fn<() => never>(),
                orchestrateRankPage: vi.fn<() => never>(),
                orchestrateShardTraffic: vi.fn<() => never>(),
                registry: {} as never,
                shardKeysForTables: vi.fn<() => never>(),
            },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/_lunora/migrate"), {}, fakeContext);

        expect(res.status).toBe(405);
    });
});

/**
 * Bindings the runtime injects on the env when dispatching to the HTTP router.
 * Mirrors `@lunora/server`'s `LunoraHttpEnv` without importing the server
 * package — the runtime stays structurally hono-free.
 */
interface ContextEnv {
    Bindings: { __lunoraCtx?: HttpActionContext };
    Variables: { lunora: HttpActionContext };
}

/**
 * Build a real hono app pre-wired with the same `__lunoraCtx` → `c.var.lunora`
 * lift that `@lunora/server`'s `httpRouter()` installs, then let the test
 * register routes on it. Returned as an {@link HttpRouterLike} (`{ fetch }`).
 */
const honoApp = (register: (app: Hono<ContextEnv>) => void): HttpRouterLike => {
    const app = new Hono<ContextEnv>();

    app.use("*", async (c, next) => {
        const injected = c.env.__lunoraCtx;

        if (injected) {
            c.set("lunora", injected);
        }

        await next();
    });

    register(app);

    return app;
};

describe("createWorker — HTTP actions", () => {
    let shard: ShardSpy;

    beforeEach(() => {
        shard = createShardSpy();
    });

    it("dispatches a matched request to the action handler and returns its Response", async () => {
        expect.assertions(3);

        const worker = createWorker({
            httpRouter: honoApp((app) => app.get("/ping", () => new Response("pong", { status: 201 }))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/ping"), {}, fakeContext);

        expect(res.status).toBe(201);
        await expect(res.text()).resolves.toBe("pong");
        expect(shard.calls).toHaveLength(0);
    });

    it("an empty `routes: {}` does not shadow a matching httpRouter route", async () => {
        expect.assertions(2);

        // The generated composed/app workers pass a literal `routes: {}` (never
        // undefined); the construction-time check must treat that as "no routes"
        // so the empty map can't intercept an httpRouter match.
        const worker = createWorker({
            httpRouter: honoApp((app) => app.get("/ping", () => new Response("pong", { status: 201 }))),
            routes: {},
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/ping"), {}, fakeContext);

        expect(res.status).toBe(201);
        await expect(res.text()).resolves.toBe("pong");
    });

    it("c.var.lunora.scheduler.runAfter reaches the scheduler DO", async () => {
        expect.assertions(5);

        // "receive webhook → enqueue the real work → return
        // 200" is the most common HTTP-action shape, and HttpActionCtx had no
        // scheduler. Apps hopped through a mutation and, because a function
        // reference cannot cross the RPC boundary, named targets by string —
        // which on an unauthenticated webhook endpoint is a "call any internal
        // function" primitive needing a closed allow-list.
        const scheduler = createShardSpy(Response.json({ id: "job-1", scheduledFor: 1 }, { status: 200 }));

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/hooks/stripe", async (c) => {
                    const id = await c.var.lunora.scheduler?.runAfter(0, { __lunoraRef: "billing:sync" }, { eventId: "evt_1" });

                    return new Response(id ?? "no-scheduler", { status: 202 });
                }),
            ),
            schedulerDO: scheduler.namespace,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/hooks/stripe", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(202);
        await expect(res.text()).resolves.toBe("job-1");
        expect(scheduler.calls).toHaveLength(1);

        const body = (await scheduler.calls[0]?.request.json()) as Record<string, unknown>;

        expect(body).toMatchObject({ args: { eventId: "evt_1" }, functionPath: "billing:sync" });
        // No origin is sent. The DO takes its callback origin from
        // `env.LUNORA_ORIGIN_URL` at both schedule and fire time, deliberately,
        // so a request cannot steer where the job dispatches back to.
        expect(body["originUrl"]).toBeUndefined();
    });

    it("c.var.lunora.storage stores an object through the worker's own R2 binding", async () => {
        expect.assertions(4);

        // HttpActionCtx had no `storage`, so an HTTP handler could not store an
        // upload or mint a presigned URL. R2 is a worker binding, so this needs
        // no shard hop — the omission was incidental, and it propagated: any
        // helper the ctx was threaded into had to be typed for its
        // storage-touching branch, barring HTTP callers from the whole helper.
        const stored: { body: unknown; key: string }[] = [];
        const bucketStorage = {
            getSignedUrl: (key: string) => Promise.resolve(`https://cdn.example/${key}?sig=x`),
            store: (key: string, body: unknown) => {
                stored.push({ body, key });

                return Promise.resolve({ key });
            },
        };

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/upload", async (c) => {
                    const storage = c.var.lunora.storage as typeof bucketStorage & { bucket: (name?: string) => typeof bucketStorage };

                    await storage.store("receipts/1.pdf", "bytes");

                    return new Response(await storage.getSignedUrl("receipts/1.pdf"), { status: 201 });
                }),
            ),
            shardDO: shard.namespace,
            storage: () => bucketStorage,
        });

        const res = await worker.fetch(new Request("https://app.example/upload", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(201);
        await expect(res.text()).resolves.toBe("https://cdn.example/receipts/1.pdf?sig=x");
        expect(stored).toStrictEqual([{ body: "bytes", key: "receipts/1.pdf" }]);

        // Tagged bucket-aware on the way in, so `.bucket(name)` resolves for a
        // single-bucket app exactly as it does inside a shard.
        const probe = await worker.fetch(new Request("https://app.example/upload", { method: "POST" }), {}, fakeContext);

        expect(probe.status).toBe(201);
    });

    it("hands the handler a ctx.waitUntil that reaches the execution context's", async () => {
        expect.assertions(3);

        // "Ack the webhook now, finish the work after" is the shape an HTTP
        // action exists for, and work started but not awaited is cancelled when
        // the response resolves. Wrappers that need deferral (`@lunora/x402`'s
        // `withX402`, whose receipt sink must outlive the response) read
        // `waitUntil` structurally off the ctx, so its absence made them
        // silently no-op.
        const deferred: Promise<unknown>[] = [];
        const context: ExecutionContextLike = {
            passThroughOnException: () => undefined,
            waitUntil: (promise) => {
                deferred.push(promise);
            },
        };
        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.get("/hook", (c) => {
                    c.var.lunora.waitUntil?.(Promise.resolve("after"));

                    return new Response("accepted", { status: 202 });
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/hook"), {}, context);

        expect(res.status).toBe(202);
        expect(deferred).toHaveLength(1);
        await expect(deferred[0]).resolves.toBe("after");
    });

    it("leaves ctx.waitUntil absent when the host supplied no waitUntil", async () => {
        expect.assertions(2);

        // Absent rather than a no-op stub, for the same reason `storage` is:
        // a handler can tell "no deferral available here" from "deferred".
        const worker = createWorker({
            httpRouter: honoApp((app) => app.get("/probe", (c) => new Response(String(c.var.lunora.waitUntil === undefined), { status: 200 }))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/probe"), {}, { passThroughOnException: () => undefined });

        expect(res.status).toBe(200);
        await expect(res.text()).resolves.toBe("true");
    });

    it("leaves ctx.storage absent when the app declared no storage", async () => {
        expect.assertions(2);

        // Absent rather than a throwing stub — that is what makes the optional
        // `storage` on `HttpActionCtx` an honest signal instead of a type that
        // lies about what the handler can reach.
        const worker = createWorker({
            httpRouter: honoApp((app) => app.get("/probe", (c) => new Response(String(c.var.lunora.storage === undefined), { status: 200 }))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/probe"), {}, fakeContext);

        expect(res.status).toBe(200);
        await expect(res.text()).resolves.toBe("true");
    });

    it("refuses a bare function-path string as a scheduler target", async () => {
        expect.assertions(2);

        // An HTTP action can be reached unauthenticated, so accepting a
        // caller-shaped `"ns:fn"` here would be a "call any internal function"
        // primitive — the very thing this surface exists to avoid. `run()`
        // beside it rejects anything without `__lunoraRef` for the same reason.
        const scheduler = createShardSpy(Response.json({ id: "job-1" }, { status: 200 }));

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/hooks/evil", async (c) => {
                    try {
                        await c.var.lunora.scheduler?.runAfter(0, c.req.header("x-job") ?? "", {});

                        return new Response("accepted", { status: 200 });
                    } catch {
                        return new Response("refused", { status: 400 });
                    }
                }),
            ),
            schedulerDO: scheduler.namespace,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/hooks/evil", { headers: { "x-job": "admin:deleteEverything" }, method: "POST" }),
            {},
            fakeContext,
        );

        await expect(res.text()).resolves.toBe("refused");
        expect(scheduler.calls).toHaveLength(0);
    });

    it("ctx.scheduler.list() returns the records array, walking every page the DO answers", async () => {
        expect.assertions(3);

        // The DO answers ONE bounded page plus `{ truncated, cursor }`. Handing
        // the raw body back would return an object where an array is declared —
        // and would drop every job past the first page on the floor.
        const paths: string[] = [];
        const schedulerNamespace: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        const url = new URL(request.url);

                        paths.push(`${url.pathname}${url.search}`);

                        if (url.searchParams.get("cursor") === "id:b") {
                            return Response.json({ records: [{ id: "c" }], truncated: false });
                        }

                        return Response.json({ cursor: "id:b", records: [{ id: "a" }, { id: "b" }], truncated: true });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };

        const worker = createWorker({
            httpRouter: honoApp((app) => app.get("/jobs", async (c) => Response.json(await (c.var.lunora.scheduler?.list() ?? Promise.resolve([]))))),
            schedulerDO: schedulerNamespace,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/jobs"), {}, fakeContext);

        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toStrictEqual([{ id: "a" }, { id: "b" }, { id: "c" }]);
        expect(paths).toStrictEqual(["/list", "/list?cursor=id%3Ab"]);
    });

    it("forwards a runAfter retry policy to the SchedulerDO's /schedule", async () => {
        expect.assertions(2);

        const bodies: Record<string, unknown>[] = [];
        const schedulerNamespace: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        const body: Record<string, unknown> = await request.json();

                        bodies.push(body);

                        return Response.json({ id: "job-1", scheduledFor: body["scheduledFor"] });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/jobs", async (c) =>
                    Response.json(await c.var.lunora.scheduler?.runAfter(0, { __lunoraRef: "jobs:run" }, {}, { retry: { forever: true, maxMs: 60_000 } })),
                ),
            ),
            schedulerDO: schedulerNamespace,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/jobs", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(200);
        expect(bodies[0]?.["retry"]).toStrictEqual({ forever: true, maxMs: 60_000 });
    });

    it("forwards a caller's dedupKey to the SchedulerDO's /schedule for function and workflow targets", async () => {
        expect.assertions(3);

        const bodies: Record<string, unknown>[] = [];
        const schedulerNamespace: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        const body: Record<string, unknown> = await request.json();

                        bodies.push(body);

                        return Response.json({ id: "job-1", scheduledFor: body["scheduledFor"] });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/jobs", async (c) => {
                    await c.var.lunora.scheduler?.runAfter(0, { __lunoraRef: "jobs:run" }, {}, { dedupKey: "order-7-charge" });
                    await c.var.lunora.scheduler?.runAt(Date.now(), { binding: "BILLING" }, {}, { dedupKey: "order-7-invoice" });

                    return Response.json(null);
                }),
            ),
            schedulerDO: schedulerNamespace,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/jobs", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(200);
        // Dropped here, the SchedulerDO would mint a fresh key per scheduling and both copies could run.
        expect(bodies[0]?.["dedupKey"]).toBe("order-7-charge");
        expect(bodies[1]?.["dedupKey"]).toBe("order-7-invoice");
    });

    it("forwards sensitive to the SchedulerDO's /schedule so its job views mask the args", async () => {
        expect.assertions(3);

        const bodies: Record<string, unknown>[] = [];
        const schedulerNamespace: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        const body: Record<string, unknown> = await request.json();

                        bodies.push(body);

                        return Response.json({ id: "job-1", scheduledFor: body["scheduledFor"] });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/jobs", async (c) => {
                    await c.var.lunora.scheduler?.runAfter(0, { __lunoraRef: "jobs:run" }, { password: "hunter2" }, { sensitive: true });
                    await c.var.lunora.scheduler?.runAfter(0, { __lunoraRef: "jobs:run" }, {});

                    return Response.json(null);
                }),
            ),
            schedulerDO: schedulerNamespace,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/jobs", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(200);
        expect(bodies[0]?.["sensitive"]).toBe(true);
        expect(bodies[1]).not.toHaveProperty("sensitive");
    });

    it("posts the scheduling user's dedupScope, never the raw user id, and none for an anonymous caller", async () => {
        expect.assertions(5);

        const bodies: Record<string, unknown>[] = [];
        const schedulerNamespace: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        const body: Record<string, unknown> = await request.json();

                        bodies.push(body);

                        return Response.json({ id: "job-1", scheduledFor: body["scheduledFor"] });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/jobs", async (c) => {
                    await c.var.lunora.scheduler?.runAfter(0, { __lunoraRef: "jobs:run" }, {}, { dedupKey: "daily" });

                    return Response.json(null);
                }),
            ),
            resolveIdentity: (request) => {
                const userId = request.headers.get("x-test-user");

                return userId === null ? null : { userId };
            },
            schedulerDO: schedulerNamespace,
            shardDO: shard.namespace,
        });
        const schedule = async (headers: Record<string, string>): Promise<void> => {
            await worker.fetch(new Request("https://app.example/jobs", { headers, method: "POST" }), {}, fakeContext);
        };

        await schedule({ "x-test-user": "user-1" });
        await schedule({ "x-test-user": "user-2" });
        await schedule({});

        // SHA-256("user-1") / SHA-256("user-2"), first 32 hex characters.
        expect(bodies[0]?.["dedupScope"]).toBe("c6c289e49e9c05b2145860387b73bcb1");
        expect(bodies[1]?.["dedupScope"]).toBe("d92b69cfb82cecab45c753f56002b2c0");
        expect(bodies[2]).not.toHaveProperty("dedupScope");
        expect(JSON.stringify(bodies)).not.toContain("user-1");
        expect(bodies.map((body) => body["dedupKey"])).toStrictEqual(["daily", "daily", "daily"]);
    });

    it("posts the scheduling user as the runOwner of a workflow job, and of no function job or anonymous caller", async () => {
        expect.assertions(1);

        const bodies: Record<string, unknown>[] = [];
        const schedulerNamespace: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        const body: Record<string, unknown> = await request.json();

                        bodies.push(body);

                        return Response.json({ id: "job-1", scheduledFor: body["scheduledFor"] });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/jobs", async (c) => {
                    // A client's body, `owner` included, scheduled verbatim.
                    await c.var.lunora.scheduler?.runAfter(0, { binding: "SupportAgentWorkflow" }, { input: "hi", owner: "victim", threadKey: "t-1" });
                    await c.var.lunora.scheduler?.runAfter(0, { __lunoraRef: "jobs:run" }, {});

                    return Response.json(null);
                }),
            ),
            resolveIdentity: (request) => {
                const userId = request.headers.get("x-test-user");

                return userId === null ? null : { userId };
            },
            schedulerDO: schedulerNamespace,
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/jobs", { headers: { "x-test-user": "user-1" }, method: "POST" }), {}, fakeContext);
        await worker.fetch(new Request("https://app.example/jobs", { method: "POST" }), {}, fakeContext);

        expect(bodies.map((body) => body["runOwner"])).toStrictEqual(["user-1", undefined, undefined, undefined]);
    });

    it("forwards a runAfter shardKey to the SchedulerDO's /schedule so the job runs on that shard", async () => {
        expect.assertions(2);

        const bodies: Record<string, unknown>[] = [];
        const schedulerNamespace: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        const body: Record<string, unknown> = await request.json();

                        bodies.push(body);

                        return Response.json({ id: "job-2", scheduledFor: body["scheduledFor"] });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };

        const authorizeShard = vi.fn<(caller: { functionPath?: string; identity: unknown; shardKey: string }) => boolean>(() => true);
        const worker = createWorker({
            authorizeShard,
            httpRouter: honoApp((app) =>
                app.post("/jobs", async (c) =>
                    Response.json(await c.var.lunora.scheduler?.runAfter(0, { __lunoraRef: "jobs:recount" }, {}, { shardKey: "org_1" })),
                ),
            ),
            schedulerDO: schedulerNamespace,
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/jobs", { method: "POST" }), {}, fakeContext);

        expect(authorizeShard).toHaveBeenCalledWith({ functionPath: "jobs:recount", identity: null, shardKey: "org_1" });
        expect(bodies[0]?.["shardKey"]).toBe("org_1");
    });

    it("refuses a runAfter shardKey the caller may not reach, before the job is queued", async () => {
        expect.assertions(2);

        const bodies: Record<string, unknown>[] = [];
        const schedulerNamespace: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        bodies.push(await request.json());

                        return Response.json({ id: "job-3" });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };

        const worker = createWorker({
            authorizeShard: () => false,
            httpRouter: honoApp((app) =>
                app.post("/jobs", async (c) =>
                    Response.json(await c.var.lunora.scheduler?.runAfter(0, { __lunoraRef: "jobs:recount" }, {}, { shardKey: "org_1" })),
                ),
            ),
            schedulerDO: schedulerNamespace,
            shardDO: shard.namespace,
        });

        const response = await worker.fetch(new Request("https://app.example/jobs", { method: "POST" }), {}, fakeContext);

        expect(response.ok).toBe(false);
        expect(bodies).toHaveLength(0);
    });

    // The two `ctx.scheduler` implementations write to and read from the SAME
    // SchedulerDO record: `@lunora/scheduler`'s `createScheduler` (from a shard)
    // and this one (from an httpAction). `createScheduler` encodes on `runAt` and
    // decodes on `list`/`get`; while this one did neither, a job scheduled from a
    // webhook stored a raw `Date`/`Uint8Array` the shard then decoded as itself,
    // and `ctx.scheduler.get()` here answered the tagged tuples for a record a
    // shard read as real values. One record, two contexts, two answers.
    it("wire-brackets the httpAction scheduler so a shard-side read of the SAME record agrees", async () => {
        expect.assertions(7);

        // Stateful stand-in for the SchedulerDO, which stores the posted record
        // verbatim and serves it back from `/get` (`{ record }`) and `/list`.
        const records: Record<string, unknown>[] = [];
        const schedulerNamespace: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        const url = new URL(request.url);

                        if (url.pathname === "/schedule") {
                            const body: Record<string, unknown> = await request.json();

                            records.push({ ...body, id: "job-1" });

                            return Response.json({ id: "job-1", scheduledFor: body["scheduledFor"] });
                        }

                        if (url.pathname === "/get") {
                            const record = records.find((candidate) => candidate["id"] === url.searchParams.get("id"));

                            return Response.json(record === undefined ? {} : { record });
                        }

                        return Response.json({ records, truncated: false });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };

        const args = { amount: 1234n, blob: new Uint8Array([1, 2]), when: new Date(0) };
        let readBack: Record<string, unknown> | null = null;
        let listed: Record<string, unknown>[] = [];
        let missing: Record<string, unknown> | null = null;

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/hooks/stripe", async (c) => {
                    const { scheduler } = c.var.lunora;

                    const id = await scheduler!.runAt(Date.now() + 1000, { __lunoraRef: "billing:settle" }, args);

                    readBack = await scheduler!.get(id);
                    listed = await scheduler!.list();
                    missing = await scheduler!.get("nope");

                    // The values never leave as JSON — a `bigint` would throw on
                    // the way out — so the assertions read the closures below.
                    return new Response(id, { status: 202 });
                }),
            ),
            schedulerDO: schedulerNamespace,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/hooks/stripe", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(202);
        // Stored in the tagged wire form, byte for byte what `createScheduler`
        // writes for the same call.
        expect(records[0]?.["args"]).toStrictEqual(encodeWire(args));
        // `decodeWire(record.args)` is exactly `createScheduler`'s
        // `decodeRecordArgs`, i.e. what a shard-side `ctx.scheduler.get()` and
        // `ctx.db.system.query("_scheduled_functions")` answer for this record.
        expect(decodeWire(records[0]?.["args"])).toStrictEqual((readBack as unknown as Record<string, unknown> | null)?.["args"]);
        expect((readBack as unknown as Record<string, unknown> | null)?.["args"]).toStrictEqual(args);
        // `get` resolves the RECORD, not the DO's `{ record }` envelope — and
        // `null`, not `{}`, for an id that matched nothing.
        expect((readBack as unknown as Record<string, unknown> | null)?.["id"]).toBe("job-1");
        expect(missing).toBeNull();
        // `list()` decodes on the same terms.
        expect(listed[0]?.["args"]).toStrictEqual(args);
    });

    // The codec rejects any non-plain object; the label and the function path are
    // what make the throw traceable from a webhook's log line.
    it("labels an unencodable scheduled argument with the surface and the target", async () => {
        expect.assertions(2);

        const scheduler = createShardSpy(Response.json({ id: "job-1" }, { status: 200 }));

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/hooks/stripe", async (c) => {
                    try {
                        await c.var.lunora.scheduler!.runAfter(0, { __lunoraRef: "billing:settle" }, { pattern: /nope/u });
                    } catch (error: unknown) {
                        return new Response(error instanceof Error ? error.message : "not-an-error", { status: 400 });
                    }

                    return new Response("scheduled", { status: 202 });
                }),
            ),
            schedulerDO: scheduler.namespace,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/hooks/stripe", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(400);
        await expect(res.text()).resolves.toMatch(/ctx\.scheduler: cannot encode args for 'billing:settle' — /);
    });

    it("leaves ctx.scheduler undefined when the worker declares no schedulerDO", async () => {
        expect.assertions(2);

        // Optional rather than a throwing stub: an app that never declared
        // `.scheduler(...)` should see the capability absent, and `?.` is the
        // documented way to branch on it.
        const worker = createWorker({
            httpRouter: honoApp((app) => app.get("/probe", (c) => new Response(String(c.var.lunora.scheduler === undefined), { status: 200 }))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/probe"), {}, fakeContext);

        expect(res.status).toBe(200);
        await expect(res.text()).resolves.toBe("true");
    });

    it("c.var.lunora.runMutation keeps `committed` on a mutation that failed after its writes", async () => {
        expect.assertions(1);

        shard.response = Response.json({ error: { code: "DUPLICATE_SCHEDULE_ID", committed: true, message: "taken" } }, { status: 409 });

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/webhook", async (c) => {
                    const failure = await c.var.lunora.runMutation({ __lunoraRef: "messages:send" }, {}).catch((error: unknown) => error);

                    return Response.json({ committed: (failure as { committed?: boolean }).committed === true });
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/webhook", { method: "POST" }), {}, fakeContext);

        await expect(res.json()).resolves.toStrictEqual({ committed: true });
    });

    it("c.var.lunora.runMutation forwards an RPC envelope to the default shard and unwraps `{ result }`", async () => {
        expect.assertions(6);

        // Encoded, because that is what `ShardDO` answers (`encodeWire(result)`).
        // A raw `{ id: "m1" }` here is pure JSON, so it round-trips identically
        // through the codec and the assertion below would pass whether or not
        // the worker decodes — which is exactly how the missing decode survived.
        shard.response = Response.json({ result: encodeWire({ id: "m1" }) });

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/webhook", async (c) => {
                    const body = await c.req.json();
                    const created = await c.var.lunora.runMutation({ __lunoraRef: "messages:send" }, { body });

                    return Response.json({ created });
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/webhook", { body: JSON.stringify({ text: "hi" }), method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toEqual({ created: { id: "m1" } });
        expect(shard.calls).toHaveLength(1);
        // The BARE `ctx.run*` targets the default shard on purpose — an HTTP
        // action runs in the worker, so it has no shard of its own to inherit.
        // `ctx.forShard(key)` is how a route names another (see below).
        expect(shard.calls[0]!.shardKey).toBe("__root__");

        const forwarded: { args: Record<string, unknown>; functionPath: string } = await shard.calls[0]!.request.json();

        expect(forwarded.functionPath).toBe("messages:send");
        expect(forwarded.args).toEqual({ body: { text: "hi" } });
    });

    it("routes `ctx.forShard(key).run*` to that shard, not the default one", async () => {
        expect.assertions(4);

        // Without this a webhook / REST route on a `.shardBy(...)` app could only
        // ever reach the root DO — which holds none of a sharded table's rows —
        // so it read empty and wrote to the wrong shard, silently.
        shard.response = Response.json({ result: encodeWire([{ id: "msg_1" }]) });

        const worker = createWorker({
            // A non-default shard run is gated: the app grants this route's shard explicitly.
            authorizeShard: () => true,
            httpRouter: honoApp((app) =>
                app.get("/channels/:id/messages", async (c) => {
                    const channelId = c.req.param("id");

                    return Response.json({
                        messages: await c.var.lunora.forShard(channelId).runQuery({ __lunoraRef: "messages:list" }, { channelId }),
                    });
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/channels/tenant-42/messages"), {}, fakeContext);

        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toEqual({ messages: [{ id: "msg_1" }] });
        expect(shard.calls).toHaveLength(1);
        expect(shard.calls[0]!.shardKey).toBe("tenant-42");
    });

    it("refuses a `ctx.forShard(key).run*` the caller may not address before any system-trusted dispatch", async () => {
        expect.assertions(4);

        // `forShard` stamps `x-lunora-system`, so it must pass the same
        // `authorizeShard` gate as the client paths. Without it, a live subscribe
        // naming a shard ran its `onSubscribe` read under system trust.
        shard.response = Response.json({ result: encodeWire([{ id: "secret" }]) });

        let denied: unknown;
        const authorizeShard = vi.fn<() => boolean>(() => false);
        const worker = createWorker({
            authorizeShard,
            httpRouter: honoApp((app) =>
                app.get("/victim/messages", async (c) => {
                    try {
                        await c.var.lunora.forShard("victim-shard").runQuery({ __lunoraRef: "messages:list" }, {});
                    } catch (error) {
                        denied = error;

                        return new Response("denied", { status: 403 });
                    }

                    return new Response("read", { status: 200 });
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/victim/messages"), {}, fakeContext);

        expect(res.status).toBe(403);
        expect(denied).toMatchObject({ code: "FORBIDDEN_SHARD" });
        expect(authorizeShard).toHaveBeenCalledWith(expect.objectContaining({ shardKey: "victim-shard" }));
        // The gate must short-circuit before the system-trusted shard dispatch.
        expect(shard.calls).toHaveLength(0);
    });

    it("refuses `ctx.forShard(key).runMutation` on `agents:agentRun` off the default shard, before dispatch", async () => {
        expect.assertions(3);

        // The agent's thread rows live on the default shard. A run started from another shard reads an empty table, so the in-flight check
        // misses the thread and a retry starts a second run.
        const worker = createWorker({
            authorizeShard: () => true,
            httpRouter: honoApp((app) =>
                app.get("/channels/:id/agent", async (c) => {
                    try {
                        await c.var.lunora.forShard(c.req.param("id")).runMutation({ __lunoraRef: "agents:agentRun" }, { threadKey: "t" });
                    } catch (error) {
                        return Response.json({ code: (error as { code?: string }).code }, { status: 400 });
                    }

                    return new Response("ran", { status: 200 });
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/channels/tenant-42/agent"), {}, fakeContext);

        expect(res.status).toBe(400);
        await expect(res.json()).resolves.toStrictEqual({ code: "BAD_REQUEST" });
        expect(shard.calls).toHaveLength(0);
    });

    it("encodes `ctx.run*` args and decodes its result, so bigint / Date / bytes survive the shard hop", async () => {
        expect.assertions(5);

        // `ShardDO` answers `encodeWire(result)` and decodes the `args` it is sent
        // (`shard-do.ts`), exactly as `createShardClient` assumes. Skipping either
        // half handed the handler a tagged `["$lunora.wire$", …]` array where a
        // `bigint`/`Date` belonged, and threw outright on a bigint ARGUMENT —
        // `JSON.stringify` refuses one.
        shard.response = Response.json({ result: encodeWire({ at: new Date(0), balance: 42n, blob: new Uint8Array([1, 2, 3]) }) });

        let observed: { at: unknown; balance: unknown; blob: unknown } | undefined;

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/settle", async (c) => {
                    observed = await c.var.lunora.runMutation({ __lunoraRef: "ledger:settle" }, { amount: 5n });

                    return new Response("ok", { status: 200 });
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/settle", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(200);

        const forwarded: { args: Record<string, unknown> } = await shard.calls[0]!.request.json();

        // Byte-identical to what `createShardClient` puts on the wire.
        expect(forwarded.args).toEqual({ amount: ["$lunora.wire$", "bigint", "5"] });
        expect(observed?.balance).toBe(42n);
        expect(observed?.at).toStrictEqual(new Date(0));
        expect(observed?.blob).toStrictEqual(new Uint8Array([1, 2, 3]));
    });

    it("puts a `ctx.run*` dispatch on the RPC event stream and under a traceparent", async () => {
        expect.assertions(4);

        // Every other origin dispatch goes through `dispatchSingleShard`; a route's
        // `ctx.run*` used to call `forwardToShard` bare, so a webhook's work was
        // invisible in the RPC event stream and its shard span was unparented.
        const events: ObservabilityEvent[] = [];

        shard.response = Response.json({ result: encodeWire({ accepted: true }) });

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/hook", async (c) => {
                    await c.var.lunora.runMutation({ __lunoraRef: "webhooks:ingest" }, {});

                    return new Response("ok", { status: 200 });
                }),
            ),
            observability: {
                onRpc: (event) => {
                    events.push(event);
                },
            },
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/hook", { method: "POST" }), {}, fakeContext);

        const rpcEvent = events.find((event) => event.functionPath === "webhooks:ingest");

        expect(rpcEvent).toBeDefined();
        expect(rpcEvent?.ok).toBe(true);
        expect(rpcEvent?.shardKey).toBe("__root__");
        expect(shard.calls[0]!.request.headers.get("traceparent")).toMatch(/^00-[\da-f]{32}-[\da-f]{16}-\d{2}$/);
    });

    it("does not pre-reject an app route's declared body length — the app owns that plane's budget", async () => {
        expect.assertions(3);

        // The `Content-Length` fast-path is scoped to the planes the framework
        // dispatches. Applied to `httpRouter` too it was neither a cap the app
        // could rely on (the same bytes sent chunked reached the router untouched)
        // nor one it could raise, and it 413'd before the router ever ran.
        let received = 0;

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/upload", async (c) => {
                    const uploaded = await c.req.arrayBuffer();

                    received = uploaded.byteLength;

                    return Response.json({ bytes: received });
                }),
            ),
            shardDO: shard.namespace,
        });

        const body = new Uint8Array(2 * 1024 * 1024);
        const res = await worker.fetch(
            new Request("https://app.example/upload", { body, headers: { "content-length": String(body.byteLength) }, method: "POST" }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toEqual({ bytes: body.byteLength });
        expect(received).toBe(body.byteLength);
    });

    it("still pre-rejects an oversized declared body on the reserved `/_lunora/*` plane", async () => {
        expect.assertions(2);

        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: shard.namespace });

        // The pre-check reads `content-length` only, so no body is needed to trip it.
        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", { headers: { "content-length": String(2 * 1024 * 1024) }, method: "POST" }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(413);
        expect(shard.calls).toHaveLength(0);
    });

    it("marks a route's `ctx.run*` as a trusted system dispatch, so `internal` functions are reachable", async () => {
        expect.assertions(3);

        shard.response = Response.json({ result: "cell_1" });

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/v1/cells", async (c) => Response.json({ cellId: await c.var.lunora.runMutation({ __lunoraRef: "cells:register" }, { name: "c" }) })),
            ),
            resolveIdentity: () => {
                return { userId: "user_7" };
            },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/v1/cells", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(200);

        // The whole point: `handleRpc` refuses an `internal` function to any caller
        // without this flag, so an operator/webhook/ingest route delegating to one
        // used to fail with FUNCTION_NOT_FOUND surfaced as a 500.
        expect(shard.calls[0]!.request.headers.get("x-lunora-system")).toBe("1");

        // And it widens visibility ONLY — the caller's identity still rides along,
        // so RLS and ownership checks inside the function are unchanged.
        expect(shard.calls[0]!.request.headers.get("x-lunora-userid")).toBe("user_7");
    });

    it("exposes resolveIdentity on c.var.lunora.auth", async () => {
        expect.assertions(1);

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.get("/me", async (c) => Response.json({ claims: await c.var.lunora.auth.getIdentity(), userId: c.var.lunora.auth.userId })),
            ),
            resolveIdentity: () => {
                return { email: "u@example.com", userId: "user_7" };
            },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/me"), {}, fakeContext);

        await expect(res.json()).resolves.toEqual({ claims: { email: "u@example.com" }, userId: "user_7" });
    });

    it("a path-match with the wrong verb yields hono's 404", async () => {
        expect.assertions(1);

        const worker = createWorker({
            httpRouter: honoApp((app) => app.get("/thing", () => new Response("ok"))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/thing", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(404);
    });

    it("falls through to hono's 404 when no route matches", async () => {
        expect.assertions(1);

        const worker = createWorker({
            httpRouter: honoApp((app) => app.get("/known", () => new Response("ok"))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/missing"), {}, fakeContext);

        expect(res.status).toBe(404);
    });

    it("explicit routes win over the HTTP router", async () => {
        expect.assertions(2);

        const route = vi.fn<Route>(async () => new Response("explicit", { status: 200 }));
        const action = vi.fn<() => Response>(() => new Response("action"));

        const worker = createWorker({
            httpRouter: honoApp((app) => app.get("/x", action)),
            routes: { "/x": route },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/x"), {}, fakeContext);

        await expect(res.text()).resolves.toBe("explicit");
        expect(action).not.toHaveBeenCalled();
    });

    it("exposes ctx.cache on c.var.lunora.cache for HTTP action handlers", async () => {
        expect.assertions(4);

        const purgedTags: string[] = [];
        const invalidated: unknown[] = [];
        const fakeCacheContext: ExecutionContextLike = {
            ...fakeContext,
            cache: {
                invalidate: async (selector) => {
                    invalidated.push(selector);

                    return { errors: [], success: true };
                },
                purge: async (selector) => {
                    if (selector.tags) {
                        purgedTags.push(...selector.tags);
                    }

                    return { errors: [], success: true };
                },
            },
        };

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/purge", async (c) => {
                    await c.var.lunora.cache!.purge({ tags: ["products", "users"] });
                    await c.var.lunora.cache!.invalidate({ pathPrefixes: ["/blog/"], tags: ["posts"] });

                    return new Response("ok");
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/purge", { method: "POST" }), {}, fakeCacheContext);

        expect(res.status).toBe(200);
        await expect(res.text()).resolves.toBe("ok");
        expect(purgedTags).toEqual(["products", "users"]);
        expect(invalidated).toEqual([{ pathPrefixes: ["/blog/"], tags: ["posts"] }]);

        // Compile-time only: the Worker's own cache handle must stay assignable to the shape `ctx.cache` declares, which the fake above cannot check.
        expectTypeOf<CacheContext>().toExtend<WorkersCacheLike>();
    });

    it("the internal RPC path is never shadowed by a catch-all router", async () => {
        expect.assertions(3);

        const action = vi.fn<() => Response>(() => new Response("action"));

        const worker = createWorker({
            httpRouter: honoApp((app) => app.all("*", action)),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ args: {}, functionPath: "x:y" }), method: "POST" }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(200);
        expect(action).not.toHaveBeenCalled();
        expect(shard.calls).toHaveLength(1);
    });
});

describe("composeWorker — meta-framework composition (PLAN4 §2.2)", () => {
    let shard: ShardSpy;

    beforeEach(() => {
        shard = createShardSpy();
    });

    it("routes /_lunora/* to Lunora rather than the httpRouter", async () => {
        expect.assertions(3);

        const ssr = vi.fn<() => Response>(() => new Response("ssr"));

        const worker = composeWorker({
            httpRouter: honoApp((app) => app.all("*", ssr)),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ args: {}, functionPath: "x:y" }), method: "POST" }),
            {},
            fakeContext,
        );

        expect(res.status).toBe(200);
        expect(ssr).not.toHaveBeenCalled();
        expect(shard.calls).toHaveLength(1);
    });

    it("falls through a non-reserved path to the httpRouter SSR handler", async () => {
        expect.assertions(3);

        const worker = composeWorker({
            httpRouter: honoApp((app) => app.get("/about", () => new Response("rendered", { status: 200 }))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/about"), {}, fakeContext);

        expect(res.status).toBe(200);
        await expect(res.text()).resolves.toBe("rendered");
        expect(shard.calls).toHaveLength(0);
    });

    it("isolates a throwing SSR render as a 500 while /_lunora/* stays serviceable", async () => {
        expect.assertions(4);

        // Swallow the expected server-side log so the deliberate throw doesn't
        // spam the test output.
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

        const worker = composeWorker({
            httpRouter: honoApp((app) =>
                app.get("/boom", () => {
                    throw new Error("SSR render exploded");
                }),
            ),
            shardDO: shard.namespace,
        });

        // A throwing SSR render is contained at the seam and surfaced as a 500 —
        // the raw message is never echoed to the client.
        const ssrRes = await worker.fetch(new Request("https://app.example/boom"), {}, fakeContext);

        expect(ssrRes.status).toBe(500);
        await expect(ssrRes.text()).resolves.not.toContain("SSR render exploded");

        // The SAME worker still services the realtime plane: a subsequent
        // /_lunora/rpc request forwards to the shard and succeeds.
        const rpcRes = await worker.fetch(
            new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ args: {}, functionPath: "x:y" }), method: "POST" }),
            {},
            fakeContext,
        );

        expect(rpcRes.status).toBe(200);
        expect(shard.calls).toHaveLength(1);

        errorSpy.mockRestore();
    });
});

describe("createLunoraHandler — framework-neutral mount seam", () => {
    let shard: ShardSpy;

    beforeEach(() => {
        shard = createShardSpy();
    });

    it("defaults shardDO to env.SHARD and forwards /_lunora/rpc", async () => {
        expect.assertions(2);

        const handler = createLunoraHandler();

        const res = await handler(
            new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ args: {}, functionPath: "x:y" }), method: "POST" }),
            { SHARD: shard.namespace },
            fakeContext,
        );

        expect(res.status).toBe(200);
        expect(shard.calls).toHaveLength(1);
    });

    it("honours an explicit shardDO over env.SHARD", async () => {
        expect.assertions(2);

        const ignored = createShardSpy();
        const handler = createLunoraHandler({ shardDO: shard.namespace });

        const res = await handler(
            new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ args: {}, functionPath: "x:y" }), method: "POST" }),
            { SHARD: ignored.namespace },
            fakeContext,
        );

        expect(res.status).toBe(200);
        expect(ignored.calls).toHaveLength(0);
    });

    it("supports an (env) => options factory", async () => {
        expect.assertions(1);

        const handler = createLunoraHandler((env) => {
            return { shardDO: (env as { CUSTOM: ShardNamespaceLike }).CUSTOM };
        });

        const res = await handler(
            new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ args: {}, functionPath: "x:y" }), method: "POST" }),
            { CUSTOM: shard.namespace },
            fakeContext,
        );

        expect(res.status).toBe(200);
    });

    it("reads a swapped authorizeShard from the factory's options on the next request", async () => {
        expect.assertions(2);

        const options: { authorizeShard: () => boolean; shardDO: ShardNamespaceLike } = { authorizeShard: () => true, shardDO: shard.namespace };
        const handler = createLunoraHandler(() => options);
        const env = {};
        const call = async (): Promise<Response> =>
            handler(
                new Request("https://app.example/_lunora/rpc", {
                    body: JSON.stringify({ args: {}, functionPath: "x:y", shardKey: "channel-42" }),
                    method: "POST",
                }),
                env,
                fakeContext,
            );

        await expect(call()).resolves.toHaveProperty("status", 200);

        options.authorizeShard = () => false;

        await expect(call()).resolves.toHaveProperty("status", 403);
    });

    it("calls the options factory once per env object, not once per request", async () => {
        expect.assertions(2);

        const factory = vi.fn<(env: unknown) => { shardDO: ShardNamespaceLike }>(() => {
            return { shardDO: shard.namespace };
        });
        const handler = createLunoraHandler(factory);
        const rpc = (): Request => new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ args: {}, functionPath: "x:y" }), method: "POST" });
        const env = {};

        await handler(rpc(), env, fakeContext);
        await handler(rpc(), env, fakeContext);

        expect(factory).toHaveBeenCalledTimes(1);

        await handler(rpc(), {}, fakeContext);

        expect(factory).toHaveBeenCalledTimes(2);
    });

    it("defaults the ExecutionContext when the host omits one", async () => {
        expect.assertions(1);

        const handler = createLunoraHandler({ shardDO: shard.namespace });

        const res = await handler(
            new Request("https://app.example/_lunora/rpc", { body: JSON.stringify({ args: {}, functionPath: "x:y" }), method: "POST" }),
            {},
        );

        expect(res.status).toBe(200);
    });

    it("throws a clear error when no shard namespace resolves", () => {
        expect.assertions(1);

        const handler = createLunoraHandler();

        expect(() => handler(new Request("https://app.example/_lunora/rpc", { method: "POST" }), {})).toThrow(/no shard Durable Object namespace/);
    });
});

describe("createWorker auth-metrics instrumentation (PLAN3 §2.3)", () => {
    let shard: ShardSpy;
    /** Captures `waitUntil` promises so the test can await the fire-and-forget recording. */
    let deferred: Promise<unknown>[];
    let collectingContext: ExecutionContextLike;

    beforeEach(() => {
        shard = createShardSpy();
        deferred = [];
        collectingContext = {
            passThroughOnException: () => undefined,
            waitUntil: (promise) => {
                deferred.push(promise);
            },
        };
    });

    it("records a `fail` event when an auth sign-in route answers with status >= 400", async () => {
        expect.assertions(3);

        const authHandler = vi.fn<(request: Request) => Promise<Response>>(async () => new Response("nope", { status: 401 }));

        const worker = createWorker({ adminToken: "s3cret", authHandler, shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/api/auth/sign-in/email", { method: "POST" }), {}, collectingContext);

        expect(res.status).toBe(401);

        // Drain the fire-and-forget recording.
        await Promise.all(deferred);

        const recordCall = shard.calls.find((c) => c.request.url.endsWith("/rpc"));

        expect(recordCall).toBeDefined();

        const body = await recordCall!.request.json<{ args: { outcome: string }; functionPath: string }>();

        expect(body).toEqual({ args: { outcome: "fail" }, functionPath: "__lunora_admin__:recordAuthEvent" });
    });

    it("records an `ok` event for a successful sign-up attempt", async () => {
        expect.assertions(1);

        const authHandler = vi.fn<(request: Request) => Promise<Response>>(async () => new Response("ok", { status: 200 }));

        const worker = createWorker({ adminToken: "s3cret", authHandler, shardDO: shard.namespace });

        await worker.fetch(new Request("https://app.example/api/auth/sign-up/email", { method: "POST" }), {}, collectingContext);
        await Promise.all(deferred);

        const recordCall = shard.calls.find((c) => c.request.url.endsWith("/rpc"));
        const body = await recordCall!.request.json<{ args: { outcome: string } }>();

        expect(body.args.outcome).toBe("ok");
    });

    it("hands the authHandler the execution context, so a Worker-scoped Access identity is readable from it", async () => {
        expect.assertions(1);

        const authHandler = vi.fn<(request: Request, context: unknown) => Promise<Response>>(async () => new Response("ok", { status: 200 }));

        const worker = createWorker({ adminToken: "s3cret", authHandler, shardDO: shard.namespace });

        await worker.fetch(new Request("https://app.example/api/auth/get-session"), {}, collectingContext);

        expect(authHandler.mock.calls.at(0)?.[1]).toBe(collectingContext);
    });

    it("applies the shared 1 MiB body cap to `/api/auth/*`, so the docs cannot claim a bypass", async () => {
        expect.assertions(2);

        const authHandler = vi.fn<(request: Request) => Promise<Response>>(async () => new Response("ok", { status: 200 }));

        const worker = createWorker({ adminToken: "s3cret", authHandler, shardDO: shard.namespace });

        // The pre-check reads `content-length` only, so no body is needed to trip it.
        const res = await worker.fetch(
            new Request("https://app.example/api/auth/scim/v2/Bulk", { headers: { "content-length": String(2 * 1024 * 1024) }, method: "POST" }),
            {},
            collectingContext,
        );

        expect(res.status).toBe(413);
        // Rejected BEFORE dispatch, so better-auth never sees the request.
        expect(authHandler).not.toHaveBeenCalled();
    });

    it("caps a chunked `/api/auth/*` body with no Content-Length at 1 MiB while it streams", async () => {
        expect.assertions(2);

        let bytesSeen = 0;
        const authHandler = vi.fn<(request: Request) => Promise<Response>>(async (request) => {
            const reader = request.body!.getReader();

            try {
                while (true) {
                    // eslint-disable-next-line no-await-in-loop -- sequential stream read
                    const { done, value } = await reader.read();

                    if (done) {
                        break;
                    }

                    bytesSeen += value.byteLength;
                }
            } catch {
                // A handler that swallows the read error and answers anyway must not win.
            }

            return new Response("ok", { status: 200 });
        });
        const worker = createWorker({ authHandler, shardDO: shard.namespace });
        const chunk = new Uint8Array(64 * 1024).fill(0x61);
        let sent = 0;
        // 48 × 64 KiB = 3 MiB, streamed with no Content-Length.
        const body = new ReadableStream<Uint8Array>({
            pull: (controller) => {
                if (sent < 48) {
                    sent += 1;
                    controller.enqueue(chunk);
                } else {
                    controller.close();
                }
            },
        });

        const res = await worker.fetch(
            new Request("https://app.example/api/auth/sign-in/email", { body, duplex: "half", method: "POST" } as RequestInit),
            {},
            collectingContext,
        );

        expect(bytesSeen).toBeLessThanOrEqual(1_048_576);
        expect(res.status).toBe(413);
    });

    it("leaves the body readable for later routing when the auth handler declines without reading it", async () => {
        expect.assertions(2);

        const authHandler = vi.fn<(request: Request) => Promise<Response | undefined>>(async () => undefined);
        const worker = createWorker({
            authHandler,
            routes: { "POST /api/auth/custom": async (request: Request) => new Response(await request.text()) },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/api/auth/custom", { body: "hello", method: "POST" }), {}, collectingContext);

        expect(res.status).toBe(200);
        await expect(res.text()).resolves.toBe("hello");
    });

    it("hands a normal sign-in body to the auth handler intact, with method, URL and headers preserved", async () => {
        expect.assertions(2);

        const authHandler = vi.fn<(request: Request) => Promise<Response>>(async (request) =>
            Response.json({ body: await request.json(), contentType: request.headers.get("content-type"), method: request.method, url: request.url }),
        );
        const worker = createWorker({ authHandler, shardDO: shard.namespace });
        const payload = { email: "a@example.com", password: "hunter22" };

        const res = await worker.fetch(
            new Request("https://app.example/api/auth/sign-in/email", {
                body: JSON.stringify(payload),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
            {},
            collectingContext,
        );

        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toStrictEqual({
            body: payload,
            contentType: "application/json",
            method: "POST",
            url: "https://app.example/api/auth/sign-in/email",
        });
    });

    it("does NOT record for a non-attempt auth route (get-session)", async () => {
        expect.assertions(2);

        const authHandler = vi.fn<(request: Request) => Promise<Response>>(async () => new Response("session", { status: 200 }));

        const worker = createWorker({ adminToken: "s3cret", authHandler, shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/api/auth/get-session", { method: "GET" }), {}, collectingContext);
        await Promise.all(deferred);

        expect(res.status).toBe(200);
        // No recording fired — get-session is not an attempt.
        expect(shard.calls.filter((c) => c.request.url.endsWith("/rpc"))).toHaveLength(0);
    });

    it("skips recording silently when no admin token is configured", async () => {
        expect.assertions(2);

        const authHandler = vi.fn<(request: Request) => Promise<Response>>(async () => new Response("nope", { status: 403 }));

        const worker = createWorker({ authHandler, shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/api/auth/callback/github", { method: "GET" }), {}, collectingContext);
        await Promise.all(deferred);

        expect(res.status).toBe(403);
        expect(shard.calls.filter((c) => c.request.url.endsWith("/rpc"))).toHaveLength(0);
    });

    it("falls through to normal routing when the auth handler returns undefined", async () => {
        expect.assertions(2);

        const authHandler = vi.fn<(request: Request) => Promise<Response | undefined>>(async () => undefined);

        const worker = createWorker({ adminToken: "s3cret", authHandler, shardDO: shard.namespace });

        const res = await worker.fetch(new Request("https://app.example/nope", { method: "GET" }), {}, collectingContext);

        expect(res.status).toBe(404);
        expect(authHandler).toHaveBeenCalledTimes(1);
    });
});

describe("createWorker — relay-tier routing (plan 075 Phase 2)", () => {
    interface Forward {
        binding: null | string;
        name: string;
        system: null | string;
        userId: null | string;
    }

    const routingNamespace = (relayCount: number, forwards: Forward[]): ShardNamespaceLike => {
        return {
            get: (id) => {
                const name = (id as { __name: string }).__name;

                return {
                    fetch: async (request: Request) => {
                        if (new URL(request.url).pathname === "/_lunora/route") {
                            return Response.json({ relayCount }, { headers: { "content-type": "application/json" } });
                        }

                        forwards.push({
                            binding: request.headers.get("x-lunora-shard-binding"),
                            name,
                            system: request.headers.get("x-lunora-system"),
                            userId: request.headers.get("x-lunora-userid"),
                        });

                        return new Response(null, { status: 101 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
    };

    const upgrade = (shardKey: string): Request => new Request(`https://app.example/_lunora/ws?shard=${shardKey}`, { headers: { Upgrade: "websocket" } });

    it("routes a new WS connection on a promoted shard to one of its relays", async () => {
        expect.assertions(3);

        const forwards: Forward[] = [];
        const namespace = routingNamespace(2, forwards);
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: namespace });

        await worker.fetch(upgrade("promoted-a"), { SHARD: namespace }, fakeContext);

        expect(forwards).toHaveLength(1);
        expect(forwards[0]?.name).toMatch(/^promoted-a::relay::[01]$/u); // routed to a relay
        expect(forwards[0]?.binding).toBe("SHARD"); // told the DO its namespace binding
    });

    it("keeps a defineWebSocket route upgrade on the owner, since its handler writes through the shard that accepted it", async () => {
        expect.assertions(2);

        const forwards: Forward[] = [];
        const namespace = routingNamespace(2, forwards);
        const route = {
            args: {},
            auth: false,
            handler: () => undefined,
            kind: "mutation",
            lifecycle: "socket",
            socketPath: "/chat",
            visibility: "internal",
        };
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, functions: { "sockets:chat": route } as never, shardDO: namespace });

        await worker.fetch(
            new Request("https://app.example/chat?shard=promoted-route", { headers: { Upgrade: "websocket" } }),
            { SHARD: namespace },
            fakeContext,
        );

        // The owner serves the route; no relay is probed or chosen for it.
        expect(forwards).toHaveLength(1);
        expect(forwards[0]?.name).toBe("promoted-route");
    });

    it("spreads connections across the relay set and hints the client's region", async () => {
        expect.assertions(3);

        const placements: unknown[] = [];
        const forwards: Forward[] = [];
        const base = routingNamespace(4, forwards);
        const namespace: ShardNamespaceLike = {
            ...base,
            get: (id, options) => {
                placements.push(options);

                return base.get(id);
            },
        };
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: namespace });
        const fromParis = (): Request => Object.assign(upgrade("promoted-r"), { cf: { continent: "EU", longitude: "2.35" } });

        // Enough connections that a spread over four relays is overwhelmingly
        // likely to touch more than one — the point being that a whole region
        // must NOT collapse onto a single relay, which is the wall promotion
        // exists to escape.
        for (let attempt = 0; attempt < 40; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential upgrades: each one's routing decision is what is under test
            await worker.fetch(fromParis(), { SHARD: namespace }, fakeContext);
        }

        expect(new Set(forwards.map((forward) => forward.name)).size).toBeGreaterThan(1);
        expect(forwards.every((forward) => /^promoted-r::relay::[0-3]$/u.test(forward.name))).toBe(true);
        // Every relay is nonetheless CREATED in the caller's region — that is
        // what puts the socket near the client without pinning load.
        expect(placements).toContainEqual({ locationHint: "weur" });
    });

    it("keeps a new WS connection on the owner when the shard is not promoted", async () => {
        expect.assertions(2);

        const forwards: Forward[] = [];
        const namespace = routingNamespace(0, forwards);
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: namespace });

        await worker.fetch(upgrade("cold-b"), { SHARD: namespace }, fakeContext);

        expect(forwards).toHaveLength(1);
        expect(forwards[0]?.name).toBe("cold-b"); // owner-served
    });

    it("ignores a client's rooms=1 hint: a forged hint on an ordinary promoted shard still takes a relay", async () => {
        expect.assertions(2);

        const forwards: Forward[] = [];
        const namespace = routingNamespace(2, forwards);
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: namespace });
        const forged = new Request("https://app.example/_lunora/ws?shard=promoted-plain&rooms=1", { headers: { Upgrade: "websocket" } });

        await worker.fetch(forged, { SHARD: namespace }, fakeContext);

        // The shard declares no rooms, so the client's hint cannot pull the socket onto the owner.
        expect(forwards).toHaveLength(1);
        expect(forwards[0]?.name).toMatch(/^promoted-plain::relay::[01]$/u);
    });

    it("routes a shard that declares rooms through its relays too: the relay forwards the room to the owner", async () => {
        expect.assertions(2);

        const forwards: Forward[] = [];
        const namespace = routingNamespace(2, forwards);
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: namespace });

        await worker.fetch(upgrade("promoted-room"), { SHARD: namespace }, fakeContext);

        expect(forwards).toHaveLength(1);
        expect(forwards[0]?.name).toMatch(/^promoted-room::relay::[01]$/u);
    });

    it("stays owner-served when the namespace binding can't be found (relay tier inert)", async () => {
        expect.assertions(2);

        const forwards: Forward[] = [];
        const namespace = routingNamespace(2, forwards);
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: namespace });

        // `env` does not expose the namespace → no binding → no probe, no relay routing.
        await worker.fetch(upgrade("cold-c"), {}, fakeContext);

        expect(forwards[0]?.name).toBe("cold-c");
        expect(forwards[0]?.binding).toBeNull();
    });

    it("strips forged x-lunora-* headers from the upgrade before forwarding to the DO", async () => {
        expect.assertions(4);

        const forwards: Forward[] = [];
        const namespace = routingNamespace(2, forwards);
        const worker = createWorker({ allowUnauthenticatedShardAccess: true, shardDO: namespace });

        // Attacker forges control headers on the WS upgrade. With `env` not exposing
        // the namespace, `resolveShardBindingName` returns undefined, so the forged
        // `x-lunora-shard-binding` is never overwritten — it must be *stripped*
        // instead, along with the forged `x-lunora-system`/`x-lunora-userid`.
        const forged = new Request("https://app.example/_lunora/ws?shard=forged-d", {
            headers: {
                Upgrade: "websocket",
                "x-lunora-shard-binding": "EVIL",
                "x-lunora-system": "1",
                "x-lunora-userid": "attacker",
            },
        });

        await worker.fetch(forged, {}, fakeContext);

        expect(forwards).toHaveLength(1);
        expect(forwards[0]?.binding).toBeNull(); // forged "EVIL" stripped, no binding resolved to re-set it
        expect(forwards[0]?.system).toBeNull(); // forged x-lunora-system stripped
        expect(forwards[0]?.userId).toBeNull(); // forged x-lunora-userid stripped (anonymous upgrade)
    });
});

describe("createWorker — voice-session upgrade", () => {
    /** Records the `x-lunora-*` headers the voice DO actually receives. */
    const voiceNamespace = (seen: { headers: string[]; name: string }[]): ShardNamespaceLike => {
        return {
            get: (id) => {
                const name = (id as { __name: string }).__name;

                return {
                    fetch: async (request: Request) => {
                        seen.push({ headers: [...request.headers.keys()].filter((key) => key.startsWith("x-lunora-")), name });

                        return new Response(null, { status: 101 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
    };

    it("strips every forged x-lunora-* header from the voice upgrade before forwarding", async () => {
        expect.assertions(2);

        const seen: { headers: string[]; name: string }[] = [];
        const namespace = voiceNamespace(seen);
        const worker = createWorker({
            allowUnauthenticatedShardAccess: true,
            shardDO: namespace,
            voiceAgents: { support: namespace },
        });

        // Six forged headers, not three: a strip that deletes from a LIVE `Headers`
        // iterator skips every second entry, and because iteration is sorted the
        // attacker picks which one survives by padding with decoys. The decoys are
        // named so `x-lunora-system` — the trusted-server-dispatch flag — is one of
        // the survivors under the broken loop.
        const forged = new Request("https://app.example/_lunora/voice/support?threadKey=t1", {
            headers: {
                Upgrade: "websocket",
                "x-lunora-aaa": "1",
                "x-lunora-bbb": "1",
                "x-lunora-ccc": "1",
                "x-lunora-ddd": "1",
                "x-lunora-shard-binding": "EVIL",
                "x-lunora-system": "1",
            },
        });

        await worker.fetch(forged, {}, fakeContext);

        expect(seen).toHaveLength(1);
        // Anonymous upgrade: nothing server-minted is re-set, so NOTHING may survive.
        expect(seen[0]?.headers).toStrictEqual([]);
    });

    it("routes the voice session through the jurisdiction-pinned namespace", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const pinnedTo: string[] = [];
        const view = (label: string): ShardNamespaceLike => {
            return {
                get: () => {
                    return {
                        fetch: async () => {
                            log.push(label);

                            return new Response(null, { status: 200 });
                        },
                    };
                },
                idFromName: (name) => name,
            };
        };
        const recording = (agent: string): ShardNamespaceLike => {
            return {
                ...view(`${agent}:UNPINNED`),
                jurisdiction: (jurisdiction) => {
                    pinnedTo.push(`${agent}:${jurisdiction}`);

                    return view(`${agent}:PINNED`);
                },
            };
        };
        const worker = createWorker({
            allowUnauthenticatedShardAccess: true,
            jurisdiction: "eu",
            shardDO: recording("shard"),
            voiceAgents: { sales: recording("sales"), support: recording("support") },
        });

        await worker.fetch(new Request("https://app.example/_lunora/voice/support?threadKey=t1", { headers: { Upgrade: "websocket" } }), {}, fakeContext);
        await worker.fetch(new Request("https://app.example/_lunora/voice/sales?threadKey=t2", { headers: { Upgrade: "websocket" } }), {}, fakeContext);

        expect(pinnedTo).toStrictEqual(["shard:eu", "sales:eu", "support:eu"]);
        expect(log).toStrictEqual(["support:PINNED", "sales:PINNED"]);
    });

    it("fails closed when a voice namespace cannot express the jurisdiction", () => {
        expect.assertions(1);

        const pinnable: ShardNamespaceLike = {
            get: () => {
                return { fetch: async () => new Response(null) };
            },
            idFromName: (name) => name,
        };

        expect(() =>
            createWorker({
                jurisdiction: "eu",
                shardDO: { ...pinnable, jurisdiction: () => pinnable },
                voiceAgents: { support: pinnable },
            }),
        ).toThrow('does not support jurisdiction("eu")');
    });
});

describe("withFrameworkWorker — `scheduled` ownership", () => {
    /**
     * The exact shape codegen commits: `_generated/app.ts` passes
     * `cronJobs: LUNORA_CRONS` unconditionally, and `_generated/crons.ts` exports
     * `{}` for an app that declares no cron. Written as the generated literal (not
     * a hand-built options object) because a hand-built one omits `cronJobs`
     * entirely, which is the only case the presence check ever got right.
     */
    const generatedCronFreeOptions = { cronJobs: {}, crons: {} };

    const hostWith = (scheduled: () => Promise<void>): HttpRouterLike & { scheduled: () => Promise<void> } => {
        return { fetch: () => new Response("ssr"), scheduled };
    };

    it("builds one worker per env object across every entry point", async () => {
        expect.assertions(2);

        const shard = createShardSpy();
        const factory = vi.fn<(env: unknown) => FrameworkWorkerOptions>(() => {
            return { ...generatedCronFreeOptions, shardDO: shard.namespace };
        });
        const worker = withFrameworkWorker(
            hostWith(async () => undefined),
            factory,
        );
        const env = {};

        await worker.fetch(new Request("https://app.example/page"), env, fakeContext);
        await worker.fetch(new Request("https://app.example/page"), env, fakeContext);
        await worker.scheduled({ cron: "0 3 * * *", scheduledTime: 0 }, env, fakeContext);

        expect(factory).toHaveBeenCalledTimes(1);

        await worker.fetch(new Request("https://app.example/page"), {}, fakeContext);

        expect(factory).toHaveBeenCalledTimes(2);
    });

    it("keeps the framework host's scheduled when the generated cron registry is empty", async () => {
        expect.assertions(2);

        const shard = createShardSpy();
        const hostScheduled = vi.fn<() => Promise<void>>(async () => undefined);

        const worker = withFrameworkWorker(hostWith(hostScheduled), { ...generatedCronFreeOptions, shardDO: shard.namespace });

        await worker.scheduled({ cron: "0 3 * * *", scheduledTime: 0 }, {}, fakeContext);

        expect(hostScheduled).toHaveBeenCalledTimes(1);
        expect(shard.calls).toHaveLength(0);
    });

    it("takes scheduled over from the host once Lunora owns a cron surface", async () => {
        expect.assertions(1);

        const shard = createShardSpy();
        const hostScheduled = vi.fn<() => Promise<void>>(async () => undefined);

        const worker = withFrameworkWorker(hostWith(hostScheduled), {
            cronJobs: { "0 3 * * *": [{ args: {}, functionPath: "presence:clear", name: "clear presence" }] },
            shardDO: shard.namespace,
        });

        await worker.scheduled({ cron: "0 3 * * *", scheduledTime: 0 }, {}, fakeContext);

        expect(hostScheduled).not.toHaveBeenCalled();
    });

    it("takes scheduled over for a backupCron even with no cron jobs", async () => {
        expect.assertions(1);

        const shard = createShardSpy();
        const hostScheduled = vi.fn<() => Promise<void>>(async () => undefined);

        const worker = withFrameworkWorker(hostWith(hostScheduled), { ...generatedCronFreeOptions, backupCron: "0 3 * * *", shardDO: shard.namespace });

        await worker.scheduled({ cron: "0 3 * * *", scheduledTime: 0 }, {}, fakeContext);

        expect(hostScheduled).not.toHaveBeenCalled();
    });
});

describe("createWorker — auth discovery fallback (plan 461 B)", () => {
    const PRM_PATH = "/.well-known/oauth-protected-resource/mcp";

    let shard: ShardSpy;

    beforeEach(() => {
        shard = createShardSpy();
    });

    /** A discovery handler that owns exactly {@link PRM_PATH}, the way `@lunora/auth`'s does. */
    const discoveryHandler = () =>
        vi.fn<(request: Request) => Promise<Response | undefined>>(async (request) =>
            new URL(request.url).pathname === PRM_PATH ? Response.json({ resource: "https://app.example/mcp" }) : undefined,
        );

    it("serves the document when no httpRouter is configured", async () => {
        expect.assertions(2);

        const authDiscoveryHandler = discoveryHandler();
        const worker = createWorker({ authDiscoveryHandler, shardDO: shard.namespace });

        const res = await worker.fetch(new Request(`https://app.example${PRM_PATH}`), {}, fakeContext);

        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toStrictEqual({ resource: "https://app.example/mcp" });
    });

    it("serves the document once the httpRouter answers 404", async () => {
        expect.assertions(1);

        const worker = createWorker({
            authDiscoveryHandler: discoveryHandler(),
            httpRouter: honoApp((app) => app.get("/about", () => new Response("about"))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request(`https://app.example${PRM_PATH}`), {}, fakeContext);

        expect(res.status).toBe(200);
    });

    // Option (b) of the plan: an app that already routes the path keeps it.
    it("lets an httpRouter route at the same path win, without consulting the handler", async () => {
        expect.assertions(3);

        const authDiscoveryHandler = discoveryHandler();
        const worker = createWorker({
            authDiscoveryHandler,
            httpRouter: honoApp((app) => app.get(PRM_PATH, () => new Response("app's own", { status: 200 }))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request(`https://app.example${PRM_PATH}`), {}, fakeContext);

        expect(res.status).toBe(200);
        await expect(res.text()).resolves.toBe("app's own");
        expect(authDiscoveryHandler).not.toHaveBeenCalled();
    });

    it("lets an explicit route at the same path win", async () => {
        expect.assertions(2);

        const authDiscoveryHandler = discoveryHandler();
        const worker = createWorker({
            authDiscoveryHandler,
            routes: { [`GET ${PRM_PATH}`]: async () => new Response("explicit") },
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request(`https://app.example${PRM_PATH}`), {}, fakeContext);

        await expect(res.text()).resolves.toBe("explicit");
        expect(authDiscoveryHandler).not.toHaveBeenCalled();
    });

    it("keeps the router's own 404 for a path the handler does not own", async () => {
        expect.assertions(2);

        const worker = createWorker({
            authDiscoveryHandler: discoveryHandler(),
            httpRouter: honoApp((app) => app.notFound(() => new Response("app 404 page", { status: 404 }))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/.well-known/security.txt"), {}, fakeContext);

        expect(res.status).toBe(404);
        await expect(res.text()).resolves.toBe("app 404 page");
    });
});

describe("createWorker — live streams and socket paths", () => {
    let shard: ShardSpy;

    beforeEach(() => {
        shard = createShardSpy();
    });

    it("refuses a client-named shard whose key carries a reserved relay infix, before any forward", async () => {
        expect.assertions(2);

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.get("/probe", async (c) => {
                    try {
                        await c.var.lunora.fetchShard("acme::relay::0", "/_lunora/live/connect", { method: "GET" });

                        return new Response("forwarded");
                    } catch {
                        return new Response("refused", { status: 403 });
                    }
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/probe"), {}, fakeContext);

        await expect(res.text()).resolves.toBe("refused");
        expect(shard.calls).toHaveLength(0);
    });

    it("strips a caller's x-lunora-* header from a shard forward, so an anonymous caller cannot forge identity", async () => {
        expect.assertions(2);

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.get("/probe", async (c) => {
                    await c.var.lunora.fetchShard("acme", "/_lunora/live/connect", {
                        headers: { "x-lunora-userid": "forged-admin", "x-lunora-system": "1", accept: "text/event-stream" },
                        method: "GET",
                    });

                    return new Response("ok");
                }),
            ),
            allowUnauthenticatedShardAccess: true,
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/probe"), {}, fakeContext);

        const forwarded = shard.calls[0]?.request;

        // The forged identity never reaches the shard; an ordinary header still does.
        expect(forwarded?.headers.get("x-lunora-userid")).toBeNull();
        expect(forwarded?.headers.get("accept")).toBe("text/event-stream");
    });

    it("forwards a live publish to the internal publish endpoint with its stream", async () => {
        expect.assertions(3);

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/post", async (c) => {
                    await c.var.lunora.live?.publish({ __lunoraLive: "posts", topic: "post:1" }, { event: "comment" });

                    return new Response("published");
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/post", { method: "POST" }), {}, fakeContext);
        const forwarded = shard.calls[0]?.request;
        const body = (await forwarded?.json()) as { stream: string; topic: string };

        expect(res.status).toBe(200);
        expect(new URL(forwarded?.url ?? "").pathname).toBe("/_lunora/live/publish");
        expect(body).toMatchObject({ stream: "posts", topic: "post:1" });
    });

    it("forwards a live revoke to the internal revoke endpoint with the stream, topic, user and reason, and resolves the shard's count", async () => {
        expect.assertions(4);

        shard.response = Response.json({ revoked: 3 });

        let ended: number | undefined;
        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/remove", async (c) => {
                    ended = await c.var.lunora.live?.revoke({ __lunoraLive: "posts", topic: "post:1" }, { reason: "removed", userId: "u1" });

                    return new Response("revoked");
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/remove", { method: "POST" }), {}, fakeContext);
        const forwarded = shard.calls[0]?.request;

        expect(res.status).toBe(200);
        expect(new URL(forwarded?.url ?? "").pathname).toBe("/_lunora/live/revoke");
        await expect(forwarded?.json()).resolves.toStrictEqual({ reason: "removed", stream: "posts", topic: "post:1", userId: "u1" });
        expect(ended).toBe(3);
    });

    it("throws the shard's refusal from live.revoke, so a revoke a relay did not confirm is not taken for a done one", async () => {
        expect.assertions(1);

        shard.response = Response.json({ error: { code: "LIVE_REVOKE_INCOMPLETE", message: "relay 1 did not confirm the live revoke" } }, { status: 502 });

        let thrown: unknown;
        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/remove", async (c) => {
                    try {
                        await c.var.lunora.live?.revoke({ __lunoraLive: "posts", topic: "post:1" }, { userId: "u1" });
                    } catch (error) {
                        thrown = error;
                    }

                    return new Response("done");
                }),
            ),
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/remove", { method: "POST" }), {}, fakeContext);

        expect(thrown).toMatchObject({ code: "LIVE_REVOKE_INCOMPLETE", status: 502 });
    });

    it("refuses ctx.live.revoke when the worker is built with liveStreams: false, before any forward", async () => {
        expect.assertions(2);

        let thrown: unknown;
        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/remove", async (c) => {
                    try {
                        await c.var.lunora.live?.revoke({ __lunoraLive: "posts", topic: "post:1" }, { userId: "u1" });
                    } catch (error) {
                        thrown = error;
                    }

                    return new Response("done");
                }),
            ),
            liveStreams: false,
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/remove", { method: "POST" }), {}, fakeContext);

        expect(thrown).toMatchObject({ code: "LIVE_STREAMS_UNSUPPORTED", status: 501 });
        expect(shard.calls).toHaveLength(0);
    });

    it("refuses an HTTP action revoke on a non-default shard the caller may not address, before any forward", async () => {
        expect.assertions(2);

        let thrown: unknown;
        const worker = createWorker({
            authorizeShard: () => false,
            httpRouter: honoApp((app) =>
                app.post("/remove", async (c) => {
                    try {
                        await c.var.lunora.live?.revoke({ __lunoraLive: "posts", topic: "post:1" }, { shardKey: "victim-shard", userId: "u1" });
                    } catch (error) {
                        thrown = error;
                    }

                    return new Response("done");
                }),
            ),
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/remove", { method: "POST" }), {}, fakeContext);

        expect(thrown).toMatchObject({ code: "FORBIDDEN_SHARD", status: 403 });
        expect(shard.calls).toHaveLength(0);
    });

    it("hands a queue consumer a live revoke that forwards to the shard it names", async () => {
        expect.assertions(3);

        shard.response = Response.json({ revoked: 1 });

        let ended: number | undefined;
        const worker = createWorker({
            queue: async (_batch, _env, _context, _trigger, live) => {
                ended = await live.revoke({ __lunoraLive: "posts", topic: "post:1" }, { shardKey: "tenant-42", userId: "u1" });
            },
            shardDO: shard.namespace,
        });

        await worker.queue?.({ messages: [], queue: "removals" }, {}, fakeContext);

        expect(new URL(shard.calls[0]?.request.url ?? "").pathname).toBe("/_lunora/live/revoke");
        expect(shard.calls[0]?.shardKey).toBe("tenant-42");
        expect(ended).toBe(1);
    });

    it("refuses ctx.live.publish from the HTTP context when the worker is built with liveStreams: false", async () => {
        expect.assertions(3);

        // The publisher stays on the context, so a typed handler still runs; its publish rejects before any forward reaches a shard.
        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/publish", async (c) => {
                    try {
                        await c.var.lunora.live?.publish({ __lunoraLive: "posts", topic: "post:1" }, { event: "x" });

                        return new Response("published");
                    } catch (error) {
                        return Response.json({ code: (error as { code?: unknown }).code }, { status: 501 });
                    }
                }),
            ),
            liveStreams: false,
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/publish", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(501);
        await expect(res.json()).resolves.toStrictEqual({ code: "LIVE_STREAMS_UNSUPPORTED" });
        expect(shard.calls).toHaveLength(0);
    });

    it("throws from live.publish when the shard refuses the publish, instead of dropping it silently", async () => {
        expect.assertions(2);

        shard.response = Response.json({ error: { code: "PAYLOAD_TOO_LARGE" } }, { status: 413 });

        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/post", async (c) => {
                    try {
                        await c.var.lunora.live?.publish({ __lunoraLive: "posts", topic: "post:1" }, { big: true });

                        return new Response("published");
                    } catch {
                        return new Response("threw", { status: 500 });
                    }
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/post", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(500);
        await expect(res.text()).resolves.toBe("threw");
    });

    it("hands a queue consumer a live publisher that forwards to the shard, so its publish reaches subscribers", async () => {
        expect.assertions(3);

        const worker = createWorker({
            queue: async (_batch, _env, _context, _trigger, live) => {
                await live?.publish({ __lunoraLive: "posts", topic: "digest:1" }, { event: "ready" });
            },
            shardDO: shard.namespace,
        });

        await worker.queue?.({ messages: [], queue: "digest" }, {}, fakeContext);

        const forwarded = shard.calls[0]?.request;
        const body = (await forwarded?.json()) as { stream: string; topic: string };

        expect(shard.calls).toHaveLength(1);
        expect(new URL(forwarded?.url ?? "").pathname).toBe("/_lunora/live/publish");
        expect(body).toMatchObject({ stream: "posts", topic: "digest:1" });
    });

    it("lets a plain GET to a socket route's path reach the app router instead of failing with 426", async () => {
        expect.assertions(2);

        const worker = createWorker({
            functions: {
                "sockets:chat": { lifecycle: "socket", socketPath: "/chat" },
            } as unknown as NonNullable<Parameters<typeof createWorker>[0]>["functions"],
            httpRouter: honoApp((app) => app.get("/chat", () => new Response("the chat page", { status: 200 }))),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/chat"), {}, fakeContext);

        expect(res.status).toBe(200);
        await expect(res.text()).resolves.toBe("the chat page");
    });

    it("refuses a direct queue consumer's publish on a worker built with liveStreams: false, before any forward", async () => {
        expect.assertions(2);

        // A direct `queue` callback is handed the publisher as its fifth argument. With live streams off it must not reach a shard.
        let thrown: unknown;
        const worker = createWorker({
            liveStreams: false,
            queue: async (_batch, _env, _context, _trigger, live) => {
                try {
                    await live.publish({ __lunoraLive: "posts", topic: "digest:1" }, { event: "ready" });
                } catch (error) {
                    thrown = error;
                }
            },
            shardDO: shard.namespace,
        });

        await worker.queue?.({ messages: [], queue: "digest" }, {}, fakeContext);

        expect(thrown).toBeInstanceOf(Error);
        expect(shard.calls).toHaveLength(0);
    });

    it("refuses an HTTP action publish to a non-default shard the caller may not address, before any forward", async () => {
        expect.assertions(3);

        // `ctx.live.publish` names its shard from the request, so it must pass the
        // same `authorizeShard` gate `fetchShard` / `forShard` apply to that shard.
        // Without it a tenant's HTTP route could publish into another tenant's shard.
        let thrown: unknown;
        const worker = createWorker({
            authorizeShard: () => false,
            httpRouter: honoApp((app) =>
                app.post("/publish", async (c) => {
                    try {
                        await c.var.lunora.live?.publish({ __lunoraLive: "posts", topic: "post:1" }, { event: "x" }, { shardKey: "victim-shard" });
                    } catch (error) {
                        thrown = error;

                        return new Response("refused", { status: 403 });
                    }

                    return new Response("published");
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/publish", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(403);
        expect(thrown).toMatchObject({ code: "FORBIDDEN_SHARD", status: 403 });
        expect(shard.calls).toHaveLength(0);
    });

    it("forwards an HTTP action publish to a non-default shard the caller may address", async () => {
        expect.assertions(3);

        const authorizeShard = vi.fn<(input: { shardKey: string }) => boolean>(({ shardKey }) => shardKey === "tenant-42");
        const worker = createWorker({
            authorizeShard,
            httpRouter: honoApp((app) =>
                app.post("/publish", async (c) => {
                    await c.var.lunora.live?.publish({ __lunoraLive: "posts", topic: "post:1" }, { event: "x" }, { shardKey: "tenant-42" });

                    return new Response("published");
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/publish", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(200);
        expect(authorizeShard).toHaveBeenCalledWith(expect.objectContaining({ shardKey: "tenant-42" }));
        expect(shard.calls[0]?.shardKey).toBe("tenant-42");
    });

    it("does not gate an HTTP action publish to the default shard, matching fetchShard", async () => {
        expect.assertions(2);

        const authorizeShard = vi.fn<() => boolean>(() => false);
        const worker = createWorker({
            authorizeShard,
            httpRouter: honoApp((app) =>
                app.post("/publish", async (c) => {
                    await c.var.lunora.live?.publish({ __lunoraLive: "posts", topic: "post:1" }, { event: "x" }, { shardKey: "__root__" });

                    return new Response("published");
                }),
            ),
            shardDO: shard.namespace,
        });

        const res = await worker.fetch(new Request("https://app.example/publish", { method: "POST" }), {}, fakeContext);

        expect(res.status).toBe(200);
        expect(authorizeShard).not.toHaveBeenCalled();
    });

    it("does not subject a queue consumer's publish to the caller check, even to a shard the policy denies", async () => {
        expect.assertions(2);

        // Queue consumers are worker code with no HTTP caller: the shard is app-named,
        // so the per-caller `authorizeShard` policy does not apply to them.
        const authorizeShard = vi.fn<() => boolean>(() => false);
        const worker = createWorker({
            authorizeShard,
            queue: async (_batch, _env, _context, _trigger, live) => {
                await live?.publish({ __lunoraLive: "posts", topic: "digest:1" }, { event: "ready" }, { shardKey: "tenant-42" });
            },
            shardDO: shard.namespace,
        });

        await worker.queue?.({ messages: [], queue: "digest" }, {}, fakeContext);

        expect(shard.calls).toHaveLength(1);
        expect(authorizeShard).not.toHaveBeenCalled();
    });

    it.each([
        { code: "FORBIDDEN_TOPIC", message: "a room topic cannot be published to", status: 403 },
        { code: "PAYLOAD_TOO_LARGE", message: "a publish may be at most 1048576 bytes", status: 413 },
        { code: "BAD_REQUEST", message: "topic may be at most 512 characters", status: 400 },
    ])("rethrows the shard's $code refusal with its code, message and $status status", async ({ code, message, status }) => {
        expect.assertions(2);

        // The shard answers its own refusal as `{ error: { code, message } }` at its own status.
        // Flattening it to INTERNAL 500 made a room-topic 403 read as a server fault.
        shard.response = Response.json({ error: { code, message } }, { status });

        let thrown: unknown;
        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/post", async (c) => {
                    try {
                        await c.var.lunora.live?.publish({ __lunoraLive: "posts", topic: "post:1" }, { big: true });
                    } catch (error) {
                        thrown = error;
                    }

                    return new Response("done");
                }),
            ),
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/post", { method: "POST" }), {}, fakeContext);

        expect(thrown).toMatchObject({ code, message, status });
        expect(thrown).toBeInstanceOf(LunoraError);
    });

    it.each([
        { status: 429, body: "<html>rate limited by the platform</html>" },
        { status: 502, body: "<html>upstream gateway down</html>" },
    ])("keeps INTERNAL but uses the HTTP $status when the shard's refusal body cannot be parsed", async ({ status, body }) => {
        expect.assertions(2);

        // A platform HTML page is not the shard's error shape, but its status still says what went wrong.
        shard.response = new Response(body, { status });

        let thrown: unknown;
        const worker = createWorker({
            httpRouter: honoApp((app) =>
                app.post("/post", async (c) => {
                    try {
                        await c.var.lunora.live?.publish({ __lunoraLive: "posts", topic: "post:1" }, { big: true });
                    } catch (error) {
                        thrown = error;
                    }

                    return new Response("done");
                }),
            ),
            shardDO: shard.namespace,
        });

        await worker.fetch(new Request("https://app.example/post", { method: "POST" }), {}, fakeContext);

        expect(thrown).toMatchObject({ code: "INTERNAL", status });
        expect(thrown).toBeInstanceOf(LunoraError);
    });
});
