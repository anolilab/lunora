import { memoryAdapter } from "better-auth/adapters/memory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthAdmin } from "../src/admin";
import { createAuth } from "../src/create-auth";
import { admin, inviteOnly } from "../src/plugins";

/**
 * `AuthAdmin.ensureUser` against the real better-auth runtime on an in-memory adapter (no mocks): the sign-ins
 * below go through better-auth's own `signInEmail`, so a credential that was written wrongly fails here.
 */

const SECRET = "x".repeat(32);
// Built at runtime: a password-looking literal does not belong in the repository.
const PASSWORD = "a".repeat(16);
const NEXT_PASSWORD = "b".repeat(16);

/** An app-defined column, the kind `data` exists to carry. */
const APP_FIELDS = { user: { additionalFields: { plan: { required: false, type: "string" } } } };

/** Columns the auth plane owns, each set to a value that would change the account if `data` reached it. */
const OWNED_FIELDS = {
    banExpires: new Date(0),
    banned: true,
    banReason: "seeded",
    createdAt: new Date(0),
    email: "other@example.com",
    emailVerified: true,
    id: "forged-id",
    isAnonymous: true,
    name: "Mallory",
    plan: "pro",
    role: "admin",
    updatedAt: new Date(0),
};

const seedMemoryDatabase = (): Record<string, unknown[]> => {
    return { account: [], session: [], signUpBootstrap: [], signUpInvitation: [], user: [], verification: [] };
};

describe("authAdmin.ensureUser", () => {
    let database: Record<string, unknown[]>;
    // `any` reaches plugin-contributed endpoints without re-deriving the generic chain.
    let auth: any;
    let adminApi: ReturnType<typeof createAuthAdmin>;

    /** Rebuild `auth` over the shared `database`, so a spec can vary the plugins and hooks. */
    const build = (plugins: unknown[], extra: Record<string, unknown> = {}): void => {
        auth = createAuth({
            baseURL: "http://localhost",
            database: memoryAdapter(database),
            emailAndPassword: { enabled: true },
            plugins: plugins as never,
            secret: SECRET,
            ...extra,
        });
        adminApi = createAuthAdmin(auth);
    };

    const signIn = async (email: string, password: string): Promise<unknown> => auth.api.signInEmail({ body: { email, password } });

    const credentialAccounts = (): unknown[] => database["account"]?.filter((row) => (row as { providerId: string }).providerId === "credential") ?? [];

    beforeEach(() => {
        // `inviteOnly()` warns that password sign-up runs without verification; not what these specs are about.
        vi.spyOn(console, "warn").mockImplementation(() => {});

        database = seedMemoryDatabase();
        build([admin()]);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("creates a missing user who can sign in, and reports it as created", async () => {
        expect.assertions(4);

        const { created, user } = await adminApi.ensureUser({ email: "Ada@Example.com", emailVerified: true, name: "Ada", password: PASSWORD, role: "admin" });

        expect(created).toBe(true);
        expect(user).toMatchObject({ email: "ada@example.com", emailVerified: true, role: "admin" });
        expect(JSON.stringify(user)).not.toContain(PASSWORD);

        await expect(signIn("ada@example.com", PASSWORD)).resolves.toBeDefined();
    });

    it("mints a sign-up invitation first under inviteOnly(), so the create is admitted", async () => {
        expect.assertions(4);

        build([inviteOnly()]);

        await expect(adminApi.createUser({ email: "cold@example.com", name: "Cold" })).rejects.toThrow(/invite-only/);

        const { created } = await adminApi.ensureUser({ email: "ada@example.com", name: "Ada", password: PASSWORD });

        expect(created).toBe(true);
        expect(database["signUpInvitation"]).toHaveLength(1);

        await expect(signIn("ada@example.com", PASSWORD)).resolves.toBeDefined();
    });

    it("rotates the password on a re-run without a second user or credential account", async () => {
        expect.assertions(6);

        await adminApi.ensureUser({ email: "ada@example.com", name: "Ada", password: PASSWORD });

        const second = await adminApi.ensureUser({ email: "ADA@example.com", name: "Ada", password: NEXT_PASSWORD });

        expect(second.created).toBe(false);
        expect(database["user"]).toHaveLength(1);
        expect(credentialAccounts()).toHaveLength(1);

        await expect(signIn("ada@example.com", PASSWORD)).rejects.toThrow(/invalid/iu);
        await expect(signIn("ada@example.com", NEXT_PASSWORD)).resolves.toBeDefined();

        const third = await adminApi.ensureUser({ email: "ada@example.com", name: "Ada", password: NEXT_PASSWORD });

        expect(third.created).toBe(false);
    });

    it("sets the role again after the create, when a user.create.before hook strips it", async () => {
        expect.assertions(3);

        build([admin()], {
            databaseHooks: {
                user: {
                    create: {
                        before: async (user: Record<string, unknown>) => {
                            return { data: { ...user, role: "user" } };
                        },
                    },
                },
            },
        });

        // Without the second write the hook wins: this is what `ensureUser` has to undo.
        const plain = await adminApi.createUser({ email: "plain@example.com", name: "Plain", role: "admin" });

        expect(plain.role).toBe("user");

        const { user } = await adminApi.ensureUser({ email: "ada@example.com", name: "Ada", role: "admin" });

        expect(user.role).toBe("admin");
        expect((database["user"] as { email: string; role: string }[]).find((row) => row.email === "ada@example.com")?.role).toBe("admin");
    });

    it("links a credential account for an existing user that has none", async () => {
        expect.assertions(4);

        const bare = await adminApi.createUser({ email: "ada@example.com", name: "Ada" });

        expect(credentialAccounts()).toHaveLength(0);

        const { created, user } = await adminApi.ensureUser({ email: "ada@example.com", name: "Ada", password: PASSWORD });

        expect(created).toBe(false);
        expect(user.id).toBe(bare.id);

        await expect(signIn("ada@example.com", PASSWORD)).resolves.toBeDefined();
    });

    it("mints no invitation for an existing user, and leaves a spent one spent", async () => {
        expect.assertions(4);

        build([inviteOnly()]);

        await adminApi.ensureUser({ email: "ada@example.com", name: "Ada", password: PASSWORD });

        const [invitation] = database["signUpInvitation"] as { acceptedAt?: unknown; tokenHash: string }[];
        const before = { ...invitation };

        await adminApi.ensureUser({ email: "ada@example.com", name: "Ada", password: NEXT_PASSWORD, role: "member" });

        expect(database["signUpInvitation"]).toHaveLength(1);
        expect((database["signUpInvitation"] as { tokenHash: string }[])[0]?.tokenHash).toBe(before.tokenHash);
        expect((database["signUpInvitation"] as { acceptedAt?: unknown }[])[0]?.acceptedAt).toStrictEqual(before.acceptedAt);
        expect(database["user"]).toHaveLength(1);
    });

    it("updates role, emailVerified and data on an existing user, and keeps the address it was found by", async () => {
        expect.assertions(3);

        build([admin()], APP_FIELDS);

        await adminApi.ensureUser({ email: "ada@example.com", name: "Ada" });

        const { created, user } = await adminApi.ensureUser({
            data: { email: "other@example.com", plan: "pro" },
            email: "ada@example.com",
            emailVerified: true,
            name: "Ada",
            role: "admin",
        });

        expect(created).toBe(false);
        expect(user).toMatchObject({ email: "ada@example.com", emailVerified: true, plan: "pro", role: "admin" });
        expect(database["user"]).toHaveLength(1);
    });

    it("writes only app-settable fields from data when it creates a user", async () => {
        expect.assertions(4);

        build([admin()], APP_FIELDS);

        const { created, user } = await adminApi.ensureUser({ data: OWNED_FIELDS, email: "ada@example.com", name: "Ada" });
        const [row] = database["user"] as Record<string, unknown>[];

        expect(created).toBe(true);
        expect(user).toMatchObject({ banned: false, emailVerified: false, name: "Ada", plan: "pro" });
        expect(row).toMatchObject({ banned: false, emailVerified: false, name: "Ada", plan: "pro" });
        expect(row?.["role"]).not.toBe("admin");
    });

    it("leaves the account controls of an existing user alone when data names them", async () => {
        expect.assertions(5);

        build([admin()], APP_FIELDS);

        const first = await adminApi.ensureUser({ email: "ada@example.com", name: "Ada" });
        const { created, user } = await adminApi.ensureUser({ data: OWNED_FIELDS, email: "ada@example.com", name: "Ada" });
        const [row] = database["user"] as Record<string, unknown>[];

        expect(created).toBe(false);
        expect(user.id).toBe(first.user.id);
        expect(row).toMatchObject({ banned: false, emailVerified: false, id: first.user.id, name: "Ada", plan: "pro" });
        expect(row?.["role"]).not.toBe("admin");
        expect(row?.["createdAt"]).not.toStrictEqual(OWNED_FIELDS.createdAt);
    });

    it("lets the top-level role and emailVerified win over the same keys in data, on create and on re-run", async () => {
        expect.assertions(3);

        const input = { data: { emailVerified: false, role: "user" }, email: "ada@example.com", emailVerified: true, name: "Ada", role: "admin" };
        const first = await adminApi.ensureUser(input);
        const second = await adminApi.ensureUser(input);

        expect(first.user).toMatchObject({ emailVerified: true, role: "admin" });
        expect(second.user).toMatchObject({ emailVerified: true, role: "admin" });
        expect(second.created).toBe(false);
    });

    it.each([
        ["a blank role", "  "],
        ["an empty role array", []],
        ["a role array with a blank entry", ["admin", ""]],
    ])("refuses %s before touching the user, as the route does", async (_label, role) => {
        expect.assertions(2);

        await adminApi.ensureUser({ email: "ada@example.com", name: "Ada", role: "admin" });

        await expect(adminApi.ensureUser({ email: "ada@example.com", name: "Ada", role })).rejects.toMatchObject({ code: "ROLE_REQUIRED" });
        expect((database["user"] as { role: string }[])[0]?.role).toBe("admin");
    });

    describe("when the create fails under inviteOnly()", () => {
        const refusingCreate = {
            databaseHooks: {
                user: {
                    create: {
                        before: async () => {
                            throw new Error("refused by the app");
                        },
                    },
                },
            },
        };

        it("revokes the invitation it minted", async () => {
            expect.assertions(3);

            build([inviteOnly()], refusingCreate);

            await expect(adminApi.ensureUser({ email: "ada@example.com", name: "Ada" })).rejects.toThrow(/refused by the app/u);

            expect(database["user"]).toHaveLength(0);
            expect(database["signUpInvitation"]).toHaveLength(0);
        });

        it("leaves a pending invitation that was there before untouched", async () => {
            expect.assertions(2);

            build([inviteOnly()], refusingCreate);
            await adminApi.createSignUpInvitation({ email: "ada@example.com" });

            const before = { ...(database["signUpInvitation"] as Record<string, unknown>[])[0] };

            await expect(adminApi.ensureUser({ email: "ada@example.com", name: "Ada" })).rejects.toThrow(/refused by the app/u);

            expect(database["signUpInvitation"]).toStrictEqual([before]);
        });

        it("puts a spent invitation back as it was", async () => {
            expect.assertions(3);

            build([inviteOnly()], refusingCreate);
            database["signUpInvitation"]?.push({
                acceptedAt: new Date(1000),
                createdAt: new Date(0),
                email: "ada@example.com",
                expiresAt: new Date(2000),
                id: "inv-1",
                invitedBy: null,
                tokenHash: "spent-hash",
            });

            await expect(adminApi.ensureUser({ email: "ada@example.com", name: "Ada" })).rejects.toThrow(/refused by the app/u);

            expect(database["signUpInvitation"]).toHaveLength(1);
            expect(database["signUpInvitation"]?.[0]).toMatchObject({ acceptedAt: new Date(1000), expiresAt: new Date(2000), tokenHash: "spent-hash" });
        });
    });

    it("does not re-issue a pending invitation when it creates the user", async () => {
        expect.assertions(2);

        build([inviteOnly()]);
        await adminApi.createSignUpInvitation({ email: "ada@example.com" });

        const { tokenHash } = (database["signUpInvitation"] as { tokenHash: string }[])[0] as { tokenHash: string };
        const { created } = await adminApi.ensureUser({ email: "ada@example.com", name: "Ada" });

        expect(created).toBe(true);
        expect((database["signUpInvitation"] as { tokenHash: string }[])[0]?.tokenHash).toBe(tokenHash);
    });

    it("refuses a too-short password for a missing user before writing a user or an invitation", async () => {
        expect.assertions(3);

        build([inviteOnly()]);

        await expect(adminApi.ensureUser({ email: "ada@example.com", name: "Ada", password: "short" })).rejects.toMatchObject({ code: "PASSWORD_TOO_SHORT" });

        expect(database["user"]).toHaveLength(0);
        expect(database["signUpInvitation"]).toHaveLength(0);
    });

    it("refuses a password the deployment's rules reject, before touching an existing user", async () => {
        expect.assertions(2);

        await adminApi.ensureUser({ email: "ada@example.com", name: "Ada", password: PASSWORD });

        await expect(adminApi.ensureUser({ email: "ada@example.com", name: "Ada", password: "short" })).rejects.toMatchObject({ code: "PASSWORD_TOO_SHORT" });
        await expect(signIn("ada@example.com", PASSWORD)).resolves.toBeDefined();
    });
});
