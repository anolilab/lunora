/** What a Cloudflare account must have before a Worker can be uploaded to it, asked before the deploy builds anything. */
import type { WranglerConfig } from "@lunora/config/cloudflare";
import { findWranglerFile, readWranglerJsonc } from "@lunora/config/cloudflare";

import { nonEmpty } from "../../util/cloudflare-credentials";
import { checkWorkersSubdomain } from "../../util/workers-subdomain";
import type { DeployCommandOptions } from "./types";

/** The `account_id` wrangler deploys to: the environment's own when it sets one, else the top level's. */
const configuredAccountId = (wranglerPath: string | undefined, environment: string | undefined): string | undefined => {
    const parsed = wranglerPath === undefined ? undefined : readWranglerJsonc<WranglerConfig>(wranglerPath).parsed;

    return (environment === undefined ? undefined : nonEmpty(parsed?.env?.[environment]?.account_id)) ?? nonEmpty(parsed?.account_id);
};

/**
 * Whether this run is a deploy to the account the config names. `build` and `prepare` publish nothing and promise no
 * account access. A temporary deploy goes to an account wrangler makes, and `lunora preview` has already read the
 * subdomain to build the preview's URL.
 */
const deploysToConfiguredAccount = (options: DeployCommandOptions, target: string): boolean =>
    target === "cloudflare" && (options.commandName ?? "deploy") === "deploy" && options.temporary !== true && options.isolatedPreview !== true;

/**
 * Refuse a deploy to an account without a workers.dev subdomain, and say so when that could not be checked. Every
 * account the app and the services at `servicePaths` deploy to is asked, since each service may name its own.
 * A dry run asks too: it is what a CI gate runs to learn whether the real deploy will work. Returns the
 * error that stops the deploy, if any.
 */
const accountPreflightError = async (
    options: DeployCommandOptions,
    cwd: string,
    target: string,
    servicePaths: ReadonlyArray<string>,
): Promise<string | undefined> => {
    if (!deploysToConfiguredAccount(options, target)) {
        return undefined;
    }

    // `CLOUDFLARE_ACCOUNT_ID` overrides every config's account, so it is then the only one.
    const accountIds =
        nonEmpty(process.env.CLOUDFLARE_ACCOUNT_ID) === undefined
            ? [...new Set([findWranglerFile(cwd), ...servicePaths].map((path) => configuredAccountId(path, options.env)))]
            : [undefined];
    const checks = await Promise.all(
        accountIds.map(async (accountId) => {
            const { fix, message, verdict } = await checkWorkersSubdomain({ accountId });
            const account = accountId === undefined ? "a wrangler config without account_id" : `account ${accountId}`;

            return { line: `${accountIds.length > 1 ? `${account}: ` : ""}${message}${fix === undefined ? "" : ` ${fix}`}`, verdict };
        }),
    );
    const missing = checks.filter((check) => check.verdict === "missing").map((check) => check.line);

    for (const line of missing) {
        options.logger.error(line);
    }

    for (const { line } of checks.filter((check) => check.verdict === "unchecked")) {
        options.logger.info(line);
    }

    return missing.length === 0 ? undefined : missing.join("\n");
};

/** Name what a first deploy needs and a dry run did not check, so a passing one is not read as a full check. */
const logUncheckedPrerequisites = (options: DeployCommandOptions, cwd: string, target: string, customDomain: boolean): void => {
    if (!deploysToConfiguredAccount(options, target)) {
        return;
    }

    const wranglerPath = findWranglerFile(cwd);
    const parsed = wranglerPath === undefined ? undefined : readWranglerJsonc<WranglerConfig>(wranglerPath).parsed;
    // Wrangler inherits neither binding key into an environment.
    const scope = options.env === undefined ? parsed : parsed?.env?.[options.env];
    const declares = (key: "r2_buckets" | "send_email"): boolean => Array.isArray(scope?.[key]) && scope[key].length > 0;
    const unchecked = [
        "the API token's permissions",
        ...(declares("r2_buckets") ? ["R2 being enabled"] : []),
        ...(customDomain ? ["the custom domain's DNS and certificate"] : []),
        ...(declares("send_email") ? ["the email sending domain"] : []),
    ];

    options.logger.info(
        `dry run: not checked, and a first deploy needs: ${unchecked.join(", ")}. See https://lunora.sh/docs/deployment#first-deploy-to-a-new-account`,
    );
};

export { accountPreflightError, logUncheckedPrerequisites };
