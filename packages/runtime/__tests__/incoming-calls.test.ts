/**
 * The callee side of a service call: a signed call token names the calling app, a token that does not verify
 * refuses the whole request, and a verified one runs with no user (its cookie, bearer and replay headers are
 * dropped and the identity resolver is never consulted).
 *
 * Every refusal case signs with the REAL key and a correct token except for the one thing under test, so only
 * the check named in the test title can be what turns it away.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { toBase64Url } from "../../../shared/base64";
import type { CallTokenClaims } from "../../../shared/service-call-token";
import {
    CALL_TOKEN_HEADER,
    CALL_TOKEN_TYPE,
    CALLER_HEADER,
    decodeCallerHeader,
    encodeCallerHeader,
    generateServiceKeyPair,
    importSigningKey,
    mintTokenId,
    signCallToken,
} from "../../../shared/service-call-token";
import type { ExecutionContextLike, HttpActionContext, WorkerOptions } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import type { ShardNamespaceLike } from "../src/resolve-shard";

const fakeContext: ExecutionContextLike = {
    passThroughOnException: () => undefined,
    waitUntil: () => undefined,
};

const encoder = new TextEncoder();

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

interface KeyPair {
    privateKey: string;
    publicKey: string;
}

let pair: KeyPair;
let otherPair: KeyPair;

const nowSeconds = (): number => Math.floor(Date.now() / 1000);

const claimsFor = (overrides: Partial<CallTokenClaims> = {}): CallTokenClaims => {
    const iat = nowSeconds();

    return { aud: "billing", dep: 1, exp: iat + 30, iat, iss: "dashboard", jti: mintTokenId(), mth: "POST", pth: "/_lunora/rpc", ...overrides };
};

const tokenFor = (overrides: Partial<CallTokenClaims> = {}, signer?: KeyPair): Promise<string> =>
    signCallToken((signer ?? pair).privateKey, "k1", claimsFor(overrides));

/** Sign a header that is wrong in one way, with the real key. */
const forgeHeader = async (header: Record<string, unknown>): Promise<string> => {
    const signingInput = `${toBase64Url(encoder.encode(JSON.stringify(header)))}.${toBase64Url(encoder.encode(JSON.stringify(claimsFor())))}`;
    const signature = await crypto.subtle.sign({ name: "Ed25519" }, await importSigningKey(pair.privateKey), encoder.encode(signingInput));

    return `${signingInput}.${toBase64Url(new Uint8Array(signature))}`;
};

type KeyList = Record<string, { key: string; kid: string }[]>;

/** The callee's env: the accepted callers' public keys, as the JSON var a deploy sets (the dashboard's, unless told otherwise). */
const environment = (keys?: KeyList | string): Record<string, unknown> => {
    const list = keys ?? { dashboard: [{ key: pair.publicKey, kid: "k1" }] };

    return { LUNORA_SERVICE_CALLER_KEYS: typeof list === "string" ? list : JSON.stringify(list) };
};

const rpc = (token: string | undefined, headers: Record<string, string> = {}, path = "/_lunora/rpc"): Request =>
    new Request(`https://billing.example${path}`, {
        body: JSON.stringify(
            path === "/_lunora/rpc-batch" ? { calls: [{ args: {}, functionPath: "invoices:list" }] } : { args: {}, functionPath: "invoices:list" },
        ),
        headers: { origin: "https://billing.example", ...(token === undefined ? {} : { [CALL_TOKEN_HEADER]: token }), ...headers },
        method: "POST",
    });

interface Harness {
    readonly resolved: string[];
    readonly seen: Request[];
    readonly worker: ReturnType<typeof createWorker>;
}

const harness = (options: Partial<WorkerOptions> = {}): Harness => {
    const shard = createShardSpy();
    const resolved: string[] = [];
    const worker = createWorker({
        incomingCalls: { accept: ["dashboard"], app: "billing" },
        resolveIdentity: (request) => {
            resolved.push(request.headers.get("cookie") ?? "");

            return { userId: "cookie-user" };
        },
        shardDO: shard.namespace,
        ...options,
    });

    return { resolved, seen: shard.seen, worker };
};

const statusOf = async (worker: Harness["worker"], request: Request, env: Record<string, unknown>): Promise<number> => {
    const response = await worker.fetch(request, env, fakeContext);

    return response.status;
};

const errorCode = async (response: Response): Promise<string> => {
    const body: { error: { code: string } } = await response.json();

    return body.error.code;
};

describe("incoming service calls", () => {
    beforeAll(async () => {
        pair = await generateServiceKeyPair();
        otherPair = await generateServiceKeyPair();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe("a valid token", () => {
        it("names the caller to the shard and runs with no user, whatever cookie, bearer or user header rode along", async () => {
            expect.assertions(8);

            const { resolved, seen, worker } = harness();
            const response = await worker.fetch(
                rpc(await tokenFor(), { authorization: "Bearer user", cookie: "session=victim", "x-lunora-userid": "victim", "x-lunora-identity": "e30" }),
                environment(),
                fakeContext,
            );
            const forwarded = seen[0]?.headers as Headers;

            expect(response.status).toBe(200);
            expect(decodeCallerHeader(forwarded.get(CALLER_HEADER))).toStrictEqual({ app: "dashboard", depth: 1 });
            expect(forwarded.has("authorization")).toBe(false);
            expect(forwarded.has("cookie")).toBe(false);
            expect(forwarded.has("x-lunora-userid")).toBe(false);
            expect(forwarded.has("x-lunora-identity")).toBe(false);
            expect(forwarded.has(CALL_TOKEN_HEADER)).toBe(false);
            // The resolver, and the memo in front of it, are never consulted for a token request.
            expect(resolved).toStrictEqual([]);
        });

        it("sets the token id as the replay key over whatever the caller sent, and drops the client replay headers", async () => {
            expect.assertions(4);

            const jti = mintTokenId();
            const { seen, worker } = harness();

            await worker.fetch(
                rpc(await tokenFor({ jti }), { "x-lunora-client-id": "c1", "x-lunora-client-seq": "7", "x-lunora-mutation-id": "chosen-by-caller" }),
                environment(),
                fakeContext,
            );

            const forwarded = seen[0]?.headers as Headers;

            expect(forwarded.get("x-lunora-mutation-id")).toBe(`svc:${jti}`);
            expect(forwarded.has("x-lunora-client-id")).toBe(false);
            expect(forwarded.has("x-lunora-client-seq")).toBe(false);
            expect(forwarded.get(CALLER_HEADER)).toBe(encodeCallerHeader({ app: "dashboard", depth: 1 }));
        });

        it("serves a request signed with any key still listed for the issuer, and refuses one whose key was removed (rotation)", async () => {
            expect.assertions(1);

            const { worker } = harness();
            const both = environment({
                dashboard: [
                    { key: otherPair.publicKey, kid: "k0" },
                    { key: pair.publicKey, kid: "k1" },
                ],
            });
            const oldToken = await signCallToken(otherPair.privateKey, "k0", claimsFor());

            const statuses = [
                await statusOf(worker, rpc(oldToken), both),
                await statusOf(worker, rpc(await tokenFor()), both),
                await statusOf(worker, rpc(oldToken), environment()),
            ];

            expect(statuses).toStrictEqual([200, 200, 401]);
        });

        it("accepts the key list as the structured object a `vars` entry arrives as, as well as JSON text", async () => {
            expect.assertions(2);

            const { worker } = harness();
            const asObject = { LUNORA_SERVICE_CALLER_KEYS: { dashboard: [{ key: pair.publicKey, kid: "k1" }] } };

            await expect(statusOf(worker, rpc(await tokenFor()), asObject)).resolves.toBe(200);
            await expect(statusOf(worker, rpc(await tokenFor()), { LUNORA_SERVICE_CALLER_KEYS: ["not", "an", "object"] })).resolves.toBe(401);
        });

        it("logs what is wrong with the key list when it refuses for want of a key, never the token", async () => {
            expect.assertions(2);

            const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
            const { worker } = harness();
            const token = await tokenFor();

            await worker.fetch(rpc(token), { LUNORA_SERVICE_CALLER_KEYS: { dashboard: [{ key: "<your-key>", kid: "k1" }] } }, fakeContext);

            const logged = JSON.stringify(warn.mock.calls);

            expect(logged).toContain("not a { kid, key }");
            expect(logged).not.toContain(token);
        });

        it("hands the caller to authorizeShard, with no identity", async () => {
            expect.assertions(1);

            const authorizeShard = vi.fn<NonNullable<WorkerOptions["authorizeShard"]>>(() => true);
            const { worker } = harness({ authorizeShard });
            const named = new Request("https://billing.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "invoices:list", shardKey: "tenant-1" }),
                headers: { [CALL_TOKEN_HEADER]: await tokenFor() },
                method: "POST",
            });

            await worker.fetch(named, environment(), fakeContext);

            expect(authorizeShard).toHaveBeenCalledExactlyOnceWith({
                caller: { app: "dashboard", depth: 1 },
                functionPath: "invoices:list",
                identity: null,
                shardKey: "tenant-1",
            });
        });

        it("hands the caller to authorizeFanOut as its fourth argument, with no identity", async () => {
            expect.assertions(2);

            const authorizeFanOut = vi.fn<NonNullable<WorkerOptions["authorizeFanOut"]>>(() => false);
            const { seen, worker } = harness({ authorizeFanOut });
            const fanOut = new Request("https://billing.example/_lunora/rpc", {
                body: JSON.stringify({ args: {}, fanOut: { merge: { kind: "concat" }, table: "invoices" }, functionPath: "invoices:list" }),
                headers: { [CALL_TOKEN_HEADER]: await tokenFor() },
                method: "POST",
            });

            await worker.fetch(fanOut, environment(), fakeContext);

            expect(authorizeFanOut).toHaveBeenCalledExactlyOnceWith(null, "invoices", "invoices:list", { app: "dashboard", depth: 1 });
            expect(seen).toHaveLength(0);
        });

        it("gives a batch the caller but no replay key of its own", async () => {
            expect.assertions(3);

            const { seen, worker } = harness();
            const response = await worker.fetch(rpc(await tokenFor({ pth: "/_lunora/rpc-batch" }), {}, "/_lunora/rpc-batch"), environment(), fakeContext);
            const forwarded = seen[0]?.headers as Headers;

            expect(response.status).toBe(200);
            expect(decodeCallerHeader(forwarded.get(CALLER_HEADER))?.app).toBe("dashboard");
            expect(forwarded.has("x-lunora-mutation-id")).toBe(false);
        });
    });

    describe("a hook the app supplies", () => {
        const PAID = { "invoices:list": { kind: "query", x402: { price: "$0.05" } } } as const;

        it("is never handed the call token: not on x402Charge over RPC, and not on the REST rate limiter", async () => {
            expect.assertions(5);

            const charged: Request[] = [];
            const limited: Request[] = [];
            const paid = harness({
                allowUnauthenticatedShardAccess: true,
                functions: PAID,
                x402Charge: (request, _spec, dispatch) => {
                    charged.push(request);

                    return dispatch();
                },
            });
            const token = await tokenFor();

            await paid.worker.fetch(rpc(token), environment(), fakeContext);

            expect(charged).toHaveLength(1);
            expect(charged[0]?.headers.has(CALL_TOKEN_HEADER)).toBe(false);
            // The shard still got the call, with the caller the token named.
            expect(decodeCallerHeader(paid.seen[0]?.headers.get(CALLER_HEADER))?.app).toBe("dashboard");

            const rest = harness({
                functions: { "invoices:list": { expose: { rest: true }, kind: "query" } },
                restRateLimit: (request) => {
                    limited.push(request);

                    return undefined;
                },
            });

            await rest.worker.fetch(
                new Request("https://billing.example/_lunora/rest/invoices/list", {
                    headers: { [CALL_TOKEN_HEADER]: await tokenFor({ mth: "GET", pth: "/_lunora/rest/invoices/list" }) },
                }),
                environment(),
                fakeContext,
            );

            expect(limited).toHaveLength(1);
            expect(limited[0]?.headers.has(CALL_TOKEN_HEADER)).toBe(false);
        });
    });

    describe("a forged caller", () => {
        it("is never read from a request header when no token came with it", async () => {
            expect.assertions(2);

            const { seen, worker } = harness({ resolveIdentity: () => undefined as never });
            const response = await worker.fetch(
                rpc(undefined, { [CALLER_HEADER]: encodeCallerHeader({ app: "dashboard", depth: 1 }) }),
                environment(),
                fakeContext,
            );

            expect(response.status).toBe(200);
            expect(seen[0]?.headers.has(CALLER_HEADER)).toBe(false);
        });

        it("cannot rename a verified caller: the header is the token's issuer, whatever the request claims", async () => {
            expect.assertions(1);

            const { seen, worker } = harness();

            await worker.fetch(rpc(await tokenFor(), { [CALLER_HEADER]: encodeCallerHeader({ app: "reports", depth: 1 }) }), environment(), fakeContext);

            expect(decodeCallerHeader(seen[0]?.headers.get(CALLER_HEADER))?.app).toBe("dashboard");
        });
    });

    describe("a token that does not verify refuses the whole request", () => {
        const refused = async (
            token: string | undefined,
            expected: { code: string; status: number },
            environmentOverride?: Record<string, unknown>,
        ): Promise<void> => {
            const { resolved, seen, worker } = harness();
            const response = await worker.fetch(rpc(token, { cookie: "session=victim" }), environmentOverride ?? environment(), fakeContext);

            expect(response.status).toBe(expected.status);
            await expect(errorCode(response)).resolves.toBe(expected.code);
            // It never falls through to the cookie's identity, and the handler never runs.
            expect(seen).toHaveLength(0);
            expect(resolved).toStrictEqual([]);
        };

        it("refuses a malformed token", async () => {
            expect.assertions(4);

            await refused("not.a.token", { code: "SERVICE_TOKEN_INVALID", status: 401 });
        });

        it("refuses an oversized token", async () => {
            expect.assertions(4);

            await refused("a".repeat(4096), { code: "SERVICE_TOKEN_INVALID", status: 401 });
        });

        it("refuses a token signed by another key", async () => {
            expect.assertions(4);

            await refused(await tokenFor({}, otherPair), { code: "SERVICE_TOKEN_INVALID", status: 401 });
        });

        it("refuses an alg of none or HS256 and a foreign typ, even signed with the real key", async () => {
            expect.assertions(12);

            await refused(await forgeHeader({ alg: "none", kid: "k1", typ: CALL_TOKEN_TYPE }), { code: "SERVICE_TOKEN_INVALID", status: 401 });
            await refused(await forgeHeader({ alg: "HS256", kid: "k1", typ: CALL_TOKEN_TYPE }), { code: "SERVICE_TOKEN_INVALID", status: 401 });
            await refused(await forgeHeader({ alg: "EdDSA", kid: "k1", typ: "JWT" }), { code: "SERVICE_TOKEN_INVALID", status: 401 });
        });

        it("refuses an unknown key id and an issuer with no keys", async () => {
            expect.assertions(8);

            await refused(await signCallToken(pair.privateKey, "k9", claimsFor()), { code: "SERVICE_TOKEN_INVALID", status: 401 });
            await refused(await tokenFor({ iss: "stranger" }), { code: "SERVICE_TOKEN_INVALID", status: 401 });
        });

        it("refuses a token minted for another callee", async () => {
            expect.assertions(4);

            await refused(await tokenFor({ aud: "reports" }), { code: "SERVICE_TOKEN_INVALID", status: 401 });
        });

        it("refuses an expired token with its own code", async () => {
            expect.assertions(4);

            await refused(await tokenFor({ exp: nowSeconds() - 1, iat: nowSeconds() - 31 }), { code: "SERVICE_TOKEN_EXPIRED", status: 401 });
        });

        it("refuses a token issued more than a minute ahead, and one that lives longer than a minute", async () => {
            expect.assertions(8);

            await refused(await tokenFor({ exp: nowSeconds() + 100, iat: nowSeconds() + 70 }), { code: "SERVICE_TOKEN_INVALID", status: 401 });
            await refused(await tokenFor({ exp: nowSeconds() + 61, iat: nowSeconds() }), { code: "SERVICE_TOKEN_INVALID", status: 401 });
        });

        it("refuses a token for another path or another method", async () => {
            expect.assertions(8);

            // The same token is good at the path it names and refused anywhere else.
            await refused(await tokenFor({ pth: "/_lunora/rpc-batch" }), { code: "SERVICE_TOKEN_INVALID", status: 401 });
            await refused(await tokenFor({ mth: "GET" }), { code: "SERVICE_TOKEN_INVALID", status: 401 });
        });

        it("refuses a chain deeper than the cap, with a code a retry loop will not retry", async () => {
            expect.assertions(4);

            await refused(await tokenFor({ dep: 5 }), { code: "SERVICE_CALL_DEPTH_EXCEEDED", status: 403 });
        });

        it("fails closed when the callee holds no keys at all, or a key list it cannot read", async () => {
            expect.assertions(8);

            await refused(await tokenFor(), { code: "SERVICE_TOKEN_INVALID", status: 401 }, {});
            await refused(await tokenFor(), { code: "SERVICE_TOKEN_INVALID", status: 401 }, environment("{ not json"));
        });

        it("refuses a verified token from an app that is not in incomingCalls, with a policy code", async () => {
            expect.assertions(4);

            const { seen, worker } = harness({ incomingCalls: { accept: ["reports"], app: "billing" } });
            const response = await worker.fetch(rpc(await tokenFor()), environment(), fakeContext);

            expect(response.status).toBe(403);
            await expect(errorCode(response)).resolves.toBe("SERVICE_CALL_REFUSED");
            expect(seen).toHaveLength(0);
            expect(response.headers.get("content-type")).toContain("json");
        });

        it("keeps the token and the reason out of the response body and the log", async () => {
            expect.assertions(3);

            const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
            const token = await tokenFor({ aud: "reports" });
            const { worker } = harness();
            const response = await worker.fetch(rpc(token), environment(), fakeContext);
            const text = await response.text();
            const logged = JSON.stringify(warn.mock.calls);

            expect(text).not.toContain(token);
            expect(text).not.toContain("is for another audience");
            expect(logged).not.toContain(token);
        });
    });

    describe("routes a token may not open", () => {
        it("refuses a WebSocket upgrade that carries a token", async () => {
            expect.assertions(3);

            const { seen, worker } = harness();
            const response = await worker.fetch(
                new Request("https://billing.example/_lunora/ws", {
                    headers: { [CALL_TOKEN_HEADER]: await tokenFor({ mth: "GET", pth: "/_lunora/ws" }), upgrade: "websocket" },
                }),
                environment(),
                fakeContext,
            );

            expect(response.status).toBe(403);
            await expect(errorCode(response)).resolves.toBe("SERVICE_CALL_REFUSED");
            expect(seen).toHaveLength(0);
        });

        it("ignores the header on a path that does not accept one (an SSR page query): a bad token there is not a refusal, and it names nobody", async () => {
            expect.assertions(3);

            const { seen, worker } = harness();
            const response = await worker.serverQuery(
                new Request("https://billing.example/page", { headers: { [CALL_TOKEN_HEADER]: "garbage", cookie: "session=alice" } }),
                environment(),
                { __lunoraRef: "invoices:list" },
                {},
            );

            expect(response.status).toBe(200);
            expect(seen[0]?.headers.get("x-lunora-userid")).toBe("cookie-user");
            expect(seen[0]?.headers.has(CALLER_HEADER)).toBe(false);
        });

        it("leaves an admin route's refusal exactly as it was: the token elevates nothing", async () => {
            expect.assertions(2);

            const { worker } = harness();
            const withoutToken = await worker.fetch(new Request("https://billing.example/_lunora/admin/functions"), environment(), fakeContext);
            const withToken = await worker.fetch(
                new Request("https://billing.example/_lunora/admin/functions", {
                    headers: { [CALL_TOKEN_HEADER]: await tokenFor({ mth: "GET", pth: "/_lunora/admin/functions" }) },
                }),
                environment(),
                fakeContext,
            );

            expect(withToken.status).toBe(withoutToken.status);
            expect([401, 403, 404]).toContain(withToken.status);
        });
    });

    describe("an app that declares no incomingCalls", () => {
        it("does not read the header: the request is as anonymous or as credentialed as it was", async () => {
            expect.assertions(4);

            const { resolved, seen, worker } = harness({ incomingCalls: undefined });
            const response = await worker.fetch(rpc(await tokenFor(), { cookie: "session=alice" }), environment(), fakeContext);
            const forwarded = seen[0]?.headers as Headers;

            expect(response.status).toBe(200);
            expect(resolved).toStrictEqual(["session=alice"]);
            expect(forwarded.get("x-lunora-userid")).toBe("cookie-user");
            expect(forwarded.has(CALLER_HEADER)).toBe(false);
        });
    });

    describe("an HTTP action", () => {
        const hook = async (
            token: string | undefined,
            headers: Record<string, string> = {},
        ): Promise<{ caller: unknown; handled: boolean; seenRequest: Request; shardHeaders: Headers | undefined; status: number; userId: unknown }> => {
            let captured: { caller: unknown; request: Request; userId: unknown } | undefined;
            const shard = createShardSpy();
            const worker = createWorker({
                httpRouter: {
                    fetch: async (request: Request, env?: unknown) => {
                        const context = (
                            env as { __lunoraCtx: { auth: { userId: unknown }; caller: unknown; runMutation: (reference: unknown) => Promise<unknown> } }
                        ).__lunoraCtx;

                        captured = { caller: context.caller, request, userId: context.auth.userId };
                        await context.runMutation({ __lunoraRef: "internal:ping" });

                        return new Response("ok");
                    },
                },
                incomingCalls: { accept: ["dashboard"], app: "billing" },
                resolveIdentity: () => {
                    return { userId: "cookie-user" };
                },
                shardDO: shard.namespace,
            });
            const request = new Request("https://billing.example/hook", {
                headers: { origin: "https://billing.example", ...(token === undefined ? {} : { [CALL_TOKEN_HEADER]: token }), ...headers },
                method: "POST",
            });

            const response = await worker.fetch(request, environment(), fakeContext);

            return {
                caller: captured?.caller,
                handled: captured !== undefined,
                seenRequest: captured?.request as Request,
                shardHeaders: shard.seen[0]?.headers,
                status: response.status,
                userId: captured?.userId,
            };
        };

        it("sees the caller and no user, and is never handed the token", async () => {
            expect.assertions(7);

            const result = await hook(await tokenFor({ pth: "/hook" }), { authorization: "Bearer victim", cookie: "session=victim" });

            expect(result.caller).toStrictEqual({ app: "dashboard", depth: 1 });
            expect(result.userId).toBeNull();
            expect(result.seenRequest.headers.has(CALL_TOKEN_HEADER)).toBe(false);
            // Nor the user's credentials: a handler passing this request on to `serverQuery` would otherwise resolve a user.
            expect(result.seenRequest.headers.has("cookie")).toBe(false);
            expect(result.seenRequest.headers.has("authorization")).toBe(false);
            // A composed run keeps the caller, and the token spent on this route gets no replay key of its own.
            expect(result.shardHeaders?.has("x-lunora-mutation-id")).toBe(false);
            expect(decodeCallerHeader(result.shardHeaders?.get(CALLER_HEADER))?.app).toBe("dashboard");
        });

        it("hands the caller to authorizeShard for a schedule, a live publish and a live revoke on a named shard", async () => {
            expect.assertions(2);

            const authorizeShard = vi.fn<NonNullable<WorkerOptions["authorizeShard"]>>(({ caller }) => caller?.app === "dashboard");
            const topic = { __lunoraLive: "feed", topic: "invoices" };
            const { worker } = harness({
                authorizeShard,
                httpRouter: {
                    fetch: async (_request: Request, env?: unknown) => {
                        const { live, scheduler } = (env as { __lunoraCtx: HttpActionContext }).__lunoraCtx;

                        await scheduler?.runAfter(0, { __lunoraRef: "invoices:send" }, {}, { shardKey: "tenant-1" });
                        await live?.publish(topic, {}, { shardKey: "tenant-1" });
                        await live?.revoke(topic, { shardKey: "tenant-1", userId: "u1" });

                        return new Response("ok");
                    },
                },
                schedulerDO: createShardSpy().namespace,
            });
            const request = new Request("https://billing.example/hook", {
                headers: { origin: "https://billing.example", [CALL_TOKEN_HEADER]: await tokenFor({ pth: "/hook" }) },
                method: "POST",
            });

            await expect(statusOf(worker, request, environment())).resolves.toBe(200);
            expect(authorizeShard.mock.calls.map(([shardCaller]) => shardCaller)).toStrictEqual([
                { caller: { app: "dashboard", depth: 1 }, functionPath: "invoices:send", identity: null, shardKey: "tenant-1" },
                { caller: { app: "dashboard", depth: 1 }, functionPath: undefined, identity: null, shardKey: "tenant-1" },
                { caller: { app: "dashboard", depth: 1 }, functionPath: undefined, identity: null, shardKey: "tenant-1" },
            ]);
        });

        it("hands the identity resolver neither a credential nor the platform's Access identity when its handler passes the request to serverQuery", async () => {
            expect.assertions(3);

            const resolved: { access: unknown; cookie: string | null }[] = [];
            const shard = createShardSpy();
            const worker: ReturnType<typeof createWorker> = createWorker({
                httpRouter: {
                    fetch: async (request: Request, env?: unknown) => {
                        // The route reads no user itself; passing the request on is what could resolve one.
                        await worker.serverQuery(request, env, { __lunoraRef: "app:read" }, {}).catch(() => undefined);

                        return new Response("ok");
                    },
                },
                incomingCalls: { accept: ["dashboard"], app: "billing" },
                resolveIdentity: (request: Request, _env: unknown, context?: { access?: unknown }) => {
                    resolved.push({ access: context?.access, cookie: request.headers.get("cookie") });

                    return { userId: "resolved-user" };
                },
                shardDO: shard.namespace,
            });
            const request = new Request("https://billing.example/hook", {
                headers: { cookie: "session=victim", origin: "https://billing.example", [CALL_TOKEN_HEADER]: await tokenFor({ pth: "/hook" }) },
                method: "POST",
            });
            const platform = {
                access: {
                    getIdentity: () => {
                        return { sub: "access-user" };
                    },
                },
                waitUntil: () => undefined,
            };
            const response = await worker.fetch(request, environment(), platform);

            expect(response.status).toBe(200);
            expect(resolved.length).toBeGreaterThan(0);
            expect(resolved.every((entry) => entry.cookie === null && entry.access === undefined)).toBe(true);
        });

        it("refuses a token that does not verify before any handler runs, even with a cookie that would have signed the user in", async () => {
            expect.assertions(3);

            const result = await hook("not.a.token", { cookie: "session=victim" });

            expect(result.status).toBe(401);
            expect(result.handled).toBe(false);
            expect(result.shardHeaders).toBeUndefined();
        });

        it("is anonymous with no caller on a request that came with no token", async () => {
            expect.assertions(2);

            const result = await hook(undefined, { [CALLER_HEADER]: encodeCallerHeader({ app: "dashboard", depth: 1 }) });

            expect(result.caller).toBeNull();
            expect(result.userId).toBe("cookie-user");
        });
    });
});
