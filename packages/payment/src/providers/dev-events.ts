/**
 * The simulated events a subscription action stands for. The portal page and the adapter's own
 * cancel, resume and update calls both build them here, so one transition path serves both.
 */
import type { SubscriptionAction } from "../state-machine";
import { nextSubscriptionState } from "../state-machine";
import type { SubscriptionRecord } from "./dev-records";
import type { DevPaymentEvent } from "./dev-types";

type PortalAction = "cancel-at-period-end" | "cancel-now" | "change" | "past-due" | "pause" | "recover" | "resume";

const PORTAL_ACTIONS: ReadonlySet<string> = new Set<PortalAction>(["cancel-at-period-end", "cancel-now", "change", "past-due", "pause", "recover", "resume"]);

const isPortalAction = (action: string): action is PortalAction => PORTAL_ACTIONS.has(action);

/** `priceIds` with its primary price replaced by `priceId`; the add-on prices the subscription also bills stay in the set. */
const replacePrimaryPrice = (priceIds: ReadonlyArray<string>, priceId: string): string[] => [...new Set([priceId, ...priceIds.slice(1)])];

/** The state-machine action each state-changing portal action takes; the others only edit fields. */
const MACHINE_ACTION: Partial<Record<PortalAction, SubscriptionAction>> = {
    "cancel-now": "cancel",
    "past-due": "mark_past_due",
    pause: "pause",
    recover: "activate",
};

/**
 * Whether the portal may take `action` on a subscription in its current state. A state-changing action is
 * available only when the state machine moves the subscription somewhere else, so neither the page nor a
 * direct POST can send an event the app would refuse.
 */
const isActionAvailable = (action: PortalAction, subscription: Pick<SubscriptionRecord, "cancelAtPeriodEnd" | "state">): boolean => {
    const { cancelAtPeriodEnd, state } = subscription;

    if (state === "canceled") {
        return false;
    }

    if (action === "change") {
        return true;
    }

    if (action === "cancel-at-period-end") {
        return !cancelAtPeriodEnd;
    }

    if (action === "resume") {
        return cancelAtPeriodEnd || nextSubscriptionState(state, "resume") === "active";
    }

    const machine = MACHINE_ACTION[action];
    const next = machine === undefined ? undefined : nextSubscriptionState(state, machine);

    return next !== undefined && next !== state;
};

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
            // Only the primary price changes; add-on prices the subscription also bills stay in the set.
            const priceId = change.priceId ?? subscription.priceIds[0];

            return {
                data: {
                    ...data,
                    priceId,
                    priceIds: priceId === undefined ? undefined : replacePrimaryPrice(subscription.priceIds, priceId),
                    quantity: change.quantity,
                },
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

export { isActionAvailable, isPortalAction, replacePrimaryPrice, subscriptionEvent };
export type { PortalAction };
