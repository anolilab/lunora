import type { SqlExec } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import type { AlertFiring, AlertRule, ErrorRateAlertRule, IssueAlertRule, LatencyAlertRule } from "../../src/alerts";
import {
    ALERT_DELIVERIES_TABLE,
    ALERT_ISSUE_FIRINGS_PER_TICK,
    ALERT_RULES_TABLE,
    ALERT_STATE_TABLE,
    ALERT_UNDELIVERABLE,
    alertTablesExist,
    closeRemovedAlertRules,
    deliverPendingAlerts,
    evaluateAlerts,
    nextAlertDeliveryAt,
    readAlertDeliveries,
    readAlertStates,
    registerAlertRules,
    requeueParkedAlertDeliveries,
    setAlertStatus,
    validateAlertRules,
} from "../../src/alerts";
import { recordFunctionMetric } from "../../src/function-metrics";
import { readIssueStates, upsertIssueState } from "../../src/issue-state";
import { appendRequestLogRows, buildRequestLogRow, readErrorIssues, REQUEST_LOG_TABLE } from "../../src/request-log";
import type { SqlHarness } from "../_helpers/sql-harness";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const T0 = 1_000_000 * HOUR;

const errorRate: ErrorRateAlertRule = { kind: "errorRate", minCalls: 10, name: "errors", severity: "high", threshold: 0.5, windowMs: 5 * MINUTE };
const latency: LatencyAlertRule = {
    kind: "latencyP95",
    minCalls: 10,
    name: "slow",
    path: "posts:list",
    severity: "medium",
    thresholdMs: 500,
    windowMs: 5 * MINUTE,
};
const issues: IssueAlertRule = { kind: "issue", name: "issues", severity: "critical" };

/** `calls` dispatches of `path` at `ts`, `errors` of them failed. */
const record = (sql: SqlExec, ts: number, calls: number, errors: number, path = "posts:list"): void => {
    recordFunctionMetric(sql, { calls, durationMs: 5, errored: errors > 0, errors, path, ts });
};

/** One request-log row per duration, all `ok` and at `ts`. */
const logDurations = (sql: SqlExec, ts: number, durations: number[], path = "posts:list"): void => {
    appendRequestLogRows(
        sql,
        durations.map((durationMs) => buildRequestLogRow({ durationMs, functionPath: path, outcome: "ok", ts })),
    );
};

const logError = (sql: SqlExec, ts: number, message: string, path = "posts:list"): void => {
    appendRequestLogRows(sql, [buildRequestLogRow({ durationMs: 1, errorMessage: message, functionPath: path, outcome: "error", ts })]);
};

/** The harness factory of the project running this scenario — see {@link runAlertsScenarios}. */
let createHarness: () => SqlHarness;

/** The harness `sql` wrapped so every statement it runs is recorded. */
const spy = (): SqlHarness & { statements: string[] } => {
    const harness = createHarness();
    const statements: string[] = [];

    return {
        ...harness,
        sql: {
            exec: <Row>(query: string, ...parameters: unknown[]) => {
                statements.push(query);

                return harness.sql.exec<Row>(query, ...parameters);
            },
        },
        statements,
    };
};

const countRows = (sql: SqlExec, table: string): number => sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM "${table}"`).one().n;

const stateRows = (sql: SqlExec): number => countRows(sql, ALERT_STATE_TABLE);

const fired = (firings: AlertFiring[]): string[] => firings.map((firing) => `${firing.ruleName}:${firing.reason}`);

/** The revision of an incident as a reader sees it (its `updatedAt`), which is what a write has to name; `0` for one nobody has read. */
const revisionOf = (sql: SqlExec, ruleName: string, subject: string): number =>
    readAlertStates(sql).find((state) => state.ruleName === ruleName && state.subject === subject)?.updatedAt ?? 0;

/**
 * The alert-rules suite, over whichever SQLite the caller's harness opens: `node:sqlite` from
 * `../alerts.test.ts`, a Durable Object's `state.storage.sql` from `../workerd/alerts.workerd.test.ts`.
 */
const runAlertsScenarios = (factory: () => SqlHarness): void => {
    createHarness = factory;

    describe(validateAlertRules, () => {
        it.each<[string, AlertRule[]]>([
            ["a duplicate name", [issues, { ...issues }]],
            ["an empty name", [{ ...issues, name: "" }]],
            ["a window under one bucket", [{ ...errorRate, windowMs: 1000 }]],
            ["a threshold above 1", [{ ...errorRate, threshold: 1.5 }]],
            ["a non-positive latency threshold", [{ ...latency, thresholdMs: 0 }]],
            ["a zero cooldown", [{ ...errorRate, cooldownMs: 0 }]],
        ])("rejects %s", (_label, rules) => {
            expect.assertions(1);
            expect(() => {
                validateAlertRules(rules);
            }).toThrow(/alert rule/u);
        });

        it("accepts a valid list", () => {
            expect.assertions(1);
            expect(() => {
                validateAlertRules([issues, errorRate, latency]);
            }).not.toThrow();
        });
    });

    describe("error rate rule", () => {
        it("stores the route a firing was queued with, and none when the caller names no route", () => {
            expect.assertions(2);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE, () => [{ fingerprint: "f1", kind: "chat", name: "ops" }]);
                record(sql, T0 + 2 * HOUR, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + 2 * HOUR + MINUTE);

                const [unrouted, routed] = readAlertDeliveries(sql);

                expect(routed?.firing.channels).toStrictEqual([{ fingerprint: "f1", kind: "chat", name: "ops" }]);
                expect(unrouted?.firing).not.toHaveProperty("channels");
            } finally {
                close();
            }
        });

        it("stays quiet under the minimum call floor, then fires once and respects the cooldown", () => {
            expect.assertions(6);

            const { close, sql } = createHarness();

            try {
                // 1 of 1 failed is 100%, but one call is not a window.
                record(sql, T0, 1, 1);

                expect(evaluateAlerts(sql, [errorRate], T0 + MINUTE)).toHaveLength(0);

                record(sql, T0, 19, 19);

                expect(fired(evaluateAlerts(sql, [errorRate], T0 + MINUTE))).toStrictEqual(["errors:breach"]);
                // The same incident on the next ticks inside the cooldown: no second notification.
                expect(evaluateAlerts(sql, [errorRate], T0 + 2 * MINUTE)).toHaveLength(0);

                // The breach lasts (fresh failures keep it in the window), so no new incident opens inside the cooldown...
                record(sql, T0 + HOUR - 2 * MINUTE, 20, 20);

                expect(evaluateAlerts(sql, [errorRate], T0 + HOUR - MINUTE)).toHaveLength(0);

                // ...and once the cooldown has passed the same incident reminds.
                record(sql, T0 + HOUR, 20, 20);

                expect(fired(evaluateAlerts(sql, [errorRate], T0 + HOUR + MINUTE))).toStrictEqual(["errors:reminder"]);
                expect(readAlertDeliveries(sql)).toHaveLength(2);
            } finally {
                close();
            }
        });

        it("does not remind once acknowledged, and fires again after the breach clears", () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE);

                expect(setAlertStatus(sql, errorRate, "*", revisionOf(sql, errorRate.name, "*"), "acked", T0 + 2 * MINUTE, "alice")).toBe("updated");

                record(sql, T0 + HOUR, 20, 20);

                expect(evaluateAlerts(sql, [errorRate], T0 + HOUR + MINUTE)).toHaveLength(0);

                // Healthy traffic fills the window: the acknowledged incident closes, kept as `cleared`.
                record(sql, T0 + 2 * HOUR, 100, 0);

                expect(evaluateAlerts(sql, [errorRate], T0 + 2 * HOUR + MINUTE)).toHaveLength(0);

                // A breach past the cooldown since the last notification is news again.
                record(sql, T0 + 2 * HOUR + 10 * MINUTE, 40, 40);

                expect(fired(evaluateAlerts(sql, [errorRate], T0 + 2 * HOUR + 11 * MINUTE))).toStrictEqual(["errors:breach"]);
            } finally {
                close();
            }
        });

        it("does not notify again when a breach flaps inside the cooldown", () => {
            expect.assertions(6);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);

                expect(fired(evaluateAlerts(sql, [errorRate], T0 + MINUTE))).toStrictEqual(["errors:breach"]);
                expect(readAlertStates(sql)[0]).toMatchObject({ firedCount: 1, firstFiredAt: T0 + MINUTE });
                // The window empties and the breach ends...
                expect(evaluateAlerts(sql, [errorRate], T0 + 10 * MINUTE)).toHaveLength(0);

                // ...and comes back inside the hour: the same incident, already announced.
                record(sql, T0 + 20 * MINUTE, 20, 20);

                expect(evaluateAlerts(sql, [errorRate], T0 + 21 * MINUTE)).toHaveLength(0);

                // Past the cooldown since the last notification it is news again.
                record(sql, T0 + HOUR + 5 * MINUTE, 20, 20);

                expect(fired(evaluateAlerts(sql, [errorRate], T0 + HOUR + 6 * MINUTE))).toStrictEqual(["errors:breach"]);
                // A new incident starts its own clock; the notification count keeps running.
                expect(readAlertStates(sql)[0]).toMatchObject({ firedCount: 2, firstFiredAt: T0 + HOUR + 6 * MINUTE });
            } finally {
                close();
            }
        });

        it("notifies at once when a person resolved the incident and the breach then returns", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE);

                expect(setAlertStatus(sql, errorRate, "*", revisionOf(sql, errorRate.name, "*"), "resolved", T0 + 2 * MINUTE, "alice")).toBe("updated");
                expect(evaluateAlerts(sql, [errorRate], T0 + 10 * MINUTE)).toHaveLength(0);

                record(sql, T0 + 20 * MINUTE, 20, 20);

                expect(fired(evaluateAlerts(sql, [errorRate], T0 + 21 * MINUTE))).toStrictEqual(["errors:breach"]);
            } finally {
                close();
            }
        });

        it("refuses a decision taken on an earlier revision of the incident, and leaves the newer one alone", () => {
            expect.assertions(5);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE);

                // What an operator's screen showed: the incident as it was when read.
                const seen = revisionOf(sql, errorRate.name, "*");

                // Another operator resolves it, the breach ends, and a new breach opens a new incident under the same key.
                expect(setAlertStatus(sql, errorRate, "*", seen, "resolved", T0 + 2 * MINUTE, "bob")).toBe("updated");
                expect(evaluateAlerts(sql, [errorRate], T0 + 10 * MINUTE)).toHaveLength(0);

                record(sql, T0 + 20 * MINUTE, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + 21 * MINUTE);

                // The first operator's acknowledge, decided on the old state, arrives now.
                expect(setAlertStatus(sql, errorRate, "*", seen, "acked", T0 + 22 * MINUTE, "alice")).toBe("stale");
                expect(readAlertStates(sql)[0]).toMatchObject({ status: "firing", firedCount: 1 });
                // Naming the revision that is there now is accepted.
                expect(setAlertStatus(sql, errorRate, "*", revisionOf(sql, errorRate.name, "*"), "acked", T0 + 23 * MINUTE, "alice")).toBe("updated");
            } finally {
                close();
            }
        });

        it("refuses an acknowledge decided while the incident was firing once the breach has cleared, so the next breach still notifies", () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE);

                const seen = revisionOf(sql, errorRate.name, "*");

                // The breach ends: the incident is `cleared`, though the operator's screen still says firing.
                expect(evaluateAlerts(sql, [errorRate], T0 + 10 * MINUTE)).toHaveLength(0);
                expect(setAlertStatus(sql, errorRate, "*", seen, "acked", T0 + 11 * MINUTE, "alice")).toBe("stale");

                // Applied, the acknowledge would have silenced this breach.
                record(sql, T0 + HOUR + 5 * MINUTE, 20, 20);

                expect(fired(evaluateAlerts(sql, [errorRate], T0 + HOUR + 6 * MINUTE))).toStrictEqual(["errors:breach"]);
                expect(readAlertStates(sql)[0]?.status).toBe("firing");
            } finally {
                close();
            }
        });

        it("refuses a resolve decided on an earlier Issue incident, leaving the newer incident and its Issue alone", () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                evaluateAlerts(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluateAlerts(sql, [issues], T0 + 2 * MINUTE);
                const seen = revisionOf(sql, issues.name, first!.subject);

                expect(setAlertStatus(sql, issues, first!.subject, seen, "resolved", T0 + 3 * MINUTE, "bob")).toBe("updated");

                // It errors again: the regression is a new incident under the same key.
                logError(sql, T0 + 4 * MINUTE, "payment provider timed out");

                expect(fired(evaluateAlerts(sql, [issues], T0 + 5 * MINUTE))).toStrictEqual(["issues:regressed"]);
                expect(setAlertStatus(sql, issues, first!.subject, seen, "resolved", T0 + 6 * MINUTE, "alice")).toBe("stale");
                // The Issue stays as the first resolve left it: the stale write did not touch it.
                expect(readIssueStates(sql, [first!.subject]).get(first!.subject)).toMatchObject({ status: "resolved", updatedAt: T0 + 3 * MINUTE });
            } finally {
                close();
            }
        });

        it("scopes to one path when asked", () => {
            expect.assertions(2);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20, "posts:create");
                record(sql, T0, 100, 0, "posts:list");

                expect(evaluateAlerts(sql, [{ ...errorRate, name: "list-only", path: "posts:list" }], T0 + MINUTE)).toHaveLength(0);
                expect(fired(evaluateAlerts(sql, [{ ...errorRate, name: "create-only", path: "posts:create" }], T0 + MINUTE))).toStrictEqual([
                    "create-only:breach",
                ]);
            } finally {
                close();
            }
        });
    });

    describe("latency p95 rule", () => {
        it("fires on a slow tail once, not on a fast window, and respects the cooldown", () => {
            expect.assertions(5);

            const { close, sql } = createHarness();

            try {
                logDurations(sql, T0, Array.from<number>({ length: 30 }).fill(20));

                expect(evaluateAlerts(sql, [latency], T0 + MINUTE)).toHaveLength(0);

                // 10 slow of 40 puts the 95th percentile in the slow group.
                logDurations(sql, T0, Array.from<number>({ length: 10 }).fill(900));

                const [firing] = evaluateAlerts(sql, [latency], T0 + MINUTE);

                expect(firing).toMatchObject({ reason: "breach", ruleName: "slow", severity: "medium", subject: "posts:list" });
                expect(firing!.detail).toContain("900 ms");
                expect(evaluateAlerts(sql, [latency], T0 + 2 * MINUTE)).toHaveLength(0);

                // Past the window the samples fall out, the breach clears silently.
                expect(evaluateAlerts(sql, [latency], T0 + HOUR)).toHaveLength(0);
            } finally {
                close();
            }
        });

        it("ignores another path and a window under the call floor", () => {
            expect.assertions(2);

            const { close, sql } = createHarness();

            try {
                logDurations(sql, T0, Array.from<number>({ length: 30 }).fill(900), "posts:create");
                logDurations(sql, T0, [900, 900, 900], "posts:list");

                expect(evaluateAlerts(sql, [latency], T0 + MINUTE)).toHaveLength(0);
                expect(readAlertStates(sql)).toHaveLength(0);
            } finally {
                close();
            }
        });
    });

    describe("issue rule", () => {
        it("records existing issues silently, then notifies once per new issue", () => {
            expect.assertions(5);

            const { close, sql } = createHarness();

            try {
                logError(sql, T0, "old failure one");

                // First evaluation: the backlog is the baseline, not news.
                expect(evaluateAlerts(sql, [issues], T0 + MINUTE)).toHaveLength(0);
                // The silently recorded backlog is not a list of alerts.
                expect(readAlertStates(sql)).toHaveLength(0);

                logError(sql, T0 + 2 * MINUTE, "old failure one");

                expect(evaluateAlerts(sql, [issues], T0 + 3 * MINUTE)).toHaveLength(0);

                logError(sql, T0 + 4 * MINUTE, "something brand new broke", "posts:create");

                const [firing] = evaluateAlerts(sql, [issues], T0 + 5 * MINUTE);

                expect(firing).toMatchObject({ kind: "issue", reason: "new", severity: "critical" });
                // The same issue erroring again is the same incident.
                expect(evaluateAlerts(sql, [issues], T0 + 6 * MINUTE)).toHaveLength(0);
            } finally {
                close();
            }
        });

        it("treats an issue first seen after the rule was registered as news even on the first evaluation", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                logError(sql, T0 - MINUTE, "old failure");
                registerAlertRules(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "first error since start", "posts:create");

                // Registered at start, evaluated four minutes later: only what predates the start is backlog.
                const firings = evaluateAlerts(sql, [issues], T0 + 5 * MINUTE);

                expect(firings).toHaveLength(1);
                expect(firings[0]).toMatchObject({ detail: expect.stringContaining("first error since start"), reason: "new" });
                expect(readAlertStates(sql)).toHaveLength(1);
            } finally {
                close();
            }
        });

        it("treats an issue that was resolved and came back before the rule existed as backlog", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                logError(sql, T0 - 5 * MINUTE, "flaky upstream");

                const [issue] = readErrorIssues(sql);

                upsertIssueState(sql, issue!.hash, { status: "resolved" }, T0 - 4 * MINUTE);
                // It errored again while nobody was listening: a regression, but one that predates the rule.
                logError(sql, T0 - 2 * MINUTE, "flaky upstream");
                registerAlertRules(sql, [issues], T0);

                expect(evaluateAlerts(sql, [issues], T0 + MINUTE)).toHaveLength(0);

                // The next error after the rule existed, on an Issue already seen, is still the same incident.
                logError(sql, T0 + 2 * MINUTE, "flaky upstream");

                expect(evaluateAlerts(sql, [issues], T0 + 3 * MINUTE)).toHaveLength(0);
                expect(readAlertStates(sql)).toHaveLength(0);
            } finally {
                close();
            }
        });

        it("notifies a regression whose first error predates the rule but whose latest error came after it", () => {
            expect.assertions(2);

            const { close, sql } = createHarness();

            try {
                logError(sql, T0 - 5 * MINUTE, "flaky upstream");

                const [issue] = readErrorIssues(sql);

                upsertIssueState(sql, issue!.hash, { status: "resolved" }, T0 - 4 * MINUTE);
                registerAlertRules(sql, [issues], T0);
                // Resolved before the rule existed, errored again after it: news, though the Issue's first error is older than the rule.
                logError(sql, T0 + MINUTE, "flaky upstream");

                expect(fired(evaluateAlerts(sql, [issues], T0 + 2 * MINUTE))).toStrictEqual(["issues:regressed"]);
                expect(readAlertStates(sql)).toHaveLength(1);
            } finally {
                close();
            }
        });

        it("fires again when a resolved issue errors, and never for an ignored one", () => {
            expect.assertions(7);

            const { close, sql } = createHarness();

            try {
                evaluateAlerts(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluateAlerts(sql, [issues], T0 + 2 * MINUTE);

                expect(first?.reason).toBe("new");

                // A person resolves it through the alert; the issue's triage state follows.
                expect(setAlertStatus(sql, issues, first!.subject, revisionOf(sql, issues.name, first!.subject), "resolved", T0 + 3 * MINUTE, "alice")).toBe(
                    "updated",
                );
                expect(readIssueStates(sql, [first!.subject]).get(first!.subject)?.status).toBe("resolved");
                expect(evaluateAlerts(sql, [issues], T0 + 4 * MINUTE)).toHaveLength(0);

                logError(sql, T0 + 5 * MINUTE, "payment provider timed out");

                expect(fired(evaluateAlerts(sql, [issues], T0 + 6 * MINUTE))).toStrictEqual(["issues:regressed"]);

                // The Issue is open again but its persisted state is still `resolved`: the regression was
                // announced once, so the next tick must stay quiet.
                expect(evaluateAlerts(sql, [issues], T0 + 7 * MINUTE)).toHaveLength(0);

                // Ignored stays muted however often it errors.
                upsertIssueState(sql, first!.subject, { status: "ignored" }, T0 + 8 * MINUTE);
                logError(sql, T0 + 9 * MINUTE, "payment provider timed out");

                expect(evaluateAlerts(sql, [issues], T0 + 10 * MINUTE)).toHaveLength(0);
            } finally {
                close();
            }
        });

        it("still notifies a regression when the Issue is re-tagged between the error and the evaluation", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                evaluateAlerts(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluateAlerts(sql, [issues], T0 + 2 * MINUTE);

                expect(setAlertStatus(sql, issues, first!.subject, revisionOf(sql, issues.name, first!.subject), "resolved", T0 + 3 * MINUTE, "alice")).toBe(
                    "updated",
                );

                logError(sql, T0 + 4 * MINUTE, "payment provider timed out");
                // Severity is metadata: it must not date the resolve past the error that followed it.
                upsertIssueState(sql, first!.subject, { severity: "high" }, T0 + 5 * MINUTE, "bob");

                expect(readIssueStates(sql, [first!.subject]).get(first!.subject)?.updatedAt).toBe(T0 + 3 * MINUTE);
                expect(fired(evaluateAlerts(sql, [issues], T0 + 6 * MINUTE))).toStrictEqual(["issues:regressed"]);
            } finally {
                close();
            }
        });

        it("notifies a regression once even when the Issue is assigned after the error and before the evaluation", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                evaluateAlerts(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluateAlerts(sql, [issues], T0 + 2 * MINUTE);

                // Resolved from the Issues panel (no alert action), errors again, then someone takes it: the assign
                // writes `open` and must not date the resolve past the error that followed it.
                upsertIssueState(sql, first!.subject, { status: "resolved" }, T0 + 3 * MINUTE, "alice");
                logError(sql, T0 + 4 * MINUTE, "payment provider timed out");
                upsertIssueState(sql, first!.subject, { assignee: "bob", status: "open" }, T0 + 5 * MINUTE, "bob");

                expect(fired(evaluateAlerts(sql, [issues], T0 + 6 * MINUTE))).toStrictEqual(["issues:regressed"]);
                expect(evaluateAlerts(sql, [issues], T0 + 7 * MINUTE)).toHaveLength(0);
                expect(readIssueStates(sql, [first!.subject]).get(first!.subject)?.resolvedAt).toBe(T0 + 3 * MINUTE);
            } finally {
                close();
            }
        });

        it("stays quiet when the Issue is resolved and assigned with no error after the resolve", () => {
            expect.assertions(2);

            const { close, sql } = createHarness();

            try {
                evaluateAlerts(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluateAlerts(sql, [issues], T0 + 2 * MINUTE);

                logError(sql, T0 + 3 * MINUTE, "payment provider timed out");
                upsertIssueState(sql, first!.subject, { status: "resolved" }, T0 + 4 * MINUTE, "alice");
                upsertIssueState(sql, first!.subject, { assignee: "bob", status: "open" }, T0 + 5 * MINUTE, "bob");

                expect(evaluateAlerts(sql, [issues], T0 + 6 * MINUTE)).toHaveLength(0);
                expect(readAlertDeliveries(sql)).toHaveLength(1);
            } finally {
                close();
            }
        });

        it("does not call an error after an alert reopen a regression", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                evaluateAlerts(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluateAlerts(sql, [issues], T0 + 2 * MINUTE);

                expect(setAlertStatus(sql, issues, first!.subject, revisionOf(sql, issues.name, first!.subject), "resolved", T0 + 3 * MINUTE, "alice")).toBe(
                    "updated",
                );
                expect(setAlertStatus(sql, issues, first!.subject, revisionOf(sql, issues.name, first!.subject), "firing", T0 + 4 * MINUTE, "alice")).toBe(
                    "updated",
                );

                logError(sql, T0 + 5 * MINUTE, "payment provider timed out");

                expect(evaluateAlerts(sql, [issues], T0 + 6 * MINUTE)).toHaveLength(0);
            } finally {
                close();
            }
        });

        it("adds the resolve column to a table written before it existed, and reads its rows as before", () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                // The table as the previous release created it: no `resolved_at`.
                sql.exec(
                    `CREATE TABLE "__lunora_issue_state__" (hash TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'open', assignee TEXT, severity TEXT, updated_at REAL NOT NULL, updated_by TEXT)`,
                );
                logError(sql, T0 - 5 * MINUTE, "flaky upstream");
                logError(sql, T0 - 3 * MINUTE, "other failure");

                const [resolvedIssue, assignedIssue] = readErrorIssues(sql).toSorted((a, b) => a.lastSeen - b.lastSeen);

                sql.exec(`INSERT INTO "__lunora_issue_state__" (hash, status, updated_at) VALUES (?, 'resolved', ?)`, resolvedIssue!.hash, T0 - 4 * MINUTE);
                // An Issue assigned after its resolve, written by the old code: the resolve time is gone, which reads as unknown.
                sql.exec(`INSERT INTO "__lunora_issue_state__" (hash, status, updated_at) VALUES (?, 'open', ?)`, assignedIssue!.hash, T0 - 2 * MINUTE);

                const states = readIssueStates(sql, [resolvedIssue!.hash, assignedIssue!.hash]);

                expect(states.get(resolvedIssue!.hash)?.resolvedAt).toBe(T0 - 4 * MINUTE);
                expect(states.get(assignedIssue!.hash)?.resolvedAt).toBeUndefined();

                // The first evaluation after the upgrade notifies nothing for either: both predate the rule.
                registerAlertRules(sql, [issues], T0);

                expect(evaluateAlerts(sql, [issues], T0 + MINUTE)).toHaveLength(0);

                // A new write works against the migrated table.
                upsertIssueState(sql, assignedIssue!.hash, { status: "resolved" }, T0 + 2 * MINUTE);

                expect(readIssueStates(sql, [assignedIssue!.hash]).get(assignedIssue!.hash)?.resolvedAt).toBe(T0 + 2 * MINUTE);
            } finally {
                close();
            }
        });

        it("notifies a regression for an Issue resolved before the column existed, when it is assigned after the next error", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                evaluateAlerts(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluateAlerts(sql, [issues], T0 + 2 * MINUTE);

                // The previous release's table, and a resolve it wrote: no `resolved_at`, the time only in `updated_at`.
                sql.exec(`DROP TABLE "__lunora_issue_state__"`);
                sql.exec(
                    `CREATE TABLE "__lunora_issue_state__" (hash TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'open', assignee TEXT, severity TEXT, updated_at REAL NOT NULL, updated_by TEXT)`,
                );
                sql.exec(`INSERT INTO "__lunora_issue_state__" (hash, status, updated_at) VALUES (?, 'resolved', ?)`, first!.subject, T0 + 3 * MINUTE);

                logError(sql, T0 + 4 * MINUTE, "payment provider timed out");

                // The shard after the upgrade is a new connection to the same storage, which checks the table afresh.
                const upgraded: SqlExec = { exec: <Row>(query: string, ...parameters: unknown[]) => sql.exec<Row>(query, ...parameters) };

                // The first write after the upgrade is the assign: it must keep the resolve it overwrites the status of.
                upsertIssueState(upgraded, first!.subject, { assignee: "bob", status: "open" }, T0 + 5 * MINUTE, "bob");

                expect(readIssueStates(upgraded, [first!.subject]).get(first!.subject)?.resolvedAt).toBe(T0 + 3 * MINUTE);
                expect(fired(evaluateAlerts(upgraded, [issues], T0 + 6 * MINUTE))).toStrictEqual(["issues:regressed"]);
                expect(evaluateAlerts(upgraded, [issues], T0 + 7 * MINUTE)).toHaveLength(0);
            } finally {
                close();
            }
        });

        it("refuses to change an incident the rule never notified, including a silent baseline", () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                logError(sql, T0, "old failure one");
                evaluateAlerts(sql, [issues], T0 + MINUTE);

                const [baselined] = readErrorIssues(sql);

                // The backlog issue has a bookkeeping row, but nothing was ever notified about it.
                expect(setAlertStatus(sql, issues, baselined!.hash, revisionOf(sql, issues.name, baselined!.hash), "resolved", T0 + 2 * MINUTE, "alice")).toBe(
                    "missing",
                );
                expect(readIssueStates(sql, [baselined!.hash]).size).toBe(0);
                expect(setAlertStatus(sql, issues, "not-a-hash", revisionOf(sql, issues.name, "not-a-hash"), "resolved", T0, "alice")).toBe("missing");
                expect(readIssueStates(sql, ["not-a-hash"]).size).toBe(0);
            } finally {
                close();
            }
        });

        it("records every new Issue at once and spreads their delivery, so none depends on its error rows outliving the log", async () => {
            expect.assertions(7);

            const { close, sql } = createHarness();

            try {
                // A backlog that predates the rule is recorded silently and is not queued for delivery.
                logError(sql, T0, "old failure one");
                logError(sql, T0 + 1, "old failure two");
                evaluateAlerts(sql, [issues], T0 + MINUTE);

                const burst = Array.from({ length: ALERT_ISSUE_FIRINGS_PER_TICK + 3 }, (_, index) => `Unknown product ${String.fromCodePoint(97 + index)}`);

                for (const message of burst) {
                    logError(sql, T0 + 2 * MINUTE, message);
                }

                expect(evaluateAlerts(sql, [issues], T0 + 3 * MINUTE)).toHaveLength(burst.length);

                // The request log rolls over before the next evaluation: the Issues past the bound were recorded already.
                sql.exec(`DELETE FROM "${REQUEST_LOG_TABLE}"`);

                expect(evaluateAlerts(sql, [issues], T0 + 4 * MINUTE)).toHaveLength(0);
                expect(readAlertStates(sql)).toHaveLength(burst.length);

                const sent: string[] = [];
                const send = (firing: AlertFiring): void => {
                    sent.push(firing.subject);
                };

                // Only the bound's worth is due now; the rest wait one evaluation interval.
                await expect(deliverPendingAlerts(sql, send, T0 + 3 * MINUTE)).resolves.toMatchObject({ delivered: ALERT_ISSUE_FIRINGS_PER_TICK });
                expect(nextAlertDeliveryAt(sql)).toBe(T0 + 4 * MINUTE);

                await deliverPendingAlerts(sql, send, T0 + 4 * MINUTE);
                await deliverPendingAlerts(sql, send, T0 + 4 * MINUTE);

                expect(new Set(sent).size).toBe(burst.length);
                expect(nextAlertDeliveryAt(sql)).toBeUndefined();
            } finally {
                close();
            }
        });

        it("keeps the state of an old incident whose issue is still in the log, and forgets the one that left", () => {
            expect.assertions(2);

            const { close, sql } = createHarness();

            try {
                evaluateAlerts(sql, [issues], T0);
                logError(sql, T0 + 1, "still happening");
                logError(sql, T0 + 2, "long gone");
                evaluateAlerts(sql, [issues], T0 + MINUTE);

                const stays = readErrorIssues(sql).find((issue) => issue.sampleMessage === "still happening");

                sql.exec(`DELETE FROM "${REQUEST_LOG_TABLE}" WHERE error_message = 'long gone'`);
                evaluateAlerts(sql, [issues], T0 + 31 * DAY);

                expect(readAlertStates(sql).map((state) => state.subject)).toStrictEqual([stays!.hash]);
                expect(stateRows(sql)).toBe(1);
            } finally {
                close();
            }
        });

        it("forgets the state of an issue that left the log long ago", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                logError(sql, T0, "old failure one");
                evaluateAlerts(sql, [issues], T0 + MINUTE);

                expect(stateRows(sql)).toBe(1);

                // The request log rolled over; inside the retention the row stays so a return is the same incident.
                sql.exec(`DELETE FROM "${REQUEST_LOG_TABLE}"`);
                evaluateAlerts(sql, [issues], T0 + 29 * DAY);

                expect(stateRows(sql)).toBe(1);

                evaluateAlerts(sql, [issues], T0 + 31 * DAY);

                expect(stateRows(sql)).toBe(0);
            } finally {
                close();
            }
        });
    });

    describe("delivery", () => {
        it("retries a failing sender with backoff, delivers on recovery, and never throws", async () => {
            expect.assertions(8);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE);

                const sent: string[] = [];
                let down = true;
                const send = (firing: AlertFiring): void => {
                    if (down) {
                        throw new Error("sink unreachable");
                    }

                    sent.push(firing.title);
                };
                const at = T0 + MINUTE;

                await expect(deliverPendingAlerts(sql, send, at)).resolves.toStrictEqual({ delivered: 0, failed: 1, parked: 0, undeliverable: 0 });

                const [pending] = readAlertDeliveries(sql);

                expect(pending).toMatchObject({ attempts: 1, lastError: "sink unreachable", nextAttemptAt: at + 30_000, parked: false });

                // Not due yet: the sender is not even called.
                await expect(deliverPendingAlerts(sql, send, at + 10_000)).resolves.toStrictEqual({ delivered: 0, failed: 0, parked: 0, undeliverable: 0 });

                down = false;

                await expect(deliverPendingAlerts(sql, send, at + 30_000)).resolves.toStrictEqual({ delivered: 1, failed: 0, parked: 0, undeliverable: 0 });
                expect(sent).toHaveLength(1);
                expect(readAlertDeliveries(sql)[0]?.deliveredAt).toBe(at + 30_000);

                // Delivered rows are not sent twice.
                await expect(deliverPendingAlerts(sql, send, at + HOUR)).resolves.toStrictEqual({ delivered: 0, failed: 0, parked: 0, undeliverable: 0 });
                expect(sent).toHaveLength(1);
            } finally {
                close();
            }
        });

        it("parks a firing after repeated failures and requeues it on request", async () => {
            expect.assertions(6);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE);

                const failing = async (): Promise<void> => {
                    throw new Error("down");
                };
                let now = T0 + MINUTE;
                let report = { delivered: 0, failed: 0, parked: 0, undeliverable: 0 };

                for (let attempt = 0; attempt < 8; attempt += 1) {
                    // Far enough apart to be due every time (the longest backoff is 30 minutes).
                    now += HOUR;
                    // eslint-disable-next-line no-await-in-loop -- each pass must see the previous one's backoff
                    report = await deliverPendingAlerts(sql, failing, now);
                }

                expect(report).toStrictEqual({ delivered: 0, failed: 1, parked: 1, undeliverable: 0 });
                expect(readAlertDeliveries(sql)[0]).toMatchObject({ attempts: 8, parked: true });
                await expect(deliverPendingAlerts(sql, failing, now + HOUR)).resolves.toStrictEqual({ delivered: 0, failed: 0, parked: 0, undeliverable: 0 });

                expect(requeueParkedAlertDeliveries(sql, now + HOUR)).toBe(1);
                // A requeued row has a fresh attempt budget and is due again.
                await expect(deliverPendingAlerts(sql, failing, now + HOUR)).resolves.toStrictEqual({ delivered: 0, failed: 1, parked: 0, undeliverable: 0 });
                expect(requeueParkedAlertDeliveries(sql, now + HOUR)).toBe(0);
            } finally {
                close();
            }
        });

        it("closes a firing the sender had no recipient for as undeliverable, and requeues it without its stored route", async () => {
            expect.assertions(7);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE, () => [{ fingerprint: "gone", kind: "chat", name: "ops" }]);

                const report = await deliverPendingAlerts(sql, () => ALERT_UNDELIVERABLE, T0 + MINUTE);
                const [row] = readAlertDeliveries(sql);

                expect(report).toStrictEqual({ delivered: 0, failed: 0, parked: 0, undeliverable: 1 });
                expect(row).toMatchObject({ attempts: 0, dropped: false, parked: false, undeliverable: true });
                expect(row?.deliveredAt).toBeUndefined();
                expect(row?.lastError).toMatch(/no channel/u);
                // Closed: nothing is due, so the outbox does not wake for it.
                expect(nextAlertDeliveryAt(sql)).toBeUndefined();

                expect(requeueParkedAlertDeliveries(sql, T0 + HOUR)).toBe(1);
                // Its route named channels that no longer exist: a retry resolves the declaration as it stands.
                expect(readAlertDeliveries(sql)[0]?.firing).not.toHaveProperty("channels");
            } finally {
                close();
            }
        });

        it("keeps the route of a parked firing when it is requeued, and drops an undeliverable one of a removed rule", async () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE, () => [{ fingerprint: "f1", kind: "chat", name: "ops" }]);

                await deliverPendingAlerts(
                    sql,
                    () => {
                        throw new Error("down");
                    },
                    T0 + MINUTE,
                );
                sql.exec(`UPDATE "${ALERT_DELIVERIES_TABLE}" SET parked = 1`);

                expect(requeueParkedAlertDeliveries(sql, T0 + HOUR)).toBe(1);
                expect(readAlertDeliveries(sql)[0]?.firing.channels).toStrictEqual([{ fingerprint: "f1", kind: "chat", name: "ops" }]);

                await deliverPendingAlerts(sql, () => ALERT_UNDELIVERABLE, T0 + HOUR);
                closeRemovedAlertRules(sql, [], T0 + 2 * HOUR);

                // A removed rule's firing is dropped, never requeued, whatever state it was in.
                expect(requeueParkedAlertDeliveries(sql, T0 + 3 * HOUR)).toBe(0);
            } finally {
                close();
            }
        });

        it("requeues parked firings before undeliverable ones, so rows that come straight back cannot keep them out of the batch", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                readAlertDeliveries(sql);

                // A hundred older rows nobody can send (a rule that routes to nothing) and one newer row that ran out of retries.
                for (let index = 0; index < 100; index += 1) {
                    sql.exec(`INSERT INTO "${ALERT_DELIVERIES_TABLE}" (payload, next_attempt_at, parked) VALUES ('{}', ?, 3)`, index);
                }

                sql.exec(`INSERT INTO "${ALERT_DELIVERIES_TABLE}" (payload, next_attempt_at, attempts, parked) VALUES ('{}', 0, 8, 1)`);

                expect(requeueParkedAlertDeliveries(sql, T0 + HOUR)).toBe(100);
                expect(readAlertDeliveries(sql, 500).filter((delivery) => delivery.parked)).toHaveLength(0);
                expect(readAlertDeliveries(sql, 500).filter((delivery) => delivery.undeliverable)).toHaveLength(1);
            } finally {
                close();
            }
        });

        it("rotates undeliverable firings across requeue batches, so a row whose channel came back is not kept out by older ones that still have none", async () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                readAlertDeliveries(sql);

                // A hundred older firings of a rule that routes to nothing, then a newer one whose channel is declared again.
                for (let index = 0; index < 100; index += 1) {
                    sql.exec(`INSERT INTO "${ALERT_DELIVERIES_TABLE}" (payload, next_attempt_at, parked) VALUES ('{"ruleName":"stuck"}', ?, 3)`, index);
                }

                sql.exec(`INSERT INTO "${ALERT_DELIVERIES_TABLE}" (payload, next_attempt_at, parked) VALUES ('{"ruleName":"restored"}', 1000, 3)`);

                const sent: string[] = [];
                const send = (firing: AlertFiring): "undeliverable" | undefined => {
                    if (firing.ruleName === "stuck") {
                        return ALERT_UNDELIVERABLE;
                    }

                    sent.push(firing.ruleName);

                    return undefined;
                };
                const cycle = async (now: number): Promise<void> => {
                    requeueParkedAlertDeliveries(sql, now);

                    // One pass delivers at most twenty rows, so a batch of a hundred takes several.
                    for (let pass = 0; pass < 6; pass += 1) {
                        // eslint-disable-next-line no-await-in-loop -- each pass starts after the last one's rows are closed
                        await deliverPendingAlerts(sql, send, now);
                    }
                };

                await cycle(T0);

                expect(sent).toStrictEqual([]);

                await cycle(T0 + HOUR);

                expect(sent).toStrictEqual(["restored"]);
                expect(readAlertDeliveries(sql, 500).filter((delivery) => delivery.undeliverable)).toHaveLength(100);
            } finally {
                close();
            }
        });

        it("requeues at most one batch of parked firings, oldest first, and counts only the rows it changed", () => {
            expect.assertions(6);

            const { close, sql } = createHarness();

            try {
                // 105 parked firings and one delivered row, which a requeue must not touch.
                readAlertDeliveries(sql);

                for (let index = 0; index < 105; index += 1) {
                    sql.exec(`INSERT INTO "${ALERT_DELIVERIES_TABLE}" (payload, next_attempt_at, attempts, parked) VALUES ('{}', ?, 8, 1)`, index);
                }

                sql.exec(`INSERT INTO "${ALERT_DELIVERIES_TABLE}" (payload, next_attempt_at, delivered_at) VALUES ('{}', 0, 1)`);

                const parkedSeqs = (): number[] =>
                    readAlertDeliveries(sql, 500)
                        .filter((delivery) => delivery.parked)
                        .map((delivery) => delivery.seq)
                        .toSorted((left, right) => left - right);
                const before = parkedSeqs();

                expect(requeueParkedAlertDeliveries(sql, T0 + HOUR)).toBe(100);
                // The oldest hundred went back with a fresh budget; the newest five and the delivered row were not touched.
                expect(parkedSeqs()).toStrictEqual(before.slice(100));
                expect(readAlertDeliveries(sql, 500).filter((delivery) => !delivery.parked && delivery.deliveredAt === undefined)).toHaveLength(100);
                expect(readAlertDeliveries(sql, 500).filter((delivery) => delivery.attempts === 0 && delivery.deliveredAt === undefined)).toHaveLength(100);
                expect(requeueParkedAlertDeliveries(sql, T0 + HOUR)).toBe(5);
                expect(requeueParkedAlertDeliveries(sql, T0 + HOUR)).toBe(0);
            } finally {
                close();
            }
        });

        it("stops before the next row once the caller is out of time, leaving the rest untouched and still due", async () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                const rules = Array.from({ length: 3 }, (_, index): ErrorRateAlertRule => {
                    const path = `posts:list${String(index)}`;

                    record(sql, T0, 20, 20, path);

                    return { ...errorRate, name: `errors-${String(index)}`, path };
                });

                evaluateAlerts(sql, rules, T0 + MINUTE);

                let sends = 0;

                // Time runs out after the first row: one send, then no row is started.
                const report = await deliverPendingAlerts(
                    sql,
                    async () => {
                        sends += 1;
                    },
                    T0 + MINUTE,
                    () => sends === 0,
                );

                expect(report).toStrictEqual({ delivered: 1, failed: 0, parked: 0, undeliverable: 0 });
                expect(readAlertDeliveries(sql).filter((delivery) => delivery.attempts === 0)).toHaveLength(2);
                // Not started is not failed: no backoff, so the next pass finds them due at once.
                expect(nextAlertDeliveryAt(sql)).toBe(T0 + MINUTE);
                await expect(deliverPendingAlerts(sql, async () => {}, T0 + MINUTE)).resolves.toStrictEqual({
                    delivered: 2,
                    failed: 0,
                    parked: 0,
                    undeliverable: 0,
                });
            } finally {
                close();
            }
        });

        it("keeps a bounded sender error", async () => {
            expect.assertions(1);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE);
                await deliverPendingAlerts(
                    sql,
                    () => {
                        throw new Error("x".repeat(5000));
                    },
                    T0 + MINUTE,
                );

                expect(readAlertDeliveries(sql)[0]?.lastError).toHaveLength(300);
            } finally {
                close();
            }
        });

        it("trims only delivered or parked rows, never one still awaiting delivery", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);

                // 501 distinct incidents in one tick, none delivered yet: all stay queued.
                const rules = Array.from({ length: 501 }, (_, index): ErrorRateAlertRule => {
                    return { ...errorRate, name: `rule-${String(index)}` };
                });

                expect(evaluateAlerts(sql, rules, T0 + MINUTE)).toHaveLength(501);
                expect(countRows(sql, ALERT_DELIVERIES_TABLE)).toBe(501);

                // Once they are delivered the next firing trims the table back to its retention.
                sql.exec(`UPDATE "${ALERT_DELIVERIES_TABLE}" SET delivered_at = ?`, T0);
                evaluateAlerts(sql, [...rules, { ...errorRate, name: "one-more", path: "posts:list" }], T0 + 2 * MINUTE);

                expect(countRows(sql, ALERT_DELIVERIES_TABLE)).toBe(500);
            } finally {
                close();
            }
        });
    });

    describe(nextAlertDeliveryAt, () => {
        it("reports the earliest waiting row and nothing once delivered or parked", async () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                expect(nextAlertDeliveryAt(sql)).toBeUndefined();

                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE);

                expect(nextAlertDeliveryAt(sql)).toBe(T0 + MINUTE);

                await deliverPendingAlerts(
                    sql,
                    async () => {
                        throw new Error("down");
                    },
                    T0 + MINUTE,
                );

                // Backoff: the retry is the next wake.
                expect(nextAlertDeliveryAt(sql)).toBe(T0 + MINUTE + 30_000);

                await deliverPendingAlerts(sql, async () => {}, T0 + 2 * MINUTE);

                expect(nextAlertDeliveryAt(sql)).toBeUndefined();
            } finally {
                close();
            }
        });
    });

    describe(closeRemovedAlertRules, () => {
        const scoped: ErrorRateAlertRule = { ...errorRate, name: "scoped", path: "posts:list" };

        /** Both rules fired once; only `errors` was delivered, the firing of `scoped` still waits for its retry. */
        const firedAndPartlyDelivered = async (sql: SqlExec): Promise<void> => {
            record(sql, T0, 20, 20);
            evaluateAlerts(sql, [errorRate, scoped], T0 + MINUTE);
            await deliverPendingAlerts(
                sql,
                async (firing) => {
                    if (firing.ruleName === "scoped") {
                        throw new Error("sink down");
                    }
                },
                T0 + MINUTE,
            );
        };

        it("closes the open incident of a rule that is no longer declared exactly once, and sends nothing for it", async () => {
            expect.assertions(9);

            const { close, sql } = createHarness();

            try {
                await firedAndPartlyDelivered(sql);

                expect(closeRemovedAlertRules(sql, [errorRate], T0 + HOUR)).toBe(1);
                expect(readAlertStates(sql).map((state) => `${state.ruleName}:${state.status}`)).toStrictEqual(["scoped:removed", "errors:firing"]);

                const sent: string[] = [];

                // The firing of the removed rule was still waiting for a retry; it is closed, not sent.
                await expect(
                    deliverPendingAlerts(
                        sql,
                        async (firing) => {
                            sent.push(firing.ruleName);
                        },
                        T0 + 2 * HOUR,
                    ),
                ).resolves.toStrictEqual({
                    delivered: 0,
                    failed: 0,
                    parked: 0,
                    undeliverable: 0,
                });
                expect(sent).toStrictEqual([]);
                expect(nextAlertDeliveryAt(sql)).toBeUndefined();

                const dropped = readAlertDeliveries(sql).find((delivery) => delivery.firing.ruleName === "scoped");

                expect(dropped).toMatchObject({ dropped: true, parked: false });
                expect(dropped).not.toHaveProperty("deliveredAt");

                // A second pass finds nothing open: it closes nothing and rewrites nothing.
                expect(closeRemovedAlertRules(sql, [errorRate], T0 + 3 * HOUR)).toBe(0);
                expect(readAlertStates(sql).find((state) => state.ruleName === "scoped")?.updatedAt).toBe(T0 + HOUR);
            } finally {
                close();
            }
        });

        it("drops a parked firing of a removed rule instead of leaving it to be requeued", async () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                await firedAndPartlyDelivered(sql);
                sql.exec(`UPDATE "${ALERT_DELIVERIES_TABLE}" SET parked = 1 WHERE delivered_at IS NULL`);
                closeRemovedAlertRules(sql, [errorRate], T0 + HOUR);

                expect(requeueParkedAlertDeliveries(sql, T0 + 2 * HOUR)).toBe(0);
                expect(readAlertDeliveries(sql).filter((delivery) => delivery.dropped)).toHaveLength(1);
                // The delivered firing of a removed rule is history, not undelivered work.
                expect(readAlertDeliveries(sql).filter((delivery) => delivery.deliveredAt !== undefined)).toHaveLength(1);
            } finally {
                close();
            }
        });

        it("leaves incidents a person already closed alone until the retention window passes, then forgets them", async () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                await firedAndPartlyDelivered(sql);
                setAlertStatus(sql, scoped, "posts:list", revisionOf(sql, scoped.name, "posts:list"), "resolved", T0 + 2 * MINUTE);
                closeRemovedAlertRules(sql, [errorRate], T0 + HOUR);

                // Resolved by a person: not re-labelled `removed`.
                expect(readAlertStates(sql).find((state) => state.ruleName === "scoped")?.status).toBe("resolved");

                closeRemovedAlertRules(sql, [], T0 + 29 * DAY);

                expect(readAlertStates(sql).map((state) => state.ruleName)).toStrictEqual(["errors", "scoped"]);

                closeRemovedAlertRules(sql, [], T0 + 31 * DAY);

                // `errors` was closed as removed at T0 + 29 days, so it is still inside its own window.
                expect(readAlertStates(sql).map((state) => `${state.ruleName}:${state.status}`)).toStrictEqual(["errors:removed"]);

                closeRemovedAlertRules(sql, [], T0 + 61 * DAY);

                expect(readAlertStates(sql)).toStrictEqual([]);
            } finally {
                close();
            }
        });

        it("forgets what a removed issue rule had recorded silently, so adding it back baselines again", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                logError(sql, T0 - HOUR, "old failure");
                registerAlertRules(sql, [issues], T0);
                evaluateAlerts(sql, [issues], T0 + MINUTE);

                expect(stateRows(sql)).toBe(1);

                closeRemovedAlertRules(sql, [], T0 + 2 * MINUTE);

                expect(stateRows(sql)).toBe(0);
                expect(countRows(sql, ALERT_RULES_TABLE)).toBe(0);
            } finally {
                close();
            }
        });

        it("treats a rule that is declared again as new: its removed incident is dropped and the breach notifies", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluateAlerts(sql, [errorRate], T0 + MINUTE);
                closeRemovedAlertRules(sql, [], T0 + 2 * MINUTE);

                expect(readAlertStates(sql)[0]?.status).toBe("removed");

                closeRemovedAlertRules(sql, [errorRate], T0 + 3 * MINUTE);

                expect(readAlertStates(sql)).toStrictEqual([]);
                // Still breached, and a `removed` row left behind would have silenced it for the whole breach.
                expect(fired(evaluateAlerts(sql, [errorRate], T0 + 4 * MINUTE))).toStrictEqual(["errors:breach"]);
            } finally {
                close();
            }
        });

        it("creates nothing on a shard that never had alert tables", () => {
            expect.assertions(3);

            const { close, sql, statements } = spy();

            try {
                expect(closeRemovedAlertRules(sql, [], T0)).toBe(0);
                expect(statements.every((statement) => /^\s*SELECT/iu.test(statement))).toBe(true);
                expect(alertTablesExist(sql)).toBe(false);
            } finally {
                close();
            }
        });
    });

    describe("cost", () => {
        it("runs no SQL with no rules", () => {
            expect.assertions(2);

            const { close, sql, statements } = spy();

            try {
                expect(evaluateAlerts(sql, [], T0)).toStrictEqual([]);
                expect(statements).toHaveLength(0);
            } finally {
                close();
            }
        });

        it("never records an incident as notified without queueing its delivery, so a storage fault costs a repeat and not the notification", () => {
            expect.assertions(4);

            const harness = createHarness();
            let fault = true;
            const sql: SqlExec = {
                exec: <Row>(query: string, ...parameters: unknown[]) => {
                    if (fault && query.includes(`INSERT INTO "${ALERT_DELIVERIES_TABLE}"`)) {
                        throw new Error("storage fault");
                    }

                    return harness.sql.exec<Row>(query, ...parameters);
                },
            };

            try {
                record(harness.sql, T0, 20, 20);

                expect(() => evaluateAlerts(sql, [errorRate], T0 + MINUTE)).toThrow("storage fault");
                // The fault hit the outbox write: nothing says the incident was announced.
                expect(readAlertStates(sql)).toHaveLength(0);

                fault = false;

                expect(fired(evaluateAlerts(sql, [errorRate], T0 + 2 * MINUTE))).toStrictEqual(["errors:breach"]);
                expect(readAlertDeliveries(sql)).toHaveLength(1);
            } finally {
                harness.close();
            }
        });

        it("writes nothing when no rule matches", () => {
            expect.assertions(2);

            const { close, sql, statements } = spy();

            try {
                record(sql, T0, 100, 0);
                logDurations(sql, T0, Array.from<number>({ length: 30 }).fill(20));
                logError(sql, T0, "boom", "posts:create");
                // The first tick baselines the issue rule; the second is the steady state.
                evaluateAlerts(sql, [issues, errorRate, latency], T0 + MINUTE);
                statements.length = 0;

                expect(evaluateAlerts(sql, [issues, errorRate, latency], T0 + 2 * MINUTE)).toHaveLength(0);
                expect(statements.filter((statement) => /^\s*(?:INSERT|UPDATE|DELETE)/iu.test(statement))).toHaveLength(0);
            } finally {
                close();
            }
        });

        it("leaves the request-path writers untouched by alerting", () => {
            expect.assertions(1);

            const { close, sql, statements } = spy();

            try {
                record(sql, T0, 5, 1);
                logError(sql, T0, "boom");
                logDurations(sql, T0, [10, 20]);

                expect(statements.filter((statement) => statement.includes("__lunora_alert") || statement.includes(ALERT_STATE_TABLE))).toHaveLength(0);
            } finally {
                close();
            }
        });
    });
};

export default runAlertsScenarios;
