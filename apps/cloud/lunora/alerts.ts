import { LunoraError } from "@lunora/server";

import { periodStartOf } from "../src/billing/spend";
import type { AlertChannel, AlertDelivery, AlertFamily, DeployAlertSource, EventRule, SpendAlertSource } from "../src/telemetry/alerts";
import { alertFamily, fireDeployRules, fireSpendRules, isSafeWebhookUrl, renderTestAlert } from "../src/telemetry/alerts";
import { MIN_ANOMALY_SAMPLES } from "../src/telemetry/anomaly";
import { ORG_ADMINS_DESTINATION } from "../src/telemetry/recipients";
import type { UsageAlertMeter, UsageThresholdSuggestion } from "../src/telemetry/usage-alerts";
import { isUsageAlertMeter, previousPeriodStart, usageThresholdSuggestion, usageTotal } from "../src/telemetry/usage-alerts";
import type { Doc as Document_, Id } from "./_generated/dataModel";
import type { MutationCtx as MutationContext } from "./_generated/server";
import { internalMutation, internalQuery, mutation, query, v } from "./_generated/server";
import type { MemberRole } from "./authz";
import { assertMember } from "./authz";
import { rateLimit } from "./guards";
import { collectAll } from "./paginate";
import { alertTarget, anomalyTarget, usageAlertMeter } from "./tables/shared";
import { boundedString, LIMITS } from "./validators";

/**
 * Alert rules + fired alerts — the Cloud Observability "watches while you sleep"
 * tier. Rules are configured from the dashboard (owners/admins) and evaluated
 * inside the telemetry ingest (`lunora/telemetry.ts`), which inserts a `firing`
 * alert row when a rule's threshold is first crossed. The router edge reads it
 * back through {@link firingDeliveries}, delivers it (email/webhook) and calls
 * {@link markDelivered}. These functions back the hosted `AlertsSection`; reads
 * are members-only.
 */

type AlertRuleRow = Document_<"alertRules">;

type AlertRow = Document_<"alerts">;

/**
 * Refuse a row that is missing or belongs to another organization.
 *
 * Callers load the row through the TABLE-PINNED facade (`context.db.alertRules.get`, …)
 * and write through the same facade, never the bare `context.db.get`/`patch`/
 * `delete`. The bare reader resolves an id of ANY table, so `setRuleEnabled`
 * handed an `alerts` id, or `deleteSilence` handed an `alertRules` id, passed the
 * org check on the wrong row and then patched or deleted it. Pinned, an id of
 * another table reads as missing.
 */
const assertInOrg = (row: null | { organizationId: Id<"organizations"> }, organizationId: Id<"organizations">, label: string): void => {
    if (row?.organizationId !== organizationId) {
        throw new LunoraError("NOT_FOUND", `${label} not found in this organization`);
    }
};

/**
 * What a member who may not read delivery destinations sees in their place. A Slack
 * webhook URL or a PagerDuty routing key is a credential: anyone who can read it can
 * post into the organization's channel.
 */
const REDACTED_DESTINATION = "redacted";

/** Owners and admins read destinations; other members see the rows with the destination redacted. */
const withDestination = <T extends { destination: string }>(rows: T[], role: MemberRole): T[] => {
    if (role === "owner" || role === "admin") {
        return rows;
    }

    return rows.map((row) => {
        return { ...row, destination: REDACTED_DESTINATION };
    });
};

/** An org's alert rules, most-recent first. Destinations are redacted for members below admin. */
export const rules = query
    .input({ organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { organizationId } }): Promise<AlertRuleRow[]> => {
        const member = await assertMember(context, organizationId);

        const { page } = await context.db.alertRules.findMany({ where: { organizationId } });

        return withDestination(
            page.toSorted((a, b) => b.createdAt - a.createdAt),
            member.role,
        );
    });

/** The largest anomaly threshold accepted, in standard deviations; past it a rule could never fire. */
const MAX_ANOMALY_THRESHOLD = 50;

/**
 * An anomaly rule thresholds a z-score, so its threshold is a signed number of
 * standard deviations: at least 1 sigma above (`gt`) or below (`lt`) normal. A
 * smaller magnitude fires on ordinary noise; a `gt` rule with a negative
 * threshold fires on every hour that is not a collapse.
 */
const assertAnomalyThreshold = (args: { comparator?: "gt" | "lt"; mode?: "deviation" | "threshold"; threshold: number }): void => {
    if (args.mode !== undefined) {
        throw new LunoraError("BAD_REQUEST", "mode applies to metric targets only");
    }

    const magnitude = args.comparator === "lt" ? -args.threshold : args.threshold;

    if (!Number.isFinite(magnitude) || magnitude < 1 || magnitude > MAX_ANOMALY_THRESHOLD) {
        throw new LunoraError(
            "BAD_REQUEST",
            `an anomaly threshold is a number of standard deviations: 1 to ${String(MAX_ANOMALY_THRESHOLD)} with "gt", -1 to -${String(MAX_ANOMALY_THRESHOLD)} with "lt"`,
        );
    }
};

/**
 * Validate a new rule's numeric shape, split out of {@link createRule} so the
 * mutation body stays about authorization + persistence.
 *
 * The rules differ by target family: count-crossing thresholds are event counts
 * (≥ 1), while metric thresholds are percentages / ms / cost budgets that may
 * legitimately be fractional (≥ 0) — and in `deviation` mode a percent change,
 * where a NEGATIVE threshold is the meaningful way to say "fell below normal",
 * so that mode is deliberately not floor-checked.
 */
const assertRuleShape = (
    args: { baselineWindows?: number; comparator?: "gt" | "lt"; mode?: "deviation" | "threshold"; threshold: number; windowMinutes?: number },
    family: AlertFamily,
): void => {
    const isMetric = family === "metric";

    if (family === "anomaly") {
        assertAnomalyThreshold(args);

        return;
    }

    if (args.mode === "deviation" && !isMetric) {
        throw new LunoraError("BAD_REQUEST", "deviation mode applies to metric targets only");
    }

    // An event rule has nothing numeric to validate — it has no quantity at all —
    // so the caller's `threshold` is ignored rather than rejected, and `createRule`
    // stores 0 rather than whatever arrived. A dashboard form that always sends the
    // field does not have to know which targets read it, and no reader inherits a
    // number nothing checked.
    if (family === "event") {
        return;
    }

    if (args.mode !== "deviation" && (isMetric ? args.threshold < 0 : args.threshold < 1)) {
        throw new LunoraError("BAD_REQUEST", isMetric ? "threshold must be at least 0" : "threshold must be at least 1");
    }

    if (isMetric && (args.windowMinutes === undefined || args.windowMinutes < 1)) {
        throw new LunoraError("BAD_REQUEST", "windowMinutes must be at least 1 for a metric rule");
    }

    if (args.baselineWindows !== undefined && args.baselineWindows < 1) {
        throw new LunoraError("BAD_REQUEST", "baselineWindows must be at least 1");
    }
};

/** One address, loosely: something@domain.tld with no whitespace — the mailer validates the rest. */
const EMAIL_ADDRESS = /^[^\s@]+@[^\s@][^\s.@]*\.[^\s@]+$/u;

/**
 * A usage rule names a meter the readback writes, a positive quantity, and
 * optionally a project of the organization; no other family takes either
 * field, so no row carries a meter nothing reads.
 */
const assertUsageRule = async (
    context: MutationContext,
    args: { meter?: string; projectId?: Id<"projects">; threshold: number },
    family: AlertFamily,
    organizationId: Id<"organizations">,
): Promise<void> => {
    if (family !== "usage") {
        if (args.meter !== undefined || args.projectId !== undefined) {
            throw new LunoraError("BAD_REQUEST", "meter and projectId apply to usage_threshold rules only");
        }

        return;
    }

    if (!isUsageAlertMeter(args.meter)) {
        throw new LunoraError("BAD_REQUEST", "a usage_threshold rule needs the meter it watches");
    }

    if (!Number.isFinite(args.threshold)) {
        throw new LunoraError("BAD_REQUEST", "threshold must be a finite quantity");
    }

    if (args.projectId !== undefined) {
        // Table-pinned, so an id of another table, or another organization's project, reads as missing.
        assertInOrg(await context.db.projects.get(args.projectId), organizationId, "project");
    }
};

/** A usage rule's own columns — its meter, and the project it is narrowed to; none for any other family. */
const usageRuleFields = (args: { meter?: UsageAlertMeter; projectId?: Id<"projects"> }, family: AlertFamily): Record<string, unknown> =>
    family === "usage" ? { meter: args.meter, ...(args.projectId === undefined ? {} : { projectId: args.projectId }) } : {};

/** Create an alert rule (owners/admins). New rules start enabled. */
export const createRule = mutation
    .use(rateLimit("api"))
    .input({
        // Metric `deviation` rules only: windows of history averaged into the
        // trailing baseline. Default 7.
        baselineWindows: v.optional(v.number()),
        channel: v.union(v.literal("email"), v.literal("webhook"), v.literal("slack"), v.literal("pagerduty")),
        // Metric and anomaly targets: how the window value (or score) is compared to `threshold`. Default `gt`.
        comparator: v.optional(v.union(v.literal("gt"), v.literal("lt"))),
        destination: boundedString(LIMITS.url),
        // `usage_threshold` only: the meter whose month-to-date usage is compared to `threshold`.
        meter: v.optional(usageAlertMeter),
        // Metric targets only: optional function-path scope for the window.
        functionPath: v.optional(boundedString(LIMITS.token)),
        // Metric targets only: compare the window value to `threshold` directly
        // (`threshold`, the default), or to its trailing baseline with
        // `threshold` read as a percent change (`deviation`).
        mode: v.optional(v.union(v.literal("threshold"), v.literal("deviation"))),
        name: boundedString(LIMITS.name),
        organizationId: v.id("organizations"),
        // `usage_threshold` only: count this project's usage alone. Absent ⇒ the whole organization.
        projectId: v.optional(v.id("projects")),
        target: alertTarget,
        threshold: v.number(),
        // Metric targets only: rolling window length in minutes (required for them).
        windowMinutes: v.optional(v.number()),
    })
    .mutation(async ({ ctx: context, args }): Promise<Id<"alertRules">> => {
        const { organizationId } = await assertMember(context, args.organizationId, ["owner", "admin"]);

        const family = alertFamily(args.target);
        const isMetric = family === "metric";

        assertRuleShape(args, family);
        await assertUsageRule(context, args, family, organizationId);

        // SSRF guard: the edge `fetch`es a `webhook`/`slack` destination when the
        // alert fires, so both must be an https URL to a public host. `pagerduty`'s
        // destination is an integration (routing) key posted to PagerDuty's own
        // fixed endpoint — it just has to be non-empty.
        if ((args.channel === "webhook" || args.channel === "slack") && !isSafeWebhookUrl(args.destination)) {
            throw new LunoraError("BAD_REQUEST", `${args.channel} destination must be an https:// URL to a public host`);
        }

        if (args.channel === "pagerduty" && args.destination.trim() === "") {
            throw new LunoraError("BAD_REQUEST", "pagerduty destination must be an integration (routing) key");
        }

        if (args.channel === "email" && args.destination !== ORG_ADMINS_DESTINATION && !EMAIL_ADDRESS.test(args.destination)) {
            throw new LunoraError(
                "BAD_REQUEST",
                `email destination must be an email address, or "${ORG_ADMINS_DESTINATION}" for the organization's owners and admins`,
            );
        }

        const { now } = context;

        return context.db.insert("alertRules", {
            channel: args.channel,
            createdAt: now,
            destination: args.destination,
            enabled: true,
            name: args.name,
            organizationId,
            target: args.target,
            // An event rule's threshold is never read, and storing an unvalidated
            // one (a `NaN`, a negative) leaves a number in the row that a future
            // reader could mistake for meaningful.
            threshold: family === "event" ? 0 : args.threshold,
            updatedAt: now,
            // Only persist the metric-only fields for metric rules, so a count
            // rule stays exactly as before (no stray comparator/window columns).
            ...(isMetric
                ? {
                      comparator: args.comparator ?? "gt",
                      windowMinutes: args.windowMinutes,
                      ...(args.functionPath ? { functionPath: args.functionPath } : {}),
                      ...(args.mode ? { mode: args.mode } : {}),
                      ...(args.baselineWindows === undefined ? {} : { baselineWindows: args.baselineWindows }),
                  }
                : {}),
            // An anomaly rule's comparator says which way the score must move.
            ...(family === "anomaly" ? { comparator: args.comparator ?? "gt" } : {}),
            ...usageRuleFields(args, family),
        });
    });

/** How soon one rule may be tested again: enough to retry a typo, too little to make it a spam relay. */
export const TEST_ALERT_COOLDOWN_MS = 30_000;

/** What `POST /v1/alerts/test` delivers: the rule's own channel and destination, and a test notification. */
export interface TestAlert {
    body: string;
    channel: AlertChannel;
    destination: string;
    organizationId: string;
    subject: string;
}

/**
 * Prepare a test notification for one rule (owners/admins): checks the caller
 * may, throttles it per rule, records it, and returns what the edge sends.
 * The send itself happens on the edge (`POST /v1/alerts/test`) — a mutation
 * has no `fetch` — so the caller sees the real outcome (a bounced webhook, a
 * mailer error) instead of "queued".
 */
export const prepareTestAlert = mutation
    .use(rateLimit("api"))
    .input({ organizationId: v.id("organizations"), ruleId: v.id("alertRules") })
    .mutation(async ({ ctx: context, args }): Promise<TestAlert> => {
        const member = await assertMember(context, args.organizationId, ["owner", "admin"]);
        const rule = await context.db.alertRules.get(args.ruleId);

        if (rule?.organizationId !== member.organizationId) {
            throw new LunoraError("NOT_FOUND", "alert rule not found in this organization");
        }

        if (rule.lastTestedAt != null && context.now - rule.lastTestedAt < TEST_ALERT_COOLDOWN_MS) {
            throw new LunoraError("TOO_MANY_REQUESTS", "this rule was tested a moment ago; try again in a few seconds");
        }

        await context.db.alertRules.patch(rule._id, { lastTestedAt: context.now });
        await context.db.insert("auditLog", {
            action: "alert_rule.test",
            actorUserId: member.userId,
            createdAt: context.now,
            organizationId: member.organizationId,
            target: rule.name,
        });

        return { channel: rule.channel, destination: rule.destination, organizationId: member.organizationId, ...renderTestAlert(rule) };
    });

/** Enable or disable a rule (owners/admins). */
export const setRuleEnabled = mutation
    .use(rateLimit("api"))
    .input({ enabled: v.boolean(), id: v.id("alertRules"), organizationId: v.id("organizations") })
    .mutation(async ({ ctx: context, args: { enabled, id, organizationId } }): Promise<Id<"alertRules">> => {
        await assertMember(context, organizationId, ["owner", "admin"]);
        assertInOrg(await context.db.alertRules.get(id), organizationId, "alert rule");
        await context.db.alertRules.patch(id, { enabled, updatedAt: context.now });

        return id;
    });

/** Delete a rule (owners/admins). Past fired alerts are retained. */
export const deleteRule = mutation
    .use(rateLimit("api"))
    .input({ id: v.id("alertRules"), organizationId: v.id("organizations") })
    .mutation(async ({ ctx: context, args: { id, organizationId } }): Promise<Id<"alertRules">> => {
        await assertMember(context, organizationId, ["owner", "admin"]);
        assertInOrg(await context.db.alertRules.get(id), organizationId, "alert rule");
        await context.db.alertRules.delete(id);

        return id;
    });

/** An org's fired alerts, most-recent first. Destinations are redacted for members below admin. */
export const list = query.input({ organizationId: v.id("organizations") }).query(async ({ ctx: context, args: { organizationId } }): Promise<AlertRow[]> => {
    const member = await assertMember(context, organizationId);

    const { page } = await context.db.alerts.findMany({ where: { organizationId } });

    return withDestination(
        page.toSorted((a, b) => b.createdAt - a.createdAt),
        member.role,
    );
});

/**
 * What the telemetry route needs to send the alerts `telemetry.ingest` just fired:
 * each row still `firing`, with its destination. Internal because the ingest is
 * callable with any ingest key, and a destination is for owners and admins only.
 *
 * Read at the primary: the rows were written a moment ago by another dispatch, and
 * a replica that has not caught up would answer none. A row read as missing anyway
 * is left out rather than refused, so the drain sends it instead of the whole batch
 * failing; a row already sent or failed is left out too. A row of another
 * organization is refused.
 */
export const firingDeliveries = internalQuery
    .input({ ids: v.array(v.id("alerts")), organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { ids, organizationId } }): Promise<AlertDelivery<Id<"alerts">>[]> => {
        const deliveries: AlertDelivery<Id<"alerts">>[] = [];

        for (const id of ids) {
            // eslint-disable-next-line no-await-in-loop -- small bounded set: the alerts one ingest call fired
            const { page } = await context.db.alerts.findMany({ consistency: "primary", where: { _id: id } });
            const row = page.at(0);

            if (row === undefined) {
                continue;
            }

            assertInOrg(row, organizationId, "alert");

            if (row.status === "firing") {
                deliveries.push({ body: row.body, channel: row.channel, destination: row.destination, id: row._id, subject: row.subject });
            }
        }

        return deliveries;
    });

/**
 * Stamp fired alerts delivered after the edge sent them. Internal: its only
 * caller is the telemetry route, after `telemetry.ingest` authorized the key
 * and returned these ids — re-checking the key here as a deploy key widened a
 * project-scoped key to the whole org and refused the ingest-only key the
 * tenant's `otlpSink` sends. Each id is still org-checked.
 */
export const markDelivered = internalMutation
    .input({
        ids: v.array(v.id("alerts")),
        organizationId: v.id("organizations"),
    })
    .mutation(async ({ ctx: context, args: { ids, organizationId } }): Promise<{ delivered: number }> => {
        const { now } = context;

        for (const id of ids) {
            // eslint-disable-next-line no-await-in-loop -- small bounded set; the global mutation is serialized
            assertInOrg(await context.db.alerts.get(id), organizationId, "alert");
            // eslint-disable-next-line no-await-in-loop -- see above
            await context.db.alerts.patch(id, { deliveredAt: now, status: "delivered", updatedAt: now });
        }

        return { delivered: ids.length };
    });

/** Every one of the org's rules on one event target: a single page stops at 1000, and a rule past it never fired. */
const allEventRules = async (context: MutationContext, organizationId: Id<"organizations">, target: "deploy" | "spend"): Promise<AlertRuleRow[]> =>
    collectAll<AlertRuleRow>((cursor) => context.db.alertRules.findMany({ cursor, where: { organizationId, target } }));

/** The org's enabled rules on one event target, shaped for the firing helpers. */
const enabledEventRules = async (context: MutationContext, organizationId: Id<"organizations">, target: "deploy" | "spend"): Promise<EventRule[]> => {
    const page = await allEventRules(context, organizationId, target);

    return page
        .filter((rule) => rule.enabled)
        .map((rule) => {
            return { channel: rule.channel, destination: rule.destination, name: rule.name, ruleId: rule._id };
        });
};

/** Silences an org may hold at once (pending or active). Ended ones are pruned on create. */
const MAX_SILENCES_PER_ORG = 20;

/** The longest one silence may run — long enough for a load-test week, short enough to never become "off". */
const MAX_SILENCE_MS = 30 * 24 * 60 * 60 * 1000;

type AnomalySilenceRow = Document_<"anomalySilences">;

/** An org's silences that have not ended yet, soonest-ending first (any member). */
export const silences = query
    .input({ organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { organizationId } }): Promise<AnomalySilenceRow[]> => {
        await assertMember(context, organizationId);

        const { page } = await context.db.anomalySilences.findMany({ where: { endsAt: { gt: context.now }, organizationId } });

        return page.toSorted((a, b) => a.endsAt - b.endsAt);
    });

/**
 * Silence an anomaly target for a window (owners/admins). While a silence overlaps
 * an hour, the anomaly sweep skips that hour of the target's signal entirely — no
 * score and no baseline update — instead of firing and hiding the alert.
 *
 * Bounded in count and length so a silence is a planned pause, never a way to
 * leave detection off: at most {@link MAX_SILENCES_PER_ORG} pending or active, each
 * at most {@link MAX_SILENCE_MS} long and starting within that horizon.
 */
export const createSilence = mutation
    .use(rateLimit("api"))
    .input({
        endsAt: v.number(),
        organizationId: v.id("organizations"),
        reason: boundedString(LIMITS.name),
        // Absent ⇒ now.
        startsAt: v.optional(v.number()),
        target: anomalyTarget,
    })
    .mutation(async ({ ctx: context, args }): Promise<Id<"anomalySilences">> => {
        const member = await assertMember(context, args.organizationId, ["owner", "admin"]);
        const { now } = context;
        const startsAt = args.startsAt ?? now;

        if (!Number.isFinite(startsAt) || !Number.isFinite(args.endsAt) || args.endsAt <= startsAt || args.endsAt <= now) {
            throw new LunoraError("BAD_REQUEST", "a silence must end after it starts, and in the future");
        }

        if (args.endsAt - startsAt > MAX_SILENCE_MS || startsAt > now + MAX_SILENCE_MS) {
            throw new LunoraError("BAD_REQUEST", "a silence may last at most 30 days and start within the next 30 days");
        }

        if (args.reason.trim() === "") {
            throw new LunoraError("BAD_REQUEST", "a silence needs a reason, so the next person knows why detection was off");
        }

        const { page } = await context.db.anomalySilences.findMany({ where: { organizationId: member.organizationId } });

        // Ended silences have no effect left; dropping them here keeps the table at
        // most MAX_SILENCES_PER_ORG rows per org without a prune cron.
        for (const ended of page.filter((row) => row.endsAt <= now)) {
            // eslint-disable-next-line no-await-in-loop -- at most MAX_SILENCES_PER_ORG rows
            await context.db.anomalySilences.delete(ended._id);
        }

        if (page.filter((row) => row.endsAt > now).length >= MAX_SILENCES_PER_ORG) {
            throw new LunoraError("BAD_REQUEST", `an organization may hold at most ${String(MAX_SILENCES_PER_ORG)} silences; remove one first`);
        }

        const id = await context.db.insert("anomalySilences", {
            createdAt: now,
            createdBy: member.userId,
            endsAt: args.endsAt,
            organizationId: member.organizationId,
            reason: args.reason.trim(),
            startsAt,
            target: args.target,
        });

        // Turning detection off is exactly what an attacker with an admin seat would
        // do first, so it leaves the same trail as any other security change.
        await context.db.insert("auditLog", {
            action: "alerts.silence.create",
            actorUserId: member.userId,
            createdAt: now,
            organizationId: member.organizationId,
            target: `${args.target} until ${new Date(args.endsAt).toISOString()}`,
        });

        return id;
    });

/** Remove a silence (owners/admins); detection resumes from the next hour. */
export const deleteSilence = mutation
    .use(rateLimit("api"))
    .input({ id: v.id("anomalySilences"), organizationId: v.id("organizations") })
    .mutation(async ({ ctx: context, args: { id, organizationId } }): Promise<Id<"anomalySilences">> => {
        const member = await assertMember(context, organizationId, ["owner", "admin"]);

        assertInOrg(await context.db.anomalySilences.get(id), organizationId, "silence");
        await context.db.anomalySilences.delete(id);
        await context.db.insert("auditLog", {
            action: "alerts.silence.delete",
            actorUserId: member.userId,
            createdAt: context.now,
            organizationId: member.organizationId,
            target: id,
        });

        return id;
    });

/** One signal's baseline as the Alerts tab shows it. */
interface AnomalyBaselineView {
    lastBucketStart: number;
    lastMean: number;
    lastScore: number;
    lastValue: number;
    samples: number;
    signal: "errors" | "requests" | "storage";
    /** `true` until the baseline has the day of history it needs to score. */
    warmingUp: boolean;
}

/** The org's anomaly baselines — the derived score the anomaly rules threshold (any member). */
export const anomalyBaselines = query
    .input({ organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { organizationId } }): Promise<AnomalyBaselineView[]> => {
        await assertMember(context, organizationId);

        const { page } = await context.db.anomalyBaselines.findMany({ where: { organizationId } });

        return page.map((row) => {
            return {
                lastBucketStart: row.lastBucketStart,
                lastMean: row.lastMean,
                lastScore: row.lastScore,
                lastValue: row.lastValue,
                samples: row.samples,
                signal: row.signal,
                warmingUp: row.samples <= MIN_ANOMALY_SAMPLES,
            };
        });
    });

/**
 * Fire the org's `deploy` rules for one release-path failure — insert an `alerts`
 * row per enabled rule and return how many were raised.
 *
 * A plain exported helper rather than a mutation of its own, because every caller
 * is already inside a mutation that has just written the failure it is reporting:
 * `builds.fail` and `deployments.updateStatus`. Firing in the
 * same transaction is what makes "the build is marked failed" and "somebody was
 * told" one outcome instead of two that can disagree.
 *
 * It deliberately does NOT deliver. Delivery needs `fetch`, which a mutation does
 * not have, so the row is left `firing` and the every-minute drain sweep
 * (`src/telemetry/alert-drain.ts`) sends it. That indirection is also what makes
 * an alert survive the edge dying mid-send, which the fire-and-deliver-inline
 * paths do not.
 *
 * `hash` carries the failing thing's id, so a re-fire for the same release is
 * identifiable in the alert list rather than looking like an unrelated second
 * failure.
 */
export const fireDeployAlerts = async (
    context: MutationContext,
    organizationId: Id<"organizations">,
    hash: string,
    source: DeployAlertSource,
): Promise<number> =>
    fireDeployRules(await enabledEventRules(context, organizationId, "deploy"), source, { hash, now: context.now, organizationId }, async (row) =>
        context.db.insert("alerts", row),
    );

/** The name of the `spend` rule an organization gets when it never made one. */
const DEFAULT_SPEND_RULE_NAME = "Spend warnings (default)";

/**
 * The organization's enabled `spend` rules — and, for an organization with no
 * `spend` rule at all, the default one, created on the spot: email its owners
 * and admins. Without it the soft-cap warning — and the suspension notice —
 * went to nobody, and an organization that never opened the Alerts tab learned
 * it was over its cap from a 503. A rule that exists but is disabled is an
 * explicit choice and is left alone.
 */
const spendRulesFor = async (context: MutationContext, organizationId: Id<"organizations">): Promise<EventRule[]> => {
    const page = await allEventRules(context, organizationId, "spend");

    if (page.length > 0) {
        return page
            .filter((rule) => rule.enabled)
            .map((rule) => {
                return { channel: rule.channel, destination: rule.destination, name: rule.name, ruleId: rule._id };
            });
    }

    const ruleId = await context.db.insert("alertRules", {
        channel: "email",
        createdAt: context.now,
        destination: ORG_ADMINS_DESTINATION,
        enabled: true,
        name: DEFAULT_SPEND_RULE_NAME,
        organizationId,
        target: "spend",
        threshold: 0,
        updatedAt: context.now,
    });

    await context.db.insert("auditLog", {
        action: "alert_rule.default_created",
        actorUserId: "system:spend-cap",
        createdAt: context.now,
        organizationId,
        target: DEFAULT_SPEND_RULE_NAME,
    });

    return [{ channel: "email", destination: ORG_ADMINS_DESTINATION, name: DEFAULT_SPEND_RULE_NAME, ruleId }];
};

/**
 * Fire the org's `spend` rules for a soft-cap warning or a hard-cap suspension
 * (plan 365 W2), in the enforcement sweep's own transaction — the latch it
 * stamps and the alert rows it raises are one outcome. Delivered by the drain
 * sweep, like `deploy`. `hash` names the period and level, so a re-fire for the
 * same period is identifiable in the alert list.
 */
export const fireSpendAlerts = async (
    context: MutationContext,
    organizationId: Id<"organizations">,
    periodStart: number,
    source: SpendAlertSource,
): Promise<number> =>
    fireSpendRules(
        await spendRulesFor(context, organizationId),
        source,
        { hash: `spend:${source.level}:${String(periodStart)}`, now: context.now, organizationId },
        async (row) => context.db.insert("alerts", row),
    );

/**
 * What a new usage rule on `meter` should alert at (any member): last full
 * month's usage of the organization and a threshold well above it
 * (`suggestUsageThreshold` in `src/telemetry/usage-alerts.ts`), or the meter's
 * floor when there is no history yet.
 *
 * Organization-wide on purpose: ledger compaction folds a closed month's rows
 * per organization and meter, not per deployment, so a project's share of last
 * month is not known after it.
 */
export const suggestUsageThreshold = query
    .input({ meter: usageAlertMeter, organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { meter, organizationId } }): Promise<UsageThresholdSuggestion> => {
        await assertMember(context, organizationId);

        const periodStart = previousPeriodStart(context.now);
        const rows = await collectAll<{ deploymentId?: null | string; quantity: number }>((cursor) =>
            context.db.platformUsage.findMany({ cursor, where: { kind: meter, organizationId, periodStart } }),
        );

        return usageThresholdSuggestion(meter, rows.length === 0 ? null : usageTotal(rows, undefined, () => undefined), periodStart);
    });

/** One usage rule's month-to-date usage, for the rule list. */
interface UsageRuleProgress {
    /** `false` when the month's ledger read stopped at the page cap: `monthToDate` is then a lower bound. */
    complete: boolean;
    monthToDate: number;
    ruleId: Id<"alertRules">;
}

/**
 * Each usage rule's month-to-date usage, as its sweep counts it (any member):
 * every ledger row of the meter this UTC month, billable or display-only,
 * narrowed to the rule's project when it names one. A read that stopped at the
 * page cap says so (`complete: false`) rather than passing for the whole month.
 */
export const usageProgress = query
    .input({ organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { organizationId } }): Promise<UsageRuleProgress[]> => {
        await assertMember(context, organizationId);

        const { page } = await context.db.alertRules.findMany({ where: { organizationId, target: "usage_threshold" } });
        const usageRules = page.flatMap((rule) => (isUsageAlertMeter(rule.meter) ? [{ ...rule, meter: rule.meter }] : []));

        if (usageRules.length === 0) {
            return [];
        }

        const periodStart = periodStartOf(context.now);
        const meters = [...new Set(usageRules.map((rule) => rule.meter))];
        const ledger = await Promise.all(
            meters.map(async (kind) => {
                let complete = true;
                const rows = await collectAll<{ deploymentId?: null | string; quantity: number }>(
                    (cursor) => context.db.platformUsage.findMany({ cursor, where: { kind, organizationId, periodStart } }),
                    {
                        onTruncated: () => {
                            complete = false;
                        },
                    },
                );

                return { complete, rows };
            }),
        );
        const deployments = usageRules.some((rule) => rule.projectId != null)
            ? await collectAll<{ _id: string; projectId: string }>((cursor) => context.db.deployments.findMany({ cursor, where: { organizationId } }))
            : [];
        const projectOf = new Map(deployments.map((row) => [row._id, row.projectId]));

        return usageRules.map((rule) => {
            const read = ledger[meters.indexOf(rule.meter)] ?? { complete: true, rows: [] };

            return {
                complete: read.complete,
                monthToDate: usageTotal(read.rows, rule.projectId, (deploymentId) => projectOf.get(deploymentId)),
                ruleId: rule._id,
            };
        });
    });
