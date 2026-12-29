/**
 * Server-side product analytics for the control plane itself (the
 * studio observes tenants; nothing observed us).
 *
 * Plain `fetch` against PostHog's capture endpoint rather than `posthog-node`:
 * that SDK batches on a timer and flushes on process exit, and a Worker isolate
 * has neither — it is frozen between requests and torn down without notice, so
 * a batch queued during one request is simply lost. One request per event,
 * handed to `waitUntil`, is the shape that survives the runtime.
 *
 * Every call is best-effort and non-blocking. Analytics must never fail, slow,
 * or change the outcome of a deploy: a rejected capture is swallowed, and a
 * missing `POSTHOG_PROJECT_TOKEN` makes the whole module a no-op rather than an
 * error, so a cell without a PostHog project runs exactly as before.
 *
 * These events are about the PLATFORM, not about people. They are keyed on the
 * organization and the cell, never on an end user, and they carry ids and
 * outcomes — never a tenant's script contents, secret values, log lines, or
 * hostnames.
 */

/** Fields every server event carries, so a query can slice by cell without joining. */
interface ServerEventContext {
    /** This cell's name (`cells.name`), so a fleet-wide query can attribute a spike to one cell. */
    cell?: string;
    /** The organization the event is about. The `distinct_id` — the platform's unit of behaviour is a tenant, not a person. */
    organizationId: string;
}

/** The env this module reads. Structural, so the deploy router and the sweeps can both satisfy it. */
export interface AnalyticsEnv extends Record<string, unknown> {
    POSTHOG_HOST?: string;
    POSTHOG_PROJECT_TOKEN?: string;
}

/** PostHog's default ingest host, used when a cell does not name its own (self-hosted) one. */
const DEFAULT_HOST = "https://eu.i.posthog.com";

/** Outbound cap. A hung analytics endpoint must not hold a `waitUntil` open behind it. */
const TIMEOUT_MS = 5000;

/**
 * Send one event, or do nothing when analytics is not configured.
 *
 * Returns a promise the caller is expected to hand to `ctx.waitUntil` rather
 * than await — the deploy that triggered it should not wait on telemetry, and
 * on workerd an un-awaited promise is cancelled at response time, so dropping
 * it entirely would silently send nothing.
 */
export const captureServerEvent = async (
    environment: AnalyticsEnv,
    event: string,
    context: ServerEventContext,
    properties: Record<string, boolean | number | string> = {},
): Promise<void> => {
    const token = environment.POSTHOG_PROJECT_TOKEN;

    if (typeof token !== "string" || token === "") {
        return;
    }

    const host = typeof environment.POSTHOG_HOST === "string" && environment.POSTHOG_HOST !== "" ? environment.POSTHOG_HOST : DEFAULT_HOST;

    try {
        // A relative path against a base ending in "/" keeps a proxy prefix
        // (`https://cloud.example/ph`) without a backtracking trim regex.
        await fetch(new URL("i/v0/e/", host.endsWith("/") ? host : `${host}/`), {
            body: JSON.stringify({
                api_key: token,
                distinct_id: context.organizationId,
                event,
                properties: {
                    ...properties,
                    // Same PostHog group as the studio's, so queries can join the two.
                    $groups: { organization: context.organizationId },
                    // Never store the control plane's egress IP: it would be personal data by accident.
                    $ip: null,
                    // Tells control-plane events apart from studio events.
                    $lib: "lunora-cloud-worker",
                    // `distinct_id` is an organization, so no person profile may be created for it.
                    $process_person_profile: false,
                    ...(context.cell === undefined ? {} : { cell: context.cell }),
                    organizationId: context.organizationId,
                },
                timestamp: new Date().toISOString(),
            }),
            headers: { "content-type": "application/json" },
            method: "POST",
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    } catch {
        // Swallowed on purpose. This runs beside deploys, provisioning and the
        // billing sweeps; a telemetry endpoint being down must not turn into a
        // failed deploy or an unhandled rejection in a cron tick.
    }
};
