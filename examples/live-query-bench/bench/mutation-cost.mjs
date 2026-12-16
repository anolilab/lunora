// Minimal repro for the per-mutation cost of a Lunora shard. It times three things against a local dev server:
//   noop        a mutation that touches no table, so its cost is the call itself
//   touchOne    one read and one patch on one row, spread over players
//   touchSame   the same, with every call on one player, so the calls contend for one row
// Each run sends --total calls with --concurrency in flight and reports wall time per call and the latency of each call.
//
//   pnpm dev                       # in one terminal
//   pnpm exec node bench/mutation-cost.mjs   # in another

import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import { LunoraClient } from "lunorash/client";

import { api } from "#lunora/_generated/api";

import { parseNumber, percentiles } from "./common.mjs";

const { values } = parseArgs({
    options: {
        concurrency: { type: "string", default: "64" },
        repeats: { type: "string", default: "3" },
        total: { type: "string", default: "512" },
        url: { type: "string", default: process.env.LUNORA_URL ?? "http://localhost:8787" },
    },
});

const total = parseNumber("total", values.total, { integer: true, min: 1 });
const concurrency = parseNumber("concurrency", values.concurrency, { integer: true, min: 1 });
const repeats = parseNumber("repeats", values.repeats, { integer: true, min: 1 });
const url = values.url;

const client = new LunoraClient({ url });
const players = 64;

const seed = async (league) => {
    await client.mutation(
        api.leaderboard.seed,
        { league, rows: Array.from({ length: players }, (_, i) => ({ playerId: `p${i}`, score: i })) },
        { shardKey: league },
    );
};

/**
 * Runs `total` calls, `concurrency` at a time, and returns wall time and per-call latencies.
 * @param {() => Promise<unknown>} call the async call to repeat
 * @returns {Promise<{ wallMs: number, latencies: number[] }>} wall time and per-call latencies
 */
const burst = async (call) => {
    const latencies = [];
    let next = 0;
    const started = performance.now();

    const worker = async () => {
        while (next < total) {
            const index = next++;
            const at = performance.now();

            await call(index);
            latencies.push(performance.now() - at);
        }
    };

    await Promise.all(Array.from({ length: concurrency }, worker));

    return { wallPerCall: (performance.now() - started) / total, latency: percentiles(latencies) };
};

const experiments = {
    noop: (league) => () => client.mutation(api.diagnostics.noop, { league }, { shardKey: league }),
    touchOne: (league) => (index) =>
        client.mutation(api.diagnostics.touchOne, { league, playerId: `p${index % players}`, score: index + 0.5 }, { shardKey: league }),
    touchSame: (league) => (index) => client.mutation(api.diagnostics.touchOne, { league, playerId: "p0", score: index + 0.5 }, { shardKey: league }),
};

const results = {};

for (const [name, make] of Object.entries(experiments)) {
    const runs = [];

    for (let r = 0; r < repeats; r++) {
        const league = `mc-${name}-${Date.now()}-${r}`;

        await seed(league);
        await sleep(100);
        runs.push(await burst(make(league)));
    }

    const median = [...runs].sort((a, b) => a.wallPerCall - b.wallPerCall)[Math.floor(runs.length / 2)];

    results[name] = median;
}

client.close();

const fmt = (x) => x.toFixed(2).padStart(9);
const lines = [
    `Mutation cost on a local shard: ${total} calls, ${concurrency} in flight, median of ${repeats} runs`,
    `${"mutation".padEnd(12)}${"wall/call".padStart(11)}${"p50 call".padStart(11)}${"p95 call".padStart(11)}${"p99 call".padStart(11)}   (ms)`,
    ...Object.entries(results).map(([name, r]) => `${name.padEnd(12)}${fmt(r.wallPerCall)}${fmt(r.latency.p50)}${fmt(r.latency.p95)}${fmt(r.latency.p99)}`),
    "",
];

process.stdout.write(lines.join("\n"));
