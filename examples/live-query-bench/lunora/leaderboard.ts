import { mutation, query, v } from "#lunora/_generated/server.js";

/** Rows the leaderboard shows: the Kyber benchmark's top ten. */
const TOP = 10;

/** Rows one `seed` call inserts; the harness seeds a league in batches of this size. */
const SEED_BATCH = 250;

/** The top `TOP` players of one league, best first. */
export const top = query.input({ league: v.string().max(128) }).query(async ({ args, ctx }) => {
    const rows = await ctx.db
        .query("scores")
        .withIndex("by_league_score", (q) => q.eq("league", args.league))
        .order("desc")
        .take(TOP);

    return rows.map(({ playerId, score }) => {
        return { playerId, score };
    });
});

/** Inserts players into a league. Called by the benchmark before each trial. */
export const seed = mutation
    .input({
        league: v.string().max(128),
        rows: v.array(v.object({ playerId: v.string().max(64), score: v.number() })),
    })
    .mutation(async ({ args, ctx }) => {
        if (args.rows.length > SEED_BATCH) {
            throw new Error(`seed takes at most ${String(SEED_BATCH)} rows per call`);
        }

        for (const row of args.rows) {
            // eslint-disable-next-line no-await-in-loop -- each insert is one row, written in order
            await ctx.db.insert("scores", { league: args.league, playerId: row.playerId, score: row.score });
        }

        return args.rows.length;
    });

/** Sets one player's score. The write the benchmark times. */
export const setScore = mutation.input({ league: v.string().max(128), playerId: v.string().max(64), score: v.number() }).mutation(async ({ args, ctx }) => {
    const row = await ctx.db
        .query("scores")
        .withIndex("by_league_player", (q) => q.eq("league", args.league).eq("playerId", args.playerId))
        .first();

    if (!row) {
        throw new Error(`no player ${args.playerId} in league ${args.league}`);
    }

    await ctx.db.patch("scores", row._id, { score: args.score });

    return null;
});
