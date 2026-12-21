import type { SqlExec } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import type { AlertRule } from "../../src/alerts";
import {
    ALERT_DELIVERIES_TABLE,
    ALERT_STATE_TABLE,
    evaluateAlerts,
    readAlertDeliveries,
    readAlertStates,
    setAlertStatus,
    validateAlertRules,
} from "../../src/alerts";
import { readIssueStates } from "../../src/issue-state";
import {
    createHarness,
    errorRate,
    fired,
    HOUR,
    issues,
    latency,
    logDurations,
    logError,
    MINUTE,
    record,
    revisionOf,
    setHarnessFactory,
    spy,
    T0,
} from "../_helpers/alerts";
import type { SqlHarness } from "../_helpers/sql-harness";

const runAlertRulesScenarios = (factory: () => SqlHarness): void => {
    setHarnessFactory(factory);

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

export default runAlertRulesScenarios;
