/**
 * Alert rules over data the shard already records: error Issues, the minute
 * buckets behind function metrics, and the request log.
 *
 * Evaluation is a pure read of those tables plus writes to its own three small
 * ones (rule baselines, incident state, the delivery outbox), called with an
 * injected `now` from a periodic background tick. Nothing
 * here runs on a request or on the metric flush, so a shard with no rules (or
 * rules that never match) pays nothing per request. A firing is written to a
 * durable outbox; {@link deliverPendingAlerts} sends it through a caller-supplied
 * sender, retrying with backoff, so a notification outage never reaches a caller.
 *
 * Each shard evaluates its own data: one incident seen by N shards notifies N
 * times. Reserved `__lunora` tables, so the data browser hides them.
 */
import { LunoraError } from "@lunora/errors";
import type { SqlExec } from "@lunora/shard-engine";

import { ensureFunctionMetricsTables, FUNCTION_METRICS_BUCKET_MS, FUNCTION_METRICS_BUCKETS_TABLE } from "./function-metrics";
import type { IssueSeverity } from "./issue-state";
import { readIssueStates, upsertIssueState } from "./issue-state";
import type { ErrorIssue } from "./request-log";
import { ensureRequestLogTable, readErrorIssues, REQUEST_LOG_TABLE } from "./request-log";
import { runSql, SQL_NULL } from "./run-sql";

/** When each `issue` rule came to exist on this shard; Issues that already existed then are its silent backlog. */
const ALERT_RULES_TABLE = "__lunora_alert_rules__";

/** One row per `(rule, subject)` incident: what was last notified and whether a person has dealt with it. */
const ALERT_STATE_TABLE = "__lunora_alert_state__";

/** Durable outbox of firings awaiting (or past) delivery. */
const ALERT_DELIVERIES_TABLE = "__lunora_alert_deliveries__";

/** Default minimum calls a window needs before a rate or latency rule may fire. */
const DEFAULT_MIN_CALLS = 10;

/** Default time before a still-firing metric rule reminds again. */
const DEFAULT_COOLDOWN_MS = 3_600_000;

/** Delivery attempts before a firing is parked instead of retried. */
const ALERT_DELIVERY_MAX_ATTEMPTS = 8;

/** First retry delay; doubles per attempt up to {@link ALERT_DELIVERY_MAX_DELAY_MS}. */
const ALERT_DELIVERY_BASE_DELAY_MS = 30_000;

/** Ceiling on the retry delay. */
const ALERT_DELIVERY_MAX_DELAY_MS = 1_800_000;

/**
 * Most recent outbox rows kept; older delivered or parked ones are trimmed on each firing. A row still
 * awaiting delivery is never trimmed: its incident is already recorded as notified, so dropping it
 * would lose the notification for good. Pending rows stay bounded because a failing one parks after
 * {@link ALERT_DELIVERY_MAX_ATTEMPTS} attempts.
 */
const ALERT_DELIVERIES_RETENTION = 500;

/**
 * How long a closed incident is kept: an issue incident whose Issue left the request log this long ago, and
 * an incident of a removed rule that was closed, are forgotten, so the state table does not grow with every
 * hash ever seen or every rule ever declared.
 */
const ALERT_STATE_RETENTION_MS = 30 * 86_400_000;

/**
 * Most firings of one `issue` rule that fall due in one evaluation interval. Issues come from error messages a caller can
 * shape (an error that echoes an argument is a new Issue per distinct value), so without a bound one tick could notify for
 * every Issue in the request log. Every firing is still recorded at once, so none depends on its error rows outliving the
 * request log's retention; the ones past the bound are queued with a later due time, one {@link ALERT_ISSUE_FIRING_SPACING_MS}
 * further out per bound's worth, and go out as the outbox reaches them.
 */
const ALERT_ISSUE_FIRINGS_PER_TICK = 10;

/** How much later each further {@link ALERT_ISSUE_FIRINGS_PER_TICK} firings of a burst fall due: one evaluation interval. */
const ALERT_ISSUE_FIRING_SPACING_MS = FUNCTION_METRICS_BUCKET_MS;

/** Longest sender error text kept in the outbox; a sender may echo a response body. */
const ALERT_DELIVERY_ERROR_MAX_LENGTH = 300;

/** Rows one {@link deliverPendingAlerts} pass attempts, so a backlog drains across ticks. */
const ALERT_DELIVERY_BATCH = 20;

/**
 * The `parked` column is a state, not a flag: still sendable, retries exhausted (a person can requeue it),
 * closed unsent because its rule was removed, or closed unsent because no channel it was queued for is left
 * (a person can requeue it once one is declared). Every reader that means "waiting" asks for `PENDING`, and
 * the retention trim drops whatever is not.
 */
const DELIVERY_PENDING = 0;
const DELIVERY_PARKED = 1;
const DELIVERY_DROPPED = 2;
const DELIVERY_UNDELIVERABLE = 3;

/** What a sender answers when the firing has no recipient: nothing failed, and nothing can be sent. */
const ALERT_UNDELIVERABLE = "undeliverable";

/** Stored with an undeliverable row so a reader can tell it from a failed send. */
const UNDELIVERABLE_REASON = "no channel to send to: every channel it was queued for was removed or repointed, or the rule has none";

/** Parked rows one {@link requeueParkedAlertDeliveries} call puts back; an operator calls again for more. */
const ALERT_REQUEUE_BATCH = 100;

const LATENCY_PERCENTILE = 0.95;

/** Fields every rule carries. */
interface AlertRuleBase {
    /** Names of the channels (declared with `defineAlerts`) that carry this rule's firings. Absent means every channel. */
    channels?: string[];
    /** Longest gap between reminders while a metric breach lasts and nobody acknowledged it. Ignored by `issue` rules. */
    cooldownMs?: number;
    /** Unique name; the stable key of the rule's state. */
    name: string;
    severity: IssueSeverity;
}

/** Fires for an error Issue that is new, or that regressed after a person resolved it. Never for an ignored Issue. */
interface IssueAlertRule extends AlertRuleBase {
    kind: "issue";
}

/** Fires when errors / calls over the last `windowMs` is at least `threshold`. */
interface ErrorRateAlertRule extends AlertRuleBase {
    kind: "errorRate";
    /** Calls the window must hold before the rule may fire, so one failure in a quiet minute is not 100%. Default 10. */
    minCalls?: number;
    /** Scope to one `<file>:<function>` path; absent means every function together. */
    path?: string;
    /** Fraction in (0, 1], e.g. `0.1` for 10%. */
    threshold: number;
    /** Window length; at least one minute, the metric bucket width. */
    windowMs: number;
}

/** Fires when the 95th percentile of handler duration over the last `windowMs` is at least `thresholdMs`. */
interface LatencyAlertRule extends AlertRuleBase {
    kind: "latencyP95";
    /** Calls the window must hold before the rule may fire. Default 10. */
    minCalls?: number;
    /** Scope to one `<file>:<function>` path; absent means every function together. */
    path?: string;
    thresholdMs: number;
    /** Window length. The sample is the request log, so a busy window is bounded by its retention. */
    windowMs: number;
}

type AlertRule = ErrorRateAlertRule | IssueAlertRule | LatencyAlertRule;

/** Why a rule fired. */
type AlertFiringReason = "breach" | "new" | "regressed" | "reminder";

/**
 * Where a firing was routed when it was queued: a channel's declared name and kind, and a digest of where it points,
 * never the url or recipient itself, so the outbox row holds nothing a reader could send to.
 */
interface AlertFiringChannel {
    /** Changes when the channel is repointed, so a retry can tell it is no longer the recipient that was chosen. */
    fingerprint: string;
    kind: string;
    name: string;
}

/** One notification-worthy event, as stored in the outbox and handed to a sender. */
interface AlertFiring {
    /**
     * The channels this firing was routed to when it was queued. A sender delivers to these and no others, so a
     * channel added or repointed afterwards never receives an earlier incident. Absent when the caller supplied no route.
     */
    channels?: ReadonlyArray<AlertFiringChannel>;
    /** What the rule saw, one line. */
    detail: string;
    /** Epoch ms the rule fired. */
    firedAt: number;
    kind: AlertRule["kind"];
    reason: AlertFiringReason;
    ruleName: string;
    severity: IssueSeverity;
    /** The Issue hash, the function path, or `*` for a rule over every function. */
    subject: string;
    /** Headline for a notification. */
    title: string;
}

/**
 * State of one incident. `firing` is active, `acked` is active but silenced, `resolved` was closed by a
 * person, `cleared` was closed because the breach ended (kept so a breach that flaps does not
 * notify on every crossing), and `removed` was closed because its rule is no longer declared.
 */
type AlertStatus = "acked" | "cleared" | "firing" | "removed" | "resolved";

/** The states a person can put an incident in; `cleared` and `removed` are the evaluator's own. */
type SettableAlertStatus = Exclude<AlertStatus, "cleared" | "removed">;

/**
 * What {@link setAlertStatus} did: wrote the change (answering the incident as it now reads, and whether the Issue's triage state moved
 * with it), found no such incident, or found it changed since the caller read it.
 */
type AlertStatusWrite = { issueTouched: boolean; kind: "updated"; state: AlertState } | { kind: "missing" } | { kind: "stale" };

/** What {@link evaluateAlerts} did: the firings it queued, and whether it wrote anything a reader of the incidents sees. */
interface AlertEvaluation {
    /**
     * An incident a reader sees was written: a firing, a clear, or a forgotten incident. The silent baseline of an Issue that
     * predates its rule is not, so a tick that only recorded one leaves a live reader alone.
     */
    changed: boolean;
    firings: AlertFiring[];
}

/** The persisted state of one `(rule, subject)` incident. */
interface AlertState {
    firedCount: number;
    firstFiredAt: number;
    lastNotifiedAt: number;
    ruleName: string;
    status: AlertStatus;
    subject: string;
    updatedAt: number;
    updatedBy?: string;
}

/**
 * Where an outbox row is in its life. `pending` is still sendable (a first attempt, or a retry after backoff);
 * `parked` ran out of retries and {@link requeueParkedAlertDeliveries} puts it back; `undeliverable` was closed unsent
 * because no channel it was queued for is left, and a requeue puts it back too, re-routed to the declared channels;
 * `dropped` was closed unsent because its rule is no longer declared, and is never sent or requeued.
 */
type AlertDeliveryState = "delivered" | "dropped" | "parked" | "pending" | "undeliverable";

/** One outbox row. */
interface AlertDelivery {
    attempts: number;
    deliveredAt?: number;
    firing: AlertFiring;
    lastError?: string;
    nextAttemptAt: number;
    seq: number;
    state: AlertDeliveryState;
}

/** What Studio and the MCP read tool show: the declared rules, every notified incident and the recent firings. */
interface AlertsResult {
    deliveries: AlertDelivery[];
    rules: AlertRule[];
    states: AlertState[];
}

/** Outcome counts of one {@link deliverPendingAlerts} pass. */
interface AlertDeliveryReport {
    delivered: number;
    failed: number;
    parked: number;
    undeliverable: number;
}

/** What a sender can answer besides success: {@link ALERT_UNDELIVERABLE}, for a firing with no recipient left. A throw is a failed attempt. */
type AlertSendOutcome = typeof ALERT_UNDELIVERABLE | undefined;

/** A sender that has nothing to answer returns nothing, which is a success: `void` is what its callers write, `undefined` what they get. */
// eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- a plain `(firing) => { … }` sender returns void, not undefined
type AlertSendResult = AlertSendOutcome | void;

const ALERT_STATUSES: ReadonlyArray<AlertStatus> = ["acked", "cleared", "firing", "removed", "resolved"];

/** The states a person may put an incident in; `cleared` (a breach that ended) and `removed` (a rule that is gone) are the evaluator's own. */
const SETTABLE_ALERT_STATUSES: ReadonlyArray<SettableAlertStatus> = ALERT_STATUSES.filter(
    (status): status is SettableAlertStatus => status !== "cleared" && status !== "removed",
);

/** Finite and above zero; `NaN` and `Infinity` are refused too, which a `<= 0` check would let through. */
const isPositive = (value: number): boolean => Number.isFinite(value) && value > 0;

/** What is wrong with one rule's numbers, or `undefined` when they are usable. */
const ruleProblem = (rule: AlertRule): string | undefined => {
    if (rule.cooldownMs !== undefined && !isPositive(rule.cooldownMs)) {
        return "`cooldownMs` must be positive";
    }

    if (rule.kind === "issue") {
        return undefined;
    }

    if (!Number.isFinite(rule.windowMs) || rule.windowMs < FUNCTION_METRICS_BUCKET_MS) {
        return `\`windowMs\` must be at least ${String(FUNCTION_METRICS_BUCKET_MS)}`;
    }

    if (rule.minCalls !== undefined && (!Number.isFinite(rule.minCalls) || rule.minCalls < 1)) {
        return "`minCalls` must be at least 1";
    }

    if (rule.kind === "errorRate") {
        return isPositive(rule.threshold) && rule.threshold <= 1 ? undefined : "`threshold` must be in (0, 1]";
    }

    return isPositive(rule.thresholdMs) ? undefined : "`thresholdMs` must be positive";
};

/**
 * Check a rule list: unique names, positive windows and thresholds. Throws on the
 * first problem so a bad definition fails when the app loads, not when it should
 * have alerted.
 */
const validateAlertRules = (rules: ReadonlyArray<AlertRule>): void => {
    const seen = new Set<string>();

    for (const rule of rules) {
        if (rule.name.length === 0) {
            throw new LunoraError("VALIDATION_ERROR", "alert rule: `name` must not be empty");
        }

        if (seen.has(rule.name)) {
            throw new LunoraError("VALIDATION_ERROR", `alert rule "${rule.name}": the name is used twice`);
        }

        seen.add(rule.name);

        const problem = ruleProblem(rule);

        if (problem !== undefined) {
            throw new LunoraError("VALIDATION_ERROR", `alert rule "${rule.name}": ${problem}`);
        }
    }
};

/** Create the alert tables. Idempotent. */
const ensureAlertTables = (sql: SqlExec): void => {
    runSql(sql, `CREATE TABLE IF NOT EXISTS "${ALERT_RULES_TABLE}" (rule_name TEXT PRIMARY KEY, baselined_at REAL NOT NULL)`);
    runSql(
        sql,
        `CREATE TABLE IF NOT EXISTS "${ALERT_STATE_TABLE}" (
            rule_name TEXT NOT NULL,
            subject TEXT NOT NULL,
            status TEXT NOT NULL,
            first_fired_at REAL NOT NULL,
            last_notified_at REAL NOT NULL,
            fired_count INTEGER NOT NULL,
            updated_at REAL NOT NULL,
            updated_by TEXT,
            PRIMARY KEY (rule_name, subject)
        )`,
    );
    runSql(
        sql,
        `CREATE TABLE IF NOT EXISTS "${ALERT_DELIVERIES_TABLE}" (
            seq INTEGER PRIMARY KEY AUTOINCREMENT,
            payload TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            next_attempt_at REAL NOT NULL,
            delivered_at REAL,
            last_error TEXT,
            parked INTEGER NOT NULL DEFAULT 0
        )`,
    );
};

interface AlertStateRow {
    fired_count: number;
    first_fired_at: number;
    last_notified_at: number;
    rule_name: string;
    status: string;
    subject: string;
    updated_at: number;
    updated_by: null | string;
}

const hydrateState = (row: AlertStateRow): AlertState => {
    return {
        firedCount: row.fired_count,
        firstFiredAt: row.first_fired_at,
        lastNotifiedAt: row.last_notified_at,
        ruleName: row.rule_name,
        status: row.status as AlertStatus,
        subject: row.subject,
        updatedAt: row.updated_at,
        ...(row.updated_by === null ? {} : { updatedBy: row.updated_by }),
    };
};

const STATE_COLUMNS = "rule_name, subject, status, first_fired_at, last_notified_at, fired_count, updated_at, updated_by";

const readState = (sql: SqlExec, ruleName: string, subject: string): AlertState | undefined => {
    const [row] = runSql<AlertStateRow>(
        sql,
        `SELECT ${STATE_COLUMNS} FROM "${ALERT_STATE_TABLE}" WHERE rule_name = ? AND subject = ?`,
        ruleName,
        subject,
    ).toArray();

    return row === undefined ? undefined : hydrateState(row);
};

/** The incident rows of one rule for the given subjects, keyed by subject, in one read. The list travels as one JSON parameter: a Durable Object binds at most 100 per statement. */
const readRuleStates = (sql: SqlExec, ruleName: string, subjects: ReadonlyArray<string>): Map<string, AlertState> =>
    new Map(
        runSql<AlertStateRow>(
            sql,
            `SELECT ${STATE_COLUMNS} FROM "${ALERT_STATE_TABLE}" WHERE rule_name = ? AND subject IN (SELECT value FROM json_each(?))`,
            ruleName,
            JSON.stringify(subjects),
        )
            .toArray()
            .map((row) => [row.subject, hydrateState(row)]),
    );

/**
 * Record that `firing` was notified: open or refresh its incident row and queue the delivery. Anything
 * but a reminder starts a new incident, so its first-fired time starts over; `fired_count` stays a
 * running total of notifications.
 */
const recordFiring = (sql: SqlExec, firing: AlertFiring, dueAt: number = firing.firedAt): void => {
    // The outbox row first: two statements are not one transaction on every host, and a fault between them must cost a
    // duplicate (the incident is not yet recorded, so the next evaluation fires it again), never the notification.
    runSql(sql, `INSERT INTO "${ALERT_DELIVERIES_TABLE}" (payload, next_attempt_at) VALUES (?, ?)`, JSON.stringify(firing), dueAt);

    runSql(
        sql,
        `INSERT INTO "${ALERT_STATE_TABLE}" (${STATE_COLUMNS}) VALUES (?, ?, 'firing', ?, ?, 1, ?, ?)
         ON CONFLICT(rule_name, subject) DO UPDATE SET
            status = 'firing', first_fired_at = CASE WHEN ? THEN excluded.first_fired_at ELSE first_fired_at END,
            last_notified_at = excluded.last_notified_at, fired_count = fired_count + 1, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
        firing.ruleName,
        firing.subject,
        firing.firedAt,
        firing.firedAt,
        firing.firedAt,
        SQL_NULL,
        firing.reason === "reminder" ? 0 : 1,
    );

    runSql(
        sql,
        `DELETE FROM "${ALERT_DELIVERIES_TABLE}" WHERE seq <= (SELECT MAX(seq) - ? FROM "${ALERT_DELIVERIES_TABLE}") AND (delivered_at IS NOT NULL OR parked != ${String(DELIVERY_PENDING)})`,
        ALERT_DELIVERIES_RETENTION,
    );
};

/**
 * Record an Issue that predates its rule without notifying. The row is `acked` with `fired_count = 0`:
 * it makes the Issue "already announced" for the evaluator, and `readAlertStates` hides it because
 * nothing was ever notified.
 */
const recordBaselineIssue = (sql: SqlExec, ruleName: string, hash: string, now: number): void => {
    runSql(
        sql,
        `INSERT OR IGNORE INTO "${ALERT_STATE_TABLE}" (${STATE_COLUMNS}) VALUES (?, ?, 'acked', ?, ?, 0, ?, 'baseline')`,
        ruleName,
        hash,
        now,
        now,
        now,
    );
};

/**
 * Whether an open Issue is news. No incident row means a new Issue (or a resolved one that errored
 * since). With a row, only a resolve made after the last notification, followed by an error, is a
 * regression; the same Issue erroring again is the incident already announced. `resolvedAt` is the
 * stored resolve time, which an assign or a severity edit does not move: the Issue's `updated_at` does
 * not answer this, because an assign after the error would date the resolve past it and hide it.
 */
const issueFiringReason = (existing: AlertState | undefined, resolvedAt: number | undefined, lastSeen: number): AlertFiringReason | undefined => {
    const resolvedBefore = resolvedAt !== undefined && lastSeen > resolvedAt;

    if (existing === undefined) {
        return resolvedBefore ? "regressed" : "new";
    }

    return resolvedBefore && resolvedAt > existing.lastNotifiedAt ? "regressed" : undefined;
};

/**
 * Whether an Issue with no incident row was already there when the rule came to exist. One a person resolved is
 * backlog only while its latest error also predates the rule; an error after it is a regression.
 */
const isBacklog = (issue: ErrorIssue, resolvedAt: number | undefined, baselinedAt: number): boolean =>
    (resolvedAt !== undefined && issue.lastSeen > resolvedAt ? issue.lastSeen : issue.firstSeen) < baselinedAt;

/**
 * Record when each `issue` rule first existed on this shard, so the Issues that were already there are
 * the backlog and everything newer is news. A shard calls this once when it starts (before it serves
 * a request): without it the baseline would be taken at the first evaluation, by which time a fresh
 * shard's very first error is already logged and would be swallowed as backlog. Idempotent, and writes
 * nothing for a rule already recorded.
 */
const registerAlertRules = (sql: SqlExec, rules: ReadonlyArray<AlertRule>, now: number): void => {
    if (rules.length === 0) {
        return;
    }

    ensureAlertTables(sql);

    for (const rule of rules) {
        if (rule.kind === "issue") {
            runSql(sql, `INSERT OR IGNORE INTO "${ALERT_RULES_TABLE}" (rule_name, baselined_at) VALUES (?, ?)`, rule.name, now);
        }
    }
};

/**
 * Drop incident rows of Issues that left the request log long ago. The visible hashes travel as one JSON parameter (a Durable
 * Object binds at most 100 per statement), and a read finds the rows first so a steady-state tick writes nothing.
 * @returns whether a notified incident was dropped; a silent baseline row is not one a reader sees
 */
const forgetStaleIssueStates = (sql: SqlExec, ruleName: string, visible: ReadonlyArray<string>, now: number): boolean => {
    const stale = runSql<{ fired_count: number; subject: string }>(
        sql,
        `SELECT subject, fired_count FROM "${ALERT_STATE_TABLE}" WHERE rule_name = ? AND updated_at < ? AND subject NOT IN (SELECT value FROM json_each(?))`,
        ruleName,
        now - ALERT_STATE_RETENTION_MS,
        JSON.stringify(visible),
    ).toArray();

    for (const { subject } of stale) {
        runSql(sql, `DELETE FROM "${ALERT_STATE_TABLE}" WHERE rule_name = ? AND subject = ?`, ruleName, subject);
    }

    return stale.some((row) => row.fired_count > 0);
};

/** The firing for one new or regressed Issue. */
const issueFiring = (
    rule: IssueAlertRule,
    issue: ErrorIssue,
    reason: AlertFiringReason,
    now: number,
    channels: ReadonlyArray<AlertFiringChannel> | undefined,
): AlertFiring => {
    return {
        ...(channels === undefined ? {} : { channels }),
        detail: `${issue.culprit}: ${issue.sampleMessage}`,
        firedAt: now,
        kind: "issue",
        reason,
        ruleName: rule.name,
        severity: rule.severity,
        subject: issue.hash,
        title: reason === "regressed" ? `Regressed: ${issue.title}` : `New error: ${issue.title}`,
    };
};

/** What every `issue` rule of one tick reads from the request log and the triage table: the same for all of them. */
interface IssueSnapshot {
    hashes: string[];
    issues: ErrorIssue[];
    persisted: ReturnType<typeof readIssueStates>;
}

const readIssueSnapshot = (sql: SqlExec): IssueSnapshot => {
    // `readErrorIssues` folds the triage state in and reopens a resolved Issue that has errored since,
    // so an `ignored` Issue is the only one filtered out here.
    const issues = readErrorIssues(sql).filter((issue) => issue.status === "open");
    const hashes = issues.map((issue) => issue.hash);

    return { hashes, issues, persisted: readIssueStates(sql, hashes) };
};

const evaluateIssueRule = (
    sql: SqlExec,
    rule: IssueAlertRule,
    now: number,
    channels: ReadonlyArray<AlertFiringChannel> | undefined,
    snapshot: () => IssueSnapshot,
): AlertEvaluation => {
    const evaluation: AlertEvaluation = { changed: false, firings: [] };
    const [registered] = runSql<{ baselined_at: number }>(sql, `SELECT baselined_at FROM "${ALERT_RULES_TABLE}" WHERE rule_name = ?`, rule.name).toArray();
    const baselinedAt = registered?.baselined_at ?? now;

    // A rule nobody registered at shard start is first seen now: what is already logged is its backlog.
    if (registered === undefined) {
        runSql(sql, `INSERT INTO "${ALERT_RULES_TABLE}" (rule_name, baselined_at) VALUES (?, ?)`, rule.name, now);
    }

    const { hashes, issues, persisted } = snapshot();
    const states = readRuleStates(sql, rule.name, hashes);
    let queued = 0;

    for (const issue of issues) {
        const existing = states.get(issue.hash);
        const resolvedAt = persisted.get(issue.hash)?.resolvedAt;

        if (existing === undefined && isBacklog(issue, resolvedAt, baselinedAt)) {
            recordBaselineIssue(sql, rule.name, issue.hash, now);

            continue;
        }

        const reason = issueFiringReason(existing, resolvedAt, issue.lastSeen);

        if (reason !== undefined) {
            const firing = issueFiring(rule, issue, reason, now, channels);
            const dueAt = now + Math.floor(queued / ALERT_ISSUE_FIRINGS_PER_TICK) * ALERT_ISSUE_FIRING_SPACING_MS;

            recordFiring(sql, firing, dueAt);
            evaluation.firings.push(firing);
            evaluation.changed = true;
            queued += 1;
        }
    }

    if (forgetStaleIssueStates(sql, rule.name, hashes, now)) {
        evaluation.changed = true;
    }

    return evaluation;
};

interface MetricObservation {
    breached: boolean;
    detail: string;
}

const scopeName = (path: string | undefined): string => path ?? "all functions";

const windowLabel = (windowMs: number): string => `${String(Math.round(windowMs / 60_000))}m`;

const observeErrorRate = (sql: SqlExec, rule: ErrorRateAlertRule, now: number): MetricObservation => {
    ensureFunctionMetricsTables(sql);

    // Whole buckets only: the one holding `now - windowMs` is included, so the window is never shorter than asked.
    const from = Math.floor((now - rule.windowMs) / FUNCTION_METRICS_BUCKET_MS) * FUNCTION_METRICS_BUCKET_MS;
    const scoped = rule.path !== undefined;
    const row = runSql<{ calls: null | number; errors: null | number }>(
        sql,
        `SELECT SUM(calls) AS calls, SUM(errors) AS errors FROM "${FUNCTION_METRICS_BUCKETS_TABLE}" WHERE bucket_ms >= ?${scoped ? " AND path = ?" : ""}`,
        ...(scoped ? [from, rule.path] : [from]),
    ).one();
    const calls = row.calls ?? 0;
    const rate = calls === 0 ? 0 : (row.errors ?? 0) / calls;

    return {
        breached: calls >= (rule.minCalls ?? DEFAULT_MIN_CALLS) && rate >= rule.threshold,
        detail: `${(rate * 100).toFixed(1)}% of ${String(calls)} calls to ${scopeName(rule.path)} failed in the last ${windowLabel(rule.windowMs)} (threshold ${(rule.threshold * 100).toFixed(1)}%)`,
    };
};

const observeLatency = (sql: SqlExec, rule: LatencyAlertRule, now: number): MetricObservation => {
    ensureRequestLogTable(sql);

    const scoped = rule.path !== undefined;
    const where = `ts >= ?${scoped ? " AND function_path = ?" : ""}`;
    const parameters = scoped ? [now - rule.windowMs, rule.path] : [now - rule.windowMs];
    const { n: calls } = runSql<{ n: number }>(sql, `SELECT COUNT(*) AS n FROM "${REQUEST_LOG_TABLE}" WHERE ${where}`, ...parameters).one();
    const label = `p95 of ${scopeName(rule.path)} over the last ${windowLabel(rule.windowMs)}`;

    if (calls < (rule.minCalls ?? DEFAULT_MIN_CALLS)) {
        return { breached: false, detail: `${label}: only ${String(calls)} calls` };
    }

    // Nearest-rank percentile, picked in SQL so the rows never leave storage.
    const { duration_ms: p95 } = runSql<{ duration_ms: number }>(
        sql,
        `SELECT duration_ms FROM "${REQUEST_LOG_TABLE}" WHERE ${where} ORDER BY duration_ms ASC LIMIT 1 OFFSET ?`,
        ...parameters,
        Math.ceil(LATENCY_PERCENTILE * calls) - 1,
    ).one();

    return { breached: p95 >= rule.thresholdMs, detail: `${label} is ${p95.toFixed(0)} ms (threshold ${String(rule.thresholdMs)} ms, ${String(calls)} calls)` };
};

/**
 * The breach ended. An incident nobody resolved is kept as `cleared`, with its last notification time,
 * so a rate hovering at the threshold cannot notify on every crossing; one a person resolved starts
 * over, so the next breach is news at once.
 */
const closeIncident = (sql: SqlExec, ruleName: string, subject: string, existing: AlertState | undefined, now: number): boolean => {
    if (existing === undefined || existing.status === "cleared") {
        return false;
    }

    if (existing.status === "resolved") {
        runSql(sql, `DELETE FROM "${ALERT_STATE_TABLE}" WHERE rule_name = ? AND subject = ?`, ruleName, subject);
    } else {
        runSql(sql, `UPDATE "${ALERT_STATE_TABLE}" SET status = 'cleared', updated_at = ? WHERE rule_name = ? AND subject = ?`, now, ruleName, subject);
    }

    return true;
};

/** Whether a breach is news: it starts an incident, repeats one after its cooldown, or re-opens a cleared one past the cooldown. */
const metricFiringReason = (existing: AlertState | undefined, now: number, cooldownMs: number): AlertFiringReason | undefined => {
    if (existing === undefined) {
        return "breach";
    }

    const quiet = now - existing.lastNotifiedAt < cooldownMs;

    if (existing.status === "cleared") {
        return quiet ? undefined : "breach";
    }

    return existing.status === "firing" && !quiet ? "reminder" : undefined;
};

const evaluateMetricRule = (
    sql: SqlExec,
    rule: ErrorRateAlertRule | LatencyAlertRule,
    now: number,
    channels: ReadonlyArray<AlertFiringChannel> | undefined,
): AlertEvaluation => {
    const observation = rule.kind === "errorRate" ? observeErrorRate(sql, rule, now) : observeLatency(sql, rule, now);
    const subject = rule.path ?? "*";
    const existing = readState(sql, rule.name, subject);

    if (!observation.breached) {
        return { changed: closeIncident(sql, rule.name, subject, existing, now), firings: [] };
    }

    const reason = metricFiringReason(existing, now, rule.cooldownMs ?? DEFAULT_COOLDOWN_MS);

    if (reason === undefined) {
        return { changed: false, firings: [] };
    }

    const firing: AlertFiring = {
        ...(channels === undefined ? {} : { channels }),
        detail: observation.detail,
        firedAt: now,
        kind: rule.kind,
        reason,
        ruleName: rule.name,
        severity: rule.severity,
        subject,
        title: `${rule.kind === "errorRate" ? "Error rate" : "Latency"} alert: ${rule.name}`,
    };

    recordFiring(sql, firing);

    return { changed: true, firings: [firing] };
};

/**
 * Evaluate every rule at `now`, queueing each firing in the outbox and returning
 * them with whether anything a reader of the incidents sees was written (a clear, say,
 * fires nothing and still changes what the Alerts view shows). Meant for a periodic background tick, after buffered metrics were
 * flushed so the error-rate denominator is current. With no rules it runs no SQL.
 *
 * An `issue` rule fires once per new Issue and once per regression; a metric rule
 * fires when a breach starts and again only after its cooldown while the breach
 * lasts and is neither acknowledged nor resolved. An `issue` rule records the Issues
 * that predate it (see {@link registerAlertRules}) without notifying.
 *
 * `route` names, per rule, the channels its firings go to; each firing is stored with that answer so a
 * retry delivers to the channels it was queued for, whatever the declaration says by then.
 */
const evaluateAlerts = (
    sql: SqlExec,
    rules: ReadonlyArray<AlertRule>,
    now: number,
    route?: (rule: AlertRule) => ReadonlyArray<AlertFiringChannel>,
): AlertEvaluation => {
    const evaluation: AlertEvaluation = { changed: false, firings: [] };

    if (rules.length === 0) {
        return evaluation;
    }

    ensureAlertTables(sql);

    // One read for every issue rule of the tick: a rule's writes touch only the alert tables, never the log or the triage rows it reads.
    let snapshot: IssueSnapshot | undefined;
    const issueSnapshot = (): IssueSnapshot => {
        snapshot ??= readIssueSnapshot(sql);

        return snapshot;
    };

    for (const rule of rules) {
        const channels = route?.(rule);
        const ruleEvaluation =
            rule.kind === "issue" ? evaluateIssueRule(sql, rule, now, channels, issueSnapshot) : evaluateMetricRule(sql, rule, now, channels);

        evaluation.firings.push(...ruleEvaluation.firings);
        evaluation.changed ||= ruleEvaluation.changed;
    }

    return evaluation;
};

/**
 * Acknowledge, resolve or reopen one incident. Resolving or reopening an `issue`
 * rule's incident also moves the Issue's triage state, so the Issues panel and
 * the alert agree and a later error regresses it.
 *
 * `revision` is the incident's `updatedAt` as the caller read it. The (rule, subject) key outlives
 * the incident it names: a firing, a clear, a reminder or another operator's decision all move
 * `updatedAt`, so a `revision` that no longer matches means the decision was taken on a state that
 * is gone. It answers `stale` and writes nothing. `missing` is a rule with no incident for
 * `subject`; it also writes nothing. An `updated` answer carries the incident as it now reads and
 * whether the Issue's triage state moved with it, so a caller marks the right tables changed
 * without knowing which statuses touch which.
 */
const setAlertStatus = (
    sql: SqlExec,
    rule: AlertRule,
    subject: string,
    revision: number,
    status: SettableAlertStatus,
    now: number,
    updatedBy?: string,
): AlertStatusWrite => {
    ensureAlertTables(sql);

    // An incident the rule never notified is unknown: no state row means no write, not a phantom triage row for a mistyped
    // subject, and a baseline row (`fired_count = 0`) is the evaluator's bookkeeping, not an incident.
    const existing = readState(sql, rule.name, subject);

    if (existing === undefined || existing.firedCount === 0 || existing.status === "removed") {
        return { kind: "missing" };
    }

    if (existing.updatedAt !== revision) {
        return { kind: "stale" };
    }

    runSql(
        sql,
        `UPDATE "${ALERT_STATE_TABLE}" SET status = ?, updated_at = ?, updated_by = ? WHERE rule_name = ? AND subject = ?`,
        status,
        now,
        updatedBy ?? SQL_NULL,
        rule.name,
        subject,
    );

    // Only a resolve or a reopen moves the Issue's triage state; an acknowledge leaves it alone.
    const issueTouched = rule.kind === "issue" && status !== "acked";

    if (issueTouched) {
        // A reopen is a decision that the Issue is still a problem, so an error after it is not a regression of the resolve.
        upsertIssueState(sql, subject, status === "resolved" ? { status: "resolved" } : { forgetResolve: true, status: "open" }, now, updatedBy);
    }

    // The row as the UPDATE left it, field by field: an omitted `updatedBy` is written as NULL, so the previous one must not carry over.
    const state: AlertState = {
        firedCount: existing.firedCount,
        firstFiredAt: existing.firstFiredAt,
        lastNotifiedAt: existing.lastNotifiedAt,
        ruleName: existing.ruleName,
        status,
        subject: existing.subject,
        updatedAt: now,
        ...(updatedBy === undefined ? {} : { updatedBy }),
    };

    return { issueTouched, kind: "updated", state };
};

/** Most incidents one {@link readAlertStates} returns: the table grows with every Issue a rule notified, so a read is bounded like the delivery list. */
const ALERT_STATES_READ_LIMIT = 500;

/** The most recently changed incidents the rules have notified, whatever their status; the issues recorded silently at a baseline are left out. */
const readAlertStates = (sql: SqlExec): AlertState[] => {
    ensureAlertTables(sql);

    return runSql<AlertStateRow>(
        sql,
        `SELECT ${STATE_COLUMNS} FROM "${ALERT_STATE_TABLE}" WHERE fired_count > 0 ORDER BY updated_at DESC LIMIT ?`,
        ALERT_STATES_READ_LIMIT,
    )
        .toArray()
        .map((row) => hydrateState(row));
};

interface AlertDeliveryRow {
    attempts: number;
    delivered_at: null | number;
    last_error: null | string;
    next_attempt_at: number;
    parked: number;
    payload: string;
    seq: number;
}

/** The column holds the unsent states; a delivered row keeps the `PENDING` it was sent from, so its stamp is what says so. */
const deliveryStateOf = (row: AlertDeliveryRow): AlertDeliveryState => {
    if (row.delivered_at !== null) {
        return "delivered";
    }

    switch (row.parked) {
        case DELIVERY_DROPPED: {
            return "dropped";
        }

        case DELIVERY_PARKED: {
            return "parked";
        }

        case DELIVERY_UNDELIVERABLE: {
            return "undeliverable";
        }

        default: {
            return "pending";
        }
    }
};

const hydrateDelivery = (row: AlertDeliveryRow): AlertDelivery => {
    return {
        attempts: row.attempts,
        ...(row.delivered_at === null ? {} : { deliveredAt: row.delivered_at }),
        firing: JSON.parse(row.payload) as AlertFiring,
        ...(row.last_error === null ? {} : { lastError: row.last_error }),
        nextAttemptAt: row.next_attempt_at,
        seq: row.seq,
        state: deliveryStateOf(row),
    };
};

const DELIVERY_COLUMNS = "seq, payload, attempts, next_attempt_at, delivered_at, last_error, parked";

/** The most recent firings, newest first, with their delivery state. */
const readAlertDeliveries = (sql: SqlExec, limit = 50): AlertDelivery[] => {
    ensureAlertTables(sql);

    return runSql<AlertDeliveryRow>(
        sql,
        `SELECT ${DELIVERY_COLUMNS} FROM "${ALERT_DELIVERIES_TABLE}" ORDER BY seq DESC LIMIT ?`,
        Math.max(1, Math.min(limit, 500)),
    )
        .toArray()
        .map((row) => hydrateDelivery(row));
};

/** The row went out: stamp it delivered and clear whatever a failed attempt left. */
const markDelivered = (sql: SqlExec, seq: number, now: number): void => {
    runSql(sql, `UPDATE "${ALERT_DELIVERIES_TABLE}" SET delivered_at = ?, attempts = attempts + 1, last_error = ? WHERE seq = ?`, now, SQL_NULL, seq);
};

/** The row had no recipient: close it without a delivery stamp or an attempt, for a person to requeue. */
const closeUndeliverable = (sql: SqlExec, seq: number, now: number): void => {
    // `next_attempt_at` is no schedule for a closed row; it records when the row was last tried, which is what orders a requeue.
    runSql(
        sql,
        `UPDATE "${ALERT_DELIVERIES_TABLE}" SET parked = ${String(DELIVERY_UNDELIVERABLE)}, next_attempt_at = ?, last_error = ? WHERE seq = ?`,
        now,
        UNDELIVERABLE_REASON,
        seq,
    );
};

/** Count a failed attempt: back off, or park the row once it has used its attempts. Returns whether it parked. */
const recordFailedAttempt = (sql: SqlExec, row: AlertDeliveryRow, error: unknown, now: number): boolean => {
    const attempts = row.attempts + 1;
    const exhausted = attempts >= ALERT_DELIVERY_MAX_ATTEMPTS;
    const delay = Math.min(ALERT_DELIVERY_MAX_DELAY_MS, ALERT_DELIVERY_BASE_DELAY_MS * 2 ** (attempts - 1));

    runSql(
        sql,
        `UPDATE "${ALERT_DELIVERIES_TABLE}" SET attempts = ?, next_attempt_at = ?, last_error = ?, parked = ? WHERE seq = ?`,
        attempts,
        now + delay,
        (error instanceof Error ? error.message : String(error)).slice(0, ALERT_DELIVERY_ERROR_MAX_LENGTH),
        exhausted ? DELIVERY_PARKED : DELIVERY_PENDING,
        row.seq,
    );

    return exhausted;
};

/**
 * Send the outbox rows that are due through `send`. A rejected or throwing `send`
 * is contained: the row is retried after an exponential backoff (30 s, doubling,
 * capped at 30 min) and parked after 8 attempts. Never throws for a sender failure,
 * so it is safe on a tick that must not fail anything else.
 *
 * A `send` that answers {@link ALERT_UNDELIVERABLE} had no recipient for the firing: the row is closed as
 * `undeliverable` (not delivered, no attempt spent) and stays visible until a person requeues it.
 *
 * `hasTime` is asked before each row: once it answers `false` no further row is started, and the rest stay
 * untouched (no attempt counted, still due) for the next pass. `now` is only the instant the pass began, for
 * scheduling, so the caller's budget needs its own clock. Defaults to unlimited.
 */
const deliverPendingAlerts = async (
    sql: SqlExec,
    send: (firing: AlertFiring) => AlertSendResult | Promise<AlertSendResult>,
    now: number,
    hasTime: () => boolean = (): boolean => true,
): Promise<AlertDeliveryReport> => {
    ensureAlertTables(sql);

    const due = runSql<AlertDeliveryRow>(
        sql,
        `SELECT ${DELIVERY_COLUMNS} FROM "${ALERT_DELIVERIES_TABLE}" WHERE delivered_at IS NULL AND parked = ${String(DELIVERY_PENDING)} AND next_attempt_at <= ? ORDER BY seq ASC LIMIT ?`,
        now,
        ALERT_DELIVERY_BATCH,
    ).toArray();
    const report: AlertDeliveryReport = { delivered: 0, failed: 0, parked: 0, undeliverable: 0 };

    for (const row of due) {
        if (!hasTime()) {
            break;
        }

        try {
            // eslint-disable-next-line no-await-in-loop -- in order, one at a time: a sink that is down is not hit by a burst
            const outcome = await send(JSON.parse(row.payload) as AlertFiring);

            if (outcome === ALERT_UNDELIVERABLE) {
                closeUndeliverable(sql, row.seq, now);
                report.undeliverable += 1;
            } else {
                markDelivered(sql, row.seq, now);
                report.delivered += 1;
            }
        } catch (error) {
            const exhausted = recordFailedAttempt(sql, row, error, now);

            report.failed += 1;
            report.parked += exhausted ? 1 : 0;
        }
    }

    return report;
};

/**
 * When the earliest outbox row that is waiting (not delivered, not parked) is next due, or
 * `undefined` when nothing is. A shard asks this to decide whether it still needs a wake.
 */
const nextAlertDeliveryAt = (sql: SqlExec): number | undefined => {
    ensureAlertTables(sql);

    const { next } = runSql<{ next: null | number }>(
        sql,
        `SELECT MIN(next_attempt_at) AS next FROM "${ALERT_DELIVERIES_TABLE}" WHERE delivered_at IS NULL AND parked = ${String(DELIVERY_PENDING)}`,
    ).one();

    return next ?? undefined;
};

/**
 * Whether this shard ever created the alert tables. The readers above create them, so a caller that must not (a read on a shard that
 * declares no rules, a requeue on one that never had any) goes through {@link readAlerts} or a function that asks first, never a reader.
 */
const alertTablesExist = (sql: SqlExec): boolean =>
    runSql(sql, `SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = ?`, ALERT_STATE_TABLE).toArray().length > 0;

/**
 * The declared rules, every notified incident and the recent firings: what Studio and the MCP read tool show. With no rules the tables may
 * still hold the incidents of rules that were removed, so a shard that declares none reads them; one that never had any runs a single
 * probe and answers empty, so asking never creates the alert tables.
 */
const readAlerts = (sql: SqlExec, rules: ReadonlyArray<AlertRule>, deliveriesLimit?: number): AlertsResult => {
    if (rules.length === 0 && !alertTablesExist(sql)) {
        return { deliveries: [], rules: [], states: [] };
    }

    return { deliveries: readAlertDeliveries(sql, deliveriesLimit), rules: [...rules], states: readAlertStates(sql) };
};

/**
 * Close what belongs to rules that are no longer declared, and forget what a rule that is declared again
 * left behind. A rule's incidents and firings otherwise stay open for ever: nothing evaluates them, so
 * nothing ends them. A shard calls this once as it starts, with the rules it declares (an empty list when
 * the last rule was removed), so the pass runs before the next evaluation.
 *
 * For each rule the shard has data for but does not declare, its open incidents (`firing`, `acked`) become
 * `removed` (still listed, no longer acted on). Its firings that were never delivered, waiting or parked, are
 * dropped: not sent and not requeueable, so nothing about a rule that is gone notifies anyone. Its silent baseline
 * rows and baseline time are deleted, so declaring it again baselines afresh, and incidents closed longer than the
 * retention window ago, by a person, the evaluator or this pass, are forgotten. A rule that is declared loses any `removed` incident it still has, so a rule added back is new rather
 * than silenced by its old closed row. Closing an incident twice does nothing the second time.
 *
 * Creates no table: with no rules and no alert tables it runs one read.
 * @returns how many incidents were closed
 */
const closeRemovedAlertRules = (sql: SqlExec, rules: ReadonlyArray<AlertRule>, now: number): number => {
    if (rules.length === 0 && !alertTablesExist(sql)) {
        return 0;
    }

    ensureAlertTables(sql);

    const declared = new Set(rules.map((rule) => rule.name));
    const known = new Set([
        ...runSql<{ rule_name: string }>(sql, `SELECT DISTINCT rule_name FROM "${ALERT_STATE_TABLE}"`)
            .toArray()
            .map((row) => row.rule_name),
        ...runSql<{ rule_name: string }>(sql, `SELECT rule_name FROM "${ALERT_RULES_TABLE}"`)
            .toArray()
            .map((row) => row.rule_name),
    ]);
    let closed = 0;

    for (const name of known) {
        if (declared.has(name)) {
            runSql(sql, `DELETE FROM "${ALERT_STATE_TABLE}" WHERE rule_name = ? AND status = 'removed'`, name);

            continue;
        }

        closed += runSql(
            sql,
            `UPDATE "${ALERT_STATE_TABLE}" SET status = 'removed', updated_at = ? WHERE rule_name = ? AND status IN ('firing', 'acked') AND fired_count > 0 RETURNING subject`,
            now,
            name,
        ).toArray().length;
        runSql(sql, `DELETE FROM "${ALERT_STATE_TABLE}" WHERE rule_name = ? AND (fired_count = 0 OR updated_at < ?)`, name, now - ALERT_STATE_RETENTION_MS);
        runSql(sql, `DELETE FROM "${ALERT_RULES_TABLE}" WHERE rule_name = ?`, name);
    }

    // The rule name lives only in the stored payload, so the undelivered rows are matched here, not in SQL. They are
    // few: a row leaves this set when it is delivered, and a failing one parks after a handful of attempts.
    const undelivered = runSql<{ payload: string; seq: number }>(
        sql,
        `SELECT seq, payload FROM "${ALERT_DELIVERIES_TABLE}" WHERE delivered_at IS NULL AND parked != ${String(DELIVERY_DROPPED)}`,
    ).toArray();

    for (const row of undelivered) {
        if (!declared.has((JSON.parse(row.payload) as AlertFiring).ruleName)) {
            runSql(sql, `UPDATE "${ALERT_DELIVERIES_TABLE}" SET parked = ${String(DELIVERY_DROPPED)}, last_error = 'rule removed' WHERE seq = ?`, row.seq);
        }
    }

    return closed;
};

/**
 * Put up to {@link ALERT_REQUEUE_BATCH} parked and undeliverable firings back in the queue, parked first and oldest first, with a
 * fresh attempt budget. Returns how many rows changed, counted from the rows the update itself returns. Bounded
 * because a requeued batch is delivered by the next ticks: an unbounded requeue of a long outage would queue every
 * parked row at once. Parked ones go first: an undeliverable row of a rule that routes to nothing comes straight back, and must
 * not keep the rows behind it out of the batch. Among undeliverable rows the ones tried longest ago go first (a closed row
 * carries its last try in `next_attempt_at`), so a row whose channel was restored is reached in a later batch instead of
 * waiting behind a hundred that still have no channel.
 *
 * An undeliverable firing also loses its stored route, so the sender re-resolves it against the channels declared now:
 * the channels it was queued for are gone, and "retry once a channel exists" has nothing to retry otherwise. A parked
 * one keeps its route, so a channel declared after it still never receives it.
 *
 * Creates no table: a shard that never had alert rules has nothing parked, and answers 0.
 */
const requeueParkedAlertDeliveries = (sql: SqlExec, now: number): number => {
    if (!alertTablesExist(sql)) {
        return 0;
    }

    ensureAlertTables(sql);

    return runSql(
        sql,
        `UPDATE "${ALERT_DELIVERIES_TABLE}" SET payload = CASE WHEN parked = ${String(DELIVERY_UNDELIVERABLE)} THEN json_remove(payload, '$.channels') ELSE payload END,
            parked = ${String(DELIVERY_PENDING)}, attempts = 0, next_attempt_at = ?
         WHERE seq IN (SELECT seq FROM "${ALERT_DELIVERIES_TABLE}" WHERE parked IN (${String(DELIVERY_PARKED)}, ${String(DELIVERY_UNDELIVERABLE)}) ORDER BY parked ASC, CASE WHEN parked = ${String(DELIVERY_UNDELIVERABLE)} THEN next_attempt_at ELSE 0 END ASC, seq ASC LIMIT ?) RETURNING seq`,
        now,
        ALERT_REQUEUE_BATCH,
    ).toArray().length;
};

export {
    ALERT_DELIVERIES_TABLE,
    ALERT_ISSUE_FIRINGS_PER_TICK,
    ALERT_RULES_TABLE,
    ALERT_STATE_TABLE,
    ALERT_STATUSES,
    ALERT_UNDELIVERABLE,
    alertTablesExist,
    closeRemovedAlertRules,
    deliverPendingAlerts,
    evaluateAlerts,
    nextAlertDeliveryAt,
    readAlertDeliveries,
    readAlerts,
    readAlertStates,
    registerAlertRules,
    requeueParkedAlertDeliveries,
    setAlertStatus,
    SETTABLE_ALERT_STATUSES,
    validateAlertRules,
};
export type {
    AlertDelivery,
    AlertDeliveryReport,
    AlertDeliveryState,
    AlertEvaluation,
    AlertFiring,
    AlertFiringChannel,
    AlertFiringReason,
    AlertRule,
    AlertSendOutcome,
    AlertsResult,
    AlertState,
    AlertStatus,
    AlertStatusWrite,
    ErrorRateAlertRule,
    IssueAlertRule,
    LatencyAlertRule,
    SettableAlertStatus,
};
