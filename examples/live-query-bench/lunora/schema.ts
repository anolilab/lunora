import { defineSchema, defineTable, v } from "lunorash/server";

const point = v.object({ x: v.number(), y: v.number(), t: v.optional(v.number()) });

/**
 * One row per player per league. A league is one shard, so the benchmark's
 * leaderboard reads and writes never leave the Durable Object that owns it.
 */
export default defineSchema({
    scores: defineTable({
        league: v.string(),
        playerId: v.string(),
        score: v.number(),
    })
        .shardBy("league")
        .index("by_league_player", ["league", "playerId"], { unique: true })
        .index("by_league_score", ["league", "score"]),

    /**
     * One row per visitor per room: the newest pointer sample, and the stroke the visitor is drawing or has just finished.
     * A room is one shard, as the Kyber draw keeps its cursors per room. `strokeAt` names the stroke the row holds, and
     * `updated` is the last flush, which `cursors.expire` reads. Colour, width, stroke and both stamps are optional so rooms
     * written before they existed still read.
     */
    cursors: defineTable({
        room: v.string(),
        client: v.string(),
        seq: v.number(),
        x: v.number(),
        y: v.number(),
        down: v.boolean(),
        t: v.optional(v.number()),
        color: v.optional(v.string()),
        width: v.optional(v.number()),
        stroke: v.optional(v.array(point)),
        strokeAt: v.optional(v.number()),
        strokeId: v.optional(v.string()),
        updated: v.optional(v.number()),
    })
        .shardBy("room")
        .index("by_room_client", ["room", "client"], { unique: true }),

    /**
     * One row per finished stroke, newest last by `at`. `strokeAt` is the start the stroke's cursor row carried, so the draw
     * adapter can match the stored stroke to the row it drew live. `cursors.expire` removes the ones older than the draw page keeps them.
     */
    strokes: defineTable({
        room: v.string(),
        client: v.string(),
        color: v.string(),
        width: v.number(),
        points: v.array(point),
        at: v.number(),
        strokeAt: v.number(),
        strokeId: v.string(),
    })
        .shardBy("room")
        .index("by_room_at", ["room", "at"]),

    /**
     * The op of the last move each visitor's flush applied. A retry of a write whose reply was lost carries the same op,
     * and it must be recognised even after `cursors.expire` has removed the visitor's cursor row, so this lives apart from
     * it. One row per visitor, because a visitor sends one move at a time and a retry never follows a later op.
     */
    receipts: defineTable({
        room: v.string(),
        client: v.string(),
        op: v.string(),
    })
        .shardBy("room")
        .index("by_room_client", ["room", "client"], { unique: true }),
});
