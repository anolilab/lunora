// Procedures come from the generated `_generated/server` re-export: importing the bare builders from
// `@lunora/server` instead leaves the handler context untyped.
import { mutation, query, v } from "./_generated/server.js";

export const list = query.input({ boardId: v.string() }).query(async ({ args, ctx }) => {
    return ctx.db
        .query("notes")
        .withIndex("by_board", (q) => q.eq("boardId", args.boardId))
        .collect();
});

export const add = mutation.input({ body: v.string(), boardId: v.string() }).mutation(async ({ args, ctx }) => {
    return ctx.db.insert("notes", { body: args.body, boardId: args.boardId, ownerId: ctx.auth.userId ?? "" });
});

/**
 * `v.from(...)` over a `v.object(...)`: the output type reaches codegen through the checker, not the
 * validator IR, which prints the inlined structure of a non-exported alias. The golden `api.ts` must
 * carry that structure; `unknown` means the type classification went over-broad.
 */
export const vNoteSummary = v.object({ title: v.string(), body: v.optional(v.string()) });

export const summary = query
    .input({})
    .output(v.from(v.union(vNoteSummary, v.null())))
    .query(async () => null);
