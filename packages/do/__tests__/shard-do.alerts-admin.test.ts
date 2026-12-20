import type { AlertRule, AlertsDefinition, AlertsResult, IssuesResult } from "@lunora/observability";
import { ALERT_STATE_TABLE, appendRequestLogRows, buildRequestLogRow, defineAlerts, ISSUE_STATE_TABLE, recordFunctionMetric } from "@lunora/observability";
import type { SqlExec } from "@lunora/shard-engine";
import { ADMIN_FUNCTIONS, readAuditLog } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertNotifyLike } from "../src/alerts-runner";
import { ALERTS_TICK_INTERVAL_MS } from "../src/alerts-runner";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * `__lunora_admin__:getAlerts` and `setAlertState`, driven through `fetch` so the real admin gate (the
 * `LUNORA_ADMIN_TOKEN` bearer) sits in front of every call.
 */

const T0 = 1_700_000_000_000;
const ADMIN_TOKEN = "s3cret-admin";
const PATH = "posts:list";

const issues: AlertRule = { kind: "issue", name: "new-errors", severity: "critical" };
const errorRate: AlertRule = { kind: "errorRate", minCalls: 10, name: "error-spike", severity: "high", threshold: 0.5, windowMs: 5 * 60_000 };

const adminRequest = (functionPath: string, args: Record<string, unknown>, token?: string): Request => {
    const headers: Record<string, string> = { "content-type": "application/json" };

    if (token !== undefined) {
        headers.authorization = `Bearer ${token}`;
    }

    return new Request("https://shard.internal/rpc", { body: JSON.stringify({ args, functionPath }), headers, method: "POST" });
};

describe("alert admin RPCs", () => {
    let harness: ReturnType<typeof createSqliteExec>;

    /** A `ShardDO` the way the generated subclass wires it: a `defineAlerts` definition and a notify facade. */
    class AlertingShard extends ShardDO {
        /** Every table the shard marked changed, which is what wakes a live admin subscription. */
        public readonly changed: string[] = [];

        private readonly declared: AlertsDefinition | undefined;

        public constructor(state: ShardDOState, declared: AlertsDefinition | undefined) {
            super(state, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
            this.declared = declared;
        }

        // eslint-disable-next-line class-methods-use-this -- override stub; RPCs never dispatch in this test
        public override handleRpc(): Promise<unknown> {
            return Promise.reject(new Error("handleRpc must not run"));
        }

        /** What a metric flush does on a live shard: tells the alert tier there was activity. */
        public markActive(): void {
            (this as unknown as { alertsRunner: { markActive: () => void } }).alertsRunner.markActive();
        }

        public start(): Promise<void> {
            return this.ensureShardInit();
        }

        protected override recordChangedTable(table: string): void {
            this.changed.push(table);
            super.recordChangedTable(table);
        }

        protected override alertsDefinition(): AlertsDefinition | undefined {
            return this.declared;
        }

        // eslint-disable-next-line class-methods-use-this -- test facade that accepts every send
        protected override alertNotify(): AlertNotifyLike | undefined {
            return {
                chat: vi.fn<AlertNotifyLike["chat"]>(async () => {
                    return { successful: true };
                }),
                webhook: vi.fn<AlertNotifyLike["webhook"]>(async () => {
                    return { successful: true };
                }),
            };
        }
    }

    /** While set, a write to the Issue triage table fails: the second half of a resolve or reopen. */
    let issueWritesFail: boolean;

    const stateOf = (): ShardDOState => {
        const sql: SqlExec = {
            exec: <Row>(query: string, ...parameters: unknown[]) => {
                if (issueWritesFail && query.includes(`INSERT INTO "${ISSUE_STATE_TABLE}"`)) {
                    throw new Error("issue table unavailable");
                }

                return harness.sql.exec<Row>(query, ...parameters);
            },
        };

        // workerd's gate: one callback at a time, so a second writer waits for the first instead of opening a nested `BEGIN`.
        let gate: Promise<unknown> = Promise.resolve();

        return {
            acceptWebSocket() {},
            blockConcurrencyWhile: async <T>(task: () => Promise<T>): Promise<T> => {
                const run = gate.then(task);

                gate = run.catch(() => {});

                return run;
            },
            getWebSockets() {
                return [];
            },
            storage: {
                sql: sql as unknown as ShardDOState["storage"]["sql"],
                // The platform's atomic boundary, which the in-memory handle has no equivalent of: roll back when the closure throws.
                transaction: async <T>(run: () => Promise<T>): Promise<T> => {
                    harness.raw("BEGIN");

                    try {
                        const result = await run();

                        harness.raw("COMMIT");

                        return result;
                    } catch (error) {
                        harness.raw("ROLLBACK");

                        throw error;
                    }
                },
            } as unknown as ShardDOState["storage"],
        };
    };

    /** One admin read, parsed. */
    const adminResult = async <Result>(shard: AlertingShard, functionPath: string): Promise<Result> => {
        const response = await shard.fetch(adminRequest(functionPath, {}, ADMIN_TOKEN));
        const body: { result: Result } = await response.json();

        return body.result;
    };

    const read = async (shard: AlertingShard): Promise<AlertsResult> => adminResult<AlertsResult>(shard, ADMIN_FUNCTIONS.getAlerts);

    /** The status of the incident `rule` holds for `subject`, as the admin read reports it. */
    const statusOf = async (shard: AlertingShard, rule: string, subject: string): Promise<string | undefined> => {
        const { states } = await read(shard);

        return states.find((state) => state.ruleName === rule && state.subject === subject)?.status;
    };

    /** A shard that has notified two incidents: a new error issue and an error-rate breach. */
    const notifiedShard = async (): Promise<{ hash: string; shard: AlertingShard }> => {
        const shard = new AlertingShard(stateOf(), defineAlerts({ channels: { ops: { kind: "chat" } }, rules: [issues, errorRate] }));

        await shard.start();
        appendRequestLogRows(harness.sql, [
            buildRequestLogRow({ durationMs: 1, errorMessage: "payment timed out", functionPath: PATH, outcome: "error", ts: T0 + 1000 }),
        ]);
        recordFunctionMetric(harness.sql, { calls: 20, durationMs: 5, errored: true, errors: 20, path: PATH, ts: T0 + 1000 });
        vi.setSystemTime(T0 + ALERTS_TICK_INTERVAL_MS);
        await shard.alarm();

        const { states } = await read(shard);
        const issue = states.find((state) => state.ruleName === "new-errors");

        return { hash: issue!.subject, shard };
    };

    /** The ops the audit log recorded for alert writes. */
    const auditedOps = (): string[] => {
        try {
            return readAuditLog(harness.sql)
                .map((entry) => entry.op)
                .filter((op) => op === "setAlertState");
        } catch {
            // No audit table yet means nothing was recorded.
            return [];
        }
    };

    beforeEach(() => {
        harness = createSqliteExec();
        issueWritesFail = false;
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(T0);
    });

    afterEach(() => {
        vi.useRealTimers();
        harness.close();
    });

    it("lists the declared rules, the incidents and the firings behind the admin bearer", async () => {
        expect.assertions(5);

        const { shard } = await notifiedShard();
        const refused = await shard.fetch(adminRequest(ADMIN_FUNCTIONS.getAlerts, {}));
        const result = await read(shard);

        expect(refused.status).toBe(403);
        expect(result.rules.map((rule) => rule.name)).toStrictEqual(["new-errors", "error-spike"]);
        expect(result.states.map((state) => `${state.ruleName}:${state.status}`).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([
            "error-spike:firing",
            "new-errors:firing",
        ]);
        expect(result.deliveries).toHaveLength(2);
        expect(result.deliveries.every((delivery) => delivery.deliveredAt !== undefined)).toBe(true);
    });

    it("marks the alert table changed when a tick fires, so a live Alerts view re-reads", async () => {
        expect.assertions(2);

        const shard = new AlertingShard(stateOf(), defineAlerts({ channels: { ops: { kind: "chat" } }, rules: [errorRate] }));

        await shard.start();
        vi.setSystemTime(T0 + ALERTS_TICK_INTERVAL_MS);
        await shard.alarm();

        // Nothing fired on the instance's first tick.
        expect(shard.changed).not.toContain(ALERT_STATE_TABLE);

        recordFunctionMetric(harness.sql, { calls: 20, durationMs: 5, errored: true, errors: 20, path: PATH, ts: Date.now() });
        shard.markActive();
        vi.setSystemTime(T0 + 2 * ALERTS_TICK_INTERVAL_MS);
        await shard.alarm();

        expect(shard.changed).toContain(ALERT_STATE_TABLE);
    });

    it("marks both the alert and the issue table changed when an issue alert is resolved", async () => {
        expect.assertions(2);

        const { hash, shard } = await notifiedShard();

        shard.changed.length = 0;
        await shard.fetch(adminRequest(ADMIN_FUNCTIONS.setAlertState, { rule: "new-errors", status: "resolved", subject: hash }, ADMIN_TOKEN));

        expect(shard.changed).toContain(ALERT_STATE_TABLE);
        expect(shard.changed).toContain(ISSUE_STATE_TABLE);
    });

    it("creates no alert table for a shard that declares no rules", async () => {
        expect.assertions(2);

        const shard = new AlertingShard(stateOf(), undefined);

        await expect(read(shard)).resolves.toStrictEqual({ deliveries: [], rules: [], states: [] });
        expect(harness.raw("SELECT name FROM sqlite_master WHERE name LIKE '%lunora_alert%'")).toHaveLength(0);
    });

    it("keeps the history of a rule that was removed when no rule is left", async () => {
        expect.assertions(4);

        await notifiedShard();

        // The app was redeployed with its last rule removed.
        const result = await read(new AlertingShard(stateOf(), undefined));

        expect(result.rules).toStrictEqual([]);
        expect(result.states).toHaveLength(2);
        expect(result.deliveries).toHaveLength(2);
        expect(harness.raw("SELECT name FROM sqlite_master WHERE name LIKE '%lunora_alert%'").length).toBeGreaterThan(0);
    });

    it("finds an incident by the rule name exactly as declared, surrounding whitespace included", async () => {
        expect.assertions(2);

        const padded: AlertRule = { ...errorRate, name: " spike " };
        const shard = new AlertingShard(stateOf(), defineAlerts({ channels: { ops: { kind: "chat" } }, rules: [padded] }));

        await shard.start();
        recordFunctionMetric(harness.sql, { calls: 20, durationMs: 5, errored: true, errors: 20, path: PATH, ts: T0 + 1000 });
        vi.setSystemTime(T0 + ALERTS_TICK_INTERVAL_MS);
        await shard.alarm();

        const response = await shard.fetch(adminRequest(ADMIN_FUNCTIONS.setAlertState, { rule: " spike ", status: "acked", subject: "*" }, ADMIN_TOKEN));

        expect(response.status).toBe(200);
        await expect(statusOf(shard, " spike ", "*")).resolves.toBe("acked");
    });

    it("refuses setAlertState without the admin bearer and leaves the incident alone", async () => {
        expect.assertions(3);

        const { shard } = await notifiedShard();
        const missing = await shard.fetch(adminRequest(ADMIN_FUNCTIONS.setAlertState, { rule: "error-spike", status: "acked", subject: "*" }));
        const wrong = await shard.fetch(adminRequest(ADMIN_FUNCTIONS.setAlertState, { rule: "error-spike", status: "acked", subject: "*" }, "nope"));

        expect([missing.status, wrong.status]).toStrictEqual([403, 403]);
        await expect(statusOf(shard, "error-spike", "*")).resolves.toBe("firing");
        expect(auditedOps()).toStrictEqual([]);
    });

    it("acknowledges, resolves and reopens a metric incident, recording who did it", async () => {
        expect.assertions(5);

        const { shard } = await notifiedShard();
        const set = async (status: string) =>
            shard.fetch(adminRequest(ADMIN_FUNCTIONS.setAlertState, { rule: "error-spike", status, subject: "*", updatedBy: "alice" }, ADMIN_TOKEN));
        const acknowledged = await set("acked");

        expect(acknowledged.status).toBe(200);
        await expect(statusOf(shard, "error-spike", "*")).resolves.toBe("acked");

        await set("resolved");

        await expect(statusOf(shard, "error-spike", "*")).resolves.toBe("resolved");

        await set("firing");

        await expect(statusOf(shard, "error-spike", "*")).resolves.toBe("firing");

        expect(auditedOps()).toHaveLength(3);
    });

    it("resolves an issue alert in the issue's triage state, so the Issues view agrees", async () => {
        expect.assertions(3);

        const { hash, shard } = await notifiedShard();
        const response = await shard.fetch(adminRequest(ADMIN_FUNCTIONS.setAlertState, { rule: "new-errors", status: "resolved", subject: hash }, ADMIN_TOKEN));
        const { issues: triaged } = await adminResult<IssuesResult>(shard, ADMIN_FUNCTIONS.getIssues);

        expect(response.status).toBe(200);
        expect(triaged.find((issue) => issue.hash === hash)?.status).toBe("resolved");
        await expect(statusOf(shard, "new-errors", hash)).resolves.toBe("resolved");
    });

    it("answers with the state its own transaction wrote, not whatever another writer left after the commit", async () => {
        expect.assertions(2);

        const { shard } = await notifiedShard();
        let rival = false;

        // Another writer lands between the commit and the response, which is where a read after the transaction would see it.
        const changed = vi.spyOn(shard as unknown as { recordChangedTable: (table: string) => void }, "recordChangedTable").mockImplementation((table) => {
            if (rival && table === ALERT_STATE_TABLE) {
                harness.sql.exec(`UPDATE "${ALERT_STATE_TABLE}" SET status = 'resolved' WHERE rule_name = ?`, "error-spike");
            }
        });

        rival = true;

        const response = await shard.fetch(adminRequest(ADMIN_FUNCTIONS.setAlertState, { rule: "error-spike", status: "acked", subject: "*" }, ADMIN_TOKEN));
        const body: { result: { state?: { status: string } } } = await response.json();

        changed.mockRestore();

        expect(response.status).toBe(200);
        expect(body.result.state?.status).toBe("acked");
    });

    /** The `new-errors` incident's status and the status of the Issue it triages, as the admin reads report them. */
    const incidentAndIssue = async (shard: AlertingShard, hash: string): Promise<{ incident: string | undefined; issue: string | undefined }> => {
        const { issues: triaged } = await adminResult<IssuesResult>(shard, ADMIN_FUNCTIONS.getIssues);

        return { incident: await statusOf(shard, "new-errors", hash), issue: triaged.find((issue) => issue.hash === hash)?.status };
    };

    const setNewErrors = async (shard: AlertingShard, hash: string, status: string): Promise<Response> =>
        shard.fetch(adminRequest(ADMIN_FUNCTIONS.setAlertState, { rule: "new-errors", status, subject: hash }, ADMIN_TOKEN));

    it("queues a triage behind a transaction another writer holds open, instead of failing the admin action", async () => {
        expect.assertions(3);

        const { hash, shard } = await notifiedShard();
        const internals = shard as unknown as { runLocalTransaction: (handler: () => unknown, options?: { independent: true }) => Promise<unknown> };
        const runLocalTransaction = internals.runLocalTransaction.bind(shard);
        let calls = 0;
        let triageEntered!: () => void;
        let release!: () => void;
        const entered = new Promise<void>((resolve) => {
            triageEntered = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });

        // The milestone is the triage reaching the transaction boundary while the other writer still holds it.
        vi.spyOn(internals, "runLocalTransaction").mockImplementation((handler, options) => {
            calls += 1;

            if (calls === 2) {
                triageEntered();
            }

            return runLocalTransaction(handler, options);
        });

        const writer = internals.runLocalTransaction(async () => {
            await gate;
        });
        const triage = setNewErrors(shard, hash, "resolved");

        await entered;
        release();
        await writer;

        const response = await triage;

        expect(response.status).toBe(200);
        await expect(incidentAndIssue(shard, hash)).resolves.toStrictEqual({ incident: "resolved", issue: "resolved" });
        expect(calls).toBe(2);
    });

    it("leaves the incident and its Issue as they were when the Issue write of a resolve fails", async () => {
        expect.assertions(3);

        const { hash, shard } = await notifiedShard();
        const before = await incidentAndIssue(shard, hash);

        issueWritesFail = true;

        const response = await setNewErrors(shard, hash, "resolved");

        issueWritesFail = false;

        expect(response.ok).toBe(false);
        // The incident and the Issue it triages move together or not at all.
        await expect(incidentAndIssue(shard, hash)).resolves.toStrictEqual(before);
        expect(auditedOps()).toStrictEqual([]);
    });

    it("leaves the incident and its Issue as they were when the Issue write of a reopen fails", async () => {
        expect.assertions(3);

        const { hash, shard } = await notifiedShard();

        await setNewErrors(shard, hash, "resolved");

        const before = await incidentAndIssue(shard, hash);

        issueWritesFail = true;

        const response = await setNewErrors(shard, hash, "firing");

        issueWritesFail = false;

        expect(response.ok).toBe(false);
        await expect(incidentAndIssue(shard, hash)).resolves.toStrictEqual(before);
        // Only the resolve that preceded it was audited.
        expect(auditedOps()).toHaveLength(1);
    });

    it.each([
        { args: { rule: "gone", status: "acked", subject: "*" }, label: "a rule that is not declared", status: 404 },
        { args: { rule: "error-spike", status: "acked", subject: "posts:other" }, label: "an incident that was never notified", status: 404 },
        { args: { rule: "error-spike", status: "cleared", subject: "*" }, label: "the evaluator's own cleared state", status: 400 },
        { args: { rule: "error-spike", status: "acked" }, label: "a missing subject", status: 400 },
    ])("answers $label with $status", async ({ args, status }) => {
        expect.assertions(1);

        const { shard } = await notifiedShard();
        const response = await shard.fetch(adminRequest(ADMIN_FUNCTIONS.setAlertState, args, ADMIN_TOKEN));

        expect(response.status).toBe(status);
    });
});
