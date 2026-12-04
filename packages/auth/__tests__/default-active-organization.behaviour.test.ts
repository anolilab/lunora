import { memoryAdapter } from "better-auth/adapters/memory";
import { beforeEach, describe, expect, it } from "vitest";

import { createAuthAdmin } from "../src/admin";
import { createAuth } from "../src/create-auth";
import { defaultActiveOrganization, organization } from "../src/plugins";

const SECRET = "x".repeat(32);
const PASSWORD = "correct horse battery";

interface SessionRow {
    activeOrganizationId?: string | null;
    token: string;
    updatedAt: Date;
    userId: string;
}

/** The `Cookie` header a browser would send back after a response that set `headers`' cookies. */
const cookieOf = (headers: Headers): string =>
    headers
        .getSetCookie()
        .map((cookie) => cookie.split(";")[0])
        .join("; ");

describe(defaultActiveOrganization, () => {
    let database: Record<string, unknown[]>;
    // `any` to reach plugin-contributed endpoints without re-deriving the generic chain.
    let auth: any;
    let adminApi: ReturnType<typeof createAuthAdmin>;

    beforeEach(() => {
        database = { account: [], invitation: [], member: [], organization: [], session: [], user: [], verification: [] };
        auth = createAuth({
            baseURL: "http://localhost",
            database: memoryAdapter(database),
            emailAndPassword: { enabled: true },
            plugins: [organization(), defaultActiveOrganization()],
            secret: SECRET,
        });
        adminApi = createAuthAdmin(auth);
    });

    const sessions = (): SessionRow[] => database["session"] as SessionRow[];

    const signUp = async (email: string): Promise<string> => {
        const { user } = await auth.api.signUpEmail({ body: { email, name: email, password: PASSWORD } });

        return user.id as string;
    };

    /** Signs in and returns the session row that sign-in created. */
    const signIn = async (email: string): Promise<SessionRow> => {
        const { token } = await auth.api.signInEmail({ body: { email, password: PASSWORD } });
        const row = sessions().find((session) => session.token === token);

        if (row === undefined) {
            throw new Error("sign-in stored no session");
        }

        return row;
    };

    it("leaves a user with no membership outside any organization", async () => {
        expect.assertions(1);

        await signUp("solo@example.com");

        const session = await signIn("solo@example.com");

        expect(session.activeOrganizationId ?? undefined).toBeUndefined();
    });

    it("starts the session in the user's only organization", async () => {
        expect.assertions(1);

        const userId = await signUp("one@example.com");
        const org = await adminApi.createOrganization({ name: "Acme", ownerId: userId });

        const session = await signIn("one@example.com");

        expect(session.activeOrganizationId).toBe(org.id);
    });

    it("prefers the organization of the user's most recently active earlier session", async () => {
        expect.assertions(1);

        const userId = await signUp("many@example.com");
        const first = await adminApi.createOrganization({ name: "First", ownerId: userId });
        const second = await adminApi.createOrganization({ name: "Second", ownerId: userId });
        const older = await signIn("many@example.com");
        const newer = await signIn("many@example.com");

        // Two devices, each in a different organization; the one active more recently wins.
        older.activeOrganizationId = first.id;
        older.updatedAt = new Date(1000);
        newer.activeOrganizationId = second.id;
        newer.updatedAt = new Date(2000);

        const session = await signIn("many@example.com");

        expect(session.activeOrganizationId).toBe(second.id);
    });

    it("falls back to the first organization joined when no earlier session names a current one", async () => {
        expect.assertions(1);

        const userId = await signUp("left@example.com");
        const first = await adminApi.createOrganization({ name: "First", ownerId: userId });

        await adminApi.createOrganization({ name: "Second", ownerId: userId });

        const earlier = await signIn("left@example.com");

        // An organization the user no longer belongs to.
        earlier.activeOrganizationId = "gone";

        const session = await signIn("left@example.com");

        expect(session.activeOrganizationId).toBe(first.id);
    });

    it("keeps an organization the session was created with", async () => {
        expect.assertions(1);

        const userId = await signUp("chosen@example.com");

        await adminApi.createOrganization({ name: "First", ownerId: userId });

        const second = await adminApi.createOrganization({ name: "Second", ownerId: userId });
        const { internalAdapter } = await auth.$context;
        const created = await internalAdapter.createSession(userId, false, { activeOrganizationId: second.id });

        expect(created.activeOrganizationId).toBe(second.id);
    });

    it("keeps the request session's organization when a password change revokes the others", async () => {
        expect.assertions(1);

        const userId = await signUp("rotate@example.com");

        await adminApi.createOrganization({ name: "First", ownerId: userId });

        const second = await adminApi.createOrganization({ name: "Second", ownerId: userId });
        const signedIn = await auth.api.signInEmail({ body: { email: "rotate@example.com", password: PASSWORD }, returnHeaders: true });
        const switched = await auth.api.setActiveOrganization({
            body: { organizationId: second.id },
            headers: new Headers({ cookie: cookieOf(signedIn.headers) }),
            returnHeaders: true,
        });

        await auth.api.changePassword({
            body: { currentPassword: PASSWORD, newPassword: `${PASSWORD}!`, revokeOtherSessions: true },
            headers: new Headers({ cookie: [cookieOf(signedIn.headers), cookieOf(switched.headers)].filter(Boolean).join("; ") }),
        });

        // Every earlier session is gone, so only the request's own session can say which organization was in use.
        expect(sessions().at(-1)?.activeOrganizationId).toBe(second.id);
    });

    it("refuses to start without the organization plugin", async () => {
        expect.assertions(1);

        const withoutOrganizations = createAuth({
            baseURL: "http://localhost",
            database: memoryAdapter({ account: [], session: [], user: [], verification: [] }),
            plugins: [defaultActiveOrganization()],
            secret: SECRET,
        }) as unknown as { $context: Promise<unknown> };

        await expect(withoutOrganizations.$context).rejects.toThrow(/organization\(\) plugin/u);
    });
});
