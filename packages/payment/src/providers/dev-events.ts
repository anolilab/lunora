/**
 * The simulated events a subscription action stands for. The portal page and the adapter's own
 * cancel, resume and update calls both build them here, so one transition path serves both.
 */
import type { SubscriptionRecord } from "./dev-records";
import type { DevPaymentEvent } from "./dev-types";

type PortalAction = "cancel-at-period-end" | "cancel-now" | "change" | "past-due" | "pause" | "recover" | "resume";

const PORTAL_ACTIONS: ReadonlySet<string> = new Set<PortalAction>(["cancel-at-period-end", "cancel-now", "change", "past-due", "pause", "recover", "resume"]);

const isPortalAction = (action: string): action is PortalAction => PORTAL_ACTIONS.has(action);

const subscriptionEvent = (
    action: PortalAction,
    subscription: Pick<SubscriptionRecord, "id" | "priceIds" | "referenceId" | "state">,
    change: { priceId?: string; quantity?: number } = {},
): DevPaymentEvent => {
    const data = { referenceId: subscription.referenceId, subscriptionId: subscription.id };

    switch (action) {
        case "cancel-at-period-end": {
            return { data: { ...data, cancelAtPeriodEnd: true }, type: "subscription.updated" };
        }
        case "cancel-now": {
            return { data, type: "subscription.canceled" };
        }
        case "change": {
            const priceId = change.priceId ?? subscription.priceIds[0];

            return {
                data: { ...data, priceId, priceIds: priceId === undefined ? undefined : [priceId], quantity: change.quantity },
                type: "subscription.updated",
            };
        }
        case "past-due": {
            return { data, type: "subscription.past_due" };
        }
        case "pause": {
            return { data, type: "subscription.paused" };
        }
        case "resume": {
            // A paused subscription resumes to active; a pending period-end cancel is only cleared.
            return { data: { ...data, cancelAtPeriodEnd: false }, type: subscription.state === "paused" ? "subscription.active" : "subscription.updated" };
        }
        default: {
            // `recover`: back to active from past due.
            return { data, type: "subscription.active" };
        }
    }
};

export { isPortalAction, subscriptionEvent };
export type { PortalAction };
