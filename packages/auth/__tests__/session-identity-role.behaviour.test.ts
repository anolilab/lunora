import { admin } from "better-auth/plugins/admin";
import { describe, expect, it } from "vitest";

import type { LunoraAuth, LunoraAuthOptions } from "../src/create-auth";
import { resolveSessionIdentity } from "../src/session-identity";
import CookieJar from "./helpers/cookie-jar";
import createMemoryAuth from "./helpers/memory-auth";

/**
 * The identity's `role` claim is what RLS role checks read, so it may only carry a
 * column the user cannot write. better-auth lets the sign-up and update-user bodies set
 * any `additionalFields` column whose `input` is not `false`. `admin()` declares `role`
 * `input: false`, and its definition wins over an app's own `additionalFields.role`.
 */

const PASSWORD = "correct horse battery staple";
const ORIGIN = "https://example.test";

type AuthOptions = Omit<LunoraAuthOptions, "database">;

const base: AuthOptions = { baseURL: ORIGIN, emailAndPassword: { enabled: true }, rateLimit: { enabled: false }, secret: "x".repeat(32) };
const writableRole: AuthOptions = { ...base, user: { additionalFields: { role: { required: false, type: "string" } } } };
const lockedRole: AuthOptions = { ...base, user: { additionalFields: { role: { input: false, required: false, type: "string" } } } };
const adminPlugin: AuthOptions = { ...base, plugins: [admin()] };
const adminPluginWithWritableRole: AuthOptions = { ...writableRole, plugins: [admin()] };

const post = async (auth: LunoraAuth, jar: CookieJar, path: string, body: Record<string, unknown>): Promise<Response> => {
    const headers = jar.headers();

    headers.set("content-type", "application/json");
    headers.set("origin", ORIGIN);

    const response = await auth.handler(new Request(`${ORIGIN}/api/auth${path}`, { body: JSON.stringify(body), headers, method: "POST" }));

    jar.absorb(response.headers);

    return response;
};

/** Signs a user up through the real handler, returning the auth instance and the user's cookies. */
const signUp = async (options: AuthOptions, body: Record<string, unknown> = {}): Promise<{ auth: LunoraAuth; jar: CookieJar; userId: string }> => {
    const auth = createMemoryAuth(options);
    const jar = new CookieJar();
    const response = await post(auth, jar, "/sign-up/email", { email: "mallory@example.test", name: "Mallory", password: PASSWORD, ...body });

    expect(response.status).toBe(200);

    const { user } = await response.json<{ user: { id: string } }>();

    return { auth, jar, userId: user.id };
};

/**
 * Writes the role the way only the server can, straight through better-auth's adapter,
 * then signs in again so a cookie-cached session cannot still hold the old row.
 */
const setRoleOnServer = async (auth: LunoraAuth, jar: CookieJar, userId: string, role: string): Promise<void> => {
    const { internalAdapter } = await auth.$context;

    await internalAdapter.updateUser(userId, { role });

    const signIn = await post(auth, jar, "/sign-in/email", { email: "mallory@example.test", password: PASSWORD });

    expect(signIn.status).toBe(200);
};

/** The role better-auth's own session carries, so a test can show the body write landed. */
const storedRole = async (auth: LunoraAuth, jar: CookieJar): Promise<unknown> => {
    const session = await auth.api.getSession({ headers: jar.headers() });
    // The instance's static type knows no app columns; widen it to read the one the test declared.
    const user: Record<string, unknown> | undefined = session?.user;

    return user?.["role"];
};

describe("resolveSessionIdentity role claim", () => {
    it("drops a role the user set in the sign-up body of a writable role column", async () => {
        expect.hasAssertions();

        const { auth, jar } = await signUp(writableRole, { role: "admin" });

        await expect(storedRole(auth, jar)).resolves.toBe("admin");

        const identity = await resolveSessionIdentity(auth, jar.headers());

        expect(identity?.userId).toBeTypeOf("string");
        expect(identity).not.toHaveProperty("role");
    });

    it("drops a role the user set through update-user on a writable role column", async () => {
        expect.hasAssertions();

        const { auth, jar } = await signUp(writableRole);

        const update = await post(auth, jar, "/update-user", { role: "admin" });

        expect(update.status).toBe(200);
        await expect(storedRole(auth, jar)).resolves.toBe("admin");
        await expect(resolveSessionIdentity(auth, jar.headers())).resolves.not.toHaveProperty("role");
    });

    it("keeps forwarding admin()'s role when the app declares the column too, since the body still cannot set it", async () => {
        expect.hasAssertions();

        // better-auth checks a request body against the plugin's `input: false` definition.
        const refused = await post(createMemoryAuth(adminPluginWithWritableRole), new CookieJar(), "/sign-up/email", {
            email: "eve@example.test",
            name: "Eve",
            password: PASSWORD,
            role: "admin",
        });

        expect(refused.status).toBe(400);

        const { auth, jar } = await signUp(adminPluginWithWritableRole);

        const update = await post(auth, jar, "/update-user", { role: "admin" });

        expect(update.status).toBe(400);
        await expect(resolveSessionIdentity(auth, jar.headers())).resolves.toHaveProperty("role", "user");
    });

    it("drops a server-written role while the column stays writable", async () => {
        expect.hasAssertions();

        // The user could overwrite it at any time, so even a value the server wrote is not trusted.
        const { auth, jar, userId } = await signUp(writableRole);

        await setRoleOnServer(auth, jar, userId, "editor");

        await expect(resolveSessionIdentity(auth, jar.headers())).resolves.not.toHaveProperty("role");
    });

    it("forwards admin()'s role, which only an administrator can change", async () => {
        expect.hasAssertions();

        const { auth, jar, userId } = await signUp(adminPlugin);

        await expect(resolveSessionIdentity(auth, jar.headers())).resolves.toHaveProperty("role", "user");

        await setRoleOnServer(auth, jar, userId, "admin");

        await expect(resolveSessionIdentity(auth, jar.headers())).resolves.toHaveProperty("role", "admin");
    });

    it("forwards an input: false role column the server wrote", async () => {
        expect.hasAssertions();

        const { auth, jar, userId } = await signUp(lockedRole);

        await setRoleOnServer(auth, jar, userId, "editor");

        await expect(resolveSessionIdentity(auth, jar.headers())).resolves.toHaveProperty("role", "editor");
    });
});
