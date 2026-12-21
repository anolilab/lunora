import type { AlertRule } from "@lunora/observability";
import { appendRequestLogRows, buildRequestLogRow, defineAlerts, recordFunctionMetric } from "@lunora/observability";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertNotifyLike } from "../src/alerts-runner";
import { ALERTS_TICK_INTERVAL_MS } from "../src/alerts-runner";
import type { ShardDOState } from "../src/shard-do";
import { definition, notifyFake } from "./_helpers/alerts-runner-rig";
import DeclaredAlertsShard from "./_helpers/declared-alerts-shard";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The alert tier as `ShardDO` wires it: a metric flush arms the wake, the tick flushes buffered rows before
 * evaluating, and a shard registers its rules before it serves anything. The runner is covered on its own in
 * `alerts-runner.test.ts`; these pin the three lines that connect it to the shard.
 */

const T0 = 1_700_000_000_000;
const PATH = "posts:list";

const errorRate: AlertRule = { kind: "errorRate", minCalls: 10, name: "error-spike", severity: "high", threshold: 0.5, windowMs: 5 * 60_000 };
const issues: AlertRule = { kind: "issue", name: "new-errors", severity: "critical" };
const slow: AlertRule = { kind: "latencyP95", minCalls: 10, name: "slow", path: PATH, severity: "medium", thresholdMs: 500, windowMs: 5 * 60_000 };

/** The slice of the shard's private metrics collaborator a dispatch drives. */
interface MetricsLike {
    maybeFlushMetrics: () => void;
    recordFunctionCall: (path: string, durationMs: number, errorMessage?: string) => void;
}

describe("alerts tier wiring on ShardDO", () => {
    let harness: ReturnType<typeof createSqliteExec>;
    let armed: number[];
    /** How many of the next `setAlarm` calls the platform refuses. */
    let refusedArms: number;
    let chat: ReturnType<typeof vi.fn<AlertNotifyLike["chat"]>>;

    /** A `ShardDO` the way the generated subclass wires it: a `defineAlerts` definition and a notify facade. */
    class WiredShard extends DeclaredAlertsShard {
        /** What the dispatch path does after a handler returns. */
        public dispatched(errorMessage?: string): void {
            const metrics = (this as unknown as { functionMetrics: MetricsLike }).functionMetrics;

            metrics.recordFunctionCall(PATH, 5, errorMessage);
            metrics.maybeFlushMetrics();
        }

        /** What the `recordContainerEvent` admin RPC does when a container reports a crash. */
        public containerCrashed(): void {
            (this as unknown as { handleRecordContainerEvent: (args: Record<string, unknown>) => Response }).handleRecordContainerEvent({
                event: { container: "api", event: "onError", level: "error", message: "out of memory", ts: Date.now() + 1000 },
            });
        }

        /** Successful rows the dispatch path buffers and has not yet written to the request log. */
        public bufferRequestLog(durations: number[]): void {
            const buffer = (this as unknown as { pendingRequestLog: { isError: boolean; values: ReturnType<typeof buildRequestLogRow> }[] }).pendingRequestLog;

            for (const durationMs of durations) {
                buffer.push({ isError: false, values: buildRequestLogRow({ durationMs, functionPath: PATH, outcome: "ok", ts: Date.now() }) });
            }
        }
    }

    const makeShard = (rule: AlertRule): WiredShard => {
        chat = vi.fn<AlertNotifyLike["chat"]>(async () => {
            return { successful: true };
        });

        return new WiredShard(
            {
                acceptWebSocket() {},
                getWebSockets() {
                    return [];
                },
                storage: {
                    setAlarm(at: Date | number) {
                        armed.push(typeof at === "number" ? at : at.getTime());

                        if (refusedArms > 0) {
                            refusedArms -= 1;

                            return Promise.reject(new Error("alarm storage unavailable"));
                        }

                        return Promise.resolve();
                    },
                    sql: harness.sql as unknown as ShardDOState["storage"]["sql"],
                },
            },
            defineAlerts({ channels: { ops: { kind: "chat" } }, rules: [rule] }),
            {
                chat,
                webhook: vi.fn<AlertNotifyLike["webhook"]>(async () => {
                    return { successful: true };
                }),
            },
        );
    };

    beforeEach(() => {
        harness = createSqliteExec();
        armed = [];
        refusedArms = 0;
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(T0);
    });

    afterEach(() => {
        vi.useRealTimers();
        harness.close();
    });

    it("arms one wake a bucket after a metric flush, and writes buffered metrics before the tick evaluates", async () => {
        expect.assertions(3);

        const shard = makeShard(errorRate);

        await shard.start();
        await shard.alarm();

        // Nine failures, each written at once (an errored dispatch forces its flush), then one success that stays buffered.
        for (let call = 0; call < 9; call += 1) {
            shard.dispatched("boom");
        }

        shard.dispatched();

        expect(armed).toStrictEqual([T0 + ALERTS_TICK_INTERVAL_MS]);

        vi.setSystemTime(T0 + ALERTS_TICK_INTERVAL_MS);
        await shard.alarm();

        // Written rows alone hold 9 calls, under the 10-call floor; the buffered success makes the window count.
        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0].text).toContain("error-spike");
    });

    it("arms a wake for a successful call that sits in a metric batch that has not filled", async () => {
        expect.assertions(3);

        const shard = makeShard(slow);

        await shard.start();
        await shard.alarm();
        shard.bufferRequestLog(Array.from<number>({ length: 10 }).fill(900));
        // One success is far from the eight that flush a batch, and nothing else would wake the shard for it.
        shard.dispatched();

        expect(armed).toStrictEqual([T0 + ALERTS_TICK_INTERVAL_MS]);

        vi.setSystemTime(T0 + ALERTS_TICK_INTERVAL_MS);
        await shard.alarm();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0].text).toContain("Latency alert: slow");
    });

    it("arms again on the next activity after the platform refused the first arm", async () => {
        expect.assertions(2);

        const shard = makeShard(errorRate);

        await shard.start();
        await shard.alarm();

        refusedArms = 1;
        shard.dispatched("boom");
        // The refusal reaches the runner through a few chained promises; let them settle before the next activity.
        await new Promise<void>((resolve) => {
            setImmediate(resolve);
        });
        shard.dispatched("boom");

        expect(armed).toStrictEqual([T0 + ALERTS_TICK_INTERVAL_MS, T0 + ALERTS_TICK_INTERVAL_MS]);

        for (let call = 0; call < 10; call += 1) {
            shard.dispatched("boom");
        }

        vi.setSystemTime(T0 + ALERTS_TICK_INTERVAL_MS);
        await shard.alarm();

        expect(chat).toHaveBeenCalledTimes(1);
    });

    it("arms a wake when a container crash writes its error row", async () => {
        expect.assertions(3);

        const shard = makeShard(issues);

        await shard.start();
        await shard.alarm();
        shard.containerCrashed();

        expect(armed).toStrictEqual([T0 + ALERTS_TICK_INTERVAL_MS]);

        vi.setSystemTime(T0 + ALERTS_TICK_INTERVAL_MS);
        await shard.alarm();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0].text).toContain("out of memory");
    });

    it("registers the rules at start, so the first error of a fresh shard notifies", async () => {
        expect.assertions(2);

        const shard = makeShard(issues);

        await shard.start();

        // Logged after the shard started, evaluated only on the first tick a minute later.
        appendRequestLogRows(harness.sql, [
            buildRequestLogRow({ durationMs: 1, errorMessage: "first failure", functionPath: PATH, outcome: "error", ts: T0 + 30_000 }),
        ]);
        vi.setSystemTime(T0 + ALERTS_TICK_INTERVAL_MS);
        await shard.alarm();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0].text).toContain("first failure");
    });

    it("writes the buffered request log before the tick reads the latency sample", async () => {
        expect.assertions(2);

        const shard = makeShard(slow);

        await shard.start();
        await shard.alarm();
        shard.bufferRequestLog(Array.from<number>({ length: 10 }).fill(900));
        // One failed dispatch writes a metric delta, which is what arms the wake.
        shard.dispatched("boom");
        vi.setSystemTime(T0 + ALERTS_TICK_INTERVAL_MS);
        await shard.alarm();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0].text).toContain("Latency alert: slow");
    });
});

describe("alerts tier on the shard alarm", () => {
    let harness: ReturnType<typeof createSqliteExec>;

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
        const shard = new DeclaredAlertsShard(stateOf(), definition([errorRate]), notify);

        recordFunctionMetric(harness.sql, { calls: 20, durationMs: 5, errored: true, errors: 20, path: "posts:list", ts: Date.now() });
        await shard.alarm();

        expect(chat).toHaveBeenCalledTimes(1);
        expect(chat.mock.calls[0]?.[0]).toMatchObject({ text: expect.stringContaining("error-spike") });
    });

    it("creates no alert table on the alarm of a shard that declares no rules", async () => {
        expect.assertions(2);

        const shard = new DeclaredAlertsShard(stateOf(), undefined, notifyFake().notify);

        await shard.alarm();

        expect(alertTables()).toHaveLength(0);

        const declaring = new DeclaredAlertsShard(stateOf(), definition([errorRate]), notifyFake().notify);

        await declaring.alarm();

        expect(alertTables().length).toBeGreaterThan(0);
    });
});
