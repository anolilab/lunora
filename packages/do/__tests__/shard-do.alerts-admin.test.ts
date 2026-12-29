import type { AlertRule, AlertsDefinition, AlertsResult, IssuesResult } from "@lunora/observability";
import { ALERT_STATE_TABLE, appendRequestLogRows, buildRequestLogRow, defineAlerts, ISSUE_STATE_TABLE, recordFunctionMetric } from "@lunora/observability";
import type { SqlExec } from "@lunora/shard-engine";
import { ADMIN_FUNCTIONS, readAuditLog } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertNotifyLike } from "../src/alerts-runner";
import { ALERTS_TICK_INTERVAL_MS } from "../src/alerts-runner";
import type { ShardDOState } from "../src/shard-do";
import DeclaredAlertsShard from "./_helpers/declared-alerts-shard";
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

/**
 * The revision of an incident as the shard's own table holds it, which is what a client names after reading it. Set per test, as it
 * needs that test's storage; a request that names one itself (`revision` in its args, even `undefined`) is sent as written.
 */
const revisions = { of: (_rule: unknown, _subject: unknown): number => 0 };

const adminRequest = (functionPath: string, args: Record<string, unknown>, token?: string): Request => {
    const sent =
        functionPath === ADMIN_FUNCTIONS.setAlertState && !("revision" in args) ? { ...args, revision: revisions.of(args["rule"], args["subject"]) } : args;
    const headers: Record<string, string> = { "content-type": "application/json" };

    if (token !== undefined) {
        headers.authorization = `Bearer ${token}`;
    }

    return new Request("https://shard.internal/rpc", { body: JSON.stringify({ args: sent, functionPath }), headers, method: "POST" });
};

describe("alert admin RPCs", () => {
    let harness: ReturnType<typeof createSqliteExec>;

    /** A `ShardDO` the way the generated subclass wires it: a `defineAlerts` definition and a notify facade. */
    class AlertingShard extends DeclaredAlertsShard {
        /** Every table the shard marked changed, which is what wakes a live admin subscription. */
        public readonly changed: string[] = [];

        /** The text of every chat message the tier sent. */
        public readonly sent: string[] = [];

        public constructor(state: ShardDOState, declared: AlertsDefinition | undefined) {
            super(state, declared, undefined, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
        }

        /** What a metric flush does on a live shard: tells the alert tier there was activity. */
        public markActive(): void {
            (this as unknown as { alertsRunner: { markActive: () => void } }).alertsRunner.markActive();
        }

        protected override recordChangedTable(table: string): void {
            this.changed.push(table);
            super.recordChangedTable(table);
        }

        protected override alertNotify(): AlertNotifyLike | undefined {
            return {
                chat: vi.fn<AlertNotifyLike["chat"]>(async ({ text }) => {
                    this.sent.push(text);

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

    /** Every time the shard asked the platform for an alarm, which is what wakes an idle tier. */
    let alarmsSet: number[];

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
                setAlarm(at: Date | number) {
                    alarmsSet.push(typeof at === "number" ? at : at.getTime());

                    return Promise.resolve();
                },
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
        alarmsSet = [];
        revisions.of = (rule, subject) => {
            try {
                const [row] = harness.raw(`SELECT updated_at FROM "${ALERT_STATE_TABLE}" WHERE rule_name = ? AND subject = ?`, rule, subject) as {
                    updated_at: number;
                }[];

                return row?.updated_at ?? 0;
            } catch {
                // No alert table yet: nobody has read an incident.
                return 0;
            }
        };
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

    it("still answers setAlertState when the audit write fails after the state was written", async () => {
        expect.assertions(2);

        const { hash, shard } = await notifiedShard();

        vi.spyOn(shard as unknown as { recordAudit: () => void }, "recordAudit").mockImplementation(() => {
            throw new Error("sqlite is full");
        });

        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

        try {
            const response = await shard.fetch(
                adminRequest(ADMIN_FUNCTIONS.setAlertState, { rule: "new-errors", status: "resolved", subject: hash }, ADMIN_TOKEN),
            );

            expect(response.status).toBe(200);
            expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("setAlertState audit write failed"), expect.any(Error));
        } finally {
            consoleError.mockRestore();
        }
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

    describe("revision binding", () => {
        it("refuses an action decided on an earlier revision with a conflict, writing, auditing and announcing nothing", async () => {
            expect.assertions(5);

            const { hash, shard } = await notifiedShard();
            const seen = revisions.of("new-errors", hash);

            // The incident moved on after the operator read it: every change to it, a clear included, moves `updated_at`.
            harness.raw(`UPDATE "${ALERT_STATE_TABLE}" SET updated_at = ? WHERE rule_name = ? AND subject = ?`, seen + 5000, "new-errors", hash);
            shard.changed.length = 0;

            const response = await shard.fetch(
                adminRequest(ADMIN_FUNCTIONS.setAlertState, { revision: seen, rule: "new-errors", status: "resolved", subject: hash }, ADMIN_TOKEN),
            );
            const { issues: triaged } = await adminResult<IssuesResult>(shard, ADMIN_FUNCTIONS.getIssues);

            expect(response.status).toBe(409);
            await expect(statusOf(shard, "new-errors", hash)).resolves.toBe("firing");
            expect(triaged.find((issue) => issue.hash === hash)?.status).toBe("open");
            expect(auditedOps()).toStrictEqual([]);
            expect(shard.changed).toStrictEqual([]);
        });

        it("accepts the action once it names the revision that is there now", async () => {
            expect.assertions(2);

            const { shard } = await notifiedShard();
            const response = await shard.fetch(
                adminRequest(
                    ADMIN_FUNCTIONS.setAlertState,
                    { revision: revisions.of("error-spike", "*"), rule: "error-spike", status: "acked", subject: "*" },
                    ADMIN_TOKEN,
                ),
            );

            expect(response.status).toBe(200);
            await expect(statusOf(shard, "error-spike", "*")).resolves.toBe("acked");
        });

        it.each([
            { revision: undefined, label: "no revision" },
            { revision: "1700000000000", label: "a revision that is not a number" },
            { revision: Number.NaN, label: "a revision that is not finite" },
        ])("refuses $label as a bad request", async ({ revision }) => {
            expect.assertions(2);

            const { shard } = await notifiedShard();
            const response = await shard.fetch(
                adminRequest(ADMIN_FUNCTIONS.setAlertState, { revision, rule: "error-spike", status: "acked", subject: "*" }, ADMIN_TOKEN),
            );

            expect(response.status).toBe(400);
            await expect(statusOf(shard, "error-spike", "*")).resolves.toBe("firing");
        });
    });

    describe("requeueParkedAlerts", () => {
        /** `notifiedShard` with its deliveries put in the state an exhausted retry leaves them in. */
        const parkedShard = async (): Promise<AlertingShard> => {
            const { shard } = await notifiedShard();

            harness.raw("UPDATE __lunora_alert_deliveries__ SET delivered_at = NULL, parked = 1, attempts = 8, last_error = 'sink down'");

            return shard;
        };

        const requeue = async (shard: AlertingShard, args: Record<string, unknown> = {}, { authorized = true } = {}): Promise<Response> =>
            shard.fetch(adminRequest(ADMIN_FUNCTIONS.requeueParkedAlerts, args, authorized ? ADMIN_TOKEN : undefined));

        const parkedCount = (): number => harness.raw("SELECT COUNT(*) AS n FROM __lunora_alert_deliveries__ WHERE parked = 1")[0]!.n as number;

        const audited = (): ReturnType<typeof readAuditLog> => readAuditLog(harness.sql).filter((entry) => entry.op === "requeueParkedAlerts");

        it("refuses it without the admin bearer and leaves the parked rows alone", async () => {
            expect.assertions(3);

            const shard = await parkedShard();
            const response = await requeue(shard, {}, { authorized: false });

            expect(response.status).toBe(403);
            expect(parkedCount()).toBe(2);
            expect(audited()).toStrictEqual([]);
        });

        it("puts the parked deliveries back, reports the rows it changed and records who asked", async () => {
            expect.assertions(5);

            const shard = await parkedShard();

            shard.changed.length = 0;

            const response = await requeue(shard, { updatedBy: "alice" });
            const body: { result: { requeued: number } } = await response.json();

            expect(response.status).toBe(200);
            expect(body.result).toStrictEqual({ requeued: 2 });
            expect(parkedCount()).toBe(0);
            expect(shard.changed).toContain(ALERT_STATE_TABLE);
            expect(audited()).toMatchObject([{ detail: { requeued: 2, updatedBy: "alice" }, op: "requeueParkedAlerts" }]);
        });

        it("records the environment bearer as root when the call names no token and no updatedBy", async () => {
            expect.assertions(1);

            const shard = await parkedShard();

            await requeue(shard);

            expect(audited()).toMatchObject([{ detail: { adminToken: "root", requeued: 2 } }]);
        });

        it("creates no alert table on a shard that never had one", async () => {
            expect.assertions(2);

            const shard = new AlertingShard(stateOf(), undefined);
            const response = await requeue(shard);
            const body: { result: { requeued: number } } = await response.json();

            expect(body.result).toStrictEqual({ requeued: 0 });
            expect(harness.raw("SELECT name FROM sqlite_master WHERE name LIKE '%lunora_alert%'")).toHaveLength(0);
        });

        it("reports zero and audits nothing when nothing is parked", async () => {
            expect.assertions(2);

            const { shard } = await notifiedShard();
            const response = await requeue(shard);
            const body: { result: { requeued: number } } = await response.json();

            expect(body.result).toStrictEqual({ requeued: 0 });
            expect(audited()).toStrictEqual([]);
        });

        it("wakes an idle tier, so the next alarm sends what was requeued", async () => {
            expect.assertions(3);

            const shard = await parkedShard();

            // The tier's in-memory next-due time is `undefined` after everything was delivered or parked.
            await shard.alarm();
            alarmsSet = [];
            await requeue(shard);

            // The requeue itself asked for the wake: without it the idle shard would never run the next alarm.
            expect(alarmsSet).not.toHaveLength(0);

            vi.setSystemTime(T0 + 2 * ALERTS_TICK_INTERVAL_MS);
            await shard.alarm();

            const { deliveries } = await read(shard);

            expect(deliveries.every((delivery) => delivery.deliveredAt !== undefined)).toBe(true);
            expect(deliveries.every((delivery) => delivery.state !== "parked")).toBe(true);
        });
    });

    describe("a rule removed from the declaration", () => {
        const stillDeclared = (): AlertsDefinition => defineAlerts({ channels: { ops: { kind: "chat" } }, rules: [issues] });

        /** A restart of the app: a new instance over the same storage, declaring `declared`. */
        const redeploy = async (declared: AlertsDefinition | undefined): Promise<AlertingShard> => {
            const shard = new AlertingShard(stateOf(), declared);

            await shard.start();

            return shard;
        };

        /** `notifiedShard`, with the firing of `error-spike` put back to waiting for its retry. */
        const withUndeliveredFiring = async (): Promise<void> => {
            await notifiedShard();
            harness.raw("UPDATE __lunora_alert_deliveries__ SET delivered_at = NULL, next_attempt_at = 0 WHERE payload LIKE '%error-spike%'");
        };

        it("closes its incident once, shows it as removed, and sends nothing for it", async () => {
            expect.assertions(6);

            await withUndeliveredFiring();

            const shard = await redeploy(stillDeclared());

            expect(shard.changed).toContain(ALERT_STATE_TABLE);

            vi.setSystemTime(T0 + 3 * ALERTS_TICK_INTERVAL_MS);
            await shard.alarm();

            expect(shard.sent).toStrictEqual([]);
            await expect(statusOf(shard, "error-spike", "*")).resolves.toBe("removed");

            const { deliveries, states } = await read(shard);

            // The rule that is still declared keeps its incident.
            expect(states.find((state) => state.ruleName === "new-errors")?.status).toBe("firing");

            expect(deliveries.filter((delivery) => delivery.state === "dropped").map((delivery) => delivery.firing.ruleName)).toStrictEqual(["error-spike"]);

            // A later start finds nothing open: it tells no live view and rewrites nothing.
            const again = await redeploy(stillDeclared());
            const afterAgain = await read(again);

            expect([again.changed.includes(ALERT_STATE_TABLE), afterAgain.states]).toStrictEqual([false, states]);
        });

        it("closes the incidents of the last rule too, and still lists them with no rule declared", async () => {
            expect.assertions(3);

            await withUndeliveredFiring();

            const shard = await redeploy(undefined);
            const result = await read(shard);

            expect(result.rules).toStrictEqual([]);
            expect(result.states.map((state) => state.status)).toStrictEqual(["removed", "removed"]);
            expect(result.deliveries.filter((delivery) => delivery.state === "dropped")).toHaveLength(1);
        });

        it("refuses to set an incident to removed, which only a rule's removal does", async () => {
            expect.assertions(1);

            const { shard } = await notifiedShard();
            const response = await shard.fetch(
                adminRequest(ADMIN_FUNCTIONS.setAlertState, { rule: "error-spike", status: "removed", subject: "*" }, ADMIN_TOKEN),
            );

            expect(response.status).toBe(400);
        });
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

    it("still migrates the Issue triage table after a resolve rolled back on a shard that started with the old one", async () => {
        expect.assertions(3);

        const { hash } = await notifiedShard();

        // The table as the previous release left it, met by a shard that has not opened it yet (a fresh storage handle).
        harness.raw(`DROP TABLE "${ISSUE_STATE_TABLE}"`);
        harness.raw(
            `CREATE TABLE "${ISSUE_STATE_TABLE}" (hash TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'open', assignee TEXT, severity TEXT, updated_at REAL NOT NULL, updated_by TEXT)`,
        );

        const shard = new AlertingShard(stateOf(), defineAlerts({ channels: { ops: { kind: "chat" } }, rules: [issues, errorRate] }));

        await shard.start();

        issueWritesFail = true;

        const refused = await setNewErrors(shard, hash, "resolved");

        issueWritesFail = false;

        // The Issue write failed after the transaction had added the column, and the rollback took the column back.
        expect(refused.ok).toBe(false);

        const retried = await setNewErrors(shard, hash, "resolved");

        expect(retried.status).toBe(200);
        await expect(statusOf(shard, "new-errors", hash)).resolves.toBe("resolved");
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
