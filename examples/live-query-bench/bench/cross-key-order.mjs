// Repro for writes to different players that commit out of send order. Each round seeds 30 players, subscribes to the
// top ten, and then sends 30 writes at once, each to its own player, so no two writes share a row. Write i raises player
// i to a score above everyone else, so the board after any send-order prefix of k writes is the top ten of those k
// writes. The observer records every board it sees. A board that matches no prefix means some write showed before an
// earlier one did.
//
//   pnpm exec node bench/cross-key-order.mjs --rounds 200            # all writes at once
//   pnpm exec node bench/cross-key-order.mjs --rounds 200 --serial   # control: each write waits for the last

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { LunoraClient } from "lunorash/client";

import { api } from "#lunora/_generated/api";

import { parseNumber } from "./common.mjs";

const { values } = parseArgs({
    options: {
        out: { type: "string" },
        rounds: { type: "string", default: "200" },
        serial: { type: "boolean", default: false },
        timeout: { type: "string", default: "10000" },
        url: { type: "string", default: process.env.LUNORA_URL ?? "http://localhost:8787" },
        writes: { type: "string", default: "30" },
    },
});

const rounds = parseNumber("rounds", values.rounds, { integer: true, min: 1 });
const writes = parseNumber("writes", values.writes, { integer: true, min: 1 });
const timeoutMs = parseNumber("timeout", values.timeout, { exclusive: true });
const serial = values.serial;
const url = values.url;
const outDir = values.out ?? join("results", `cross-key-${new Date().toISOString().replace(/[:.]/g, "-")}`);

const playerId = (i) => `p${i}`;
const startScore = (i) => -1000 - i;
const writeScore = (i) => 10 * (i + 1);

/**
 * The top ten of a score table, best first, as the leaderboard returns it.
 * @param {Map<number, number>} scores a Map from write index to score
 * @returns {string} the ten best entries as `player=score` pairs, joined
 */
const topTen = (scores) =>
    [...scores.entries()]
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .slice(0, 10)
        .map(([i, score]) => `${playerId(i)}=${score}`)
        .join(",");

/**
 * The board after each send-order prefix: prefix k has the first k writes applied.
 * @returns {Map<string, number>} send-order prefix length by board
 */
const prefixBoards = () => {
    const scores = new Map(Array.from({ length: writes }, (_, i) => [i, startScore(i)]));
    const boards = new Map([[topTen(scores), 0]]);

    for (let k = 1; k <= writes; k++) {
        scores.set(k - 1, writeScore(k - 1));
        boards.set(topTen(scores), k);
    }

    return boards;
};

const client = new LunoraClient({ url });
const reader = new LunoraClient({ url });
const boards = prefixBoards();
const violations = [];
let frames = 0;
let roundsWithViolation = 0;
let endedCorrect = 0;
let roundsTimedOut = 0;
const finalBoard = topTen(new Map(Array.from({ length: writes }, (_, i) => [i, writeScore(i)])));

/**
 * Resolves once `done()` holds. Every delivered board re-runs the registered checks, so the wait ends at the milestone
 * rather than after a fixed delay. Rejects after --timeout, which is a delivery timeout, not a verdict on the board.
 * @param {object} listeners where the observer registers its board checks
 * @param {() => boolean} done a predicate over the delivered board
 * @param {string} what a label for the timeout message
 * @returns {Promise<void>} resolves once `done()` holds
 */
const waitForBoard = (listeners, done, what) => {
    let check = () => {};
    const waiting = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error(`${what} within ${timeoutMs} ms`));
        }, timeoutMs);

        check = () => {
            if (done()) {
                clearTimeout(timer);
                resolve();
            }
        };
        listeners.add(check);
        check();
    });

    return waiting.finally(() => listeners.delete(check));
};

class DeliveryTimeout extends Error {}

for (let round = 0; round < rounds; round++) {
    const league = `xkey-${Date.now()}-${round}`;
    const seen = [];
    const rows = Array.from({ length: writes }, (_, i) => ({ playerId: playerId(i), score: startScore(i) }));

    await client.mutation(api.leaderboard.seed, { league, rows }, { shardKey: league });

    const listeners = new Set();
    const unsubscribe = reader.subscribe(
        api.leaderboard.top,
        { league },
        (board) => {
            seen.push(board.map((r) => `${r.playerId}=${r.score}`).join(","));
            for (const notify of listeners) {
                notify();
            }
        },
        { shardKey: league },
    );

    try {
        await waitForBoard(listeners, () => seen.length > 0, "no initial board").catch((error) => {
            throw new DeliveryTimeout(error.message);
        });

        const sends = [];

        for (let i = 0; i < writes; i++) {
            const send = client.mutation(api.leaderboard.setScore, { league, playerId: playerId(i), score: writeScore(i) }, { shardKey: league });

            sends.push(send);

            if (serial) {
                await send;
            }
        }

        await Promise.all(sends);
        await waitForBoard(listeners, () => seen.at(-1) === finalBoard, "no final board").catch((error) => {
            throw new DeliveryTimeout(error.message);
        });
        endedCorrect++;
    } catch (error) {
        if (error instanceof DeliveryTimeout) {
            roundsTimedOut++;
        } else {
            throw error;
        }
    } finally {
        unsubscribe();
    }

    frames += seen.length;

    const bad = seen.filter((signature) => !boards.has(signature));

    if (bad.length > 0) {
        roundsWithViolation++;

        if (violations.length < 5) {
            violations.push({ league, board: bad[0] });
        }
    }
}

client.close();
reader.close();

const summary = {
    mode: serial ? "serial control" : "all writes at once",
    rounds,
    writes,
    timeoutMs,
    frames,
    roundsWithViolation,
    roundsEndingCorrect: endedCorrect,
    roundsTimedOut,
    violations,
};

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);

process.stdout.write(
    [
        `Cross-player order check, ${summary.mode}: ${rounds} rounds of ${writes} writes, ${frames} frames seen`,
        `rounds where the observer saw a board no send-order prefix produces: ${roundsWithViolation} of ${rounds}`,
        `rounds that ended on the correct final board: ${endedCorrect} of ${rounds}`,
        `rounds that hit the ${timeoutMs} ms delivery timeout: ${roundsTimedOut} of ${rounds}`,
        violations.length > 0 ? `first violation: ${JSON.stringify(violations[0].board)}` : "",
        `results: ${outDir}`,
        "",
    ]
        .filter(Boolean)
        .join("\n"),
);
