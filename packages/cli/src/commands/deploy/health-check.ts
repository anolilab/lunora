/** `lunora deploy --health-check`: prove the version just deployed answers, within a ceiling a CI job can plan for. */
import type { DeployedOrigin } from "../../util/deployed-origin";
import { HEALTH_PATH, HEALTH_READY_PATH, probeHealth } from "../../util/health-probe";
import { resolveWorkerUrl } from "../../util/resolve-target";
import type { DeployCommandOptions, DeployCommandResult } from "./types";

const DELAY_MS = 2000;

/** A fresh version of a reachable host takes seconds to propagate. */
const DEFAULT_TIMEOUT_SECONDS = 10;

/** A custom domain attached by this deploy needs its DNS record and certificate first, which takes a minute or more. */
const CUSTOM_DOMAIN_TIMEOUT_SECONDS = 120;

/** Why `--health-check-timeout` cannot be used, or `undefined` when it is absent or fine. */
const healthCheckTimeoutError = ({ healthCheck, healthCheckTimeout }: DeployCommandOptions): string | undefined => {
    if (healthCheckTimeout === undefined) {
        return undefined;
    }

    // The probe counts in milliseconds, where a huge number of seconds overflows to a wait without end.
    if (!Number.isFinite(healthCheckTimeout * 1000) || healthCheckTimeout <= 0) {
        return "--health-check-timeout must be a positive number of seconds";
    }

    return healthCheck === true ? undefined : "--health-check-timeout sets how long --health-check waits, so it needs --health-check";
};

/**
 * Probes the readiness gate first and falls back to the aggregate route (older
 * deployments have no `/ready`), retrying until the timeout because a single
 * immediate probe of a still-propagating deploy is a coin flip.
 *
 * Returns `undefined` when the flag wasn't set. The URL is the origin this deploy
 * published to, falling back to the recorded link for THIS environment; with
 * neither, the step refuses rather than guessing an origin.
 */
const runHealthCheck = async (options: DeployCommandOptions, cwd: string, origin: DeployedOrigin | undefined): Promise<DeployCommandResult["healthCheck"]> => {
    if (options.healthCheck !== true) {
        return undefined;
    }

    const baseUrl = origin?.url ?? resolveWorkerUrl({ cwd, env: options.env });

    if (baseUrl === undefined) {
        const message =
            "--health-check: the deploy succeeded, but no URL to probe could be resolved — wrangler.jsonc has no custom domain or whole-host route for this environment, wrangler's output carried no workers.dev URL, and this checkout has no link for this environment. Run `lunora link --url <https://your-worker>` and re-deploy, or drop --health-check.";

        options.logger.error(message);

        return { error: message, ok: false, url: "" };
    }

    const timeoutSeconds = options.healthCheckTimeout ?? (origin?.customDomain === true ? CUSTOM_DOMAIN_TIMEOUT_SECONDS : DEFAULT_TIMEOUT_SECONDS);
    const deadlineMs = timeoutSeconds * 1000;

    options.logger.info(`health check: waiting up to ${String(timeoutSeconds)}s for ${baseUrl}`);

    const probe = await probeHealth({
        attempts: Math.ceil(deadlineMs / DELAY_MS),
        baseUrl,
        deadlineMs,
        delayMs: DELAY_MS,
        fetchImpl: options.healthFetch,
        // The readiness gate answers "can this version serve"; the aggregate is
        // the one that exists on older deployments.
        paths: [HEALTH_READY_PATH, HEALTH_PATH],
        sleep: options.healthSleep,
    });

    if (probe.error === undefined) {
        options.logger.success(`health check ok (${probe.url})`);

        return { ok: true, url: probe.url };
    }

    // The deploy SUCCEEDED and the probe did not — different facts, and the
    // message has to say which one failed or it reads as a broken deploy.
    options.logger.error(
        `--health-check: the deploy succeeded, but the new version did not answer within ${String(timeoutSeconds)}s — ${probe.error}${
            origin?.customDomain === true ? ". A new custom domain can need longer for its DNS record and certificate: raise --health-check-timeout." : ""
        }`,
    );

    return { error: probe.error, ok: false, url: probe.url };
};

export { healthCheckTimeoutError, runHealthCheck };
