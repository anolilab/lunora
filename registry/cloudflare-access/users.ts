import { rls } from "@lunora/server";

import type { Id } from "#lunora/_generated/server.js";
import { mutation } from "#lunora/_generated/server.js";

import { accessPolicies } from "./policies";

/**
 * Record the signed-in Access visitor in `access_users`. Call it from the page once the visitor is signed
 * in. It takes no arguments and reads the caller from `ctx.auth`, so a client cannot record someone else.
 */
export const ensureUser = mutation.use(rls(accessPolicies)).mutation(async ({ ctx }) => {
    const userId = ctx.auth.userId;
    const identity = await ctx.auth.getIdentity();
    const email = identity?.email;

    // Only a verified Access identity records a visit. The resolver puts the claims object on `access`; a Better
    // Auth fallback caller has none, or can carry a declared boolean claim of that name.
    if (userId === null || typeof identity?.access !== "object" || identity.access === null || typeof email !== "string") {
        return;
    }

    const [existing] = await ctx.db
        .query("access_users")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(1);

    if (existing === undefined) {
        await ctx.db.insert("access_users", { email, firstSeen: ctx.now, lastSeen: ctx.now, userId });

        return;
    }

    await ctx.db.patch("access_users", existing["_id"] as Id<"access_users">, { email, lastSeen: ctx.now });
});
