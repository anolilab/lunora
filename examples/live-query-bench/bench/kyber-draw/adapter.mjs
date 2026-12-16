/* eslint-disable sonarjs/no-clear-text-protocols -- the adapter serves plain HTTP on loopback to the local page; these URLs never leave the machine */
// The server the Kyber draw page talks to, rebuilt on Lunora. The page (`src/`, copied unchanged from
// examples/draw in the Kyber repo) sends its pointer and stroke events, and reads three endpoints: `/api/demo/replay`,
// a server-sent `/api/demo/stream`, and `/api/demo/events`, a WebSocket with a POST fallback.
//
// The Kyber server keeps each visitor's pen in memory, writes every pen to Postgres in one statement every 50 ms, and
// builds its frames from a live query on that table. This adapter does the same with Lunora: it keeps the pens, writes
// them with `cursors.flush`, and builds the frames from a live `cursors.list` subscription.
//
// Not carried over from the Kyber server: blocks and address limits, the `events` log that `tail-prod.ts` reads, the
// rate limits, and the static hosting (Vite serves the page). A stroke's end that arrives in the same commit as its last
// points loses those points, so the page ends the stroke at the last point it saw.
//
//   pnpm dev                 # the Lunora worker, on :8787
//   pnpm draw:adapter        # this file, on :3415
//   pnpm draw:page           # the page, on :5182, proxying /api to :3415

import { createServer } from "node:http";

import { LunoraClient } from "lunorash/client";
import { WebSocketServer } from "ws";

import { api } from "../../lunora/_generated/api.ts";
import { COLOR_NAMES, EXTENT, isWidth, LIFETIME_MS } from "./src/world.ts";

const PORT = Number(process.env.PORT ?? 3415);
const ROOM = process.env.ROOM ?? "kyber-draw-r1";
const LUNORA_URL = process.env.LUNORA_URL ?? "http://localhost:8787";
const FLUSH_MS = 50;
const CURSOR_TTL_MS = 10_000;
const MAX_FLUSH_VISITORS = 64;
const COLORS = new Set(COLOR_NAMES);

const lunora = new LunoraClient({ url: LUNORA_URL });
const pens = new Map();
const seen = new Map();
const events = [];
const streams = new Set();
let lastId = Date.now() * 100;
let inFlight = false;

const clamp = (n) => Math.round(Math.min(EXTENT, Math.max(-EXTENT, n)));

/** A point within EXTENT of the centre, rounded, or undefined. */
function point(data) {
    const { x, y } = data;

    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) {
        return undefined;
    }

    const at = { x: clamp(x), y: clamp(y) };

    if (typeof data.t === "number" && Number.isFinite(data.t)) {
        at.t = Math.round(data.t * 10) / 10;
    }

    return at;
}

/** An event in the shape its type takes, every value checked, or undefined. As the Kyber server checks them. */
function clean(type, data) {
    if (type === "color_changed") {
        return COLORS.has(data.color) ? { color: data.color } : undefined;
    }

    if (type === "width_changed") {
        return isWidth(data.width) ? { width: data.width } : undefined;
    }

    const p = point(data);

    if (!p) {
        return undefined;
    }

    if (type === "cursor_moved" || type === "drag_moved" || type === "drag_ended") {
        return p;
    }

    if (type !== "clicked" && type !== "drag_started") {
        return undefined;
    }

    if (!COLORS.has(data.color) || !isWidth(data.width)) {
        return undefined;
    }

    return { ...p, color: data.color, width: data.width };
}

function penOf(clientId) {
    let pen = pens.get(clientId);

    if (!pen) {
        pen = { x: 0, y: 0, t: null, color: "purple", width: 8, down: false, points: [], seq: 0, dirty: true };
        pens.set(clientId, pen);
    }

    return pen;
}

function broadcast(frame) {
    const text = `data: ${JSON.stringify(frame)}\n\n`;

    for (const res of streams) {
        if (res.writableEnded || res.destroyed) {
            streams.delete(res);
            continue;
        }

        res.write(text);
    }
}

/** Stores an event as the page drew it, and sends it to every stream. */
function emit(type, client, data, t) {
    const row = { id: ++lastId, type, data, client, at: Date.now(), ...(t === undefined ? {} : { t }) };

    events.push(row);
    broadcast({ kind: "batch", now: Date.now(), sent: {}, events: [row] });
}

/** Applies one event from a page to its visitor's pen. Drawing events wait in `points` for the next flush. */
function apply(clientId, type, data) {
    const cleaned = clean(type, data);

    if (!cleaned) {
        return;
    }

    const pen = penOf(clientId);

    if (type === "color_changed" || type === "width_changed") {
        const key = type === "color_changed" ? "color" : "width";

        if (pen[key] !== cleaned[key]) {
            pen[key] = cleaned[key];
            pen.dirty = true;
            emit(type, clientId, cleaned);
        }

        return;
    }

    const t = cleaned.t;

    if (type === "clicked") {
        emit("clicked", clientId, { x: cleaned.x, y: cleaned.y, color: cleaned.color, width: cleaned.width }, t);
        return;
    }

    pen.x = cleaned.x;
    pen.y = cleaned.y;
    pen.t = t ?? pen.t;

    if (type === "drag_started") {
        pen.down = true;
        pen.color = cleaned.color;
        pen.width = cleaned.width;
        pen.points.push({ x: cleaned.x, y: cleaned.y, t });
    } else if (type === "drag_moved" && pen.down) {
        pen.points.push({ x: cleaned.x, y: cleaned.y, t });
    } else if (type === "drag_ended" && pen.down) {
        pen.down = false;
        pen.points.push({ x: cleaned.x, y: cleaned.y, t });
    }

    pen.dirty = true;
}

/** Applies one posted batch. Returns false when the body is not a batch this adapter takes. */
function ingest(body) {
    if (!body || typeof body !== "object" || typeof body.clientId !== "string" || body.clientId.length === 0 || body.clientId.length > 64) {
        return false;
    }

    for (const ev of Array.isArray(body.events) ? body.events.slice(0, 256) : []) {
        apply(body.clientId, String(ev?.type), ev?.data ?? {});
    }

    return true;
}

/** Writes every pen that changed since the last flush, in one commit per 64 visitors. */
async function flush() {
    if (inFlight) {
        return;
    }

    const moves = [];

    for (const [clientId, pen] of pens) {
        if (!pen.dirty) {
            continue;
        }

        moves.push({
            client: clientId,
            seq: ++pen.seq,
            x: pen.x,
            y: pen.y,
            down: pen.down,
            t: pen.t ?? undefined,
            color: pen.color,
            width: pen.width,
            points: pen.points.splice(0),
        });
        pen.dirty = false;

        if (moves.length === MAX_FLUSH_VISITORS) {
            break;
        }
    }

    if (moves.length === 0) {
        return;
    }

    inFlight = true;

    try {
        await lunora.mutation(api.cursors.flush, { room: ROOM, moves }, { shardKey: ROOM });
    } catch (error) {
        console.error("flush failed:", error.message ?? error);
    } finally {
        inFlight = false;
    }
}

/**
 * Turns each live `cursors.list` result into the events the page draws, which is what the Kyber server does with its
 * commits: a stroke that grew gets `drag_started` and `drag_moved`, and one that ended gets `drag_ended`.
 */
function onRows(rows) {
    const now = Date.now();
    const drawn = [];
    const cursors = [];

    for (const row of rows) {
        const stroke = row.stroke ?? [];
        const before = seen.get(row.client) ?? { count: 0, last: undefined, changed: 0, seq: -1 };

        if (row.seq !== before.seq) {
            before.changed = now;
            before.seq = row.seq;
        }

        let count = before.count;

        if (count > 0 && stroke.length < count) {
            drawn.push({ type: "drag_ended", client: row.client, data: { x: before.last.x, y: before.last.y }, t: before.last.t });
            count = 0;
        }

        for (const p of stroke.slice(count)) {
            const type = count === 0 ? "drag_started" : "drag_moved";
            const data = count === 0 ? { x: p.x, y: p.y, color: row.color, width: row.width } : { x: p.x, y: p.y };

            drawn.push({ type, client: row.client, data, t: p.t });
            count++;
        }

        if (!row.down && count > 0 && stroke.length === count) {
            drawn.push({ type: "drag_ended", client: row.client, data: { x: stroke.at(-1).x, y: stroke.at(-1).y }, t: stroke.at(-1).t });
            count = 0;
        }

        before.count = count;
        before.last = stroke.at(-1) ?? before.last;
        seen.set(row.client, before);

        if (now - before.changed < CURSOR_TTL_MS) {
            cursors.push([row.client, row.x, row.y, row.color, row.width, row.down ? 1 : 0, now, row.t ?? null, []]);
        }
    }

    for (const d of drawn) {
        events.push({ id: ++lastId, type: d.type, data: d.data, client: d.client, at: now, ...(d.t === undefined ? {} : { t: d.t }) });
    }

    if (drawn.length > 0) {
        broadcast({ kind: "batch", now, sent: {}, events: events.slice(-drawn.length) });
    }

    broadcast({ kind: "cursors", now, cursors });
}

/** Largest POST body the adapter reads. A flush is a few hundred bytes; anything larger is refused unread. */
const MAX_BODY_BYTES = 64 * 1024;

class BodyTooLarge extends Error {}

function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;

        req.on("data", (chunk) => {
            size += chunk.length;

            if (size > MAX_BODY_BYTES) {
                req.destroy();
                reject(new BodyTooLarge("body too large"));

                return;
            }

            chunks.push(chunk);
        });
        req.on("end", () => {
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
            } catch (error) {
                reject(error);
            }
        });
        req.on("error", reject);
    });
}

function prune() {
    const cutoff = Date.now() - LIFETIME_MS;

    while (events.length && events[0].at < cutoff) {
        events.shift();
    }
}

const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://adapter");

    if (req.method === "GET" && url.pathname === "/api/demo/health") {
        return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true }));
    }

    if (req.method === "GET" && url.pathname === "/api/demo/replay") {
        prune();
        const doc = { now: Date.now(), lastId, events: events.filter((e) => e.at >= Date.now() - LIFETIME_MS) };

        return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(doc));
    }

    if (req.method === "GET" && url.pathname === "/api/demo/stream") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
        const since = Number(url.searchParams.get("since") ?? 0);
        const missed = events.filter((e) => e.id > since);

        if (missed.length > 0) {
            res.write(`data: ${JSON.stringify({ kind: "batch", now: Date.now(), sent: {}, events: missed })}\n\n`);
        }

        streams.add(res);
        req.on("close", () => streams.delete(res));
        return;
    }

    if (req.method === "POST" && url.pathname === "/api/demo/events") {
        let accepted = false;

        try {
            accepted = ingest(await readBody(req));
        } catch (error) {
            return res.writeHead(error instanceof BodyTooLarge ? 413 : 400).end();
        }

        return res.writeHead(accepted ? 204 : 400).end();
    }

    res.writeHead(404).end();
});

const sockets = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
    if (new URL(req.url ?? "/", "http://adapter").pathname !== "/api/demo/events") {
        return socket.destroy();
    }

    sockets.handleUpgrade(req, socket, head, (ws) => {
        ws.on("message", (data) => {
            try {
                ingest(JSON.parse(String(data)));
            } catch {
                // a frame that isn't JSON is dropped, as the Kyber server does
            }
        });
    });
});

lunora.subscribe(api.cursors.list, { room: ROOM }, onRows, {
    shardKey: ROOM,
    onError: (error) => console.error("subscription failed:", error.message ?? error),
});

setInterval(() => {
    for (const res of streams) {
        res.write(`data: ${JSON.stringify({ kind: "status", now: Date.now(), pg: "lunora", kyber: "", subscribers: streams.size })}\n\n`);
    }
}, 1000).unref();

setInterval(flush, FLUSH_MS).unref();

server.listen(PORT, "127.0.0.1", () => {
    console.log(`draw adapter on http://127.0.0.1:${PORT}, room ${ROOM}`);
});
