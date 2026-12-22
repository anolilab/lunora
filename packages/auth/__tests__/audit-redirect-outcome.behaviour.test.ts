import { DatabaseSync } from "node:sqlite";

import { APIError } from "better-auth/api";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readAuthAuditLog } from "../src/audit";
import { buildAuditEntry, withAuthAudit } from "../src/audit-hooks";
import type { LunoraAuth, LunoraAuthOptions } from "../src/create-auth";
import { genericOAuth, magicLink } from "../src/plugins";
import type { SqlExecutor } from "../src/sql-store";
import CookieJar from "./helpers/cookie-jar";
import createMemoryAuth from "./helpers/memory-auth";
import { executorFor } from "./helpers/sqlite-auth-db";

/**
 * better-auth ends most browser flows by throwing a redirect, which reaches the
 * after-hook as an `Error` whether the flow worked or not. These drive the real
 * endpoints; only the identity provider's token and profile calls are stubbed.
 */

const BASE = "http://localhost/api/auth";
const EMAIL = "ada@example.com";
const PASSWORD = "correct horse battery staple";
const REDIRECTING_PATH = /^\/(?:callback|magic-link|verify-email)/u;

describe("audit outcome of an endpoint that answers with a redirect", () => {
    let sqlite: DatabaseSync;
    let executor: SqlExecutor;
    let auth: LunoraAuth;
    let jar: CookieJar;
    let magicLinkToken: string;
    let verificationToken: string;

    beforeEach(() => {
        sqlite = new DatabaseSync(":memory:");
        executor = executorFor(sqlite);
        jar = new CookieJar();

        const options: Omit<LunoraAuthOptions, "database"> = {
            account: { accountLinking: { trustedProviders: ["acme"] } },
            baseURL: "http://localhost",
            emailAndPassword: { enabled: true },
            emailVerification: {
                sendVerificationEmail: async ({ token }) => {
                    verificationToken = token;
                },
            },
            plugins: [
                genericOAuth({
                    config: [
                        {
                            allowIdpInitiated: true,
                            authorizationUrl: "https://idp.example/authorize",
                            clientId: "client",
                            clientSecret: "secret",
                            getToken: async () => {
                                return { accessToken: "access" };
                            },
                            getUserInfo: async () => {
                                return { email: EMAIL, emailVerified: true, id: "acme-1", name: "Ada" };
                            },
                            providerId: "acme",
                            tokenUrl: "https://idp.example/token",
                        },
                    ],
                }),
                magicLink({
                    sendMagicLink: ({ token }) => {
                        magicLinkToken = token;
                    },
                }),
            ],
            rateLimit: { enabled: false },
            secret: "x".repeat(32),
        };

        auth = createMemoryAuth(withAuthAudit(options, { executor }));
    });

    afterEach(() => {
        sqlite.close();
    });

    const send = async (path: string, init: { body?: BodyInit; contentType?: string; method?: string } = {}): Promise<Response> => {
        const headers = jar.headers();

        headers.set("origin", "http://localhost");

        if (init.contentType !== undefined) {
            headers.set("content-type", init.contentType);
        }

        const response = await auth.handler(new Request(`${BASE}${path}`, { body: init.body, headers, method: init.method ?? "GET" }));

        jar.absorb(response.headers);

        return response;
    };

    const postJson = async (path: string, body: unknown): Promise<Response> =>
        send(path, { body: JSON.stringify(body), contentType: "application/json", method: "POST" });

    /** Start a flow at the provider and return the `state` it would send back. */
    const startAtProvider = async (path: "/link-social" | "/sign-in/social"): Promise<string> => {
        const response = await postJson(path, { callbackURL: "/dashboard", provider: "acme" });
        const { url }: { url: string } = await response.json();

        return new URL(url).searchParams.get("state") ?? "";
    };

    /** The rows the redirecting endpoints wrote, oldest first; the setup's own requests write rows too. */
    const recorded = async (): Promise<[event: string, outcome: string][]> => {
        const rows = await readAuthAuditLog(executor);

        return rows
            .toReversed()
            .filter((row) => REDIRECTING_PATH.test(String(row.detail?.["path"])))
            .map((row) => [row.event, row.outcome]);
    };

    it("records a completed OAuth callback as a successful sign-in", async () => {
        expect.assertions(3);

        const state = await startAtProvider("/sign-in/social");
        const response = await send(`/callback/acme?code=c&state=${state}`);

        expect(response.status).toBe(302);
        expect(response.headers.get("location")).toBe("/dashboard");
        await expect(recorded()).resolves.toStrictEqual([["sign-in", "success"]]);
    });

    it("records an OAuth callback the provider refused as a failed sign-in", async () => {
        expect.assertions(2);

        const state = await startAtProvider("/sign-in/social");
        const response = await send(`/callback/acme?error=access_denied&state=${state}`);

        expect(response.headers.get("location")).toContain("error=access_denied");
        await expect(recorded()).resolves.toStrictEqual([["sign-in", "failure"]]);
    });

    it("records a POSTed callback once, when the GET it redirects to settles the sign-in", async () => {
        expect.assertions(3);

        const state = await startAtProvider("/sign-in/social");
        const posted = await send("/callback/acme", {
            body: new URLSearchParams({ code: "c", state }).toString(),
            contentType: "application/x-www-form-urlencoded",
            method: "POST",
        });

        expect(posted.status).toBe(302);
        await expect(recorded()).resolves.toStrictEqual([]);

        await send((posted.headers.get("location") ?? "").slice(BASE.length));

        await expect(recorded()).resolves.toStrictEqual([["sign-in", "success"]]);
    });

    it("records no sign-in for a callback that only restarts the flow at the provider", async () => {
        expect.assertions(2);

        const response = await send("/callback/acme?code=c");

        expect(response.headers.get("location")).toContain("https://idp.example/authorize");
        await expect(recorded()).resolves.toStrictEqual([]);
    });

    it("records a callback that links an account as an account link, not a sign-in", async () => {
        expect.assertions(2);

        await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });

        const state = await startAtProvider("/link-social");
        const response = await send(`/callback/acme?code=c&state=${state}`);

        expect(response.headers.get("location")).toBe("/dashboard");
        await expect(recorded()).resolves.toStrictEqual([["account-link", "success"]]);
    });

    it("records a followed magic link as a successful sign-in, and a spent one as a failure", async () => {
        expect.assertions(2);

        await postJson("/sign-in/magic-link", { callbackURL: "/dashboard", email: EMAIL });
        await send(`/magic-link/verify?token=${magicLinkToken}&callbackURL=/dashboard`);

        await expect(recorded()).resolves.toStrictEqual([["sign-in", "success"]]);

        await send(`/magic-link/verify?token=${magicLinkToken}&callbackURL=/dashboard`);

        await expect(recorded()).resolves.toStrictEqual([
            ["sign-in", "success"],
            ["sign-in", "failure"],
        ]);
    });

    it("records no sign-in when the SAML consumer only forwards a browser that is already signed in", () => {
        expect.assertions(2);

        const redirectTo = (location: string, method: string) => {
            return {
                context: { newSession: { user: { id: "u1" } }, returned: new APIError("FOUND", undefined, new Headers({ location })) },
                method,
                path: "/sso/saml2/sp/acs/:providerId",
            };
        };

        expect(buildAuditEntry(redirectTo("/dashboard", "GET"))).toBeUndefined();
        expect(buildAuditEntry(redirectTo("/dashboard", "POST"))).toMatchObject({ event: "sign-in", outcome: "success" });
    });

    it("tells a verified email from a refused link when both redirect", async () => {
        expect.assertions(1);

        await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });
        await postJson("/send-verification-email", { email: EMAIL });
        await send(`/verify-email?token=${verificationToken}&callbackURL=/dashboard`);
        await send(`/verify-email?token=${verificationToken}x&callbackURL=/dashboard`);

        await expect(recorded()).resolves.toStrictEqual([
            ["email-verification", "success"],
            ["email-verification", "failure"],
        ]);
    });
});
