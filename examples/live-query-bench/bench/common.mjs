import { readFileSync } from "node:fs";
import { arch, cpus, loadavg, platform, release, totalmem } from "node:os";
import { join } from "node:path";

import { initialScores, playerId, PLAYERS } from "./workload.mjs";

const SEED_BATCH = 250;
const ISO_MILLISECONDS = /\.\d+Z$/;

/**
 * Reads one numeric command-line option and rejects anything a run cannot use: NaN, infinities, values below `min`
 * (or at it, with `exclusive`), values above `max`, and fractions when `integer` is set. Without this, `--total 0`
 * divides by zero and `--warmup Infinity` never ends.
 * @param {string} name the option name, for the error message
 * @param {string} raw the value as the command line gave it
 * @param {{ integer?: boolean, exclusive?: boolean, min?: number, max?: number }} options the integer, exclusive, min and max bounds
 * @returns {number} the parsed number, within the bounds
 */
export const parseNumber = (name, raw, { integer = false, exclusive = false, min = 0, max = Number.POSITIVE_INFINITY } = {}) => {
    const value = Number(raw);
    const aboveMin = exclusive ? value > min : value >= min;
    const valid = Number.isFinite(value) && aboveMin && value <= max && (!integer || Number.isInteger(value));

    if (!valid) {
        const kind = integer ? "an integer" : "a number";
        const bound = `${exclusive ? "greater than" : "at least"} ${min}${max < Number.POSITIVE_INFINITY ? `, at most ${max}` : ""}`;

        throw new RangeError(`--${name} must be ${kind} ${bound}, got ${raw}`);
    }

    return value;
};

/**
 * The current time as a file-name-safe stamp, naming one benchmark run.
 * @returns {string} an ISO timestamp without colons or milliseconds
 */
export const createRunStamp = () => new Date().toISOString().replaceAll(":", "-").replace(ISO_MILLISECONDS, "Z");

/**
 * Nearest-rank percentiles, as the Kyber benchmarks compute them.
 * @param {number[]} values the samples, in any order
 * @returns {{ p50: number, p95: number, p99: number, max: number }} p50, p95, p99 and max, by nearest rank
 */
export const percentiles = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const at = (p) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];

    return { p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
};

/**
 * The machine and toolchain a run was measured on. Holds no user or host names.
 * @param {{ root: string, url: string, workload: object }} options the repository root, the server URL and the workload
 * @returns {object} the machine and toolchain record
 */
export const environment = (options) => {
    const { root, url, workload } = options;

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
};

/**
 * Seeds one league with the workload's starting scores, in batches the `seed` mutation accepts.
 * @param {object} writer the client that sends the writes
 * @param {object} api the generated API object
 * @param {string} league the league to seed
 */
export const seedLeague = async (writer, api, league) => {
    const scores = initialScores();

    for (let start = 0; start < PLAYERS; start += SEED_BATCH) {
        const rows = [];

        for (let index = start; index < Math.min(start + SEED_BATCH, PLAYERS); index++) {
            rows.push({ playerId: playerId(index), score: scores[index] });
        }

        await writer.mutation(api.leaderboard.seed, { league, rows }, { shardKey: league });
    }
};
