import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import createMemoryAuth from "../../auth/__tests__/helpers/memory-auth";
import { createAuthAdmin } from "../../auth/src/admin";
import type { LunoraAuthOptions } from "../../auth/src/create-auth";
import { apiKey } from "../../auth/src/plugins-api-key";
import { resolveSessionIdentity } from "../../auth/src/session-identity";
import { memoizeIdentity } from "../../runtime/src/memoize-identity";
import type { Resolver } from "./_helpers/identity-memo";
import { liftIdentityMemo } from "./_helpers/identity-memo";

/**
 * The emitted identity memo around the emitted D1 resolver body
 * (`resolveSessionIdentity(auth, request.headers)`), against a real better-auth with the
 * `api-key` plugin built through the `@lunora/auth` wrapper. With `enableSessionForAPIKeys`
 * better-auth resolves a key ahead of the cookie, so whether the memo keys a key request on
 * its cookie decides who a later request resolves as. Only the platform is replaced: the
 * memory adapter stands in for D1, and the env is empty, so the default 60 s window applies.
 */

const SECRET = "x".repeat(32);
const PASSWORD = "password-1234"; // secret-scanner:allow -- test fixture password
const scratch = mkdtempSync(join(tmpdir(), "lunora-emit-app-identity-memo-api-key-"));

interface Rig {
    /** Resolver calls the memo let through. */
    calls: () => number;
    deleteKey: () => Promise<void>;
    keyValue: string;
    /** The emitted memo around the real resolver. */
    memo: Resolver;
    /** The real resolver, unwrapped: what better-auth itself says. */
    raw: Resolver;
    userId: string;
}

const rig = async (apiKeyConfig: Parameters<typeof apiKey>[0]): Promise<Rig> => {
    // No `admin()` plugin: with it the default cookie cache is off and the memo window is 0.
    const declared: Omit<LunoraAuthOptions, "database"> = {
        baseURL: "https://app.example",
        emailAndPassword: { enabled: true },
        plugins: [apiKey(apiKeyConfig)],
        rateLimit: { enabled: false },
        secret: SECRET,
    };
    const auth = createMemoryAuth(declared);
    const signedUp = await auth.api.signUpEmail({ body: { email: "k@example.com", name: "K", password: PASSWORD } });
    const created = await (auth.api as unknown as { createApiKey: (input: { body: { userId: string } }) => Promise<{ id: string; key: string }> }).createApiKey(
        {
            body: { userId: signedUp.user.id },
        },
    );

    let count = 0;
    const raw: Resolver = async (request) => resolveSessionIdentity(auth, request.headers);
    const counted: Resolver = async (request) => {
        count += 1;

        return raw(request);
    };
    const memo = (await liftIdentityMemo(scratch))({
        env: {},
        getAuthOptions: () => declared,
        identityMemos: new WeakMap(),
        memo: memoizeIdentity,
        resolveIdentity: counted,
    });

    return {
        calls: () => count,
        deleteKey: async () => {
            await createAuthAdmin(auth).deleteApiKey({ apiKeyId: created.id });
        },
        keyValue: created.key,
        memo,
        raw,
        userId: signedUp.user.id,
    };
};

const request = (headers: Record<string, string>): Request => new Request("https://app.example/_lunora/rpc", { headers });

const userIdOf = (identity: unknown): string | undefined => (identity as { userId?: string } | null)?.userId;

describe("emitApp — identity memo with a real api-key plugin", () => {
    afterAll(() => {
        rmSync(scratch, { force: true, recursive: true });
    });

    const customHeader = { apiKeyHeaders: "x-service-key", enableSessionForAPIKeys: true, rateLimit: { enabled: false } } as const;
    const defaultHeader = { enableSessionForAPIKeys: true, rateLimit: { enabled: false } } as const;

    it("matches better-auth itself: the key request is the key's owner, the cookie alone is anonymous, a deleted key is anonymous", async () => {
        expect.assertions(3);

        const r = await rig(customHeader);

        expect(userIdOf(await r.raw(request({ cookie: "consent=1", "x-service-key": r.keyValue })))).toBe(r.userId);
        await expect(r.raw(request({ cookie: "consent=1" }))).resolves.toBeNull();

        await r.deleteKey();

        await expect(r.raw(request({ cookie: "consent=1", "x-service-key": r.keyValue }))).resolves.toBeNull();
    });

    it.each([
        ["a custom apiKeyHeaders name", customHeader, "x-service-key"],
        ["the default x-api-key header", defaultHeader, "x-api-key"],
    ])("does not serve a key request's identity to a later cookie-only request with the same cookie, for %s", async (_label, config, header) => {
        expect.assertions(2);

        const r = await rig(config);

        expect(userIdOf(await r.memo(request({ cookie: "consent=1", [header]: r.keyValue })))).toBe(r.userId);

        const cookieOnly = await r.memo(request({ cookie: "consent=1" }));

        expect({ calls: r.calls(), cookieOnly }).toStrictEqual({ calls: 2, cookieOnly: null });
    });

    it.each([
        ["a custom apiKeyHeaders name with a cookie", customHeader, { cookie: "consent=1" }, "x-service-key"],
        ["a custom apiKeyHeaders name with an authorization header", customHeader, { authorization: "Bearer unrelated" }, "x-service-key"],
        ["the default x-api-key header with a cookie", defaultHeader, { cookie: "consent=1" }, "x-api-key"],
    ])("stops resolving a deleted key on its next request, for %s", async (_label, config, extra, header) => {
        expect.assertions(2);

        const r = await rig(config);
        const keyed = (): Request => request({ ...extra, [header]: r.keyValue });

        expect(userIdOf(await r.memo(keyed()))).toBe(r.userId);

        await r.deleteKey();

        await expect(r.memo(keyed())).resolves.toBeNull();
    });
});
