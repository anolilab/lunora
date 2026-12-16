/**
 * `lunora doctor`'s workers.dev subdomain check: the same lookup `lunora deploy` refuses on, for every account the
 * app's config and its services' configs deploy to. `--env` picks the `.dev.vars` file doctor reads, not the accounts it checks.
 */
import type { WranglerConfig } from "@lunora/config/cloudflare";
import { readWranglerJsonc } from "@lunora/config/cloudflare";

import { nonEmpty } from "../../util/cloudflare-credentials";
import type { WorkersSubdomainCheck } from "../../util/workers-subdomain";
import { checkWorkersSubdomain } from "../../util/workers-subdomain";
import type { CloudflareTokenCheckOptions } from "./cloudflare-token-checks";
import { configuredAccountIds } from "./cloudflare-token-checks";
import type { DoctorCode, Finding, FindingLevel } from "./handler";

const SUBDOMAIN_FINDINGS = {
    missing: { code: "workers-subdomain-missing", level: "fail" },
    ok: { code: "workers-subdomain-ok", level: "pass" },
    unchecked: { code: "workers-subdomain-unchecked", level: "info" },
} as const satisfies Record<WorkersSubdomainCheck["verdict"], { code: DoctorCode; level: FindingLevel }>;

/** Every account a config deploys to, `undefined` standing for the one the credentials resolve to when it names none. */
const deployAccountIds = (parsed: WranglerConfig | undefined): (string | undefined)[] => {
    const configured = configuredAccountIds(parsed);

    return configured.length === 0 ? [undefined] : configured;
};

const checkSubdomains = async (
    parsed: WranglerConfig | undefined,
    servicePaths: ReadonlyArray<string>,
    options: CloudflareTokenCheckOptions,
    findings: Finding[],
): Promise<void> => {
    const environment = options.environment ?? process.env;
    // `CLOUDFLARE_ACCOUNT_ID` overrides every block's account, so it is then the only one checked.
    const accountIds =
        nonEmpty(environment.CLOUDFLARE_ACCOUNT_ID) === undefined
            ? [
                  ...new Set(
                      [parsed, ...servicePaths.map((path) => readWranglerJsonc<WranglerConfig>(path).parsed)].flatMap((config) => deployAccountIds(config)),
                  ),
              ]
            : [undefined];
    const results = await Promise.all(
        accountIds.map(async (accountId) => {
            return { accountId, check: await checkWorkersSubdomain({ accountId, environment, fetch: options.fetch }) };
        }),
    );

    for (const { accountId, check } of results) {
        const account = accountId === undefined ? "a wrangler config without account_id" : `account ${accountId}`;

        findings.push({
            ...SUBDOMAIN_FINDINGS[check.verdict],
            message: results.length > 1 ? `${account}: ${check.message}` : check.message,
            ...(check.fix === undefined ? {} : { fix: check.fix }),
        });
    }
};

export default checkSubdomains;
