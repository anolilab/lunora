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
 * the only one when there is just one; otherwise the organization of the session
 * the request is made from (a password change that revokes the others); otherwise
 * that of their most recently active other session; otherwise the first they
 * joined. Only an organization they still belong to is chosen. A session that
 * already carries one — an endpoint or an admin chose it — keeps it, and a user
 * with no membership starts with none.
 */
import { getCurrentAdapter } from "@better-auth/core/context";
import type { BetterAuthPlugin } from "better-auth";

const DEFAULT_ACTIVE_ORGANIZATION_ID = "lunora-default-active-organization";

interface MembershipRow {
    organizationId: string;
}

interface SessionRow {
    activeOrganizationId?: string | null;
    updatedAt: Date | number | string;
}

type Adapter = Awaited<ReturnType<typeof getCurrentAdapter>>;

/** better-auth's `internalAdapter.listSessions`, which reads secondary storage when sessions live there. */
type ListSessions = (userId: string) => Promise<SessionRow[]>;

const chooseOrganization = async (adapter: Adapter, listSessions: ListSessions, userId: string, current: string | undefined): Promise<string | undefined> => {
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

    if (current !== undefined && memberOf.has(current)) {
        return current;
    }

    // Through listSessions, not the `session` model: with `secondaryStorage` the sessions may not be in the database at
    // all. The session being created is not stored yet, so every one listed is earlier.
    const sessions = await listSessions(userId);
    const [recent] = sessions
        .filter(
            (session): session is SessionRow & { activeOrganizationId: string } =>
                typeof session.activeOrganizationId === "string" && memberOf.has(session.activeOrganizationId),
        )
        .toSorted((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime());

    return recent?.activeOrganizationId ?? first.organizationId;
};

const defaultActiveOrganization = (): BetterAuthPlugin => {
    return {
        id: DEFAULT_ACTIVE_ORGANIZATION_ID,
        init: (authContext) => {
            // The hook reads the organization plugin's `member` model; without it every sign-in would fail at runtime.
            if (!(authContext.options.plugins ?? []).some((plugin) => plugin.id === "organization")) {
                throw new Error("@lunora/auth: defaultActiveOrganization() needs better-auth's organization() plugin in the same options.");
            }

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

                                    // Inside sign-up's transaction the reads must use its adapter: a single-connection
                                    // SQLite driver would otherwise wait on the connection the transaction holds.
                                    const adapter = await getCurrentAdapter(endpoint?.context.adapter ?? authContext.adapter);
                                    // Only the same user's request session counts: an admin impersonating someone carries their own.
                                    const requestSession = endpoint?.context.session?.session as
                                        | { activeOrganizationId?: string | null; userId?: string }
                                        | undefined;
                                    const current = requestSession?.userId === userId ? (requestSession.activeOrganizationId ?? undefined) : undefined;
                                    const { internalAdapter } = endpoint?.context ?? authContext;
                                    const organizationId = await chooseOrganization(adapter, async (id) => internalAdapter.listSessions(id), userId, current);

                                    return organizationId === undefined ? undefined : { data: { activeOrganizationId: organizationId } };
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
