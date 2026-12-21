import type { AlertRule, AlertsDefinition } from "@lunora/observability";
import { defineAlerts, readAlertStates, recordFunctionMetric } from "@lunora/observability";
import type { SqlExec } from "@lunora/shard-engine";
import type { Mock } from "vitest";
import { vi } from "vitest";

import type { AlertNotifyLike, AlertNotifyReceipt, AlertsRunnerHost } from "../../src/alerts-runner";
import { AlertsRunner } from "../../src/alerts-runner";
import createSqliteExec from "./node-sqlite";

/** What the `AlertsRunner` suites share: one fixture set, and one rig that owns the runner's host. */

const MINUTE = 60_000;
const T0 = 1_700_000_000_000;

const errorRate: AlertRule = { kind: "errorRate", minCalls: 10, name: "error-spike", severity: "high", threshold: 0.5, windowMs: 5 * MINUTE };
const issues: AlertRule = { kind: "issue", name: "new-errors", severity: "critical" };

const ok: AlertNotifyReceipt = { successful: true };
const refused: AlertNotifyReceipt = { errorMessages: ["HTTP 503"], successful: false };

const definition = (rules: AlertRule[], channels?: AlertsDefinition["channels"]): AlertsDefinition =>
    defineAlerts({ channels: channels ?? { ops: { kind: "chat" } }, rules });

interface NotifyFake {
    chat: Mock<AlertNotifyLike["chat"]>;
    notify: AlertNotifyLike;
    webhook: Mock<AlertNotifyLike["webhook"]>;
}

const notifyFake = (receipt: AlertNotifyReceipt = ok): NotifyFake => {
    const chat = vi.fn<AlertNotifyLike["chat"]>(async () => receipt);
    const webhook = vi.fn<AlertNotifyLike["webhook"]>(async () => receipt);
    const notify: AlertNotifyLike = { chat, webhook };

    return { chat, notify, webhook };
};

/**
 * A runner's host over a `node:sqlite` shard and a clock the test moves by hand. `fault` makes every statement matching it
 * throw until cleared, `statements` records what the runner ran, and `timers` holds the ones it started and has neither seen
 * fire nor cancelled, which the test fires in time order.
 */
class RunnerRig {
    public changes = 0;

    public clock = T0;

    public fault: RegExp | undefined;

    public statements: string[] = [];

    public timers: { at: number; fire: () => void }[] = [];

    private opened: ReturnType<typeof createSqliteExec> | undefined;

    public get harness(): ReturnType<typeof createSqliteExec> {
        if (this.opened === undefined) {
            throw new Error("the rig's database is only open while a test runs");
        }

        return this.opened;
    }

    public open(): void {
        this.opened = createSqliteExec();
        this.changes = 0;
        this.clock = T0;
        this.fault = undefined;
        this.statements = [];
        this.timers = [];
    }

    public close(): void {
        this.opened?.close();
        this.opened = undefined;
    }

    public readonly spySql = (): SqlExec => {
        return {
            exec: <Row>(query: string, ...parameters: unknown[]) => {
                this.statements.push(query);

                if (this.fault?.test(query) === true) {
                    throw new Error("storage fault");
                }

                return this.harness.sql.exec<Row>(query, ...parameters);
            },
        };
    };

    public readonly startTimer: AlertsRunnerHost["startTimer"] = (ms, fire) => {
        const timer = { at: this.clock + ms, fire };

        this.timers.push(timer);

        return () => {
            this.timers = this.timers.filter((candidate) => candidate !== timer);
        };
    };

    /** `definitionValue` may be a function, for a test that swaps the declaration while a firing waits. */
    public readonly makeRunner = (
        definitionValue: (() => AlertsDefinition | undefined) | AlertsDefinition | undefined,
        notify: AlertNotifyLike | undefined,
        armed: number[] = [],
    ): AlertsRunner =>
        new AlertsRunner({
            active: () => true,
            armAt: async (at) => {
                armed.push(at);
            },
            changed: () => {
                this.changes += 1;
            },
            definition: typeof definitionValue === "function" ? definitionValue : () => definitionValue,
            flush: () => {},
            notify: () => notify,
            now: () => this.clock,
            shardKey: () => "shard-a",
            sql: this.spySql,
            startTimer: this.startTimer,
        });

    public readonly failedCalls = (path = "posts:list"): void => {
        recordFunctionMetric(this.harness.sql, { calls: 20, durationMs: 5, errored: true, errors: 20, path, ts: this.clock });
    };

    public readonly readAlertStatuses = (): string[] => readAlertStates(this.harness.sql).map((state) => state.status);
}

export { definition, errorRate, issues, MINUTE, notifyFake, ok, refused, RunnerRig, T0 };
