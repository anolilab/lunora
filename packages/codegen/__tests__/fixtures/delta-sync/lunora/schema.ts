import { defineSchema, defineTable, v } from "@lunora/server";

// A default export: the generated `shard.ts` imports it as one, so a named-only export does not resolve.
export default defineSchema({
    // Shard-local (`.shardBy`): rows live in one DO, so a shape over this table is
    // served from that DO's own op-log via the CDC poke path.
    notes: defineTable({
        boardId: v.string(),
        body: v.string(),
        ownerId: v.string(),
    })
        .shardBy("boardId")
        .ownedBy("ownerId")
        .index("by_board", ["boardId"]),

    // `.global()`: D1-backed, no per-DO op-log — a shape over this table is served
    // by the latency-tiered poll path instead (`readGlobalShapeRows` for the
    // membership, `readGlobalChangedTables` for the "did anything move?" tick).
    // Both overrides are emitted only when a project has shapes AND global tables,
    // which is the pairing this fixture exists to pin down.
    boards: defineTable({
        name: v.string(),
        ownerId: v.string(),
    })
        .global()
        .ownedBy("ownerId")
        .index("by_owner", ["ownerId"]),

    // `.source(...)`, so the ingest seam (`ShardDOConfig.sourceClient` and its builder method) is compiled.
    // `refresh: "manual"`: an auto source arms a poll alarm in the constructor, and dispatch tests instantiate `shard.ts`.
    contacts: defineTable({
        boardId: v.string(),
        email: v.string(),
    })
        .shardBy("boardId")
        .source({
            binding: "CONTACTS_DB",
            query: "select id, email from contacts where board_id = $1",
            refresh: "manual",
            tenantBy: (shardKey: string) => [shardKey],
        }),
});
