import type { AlertRule } from "@lunora/observability";
import { appendRequestLogRows, buildRequestLogRow, readAlertDeliveries, readAlertStates } from "@lunora/observability";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertNotifyLike } from "../src/alerts-runner";
import { ALERTS_TICK_INTERVAL_MS } from "../src/alerts-runner";
import { definition, errorRate, issues, MINUTE, notifyFake, ok, refused, RunnerRig, T0 } from "./_helpers/alerts-runner-rig";

describe("alerts alarm tier", () => {
    const rig = new RunnerRig();

    beforeEach(() => {
        rig.open();
    });

    afterEach(() => {
        rig.close();
    });

    const { failedCalls, makeRunner, readAlertStatuses } = rig;

    it("tells a live reader only when a tick fired or attempted something", async () => {
        expect.assertions(3);

        const { notify } = notifyFake();
        const runner = makeRunner(definition([errorRate]), notify);

        // The instance's first tick finds nothing to fire or send.
        await runner.poll();

        expect(rig.changes).toBe(0);

        failedCalls();
        runner.markActive();
        rig.clock = T0 + ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        // One change for the firing and one for its delivery attempt.
        expect(rig.changes).toBe(2);

        const settled = rig.changes;

        rig.clock += 10 * MINUTE;
        await runner.poll();

        expect(rig.changes).toBe(settled);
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
        rig.clock = T0 + MINUTE;

        const first = runner.poll();

        // Another tier's wake lands while the first tick awaits the channel.
        await expect(runner.poll()).resolves.toBeUndefined();

        release();
        await first;

        expect(chat).toHaveBeenCalledTimes(1);
        expect(readAlertDeliveries(rig.harness.sql)[0]?.deliveredAt).toBe(rig.clock);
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
        rig.clock = T0 + ALERTS_TICK_INTERVAL_MS + ALERTS_TICK_INTERVAL_MS / 2;
        runner.markActive();

        expect(armed).toStrictEqual([T0 + ALERTS_TICK_INTERVAL_MS]);

        rig.clock = T0 + 2 * ALERTS_TICK_INTERVAL_MS;
        runner.markActive();

        expect(armed).toStrictEqual([T0 + ALERTS_TICK_INTERVAL_MS, rig.clock + ALERTS_TICK_INTERVAL_MS]);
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

        rig.clock = T0 + ALERTS_TICK_INTERVAL_MS;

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
        rig.clock = T0 + MINUTE;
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
        expect(rig.statements).toHaveLength(0);

        const runner = makeRunner(definition([errorRate]), notify, armed);

        // The first tick of an instance evaluates once (the dirty flag does not survive an eviction)...
        await expect(runner.poll()).resolves.toBeUndefined();

        rig.statements = [];
        rig.clock = T0 + 10 * MINUTE;

        // ...after which a tick with no activity and nothing queued touches no storage at all.
        await expect(runner.poll()).resolves.toBeUndefined();

        expect(rig.statements).toHaveLength(0);
    });

    it("retries a send the channel refused with backoff, then parks it", async () => {
        expect.assertions(5);

        const { chat, notify } = notifyFake(refused);
        const runner = makeRunner(definition([errorRate]), notify);

        failedCalls();
        rig.clock = T0 + MINUTE;

        // A failed receipt is not a thrown error, so a naive sender would mark it delivered.
        const firstWake = await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(firstWake).toBe(rig.clock + 30_000);

        let wake = firstWake;

        for (let attempt = 2; attempt <= 8; attempt += 1) {
            rig.clock = wake!;
            // eslint-disable-next-line no-await-in-loop -- each tick depends on the wake the previous one asked for
            wake = await runner.poll();
        }

        expect(chat).toHaveBeenCalledTimes(8);
        expect(wake).toBeUndefined();
        expect(readAlertDeliveries(rig.harness.sql)[0]).toMatchObject({ attempts: 8, lastError: expect.stringContaining("HTTP 503"), state: "parked" });
    });

    it("still delivers what is already queued while evaluation keeps failing, and reports the failure", async () => {
        expect.assertions(4);

        const { chat, notify } = notifyFake(refused);
        const runner = makeRunner(definition([errorRate]), notify);

        await runner.poll();
        failedCalls();
        runner.markActive();
        rig.clock = T0 + ALERTS_TICK_INTERVAL_MS;
        // The firing is queued and its first send is refused, so a retry is owed.
        await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);

        rig.fault = /SUM\(calls\)/u;
        runner.markActive();
        rig.clock += 24 * 60 * MINUTE;

        await expect(runner.poll()).rejects.toThrow("storage fault");

        // The retry is already durable; a fault in the evaluator must not hold it back.
        expect(chat).toHaveBeenCalledTimes(2);

        // And the evaluation is still owed on the next wake.
        rig.fault = undefined;
        rig.clock += MINUTE;

        await expect(runner.poll()).resolves.toBeDefined();
    });

    it("evaluates a latency rule before the samples that armed it leave a minimum-length window", async () => {
        expect.assertions(2);

        const armed: number[] = [];
        const { chat, notify } = notifyFake();
        const latency: AlertRule = { kind: "latencyP95", minCalls: 8, name: "slow", severity: "high", thresholdMs: 500, windowMs: MINUTE };
        const runner = makeRunner(definition([latency]), notify, armed);

        await runner.poll();
        appendRequestLogRows(
            rig.harness.sql,
            Array.from({ length: 8 }, () => buildRequestLogRow({ durationMs: 900, functionPath: "posts:list", outcome: "ok", ts: rig.clock })),
        );
        runner.markActive();

        // The wake must land inside the window of the calls that armed it, with room for an alarm that runs late.
        expect(armed[0]! - T0).toBeLessThan(MINUTE - 5000);

        rig.clock = armed[0]! + 500;
        await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);
    });

    it("retries an evaluation that threw on the wake the host schedules, not on the next activity", async () => {
        expect.assertions(4);

        const { chat, notify } = notifyFake();
        const runner = makeRunner(definition([errorRate]), notify);

        await runner.poll();
        failedCalls();
        runner.markActive();
        rig.fault = /SUM\(calls\)/u;
        rig.clock = T0 + ALERTS_TICK_INTERVAL_MS;

        await expect(runner.poll()).rejects.toThrow("storage fault");

        // The host re-runs the tier later; with no new activity that retry must still evaluate.
        rig.fault = undefined;
        rig.clock += 30_000;

        expect(chat).not.toHaveBeenCalled();

        await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);
        await expect(runner.poll()).resolves.toBeUndefined();
    });

    it("retries a delivery whose storage read failed after the shard had gone idle, on the wake the host schedules", async () => {
        expect.assertions(4);

        const { chat, notify } = notifyFake();
        const runner = makeRunner(definition([errorRate]), notify);

        // An idle poll memoises "nothing owed": no evaluation due, no delivery queued.
        await expect(runner.poll()).resolves.toBeUndefined();

        failedCalls();
        runner.markActive();
        rig.fault = /parked = 0 AND next_attempt_at <=/u;
        rig.clock = T0 + ALERTS_TICK_INTERVAL_MS;

        // The evaluation queues the firing and clears the dirty flag; the delivery read then throws.
        await expect(runner.poll()).rejects.toThrow("storage fault");

        rig.fault = undefined;
        rig.clock += 30_000;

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
        rig.clock = T0 + ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        const settled = rig.changes;

        // The failed calls age out of the window; the next activity finds the breach over.
        rig.clock += 10 * MINUTE;
        runner.markActive();
        rig.clock += ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        expect(readAlertStatuses()).toStrictEqual(["cleared"]);
        expect(rig.changes).toBe(settled + 1);
    });

    it("does not tell a live reader about a tick that only recorded the Issues that predate the rule", async () => {
        expect.assertions(3);

        const { chat, notify } = notifyFake();
        const runner = makeRunner(definition([issues]), notify);

        appendRequestLogRows(rig.harness.sql, [
            buildRequestLogRow({ durationMs: 1, errorMessage: "old failure", functionPath: "posts:list", outcome: "error", ts: T0 - MINUTE }),
        ]);
        runner.register();
        runner.markActive();
        rig.clock = T0 + ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        // The baseline row exists (it is how the Issue is remembered), and no reader can see it.
        expect(rig.harness.raw(`SELECT COUNT(*) AS n FROM "__lunora_alert_state__" WHERE fired_count = 0`)).toEqual([{ n: 1 }]);
        expect(chat).not.toHaveBeenCalled();
        expect(rig.changes).toBe(0);
    });

    it("tells a live reader when an evaluation forgets a notified incident whose Issue left the log long ago", async () => {
        expect.assertions(2);

        const { notify } = notifyFake();
        const runner = makeRunner(definition([issues]), notify);

        runner.register();
        appendRequestLogRows(rig.harness.sql, [
            buildRequestLogRow({ durationMs: 1, errorMessage: "fresh failure", functionPath: "posts:list", outcome: "error", ts: T0 + 1000 }),
        ]);
        runner.markActive();
        rig.clock = T0 + ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        const settled = rig.changes;

        // The request log rolled over and the incident is past its retention: this tick forgets it and fires nothing.
        rig.harness.sql.exec(`DELETE FROM "__lunora_reqlog__"`);
        rig.clock += 31 * 24 * 60 * MINUTE;
        runner.markActive();
        rig.clock += ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        expect(readAlertStates(rig.harness.sql)).toHaveLength(0);
        expect(rig.changes).toBe(settled + 1);
    });

    it("drops a queued firing whose rule was removed before it was delivered", async () => {
        expect.assertions(3);

        const failing = notifyFake(refused);

        failedCalls();
        rig.clock = T0 + MINUTE;
        // The firing is queued and refused once, so it waits for a retry.
        await makeRunner(definition([errorRate]), failing.notify).poll();

        const after = notifyFake();

        rig.clock += 30_000;

        // The app was redeployed without that rule: the new instance closes it as it starts.
        const redeployed = makeRunner(definition([{ kind: "issue", name: "other", severity: "low" }]), after.notify);

        redeployed.register();
        await redeployed.poll();

        expect(failing.chat).toHaveBeenCalledTimes(1);
        expect(after.chat).not.toHaveBeenCalled();
        // Closed as dropped, not marked delivered: the record says it was never sent.
        expect(readAlertDeliveries(rig.harness.sql)[0]).toMatchObject({ state: "dropped" });
    });

    it("does not send, and does not mark delivered, a firing whose rule is gone when the shard did not close it at start", async () => {
        expect.assertions(3);

        const failing = notifyFake(refused);

        failedCalls();
        rig.clock = T0 + MINUTE;
        await makeRunner(definition([errorRate]), failing.notify).poll();

        const after = notifyFake();

        rig.clock += 30_000;
        // No `register()`: the start-up pass that would have closed the firing did not run.
        await makeRunner(definition([{ kind: "issue", name: "other", severity: "low" }]), after.notify).poll();

        expect(after.chat).not.toHaveBeenCalled();
        expect(readAlertDeliveries(rig.harness.sql)[0]?.deliveredAt).toBeUndefined();
        expect(readAlertDeliveries(rig.harness.sql)[0]?.lastError).toContain("no longer declared");
    });

    it("notifies for the first error of a fresh shard, and stays silent for a backlog that predates the rule", async () => {
        expect.assertions(3);

        const { chat, notify } = notifyFake();

        // The backlog: an error logged before the rule existed on this shard.
        appendRequestLogRows(rig.harness.sql, [
            buildRequestLogRow({ durationMs: 1, errorMessage: "old failure", functionPath: "posts:list", outcome: "error", ts: T0 - MINUTE }),
        ]);

        const runner = makeRunner(definition([issues]), notify);

        runner.register();
        rig.clock = T0 + MINUTE;
        // The shard's first error after it started.
        appendRequestLogRows(rig.harness.sql, [
            buildRequestLogRow({ durationMs: 1, errorMessage: "brand new failure", functionPath: "posts:create", outcome: "error", ts: rig.clock }),
        ]);
        runner.markActive();
        rig.clock += ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0]).toMatchObject({ text: expect.stringContaining("brand new failure") });
        expect(chat.mock.calls[0]?.[0]).not.toMatchObject({ text: expect.stringContaining("old failure") });
    });

    it("registers an issue rule on the next tick after the start-up registration failed, keeping the original start time", async () => {
        expect.assertions(4);

        const { chat, notify } = notifyFake();
        const runner = makeRunner(definition([issues]), notify);

        rig.fault = /INSERT OR IGNORE INTO/;

        expect(() => {
            runner.register();
        }).toThrow("storage fault");

        // Storage recovers; the shard has been serving requests, and its first error is logged before any evaluation.
        rig.fault = undefined;
        rig.clock = T0 + MINUTE;
        appendRequestLogRows(rig.harness.sql, [
            buildRequestLogRow({ durationMs: 1, errorMessage: "first failure after start", functionPath: "posts:create", outcome: "error", ts: rig.clock }),
        ]);
        runner.markActive();
        rig.clock += ALERTS_TICK_INTERVAL_MS;
        await runner.poll();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0]).toMatchObject({ text: expect.stringContaining("first failure after start") });
        expect(rig.harness.raw(`SELECT baselined_at FROM "__lunora_alert_rules__"`)).toEqual([{ baselined_at: T0 }]);
    });

    it("keeps retrying the registration on each tick while storage still fails, and does not evaluate meanwhile", async () => {
        expect.assertions(3);

        const { notify } = notifyFake();
        const runner = makeRunner(definition([issues]), notify);

        rig.fault = /INSERT OR IGNORE INTO/;

        expect(() => {
            runner.register();
        }).toThrow("storage fault");

        runner.markActive();
        rig.clock += ALERTS_TICK_INTERVAL_MS;

        // The tick reports the failure to the host, which retries it on its own schedule.
        await expect(runner.poll()).rejects.toThrow("storage fault");

        rig.fault = undefined;
        rig.clock += MINUTE;
        await runner.poll();

        expect(rig.harness.raw(`SELECT baselined_at FROM "__lunora_alert_rules__"`)).toEqual([{ baselined_at: T0 }]);
    });
});
