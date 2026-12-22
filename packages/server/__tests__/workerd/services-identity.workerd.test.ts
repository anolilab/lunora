/// <reference types="@cloudflare/vitest-plugin/types" />

/**
 * A signed `ctx.services` call over a real service binding: the same `createServices` + spec shape the generated shard
 * builds, against a plain Worker that echoes what it receives. Covers what the Node suite fakes: a real `Fetcher` (whose
 * `fetch` needs its `this`), a header and a streamed body crossing the binding, a real 3xx left unfollowed, and Ed25519
 * through workerd's own WebCrypto.
 */
import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";

import { CALL_TOKEN_HEADER, generateServiceKeyPair, verifyCallToken } from "../../../../shared/service-call-token";
import type { ServiceBindingSpec, ServiceFetcher } from "../../src/services";
import { createServices } from "../../src/services";

interface Echoed {
    body: string;
    headers: Record<string, string>;
    method: string;
    pathname: string;
}

const SPECS: ReadonlyArray<ServiceBindingSpec> = [{ binding: "SERVICE_ECHO", identity: { audience: "echo" }, name: "echo" }];

describe("a signed ctx.services call (workerd)", () => {
    let keys: { privateKey: string; publicKey: string };

    beforeAll(async () => {
        keys = await generateServiceKeyPair();
    });

    const echo = (callerDepth = 0): ServiceFetcher => {
        const source = { ...(env as unknown as Record<string, unknown>), LUNORA_SERVICE_KEY_ID: "k1", LUNORA_SERVICE_SIGNING_KEY: keys.privateKey };

        return createServices(source, SPECS, { app: "dashboard", callerDepth }).echo as ServiceFetcher;
    };

    it("delivers a token the callee verifies, with the credentials of the request it was made for removed", async () => {
        expect.assertions(5);

        const response = await echo().fetch("https://echo.internal/_lunora/rpc?x=1", {
            body: "hello",
            headers: { authorization: "Bearer user", cookie: "session=victim", "x-lunora-userid": "victim", "x-trace": "kept" },
            method: "POST",
        });
        const received = await response.json<Echoed>();
        const verdict = await verifyCallToken(received.headers[CALL_TOKEN_HEADER], {
            audience: "echo",
            keysFor: () => [{ key: keys.publicKey, kid: "k1" }],
            method: "POST",
            now: Date.now,
            pathname: "/_lunora/rpc",
        });

        expect(verdict.ok).toBe(true);
        expect(verdict.ok && verdict.claims.iss).toBe("dashboard");
        expect(Object.keys(received.headers).filter((name) => name === "authorization" || name === "cookie" || name === "x-lunora-userid")).toStrictEqual([]);
        expect(received.headers["x-trace"]).toBe("kept");
        // The body crossed the binding too.
        expect(received.body).toBe("hello");
    });

    it("hands a real 3xx back unfollowed, and removes a set-cookie the callee sent", async () => {
        expect.assertions(4);

        const redirect = await echo().fetch("https://echo.internal/redirect", { redirect: "follow" });
        const cookie = await echo().fetch("https://echo.internal/cookie");

        expect(redirect.status).toBe(302);
        expect(redirect.headers.get("location")).toBe("/elsewhere");
        expect(cookie.headers.has("set-cookie")).toBe(false);
        await expect(cookie.text()).resolves.toBe("ok");
    });

    it("removes a set-cookie from a socket upgrade the callee accepted, and keeps the socket", async () => {
        expect.assertions(3);

        const response = await echo().fetch("https://echo.internal/socket", { headers: { upgrade: "websocket" } });

        expect(response.status).toBe(101);
        expect(response.headers.has("set-cookie")).toBe(false);
        expect((response as Response & { webSocket?: unknown }).webSocket).toBeDefined();
    });

    it("hands the wrapped fetch to a client detached", async () => {
        expect.assertions(1);

        const client = { fetch: echo().fetch };
        const response = await client.fetch("https://echo.internal/detached");

        await expect(response.json()).resolves.toMatchObject({ pathname: "/detached" });
    });
});
