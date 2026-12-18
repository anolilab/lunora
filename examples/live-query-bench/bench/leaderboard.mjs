// Live top-ten leaderboard on a local Lunora dev server: one write at a time, measured the way the Kyber benchmarks
// measure it (Kyber repository, benchmarks/README.md, "One write at a time").
//
//   pnpm dev            # in one terminal: the worker on http://localhost:8787
//   pnpm bench          # in another: five rounds of 100 measured writes
//
// A writer client sends each write and waits for its reply. A separate reader client holds a live subscription to the
// top ten. The clock starts before the write is sent and stops when the reader holds exactly the board that write
// produced. Writer and reader share one process and one monotonic clock.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { LunoraClient } from "lunorash/client";

import { api } from "#lunora/_generated/api";

import { environment, parseNumber, percentiles, seedLeague } from "./common.mjs";
import { expectedBoards, playerId, PLAYERS, signature, versionsBySignature, writeForVersion } from "./workload.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

const { values } = parseArgs({
    options: {
        out: { type: "string" },
        pause: { type: "string", default: "20" },
        rounds: { type: "string", default: "5" },
        timeout: { type: "string", default: "30000" },
        url: { type: "string", default: process.env.LUNORA_URL ?? "http://localhost:8787" },
        warmup: { type: "string", default: "8" },
        writes: { type: "string", default: "100" },
    },
});

// At least one round and one measured write: the percentiles of an empty sample set do not exist.
const rounds = parseNumber("rounds", values.rounds, { integer: true, min: 1 });
const writesPerRound = parseNumber("writes", values.writes, { integer: true, min: 1 });
const warmup = parseNumber("warmup", values.warmup, { integer: true, min: 0 });
const pauseMs = parseNumber("pause", values.pause, { min: 0 });
const timeoutMs = parseNumber("timeout", values.timeout, { exclusive: true });
const url = values.url;

const runStamp = new Date()
    .toISOString()
    .replaceAll(":", "-")
    .replace(/\.\d+Z$/, "Z");
const outDir = values.out ?? join(root, "results", runStamp);
const t0 = performance.now();
const elapsed = (at) => Math.round((at - t0) * 1000) / 1000;

const expected = expectedBoards(warmup + writesPerRound);
const versionsOf = versionsBySignature(expected);

/**
 * Watches one league's top ten through a live subscription. Each delivered board must be one the workload can produce,
 * no older than the last board seen, and no newer than the last write sent; anything else fails the run.
 * @param {object} reader the live-query reader
 * @param {string} league the league to watch
 * @returns {object} the observer: `expect`, `repeats` and `close`
 */
const watchTopTen = (reader, league) => {
    let latest = -1;
    let sentVersion = -1;
    let repeats = 0;
    const firstSeen = new Map();
    let waiter;
    let failure;

    const fail = (error) => {
        failure = error;
        waiter?.reject(error);
    };

    const unsubscribe = reader.subscribe(
        api.leaderboard.top,
        { league },
        (rows) => {
            const at = performance.now();
            const candidates = versionsOf.get(signature(rows));

            if (!candidates) {
                fail(new Error(`delivered board matches no version: ${signature(rows)}`));

                return;
            }

            const version = candidates.find((v) => v >= latest && v <= sentVersion);

            if (version === undefined) {
                fail(new Error(`delivered board is version ${candidates.join("|")}; expected between ${latest} and ${sentVersion}`));

                return;
            }

            if (version === latest) {
                repeats++;

                return;
            }

            latest = version;
            firstSeen.set(version, at);

            if (waiter?.version === version) {
                clearTimeout(waiter.timer);
                waiter.resolve(at);
            }
        },
        {
            shardKey: league,
            onError: (error) => fail(error instanceof Error ? error : new Error(String(error))),
        },
    );

    return {
        close: () => unsubscribe(),
        get repeats() {
            return repeats;
        },
        expect(version, sent) {
            sentVersion = Math.max(sentVersion, version);

            if (failure) {
                throw failure;
            }

            if (latest === version) {
                return Promise.resolve(firstSeen.get(version));
            }

            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => {
                    reject(new Error(`no board for version ${version} within ${timeoutMs} ms (last ${latest}, sent at ${elapsed(sent)} ms)`));
                }, timeoutMs);

                waiter = { version, resolve, reject, timer };
            });
        },
    };
};

const runRound = async (writer, reader, round) => {
    const league = `bench-${runStamp}-r${round}`;

    await seedLeague(writer, api, league);

    const watcher = watchTopTen(reader, league);

    try {
        const initialStart = performance.now();
        await watcher.expect(0, initialStart);
        const initialMs = performance.now() - initialStart;

        const samples = [];

        for (let version = 1; version <= warmup + writesPerRound; version++) {
            const measured = version > warmup;

            if (measured) {
                await sleep(pauseMs);
            }

            const { index, score } = writeForVersion(version);
            const sent = performance.now();
            const delivered = watcher.expect(version, sent);

            await writer.mutation(api.leaderboard.setScore, { league, playerId: playerId(index), score }, { shardKey: league });

            const ack = performance.now();
            const seen = await delivered;

            if (measured) {
                samples.push({
                    round,
                    version,
                    sentMs: elapsed(sent),
                    ackMs: elapsed(ack),
                    seenMs: elapsed(seen),
                    writeMs: ack - sent,
                    replyToBoardMs: seen - ack,
                    totalMs: seen - sent,
                });
            }
        }

        return { initialMs, repeats: watcher.repeats, samples };
    } finally {
        watcher.close();
    }
};

const writer = new LunoraClient({ url });
const reader = new LunoraClient({ url });

let roundResults;

try {
    roundResults = [];

    for (let round = 1; round <= rounds; round++) {
        roundResults.push(await runRound(writer, reader, round));
        process.stdout.write(`round ${round}/${rounds} done\n`);
    }
} finally {
    writer.close();
    reader.close();
}

const samples = roundResults.flatMap((r) => r.samples);
const summary = {
    system: "lunora (local dev server)",
    samples: samples.length,
    writeReply: percentiles(samples.map((s) => s.writeMs)),
    replyToBoard: percentiles(samples.map((s) => s.replyToBoardMs)),
    total: percentiles(samples.map((s) => s.totalMs)),
    initialMs: roundResults.map((r) => Math.round(r.initialMs * 100) / 100),
    repeats: roundResults.reduce((sum, r) => sum + r.repeats, 0),
};

mkdirSync(outDir, { recursive: true });
writeFileSync(
    join(outDir, "env.json"),
    `${JSON.stringify(
        environment({ root, url, workload: { players: PLAYERS, rounds, writesPerRound, warmup, pauseMs, mode: "one write at a time" } }),
        null,
        2,
    )}\n`,
);
writeFileSync(join(outDir, "samples.jsonl"), `${samples.map((s) => JSON.stringify(s)).join("\n")}\n`);
writeFileSync(join(outDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);

const fmt = (x) => x.toFixed(2).padStart(8);
const row = (label, p) => `${label.padEnd(16)}${fmt(p.p50)}${fmt(p.p95)}${fmt(p.p99)}${fmt(p.max)}`;

process.stdout.write(
    [
        "",
        `Lunora, one write at a time: ${samples.length} measured writes (${rounds} rounds of ${writesPerRound})`,
        `${"".padEnd(16)}${"p50".padStart(8)}${"p95".padStart(8)}${"p99".padStart(8)}${"max".padStart(8)}   (ms)`,
        row("Total", summary.total),
        row("Write reply", summary.writeReply),
        row("Reply to board", summary.replyToBoard),
        `initial board per round (ms): ${summary.initialMs.join(", ")}`,
        `repeated deliveries: ${summary.repeats}`,
        `results: ${outDir}`,
        "",
    ].join("\n"),
);
