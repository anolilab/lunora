import { defineSchema, defineTable, v } from "@lunora/server";

/**
 * A schema that spreads its `.global()` tables over two D1 databases: `boards` lives in the default one, `audit_log`
 * in the one named `audit`. The shard-local `notes` table keeps the app reactive.
 */
export default defineSchema({
    audit_log: defineTable({
        action: v.string(),
        boardId: v.string(),
    })
        .global({ database: "audit" })
        .index("by_board", ["boardId"]),

    boards: defineTable({
        name: v.string(),
        ownerId: v.string(),
    })
        .global()
        .ownedBy("ownerId")
        .index("by_owner", ["ownerId"]),

    notes: defineTable({
        boardId: v.string(),
        body: v.string(),
        ownerId: v.string(),
    })
        .shardBy("boardId")
        .ownedBy("ownerId")
        .index("by_board", ["boardId"]),
});
