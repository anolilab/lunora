import { DatabaseSync } from "node:sqlite";

import { APIError } from "better-auth/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { lunoraAuthAdapter } from "../src/adapter";
import { readAuthAuditLog } from "../src/audit";
import { buildAuditEntry, withAuthAudit } from "../src/audit-hooks";
import type { LunoraAuth, LunoraAuthOptions } from "../src/create-auth";
import { createAuth } from "../src/create-auth";
import { genericOAuth, magicLink, oAuthProxy } from "../src/plugins";
import type { SqlExecutor } from "../src/sql-store";
import { createSqlAuthStore } from "../src/sql-store";
import CookieJar from "./helpers/cookie-jar";
import createMemoryAuth from "./helpers/memory-auth";
import { executorFor, materialiseAuthSchema } from "./helpers/sqlite-auth-db";

/**
 * better-auth ends most browser flows by throwing a redirect, which reaches the
 * after-hook as an `Error` whether the flow worked or not. These drive the real
 * endpoints; only the identity provider's token and profile calls are stubbed.
 */

const BASE = "http://localhost/api/auth";
const EMAIL = "ada@example.com";
const PASSWORD = "correct horse battery staple";
const REDIRECTING_PATH = /^\/(?:callback|delete-user\/callback|magic-link|verify-email)/u;

describe("audit outcome of an endpoint that answers with a redirect", () => {
    let sqlite: DatabaseSync;
    let executor: SqlExecutor;
    let auth: LunoraAuth;
    let jar: CookieJar;
    let options: Omit<LunoraAuthOptions, "database">;
    let deletionToken: string;
    let magicLinkToken: string;
    let providerEmail: string;
    let verificationToken: string;

    beforeEach(() => {
        sqlite = new DatabaseSync(":memory:");
        executor = executorFor(sqlite);
        jar = new CookieJar();
        providerEmail = EMAIL;

        options = {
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
                                return { email: providerEmail, emailVerified: true, id: "acme-1", name: "Ada" };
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
            user: {
                deleteUser: {
                    enabled: true,
                    sendDeleteAccountVerification: async ({ token }) => {
                        deletionToken = token;
                    },
                },
            },
        };

        auth = createMemoryAuth(withAuthAudit(options, { executor }));
    });

    afterEach(() => {
        vi.useRealTimers();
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
    const startAtProvider = async (
        path: "/link-social" | "/sign-in/social",
        targets: { callbackURL?: string; errorCallbackURL?: string } = {},
    ): Promise<string> => {
        const response = await postJson(path, { callbackURL: "/dashboard", provider: "acme", ...targets });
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

    /** Rebuild the instance on the SQL store the package ships, which reads dates back from integer columns. */
    const useStore = (store: "memory" | "sql"): void => {
        if (store === "sql") {
            const audited = withAuthAudit(options, { executor });

            materialiseAuthSchema(sqlite, { ...audited, database: undefined });
            auth = createAuth({ ...audited, database: lunoraAuthAdapter(createSqlAuthStore(executor)) });
        }
    };

    const linkedAccounts = async (): Promise<number> => {
        const listed = await send("/list-accounts");
        const accounts: { providerId: string }[] = await listed.json();

        return accounts.filter((account) => account.providerId === "acme").length;
    };

    it("records a link whose callbackURL names an error as a successful account link", async () => {
        expect.assertions(3);

        await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });

        const state = await startAtProvider("/link-social", { callbackURL: "/dashboard?error=none" });
        const response = await send(`/callback/acme?code=c&state=${state}`);

        expect(response.headers.get("location")).toBe("/dashboard?error=none");
        await expect(linkedAccounts()).resolves.toBe(1);
        await expect(recorded()).resolves.toStrictEqual([["account-link", "success"]]);
    });

    it("records a refused link as a failed account link, not a failed sign-in", async () => {
        expect.assertions(3);

        await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });
        providerEmail = "someone-else@example.com";

        const state = await startAtProvider("/link-social");
        const response = await send(`/callback/acme?code=c&state=${state}`);

        expect(response.headers.get("location")).toContain("error=email_does_not_match");
        await expect(linkedAccounts()).resolves.toBe(0);
        await expect(recorded()).resolves.toStrictEqual([["account-link", "failure"]]);
    });

    it.each(["memory", "sql"] as const)(
        "tells a link that worked from one that failed when the callbackURL reads as the failure's target (%s store)",
        async (store) => {
            expect.assertions(4);

            useStore(store);

            await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });
            providerEmail = "someone-else@example.com";

            const refused = await send(`/callback/acme?code=c&state=${await startAtProvider("/link-social", { errorCallbackURL: "/linked" })}`);
            // The target a refused link is sent to, named as the callbackURL of the next two links.
            const lookalike = { callbackURL: refused.headers.get("location") ?? "", errorCallbackURL: "/linked" };

            const refusedAgain = await send(`/callback/acme?code=c&state=${await startAtProvider("/link-social", lookalike)}`);

            providerEmail = EMAIL;

            const linked = await send(`/callback/acme?code=c&state=${await startAtProvider("/link-social", lookalike)}`);

            expect(refusedAgain.headers.get("location")).toBe(lookalike.callbackURL);
            expect(linked.headers.get("location")).toBe(lookalike.callbackURL);
            await expect(linkedAccounts()).resolves.toBe(1);
            await expect(recorded()).resolves.toStrictEqual([
                ["account-link", "failure"],
                ["account-link", "failure"],
                ["account-link", "success"],
            ]);
        },
    );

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

    it.each(["memory", "sql"] as const)(
        "records a refused link as a failure when the user already has an account from that provider (%s store)",
        async (store) => {
            expect.assertions(2);

            useStore(store);

            await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });
            await send(`/callback/acme?code=c&state=${await startAtProvider("/link-social")}`);

            // The account above is written before this request starts; only the clock moves, so the read below can tell.
            vi.useFakeTimers({ now: Date.now() + 5000, toFake: ["Date"] });
            providerEmail = "someone-else@example.com";

            const refused = await send(`/callback/acme?code=c&state=${await startAtProvider("/link-social", { errorCallbackURL: "/linked" })}`);
            const lookalike = { callbackURL: refused.headers.get("location") ?? "", errorCallbackURL: "/linked" };
            const refusedAgain = await send(`/callback/acme?code=c&state=${await startAtProvider("/link-social", lookalike)}`);

            expect(refusedAgain.headers.get("location")).toBe(lookalike.callbackURL);
            await expect(recorded()).resolves.toStrictEqual([
                ["account-link", "success"],
                ["account-link", "failure"],
                ["account-link", "failure"],
            ]);
        },
    );

    it.each(["memory", "sql"] as const)(
        "records a repeated link of an account the user has as a success when the callbackURL reads as a failure's target (%s store)",
        async (store) => {
            expect.assertions(2);

            useStore(store);
            await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });
            await send(`/callback/acme?code=c&state=${await startAtProvider("/link-social")}`);

            vi.useFakeTimers({ now: Date.now() + 5000, toFake: ["Date"] });
            providerEmail = "someone-else@example.com";

            const refused = await send(`/callback/acme?code=c&state=${await startAtProvider("/link-social", { errorCallbackURL: "/linked" })}`);
            const lookalike = { callbackURL: refused.headers.get("location") ?? "", errorCallbackURL: "/linked" };

            providerEmail = EMAIL;

            // The same provider account again: better-auth updates the row it already has.
            const relinked = await send(`/callback/acme?code=c&state=${await startAtProvider("/link-social", lookalike)}`);

            expect(relinked.headers.get("location")).toBe(lookalike.callbackURL);
            await expect(recorded()).resolves.toStrictEqual([
                ["account-link", "success"],
                ["account-link", "failure"],
                ["account-link", "success"],
            ]);
        },
    );

    it("records a link completed through the OAuth proxy as a successful account link", async () => {
        expect.assertions(3);

        auth = createMemoryAuth(
            withAuthAudit({ ...options, plugins: [...(options.plugins ?? []), oAuthProxy({ productionURL: "http://production.example" })] }, { executor }),
        );

        await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });

        const proxied = await send(`/callback/acme?code=c&state=${await startAtProvider("/link-social", { callbackURL: "/dashboard?error=none" })}`);
        const completed = await send((proxied.headers.get("location") ?? "").slice(BASE.length));

        expect(completed.headers.get("location")).toBe("/dashboard?error=none");
        await expect(linkedAccounts()).resolves.toBe(1);
        // The first hop hands the browser to the proxied completion, which records the link; the hop itself writes no row.
        await expect(recorded()).resolves.toStrictEqual([["account-link", "success"]]);
    });

    it("records a verified email as a success when its callbackURL names an error", async () => {
        expect.assertions(4);

        await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });
        await postJson("/send-verification-email", { email: EMAIL });

        const callbackURL = encodeURIComponent("/dashboard?error=none");
        const verified = await send(`/verify-email?token=${verificationToken}&callbackURL=${callbackURL}`);
        const refused = await send(`/verify-email?token=${verificationToken}x&callbackURL=${callbackURL}`);
        const current = await send("/get-session?disableCookieCache=true");
        const session: { user: { emailVerified: boolean } } = await current.json();

        expect(verified.headers.get("location")).toBe("/dashboard?error=none");
        expect(refused.headers.get("location")).toContain("error=none&error=");
        expect(session.user.emailVerified).toBe(true);
        await expect(recorded()).resolves.toStrictEqual([
            ["email-verification", "success"],
            ["email-verification", "failure"],
        ]);
    });

    it("compares a callbackURL with the Location it becomes, which drops surrounding whitespace", async () => {
        expect.assertions(2);

        await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });
        await postJson("/send-verification-email", { email: EMAIL });

        const response = await send(`/verify-email?token=${verificationToken}&callbackURL=${encodeURIComponent("/dashboard?error=none\t")}`);

        expect(response.headers.get("location")).toBe("/dashboard?error=none");
        await expect(recorded()).resolves.toStrictEqual([["email-verification", "success"]]);
    });

    const deleteWith = async (callbackURL: string): Promise<Response> => {
        await postJson("/sign-up/email", { email: EMAIL, name: "Ada", password: PASSWORD });
        await postJson("/delete-user", {});

        return send(`/delete-user/callback?token=${deletionToken}&callbackURL=${encodeURIComponent(callbackURL)}`);
    };

    it("records a confirmed account deletion as a success", async () => {
        expect.assertions(2);

        const response = await deleteWith("/goodbye");

        expect(response.headers.get("location")).toBe("/goodbye");
        await expect(recorded()).resolves.toStrictEqual([["user-delete", "success"]]);
    });

    it("records a confirmed account deletion as a success when its callbackURL names an error", async () => {
        expect.assertions(2);

        const response = await deleteWith("/goodbye?error=none");

        expect(response.headers.get("location")).toBe("/goodbye?error=none");
        await expect(recorded()).resolves.toStrictEqual([["user-delete", "success"]]);
    });

    /** An after-hook context for an endpoint that answered with a redirect to `location`. */
    const redirected = (path: string, location: string, request: { method?: string; query?: Record<string, unknown> } = {}) => {
        return {
            context: { returned: new APIError("FOUND", undefined, new Headers({ location })) },
            method: request.method ?? "GET",
            path,
            query: request.query,
        };
    };

    it("records a sign-out that redirects to a client's logout target as a success, whatever the target names", () => {
        expect.assertions(2);

        const target = "https://rp.example/signed-out?error=none&state=s";

        expect(buildAuditEntry(redirected("/oauth2/end-session", target))).toMatchObject({ event: "sign-out", outcome: "success" });
        expect(buildAuditEntry(redirected("/oauth2/end-session/confirm", target, { method: "POST" }))).toMatchObject({
            event: "sign-out",
            outcome: "success",
        });
    });

    it("records a single logout by whether it carried logout data, not by an error in its RelayState", () => {
        expect.assertions(2);

        const path = "/sso/saml2/sp/slo/:providerId";

        expect(
            buildAuditEntry(redirected(path, "/signed-out?error=none", { query: { RelayState: "/signed-out?error=none", SAMLResponse: "response" } })),
        ).toMatchObject({ event: "sign-out", outcome: "success" });
        expect(
            buildAuditEntry(
                redirected(path, "/signed-out?error=invalid_request&error_description=missing_logout_data", { query: { RelayState: "/signed-out" } }),
            ),
        ).toMatchObject({ event: "sign-out", outcome: "failure" });
    });

    it("records no sign-in when the SAML consumer forwards a signed-in browser to a RelayState that names an error", () => {
        expect.assertions(3);

        const forward = {
            ...redirected("/sso/saml2/sp/acs/:providerId", "/dashboard?error=none", { query: { RelayState: "/dashboard?error=none" } }),
            context: {
                newSession: { user: { id: "u1" } },
                returned: new APIError("FOUND", undefined, new Headers({ location: "/dashboard?error=none" })),
            },
        };

        expect(buildAuditEntry(forward)).toBeUndefined();
        // Without a session the consumer sends the browser to the error page, which stays a failed sign-in.
        expect(buildAuditEntry(redirected("/sso/saml2/sp/acs/:providerId", "/error?error=invalid_request"))).toMatchObject({
            event: "sign-in",
            outcome: "failure",
        });
        // Naming the error page as the RelayState does not make that a forward.
        expect(
            buildAuditEntry(
                redirected("/sso/saml2/sp/acs/:providerId", "/error?error=invalid_request", { query: { RelayState: "/error?error=invalid_request" } }),
            ),
        ).toMatchObject({ event: "sign-in", outcome: "failure" });
    });
});
