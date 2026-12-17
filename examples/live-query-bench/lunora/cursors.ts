import { mutation, query, v } from "#lunora/_generated/server.js";

/** Visitors one room can hold. The harness uses eight, as the draw screenshot does. */
const MAX_VISITORS = 64;

/** Rows `expire` reads from one room in a pass. The adapter's visitor cap keeps a room well below it. */
const MAX_ROOM_ROWS = 256;

/** Points a visitor's open stroke keeps before it is finished and stored, so one row stays small. */
const MAX_STROKE_POINTS = 400;

/** Points one move may carry. A flush sends the points sampled since the last one, so this is generous. */
const MAX_MOVE_POINTS = 64;

/** A visitor that has not flushed for this long is removed from its room. The adapter drops idle cursors at the same age. */
const CURSOR_TTL_MS = 10_000;

/** Finished strokes one room returns, newest first. */
const STROKES_SHOWN = 150;

/** Finished strokes one `feed` read returns: the room's strokes of the last minute, newest first. */
const FEED_STROKES = 512;

/** Finished strokes one `strokePage` read returns. */
const STROKE_PAGE = 200;

/** The draw page forgets a stroke this long after it ends, so a stored stroke older than this is removed. */
const STROKE_TTL_MS = 60_000;

const point = v.object({ x: v.number(), y: v.number(), t: v.optional(v.number()) });

type Point = { t?: number; x: number; y: number };

type StrokeRow = { _id: string; client: string; color: string; points: Point[]; strokeAt: number; strokeId: string; width: number };

type VisitorRow = {
    client: string;
    color?: string;
    down: boolean;
    seq: number;
    stroke?: Point[];
    strokeAt?: number;
    strokeId?: string;
    t?: number;
    width?: number;
    x: number;
    y: number;
};

/**
 * What one flush leaves a visitor's row with, and the stroke it finishes, if any. While the pen is down the row holds the
 * open stroke. When the pen lifts, or the stroke reaches `MAX_STROKE_POINTS`, the row keeps the finished stroke until the
 * next one starts, so a subscriber still sees the points of the flush that ended it. `strokeAt` tells one stroke from the
 * next. A full stroke on a row whose pen is still down is already stored, so the row's next points start a new stroke.
 *
 * `strokeId` is the op of the move that started the stroke. A move starts at most one stroke and an op is unique to its
 * write, so the id tells two strokes apart even when they share a clock time, and it is the same on retry.
 */
const strokeAfter = (
    row: { down: boolean; stroke?: Point[]; strokeAt?: number; strokeId?: string } | null,
    down: boolean,
    points: Point[],
    now: number,
    op: string,
): { finished?: Point[]; stroke: Point[]; strokeAt?: number; strokeId?: string } => {
    if (row?.down && (row.stroke?.length ?? 0) < MAX_STROKE_POINTS) {
        const stroke = [...(row.stroke ?? []), ...points];

        if (!down || stroke.length >= MAX_STROKE_POINTS) {
            return { finished: stroke, stroke, strokeAt: row.strokeAt, strokeId: row.strokeId };
        }

        return { stroke, strokeAt: row.strokeAt, strokeId: row.strokeId };
    }

    if (down) {
        return { stroke: [...points], strokeAt: now, strokeId: op };
    }

    // The pen was up. Points that arrive with a pen-up start and end a stroke inside this one flush.
    if (points.length > 0) {
        return { finished: [...points], stroke: [...points], strokeAt: now, strokeId: op };
    }

    return { stroke: row?.stroke ?? [], strokeAt: row?.strokeAt, strokeId: row?.strokeId };
};

/** A visitor's row as the page reads it, with the defaults a row written before a field existed takes. */
const visitor = ({ client, seq, x, y, down, t, color, width, stroke, strokeAt, strokeId }: VisitorRow) => {
    return {
        client,
        seq,
        x,
        y,
        down,
        t: t ?? null,
        color: color ?? "purple",
        width: width ?? 8,
        stroke: stroke ?? [],
        strokeAt: strokeAt ?? 0,
        strokeId: strokeId ?? "",
    };
};

const move = v.object({
    client: v.string().max(64),
    // Stable for one write: a retry after a lost reply sends the same op, and the server applies it once.
    op: v.string().max(64),
    seq: v.number(),
    x: v.number(),
    y: v.number(),
    down: v.boolean(),
    t: v.optional(v.number()),
    color: v.optional(v.string().max(32)),
    width: v.optional(v.number()),
    points: v.optional(v.array(point)),
});

/** Every visitor's newest pointer sample and open stroke in one room, in client order. */
export const list = query.input({ room: v.string().max(128) }).query(async ({ args, ctx }) => {
    const rows = await ctx.db
        .query("cursors")
        .withIndex("by_room_client", (q) => q.eq("room", args.room))
        .take(MAX_VISITORS);

    return rows.map((row) => visitor(row));
});

/** A stored stroke as the draw adapter reads it. */
const storedStroke = ({ _id, client, strokeAt, strokeId, color, width, points }: StrokeRow) => {
    return { id: _id, client, color, points, strokeAt, strokeId, width };
};

/**
 * What the draw adapter draws, in one read: every visitor's row and every stroke that finished in the last
 * `STROKE_TTL_MS`. One read keeps the two consistent, so a stroke that finished between two updates still arrives.
 */
export const feed = query.input({ room: v.string().max(128) }).query(async ({ args, ctx }) => {
    const rows = await ctx.db
        .query("cursors")
        .withIndex("by_room_client", (q) => q.eq("room", args.room))
        .take(MAX_VISITORS);
    const strokes = await ctx.db
        .query("strokes")
        .withIndex("by_room_at", (q) => q.eq("room", args.room).gte("at", ctx.now - STROKE_TTL_MS))
        .order("desc")
        .take(FEED_STROKES);

    return {
        rows: rows.map((row) => visitor(row)),
        strokes: strokes.map((row) => storedStroke(row)),
    };
});

/**
 * One page of the room's strokes finished in the last `STROKE_TTL_MS`, newest first. `feed` carries only the newest
 * `FEED_STROKES`, so the adapter's catch-up walks the rest of the window through this query, page by page.
 */
export const strokePage = query.input({ room: v.string().max(128), cursor: v.optional(v.string()) }).query(async ({ args, ctx }) => {
    const page = await ctx.db
        .query("strokes")
        .withIndex("by_room_at", (q) => q.eq("room", args.room).gte("at", ctx.now - STROKE_TTL_MS))
        .order("desc")
        .paginate({ cursor: args.cursor ?? null, numItems: STROKE_PAGE });

    return { continueCursor: page.continueCursor, isDone: page.isDone, strokes: page.page.map((row) => storedStroke(row)) };
});

/** The room's finished strokes, newest first. */
export const strokes = query.input({ room: v.string().max(128) }).query(async ({ args, ctx }) => {
    const rows = await ctx.db
        .query("strokes")
        .withIndex("by_room_at", (q) => q.eq("room", args.room))
        .order("desc")
        .take(STROKES_SHOWN);

    return rows.map(({ client, color, width, points }) => {
        return { client, color, width, points };
    });
});

/**
 * Writes one flush: each visitor's newest sample and the points it drew since the last flush, in one commit. A stroke
 * is stored as a row of `strokes` when its pen lifts, when it reaches `MAX_STROKE_POINTS`, or when it starts and ends
 * within this flush.
 */
export const flush = mutation.input({ room: v.string().max(128), moves: v.array(move) }).mutation(async ({ args, ctx }) => {
    if (args.moves.length > MAX_VISITORS) {
        throw new Error(`flush takes at most ${String(MAX_VISITORS)} visitors`);
    }

    for (const next of args.moves) {
        const points = next.points ?? [];

        if (points.length > MAX_MOVE_POINTS) {
            throw new Error(`a move carries at most ${String(MAX_MOVE_POINTS)} points`);
        }

        // Each move reads the row an earlier move in this batch may have written, so the moves run in order.
        // eslint-disable-next-line no-await-in-loop -- the moves run in order, each reading what the one before wrote
        const row = await ctx.db
            .query("cursors")
            .withIndex("by_room_client", (q) => q.eq("room", args.room).eq("client", next.client))
            .first();
        // eslint-disable-next-line no-await-in-loop -- the moves run in order, each reading what the one before wrote
        const receipt = await ctx.db
            .query("receipts")
            .withIndex("by_room_client", (q) => q.eq("room", args.room).eq("client", next.client))
            .first();

        // This write was applied before its reply was lost: the retry is already in the room.
        if (receipt?.op === next.op) {
            continue;
        }

        const color = next.color ?? row?.color ?? "purple";
        const width = next.width ?? row?.width ?? 8;
        const { finished, stroke, strokeAt, strokeId } = strokeAfter(row, next.down, points, ctx.now, next.op);

        if (finished && finished.length >= 2) {
            // eslint-disable-next-line no-await-in-loop -- each move's writes commit before the next move reads the room
            await ctx.db.insert("strokes", {
                room: args.room,
                client: next.client,
                color,
                width,
                points: finished,
                at: ctx.now,
                strokeAt: strokeAt ?? ctx.now,
                strokeId: strokeId ?? next.op,
            });
        }

        const time = next.t ?? row?.t;
        const fields = {
            seq: next.seq,
            x: next.x,
            y: next.y,
            down: next.down,
            ...(time === undefined ? {} : { t: time }),
            color,
            width,
            stroke,
            ...(strokeAt === undefined ? {} : { strokeAt, strokeId }),
            updated: ctx.now,
        };

        // eslint-disable-next-line no-await-in-loop -- each move's writes commit before the next move reads the room
        await (row ? ctx.db.patch("cursors", row._id, fields) : ctx.db.insert("cursors", { room: args.room, client: next.client, ...fields }));

        // The receipt is written in the same commit as the points, so a retry can never see one without the other.
        // eslint-disable-next-line no-await-in-loop -- each move's writes commit before the next move reads the room
        await (receipt
            ? ctx.db.patch("receipts", receipt._id, { op: next.op })
            : ctx.db.insert("receipts", { room: args.room, client: next.client, op: next.op }));
    }

    return args.moves.length;
});

/**
 * Removes the room's visitors that have not flushed for `CURSOR_TTL_MS`, so the rows a live `list` returns are the room's
 * current visitors and new ones are not hidden behind abandoned rows. Also removes the room's finished strokes older than
 * `STROKE_TTL_MS`, so storage stays bounded while a scene draws forever. Returns how many rows it removed.
 */
export const expire = mutation.input({ room: v.string().max(128) }).mutation(async ({ args, ctx }) => {
    const cursorCutoff = ctx.now - CURSOR_TTL_MS;
    const rows = await ctx.db
        .query("cursors")
        .withIndex("by_room_client", (q) => q.eq("room", args.room))
        .take(MAX_ROOM_ROWS);
    const stale = rows.filter((row) => (row.updated ?? 0) < cursorCutoff);

    const strokeCutoff = ctx.now - STROKE_TTL_MS;
    const old = await ctx.db
        .query("strokes")
        .withIndex("by_room_at", (q) => q.eq("room", args.room).lt("at", strokeCutoff))
        .take(MAX_ROOM_ROWS);

    await Promise.all([...stale.map(async (row) => ctx.db.delete("cursors", row._id)), ...old.map(async (row) => ctx.db.delete("strokes", row._id))]);

    return stale.length + old.length;
});
