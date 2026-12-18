// Rate sweep for the live top-ten leaderboard on a local Lunora dev server, following the Kyber "Writes on a schedule"
// and "Delivery ceilings" tables (Kyber repository, benchmarks/README.md).
//
//   pnpm dev              # in one terminal: the worker on http://localhost:8787
//   pnpm bench:sweep      # in another: each rate for --seconds, on a fresh league
//
// Writes are scheduled at a fixed rate. They are dispatched one at a time, in schedule order, so each write is queued
// until the previous write's reply arrives. A slot is skipped when --max-pending writes are already queued or the
// writer has fallen a whole interval behind; skipped slots count as offered. Because the committed writes are always a
// prefix of the schedule, every delivered board names exactly one write, and a board that names none fails the run. A
// write is delivered when the observer holds exactly the board it produced. A write the observer never sees exactly was
// coalesced into a later board. A ceiling is the highest rate whose delivered share of offered writes meets a bar.

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { LunoraClient } from "lunorash/client";

import { api } from "#lunora/_generated/api";

import { environment, parseNumber, percentiles, seedLeague } from "./common.mjs";
import { versionOfBoard } from "./verify.mjs";
import { expectedBoards, playerId, signature, versionsBySignature, writeForVersion } from "./workload.mjs";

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
        url: { type: "string", default: process.env.LUNORA_URL ?? "http://localhost:8787" },
        warmup: { type: "string", default: "8" },
    },
});

const drainMs = parseNumber("drain", values.drain, { exclusive: true });
const maxPending = parseNumber("maxPending", values.maxPending, { integer: true, min: 1 });
const rounds = parseNumber("rounds", values.rounds, { integer: true, min: 1 });
const seconds = parseNumber("seconds", values.seconds, { exclusive: true });
const warmup = parseNumber("warmup", values.warmup, { integer: true, min: 0 });
const rates = values.rates.split(",").map((rate) => parseNumber("rates", rate, { exclusive: true }));
const url = values.url;

for (const rate of rates) {
    if (Math.round(rate * seconds) < 1) {
        throw new RangeError(`--rates ${rate} at --seconds ${seconds} schedules no writes`);
    }
}

const runStamp = new Date()
    .toISOString()
    .replaceAll(":", "-")
    .replace(/\.\d+Z$/, "Z");
const outDir = values.out ?? join(root, "results", `sweep-${runStamp}`);
const t0 = performance.now();
const elapsed = (at) => Math.round((at - t0) * 1000) / 1000;

/**
 * One rate on one fresh league. Returns what the observer saw against what was offered.
 * @param {object} writer the writer client
 * @param {object} reader the observer
 * @param {number} rate offered writes per second
 * @param {number} round the round number
 * @returns {Promise<object>} what the observer saw against what was offered
 */
const runRate = async (writer, reader, rate, round) => {
    const league = `sweep-${runStamp}-r${round}-${rate}`;
    const offered = Math.round(rate * seconds);
    const boards = expectedBoards(warmup + offered);
    const versionsOf = versionsBySignature(boards);

    await seedLeague(writer, api, league);

    const scheduledAt = [];
    const dispatchedAt = [];
    const ackAt = [];
    const seenAt = new Map();
    let scheduledVersion = 0;
    let dispatchedVersion = 0;
    let highestSeen = 0;
    let regressions = 0;
    let lastBoard;
    let failure;

    const fail = (error) => {
        failure ??= error instanceof Error ? error : new Error(String(error));
    };
    const check = () => {
        if (failure) {
            throw failure;
        }
    };

    const unsubscribe = reader.subscribe(
        api.leaderboard.top,
        { league },
        (rows) => {
            const at = performance.now();

            lastBoard = signature(rows);

            const version = versionOfBoard(versionsOf, rows, dispatchedVersion);

            if (version === null) {
                fail(new Error(`delivered board is no state of the writes sent so far: ${lastBoard}`));

                return;
            }

            if (seenAt.has(version)) {
                return;
            }

            if (version < highestSeen) {
                regressions++;
            }

            highestSeen = Math.max(highestSeen, version);
            seenAt.set(version, at);
        },
        {
            shardKey: league,
            onError: fail,
        },
    );

    // Dispatch is serial: a write is sent only after the previous write's reply. Concurrent writes can commit out of
    // send order, and then a delivered board can equal a prefix board while a different set of writes is committed. The
    // harness cannot tell those apart, so it never measures concurrent commits: the committed writes stay a prefix.
    let dispatchTail = Promise.resolve();
    let queued = 0;
    let completed = 0;
    const dispatch = (version) => {
        const { index, score } = writeForVersion(version);

        queued++;

        const done = dispatchTail
            .then(async () => {
                queued--;

                if (failure) {
                    return;
                }

                dispatchedVersion = version;
                dispatchedAt[version] = performance.now();

                await writer.mutation(api.leaderboard.setScore, { league, playerId: playerId(index), score }, { shardKey: league });
                ackAt[version] = performance.now();
            })
            .catch(fail)
            .finally(() => {
                completed++;
            });

        dispatchTail = done;

        return done;
    };

    const waitFor = async (done, deadline, what) => {
        while (!done()) {
            check();

            if (performance.now() > deadline) {
                throw new Error(`${what} within ${drainMs} ms`);
            }

            await sleep(1);
        }

        check();
    };

    try {
        for (let i = 0; i < warmup; i++) {
            const version = ++scheduledVersion;

            scheduledAt[version] = performance.now();

            await dispatch(version);
            await waitFor(() => seenAt.has(version), performance.now() + drainMs, `no board for warmup version ${version}`);
        }

        const measuredFrom = scheduledVersion;
        const start = performance.now();
        const interval = 1000 / rate;
        let scheduled = 0;
        let skipped = 0;

        for (let slot = 0; slot < offered; slot++) {
            const due = start + slot * interval;
            const wait = due - performance.now();

            if (wait > 0) {
                await sleep(wait);
            }

            check();

            if (performance.now() - due > interval || queued >= maxPending) {
                skipped++;

                continue;
            }

            const version = ++scheduledVersion;

            scheduledAt[version] = due;
            scheduled++;
            // Each dispatch's failure is routed to `fail`, so the promise it returns never rejects.
            void dispatch(version);
        }

        await waitFor(
            () => completed === warmup + scheduled && lastBoard === signature(boards[scheduledVersion]),
            performance.now() + drainMs,
            `board did not converge to version ${scheduledVersion}`,
        );

        const measured = Array.from({ length: scheduledVersion - measuredFrom }, (_, i) => measuredFrom + 1 + i);
        const delivered = measured.filter((version) => seenAt.has(version));
        let lastSeen = start;

        for (const version of delivered) {
            lastSeen = Math.max(lastSeen, seenAt.get(version));
        }
        const elapsedSeconds = (lastSeen - start) / 1000;

        return {
            round,
            rate,
            offered,
            sent: measured.length,
            skipped,
            delivered: delivered.length,
            coalesced: measured.length - delivered.length,
            deliveredPct: Math.round((delivered.length / offered) * 10000) / 100,
            updatesPerSecond: elapsedSeconds > 0 ? Math.round((delivered.length / elapsedSeconds) * 100) / 100 : 0,
            regressions,
            queue: percentiles(measured.map((version) => dispatchedAt[version] - scheduledAt[version])),
            total: percentiles(delivered.map((version) => seenAt.get(version) - dispatchedAt[version])),
            writeReply: percentiles(measured.filter((version) => ackAt[version] !== undefined).map((version) => ackAt[version] - dispatchedAt[version])),
            samples: measured.map((version) => ({
                round,
                rate,
                version,
                scheduledMs: elapsed(scheduledAt[version]),
                dispatchedMs: elapsed(dispatchedAt[version]),
                seenMs: seenAt.has(version) ? elapsed(seenAt.get(version)) : null,
            })),
        };
    } finally {
        unsubscribe();
    }
};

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
 * @param {number} bar the share of offered writes that must be delivered
 * @returns {number | null} the highest passing rate, or null
 */
const ceiling = (bar) => {
    const worst = new Map();

    for (const r of results) {
        worst.set(r.rate, Math.min(worst.get(r.rate) ?? Infinity, r.deliveredPct));
    }

    const meeting = [...worst].filter(([, pct]) => pct >= bar).map(([rate]) => rate);

    return meeting.length > 0 ? Math.max(...meeting) : null;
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
    `${JSON.stringify(
        environment({ root, url, workload: { rates, seconds, maxPending, rounds, warmup, mode: "scheduled writes, dispatched serially" } }),
        null,
        2,
    )}\n`,
);
writeFileSync(join(outDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
for (const result of results) {
    for (const sample of result.samples) {
        appendFileSync(join(outDir, "samples.jsonl"), `${JSON.stringify(sample)}\n`);
    }
}

const fmt = (x) => (x === undefined ? "n/a" : x.toFixed(2)).padStart(9);
const lines = [
    "",
    `Lunora rate sweep: ${seconds} s per rate, ${maxPending} writes max queued, ${rounds} round(s), writes dispatched one at a time`,
    `${"rate/s".padEnd(8)}${"offered".padStart(9)}${"skipped".padStart(9)}${"delivered".padStart(11)}${"%".padStart(8)}${"upd/s".padStart(10)}${"queue p50".padStart(11)}${"p50 ms".padStart(10)}${"p99 ms".padStart(10)}${"regress".padStart(9)}`,
    ...results.map(
        (r) =>
            `${String(r.rate).padEnd(8)}${String(r.offered).padStart(9)}${String(r.skipped).padStart(9)}${String(r.delivered).padStart(11)}${r.deliveredPct.toFixed(2).padStart(8)}${r.updatesPerSecond.toFixed(1).padStart(10)}${fmt(r.queue.p50)}${fmt(r.total.p50)}${fmt(r.total.p99)}${String(r.regressions).padStart(9)}`,
    ),
    "",
    "queue = scheduled to dispatched; p50/p99 = dispatched to observer, delivered writes only.",
    `ceiling >=99% delivered: ${summary.ceilings.delivered99 ?? "none"}/s, >=95%: ${summary.ceilings.delivered95 ?? "none"}/s, >=50%: ${summary.ceilings.delivered50 ?? "none"}/s`,
    `results: ${outDir}`,
    "",
];

process.stdout.write(lines.join("\n"));
