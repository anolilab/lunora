import type { SqlExec } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import type { AlertFiring, ErrorRateAlertRule } from "../../src/alerts";
import {
    ALERT_DELIVERIES_TABLE,
    ALERT_RULES_TABLE,
    ALERT_UNDELIVERABLE,
    alertTablesExist,
    closeRemovedAlertRules,
    deliverPendingAlerts,
    nextAlertDeliveryAt,
    readAlertDeliveries,
    readAlerts,
    readAlertStates,
    registerAlertRules,
    requeueParkedAlertDeliveries,
} from "../../src/alerts";
import {
    countRows,
    createHarness,
    DAY,
    errorRate,
    evaluate,
    fired,
    HOUR,
    issues,
    logError,
    MINUTE,
    record,
    revisionOf,
    setHarnessFactory,
    setStatus,
    spy,
    stateRows,
    T0,
} from "../_helpers/alerts";
import type { SqlHarness } from "../_helpers/sql-harness";

const runAlertOutboxScenarios = (factory: () => SqlHarness): void => {
    setHarnessFactory(factory);

    describe("delivery", () => {
        it("retries a failing sender with backoff, delivers on recovery, and never throws", async () => {
            expect.assertions(8);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);
                evaluate(sql, [errorRate], T0 + MINUTE);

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

                expect(pending).toMatchObject({ attempts: 1, lastError: "sink unreachable", nextAttemptAt: at + 30_000, state: "pending" });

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
                evaluate(sql, [errorRate], T0 + MINUTE);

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
                expect(readAlertDeliveries(sql)[0]).toMatchObject({ attempts: 8, state: "parked" });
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
                evaluate(sql, [errorRate], T0 + MINUTE, () => [{ fingerprint: "gone", kind: "chat", name: "ops" }]);

                const report = await deliverPendingAlerts(sql, () => ALERT_UNDELIVERABLE, T0 + MINUTE);
                const [row] = readAlertDeliveries(sql);

                expect(report).toStrictEqual({ delivered: 0, failed: 0, parked: 0, undeliverable: 1 });
                expect(row).toMatchObject({ attempts: 0, state: "undeliverable" });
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
                evaluate(sql, [errorRate], T0 + MINUTE, () => [{ fingerprint: "f1", kind: "chat", name: "ops" }]);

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
                expect(readAlertDeliveries(sql, 500).filter((delivery) => delivery.state === "parked")).toHaveLength(0);
                expect(readAlertDeliveries(sql, 500).filter((delivery) => delivery.state === "undeliverable")).toHaveLength(1);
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
                expect(readAlertDeliveries(sql, 500).filter((delivery) => delivery.state === "undeliverable")).toHaveLength(100);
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
                        .filter((delivery) => delivery.state === "parked")
                        .map((delivery) => delivery.seq)
                        .toSorted((left, right) => left - right);
                const before = parkedSeqs();

                expect(requeueParkedAlertDeliveries(sql, T0 + HOUR)).toBe(100);
                // The oldest hundred went back with a fresh budget; the newest five and the delivered row were not touched.
                expect(parkedSeqs()).toStrictEqual(before.slice(100));
                expect(readAlertDeliveries(sql, 500).filter((delivery) => delivery.state === "pending")).toHaveLength(100);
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

                evaluate(sql, rules, T0 + MINUTE);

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
                evaluate(sql, [errorRate], T0 + MINUTE);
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

                expect(evaluate(sql, rules, T0 + MINUTE)).toHaveLength(501);
                expect(countRows(sql, ALERT_DELIVERIES_TABLE)).toBe(501);

                // Once they are delivered the next firing trims the table back to its retention.
                sql.exec(`UPDATE "${ALERT_DELIVERIES_TABLE}" SET delivered_at = ?`, T0);
                evaluate(sql, [...rules, { ...errorRate, name: "one-more", path: "posts:list" }], T0 + 2 * MINUTE);

                expect(countRows(sql, ALERT_DELIVERIES_TABLE)).toBe(500);
            } finally {
                close();
            }
        });
    });

    describe("the outbox retention trim", () => {
        it("trims a parked row that was never delivered, and keeps one still waiting", () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                record(sql, T0, 20, 20);

                const rules = Array.from({ length: 501 }, (_, index): ErrorRateAlertRule => {
                    return { ...errorRate, name: `rule-${String(index)}` };
                });

                expect(evaluate(sql, rules, T0 + MINUTE)).toHaveLength(501);

                // The oldest row ran out of its retries and was never delivered; every other row still waits.
                sql.exec(`UPDATE "${ALERT_DELIVERIES_TABLE}" SET parked = 1 WHERE seq = (SELECT MIN(seq) FROM "${ALERT_DELIVERIES_TABLE}")`);
                evaluate(sql, [...rules, { ...errorRate, name: "one-more", path: "posts:list" }], T0 + 2 * MINUTE);

                // 502 rows, 500 kept: the parked one goes, and the 501 that wait stay whatever the retention says.
                expect(countRows(sql, ALERT_DELIVERIES_TABLE)).toBe(501);
                expect(readAlertDeliveries(sql, 500).filter((delivery) => delivery.state === "parked")).toHaveLength(0);
                expect(sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM "${ALERT_DELIVERIES_TABLE}" WHERE delivered_at IS NULL AND parked = 0`).one().n).toBe(
                    501,
                );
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
                evaluate(sql, [errorRate], T0 + MINUTE);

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
            evaluate(sql, [errorRate, scoped], T0 + MINUTE);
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

                expect(dropped).toMatchObject({ state: "dropped" });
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
                expect(readAlertDeliveries(sql).filter((delivery) => delivery.state === "dropped")).toHaveLength(1);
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
                setStatus(sql, scoped, "posts:list", revisionOf(sql, scoped.name, "posts:list"), "resolved", T0 + 2 * MINUTE);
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
                evaluate(sql, [issues], T0 + MINUTE);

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
                evaluate(sql, [errorRate], T0 + MINUTE);
                closeRemovedAlertRules(sql, [], T0 + 2 * MINUTE);

                expect(readAlertStates(sql)[0]?.status).toBe("removed");

                closeRemovedAlertRules(sql, [errorRate], T0 + 3 * MINUTE);

                expect(readAlertStates(sql)).toStrictEqual([]);
                // Still breached, and a `removed` row left behind would have silenced it for the whole breach.
                expect(fired(evaluate(sql, [errorRate], T0 + 4 * MINUTE))).toStrictEqual(["errors:breach"]);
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

    describe("reads and requeues on a shard that never had alert tables", () => {
        it("answers a read with no rules empty after one probe, and creates nothing", () => {
            expect.assertions(3);

            const { close, sql, statements } = spy();

            try {
                expect(readAlerts(sql, [])).toStrictEqual({ deliveries: [], rules: [], states: [] });
                expect(statements.every((statement) => /^\s*SELECT/iu.test(statement))).toBe(true);
                expect(alertTablesExist(sql)).toBe(false);
            } finally {
                close();
            }
        });

        it("still reads the incidents of a rule that was removed, and creates the tables for a shard that declares rules", async () => {
            expect.assertions(4);

            const { close, sql } = createHarness();

            try {
                // A shard that declares rules reads (and so creates) the tables, as the evaluator already does.
                expect(readAlerts(sql, [errorRate])).toStrictEqual({ deliveries: [], rules: [errorRate], states: [] });
                expect(alertTablesExist(sql)).toBe(true);

                record(sql, T0, 20, 20);
                evaluate(sql, [errorRate], T0 + MINUTE);
                closeRemovedAlertRules(sql, [], T0 + 2 * MINUTE);

                const removed = readAlerts(sql, [], 10);

                expect(removed.rules).toStrictEqual([]);
                expect(removed.states.map((state) => state.status)).toStrictEqual(["removed"]);
            } finally {
                close();
            }
        });

        it("requeues nothing and creates nothing when the shard never had alert tables", () => {
            expect.assertions(3);

            const { close, sql, statements } = spy();

            try {
                expect(requeueParkedAlertDeliveries(sql, T0)).toBe(0);
                expect(statements.every((statement) => /^\s*SELECT/iu.test(statement))).toBe(true);
                expect(alertTablesExist(sql)).toBe(false);
            } finally {
                close();
            }
        });
    });
};

export default runAlertOutboxScenarios;
