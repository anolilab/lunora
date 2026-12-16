import { readFileSync } from "node:fs";
import { arch, cpus, loadavg, platform, release, totalmem } from "node:os";
import { join } from "node:path";

import { initialScores, playerId, PLAYERS } from "./workload.mjs";

const SEED_BATCH = 250;

/**
 * Reads one numeric command-line option and rejects anything a run cannot use: NaN, infinities, values below `min`
 * (or at it, with `exclusive`), values above `max`, and fractions when `integer` is set. Without this, `--total 0`
 * divides by zero and `--warmup Infinity` never ends.
 */
export function parseNumber(name, raw, { integer = false, exclusive = false, min = 0, max = Number.POSITIVE_INFINITY } = {}) {
    const value = Number(raw);
    const aboveMin = exclusive ? value > min : value >= min;
    const valid = Number.isFinite(value) && aboveMin && value <= max && (!integer || Number.isInteger(value));

    if (!valid) {
        const kind = integer ? "an integer" : "a number";
        const bound = `${exclusive ? "greater than" : "at least"} ${min}${max < Number.POSITIVE_INFINITY ? `, at most ${max}` : ""}`;

        throw new RangeError(`--${name} must be ${kind} ${bound}, got ${raw}`);
    }

    return value;
}

/** Nearest-rank percentiles, as the Kyber benchmarks compute them. */
export function percentiles(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const at = (p) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];

    return { p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
}

/** The machine and toolchain a run was measured on. Holds no user or host names. */
export function environment({ root, url, workload }) {
    const readVersion = (name) => {
        try {
            return JSON.parse(readFileSync(join(root, "node_modules", name, "package.json"), "utf8")).version;
        } catch {
            return undefined;
        }
    };

    return {
        arch: arch(),
        cpuCount: cpus().length,
        cpuModel: cpus()[0]?.model,
        lunorash: readVersion("lunorash"),
        measuredAt: new Date().toISOString(),
        node: process.version,
        platform: platform(),
        loadavg: loadavg(),
        osRelease: release(),
        totalMemGiB: Math.round((totalmem() / 2 ** 30) * 10) / 10,
        url,
        workload,
        wrangler: readVersion("wrangler"),
    };
}

/** Seeds one league with the workload's starting scores, in batches the `seed` mutation accepts. */
export async function seedLeague(writer, api, league) {
    const scores = initialScores();

    for (let start = 0; start < PLAYERS; start += SEED_BATCH) {
        const rows = [];

        for (let index = start; index < Math.min(start + SEED_BATCH, PLAYERS); index++) {
            rows.push({ playerId: playerId(index), score: scores[index] });
        }

        await writer.mutation(api.leaderboard.seed, { league, rows }, { shardKey: league });
    }
}
