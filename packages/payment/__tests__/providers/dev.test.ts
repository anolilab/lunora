import { createHmac } from "node:crypto";

import type { HttpActionCtx } from "@lunora/server";
import { httpAction, httpRouter } from "@lunora/server";
import { describe, expect, it, vi } from "vitest";

import type { LunoraPayment } from "../../src/create-payment";
import { createPayment } from "../../src/create-payment";
import { LunoraPaymentError } from "../../src/errors";
import { asRecord, readBoolean, readString } from "../../src/json";
import { money } from "../../src/money";
import type { DevDeliver, DevPaymentProviderOptions, DevPaymentState } from "../../src/providers/dev";
import { createDevPaymentProvider, createMemoryDevPaymentState } from "../../src/providers/dev";
import { reconcile } from "../../src/reconcile";
import { MemoryPaymentStore } from "../../src/store";
import type { CheckoutRequest, PaymentSession, Subscription } from "../../src/types";

const SECRET = "dev-fixture-signing-key"; // gitleaks:allow -- test fixture signing key, not a real secret
const BASE = "https://app.test";
const SUCCESS = "https://app.test/billing/done";
const CANCEL = "https://app.test/billing/back";

/** The app's real webhook path: the same `handleWebhook` production runs. */
const deliverVia =
    (payment: LunoraPayment): DevDeliver =>
    async (body, headers) => {
        const response = await payment.handleWebhook(new Request(`${BASE}/payment/webhook`, { body, headers, method: "POST" }));
        const result = asRecord(await response.json());

        return { applied: readBoolean(result, "applied") === true, reason: readString(result, "reason"), status: response.status };
    };

const harness = (overrides: Partial<DevPaymentProviderOptions> = {}, facade: { singleSubscriptionPerReference?: boolean } = {}) => {
    const provider = createDevPaymentProvider({
        baseUrl: BASE,
        env: { WORKER_ENV: "development" },
        prices: { price_once: money(1500, "USD") },
        state: createMemoryDevPaymentState(),
        webhookSecret: SECRET,
        ...overrides,
    });
    const store = new MemoryPaymentStore();
    const payment = createPayment({ adapter: provider.adapter, authorize: () => true, store, ...facade });
    const deliver = deliverVia(payment);

    return { deliver, payment, provider, store };
};

type Harness = ReturnType<typeof harness>;

// eslint-disable-next-line no-script-url -- the URL the pages must refuse to link
const UNSAFE_URL = "javascript:alert(1)";

const subscriptionField = async <K extends keyof Subscription>(h: Harness, id: string, key: K): Promise<Subscription[K] | undefined> => {
    const row = await h.store.getSubscription("dev", id);

    return row?.[key];
};

const sessionField = async <K extends keyof PaymentSession>(h: Harness, id: string, key: K): Promise<PaymentSession[K] | undefined> => {
    const row = await h.store.getPaymentSession("dev", id);

    return row?.[key];
};

/** The state the dev provider holds for a payment session. */
const paymentState = async (h: Harness, id: string) => {
    const held = await h.provider.adapter.getPaymentStatus(id);

    return held.state;
};

/** The refunds the dev provider holds booked on `pay_1`. */
const bookedRefunds = async (h: Harness) => {
    const held = await h.provider.adapter.getPaymentStatus("pay_1");

    return held.bookedRefunds;
};

const textOf = async (response: Promise<Response>): Promise<string> => {
    const resolved = await response;

    return resolved.text();
};

const statusOf = async (response: Promise<Response>): Promise<number> => {
    const resolved = await response;

    return resolved.status;
};

const post = async (h: Harness, path: string, fields: Record<string, string> = {}): Promise<Response> => {
    const response = await h.provider.handle(new Request(`${BASE}/payment/dev${path}`, { body: new URLSearchParams(fields), method: "POST" }), h.deliver);

    if (!response) {
        throw new Error(`the dev provider did not handle ${path}`);
    }

    return response;
};

const get = async (h: Harness, path: string): Promise<Response> => {
    const response = await h.provider.handle(new Request(`${BASE}/payment/dev${path}`), h.deliver);

    if (!response) {
        throw new Error(`the dev provider did not handle ${path}`);
    }

    return response;
};

/** Open a portal session through the facade and return its id (the last path segment of the URL it hands out). */
const portalSessionId = async (h: Harness, referenceId: string, returnUrl: string): Promise<string> => {
    const { url } = await h.payment.createPortalSession(referenceId, returnUrl);

    return new URL(url).pathname.split("/").pop() ?? "";
};

/** Check out a subscription through the hosted page and return its portal session and subscription id. */
const subscribe = async (h: Harness, referenceId = "user_1") => {
    const checkout = await h.payment.createCheckout({ cancelUrl: CANCEL, mode: "subscription", priceId: "price_pro", referenceId, successUrl: SUCCESS });
    const paid = await post(h, `/checkout/${checkout.id}/pay`);

    if (paid.status !== 303) {
        throw new Error(`paying the checkout answered ${String(paid.status)}`);
    }

    const [subscription] = await h.store.listSubscriptionsByReference(referenceId);
    const portalId = await portalSessionId(h, referenceId, "https://app.test/account");

    return { portalId, subscriptionId: subscription?.id ?? "" };
};

const portalAction = async (h: Harness, ids: { portalId: string; subscriptionId: string }, action: string, fields: Record<string, string> = {}) =>
    post(h, `/portal/${ids.portalId}/subscription/${ids.subscriptionId}/${action}`, fields);

describe("dev payment provider", () => {
    describe("construction", () => {
        it("takes a KV namespace as provider-side state", () => {
            expect.assertions(1);

            // The guide passes `env.LUNORA_DEV_PAYMENT_STATE`; this fails to compile if a namespace stops fitting.
            const fromKv = (kv: KVNamespace): DevPaymentState => kv;

            expect(fromKv).toBeTypeOf("function");
        });

        it.each([
            [{}, /none of CF_ENV, ENVIRONMENT, NODE_ENV or WORKER_ENV is set/],
            [{ WORKER_ENV: "" }, /none of CF_ENV, ENVIRONMENT, NODE_ENV or WORKER_ENV is set/],
            [{ WORKER_ENV: "production" }, /WORKER_ENV=production names another environment/],
            [{ NODE_ENV: "production", WORKER_ENV: "development" }, /NODE_ENV=production names another environment/],
        ])("refuses to build outside development (%j)", (env, message) => {
            expect.assertions(2);

            expect(() => harness({ env })).toThrow(LunoraPaymentError);
            expect(() => harness({ env })).toThrow(message);
        });

        it.each([{ WORKER_ENV: "development" }, { WORKER_ENV: "test" }, { ENVIRONMENT: "local", WORKER_ENV: "development" }, { NODE_ENV: "Development" }])(
            "builds in development (%j)",
            (env) => {
                expect.assertions(1);

                expect(() => harness({ env })).not.toThrow();
            },
        );

        it("refuses an empty signing secret", () => {
            expect.assertions(1);

            expect(() => harness({ webhookSecret: "" })).toThrow(/webhook secret/);
        });

        it("refuses a base URL that is not http(s), whose origin no page link could use", () => {
            expect.assertions(1);

            expect(() => harness({ baseUrl: "mailto:dev@example.test" })).toThrow(/http\(s\)/);
        });

        it("refuses a root base path, where no page link could ever match", () => {
            expect.assertions(1);

            expect(() => harness({ basePath: "/" })).toThrow(/sub-path/);
        });
    });

    describe("subscriptions", () => {
        it("syncs an active subscription for the reference once the checkout is paid", async () => {
            expect.assertions(5);

            const h = harness();
            const checkout = await h.payment.createCheckout({
                mode: "subscription",
                priceId: "price_pro",
                quantity: 3,
                referenceId: "user_1",
                successUrl: SUCCESS,
            });

            expect(checkout.url).toBe(`${BASE}/payment/dev/checkout/${checkout.id}`);

            const { subscriptionId } = await subscribe(h);
            const [row] = await h.payment.listSubscriptions("user_1");

            expect(row?.id).toBe(subscriptionId);
            expect(row?.state).toBe("active");
            expect(row?.priceId).toBe("price_pro");
            expect(row?.provider).toBe("dev");
        });

        it("walks past due, recover, pause, resume and cancel through the portal, each landing in the store", async () => {
            expect.assertions(5);

            const h = harness();
            const ids = await subscribe(h);
            const stateNow = async () => subscriptionField(h, ids.subscriptionId, "state");

            await portalAction(h, ids, "past-due");

            await expect(stateNow()).resolves.toBe("past_due");

            await portalAction(h, ids, "recover");

            await expect(stateNow()).resolves.toBe("active");

            await portalAction(h, ids, "pause");

            await expect(stateNow()).resolves.toBe("paused");

            await portalAction(h, ids, "resume");

            await expect(stateNow()).resolves.toBe("active");

            await portalAction(h, ids, "cancel-now");

            await expect(stateNow()).resolves.toBe("canceled");
        });

        it("cancels at period end and resumes it through the portal", async () => {
            expect.assertions(2);

            const h = harness();
            const ids = await subscribe(h);

            await portalAction(h, ids, "cancel-at-period-end");

            await expect(subscriptionField(h, ids.subscriptionId, "cancelAtPeriodEnd")).resolves.toBe(true);

            await portalAction(h, ids, "resume");

            await expect(subscriptionField(h, ids.subscriptionId, "cancelAtPeriodEnd")).resolves.toBe(false);
        });

        it("changes plan and seats from the portal", async () => {
            expect.assertions(3);

            const h = harness();
            const ids = await subscribe(h);
            const changed = await portalAction(h, ids, "change", { priceId: "price_team", quantity: "5" });
            const row = await h.store.getSubscription("dev", ids.subscriptionId);

            expect(changed.status).toBe(303);
            expect(row?.priceId).toBe("price_team");
            expect(row?.quantity).toBe(5);
        });

        it("keeps add-on prices when the plan changes, on the provider and in the app", async () => {
            expect.assertions(2);

            const h = harness();
            const ids = await subscribe(h);
            const addOn = await h.provider.emit({
                data: { priceIds: ["price_pro", "price_addon"], subscriptionId: ids.subscriptionId },
                type: "subscription.updated",
            });

            await h.payment.handleWebhook(new Request(`${BASE}/payment/webhook`, { body: addOn.body, headers: addOn.headers, method: "POST" }));
            await portalAction(h, ids, "change", { priceId: "price_team" });

            const held = await h.provider.adapter.getSubscriptionStatus(ids.subscriptionId);

            expect(held.priceIds).toStrictEqual(["price_team", "price_addon"]);
            await expect(subscriptionField(h, ids.subscriptionId, "priceIds")).resolves.toStrictEqual(["price_team", "price_addon"]);
        });

        it("returns the same checkout for a retried request with the same idempotency key", async () => {
            expect.assertions(2);

            const h = harness();
            const request = { mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS } as const;
            const first = await h.provider.adapter.createCheckout({ checkoutToken: "tok_1", ...request, idempotencyKey: "key_1" });
            const retried = await h.provider.adapter.createCheckout({ checkoutToken: "tok_1", ...request, idempotencyKey: "key_1" });
            const other = await h.provider.adapter.createCheckout({ checkoutToken: "tok_1", ...request, idempotencyKey: "key_2" });

            expect(retried).toStrictEqual(first);
            expect(other.id).not.toBe(first.id);
        });

        it("refuses an idempotency key reused with a different request while its checkout is open", async () => {
            expect.assertions(5);

            const h = harness();
            const request: CheckoutRequest = {
                cancelUrl: CANCEL,
                mode: "subscription",
                priceId: "price_pro",
                quantity: 2,
                referenceId: "user_1",
                successUrl: SUCCESS,
            };
            const create = async (changes: Partial<CheckoutRequest>) =>
                h.provider.adapter.createCheckout({ checkoutToken: "tok_1", ...request, ...changes, idempotencyKey: "key_same" });

            await create({});

            for (const changes of [
                { priceId: "price_team" },
                { quantity: 3 },
                { successUrl: `${SUCCESS}?x=1` },
                { cancelUrl: undefined },
                { referenceId: "user_2" },
            ]) {
                // eslint-disable-next-line no-await-in-loop -- each variation is checked on its own
                await expect(create(changes)).rejects.toMatchObject({ code: "VALIDATION_ERROR", message: expect.stringContaining("key_same") });
            }
        });

        it("starts a fresh checkout under the same key once the last one is no longer open", async () => {
            expect.assertions(2);

            const h = harness();
            const request = { mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS } as const;
            const first = await h.payment.createCheckout(request);

            await post(h, `/checkout/${first.id}/cancel`);

            const next = await h.payment.createCheckout(request);
            const page = await textOf(get(h, `/checkout/${next.id}`));

            expect(next.id).not.toBe(first.id);
            expect(page).toContain(">Pay<");
        });

        it("refuses to resume a subscription that is not paused and has no pending cancel", async () => {
            expect.assertions(2);

            const h = harness();
            const ids = await subscribe(h);

            await expect(h.provider.adapter.resumeSubscription(ids.subscriptionId)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
            await expect(h.provider.adapter.getSubscriptionStatus(ids.subscriptionId)).resolves.toMatchObject({ cancelAtPeriodEnd: false, state: "active" });
        });

        it("refuses an event that would revive a canceled subscription, and a period-end cancel of one", async () => {
            expect.assertions(3);

            const h = harness();
            const ids = await subscribe(h);

            await h.payment.cancelSubscription(ids.subscriptionId);

            await expect(h.provider.emit({ data: { subscriptionId: ids.subscriptionId }, type: "subscription.active" })).rejects.toMatchObject({
                code: "INVALID_TRANSITION",
            });
            await expect(h.provider.adapter.cancelSubscription(ids.subscriptionId, { atPeriodEnd: true })).rejects.toMatchObject({
                code: "INVALID_TRANSITION",
            });
            await expect(h.provider.adapter.getSubscriptionStatus(ids.subscriptionId)).resolves.toMatchObject({ cancelAtPeriodEnd: false, state: "canceled" });
        });

        it("rejects a seat count that is not a whole number without emitting anything", async () => {
            expect.assertions(2);

            const h = harness();
            const ids = await subscribe(h);
            const response = await portalAction(h, ids, "change", { priceId: "price_team", quantity: "0" });

            expect(response.status).toBe(400);
            await expect(subscriptionField(h, ids.subscriptionId, "priceId")).resolves.toBe("price_pro");
        });

        it("takes a portal event after an API change, however the clock sits", async () => {
            expect.assertions(2);

            const h = harness();
            const ids = await subscribe(h);
            const changed = await h.payment.updateSubscription(ids.subscriptionId, { quantity: 4 });

            expect(changed.quantity).toBe(4);

            await portalAction(h, ids, "past-due");

            await expect(subscriptionField(h, ids.subscriptionId, "state")).resolves.toBe("past_due");
        });

        it("orders two events emitted in the same millisecond, so a recover is not dropped as stale", async () => {
            expect.assertions(1);

            const h = harness({ now: () => Date.now() + 60_000 });
            const ids = await subscribe(h);

            await portalAction(h, ids, "past-due");
            await portalAction(h, ids, "recover");

            await expect(subscriptionField(h, ids.subscriptionId, "state")).resolves.toBe("active");
        });

        it("drops an older event delivered after a newer one as stale", async () => {
            expect.assertions(3);

            const h = harness();
            const { subscriptionId } = await subscribe(h);
            const data = { referenceId: "user_1", subscriptionId };
            const older = await h.provider.emit({ data, type: "subscription.past_due" });
            const newer = await h.provider.emit({ data, type: "subscription.active" });

            await expect(h.deliver(newer.body, newer.headers)).resolves.toMatchObject({ applied: true });
            await expect(h.deliver(older.body, older.headers)).resolves.toMatchObject({ applied: false, reason: "stale" });
            await expect(subscriptionField(h, subscriptionId, "state")).resolves.toBe("active");
        });

        it("answers the facade's cancel, resume and update from provider-side state", async () => {
            expect.assertions(3);

            const h = harness();
            const { subscriptionId } = await subscribe(h);
            const canceling = await h.payment.cancelSubscription(subscriptionId, { atPeriodEnd: true });
            const resumed = await h.payment.resumeSubscription(subscriptionId);
            const updated = await h.payment.updateSubscription(subscriptionId, { priceId: "price_team", quantity: 2 });

            expect(canceling.cancelAtPeriodEnd).toBe(true);
            expect(resumed.cancelAtPeriodEnd).toBe(false);
            expect([updated.priceId, updated.quantity]).toStrictEqual(["price_team", 2]);
        });

        it("repairs a stored row that was edited behind its back when reconciled against dev state", async () => {
            expect.assertions(2);

            const h = harness();
            const { subscriptionId } = await subscribe(h);

            // Provider-side change that no webhook announced.
            await h.provider.adapter.cancelSubscription(subscriptionId);

            await expect(subscriptionField(h, subscriptionId, "state")).resolves.toBe("active");

            await reconcile({ adapter: h.provider.adapter, singleSubscriptionPerReference: false, store: h.store, subscriptionIds: [subscriptionId] });

            await expect(subscriptionField(h, subscriptionId, "state")).resolves.toBe("canceled");
        });

        it("refuses a portal action on a subscription of another customer", async () => {
            expect.assertions(1);

            const h = harness();
            const mine = await subscribe(h, "user_1");
            const theirs = await subscribe(h, "user_2");
            const response = await portalAction(h, { portalId: mine.portalId, subscriptionId: theirs.subscriptionId }, "cancel-now");

            expect(response.status).toBe(404);
        });
    });

    describe("webhook signing", () => {
        it("rejects a tampered body with WEBHOOK_SIGNATURE_INVALID", async () => {
            expect.assertions(2);

            const h = harness();
            const signed = await h.provider.emit({ data: { referenceId: "user_1", subscriptionId: "dev_sub_x" }, type: "subscription.active" });
            const headers = { get: (name: string) => signed.headers[name] ?? null };

            await expect(h.provider.adapter.parseWebhook({ headers, payload: signed.body.replace("user_1", "user_2") })).rejects.toMatchObject({
                code: "WEBHOOK_SIGNATURE_INVALID",
            });

            const response = await h.payment.handleWebhook(
                new Request(`${BASE}/hook`, { body: signed.body.replace("user_1", "user_2"), headers: signed.headers, method: "POST" }),
            );

            expect(response.status).toBe(400);
        });

        it("rejects a delivery signed with another secret", async () => {
            expect.assertions(1);

            const h = harness();
            const other = harness({ webhookSecret: "another-secret" });
            const signed = await other.provider.emit({ data: { referenceId: "user_1", subscriptionId: "dev_sub_x" }, type: "subscription.active" });

            await expect(
                h.provider.adapter.parseWebhook({ headers: { get: (name) => signed.headers[name] ?? null }, payload: signed.body }),
            ).rejects.toMatchObject({
                code: "WEBHOOK_SIGNATURE_INVALID",
            });
        });

        it("signs as Standard Webhooks with the secret's own bytes as the key", async () => {
            expect.assertions(1);

            const { provider } = harness();
            const signed = await provider.emit({ data: { referenceId: "user_1", subscriptionId: "dev_sub_x" }, id: "evt_fixed", type: "subscription.active" });
            const expected = createHmac("sha256", Buffer.from(SECRET, "utf8"))
                .update(`evt_fixed.${signed.headers["webhook-timestamp"] ?? ""}.${signed.body}`)
                .digest("base64");

            expect(signed.headers["webhook-signature"]).toBe(`v1,${expected}`);
        });

        it("maps an unknown event type to unhandled", async () => {
            expect.assertions(1);

            const h = harness();
            const timestamp = String(Math.floor(Date.now() / 1000));
            const body = JSON.stringify({ data: {}, id: "evt_odd", occurredAt: Date.now(), type: "something.else" });
            const signature = `v1,${createHmac("sha256", Buffer.from(SECRET, "utf8")).update(`evt_odd.${timestamp}.${body}`).digest("base64")}`;
            const headers: Record<string, string> = { "webhook-id": "evt_odd", "webhook-signature": signature, "webhook-timestamp": timestamp };

            await expect(h.provider.adapter.parseWebhook({ headers: { get: (name) => headers[name] ?? null }, payload: body })).resolves.toMatchObject({
                provider: "dev",
                type: "unhandled",
            });
        });
    });

    describe("one-time payments", () => {
        it("captures the configured price when the hosted page is paid", async () => {
            expect.assertions(4);

            const h = harness();
            const checkout = await h.payment.createCheckout({
                mode: "payment",
                priceId: "price_once",
                quantity: 2,
                referenceId: "user_1",
                successUrl: SUCCESS,
            });
            const response = await post(h, `/checkout/${checkout.id}/pay`);
            const session = await h.store.getPaymentSession("dev", checkout.id);

            expect(response.headers.get("location")).toBe(SUCCESS);
            expect(session?.state).toBe("captured");
            expect(session?.capturedAmount).toStrictEqual(money(3000, "USD"));
            expect(session?.referenceId).toBe("user_1");
        });

        it("fails a checkout for a price that is not configured", async () => {
            expect.assertions(1);

            const h = harness();

            await expect(
                h.payment.createCheckout({ mode: "payment", priceId: "price_missing", referenceId: "user_1", successUrl: SUCCESS }),
            ).rejects.toMatchObject({
                code: "CONFIG_INVALID",
            });
        });

        it("books a provider-side refund as refunded", async () => {
            expect.assertions(3);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "payment", priceId: "price_once", referenceId: "user_1", successUrl: SUCCESS });

            await post(h, `/checkout/${checkout.id}/pay`);

            const refund = await post(h, `/checkout/${checkout.id}/refund`);
            const session = await h.store.getPaymentSession("dev", checkout.id);

            expect(refund.status).toBe(303);
            expect(session?.state).toBe("refunded");
            expect(session?.refundedAmount).toStrictEqual(money(1500, "USD"));
        });

        it("reports a lost dispute apart from refunds, so reconcile does not count it twice", async () => {
            expect.assertions(3);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "payment", priceId: "price_once", referenceId: "user_1", successUrl: SUCCESS });

            await post(h, `/checkout/${checkout.id}/pay`);

            const dispute = await h.provider.emit({
                data: { amount: money(500, "USD"), refundId: "dp_1", reversal: "dispute", sessionId: checkout.id },
                type: "payment.refunded",
            });

            await h.payment.handleWebhook(new Request(`${BASE}/payment/webhook`, { body: dispute.body, headers: dispute.headers, method: "POST" }));
            await reconcile({ adapter: h.provider.adapter, paymentSessionIds: [checkout.id], singleSubscriptionPerReference: false, store: h.store });

            await expect(h.provider.adapter.getPaymentStatus(checkout.id)).resolves.toMatchObject({ refundedAmount: money(0, "USD") });
            await expect(sessionField(h, checkout.id, "refundedAmount")).resolves.toStrictEqual(money(500, "USD"));
            await expect(sessionField(h, checkout.id, "disputedAmount")).resolves.toStrictEqual(money(500, "USD"));
        });

        it("books a refund issued through the facade, partial then the rest", async () => {
            expect.assertions(3);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "payment", priceId: "price_once", referenceId: "user_1", successUrl: SUCCESS });

            await post(h, `/checkout/${checkout.id}/pay`);

            const partial = await h.payment.refundPayment({ amount: money(500, "USD"), sessionId: checkout.id });

            expect(partial.state).toBe("partially_refunded");

            const rest = await h.payment.refundPayment({ sessionId: checkout.id });

            expect(rest.state).toBe("refunded");
            await expect(sessionField(h, checkout.id, "refundedAmount")).resolves.toStrictEqual(money(1500, "USD"));
        });

        it("records a failed payment and offers no further payment", async () => {
            expect.assertions(3);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "payment", priceId: "price_once", referenceId: "user_1", successUrl: SUCCESS });
            const failed = await post(h, `/checkout/${checkout.id}/fail`);
            const again = await post(h, `/checkout/${checkout.id}/pay`);

            expect(failed.status).toBe(303);
            await expect(sessionField(h, checkout.id, "state")).resolves.toBe("failed");
            expect(again.status).toBe(409);
        });

        it("does not treat an unknown or misplaced action as a pay", async () => {
            expect.assertions(5);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });
            const unknown = await post(h, `/checkout/${checkout.id}/anything`);
            const refund = await post(h, `/checkout/${checkout.id}/refund`);

            expect(unknown.status).toBe(404);
            expect(refund.status).toBe(409);
            await expect(h.store.listSubscriptionsByReference("user_1")).resolves.toStrictEqual([]);

            await post(h, `/checkout/${checkout.id}/pay`);

            await expect(statusOf(post(h, `/checkout/${checkout.id}/refund`))).resolves.toBe(409);
            await expect(h.store.listSubscriptionsByReference("user_1")).resolves.toHaveLength(1);
        });

        it("refuses a second refund once everything was refunded", async () => {
            expect.assertions(2);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "payment", priceId: "price_once", referenceId: "user_1", successUrl: SUCCESS });

            await post(h, `/checkout/${checkout.id}/pay`);
            await post(h, `/checkout/${checkout.id}/refund`);

            await expect(statusOf(post(h, `/checkout/${checkout.id}/refund`))).resolves.toBe(409);
            await expect(sessionField(h, checkout.id, "bookedRefunds")).resolves.toHaveLength(1);
        });

        it("rejects a refund of a payment that was never captured", async () => {
            expect.assertions(1);

            const h = harness();

            await expect(h.provider.emit({ data: { sessionId: "dev_co_missing" }, type: "payment.refunded" })).rejects.toMatchObject({
                code: "VALIDATION_ERROR",
            });
        });
    });

    describe("provider state follows the app", () => {
        const refusing: DevDeliver = async () => {
            return { applied: false, status: 500 };
        };

        it("delivers the provider's own period and price, so reconcile finds no drift on a paid checkout", async () => {
            expect.assertions(4);

            const h = harness();
            const checkout = await h.payment.createCheckout({
                mode: "subscription",
                priceId: "price_pro",
                quantity: 3,
                referenceId: "user_1",
                successUrl: SUCCESS,
            });

            await post(h, `/checkout/${checkout.id}/pay`);

            const [row] = await h.store.listSubscriptionsByReference("user_1");
            const result = await reconcile({
                adapter: h.provider.adapter,
                singleSubscriptionPerReference: false,
                store: h.store,
                subscriptionIds: [row?.id ?? ""],
            });

            expect(row?.currentPeriodEnd).toBeDefined();
            expect(row?.quantity).toBe(3);
            expect(result.checkedSubscriptions).toBe(1);
            expect(result.updatedSubscriptions).toBe(0);
        });

        it("leaves a checkout open, and creates nothing, when the app refuses the pay", async () => {
            expect.assertions(4);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });
            const refused = await h.provider.handle(new Request(`${BASE}/payment/dev/checkout/${checkout.id}/pay`, { method: "POST" }), refusing);
            const html = await textOf(get(h, `/checkout/${checkout.id}`));

            expect(refused?.status).toBe(502);
            expect(html).toContain("/pay");
            await expect(h.store.listSubscriptionsByReference("user_1")).resolves.toStrictEqual([]);
            await expect(statusOf(post(h, `/checkout/${checkout.id}/pay`))).resolves.toBe(303);
        });

        it("leaves a subscription as it was when the app refuses a portal action", async () => {
            expect.assertions(2);

            const h = harness();
            const ids = await subscribe(h);
            const response = await h.provider.handle(
                new Request(`${BASE}/payment/dev/portal/${ids.portalId}/subscription/${ids.subscriptionId}/pause`, { method: "POST" }),
                refusing,
            );

            expect(response?.status).toBe(502);

            const held = await h.provider.adapter.getSubscriptionStatus(ids.subscriptionId);

            expect(held.state).toBe("active");
        });

        it("leaves a payment refundable when the app refuses the refund", async () => {
            expect.assertions(3);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "payment", priceId: "price_once", referenceId: "user_1", successUrl: SUCCESS });

            await post(h, `/checkout/${checkout.id}/pay`);

            const response = await h.provider.handle(new Request(`${BASE}/payment/dev/checkout/${checkout.id}/refund`, { method: "POST" }), refusing);

            expect(response?.status).toBe(502);

            const held = await h.provider.adapter.getPaymentStatus(checkout.id);

            expect(held.state).toBe("captured");
            await expect(textOf(get(h, `/checkout/${checkout.id}`))).resolves.toContain("/refund");
        });

        it("commits an event the app did not apply and warns on the page instead of redirecting", async () => {
            expect.assertions(4);

            const h = harness();
            const ids = await subscribe(h);
            const response = await h.provider.handle(
                new Request(`${BASE}/payment/dev/portal/${ids.portalId}/subscription/${ids.subscriptionId}/pause`, { method: "POST" }),
                async () => {
                    return { applied: false, reason: "illegal_transition", status: 200 };
                },
            );
            const held = await h.provider.adapter.getSubscriptionStatus(ids.subscriptionId);

            expect(response?.status).toBe(200);
            expect(response?.headers.get("location")).toBeNull();
            await expect(response?.text()).resolves.toContain("illegal_transition");
            expect(held.state).toBe("paused");
        });

        it("commits a duplicate subscription the app stored, so it can be cancelled through the facade", async () => {
            expect.assertions(5);

            const h = harness({}, { singleSubscriptionPerReference: true });
            const first = await subscribe(h);
            const checkout = await h.payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });
            const response = await post(h, `/checkout/${checkout.id}/pay`);
            const rows = await h.store.listSubscriptionsByReference("user_1");
            const duplicate = rows.find((row) => row.id !== first.subscriptionId);

            expect(response.status).toBe(200);
            await expect(response.text()).resolves.toContain("duplicate_subscription");
            expect(duplicate).toBeDefined();
            await expect(textOf(get(h, `/checkout/${checkout.id}`))).resolves.toContain("paid");

            const cancelled = await h.payment.cancelSubscription(duplicate?.id ?? "");

            expect(cancelled.state).toBe("canceled");
        });

        it("claims a checkout before delivering, so a second pay during delivery creates no second subscription", async () => {
            expect.assertions(3);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });
            let second: Response | undefined;
            const response = await h.provider.handle(
                new Request(`${BASE}/payment/dev/checkout/${checkout.id}/pay`, { method: "POST" }),
                async (body, headers) => {
                    second = await h.provider.handle(new Request(`${BASE}/payment/dev/checkout/${checkout.id}/pay`, { method: "POST" }), h.deliver);

                    return h.deliver(body, headers);
                },
            );

            expect(response?.status).toBe(303);
            expect(second?.status).toBe(409);
            await expect(h.store.listSubscriptionsByReference("user_1")).resolves.toHaveLength(1);
        });

        it("offers only the portal actions the state machine allows", async () => {
            expect.assertions(4);

            const h = harness();
            const ids = await subscribe(h);
            const offered = async () => textOf(get(h, `/portal/${ids.portalId}`));

            await expect(offered()).resolves.toContain("/past-due");

            await portalAction(h, ids, "pause");

            const paused = await offered();

            expect(paused).not.toContain("/past-due");
            expect(paused).not.toContain("/pause");
            expect(paused).toContain("/resume");
        });

        it("ends a pending period-end cancel the same way through the API and the portal", async () => {
            expect.assertions(2);

            const viaApi = harness();
            const apiIds = await subscribe(viaApi);

            await viaApi.payment.cancelSubscription(apiIds.subscriptionId, { atPeriodEnd: true });
            await viaApi.payment.cancelSubscription(apiIds.subscriptionId);

            const viaPortal = harness();
            const portalIds = await subscribe(viaPortal);

            await portalAction(viaPortal, portalIds, "cancel-at-period-end");
            await portalAction(viaPortal, portalIds, "cancel-now");

            await expect(subscriptionField(viaApi, apiIds.subscriptionId, "cancelAtPeriodEnd")).resolves.toBe(false);
            await expect(subscriptionField(viaPortal, portalIds.subscriptionId, "cancelAtPeriodEnd")).resolves.toBe(false);
        });
    });

    describe("simulated state stays consistent", () => {
        const paymentEvent = (type: "payment.authorized" | "payment.captured" | "payment.failed", amount = money(1500, "USD")) =>
            ({ data: { amount, referenceId: "user_1", sessionId: "pay_1" }, type }) as const;

        it("refuses a portal action the state machine does not allow, even by a direct POST", async () => {
            expect.assertions(2);

            const h = harness();
            const ids = await subscribe(h);

            await portalAction(h, ids, "cancel-now");

            const response = await portalAction(h, ids, "recover");

            expect(response.status).toBe(409);
            await expect(subscriptionField(h, ids.subscriptionId, "state")).resolves.toBe("canceled");
        });

        it("refuses an event whose payment transition is illegal, and leaves the state as it was", async () => {
            expect.assertions(4);

            const h = harness();

            await h.provider.emit(paymentEvent("payment.captured"));

            await expect(h.provider.emit(paymentEvent("payment.failed"))).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
            await expect(h.provider.emit(paymentEvent("payment.authorized"))).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

            await h.provider.emit({ data: { sessionId: "pay_1" }, type: "payment.refunded" });

            await expect(h.provider.emit(paymentEvent("payment.captured"))).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
            await expect(paymentState(h, "pay_1")).resolves.toBe("refunded");
        });

        it("keeps a failed payment retryable where the machine allows it", async () => {
            expect.assertions(1);

            const h = harness();

            await h.provider.emit(paymentEvent("payment.failed"));
            await h.provider.emit(paymentEvent("payment.failed"));
            await h.provider.emit(paymentEvent("payment.captured"));

            await expect(paymentState(h, "pay_1")).resolves.toBe("captured");
        });

        it("books only the increase of an absolute refund total, as the app's sync reads it", async () => {
            expect.assertions(4);

            const h = harness();
            const absolute = (minorUnits: number, refundId: string) =>
                ({ data: { amount: money(minorUnits, "USD"), amountKind: "absolute", refundId, sessionId: "pay_1" }, type: "payment.refunded" }) as const;

            await h.provider.emit(paymentEvent("payment.captured"));
            await h.provider.emit(absolute(400, "re_1"));
            await h.provider.emit(absolute(1000, "re_2"));

            const held = await h.provider.adapter.getPaymentStatus("pay_1");

            expect(held.refundedAmount).toStrictEqual(money(1000, "USD"));
            expect(held.bookedRefunds?.map((refund) => refund.amount)).toStrictEqual([money(400, "USD"), money(600, "USD")]);
            await expect(h.provider.emit(absolute(900, "re_3"))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
            await expect(h.provider.emit(absolute(1600, "re_4"))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        });

        it("refuses a new payment that names no owner, before anything is signed or stored", async () => {
            expect.assertions(2);

            const h = harness();

            await expect(h.provider.emit({ data: { amount: money(1500, "USD"), sessionId: "pay_2" }, type: "payment.captured" })).rejects.toMatchObject({
                code: "VALIDATION_ERROR",
            });
            await expect(h.provider.adapter.getPaymentStatus("pay_2")).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("books a refund retried under the same idempotency key once", async () => {
            expect.assertions(3);

            const h = harness();

            await h.provider.emit(paymentEvent("payment.captured"));

            const first = await h.provider.adapter.refundPayment({ amount: money(500, "USD"), idempotencyKey: "key_r", sessionId: "pay_1" });
            const retried = await h.provider.adapter.refundPayment({ amount: money(500, "USD"), idempotencyKey: "key_r", sessionId: "pay_1" });
            const held = await h.provider.adapter.getPaymentStatus("pay_1");

            expect(retried.refundId).toBe(first.refundId);
            expect(held.bookedRefunds).toHaveLength(1);
            expect(held.refundedAmount).toStrictEqual(money(500, "USD"));
        });

        it("refuses an event that empties a subscription's prices", async () => {
            expect.assertions(2);

            const h = harness();
            const ids = await subscribe(h);

            await expect(h.provider.emit({ data: { priceIds: [], subscriptionId: ids.subscriptionId }, type: "subscription.updated" })).rejects.toMatchObject({
                code: "VALIDATION_ERROR",
            });
            await expect(h.provider.adapter.getSubscriptionStatus(ids.subscriptionId)).resolves.toMatchObject({ priceIds: ["price_pro"] });
        });

        it("refuses an update to a subscription the provider never started", async () => {
            expect.assertions(2);

            const h = harness();

            await expect(h.provider.emit({ data: { referenceId: "user_1", subscriptionId: "sub_ghost" }, type: "subscription.updated" })).rejects.toMatchObject(
                { code: "VALIDATION_ERROR" },
            );
            await expect(h.provider.adapter.getSubscriptionStatus("sub_ghost")).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("captures a failed payment through the adapter, as the event path does", async () => {
            expect.assertions(1);

            const h = harness();

            await h.provider.emit(paymentEvent("payment.failed"));

            await expect(h.provider.adapter.capturePayment({ sessionId: "pay_1" })).resolves.toMatchObject({ state: "captured" });
        });

        it("refuses a capture of zero or less, through the adapter and through an event", async () => {
            expect.assertions(3);

            const h = harness();

            await h.provider.emit(paymentEvent("payment.authorized"));

            await expect(h.provider.adapter.capturePayment({ amount: money(-1, "USD"), sessionId: "pay_1" })).rejects.toMatchObject({
                code: "VALIDATION_ERROR",
            });
            await expect(h.provider.emit(paymentEvent("payment.captured", money(0, "USD")))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

            await expect(paymentState(h, "pay_1")).resolves.toBe("authorized");
        });

        it("refuses a capture above the payment amount, through the adapter and through an event", async () => {
            expect.assertions(3);

            const h = harness();

            await h.provider.emit(paymentEvent("payment.authorized"));

            await expect(h.provider.adapter.capturePayment({ amount: money(1501, "USD"), sessionId: "pay_1" })).rejects.toMatchObject({
                code: "VALIDATION_ERROR",
            });
            await expect(h.provider.emit(paymentEvent("payment.captured", money(9999, "USD")))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

            await expect(paymentState(h, "pay_1")).resolves.toBe("authorized");
        });

        it("books a repeated refund id once, and refuses it with another amount", async () => {
            expect.assertions(4);

            const h = harness();
            const refund = (amount?: ReturnType<typeof money>) =>
                ({ data: { amount, refundId: "re_1", sessionId: "pay_1" }, type: "payment.refunded" }) as const;

            await h.provider.emit(paymentEvent("payment.captured"));
            await h.provider.emit(refund(money(500, "USD")));

            const again = await h.provider.emit(refund(money(500, "USD")));
            const held = await h.provider.adapter.getPaymentStatus("pay_1");

            expect(JSON.parse(again.body).data.amount).toStrictEqual({ currency: "USD", minorUnits: "500" });
            expect(held.bookedRefunds).toHaveLength(1);
            expect(held.refundedAmount).toStrictEqual(money(500, "USD"));
            await expect(h.provider.emit(refund(money(600, "USD")))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        });

        it("refuses a refund of zero or less, through the adapter and through an event", async () => {
            expect.assertions(3);

            const h = harness();

            await h.provider.emit(paymentEvent("payment.captured"));

            await expect(h.provider.adapter.refundPayment({ amount: money(-500, "USD"), sessionId: "pay_1" })).rejects.toMatchObject({
                code: "VALIDATION_ERROR",
            });
            await expect(h.provider.emit({ data: { amount: money(0, "USD"), sessionId: "pay_1" }, type: "payment.refunded" })).rejects.toMatchObject({
                code: "VALIDATION_ERROR",
            });

            await expect(h.provider.adapter.getPaymentStatus("pay_1")).resolves.toMatchObject({ bookedRefunds: [], refundedAmount: money(0, "USD") });
        });

        it.each([0, -2, 1.5, Number.NaN])("refuses a checkout or a seat change of %s seats", async (quantity) => {
            expect.assertions(2);

            const h = harness();
            const checkout = { checkoutToken: "tok_1", mode: "payment", priceId: "price_once", quantity, referenceId: "user_1", successUrl: SUCCESS } as const;

            await expect(h.provider.adapter.createCheckout(checkout)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
            await expect(
                h.provider.emit({ data: { quantity, referenceId: "user_1", subscriptionId: "sub_1" }, type: "subscription.active" }),
            ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        });

        it("records a failed subscription checkout on both sides, so reconcile finds no drift", async () => {
            expect.assertions(3);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });

            await post(h, `/checkout/${checkout.id}/fail`);

            const result = await reconcile({
                adapter: h.provider.adapter,
                paymentSessionIds: [checkout.id],
                singleSubscriptionPerReference: false,
                store: h.store,
            });

            await expect(paymentState(h, checkout.id)).resolves.toBe("failed");
            expect(result.checkedPayments).toBe(1);
            expect(result.updatedPayments).toBe(0);
        });

        it("creates one subscription when two Pay requests overlap before the first claim is written", async () => {
            expect.assertions(3);

            const base = createMemoryDevPaymentState();
            const deferred = () => {
                let settle: () => void = () => {};
                const promise = new Promise<void>((resolve) => {
                    settle = resolve;
                });

                return { promise, resolve: settle };
            };
            const claimWritten = deferred();
            const claimStarted = deferred();
            const reached = deferred();
            const delivery = deferred();
            let armed = false;
            const state = {
                get: base.get,
                put: async (key: string, value: string) => {
                    if (armed && key.startsWith("checkout:")) {
                        armed = false;
                        claimStarted.resolve();
                        await claimWritten.promise;
                    }

                    return base.put(key, value);
                },
            };
            const h = harness({ state });
            const checkout = await h.payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });
            const slowDeliver: DevDeliver = async (body, headers) => {
                reached.resolve();
                await delivery.promise;

                return h.deliver(body, headers);
            };
            const pay = async () => h.provider.handle(new Request(`${BASE}/payment/dev/checkout/${checkout.id}/pay`, { method: "POST" }), slowDeliver);

            armed = true;

            const first = pay();

            await claimStarted.promise;

            const second = pay();

            await reached.promise;
            claimWritten.resolve();
            delivery.resolve();
            await Promise.all([first, second]);

            const customer = JSON.parse((await base.get("customer:user_1")) ?? "{}") as { subscriptions?: string[] };

            await expect(h.store.listSubscriptionsByReference("user_1")).resolves.toHaveLength(1);
            expect(customer.subscriptions).toHaveLength(1);
            await expect(subscriptionField(h, `dev_sub_${checkout.id}`, "state")).resolves.toBe("active");
        });

        it("orders one subscription's events across provider instances, even on a frozen clock", async () => {
            expect.assertions(2);

            const frozen = Date.now();
            const state = createMemoryDevPaymentState();
            const make = () => createDevPaymentProvider({ baseUrl: BASE, env: { WORKER_ENV: "development" }, now: () => frozen, state, webhookSecret: SECRET });
            const a = make();
            const b = make();
            const store = new MemoryPaymentStore();
            const payment = createPayment({ adapter: a.adapter, authorize: () => true, store });
            const deliver = deliverVia(payment);
            const checkout = await payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });

            await a.handle(new Request(`${checkout.url}/pay`, { method: "POST" }), deliver);

            const [row] = await store.listSubscriptionsByReference("user_1");
            const data = { referenceId: "user_1", subscriptionId: row?.id ?? "" };
            const pastDue = await a.emit({ data, type: "subscription.past_due" });
            const recover = await b.emit({ data, type: "subscription.active" });

            await expect(deliver(pastDue.body, pastDue.headers)).resolves.toMatchObject({ applied: true });

            await deliver(recover.body, recover.headers);

            const settled = await store.getSubscription("dev", data.subscriptionId);

            expect(settled?.state).toBe("active");
        });
    });

    describe("review follow-ups", () => {
        const captured = { data: { amount: money(1500, "USD"), referenceId: "user_1", sessionId: "pay_1" }, type: "payment.captured" } as const;
        const refund = (refundId: string, amount?: ReturnType<typeof money>, amountKind?: "absolute" | "delta") =>
            ({ data: { amount, amountKind, refundId, sessionId: "pay_1" }, type: "payment.refunded" }) as const;

        it("answers undefined for a portal action path with trailing segments", async () => {
            expect.assertions(2);

            const h = harness();
            const ids = await subscribe(h);
            const path = `/payment/dev/portal/${ids.portalId}/subscription/${ids.subscriptionId}/past-due`;

            await expect(h.provider.handle(new Request(`${BASE}${path}/extra`, { method: "POST" }), h.deliver)).resolves.toBeUndefined();

            const ok = await h.provider.handle(new Request(`${BASE}${path}`, { method: "POST" }), h.deliver);

            expect(ok?.status).toBe(303);
        });

        it("keeps a newer plan when a stale tab posts only a seats change", async () => {
            expect.assertions(2);

            const h = harness();
            const ids = await subscribe(h);

            await portalAction(h, ids, "change", { currentPriceId: "price_pro", currentQuantity: "1", priceId: "price_team", quantity: "1" });
            await portalAction(h, ids, "change", { currentPriceId: "price_pro", currentQuantity: "1", priceId: "price_pro", quantity: "3" });

            await expect(subscriptionField(h, ids.subscriptionId, "priceId")).resolves.toBe("price_team");
            await expect(subscriptionField(h, ids.subscriptionId, "quantity")).resolves.toBe(3);
        });

        it("serves under a base path the URL would encode, with links that match the router", async () => {
            expect.assertions(3);

            const h = harness({ basePath: "/payment/dev tools" });
            const checkout = await h.payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });
            const served = await h.provider.handle(new Request(checkout.url), h.deliver);
            const html = await textOf(Promise.resolve(served ?? new Response("")));

            expect(checkout.url).toBe(`${BASE}/payment/dev%20tools/checkout/${checkout.id}`);
            expect(served?.status).toBe(200);
            expect(html).toContain(`action="/payment/dev%20tools/checkout/${checkout.id}/pay"`);
        });

        it("replaces only the primary price when an event names just a price", async () => {
            expect.assertions(1);

            const h = harness();
            const data = { referenceId: "user_1", subscriptionId: "dev_sub_x" };

            await h.provider.emit({ data: { ...data, priceIds: ["price_a", "addon"] }, type: "subscription.active" });
            await h.provider.emit({ data: { ...data, priceId: "price_b" }, type: "subscription.updated" });

            const held = await h.provider.adapter.getSubscriptionStatus("dev_sub_x");

            expect(held.priceIds).toStrictEqual(["price_b", "addon"]);
        });

        it("replays a capped refund as the booked amount when retried with the same request", async () => {
            expect.assertions(3);

            const h = harness();

            await h.provider.emit(captured);
            await h.provider.emit(refund("re_first", money(1000, "USD")));
            await h.provider.emit(refund("re_cap", money(800, "USD")));

            const again = await h.provider.emit(refund("re_cap", money(800, "USD")));

            expect(JSON.parse(again.body).data.amount).toStrictEqual({ currency: "USD", minorUnits: "500" });
            await expect(bookedRefunds(h)).resolves.toHaveLength(2);
            await expect(h.provider.emit(refund("re_cap", money(700, "USD")))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        });

        it("replays an absolute refund as its original total", async () => {
            expect.assertions(4);

            const h = harness();

            await h.provider.emit(captured);
            await h.provider.emit(refund("re_first", money(200, "USD")));
            await h.provider.emit(refund("re_abs", money(500, "USD"), "absolute"));

            const again = await h.provider.emit(refund("re_abs", money(500, "USD"), "absolute"));
            const { data } = JSON.parse(again.body);

            expect(data.amount).toStrictEqual({ currency: "USD", minorUnits: "500" });
            expect(data.amountKind).toBe("absolute");
            await expect(bookedRefunds(h)).resolves.toHaveLength(2);
            await expect(h.provider.emit(refund("re_abs", money(500, "USD")))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        });

        it("refuses an absolute refund without an amount before booking anything", async () => {
            expect.assertions(2);

            const h = harness();

            await h.provider.emit(captured);

            await expect(h.provider.emit(refund("re_none", undefined, "absolute"))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
            await expect(bookedRefunds(h)).resolves.toHaveLength(0);
        });

        it.each(["", "   "])("refuses a blank event id (%j) before committing or signing", async (id) => {
            expect.assertions(2);

            const h = harness();

            await expect(
                h.provider.emit({ data: { referenceId: "user_1", subscriptionId: "dev_sub_x" }, id, type: "subscription.active" }),
            ).rejects.toMatchObject({
                code: "VALIDATION_ERROR",
            });
            await expect(h.provider.adapter.getSubscriptionStatus("dev_sub_x")).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("reads only own keys as prices, so an inherited key is a missing price", async () => {
            expect.assertions(2);

            const request = { mode: "payment", priceId: "constructor", referenceId: "user_1", successUrl: SUCCESS } as const;

            await expect(harness().payment.createCheckout(request)).rejects.toMatchObject({ code: "CONFIG_INVALID" });
            await expect(harness({ prices: { constructor: money(100, "USD") } }).payment.createCheckout(request)).resolves.toMatchObject({ provider: "dev" });
        });
    });

    describe("documented wiring", () => {
        it("serves the pages from a second provider instance on a real router, over state shared with the shard's instance", async () => {
            expect.assertions(6);

            // The shard builds one instance (A, with the facade) and the HTTP route another (B, the pages).
            const state = createMemoryDevPaymentState();
            const make = () => createDevPaymentProvider({ baseUrl: BASE, env: { WORKER_ENV: "development" }, state, webhookSecret: SECRET });
            const a = make();
            const b = make();
            const store = new MemoryPaymentStore();
            const payment = createPayment({ adapter: a.adapter, authorize: () => true, store });
            const deliver = deliverVia(payment);
            const app = httpRouter();
            const servePages = httpAction(async (_ctx, request) => (await b.handle(request, deliver)) ?? new Response("Not found", { status: 404 }));

            app.get("/payment/dev/*", servePages);
            app.post("/payment/dev/*", servePages);

            const dispatch = async (request: Request) => app.fetch(request, { __lunoraCtx: {} as HttpActionCtx });
            const checkout = await payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });
            const page = await dispatch(new Request(checkout.url));
            const paid = await dispatch(new Request(`${checkout.url}/pay`, { method: "POST" }));
            const [row] = await store.listSubscriptionsByReference("user_1");
            const status = await a.adapter.getSubscriptionStatus(row?.id ?? "");
            const result = await reconcile({ adapter: a.adapter, singleSubscriptionPerReference: false, store, subscriptionIds: [row?.id ?? ""] });

            expect(page.status).toBe(200);
            expect(paid.status).toBe(303);
            expect(paid.headers.get("location")).toBe(SUCCESS);
            expect(status.state).toBe("active");
            expect(result.checkedSubscriptions).toBe(1);
            expect(result.updatedSubscriptions).toBe(0);
        });
    });

    describe("pages", () => {
        it("renders checkout values escaped", async () => {
            expect.assertions(3);

            const h = harness();
            const checkout = await h.payment.createCheckout({
                mode: "subscription",
                priceId: '"><img src=x onerror=alert(1)>',
                referenceId: "<script>alert(1)</script>",
                successUrl: SUCCESS,
            });
            const html = await textOf(get(h, `/checkout/${checkout.id}`));

            expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
            expect(html).toContain("&quot;&gt;&lt;img src=x onerror=alert(1)&gt;");
            expect(html).not.toMatch(/<script|<img/);
        });

        it("posts pay to deliver and redirects to the success url", async () => {
            expect.assertions(4);

            const h = harness();
            const deliver = vi.fn<DevDeliver>(async () => {
                return { applied: true, status: 200 };
            });
            const checkout = await h.payment.createCheckout({
                cancelUrl: CANCEL,
                mode: "subscription",
                priceId: "price_pro",
                referenceId: "user_1",
                successUrl: SUCCESS,
            });
            const response = await h.provider.handle(new Request(`${BASE}/payment/dev/checkout/${checkout.id}/pay`, { method: "POST" }), deliver);

            expect(response?.status).toBe(303);
            expect(response?.headers.get("location")).toBe(SUCCESS);
            expect(deliver).toHaveBeenCalledTimes(1);
            expect(Object.keys(deliver.mock.calls[0]?.[1] ?? {}).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([
                "webhook-id",
                "webhook-signature",
                "webhook-timestamp",
            ]);
        });

        it("goes back to the cancel url on cancel and leaves the store alone", async () => {
            expect.assertions(2);

            const h = harness();
            const checkout = await h.payment.createCheckout({
                cancelUrl: CANCEL,
                mode: "subscription",
                priceId: "price_pro",
                referenceId: "user_1",
                successUrl: SUCCESS,
            });
            const response = await post(h, `/checkout/${checkout.id}/cancel`);

            expect(response.headers.get("location")).toBe(CANCEL);
            await expect(h.store.listSubscriptionsByReference("user_1")).resolves.toStrictEqual([]);
        });

        it("shows the app's refusal on the page instead of redirecting", async () => {
            expect.assertions(3);

            const h = harness();
            const checkout = await h.payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });
            const response = await h.provider.handle(new Request(`${BASE}/payment/dev/checkout/${checkout.id}/pay`, { method: "POST" }), async () => {
                return { applied: false, status: 500 };
            });

            expect(response?.status).toBe(502);
            await expect(response?.text()).resolves.toContain("webhook route refused the event (status 500");
            expect(response?.headers.get("location")).toBeNull();
        });

        it("drops a return link that is not http(s) or relative", async () => {
            expect.assertions(2);

            const h = harness();

            await subscribe(h);

            const unsafe = await textOf(get(h, `/portal/${await portalSessionId(h, "user_1", UNSAFE_URL)}`));
            const safe = await textOf(get(h, `/portal/${await portalSessionId(h, "user_1", "https://app.test/account")}`));

            expect(unsafe).not.toContain(UNSAFE_URL);
            expect(safe).toContain('href="https://app.test/account"');
        });

        it("hands out an unguessable portal session and 404s an unknown one", async () => {
            expect.assertions(4);

            const h = harness();
            const ids = await subscribe(h);
            const { url } = await h.payment.createPortalSession("user_1", "https://app.test/account");
            const customer = await h.store.getCustomerByReference("dev", "user_1");

            expect(url).toMatch(new RegExp(`^${BASE}/payment/dev/portal/dev_ps_[0-9a-f-]{36}$`));
            expect(url).not.toContain("user_1");
            await expect(statusOf(get(h, `/portal/${customer?.id ?? ""}`))).resolves.toBe(404);
            await expect(statusOf(post(h, `/portal/${customer?.id ?? ""}/subscription/${ids.subscriptionId}/cancel-now`))).resolves.toBe(404);
        });

        it("answers undefined for a path that is not its own so the app can fall through", async () => {
            expect.assertions(3);

            const h = harness();

            await expect(h.provider.handle(new Request(`${BASE}/other`), h.deliver)).resolves.toBeUndefined();
            await expect(h.provider.handle(new Request(`${BASE}/payment/devious/checkout/x`), h.deliver)).resolves.toBeUndefined();
            await expect(h.provider.handle(new Request(`${BASE}/payment/dev/elsewhere`), h.deliver)).resolves.toBeUndefined();
        });

        it("answers 404 for an unknown checkout and 405 for the wrong method", async () => {
            expect.assertions(2);

            const h = harness();

            await expect(statusOf(get(h, "/checkout/dev_co_unknown"))).resolves.toBe(404);
            await expect(statusOf(get(h, "/checkout/dev_co_unknown/pay"))).resolves.toBe(405);
        });

        it("serves under a custom base path", async () => {
            expect.assertions(2);

            const h = harness({ basePath: "dev-pay/" });
            const checkout = await h.payment.createCheckout({ mode: "subscription", priceId: "price_pro", referenceId: "user_1", successUrl: SUCCESS });

            expect(checkout.url).toBe(`${BASE}/dev-pay/checkout/${checkout.id}`);

            const served = await h.provider.handle(new Request(checkout.url), h.deliver);

            expect(served?.status).toBe(200);
        });
    });
});
