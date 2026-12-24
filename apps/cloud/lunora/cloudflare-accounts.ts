import { LunoraError } from "@lunora/server";

import { readAccountCosts } from "../src/cloudflare-accounts/costs";
import type { CloudflareAccountRow, SealedAccount } from "../src/cloudflare-accounts/store";
import { cloudflareAccountStore } from "../src/cloudflare-accounts/store";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx as QueryContext } from "./_generated/server";
import { action, internalMutation, internalQuery, mutation, query, v } from "./_generated/server";
import { assertMember, assertRowInOrg, authorizeBillingKey } from "./authz";
import { pendingTeardown } from "./deployment-aliases";
import { assertWithinQuota } from "./entitlements";
import { rateLimit } from "./guards";
import { boundedString, LIMITS } from "./validators";

/**
 * Cloudflare accounts an organization connected for the `cloudflare-workers`
 * target (MULTIPLATFORM.md Phase 3 — the ROADMAP's "connect-your-Cloudflare
 * onboarding"): its projects deploy as plain Workers into its own account.
 *
 * The credential is a scoped API token the organization creates in its own
 * dashboard and pastes once. Cloudflare's OAuth for third-party clients
 * (developers.cloudflare.com/fundamentals/oauth/) is the follow-up: it would
 * replace the paste with a consent screen and a refreshable grant, but the
 * stored-credential shape and every check below stay the same.
 *
 * The token is verified and encrypted at the edge, never here:
 * `POST /v1/cloudflare-accounts` checks it against the account
 * (`inspectAccount`, `src/targets/cloudflare-workers/api.ts`), seals it with
 * `SECRET_ENCRYPTION_KEY`, and only then calls {@link connect} under the
 * caller's session. These functions see ciphertext + IV and nothing else, and
 * no query ever returns either.
 */

/** A connected account as the studio sees it — explicitly projected, so the ciphertext can never ride along. */
export interface CloudflareAccountView {
    _id: Id<"cloudflareAccounts">;
    accountId: string;
    createdAt: number;
    displayName?: string;
    label: string;
    organizationId: Id<"organizations">;
    /** The permission groups the token was seen to hold when last verified. */
    permissions: string[];
    tokenExpiresAt?: number;
    verifiedAt: number;
    workersSubdomain: string;
}

const toCloudflareAccountView = (row: CloudflareAccountRow): CloudflareAccountView => {
    return {
        _id: row._id as Id<"cloudflareAccounts">,
        accountId: row.accountId,
        createdAt: row.createdAt,
        label: row.label,
        organizationId: row.organizationId as Id<"organizations">,
        permissions: [...row.permissions],
        verifiedAt: row.verifiedAt,
        workersSubdomain: row.workersSubdomain,
        ...(row.displayName == null ? {} : { displayName: row.displayName }),
        ...(row.tokenExpiresAt == null ? {} : { tokenExpiresAt: row.tokenExpiresAt }),
    };
};

/** An organization's connected accounts (members). */
export const list = query
    .input({ organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { organizationId } }): Promise<CloudflareAccountView[]> => {
        await assertMember(context, organizationId);

        const rows = await cloudflareAccountStore(context.db.cloudflareAccounts).ofOrganization(organizationId);

        return rows.map((row) => toCloudflareAccountView(row)).toSorted((a, b) => b.createdAt - a.createdAt);
    });

/** What still deploys into a connected account, so disconnecting it would strand a tenant. */
const usersOf = async (
    context: QueryContext,
    organizationId: Id<"organizations">,
    id: Id<"cloudflareAccounts">,
): Promise<{ deployments: number; projects: number }> => {
    const [{ page: projects }, { page: deployments }] = await Promise.all([
        context.db.projects.findMany({ where: { organizationId, placementRef: id } }),
        context.db.deployments.findMany({ where: { placementRef: id } }),
    ]);
    // A deployment counts until the teardown sweep has reclaimed it: its Worker and
    // data still live in the account, and only this token can remove them.
    return { deployments: pendingTeardown(deployments).length, projects: projects.length };
};

/** The verified, sealed token the edge route hands {@link connect}. */
const connection = {
    accountId: boundedString(LIMITS.id),
    displayName: v.optional(boundedString(LIMITS.name)),
    ciphertext: boundedString(LIMITS.secret),
    // What `sealAccountToken` stamped (`ACCOUNT_TOKEN_CIPHER_VERSION`; codegen reads the literal, not a constant),
    // carried with the ciphertext: this mutation cannot tell a bound one from an unbound one.
    cipherVersion: v.literal(2),
    iv: boundedString(LIMITS.id),
    permissions: v.array(boundedString(LIMITS.tag)),
    tokenExpiresAt: v.optional(v.number()),
    workersSubdomain: boundedString(LIMITS.hostname),
};

/**
 * Connect an account, or rotate the token of one already connected (owner/admin,
 * under the caller's session).
 *
 * Internal: only `POST /v1/cloudflare-accounts` may call it, because only that
 * route verifies the token against the account before sealing it. Over RPC a
 * caller could store a token nobody checked.
 *
 * Rotating (`id` set) keeps the row — every project and deployment that names
 * it follows — and refuses a token for a DIFFERENT account: the tenants live in
 * the old one, and a token that cannot reach them could never tear them down.
 * Connecting an account the organization already connected is refused too;
 * that is a rotation.
 */
export const connect = internalMutation
    .use(rateLimit("sensitive"))
    .input({
        ...connection,
        id: v.optional(v.id("cloudflareAccounts")),
        label: boundedString(LIMITS.name),
        organizationId: v.id("organizations"),
    })
    .mutation(async ({ ctx: context, args: { id, label, organizationId, ...verified } }): Promise<Id<"cloudflareAccounts">> => {
        const member = await assertMember(context, organizationId, ["owner", "admin"]);
        const fields = {
            accountId: verified.accountId,
            ...(verified.displayName === undefined ? {} : { displayName: verified.displayName }),
            ciphertext: verified.ciphertext,
            cipherVersion: verified.cipherVersion,
            iv: verified.iv,
            permissions: verified.permissions,
            ...(verified.tokenExpiresAt === undefined ? {} : { tokenExpiresAt: verified.tokenExpiresAt }),
            updatedAt: context.now,
            verifiedAt: context.now,
            workersSubdomain: verified.workersSubdomain,
        };

        const accounts = cloudflareAccountStore(context.db.cloudflareAccounts);

        if (id !== undefined) {
            await assertRowInOrg(context, "cloudflareAccounts", id, organizationId, "Cloudflare account");

            const row = (await accounts.lookup(id)) as CloudflareAccountRow;

            if (row.accountId !== verified.accountId) {
                throw new LunoraError(
                    "CONFLICT",
                    `this connection is for Cloudflare account ${row.accountId}; a token for ${verified.accountId} cannot replace it, because the projects deployed there could no longer be reached`,
                );
            }

            await context.db.patch("cloudflareAccounts", id, { ...fields, ...(label.trim() === "" ? {} : { label: label.trim() }) });
            await context.db.insert("auditLog", {
                action: "cloudflare_account.rotate",
                actorUserId: member.userId,
                createdAt: context.now,
                organizationId,
                target: row.accountId,
            });

            return id;
        }

        const connected = await accounts.ofOrganization(organizationId);

        if (connected.some((row) => row.accountId === verified.accountId)) {
            throw new LunoraError("CONFLICT", `Cloudflare account ${verified.accountId} is already connected; rotate its token instead`);
        }

        await assertWithinQuota(context, organizationId, "cloudflareAccounts", connected.length);

        const organization = (await context.db.get("organizations", organizationId)) as { cellId: Id<"cells"> } | null;

        if (organization === null) {
            throw new LunoraError("NOT_FOUND", "organization not found");
        }

        const created = await context.db.insert("cloudflareAccounts", {
            ...fields,
            // Its organization's cell converges and meters it; an organization never changes cell.
            cellId: organization.cellId,
            createdAt: context.now,
            createdBy: member.userId,
            label: label.trim() === "" ? verified.accountId : label.trim(),
            organizationId,
        });

        await context.db.insert("auditLog", {
            action: "cloudflare_account.connect",
            actorUserId: member.userId,
            createdAt: context.now,
            organizationId,
            target: verified.accountId,
        });

        return created;
    });

/**
 * Disconnect an account (owner/admin): its row and the sealed token go.
 *
 * Refused while any project of the organization deploys there, or any
 * deployment there has not been torn down — the token is what reaches those
 * Workers and their data, and without it Lunora Cloud could neither update nor
 * remove them. Move the projects to another target (which itself waits for
 * teardown) first. Revoke the token in Cloudflare's dashboard as well: deleting
 * it here does not invalidate it there.
 */
export const disconnect = mutation
    .use(rateLimit("sensitive"))
    .input({ id: v.id("cloudflareAccounts"), organizationId: v.id("organizations") })
    .mutation(async ({ ctx: context, args: { id, organizationId } }): Promise<void> => {
        const member = await assertMember(context, organizationId, ["owner", "admin"]);

        await assertRowInOrg(context, "cloudflareAccounts", id, organizationId, "Cloudflare account");

        const row = (await cloudflareAccountStore(context.db.cloudflareAccounts).lookup(id)) as CloudflareAccountRow;
        const users = await usersOf(context, organizationId, id);

        if (users.projects > 0 || users.deployments > 0) {
            throw new LunoraError(
                "CONFLICT",
                `${String(users.projects)} project(s) and ${String(users.deployments)} deployment(s) still deploy into this account; move the projects to another target and wait for teardown before disconnecting it`,
            );
        }

        await context.db.delete("cloudflareAccounts", id);
        await context.db.insert("auditLog", {
            action: "cloudflare_account.disconnect",
            actorUserId: member.userId,
            createdAt: context.now,
            organizationId: member.organizationId,
            target: row.accountId,
        });
    });

/** The env keys {@link costs} reads off `ctx.env` (the validated `lunora/env.ts` contract). */
interface CostsEnvironment {
    SECRET_ENCRYPTION_KEY?: string;
}

/**
 * A connected account's cost view as {@link costs} answers it. Spelled out
 * here rather than imported (`src/cloudflare/billable-usage`'s
 * `CloudflareCostView`) so codegen inlines the full shape into `_generated/*`.
 */
interface CloudflareCostsView {
    currency: string;
    periodEnd: null | string;
    periodStart: null | string;
    products: { costMinor: number; currency: string; product: string; quantity: null | number; unit: null | string }[];
    totalMinor: number;
}

/** What {@link costs} answers: how the read resolved, and the view when it is `ok`. */
interface CloudflareCostsResult {
    status: "error" | "no-permission" | "ok" | "unauthorized" | "unconfigured";
    view: CloudflareCostsView | null;
}

/**
 * A connected account's real Cloudflare spend for its most recent charge
 * period, from its Billable Usage API — read with the connection's own token,
 * when it was granted Billing Read (members; the Cloudflare costs tab). An
 * **action**: the read is a `fetch`, and unsealing the token needs the master
 * key. Fails open to a status (`readAccountCosts`), so the tab never errors
 * and the token never surfaces. Rate-limited as a paid round-trip (`archive`).
 */
export const costs = action
    .use(rateLimit("archive"))
    .input({ id: v.id("cloudflareAccounts"), organizationId: v.id("organizations") })
    .action(async ({ ctx: context, args: { id, organizationId } }): Promise<CloudflareCostsResult> => {
        await assertMember(context, organizationId);

        const row = await cloudflareAccountStore(context.db.cloudflareAccounts).lookup(id);

        if (row?.organizationId !== organizationId) {
            throw new LunoraError("NOT_FOUND", "Cloudflare account not found in this organization");
        }

        const environment = (context.env ?? {}) as CostsEnvironment;

        return readAccountCosts(row, {
            ...(environment.SECRET_ENCRYPTION_KEY === undefined ? {} : { encryptionKey: environment.SECRET_ENCRYPTION_KEY }),
            fetch: context.fetch,
        });
    });

/**
 * The connected account a deploy-key cost read (`POST /v1/usage/cloudflare-costs`,
 * the `usage.cloudflare-costs` MCP tool, plan 365 W6) reads, with the sealed
 * token the edge unseals — SYSTEM only, so the ciphertext never leaves the
 * control plane's own route. Authorized by an organization-wide deploy key; the
 * account must belong to the key's organization.
 */
export const costTarget = internalQuery
    .input({ deployKey: boundedString(LIMITS.token), id: v.id("cloudflareAccounts"), organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { deployKey, id, organizationId } }): Promise<Pick<CloudflareAccountRow, "permissions"> & SealedAccount> => {
        const verified = await authorizeBillingKey(context, organizationId, deployKey);
        const row = await cloudflareAccountStore(context.db.cloudflareAccounts).lookup(id);

        if (row?.organizationId !== verified) {
            throw new LunoraError("NOT_FOUND", "Cloudflare account not found in this organization");
        }

        return {
            accountId: row.accountId,
            ciphertext: row.ciphertext,
            ...(row.cipherVersion == null ? {} : { cipherVersion: row.cipherVersion }),
            iv: row.iv,
            organizationId: row.organizationId,
            permissions: row.permissions,
        };
    });
