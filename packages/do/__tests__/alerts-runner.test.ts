import type { AlertRule, AlertsDefinition } from "@lunora/observability";
import { appendRequestLogRows, buildRequestLogRow, defineAlerts, readAlertDeliveries, readAlertStates, recordFunctionMetric } from "@lunora/observability";
import type { SqlExec } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertNotifyLike, AlertNotifyReceipt } from "../src/alerts-runner";
import { ALERTS_TICK_INTERVAL_MS, AlertsRunner } from "../src/alerts-runner";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

const MINUTE = 60_000;
const T0 = 1_700_000_000_000;

const errorRate: AlertRule = { kind: "errorRate", minCalls: 10, name: "error-spike", severity: "high", threshold: 0.5, windowMs: 5 * MINUTE };
const issues: AlertRule = { kind: "issue", name: "new-errors", severity: "critical" };

const ok: AlertNotifyReceipt = { successful: true };
const refused: AlertNotifyReceipt = { errorMessages: ["HTTP 503"], successful: false };

const definition = (rules: AlertRule[], channels?: AlertsDefinition["channels"]): AlertsDefinition =>
    defineAlerts({ channels: channels ?? { ops: { kind: "chat" } }, rules });

const notifyFake = (receipt: AlertNotifyReceipt = ok) => {
    const chat = vi.fn<AlertNotifyLike["chat"]>(async () => receipt);
    const webhook = vi.fn<AlertNotifyLike["webhook"]>(async () => receipt);
    const notify: AlertNotifyLike = { chat, webhook };

    return { chat, notify, webhook };
};

describe("alerts alarm tier", () => {
    let harness: ReturnType<typeof createSqliteExec>;
    let clock: number;
    /** Every statement the runner ran, so an idle tick can be shown to run none. */
    let statements: string[];

    const spySql = (): SqlExec => {
        return {
            exec: <Row>(query: string, ...parameters: unknown[]) => {
                statements.push(query);

                return harness.sql.exec<Row>(query, ...parameters);
            },
        };
    };

    let changes: number;

    const makeRunner = (definitionValue: AlertsDefinition | undefined, notify: AlertNotifyLike | undefined, armed: number[] = []) =>
        new AlertsRunner({
            active: () => true,
            armAt: async (at) => {
                armed.push(at);
            },
            changed: () => {
                changes += 1;
            },
            definition: () => definitionValue,
            flush: () => {},
            notify: () => notify,
            now: () => clock,
            shardKey: () => "shard-a",
            sql: spySql,
        });

    const failedCalls = (path = "posts:list"): void => {
        recordFunctionMetric(harness.sql, { calls: 20, durationMs: 5, errored: true, errors: 20, path, ts: clock });
    };

    const readAlertStatuses = (): string[] => readAlertStates(harness.sql).map((state) => state.status);

    beforeEach(() => {
        harness = createSqliteExec();
        clock = T0;
        changes = 0;
        statements = [];
    });

    afterEach(() => {
        harness.close();
    });

    it("tells a live reader only when a tick fired or attempted something", async () => {
        expect.assertions(3);

        const { notify } = notifyFake();
        const runner = makeRunner(definition([errorRate]), notify);

        // The instance's first tick finds nothing to fire or send.
        await runner.poll();

        expect(changes).toBe(0);

        failedCalls();
        runner.markActive();
        clock = T0 + ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        // One change for the firing and one for its delivery attempt.
        expect(changes).toBe(2);

        const settled = changes;

        clock += 10 * MINUTE;
        await runner.poll();

        expect(changes).toBe(settled);
    });

    it("does not send a firing twice when the shared alarm wakes the tier while a send is in flight", async () => {
        expect.assertions(3);

        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        const chat = vi.fn<AlertNotifyLike["chat"]>(async () => {
            await gate;

            return ok;
        });
        const runner = makeRunner(definition([errorRate]), { chat, webhook: vi.fn<AlertNotifyLike["webhook"]>(async () => ok) });

        failedCalls();
        clock = T0 + MINUTE;

        const first = runner.poll();

        // Another tier's wake lands while the first tick awaits the channel.
        await expect(runner.poll()).resolves.toBeUndefined();

        release();
        await first;

        expect(chat).toHaveBeenCalledTimes(1);
        expect(readAlertDeliveries(harness.sql)[0]?.deliveredAt).toBe(clock);
    });

    it("arms again when the evaluation it armed never came", async () => {
        expect.assertions(2);

        const armed: number[] = [];
        const { notify } = notifyFake();
        const runner = makeRunner(definition([errorRate]), notify, armed);

        await runner.poll();
        failedCalls();
        runner.markActive();

        // Inside the interval the armed wake is trusted, a full interval late it is presumed lost.
        clock = T0 + ALERTS_TICK_INTERVAL_MS + ALERTS_TICK_INTERVAL_MS / 2;
        runner.markActive();

        expect(armed).toStrictEqual([T0 + ALERTS_TICK_INTERVAL_MS]);

        clock = T0 + 2 * ALERTS_TICK_INTERVAL_MS;
        runner.markActive();

        expect(armed).toStrictEqual([T0 + ALERTS_TICK_INTERVAL_MS, clock + ALERTS_TICK_INTERVAL_MS]);
    });

    it("arms one evaluation a bucket after activity and delivers the firing through the channel", async () => {
        expect.assertions(6);

        const armed: number[] = [];
        const { chat, notify } = notifyFake();
        const runner = makeRunner(definition([errorRate]), notify, armed);

        // The instance's first tick always evaluates once; this one finds nothing.
        await runner.poll();
        failedCalls();
        runner.markActive();
        // A burst of flushes arms the alarm once, not once per flush.
        runner.markActive();
        runner.markActive();

        expect(armed).toStrictEqual([T0 + ALERTS_TICK_INTERVAL_MS]);

        // The shared alarm also fires for other tiers; the wake this runner armed has not come yet.
        await expect(runner.poll()).resolves.toBe(T0 + ALERTS_TICK_INTERVAL_MS);
        expect(chat).not.toHaveBeenCalled();

        clock = T0 + ALERTS_TICK_INTERVAL_MS;

        // Nothing queued after the tick: the tier is idle and asks for no wake.
        await expect(runner.poll()).resolves.toBeUndefined();
        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0]).toMatchObject({ text: expect.stringContaining("Error rate alert: error-spike") });
    });

    it("arms nothing and runs no alert SQL on an idle shard or one without rules", async () => {
        expect.assertions(6);

        const armed: number[] = [];
        const { notify } = notifyFake();
        const noRules = makeRunner(undefined, notify, armed);

        noRules.markActive();

        await expect(noRules.poll()).resolves.toBeUndefined();
        expect(armed).toStrictEqual([]);
        expect(statements).toHaveLength(0);

        const runner = makeRunner(definition([errorRate]), notify, armed);

        // The first tick of an instance evaluates once (the dirty flag does not survive an eviction)...
        await expect(runner.poll()).resolves.toBeUndefined();

        statements = [];
        clock = T0 + 10 * MINUTE;

        // ...after which a tick with no activity and nothing queued touches no storage at all.
        await expect(runner.poll()).resolves.toBeUndefined();

        expect(statements).toHaveLength(0);
    });

    it("retries a send the channel refused with backoff, then parks it", async () => {
        expect.assertions(5);

        const { chat, notify } = notifyFake(refused);
        const runner = makeRunner(definition([errorRate]), notify);

        failedCalls();
        clock = T0 + MINUTE;

        // A failed receipt is not a thrown error, so a naive sender would mark it delivered.
        const firstWake = await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(firstWake).toBe(clock + 30_000);

        let wake = firstWake;

        for (let attempt = 2; attempt <= 8; attempt += 1) {
            clock = wake!;
            // eslint-disable-next-line no-await-in-loop -- each tick depends on the wake the previous one asked for
            wake = await runner.poll();
        }

        expect(chat).toHaveBeenCalledTimes(8);
        expect(wake).toBeUndefined();
        expect(readAlertDeliveries(harness.sql)[0]).toMatchObject({ attempts: 8, lastError: expect.stringContaining("HTTP 503"), parked: true });
    });

    describe("a pending firing keeps the channels it was queued for", () => {
        /** A runner whose declaration can be swapped while a firing waits in the outbox, with a first channel that refuses it. */
        const pendingThrough = async (first: AlertsDefinition) => {
            let current = first;
            const chat = vi.fn<AlertNotifyLike["chat"]>(async () => refused);
            const webhook = vi.fn<AlertNotifyLike["webhook"]>(async () => ok);
            const runner = new AlertsRunner({
                active: () => true,
                armAt: async () => {},
                changed: () => {},
                definition: () => current,
                flush: () => {},
                notify: () => {
                    return { chat, webhook };
                },
                now: () => clock,
                shardKey: () => "shard-a",
                sql: spySql,
            });

            failedCalls();
            clock = T0 + MINUTE;
            // The firing is queued and refused, so a retry is owed.
            await runner.poll();
            chat.mockClear();
            webhook.mockClear();

            return {
                chat,
                redeclare: (next: AlertsDefinition) => {
                    current = next;
                },
                retry: async () => {
                    clock += 30_000;

                    return runner.poll();
                },
                webhook,
            };
        };

        it("does not send an earlier incident to a channel declared after it", async () => {
            expect.assertions(3);

            const { chat, redeclare, retry, webhook } = await pendingThrough(definition([errorRate], { ops: { kind: "chat" } }));

            redeclare(definition([errorRate], { ops: { kind: "chat" }, pager: { kind: "webhook", url: "https://example.test/new" } }));
            await retry();

            expect(chat).toHaveBeenCalledTimes(1);
            expect(webhook).not.toHaveBeenCalled();
            // Nothing the outbox holds names a url.
            expect(JSON.stringify(readAlertDeliveries(harness.sql))).not.toContain("example.test");
        });

        it("does not send an earlier incident to a channel repointed after it", async () => {
            expect.assertions(2);

            const { chat, redeclare, retry } = await pendingThrough(definition([errorRate], { ops: { kind: "chat", to: "#ops" } }));

            redeclare(definition([errorRate], { ops: { kind: "chat", to: "#interns" } }));
            await retry();

            expect(chat).not.toHaveBeenCalled();
            expect(readAlertDeliveries(harness.sql)[0]).toMatchObject({ parked: false });
        });

        it("skips a channel removed after the incident and still sends through the ones that remain", async () => {
            expect.assertions(2);

            const { chat, redeclare, retry, webhook } = await pendingThrough(
                definition([errorRate], { ops: { kind: "chat" }, pager: { kind: "webhook", url: "https://example.test/hook" } }),
            );

            redeclare(definition([errorRate], { ops: { kind: "chat" } }));
            await retry();

            expect(chat).toHaveBeenCalledTimes(1);
            expect(webhook).not.toHaveBeenCalled();
        });

        it("keeps the route off the body a webhook receives", async () => {
            expect.assertions(1);

            const { notify, webhook } = notifyFake();
            const runner = makeRunner(definition([errorRate], { pager: { kind: "webhook", url: "https://example.test/hook" } }), notify);

            failedCalls();
            clock = T0 + MINUTE;
            await runner.poll();

            expect(webhook.mock.calls[0]?.[0].body).not.toHaveProperty("channels");
        });
    });

    it("sends a webhook channel with an idempotency key", async () => {
        expect.assertions(2);

        const { notify, webhook } = notifyFake();
        const runner = makeRunner(definition([errorRate], { pager: { kind: "webhook", url: "https://example.test/hook" } }), notify);

        failedCalls();
        clock = T0 + MINUTE;
        await runner.poll();

        expect(webhook).toHaveBeenCalledTimes(1);
        expect(webhook.mock.calls[0]?.[0]).toMatchObject({
            body: { ruleName: "error-spike", shard: "shard-a" },
            headers: { "idempotency-key": `shard-a:error-spike:*:${String(clock)}:pager` },
            url: "https://example.test/hook",
        });
    });

    it("never lets a webhook channel that names its own url inherit the notify config's default headers", async () => {
        expect.assertions(3);

        const { notify, webhook } = notifyFake();
        const runner = makeRunner(definition([errorRate], { pager: { kind: "webhook", url: "https://example.test/hook" } }), notify);

        failedCalls();
        clock = T0 + MINUTE;
        await runner.poll();

        expect(webhook).toHaveBeenCalledTimes(1);
        expect(webhook.mock.calls[0]?.[0]).toMatchObject({ omitDefaultHeaders: true, url: "https://example.test/hook" });
        // The alert never reaches a secret: it signs nothing and carries no header but its own key.
        expect(Object.keys(webhook.mock.calls[0]?.[0].headers ?? {})).toStrictEqual(["idempotency-key"]);
    });

    it("sends a webhook channel without a url to the notify default, headers and all, as a POST", async () => {
        expect.assertions(2);

        const { notify, webhook } = notifyFake();
        const runner = makeRunner(definition([errorRate], { pager: { kind: "webhook" } }), notify);

        failedCalls();
        clock = T0 + MINUTE;
        await runner.poll();

        // The notify default destination and its headers are one pair; only a destination the alert names itself is cut off from them.
        expect(webhook.mock.calls[0]?.[0]).not.toHaveProperty("omitDefaultHeaders");
        // A notify default of GET or HEAD would drop the firing's body and still report success.
        expect(webhook.mock.calls[0]?.[0]).toMatchObject({ method: "POST" });
    });

    it("gives two channels whose names differ only by a lone surrogate and U+FFFD different idempotency keys", async () => {
        expect.assertions(2);

        const { notify, webhook } = notifyFake();
        const runner = makeRunner(
            definition([errorRate], {
                "a\uD800": { kind: "webhook", url: "https://example.test/one" },
                "a\uFFFD": { kind: "webhook", url: "https://example.test/two" },
            }),
            notify,
        );

        failedCalls();
        clock = T0 + MINUTE;
        await runner.poll();

        const keys = webhook.mock.calls.map((call) => call[0].headers?.["idempotency-key"]);

        expect(keys).toHaveLength(2);
        expect(new Set(keys).size).toBe(2);
    });

    it("keeps a webhook idempotency key a valid header value when a rule name has non-latin1 characters", async () => {
        expect.assertions(3);

        const { notify, webhook } = notifyFake();
        const emojiRule: AlertRule = { ...errorRate, name: "latency-🔥" };
        const runner = makeRunner(definition([emojiRule], { pager: { kind: "webhook", url: "https://example.test/hook" } }), notify);

        failedCalls();
        clock = T0 + MINUTE;
        await runner.poll();

        const key = webhook.mock.calls[0]?.[0].headers?.["idempotency-key"] ?? "";

        expect(webhook).toHaveBeenCalledTimes(1);
        // `new Headers()` rejects a value above U+00FF, which would fail every attempt for the rule.
        expect(key).toMatch(/^[\u0020-\u00FF]*$/u);
        expect(key).toBe(`shard-a:latency-%F0%9F%94%A5:*:${String(clock)}:pager`);
    });

    it("still delivers what is already queued while evaluation keeps failing, and reports the failure", async () => {
        expect.assertions(4);

        let failing = false;
        const chat = vi.fn<AlertNotifyLike["chat"]>(async () => refused);
        const notify: AlertNotifyLike = { chat, webhook: vi.fn<AlertNotifyLike["webhook"]>(async () => ok) };
        const runner = new AlertsRunner({
            active: () => true,
            armAt: async () => {},
            changed: () => {},
            definition: () => definition([errorRate]),
            flush: () => {},
            notify: () => notify,
            now: () => clock,
            shardKey: () => "shard-a",
            sql: () => {
                return {
                    exec: <Row>(query: string, ...parameters: unknown[]) => {
                        if (failing && query.includes("SUM(calls)")) {
                            throw new Error("persistent evaluation fault");
                        }

                        return harness.sql.exec<Row>(query, ...parameters);
                    },
                };
            },
        });

        await runner.poll();
        failedCalls();
        runner.markActive();
        clock = T0 + ALERTS_TICK_INTERVAL_MS;
        // The firing is queued and its first send is refused, so a retry is owed.
        await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);

        failing = true;
        runner.markActive();
        clock += 24 * 60 * MINUTE;

        await expect(runner.poll()).rejects.toThrow("persistent evaluation fault");

        // The retry is already durable; a fault in the evaluator must not hold it back.
        expect(chat).toHaveBeenCalledTimes(2);

        // And the evaluation is still owed on the next wake.
        failing = false;
        clock += MINUTE;

        await expect(runner.poll()).resolves.toBeDefined();
    });

    it("sends to a chat channel for a rule name that cannot be percent-encoded", async () => {
        expect.assertions(3);

        const { chat, notify } = notifyFake();
        // A lone surrogate is a valid JS string and makes `encodeURIComponent` throw; only a webhook header needs the key.
        const loneSurrogate: AlertRule = { ...errorRate, name: "spike-\uD800" };
        const runner = makeRunner(definition([loneSurrogate]), notify);

        failedCalls();
        clock = T0 + MINUTE;

        await expect(runner.poll()).resolves.toBeUndefined();
        expect(chat).toHaveBeenCalledTimes(1);
        expect(readAlertDeliveries(harness.sql).every((delivery) => delivery.deliveredAt !== undefined)).toBe(true);
    });

    it("keeps a webhook idempotency key for a rule name that cannot be percent-encoded", async () => {
        expect.assertions(2);

        const { notify, webhook } = notifyFake();
        const loneSurrogate: AlertRule = { ...errorRate, name: "spike-\uD800" };
        const runner = makeRunner(definition([loneSurrogate], { pager: { kind: "webhook", url: "https://example.test/hook" } }), notify);

        failedCalls();
        clock = T0 + MINUTE;

        await expect(runner.poll()).resolves.toBeUndefined();
        // A lone surrogate keeps its own code unit, so it cannot collide with the replacement character a real U+FFFD encodes to.
        expect(webhook.mock.calls[0]?.[0].headers?.["idempotency-key"]).toBe(`shard-a:spike-%uD800:*:${String(clock)}:pager`);
    });

    it("evaluates a latency rule before the samples that armed it leave a minimum-length window", async () => {
        expect.assertions(2);

        const armed: number[] = [];
        const { chat, notify } = notifyFake();
        const latency: AlertRule = { kind: "latencyP95", minCalls: 8, name: "slow", severity: "high", thresholdMs: 500, windowMs: MINUTE };
        const runner = makeRunner(definition([latency]), notify, armed);

        await runner.poll();
        appendRequestLogRows(
            harness.sql,
            Array.from({ length: 8 }, () => buildRequestLogRow({ durationMs: 900, functionPath: "posts:list", outcome: "ok", ts: clock })),
        );
        runner.markActive();

        // The wake must land inside the window of the calls that armed it, with room for an alarm that runs late.
        expect(armed[0]! - T0).toBeLessThan(MINUTE - 5000);

        clock = armed[0]! + 500;
        await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);
    });

    it("retries an evaluation that threw on the wake the host schedules, not on the next activity", async () => {
        expect.assertions(4);

        const { chat, notify } = notifyFake();
        let failing = false;
        const runner = new AlertsRunner({
            active: () => true,
            armAt: async () => {},
            changed: () => {},
            definition: () => definition([errorRate]),
            flush: () => {},
            notify: () => notify,
            now: () => clock,
            shardKey: () => "shard-a",
            sql: () => {
                return {
                    exec: <Row>(query: string, ...parameters: unknown[]) => {
                        if (failing && query.includes("SUM(calls)")) {
                            throw new Error("transient storage error");
                        }

                        return harness.sql.exec<Row>(query, ...parameters);
                    },
                };
            },
        });

        await runner.poll();
        failedCalls();
        runner.markActive();
        failing = true;
        clock = T0 + ALERTS_TICK_INTERVAL_MS;

        await expect(runner.poll()).rejects.toThrow("transient storage error");

        // The host re-runs the tier later; with no new activity that retry must still evaluate.
        failing = false;
        clock += 30_000;

        expect(chat).not.toHaveBeenCalled();

        await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);
        await expect(runner.poll()).resolves.toBeUndefined();
    });

    it("retries a delivery whose storage read failed after the shard had gone idle, on the wake the host schedules", async () => {
        expect.assertions(4);

        const { chat, notify } = notifyFake();
        let failing = false;
        const runner = new AlertsRunner({
            active: () => true,
            armAt: async () => {},
            changed: () => {},
            definition: () => definition([errorRate]),
            flush: () => {},
            notify: () => notify,
            now: () => clock,
            shardKey: () => "shard-a",
            sql: () => {
                return {
                    exec: <Row>(query: string, ...parameters: unknown[]) => {
                        if (failing && query.includes("parked = 0 AND next_attempt_at <=")) {
                            throw new Error("transient storage error");
                        }

                        return harness.sql.exec<Row>(query, ...parameters);
                    },
                };
            },
        });

        // An idle poll memoises "nothing owed": no evaluation due, no delivery queued.
        await expect(runner.poll()).resolves.toBeUndefined();

        failedCalls();
        runner.markActive();
        failing = true;
        clock = T0 + ALERTS_TICK_INTERVAL_MS;

        // The evaluation queues the firing and clears the dirty flag; the delivery read then throws.
        await expect(runner.poll()).rejects.toThrow("transient storage error");

        failing = false;
        clock += 30_000;

        expect(chat).not.toHaveBeenCalled();

        // Nothing but the host's retry wake is left to deliver the queued firing.
        await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);
    });

    it("tells a live reader when an evaluation clears an incident without firing anything", async () => {
        expect.assertions(2);

        const { notify } = notifyFake();
        const runner = makeRunner(definition([errorRate]), notify);

        await runner.poll();
        failedCalls();
        runner.markActive();
        clock = T0 + ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        const settled = changes;

        // The failed calls age out of the window; the next activity finds the breach over.
        clock += 10 * MINUTE;
        runner.markActive();
        clock += ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        expect(readAlertStatuses()).toStrictEqual(["cleared"]);
        expect(changes).toBe(settled + 1);
    });

    it("drops a queued firing whose rule was removed before it was delivered", async () => {
        expect.assertions(3);

        const failing = notifyFake(refused);

        failedCalls();
        clock = T0 + MINUTE;
        // The firing is queued and refused once, so it waits for a retry.
        await makeRunner(definition([errorRate]), failing.notify).poll();

        const after = notifyFake();

        clock += 30_000;
        // The app was redeployed without that rule.
        await makeRunner(definition([{ kind: "issue", name: "other", severity: "low" }]), after.notify).poll();

        expect(failing.chat).toHaveBeenCalledTimes(1);
        expect(after.chat).not.toHaveBeenCalled();
        expect(readAlertDeliveries(harness.sql)[0]?.deliveredAt).toBeDefined();
    });

    it("notifies for the first error of a fresh shard, and stays silent for a backlog that predates the rule", async () => {
        expect.assertions(3);

        const { chat, notify } = notifyFake();

        // The backlog: an error logged before the rule existed on this shard.
        appendRequestLogRows(harness.sql, [
            buildRequestLogRow({ durationMs: 1, errorMessage: "old failure", functionPath: "posts:list", outcome: "error", ts: T0 - MINUTE }),
        ]);

        const runner = makeRunner(definition([issues]), notify);

        runner.register();
        clock = T0 + MINUTE;
        // The shard's first error after it started.
        appendRequestLogRows(harness.sql, [
            buildRequestLogRow({ durationMs: 1, errorMessage: "brand new failure", functionPath: "posts:create", outcome: "error", ts: clock }),
        ]);
        runner.markActive();
        clock += ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0]).toMatchObject({ text: expect.stringContaining("brand new failure") });
        expect(chat.mock.calls[0]?.[0]).not.toMatchObject({ text: expect.stringContaining("old failure") });
    });
});

describe("alerts tier on the shard alarm", () => {
    let harness: ReturnType<typeof createSqliteExec>;

    /** A `ShardDO` the way the generated subclass wires it: a `defineAlerts` definition and a notify facade. */
    class AlertingShard extends ShardDO {
        private readonly declared: AlertsDefinition | undefined;

        private readonly facade: AlertNotifyLike;

        public constructor(state: ShardDOState, declared: AlertsDefinition | undefined, facade: AlertNotifyLike) {
            super(state, {});
            this.declared = declared;
            this.facade = facade;
        }

        // eslint-disable-next-line class-methods-use-this -- override stub; RPCs never dispatch in this test
        public override handleRpc(): Promise<unknown> {
            return Promise.reject(new Error("handleRpc must not run"));
        }

        protected override alertsDefinition(): AlertsDefinition | undefined {
            return this.declared;
        }

        protected override alertNotify(): AlertNotifyLike | undefined {
            return this.facade;
        }
    }

    const stateOf = (): ShardDOState => {
        return {
            acceptWebSocket() {},
            getWebSockets() {
                return [];
            },
            storage: { sql: harness.sql as unknown as ShardDOState["storage"]["sql"] },
        };
    };

    const alertTables = (): unknown[] => harness.raw("SELECT name FROM sqlite_master WHERE name LIKE '%lunora_alert%'");

    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("evaluates the declared rules when the alarm fires and sends the firing", async () => {
        expect.assertions(2);

        const { chat, notify } = notifyFake();
        const shard = new AlertingShard(stateOf(), definition([errorRate]), notify);

        recordFunctionMetric(harness.sql, { calls: 20, durationMs: 5, errored: true, errors: 20, path: "posts:list", ts: Date.now() });
        await shard.alarm();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0]).toMatchObject({ text: expect.stringContaining("error-spike") });
    });

    it("creates no alert table on the alarm of a shard that declares no rules", async () => {
        expect.assertions(2);

        const shard = new AlertingShard(stateOf(), undefined, notifyFake().notify);

        await shard.alarm();

        expect(alertTables()).toHaveLength(0);

        const declaring = new AlertingShard(stateOf(), definition([errorRate]), notifyFake().notify);

        await declaring.alarm();

        expect(alertTables().length).toBeGreaterThan(0);
    });
});
