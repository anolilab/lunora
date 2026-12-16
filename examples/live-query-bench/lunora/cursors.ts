import { mutation, query, v } from "#lunora/_generated/server.js";

/** Visitors one room can hold. The harness uses eight, as the draw screenshot does. */
const MAX_VISITORS = 64;

/** Points a visitor's open stroke keeps before it is finished and stored, so one row stays small. */
const MAX_STROKE_POINTS = 400;

/** Points one move may carry. A flush sends the points sampled since the last one, so this is generous. */
const MAX_MOVE_POINTS = 64;

/** Finished strokes one room returns, newest first. */
const STROKES_SHOWN = 150;

const point = v.object({ x: v.number(), y: v.number(), t: v.optional(v.number()) });

type Point = { t?: number; x: number; y: number };

/** The open stroke after one move, and whether that move ends it: the pen lifts, or the stroke is full. */
const strokeAfter = (row: { down: boolean; stroke?: Point[] } | null, down: boolean, points: Point[]) => {
    const wasDown = row?.down ?? false;
    let stroke: Point[] = [];

    if (wasDown) {
        stroke = [...(row?.stroke ?? []), ...points];
    } else if (down) {
        stroke = [...points];
    }

    return { stroke, ended: stroke.length >= MAX_STROKE_POINTS || (!down && wasDown) };
};

const move = v.object({
    client: v.string().max(64),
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

    return rows.map(({ client, seq, x, y, down, t, color, width, stroke }) => {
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
        };
    });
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
 * ends when its pen lifts or it reaches `MAX_STROKE_POINTS`, and then it is stored as a row of `strokes`.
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
        // eslint-disable-next-line no-await-in-loop
        const row = await ctx.db
            .query("cursors")
            .withIndex("by_room_client", (q) => q.eq("room", args.room).eq("client", next.client))
            .first();

        const color = next.color ?? row?.color ?? "purple";
        const width = next.width ?? row?.width ?? 8;
        const { stroke, ended } = strokeAfter(row, next.down, points);

        if (ended && stroke.length >= 2) {
            // eslint-disable-next-line no-await-in-loop
            await ctx.db.insert("strokes", { room: args.room, client: next.client, color, width, points: stroke, at: ctx.now });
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
            stroke: ended ? [] : stroke,
        };

        // eslint-disable-next-line no-await-in-loop
        await (row ? ctx.db.patch("cursors", row._id, fields) : ctx.db.insert("cursors", { room: args.room, client: next.client, ...fields }));
    }

    return args.moves.length;
});
