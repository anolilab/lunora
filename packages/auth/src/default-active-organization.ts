/**
 * Start every new session inside an organization.
 *
 * better-auth's organization plugin creates a session with `activeOrganizationId`
 * empty, and only `/organization/create`, `/organization/set-active` and an
 * accepted invitation fill it. An app whose functions read the tenant from that
 * claim therefore opens on nothing after every sign-in: a returning member has to
 * pick their organization again on each device and each new session.
 *
 * This fills the claim when the session is created, from the user's memberships:
 * the only one when there is just one, otherwise the organization of their most
 * recent other session that is still a membership (the last one they used),
 * otherwise the first they joined. A session that already carries an
 * organization — one an endpoint or an admin chose — keeps it, and a user with no
 * membership starts with none.
 */
import type { AuthContext, BetterAuthPlugin } from "better-auth";

const DEFAULT_ACTIVE_ORGANIZATION_ID = "lunora-default-active-organization";

interface MembershipRow {
    organizationId: string;
}

interface SessionRow {
    activeOrganizationId?: string | null;
}

const chooseOrganization = async (adapter: AuthContext["adapter"], userId: string): Promise<string | undefined> => {
    const memberships = await adapter.findMany<MembershipRow>({
        model: "member",
        sortBy: { direction: "asc", field: "createdAt" },
        where: [{ field: "userId", value: userId }],
    });
    const [first] = memberships;

    if (first === undefined || memberships.length === 1) {
        return first?.organizationId;
    }

    const memberOf = new Set(memberships.map((membership) => membership.organizationId));
    // The session being created is not stored yet, so every row here is an earlier one.
    const sessions = await adapter.findMany<SessionRow>({
        model: "session",
        sortBy: { direction: "desc", field: "updatedAt" },
        where: [{ field: "userId", value: userId }],
    });
    const lastUsed = sessions.find((session) => typeof session.activeOrganizationId === "string" && memberOf.has(session.activeOrganizationId));

    return lastUsed?.activeOrganizationId ?? first.organizationId;
};

const defaultActiveOrganization = (): BetterAuthPlugin => {
    return {
        id: DEFAULT_ACTIVE_ORGANIZATION_ID,
        init: (authContext) => {
            return {
                options: {
                    databaseHooks: {
                        session: {
                            create: {
                                before: async (session, endpoint) => {
                                    const { activeOrganizationId, userId } = session as { activeOrganizationId?: string | null; userId: string };

                                    if (typeof activeOrganizationId === "string" && activeOrganizationId !== "") {
                                        return undefined;
                                    }

                                    const adapter = endpoint?.context.adapter ?? authContext.adapter;
                                    const organizationId = await chooseOrganization(adapter, userId);

                                    return organizationId === undefined ? undefined : { data: { ...session, activeOrganizationId: organizationId } };
                                },
                            },
                        },
                    },
                },
            };
        },
    };
};

export default defaultActiveOrganization;
