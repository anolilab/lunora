import { adminRequestRoles } from "../src/admin/proxy";
import type { Doc as Document_, Id } from "./_generated/dataModel";
import { internalMutation, query, v } from "./_generated/server";
import { assertMember } from "./authz";
import { rateLimit } from "./guards";
import { boundedString, LIMITS } from "./validators";

type AuditRow = Document_<"auditLog">;

/**
 * Append the audit entry for a hosted-studio admin request, before the proxy
 * forwards it. The action is built here from the path, never taken from the
 * caller, so no one can write a free-form entry into the log used for
 * forensics; and the caller must hold the role `deployments.adminTarget`
 * requires for this verb and path, which lets an org `member`'s allowlisted
 * reads be recorded too.
 */
export const recordAdminRequest = internalMutation
    .use(rateLimit("api"))
    .input({
        method: v.string(),
        organizationId: v.id("organizations"),
        path: boundedString(LIMITS.token),
    })
    .mutation(async ({ ctx: context, args: { method, organizationId, path } }): Promise<Id<"auditLog">> => {
        const { userId } = await assertMember(context, organizationId, adminRequestRoles(method, path));

        return context.db.insert("auditLog", {
            action: `admin.${path}`,
            actorUserId: userId,
            createdAt: context.now,
            organizationId,
        });
    });

/**
 * Append the audit entry for a deploy-key eject. The caller holds a bearer key, not a
 * session, so a membership check cannot apply; the key was already
 * authorized against the deployment's own organization by `deployments.ejectTarget`.
 */
export const recordEject = internalMutation
    .input({ deployKeyId: v.string(), organizationId: v.id("organizations"), target: boundedString(LIMITS.token) })
    .mutation(async ({ ctx: context, args: arguments_ }): Promise<Id<"auditLog">> =>
        context.db.insert("auditLog", {
            action: "deployment.eject",
            actorUserId: `deploy-key:${arguments_.deployKeyId}`,
            createdAt: context.now,
            organizationId: arguments_.organizationId,
            target: arguments_.target,
        }),
    );

/** Newest entries one read returns. */
const AUDIT_LOG_PAGE = 200;

/** An organization's audit-log entries, newest first (members only). */
export const list = query.input({ organizationId: v.id("organizations") }).query(async ({ ctx: context, args: { organizationId } }): Promise<AuditRow[]> => {
    await assertMember(context, organizationId);

    // Newest first in the query, bounded: reading the whole history and sorting it in
    // memory breaks past one page, and the Activity tab only shows recent entries.
    const { page } = await context.db.auditLog.findMany({ limit: AUDIT_LOG_PAGE, orderBy: [{ createdAt: "desc" }], where: { organizationId } });

    return page;
});
