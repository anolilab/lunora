// Draws a landscape on the Kyber draw page with eight named visitors, the way the draw demo's landing picture is drawn:
// the strokes are the visitors' own, live, so every page sees them as they are drawn and they fade after a minute.
// Each visitor walks its pen to the start of each stroke, draws it, and goes on to its next stroke. When the picture is
// finished the visitors pause, and then draw it again.
//
//   pnpm draw:scene                   # into the adapter's room (kyber-draw-b-r1), forever
//   pnpm draw:scene --room kyber-draw-b --loops 1

import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import { LunoraClient } from "lunorash/client";

import { api } from "../../lunora/_generated/api.ts";
import { landscape } from "./landscape.mjs";

const { values } = parseArgs({
    options: {
        loops: { type: "string", default: "0" },
        pause: { type: "string", default: "4000" },
        room: { type: "string", default: "kyber-draw-b-r1" },
        url: { type: "string", default: process.env["LUNORA_URL"] ?? "http://localhost:8787" },
    },
});

const SAMPLE_MS = 33;
const FLUSH_MS = 50;
const TRAVEL_SAMPLES = 8;
const loops = Number(values.loops);
const pauseMs = Number(values.pause);

const strokes = landscape();

const visitors = [...new Set(strokes.map((s) => s.who))];

/** One visitor's samples for one pass over its strokes: pen travel, then each stroke, sample by sample. */
function passFor(who) {
    const samples = [];
    let at = [0, 0];

    for (const stroke of strokes.filter((s) => s.who === who)) {
        const [sx, sy] = stroke.points[0];

        for (let i = 1; i <= TRAVEL_SAMPLES; i++) {
            samples.push({
                x: at[0] + ((sx - at[0]) * i) / TRAVEL_SAMPLES,
                y: at[1] + ((sy - at[1]) * i) / TRAVEL_SAMPLES,
                down: false,
                color: stroke.color,
                width: stroke.width,
            });
        }

        for (const [x, y] of stroke.points) {
            samples.push({ x, y, down: true, color: stroke.color, width: stroke.width });
        }

        at = stroke.points.at(-1);
    }

    return samples;
}

const client = new LunoraClient({ url: values.url });
const room = values.room;
const passes = new Map(visitors.map((who) => [who, passFor(who)]));
const state = new Map(visitors.map((who) => [who, { index: 0, seq: 0, pending: [] }]));
const longest = Math.max(...[...passes.values()].map((p) => p.length));
let inFlight = false;

function sampleOf(who) {
    const pass = passes.get(who);
    const st = state.get(who);
    const sample = pass[st.index % pass.length];

    st.index++;

    return sample;
}

async function flush() {
    if (inFlight) {
        return;
    }

    const moves = [];

    for (const who of visitors) {
        const st = state.get(who);

        if (st.last === undefined) {
            continue;
        }

        moves.push({
            client: who,
            seq: st.seq,
            x: st.last.x,
            y: st.last.y,
            down: st.last.down,
            color: st.last.color,
            width: st.last.width,
            points: st.pending.splice(0),
        });
    }

    if (moves.length === 0) {
        return;
    }

    inFlight = true;

    try {
        await client.mutation(api.cursors.flush, { room, moves }, { shardKey: room });
    } catch (error) {
        console.error("flush failed:", error.message ?? error);
    } finally {
        inFlight = false;
    }
}

process.stdout.write(`drawing ${strokes.length} strokes into ${room} with ${visitors.join(", ")}\n`);

let stop = false;
const timer = setInterval(flush, FLUSH_MS);
let done = 0;

process.on("SIGINT", () => {
    stop = true;
});

for (let loop = 0; !stop && (loops === 0 || loop < loops); loop++) {
    for (let step = 0; !stop && step < longest; step++) {
        for (const who of visitors) {
            const st = state.get(who);
            const pass = passes.get(who);

            if (step >= pass.length) {
                continue;
            }

            const sample = sampleOf(who);

            st.seq++;
            st.last = sample;

            if (sample.down) {
                st.pending.push({ x: sample.x, y: sample.y });
            }
        }

        await sleep(SAMPLE_MS);
    }

    done++;
    await sleep(pauseMs);
}

clearInterval(timer);
await flush();
client.close();
process.stdout.write(`picture drawn ${done} time(s)\n`);
