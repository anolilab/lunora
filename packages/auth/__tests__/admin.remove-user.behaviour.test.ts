import { memoryAdapter } from "better-auth/adapters/memory";
import { describe, expect, it, vi } from "vitest";

import { createAuthAdmin } from "../src/admin";
import { createAuth } from "../src/create-auth";
import { admin, organization, twoFactor } from "../src/plugins";

/**
 * `removeUser` against the real better-auth runtime on an in-memory adapter: an app's
 * `databaseHooks.user.delete.before` must be able to refuse it, and a refusal must leave
 * every row as it was.
 */

const SECRET = "x".repeat(32);

type Database = Record<string, unknown[]>;
type DeleteHook = () => boolean | Promise<boolean | undefined> | undefined;

/** A plane with the organization and two-factor tables, a user who owns one organization (with a co-owner) and is a plain member of another, and a session and a 2FA row. */
const createFixture = async (beforeDelete?: DeleteHook) => {
    const database: Database = { account: [], invitation: [], member: [], organization: [], session: [], twoFactor: [], user: [], verification: [] };
    const auth = createAuth({
        baseURL: "http://localhost",
        database: memoryAdapter(database),
        databaseHooks: beforeDelete ? { user: { delete: { before: async () => beforeDelete() } } } : undefined,
        emailAndPassword: { enabled: true },
        plugins: [admin(), organization(), twoFactor()],
        secret: SECRET,
    });
    const plane = createAuthAdmin(auth);
    const { adapter, internalAdapter } = await auth.$context;

    const user = await plane.createUser({ email: "target@example.com", name: "Target" });
    const coOwner = await plane.createUser({ email: "co-owner@example.com", name: "CoOwner" });
    const owned = await plane.createOrganization({ name: "Owned Co", ownerId: user.id });
    const joined = await plane.createOrganization({ name: "Joined Co", ownerId: coOwner.id });

    await plane.addMember({ organizationId: owned.id, role: "owner", userId: coOwner.id });
    await plane.addMember({ organizationId: joined.id, userId: user.id });

    const now = new Date();

    database["session"]?.push({ createdAt: now, expiresAt: new Date(now.getTime() + 3_600_000), id: "s1", token: "t1", updatedAt: now, userId: user.id });
    database["twoFactor"]?.push({ backupCodes: "codes", id: "tf1", secret: "totp-secret", userId: user.id });

    return { adapter, database, internalAdapter, plane, user };
};

/** A copy of every table, to compare after a refused removal. */
const snapshot = (database: Database): Database => structuredClone(database);

const rowsOf = (database: Database, model: string, field: string, userId: string): unknown[] =>
    (database[model] ?? []).filter((row) => (row as Record<string, unknown>)[field] === userId);

describe("createAuthAdmin removeUser and the user.delete.before hook", () => {
    it("leaves every row as it was when the hook throws", async () => {
        expect.assertions(2);

        const { database, plane, user } = await createFixture(() => {
            throw new Error("delete the account through the app");
        });
        const before = snapshot(database);

        await expect(plane.removeUser({ userId: user.id })).rejects.toThrow(/delete the account through the app/u);
        expect(database).toStrictEqual(before);
    });

    it("reports a refusal, and leaves every row as it was, when the hook returns false", async () => {
        expect.assertions(3);

        const { database, plane, user } = await createFixture(() => false);
        const before = snapshot(database);
        const result = await plane.removeUser({ userId: user.id }).then(
            () => undefined,
            (error: unknown) => error as { code?: string },
        );

        expect(result).toBeDefined();
        expect(result?.code).toBe("USER_DELETE_REFUSED");
        // The owner role the user held in the organization they own is back, as are their session and 2FA row.
        expect(database).toStrictEqual(before);
    });

    it("runs the hook once, and removes everything, when it allows the delete", async () => {
        expect.assertions(6);

        const hook = vi.fn<DeleteHook>(() => true);
        const { database, plane, user } = await createFixture(hook);

        await plane.removeUser({ userId: user.id });

        expect(hook).toHaveBeenCalledTimes(1);
        expect(rowsOf(database, "user", "id", user.id)).toHaveLength(0);
        expect(rowsOf(database, "session", "userId", user.id)).toHaveLength(0);
        expect(rowsOf(database, "member", "userId", user.id)).toHaveLength(0);
        expect(rowsOf(database, "twoFactor", "userId", user.id)).toHaveLength(0);
        // The co-owner's rows are untouched.
        expect(database["member"]).toHaveLength(2);
    });

    it("still refuses to remove the last owner of an organization, before the hook is asked", async () => {
        expect.assertions(3);

        const hook = vi.fn<DeleteHook>(() => true);
        const { database, plane } = await createFixture(hook);
        const sole = await plane.createUser({ email: "sole@example.com", name: "Sole" });

        await plane.createOrganization({ name: "Sole Co", ownerId: sole.id });

        const before = snapshot(database);

        await expect(plane.removeUser({ userId: sole.id })).rejects.toThrow(/LAST_ORGANIZATION_OWNER|last owner/iu);
        expect(hook).not.toHaveBeenCalled();
        expect(database).toStrictEqual(before);
    });

    it("finishes the leftovers when the cascade failed midway, on a retry that does not ask the hook again", async () => {
        expect.assertions(6);

        const hook = vi.fn<DeleteHook>(() => true);
        const { adapter, database, plane, user } = await createFixture(hook);

        const remove = adapter.deleteMany.bind(adapter);
        let failed = false;

        vi.spyOn(adapter, "deleteMany").mockImplementation(async (query) => {
            if (!failed && query.model === "twoFactor") {
                failed = true;

                throw new Error("storage went away");
            }

            return remove(query);
        });

        await expect(plane.removeUser({ userId: user.id })).rejects.toThrow(/storage went away/u);

        // The user is already gone and some rows are left behind.
        expect(rowsOf(database, "user", "id", user.id)).toHaveLength(0);
        expect(rowsOf(database, "twoFactor", "userId", user.id)).toHaveLength(1);

        await plane.removeUser({ userId: user.id });

        expect(rowsOf(database, "twoFactor", "userId", user.id)).toHaveLength(0);
        expect(rowsOf(database, "member", "userId", user.id)).toHaveLength(0);
        expect(hook).toHaveBeenCalledTimes(1);
    });

    it("lets a retry remove the membership of a user who was the only owner of an organization", async () => {
        expect.assertions(2);

        const { database, plane } = await createFixture();

        // What a failed removal leaves behind: the user row is gone, their ownership row is not.
        database["member"]?.push({ createdAt: new Date(), id: "ghost", organizationId: "orphaned-org", role: "owner", userId: "gone-user" });

        await expect(plane.removeUser({ userId: "gone-user" })).resolves.toBeUndefined();
        expect(rowsOf(database, "member", "userId", "gone-user")).toHaveLength(0);
    });

    it("keeps the demotions when the delete fails after the user row went, and a retry finishes", async () => {
        expect.assertions(4);

        const { database, internalAdapter, plane, user } = await createFixture();
        const deleteUser = internalAdapter.deleteUser.bind(internalAdapter);

        vi.spyOn(internalAdapter, "deleteUser").mockImplementationOnce(async (userId) => {
            await deleteUser(userId);

            throw new Error("lost the connection after the delete");
        });

        await expect(plane.removeUser({ userId: user.id })).rejects.toThrow(/lost the connection/u);
        // The row is gone, so the demotion is not undone: restoring ownership to a user who no longer exists would help nobody.
        expect(rowsOf(database, "user", "id", user.id)).toHaveLength(0);
        // The user's ownership was demoted before the delete, and stays demoted: no one is left to own it.
        expect((rowsOf(database, "member", "userId", user.id) as { role: string }[]).map((row) => row.role)).toStrictEqual(["member", "member"]);

        await plane.removeUser({ userId: user.id });

        expect(rowsOf(database, "member", "userId", user.id)).toHaveLength(0);
    });

    it("revokes cached sessions on a retry when the first attempt failed while clearing them", async () => {
        expect.assertions(5);

        const kv = new Map<string, string>();
        let failNextDelete = false;
        const database: Database = { account: [], session: [], user: [], verification: [] };
        const auth = createAuth({
            baseURL: "http://localhost",
            database: memoryAdapter(database),
            emailAndPassword: { enabled: true },
            plugins: [admin()],
            secondaryStorage: {
                delete: async (key) => {
                    if (failNextDelete) {
                        failNextDelete = false;

                        throw new Error("kv went away");
                    }

                    kv.delete(key);
                },
                get: async (key) => kv.get(key) ?? null,
                getAndDelete: async (key) => {
                    const value = kv.get(key) ?? null;

                    kv.delete(key);

                    return value;
                },
                increment: async (key) => {
                    const next = Number(kv.get(key) ?? 0) + 1;

                    kv.set(key, String(next));

                    return next;
                },
                set: async (key, value) => {
                    kv.set(key, value);
                },
            },
            secret: SECRET,
        });
        const plane = createAuthAdmin(auth);
        const { internalAdapter } = await auth.$context;
        const user = await plane.createUser({ email: "cached@example.com", name: "Cached" });
        const session = await internalAdapter.createSession(user.id);

        expect(kv.has(session.token)).toBe(true);

        // The cached session is the last thing the delete clears, after the user row is gone.
        failNextDelete = true;

        await expect(plane.removeUser({ userId: user.id })).rejects.toThrow(/kv went away/u);
        expect(rowsOf(database, "user", "id", user.id)).toHaveLength(0);

        await plane.removeUser({ userId: user.id });

        expect(kv.has(session.token)).toBe(false);
        expect(kv.has(`active-sessions-${user.id}`)).toBe(false);
    });
});
