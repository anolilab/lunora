/**
 * Whether the Cloudflare account has a workers.dev subdomain. Cloudflare refuses
 * every Worker upload without one (code 10063), also for a Worker with
 * `workers_dev: false` and a custom domain, and wrangler only meets that refusal
 * at the upload, after the whole build.
 * @see https://developers.cloudflare.com/api/resources/workers/subresources/subdomains/methods/get/
 */
import type { CloudflareRestOutcome } from "../../../../shared/cloudflare-rest";
import { cloudflareRestRequest } from "../../../../shared/cloudflare-rest";
import { displaySafe } from "../../../../shared/display-safe";
import type { CloudflareEnvironment } from "./cloudflare-credentials";
import { nonEmpty, resolveCloudflareCredentials } from "./cloudflare-credentials";

/** How long the lookup may take before it counts as unchecked: it must never stall a deploy. */
const REQUEST_TIMEOUT_MS = 5000;

/**
 * The error code for an account without a subdomain. The public reference does not list it; wrangler's
 * own subdomain lookup (4.169.1) branches on it. An HTTP 404 alone is not proof: a wrong account id has one too.
 */
const NO_SUBDOMAIN_CODE = 10_007;

/** `unchecked` covers everything that says nothing about the account (no credentials, a refusal, no answer), so it must never block. */
interface WorkersSubdomainCheck {
    fix?: string;
    message: string;
    verdict: "missing" | "ok" | "unchecked";
}

interface WorkersSubdomainOptions {
    /** The config's `account_id`. Wrangler deploys to it even when `CLOUDFLARE_ACCOUNT_ID` names another account. */
    accountId?: unknown;
    environment?: CloudflareEnvironment;
    fetch?: typeof globalThis.fetch;
}

const MISSING_SUBDOMAIN =
    "the Cloudflare account has no workers.dev subdomain, and Cloudflare refuses every Worker upload without one, even with workers_dev off and a custom domain.";

/** The token is named by its variable, so the command can be pasted and never carries the value. */
const registerSubdomainFix = (accountId = "<account_id>"): string =>
    `Register one under a name you choose: curl -X PUT "https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/subdomain" ` +
    // eslint-disable-next-line no-secrets/no-secrets -- a shell variable name in a command to paste, not a credential
    `-H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" --data '{"subdomain":"<name>"}'. ` +
    "The name becomes public, as part of every workers.dev hostname of the account, so do not use an email address or anything private. " +
    "The dashboard can register one too, but may derive the name from the account's name.";

/** Whether Cloudflare answered that the account has no subdomain, as opposed to not answering the question. */
const isMissingSubdomain = (outcome: CloudflareRestOutcome): boolean => {
    if (outcome.ok) {
        return false;
    }

    try {
        const { errors } = JSON.parse(outcome.text) as { errors?: ({ code?: unknown } | null)[] };

        return Array.isArray(errors) && errors.some((error) => error?.code === NO_SUBDOMAIN_CODE);
    } catch {
        return false;
    }
};

const unchecked = (reason: string, fix?: string): WorkersSubdomainCheck => {
    return {
        ...(fix === undefined ? {} : { fix }),
        message: `the account's workers.dev subdomain was not checked: ${reason}.`,
        verdict: "unchecked",
    };
};

/** Look the account's subdomain up. Never throws. */
const checkWorkersSubdomain = async (options: WorkersSubdomainOptions = {}): Promise<WorkersSubdomainCheck> => {
    const credentials = resolveCloudflareCredentials(options.environment ?? process.env, undefined);
    const { token } = credentials;
    const accountId = nonEmpty(options.accountId) ?? credentials.accountId;

    if (token === undefined || accountId === undefined) {
        return unchecked(
            token === undefined ? "CLOUDFLARE_API_TOKEN is not set" : "no account id is set",
            "Set CLOUDFLARE_API_TOKEN (Workers Scripts Read) and CLOUDFLARE_ACCOUNT_ID (or `account_id` in wrangler.jsonc) to check it.",
        );
    }

    let outcome: CloudflareRestOutcome;

    try {
        outcome = await cloudflareRestRequest({
            accountId,
            apiToken: token,
            ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
            init: { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
            path: "/workers/subdomain",
        });
    } catch (error) {
        // `fetch` quotes a header value it cannot send, and that value is the token.
        return unchecked((error instanceof Error ? error.message : String(error)).replaceAll(token, "<token>"));
    }

    if (isMissingSubdomain(outcome)) {
        return { fix: registerSubdomainFix(accountId), message: MISSING_SUBDOMAIN, verdict: "missing" };
    }

    if (!outcome.ok) {
        const denied = outcome.status === 401 || outcome.status === 403;

        return unchecked(
            `the Cloudflare API answered HTTP ${String(outcome.status)}`,
            denied ? `Give CLOUDFLARE_API_TOKEN Workers Scripts access on account ${accountId}.` : undefined,
        );
    }

    const { result } = outcome.body;
    const subdomain = typeof result === "object" && result !== null && "subdomain" in result ? result.subdomain : undefined;

    return typeof subdomain === "string" && subdomain !== ""
        ? { message: `the Cloudflare account has a workers.dev subdomain (${displaySafe(subdomain)}).`, verdict: "ok" }
        : unchecked("the Cloudflare API's answer carried none");
};

export type { WorkersSubdomainCheck, WorkersSubdomainOptions };
export { checkWorkersSubdomain, isMissingSubdomain, MISSING_SUBDOMAIN, registerSubdomainFix };
