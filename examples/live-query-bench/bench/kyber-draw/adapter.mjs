// The server the Kyber draw page talks to, rebuilt on Lunora. The page (`src/`, copied unchanged from
// examples/draw in the Kyber repo) sends its pointer and stroke events, and reads three endpoints: `/api/demo/replay`,
// a server-sent `/api/demo/stream`, and `/api/demo/events`, a WebSocket with a POST fallback.
//
// The Kyber server keeps each visitor's pen in memory, writes every pen to Postgres in one statement every 50 ms, and
// builds its frames from a live query on that table. This adapter does the same with Lunora: it keeps the pens, writes
// them with `cursors.flush`, and builds the frames from a live `cursors.feed` subscription.
//
// Not carried over from the Kyber server: blocks and address limits, the `events` log that `tail-prod.ts` reads, the
// rate limits, and the static hosting (Vite serves the page). A room holds 64 visitors at a time; a visitor idle for
// ten seconds leaves it, and so does its row in Lunora.
//
//   pnpm dev                 # the Lunora worker, on :8787
//   pnpm draw:adapter        # this file, on :3415
//   pnpm draw:page           # the page, on :5182, proxying /api to :3415

import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

import { LunoraClient } from "lunorash/client";
import { WebSocketServer } from "ws";

import { COLOR_NAMES, EXTENT, isWidth, LIFETIME_MS } from "#kyber-draw/world";
import { api } from "#lunora/_generated/api";

import { takeMove } from "../stroke-batch.mjs";

const PORT = Number(process.env.PORT ?? 3415);
const ROOM = process.env.ROOM ?? "kyber-draw-r1";
const LUNORA_URL = process.env.LUNORA_URL ?? "http://localhost:8787";
const FLUSH_MS = 50;
const UPKEEP_MS = 1000;
/** Matches `CURSOR_TTL_MS` in lunora/cursors.ts: a visitor idle this long leaves the room. */
const CURSOR_TTL_MS = 10_000;
/** A pen with nothing to send is kept this long, so a visitor's colour and width survive a pause. */
const PEN_IDLE_MS = LIFETIME_MS;
/** Visitors one room holds at once. A new one is refused until a pen goes idle. */
const MAX_VISITORS = 64;
const MAX_CLIENT_ID = 64;
/** Events one POST or WebSocket frame may carry. */
const MAX_EVENTS = 256;
/** Largest body the adapter keeps, for a POST or a WebSocket frame. A flush is a few hundred bytes. */
const MAX_BODY_BYTES = 64 * 1024;
const COLORS = new Set(COLOR_NAMES);

const lunora = new LunoraClient({ url: LUNORA_URL });
const pens = new Map();
const feedState = { seen: new Map(), progress: new Map() };
const events = [];
const streams = new Set();
let lastId = Date.now() * 100;
let inFlight = false;

const clamp = (n) => Math.round(Math.min(EXTENT, Math.max(-EXTENT, n)));

/**
 * A point within EXTENT of the centre, rounded, or undefined.
 * @param {object} data the event data the page sent
 * @returns {{ x: number, y: number, t?: number } | undefined} the point within EXTENT, or undefined when a coordinate is not a number
 */
const point = (data) => {
    const { x, y } = data;

    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) {
        return undefined;
    }

    const at = { x: clamp(x), y: clamp(y) };

    if (typeof data.t === "number" && Number.isFinite(data.t)) {
        at.t = Math.round(data.t * 10) / 10;
    }

    return at;
};

/**
 * An event in the shape its type takes, every value checked, or undefined. As the Kyber server checks them.
 * @param {string} type the event type
 * @param {object} data the event data the page sent
 * @returns {object | undefined} the checked values, or undefined
 */
const clean = (type, data) => {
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
};

/**
 * The pen a visitor draws with, made on first use while the room has room for it. Undefined when it does not.
 * @param {Map<string, object>} penMap the pens by visitor
 * @param {string} clientId the visitor
 * @returns {object | undefined} its pen, or undefined when the room is full
 */
const penOf = (penMap, clientId) => {
    let pen = penMap.get(clientId);

    if (!pen && penMap.size < MAX_VISITORS) {
        pen = { x: 0, y: 0, t: null, color: "purple", width: 8, down: false, points: [], seq: 0, dirty: true, at: Date.now() };
        penMap.set(clientId, pen);
    }

    return pen;
};

const broadcast = (frame) => {
    const text = `data: ${JSON.stringify(frame)}\n\n`;

    for (const res of streams) {
        if (res.writableEnded || res.destroyed) {
            streams.delete(res);
            continue;
        }

        res.write(text);
    }
};

/**
 * Stores an event as the page drew it, and sends it to every stream.
 * @param {string} type the event type
 * @param {string} client the visitor it belongs to
 * @param {object} data the event payload
 * @param {number | undefined} t the page's clock, when it sent one
 */
const emit = (type, client, data, t) => {
    const row = { id: ++lastId, type, data, client, at: Date.now(), ...(t === undefined ? {} : { t }) };

    events.push(row);
    broadcast({ kind: "batch", now: Date.now(), sent: {}, events: [row] });
};

/**
 * Applies one event from a page to its visitor's pen. Drawing events wait in `points` for the next flush. Each point
 * records whether the pen is down after it, so a flush can cut its points at a stroke's end.
 * @param {Map<string, object>} penMap the pens by visitor
 * @param {string} clientId the visitor
 * @param {string} type the event type
 * @param {object} data the event data the page sent
 */
const apply = (penMap, clientId, type, data) => {
    const cleaned = clean(type, data);

    if (!cleaned) {
        return;
    }

    if (type === "clicked") {
        emit("clicked", clientId, { x: cleaned.x, y: cleaned.y, color: cleaned.color, width: cleaned.width }, cleaned.t);
        return;
    }

    const pen = penOf(penMap, clientId);

    if (!pen) {
        return;
    }

    pen.at = Date.now();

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

    pen.x = cleaned.x;
    pen.y = cleaned.y;
    pen.t = t ?? pen.t;

    if (type === "drag_started") {
        pen.down = true;
        pen.color = cleaned.color;
        pen.width = cleaned.width;
        pen.points.push({ x: cleaned.x, y: cleaned.y, t, down: true });
    } else if (type === "drag_moved" && pen.down) {
        pen.points.push({ x: cleaned.x, y: cleaned.y, t, down: true });
    } else if (type === "drag_ended" && pen.down) {
        pen.down = false;
        pen.points.push({ x: cleaned.x, y: cleaned.y, t, down: false });
    }

    pen.dirty = true;
};

/**
 * Applies one posted batch to `penMap`. Returns false when the body is not a batch this adapter takes.
 * @param {unknown} body the parsed POST or frame body, checked here
 * @param {Map<string, object>} penMap the pens to update
 * @returns {boolean} false when the body is not a batch this adapter takes
 */
export const ingest = (body, penMap) => {
    if (
        !body ||
        typeof body !== "object" ||
        typeof body.clientId !== "string" ||
        body.clientId.length === 0 ||
        body.clientId.length > MAX_CLIENT_ID ||
        !Array.isArray(body.events)
    ) {
        return false;
    }

    for (const ev of body.events.slice(0, MAX_EVENTS)) {
        apply(penMap, body.clientId, String(ev?.type), ev?.data ?? {});
    }

    return true;
};

/**
 * Sends each changed pen's next move in one write, at most MAX_VISITORS moves. A move stays with its pen until the write
 * that carries it has committed, and a failed write sends the same move again under the same op: `cursors.flush` applies
 * an op once, so a write that committed before its reply was lost is not applied twice.
 * @param {Map<string, object>} penMap the pens by visitor
 * @param {(moves: Array<{ client: string, op: string, seq: number, down: boolean, points: Array<{ x: number, y: number }> }>) => Promise<void>} send writes the moves, and resolves once they commit
 */
export const flushPens = async (penMap, send) => {
    const batch = [];

    for (const [clientId, pen] of penMap) {
        if (pen.inflight === undefined) {
            if (!pen.dirty) {
                continue;
            }

            const { count, down } = takeMove(pen.points, pen.down);

            pen.inflight = {
                count,
                move: {
                    client: clientId,
                    op: randomUUID(),
                    seq: ++pen.seq,
                    x: pen.x,
                    y: pen.y,
                    down,
                    t: pen.t ?? undefined,
                    color: pen.color,
                    width: pen.width,
                    points: pen.points.slice(0, count).map(({ x, y, t }) => ({ x, y, t })),
                },
            };
        }

        pen.dirty = false;
        batch.push({ pen, count: pen.inflight.count, move: pen.inflight.move });

        if (batch.length === MAX_VISITORS) {
            break;
        }
    }

    if (batch.length === 0) {
        return;
    }

    try {
        await send(batch.map(({ move }) => move));
    } catch (error) {
        for (const { pen } of batch) {
            pen.dirty = true;
        }

        throw error;
    }

    for (const { pen, count } of batch) {
        pen.points.splice(0, count);
        pen.inflight = undefined;

        if (pen.points.length > 0) {
            pen.dirty = true;
        }
    }
};

const flush = async () => {
    if (inFlight) {
        return;
    }

    inFlight = true;

    try {
        await flushPens(pens, (moves) => lunora.mutation(api.cursors.flush, { room: ROOM, moves }, { shardKey: ROOM }));
    } catch (error) {
        console.error("flush failed:", error.message ?? error);
    } finally {
        inFlight = false;
    }
};

const drawnEvent = (type, client, data, t) => ({ type, client, data, t });

/**
 * Identifies a stroke: its visitor and the id its cursor row carried. A stored stroke and its live row share it, and two
 * strokes of one visitor that share a clock time do not.
 * @param {string} client the visitor
 * @param {string} strokeId the stroke's id
 * @returns {string} the key
 */
const strokeKey = (client, strokeId) => JSON.stringify([client, strokeId]);

/**
 * Orders one visitor's strokes by start. At the same clock time a finished stroke comes first, since an open one there is
 * the newer of the two.
 * @param {{ strokeAt: number, finished: boolean }} a one stroke
 * @param {{ strokeAt: number, finished: boolean }} b another stroke
 * @returns {number} the order
 */
const byStart = (a, b) => a.strokeAt - b.strokeAt || Number(b.finished) - Number(a.finished);

/**
 * Draws the points of one stroke the page has not seen yet, then the stroke's end once it has finished. `progress` keeps
 * what each stroke has sent, so a stroke that a later update delivers again draws nothing twice.
 * @param {Map<string, object>} progress what each stroke has already sent, updated in place
 * @param {Array<object>} drawn the drawing events, appended to
 * @param {{ client: string, strokeId: string, strokeAt: number, color: string, width: number, points: Array<{ x: number, y: number, t?: number }>, finished: boolean }} stroke the stroke as the feed has it
 * @param {number} now the time of this result
 */
const drawStroke = (progress, drawn, stroke, now) => {
    const key = strokeKey(stroke.client, stroke.strokeId);
    const sent = progress.get(key) ?? { count: 0, ended: false, last: undefined, touched: now };

    for (const p of stroke.points.slice(sent.count)) {
        const started = sent.count === 0;
        const data = started ? { x: p.x, y: p.y, color: stroke.color, width: stroke.width } : { x: p.x, y: p.y };

        drawn.push(drawnEvent(started ? "drag_started" : "drag_moved", stroke.client, data, p.t));
        sent.count++;
        sent.last = p;
    }

    if (stroke.finished && !sent.ended && sent.count > 0) {
        drawn.push(drawnEvent("drag_ended", stroke.client, { x: sent.last.x, y: sent.last.y }, sent.last.t));
        sent.ended = true;
    }

    sent.touched = now;
    progress.set(key, sent);
};

/**
 * Draws a set of strokes, each visitor's in start order, because the page draws each `drag_moved` into the stroke its
 * visitor opened last.
 * @param {Array<object>} strokes the strokes to draw, from any visitors
 * @param {Array<object>} drawn the drawing events, appended to
 * @param {{ seen: Map<string, object>, progress: Map<string, object> }} state what the adapter has already sent, updated in place
 * @param {number} now the time of this result
 */
const drawStrokes = (strokes, drawn, state, now) => {
    const byClient = new Map();

    for (const stroke of strokes) {
        byClient.set(stroke.client, [...(byClient.get(stroke.client) ?? []), stroke]);
    }

    for (const list of byClient.values()) {
        list.sort(byStart);

        for (const stroke of list) {
            drawStroke(state.progress, drawn, stroke, now);
        }
    }
};

/**
 * A stored stroke, as the stroke the page draws.
 * @param {{ client: string, strokeId: string, strokeAt: number, color: string, width: number, points: Array<{ x: number, y: number, t?: number }> }} stored one stored stroke
 * @returns {object} the stroke, finished
 */
const finishedStroke = (stored) => {
    return {
        client: stored.client,
        color: stored.color,
        finished: true,
        points: stored.points,
        strokeAt: stored.strokeAt,
        strokeId: stored.strokeId,
        width: stored.width,
    };
};

/**
 * A visitor's live row, as the stroke it is drawing: finished once its pen has lifted.
 * @param {{ client: string, strokeId: string, strokeAt: number, color: string, width: number, stroke: Array<{ x: number, y: number, t?: number }>, down: boolean }} row one row of the feed
 * @returns {object} the stroke
 */
const liveStroke = (row) => {
    return { client: row.client, color: row.color, finished: !row.down, points: row.stroke, strokeAt: row.strokeAt, strokeId: row.strokeId, width: row.width };
};

/**
 * Turns one `cursors.feed` result into the drawing events the page needs, and the cursors it shows. A stroke that finished
 * between two updates arrives in `feed.strokes`, so no point of it is lost. `state` keeps each visitor's cursor freshness
 * and each stroke's progress, and is updated here.
 * @param {{ rows: Array<object>, strokes: Array<object> }} feed the visitors' rows, and the newest strokes finished in the last minute
 * @param {{ seen: Map<string, object>, progress: Map<string, object> }} state what the adapter has already sent, updated in place
 * @param {number} now the time of this result
 * @returns {{ drawn: Array<{ type: string, client: string, data: Record<string, number | string>, t?: number }>, cursors: unknown[][] }} the drawing events to send and the cursors to show
 */
export const diffFeed = (feed, state, now) => {
    const drawn = [];
    const cursors = [];
    const present = new Set();
    const stored = new Set(feed.strokes.map((s) => strokeKey(s.client, s.strokeId)));
    const strokes = feed.strokes.map((s) => finishedStroke(s));

    for (const row of feed.rows) {
        present.add(row.client);

        // The store holds the whole stroke of a finished row, so the row adds nothing to it.
        if (!stored.has(strokeKey(row.client, row.strokeId))) {
            strokes.push(liveStroke(row));
        }
    }

    drawStrokes(strokes, drawn, state, now);

    for (const row of feed.rows) {
        const before = state.seen.get(row.client) ?? { seq: undefined, changed: now };

        if (row.seq !== before.seq) {
            before.changed = now;
            before.seq = row.seq;
        }

        state.seen.set(row.client, before);

        if (now - before.changed < CURSOR_TTL_MS) {
            cursors.push([row.client, row.x, row.y, row.color, row.width, row.down ? 1 : 0, now, row.t ?? null, []]);
        }
    }

    for (const id of state.seen.keys()) {
        if (!present.has(id)) {
            state.seen.delete(id);
        }
    }

    for (const [key, sent] of state.progress) {
        if (sent.touched < now - LIFETIME_MS) {
            state.progress.delete(key);
        }
    }

    return { drawn, cursors };
};

/**
 * Draws every stroke the room retains. `cursors.feed` carries only the newest of them, so a fresh subscription reads the
 * rest of the window page by page first. A stroke that a page and the feed both carry draws once, since `progress` is
 * keyed by the stroke.
 * @param {(cursor: string | undefined) => Promise<{ strokes: Array<object>, continueCursor: string | null, isDone: boolean }>} fetchPage reads one page of stored strokes
 * @param {{ seen: Map<string, object>, progress: Map<string, object> }} state what the adapter has already sent, updated in place
 * @param {number} now the time of this result
 * @returns {Promise<Array<{ type: string, client: string, data: Record<string, number | string>, t?: number }>>} the drawing events to send
 */
export const catchUp = async (fetchPage, state, now) => {
    const strokes = [];
    let cursor;
    let isDone = false;

    while (!isDone) {
        const page = await fetchPage(cursor);

        strokes.push(...page.strokes.map((s) => finishedStroke(s)));
        isDone = page.isDone;
        cursor = page.continueCursor ?? undefined;
    }

    const drawn = [];

    drawStrokes(strokes, drawn, state, now);

    return drawn;
};

/**
 * Stores drawing events in the log and sends them to every stream.
 * @param {Array<{ type: string, client: string, data: object, t?: number }>} drawn the events, in order
 * @param {number} now the time they were drawn
 */
const publish = (drawn, now) => {
    for (const d of drawn) {
        events.push({ id: ++lastId, type: d.type, data: d.data, client: d.client, at: now, ...(d.t === undefined ? {} : { t: d.t }) });
    }

    if (drawn.length > 0) {
        broadcast({ kind: "batch", now, sent: {}, events: events.slice(-drawn.length) });
    }
};

const onFeed = (feed) => {
    const now = Date.now();
    const { drawn, cursors } = diffFeed(feed, feedState, now);

    publish(drawn, now);
    broadcast({ kind: "cursors", now, cursors });
};

class BodyTooLarge extends Error {}

/**
 * Reads a JSON body of at most MAX_BODY_BYTES. A larger one is read to its end and refused, not cut off, so the
 * connection stays open for the 413 the caller sends back.
 * @param {import("node:http").IncomingMessage} req the incoming request
 * @returns {Promise<object>} the parsed JSON body; rejects when it is too large or not JSON
 */
const readBody = (req) => {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;

        req.on("data", (chunk) => {
            size += chunk.length;

            if (size <= MAX_BODY_BYTES) {
                chunks.push(chunk);
            }
        });
        req.on("end", () => {
            if (size > MAX_BODY_BYTES) {
                reject(new BodyTooLarge("body too large"));
                return;
            }

            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
            } catch (error) {
                reject(error);
            }
        });
        req.on("error", reject);
    });
};

/**
 * Drops events no page can still draw, so a stream catch-up does not scan the whole session.
 * @param {Array<object>} log the event log, pruned in place
 * @param {number} now the current time
 */
export const prune = (log, now) => {
    const cutoff = now - LIFETIME_MS;

    while (log.length > 0 && log[0].at < cutoff) {
        log.shift();
    }
};

/**
 * Frees the pens of visitors who have been idle a while and have nothing left to send.
 * @param {Map<string, object>} penMap the pens, pruned in place
 * @param {number} now the current time
 */
export const evictIdle = (penMap, now) => {
    for (const [clientId, pen] of penMap) {
        if (!pen.dirty && pen.points.length === 0 && now - pen.at > PEN_IDLE_MS) {
            penMap.delete(clientId);
        }
    }
};

/**
 * The adapter's HTTP routes. Exported so the tests drive the handler the server runs.
 * @param {import("node:http").IncomingMessage} req the incoming request
 * @param {import("node:http").ServerResponse} res the response to write
 * @returns {Promise<void>} once the response is written
 */
export const handle = async (req, res) => {
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- a placeholder origin to parse the request path; nothing is fetched from it
    const url = new URL(req.url ?? "/", "http://adapter");

    if (req.method === "GET" && url.pathname === "/api/demo/health") {
        return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true }));
    }

    if (req.method === "GET" && url.pathname === "/api/demo/replay") {
        prune(events, Date.now());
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
        let body;

        try {
            body = await readBody(req);
        } catch (error) {
            return res.writeHead(error instanceof BodyTooLarge ? 413 : 400).end();
        }

        return res.writeHead(ingest(body, pens) ? 204 : 400).end();
    }

    return res.writeHead(404).end();
};

/**
 * Accepts the page's WebSocket on `/api/demo/events`. Frames above MAX_BODY_BYTES are closed by the socket layer.
 * @param {import("node:http").Server} server the HTTP server to accept upgrades on
 */
export const attachSockets = (server) => {
    const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY_BYTES });

    server.on("upgrade", (req, socket, head) => {
        // eslint-disable-next-line sonarjs/no-clear-text-protocols -- a placeholder origin to parse the request path; nothing is fetched from it
        if (new URL(req.url ?? "/", "http://adapter").pathname !== "/api/demo/events") {
            return socket.destroy();
        }

        sockets.handleUpgrade(req, socket, head, (ws) => {
            // An oversized frame emits an error on this socket. Without a listener it is thrown, and that stops the adapter for
            // every visitor; the socket itself is already closed with 1009.
            ws.on("error", () => {});
            ws.on("message", (data) => {
                try {
                    ingest(JSON.parse(String(data)), pens);
                } catch {
                    // a frame that isn't JSON is dropped, as the Kyber server does
                }
            });
        });
    });
};

const upkeep = () => {
    const now = Date.now();

    evictIdle(pens, now);
    prune(events, now);
    lunora.mutation(api.cursors.expire, { room: ROOM }, { shardKey: ROOM }).catch((error) => {
        console.error("expire failed:", error.message ?? error);
    });
};

export const start = () => {
    const server = createServer(handle);

    attachSockets(server);

    // The feed carries only the newest strokes, so the first snapshots wait until the rest of the retained window is drawn.
    // Otherwise an older stroke of a visitor could be drawn after a newer one.
    let ready = false;
    let latest;

    lunora.subscribe(
        api.cursors.feed,
        { room: ROOM },
        (feed) => {
            if (ready) {
                onFeed(feed);
            } else {
                latest = feed;
            }
        },
        {
            shardKey: ROOM,
            onError: (error) => console.error("subscription failed:", error.message ?? error),
        },
    );

    const restore = async () => {
        try {
            publish(
                await catchUp((cursor) => lunora.query(api.cursors.strokePage, { room: ROOM, cursor }, { shardKey: ROOM }), feedState, Date.now()),
                Date.now(),
            );
        } catch (error) {
            console.error("catch-up failed:", error.message ?? error);
        }

        ready = true;

        if (latest !== undefined) {
            onFeed(latest);
        }
    };

    void restore();

    setInterval(() => {
        for (const res of streams) {
            res.write(`data: ${JSON.stringify({ kind: "status", now: Date.now(), pg: "lunora", kyber: "", subscribers: streams.size })}\n\n`);
        }
    }, 1000).unref();

    setInterval(flush, FLUSH_MS).unref();
    setInterval(upkeep, UPKEEP_MS).unref();

    server.listen(PORT, "127.0.0.1", () => {
        console.log(`draw adapter on http://127.0.0.1:${PORT}, room ${ROOM}`);
    });
};

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
    start();
}
