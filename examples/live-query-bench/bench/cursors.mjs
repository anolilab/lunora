// Pointer fan-out on a local Lunora dev server, the workload the Kyber draw demo (examples/draw) runs on its `cursors`
// table. Visitors move their pointers at a fixed rate. Each visitor's newest sample is batched into one flush every
// flush interval, and one observing page holds a live subscription to the room. The clock runs from the moment a sample
// was taken until the observer holds a frame that includes it.
//
//   pnpm dev            # in one terminal: the worker on http://localhost:8787
//   pnpm bench:cursors  # in another: rounds of one room each

import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { LunoraClient } from "lunorash/client";

import { api } from "#lunora/_generated/api";

import { environment, parseNumber, percentiles } from "./common.mjs";
import { creditFrame } from "./verify.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

const { values } = parseArgs({
    options: {
        draw: { type: "boolean", default: false },
        drain: { type: "string", default: "500" },
        flush: { type: "string", default: "50" },
        hz: { type: "string", default: "60" },
        out: { type: "string" },
        room: { type: "string" },
        rounds: { type: "string", default: "3" },
        seconds: { type: "string", default: "10" },
        timeout: { type: "string", default: "10000" },
        url: { type: "string", default: process.env.LUNORA_URL ?? "http://localhost:8787" },
        visitors: { type: "string", default: "8" },
    },
});

// The room accepts at most 64 visitors (cursors.list reads that many rows), so more would only be rejected.
const drainMs = parseNumber("drain", values.drain, { min: 0 });
const flushMs = parseNumber("flush", values.flush, { exclusive: true });
const hz = parseNumber("hz", values.hz, { exclusive: true });
const rounds = parseNumber("rounds", values.rounds, { integer: true, min: 1 });
const seconds = parseNumber("seconds", values.seconds, { exclusive: true });
const timeoutMs = parseNumber("timeout", values.timeout, { exclusive: true });
const visitors = parseNumber("visitors", values.visitors, { integer: true, min: 1, max: 64 });
const url = values.url;

const runStamp = new Date()
    .toISOString()
    .replaceAll(":", "-")
    .replace(/\.\d+Z$/, "Z");
const roomPrefix = values.room ?? `draw-${runStamp}`;
const outDir = values.out ?? join(root, "results", `cursors-${runStamp}`);
const t0 = performance.now();
const elapsed = (at) => Math.round((at - t0) * 1000) / 1000;

const clientId = (visitor) => `visitor-${visitor}`;

/** Colours the bots draw with when --draw is set: the draw page's colour names. */
const BOT_COLORS = ["red", "orange", "green", "blue", "purple", "brown", "ink"];
const visitorOf = (client) => Number(client.slice("visitor-".length));

const outcomeOf = (record) => {
    if (record.deliveredAt !== undefined) {
        return "delivered";
    }

    return record.coalesced === true ? "coalesced" : "undelivered";
};

/**
 * Where a visitor's pointer is at sample `seq`. A pure function of the two, so the observer can check every frame it
 * receives against the sample it claims to hold.
 * @param {number} visitor the visitor's number
 * @param {number} seq the sample number
 * @returns {{ x: number, y: number, down: boolean }} the pointer position at that sample
 */
const positionOf = (visitor, seq) => {
    const t = seq / hz;
    const phase = visitor * 0.7;

    return {
        x: Math.round(400 * Math.sin(0.9 * t + phase)),
        y: Math.round(250 * Math.sin(1.3 * t + 2 * phase)),
        down: Math.floor(t) % 3 !== 0,
    };
};

const runRound = async (writer, reader, round) => {
    const room = `${roomPrefix}-r${round}`;
    process.stdout.write(`room ${room}\n`);
    const latest = Array.from({ length: visitors }).fill(-1);
    const awaiting = Array.from({ length: visitors }, () => []);
    const records = [];
    const frameTimes = [];
    let failure;
    let onFirstFrame;
    const firstFrame = new Promise((resolve) => {
        onFirstFrame = resolve;
    });
    const fail = (error) => {
        failure ??= error;
        onFirstFrame();
    };
    const check = () => {
        if (failure) {
            throw failure;
        }
    };

    const unsubscribe = reader.subscribe(
        api.cursors.list,
        { room },
        (rows) => {
            const at = performance.now();

            frameTimes.push(at);
            onFirstFrame();

            for (const row of rows) {
                const visitor = visitorOf(row.client);
                const want = positionOf(visitor, row.seq);

                if (row.x !== want.x || row.y !== want.y || row.down !== want.down) {
                    fail(new Error(`frame for ${row.client} seq ${row.seq} does not match the sample it names`));

                    return;
                }

                if (row.seq < latest[visitor]) {
                    fail(new Error(`${row.client} went back from seq ${latest[visitor]} to ${row.seq}`));

                    return;
                }

                latest[visitor] = row.seq;

                creditFrame(awaiting[visitor], row.seq, at);
            }
        },
        {
            shardKey: room,
            onError: (error) => fail(error instanceof Error ? error : new Error(String(error))),
        },
    );

    const firstFrameTimer = setTimeout(() => fail(new Error(`no frame for ${room} within ${timeoutMs} ms`)), timeoutMs);

    try {
        await firstFrame;
        clearTimeout(firstFrameTimer);
        check();

        const start = performance.now();
        const end = start + seconds * 1000;
        const lastFlushed = Array.from({ length: visitors }).fill(-1);
        const ackMs = [];
        let inFlight = null;
        const settle = () => {
            inFlight = null;
        };
        let flushes = 0;
        let skipped = 0;

        for (let j = 1; start + j * flushMs <= end; j++) {
            await sleep(Math.max(0, start + j * flushMs - performance.now()));
            check();

            if (inFlight) {
                skipped++;

                continue;
            }

            const now = performance.now();
            const newest = Math.floor(((now - start) * hz) / 1000);
            const moves = [];

            for (let visitor = 0; visitor < visitors; visitor++) {
                if (newest <= lastFlushed[visitor]) {
                    continue;
                }

                const sampledAt = start + (newest * 1000) / hz;
                const record = { round, visitor, seq: newest, sampledAt, flushedAt: now, deliveredAt: undefined };

                records.push(record);
                awaiting[visitor].push(record);
                const points = [];

                for (let sample = lastFlushed[visitor] + 1; sample <= newest; sample++) {
                    const at = positionOf(visitor, sample);

                    if (values.draw && at.down) {
                        points.push({ x: at.x, y: at.y });
                    }
                }

                lastFlushed[visitor] = newest;
                moves.push({
                    client: clientId(visitor),
                    // A fresh op per move: this harness never resends one, so each write is applied once.
                    op: randomUUID(),
                    seq: newest,
                    ...positionOf(visitor, newest),
                    ...(values.draw ? { color: BOT_COLORS[visitor % BOT_COLORS.length], width: 2 + (visitor % 3) * 2, points } : {}),
                });
            }

            flushes++;

            const sent = performance.now();

            inFlight = writer
                .mutation(api.cursors.flush, { room, moves }, { shardKey: room })
                .then(
                    () => {
                        ackMs.push(performance.now() - sent);
                    },
                    (error) => fail(error),
                )
                .finally(settle);
        }

        await inFlight;
        await sleep(drainMs);
        check();

        const windowFrames = frameTimes.filter((at) => at >= start && at <= end).length;

        return { room, start, end, records, ackMs, flushes, skipped, frames: windowFrames };
    } finally {
        clearTimeout(firstFrameTimer);
        unsubscribe();
    }
};

const writer = new LunoraClient({ url });
const reader = new LunoraClient({ url });
const roundResults = [];

try {
    for (let round = 1; round <= rounds; round++) {
        roundResults.push(await runRound(writer, reader, round));
        process.stdout.write(`round ${round}/${rounds} done\n`);
    }
} finally {
    writer.close();
    reader.close();
}

const records = roundResults.flatMap((r) => r.records);
const delivered = records.filter((r) => r.deliveredAt !== undefined);
const coalesced = records.filter((r) => r.coalesced === true);
const latencies = delivered.map((r) => r.deliveredAt - r.sampledAt);
const ackMs = roundResults.flatMap((r) => r.ackMs);
const windowSeconds = roundResults.reduce((sum, r) => sum + (r.end - r.start) / 1000, 0);
const summary = {
    system: "lunora (local dev server)",
    visitors,
    hz,
    flushMs,
    rounds,
    seconds,
    flushes: roundResults.reduce((sum, r) => sum + r.flushes, 0),
    skippedTicks: roundResults.reduce((sum, r) => sum + r.skipped, 0),
    samples: records.length,
    delivered: delivered.length,
    coalesced: coalesced.length,
    undelivered: records.length - delivered.length - coalesced.length,
    sampleToObserver: percentiles(latencies),
    frameRatePerSecond: Math.round((roundResults.reduce((sum, r) => sum + r.frames, 0) / windowSeconds) * 100) / 100,
    flushWrite: percentiles(ackMs),
};

mkdirSync(outDir, { recursive: true });
writeFileSync(
    join(outDir, "env.json"),
    `${JSON.stringify(environment({ root, url, workload: { visitors, hz, flushMs, rounds, seconds, drainMs, mode: "pointer fan-out" } }), null, 2)}\n`,
);
writeFileSync(join(outDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
for (const record of records) {
    appendFileSync(
        join(outDir, "samples.jsonl"),
        `${JSON.stringify({
            round: record.round,
            visitor: record.visitor,
            seq: record.seq,
            sampledMs: elapsed(record.sampledAt),
            flushedMs: elapsed(record.flushedAt),
            outcome: outcomeOf(record),
            deliveredMs: record.deliveredAt === undefined ? null : elapsed(record.deliveredAt),
            latencyMs: record.deliveredAt === undefined ? null : record.deliveredAt - record.sampledAt,
        })}\n`,
    );
}

const fmt = (x) => (x === undefined ? "n/a" : x.toFixed(2)).padStart(8);
const row = (label, p) => `${label.padEnd(22)}${fmt(p.p50)}${fmt(p.p95)}${fmt(p.p99)}${fmt(p.max)}`;

process.stdout.write(
    [
        "",
        `Lunora pointer fan-out: ${visitors} visitors, ${hz} Hz samples, flush every ${flushMs} ms, ${rounds} rounds of ${seconds} s`,
        `${"".padEnd(22)}${"p50".padStart(8)}${"p95".padStart(8)}${"p99".padStart(8)}${"max".padStart(8)}   (ms)`,
        row("Sample to observer", summary.sampleToObserver),
        row("Flush write", summary.flushWrite),
        `samples ${summary.samples}, delivered ${summary.delivered}, coalesced ${summary.coalesced} (superseded before the observer saw them), undelivered ${summary.undelivered}`,
        `frames per second at observer: ${summary.frameRatePerSecond}; flushes ${summary.flushes}, skipped ticks ${summary.skippedTicks}`,
        `results: ${outDir}`,
        "",
    ].join("\n"),
);
