import { defineSchema, defineTable, v } from "@lunora/server";

export default defineSchema({
    users: defineTable({ name: v.string() }),
    welcomes: defineTable({ name: v.string(), userId: v.id("users") }),
});
