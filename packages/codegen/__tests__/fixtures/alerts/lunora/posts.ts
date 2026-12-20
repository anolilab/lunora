import { query } from "./_generated/server.js";

export const list = query.input({}).query(async ({ ctx }) => await ctx.db.query("posts").collect());
