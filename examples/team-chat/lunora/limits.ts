import type { RateLimiter } from "lunorash/ratelimit";

import type { ActionCtx, MutationCtx } from "./_generated/server";
import type { LimitName } from "./ratelimit/schema";
import { makeRateLimiter } from "./ratelimit/schema";

export const actionLimiter = (ctx: ActionCtx): RateLimiter<LimitName> => makeRateLimiter(ctx);
export const mutationLimiter = (ctx: MutationCtx): RateLimiter<LimitName> => makeRateLimiter(ctx);

/**
 * Everyone here is signed in, so limits are keyed by user rather than by IP —
 * one person on a shared network must not be able to exhaust another's budget.
 */
export const byUser = { key: (ctx: { auth: { userId?: string | null }; ip?: string }): string => ctx.auth.userId ?? ctx.ip ?? "anon" };
