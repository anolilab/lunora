import { describe, expect, it, vi } from "vitest";

import type { PaymentAdapter } from "../src/adapter";
import { recordCheckoutToken } from "../src/attribution";
import type { CreatePaymentOptions, WebhookOutcome } from "../src/create-payment";
import { createPayment, webhookResponse } from "../src/create-payment";
import { LunoraPaymentError } from "../src/errors";
import {
    derivedIdempotencyKey,
    heldClaimFor,
    PENDING_REFUND_CLAIM_TYPE,
    pendingRefundHeldKey,
    pendingRefundKey,
    UNBOOKED_REFUND_LEASE_MS,
} from "../src/idempotency";
import { money } from "../src/money";
import type { PaymentEvent, PaymentObserver } from "../src/observability";
import type { StripeClientLike } from "../src/providers/stripe";
import { createStripeAdapter } from "../src/providers/stripe";
import type { PaymentStore, RevisionGuard } from "../src/store";
import { MemoryPaymentStore } from "../src/store";
import applyWebhookAction from "../src/sync";
import type { CheckoutRequest, PaymentSession, ProviderId, ProviderRefund, Subscription, WebhookAction } from "../src/types";
import { MAX_WEBHOOK_BODY_BYTES } from "../src/webhook-body";

const subscription = (referenceId: string, state: Subscription["state"]): Subscription => {
    return {
        cancelAtPeriodEnd: false,
        createdAt: 0,
        id: "sub_1",
        priceId: "price_1",
        provider: "stripe",
        quantity: 1,
        referenceId,
        state,
        updatedAt: 0,
    };
};

const paymentSession = (referenceId: string): PaymentSession => {
    return {
        amount: money(1000, "USD"),
        capturedAmount: money(1000, "USD"),
        createdAt: 0,
        id: "pi_1",
        provider: "stripe",
        referenceId,
        refundedAmount: money(0, "USD"),
        state: "captured",
        updatedAt: 0,
    };
};

const fakeAdapter = (overrides: Partial<PaymentAdapter> = {}): PaymentAdapter => {
    return {
        cancelPayment: async () => {
            throw new Error("not used");
        },
        cancelSubscription: async (id) => {
            return { ...subscription("user_1", "canceled"), id };
        },
        capabilities: { checkoutExpiry: true, merchantOfRecord: false, portal: true, referenceSource: "metadata", usageMetering: true },
        capturePayment: async () => {
            throw new Error("not used");
        },
        createCheckout: async (input) => {
            return { id: "cs_1", provider: "stripe", url: `https://pay.test/${input.idempotencyKey ?? "none"}` };
        },
        createPortalSession: async () => {
            return { url: "https://portal.test" };
        },
        getOrCreateCustomer: async (ref) => {
            return { createdAt: 0, id: "cus_1", provider: "stripe", referenceId: ref.referenceId };
        },
        getPaymentStatus: async () => {
            throw new Error("not used");
        },
        getSubscriptionStatus: async () => subscription("user_1", "active"),
        identifier: "stripe",
        parseWebhook: async ({ payload }) => JSON.parse(payload) as WebhookAction,
        refundPayment: async () => {
            throw new Error("not used");
        },
        resumeSubscription: async (id) => {
            return { ...subscription("user_1", "active"), id };
        },
        updateSubscription: async (id) => {
            return { ...subscription("user_1", "active"), id };
        },
        ...overrides,
    };
};

describe("createPayment", () => {
    it("derives an outbound idempotency key for checkout", async () => {
        expect.assertions(1);

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, store: new MemoryPaymentStore() });

        const result = await payment.createCheckout({
            cancelUrl: "https://x/cancel",
            mode: "subscription",
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });

        // The derived key is a hash of the request-shaping fields: a fixed-length `checkout:<provider>:<sha256>`
        // that stays well under Stripe's 255-char idempotency-key limit no matter how long the URLs/metadata are.
        expect(result.url).toMatch(/^https:\/\/pay\.test\/checkout:stripe:[0-9a-f]{64}$/);
    });

    it("derives a fixed-length checkout key that avoids length overflow and delimiter collisions", async () => {
        expect.assertions(4);

        const keyFor = async (successUrl: string, cancelUrl: string): Promise<string> => {
            let forwarded = "";
            const adapter = fakeAdapter({
                createCheckout: async (input) => {
                    forwarded = input.idempotencyKey ?? "";

                    return { id: "cs_1", provider: "stripe", url: "https://pay.test/ok" };
                },
            });
            const payment = createPayment({ adapter, authorize: () => true, store: new MemoryPaymentStore() });

            await payment.createCheckout({ cancelUrl, mode: "payment", priceId: "price_1", referenceId: "user_1", successUrl });

            return forwarded;
        };

        // Two full URLs plus a long query string used to blow past Stripe's 255-char key limit; the hash keeps it fixed.
        const longUrl = `https://example.com/return?token=${"a".repeat(400)}`;
        const longKey = await keyFor(longUrl, longUrl);

        expect(longKey.length).toBeLessThanOrEqual(255);
        expect(longKey).toMatch(/^checkout:stripe:[0-9a-f]{64}$/);

        // Unescaped ':' joining would make these two distinct (successUrl, cancelUrl) pairs collide onto the
        // same key; hashing a JSON-encoded parts array keeps them distinct.
        const collideA = await keyFor("https://a/x:y", "z");
        const collideB = await keyFor("https://a/x", "y:z");

        expect(collideA).not.toBe(collideB);
        // Same inputs are still deterministic (a genuine retry dedupes).
        await expect(keyFor("https://a/x:y", "z")).resolves.toBe(collideA);
    });

    it("varies the checkout idempotency key with every request-shaping field", async () => {
        expect.assertions(12);

        const base = {
            cancelUrl: "https://x/cancel",
            mode: "subscription" as const,
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        };
        const keyFor = async (overrides: Partial<Parameters<ReturnType<typeof createPayment>["createCheckout"]>[0]> = {}): Promise<string> => {
            let forwarded = "";
            const adapter = fakeAdapter({
                capabilities: { ...fakeAdapter().capabilities, affiliateCode: true },
                createCheckout: async (input) => {
                    forwarded = input.idempotencyKey ?? "";

                    return { id: "cs_1", provider: "stripe", url: "https://pay.test/ok" };
                },
            });
            const payment = createPayment({ adapter, authorize: () => true, store: new MemoryPaymentStore() });

            await payment.createCheckout({ ...base, ...overrides });

            return forwarded;
        };

        const baseline = await keyFor();

        // referenceId is the tenant discriminator: two users buying the SAME single-plan checkout
        // (identical price, mode, URLs) must not share a key, or the provider's idempotency window
        // replays user A's session URL to user B.
        await expect(keyFor({ referenceId: "user_2" })).resolves.not.toBe(baseline);
        await expect(keyFor({ priceId: "price_2" })).resolves.not.toBe(baseline);
        await expect(keyFor({ mode: "payment" })).resolves.not.toBe(baseline);
        await expect(keyFor({ quantity: 2 })).resolves.not.toBe(baseline);
        await expect(keyFor({ successUrl: "https://x/ok2" })).resolves.not.toBe(baseline);
        await expect(keyFor({ cancelUrl: "https://x/cancel2" })).resolves.not.toBe(baseline);
        await expect(keyFor({ metadata: { plan: "pro" } })).resolves.not.toBe(baseline);
        await expect(keyFor({ expiresAt: 1_800_000_000_000 })).resolves.not.toBe(baseline);
        await expect(keyFor({ affiliateCode: "AFF1" })).resolves.not.toBe(baseline);
        await expect(keyFor({ affiliateCode: "AFF1" })).resolves.not.toBe(await keyFor({ affiliateCode: "AFF2" }));
        // The parts are hashed by position: a code that reads like another optional part's value is still a different request.
        await expect(keyFor({ affiliateCode: "1800000000000" })).resolves.not.toBe(await keyFor({ expiresAt: 1_800_000_000_000 }));

        // An identical repeat still dedupes onto the same key.
        await expect(keyFor()).resolves.toBe(baseline);
    });

    it("refuses a checkout expiry the provider cannot honour, before reaching it", async () => {
        expect.assertions(2);

        const createCheckout = vi.fn<PaymentAdapter["createCheckout"]>();
        const adapter = fakeAdapter({
            capabilities: { checkoutExpiry: false, merchantOfRecord: true, portal: true, referenceSource: "metadata", usageMetering: false },
            createCheckout,
        });
        const payment = createPayment({ adapter, authorize: () => true, store: new MemoryPaymentStore() });

        await expect(
            payment.createCheckout({
                expiresAt: 1_800_000_000_000,
                mode: "subscription",
                priceId: "price_1",
                referenceId: "user_1",
                successUrl: "https://x/ok",
            }),
        ).rejects.toMatchObject({ code: "PROVIDER_ERROR" });
        expect(createCheckout).not.toHaveBeenCalled();
    });

    it("refuses an affiliate code the provider cannot honour, before reaching it", async () => {
        expect.assertions(2);

        const createCheckout = vi.fn<PaymentAdapter["createCheckout"]>();
        const adapter = fakeAdapter({
            capabilities: {
                affiliateCode: false,
                checkoutExpiry: false,
                merchantOfRecord: true,
                portal: true,
                referenceSource: "metadata",
                usageMetering: false,
            },
            createCheckout,
        });
        const payment = createPayment({ adapter, authorize: () => true, store: new MemoryPaymentStore() });

        await expect(
            payment.createCheckout({
                affiliateCode: "AFF80NI3XK0L",
                mode: "subscription",
                priceId: "price_1",
                referenceId: "user_1",
                successUrl: "https://x/ok",
            }),
        ).rejects.toMatchObject({ code: "PROVIDER_ERROR" });
        expect(createCheckout).not.toHaveBeenCalled();
    });

    it("hands an affiliate code to a provider that honours it, through `attach` too", async () => {
        expect.assertions(1);

        const createCheckout = vi.fn<PaymentAdapter["createCheckout"]>(async () => {
            return { id: "cs_1", provider: "stripe", url: "https://pay.test/ok" };
        });
        const adapter = fakeAdapter({
            capabilities: {
                affiliateCode: true,
                checkoutExpiry: false,
                merchantOfRecord: true,
                portal: true,
                referenceSource: "metadata",
                usageMetering: false,
            },
            createCheckout,
        });
        const payment = createPayment({ adapter, authorize: () => true, store: new MemoryPaymentStore() });

        await payment.createCheckout({
            affiliateCode: "AFF80NI3XK0L",
            mode: "subscription",
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });
        await payment.attach({ affiliateCode: "AFF80NI3XK0L", priceId: "price_1", referenceId: "user_2", successUrl: "https://x/ok" });

        expect(createCheckout.mock.calls.map(([input]) => input.affiliateCode)).toStrictEqual(["AFF80NI3XK0L", "AFF80NI3XK0L"]);
    });

    it("denies when the authorizer returns a truthy non-boolean", async () => {
        expect.assertions(1);

        // An untyped authorizer that hands back the looked-up row (or an
        // `{ allowed: false }` verdict object) must not authorize a charge against
        // someone else's reference — only an exact `true` does.
        const payment = createPayment({
            adapter: fakeAdapter(),
            authorize: () => ({ allowed: false }) as unknown as boolean,
            store: new MemoryPaymentStore(),
        });

        await expect(
            payment.createCheckout({
                cancelUrl: "https://x/cancel",
                mode: "payment",
                priceId: "price_1",
                referenceId: "user_1",
                successUrl: "https://x/ok",
            }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("enforces authorization on the referenceId", async () => {
        expect.assertions(1);

        const payment = createPayment({
            adapter: fakeAdapter(),
            authorize: (referenceId) => referenceId === "user_1",
            store: new MemoryPaymentStore(),
        });

        await expect(
            payment.createCheckout({
                cancelUrl: "https://x/cancel",
                mode: "payment",
                priceId: "price_1",
                referenceId: "user_2",
                successUrl: "https://x/ok",
            }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("denies checkout for a foreign reference and never reaches the provider", async () => {
        expect.assertions(2);

        let providerCalls = 0;
        const adapter = fakeAdapter({
            createCheckout: async () => {
                providerCalls += 1;

                return { id: "cs_1", provider: "stripe", url: "https://pay.test/ok" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: new MemoryPaymentStore() });

        await expect(
            payment.createCheckout({
                cancelUrl: "https://x/cancel",
                mode: "payment",
                priceId: "price_1",
                referenceId: "user_2",
                successUrl: "https://x/ok",
            }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        expect(providerCalls).toBe(0);
    });

    it("denies capture and refund of a session owned by another reference, without reaching the provider", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession({ ...paymentSession("user_2"), capturedAmount: money(1000, "USD"), state: "captured" });

        let providerCalls = 0;
        const adapter = fakeAdapter({
            capturePayment: async () => {
                providerCalls += 1;

                return paymentSession("user_2");
            },
            refundPayment: async () => {
                providerCalls += 1;

                return { ...paymentSession("user_2"), refundId: "re_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        // A foreign session collapses to NOT_FOUND, the same as a missing one (no existence oracle).
        await expect(payment.capturePayment({ sessionId: "pi_1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(payment.refundPayment({ sessionId: "pi_1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
        expect(providerCalls).toBe(0);
        await expect(store.getPaymentSession("stripe", "pi_1")).resolves.toMatchObject({ referenceId: "user_2", refundedAmount: money(0, "USD") });
    });

    it("denies checkout when the authorizer throws", async () => {
        expect.assertions(2);

        let providerCalls = 0;
        const adapter = fakeAdapter({
            createCheckout: async () => {
                providerCalls += 1;

                return { id: "cs_1", provider: "stripe", url: "https://pay.test/ok" };
            },
        });
        const payment = createPayment({
            adapter,
            authorize: () => {
                throw new Error("session lookup failed");
            },
            store: new MemoryPaymentStore(),
        });

        await expect(
            payment.createCheckout({
                cancelUrl: "https://x/cancel",
                mode: "payment",
                priceId: "price_1",
                referenceId: "user_1",
                successUrl: "https://x/ok",
            }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        expect(providerCalls).toBe(0);
    });

    it("rejects an untyped caller that omits authorize at construction, so the factory cannot default open", () => {
        expect.assertions(2);

        // Untyped JavaScript reaches the factory without the required option. Construction fails with a
        // configuration error, so no facade exists to reach the provider.
        let caught: unknown;

        try {
            createPayment({ adapter: fakeAdapter(), store: new MemoryPaymentStore() } as unknown as CreatePaymentOptions);
        } catch (error) {
            caught = error;
        }

        expect(caught).toBeInstanceOf(LunoraPaymentError);
        expect(caught).toMatchObject({ code: "CONFIG_INVALID" });
    });

    it("ignores a caller-supplied customerId, forwarding the store's customer for the reference", async () => {
        expect.assertions(2);

        // Capture whatever `customerId` the facade actually hands the provider.
        let forwarded: string | undefined = "unset";
        const adapter = fakeAdapter({
            createCheckout: async (input) => {
                forwarded = input.customerId;

                return { id: "cs_1", provider: "stripe", url: "https://pay.test/ok" };
            },
        });
        const store = new MemoryPaymentStore();

        // The reference already has a legitimate stored customer.
        await store.upsertCustomer({ createdAt: 0, id: "cus_legit", provider: "stripe", referenceId: "user_1" });

        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        // An untyped caller's attacker-chosen victim customer — dropped in favor of the store-derived one.
        await payment.createCheckout({
            cancelUrl: "https://x/cancel",
            customerId: "cus_victim",
            mode: "payment",
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        } as CheckoutRequest);

        expect(forwarded).toBe("cus_legit");
        expect(forwarded).not.toBe("cus_victim");
    });

    it("ignores a caller-supplied customerId on an empty store, minting a fresh customer instead", async () => {
        expect.assertions(2);

        let forwarded: string | undefined = "unset";
        const adapter = fakeAdapter({
            createCheckout: async (input) => {
                forwarded = input.customerId;

                return { id: "cs_1", provider: "stripe", url: "https://pay.test/ok" };
            },
        });
        // No stored customer for the reference — the facade mints one via getOrCreateCustomer ("cus_1").
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: new MemoryPaymentStore() });

        await payment.createCheckout({
            cancelUrl: "https://x/cancel",
            customerId: "cus_victim",
            mode: "payment",
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        } as CheckoutRequest);

        expect(forwarded).toBe("cus_1");
        expect(forwarded).not.toBe("cus_victim");
    });

    it("starts an unbound checkout, storing no customer, when the adapter can't give the reference one", async () => {
        expect.assertions(2);

        let forwarded: string | undefined = "unset";
        const store = new MemoryPaymentStore();
        const adapter = fakeAdapter({
            createCheckout: async (input) => {
                forwarded = input.customerId;

                return { id: "cs_1", provider: "stripe", url: "https://pay.test/ok" };
            },
            getOrCreateCustomer: async () => undefined,
        });
        const payment = createPayment({ adapter, authorize: () => true, store });

        await payment.createCheckout({ email: "a@x.test", mode: "subscription", priceId: "price_1", referenceId: "org_1", successUrl: "https://x/ok" });

        expect(forwarded).toBeUndefined();
        await expect(store.getCustomerByReference("stripe", "org_1")).resolves.toBeUndefined();
    });

    it("rejects cancelling another caller's subscription as NOT_FOUND (no existence oracle)", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_2", "active"));

        const payment = createPayment({ adapter: fakeAdapter(), authorize: (referenceId) => referenceId === "user_1", store });

        // A non-owner gets the same NOT_FOUND as a truly missing id, so the endpoint can't be used to
        // confirm another tenant's subscription id exists.
        await expect(payment.cancelSubscription("sub_1")).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(payment.cancelSubscription("sub_absent")).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("cancels an owned subscription and syncs the store", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        const payment = createPayment({ adapter: fakeAdapter(), authorize: (referenceId) => referenceId === "user_1", store });
        const updated = await payment.cancelSubscription("sub_1");

        expect(updated.state).toBe("canceled");

        const stored = await store.getSubscription("stripe", "sub_1");

        expect(stored?.state).toBe("canceled");
    });

    it("keeps a past-due row past-due when the cancel response reports it active", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const observer = vi.fn<PaymentObserver>();

        await store.upsertSubscription({ ...subscription("user_1", "active"), id: "sub_2" });
        await store.upsertSubscription(subscription("user_1", "past_due"));

        // The provider reports the scheduled cancellation as still active.
        const adapter = fakeAdapter({
            cancelSubscription: async (id) => {
                return { ...subscription("user_1", "active"), id };
            },
        });
        const payment = createPayment({
            adapter,
            authorize: (referenceId) => referenceId === "user_1",
            observability: observer,
            singleSubscriptionPerReference: true,
            store,
        });

        const returned = await payment.cancelSubscription("sub_1");

        expect(returned.state).toBe("past_due");
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "past_due" });
        expect(observer).toHaveBeenCalledWith({ provider: "stripe", subscriptionId: "sub_1", type: "subscription.duplicate" });
    });

    it("still takes the provider's state for a cancel response when the policy is off", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "past_due"));

        const adapter = fakeAdapter({
            cancelSubscription: async (id) => {
                return { ...subscription("user_1", "active"), id };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await expect(payment.cancelSubscription("sub_1")).resolves.toMatchObject({ state: "active" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "active" });
    });

    it("takes a provider's recovery on a cancel response when no other live subscription holds the reference", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "past_due"));

        // Stripe has recovered the subscription, and its webhook has not arrived yet.
        const adapter = fakeAdapter({
            cancelSubscription: async (id) => {
                return { ...subscription("user_1", "active"), id };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", singleSubscriptionPerReference: true, store });

        await expect(payment.cancelSubscription("sub_1")).resolves.toMatchObject({ state: "active" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "active" });
    });

    it("keeps a webhook that lands during the cancel call instead of overwriting it with the response", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "past_due"));

        // While the provider call is in flight, a webhook activates the row.
        const adapter = fakeAdapter({
            cancelSubscription: async (id) => {
                await store.upsertSubscription({ ...subscription("user_1", "active"), id });

                return { ...subscription("user_1", "past_due"), id };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await expect(payment.cancelSubscription("sub_1")).resolves.toMatchObject({ state: "active" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "active" });
    });

    it("never adopts an owner the cancel response names into a blank row", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const observer = vi.fn<PaymentObserver>();

        await store.upsertSubscription({ ...subscription("user_1", "active"), id: "sub_live" });
        await store.upsertSubscription({ ...subscription("", "active"), id: "sub_blank" });

        // The app's authorizer admits a blank owner, and the provider names one in its response.
        const adapter = fakeAdapter({
            cancelSubscription: async (id) => {
                return { ...subscription("user_1", "active"), id };
            },
        });
        const payment = createPayment({
            adapter,
            authorize: () => true,
            observability: observer,
            singleSubscriptionPerReference: true,
            store,
        });

        await payment.cancelSubscription("sub_blank");

        // The response's metadata may be one a buyer wrote on a hosted link, so the row stays ownerless and grants nothing.
        await expect(store.getSubscription("stripe", "sub_blank")).resolves.toMatchObject({ referenceId: "" });
        await expect(store.listSubscriptionsByReference("user_1")).resolves.toHaveLength(1);
        expect(observer).not.toHaveBeenCalledWith({ provider: "stripe", subscriptionId: "sub_blank", type: "subscription.duplicate" });
    });

    it("lets the customer cancel a subscription the policy refused, because the refusal is recorded", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), id: "sub_live" });

        const checkoutToken = await recordCheckoutToken(store, "stripe", "checkout:sub_2", "user_1");

        await applyWebhookAction(
            store,
            {
                checkoutToken,
                eventId: "e1",
                priceId: "prod_team",
                provider: "stripe",
                referenceId: "user_1",
                subscriptionId: "sub_2",
                type: "subscription.active",
            },
            undefined,
            true,
        );

        const adapter = fakeAdapter({
            cancelSubscription: async (id) => {
                return { ...subscription("user_1", "canceled"), id };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", singleSubscriptionPerReference: true, store });

        await expect(payment.cancelSubscription("sub_2")).resolves.toMatchObject({ id: "sub_2", state: "canceled" });
        await expect(store.getSubscription("stripe", "sub_2")).resolves.toMatchObject({ state: "canceled" });
    });

    it("records a cancel even when a non-newer webhook moves the row during the provider call", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // A renewal webhook lands during the call. It is not newer than the cancel, but it moves the row.
        const adapter = fakeAdapter({
            cancelSubscription: async (id) => {
                await store.upsertSubscription({ ...subscription("user_1", "active"), id, priceId: "price_renewed" });

                return { ...subscription("user_1", "canceled"), id };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await expect(payment.cancelSubscription("sub_1")).resolves.toMatchObject({ state: "canceled" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ priceId: "price_renewed", state: "canceled" });
    });

    it("keeps a cancel when the row moves again while the cancel is being recorded", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // The first three guarded writes lose a race with other writers, then the row settles.
        let losses = 3;
        const racing = Object.assign(Object.create(store) as object, {
            upsertSubscription: (record: Subscription, guard?: RevisionGuard) => {
                if (guard !== undefined && losses > 0) {
                    losses -= 1;

                    return Promise.resolve(false);
                }

                return store.upsertSubscription(record, guard);
            },
        }) as PaymentStore;

        const adapter = fakeAdapter({
            cancelSubscription: async (id) => {
                return { ...subscription("user_1", "canceled"), id };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: racing });

        await expect(payment.cancelSubscription("sub_1")).resolves.toMatchObject({ state: "canceled" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "canceled" });
    });

    it("raises a conflict rather than dropping a cancel when the row moves through every guarded attempt", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // Every guarded write loses a race, so the cancel cannot be recorded.
        const racing = Object.assign(Object.create(store) as object, {
            upsertSubscription: (record: Subscription, guard?: RevisionGuard) => {
                if (guard !== undefined) {
                    return Promise.resolve(false);
                }

                return store.upsertSubscription(record, guard);
            },
        }) as PaymentStore;

        const adapter = fakeAdapter({
            cancelSubscription: async (id) => {
                return { ...subscription("user_1", "canceled"), id };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: racing });

        await expect(payment.cancelSubscription("sub_1")).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "active" });
    });

    it("keeps the stored subscription's referenceId when the cancel response doesn't echo it", async () => {
        expect.assertions(3);

        // Regression: the adapter's cancel response was written to the store wholesale. It maps a
        // MUTATION payload, which need not echo the checkout metadata `referenceId` is pinned in —
        // Creem and Dodo then fall back to the provider's own CUSTOMER id, Stripe and Polar to `""`.
        // Either orphans the row from `by_reference`, `check`/`hasActivePrice` and the default
        // authorizer, permanently: `sync.ts` never rewrites the field on a later update.
        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), provider: "creem" });

        const adapter = fakeAdapter({
            cancelSubscription: async (id) => {
                return { ...subscription("cust_abc", "canceled"), id, provider: "creem" as const };
            },
            identifier: "creem",
        });
        const payment = createPayment({ adapter, authorize: () => true, store });

        const updated = await payment.cancelSubscription("sub_1");

        // The lifecycle state IS the adapter's to report; the owner is not.
        expect(updated.state).toBe("canceled");
        expect(updated.referenceId).toBe("user_1");

        // The row is still reachable by reference — the index `check`/`hasActivePrice` and the default
        // authorizer read.
        await expect(store.listSubscriptionsByReference("user_1")).resolves.toHaveLength(1);
    });

    it("keeps the stored row's identity and amounts when an adapter returns a placeholder session", async () => {
        expect.assertions(5);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(paymentSession("user_1"));

        // Polar's `refundPayment` shape: every money field pinned to the REFUND amount and no
        // reference at all. Persisting it verbatim would rewrite a 1000-captured row to 300 and
        // orphan it from `by_reference`, making every later facade call fail the authorizer.
        const adapter = fakeAdapter({
            refundPayment: async (input) => {
                const refunded = input.amount ?? money(1000, "USD");

                return {
                    amount: refunded,
                    capturedAmount: refunded,
                    createdAt: Date.now(),
                    id: input.sessionId,
                    provider: "stripe",
                    referenceId: "",
                    refundedAmount: refunded,
                    refundId: "re_1",
                    state: "refunded",
                    updatedAt: Date.now(),
                };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.refundPayment({ amount: money(300, "USD"), sessionId: "pi_1" });

        const stored = await store.getPaymentSession("stripe", "pi_1");

        expect(stored?.referenceId).toBe("user_1");
        expect(stored?.amount.minorUnits).toBe(1000n);
        expect(stored?.capturedAmount.minorUnits).toBe(1000n);
        // A partial refund is `partially_refunded` even though the adapter reported "refunded".
        expect(stored?.state).toBe("partially_refunded");
        // The refunded TOTAL is recorded from what this call issued, not left to the webhook: it is
        // what stops a retry from issuing the refund a second time.
        expect(stored?.refundedAmount.minorUnits).toBe(300n);
    });

    it("keeps a lost dispute that commits between the refund's re-read of the row and its write", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(paymentSession("user_1"));

        // The dispute webhook lands on the first session write the facade makes, which is the refund's own.
        let dispute: (() => Promise<unknown>) | undefined = async () =>
            applyWebhookAction(store, {
                amount: money(200, "USD"),
                eventId: "evt_dispute",
                provider: "stripe",
                refundId: "dp_1",
                reversal: "dispute",
                sessionId: "pi_1",
                type: "payment.refunded",
            });
        const racing = Object.assign(Object.create(store) as object, {
            upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard) => {
                const land = dispute;

                dispute = undefined;
                await land?.();

                return store.upsertPaymentSession(session, guard);
            },
        }) as PaymentStore;
        const adapter = fakeAdapter({
            refundPayment: async () => {
                return { ...paymentSession("user_1"), refundedAmount: money(300, "USD"), refundId: "re_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: racing });

        await payment.refundPayment({ amount: money(300, "USD"), sessionId: "pi_1" });

        const stored = await store.getPaymentSession("stripe", "pi_1");

        expect(stored?.refundedAmount.minorUnits).toBe(500n);
        expect(stored?.disputedAmount?.minorUnits).toBe(200n);
        expect(stored?.state).toBe("partially_refunded");
    });

    it("keeps an unkeyed refund held when its ledger write loses every attempt, so a retry issues nothing", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const polarSession = { ...paymentSession("user_1"), id: "ord_1", provider: "polar" as const };

        await store.upsertPaymentSession(polarSession);

        const losing = Object.assign(Object.create(store) as object, {
            upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard) => (guard === undefined ? store.upsertPaymentSession(session) : false),
        }) as PaymentStore;
        const refundPayment = vi.fn<PaymentAdapter["refundPayment"]>(async () => {
            return { ...polarSession, refundedAmount: money(300, "USD"), refundId: "ref_1" };
        });
        const payment = createPayment({
            adapter: fakeAdapter({ identifier: "polar", refundPayment }),
            authorize: (referenceId) => referenceId === "user_1",
            store: losing,
        });

        await expect(payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        await expect(payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

        expect(refundPayment).toHaveBeenCalledTimes(1);

        // The confirming webhook still books the money, since the refund's own marker was given back.
        await applyWebhookAction(store, {
            amount: money(300, "USD"),
            eventId: "evt_ok",
            provider: "polar",
            refundId: "ref_1",
            sessionId: "ord_1",
            type: "payment.refunded",
        });

        await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(300, "USD") });
    });

    it("keeps the refund rung a webhook booked just before a guarded capture write", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession({ ...paymentSession("user_1"), capturedAmount: money(0, "USD"), state: "authorized" });

        let land: (() => Promise<unknown>) | undefined = async () => {
            await applyWebhookAction(store, {
                amount: money(1000, "USD"),
                eventId: "evt_capture",
                provider: "stripe",
                sessionId: "pi_1",
                type: "payment.captured",
            });
            await applyWebhookAction(store, {
                amount: money(300, "USD"),
                eventId: "evt_refund",
                provider: "stripe",
                refundId: "re_1",
                sessionId: "pi_1",
                type: "payment.refunded",
            });
        };
        const racing = Object.assign(Object.create(store) as object, {
            upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard) => {
                const hook = land;

                land = undefined;
                await hook?.();

                return store.upsertPaymentSession(session, guard);
            },
        }) as PaymentStore;
        const adapter = fakeAdapter({
            capturePayment: async () => {
                return { ...paymentSession("user_1"), state: "captured" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: racing });

        await payment.capturePayment({ sessionId: "pi_1" });

        await expect(store.getPaymentSession("stripe", "pi_1")).resolves.toMatchObject({
            capturedAmount: money(1000, "USD"),
            refundedAmount: money(300, "USD"),
            state: "partially_refunded",
        });
    });

    describe("a refund the provider issued that the ledger did not record", () => {
        const confirming = (refundId: string, minorUnits: number): WebhookAction => {
            return { amount: money(minorUnits, "USD"), eventId: `evt_${refundId}`, provider: "polar", refundId, sessionId: "ord_1", type: "payment.refunded" };
        };

        /** A Polar facade whose provider lists the refunds it issued; `refundId` names the one the next call gets. */
        const issuingSetup = async (store: MemoryPaymentStore, facadeStore: PaymentStore = store) => {
            const session = { ...paymentSession("user_1"), id: "ord_1", provider: "polar" as const };

            await store.upsertPaymentSession(session);

            const providerRefunds: ProviderRefund[] = [];
            const next = { refundId: "ref_1" };
            const refundPayment = vi.fn<PaymentAdapter["refundPayment"]>(async (input) => {
                const amount = input.amount ?? session.capturedAmount;

                if (!providerRefunds.some((refund) => refund.refundId === next.refundId)) {
                    providerRefunds.push({ amount, refundId: next.refundId, status: "succeeded" });
                }

                return { ...session, refundedAmount: amount, refundId: next.refundId };
            });
            const adapter = fakeAdapter({ identifier: "polar", listRefunds: async () => [...providerRefunds], refundPayment });
            const facade = (over: PaymentStore) => createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: over });

            return { facade, next, payment: facade(facadeStore), providerRefunds, refundPayment };
        };

        it("keeps the session blocked when cleanup fails after a lost ledger write, so a retry issues nothing", async () => {
            expect.assertions(3);

            const store = new MemoryPaymentStore();
            let failing = true;
            const flaky = Object.assign(Object.create(store) as object, {
                releaseEvent: async (provider: ProviderId, eventId: string, ifType?: string) => {
                    if (failing && eventId.startsWith("local-refund:")) {
                        throw new Error("release failed");
                    }

                    return store.releaseEvent(provider, eventId, ifType);
                },
                upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard) =>
                    failing && guard !== undefined ? false : store.upsertPaymentSession(session, guard),
            }) as PaymentStore;
            const { payment, refundPayment } = await issuingSetup(store, flaky);

            await expect(payment.refundPayment({ sessionId: "ord_1" })).rejects.toBeInstanceOf(Error);

            failing = false;

            // The retry books the issued refund from the provider's list, leaving nothing to refund.
            await expect(payment.refundPayment({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(1000, "USD"), state: "refunded" });
            expect(refundPayment).toHaveBeenCalledTimes(1);
        });

        it("counts the refund once when its webhook and the redelivery land during the call's ledger write", async () => {
            expect.assertions(4);

            const store = new MemoryPaymentStore();
            let losing = true;
            const answers: unknown[] = [];
            const racing = Object.assign(Object.create(store) as object, {
                upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard) => {
                    if (!losing || guard === undefined) {
                        return store.upsertPaymentSession(session, guard);
                    }

                    if (answers.length === 0) {
                        answers.push(await applyWebhookAction(store, confirming("ref_1", 1000)), await applyWebhookAction(store, confirming("ref_1", 1000)));
                    }

                    return false;
                },
            }) as PaymentStore;
            const { payment, refundPayment } = await issuingSetup(store, racing);

            // The webhook names the refund on the row, so the call's re-read finds it there and writes nothing.
            await expect(payment.refundPayment({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(1000, "USD"), state: "refunded" });
            expect(answers).toStrictEqual([
                { applied: true, reason: "ok" },
                { applied: false, reason: "duplicate" },
            ]);

            losing = false;

            await expect(payment.refundPayment({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(1000, "USD"), state: "refunded" });
            expect(refundPayment).toHaveBeenCalledTimes(1);
        });

        const milestone = () => {
            let settle: () => void = () => {};
            const promise = new Promise<void>((resolve) => {
                settle = resolve;
            });

            return { promise, resolve: settle };
        };

        /** A store whose first guarded session write signals `atWrite`, waits for `resume`, then `loses` or applies. */
        const gatedStore = (store: MemoryPaymentStore, loses: "first" | "all") => {
            const atWrite = milestone();
            const resume = milestone();
            let first = true;
            const gated = Object.assign(Object.create(store) as object, {
                upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard): Promise<boolean> => {
                    if (guard === undefined) {
                        return store.upsertPaymentSession(session);
                    }

                    if (first) {
                        first = false;
                        atWrite.resolve();
                        await resume.promise;

                        return false;
                    }

                    return loses === "all" ? false : store.upsertPaymentSession(session, guard);
                },
            }) as PaymentStore;

            return { atWrite: atWrite.promise, gated, resume: resume.resolve };
        };

        it("keeps a stopped call's session held until its lease runs out, and counts its webhook's refund once", async () => {
            expect.assertions(3);

            vi.useFakeTimers({ toFake: ["Date"] });

            try {
                const store = new MemoryPaymentStore();
                const { atWrite, gated } = gatedStore(store, "all");
                const { facade, next, refundPayment } = await issuingSetup(store, gated);

                // Never settles: the call is abandoned where its isolate stopped.
                facade(gated)
                    .refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" })
                    .catch(() => undefined);
                await atWrite;
                await applyWebhookAction(store, confirming("ref_1", 300));
                next.refundId = "ref_2";

                // Until the lease runs out, the stopped call cannot be told from one still writing.
                await expect(facade(store).refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({
                    code: "INVALID_TRANSITION",
                });

                vi.setSystemTime(Date.now() + UNBOOKED_REFUND_LEASE_MS);

                // The takeover books the provider's list, which the webhook already named on the row, then issues its own.
                await expect(facade(store).refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" })).resolves.toMatchObject({
                    refundedAmount: money(500, "USD"),
                    state: "partially_refunded",
                });
                expect(refundPayment).toHaveBeenCalledTimes(2);
            } finally {
                vi.useRealTimers();
            }
        });

        it("counts a call's refund once when its webhook lands during the call's ledger write, beside a dashboard refund", async () => {
            expect.assertions(4);

            const store = new MemoryPaymentStore();
            const { atWrite, gated, resume } = gatedStore(store, "all");
            const { facade, providerRefunds } = await issuingSetup(store, gated);
            const first = facade(gated).refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

            await atWrite;
            // A refund made in the dashboard settles meanwhile, which also settles the first call's pending marker.
            providerRefunds.push({ amount: money(100, "USD"), refundId: "ref_x", status: "succeeded" });
            await applyWebhookAction(store, confirming("ref_x", 100));
            await applyWebhookAction(store, confirming("ref_1", 300));
            resume();

            await expect(first).resolves.toMatchObject({ refundedAmount: money(400, "USD") });
            // The refund is on the row, so nothing of this call is left off the ledger.
            await expect(store.getEventClaim("polar", "unbooked-refund:ord_1")).resolves.toBeUndefined();

            await facade(store).settlePendingRefund({ sessionId: "ord_1" });

            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(400, "USD") });
            await expect(applyWebhookAction(store, { ...confirming("ref_1", 300), eventId: "evt_ref_1_again" })).resolves.toMatchObject({
                reason: "duplicate",
            });
        });

        it("lets a call whose record was taken over past its lease stop writing, so its refund is not added twice", async () => {
            expect.assertions(1);

            vi.useFakeTimers({ toFake: ["Date"] });

            try {
                const store = new MemoryPaymentStore();
                const { atWrite, gated, resume } = gatedStore(store, "first");
                const { facade, next, providerRefunds } = await issuingSetup(store, gated);
                const first = facade(gated).refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

                await atWrite;
                providerRefunds.push({ amount: money(100, "USD"), refundId: "ref_x", status: "succeeded" });
                await applyWebhookAction(store, confirming("ref_x", 100));
                vi.setSystemTime(Date.now() + UNBOOKED_REFUND_LEASE_MS);
                next.refundId = "ref_2";
                // The second call books the first call's refund from the provider's list, then issues and books its own.
                await facade(store).refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" });
                resume();
                await first;

                await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(600, "USD") });
            } finally {
                vi.useRealTimers();
            }
        });

        it("releases the pending claim and keeps the earlier refund recorded when the provider's list fails during a takeover", async () => {
            expect.assertions(4);

            const store = new MemoryPaymentStore();
            let losing = true;
            const racing = Object.assign(Object.create(store) as object, {
                upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard) =>
                    losing && guard !== undefined ? false : store.upsertPaymentSession(session, guard),
            }) as PaymentStore;
            const { facade, providerRefunds, refundPayment } = await issuingSetup(store, racing);

            await expect(facade(racing).refundPayment({ sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

            losing = false;

            const listed = [...providerRefunds];
            const failingList = createPayment({
                adapter: fakeAdapter({
                    identifier: "polar",
                    listRefunds: async () => {
                        throw new Error("polar unavailable");
                    },
                    refundPayment,
                }),
                authorize: () => true,
                store,
            });

            await expect(failingList.refundPayment({ sessionId: "ord_1" })).rejects.toThrow("polar unavailable");

            providerRefunds.splice(0, providerRefunds.length, ...listed);

            await expect(facade(store).refundPayment({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(1000, "USD"), state: "refunded" });
            expect(refundPayment).toHaveBeenCalledTimes(1);
        });

        it("does not let a second call take over while the first call's refund is in flight after a webhook released its marker", async () => {
            expect.assertions(3);

            const store = new MemoryPaymentStore();
            const { atWrite, gated, resume } = gatedStore(store, "first");
            const { facade, next, providerRefunds } = await issuingSetup(store, gated);
            const first = facade(gated).refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

            await atWrite;
            // The provider has not listed the first refund yet; a dashboard refund's webhook releases the first call's marker.
            providerRefunds.splice(0, providerRefunds.length, { amount: money(100, "USD"), refundId: "ref_x", status: "succeeded" });
            await applyWebhookAction(store, confirming("ref_x", 100));
            next.refundId = "ref_2";

            await expect(facade(store).refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

            resume();
            await first;

            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(400, "USD") });
            await expect(facade(store).refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" })).resolves.toMatchObject({
                refundedAmount: money(600, "USD"),
            });
        });

        it("keeps the record for a refund only an old local-refund claim names, so the provider's list books it once", async () => {
            expect.assertions(5);

            const store = new MemoryPaymentStore();
            const { facade } = await issuingSetup(store);
            const claimed: string[] = [];
            const markEventProcessed = store.markEventProcessed.bind(store);

            store.markEventProcessed = async (provider, eventId, type) => {
                claimed.push(eventId);

                return markEventProcessed(provider, eventId, type);
            };

            // Left by a webhook before rows named their refunds, which claimed the key before a row write that never landed.
            await store.markEventProcessed("polar", "local-refund:ord_1:id:ref_1", "marker.local_refund");

            await facade(store).refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

            // The claim proves no booking, so the call's unbooked-refund record stands and says the call has ended.
            await expect(store.getEventClaim("polar", "unbooked-refund:ord_1")).resolves.toBeDefined();
            expect(claimed.some((eventId) => eventId.startsWith("unbooked-refund-done:ord_1:"))).toBe(true);

            await facade(store).settlePendingRefund({ sessionId: "ord_1" });
            await facade(store).settlePendingRefund({ sessionId: "ord_1" });

            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({
                bookedRefunds: [{ amount: money(300, "USD"), id: "ref_1" }],
                refundedAmount: money(300, "USD"),
            });
            await expect(store.getEventClaim("polar", "unbooked-refund:ord_1")).resolves.toBeUndefined();
            await expect(
                applyWebhookAction(store, {
                    amount: money(300, "USD"),
                    eventId: "evt_ref_1",
                    provider: "polar",
                    refundId: "ref_1",
                    sessionId: "ord_1",
                    type: "payment.refunded",
                }),
            ).resolves.toStrictEqual({ applied: false, reason: "duplicate" });
        });

        it("counts the refund once when the confirming webhook is still writing it as the call books it", async () => {
            expect.assertions(2);

            const store = new MemoryPaymentStore();
            const { facade, providerRefunds, refundPayment } = await issuingSetup(store);
            const webhook = gatedStore(store, "first");
            let webhookDone: Promise<unknown> = Promise.resolve();

            // The provider settles the refund and its webhook reads the row before the call's answer arrives; the
            // webhook's row write is still to come.
            refundPayment.mockImplementationOnce(async () => {
                providerRefunds.push({ amount: money(600, "USD"), refundId: "ref_1", status: "succeeded" });
                webhookDone = applyWebhookAction(webhook.gated, confirming("ref_1", 600));
                await webhook.atWrite;

                return { ...paymentSession("user_1"), id: "ord_1", provider: "polar", refundedAmount: money(600, "USD"), refundId: "ref_1" };
            });

            await facade(store).refundPayment({ amount: money(600, "USD"), sessionId: "ord_1" });

            // The call named its refund on the row, so a second refund is measured against it.
            await expect(facade(store).refundPayment({ amount: money(600, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

            webhook.resume();
            await webhookDone;

            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(600, "USD") });
        });

        it.each(["settlePendingRefund", "refundPayment"] as const)(
            "books a stopped call's settled refund through %s once its lease has run out, with no webhook",
            async (entry) => {
                expect.assertions(2);

                vi.useFakeTimers({ toFake: ["Date"] });

                try {
                    const store = new MemoryPaymentStore();
                    const { atWrite, gated } = gatedStore(store, "all");
                    const { facade, refundPayment } = await issuingSetup(store, gated);

                    // Never settles: the call is abandoned where its isolate stopped, its pending claim still standing.
                    facade(gated)
                        .refundPayment({ sessionId: "ord_1" })
                        .catch(() => undefined);
                    await atWrite;
                    vi.setSystemTime(Date.now() + UNBOOKED_REFUND_LEASE_MS);

                    await (entry === "settlePendingRefund"
                        ? facade(store).settlePendingRefund({ sessionId: "ord_1" })
                        : facade(store).refundPayment({ sessionId: "ord_1" }));

                    await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(1000, "USD"), state: "refunded" });
                    expect(refundPayment).toHaveBeenCalledTimes(1);
                } finally {
                    vi.useRealTimers();
                }
            },
        );

        it("does not let settlePendingRefund take over a call that claimed the session just after settle read its marker", async () => {
            expect.assertions(1);

            const store = new MemoryPaymentStore();
            const { atWrite, gated, resume } = gatedStore(store, "first");
            const { facade, providerRefunds } = await issuingSetup(store, gated);
            let first: Promise<PaymentSession> | undefined;
            let readOnce = true;
            // settle reads the pending marker as absent; the refund call then claims the session before settle goes on.
            const settling = Object.assign(Object.create(store) as object, {
                getEventClaim: async (provider: ProviderId, eventId: string) => {
                    const claim = await store.getEventClaim(provider, eventId);

                    if (readOnce && eventId === pendingRefundKey("ord_1")) {
                        readOnce = false;
                        first = facade(gated).refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });
                        await atWrite;
                        // The provider has not listed the refund yet.
                        providerRefunds.length = 0;
                    }

                    return claim;
                },
            }) as PaymentStore;

            await facade(settling).settlePendingRefund({ sessionId: "ord_1" });
            resume();
            await first;

            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(300, "USD") });
        });
    });

    it("records the refund it issued, so a second refund never reaches the provider", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(paymentSession("user_1"));

        let calls = 0;
        const adapter = fakeAdapter({
            refundPayment: async () => {
                calls += 1;

                return { ...paymentSession("user_1"), refundedAmount: money(1000, "USD"), refundId: "re_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        const refunded = await payment.refundPayment({ sessionId: "pi_1" });

        expect(refunded.refundedAmount.minorUnits).toBe(1000n);
        expect(refunded.state).toBe("refunded");

        // No webhook has arrived yet. The local ledger alone must hold the over-refund guard — the
        // refund call carries no idempotency key the provider honors (see `idempotency.ts`).
        await expect(payment.refundPayment({ amount: money(500, "USD"), sessionId: "pi_1" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

        expect(calls).toBe(1);
    });

    it("folds the provider's confirming refund webhook in without double-counting (absolute)", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(paymentSession("user_1"));

        const adapter = fakeAdapter({
            refundPayment: async () => {
                return { ...paymentSession("user_1"), refundedAmount: money(1000, "USD"), refundId: "re_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.refundPayment({ sessionId: "pi_1" });

        // Stripe's `charge.refunded` restates the cumulative refunded-to-date on a row the facade
        // already moved to "refunded" — it must apply (idempotently), not bounce off the FSM.
        const applied = await applyWebhookAction(store, {
            amount: money(1000, "USD"),
            amountKind: "absolute",
            eventId: "evt_1",
            provider: "stripe",
            sessionId: "pi_1",
            type: "payment.refunded",
        });

        expect(applied).toEqual({ applied: true, reason: "ok" });

        const stored = await store.getPaymentSession("stripe", "pi_1");

        expect(stored?.refundedAmount.minorUnits).toBe(1000n);
        expect(stored?.state).toBe("refunded");
    });

    it("folds the provider's confirming refund webhook in without double-counting (delta)", async () => {
        expect.assertions(6);

        const store = new MemoryPaymentStore();
        const polarSession = { ...paymentSession("user_1"), id: "ord_1", provider: "polar" as const };

        await store.upsertPaymentSession(polarSession);

        let issued = 0;
        const adapter = fakeAdapter({
            identifier: "polar",
            refundPayment: async (input) => {
                issued += 1;

                return { ...polarSession, refundedAmount: input.amount ?? money(1000, "USD"), refundId: `ref_${String(issued)}` };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });
        const refundEvent = (eventId: string, minorUnits: number, refundId: string): WebhookAction => {
            return { amount: money(minorUnits, "USD"), eventId, provider: "polar", refundId, sessionId: "ord_1", type: "payment.refunded" };
        };

        await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

        // Polar reports ONE refund per event, so its `refund.created` is a delta. It is the same 300
        // the facade just recorded: the running total must stay 300, not become 600.
        await applyWebhookAction(store, refundEvent("evt_a", 300, "ref_1"));

        const afterPartial = await store.getPaymentSession("polar", "ord_1");

        expect(afterPartial?.refundedAmount.minorUnits).toBe(300n);
        expect(afterPartial?.state).toBe("partially_refunded");

        await payment.refundPayment({ sessionId: "ord_1" });
        await applyWebhookAction(store, refundEvent("evt_b", 700, "ref_2"));

        const afterFull = await store.getPaymentSession("polar", "ord_1");

        expect(afterFull?.refundedAmount.minorUnits).toBe(1000n);
        expect(afterFull?.state).toBe("refunded");

        // A refund issued from the provider's dashboard is NOT the facade's — its delta still counts,
        // and here it would push the total past the capture, so it is rejected rather than absorbed.
        await expect(applyWebhookAction(store, refundEvent("evt_c", 100, "ref_dashboard"))).resolves.toEqual({
            applied: false,
            reason: "invalid_refund_amount",
        });

        const afterDashboard = await store.getPaymentSession("polar", "ord_1");

        expect(afterDashboard?.refundedAmount.minorUnits).toBe(1000n);
    });

    it("keeps two same-amount refunds on one session distinct, by the provider's refund id", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const polarSession = { ...paymentSession("user_1"), id: "ord_1", provider: "polar" as const };

        await store.upsertPaymentSession(polarSession);

        // This double issues on EVERY call, which is Polar's real behaviour and not a general one:
        // Polar's `refunds.create` accepts no idempotency key at all (`idempotency.ts`), so the
        // derived key never reaches the wire and two same-amount calls are two distinct refunds with
        // two distinct ids. A provider that DOES honour the key replays instead of issuing — see
        // "does not fold a replayed refund into the ledger" below for that half.
        let issued = 0;
        const adapter = fakeAdapter({
            identifier: "polar",
            refundPayment: async (input) => {
                issued += 1;

                return { ...polarSession, refundedAmount: input.amount ?? money(1000, "USD"), refundId: `ref_${String(issued)}` };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });
        const refundEvent = (eventId: string, refundId: string): WebhookAction => {
            return { amount: money(300, "USD"), eventId, provider: "polar", refundId, sessionId: "ord_1", type: "payment.refunded" };
        };

        // Two SEPARATE refunds of the identical amount, both in flight before either webhook lands.
        await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });
        await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

        const beforeWebhooks = await store.getPaymentSession("polar", "ord_1");

        expect(beforeWebhooks?.refundedAmount.minorUnits).toBe(600n);

        // Each confirming delta consumes ITS OWN marker. Keyed on the amount the two would share one,
        // so the second event would find it already consumed and add 300 a third time.
        await applyWebhookAction(store, refundEvent("evt_a", "ref_1"));
        await applyWebhookAction(store, refundEvent("evt_b", "ref_2"));

        const afterWebhooks = await store.getPaymentSession("polar", "ord_1");

        expect(afterWebhooks?.refundedAmount.minorUnits).toBe(600n);
        expect(afterWebhooks?.state).toBe("partially_refunded");
    });

    it("does not fold a replayed refund into the ledger", async () => {
        expect.assertions(4);

        // Regression: the refund key is derived from (session, amount, reason), so two same-amount
        // refunds on one session share it. A provider that HONOURS the key — Stripe — then replays the
        // first refund and moves no money, while the facade added the amount to the ledger anyway.
        // That phantom total compounds: the absolute `charge.refunded` webhook resolves to `max(...)`
        // and keeps it, the over-refund guard blocks the real second refund, and "refund the rest"
        // hands back a remainder computed from the inflated figure — leaving the customer short by
        // exactly the phantom amount, with no way to recover it through the facade.
        const store = new MemoryPaymentStore();
        const captured = { ...paymentSession("user_1"), amount: money(10_000, "USD"), capturedAmount: money(10_000, "USD") };

        await store.upsertPaymentSession(captured);

        // Stripe's idempotency window: a key seen before replays the original response and issues
        // nothing. The `refundId` comes back unchanged, which is what identifies it as a replay.
        const byKey = new Map<string, { amount: bigint; refundId: string }>();
        const issued: bigint[] = [];
        const adapter = fakeAdapter({
            refundPayment: async (input) => {
                const key = input.idempotencyKey ?? "";
                const replayed = byKey.get(key);

                if (replayed) {
                    return { ...captured, refundedAmount: money(replayed.amount, "USD"), refundId: replayed.refundId };
                }

                const amount = input.amount?.minorUnits ?? captured.capturedAmount.minorUnits;

                issued.push(amount);
                byKey.set(key, { amount, refundId: `re_${String(issued.length)}` });

                return { ...captured, refundedAmount: money(amount, "USD"), refundId: `re_${String(issued.length)}` };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.refundPayment({ amount: money(2000, "USD"), sessionId: "pi_1" });
        await payment.refundPayment({ amount: money(2000, "USD"), sessionId: "pi_1" });

        // One refund reached Stripe, so the ledger must hold one refund.
        expect(issued).toStrictEqual([2000n]);
        await expect(store.getPaymentSession("stripe", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(2000n);

        // "Refund the rest" now asks for the true remainder, and the two sides agree.
        await payment.refundPayment({ sessionId: "pi_1" });

        expect(issued).toStrictEqual([2000n, 8000n]);
        await expect(store.getPaymentSession("stripe", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(10_000n);
    });

    it("reports a replayed refund to the observer and returns the session unchanged", async () => {
        expect.assertions(3);

        // Same setup as the test above: the provider replays the first refund under the shared key and
        // moves no money. The second call must still return the row as it stands, and the observer is
        // told the refund never happened.
        const store = new MemoryPaymentStore();
        const captured = { ...paymentSession("user_1"), amount: money(10_000, "USD"), capturedAmount: money(10_000, "USD") };

        await store.upsertPaymentSession(captured);

        const byKey = new Map<string, { amount: bigint; refundId: string }>();
        const issued: bigint[] = [];
        const adapter = fakeAdapter({
            refundPayment: async (input) => {
                const key = input.idempotencyKey ?? "";
                const replayed = byKey.get(key);

                if (replayed) {
                    return { ...captured, refundedAmount: money(replayed.amount, "USD"), refundId: replayed.refundId };
                }

                const amount = input.amount?.minorUnits ?? captured.capturedAmount.minorUnits;

                issued.push(amount);
                byKey.set(key, { amount, refundId: `re_${String(issued.length)}` });

                return { ...captured, refundedAmount: money(amount, "USD"), refundId: `re_${String(issued.length)}` };
            },
        });
        const observer = vi.fn<PaymentObserver>();
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", observability: observer, store });

        await payment.refundPayment({ amount: money(2000, "USD"), sessionId: "pi_1" });
        const replayed = await payment.refundPayment({ amount: money(2000, "USD"), sessionId: "pi_1" });

        expect(replayed.refundedAmount.minorUnits).toBe(2000n);
        expect(observer).toHaveBeenCalledTimes(1);
        expect(observer).toHaveBeenCalledWith({ provider: "stripe", referenceId: "user_1", refundId: "re_1", sessionId: "pi_1", type: "refund.replayed" });
    });

    it("does not report a replay when the confirming webhook booked the refund first, and writes nothing more", async () => {
        expect.assertions(5);

        // The provider settles the refund and its webhook books it while the facade still waits on the refund
        // response. The id is on the row re-read after the call, not on the one read before it, so money did move.
        const store = new MemoryPaymentStore();
        const polarSession = { ...paymentSession("user_1"), id: "ord_1", provider: "polar" as const };

        await store.upsertPaymentSession(polarSession);

        const upsertPaymentSession = vi.spyOn(store, "upsertPaymentSession");
        const adapter = fakeAdapter({
            identifier: "polar",
            listRefunds: async () => [{ amount: money(250, "USD"), refundId: "ref_1", status: "succeeded" }],
            refundPayment: async () => {
                await applyWebhookAction(store, {
                    amount: money(250, "USD"),
                    eventId: "evt_1",
                    provider: "polar",
                    refundId: "ref_1",
                    sessionId: "ord_1",
                    type: "payment.refunded",
                });

                return { ...polarSession, refundedAmount: money(250, "USD"), refundId: "ref_1" };
            },
        });
        const observer = vi.fn<PaymentObserver>();
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", observability: observer, store });

        const refunded = await payment.refundPayment({ amount: money(250, "USD"), sessionId: "ord_1" });

        expect(refunded.refundedAmount.minorUnits).toBe(250n);
        expect(refunded.bookedRefunds?.map((refund) => refund.id)).toStrictEqual(["ref_1"]);
        expect(observer).not.toHaveBeenCalledWith(expect.objectContaining({ type: "refund.replayed" }));
        // The webhook's write is the only one: the facade found its refund on the row and wrote nothing.
        expect(upsertPaymentSession).toHaveBeenCalledTimes(1);
        // Nothing of the call is off the ledger, so its unbooked-refund record is lifted.
        await expect(store.getEventClaim("polar", "unbooked-refund:ord_1")).resolves.toBeUndefined();
    });

    it.each([
        ["an absolute", true],
        ["a delta", false],
    ] as const)("counts a keyed provider's refund once when the row write fails, its webhook books it, and %s retry replays it", async (_kind, absolute) => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(paymentSession("user_1"));

        let failNext = true;
        const failing = Object.assign(Object.create(store) as object, {
            upsertPaymentSession: async (session: PaymentSession, guard?: RevisionGuard) => {
                if (failNext) {
                    failNext = false;

                    throw new Error("row write failed");
                }

                return store.upsertPaymentSession(session, guard);
            },
        }) as PaymentStore;
        // Stripe honours the key: a retry under it answers the first refund again, with the same id.
        const issued = vi.fn<PaymentAdapter["refundPayment"]>(async () => {
            return {
                ...paymentSession("user_1"),
                refundedAmount: money(300, "USD"),
                refundId: "re_1",
                ...(absolute ? { refundedTotal: money(300, "USD") } : {}),
            };
        });
        const payment = createPayment({ adapter: fakeAdapter({ refundPayment: issued }), authorize: () => true, store: failing });

        await expect(payment.refundPayment({ amount: money(300, "USD"), sessionId: "pi_1" })).rejects.toThrow("row write failed");

        await applyWebhookAction(
            store,
            absolute
                ? { amount: money(300, "USD"), amountKind: "absolute", eventId: "evt_charge", provider: "stripe", sessionId: "pi_1", type: "payment.refunded" }
                : { amount: money(300, "USD"), eventId: "evt_refund", provider: "stripe", refundId: "re_1", sessionId: "pi_1", type: "payment.refunded" },
        );

        await expect(payment.refundPayment({ amount: money(300, "USD"), sessionId: "pi_1" })).resolves.toMatchObject({ refundedAmount: money(300, "USD") });
        await expect(store.getPaymentSession("stripe", "pi_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(300n);
        expect(issued).toHaveBeenCalledTimes(2);
    });

    it("books the amount the provider reports refunding, not the amount asked for", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const polarSession = { ...paymentSession("user_1"), id: "ord_1", provider: "polar" as const };

        await store.upsertPaymentSession(polarSession);

        // Polar caps the refund at the order's refundable amount and adds tax, so it can differ.
        const adapter = fakeAdapter({
            identifier: "polar",
            refundPayment: async () => {
                return { ...polarSession, refundedAmount: money(250, "USD"), refundId: "ref_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

        await expect(store.getPaymentSession("polar", "ord_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(250n);

        // The confirming webhook for the same refund id adds nothing on top.
        await applyWebhookAction(store, {
            amount: money(250, "USD"),
            eventId: "evt_1",
            provider: "polar",
            refundId: "ref_1",
            sessionId: "ord_1",
            type: "payment.refunded",
        });

        await expect(store.getPaymentSession("polar", "ord_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(250n);
    });

    it("books the amount asked for when the provider reports a zero amount (security regression)", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const dodoSession = { ...paymentSession("user_1"), id: "pay_1", provider: "dodopayments" as const };

        await store.upsertPaymentSession(dodoSession);

        // Dodo's response can omit the amount, which the adapter reads as 0. Booking that would claim
        // the refund id's marker for nothing, and the confirming webhook would then be a duplicate.
        const adapter = fakeAdapter({
            identifier: "dodopayments",
            refundPayment: async () => {
                return { ...dodoSession, refundedAmount: money(0, "USD"), refundId: "ref_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.refundPayment({ sessionId: "pay_1" });

        await expect(store.getPaymentSession("dodopayments", "pay_1").then((row) => row?.refundedAmount.minorUnits)).resolves.toBe(1000n);
    });

    it("asks the provider for the remainder when a full refund follows a partial one", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const polarSession = { ...paymentSession("user_1"), id: "ord_1", provider: "polar" as const };

        await store.upsertPaymentSession(polarSession);

        const forwarded: (bigint | undefined)[] = [];
        const adapter = fakeAdapter({
            identifier: "polar",
            refundPayment: async (input) => {
                forwarded.push(input.amount?.minorUnits);

                return { ...polarSession, refundedAmount: input.amount ?? money(1000, "USD"), refundId: `ref_${String(forwarded.length)}` };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });
        await payment.refundPayment({ sessionId: "ord_1" });

        // An omitted amount means "whatever is left", not "the whole order". Polar reads the order
        // total when no amount is given, so forwarding `undefined` here would refund 1000 on a session
        // that already had 300 back — 1300 moved against a ledger that records 1000.
        expect(forwarded[0]).toBe(300n);
        expect(forwarded[1]).toBe(700n);

        const stored = await store.getPaymentSession("polar", "ord_1");

        expect(stored?.refundedAmount.minorUnits).toBe(1000n);
        expect(stored?.state).toBe("refunded");
    });

    it("refunds nothing more once the captured amount is fully refunded", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession({ ...paymentSession("user_1"), refundedAmount: money(1000, "USD"), state: "refunded" });

        let calls = 0;
        const adapter = fakeAdapter({
            refundPayment: async () => {
                calls += 1;

                return { ...paymentSession("user_1"), refundedAmount: money(1000, "USD"), refundId: "re_1", state: "refunded" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        const result = await payment.refundPayment({ sessionId: "pi_1" });

        // Zero remainder: the over-refund guard cannot catch this (the total does not move), so the
        // call must stop here rather than let a provider read the order total and refund it again.
        expect(calls).toBe(0);
        expect(result.refundedAmount.minorUnits).toBe(1000n);
    });

    it("records nothing when the row write fails, so the webhook still carries the refund", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const polarSession = { ...paymentSession("user_1"), id: "ord_1", provider: "polar" as const };

        await store.upsertPaymentSession(polarSession);

        let failNext = true;
        const failingStore = Object.create(store) as MemoryPaymentStore;

        failingStore.upsertPaymentSession = async (session) => {
            if (failNext) {
                failNext = false;

                throw new Error("row write failed");
            }

            return store.upsertPaymentSession(session);
        };

        const adapter = fakeAdapter({
            identifier: "polar",
            refundPayment: async () => {
                return { ...polarSession, refundId: "ref_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: failingStore });

        await expect(payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" })).rejects.toThrow("row write failed");

        const afterFailure = await store.getPaymentSession("polar", "ord_1");

        expect(afterFailure?.refundedAmount.minorUnits).toBe(0n);

        // Nothing names the refund anywhere, so Polar's confirming delta books it.
        await applyWebhookAction(store, {
            amount: money(300, "USD"),
            eventId: "evt_a",
            provider: "polar",
            refundId: "ref_1",
            sessionId: "ord_1",
            type: "payment.refunded",
        });

        const afterWebhook = await store.getPaymentSession("polar", "ord_1");

        expect(afterWebhook?.refundedAmount.minorUnits).toBe(300n);
    });

    it("leaves the ledger alone for a refund the provider has not settled yet", async () => {
        expect.assertions(5);

        const store = new MemoryPaymentStore();
        const dodoSession = { ...paymentSession("user_1"), id: "pay_1", provider: "dodopayments" as const };

        await store.upsertPaymentSession(dodoSession);

        // Dodo answers `refunds.create` with `pending`/`review` and keeps the session `captured`.
        const adapter = fakeAdapter({
            identifier: "dodopayments",
            refundPayment: async () => {
                return { ...dodoSession, pending: true, refundId: "ref_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        const result = await payment.refundPayment({ sessionId: "pay_1" });

        // No money moved yet, so nothing is recorded: a later `refund.failed` reverses nothing, which
        // would leave an optimistic write over-stating the row forever.
        expect(result.refundedAmount.minorUnits).toBe(0n);
        expect(result.state).toBe("captured");

        const afterIssue = await store.getPaymentSession("dodopayments", "pay_1");

        expect(afterIssue?.refundedAmount.minorUnits).toBe(0n);

        // And no marker was left either, so the confirming `refund.succeeded` still carries the money.
        await applyWebhookAction(store, {
            amount: money(1000, "USD"),
            eventId: "evt_a",
            provider: "dodopayments",
            refundId: "ref_1",
            sessionId: "pay_1",
            type: "payment.refunded",
        });

        const afterWebhook = await store.getPaymentSession("dodopayments", "pay_1");

        expect(afterWebhook?.refundedAmount.minorUnits).toBe(1000n);
        expect(afterWebhook?.state).toBe("refunded");
    });

    describe("a refund the provider has not settled yet", () => {
        const PENDING_MESSAGE = "a refund on this session is still pending; retry once it settles";

        const pendingSetup = async (provider: "dodopayments" | "polar" | "stripe", answer: "pending" | "settled" = "pending") => {
            const store = new MemoryPaymentStore();
            const session = { ...paymentSession("user_1"), id: "ord_1", provider };

            await store.upsertPaymentSession(session);

            let issued = 0;
            const refundPayment = vi.fn<PaymentAdapter["refundPayment"]>(async (input) => {
                issued += 1;

                return {
                    ...session,
                    pending: answer === "pending",
                    refundedAmount: input.amount ?? session.capturedAmount,
                    refundId: `ref_${String(issued)}`,
                };
            });
            const payment = createPayment({
                adapter: fakeAdapter({ identifier: provider, refundPayment }),
                authorize: (referenceId) => referenceId === "user_1",
                store,
            });

            return { payment, refundPayment, store };
        };

        it.each(["polar", "dodopayments"] as const)("refuses a second refund on a %s session before calling the provider", async (provider) => {
            expect.assertions(4);

            const { payment, refundPayment, store } = await pendingSetup(provider);

            await payment.refundPayment({ sessionId: "ord_1" });

            await expect(payment.refundPayment({ sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION", message: PENDING_MESSAGE });
            // A different amount is refused too: the marker is per session.
            await expect(payment.refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

            expect(refundPayment).toHaveBeenCalledTimes(1);
            await expect(store.getPaymentSession(provider, "ord_1")).resolves.toMatchObject({ refundedAmount: money(0, "USD"), state: "captured" });
        });

        it("lets a new refund through once the confirming webhook books the pending one", async () => {
            expect.assertions(3);

            const { payment, refundPayment, store } = await pendingSetup("polar");

            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

            await expect(
                applyWebhookAction(store, {
                    amount: money(300, "USD"),
                    eventId: "evt_ok",
                    provider: "polar",
                    refundId: "ref_1",
                    sessionId: "ord_1",
                    type: "payment.refunded",
                }),
            ).resolves.toEqual({ applied: true, reason: "ok" });

            await payment.refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" });

            expect(refundPayment).toHaveBeenCalledTimes(2);
            // Booked once, by the webhook; the second refund is pending and not booked.
            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(300, "USD") });
        });

        it("lets a retry through after payment.refund_failed, without touching the ledger", async () => {
            expect.assertions(3);

            const { payment, refundPayment, store } = await pendingSetup("dodopayments");

            await payment.refundPayment({ sessionId: "ord_1" });

            await expect(
                applyWebhookAction(store, {
                    eventId: "evt_fail",
                    provider: "dodopayments",
                    refundId: "ref_1",
                    sessionId: "ord_1",
                    type: "payment.refund_failed",
                }),
            ).resolves.toEqual({ applied: true, reason: "ok" });

            await payment.refundPayment({ sessionId: "ord_1" });

            expect(refundPayment).toHaveBeenCalledTimes(2);
            await expect(store.getPaymentSession("dodopayments", "ord_1")).resolves.toMatchObject({ refundedAmount: money(0, "USD"), state: "captured" });
        });

        it("holds no marker after a settled refund or a failed provider call", async () => {
            expect.assertions(2);

            const settled = await pendingSetup("polar", "settled");

            await settled.payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });
            await settled.payment.refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" });

            expect(settled.refundPayment).toHaveBeenCalledTimes(2);

            const failing = await pendingSetup("polar");

            failing.refundPayment.mockRejectedValueOnce(new LunoraPaymentError("PROVIDER_ERROR", "polar unavailable"));

            await failing.payment.refundPayment({ sessionId: "ord_1" }).catch(() => undefined);
            await failing.payment.refundPayment({ sessionId: "ord_1" });

            expect(failing.refundPayment).toHaveBeenCalledTimes(2);
        });

        it("leaves Stripe, whose refund is keyed, unguarded", async () => {
            expect.assertions(1);

            const { payment, refundPayment } = await pendingSetup("stripe");

            await payment.refundPayment({ sessionId: "ord_1" });
            await payment.refundPayment({ sessionId: "ord_1" });

            expect(refundPayment).toHaveBeenCalledTimes(2);
        });
    });

    describe("settlePendingRefund", () => {
        const PENDING_MESSAGE = "a refund on this session is still pending; retry once it settles";

        const settleSetup = async (provider: "dodopayments" | "polar", owner = "user_1", store: MemoryPaymentStore = new MemoryPaymentStore()) => {
            const session = { ...paymentSession(owner), id: "ord_1", provider };

            await store.upsertPaymentSession(session);

            let issued = 0;
            const refundPayment = vi.fn<PaymentAdapter["refundPayment"]>(async (input) => {
                issued += 1;

                return { ...session, pending: true, refundedAmount: input.amount ?? session.capturedAmount, refundId: `ref_${String(issued)}` };
            });
            const providerRefunds: ProviderRefund[] = [];
            const listRefunds = vi.fn<NonNullable<PaymentAdapter["listRefunds"]>>(async () => [...providerRefunds]);
            const events: PaymentEvent[] = [];
            const payment = createPayment({
                adapter: fakeAdapter({ identifier: provider, listRefunds, refundPayment }),
                authorize: (referenceId) => referenceId === "user_1",
                observability: (event) => {
                    events.push(event);
                },
                store,
            });

            return { events, listRefunds, payment, providerRefunds, refundPayment, store };
        };

        it("books a refund the provider settled without a webhook, once, and releases the hold", async () => {
            expect.assertions(6);

            const { events, payment, providerRefunds, refundPayment, store } = await settleSetup("polar");

            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });
            providerRefunds.push({ amount: money(300, "USD"), refundId: "ref_1", status: "succeeded" });

            await expect(payment.settlePendingRefund({ sessionId: "ord_1" })).resolves.toMatchObject({
                refundedAmount: money(300, "USD"),
                state: "partially_refunded",
            });
            expect(events.filter((event) => event.type === "refund.hold_released")).toStrictEqual([
                { booked: 1, provider: "polar", referenceId: "user_1", sessionId: "ord_1", type: "refund.hold_released" },
            ]);

            // The hold is gone: the next refund reaches the provider.
            await payment.refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" });

            expect(refundPayment).toHaveBeenCalledTimes(2);

            // The confirming webhook arriving late finds the refund already booked.
            await expect(
                applyWebhookAction(store, {
                    amount: money(300, "USD"),
                    eventId: "evt_late",
                    provider: "polar",
                    refundId: "ref_1",
                    sessionId: "ord_1",
                    type: "payment.refunded",
                }),
            ).resolves.toEqual({ applied: false, reason: "duplicate" });
            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(300, "USD") });

            // A second settle has nothing new to book.
            providerRefunds.push({ amount: money(200, "USD"), refundId: "ref_2", status: "pending" });

            await expect(payment.settlePendingRefund({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(300, "USD") });
        });

        it("books a settled refund on top of a lost dispute the provider's refund list cannot show", async () => {
            expect.assertions(2);

            const { payment, providerRefunds, store } = await settleSetup("dodopayments");

            await applyWebhookAction(store, {
                amount: money(300, "USD"),
                eventId: "evt_dispute",
                provider: "dodopayments",
                refundId: "dp_1",
                reversal: "dispute",
                sessionId: "ord_1",
                type: "payment.refunded",
            });
            await payment.refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" });
            providerRefunds.push({ amount: money(200, "USD"), refundId: "ref_1", status: "succeeded" });

            await expect(payment.settlePendingRefund({ sessionId: "ord_1" })).resolves.toMatchObject({
                refundedAmount: money(500, "USD"),
                state: "partially_refunded",
            });
            await expect(store.getPaymentSession("dodopayments", "ord_1")).resolves.toMatchObject({ disputedAmount: money(300, "USD") });
        });

        it.each([
            ["failed", [{ amount: money(1000, "USD"), refundId: "ref_1", status: "failed" }]],
            ["absent", []],
        ] as const)("releases the hold with nothing booked when the provider's refund is %s", async (_case, reported) => {
            expect.assertions(4);

            const { events, payment, providerRefunds, refundPayment, store } = await settleSetup("dodopayments");

            await payment.refundPayment({ sessionId: "ord_1" });
            providerRefunds.push(...reported);

            await expect(payment.settlePendingRefund({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(0, "USD"), state: "captured" });
            expect(events.filter((event) => event.type === "refund.hold_released")).toStrictEqual([
                { booked: 0, provider: "dodopayments", referenceId: "user_1", sessionId: "ord_1", type: "refund.hold_released" },
            ]);

            await payment.refundPayment({ sessionId: "ord_1" });

            expect(refundPayment).toHaveBeenCalledTimes(2);
            await expect(store.getPaymentSession("dodopayments", "ord_1")).resolves.toMatchObject({ refundedAmount: money(0, "USD") });
        });

        it("adds no money when the ledger already holds the provider's settled refunds without their ids", async () => {
            expect.assertions(5);

            const { events, payment, providerRefunds, refundPayment, store } = await settleSetup("polar");

            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });
            // A row that holds the provider's refunded total without naming the refund (as before `bookedRefunds`).
            await store.upsertPaymentSession({
                ...paymentSession("user_1"),
                id: "ord_1",
                provider: "polar",
                refundedAmount: money(300, "USD"),
                state: "partially_refunded",
            });
            providerRefunds.push({ amount: money(300, "USD"), refundId: "ref_1", status: "succeeded" });

            await expect(payment.settlePendingRefund({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(300, "USD") });
            expect(events.filter((event) => event.type === "refund.hold_released")).toStrictEqual([
                { booked: 0, provider: "polar", referenceId: "user_1", sessionId: "ord_1", type: "refund.hold_released" },
            ]);

            await expect(
                applyWebhookAction(store, {
                    amount: money(300, "USD"),
                    eventId: "evt_late",
                    provider: "polar",
                    refundId: "ref_1",
                    sessionId: "ord_1",
                    type: "payment.refunded",
                }),
            ).resolves.toEqual({ applied: false, reason: "duplicate" });
            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(300, "USD") });

            // The hold is released: the next refund reaches the provider.
            await payment.refundPayment({ amount: money(100, "USD"), sessionId: "ord_1" });

            expect(refundPayment).toHaveBeenCalledTimes(2);
        });

        it("books only up to the provider's settled total when the ledger already holds part of it", async () => {
            expect.assertions(2);

            const { payment, providerRefunds, store } = await settleSetup("polar");

            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });
            await store.upsertPaymentSession({
                ...paymentSession("user_1"),
                id: "ord_1",
                provider: "polar",
                refundedAmount: money(100, "USD"),
                state: "partially_refunded",
            });
            providerRefunds.push(
                { amount: money(100, "USD"), refundId: "ref_0", status: "succeeded" },
                { amount: money(300, "USD"), refundId: "ref_1", status: "succeeded" },
            );

            await expect(payment.settlePendingRefund({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(400, "USD") });
            // Neither refund is booked again by a late webhook.
            await expect(
                Promise.all(
                    providerRefunds.map(async (refund, index) =>
                        applyWebhookAction(store, {
                            amount: refund.amount,
                            eventId: `evt_late_${String(index)}`,
                            provider: "polar",
                            refundId: refund.refundId,
                            sessionId: "ord_1",
                            type: "payment.refunded",
                        }),
                    ),
                ),
            ).resolves.toEqual([
                { applied: false, reason: "duplicate" },
                { applied: false, reason: "duplicate" },
            ]);
        });

        it("keeps the hold while the provider still reports the refund pending, booking no settled sibling", async () => {
            expect.assertions(4);

            const { events, payment, providerRefunds, refundPayment } = await settleSetup("polar");

            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });
            providerRefunds.push(
                { amount: money(100, "USD"), refundId: "ref_0", status: "succeeded" },
                { amount: money(300, "USD"), refundId: "ref_1", status: "pending" },
            );

            await expect(payment.settlePendingRefund({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(0, "USD") });
            await expect(payment.refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({
                code: "INVALID_TRANSITION",
                message: PENDING_MESSAGE,
            });

            expect(refundPayment).toHaveBeenCalledTimes(1);
            expect(events.some((event) => event.type === "refund.hold_released")).toBe(false);
        });

        it("refuses a caller who does not own the session the way refundPayment does, before asking the provider", async () => {
            expect.assertions(4);

            const { listRefunds, payment, store } = await settleSetup("polar", "user_2");

            await store.markEventProcessed("polar", "pending-refund:ord_1", "marker.pending_refund");

            const refused = await payment.refundPayment({ sessionId: "ord_1" }).catch((error: unknown) => error);

            await expect(payment.settlePendingRefund({ sessionId: "ord_1" })).rejects.toStrictEqual(refused);

            expect(refused).toMatchObject({ code: "NOT_FOUND" });
            expect(listRefunds).not.toHaveBeenCalled();
            // The hold is untouched.
            await expect(store.markEventProcessed("polar", "pending-refund:ord_1", "marker.pending_refund")).resolves.toBe(false);
        });

        it("never releases the hold of a refund call still in flight", async () => {
            expect.assertions(2);

            const { listRefunds, payment, refundPayment } = await settleSetup("polar");
            let answer: (() => void) | undefined;
            let markReached: () => void = () => {};
            const reachedProvider = new Promise<void>((resolve) => {
                markReached = resolve;
            });

            refundPayment.mockImplementationOnce(async () => {
                markReached();

                return new Promise((resolve) => {
                    answer = () => {
                        resolve({ ...paymentSession("user_1"), id: "ord_1", pending: true, provider: "polar", refundId: "ref_1" });
                    };
                });
            });

            const inFlight = payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

            await reachedProvider;
            // The provider has nothing to report yet, which would release a settled-as-pending hold.
            await payment.settlePendingRefund({ sessionId: "ord_1" });

            await expect(payment.refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

            answer?.();
            await inFlight;

            expect(listRefunds).not.toHaveBeenCalled();
        });

        it("refuses a second call while an earlier call is in flight, though a webhook released the earlier call's hold", async () => {
            expect.assertions(2);

            const { payment, refundPayment, store } = await settleSetup("polar");
            let answer: (() => void) | undefined;
            // The first call answers settled, late; the second answers pending.
            let markReached: () => void = () => {};
            const reachedProvider = new Promise<void>((resolve) => {
                markReached = resolve;
            });

            refundPayment.mockImplementationOnce(async () => {
                markReached();

                return new Promise((resolve) => {
                    answer = () => {
                        resolve({ ...paymentSession("user_1"), id: "ord_1", provider: "polar", refundedAmount: money(300, "USD"), refundId: "ref_1" });
                    };
                });
            });

            const first = payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

            await reachedProvider;
            // The first refund's webhook lands while its call is still in flight and releases the hold.
            await applyWebhookAction(store, {
                amount: money(300, "USD"),
                eventId: "evt_1",
                provider: "polar",
                refundId: "ref_1",
                sessionId: "ord_1",
                type: "payment.refunded",
            });

            // The first call may still book its refund, so a second one waits for it.
            await expect(payment.refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

            answer?.();
            await first;

            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(300, "USD") });
        });

        it("keeps the hold after a provider call that failed without an answer, until settlePendingRefund reads the outcome", async () => {
            expect.assertions(3);

            const { payment, refundPayment } = await settleSetup("polar");

            refundPayment.mockRejectedValueOnce(new TypeError("fetch failed"));

            await expect(payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({
                code: "PROVIDER_ERROR",
                message: expect.stringContaining("settlePendingRefund"),
            });
            await expect(payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

            // The provider reports no refund: the call never reached it, so the hold is released.
            await payment.settlePendingRefund({ sessionId: "ord_1" });
            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

            expect(refundPayment).toHaveBeenCalledTimes(2);
        });

        it("releases the hold when the provider definitely rejected the refund", async () => {
            expect.assertions(1);

            const { payment, refundPayment } = await settleSetup("polar");

            refundPayment.mockRejectedValueOnce(Object.assign(new Error("refund amount too high"), { statusCode: 422 }));

            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" }).catch(() => undefined);
            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

            expect(refundPayment).toHaveBeenCalledTimes(2);
        });

        it("keeps a pending refund's hold through events for an earlier, already-booked refund", async () => {
            expect.assertions(3);

            const { payment, refundPayment, store } = await settleSetup("polar");

            // Refund A settles at once and is booked; refund B (`ref_1`, the mock's first own id) is answered pending.
            refundPayment.mockImplementationOnce(async () => {
                return { ...paymentSession("user_1"), id: "ord_1", provider: "polar", refundedAmount: money(300, "USD"), refundId: "ref_a" };
            });
            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });
            await payment.refundPayment({ amount: money(200, "USD"), sessionId: "ord_1" });

            // A restated confirmation for A, and a late failure report for A.
            await applyWebhookAction(store, {
                amount: money(300, "USD"),
                eventId: "evt_a2",
                provider: "polar",
                refundId: "ref_a",
                sessionId: "ord_1",
                type: "payment.refunded",
            });
            await applyWebhookAction(store, { eventId: "evt_a3", provider: "polar", refundId: "ref_a", sessionId: "ord_1", type: "payment.refund_failed" });

            await expect(payment.refundPayment({ amount: money(100, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

            // B's own confirmation releases it.
            await applyWebhookAction(store, {
                amount: money(200, "USD"),
                eventId: "evt_b",
                provider: "polar",
                refundId: "ref_1",
                sessionId: "ord_1",
                type: "payment.refunded",
            });
            await payment.refundPayment({ amount: money(100, "USD"), sessionId: "ord_1" });

            expect(refundPayment).toHaveBeenCalledTimes(3);
            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(500, "USD") });
        });

        it("books no money twice when a reconcile records the provider's total while the settlement books it", async () => {
            expect.assertions(1);

            /** Runs `onRead` once, right after a read: the reconcile landing between the settlement's read and its write. */
            class RacingStore extends MemoryPaymentStore {
                public onRead: (() => Promise<unknown>) | undefined;

                public override async getPaymentSession(provider: PaymentSession["provider"], id: string): Promise<PaymentSession | undefined> {
                    const row = await super.getPaymentSession(provider, id);
                    const hook = this.onRead;

                    this.onRead = undefined;
                    await hook?.();

                    return row;
                }
            }

            const racing = new RacingStore();
            const { listRefunds, payment, providerRefunds, store } = await settleSetup("polar", "user_1", racing);

            await payment.refundPayment({ amount: money(500, "USD"), sessionId: "ord_1" });
            providerRefunds.push({ amount: money(500, "USD"), refundId: "ref_1", status: "succeeded" });
            listRefunds.mockImplementationOnce(async () => {
                // Reconcile writes the provider's refunded total, with no per-refund marker.
                racing.onRead = async () => {
                    const row = await MemoryPaymentStore.prototype.getPaymentSession.call(racing, "polar", "ord_1");

                    await racing.upsertPaymentSession({ ...row!, refundedAmount: money(500, "USD"), state: "partially_refunded" });
                };

                return [...providerRefunds];
            });

            await payment.settlePendingRefund({ sessionId: "ord_1" });

            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(500, "USD") });
        });

        it("never leaves the hold released over a ledger short of the provider's settled total", async () => {
            expect.assertions(3);

            const { payment, providerRefunds, store } = await settleSetup("polar");

            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });
            providerRefunds.push(
                { amount: money(300, "USD"), refundId: "ref_1", status: "succeeded" },
                { amount: money(200, "USD"), refundId: "ref_0", status: "succeeded" },
            );

            // The settlement's ledger write fails: the refund markers are claimed, the ledger is not.
            vi.spyOn(store, "upsertPaymentSession").mockRejectedValueOnce(new Error("store unavailable"));

            await expect(payment.settlePendingRefund({ sessionId: "ord_1" })).rejects.toThrow("store unavailable");
            // Short of the provider's 500, so the hold stays and no new refund can be issued against it.
            await expect(payment.refundPayment({ amount: money(100, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

            // The next settlement books the whole total, the claimed markers notwithstanding.
            await payment.settlePendingRefund({ sessionId: "ord_1" });

            await expect(store.getPaymentSession("polar", "ord_1")).resolves.toMatchObject({ refundedAmount: money(500, "USD") });
        });

        it("leaves a newer call's hold standing when an event for the older refund releases its own", async () => {
            expect.assertions(2);

            const { payment, store } = await settleSetup("polar");

            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

            const newerPending = `${PENDING_REFUND_CLAIM_TYPE}:newer`;
            const release = store.releaseEvent.bind(store);

            // A newer call claims and holds the session right after the event released the older call's pending marker.
            vi.spyOn(store, "releaseEvent").mockImplementation(async (provider, eventId, ifType) => {
                await release(provider, eventId, ifType);

                if (eventId === pendingRefundKey("ord_1") && (await store.getEventClaim(provider, eventId)) === undefined) {
                    await store.markEventProcessed(provider, eventId, newerPending);
                    // The newer call's hold replaces the stale one, as `holdPendingRefund` does.
                    await release(provider, pendingRefundHeldKey("ord_1"));
                    await store.markEventProcessed(provider, pendingRefundHeldKey("ord_1"), heldClaimFor(newerPending));
                }
            });

            await applyWebhookAction(store, { eventId: "evt_failed", provider: "polar", refundId: "ref_1", sessionId: "ord_1", type: "payment.refund_failed" });

            await expect(store.getEventClaim("polar", pendingRefundKey("ord_1"))).resolves.toBe(newerPending);
            await expect(store.getEventClaim("polar", pendingRefundHeldKey("ord_1"))).resolves.toBe(heldClaimFor(newerPending));
        });

        it("does not overwrite a newer call's hold when its own pending marker was taken while it held", async () => {
            expect.assertions(1);

            const { payment, store } = await settleSetup("polar");
            const newerPending = `${PENDING_REFUND_CLAIM_TYPE}:newer`;
            const mark = store.markEventProcessed.bind(store);
            let raced = false;

            // Between this call's ownership check and its hold, an event releases its marker and a newer call claims and holds.
            vi.spyOn(store, "markEventProcessed").mockImplementation(async (provider, eventId, type) => {
                if (eventId === pendingRefundHeldKey("ord_1") && !raced) {
                    raced = true;
                    await store.releaseEvent(provider, pendingRefundKey("ord_1"));
                    await mark(provider, pendingRefundKey("ord_1"), newerPending);
                    await mark(provider, eventId, heldClaimFor(newerPending));
                }

                return mark(provider, eventId, type);
            });

            await payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" });

            await expect(store.getEventClaim("polar", pendingRefundHeldKey("ord_1"))).resolves.toBe(heldClaimFor(newerPending));
        });

        it("re-checks the refunded total once it holds the session, so a refund booked meanwhile is not issued again", async () => {
            expect.assertions(2);

            const { payment, refundPayment, store } = await settleSetup("polar");
            const mark = store.markEventProcessed.bind(store);

            // An earlier call's refund of the whole amount is booked, and its marker released, right before this call claims.
            vi.spyOn(store, "markEventProcessed").mockImplementation(async (provider, eventId, type) => {
                if (eventId === pendingRefundKey("ord_1")) {
                    const row = await store.getPaymentSession("polar", "ord_1");

                    await store.upsertPaymentSession({ ...row!, refundedAmount: money(1000, "USD"), state: "refunded" });
                }

                return mark(provider, eventId, type);
            });

            await expect(payment.refundPayment({ amount: money(300, "USD"), sessionId: "ord_1" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
            expect(refundPayment).not.toHaveBeenCalled();
        });

        it.each([
            ["refunds the new remainder when a partial refund is booked before it claims", 300, 700],
            ["refunds nothing, and holds nothing, when the whole amount is booked before it claims", 1000, 0],
        ] as const)("a full refund %s", async (_case, bookedMeanwhile, expectedIssued) => {
            expect.assertions(3);

            const { payment, refundPayment, store } = await settleSetup("polar");
            const mark = store.markEventProcessed.bind(store);

            // Another call's refund is booked, and its marker released, between this call's first read and its claim.
            vi.spyOn(store, "markEventProcessed").mockImplementation(async (provider, eventId, type) => {
                if (eventId === pendingRefundKey("ord_1")) {
                    const row = await store.getPaymentSession("polar", "ord_1");

                    await store.upsertPaymentSession({
                        ...row!,
                        refundedAmount: money(bookedMeanwhile, "USD"),
                        state: bookedMeanwhile === 1000 ? "refunded" : "partially_refunded",
                    });
                }

                return mark(provider, eventId, type);
            });

            await expect(payment.refundPayment({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(bookedMeanwhile, "USD") });
            expect(refundPayment.mock.calls.map(([input]) => input.amount)).toStrictEqual(expectedIssued === 0 ? [] : [money(expectedIssued, "USD")]);
            // Held only while the provider reports the issued refund pending.
            await expect(store.getEventClaim("polar", pendingRefundKey("ord_1")).then((claim) => claim !== undefined)).resolves.toBe(expectedIssued !== 0);
        });

        it("changes nothing on a session that holds no pending refund", async () => {
            expect.assertions(4);

            const { events, listRefunds, payment, providerRefunds, store } = await settleSetup("polar");

            providerRefunds.push({ amount: money(500, "USD"), refundId: "ref_9", status: "succeeded" });

            await expect(payment.settlePendingRefund({ sessionId: "ord_1" })).resolves.toMatchObject({ refundedAmount: money(0, "USD"), state: "captured" });

            expect(listRefunds).not.toHaveBeenCalled();
            expect(events).toStrictEqual([]);
            // The probe handed its claim back, so a refund can still start.
            await expect(store.markEventProcessed("polar", "pending-refund:ord_1", "marker.pending_refund")).resolves.toBe(true);
        });
    });

    it("derives a distinct refund idempotency key per amount so partial refunds don't collide", async () => {
        expect.assertions(3);

        const keys: string[] = [];
        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(paymentSession("user_1"));

        const adapter = fakeAdapter({
            refundPayment: async (input) => {
                keys.push(input.idempotencyKey ?? "");

                return {
                    ...paymentSession("user_1"),
                    referenceId: "",
                    refundedAmount: input.amount ?? money(1000, "USD"),
                    refundId: `re_${String(keys.length)}`,
                    state: "refunded",
                };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.refundPayment({ amount: money(300, "USD"), sessionId: "pi_1" });
        await payment.refundPayment({ amount: money(400, "USD"), sessionId: "pi_1" });
        await payment.refundPayment({ amount: money(300, "USD"), sessionId: "pi_1" });

        // Two different partial refunds of one session must not reuse a key (the provider rejects a
        // reused key with different parameters), and a genuine retry of the same one must.
        expect(keys[0]).not.toBe(keys[1]);
        expect(keys[0]).toBe(keys[2]);
        expect(keys[0]).toMatch(/^refund_payment:stripe:[0-9a-f]{64}$/);
    });

    it("rejects an over-refund before the provider is called", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(paymentSession("user_1"));

        let called = false;
        const adapter = fakeAdapter({
            refundPayment: async () => {
                called = true;

                return { ...paymentSession("user_1"), refundId: "re_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await expect(payment.refundPayment({ amount: money(2000, "USD"), sessionId: "pi_1" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        // Nothing was issued — a refund the ledger can't record must not reach the provider.
        expect(called).toBe(false);
    });

    it("collapses a refund on another reference's session to NOT_FOUND (no existence oracle)", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(paymentSession("user_2"));

        const payment = createPayment({ adapter: fakeAdapter(), authorize: (referenceId) => referenceId === "user_1", store });

        // NOT_FOUND, not FORBIDDEN — indistinguishable from a genuinely missing session.
        await expect(payment.refundPayment({ sessionId: "pi_1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("rejects a refund on a session neither the store nor the provider knows", async () => {
        expect.assertions(1);

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, store: new MemoryPaymentStore() });

        await expect(payment.refundPayment({ sessionId: "pi_absent" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("falls back to the provider for a session the webhook hasn't created a row for yet", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        // Authorize-then-capture inside one request: the row only exists after the webhook lands, so
        // the facade has to ask the provider rather than 404 a payment that plainly exists.
        const adapter = fakeAdapter({
            capturePayment: async () => {
                return { ...paymentSession("user_1"), referenceId: "" };
            },
            getPaymentStatus: async () => {
                return { ...paymentSession("user_1"), capturedAmount: money(0, "USD"), state: "authorized" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        const captured = await payment.capturePayment({ sessionId: "pi_1" });

        expect(captured.state).toBe("captured");
        expect(captured.capturedAmount.minorUnits).toBe(1000n);
        // The reference survives from the provider-fetched session, not the adapter's blank result.
        await expect(store.getPaymentSession("stripe", "pi_1")).resolves.toMatchObject({ referenceId: "user_1" });
    });

    it("refuses a session carrying no reference to authorize against", async () => {
        expect.assertions(1);

        const adapter = fakeAdapter({
            getPaymentStatus: async () => {
                return { ...paymentSession(""), state: "authorized" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: new MemoryPaymentStore() });

        await expect(payment.capturePayment({ sessionId: "pi_1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("captures an owned session through the facade and syncs the store", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession({ ...paymentSession("user_1"), capturedAmount: money(0, "USD"), state: "authorized" });

        let forwardedKey: string | undefined;
        const adapter = fakeAdapter({
            capturePayment: async (input) => {
                forwardedKey = input.idempotencyKey;

                // Stripe's `intentToSession` blanks the reference for a checkout-originated intent.
                return { ...paymentSession("user_1"), referenceId: "" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.capturePayment({ sessionId: "pi_1" });

        expect(forwardedKey).toMatch(/^capture_payment:stripe:[0-9a-f]{64}$/);
        await expect(store.getPaymentSession("stripe", "pi_1")).resolves.toMatchObject({ referenceId: "user_1", state: "captured" });

        const stored = await store.getPaymentSession("stripe", "pi_1");

        expect(stored?.capturedAmount.minorUnits).toBe(1000n);
    });

    it("derives a distinct capture idempotency key per amount so partial captures don't collide", async () => {
        expect.assertions(4);

        const keys: string[] = [];
        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession({ ...paymentSession("user_1"), capturedAmount: money(0, "USD"), state: "authorized" });

        const adapter = fakeAdapter({
            capturePayment: async (input) => {
                keys.push(input.idempotencyKey ?? "");

                return { ...paymentSession("user_1"), capturedAmount: input.amount ?? money(1000, "USD"), referenceId: "" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.capturePayment({ amount: money(300, "USD"), sessionId: "pi_1" });
        await payment.capturePayment({ amount: money(700, "USD"), sessionId: "pi_1" });
        await payment.capturePayment({ amount: money(300, "USD"), sessionId: "pi_1" });
        // No amount at all ("full") is a fourth, distinct request shape.
        await payment.capturePayment({ sessionId: "pi_1" });

        // Two partial captures on one authorization ($300 then $700) sharing a key makes the provider
        // replay the first and silently never collect the second.
        expect(keys[0]).not.toBe(keys[1]);
        expect(keys[0]).toBe(keys[2]);
        expect(keys[3]).not.toBe(keys[0]);
        expect(keys[0]).toMatch(/^capture_payment:stripe:[0-9a-f]{64}$/);
    });

    it("cancels an owned payment through the facade and syncs the store", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession({ ...paymentSession("user_1"), capturedAmount: money(0, "USD"), state: "authorized" });

        let forwardedKey: string | undefined;
        const adapter = fakeAdapter({
            cancelPayment: async (_sessionId, cancelOptions) => {
                forwardedKey = cancelOptions?.idempotencyKey;

                return { ...paymentSession("user_1"), amount: money(0, "USD"), capturedAmount: money(0, "USD"), referenceId: "", state: "canceled" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.cancelPayment("pi_1");

        expect(forwardedKey).toBe(await derivedIdempotencyKey("cancel_payment", "stripe", "pi_1"));

        const stored = await store.getPaymentSession("stripe", "pi_1");

        expect(stored).toMatchObject({ referenceId: "user_1", state: "canceled" });
        // The authorized amount stands — a cancel establishes the state, not the money.
        expect(stored?.amount.minorUnits).toBe(1000n);
    });

    it("acknowledges a verified webhook with 200 and applies it", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const action: WebhookAction = {
            amount: money(1000, "USD"),
            eventId: "evt_1",
            provider: "stripe",
            referenceId: "user_1",
            sessionId: "pi_1",
            type: "payment.captured",
        };
        // The real body is opaque provider JSON; the adapter normalizes it into the action.
        const payment = createPayment({ adapter: fakeAdapter({ parseWebhook: async () => action }), authorize: () => true, store });

        const response = await payment.handleWebhook(new Request("https://app.test/payment/webhook", { body: "{}", method: "POST" }));

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ applied: true, reason: "ok" });

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("captured");
        expect(session?.capturedAmount.minorUnits).toBe(1000n);
    });

    it("names the reference a subscription event concerns, from the stored subscription, on a redelivery too", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("org_1", "active"));

        const handle = async (action: WebhookAction) => {
            const payment = createPayment({ adapter: fakeAdapter({ parseWebhook: async () => action }), authorize: () => true, store });
            const response = await payment.handleWebhook(new Request("https://app.test/payment/webhook", { body: "{}", method: "POST" }));

            return response.json();
        };

        // A later event for an existing subscription carries only its id.
        await expect(handle({ eventId: "evt_cancel", provider: "stripe", subscriptionId: "sub_1", type: "subscription.canceled" })).resolves.toMatchObject({
            referenceId: "org_1",
        });
        // The provider's retry of the same event is a duplicate, and still names it, so a refresh that failed can finish.
        await expect(handle({ eventId: "evt_cancel", provider: "stripe", subscriptionId: "sub_1", type: "subscription.canceled" })).resolves.toMatchObject({
            applied: false,
            referenceId: "org_1",
        });
        // An event naming another owner reports the owner the stored row kept, not the one it named.
        await expect(
            handle({ eventId: "evt_other", provider: "stripe", referenceId: "org_2", subscriptionId: "sub_1", type: "subscription.active" }),
        ).resolves.toMatchObject({ referenceId: "org_1" });
        // A payment event changes no plan, so it names no reference.
        await expect(
            handle({ amount: money(1000, "USD"), eventId: "evt_pay", provider: "stripe", referenceId: "org_1", sessionId: "pi_1", type: "payment.captured" }),
        ).resolves.not.toHaveProperty("referenceId");
    });

    it("refuses an oversized webhook body with 413 before the adapter parses it", async () => {
        expect.assertions(2);

        const parseWebhook = vi.fn<PaymentAdapter["parseWebhook"]>();
        const payment = createPayment({ adapter: fakeAdapter({ parseWebhook }), authorize: () => true, store: new MemoryPaymentStore() });

        const response = await payment.handleWebhook(
            new Request("https://app.test/payment/webhook", { body: "x".repeat(MAX_WEBHOOK_BODY_BYTES + 1), method: "POST" }),
        );

        expect(response.status).toBe(413);
        expect(parseWebhook).not.toHaveBeenCalled();
    });

    it("returns non-2xx for an orphaned subscription.updated so the provider retries", async () => {
        expect.assertions(2);

        const action: WebhookAction = {
            eventId: "evt_orphan",
            priceId: "price_2",
            provider: "stripe",
            subscriptionId: "sub_absent",
            type: "subscription.updated",
        };
        const payment = createPayment({ adapter: fakeAdapter({ parseWebhook: async () => action }), authorize: () => true, store: new MemoryPaymentStore() });

        const response = await payment.handleWebhook(new Request("https://app.test/payment/webhook", { body: "{}", method: "POST" }));

        // The row this event patches doesn't exist yet — the provider must retry it.
        expect(response.status).toBe(500);
        await expect(response.json()).resolves.toEqual({ applied: false, reason: "orphaned" });
    });

    it("carries the orphan 500 through the documented route, which cannot see `handleWebhook`'s Response", async () => {
        expect.assertions(4);

        // The documented wiring: an `httpAction` at the edge forwards the raw body into an
        // `internalAction`, which calls `handleWebhook` inside the shard. Only JSON crosses
        // that `ctx.runAction` hop, so the Response — and the deliberate 500 on an orphaned
        // event — is reconstructed at the edge or lost. It used to be lost: the route
        // answered `Response.json(result)`, every provider saw 200, and the out-of-order
        // event was acknowledged, its claim released, never redelivered.
        const orphan: WebhookAction = {
            eventId: "evt_orphan_route",
            priceId: "price_2",
            provider: "stripe",
            subscriptionId: "sub_absent",
            type: "subscription.updated",
        };
        const accepted: WebhookAction = { eventId: "evt_noop_route", provider: "stripe", type: "unhandled" };

        /** `processWebhook`, exactly as docs / registry / example declare it. */
        const processWebhook = async (action: WebhookAction): Promise<WebhookOutcome> => {
            const payment = createPayment({
                adapter: fakeAdapter({ parseWebhook: async () => action }),
                authorize: () => true,
                store: new MemoryPaymentStore(),
            });
            const response = await payment.handleWebhook(new Request("https://internal/payment/webhook", { body: "{}", method: "POST" }));
            const result: { applied?: boolean } = await response.json();

            return { applied: result.applied ?? false, status: response.status };
        };

        const orphaned = webhookResponse(await processWebhook(orphan));

        expect(orphaned.status).toBe(500);
        await expect(orphaned.json()).resolves.toStrictEqual({ applied: false });

        const acknowledged = webhookResponse(await processWebhook(accepted));

        expect(acknowledged.status).toBe(200);
        await expect(acknowledged.json()).resolves.toStrictEqual({ applied: false });
    });

    it("still acknowledges a genuinely unhandled event with 200", async () => {
        expect.assertions(2);

        const action: WebhookAction = { eventId: "evt_noop", provider: "stripe", type: "unhandled" };
        const payment = createPayment({ adapter: fakeAdapter({ parseWebhook: async () => action }), authorize: () => true, store: new MemoryPaymentStore() });

        const response = await payment.handleWebhook(new Request("https://app.test/payment/webhook", { body: "{}", method: "POST" }));

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ applied: false, reason: "unhandled" });
    });

    it("returns the error status when webhook verification fails", async () => {
        expect.assertions(2);

        const adapter = fakeAdapter({
            parseWebhook: async () => {
                throw new LunoraPaymentError("WEBHOOK_SIGNATURE_INVALID", "bad signature");
            },
        });
        const payment = createPayment({ adapter, authorize: () => true, store: new MemoryPaymentStore() });

        const response = await payment.handleWebhook(new Request("https://app.test/payment/webhook", { body: "{}", method: "POST" }));

        expect(response.status).toBe(400);
        // Plan 118: the `LunoraPaymentError` branch now goes through `toErrorBody`
        // rather than reading `.message` directly — pin that a recognized payment
        // error still echoes its own message verbatim (no `PaymentErrorCode` is
        // catalog-marked internal, so this branch never redacts).
        await expect(response.json()).resolves.toEqual({ error: "bad signature" });
    });

    it("preserves a LunoraPaymentError's own status (not hardcoded) through the webhook catch", async () => {
        expect.assertions(2);

        const adapter = fakeAdapter({
            parseWebhook: async () => {
                throw new LunoraPaymentError("PROVIDER_ERROR", "upstream provider timed out");
            },
        });
        const payment = createPayment({ adapter, authorize: () => true, store: new MemoryPaymentStore() });

        const response = await payment.handleWebhook(new Request("https://app.test/payment/webhook", { body: "{}", method: "POST" }));

        // `PROVIDER_ERROR` maps to 502 in `LunoraPaymentError`'s own status map —
        // distinct from `WEBHOOK_SIGNATURE_INVALID`'s 400 above — confirming
        // `toErrorBody`'s status for this branch tracks `error.status`, not a
        // hardcoded literal.
        expect(response.status).toBe(502);
        await expect(response.json()).resolves.toEqual({ error: "upstream provider timed out" });
    });

    it("redacts CONFIG_INVALID's message, which names server-side wiring", async () => {
        expect.assertions(2);

        // `LunoraPaymentError` is a `LunoraError` SUBCLASS, and the catalog gate
        // that keeps every minted code registered could not see subclass mints —
        // so all six payment codes were unregistered, and `isInternalCode` treats
        // an unregistered code as client-safe. This 500 therefore echoed "webhook
        // secret not configured" (and elsewhere the adapter/provider names) to
        // whoever POSTed the webhook. Registered `internal: true`, the status
        // still travels and the message does not.
        const adapter = fakeAdapter({
            parseWebhook: async () => {
                throw new LunoraPaymentError("CONFIG_INVALID", "webhook secret not configured");
            },
        });
        const payment = createPayment({ adapter, authorize: () => true, store: new MemoryPaymentStore() });

        const response = await payment.handleWebhook(new Request("https://app.test/payment/webhook", { body: "{}", method: "POST" }));

        expect(response.status).toBe(500);
        await expect(response.json()).resolves.toEqual({ error: "Internal error" });
    });

    it("masks an unrecognized webhook-parsing throw behind a generic 400 (unchanged, non-LunoraPaymentError branch)", async () => {
        expect.assertions(2);

        const adapter = fakeAdapter({
            parseWebhook: async () => {
                throw new Error("driver error: connection reset");
            },
        });
        const payment = createPayment({ adapter, authorize: () => true, store: new MemoryPaymentStore() });

        const response = await payment.handleWebhook(new Request("https://app.test/payment/webhook", { body: "{}", method: "POST" }));

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toEqual({ error: "webhook error" });
    });
});

describe("createPayment — attach / check / track", () => {
    const entitlements = { plans: { pro: { features: ["export"], limits: { api_calls: 100 }, priceIds: ["price_1"] } } };

    const activeSubscription = (referenceId: string): Subscription => {
        return { ...subscription(referenceId, "active"), currentPeriodStart: 1000 };
    };

    it("attach defaults mode to subscription", async () => {
        expect.assertions(1);

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, store: new MemoryPaymentStore() });

        const result = await payment.attach({ cancelUrl: "https://x/cancel", priceId: "price_1", referenceId: "user_1", successUrl: "https://x/ok" });

        expect(result.url).toMatch(/^https:\/\/pay\.test\/checkout:stripe:[0-9a-f]{64}$/);
    });

    it("attach honors an explicit one-time payment mode", async () => {
        expect.assertions(1);

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, store: new MemoryPaymentStore() });

        const result = await payment.attach({
            cancelUrl: "https://x/cancel",
            mode: "payment",
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });

        expect(result.url).toMatch(/^https:\/\/pay\.test\/checkout:stripe:[0-9a-f]{64}$/);
    });

    it("check throws when entitlements are not configured", async () => {
        expect.assertions(1);

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, store: new MemoryPaymentStore() });

        await expect(payment.check({ featureId: "export", referenceId: "user_1" })).rejects.toMatchObject({ code: "CONFIG_INVALID" });
    });

    it("check grants an unlimited boolean feature from an active plan", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(activeSubscription("user_1"));

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, entitlements, store });

        await expect(payment.check({ featureId: "export", referenceId: "user_1" })).resolves.toEqual({ allowed: true, unlimited: true });
    });

    it("check denies a feature no active plan grants", async () => {
        expect.assertions(1);

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, entitlements, store: new MemoryPaymentStore() });

        await expect(payment.check({ featureId: "export", referenceId: "user_1" })).resolves.toEqual({ allowed: false, unlimited: false });
    });

    it("check subtracts tracked usage from a metered limit", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(activeSubscription("user_1"));

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, entitlements, store });

        await payment.track({ featureId: "api_calls", idempotencyKey: "u1", quantity: 30, referenceId: "user_1" });

        await expect(payment.check({ featureId: "api_calls", quantity: 10, referenceId: "user_1" })).resolves.toEqual({
            allowed: true,
            balance: 70,
            limit: 100,
            unlimited: false,
            used: 30,
        });
        await expect(payment.check({ featureId: "api_calls", quantity: 71, referenceId: "user_1" })).resolves.toMatchObject({ allowed: false, balance: 70 });
    });

    it("track rejects a negative / non-integer / null quantity (metered-limit bypass)", async () => {
        expect.assertions(5);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(activeSubscription("user_1"));

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, entitlements, store });

        // A negative delta lands in the append-only ledger, drives the summed
        // period usage below zero, and `balance = limit - used` then hands the
        // reference an unbounded metered allowance past its paid cap.
        await expect(payment.track({ featureId: "api_calls", mode: "add", quantity: -1000, referenceId: "user_1" })).rejects.toMatchObject({
            code: "VALIDATION_ERROR",
        });
        // `mode: "set"` is the same bypass in one call.
        await expect(payment.track({ featureId: "api_calls", mode: "set", quantity: -1, referenceId: "user_1" })).rejects.toMatchObject({
            code: "VALIDATION_ERROR",
        });
        await expect(payment.track({ featureId: "api_calls", quantity: Number.NaN, referenceId: "user_1" })).rejects.toMatchObject({
            code: "VALIDATION_ERROR",
        });
        // An untyped/JSON caller can send `null`; `??` would have quietly defaulted
        // it to 1 instead of rejecting it at the boundary.
        await expect(payment.track({ featureId: "api_calls", quantity: null as unknown as number, referenceId: "user_1" })).rejects.toMatchObject({
            code: "VALIDATION_ERROR",
        });

        // Nothing reached the ledger, so the cap still holds.
        await expect(payment.check({ featureId: "api_calls", quantity: 101, referenceId: "user_1" })).resolves.toMatchObject({ allowed: false });
    });

    it("track records usage exactly once per idempotency key", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const payment = createPayment({ adapter: fakeAdapter({ reportUsage: async () => undefined }), authorize: () => true, store });

        await expect(payment.track({ featureId: "api_calls", idempotencyKey: "u1", quantity: 5, referenceId: "user_1" })).resolves.toEqual({
            recorded: true,
            reportedToProvider: true,
        });
        await expect(payment.track({ featureId: "api_calls", idempotencyKey: "u1", quantity: 5, referenceId: "user_1" })).resolves.toEqual({
            recorded: false,
            reportedToProvider: false,
        });
        await expect(store.sumUsage("user_1", "api_calls", 0)).resolves.toBe(5);
    });

    it("track records locally even when the provider report fails, and observes it", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const events: string[] = [];
        const payment = createPayment({
            adapter: fakeAdapter({
                reportUsage: async () => {
                    throw new Error("provider down");
                },
            }),
            authorize: () => true,
            observability: (event) => events.push(event.type),
            store,
        });

        await expect(payment.track({ featureId: "api_calls", idempotencyKey: "u1", quantity: 5, referenceId: "user_1" })).resolves.toEqual({
            recorded: true,
            reportedToProvider: false,
        });
        expect(events).toContain("usage.report_failed");
        await expect(store.sumUsage("user_1", "api_calls", 0)).resolves.toBe(5);
    });

    it("track keeps a Stripe usage row unreported when no customer is stored", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const events: string[] = [];
        const meterCreate = vi.fn<() => Promise<{ identifier: string }>>(async () => {
            return { identifier: "mev_1" };
        });
        const stripe = createStripeAdapter({
            client: () => ({ billing: { meterEvents: { create: meterCreate } } }) as unknown as StripeClientLike,
            webhookSecret: "whsec",
        });
        const payment = createPayment({ adapter: stripe, authorize: () => true, observability: (event) => events.push(event.type), store });

        await expect(payment.track({ featureId: "api_calls", idempotencyKey: "u1", quantity: 5, referenceId: "user_1" })).resolves.toEqual({
            recorded: true,
            reportedToProvider: false,
        });
        expect(events).toContain("usage.report_failed");
        expect(meterCreate).not.toHaveBeenCalled();
        await expect(store.listUnreportedUsage("stripe", 10, Number.POSITIVE_INFINITY)).resolves.toHaveLength(1);
    });

    it("track skips provider reporting when the adapter has no reportUsage", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const payment = createPayment({ adapter: fakeAdapter({ reportUsage: undefined }), authorize: () => true, store });

        await expect(payment.track({ featureId: "api_calls", idempotencyKey: "u1", quantity: 5, referenceId: "user_1" })).resolves.toEqual({
            recorded: true,
            reportedToProvider: false,
        });
    });

    it("track mode:set reconciles the period total", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(activeSubscription("user_1"));

        const payment = createPayment({ adapter: fakeAdapter({ reportUsage: undefined }), authorize: () => true, entitlements, store });

        await payment.track({ featureId: "api_calls", quantity: 30, referenceId: "user_1" });
        await payment.track({ featureId: "api_calls", mode: "set", quantity: 50, referenceId: "user_1" });

        await expect(payment.check({ featureId: "api_calls", referenceId: "user_1" })).resolves.toMatchObject({ balance: 50, used: 50 });

        // A downward "set" corrects the ledger. It is local-only by construction: `reportUsage` is
        // stripped above because `track` refuses the mode outright where a forward would happen —
        // see "track rejects mode:set on a provider that meters usage upstream".
        await payment.track({ featureId: "api_calls", mode: "set", quantity: 10, referenceId: "user_1" });

        await expect(payment.check({ featureId: "api_calls", referenceId: "user_1" })).resolves.toMatchObject({ balance: 90, used: 10 });

        // Setting to the value it already holds writes nothing.
        await expect(payment.track({ featureId: "api_calls", mode: "set", quantity: 10, referenceId: "user_1" })).resolves.toEqual({
            recorded: false,
            reportedToProvider: false,
        });
    });

    it("track mode:set is race-free — interleaved sets resolve last-writer-wins, not double-applied", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(activeSubscription("user_1"));

        const payment = createPayment({ adapter: fakeAdapter({ reportUsage: undefined }), authorize: () => true, entitlements, store });

        await payment.track({ featureId: "api_calls", quantity: 30, referenceId: "user_1" });

        // Two isolates reconcile the same reference at once. Under the old
        // read-then-append-a-delta scheme both read `used = 30` and both appended
        // their own delta (+20 and +50), landing at 100 — the period double-counted
        // and `balance = limit - used` wrong. Appending the absolute target makes
        // the pair resolve to ONE of the two values instead.
        await Promise.all([
            payment.track({ featureId: "api_calls", mode: "set", quantity: 50, referenceId: "user_1" }),
            payment.track({ featureId: "api_calls", mode: "set", quantity: 80, referenceId: "user_1" }),
        ]);

        const after = await payment.check({ featureId: "api_calls", referenceId: "user_1" });

        expect([50, 80]).toContain(after.used);

        // Replaying a "set" under its own idempotency key is a no-op, and re-issuing
        // the same target is idempotent regardless of what ran in between.
        await payment.track({ featureId: "api_calls", mode: "set", quantity: 80, referenceId: "user_1" });
        await payment.track({ featureId: "api_calls", mode: "set", quantity: 80, referenceId: "user_1" });

        await expect(payment.check({ featureId: "api_calls", referenceId: "user_1" })).resolves.toMatchObject({ balance: 20, used: 80 });
    });

    it("track mode:set discards earlier usage in the period, and later adds accrue on top", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(activeSubscription("user_1"));

        const payment = createPayment({ adapter: fakeAdapter({ reportUsage: undefined }), authorize: () => true, entitlements, store });

        await payment.track({ featureId: "api_calls", quantity: 30, referenceId: "user_1" });
        await payment.track({ featureId: "api_calls", mode: "set", quantity: 5, referenceId: "user_1" });

        // The "set" marker resets the fold: the earlier 30 is discarded, not summed.
        await expect(payment.check({ featureId: "api_calls", referenceId: "user_1" })).resolves.toMatchObject({ used: 5 });

        await payment.track({ featureId: "api_calls", quantity: 7, referenceId: "user_1" });

        // …and an "add" after it accrues on top of the reset total.
        await expect(payment.check({ featureId: "api_calls", referenceId: "user_1" })).resolves.toMatchObject({ used: 12 });
    });

    it("track rejects mode:set on a provider that meters usage upstream", async () => {
        expect.assertions(3);

        // Regression: a provider meter is additive, so a "set" could only be forwarded as the
        // difference from the total just read — and a set that LOWERS usage has no negative delta to
        // send. `set 10 → set 5 → set 8` forwarded 10 then 3, billing 13 upstream against a local
        // period total of 8, and the gap widened on every cycle. Reject the mode rather than over-bill.
        const store = new MemoryPaymentStore();
        const forwarded: number[] = [];

        await store.upsertSubscription(activeSubscription("user_1"));

        const payment = createPayment({
            adapter: fakeAdapter({
                reportUsage: async (input) => {
                    forwarded.push(input.quantity);
                },
            }),
            authorize: () => true,
            entitlements,
            store,
        });

        await expect(payment.track({ featureId: "api_calls", mode: "set", quantity: 10, referenceId: "user_1" })).rejects.toMatchObject({
            code: "VALIDATION_ERROR",
        });

        // Nothing forwarded and nothing recorded — the throw is before the ledger append.
        expect(forwarded).toStrictEqual([]);

        // "add" is exact on both sides and stays available.
        await payment.track({ featureId: "api_calls", quantity: 10, referenceId: "user_1" });

        expect(forwarded).toStrictEqual([10]);
    });

    it("track on a provider without usage metering (Creem-style) records locally only", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const reported: number[] = [];
        const payment = createPayment({
            adapter: fakeAdapter({
                capabilities: { checkoutExpiry: false, merchantOfRecord: true, portal: true, referenceSource: "metadata", usageMetering: false },
                reportUsage: async (input) => {
                    reported.push(input.quantity);
                },
            }),
            authorize: () => true,
            store,
        });

        await expect(payment.track({ featureId: "api_calls", idempotencyKey: "u1", quantity: 5, referenceId: "user_1" })).resolves.toEqual({
            recorded: true,
            reportedToProvider: false,
        });
        expect(reported).toHaveLength(0);
        await expect(store.sumUsage("user_1", "api_calls", 0)).resolves.toBe(5);
    });

    it("check by priceId answers product access", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(activeSubscription("user_1"));

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, store });

        await expect(payment.check({ priceId: "price_1", referenceId: "user_1" })).resolves.toEqual({ allowed: true, unlimited: false });
        await expect(payment.check({ priceId: "price_absent", referenceId: "user_1" })).resolves.toEqual({ allowed: false, unlimited: false });
    });

    it("check throws when given neither a featureId nor a priceId", async () => {
        expect.assertions(1);

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, entitlements, store: new MemoryPaymentStore() });

        await expect(payment.check({ referenceId: "user_1" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("listBalances resolves every configured feature in one call", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(activeSubscription("user_1"));

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, entitlements, store });

        await payment.track({ featureId: "api_calls", quantity: 30, referenceId: "user_1" });

        await expect(payment.listBalances("user_1")).resolves.toEqual([
            { allowed: true, balance: 70, featureId: "api_calls", limit: 100, unlimited: false, used: 30 },
            { allowed: true, featureId: "export", unlimited: true },
        ]);
    });

    it("listBalances issues one batched usage read for all metered features", async () => {
        expect.assertions(3);

        const manyMetered = { plans: { pro: { features: [], limits: { api_calls: 100, exports: 10, seats: 5 }, priceIds: ["price_1"] } } };
        const store = new MemoryPaymentStore();

        await store.upsertSubscription(activeSubscription("user_1"));

        const sumUsage = vi.spyOn(store, "sumUsage");
        const sumUsageByFeature = vi.spyOn(store, "sumUsageByFeature");
        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, entitlements: manyMetered, store });

        const balances = await payment.listBalances("user_1");

        expect(balances.map((balance) => balance.featureId)).toEqual(["api_calls", "exports", "seats"]);
        // N metered features cost one batched read, not N per-feature scans.
        expect(sumUsage).not.toHaveBeenCalled();
        expect(sumUsageByFeature).toHaveBeenCalledTimes(1);
    });
});

describe("createPayment — bug-hunt regressions", () => {
    const entitlements = { plans: { pro: { features: ["export"], limits: { api_calls: 100 }, priceIds: ["price_1"] } } };

    const owned = { authorize: (referenceId: string) => referenceId === "user_1" };

    it("windows metered usage on the granting plan, so an unrelated subscription's fresh period does not reset it", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), currentPeriodStart: 1000 });

        const payment = createPayment({ adapter: fakeAdapter({ reportUsage: undefined }), authorize: () => true, entitlements, store });

        await payment.track({ featureId: "api_calls", quantity: 30, referenceId: "user_1" });
        // An add-on bought later — it grants nothing metered, and its period starts after the usage.
        await store.upsertSubscription({
            ...subscription("user_1", "active"),
            currentPeriodStart: Date.now() + 1_000_000,
            id: "sub_addon",
            priceId: "price_addon",
        });

        await expect(payment.check({ featureId: "api_calls", referenceId: "user_1" })).resolves.toMatchObject({ used: 30 });
        await expect(payment.listBalances("user_1")).resolves.toContainEqual(expect.objectContaining({ featureId: "api_calls", used: 30 }));
    });

    it("check rejects a negative / non-integer quantity like track does", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), currentPeriodStart: 1000 });

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, entitlements, store });

        await payment.track({ featureId: "api_calls", quantity: 150, referenceId: "user_1" });

        // Over the cap, a negative `need` made `balance >= need` true.
        await expect(payment.check({ featureId: "api_calls", quantity: -100, referenceId: "user_1" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        await expect(payment.check({ featureId: "api_calls", quantity: 0.5, referenceId: "user_1" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("namespaces a caller's track key per reference, so one tenant cannot claim another's", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const payment = createPayment({ adapter: fakeAdapter({ reportUsage: undefined }), authorize: () => true, store });

        await expect(payment.track({ featureId: "api_calls", idempotencyKey: "k1", quantity: 5, referenceId: "user_a" })).resolves.toMatchObject({
            recorded: true,
        });
        await expect(payment.track({ featureId: "api_calls", idempotencyKey: "k1", quantity: 7, referenceId: "user_b" })).resolves.toMatchObject({
            recorded: true,
        });
        await expect(store.sumUsage("user_b", "api_calls", 0)).resolves.toBe(7);
    });

    it("namespaces a caller's checkout key per reference before it reaches the provider", async () => {
        expect.assertions(2);

        const keys: string[] = [];
        const payment = createPayment({
            adapter: fakeAdapter({
                createCheckout: async (input) => {
                    keys.push(input.idempotencyKey ?? "");

                    return { id: "cs_1", provider: "stripe", url: "https://pay.test" };
                },
            }),
            authorize: () => true,
            store: new MemoryPaymentStore(),
        });
        const checkout = { idempotencyKey: "k1", mode: "payment", priceId: "price_1", successUrl: "https://x/ok" } as const;

        await payment.createCheckout({ ...checkout, referenceId: "user_a" });
        await payment.createCheckout({ ...checkout, referenceId: "user_b" });

        expect(keys[0]).not.toBe("k1");
        expect(keys[0]).not.toBe(keys[1]);
    });

    it("keys a subscription cancel by mode and by the row's version", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const keys: string[] = [];
        const adapter = fakeAdapter({
            cancelSubscription: async (id, cancelOptions) => {
                keys.push(cancelOptions?.idempotencyKey ?? "");

                return { ...subscription("user_1", "active"), cancelAtPeriodEnd: true, id };
            },
        });
        const payment = createPayment({ adapter, ...owned, store });

        await store.upsertSubscription(subscription("user_1", "active"));
        await payment.cancelSubscription("sub_1", { atPeriodEnd: true });
        await store.upsertSubscription(subscription("user_1", "active"));
        await payment.cancelSubscription("sub_1");
        // Resumed (a later write moved `updatedAt`), then cancelled at period end again.
        await store.upsertSubscription({ ...subscription("user_1", "active"), updatedAt: 50 });
        await payment.cancelSubscription("sub_1", { atPeriodEnd: true });

        expect(keys[0]).not.toBe(keys[1]);
        expect(keys[0]).not.toBe(keys[2]);
        expect(keys[0]).toBe(await derivedIdempotencyKey("cancel_subscription", "stripe", "sub_1", "period_end", 0));
    });

    it("returns a subscription already in the requested end state without calling the provider", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        let calls = 0;
        const adapter = fakeAdapter({
            cancelSubscription: async (id, cancelOptions) => {
                calls += 1;

                return cancelOptions?.atPeriodEnd
                    ? { ...subscription("user_1", "active"), cancelAtPeriodEnd: true, id, updatedAt: 10 }
                    : { ...subscription("user_1", "canceled"), id, updatedAt: 20 };
            },
        });
        const payment = createPayment({ adapter, ...owned, store });

        await store.upsertSubscription(subscription("user_1", "active"));
        await payment.cancelSubscription("sub_1", { atPeriodEnd: true });
        // A client retry after the first cancel succeeded: the row's `updatedAt` moved, so a new key.
        await payment.cancelSubscription("sub_1", { atPeriodEnd: true });

        expect(calls).toBe(1);

        await payment.cancelSubscription("sub_1");

        await expect(payment.cancelSubscription("sub_1")).resolves.toMatchObject({ state: "canceled" });

        expect(calls).toBe(2);
    });

    it("books a refund onto the row as it is after the provider call, keeping a concurrent refund", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(paymentSession("user_1"));

        const adapter = fakeAdapter({
            identifier: "stripe",
            refundPayment: async (input) => {
                // A second refund of 30 lands while the provider is answering this one.
                await store.upsertPaymentSession({ ...paymentSession("user_1"), refundedAmount: money(30, "USD"), state: "partially_refunded" });

                return { ...paymentSession("user_1"), refundedAmount: input.amount ?? money(1000, "USD"), refundId: `re_${String(input.amount?.minorUnits)}` };
            },
        });
        const payment = createPayment({ adapter, ...owned, store });

        await payment.refundPayment({ amount: money(40, "USD"), sessionId: "pi_1" });

        const stored = await store.getPaymentSession("stripe", "pi_1");

        expect(stored?.refundedAmount.minorUnits).toBe(70n);
        expect(stored?.state).toBe("partially_refunded");
    });

    it("takes an absolute provider's cumulative total instead of adding to a row its webhook already booked", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession(paymentSession("user_1"));

        const adapter = fakeAdapter({
            refundPayment: async () => {
                // `charge.refunded` (cumulative 30, THIS refund) lands mid-call.
                await store.upsertPaymentSession({ ...paymentSession("user_1"), refundedAmount: money(30, "USD"), state: "partially_refunded" });

                return { ...paymentSession("user_1"), refundedTotal: money(30, "USD"), refundId: "re_1" };
            },
        });
        const payment = createPayment({ adapter, ...owned, store });

        await payment.refundPayment({ amount: money(30, "USD"), sessionId: "pi_1" });

        await expect(store.getPaymentSession("stripe", "pi_1")).resolves.toMatchObject({ refundedAmount: money(30, "USD") });
    });

    it("adds the row's lost dispute to an absolute provider's cumulative refund total", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertPaymentSession({
            ...paymentSession("user_1"),
            disputedAmount: money(300, "USD"),
            refundedAmount: money(300, "USD"),
            state: "partially_refunded",
        });

        const adapter = fakeAdapter({
            refundPayment: async () => {
                // Stripe's `amount_refunded` counts this refund of 200 and no dispute.
                return { ...paymentSession("user_1"), refundedAmount: money(200, "USD"), refundedTotal: money(200, "USD"), refundId: "re_1" };
            },
        });
        const payment = createPayment({ adapter, ...owned, store });

        await payment.refundPayment({ amount: money(200, "USD"), sessionId: "pi_1" });

        const stored = await store.getPaymentSession("stripe", "pi_1");

        expect(stored?.refundedAmount.minorUnits).toBe(500n);
        expect(stored?.disputedAmount?.minorUnits).toBe(300n);
    });

    it("acknowledges a stale subscription event with 200 and leaves the row alone", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, store });
        const deliver = async (action: Partial<WebhookAction>): Promise<Response> =>
            payment.handleWebhook(
                new Request("https://x/webhook", {
                    body: JSON.stringify({ provider: "stripe", referenceId: "user_1", subscriptionId: "sub_1", ...action }),
                    method: "POST",
                }),
            );

        await deliver({ eventId: "e1", occurredAt: 1000, type: "subscription.active" });
        await deliver({ eventId: "e2", occurredAt: 3000, type: "subscription.past_due" });

        // The earlier `active`, redelivered after a 5xx.
        const response = await deliver({ eventId: "e3", occurredAt: 2000, type: "subscription.active" });

        expect(response.status).toBe(200);
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "past_due" });
    });
});

describe("createPayment — getSubscriptionStatus", () => {
    it("answers an unknown id and another caller's subscription with the same NOT_FOUND, without calling the provider", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_2", "active"));

        const getSubscriptionStatus = vi.fn<PaymentAdapter["getSubscriptionStatus"]>(fakeAdapter().getSubscriptionStatus);
        const payment = createPayment({
            adapter: fakeAdapter({ getSubscriptionStatus }),
            authorize: (referenceId) => referenceId === "user_1",
            store,
        });

        await expect(payment.getSubscriptionStatus("sub_1")).rejects.toMatchObject({
            code: "NOT_FOUND",
            message: `subscription "sub_1" not found`,
        });
        await expect(payment.getSubscriptionStatus("sub_absent")).rejects.toMatchObject({ code: "NOT_FOUND" });
        expect(getSubscriptionStatus).not.toHaveBeenCalled();
    });

    it("returns the provider's current state on the stored owner and leaves the stored row as it was", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // A status read that does not echo the owner's metadata must not hand the caller an orphaned row.
        const payment = createPayment({
            adapter: fakeAdapter({ getSubscriptionStatus: async () => subscription("", "canceled") }),
            authorize: (referenceId) => referenceId === "user_1",
            store,
        });

        await expect(payment.getSubscriptionStatus("sub_1")).resolves.toMatchObject({
            id: "sub_1",
            referenceId: "user_1",
            state: "canceled",
        });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "active" });
    });

    it("raises the provider's read error rather than answering from the store", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        const payment = createPayment({
            adapter: fakeAdapter({ getSubscriptionStatus: () => Promise.reject(new Error("provider read unavailable")) }),
            authorize: (referenceId) => referenceId === "user_1",
            store,
        });

        await expect(payment.getSubscriptionStatus("sub_1")).rejects.toThrow("provider read unavailable");
    });

    it("is authorized by a scoped facade's own check, not the default owner rule", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_2", "active"));

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => false, store });

        await expect(payment.scoped((referenceId) => referenceId === "user_2").getSubscriptionStatus("sub_1")).resolves.toMatchObject({
            id: "sub_1",
        });
        await expect(payment.getSubscriptionStatus("sub_1")).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
});

describe("createPayment — updateSubscription / resumeSubscription", () => {
    it("answers an unknown id and another caller's subscription with the same NOT_FOUND, without calling the provider", async () => {
        expect.assertions(6);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_2", "active"));

        const updateSubscription = vi.fn<PaymentAdapter["updateSubscription"]>(fakeAdapter().updateSubscription);
        const resumeSubscription = vi.fn<PaymentAdapter["resumeSubscription"]>(fakeAdapter().resumeSubscription);
        const payment = createPayment({
            adapter: fakeAdapter({ resumeSubscription, updateSubscription }),
            authorize: (referenceId) => referenceId === "user_1",
            store,
        });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toMatchObject({
            code: "NOT_FOUND",
            message: `subscription "sub_1" not found`,
        });
        await expect(payment.resumeSubscription("sub_absent")).rejects.toMatchObject({
            code: "NOT_FOUND",
            message: `subscription "sub_absent" not found`,
        });
        expect(updateSubscription).not.toHaveBeenCalled();
        expect(resumeSubscription).not.toHaveBeenCalled();
        await expect(payment.updateSubscription("sub_absent", { priceId: "price_2" })).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(payment.resumeSubscription("sub_1")).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("changes the owner's plan through the provider and stores the answer", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // The provider's current state is what the row is settled to, so the status read reports the new plan.
        const adapter = fakeAdapter({
            getSubscriptionStatus: async (id) => {
                return { ...subscription("user_1", "active"), id, priceId: "price_2" };
            },
            updateSubscription: async (id, patch) => {
                return { ...subscription("user_1", "active"), id, priceId: patch.priceId ?? "price_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).resolves.toMatchObject({ priceId: "price_2" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ priceId: "price_2" });
    });

    it("forwards no idempotency key without a caller key, and a namespaced one with it", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        const received: (string | undefined)[] = [];
        const adapter = fakeAdapter({
            resumeSubscription: async (id, options) => {
                received.push(options?.idempotencyKey);

                return { ...subscription("user_1", "active"), id };
            },
            updateSubscription: async (id, patch) => {
                received.push(patch.idempotencyKey);

                return { ...subscription("user_1", "active"), id };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.updateSubscription("sub_1", { priceId: "price_2" });
        await payment.resumeSubscription("sub_1");
        await payment.updateSubscription("sub_1", { idempotencyKey: "k1", priceId: "price_2" });
        await payment.resumeSubscription("sub_1", { idempotencyKey: "k1" });

        expect(received[0]).toBeUndefined();
        expect(received[1]).toBeUndefined();
        expect(received[2]).toBe(await derivedIdempotencyKey("update_subscription", "stripe", "sub_1", "k1"));
        expect(received[3]).toBe(await derivedIdempotencyKey("resume_subscription", "stripe", "sub_1", "k1"));
    });

    it("refuses an invalid seat count before the provider is called", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        const updateSubscription = vi.fn<PaymentAdapter["updateSubscription"]>(fakeAdapter().updateSubscription);
        const payment = createPayment({
            adapter: fakeAdapter({ updateSubscription }),
            authorize: (referenceId) => referenceId === "user_1",
            store,
        });

        await expect(payment.updateSubscription("sub_1", { quantity: -1 })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        expect(updateSubscription).not.toHaveBeenCalled();
    });

    it("undoes a period-end cancel with resume, and a later period-end cancel is sent to the provider again", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        const cancelSubscription = vi.fn<PaymentAdapter["cancelSubscription"]>(async (id, options) => {
            return { ...subscription("user_1", "active"), cancelAtPeriodEnd: options?.atPeriodEnd === true, id };
        });
        const adapter = fakeAdapter({
            cancelSubscription,
            resumeSubscription: async (id) => {
                return { ...subscription("user_1", "active"), cancelAtPeriodEnd: false, id };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.cancelSubscription("sub_1", { atPeriodEnd: true });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ cancelAtPeriodEnd: true });

        await payment.resumeSubscription("sub_1");

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ cancelAtPeriodEnd: false });

        await payment.cancelSubscription("sub_1", { atPeriodEnd: true });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ cancelAtPeriodEnd: true });
        expect(cancelSubscription).toHaveBeenCalledTimes(2);
    });

    it("refuses a resume the single-subscription policy blocks before the provider is called", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const observer = vi.fn<PaymentObserver>();
        const resumeSubscription = vi.fn<PaymentAdapter["resumeSubscription"]>(async (id) => {
            return { ...subscription("user_1", "active"), id };
        });

        await store.upsertSubscription({ ...subscription("user_1", "active"), id: "sub_2" });
        await store.upsertSubscription(subscription("user_1", "paused"));

        const payment = createPayment({
            adapter: fakeAdapter({ resumeSubscription }),
            authorize: (referenceId) => referenceId === "user_1",
            observability: observer,
            singleSubscriptionPerReference: true,
            store,
        });

        await expect(payment.resumeSubscription("sub_1")).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        expect(resumeSubscription).not.toHaveBeenCalled();
        expect(observer).toHaveBeenCalledWith(expect.objectContaining({ subscriptionId: "sub_1", type: "subscription.duplicate" }));
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "paused" });
    });

    it("lets a resume of a row that already grants access through, since it adds no access", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), id: "sub_2" });
        await store.upsertSubscription(subscription("user_1", "active"));

        const resumeSubscription = vi.fn<PaymentAdapter["resumeSubscription"]>(async (id) => {
            return { ...subscription("user_1", "active"), id };
        });
        const payment = createPayment({
            adapter: fakeAdapter({ resumeSubscription }),
            authorize: (referenceId) => referenceId === "user_1",
            singleSubscriptionPerReference: true,
            store,
        });

        await expect(payment.resumeSubscription("sub_1")).resolves.toMatchObject({ id: "sub_1", state: "active" });
        expect(resumeSubscription).toHaveBeenCalledTimes(1);
    });

    it("records a provider plan change that moves to a new id, and retires the old row", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // Autumn names a plan change by its new `customer::product` id, so no row exists under the old revision's id.
        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async (_id, patch) => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: patch.priceId ?? "price_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).resolves.toMatchObject({ id: "sub_2", priceId: "price_2" });
        await expect(store.getSubscription("stripe", "sub_2")).resolves.toMatchObject({ priceId: "price_2", state: "active" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "canceled" });
    });

    it("refuses a keyed plan change retried under a key already claimed, without calling the provider again", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        const updateSubscription = vi.fn<PaymentAdapter["updateSubscription"]>(async (id, patch) => {
            return {
                ...subscription("user_1", "active"),
                id,
                priceId: patch.priceId ?? "price_1",
            };
        });
        const payment = createPayment({
            adapter: fakeAdapter({ updateSubscription }),
            authorize: (referenceId) => referenceId === "user_1",
            store,
        });

        await payment.updateSubscription("sub_1", { idempotencyKey: "change-1", priceId: "price_2" });

        await expect(payment.updateSubscription("sub_1", { idempotencyKey: "change-1", priceId: "price_2" })).rejects.toMatchObject({
            code: "INVALID_TRANSITION",
        });
        expect(updateSubscription).toHaveBeenCalledTimes(1);
    });

    it("does not call the provider again under a key whose first attempt failed, since its outcome is unknown", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "paused"));

        const resumeSubscription = vi.fn<PaymentAdapter["resumeSubscription"]>(async () => {
            throw new Error("provider timed out");
        });
        const payment = createPayment({
            adapter: fakeAdapter({ resumeSubscription }),
            authorize: (referenceId) => referenceId === "user_1",
            store,
        });

        await expect(payment.resumeSubscription("sub_1", { idempotencyKey: "resume-1" })).rejects.toThrow("provider timed out");
        await expect(payment.resumeSubscription("sub_1", { idempotencyKey: "resume-1" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        expect(resumeSubscription).toHaveBeenCalledTimes(1);
    });

    it("releases the key when the adapter refuses the change before sending it, so a corrected retry goes through", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        const updateSubscription = vi
            .fn<PaymentAdapter["updateSubscription"]>()
            .mockRejectedValueOnce(new LunoraPaymentError("VALIDATION_ERROR", "plan and seats cannot change in one update"))
            .mockImplementation(async (id) => {
                return { ...subscription("user_1", "active"), id, priceId: "price_2" };
            });
        const getSubscriptionStatus = async (id: string): Promise<Subscription> => {
            return { ...subscription("user_1", "active"), id, priceId: "price_2" };
        };
        const payment = createPayment({
            adapter: fakeAdapter({ getSubscriptionStatus, updateSubscription }),
            authorize: (referenceId) => referenceId === "user_1",
            store,
        });

        await expect(payment.updateSubscription("sub_1", { idempotencyKey: "change-1", priceId: "price_2", quantity: 3 })).rejects.toMatchObject({
            code: "VALIDATION_ERROR",
        });
        await expect(payment.updateSubscription("sub_1", { idempotencyKey: "change-1", priceId: "price_2" })).resolves.toMatchObject({ priceId: "price_2" });
        expect(updateSubscription).toHaveBeenCalledTimes(2);
    });

    it("forwards unkeyed plan changes each time, since they are new requests", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        const updateSubscription = vi.fn<PaymentAdapter["updateSubscription"]>(async (id) => {
            return { ...subscription("user_1", "active"), id };
        });
        const payment = createPayment({
            adapter: fakeAdapter({ updateSubscription }),
            authorize: (referenceId) => referenceId === "user_1",
            store,
        });

        await payment.updateSubscription("sub_1", { priceId: "price_2" });
        await payment.updateSubscription("sub_1", { priceId: "price_2" });

        expect(updateSubscription).toHaveBeenCalledTimes(2);
    });

    it("gives a moved subscription the creation date of the plan it lands on, not the one it left", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), createdAt: 100 });

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), createdAt: 500, id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async () => {
                return { ...subscription("user_1", "active"), createdAt: 500, id: "sub_2", priceId: "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).resolves.toMatchObject({ createdAt: 500, id: "sub_2" });
        await expect(store.getSubscription("stripe", "sub_2")).resolves.toMatchObject({ createdAt: 500, referenceId: "user_1" });
    });

    it("returns to a plan whose row an earlier change canceled, replacing that row", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));
        await store.upsertSubscription({ ...subscription("user_1", "canceled"), id: "sub_2", priceId: "price_2" });

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async (_id, patch) => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: patch.priceId ?? "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).resolves.toMatchObject({ id: "sub_2", state: "active" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "canceled" });
    });

    it("keeps the old plan active when a downgrade lands the new one paused", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "paused"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async (_id, patch) => {
                return { ...subscription("user_1", "paused"), id: "sub_2", priceId: patch.priceId ?? "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.updateSubscription("sub_1", { priceId: "price_2" });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "active" });
        await expect(store.getSubscription("stripe", "sub_2")).resolves.toMatchObject({ state: "paused" });
    });

    it("refuses a plan change whose destination a webhook wrote while the provider's state was read", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // The provider's state is read after a webhook wrote the destination, so the snapshot is older than the row.
        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                await store.upsertSubscription({ ...subscription("user_1", "active"), id: "sub_2", priceId: "price_webhook" });

                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async (_id, patch) => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: patch.priceId ?? "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        await expect(store.getSubscription("stripe", "sub_2")).resolves.toMatchObject({ priceId: "price_webhook" });
    });

    it("records the provider's answer when reading its current state fails, so a completed change is not lost", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        const adapter = fakeAdapter({
            getSubscriptionStatus: () => Promise.reject(new Error("provider read unavailable")),
            updateSubscription: async (id, patch) => {
                return { ...subscription("user_1", "active"), id, priceId: patch.priceId ?? "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.updateSubscription("sub_1", { priceId: "price_2" });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ priceId: "price_2" });
    });

    it("settles the row to the provider's current state, not a replayed answer", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // The retry comes back as the first call's cached answer (price_2) while the provider already sits on price_3.
        const adapter = fakeAdapter({
            getSubscriptionStatus: async (id) => {
                return { ...subscription("user_1", "active"), id, priceId: "price_3" };
            },
            updateSubscription: async (id) => {
                return { ...subscription("user_1", "active"), id, priceId: "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.updateSubscription("sub_1", { priceId: "price_2" });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ priceId: "price_3" });
    });

    it("refuses an empty plan id, a seat cut to zero, and a row with no owner", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));
        await store.upsertSubscription({ ...subscription("", "active"), id: "sub_orphan" });

        const updateSubscription = vi.fn<PaymentAdapter["updateSubscription"]>(fakeAdapter().updateSubscription);
        // An application authorizer that accepts a blank reference: the ownerless row must still be refused on its own.
        const payment = createPayment({
            adapter: fakeAdapter({ updateSubscription }),
            authorize: () => true,
            store,
        });

        await expect(payment.updateSubscription("sub_1", { priceId: "  " })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        await expect(payment.updateSubscription("sub_1", { quantity: 0 })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        await expect(payment.updateSubscription("sub_orphan", { priceId: "price_2" })).rejects.toMatchObject({ code: "NOT_FOUND" });
        expect(updateSubscription).not.toHaveBeenCalled();
    });

    it("gives the old plan back when the new row's write fails outright, and surfaces the error", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // The store fails the destination write itself, not a guard: the old row was already retired by then.
        const failing = Object.assign(Object.create(store) as object, {
            upsertSubscription: (record: Subscription, guard?: RevisionGuard) => {
                if (record.id === "sub_2") {
                    return Promise.reject(new Error("database unavailable"));
                }

                return store.upsertSubscription(record, guard);
            },
        }) as PaymentStore;

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async (_id, patch) => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: patch.priceId ?? "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: failing });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toThrow("database unavailable");
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "active" });
    });

    it("reports a reconcile error, not the storage error, when a storage fault leaves no plan granting after a move", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // The move retires the old row and writes the new one, then the counter bump fails, so the policy steps the new row
        // back. That step back is this call's own write, so the rollback cannot restore the old row over it.
        store.bumpReferenceRevision = () => Promise.reject(new Error("storage unavailable"));

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", singleSubscriptionPerReference: true, store });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toMatchObject({
            code: "INVALID_TRANSITION",
            message: expect.stringContaining("reconcile it"),
        });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "canceled" });
        await expect(store.getSubscription("stripe", "sub_2")).resolves.toMatchObject({ state: "paused" });
    });

    it("reports a reconcile error when a webhook moves the retired row before the restore lands", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // The new row's write fails, and a webhook writes the retired row between the rollback's read and its guarded write.
        const failing = Object.assign(Object.create(store) as object, {
            upsertSubscription: async (record: Subscription, guard?: RevisionGuard) => {
                if (record.id === "sub_2") {
                    throw new Error("database unavailable");
                }

                if (record.id === "sub_1" && record.state === "active") {
                    await store.upsertSubscription({ ...subscription("user_1", "canceled"), updatedAt: 5 });
                }

                return store.upsertSubscription(record, guard);
            },
        }) as PaymentStore;

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: failing });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toMatchObject({
            code: "INVALID_TRANSITION",
            message: expect.stringContaining("reconcile it"),
        });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "canceled", updatedAt: 5 });
    });

    it("reports a failed restore with both failures, so the subscription can be reconciled", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // The new row's write fails, and the restore of the old row fails too.
        let oldRowWrites = 0;
        const failing = Object.assign(Object.create(store) as object, {
            upsertSubscription: (record: Subscription, guard?: RevisionGuard) => {
                if (record.id === "sub_2") {
                    return Promise.reject(new Error("database unavailable"));
                }

                if (record.id === "sub_1") {
                    oldRowWrites += 1;

                    if (oldRowWrites > 1) {
                        return Promise.reject(new Error("restore unavailable"));
                    }
                }

                return store.upsertSubscription(record, guard);
            },
        }) as PaymentStore;

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async (_id, patch) => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: patch.priceId ?? "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: failing });

        const failure = await payment.updateSubscription("sub_1", { priceId: "price_2" }).catch((error: unknown) => error);

        expect(failure).toMatchObject({ code: "INVALID_TRANSITION" });
        // The message goes to the caller, so it names neither storage failure; both are kept on the cause for the operator.
        expect((failure as Error).message).not.toMatch(/database unavailable|restore unavailable/u);
        expect((failure as Error & { cause: { restoreError: Error; storeError: Error } }).cause).toMatchObject({
            restoreError: { message: "restore unavailable" },
            storeError: { message: "database unavailable" },
        });
    });

    it("keeps the stored add-on prices when a plan change's status read fails and the answer omits the price set", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), priceIds: ["price_1", "addon_1"] });

        // The change answers with the first page of items only (no full price set), and the follow-up status read fails.
        const adapter = fakeAdapter({
            getSubscriptionStatus: () => Promise.reject(new Error("provider read unavailable")),
            updateSubscription: async (id, patch) => {
                return { ...subscription("user_1", "active"), id, priceId: patch.priceId ?? "price_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.updateSubscription("sub_1", { priceId: "price_2" });

        const stored = await store.getSubscription("stripe", "sub_1");

        expect(stored).toMatchObject({ priceId: "price_2" });
        expect(stored?.priceIds).toStrictEqual(["price_2", "addon_1"]);
    });

    it("keeps the stored seat count when a plan change's status read fails and the answer reports one seat", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), quantity: 5 });

        // The upgrade answer omits item units, which the adapter maps to one, and the follow-up status read fails.
        const adapter = fakeAdapter({
            getSubscriptionStatus: () => Promise.reject(new Error("provider read unavailable")),
            updateSubscription: async (id, patch) => {
                return { ...subscription("user_1", "active"), id, priceId: patch.priceId ?? "price_1", quantity: 1 };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await payment.updateSubscription("sub_1", { priceId: "price_2" });

        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ priceId: "price_2", quantity: 5 });
    });

    it("refuses to resume or change a canceled subscription without calling the provider", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "canceled"));

        const resumeSubscription = vi.fn<PaymentAdapter["resumeSubscription"]>();
        const updateSubscription = vi.fn<PaymentAdapter["updateSubscription"]>();
        const payment = createPayment({ adapter: fakeAdapter({ resumeSubscription, updateSubscription }), authorize: () => true, store });

        await expect(payment.resumeSubscription("sub_1")).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        expect([...resumeSubscription.mock.calls, ...updateSubscription.mock.calls]).toHaveLength(0);
    });

    it("records a resume as no longer cancelling even when the provider's status read still reports it", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), cancelAtPeriodEnd: true });

        // The uncancel landed, but the re-read derives the flag from a cancel timestamp that trails it.
        const adapter = fakeAdapter({
            getSubscriptionStatus: async (id) => {
                return { ...subscription("user_1", "active"), cancelAtPeriodEnd: true, id };
            },
            resumeSubscription: async (id) => {
                return { ...subscription("user_1", "active"), cancelAtPeriodEnd: false, id };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        await expect(payment.resumeSubscription("sub_1")).resolves.toMatchObject({ cancelAtPeriodEnd: false });
    });

    it("drops a webhook created before a plan change that arrives after it", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), lastEventAt: 1000 });

        const adapter = fakeAdapter({
            getSubscriptionStatus: async (id) => {
                return { ...subscription("user_1", "active"), id, priceId: "price_2" };
            },
            updateSubscription: async (id) => {
                return { ...subscription("user_1", "active"), id, priceId: "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });

        const requestedAt = Date.now();

        await payment.updateSubscription("sub_1", { priceId: "price_2" });

        // Redelivered after the change, but created two minutes before it was requested, and newer than the row's last event.
        const outcome = await applyWebhookAction(store, {
            eventId: "evt_late",
            occurredAt: requestedAt - 120_000,
            provider: "stripe",
            subscriptionId: "sub_1",
            type: "subscription.past_due",
        });

        expect(outcome).toStrictEqual({ applied: false, reason: "stale" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ priceId: "price_2", state: "active" });
    });

    it("applies a provider event created in the same second as a plan change", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription({ ...subscription("user_1", "active"), lastEventAt: 1000 });

        const adapter = fakeAdapter({
            getSubscriptionStatus: async (id) => {
                return { ...subscription("user_1", "active"), id, priceId: "price_2" };
            },
            updateSubscription: async (id) => {
                return { ...subscription("user_1", "active"), id, priceId: "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store });
        const requestedAt = Date.now();

        await payment.updateSubscription("sub_1", { priceId: "price_2" });

        // The proration charge failed right after the change; Stripe stamps the event in whole seconds, below the call time.
        const outcome = await applyWebhookAction(store, {
            eventId: "evt_past_due",
            occurredAt: Math.floor(requestedAt / 1000) * 1000,
            provider: "stripe",
            subscriptionId: "sub_1",
            type: "subscription.past_due",
        });

        expect(outcome).toMatchObject({ applied: true });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "past_due" });
    });

    it("leaves the old plan retired when the provider's event wrote the new plan as canceled during the change", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // The new plan's cancellation webhook lands between the retire and the guarded destination write.
        const racing = Object.assign(Object.create(store) as object, {
            upsertSubscription: async (record: Subscription, guard?: RevisionGuard) => {
                if (record.id === "sub_2" && guard !== undefined) {
                    await store.upsertSubscription({ ...subscription("user_1", "canceled"), id: "sub_2" });
                }

                return store.upsertSubscription(record, guard);
            },
        }) as PaymentStore;

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: racing });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "canceled" });
    });

    it("refuses the plan change, and writes no new row, when the old plan changed before it could be retired", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // A webhook writes the old row between the facade's read and its retire. The store's own revision guard then
        // refuses the retire, because the facade's revision is stale.
        let webhookWritten = false;
        const racing = Object.assign(Object.create(store) as object, {
            upsertSubscription: async (record: Subscription, guard?: RevisionGuard) => {
                if (record.id === "sub_1" && guard !== undefined && !webhookWritten) {
                    webhookWritten = true;
                    await store.upsertSubscription({ ...subscription("user_1", "active"), priceId: "price_webhook" });
                }

                return store.upsertSubscription(record, guard);
            },
        }) as PaymentStore;

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async (_id, patch) => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: patch.priceId ?? "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: racing });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        await expect(store.getSubscription("stripe", "sub_2")).resolves.toBeUndefined();
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "active" });
    });

    it("does not give the old plan back when the destination was made to grant access during the race", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // A webhook activates the destination between the target lookup and the write, so the provider's answer is refused.
        const racing = Object.assign(Object.create(store) as object, {
            upsertSubscription: async (record: Subscription, guard?: RevisionGuard) => {
                if (record.id === "sub_2") {
                    await store.upsertSubscription({ ...subscription("user_1", "active"), id: "sub_2" });

                    return false;
                }

                return store.upsertSubscription(record, guard);
            },
        }) as PaymentStore;

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async (_id, patch) => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: patch.priceId ?? "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: racing });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "canceled" });
        await expect(store.getSubscription("stripe", "sub_2")).resolves.toMatchObject({ state: "active" });
    });

    it("gives the old plan back when the new row cannot be stored, instead of leaving the subscription with no access", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // A paused row for the destination appears between the target lookup and the write, so the provider's active
        // answer for it is refused by the revision guard.
        const racing = Object.assign(Object.create(store) as object, {
            upsertSubscription: (record: Subscription, guard?: RevisionGuard) => {
                if (record.id === "sub_2") {
                    return Promise.resolve(false);
                }

                return store.upsertSubscription(record, guard);
            },
        }) as PaymentStore;

        const adapter = fakeAdapter({
            getSubscriptionStatus: async () => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: "price_2" };
            },
            updateSubscription: async (_id, patch) => {
                return { ...subscription("user_1", "active"), id: "sub_2", priceId: patch.priceId ?? "price_2" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: racing });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ state: "active" });
        await expect(store.getSubscription("stripe", "sub_2")).resolves.toBeUndefined();
    });

    it("raises a conflict when a webhook moves the row during the provider call, and keeps the stored plan", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();

        await store.upsertSubscription(subscription("user_1", "active"));

        // Every guarded write loses a race, so the provider's answer cannot be recorded over the moved row.
        const racing = Object.assign(Object.create(store) as object, {
            upsertSubscription: (record: Subscription, guard?: RevisionGuard) => {
                if (guard !== undefined) {
                    return Promise.resolve(false);
                }

                return store.upsertSubscription(record, guard);
            },
        }) as PaymentStore;

        const adapter = fakeAdapter({
            updateSubscription: async (id, patch) => {
                return { ...subscription("user_1", "active"), id, priceId: patch.priceId ?? "price_1" };
            },
        });
        const payment = createPayment({ adapter, authorize: (referenceId) => referenceId === "user_1", store: racing });

        await expect(payment.updateSubscription("sub_1", { priceId: "price_2" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
        await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ priceId: "price_1" });
    });
});

describe("createPayment — provider info", () => {
    it("exposes the configured provider's identifier and capabilities", () => {
        expect.assertions(1);

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, store: new MemoryPaymentStore() });

        expect(payment.provider).toStrictEqual({
            capabilities: { checkoutExpiry: true, merchantOfRecord: false, portal: true, referenceSource: "metadata", usageMetering: true },
            identifier: "stripe",
        });
    });

    it("does not hand out the adapter", () => {
        expect.assertions(4);

        const adapter = fakeAdapter();
        const payment = createPayment({ adapter, authorize: () => true, store: new MemoryPaymentStore() });

        expect("adapter" in payment).toBe(false);
        expect(Object.values(payment)).not.toContain(adapter);
        expect(payment.provider.capabilities).not.toBe(adapter.capabilities);
        expect(Object.values(payment.provider).some((value) => typeof value === "function")).toBe(false);
    });

    it("copies only the declared capability fields, so an operation on the adapter's capabilities is not reachable", () => {
        expect.assertions(2);

        const capabilities = {
            affiliateCode: true,
            checkoutExpiry: true,
            merchantOfRecord: false,
            portal: true,
            referenceSource: "metadata",
            refundAll: () => "refunded",
            usageMetering: true,
        } as const;
        const payment = createPayment({
            adapter: fakeAdapter({ capabilities }),
            authorize: () => true,
            store: new MemoryPaymentStore(),
        });

        expect("refundAll" in payment.provider.capabilities).toBe(false);
        expect(new Set(Object.keys(payment.provider.capabilities))).toStrictEqual(
            new Set(["affiliateCode", "checkoutExpiry", "merchantOfRecord", "portal", "referenceSource", "usageMetering"]),
        );
    });

    it("is frozen, and changing it does not change what the facade does", async () => {
        expect.assertions(4);

        const payment = createPayment({ adapter: fakeAdapter(), authorize: () => true, store: new MemoryPaymentStore() });

        expect(Object.isFrozen(payment.provider)).toBe(true);
        expect(Object.isFrozen(payment.provider.capabilities)).toBe(true);
        expect(() => {
            (payment.provider.capabilities as { checkoutExpiry?: boolean }).checkoutExpiry = false;
        }).toThrow(TypeError);

        // The facade reads the adapter, not the copy, so the expiry it refuses or allows is unchanged.
        await expect(
            payment.createCheckout({
                cancelUrl: "https://x/cancel",
                expiresAt: Date.now() + 60_000,
                mode: "payment",
                priceId: "price_1",
                referenceId: "user_1",
                successUrl: "https://x/ok",
            }),
        ).resolves.toMatchObject({ id: "cs_1" });
    });
});
