import { createHmac } from "node:crypto";

import { webhooks } from "@polar-sh/sdk/2026-10";
import { describe, expect, it, vi } from "vitest";

import { LunoraPaymentError } from "../../src/errors";
import { money } from "../../src/money";
import type { PolarClientLike } from "../../src/providers/polar";
import { createPolarAdapter } from "../../src/providers/polar";

const SECRET = "MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"; // gitleaks:allow -- test fixture signing key, not a real secret

/**
 * Sign a delivery the way Polar does: the HMAC key is the secret's UTF-8 bytes, not its base64
 * decoding. The "Polar's own SDK accepts this fixture" test below pins that, so the fixture cannot
 * drift to a key Polar never signs with.
 */
const signWith = (secret: string, id: string, timestamp: string, body: string): string =>
    `v1,${createHmac("sha256", Buffer.from(secret, "utf8")).update(`${id}.${timestamp}.${body}`).digest("base64")}`;

const sign = (id: string, timestamp: string, body: string): string => signWith(SECRET, id, timestamp, body);

/** Whether Polar's SDK accepts the SIGNATURE (a toy body may still fail its event-type check afterwards). */
const polarSdkAcceptsSignature = async (body: string, headers: Record<string, string>, secret: string): Promise<boolean> => {
    try {
        await webhooks.validateEvent(body, headers, secret);
    } catch (error) {
        return !(error instanceof webhooks.PolarWebhookVerificationError);
    }

    return true;
};

const headersFrom = (headers: Record<string, string>) => {
    return {
        get: (name: string): null | string => headers[name] ?? null,
    };
};

const headersFor = (id: string, timestamp: string, signature: string) =>
    headersFrom({ "webhook-id": id, "webhook-signature": signature, "webhook-timestamp": timestamp });

interface RecordedCall {
    args: unknown[];
    name: string;
}

type OrderReply = Awaited<ReturnType<PolarClientLike["orders"]["get"]>>;
type RefundReply = Awaited<ReturnType<PolarClientLike["refunds"]["create"]>>;
type SubscriptionReply = Awaited<ReturnType<PolarClientLike["subscriptions"]["get"]>>;

/** An order as Polar's `Order` carries the fields the adapter reads: snake_case, minor units. */
const orderReply = (overrides: Partial<OrderReply> = {}): OrderReply => {
    return {
        currency: "usd",
        id: "ord_1",
        metadata: {},
        net_amount: 2500,
        refundable_amount: 2500,
        refunded_amount: 0,
        refunded_tax_amount: 0,
        status: "paid",
        tax_amount: 0,
        total_amount: 2500,
        ...overrides,
    };
};

/** A subscription as Polar's `Subscription` carries the fields the adapter reads; dates are ISO-8601 strings. */
const subscriptionReply = (overrides: Partial<SubscriptionReply> = {}): SubscriptionReply => {
    return {
        cancel_at_period_end: false,
        current_period_end: "2026-09-01T00:00:00Z",
        current_period_start: "2026-08-01T00:00:00Z",
        id: "sub_1",
        metadata: { referenceId: "user_1" },
        product_id: "prod_pro",
        seats: null,
        status: "active",
        ...overrides,
    };
};

/** `seatsFor` decides what Polar reports back as the checkout's seats; by default it echoes the request. */
const makeClient = (
    created: Record<string, unknown>[] = [],
    calls: RecordedCall[] = [],
    seatsFor: (requested: unknown) => null | number = (requested) => (typeof requested === "number" ? requested : null),
): PolarClientLike => {
    return {
        checkouts: {
            create: async (body) => {
                created.push({ ...body });

                return { id: "co_1", seats: seatsFor(body.seats), url: "https://polar.test/co_1" };
            },
        },
        customers: {
            create: async () => {
                return { email: "a@b.test", id: "pcus_1" };
            },
            getExternal: async () => {
                return { email: "a@b.test", id: "pcus_1" };
            },
        },
        customerSessions: {
            create: async () => {
                return { customer_portal_url: "https://polar.test/portal" };
            },
        },
        events: {
            ingest: async (body) => {
                created.push({ ...body });

                return { inserted: 1 };
            },
        },
        orders: {
            get: async (id) => {
                calls.push({ args: [id], name: "order.get" });

                return orderReply();
            },
        },
        refunds: {
            create: async (body) => {
                calls.push({ args: [body], name: "refund" });

                // `status` is required on Polar's `Refund`; the adapter reads it to tell a settled
                // refund from a `pending` one it must not book yet.
                return { amount: body.amount, id: "ref_1", status: "succeeded", tax_amount: 0 };
            },
            iterList: async function* noRefunds() {},
        },
        subscriptions: {
            get: async () => subscriptionReply(),
            revoke: async (id) => {
                calls.push({ args: [id], name: "sub.revoke" });

                return subscriptionReply({ status: "canceled" });
            },
            update: async (id, body) => {
                calls.push({ args: [id, body], name: "sub.update" });

                const update = body as { cancel_at_period_end?: boolean; product_id?: string; seats?: number };

                // Echo the update back onto the response so tests can assert the mapped Subscription
                // reflects it, not just the raw request payload.
                return subscriptionReply({
                    cancel_at_period_end: update.cancel_at_period_end ?? false,
                    product_id: update.product_id ?? "prod_pro",
                    seats: update.seats ?? null,
                });
            },
        },
    };
};

describe("polar adapter", () => {
    it("lists an order's refunds tax-inclusive, across pages, folding canceled into failed", async () => {
        expect.assertions(2);

        const requests: unknown[] = [];
        const pages: (RefundReply & { currency: string })[][] = [
            [
                { amount: 1000, currency: "usd", id: "ref_ok", status: "succeeded", tax_amount: 190 },
                { amount: 500, currency: "usd", id: "ref_wait", status: "pending", tax_amount: 0 },
            ],
            [
                { amount: 200, currency: "usd", id: "ref_cancel", status: "canceled", tax_amount: 0 },
                { amount: 300, currency: "usd", id: "ref_fail", status: "failed", tax_amount: 0 },
            ],
        ];
        const client: PolarClientLike = {
            ...makeClient(),
            refunds: {
                ...makeClient().refunds,
                // `iterList` walks the pages itself and yields single refunds.
                iterList: async function* listRefunds(query) {
                    requests.push(query);

                    for (const items of pages) {
                        yield* items;
                    }
                },
            },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        await expect(adapter.listRefunds?.("ord_1")).resolves.toStrictEqual([
            { amount: money(1190, "USD"), refundId: "ref_ok", status: "succeeded" },
            { amount: money(500, "USD"), refundId: "ref_wait", status: "pending" },
            { amount: money(200, "USD"), refundId: "ref_cancel", status: "failed" },
            { amount: money(300, "USD"), refundId: "ref_fail", status: "failed" },
        ]);
        expect(requests).toStrictEqual([{ limit: 100, order_id: "ord_1" }]);
    });

    it("is a merchant-of-record and rejects manual capture", () => {
        expect.assertions(2);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });

        expect(adapter.capabilities.merchantOfRecord).toBe(true);
        expect(() => adapter.capturePayment({ sessionId: "x" })).toThrow(/does not support/);
    });

    it("creates a checkout carrying the reference metadata", async () => {
        expect.assertions(3);

        const created: Record<string, unknown>[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient(created), webhookSecret: SECRET });

        const result = await adapter.createCheckout({
            checkoutToken: "tok_1",
            cancelUrl: "https://x/cancel",
            mode: "subscription",
            priceId: "prod_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });

        expect(result).toEqual({ id: "co_1", provider: "polar", url: "https://polar.test/co_1" });
        expect((created[0]?.metadata as { referenceId?: string }).referenceId).toBe("user_1");
        expect(created[0]?.products).toEqual(["prod_1"]);
    });

    it("sends a checkout quantity to Polar as seats", async () => {
        expect.assertions(1);

        const created: Record<string, unknown>[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient(created), webhookSecret: SECRET });

        await adapter.createCheckout({
            checkoutToken: "tok_1",
            cancelUrl: "https://x/cancel",
            mode: "subscription",
            priceId: "prod_1",
            quantity: 5,
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });

        expect(created[0]?.seats).toBe(5);
    });

    it.each([0, -1, 2.5, Number.NaN])("refuses a checkout quantity of %s before calling Polar", async (quantity) => {
        expect.assertions(2);

        const created: Record<string, unknown>[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient(created), webhookSecret: SECRET });

        await expect(
            adapter.createCheckout({
                checkoutToken: "tok_1",
                cancelUrl: "https://x/cancel",
                mode: "subscription",
                priceId: "prod_1",
                quantity,
                referenceId: "user_1",
                successUrl: "https://x/ok",
            }),
        ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        expect(created).toHaveLength(0);
    });

    it("reports an invalid quantity even when the Polar client cannot load", async () => {
        expect.assertions(1);

        const adapter = createPolarAdapter({
            client: () => {
                throw new Error("client unavailable");
            },
            webhookSecret: SECRET,
        });

        await expect(
            adapter.createCheckout({
                checkoutToken: "tok_1",
                cancelUrl: "https://x/cancel",
                mode: "subscription",
                priceId: "prod_1",
                quantity: 0,
                referenceId: "user_1",
                successUrl: "https://x/ok",
            }),
        ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    });

    it("omits seats for a single-unit checkout so non-seat products are unchanged", async () => {
        expect.assertions(2);

        const created: Record<string, unknown>[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient(created), webhookSecret: SECRET });
        const base = {
            cancelUrl: "https://x/cancel",
            checkoutToken: "tok_1",
            mode: "subscription" as const,
            priceId: "prod_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        };

        await adapter.createCheckout(base);
        await adapter.createCheckout({ ...base, quantity: 1 });

        expect("seats" in (created[0] ?? {})).toBe(false);
        expect("seats" in (created[1] ?? {})).toBe(false);
    });

    it("rejects a checkout when Polar does not apply the requested seat count", async () => {
        expect.assertions(2);

        // A non-seat price answers `seats: null`; the checkout must not look like a successful 5-seat sale.
        const adapter = createPolarAdapter({ client: () => makeClient([], [], () => null), webhookSecret: SECRET });

        const error = await adapter
            .createCheckout({
                checkoutToken: "tok_1",
                cancelUrl: "https://x/cancel",
                mode: "subscription",
                priceId: "prod_1",
                quantity: 5,
                referenceId: "user_1",
                successUrl: "https://x/ok",
            })
            .catch((error_: unknown) => error_);

        expect(error).toBeInstanceOf(LunoraPaymentError);
        expect(error).toMatchObject({ code: "PROVIDER_ERROR" });
    });

    it("binds the checkout to the reference's customer instead of orphaning it", async () => {
        expect.assertions(4);

        const created: Record<string, unknown>[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient(created), webhookSecret: SECRET });

        // The facade passes the stored/minted customer id; the adapter must attach it (else Polar mints a
        // second orphan customer at completion, leaving the stored customer with no subscription).
        await adapter.createCheckout({
            checkoutToken: "tok_1",
            cancelUrl: "https://x/cancel",
            customerId: "pcus_1",
            email: "a@b.test",
            mode: "subscription",
            priceId: "prod_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });

        expect(created[0]?.customer_id).toBe("pcus_1");
        expect(created[0]?.external_customer_id).toBe("user_1");
        // The cancel URL is wired onto Polar's return (back-button) URL rather than dropped.
        expect(created[0]?.return_url).toBe("https://x/cancel");
        // With a customer already bound, email is not re-sent as a pre-fill.
        expect(created[0]?.customer_email).toBeUndefined();
    });

    it("recovers the referenceId from order metadata in getPaymentStatus (reconcile must not orphan the row)", async () => {
        expect.assertions(1);

        // Polar copies checkout metadata onto the order; the status read must surface it, not blank it.
        const client: PolarClientLike = { ...makeClient(), orders: { get: async () => orderReply({ metadata: { referenceId: "user_1" } }) } };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        const session = await adapter.getPaymentStatus("ord_1");

        expect(session.referenceId).toBe("user_1");
    });

    it("normalizes a verified order.paid webhook (Standard Webhooks scheme)", async () => {
        expect.assertions(6);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });

        const payload = JSON.stringify({
            data: { currency: "usd", customer_id: "pcus_1", id: "ord_1", metadata: { referenceId: "user_1" }, subscription_id: "sub_1", total_amount: 2500 },
            type: "order.paid",
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("msg_1", timestamp, sign("msg_1", timestamp, payload)), payload });

        expect(action.type).toBe("payment.captured");
        expect(action.sessionId).toBe("ord_1");
        expect(action.subscriptionId).toBe("sub_1");
        expect(action.referenceId).toBe("user_1");
        expect(action.amount?.minorUnits).toBe(2500n);
        expect(action.eventId).toBe("msg_1");
    });

    it("accepts a delivery Polar's own SDK verifies, for both secret formats", async () => {
        expect.assertions(4);

        // A dashboard-generated secret carries the `polar_whs_` prefix and is not base64 at all.
        // pragma: allowlist nextline secret
        for (const secret of [SECRET, "polar_whs_3kL9xQ2mV7pR4tY8wZ1nB6cD5fG0hJ"]) {
            const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: secret });
            const payload = JSON.stringify({ data: { id: "sub_1", metadata: { referenceId: "user_1" }, status: "canceled" }, type: "subscription.revoked" });
            const timestamp = String(Math.floor(Date.now() / 1000));
            const signature = signWith(secret, "msg_sdk", timestamp, payload);

            // eslint-disable-next-line no-await-in-loop -- two independent cases, kept sequential for readable failures
            await expect(
                polarSdkAcceptsSignature(payload, { "webhook-id": "msg_sdk", "webhook-signature": signature, "webhook-timestamp": timestamp }, secret),
            ).resolves.toBe(true);
            // eslint-disable-next-line no-await-in-loop -- two independent cases, kept sequential for readable failures
            await expect(adapter.parseWebhook({ headers: headersFor("msg_sdk", timestamp, signature), payload })).resolves.toMatchObject({
                type: "subscription.canceled",
            });
        }
    });

    it("rejects a delivery signed with the base64-decoded secret, which Polar never signs with", async () => {
        expect.assertions(2);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });
        const payload = JSON.stringify({ data: { id: "sub_1", status: "canceled" }, type: "subscription.revoked" });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const wrongKey = `v1,${createHmac("sha256", Buffer.from(SECRET, "base64")).update(`msg_b64.${timestamp}.${payload}`).digest("base64")}`;

        // Polar signs with the secret's UTF-8 bytes. Its 1.x SDK also accepts the generic Standard
        // Webhooks key (the base64 decoding) for other senders; the adapter takes only the key Polar uses.
        await expect(
            polarSdkAcceptsSignature(payload, { "webhook-id": "msg_b64", "webhook-signature": wrongKey, "webhook-timestamp": timestamp }, SECRET),
        ).resolves.toBe(true);
        await expect(adapter.parseWebhook({ headers: headersFor("msg_b64", timestamp, wrongKey), payload })).rejects.toMatchObject({
            code: "WEBHOOK_SIGNATURE_INVALID",
        });
    });

    it("maps subscription.revoked to a cancellation", async () => {
        expect.assertions(2);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });

        const payload = JSON.stringify({ data: { id: "sub_1", metadata: { referenceId: "user_1" }, status: "canceled" }, type: "subscription.revoked" });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("msg_2", timestamp, sign("msg_2", timestamp, payload)), payload });

        expect(action.type).toBe("subscription.canceled");
        expect(action.subscriptionId).toBe("sub_1");
    });

    it("maps an `incomplete` subscription to a non-entitling state, not an active grant (regression)", async () => {
        expect.assertions(1);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });

        const payload = JSON.stringify({ data: { id: "sub_1", metadata: { referenceId: "user_1" }, status: "incomplete" }, type: "subscription.created" });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("msg_incomplete", timestamp, sign("msg_incomplete", timestamp, payload)), payload });

        // `incomplete` (first payment not completed) must NOT map to the entitling
        // `subscription.active` — it maps to non-entitling `subscription.past_due`.
        expect(action.type).toBe("subscription.past_due");
    });

    it("does not capture a still-pending order.created (regression)", async () => {
        expect.assertions(1);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });

        const payload = JSON.stringify({
            data: { currency: "usd", id: "ord_2", metadata: { referenceId: "user_1" }, status: "pending", total_amount: 2500 },
            type: "order.created",
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("msg_pending", timestamp, sign("msg_pending", timestamp, payload)), payload });

        // A pending order.created must not be applied as a capture — order.paid is the settle signal.
        expect(action.type).toBe("unhandled");
    });

    it("re-activates a subscription on subscription.uncanceled (regression)", async () => {
        expect.assertions(2);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });

        const payload = JSON.stringify({
            data: { cancel_at_period_end: false, id: "sub_1", metadata: { referenceId: "user_1" }, status: "active" },
            type: "subscription.uncanceled",
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("msg_uncancel", timestamp, sign("msg_uncancel", timestamp, payload)), payload });

        // Un-canceling via the Polar portal must re-emit an active subscription, not fall to `unhandled`.
        expect(action.type).toBe("subscription.active");
        expect(action.cancelAtPeriodEnd).toBe(false);
    });

    it("ingests usage as an event keyed on the external customer id", async () => {
        expect.assertions(4);

        const created: Record<string, unknown>[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient(created), webhookSecret: SECRET });

        await adapter.reportUsage?.({ featureId: "api_calls", idempotencyKey: "usage_1", quantity: 3, referenceId: "user_1" });

        const events = created[0]?.events as { external_customer_id?: string; external_id?: string; metadata?: Record<string, unknown>; name?: string }[];

        expect(events[0]?.name).toBe("api_calls");
        expect(events[0]?.external_customer_id).toBe("user_1");
        expect(events[0]?.metadata).toMatchObject({ value: 3 });
        // Polar dedupes ingestion on `external_id`, so the engine's idempotency key has to travel on
        // it — otherwise a retried usage forward meters (and bills) the same units twice.
        expect(events[0]?.external_id).toBe("usage_1");
    });

    it("rejects a bad signature", async () => {
        expect.assertions(1);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });
        const timestamp = String(Math.floor(Date.now() / 1000));

        await expect(adapter.parseWebhook({ headers: headersFor("msg_3", timestamp, "v1,not-a-valid-signature"), payload: "{}" })).rejects.toMatchObject({
            code: "WEBHOOK_SIGNATURE_INVALID",
        });
    });

    it("cancels immediately (no atPeriodEnd) via subscriptions.revoke", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        const subscription = await adapter.cancelSubscription("sub_1");

        const call = calls.find((entry) => entry.name === "sub.revoke");

        expect(call?.args).toStrictEqual(["sub_1"]);
        expect(subscription.state).toBe("canceled");
    });

    it("cancels at period end via subscriptions.update, threading cancel_at_period_end", async () => {
        expect.assertions(3);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        const subscription = await adapter.cancelSubscription("sub_1", { atPeriodEnd: true });

        const call = calls.find((entry) => entry.name === "sub.update");

        expect(call?.args).toStrictEqual(["sub_1", { cancel_at_period_end: true }]);
        // The mapped Subscription reflects the toggle and the ISO-8601 period fields Polar returns.
        expect(subscription.cancelAtPeriodEnd).toBe(true);
        expect(subscription.currentPeriodEnd).toBe(new Date("2026-09-01T00:00:00Z").getTime());
    });

    it("resumes a subscription by toggling cancel_at_period_end back to false", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        const subscription = await adapter.resumeSubscription("sub_1");

        const call = calls.find((entry) => entry.name === "sub.update");

        // The inverse toggle of cancelSubscription's atPeriodEnd path.
        expect(call?.args).toStrictEqual(["sub_1", { cancel_at_period_end: false }]);
        expect(subscription.cancelAtPeriodEnd).toBe(false);
    });

    it("updates the plan by sending product_id on the subscription update", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        const subscription = await adapter.updateSubscription("sub_1", { priceId: "prod_enterprise" });

        const call = calls.find((entry) => entry.name === "sub.update");

        expect(call?.args).toStrictEqual(["sub_1", { product_id: "prod_enterprise" }]);
        expect(subscription.priceId).toBe("prod_enterprise");
    });

    it("sets the seat count on a seat-based subscription and reflects it on the result", async () => {
        expect.assertions(3);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        const subscription = await adapter.updateSubscription("sub_1", { quantity: 5 });

        const call = calls.find((entry) => entry.name === "sub.update");

        expect(call?.args).toStrictEqual(["sub_1", { seats: 5 }]);
        expect(subscription.quantity).toBe(5);
        expect(subscription.priceId).toBe("prod_pro");
    });

    it("reads the seat count from a seat-based subscription webhook, and keeps a non-seat one at quantity 1", async () => {
        expect.assertions(2);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });
        const deliver = async (id: string, seats: number | null) => {
            const payload = JSON.stringify({
                data: { id: "sub_1", metadata: { referenceId: "user_1" }, product_id: "prod_pro", seats, status: "active" },
                type: "subscription.updated",
            });
            const timestamp = String(Math.floor(Date.now() / 1000));

            return adapter.parseWebhook({ headers: headersFor(id, timestamp, sign(id, timestamp, payload)), payload });
        };

        const seatBased = await deliver("evt_seats", 4);
        const plain = await deliver("evt_plain", null);

        expect(seatBased.quantity).toBe(4);
        expect(plain.quantity).toBeUndefined();
    });

    it("reads a non-seat subscription as quantity 1", async () => {
        expect.assertions(1);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });

        const subscription = await adapter.getSubscriptionStatus("sub_1");

        expect(subscription.quantity).toBe(1);
    });

    it("refuses a seat count that is not a non-negative safe integer, before any call", async () => {
        expect.assertions(3);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        await expect(adapter.updateSubscription("sub_1", { quantity: -1 })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        await expect(adapter.updateSubscription("sub_1", { quantity: 1.5 })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
        expect(calls.some((entry) => entry.name === "sub.update")).toBe(false);
    });

    it("throws when Polar answers with a different seat count than was requested, rather than reporting success", async () => {
        expect.assertions(1);

        const base = makeClient();
        const client: PolarClientLike = {
            ...base,
            subscriptions: { ...base.subscriptions, get: async () => subscriptionReply({ seats: 1 }), update: async () => subscriptionReply({ seats: null }) },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        await expect(adapter.updateSubscription("sub_1", { quantity: 5 })).rejects.toMatchObject({ code: "PROVIDER_ERROR" });
    });

    it("reads the subscription and writes nothing for a patch that changes neither plan nor seats", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        const subscription = await adapter.updateSubscription("sub_1", { idempotencyKey: "k_1" });

        expect(calls.some((entry) => entry.name === "sub.update")).toBe(false);
        expect(subscription.id).toBe("sub_1");
    });

    it("refuses a plan change and a seat change in one patch, since they are separate Polar updates", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        await expect(adapter.updateSubscription("sub_1", { priceId: "prod_enterprise", quantity: 5 })).rejects.toThrow(/plan and the quantity/);
        expect(calls.some((entry) => entry.name === "sub.update")).toBe(false);
    });

    it("refunds the full order total (no amount given), reading it from orders.get", async () => {
        expect.assertions(5);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        const session = await adapter.refundPayment({ sessionId: "ord_1" });

        expect(calls.some((entry) => entry.name === "order.get")).toBe(true);

        const call = calls.find((entry) => entry.name === "refund");

        // The base orders.get stub reports refundable_amount: 2500.
        expect((call?.args[0] as { amount?: number; order_id?: string }).amount).toBe(2500);
        expect((call?.args[0] as { amount?: number; order_id?: string }).order_id).toBe("ord_1");
        // Polar has no partial-refund state on this path — pin the actual (always "refunded") result.
        expect(session.state).toBe("refunded");
        // Polar's `Refund.id` — the same id `refund.created` carries, so the facade's marker matches.
        expect(session.refundId).toBe("ref_1");
    });

    it("refunds an explicit amount on an untaxed order as-is, still landing on state=refunded", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        const session = await adapter.refundPayment({ amount: money(500n, "usd"), sessionId: "ord_1" });

        const call = calls.find((entry) => entry.name === "refund");

        expect((call?.args[0] as { amount?: number }).amount).toBe(500);
        // Unlike Stripe, Polar's refundPayment never distinguishes "partially_refunded" from
        // "refunded" — a strictly smaller amount is still pinned as "refunded" here.
        expect(session.state).toBe("refunded");
    });

    it("refunds on the same tax-inclusive basis the capture was booked on (regression)", async () => {
        expect.assertions(3);

        const calls: RecordedCall[] = [];
        const base = makeClient([], calls);
        // A taxed order: Polar refunds NET amounts and refunds the matching tax on top.
        const client: PolarClientLike = {
            ...base,
            orders: {
                get: async () =>
                    orderReply({ net_amount: 10_000, refundable_amount: 6000, status: "partially_refunded", tax_amount: 2000, total_amount: 12_000 }),
            },
            refunds: {
                ...base.refunds,
                create: async (body) => {
                    calls.push({ args: [body], name: "refund" });

                    return { amount: body.amount, id: "ref_1", status: "succeeded", tax_amount: Math.round(body.amount * 0.2) };
                },
            },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        // Full: send the net refundable remainder (not the gross total), book what Polar refunded incl. tax.
        const full = await adapter.refundPayment({ sessionId: "ord_1" });

        expect((calls.at(-1)?.args[0] as { amount: number }).amount).toBe(6000);
        expect(full.refundedAmount.minorUnits).toBe(7200n);

        // Partial: a gross 1200 is net 1000 at this order's 10000:2000 ratio.
        await adapter.refundPayment({ amount: money(1200n, "usd"), sessionId: "ord_1" });

        expect((calls.at(-1)?.args[0] as { amount: number }).amount).toBe(1000);
    });

    it("books a refund webhook and the order's refunded total including tax (regression)", async () => {
        expect.assertions(2);

        const client: PolarClientLike = {
            ...makeClient(),
            orders: { get: async () => orderReply({ refunded_amount: 1000, refunded_tax_amount: 200, status: "partially_refunded", total_amount: 12_000 }) },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });
        const payload = JSON.stringify({
            data: { amount: 1000, currency: "usd", id: "ref_1", order_id: "ord_1", status: "succeeded", tax_amount: 200 },
            timestamp: "2026-01-02T03:04:05Z",
            type: "refund.updated",
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("evt_tax", timestamp, sign("evt_tax", timestamp, payload)), payload });

        expect(action.amount?.minorUnits).toBe(1200n);
        await expect(adapter.getPaymentStatus("ord_1").then((s) => s.refundedAmount.minorUnits)).resolves.toBe(1200n);
    });

    it("maps a free-form refund reason onto Polar's closed enum instead of failing validation (regression)", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const adapter = createPolarAdapter({ client: () => makeClient([], calls), webhookSecret: SECRET });

        await adapter.refundPayment({ reason: "requested_by_customer", sessionId: "ord_1" });

        expect((calls.at(-1)?.args[0] as { reason: string }).reason).toBe("other");

        await adapter.refundPayment({ reason: "duplicate", sessionId: "ord_1" });

        expect((calls.at(-1)?.args[0] as { reason: string }).reason).toBe("duplicate");
    });

    it.each([undefined, null as unknown as undefined, "", "  "])(
        "adopts the customer already minted under the reference's external id when the email is missing (%j)",
        async (email) => {
            expect.assertions(2);

            const create = vi.fn<() => Promise<unknown>>();
            const getExternal = vi.fn<(externalId: string) => Promise<unknown>>(async () => {
                return { email: "a@b.test", id: "pcus_existing" };
            });
            const client = { customers: { create, getExternal } } as unknown as PolarClientLike;
            const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

            await expect(adapter.getOrCreateCustomer({ email, referenceId: "user_1" })).resolves.toMatchObject({ id: "pcus_existing", referenceId: "user_1" });
            expect(create).not.toHaveBeenCalled();
        },
    );

    it("propagates a lookup failure that is not a 404 instead of reporting a missing email", async () => {
        expect.assertions(1);

        const getExternal = vi.fn<(externalId: string) => Promise<unknown>>(async () => {
            throw Object.assign(new Error("unauthorized"), { statusCode: 401 });
        });
        const client = { customers: { create: vi.fn<() => Promise<unknown>>(), getExternal } } as unknown as PolarClientLike;
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        await expect(adapter.getOrCreateCustomer({ referenceId: "user_1" })).rejects.toThrow("unauthorized");
    });

    it.each([undefined, null as unknown as undefined, "", "  "])("refuses to create a customer without an email (%j) before calling polar", async (email) => {
        expect.assertions(2);

        const create = vi.fn<() => Promise<unknown>>();
        const getExternal = vi.fn<(externalId: string) => Promise<unknown>>(async () => {
            throw Object.assign(new Error("not found"), { statusCode: 404 });
        });
        const client = { customers: { create, getExternal } } as unknown as PolarClientLike;
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        await expect(adapter.getOrCreateCustomer({ email, referenceId: "user_1" })).rejects.toMatchObject({
            code: "VALIDATION_ERROR",
            message: expect.stringContaining("polar needs an email on a reference's first checkout"),
        });
        expect(create).not.toHaveBeenCalled();
    });

    it("adopts the customer already holding our external id when create conflicts (regression)", async () => {
        expect.assertions(2);

        const lookups: string[] = [];
        const client: PolarClientLike = {
            ...makeClient(),
            customers: {
                create: async () => {
                    // Polar answers a uniqueness conflict with a 422 validation error (`PolarClientError.statusCode`).
                    throw Object.assign(new Error("customer with this external ID already exists"), { statusCode: 422 });
                },
                getExternal: async (externalId) => {
                    lookups.push(externalId);

                    return { email: "a@b.test", id: "pcus_existing" };
                },
            },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        await expect(adapter.getOrCreateCustomer({ email: "a@b.test", referenceId: "user_1" })).resolves.toMatchObject({ id: "pcus_existing" });
        // Matched on OUR external id — never on the (shareable) email.
        expect(lookups).toEqual(["user_1"]);
    });

    it("rethrows the create error when no customer holds our external id", async () => {
        expect.assertions(1);

        const client: PolarClientLike = {
            ...makeClient(),
            customers: {
                create: async () => {
                    throw Object.assign(new Error("customer with this external ID already exists"), { statusCode: 422 });
                },
                getExternal: async () => {
                    throw new Error("not found");
                },
            },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        await expect(adapter.getOrCreateCustomer({ email: "a@b.test", referenceId: "user_1" })).rejects.toThrow("already exists");
    });

    it("propagates a non-conflict create failure without looking the customer up (regression)", async () => {
        expect.assertions(2);

        const lookups: string[] = [];
        const client: PolarClientLike = {
            ...makeClient(),
            customers: {
                create: async () => {
                    throw Object.assign(new Error("unauthorized"), { statusCode: 401 });
                },
                getExternal: async (externalId) => {
                    lookups.push(externalId);

                    return { email: "a@b.test", id: "pcus_existing" };
                },
            },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        await expect(adapter.getOrCreateCustomer({ email: "a@b.test", referenceId: "user_1" })).rejects.toThrow("unauthorized");
        expect(lookups).toEqual([]);
    });

    it("caps a partial refund at Polar's refundable remainder and reports what Polar refunded (regression)", async () => {
        expect.assertions(2);

        const calls: RecordedCall[] = [];
        const base = makeClient([], calls);
        const client: PolarClientLike = {
            ...base,
            orders: {
                get: async () =>
                    orderReply({ net_amount: 10_000, refundable_amount: 300, status: "partially_refunded", tax_amount: 2000, total_amount: 12_000 }),
            },
            refunds: {
                ...base.refunds,
                create: async (body) => {
                    calls.push({ args: [body], name: "refund" });

                    return { amount: body.amount, id: "ref_1", status: "succeeded", tax_amount: 60 };
                },
            },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        // Gross 1200 is net 1000 at the order's ratio, but only 300 net is still refundable.
        const session = await adapter.refundPayment({ amount: money(1200n, "usd"), sessionId: "ord_1" });

        expect((calls.at(-1)?.args[0] as { amount: number }).amount).toBe(300);
        expect(session.refundedAmount.minorUnits).toBe(360n);
    });

    it("maps subscription.paused / resumed / past_due and carries occurredAt and periods (regression)", async () => {
        expect.assertions(5);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const deliver = async (id: string, type: string, status: string) => {
            const payload = JSON.stringify({
                data: { current_period_end: "2026-02-01T00:00:00Z", id: "sub_1", status },
                timestamp: "2026-01-02T03:04:05Z",
                type,
            });

            return adapter.parseWebhook({ headers: headersFor(id, timestamp, sign(id, timestamp, payload)), payload });
        };

        const paused = await deliver("evt_p", "subscription.paused", "paused");

        expect(paused.type).toBe("subscription.paused");
        expect(paused.occurredAt).toBe(Date.parse("2026-01-02T03:04:05Z"));
        expect(paused.currentPeriodEnd).toBe(Date.parse("2026-02-01T00:00:00Z"));
        await expect(deliver("evt_r", "subscription.resumed", "active").then((a) => a.type)).resolves.toBe("subscription.active");
        await expect(deliver("evt_d", "subscription.past_due", "past_due").then((a) => a.type)).resolves.toBe("subscription.past_due");
    });

    it("fails closed on an unknown status in the webhook path (regression)", async () => {
        expect.assertions(1);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });
        const payload = JSON.stringify({
            data: { id: "sub_1", metadata: { referenceId: "user_1" }, status: "some_future_status" },
            type: "subscription.updated",
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("evt_unknown", timestamp, sign("evt_unknown", timestamp, payload)), payload });

        // Not `subscription.updated` — that patch would preserve an existing entitling state.
        expect(action.type).toBe("subscription.past_due");
    });

    it("normalizes a refund.created webhook, keeping the refund id apart from the order id", async () => {
        expect.assertions(3);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });
        const payload = JSON.stringify({ data: { amount: 300, currency: "usd", id: "ref_1", order_id: "ord_1", status: "succeeded" }, type: "refund.created" });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("evt_ref", timestamp, sign("evt_ref", timestamp, payload)), payload });

        // The event object IS the refund: `order_id` is the session it refunds, `id` is the refund
        // itself. Confusing the two would key the sync layer's marker lookup on the wrong value.
        expect(action.sessionId).toBe("ord_1");
        expect(action.refundId).toBe("ref_1");
        expect(action.amount?.minorUnits).toBe(300n);
    });

    it("reads the order's refunded total instead of inferring zero for a partial refund (regression)", async () => {
        expect.assertions(3);

        // Polar's `Order` carries `refunded_amount`. Inferring it from the status alone reported ZERO
        // refunded for every partially refunded order, and reconcile writes that: the next
        // `refundPayment({ sessionId })` then computes the remainder as the whole captured amount.
        const client: PolarClientLike = {
            ...makeClient(),
            orders: { get: async () => orderReply({ refunded_amount: 4000, status: "partially_refunded", total_amount: 10_000 }) },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        const session = await adapter.getPaymentStatus("ord_1");

        expect(session.refundedAmount.minorUnits).toBe(4000n);
        expect(session.capturedAmount.minorUnits).toBe(10_000n);
        expect(session.state).toBe("partially_refunded");
    });

    it("still reports a full refund when the order omits refunded_amount (the SDK does not validate responses)", async () => {
        expect.assertions(1);

        const client: PolarClientLike = {
            ...makeClient(),
            orders: {
                get: async () => {
                    const order: Partial<OrderReply> = orderReply({ status: "refunded" });

                    delete order.refunded_amount;

                    return order as OrderReply;
                },
            },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        await expect(adapter.getPaymentStatus("ord_1").then((session) => session.refundedAmount.minorUnits)).resolves.toBe(2500n);
    });

    it("does not book a refund.created that is still pending (regression)", async () => {
        expect.assertions(1);

        // Polar sends `refund.created` "regardless of status" (its own SDK says so), and `RefundStatus`
        // is pending | succeeded | failed | canceled. Booking a pending one leaves the ledger claiming a
        // refund the customer never got — and the facade's over-refund guard then blocks issuing it.
        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });
        const payload = JSON.stringify({
            data: { amount: 300, currency: "usd", id: "ref_1", order_id: "ord_1", status: "pending" },
            type: "refund.created",
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("evt_pend", timestamp, sign("evt_pend", timestamp, payload)), payload });

        expect(action.type).toBe("unhandled");
    });

    it.each([
        ["refund.created", "failed"],
        ["refund.updated", "failed"],
        ["refund.updated", "canceled"],
    ] as const)("reports a %s with status %s as a failed refund on its order", async (type, status) => {
        expect.assertions(1);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });
        const payload = JSON.stringify({ data: { amount: 300, currency: "usd", id: "ref_1", order_id: "ord_1", status }, type });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("evt_fail", timestamp, sign("evt_fail", timestamp, payload)), payload });

        expect(action).toMatchObject({ refundId: "ref_1", sessionId: "ord_1", type: "payment.refund_failed" });
    });

    it("books the refund on the refund.updated that settles it (regression)", async () => {
        expect.assertions(3);

        // `refund.updated` is the only event carrying the pending → succeeded step, so without it a
        // refund that starts pending would never reach the ledger at all.
        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });
        const payload = JSON.stringify({
            data: { amount: 300, currency: "usd", id: "ref_1", order_id: "ord_1", status: "succeeded" },
            type: "refund.updated",
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const action = await adapter.parseWebhook({ headers: headersFor("evt_upd", timestamp, sign("evt_upd", timestamp, payload)), payload });

        expect(action.type).toBe("payment.refunded");
        expect(action.sessionId).toBe("ord_1");
        expect(action.amount?.minorUnits).toBe(300n);
    });

    it("reports an unsettled refunds.create as pending so the facade holds its ledger back (regression)", async () => {
        expect.assertions(2);

        const base = makeClient();
        const client: PolarClientLike = {
            ...base,
            refunds: {
                ...base.refunds,
                create: async () => {
                    return { amount: 500, id: "ref_1", status: "pending", tax_amount: 0 };
                },
            },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        const session = await adapter.refundPayment({ amount: money(500n, "usd"), sessionId: "ord_1" });

        // A refund that later FAILS reverses nothing, so an optimistic write would over-state the
        // refunded total for good — and block every later legitimate refund through the facade's guard.
        expect(session.pending).toBe(true);
        expect(session.state).toBe("captured");
    });

    it("rejects a fractional webhook amount as a payment error, not a raw RangeError (regression)", async () => {
        expect.assertions(1);

        const adapter = createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET });
        const payload = JSON.stringify({
            data: { amount: 25.5, currency: "usd", id: "ref_1", order_id: "ord_1", status: "succeeded" },
            type: "refund.created",
        });
        const timestamp = String(Math.floor(Date.now() / 1000));

        // `BigInt(25.5)` would throw a bare RangeError straight through the adapter boundary.
        await expect(adapter.parseWebhook({ headers: headersFor("evt_frac", timestamp, sign("evt_frac", timestamp, payload)), payload })).rejects.toMatchObject(
            { code: "VALIDATION_ERROR" },
        );
    });

    it("fails closed on an unknown subscription status (regression)", async () => {
        expect.assertions(1);

        const base = makeClient();
        // The SDK does not validate responses, so a status newer than its `SubscriptionStatus` union arrives as-is.
        const client: PolarClientLike = {
            ...base,
            subscriptions: { ...base.subscriptions, get: async () => subscriptionReply({ status: "some_future_status" as SubscriptionReply["status"] }) },
        };
        const adapter = createPolarAdapter({ client: () => client, webhookSecret: SECRET });

        const subscription = await adapter.getSubscriptionStatus("sub_1");

        // An unrecognized status must map to non-entitling `past_due`, never `active`.
        expect(subscription.state).toBe("past_due");
    });
});

describe("polar webhook rejection", () => {
    const payload = JSON.stringify({ data: { id: "sub_1", metadata: { referenceId: "user_1" }, status: "active" }, type: "subscription.active" });
    const nowSeconds = (): number => Math.floor(Date.now() / 1000);
    const parse = async (headers: Record<string, string>, body = payload) =>
        createPolarAdapter({ client: () => makeClient(), webhookSecret: SECRET }).parseWebhook({ headers: headersFrom(headers), payload: body });

    it("accepts the untouched delivery every case below is derived from", async () => {
        expect.assertions(1);

        const timestamp = String(nowSeconds());

        await expect(
            parse({ "webhook-id": "msg_ok", "webhook-signature": sign("msg_ok", timestamp, payload), "webhook-timestamp": timestamp }),
        ).resolves.toMatchObject({
            type: "subscription.active",
        });
    });

    it("rejects a signature made with another secret", async () => {
        expect.assertions(1);

        const timestamp = String(nowSeconds());
        // pragma: allowlist nextline secret
        const forged = signWith("some_other_signing_secret", "msg_forged", timestamp, payload);

        await expect(parse({ "webhook-id": "msg_forged", "webhook-signature": forged, "webhook-timestamp": timestamp })).rejects.toMatchObject({
            code: "WEBHOOK_SIGNATURE_INVALID",
        });
    });

    it("rejects a body changed after it was signed", async () => {
        expect.assertions(1);

        const timestamp = String(nowSeconds());
        const signature = sign("msg_tamper", timestamp, payload);
        const tampered = payload.replace('"status":"active"', '"status":"trialing"');

        await expect(parse({ "webhook-id": "msg_tamper", "webhook-signature": signature, "webhook-timestamp": timestamp }, tampered)).rejects.toMatchObject({
            code: "WEBHOOK_SIGNATURE_INVALID",
        });
    });

    it("rejects a delivery with no webhook-id, even when its signature matches an empty id", async () => {
        expect.assertions(1);

        // The id is the idempotency key, so a delivery without one must not be applied at all.
        const timestamp = String(nowSeconds());

        await expect(parse({ "webhook-signature": sign("", timestamp, payload), "webhook-timestamp": timestamp })).rejects.toMatchObject({
            code: "WEBHOOK_SIGNATURE_INVALID",
        });
    });

    it("rejects a delivery with no webhook-signature", async () => {
        expect.assertions(1);

        await expect(parse({ "webhook-id": "msg_unsigned", "webhook-timestamp": String(nowSeconds()) })).rejects.toMatchObject({
            code: "WEBHOOK_SIGNATURE_INVALID",
        });
    });

    it("rejects a delivery with no webhook-timestamp, even when its signature matches an empty one", async () => {
        expect.assertions(1);

        await expect(parse({ "webhook-id": "msg_untimed", "webhook-signature": sign("msg_untimed", "", payload) })).rejects.toBeInstanceOf(LunoraPaymentError);
    });

    it.each([
        ["an hour old", -3600],
        ["an hour ahead", 3600],
    ])("rejects a correctly signed delivery whose timestamp is %s", async (_label, offsetSeconds) => {
        expect.assertions(1);

        // Signed correctly, so only the replay window can refuse it.
        const timestamp = String(nowSeconds() + offsetSeconds);

        await expect(
            parse({ "webhook-id": "msg_replay", "webhook-signature": sign("msg_replay", timestamp, payload), "webhook-timestamp": timestamp }),
        ).rejects.toMatchObject({
            code: "WEBHOOK_TIMESTAMP_INVALID",
        });
    });
});

describe("polar request timeouts", () => {
    /**
     * Wraps the base double so every call records the per-request options argument it was given, keyed
     * by the SDK method, without changing what the call answers.
     */
    const recordingClient = (seen: Map<string, unknown>): PolarClientLike => {
        const base = makeClient();

        return {
            checkouts: {
                create: async (body, ...rest: unknown[]) => {
                    seen.set("checkouts.create", rest[0]);

                    return base.checkouts.create(body);
                },
            },
            customers: {
                create: async (body, ...rest: unknown[]) => {
                    seen.set("customers.create", rest[0]);

                    return base.customers.create(body);
                },
                getExternal: async (externalId, ...rest: unknown[]) => {
                    seen.set("customers.getExternal", rest[0]);

                    return base.customers.getExternal(externalId);
                },
            },
            customerSessions: {
                create: async (body, ...rest: unknown[]) => {
                    seen.set("customerSessions.create", rest[0]);

                    return base.customerSessions.create(body);
                },
            },
            events: {
                ingest: async (body, ...rest: unknown[]) => {
                    seen.set("events.ingest", rest[0]);

                    return base.events.ingest(body);
                },
            },
            orders: {
                get: async (id, ...rest: unknown[]) => {
                    seen.set("orders.get", rest[0]);

                    return base.orders.get(id);
                },
            },
            refunds: {
                create: async (body, ...rest: unknown[]) => {
                    seen.set("refunds.create", rest[0]);

                    return base.refunds.create(body);
                },
                iterList: (query, ...rest: unknown[]) => {
                    seen.set("refunds.iterList", rest[0]);

                    return base.refunds.iterList(query);
                },
            },
            subscriptions: {
                get: async (id, ...rest: unknown[]) => {
                    seen.set("subscriptions.get", rest[0]);

                    return base.subscriptions.get(id);
                },
                revoke: async (id, ...rest: unknown[]) => {
                    seen.set("subscriptions.revoke", rest[0]);

                    return base.subscriptions.revoke(id);
                },
                update: async (id, body, ...rest: unknown[]) => {
                    seen.set("subscriptions.update", rest[0]);

                    return base.subscriptions.update(id, body);
                },
            },
        };
    };

    it("gives every call that creates or changes something at Polar a 30 second timeout", async () => {
        expect.assertions(1);

        const seen = new Map<string, unknown>();
        const adapter = createPolarAdapter({ client: () => recordingClient(seen), webhookSecret: SECRET });

        await adapter.createCheckout({
            checkoutToken: "tok_1",
            cancelUrl: "https://x/cancel",
            mode: "subscription",
            priceId: "prod_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });
        await adapter.getOrCreateCustomer({ email: "a@b.test", referenceId: "user_1" });
        await adapter.createPortalSession({ customerId: "pcus_1", referenceId: "user_1", returnUrl: "https://x/back" });
        await adapter.reportUsage?.({ featureId: "api_calls", idempotencyKey: "usage_1", quantity: 1, referenceId: "user_1" });
        await adapter.cancelSubscription("sub_1");
        await adapter.cancelSubscription("sub_1", { atPeriodEnd: true });
        await adapter.refundPayment({ sessionId: "ord_1" });

        const writes = [
            "checkouts.create",
            "customers.create",
            "customerSessions.create",
            "events.ingest",
            "subscriptions.revoke",
            "subscriptions.update",
            "refunds.create",
        ];

        expect(Object.fromEntries(writes.map((name) => [name, seen.get(name)]))).toStrictEqual(
            Object.fromEntries(writes.map((name) => [name, { timeout: 30 }])),
        );
    });

    it("leaves reads on the client's own timeout", async () => {
        expect.assertions(1);

        const seen = new Map<string, unknown>();
        const adapter = createPolarAdapter({ client: () => recordingClient(seen), webhookSecret: SECRET });

        await adapter.getPaymentStatus("ord_1");
        await adapter.getSubscriptionStatus("sub_1");
        await adapter.listRefunds?.("ord_1");

        expect([...seen]).toStrictEqual([
            ["orders.get", undefined],
            ["subscriptions.get", undefined],
            ["refunds.iterList", undefined],
        ]);
    });
});
