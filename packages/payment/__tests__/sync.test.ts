import { describe, expect, it, vi } from "vitest";

import { recordCheckoutToken } from "../src/attribution";
import { hasActivePrice } from "../src/entitlements";
import { LunoraPaymentError } from "../src/errors";
import { money } from "../src/money";
import type { PaymentObserver } from "../src/observability";
import type { PaymentStore, RevisionGuard } from "../src/store";
import { MemoryPaymentStore } from "../src/store";
import applySync from "../src/sync";
import type { PaymentSession, ProviderId, WebhookAction } from "../src/types";

/**
 * Every reference in these cases stands for one a Lunora checkout pinned, so the action carries the
 * token `createCheckout` would have recorded for it. Which references sync trusts is covered in
 * `attribution.test.ts`.
 */
const applyWebhookAction: typeof applySync = async (store, action, ...rest) => {
    const { eventId, provider, referenceId } = action;
    const checkoutToken = referenceId?.trim() ? await recordCheckoutToken(store, provider, `checkout:${eventId}`, referenceId) : undefined;

    return applySync(store, checkoutToken === undefined ? action : { ...action, checkoutToken }, ...rest);
};

const captureEvent = (eventId: string): WebhookAction => {
    return {
        amount: money(1000, "USD"),
        eventId,
        provider: "stripe",
        referenceId: "user_1",
        sessionId: "pi_1",
        type: "payment.captured",
    };
};

describe("applyWebhookAction: which references it trusts", () => {
    it("leaves a row ownerless when its reference carries no token Lunora recorded for it", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await applySync(store, {
            checkoutToken: "unrecorded",
            eventId: "e1",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        });

        await expect(store.getSubscription("creem", "sub_1")).resolves.toMatchObject({ referenceId: "" });
    });

    it("keeps the owner a renewal payment names when the store holds its subscription for that owner, and no other", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        // Owned through its checkout; the renewal's token is gone (started before tokens, or its marker pruned).
        await applyWebhookAction(store, {
            eventId: "e1",
            priceId: "prod_team",
            provider: "polar",
            referenceId: "org_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        });

        const renewal = { ...captureEvent("e2"), provider: "polar", subscriptionId: "sub_1" } as const;

        await applySync(store, { ...renewal, referenceId: "org_1", sessionId: "ord_2" });
        await applySync(store, { ...renewal, eventId: "e3", referenceId: "org_2", sessionId: "ord_3" });

        await expect(store.getPaymentSession("polar", "ord_2")).resolves.toMatchObject({ referenceId: "org_1" });
        await expect(store.getPaymentSession("polar", "ord_3")).resolves.toMatchObject({ referenceId: "" });
    });

    it("names no unrecorded reference in a payment.failed alert", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const observer = vi.fn<PaymentObserver>();

        await applySync(store, { eventId: "e1", provider: "dodopayments", referenceId: "org_victim", sessionId: "pay_1", type: "payment.failed" }, observer);

        expect(observer).toHaveBeenCalledWith({ provider: "dodopayments", referenceId: undefined, sessionId: "pay_1", type: "payment.failed" });
    });
});

describe("applyWebhookAction", () => {
    it("lets the checkout adopt a subscription that arrived without reference metadata, never an owned one", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const subscriptionEvent = { priceId: "prod_team", provider: "creem", type: "subscription.active" } as const;

        await applyWebhookAction(store, { ...subscriptionEvent, eventId: "e1", subscriptionId: "sub_orphan" });
        await applyWebhookAction(store, { ...subscriptionEvent, eventId: "e2", referenceId: "user_1", subscriptionId: "sub_owned" });
        await applyWebhookAction(store, { ...captureEvent("e3"), provider: "creem", referenceId: "org_1", sessionId: "ch_1", subscriptionId: "sub_orphan" });
        await applyWebhookAction(store, { ...captureEvent("e4"), provider: "creem", referenceId: "org_1", sessionId: "ch_2", subscriptionId: "sub_owned" });

        await expect(store.getSubscription("creem", "sub_orphan")).resolves.toMatchObject({ referenceId: "org_1" });
        await expect(store.getSubscription("creem", "sub_owned")).resolves.toMatchObject({ referenceId: "user_1" });
    });

    it("gives a subscription created after its checkout the checkout's owner, with no redelivery", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const checkout = { ...captureEvent("e1"), provider: "creem", referenceId: "org_1", sessionId: "ch_1", subscriptionId: "sub_1" } as const;

        await expect(applyWebhookAction(store, checkout)).resolves.toEqual({ applied: true, reason: "ok" });
        await expect(
            applyWebhookAction(store, { eventId: "e2", priceId: "prod_team", provider: "creem", subscriptionId: "sub_1", type: "subscription.active" }),
        ).resolves.toEqual({ applied: true, reason: "ok" });
        await expect(store.getSubscription("creem", "sub_1")).resolves.toMatchObject({ referenceId: "org_1" });
    });

    it("refuses a second live subscription on one reference when the policy is on, and alerts the operator", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const observer = vi.fn<PaymentObserver>();
        const live = {
            eventId: "e1",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        } as const;
        const second = {
            eventId: "e2",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_2",
            type: "subscription.active",
        } as const;

        await applyWebhookAction(store, live, observer, true);

        await expect(applyWebhookAction(store, second, observer, true)).resolves.toEqual({ applied: false, reason: "duplicate_subscription" });
        await expect(store.getSubscription("creem", "sub_2")).resolves.toMatchObject({ referenceId: "org_1", state: "paused" });
        // The refusal is recorded as past due, so the operator and the customer can both see it; access stays with sub_1.
        await expect(store.listSubscriptionsByReference("org_1")).resolves.toHaveLength(2);
        expect(observer).toHaveBeenCalledWith({ provider: "creem", subscriptionId: "sub_2", type: "subscription.duplicate" });
    });

    it("counts a subscription with the same id from another provider as a second live one", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const live = {
            eventId: "e1",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        } as const;
        const sameIdElsewhere = {
            eventId: "e2",
            priceId: "prod_team",
            provider: "stripe",
            referenceId: "org_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        } as const;

        await applyWebhookAction(store, live, undefined, true);

        await expect(applyWebhookAction(store, sameIdElsewhere, undefined, true)).resolves.toEqual({ applied: false, reason: "duplicate_subscription" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ provider: "stripe", state: "paused" });
    });

    it("stores a cancellation that arrives first on a reference without reporting a duplicate", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const observer = vi.fn<PaymentObserver>();
        const live = {
            eventId: "e1",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        } as const;
        const canceled = { eventId: "e2", provider: "creem", referenceId: "org_1", subscriptionId: "sub_2", type: "subscription.canceled" } as const;

        await applyWebhookAction(store, live, observer, true);

        await expect(applyWebhookAction(store, canceled, observer, true)).resolves.toEqual({ applied: true, reason: "ok" });
        expect(observer).not.toHaveBeenCalledWith(expect.objectContaining({ type: "subscription.duplicate" }));
    });

    it("refuses a past-due subscription that becomes active while another live one holds the reference", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const live = {
            eventId: "e1",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        } as const;
        const pastDue = { eventId: "e2", provider: "creem", referenceId: "org_1", subscriptionId: "sub_2", type: "subscription.past_due" } as const;
        const activated = {
            eventId: "e3",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_2",
            type: "subscription.active",
        } as const;

        await applyWebhookAction(store, live, undefined, true);

        await expect(applyWebhookAction(store, pastDue, undefined, true)).resolves.toEqual({ applied: true, reason: "ok" });

        await expect(applyWebhookAction(store, activated, undefined, true)).resolves.toEqual({ applied: false, reason: "duplicate_subscription" });
        await expect(store.getSubscription("creem", "sub_2")).resolves.toMatchObject({ state: "past_due" });
    });

    it("does not adopt a capture's organisation onto an active subscription that another live one holds", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const observer = vi.fn<PaymentObserver>();
        const live = {
            eventId: "e1",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        } as const;
        const blankOwner = { eventId: "e2", priceId: "prod_team", provider: "creem", subscriptionId: "sub_2", type: "subscription.active" } as const;
        const capture = { ...captureEvent("e3"), provider: "creem", referenceId: "org_1", sessionId: "ch_9", subscriptionId: "sub_2" } as const;

        await applyWebhookAction(store, live, observer, true);
        await applyWebhookAction(store, blankOwner, observer, true);
        await applyWebhookAction(store, capture, observer, true);

        // The refused adoption is recorded under the owner the capture named, paused: it grants nothing.
        await expect(store.getSubscription("creem", "sub_2")).resolves.toMatchObject({ referenceId: "org_1", state: "paused" });
        expect(observer).toHaveBeenCalledWith({ provider: "creem", subscriptionId: "sub_2", type: "subscription.duplicate" });
        await expect(store.listSubscriptionsByReference("org_1")).resolves.toHaveLength(2);
    });

    it("does not let a paused subscription block a second one that grants access", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const paused = { eventId: "e1", provider: "creem", referenceId: "org_1", subscriptionId: "sub_1", type: "subscription.paused" } as const;
        const active = {
            eventId: "e2",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_2",
            type: "subscription.active",
        } as const;

        await applyWebhookAction(store, paused, undefined, true);

        await expect(applyWebhookAction(store, active, undefined, true)).resolves.toEqual({ applied: true, reason: "ok" });
        await expect(store.getSubscription("creem", "sub_2")).resolves.toMatchObject({ state: "active" });
    });

    it("does not treat a whitespace-only owner as an owner when checking for a duplicate", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const created = { eventId: "e1", priceId: "prod_team", provider: "creem", subscriptionId: "sub_1", type: "subscription.active" } as const;
        const second = { eventId: "e2", priceId: "prod_team", provider: "creem", subscriptionId: "sub_2", type: "subscription.active" } as const;

        await applyWebhookAction(store, created, undefined, true);
        await applyWebhookAction(store, second, undefined, true);

        // Both rows take the same whitespace-only owner on an update: that is no owner, so neither is a duplicate.
        await expect(
            applyWebhookAction(store, { ...created, eventId: "e3", occurredAt: 1, referenceId: "  ", type: "subscription.updated" }, undefined, true),
        ).resolves.toEqual({ applied: true, reason: "ok" });
        await expect(
            applyWebhookAction(store, { ...second, eventId: "e4", occurredAt: 2, referenceId: "  ", type: "subscription.updated" }, undefined, true),
        ).resolves.toEqual({ applied: true, reason: "ok" });
        await expect(store.getSubscription("creem", "sub_2")).resolves.toMatchObject({ state: "active" });
    });

    it("applies the rest of an update when only the owner change is refused", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const live = {
            eventId: "e1",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        } as const;
        const blank = { eventId: "e2", priceId: "prod_team", provider: "creem", subscriptionId: "sub_2", type: "subscription.active" } as const;

        await applyWebhookAction(store, live, undefined, true);
        await applyWebhookAction(store, blank, undefined, true);

        // The blank row learns its owner, which the policy refuses, and it also changes its quantity.
        const update = {
            eventId: "e3",
            occurredAt: 1,
            provider: "creem",
            quantity: 5,
            referenceId: "org_1",
            subscriptionId: "sub_2",
            type: "subscription.updated",
        } as const;

        await expect(applyWebhookAction(store, update, undefined, true)).resolves.toEqual({ applied: false, reason: "duplicate_subscription" });
        await expect(store.getSubscription("creem", "sub_2")).resolves.toMatchObject({ quantity: 5, referenceId: "org_1", state: "paused" });
    });

    it("keeps a second subscription on one reference when the policy is off, as before", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const live = {
            eventId: "e1",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        } as const;
        const second = {
            eventId: "e2",
            priceId: "prod_team",
            provider: "creem",
            referenceId: "org_1",
            subscriptionId: "sub_2",
            type: "subscription.active",
        } as const;

        await applyWebhookAction(store, live);

        await expect(applyWebhookAction(store, second)).resolves.toEqual({ applied: true, reason: "ok" });
        await expect(store.listSubscriptionsByReference("org_1")).resolves.toHaveLength(2);
    });

    it("lets a stale event fill a blank owner, but nothing else", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const event = { provider: "stripe", subscriptionId: "sub_1" } as const;

        await applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 3000, type: "subscription.past_due" });

        await expect(
            applyWebhookAction(store, { ...event, eventId: "e2", occurredAt: 1000, referenceId: "user_1", type: "subscription.active" }),
        ).resolves.toEqual({ applied: false, reason: "stale" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ lastEventAt: 3000, referenceId: "user_1", state: "past_due" });
    });

    it("lets a stale event price a row its checkout created without one, but not change its state", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;

        // Stripe's paid subscription-mode `checkout.session.completed`: active, but no price, quantity or period.
        await applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 10_000, type: "subscription.active" });

        // `customer.subscription.created`, stamped a second earlier and processed after it.
        await expect(
            applyWebhookAction(store, {
                ...event,
                currentPeriodEnd: 50_000,
                currentPeriodStart: 9000,
                eventId: "e2",
                occurredAt: 9000,
                priceId: "price_pro",
                priceIds: ["price_pro", "price_addon"],
                quantity: 3,
                type: "subscription.updated",
            }),
        ).resolves.toEqual({ applied: false, reason: "stale" });

        const stored = await store.getSubscription("stripe", "sub_1");

        expect(stored).toMatchObject({
            currentPeriodEnd: 50_000,
            currentPeriodStart: 9000,
            lastEventAt: 10_000,
            priceId: "price_pro",
            priceIds: ["price_pro", "price_addon"],
            quantity: 3,
            state: "active",
        });
        expect(hasActivePrice(stored ? [stored] : [], "price_pro")).toBe(true);
        expect(hasActivePrice(stored ? [stored] : [], "price_addon")).toBe(true);
    });

    it("leaves a newer state standing when it lands between a stale event's read and its price fill", async () => {
        expect.assertions(2);

        /** Runs `onRead` once, right after a read, as a webhook landing while the stale event is in flight would. */
        class RacingStore extends MemoryPaymentStore {
            public onRead: (() => Promise<unknown>) | undefined;

            public override async getSubscription(provider: ProviderId, id: string): ReturnType<MemoryPaymentStore["getSubscription"]> {
                const row = await super.getSubscription(provider, id);
                const hook = this.onRead;

                this.onRead = undefined;
                await hook?.();

                return row;
            }
        }

        const store = new RacingStore();
        const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;

        await applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 10_000, type: "subscription.active" });

        store.onRead = async () => applyWebhookAction(store, { ...event, eventId: "e3", occurredAt: 11_000, type: "subscription.past_due" });

        await applyWebhookAction(store, { ...event, eventId: "e2", occurredAt: 9000, priceId: "price_pro", type: "subscription.updated" });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ lastEventAt: 11_000, state: "past_due" });
        expect(hasActivePrice([(await store.getSubscription("stripe", "sub_1"))!], "price_pro")).toBe(false);
    });

    it.each([
        ["in order", [9000, 9500]],
        ["out of order", [9500, 9000]],
    ] as const)("ends a priceless row on the newest stale event's plan when stale events arrive %s", async (_order, times) => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;
        const priceAt = (occurredAt: number): string => (occurredAt === 9500 ? "price_new" : "price_old");

        await applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 10_000, type: "subscription.active" });

        for (const occurredAt of times) {
            // eslint-disable-next-line no-await-in-loop -- delivery order is the subject of the test
            await applyWebhookAction(store, {
                ...event,
                eventId: `e${String(occurredAt)}`,
                occurredAt,
                priceId: priceAt(occurredAt),
                type: "subscription.updated",
            });
        }

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ lastEventAt: 10_000, priceId: "price_new", state: "active" });
    });

    it("swaps the plan out of a stored price set when a newer stale event changes plan without its set", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;

        await applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 10_000, type: "subscription.active" });
        await applyWebhookAction(store, {
            ...event,
            eventId: "e2",
            occurredAt: 9000,
            priceId: "price_old",
            priceIds: ["price_old", "price_addon"],
            type: "subscription.updated",
        });
        // Stripe reports no set when the embedded item list has `has_more: true`; the primary still travels.
        await applyWebhookAction(store, { ...event, eventId: "e3", occurredAt: 9500, priceId: "price_new", type: "subscription.updated" });

        const stored = await store.getSubscription("stripe", "sub_1");

        expect(stored?.priceIds).toStrictEqual(["price_new", "price_addon"]);
        expect(hasActivePrice(stored ? [stored] : [], "price_old")).toBe(false);
        expect(hasActivePrice(stored ? [stored] : [], "price_addon")).toBe(true);
    });

    it("swaps the plan out of a stored price set when a current event changes plan without its set", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;

        await applyWebhookAction(store, {
            ...event,
            eventId: "e1",
            occurredAt: 10_000,
            priceId: "price_old",
            priceIds: ["price_old", "price_addon"],
            type: "subscription.active",
        });
        await applyWebhookAction(store, { ...event, eventId: "e2", occurredAt: 11_000, priceId: "price_new", type: "subscription.updated" });

        const stored = await store.getSubscription("stripe", "sub_1");

        expect(stored?.priceIds).toStrictEqual(["price_new", "price_addon"]);
        expect(hasActivePrice(stored ? [stored] : [], "price_old")).toBe(false);
    });

    it("keeps a price a current event set over a stale event's, however recent the stale one", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;

        await applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 10_000, type: "subscription.active" });
        await applyWebhookAction(store, { ...event, eventId: "e2", occurredAt: 8000, priceId: "price_old", type: "subscription.updated" });
        await applyWebhookAction(store, { ...event, eventId: "e3", occurredAt: 11_000, priceId: "price_current", type: "subscription.updated" });
        await applyWebhookAction(store, { ...event, eventId: "e4", occurredAt: 9000, priceId: "price_stale", type: "subscription.updated" });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ priceId: "price_current" });
    });

    it("keeps a priced row's price when a stale event names a different one", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;

        await applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 10_000, priceId: "price_new", quantity: 2, type: "subscription.active" });

        await expect(
            applyWebhookAction(store, { ...event, eventId: "e2", occurredAt: 9000, priceId: "price_old", quantity: 5, type: "subscription.updated" }),
        ).resolves.toEqual({ applied: false, reason: "stale" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({
            lastEventAt: 10_000,
            priceId: "price_new",
            quantity: 2,
            state: "active",
        });
    });

    it("fails closed on a same-instant event that would re-entitle, and applies other ties", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;

        await applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 1000, type: "subscription.active" });
        await applyWebhookAction(store, { ...event, eventId: "e2", occurredAt: 2000, type: "subscription.past_due" });

        // Same Stripe second as the past_due: order unknowable, so it must not re-entitle.
        await expect(applyWebhookAction(store, { ...event, eventId: "e3", occurredAt: 2000, type: "subscription.active" })).resolves.toEqual({
            applied: false,
            reason: "stale",
        });
        // A same-instant tie that does not re-entitle still applies.
        await expect(applyWebhookAction(store, { ...event, eventId: "e4", occurredAt: 2000, type: "subscription.canceled" })).resolves.toEqual({
            applied: true,
            reason: "ok",
        });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "canceled" });
    });

    it("adopts an orphan from a checkout whose session reconcile already captured", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const checkout = { ...captureEvent("e2"), provider: "creem", referenceId: "org_1", sessionId: "ch_1", subscriptionId: "sub_orphan" } as const;

        await applyWebhookAction(store, { eventId: "e1", priceId: "prod_team", provider: "creem", subscriptionId: "sub_orphan", type: "subscription.active" });
        await store.upsertPaymentSession({
            amount: money(1000, "USD"),
            capturedAmount: money(1000, "USD"),
            createdAt: 0,
            id: "ch_1",
            provider: "creem",
            referenceId: "org_1",
            refundedAmount: money(0, "USD"),
            state: "captured",
            updatedAt: 0,
        });
        await applyWebhookAction(store, checkout);

        await expect(store.getSubscription("creem", "sub_orphan")).resolves.toMatchObject({ referenceId: "org_1" });
    });

    it("fills an orphaned subscription's owner from a later subscription event, never moving an owner", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const event = { priceId: "prod_team", provider: "creem", type: "subscription.active" } as const;

        await applyWebhookAction(store, { ...event, eventId: "e1", subscriptionId: "sub_orphan" });
        await applyWebhookAction(store, { ...event, eventId: "e2", referenceId: "org_1", subscriptionId: "sub_orphan" });
        await applyWebhookAction(store, { ...event, eventId: "e3", referenceId: "user_1", subscriptionId: "sub_orphan" });

        await expect(store.getSubscription("creem", "sub_orphan")).resolves.toMatchObject({ referenceId: "org_1" });

        await applyWebhookAction(store, { ...event, eventId: "e4", subscriptionId: "sub_orphan", type: "subscription.updated" });

        await expect(store.getSubscription("creem", "sub_orphan")).resolves.toMatchObject({ referenceId: "org_1" });
    });

    it("captures a payment and dedupes by event id", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await expect(applyWebhookAction(store, captureEvent("evt_1"))).resolves.toEqual({ applied: true, reason: "ok" });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("captured");
        expect(session?.capturedAmount.minorUnits).toBe(1000n);

        await expect(applyWebhookAction(store, captureEvent("evt_1"))).resolves.toEqual({ applied: false, reason: "duplicate" });
    });

    it("does not reapply a subscription event after its completion write fails", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const complete = store.completeWebhookEvent.bind(store);
        let failCompletion = true;

        store.completeWebhookEvent = async (provider, eventId, token) => {
            if (eventId === "e1" && failCompletion) {
                failCompletion = false;

                throw new Error("completion write failed");
            }

            return complete(provider, eventId, token);
        };
        const eventA: WebhookAction = {
            eventId: "e1",
            priceId: "price_1",
            provider: "stripe",
            quantity: 2,
            referenceId: "user_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        };

        await expect(applyWebhookAction(store, eventA)).rejects.toThrow("completion write failed");

        const eventB: WebhookAction = {
            eventId: "e2",
            priceId: "price_1",
            provider: "stripe",
            quantity: 3,
            referenceId: "user_1",
            subscriptionId: "sub_1",
            type: "subscription.updated",
        };

        await expect(applyWebhookAction(store, eventB)).resolves.toEqual({ applied: true, reason: "ok" });

        try {
            vi.useFakeTimers({ toFake: ["Date"] });
            vi.setSystemTime(Date.now() + 6 * 60 * 1000);

            await expect(applyWebhookAction(store, eventA)).resolves.toEqual({ applied: false, reason: "duplicate" });
        } finally {
            vi.useRealTimers();
        }

        await expect(store.getSubscription("stripe", "sub_1").then((row) => row?.quantity)).resolves.toBe(3);
    });

    it("drops an illegal transition as a no-op", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, captureEvent("evt_1"));

        const failed = await applyWebhookAction(store, {
            eventId: "evt_2",
            provider: "stripe",
            referenceId: "user_1",
            sessionId: "pi_1",
            type: "payment.failed",
        });

        expect(failed).toEqual({ applied: false, reason: "illegal_transition" });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("captured");
    });

    it("captures a payment that succeeds on a retry of the same declined intent (regression)", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        // Card declined: `payment_intent.payment_failed` on `pi_1`.
        await expect(
            applyWebhookAction(store, { eventId: "evt_1", provider: "stripe", referenceId: "user_1", sessionId: "pi_1", type: "payment.failed" }),
        ).resolves.toEqual({ applied: true, reason: "ok" });

        // The customer retries with a working card on the SAME intent, which Stripe returned to
        // `requires_payment_method` — `payment_intent.succeeded` must capture, not be dropped.
        await expect(applyWebhookAction(store, captureEvent("evt_2"))).resolves.toEqual({ applied: true, reason: "ok" });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("captured");
        expect(session?.capturedAmount.minorUnits).toBe(1000n);
    });

    it("treats Stripe-style cumulative (absolute) refunds without over-counting across partials", async () => {
        expect.assertions(5);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, captureEvent("evt_1"));

        // Stripe `charge.refunded` carries the CUMULATIVE `amount_refunded`. First partial: 400.
        const first = await applyWebhookAction(store, {
            amount: money(400, "USD"),
            amountKind: "absolute",
            eventId: "evt_2",
            provider: "stripe",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(first.applied).toBe(true);

        let session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.refundedAmount.minorUnits).toBe(400n);

        // Second partial refund of 300 — Stripe reports the cumulative total 700, NOT the 300 delta.
        // A delta-summing layer would land on 400+700=1100 (over-count, over-refund). Absolute lands on 700.
        const second = await applyWebhookAction(store, {
            amount: money(700, "USD"),
            amountKind: "absolute",
            eventId: "evt_3",
            provider: "stripe",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(second.applied).toBe(true);

        session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.refundedAmount.minorUnits).toBe(700n);
        expect(session?.state).toBe("partially_refunded");
    });

    it("ignores a stale/duplicate cumulative refund that would move the total backward", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, captureEvent("evt_1"));

        await applyWebhookAction(store, {
            amount: money(700, "USD"),
            amountKind: "absolute",
            eventId: "evt_2",
            provider: "stripe",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        // A re-delivered earlier cumulative total (400) must not lower the running refunded total.
        const stale = await applyWebhookAction(store, {
            amount: money(400, "USD"),
            amountKind: "absolute",
            eventId: "evt_3",
            provider: "stripe",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(stale.applied).toBe(true);

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.refundedAmount.minorUnits).toBe(700n);
    });

    it("re-processes an event after an apply failure rolled back the claim (no poison pill)", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, captureEvent("evt_1"));

        let failNextUpsert = true;
        const original = store.upsertPaymentSession.bind(store);

        store.upsertPaymentSession = (session) => {
            if (failNextUpsert) {
                failNextUpsert = false;

                return Promise.reject(new Error("store write failed"));
            }

            return original(session);
        };

        const refund: WebhookAction = {
            amount: money(400, "USD"),
            eventId: "evt_2",
            provider: "stripe",
            refundId: "re_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        };

        // First delivery: apply throws (store failure) → claim is released and the error propagates.
        await expect(applyWebhookAction(store, refund)).rejects.toThrow("store write failed");

        const afterFailure = await store.getPaymentSession("stripe", "pi_1");

        expect(afterFailure?.refundedAmount.minorUnits).toBe(0n);

        // Provider retry of the SAME event id is NOT deduped (claim was rolled back) and now applies.
        const retry = await applyWebhookAction(store, refund);

        expect(retry).toEqual({ applied: true, reason: "ok" });

        const afterRetry = await store.getPaymentSession("stripe", "pi_1");

        expect(afterRetry?.refundedAmount.minorUnits).toBe(400n);
    });

    it("records a partial then a full refund", async () => {
        expect.assertions(6);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, captureEvent("evt_1"));

        const partial = await applyWebhookAction(store, {
            amount: money(400, "USD"),
            eventId: "evt_2",
            provider: "stripe",
            refundId: "re_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(partial.applied).toBe(true);

        let session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("partially_refunded");
        expect(session?.refundedAmount.minorUnits).toBe(400n);

        const full = await applyWebhookAction(store, {
            amount: money(600, "USD"),
            eventId: "evt_3",
            provider: "stripe",
            refundId: "re_2",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(full.applied).toBe(true);

        session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("refunded");
        expect(session?.refundedAmount.minorUnits).toBe(1000n);
    });

    it("books a delta provider's refund once when two events restate the same refund id", async () => {
        expect.assertions(5);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, { ...captureEvent("evt_1"), amount: money(10_000, "USD"), provider: "polar" });

        // Polar maps `refund.created` and `refund.updated` to the same delta `payment.refunded`,
        // carrying the refund's own id both times. The two deliveries have distinct event ids, so
        // the `markEventProcessed` dedupe lets both through, and a delta ADDS — so one $40 refund
        // booked $80 and the over-refund guard then blocked every legitimate refund after it.
        const refunded = (eventId: string): WebhookAction => {
            return {
                amount: money(4000, "USD"),
                eventId,
                provider: "polar",
                refundId: "ref_1",
                sessionId: "pi_1",
                type: "payment.refunded",
            };
        };

        await expect(applyWebhookAction(store, refunded("evt_2"))).resolves.toEqual({ applied: true, reason: "ok" });

        await expect(applyWebhookAction(store, refunded("evt_3"))).resolves.toEqual({ applied: false, reason: "duplicate" });

        const session = await store.getPaymentSession("polar", "pi_1");

        expect(session?.refundedAmount.minorUnits).toBe(4000n);
        expect(session?.state).toBe("partially_refunded");

        // A genuinely SECOND refund carries its own id and must still accumulate.
        await applyWebhookAction(store, { ...refunded("evt_4"), refundId: "ref_2" });

        await expect(store.getPaymentSession("polar", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(8000n);
    });

    it("books nothing for a rejected amount, so a corrected restatement of the same refund books", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, { amount: money(1000, "EUR"), eventId: "evt_1", provider: "polar", sessionId: "pi_1", type: "payment.captured" });

        // A refund event whose currency disagrees with the row is rejected without writing anything
        // (a payload that omitted `currency` falls back to "usd" in the adapter). Its id must not be
        // recorded anywhere, or the provider's corrected restatement of the SAME refund is a duplicate
        // and the money never reaches the ledger.
        const rejected = await applyWebhookAction(store, {
            amount: money(400, "USD"),
            eventId: "evt_2",
            provider: "polar",
            refundId: "ref_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(rejected).toEqual({ applied: false, reason: "invalid_refund_amount" });

        const corrected = await applyWebhookAction(store, {
            amount: money(400, "EUR"),
            eventId: "evt_3",
            provider: "polar",
            refundId: "ref_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(corrected).toEqual({ applied: true, reason: "ok" });

        await expect(store.getPaymentSession("polar", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(400n);
    });

    it("refuses a refund delta that names no refund, leaving the row unchanged", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, { ...captureEvent("evt_1"), provider: "polar" });

        const before = await store.getPaymentSession("polar", "pi_1");

        // A delta is counted once by its refund id; one without an id (a malformed payload) could be counted
        // again by every restatement, so it is acknowledged and booked nowhere.
        await expect(
            applyWebhookAction(store, { amount: money(400, "USD"), eventId: "evt_2", provider: "polar", sessionId: "pi_1", type: "payment.refunded" }),
        ).resolves.toEqual({ applied: false, reason: "invalid_refund_amount" });
        await expect(store.getPaymentSession("polar", "pi_1")).resolves.toStrictEqual(before);
    });

    it("claims nothing for a refund whose row write fails, so the retry still books it", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const claimed: string[] = [];
        const markEventProcessed = store.markEventProcessed.bind(store);

        store.markEventProcessed = async (provider, eventId, type) => {
            claimed.push(eventId);

            return markEventProcessed(provider, eventId, type);
        };

        await applyWebhookAction(store, { ...captureEvent("evt_1"), provider: "polar" });

        let failNextUpsert = true;
        const original = store.upsertPaymentSession.bind(store);

        store.upsertPaymentSession = (session) => {
            if (failNextUpsert) {
                failNextUpsert = false;

                return Promise.reject(new Error("store write failed"));
            }

            return original(session);
        };

        const refund: WebhookAction = {
            amount: money(400, "USD"),
            eventId: "evt_2",
            provider: "polar",
            refundId: "ref_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        };

        // What makes a refund book once is its id on the row, written by the same write as its money. A
        // failed write therefore records nothing, and the provider's retry books the refund.
        await expect(applyWebhookAction(store, refund)).rejects.toThrow("store write failed");
        await expect(applyWebhookAction(store, refund)).resolves.toEqual({ applied: true, reason: "ok" });

        await expect(store.getPaymentSession("polar", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(400n);
        expect(claimed.filter((eventId) => eventId.startsWith("local-refund:"))).toStrictEqual([]);
    });

    it("records nothing for an out-of-order refund, so the redelivery books it", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, { amount: money(1000, "USD"), eventId: "evt_1", provider: "polar", sessionId: "pi_1", type: "payment.authorized" });

        const refund: WebhookAction = {
            amount: money(400, "USD"),
            eventId: "evt_2",
            provider: "polar",
            refundId: "ref_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        };

        // The refund lands on a row that exists but has not captured yet, so nothing is written and
        // the event is released for ONE redelivery, which books it.
        await expect(applyWebhookAction(store, refund)).resolves.toEqual({ applied: false, reason: "orphaned" });

        await applyWebhookAction(store, { ...captureEvent("evt_3"), provider: "polar" });

        await expect(applyWebhookAction(store, refund)).resolves.toEqual({ applied: true, reason: "ok" });
        await expect(store.getPaymentSession("polar", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(400n);
    });

    it("rejects an over-refund without mutating state and still applies a valid partial refund", async () => {
        expect.assertions(6);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, captureEvent("evt_1"));

        const overRefund = await applyWebhookAction(store, {
            amount: money(1500, "USD"),
            eventId: "evt_2",
            provider: "stripe",
            refundId: "re_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(overRefund).toEqual({ applied: false, reason: "invalid_refund_amount" });

        let session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("captured");
        expect(session?.refundedAmount.minorUnits).toBe(0n);

        const valid = await applyWebhookAction(store, {
            amount: money(400, "USD"),
            eventId: "evt_3",
            provider: "stripe",
            refundId: "re_2",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(valid.applied).toBe(true);

        session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("partially_refunded");
        expect(session?.refundedAmount.minorUnits).toBe(400n);
    });

    it("treats a refund in a mismatched currency as a clean no-op, not a thrown poison event", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, captureEvent("evt_1"));

        // A refund event whose currency disagrees with the captured currency must not throw
        // CURRENCY_MISMATCH (which would escape past the already-claimed event id and lose the
        // provider's retry) — it resolves to a clean no-op with the captured state intact.
        const mismatched = await applyWebhookAction(store, {
            amount: money(400, "EUR"),
            eventId: "evt_2",
            provider: "stripe",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(mismatched).toEqual({ applied: false, reason: "invalid_refund_amount" });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("captured");
        expect(session?.refundedAmount.minorUnits).toBe(0n);
    });

    it("resumes a paused subscription from the provider's `subscription.active` event", async () => {
        expect.assertions(4);

        // Every provider that supports pause/resume (Stripe, Creem, Dodo) reports the resume
        // as the same `subscription.active` event it reports a renewal with. Mapping that to
        // the FSM's `activate` — illegal from `paused` — rejected every resume, so a customer
        // who resumed and paid stayed denied by `check`/`hasActivePrice` until somebody ran
        // `reconcile` by hand.
        const store = new MemoryPaymentStore();
        const base = { priceId: "price_1", provider: "stripe" as const, quantity: 1, referenceId: "user_1", subscriptionId: "sub_1" };

        await applyWebhookAction(store, { ...base, eventId: "e1", type: "subscription.active" });
        await applyWebhookAction(store, { ...base, eventId: "e2", type: "subscription.paused" });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "paused" });

        const resumed = await applyWebhookAction(store, { ...base, eventId: "e3", type: "subscription.active" });

        expect(resumed).toStrictEqual({ applied: true, reason: "ok" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "active" });

        // …and the renewal self-loop it shares an event type with still works.
        await expect(applyWebhookAction(store, { ...base, eventId: "e4", type: "subscription.active" })).resolves.toStrictEqual({
            applied: true,
            reason: "ok",
        });
    });

    it("creates then cancels a subscription", async () => {
        expect.assertions(5);

        const store = new MemoryPaymentStore();

        const created = await applyWebhookAction(store, {
            eventId: "e1",
            priceId: "price_1",
            provider: "stripe",
            quantity: 1,
            referenceId: "user_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        });

        expect(created.applied).toBe(true);

        const active = await store.getSubscription("stripe", "sub_1");

        expect(active?.state).toBe("active");

        const canceled = await applyWebhookAction(store, {
            eventId: "e2",
            provider: "stripe",
            subscriptionId: "sub_1",
            type: "subscription.canceled",
        });

        expect(canceled.applied).toBe(true);

        const afterCancel = await store.getSubscription("stripe", "sub_1");

        expect(afterCancel?.state).toBe("canceled");
        await expect(store.listSubscriptionsByReference("user_1")).resolves.toHaveLength(1);
    });

    it("releases the claim on an orphaned subscription.updated, then gives up rather than retry forever", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        const updated: WebhookAction = {
            eventId: "evt_upd",
            priceId: "price_2",
            provider: "stripe",
            subscriptionId: "sub_1",
            type: "subscription.updated",
        };

        // No row exists yet (out-of-order delivery) — the event is orphaned, not consumed.
        await expect(applyWebhookAction(store, updated)).resolves.toEqual({ applied: false, reason: "orphaned" });

        // The claim was released, so the provider's retry re-processes rather than deduping — and
        // it is re-attempted here (the ordering-repair test covers it succeeding once the row lands).
        // With the row still missing, the retry is the LAST one: a row that never appears
        // (subscription predating the integration, a store reset) stops 500ing before the provider
        // disables the endpoint.
        await expect(applyWebhookAction(store, updated)).resolves.toEqual({ applied: false, reason: "unhandled" });

        // And it stays given-up: the claim is kept, so further redeliveries are acknowledged.
        await expect(applyWebhookAction(store, updated)).resolves.toEqual({ applied: false, reason: "duplicate" });
    });

    it("applies an out-of-order subscription.updated once the create event lands (ordering repair)", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        const updated: WebhookAction = {
            eventId: "evt_upd",
            priceId: "price_2",
            provider: "stripe",
            quantity: 3,
            subscriptionId: "sub_1",
            type: "subscription.updated",
        };

        // The update arrives before the subscription exists — orphaned, claim released.
        await expect(applyWebhookAction(store, updated)).resolves.toEqual({ applied: false, reason: "orphaned" });

        // The create event lands, then the provider's retry of the update applies it.
        await applyWebhookAction(store, {
            eventId: "evt_create",
            priceId: "price_1",
            provider: "stripe",
            quantity: 1,
            referenceId: "user_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        });

        await expect(applyWebhookAction(store, updated)).resolves.toEqual({ applied: true, reason: "ok" });

        const subscription = await store.getSubscription("stripe", "sub_1");

        expect(subscription).toMatchObject({ priceId: "price_2", quantity: 3, state: "active" });
    });

    it("applies a subscription.updated normally when the row exists", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, {
            eventId: "e1",
            priceId: "price_1",
            provider: "stripe",
            quantity: 1,
            referenceId: "user_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        });

        await expect(
            applyWebhookAction(store, {
                cancelAtPeriodEnd: true,
                eventId: "e2",
                provider: "stripe",
                subscriptionId: "sub_1",
                type: "subscription.updated",
            }),
        ).resolves.toEqual({ applied: true, reason: "ok" });

        const subscription = await store.getSubscription("stripe", "sub_1");

        expect(subscription?.cancelAtPeriodEnd).toBe(true);
    });

    it("carries a multi-item price set through all three subscription upsert paths (regression)", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        // 1. the create path — no existing row.
        await applyWebhookAction(store, {
            eventId: "e1",
            priceId: "price_base",
            priceIds: ["price_base", "price_addon"],
            provider: "stripe",
            referenceId: "user_1",
            subscriptionId: "sub_1",
            type: "subscription.active",
        });

        await expect(store.getSubscription("stripe", "sub_1").then((row) => row?.priceIds)).resolves.toEqual(["price_base", "price_addon"]);

        // 2. the `subscription.updated` metadata patch — a plan change REPLACES the set.
        await applyWebhookAction(store, {
            eventId: "e2",
            priceId: "price_base",
            priceIds: ["price_base", "price_metered"],
            provider: "stripe",
            subscriptionId: "sub_1",
            type: "subscription.updated",
        });

        await expect(store.getSubscription("stripe", "sub_1").then((row) => row?.priceIds)).resolves.toEqual(["price_base", "price_metered"]);

        // 3. the state-transition path.
        await applyWebhookAction(store, {
            eventId: "e3",
            priceIds: ["price_base", "price_addon", "price_metered"],
            provider: "stripe",
            subscriptionId: "sub_1",
            type: "subscription.past_due",
        });

        await expect(store.getSubscription("stripe", "sub_1").then((row) => row?.priceIds)).resolves.toEqual(["price_base", "price_addon", "price_metered"]);

        // An action that reports NO set means "unknown", not "empty": it must leave the stored set
        // standing. An adapter that cannot see the whole set (a paginated Stripe item list on a
        // webhook, which cannot page) reports nothing, and a partial set here would delete prices
        // the row already had.
        await applyWebhookAction(store, {
            cancelAtPeriodEnd: true,
            eventId: "e4",
            provider: "stripe",
            subscriptionId: "sub_1",
            type: "subscription.updated",
        });

        await expect(store.getSubscription("stripe", "sub_1").then((row) => row?.priceIds)).resolves.toEqual(["price_base", "price_addon", "price_metered"]);
    });

    it("leaves priceIds absent (not empty) when no adapter reported a set", async () => {
        expect.assertions(2);

        // Every single-price provider. Absent is what makes the entitlement read fall back to
        // `[priceId]`; an empty set would grant nothing.
        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, {
            eventId: "e1",
            priceId: "price_solo",
            provider: "stripe",
            referenceId: "user_1",
            subscriptionId: "sub_solo",
            type: "subscription.active",
        });

        const subscription = await store.getSubscription("stripe", "sub_solo");

        expect(subscription?.priceIds).toBeUndefined();
        expect(subscription?.priceId).toBe("price_solo");
    });

    it("retries an out-of-order refund-before-capture instead of losing it", async () => {
        expect.assertions(5);

        const store = new MemoryPaymentStore();
        const refund: WebhookAction = {
            amount: money(400, "USD"),
            eventId: "evt_refund",
            provider: "stripe",
            referenceId: "user_1",
            refundId: "re_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        };

        // The refund webhook arrives first (Stripe does not guarantee ordering). It is out-of-order,
        // not illegal: report `orphaned` so the claim is released and the provider redelivers —
        // dropping it would burn the event id and lose the refund for good.
        await expect(applyWebhookAction(store, refund)).resolves.toEqual({ applied: false, reason: "orphaned" });

        // The capture lands.
        await expect(applyWebhookAction(store, captureEvent("evt_capture"))).resolves.toEqual({ applied: true, reason: "ok" });

        // The redelivery is NOT deduped away, and now applies.
        await expect(applyWebhookAction(store, refund)).resolves.toEqual({ applied: true, reason: "ok" });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("partially_refunded");
        expect(session?.refundedAmount.minorUnits).toBe(400n);
    });

    it("bounds the refund-before-capture retry to one redelivery", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const refund: WebhookAction = {
            amount: money(400, "USD"),
            eventId: "evt_refund",
            provider: "stripe",
            refundId: "re_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        };

        await expect(applyWebhookAction(store, refund)).resolves.toEqual({ applied: false, reason: "orphaned" });

        // The capture never arrives (a payment made before the integration existed, a store reset).
        // The second sighting keeps the claim and acknowledges, so the provider stops retrying rather
        // than hammering the endpoint until it disables it.
        await expect(applyWebhookAction(store, refund)).resolves.toEqual({ applied: false, reason: "unhandled" });
    });

    it("ignores unhandled actions without consuming the event id", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await expect(applyWebhookAction(store, { eventId: "e1", provider: "stripe", type: "unhandled" })).resolves.toEqual({
            applied: false,
            reason: "unhandled",
        });
    });

    it("rejects a blank event id before it ever reaches the dedupe store (no poison pill)", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await expect(applyWebhookAction(store, captureEvent(""))).rejects.toMatchObject({
            code: "WEBHOOK_EVENT_ID_MISSING",
        });

        // The blank id must never have been claimed — otherwise every SUBSEQUENT event with a blank
        // id (e.g. from a provider whose id field name drifted) would be misclassified "duplicate".
        await expect(applyWebhookAction(store, captureEvent(""))).rejects.toBeInstanceOf(LunoraPaymentError);

        // A whitespace-only id is rejected the same way as an empty one.
        await expect(applyWebhookAction(store, captureEvent("   "))).rejects.toMatchObject({
            code: "WEBHOOK_EVENT_ID_MISSING",
        });
    });

    it("still applies a normal event exactly once after a blank-id event was rejected", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await expect(applyWebhookAction(store, captureEvent(""))).rejects.toMatchObject({ code: "WEBHOOK_EVENT_ID_MISSING" });

        await expect(applyWebhookAction(store, captureEvent("evt_1"))).resolves.toEqual({ applied: true, reason: "ok" });
    });
});

describe("applyWebhookAction — bug-hunt regressions", () => {
    const captured = (referenceId: string): PaymentSession => {
        return {
            amount: money(100, "USD"),
            capturedAmount: money(100, "USD"),
            createdAt: 0,
            id: "ord_1",
            provider: "polar",
            referenceId,
            refundedAmount: money(0, "USD"),
            state: "captured",
            updatedAt: 0,
        };
    };

    const refundEvent = (eventId: string, extra: Partial<WebhookAction> = {}): WebhookAction => {
        return { amount: money(30, "USD"), eventId, provider: "polar", refundId: "re_1", sessionId: "ord_1", type: "payment.refunded", ...extra };
    };

    it("never writes back a stale row when a restatement of the same refund read it before the refund was booked", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(captured("user_1"));

        // Two deliveries of one refund read the row together; the first books it before the second writes.
        const getPaymentSession = vi.spyOn(store, "getPaymentSession");

        getPaymentSession.mockResolvedValueOnce(captured("user_1"));
        await applyWebhookAction(store, refundEvent("e1"));
        getPaymentSession.mockResolvedValueOnce(captured("user_1"));

        await expect(applyWebhookAction(store, refundEvent("e2"))).resolves.toEqual({ applied: false, reason: "duplicate" });
        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(30, "USD"), state: "partially_refunded" });
    });

    it("acknowledges an amount-less refund without booking a full refund of nothing", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(captured("user_1"));

        await expect(applyWebhookAction(store, refundEvent("e1", { amount: undefined }))).resolves.toEqual({ applied: false, reason: "invalid_refund_amount" });
        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(0, "USD"), state: "captured" });
    });

    it("adopts a blank session owner from a later event, even a no-op one, and never moves an owner", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(captured(""));
        // captured → captured is illegal, but the reference it carries still lands.
        await applyWebhookAction(store, {
            amount: money(100, "USD"),
            eventId: "e1",
            provider: "polar",
            referenceId: "user_1",
            sessionId: "ord_1",
            type: "payment.captured",
        });

        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ referenceId: "user_1" });

        await applyWebhookAction(store, refundEvent("e2", { referenceId: "user_2" }));

        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ referenceId: "user_1" });
    });

    it("ignores a subscription event older than the last one applied, and records the newest time", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;

        await applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 1000, type: "subscription.active" });
        await applyWebhookAction(store, { ...event, eventId: "e2", occurredAt: 3000, type: "subscription.past_due" });

        await expect(applyWebhookAction(store, { ...event, eventId: "e3", occurredAt: 2000, type: "subscription.active" })).resolves.toEqual({
            applied: false,
            reason: "stale",
        });
        await expect(
            applyWebhookAction(store, { ...event, eventId: "e4", occurredAt: 2500, priceId: "price_old", type: "subscription.updated" }),
        ).resolves.toEqual({
            applied: false,
            reason: "stale",
        });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ lastEventAt: 3000, state: "past_due" });

        // No time on the event: applied as before.
        await applyWebhookAction(store, { ...event, eventId: "e5", type: "subscription.active" });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ lastEventAt: 3000, state: "active" });
    });
});

describe("applyWebhookAction on a value the store cannot hold", () => {
    it("acknowledges an amount the store refuses as unstorable, instead of throwing", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        store.upsertPaymentSession = (): Promise<boolean> => Promise.reject(new LunoraPaymentError("VALIDATION_ERROR", "amount is not a safe integer"));

        const result = await applyWebhookAction(store, { ...captureEvent("e1"), provider: "creem", referenceId: "org_1", sessionId: "ch_huge" });

        expect(result).toStrictEqual({ applied: false, reason: "unstorable" });
        await expect(store.getPaymentSession("creem", "ch_huge")).resolves.toBeUndefined();
    });

    it("still throws on a store failure that is not a validation error, so the provider retries it", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        store.upsertPaymentSession = (): Promise<boolean> => Promise.reject(new Error("database unavailable"));

        await expect(applyWebhookAction(store, { ...captureEvent("e2"), provider: "creem", referenceId: "org_1", sessionId: "ch_down" })).rejects.toThrow(
            "database unavailable",
        );
    });

    it.each(["subscription.past_due", "subscription.paused"] as const)(
        "merges a same-status %s update instead of dropping it, and advances lastEventAt (regression)",
        async (type) => {
            expect.assertions(5);

            const store = new MemoryPaymentStore();
            const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;

            await expect(applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 1000, quantity: 1, type })).resolves.toEqual({
                applied: true,
                reason: "ok",
            });
            await expect(applyWebhookAction(store, { ...event, cancelAtPeriodEnd: true, eventId: "e2", occurredAt: 2000, quantity: 3, type })).resolves.toEqual(
                { applied: true, reason: "ok" },
            );
            await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({
                cancelAtPeriodEnd: true,
                lastEventAt: 2000,
                quantity: 3,
                state: type === "subscription.past_due" ? "past_due" : "paused",
            });

            // A delayed older `active` must not re-entitle the row the newer update already moved.
            await expect(applyWebhookAction(store, { ...event, eventId: "e3", occurredAt: 1500, type: "subscription.active" })).resolves.toEqual({
                applied: false,
                reason: "stale",
            });
            await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({
                state: type === "subscription.past_due" ? "past_due" : "paused",
            });
        },
    );
});

describe("applyWebhookAction — a lost dispute beside refunds", () => {
    const capture: WebhookAction = {
        amount: money(100, "USD"),
        eventId: "evt_capture",
        provider: "stripe",
        referenceId: "user_1",
        sessionId: "pi_1",
        type: "payment.captured",
    };

    const disputeLost = (eventId: string): WebhookAction => {
        return { amount: money(30, "USD"), eventId, provider: "stripe", refundId: "dp_1", reversal: "dispute", sessionId: "pi_1", type: "payment.refunded" };
    };

    const refundTotal = (eventId: string, minorUnits: number): WebhookAction => {
        return { amount: money(minorUnits, "USD"), amountKind: "absolute", eventId, provider: "stripe", sessionId: "pi_1", type: "payment.refunded" };
    };

    it("adds a refund total reported after a lost dispute to the dispute", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, capture);
        await applyWebhookAction(store, disputeLost("evt_dispute"));
        await applyWebhookAction(store, refundTotal("evt_refund", 20));

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.refundedAmount.minorUnits).toBe(50n);
        expect(session?.disputedAmount?.minorUnits).toBe(30n);
        expect(session?.state).toBe("partially_refunded");
    });

    it("ends at the same totals when the refund lands before the dispute", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, capture);
        await applyWebhookAction(store, refundTotal("evt_refund", 20));
        await applyWebhookAction(store, disputeLost("evt_dispute"));

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.refundedAmount.minorUnits).toBe(50n);
        expect(session?.disputedAmount?.minorUnits).toBe(30n);
    });

    it("books a redelivered dispute under a fresh event id once", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, capture);
        await applyWebhookAction(store, disputeLost("evt_dispute"));
        await applyWebhookAction(store, refundTotal("evt_refund", 20));

        const again = await applyWebhookAction(store, disputeLost("evt_dispute_again"));
        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(again.reason).toBe("duplicate");
        expect(session?.refundedAmount.minorUnits).toBe(50n);
        expect(session?.disputedAmount?.minorUnits).toBe(30n);
    });

    it("keeps a refund out of the dispute total", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, capture);
        await applyWebhookAction(store, refundTotal("evt_refund", 20));

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.refundedAmount.minorUnits).toBe(20n);
        expect(session?.disputedAmount).toBeUndefined();
    });

    it("books a refund total within the capture at the capture when the dispute pushes the sum past it", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, capture);
        await applyWebhookAction(store, disputeLost("evt_dispute"));

        const result = await applyWebhookAction(store, refundTotal("evt_refund", 80));
        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(result.applied).toBe(true);
        expect(session?.refundedAmount.minorUnits).toBe(100n);
        expect(session?.state).toBe("refunded");
    });

    it("books a lost dispute whose sum with the stored refunds passes the capture, capped at the capture", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, capture);
        await applyWebhookAction(store, refundTotal("evt_refund", 80));

        const result = await applyWebhookAction(store, disputeLost("evt_dispute"));
        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(result).toStrictEqual({ applied: true, reason: "ok" });
        expect(session?.refundedAmount.minorUnits).toBe(100n);
        expect(session?.disputedAmount?.minorUnits).toBe(30n);
        expect(session?.state).toBe("refunded");
    });

    it("still refuses an ordinary refund delta whose sum with the stored refunds passes the capture", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, capture);
        await applyWebhookAction(store, refundTotal("evt_refund", 80));

        const result = await applyWebhookAction(store, { ...disputeLost("evt_refund_delta"), refundId: "re_2", reversal: undefined });

        expect(result.reason).toBe("invalid_refund_amount");
        await expect(store.getPaymentSession("stripe", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(80n);
    });

    it("still refuses a refund total that alone exceeds the capture", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, capture);
        await applyWebhookAction(store, disputeLost("evt_dispute"));

        const result = await applyWebhookAction(store, refundTotal("evt_refund", 120));
        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(result.reason).toBe("invalid_refund_amount");
        expect(session?.refundedAmount.minorUnits).toBe(30n);
    });
});

describe("applyWebhookAction — a payment event racing another write to its row", () => {
    const capture: WebhookAction = {
        amount: money(100, "USD"),
        eventId: "evt_capture",
        provider: "stripe",
        referenceId: "user_1",
        sessionId: "pi_1",
        type: "payment.captured",
    };

    /** Lands `land` once, between the next payment event's read of its row and that event's write. */
    const racing = (store: MemoryPaymentStore, land: () => Promise<unknown>): PaymentStore => {
        let pending: (() => Promise<unknown>) | undefined = land;

        return Object.assign(Object.create(store) as object, {
            upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard): Promise<boolean> => {
                const hook = pending;

                pending = undefined;
                await hook?.();

                return store.upsertPaymentSession(session, guard);
            },
        }) as PaymentStore;
    };

    it("keeps a lost dispute that commits while an absolute refund total is being written", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, capture);

        const dispute: WebhookAction = {
            amount: money(30, "USD"),
            eventId: "evt_dispute",
            provider: "stripe",
            refundId: "dp_1",
            reversal: "dispute",
            sessionId: "pi_1",
            type: "payment.refunded",
        };
        const refundTotal: WebhookAction = {
            amount: money(20, "USD"),
            amountKind: "absolute",
            eventId: "evt_refund",
            provider: "stripe",
            sessionId: "pi_1",
            type: "payment.refunded",
        };

        await expect(
            applyWebhookAction(
                racing(store, async () => applyWebhookAction(store, dispute)),
                refundTotal,
            ),
        ).resolves.toStrictEqual({
            applied: true,
            reason: "ok",
        });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.refundedAmount.minorUnits).toBe(50n);
        expect(session?.disputedAmount?.minorUnits).toBe(30n);
        expect(session?.state).toBe("partially_refunded");
    });

    it("stores both of two first events for a payment that has no row yet", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const authorized: WebhookAction = { ...capture, eventId: "evt_authorized", type: "payment.authorized" };
        // The capture carries no owner; only the authorization that commits first does.
        const ownerless: WebhookAction = { ...capture, referenceId: undefined };

        await expect(
            applyWebhookAction(
                racing(store, async () => applyWebhookAction(store, authorized)),
                ownerless,
            ),
        ).resolves.toStrictEqual({
            applied: true,
            reason: "ok",
        });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("captured");
        expect(session?.referenceId).toBe("user_1");
    });

    it("keeps a refund that commits while a redelivered capture is being written", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, { ...capture, eventId: "evt_authorized", type: "payment.authorized" });

        // Stripe reports one capture as both `payment_intent.succeeded` and `charge.succeeded`.
        const land = async (): Promise<void> => {
            await applyWebhookAction(store, { ...capture, eventId: "evt_charge" });
            await applyWebhookAction(store, {
                amount: money(30, "USD"),
                eventId: "evt_refund",
                provider: "stripe",
                refundId: "re_1",
                sessionId: "pi_1",
                type: "payment.refunded",
            });
        };

        await expect(applyWebhookAction(racing(store, land), capture)).resolves.toStrictEqual({ applied: false, reason: "illegal_transition" });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.capturedAmount.minorUnits).toBe(100n);
        expect(session?.refundedAmount.minorUnits).toBe(30n);
        expect(session?.state).toBe("partially_refunded");
    });

    it("throws when every guarded write loses, and the redelivery books the refund", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, { ...capture, provider: "polar" });

        const losing = Object.assign(Object.create(store) as object, {
            upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard): Promise<boolean> =>
                guard === undefined ? store.upsertPaymentSession(session) : false,
        }) as PaymentStore;
        const refund: WebhookAction = {
            amount: money(30, "USD"),
            eventId: "evt_refund",
            provider: "polar",
            refundId: "re_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        };

        await expect(applyWebhookAction(losing, refund)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

        // The event claim came back and nothing else was recorded, so the redelivery books the money.
        await expect(applyWebhookAction(store, refund)).resolves.toStrictEqual({ applied: true, reason: "ok" });
        await expect(store.getPaymentSession("polar", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(30n);
    });

    it("books the refund on redelivery when a later pass throws after a lost guarded write", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, { ...capture, provider: "polar" });

        let conflicted = false;
        const flaky = Object.assign(Object.create(store) as object, {
            getPaymentSession: async (provider: ProviderId, id: string): Promise<PaymentSession | undefined> => {
                if (conflicted) {
                    throw new Error("store read failed");
                }

                return store.getPaymentSession(provider, id);
            },
            upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard): Promise<boolean> => {
                if (guard !== undefined) {
                    conflicted = true;

                    return false;
                }

                return store.upsertPaymentSession(session);
            },
        }) as PaymentStore;
        const refund: WebhookAction = {
            amount: money(30, "USD"),
            eventId: "evt_refund",
            provider: "polar",
            refundId: "re_1",
            sessionId: "pi_1",
            type: "payment.refunded",
        };

        await expect(applyWebhookAction(flaky, refund)).rejects.toThrow("store read failed");

        await expect(applyWebhookAction(store, refund)).resolves.toStrictEqual({ applied: true, reason: "ok" });
        await expect(store.getPaymentSession("polar", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(30n);
    });
});

describe("applyWebhookAction — the refund ledger on the row", () => {
    const capture: WebhookAction = {
        amount: money(100, "USD"),
        eventId: "evt_capture",
        provider: "polar",
        referenceId: "user_1",
        sessionId: "pi_1",
        type: "payment.captured",
    };

    const refundEvent = (eventId: string): WebhookAction => {
        return { amount: money(30, "USD"), eventId, provider: "polar", refundId: "re_1", sessionId: "pi_1", type: "payment.refunded" };
    };

    class Stopped extends Error {}

    /**
     * `store`, as seen by an isolate that stops before its `stopAt`-th store call (1-based): that call and every later
     * one throw, a rollback included, so nothing after the stop reaches the store. `calls()` counts the calls made.
     */
    const stoppingAt = (store: MemoryPaymentStore, stopAt: number): { calls: () => number; store: PaymentStore } => {
        let made = 0;
        const proxy = new Proxy(store, {
            get: (target, property, receiver) => {
                const value: unknown = Reflect.get(target, property, receiver);

                if (typeof value !== "function") {
                    return value;
                }

                return async (...args: unknown[]): Promise<unknown> => {
                    made += 1;

                    if (made >= stopAt) {
                        throw new Stopped("isolate stopped");
                    }

                    return (value as (...parameters: unknown[]) => Promise<unknown>).apply(target, args);
                };
            },
        });

        return { calls: () => made, store: proxy };
    };

    it("books a refund once whatever store call a stopped isolate never made", async () => {
        expect.hasAssertions();

        const probe = new MemoryPaymentStore();

        await applyWebhookAction(probe, capture);

        const counting = stoppingAt(probe, Number.POSITIVE_INFINITY);

        await applyWebhookAction(counting.store, refundEvent("evt_refund"));

        const calls = counting.calls();

        // The claim, the row read, the pre-change marker read, the row write, then the pending-refund reads.
        expect(calls).toBeGreaterThanOrEqual(4);

        for (let stopAt = 1; stopAt <= calls; stopAt += 1) {
            const store = new MemoryPaymentStore();

            // eslint-disable-next-line no-await-in-loop -- one isolate per stop point, each on its own store
            await applyWebhookAction(store, capture);

            // eslint-disable-next-line no-await-in-loop -- see above
            await expect(applyWebhookAction(stoppingAt(store, stopAt).store, refundEvent("evt_refund"))).rejects.toBeInstanceOf(Stopped);

            // The provider redelivers, and Polar restates the refund under `refund.updated`. A stop before the row write
            // leaves the event id claimed, so the redelivery of that id is dropped; the restatement then books the refund.
            // eslint-disable-next-line no-await-in-loop -- see above
            await applyWebhookAction(store, refundEvent("evt_refund"));
            // eslint-disable-next-line no-await-in-loop -- see above
            await applyWebhookAction(store, refundEvent("evt_refund_updated"));

            // eslint-disable-next-line no-await-in-loop -- see above
            const session = await store.getPaymentSession("polar", "pi_1");

            expect(session?.refundedAmount.minorUnits).toBe(30n);
            expect(session?.bookedRefunds?.map((refund) => refund.id)).toStrictEqual(["re_1"]);
        }
    });

    it.each(["", "  "])("refuses a refund delta whose id is blank (%j), and still books an absolute total without one", async (refundId) => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const getEventClaim = vi.spyOn(store, "getEventClaim");

        await applyWebhookAction(store, capture);

        await expect(applyWebhookAction(store, { ...refundEvent("evt_blank"), refundId })).resolves.toStrictEqual({
            applied: false,
            reason: "invalid_refund_amount",
        });
        expect(getEventClaim).not.toHaveBeenCalledWith("polar", expect.stringMatching(/^local-refund:/u));
        await expect(
            applyWebhookAction(store, {
                amount: money(30, "USD"),
                amountKind: "absolute",
                eventId: "evt_total",
                provider: "polar",
                sessionId: "pi_1",
                type: "payment.refunded",
            }),
        ).resolves.toStrictEqual({ applied: true, reason: "ok" });
    });

    it("answers duplicate for a refund booked before rows named their refunds", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        // A row as written before `bookedRefunds` existed, with the marker its booking left in the events table.
        await store.upsertPaymentSession({
            amount: money(100, "USD"),
            capturedAmount: money(100, "USD"),
            createdAt: 0,
            id: "pi_1",
            provider: "polar",
            referenceId: "user_1",
            refundedAmount: money(30, "USD"),
            state: "partially_refunded",
            updatedAt: 0,
        });
        await store.markEventProcessed("polar", "local-refund:pi_1:id:re_1", "marker.local_refund");

        await expect(applyWebhookAction(store, refundEvent("evt_refund_updated"))).resolves.toStrictEqual({ applied: false, reason: "duplicate" });
        await expect(store.getPaymentSession("polar", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(30n);
    });
});
