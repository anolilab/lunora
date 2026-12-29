import { LunoraError } from "@lunora/server";

import type { AdmissionRow } from "../src/billing/spend";
import { organizationServing } from "../src/billing/spend";
import { domainNotificationDetail } from "../src/domains/check";
import type { EdgeBlockMode } from "../src/domains/edge-block-mode";
import { edgeBlockModeOf } from "../src/domains/edge-block-mode";
import { REDIRECT_STATUS_CODES } from "../src/domains/redirect-status";
import { domainTxtToken, normalizeHostname, TXT_PREFIX } from "../src/domains/verify";
import { CUSTOM_DOMAIN_ROUTE_HOLD_MS } from "../src/plans/plan-resolver";
import type { TargetId } from "../src/provision-contract";
import { storedTarget, TARGETS } from "../src/provision-contract";
import type { Doc as Document_, Id } from "./_generated/dataModel";
import type { MutationCtx as MutationContext, QueryCtx as QueryContext } from "./_generated/server";
import { action, internalMutation, internalQuery, mutation, query, v } from "./_generated/server";
import { assertMember, assertRowInOrg } from "./authz";
import { orgEntitlements, orgPlan } from "./entitlements";
import { rateLimit } from "./guards";
import { enqueueNotification } from "./notification-outbox";
import { deployTarget } from "./tables/shared";
import { boundedString, LIMITS } from "./validators";

/**
 * Custom domains. A hostname is added (minting a TXT verification
 * token), verified by the edge (`POST /v1/domains/verify` does the DNS lookups
 * via `src/domains/verify.ts`, then calls {@link markVerified}), and routed by
 * the dispatcher through {@link routeForHostname}. Its certificate is requested
 * by the project's target driver once it verified (`DomainOps.issue`;
 * Cloudflare for SaaS on `cloudflare-wfp`) and recorded with its issuer by
 * {@link recordCertificate}; removing a domain (`POST /v1/domains/remove`)
 * releases it first, through that issuer.
 */

type DomainRow = Document_<"domains">;

const HOSTNAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/u;

/** Whether a redirect target is an absolute http(s) URL — the only form the dispatcher may echo as a `Location`. */
const isRedirectTarget = (value: string): boolean => {
    try {
        const { protocol } = new URL(value);

        return protocol === "http:" || protocol === "https:";
    } catch {
        return false;
    }
};

/** Whether an organization may serve: not suspended, not over its cap. A missing row may not. */
const isServing = async (context: QueryContext, organizationId: Id<"organizations">): Promise<boolean> => {
    const organization = (await context.db.get("organizations", organizationId)) as AdmissionRow | null;

    return organizationServing(organization, context.now, await orgPlan(context, organizationId));
};

/**
 * Refuse a domain write that would put an organization back on the edge while
 * it is suspended or its running spend already breaches its cap (plan 365
 * W8/W3) — adding a domain, verifying one, or issuing its certificate. Read from
 * the organization row; a missing row is refused too.
 * @throws {LunoraError} `FORBIDDEN` while the organization is suspended or over its cap.
 */
const assertServing = async (context: QueryContext, organizationId: Id<"organizations">): Promise<void> => {
    if (!(await isServing(context, organizationId))) {
        throw new LunoraError("FORBIDDEN", "this organization is suspended; custom domains cannot be added or verified until it recovers");
    }
};

/**
 * Refuse a domain for a project whose target cannot serve one (its descriptor
 * lists `customDomains` among its limitations). Verifying it anyway would mark
 * a hostname verified that never reaches the project's Worker.
 * @throws {LunoraError} `BAD_REQUEST` with the target's own reason.
 */
const assertTargetServesDomains = async (context: QueryContext, projectId: Id<"projects">): Promise<void> => {
    const project = await context.db.get("projects", projectId);
    const target = storedTarget(project?.target);

    if (target === undefined) {
        return;
    }

    const limitation = TARGETS[target].limitations.find(({ id }) => id === "customDomains");

    if (limitation !== undefined) {
        throw new LunoraError("BAD_REQUEST", `custom domains are not available on ${TARGETS[target].label}: ${limitation.reason}`);
    }
};

const addInput = {
    hostname: boundedString(LIMITS.hostname),
    organizationId: v.id("organizations"),
    projectId: v.id("projects"),
    redirectStatusCode: v.optional(v.number()),
    redirectTo: v.optional(boundedString(LIMITS.url)),
};

interface AddArguments {
    hostname: string;
    organizationId: Id<"organizations">;
    projectId: Id<"projects">;
    redirectStatusCode?: number;
    redirectTo?: string;
}

/**
 * Add a hostname to a project (owner/admin) and mint its TXT verification token.
 * `proven` is set only by {@link addProven}, after the edge read the caller's own
 * TXT token on the hostname: that, not the add itself, is what may displace
 * another organization's unverified claim.
 */
const addDomain = async (
    context: MutationContext,
    arguments_: AddArguments,
    proven: boolean,
): Promise<{ id: Id<"domains">; txtName: string; txtToken: string }> => {
    const member = await assertMember(context, arguments_.organizationId, ["owner", "admin"]);

    await assertRowInOrg(context, "projects", arguments_.projectId, arguments_.organizationId, "project");
    await assertServing(context, member.organizationId);
    await assertTargetServesDomains(context, arguments_.projectId);

    // Custom domains are a plan feature — enforce the
    // entitlement, not just the flag on the pricing page.
    const entitlements = await orgEntitlements(context, arguments_.organizationId);

    if (!entitlements.has("customDomains")) {
        throw new LunoraError("FORBIDDEN", "custom domains require a plan with the customDomains feature");
    }

    const hostname = normalizeHostname(arguments_.hostname);

    if (!HOSTNAME_PATTERN.test(hostname)) {
        throw new LunoraError("BAD_REQUEST", "not a valid hostname");
    }

    // `redirectTo` is echoed to the eyeball as a 308 `Location` by the
    // dispatcher, so an unvalidated value turns a custom domain into an open
    // redirect pointing anywhere — including `javascript:` in clients that
    // still honour it. Only absolute http(s) targets are accepted.
    if (arguments_.redirectTo !== undefined && !isRedirectTarget(arguments_.redirectTo)) {
        throw new LunoraError("BAD_REQUEST", "redirectTo must be an absolute http(s) URL");
    }

    if (arguments_.redirectStatusCode !== undefined && !REDIRECT_STATUS_CODES.includes(arguments_.redirectStatusCode)) {
        throw new LunoraError("BAD_REQUEST", `redirectStatusCode must be one of ${REDIRECT_STATUS_CODES.join(", ")}`);
    }

    const { now } = context;
    // The same for every claim of this organization on this hostname, so the
    // owner can publish it before its claim exists and keeps it across re-adds.
    const txtToken = await domainTxtToken(member.organizationId, hostname);
    const txtName = `${TXT_PREFIX}.${hostname}`;

    // `by_hostname` is unique, so another organization's claim blocks this one. An
    // unverified claim proves nothing, but neither does this add: displacing it
    // here let any entitled admin erase a pending claim at will. It goes only once
    // this organization's own TXT token is on the hostname. One that ever verified
    // or got a certificate is a lapsed verification, not a claim, and stays.
    const { page: held } = await context.db.domains.findMany({ where: { hostname } });
    const claim = held.at(0);

    if (claim !== undefined && claim.organizationId !== member.organizationId) {
        if (!proven || claim.verifiedAt != null || claim.customHostnameId != null) {
            throw new LunoraError(
                "CONFLICT",
                `${hostname} is claimed by another organization; publish the TXT record ${txtName} = ${txtToken} to prove you control it, then add it again`,
            );
        }

        await context.db.delete("domains", claim._id);
        await context.db.insert("auditLog", {
            action: "domain.displaced",
            actorUserId: member.userId,
            createdAt: now,
            organizationId: claim.organizationId,
            target: hostname,
        });
    }

    const id = await context.db.insert("domains", {
        createdAt: now,
        hostname,
        organizationId: member.organizationId,
        projectId: arguments_.projectId, // secret-scanner:allow -- domain field name
        ...(arguments_.redirectStatusCode === undefined ? {} : { redirectStatusCode: arguments_.redirectStatusCode }),
        ...(arguments_.redirectTo === undefined ? {} : { redirectTo: arguments_.redirectTo }),
        txtToken,
        updatedAt: now,
    });

    await context.db.insert("auditLog", {
        action: "domain.add",
        actorUserId: member.userId,
        createdAt: now,
        organizationId: member.organizationId,
        target: hostname,
    });

    return { id, txtName, txtToken };
};

/** Add a hostname to a project (owner/admin); refused while another organization holds it. */
export const add = mutation
    .use(rateLimit("provision"))
    .input(addInput)
    .mutation(async ({ ctx: context, args: arguments_ }) => addDomain(context, arguments_, false));

/**
 * {@link add}, displacing another organization's unverified claim. SYSTEM only —
 * `POST /v1/domains` calls it once the caller's TXT token resolved on the
 * hostname; reachable over RPC, the DNS proof would be the caller's say-so.
 */
export const addProven = internalMutation.input(addInput).mutation(async ({ ctx: context, args: arguments_ }) => addDomain(context, arguments_, true));

/** A project's domains (members). */
export const list = query
    .input({ organizationId: v.id("organizations"), projectId: v.id("projects") })
    .query(async ({ ctx: context, args: { organizationId, projectId } }): Promise<DomainRow[]> => {
        await assertMember(context, organizationId);
        await assertRowInOrg(context, "projects", projectId, organizationId, "project");

        const { page } = await context.db.domains.findMany({ where: { organizationId, projectId } });

        return page;
    });

/**
 * The domain the verify route checks and may request a certificate for
 * (owner/admin, under the caller's session; SYSTEM only). Refused while the
 * organization is suspended or over its cap, so verifying cannot undo an edge
 * block. Returns the organization from the verified membership, which the
 * route's later writes are scoped by.
 */
export const verifyTarget = internalQuery
    .input({ id: v.id("domains"), organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { id, organizationId } }): Promise<{ domain: DomainRow; organizationId: Id<"organizations"> }> => {
        const member = await assertMember(context, organizationId, ["owner", "admin"]);

        await assertRowInOrg(context, "domains", id, member.organizationId, "domain");
        await assertServing(context, member.organizationId);

        const domain = (await context.db.get("domains", id)) as DomainRow;

        // A domain added before its project moved to such a target.
        await assertTargetServesDomains(context, domain.projectId);

        return { domain, organizationId: member.organizationId };
    });

/**
 * What removing a domain must release first (owner/admin, under the caller's
 * session): its hostname, project and the certificate an issuer holds for it,
 * with that issuer. SYSTEM
 * only — `POST /v1/domains/remove` asks before it deletes the certificate, so a
 * caller who may not remove the domain cannot delete its certificate either.
 */
export const removalTarget = internalQuery
    .input({ id: v.id("domains"), organizationId: v.id("organizations") })
    .query(
        async ({
            ctx: context,
            args: { id, organizationId },
        }): Promise<{ certificateIssuer?: TargetId; certificateScope?: string; customHostnameId?: string; hostname: string; projectId: Id<"projects"> }> => {
            await assertMember(context, organizationId, ["owner", "admin"]);
            await assertRowInOrg(context, "domains", id, organizationId, "domain");

            const domain = (await context.db.get("domains", id)) as DomainRow;

            return {
                ...(domain.certificateIssuer == null ? {} : { certificateIssuer: domain.certificateIssuer }),
                ...(domain.certificateScope == null ? {} : { certificateScope: domain.certificateScope }),
                ...(domain.customHostnameId == null ? {} : { customHostnameId: domain.customHostnameId }),
                hostname: domain.hostname,
                projectId: domain.projectId, // secret-scanner:allow -- domain field name
            };
        },
    );

/**
 * Remove a domain (owner/admin). Internal: only `POST /v1/domains/remove` calls
 * it, once the project's target released the domain's certificate — removed any
 * other way, a Cloudflare-for-SaaS custom hostname would outlive its row.
 */
export const remove = internalMutation
    .use(rateLimit("api"))
    .input({ id: v.id("domains"), organizationId: v.id("organizations") })
    .mutation(async ({ ctx: context, args: { id, organizationId } }): Promise<void> => {
        const member = await assertMember(context, organizationId, ["owner", "admin"]);

        await assertRowInOrg(context, "domains", id, organizationId, "domain");

        const domain = await context.db.get("domains", id);

        await context.db.delete("domains", id);
        await context.db.insert("auditLog", {
            action: "domain.remove",
            actorUserId: member.userId,
            createdAt: context.now,
            organizationId,
            target: domain?.hostname,
        });
    });

/**
 * Queue the certificates of the domains matching `where` for release, ahead of
 * deleting those domain rows (`projects.remove`, `organizations.purgeDeleted`).
 * A mutation cannot reach the issuer, and deleting the row alone would orphan
 * the certificate — still routing its hostname, and billed per hostname — with
 * nothing left that names it. The hourly certificate sweep releases each
 * through the issuer recorded with it, then forgets it.
 */
export const queueCertificateReleases = async (
    context: MutationContext,
    where: { organizationId: Id<"organizations"> } | { projectId: Id<"projects"> },
): Promise<void> => {
    const { page } = await context.db.domains.findMany({ where });

    for (const domain of page) {
        if (domain.customHostnameId != null && domain.certificateIssuer != null && domain.certificateScope != null) {
            // eslint-disable-next-line no-await-in-loop -- one scope's domains are few
            await context.db.insert("certificateReleases", {
                certificateIssuer: domain.certificateIssuer,
                certificateScope: domain.certificateScope,
                customHostnameId: domain.customHostnameId,
                hostname: domain.hostname,
                queuedAt: context.now,
            });
        }
    }
};

/**
 * Record a verification outcome. SYSTEM only — dispatched by the edge verify
 * route, which performs the DNS lookups whose result this stores. A certificate
 * is recorded by {@link recordCertificate}, with its issuer, never here.
 *
 * **`internalMutation`, and that is the whole security property.** This was a
 * public mutation taking `verified` as a caller-supplied boolean, so the DNS
 * proof in the edge route was decorative: anyone who could reach RPC could skip
 * the route and assert their own verification. Combined with `add` — which
 * validates hostname SYNTAX only — and the globally unique `by_hostname` index,
 * an owner/admin of any entitled org could claim a hostname they do not own,
 * permanently lock its real owner out of the platform, mark it verified, and have
 * `routeForHostname` serve their script (or a redirect to anywhere) for traffic
 * arriving on it.
 *
 * The org check still runs, because an internal function is only as scoped as its
 * caller: the route passes the caller's `organizationId` and this confirms the
 * domain row belongs to it.
 */
export const markVerified = internalMutation
    .input({
        id: v.id("domains"),
        organizationId: v.id("organizations"),
        verified: v.boolean(),
    })
    .mutation(async ({ ctx: context, args: { id, organizationId, verified } }): Promise<void> => {
        await assertRowInOrg(context, "domains", id, organizationId, "domain");

        const existing = await context.db.get("domains", id);

        await context.db.patch("domains", id, {
            lastCheckedAt: context.now,
            updatedAt: context.now,
            // `null`, not `undefined`: the store refuses an explicitly-undefined patch
            // outright, so a FAILED re-verification threw instead of clearing the stamp.
            verifiedAt: verified ? context.now : null,
        });

        // Announce a transition only: the first verification, or a verified domain that stops validating.
        if (existing === null) {
            return;
        }

        let event: "domain.failed" | "domain.verified" | null = null;

        if (verified && existing.verifiedAt == null) {
            event = "domain.verified";
        } else if (!verified && existing.verifiedAt != null) {
            event = "domain.failed";
        }

        if (event !== null) {
            const project = (await context.db.get("projects", existing.projectId)) as null | { name?: string };

            await enqueueNotification(
                context,
                existing.organizationId,
                event,
                {
                    detail: domainNotificationDetail(event, existing.hostname),
                    project: project?.name ?? "project",
                },
                `${event}:${id}:${String(existing.updatedAt ?? existing.createdAt)}:${String(existing.verifiedAt ?? "unverified")}`,
            );
        }
    });

/**
 * Record a domain's certificate as its target reported it (SYSTEM — the verify
 * route, after the driver's `issue`). An issued certificate is recorded with
 * the target that issued it and its issuer scope, which every later refresh
 * and release goes through; it is kept once known. A missing `error` clears an
 * earlier one.
 */
export const recordCertificate = internalMutation
    .input({
        customHostnameId: v.optional(boundedString(LIMITS.id)),
        error: v.optional(boundedString(LIMITS.token)),
        id: v.id("domains"),
        issuer: v.optional(deployTarget),
        organizationId: v.id("organizations"),
        scope: v.optional(boundedString(LIMITS.id)),
        sslStatus: boundedString(LIMITS.name),
    })
    .mutation(async ({ ctx: context, args: { customHostnameId, error, id, issuer, organizationId, scope, sslStatus } }): Promise<void> => {
        await assertRowInOrg(context, "domains", id, organizationId, "domain");

        if (customHostnameId !== undefined && (issuer === undefined || scope === undefined)) {
            throw new LunoraError("BAD_REQUEST", "an issued certificate is recorded with its issuer and scope");
        }

        await context.db.patch("domains", id, {
            certificateError: error ?? null,
            certificateStatus: sslStatus,
            ...(customHostnameId === undefined || issuer === undefined || scope === undefined
                ? {}
                : { certificateIssuer: issuer, certificateScope: scope, customHostnameId }),
            updatedAt: context.now,
        });
    });

/**
 * Resolve a verified custom hostname for the dispatcher: either a redirect
 * instruction or the owning project's active script. Public + unauthenticated
 * like `deployments.planForScript` (non-sensitive routing data); reached
 * through a bearer-gated control-plane endpoint. Unverified rows never route.
 */
export const routeForHostname = query
    .input({ hostname: boundedString(LIMITS.hostname) })
    .query(
        async ({
            ctx: context,
            args: { hostname },
        }): Promise<null | { redirectStatusCode?: number; redirectTo?: string; scriptName?: string; suspended?: true }> => {
            const { page } = await context.db.domains.findMany({ where: { hostname: normalizeHostname(hostname) } });
            const domain = page[0];

            if (domain?.verifiedAt == null) {
                return null;
            }

            // A dispatcher may still route this hostname to its previous owner's Worker from
            // cache. Answering for the new row before that expires would not replace it, and a
            // `null` now is cached no longer than that answer would have been.
            if (context.now - domain.createdAt < CUSTOM_DOMAIN_ROUTE_HOLD_MS) {
                return null;
            }

            // A suspended, over-cap or missing organization's domains are refused
            // here too — redirects included, which the dispatcher answers before any
            // plan lookup and so would otherwise skip the suspension check. A failed read is
            // thrown, not answered: the dispatcher caches a suspension, but never an error.
            if (!(await isServing(context, domain.organizationId))) {
                return { suspended: true };
            }

            if (domain.redirectTo) {
                return { redirectStatusCode: domain.redirectStatusCode ?? 308, redirectTo: domain.redirectTo };
            }

            const project = await context.db.get("projects", domain.projectId);

            // The project must be the domain's organization's: a row that disagrees routes nowhere.
            return project?.activeScriptName && project.organizationId === domain.organizationId ? { scriptName: project.activeScriptName } : null;
        },
    );

/**
 * Which edge-block mode this cell runs in (members): how a suspended
 * organization's domains are blocked (`src/domains/edge-block-mode.ts`). An
 * action because the settings are Worker vars, which only actions read. Says
 * nothing about any organization.
 */
export const edgeBlockMode = action
    .use(rateLimit("api"))
    .input({ organizationId: v.id("organizations") })
    .action(async ({ ctx: context, args: { organizationId } }): Promise<EdgeBlockMode> => {
        await assertMember(context, organizationId);

        return edgeBlockModeOf(context.env ?? {});
    });

/** A single domain row (members) — the edge verify route reads the TXT token through this. */
export const get = query
    .input({ id: v.id("domains"), organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { id, organizationId } }): Promise<DomainRow | null> => {
        await assertMember(context, organizationId);

        const domain = await context.db.get("domains", id);

        return domain?.organizationId === organizationId ? domain : null;
    });
