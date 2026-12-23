import { describe, expect, it, vi } from "vitest";

import type { PaymentAdapter } from "../src/adapter";
import { money } from "../src/money";
import type { PaymentObserver } from "../src/observability";
import { reconcile } from "../src/reconcile";
import { MemoryPaymentStore } from "../src/store";
import applyWebhookAction from "../src/sync";
import type { PaymentSession, ProviderRefund, Subscription, WebhookAction } from "../src/types";

const subscription = (state: Subscription["state"]): Subscription => {
    return {
        cancelAtPeriodEnd: false,
        createdAt: 100,
        id: "sub_1",
        priceId: "price_1",
        provider: "stripe",
        quantity: 1,
        referenceId: "user_1",
        state,
        updatedAt: 100,
    };
};

// Adapter whose "provider truth" is fixed: an active subscription and a captured payment.
const truthAdapter = (): PaymentAdapter =>
    ({
        getPaymentStatus: async (sessionId: string) => {
            return {
                amount: money(1000, "USD"),
                capturedAmount: money(1000, "USD"),
                createdAt: 5,
                id: sessionId,
                provider: "stripe",
                referenceId: "user_1",
                refundedAmount: money(0, "USD"),
                state: "captured",
                updatedAt: 5,
            };
        },
        getSubscriptionStatus: async () => subscription("active"),
        identifier: "stripe",
    }) as unknown as PaymentAdapter;

describe("reconcile", () => {
    it("counts a sweep's refused row as a changed row and reports it as drift", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        await store.upsertSubscription({ ...subscription("active"), id: "sub_live" });
        await store.upsertSubscription({ ...subscription("past_due"), id: "sub_2" });

        const observer = vi.fn<PaymentObserver>();
        const adapter = {
            ...truthAdapter(),
            getSubscriptionStatus: async () => {
                return { ...subscription("active"), id: "sub_2" };
            },
        } as PaymentAdapter;
        const result = await reconcile({ adapter, observability: observer, singleSubscriptionPerReference: true, store, subscriptionIds: ["sub_2"] });

        expect(result.updatedSubscriptions).toBe(1);
        expect(observer).toHaveBeenCalledWith(expect.objectContaining({ id: "sub_2", type: "reconcile.drift" }));
    });

    it("records a refused revival as paused, so the customer can still cancel it", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        await store.upsertSubscription({ ...subscription("active"), id: "sub_live" });
        await store.upsertSubscription({ ...subscription("canceled"), id: "sub_2" });

        const adapter = {
            ...truthAdapter(),
            getSubscriptionStatus: async () => {
                return { ...subscription("active"), id: "sub_2" };
            },
        } as PaymentAdapter;
        await reconcile({ adapter, singleSubscriptionPerReference: true, store, subscriptionIds: ["sub_2"] });

        await expect(store.getSubscription("stripe", "sub_2")).resolves.toMatchObject({ state: "paused" });
    });

    it("does not reactivate a refused subscription when the provider still reports it active", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        // The reference already holds a live subscription, so the past-due row must not be activated by reconciliation.
        await store.upsertSubscription({ ...subscription("active"), id: "sub_live" });
        await store.upsertSubscription({ ...subscription("past_due"), id: "sub_2" });

        const observer = vi.fn<PaymentObserver>();
        const adapter = {
            ...truthAdapter(),
            getSubscriptionStatus: async () => {
                return { ...subscription("active"), id: "sub_2" };
            },
        } as PaymentAdapter;
        await reconcile({ adapter, observability: observer, singleSubscriptionPerReference: true, store, subscriptionIds: ["sub_2"] });

        await expect(store.getSubscription("stripe", "sub_2")).resolves.toMatchObject({ state: "past_due" });
        expect(observer).toHaveBeenCalledWith({ provider: "stripe", subscriptionId: "sub_2", type: "subscription.duplicate" });
    });

    it("does not overwrite a webhook that lands between its read and its write", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("past_due"));

        // The second read is the one reconcile takes just before deciding to write. A webhook lands
        // right after it returns, so the write that follows was decided on a row that is now stale.
        const storedRead = store.getSubscription.bind(store);
        const storedWrite = store.upsertSubscription.bind(store);
        let reads = 0;

        store.getSubscription = async (provider, id) => {
            reads += 1;

            const row = await storedRead(provider, id);

            if (reads === 2) {
                await storedWrite({ ...subscription("canceled"), updatedAt: 200 });
            }

            return row;
        };

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter: truthAdapter(), store, subscriptionIds: ["sub_1"] });

        expect(result.updatedSubscriptions).toBe(0);

        const stored = await storedRead("stripe", "sub_1");

        expect(stored?.state).toBe("canceled");
    });

    it("repairs a subscription the store missed (drift from a dropped webhook)", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        // Store stuck on a stale state a missed cancellation→reactivation left behind.
        await store.upsertSubscription(subscription("past_due"));

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter: truthAdapter(), store, subscriptionIds: ["sub_1"] });

        expect(result).toEqual({
            checkedPayments: 0,
            checkedSubscriptions: 1,
            checkedUsage: 0,
            failedPayments: 0,
            failedSubscriptions: 0,
            failedUsage: 0,
            updatedPayments: 0,
            updatedSubscriptions: 1,
            updatedUsage: 0,
        });

        const repaired = await store.getSubscription("stripe", "sub_1");

        expect(repaired?.state).toBe("active");
        // createdAt of the existing row is preserved.
        expect(repaired?.createdAt).toBe(100);
    });

    it("repairs a missed add-on removal and a missed period roll, keeping the stored event time", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const truth = { ...subscription("active"), currentPeriodStart: 2000, priceIds: ["price_1"] };
        const adapter = { ...truthAdapter(), getSubscriptionStatus: async () => truth } as PaymentAdapter;

        // Same primary price, but the add-on is still on the row — and with it, its entitlement.
        await store.upsertSubscription({ ...truth, lastEventAt: 900, priceIds: ["price_1", "price_addon"] });

        await expect(reconcile({ singleSubscriptionPerReference: false, adapter, store, subscriptionIds: ["sub_1"] })).resolves.toMatchObject({
            updatedSubscriptions: 1,
        });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ lastEventAt: 900, priceIds: ["price_1"] });

        await store.upsertSubscription({ ...truth, currentPeriodStart: 1000 });

        await expect(reconcile({ singleSubscriptionPerReference: false, adapter, store, subscriptionIds: ["sub_1"] })).resolves.toMatchObject({
            updatedSubscriptions: 1,
        });

        // An unknown set (`undefined`) is not drift.
        const unknownSet = { ...truth, priceIds: undefined };

        await expect(
            reconcile({
                singleSubscriptionPerReference: false,
                adapter: { ...adapter, getSubscriptionStatus: async () => unknownSet },
                store,
                subscriptionIds: ["sub_1"],
            }),
        ).resolves.toMatchObject({ updatedSubscriptions: 0 });
    });

    it("keeps a price it confirmed with the provider over a stale event that arrives later", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const event = { provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1" } as const;

        // The row's price came from a stale event; the provider confirms it (no drift), then an older event names another.
        await applyWebhookAction(store, { ...event, eventId: "e1", occurredAt: 10_000, type: "subscription.active" });
        await applyWebhookAction(store, { ...event, eventId: "e2", occurredAt: 8000, priceId: "price_1", type: "subscription.updated" });

        const stored = (await store.getSubscription("stripe", "sub_1"))!;
        const confirming = {
            ...truthAdapter(),
            getSubscriptionStatus: async () => {
                return { ...stored, priceEventAt: undefined };
            },
        } as PaymentAdapter;
        const result = await reconcile({ adapter: confirming, singleSubscriptionPerReference: false, store, subscriptionIds: ["sub_1"] });
        await applyWebhookAction(store, { ...event, eventId: "e3", occurredAt: 9000, priceId: "price_other", type: "subscription.updated" });

        expect(result.updatedSubscriptions).toBe(0);
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ priceId: "price_1" });
    });

    it("is a no-op when the store already matches the provider", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("active"));

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter: truthAdapter(), store, subscriptionIds: ["sub_1"] });

        expect(result.updatedSubscriptions).toBe(0);
    });

    it("inserts and repairs payment sessions", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter: truthAdapter(), paymentSessionIds: ["pi_1"], store });

        expect(result).toEqual({
            checkedPayments: 1,
            checkedSubscriptions: 0,
            checkedUsage: 0,
            failedPayments: 0,
            failedSubscriptions: 0,
            failedUsage: 0,
            updatedPayments: 1,
            updatedSubscriptions: 0,
            updatedUsage: 0,
        });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("captured");
        expect(session?.capturedAmount.minorUnits).toBe(1000n);
    });

    it("does not erase a refund when the provider status can't see it (reconcile must not re-entitle)", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        // A `charge.refunded` webhook already marked this session refunded in the store.
        await store.upsertPaymentSession({
            amount: money(1000, "USD"),
            capturedAmount: money(1000, "USD"),
            createdAt: 100,
            id: "pi_1",
            provider: "stripe",
            referenceId: "user_1",
            refundedAmount: money(1000, "USD"),
            state: "refunded",
            updatedAt: 100,
        });

        // The provider snapshot reports captured / refunded 0 (a Stripe PaymentIntent stays `succeeded`
        // after a refund). Reconcile must preserve the refund rather than overwrite it back to captured.
        const result = await reconcile({ singleSubscriptionPerReference: false, adapter: truthAdapter(), paymentSessionIds: ["pi_1"], store });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(result.updatedPayments).toBe(0);
        expect(session?.state).toBe("refunded");
        expect(session?.refundedAmount.minorUnits).toBe(1000n);
    });

    it("does not blank a stored referenceId when the provider snapshot omits it", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        // Provider truth for this session carries an empty reference (e.g. a Polar order snapshot).
        const blankReferenceAdapter = {
            getPaymentStatus: async (sessionId: string) => {
                return {
                    amount: money(1000, "USD"),
                    capturedAmount: money(1000, "USD"),
                    createdAt: 5,
                    id: sessionId,
                    provider: "stripe",
                    referenceId: "",
                    refundedAmount: money(0, "USD"),
                    state: "captured" as const,
                    updatedAt: 5,
                };
            },
            identifier: "stripe",
        } as unknown as PaymentAdapter;

        await store.upsertPaymentSession({
            amount: money(1000, "USD"),
            capturedAmount: money(1000, "USD"),
            createdAt: 100,
            id: "pi_1",
            provider: "stripe",
            referenceId: "user_1",
            refundedAmount: money(0, "USD"),
            state: "captured",
            updatedAt: 100,
        });

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter: blankReferenceAdapter, paymentSessionIds: ["pi_1"], store });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(result.updatedPayments).toBe(0);
        expect(session?.referenceId).toBe("user_1");
    });

    it("isolates a failing id so the rest of the batch still self-heals", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("past_due"));

        // First id throws (e.g. a deleted/404'd subscription); the second must still reconcile.
        const flakyAdapter = {
            getSubscriptionStatus: async (id: string) => {
                if (id === "sub_boom") {
                    throw new Error("provider 404");
                }

                return subscription("active");
            },
            identifier: "stripe",
        } as unknown as PaymentAdapter;

        const events: { type: string }[] = [];

        const result = await reconcile({
            adapter: flakyAdapter,
            singleSubscriptionPerReference: false,
            observability: (event) => events.push(event),
            store,
            subscriptionIds: ["sub_boom", "sub_1"],
        });

        expect(result).toEqual({
            checkedPayments: 0,
            checkedSubscriptions: 2,
            checkedUsage: 0,
            failedPayments: 0,
            failedSubscriptions: 1,
            failedUsage: 0,
            updatedPayments: 0,
            updatedSubscriptions: 1,
            updatedUsage: 0,
        });

        // The healthy id was still repaired despite the sibling failure.
        const repairedSub = await store.getSubscription("stripe", "sub_1");

        expect(repairedSub?.state).toBe("active");
        // The failure is surfaced and `reconcile.completed` always fires.
        expect(events.map((event) => event.type)).toContain("reconcile.error");
        expect(events.at(-1)?.type).toBe("reconcile.completed");
    });

    it("bounds the provider reads in flight during a sweep", async () => {
        expect.assertions(2);

        // Each provider read parks until eight are in flight at once, so the peak is the pool's bound, reached, not a timing accident.
        const POOL = 8;
        let entered = 0;
        let inFlight = 0;
        let peak = 0;
        let openGate: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => {
            openGate = resolve;
        });
        const adapter = {
            ...truthAdapter(),
            getSubscriptionStatus: async (id: string) => {
                inFlight += 1;
                entered += 1;
                peak = Math.max(peak, inFlight);

                if (entered === POOL) {
                    openGate();
                }

                await gate;
                inFlight -= 1;

                return { ...subscription("active"), id };
            },
        };
        const ids = Array.from({ length: 20 }, (_, index) => `sub_${String(index)}`);

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter, store: new MemoryPaymentStore(), subscriptionIds: ids });

        expect(peak).toBe(POOL);
        expect(result.updatedSubscriptions).toBe(20);
    });

    it("skips the write when a webhook landed on the row mid-sweep", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const stale = { ...subscription("past_due"), lastEventAt: 100 };
        const calls: string[] = [];

        await store.upsertSubscription(stale);

        // The webhook lands while the adapter call is in flight: the read before it sees the
        // stale row, the read after it sees the newer one.
        vi.spyOn(store, "getSubscription")
            .mockImplementationOnce(async () => {
                calls.push("read");

                return stale;
            })
            .mockImplementationOnce(async () => {
                calls.push("read");

                // Same timestamps: only the row's content shows the webhook landed.
                return { ...subscription("canceled"), lastEventAt: 100 };
            });

        const upsert = vi.spyOn(store, "upsertSubscription");
        const adapter = {
            ...truthAdapter(),
            getSubscriptionStatus: async () => {
                calls.push("adapter");

                return subscription("active");
            },
        } as PaymentAdapter;

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter, store, subscriptionIds: ["sub_1"] });

        expect(calls).toEqual(["read", "adapter", "read"]);
        expect(upsert).not.toHaveBeenCalled();
        expect(result.updatedSubscriptions).toBe(0);
    });

    it("skips the payment write when a webhook landed on the row mid-sweep", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const stale = {
            amount: money(1000, "USD"),
            capturedAmount: money(0, "USD"),
            createdAt: 1,
            id: "pay_1",
            provider: "stripe",
            referenceId: "user_1",
            refundedAmount: money(0, "USD"),
            state: "initiated",
            updatedAt: 1,
        } as const;
        const calls: string[] = [];

        await store.upsertPaymentSession(stale);

        vi.spyOn(store, "getPaymentSession")
            .mockImplementationOnce(async () => {
                calls.push("read");

                return stale;
            })
            .mockImplementationOnce(async () => {
                calls.push("read");

                return { ...stale, state: "failed", updatedAt: 2 };
            });

        const upsert = vi.spyOn(store, "upsertPaymentSession");
        const base = truthAdapter();
        const adapter = {
            ...base,
            getPaymentStatus: async (sessionId: string) => {
                calls.push("adapter");

                return base.getPaymentStatus(sessionId);
            },
        };

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter, paymentSessionIds: ["pay_1"], store });

        expect(calls).toEqual(["read", "adapter", "read"]);
        expect(upsert).not.toHaveBeenCalled();
        expect(result.updatedPayments).toBe(0);
    });

    it("re-forwards a usage event whose upstream report failed, and marks it reported", async () => {
        expect.assertions(4);

        // Regression: `reportedToProvider` was written by every `track` and read by
        // nothing, so one transient 5xx lost that metered unit upstream for good —
        // under-billing and over-entitling the customer on a provider that owns
        // entitlements.
        const store = new MemoryPaymentStore();
        const reported: { idempotencyKey: string; quantity: number }[] = [];
        const adapter = {
            capabilities: { usageMetering: true },
            getPaymentStatus: async () => {
                throw new Error("not used");
            },
            getSubscriptionStatus: async () => subscription("active"),
            identifier: "stripe",
            reportUsage: async (input: { idempotencyKey: string; quantity: number }) => {
                reported.push({ idempotencyKey: input.idempotencyKey, quantity: input.quantity });
            },
        } as unknown as PaymentAdapter;

        await store.recordUsage({
            createdAt: 1,
            featureId: "tokens",
            idempotencyKey: "evt_1",
            provider: "stripe",
            quantity: 5,
            referenceId: "user_1",
            reportedToProvider: false,
        });
        // A "set" marker: its upstream delta was relative to the total at the time,
        // so it is NOT a retry candidate and must never be re-sent.
        await store.recordUsage({
            createdAt: 2,
            featureId: "tokens",
            idempotencyKey: "evt_2",
            mode: "set",
            provider: "stripe",
            quantity: 9,
            referenceId: "user_1",
            reportedToProvider: false,
        });

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter, store });

        expect(reported).toStrictEqual([{ idempotencyKey: "evt_1", quantity: 5 }]);
        expect(result.updatedUsage).toBe(1);
        expect(result.checkedUsage).toBe(1);

        // Marked reported, so the next sweep does not send it again.
        await expect(store.listUnreportedUsage("stripe", 10, Number.POSITIVE_INFINITY)).resolves.toStrictEqual([]);
    });

    it("never regresses a refunded row to partially_refunded", async () => {
        expect.assertions(3);

        // Regression: the state guard only caught a provider truth of `captured`, so a provider
        // reporting `partially_refunded` slid a locally `refunded` row back a rung while the refunded
        // total stayed `max`-ed at full. Reachable today, not hypothetically: Polar's `orderToSession`
        // and Creem's `checkoutToSession` both map a `partially_refunded` status but fill
        // `refundedAmount` only for a fully `refunded` one, so a fully refunded row reconciles against
        // `{ state: "partially_refunded", refundedAmount: 0 }`. The row then claims its whole captured
        // amount is refunded under a "partially refunded" label — which `check` and every remainder
        // calculation read, and which is non-terminal where `refunded` is terminal.
        const store = new MemoryPaymentStore();
        const refunded = {
            amount: money(1000, "USD"),
            capturedAmount: money(1000, "USD"),
            createdAt: 5,
            id: "ord_1",
            provider: "polar" as const,
            referenceId: "user_1",
            refundedAmount: money(1000, "USD"),
            state: "refunded" as const,
            updatedAt: 5,
        };

        await store.upsertPaymentSession(refunded);

        const adapter = {
            getPaymentStatus: async () => {
                return { ...refunded, refundedAmount: money(0, "USD"), state: "partially_refunded" as const };
            },
            identifier: "polar",
        } as unknown as PaymentAdapter;

        await reconcile({ singleSubscriptionPerReference: false, adapter, paymentSessionIds: ["ord_1"], store });

        const merged = await store.getPaymentSession("polar", "ord_1");

        expect(merged?.state).toBe("refunded");
        expect(merged?.refundedAmount.minorUnits).toBe(1000n);
        // The label and the total agree, which is the invariant `refundPayment` and `sync.ts` both hold.
        expect(merged?.refundedAmount.minorUnits).toBe(merged?.capturedAmount.minorUnits);
    });

    it("still advances a partially refunded row to refunded", async () => {
        expect.assertions(2);

        // The ladder only blocks a regression — a genuine advance up it must still land, or a refund
        // completed out of band would never reach the row.
        const store = new MemoryPaymentStore();
        const partial = {
            amount: money(1000, "USD"),
            capturedAmount: money(1000, "USD"),
            createdAt: 5,
            id: "ord_1",
            provider: "polar" as const,
            referenceId: "user_1",
            refundedAmount: money(300, "USD"),
            state: "partially_refunded" as const,
            updatedAt: 5,
        };

        await store.upsertPaymentSession(partial);

        const adapter = {
            getPaymentStatus: async () => {
                return { ...partial, refundedAmount: money(1000, "USD"), state: "refunded" as const };
            },
            identifier: "polar",
        } as unknown as PaymentAdapter;

        await reconcile({ singleSubscriptionPerReference: false, adapter, paymentSessionIds: ["ord_1"], store });

        const merged = await store.getPaymentSession("polar", "ord_1");

        expect(merged?.state).toBe("refunded");
        expect(merged?.refundedAmount.minorUnits).toBe(1000n);
    });

    it("never lets provider truth move a stored subscription referenceId", async () => {
        expect.assertions(3);

        // Regression: `referenceId` is framework-controlled owner attribution pinned into checkout
        // metadata, not provider truth. A read that doesn't echo that metadata resolves to `""`
        // (Stripe, Polar) or falls back to the provider's own CUSTOMER id (Creem, Dodo), and reconcile
        // wrote it straight over the row — orphaning it from `by_reference`, `check`/`hasActivePrice`
        // and the default authorizer. `sync.ts` never rewrites the field, so it stayed wrong forever.
        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("active"), provider: "creem" });

        const adapter = {
            getSubscriptionStatus: async () => {
                return { ...subscription("past_due"), provider: "creem" as const, referenceId: "cust_abc" };
            },
            identifier: "creem",
        } as unknown as PaymentAdapter;

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter, store, subscriptionIds: ["sub_1"] });

        expect(result.updatedSubscriptions).toBe(1);

        const repaired = await store.getSubscription("creem", "sub_1");

        // The lifecycle state IS provider truth and still lands; the owner does not move.
        expect(repaired?.state).toBe("past_due");
        expect(repaired?.referenceId).toBe("user_1");
    });

    it("never names an owner from the provider's snapshot, not even for a blank row", async () => {
        expect.assertions(2);

        // The snapshot's metadata may be one a buyer wrote on a hosted link: only a webhook carrying the
        // checkout's token can name an owner.
        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("past_due"), referenceId: "" });

        await reconcile({ singleSubscriptionPerReference: false, adapter: truthAdapter(), store, subscriptionIds: ["sub_1"] });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ referenceId: "", state: "active" });
        await expect(store.listSubscriptionsByReference("user_1")).resolves.toHaveLength(0);
    });

    it("skips the usage sweep for a provider whose forward carries no idempotency key", async () => {
        expect.assertions(3);

        // Regression: the sweep re-sends any row the store still reports as unreported, and a row is
        // unreported whether the REQUEST failed or only its RESPONSE was lost. Stripe/Polar/Dodo carry
        // the event key in the ingestion body so both collapse to one debit; `autumn-js` has no
        // idempotency surface at all, so the retry was a second debit against usage that happened once.
        const store = new MemoryPaymentStore();
        const reported: number[] = [];
        const adapter = {
            capabilities: { usageMetering: true },
            identifier: "autumn",
            reportUsage: async (input: { quantity: number }) => {
                reported.push(input.quantity);
            },
        } as unknown as PaymentAdapter;

        await store.recordUsage({
            createdAt: 1,
            featureId: "tokens",
            idempotencyKey: "evt_1",
            provider: "autumn",
            quantity: 5,
            referenceId: "user_1",
            reportedToProvider: false,
        });

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter, store });

        expect(reported).toStrictEqual([]);
        expect(result.checkedUsage).toBe(0);
        // Still pending: the sweep declines to guess, it does not mark the row done.
        await expect(store.listUnreportedUsage("autumn", 10, Number.POSITIVE_INFINITY)).resolves.toHaveLength(1);
    });

    it("leaves a usage event pending when the retried forward fails again", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const adapter = {
            capabilities: { usageMetering: true },
            identifier: "stripe",
            reportUsage: async () => {
                throw new Error("provider 503");
            },
        } as unknown as PaymentAdapter;

        await store.recordUsage({
            createdAt: 1,
            featureId: "tokens",
            idempotencyKey: "evt_1",
            provider: "stripe",
            quantity: 5,
            referenceId: "user_1",
            reportedToProvider: false,
        });

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter, store });

        expect(result.failedUsage).toBe(1);
        await expect(store.listUnreportedUsage("stripe", 10, Number.POSITIVE_INFINITY)).resolves.toHaveLength(1);
    });

    it("does not let a full batch of events with no customer starve a newer event's forward", async () => {
        expect.assertions(4);

        // Regression: a forward that kept failing (Stripe refuses a reference with no
        // customer) left its row first in the oldest-first batch on every tick, so once
        // `usageReportLimit` such rows piled up no newer event was ever forwarded.
        const store = new MemoryPaymentStore();
        const reported: string[] = [];
        const adapter = {
            capabilities: { usageMetering: true },
            identifier: "stripe",
            reportUsage: async (input: { customerId?: string; idempotencyKey: string }) => {
                if (input.customerId === undefined) {
                    throw new Error("no Stripe customer");
                }

                reported.push(input.idempotencyKey);
            },
        } as unknown as PaymentAdapter;

        const record = (createdAt: number, referenceId: string) =>
            store.recordUsage({
                createdAt,
                featureId: "tokens",
                idempotencyKey: `evt_${String(createdAt)}`,
                provider: "stripe",
                quantity: 1,
                referenceId,
                reportedToProvider: false,
            });

        await store.upsertCustomer({ createdAt: 1, id: "cus_1", provider: "stripe", referenceId: "user_paying" });
        await record(1, "user_orphan");
        await record(2, "user_orphan");
        await record(3, "user_paying");

        const first = await reconcile({ adapter, singleSubscriptionPerReference: false, store, usageReportLimit: 2 });
        const second = await reconcile({ adapter, singleSubscriptionPerReference: false, store, usageReportLimit: 2 });

        expect(first.failedUsage).toBe(2);
        expect(second.updatedUsage).toBe(1);
        expect(reported).toStrictEqual(["evt_3"]);
        // Deferred, not dropped: the orphaned events are retried once their backoff passes.
        await expect(store.listUnreportedUsage("stripe", 10, Number.POSITIVE_INFINITY)).resolves.toHaveLength(2);
    });

    it("looks up each reference's customer once per tick, and still reports every event in order", async () => {
        expect.assertions(3);

        // Regression: the sweep awaited `getCustomerByReference` once per event, so a
        // batch of events for one reference repeated the same lookup.
        const store = new MemoryPaymentStore();
        const lookup = vi.spyOn(store, "getCustomerByReference");
        const reported: string[] = [];
        const adapter = {
            capabilities: { usageMetering: true },
            getPaymentStatus: async () => {
                throw new Error("not used");
            },
            getSubscriptionStatus: async () => subscription("active"),
            identifier: "stripe",
            reportUsage: async (input: { idempotencyKey: string }) => {
                reported.push(input.idempotencyKey);
            },
        } as unknown as PaymentAdapter;

        const record = (createdAt: number, referenceId: string) =>
            store.recordUsage({
                createdAt,
                featureId: "tokens",
                idempotencyKey: `evt_${String(createdAt)}`,
                provider: "stripe",
                quantity: 5,
                referenceId,
                reportedToProvider: false,
            });

        await store.upsertCustomer({ createdAt: 1, id: "cus_1", provider: "stripe", referenceId: "user_1" });
        await store.upsertCustomer({ createdAt: 1, id: "cus_2", provider: "stripe", referenceId: "user_2" });
        await record(1, "user_1");
        await record(2, "user_1");
        await record(3, "user_2");

        const result = await reconcile({ singleSubscriptionPerReference: false, adapter, store });

        expect(lookup.mock.calls).toStrictEqual([
            ["stripe", "user_1"],
            ["stripe", "user_2"],
        ]);
        expect(reported).toStrictEqual(["evt_1", "evt_2", "evt_3"]);
        expect(result.updatedUsage).toBe(3);
    });

    it("picks up a customer created mid-tick for a later event of the same reference", async () => {
        expect.assertions(2);

        // Regression: a miss was memoised as `undefined` for the whole tick, so an event
        // after the customer was created still reported with no customer id.
        const store = new MemoryPaymentStore();
        const reported: (string | undefined)[] = [];
        const adapter = {
            capabilities: { usageMetering: true },
            identifier: "stripe",
            reportUsage: async (input: { customerId?: string; idempotencyKey: string }) => {
                reported.push(input.customerId);

                if (input.idempotencyKey === "evt_1") {
                    await store.upsertCustomer({
                        createdAt: 1,
                        id: "cus_new",
                        provider: "stripe",
                        referenceId: "user_1",
                    });
                }
            },
        } as unknown as PaymentAdapter;

        await store.recordUsage({
            createdAt: 1,
            featureId: "tokens",
            idempotencyKey: "evt_1",
            provider: "stripe",
            quantity: 5,
            referenceId: "user_1",
            reportedToProvider: false,
        });
        await store.recordUsage({
            createdAt: 2,
            featureId: "tokens",
            idempotencyKey: "evt_2",
            provider: "stripe",
            quantity: 5,
            referenceId: "user_1",
            reportedToProvider: false,
        });

        await reconcile({ singleSubscriptionPerReference: false, adapter, store });

        expect(reported).toStrictEqual([undefined, "cus_new"]);
        await expect(store.listUnreportedUsage("stripe", 10, Number.POSITIVE_INFINITY)).resolves.toStrictEqual([]);
    });

    it("does not cache a failed customer lookup across ticks", async () => {
        expect.assertions(4);

        // The memo lives for one tick only: a lookup that failed in one tick must be
        // retried by the next, not replayed from a cache.
        const store = new MemoryPaymentStore();
        const lookup = vi.spyOn(store, "getCustomerByReference").mockRejectedValueOnce(new Error("db unavailable"));
        const adapter = {
            capabilities: { usageMetering: true },
            identifier: "stripe",
            reportUsage: async () => undefined,
        } as unknown as PaymentAdapter;

        await store.recordUsage({
            createdAt: 1,
            featureId: "tokens",
            idempotencyKey: "evt_1",
            provider: "stripe",
            quantity: 5,
            referenceId: "user_1",
            reportedToProvider: false,
        });

        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });

        try {
            const first = await reconcile({ singleSubscriptionPerReference: false, adapter, store });

            expect(first.failedUsage).toBe(1);

            // Past the failed forward's backoff, so the next tick retries it.
            vi.setSystemTime(1_000_000 + 6 * 60 * 60 * 1000);

            const second = await reconcile({ singleSubscriptionPerReference: false, adapter, store });

            expect(second.updatedUsage).toBe(1);
        } finally {
            vi.useRealTimers();
        }

        expect(lookup).toHaveBeenCalledTimes(2);
        await expect(store.listUnreportedUsage("stripe", 10, Number.POSITIVE_INFINITY)).resolves.toStrictEqual([]);
    });

    it("times a failed forward's backoff from the failure, not from the start of the sweep", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const failedAt = 1_000_000 + 10 * 60 * 1000;
        const adapter = {
            capabilities: { usageMetering: true },
            identifier: "stripe",
            reportUsage: async () => {
                // A slow provider: the failure lands well after the sweep began.
                vi.setSystemTime(failedAt);

                throw new Error("provider down");
            },
        } as unknown as PaymentAdapter;

        await store.recordUsage({
            createdAt: 1_000_000,
            featureId: "tokens",
            idempotencyKey: "evt_slow",
            provider: "stripe",
            quantity: 5,
            referenceId: "user_1",
            reportedToProvider: false,
        });

        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });

        try {
            await reconcile({ singleSubscriptionPerReference: false, adapter, store });
        } finally {
            vi.useRealTimers();
        }

        // Half the minimum wait after the failure, the row must still be backing off.
        await expect(store.listUnreportedUsage("stripe", 10, failedAt + 30_000)).resolves.toStrictEqual([]);
    });
});

describe("reconcile — a lost dispute beside refunds", () => {
    // Dodo's snapshot sums `refunds[]` only: a lost dispute never appears in it.
    const disputed = {
        amount: money(100, "USD"),
        capturedAmount: money(100, "USD"),
        createdAt: 5,
        disputedAmount: money(30, "USD"),
        id: "pay_1",
        provider: "dodopayments" as const,
        referenceId: "user_1",
        refundedAmount: money(30, "USD"),
        state: "partially_refunded" as const,
        updatedAt: 5,
    };

    const snapshotAdapter = (refundedMinor: number, state: "captured" | "partially_refunded" | "refunded"): PaymentAdapter =>
        ({
            getPaymentStatus: async () => {
                return { ...disputed, disputedAmount: undefined, referenceId: "", refundedAmount: money(refundedMinor, "USD"), state };
            },
            identifier: "dodopayments",
        }) as unknown as PaymentAdapter;

    it("adds the provider's refund total to the booked dispute", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(disputed);
        await reconcile({ adapter: snapshotAdapter(20, "partially_refunded"), paymentSessionIds: ["pay_1"], singleSubscriptionPerReference: false, store });

        const merged = await store.getPaymentSession("dodopayments", "pay_1");

        expect(merged?.refundedAmount.minorUnits).toBe(50n);
        expect(merged?.disputedAmount?.minorUnits).toBe(30n);
        expect(merged?.state).toBe("partially_refunded");
    });

    it("keeps the dispute when the provider reports no refund", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(disputed);
        await reconcile({ adapter: snapshotAdapter(0, "captured"), paymentSessionIds: ["pay_1"], singleSubscriptionPerReference: false, store });

        const merged = await store.getPaymentSession("dodopayments", "pay_1");

        expect(merged?.refundedAmount.minorUnits).toBe(30n);
        expect(merged?.disputedAmount?.minorUnits).toBe(30n);
        expect(merged?.state).toBe("partially_refunded");
    });

    it("labels a total that reaches the captured amount refunded", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(disputed);
        await reconcile({ adapter: snapshotAdapter(70, "partially_refunded"), paymentSessionIds: ["pay_1"], singleSubscriptionPerReference: false, store });

        const merged = await store.getPaymentSession("dodopayments", "pay_1");

        expect(merged?.refundedAmount.minorUnits).toBe(100n);
        expect(merged?.state).toBe("refunded");
    });

    it("caps a refund total plus the dispute at the captured amount", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(disputed);
        await reconcile({ adapter: snapshotAdapter(80, "partially_refunded"), paymentSessionIds: ["pay_1"], singleSubscriptionPerReference: false, store });

        const merged = await store.getPaymentSession("dodopayments", "pay_1");

        expect(merged?.refundedAmount.minorUnits).toBe(100n);
        expect(merged?.state).toBe("refunded");
    });
});

describe("reconcile — a refund total beside the refund webhooks that make it up (Polar)", () => {
    const stored: PaymentSession = {
        amount: money(1000, "USD"),
        capturedAmount: money(1000, "USD"),
        createdAt: 1,
        id: "ord_1",
        provider: "polar",
        referenceId: "user_1",
        refundedAmount: money(0, "USD"),
        state: "captured",
        updatedAt: 1,
    };

    /** A Polar adapter whose order snapshot reports `refunded` and whose refund list is `listRefunds`. */
    const polarAdapter = (refunded: number, listRefunds: () => Promise<ProviderRefund[]>): PaymentAdapter =>
        ({
            getPaymentStatus: async () => {
                return { ...stored, referenceId: "", refundedAmount: money(refunded, "USD"), state: refunded > 0 ? "partially_refunded" : "captured" };
            },
            identifier: "polar",
            listRefunds,
        }) as unknown as PaymentAdapter;

    const refundCreated = (eventId: string): WebhookAction => {
        return { amount: money(300, "USD"), eventId, provider: "polar", refundId: "ref_1", sessionId: "ord_1", type: "payment.refunded" };
    };

    const settled = async (): Promise<ProviderRefund[]> => [{ amount: money(300, "USD"), refundId: "ref_1", status: "succeeded" }];

    it("counts a refund once when its delta webhook follows a reconcile that wrote its total", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(stored);
        await reconcile({ adapter: polarAdapter(300, settled), paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store });

        await expect(store.getPaymentSession("polar", "ord_1").then((row) => row?.bookedRefunds?.map((refund) => refund.id))).resolves.toStrictEqual(["ref_1"]);
        await expect(applyWebhookAction(store, refundCreated("evt_created"))).resolves.toStrictEqual({ applied: false, reason: "duplicate" });
        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(300, "USD"), state: "partially_refunded" });
    });

    it("counts a refund once when a reconcile of its total follows its delta webhook", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(stored);
        await applyWebhookAction(store, refundCreated("evt_created"));

        await expect(
            reconcile({ adapter: polarAdapter(300, settled), paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store }),
        ).resolves.toMatchObject({ updatedPayments: 0 });
        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(300, "USD"), state: "partially_refunded" });
    });

    it.each([
        [
            "the refund list cannot be read",
            async (): Promise<ProviderRefund[]> => {
                throw new Error("polar unavailable");
            },
        ],
        [
            "the refund list holds less than the total",
            async (): Promise<ProviderRefund[]> => [{ amount: money(300, "USD"), refundId: "ref_1", status: "pending" }],
        ],
    ])("keeps the stored refunded total when %s, so the following delta webhook books the refund once", async (_case, listRefunds) => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(stored);
        await reconcile({ adapter: polarAdapter(300, listRefunds), paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store });

        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(0, "USD"), state: "captured" });

        await applyWebhookAction(store, refundCreated("evt_created"));

        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(300, "USD"), state: "partially_refunded" });
    });

    it("books a refund that settled between the snapshot and the list with its money, not only its id", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const capturedAt100 = { ...stored, amount: money(100, "USD"), capturedAmount: money(100, "USD") };
        const listed = async (): Promise<ProviderRefund[]> => [
            { amount: money(30, "USD"), refundId: "ref_1", status: "succeeded" },
            { amount: money(20, "USD"), refundId: "ref_2", status: "succeeded" },
        ];
        const adapter = {
            getPaymentStatus: async () => {
                return { ...capturedAt100, referenceId: "", refundedAmount: money(30, "USD"), state: "partially_refunded" };
            },
            identifier: "polar",
            listRefunds: listed,
        } as unknown as PaymentAdapter;

        await store.upsertPaymentSession(capturedAt100);
        await reconcile({ adapter, paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store });

        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({
            bookedRefunds: [
                { amount: money(30, "USD"), id: "ref_1" },
                { amount: money(20, "USD"), id: "ref_2" },
            ],
            refundedAmount: money(50, "USD"),
        });
        await expect(
            applyWebhookAction(store, {
                amount: money(20, "USD"),
                eventId: "evt_ref_2",
                provider: "polar",
                refundId: "ref_2",
                sessionId: "ord_1",
                type: "payment.refunded",
            }),
        ).resolves.toStrictEqual({ applied: false, reason: "duplicate" });
        await expect(store.getPaymentSession("polar", "ord_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(50n);
    });

    it("names the refunds of a payment it writes for the first time, so the delta webhook that follows is a duplicate", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await reconcile({ adapter: polarAdapter(300, settled), paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store });

        await expect(store.getPaymentSession("polar", "ord_1").then((row) => row?.bookedRefunds?.map((refund) => refund.id))).resolves.toStrictEqual(["ref_1"]);
        await expect(applyWebhookAction(store, refundCreated("evt_created"))).resolves.toStrictEqual({ applied: false, reason: "duplicate" });
        await expect(store.getPaymentSession("polar", "ord_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(300n);
    });

    it("writes a first-seen payment with nothing refunded when its refund list does not account for the total", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await reconcile({ adapter: polarAdapter(300, async () => []), paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store });

        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(0, "USD"), state: "captured" });
    });

    it("names the refunds of a total an earlier reconcile wrote without them, leaving the total as it is", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        // A row as a reconcile wrote it before rows named their refunds: the total, no list, no marker.
        await store.upsertPaymentSession({ ...stored, refundedAmount: money(300, "USD"), state: "partially_refunded" });
        await reconcile({ adapter: polarAdapter(300, settled), paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store });

        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({
            bookedRefunds: [{ amount: money(300, "USD"), id: "ref_1" }],
            refundedAmount: money(300, "USD"),
        });
        await expect(applyWebhookAction(store, refundCreated("evt_created"))).resolves.toStrictEqual({ applied: false, reason: "duplicate" });
        await expect(store.getPaymentSession("polar", "ord_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(300n);
    });

    it("does not read the refund list of a row that already names every refund in its total", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const listRefunds = vi.fn<() => Promise<ProviderRefund[]>>(settled);

        await store.upsertPaymentSession({
            ...stored,
            bookedRefunds: [{ amount: money(300, "USD"), id: "ref_1" }],
            refundedAmount: money(300, "USD"),
            state: "partially_refunded",
        });
        await reconcile({ adapter: polarAdapter(300, listRefunds), paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store });

        expect(listRefunds).not.toHaveBeenCalled();
    });

    it("labels a total the listed refunds bring to the capture refunded", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const capturedAt100 = { ...stored, amount: money(100, "USD"), capturedAmount: money(100, "USD") };
        const adapter = {
            getPaymentStatus: async () => {
                return { ...capturedAt100, referenceId: "", refundedAmount: money(30, "USD"), state: "partially_refunded" };
            },
            identifier: "polar",
            listRefunds: async (): Promise<ProviderRefund[]> => [
                { amount: money(30, "USD"), refundId: "ref_1", status: "succeeded" },
                { amount: money(70, "USD"), refundId: "ref_2", status: "succeeded" },
            ],
        } as unknown as PaymentAdapter;

        await store.upsertPaymentSession(capturedAt100);
        await reconcile({ adapter, paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store });

        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(100, "USD"), state: "refunded" });
    });

    it("reports a refund list that cannot be read, and still writes the fallback row", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const observer = vi.fn<PaymentObserver>();
        const failure = new Error("polar unavailable");

        const result = await reconcile({
            adapter: polarAdapter(300, async () => {
                throw failure;
            }),
            observability: observer,
            paymentSessionIds: ["ord_1"],
            singleSubscriptionPerReference: false,
            store,
        });

        expect(observer).toHaveBeenCalledWith({ error: failure, id: "ord_1", kind: "payment", provider: "polar", type: "reconcile.error" });
        expect(result).toMatchObject({ failedPayments: 0, updatedPayments: 1 });
        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(0, "USD"), state: "captured" });
    });

    it("reports a refund list that does not account for the provider's refund total", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const observer = vi.fn<PaymentObserver>();

        await store.upsertPaymentSession(stored);
        await reconcile({
            adapter: polarAdapter(300, async () => []),
            observability: observer,
            paymentSessionIds: ["ord_1"],
            singleSubscriptionPerReference: false,
            store,
        });

        expect(observer).toHaveBeenCalledWith({
            error: expect.objectContaining({ code: "PROVIDER_ERROR" }),
            id: "ord_1",
            kind: "payment",
            provider: "polar",
            type: "reconcile.error",
        });
        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(0, "USD"), state: "captured" });
    });

    it("reads the refund list of a row whose only named entry is a lost dispute, so the refund beside it is counted once", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const row: PaymentSession = {
            ...stored,
            amount: money(100, "USD"),
            bookedRefunds: [{ amount: money(20, "USD"), id: "dp_1", reversal: "dispute" }],
            capturedAmount: money(100, "USD"),
            disputedAmount: money(20, "USD"),
            id: "pay_1",
            provider: "dodopayments",
            refundedAmount: money(20, "USD"),
            state: "partially_refunded",
        };
        const listRefunds = vi.fn<() => Promise<ProviderRefund[]>>(async () => [{ amount: money(10, "USD"), refundId: "re_1", status: "succeeded" }]);
        const adapter = {
            getPaymentStatus: async () => {
                return { ...row, bookedRefunds: undefined, disputedAmount: undefined, referenceId: "", refundedAmount: money(10, "USD") };
            },
            identifier: "dodopayments",
            listRefunds,
        } as unknown as PaymentAdapter;

        await store.upsertPaymentSession(row);
        await reconcile({ adapter, paymentSessionIds: ["pay_1"], singleSubscriptionPerReference: false, store });

        expect(listRefunds).toHaveBeenCalledTimes(1);
        await expect(store.getPaymentSession("dodopayments", "pay_1")).resolves.toMatchObject({
            bookedRefunds: [
                { amount: money(20, "USD"), id: "dp_1", reversal: "dispute" },
                { amount: money(10, "USD"), id: "re_1" },
            ],
            refundedAmount: money(30, "USD"),
        });
        await expect(
            applyWebhookAction(store, {
                amount: money(10, "USD"),
                eventId: "evt_re_1",
                provider: "dodopayments",
                refundId: "re_1",
                sessionId: "pay_1",
                type: "payment.refunded",
            }),
        ).resolves.toStrictEqual({ applied: false, reason: "duplicate" });
        await expect(store.getPaymentSession("dodopayments", "pay_1").then((written) => written?.refundedAmount.minorUnits)).resolves.toBe(30n);
    });

    it("books a refund against the capture the snapshot reports when the row was last written before the capture", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const observer = vi.fn<PaymentObserver>();
        const authorized: PaymentSession = { ...stored, amount: money(100, "USD"), capturedAmount: money(0, "USD"), state: "authorized" };
        const adapter = {
            getPaymentStatus: async () => {
                return { ...authorized, capturedAmount: money(100, "USD"), referenceId: "", refundedAmount: money(30, "USD"), state: "partially_refunded" };
            },
            identifier: "polar",
            listRefunds: async (): Promise<ProviderRefund[]> => [{ amount: money(30, "USD"), refundId: "ref_1", status: "succeeded" }],
        } as unknown as PaymentAdapter;

        await store.upsertPaymentSession(authorized);
        await reconcile({ adapter, observability: observer, paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store });

        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({
            bookedRefunds: [{ amount: money(30, "USD"), id: "ref_1" }],
            capturedAmount: money(100, "USD"),
            refundedAmount: money(30, "USD"),
            state: "partially_refunded",
        });
        expect(observer).not.toHaveBeenCalledWith(expect.objectContaining({ type: "reconcile.error" }));
    });

    it("leaves a row's booked refunds in place when it repairs the row", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const bookedRefunds = [{ amount: money(300, "USD"), id: "ref_1" }];

        // The captured amount drifted, so the row is written; the snapshot names no refund.
        await store.upsertPaymentSession({
            ...stored,
            bookedRefunds,
            capturedAmount: money(900, "USD"),
            refundedAmount: money(300, "USD"),
            state: "partially_refunded",
        });

        await expect(
            reconcile({ adapter: polarAdapter(300, settled), paymentSessionIds: ["ord_1"], singleSubscriptionPerReference: false, store }),
        ).resolves.toMatchObject({ updatedPayments: 1 });
        await expect(store.getPaymentSession("polar", "ord_1").then((row) => row?.bookedRefunds)).resolves.toStrictEqual(bookedRefunds);
    });
});
