// Draws a landscape on the Kyber draw page with eight named visitors, the way the draw demo's landing picture is drawn:
// the strokes are the visitors' own, live, so every page sees them as they are drawn and they fade after a minute.
// Each visitor walks its pen to the start of each stroke, draws it, and goes on to its next stroke. When the picture is
// finished the visitors pause, and then draw it again.
//
//   pnpm draw:scene                   # into the adapter's room (kyber-draw-r1), forever
//   pnpm draw:scene --room kyber-draw-b --loops 1    # one pass into another room; the adapter needs ROOM=kyber-draw-b to show it

import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import { LunoraClient } from "lunorash/client";

import { api } from "#lunora/_generated/api";

import { takeMove } from "../stroke-batch.mjs";
import { landscape } from "./landscape.mjs";

const { values } = parseArgs({
    options: {
        loops: { type: "string", default: "0" },
        pause: { type: "string", default: "4000" },
        room: { type: "string", default: "kyber-draw-r1" },
        url: { type: "string", default: process.env.LUNORA_URL ?? "http://localhost:8787" },
    },
});

const SAMPLE_MS = 33;
const FLUSH_MS = 50;
const TRAVEL_SAMPLES = 8;
/** Writes tried while the scene stops, before it gives up on points that keep failing. */
const DRAIN_ROUNDS = 100;
const loops = Number(values.loops);
const pauseMs = Number(values.pause);

const strokes = landscape();

const visitors = [...new Set(strokes.map((s) => s.who))];

/**
 * One visitor's samples for one pass over its strokes: pen travel, then each stroke, sample by sample.
 * @param {string} who the visitor
 * @returns {object[]} the visitor's samples for one pass
 */
const passFor = (who) => {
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
};

const client = new LunoraClient({ url: values.url });
const room = values.room;
const passes = new Map(visitors.map((who) => [who, passFor(who)]));
const state = new Map(visitors.map((who) => [who, { index: 0, seq: 0, pending: [], down: false, inflight: undefined }]));
const longest = Math.max(...[...passes.values()].map((p) => p.length));
let inFlight = false;
let writing = Promise.resolve();

const sampleOf = (who) => {
    const pass = passes.get(who);
    const st = state.get(who);
    const sample = pass[st.index % pass.length];

    st.index++;

    return sample;
};

/**
 * Records one sample: a down sample adds a point, and the first sample after down ends the stroke at its last point.
 * @param {string} who the visitor
 * @param {object} sample the sample to record
 */
const record = (who, sample) => {
    const st = state.get(who);

    st.seq++;
    st.last = sample;

    if (sample.down) {
        st.at = { x: sample.x, y: sample.y };
        st.pending.push({ x: sample.x, y: sample.y, down: true });
        st.down = true;
    } else if (st.down) {
        st.pending.push({ ...st.at, down: false });
        st.down = false;
    }
};

/**
 * Sends each visitor's pending points in one write. A move stays with its visitor until the write that carries it has
 * committed; a failed write sends the same move again under the same op, which `cursors.flush` applies once.
 */
const sendPending = async () => {
    const taken = [];
    const moves = [];

    for (const who of visitors) {
        const st = state.get(who);

        if (st.inflight === undefined) {
            if (st.last === undefined) {
                continue;
            }

            const { count, down } = takeMove(st.pending, st.down);

            st.inflight = {
                count,
                move: {
                    client: who,
                    op: randomUUID(),
                    seq: st.seq,
                    x: st.last.x,
                    y: st.last.y,
                    down,
                    color: st.last.color,
                    width: st.last.width,
                    points: st.pending.slice(0, count).map(({ x, y }) => ({ x, y })),
                },
            };
        }

        taken.push({ st, count: st.inflight.count });
        moves.push(st.inflight.move);
    }

    if (moves.length === 0) {
        return;
    }

    try {
        await client.mutation(api.cursors.flush, { room, moves }, { shardKey: room });

        for (const { st, count } of taken) {
            st.pending.splice(0, count);
            st.inflight = undefined;
        }
    } catch (error) {
        console.error("flush failed:", error.message ?? error);
    }
};

const flush = () => {
    if (inFlight) {
        return writing;
    }

    inFlight = true;
    writing = sendPending().finally(() => {
        inFlight = false;
    });

    return writing;
};

const hasPending = () => visitors.some((who) => state.get(who).pending.length > 0);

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
            const pass = passes.get(who);

            if (step >= pass.length) {
                continue;
            }

            record(who, sampleOf(who));
        }

        await sleep(SAMPLE_MS);
    }

    done++;
    await sleep(pauseMs);
}

// Stop the timer, lift every pen that is still down at its last point, and send what is pending. A write already in
// flight is waited for first: it took its batch before the pens were lifted.
clearInterval(timer);

for (const who of visitors) {
    const st = state.get(who);

    if (st.down) {
        record(who, { ...st.last, down: false });
    }
}

await writing;

for (let round = 0; round < DRAIN_ROUNDS && hasPending(); round++) {
    await flush();
}

client.close();
process.stdout.write(`picture drawn ${done} time(s)\n`);
