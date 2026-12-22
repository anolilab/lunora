import { describe, test } from "vitest";

import createSqliteExec from "../__tests__/_helpers/node-sqlite";
import { createMetrics } from "../src/context-telemetry";
import { recordMetricHistory } from "../src/metric-history";

/**
 * Prices one `ctx.metrics.count(...)` call in two layers, because a metric point
 * does more than a buffer push.
 *
 * Layer 1, CPU only — `createMetrics` with a no-op `record`. Measures the emit
 * path itself: the finite check, `normalizeLogFields` over the attributes, and
 * the event-object construction. This is the floor every metric call pays.
 *
 * Layer 2, durable — `record` routed through `recordMetricHistory` against an
 * in-memory SQLite, the real per-call cost in `ShardDOBase.recordMetric`. After
 * warm-up a call lands in the bucket the previous one wrote: the in-minute repeat,
 * one `INSERT … ON CONFLICT … DO UPDATE` upsert, no existence SELECT and no prune.
 * Those run once per new series-minute, so a batch that straddles a minute
 * boundary pays them once.
 *
 * The gap between the two is the headline number: because `notify.send` (and any
 * `ctx.metrics.count`) emits per recipient, a broadcast over N subscriptions pays
 * the durable cost N times. If layer 2 dominates, aggregating a broadcast's
 * per-status counts into ≤3 emits (accepted/failed/gone) is the win to chase.
 *
 * Each sample is a batch (×N in the name), and the value is for the whole batch.
 * CodSpeed's Simulation mode measures ONE sample, straight after a forced full
 * GC; a call this small then costs 6-25x its warm price, and that recovery cost
 * depends on heap layout rather than on the code here. Batched, the per-call work
 * outweighs the one-off recovery.
 */
/** Batch size per sample for the CPU-only counts, and for the SQLite count, which costs ~50x more per call. */
const CPU_CALLS = 1000;
const DURABLE_CALLS = 100;

const attrs3 = { channel: "push", provider: "web-push", status: "accepted" };
const attrsNested = { detail: { code: 410 }, status: "gone" };

const batched =
    (calls: number, call: () => void): (() => void) =>
    () => {
        for (let index = 0; index < calls; index += 1) {
            call();
        }
    };

describe("ctx.metrics.count — CPU only (no-op record)", () => {
    const noop = createMetrics({ functionPath: "notify:broadcast", record: () => undefined, shardKey: "shard-1" });

    test(`count, no attributes ×${String(CPU_CALLS)}`, async ({ bench }) => {
        await bench(
            `count, no attributes ×${String(CPU_CALLS)}`,
            batched(CPU_CALLS, () => {
                noop.count("notify.send", 1);
            }),
        ).run();
    });

    test(`count, 3 primitive attributes ×${String(CPU_CALLS)}`, async ({ bench }) => {
        await bench(
            `count, 3 primitive attributes ×${String(CPU_CALLS)}`,
            batched(CPU_CALLS, () => {
                noop.count("notify.send", 1, attrs3);
            }),
        ).run();
    });

    test(`count, nested-object attribute (JSON-encode path) ×${String(CPU_CALLS)}`, async ({ bench }) => {
        await bench(
            `count, nested-object attribute (JSON-encode path) ×${String(CPU_CALLS)}`,
            batched(CPU_CALLS, () => {
                noop.count("notify.send", 1, attrsNested);
            }),
        ).run();
    });
});

describe("ctx.metrics.count — durable (recordMetricHistory upsert)", () => {
    // One warm harness shared across iterations: the table is created once (lazy,
    // on first record) and every `count` upserts the SAME per-minute series row,
    // which is exactly a broadcast's pattern (many sends, one series, one minute).
    // So the body measures the steady-state per-call cost, not the one-time setup.
    const harness = createSqliteExec();
    const metrics = createMetrics({
        functionPath: "notify:broadcast",
        record: (event) => {
            recordMetricHistory(harness.sql, event);
        },
        shardKey: "shard-1",
    });

    test(`count, 3 attributes → SQLite upsert, same minute ×${String(DURABLE_CALLS)}`, async ({ bench }) => {
        await bench(
            `count, 3 attributes → SQLite upsert, same minute ×${String(DURABLE_CALLS)}`,
            batched(DURABLE_CALLS, () => {
                metrics.count("notify.send", 1, attrs3);
            }),
        ).run();
    });
});
