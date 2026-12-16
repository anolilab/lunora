/** What a Cloudflare account must have before a Worker can be uploaded to it, asked before the deploy builds anything. */
import type { WranglerConfig } from "@lunora/config/cloudflare";
import { findWranglerFile, readWranglerJsonc } from "@lunora/config/cloudflare";

import { checkWorkersSubdomain } from "../../util/workers-subdomain";
import type { DeployCommandOptions } from "./types";

/** The `account_id` wrangler deploys to: the environment's own when it sets one, else the top level's. */
const configuredAccountId = (cwd: string, environment: string | undefined): unknown => {
    const wranglerPath = findWranglerFile(cwd);
    const parsed = wranglerPath === undefined ? undefined : readWranglerJsonc<WranglerConfig>(wranglerPath).parsed;

    return (environment === undefined ? undefined : parsed?.env?.[environment]?.account_id) ?? parsed?.account_id;
};

/**
 * Refuse a deploy to an account without a workers.dev subdomain, and say so when that could not be checked.
 * A dry run asks too: it is what a CI gate runs to learn whether the real deploy will work. Returns the
 * error that stops the deploy, if any.
 */
const accountPreflightError = async (options: DeployCommandOptions, cwd: string, target: string): Promise<string | undefined> => {
    // `build` and `prepare` publish nothing and promise no account access. A temporary deploy goes to an account
    // wrangler makes, and `lunora preview` has already read the subdomain to build the preview's URL.
    if (target !== "cloudflare" || (options.commandName ?? "deploy") !== "deploy" || options.temporary === true || options.isolatedPreview === true) {
        return undefined;
    }

    const check = await checkWorkersSubdomain({ accountId: configuredAccountId(cwd, options.env) });
    const line = check.fix === undefined ? check.message : `${check.message} ${check.fix}`;

    if (check.verdict === "missing") {
        options.logger.error(line);

        return line;
    }

    if (check.verdict === "unchecked") {
        options.logger.info(line);
    }

    return undefined;
};

export default accountPreflightError;
