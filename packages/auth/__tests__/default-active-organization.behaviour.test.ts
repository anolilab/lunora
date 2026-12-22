import { memoryAdapter } from "better-auth/adapters/memory";
import { beforeEach, describe, expect, it } from "vitest";

import { createAuthAdmin } from "../src/admin";
import { createAuth } from "../src/create-auth";
import { defaultActiveOrganization, organization } from "../src/plugins";

const SECRET = "x".repeat(32);
const PASSWORD = "correct horse battery";

interface UserRow {
    email: string;
    id: string;
    lastActiveOrganizationId?: string | null;
}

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

    it("keeps the recently active organization of a user with more than 100 memberships", async () => {
        expect.assertions(1);

        const userId = await signUp("everywhere@example.com");

        database["member"] = Array.from({ length: 101 }, (_, index) => {
            return { createdAt: new Date(index), id: `m${String(index)}`, organizationId: `org${String(index)}`, role: "member", userId };
        });

        const earlier = await signIn("everywhere@example.com");

        earlier.activeOrganizationId = "org100";

        const session = await signIn("everywhere@example.com");

        expect(session.activeOrganizationId).toBe("org100");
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

    const users = (): UserRow[] => database["user"] as UserRow[];

    /** Signs in, switches to `organizationId` through the endpoint, then signs out everywhere. */
    const useThenSignOutEverywhere = async (email: string, organizationId: string): Promise<void> => {
        const signedIn = await auth.api.signInEmail({ body: { email, password: PASSWORD }, returnHeaders: true });

        await auth.api.setActiveOrganization({ body: { organizationId }, headers: new Headers({ cookie: cookieOf(signedIn.headers) }) });

        // Every device signs out: no session row is left to read an organization from.
        sessions().length = 0;
    };

    it("lands on the last organization used after every session is gone", async () => {
        expect.assertions(2);

        const userId = await signUp("back@example.com");

        await adminApi.createOrganization({ name: "First", ownerId: userId });

        const second = await adminApi.createOrganization({ name: "Second", ownerId: userId });

        await useThenSignOutEverywhere("back@example.com", second.id);

        expect(sessions()).toHaveLength(0);

        const session = await signIn("back@example.com");

        expect(session.activeOrganizationId).toBe(second.id);
    });

    it("falls back to the first organization when the remembered one was left", async () => {
        expect.assertions(1);

        const userId = await signUp("quit@example.com");
        const first = await adminApi.createOrganization({ name: "First", ownerId: userId });

        await adminApi.createOrganization({ name: "Second", ownerId: userId });

        const third = await adminApi.createOrganization({ name: "Third", ownerId: userId });

        await useThenSignOutEverywhere("quit@example.com", third.id);
        // The user leaves the remembered organization.
        database["member"] = (database["member"] as { organizationId: string }[]).filter((member) => member.organizationId !== third.id);

        const session = await signIn("quit@example.com");

        expect(session.activeOrganizationId).toBe(first.id);
    });

    it("records the organization on the user when it is set active", async () => {
        expect.assertions(2);

        const userId = await signUp("note@example.com");

        await adminApi.createOrganization({ name: "First", ownerId: userId });

        const second = await adminApi.createOrganization({ name: "Second", ownerId: userId });
        const signedIn = await auth.api.signInEmail({ body: { email: "note@example.com", password: PASSWORD }, returnHeaders: true });

        expect(users().find((user) => user.id === userId)?.lastActiveOrganizationId).toBeDefined();

        await auth.api.setActiveOrganization({ body: { organizationId: second.id }, headers: new Headers({ cookie: cookieOf(signedIn.headers) }) });

        expect(users().find((user) => user.id === userId)?.lastActiveOrganizationId).toBe(second.id);
    });

    it("signs in even when remembering the organization fails", async () => {
        expect.assertions(1);

        const userId = await signUp("flaky@example.com");

        await adminApi.createOrganization({ name: "First", ownerId: userId });
        await adminApi.createOrganization({ name: "Second", ownerId: userId });

        const { internalAdapter } = await auth.$context;
        const original = internalAdapter.updateUser;

        internalAdapter.updateUser = async () => {
            throw new Error("write failed");
        };

        try {
            const session = await signIn("flaky@example.com");

            expect(session.activeOrganizationId).toBeDefined();
        } finally {
            internalAdapter.updateUser = original;
        }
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

    it("reads earlier sessions from secondary storage when they are not in the database", async () => {
        expect.assertions(1);

        const store = new Map<string, string>();
        const storageAuth: any = createAuth({
            baseURL: "http://localhost",
            // No `session` table: with secondary storage and no database fallback, sessions live only in the store.
            database: memoryAdapter({ account: [], invitation: [], member: [], organization: [], user: [], verification: [] }),
            emailAndPassword: { enabled: true },
            plugins: [organization(), defaultActiveOrganization()],
            secondaryStorage: {
                delete: (key: string) => {
                    store.delete(key);
                },
                get: (key: string) => store.get(key) ?? null,
                getAndDelete: (key: string) => {
                    const value = store.get(key) ?? null;

                    store.delete(key);

                    return value;
                },
                increment: (key: string) => {
                    const next = Number(store.get(key) ?? 0) + 1;

                    store.set(key, String(next));

                    return next;
                },
                set: (key: string, value: string) => {
                    store.set(key, value);
                },
            },
            secret: SECRET,
        });
        const storageAdmin = createAuthAdmin(storageAuth);
        const { user } = await storageAuth.api.signUpEmail({ body: { email: "kv@example.com", name: "kv", password: PASSWORD } });

        await storageAdmin.createOrganization({ name: "First", ownerId: user.id });

        const second = await storageAdmin.createOrganization({ name: "Second", ownerId: user.id });
        const signedIn = await storageAuth.api.signInEmail({ body: { email: "kv@example.com", password: PASSWORD }, returnHeaders: true });

        await storageAuth.api.setActiveOrganization({ body: { organizationId: second.id }, headers: new Headers({ cookie: cookieOf(signedIn.headers) }) });

        const { token } = await storageAuth.api.signInEmail({ body: { email: "kv@example.com", password: PASSWORD } });
        const { internalAdapter } = await storageAuth.$context;
        const created = await internalAdapter.findSession(token);

        expect(created?.session.activeOrganizationId).toBe(second.id);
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
