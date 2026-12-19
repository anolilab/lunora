/** What a Cloudflare account must have before a Worker can be uploaded to it. */
import { existsSync } from "node:fs";
import { dirname } from "node:path";

import type { WranglerConfig } from "@lunora/config/cloudflare";
import { findWranglerFile, readWranglerJsonc } from "@lunora/config/cloudflare";

import { nonEmpty } from "../../util/cloudflare-credentials";
import { resolveDeployedOrigin } from "../../util/deployed-origin";
import { checkWorkersSubdomain } from "../../util/workers-subdomain";
import { clientBuildRuns } from "../build/framework-build";
import { deployedConfig } from "./hyperdrive";
import type { DeployCommandOptions } from "./types";

/** A wrangler config and the environment to read in it, `undefined` for a generated one, which is already resolved. */
type UploadedConfig = ReturnType<typeof deployedConfig>;

/**
 * The account wrangler deploys a config to: the environment's own when it sets one, else the top level's, and
 * `CLOUDFLARE_ACCOUNT_ID` only for a config that names none.
 */
const deployAccountId = (config: UploadedConfig | undefined): string | undefined => {
    const parsed = config === undefined || !existsSync(config.path) ? undefined : readWranglerJsonc<WranglerConfig>(config.path).parsed;
    const own = config?.environment === undefined ? undefined : nonEmpty(parsed?.env?.[config.environment]?.account_id);

    return own ?? nonEmpty(parsed?.account_id) ?? nonEmpty(process.env.CLOUDFLARE_ACCOUNT_ID);
};

/** The config wrangler uploads for the app: it follows the redirect a build left on its own. */
const appConfig = (options: DeployCommandOptions, cwd: string): UploadedConfig[] => {
    const path = findWranglerFile(cwd);

    return path === undefined ? [] : [deployedConfig(path, options.env)];
};

const isPrebuilt = (options: DeployCommandOptions): boolean => options.skipCodegen === true || options.frameworkBuild === false;

/** The accounts known before any build runs. A prebuilt deploy uploads the config an earlier build generated, so that one is read. */
const accountsBeforeBuild = (options: DeployCommandOptions, cwd: string, servicePaths: ReadonlyArray<string>): Set<string | undefined> =>
    new Set(
        [findWranglerFile(cwd), ...servicePaths].map((path) => {
            if (path === undefined) {
                return deployAccountId(undefined);
            }

            return deployAccountId(isPrebuilt(options) ? deployedConfig(path, options.env) : { environment: options.env, path });
        }),
    );

/**
 * Whether this run is a deploy to the account the config names. `build` and `prepare` publish nothing and promise no
 * account access. A temporary deploy goes to an account wrangler makes, and `lunora preview` has already read the
 * subdomain to build the preview's URL.
 */
const deploysToConfiguredAccount = (options: DeployCommandOptions, target: string): boolean =>
    target === "cloudflare" && (options.commandName ?? "deploy") === "deploy" && options.temporary !== true && options.isolatedPreview !== true;

/** Log what each account's subdomain lookup found, and return the error for the accounts without one. */
const subdomainError = async (options: DeployCommandOptions, accountIds: ReadonlyArray<string | undefined>): Promise<string | undefined> => {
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
): Promise<string | undefined> =>
    deploysToConfiguredAccount(options, target) ? subdomainError(options, [...accountsBeforeBuild(options, cwd, servicePaths)]) : undefined;

/**
 * The same refusal for the accounts only a build's generated configs name, since a bundler plugin may set another one. Asked
 * after the build and before the first upload. `servicePaths` are the source configs, and `configs`
 * what is uploaded, the app's unless given.
 */
const builtAccountError = async (
    options: DeployCommandOptions,
    cwd: string,
    target: string,
    servicePaths: ReadonlyArray<string>,
    configs: ReadonlyArray<UploadedConfig> = appConfig(options, cwd),
): Promise<string | undefined> => {
    if (!deploysToConfiguredAccount(options, target)) {
        return undefined;
    }

    const asked = accountsBeforeBuild(options, cwd, servicePaths);
    const accountIds = [...new Set(configs.map((config) => deployAccountId(config)))].filter((accountId) => !asked.has(accountId));

    return subdomainError(options, accountIds);
};

/**
 * Name what a first deploy of the app and the services at `servicePaths` needs and a dry run did not check, so a passing
 * one is not read as a full check.
 */
const logUncheckedPrerequisites = (options: DeployCommandOptions, cwd: string, target: string, servicePaths: ReadonlyArray<string>): void => {
    if (!deploysToConfiguredAccount(options, target)) {
        return;
    }

    // A service is deployed from its source config when no build ran for it, whatever an earlier one left.
    const configs = [
        ...appConfig(options, cwd),
        ...servicePaths.map((path) =>
            isPrebuilt(options) || clientBuildRuns(dirname(path), options.frameworkBuild, options.env)
                ? deployedConfig(path, options.env)
                : { environment: options.env, path },
        ),
    ];
    const scopes = configs.map(({ environment, path }) => {
        const { parsed } = readWranglerJsonc<WranglerConfig>(path);

        // Wrangler inherits neither binding key into an environment.
        return environment === undefined ? parsed : parsed?.env?.[environment];
    });
    const declares = (key: "r2_buckets" | "send_email"): boolean => scopes.some((scope) => Array.isArray(scope?.[key]) && scope[key].length > 0);
    const customDomain = configs.some((config) => resolveDeployedOrigin({ ...config, stdout: undefined })?.customDomain === true);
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

export { accountPreflightError, appConfig, builtAccountError, logUncheckedPrerequisites };
