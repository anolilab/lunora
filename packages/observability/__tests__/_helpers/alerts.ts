import type { SqlExec } from "@lunora/shard-engine";

import type { AlertFiring, AlertFiringChannel, AlertRule, AlertStatusWrite, ErrorRateAlertRule, IssueAlertRule, LatencyAlertRule } from "../../src/alerts";
import { ALERT_STATE_TABLE, evaluateAlerts, readAlertStates, setAlertStatus } from "../../src/alerts";
import { recordFunctionMetric } from "../../src/function-metrics";
import { appendRequestLogRows, buildRequestLogRow } from "../../src/request-log";
import type { SqlHarness } from "./sql-harness";

/** Fixtures and helpers the alert scenarios under `../_scenarios/alert-*.ts` share. */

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

/** The harness factory of the project running the scenario: each `run…Scenarios` hands over its own before registering any `it`. */
let harnessFactory: (() => SqlHarness) | undefined;

const setHarnessFactory = (factory: () => SqlHarness): void => {
    harnessFactory = factory;
};

const createHarness = (): SqlHarness => {
    if (harnessFactory === undefined) {
        throw new Error("setHarnessFactory must run before a scenario opens a harness");
    }

    return harnessFactory();
};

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

/** The firings one evaluation queued, which is what most scenarios assert on; `evaluateAlerts` also says whether it changed anything. */
const evaluate = (sql: SqlExec, rules: ReadonlyArray<AlertRule>, now: number, route?: (rule: AlertRule) => ReadonlyArray<AlertFiringChannel>): AlertFiring[] =>
    evaluateAlerts(sql, rules, now, route).firings;

/** What a decision on an incident came to (`updated`, `stale` or `missing`), without the state an update carries. */
const setStatus = (...parameters: Parameters<typeof setAlertStatus>): AlertStatusWrite["kind"] => setAlertStatus(...parameters).kind;

const fired = (firings: AlertFiring[]): string[] => firings.map((firing) => `${firing.ruleName}:${firing.reason}`);

/** The revision of an incident as a reader sees it (its `updatedAt`), which is what a write has to name; `0` for one nobody has read. */
const revisionOf = (sql: SqlExec, ruleName: string, subject: string): number =>
    readAlertStates(sql).find((state) => state.ruleName === ruleName && state.subject === subject)?.updatedAt ?? 0;

export {
    countRows,
    createHarness,
    DAY,
    errorRate,
    evaluate,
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
    setStatus,
    spy,
    stateRows,
    T0,
};
