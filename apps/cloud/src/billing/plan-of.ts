import type { Subscription } from "@lunora/payment";
import { resolveEntitlements } from "@lunora/payment";

import type { toSubscription } from "../../lunora/entitlements";
import { highestPlan, LUNORA_CLOUD_PLANS } from "./plans";

/** A subscription row as `toSubscription` reads it, so every reader resolves the plan like the quota check does. */
export type SubscriptionRow = Parameters<typeof toSubscription>[0];

/**
 * The plan an organization is on, from its synced subscriptions: the highest
 * plan any active subscription grants, or `free` when none does.
 *
 * This is what spend caps and overage bill against. The `organizations.plan`
 * column is not read for money: the caller chose it when the organization was
 * created, and checkout never rewrites it, so it could bill a paying organization
 * as free or a free one as enterprise.
 */
export const planFromSubscriptions = (subscriptions: ReadonlyArray<Subscription>): string =>
    highestPlan(resolveEntitlements(LUNORA_CLOUD_PLANS, subscriptions).plans);

/**
 * The plan of every organization that has subscriptions, keyed by `referenceId`
 * (the organization id). Organizations with none are absent, so a caller falls
 * back to `free`.
 */
export const plansByReference = (subscriptions: ReadonlyArray<Subscription & { referenceId: string }>): Map<string, string> => {
    const byReference = Map.groupBy(subscriptions, (subscription) => subscription.referenceId);

    return new Map([...byReference].map(([reference, group]) => [reference, planFromSubscriptions(group)]));
};
