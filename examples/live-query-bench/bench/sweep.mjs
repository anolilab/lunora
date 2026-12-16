// Rate sweep for the live top-ten leaderboard on a local Lunora dev server, following the Kyber "Writes on a schedule"
// and "Delivery ceilings" tables (Kyber repository, benchmarks/README.md).
//
//   pnpm dev              # in one terminal: the worker on http://localhost:8787
//   pnpm bench:sweep      # in another: each rate for --seconds, on a fresh league
//
// Writes are scheduled at a fixed rate and sent without waiting for their replies, up to --max-pending in flight. A slot
// is skipped when that cap is reached or the writer has fallen a whole interval behind; skipped slots count as offered.
// A write is delivered when the observer holds exactly the board it produced. A write the observer never sees exactly
// was coalesced into a later board. A ceiling is the highest rate whose delivered share of offered writes meets a bar.

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { LunoraClient } from "lunorash/client";

import { api } from "../lunora/_generated/api.ts";
import { environment, percentiles, seedLeague } from "./common.mjs";
import { expectedBoards, initialScores, playerId, PLAYERS, signature, versionsBySignature, writeForVersion } from "./workload.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

const { values } = parseArgs({
    options: {
        drain: { type: "string", default: "2000" },
        maxPending: { type: "string", default: "64" },
        out: { type: "string" },
        rates: { type: "string", default: "60,120,240,480,960,1920" },
        rounds: { type: "string", default: "1" },
        seconds: { type: "string", default: "4" },
        url: { type: "string", default: process.env["LUNORA_URL"] ?? "http://localhost:8787" },
        warmup: { type: "string", default: "8" },
    },
});

const drainMs = Number(values.drain);
const maxPending = Number(values.maxPending);
const rates = values.rates.split(",").map(Number);
const rounds = Number(values.rounds);
const seconds = Number(values.seconds);
const warmup = Number(values.warmup);
const url = values.url;

for (const [name, value] of Object.entries({ drainMs, maxPending, rounds, seconds })) {
    if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`--${name} must be a positive number, got ${value}`);
    }
}
if (rates.some((rate) => !Number.isFinite(rate) || rate <= 0)) {
    throw new Error(`--rates must be positive numbers, got ${values.rates}`);
}

const runStamp = new Date()
    .toISOString()
    .replaceAll(":", "-")
    .replace(/\.\d+Z$/, "Z");
const outDir = values.out ?? join(root, "results", `sweep-${runStamp}`);
const t0 = performance.now();
const elapsed = (at) => Math.round((at - t0) * 1000) / 1000;

/** One rate on one fresh league. Returns what the observer saw against what was offered. */
async function runRate(writer, reader, rate, round) {
    const league = `sweep-${runStamp}-r${round}-${rate}`;
    const offered = Math.round(rate * seconds);
    const boards = expectedBoards(warmup + offered);
    const versionsOf = versionsBySignature(boards);

    await seedLeague(writer, api, league);

    // Every score a player held, with the first version that set it, so a delivered row can be checked for plausibility.
    const legal = Array.from({ length: PLAYERS }, () => new Map());
    initialScores().forEach((score, index) => legal[index].set(score, 0));
    for (let version = 1; version <= warmup + offered; version++) {
        const { index, score } = writeForVersion(version);

        if (!legal[index].has(score)) {
            legal[index].set(score, version);
        }
    }

    const sentAt = [];
    const ackAt = [];
    const seenAt = new Map();
    let sentVersion = 0;
    let highestSeen = 0;
    let regressions = 0;
    let mixedFrames = 0;
    let lastBoard;
    let failure;

    const plausible = (row) => {
        const index = Number(row.playerId.slice(1));

        return legal[index]?.has(row.score) && legal[index].get(row.score) <= sentVersion;
    };

    const unsubscribe = reader.subscribe(
        api.leaderboard.top,
        { league },
        (rows) => {
            const at = performance.now();

            lastBoard = signature(rows);

            const candidates = versionsOf.get(lastBoard);
            const exact = candidates?.find((version) => version <= sentVersion);

            if (exact === undefined) {
                // Writes can commit out of send order, so a board may be a state no sequential prefix produced. It has to
                // be made of scores the players really held, in order, or the run is wrong.
                const ordered = rows.every((row, i) => i === 0 || rows[i - 1].score >= row.score);

                if (!ordered || !rows.every((row) => plausible(row))) {
                    failure ??= new Error(`delivered board is not a valid leaderboard state: ${lastBoard}`);

                    return;
                }

                mixedFrames++;

                return;
            }

            if (seenAt.has(exact)) {
                return;
            }

            if (exact < highestSeen) {
                regressions++;
            }

            highestSeen = Math.max(highestSeen, exact);
            seenAt.set(exact, at);
        },
        {
            shardKey: league,
            onError: (error) => {
                failure ??= error instanceof Error ? error : new Error(String(error));
            },
        },
    );

    const check = () => {
        if (failure) {
            throw failure;
        }
    };

    // Writes to one player go out in order, as the Kyber benchmark sends them, so the player's last write is its final
    // score. Writes to different players can still commit out of order.
    const chains = new Map();
    const send = (version) => {
        const { index, score } = writeForVersion(version);

        sentAt[version] = performance.now();

        const write = (chains.get(index) ?? Promise.resolve())
            .then(() => writer.mutation(api.leaderboard.setScore, { league, playerId: playerId(index), score }, { shardKey: league }))
            .then(() => {
                ackAt[version] = performance.now();
            });

        chains.set(
            index,
            write.catch(() => {}),
        );

        return write;
    };

    try {
        for (let i = 0; i < warmup; i++) {
            const version = ++sentVersion;

            await send(version);

            while (!seenAt.has(version)) {
                check();
                await sleep(1);
            }
        }

        const measuredFrom = sentVersion;
        const start = performance.now();
        const interval = 1000 / rate;
        const inFlight = new Set();
        const onWriteError = (error) => {
            failure ??= error;
        };
        let skipped = 0;

        for (let slot = 0; slot < offered; slot++) {
            const due = start + slot * interval;
            const wait = due - performance.now();

            if (wait > 0) {
                await sleep(wait);
            }

            check();

            if (performance.now() - due > interval || inFlight.size >= maxPending) {
                skipped++;

                continue;
            }

            const version = ++sentVersion;
            const write = send(version);

            inFlight.add(write);
            write.finally(() => inFlight.delete(write)).catch(onWriteError);
        }

        await Promise.allSettled(inFlight);

        const deadline = performance.now() + drainMs;

        while (lastBoard !== signature(boards[sentVersion]) && performance.now() < deadline) {
            check();
            await sleep(5);
        }

        check();

        if (lastBoard !== signature(boards[sentVersion])) {
            throw new Error(`board did not converge to version ${sentVersion} within ${drainMs} ms`);
        }

        const measured = Array.from({ length: sentVersion - measuredFrom }, (_, i) => measuredFrom + 1 + i);

        const delivered = measured.filter((version) => seenAt.has(version));
        const lastSeen = Math.max(start, ...delivered.map((version) => seenAt.get(version)));

        return {
            round,
            rate,
            offered,
            sent: measured.length,
            skipped,
            delivered: delivered.length,
            coalesced: measured.length - delivered.length,
            deliveredPct: Math.round((delivered.length / offered) * 10000) / 100,
            updatesPerSecond: Math.round((delivered.length / ((lastSeen - start) / 1000)) * 100) / 100,
            regressions,
            mixedFrames,
            total: percentiles(delivered.map((version) => seenAt.get(version) - sentAt[version])),
            writeReply: percentiles(measured.filter((version) => ackAt[version] !== undefined).map((version) => ackAt[version] - sentAt[version])),
            samples: measured.map((version) => ({
                round,
                rate,
                version,
                sentMs: elapsed(sentAt[version]),
                seenMs: seenAt.has(version) ? elapsed(seenAt.get(version)) : null,
            })),
        };
    } finally {
        unsubscribe();
    }
}

const writer = new LunoraClient({ url });
const reader = new LunoraClient({ url });
const results = [];

try {
    for (let round = 1; round <= rounds; round++) {
        for (const rate of rates) {
            results.push(await runRate(writer, reader, rate, round));
            process.stdout.write(`round ${round}, ${rate}/s done\n`);
        }
    }
} finally {
    writer.close();
    reader.close();
}

/**
 * The highest rate whose delivered share of offered writes meets the bar in every round, or null when no rate does. The
 * worst round counts, so one lucky round does not pass a rate.
 */
const ceiling = (bar) => {
    const worst = new Map();

    for (const r of results) {
        worst.set(r.rate, Math.min(worst.get(r.rate) ?? Infinity, r.deliveredPct));
    }

    const meeting = [...worst].filter(([, pct]) => pct >= bar).map(([rate]) => rate);

    return meeting.length ? Math.max(...meeting) : null;
};

const summary = {
    system: "lunora (local dev server)",
    seconds,
    maxPending,
    warmup,
    rounds,
    ceilings: { delivered99: ceiling(99), delivered95: ceiling(95), delivered50: ceiling(50) },
    rates: results.map((result) => Object.fromEntries(Object.entries(result).filter(([key]) => key !== "samples"))),
};

mkdirSync(outDir, { recursive: true });
writeFileSync(
    join(outDir, "env.json"),
    JSON.stringify(environment({ root, url, workload: { rates, seconds, maxPending, rounds, warmup, mode: "scheduled writes" } }), null, 2) + "\n",
);
writeFileSync(join(outDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
for (const result of results) {
    for (const sample of result.samples) {
        appendFileSync(join(outDir, "samples.jsonl"), JSON.stringify(sample) + "\n");
    }
}

const fmt = (x) => (x === undefined ? "n/a" : x.toFixed(2)).padStart(9);
const lines = [
    "",
    `Lunora rate sweep: ${seconds} s per rate, ${maxPending} writes max in flight, ${rounds} round(s)`,
    `${"rate/s".padEnd(8)}${"offered".padStart(9)}${"skipped".padStart(9)}${"delivered".padStart(11)}${"%".padStart(8)}${"upd/s".padStart(10)}${"p50 ms".padStart(10)}${"p99 ms".padStart(10)}${"regress".padStart(9)}${"mixed".padStart(8)}`,
    ...results.map(
        (r) =>
            `${String(r.rate).padEnd(8)}${String(r.offered).padStart(9)}${String(r.skipped).padStart(9)}${String(r.delivered).padStart(11)}${r.deliveredPct.toFixed(2).padStart(8)}${r.updatesPerSecond.toFixed(1).padStart(10)}${fmt(r.total.p50)}${fmt(r.total.p99)}${String(r.regressions).padStart(9)}${String(r.mixedFrames).padStart(8)}`,
    ),
    "",
    `ceiling >=99% delivered: ${summary.ceilings.delivered99 ?? "none"}/s, >=95%: ${summary.ceilings.delivered95 ?? "none"}/s, >=50%: ${summary.ceilings.delivered50 ?? "none"}/s`,
    `results: ${outDir}`,
    "",
];

process.stdout.write(lines.join("\n"));
