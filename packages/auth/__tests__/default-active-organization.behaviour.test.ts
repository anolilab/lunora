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
    userId: string;
}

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

    const signUp = async (email: string): Promise<string> => {
        const { user } = await auth.api.signUpEmail({ body: { email, name: email, password: PASSWORD } });

        return user.id as string;
    };

    /** Signs in and returns the session row that sign-in created. */
    const signIn = async (email: string): Promise<SessionRow> => {
        const { token } = await auth.api.signInEmail({ body: { email, password: PASSWORD } });
        const row = (database["session"] as SessionRow[]).find((session) => session.token === token);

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

    it("prefers the organization of the user's most recent earlier session", async () => {
        expect.assertions(1);

        const userId = await signUp("many@example.com");

        await adminApi.createOrganization({ name: "First", ownerId: userId });

        const second = await adminApi.createOrganization({ name: "Second", ownerId: userId });
        const earlier = await signIn("many@example.com");

        // As if the user had switched to the second organization in that session.
        earlier.activeOrganizationId = second.id;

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
});
