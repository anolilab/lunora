import { toSubscription } from "../../lunora/entitlements";
import type { ControlPlaneDatabase } from "../store";
import { drainTable } from "../store";
import { planFromSubscriptions } from "./plan-of";

/** A subscription row as `toSubscription` reads it. */
type SubscriptionRow = Parameters<typeof toSubscription>[0];

/**
 * The plan one organization is on, from its synced subscriptions, for code that reads the
 * control plane through the structural store (the fan-out and the box routing table).
 * `organizations.plan` is only the tier chosen at creation and is never updated by checkout,
 * so a cap or retention keyed on it would treat every paying organization as free.
 */
export const organizationPlanFrom = async (database: ControlPlaneDatabase, organizationId: string): Promise<string> => {
    const rows = await drainTable<SubscriptionRow>(database, "payment_subscriptions", { where: { referenceId: organizationId } });

    return planFromSubscriptions(rows.map((row) => toSubscription(row)));
};
