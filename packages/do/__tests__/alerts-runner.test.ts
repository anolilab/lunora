import type { AlertRule, AlertsDefinition } from "@lunora/observability";
import { appendRequestLogRows, buildRequestLogRow, defineAlerts, readAlertDeliveries, recordFunctionMetric } from "@lunora/observability";
import type { SqlExec } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertNotifyLike, AlertNotifyReceipt } from "../src/alerts-runner";
import { ALERTS_DELIVERY_BUDGET_MS, ALERTS_SEND_TIMEOUT_MS, ALERTS_TICK_INTERVAL_MS, AlertsRunner } from "../src/alerts-runner";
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

    /** The timers the runner started and has neither seen fire nor cancelled; the test fires them in time order. */
    let timers: { at: number; fire: () => void }[];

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
            startTimer: (ms, fire) => {
                const timer = { at: clock + ms, fire };

                timers.push(timer);

                return () => {
                    timers = timers.filter((candidate) => candidate !== timer);
                };
            },
        });

    const failedCalls = (path = "posts:list"): void => {
        recordFunctionMetric(harness.sql, { calls: 20, durationMs: 5, errored: true, errors: 20, path, ts: clock });
    };

    beforeEach(() => {
        harness = createSqliteExec();
        clock = T0;
        changes = 0;
        statements = [];
        timers = [];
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

    it("asks the chat service for plain text, so alert text is never parsed as markup", async () => {
        expect.assertions(1);

        const { chat, notify } = notifyFake();
        const runner = makeRunner(definition([errorRate]), notify);

        failedCalls();
        clock = T0 + MINUTE;
        await runner.poll();

        expect(chat.mock.calls[0]?.[0]).toMatchObject({ plainText: true });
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

    describe("a slow sink", () => {
        /** `a` to `t`: letters, not digits, so each error keeps its own issue hash. */
        const LETTERS = Array.from({ length: 20 }, (_, index) => String.fromCodePoint(97 + index));

        /** Twenty distinct errors after the rule's baseline, so the first tick queues twenty firings. */
        const twentyNewErrors = (runner: AlertsRunner): void => {
            runner.register();
            appendRequestLogRows(
                harness.sql,
                LETTERS.map((letter) =>
                    buildRequestLogRow({
                        durationMs: 1,
                        errorMessage: `failure in ${letter}`,
                        functionPath: `posts:fn${letter}`,
                        outcome: "error",
                        ts: T0 + 1000,
                    }),
                ),
            );
            clock = T0 + MINUTE;
        };

        /**
         * Run a tick whose sends never settle on their own: only the injected timers end them, so fire those
         * in time order, moving the injected clock to each, until the tick returns.
         */
        const driveTick = async (tick: Promise<number | undefined>): Promise<number | undefined> => {
            const outcome: { done: boolean } = { done: false };
            const settled = tick.then((wake) => {
                outcome.done = true;

                return wake;
            });

            while (!outcome.done) {
                // One turn of the event loop, so every settled promise has run its continuation.
                // eslint-disable-next-line no-await-in-loop -- each timer is fired only after the tick has reacted to the last one
                await new Promise<void>((resolve) => {
                    setImmediate(resolve);
                });

                const [next] = timers.toSorted((left, right) => left.at - right.at);

                if (!outcome.done) {
                    if (next === undefined) {
                        throw new Error("the tick waits on a send that no timer will release");
                    }

                    timers = timers.filter((candidate) => candidate !== next);
                    clock = Math.max(clock, next.at);
                    next.fire();
                }
            }

            return settled;
        };

        it("never spends more than the tick budget, leaves the rows it did not start untouched, and asks to be woken for them", async () => {
            expect.assertions(6);

            const chat = vi.fn<AlertNotifyLike["chat"]>(() => new Promise<AlertNotifyReceipt>(() => {}));
            const webhook = vi.fn<AlertNotifyLike["webhook"]>(() => new Promise<AlertNotifyReceipt>(() => {}));
            const runner = makeRunner(definition([issues], { ops: { kind: "chat" }, pager: { kind: "webhook" } }), { chat, webhook });

            twentyNewErrors(runner);

            const startedAt = clock;
            const wake = await driveTick(runner.poll());
            const deliveries = readAlertDeliveries(harness.sql);

            expect(deliveries).toHaveLength(20);
            // Both channels of a row are sent at once and both hang to the timeout, so a row costs one timeout;
            // a second row still fits the budget, a third does not.
            expect(clock - startedAt).toBe(2 * ALERTS_SEND_TIMEOUT_MS);
            expect(clock - startedAt).toBeLessThanOrEqual(ALERTS_DELIVERY_BUDGET_MS);
            expect([chat.mock.calls.length, webhook.mock.calls.length]).toStrictEqual([2, 2]);
            // The rows in flight failed once; every other row never started, so its retry budget is whole.
            expect(deliveries.filter((delivery) => delivery.attempts === 0 && !delivery.parked)).toHaveLength(18);
            // They are due now: the alarm is re-armed for them rather than left for the next activity.
            expect(wake).toBeLessThanOrEqual(clock);
        });

        it("cuts a send off at its own timeout without holding back the rows after it", async () => {
            expect.assertions(5);

            const chat = vi.fn<AlertNotifyLike["chat"]>(async () => ok).mockImplementationOnce(() => new Promise<AlertNotifyReceipt>(() => {}));
            const runner = makeRunner(definition([issues]), { chat, webhook: vi.fn<AlertNotifyLike["webhook"]>(async () => ok) });

            twentyNewErrors(runner);

            const startedAt = clock;

            await driveTick(runner.poll());

            const [first, ...rest] = readAlertDeliveries(harness.sql).toSorted((left, right) => left.seq - right.seq);

            expect(clock - startedAt).toBe(ALERTS_SEND_TIMEOUT_MS);
            expect(first).toMatchObject({ attempts: 1, lastError: expect.stringContaining("timed out"), parked: false });
            expect(first?.deliveredAt).toBeUndefined();
            expect(rest.every((delivery) => delivery.deliveredAt !== undefined)).toBe(true);
            // Every send that finished in time cancelled its timer.
            expect(timers).toHaveLength(0);
        });

        it("gives every channel of a rule its whole timeout, so a rule with several slow-but-healthy channels is sent once", async () => {
            expect.assertions(3);

            const slow = (): Promise<AlertNotifyReceipt> =>
                new Promise<AlertNotifyReceipt>((resolve) => {
                    timers.push({
                        at: clock + 2000,
                        fire: () => {
                            resolve(ok);
                        },
                    });
                });
            const chat = vi.fn<AlertNotifyLike["chat"]>(slow);
            const webhook = vi.fn<AlertNotifyLike["webhook"]>(slow);
            const runner = makeRunner(
                definition([issues], { ops: { kind: "chat" }, pager: { kind: "webhook" }, status: { kind: "webhook", url: "https://example.test/status" } }),
                { chat, webhook },
            );

            twentyNewErrors(runner);

            let wake: number | undefined;

            do {
                // eslint-disable-next-line no-await-in-loop -- each tick starts from the clock the last one ended at
                wake = await driveTick(runner.poll());
            } while (wake !== undefined);

            const deliveries = readAlertDeliveries(harness.sql);

            // Three channels at 2 s each, one after the other, would have run the last one out of time and spent an attempt.
            expect(deliveries.every((delivery) => delivery.attempts === 1 && delivery.deliveredAt !== undefined)).toBe(true);
            expect(chat).toHaveBeenCalledTimes(20);
            expect(webhook).toHaveBeenCalledTimes(40);
        });

        it("sends every firing of a backlog exactly once through a healthy sink that takes 400 ms", async () => {
            expect.assertions(4);

            // A send that settles after 400 ms of the injected clock, as a real endpoint does.
            const chat = vi.fn<AlertNotifyLike["chat"]>(
                async () =>
                    new Promise<AlertNotifyReceipt>((resolve) => {
                        timers.push({
                            at: clock + 400,
                            fire: () => {
                                resolve(ok);
                            },
                        });
                    }),
            );
            const runner = makeRunner(definition([issues]), { chat, webhook: vi.fn<AlertNotifyLike["webhook"]>(async () => ok) });

            twentyNewErrors(runner);

            const durations: number[] = [];
            let wake: number | undefined;

            do {
                const startedAt = clock;

                // eslint-disable-next-line no-await-in-loop -- each tick starts from the clock the last one ended at
                wake = await driveTick(runner.poll());
                durations.push(clock - startedAt);
            } while (wake !== undefined && durations.length < 10);

            const deliveries = readAlertDeliveries(harness.sql);

            // A row begun with too little budget left would have been cut off at a fraction of its 400 ms, spent
            // an attempt and been sent again: every firing goes out once, with no attempt that did not deliver.
            expect(chat).toHaveBeenCalledTimes(20);
            expect(deliveries.every((delivery) => delivery.attempts === 1 && delivery.deliveredAt !== undefined)).toBe(true);
            expect(durations.length).toBeGreaterThan(1);
            expect(Math.max(...durations)).toBeLessThanOrEqual(ALERTS_DELIVERY_BUDGET_MS);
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

    it("drops a queued firing whose rule was removed before it was delivered", async () => {
        expect.assertions(3);

        const failing = notifyFake(refused);

        failedCalls();
        clock = T0 + MINUTE;
        // The firing is queued and refused once, so it waits for a retry.
        await makeRunner(definition([errorRate]), failing.notify).poll();

        const after = notifyFake();

        clock += 30_000;

        // The app was redeployed without that rule: the new instance closes it as it starts.
        const redeployed = makeRunner(definition([{ kind: "issue", name: "other", severity: "low" }]), after.notify);

        redeployed.register();
        await redeployed.poll();

        expect(failing.chat).toHaveBeenCalledTimes(1);
        expect(after.chat).not.toHaveBeenCalled();
        // Closed as dropped, not marked delivered: the record says it was never sent.
        expect(readAlertDeliveries(harness.sql)[0]).toMatchObject({ dropped: true });
    });

    it("does not send, and does not mark delivered, a firing whose rule is gone when the shard did not close it at start", async () => {
        expect.assertions(3);

        const failing = notifyFake(refused);

        failedCalls();
        clock = T0 + MINUTE;
        await makeRunner(definition([errorRate]), failing.notify).poll();

        const after = notifyFake();

        clock += 30_000;
        // No `register()`: the start-up pass that would have closed the firing did not run.
        await makeRunner(definition([{ kind: "issue", name: "other", severity: "low" }]), after.notify).poll();

        expect(after.chat).not.toHaveBeenCalled();
        expect(readAlertDeliveries(harness.sql)[0]?.deliveredAt).toBeUndefined();
        expect(readAlertDeliveries(harness.sql)[0]?.lastError).toContain("no longer declared");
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
