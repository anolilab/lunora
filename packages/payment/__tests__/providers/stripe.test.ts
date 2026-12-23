import type { Stripe } from "stripe";
import { describe, expect, it, vi } from "vitest";

import { recordCheckoutToken } from "../../src/attribution";
import { LunoraPaymentError } from "../../src/errors";
import { money } from "../../src/money";
import type { StripeClientLike } from "../../src/providers/stripe";
import { createStripeAdapter } from "../../src/providers/stripe";
import { MemoryPaymentStore } from "../../src/store";
import applyWebhookAction from "../../src/sync";

interface RecordedCall {
    args: unknown[];
    name: string;
}

/** A non-empty `stripe-signature` header — the fake `constructEventAsync` only checks for presence. */
const webhookHeaders = { get: (name: string): null | string => (name === "stripe-signature" ? "t=1,v1=sig" : null) };

/**
 * A structural fake cast to the real `Stripe` type. `webhooks.constructEventAsync` stands in for the
 * SDK's signature verification: it throws when the signature header is empty, else parses the body.
 */
const makeClient = (calls: RecordedCall[]): Stripe =>
    ({
        billing: {
            meterEvents: {
                create: async (parameters: Record<string, unknown>, options?: { idempotencyKey?: string }) => {
                    calls.push({ args: [parameters, options], name: "meterEvent" });

                    return { identifier: "mev_1" };
                },
            },
        },
        billingPortal: {
            sessions: {
                create: async (parameters: Record<string, unknown>) => {
                    calls.push({ args: [parameters], name: "portal" });

                    return { url: "https://portal.test" };
                },
            },
        },
        checkout: {
            sessions: {
                create: async (parameters: Record<string, unknown>, options?: { idempotencyKey?: string }) => {
                    calls.push({ args: [parameters, options], name: "checkout" });

                    return { id: "cs_1", url: "https://checkout.test" };
                },
                retrieve: async (id: string) => {
                    return { id, status: "open", url: "https://checkout.test" };
                },
            },
        },
        customers: {
            create: async (parameters: Record<string, unknown>, options?: { idempotencyKey?: string }) => {
                calls.push({ args: [parameters, options], name: "customer" });

                return { email: "a@b.test", id: "cus_1" };
            },
        },
        paymentIntents: {
            cancel: async (id: string) => {
                return { amount: 1000, currency: "usd", id, status: "canceled" };
            },
            capture: async (id: string, parameters?: unknown, options?: unknown) => {
                calls.push({ args: [id, parameters, options], name: "capture" });

                return { amount: 1000, amount_received: 1000, currency: "usd", id, status: "succeeded" };
            },
            retrieve: async (id: string) => {
                return { amount: 1000, amount_received: 1000, currency: "usd", id, status: "succeeded" };
            },
        },
        refunds: {
            create: async (parameters: Record<string, unknown>, options?: { idempotencyKey?: string }) => {
                calls.push({ args: [parameters, options], name: "refund" });

                return { id: "re_1", status: "succeeded" };
            },
        },
        subscriptions: {
            cancel: async (id: string, parameters?: unknown, options?: { idempotencyKey?: string }) => {
                calls.push({ args: [id, parameters, options], name: "sub.cancel" });

                return { id, metadata: { referenceId: "user_1" }, status: "canceled" };
            },
            retrieve: async (id: string) => {
                return { id, items: { data: [{ id: "si_1", price: { id: "price_1" }, quantity: 1 }] }, metadata: { referenceId: "user_1" }, status: "active" };
            },
            update: async (id: string, parameters?: unknown, options?: unknown) => {
                calls.push({ args: [id, parameters, options], name: "sub.update" });

                return { id, items: { data: [{ price: { id: "price_1" }, quantity: 2 }] }, metadata: { referenceId: "user_1" }, status: "active" };
            },
        },
        webhooks: {
            constructEventAsync: async (payload: string, signature: string) => {
                if (!signature) {
                    throw new Error("No signatures found matching the expected signature for payload");
                }

                return JSON.parse(payload) as unknown;
            },
        },
    }) as unknown as Stripe;

describe("stripe adapter", () => {
    it("loads the client on the first provider call, once, not at construction", async () => {
        expect.assertions(3);

        const client = vi.fn<() => Stripe>(() => makeClient([]));
        const adapter = createStripeAdapter({ client, webhookSecret: "whsec" });

        expect(client).not.toHaveBeenCalled();

        await Promise.all([
            adapter.createPortalSession({ customerId: "cus_1", referenceId: "user_1", returnUrl: "https://x" }),
            adapter.getPaymentStatus("pi_1"),
        ]);

        expect(client).toHaveBeenCalledTimes(1);

        await adapter.getPaymentStatus("pi_1");

        expect(client).toHaveBeenCalledTimes(1);
    });

    it("rejects with the loader's own error and retries the load on the next call", async () => {
        expect.assertions(3);

        const client = vi.fn<() => Promise<Stripe>>().mockRejectedValueOnce(new Error("Cannot find module 'stripe'"));

        client.mockResolvedValue(makeClient([]));

        const adapter = createStripeAdapter({ client, webhookSecret: "whsec" });

        await expect(adapter.getPaymentStatus("pi_1")).rejects.toThrow("Cannot find module 'stripe'");
        await expect(adapter.getPaymentStatus("pi_1")).resolves.toMatchObject({ provider: "stripe" });
        expect(client).toHaveBeenCalledTimes(2);
    });

    it("forwards an idempotency key and reference metadata on checkout", async () => {
        expect.assertions(3);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        const result = await adapter.createCheckout({
            checkoutToken: "tok_1",
            cancelUrl: "https://x/cancel",
            idempotencyKey: "checkout:stripe:user_1",
            mode: "subscription",
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });

        expect(result).toEqual({ id: "cs_1", provider: "stripe", url: "https://checkout.test" });

        const checkout = calls.find((call) => call.name === "checkout");

        expect((checkout?.args[1] as { idempotencyKey?: string }).idempotencyKey).toBe("checkout:stripe:user_1");
        expect((checkout?.args[0] as { metadata?: Record<string, string> }).metadata?.referenceId).toBe("user_1");
    });

    describe("checkout replay of a finished session", () => {
        const request = {
            cancelUrl: "https://x/cancel",
            checkoutToken: "tok_1",
            idempotencyKey: "checkout:stripe:user_1",
            mode: "subscription" as const,
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        };

        /**
         * A client whose `checkout.sessions.create` answers with the queued responses, in order.
         * `retrieve` reports each session's live status: the one in `current`, else the status it
         * was created with, since Stripe's idempotent replay returns the stored creation body.
         */
        const replayingClient = (
            calls: RecordedCall[],
            responses: { id: string; status?: string; url: string }[],
            current: Record<string, string> = {},
        ): Stripe => {
            const queue = [...responses];
            const created = new Map(responses.map((response) => [response.id, response]));

            return {
                checkout: {
                    sessions: {
                        create: async (parameters: Record<string, unknown>, options?: { idempotencyKey?: string }) => {
                            calls.push({ args: [parameters, options], name: "checkout" });

                            return queue.shift();
                        },
                        retrieve: async (id: string) => {
                            calls.push({ args: [id], name: "retrieve" });

                            const session = created.get(id);

                            return { ...session, status: current[id] ?? session?.status };
                        },
                    },
                },
            } as unknown as Stripe;
        };

        it("retries when a replayed session reads open but has since completed", async () => {
            expect.assertions(2);

            // The replay returns the stored creation body, which still says `open`.
            const calls: RecordedCall[] = [];
            const adapter = createStripeAdapter({
                client: () =>
                    replayingClient(
                        calls,
                        [
                            { id: "cs_old", status: "open", url: "https://checkout.test/old" },
                            { id: "cs_new", status: "open", url: "https://checkout.test/new" },
                        ],
                        { cs_old: "complete" },
                    ),
                webhookSecret: "whsec",
            });

            await expect(adapter.createCheckout(request)).resolves.toEqual({ id: "cs_new", provider: "stripe", url: "https://checkout.test/new" });
            expect((calls.filter((call) => call.name === "checkout")[1]?.args[1] as { idempotencyKey?: string }).idempotencyKey).toBe(
                "checkout:stripe:user_1:cs_old",
            );
        });

        it.each(["complete", "expired"])("retries once under a derived key when the replayed session is %s", async (status) => {
            expect.assertions(4);

            const calls: RecordedCall[] = [];
            const adapter = createStripeAdapter({
                client: () =>
                    replayingClient(calls, [
                        { id: "cs_old", status, url: "https://checkout.test/old" },
                        { id: "cs_new", status: "open", url: "https://checkout.test/new" },
                    ]),
                webhookSecret: "whsec",
            });

            const result = await adapter.createCheckout(request);

            expect(result).toEqual({ id: "cs_new", provider: "stripe", url: "https://checkout.test/new" });

            const checkouts = calls.filter((call) => call.name === "checkout");

            expect(checkouts).toHaveLength(2);
            expect((checkouts[1]?.args[1] as { idempotencyKey?: string }).idempotencyKey).toBe("checkout:stripe:user_1:cs_old");
            expect(checkouts[1]?.args[0]).toEqual(checkouts[0]?.args[0]);
        });

        it("returns an open session from a single call", async () => {
            expect.assertions(2);

            const calls: RecordedCall[] = [];
            const adapter = createStripeAdapter({
                client: () => replayingClient(calls, [{ id: "cs_1", status: "open", url: "https://checkout.test/1" }]),
                webhookSecret: "whsec",
            });

            await expect(adapter.createCheckout(request)).resolves.toEqual({ id: "cs_1", provider: "stripe", url: "https://checkout.test/1" });
            expect(calls.filter((call) => call.name === "checkout")).toHaveLength(1);
        });

        it("rejects with PROVIDER_ERROR when the retry also replays a finished session", async () => {
            expect.assertions(3);

            const calls: RecordedCall[] = [];
            const adapter = createStripeAdapter({
                client: () =>
                    replayingClient(calls, [
                        { id: "cs_old", status: "complete", url: "https://checkout.test/old" },
                        { id: "cs_older", status: "expired", url: "https://checkout.test/older" },
                    ]),
                webhookSecret: "whsec",
            });

            const failure = await adapter.createCheckout(request).catch((error: unknown) => error);

            expect(failure).toBeInstanceOf(LunoraPaymentError);
            expect(failure).toMatchObject({ code: "PROVIDER_ERROR" });
            expect(calls.filter((call) => call.name === "checkout")).toHaveLength(2);
        });

        it("does not retry a finished session when the request carries no idempotency key", async () => {
            expect.assertions(2);

            const calls: RecordedCall[] = [];
            const adapter = createStripeAdapter({
                client: () => replayingClient(calls, [{ id: "cs_old", status: "complete", url: "https://checkout.test/old" }]),
                webhookSecret: "whsec",
            });

            await expect(adapter.createCheckout({ ...request, idempotencyKey: undefined })).resolves.toMatchObject({ id: "cs_old" });
            expect(calls.filter((call) => call.name === "checkout")).toHaveLength(1);
        });
    });

    it("forwards a checkout expiry in the seconds Stripe takes, and none when unset", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });
        const request = { checkoutToken: "tok_1", mode: "subscription" as const, priceId: "price_1", referenceId: "user_1", successUrl: "https://x/ok" };

        await adapter.createCheckout({ ...request, expiresAt: 1_800_000_000_999 });
        await adapter.createCheckout(request);

        const sent = calls.filter((call) => call.name === "checkout").map((call) => (call.args[0] as { expires_at?: number }).expires_at);

        expect(sent[0]).toBe(1_800_000_000);
        expect(sent[1]).toBeUndefined();
    });

    it("never lets caller metadata override the framework referenceId on checkout", async () => {
        expect.assertions(1);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        await adapter.createCheckout({
            checkoutToken: "tok_1",
            cancelUrl: "https://x/cancel",
            metadata: { referenceId: "victim" },
            mode: "subscription",
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });

        const checkout = calls.find((call) => call.name === "checkout");

        // The framework's referenceId wins over the caller-supplied override.
        expect((checkout?.args[0] as { metadata?: Record<string, string> }).metadata?.referenceId).toBe("user_1");
    });

    it("pins the referenceId on the PaymentIntent of a payment-mode checkout (regression)", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        await adapter.createCheckout({
            checkoutToken: "tok_1",
            cancelUrl: "https://x/cancel",
            metadata: { order: "o_1", referenceId: "victim" },
            mode: "payment",
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });

        const parameters = calls.find((call) => call.name === "checkout")?.args[0] as { payment_intent_data?: { metadata?: Record<string, string> } };

        // `payment_intent.succeeded` can beat `checkout.session.completed`, and it reads the intent alone.
        expect(parameters.payment_intent_data?.metadata).toEqual({ checkoutToken: "tok_1", order: "o_1", referenceId: "user_1" });

        await adapter.createCheckout({
            checkoutToken: "tok_1",
            cancelUrl: "https://x/cancel",
            mode: "subscription",
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });

        expect((calls.at(-1)?.args[0] as { payment_intent_data?: unknown }).payment_intent_data).toBeUndefined();
    });

    it("maps a captured intent to a payment session", async () => {
        expect.assertions(2);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const session = await adapter.capturePayment({ sessionId: "pi_1" });

        expect(session.state).toBe("captured");
        expect(session.capturedAmount.minorUnits).toBe(1000n);
    });

    it("normalizes a verified payment_intent.succeeded webhook", async () => {
        expect.assertions(5);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const event = {
            created: 1_700_000_000,
            data: { object: { amount: 2000, amount_received: 2000, currency: "usd", customer: "cus_1", id: "pi_1", metadata: { referenceId: "user_1" } } },
            id: "evt_1",
            type: "payment_intent.succeeded",
        };
        const action = await adapter.parseWebhook({ headers: webhookHeaders, payload: JSON.stringify(event) });

        // `event.created` is Unix seconds; `occurredAt` is epoch ms.
        expect(action.occurredAt).toBe(1_700_000_000_000);

        expect(action.type).toBe("payment.captured");
        expect(action.sessionId).toBe("pi_1");
        expect(action.referenceId).toBe("user_1");
        expect(action.amount?.minorUnits).toBe(2000n);
    });

    it("tags charge.refunded as an absolute (cumulative) refund total", async () => {
        expect.assertions(4);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const event = {
            data: { object: { amount_refunded: 700, currency: "usd", id: "ch_1", payment_intent: "pi_1" } },
            id: "evt_refund",
            type: "charge.refunded",
        };
        const action = await adapter.parseWebhook({ headers: webhookHeaders, payload: JSON.stringify(event) });

        expect(action.type).toBe("payment.refunded");
        expect(action.amountKind).toBe("absolute");
        expect(action.sessionId).toBe("pi_1");
        expect(action.amount?.minorUnits).toBe(700n);
    });

    it("maps an `incomplete` subscription to a non-entitling state, not an active grant (regression)", async () => {
        expect.assertions(1);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const event = {
            data: {
                object: {
                    customer: "cus_1",
                    id: "sub_1",
                    items: { data: [{ price: { id: "price_1" }, quantity: 1 }] },
                    metadata: { referenceId: "user_1" },
                    status: "incomplete",
                },
            },
            id: "evt_incomplete",
            type: "customer.subscription.created",
        };
        const action = await adapter.parseWebhook({ headers: webhookHeaders, payload: JSON.stringify(event) });

        // `incomplete` = first payment not completed → must NOT be the entitling
        // `subscription.active` (ACTIVE_STATES) — it is non-entitling `past_due`.
        expect(action.type).toBe("subscription.past_due");
    });

    it("carries every price id on a subscription webhook, and none at all when the list is truncated (regression)", async () => {
        expect.assertions(4);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const eventFor = (items: Record<string, unknown>) => {
            return {
                data: { object: { customer: "cus_1", id: "sub_1", items, metadata: { referenceId: "user_1" }, status: "active" } },
                id: "evt_prices",
                type: "customer.subscription.updated",
            };
        };

        const complete = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify(
                eventFor({ data: [{ price: { id: "price_base" }, quantity: 1 }, { price: { id: "price_addon" } }], has_more: false, object: "list" }),
            ),
        });

        expect(complete.priceIds).toEqual(["price_base", "price_addon"]);
        expect(complete.priceId).toBe("price_base");

        // A webhook cannot paginate. Reporting the first page as if it were the whole set would make
        // `sync.ts` — which replaces the stored set wholesale — DELETE every price past page one
        // from a row that already had them. Report nothing and let reconcile fetch the rest.
        const truncated = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify(eventFor({ data: [{ price: { id: "price_base" }, quantity: 1 }], has_more: true, object: "list" })),
        });

        expect(truncated.priceIds).toBeUndefined();
        // The primary still travels — the first page always carries the first item.
        expect(truncated.priceId).toBe("price_base");
    });

    it("reads the billing period from the subscription item, not the top level (Stripe basil) (regression)", async () => {
        expect.assertions(2);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const start = 1_750_000_000;
        const end = 1_752_592_000;
        const event = {
            data: {
                object: {
                    customer: "cus_1",
                    id: "sub_1",
                    items: { data: [{ current_period_end: end, current_period_start: start, price: { id: "price_1" }, quantity: 1 }] },
                    metadata: { referenceId: "user_1" },
                    status: "active",
                },
            },
            id: "evt_period",
            type: "customer.subscription.updated",
        };
        const action = await adapter.parseWebhook({ headers: webhookHeaders, payload: JSON.stringify(event) });

        // API 2025-03-31.basil moved current_period_* onto the item — they must still surface (in ms).
        expect(action.currentPeriodStart).toBe(start * 1000);
        expect(action.currentPeriodEnd).toBe(end * 1000);
    });

    it("does not mark an `unpaid` subscription checkout active (regression)", async () => {
        expect.assertions(1);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const event = {
            data: { object: { customer: "cus_1", id: "cs_1", mode: "subscription", payment_status: "unpaid", subscription: "sub_1" } },
            id: "evt_cs_unpaid",
            type: "checkout.session.completed",
        };
        const action = await adapter.parseWebhook({ headers: webhookHeaders, payload: JSON.stringify(event) });

        // An unpaid subscription checkout must not assert `subscription.active`.
        expect(action.type).toBe("subscription.updated");
    });

    it("keys a payment-mode completed session on the payment intent id", async () => {
        expect.assertions(2);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const event = {
            data: {
                object: { amount_total: 1000, currency: "usd", customer: "cus_1", id: "cs_1", mode: "payment", payment_intent: "pi_1", payment_status: "paid" },
            },
            id: "evt_cs_paid",
            type: "checkout.session.completed",
        };
        const action = await adapter.parseWebhook({ headers: webhookHeaders, payload: JSON.stringify(event) });

        expect(action.type).toBe("payment.captured");
        expect(action.sessionId).toBe("pi_1");
    });

    it("does not record a setup-mode checkout session as a captured payment (regression)", async () => {
        expect.assertions(1);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        // A setup session saves a card: no PaymentIntent, `no_payment_required`, and no money moves.
        const event = {
            data: { object: { customer: "cus_1", id: "cs_setup", mode: "setup", payment_status: "no_payment_required", setup_intent: "seti_1" } },
            id: "evt_cs_setup",
            type: "checkout.session.completed",
        };
        const action = await adapter.parseWebhook({ headers: webhookHeaders, payload: JSON.stringify(event) });

        expect(action.type).toBe("unhandled");
    });

    it("does not record an async-settled setup-mode checkout session as a captured payment (regression)", async () => {
        expect.assertions(1);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const event = {
            data: { object: { customer: "cus_1", id: "cs_setup", mode: "setup", payment_status: "no_payment_required", setup_intent: "seti_1" } },
            id: "evt_cs_setup_async",
            type: "checkout.session.async_payment_succeeded",
        };
        const action = await adapter.parseWebhook({ headers: webhookHeaders, payload: JSON.stringify(event) });

        expect(action.type).toBe("unhandled");
    });

    it("still captures a fully discounted session, which never gets a payment intent (regression)", async () => {
        expect.assertions(3);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        // A 100%-off session settles as `no_payment_required` and Stripe creates NO PaymentIntent,
        // so deferring would drop the order entirely — it keeps the cs_… id it will always have.
        const action = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({
                data: {
                    object: {
                        amount_total: 0,
                        currency: "usd",
                        customer: "cus_1",
                        id: "cs_free",
                        metadata: { referenceId: "user_1" },
                        mode: "payment",
                        payment_status: "no_payment_required",
                    },
                },
                id: "evt_cs_free",
                type: "checkout.session.completed",
            }),
        });

        expect(action.type).toBe("payment.captured");
        expect(action.sessionId).toBe("cs_free");
        expect(action.referenceId).toBe("user_1");
    });

    it("defers a completed session without a payment_intent to payment_intent.succeeded (regression)", async () => {
        expect.assertions(4);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        // Async payment methods (SEPA, ACH) can complete the session before the intent id is
        // attached — capturing under the cs_… id would double-count once pi_… lands.
        const completed = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({
                data: { object: { amount_total: 1000, currency: "usd", customer: "cus_1", id: "cs_1", mode: "payment", payment_status: "unpaid" } },
                id: "evt_cs_async",
                type: "checkout.session.completed",
            }),
        });

        expect(completed.type).toBe("unhandled");

        const succeeded = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({
                data: { object: { amount_received: 1000, currency: "usd", customer: "cus_1", id: "pi_1", metadata: { referenceId: "user_1" } } },
                id: "evt_pi_async",
                type: "payment_intent.succeeded",
            }),
        });

        expect(succeeded.sessionId).toBe("pi_1");

        // Apply both: exactly one captured row, keyed on the pi_… id.
        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, completed);
        await applyWebhookAction(store, succeeded);

        const session = await store.getPaymentSession("stripe", "pi_1");

        expect(session?.state).toBe("captured");
        await expect(store.getPaymentSession("stripe", "cs_1")).resolves.toBeUndefined();
    });

    it("records an unpaid delayed-notification session as authorized, not captured (regression)", async () => {
        expect.assertions(4);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        // SEPA/ACH/Boleto/OXXO complete the session with `payment_status: "unpaid"` while the
        // PaymentIntent is still `processing` — the money has NOT settled. Recording that as
        // `captured` is irreversible: the FSM has no edge off `captured` except a refund.
        const completed = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({
                data: {
                    object: {
                        amount_total: 250_000,
                        currency: "eur",
                        customer: "cus_1",
                        id: "cs_sepa",
                        metadata: { referenceId: "user_1" },
                        mode: "payment",
                        payment_intent: "pi_sepa",
                        payment_status: "unpaid",
                    },
                },
                id: "evt_cs_sepa",
                type: "checkout.session.completed",
            }),
        });

        expect(completed.type).toBe("payment.authorized");

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, completed);

        const session = await store.getPaymentSession("stripe", "pi_sepa");

        expect(session?.state).toBe("authorized");
        expect(session?.capturedAmount).toStrictEqual(money(0n, "eur"));
        expect(session?.amount).toStrictEqual(money(250_000n, "eur"));
    });

    it("captures a delayed-notification session on async_payment_succeeded (regression)", async () => {
        expect.assertions(3);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });
        const session = {
            amount_total: 250_000,
            currency: "eur",
            customer: "cus_1",
            id: "cs_sepa",
            metadata: { referenceId: "user_1" },
            mode: "payment",
            payment_intent: "pi_sepa",
        };

        const completed = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({ data: { object: { ...session, payment_status: "unpaid" } }, id: "evt_cs_sepa", type: "checkout.session.completed" }),
        });

        // Settlement arrives on its own event; the session is now `paid`.
        const settled = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({
                data: { object: { ...session, payment_status: "paid" } },
                id: "evt_cs_sepa_ok",
                type: "checkout.session.async_payment_succeeded",
            }),
        });

        expect(settled.type).toBe("payment.captured");

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, completed);
        await applyWebhookAction(store, settled);

        const row = await store.getPaymentSession("stripe", "pi_sepa");

        expect(row?.state).toBe("captured");
        expect(row?.capturedAmount).toStrictEqual(money(250_000n, "eur"));
    });

    it("fails a delayed-notification session on async_payment_failed (regression)", async () => {
        expect.assertions(3);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });
        const session = {
            amount_total: 250_000,
            currency: "eur",
            customer: "cus_1",
            id: "cs_sepa",
            metadata: { referenceId: "user_1" },
            mode: "payment",
            payment_intent: "pi_sepa",
            payment_status: "unpaid",
        };

        const completed = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({ data: { object: session }, id: "evt_cs_sepa", type: "checkout.session.completed" }),
        });

        // The debit is returned days later. Nothing else reverses this: the session's own
        // `payment_status` stays `unpaid`, and `charge.refunded` never fires for money that was
        // never captured.
        const failed = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({ data: { object: session }, id: "evt_cs_sepa_fail", type: "checkout.session.async_payment_failed" }),
        });

        expect(failed.type).toBe("payment.failed");

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, completed);

        const result = await applyWebhookAction(store, failed);

        expect(result).toStrictEqual({ applied: true, reason: "ok" });
        await expect(store.getPaymentSession("stripe", "pi_sepa").then((row) => row?.state)).resolves.toBe("failed");
    });

    it("does not entitle an unpaid subscription checkout on async_payment_failed (regression)", async () => {
        expect.assertions(1);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const failed = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({
                data: { object: { customer: "cus_1", id: "cs_sub", mode: "subscription", payment_status: "unpaid", subscription: "sub_1" } },
                id: "evt_cs_sub_fail",
                type: "checkout.session.async_payment_failed",
            }),
        });

        // The first invoice never settled — non-entitling, and an alertable dunning signal.
        expect(failed.type).toBe("subscription.past_due");
    });

    it("reverses a captured payment when a chargeback is lost (regression)", async () => {
        expect.assertions(6);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const captured = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({
                data: { object: { amount: 5000, amount_received: 5000, currency: "usd", customer: "cus_1", id: "pi_1", metadata: { referenceId: "user_1" } } },
                id: "evt_pi_ok",
                type: "payment_intent.succeeded",
            }),
        });

        // Stripe is not merchant-of-record: on a lost dispute the merchant loses the funds, but the
        // PaymentIntent stays `succeeded` and no refund event is emitted — so neither webhooks nor
        // `reconcile` would ever move the row off `captured` without this mapping.
        const lost = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({
                data: { object: { amount: 5000, charge: "ch_1", currency: "usd", id: "dp_1", payment_intent: "pi_1", status: "lost" } },
                id: "evt_dispute_lost",
                type: "charge.dispute.closed",
            }),
        });

        expect(lost.type).toBe("payment.refunded");
        expect(lost.sessionId).toBe("pi_1");
        expect(lost.reversal).toBe("dispute");

        const store = new MemoryPaymentStore();

        await applyWebhookAction(store, captured);
        await applyWebhookAction(store, lost);

        const row = await store.getPaymentSession("stripe", "pi_1");

        expect(row?.state).toBe("refunded");
        expect(row?.refundedAmount).toStrictEqual(money(5000n, "usd"));
        expect(row?.disputedAmount).toStrictEqual(money(5000n, "usd"));
    });

    it("leaves a won or still-open dispute alone", async () => {
        expect.assertions(2);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const won = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({
                data: { object: { amount: 5000, currency: "usd", id: "dp_1", payment_intent: "pi_1", status: "won" } },
                id: "evt_dispute_won",
                type: "charge.dispute.closed",
            }),
        });

        // Funds withdrawn while a dispute is open are provisional — reinstated if it is won.
        const withdrawn = await adapter.parseWebhook({
            headers: webhookHeaders,
            payload: JSON.stringify({
                data: { object: { amount: 5000, currency: "usd", id: "dp_1", payment_intent: "pi_1", status: "under_review" } },
                id: "evt_dispute_withdrawn",
                type: "charge.dispute.funds_withdrawn",
            }),
        });

        expect(won.type).toBe("unhandled");
        expect(withdrawn.type).toBe("unhandled");
    });

    it("rejects an unsigned webhook", async () => {
        expect.assertions(1);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        await expect(adapter.parseWebhook({ headers: { get: () => null }, payload: "{}" })).rejects.toMatchObject({ code: "WEBHOOK_SIGNATURE_INVALID" });
    });

    it("maps the real SDK's expired-timestamp failure to WEBHOOK_TIMESTAMP_INVALID and a bad signature to WEBHOOK_SIGNATURE_INVALID", async () => {
        expect.assertions(2);

        const { default: RealStripe } = await import("stripe");
        const real = new RealStripe("sk_test_unused");
        const secret = "whsec_test_secret";
        const payload = JSON.stringify({ data: { object: {} }, id: "evt_1", type: "customer.created" });
        const adapter = createStripeAdapter({ client: () => real, webhookSecret: secret });
        const header = (timestamp: number, signingSecret: string): { get: (name: string) => null | string } => {
            const value = real.webhooks.generateTestHeaderString({ payload, secret: signingSecret, timestamp });

            return { get: (name) => (name === "stripe-signature" ? value : null) };
        };
        const now = Math.floor(Date.now() / 1000);

        await expect(adapter.parseWebhook({ headers: header(now - 3600, secret), payload })).rejects.toMatchObject({ code: "WEBHOOK_TIMESTAMP_INVALID" });
        await expect(adapter.parseWebhook({ headers: header(now, "whsec_other"), payload })).rejects.toMatchObject({ code: "WEBHOOK_SIGNATURE_INVALID" });
    });

    it("rejects a webhook when the configured secret is empty", async () => {
        expect.assertions(1);

        // A bound-but-empty `STRIPE_WEBHOOK_SECRET` (an unset `.dev.vars` line, a wrangler var set
        // to `""`). The Stripe SDK does not validate the secret, so without the guard this event —
        // which the fake verifier happily parses — would be accepted and granted entitlements.
        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "" });

        await expect(
            adapter.parseWebhook({
                headers: webhookHeaders,
                payload: JSON.stringify({ data: { object: {} }, id: "evt_1", type: "checkout.session.completed" }),
            }),
        ).rejects.toMatchObject({ code: "CONFIG_INVALID" });
    });

    it("reports usage as a meter event keyed on the customer and idempotency key", async () => {
        expect.assertions(4);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        await adapter.reportUsage?.({ customerId: "cus_1", featureId: "api_calls", idempotencyKey: "usage_1", quantity: 5, referenceId: "user_1" });

        const meterEvent = calls.find((call) => call.name === "meterEvent");
        const parameters = meterEvent?.args[0] as { event_name?: string; identifier?: string; payload?: Record<string, unknown> };

        expect(parameters.event_name).toBe("api_calls");
        expect(parameters.identifier).toBe("usage_1");
        expect(parameters.payload).toMatchObject({ stripe_customer_id: "cus_1", value: "5" });
        expect((meterEvent?.args[1] as { idempotencyKey?: string }).idempotencyKey).toBe("usage_1");
    });

    it.each([undefined, "  "])("refuses to report usage without a Stripe customer (%j) instead of sending an empty customer id", async (customerId) => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        // Stripe attributes a meter event only by `stripe_customer_id`; an empty one is accepted and
        // billed to nobody, and the facade would then mark the row as forwarded.
        await expect(
            adapter.reportUsage?.({ customerId, featureId: "api_calls", idempotencyKey: "usage_1", quantity: 5, referenceId: "user_1" }),
        ).rejects.toBeInstanceOf(LunoraPaymentError);
        expect(calls.some((call) => call.name === "meterEvent")).toBe(false);
    });

    it("cancels immediately (no atPeriodEnd) via subscriptions.cancel", async () => {
        expect.assertions(3);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        const subscription = await adapter.cancelSubscription("sub_1", { idempotencyKey: "cancel_1" });

        const call = calls.find((entry) => entry.name === "sub.cancel");

        expect(call?.args[0]).toBe("sub_1");
        expect((call?.args[2] as { idempotencyKey?: string }).idempotencyKey).toBe("cancel_1");
        expect(subscription.state).toBe("canceled");
    });

    it("cancels at period end via subscriptions.update, threading cancel_at_period_end", async () => {
        expect.assertions(4);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        const subscription = await adapter.cancelSubscription("sub_1", { atPeriodEnd: true, idempotencyKey: "cancel_2" });

        const call = calls.find((entry) => entry.name === "sub.update");

        expect(call?.args[0]).toBe("sub_1");
        expect((call?.args[1] as { cancel_at_period_end?: boolean }).cancel_at_period_end).toBe(true);
        expect((call?.args[2] as { idempotencyKey?: string }).idempotencyKey).toBe("cancel_2");
        // The base stub reports status "active" (Stripe keeps the subscription active until the period
        // ends) — pin the actual returned state rather than assuming "canceled".
        expect(subscription.state).toBe("active");
    });

    it("sends no derived idempotency key on resume, so a second resume is not a replay (regression)", async () => {
        expect.assertions(1);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        await adapter.resumeSubscription("sub_1");

        const call = calls.find((entry) => entry.name === "sub.update");

        // A stable key made cancel → resume → cancel → resume replay the first resume inside Stripe's
        // 24h window, leaving the second cancel in place. Setting absolute state needs no key.
        expect((call?.args[2] as undefined | { idempotencyKey?: string })?.idempotencyKey).toBeUndefined();
    });

    it("lets the caller override the resume idempotency key", async () => {
        expect.assertions(1);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        await adapter.resumeSubscription("sub_1", { idempotencyKey: "resume_2" });

        const call = calls.find((entry) => entry.name === "sub.update");

        expect((call?.args[2] as undefined | { idempotencyKey?: string })?.idempotencyKey).toBe("resume_2");
    });

    it("sends no derived idempotency key on a plan change, so A → B → A is not a replay (regression)", async () => {
        expect.assertions(1);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        await adapter.updateSubscription("sub_1", { priceId: "price_a" });
        await adapter.updateSubscription("sub_1", { priceId: "price_b" });
        await adapter.updateSubscription("sub_1", { priceId: "price_a" });

        // A target-derived key made the second switch to A replay the first one's cached response
        // inside Stripe's 24h window, silently leaving the subscription on B.
        expect(calls.filter((entry) => entry.name === "sub.update").map((entry) => (entry.args[2] as { idempotencyKey?: string }).idempotencyKey)).toEqual([
            undefined,
            undefined,
            undefined,
        ]);
    });

    it("lets the caller override the plan-change idempotency key", async () => {
        expect.assertions(1);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        await adapter.updateSubscription("sub_1", { idempotencyKey: "plan_2", priceId: "price_new" });

        const call = calls.find((entry) => entry.name === "sub.update");

        expect((call?.args[2] as undefined | { idempotencyKey?: string })?.idempotencyKey).toBe("plan_2");
    });

    it("resumes a subscription by toggling cancel_at_period_end back to false", async () => {
        expect.assertions(3);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        const subscription = await adapter.resumeSubscription("sub_1");

        const call = calls.find((entry) => entry.name === "sub.update");

        expect(call?.args[0]).toBe("sub_1");
        // The inverse toggle of cancelSubscription's atPeriodEnd path.
        expect((call?.args[1] as { cancel_at_period_end?: boolean }).cancel_at_period_end).toBe(false);
        expect(subscription.state).toBe("active");
    });

    it("carries the current subscription item id into a plan/quantity update", async () => {
        expect.assertions(3);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        await adapter.updateSubscription("sub_1", { priceId: "price_new", quantity: 3 });

        const call = calls.find((entry) => entry.name === "sub.update");
        const { items } = call?.args[1] as { items?: { id?: string; price?: string; quantity?: number }[] };

        // The retrieved subscription's item id (si_1, from the base retrieve stub) must be carried so
        // Stripe updates the EXISTING item rather than creating a second one.
        expect(items?.[0]?.id).toBe("si_1");
        expect(items?.[0]?.price).toBe("price_new");
        expect(items?.[0]?.quantity).toBe(3);
    });

    it("sends an undefined item id (does not throw) when items.data is empty (degenerate case)", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        // A minimal structural client (only the two methods updateSubscription actually calls) —
        // avoids spreading the full `Stripe` class instance just to override one method.
        const client: StripeClientLike = {
            billing: undefined,
            billingPortal: undefined,
            checkout: undefined,
            customers: undefined,
            paymentIntents: undefined,
            refunds: undefined,
            subscriptionItems: undefined,
            subscriptions: {
                retrieve: async (id: string) => {
                    return { id, items: { data: [] }, metadata: { referenceId: "user_1" }, status: "active" };
                },
                update: async (id: string, parameters?: unknown, options?: unknown) => {
                    calls.push({ args: [id, parameters, options], name: "sub.update" });

                    return { id, items: { data: [] }, metadata: { referenceId: "user_1" }, status: "active" };
                },
            },
            webhooks: undefined,
        };
        const adapter = createStripeAdapter({ client: () => client, webhookSecret: "whsec" });

        // Pinning today's actual behaviour (see plan §8): an empty items.data does not throw — it
        // silently sends `id: undefined`, which Stripe would treat as creating a NEW subscription item
        // rather than updating one. This is not fixed here; see the executor's notes.
        await expect(adapter.updateSubscription("sub_1", { priceId: "price_new" })).resolves.toBeDefined();

        const call = calls.find((entry) => entry.name === "sub.update");
        const { items } = call?.args[1] as { items?: { id?: string }[] };

        expect(items?.[0]?.id).toBeUndefined();
    });

    it("refunds the full captured amount (no amount given) as state=refunded", async () => {
        expect.assertions(4);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        const session = await adapter.refundPayment({ sessionId: "pi_1" });

        const call = calls.find((entry) => entry.name === "refund");

        expect((call?.args[0] as { amount?: number }).amount).toBeUndefined();
        expect(session.state).toBe("refunded");
        // capturedAmount comes from the retrieve stub (amount_received: 1000).
        expect(session.refundedAmount.minorUnits).toBe(1000n);
        // Stripe's `Refund.id` — the per-refund identity the facade keys its local marker on.
        expect(session.refundId).toBe("re_1");
    });

    it("reports the charge's cumulative amount_refunded as refundedTotal (regression)", async () => {
        expect.assertions(2);

        const retrieves: unknown[] = [];
        const client = makeClient([]);

        (client as unknown as { paymentIntents: { retrieve: unknown } }).paymentIntents.retrieve = async (id: string, parameters?: unknown) => {
            retrieves.push(parameters);

            return {
                amount: 1000,
                amount_received: 1000,
                currency: "usd",
                id,
                latest_charge: { amount_refunded: 700, currency: "usd", id: "ch_1" },
                status: "succeeded",
            };
        };
        const adapter = createStripeAdapter({ client: () => client, webhookSecret: "whsec" });

        const result = await adapter.refundPayment({ amount: money(500n, "usd"), sessionId: "pi_1" });

        // An earlier 200 refund plus this 500: the provider's total, not this refund's delta.
        expect(result.refundedTotal?.minorUnits).toBe(700n);
        expect(retrieves).toEqual([{ expand: ["latest_charge"] }]);
    });

    it("flags a refund Stripe has not settled yet as pending (regression)", async () => {
        expect.assertions(2);

        const client = makeClient([]);

        (client as unknown as { refunds: unknown }).refunds = {
            create: async () => {
                return { id: "re_2", status: "pending" };
            },
        };
        const adapter = createStripeAdapter({ client: () => client, webhookSecret: "whsec" });

        await expect(adapter.refundPayment({ sessionId: "pi_1" })).resolves.toMatchObject({ pending: true });

        (client as unknown as { refunds: unknown }).refunds = {
            create: async () => {
                return { id: "re_3", status: "succeeded" };
            },
        };

        await expect(adapter.refundPayment({ sessionId: "pi_1" })).resolves.toMatchObject({ pending: false });
    });

    it("refunds a strictly smaller amount as state=partially_refunded", async () => {
        expect.assertions(3);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        const session = await adapter.refundPayment({ amount: money(500n, "usd"), sessionId: "pi_1" });

        const call = calls.find((entry) => entry.name === "refund");

        expect((call?.args[0] as { amount?: number }).amount).toBe(500);
        expect(session.state).toBe("partially_refunded");
        expect(session.refundedAmount.minorUnits).toBe(500n);
    });

    it("refunds an amount equal to the captured charge as state=refunded (boundary)", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createStripeAdapter({ client: () => makeClient(calls), webhookSecret: "whsec" });

        // Equal to the retrieve stub's amount_received (1000) — compareMoney is 0, not < 0, so this
        // must land on the full-refund boundary, not the partial one.
        const session = await adapter.refundPayment({ amount: money(1000n, "usd"), sessionId: "pi_1" });

        const call = calls.find((entry) => entry.name === "refund");

        expect((call?.args[0] as { amount?: number }).amount).toBe(1000);
        expect(session.state).toBe("refunded");
    });

    it("fails closed on an unknown status in the webhook path, for created and updated alike (regression)", async () => {
        expect.assertions(2);

        const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

        const unknownStatusEvent = async (type: string) =>
            adapter.parseWebhook({
                headers: webhookHeaders,
                payload: JSON.stringify({
                    data: {
                        object: {
                            customer: "cus_1",
                            id: "sub_1",
                            items: { data: [{ price: { id: "price_1" }, quantity: 1 }] },
                            metadata: { referenceId: "user_1" },
                            status: "some_future_status",
                        },
                    },
                    id: `evt_${type}`,
                    type,
                }),
            });

        // An unmapped status must not reach `stateToEventType` as `undefined`: that degrades to
        // `subscription.updated`, a metadata patch that leaves an existing `active` row entitling.
        const [created, updated] = await Promise.all([
            unknownStatusEvent("customer.subscription.created"),
            unknownStatusEvent("customer.subscription.updated"),
        ]);

        expect(created.type).toBe("subscription.past_due");
        expect(updated.type).toBe("subscription.past_due");
    });

    it("carries every item's price id, not just items.data[0] (regression)", async () => {
        expect.assertions(3);

        // A Stripe subscription is a LIST of items: a base plan alongside an add-on or a metered price
        // is ordinary, and the customer is paying for all of them. Keeping only the first denied every
        // other price — `check({ priceId })` said no and any plan keyed on it never resolved.
        const base = makeClient([]) as unknown as Record<string, unknown>;
        const client = {
            ...base,
            subscriptions: {
                ...(base.subscriptions as Record<string, unknown>),
                retrieve: async (id: string) => {
                    return {
                        id,
                        items: {
                            data: [
                                { id: "si_1", price: { id: "price_base" }, quantity: 2 },
                                { id: "si_2", price: { id: "price_addon" }, quantity: 1 },
                                { id: "si_3", price: { id: "price_metered" } },
                            ],
                        },
                        metadata: { referenceId: "user_1" },
                        status: "active",
                    };
                },
            },
        } as unknown as Stripe;
        const adapter = createStripeAdapter({ client: () => client, webhookSecret: "whsec" });

        const subscription = await adapter.getSubscriptionStatus("sub_1");

        expect(subscription.priceIds).toEqual(["price_base", "price_addon", "price_metered"]);
        // `priceId` stays the primary (first) item, for display and single-item plan changes.
        expect(subscription.priceId).toBe("price_base");
        expect(subscription.quantity).toBe(2);
    });

    it("pages past a truncated item list on a status read, and only then (regression)", async () => {
        expect.assertions(5);

        // `Subscription.items` is an `ApiList`, not an array: Stripe's list default is 10 per page
        // and it sets `has_more` when there are more, so a subscription with enough items embeds
        // only its first page — losing the tail to the same defect the multi-item fix closes.
        const calls: string[] = [];
        const base = makeClient([]) as unknown as Record<string, unknown>;
        const client = {
            ...base,
            subscriptionItems: {
                list: (parameters: { limit?: number; subscription?: string }) => {
                    calls.push(`list:${String(parameters.subscription)}:${String(parameters.limit)}`);

                    // `ApiListPromise` is an AsyncIterableIterator — stripe-node's auto-pagination.
                    const items = [
                        { id: "si_1", price: { id: "price_base" } },
                        { id: "si_2", price: { id: "price_addon" } },
                        { id: "si_3", price: { id: "price_metered" } },
                    ];

                    return {
                        [Symbol.asyncIterator]: () => {
                            const iterator = items[Symbol.iterator]();

                            return { next: async () => iterator.next() };
                        },
                    };
                },
            },
            subscriptions: {
                ...(base.subscriptions as Record<string, unknown>),
                retrieve: async (id: string) => {
                    calls.push(`retrieve:${id}`);

                    return {
                        id,
                        items: { data: [{ id: "si_1", price: { id: "price_base" }, quantity: 1 }], has_more: true, object: "list" },
                        metadata: { referenceId: "user_1" },
                        status: "active",
                    };
                },
            },
        } as unknown as Stripe;

        const subscription = await createStripeAdapter({ client: () => client, webhookSecret: "whsec" }).getSubscriptionStatus("sub_1");

        expect(subscription.priceIds).toEqual(["price_base", "price_addon", "price_metered"]);
        // `limit: 100` is the endpoint maximum, so one request covers any real subscription.
        expect(calls).toEqual(["retrieve:sub_1", "list:sub_1:100"]);

        // …and a complete list costs NO second round-trip. This runs on every status read, so an
        // unconditional extra call would double the cost of every reconcile sweep.
        const cheapCalls: string[] = [];
        const cheapClient = {
            ...base,
            subscriptionItems: {
                list: () => {
                    cheapCalls.push("list");

                    throw new Error("must not paginate a complete item list");
                },
            },
            subscriptions: {
                ...(base.subscriptions as Record<string, unknown>),
                retrieve: async (id: string) => {
                    cheapCalls.push(`retrieve:${id}`);

                    return {
                        id,
                        items: { data: [{ id: "si_1", price: { id: "price_base" }, quantity: 1 }], has_more: false, object: "list" },
                        metadata: { referenceId: "user_1" },
                        status: "active",
                    };
                },
            },
        } as unknown as Stripe;

        const cheap = await createStripeAdapter({ client: () => cheapClient, webhookSecret: "whsec" }).getSubscriptionStatus("sub_1");

        expect(cheap.priceIds).toEqual(["price_base"]);
        expect(cheapCalls).toEqual(["retrieve:sub_1"]);
        expect(cheap.priceId).toBe("price_base");
    });

    it("reports an empty price set for an itemless subscription instead of a blank id", async () => {
        expect.assertions(2);

        const base = makeClient([]) as unknown as Record<string, unknown>;
        const client = {
            ...base,
            subscriptions: {
                ...(base.subscriptions as Record<string, unknown>),
                retrieve: async (id: string) => {
                    return { id, items: { data: [] }, metadata: { referenceId: "user_1" }, status: "active" };
                },
            },
        } as unknown as Stripe;

        const subscription = await createStripeAdapter({ client: () => client, webhookSecret: "whsec" }).getSubscriptionStatus("sub_1");

        // No id is granted rather than a blank one — `""` in the set would match a plan configured
        // with an empty price id.
        expect(subscription.priceIds).toEqual([]);
        expect(subscription.priceId).toBe("");
    });

    it("fails closed on an unknown subscription status (regression)", async () => {
        expect.assertions(1);

        const base = makeClient([]) as unknown as Record<string, unknown>;
        const client = {
            ...base,
            subscriptions: {
                ...(base.subscriptions as Record<string, unknown>),
                retrieve: async (id: string) => {
                    return {
                        id,
                        items: { data: [{ price: { id: "price_1" }, quantity: 1 }] },
                        metadata: { referenceId: "user_1" },
                        status: "some_future_status",
                    };
                },
            },
        } as unknown as Stripe;
        const adapter = createStripeAdapter({ client: () => client, webhookSecret: "whsec" });

        const subscription = await adapter.getSubscriptionStatus("sub_1");

        // An unrecognized status must map to non-entitling `past_due`, never `active`.
        expect(subscription.state).toBe("past_due");
    });

    describe("owner of a checkout Lunora did not create", () => {
        const parse = async (id: string, type: string, object: Record<string, unknown>, created = 100) => {
            const adapter = createStripeAdapter({ client: () => makeClient([]), webhookSecret: "whsec" });

            return adapter.parseWebhook({ headers: webhookHeaders, payload: JSON.stringify({ created, data: { object }, id, type }) });
        };

        const deliver = async (
            store: MemoryPaymentStore,
            id: string,
            type: string,
            object: Record<string, unknown>,
            created: number,
            singleSubscriptionPerReference = false,
        ) => applyWebhookAction(store, await parse(id, type, object, created), undefined, singleSubscriptionPerReference);

        const subscriptionObject = (id: string, metadata: Record<string, string>): Record<string, unknown> => {
            return { id, items: { data: [{ price: { id: "price_1" } }] }, metadata, status: "active" };
        };

        // A Payment Link or pricing table takes `client_reference_id` from the buyer's URL and pins no
        // `referenceId` metadata on the session or the subscription it creates.
        const linkSession = (subscription: string): Record<string, unknown> => {
            return { client_reference_id: "victim", id: "cs_link", metadata: {}, mode: "subscription", payment_status: "paid", subscription };
        };

        it("never reads a buyer-set client_reference_id as the owner", async () => {
            expect.assertions(2);

            const action = await parse("evt_link", "checkout.session.completed", linkSession("sub_link"));

            expect(action.subscriptionId).toBe("sub_link");
            expect(action.referenceId).toBeUndefined();
        });

        it("reads the pinned metadata.referenceId over a differing client_reference_id", async () => {
            expect.assertions(1);

            const action = await parse("evt_own", "checkout.session.completed", { ...linkSession("sub_own"), metadata: { referenceId: "user_1" } });

            expect(action.referenceId).toBe("user_1");
        });

        it("leaves a Payment Link subscription ownerless instead of adopting the buyer-set reference", async () => {
            expect.assertions(2);

            const store = new MemoryPaymentStore();

            await deliver(store, "evt_sub", "customer.subscription.created", subscriptionObject("sub_link", {}), 100);
            await deliver(store, "evt_cs", "checkout.session.completed", linkSession("sub_link"), 101);

            await expect(store.listSubscriptionsByReference("victim")).resolves.toHaveLength(0);
            await expect(store.getSubscription("stripe", "sub_link")).resolves.toMatchObject({ referenceId: "" });
        });

        it("does not adopt a reference whose token Lunora recorded for another reference", async () => {
            expect.assertions(1);

            const store = new MemoryPaymentStore();
            // The buyer's own Lunora checkout gives them a valid token, for their own reference.
            const checkoutToken = await recordCheckoutToken(store, "stripe", "checkout:cs_buyer", "buyer");

            await deliver(store, "evt_sub", "customer.subscription.created", subscriptionObject("sub_link", { checkoutToken, referenceId: "victim" }), 100);

            await expect(store.listSubscriptionsByReference("victim")).resolves.toHaveLength(0);
        });

        it("adopts an ownerless subscription into the reference its Lunora checkout pinned (control)", async () => {
            expect.assertions(1);

            const store = new MemoryPaymentStore();

            const checkoutToken = await recordCheckoutToken(store, "stripe", "checkout:cs_own", "user_1");

            await deliver(store, "evt_sub", "customer.subscription.created", subscriptionObject("sub_own", {}), 100);
            await deliver(
                store,
                "evt_cs",
                "checkout.session.completed",
                { ...linkSession("sub_own"), metadata: { checkoutToken, referenceId: "user_1" } },
                101,
            );

            await expect(store.listSubscriptionsByReference("user_1")).resolves.toMatchObject([{ id: "sub_own" }]);
        });

        it("still grants the owner's own subscription under the single-subscription policy after a Payment Link purchase", async () => {
            expect.assertions(2);

            const store = new MemoryPaymentStore();

            await deliver(store, "evt_sub", "customer.subscription.created", subscriptionObject("sub_link", {}), 100, true);
            await deliver(store, "evt_cs", "checkout.session.completed", linkSession("sub_link"), 101, true);

            const checkoutToken = await recordCheckoutToken(store, "stripe", "checkout:cs_own", "victim");
            const result = await deliver(
                store,
                "evt_own",
                "customer.subscription.created",
                subscriptionObject("sub_own", { checkoutToken, referenceId: "victim" }),
                200,
                true,
            );

            expect(result.reason).toBe("ok");
            await expect(store.listSubscriptionsByReference("victim")).resolves.toMatchObject([{ id: "sub_own", state: "active" }]);
        });
    });
});
