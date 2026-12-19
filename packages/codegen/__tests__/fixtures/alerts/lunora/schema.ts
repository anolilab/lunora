import { defineSchema, defineTable, v } from "@lunora/server";

export default defineSchema({
    posts: defineTable({ title: v.string() }),
});
