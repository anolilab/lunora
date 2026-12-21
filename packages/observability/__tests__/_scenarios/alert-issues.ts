import type { SqlExec } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import type { AlertFiring } from "../../src/alerts";
import {
    ALERT_ISSUE_FIRINGS_PER_TICK,
    deliverPendingAlerts,
    nextAlertDeliveryAt,
    readAlertDeliveries,
    readAlertStates,
    registerAlertRules,
} from "../../src/alerts";
import { readIssueStates, upsertIssueState } from "../../src/issue-state";
import { readErrorIssues, REQUEST_LOG_TABLE } from "../../src/request-log";
import {
    createHarness,
    DAY,
    errorRate,
    evaluate,
    fired,
    issues,
    logError,
    MINUTE,
    revisionOf,
    setHarnessFactory,
    setStatus,
    spy,
    stateRows,
    T0,
} from "../_helpers/alerts";
import type { SqlHarness } from "../_helpers/sql-harness";

const runAlertIssueScenarios = (factory: () => SqlHarness): void => {
    setHarnessFactory(factory);

    describe("issue rule", () => {
        it("records existing issues silently, then notifies once per new issue", () => {
            expect.assertions(5);

            const { close, sql } = createHarness();

            try {
                logError(sql, T0, "old failure one");

                // First evaluation: the backlog is the baseline, not news.
                expect(evaluate(sql, [issues], T0 + MINUTE)).toHaveLength(0);
                // The silently recorded backlog is not a list of alerts.
                expect(readAlertStates(sql)).toHaveLength(0);

                logError(sql, T0 + 2 * MINUTE, "old failure one");

                expect(evaluate(sql, [issues], T0 + 3 * MINUTE)).toHaveLength(0);

                logError(sql, T0 + 4 * MINUTE, "something brand new broke", "posts:create");

                const [firing] = evaluate(sql, [issues], T0 + 5 * MINUTE);

                expect(firing).toMatchObject({ kind: "issue", reason: "new", severity: "critical" });
                // The same issue erroring again is the same incident.
                expect(evaluate(sql, [issues], T0 + 6 * MINUTE)).toHaveLength(0);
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
                const firings = evaluate(sql, [issues], T0 + 5 * MINUTE);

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

                expect(evaluate(sql, [issues], T0 + MINUTE)).toHaveLength(0);

                // The next error after the rule existed, on an Issue already seen, is still the same incident.
                logError(sql, T0 + 2 * MINUTE, "flaky upstream");

                expect(evaluate(sql, [issues], T0 + 3 * MINUTE)).toHaveLength(0);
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

                expect(fired(evaluate(sql, [issues], T0 + 2 * MINUTE))).toStrictEqual(["issues:regressed"]);
                expect(readAlertStates(sql)).toHaveLength(1);
            } finally {
                close();
            }
        });

        it("fires again when a resolved issue errors, and never for an ignored one", () => {
            expect.assertions(7);

            const { close, sql } = createHarness();

            try {
                evaluate(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluate(sql, [issues], T0 + 2 * MINUTE);

                expect(first?.reason).toBe("new");

                // A person resolves it through the alert; the issue's triage state follows.
                expect(setStatus(sql, issues, first!.subject, revisionOf(sql, issues.name, first!.subject), "resolved", T0 + 3 * MINUTE, "alice")).toBe(
                    "updated",
                );
                expect(readIssueStates(sql, [first!.subject]).get(first!.subject)?.status).toBe("resolved");
                expect(evaluate(sql, [issues], T0 + 4 * MINUTE)).toHaveLength(0);

                logError(sql, T0 + 5 * MINUTE, "payment provider timed out");

                expect(fired(evaluate(sql, [issues], T0 + 6 * MINUTE))).toStrictEqual(["issues:regressed"]);

                // The Issue is open again but its persisted state is still `resolved`: the regression was
                // announced once, so the next tick must stay quiet.
                expect(evaluate(sql, [issues], T0 + 7 * MINUTE)).toHaveLength(0);

                // Ignored stays muted however often it errors.
                upsertIssueState(sql, first!.subject, { status: "ignored" }, T0 + 8 * MINUTE);
                logError(sql, T0 + 9 * MINUTE, "payment provider timed out");

                expect(evaluate(sql, [issues], T0 + 10 * MINUTE)).toHaveLength(0);
            } finally {
                close();
            }
        });

        it("still notifies a regression when the Issue is re-tagged between the error and the evaluation", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                evaluate(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluate(sql, [issues], T0 + 2 * MINUTE);

                expect(setStatus(sql, issues, first!.subject, revisionOf(sql, issues.name, first!.subject), "resolved", T0 + 3 * MINUTE, "alice")).toBe(
                    "updated",
                );

                logError(sql, T0 + 4 * MINUTE, "payment provider timed out");
                // Severity is metadata: it must not date the resolve past the error that followed it.
                upsertIssueState(sql, first!.subject, { severity: "high" }, T0 + 5 * MINUTE, "bob");

                expect(readIssueStates(sql, [first!.subject]).get(first!.subject)?.updatedAt).toBe(T0 + 3 * MINUTE);
                expect(fired(evaluate(sql, [issues], T0 + 6 * MINUTE))).toStrictEqual(["issues:regressed"]);
            } finally {
                close();
            }
        });

        it("notifies a regression once even when the Issue is assigned after the error and before the evaluation", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                evaluate(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluate(sql, [issues], T0 + 2 * MINUTE);

                // Resolved from the Issues panel (no alert action), errors again, then someone takes it: the assign
                // writes `open` and must not date the resolve past the error that followed it.
                upsertIssueState(sql, first!.subject, { status: "resolved" }, T0 + 3 * MINUTE, "alice");
                logError(sql, T0 + 4 * MINUTE, "payment provider timed out");
                upsertIssueState(sql, first!.subject, { assignee: "bob", status: "open" }, T0 + 5 * MINUTE, "bob");

                expect(fired(evaluate(sql, [issues], T0 + 6 * MINUTE))).toStrictEqual(["issues:regressed"]);
                expect(evaluate(sql, [issues], T0 + 7 * MINUTE)).toHaveLength(0);
                expect(readIssueStates(sql, [first!.subject]).get(first!.subject)?.resolvedAt).toBe(T0 + 3 * MINUTE);
            } finally {
                close();
            }
        });

        it("stays quiet when the Issue is resolved and assigned with no error after the resolve", () => {
            expect.assertions(2);

            const { close, sql } = createHarness();

            try {
                evaluate(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluate(sql, [issues], T0 + 2 * MINUTE);

                logError(sql, T0 + 3 * MINUTE, "payment provider timed out");
                upsertIssueState(sql, first!.subject, { status: "resolved" }, T0 + 4 * MINUTE, "alice");
                upsertIssueState(sql, first!.subject, { assignee: "bob", status: "open" }, T0 + 5 * MINUTE, "bob");

                expect(evaluate(sql, [issues], T0 + 6 * MINUTE)).toHaveLength(0);
                expect(readAlertDeliveries(sql)).toHaveLength(1);
            } finally {
                close();
            }
        });

        it("does not call an error after an alert reopen a regression", () => {
            expect.assertions(3);

            const { close, sql } = createHarness();

            try {
                evaluate(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluate(sql, [issues], T0 + 2 * MINUTE);

                expect(setStatus(sql, issues, first!.subject, revisionOf(sql, issues.name, first!.subject), "resolved", T0 + 3 * MINUTE, "alice")).toBe(
                    "updated",
                );
                expect(setStatus(sql, issues, first!.subject, revisionOf(sql, issues.name, first!.subject), "firing", T0 + 4 * MINUTE, "alice")).toBe(
                    "updated",
                );

                logError(sql, T0 + 5 * MINUTE, "payment provider timed out");

                expect(evaluate(sql, [issues], T0 + 6 * MINUTE)).toHaveLength(0);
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

                expect(evaluate(sql, [issues], T0 + MINUTE)).toHaveLength(0);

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
                evaluate(sql, [issues], T0);
                logError(sql, T0 + MINUTE, "payment provider timed out");

                const [first] = evaluate(sql, [issues], T0 + 2 * MINUTE);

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
                expect(fired(evaluate(upgraded, [issues], T0 + 6 * MINUTE))).toStrictEqual(["issues:regressed"]);
                expect(evaluate(upgraded, [issues], T0 + 7 * MINUTE)).toHaveLength(0);
            } finally {
                close();
            }
        });

        it("refuses to change an incident the rule never notified, including a silent baseline", () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                logError(sql, T0, "old failure one");
                evaluate(sql, [issues], T0 + MINUTE);

                const [baselined] = readErrorIssues(sql);

                // The backlog issue has a bookkeeping row, but nothing was ever notified about it.
                expect(setStatus(sql, issues, baselined!.hash, revisionOf(sql, issues.name, baselined!.hash), "resolved", T0 + 2 * MINUTE, "alice")).toBe(
                    "missing",
                );
                expect(readIssueStates(sql, [baselined!.hash]).size).toBe(0);
                expect(setStatus(sql, issues, "not-a-hash", revisionOf(sql, issues.name, "not-a-hash"), "resolved", T0, "alice")).toBe("missing");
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
                evaluate(sql, [issues], T0 + MINUTE);

                const burst = Array.from({ length: ALERT_ISSUE_FIRINGS_PER_TICK + 3 }, (_, index) => `Unknown product ${String.fromCodePoint(97 + index)}`);

                for (const message of burst) {
                    logError(sql, T0 + 2 * MINUTE, message);
                }

                expect(evaluate(sql, [issues], T0 + 3 * MINUTE)).toHaveLength(burst.length);

                // The request log rolls over before the next evaluation: the Issues past the bound were recorded already.
                sql.exec(`DELETE FROM "${REQUEST_LOG_TABLE}"`);

                expect(evaluate(sql, [issues], T0 + 4 * MINUTE)).toHaveLength(0);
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
                evaluate(sql, [issues], T0);
                logError(sql, T0 + 1, "still happening");
                logError(sql, T0 + 2, "long gone");
                evaluate(sql, [issues], T0 + MINUTE);

                const stays = readErrorIssues(sql).find((issue) => issue.sampleMessage === "still happening");

                sql.exec(`DELETE FROM "${REQUEST_LOG_TABLE}" WHERE error_message = 'long gone'`);
                evaluate(sql, [issues], T0 + 31 * DAY);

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
                evaluate(sql, [issues], T0 + MINUTE);

                expect(stateRows(sql)).toBe(1);

                // The request log rolled over; inside the retention the row stays so a return is the same incident.
                sql.exec(`DELETE FROM "${REQUEST_LOG_TABLE}"`);
                evaluate(sql, [issues], T0 + 29 * DAY);

                expect(stateRows(sql)).toBe(1);

                evaluate(sql, [issues], T0 + 31 * DAY);

                expect(stateRows(sql)).toBe(0);
            } finally {
                close();
            }
        });

        it("reads the error log once per tick for every issue rule, and each rule still notifies on its own", () => {
            expect.assertions(4);

            const { close, sql, statements } = spy();
            const second = { ...issues, name: "issues-second", severity: "high" as const };
            const errorLogReads = (): number => statements.filter((query) => query.includes(`FROM "${REQUEST_LOG_TABLE}" WHERE outcome = 'error'`)).length;

            try {
                registerAlertRules(sql, [issues, second], T0);
                logError(sql, T0 + MINUTE, "first new failure", "posts:create");
                logError(sql, T0 + 2 * MINUTE, "second new failure", "posts:delete");

                expect(fired(evaluate(sql, [issues, errorRate, second], T0 + 3 * MINUTE))).toStrictEqual([
                    "issues:new",
                    "issues:new",
                    "issues-second:new",
                    "issues-second:new",
                ]);
                expect(errorLogReads()).toBe(1);

                statements.length = 0;

                // A tick with no issue rule does not read the error log at all.
                expect(evaluate(sql, [errorRate], T0 + 4 * MINUTE)).toHaveLength(0);
                expect(errorLogReads()).toBe(0);
            } finally {
                close();
            }
        });
    });
};

export default runAlertIssueScenarios;
