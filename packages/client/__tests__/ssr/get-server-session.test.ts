import { describe, expect, it, vi } from "vitest";

import type { AuthLike } from "../../src/ssr/get-server-session";
import { getServerSession, requireServerSession } from "../../src/ssr/get-server-session";

const COOKIE_HEADER = "better-auth.session_token=abc123";

describe("getServerSession", () => {
    it("returns null when the auth stub resolves no session (no cookie)", async () => {
        expect.assertions(1);

        const auth: AuthLike = {
            api: {
                getSession: async () => null,
            },
        };

        const request = new Request("https://app.example.com/", {
            headers: { cookie: "" },
        });

        await expect(getServerSession(request, auth)).resolves.toBeNull();
    });

    it("returns the { user, session } shape when the auth stub resolves a session", async () => {
        expect.assertions(3);

        const resolved = {
            session: { id: "sess_1", token: "abc123" },
            user: { id: "user_1", name: "Ada" },
        };
        const getSession = vi.fn<(_input: { headers: Headers }) => Promise<typeof resolved>>(async (_input) => resolved);
        const auth: AuthLike<typeof resolved> = { api: { getSession } };

        const request = new Request("https://app.example.com/", {
            headers: { cookie: COOKIE_HEADER },
        });

        const result = await getServerSession(request, auth);

        expect(result).toEqual(resolved);
        // The request's Headers are forwarded verbatim to better-auth.
        expect(getSession).toHaveBeenCalledTimes(1);

        const call = getSession.mock.calls.at(0);

        expect(call?.[0].headers.get("cookie")).toBe(COOKIE_HEADER);
    });

    it("accepts a bare Headers object as the request source", async () => {
        expect.assertions(1);

        const resolved = { session: { id: "s" }, user: { id: "u" } };
        const auth: AuthLike<typeof resolved> = { api: { getSession: async () => resolved } };

        const headers = new Headers({ cookie: COOKIE_HEADER });

        await expect(getServerSession(headers, auth)).resolves.toEqual(resolved);
    });

    it("accepts a { headers } object and normalises an undefined result to null", async () => {
        expect.assertions(1);

        const auth: AuthLike<undefined> = {
            api: {
                getSession: () => undefined,
            },
        };

        const result = await getServerSession({ headers: new Headers() }, auth);

        expect(result).toBeNull();
    });
});

describe("requireServerSession", () => {
    const signedIn = { session: { id: "sess_1" }, user: { id: "user_1" } };

    it("returns the session when a visitor is signed in", async () => {
        expect.assertions(1);

        const auth: AuthLike<typeof signedIn> = { api: { getSession: async () => signedIn } };
        const request = new Request("https://app.example.com/account", { headers: { cookie: COOKIE_HEADER } });

        await expect(requireServerSession(request, auth, { redirectTo: "/login" })).resolves.toEqual(signedIn);
    });

    it("throws a 302 redirect to the login path for a signed-out GET", async () => {
        expect.assertions(3);

        const auth: AuthLike = { api: { getSession: async () => null } };
        const request = new Request("https://app.example.com/account");

        const thrown = await requireServerSession(request, auth, { redirectTo: "/login" }).catch((error: unknown) => error);

        expect(thrown).toBeInstanceOf(Response);
        expect((thrown as Response).status).toBe(302);
        expect((thrown as Response).headers.get("location")).toBe("/login");
    });

    it("uses 303 for a signed-out non-GET request so the form is not resubmitted", async () => {
        expect.assertions(1);

        const auth: AuthLike = { api: { getSession: async () => null } };
        const request = new Request("https://app.example.com/account", { method: "POST" });

        const thrown = (await requireServerSession(request, auth, { redirectTo: "/login" }).catch((error: unknown) => error)) as Response;

        expect(thrown.status).toBe(303);
    });
});
