import type { AlertRule, AlertsDefinition } from "@lunora/observability";
import {
    ALERT_ISSUE_FIRINGS_PER_TICK,
    appendRequestLogRows,
    buildRequestLogRow,
    readAlertDeliveries,
    requeueParkedAlertDeliveries,
} from "@lunora/observability";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertNotifyLike, AlertNotifyReceipt, AlertsRunner } from "../src/alerts-runner";
import { ALERTS_CHAT_TEXT_MAX, ALERTS_DELIVERY_BUDGET_MS, ALERTS_SEND_TIMEOUT_MS, ALERTS_TICK_INTERVAL_MS, clipChatText } from "../src/alerts-runner";
import { definition, errorRate, issues, MINUTE, notifyFake, ok, refused, RunnerRig, T0 } from "./_helpers/alerts-runner-rig";

describe("alerts alarm tier delivery", () => {
    const rig = new RunnerRig();

    beforeEach(() => {
        rig.open();
    });

    afterEach(() => {
        rig.close();
    });

    const { failedCalls, makeRunner } = rig;

    describe("an Issue that is a burst or long", () => {
        const logErrors = (messages: string[]): void => {
            appendRequestLogRows(
                rig.harness.sql,
                messages.map((errorMessage) =>
                    buildRequestLogRow({ durationMs: 1, errorMessage, functionPath: "posts:list", outcome: "error", ts: T0 + 1000 }),
                ),
            );
        };

        it("sends at most the per-tick bound of new Issues for a rule and the rest on the next tick without new activity", async () => {
            expect.assertions(6);

            const { chat, notify } = notifyFake();
            const runner = makeRunner(definition([issues]), notify);
            const total = ALERT_ISSUE_FIRINGS_PER_TICK + 5;

            runner.register();
            // Letters, not digits, so each error keeps its own issue hash.
            logErrors(Array.from({ length: total }, (_, index) => `Unknown product ${String.fromCodePoint(97 + index)}`));
            rig.clock = T0 + MINUTE;

            const wake = await runner.poll();

            // Every Issue is recorded at once; only the bound's worth is sent.
            expect(readAlertDeliveries(rig.harness.sql)).toHaveLength(total);
            expect(chat).toHaveBeenCalledTimes(ALERT_ISSUE_FIRINGS_PER_TICK);
            // Nothing marked the shard active since: the rest is due in the outbox, and the runner wakes for it.
            expect(wake).toBe(rig.clock + ALERTS_TICK_INTERVAL_MS);

            rig.clock = wake!;

            const next = await runner.poll();

            expect(readAlertDeliveries(rig.harness.sql)).toHaveLength(total);
            expect(chat).toHaveBeenCalledTimes(total);
            expect(next).toBeUndefined();
        });

        it("cuts the chat text under the smallest service limit and sends a webhook the whole detail", async () => {
            expect.assertions(4);

            const { chat, notify, webhook } = notifyFake();
            const runner = makeRunner(definition([issues], { ops: { kind: "chat" }, pager: { kind: "webhook" } }), notify);

            runner.register();
            logErrors([`Unknown product ${"boom ".repeat(600)}`]);
            rig.clock = T0 + MINUTE;
            await runner.poll();

            const text = chat.mock.calls[0]?.[0].text ?? "";
            const body = webhook.mock.calls[0]?.[0].body as { detail: string };

            expect(text.length).toBeLessThanOrEqual(ALERTS_CHAT_TEXT_MAX);
            expect(text.endsWith("…")).toBe(true);
            expect(body.detail.length).toBeGreaterThan(ALERTS_CHAT_TEXT_MAX);
            expect(readAlertDeliveries(rig.harness.sql)[0]?.deliveredAt).toBeDefined();
        });

        it("never cuts a surrogate pair in half when it clips", () => {
            expect.assertions(3);

            const clipped = clipChatText(`${"a".repeat(ALERTS_CHAT_TEXT_MAX - 2)}😀😀`);

            expect(clipped).toBe(`${"a".repeat(ALERTS_CHAT_TEXT_MAX - 2)}…`);
            expect(clipChatText("short")).toBe("short");
            expect(clipChatText("a".repeat(ALERTS_CHAT_TEXT_MAX))).toHaveLength(ALERTS_CHAT_TEXT_MAX);
        });
    });

    describe("a slow sink", () => {
        /** Letters, not digits, so each error keeps its own issue hash. */
        const LETTERS = Array.from({ length: ALERT_ISSUE_FIRINGS_PER_TICK }, (_, index) => String.fromCodePoint(97 + index));

        /** Two rules, because one has at most {@link ALERT_ISSUE_FIRINGS_PER_TICK} firings fall due per tick. */
        const twoIssueRules: AlertRule[] = [issues, { ...issues, name: "new-errors-b" }];

        /** Ten distinct errors after the rules' baseline, so the first tick queues twenty firings, ten per rule, all due at once. */
        const twentyNewErrors = (runner: AlertsRunner): void => {
            runner.register();
            appendRequestLogRows(
                rig.harness.sql,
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
            rig.clock = T0 + MINUTE;
        };

        /**
         * Run a tick whose sends never settle on their own: only the injected rig.timers end them, so fire those
         * in time order, moving the injected rig.clock to each, until the tick returns.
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

                const [next] = rig.timers.toSorted((left, right) => left.at - right.at);

                if (!outcome.done) {
                    if (next === undefined) {
                        throw new Error("the tick waits on a send that no timer will release");
                    }

                    rig.timers = rig.timers.filter((candidate) => candidate !== next);
                    rig.clock = Math.max(rig.clock, next.at);
                    next.fire();
                }
            }

            return settled;
        };

        it("never spends more than the tick budget, leaves the rows it did not start untouched, and asks to be woken for them", async () => {
            expect.assertions(6);

            const chat = vi.fn<AlertNotifyLike["chat"]>(() => new Promise<AlertNotifyReceipt>(() => {}));
            const webhook = vi.fn<AlertNotifyLike["webhook"]>(() => new Promise<AlertNotifyReceipt>(() => {}));
            const runner = makeRunner(definition(twoIssueRules, { ops: { kind: "chat" }, pager: { kind: "webhook" } }), { chat, webhook });

            twentyNewErrors(runner);

            const startedAt = rig.clock;
            const wake = await driveTick(runner.poll());
            const deliveries = readAlertDeliveries(rig.harness.sql);

            expect(deliveries).toHaveLength(20);
            // Both channels of a row are sent at once and both hang to the timeout, so a row costs one timeout;
            // a second row still fits the budget, a third does not.
            expect(rig.clock - startedAt).toBe(2 * ALERTS_SEND_TIMEOUT_MS);
            expect(rig.clock - startedAt).toBeLessThanOrEqual(ALERTS_DELIVERY_BUDGET_MS);
            expect([chat.mock.calls.length, webhook.mock.calls.length]).toStrictEqual([2, 2]);
            // The rows in flight failed once; every other row never started, so its retry budget is whole.
            expect(deliveries.filter((delivery) => delivery.attempts === 0 && delivery.state === "pending")).toHaveLength(18);
            // They are due now: the alarm is re-armed for them rather than left for the next activity.
            expect(wake).toBeLessThanOrEqual(rig.clock);
        });

        it("cuts a send off at its own timeout without holding back the rows after it", async () => {
            expect.assertions(5);

            const chat = vi.fn<AlertNotifyLike["chat"]>(async () => ok).mockImplementationOnce(() => new Promise<AlertNotifyReceipt>(() => {}));
            const runner = makeRunner(definition(twoIssueRules), { chat, webhook: vi.fn<AlertNotifyLike["webhook"]>(async () => ok) });

            twentyNewErrors(runner);

            const startedAt = rig.clock;

            await driveTick(runner.poll());

            const [first, ...rest] = readAlertDeliveries(rig.harness.sql).toSorted((left, right) => left.seq - right.seq);

            expect(rig.clock - startedAt).toBe(ALERTS_SEND_TIMEOUT_MS);
            expect(first).toMatchObject({ attempts: 1, lastError: expect.stringContaining("timed out"), state: "pending" });
            expect(first?.deliveredAt).toBeUndefined();
            expect(rest.every((delivery) => delivery.deliveredAt !== undefined)).toBe(true);
            // Every send that finished in time cancelled its timer.
            expect(rig.timers).toHaveLength(0);
        });

        it("cancels the request of a send that ran out of time, and only that one, so a late sink is not told twice", async () => {
            expect.assertions(4);

            const chat = vi.fn<AlertNotifyLike["chat"]>(async () => ok).mockImplementationOnce(() => new Promise<AlertNotifyReceipt>(() => {}));
            const webhook = vi.fn<AlertNotifyLike["webhook"]>(async () => ok);
            const runner = makeRunner(definition(twoIssueRules, { ops: { kind: "chat" }, pager: { kind: "webhook" } }), { chat, webhook });

            twentyNewErrors(runner);
            await driveTick(runner.poll());

            const [hung] = chat.mock.calls;

            // The first chat send hung: its request is cancelled when its time ran out, so it cannot land after the retry.
            expect(hung?.[0].signal?.aborted).toBe(true);
            // The webhook channel of the same firing answered in time and was left alone.
            expect(webhook.mock.calls[0]?.[0].signal?.aborted).toBe(false);
            // Every send that finished in time keeps a live signal.
            expect(chat.mock.calls.slice(1).every(([payload]) => payload.signal?.aborted === false)).toBe(true);
            expect(readAlertDeliveries(rig.harness.sql).filter((delivery) => delivery.state === "delivered")).toHaveLength(19);
        });

        it("gives every channel of a rule its whole timeout, so a rule with several slow-but-healthy channels is sent once", async () => {
            expect.assertions(3);

            const slow = (): Promise<AlertNotifyReceipt> =>
                new Promise<AlertNotifyReceipt>((resolve) => {
                    rig.timers.push({
                        at: rig.clock + 2000,
                        fire: () => {
                            resolve(ok);
                        },
                    });
                });
            const chat = vi.fn<AlertNotifyLike["chat"]>(slow);
            const webhook = vi.fn<AlertNotifyLike["webhook"]>(slow);
            const runner = makeRunner(
                definition(twoIssueRules, {
                    ops: { kind: "chat" },
                    pager: { kind: "webhook" },
                    status: { kind: "webhook", url: "https://example.test/status" },
                }),
                { chat, webhook },
            );

            twentyNewErrors(runner);

            let wake: number | undefined;

            do {
                // eslint-disable-next-line no-await-in-loop -- each tick starts from the clock the last one ended at
                wake = await driveTick(runner.poll());
            } while (wake !== undefined);

            const deliveries = readAlertDeliveries(rig.harness.sql);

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
                        rig.timers.push({
                            at: rig.clock + 400,
                            fire: () => {
                                resolve(ok);
                            },
                        });
                    }),
            );
            const runner = makeRunner(definition(twoIssueRules), { chat, webhook: vi.fn<AlertNotifyLike["webhook"]>(async () => ok) });

            twentyNewErrors(runner);

            const durations: number[] = [];
            let wake: number | undefined;

            do {
                const startedAt = rig.clock;

                // eslint-disable-next-line no-await-in-loop -- each tick starts from the clock the last one ended at
                wake = await driveTick(runner.poll());
                durations.push(rig.clock - startedAt);
            } while (wake !== undefined && durations.length < 10);

            const deliveries = readAlertDeliveries(rig.harness.sql);

            // A row begun with too little budget left would have been cut off at a fraction of its 400 ms, spent
            // an attempt and been sent again: every firing goes out once, with no attempt that did not deliver.
            expect(chat).toHaveBeenCalledTimes(20);
            expect(deliveries.every((delivery) => delivery.attempts === 1 && delivery.deliveredAt !== undefined)).toBe(true);
            expect(durations.length).toBeGreaterThan(1);
            expect(Math.max(...durations)).toBeLessThanOrEqual(ALERTS_DELIVERY_BUDGET_MS);
        });
    });

    describe("a pending firing keeps the channels it was queued for", () => {
        /** A runner whose declaration can be swapped while a firing waits in the outbox, with a first channel that refuses it. */
        const pendingThrough = async (first: AlertsDefinition) => {
            let current = first;
            const chat = vi.fn<AlertNotifyLike["chat"]>(async () => refused);
            const webhook = vi.fn<AlertNotifyLike["webhook"]>(async () => ok);
            const runner = makeRunner(() => current, { chat, webhook });

            failedCalls();
            rig.clock = T0 + MINUTE;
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
                    rig.clock += 30_000;

                    return runner.poll();
                },
                runner,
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
            expect(JSON.stringify(readAlertDeliveries(rig.harness.sql))).not.toContain("example.test");
        });

        it("does not send an earlier incident to a channel repointed after it", async () => {
            expect.assertions(2);

            const { chat, redeclare, retry } = await pendingThrough(definition([errorRate], { ops: { kind: "chat", to: "#ops" } }));

            redeclare(definition([errorRate], { ops: { kind: "chat", to: "#interns" } }));
            await retry();

            expect(chat).not.toHaveBeenCalled();
            // Nothing was sent, so the row must not read as delivered: it is closed for a person to requeue.
            expect(readAlertDeliveries(rig.harness.sql)[0]).toMatchObject({ state: "undeliverable" });
        });

        it("records a firing whose every channel was removed as undeliverable, never as delivered", async () => {
            expect.assertions(4);

            const { chat, redeclare, retry, webhook } = await pendingThrough(definition([errorRate], { ops: { kind: "chat" } }));

            redeclare(definition([errorRate], { pager: { kind: "webhook", url: "https://example.test/new" } }));
            await retry();

            const [row] = readAlertDeliveries(rig.harness.sql);

            expect(chat).not.toHaveBeenCalled();
            expect(webhook).not.toHaveBeenCalled();
            expect(row?.deliveredAt).toBeUndefined();
            expect(row).toMatchObject({ state: "undeliverable" });
        });

        it("records a firing of a rule that routes to no channel as undeliverable", async () => {
            expect.assertions(3);

            const { chat, notify } = notifyFake();
            const runner = makeRunner(definition([{ ...errorRate, channels: [] }]), notify);

            failedCalls();
            rig.clock = T0 + MINUTE;
            await runner.poll();

            const [row] = readAlertDeliveries(rig.harness.sql);

            expect(chat).not.toHaveBeenCalled();
            expect(row?.deliveredAt).toBeUndefined();
            expect(row).toMatchObject({ state: "undeliverable" });
        });

        it("closes a firing with no recipient as undeliverable even when the app has no notify module, spending no attempt", async () => {
            expect.assertions(3);

            const runner = makeRunner(definition([{ ...errorRate, channels: [] }]), undefined);

            failedCalls();
            rig.clock = T0 + MINUTE;
            await runner.poll();

            const [row] = readAlertDeliveries(rig.harness.sql);

            expect(row).toMatchObject({ attempts: 0, state: "undeliverable" });
            expect(row?.deliveredAt).toBeUndefined();
            expect(row?.lastError).toMatch(/no channel/u);
        });

        it("keeps retrying a firing that has a recipient while the app has no notify module", async () => {
            expect.assertions(2);

            const runner = makeRunner(definition([errorRate]), undefined);

            failedCalls();
            rig.clock = T0 + MINUTE;
            await runner.poll();

            const [row] = readAlertDeliveries(rig.harness.sql);

            expect(row).toMatchObject({ attempts: 1, state: "pending" });
            expect(row?.lastError).toMatch(/notify\.ts/u);
        });

        it("tells a live reader when a firing turned out to have no recipient", async () => {
            expect.assertions(1);

            const { redeclare, retry } = await pendingThrough(definition([errorRate], { ops: { kind: "chat", to: "#ops" } }));

            redeclare(definition([errorRate], { ops: { kind: "chat", to: "#interns" } }));

            const before = rig.changes;

            await retry();

            expect(rig.changes).toBeGreaterThan(before);
        });

        it("sends an undeliverable firing to the channel now declared once a person requeues it", async () => {
            expect.assertions(4);

            const { chat, redeclare, retry, runner } = await pendingThrough(definition([errorRate], { ops: { kind: "chat", to: "#ops" } }));

            redeclare(definition([errorRate], { ops: { kind: "chat", to: "#interns" } }));
            await retry();

            expect(readAlertDeliveries(rig.harness.sql)[0]).toMatchObject({ state: "undeliverable" });

            chat.mockResolvedValue(ok);
            rig.clock += MINUTE;

            expect(requeueParkedAlertDeliveries(rig.harness.sql, rig.clock)).toBe(1);

            runner.outboxChanged();
            await runner.poll();

            expect(chat).toHaveBeenCalledWith(expect.objectContaining({ to: "#interns" }));
            expect(readAlertDeliveries(rig.harness.sql)[0]).toMatchObject({ state: "delivered" });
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
            rig.clock = T0 + MINUTE;
            await runner.poll();

            expect(webhook.mock.calls[0]?.[0].body).not.toHaveProperty("channels");
        });
    });

    it("sends a webhook channel with an idempotency key", async () => {
        expect.assertions(2);

        const { notify, webhook } = notifyFake();
        const runner = makeRunner(definition([errorRate], { pager: { kind: "webhook", url: "https://example.test/hook" } }), notify);

        failedCalls();
        rig.clock = T0 + MINUTE;
        await runner.poll();

        expect(webhook).toHaveBeenCalledTimes(1);
        expect(webhook.mock.calls[0]?.[0]).toMatchObject({
            body: { ruleName: "error-spike", shard: "shard-a" },
            headers: { "idempotency-key": `shard-a:error-spike:*:${String(rig.clock)}:pager` },
            url: "https://example.test/hook",
        });
    });

    it("never lets a webhook channel that names its own url inherit the notify config's default headers", async () => {
        expect.assertions(3);

        const { notify, webhook } = notifyFake();
        const runner = makeRunner(definition([errorRate], { pager: { kind: "webhook", url: "https://example.test/hook" } }), notify);

        failedCalls();
        rig.clock = T0 + MINUTE;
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
        rig.clock = T0 + MINUTE;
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
        rig.clock = T0 + MINUTE;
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
        rig.clock = T0 + MINUTE;
        await runner.poll();

        const key = webhook.mock.calls[0]?.[0].headers?.["idempotency-key"] ?? "";

        expect(webhook).toHaveBeenCalledTimes(1);
        // `new Headers()` rejects a value above U+00FF, which would fail every attempt for the rule.
        expect(key).toMatch(/^[\u0020-\u00FF]*$/u);
        expect(key).toBe(`shard-a:latency-%F0%9F%94%A5:*:${String(rig.clock)}:pager`);
    });

    it("sends to a chat channel for a rule name that cannot be percent-encoded", async () => {
        expect.assertions(3);

        const { chat, notify } = notifyFake();
        // A lone surrogate is a valid JS string and makes `encodeURIComponent` throw; only a webhook header needs the key.
        const loneSurrogate: AlertRule = { ...errorRate, name: "spike-\uD800" };
        const runner = makeRunner(definition([loneSurrogate]), notify);

        failedCalls();
        rig.clock = T0 + MINUTE;

        await expect(runner.poll()).resolves.toBeUndefined();
        expect(chat).toHaveBeenCalledTimes(1);
        expect(readAlertDeliveries(rig.harness.sql).every((delivery) => delivery.deliveredAt !== undefined)).toBe(true);
    });

    it("keeps a webhook idempotency key for a rule name that cannot be percent-encoded", async () => {
        expect.assertions(2);

        const { notify, webhook } = notifyFake();
        const loneSurrogate: AlertRule = { ...errorRate, name: "spike-\uD800" };
        const runner = makeRunner(definition([loneSurrogate], { pager: { kind: "webhook", url: "https://example.test/hook" } }), notify);

        failedCalls();
        rig.clock = T0 + MINUTE;

        await expect(runner.poll()).resolves.toBeUndefined();
        // A lone surrogate keeps its own code unit, so it cannot collide with the replacement character a real U+FFFD encodes to.
        expect(webhook.mock.calls[0]?.[0].headers?.["idempotency-key"]).toBe(`shard-a:spike-%uD800:*:${String(rig.clock)}:pager`);
    });
});
