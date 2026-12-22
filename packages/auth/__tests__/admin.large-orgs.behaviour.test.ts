import { memoryAdapter } from "better-auth/adapters/memory";
import { beforeEach, describe, expect, it } from "vitest";

import { createAuthAdmin } from "../src/admin";
import type { LunoraAuthOptions } from "../src/create-auth";
import { createAuth } from "../src/create-auth";
import { admin, organization } from "../src/plugins";
import { apiKey } from "../src/plugins-api-key";
import { passkey } from "../src/plugins-passkey";
import memoryTables from "./helpers/memory-tables";

/**
 * better-auth's `findMany` returns 100 rows when no limit is given. Each case puts
 * the row that decides the outcome after the first 100.
 */

const PAGE = 100;

interface MemberRow {
    id: string;
    organizationId: string;
    role: string;
    userId: string;
}

describe("createAuthAdmin past better-auth's default page of 100 rows", () => {
    let database: Record<string, unknown[]>;
    let adminApi: ReturnType<typeof createAuthAdmin>;

    beforeEach(() => {
        const options: LunoraAuthOptions = {
            baseURL: "http://localhost",
            emailAndPassword: { enabled: true },
            plugins: [admin(), apiKey(), passkey(), organization({ teams: { enabled: true } })],
            secret: "x".repeat(32),
        };

        database = memoryTables(options);
        adminApi = createAuthAdmin(createAuth({ ...options, database: memoryAdapter(database) }));
    });

    const seed = (model: string, rows: Record<string, unknown>[]): void => {
        database[model]?.push(
            ...rows.map((row) => {
                return { createdAt: new Date(), ...row };
            }),
        );
    };

    const members = (): MemberRow[] => database["member"] as MemberRow[];

    const page = (row: (index: number) => Record<string, unknown>): Record<string, unknown>[] => Array.from({ length: PAGE }, (_, index) => row(index));

    it("demotes an owner when the other owner is past the first page", async () => {
        expect.assertions(1);

        seed("member", [
            { id: "first", organizationId: "org", role: "owner", userId: "first" },
            ...page((index) => {
                return { id: `m${String(index)}`, organizationId: "org", role: "member", userId: `u${String(index)}` };
            }),
            { id: "second", organizationId: "org", role: "owner", userId: "second" },
        ]);

        await adminApi.updateMemberRole({ memberId: "first", role: "member" });

        expect(members().find((row) => row.id === "first")?.role).toBe("member");
    });

    it("refuses to remove a user who is the last owner of an organization past the first page", async () => {
        expect.assertions(2);

        seed("user", [{ email: "u@example.com", id: "u", name: "U" }]);
        seed("member", [
            ...page((index) => {
                return { id: `m${String(index)}`, organizationId: `org${String(index)}`, role: "member", userId: "u" };
            }),
            { id: "owned", organizationId: "owned-org", role: "owner", userId: "u" },
        ]);

        await expect(adminApi.removeUser({ userId: "u" })).rejects.toMatchObject({ code: "LAST_ORGANIZATION_OWNER" });
        expect(members().find((row) => row.id === "owned")?.role).toBe("owner");
    });

    it.each([
        ["removeMember", (): Promise<void> => adminApi.removeMember({ memberId: "m" })],
        ["deleteOrganization", (): Promise<void> => adminApi.deleteOrganization({ organizationId: "org" })],
    ])("%s clears the team memberships of teams past the first page", async (_method, remove) => {
        expect.assertions(1);

        seed("organization", [{ id: "org", name: "Org", slug: "org" }]);
        seed("member", [{ id: "m", organizationId: "org", role: "member", userId: "u" }]);
        seed("team", [
            ...page((index) => {
                return { id: `t${String(index)}`, name: "T", organizationId: "org" };
            }),
            { id: "last", name: "T", organizationId: "org" },
        ]);
        seed("teamMember", [{ id: "tm", teamId: "last", userId: "u" }]);

        await remove();

        expect(database["teamMember"]).toStrictEqual([]);
    });

    it("attributes an invitation to the owner past the first page, not to a role that only contains the word", async () => {
        expect.assertions(1);

        seed("member", [
            ...page((index) => {
                return { id: `m${String(index)}`, organizationId: "org", role: "nonowner", userId: `u${String(index)}` };
            }),
            { id: "owner", organizationId: "org", role: "owner", userId: "owner" },
        ]);

        const invitation = await adminApi.inviteMember({ email: "new@example.com", organizationId: "org" });

        expect((invitation as unknown as { inviterId: string }).inviterId).toBe("owner");
    });

    it.each([
        ["listAccounts", "account", "userId", (): Promise<unknown[]> => adminApi.listAccounts({ userId: "u" })],
        ["listApiKeys", "apikey", "referenceId", (): Promise<unknown[]> => adminApi.listApiKeys({ userId: "u" })],
        ["listPasskeys", "passkey", "userId", (): Promise<unknown[]> => adminApi.listPasskeys({ userId: "u" })],
    ])("%s returns every row of the user", async (_method, model, field, list) => {
        expect.assertions(1);

        seed(model, [
            ...page((index) => {
                return { [field]: "u", id: `r${String(index)}` };
            }),
            { [field]: "u", id: "last" },
        ]);

        await expect(list()).resolves.toHaveLength(PAGE + 1);
    });
});
