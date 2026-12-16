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
        updated: v.optional(v.number()),
        // The op of the last move applied for this visitor. A retry of a write that committed before its reply was lost
        // carries the same op, so `cursors.flush` skips it rather than applying its points twice.
        op: v.optional(v.string()),
    })
        .shardBy("room")
        .index("by_room_client", ["room", "client"], { unique: true }),

    /** One row per finished stroke, newest last by `at`. */
    strokes: defineTable({
        room: v.string(),
        client: v.string(),
        color: v.string(),
        width: v.number(),
        points: v.array(point),
        at: v.number(),
    })
        .shardBy("room")
        .index("by_room_at", ["room", "at"]),
});
