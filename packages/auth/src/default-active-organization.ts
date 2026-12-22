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
 * that of their most recently active other session; otherwise the last one they
 * used, remembered on the user; otherwise the first they joined. Only an
 * organization they still belong to is chosen. A session that already carries
 * one — an endpoint or an admin chose it — keeps it, and a user with no
 * membership starts with none.
 *
 * The remembered organization is what survives a sign-out on every device, when
 * no session is left to read it from. It is stored in `user.lastActiveOrganizationId`,
 * a nullable column this plugin adds, so an existing app gets one new column on
 * `user` from its next migration. It is written whenever a session's
 * `activeOrganizationId` is set — at creation and through `/organization/set-active`
 * — and a failed write is logged, never surfaced: remembering must not break a sign-in.
 */
import { getCurrentAdapter } from "@better-auth/core/context";
import type { BetterAuthPlugin, GenericEndpointContext } from "better-auth";

import findAll from "./find-all";

const DEFAULT_ACTIVE_ORGANIZATION_ID = "lunora-default-active-organization";
const LAST_ACTIVE_ORGANIZATION_FIELD = "lastActiveOrganizationId";

interface MembershipRow {
    organizationId: string;
}

interface SessionRow {
    activeOrganizationId?: string | null;
    updatedAt: Date | number | string;
}

type Adapter = Awaited<ReturnType<typeof getCurrentAdapter>>;

interface UserRow {
    lastActiveOrganizationId?: string | null;
}

interface RememberTarget {
    adapter: Adapter;
    updateUser: (userId: string, data: Record<string, unknown>) => Promise<unknown>;
}

/** better-auth's `internalAdapter.listSessions`, which reads secondary storage when sessions live there. */
type ListSessions = (userId: string) => Promise<SessionRow[]>;

const chooseOrganization = async (adapter: Adapter, listSessions: ListSessions, userId: string, current: string | undefined): Promise<string | undefined> => {
    const memberships = await findAll<MembershipRow>(adapter, {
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

    if (recent !== undefined) {
        return recent.activeOrganizationId;
    }

    // After a sign-out everywhere no session is left to say which organization was in use; the user record is.
    const user = await adapter.findOne<UserRow>({ model: "user", where: [{ field: "id", value: userId }] });
    const remembered = user?.lastActiveOrganizationId;

    return typeof remembered === "string" && memberOf.has(remembered) ? remembered : first.organizationId;
};

const remember = async ({ adapter, updateUser }: RememberTarget, userId: string, organizationId: string): Promise<void> => {
    // Skip an unchanged value: this runs on every sign-in, and a write would bump `user.updatedAt` each time.
    const user = await adapter.findOne<UserRow>({ model: "user", where: [{ field: "id", value: userId }] });

    if (user?.lastActiveOrganizationId !== organizationId) {
        await updateUser(userId, { [LAST_ACTIVE_ORGANIZATION_FIELD]: organizationId });
    }
};

const defaultActiveOrganization = (): BetterAuthPlugin => {
    return {
        id: DEFAULT_ACTIVE_ORGANIZATION_ID,
        // Declared so every schema consumer (migrations, the D1 provisioner, schema-check) picks the column up.
        schema: {
            user: { fields: { [LAST_ACTIVE_ORGANIZATION_FIELD]: { input: false, required: false, type: "string" } } },
        },
        init: (authContext) => {
            // The hook reads the organization plugin's `member` model; without it every sign-in would fail at runtime.
            if (!(authContext.options.plugins ?? []).some((plugin) => plugin.id === "organization")) {
                throw new Error("@lunora/auth: defaultActiveOrganization() needs better-auth's organization() plugin in the same options.");
            }

            const rememberOrganization = async (session: Record<string, unknown>, endpoint: GenericEndpointContext | null): Promise<void> => {
                const { activeOrganizationId, userId } = session as { activeOrganizationId?: string | null; userId?: string };

                if (typeof activeOrganizationId !== "string" || activeOrganizationId === "" || typeof userId !== "string") {
                    return;
                }

                try {
                    const { internalAdapter } = endpoint?.context ?? authContext;
                    // The transaction's adapter, so a sign-up in flight is not waited on by its own hook.
                    const adapter = await getCurrentAdapter(endpoint?.context.adapter ?? authContext.adapter);

                    await remember({ adapter, updateUser: async (id, data) => internalAdapter.updateUser(id, data) }, userId, activeOrganizationId);
                } catch (error) {
                    authContext.logger.error("@lunora/auth: could not remember the user's last active organization", error);
                }
            };

            return {
                options: {
                    databaseHooks: {
                        session: {
                            update: { after: rememberOrganization },
                            create: {
                                after: rememberOrganization,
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
