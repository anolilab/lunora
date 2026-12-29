/**
 * `POST /v1/cloudflare-accounts` — connect an organization's own Cloudflare
 * account for the `cloudflare-workers` target, or rotate the token of one it
 * connected (`session`; the internal `cloudflareAccounts.connect` mutation
 * asserts owner/admin under the caller's session).
 *
 * The token is checked against the account BEFORE anything is stored
 * (`inspectAccount`): it must be active, reach this account with Workers
 * Scripts, and the account must have a `workers.dev` subdomain. Only then is it
 * sealed with `SECRET_ENCRYPTION_KEY` — the plaintext never reaches the
 * database, a log line or a response.
 */
import type { D1DatabaseLike } from "@lunora/d1";

import { internal } from "../../../lunora/_generated/internal";
import type { AuthEnv } from "../../auth";
import { authUserEmails } from "../../auth";
import { CloudflareTokenError } from "../../cloudflare/fetch";
import { sealAccountToken } from "../../cloudflare-accounts/store";
import { controlPlaneDatabase } from "../../d1-store";
import { inspectAccount, isCloudflareAccountId } from "../../targets/cloudflare-workers/api";
import { orgAdminEmails } from "../../telemetry/recipients";
import type { RouterEnv } from "./shared";
import { jsonError, readJsonObject, rejected, requireContext } from "./shared";

/** The request body, untrusted. */
interface ConnectBody {
    accountId?: unknown;
    /** Set to rotate the token of an existing connection. */
    id?: unknown;
    label?: unknown;
    organizationId?: unknown;
    token?: unknown;
}

/** Longest token accepted — Cloudflare's are 40 characters; anything near this is not one. */
const MAX_TOKEN_LENGTH = 512;

const MAX_LABEL_LENGTH = 128;

/** The body's fields, typed, or `undefined` when one is missing or malformed. */
const parseBody = (raw: ConnectBody | undefined): undefined | { accountId: unknown; id?: string; label: string; organizationId: string; token: string } => {
    const body = raw ?? {};
    const { id, label, organizationId, token } = body;
    const validToken = typeof token === "string" && token.length > 0 && token.length <= MAX_TOKEN_LENGTH;
    const validLabel = label === undefined || (typeof label === "string" && label.length <= MAX_LABEL_LENGTH);

    if (typeof organizationId !== "string" || !validToken || !validLabel || (id !== undefined && typeof id !== "string")) {
        return undefined;
    }

    return { accountId: body.accountId, ...(typeof id === "string" ? { id } : {}), label: typeof label === "string" ? label : "", organizationId, token };
};

export const handleCloudflareAccountConnectRoute = async (request: Request, environment: RouterEnv): Promise<Response> => {
    const context = requireContext(environment);

    if (!environment.SECRET_ENCRYPTION_KEY) {
        return jsonError(500, "SECRET_ENCRYPTION_KEY not configured");
    }

    const body = parseBody(await readJsonObject(request));

    if (body === undefined) {
        return jsonError(400, "organizationId, accountId and token are required");
    }

    const { accountId } = body;

    if (!isCloudflareAccountId(accountId)) {
        return jsonError(400, "accountId must be the 32-character hex account id from the Cloudflare dashboard");
    }
    let inspection: Awaited<ReturnType<typeof inspectAccount>>;

    try {
        inspection = await inspectAccount({ accountId, apiToken: body.token });
    } catch (error) {
        // A refused token is the caller's to fix; anything else is Cloudflare being unreachable.
        return error instanceof CloudflareTokenError
            ? jsonError(400, `the token was not accepted: ${error.message}`)
            : jsonError(502, "could not reach Cloudflare to check the token; try again");
    }

    let sealed: Awaited<ReturnType<typeof sealAccountToken>>;

    try {
        sealed = await sealAccountToken(environment.SECRET_ENCRYPTION_KEY, { accountId, organizationId: body.organizationId }, body.token);
    } catch (error) {
        return jsonError(500, error instanceof Error ? error.message : "token encryption failed");
    }

    try {
        const id = await context.runMutation<string>(internal.cloudflare_accounts.connect, {
            accountId,
            ...(inspection.displayName === null ? {} : { displayName: inspection.displayName }),
            ciphertext: sealed.ciphertext,
            cipherVersion: sealed.cipherVersion,
            ...(body.id === undefined ? {} : { id: body.id }),
            iv: sealed.iv,
            label: body.label,
            organizationId: body.organizationId,
            permissions: inspection.permissions,
            ...(inspection.token.expiresAt === undefined ? {} : { tokenExpiresAt: inspection.token.expiresAt }),
            workersSubdomain: inspection.workersSubdomain,
        });

        return Response.json({ id, permissions: inspection.permissions, workersSubdomain: inspection.workersSubdomain });
    } catch (error) {
        return rejected(error, "connect Cloudflare account failed");
    }
};

/** How the recipients route resolves the owners' and admins' addresses; real by default, faked in tests. */
export type AdminEmails = (environment: RouterEnv, organizationId: string) => Promise<string[]>;

/** The shared lookup `POST /v1/alerts/test` and the alert drain use: members of the control-plane database, addresses from the auth plane. */
export const defaultAdminEmails: AdminEmails = async (environment, organizationId) => {
    const { DB } = environment;

    return DB ? orgAdminEmails(controlPlaneDatabase(DB as D1DatabaseLike), organizationId, authUserEmails(environment as AuthEnv)) : [];
};

/**
 * `POST /v1/cloudflare-accounts/alert-recipients` — the addresses of an
 * organization's owners and admins, the default recipients of Cloudflare usage
 * alerts (`session`; the internal `cloudflareAlerts.assertAlertsManager`
 * query asserts owner/admin first). At the edge because the addresses live in
 * the auth plane, which a Lunora action cannot reach.
 */
export const handleCloudflareAlertRecipientsRoute = async (
    request: Request,
    environment: RouterEnv,
    adminEmails: AdminEmails = defaultAdminEmails,
): Promise<Response> => {
    const context = requireContext(environment);
    const body = await readJsonObject(request);

    if (typeof body?.organizationId !== "string") {
        return jsonError(400, "organizationId is required");
    }

    try {
        await context.runQuery<null>(internal.cloudflare_alerts.assertAlertsManager, { organizationId: body.organizationId });
    } catch (error) {
        return rejected(error, "alert recipients lookup refused");
    }

    return Response.json({ recipients: await adminEmails(environment, body.organizationId) });
};
