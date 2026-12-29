import { describe, expect, it, vi } from "vitest";

import { LunoraAdminClient } from "../src/admin/admin-client";

describe("lunoraClient auth admin calls on a closed client", () => {
    it.each([
        "listAuthUsers",
        "createAuthUser",
        "ensureAuthUser",
        "setAuthUserRole",
        "banAuthUser",
        "unbanAuthUser",
        "setAuthUserPassword", // gitleaks:allow — a method name, not a credential
        "removeAuthUser",
        "impersonateAuthUser",
        "revokeAuthSession",
        "revokeAuthUserSessions",
        "getAuthCapabilities",
        "updateAuthUser",
        "listAuthAccounts",
        "unlinkAuthAccount",
        "listAuthPasskeys",
        "deleteAuthPasskey",
        // eslint-disable-next-line no-secrets/no-secrets -- the table is method names, not credentials
        "disableAuthTwoFactor",
        "listAuthOrganizations",
        "listAuthOrgMembers",
        "listAuthOrgInvitations",
        "listAuthSignUpInvitations",
        "createAuthSignUpInvitation",
        "revokeAuthSignUpInvitation",
        "removeAuthOrgMember",
        "cancelAuthOrgInvitation",
        "getAuthConfig",
        "createAuthOrganization",
        "updateAuthOrganization",
        "deleteAuthOrganization",
        "addAuthOrgMember",
        "inviteAuthOrgMember",
        "setAuthOrgMemberRole",
        "listAuthOrgTeams",
        "createAuthOrgTeam",
        "updateAuthOrgTeam",
        "removeAuthOrgTeam",
        "listAuthOrgTeamMembers",
        "addAuthOrgTeamMember",
        "removeAuthOrgTeamMember",
        "listAuthOrgRoles",
        "createAuthOrgRole",
        "updateAuthOrgRole",
        "deleteAuthOrgRole",
        "listAuthSessions",
    ] as const)("%s rejects once the client is closed, without reaching fetch", async (name) => {
        expect.assertions(2);

        const fetchMock = vi.fn<typeof fetch>();
        const client = new LunoraAdminClient({
            fetch: fetchMock,
            url: "https://app.example",
            WebSocket: vi.fn<() => void>() as unknown as typeof WebSocket,
        });

        client.close();

        const method = client[name] as unknown as () => Promise<unknown>;

        await expect(method.call(client)).rejects.toThrow("LunoraClient is closed");
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("rejects with CLIENT_CLOSED, not INTERNAL, so teardown is not mistaken for a server fault", async () => {
        expect.assertions(1);

        const client = new LunoraAdminClient({
            fetch: vi.fn<typeof fetch>(),
            url: "https://app.example",
            WebSocket: vi.fn<() => void>() as unknown as typeof WebSocket,
        });

        client.close();

        await expect(client.listAuthSessions()).rejects.toMatchObject({ code: "CLIENT_CLOSED" });
    });
});
