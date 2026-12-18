import { describe, expect, it } from "vitest";

import { createAccessResolver } from "../src/resolver";
import { accessSessionResponse, answerSession, getAccessSession } from "../src/session";
import type { ResolvedIdentityLike, ResolveIdentityFunction } from "../src/types";

const PROBE = "https://app.test/api/auth/get-session";

const probe = (): Request => new Request(PROBE);

const resolverReturning =
    (identity: ResolvedIdentityLike | null): ResolveIdentityFunction =>
    async () =>
        identity;

describe("accessSessionResponse", () => {
    it("answers the probe with the verified visitor in the Better Auth shape", async () => {
        expect.assertions(4);

        const response = await accessSessionResponse(
            probe(),
            resolverReturning({
                access: { email: "dana@acme.test", name: "Dana Ruiz", sub: "u-1" },
                email: "dana@acme.test",
                userId: "u-1",
            }),
        );

        expect(response?.status).toBe(200);
        await expect(response?.json()).resolves.toEqual({
            user: { email: "dana@acme.test", id: "u-1", name: "Dana Ruiz" },
        });
        expect(response?.headers.get("cache-control")).toBe("private, no-store");
        expect(response?.headers.get("content-type")).toContain("application/json");
    });

    it("names the visitor after the email's local part when Access sent no name", async () => {
        expect.assertions(1);

        const response = await accessSessionResponse(probe(), resolverReturning({ access: {}, email: "dana@acme.test", userId: "u-1" }));

        await expect(response?.json()).resolves.toMatchObject({ user: { name: "dana" } });
    });

    it("falls through, returning undefined, when nobody is signed in, so a Better Auth handler behind it still answers", async () => {
        expect.assertions(1);

        const response = await accessSessionResponse(probe(), resolverReturning(null));

        expect(response).toBeUndefined();
    });

    it("answers null when nobody is signed in and the caller opts in to answering anonymous visitors", async () => {
        expect.assertions(1);

        const response = await accessSessionResponse(probe(), resolverReturning(null), undefined, undefined, { answerAnonymous: true });

        await expect(response?.json()).resolves.toBeNull();
    });

    it("answers null for a service token, which has no email and so no user", async () => {
        expect.assertions(1);

        const response = await accessSessionResponse(probe(), resolverReturning({ access: { common_name: "ci" }, userId: "ci" }), undefined, undefined, {
            answerAnonymous: true,
        });

        await expect(response?.json()).resolves.toBeNull();
    });

    it("answers null for an identity whose token has expired", async () => {
        expect.assertions(1);

        const past = Math.floor(Date.now() / 1000) - 60;
        const response = await accessSessionResponse(probe(), resolverReturning({ email: "dana@acme.test", exp: past, userId: "u-1" }), undefined, undefined, {
            answerAnonymous: true,
        });

        await expect(response?.json()).resolves.toBeNull();
    });

    it("prefers expiresAtMs over exp, as the runtime does", async () => {
        expect.assertions(1);

        const future = Math.floor(Date.now() / 1000) + 3600;
        const response = await accessSessionResponse(
            probe(),
            resolverReturning({ email: "dana@acme.test", exp: future, expiresAtMs: Date.now() - 1000, userId: "u-1" }),
            undefined,
            undefined,
            { answerAnonymous: true },
        );

        await expect(response?.json()).resolves.toBeNull();
    });

    it("falls through, returning undefined, for any other request", async () => {
        expect.assertions(3);

        const resolve = resolverReturning({ email: "dana@acme.test", userId: "u-1" });

        await expect(accessSessionResponse(new Request("https://app.test/_lunora/rpc", { method: "POST" }), resolve)).resolves.toBeUndefined();
        await expect(accessSessionResponse(new Request(PROBE, { method: "POST" }), resolve)).resolves.toBeUndefined();
        await expect(accessSessionResponse(new Request("https://app.test/api/auth/get-session/extra"), resolve)).resolves.toBeUndefined();
    });

    it("does not resolve the identity for a request it does not answer", async () => {
        expect.assertions(1);

        let calls = 0;
        const resolve: ResolveIdentityFunction = async () => {
            calls += 1;

            return null;
        };

        await accessSessionResponse(new Request("https://app.test/_lunora/rpc"), resolve);

        expect(calls).toBe(0);
    });

    it("answers the probe with a better-auth session before the Access identity", async () => {
        expect.assertions(2);

        const betterAuth = Response.json({ session: { id: "s-1" }, user: { id: "ba-1" } });
        const resolve = resolverReturning({ email: "dana@acme.test", userId: "u-1" });

        const response = await answerSession(probe(), resolve, undefined, undefined, betterAuth);

        expect(response).toBe(betterAuth);
        await expect(response?.json()).resolves.toMatchObject({ user: { id: "ba-1" } });
    });

    it("answers with the Access identity when better-auth has no user", async () => {
        expect.assertions(1);

        const betterAuth = Response.json(null);
        const resolve = resolverReturning({ email: "dana@acme.test", userId: "u-1" });

        const response = await answerSession(probe(), resolve, undefined, undefined, betterAuth);

        await expect(response?.json()).resolves.toMatchObject({ user: { id: "u-1" } });
    });

    it("answers null for an anonymous visitor only when there is no better-auth handler", async () => {
        expect.assertions(2);

        const anonymous = resolverReturning(null);

        await expect(answerSession(probe(), anonymous, undefined, undefined, undefined).then((r) => r?.json())).resolves.toBeNull();

        const previous = Response.json(null);

        await expect(answerSession(probe(), anonymous, undefined, undefined, previous)).resolves.toBe(previous);
    });

    it("answers the probe under a custom auth base path", async () => {
        expect.assertions(1);

        const response = await accessSessionResponse(
            new Request("https://app.test/auth/get-session"),
            resolverReturning({ email: "dana@acme.test", userId: "u-1" }),
        );

        expect(response?.status).toBe(200);
    });

    it("passes every other request through to the previous handler", async () => {
        expect.assertions(1);

        const previous = Response.json({ ok: true });

        await expect(
            answerSession(new Request("https://app.test/api/auth/sign-in/email", { method: "POST" }), resolverReturning(null), undefined, undefined, previous),
        ).resolves.toBe(previous);
    });
});

describe("getAccessSession", () => {
    const request = new Request("https://app.test/dashboard");

    it("names the verified visitor, with no session object since Access keeps none", async () => {
        expect.assertions(1);

        const session = await getAccessSession(
            request,
            resolverReturning({ access: { email: "dana@acme.test", name: "Dana Ruiz", sub: "u-1" }, email: "dana@acme.test", userId: "u-1" }),
        );

        expect(session).toStrictEqual({ user: { email: "dana@acme.test", id: "u-1", name: "Dana Ruiz" } });
    });

    it("reads a Worker-scoped identity off the execution context it is given", async () => {
        expect.assertions(2);

        const context = { access: { getIdentity: () => Promise.resolve({ email: "dana@acme.test", sub: "u-1" }) } };

        await expect(getAccessSession(request, createAccessResolver(), undefined, context)).resolves.toMatchObject({ user: { id: "u-1" } });
        // Without the context the same request is anonymous, which is why the helper takes it.
        await expect(getAccessSession(request, createAccessResolver())).resolves.toBeNull();
    });

    it("hands the resolver the request, env and context it was given", async () => {
        expect.assertions(1);

        const seen: unknown[] = [];
        const env = { TEAM: "acme" };
        const context = {};

        await getAccessSession(
            request,
            async (...arguments_) => {
                seen.push(...arguments_);

                return null;
            },
            env,
            context,
        );

        expect(seen).toStrictEqual([request, env, context]);
    });

    it("is null when nobody is signed in", async () => {
        expect.assertions(1);

        await expect(getAccessSession(request, resolverReturning(null))).resolves.toBeNull();
    });

    it("is null for a service token, which has no email and so no user", async () => {
        expect.assertions(1);

        await expect(getAccessSession(request, resolverReturning({ access: { common_name: "ci" }, userId: "ci" }))).resolves.toBeNull();
    });

    it("is null for an identity whose token has expired", async () => {
        expect.assertions(1);

        const past = Math.floor(Date.now() / 1000) - 60;

        await expect(getAccessSession(request, resolverReturning({ email: "dana@acme.test", exp: past, userId: "u-1" }))).resolves.toBeNull();
    });

    it("fails the request when the resolver throws, rather than reading it as signed out", async () => {
        expect.assertions(1);

        const resolve: ResolveIdentityFunction = async () => {
            throw new Error("link lookup failed");
        };

        await expect(getAccessSession(request, resolve)).rejects.toThrow("link lookup failed");
    });
});
