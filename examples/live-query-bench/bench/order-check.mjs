// Repro for writes that commit out of send order. Each round sends two writes to the same player back to back, without
// waiting: first score A, then score B. Send order says B is final. The round counts as reversed if the final score is A.
//
//   pnpm exec node bench/order-check.mjs --rounds 200 [--load 60 adds writes to other players in flight]

import { parseArgs } from "node:util";

import { LunoraClient } from "lunorash/client";

import { api } from "../lunora/_generated/api.ts";
import { parseNumber } from "./common.mjs";

const { values } = parseArgs({
    options: {
        load: { type: "string", default: "0" },
        rounds: { type: "string", default: "200" },
        url: { type: "string", default: process.env["LUNORA_URL"] ?? "http://localhost:8787" },
    },
});

const rounds = parseNumber("rounds", values.rounds, { integer: true, min: 1 });
const load = parseNumber("load", values.load, { integer: true, min: 0 });
const client = new LunoraClient({ url: values.url });
let reversed = 0;
const examples = [];

for (let round = 0; round < rounds; round++) {
    const league = `order-${Date.now()}-${round}`;
    const rows = [{ playerId: "target", score: 0 }, ...Array.from({ length: 9 }, (_, i) => ({ playerId: `filler${i}`, score: -1000 - i }))];

    await client.mutation(api.leaderboard.seed, { league, rows }, { shardKey: league });

    const background = Array.from({ length: load }, (_, i) =>
        client.mutation(api.leaderboard.setScore, { league, playerId: `filler${i % 9}`, score: -2000 - i }, { shardKey: league }),
    );
    const first = client.mutation(api.leaderboard.setScore, { league, playerId: "target", score: 100 }, { shardKey: league });
    const second = client.mutation(api.leaderboard.setScore, { league, playerId: "target", score: -5 }, { shardKey: league });

    await Promise.all([first, second, ...background]);

    const board = await client.query(api.leaderboard.top, { league }, { shardKey: league });
    const final = board.find((row) => row.playerId === "target")?.score;

    if (final !== -5) {
        reversed++;

        if (examples.length < 3) {
            examples.push({ league, final });
        }
    }
}

client.close();

process.stdout.write(
    [
        `Same-key order check: ${rounds} rounds, two concurrent writes per round to one player (sent: 100, then -5)`,
        `final score was the earlier write in ${reversed} of ${rounds} rounds`,
        examples.length ? `examples: ${JSON.stringify(examples)}` : "",
        "",
    ].join("\n"),
);
