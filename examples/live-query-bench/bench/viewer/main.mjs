// The draw demo on Lunora. Every browser is a visitor: holding the pointer down draws a stroke that every other page
// sees while it is drawn. Cursors are flushed every 50 ms, as the Kyber draw does, and the page reads the room's
// `cursors.list` and `cursors.strokes` live. The panel at the bottom shows the live `cursors` rows.
//
// Open it with `?room=<name>`, using the room name `pnpm bench:cursors --draw` prints. Without a room it shows the
// default room, `demo-r1`.

import { LunoraClient } from "lunorash/client";

import { api } from "#lunora/_generated/api";

import { takeMove } from "../stroke-batch.mjs";

const room = new URLSearchParams(globalThis.location.search).get("room") ?? "demo-r1";
const WORLD = { x: 400, y: 250 };
const FLUSH_MS = 50;
const RENDER_MS = 33;
const COLORS = ["#8c6a4f", "#c0392b", "#e67e22", "#2e7d4f", "#2f6db3", "#6c4bb8", "#2a9d8f", "#e9b949", "#8ecae6"];
const WIDTHS = [1, 3, 6];

const canvas = document.querySelector("#board");
const ctx = canvas.getContext("2d");
const status = document.querySelector("#status");
const rowsEl = document.querySelector("#rows");
const queryEl = document.querySelector("#query");

const me = `visitor-${crypto.randomUUID().slice(0, 8)}`;
let color = COLORS[4];
let width = WIDTHS[1];
let drawing = false;
let moveSeq = 0;
let changed = false;
let latest = { x: 0, y: 0 };
/** Points not yet committed: `{ x, y, down }`, `down` being the pen's state after the point. */
const pending = [];
let inFlight = false;
/** The move the last write carried, kept until it commits: a failed write sends it again under the same op. */
let inflight;
let cursors = [];
let finished = [];

const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.codePointAt(0)};`);

/**
 * Pixel position on the canvas to world coordinates (origin at the centre), and back.
 * @param {PointerEvent} event the pointer event
 * @returns {{ x: number, y: number }} the world coordinates of the pointer
 */
const toWorld = (event) => {
    const rect = canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((event.clientY - rect.top) / rect.height) * canvas.height;

    return {
        x: Math.round(((px - canvas.width / 2) / (canvas.width / 2)) * WORLD.x),
        y: Math.round(((py - canvas.height / 2) / (canvas.height / 2)) * WORLD.y),
    };
};
const toPixel = (p) => ({
    x: canvas.width / 2 + (p.x / WORLD.x) * (canvas.width / 2),
    y: canvas.height / 2 + (p.y / WORLD.y) * (canvas.height / 2),
});

const drawLine = (points, strokeColor, strokeWidth) => {
    if (points.length < 2) {
        return;
    }

    ctx.beginPath();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = strokeColor;

    points.forEach((p, i) => {
        const at = toPixel(p);

        if (i === 0) {
            ctx.moveTo(at.x, at.y);
        } else {
            ctx.lineTo(at.x, at.y);
        }
    });
    ctx.stroke();
};

const render = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const stroke of finished) {
        drawLine(stroke.points, stroke.color, stroke.width);
    }

    // A finished row keeps its last stroke until the visitor draws again; the finished list already shows it.
    for (const row of cursors) {
        if (row.down) {
            drawLine(row.stroke, row.color, row.width);
        }
    }

    for (const row of cursors) {
        const at = toPixel(row);

        ctx.beginPath();
        ctx.arc(at.x, at.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = row.color;
        ctx.fill();

        ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
        const label = row.client;
        const labelWidth = ctx.measureText(label).width + 12;

        ctx.fillStyle = "rgba(29, 29, 27, 0.88)";
        ctx.beginPath();
        ctx.roundRect(at.x + 10, at.y - 9, labelWidth, 18, 4);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.fillText(label, at.x + 16, at.y + 4);
    }
};

const renderTable = () => {
    // Every value interpolated here passes through esc().
    // eslint-disable-next-line no-unsanitized/property -- every value is passed through esc() above
    rowsEl.innerHTML = cursors
        .map(
            (row) =>
                `<tr><td>${esc(row.client)}</td><td><span style="color:${esc(row.color)}">&#9679;</span> ${esc(row.color)}</td><td>${esc(row.width)}</td><td>${esc(row.x)}</td><td>${esc(row.y)}</td><td class="${row.down ? "pen-down" : "pen-up"}">${row.down ? "down" : "up"}</td><td class="${row.stroke.length > 0 ? "" : "null"}">${row.stroke.length > 0 ? esc(row.stroke.length) : "NULL"}</td></tr>`,
        )
        .join("");
};

const client = new LunoraClient({ url: globalThis.location.origin });

/** Sends what changed. A move leaves `pending` only once its write has committed; a failed write is sent again, unchanged. */
const flush = async () => {
    if (!changed || inFlight) {
        return;
    }

    changed = false;

    if (inflight === undefined) {
        const { count, down } = takeMove(pending, drawing);

        inflight = {
            count,
            move: {
                client: me,
                op: crypto.randomUUID(),
                seq: ++moveSeq,
                x: latest.x,
                y: latest.y,
                down,
                color,
                width,
                points: pending.slice(0, count).map(({ x, y }) => ({ x, y })),
            },
        };
    }

    inFlight = true;

    try {
        await client.mutation(api.cursors.flush, { room, moves: [inflight.move] }, { shardKey: room });
        pending.splice(0, inflight.count);
        inflight = undefined;
        // A move takes at most 64 points and stops at a pen-up, so the rest is sent by the next interval.
        changed ||= pending.length > 0;
    } catch (error) {
        changed = true;
        status.textContent = `write failed: ${error.message ?? error}`;
    } finally {
        inFlight = false;
    }
};

queryEl.textContent = `SELECT client, color, width, x, y, pen, points FROM cursors WHERE room = '${room}' ORDER BY client`;

client.subscribe(
    api.cursors.list,
    { room },
    (rows) => {
        cursors = rows;
        status.textContent = `${rows.length} visitor${rows.length === 1 ? "" : "s"}`;
        renderTable();
    },
    {
        shardKey: room,
        onError: (error) => {
            status.textContent = `error: ${error.message ?? error}`;
        },
    },
);

client.subscribe(
    api.cursors.strokes,
    { room },
    (strokes) => {
        finished = strokes;
    },
    {
        shardKey: room,
        onError: (error) => {
            status.textContent = `error: ${error.message ?? error}`;
        },
    },
);

canvas.addEventListener("pointerdown", (event) => {
    drawing = true;
    latest = toWorld(event);
    pending.push({ ...latest, down: true });
    changed = true;
});

canvas.addEventListener("pointermove", (event) => {
    latest = toWorld(event);

    if (drawing) {
        pending.push({ ...latest, down: true });
    }

    changed = true;
});

/**
 * Lifting the pen adds its last point, marked up, so the flush that carries it ends the stroke there.
 * @param {PointerEvent} event the pointer-up event
 */
const endStroke = (event) => {
    if (drawing) {
        latest = toWorld(event);
        pending.push({ ...latest, down: false });
    }

    drawing = false;
    changed = true;
};
canvas.addEventListener("pointerup", endStroke);
canvas.addEventListener("pointerleave", endStroke);
canvas.addEventListener("pointercancel", endStroke);

const palette = document.querySelector("#palette");
COLORS.forEach((c) => {
    const button = document.createElement("button");

    button.className = "swatch";
    button.style.background = c;
    button.setAttribute("aria-label", `colour ${c}`);
    button.setAttribute("aria-pressed", String(c === color));
    button.addEventListener("click", () => {
        color = c;
        for (const other of palette.children) {
            other.setAttribute("aria-pressed", String(other === button));
        }
    });
    palette.append(button);
});

const widths = document.querySelector("#widths");
WIDTHS.forEach((w) => {
    const button = document.createElement("button");

    button.setAttribute("aria-label", `width ${w}`);
    button.setAttribute("aria-pressed", String(w === width));
    // The only values here are numbers from WIDTHS.
    // eslint-disable-next-line no-unsanitized/property -- the only interpolated values are numbers
    button.innerHTML = `<span class="dot" style="width:${w + 4}px;height:${w + 4}px"></span>`;
    button.addEventListener("click", () => {
        width = w;
        for (const other of widths.querySelectorAll("button")) {
            other.setAttribute("aria-pressed", String(other === button));
        }
    });
    widths.append(button);
});

setInterval(flush, FLUSH_MS);
setInterval(render, RENDER_MS);
// Visitors who stop flushing leave the room; this keeps an idle room's rows from piling up behind the live ones.
setInterval(() => {
    client.mutation(api.cursors.expire, { room }, { shardKey: room }).catch(() => {
        // a failed expiry leaves its rows for the next one
    });
}, 1000);
