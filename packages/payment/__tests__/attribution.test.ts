import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { attributedAction, recordCheckoutToken } from "../src/attribution";
import { createPayment } from "../src/create-payment";
import type { CreemClientLike } from "../src/providers/creem";
import { createCreemAdapter } from "../src/providers/creem";
import type { DodoPaymentsClientLike } from "../src/providers/dodopayments";
import { createDodoPaymentsAdapter } from "../src/providers/dodopayments";
import { MemoryPaymentStore } from "../src/store";
import type { WebhookAction } from "../src/types";

const CREEM_SECRET = "creem-fixture-signing-key"; // gitleaks:allow -- test fixture signing key, not a real secret
const DODO_SECRET = "MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"; // gitleaks:allow -- test fixture signing key, not a real secret

const subscriptionActive = (checkoutToken: string | undefined, referenceId: string): WebhookAction => {
    return { checkoutToken, eventId: "evt_1", priceId: "prod_pro", provider: "creem", referenceId, subscriptionId: "sub_1", type: "subscription.active" };
};

describe("checkout tokens", () => {
    it("gives a retried checkout request the token its first attempt recorded", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const first = await recordCheckoutToken(store, "creem", "checkout:creem:key_1", "org_1");

        await expect(recordCheckoutToken(store, "creem", "checkout:creem:key_1", "org_1")).resolves.toBe(first);
    });

    it("gives each checkout request an unguessable token of its own", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const first = await recordCheckoutToken(store, "creem", "checkout:creem:key_1", "org_1");
        const second = await recordCheckoutToken(store, "creem", "checkout:creem:key_2", "org_1");

        expect(second).not.toBe(first);
        expect(first).toMatch(/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/u);
    });

    it("reuses a request's token for 30 days, then mints one whose rows are as young as the checkout", async () => {
        expect.assertions(4);

        const day = 24 * 60 * 60 * 1000;
        const store = new MemoryPaymentStore();
        const first = await recordCheckoutToken(store, "creem", "checkout:creem:plan", "org_1", 0);

        // The derived key repeats for every checkout of one plan: a later checkout must not lean on rows minted a month ago.
        await expect(recordCheckoutToken(store, "creem", "checkout:creem:plan", "org_1", 29 * day)).resolves.toBe(first);

        const second = await recordCheckoutToken(store, "creem", "checkout:creem:plan", "org_1", 31 * day);

        expect(second).not.toBe(first);
        await expect(recordCheckoutToken(store, "creem", "checkout:creem:plan", "org_1", 32 * day)).resolves.toBe(second);
        await expect(attributedAction(store, subscriptionActive(second, "org_1"), "metadata")).resolves.toMatchObject({ referenceId: "org_1" });
    });

    it("keeps a metadata reference only with the token recorded for that reference", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const token = await recordCheckoutToken(store, "creem", "checkout:creem:key_1", "org_1");

        await expect(attributedAction(store, subscriptionActive(token, "org_1"), "metadata")).resolves.toMatchObject({ referenceId: "org_1" });
        await expect(attributedAction(store, subscriptionActive(undefined, "org_1"), "metadata")).resolves.toMatchObject({ referenceId: undefined });
        await expect(attributedAction(store, subscriptionActive(crypto.randomUUID(), "org_1"), "metadata")).resolves.toMatchObject({ referenceId: undefined });
        await expect(attributedAction(store, subscriptionActive(token, "org_2"), "metadata")).resolves.toMatchObject({ referenceId: undefined });
    });

    it("keeps a token's reference on another provider out of reach", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();
        const token = await recordCheckoutToken(store, "stripe", "checkout:stripe:key_1", "org_1");

        await expect(attributedAction(store, subscriptionActive(token, "org_1"), "metadata")).resolves.toMatchObject({ referenceId: undefined });
    });

    it("takes a reference from an adapter whose references only the server sets as reported", async () => {
        expect.assertions(1);

        const store = new MemoryPaymentStore();

        await expect(attributedAction(store, subscriptionActive(undefined, "org_1"), "server")).resolves.toMatchObject({ referenceId: "org_1" });
    });
});

describe("a purchase through a provider's hosted link", () => {
    const creem = () => {
        const checkouts: Record<string, unknown>[] = [];
        const client = {
            checkouts: {
                create: async (request: Record<string, unknown>) => {
                    checkouts.push(request);

                    return { checkout_url: "https://creem.test/checkout", id: `ch_${String(checkouts.length)}`, status: "pending" };
                },
            },
            customers: {
                create: async () => {
                    return { email: "a@b.test", id: "cust_lunora" };
                },
            },
            subscriptions: {},
        } as unknown as CreemClientLike;
        const store = new MemoryPaymentStore();
        const payment = createPayment({
            adapter: createCreemAdapter({ client: () => client, webhookSecret: CREEM_SECRET }),
            authorize: () => true,
            singleSubscriptionPerReference: true,
            store,
        });

        const deliver = async (id: string, subscriptionId: string, metadata: unknown, createdAt: number) => {
            const object = { customer: { id: "cust_1" }, id: subscriptionId, metadata, product: { id: "prod_pro" }, status: "active" };
            const body = JSON.stringify({ created_at: createdAt, eventType: "subscription.active", id, object });
            const signature = createHmac("sha256", Buffer.from(CREEM_SECRET)).update(body).digest("hex");
            const response = await payment.handleWebhook(
                new Request("https://app.test/webhooks/creem", { body, headers: { "creem-signature": signature }, method: "POST" }),
            );

            return await response.json();
        };

        const startCheckout = async (referenceId: string, metadata?: Record<string, string>): Promise<unknown> => {
            await payment.createCheckout({
                email: "a@b.test",
                metadata,
                mode: "subscription",
                priceId: "prod_pro",
                referenceId,
                successUrl: "https://app.test/ok",
            });

            return checkouts.at(-1)?.metadata;
        };

        return { checkouts, deliver, payment, startCheckout };
    };

    it("does not grant a Creem product-link purchase to the reference its buyer wrote into the metadata", async () => {
        expect.assertions(3);

        const { deliver, payment } = creem();

        // `https://creem.io/payment/prod_pro?metadata[referenceId]=org_victim`, never through `createCheckout`.
        const answer = await deliver("evt_link", "sub_link", { referenceId: "org_victim" }, 1000);

        await expect(payment.listSubscriptions("org_victim")).resolves.toHaveLength(0);
        await expect(payment.check({ priceId: "prod_pro", referenceId: "org_victim" })).resolves.toMatchObject({ allowed: false });
        expect(answer).not.toHaveProperty("referenceId");
    });

    it("grants the subscription a Lunora checkout started, with the metadata Creem received (control)", async () => {
        expect.assertions(2);

        const { deliver, payment, startCheckout } = creem();
        const metadata = await startCheckout("org_victim");

        await expect(deliver("evt_own", "sub_own", metadata, 2000)).resolves.toMatchObject({ reason: "ok", referenceId: "org_victim" });
        await expect(payment.listSubscriptions("org_victim")).resolves.toMatchObject([{ id: "sub_own" }]);
    });

    it("still applies the owner's own subscription under the single-subscription policy after a product-link purchase", async () => {
        expect.assertions(2);

        const { deliver, payment, startCheckout } = creem();

        await deliver("evt_link", "sub_link", { referenceId: "org_victim" }, 1000);

        const metadata = await startCheckout("org_victim");

        await expect(deliver("evt_own", "sub_own", metadata, 2000)).resolves.toMatchObject({ reason: "ok" });
        await expect(payment.check({ priceId: "prod_pro", referenceId: "org_victim" })).resolves.toMatchObject({ allowed: true });
    });

    it("pins the token and reference over caller metadata that names either", async () => {
        expect.assertions(2);

        const { checkouts, startCheckout } = creem();

        await startCheckout("org_attacker", { checkoutToken: "forged", referenceId: "org_victim" });

        expect(checkouts[0]?.metadata).toStrictEqual({
            checkoutToken: expect.stringMatching(/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/u),
            referenceId: "org_attacker",
        });
        expect((checkouts[0]?.metadata as { checkoutToken?: string } | undefined)?.checkoutToken).not.toBe("forged");
    });

    it("sends a retried checkout with the token of the first attempt", async () => {
        expect.assertions(2);

        const { checkouts, startCheckout } = creem();

        await startCheckout("org_1");
        await startCheckout("org_1");

        expect(checkouts).toHaveLength(2);
        expect(checkouts[1]?.metadata).toStrictEqual(checkouts[0]?.metadata);
    });

    const dodo = () => {
        const checkouts: Record<string, unknown>[] = [];
        const client = {
            checkoutSessions: {
                create: async (body: Record<string, unknown>) => {
                    checkouts.push(body);

                    return { checkout_url: "https://dodo.test/checkout", session_id: "cks_1" };
                },
            },
            customers: {
                create: async () => {
                    return { customer_id: "cus_lunora", email: "a@b.test" };
                },
            },
        } as unknown as DodoPaymentsClientLike;
        const store = new MemoryPaymentStore();
        const payment = createPayment({
            adapter: createDodoPaymentsAdapter({ client: () => client, webhookSecret: DODO_SECRET }),
            authorize: () => true,
            store,
        });

        const deliver = async (id: string, subscriptionId: string, metadata: unknown) => {
            const data = {
                customer: { customer_id: "cus_1" },
                metadata,
                product_id: "prod_pro",
                quantity: 1,
                status: "active",
                subscription_id: subscriptionId,
            };
            const body = JSON.stringify({ business_id: "biz_1", data, timestamp: new Date().toISOString(), type: "subscription.active" });
            const timestamp = String(Math.floor(Date.now() / 1000));
            const signature = `v1,${createHmac("sha256", Buffer.from(DODO_SECRET, "base64")).update(`${id}.${timestamp}.${body}`).digest("base64")}`;

            await payment.handleWebhook(
                new Request("https://app.test/webhooks/dodo", {
                    body,
                    headers: { "webhook-id": id, "webhook-signature": signature, "webhook-timestamp": timestamp },
                    method: "POST",
                }),
            );
        };

        return { checkouts, deliver, payment };
    };

    it("does not grant a Dodo static-link purchase to the reference its buyer wrote into the metadata", async () => {
        expect.assertions(1);

        const { deliver, payment } = dodo();

        // `…/buy/prod_pro?metadata_referenceId=org_victim`, never through `createCheckout`.
        await deliver("msg_link", "sub_link", { referenceId: "org_victim" });

        await expect(payment.listSubscriptions("org_victim")).resolves.toHaveLength(0);
    });

    it("grants the subscription a Lunora checkout started, with the metadata Dodo received (control)", async () => {
        expect.assertions(1);

        const { checkouts, deliver, payment } = dodo();

        await payment.createCheckout({
            email: "a@b.test",
            mode: "subscription",
            priceId: "prod_pro",
            referenceId: "org_victim",
            successUrl: "https://app.test/ok",
        });
        await deliver("msg_own", "sub_own", checkouts[0]?.metadata);

        await expect(payment.listSubscriptions("org_victim")).resolves.toMatchObject([{ id: "sub_own" }]);
    });
});
