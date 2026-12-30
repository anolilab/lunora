import { LunoraError } from "@lunora/errors";
import type { GuardOptions } from "lunorash/server";

import type { ActionCtx, MutationCtx, QueryCtx } from "./_generated/server";

/**
 * Refuse unless the signed-in caller is a member of this channel.
 *
 * Reads `members` inside the channel's own shard, so the check and the data it
 * protects are in one serialized place. Not exported as a procedure: mutations
 * and actions call it first, and queries run it through {@link member}.
 */
export const requireMember = async (ctx: QueryCtx | MutationCtx | ActionCtx, channelId: string): Promise<void> => {
    const { userId } = ctx.auth;

    if (!userId) {
        throw new LunoraError("UNAUTHENTICATED", "sign in to use channels");
    }

    const row = await ctx.db
        .query("members")
        .withIndex("by_channel_user", (q) => q.eq("channelId", channelId).eq("userId", userId))
        .first();

    if (!row) {
        throw new LunoraError("FORBIDDEN", `join #${channelId} first`);
    }
};

/**
 * The membership check as a query's `.guard()` step. Members all read the same rows,
 * so a live query behind it runs once per write for the whole channel, and this check
 * runs again only for a caller whose membership changed. A handler that called
 * {@link requireMember} itself would read its caller, and run again for every subscriber.
 */
export const member = async ({ args, ctx }: GuardOptions<{ channelId: string }, QueryCtx>): Promise<void> => requireMember(ctx, args.channelId);

/**
 * Tells a query whether its caller is signed in, for the lists a visitor sees empty
 * rather than refused.
 */
export const session = ({ ctx }: GuardOptions<Record<string, unknown>, QueryCtx>): { signedIn: boolean } => {
    return { signedIn: Boolean(ctx.auth.userId) };
};
