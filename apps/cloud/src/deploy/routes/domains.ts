/**
 * Custom domains, under the caller's session:
 *
 * - `POST /v1/domains` — add a hostname to a project.
 * - `POST /v1/domains/verify` — run its DNS checks against the project's
 *   placement, record the outcome, and have the placement's driver issue its
 *   certificate (`DomainOps.issue`), recording it with its issuer.
 * - `POST /v1/domains/remove` — release the domain's certificate through the
 *   issuer recorded with it, then delete the domain.
 *
 * Each tells the placement's driver afterwards (`DomainOps.domainsChanged`).
 */
import { isLunoraError } from "@lunora/errors";

import { api } from "../../../lunora/_generated/api";
import { internal } from "../../../lunora/_generated/internal";
import { requireIssuer } from "../../domains/issuers";
import { createDohResolver, domainTxtToken, normalizeHostname, verifyDomain } from "../../domains/verify";
import type { DomainCertificate, TargetDriver } from "../../targets/driver";
import { registeredFleet, resolveTargetDriver } from "../../targets/registry";
import { placementFor } from "./deploy";
import type { RouterEnv } from "./shared";
import { isOptionalString, jsonError, nonEmptyString, readJsonObject, rejected, requireContext } from "./shared";

/** The `{ id, organizationId }` a domain verify or remove names, or `undefined` when either is not a non-empty string. */
const readDomainTarget = async (request: Request): Promise<undefined | { id: string; organizationId: string }> => {
    const body = await readJsonObject(request);
    const id = nonEmptyString(body?.["id"]);
    const organizationId = nonEmptyString(body?.["organizationId"]);

    return id && organizationId ? { id, organizationId } : undefined;
};

interface DomainRowLike {
    certificateIssuer?: null | string;
    customHostnameId?: null | string;
    edgeBlockedAt?: null | number;
    hostname: string;
    projectId: string; // secret-scanner:allow -- domain field name
    txtToken: string;
}

/** What removing a domain must release first (`internal.domains.removalTarget`). */
interface RemovalTarget {
    certificateIssuer?: string;
    certificateScope?: string;
    customHostnameId?: string;
    hostname: string;
    projectId: string; // secret-scanner:allow -- domain field name
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The driver of a project's placement, built once per request. */
const driverFor = async (
    context: ReturnType<typeof requireContext>,
    environment: RouterEnv,
    organizationId: string,
    projectId: string,
): Promise<TargetDriver> => resolveTargetDriver(await placementFor(context, environment, organizationId, projectId), environment);

/**
 * Tell the placement's driver its project's domains changed, best-effort:
 * the request already did what it was asked, so a failure is only logged —
 * the target catches up at its next sync.
 */
const notifyDomainsChanged = async (driver: TargetDriver | undefined, hostname: string): Promise<void> => {
    try {
        await driver?.domains.domainsChanged?.();
    } catch (error) {
        // eslint-disable-next-line no-console -- the request already succeeded; nothing else can carry this
        console.warn("[domains]", `${hostname} changed, but its target could not be told: ${messageOf(error)}`);
    }
};

/**
 * `POST /v1/domains` — add a hostname to a project under the caller's session.
 * Returns the `_lunora.&lt;host>` TXT record the user must create.
 */
export const handleDomainAddRoute = async (request: Request, environment: RouterEnv): Promise<Response> => {
    const context = requireContext(environment);

    const body = await readJsonObject(request);
    const hostname = nonEmptyString(body?.["hostname"]);
    const organizationId = nonEmptyString(body?.["organizationId"]);
    const projectId = nonEmptyString(body?.["projectId"]);
    const redirectTo = body?.["redirectTo"];
    const redirectStatusCode = body?.["redirectStatusCode"];

    if (!hostname || !organizationId || !projectId) {
        return jsonError(400, "hostname, organizationId and projectId are required strings");
    }

    if (!isOptionalString(redirectTo) || (redirectStatusCode !== undefined && typeof redirectStatusCode !== "number")) {
        return jsonError(400, "redirectTo, when given, is a string, and redirectStatusCode a number");
    }

    const args = { hostname, organizationId, projectId, redirectStatusCode, redirectTo }; // secret-scanner:allow -- domain field name
    let result: { id: string; txtName: string; txtToken: string };

    try {
        result = await context.runMutation<{ id: string; txtName: string; txtToken: string }>(api.domains.add, args);
    } catch (error) {
        // Another organization holds the hostname. Its claim yields only to this
        // organization's TXT token on the hostname — the proof `add` cannot see.
        if (!isLunoraError(error) || error.code !== "CONFLICT") {
            return rejected(error, "domain add failed");
        }

        const proof = await verifyDomain(normalizeHostname(hostname), {
            resolve: createDohResolver(),
            txtToken: await domainTxtToken(organizationId, hostname),
        });

        if (!proof.txtOk) {
            return rejected(error, "domain add failed");
        }

        try {
            result = await context.runMutation<{ id: string; txtName: string; txtToken: string }>(internal.domains.addProven, args);
        } catch (error_) {
            return rejected(error_, "domain add failed");
        }
    }

    const driver = await driverFor(context, environment, organizationId, projectId).catch(() => undefined);

    await notifyDomainsChanged(driver, hostname);

    return Response.json(result);
};

/**
 * Request a verified domain's certificate. The domain is verified either way: a
 * certificate the issuer refused is recorded on the row (and retried by the next
 * verify), never a failed verify.
 */
const issueFor = async (driver: TargetDriver, domain: DomainRowLike): Promise<DomainCertificate | undefined> => {
    try {
        return await driver.domains.issue({
            // Only a certificate this same target issued is its to re-read.
            ...(domain.customHostnameId == null || domain.certificateIssuer !== driver.id ? {} : { customHostnameId: domain.customHostnameId }),
            hostname: domain.hostname,
        });
    } catch (error) {
        return { error: messageOf(error).slice(0, 256), sslStatus: "failed" };
    }
};

/**
 * `POST /v1/domains/verify` — run the DNS checks for a domain (TXT token +
 * pointing at the platform) and record the outcome. Runs under
 * the caller's session; the DNS lookups use DNS-over-HTTPS at the edge.
 */
export const handleDomainVerifyRoute = async (request: Request, environment: RouterEnv): Promise<Response> => {
    const context = requireContext(environment);

    const body = await readDomainTarget(request);

    if (!body) {
        return jsonError(400, "id and organizationId are required strings");
    }

    try {
        // Owner/admin, the domain in the org, and the org serving (not suspended or
        // over its cap): verifying must never undo an edge block (plan 365 W8). Every
        // write below is scoped by the organization this verified, not the body.
        const { domain, organizationId } = await context.runQuery<{ domain: DomainRowLike; organizationId: string }>(internal.domains.verifyTarget, {
            id: body.id,
            organizationId: body.organizationId,
        });

        // The CNAME targets are the project's placement's: a box answers on its own hostname, WfP on the apex.
        const driver = await driverFor(context, environment, organizationId, domain.projectId);
        const result = await verifyDomain(domain.hostname, {
            platformTargets: driver.domains.platformTargets(),
            resolve: createDohResolver(),
            txtToken: domain.txtToken,
        });

        // The resolver did not answer, so nothing was learned: the stored verdict stands, and the caller tries again.
        if (result.verified === undefined) {
            return Response.json({ ...result, verified: false });
        }

        await context.runMutation(internal.domains.markVerified, { id: body.id, organizationId, verified: result.verified });

        // A domain the suspension edge-blocked is restored by the edge-block sweep on
        // recovery (plan 365 W8); issuing here would put a suspended org back on the edge.
        const certificate = result.verified && domain.edgeBlockedAt == null ? await issueFor(driver, domain) : undefined;

        if (certificate !== undefined) {
            const issued = certificate.customHostnameId !== undefined && certificate.scope !== undefined;

            await context.runMutation(internal.domains.recordCertificate, {
                ...(issued ? { customHostnameId: certificate.customHostnameId, issuer: driver.id, scope: certificate.scope } : {}),
                ...(certificate.error === undefined ? {} : { error: certificate.error }),
                id: body.id,
                organizationId,
                sslStatus: certificate.sslStatus,
            });
        }

        await notifyDomainsChanged(driver, domain.hostname);

        return Response.json({ ...result, ...(certificate === undefined ? {} : { certificate }) });
    } catch (error) {
        return rejected(error, "domain verification failed");
    }
};

/**
 * `POST /v1/domains/remove` — remove a domain under the caller's session
 * (owner/admin). Its certificate is released first, through the issuer
 * recorded with it (`cloudflare-wfp`: its Cloudflare-for-SaaS custom hostname)
 * — whatever the project's target is now; if that fails the domain stays, so no
 * certificate outlives its row, and the caller retries.
 */
export const handleDomainRemoveRoute = async (request: Request, environment: RouterEnv): Promise<Response> => {
    const context = requireContext(environment);
    const body = await readDomainTarget(request);

    if (!body) {
        return jsonError(400, "id and organizationId are required strings");
    }

    let target: RemovalTarget;

    try {
        target = await context.runQuery<RemovalTarget>(internal.domains.removalTarget, { id: body.id, organizationId: body.organizationId });
    } catch (error) {
        return rejected(error, "domain removal refused");
    }

    // Resolved once, for `domainsChanged` afterwards. A project whose placement no
    // longer resolves (a revoked box, say) still loses its domain: nothing serves it.
    const driver = await driverFor(context, environment, body.organizationId, target.projectId).catch(() => undefined);

    if (target.customHostnameId !== undefined) {
        try {
            await requireIssuer(target, (id) => registeredFleet(id, environment)).release(target.customHostnameId);
        } catch (error) {
            return jsonError(502, `could not release this domain's certificate, so it was kept; try again: ${messageOf(error)}`);
        }
    }

    try {
        await context.runMutation(internal.domains.remove, { id: body.id, organizationId: body.organizationId });
    } catch (error) {
        return rejected(error, "domain removal failed");
    }

    await notifyDomainsChanged(driver, target.hostname);

    return Response.json({ ok: true });
};
