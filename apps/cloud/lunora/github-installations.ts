import { LunoraError } from "@lunora/server";

import type { Doc as Document_, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, v } from "./_generated/server";
import { assertMember } from "./authz";
import { rateLimit } from "./guards";

/**
 * GitHub App installations, staged-claim model: the HMAC-verified
 * webhook {@link record}s an installation with **no org linkage** (so a spoofed
 * RPC call stages a harmless orphan row at worst). The signed setup callback
 * {@link bind}s it to an org, and only after proving the install. Push-to-deploy
 * only trusts bound installations (`builds.recordPush` checks the pair).
 */

type InstallationRow = Document_<"githubInstallations">;

/**
 * Stage an installation (webhook `installation created`). Upserts by
 * installation id; deliberately records no org — claiming is a separate,
 * session-authorized step. `internal` — only the HMAC-verified webhook handler
 * invokes it (`context.runMutation`), never a public RPC client.
 */
export const record = internalMutation
    .input({
        accountLogin: v.string(),
        installationId: v.number(),
        installedByGithubId: v.optional(v.number()),
        installedByLogin: v.optional(v.string()),
    })
    .mutation(async ({ ctx: context, args: { accountLogin, installationId, installedByGithubId, installedByLogin } }): Promise<Id<"githubInstallations">> => {
        const { page } = await context.db.githubInstallations.findMany({ where: { installationId } });
        const existing = page[0];

        // A redelivered webhook fills in a sender a row staged without one; it never replaces a recorded one.
        if (existing) {
            if (existing.installedByGithubId == null && installedByGithubId !== undefined) {
                await context.db.patch("githubInstallations", existing._id, {
                    installedByGithubId,
                    ...(installedByLogin === undefined ? {} : { installedByLogin }),
                });
            }

            return existing._id;
        }

        return context.db.insert("githubInstallations", {
            accountLogin: accountLogin.toLowerCase(),
            createdAt: context.now,
            installationId,
            ...(installedByGithubId === undefined ? {} : { installedByGithubId }),
            ...(installedByLogin === undefined ? {} : { installedByLogin }),
        });
    });

/**
 * The GitHub user who installed a staged installation, for the setup callback to
 * check against the session's linked GitHub account. `null` when nothing is staged
 * under that id; `installedByGithubId` is absent when the webhook carried no sender.
 * `internal` — only the signed setup callback reads it.
 */
export const stagedInstaller = internalQuery
    .input({ installationId: v.number() })
    .query(async ({ ctx: context, args: { installationId } }): Promise<null | { installedByGithubId?: number }> => {
        const { page } = await context.db.githubInstallations.findMany({ where: { installationId } });
        const installation = page[0];

        if (!installation) {
            return null;
        }

        // A row staged before the sender was recorded reads back `null`, which is the same as no sender.
        return typeof installation.installedByGithubId === "number" ? { installedByGithubId: installation.installedByGithubId } : {};
    });

/**
 * Bind a staged installation to an organization. `internal` — the only caller is
 * the signed setup callback (`GET /v1/github/setup`, `src/github/setup-flow.ts`),
 * which verifies the install state, the session user, that user's owner/admin
 * role, and that the session's linked GitHub account installed the App. There is
 * no public claim: a staged installation id alone proves nothing about who
 * installed the App, so an owner of any org could otherwise link another org's
 * installation before its owner did.
 *
 * An already-claimed installation cannot be re-bound by another org. The audit
 * trail records who linked what.
 */
export const bind = internalMutation
    .input({ installationId: v.number(), organizationId: v.id("organizations"), userId: v.string() })
    .mutation(async ({ ctx: context, args: { installationId, organizationId, userId } }): Promise<void> => {
        const { page } = await context.db.githubInstallations.findMany({ where: { installationId } });
        const installation = page[0];

        if (!installation) {
            throw new LunoraError("NOT_FOUND", "installation not found — install the GitHub App first");
        }

        if (installation.organizationId != null && installation.organizationId !== organizationId) {
            throw new LunoraError("CONFLICT", "installation is already claimed by another organization");
        }

        await context.db.patch("githubInstallations", installation._id, { claimedAt: context.now, organizationId });
        await context.db.insert("auditLog", {
            action: "github.installation.claim",
            actorUserId: userId,
            createdAt: context.now,
            organizationId,
            target: `${installation.accountLogin}#${String(installationId)}`,
        });
    });

/**
 * Release a claimed installation back to unclaimed (owner/admin).
 *
 * The row is kept and unclaimed, not deleted, so the right org can bind it
 * without reinstalling the App. Audited via `auditLog`.
 */
export const unclaim = mutation
    .use(rateLimit("sensitive"))
    .input({ installationId: v.number(), organizationId: v.id("organizations") })
    .mutation(async ({ ctx: context, args: { installationId, organizationId } }): Promise<void> => {
        const { organizationId: memberOrganizationId, userId } = await assertMember(context, organizationId, ["owner", "admin"]);

        const { page } = await context.db.githubInstallations.findMany({ where: { installationId } });
        const installation = page[0];

        // Only the CLAIMING org may release it — otherwise this is a way to detach
        // another tenant's integration by guessing a numeric id.
        if (installation?.organizationId !== organizationId) {
            throw new LunoraError("NOT_FOUND", "installation not found in this organization");
        }

        await context.db.patch("githubInstallations", installation._id, { claimedAt: null, organizationId: null });
        await context.db.insert("auditLog", {
            action: "github.installation.unclaim",
            actorUserId: userId,
            createdAt: context.now,
            organizationId: memberOrganizationId,
            target: `${installation.accountLogin}#${String(installationId)}`,
        });
    });

/**
 * Remove an installation (webhook `installation deleted` — GitHub-driven).
 * `internal` — only the HMAC-verified webhook handler invokes it, so a public
 * RPC client can no longer unlink an arbitrary org's installation by id.
 */
export const remove = internalMutation.input({ installationId: v.number() }).mutation(async ({ ctx: context, args: { installationId } }): Promise<void> => {
    const { page } = await context.db.githubInstallations.findMany({ where: { installationId } });
    const existing = page[0];

    if (existing) {
        await context.db.delete("githubInstallations", existing._id);
    }
});

/** An org's claimed GitHub installations (members). */
export const list = query
    .input({ organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { organizationId } }): Promise<InstallationRow[]> => {
        await assertMember(context, organizationId);

        const { page } = await context.db.githubInstallations.findMany({ where: { organizationId } });

        return page;
    });
