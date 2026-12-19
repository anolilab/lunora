import { mutation, v } from "#lunora/_generated/server.js";

/**
 * Diagnostics for the mutation-cost repro (`bench/mutation-cost.mjs`). `noop` does nothing, so its cost is what one
 * mutation costs before any table is touched. `touchOne` writes one row, so it costs one commit with one write.
 */
export const noop = mutation.input({ league: v.string().max(128) }).mutation(() => Promise.resolve(null));

export const touchOne = mutation.input({ league: v.string().max(128), playerId: v.string().max(64), score: v.number() }).mutation(async ({ args, ctx }) => {
    const row = await ctx.db
        .query("scores")
        .withIndex("by_league_player", (q) => q.eq("league", args.league).eq("playerId", args.playerId))
        .first();

    if (row) {
        await ctx.db.patch("scores", row._id, { score: args.score });
    }

    return null;
});
