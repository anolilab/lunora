import { beforeAll, describe, expect, it } from "vitest";

import { CALL_TOKEN_HEADER, generateServiceKeyPair, MAX_SERVICE_CALL_DEPTH, verifyCallToken } from "../../../shared/service-call-token";
import type { ServiceBindingSpec, ServiceFetcher } from "../src/services";
import { createServices } from "../src/services";

const NOW_MS = Date.UTC(2026, 11, 21, 12, 0, 0);

interface Received {
    readonly headers: Headers;
    readonly method: string;
    readonly redirect: RequestRedirect;
    readonly url: string;
}

/** A binding that records the request it is handed and answers with `reply`. */
const recordingBinding = (reply: () => Response): { calls: Received[]; fetch: (request: Request) => Promise<Response> } => {
    const calls: Received[] = [];

    return {
        calls,
        fetch: async (request: Request) => {
            calls.push({ headers: request.headers, method: request.method, redirect: request.redirect, url: request.url });

            return reply();
        },
    };
};

const SPEC: ServiceBindingSpec = { binding: "SERVICE_BILLING", identity: { audience: "billing" }, name: "billing" };

describe("createServices with identity", () => {
    let keys: { privateKey: string; publicKey: string };

    beforeAll(async () => {
        keys = await generateServiceKeyPair();
    });

    const env = (binding: unknown, overrides: Record<string, unknown> = {}): Record<string, unknown> => {
        return { LUNORA_SERVICE_KEY_ID: "k1", LUNORA_SERVICE_SIGNING_KEY: keys.privateKey, SERVICE_BILLING: binding, ...overrides };
    };

    const billing = (binding: unknown, overrides: Record<string, unknown> = {}, callerDepth = 0, spec: ServiceBindingSpec = SPEC): ServiceFetcher =>
        createServices(env(binding, overrides), [spec], { app: "dashboard", callerDepth, now: () => NOW_MS }).billing as ServiceFetcher;

    it("sends a token the callee can verify, bound to the audience, method and path", async () => {
        expect.assertions(4);

        const binding = recordingBinding(() => new Response("ok"));

        await billing(binding).fetch("https://billing.internal/_lunora/rpc?x=1", { method: "POST" });

        const token = binding.calls[0]?.headers.get(CALL_TOKEN_HEADER);
        const verdict = await verifyCallToken(token, {
            audience: "billing",
            keysFor: () => [{ key: keys.publicKey, kid: "k1" }],
            method: "POST",
            now: () => NOW_MS,
            pathname: "/_lunora/rpc",
        });

        expect(verdict.ok).toBe(true);
        expect(verdict.ok && verdict.claims.iss).toBe("dashboard");
        expect(verdict.ok && verdict.claims.dep).toBe(1);
        expect(verdict.ok && verdict.claims.exp - verdict.claims.iat).toBe(30);
    });

    it("drops the end user's credentials, client-address headers and x-lunora-* headers, and keeps the rest", async () => {
        expect.assertions(2);

        const binding = recordingBinding(() => new Response("ok"));
        const incoming = new Request("https://app.example/hook", {
            headers: {
                accept: "application/json",
                authorization: "Bearer user-session",
                "cf-access-jwt-assertion": "access",
                "cf-connecting-ip": "203.0.113.9",
                cookie: "session=abc",
                forwarded: "for=203.0.113.9",
                "payment-signature": "signed-payment",
                "proxy-authorization": "Basic proxy",
                "true-client-ip": "203.0.113.9",
                "x-forwarded-for": "203.0.113.9",
                "x-lunora-caller": "forged",
                "x-lunora-call-token": "forged",
                "x-lunora-userid": "victim",
                "x-payment": "payment",
                "x-real-ip": "203.0.113.9",
            },
        });

        await billing(binding).fetch(incoming);

        const headers = binding.calls[0]?.headers as Headers;

        expect([...headers.keys()].toSorted((left, right) => left.localeCompare(right))).toStrictEqual(["accept", CALL_TOKEN_HEADER]);
        // The token header is the minted one, never the forged one the request carried in.
        expect(headers.get(CALL_TOKEN_HEADER)).not.toBe("forged");
    });

    it("keeps the headers that choose which data a call reads, so a REST call still reaches its shard", async () => {
        expect.assertions(2);

        const binding = recordingBinding(() => new Response("ok"));

        await billing(binding).fetch("https://billing.internal/_lunora/rest/invoices/list", {
            headers: { "x-d1-bookmark": "bm", "x-lunora-shard-key": "tenant-1", "x-lunora-userid": "victim" },
        });

        const headers = binding.calls[0]?.headers as Headers;

        expect(headers.get("x-lunora-shard-key")).toBe("tenant-1");
        expect([headers.get("x-d1-bookmark"), headers.get("x-lunora-userid")]).toStrictEqual(["bm", null]);
    });

    it("keeps a header the service lists, but never a cookie", async () => {
        expect.assertions(2);

        const binding = recordingBinding(() => new Response("ok"));
        const spec: ServiceBindingSpec = { ...SPEC, identity: { audience: "billing", forwardHeaders: ["authorization", "cookie", "x-lunora-call-token"] } };

        await billing(binding, {}, 0, spec).fetch("https://billing.internal/x", { headers: { authorization: "Bearer api-key", cookie: "session=abc" } });

        const headers = binding.calls[0]?.headers as Headers;

        expect(headers.get("authorization")).toBe("Bearer api-key");
        expect(headers.has("cookie")).toBe(false);
    });

    it("hands a 3xx back unfollowed", async () => {
        expect.assertions(2);

        const binding = recordingBinding(() => new Response(null, { headers: { location: "https://billing.internal/elsewhere" }, status: 302 }));
        const response = await billing(binding).fetch("https://billing.internal/start", { redirect: "follow" });

        expect(binding.calls[0]?.redirect).toBe("manual");
        expect(response.status).toBe(302);
    });

    it("removes set-cookie from the callee's response, and leaves the rest", async () => {
        expect.assertions(3);

        const binding = recordingBinding(() => new Response("body", { headers: { "content-type": "text/plain", "set-cookie": "session=planted" } }));
        const response = await billing(binding).fetch("https://billing.internal/x");

        expect(response.headers.has("set-cookie")).toBe(false);
        expect(response.headers.get("content-type")).toBe("text/plain");
        await expect(response.text()).resolves.toBe("body");
    });

    it("sends nothing without a signing key or key id, and names the variable", async () => {
        expect.assertions(4);

        const binding = recordingBinding(() => new Response("ok"));

        await expect(billing(binding, { LUNORA_SERVICE_SIGNING_KEY: undefined }).fetch("https://billing.internal/x")).rejects.toMatchObject({
            code: "SERVICE_IDENTITY_NOT_CONFIGURED",
            message: expect.stringContaining("LUNORA_SERVICE_SIGNING_KEY") as unknown,
            status: 500,
        });
        await expect(billing(binding, { LUNORA_SERVICE_KEY_ID: "" }).fetch("https://billing.internal/x")).rejects.toMatchObject({
            code: "SERVICE_IDENTITY_NOT_CONFIGURED",
            message: expect.stringContaining("LUNORA_SERVICE_KEY_ID") as unknown,
        });
        expect(binding.calls).toHaveLength(0);
        // A spec with identity but no context (a codegen bug) must not fall back to an unsigned call either.
        expect(() => createServices(env(binding), [SPEC])).toThrow(/identity/u);
    });

    it("reports a signing key that is not a key (a scaffold placeholder) as not configured, and sends nothing", async () => {
        expect.assertions(3);

        const binding = recordingBinding(() => new Response("ok"));

        await expect(billing(binding, { LUNORA_SERVICE_SIGNING_KEY: "<your-service-signing-key>" }).fetch("https://billing.internal/x")).rejects.toMatchObject({
            code: "SERVICE_IDENTITY_NOT_CONFIGURED",
            status: 500,
        });
        await expect(billing(binding, { LUNORA_SERVICE_SIGNING_KEY: "AAAA" }).fetch("https://billing.internal/x")).rejects.toMatchObject({
            code: "SERVICE_IDENTITY_NOT_CONFIGURED",
        });
        expect(binding.calls).toHaveLength(0);
    });

    it("counts the hop it is making and refuses to mint past the cap", async () => {
        expect.assertions(4);

        const binding = recordingBinding(() => new Response("ok"));

        await billing(binding, {}, MAX_SERVICE_CALL_DEPTH - 1).fetch("https://billing.internal/x");

        const verdict = await verifyCallToken(binding.calls[0]?.headers.get(CALL_TOKEN_HEADER), {
            audience: "billing",
            keysFor: () => [{ key: keys.publicKey, kid: "k1" }],
            method: "GET",
            now: () => NOW_MS,
            pathname: "/x",
        });

        expect(verdict.ok && verdict.claims.dep).toBe(MAX_SERVICE_CALL_DEPTH);

        await expect(billing(binding, {}, MAX_SERVICE_CALL_DEPTH).fetch("https://billing.internal/x")).rejects.toMatchObject({
            code: "SERVICE_CALL_DEPTH_EXCEEDED",
            status: 403,
        });
        expect(binding.calls).toHaveLength(1);
        expect(MAX_SERVICE_CALL_DEPTH).toBe(4);
    });

    it("streams a request body through unchanged", async () => {
        expect.assertions(1);

        let received = "";
        const binding = {
            fetch: async (request: Request): Promise<Response> => {
                received = await request.text();

                return new Response("ok");
            },
        };

        await billing(binding).fetch("https://billing.internal/x", { body: "hello", method: "POST" });

        expect(received).toBe("hello");
    });

    it("leaves a service without identity exactly as it was: the bare bound fetch, no token", async () => {
        expect.assertions(3);

        const binding = recordingBinding(() => new Response("ok"));
        const plain = createServices({ SERVICE_BILLING: binding }, [{ binding: "SERVICE_BILLING", name: "billing" }], { app: "dashboard", callerDepth: 0 })
            .billing as ServiceFetcher;

        await plain.fetch(new Request("https://billing.internal/x", { headers: { cookie: "session=abc" }, redirect: "follow" }));

        const headers = binding.calls[0]?.headers as Headers;

        expect(headers.has(CALL_TOKEN_HEADER)).toBe(false);
        expect(headers.get("cookie")).toBe("session=abc");
        expect(binding.calls[0]?.redirect).toBe("follow");
    });
});
